"""規則式 Mock Agent（負責人：A）。

Phase 0 不呼叫任何 LLM：以關鍵字把自然語言轉成 Command，問題則交給 KnowledgeBase 檢索。
Phase 2A 起由 LLM（Gemini／Ollama）回答科學問題、Phase 2B 起以 Tool Calling 產生指令；本規則式版本永遠保留為無模型環境的最終 fallback。
"""

import re

from app.astro.provider import EphemerisProvider
from app.rag.knowledge import KnowledgeBase
from app.schemas import (
    ModelInfo,
    ChatRequest,
    ChatResponse,
    Command,
    FocusCommand,
    SetPausedCommand,
    SetScaleCommand,
    SourceRef,
)

ENGINE_ID = "mock-rules"
#: v2 ModelInfo：規則式引擎（不是 LLM）
RULES_MODEL = ModelInfo(provider="rules", model="rule-based-v1")

_GO = re.compile(r"去|飛到|前往|帶我|傳送|go to|fly to|take me", re.IGNORECASE)
_REAL = re.compile(r"真實尺度|real scale", re.IGNORECASE)
_DISPLAY = re.compile(r"展示尺度|display scale", re.IGNORECASE)
_PAUSE = re.compile(r"暫停|pause", re.IGNORECASE)
_RESUME = re.compile(r"繼續|播放|resume|play", re.IGNORECASE)


class RuleBasedAgent:
    def __init__(self, provider: EphemerisProvider, kb: KnowledgeBase) -> None:
        self._kb = kb
        self._names: list[tuple[str, str, str]] = []  # (關鍵字, body id, 中文名)
        for b in provider.list_bodies():
            for alias in (b.name.zh_tw, b.name.en.lower(), b.id):
                self._names.append((alias, b.id, b.name.zh_tw))
        self._names.sort(key=lambda n: len(n[0]), reverse=True)

    def _find_body(self, text: str) -> tuple[str, str] | None:
        lower = text.lower()
        for alias, body_id, zh in self._names:
            if alias in lower:
                return body_id, zh
        return None

    def parse_commands(self, text: str) -> tuple[list[Command], list[str]]:
        commands: list[Command] = []
        replies: list[str] = []
        body = self._find_body(text)
        if body and _GO.search(text):
            commands.append(FocusCommand(body_id=body[0]))
            replies.append(f"將前往{body[1]}。")
        if _REAL.search(text):
            commands.append(SetScaleCommand(mode="real"))
            replies.append("將切換為真實尺度。")
        elif _DISPLAY.search(text):
            commands.append(SetScaleCommand(mode="display"))
            replies.append("將切換為展示尺度。")
        if _PAUSE.search(text):
            commands.append(SetPausedCommand(paused=True))
            replies.append("將暫停時間。")
        elif _RESUME.search(text):
            commands.append(SetPausedCommand(paused=False))
            replies.append("將繼續播放時間。")
        return commands, replies

    def chat(self, req: ChatRequest) -> ChatResponse:
        """規則式回答（無模型環境的最終備援）。v2：標示 answer_status、model、request_id；
        檢索不到時明確回報 insufficient-evidence 且不附任何來源。"""
        common = {"engine": ENGINE_ID, "model": RULES_MODEL, "request_id": req.request_id}
        commands, replies = self.parse_commands(req.message)
        if commands:
            return ChatResponse(reply="".join(replies), kind="action", commands=commands, sources=[], answer_status="answered", **common)

        passages = self._kb.search(req.message, k=2)
        if not passages:
            return ChatResponse(
                reply="目前的知識庫沒有足夠資料回答這個問題，我不確定答案。（規則式模式：知識庫僅含少量示範段落）",
                kind="chat",
                commands=[],
                sources=[],
                answer_status="insufficient-evidence",
                **common,
            )
        return ChatResponse(
            reply=passages[0].text,
            kind="science",
            commands=[],
            sources=[
                SourceRef(title=p.source_title, url=p.source_url, id=p.id, kind="knowledge-base", retrieved_at=p.retrieved_at, license=p.license)
                for p in passages
            ],
            answer_status="answered",
            **common,
        )
