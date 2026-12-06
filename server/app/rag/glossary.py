"""跨語言天文術語表與天體中英名稱對照。

設計來源：NASA NSSDC Planetary Fact Sheet 欄位名稱、概念卡主題詞與太陽系天體目錄，
不取自評估集題目。
"""

from __future__ import annotations

import json
from pathlib import Path

#: NSSDC Planetary Fact Sheet 欄位與常見中文說法（含概念卡主題詞）
GLOSSARY_ZH_EN: dict[str, str] = {
    "質量": "mass",
    "多重": "mass",
    "直徑": "diameter",
    "半徑": "radius",
    "密度": "density",
    "重力": "gravity",
    "脫離速度": "escape velocity",
    "逃逸速度": "escape velocity",
    "自轉": "rotation",
    "一天": "day",
    "距離": "distance",
    "近日點": "perihelion closest",
    "最近": "closest perihelion",
    "遠日點": "aphelion farthest",
    "最遠": "farthest aphelion",
    "公轉": "orbital period orbit",
    "軌道速度": "orbital speed",
    "速度": "speed velocity",
    "軌道傾角": "inclination",
    "離心率": "eccentricity",
    "傾角": "tilt obliquity",
    "自轉軸": "axis tilt obliquity",
    "溫度": "temperature",
    "大氣壓力": "surface pressure",
    "氣壓": "surface pressure",
    "衛星": "moons",
    "光環": "ring system",
    "環": "ring",
    "磁場": "magnetic field",
    "天文單位": "astronomical unit",
    "秒差距": "parsec",
    "矮行星": "dwarf planet",
    "行星": "planet",
}

#: 預設 10 個太陽系天體中英對照（待 shared/catalog/bodyCatalog.json 定案後可直接載入取代）
DEFAULT_BODY_NAMES_ZH_EN: dict[str, str] = {
    "太陽": "Sun",
    "水星": "Mercury",
    "金星": "Venus",
    "地球": "Earth",
    "火星": "Mars",
    "木星": "Jupiter",
    "土星": "Saturn",
    "天王星": "Uranus",
    "海王星": "Neptune",
    "月球": "Moon",
}


def load_body_names_from_catalog(catalog_path: Path) -> dict[str, str]:
    """從天體目錄 JSON（含 bodies[].name.zhTW / en）讀取中英對照表。"""
    payload = json.loads(Path(catalog_path).read_text(encoding="utf-8"))
    return {
        b["name"]["zhTW"]: b["name"]["en"]
        for b in payload.get("bodies", [])
        if isinstance(b.get("name"), dict) and "zhTW" in b["name"] and "en" in b["name"]
    }
