"""依設定建立知識庫（整合接線）。正式服務永遠不使用 MockEmbedder。

- auto（預設）：嘗試 ONNX 混合檢索；缺套件、缺模型或任何初始化失敗 → BM25 降級。
- bm25：只用 BM25＋術語表。
- fixture：Phase 0 的 shared/fixtures 關鍵字知識庫，僅供測試；auto 不會退回到它。
知識庫檔案本身驗證失敗時直接拋出（不得靜默改用其他資料）。
"""

from __future__ import annotations

import logging

from app.config import Settings
from app.rag.adapter import RagKnowledgeBase
from app.rag.glossary import load_body_names_from_catalog
from app.rag.loader import load_knowledge_jsonl
from app.rag.models import REPO_ROOT, RagConfig

logger = logging.getLogger(__name__)


def rag_config_from_settings(settings: Settings) -> RagConfig:
    options: dict = {"quantization": settings.rag_quantization}
    if settings.rag_model_cache_dir is not None:
        options["model_cache_dir"] = settings.rag_model_cache_dir
    if settings.rag_index_cache_dir is not None:
        options["index_cache_dir"] = settings.rag_index_cache_dir
    return RagConfig(**options)


def build_knowledge_base(settings: Settings):
    if settings.rag_mode == "fixture":
        from app.rag.knowledge import MockKnowledgeBase

        return MockKnowledgeBase()
    config = rag_config_from_settings(settings)
    loaded = load_knowledge_jsonl(config.kb_path)
    names = load_body_names_from_catalog(REPO_ROOT / "shared" / "catalog" / "bodyCatalog.json")
    reason = "disabled-by-config"
    if settings.rag_mode == "auto":
        try:
            kb = RagKnowledgeBase.from_hybrid(config, loaded_kb=loaded, body_names=names)
            kb.search("probe", k=1)  # 讓查詢端 embedding 的問題在啟動時就浮現
            return kb
        except Exception as exc:  # noqa: BLE001 - 任何 ONNX 路徑問題都降級
            reason = "onnx-unavailable"
            logger.warning("RAG hybrid unavailable (%s); using BM25", type(exc).__name__)
    return RagKnowledgeBase.from_bm25_only(config, loaded_kb=loaded, body_names=names, degraded_reason=reason)
