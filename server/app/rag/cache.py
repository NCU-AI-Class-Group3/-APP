"""文件向量預計算與本機快取管理模組。

快取失效判定依據 5 項指紋條件：
1. data_sha256：知識庫資料雜湊
2. model_version：模型名稱與修訂版本
3. quantization：量化模式（fp32／qint8）與對應模型檔案雜湊
4. preprocess_sha256：前處理設定雜湊（doc 範本、前綴、截斷長度、pooling、正規化）
5. index_version：索引格式版本

向量本體以 IEEE 754 float32 little-endian 二進位檔（.f32）儲存，搭配 .meta.json；
有 numpy 時零複製載入，無 numpy 時使用標準函式庫 array('f') 讀寫，確保 CI 無依賴可測。
"""

from __future__ import annotations

import array
import hashlib
import json
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from app.rag.embedder import Embedder
from app.rag.models import (
    DEFAULT_INDEX_CACHE_DIR,
    INDEX_FORMAT_VERSION,
    PreprocessConfig,
    QuantizationMode,
    RagRecord,
)


def compute_preprocess_sha256(preprocess: PreprocessConfig) -> str:
    """將前處理設定序列化為正規化 JSON 並計算 SHA-256。"""
    encoded = json.dumps(preprocess.to_dict(), sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


@dataclass(frozen=True)
class CacheFingerprint:
    """決定向量快取是否有效的完整指紋。"""

    data_sha256: str
    model_name: str
    model_revision: str
    quantization: QuantizationMode
    model_file_sha256: str
    preprocess_sha256: str
    index_version: str = INDEX_FORMAT_VERSION

    @property
    def model_version(self) -> str:
        return f"{self.model_name}@{self.model_revision}"

    @classmethod
    def from_components(
        cls,
        *,
        data_sha256: str,
        embedder: Embedder,
        index_version: str = INDEX_FORMAT_VERSION,
    ) -> CacheFingerprint:
        return cls(
            data_sha256=data_sha256,
            model_name=embedder.model_name,
            model_revision=embedder.model_revision,
            quantization=embedder.quantization,
            model_file_sha256=embedder.model_file_sha256,
            preprocess_sha256=compute_preprocess_sha256(embedder.preprocess),
            index_version=index_version,
        )

    def to_dict(self) -> dict[str, str]:
        return {
            "dataSha256": self.data_sha256,
            "modelName": self.model_name,
            "modelRevision": self.model_revision,
            "modelVersion": self.model_version,
            "quantization": self.quantization,
            "modelFileSha256": self.model_file_sha256,
            "preprocessSha256": self.preprocess_sha256,
            "indexVersion": self.index_version,
        }


@dataclass(frozen=True)
class CacheInspection:
    """快取檢查結果。"""

    valid: bool
    reason: str | None = None
    rows: int = 0
    dim: int = 0


@dataclass(frozen=True)
class CachedEmbeddings:
    """載入或重建完成的文件向量集合。"""

    doc_ids: tuple[str, ...]
    vectors: list[list[float]]
    dim: int
    cache_hit: bool
    invalidation_reason: str | None
    fingerprint: CacheFingerprint


def _pack_float32_le(vectors: Sequence[Sequence[float]]) -> bytes:
    flat = array.array("f")
    for row in vectors:
        flat.extend(float(v) for v in row)
    if sys.byteorder != "little":
        flat.byteswap()
    return flat.tobytes()


def _unpack_float32_le(raw: bytes, rows: int, dim: int) -> list[list[float]]:
    expected_bytes = rows * dim * 4
    if len(raw) != expected_bytes:
        raise ValueError(f"向量檔位元組數不符：預期 {expected_bytes}，實際 {len(raw)}")
    flat = array.array("f")
    flat.frombytes(raw)
    if sys.byteorder != "little":
        flat.byteswap()
    return [list(flat[i * dim : (i + 1) * dim]) for i in range(rows)]


class EmbeddingCache:
    """本機文件向量快取讀寫與失效判定器。"""

    def __init__(self, cache_dir: Path = DEFAULT_INDEX_CACHE_DIR, *, prefix: str = "embeddings") -> None:
        self.cache_dir = Path(cache_dir)
        self.prefix = prefix

    def meta_path(self, quantization: QuantizationMode) -> Path:
        return self.cache_dir / f"{self.prefix}_{quantization}.meta.json"

    def vectors_path(self, quantization: QuantizationMode) -> Path:
        return self.cache_dir / f"{self.prefix}_{quantization}.f32"

    def inspect(
        self,
        fingerprint: CacheFingerprint,
        expected_doc_ids: Sequence[str],
    ) -> CacheInspection:
        """檢查快取是否存在且與指紋、文件清單、二進位雜湊完全一致。"""
        mpath = self.meta_path(fingerprint.quantization)
        vpath = self.vectors_path(fingerprint.quantization)
        if not mpath.is_file() or not vpath.is_file():
            return CacheInspection(valid=False, reason="cache_missing")

        try:
            meta = json.loads(mpath.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return CacheInspection(valid=False, reason="corrupted_meta")

        if not isinstance(meta, dict) or not isinstance(meta.get("fingerprint"), dict):
            return CacheInspection(valid=False, reason="corrupted_meta")

        stored_fp = meta["fingerprint"]
        checks = (
            ("dataSha256", fingerprint.data_sha256, "data_sha256_mismatch"),
            ("modelVersion", fingerprint.model_version, "model_version_mismatch"),
            ("quantization", fingerprint.quantization, "quantization_mismatch"),
            ("modelFileSha256", fingerprint.model_file_sha256, "quantization_mismatch"),
            ("preprocessSha256", fingerprint.preprocess_sha256, "preprocess_mismatch"),
            ("indexVersion", fingerprint.index_version, "index_version_mismatch"),
        )
        for key, expected, reason in checks:
            if stored_fp.get(key) != expected:
                return CacheInspection(valid=False, reason=reason)

        stored_ids = meta.get("docIds")
        if stored_ids != list(expected_doc_ids):
            return CacheInspection(valid=False, reason="doc_ids_mismatch")

        rows = meta.get("rows")
        dim = meta.get("dim")
        if not isinstance(rows, int) or not isinstance(dim, int) or rows != len(expected_doc_ids) or dim <= 0:
            return CacheInspection(valid=False, reason="corrupted_meta")

        raw = vpath.read_bytes()
        if len(raw) != rows * dim * 4:
            return CacheInspection(valid=False, reason="corrupted_vectors")
        if hashlib.sha256(raw).hexdigest() != meta.get("vectorsSha256"):
            return CacheInspection(valid=False, reason="corrupted_vectors")

        return CacheInspection(valid=True, reason=None, rows=rows, dim=dim)

    def save(
        self,
        fingerprint: CacheFingerprint,
        doc_ids: Sequence[str],
        vectors: Sequence[Sequence[float]],
    ) -> None:
        """將預計算向量與指紋中繼資料原子化寫入本機快取。"""
        if len(doc_ids) != len(vectors):
            raise ValueError("doc_ids 與 vectors 筆數必須相同")
        if not vectors:
            raise ValueError("不可寫入空的向量集合")

        dim = len(vectors[0])
        if dim <= 0 or any(len(v) != dim for v in vectors):
            raise ValueError("所有文件向量必須具有相同的正維度")

        self.cache_dir.mkdir(parents=True, exist_ok=True)
        raw = _pack_float32_le(vectors)
        vectors_sha256 = hashlib.sha256(raw).hexdigest()

        vpath = self.vectors_path(fingerprint.quantization)
        mpath = self.meta_path(fingerprint.quantization)
        vtmp = vpath.with_suffix(".f32.tmp")
        mtmp = mpath.with_suffix(".json.tmp")

        vtmp.write_bytes(raw)
        meta = {
            "dtype": "float32",
            "endianness": "little",
            "rows": len(doc_ids),
            "dim": dim,
            "vectorsSha256": vectors_sha256,
            "docIds": list(doc_ids),
            "fingerprint": fingerprint.to_dict(),
        }
        mtmp.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        vtmp.replace(vpath)
        mtmp.replace(mpath)

    def load(
        self,
        fingerprint: CacheFingerprint,
        expected_doc_ids: Sequence[str],
    ) -> CachedEmbeddings | None:
        """若快取有效則讀取回傳，否則回傳 None。"""
        status = self.inspect(fingerprint, expected_doc_ids)
        if not status.valid:
            return None
        vpath = self.vectors_path(fingerprint.quantization)
        vectors = _unpack_float32_le(vpath.read_bytes(), status.rows, status.dim)
        return CachedEmbeddings(
            doc_ids=tuple(expected_doc_ids),
            vectors=vectors,
            dim=status.dim,
            cache_hit=True,
            invalidation_reason=None,
            fingerprint=fingerprint,
        )

    def load_or_build(
        self,
        records: Sequence[RagRecord],
        embedder: Embedder,
        fingerprint: CacheFingerprint,
        *,
        batch_size: int = 16,
        force_rebuild: bool = False,
    ) -> CachedEmbeddings:
        """優先載入有效快取；若不存在或已失效，重新計算文件向量並寫入快取。"""
        doc_ids = tuple(r.id for r in records)
        invalidation_reason: str | None = None

        if not force_rebuild:
            status = self.inspect(fingerprint, doc_ids)
            if status.valid:
                vpath = self.vectors_path(fingerprint.quantization)
                vectors = _unpack_float32_le(vpath.read_bytes(), status.rows, status.dim)
                return CachedEmbeddings(
                    doc_ids=doc_ids,
                    vectors=vectors,
                    dim=status.dim,
                    cache_hit=True,
                    invalidation_reason=None,
                    fingerprint=fingerprint,
                )
            invalidation_reason = status.reason
        else:
            invalidation_reason = "force_rebuild"

        vectors = embedder.embed_passages([r.document_text() for r in records], batch_size=batch_size)
        self.save(fingerprint, doc_ids, vectors)
        dim = len(vectors[0]) if vectors else 0
        return CachedEmbeddings(
            doc_ids=doc_ids,
            vectors=vectors,
            dim=dim,
            cache_hit=False,
            invalidation_reason=invalidation_reason,
            fingerprint=fingerprint,
        )
