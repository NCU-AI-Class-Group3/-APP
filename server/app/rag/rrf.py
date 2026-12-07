"""Reciprocal Rank Fusion (RRF) 排名融合模組。"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol

from app.rag.models import RagHit, RagRecord


class Retriever(Protocol):
    """RAG 內部檢索器共用介面。"""

    name: str

    def search(self, query: str, k: int = 10) -> list[RagHit]: ...


def reciprocal_rank_fusion(
    ranked_lists: Sequence[Sequence[RagHit]],
    *,
    c: int = 60,
    k: int = 10,
    retriever_name: str = "rrf",
    records_by_id: dict[str, RagRecord] | None = None,
) -> list[RagHit]:
    """將多個排序清單以 RRF 融合：score = Σ 1 / (c + rank)。

    分數只在同一次呼叫內可比較；同分時依文件 id 升冪做決定性排序。
    """
    if k <= 0:
        return []
    if c < 0:
        raise ValueError("RRF 常數 c 必須為非負整數")

    fused: dict[str, float] = {}
    hit_records: dict[str, RagRecord] = {}

    for results in ranked_lists:
        for rank, hit in enumerate(results, start=1):
            fused[hit.id] = fused.get(hit.id, 0.0) + 1.0 / (c + rank)
            if hit.record is not None and hit.id not in hit_records:
                hit_records[hit.id] = hit.record

    ordered = sorted(fused.items(), key=lambda item: (-item[1], item[0]))[:k]
    return [
        RagHit(
            id=doc_id,
            score=float(score),
            retriever=retriever_name,
            record=hit_records.get(doc_id) or (records_by_id.get(doc_id) if records_by_id else None),
        )
        for doc_id, score in ordered
    ]


class HybridRRFRetriever:
    """混合 RRF 檢索器（預設組合 ExpandedBM25 與 LangBalancedDense）。"""

    def __init__(
        self,
        retrievers: Sequence[Retriever],
        *,
        c: int = 60,
        depth: int = 20,
        name: str | None = None,
    ) -> None:
        if len(retrievers) < 2:
            raise ValueError("HybridRRFRetriever 至少需要兩個子檢索器")
        self._retrievers = tuple(retrievers)
        self.c = c
        self.depth = depth
        self.name = name or f"hybrid-rrf({'+'.join(r.name for r in self._retrievers)})"

    def search(self, query: str, k: int = 10) -> list[RagHit]:
        if k <= 0:
            return []
        fetch_depth = max(self.depth, k)
        ranked_lists = [r.search(query, k=fetch_depth) for r in self._retrievers]
        return reciprocal_rank_fusion(
            ranked_lists,
            c=self.c,
            k=k,
            retriever_name=self.name,
        )
