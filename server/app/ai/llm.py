"""LLM 客戶端契約（負責人：A）。Phase 2 M0：v2，供 Phase 2A 實作 Gemini／Ollama 客戶端。

降級順序（設定 ASTRO_LLM_PROVIDERS，預設 "gemini,ollama"）：
  雲端 Gemini（需 ASTRO_AI_CLOUD_ENABLED=true 且有 ASTRO_GEMINI_API_KEY）
  → 本機 Ollama（需 ASTRO_OLLAMA_BASE_URL 可連線）
  → RuleBasedAgent（永遠可用；CI 與無模型環境使用）

規則：
- 模型名稱一律來自設定（config.Settings），核心程式不寫死。
- API 金鑰只存在後端環境變數；不得寫入程式、日誌、回應或前端。
- 每次呼叫必須有逾時與輸出 token 上限；失敗以 LlmError 回報，由呼叫端決定降級，不得無限重試。
- 預設設定（雲端關閉、無 Ollama URL）下 get_llm_clients() 為空，AI 一律使用規則式 fallback。
"""

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol, TypedDict

from app.config import Settings
from app.schemas import ChatError, ChatErrorCode, LlmErrorCode, ProviderDisabledReason

LlmProviderName = Literal["gemini", "ollama"]

#: LlmErrorCode（provider 層）→ ChatErrorCode（API 層）與是否可重試。只在所有 provider（含規則式）都無法回答時使用；
#: 一般情況下 provider 失敗會降級，並以 ModelInfo.fallback_reason（= LlmErrorCode 原值）回報。
LLM_TO_CHAT_ERROR: dict[LlmErrorCode, tuple[ChatErrorCode, bool]] = {
    "unavailable": ("unavailable", True),
    "timeout": ("timeout", True),
    "rate-limited": ("rate-limited", True),
    "quota-exceeded": ("quota-exceeded", False),
    "invalid-response": ("internal", True),
}

#: ChatError.message 一律使用固定文字，不得傳出例外訊息、金鑰或內部路徑。
CHAT_ERROR_MESSAGES: dict[ChatErrorCode, str] = {
    "timeout": "model inference timed out",
    "rate-limited": "model rate limit reached, please retry later",
    "quota-exceeded": "free model quota exhausted",
    "unavailable": "model service unavailable",
    "invalid-request": "invalid chat request",
    "payload-too-large": "chat request too large",
    "internal": "internal error",
}


def chat_error_from_llm(error: "LlmError") -> ChatError:
    """把 provider 例外轉成可安全傳給前端的 ChatError（忽略例外的 message）。"""
    code, retryable = LLM_TO_CHAT_ERROR[error.code]
    return ChatError(code=code, message=CHAT_ERROR_MESSAGES[code], retryable=retryable)


class ChatMessage(TypedDict):
    role: Literal["user", "assistant"]
    content: str


@dataclass(frozen=True)
class ToolSpec:
    """提供給模型的唯讀工具描述（Phase 2B）。parameters 為 JSON Schema。"""

    name: str
    description: str
    parameters: dict[str, Any]


@dataclass(frozen=True)
class LlmRequest:
    system: str
    messages: list[ChatMessage]
    #: 結構化輸出的 JSON Schema（None = 自由文字）
    response_schema: dict[str, Any] | None = None
    tools: list[ToolSpec] = field(default_factory=list)
    max_output_tokens: int = 512
    timeout_s: float = 15.0
    temperature: float = 0.2


@dataclass(frozen=True)
class LlmToolCall:
    name: str
    arguments: dict[str, Any]


@dataclass(frozen=True)
class LlmUsage:
    input_tokens: int
    output_tokens: int


@dataclass(frozen=True)
class LlmResult:
    text: str
    provider: LlmProviderName
    model: str
    tool_calls: list[LlmToolCall] = field(default_factory=list)
    usage: LlmUsage | None = None
    finish_reason: str | None = None


class LlmError(Exception):
    """模型呼叫失敗。retryable=True 時呼叫端可改用下一個 provider，但同一 provider 不重試超過 1 次。
    message 僅供後端日誌（不得含金鑰），不得傳給前端；對外一律經 chat_error_from_llm 轉換。"""

    def __init__(self, code: LlmErrorCode, message: str, *, retryable: bool) -> None:
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class LlmClient(Protocol):
    provider: LlmProviderName
    model: str

    @property
    def id(self) -> str:  # 例：'gemini:gemini-3.1-flash-lite'
        ...

    def generate(self, request: LlmRequest) -> LlmResult: ...


@dataclass(frozen=True)
class ProviderPlan:
    """設定解析後的 provider 計畫（不含金鑰內容）。"""

    provider: LlmProviderName
    model: str
    enabled: bool
    reason: ProviderDisabledReason | None = None  # enabled=False 的原因


def plan_providers(settings: Settings) -> list[ProviderPlan]:
    """依設定列出 provider 順序與是否可用。M0 只做設定解析，不連線。"""
    raw_parts = settings.llm_providers.split(",")
    names = [p.strip() for p in raw_parts]
    if not names or any(not name for name in names):
        raise ValueError("ASTRO_LLM_PROVIDERS must not be empty or contain blank entries")

    plans: list[ProviderPlan] = []
    seen: set[str] = set()
    for name in names:
        if name in seen:
            raise ValueError(f"duplicate LLM provider in ASTRO_LLM_PROVIDERS: {name!r}")
        seen.add(name)
        if name == "gemini":
            api_key = settings.gemini_api_key.get_secret_value().strip() if settings.gemini_api_key is not None else ""
            if not settings.ai_cloud_enabled:
                plans.append(ProviderPlan("gemini", settings.gemini_model, False, "cloud-disabled"))
            elif not api_key:
                plans.append(ProviderPlan("gemini", settings.gemini_model, False, "missing-api-key"))
            else:
                plans.append(ProviderPlan("gemini", settings.gemini_model, True))
        elif name == "ollama":
            base_url = (settings.ollama_base_url or "").strip()
            plans.append(ProviderPlan("ollama", settings.ollama_model, bool(base_url), None if base_url else "no-base-url"))
        else:
            raise ValueError(f"unknown LLM provider in ASTRO_LLM_PROVIDERS: {name!r}")
    return plans


def get_llm_clients(settings: Settings, *, http_client: Any = None) -> list[LlmClient]:
    """依 plan_providers 建立啟用中的客戶端（依嘗試順序）。停用的 provider 不建立、不連線。"""
    # 延遲匯入：providers 依賴本模組的契約型別
    from app.ai.providers.gemini import GeminiClient
    from app.ai.providers.ollama import OllamaClient

    clients: list[LlmClient] = []
    for plan in plan_providers(settings):
        if not plan.enabled:
            continue
        if plan.provider == "gemini" and settings.gemini_api_key is not None:
            key = settings.gemini_api_key.get_secret_value().strip()
            clients.append(GeminiClient(key, plan.model, http_client=http_client))
        elif plan.provider == "ollama" and settings.ollama_base_url:
            clients.append(OllamaClient(settings.ollama_base_url.strip(), plan.model, http_client=http_client))
    return clients
