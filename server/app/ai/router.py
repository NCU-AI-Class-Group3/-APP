from functools import cache

from fastapi import APIRouter

from app.ai.agent import RuleBasedAgent
from app.astro.provider import get_provider
from app.rag.knowledge import get_knowledge_base
from app.schemas import ChatRequest, ChatResponse

router = APIRouter(tags=["ai"])


@cache
def get_agent() -> RuleBasedAgent:
    return RuleBasedAgent(get_provider(), get_knowledge_base())


@router.post("/ai/chat", response_model=ChatResponse, response_model_by_alias=True)
def chat(req: ChatRequest) -> ChatResponse:
    return get_agent().chat(req)
