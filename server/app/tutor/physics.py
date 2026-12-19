"""助教後端可重算的教學模型（Batch K1；純函式）。

與前端 `web/src/science` 使用相同的公式與常數，讓後端能以場景快照的「參數」重算結果，
不必信任前端送來的讀值。全部是教學用簡化模型：
- DBM：Vršnak et al. (2013) 阻力模型（常數 γ、w，一維）。
- 磁層頂：Shue et al. (1998) 經驗式。
- 動壓：P = m_p n v²（只計質子）。
常數來源：CODATA 2018、IAU 2012 B2（AU）、IAU 2015 B3（R☉）。
"""

from __future__ import annotations

import math

PROTON_MASS_KG = 1.67262192369e-27  # CODATA 2018
RSUN_KM = 6.957e5  # IAU 2015 B3 標稱太陽半徑
AU_KM = 1.495978707e8  # IAU 2012 B2
AU_RSUN = AU_KM / RSUN_KM
C_KM_S = 299792.458  # SI 定義值
EARTH_RADIUS_KM = 6371.2  # IGRF 慣用參考半徑
SUN_SIDEREAL_OMEGA_RAD_S = 2.865e-6  # 赤道恆星自轉約 25.38 日（Carrington 恆星週期）
WIEN_B_M_K = 2.897771955e-3  # CODATA 2018
#: Snodgrass & Ulrich (1990) 光球 Doppler 自轉剖面（deg/day）
ROT_A, ROT_B, ROT_C = 14.713, -2.396, -1.787

#: 與前端 eventSim.ts 相同的動畫時間規劃（秒）
EVENT_LAUNCH_S = 6.0
EVENT_TRANSIT_S = 22.0
EVENT_DURATION_S = 70.0
#: 抵達後（磁層響應段）1 動畫秒對應的物理秒數；與前端 magnetoSim.ts 的 MAG_TIME_COMPRESSION 相同
MAG_TIME_COMPRESSION = 30.0
DBM_R0_RSUN = 20.0
QUIET_DENSITY_CM3 = 5.0
QUIET_BZ_NT = 2.0


def dbm_speed_km_s(v0: float, wind: float, gamma_per_km: float, t_s: float) -> float:
    dv = v0 - wind
    return wind + dv / (1 + gamma_per_km * abs(dv) * t_s)


def dbm_distance_km(v0: float, wind: float, gamma_per_km: float, t_s: float, r0_rsun: float = DBM_R0_RSUN) -> float:
    dv = v0 - wind
    s = 1.0 if dv >= 0 else -1.0
    return r0_rsun * RSUN_KM + wind * t_s + (s / gamma_per_km) * math.log(1 + gamma_per_km * abs(dv) * t_s)


def dbm_arrival(v0: float, wind: float, gamma_per_km: float, target_km: float = AU_KM, r0_rsun: float = DBM_R0_RSUN) -> tuple[float, float]:
    """回傳 (傳播秒數, 到達速度 km/s)；二分法（r(t) 單調遞增）。"""
    lo, hi = 0.0, 3600.0
    while dbm_distance_km(v0, wind, gamma_per_km, hi, r0_rsun) < target_km:
        hi *= 2
        if hi > 1e8:
            raise ValueError("DBM did not reach target")
    for _ in range(100):
        mid = 0.5 * (lo + hi)
        if dbm_distance_km(v0, wind, gamma_per_km, mid, r0_rsun) < target_km:
            lo = mid
        else:
            hi = mid
    t = 0.5 * (lo + hi)
    return t, dbm_speed_km_s(v0, wind, gamma_per_km, t)


def dynamic_pressure_npa(density_cm3: float, speed_km_s: float) -> float:
    return PROTON_MASS_KG * density_cm3 * 1e6 * (speed_km_s * 1e3) ** 2 * 1e9


def shue_standoff_re(bz_nt: float, dp_npa: float) -> float:
    return (10.22 + 1.29 * math.tanh(0.184 * (bz_nt + 8.14))) * dp_npa ** (-1 / 6.6)


def parker_angle_deg(radius_au: float, speed_km_s: float) -> float:
    return math.degrees(math.atan(SUN_SIDEREAL_OMEGA_RAD_S * radius_au * AU_KM / speed_km_s))


def rotation_period_days(lat_deg: float) -> float:
    s2 = math.sin(math.radians(lat_deg)) ** 2
    return 360.0 / (ROT_A + ROT_B * s2 + ROT_C * s2 * s2)


def plasma_frequency_mhz(ne_m3: float) -> float:
    """f_p ≈ 8.98 √N_e（Hz，N_e 以 m⁻³ 計）。"""
    return 8.98 * math.sqrt(ne_m3) / 1e6


def invariant_latitude_deg(l_shell: float) -> float:
    return math.degrees(math.acos(math.sqrt(1.0 / l_shell)))


def wien_peak_nm(temperature_k: float) -> float:
    return WIEN_B_M_K / temperature_k * 1e9
