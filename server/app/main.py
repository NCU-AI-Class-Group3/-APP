"""天文地圖後端（FastAPI）組裝根（負責人：A）。

路由模組與負責人：
- 本檔 /api/health ............ A
- app/ai/router.py /api/ai/* ... A
- app/astro/router.py /api/bodies、/api/ephemeris ... C
- app/rag/router.py /api/knowledge/* ................ C
- app/assessment/router.py /api/assessment/* ........ 教學評量批改（Batch K2）
- app/tutor/router.py /api/tutor/* .................. 場景感知教學助手與練習題（Batch K）
資料格式定義於 app/schemas.py（A）。互動式 API 文件：啟動後開 /docs。
"""

from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app import __version__
from app.ai.body_limit import BodySizeLimitMiddleware
from app.ai.router import CHAT_PATH
from app.ai.router import router as ai_router
from app.assessment.router import router as assessment_router
from app.astro.router import router as astro_router
from app.config import get_settings
from app.rag.router import router as rag_router
from app.schemas import CHAT_MAX_REQUEST_BYTES, HealthResponse
from app.tutor.router import router as tutor_router

core_router = APIRouter(tags=["core"])
WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"


@core_router.get("/health", response_model=HealthResponse, response_model_by_alias=True)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service="astro-map-api",
        version=__version__,
        time_utc=datetime.now(UTC).isoformat(),
    )


def _well_formed(value: Any) -> Any:
    """把無法編成 UTF-8 的孤立 surrogate 換成 U+FFFD（合法的 surrogate pair 保持不變）。"""
    if isinstance(value, str):
        return value.encode("utf-16", "surrogatepass").decode("utf-16", "replace")
    if isinstance(value, list):
        return [_well_formed(v) for v in value]
    if isinstance(value, dict):
        return {k: _well_formed(v) for k, v in value.items()}
    return value


async def validation_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    """與 FastAPI 預設 422 格式相同（{"detail": [...]}），但先清理錯誤中回顯的輸入：
    預設處理器回顯含孤立 surrogate 的輸入時會在 UTF-8 編碼階段拋例外而變成 500。"""
    assert isinstance(exc, RequestValidationError)
    return JSONResponse(status_code=422, content={"detail": _well_formed(jsonable_encoder(exc.errors()))})


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Astro Map API", version=__version__)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    # 先加入者在內層：CORS 包在外層，413 回應仍帶 CORS 標頭，瀏覽器才能讀到狀態碼。
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=CHAT_MAX_REQUEST_BYTES, paths=[CHAT_PATH])
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    for router in (core_router, ai_router, astro_router, rag_router, assessment_router, tutor_router):
        app.include_router(router, prefix="/api")
    if (WEB_DIST / "index.html").is_file():
        app.mount("/", StaticFiles(directory=WEB_DIST, html=True), name="frontend")
    return app


app = create_app()
