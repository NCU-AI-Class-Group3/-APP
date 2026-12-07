"""資料不足判定（C）。分數門檻無法區分可答與無答案題（前置研究 §4），因此用證據規則。

- 規則式回答（沒有模型把關）：`supporting_passages`——天體一致＋屬性詞出現在前 3 名，否則拒答。
- LLM 回答：`covers_mentioned_bodies` 只做天體一致的前置檢查，其餘由模型的 `sufficient`
  與伺服器端引用驗證（app/ai/service.py）決定。

規則只在 dev 集量測過（準確率有限，偏向拒答）；封存 test 集未使用。
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from app.rag.glossary import GLOSSARY_ZH_EN, load_body_names_from_catalog
from app.rag.models import REPO_ROOT
from app.schemas import KnowledgePassage

CATALOG_PATH = REPO_ROOT / "shared" / "catalog" / "bodyCatalog.json"
TOP_N = 3

#: 術語表沒有的口語問法（只補「大小／遠近／冷熱／週期」這類通用說法，不取自評估集）
_COLLOQUIAL: dict[str, str] = {
    "多大": "半徑 直徑 radius diameter",
    "大小": "半徑 直徑 radius diameter",
    "how big": "半徑 直徑 radius diameter",
    "多遠": "距離 distance",
    "how far": "距離 distance",
    "多熱": "溫度 temperature",
    "多冷": "溫度 temperature",
    "週期": "週期 period",
}
_EN_ATTR = {w for v in GLOSSARY_ZH_EN.values() for w in v.split()} | {
    "radius", "mass", "moons", "temperature", "pressure", "magnetic", "ring", "rings", "tilt", "density",
    "gravity", "escape", "eccentricity", "orbit", "period", "rotation", "day", "distance", "speed",
    "definition", "defined", "law", "barycenter", "obliquity", "planet", "unit", "parsec",
}


def body_aliases() -> dict[str, str]:
    """名稱（中、英小寫）→ bodyId。"""
    names = load_body_names_from_catalog(CATALOG_PATH)
    out: dict[str, str] = {}
    for zh, en in names.items():
        out[zh] = out[en.lower()] = en.lower()
    return out


def mentioned_bodies(question: str, aliases: dict[str, str]) -> set[str]:
    lowered = question.lower()
    found: set[str] = set()
    for name in sorted(aliases, key=len, reverse=True):
        pattern = rf"\b{re.escape(name)}\b" if name.isascii() else re.escape(name)
        if re.search(pattern, lowered):
            found.add(aliases[name])
    return found


def attribute_terms(question: str) -> set[str]:
    lowered = question.lower()
    terms: set[str] = set()
    for zh, en in GLOSSARY_ZH_EN.items():
        if zh in question:
            terms.add(zh)
            terms.update(en.split())
    for phrase, expansion in _COLLOQUIAL.items():
        if phrase in lowered:
            terms.update(expansion.split())
    terms.update(w for w in re.findall(r"[a-z]+", lowered) if w in _EN_ATTR)
    return terms


def covers_mentioned_bodies(question: str, passages: Sequence[KnowledgePassage], aliases: dict[str, str]) -> bool:
    bodies = mentioned_bodies(question, aliases)
    return not bodies or any(p.body_id in bodies for p in passages)


def supporting_passages(
    question: str, passages: Sequence[KnowledgePassage], aliases: dict[str, str]
) -> list[KnowledgePassage]:
    """回傳同時符合天體與屬性詞的段落（保持檢索順序）；空清單 = 證據不足。"""
    terms = attribute_terms(question)
    if not terms:
        return []
    bodies = mentioned_bodies(question, aliases)
    return [
        p
        for p in passages[:TOP_N]
        if (not bodies or p.body_id in bodies) and any(t in f"{p.title} {p.text}".lower() for t in terms)
    ]
