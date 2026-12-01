"""跨模組共用的 API 資料格式（負責人：A）。

JSON 一律 camelCase，與前端 web/src/contracts/*.ts 一一對應；任一邊修改都必須同步另一邊。
B／C／D 需要變更時請開 GitHub Issue（interface-change），不要直接修改本檔。
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, frozen=True)


# ---- 基本型別 -------------------------------------------------------------

BodyKind = Literal["star", "planet", "dwarf-planet", "moon", "asteroid", "comet", "spacecraft"]
FrameId = Literal["ICRF", "ECLIPJ2000"]
ScaleMode = Literal["real", "display"]


class Vec3(ApiModel):
    x: float
    y: float
    z: float


class LocalizedName(ApiModel):
    en: str
    zh_tw: str = Field(alias="zhTW")


class CelestialBody(ApiModel):
    id: str
    name: LocalizedName
    kind: BodyKind
    parent_id: str | None
    naif_id: int | None = None
    mean_radius_km: float
    gm_km3_s2: float | None = Field(default=None, alias="gmKm3S2")
    color: str


class StateVector(ApiModel):
    """日心 ICRF、km、JD TDB。"""

    body_id: str
    frame: FrameId
    center_id: str
    epoch_jd_tdb: float
    position_km: Vec3
    velocity_km_s: Vec3 | None = Field(default=None, alias="velocityKmS")


# ---- Command API（對應 web/src/contracts/commands.ts） -----------------------


class FocusCommand(ApiModel):
    type: Literal["focus"] = "focus"
    body_id: str


class SelectCommand(ApiModel):
    type: Literal["select"] = "select"
    body_id: str | None


class SetTimeCommand(ApiModel):
    type: Literal["setTime"] = "setTime"
    jd_tdb: float


class SetTimeRateCommand(ApiModel):
    type: Literal["setTimeRate"] = "setTimeRate"
    days_per_second: float


class SetPausedCommand(ApiModel):
    type: Literal["setPaused"] = "setPaused"
    paused: bool


class SetScaleCommand(ApiModel):
    type: Literal["setScale"] = "setScale"
    mode: ScaleMode


Command = Annotated[
    FocusCommand | SelectCommand | SetTimeCommand | SetTimeRateCommand | SetPausedCommand | SetScaleCommand,
    Field(discriminator="type"),
]


# ---- 回應格式 ---------------------------------------------------------------


class HealthResponse(ApiModel):
    status: Literal["ok"]
    service: str
    version: str
    time_utc: str


class BodiesResponse(ApiModel):
    bodies: list[CelestialBody]
    source: str


class EphemerisResponse(StateVector):
    source: str


class KnowledgePassage(ApiModel):
    id: str
    body_id: str | None
    title: str
    text: str
    source_title: str
    source_url: str
    score: float


class KnowledgeSearchResponse(ApiModel):
    query: str
    passages: list[KnowledgePassage]
    source: str


class ChatContext(ApiModel):
    focus_id: str | None = None
    jd_tdb: float | None = None


class ChatRequest(ApiModel):
    message: str = Field(min_length=1, max_length=2000)
    context: ChatContext | None = None


class SourceRef(ApiModel):
    title: str
    url: str


class ChatResponse(ApiModel):
    reply: str
    commands: list[Command]
    sources: list[SourceRef]
    engine: str
