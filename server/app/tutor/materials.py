"""公開教材檢索（Batch K1）：讀取前端同一份白名單教材（`web/src/spacelab/education/data/content.json`）。

只含詞彙、公式、模組概念與迷思；**不含**題庫答案、評分規準或評估集（那些從不在這個檔案裡）。
檢索是關鍵字（ASCII 單字＋中文雙字組）重疊計分；找不到就回空清單，不生成內容。
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

_CONTENT = Path(__file__).resolve().parents[3] / "web" / "src" / "spacelab" / "education" / "data" / "content.json"


@dataclass(frozen=True)
class Material:
    id: str
    kind: str  # term | equation | concept | misconception | level
    module_id: str
    title: str
    text: str
    source_ids: tuple[str, ...]


def tokens(q: str) -> set[str]:
    s = q.lower()
    out = set(re.findall(r"[a-z0-9α-ωΑ-Ω]{2,}", s))
    for seg in re.sub(r"[^一-鿿]", " ", s).split():
        out.update(seg[i : i + 2] for i in range(len(seg) - 1))
    return out


@cache
def load_materials() -> tuple[Material, ...]:
    try:
        d = json.loads(_CONTENT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ()
    out: list[Material] = []
    for t in d.get("glossary", []):
        out.append(Material(f"edu:{t['id']}", "term", t["module_id"], f"{t['zh']}（{t['en']}）", t["definition"], tuple(t.get("source_ids", []))))
    for e in d.get("equations", []):
        vars_ = "；".join(f"{v['symbol']}：{v['description']}（{v['unit']}）" for v in e.get("variables", []))
        out.append(Material(f"edu:{e['id']}", "equation", e["module_id"], f"公式 {e['display']}", f"{e['derivation']} 變數：{vars_}。假設：{'；'.join(e.get('assumptions', []))}", tuple(e.get("source_ids", []))))
    for m in d.get("modules", []):
        src = tuple(m.get("source_ids", []))
        for i, c in enumerate(m.get("core_concepts", [])):
            out.append(Material(f"edu:{m['id']}-C{i + 1}", "concept", m["id"], f"{m['id']} {m['title']}", c, src))
        for i, mis in enumerate(m.get("misconceptions", [])):
            out.append(Material(f"edu:{m['id']}-X{i + 1}", "misconception", m["id"], f"常見迷思：「{mis['claim']}」", f"更正：{mis['correction']}", src))
        for lv in m.get("levels", []):
            out.append(Material(f"edu:{m['id']}-L-{lv['level']}", f"level:{lv['level']}", m["id"], f"{m['id']} {m['title']}（{lv['level']}）", lv["text"], src))
    return tuple(out)


def search(query: str, *, k: int = 4, level: str = "basic", module_id: str | None = None) -> list[Material]:
    toks = tokens(query)
    if not toks:
        return []
    ql = query.lower()
    scored: list[tuple[float, Material]] = []
    for m in load_materials():
        if m.kind.startswith("level:") and m.kind != f"level:{level}":
            continue
        hay = f"{m.title} {m.text}".lower()
        s = float(sum(1 for t in toks if t in hay))
        if m.kind == "term":
            zh = m.title.split("（")[0].lower()
            en = m.title.split("（")[-1].rstrip("）").lower()
            if zh in ql or (len(en) > 2 and en in ql):
                s += 10
        if module_id and m.module_id == module_id:
            s += 0.5
        if s >= 3:
            scored.append((s, m))
    scored.sort(key=lambda x: -x[0])
    return [m for _, m in scored[:k]]
