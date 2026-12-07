"""Gemini／Ollama 共用：錯誤分類、結構化 JSON 驗證、安全例外映射。

安全規則：LlmError.message 只使用固定文字加狀態碼，**不**帶回應本文、例外字串、URL 或金鑰。
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from typing import Any, NoReturn

import httpx

from app.ai.llm import LlmError, LlmRequest

#: 輸出 token 硬上限（即使呼叫端要求更大也會被夾住）；下限 1
MAX_OUTPUT_TOKENS_CEILING = 2048
#: 單次回應本體上限（位元組），避免惡意／失控服務灌爆記憶體
MAX_RESPONSE_BYTES = 256 * 1024

_FENCE = re.compile(r"^```(?:json)?\s*(.*?)\s*```$", re.DOTALL | re.IGNORECASE)
_JSON_TYPES: dict[str, tuple[type, ...]] = {
    "object": (dict,), "array": (list,), "string": (str,), "boolean": (bool,),
    "integer": (int,), "number": (int, float), "null": (type(None),),
}


def clamp_tokens(value: int) -> int:
    return max(1, min(int(value), MAX_OUTPUT_TOKENS_CEILING))


def clamp_timeout(value: float) -> float:
    return max(0.1, float(value))


def fail(code: Any, label: str, *, retryable: bool) -> NoReturn:
    """擲出固定訊息的 LlmError（切斷 __cause__，避免 traceback 帶出原始例外內容）。"""
    raise LlmError(code, f"{label} {code}", retryable=retryable) from None


def map_transport_error(exc: Exception, provider: str) -> NoReturn:
    if isinstance(exc, httpx.TimeoutException):
        fail("timeout", provider, retryable=True)
    if isinstance(exc, (httpx.TransportError, httpx.InvalidURL)):
        fail("unavailable", provider, retryable=True)
    fail("unavailable", provider, retryable=True)


def check_body_size(response: httpx.Response, provider: str) -> bytes:
    body = response.content
    if len(body) > MAX_RESPONSE_BYTES:
        fail("invalid-response", provider, retryable=True)
    return body


def parse_json_body(body: bytes, provider: str) -> dict[str, Any]:
    try:
        data = json.loads(body)
    except (ValueError, UnicodeDecodeError):
        fail("invalid-response", provider, retryable=True)
    if not isinstance(data, dict):
        fail("invalid-response", provider, retryable=True)
    return data


def validate_structured(text: str, request: LlmRequest, provider: str) -> str:
    """有 response_schema 時：文字必須是合法 JSON，且符合 schema 的頂層 type／required／properties 型別。
    回傳去除 markdown 圍欄後的 JSON 文字。無 schema 時只檢查非空。"""
    stripped = text.strip()
    if request.response_schema is None:
        if not stripped:
            fail("invalid-response", provider, retryable=True)
        return stripped
    m = _FENCE.match(stripped)
    if m:
        stripped = m.group(1).strip()
    try:
        value = json.loads(stripped)
    except ValueError:
        fail("invalid-response", provider, retryable=True)
    if not _matches(value, request.response_schema):
        fail("invalid-response", provider, retryable=True)
    return stripped


def _matches(value: Any, schema: dict[str, Any]) -> bool:
    """輕量 JSON Schema 檢查（type、required、properties、items、enum）；不支援的關鍵字視為通過。"""
    expected = schema.get("type")
    if isinstance(expected, str):
        types = _JSON_TYPES.get(expected)
        if types is None:
            return True
        if isinstance(value, bool) and expected in ("integer", "number"):
            return False
        if not isinstance(value, types):
            return False
    if "enum" in schema and value not in schema["enum"]:
        return False
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                return False
        for key, sub in (schema.get("properties") or {}).items():
            if key in value and isinstance(sub, dict) and not _matches(value[key], sub):
                return False
    if isinstance(value, list) and isinstance(schema.get("items"), dict):
        return all(_matches(v, schema["items"]) for v in value)
    return True


def classify_http_error(
    status: int, provider: str, *, quota_hint: Callable[[], bool] | None = None
) -> NoReturn:
    """HTTP 狀態 → LlmError。401/403/404 為設定問題：unavailable 且不可重試。"""
    if status == 429:
        if quota_hint is not None and quota_hint():
            fail("quota-exceeded", provider, retryable=False)
        fail("rate-limited", provider, retryable=True)
    if status in (402,):
        fail("quota-exceeded", provider, retryable=False)
    if status in (401, 403, 404):
        fail("unavailable", provider, retryable=False)
    if status in (408, 504):
        fail("timeout", provider, retryable=True)
    if status >= 500:
        fail("unavailable", provider, retryable=True)
    # 其他 4xx（多為請求格式問題）：模型端拒絕，視為回應不合法
    fail("invalid-response", provider, retryable=False)
