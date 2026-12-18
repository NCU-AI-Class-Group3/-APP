"""產生 docs/spacelab/autonomous/CELESTIAL_BODY_REGISTRY.json（Batch G 的完整天體登錄）。

合併三個來源（皆為儲存庫內的檔案，不連網）：
- shared/catalog/bodyCatalog.json（太陽、八大行星、月球；NAIF／JPL）
- shared/catalog/worldBodies.json（擴充目錄；JPL Horizons／SBDB）
- web/src/world/visuals/bodyStyles.ts（外觀層級與說明；以正規表示式讀取 tier／note／map）
用法：python server/scripts/build_body_registry.py
"""
from __future__ import annotations

import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
TEXTURE_LICENSE = "Solar System Scope textures, CC BY 4.0 (https://www.solarsystemscope.com/textures/)"


def styles() -> dict[str, dict[str, str]]:
    src = (ROOT / "web/src/world/visuals/bodyStyles.ts").read_text(encoding="utf-8")
    out: dict[str, dict[str, str]] = {}
    for m in re.finditer(r"^\s{2}'?([a-z-]+)'?: \{ kind: '(\w+)', tier: '(\w+)'(.*?)note: '([^']*)' \},?$", src, re.M):
        bid, kind, tier, rest, note = m.groups()
        tex = re.search(r"map: `\$\{T\}([\w.]+)`", rest)
        out[bid] = {"shader": kind, "tier": tier, "note": note, "texture": f"web/public/textures/{tex.group(1)}" if tex else ""}
    return out


def main() -> None:
    st = styles()
    base = json.loads((ROOT / "shared/catalog/bodyCatalog.json").read_text(encoding="utf-8"))
    world = json.loads((ROOT / "shared/catalog/worldBodies.json").read_text(encoding="utf-8"))
    bodies = []
    for b in base["bodies"]:
        s = st.get(b["id"], {})
        bodies.append({
            "id": b["id"], "name": b["name"], "kind": b["kind"], "parentId": b["parentId"],
            "meanRadiusKm": b["meanRadiusKm"], "massKg": b.get("massKg"), "rotationPeriodHours": b.get("rotationPeriodHours"),
            "orbit": {"model": "astronomy-engine 2.1.19（VSOP87／ELP 截斷解析理論）", "frame": "ICRF, heliocentric", "provenance": "ephemeris-approx", "precision": "與 JPL Horizons DE441 比對 ≤ 19.4″（1850–2150，見 horizonsRegression.test.ts）"},
            "dataSources": [x["url"] for x in b.get("sources", [])],
            "modelTier": "sun-procedural-concept" if b["id"] == "sun" else s.get("tier", "untextured"),
            "visual": "程序化電漿表面與大氣（SunVisual；示意）" if b["id"] == "sun" else s.get("note", ""),
            "texture": s.get("texture", ""), "textureLicense": TEXTURE_LICENSE if s.get("texture") else "",
        })
    for b in world["bodies"]:
        s = st.get(b["id"], {})
        el = b["elements"]
        bodies.append({
            "id": b["id"], "name": b["name"], "kind": b["kind"], "parentId": b["parentId"],
            "meanRadiusKm": b["meanRadiusKm"], "radiusNote": None if b["meanRadiusKm"] is not None else "JPL 未提供；畫面使用示意尺寸並標示",
            "triaxialRadiiKm": b.get("triaxialRadiiKm"), "gmKm3S2": b.get("gmKm3S2"), "rotationPeriodHours": b.get("rotationPeriodHours"),
            "tidallyLocked": b.get("tidallyLocked"),
            "orbit": {"model": "JPL Horizons 吻切要素＋二體 Kepler 傳播", "frame": f"ICRF, center={el['centerId']}", "epochJdTdb": el["epochJdTdb"], "semiMajorAxisKm": el["semiMajorAxisKm"], "eccentricity": el["eccentricity"], "inclinationDeg": el["inclinationDeg"], "periodDays": el["periodDays"], "meanMotionDegPerDay": el["meanMotionDegPerDay"], "provenance": "ephemeris-approx", "precision": b["precisionNote"]},
            "dataSources": [x["url"] for x in b.get("sources", [])],
            "modelTier": s.get("tier", "procedural"),
            "visual": s.get("note", "程序化示意：不規則小天體／彗核。"),
            "texture": s.get("texture", ""), "textureLicense": TEXTURE_LICENSE if s.get("texture") else "",
            "notes": b.get("notes", []),
        })
    populations = [
        {"id": "main-belt", "label": "主小行星帶", "class": "statistical（統計生成，非真實目錄）", "count": 14000, "basis": "a 2.15–3.26 AU 三峰混合、Kirkwood 空隙（4:1、3:1、5:2、7:3、2:1）、e／i Rayleigh 分布；固定種子"},
        {"id": "jupiter-trojans", "label": "木星特洛伊群 L4／L5", "class": "statistical", "count": 2400, "basis": "平均黃經＝木星 ±60°（高斯散布），以木星平均運動共轉；L4:L5 = 3:2"},
        {"id": "kuiper-belt", "label": "古柏帶與離散盤", "class": "concept（概念分布）", "count": 5000, "basis": "冥族 39.4 AU、古典帶 42–48 AU、離散盤 q 33–38 AU"},
    ]
    not_modelled = ["Oort Cloud（歐特雲）", "黃道光／行星際塵埃", "日球層頂／終端震波的幾何圖層（僅在 SpaceLab 太陽風實驗以數值讀數呈現）", "星座與座標格線圖層", "Hyperion、Phoebe 等未列入的衛星"]
    out = {
        "_meta": {"generator": "server/scripts/build_body_registry.py", "catalogGeneratedAt": world["_meta"]["generatedAt"], "counts": {"catalogBodies": len(bodies), "byKind": {}}, "scienceLevels": "textured＝以實測影像為底的貼圖；procedural＝程序化示意（concept）；軌道皆為 approx"},
        "bodies": bodies, "statisticalPopulations": populations, "notModelled": not_modelled,
    }
    for b in bodies:
        out["_meta"]["counts"]["byKind"][b["kind"]] = out["_meta"]["counts"]["byKind"].get(b["kind"], 0) + 1
    target = ROOT / "docs/spacelab/autonomous/CELESTIAL_BODY_REGISTRY.json"
    target.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", target, out["_meta"]["counts"], "styled", sum(1 for b in bodies if b["visual"]))


if __name__ == "__main__":
    main()
