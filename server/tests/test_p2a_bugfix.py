"""Phase 2A 後端既有缺陷回歸測試（Issue #20 A1～A6）。

本測試檔只驗證後端規則式 Agent、LLM 設定與檢索來源追蹤，不需要 API Key、網路或外部模型。
"""

import pytest
from pydantic import SecretStr, ValidationError

from app.ai.llm import plan_providers
from app.config import Settings


# ---- A4：只有空白的 API Key 不得視為有效設定 ------------------------------------


@pytest.mark.parametrize("raw_key", ["", "   ", "\t\n  "])
def test_a4_whitespace_api_key_is_treated_as_missing(raw_key: str) -> None:
    settings = Settings(_env_file=None, ai_cloud_enabled=True, gemini_api_key=raw_key)
    assert settings.gemini_api_key is None
    gemini_plan = plan_providers(settings)[0]
    assert gemini_plan.provider == "gemini"
    assert gemini_plan.enabled is False
    assert gemini_plan.reason == "missing-api-key"


def test_a4_plan_providers_rejects_whitespace_secret_even_via_model_construct() -> None:
    """即使呼叫端繞過 Settings 驗證，plan_providers 仍不得將空白金鑰視為有效。"""
    settings = Settings.model_construct(
        llm_providers="gemini,ollama",
        ai_cloud_enabled=True,
        gemini_api_key=SecretStr("   \t "),
        gemini_model="gemini-3.1-flash-lite",
        ollama_base_url="   ",
        ollama_model="qwen3:4b",
    )
    plans = plan_providers(settings)
    assert (plans[0].provider, plans[0].enabled, plans[0].reason) == ("gemini", False, "missing-api-key")
    assert (plans[1].provider, plans[1].enabled, plans[1].reason) == ("ollama", False, "no-base-url")


# ---- A5：逾時、輸出 Token 上限、provider 重複與非法設定驗證 -----------------------


@pytest.mark.parametrize("bad_timeout", [-1.0, 0.0, 301.0, float("inf"), float("nan")])
def test_a5_invalid_timeout_is_rejected(bad_timeout: float) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llm_timeout_s=bad_timeout)


@pytest.mark.parametrize("bad_tokens", [-10, 0, 65537])
def test_a5_invalid_max_output_tokens_is_rejected(bad_tokens: int) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llm_max_output_tokens=bad_tokens)


@pytest.mark.parametrize(
    "bad_providers",
    [
        "gemini,gemini",
        "ollama, gemini, ollama",
        "openai",
        "",
        "   ",
        "gemini,",
        ",ollama",
    ],
)
def test_a5_duplicate_or_invalid_providers_are_rejected(bad_providers: str) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, llm_providers=bad_providers)


def test_a5_plan_providers_rejects_duplicate_even_via_model_construct() -> None:
    settings = Settings.model_construct(
        llm_providers="gemini,gemini",
        ai_cloud_enabled=False,
        gemini_api_key=None,
        gemini_model="gemini-3.1-flash-lite",
        ollama_base_url=None,
        ollama_model="qwen3:4b",
    )
    with pytest.raises(ValueError, match="duplicate"):
        plan_providers(settings)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"gemini_model": "   "},
        {"ollama_model": ""},
        {"ollama_base_url": "ftp://127.0.0.1:11434"},
        {"ollama_base_url": "not-a-url"},
    ],
)
def test_a5_blank_model_or_invalid_ollama_url_is_rejected(kwargs: dict) -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **kwargs)


def test_a5_valid_boundary_settings_are_accepted() -> None:
    settings = Settings(
        _env_file=None,
        llm_providers="ollama, gemini",
        llm_timeout_s=0.5,
        llm_max_output_tokens=1,
        ollama_base_url="  http://127.0.0.1:11434  ",
    )
    assert settings.llm_providers == "ollama,gemini"
    assert settings.ollama_base_url == "http://127.0.0.1:11434"
    plans = plan_providers(settings)
    assert [(p.provider, p.enabled) for p in plans] == [("ollama", True), ("gemini", False)]


# ---- A1：中文意圖辨識與否定句／疑問句防誤判 ------------------------------------


@pytest.mark.parametrize(
    "message",
    [
        "火星過去有水嗎？",
        "火星過去有水嗎",
        "地球過去的氣候如何？",
        "月球去年有什麼發現？",
        "人類去過月球嗎？",
        "飛到火星要多久？",
        "去火星需要幾天？",
        "不要去火星",
        "別帶我去火星",
        "先不要飛到月球",
        "不要暫停",
        "別切到真實尺度",
        "don't go to mars",
        "do not pause",
    ],
)
def test_a1_science_questions_and_negations_do_not_trigger_commands(message: str) -> None:
    from app.ai.router import get_agent
    from app.schemas import ChatRequest

    res = get_agent().chat(ChatRequest(message=message))
    assert res.commands == []
    assert res.kind != "action"


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ("帶我去火星", [{"type": "focus", "bodyId": "mars"}]),
        ("去火星", [{"type": "focus", "bodyId": "mars"}]),
        ("請前往月球", [{"type": "focus", "bodyId": "moon"}]),
        ("飛到地球", [{"type": "focus", "bodyId": "earth"}]),
        ("go to mars", [{"type": "focus", "bodyId": "mars"}]),
        ("切換成真實尺度", [{"type": "setScale", "mode": "real"}]),
        ("用展示尺度", [{"type": "setScale", "mode": "display"}]),
        ("暫停", [{"type": "setPaused", "paused": True}]),
        ("繼續播放", [{"type": "setPaused", "paused": False}]),
        ("不要去火星，先暫停", [{"type": "setPaused", "paused": True}]),
    ],
)
def test_a1_valid_rule_based_commands_remain_working(message: str, expected: list[dict]) -> None:
    from app.ai.router import get_agent
    from app.schemas import ChatRequest

    res = get_agent().chat(ChatRequest(message=message))
    assert res.kind == "action"
    assert [c.model_dump(by_alias=True) for c in res.commands] == expected


# ---- A3：同時要求場景操作與科學問答時，不得靜默忽略問題 ---------------------------


def test_a3_command_with_science_question_answers_both() -> None:
    from app.ai.router import get_agent
    from app.schemas import ChatRequest

    res = get_agent().chat(ChatRequest(message="暫停一下，月球多大？"))
    assert res.kind == "action"
    assert res.answer_status == "answered"
    assert [c.model_dump(by_alias=True) for c in res.commands] == [{"type": "setPaused", "paused": True}]
    assert "暫停" in res.reply
    assert "1737" in res.reply
    assert any(s.id == "moon-basic" for s in res.sources)


def test_a3_command_with_unknown_question_does_not_silently_drop_question() -> None:
    from app.ai.router import get_agent
    from app.schemas import ChatRequest

    res = get_agent().chat(ChatRequest(message="暫停一下，xyzzy plugh？"))
    assert res.kind == "action"
    assert [c.model_dump(by_alias=True) for c in res.commands] == [{"type": "setPaused", "paused": True}]
    assert "暫停" in res.reply
    assert "不確定" in res.reply
    assert res.sources == []


def test_a3_negated_command_clause_does_not_leak_into_qa_search() -> None:
    from app.ai.router import get_agent
    from app.schemas import ChatRequest

    res = get_agent().chat(ChatRequest(message="不要去火星，先暫停"))
    assert res.kind == "action"
    assert [c.model_dump(by_alias=True) for c in res.commands] == [{"type": "setPaused", "paused": True}]
    assert res.sources == []
    assert "火星" not in res.reply


# ---- A2：科學問題引用不相關天體的回歸案例（待正式 RAG 接線後驗收） ---------------


def test_a2_unrelated_body_question_never_triggers_commands() -> None:
    """即便尚未接線正式 RAG，此題也不得誤觸飛行指令。"""
    from app.ai.router import get_agent
    from app.schemas import ChatRequest

    res = get_agent().chat(ChatRequest(message="去年的木星大紅斑有變小嗎"))
    assert res.commands == []
    assert res.kind != "action"


@pytest.mark.xfail(
    strict=True,
    reason="A2 待整合：目前仍使用 MockKnowledgeBase 單字重疊計分，需等 C2 正式 RAG 與證據不足判定接線後移除 xfail 驗收",
)
def test_a2_unrelated_body_question_should_be_insufficient_evidence() -> None:
    from app.ai.router import get_agent
    from app.schemas import ChatRequest

    res = get_agent().chat(ChatRequest(message="去年的木星大紅斑有變小嗎"))
    assert res.answer_status == "insufficient-evidence"
    assert res.sources == []
    assert res.commands == []


# ---- A6：以 Spy KnowledgeBase 驗證實際檢索來源與伺服器端過濾 ---------------------


class _SpyKnowledgeBase:
    id = "spy-kb"

    def __init__(self, inner) -> None:
        self._inner = inner
        self.calls: list[tuple[str, int, list]] = []

    def search(self, query: str, k: int = 3):
        result = self._inner.search(query, k=k)
        self.calls.append((query, k, list(result)))
        return result


@pytest.mark.parametrize("question", ["火星有多大？", "月球距離地球多遠", "暫停一下，月球多大？"])
def test_a6_cited_sources_match_actual_spy_retrieval(question: str) -> None:
    from app.ai.agent import RuleBasedAgent
    from app.astro.provider import get_provider
    from app.rag.knowledge import get_knowledge_base
    from app.schemas import ChatRequest

    spy_kb = _SpyKnowledgeBase(get_knowledge_base())
    agent = RuleBasedAgent(get_provider(), spy_kb)
    res = agent.chat(ChatRequest(message=question))

    assert len(spy_kb.calls) == 1
    actual_passages = {p.id: p for p in spy_kb.calls[0][2]}
    assert res.sources
    for src in res.sources:
        assert src.id in actual_passages
        assert src.url == actual_passages[src.id].source_url
        assert src.title == actual_passages[src.id].source_title
        assert src.kind == "knowledge-base"


def test_a6_spy_detects_custom_retrieval_results() -> None:
    """驗證 Agent 確實使用注入的檢索結果，而非另外查詢全域知識庫。"""
    from app.ai.agent import RuleBasedAgent
    from app.astro.provider import get_provider
    from app.schemas import ChatRequest, KnowledgePassage

    custom_passage = KnowledgePassage(
        id="custom.mars.water",
        body_id="mars",
        title="火星古河道",
        text="火星表面保留古代液態水沖刷的河道地貌。",
        source_title="NASA Mars Exploration",
        source_url="https://science.nasa.gov/mars/",
        score=0.95,
        retrieved_at="2026-12-06T00:00:00Z",
        license="Public domain (NASA)",
    )

    class _FixedKb:
        id = "fixed-kb"

        def search(self, query: str, k: int = 3):
            return [custom_passage]

    spy_kb = _SpyKnowledgeBase(_FixedKb())
    agent = RuleBasedAgent(get_provider(), spy_kb)
    res = agent.chat(ChatRequest(message="火星過去有水嗎？"))

    assert len(spy_kb.calls) == 1
    assert res.kind == "science"
    assert res.commands == []
    assert [s.id for s in res.sources] == ["custom.mars.water"]
    assert res.sources[0].url == "https://science.nasa.gov/mars/"


def test_a6_filter_sources_by_retrieved_strips_fabricated_and_normalizes_urls() -> None:
    from app.ai.agent import filter_sources_by_retrieved
    from app.schemas import KnowledgePassage, SourceRef

    retrieved = [
        KnowledgePassage(
            id="mars-basic",
            body_id="mars",
            title="火星基本資料",
            text="火星平均半徑約 3390 公里。",
            source_title="NASA Mars Fact Sheet",
            source_url="https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html",
            score=0.9,
        )
    ]
    raw_sources = [
        SourceRef(id="fabricated-id", title="Fake", url="https://example.com/fake", kind="knowledge-base"),
        SourceRef(id=None, title="Missing ID", url="https://example.com/noid", kind="knowledge-base"),
        SourceRef(id="mars-basic", title="Tampered", url="https://evil.example/mars", kind="knowledge-base"),
        SourceRef(id="mars-basic", title="Duplicate", url="https://evil.example/dup", kind="knowledge-base"),
    ]
    filtered = filter_sources_by_retrieved(raw_sources, retrieved)
    assert len(filtered) == 1
    assert filtered[0].id == "mars-basic"
    assert filtered[0].title == "NASA Mars Fact Sheet"
    assert filtered[0].url == "https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html"
