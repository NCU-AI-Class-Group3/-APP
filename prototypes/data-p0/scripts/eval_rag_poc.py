"""RAG 檢索 PoC 評估：小型問答檢索集（人工標註期望 chunk），計算 Recall@1 / Recall@3 / MRR。

注意：題目數少（見輸出 n），僅證明流程可行，不代表正式系統的檢索品質。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from astrocore.rag_poc import BM25, build_chunks  # noqa: E402

EVAL_SET = [
    ("火星的半徑是多少？", "mars#physical"),
    ("木星有多重", "jupiter#physical"),
    ("金星自轉方向為什麼是逆行？自轉週期多長", "venus#rotation_orbit"),
    ("地球的表面重力", "earth#physical"),
    ("土星公轉一圈要多久", "saturn#rotation_orbit"),
    ("月球的質量", "moon#physical"),
    ("海王星離太陽多遠 半長軸", "neptune#rotation_orbit"),
    ("TRAPPIST-1 e 的半徑", "exoplanet:trappist-1-e#physical"),
    ("Proxima Cen b 質量是真實質量嗎", "exoplanet:proxima-cen-b#caveats"),
    ("Kepler-452 b 公轉週期", "exoplanet:kepler-452-b#rotation_orbit"),
    ("天王星自轉週期", "uranus#rotation_orbit"),
    ("水星的質量", "mercury#physical"),
    ("太陽半徑", "sun#physical"),
    ("51 Peg b 軌道半長軸", "exoplanet:51-peg-b#rotation_orbit"),
]
OUT = ROOT / "data" / "reports" / "rag_poc_eval.json"


def main() -> None:
    bodies = json.loads((ROOT / "data" / "samples" / "bodies.sample.json").read_text(encoding="utf-8"))["bodies"]
    chunks = build_chunks(bodies)
    index = BM25(chunks)
    rows, r1, r3, mrr = [], 0, 0, 0.0
    for q, expected in EVAL_SET:
        hits = index.search(q, k=5)
        ids = [h["chunk_id"] for h in hits]
        rank = ids.index(expected) + 1 if expected in ids else None
        r1 += rank == 1
        r3 += bool(rank and rank <= 3)
        mrr += 1 / rank if rank else 0
        rows.append({"query": q, "expected": expected, "rank": rank, "top3": ids[:3]})
    n = len(EVAL_SET)
    # 無關問題：應回傳低分，供 Agent 拒答
    ood = index.search("黑洞的事件視界溫度", k=3)
    report = {"n_queries": n, "n_chunks": len(chunks), "recall_at_1": r1 / n, "recall_at_3": r3 / n, "mrr": mrr / n,
              "rows": rows, "out_of_domain_example": {"query": "黑洞的事件視界溫度",
                                                       "top_scores": [h["score"] for h in ood]},
              "sample_hit": index.search("火星的半徑是多少？", k=1)[0]}
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"n={n} chunks={len(chunks)} R@1={r1/n:.3f} R@3={r3/n:.3f} MRR={mrr/n:.3f}")
    for r in rows:
        if r["rank"] != 1:
            print("  miss/low:", r)
    print("OOD top scores:", report["out_of_domain_example"]["top_scores"])
    print(json.dumps(report["sample_hit"], ensure_ascii=False)[:600])


if __name__ == "__main__":
    main()
