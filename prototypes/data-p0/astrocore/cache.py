"""本機檔案快取：以請求內容 SHA-256 為鍵，記錄擷取時間與來源，支援 TTL 與「過期但可用」的離線降級。

策略（提案，待 A 確認後端實作）：
- fresh：在 TTL 內直接回傳快取。
- 過期：嘗試重新擷取；失敗時回傳舊資料並標記 stale=True（離線降級）。
- 無快取且擷取失敗：拋出 SourceUnavailable，由呼叫端決定是否改用近似模型。
快取中絕不存放 API Key（key 由呼叫端在 cache_key_params 中排除）。
"""
from __future__ import annotations

import hashlib
import json
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

DEFAULT_CACHE_DIR = Path(os.environ.get("ASTRO_CACHE_DIR", Path(__file__).resolve().parents[1] / ".cache"))


class SourceUnavailable(RuntimeError):
    """遠端資料來源失敗且沒有任何快取可用。"""


@dataclass
class CacheResult:
    payload: Any
    fetched_at: float
    from_cache: bool
    stale: bool
    key: str


class FileCache:
    def __init__(self, namespace: str, ttl_s: float, root: Path = DEFAULT_CACHE_DIR):
        self.dir = Path(root) / namespace
        self.ttl_s = ttl_s
        self.dir.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def make_key(params: dict) -> str:
        canon = json.dumps(params, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
        return hashlib.sha256(canon.encode("utf-8")).hexdigest()[:32]

    def _path(self, key: str) -> Path:
        return self.dir / f"{key}.json"

    def read(self, key: str) -> dict | None:
        p = self._path(key)
        if not p.exists():
            return None
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            return None  # 損毀的快取視為不存在

    def write(self, key: str, payload: Any, meta: dict) -> None:
        tmp = self._path(key).with_suffix(".tmp")
        tmp.write_text(json.dumps({"fetched_at": time.time(), "meta": meta, "payload": payload},
                                  ensure_ascii=False), encoding="utf-8")
        tmp.replace(self._path(key))  # 原子替換，避免寫入一半

    def get_or_fetch(self, cache_key_params: dict, fetch: Callable[[], Any], meta: dict | None = None,
                     now: float | None = None) -> CacheResult:
        key = self.make_key(cache_key_params)
        now = time.time() if now is None else now
        cached = self.read(key)
        if cached and now - cached["fetched_at"] <= self.ttl_s:
            return CacheResult(cached["payload"], cached["fetched_at"], True, False, key)
        try:
            payload = fetch()
        except Exception as exc:  # noqa: BLE001 — 任何擷取失敗都走降級
            if cached:
                return CacheResult(cached["payload"], cached["fetched_at"], True, True, key)
            raise SourceUnavailable(f"fetch failed and no cache: {exc}") from exc
        self.write(key, payload, {**(meta or {}), "params": cache_key_params})
        return CacheResult(payload, now, False, False, key)
