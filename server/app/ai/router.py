from functools import cache

from fastapi import APIRouter

from app.ai.agent import RuleBasedAgent
from app.astro.provider import get_provider
from app.rag.knowledge import get_knowledge_base
from app.schemas import ChatRequest, ChatResponse

router = APIRouter(tags=["ai"])

# 請求本體 32 KB 上限（413）由 app/ai/body_limit.py 的中介層強制，涵蓋 chunked 與不實 Content-Length。
CHAT_PATH = "/api/ai/chat"


@cache
def get_agent() -> RuleBasedAgent:
    return RuleBasedAgent(get_provider(), get_knowledge_base())


@router.post(
    "/ai/chat",
    response_model=ChatResponse,
    response_model_by_alias=True,
)
def chat(req: ChatRequest) -> ChatResponse:
    # Phase 2A 起依 llm.plan_providers 選擇 Gemini／Ollama，失敗時降級到規則式並標示 model.fallback。
    return get_agent().chat(req)
