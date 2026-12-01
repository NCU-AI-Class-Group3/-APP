"""LLM 客戶端介面（負責人：A）。

Phase 3 實作順序（皆可免費使用）：
1. Gemini API 免費額度（期中提案的主要方案；金鑰 ASTRO_GEMINI_API_KEY 只放後端）
2. 本機 Ollama（無網路／無額度時的備援）
3. OpenAI API（選用、比較用）
沒有任何 LLM 可用時，`get_llm_client()` 回傳 None，AI Agent 使用規則式 fallback。
"""

from typing import Literal, Protocol, TypedDict


class ChatMessage(TypedDict):
    role: Literal["user", "assistant"]
    content: str


class LlmClient(Protocol):
    id: str

    def complete(self, system: str, messages: list[ChatMessage]) -> str: ...


def get_llm_client() -> LlmClient | None:
    """Phase 0：尚未接任何 LLM。"""
    return None
