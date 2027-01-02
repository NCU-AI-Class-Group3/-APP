"""公式題的小計算器（Batch K1）：從問題中讀出數值，用固定公式計算，回傳「模型計算」事實。

只辨認少數明確的題型；讀不到完整數值就不計算（回傳空清單），不猜測。計算式、代入值與假設都寫在事實文字裡，
讓回答（規則式或本機模型）引用的每個數字都有出處。常數：CODATA 2018（h、c、e）。
"""

from __future__ import annotations

import math
import re

from app.tutor.physics import AU_KM
from app.tutor.scene import Fact

NUM = r"([+\-−]?\d+(?:\.\d+)?(?:[eE][+\-−]?\d+)?)"
H = 6.62607015e-34  # J·s（CODATA 2018，定義值）
C = 2.99792458e8  # m/s（定義值）
EV = 1.602176634e-19  # J（定義值）
CN = {"兩": 2, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10, "十六": 16, "一百": 100, "百": 100}


def _f(s: str) -> float:
    return float(s.replace("−", "-"))


def _g(x: float, n: int = 3) -> str:
    return f"{x:.{n}g}"


def compute(question: str) -> list[Fact]:
    q = question.replace(" ", "").replace("⊙", "☉").replace("≈", "=").replace("約為", "=")
    q = re.sub(r"(?<=\d),(?=\d{3})", "", q)
    q = q.translate(str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789-"))
    q = re.sub(r"(\d)(?:×|x|\*)10\^?([+\-]?\d+)", r"\1e\2", q)
    low = q.lower()
    out: list[Fact] = []

    # Parker 螺旋角：tanψ = Ωr / v
    m1 = re.search(rf"[Ωω]r[=＝]{NUM}km/s", q)
    m2 = re.search(rf"v[=＝]{NUM}km/s", low)
    if m1 and m2 and _f(m2.group(1)) > 0:
        a, v = _f(m1.group(1)), _f(m2.group(1))
        psi = math.degrees(math.atan2(a, v))
        out.append(Fact("X1", "計算：Parker 螺旋角", f"tan ψ = Ωr / v = {_g(a)} / {_g(v)} = {_g(a / v)}，所以 ψ = {psi:.0f}°（磁場方向與徑向的夾角；假設穩定、徑向等速的太陽風，在黃道面附近）", "model", "parker1958", psi, "deg"))

    # 電漿頻率與電子密度：fp ∝ √ne
    m = re.search(r"(?:ne|電子密度|密度)(?:變成?|為|增為|增加到)?(\d+(?:\.\d+)?|[兩二三四五六七八九十百]+)倍", low)
    if m and re.search(r"fp|電漿頻率|臨界頻率|頻率", low):
        k = CN.get(m.group(1)) or (float(m.group(1)) if re.fullmatch(r"\d+(?:\.\d+)?", m.group(1)) else None)
        if k and k > 0:
            out.append(Fact("X2", "計算：電漿頻率的倍數", f"f_p ∝ √n_e，n_e 變成 {_g(k)} 倍時 f_p 變成 √{_g(k)} = {_g(math.sqrt(k))} 倍（冷電漿、忽略磁場與碰撞）", "model", "codata2018", math.sqrt(k), "1"))

    # 等速傳播時間：t = d / v
    md = re.search(rf"距離(?:為|是|約)?{NUM}km", low)
    mv = re.search(rf"速度(?:為|是|約)?{NUM}km/s", low)
    m_au = re.search(rf"{NUM}(?:au|天文單位)", low)
    if not md and m_au and re.search(r"多久|幾(?:小時|天|分鐘)|時間", low) and not re.search(r"光(?:要|需要|走|行)", low):
        # 「以 800 km/s 走 1 AU 要多久」
        md, mv = m_au, mv or re.search(rf"{NUM}km/s", low)
    if md and mv and _f(mv.group(1)) > 0:
        d, v = _f(md.group(1)) * (AU_KM if md is m_au else 1.0), _f(mv.group(1))
        t = d / v
        out.append(Fact("X3", "計算：等速傳播時間", f"t = d / v = {_g(d)} km ÷ {_g(v)} km/s = {_g(t)} s ≈ {t / 3600:.1f} 小時（約 {t / 86400:.1f} 天）。這是等速假設；實際的 CME 會被太陽風加速或減速，要用阻力模型", "model", "vrsnak2013", t / 3600, "h"))

    # 磁能密度比：u = B²/2μ0
    m = re.search(rf"磁場{NUM}到{NUM}t", low)
    if m and re.search(r"磁能|能量密度", low) and _f(m.group(1)) != 0:
        a, b = _f(m.group(1)), _f(m.group(2))
        out.append(Fact("X4", "計算：磁能密度比", f"u = B²/(2μ₀) ∝ B²，所以 u₂/u₁ = ({_g(b)}/{_g(a)})² = {_g((b / a) ** 2)}（磁場變成 {_g(b / a)} 倍，磁能密度變成 {_g((b / a) ** 2)} 倍；這是儲存的能量密度，不等於能釋放的能量）", "model", "edu:M3", (b / a) ** 2, "1"))

    # 偶極赤道場強：B ∝ r⁻³
    m = re.search(rf"r[=＝]{NUM}r[e_⊕]", low)
    if m and re.search(r"偶極|場強|磁場", low) and _f(m.group(1)) > 0:
        r = _f(m.group(1))
        out.append(Fact("X5", "計算：偶極赤道場強", f"B(r)/B(地表) = (R_E/r)³ = (1/{_g(r)})³ = {_g(r ** -3)}（赤道面、中心偶極近似；只適用內磁層）", "model", "edu:M5", r ** -3, "1"))

    # 質能：E = Δm c²
    m = re.search(rf"質量(?:差|虧損)(?:為|是|約)?{NUM}kg", low)
    if m:
        dm = _f(m.group(1))
        mc = re.search(rf"c[=＝]{NUM}", low)
        c = _f(mc.group(1)) if mc else C
        e = dm * c * c
        out.append(Fact("X6", "計算：質能轉換", f"E = Δm c² = {_g(dm)} kg × ({_g(c)} m/s)² = {_g(e)} J（約 {_g(e / EV / 1e6)} MeV）。Δm 取反應前後的靜質量差；其中一部分能量由微中子帶走", "model", "codata2018", e, "J"))

    # 光子能量：E = hc/λ
    m = re.search(rf"{NUM}(å|埃|nm|奈米)", low)
    if m and re.search(r"光子|能量", low) and _f(m.group(1)) > 0:
        lam = _f(m.group(1)) * (1e-10 if m.group(2) in ("å", "埃") else 1e-9)
        e = H * C / lam
        out.append(Fact("X7", "計算：光子能量", f"E = hc/λ = (6.626×10⁻³⁴ J·s × 2.998×10⁸ m/s) ÷ {_g(lam)} m = {_g(e)} J ≈ {_g(e / EV)} eV（單一光子、真空波長）", "model", "codata2018", e, "J"))

    # AE = AU − AL
    ma = re.search(rf"au[=＝]{NUM}", low)
    ml = re.search(rf"al[=＝]{NUM}", low)
    if ma and ml and "ae" in low:
        au, al = _f(ma.group(1)), _f(ml.group(1))
        out.append(Fact("X8", "計算：AE 指數", f"AE = AU − AL = {_g(au)} − ({_g(al)}) = {_g(au - al)} nT（同一時刻、同一基準下的上、下包絡之差）", "model", "edu:M6", au - al, "nT"))
    return out
