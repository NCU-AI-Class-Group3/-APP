"""PR #28 驗收缺陷回歸：一律使用正式知識庫（BM25），模型以 MockTransport 模擬。題目皆為自訂，未取自評估集。"""

import json
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest

from app.ai.llm import LlmError, LlmResult
from app.ai.service import numbers_are_grounded
from app.schemas import ChatRequest
from tests.test_ai_service import CLOUD, Models, ask, good, service

REFUSE = [
    "XYZQ 多大？",
    "What is the radius of Planet XYZQ?",
    "冥王星有多大？",
    "比鄰星距離多遠？",
    "黑洞的質量是多少",
    "木星大紅斑有多大？",
    "木星的大紅斑多大",
    "詢問木星大紅斑",
    "去年的木星大紅斑有變小嗎",
    "太陽核心溫度多少",
    "月球幾歲",
    "土星環有多寬",
    "火星上有生命嗎",
    "多大？",
]
ANSWER = {
    "火星有多大？": "cat-mars-physical",
    "太陽的半徑": "cat-sun-physical",
    "地球公轉週期": "cat-earth-rotation",
    "月球距離地球多遠": "concept-earth-moon-barycenter",
    "火星的衛星有幾顆": "nssdc-mars-moons",
    "木星有幾顆衛星": "nssdc-jupiter-moons",
    "火星的大氣壓力": "nssdc-mars-environment",
}


@pytest.mark.parametrize("question", REFUSE)
def test_unknown_or_unsupported_questions_are_refused_without_calling_models(question):
    models = Models(gemini=good, ollama=good)
    res = ask(service(models, **CLOUD), question)
    assert (res.answer_status, res.sources, res.commands) == ("insufficient-evidence", [], [])
    assert models.calls == []


@pytest.mark.parametrize(("question", "prefix"), ANSWER.items())
def test_supported_questions_cite_the_relevant_record(question, prefix):
    res = ask(service(), question)
    assert res.answer_status == "answered", question
    assert res.sources[0].id.startswith(prefix)


def test_only_supporting_passages_reach_the_model():
    seen: list[list[str]] = []
    ask(service(Models(gemini=lambda ids: (seen.append(ids), good(ids))[1]), **CLOUD))
    assert seen[0] and all(i.startswith("cat-mars") for i in seen[0])


def test_multi_body_rules_answer_all_requested_bodies_or_mark_incomplete():
    res = ask(service(), "火星和月球的半徑是多少？")
    if res.answer_status == "answered":
        assert "火星" in res.reply and "月球" in res.reply
        assert res.sources
    else:
        assert res.answer_status == "insufficient-evidence"
        assert "分開詢問" in res.reply
        assert res.sources == []


def test_multi_body_llm_answer_must_name_every_requested_body():
    svc = service()
    passage = next(p for p in svc._kb.search("火星半徑", k=5) if p.body_id == "mars")
    result = LlmResult(
        text=json.dumps({
            "sufficient": True,
            "answer": "火星的半徑資料可查。",
            "citations": [passage.id],
        }, ensure_ascii=False),
        provider="gemini",
        model="gemini-test",
    )
    with pytest.raises(LlmError, match="requested body"):
        svc._validate_answer(result, {passage.id: passage}, "火星和月球的半徑是多少？")


@pytest.mark.parametrize("answer", ["火星平均半徑約 6,000 公里。", "火星有 7 顆衛星。"])
def test_valid_citation_with_unsupported_numbers_is_rejected(answer):
    bad = lambda ids: {"sufficient": True, "answer": answer, "citations": ids[:1]}  # noqa: E731
    res = ask(service(Models(gemini=bad, ollama=bad), **CLOUD))
    assert (res.model.provider, res.model.fallback_reason) == ("rules", "invalid-response")
    assert "3,389.5" in res.reply


def test_number_grounding_allows_rounding_and_formats():
    evidence = "平均半徑約 3,389.5 公里，質量約 6.4169 × 10^23 公斤"
    assert numbers_are_grounded("約 3390 公里", evidence)
    assert numbers_are_grounded("質量 6.42×10²³ 公斤", evidence)
    assert not numbers_are_grounded("約 3500 公里", evidence)


# ---- 指令 --------------------------------------------------------------------


@pytest.mark.parametrize("message", ["display scale", "切換 display scale", "switch to display scale"])
def test_display_scale_does_not_trigger_playback(message):
    res = ask(service(), message)
    assert [c.model_dump(by_alias=True) for c in res.commands] == [{"type": "setScale", "mode": "display"}]


@pytest.mark.parametrize(("message", "paused"), [("pause", True), ("請pause", True), ("play", False), ("resume", False)])
def test_whole_word_playback_commands_still_work(message, paused):
    res = ask(service(), message)
    assert [c.model_dump(by_alias=True) for c in res.commands] == [{"type": "setPaused", "paused": paused}]


@pytest.mark.parametrize("message", ["暫停，XYZQ 多大？", "暫停一下，木星大紅斑多大？"])
def test_mixed_request_keeps_action_and_reports_unanswered_question(message):
    res = ask(service(), message)
    assert (res.kind, res.answer_status, res.sources) == ("action", "answered", [])
    assert [c.type for c in res.commands] == ["setPaused"]
    assert "操作：" in res.reply and "科學問題（未回答）" in res.reply


def test_rules_know_all_catalog_bodies():
    res = ask(service(), "帶我去木星")
    assert [c.model_dump(by_alias=True)["bodyId"] for c in res.commands] == ["jupiter"]


def test_mixed_request_answers_with_same_sentence_pronoun():
    res = ask(service(), "帶我去火星，它有多大？")
    assert [c.type for c in res.commands] == ["focus"]
    assert res.sources[0].id.startswith("cat-mars")


def test_mixed_multi_body_question_is_complete_or_explicitly_incomplete():
    res = ask(service(), "暫停，火星和月球的半徑是多少？")
    assert res.kind == "action"
    assert [c.type for c in res.commands] == ["setPaused"]
    if "未完整回答" in res.reply:
        assert "分開詢問" in res.reply
        assert res.sources == []
    else:
        assert "火星" in res.reply and "月球" in res.reply


@pytest.mark.parametrize("previous", ["帶我去火星", "暫停。火星有多大？", "帶我去火星，切換 real scale"])
@pytest.mark.parametrize("message", ["它的質量呢", "它多大？"])
def test_history_commands_are_never_replayed(previous, message):
    history = [{"role": "user", "content": previous}, {"role": "assistant", "content": "好"}]
    for svc in (service(), service(Models(gemini=good), **CLOUD)):
        res = ask(svc, message, history=history)
        assert res.commands == [] and res.suggested_commands == [] and res.kind != "action"


# ---- allowCloud 與並行 --------------------------------------------------------


def test_allow_cloud_is_per_request_not_sticky():
    models = Models(gemini=good, ollama=good)
    svc = service(models, **CLOUD)
    providers = [ask(svc, allowCloud=flag).model.provider for flag in (False, True, False, None)]
    assert providers == ["ollama", "gemini", "ollama", "gemini"]


def test_concurrent_requests_stay_isolated():
    cloud_saw: list[str] = []

    def gemini(request_ids):
        return good(request_ids)

    models = Models(gemini=gemini, ollama=good)

    def handler(request: httpx.Request) -> httpx.Response:
        if "googleapis" in request.url.host:
            cloud_saw.append(json.loads(request.content)["contents"][-1]["parts"][0]["text"])
        return models(request)

    svc = service(handler, **CLOUD)

    def run(i: int):
        allow = i % 2 == 0
        marker = "雲端" if allow else "本機"
        req = ChatRequest(message=f"請問火星有多大？{'請' * (i % 3)}", requestId=f"{marker}-{i}", allowCloud=allow,
                          history=[{"role": "user", "content": marker}, {"role": "assistant", "content": "好"}])
        return allow, req, svc.chat(req)

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(run, range(40)))
    for allow, req, res in results:
        assert res.request_id == req.request_id
        assert res.model.provider == ("gemini" if allow else "ollama")
    assert len(cloud_saw) == 20
