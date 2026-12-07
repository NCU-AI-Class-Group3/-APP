"""evidence.py 調校回歸與安全拒答專屬測試（A3-refined：TOP_N=5 + 概念卡天體匹配 + 有限雙語詞彙）。"""

from __future__ import annotations

import json

import pytest

from app.ai.agent import RuleBasedAgent
from app.ai.evidence import TOP_N, body_aliases, supporting_passages
from app.ai.fallback import build_fallback_chain
from app.ai.llm import plan_providers
from app.ai.service import ChatService
from app.astro.provider import get_provider
from app.config import Settings
from app.rag.factory import build_knowledge_base
from app.rag.models import REPO_ROOT
from app.schemas import ChatRequest, KnowledgePassage

ALIASES = body_aliases()
BM25_SETTINGS = Settings(_env_file=None, rag_mode="bm25")
BM25_KB = build_knowledge_base(BM25_SETTINGS)


def _bm25_service() -> ChatService:
    gate = lambda q, ps: supporting_passages(q, ps, ALIASES)  # noqa: E731
    return ChatService(
        RuleBasedAgent(get_provider(), BM25_KB, evidence_gate=gate),
        BM25_KB,
        build_fallback_chain(BM25_SETTINGS),
        plan_providers(BM25_SETTINGS),
        BM25_SETTINGS,
        ALIASES,
    )


def _passage(
    *,
    pid: str,
    body_id: str | None,
    title: str,
    text: str,
    language: str = "zh-TW",
) -> KnowledgePassage:
    return KnowledgePassage(
        id=pid,
        body_id=body_id,
        title=title,
        text=text,
        source_title="test",
        source_url="https://example.com/test",
        score=0.5,
        language=language,  # type: ignore[arg-type]
    )


def test_top_n_aligns_with_retrieval_k_and_rescues_rank_4_5() -> None:
    assert TOP_N == 5
    filler = [
        _passage(pid=f"d{i}", body_id="mars", title="火星物理", text="火星半徑約 3389.5 公里。")
        for i in range(3)
    ]
    target = _passage(
        pid="nssdc-jupiter-moons-en",
        body_id="jupiter",
        title="Jupiter moons",
        text="Jupiter has 95 known moons.",
        language="en",
    )
    res = supporting_passages("木星有幾顆衛星？", [*filler, target], ALIASES)
    assert [p.id for p in res] == ["nssdc-jupiter-moons-en"]


def test_concept_card_matches_mentioned_body_without_admitting_unrelated_concept() -> None:
    venus_concept = _passage(
        pid="concept-retrograde-rotation",
        body_id=None,
        title="逆向自轉與自轉軸傾角",
        text="金星自轉方向為逆向自轉，與大多數行星相反；天王星傾角約 97.77 度。",
    )
    unrelated_concept = _passage(
        pid="concept-au",
        body_id=None,
        title="天文單位定義",
        text="天文單位約為地球到太陽平均距離，自轉與金星不在此討論。",
    )
    res = supporting_passages("金星的自轉方向和一般行星有什麼不同？", [venus_concept], ALIASES)
    assert [p.id for p in res] == ["concept-retrograde-rotation"]

    # 概念卡未涵蓋實質詞「火山」仍必須拒答
    assert supporting_passages("金星上有多少座火山？", [venus_concept, unrelated_concept], ALIASES) == []


def test_bilingual_residual_handles_global_magnetic_field() -> None:
    en_env = _passage(
        pid="nssdc-venus-environment-en",
        body_id="venus",
        title="Venus environment",
        text="Venus has no global magnetic field.",
        language="en",
    )
    res = supporting_passages("金星有全球磁場嗎？", [en_env], ALIASES)
    assert [p.id for p in res] == ["nssdc-venus-environment-en"]


@pytest.mark.parametrize(
    "question",
    [
        # 未知天體
        "冥王星的半徑是多少？",
        "What is Pluto's orbital period?",
        "泰坦星的大氣壓力是多少？",
        "What is Titan's surface pressure?",
        "穀神星的質量多重？",
        "比鄰星距離太陽多遠？",
        "木衛二有沒有磁場？",
        # 已知天體但無關證據／庫外屬性
        "火星上有多少座火山？",
        "太陽核心溫度是多少？",
        "月球幾歲了？",
        "地球臭氧層有多厚？",
        "木星大紅斑目前直徑多大？",
        "金星大氣裡有沒有生命？",
    ],
)
def test_unknown_body_and_irrelevant_evidence_remain_100_percent_refused(question: str) -> None:
    svc = _bm25_service()
    res = svc.chat(ChatRequest(message=question))
    assert res.answer_status == "insufficient-evidence"
    assert res.sources == []
    assert res.commands == []


def test_dev_unanswerable_8_of_8_refused_and_zero_wrong_citation_on_bm25() -> None:
    """僅讀取 shared/eval/qa.jsonl 的 dev 切分（絕不讀取封存 test 集）。"""
    qa_path = REPO_ROOT / "shared" / "eval" / "qa.jsonl"
    dev_rows = [
        json.loads(line)
        for line in qa_path.read_text(encoding="utf-8").splitlines()
        if line.strip() and json.loads(line)["split"] == "dev"
    ]
    assert len(dev_rows) == 36

    svc = _bm25_service()
    unans_refused = 0
    ans_answered = 0
    ans_correct = 0

    for row in dev_rows:
        res = svc.chat(ChatRequest(message=row["question"]))
        cited = {s.id for s in res.sources if s.id}
        if not row["answerable"]:
            assert res.answer_status == "insufficient-evidence", f"dev unans 誤答：{row['id']}"
            assert res.sources == []
            unans_refused += 1
        elif res.answer_status == "answered":
            ans_answered += 1
            assert cited & set(row["acceptableSourceIds"]), f"無關引用：{row['id']} -> {cited}"
            ans_correct += 1

    assert unans_refused == 8
    assert ans_answered == ans_correct >= 16
