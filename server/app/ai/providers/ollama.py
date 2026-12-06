"""Ollama 本機客戶端（/api/chat，stream=false）。"""

from __future__ import annotations

import time
from typing import Any
from urllib.parse import urlsplit

import httpx

from app.ai.llm import LlmClient, LlmRequest, LlmResult, LlmUsage
from app.ai.providers import _common as c

_PROVIDER = "ollama"


def _check_base_url(base_url: str) -> str:
    parts = urlsplit(base_url)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        raise ValueError("Ollama base URL must be http(s)://host[:port] without credentials")
    return base_url.rstrip("/")


class OllamaClient:
    provider = "ollama"

    def __init__(self, base_url: str, model: str, *, http_client: httpx.Client | None = None) -> None:
        self._base_url = _check_base_url(base_url)
        self.model = model
        self._http = http_client or httpx.Client()

    @property
    def id(self) -> str:
        return f"ollama:{self.model}"

    def _body(self, request: LlmRequest) -> dict[str, Any]:
        messages = ([{"role": "system", "content": request.system}] if request.system else []) + [
            {"role": m["role"], "content": m["content"]} for m in request.messages
        ]
        body: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "think": False,  # 推理模型（如 qwen3）關閉思考鏈，降低延遲並避免 token 被思考吃光
            "options": {
                "num_predict": c.clamp_tokens(request.max_output_tokens),
                "temperature": request.temperature,
            },
        }
        if request.response_schema is not None:
            body["format"] = request.response_schema
        return body

    def generate(self, request: LlmRequest) -> LlmResult:
        timeout_s = c.clamp_timeout(request.timeout_s)
        started = time.monotonic()
        try:
            response = self._http.post(
                f"{self._base_url}/api/chat", json=self._body(request), timeout=httpx.Timeout(timeout_s)
            )
        except Exception as exc:  # noqa: BLE001
            c.map_transport_error(exc, _PROVIDER)
        if time.monotonic() - started > timeout_s:
            c.fail("timeout", _PROVIDER, retryable=True)
        body = c.check_body_size(response, _PROVIDER)
        if response.status_code != 200:
            c.classify_http_error(response.status_code, _PROVIDER)  # 404＝模型未安裝 → unavailable
        data = c.parse_json_body(body, _PROVIDER)
        message = data.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or data.get("done") is False:
            c.fail("invalid-response", _PROVIDER, retryable=True)
        if data.get("done_reason") == "length":  # 被 num_predict 截斷
            c.fail("invalid-response", _PROVIDER, retryable=True)
        text = c.validate_structured(content, request, _PROVIDER)
        usage = LlmUsage(_int(data.get("prompt_eval_count")), _int(data.get("eval_count")))
        return LlmResult(text=text, provider="ollama", model=self.model, usage=usage, finish_reason="stop")


def _int(value: Any) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


_: type[LlmClient] = OllamaClient
