"""跨模組共用的 API 資料格式（負責人：A）。

JSON 一律 camelCase，與前端 web/src/contracts/*.ts 一一對應；任一邊修改都必須同步另一邊。
B／C／D 需要變更時請開 GitHub Issue（interface-change），不要直接修改本檔。
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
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


# ---- 知識庫（Phase 2 M0：契約 v2，向後相容）-------------------------------------

KnowledgeCategory = Literal[
    "physical",      # 物理參數（半徑、質量、自轉）
    "orbit",         # 軌道與運動
    "surface",       # 地表與地質
    "atmosphere",    # 大氣
    "exploration",   # 探測任務史
    "concept",       # 天文概念、定義
    "phenomenon",    # 天象（日食、衝等）
    "other",
]

SourceKind = Literal["knowledge-base", "official-api", "catalog"]


class KnowledgeRecord(ApiModel):
    """靜態知識庫的一筆經審核文件（JSONL 一行一筆；負責人：C 內容、A 格式）。

    全部欄位必填（body_id 可為 null）；缺來源、授權或取得日期的資料不得進入知識庫。
    """

    id: str = Field(min_length=1, max_length=128, pattern=r"^[a-z0-9][a-z0-9._-]*$")
    body_id: str | None
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=4000)
    category: KnowledgeCategory
    source_title: str = Field(min_length=1)
    source_url: str = Field(pattern=r"^https?://")
    retrieved_at: str = Field(description="ISO-8601 UTC 取得日期")
    license: str = Field(min_length=1)
    language: Literal["zh-TW", "en"]
    version: int = Field(default=1, ge=1, description="文件修訂版本；內容變更時 +1")


class KnowledgePassage(ApiModel):
    """檢索結果（KnowledgeRecord＋分數）。v2 新欄位皆選填，Phase 0 的 Mock 知識庫仍相容。"""

    id: str
    body_id: str | None
    title: str
    text: str
    source_title: str
    source_url: str
    score: float
    category: KnowledgeCategory | None = Field(default=None, exclude_if=lambda v: v is None)
    retrieved_at: str | None = Field(default=None, exclude_if=lambda v: v is None)
    license: str | None = Field(default=None, exclude_if=lambda v: v is None)
    language: Literal["zh-TW", "en"] | None = Field(default=None, exclude_if=lambda v: v is None)
    #: 檢索方法，供評估比較（例：'bm25'、'dense-e5-small'、'hybrid-rrf'、'mock-keyword'）
    retriever: str | None = Field(default=None, exclude_if=lambda v: v is None)


class KnowledgeSearchResponse(ApiModel):
    query: str
    passages: list[KnowledgePassage]
    source: str


# ---- AI 對話（Phase 2 M0：契約 v2，向後相容）------------------------------------

#: 請求大小與上下文上限（防止無限制使用 token）。前端 web/src/contracts/api.ts 的 CHAT_LIMITS 必須相同。
#: 字數一律為 Unicode code point（Python len()；前端以 Array.from 計算），不是 UTF-16 code unit。
#: 位元組上限以實際讀入的 HTTP 本體（UTF-8 JSON）計算，由 app/ai/body_limit.py 強制（413）。
#: 含孤立 surrogate（無法編成 UTF-8）的字串一律 422，不會進入 Agent 或 LLM。
CHAT_MAX_MESSAGE_CHARS = 2000
CHAT_MAX_HISTORY_TURNS = 10
CHAT_MAX_HISTORY_CHARS = 8000
CHAT_MAX_BODY_IDS = 64
CHAT_MAX_REQUEST_BYTES = 32_768


class JdTdbRangeModel(ApiModel):
    from_jd_tdb: float
    to_jd_tdb: float


class ChatContext(ApiModel):
    """AI 可看到的場景狀態（由前端 app/sceneContext.ts 建立；全部選填以相容舊前端）。"""

    focus_id: str | None = None
    jd_tdb: float | None = None
    selected_id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    scale_mode: ScaleMode | None = Field(default=None, exclude_if=lambda v: v is None)
    #: 星曆有效範圍；AI 不得建議超出範圍的日期
    valid_range_jd_tdb: JdTdbRangeModel | None = Field(default=None, exclude_if=lambda v: v is None)
    #: 目前可操作的天體 id（前端正式目錄）
    body_ids: list[str] | None = Field(default=None, max_length=CHAT_MAX_BODY_IDS, exclude_if=lambda v: v is None)
    #: 前端支援的 Command type，AI 只能產生其中之一
    capabilities: list[str] | None = Field(default=None, max_length=16, exclude_if=lambda v: v is None)


class ChatTurn(ApiModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=CHAT_MAX_MESSAGE_CHARS)


class ChatRequest(ApiModel):
    message: str = Field(min_length=1, max_length=CHAT_MAX_MESSAGE_CHARS)
    context: ChatContext | None = None
    #: 多輪對話：最近的對話（舊到新），不含本次 message。超過上限回 422，由前端截斷。
    history: list[ChatTurn] = Field(default_factory=list, max_length=CHAT_MAX_HISTORY_TURNS)
    #: 前端產生的請求編號（1–64 字元），原樣回傳，用於取消與追蹤
    request_id: str | None = Field(default=None, min_length=1, max_length=64)

    @model_validator(mode="after")
    def _history_budget(self) -> "ChatRequest":
        if sum(len(t.content) for t in self.history) > CHAT_MAX_HISTORY_CHARS:
            raise ValueError(f"history exceeds {CHAT_MAX_HISTORY_CHARS} characters")
        # Pydantic 只在部分 str 欄位拒絕孤立 surrogate（`str | None` 聯集欄位不會）；這裡統一檢查所有文字，
        # 確保之後送 LLM、寫日誌時的 UTF-8 編碼不會失敗。
        if not _is_well_formed(self.model_dump(mode="python")):
            raise ValueError("text contains lone surrogates (not valid UTF-8)")
        return self


def _is_well_formed(value: object) -> bool:
    if isinstance(value, str):
        try:
            value.encode("utf-8")
        except UnicodeEncodeError:
            return False
        return True
    if isinstance(value, dict):
        return all(_is_well_formed(v) for v in value.values())
    if isinstance(value, list):
        return all(_is_well_formed(v) for v in value)
    return True


class SourceRef(ApiModel):
    title: str
    url: str
    #: v2：對應的知識庫文件 id 或官方 API 名稱；回答引用的每個來源都必須能追溯到實際檢索結果
    id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    kind: SourceKind | None = Field(default=None, exclude_if=lambda v: v is None)
    retrieved_at: str | None = Field(default=None, exclude_if=lambda v: v is None)
    license: str | None = Field(default=None, exclude_if=lambda v: v is None)


ChatKind = Literal["chat", "science", "action", "error"]

#: 回答狀態：answered＝有依據的回答；insufficient-evidence＝檢索不足，明確表示不確定且不引用來源；
#: out-of-scope＝非天文問題；refused＝拒絕（例：要求執行程式碼）；error＝服務錯誤。
AnswerStatus = Literal["answered", "insufficient-evidence", "out-of-scope", "refused", "error"]

LlmProvider = Literal["gemini", "ollama", "rules"]


# ---- 降級原因與錯誤碼（契約 v2.1）--------------------------------------------------
# 三層詞彙，皆為固定列舉，前端以代碼對照繁體中文提示，不顯示後端字串：
#   ProviderDisabledReason：設定層，provider 未被使用的原因（app/ai/llm.py ProviderPlan.reason）
#   LlmErrorCode：provider 層，呼叫模型失敗的原因（app/ai/llm.py LlmError.code）
#   FallbackReason = 上述兩者聯集：ModelInfo.fallback_reason，說明為何沒有使用首選引擎
#   ChatErrorCode：API 層，ChatResponse.error 與 HTTP 狀態對應；LlmErrorCode → ChatErrorCode 見 llm.LLM_TO_CHAT_ERROR

#: 未啟用（cloud-disabled：雲端 AI 未經授權開啟）／未設定（missing-api-key、no-base-url）
ProviderDisabledReason = Literal["cloud-disabled", "missing-api-key", "no-base-url"]
#: unavailable＝連線失敗或服務不可用；timeout＝推論逾時；rate-limited＝速率限制（可稍後重試）；
#: quota-exceeded＝免費額度用盡（不自動重試）；invalid-response＝模型回應不合法（格式錯誤、虛構引用、越權指令）
LlmErrorCode = Literal["unavailable", "timeout", "rate-limited", "quota-exceeded", "invalid-response"]
FallbackReason = Literal[
    "cloud-disabled", "missing-api-key", "no-base-url",
    "unavailable", "timeout", "rate-limited", "quota-exceeded", "invalid-response",
]
#: invalid-request＝使用者請求不合法（HTTP 422）；payload-too-large＝請求超過 32 KB（HTTP 413）；
#: internal＝伺服器內部錯誤或模型回應不合法且無可用備援
ChatErrorCode = Literal[
    "timeout", "rate-limited", "quota-exceeded", "unavailable", "invalid-request", "payload-too-large", "internal",
]


class ModelInfo(ApiModel):
    """實際產生回答的引擎。fallback=True 表示首選引擎失敗後降級。"""

    provider: LlmProvider
    model: str
    fallback: bool = False
    #: 降級原因（固定列舉；首選 provider 未使用或失敗的原因）
    fallback_reason: FallbackReason | None = Field(default=None, exclude_if=lambda v: v is None)


class ChatError(ApiModel):
    code: ChatErrorCode
    #: 固定的安全說明文字（不得含例外訊息、金鑰、內部路徑）；UI 應以 code 對照繁體中文提示
    message: str
    retryable: bool


#: 非正常回答：不得觸發任何場景操作（commands、suggested_commands 一律清空）
NON_ANSWER_STATUSES: frozenset[str] = frozenset({"insufficient-evidence", "out-of-scope", "refused", "error"})


class ChatResponse(ApiModel):
    """AI 回覆。commands = 使用者明確要求、前端應執行的指令；suggested_commands = 只顯示為建議按鈕、不自動執行。

    回覆文字不得宣稱場景操作已完成：是否完成由前端依 SceneEvent.flight 判定。

    操作安全（契約 v2.1，由 _enforce_operation_safety 在建立回應時強制，不依賴 System Prompt）：
    - answer_status 屬於 NON_ANSWER_STATUSES、或帶有 error → commands 與 suggested_commands 清空。
    - commands 只允許出現在 kind='action'（使用者明確要求的操作）；科學問答等其他 kind 一律清空，
      因此 Phase 2A 的 LLM 科學回答不能自行觸發場景操作。
    - insufficient-evidence → sources 清空（不得附虛構或不適用的引用）。
    策略為「清除」而非拋出驗證錯誤：不合法的模型輸出不會造成 HTTP 500，回答文字仍可顯示。
    """

    reply: str
    kind: ChatKind = "chat"
    commands: list[Command]
    suggested_commands: list[Command] = Field(default_factory=list)
    sources: list[SourceRef]
    #: 相容 v1 的引擎字串（例：'mock-rules'、'gemini:gemini-3.1-flash-lite'）；新前端改讀 model
    engine: str
    #: v2 選填欄位
    answer_status: AnswerStatus | None = Field(default=None, exclude_if=lambda v: v is None)
    model: ModelInfo | None = Field(default=None, exclude_if=lambda v: v is None)
    request_id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    error: ChatError | None = Field(default=None, exclude_if=lambda v: v is None)

    @model_validator(mode="after")
    def _enforce_operation_safety(self) -> "ChatResponse":
        non_answer = self.answer_status in NON_ANSWER_STATUSES or self.error is not None
        # 模型為 frozen；此處是建立過程的最後一步，直接寫入欄位
        if non_answer or self.kind != "action":
            object.__setattr__(self, "commands", [])
        if non_answer:
            object.__setattr__(self, "suggested_commands", [])
        if self.answer_status == "insufficient-evidence":
            object.__setattr__(self, "sources", [])
        return self


# ---- 唯讀科學工具（Phase 2B 預留；M0 只定義名稱與參數，不實作）-------------------------

ScienceToolName = Literal["getBodyInfo", "getDistance", "compareBodies", "getSceneContext"]


class ToolCall(ApiModel):
    """LLM 提出的工具呼叫。只允許唯讀科學工具或既有 Command；不得執行任意程式碼。"""

    name: ScienceToolName
    arguments: dict[str, str | float | int | bool | None] = Field(default_factory=dict)
