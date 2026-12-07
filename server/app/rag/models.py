"""RAG 內部資料模型與設定（Phase 2A，對齊 PR #24 / Issue #19 共用契約）。

共用列舉型別（KnowledgeCategory、EvidenceType、LicenseId、DataSource）直接匯入自 app.schemas，
確保與共用契約單一來源完全一致；本模組額外強制載入期授權白名單（拒絕 unverified）。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas import DataSource, EvidenceType, KnowledgeCategory, LicenseId

KnowledgeLanguage = Literal["zh-TW", "en"]
QuantizationMode = Literal["fp32", "qint8"]

#: 經審核允許進入知識庫的受控授權代碼白名單（與 app.schemas.LicenseId 對齊，明確排除 'unverified'）
ALLOWED_LICENSE_IDS: frozenset[str] = frozenset(
    {
        "us-gov-public-domain",
        "jpl-ssd-citation",
        "naif-free-use",
        "cc-by-4.0",
        "own-wording",
    }
)

_FORBIDDEN_LICENSE_TOKENS = ("unverified", "unknown", "tbd", "todo", "none", "n/a")
_ISO_DATE_ONLY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def validate_iso8601_date_or_utc(value: str) -> str:
    """驗證為合法 ISO-8601 日期（YYYY-MM-DD）或含時區資訊之日期時間（UTC／offset）。

    與 app.schemas._validate_iso8601_date_or_utc 規則一致：
    - 接受合法日曆日期 YYYY-MM-DD（拒絕 2026-02-30 等不存在日期）
    - 接受含時區之 ISO-8601 timestamp（例如 2026-12-06T00:00:00Z 或 +00:00），拒絕無時區時間戳
    """
    cleaned = value.strip()
    if _ISO_DATE_ONLY_RE.match(cleaned):
        date.fromisoformat(cleaned)
        return cleaned
    parsed = datetime.fromisoformat(cleaned)
    if parsed.tzinfo is None:
        raise ValueError(f"時間戳必須包含時區（如 Z 或 +00:00）或為 YYYY-MM-DD，收到：{value!r}")
    return cleaned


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
    """知識紀錄的補充官方來源（結構對齊 app.schemas.DataSource）。"""

    title: str = Field(min_length=1, max_length=300)
    url: str = Field(pattern=r"^https?://")
    retrieved_at: str
    license: str | None = None

    @field_validator("retrieved_at")
    @classmethod
    def _check_date(cls, v: str) -> str:
        return validate_iso8601_date_or_utc(v)

    def to_data_source(self) -> DataSource:
        """轉換為共用契約 app.schemas.DataSource。"""
        return DataSource(
            title=self.title,
            url=self.url,
            retrieved_at=self.retrieved_at,
            license=self.license,
        )


class RagRecord(RagInternalModel):
    """單筆經來源與授權驗證的知識紀錄（對應 knowledge.jsonl 一行，對齊 app.schemas.KnowledgeRecord）。"""

    id: str = Field(min_length=1, max_length=128, pattern=r"^[a-z0-9][a-z0-9._-]*$")
    body_id: str | None = None
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=4000)
    category: KnowledgeCategory
    evidence: EvidenceType
    source_title: str = Field(min_length=1, max_length=300)
    source_url: str = Field(pattern=r"^https?://")
    additional_sources: list[AdditionalSource] = Field(default_factory=list)
    retrieved_at: str
    source_updated_at: str | None = None
    license: str = Field(min_length=1, max_length=300)
    license_id: LicenseId
    language: KnowledgeLanguage
    version: int = Field(default=1, ge=1)
    content_hash: str | None = Field(default=None, pattern=r"^sha256:[0-9a-f]{16,64}$")

    @field_validator("retrieved_at", "source_updated_at")
    @classmethod
    def _check_iso_date(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return validate_iso8601_date_or_utc(v)

    @field_validator("license_id")
    @classmethod
    def _check_license_id(cls, v: str) -> str:
        if v == "unverified" or v not in ALLOWED_LICENSE_IDS:
            raise ValueError(f"拒絕未確認或不在允許白名單內的 licenseId：{v!r}")
        return v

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
DEFAULT_BODY_CATALOG_PATH = REPO_ROOT / "shared" / "catalog" / "bodyCatalog.json"
DEFAULT_MODEL_CACHE_DIR = REPO_ROOT / ".cache" / "models" / "e5-small-614241f"
DEFAULT_INDEX_CACHE_DIR = SERVER_ROOT / "data" / "cache" / "rag"

INDEX_FORMAT_VERSION = "rag-index-v1"


@dataclass(frozen=True)
class RagConfig:
    """RAG 檢索模組執行設定（fp32 預設，qint8 低記憶體選用）。"""

    kb_path: Path = DEFAULT_KB_PATH
    models_lock_path: Path = DEFAULT_MODELS_LOCK_PATH
    body_catalog_path: Path | None = DEFAULT_BODY_CATALOG_PATH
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
