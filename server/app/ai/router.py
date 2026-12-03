from functools import cache
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException

from app.ai.agent import RuleBasedAgent
from app.astro.provider import get_provider
from app.rag.knowledge import get_knowledge_base
from app.schemas import CHAT_MAX_REQUEST_BYTES, ChatRequest, ChatResponse

router = APIRouter(tags=["ai"])


@cache
def get_agent() -> RuleBasedAgent:
    return RuleBasedAgent(get_provider(), get_knowledge_base())


def limit_request_size(content_length: Annotated[int | None, Header()] = None) -> None:
    """請求大小上限（契約 v2：32 KB）。超過回 413。訊息長度、歷史輪數與總字數另由 ChatRequest 驗證（422）。"""
    if content_length is not None and content_length > CHAT_MAX_REQUEST_BYTES:
        raise HTTPException(status_code=413, detail=f"request body exceeds {CHAT_MAX_REQUEST_BYTES} bytes")


@router.post(
    "/ai/chat",
    response_model=ChatResponse,
    response_model_by_alias=True,
    dependencies=[Depends(limit_request_size)],
)
def chat(req: ChatRequest) -> ChatResponse:
    # Phase 2A 起依 llm.plan_providers 選擇 Gemini／Ollama，失敗時降級到規則式並標示 model.fallback。
    return get_agent().chat(req)
