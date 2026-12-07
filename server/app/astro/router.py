from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from app.astro.provider import EphemerisProvider, UnknownBodyError, get_provider
from app.schemas import BodiesResponse, EphemerisResponse

router = APIRouter(tags=["astro"])

Provider = Annotated[EphemerisProvider, Depends(get_provider)]


@router.get("/bodies", response_model=BodiesResponse, response_model_by_alias=True)
def list_bodies(provider: Provider) -> BodiesResponse:
    source = getattr(provider, "catalog_source", provider.id)
    return BodiesResponse(bodies=provider.list_bodies(), source=source)


@router.get("/ephemeris", response_model=EphemerisResponse, response_model_by_alias=True)
def ephemeris(
    provider: Provider,
    body: Annotated[str, Query(min_length=1, max_length=64)],
    jd_tdb: Annotated[float, Query(alias="jdTdb", ge=0)],
) -> EphemerisResponse:
    try:
        state = provider.get_state(body, jd_tdb)
    except UnknownBodyError as exc:
        raise HTTPException(status_code=404, detail=f"Unknown body: {body}") from exc
    source = getattr(provider, "ephemeris_source", provider.id)
    return EphemerisResponse(**state.model_dump(), source=source)
