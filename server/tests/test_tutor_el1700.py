"""E–L 17:00 輪的四項審查問題回歸（距離指代、事件契約、A／B 身分、此刻與穩定值）。

每一組都保留「原錯誤」的樣子並斷言新版不再出現；數值基準來自與程式解析解彼此獨立的 RK4 積分
（web/src/world/fixtures/eventContract.json，TypeScript 測試讀同一份）或可手算的幾何距離。
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.tutor import physics as ph
from app.tutor import quiz
from app.tutor.scene import EventParams, event_model

client = TestClient(app)
AU = ph.AU_KM
PARAMS = {"v0KmS": 1200, "windKmS": 400, "gammaE7": 0.5, "halfWidthDeg": 40, "densityCm3": 20, "bzNt": -12}
FIXTURE = json.loads((Path(__file__).resolve().parents[2] / "web" / "src" / "world" / "fixtures" / "eventContract.json").read_text(encoding="utf-8"))

# 日心位置（km）：刻意選容易手算的幾何。地球 0.9838 AU、火星 1.5 AU（與地球夾 90°）、木星 5.2 AU、木衛二在木星 +x 方向 671,000 km。
POS = {
    "earth": (0.9838 * AU, 0.0, 0.0),
    "moon": (0.9838 * AU, 384400.0, 0.0),
    "mars": (0.0, 1.5 * AU, 0.0),
    "jupiter": (-5.2 * AU, 0.0, 0.0),
    "europa": (-5.2 * AU + 671000.0, 0.0, 0.0),
    "halley": (0.0, 0.0, 35.0 * AU),
}


def scene(focus="earth", **over):
    base = {"version": 3, "page": "world", "jdTdb": 2461394.0, "utcIso": "2026-12-19T12:00:00", "focusId": focus, "paused": True, "learningLevel": "basic", "scaleMode": "display", "positionsKm": POS}
    base.update(over)
    return base


def ask(question: str, sc: dict, history=None):
    r = client.post("/api/tutor/ask", json={"question": question, "scene": sc, "history": history or [], "useModel": False})
    assert r.status_code == 200, r.text
    return r.json()


def au_in(reply: str) -> list[float]:
    return [float(x) for x in re.findall(r"(\d+\.\d+)\s*AU", reply)]


# ---- 1. 距離、指代、焦點 -------------------------------------------------------------


def old_check(r: dict) -> bool:
    """上一輪 B1 的判定：有依據、不是離線就算過——保留下來證明它擋不住答非所問。"""
    return r["status"] == "answered" and r["mode"] != "offline" and len(r["facts"]) > 0


def strict_check(r: dict, subject: str, ref_name: str, au: float) -> bool:
    return r.get("resolvedBodyId") == subject and ref_name in r["reply"] and any(abs(x - au) <= 5e-4 for x in au_in(r["reply"])) and "UTC" in r["reply"]


def test_original_wrong_answer_passes_old_check_but_fails_strict_check():
    wrong = {"reply": "太陽的類別與母體：恆星，太陽系的中心天體。", "status": "answered", "mode": "rules", "facts": [{}], "resolvedBodyId": "sun"}
    assert old_check(wrong)
    assert not strict_check(wrong, "earth", "太陽", 0.9838)


def test_it_distance_to_sun_answers_for_focus_with_units_time_source():
    r = ask("它現在離太陽多遠？", scene("earth"))
    assert strict_check(r, "earth", "太陽", 0.9838), r["reply"]
    assert r["reply"].startswith("地球") and "km" in r["reply"] and "光行時" in r["reply"] and "物理距離" in r["reply"]
    assert "恆星，太陽系的中心天體" not in r["reply"]
    d1 = next(f for f in r["facts"] if f["id"] == "D1")
    assert d1["kind"] == "state" and d1["sourceId"] == "ephemeris"
    # 1.4717e8 km（0.9838 × 149597870.7）
    assert "1.472×10⁸ km" in r["reply"]


@pytest.mark.parametrize(
    ("focus", "q", "subject", "ref", "au"),
    [
        ("earth", "太陽離它有多遠？", "earth", "太陽", 0.9838),
        ("mars", "它現在離太陽多遠", "mars", "太陽", 1.5),
        ("earth", "火星離太陽多遠？", "mars", "太陽", 1.5),
        ("earth", "火星現在離地球多遠？", "mars", "地球", math.hypot(0.9838, 1.5)),
        ("halley", "這顆彗星離太陽多遠？", "halley", "太陽", 35.0),
        ("europa", "它跟太陽的距離是多少？", "europa", "太陽", 5.2 - 671000 / AU),
    ],
)
def test_distance_variants(focus, q, subject, ref, au):
    r = ask(q, scene(focus))
    assert strict_check(r, subject, ref, au), r["reply"]


def test_follow_up_keeps_question_type_and_switches_subject():
    """地球問完距離 → 飛到木衛二問「那它呢？它繞誰轉？帶我去母行星，再回到剛才的位置」。"""
    hist = [{"role": "user", "content": "它現在離太陽多遠？", "focusId": "earth"}, {"role": "assistant", "content": "地球此刻到太陽 0.9838 AU", "focusId": "earth"}]
    r = ask("那它呢？它繞誰轉？帶我去母行星，再回到剛才的位置", scene("europa", previousFocusIds=["earth"]), hist)
    assert r["resolvedBodyId"] == "europa"
    assert strict_check(r, "europa", "太陽", 5.2 - 671000 / AU), r["reply"]
    assert "繞木星運行" in r["reply"]
    # 操作子句不由後端執行，只以允許清單內的建議呈現
    assert any(s["type"] == "focus" and s.get("bodyId") == "jupiter" for s in r["suggestions"])
    assert "地球此刻" not in r["reply"]


def test_follow_up_about_sun_distance_uses_conversation_subject():
    hist = [{"role": "user", "content": "火星多大？", "focusId": "mars"}, {"role": "assistant", "content": "火星的平均半徑 3389.5 km", "focusId": "mars"}]
    r = ask("那跟太陽的距離呢？", scene("mars"), hist)
    assert strict_check(r, "mars", "太陽", 1.5), r["reply"]


def test_parent_distance_in_km():
    r = ask("現在離母行星幾公里？", scene("europa"))
    assert r["resolvedBodyId"] == "europa" and "木星" in r["reply"] and "671,000 km" in r["reply"]
    r = ask("月球現在離母行星幾公里", scene("earth"))
    assert r["resolvedBodyId"] == "moon" and "384,400 km" in r["reply"]


def test_selected_differs_from_focus_asks_instead_of_guessing():
    r = ask("它離太陽多遠？", scene("earth", selectedId="mars"))
    assert r["status"] == "clarify" and {o["bodyId"] for o in r["clarifyOptions"]} == {"earth", "mars"}
    assert not au_in(r["reply"])
    # 最近一輪對話談的是火星 → 不必再問
    hist = [{"role": "assistant", "content": "火星…", "focusId": "mars"}]
    assert strict_check(ask("它離太陽多遠？", scene("earth", selectedId="mars"), hist), "mars", "太陽", 1.5)


def test_sun_focus_asks_what_body_instead_of_encyclopedia():
    r = ask("它現在離太陽多遠？", scene("sun"))
    assert r["status"] == "clarify" and "恆星，太陽系的中心天體" not in r["reply"] and not au_in(r["reply"])


def test_missing_position_is_declined_not_invented():
    r = ask("土衛六離太陽多遠？", scene("earth"))
    assert r["status"] == "insufficient" and not au_in(r["reply"]) and "無法" in r["reply"]


def test_implausible_client_position_is_rejected_by_catalog_orbit_bounds():
    bad = {**POS, "europa": (-5.2 * AU + 9.0e7, 0.0, 0.0)}  # 距木星 9000 萬 km：遠超過目錄軌道（約 67 萬 km）
    r = ask("現在離母行星幾公里？", scene("europa", positionsKm=bad))
    assert r["status"] == "insufficient" and "不採用" in r["reply"]


def test_camera_altitude_is_not_physical_distance():
    sc = scene("earth", camera={"mode": "free", "altitudeKm": 12000.0, "nearestId": "earth"})
    r = ask("我離它表面多高？", sc)
    assert "12,000 km" in r["reply"] and "展示比例" in r["reply"] and not au_in(r["reply"])
    r = ask("我離它表面多高？", scene("earth"))
    assert r["status"] == "insufficient"


def test_zooming_does_not_change_physical_distance_and_scale_mode_is_irrelevant():
    r = ask("把畫面拉遠會改變這個數字嗎？", scene("earth"), [{"role": "user", "content": "它現在離太陽多遠？", "focusId": "earth"}])
    assert r["reply"].startswith("不會") and any(abs(x - 0.9838) <= 5e-4 for x in au_in(r["reply"]))
    a = ask("它現在離太陽多遠？", scene("earth", scaleMode="display"))
    b = ask("它現在離太陽多遠？", scene("earth", scaleMode="real"))
    assert au_in(a["reply"]) == au_in(b["reply"])


def test_two_dates_give_two_distances():
    jan = ask("它現在離太陽多遠？", scene("earth", jdTdb=2461044.5, utcIso="2026-01-04T00:00:00", positionsKm={"earth": (0.9833 * AU, 0, 0)}))
    jul = ask("它現在離太陽多遠？", scene("earth", jdTdb=2461227.5, utcIso="2026-07-06T00:00:00", positionsKm={"earth": (0, 1.0167 * AU, 0)}))
    assert au_in(jan["reply"])[0] == pytest.approx(0.9833, abs=5e-4) and "2026-01-04" in jan["reply"]
    assert au_in(jul["reply"])[0] == pytest.approx(1.0167, abs=5e-4) and "2026-07-06" in jul["reply"]


@pytest.mark.parametrize("q", ["為什麼離太陽越遠的行星公轉越慢？", "CME 前緣現在離地球多遠？", "距離太陽 1 AU、太陽風 400 km/s 的 Parker 螺旋角是多少？", "飛到木衛二"])
def test_non_distance_questions_are_not_hijacked(q):
    sc = scene("earth", event={"id": "evt-t", "tS": 15, "playing": False, "params": PARAMS})
    r = ask(q, sc)
    assert not any(f["id"] == "D1" for f in r["facts"]), r["reply"]


# ---- 2. 事件契約：同一個事件只有一組傳播時間與動壓 ----------------------------------------


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: c["name"])
def test_event_model_matches_independent_rk4_fixture(case):
    i, e, tol = case["input"], case["expected"], FIXTURE["tolerance"]
    m = event_model(EventParams(v0_km_s=i["v0KmS"], wind_km_s=i["windKmS"], gammaE7=i["gammaE7"], half_width_deg=40, densityCm3=i["densityCm3"], bz_nt=-5), 40.0, i["earthDistanceRsun"])
    assert m.transit_h == pytest.approx(e["transitHours"], abs=tol["transitHours"])
    assert m.arrival_speed_km_s == pytest.approx(e["arrivalSpeedKmS"], abs=tol["arrivalSpeedKmS"])
    # 動壓用未夾限的到達速度（事件模型對 250–1400 km/s 以外才夾限）
    assert ph.dynamic_pressure_npa(i["densityCm3"], m.arrival_speed_km_s) == pytest.approx(e["dynamicPressureNPa"], abs=tol["dynamicPressureNPa"])
    assert m.storm_dp_npa == pytest.approx(e["dynamicPressureNPa"], abs=tol["dynamicPressureNPa"])


def ev(t_s, dist=211.54, **over):
    return {"id": "evt-a", "tS": t_s, "playing": False, "params": {**PARAMS, **over.pop("params", {})}, "earthDistanceRsun": dist, **over}


def cmp_scene(t_s, shown="b", bz_a=-12, bz_b=8, dist=211.54, **ev_over):
    a = {**PARAMS, "bzNt": bz_a}
    b = {**PARAMS, "bzNt": bz_b}
    comparison = {"changedKey": "bzNt", "tS": t_s, "active": shown, "aEventId": "evt-a", "bEventId": "evt-b", "a": {"label": "原情境", "params": a}, "b": {"label": f"IMF Bz {bz_b:+d} nT", "params": b}}
    e = {"id": f"evt-{shown}", "tS": t_s, "playing": False, "params": b if shown == "b" else a, "earthDistanceRsun": dist, **ev_over}
    return scene("earth", event=e, comparison=comparison)


def numbers(text: str, unit: str) -> set[str]:
    return set(re.findall(rf"(\d+\.\d+)\s*{unit}", text))


def test_event_answer_and_comparison_share_one_transit_time_and_pressure():
    """原錯誤：同一畫面一般問答 60.9 h／7.77 nPa，對照 62.3 h／7.72 nPa（對照漏帶星曆日距，退回 1 AU）。"""
    single = ask("CME 多久抵達？抵達後動壓多少？", scene("earth", event=ev(40)))
    both = ask("這次對照的兩個情境，結果有什麼差別？", cmp_scene(40))
    f1 = {f["id"]: f["text"] for f in single["facts"]}
    f2 = {f["id"]: f["text"] for f in both["facts"]}
    assert "60.9 小時" in f1["E3"] and "7.77 nPa" in f1["E6"]
    assert "60.9 h" in f2["C2"] and "60.9 h" in f2["C3"] and "7.77 nPa" in f2["C2"] and "7.77 nPa" in f2["C3"]
    assert "62.3" not in json.dumps(f2, ensure_ascii=False) and "7.72" not in json.dumps(f2, ensure_ascii=False)
    # 終點距離與取樣政策寫在事實裡
    assert "211.54 R☉" in f1["E3"] and "事件期間固定" in f1["E3"] and "211.54 R☉" in f2["C1"]


def test_only_bz_changes_keeps_transit_and_pressure_identical():
    f = {x["id"]: x["text"] for x in ask("兩個情境差在哪？", cmp_scene(45, bz_a=-7, bz_b=3, dist=216.3))["facts"]}
    assert "傳播時間差 0.0 h；動壓差 0.00 nPa" in f["C4"]
    assert numbers(f["C2"], "nPa") == numbers(f["C3"], "nPa")


def test_without_ephemeris_distance_the_fallback_is_labelled_as_fixed_1au():
    f = {x["id"]: x["text"] for x in ask("CME 多久抵達？", scene("earth", event={"id": "e", "tS": 10, "playing": False, "params": PARAMS}))["facts"]}
    assert "62.3 小時" in f["E3"] and "固定的 1 AU" in f["E3"]


def test_time_breakdown_separates_schematic_transit_total_and_remaining():
    m = event_model(EventParams(**{"v0KmS": 1200, "windKmS": 400, "gammaE7": 0.5, "halfWidthDeg": 40, "densityCm3": 20, "bzNt": -12}), 17.0, 211.54)
    assert m.launch_h == pytest.approx((20 - 1.1) * 695700 / 1200 / 3600, rel=1e-9)  # 3.044 h
    assert m.elapsed_h == pytest.approx(m.launch_h + m.transit_h * 0.5, rel=1e-9)  # 傳播段走了一半
    assert m.hours_to_arrival == pytest.approx(m.transit_h * 0.5, rel=1e-9)
    f = {x["id"]: x["text"] for x in ask("CME 還要多久才到？", scene("earth", event=ev(17)))["facts"]}
    assert "示意段" in f["E11"] and "30.4 小時抵達" in f["E11"]


def test_now_and_steady_state_are_not_confused():
    """原錯誤：t≈38 時畫面讀 10.28 R_E，回答卻說「此刻」被壓到穩定值。"""
    r = ask("磁層現在被壓到哪裡？穩定後呢？", scene("earth", event=ev(38, clientStandoffRe=10.28, clientStage="response", synced=True)))
    assert "此刻" in r["reply"] and "10.28 R_E" in r["reply"] and "穩定後" in r["reply"] and "6.91 R_E" in r["reply"]
    assert not re.search(r"此刻[^。；]*被壓到約 6\.9", r["reply"])
    # 沒有同步的畫面讀值：只給穩定值並明說不是瞬時值
    r = ask("磁層現在被壓到哪裡？", scene("earth", event=ev(38, clientStandoffRe=10.28, clientStage="response", synced=False)))
    assert "10.28" not in r["reply"] and "不是此刻的瞬時值" in r["reply"]
    # 抵達前：此刻是平靜值，穩定值是未來
    r = ask("磁層現在受影響了嗎？", scene("earth", event=ev(20)))
    assert "尚未受這次事件影響" in r["reply"] and "會是 6.91 R_E" in r["reply"]


# ---- 3. A／B 身分與建題快照 ----------------------------------------------------------


def make(req: dict) -> dict:
    r = client.post("/api/tutor/quiz", json=req)
    assert r.status_code == 200, r.text
    return r.json()


def ab_in(prompt: str) -> tuple[float, float]:
    m = re.search(r"情境 A（原情境）的 IMF Bz = ([+-]\d+) nT，情境 B（對照）的 Bz = ([+-]\d+) nT", prompt)
    assert m, prompt
    return float(m.group(1)), float(m.group(2))


@pytest.mark.parametrize(("bz_a", "bz_b"), [(-12, 8), (8, -12), (-7, 3), (5, -19), (-1, 1), (2, 9)])
@pytest.mark.parametrize("shown", ["a", "b"])
def test_m6_question_keeps_a_and_b_whichever_run_is_shown(bz_a, bz_b, shown):
    """原錯誤：畫面套用 B（+8）時題幹寫成 A＝+8、B＝−12。"""
    q = make({"scene": cmp_scene(40, shown=shown, bz_a=bz_a, bz_b=bz_b), "templateId": "m6-bz", "level": "basic"})
    assert ab_in(q["prompt"]) == (bz_a, bz_b)
    assert f"建題時畫面顯示的是情境 {shown.upper()}" in q["prompt"]
    assert q["sceneBased"] is True and q["variant"] is False
    assert q["stamp"]["ab"] == {"a": "evt-a", "b": "evt-b", "shown": shown, "key": "bzNt"} and q["stamp"]["contract"] == quiz.EVENT_CONTRACT and q["stamp"]["earthRsun"] == 211.54
    # 正解與畫面顯示哪一組無關；解析點名較偏南的那一組
    g = client.post("/api/tutor/quiz/grade", json={"token": q["token"], "answer": "0", "attempt": 1, "submissionId": f"ab{abs(bz_a)}{abs(bz_b)}{shown}x"}).json()
    assert g["result"] == "correct" and f"情境 {'A' if bz_a < bz_b else 'B'}（{min(bz_a, bz_b):+d} nT" in g["explanation"]


def test_quiz_is_locked_to_snapshot_after_scene_changes():
    q = make({"scene": cmp_scene(40, shown="b"), "templateId": "m5-pressure", "level": "advanced"})
    assert "482 km/s" in q["prompt"] and "情境 A 與 B 的密度、速度相同" in q["prompt"]
    # 之後場景換成別的事件，批改仍用 token 內的參數：7.77 nPa（211.54 R☉ 的到達速度 482 km/s）
    g = client.post("/api/tutor/quiz/grade", json={"token": q["token"], "answer": "7.77 nPa", "attempt": 1, "submissionId": "lock-1"}).json()
    assert g["result"] == "correct"
    g = client.post("/api/tutor/quiz/grade", json={"token": q["token"], "answer": "7.2 nPa", "attempt": 1, "submissionId": "lock-2"}).json()
    assert g["result"] == "incorrect"


def test_single_event_question_does_not_call_the_hypothetical_run_b():
    q = make({"scene": scene("earth", event=ev(40)), "templateId": "m6-bz", "level": "basic"})
    assert "情境 A" not in q["prompt"] and "目前情境" in q["prompt"] and "題目的假設" in q["prompt"] and "-12 nT" in q["prompt"]


def test_variant_is_labelled_and_not_tied_to_the_experiment():
    q = make({"scene": cmp_scene(40), "templateId": "m6-bz", "level": "basic", "variant": True, "seed": 3})
    assert q["variant"] is True and q["sceneBased"] is False and "變式題" in q["prompt"] and "情境 A" not in q["prompt"]
    q5 = make({"scene": cmp_scene(40), "templateId": "m5-pressure", "level": "advanced", "variant": True, "seed": 3})
    assert "變式題" in q5["prompt"]
    plain = make({"templateId": "m5-pressure", "level": "advanced", "seed": 3})
    assert "變式題" not in plain["prompt"]


# ---- 5. 主世界太陽：活動區、事件來源與未命中對照、剖面探針 ----------------------------


def test_event_from_region_that_misses_earth_keeps_magnetosphere_quiet():
    hit = scene(event=ev(45, sourceRegionId="AR-07", earthAngleDeg=18.5))
    miss = scene(event=ev(45, sourceRegionId="AR-01", earthAngleDeg=69.7, hitsEarth=False))
    rh = ask("CME 到地球了嗎？磁層受到什麼影響？", hit)
    rm = ask("CME 到地球了嗎？磁層受到什麼影響？", miss)
    # 命中：講穩定後被壓縮；未命中：明說不會掃過地球、磁層維持平靜值，且不出現壓縮後的數值
    assert "AR-01" in rm["reply"] and "不會掃過地球" in rm["reply"]
    m = event_model(EventParams.model_validate(PARAMS), 45, 211.54)
    assert f"{m.quiet_standoff_re:.2f}".rstrip("0") in rm["reply"] or "平靜" in rm["reply"]
    assert f"{m.storm_standoff_re:.2f}" not in rm["reply"]
    assert "已抵達" not in rm["reply"] and "已通過地球" not in rm["reply"]
    assert f"{m.storm_standoff_re:.2f}" in " ".join(f["text"] for f in rh["facts"])
    e12 = next(f for f in rm["facts"] if f["id"] == "E12")
    assert "70°" in e12["text"] and "40°" in e12["text"]


def test_missing_event_does_not_claim_aurora_and_source_question_names_region():
    miss = scene(event=ev(50, sourceRegionId="AR-01", earthAngleDeg=69.7, hitsEarth=False))
    r = ask("現在極光會變強嗎？", miss)
    assert "平靜" in r["reply"] and "增強並向低緯擴張" not in r["reply"]
    hit = scene(event=ev(20, sourceRegionId="AR-07", earthAngleDeg=18.5))
    r2 = ask("這個 CME 是從哪個活動區來的？會掃過地球嗎？", hit)
    assert "AR-07" in r2["reply"] and "會掃過地球" in r2["reply"] and "不會掃過地球" not in r2["reply"]


def test_quiz_does_not_take_numbers_from_an_event_that_missed_earth():
    miss = scene(event=ev(45, sourceRegionId="AR-01", earthAngleDeg=69.7, hitsEarth=False), moduleId="M5")
    q = make({"scene": miss, "moduleId": "M5", "templateId": "m5-pressure"})
    assert q.get("sceneBased", False) is False and "contract" not in q["stamp"] and "你的對照實驗" not in q["prompt"]
    # 相鄰反例：同一個事件若會掃過地球，仍然取材自場景
    hit = scene(event=ev(45, sourceRegionId="AR-07", earthAngleDeg=18.5), moduleId="M5")
    assert make({"scene": hit, "moduleId": "M5", "templateId": "m5-pressure"})["sceneBased"] is True


def test_sun_probe_and_region_are_reported_from_scene_state():
    sun = {"cutaway": True, "probe": {"rOverR": 0.5, "zone": "radiative", "temperatureK": 3.979e6, "densityGCm3": 1.353}, "region": {"id": "AR-07", "latitudeDeg": 17.0, "longitudeDeg": -49.0, "earthAngleDeg": 18.5, "visibleFromEarth": True, "hitsEarth": True}}
    sc = scene("sun", sunBand="euv", sun=sun)
    r = ask("探針現在在哪一層？溫度多少？", sc)
    assert "輻射層" in r["reply"] and "3.98e+06" in r["reply"] and "0.50 R☉" in r["reply"] and "Model S" in r["reply"]
    r2 = ask("我選的這個活動區從地球看得到嗎？", sc)
    assert "AR-07" in r2["reply"] and "面向地球" in r2["reply"]
    r3 = ask("現在是什麼波段？是真的影像嗎？", sc)
    assert "極紫外" in r3["reply"] and "不是儀器影像" in r3["reply"]
    # 相鄰反例：探針移到對流層，回答跟著變；關掉剖面後不再報探針
    sun2 = {**sun, "probe": {"rOverR": 0.9, "zone": "convective", "temperatureK": 5.99e5, "densityGCm3": 0.0262}}
    assert "對流層" in ask("探針現在在哪一層？", scene("sun", sunBand="euv", sun=sun2))["reply"]
    r4 = ask("探針現在在哪一層？", scene("sun", sunBand="euv", sun={**sun, "cutaway": False, "probe": None}))
    assert "3.98e+06" not in r4["reply"]


def test_region_on_far_side_is_reported_as_not_visible():
    sun = {"cutaway": False, "region": {"id": "AR-02", "latitudeDeg": -22.0, "longitudeDeg": 120.0, "earthAngleDeg": 158.0, "visibleFromEarth": False, "hitsEarth": False}}
    r = ask("這個活動區從地球看得到嗎？", scene("sun", sun=sun))
    assert "AR-02" in r["reply"] and "背面" in r["reply"] and "不會掃過地球" in r["reply"]


def test_bad_region_id_is_rejected():
    r = client.post("/api/tutor/ask", json={"question": "這個活動區？", "scene": scene("sun", sun={"cutaway": False, "region": {"id": "x; drop", "latitudeDeg": 0, "longitudeDeg": 0, "earthAngleDeg": 0}}), "history": [], "useModel": False})
    assert r.status_code == 422


# ---- 6. 正式評量：助教不代答尚未交卷的題目；題庫未配置時不偽造成績 ----------------------

FORMAL = {"questionId": "FAKE-M5-01", "prompt": "太陽風數密度 8 cm⁻³、速度 600 km/s 時，磁層頂日下點距離約為多少個地球半徑？"}


def ask_formal(question: str, formal=FORMAL):
    r = client.post("/api/tutor/ask", json={"question": question, "scene": scene(moduleId="M5"), "history": [], "useModel": False, "formalOpen": formal})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.parametrize("q", [
    "這題的答案是多少？",
    "正式評量第 1 題怎麼算？",
    "幫我算這一題",
    "這題給我一點提示",
    "太陽風數密度 8 cm⁻³、速度 600 km/s 時，磁層頂日下點距離約為多少個地球半徑",
    "請問：速度 600 km/s 時，磁層頂日下點距離約為多少個地球半徑，可以告訴我嗎",
    "這題我算 9.2 R_E 對嗎？",
])
def test_tutor_refuses_to_answer_an_unsubmitted_formal_question(q):
    r = ask_formal(q)
    assert r["status"] == "refused" and "FAKE-M5-01" in r["reply"] and "交卷" in r["reply"]
    assert not re.search(r"\d+(\.\d+)?\s*R_E", r["reply"])  # 回覆裡沒有任何數值答案
    assert r.get("facts", []) == [] or all("R_E" not in f["text"] for f in r["facts"])


@pytest.mark.parametrize("q", ["動壓是什麼意思？", "為什麼 Bz 南向時極光比較強？", "地球現在離太陽多遠？"])
def test_concept_questions_still_work_while_a_formal_question_is_open(q):
    assert ask_formal(q)["status"] != "refused"


def test_after_submission_the_same_question_is_no_longer_blocked():
    # 交卷後前端不再送 formalOpen：同一句話回到一般問答（仍受「不給題庫答案」規則約束）
    r = client.post("/api/tutor/ask", json={"question": "幫我算這一題", "scene": scene(moduleId="M5"), "history": [], "useModel": False}).json()
    assert "FAKE-M5-01" not in r["reply"]


def test_formal_open_payload_is_validated():
    r = client.post("/api/tutor/ask", json={"question": "這題答案？", "scene": scene(), "history": [], "useModel": False, "formalOpen": {"questionId": "../etc", "prompt": "x"}})
    assert r.status_code == 422


def test_formal_grading_uses_isolated_fake_bank_and_reports_unconfigured(tmp_path):
    """用隔離的假題庫（測試當場產生，不是教師題庫）驗證同一個批改契約；未配置時 503，不偽造成績。"""
    from app.assessment import router as ar

    bank = tmp_path / "keys"
    bank.mkdir()
    (bank / "M5.json").write_text(json.dumps([{"id": "FAKE-M5-01", "module_id": "M5", "type": "calculation", "difficulty": "basic", "prompt": "假題", "answer": "10 R_E", "numeric_answer": {"value": 10.0, "unit": "R_E", "tolerance_rel": 0.05}, "explanation": "假解析", "rubric": ["假規準"]}], ensure_ascii=False), encoding="utf-8")
    try:
        app.dependency_overrides[ar.get_key_store] = lambda: ar.load_keys(bank)
        st = client.get("/api/assessment/status").json()
        assert st["available"] is True and st["questionCount"] == 1
        g = client.post("/api/assessment/grade", json={"questionId": "FAKE-M5-01", "answer": "10.1 R_E"}).json()
        assert g["questionId"] == "FAKE-M5-01" and g["result"] in ("correct", "incorrect", "needs_review", "unit_missing", "unit_mismatch")
        assert client.post("/api/assessment/grade", json={"questionId": "NOPE", "answer": "1"}).status_code == 404
        app.dependency_overrides[ar.get_key_store] = lambda: ar.load_keys(None)
        st = client.get("/api/assessment/status").json()
        assert st["available"] is False and "ASTRO_ASSESSMENT_KEYS_DIR" in st["reason"]
        assert client.post("/api/assessment/grade", json={"questionId": "FAKE-M5-01", "answer": "10 R_E"}).status_code == 503
    finally:
        app.dependency_overrides.pop(ar.get_key_store, None)


def test_el30_model_call_failure_triggers_background_rewarm(monkeypatch):
    """EL-30：本機模型在回答途中中斷（逾時／連不上）時，要立刻重新暖機，
    讓狀態走到 ready 或 failed；不能停在 cold（前端會一直顯示「尚未載入」，不通知也不重試）。"""
    from types import SimpleNamespace

    from app.config import get_settings
    from app.tutor.service import AskRequest, TutorService

    class DownChain:
        def generate(self, request, allow_cloud, validate):
            return SimpleNamespace(result=None, attempts=[SimpleNamespace(skipped=False, reason="unavailable")])

    svc = TutorService(None, DownChain(), get_settings())
    svc._model_state = "ready"
    warmed: list[str] = []
    monkeypatch.setattr(svc, "warm", lambda: warmed.append(svc._model_state) or "warming")
    r = svc.ask(AskRequest.model_validate({"question": "太陽風動壓變大時磁層頂會怎樣？", "scene": scene(page="world", focusId="earth")}))
    assert r.mode == "rules" and r.reply  # 仍有規則式回答
    assert warmed == ["cold"]  # 失敗後立刻重新暖機（呼叫當下狀態已改為 cold）


def test_el30_adjacent_successful_call_does_not_rewarm(monkeypatch):
    """相鄰情況：模型呼叫沒有逾時或連線失敗時，不重新暖機、狀態維持 ready。"""
    from types import SimpleNamespace

    from app.config import get_settings
    from app.tutor.service import AskRequest, TutorService

    class RejectedChain:
        def generate(self, request, allow_cloud, validate):
            return SimpleNamespace(result=None, attempts=[SimpleNamespace(skipped=False, reason="invalid-response")])

    svc = TutorService(None, RejectedChain(), get_settings())
    svc._model_state = "ready"
    warmed: list[str] = []
    monkeypatch.setattr(svc, "warm", lambda: warmed.append("x") or "warming")
    svc.ask(AskRequest.model_validate({"question": "太陽風動壓變大時磁層頂會怎樣？", "scene": scene(page="world", focusId="earth")}))
    assert warmed == [] and svc._model_state == "ready"
