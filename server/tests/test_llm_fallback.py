"""降級鏈單元測試：假客戶端＋假時鐘，驗證順序、單次逾時、整體預算與不洩漏例外。"""

import httpx
import pytest

from app.ai.fallback import FallbackChain, build_fallback_chain
from app.ai.llm import LlmError, LlmRequest, LlmResult, ProviderPlan
from app.ai.providers import GeminiClient, OllamaClient
from app.config import Settings

REQ = LlmRequest(system="s", messages=[{"role": "user", "content": "q"}], timeout_s=15.0)


class Clock:
    def __init__(self) -> None:
        self.t = 0.0

    def __call__(self) -> float:
        return self.t


class Fake:
    def __init__(self, provider, clock, *, takes=0.0, error=None, boom=None):
        self.provider, self.model = provider, f"{provider}-m"
        self.clock, self.takes, self.error, self.boom = clock, takes, error, boom
        self.calls: list[float] = []

    @property
    def id(self):
        return f"{self.provider}:{self.model}"

    def generate(self, request):
        self.calls.append(request.timeout_s)
        self.clock.t += self.takes
        if self.boom:
            raise self.boom
        if self.error:
            raise LlmError(self.error, "secret detail sk-123", retryable=True)
        return LlmResult("ok", self.provider, self.model)


def chain(clock, gem, oll, **kw):
    plans = [ProviderPlan("gemini", "gemini-m", True), ProviderPlan("ollama", "ollama-m", True)]
    return FallbackChain(plans, {"gemini": gem, "ollama": oll}, clock=clock, **kw)


def test_first_provider_success_no_fallback():
    c = Clock(); g, o = Fake("gemini", c), Fake("ollama", c)
    out = chain(c, g, o).generate(REQ)
    assert out.result.provider == "gemini" and not out.fallback and out.fallback_reason is None
    assert o.calls == []


@pytest.mark.parametrize("code", ["timeout", "rate-limited", "quota-exceeded", "unavailable", "invalid-response"])
def test_gemini_failure_falls_to_ollama(code):
    c = Clock(); g, o = Fake("gemini", c, error=code), Fake("ollama", c)
    out = chain(c, g, o).generate(REQ)
    assert out.result.provider == "ollama" and out.fallback and out.fallback_reason == code
    assert [a.reason for a in out.attempts] == [code, None]
    assert len(g.calls) == 1  # 同一 provider 不重試


def test_both_fail_returns_none_for_rules_fallback():
    c = Clock(); g, o = Fake("gemini", c, error="rate-limited"), Fake("ollama", c, error="unavailable")
    out = chain(c, g, o).generate(REQ)
    assert out.result is None and out.fallback and out.fallback_reason == "rate-limited"
    assert [a.reason for a in out.attempts] == ["rate-limited", "unavailable"]
    assert "secret" not in repr(out) and "sk-123" not in repr(out)


def test_unexpected_exception_is_contained():
    c = Clock(); g, o = Fake("gemini", c, boom=RuntimeError("key=sk-123")), Fake("ollama", c)
    out = chain(c, g, o).generate(REQ)
    assert out.result.provider == "ollama" and out.fallback_reason == "invalid-response"
    assert "sk-123" not in repr(out)


def test_disabled_plans_are_skipped_with_reason():
    c = Clock(); o = Fake("ollama", c)
    plans = [ProviderPlan("gemini", "g", False, "cloud-disabled"), ProviderPlan("ollama", "ollama-m", True)]
    out = FallbackChain(plans, {"ollama": o}, clock=c).generate(REQ)
    assert out.result.provider == "ollama" and out.fallback_reason == "cloud-disabled"
    assert out.attempts[0].skipped
    # 全部停用
    plans = [ProviderPlan("gemini", "g", False, "missing-api-key"), ProviderPlan("ollama", "o", False, "no-base-url")]
    out = FallbackChain(plans, {}, clock=c).generate(REQ)
    assert out.result is None and out.fallback_reason == "missing-api-key"


def test_only_ollama_configured_is_not_fallback():
    c = Clock(); o = Fake("ollama", c)
    out = FallbackChain([ProviderPlan("ollama", "ollama-m", True)], {"ollama": o}, clock=c).generate(REQ)
    assert not out.fallback


def test_per_provider_timeout_is_capped():
    c = Clock(); g, o = Fake("gemini", c), Fake("ollama", c)
    chain(c, g, o, provider_timeout_s=15.0).generate(LlmRequest("s", REQ.messages, timeout_s=60.0))
    assert g.calls == [15.0]


def test_total_budget_limits_second_provider():
    c = Clock()
    g = Fake("gemini", c, takes=15.0, error="timeout")
    o = Fake("ollama", c)
    out = chain(c, g, o, total_budget_s=20.0).generate(REQ)
    assert g.calls == [15.0] and o.calls == [5.0]  # 剩餘 5 s → 第二個 provider 被縮短
    assert out.result.provider == "ollama"


def test_budget_exhausted_skips_remaining_and_total_stays_within_budget():
    c = Clock()
    g = Fake("gemini", c, takes=19.5, error="timeout")
    o = Fake("ollama", c)
    out = chain(c, g, o, total_budget_s=20.0).generate(REQ)
    assert o.calls == [] and out.result is None
    assert out.attempts[1].skipped and out.attempts[1].reason == "timeout"
    assert c.t <= 20.0


def test_worst_case_never_exceeds_budget():
    c = Clock()
    g = Fake("gemini", c, takes=15.0, error="timeout")
    o = Fake("ollama", c, takes=5.0, error="timeout")
    chain(c, g, o).generate(REQ)
    assert c.t == 20.0


# ---------- build_fallback_chain ----------
def settings(**kw) -> Settings:
    return Settings(_env_file=None, **kw)


def test_build_default_has_no_clients_and_no_network():
    def forbidden(req):  # 預設設定下任何 HTTP 都是錯
        raise AssertionError("network call")

    http = httpx.Client(transport=httpx.MockTransport(forbidden))
    out = build_fallback_chain(settings(), http_client=http).generate(REQ)
    assert out.result is None and out.fallback_reason == "cloud-disabled"
    assert [a.reason for a in out.attempts] == ["cloud-disabled", "no-base-url"]


def test_build_cloud_enabled_without_key_never_calls_gemini():
    out = build_fallback_chain(settings(ai_cloud_enabled=True)).generate(REQ)
    assert out.attempts[0].reason == "missing-api-key"


def test_build_end_to_end_gemini_fails_ollama_answers():
    def handler(req: httpx.Request) -> httpx.Response:
        if "googleapis" in req.url.host:
            return httpx.Response(429, json={"error": {"message": "PerDay quota"}})
        return httpx.Response(200, json={"message": {"content": "hello"}, "done": True})

    http = httpx.Client(transport=httpx.MockTransport(handler))
    s = settings(ai_cloud_enabled=True, gemini_api_key="k-test", ollama_base_url="http://127.0.0.1:11434")
    out = build_fallback_chain(s, http_client=http).generate(REQ)
    assert out.result.provider == "ollama" and out.fallback_reason == "quota-exceeded"
    assert isinstance(GeminiClient("k", "m"), GeminiClient) and isinstance(OllamaClient("http://h", "m"), OllamaClient)


def test_build_rejects_unknown_provider():
    with pytest.raises(ValueError):
        build_fallback_chain(settings(llm_providers="gemini,openai"))
