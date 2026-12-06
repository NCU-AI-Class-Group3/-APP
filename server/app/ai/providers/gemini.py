"""Gemini REST 客戶端（generateContent）。金鑰只放 x-goog-api-key 標頭，不進 URL、日誌或例外。"""

from __future__ import annotations

import time
from typing import Any

import httpx

from app.ai.llm import LlmClient, LlmRequest, LlmResult, LlmUsage
from app.ai.providers import _common as c

DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com"
_PROVIDER = "gemini"
#: 429 內文含這些字樣視為「每日／免費額度用盡」，否則視為短期速率限制（可稍後重試）
_QUOTA_MARKERS = ("perday", "per day", "free_tier", "free tier", "billing", "daily")


class GeminiClient:
    provider = "gemini"

    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        base_url: str = DEFAULT_BASE_URL,
        http_client: httpx.Client | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("Gemini API key is empty")
        self._api_key = api_key
        self.model = model
        self._base_url = base_url.rstrip("/")
        self._http = http_client or httpx.Client()

    def __repr__(self) -> str:  # 避免金鑰經 repr 外洩
        return f"GeminiClient(model={self.model!r})"

    @property
    def id(self) -> str:
        return f"gemini:{self.model}"

    def _body(self, request: LlmRequest) -> dict[str, Any]:
        gen: dict[str, Any] = {
            "maxOutputTokens": c.clamp_tokens(request.max_output_tokens),
            "temperature": request.temperature,
        }
        if request.response_schema is not None:
            gen["responseMimeType"] = "application/json"
            gen["responseJsonSchema"] = request.response_schema
        body: dict[str, Any] = {
            "contents": [
                {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
                for m in request.messages
            ],
            "generationConfig": gen,
        }
        if request.system:
            body["systemInstruction"] = {"parts": [{"text": request.system}]}
        return body

    def generate(self, request: LlmRequest) -> LlmResult:
        timeout_s = c.clamp_timeout(request.timeout_s)
        url = f"{self._base_url}/v1beta/models/{self.model}:generateContent"
        started = time.monotonic()
        try:
            response = self._http.post(
                url,
                json=self._body(request),
                headers={"x-goog-api-key": self._api_key},
                timeout=httpx.Timeout(timeout_s),
            )
        except Exception as exc:  # noqa: BLE001 - 一律映射為固定訊息的 LlmError
            c.map_transport_error(exc, _PROVIDER)
        if time.monotonic() - started > timeout_s:  # httpx 逾時為分段計時，補總時限檢查
            c.fail("timeout", _PROVIDER, retryable=True)
        body = c.check_body_size(response, _PROVIDER)
        if response.status_code != 200:
            c.classify_http_error(
                response.status_code, _PROVIDER, quota_hint=lambda: _is_quota(body)
            )
        return self._parse(c.parse_json_body(body, _PROVIDER), request)

    def _parse(self, data: dict[str, Any], request: LlmRequest) -> LlmResult:
        candidates = data.get("candidates")
        if not isinstance(candidates, list) or not candidates or not isinstance(candidates[0], dict):
            c.fail("invalid-response", _PROVIDER, retryable=True)  # 含 promptFeedback 封鎖
        cand = candidates[0]
        finish = cand.get("finishReason")
        if finish not in (None, "STOP"):  # MAX_TOKENS 會截斷 JSON；SAFETY／RECITATION 等無可用內容
            c.fail("invalid-response", _PROVIDER, retryable=True)
        parts = (cand.get("content") or {}).get("parts")
        if not isinstance(parts, list):
            c.fail("invalid-response", _PROVIDER, retryable=True)
        text = "".join(p["text"] for p in parts if isinstance(p, dict) and isinstance(p.get("text"), str))
        text = c.validate_structured(text, request, _PROVIDER)
        usage = None
        meta = data.get("usageMetadata")
        if isinstance(meta, dict):
            usage = LlmUsage(_int(meta.get("promptTokenCount")), _int(meta.get("candidatesTokenCount")))
        return LlmResult(text=text, provider="gemini", model=self.model, usage=usage, finish_reason="stop")


def _int(value: Any) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


def _is_quota(body: bytes) -> bool:
    lowered = body.decode("utf-8", errors="ignore").lower()
    return any(marker in lowered for marker in _QUOTA_MARKERS)


_: type[LlmClient] = GeminiClient  # 靜態檢查：符合 LlmClient Protocol
