"""天文地圖後端（FastAPI）。

Phase 0 只提供 health check。後續規劃（見 docs/ARCHITECTURE.md）：
- /api/ephemeris：JPL Horizons 代理與快取、Skyfield 高精度計算（Phase 2）
- /api/ai：RAG 與 Tool Calling（Phase 3，預設使用本機 Ollama，不依賴付費 API）
"""

from datetime import UTC, datetime

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import __version__
from app.config import get_settings


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    time_utc: str


api = APIRouter(prefix="/api")


@api.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="astro-map-api",
        version=__version__,
        time_utc=datetime.now(UTC).isoformat(),
    )


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Astro Map API", version=__version__)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    app.include_router(api)
    return app


app = create_app()
