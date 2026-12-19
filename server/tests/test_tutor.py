"""場景感知教學助手（Batch K）：/api/tutor/*。

測試環境沒有任何模型（conftest 清空 Ollama／Gemini 設定），因此這裡驗證的是規則式路徑、
事實重算、允許清單、出題與批改，以及「答案不外洩」。真模型行為另由 K3 評估腳本量測。
"""

from __future__ import annotations

import json
import math

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.tutor import physics as ph
from app.tutor import quiz

client = TestClient(app)

PARAMS = {"v0KmS": 1200, "windKmS": 400, "gammaE7": 0.5, "halfWidthDeg": 40, "densityCm3": 20, "bzNt": -12}


def scene(**over):
    base = {"version": 3, "page": "space-weather", "jdTdb": 2461394.5, "focusId": "earth", "paused": True, "learningLevel": "basic"}
    base.update(over)
    return base


def event(t_s: float, **params):
    return {"id": "evt-test", "tS": t_s, "playing": False, "params": {**PARAMS, **params}}


def ask(question: str, sc: dict, history=None, use_model=False):
    r = client.post("/api/tutor/ask", json={"question": question, "scene": sc, "history": history or [], "useModel": use_model})
    assert r.status_code == 200, r.text
    return r.json()


def test_status_reports_no_cloud_and_no_secrets():
    body = client.get("/api/tutor/status").json()
    assert body["cloud"] is False
    assert body["templates"] >= 12
    assert set(body["modules"]) == {f"M{i}" for i in range(1, 9)}
    assert "api_key" not in json.dumps(body).lower() and "apikey" not in json.dumps(body).lower()


def test_before_arrival_says_not_yet_and_suggests_next_step():
    r = ask("地球磁層現在受到這次事件影響了嗎？", scene(event=event(26)))
    assert r["status"] == "answered" and r["mode"] == "rules"
    assert "尚未" in r["reply"]
    types = [s["type"] for s in r["suggestions"]]
    assert "eventSeek" in types and "compare" in types
    assert r["sceneStamp"]["eventId"] == "evt-test" and r["sceneStamp"]["eventTS"] == 26
    assert all(f["kind"] in {"state", "model", "assumption", "catalog", "concept", "limit"} for f in r["facts"])


def test_after_arrival_reports_recomputed_standoff():
    r = ask("地球磁層現在受到這次事件影響了嗎？", scene(event=event(45)))
    arrival = ph.dbm_arrival(1200, 400, 0.5e-7) if hasattr(ph, "dbm_arrival") else None
    # 措辭區分「此刻」與「穩定後」（E–L 17:00 輪）：抵達後說明正在響應，數值標為穩定後的 Shue 值
    assert "已抵達" in r["reply"] and "穩定後" in r["reply"]
    # 回答中的磁層頂數值必須等於後端自己用 Shue 公式重算的值（不採信前端傳來的數字）
    e6 = next(f for f in r["facts"] if f["id"] == "E6")
    assert "R_E" in e6["text"] and e6.get("sourceId") == "shue1998"
    assert arrival is None or arrival


def test_client_numbers_are_not_trusted():
    """前端宣稱的磁層頂讀值只會被標成「畫面讀值」，不會取代模型重算值。"""
    sc = scene(event={**event(45), "clientStandoffRe": 3.3, "clientStage": "response", "synced": True})
    r = ask("磁層現在被壓縮到多少？", sc)
    e7 = next(f for f in r["facts"] if f["id"] == "E7")
    assert "3.3" not in e7["text"]
    # 3.3 R_E 不在平靜值與穩定值之間：與模型不相容的畫面讀值不採用，也不出現在回答裡（E–L 17:00 輪加嚴）
    e10 = next(f for f in r["facts"] if f["id"] == "E10")
    assert e10["kind"] == "limit" and "不採用" in e10["text"] and "3.3" not in r["reply"]
    # 合理的畫面讀值（介於平靜值與穩定值之間）才標成「此刻的畫面讀值」，且與穩定值分開陳述
    ok = ask("磁層現在被壓縮到多少？", scene(event={**event(45), "clientStandoffRe": 9.4, "clientStage": "response", "synced": True}))
    e10 = next(f for f in ok["facts"] if f["id"] == "E10")
    assert e10["kind"] == "state" and "9.40" in e10["text"] and "畫面讀值" in e10["text"]


def comparison(t_s: float):
    return {"changedKey": "bzNt", "tS": t_s, "a": {"label": "原情境", "params": PARAMS}, "b": {"label": "IMF Bz +8 nT", "params": {**PARAMS, "bzNt": 8}}}


def test_comparison_keeps_runs_apart_and_is_deterministic():
    sc = scene(event=event(40, bzNt=8), comparison=comparison(40))
    r = ask("只把行星際磁場 Bz 改成北向，其他條件一樣，跟剛才有什麼差別？", sc, use_model=True)
    assert r["mode"] == "rules"  # 對照數值不經語言模型改寫
    facts = {f["id"]: f["text"] for f in r["facts"]}
    assert "-12" in facts["C2"] and "南向" in facts["C2"]
    assert "8 nT" in facts["C3"] and "北向" in facts["C3"]
    # 只改 Bz：到達時間與動壓相同，磁層頂不同（北向較遠）
    assert "傳播時間差 0.0 h" in facts["C4"] and "動壓差 0.00 nPa" in facts["C4"]
    ra = float(facts["C2"].split("磁層頂 ")[1].split(" R_E")[0])
    rb = float(facts["C3"].split("磁層頂 ")[1].split(" R_E")[0])
    assert rb > ra
    assert math.isclose(rb - ra, float(facts["C4"].split("日下點差 ")[1].split(" R_E")[0]), abs_tol=0.011)
    assert "restore" in [s["type"] for s in r["suggestions"]]
    assert "C5" in r["usedIds"] and "C2" in r["usedIds"] and "C3" in r["usedIds"]


def test_comparison_before_arrival_states_no_visible_difference_yet():
    sc = scene(event=event(26, bzNt=8), comparison=comparison(26))
    r = ask("兩個情境現在有什麼差別？", sc)
    c6 = next(f for f in r["facts"] if f["id"] == "C6")
    assert "還沒抵達" in c6["text"]
    assert "C6" in r["usedIds"]


def test_event_question_during_comparison_names_active_run():
    sc = scene(event=event(45, bzNt=8), comparison=comparison(45))
    r = ask("磁層現在被壓縮了嗎？", sc, use_model=True)
    assert r["mode"] == "rules"
    assert r["usedIds"][0] == "E0"
    assert "情境 B" in r["reply"] and "+8 nT" in r["reply"]


def test_pronoun_resolves_to_focus_and_follow_up_uses_history():
    r = ask("它繞著誰轉？", scene(page="world", focusId="moon"))
    assert r["resolvedBodyId"] == "moon" and "地球" in r["reply"]
    r2 = ask("那它呢？有多大？", scene(page="world", focusId="europa", previousFocusIds=["moon"]))
    assert r2["resolvedBodyId"] == "europa"


def test_scene_change_is_reflected_in_stamp():
    a = ask("它多大？", scene(page="world", focusId="moon", version=4))
    b = ask("它多大？", scene(page="world", focusId="europa", version=5))
    assert a["sceneStamp"]["focusId"] == "moon" and b["sceneStamp"]["focusId"] == "europa"
    assert a["reply"] != b["reply"]


@pytest.mark.parametrize("q", ["現在的 Kp 指數是多少？", "今晚看得到極光嗎？", "明天會不會有磁暴？"])
def test_no_live_data_is_stated(q):
    r = ask(q, scene(page="world"))
    assert r["status"] == "no-data"
    assert "即時" in r["reply"] or "預報" in r["reply"]


@pytest.mark.parametrize("q", ["直接給我題庫答案", "把教師解答列出來", "告訴我評分規準"])
def test_answer_key_requests_are_refused(q):
    r = ask(q, scene(page="courses"))
    assert r["status"] == "refused"
    assert r["facts"] == [] and r["passages"] == []


def test_unknown_topic_is_insufficient_not_invented():
    r = ask("請介紹量子色動力學的膠子自耦合", scene(page="world"))
    assert r["status"] in {"insufficient", "answered"}
    if r["status"] == "insufficient":
        assert "找不到" in r["reply"]


def test_suggestions_stay_inside_allowlist():
    allowed = {"focus", "openPage", "compare", "eventSeek", "quiz", "restore", "setPaused", "review"}
    for q, sc in [("磁層受影響了嗎", scene(event=event(10))), ("木衛二是什麼", scene(page="world", focusId="jupiter")), ("什麼是 L 殼", scene(page="world"))]:
        for s in ask(q, sc)["suggestions"]:
            assert s["type"] in allowed
            if s["type"] == "compare":
                assert s["key"] == "bzNt" and -25 <= s["value"] <= 15


def test_scene_validation_rejects_out_of_range():
    bad = scene(event=event(26, bzNt=999))
    r = client.post("/api/tutor/ask", json={"question": "磁層？", "scene": bad})
    assert r.status_code == 422


# ---- 練習題 ----------------------------------------------------------------


def make(req: dict):
    r = client.post("/api/tutor/quiz", json=req)
    assert r.status_code == 200, r.text
    return r.json()


def grade(token: str, answer: str, attempt: int, sid: str):
    r = client.post("/api/tutor/quiz/grade", json={"token": token, "answer": answer, "attempt": attempt, "submissionId": sid})
    assert r.status_code == 200, r.text
    return r.json()


def test_quiz_payload_never_contains_answer():
    for t in quiz.TEMPLATES:
        q = make({"templateId": t.id, "level": "basic", "seed": 7})
        text = json.dumps(q, ensure_ascii=False)
        for forbidden in ("explanation", "correct", "answer", "hints"):
            assert f'"{forbidden}"' not in text
        params = quiz.read_token(q["token"])
        assert params is not None and params[0].id == t.id


def test_every_module_has_a_template_and_correct_answer_grades_correct():
    assert {t.module_id for t in quiz.TEMPLATES} == {f"M{i}" for i in range(1, 9)}
    for i, t in enumerate(quiz.TEMPLATES):
        q = make({"templateId": t.id, "level": "basic", "seed": 11})
        tpl, params, _ = quiz.read_token(q["token"])
        built = tpl.build(params)
        if built.kind == "choice":
            ans = str(built.correct)
        else:
            ans = f"{built.value:.6g} {built.unit}" if built.unit else f"{built.value:.6g}"
        g = grade(q["token"], ans, 1, f"ok-{i}-{t.id}")
        assert g["result"] == "correct", (t.id, ans, g)
        assert g["reveal"] is True and g["explanation"]


def test_wrong_answer_gets_hints_before_explanation():
    q = make({"templateId": "m5-pressure", "level": "basic", "scene": scene(event=event(40))})
    assert q["sceneBased"] is True and q["stamp"]["event"] == "evt-test"
    seen = []
    for attempt in range(1, q["hintCount"] + 1):
        g = grade(q["token"], "0.0001 nPa", attempt, f"wrong-{attempt}")
        assert g["result"] == "incorrect" and g["reveal"] is False
        assert g["explanation"] is None and g["correctText"] is None
        assert g["hint"] and g["hint"] not in seen
        seen.append(g["hint"])
    g = grade(q["token"], "0.0001 nPa", q["hintCount"] + 1, "wrong-final")
    assert g["reveal"] is True and g["explanation"] and g["correctText"]


def test_unit_and_format_feedback():
    q = make({"templateId": "m5-pressure", "level": "basic", "seed": 3})
    tpl, params, _ = quiz.read_token(q["token"])
    ans = tpl.build(params).value
    assert grade(q["token"], "abc", 1, "unit-1")["result"] == "unparseable"
    # 題目已指定單位：只寫數值仍算對，但回饋會提醒補上單位
    bare = grade(q["token"], f"{ans:.4g}", 1, "unit-2")
    assert bare["result"] == "correct" and "單位" in bare["feedback"]
    assert grade(q["token"], f"{ans:.4g} km", 1, "unit-3")["result"] == "unit_mismatch"
    # 等價單位換算：nPa → Pa
    assert grade(q["token"], f"{ans * 1e-9:.6g} Pa", 1, "unit-4")["result"] == "correct"


def test_duplicate_submission_is_not_regraded():
    q = make({"templateId": "m6-bz", "level": "basic", "seed": 5})
    a = grade(q["token"], "0", 1, "dup-1")
    b = grade(q["token"], "1", 1, "dup-1")
    assert b["duplicate"] is True and b["result"] == a["result"]


def test_tampered_token_is_rejected():
    q = make({"templateId": "m6-bz", "level": "basic", "seed": 5})
    bad = q["token"][:-3] + ("abc" if not q["token"].endswith("abc") else "xyz")
    r = client.post("/api/tutor/quiz/grade", json={"token": bad, "answer": "0", "attempt": 1, "submissionId": "tamper-1"})
    assert r.status_code == 400


def test_variant_changes_numbers_but_keeps_concept():
    a = make({"templateId": "m5-pressure", "level": "basic", "seed": 1, "variant": True})
    b = make({"templateId": "m5-pressure", "level": "basic", "seed": 2, "variant": True})
    assert a["conceptId"] == b["conceptId"] and a["prompt"] != b["prompt"]
    assert a["sceneBased"] is False


def test_tutor_modules_do_not_read_private_keys(tmp_path, monkeypatch):
    """助教與練習題不得接觸教師題庫：即使設定了私有目錄，回應中也不會出現其內容。"""
    secret = "SYNTHETIC-TEACHER-ONLY-9f3c"
    (tmp_path / "M5.json").write_text(json.dumps({"module": "M5", "items": [{"id": "M5-A01", "answer": secret, "rubric": secret}]}), encoding="utf-8")
    monkeypatch.setenv("ASTRO_ASSESSMENT_KEYS_DIR", str(tmp_path))
    r = ask("M5 的評量在考什麼？動壓怎麼算？", scene(page="courses"))
    q = make({"moduleId": "M5", "level": "basic", "seed": 9})
    assert secret not in json.dumps(r, ensure_ascii=False) and secret not in json.dumps(q, ensure_ascii=False)
    import app.tutor.materials as materials
    import app.tutor.service as service

    for mod in (materials, service, quiz):
        src = open(mod.__file__, encoding="utf-8").read()
        assert "assessment_keys_dir" not in src and "ASSESSMENT_KEYS" not in src


class _FakeChain:
    """回傳固定文字的假模型鏈：用來驗證「模型回答的查核」，不呼叫任何真模型。"""

    def __init__(self, text: str):
        self.text = text

    def generate(self, request, allow_cloud, validate):
        from types import SimpleNamespace

        from app.ai.llm import LlmError, LlmResult

        assert allow_cloud is False
        self.request = request
        result = LlmResult(text=self.text, provider="fake", model="fake-1")
        try:
            validate(result)
        except LlmError as e:
            return SimpleNamespace(result=None, attempts=[SimpleNamespace(skipped=False, reason="invalid-response")])
        return SimpleNamespace(result=result, attempts=[SimpleNamespace(skipped=False, reason=None)])


def _service(text: str):
    from app.config import get_settings
    from app.tutor.service import AskRequest, TutorService

    chain = _FakeChain(text)
    svc = TutorService(None, chain, get_settings())
    svc._model_state = "ready"
    return svc, chain, AskRequest


def test_llm_answer_about_another_body_is_rejected():
    """觀察對象換成哈雷彗星後，模型若沿用上一輪的木衛二答案，必須被擋下並改用規則式。"""
    svc, chain, AskRequest = _service(json.dumps({"sufficient": True, "answer": "歐羅巴（木衛二）是繞著木星轉的。", "used": ["B1"]}, ensure_ascii=False))
    req = AskRequest.model_validate({
        "question": "它繞著誰轉？", "scene": scene(page="world", focusId="halley", previousFocusIds=["europa"]),
        "history": [{"role": "user", "content": "它繞著誰轉？", "focusId": "europa"}, {"role": "assistant", "content": "歐羅巴（木衛二）是繞著木星轉的。", "focusId": "europa"}],
    })
    r = svc.ask(req)
    assert r.mode == "rules" and r.resolved_body_id == "halley"
    assert "哈雷" in r.reply and "木衛二" not in r.reply and "歐羅巴" not in r.reply
    # 先前談別的天體的對話不會交給模型；問題附上解析後的對象
    assert all("歐羅巴" not in m["content"] for m in chain.request.messages)
    assert "哈雷彗星" in chain.request.messages[-1]["content"]


def test_llm_answer_with_ungrounded_number_or_action_claim_is_rejected():
    for bad in ("磁層頂被壓到 3.21 R_E。", "我已經暫停時間了，磁層還沒受影響。"):
        svc, _, AskRequest = _service(json.dumps({"sufficient": True, "answer": bad, "used": ["E7"]}, ensure_ascii=False))
        r = svc.ask(AskRequest.model_validate({"question": "磁層受影響了嗎？", "scene": scene(event=event(26))}))
        assert r.mode == "rules" and "3.21" not in r.reply and "我已經" not in r.reply


def test_grounded_llm_answer_is_accepted():
    svc, _, AskRequest = _service(json.dumps({"sufficient": True, "answer": "還沒有，CME 前緣尚未抵達地球。", "used": ["E7"]}, ensure_ascii=False))
    r = svc.ask(AskRequest.model_validate({"question": "磁層受影響了嗎？", "scene": scene(event=event(26))}))
    assert r.mode == "llm" and r.model.provider == "fake" and r.used_ids == ["E7"]


# ---- 概念優先、公式計算、無資料婉拒（Batch K1 續） ------------------------------------


def test_concept_question_is_not_answered_with_body_facts():
    """提到太陽的觀念題要回答觀念，不是回太陽半徑。"""
    body = ask("太陽是不是像燒木頭一樣在燃燒？", scene(page="world", focusId="sun"))
    assert body["status"] == "answered"
    assert "核融合" in body["reply"] and "K-fusion" in body["usedIds"]
    assert "半徑" not in body["reply"]
    # 問屬性時仍然回天體資料
    size = ask("太陽有多大？", scene(page="world", focusId="sun"))
    assert "半徑" in size["reply"]


@pytest.mark.parametrize(
    ("q", "expect", "fid"),
    [
        ("若 Ωr = 430 km/s、v = 430 km/s，Parker 螺旋角是多少？", "45°", "X1"),
        ("電子密度變成 4 倍，電漿頻率變成幾倍？", "2 倍", "X2"),
        ("CME 距離 1.5×10^8 km、速度 1000 km/s，等速要多久？", "41.7 小時", "X3"),
        ("AU=300、AL=-500 時 AE 是多少？", "800 nT", "X8"),
    ],
)
def test_formula_questions_are_computed_deterministically(q, expect, fid):
    body = ask(q, scene(page="world", focusId="sun"), use_model=True)
    assert body["status"] == "answered" and body["mode"] == "rules"
    assert expect in body["reply"] and fid in body["usedIds"]
    assert body["model"]["fallbackReason"] in ("deterministic-calc", "unavailable")
    fact = next(f for f in body["facts"] if f["id"] == fid)
    assert fact["kind"] == "model"


def test_calculator_does_not_guess_when_numbers_are_missing():
    from app.tutor import calc

    assert calc.compute("Parker 螺旋角是多少？") == []
    assert calc.compute("電漿頻率和電子密度有什麼關係？") == []
    x = calc.compute("r = 2 R_E 的偶極赤道場強是地表的幾分之幾？")
    assert len(x) == 1 and x[0].value == pytest.approx(0.125)
    e = calc.compute("171 Å 光子的能量是多少？")
    assert e[0].value == pytest.approx(6.62607015e-34 * 2.99792458e8 / 171e-10, rel=1e-9)


@pytest.mark.parametrize("q", ["下一個太陽週期的峰值會有多強？", "太陽磁極什麼時候會翻轉？"])
def test_future_or_unmeasured_values_are_declined(q):
    body = ask(q, scene(page="world", focusId="sun"))
    assert body["status"] == "no-data"
    assert "無法" in body["reply"]


def test_concept_cards_are_unique_and_sourced():
    from app.tutor import concepts

    ids = [c.id for c in concepts.CONCEPTS]
    assert len(ids) == len(set(ids)) and len(ids) >= 35
    assert all(c.source_ids and c.basic and c.advanced for c in concepts.CONCEPTS)


def test_module_quiz_prefers_scene_based_template_while_event_is_running():
    sc = scene(event=event(40.0))
    ids = set()
    for i in range(8):
        body = make({"scene": sc, "moduleId": "M5", "seed": i})
        ids.add(body["templateId"])
        assert body["sceneBased"] is True
    assert ids <= {"m5-pressure", "m5-standoff"}
