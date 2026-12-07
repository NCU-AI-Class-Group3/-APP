"""可重現的 RAG 文件向量預計算與本機快取建置腳本。

用途：在服務啟動前離線計算知識庫文件向量並寫入本機快取（server/data/cache/rag/，不進 Git），
避免每次啟動重新計算文件 embedding。

用法：
  python server/scripts/build_rag_index.py                      # 建置預設 fp32 快取
  python server/scripts/build_rag_index.py --quantization qint8 # 建置低記憶體 qint8 快取
  python server/scripts/build_rag_index.py --check              # 僅檢查現有快取是否有效
  python server/scripts/build_rag_index.py --force              # 強制重新計算並覆寫快取
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

SERVER_ROOT = Path(__file__).resolve().parents[1]
if str(SERVER_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVER_ROOT))

from app.rag.cache import CacheFingerprint, EmbeddingCache  # noqa: E402
from app.rag.embedder import Embedder, MockEmbedder, OnnxE5Embedder  # noqa: E402
from app.rag.loader import load_knowledge_jsonl  # noqa: E402
from app.rag.models import (  # noqa: E402
    DEFAULT_INDEX_CACHE_DIR,
    DEFAULT_KB_PATH,
    DEFAULT_MODEL_CACHE_DIR,
    DEFAULT_MODELS_LOCK_PATH,
    INDEX_FORMAT_VERSION,
    PreprocessConfig,
    QuantizationMode,
)


def build_index(
    *,
    kb_path: Path = DEFAULT_KB_PATH,
    models_lock_path: Path = DEFAULT_MODELS_LOCK_PATH,
    model_cache_dir: Path = DEFAULT_MODEL_CACHE_DIR,
    index_cache_dir: Path = DEFAULT_INDEX_CACHE_DIR,
    quantization: QuantizationMode = "fp32",
    threads: int = 4,
    batch_size: int = 16,
    force: bool = False,
    check_only: bool = False,
    use_mock: bool = False,
    embedder: Embedder | None = None,
) -> dict[str, object]:
    """執行離線索引建置或快取有效性檢查，回傳結構化摘要。"""
    kb = load_knowledge_jsonl(kb_path)
    preprocess = PreprocessConfig()
    active_embedder: Embedder
    if embedder is not None:
        active_embedder = embedder
    elif use_mock:
        active_embedder = MockEmbedder(quantization=quantization, preprocess=preprocess)
    else:
        active_embedder = OnnxE5Embedder(
            quantization=quantization,
            model_cache_dir=model_cache_dir,
            models_lock_path=models_lock_path,
            threads=threads,
            preprocess=preprocess,
        )

    cache = EmbeddingCache(index_cache_dir)
    fp = CacheFingerprint.from_components(
        data_sha256=kb.data_sha256,
        embedder=active_embedder,
        index_version=INDEX_FORMAT_VERSION,
    )
    doc_ids = [r.id for r in kb.records]

    if check_only:
        status = cache.inspect(fp, doc_ids)
        return {
            "mode": "check",
            "valid": status.valid,
            "reason": status.reason,
            "records": len(kb.records),
            "dim": status.dim,
            "quantization": quantization,
            "cacheDir": str(index_cache_dir),
            "fingerprint": fp.to_dict(),
        }

    cached = cache.load_or_build(
        kb.records,
        active_embedder,
        fp,
        batch_size=batch_size,
        force_rebuild=force,
    )
    return {
        "mode": "build",
        "cacheHit": cached.cache_hit,
        "invalidationReason": cached.invalidation_reason,
        "records": len(cached.doc_ids),
        "dim": cached.dim,
        "quantization": quantization,
        "metaPath": str(cache.meta_path(quantization)),
        "vectorsPath": str(cache.vectors_path(quantization)),
        "fingerprint": fp.to_dict(),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="預計算 Astro Map RAG 文件向量與本機快取")
    parser.add_argument("--kb", type=Path, default=DEFAULT_KB_PATH, help="知識庫 JSONL 路徑")
    parser.add_argument("--lock", type=Path, default=DEFAULT_MODELS_LOCK_PATH, help="models.lock.json 路徑")
    parser.add_argument("--model-cache-dir", type=Path, default=DEFAULT_MODEL_CACHE_DIR, help="ONNX 模型快取目錄")
    parser.add_argument("--index-cache-dir", type=Path, default=DEFAULT_INDEX_CACHE_DIR, help="文件向量快取目錄")
    parser.add_argument("--quantization", choices=("fp32", "qint8"), default="fp32", help="量化模式（預設 fp32）")
    parser.add_argument("--threads", type=int, default=4, help="ONNX CPU 推論執行緒數")
    parser.add_argument("--batch-size", type=int, default=16, help="向量化批次大小")
    parser.add_argument("--force", action="store_true", help="忽略現有快取強制重建")
    parser.add_argument("--check", action="store_true", help="僅檢查快取是否有效（無效回傳非 0）")
    parser.add_argument("--mock", action="store_true", help="使用 MockEmbedder（無真實模型測試用）")
    args = parser.parse_args(argv)

    summary = build_index(
        kb_path=args.kb,
        models_lock_path=args.lock,
        model_cache_dir=args.model_cache_dir,
        index_cache_dir=args.index_cache_dir,
        quantization=args.quantization,
        threads=args.threads,
        batch_size=args.batch_size,
        force=args.force,
        check_only=args.check,
        use_mock=args.mock,
    )
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    if args.check and not summary["valid"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
