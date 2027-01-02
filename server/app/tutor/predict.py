"""「如果……會怎樣」的預測題（Batch K；確定性，不執行任何操作）。

使用者要的是預測而不是改實驗：由題目讀出「哪個條件、從多少改成多少」，用同一套模型各算一次再比較。
讀不到明確的條件就回傳 None，交給一般問答；沒有指定數值的方向（南向／北向）用目前事件的大小或明示的示範值。
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.tutor import physics as ph
from app.tutor.scene import EventParams, Fact, SceneSnapshot, _n, bz_word, event_model

HYPO = re.compile(r"如果|假如|假設|若|要是|倘若|預測|猜猜|會怎(麼)?(樣|變)|what\s*if", re.IGNORECASE)
NUM = r"([+\-−]?\d+(?:\.\d+)?)"
#: (參數, 關鍵字, 名稱, 單位, 允許範圍)
PARAMS = (
    ("bz_nt", re.compile(r"bz|南北向|行星際磁場|imf", re.IGNORECASE), "IMF Bz", "nT", (-50.0, 50.0)),
    ("v0_km_s", re.compile(r"初速|初始速度|cme.{0,4}(速度|快)", re.IGNORECASE), "CME 初速", "km/s", (250.0, 3500.0)),
    ("wind_km_s", re.compile(r"風速|背景.{0,4}速|太陽風.{0,4}(速度|快)"), "背景太陽風速", "km/s", (250.0, 900.0)),
    ("density_cm3", re.compile(r"密度"), "太陽風數密度", "cm⁻³", (1.0, 100.0)),
)
DEFAULT = EventParams(v0KmS=1000, windKmS=400, gammaE7=0.5, halfWidthDeg=40, densityCm3=10, bzNt=5)


@dataclass(frozen=True)
class Prediction:
    reply: str
    facts: list[Fact]
    used: list[str]
    key: str
    value: float


def _f(s: str) -> float:
    return float(s.replace("−", "-"))


def _target(q: str, key: str, cur: EventParams) -> tuple[float, float] | None:
    """(原值, 新值)；讀不出方向或數值回傳 None。"""
    now = float(getattr(cur, key))
    # 「由／從 X 改成 Y」：原值與新值都由題目決定
    parts = re.split(r"改成|改為|變成|變為|轉成|轉為|轉向|換成|增加到|提高到|降到|減到|設成|調到|調成", q, maxsplit=1)
    if len(parts) < 2:
        m = re.search(r"(加倍|兩倍|2\s*倍|減半|一半)", q)
        if m and key != "bz_nt":
            return now, now * (0.5 if m.group(1) in ("減半", "一半") else 2.0)
        if key == "bz_nt":
            mag = abs(now) or 5.0
            if re.search(r"(是|為|向|轉)?南向", q) and not re.search(r"北向", q):
                return (now, -mag) if now > 0 else (mag, -mag)
            if re.search(r"北向", q) and not re.search(r"南向", q):
                return (now, mag) if now < 0 else (-mag, mag)
        return None
    before, after = parts
    if key == "bz_nt":
        mag = abs(now) or 5.0
        num = re.search(NUM, after)
        val = _f(num.group(1)) if num else None
        if re.search(r"南向|向南", after):
            new = -abs(val if val is not None else mag)
        elif re.search(r"北向|向北", after):
            new = abs(val if val is not None else mag)
        elif val is not None:
            new = val
        else:
            return None
        old = now
        bnum = re.search(NUM + r"\s*nt", before, re.IGNORECASE)
        if re.search(r"北向|向北", before):
            old = abs(_f(bnum.group(1)) if bnum else mag)
        elif re.search(r"南向|向南", before):
            old = -abs(_f(bnum.group(1)) if bnum else mag)
        elif bnum:
            old = _f(bnum.group(1))
        return old, new
    if re.search(r"兩倍|2\s*倍|一倍", after):
        return now, now * 2
    num = re.search(NUM, after)
    return (now, _f(num.group(1))) if num else None


def predict(q: str, s: SceneSnapshot) -> Prediction | None:
    if not HYPO.search(q):
        return None
    has_event = s.event is not None and s.event.hits_earth
    cur = s.event.params if s.event is not None and has_event else DEFAULT
    earth = s.event.earth_distance_rsun if s.event is not None and has_event else None
    for key, pat, name, unit, (lo, hi) in PARAMS:
        if not pat.search(q):
            continue
        t = _target(q, key, cur)
        if t is None:
            continue
        old, new = t
        if not (lo <= new <= hi) or old == new:
            return None
        break
    else:
        return None
    alias = {"bz_nt": "bzNt", "v0_km_s": "v0KmS", "wind_km_s": "windKmS", "density_cm3": "densityCm3"}[key]
    pa, pb = cur.model_copy(update={key: old}), cur.model_copy(update={key: new})
    ma, mb = event_model(pa, 50.0, earth), event_model(pb, 50.0, earth)
    d = mb.storm_standoff_re - ma.storm_standoff_re
    base = "目前這次事件的設定" if has_event else f"示範條件（數密度 {_n(cur.density_cm3, 0)} cm⁻³、初速 {_n(cur.v0_km_s, 0)} km/s、背景風速 {_n(cur.wind_km_s, 0)} km/s；目前沒有會到達地球的事件，這些是我假設的）"

    def show(v: float) -> str:
        return f"{v:+.0f} nT（{bz_word(v)}）" if key == "bz_nt" else f"{_n(v, 0)} {unit}"

    def shift(a: float, b: float, unit_: str, digits: int = 2) -> str:
        return f"{_n(a, digits)} {unit_}（不變）" if _n(a, digits) == _n(b, digits) else f"{_n(a, digits)} → {_n(b, digits)} {unit_}"

    facts = [
        Fact("P1", "預測的假設條件", f"以{base}為底，只把 {name} 由 {show(old)} 改成 {show(new)}，其他不變；這是假想情境，實驗與畫面都沒有更動", "assumption"),
        Fact("P2", "改變前後的模型結果", f"抵達並穩定後的磁層頂日下點（Shue 1998）：{_n(ma.storm_standoff_re)} → {_n(mb.storm_standoff_re)} R_E（{'向內縮' if d < 0 else '向外移'} {_n(abs(d))} R_E）；動壓 {shift(ma.storm_dp_npa, mb.storm_dp_npa, 'nPa')}；傳播時間 {shift(ma.transit_h, mb.transit_h, '小時', 1)}", "model", "shue1998", mb.storm_standoff_re, "R_E"),
    ]
    if key == "bz_nt":
        if new < 0 <= old:
            why = "Bz 轉為南向後，與地球日側磁場方向相反，日側磁重聯較容易發生：太陽風能量較容易進入磁層，磁尾儲存與釋放的能量增加，極光通常變亮並往低緯擴張，地磁活動較可能增強"
        elif new >= 0 > old:
            why = "Bz 轉為北向後，日側磁重聯減弱：能量較難進入磁層，即使動壓不變，極光與地磁活動通常也會減弱"
        else:
            why = "Bz 方向不變、只改變強度：" + ("越偏南，重聯與能量輸入越強" if new < old else "越偏北，能量輸入越弱")
        tail = "壓縮主要由動壓決定，所以磁層頂只移動一點；變化較大的是能量耦合。"
    else:
        why = "動壓 P ∝ n v²：" + ("動壓變大，磁層頂被壓得更靠近地球" if mb.storm_dp_npa > ma.storm_dp_npa else "動壓變小，磁層頂往外退")
        tail = "極光是否增強仍主要取決於 Bz 的方向，不是只看壓縮。"
    facts.append(Fact("P3", "原因（概念）", why, "concept", "edu:M6"))
    facts.append(Fact("PL", "預測的限制", "這是經驗式與一維模型的條件式推估，不是預報；不輸出 Kp／Dst，也不保證真實事件如此", "limit"))
    reply = f"我只做預測，沒有更動實驗。預測：{why}。{facts[1].text}。{tail}前提：{facts[0].text}。這是教學模型的推估，不是預報；想驗證的話，可以按下面的對照建議，確認後才會執行。"
    return Prediction(reply, facts, ["P3", "P2", "P1", "PL"], alias, new)
