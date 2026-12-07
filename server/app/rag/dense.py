"""Dense 向量檢索器與語言平衡（LangBalanced）包裝器。

支援直接載入預計算文件向量（避免每次啟動重算）；有 numpy 時使用向量化點積，
無 numpy 時自動以純 Python 內積執行。
"""

from __future__ import annotations

from collections.abc import Sequence

from app.rag.cache import CacheFingerprint, CachedEmbeddings, EmbeddingCache
from app.rag.embedder import Embedder
from app.rag.models import INDEX_FORMAT_VERSION, KnowledgeLanguage, RagHit, RagRecord
from app.rag.rrf import reciprocal_rank_fusion

try:
    import numpy as _np
except ImportError:  # pragma: no cover - CI 無 numpy 環境
    _np = None


class DenseRetriever:
    """以餘弦相似度（已 L2 正規化之點積）進行檢索的 Dense 檢索器。"""

    def __init__(
        self,
        records: Sequence[RagRecord],
        embedder: Embedder,
        vectors: Sequence[Sequence[float]],
        *,
        name: str | None = None,
    ) -> None:
        if len(records) != len(vectors):
            raise ValueError("records 與 vectors 筆數必須相同")
        self._records = tuple(records)
        self._ids = [r.id for r in self._records]
        self._embedder = embedder
        self.name = name or f"dense-e5-small[{embedder.quantization}]"
        if _np is not None:
            self._mat_np = _np.asarray(vectors, dtype=_np.float32)
            self._mat_py: list[list[float]] | None = None
        else:
            self._mat_np = None
            self._mat_py = [list(v) for v in vectors]

    @classmethod
    def from_cache(
        cls,
        records: Sequence[RagRecord],
        embedder: Embedder,
        cache: EmbeddingCache,
        *,
        data_sha256: str,
        index_version: str = INDEX_FORMAT_VERSION,
        batch_size: int = 16,
        force_rebuild: bool = False,
    ) -> tuple[DenseRetriever, CachedEmbeddings]:
        """透過 EmbeddingCache 載入或預計算文件向量並建立 DenseRetriever。"""
        fp = CacheFingerprint.from_components(
            data_sha256=data_sha256,
            embedder=embedder,
            index_version=index_version,
        )
        cached = cache.load_or_build(
            records,
            embedder,
            fp,
            batch_size=batch_size,
            force_rebuild=force_rebuild,
        )
        return cls(records, embedder, cached.vectors), cached

    def search(self, query: str, k: int = 10) -> list[RagHit]:
        if k <= 0 or not self._records:
            return []
        q_vec = self._embedder.embed_query(query)
        if self._mat_np is not None and _np is not None:
            q_arr = _np.asarray(q_vec, dtype=_np.float32)
            scores = (self._mat_np @ q_arr).tolist()
        else:
            assert self._mat_py is not None
            scores = [sum(a * b for a, b in zip(row, q_vec)) for row in self._mat_py]

        scored = sorted(
            ((float(s), idx) for idx, s in enumerate(scores)),
            key=lambda item: (-item[0], self._ids[item[1]]),
        )[:k]
        return [
            RagHit(
                id=self._ids[idx],
                score=score,
                retriever=self.name,
                record=self._records[idx],
            )
            for score, idx in scored
        ]


class LangBalancedDenseRetriever:
    """分語言各取前 depth 名再以 RRF 合併，抵銷 multilingual-e5-small 的同語言偏好。"""

    def __init__(
        self,
        dense: DenseRetriever,
        records: Sequence[RagRecord],
        *,
        c: int = 60,
        depth: int = 10,
        languages: Sequence[KnowledgeLanguage] = ("zh-TW", "en"),
    ) -> None:
        self._dense = dense
        self._records = tuple(records)
        self._by_id = {r.id: r for r in self._records}
        self._lang = {r.id: r.language for r in self._records}
        self.c = c
        self.depth = depth
        self.languages = tuple(languages)
        self.name = f"{dense.name}+lang-balanced"

    def search(self, query: str, k: int = 10) -> list[RagHit]:
        if k <= 0 or not self._records:
            return []
        all_hits = self._dense.search(query, k=len(self._records))
        per_lang_lists = [
            [h for h in all_hits if self._lang.get(h.id) == lang][: self.depth]
            for lang in self.languages
        ]
        return reciprocal_rank_fusion(
            per_lang_lists,
            c=self.c,
            k=k,
            retriever_name=self.name,
            records_by_id=self._by_id,
        )
