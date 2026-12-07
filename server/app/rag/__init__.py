"""RAG 知識庫模組（負責人：C）：知識庫驗證、BM25、ONNX Embedding、RRF、向量快取與配接器。"""

from app.rag.adapter import RagKnowledgeBase, RagMode, to_knowledge_passage
from app.rag.bm25 import BM25Retriever, ExpandedBM25Retriever, tokenize
from app.rag.cache import (
    CachedEmbeddings,
    CacheFingerprint,
    CacheInspection,
    EmbeddingCache,
    compute_preprocess_sha256,
)
from app.rag.dense import DenseRetriever, LangBalancedDenseRetriever
from app.rag.embedder import Embedder, MockEmbedder, ModelSpec, OnnxE5Embedder, load_model_spec
from app.rag.glossary import (
    DEFAULT_BODY_NAMES_ZH_EN,
    GLOSSARY_ZH_EN,
    load_body_names_from_catalog,
    resolve_body_names,
)
from app.rag.loader import (
    KnowledgeValidationError,
    LoadedKnowledgeBase,
    compute_file_sha256,
    load_knowledge_jsonl,
)
from app.rag.models import (
    ALLOWED_LICENSE_IDS,
    DEFAULT_BODY_CATALOG_PATH,
    DEFAULT_INDEX_CACHE_DIR,
    DEFAULT_KB_PATH,
    DEFAULT_MODEL_CACHE_DIR,
    DEFAULT_MODELS_LOCK_PATH,
    INDEX_FORMAT_VERSION,
    AdditionalSource,
    EvidenceType,
    KnowledgeCategory,
    LicenseId,
    PreprocessConfig,
    QuantizationMode,
    RagConfig,
    RagHit,
    RagRecord,
    validate_iso8601_date_or_utc,
)
from app.rag.rrf import HybridRRFRetriever, Retriever, reciprocal_rank_fusion

__all__ = [
    "ALLOWED_LICENSE_IDS",
    "AdditionalSource",
    "BM25Retriever",
    "CacheFingerprint",
    "CacheInspection",
    "CachedEmbeddings",
    "DEFAULT_BODY_CATALOG_PATH",
    "DEFAULT_BODY_NAMES_ZH_EN",
    "DEFAULT_INDEX_CACHE_DIR",
    "DEFAULT_KB_PATH",
    "DEFAULT_MODEL_CACHE_DIR",
    "DEFAULT_MODELS_LOCK_PATH",
    "DenseRetriever",
    "Embedder",
    "EmbeddingCache",
    "EvidenceType",
    "ExpandedBM25Retriever",
    "GLOSSARY_ZH_EN",
    "HybridRRFRetriever",
    "INDEX_FORMAT_VERSION",
    "KnowledgeCategory",
    "KnowledgeValidationError",
    "LangBalancedDenseRetriever",
    "LicenseId",
    "LoadedKnowledgeBase",
    "MockEmbedder",
    "ModelSpec",
    "OnnxE5Embedder",
    "PreprocessConfig",
    "QuantizationMode",
    "RagConfig",
    "RagHit",
    "RagKnowledgeBase",
    "RagMode",
    "RagRecord",
    "Retriever",
    "compute_file_sha256",
    "compute_preprocess_sha256",
    "load_body_names_from_catalog",
    "load_knowledge_jsonl",
    "load_model_spec",
    "reciprocal_rank_fusion",
    "resolve_body_names",
    "to_knowledge_passage",
    "tokenize",
    "validate_iso8601_date_or_utc",
]
