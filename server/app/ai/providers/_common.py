"""Gemini／Ollama 共用：錯誤分類、結構化 JSON 驗證、安全例外映射。

安全規則：LlmError.message 只使用固定文字加狀態碼，**不**帶回應本文、例外字串、URL 或金鑰。
"""

from __future__ import annotations

import json
import re
import threading
import time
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


def post_bounded(
    client: httpx.Client, url: str, provider: str, *, timeout_s: float, **kwargs: Any
) -> tuple[int, bytes]:
    """POST 並限制「總」時間與回應大小，兩者都在接收過程中生效。

    httpx 的逾時是分段計時（慢速滴流可無限延長），因此在背景執行緒串流接收、呼叫端最多等 timeout_s；
    超時後背景執行緒在下一個區塊（或分段逾時）時自行結束。非 2xx 的本體同樣受大小限制。
    """
    outcome: dict[str, Any] = {}
    cancelled = threading.Event()
    deadline = time.monotonic() + timeout_s

    def run() -> None:
        try:
            with client.stream("POST", url, timeout=httpx.Timeout(timeout_s), **kwargs) as response:
                received = bytearray()
                for chunk in response.iter_bytes():
                    if cancelled.is_set() or time.monotonic() > deadline:
                        outcome["error"] = "timeout"
                        return
                    received += chunk
                    if len(received) > MAX_RESPONSE_BYTES:
                        outcome["error"] = "oversize"
                        return
                outcome["result"] = (response.status_code, bytes(received))
        except Exception as exc:  # noqa: BLE001 - 交給呼叫端映射為固定訊息
            outcome["exception"] = exc

    worker = threading.Thread(target=run, name=f"llm-{provider}", daemon=True)
    worker.start()
    worker.join(timeout_s)
    if worker.is_alive() or outcome.get("error") == "timeout" or time.monotonic() > deadline:
        cancelled.set()
        fail("timeout", provider, retryable=True)
    if outcome.get("error") == "oversize":
        fail("invalid-response", provider, retryable=True)
    if "exception" in outcome:
        map_transport_error(outcome["exception"], provider)
    if "result" not in outcome:
        fail("unavailable", provider, retryable=True)
    return outcome["result"]


def parse_json_body(body: bytes, provider: str) -> dict[str, Any]:
    try:
        data = json.loads(body)
    except (ValueError, UnicodeDecodeError, RecursionError):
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
    except (ValueError, RecursionError):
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
