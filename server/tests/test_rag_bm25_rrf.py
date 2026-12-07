"""BM25 中文字元檢索、術語表擴充與 RRF 排名融合測試（不依賴 ONNX 模型）。"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.rag.bm25 import BM25Retriever, ExpandedBM25Retriever, tokenize
from app.rag.glossary import DEFAULT_BODY_NAMES_ZH_EN, load_body_names_from_catalog, resolve_body_names
from app.rag.loader import load_knowledge_jsonl
from app.rag.models import DEFAULT_BODY_CATALOG_PATH, RagHit
from app.rag.rrf import HybridRRFRetriever, reciprocal_rank_fusion


def test_tokenize_handles_cjk_unigram_bigram_and_alnum() -> None:
    toks = tokenize("Mars 的表面重力 3.71 m/s2")
    assert "mars" in toks
    assert "3.71" in toks
    assert "的" not in toks
    assert "表" in toks and "面" in toks
    assert "表面" in toks and "面重" in toks and "重力" in toks

    bigram_only = tokenize("表面重力", bigram_only=True)
    assert "表" not in bigram_only
    assert bigram_only == ["表面", "面重", "重力"]


def test_bm25_and_glossary_expansion_on_real_85_kb() -> None:
    kb = load_knowledge_jsonl()
    bm25 = BM25Retriever(kb.records)
    expanded = ExpandedBM25Retriever(kb.records)

    zh_hits = bm25.search("火星的大小與質量", k=5)
    assert zh_hits
    assert any(h.id == "cat-mars-physical-zh" for h in zh_hits[:3])

    expanded_query = expanded.expand("土星有沒有光環與磁場")
    assert "Saturn" in expanded_query
    assert "ring system" in expanded_query
    assert "magnetic field" in expanded_query

    # 跨語言：繁中查英文 NSSDC 紀錄（土星磁場／光環只在英文 NSSDC）
    xl_hits = expanded.search("土星有光環和磁場嗎", k=5)
    assert any(h.record is not None and h.record.body_id == "saturn" and h.record.language == "en" for h in xl_hits)


def test_bm25_empty_or_unmatched_query() -> None:
    kb = load_knowledge_jsonl()
    bm25 = BM25Retriever(kb.records)
    assert bm25.search("", k=5) == []
    assert bm25.search("xyzzyplughnotfound", k=5) == []


def test_reciprocal_rank_fusion_exact_scores_and_deterministic_tie_break() -> None:
    list_a = [RagHit("doc-b", 10.0), RagHit("doc-a", 8.0)]
    list_b = [RagHit("doc-a", 0.9), RagHit("doc-c", 0.8)]

    fused = reciprocal_rank_fusion([list_a, list_b], c=60, k=3)
    assert [h.id for h in fused] == ["doc-a", "doc-b", "doc-c"]
    assert fused[0].score == pytest.approx(1 / 62 + 1 / 61)
    assert fused[1].score == pytest.approx(1 / 61)
    assert fused[2].score == pytest.approx(1 / 62)

    # 同分時依 id 升冪決定性排序
    tie = reciprocal_rank_fusion([[RagHit("doc-z", 1.0)], [RagHit("doc-a", 1.0)]], c=60, k=2)
    assert [h.id for h in tie] == ["doc-a", "doc-z"]


def test_hybrid_rrf_retriever_combines_multiple_retrievers() -> None:
    class _StubRetriever:
        def __init__(self, name: str, hits: list[RagHit]) -> None:
            self.name = name
            self._hits = hits

        def search(self, query: str, k: int = 10) -> list[RagHit]:
            del query
            return self._hits[:k]

    r1 = _StubRetriever("a", [RagHit("d1", 5.0), RagHit("d2", 3.0)])
    r2 = _StubRetriever("b", [RagHit("d2", 0.95), RagHit("d3", 0.7)])
    hybrid = HybridRRFRetriever([r1, r2], c=60, depth=10)

    hits = hybrid.search("test", k=3)
    assert hits[0].id == "d2"
    assert hits[0].retriever == "hybrid-rrf(a+b)"
    assert {h.id for h in hits} == {"d1", "d2", "d3"}


def test_glossary_reads_shared_body_catalog_and_respects_injection(tmp_path: Path) -> None:
    loaded = load_body_names_from_catalog(DEFAULT_BODY_CATALOG_PATH)
    assert len(loaded) == 10
    assert loaded["火星"] == "Mars"
    assert loaded["土星"] == "Saturn"
    assert loaded["月球"] == "Moon"

    # 預設從 shared/catalog/bodyCatalog.json 讀取
    resolved_default = resolve_body_names()
    assert resolved_default == loaded

    # 呼叫端明確注入 body_names 時，應優先覆蓋目錄來源
    injected = {"冥王星": "Pluto"}
    assert resolve_body_names(body_names=injected) == injected
    assert resolve_body_names(body_names={}) == {}

    # 目錄檔不存在時安全退回內建 DEFAULT_BODY_NAMES_ZH_EN
    missing = tmp_path / "nonexistent_catalog.json"
    assert resolve_body_names(catalog_path=missing) == DEFAULT_BODY_NAMES_ZH_EN
