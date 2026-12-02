"""近似軌道模型（Keplerian）——依 JPL SSD「Approximate Positions of the Planets」(Standish & Williams 1992) 公式。

⚠ 精度等級：approximate_model。只適合視覺展示、教學、離線降級；
   不得標示為高精度星曆。JPL 公布的 1800–2050 AD 名目誤差見 docs/03_COMPUTATION.md。
輸出：日心、J2000 平黃道（ECLIPJ2000）直角座標，單位 au。
"""
from __future__ import annotations

import json
import math
from pathlib import Path

from .constants import J2000_JD_TT

ELEMENTS_FILE = Path(__file__).resolve().parents[1] / "data" / "samples" / "jpl_approx_elements_table1.json"


def solve_kepler(mean_anomaly_rad: float, e: float, tol: float = 1e-12, max_iter: int = 50) -> float:
    """解 Kepler 方程式 M = E − e sin E（牛頓法），回傳 E（rad）。只支援橢圓 0 ≤ e < 1。"""
    if not 0.0 <= e < 1.0:
        raise ValueError(f"eccentricity out of elliptic range: {e}")
    m = math.remainder(mean_anomaly_rad, 2 * math.pi)
    ecc_anom = m + e * math.sin(m) if e < 0.8 else math.pi * (1 if m >= 0 else -1)
    for _ in range(max_iter):
        f = ecc_anom - e * math.sin(ecc_anom) - m
        d = f / (1 - e * math.cos(ecc_anom))
        ecc_anom -= d
        if abs(d) < tol:
            return ecc_anom
    raise RuntimeError("Kepler solver did not converge")


def elements_to_ecliptic_position(a: float, e: float, inc_deg: float, mean_long_deg: float,
                                  long_peri_deg: float, long_node_deg: float) -> tuple[float, float, float]:
    """由 (a, e, I, L, ϖ, Ω) 計算日心黃道直角座標（與 a 同單位）。"""
    omega = math.radians(long_peri_deg - long_node_deg)  # 近日點幅角 ω
    node = math.radians(long_node_deg)
    inc = math.radians(inc_deg)
    m = math.radians(mean_long_deg - long_peri_deg)
    ecc_anom = solve_kepler(m, e)
    xp = a * (math.cos(ecc_anom) - e)
    yp = a * math.sqrt(1 - e * e) * math.sin(ecc_anom)
    co, so = math.cos(omega), math.sin(omega)
    cn, sn = math.cos(node), math.sin(node)
    ci, si = math.cos(inc), math.sin(inc)
    x = (co * cn - so * sn * ci) * xp + (-so * cn - co * sn * ci) * yp
    y = (co * sn + so * cn * ci) * xp + (-so * sn + co * cn * ci) * yp
    z = (so * si) * xp + (co * si) * yp
    return x, y, z


def load_table1(path: Path = ELEMENTS_FILE) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def approx_heliocentric_ecliptic_au(body: str, jd_tdb: float, table: dict | None = None) -> tuple[float, float, float]:
    """以 Table 1（1800–2050 AD）計算指定行星日心黃道位置（au）。body: mercury…neptune 或 emb。"""
    table = table or load_table1()
    rows = table["elements"]
    if body not in rows:
        raise KeyError(f"no approximate elements for {body!r}")
    lo, hi = table["valid_jd_tdb_range"]
    if not lo <= jd_tdb <= hi:
        raise ValueError(f"JD {jd_tdb} outside Table 1 validity {lo}–{hi}; use Horizons or Table 2a")
    r = rows[body]
    t = (jd_tdb - J2000_JD_TT) / 36525.0
    val = {k: r[k][0] + r[k][1] * t for k in ("a", "e", "I", "L", "long_peri", "long_node")}
    return elements_to_ecliptic_position(val["a"], val["e"], val["I"], val["L"], val["long_peri"], val["long_node"])


def orbital_period_days(a_au: float, gm_sun_km3_s2: float) -> float:
    """兩體 Kepler 第三定律週期（忽略行星質量）。GM_sun 應由 gm_de440.tpc（BODY10_GM）讀入，不在程式中寫死。"""
    from .constants import AU_KM, DAY_S

    a_km = a_au * AU_KM
    return 2 * math.pi * math.sqrt(a_km ** 3 / gm_sun_km3_s2) / DAY_S
