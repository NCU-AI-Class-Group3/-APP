"""時間尺度：UTC → TAI → TT → TDB 與儒略日。

這是「輕量、無外部依賴」的實作，供前後端（可移植為 TypeScript）使用；
測試中以 Astropy/ERFA（IAU SOFA 演算法）作為參考值驗證。

限制：
- 閏秒表只到最後一次已知閏秒（2017-01-01，TAI−UTC = 37 s）。若 IERS 公告新閏秒，必須更新 LEAP_SECONDS。
- 1972 年以前 UTC 採用橡皮秒，本模組不支援（拋出 ValueError）。
- TDB−TT 使用簡化週期項（振幅 1.657 ms），誤差約數十微秒，遠小於任何展示需求，但不等同 SPICE/ERFA 完整模型。
"""
from __future__ import annotations

import math
from datetime import datetime, timezone

from .constants import J2000_JD_TT, TT_MINUS_TAI_S, DAY_S

# (生效 UTC 日期, TAI−UTC 秒)；來源：IERS Bulletin C / NAIF naif0012.tls
LEAP_SECONDS: list[tuple[tuple[int, int, int], int]] = [
    ((1972, 1, 1), 10), ((1972, 7, 1), 11), ((1973, 1, 1), 12), ((1974, 1, 1), 13),
    ((1975, 1, 1), 14), ((1976, 1, 1), 15), ((1977, 1, 1), 16), ((1978, 1, 1), 17),
    ((1979, 1, 1), 18), ((1980, 1, 1), 19), ((1981, 7, 1), 20), ((1982, 7, 1), 21),
    ((1983, 7, 1), 22), ((1985, 7, 1), 23), ((1988, 1, 1), 24), ((1990, 1, 1), 25),
    ((1991, 1, 1), 26), ((1992, 7, 1), 27), ((1993, 7, 1), 28), ((1994, 7, 1), 29),
    ((1996, 1, 1), 30), ((1997, 7, 1), 31), ((1999, 1, 1), 32), ((2006, 1, 1), 33),
    ((2009, 1, 1), 34), ((2012, 7, 1), 35), ((2015, 7, 1), 36), ((2017, 1, 1), 37),
]


def calendar_to_jd(year: int, month: int, day: int, hour: int = 0, minute: int = 0,
                   second: float = 0.0) -> float:
    """格里曆日期 → 儒略日（Meeus, Astronomical Algorithms, ch.7）。不判斷時間尺度。"""
    if month <= 2:
        year -= 1
        month += 12
    a = year // 100
    b = 2 - a + a // 4
    day_frac = day + (hour + minute / 60 + second / 3600) / 24
    return (math.floor(365.25 * (year + 4716)) + math.floor(30.6001 * (month + 1))
            + day_frac + b - 1524.5)


def jd_to_calendar(jd: float) -> tuple[int, int, int, float]:
    """儒略日 → (年, 月, 日, 當日小數)。Meeus ch.7。"""
    jd5 = jd + 0.5
    z = math.floor(jd5)
    f = jd5 - z
    alpha = math.floor((z - 1867216.25) / 36524.25)
    a = z + 1 + alpha - alpha // 4
    b = a + 1524
    c = math.floor((b - 122.1) / 365.25)
    d = math.floor(365.25 * c)
    e = math.floor((b - d) / 30.6001)
    day = b - d - math.floor(30.6001 * e)
    month = e - 1 if e < 14 else e - 13
    year = c - 4716 if month > 2 else c - 4715
    return int(year), int(month), int(day), f


def tai_minus_utc(dt_utc: datetime) -> int:
    d = (dt_utc.year, dt_utc.month, dt_utc.day)
    if d < LEAP_SECONDS[0][0]:
        raise ValueError("UTC before 1972-01-01 is not supported (rubber-second era)")
    value = LEAP_SECONDS[0][1]
    for start, offset in LEAP_SECONDS:
        if d >= start:
            value = offset
        else:
            break
    return value


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        raise ValueError("datetime must be timezone-aware (UTC)")
    return dt.astimezone(timezone.utc)


def utc_to_jd_utc(dt: datetime) -> float:
    dt = _as_utc(dt)
    return calendar_to_jd(dt.year, dt.month, dt.day, dt.hour, dt.minute,
                          dt.second + dt.microsecond * 1e-6)


def utc_to_jd_tt(dt: datetime) -> float:
    dt = _as_utc(dt)
    offset_s = tai_minus_utc(dt) + TT_MINUS_TAI_S
    return utc_to_jd_utc(dt) + offset_s / DAY_S


def tdb_minus_tt_s(jd_tt: float) -> float:
    """TDB − TT（秒），簡化模型：0.001657 sin g + 0.000014 sin 2g（USNO Circular 179 / Explanatory Suppl.）。"""
    g = math.radians(357.53 + 0.98560028 * (jd_tt - J2000_JD_TT))
    return 0.001657 * math.sin(g) + 0.000014 * math.sin(2 * g)


def utc_to_jd_tdb(dt: datetime) -> float:
    jd_tt = utc_to_jd_tt(dt)
    return jd_tt + tdb_minus_tt_s(jd_tt) / DAY_S


def julian_centuries_tdb(jd_tdb: float) -> float:
    return (jd_tdb - J2000_JD_TT) / 36525.0


def time_record(dt: datetime) -> dict:
    """產生共用資料結構中的 Epoch 物件。"""
    dt = _as_utc(dt)
    return {
        "utc_iso": dt.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z",
        "jd_utc": utc_to_jd_utc(dt),
        "jd_tt": utc_to_jd_tt(dt),
        "jd_tdb": utc_to_jd_tdb(dt),
        "time_scale_note": "jd_tdb is the canonical epoch for ephemeris states",
    }
