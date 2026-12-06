"""Embedding 模組：multilingual-e5-small ONNX（fp32 預設／qint8 選用）與模擬 Embedder。

真實 ONNX 推論延遲匯入 numpy、onnxruntime、tokenizers；無模型環境可直接使用 MockEmbedder。
"""

from __future__ import annotations

import hashlib
import json
import math
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from app.rag.bm25 import tokenize
from app.rag.models import (
    DEFAULT_MODEL_CACHE_DIR,
    DEFAULT_MODELS_LOCK_PATH,
    PreprocessConfig,
    QuantizationMode,
)


@dataclass(frozen=True)
class ModelSpec:
    """從 models.lock.json 解析出的單一量化變體規格。"""

    model_name: str
    model_revision: str
    quantization: QuantizationMode
    model_rel_path: str
    model_sha256: str
    model_bytes: int
    tokenizer_rel_path: str
    tokenizer_sha256: str


def load_model_spec(
    lock_path: Path = DEFAULT_MODELS_LOCK_PATH,
    *,
    quantization: QuantizationMode = "fp32",
) -> ModelSpec:
    """依量化模式讀取 models.lock.json 對應的模型與 tokenizer 規格。"""
    lock = json.loads(Path(lock_path).read_text(encoding="utf-8"))
    if quantization == "fp32":
        model_rel = lock["default"]
    elif quantization == "qint8":
        model_rel = lock["optionalLowMemory"]
    else:
        raise ValueError(f"不支援的量化模式：{quantization!r}（僅支援 'fp32' 或 'qint8'）")

    files = lock["files"]
    if model_rel not in files:
        raise ValueError(f"models.lock.json 缺少模型項目：{model_rel}")
    tokenizer_rel = "onnx/tokenizer.json"
    if tokenizer_rel not in files:
        raise ValueError(f"models.lock.json 缺少 tokenizer 項目：{tokenizer_rel}")

    return ModelSpec(
        model_name=lock["model"],
        model_revision=lock["revision"],
        quantization=quantization,
        model_rel_path=model_rel,
        model_sha256=files[model_rel]["sha256"],
        model_bytes=int(files[model_rel]["bytes"]),
        tokenizer_rel_path=tokenizer_rel,
        tokenizer_sha256=files[tokenizer_rel]["sha256"],
    )


class Embedder(Protocol):
    """文字向量化器介面。"""

    model_name: str
    model_revision: str
    quantization: QuantizationMode
    model_file_sha256: str
    preprocess: PreprocessConfig

    def embed_passages(self, texts: Sequence[str], *, batch_size: int = 16) -> list[list[float]]: ...

    def embed_query(self, query: str) -> list[float]: ...


class OnnxE5Embedder:
    """intfloat/multilingual-e5-small ONNX 推論器。

    - 預設採用 fp32（onnx/model.onnx），記憶體受限時可切換 qint8。
    - mean pooling over attention mask ＋ L2 正規化。
    - 查詢前綴 'query: '、文件前綴 'passage: '、截斷 512 tokens。
    """

    def __init__(
        self,
        *,
        quantization: QuantizationMode = "fp32",
        model_cache_dir: Path = DEFAULT_MODEL_CACHE_DIR,
        models_lock_path: Path = DEFAULT_MODELS_LOCK_PATH,
        threads: int = 4,
        preprocess: PreprocessConfig | None = None,
    ) -> None:
        try:
            import numpy as np
            import onnxruntime as ort
            from tokenizers import Tokenizer
        except ImportError as exc:
            raise RuntimeError(
                "OnnxE5Embedder 需要安裝 numpy、onnxruntime 與 tokenizers；"
                "請參考 server/knowledge/README.md 的版本清單。"
            ) from exc

        self._np = np
        self.spec = load_model_spec(models_lock_path, quantization=quantization)
        self.model_name = self.spec.model_name
        self.model_revision = self.spec.model_revision
        self.quantization = quantization
        self.model_file_sha256 = self.spec.model_sha256
        self.preprocess = preprocess or PreprocessConfig()

        cache_root = Path(model_cache_dir)
        model_path = cache_root / self.spec.model_rel_path
        tokenizer_path = cache_root / self.spec.tokenizer_rel_path
        if not model_path.is_file():
            raise FileNotFoundError(
                f"找不到 ONNX 模型檔：{model_path}（請先執行 python server/scripts/fetch_rag_model.py）"
            )
        if not tokenizer_path.is_file():
            raise FileNotFoundError(
                f"找不到 tokenizer 檔：{tokenizer_path}（請先執行 python server/scripts/fetch_rag_model.py）"
            )

        self._tokenizer = Tokenizer.from_file(str(tokenizer_path))
        self._tokenizer.enable_truncation(self.preprocess.max_length)

        session_options = ort.SessionOptions()
        session_options.intra_op_num_threads = threads
        self._session = ort.InferenceSession(
            str(model_path),
            session_options,
            providers=["CPUExecutionProvider"],
        )
        self._input_names = {inp.name for inp in self._session.get_inputs()}

    def _embed_raw(self, texts: Sequence[str], *, batch_size: int = 16) -> list[list[float]]:
        if not texts:
            return []
        np = self._np
        batches = []
        for start in range(0, len(texts), batch_size):
            chunk = list(texts[start : start + batch_size])
            encs = self._tokenizer.encode_batch(chunk)
            max_len = max(len(e.ids) for e in encs)
            # XLM-R pad token id = 1
            ids = np.array([e.ids + [1] * (max_len - len(e.ids)) for e in encs], dtype=np.int64)
            mask = np.array([[1] * len(e.ids) + [0] * (max_len - len(e.ids)) for e in encs], dtype=np.int64)
            feed = {"input_ids": ids, "attention_mask": mask}
            if "token_type_ids" in self._input_names:
                feed["token_type_ids"] = np.zeros_like(ids)

            hidden = self._session.run(None, feed)[0]  # (batch, seq_len, 384)
            mask_f = mask[..., None].astype(np.float32)
            denom = np.maximum(mask_f.sum(axis=1), 1e-12)
            pooled = (hidden * mask_f).sum(axis=1) / denom
            if self.preprocess.normalize:
                norms = np.maximum(np.linalg.norm(pooled, axis=1, keepdims=True), 1e-12)
                pooled = pooled / norms
            batches.append(pooled.astype(np.float32))

        matrix = np.vstack(batches)
        return matrix.tolist()

    def embed_passages(self, texts: Sequence[str], *, batch_size: int = 16) -> list[list[float]]:
        prefix = self.preprocess.passage_prefix
        return self._embed_raw([f"{prefix}{t}" for t in texts], batch_size=batch_size)

    def embed_query(self, query: str) -> list[float]:
        prefix = self.preprocess.query_prefix
        return self._embed_raw([f"{prefix}{query}"], batch_size=1)[0]


class MockEmbedder:
    """決定性輕量模擬 Embedder（零第三方依賴，供無真實模型的 CI 測試使用）。

    使用 token 雜湊投影（feature hashing）產生 L2 正規化向量，並記錄 embed_passages 呼叫次數以驗證快取命中。
    """

    def __init__(
        self,
        *,
        dim: int = 64,
        model_name: str = "mock/e5-small",
        model_revision: str = "mock-rev-1",
        quantization: QuantizationMode = "fp32",
        model_file_sha256: str = "mock-sha256",
        preprocess: PreprocessConfig | None = None,
    ) -> None:
        if dim <= 0:
            raise ValueError("向量維度 dim 必須大於 0")
        self.dim = dim
        self.model_name = model_name
        self.model_revision = model_revision
        self.quantization = quantization
        self.model_file_sha256 = model_file_sha256
        self.preprocess = preprocess or PreprocessConfig()
        self.passage_call_count = 0
        self.query_call_count = 0

    def _encode_one(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        tokens = tokenize(text)
        if not tokens:
            vec[0] = 1.0
            return vec
        for tok in tokens:
            digest = hashlib.blake2b(
                f"{self.model_revision}:{self.quantization}:{tok}".encode("utf-8"),
                digest_size=8,
            ).digest()
            bucket = int.from_bytes(digest[:4], "little") % self.dim
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[bucket] += sign

        if self.preprocess.normalize:
            norm = math.sqrt(sum(x * x for x in vec))
            if norm > 0.0:
                vec = [x / norm for x in vec]
        return vec

    def embed_passages(self, texts: Sequence[str], *, batch_size: int = 16) -> list[list[float]]:
        del batch_size
        self.passage_call_count += 1
        prefix = self.preprocess.passage_prefix
        return [self._encode_one(f"{prefix}{t}") for t in texts]

    def embed_query(self, query: str) -> list[float]:
        self.query_call_count += 1
        prefix = self.preprocess.query_prefix
        return self._encode_one(f"{prefix}{query}")
