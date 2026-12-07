"""知識庫檢索（負責人：C）。

`KnowledgeBase` 為介面（Phase 2A 對齊 Issue #19：含 version 與 body_ids／languages／categories 篩選參數）；
`MockKnowledgeBase` 以關鍵字重疊計分，資料來自 shared/fixtures/knowledge.json。
get_knowledge_base() 依設定建立（app/rag/factory.py）；MockKnowledgeBase 僅供測試。
"""

from collections.abc import Sequence
from functools import cache
import re
from typing import Literal, Protocol

from app.fixtures import load_fixture
from app.schemas import KnowledgeCategory, KnowledgePassage

KnowledgeLanguage = Literal["zh-TW", "en"]


class KnowledgeBase(Protocol):
    id: str
    version: str

    def search(
        self,
        query: str,
        k: int = 3,
        *,
        body_ids: Sequence[str] | None = None,
        languages: Sequence[KnowledgeLanguage] | None = None,
        categories: Sequence[KnowledgeCategory] | None = None,
    ) -> list[KnowledgePassage]: ...


# 中文以單字、英數以單字為 token；Mock 用途已足夠
_TOKEN = re.compile(r"[a-z0-9]+|[一-鿿]", re.IGNORECASE)
_STOP = set("的是有多大少嗎呢什麼麼個和與在")


def _tokens(text: str) -> set[str]:
    return {t.lower() for t in _TOKEN.findall(text)} - _STOP


class MockKnowledgeBase:
    id = "mock-keyword"
    version = "0"

    def __init__(self) -> None:
        raw = load_fixture("knowledge")["passages"]
        self._passages = [(p, _tokens(p["title"] + p["text"])) for p in raw]

    def search(
        self,
        query: str,
        k: int = 3,
        *,
        body_ids: Sequence[str] | None = None,
        languages: Sequence[KnowledgeLanguage] | None = None,
        categories: Sequence[KnowledgeCategory] | None = None,
    ) -> list[KnowledgePassage]:
        q = _tokens(query)
        if not q or k <= 0:
            return []
        body_set = set(body_ids) if body_ids is not None else None
        lang_set = set(languages) if languages is not None else None
        cat_set = set(categories) if categories is not None else None

        scored: list[tuple[float, dict]] = []
        for p, toks in self._passages:
            if body_set is not None and p.get("bodyId") not in body_set:
                continue
            if lang_set is not None and p.get("language") not in lang_set:
                continue
            if cat_set is not None and p.get("category") not in cat_set:
                continue
            score = len(q & toks) / len(q)
            if score > 0:
                scored.append((score, p))

        scored.sort(key=lambda s: s[0], reverse=True)
        return [KnowledgePassage.model_validate({**p, "score": round(score, 4)}) for score, p in scored[:k]]


@cache
def get_knowledge_base() -> KnowledgeBase:
    from app.config import get_settings
    from app.rag.factory import build_knowledge_base

    return build_knowledge_base(get_settings())
