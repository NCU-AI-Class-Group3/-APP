"""知識庫檢索（負責人：C）。

`KnowledgeBase` 為介面（A 定義，AI Agent 依賴它）；`MockKnowledgeBase` 以關鍵字重疊計分，
資料來自 shared/fixtures/knowledge.json。C 在 Phase 3 以 embedding 檢索取代，`get_knowledge_base()` 改回傳新實作。
"""

import re
from functools import cache
from typing import Protocol

from app.fixtures import load_fixture
from app.schemas import KnowledgePassage


class KnowledgeBase(Protocol):
    id: str

    def search(self, query: str, k: int = 3) -> list[KnowledgePassage]: ...


# 中文以單字、英數以單字為 token；Mock 用途已足夠
_TOKEN = re.compile(r"[a-z0-9]+|[一-鿿]", re.IGNORECASE)
_STOP = set("的是有多大少嗎呢什麼麼個和與在")


def _tokens(text: str) -> set[str]:
    return {t.lower() for t in _TOKEN.findall(text)} - _STOP


class MockKnowledgeBase:
    id = "mock-keyword"

    def __init__(self) -> None:
        raw = load_fixture("knowledge")["passages"]
        self._passages = [(p, _tokens(p["title"] + p["text"])) for p in raw]

    def search(self, query: str, k: int = 3) -> list[KnowledgePassage]:
        q = _tokens(query)
        if not q:
            return []
        scored = [(len(q & toks) / len(q), p) for p, toks in self._passages]
        scored = [s for s in scored if s[0] > 0]
        scored.sort(key=lambda s: s[0], reverse=True)
        return [KnowledgePassage.model_validate({**p, "score": round(score, 4)}) for score, p in scored[:k]]


@cache
def get_knowledge_base() -> KnowledgeBase:
    return MockKnowledgeBase()
