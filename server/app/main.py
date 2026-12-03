"""天文地圖後端（FastAPI）組裝根（負責人：A）。

路由模組與負責人：
- 本檔 /api/health ............ A
- app/ai/router.py /api/ai/* ... A
- app/astro/router.py /api/bodies、/api/ephemeris ... C
- app/rag/router.py /api/knowledge/* ................ C
資料格式定義於 app/schemas.py（A）。互動式 API 文件：啟動後開 /docs。
"""

from datetime import UTC, datetime

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.ai.body_limit import BodySizeLimitMiddleware
from app.ai.router import CHAT_PATH
from app.ai.router import router as ai_router
from app.astro.router import router as astro_router
from app.config import get_settings
from app.rag.router import router as rag_router
from app.schemas import CHAT_MAX_REQUEST_BYTES, HealthResponse

core_router = APIRouter(tags=["core"])


@core_router.get("/health", response_model=HealthResponse, response_model_by_alias=True)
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
    # 先加入者在內層：CORS 包在外層，413 回應仍帶 CORS 標頭，瀏覽器才能讀到狀態碼。
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=CHAT_MAX_REQUEST_BYTES, paths=[CHAT_PATH])
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    for router in (core_router, ai_router, astro_router, rag_router):
        app.include_router(router, prefix="/api")
    return app


app = create_app()
