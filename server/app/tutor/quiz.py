"""場景練習題（Batch K2；原創、可由後端公式重算，**不是**教師題庫的正式評量）。

- 每題由「模板＋參數」決定；參數取自建題當下的場景快照（事件參數、焦點天體）或種子，
  封進簽章 token。批改時後端只用 token 內的參數重算正解，所以場景繼續播放或切換天體都不會偷換正解。
- 題幹已寫出公式與代入值；答案可自行計算，簽章只是防止參數被改寫（練習用，不防作弊）。
- 提示分三階：方向 → 公式與代入 → 逐步；常見錯誤（單位換算、忘記開根號、方向顛倒）有對應回饋。
- 正解數值只在答對或用完提示後隨解析揭露。
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import random
from dataclasses import dataclass, field
from typing import Any, Callable

from app.assessment.grader import convert, parse_quantity
from app.tutor import physics as ph
from app.tutor.scene import SceneSnapshot, active_run, bz_word, event_model

_SECRET = b"astromap-tutor-practice-v1"  # 練習題防改寫用；不是機密（見檔頭）
REL_TOL = 0.02
#: 事件契約版本：v2＝傳播終點取事件起始時刻的星曆日地距離（事件期間固定），A／B 身分隨快照明示
EVENT_CONTRACT = "event-contract/2"


@dataclass(frozen=True)
class Built:
    prompt: str
    kind: str  # numeric | choice
    unit: str | None = None
    value: float | None = None
    options: tuple[str, ...] = ()
    correct: int | None = None
    hints: tuple[str, ...] = ()
    explanation: str = ""
    #: (判斷函式, 回饋)：常見錯誤
    mistakes: tuple[tuple[Callable[[float], bool], str], ...] = ()
    option_feedback: tuple[str, ...] = ()
    abs_tol: float = 0.0


@dataclass(frozen=True)
class Template:
    id: str
    module_id: str
    concept_id: str
    level: str  # basic | advanced | derivation
    title: str
    page: str | None
    source_ids: tuple[str, ...]
    params: Callable[[SceneSnapshot | None, random.Random], dict[str, float]]
    build: Callable[[dict[str, float]], Built]
    scene_based: bool = False
    needs_event: bool = False
    tags: tuple[str, ...] = field(default_factory=tuple)


def _near(x: float, target: float, tol: float = 0.03) -> bool:
    return abs(x - target) <= tol * abs(target) if target else abs(x) < 1e-9


def _pick(rng: random.Random, values: list[float]) -> float:
    return values[rng.randrange(len(values))]


# ---- 模板 --------------------------------------------------------------------------


def _m1_params(s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    if s is not None and s.focus_id != "sun" and s.focus_sun_distance_km:
        return {"au": round(s.focus_sun_distance_km / ph.AU_KM, 3)}
    return {"au": _pick(rng, [0.387, 0.723, 1.0, 1.524, 5.203, 9.537])}


def _m1_build(p: dict[str, float]) -> Built:
    minutes = p["au"] * ph.AU_KM / ph.C_KM_S / 60
    return Built(
        prompt=f"陽光離開太陽表面後，要多久才能到達距離太陽 {p['au']} AU 的地方？（1 AU = 1.496×10⁸ km，光速 c = 2.998×10⁵ km/s；請以分鐘作答）",
        kind="numeric", unit="min", value=minutes,
        hints=("時間＝距離÷速度；先把 AU 換成公里。", f"距離 = {p['au']} × 1.496×10⁸ km；除以 2.998×10⁵ km/s 得到秒數。", "把秒數再除以 60 換成分鐘。"),
        explanation=f"t = d/c = {p['au']} × 1.496×10⁸ km ÷ 2.998×10⁵ km/s ≈ {minutes * 60:.0f} s ≈ {minutes:.1f} 分鐘。這只是光在太空中飛行的時間；光子從核心擴散到表面另外要十萬年量級。",
        mistakes=((lambda x: _near(x, minutes * 60), "你算出的是秒數；題目要分鐘，請再除以 60（或直接以 s 為單位作答）。"), (lambda x: _near(x, minutes / 60), "你換算成了小時；題目要分鐘。")),
    )


def _m2_params(_s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    return {"t": _pick(rng, [5772.0, 4000.0, 6500.0, 10000.0])}


def _m2_build(p: dict[str, float]) -> Built:
    nm = ph.wien_peak_nm(p["t"])
    return Built(
        prompt=f"把太陽某一層近似成溫度 {p['t']:.0f} K 的黑體，它的熱輻射峰值波長是多少？（Wien 位移律 λ_max = b/T，b = 2.898×10⁻³ m·K；請以 nm 作答）",
        kind="numeric", unit="nm", value=nm,
        hints=("溫度越高，峰值波長越短；直接代 λ_max = b/T。", f"λ_max = 2.898×10⁻³ m·K ÷ {p['t']:.0f} K，得到公尺。", "1 m = 10⁹ nm，把結果乘上 10⁹。"),
        explanation=f"λ_max = 2.898×10⁻³ ÷ {p['t']:.0f} ≈ {nm * 1e-9:.3e} m ≈ {nm:.0f} nm。注意：日冕的極紫外是譜線輻射，不能用黑體峰值來解釋。",
        mistakes=((lambda x: _near(x, nm * 1e-9, 0.05), "你的數值是公尺；請換成 nm（乘 10⁹）或直接寫單位 m。"),),
    )


def _m3_params(_s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    return {"lat": _pick(rng, [0.0, 15.0, 30.0, 45.0, 60.0])}


def _m3_build(p: dict[str, float]) -> Built:
    days = ph.rotation_period_days(p["lat"])
    s2 = math.sin(math.radians(p["lat"])) ** 2
    omega = ph.ROT_A + ph.ROT_B * s2 + ph.ROT_C * s2 * s2
    return Built(
        prompt=f"依 Snodgrass & Ulrich (1990) 的差動自轉剖面 ω(φ) = 14.713 − 2.396 sin²φ − 1.787 sin⁴φ（度／日），太陽緯度 {p['lat']:.0f}° 處的恆星自轉週期是幾天？",
        kind="numeric", unit="day", value=days,
        hints=("先算出該緯度的角速度 ω（度／日），再用 週期 = 360° ÷ ω。", f"sin²({p['lat']:.0f}°) = {s2:.3f}；代入得 ω。", f"ω ≈ {omega:.3f} 度／日；週期 = 360 ÷ ω。"),
        explanation=f"sin²φ = {s2:.3f}，ω = 14.713 − 2.396×{s2:.3f} − 1.787×{s2 * s2:.3f} ≈ {omega:.3f} 度／日，P = 360/ω ≈ {days:.1f} 天。緯度越高轉得越慢，這就是差動自轉。",
        mistakes=((lambda x: _near(x, omega), "你算出的是角速度（度／日）；週期還要用 360 去除。"),),
    )


def _m4_params(s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    v = s.event.params.wind_km_s if s is not None and s.event is not None else _pick(rng, [350.0, 400.0, 500.0, 600.0, 750.0])
    return {"v": float(round(v)), "r": _pick(rng, [1.0, 1.0, 1.524, 5.203]) if s is None or s.event is None else 1.0}


def _m4_build(p: dict[str, float]) -> Built:
    deg = ph.parker_angle_deg(p["r"], p["v"])
    return Built(
        prompt=f"太陽風以 {p['v']:.0f} km/s 等速向外吹，在距太陽 {p['r']} AU 處，Parker 螺旋磁力線與徑向的夾角 ψ 是幾度？（tan ψ = Ω r / v，Ω = 2.865×10⁻⁶ rad/s，1 AU = 1.496×10⁸ km）",
        kind="numeric", unit="deg", value=deg,
        hints=("風越快，磁力線越接近徑向（角度越小）；直接代 tan ψ = Ω r / v。", f"Ω r = 2.865×10⁻⁶ × {p['r']} × 1.496×10⁸ km/s，再除以 {p['v']:.0f} km/s 得到 tan ψ。", "用反正切把 tan ψ 換成角度（度）。"),
        explanation=f"tan ψ = 2.865×10⁻⁶ × {p['r'] * ph.AU_KM:.3e} ÷ {p['v']:.0f} ≈ {math.tan(math.radians(deg)):.3f}，ψ ≈ {deg:.1f}°。",
        mistakes=((lambda x: _near(x, 90 - deg), "你給的是與切向的夾角；題目問與徑向的夾角（90° − 你的答案）。"), (lambda x: _near(x, math.radians(deg), 0.03), "你的數值是弧度；請換成度，或寫上單位 rad。")),
    )


def _event_or_default(s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    """事件題的參數。有對照實驗時鎖住 A、B 各自的 Bz 與「建題時畫面套用哪一組」；A、B 的身分不因目前顯示哪一組而交換。

    `ab`：1＝取材自進行中的 A／B 對照（bz_a、bz_b 為兩組原值，`cur`：0＝畫面是 A、1＝畫面是 B）；
    0＝只有單一情境（bz 為目前情境，另一組是題目假設的對照值，題幹不稱它為 A／B）。
    """
    # 沒有掃過地球的事件不拿來出「抵達地球」的題（那些數值沒有作用在地球上）：改出變式題
    if s is not None and s.event is not None and s.event.hits_earth:
        e = s.event.params
        m = event_model(e, s.event.t_s, s.event.earth_distance_rsun)
        base = {"n": e.density_cm3, "v": float(round(m.arrival_speed_km_s)), "bz": e.bz_nt, "v0": e.v0_km_s, "w": e.wind_km_s}
        c = s.comparison
        if c is not None:
            base.update({"ab": 1.0, "bz_a": c.a.params.bz_nt, "bz_b": c.b.params.bz_nt, "cur": 1.0 if active_run(c, s.event) == "b" else 0.0})
        return base
    return {"n": _pick(rng, [5.0, 10.0, 20.0, 30.0]), "v": _pick(rng, [400.0, 500.0, 650.0, 800.0]), "bz": _pick(rng, [-12.0, -5.0, 3.0, 8.0]), "v0": 1200.0, "w": 400.0, "var": 1.0}


def _m5_build(p: dict[str, float]) -> Built:
    dp = ph.dynamic_pressure_npa(p["n"], p["v"])
    return Built(
        prompt=("（變式題：數字與你的實驗不同。）" if p.get("var") else "") + f"太陽風抵達地球時質子數密度 n = {p['n']:.0f} cm⁻³、速度 v = {p['v']:.0f} km/s" + ("（你的對照實驗裡情境 A 與 B 的密度、速度相同，這一題兩組答案一樣）" if p.get("ab") else "") + "。它的動壓 P = m_p n v² 是多少 nPa？（m_p = 1.673×10⁻²⁷ kg）",
        kind="numeric", unit="npa", value=dp,
        hints=("全部換成 SI 單位再代入：n 用 m⁻³、v 用 m/s，算出來是 Pa。", f"n = {p['n']:.0f}×10⁶ m⁻³；v = {p['v']:.0f}×10³ m/s。", "1 Pa = 10⁹ nPa；最後乘上 10⁹。"),
        explanation=f"P = 1.673×10⁻²⁷ × {p['n']:.0f}×10⁶ × ({p['v']:.0f}×10³)² ≈ {dp * 1e-9:.3e} Pa ≈ {dp:.2f} nPa。動壓越大，磁層頂被推得越靠近地球（距離約正比於 P 的 −1/6 次方）。",
        mistakes=((lambda x: _near(x, dp * 1e-9, 0.05), "你的數值是 Pa；請換成 nPa（乘 10⁹）或直接寫單位 Pa。"), (lambda x: _near(x, dp / 1e6, 0.05), "密度的 cm⁻³ 要換成 m⁻³（乘 10⁶）。")),
    )


def _m5b_build(p: dict[str, float]) -> Built:
    dp = ph.dynamic_pressure_npa(p["n"], p["v"])
    r0 = ph.shue_standoff_re(p["bz"], dp)
    return Built(
        prompt=f"太陽風動壓 P = {dp:.2f} nPa、IMF Bz = {p['bz']:.0f} nT。依 Shue (1998)：r0 = [10.22 + 1.29 tanh(0.184 (Bz + 8.14))] × P^(−1/6.6)，磁層頂日下點距離是幾個地球半徑（R_E）？（無因次倍數，直接寫數字）",
        kind="numeric", unit="1", value=r0,
        hints=("分兩部分算：方括號裡的 Bz 修正，以及動壓的 −1/6.6 次方。", f"tanh(0.184 × ({p['bz']:.0f} + 8.14)) = {math.tanh(0.184 * (p['bz'] + 8.14)):.3f}。", f"P^(−1/6.6) = {dp ** (-1 / 6.6):.3f}；兩部分相乘。"),
        explanation=f"方括號 = 10.22 + 1.29 × {math.tanh(0.184 * (p['bz'] + 8.14)):.3f} = {10.22 + 1.29 * math.tanh(0.184 * (p['bz'] + 8.14)):.2f}；乘上 {dp ** (-1 / 6.6):.3f} 得 r0 ≈ {r0:.2f} R_E。這是擬合觀測的經驗式，極端條件屬外推。",
    )


def _m5c_params(_s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    return {"L": _pick(rng, [2.0, 3.0, 4.0, 5.0, 6.6])}


def _m5c_build(p: dict[str, float]) -> Built:
    lat = ph.invariant_latitude_deg(p["L"])
    return Built(
        prompt=f"在偶極磁場中，L = {p['L']} 的磁力線會在哪個磁緯度碰到地表？（不變緯度 Λ 滿足 cos²Λ = 1/L；請以度作答）",
        kind="numeric", unit="deg", value=lat,
        hints=("L 越大，磁力線落地的緯度越高。", f"cos Λ = √(1/{p['L']}) = {math.sqrt(1 / p['L']):.3f}。", "用反餘弦求 Λ。"),
        explanation=f"cos Λ = {math.sqrt(1 / p['L']):.3f}，Λ ≈ {lat:.1f}°。所以沿著 L 值大的磁力線走，會到高緯極區——極光橢圓對應 L 約 6 以上。",
        mistakes=((lambda x: _near(x, math.degrees(math.acos(1 / p["L"]))), "要先開根號：cos²Λ = 1/L，所以 cos Λ = √(1/L)。"), (lambda x: _near(x, 90 - lat), "你給的是餘緯（從極點量起）；題目問緯度。")),
    )


def _m6_build(p: dict[str, float]) -> Built:
    if p.get("ab"):
        # 取材自進行中的對照：A 是原情境、B 是對照情境，與畫面目前顯示哪一組無關
        bz_a, bz_b = p["bz_a"], p["bz_b"]
        shown = "B" if p.get("cur") else "A"
        setup = f"你剛才的對照實驗裡，情境 A（原情境）的 IMF Bz = {bz_a:+.0f} nT，情境 B（對照）的 Bz = {bz_b:+.0f} nT；兩次 CME 以相同的速度（{p['v']:.0f} km/s）與密度（{p['n']:.0f} cm⁻³）抵達地球，其他條件完全相同（建題時畫面顯示的是情境 {shown}）。"
        name_a, name_b = "情境 A", "情境 B"
    else:
        bz_a = p["bz"]
        bz_b = 8.0 if bz_a <= 0 else -12.0
        if p.get("var"):
            setup = f"（變式題：數字與你的實驗不同。）甲、乙兩次 CME 以相同的速度（{p['v']:.0f} km/s）與密度（{p['n']:.0f} cm⁻³）抵達地球。甲的 IMF Bz = {bz_a:+.0f} nT，乙的 Bz = {bz_b:+.0f} nT，其他條件完全相同。"
            name_a, name_b = "甲", "乙"
        else:
            setup = f"目前情境的 CME 以 {p['v']:.0f} km/s、密度 {p['n']:.0f} cm⁻³ 抵達地球，IMF Bz = {bz_a:+.0f} nT。假設另有一次條件完全相同、只有 Bz 換成 {bz_b:+.0f} nT 的 CME（這一組是題目的假設，不是你做過的對照）。"
            name_a, name_b = "目前情境", "假設的那一次"
    south, north = (name_a, name_b) if bz_a < bz_b else (name_b, name_a)
    lo, hi = min(bz_a, bz_b), max(bz_a, bz_b)
    return Built(
        prompt=f"{setup}下列哪一項敘述正確？",
        kind="choice",
        options=("兩次的動壓相同，但 Bz 較偏南的那一次能量較易進入磁層、極光較強", "Bz 較偏北的那一次極光較強，因為北向磁場與地球磁場同向會加強磁層", "兩次的極光一樣強，因為速度和密度相同", "Bz 較偏南的那一次動壓比較大，所以磁層被壓得比較扁，極光才比較強"),
        correct=0,
        hints=("想想哪些量決定動壓（P = m_p n v²），哪些量決定能量能不能進入磁層。", "日側的地球磁場指向北；什麼方向的行星際磁場能和它重聯？", "動壓只看 n 和 v；Bz 南向時發生日側磁重聯。"),
        explanation=f"動壓只由密度與速度決定，兩次相同。差別在 Bz：{south}（{lo:+.0f} nT，{bz_word(lo)}）比{north}（{hi:+.0f} nT，{bz_word(hi)}）偏南，" + ("與日側地球磁場反平行，磁重聯有效、能量輸入大；北向的那一次耦合弱。" if lo < 0 else "但兩次都不是南向，耦合都弱，只是相對而言偏南的那一次略強。") + "這就是「CME 抵達不等於磁暴」。",
        option_feedback=("", "方向反了：日側地球磁場指向北，要「反向」（南向）的行星際磁場才容易重聯。", "速度與密度只決定動壓（壓縮程度）；能量能否進入磁層還要看 Bz 方向。", "動壓 P = m_p n v² 不含磁場，兩次動壓相同；差別來自磁重聯而不是壓縮。"),
    )


def _m6b_params(_s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    return {"kp": _pick(rng, [5.0, 6.0, 7.0, 8.0, 9.0])}


def _m6b_build(p: dict[str, float]) -> Built:
    g = int(p["kp"]) - 4
    opts = tuple(f"G{i}" for i in range(1, 6))
    return Built(
        prompt=f"NOAA 的地磁暴 G 尺度由 Kp 指數決定。Kp = {p['kp']:.0f} 對應哪一級？",
        kind="choice", options=opts, correct=g - 1,
        hints=("G 尺度共五級，從 Kp = 5 開始。", "Kp 每增加 1，G 等級加 1。", f"G 等級 = Kp − 4。"),
        explanation=f"Kp 5、6、7、8、9 分別對應 G1–G5，所以 Kp = {p['kp']:.0f} 是 G{g}。G 尺度只描述地磁擾動，不能由閃焰等級（R）或質子事件（S）推算。",
        option_feedback=tuple("" if i == g - 1 else "對照表：Kp 5→G1、6→G2、7→G3、8→G4、9→G5。" for i in range(5)),
    )


def _m7_params(_s: SceneSnapshot | None, rng: random.Random) -> dict[str, float]:
    return {"ne": _pick(rng, [1e11, 2.5e11, 5e11, 1e12, 2e12])}


def _m7_build(p: dict[str, float]) -> Built:
    mhz = ph.plasma_frequency_mhz(p["ne"])
    return Built(
        prompt=f"電離層 F2 層峰值電子密度 N_e = {p['ne']:.1e} m⁻³。垂直向上發射的電波，頻率低於多少 MHz 會被反射回地面？（電漿頻率 f_p ≈ 8.98 √N_e Hz）",
        kind="numeric", unit="mhz", value=mhz,
        hints=("臨界頻率就是峰值密度對應的電漿頻率。", f"√({p['ne']:.1e}) = {math.sqrt(p['ne']):.3e}；乘上 8.98 得到 Hz。", "1 MHz = 10⁶ Hz。"),
        explanation=f"f_p = 8.98 × {math.sqrt(p['ne']):.3e} ≈ {mhz * 1e6:.3e} Hz ≈ {mhz:.1f} MHz。頻率更高的電波會穿透電離層；夜間電子密度下降，臨界頻率也跟著下降。",
        mistakes=((lambda x: _near(x, mhz * 1e6, 0.05), "你的數值是 Hz；請換成 MHz（除以 10⁶）或直接寫單位 Hz。"), (lambda x: _near(x, 8.98 * p["ne"] / 1e6, 0.05), "別忘了開根號：f_p 正比於 √N_e，不是 N_e。")),
    )


def _m8_build(p: dict[str, float]) -> Built:
    hours = (ph.AU_KM - ph.DBM_R0_RSUN * ph.RSUN_KM) / p["v0"] / 3600
    dbm_s, _ = ph.dbm_arrival(p["v0"], p["w"], 0.5e-7)
    return Built(
        prompt=f"一個 CME 在 20 R☉ 處的速度是 {p['v0']:.0f} km/s。若它一路「不減速」，從 20 R☉ 到 1 AU 要幾小時？（1 AU = 1.496×10⁸ km，R☉ = 6.957×10⁵ km）",
        kind="numeric", unit="h", value=hours,
        hints=("等速運動：時間＝距離÷速度。距離要扣掉起點的 20 R☉。", f"距離 = 1.496×10⁸ − 20×6.957×10⁵ km；除以 {p['v0']:.0f} km/s 得到秒。", "把秒除以 3600 換成小時。"),
        explanation=f"t = (1.496×10⁸ − 1.391×10⁷) km ÷ {p['v0']:.0f} km/s ≈ {hours * 3600:.0f} s ≈ {hours:.1f} h。實際上比背景太陽風（{p['w']:.0f} km/s）快的 CME 會被拖慢：阻力模型（γ = 0.5×10⁻⁷ km⁻¹）給出約 {dbm_s / 3600:.1f} h，所以等速估計是下限。",
        mistakes=((lambda x: _near(x, hours * 3600), "你算出的是秒；請換成小時（除以 3600）或直接寫單位 s。"), (lambda x: _near(x, ph.AU_KM / p["v0"] / 3600), "記得扣掉起點：CME 是從 20 R☉ 出發，不是從日心。（差約 9%）"), (lambda x: _near(x, hours / 24), "你換算成了天；題目要小時（或寫單位 day）。")),
    )


def _m8b_build(p: dict[str, float]) -> Built:
    return Built(
        prompt="同一個活動區先發生閃焰，接著拋出一個朝向地球的 CME。下列關於「抵達地球的時間」哪一項正確？",
        kind="choice",
        options=("閃焰的 X 射線約 8 分鐘就到；CME 的電漿要一到數天才到", "閃焰和 CME 同時抵達，因為它們同時發生", "CME 比閃焰的光早到，因為 CME 有動量", "兩者都要一到數天，因為都得穿過太陽風"),
        correct=0,
        hints=("閃焰送出的是什麼？CME 送出的又是什麼？", "光以光速前進；電漿雲的速度是每秒數百到兩三千公里。", "1 AU ÷ 光速 ≈ 500 秒；1 AU ÷ 1000 km/s ≈ 1.7 天。"),
        explanation="閃焰是電磁輻射，以光速前進，約 8 分鐘到地球，立刻影響日照面的電離層。CME 是帶磁場的電漿，速度數百到兩三千 km/s，要一到數天，抵達後才可能壓縮磁層、引發磁暴。兩者是不同的路徑與時間尺度。",
        option_feedback=("", "它們幾乎同時「發生」，但傳播速度差了幾百倍。", "沒有任何有質量的東西能比光快。", "電磁輻射不受太陽風影響，以光速直達。"),
    )


def _tpl(tid: str, module: str, concept: str, level: str, title: str, page: str | None, sources: tuple[str, ...], params: Callable[..., dict[str, float]], build: Callable[[dict[str, float]], Built], **kw: Any) -> Template:
    return Template(tid, module, concept, level, title, page, sources, params, build, **kw)


TEMPLATES: tuple[Template, ...] = (
    _tpl("m1-light-time", "M1", "K-interior", "basic", "光行時間", "interior", ("codata2018",), _m1_params, _m1_build, scene_based=True),
    _tpl("m2-wien", "M2", "K-bands", "advanced", "Wien 位移律", "solar-lab", ("edu:M2",), _m2_params, _m2_build),
    _tpl("m3-rotation", "M3", "K-cycle", "advanced", "差動自轉週期", "solar-lab", ("snodgrassUlrich1990",), _m3_params, _m3_build),
    _tpl("m4-parker-angle", "M4", "K-parker", "advanced", "Parker 螺旋角", "solar-wind", ("parker1958",), _m4_params, _m4_build, scene_based=True),
    _tpl("m5-pressure", "M5", "K-standoff", "advanced", "太陽風動壓", "magnetosphere", ("shue1998",), _event_or_default, _m5_build, scene_based=True),
    _tpl("m5-standoff", "M5", "K-standoff", "derivation", "磁層頂日下點（Shue）", "magnetosphere", ("shue1998",), _event_or_default, _m5b_build, scene_based=True),
    _tpl("m5-lshell", "M5", "K-lshell", "advanced", "L 殼與不變緯度", "magnetosphere", ("edu:M5",), _m5c_params, _m5c_build),
    _tpl("m6-bz", "M6", "K-bz", "basic", "Bz 方向與極光", "space-weather", ("edu:M6", "obrienMcPherron2000"), _event_or_default, _m6_build, scene_based=True),
    _tpl("m6-gscale", "M6", "K-flare-cme", "basic", "Kp 與 G 尺度", "space-weather", ("noaaScales",), _m6b_params, _m6b_build),
    _tpl("m7-plasma", "M7", "K-iono", "advanced", "臨界頻率", "aurora-ionosphere", ("edu:M7",), _m7_params, _m7_build),
    _tpl("m8-transit", "M8", "K-dbm", "basic", "CME 傳播時間", "space-weather", ("vrsnak2013",), _event_or_default, _m8_build, scene_based=True),
    _tpl("m8-flare-cme", "M8", "K-flare-cme", "basic", "閃焰與 CME 的時間差", "space-weather", ("noaaScales", "edu:M8"), lambda _s, _r: {}, _m8b_build),
)
_BY_ID = {t.id: t for t in TEMPLATES}
_LEVEL_RANK = {"basic": 0, "advanced": 1, "derivation": 2}


def choose(scene: SceneSnapshot | None, module_id: str | None, level: str, exclude: list[str], rng: random.Random, concept_id: str | None = None) -> Template:
    pool = list(TEMPLATES)
    if concept_id:
        same = [t for t in pool if t.concept_id == concept_id]
        pool = same or pool
    if module_id and not concept_id:
        same = [t for t in pool if t.module_id == module_id]
        pool = same or pool
        if scene is not None and scene.event is not None:
            # 畫面上有進行中的事件：同一模組內先出取材自事件的題目（換一題時才輪到獨立題）
            based = [t for t in pool if t.scene_based and t.id not in exclude]
            pool = based or pool
    if scene is not None and not module_id and not concept_id:
        # 依場景：有事件 → 事件相關模組；否則依頁面
        page_module = {"interior": "M1", "solar-lab": "M2", "sunspots": "M3", "solar-wind": "M4", "magnetosphere": "M5", "space-weather": "M8", "aurora-ionosphere": "M7"}.get(scene.page)
        if scene.comparison is not None:
            pool = [t for t in pool if t.id == "m6-bz"] or pool
        elif scene.event is not None:
            pool = [t for t in pool if t.module_id in ("M5", "M6", "M8") and t.scene_based] or pool
        elif page_module:
            pool = [t for t in pool if t.module_id == page_module] or pool
        elif scene.focus_id != "sun":
            pool = [t for t in pool if t.id == "m1-light-time"] or pool
    rank = _LEVEL_RANK.get(level, 0)
    fit = [t for t in pool if _LEVEL_RANK[t.level] <= rank] or pool
    fresh = [t for t in fit if t.id not in exclude] or fit
    return fresh[rng.randrange(len(fresh))]


# ---- token -------------------------------------------------------------------------


def make_token(template_id: str, params: dict[str, float], stamp: dict[str, Any]) -> str:
    body = base64.urlsafe_b64encode(json.dumps({"t": template_id, "p": params, "s": stamp}, separators=(",", ":"), sort_keys=True).encode()).decode().rstrip("=")
    sig = hmac.new(_SECRET, body.encode(), hashlib.sha256).hexdigest()[:24]
    return f"{body}.{sig}"


def read_token(token: str) -> tuple[Template, dict[str, float], dict[str, Any]] | None:
    try:
        body, sig = token.rsplit(".", 1)
        if not hmac.compare_digest(sig, hmac.new(_SECRET, body.encode(), hashlib.sha256).hexdigest()[:24]):
            return None
        data = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        tpl = _BY_ID.get(data["t"])
        params = {str(k): float(v) for k, v in data["p"].items()}
        if tpl is None or not all(math.isfinite(v) for v in params.values()):
            return None
        return tpl, params, dict(data.get("s") or {})
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


# ---- 批改 --------------------------------------------------------------------------


@dataclass(frozen=True)
class Graded:
    result: str  # correct | incorrect | unit_missing | unit_mismatch | unparseable
    feedback: str
    hint: str | None
    reveal: bool
    explanation: str | None
    correct_text: str | None


UNIT_LABEL = {"min": "分鐘", "nm": "nm", "day": "天", "deg": "度", "npa": "nPa", "1": "（無單位）", "mhz": "MHz", "h": "小時"}


def grade(tpl: Template, params: dict[str, float], answer: str, attempt: int) -> Graded:
    b = tpl.build(params)
    n_hints = len(b.hints)
    attempt = max(1, min(attempt, 9))
    reveal_after = attempt > n_hints

    def wrong(feedback: str, result: str = "incorrect") -> Graded:
        hint = b.hints[min(attempt, n_hints) - 1] if not reveal_after and n_hints else None
        return Graded(result, feedback, hint, reveal_after, b.explanation if reveal_after else None, _correct_text(b) if reveal_after else None)

    if b.kind == "choice":
        try:
            idx = int(answer.strip())
        except ValueError:
            idx = next((i for i, o in enumerate(b.options) if o == answer.strip()), -1)
        if idx < 0 or idx >= len(b.options):
            return Graded("unparseable", "請選擇其中一個選項。", None, False, None, None)
        if idx == b.correct:
            return Graded("correct", "答對了。", None, True, b.explanation, _correct_text(b))
        return wrong(b.option_feedback[idx] if idx < len(b.option_feedback) and b.option_feedback[idx] else "這個選項不正確。")

    parsed = parse_quantity(answer)
    if parsed is None:
        return Graded("unparseable", "讀不到數值。請以「數值 單位」作答，例如 8.3 min 或 1.2e3。", None, False, None, None)
    value, unit = parsed
    assert b.value is not None and b.unit is not None
    tol = max(REL_TOL * abs(b.value), b.abs_tol, 1e-9)
    if unit is None:
        if abs(value - b.value) <= tol:
            return Graded("correct", f"數值正確（單位 {UNIT_LABEL.get(b.unit, b.unit)}）。作答時記得寫上單位。" if b.unit != "1" else "答對了。", None, True, b.explanation, _correct_text(b))
        converted = value
    else:
        if unit == b.unit:
            converted = value
        else:
            c = convert(value, unit, b.unit)
            if c is None:
                return wrong(f"單位「{unit}」和題目要求的量（{UNIT_LABEL.get(b.unit, b.unit)}）不是同一種物理量。", "unit_mismatch")
            converted = c
    if abs(converted - b.value) <= tol:
        return Graded("correct", "答對了，數值在容許誤差（2%）內。", None, True, b.explanation, _correct_text(b))
    if b.value != 0 and _near(converted, -b.value, REL_TOL):
        return wrong("數值大小對了，但正負號相反；請檢查方向的定義。")
    for test, msg in b.mistakes:
        if msg and test(converted):
            return wrong(msg)
    ratio = abs(converted / b.value) if b.value else 0
    if ratio > 0 and abs(math.log10(ratio) - round(math.log10(ratio))) < 0.01 and round(math.log10(ratio)) != 0:
        return wrong(f"數字的有效位數對了，但差了 10 的 {round(math.log10(ratio)):+d} 次方；請檢查單位換算。")
    return wrong("數值超出容許誤差（2%）。" + ("比正確值大。" if converted > b.value else "比正確值小。"))


def _correct_text(b: Built) -> str:
    if b.kind == "choice" and b.correct is not None:
        return b.options[b.correct]
    assert b.value is not None
    return f"{b.value:.3g} {UNIT_LABEL.get(b.unit or '1', b.unit or '')}".strip()
