from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

#: 允許的 LLM provider 名稱（對應 app/ai/llm.py 的 LlmProviderName）
ALLOWED_LLM_PROVIDERS: frozenset[str] = frozenset({"gemini", "ollama"})


class Settings(BaseSettings):
    """由環境變數或 server/.env 載入的設定（範例見 server/.env.example）。金鑰只能放在這裡。"""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="ASTRO_", extra="ignore")

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # ---- AI（Phase 2）。模型名稱皆可由環境變數修改，核心程式不寫死。----
    #: provider 嘗試順序；全部不可用時使用規則式 fallback
    llm_providers: str = "gemini,ollama"
    #: 雲端 AI 預設關閉：Gemini 免費額度的內容會被 Google 用於改善產品，需專案負責人明確開啟
    ai_cloud_enabled: bool = False
    gemini_api_key: SecretStr | None = None
    #: 候選：gemini-3.1-flash-lite（Stable）。gemini-3.5-flash-lite 亦為 Stable，待 Phase 2A 實測比較
    gemini_model: str = "gemini-3.1-flash-lite"
    ollama_base_url: str | None = None
    ollama_model: str = "qwen3:4b"
    llm_timeout_s: float = Field(default=15.0, gt=0.0, le=300.0, allow_inf_nan=False)
    llm_max_output_tokens: int = Field(default=512, ge=1, le=65536)
    #: 整體降級時間預算（秒）；必須小於前端逾時 25 s（PHASE2_PLAN §9 R7）
    llm_total_budget_s: float = Field(default=20.0, gt=0.0, le=24.0, allow_inf_nan=False)

    # ---- 教學評量（Batch K2）----
    #: 教師題庫（含答案）的私有目錄；未設定時批改 API 回 503，前端改用自我檢核
    assessment_keys_dir: Path | None = None

    # ---- RAG ----
    #: auto＝ONNX 混合、不可用時 BM25；bm25；fixture 僅供測試
    rag_mode: Literal["auto", "bm25", "fixture"] = "bm25"
    rag_quantization: Literal["fp32", "qint8"] = "fp32"
    #: 未設定時使用 app/rag/models.py 的預設快取位置
    rag_model_cache_dir: Path | None = None
    rag_index_cache_dir: Path | None = None

    @field_validator("rag_model_cache_dir", "rag_index_cache_dir", "assessment_keys_dir", mode="before")
    @classmethod
    def _blank_path_is_unset(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("gemini_api_key", mode="after")
    @classmethod
    def _reject_blank_api_key(cls, value: SecretStr | None) -> SecretStr | None:
        """只有空白字元的 API Key 視為未設定，不得當作有效金鑰。"""
        if value is None:
            return None
        if not value.get_secret_value().strip():
            return None
        return value

    @field_validator("ollama_base_url", mode="after")
    @classmethod
    def _validate_ollama_base_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("ASTRO_OLLAMA_BASE_URL must start with http:// or https://")
        return cleaned

    @field_validator("gemini_model", "ollama_model", mode="after")
    @classmethod
    def _validate_model_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("LLM model name must not be blank")
        return cleaned

    @field_validator("llm_providers", mode="after")
    @classmethod
    def _validate_llm_providers(cls, value: str) -> str:
        raw_parts = value.split(",")
        providers: list[str] = []
        seen: set[str] = set()
        for part in raw_parts:
            name = part.strip()
            if not name:
                raise ValueError("ASTRO_LLM_PROVIDERS must not be empty or contain blank entries")
            if name not in ALLOWED_LLM_PROVIDERS:
                raise ValueError(f"unknown LLM provider in ASTRO_LLM_PROVIDERS: {name!r}")
            if name in seen:
                raise ValueError(f"duplicate LLM provider in ASTRO_LLM_PROVIDERS: {name!r}")
            seen.add(name)
            providers.append(name)
        return ",".join(providers)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
