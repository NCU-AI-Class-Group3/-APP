from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.rag.knowledge import KnowledgeBase, get_knowledge_base
from app.schemas import KnowledgeSearchResponse

router = APIRouter(tags=["knowledge"])


@router.get("/knowledge/search", response_model=KnowledgeSearchResponse, response_model_by_alias=True)
def search(
    kb: Annotated[KnowledgeBase, Depends(get_knowledge_base)],
    q: Annotated[str, Query(min_length=1, max_length=500)],
    k: Annotated[int, Query(ge=1, le=10)] = 3,
) -> KnowledgeSearchResponse:
    return KnowledgeSearchResponse(query=q, passages=kb.search(q, k), source=f"{kb.id}@{kb.version}")
