"""從 JPL SSD「Approximate Positions of the Planets」頁面擷取 Table 1（1800–2050 AD）並存成 JSON。

來源：https://ssd.jpl.nasa.gov/planets/approx_pos.html （E.M. Standish & J.G. Williams, 1992）
引用格式（SSD 網站要求）：NASA/JPL Solar System Dynamics. Data retrieved on <date>. Approximate Positions of the Planets.
"""
from __future__ import annotations

import html
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import requests

URL = "https://ssd.jpl.nasa.gov/planets/approx_pos.html"
OUT = Path(__file__).resolve().parents[1] / "data" / "samples" / "jpl_approx_elements_table1.json"
NAMES = {"Mercury": "mercury", "Venus": "venus", "EM Bary": "emb", "Mars": "mars", "Jupiter": "jupiter",
         "Saturn": "saturn", "Uranus": "uranus", "Neptune": "neptune"}
KEYS = ["a", "e", "I", "L", "long_peri", "long_node"]
NUM = r"(-?\d+\.\d+)"


def main() -> None:
    r = requests.get(URL, timeout=40, headers={"User-Agent": "ncu-astro-map-phase0/0.1"})
    r.raise_for_status()
    text = html.unescape(re.sub(r"<[^>]+>", "", r.text))
    start = text.index("Table 1")
    section = text[start:text.index("Table 2a", start)]
    elements = {}
    for label, key in NAMES.items():
        m = re.search(re.escape(label) + r"\s+" + r"\s+".join([NUM] * 6) + r"\s+" + r"\s+".join([NUM] * 6), section)
        if not m:
            raise SystemExit(f"could not parse row for {label}")
        vals = [float(x) for x in m.groups()]
        elements[key] = {k: [vals[i], vals[i + 6]] for i, k in enumerate(KEYS)}
    doc = {
        "source": {
            "id": "jpl_ssd_approx_pos_table1",
            "title": "Approximate Positions of the Planets — Table 1",
            "publisher": "NASA/JPL Solar System Dynamics",
            "authors": "E.M. Standish, J.G. Williams (1992)",
            "url": URL,
            "retrieved_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "citation": f"NASA/JPL Solar System Dynamics. Data retrieved on {datetime.now(timezone.utc):%Y-%m-%d}. "
                        "Approximate Positions of the Planets. https://ssd.jpl.nasa.gov",
        },
        "frame": "ECLIPJ2000 (mean ecliptic and equinox of J2000)",
        "time_scale": "TDB (T = (JD_TDB - 2451545.0)/36525)",
        "units": {"a": "au, au/century", "e": "1, 1/century", "I": "deg, deg/century", "L": "deg, deg/century",
                  "long_peri": "deg, deg/century", "long_node": "deg, deg/century"},
        "valid_years": [1800, 2050],
        # 1800-01-01 0h 至 2050-12-31 24h（TDB，近似邊界）
        "valid_jd_tdb_range": [2378496.5, 2470172.5],
        "precision_class": "approximate_model",
        # 下列名目誤差由同一頁「Accuracy」表手動轉錄（λ″, φ″, ρ 1000 km），供報告比較
        "nominal_errors_1800_2050": {
            "mercury": [15, 1, 1], "venus": [20, 1, 4], "emb": [20, 8, 6], "mars": [40, 2, 25],
            "jupiter": [400, 10, 600], "saturn": [600, 25, 1500], "uranus": [50, 2, 1000], "neptune": [10, 1, 200],
        },
        "elements": elements,
        "note": "EM Bary = Earth-Moon barycenter, not Earth center. Each element: [value_at_J2000, rate_per_century].",
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT} ({len(elements)} bodies)")


if __name__ == "__main__":
    main()
