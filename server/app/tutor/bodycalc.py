"""天體物理量的確定性計算（Batch K；純函式，不經語言模型）。

由共用目錄（shared/catalog）的 GM、平均半徑、公轉週期代入教科書公式；目錄沒有所需資料時明說缺什麼，不猜。
- 表面重力 g = GM/R²；逃逸速度 v = √(2GM/R)；平均軌道速率 v = 2πa/T（a 取目錄要素，否則由克卜勒第三定律）。
- 體重換算：同一質量在不同天體的重量 W = m g，並換算成「地球上的體重計會顯示多少公斤」。
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass

from app.tutor.scene import Fact, body_name, catalog

#: 標準重力加速度（CGPM 1901 定義值，m/s²）：體重計以它把力換算成「公斤」
G0 = 9.80665

ESCAPE_Q = re.compile(r"逃逸速度|脫離速度|第二宇宙速度|escape\s*velocity", re.IGNORECASE)
WEIGHT_Q = re.compile(r"(多重|體重|重量|秤)")
GRAVITY_Q = re.compile(r"重力(加速度)?.{0,8}(多少|多大|多強|幾|比|是|呢)|(表面)?重力(加速度)?[？?]?$|surface\s*gravity", re.IGNORECASE)
SPEED_Q = re.compile(r"(公轉|軌道|繞.{0,6}).{0,4}(速度|速率|多快)|orbital\s*speed", re.IGNORECASE)
MOONS_Q = re.compile(r"(幾|多少|哪些|有什麼).{0,3}(顆|個)?.{0,2}衛星|衛星有(幾|哪|多少)")
MASS_KG = re.compile(r"(\d+(?:\.\d+)?)\s*(公斤|kg|千克)", re.IGNORECASE)


@dataclass(frozen=True)
class CalcAnswer:
    ok: bool
    reply: str
    facts: list[Fact]


def _num(body: dict, key: str) -> float | None:
    v = body.get(key)
    return float(v) if isinstance(v, (int, float)) and v > 0 else None


def _surface_note(body: dict) -> str:
    big = float(body.get("meanRadiusKm") or 0) > 20000
    if body.get("kind") == "star" or big:
        return "它沒有固體表面，這裡以平均半徑處計算"
    return "以平均半徑、不計自轉的離心效應計算"


def _missing(body_id: str, what: str) -> CalcAnswer:
    n = body_name(body_id)
    return CalcAnswer(False, f"平台的目錄沒有{n}的{what}，所以算不出這個數值；我不會用猜的。目錄裡有這項資料的天體（例如八大行星、月球、太陽、穀神星、灶神星）可以直接問我。", [])


def moons_of(body_id: str) -> list[str]:
    return [bid for bid, b in catalog().items() if b.get("kind") == "moon" and b.get("parentId") == body_id]


def gravity_ms2(body_id: str) -> float | None:
    b = catalog().get(body_id) or {}
    gm, r = _num(b, "gmKm3S2"), _num(b, "meanRadiusKm")
    return gm / r**2 * 1000 if gm and r else None


def escape_km_s(body_id: str) -> float | None:
    b = catalog().get(body_id) or {}
    gm, r = _num(b, "gmKm3S2"), _num(b, "meanRadiusKm")
    return math.sqrt(2 * gm / r) if gm and r else None


def orbit_speed_km_s(body_id: str) -> tuple[float, float, float] | None:
    """(平均軌道速率 km/s, 半長軸 km, 週期 日)。"""
    b = catalog().get(body_id) or {}
    el = b.get("elements") or {}
    period = _num(b, "orbitalPeriodDays") or _num(el, "periodDays")
    a = _num(el, "semiMajorAxisKm")
    parent = catalog().get(str(b.get("parentId"))) or {}
    gm = _num(parent, "gmKm3S2")
    if not period:
        return None
    t = period * 86400
    if not a:
        if not gm:
            return None
        a = (gm * t * t / (4 * math.pi**2)) ** (1 / 3)
    return 2 * math.pi * a / t, a, period


def wants(q: str) -> str | None:
    if ESCAPE_Q.search(q):
        return "escape"
    if MASS_KG.search(q) and WEIGHT_Q.search(q):
        return "weight"
    if MOONS_Q.search(q):
        return "moons"
    if SPEED_Q.search(q):
        return "speed"
    if GRAVITY_Q.search(q):
        return "gravity"
    return None


def answer(kind: str, body_id: str, q: str) -> CalcAnswer:
    b = catalog().get(body_id) or {}
    n = body_name(body_id)
    if kind == "moons":
        ids = moons_of(body_id)
        if b.get("kind") == "moon":
            return CalcAnswer(True, f"{n}本身就是衛星，平台目錄裡沒有繞它運行的天體。", [Fact("X0", f"{n}的衛星", "目錄中沒有", "catalog", "catalog")])
        if body_id == "sun":
            return CalcAnswer(True, "直接繞太陽運行的是行星、矮行星、小行星與彗星，不叫衛星；想看清單可以在左側天體列表找。", [])
        text = f"平台目錄收錄 {len(ids)} 顆：{'、'.join(body_name(i) for i in ids)}" if ids else "平台目錄沒有收錄它的衛星"
        return CalcAnswer(True, f"{n}：{text}。這是平台收錄的數量，不是目前已知的總數——大行星還有許多小衛星沒有收錄。", [Fact("X0", f"{n}在本平台收錄的衛星", text, "catalog", "catalog", float(len(ids)), "1")])
    if kind == "speed":
        r = orbit_speed_km_s(body_id)
        if r is None:
            return _missing(body_id, "公轉週期或軌道大小") if b.get("parentId") else CalcAnswer(True, f"{n}是太陽系的中心天體，在這個座標系裡沒有繞別的天體公轉。", [])
        v, a, period = r
        f = Fact("X1", f"計算：{n}的平均軌道速率", f"v = 2πa/T = 2π × {a:.4g} km ÷ {period:.6g} 天 = {v:.3g} km/s（繞{body_name(str(b.get('parentId')))}；橢圓軌道上近處較快、遠處較慢，這是平均值）", "model", "catalog", v, "km/s")
        return CalcAnswer(True, f"{n}繞{body_name(str(b.get('parentId')))}的平均軌道速率約 {v:.3g} km/s。算法：{f.text}。", [f])
    g, ve = gravity_ms2(body_id), escape_km_s(body_id)
    if g is None or ve is None:
        return _missing(body_id, "質量（GM）")
    gm, rkm = float(b["gmKm3S2"]), float(b["meanRadiusKm"])
    note = _surface_note(b)
    if kind == "escape":
        f = Fact("X1", f"計算：{n}的逃逸速度", f"v = √(2GM/R) = √(2 × {gm:.4g} km³/s² ÷ {rkm:.5g} km) = {ve:.3g} km/s（{note}；不計大氣阻力）", "model", "catalog", ve, "km/s")
        return CalcAnswer(True, f"{n}的逃逸速度約 {ve:.3g} km/s。算法：{f.text}。", [f])
    fg = Fact("X1", f"計算：{n}的表面重力", f"g = GM/R² = {gm:.4g} km³/s² ÷ ({rkm:.5g} km)² = {g:.3g} m/s²，是地球標準重力的 {g / G0:.3g} 倍（{note}）", "model", "catalog", g, "m/s^2")
    if kind == "gravity":
        return CalcAnswer(True, f"{n}的表面重力約 {g:.3g} m/s²（地球的 {g / G0:.3g} 倍）。算法：{fg.text}。", [fg])
    m = MASS_KG.search(q)
    mass = float(m.group(1)) if m else 60.0
    fw = Fact("X2", f"計算：在{n}上的重量", f"W = m g = {mass:g} kg × {g:.4g} m/s² = {mass * g:.4g} N，相當於地球上的體重計顯示 {mass * g / G0:.3g} kg", "model", "catalog", mass * g, "N")
    return CalcAnswer(True, f"質量 {mass:g} kg 的人在{n}上仍是 {mass:g} kg，但重量變成 {mass * g:.4g} N——體重計會顯示約 {mass * g / G0:.3g} kg。算法：{fg.text}；{fw.text}。", [fg, fw])
