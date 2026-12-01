"""距離／質量／時間單位換算。內部科學標準：長度 km、速度 km/s、質量 kg、時間 s 或 d（明確標示）。

展示比例（scene units）不在此模組處理：科學數值絕不預先縮放，由 3D 端（B）在渲染層自行映射。
"""
from __future__ import annotations

from .constants import AU_KM, LIGHT_YEAR_KM, PARSEC_KM, DAY_S

# 長度單位 → km
_LENGTH_TO_KM = {
    "m": 1e-3,
    "km": 1.0,
    "au": AU_KM,
    "ly": LIGHT_YEAR_KM,
    "pc": PARSEC_KM,
    # 系外行星資料常用
    # 註：Exoplanet Archive 內部採用的換算常數未在 Phase 0 驗證，這裡一律用 IAU 名目值並在輸出標示
    "R_earth": 6_378.1,     # IAU 2015 B3 nominal equatorial Earth radius
    "R_jup": 71_492.0,      # IAU 2015 B3 nominal equatorial Jupiter radius
    "R_sun": 695_700.0,     # IAU 2015 B3 nominal solar radius
}

# 質量單位 → kg，經由 IAU 2015 B3 nominal GM 與 CODATA G 推導（見 docs/03_COMPUTATION.md）
_GM_NOMINAL_M3_S2 = {
    "M_earth": 3.986_004e14,
    "M_jup": 1.266_865_3e17,
    "M_sun": 1.327_124_4e20,
}

# 時間單位 → s
_TIME_TO_S = {"s": 1.0, "min": 60.0, "h": 3600.0, "d": DAY_S, "yr": 365.25 * DAY_S}


class UnitError(ValueError):
    pass


def convert_length(value: float, from_unit: str, to_unit: str) -> float:
    try:
        return value * _LENGTH_TO_KM[from_unit] / _LENGTH_TO_KM[to_unit]
    except KeyError as e:
        raise UnitError(f"unsupported length unit: {e.args[0]}") from None


def convert_time(value: float, from_unit: str, to_unit: str) -> float:
    try:
        return value * _TIME_TO_S[from_unit] / _TIME_TO_S[to_unit]
    except KeyError as e:
        raise UnitError(f"unsupported time unit: {e.args[0]}") from None


def mass_to_kg(value: float, unit: str, g_si: float | None = None) -> float:
    from .constants import G_SI

    g = g_si or G_SI
    if unit == "kg":
        return value
    if unit not in _GM_NOMINAL_M3_S2:
        raise UnitError(f"unsupported mass unit: {unit}")
    return value * _GM_NOMINAL_M3_S2[unit] / g


def gm_km3_s2_to_mass_kg(gm_km3_s2: float, g_si: float | None = None) -> float:
    """GM（km³/s²，SPICE/Horizons 慣用）→ 質量 kg。精度受 G 的不確定度（~2.2e-5）限制。"""
    from .constants import G_SI

    return gm_km3_s2 * 1e9 / (g_si or G_SI)


def surface_gravity_m_s2(gm_km3_s2: float, radius_km: float) -> float:
    """非旋轉球體表面重力 g = GM / R²（m/s²），未含自轉離心與扁率修正。"""
    return gm_km3_s2 * 1e9 / (radius_km * 1e3) ** 2
