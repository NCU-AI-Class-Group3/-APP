"""概念卡的資料結構（獨立成檔，讓多個卡片檔共用而不循環匯入）。"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Concept:
    id: str
    module_id: str
    title: str
    keys: tuple[str, ...]
    basic: str
    advanced: str
    derivation: str
    source_ids: tuple[str, ...]
    page: str | None = None
