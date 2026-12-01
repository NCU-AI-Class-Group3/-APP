"""產生正式天體目錄 web/src/data/bodyCatalog.json（負責人：C）。

資料來源（皆由程式讀取，不手抄數值）：
- NAIF pck00011.tpc：IAU WGCCRE 2015 三軸半徑（RADII）、自轉角速率 W1（PM）
- NAIF gm_de440.tpc：GM（km³/s²）
- JPL SSD Approximate Positions of the Planets, Table 1：J2000 半長軸 a（僅用於推算兩體公轉週期）
推導值：
- 平均半徑 = (a·b·c)^(1/3)（體積平均）
- 質量 = GM / G（G = 6.67430e-11，CODATA 2018）
- 恆星自轉週期 = 360° / |W1|；W1 < 0 表示逆行
- 公轉週期 = 2π·sqrt(a³ / GM_sun)（Kepler 第三定律、忽略行星質量）

只用 Python 標準函式庫。NAIF 核心下載到 server/data/cache/naif/（已在 .gitignore），以 C 在 Phase 0 記錄的
MD5 驗證（pck00011、gm_de440 的 NAIF 目錄沒有官方 checksum，見 prototypes/data-p0/data/kernels.manifest.json）。
用法（於 repo 根目錄）：python server/scripts/build_body_catalog.py
"""
from __future__ import annotations

import hashlib
import html
import json
import math
import re
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "server" / "data" / "cache" / "naif"
OUT = ROOT / "web" / "src" / "data" / "bodyCatalog.json"
UA = {"User-Agent": "astro-map-edu"}
G_SI = 6.674_30e-11  # CODATA 2018

KERNELS = {
    "pck00011.tpc": ("https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc",
                     "3c0bdc01bb4101d6242cf96ece67a586"),
    "gm_de440.tpc": ("https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc",
                     "a6bb37afab6815c9573a3ec208a8199a"),
}
TABLE1_URL = "https://ssd.jpl.nasa.gov/planets/approx_pos.html"

# id, NAIF, en, zhTW, kind, parentId, Table 1 列名（None = 無）
BODIES = [
    ("sun", 10, "Sun", "太陽", "star", None, None),
    ("mercury", 199, "Mercury", "水星", "planet", "sun", "Mercury"),
    ("venus", 299, "Venus", "金星", "planet", "sun", "Venus"),
    ("earth", 399, "Earth", "地球", "planet", "sun", "EM Bary"),
    ("mars", 499, "Mars", "火星", "planet", "sun", "Mars"),
    ("jupiter", 599, "Jupiter", "木星", "planet", "sun", "Jupiter"),
    ("saturn", 699, "Saturn", "土星", "planet", "sun", "Saturn"),
    ("uranus", 799, "Uranus", "天王星", "planet", "sun", "Uranus"),
    ("neptune", 899, "Neptune", "海王星", "planet", "sun", "Neptune"),
    ("moon", 301, "Moon", "月球", "moon", "earth", None),
]


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def kernel_text(name: str) -> str:
    url, md5 = KERNELS[name]
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        path.write_bytes(fetch(url))
    data = path.read_bytes()
    got = hashlib.md5(data).hexdigest()
    if got != md5:
        raise SystemExit(f"{name}: MD5 mismatch {got} != {md5}")
    return data.decode("ascii", errors="replace")


def tpc_values(text: str) -> dict[str, list[float]]:
    """解析 SPICE 文字核心 \\begindata 區塊中的 `NAME = ( v1 v2 … )`。"""
    out: dict[str, list[float]] = {}
    for block in re.findall(r"\\begindata(.*?)(?:\\begintext|\Z)", text, flags=re.S):
        for name, body in re.findall(r"([A-Z0-9_]+)\s*=\s*\(([^)]*)\)", block):
            nums = re.findall(r"[-+]?\d+\.?\d*(?:[EeDd][-+]?\d+)?", body)
            out[name] = [float(n.replace("D", "E").replace("d", "e")) for n in nums]
    return out


def table1_semi_major_axes() -> dict[str, float]:
    text = html.unescape(re.sub(r"<[^>]+>", "", fetch(TABLE1_URL).decode("utf-8")))
    section = text[text.index("Table 1"):text.index("Table 2a")]
    num = r"(-?\d+\.\d+)"
    out = {}
    for label in ("Mercury", "Venus", "EM Bary", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"):
        m = re.search(re.escape(label) + r"\s+" + r"\s+".join([num] * 6), section)
        if not m:
            raise SystemExit(f"Table 1 row not found: {label}")
        out[label] = float(m.group(1))  # a [au] at J2000
    return out


def main() -> None:
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    pck = tpc_values(kernel_text("pck00011.tpc"))
    gm = tpc_values(kernel_text("gm_de440.tpc"))
    a_au = table1_semi_major_axes()
    au_km = 149_597_870.7
    gm_sun = gm["BODY10_GM"][0]

    src = {
        "pck": {"title": "NAIF PCK pck00011.tpc (IAU WGCCRE 2015 rotation & shape)", "url": KERNELS["pck00011.tpc"][0],
                "retrievedAt": now, "license": "NAIF generic kernel, publicly available; acknowledgement encouraged"},
        "gm": {"title": "NAIF gm_de440.tpc (DE440 GM values)", "url": KERNELS["gm_de440.tpc"][0],
               "retrievedAt": now, "license": "NAIF generic kernel, publicly available; acknowledgement encouraged"},
        "table1": {"title": "JPL SSD Approximate Positions of the Planets, Table 1", "url": TABLE1_URL,
                   "retrievedAt": now, "license": "No explicit license; SSD requests citation (NASA/JPL Solar System Dynamics)"},
    }
    bodies = []
    for bid, naif, en, zh, kind, parent, t1 in BODIES:
        radii = pck[f"BODY{naif}_RADII"]
        w1 = pck[f"BODY{naif}_PM"][1]
        g = gm[f"BODY{naif}_GM"][0]
        rec = {
            "id": bid, "name": {"en": en, "zhTW": zh}, "kind": kind, "parentId": parent, "naifId": naif,
            "meanRadiusKm": round((radii[0] * radii[1] * radii[2]) ** (1 / 3), 4),
            "equatorialRadiusKm": radii[0], "polarRadiusKm": radii[2],
            "gmKm3S2": g,
            "massKg": float(f"{g * 1e9 / G_SI:.6e}"),
            "rotationPeriodHours": round(360.0 / abs(w1) * 24.0, 6),
            "rotationRetrograde": w1 < 0,
            "sources": [src["pck"], src["gm"]],
            "notes": [],
        }
        if t1:
            a_km = a_au[t1] * au_km
            rec["orbitalPeriodDays"] = round(2 * math.pi * math.sqrt(a_km ** 3 / gm_sun) / 86400.0, 4)
            rec["sources"].append(src["table1"])
        if bid == "earth":
            rec["notes"].append("orbitalPeriodDays 以地月質心的 Table 1 半長軸推算；位置則為地球本體中心。")
        if bid == "sun":
            rec["notes"].append("自轉週期為 IAU 模型的單一速率；實際太陽自轉隨緯度不同。")
        if bid == "jupiter":
            rec["notes"].append("自轉週期為 IAU System III（磁場）速率。")
        if bid == "moon":
            rec["notes"].append("orbitalPeriodDays 未提供（Table 1 不含月球）。")
        bodies.append(rec)

    doc = {
        "_meta": {
            "owner": "C",
            "generator": "server/scripts/build_body_catalog.py",
            "generatedAt": now,
            "methods": {
                "meanRadiusKm": "volumetric mean (a·b·c)^(1/3) of PCK triaxial radii",
                "massKg": "GM / G, G = 6.67430e-11 m^3 kg^-1 s^-2 (CODATA 2018); limited by G uncertainty ~2.2e-5",
                "rotationPeriodHours": "360° / |W1| from IAU prime-meridian rate (sidereal)",
                "orbitalPeriodDays": "two-body Kepler 3rd law from JPL Table 1 a (J2000) and DE440 GM_sun; planet mass neglected",
            },
            "gmSunKm3S2": gm_sun,
        },
        "bodies": bodies,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    for b in bodies:
        print(f"{b['id']:8s} R={b['meanRadiusKm']:>10} GM={b['gmKm3S2']:.6e} Prot={b['rotationPeriodHours']:>10} h"
              f"{' (retro)' if b['rotationRetrograde'] else ''} Porb={b.get('orbitalPeriodDays', '-')}")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
