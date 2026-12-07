"""模擬 Embedding、fp32/qint8 設定、語言平衡與快取讀寫／失效測試。"""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from app.rag.cache import CacheFingerprint, EmbeddingCache, compute_preprocess_sha256
from app.rag.dense import DenseRetriever, LangBalancedDenseRetriever
from app.rag.embedder import MockEmbedder, load_model_spec
from app.rag.loader import load_knowledge_jsonl
from app.rag.models import DEFAULT_MODELS_LOCK_PATH, PreprocessConfig, RagHit
from scripts.build_rag_index import build_index


def test_load_model_spec_supports_fp32_default_and_qint8_optional() -> None:
    fp32 = load_model_spec(DEFAULT_MODELS_LOCK_PATH, quantization="fp32")
    qint8 = load_model_spec(DEFAULT_MODELS_LOCK_PATH, quantization="qint8")

    assert fp32.model_name == "intfloat/multilingual-e5-small"
    assert fp32.model_rel_path == "onnx/model.onnx"
    assert qint8.model_rel_path == "onnx/model_qint8_avx512_vnni.onnx"
    assert fp32.model_sha256 != qint8.model_sha256
    assert fp32.tokenizer_sha256 == qint8.tokenizer_sha256

    with pytest.raises(ValueError):
        load_model_spec(DEFAULT_MODELS_LOCK_PATH, quantization="int4")  # type: ignore[arg-type]


def test_mock_embedder_is_deterministic_and_unit_normalized() -> None:
    emb = MockEmbedder(dim=32)
    v1 = emb.embed_query("火星半徑")
    v2 = emb.embed_query("火星半徑")
    assert v1 == v2
    assert len(v1) == 32
    assert math.sqrt(sum(x * x for x in v1)) == pytest.approx(1.0, abs=1e-6)


def test_lang_balanced_dense_counteracts_same_language_bias() -> None:
    kb = load_knowledge_jsonl()
    records = kb.records
    zh_ids = [r.id for r in records if r.language == "zh-TW"]
    en_ids = [r.id for r in records if r.language == "en"]

    # 模擬 e5-small 的同語言偏好：所有 zh-TW 分數都高於 en，但 en 的第一名是真正正解
    class _BiasedDense:
        name = "biased-dense"

        def search(self, query: str, k: int = 10) -> list[RagHit]:
            del query
            hits = [RagHit(doc_id, 0.90 - i * 0.001) for i, doc_id in enumerate(zh_ids)]
            hits += [RagHit(doc_id, 0.80 - i * 0.001) for i, doc_id in enumerate(en_ids)]
            return hits[:k]

    balanced = LangBalancedDenseRetriever(_BiasedDense(), records, c=60, depth=10)  # type: ignore[arg-type]
    top = balanced.search("火星表面氣壓", k=4)
    top_langs = {next(r.language for r in records if r.id == h.id) for h in top[:2]}
    assert top_langs == {"zh-TW", "en"}
    assert en_ids[0] in {h.id for h in top[:2]}


def test_embedding_cache_hit_and_all_five_invalidation_rules(tmp_path: Path) -> None:
    kb = load_knowledge_jsonl()
    cache = EmbeddingCache(tmp_path)
    embedder = MockEmbedder(dim=16, quantization="fp32")
    fp = CacheFingerprint.from_components(data_sha256=kb.data_sha256, embedder=embedder)

    # 首次建置：cache miss，呼叫一次 embed_passages
    first = cache.load_or_build(kb.records, embedder, fp)
    assert first.cache_hit is False
    assert first.invalidation_reason == "cache_missing"
    assert embedder.passage_call_count == 1
    assert len(first.vectors) == 85 and first.dim == 16

    # 第二次載入：cache hit，不重新計算向量
    second = cache.load_or_build(kb.records, embedder, fp)
    assert second.cache_hit is True
    assert second.invalidation_reason is None
    assert embedder.passage_call_count == 1
    assert second.vectors[0] == pytest.approx(first.vectors[0], abs=1e-6)

    doc_ids = [r.id for r in kb.records]

    # 1. 資料雜湊變更
    fp_data = CacheFingerprint(
        data_sha256="deadbeef" * 8,
        model_name=fp.model_name,
        model_revision=fp.model_revision,
        quantization=fp.quantization,
        model_file_sha256=fp.model_file_sha256,
        preprocess_sha256=fp.preprocess_sha256,
        index_version=fp.index_version,
    )
    assert cache.inspect(fp_data, doc_ids).reason == "data_sha256_mismatch"

    # 2. 模型版本變更
    fp_model = CacheFingerprint(
        data_sha256=fp.data_sha256,
        model_name=fp.model_name,
        model_revision="mock-rev-2",
        quantization=fp.quantization,
        model_file_sha256=fp.model_file_sha256,
        preprocess_sha256=fp.preprocess_sha256,
        index_version=fp.index_version,
    )
    assert cache.inspect(fp_model, doc_ids).reason == "model_version_mismatch"

    # 3. 量化模式／模型檔雜湊變更（qint8 與 fp32 分開快取，同量化改模型檔雜湊亦失效）
    fp_qint8 = CacheFingerprint(
        data_sha256=fp.data_sha256,
        model_name=fp.model_name,
        model_revision=fp.model_revision,
        quantization="qint8",
        model_file_sha256="qint8-sha256",
        preprocess_sha256=fp.preprocess_sha256,
        index_version=fp.index_version,
    )
    assert cache.inspect(fp_qint8, doc_ids).reason == "cache_missing"
    fp_quant_file = CacheFingerprint(
        data_sha256=fp.data_sha256,
        model_name=fp.model_name,
        model_revision=fp.model_revision,
        quantization="fp32",
        model_file_sha256="changed-onnx-sha256",
        preprocess_sha256=fp.preprocess_sha256,
        index_version=fp.index_version,
    )
    assert cache.inspect(fp_quant_file, doc_ids).reason == "quantization_mismatch"

    # 4. 前處理設定變更
    fp_preprocess = CacheFingerprint(
        data_sha256=fp.data_sha256,
        model_name=fp.model_name,
        model_revision=fp.model_revision,
        quantization=fp.quantization,
        model_file_sha256=fp.model_file_sha256,
        preprocess_sha256=compute_preprocess_sha256(PreprocessConfig(max_length=256)),
        index_version=fp.index_version,
    )
    assert cache.inspect(fp_preprocess, doc_ids).reason == "preprocess_mismatch"

    # 5. 索引版本變更
    fp_idx = CacheFingerprint(
        data_sha256=fp.data_sha256,
        model_name=fp.model_name,
        model_revision=fp.model_revision,
        quantization=fp.quantization,
        model_file_sha256=fp.model_file_sha256,
        preprocess_sha256=fp.preprocess_sha256,
        index_version="rag-index-v2",
    )
    assert cache.inspect(fp_idx, doc_ids).reason == "index_version_mismatch"

    # 失效時 load_or_build 自動重建
    rebuilt = cache.load_or_build(kb.records, embedder, fp_idx)
    assert rebuilt.cache_hit is False
    assert rebuilt.invalidation_reason == "index_version_mismatch"
    assert embedder.passage_call_count == 2


def test_embedding_cache_detects_corrupted_files_and_rebuilds(tmp_path: Path) -> None:
    kb = load_knowledge_jsonl()
    cache = EmbeddingCache(tmp_path)
    embedder = MockEmbedder(dim=8)
    fp = CacheFingerprint.from_components(data_sha256=kb.data_sha256, embedder=embedder)

    cache.load_or_build(kb.records, embedder, fp)

    # 竄改向量檔
    vpath = cache.vectors_path("fp32")
    raw = bytearray(vpath.read_bytes())
    raw[0] ^= 0xFF
    vpath.write_bytes(bytes(raw))
    assert cache.inspect(fp, [r.id for r in kb.records]).reason == "corrupted_vectors"

    # 竄改 meta.json
    cache.meta_path("fp32").write_text("{broken json", encoding="utf-8")
    assert cache.inspect(fp, [r.id for r in kb.records]).reason == "corrupted_meta"

    rebuilt = cache.load_or_build(kb.records, embedder, fp)
    assert rebuilt.cache_hit is False
    assert rebuilt.invalidation_reason == "corrupted_meta"
    assert cache.inspect(fp, [r.id for r in kb.records]).valid is True


def test_build_rag_index_workflow_with_mock_embedder(tmp_path: Path) -> None:
    before = build_index(index_cache_dir=tmp_path, check_only=True, use_mock=True)
    assert before["valid"] is False
    assert before["reason"] == "cache_missing"

    built = build_index(index_cache_dir=tmp_path, use_mock=True)
    assert built["cacheHit"] is False
    assert built["records"] == 85

    after = build_index(index_cache_dir=tmp_path, check_only=True, use_mock=True)
    assert after["valid"] is True

    second_build = build_index(index_cache_dir=tmp_path, use_mock=True)
    assert second_build["cacheHit"] is True

    meta = json.loads((tmp_path / "embeddings_fp32.meta.json").read_text(encoding="utf-8"))
    assert meta["rows"] == 85
    assert meta["fingerprint"]["quantization"] == "fp32"
