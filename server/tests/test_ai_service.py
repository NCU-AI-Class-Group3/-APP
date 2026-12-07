"""整合測試：正式知識庫（BM25）＋模擬 LLM HTTP。不需 API Key、模型權重或網路。"""

import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import router as ai_router
from app.ai.agent import RuleBasedAgent
from app.ai.evidence import body_aliases, supporting_passages
from app.ai.fallback import build_fallback_chain
from app.ai.llm import plan_providers
from app.ai.service import ChatService
from app.astro.provider import get_provider
from app.config import Settings
from app.main import app
from app.rag.factory import build_knowledge_base
from app.schemas import ChatRequest

SECRET = "sk-test-SECRET"
ALIASES = body_aliases()
KB = build_knowledge_base(Settings(_env_file=None, rag_mode="bm25"))
CLOUD = {"ai_cloud_enabled": True, "gemini_api_key": SECRET, "ollama_base_url": "http://127.0.0.1:11434"}


class Models:
    """假的 Gemini／Ollama：reply(prompt_ids) 回傳模型輸出 dict、字串或 HTTP 狀態碼。"""

    def __init__(self, gemini=None, ollama=None) -> None:
        self.replies = {"gemini": gemini, "ollama": ollama}
        self.calls: list[str] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        name = "gemini" if "googleapis" in request.url.host else "ollama"
        self.calls.append(name)
        body = json.loads(request.content)
        system = body["systemInstruction"]["parts"][0]["text"] if name == "gemini" else body["messages"][0]["content"]
        ids = [p["id"] for p in json.loads(system.split("PASSAGES:\n", 1)[1])]
        out = self.replies[name](ids) if self.replies[name] else 503
        if isinstance(out, int):
            return httpx.Response(out, text="boom " + SECRET)
        text = out if isinstance(out, str) else json.dumps(out, ensure_ascii=False)
        if name == "gemini":
            return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}]})
        return httpx.Response(200, json={"message": {"content": text}, "done": True})


def service(models: Models | None = None, **overrides) -> ChatService:
    settings = Settings(_env_file=None, rag_mode="bm25", **overrides)
    http = httpx.Client(transport=httpx.MockTransport(models or Models()))
    gate = lambda q, p: supporting_passages(q, p, ALIASES)  # noqa: E731
    return ChatService(
        RuleBasedAgent(get_provider(), KB, evidence_gate=gate), KB,
        build_fallback_chain(settings, http_client=http), plan_providers(settings), settings, ALIASES,
    )


def good(ids):
    return {"sufficient": True, "answer": "火星平均半徑約 3,389.5 公里。", "citations": ids[:1]}


def ask(svc: ChatService, message="火星有多大？", **extra):
    return svc.chat(ChatRequest(message=message, **extra))


# ---- LLM 路徑 ----------------------------------------------------------------


def test_gemini_answer_with_server_built_citations():
    models = Models(gemini=good)
    res = ask(service(models, **CLOUD), requestId="r1")
    assert models.calls == ["gemini"]
    assert (res.answer_status, res.kind, res.model.provider, res.model.fallback) == ("answered", "science", "gemini", False)
    assert res.request_id == "r1" and res.commands == []
    retrieved = {p.id: p for p in KB.search("火星有多大？", k=5)}
    (source,) = res.sources
    assert source.url == retrieved[source.id].source_url and source.evidence == retrieved[source.id].evidence
    assert source.version == retrieved[source.id].version


def test_gemini_failure_falls_to_ollama():
    models = Models(gemini=lambda ids: 429, ollama=good)
    res = ask(service(models, **CLOUD))
    assert models.calls == ["gemini", "ollama"]
    assert (res.model.provider, res.model.fallback, res.model.fallback_reason) == ("ollama", True, "rate-limited")


@pytest.mark.parametrize(
    "bad",
    [
        lambda ids: {"sufficient": True, "answer": "x", "citations": ["made.up.id"]},
        lambda ids: {"sufficient": True, "answer": "x", "citations": [ids[0], "made.up.id"]},
        lambda ids: {"sufficient": True, "answer": "x", "citations": []},
        lambda ids: {"sufficient": True, "answer": "  ", "citations": ids[:1]},
        lambda ids: "not json",
    ],
)
def test_fabricated_or_invalid_output_is_rejected_and_falls_back(bad):
    models = Models(gemini=bad, ollama=bad)
    res = ask(service(models, **CLOUD))
    assert models.calls == ["gemini", "ollama"]
    assert (res.model.provider, res.model.fallback_reason) == ("rules", "invalid-response")
    assert all(s.id != "made.up.id" for s in res.sources)


def test_model_says_insufficient():
    models = Models(gemini=lambda ids: {"sufficient": False, "answer": "我猜是…", "citations": ids})
    res = ask(service(models, **CLOUD))
    assert res.answer_status == "insufficient-evidence" and res.sources == [] and "我猜" not in res.reply
    assert res.model.provider == "gemini"


def test_no_evidence_never_calls_a_model():
    models = Models(gemini=good)
    res = ask(service(models, **CLOUD), "xyzzy plugh")
    assert models.calls == [] and res.answer_status == "insufficient-evidence"


def test_explicit_command_never_calls_a_model():
    models = Models(gemini=good)
    res = ask(service(models, **CLOUD), "帶我去火星")
    assert models.calls == [] and res.kind == "action" and res.model.provider == "rules" and not res.model.fallback


# ---- allowCloud --------------------------------------------------------------


def test_allow_cloud_false_never_calls_gemini():
    models = Models(gemini=good, ollama=good)
    res = ask(service(models, **CLOUD), allowCloud=False)
    assert models.calls == ["ollama"]
    assert (res.model.provider, res.model.fallback_reason) == ("ollama", "cloud-disabled")


def test_allow_cloud_true_cannot_enable_disabled_cloud():
    models = Models(gemini=good)
    res = ask(service(models, ai_cloud_enabled=False, gemini_api_key=SECRET), allowCloud=True)
    assert models.calls == [] and res.model.provider == "rules" and res.model.fallback_reason == "cloud-disabled"


# ---- 規則式（無模型）--------------------------------------------------------


def test_default_settings_use_rules_with_evidence():
    res = ask(service())
    assert (res.engine, res.kind, res.answer_status) == ("mock-rules", "science", "answered")
    assert res.sources[0].id.startswith("cat-mars") and res.sources[0].url.startswith("https://")


@pytest.mark.parametrize("question", ["去年的木星大紅斑有變小嗎", "xyzzy plugh"])
def test_rules_refuse_without_supporting_evidence(question):
    res = ask(service(), question)
    assert res.answer_status == "insufficient-evidence" and res.sources == [] and res.commands == []


def test_follow_up_uses_previous_user_question():
    history = [{"role": "user", "content": "火星有多大？"}, {"role": "assistant", "content": "…"}]
    res = ask(service(), "它的質量呢？", history=history)
    assert res.answer_status == "answered" and res.sources[0].id.startswith("cat-mars")


# ---- 狀態端點與知識庫 --------------------------------------------------------


def test_status_reflects_last_calls_without_probing_or_leaking():
    models = Models(gemini=lambda ids: 429, ollama=good)
    svc = service(models, **CLOUD)
    before = svc.status()
    assert models.calls == [] and [p.health for p in before.providers] == ["unknown", "unknown", "ok"]
    ask(svc)
    after = svc.status()
    assert [(p.provider, p.health, p.last_error) for p in after.providers] == [
        ("gemini", "down", "rate-limited"), ("ollama", "ok", None), ("rules", "ok", None)
    ]
    assert after.knowledge_base == f"{KB.id}@{KB.version}" and after.retriever == "bm25+glossary"
    assert SECRET not in after.model_dump_json()


def test_status_endpoint_default_settings():
    data = TestClient(app).get("/api/ai/status").json()
    assert data["cloudEnabled"] is False
    assert [p["provider"] for p in data["providers"]] == ["gemini", "ollama", "rules"]
    assert data["providers"][0]["reason"] == "cloud-disabled"


def test_chat_endpoint_uses_service(monkeypatch):
    svc = service()
    monkeypatch.setattr(ai_router, "get_agent", lambda: svc)
    data = TestClient(app).post("/api/ai/chat", json={"message": "火星有多大？"}).json()
    assert data["model"]["fallbackReason"] == "cloud-disabled" and data["sources"]


def test_auto_mode_degrades_to_bm25_without_model(tmp_path):
    kb = build_knowledge_base(Settings(_env_file=None, rag_mode="auto", rag_model_cache_dir=tmp_path, rag_index_cache_dir=tmp_path))
    assert (kb.mode, kb.degraded_reason) == ("bm25-degraded", "onnx-unavailable")
    assert "mock" not in kb.id


def test_total_budget_comes_from_settings_and_is_bounded():
    assert Settings(_env_file=None).llm_total_budget_s == 20.0
    with pytest.raises(ValueError):
        Settings(_env_file=None, llm_total_budget_s=30)
