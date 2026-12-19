"""知識庫 JSONL 載入與來源／授權驗證模組。"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

from pydantic import ValidationError

from app.rag.models import DEFAULT_KB_PATH, RagRecord


class KnowledgeValidationError(ValueError):
    """知識庫載入或來源／授權驗證失敗時拋出。"""


@dataclass(frozen=True)
class LoadedKnowledgeBase:
    """已通過驗證的知識庫快照。"""

    records: tuple[RagRecord, ...]
    data_sha256: str
    path: Path

    @property
    def by_id(self) -> dict[str, RagRecord]:
        return {r.id: r for r in self.records}


def compute_file_sha256(path: Path) -> str:
    """計算檔案完整內容的 SHA-256 十六進位字串。"""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_knowledge_jsonl(
    path: Path = DEFAULT_KB_PATH,
    *,
    expected_sha256: str | None = None,
) -> LoadedKnowledgeBase:
    """載入並驗證知識庫 JSONL。

    驗證項目：
    1. 檔案存在且為合法 UTF-8 JSONL。
    2. 每一筆紀錄符合 RagRecord（必填來源、URL、取得日期、已核准 licenseId 與 license）。
    3. 拒絕任何 unverified 授權或重複 id。
    4. 若提供 expected_sha256，驗證檔案雜湊一致。
    """
    kb_path = Path(path)
    if not kb_path.is_file():
        raise KnowledgeValidationError(f"找不到知識庫檔案：{kb_path}")

    data_sha256 = compute_file_sha256(kb_path)
    if expected_sha256 is not None and data_sha256 != expected_sha256:
        raise KnowledgeValidationError(
            f"知識庫檔案雜湊不符：預期 {expected_sha256}，實際 {data_sha256}"
        )

    records: list[RagRecord] = []
    seen_ids: set[str] = set()

    raw_text = kb_path.read_text(encoding="utf-8")
    for lineno, line in enumerate(raw_text.splitlines(), start=1):
        stripped = line.strip()
        if not stripped:
            continue
        try:
            payload = json.loads(stripped)
        except json.JSONDecodeError as exc:
            raise KnowledgeValidationError(f"知識庫第 {lineno} 行 JSON 格式錯誤：{exc}") from exc

        if not isinstance(payload, dict):
            raise KnowledgeValidationError(f"知識庫第 {lineno} 行必須為 JSON 物件")

        try:
            record = RagRecord.model_validate(payload)
        except ValidationError as exc:
            raise KnowledgeValidationError(f"知識庫第 {lineno} 行驗證失敗：{exc}") from exc

        if record.id in seen_ids:
            raise KnowledgeValidationError(f"知識庫第 {lineno} 行出現重複紀錄 id：{record.id!r}")
        seen_ids.add(record.id)
        records.append(record)

    if not records:
        raise KnowledgeValidationError(f"知識庫檔案為空：{kb_path}")

    return LoadedKnowledgeBase(records=tuple(records), data_sha256=data_sha256, path=kb_path)
