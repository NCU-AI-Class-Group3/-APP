from functools import cache

from fastapi import APIRouter

from app.ai.agent import RuleBasedAgent
from app.ai.evidence import body_aliases, supporting_passages
from app.ai.fallback import build_fallback_chain
from app.ai.llm import plan_providers
from app.ai.service import ChatService
from app.astro.provider import get_provider
from app.config import get_settings
from app.rag.knowledge import get_knowledge_base
from app.schemas import AiStatusResponse, ChatRequest, ChatResponse

router = APIRouter(tags=["ai"])

# 請求本體 32 KB 上限（413）由 app/ai/body_limit.py 的中介層強制，涵蓋 chunked 與不實 Content-Length。
CHAT_PATH = "/api/ai/chat"


@cache
def get_agent() -> ChatService:
    settings = get_settings()
    kb = get_knowledge_base()
    aliases = body_aliases()
    # 測試用 fixture 知識庫沿用 Phase 0 行為；正式知識庫的規則式回答必須通過證據規則。
    gate = None if settings.rag_mode == "fixture" else (
        lambda question, passages: supporting_passages(question, passages, aliases)
    )
    return ChatService(
        RuleBasedAgent(get_provider(), kb, evidence_gate=gate),
        kb,
        build_fallback_chain(settings),
        plan_providers(settings),
        settings,
        aliases,
    )


@router.post("/ai/chat", response_model=ChatResponse, response_model_by_alias=True)
def chat(req: ChatRequest) -> ChatResponse:
    return get_agent().chat(req)


@router.get("/ai/status", response_model=AiStatusResponse, response_model_by_alias=True)
def status() -> AiStatusResponse:
    return get_agent().status()
