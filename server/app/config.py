from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """由環境變數或 server/.env 載入的設定（範例見 server/.env.example）。"""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="ASTRO_", extra="ignore")

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
