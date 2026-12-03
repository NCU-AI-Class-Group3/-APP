from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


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
    llm_timeout_s: float = 15.0
    llm_max_output_tokens: int = 512

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
