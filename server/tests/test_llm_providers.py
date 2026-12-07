"""Gemini／Ollama 客戶端單元測試：全部使用 httpx.MockTransport，不連網、不需 API Key。"""

import json

import httpx
import pytest

from app.ai.llm import LlmError, LlmRequest, chat_error_from_llm
from app.ai.providers import GeminiClient, OllamaClient

SECRET = "AIza-SECRET-KEY-123"
SCHEMA = {"type": "object", "required": ["answer"], "properties": {"answer": {"type": "string"}}}
REQ = LlmRequest(system="sys", messages=[{"role": "user", "content": "hi"}, {"role": "assistant", "content": "yo"}, {"role": "user", "content": "?"}])
JSON_REQ = LlmRequest(system="sys", messages=[{"role": "user", "content": "hi"}], response_schema=SCHEMA)


def client_for(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


def gemini(handler) -> GeminiClient:
    return GeminiClient(SECRET, "gemini-test", http_client=client_for(handler))


def ollama(handler) -> OllamaClient:
    return OllamaClient("http://127.0.0.1:11434", "qwen-test", http_client=client_for(handler))


def gem_ok(text: str, finish: str = "STOP") -> dict:
    return {"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish}],
            "usageMetadata": {"promptTokenCount": 7, "candidatesTokenCount": 3}}


def oll_ok(text: str, **extra) -> dict:
    return {"message": {"role": "assistant", "content": text}, "done": True, "done_reason": "stop",
            "prompt_eval_count": 5, "eval_count": 2, **extra}


# ---------- 正常回應 ----------
def test_gemini_ok_request_shape_and_usage():
    seen = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["key"], seen["body"] = str(req.url), req.headers.get("x-goog-api-key"), json.loads(req.content)
        return httpx.Response(200, json=gem_ok(json.dumps({"answer": "x"})))

    r = gemini(handler).generate(JSON_REQ)
    assert (r.provider, r.model, r.text) == ("gemini", "gemini-test", '{"answer": "x"}')
    assert r.usage and (r.usage.input_tokens, r.usage.output_tokens) == (7, 3)
    assert SECRET not in seen["url"] and seen["key"] == SECRET  # 金鑰只在標頭
    assert seen["url"].endswith("/v1beta/models/gemini-test:generateContent")
    body = seen["body"]
    assert body["generationConfig"]["maxOutputTokens"] == 512
    assert body["generationConfig"]["responseMimeType"] == "application/json"
    assert body["generationConfig"]["responseJsonSchema"] == SCHEMA
    assert body["systemInstruction"]["parts"][0]["text"] == "sys"


def test_gemini_maps_assistant_role_to_model():
    seen = {}
    gemini(lambda req: (seen.update(b=json.loads(req.content)), httpx.Response(200, json=gem_ok("hello")))[1]).generate(REQ)
    assert [c["role"] for c in seen["b"]["contents"]] == ["user", "model", "user"]
    assert "responseMimeType" not in seen["b"]["generationConfig"]


def test_ollama_ok_request_shape():
    seen = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["body"] = str(req.url), json.loads(req.content)
        return httpx.Response(200, json=oll_ok('{"answer": "y"}'))

    r = ollama(handler).generate(JSON_REQ)
    assert (r.provider, r.model, r.text) == ("ollama", "qwen-test", '{"answer": "y"}')
    assert r.usage and (r.usage.input_tokens, r.usage.output_tokens) == (5, 2)
    b = seen["body"]
    assert seen["url"] == "http://127.0.0.1:11434/api/chat"
    assert b["stream"] is False and b["format"] == SCHEMA and b["think"] is False
    assert b["options"]["num_predict"] == 512
    assert b["messages"][0] == {"role": "system", "content": "sys"}


def test_ids():
    assert gemini(lambda r: httpx.Response(200)).id == "gemini:gemini-test"
    assert ollama(lambda r: httpx.Response(200)).id == "ollama:qwen-test"


def test_token_cap_is_clamped():
    seen = {}
    big = LlmRequest(system="", messages=[{"role": "user", "content": "x"}], max_output_tokens=10**6)
    gemini(lambda req: (seen.update(b=json.loads(req.content)), httpx.Response(200, json=gem_ok("t")))[1]).generate(big)
    assert seen["b"]["generationConfig"]["maxOutputTokens"] == 2048
    assert "systemInstruction" not in seen["b"]


def test_markdown_fence_is_stripped():
    r = gemini(lambda req: httpx.Response(200, json=gem_ok('```json\n{"answer": "z"}\n```'))).generate(JSON_REQ)
    assert json.loads(r.text) == {"answer": "z"}


# ---------- 錯誤分類 ----------
def raising(exc: Exception):
    def handler(req: httpx.Request) -> httpx.Response:
        raise exc
    return handler


@pytest.mark.parametrize("make", [gemini, ollama])
@pytest.mark.parametrize(
    ("exc", "code"),
    [
        (httpx.ReadTimeout("slow " + SECRET), "timeout"),
        (httpx.ConnectTimeout("t"), "timeout"),
        (httpx.ConnectError("refused " + SECRET), "unavailable"),
        (httpx.ReadError("reset"), "unavailable"),
    ],
)
def test_transport_errors(make, exc, code):
    with pytest.raises(LlmError) as ei:
        make(raising(exc)).generate(REQ)
    assert ei.value.code == code and ei.value.retryable
    assert SECRET not in str(ei.value) and ei.value.__cause__ is None


@pytest.mark.parametrize("make", [gemini, ollama])
@pytest.mark.parametrize(
    ("status", "code", "retryable"),
    [(429, "rate-limited", True), (402, "quota-exceeded", False), (401, "unavailable", False),
     (403, "unavailable", False), (404, "unavailable", False), (500, "unavailable", True),
     (503, "unavailable", True), (504, "timeout", True), (400, "invalid-response", False)],
)
def test_http_status_mapping(make, status, code, retryable):
    with pytest.raises(LlmError) as ei:
        make(lambda req: httpx.Response(status, text="boom " + SECRET)).generate(REQ)
    assert (ei.value.code, ei.value.retryable) == (code, retryable)
    assert SECRET not in str(ei.value) and "boom" not in str(ei.value)


def test_gemini_429_quota_vs_rate():
    quota = {"error": {"status": "RESOURCE_EXHAUSTED", "message": "Quota exceeded for ... PerDay ... free_tier"}}
    with pytest.raises(LlmError) as ei:
        gemini(lambda req: httpx.Response(429, json=quota)).generate(REQ)
    assert (ei.value.code, ei.value.retryable) == ("quota-exceeded", False)
    assert chat_error_from_llm(ei.value).retryable is False
    rate = {"error": {"status": "RESOURCE_EXHAUSTED", "message": "Too many requests per minute"}}
    with pytest.raises(LlmError) as ei:
        gemini(lambda req: httpx.Response(429, json=rate)).generate(REQ)
    assert ei.value.code == "rate-limited"


@pytest.mark.parametrize(
    "text",
    ["not json", "[1,2]", '{"other": 1}', '{"answer": 5}', "", '{"answer": "cut'],
)
def test_invalid_structured_json(text):
    with pytest.raises(LlmError) as ei:
        gemini(lambda req: httpx.Response(200, json=gem_ok(text))).generate(JSON_REQ)
    assert ei.value.code == "invalid-response"
    with pytest.raises(LlmError) as ei:
        ollama(lambda req: httpx.Response(200, json=oll_ok(text))).generate(JSON_REQ)
    assert ei.value.code == "invalid-response"


@pytest.mark.parametrize(
    "payload",
    [{}, {"candidates": []}, {"promptFeedback": {"blockReason": "SAFETY"}},
     gem_ok("t", finish="SAFETY"), gem_ok('{"answer":"x"', finish="MAX_TOKENS"),
     {"candidates": [{"content": {}}]}, [1], ],
)
def test_gemini_malformed_payloads(payload):
    with pytest.raises(LlmError) as ei:
        gemini(lambda req: httpx.Response(200, json=payload)).generate(JSON_REQ)
    assert ei.value.code == "invalid-response"


def test_gemini_non_json_body_and_oversize():
    with pytest.raises(LlmError) as ei:
        gemini(lambda req: httpx.Response(200, text="<html>")).generate(REQ)
    assert ei.value.code == "invalid-response"
    with pytest.raises(LlmError) as ei:
        gemini(lambda req: httpx.Response(200, content=b"x" * (300 * 1024))).generate(REQ)
    assert ei.value.code == "invalid-response"


@pytest.mark.parametrize(
    "payload",
    [{}, {"message": {}}, oll_ok("t", done=False), oll_ok("partial", done_reason="length")],
)
def test_ollama_malformed_payloads(payload):
    with pytest.raises(LlmError) as ei:
        ollama(lambda req: httpx.Response(200, json=payload)).generate(REQ)
    assert ei.value.code == "invalid-response"


def test_total_timeout_enforced_when_server_is_slow(monkeypatch):
    import app.ai.providers.gemini as g

    ticks = iter([0.0, 99.0])
    monkeypatch.setattr(g.time, "monotonic", lambda: next(ticks))
    with pytest.raises(LlmError) as ei:
        gemini(lambda req: httpx.Response(200, json=gem_ok("late"))).generate(REQ)
    assert ei.value.code == "timeout"


def test_timeout_passed_to_httpx():
    seen = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["t"] = req.extensions["timeout"]
        return httpx.Response(200, json=oll_ok("t"))

    ollama(handler).generate(LlmRequest(system="", messages=[{"role": "user", "content": "x"}], timeout_s=4.0))
    assert seen["t"]["read"] == 4.0


# ---------- 安全 ----------
def test_repr_does_not_leak_key():
    c = gemini(lambda r: httpx.Response(200))
    assert SECRET not in repr(c) and SECRET not in str(vars(c).get("model"))


def test_constructor_validation():
    with pytest.raises(ValueError):
        GeminiClient("", "m")
    for bad in ("ftp://x", "http://user:pw@host", "localhost:11434", ""):
        with pytest.raises(ValueError):
            OllamaClient(bad, "m")
