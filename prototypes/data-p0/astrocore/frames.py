"""參考座標系轉換。

支援：
- ICRF（≈ J2000 平赤道，Horizons 'FRAME'/ICRF，NAIF 'J2000' 與 ICRF 差 < 0.1″ 等級的框架偏差，此處視為相同並在文件中註明）
- ECLIPJ2000：J2000 平黃道與平春分點，黃赤交角 84381.448″（IAU 1976）——Horizons REF_PLANE=ECLIPTIC 與 NAIF ECLIPJ2000 相同定義
- 直角座標 ↔ 球座標（RA/Dec 或黃經/黃緯）
- 日心 ↔ 質心平移
"""
from __future__ import annotations

import math
from typing import Sequence

from .constants import OBLIQUITY_J2000_ARCSEC

Vec3 = tuple[float, float, float]

_EPS = math.radians(OBLIQUITY_J2000_ARCSEC / 3600.0)
_CE, _SE = math.cos(_EPS), math.sin(_EPS)


def icrf_to_eclipj2000(v: Sequence[float]) -> Vec3:
    x, y, z = v
    return (x, _CE * y + _SE * z, -_SE * y + _CE * z)


def eclipj2000_to_icrf(v: Sequence[float]) -> Vec3:
    x, y, z = v
    return (x, _CE * y - _SE * z, _SE * y + _CE * z)


def cartesian_to_spherical(v: Sequence[float]) -> tuple[float, float, float]:
    """回傳 (r, 經度 deg [0,360), 緯度 deg)。赤道座標時即 (r, RA, Dec)。"""
    x, y, z = v
    r = math.sqrt(x * x + y * y + z * z)
    lon = math.degrees(math.atan2(y, x)) % 360.0
    lat = math.degrees(math.asin(z / r)) if r else 0.0
    return r, lon, lat


def spherical_to_cartesian(r: float, lon_deg: float, lat_deg: float) -> Vec3:
    lo, la = math.radians(lon_deg), math.radians(lat_deg)
    return (r * math.cos(la) * math.cos(lo), r * math.cos(la) * math.sin(lo), r * math.sin(la))


def translate(v: Sequence[float], origin_offset: Sequence[float]) -> Vec3:
    """平移原點：v_new = v − offset（例：日心 = 質心 − 太陽質心位置）。"""
    return (v[0] - origin_offset[0], v[1] - origin_offset[1], v[2] - origin_offset[2])


def angular_separation_arcsec(a: Sequence[float], b: Sequence[float]) -> float:
    """兩方向向量夾角（″），用 atan2 形式避免小角度失準。"""
    cx = a[1] * b[2] - a[2] * b[1]
    cy = a[2] * b[0] - a[0] * b[2]
    cz = a[0] * b[1] - a[1] * b[0]
    cross = math.sqrt(cx * cx + cy * cy + cz * cz)
    dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    return math.degrees(math.atan2(cross, dot)) * 3600.0


def norm(v: Sequence[float]) -> float:
    return math.sqrt(sum(c * c for c in v))
