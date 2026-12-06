"""RAG 獨立內部資料模型（Phase 2A）。

在 Issue #19 正式共用契約定案前，本模組使用獨立內部模型，不修改 app/schemas.py。
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

KnowledgeCategory = Literal[
    "physical",
    "orbit",
    "surface",
    "atmosphere",
    "exploration",
    "concept",
    "phenomenon",
    "other",
]
KnowledgeLanguage = Literal["zh-TW", "en"]
EvidenceType = Literal["catalog", "derived", "definition", "explanation"]
QuantizationMode = Literal["fp32", "qint8"]

#: 經審核允許進入知識庫的授權識別碼白名單
ALLOWED_LICENSE_IDS: frozenset[str] = frozenset(
    {
        "us-gov-public-domain",
        "naif-free-use",
        "own-wording",
        "cc-by-4.0",
        "cc0-1.0",
        "mit",
    }
)

_FORBIDDEN_LICENSE_TOKENS = ("unverified", "unknown", "tbd", "todo", "none", "n/a")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$")


def _to_camel(s: str) -> str:
    parts = s.split("_")
    return parts[0] + "".join(p.capitalize() for p in parts[1:])


class RagInternalModel(BaseModel):
    """RAG 內部模型基底：同時接受 camelCase 與 snake_case。"""

    model_config = ConfigDict(
        alias_generator=_to_camel,
        populate_by_name=True,
        extra="forbid",
    )


class AdditionalSource(RagInternalModel):
    """知識紀錄的補充官方來源（Issue #19 提案欄位）。"""

    title: str = Field(min_length=1, max_length=300)
    url: str = Field(pattern=r"^https?://")
    retrieved_at: str

    @field_validator("retrieved_at")
    @classmethod
    def _check_date(cls, v: str) -> str:
        if not _ISO_DATE_RE.match(v.strip()):
            raise ValueError(f"retrieved_at 必須為 ISO-8601 日期格式，收到：{v!r}")
        return v.strip()


class RagRecord(RagInternalModel):
    """單筆經來源與授權驗證的知識紀錄（對應 knowledge.jsonl 一行）。"""

    id: str = Field(min_length=1, max_length=128, pattern=r"^[a-z0-9][a-z0-9._-]*$")
    body_id: str | None = None
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=4000)
    category: KnowledgeCategory
    source_title: str = Field(min_length=1, max_length=300)
    source_url: str = Field(pattern=r"^https?://")
    retrieved_at: str
    license: str = Field(min_length=1, max_length=300)
    license_id: str = Field(min_length=1, max_length=64)
    evidence: EvidenceType
    language: KnowledgeLanguage
    version: int = Field(default=1, ge=1)
    content_hash: str | None = Field(default=None, pattern=r"^sha256:[0-9a-f]{16,64}$")
    source_updated_at: str | None = None
    additional_sources: list[AdditionalSource] = Field(default_factory=list)

    @field_validator("retrieved_at", "source_updated_at")
    @classmethod
    def _check_iso_date(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not _ISO_DATE_RE.match(cleaned):
            raise ValueError(f"日期欄位必須為 ISO-8601 格式，收到：{v!r}")
        return cleaned

    @field_validator("license_id")
    @classmethod
    def _check_license_id(cls, v: str) -> str:
        norm = v.strip().lower()
        if any(tok in norm for tok in _FORBIDDEN_LICENSE_TOKENS):
            raise ValueError(f"拒絕未確認或無效授權 licenseId：{v!r}")
        if norm not in ALLOWED_LICENSE_IDS:
            raise ValueError(f"未在允許清單內的 licenseId：{v!r}")
        return norm

    @field_validator("license")
    @classmethod
    def _check_license_text(cls, v: str) -> str:
        cleaned = v.strip()
        lower = cleaned.lower()
        if not cleaned or any(re.search(rf"\b{re.escape(tok)}\b", lower) for tok in _FORBIDDEN_LICENSE_TOKENS):
            raise ValueError(f"拒絕未確認或無效授權說明 license：{v!r}")
        return cleaned

    def document_text(self) -> str:
        """統一檢索與向量化所使用的文件文字表示（與前置研究一致）。"""
        return f"{self.title}\n{self.text}"


@dataclass(frozen=True)
class RagHit:
    """檢索器內部回傳的單筆命中結果。"""

    id: str
    score: float
    retriever: str = ""
    record: RagRecord | None = None


@dataclass(frozen=True)
class PreprocessConfig:
    """影響文件向量結果的前處理設定（任何欄位變更皆會觸發快取失效）。"""

    doc_template: str = "{title}\\n{text}"
    passage_prefix: str = "passage: "
    query_prefix: str = "query: "
    max_length: int = 512
    pooling: str = "mean"
    normalize: bool = True

    def to_dict(self) -> dict[str, object]:
        return {
            "docTemplate": self.doc_template,
            "passagePrefix": self.passage_prefix,
            "queryPrefix": self.query_prefix,
            "maxLength": self.max_length,
            "pooling": self.pooling,
            "normalize": self.normalize,
        }


#: 預設路徑：以 server/ 目錄為基準
SERVER_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = SERVER_ROOT.parent
DEFAULT_KB_PATH = SERVER_ROOT / "knowledge" / "knowledge.jsonl"
DEFAULT_MODELS_LOCK_PATH = SERVER_ROOT / "knowledge" / "models.lock.json"
DEFAULT_MODEL_CACHE_DIR = REPO_ROOT / ".cache" / "models" / "e5-small-614241f"
DEFAULT_INDEX_CACHE_DIR = SERVER_ROOT / "data" / "cache" / "rag"

INDEX_FORMAT_VERSION = "rag-index-v1"


@dataclass(frozen=True)
class RagConfig:
    """RAG 檢索模組執行設定（fp32 預設，qint8 低記憶體選用）。"""

    kb_path: Path = DEFAULT_KB_PATH
    models_lock_path: Path = DEFAULT_MODELS_LOCK_PATH
    model_cache_dir: Path = DEFAULT_MODEL_CACHE_DIR
    index_cache_dir: Path = DEFAULT_INDEX_CACHE_DIR
    quantization: QuantizationMode = "fp32"
    intra_op_num_threads: int = 4
    bm25_k1: float = 1.2
    bm25_b: float = 0.75
    bm25_bigram_only: bool = False
    rrf_c: int = 60
    rrf_depth: int = 20
    lang_balance_depth: int = 10
    languages: tuple[KnowledgeLanguage, ...] = ("zh-TW", "en")
    index_version: str = INDEX_FORMAT_VERSION
    preprocess: PreprocessConfig = field(default_factory=PreprocessConfig)
