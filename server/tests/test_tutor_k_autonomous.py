"""K 主線（自主開發輪）：預測題、天體物理量計算、合稱距離、多步驟句的指代、模型回答的宣稱查核。

全部走規則式（沒有 Ollama、沒有 Gemini 金鑰、雲端關閉）；**不是**語言模型的語義評估。
"""

from __future__ import annotations

import math

import pytest

from app.ai.fallback import FallbackChain
from app.tutor import bodycalc
from app.tutor.scene import EventParams, Fact, catalog, event_model
from app.tutor.service import CLAIM, mislabels_catalog, to_traditional
from tests.test_tutor_el1700 import AU, PARAMS, ask, scene

EVENT = {"id": "e1", "tS": 20.0, "playing": False, "params": {**PARAMS, "bzNt": 8}, "earthDistanceRsun": 215.0}
PREDICT = "先不要改實驗，請預測如果 IMF Bz 由北向改成南向，磁層可能如何變化。"


def test_chain_is_rules_only_in_tests():
    assert FallbackChain is not None
    r = ask(PREDICT, scene("earth"))
    assert r["mode"] == "rules" and r["model"]["provider"] == "rules"


def test_prediction_answers_the_question_and_does_not_claim_to_change_anything():
    r = ask(PREDICT, scene("earth", event=EVENT))
    assert r["status"] == "answered"
    assert "沒有更動實驗" in r["reply"] and "不是預報" in r["reply"]
    for word in ("南向", "重聯", "能量", "極光"):
        assert word in r["reply"]
    # 數值與同一套模型一致：只有 Bz 不同
    p = {**PARAMS, "bzNt": 8}
    a = event_model(EventParams(**p), 50, 215.0)
    b = event_model(EventParams(**{**p, "bzNt": -8}), 50, 215.0)
    assert f"{a.storm_standoff_re:.2f} → {b.storm_standoff_re:.2f} R_E" in r["reply"]
    assert b.storm_standoff_re < a.storm_standoff_re and a.storm_dp_npa == b.storm_dp_npa
    # 只給「對照」建議（前端仍要預覽與確認），不會直接改參數
    assert [x["type"] for x in r["suggestions"]][:1] == ["compare"] and r["suggestions"][0]["value"] == -8
    kinds = {f["id"]: f["kind"] for f in r["facts"]}
    assert kinds["P1"] == "assumption" and kinds["P2"] == "model" and kinds["PL"] == "limit"


def test_prediction_without_event_states_its_own_assumptions():
    r = ask(PREDICT, scene("mars"))
    assert "我假設的" in r["reply"] and "compare" not in [x["type"] for x in r["suggestions"]]


@pytest.mark.parametrize(
    ("q", "expect"),
    [
        ("如果把密度改成 40，磁層頂會怎樣？", "更靠近地球"),
        ("假設 CME 初速變成 2000 km/s，磁層會怎麼變？", "更靠近地球"),
        ("如果 Bz 由南向改成北向，極光會怎麼變？", "重聯減弱"),
        ("如果 Bz 從 -5 nT 改成 -20 nT，磁層會怎樣？", "越偏南"),
        ("如果太陽風密度減半，磁層頂會怎麼變？", "往外退"),
    ],
)
def test_prediction_directions(q, expect):
    r = ask(q, scene("earth", event=EVENT))
    assert r["status"] == "answered" and expect in r["reply"], r["reply"]
    assert "沒有更動實驗" in r["reply"]


def test_prediction_out_of_range_is_not_computed():
    r = ask("如果 Bz 改成 -900 nT，磁層會怎樣？", scene("earth", event=EVENT))
    assert "-900" not in r["reply"]


def test_scale_switch_does_not_change_physical_sun_earth_distance():
    """焦點不在地球時，「日地距離」仍是地球到太陽，不是目前觀察的天體。"""
    q = "我剛剛切換了真實尺度，現在的物理日地距離有改變嗎？"
    replies = [ask(q, scene("europa", scaleMode=m)) for m in ("real", "display")]
    for r in replies:
        assert r["reply"].startswith("沒有改變") and r["resolvedBodyId"] == "earth"
        assert "0.9838 AU" in r["reply"] and "模擬時間" in r["reply"]
    assert replies[0]["reply"] == replies[1]["reply"]


def test_pair_terms():
    assert "0.9838 AU" in ask("日地距離是多少？", scene("jupiter"))["reply"]
    r = ask("地月距離現在是多少？", scene("jupiter"))
    assert r["resolvedBodyId"] == "moon" and "384,400 km" in r["reply"]


def test_multi_step_sentence_pronoun_follows_the_destination():
    r = ask("帶我去木衛二，告訴我它繞誰運行，再帶我去母行星，最後回到原本的位置。", scene("earth"))
    assert r["resolvedBodyId"] == "europa" and "繞木星運行" in r["reply"]


def test_body_physics_against_reference_values():
    # NASA NSSDC Planetary Fact Sheet：地球 9.80 m/s²（含自轉修正約 9.78–9.82）、11.19 km/s、29.78 km/s；月球 1.62、2.38
    assert bodycalc.gravity_ms2("earth") == pytest.approx(9.82, abs=0.03)
    assert bodycalc.gravity_ms2("moon") == pytest.approx(1.62, abs=0.01)
    assert bodycalc.gravity_ms2("mars") == pytest.approx(3.73, abs=0.03)
    assert bodycalc.escape_km_s("earth") == pytest.approx(11.19, abs=0.02)
    assert bodycalc.escape_km_s("moon") == pytest.approx(2.38, abs=0.01)
    assert bodycalc.orbit_speed_km_s("earth")[0] == pytest.approx(29.78, abs=0.05)
    assert bodycalc.orbit_speed_km_s("europa")[0] == pytest.approx(13.74, abs=0.05)


def test_weight_and_missing_mass():
    r = ask("60 公斤的人在月球上多重？", scene("earth"))
    assert r["resolvedBodyId"] == "moon" and "97.45 N" in r["reply"] and "9.94 kg" in r["reply"]
    r = ask("木衛二的逃逸速度是多少？", scene("earth"))
    assert r["status"] == "insufficient" and "沒有" in r["reply"] and "km/s" not in r["reply"]


def test_moon_count_is_labelled_as_platform_catalog():
    r = ask("土星有幾顆衛星？", scene("earth"))
    n = len(bodycalc.moons_of("saturn"))
    assert f"收錄 {n} 顆" in r["reply"] and "不是目前已知的總數" in r["reply"]


@pytest.mark.parametrize("bid", [b for b in catalog() if b != "sun"])
def test_every_catalog_body_is_understood_by_name_and_id(bid):
    zh = catalog()[bid]["name"]["zhTW"]
    for name in dict.fromkeys([zh, *zh.replace("）", "").split("（"), catalog()[bid]["name"]["en"]]):
        r = ask(f"{name}繞誰運行？", scene("earth"))
        assert r["resolvedBodyId"] == bid, name


def test_cause_question_without_material_is_insufficient_not_padded():
    r = ask("火星為什麼是紅色？", scene("earth"))
    assert r["status"] == "insufficient" and "極光" not in r["reply"]


def test_uniform_travel_time_over_au():
    r = ask("以 800 km/s 走 1 AU 要多久？", scene("earth"))
    assert f"{AU / 800 / 3600:.1f} 小時" in r["reply"] and math.isfinite(AU)


@pytest.mark.parametrize("text", ["我已經切換到木衛二。", "已經切換到觀察木衛二。", "我無法真正帶你去母行星。", "正在飛往木星。", "我沒辦法操作相機。", "我會幫你切換到木星。"])
def test_model_claims_about_operations_are_rejected(text):
    assert CLAIM.search(text)


@pytest.mark.parametrize("text", ["木衛二繞木星運行。", "太陽風把能量帶到地球。", "CME 已抵達地球，磁層正在響應。", "地球的自轉週期約 23.93 小時。"])
def test_ordinary_explanations_are_not_rejected(text):
    assert not CLAIM.search(text)


def test_catalog_value_called_assumption_is_rejected():
    facts = [Fact("B4", "地球的自轉週期", "23.93 小時", "catalog"), Fact("E5", "假設", "數密度 20 cm⁻³", "assumption")]
    assert mislabels_catalog("地球的自轉週期是 23.93 小時，這是假設值。", facts)
    assert not mislabels_catalog("數密度 20 cm⁻³ 是假設值。自轉週期是 23.93 小時。", facts)
    assert to_traditional("那里的温度") == "那裡的溫度"
