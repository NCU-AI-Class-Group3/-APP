"""KnowledgeBase.search 配接層（Adapter）、Issue #19 篩選參數與模式區分測試。"""

from __future__ import annotations

from pathlib import Path

from app.rag.adapter import RagKnowledgeBase
from app.rag.embedder import MockEmbedder
from app.rag.knowledge import KnowledgeBase, MockKnowledgeBase
from app.rag.models import RagConfig
from app.schemas import KnowledgeSearchResponse


def _accepts_protocol(kb: KnowledgeBase) -> KnowledgeSearchResponse:
    return KnowledgeSearchResponse(
        query="火星半徑",
        passages=kb.search("火星半徑", k=3),
        source=f"{kb.id}@{kb.version}",
    )


def test_rag_kb_bm25_only_maps_pr24_fields_and_satisfies_protocol() -> None:
    kb = RagKnowledgeBase.from_bm25_only(degraded_reason="onnx_model_unavailable")
    resp = _accepts_protocol(kb)
    dumped = resp.model_dump(by_alias=True)

    assert kb.mode == "bm25-degraded"
    assert kb.degraded_reason == "onnx_model_unavailable"
    assert kb.id == "rag-bm25+glossary"
    assert kb.source_id == f"rag-bm25+glossary@{kb.version}"
    assert len(resp.passages) == 3

    first = dumped["passages"][0]
    assert first["sourceUrl"].startswith("https://")
    assert first["retriever"] == "bm25+glossary"
    assert first["evidence"] in {"measured", "catalog", "derived", "definition", "explanation"}
    assert first["version"] >= 1
    assert first["retrievedAt"]
    assert first["license"]


def test_rag_kb_search_supports_issue19_filters() -> None:
    kb = RagKnowledgeBase.from_bm25_only()

    # 單一與組合篩選：body_ids、languages、categories
    en_mars = kb.search("火星溫度與大氣", k=5, body_ids=["mars"], languages=["en"])
    assert en_mars
    assert all(p.body_id == "mars" and p.language == "en" for p in en_mars)

    zh_orbit = kb.search("火星軌道公轉", k=5, body_ids=["mars"], languages=["zh-TW"], categories=["orbit"])
    assert zh_orbit
    assert all(p.body_id == "mars" and p.language == "zh-TW" and p.category == "orbit" for p in zh_orbit)

    # 空篩選集合回傳空清單
    assert kb.search("火星", k=3, body_ids=[]) == []
    assert kb.search("火星", k=3, languages=[]) == []
    assert kb.search("火星", k=3, categories=[]) == []

    # MockKnowledgeBase 亦相容篩選參數與 version
    mock_kb = MockKnowledgeBase()
    assert mock_kb.version == "0"
    mars_mock = mock_kb.search("火星有多大", k=3, body_ids=["mars"])
    assert mars_mock and all(p.body_id == "mars" for p in mars_mock)
    assert mock_kb.search("火星有多大", k=3, body_ids=["saturn"]) == []


def test_rag_kb_hybrid_uses_precomputed_cache_and_distinguishes_modes(tmp_path: Path) -> None:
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
    assert resp.source == f"hybrid-rrf-mock(fp32)@{kb2.version}"
    assert resp.passages[0].retriever == "hybrid-rrf-mock(fp32)"
    assert resp.passages[0].evidence is not None
    assert resp.passages[0].version == 1

    # 明確區分 Phase 0 fixture Mock、BM25 降級與 MockEmbedder 測試模式
    bm25_kb = RagKnowledgeBase.from_bm25_only()
    mock_fixture_kb = MockKnowledgeBase()
    assert len({mock_fixture_kb.id, bm25_kb.id, kb2.id}) == 3
    assert bm25_kb.mode != kb2.mode

    # search_hits 保留完整內部 RagRecord（含 license_id、additional_sources、content_hash）
    hits = kb2.search_hits("火星有多大", k=3, body_ids=["mars"])
    assert hits and hits[0].record is not None
    assert all(h.record is not None and h.record.body_id == "mars" for h in hits)
    assert hits[0].record.license_id in {"naif-free-use", "us-gov-public-domain", "own-wording"}
    assert hits[0].record.evidence in {"measured", "catalog", "derived", "definition", "explanation"}
