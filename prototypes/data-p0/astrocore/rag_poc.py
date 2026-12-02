"""RAG 檢索可行性 PoC（僅檢索，不含 LLM）。

- 語料：由 bodies.sample.json 的「已驗證數值」自動生成的繁中事實卡（不複製任何第三方文章，避免版權問題）。
- 切分：一個天體一張卡，再依主題（物理／自轉公轉／位置）切成 chunk，每個 chunk 帶完整 metadata。
- 檢索：純 Python BM25；中文用字元 bigram、英數用整詞。正式版建議混合檢索（BM25 + 多語 embedding），見 docs/05_RAG_PLAN.md。
- 輸出：每筆結果附 source_ref / url / retrieved_at / precision_class，讓 A 的 Agent 能引用且可拒答。
"""
from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass, field

_CJK = re.compile(r"[一-鿿]+")
_WORD = re.compile(r"[A-Za-z0-9][A-Za-z0-9.\-]*")


def tokenize(text: str) -> list[str]:
    toks = [w.lower() for w in _WORD.findall(text)]
    for run in _CJK.findall(text):
        toks += list(run) if len(run) == 1 else [run[i:i + 2] for i in range(len(run) - 1)]
    return toks


@dataclass
class Chunk:
    chunk_id: str
    body_id: str
    topic: str
    text: str
    metadata: dict = field(default_factory=dict)


def _fmt(q: dict | None, digits: int = 4) -> str | None:
    if not q:
        return None
    v = q["value"]
    return (f"{v:.{digits}g}" if abs(v) < 1e5 else f"{v:.{digits}e}") + f" {q['unit']}"


def build_chunks(bodies: list[dict]) -> list[Chunk]:
    chunks = []
    for b in bodies:
        name = f"{b['names']['zh_TW']}（{b['names']['en']}）"
        src = {s["id"]: s for s in b["sources"]}
        p = b.get("physical", {})
        o = b.get("orbit") or {}

        def meta(ref_ids):
            refs = [src[r] for r in ref_ids if r in src]
            return {"body_id": b["id"], "category": b["category"], "system_id": b["system_id"],
                    "sources": [{"id": r["id"], "title": r["title"], "url": r["url"],
                                 "retrieved_at": r["retrieved_at"], "license": r["license"]} for r in refs],
                    "precision_class": b["quality"]["precision_class"], "lang": "zh-TW",
                    "data_updated_at": b["updated_at"]}

        parts = [f"{name}的平均半徑約 {_fmt(p.get('radius_mean'))}" if p.get("radius_mean") else None,
                 f"質量約 {_fmt(p.get('mass'))}" if p.get("mass") else None,
                 f"表面重力約 {_fmt(p.get('surface_gravity'), 3)}" if p.get("surface_gravity") else None]
        refs = sorted({q["source_ref"] for q in p.values() if isinstance(q, dict)})
        if any(parts):
            chunks.append(Chunk(f"{b['id']}#physical", b["id"], "physical",
                                "，".join(x for x in parts if x) + f"。分類：{b['category']}。", meta(refs)))
        rot = []
        if p.get("rotation_period_sidereal"):
            rot.append(f"{name}的恆星自轉週期約 {_fmt(p['rotation_period_sidereal'], 6)}"
                       + ("（逆行自轉）" if p.get("rotation_retrograde") else ""))
        if o.get("orbital_period_sidereal"):
            # 每個 chunk 都必須以天體名稱開頭（contextual header），否則切分後失去主詞
            rot.append(("" if rot else f"{name}的") + f"公轉週期約 {_fmt(o['orbital_period_sidereal'], 6)}")
        if o.get("semi_major_axis"):
            rot.append(f"軌道半長軸約 {_fmt(o['semi_major_axis'], 6)}")
        if rot:
            chunks.append(Chunk(f"{b['id']}#rotation_orbit", b["id"], "rotation_orbit", "，".join(rot) + "。",
                                meta(sorted({p.get("rotation_period_sidereal", {}).get("source_ref", ""),
                                             o.get("source_ref", "")} - {""}))))
        notes = b["quality"].get("notes") or []
        if notes:
            chunks.append(Chunk(f"{b['id']}#caveats", b["id"], "caveats",
                                f"{name}資料限制：" + " ".join(notes), meta([s for s in src])))
    return chunks


class BM25:
    def __init__(self, chunks: list[Chunk], k1: float = 1.5, b: float = 0.75):
        self.chunks, self.k1, self.b = chunks, k1, b
        self.docs = [Counter(tokenize(c.text + " " + c.metadata.get("body_id", ""))) for c in chunks]
        self.lens = [sum(d.values()) for d in self.docs]
        self.avg = sum(self.lens) / max(len(self.lens), 1)
        df = Counter(t for d in self.docs for t in d)
        n = len(self.docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}

    def search(self, query: str, k: int = 3, min_score: float = 0.0) -> list[dict]:
        q = tokenize(query)
        scores = []
        for i, d in enumerate(self.docs):
            s = 0.0
            for t in q:
                if t in d:
                    tf = d[t]
                    s += self.idf[t] * tf * (self.k1 + 1) / (tf + self.k1 * (1 - self.b + self.b * self.lens[i] / self.avg))
            scores.append((s, i))
        scores.sort(reverse=True)
        return [{"score": round(s, 4), "chunk_id": self.chunks[i].chunk_id, "text": self.chunks[i].text,
                 "metadata": self.chunks[i].metadata} for s, i in scores[:k] if s > min_score]
