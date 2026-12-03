"""LLM 客戶端契約（負責人：A）。Phase 2 M0：v2，供 Phase 2A 實作 Gemini／Ollama 客戶端。

降級順序（設定 ASTRO_LLM_PROVIDERS，預設 "gemini,ollama"）：
  雲端 Gemini（需 ASTRO_AI_CLOUD_ENABLED=true 且有 ASTRO_GEMINI_API_KEY）
  → 本機 Ollama（需 ASTRO_OLLAMA_BASE_URL 可連線）
  → RuleBasedAgent（永遠可用；CI 與無模型環境使用）

規則：
- 模型名稱一律來自設定（config.Settings），核心程式不寫死。
- API 金鑰只存在後端環境變數；不得寫入程式、日誌、回應或前端。
- 每次呼叫必須有逾時與輸出 token 上限；失敗以 LlmError 回報，由呼叫端決定降級，不得無限重試。
- M0 不實作任何真實客戶端：get_llm_clients() 回傳空清單，AI 一律使用規則式 fallback。
"""

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol, TypedDict

from app.config import Settings

LlmProviderName = Literal["gemini", "ollama"]
LlmErrorCode = Literal["timeout", "rate-limited", "unavailable", "invalid-response", "quota", "disabled"]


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
    """模型呼叫失敗。retryable=True 時呼叫端可改用下一個 provider，但同一 provider 不重試超過 1 次。"""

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
    reason: str | None = None  # enabled=False 的原因


def plan_providers(settings: Settings) -> list[ProviderPlan]:
    """依設定列出 provider 順序與是否可用。M0 只做設定解析，不連線。"""
    plans: list[ProviderPlan] = []
    for name in [p.strip() for p in settings.llm_providers.split(",") if p.strip()]:
        if name == "gemini":
            if not settings.ai_cloud_enabled:
                plans.append(ProviderPlan("gemini", settings.gemini_model, False, "cloud-disabled"))
            elif not settings.gemini_api_key:
                plans.append(ProviderPlan("gemini", settings.gemini_model, False, "missing-api-key"))
            else:
                plans.append(ProviderPlan("gemini", settings.gemini_model, True))
        elif name == "ollama":
            plans.append(ProviderPlan("ollama", settings.ollama_model, bool(settings.ollama_base_url), None if settings.ollama_base_url else "no-base-url"))
        else:
            raise ValueError(f"unknown LLM provider in ASTRO_LLM_PROVIDERS: {name!r}")
    return plans


def get_llm_clients(settings: Settings) -> list[LlmClient]:
    """Phase 2A 實作：依 plan_providers 建立客戶端。M0：尚未實作任何客戶端。"""
    plan_providers(settings)  # 先驗證設定格式
    return []
