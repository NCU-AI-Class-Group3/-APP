"""規則式 Mock Agent（負責人：A）。

Phase 0 不呼叫任何 LLM：以關鍵字把自然語言轉成 Command，問題則交給 KnowledgeBase 檢索。
Phase 2A 起由 LLM（Gemini／Ollama）回答科學問題、Phase 2B 起以 Tool Calling 產生指令；本規則式版本永遠保留為無模型環境的最終 fallback。
"""

import re
from collections.abc import Callable

from app.astro.provider import EphemerisProvider
from app.rag.knowledge import KnowledgeBase
from app.schemas import (
    ModelInfo,
    ChatRequest,
    ChatResponse,
    Command,
    FocusCommand,
    KnowledgePassage,
    SetPausedCommand,
    SetScaleCommand,
    SourceRef,
)

ENGINE_ID = "mock-rules"
#: v2 ModelInfo：規則式引擎（不是 LLM）
RULES_MODEL = ModelInfo(provider="rules", model="rule-based-v1")

_CLAUSE_SPLIT = re.compile(r"[^，,。！？!?;；\n]+[，,。！？!?;；\n]*")
_GO_PHRASE = re.compile(
    r"飛到|飛往|飛向|飛去|前往|帶我去|帶我到|帶我看|幫我去|傳送(?:到|至)?|"
    r"\b(?:go\s+to|fly\s+to|take\s+me(?:\s+to)?)\b",
    re.IGNORECASE,
)
_NEGATION = re.compile(
    r"不要|別再|別|不用|不必|不想|不能|不可|無需|無須|切勿|請勿|"
    r"\b(?:don't|do\s+not|dont|never|not\s+(?:go|fly|take|pause|resume|play|switch))\b",
    re.IGNORECASE,
)
_QUESTION = re.compile(
    r"[？?]\s*$|嗎[？?。！!]?\s*$|呢[？?。！!]?\s*$|"
    r"多久|多少|幾天|幾年|多遠|多大|多高|多重|多快|為什麼|為何|怎麼|如何|"
    r"有沒有|是不是|是否|能不能|可不可以|幾顆|幾個|"
    r"\b(?:what|how|why|when|where|which|who|does|did|is|are|was|were)\b",
    re.IGNORECASE,
)
_REAL = re.compile(r"真實尺度|real scale", re.IGNORECASE)
_DISPLAY = re.compile(r"展示尺度|display scale", re.IGNORECASE)
_PAUSE = re.compile(r"暫停|pause", re.IGNORECASE)
_RESUME = re.compile(r"繼續|播放|resume|play", re.IGNORECASE)


INSUFFICIENT_REPLY = "目前的知識庫沒有足夠資料回答這個問題，我不確定答案。"


def filter_sources_by_retrieved(
    sources: list[SourceRef],
    retrieved: list[KnowledgePassage],
) -> list[SourceRef]:
    """只保留 id 存在於本次實際檢索結果中的來源，並以檢索結果欄位為準（防止虛構引用）。"""
    by_id = {p.id: p for p in retrieved}
    filtered: list[SourceRef] = []
    seen: set[str] = set()
    for src in sources:
        if not src.id or src.id in seen or src.id not in by_id:
            continue
        passage = by_id[src.id]
        seen.add(src.id)
        filtered.append(
            SourceRef(
                title=passage.source_title,
                url=passage.source_url,
                id=passage.id,
                kind="knowledge-base",
                retrieved_at=passage.retrieved_at,
                license=passage.license,
                evidence=passage.evidence,
                version=passage.version,
            )
        )
    return filtered


def sources_from_passages(passages: list[KnowledgePassage]) -> list[SourceRef]:
    raw = [
        SourceRef(
            title=p.source_title,
            url=p.source_url,
            id=p.id,
            kind="knowledge-base",
            retrieved_at=p.retrieved_at,
            license=p.license,
        )
        for p in passages
    ]
    return filter_sources_by_retrieved(raw, passages)


class RuleBasedAgent:
    def __init__(
        self,
        provider: EphemerisProvider,
        kb: KnowledgeBase,
        *,
        evidence_gate: Callable[[str, list[KnowledgePassage]], list[KnowledgePassage]] | None = None,
    ) -> None:
        self._kb = kb
        self._gate = evidence_gate
        self._names: list[tuple[str, str, str]] = []  # (關鍵字, body id, 中文名)
        for b in provider.list_bodies():
            for alias in (b.name.zh_tw, b.name.en.lower(), b.id):
                self._names.append((alias, b.id, b.name.zh_tw))
        self._names.sort(key=lambda n: len(n[0]), reverse=True)

    def _retrieve(self, question: str) -> list[KnowledgePassage]:
        """單次檢索；有證據規則時只保留能支持答案的段落（空清單 = 資料不足）。"""
        if self._gate is None:
            return self._kb.search(question, k=2)
        supported = self._gate(question, self._kb.search(question, k=3))
        return supported[:1]

    def _find_body(self, text: str) -> tuple[str, str, str] | None:
        lower = text.lower()
        for alias, body_id, zh in self._names:
            if alias in lower:
                return body_id, zh, alias
        return None

    @staticmethod
    def _has_go_intent(clause: str, alias: str) -> bool:
        if _GO_PHRASE.search(clause):
            return True
        # 單字「去」必須緊接天體名稱，且前方不得是「過去／去年／失去／回去」等複合詞前綴
        return bool(re.search(rf"(?<![過去失回進出來上下])去(?:看(?:看)?)?\s*{re.escape(alias)}", clause, re.IGNORECASE))

    def _parse_clauses(self, text: str) -> tuple[list[Command], list[str], list[str]]:
        commands: list[Command] = []
        replies: list[str] = []
        remaining: list[str] = []
        clauses = _CLAUSE_SPLIT.findall(text) or [text]
        for clause in clauses:
            stripped = clause.strip()
            if not stripped:
                continue
            if _NEGATION.search(stripped):
                if _QUESTION.search(stripped):
                    remaining.append(stripped)
                continue
            if _QUESTION.search(stripped):
                remaining.append(stripped)
                continue
            clause_commands: list[Command] = []
            body = self._find_body(stripped)
            if body and self._has_go_intent(stripped, body[2]):
                clause_commands.append(FocusCommand(body_id=body[0]))
                replies.append(f"將前往{body[1]}。")
            if _REAL.search(stripped):
                clause_commands.append(SetScaleCommand(mode="real"))
                replies.append("將切換為真實尺度。")
            elif _DISPLAY.search(stripped):
                clause_commands.append(SetScaleCommand(mode="display"))
                replies.append("將切換為展示尺度。")
            if _PAUSE.search(stripped):
                clause_commands.append(SetPausedCommand(paused=True))
                replies.append("將暫停時間。")
            elif _RESUME.search(stripped):
                clause_commands.append(SetPausedCommand(paused=False))
                replies.append("將繼續播放時間。")
            if clause_commands:
                commands.extend(clause_commands)
            else:
                remaining.append(stripped)
        return commands, replies, remaining

    def parse_commands(self, text: str) -> tuple[list[Command], list[str]]:
        commands, replies, _ = self._parse_clauses(text)
        return commands, replies

    def chat(self, req: ChatRequest) -> ChatResponse:
        """規則式回答（無模型環境的最終備援）。v2：標示 answer_status、model、request_id；
        檢索不到時明確回報 insufficient-evidence 且不附任何來源。"""
        common = {"engine": ENGINE_ID, "model": RULES_MODEL, "request_id": req.request_id}
        commands, replies, remaining = self._parse_clauses(req.message)
        if commands:
            action_reply = "".join(replies)
            question_text = "".join(remaining).strip()
            if question_text:
                passages = self._retrieve(question_text)
                if passages:
                    return ChatResponse(
                        reply=f"{action_reply}\n{passages[0].text}",
                        kind="action",
                        commands=commands,
                        sources=sources_from_passages(passages),
                        answer_status="answered",
                        **common,
                    )
                if _QUESTION.search(question_text):
                    return ChatResponse(
                        reply=f"{action_reply}\n{INSUFFICIENT_REPLY}",
                        kind="action",
                        commands=commands,
                        sources=[],
                        answer_status="answered",
                        **common,
                    )
            return ChatResponse(reply=action_reply, kind="action", commands=commands, sources=[], answer_status="answered", **common)

        passages = self._retrieve(req.message)
        if not passages:
            return ChatResponse(
                reply=INSUFFICIENT_REPLY,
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
            sources=sources_from_passages(passages),
            answer_status="answered",
            **common,
        )
