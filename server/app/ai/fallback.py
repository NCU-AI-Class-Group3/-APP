"""Gemini → Ollama → RuleBasedAgent 降級流程（Phase 2A，負責人：C）。

本模組只負責「依序嘗試 LLM provider」；最後一層 RuleBasedAgent 由呼叫端（agent.py，整合時接線）處理：
`FallbackOutcome.result is None` 表示所有 LLM provider 都不可用／失敗，呼叫端應改用規則式 fallback，
並以 `outcome.fallback_reason` 填 `ModelInfo.fallback_reason`。

時間規則（PHASE2_PLAN §9 R7）：每個 provider 單次逾時 ≤ `provider_timeout_s`（預設 15 s）、同一 provider
不重試、整體降級預算 `total_budget_s`（預設 20 s）。剩餘預算不足 `min_attempt_s` 時不再呼叫下一個 provider。
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass, field, replace

import httpx

from app.ai.llm import LlmClient, LlmError, LlmRequest, LlmResult, ProviderPlan, plan_providers
from app.ai.providers.gemini import GeminiClient
from app.ai.providers.ollama import OllamaClient
from app.config import Settings
from app.schemas import FallbackReason

PROVIDER_TIMEOUT_S = 15.0
TOTAL_BUDGET_S = 20.0
MIN_ATTEMPT_S = 1.0


@dataclass(frozen=True)
class ProviderAttempt:
    """單一 provider 的嘗試紀錄（不含例外訊息；供後端日誌與測試）。"""

    provider: str
    model: str
    #: None = 成功；其餘為 FallbackReason（設定停用原因或 LlmErrorCode；預算耗盡記為 timeout）
    reason: FallbackReason | None
    skipped: bool = False  # True = 未實際呼叫（設定停用或預算不足）
    elapsed_s: float = 0.0


@dataclass(frozen=True)
class FallbackOutcome:
    result: LlmResult | None
    attempts: list[ProviderAttempt] = field(default_factory=list)

    @property
    def fallback(self) -> bool:
        """實際回答者不是設定順序中的第一個 provider（含全部失敗改用規則式）。"""
        if not self.attempts:
            return False
        first = self.attempts[0]
        return self.result is None or (self.result.provider, self.result.model) != (first.provider, first.model)

    @property
    def fallback_reason(self) -> FallbackReason | None:
        """為何沒用首選引擎＝第一個失敗／停用項目的原因；沒有降級時為 None。"""
        if not self.fallback:
            return None
        for a in self.attempts:
            if a.reason is not None:
                return a.reason
        return None


class FallbackChain:
    def __init__(
        self,
        plans: list[ProviderPlan],
        clients: dict[str, LlmClient],
        *,
        provider_timeout_s: float = PROVIDER_TIMEOUT_S,
        total_budget_s: float = TOTAL_BUDGET_S,
        min_attempt_s: float = MIN_ATTEMPT_S,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._plans = plans
        self._clients = clients
        self._provider_timeout_s = provider_timeout_s
        self._total_budget_s = total_budget_s
        self._min_attempt_s = min_attempt_s
        self._clock = clock

    def generate(self, request: LlmRequest) -> FallbackOutcome:
        """依序嘗試；永不擲例外。"""
        start = self._clock()
        attempts: list[ProviderAttempt] = []
        for plan in self._plans:
            client = self._clients.get(plan.provider) if plan.enabled else None
            if client is None:
                reason: FallbackReason = plan.reason or "unavailable"
                attempts.append(ProviderAttempt(plan.provider, plan.model, reason, skipped=True))
                continue
            remaining = self._total_budget_s - (self._clock() - start)
            if remaining < self._min_attempt_s:
                attempts.append(ProviderAttempt(plan.provider, plan.model, "timeout", skipped=True))
                continue
            timeout_s = min(request.timeout_s, self._provider_timeout_s, remaining)
            t0 = self._clock()
            try:
                result = client.generate(replace(request, timeout_s=timeout_s))
            except LlmError as err:
                attempts.append(ProviderAttempt(plan.provider, plan.model, err.code, elapsed_s=self._clock() - t0))
            except Exception:  # noqa: BLE001 - 客戶端實作缺陷也不得外洩或中斷降級
                attempts.append(ProviderAttempt(plan.provider, plan.model, "invalid-response", elapsed_s=self._clock() - t0))
            else:
                attempts.append(ProviderAttempt(plan.provider, plan.model, None, elapsed_s=self._clock() - t0))
                return FallbackOutcome(result, attempts)
        return FallbackOutcome(None, attempts)


def build_fallback_chain(
    settings: Settings,
    *,
    http_client: httpx.Client | None = None,
    provider_timeout_s: float | None = None,
    total_budget_s: float = TOTAL_BUDGET_S,
    clock: Callable[[], float] = time.monotonic,
) -> FallbackChain:
    """依設定建立降級鏈。雲端未啟用或缺金鑰時 Gemini 不會被建立（不會有任何雲端呼叫）。
    取代 llm.get_llm_clients 的 M0 空實作；整合時由 agent.py 呼叫。"""
    plans = plan_providers(settings)
    clients: dict[str, LlmClient] = {}
    for plan in plans:
        if not plan.enabled:
            continue
        if plan.provider == "gemini" and settings.gemini_api_key is not None:
            clients["gemini"] = GeminiClient(
                settings.gemini_api_key.get_secret_value(), plan.model, http_client=http_client
            )
        elif plan.provider == "ollama" and settings.ollama_base_url:
            clients["ollama"] = OllamaClient(settings.ollama_base_url, plan.model, http_client=http_client)
    return FallbackChain(
        plans,
        clients,
        provider_timeout_s=provider_timeout_s if provider_timeout_s is not None else settings.llm_timeout_s,
        total_budget_s=total_budget_s,
        clock=clock,
    )
