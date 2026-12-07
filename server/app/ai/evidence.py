"""資料不足判定（C）。分數門檻無法區分可答與無答案題（前置研究 §4），因此用詞彙覆蓋規則。

一個段落能支持問題，需同時符合：
1. 主題可辨識：問題提到目錄中的天體時，段落屬於該天體，或為明確提及該天體的概念卡（body_id=None）；
   沒有天體時，主題詞必須出現在段落標題。
2. 屬性詞出現在段落中。
3. 問題中其餘的實質詞彙（扣除天體名、屬性詞、問句虛詞）皆須在段落中被直接命中或由有限雙語對等詞覆蓋——
   「大紅斑」「冥王星」「XYZQ」這類知識庫沒有的詞因此會拒答。
規則刻意偏向拒答（換句話說的問法可能被拒）。規則式與 LLM 路徑共用。封存 test 集未使用。
"""

from __future__ import annotations

import re
from collections.abc import Sequence

from app.rag.glossary import GLOSSARY_ZH_EN, load_body_names_from_catalog
from app.rag.models import REPO_ROOT
from app.schemas import KnowledgePassage

CATALOG_PATH = REPO_ROOT / "shared" / "catalog" / "bodyCatalog.json"
#: 對齊 ChatService.RETRIEVAL_K=5，避免截斷跨語言混合檢索（R@5）之正解
TOP_N = 5

#: 術語表沒有的口語問法（僅保留精準對應，不做寬泛展開以避免引入無關引用）
_COLLOQUIAL: dict[str, str] = {
    "多大": "半徑 直徑 radius diameter",
    "大小": "半徑 直徑 radius diameter",
    "how big": "半徑 直徑 radius diameter",
    "多重": "質量 mass",
    "多遠": "距離 distance",
    "how far": "距離 distance",
    "多熱": "溫度 temperature",
    "多冷": "溫度 temperature",
    "週期": "週期 period",
    "脫離": "脫離速度 escape",
}
_EN_ATTR = {w for v in GLOSSARY_ZH_EN.values() for w in v.split()} | {
    "radius", "mass", "moons", "temperature", "pressure", "magnetic", "ring", "rings", "tilt", "density",
    "gravity", "escape", "eccentricity", "orbit", "period", "rotation", "day", "distance", "speed",
    "definition", "defined", "law", "barycenter", "obliquity", "planet", "unit", "parsec",
    "retrograde", "solar", "sidereal", "global", "axial",
}
#: 本身就是主題（不只是屬性）的詞
_CONCEPT_SUBJECTS = ("天文單位", "秒差距", "矮行星", "行星", "astronomical", "parsec", "planet")

_FILLER_ZH = (
    "請問", "請", "告訴我", "想知道", "我想", "詢問", "介紹", "一下", "什麼是", "是什麼", "什麼", "多少",
    "幾顆", "幾個", "幾天", "幾小時", "多久", "多長", "有沒有", "是不是", "是否", "嗎", "呢", "啊", "的",
    "是", "有", "和", "與", "到", "從", "離", "在", "上", "約", "大約", "平均", "表面", "它", "這顆",
    "那顆", "這個", "星球", "個", "顆", "公里", "公斤", "天", "小時", "度", "定義", "一圈", "要",
    "為什麼", "為何", "比", "一般", "不同", "像是", "短",
)
_FILLER_EN = frozenset(
    "a an the what is are was were of on in to from how many much does do did it its s please tell me about "
    "and or between mean average long take takes approximately surface km kg degrees has have big far why".split()
)

#: 有限跨語言實質詞對等表（僅針對天文領域語意對等詞，絕不含專有名詞或具體數值）
_BILINGUAL_RESIDUAL_EQUIV: dict[str, tuple[str, ...]] = {
    "全球": ("全球", "global"),
    "方向": ("方向", "direction", "retrograde", "逆向"),
    "躺著轉": ("躺著轉", "傾角", "tilt", "obliquity"),
}


def body_aliases() -> dict[str, str]:
    """名稱（中、英小寫）→ bodyId。"""
    names = load_body_names_from_catalog(CATALOG_PATH)
    out: dict[str, str] = {}
    for zh, en in names.items():
        out[zh] = out[en.lower()] = en.lower()
    return out


def _contains(text: str, word: str) -> bool:
    if word.isascii():
        return re.search(rf"(?<![a-z0-9]){re.escape(word)}(?![a-z0-9])", text) is not None
    return word in text


def _matches_residual(text: str, term: str) -> bool:
    candidates = _BILINGUAL_RESIDUAL_EQUIV.get(term, (term,))
    return any(_contains(text, candidate) for candidate in candidates)


def mentioned_bodies(question: str, aliases: dict[str, str]) -> set[str]:
    lowered = question.lower()
    return {body for name, body in aliases.items() if _contains(lowered, name)}


def passages_for_mentioned_bodies(
    question: str, passages: Sequence[KnowledgePassage], aliases: dict[str, str]
) -> list[KnowledgePassage]:
    bodies = mentioned_bodies(question, aliases)
    if not bodies:
        return list(passages)
    relevant = []
    for passage in passages:
        if passage.body_id in bodies:
            relevant.append(passage)
        elif (
            (passage.body_id is None or passage.id.startswith("concept-"))
            and bodies.intersection(mentioned_bodies(f"{passage.title} {passage.text}", aliases))
        ):
            relevant.append(passage)
    return relevant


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


def residual_terms(question: str, aliases: dict[str, str]) -> list[str]:
    """扣掉天體名、屬性詞與問句虛詞後剩下的實質詞彙。"""
    text = question.lower()
    known_zh = {*GLOSSARY_ZH_EN, *_COLLOQUIAL, *_FILLER_ZH, *aliases}
    for word in sorted((w for w in known_zh if not w.isascii()), key=len, reverse=True):
        text = text.replace(word, " ")
    skip = _FILLER_EN | _EN_ATTR | {a for a in aliases if a.isascii()}
    return [t for t in re.findall(r"[a-z0-9]+|[一-鿿]+", text) if t not in skip]


def supporting_passages(
    question: str, passages: Sequence[KnowledgePassage], aliases: dict[str, str]
) -> list[KnowledgePassage]:
    """回傳能支持問題的段落（保持檢索順序）；空清單 = 證據不足。"""
    terms = attribute_terms(question)
    if not terms:
        return []
    bodies = mentioned_bodies(question, aliases)
    residue = residual_terms(question, aliases)
    subjects = [s for s in _CONCEPT_SUBJECTS if _contains(question.lower(), s)] + residue
    names = {b: [n for n, i in aliases.items() if i == b] for b in bodies}

    supported: list[KnowledgePassage] = []
    for p in passages[:TOP_N]:
        title = p.title.lower()
        full = f"{title} {p.text.lower()}"
        if bodies:
            if p.body_id in bodies:
                pass
            elif p.body_id is None and any(_contains(full, n) for b in bodies for n in names[b]):
                pass
            else:
                continue
        elif not any(_contains(title, s) or _matches_residual(title, s) for s in subjects):
            continue
        if any(t in full for t in terms) and all(_matches_residual(full, r) for r in residue):
            supported.append(p)
    # 提到多個天體時，支持段落合起來必須涵蓋每一個
    for body in bodies:
        if not any(
            p.body_id == body or any(_contains(f"{p.title} {p.text}".lower(), n) for n in names[body])
            for p in supported
        ):
            return []
    return supported


def covers_mentioned_bodies(question: str, passages: Sequence[KnowledgePassage], aliases: dict[str, str]) -> bool:
    bodies = mentioned_bodies(question, aliases)
    if not bodies:
        return True
    relevant = passages_for_mentioned_bodies(question, passages, aliases)
    for body in bodies:
        names = [name for name, body_id in aliases.items() if body_id == body]
        if not any(
            p.body_id == body
            or (
                (p.body_id is None or p.id.startswith("concept-"))
                and any(_contains(f"{p.title} {p.text}".lower(), name) for name in names)
            )
            for p in relevant
        ):
            return False
    return True
