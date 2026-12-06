"""KnowledgeBase.search 配接層（Adapter）與現行契約相容性測試。"""

from __future__ import annotations

from pathlib import Path

from app.rag.adapter import RagKnowledgeBase
from app.rag.embedder import MockEmbedder
from app.rag.knowledge import KnowledgeBase, MockKnowledgeBase
from app.rag.models import RagConfig
from app.schemas import KnowledgeSearchResponse


def _accepts_protocol(kb: KnowledgeBase) -> KnowledgeSearchResponse:
    return KnowledgeSearchResponse(query="火星半徑", passages=kb.search("火星半徑", k=3), source=kb.id)


def test_rag_kb_bm25_only_satisfies_knowledge_base_protocol() -> None:
    kb = RagKnowledgeBase.from_bm25_only(degraded_reason="onnx_model_unavailable")
    resp = _accepts_protocol(kb)
    dumped = resp.model_dump(by_alias=True)

    assert kb.mode == "bm25-degraded"
    assert kb.degraded_reason == "onnx_model_unavailable"
    assert kb.id == "rag-bm25+glossary"
    assert len(resp.passages) == 3
    assert dumped["passages"][0]["sourceUrl"].startswith("https://")
    assert dumped["passages"][0]["retriever"] == "bm25+glossary"


def test_rag_kb_hybrid_uses_precomputed_cache_and_preserves_internal_fields(tmp_path: Path) -> None:
    cfg = RagConfig(index_cache_dir=tmp_path, quantization="fp32")
    embedder = MockEmbedder(dim=32, quantization="fp32")

    kb1 = RagKnowledgeBase.from_hybrid(cfg, embedder=embedder)
    assert kb1.mode == "hybrid-mock"
    assert kb1.cache_info is not None and kb1.cache_info.cache_hit is False
    assert embedder.passage_call_count == 1

    # 第二次啟動同設定應直接命中快取，不再重算文件向量
    kb2 = RagKnowledgeBase.from_hybrid(cfg, embedder=embedder)
    assert kb2.mode == "hybrid-mock"
    assert kb2.cache_info is not None and kb2.cache_info.cache_hit is True
    assert embedder.passage_call_count == 1

    resp = _accepts_protocol(kb2)
    assert len(resp.passages) == 3
    assert resp.source == "hybrid-rrf-mock(fp32)"
    assert resp.passages[0].retriever == "hybrid-rrf-mock(fp32)"

    # 明確區分 Phase 0 fixture Mock、BM25 降級與 MockEmbedder 測試模式
    bm25_kb = RagKnowledgeBase.from_bm25_only()
    mock_fixture_kb = MockKnowledgeBase()
    assert len({mock_fixture_kb.id, bm25_kb.id, kb2.id}) == 3
    assert bm25_kb.mode != kb2.mode

    # search_hits 保留 Issue #19 提案內部欄位（evidence、license_id 等）
    hits = kb2.search_hits("火星有多大", k=3)
    assert hits and hits[0].record is not None
    assert hits[0].record.license_id in {"naif-free-use", "us-gov-public-domain", "own-wording"}
    assert hits[0].record.evidence in {"catalog", "derived", "definition", "explanation"}
