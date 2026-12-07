"""KnowledgeBase.search 介面配接層（Adapter）。

本模組負責將 RAG 內部檢索結果（RagHit / RagRecord）轉換為 PR #24 / Issue #19 共用契約的
KnowledgePassage，實作 app.rag.knowledge.KnowledgeBase Protocol（含 version 與 body_ids／
languages／categories 篩選參數），以便整合階段無痛切換 get_knowledge_base()。
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Literal

from app.rag.bm25 import ExpandedBM25Retriever
from app.rag.cache import CachedEmbeddings, EmbeddingCache
from app.rag.dense import DenseRetriever, LangBalancedDenseRetriever
from app.rag.embedder import Embedder, MockEmbedder, OnnxE5Embedder
from app.rag.glossary import resolve_body_names
from app.rag.loader import LoadedKnowledgeBase, load_knowledge_jsonl
from app.rag.models import KnowledgeCategory, KnowledgeLanguage, RagConfig, RagHit, RagRecord
from app.rag.rrf import HybridRRFRetriever, Retriever
from app.schemas import KnowledgePassage

#: RAG 運作模式：明確區分正式 ONNX 混合、BM25 降級與 Mock 測試模式
RagMode = Literal["hybrid-onnx", "bm25-degraded", "hybrid-mock"]


def to_knowledge_passage(hit: RagHit, record: RagRecord) -> KnowledgePassage:
    """將內部 RagHit 與 RagRecord 轉為共用契約 KnowledgePassage（對齊 PR #24 / Issue #19）。

    映射包含 evidence、version、category、retrieved_at、license、language、retriever 等全部契約欄位；
    額外內部資訊（license_id、additional_sources、content_hash、source_updated_at）仍保留於 hit.record。
    """
    return KnowledgePassage(
        id=record.id,
        body_id=record.body_id,
        title=record.title,
        text=record.text,
        source_title=record.source_title,
        source_url=record.source_url,
        score=round(float(hit.score), 6),
        category=record.category,
        evidence=record.evidence,
        retrieved_at=record.retrieved_at,
        license=record.license,
        language=record.language,
        version=record.version,
        retriever=hit.retriever or None,
    )


class RagKnowledgeBase:
    """符合 app.rag.knowledge.KnowledgeBase Protocol 的 RAG 配接器。"""

    def __init__(
        self,
        records: Sequence[RagRecord],
        retriever: Retriever,
        *,
        kb_id: str | None = None,
        version: str = "1",
        mode: RagMode = "bm25-degraded",
        degraded_reason: str | None = None,
        cache_info: CachedEmbeddings | None = None,
    ) -> None:
        self._records = tuple(records)
        self._by_id = {r.id: r for r in self._records}
        self._retriever = retriever
        self.id = kb_id or retriever.name
        self.version = version
        self.mode: RagMode = mode
        self.degraded_reason = degraded_reason
        self.cache_info = cache_info

    @property
    def source_id(self) -> str:
        """對齊 KnowledgeSearchResponse.source 格式：'{id}@{version}'（Phase 2A C4）。"""
        return f"{self.id}@{self.version}"

    @property
    def records(self) -> tuple[RagRecord, ...]:
        return self._records

    @classmethod
    def from_bm25_only(
        cls,
        config: RagConfig | None = None,
        *,
        loaded_kb: LoadedKnowledgeBase | None = None,
        body_names: dict[str, str] | None = None,
        degraded_reason: str | None = None,
    ) -> RagKnowledgeBase:
        """建立不依賴 ONNX 模型的純 BM25＋術語表降級知識庫配接器。"""
        cfg = config or RagConfig()
        kb = loaded_kb or load_knowledge_jsonl(cfg.kb_path)
        resolved_names = resolve_body_names(body_names=body_names, catalog_path=cfg.body_catalog_path)
        bm25 = ExpandedBM25Retriever(
            kb.records,
            body_names=resolved_names,
            k1=cfg.bm25_k1,
            b=cfg.bm25_b,
            bigram_only=cfg.bm25_bigram_only,
        )
        return cls(
            kb.records,
            bm25,
            kb_id=f"rag-{bm25.name}",
            version=kb.data_sha256[:12],
            mode="bm25-degraded",
            degraded_reason=degraded_reason,
        )

    @classmethod
    def from_hybrid(
        cls,
        config: RagConfig | None = None,
        *,
        loaded_kb: LoadedKnowledgeBase | None = None,
        embedder: Embedder | None = None,
        cache: EmbeddingCache | None = None,
        body_names: dict[str, str] | None = None,
        force_rebuild: bool = False,
    ) -> RagKnowledgeBase:
        """建立完整最佳化混合 RRF（BM25＋術語表 ＋ e5-small 語言平衡）配接器。

        文件向量預設優先由本機 EmbeddingCache 載入，僅於缺檔或指紋失效時才重新計算。
        若傳入 MockEmbedder，會明確標記為 hybrid-mock 測試模式，不與正式 ONNX 混淆。
        """
        cfg = config or RagConfig()
        kb = loaded_kb or load_knowledge_jsonl(cfg.kb_path)
        active_embedder = embedder or OnnxE5Embedder(
            quantization=cfg.quantization,
            model_cache_dir=cfg.model_cache_dir,
            models_lock_path=cfg.models_lock_path,
            threads=cfg.intra_op_num_threads,
            preprocess=cfg.preprocess,
        )
        is_mock = isinstance(active_embedder, MockEmbedder)
        mode: RagMode = "hybrid-mock" if is_mock else "hybrid-onnx"
        hybrid_name = (
            f"hybrid-rrf-mock({active_embedder.quantization})"
            if is_mock
            else f"hybrid-rrf({active_embedder.quantization})"
        )
        active_cache = cache or EmbeddingCache(cfg.index_cache_dir)
        resolved_names = resolve_body_names(body_names=body_names, catalog_path=cfg.body_catalog_path)

        bm25 = ExpandedBM25Retriever(
            kb.records,
            body_names=resolved_names,
            k1=cfg.bm25_k1,
            b=cfg.bm25_b,
            bigram_only=cfg.bm25_bigram_only,
        )
        dense, cache_info = DenseRetriever.from_cache(
            kb.records,
            active_embedder,
            active_cache,
            data_sha256=kb.data_sha256,
            index_version=cfg.index_version,
            force_rebuild=force_rebuild,
        )
        lang_balanced = LangBalancedDenseRetriever(
            dense,
            kb.records,
            c=cfg.rrf_c,
            depth=cfg.lang_balance_depth,
            languages=cfg.languages,
        )
        hybrid = HybridRRFRetriever(
            [bm25, lang_balanced],
            c=cfg.rrf_c,
            depth=cfg.rrf_depth,
            name=hybrid_name,
        )
        return cls(
            kb.records,
            hybrid,
            kb_id=hybrid.name,
            version=kb.data_sha256[:12],
            mode=mode,
            cache_info=cache_info,
        )

    def search_hits(
        self,
        query: str,
        k: int = 3,
        *,
        body_ids: Sequence[str] | None = None,
        languages: Sequence[KnowledgeLanguage] | None = None,
        categories: Sequence[KnowledgeCategory] | None = None,
    ) -> list[RagHit]:
        """回傳包含完整內部 RagRecord 的檢索結果，支援 Issue #19 篩選參數。"""
        if k <= 0 or not query.strip():
            return []

        has_filter = body_ids is not None or languages is not None or categories is not None
        body_set = set(body_ids) if body_ids is not None else None
        lang_set = set(languages) if languages is not None else None
        cat_set = set(categories) if categories is not None else None
        if (body_set is not None and not body_set) or (lang_set is not None and not lang_set) or (
            cat_set is not None and not cat_set
        ):
            return []

        fetch_k = len(self._records) if has_filter else k
        hits = self._retriever.search(query, k=fetch_k)

        filtered: list[RagHit] = []
        for h in hits:
            rec = h.record or self._by_id.get(h.id)
            if rec is None:
                continue
            if body_set is not None and rec.body_id not in body_set:
                continue
            if lang_set is not None and rec.language not in lang_set:
                continue
            if cat_set is not None and rec.category not in cat_set:
                continue
            filtered.append(
                RagHit(
                    id=h.id,
                    score=h.score,
                    retriever=h.retriever or self.id,
                    record=rec,
                )
            )
            if len(filtered) >= k:
                break
        return filtered

    def search(
        self,
        query: str,
        k: int = 3,
        *,
        body_ids: Sequence[str] | None = None,
        languages: Sequence[KnowledgeLanguage] | None = None,
        categories: Sequence[KnowledgeCategory] | None = None,
    ) -> list[KnowledgePassage]:
        """實作 KnowledgeBase.search，回傳對齊共用契約的 KnowledgePassage 清單。"""
        hits = self.search_hits(
            query,
            k=k,
            body_ids=body_ids,
            languages=languages,
            categories=categories,
        )
        return [to_knowledge_passage(h, self._by_id[h.id]) for h in hits]
