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
DataProvenance = Literal[
    "measured", "catalog", "derived", "ephemeris-high", "ephemeris-approx", "illustrative", "mock"
]
ScaleMode = Literal["real", "display"]


class Vec3(ApiModel):
    x: float
    y: float
    z: float


class LocalizedName(ApiModel):
    en: str
    zh_tw: str = Field(alias="zhTW")


class DataSource(ApiModel):
    title: str
    url: str
    retrieved_at: str
    license: str | None = Field(default=None, exclude_if=lambda v: v is None)


class DataPrecision(ApiModel):
    uncertainty: float
    unit: Literal["km", "arcsec", "percent", "s"]
    statistic: Literal["typical", "max"]
    basis: str


class NorthPole(ApiModel):
    ra_deg: float
    dec_deg: float


def _omit_none() -> dict:
    """選填欄位為 None 時不輸出（前端以「欄位不存在」表示未知）。"""
    return {"default": None, "exclude_if": lambda v: v is None}


class CelestialBody(ApiModel):
    """選填欄位缺少 = 未知；不得以 0 代替。對應 web/src/core/types.ts。"""

    id: str
    name: LocalizedName
    aliases: list[str] | None = Field(**_omit_none())
    kind: BodyKind
    parent_id: str | None
    naif_id: int | None = Field(**_omit_none())
    mean_radius_km: float
    gm_km3_s2: float | None = Field(alias="gmKm3S2", **_omit_none())
    rotation_period_hours: float | None = Field(**_omit_none())
    rotation_retrograde: bool | None = Field(**_omit_none())
    north_pole_icrf: NorthPole | None = Field(**_omit_none())
    axial_tilt_deg: float | None = Field(**_omit_none())
    orbital_period_days: float | None = Field(**_omit_none())
    color: str
    sources: list[DataSource] | None = Field(**_omit_none())
    provenance: DataProvenance | None = Field(**_omit_none())


class StateVector(ApiModel):
    """天體本體中心；標準為日心（centerId 'sun'）ICRF、km、JD TDB。'ssb' = 太陽系質心。"""

    body_id: str
    frame: FrameId
    center_id: str
    epoch_jd_tdb: float
    position_km: Vec3
    velocity_km_s: Vec3 | None = Field(alias="velocityKmS", **_omit_none())
    provenance: DataProvenance | None = Field(**_omit_none())
    precision: DataPrecision | None = Field(**_omit_none())
    stale: bool | None = Field(**_omit_none())


# ---- Command API（對應 web/src/contracts/commands.ts） -----------------------


class FocusCommand(ApiModel):
    type: Literal["focus"] = "focus"
    body_id: str
    request_id: str | None = Field(default=None, min_length=1, max_length=64, exclude_if=lambda v: v is None)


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


ChatKind = Literal["chat", "science", "action", "error"]


class ChatResponse(ApiModel):
    """AI 回覆。commands = 使用者明確要求、前端應執行的指令；suggested_commands = 只顯示為建議按鈕、不自動執行。

    回覆文字不得宣稱場景操作已完成：是否完成由前端依 SceneEvent.flight 判定。
    """

    reply: str
    kind: ChatKind = "chat"
    commands: list[Command]
    suggested_commands: list[Command] = Field(default_factory=list)
    sources: list[SourceRef]
    engine: str
