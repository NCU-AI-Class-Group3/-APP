"""天文常數。每個常數附上定義來源；「exact」表示依定義為精確值。"""

# IAU 2012 Resolution B2：天文單位定義為精確值
AU_KM = 149_597_870.7  # km, exact

# SI 定義：光速
C_KM_S = 299_792.458  # km/s, exact

# IAU：儒略年 = 365.25 日，1 日 = 86400 SI 秒
JULIAN_YEAR_DAYS = 365.25
DAY_S = 86_400.0
JULIAN_YEAR_S = JULIAN_YEAR_DAYS * DAY_S

# IAU 定義：光年 = c × 儒略年（精確值 9 460 730 472 580.8 km）
LIGHT_YEAR_KM = C_KM_S * JULIAN_YEAR_S

# IAU 2015 Resolution B2：秒差距 = 648000/π au（精確值）
import math as _math

PARSEC_KM = (648_000.0 / _math.pi) * AU_KM

# CODATA 2018 recommended value（CODATA 2022 未變更）
G_SI = 6.674_30e-11  # m^3 kg^-1 s^-2, 相對不確定度 2.2e-5

# J2000.0 曆元
J2000_JD_TT = 2_451_545.0  # 2000-01-01 12:00:00 TT

# IAU 1976 J2000 平黃赤交角（JPL Horizons 的 ECLIPJ2000 / NAIF ECLIPJ2000 採用此值）
OBLIQUITY_J2000_ARCSEC = 84_381.448

# TT − TAI 定義值
TT_MINUS_TAI_S = 32.184
