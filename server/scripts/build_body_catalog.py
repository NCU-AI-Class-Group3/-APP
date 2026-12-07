"""產生與驗證唯一正式天體目錄 shared/catalog/bodyCatalog.json（負責人：C）。

資料來源（皆由程式讀取，不手抄數值）：
- NAIF pck00011.tpc：IAU WGCCRE 2015 三軸半徑（RADII）、自轉角速率 W1（PM）
- NAIF gm_de440.tpc：GM（km³/s²）
- JPL SSD Approximate Positions of the Planets, Table 1：J2000 半長軸 a（僅用於推算兩體公轉週期）
推導值（於每筆天體以 derivedFields 與 fieldProvenance 標示）：
- 平均半徑 = (a·b·c)^(1/3)（體積平均）
- 質量 = GM / G（G = 6.67430e-11，CODATA 2018）
- 恆星自轉週期 = 360° / |W1|；W1 < 0 表示逆行
- 公轉週期 = 2π·sqrt(a³ / GM_sun)（Kepler 第三定律、忽略行星質量）

只用 Python 標準函式庫。NAIF 核心下載到 server/data/cache/naif/（已在 .gitignore），以 C 在 Phase 0 記錄的
MD5 驗證（pck00011、gm_de440 的 NAIF 目錄沒有官方 checksum，見 prototypes/data-p0/data/kernels.manifest.json）。

用法（於 repo 根目錄）：
- 從官方來源重新產生（需網路／本地 NAIF 快取）：python server/scripts/build_body_catalog.py
- 離線正規化既有目錄：python server/scripts/build_body_catalog.py --normalize
- 離線驗證既有 JSON（結構、來源、物理自洽性、contentHash 與正規化格式一致性；不重新讀取 NAIF／JPL 原始資料獨立重建）：
  python server/scripts/build_body_catalog.py --check
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import math
import re
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "server" / "data" / "cache" / "naif"
CANONICAL_REL_PATH = "shared/catalog/bodyCatalog.json"
OUT = ROOT / "shared" / "catalog" / "bodyCatalog.json"
UA = {"User-Agent": "astro-map-edu"}
G_SI = 6.674_30e-11  # CODATA 2018

#: 直接取自 NAIF 官方目錄的物理欄位
CATALOG_FIELDS = ("equatorialRadiusKm", "polarRadiusKm", "gmKm3S2", "rotationRetrograde")
#: 經公式推導的欄位（實際出現於該天體者才會列入 derivedFields）
DERIVED_CANDIDATE_FIELDS = ("massKg", "meanRadiusKm", "rotationPeriodHours", "orbitalPeriodDays")
VALID_PROVENANCES = frozenset(
    {"measured", "catalog", "derived", "ephemeris-high", "ephemeris-approx", "illustrative", "mock"}
)

KERNELS = {
    "pck00011.tpc": (
        "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc",
        "3c0bdc01bb4101d6242cf96ece67a586",
    ),
    "gm_de440.tpc": (
        "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc",
        "a6bb37afab6815c9573a3ec208a8199a",
    ),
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


def compute_content_hash(bodies: list[dict[str, Any]]) -> str:
    payload = json.dumps(bodies, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


def enrich_body(raw: dict[str, Any]) -> dict[str, Any]:
    """補齊共用契約欄位（aliases、provenance、derivedFields、fieldProvenance）並省略純前端 color。"""
    body = {k: v for k, v in raw.items() if k != "color"}
    derived_fields = [field for field in DERIVED_CANDIDATE_FIELDS if field in body and body[field] is not None]
    field_provenance: dict[str, str] = {}
    for field in CATALOG_FIELDS:
        if field in body and body[field] is not None:
            field_provenance[field] = "catalog"
    for field in derived_fields:
        field_provenance[field] = "derived"

    en_alias = str(body["name"]["en"]).lower()
    existing_aliases = body.get("aliases")
    if isinstance(existing_aliases, list) and existing_aliases:
        aliases = [str(a) for a in existing_aliases if str(a).strip()]
        if en_alias not in aliases:
            aliases.insert(0, en_alias)
    else:
        aliases = [en_alias]

    body["aliases"] = aliases
    body["provenance"] = "catalog"
    body["derivedFields"] = derived_fields
    body["fieldProvenance"] = dict(sorted(field_provenance.items()))
    return dict(sorted(body.items()))


def build_catalog_document(meta: dict[str, Any], raw_bodies: list[dict[str, Any]]) -> dict[str, Any]:
    bodies = [enrich_body(b) for b in raw_bodies]
    normalized_meta = {
        "owner": meta.get("owner", "C"),
        "generator": "server/scripts/build_body_catalog.py",
        "generatedAt": meta["generatedAt"],
        "methods": meta["methods"],
        "gmSunKm3S2": meta["gmSunKm3S2"],
        "canonicalPath": CANONICAL_REL_PATH,
        "contentHash": compute_content_hash(bodies),
        "count": len(bodies),
    }
    return {"_meta": normalized_meta, "bodies": bodies}


def format_catalog_json(doc: dict[str, Any]) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def _is_valid_iso_datetime(value: str) -> bool:
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return False
    return True


def validate_catalog_document(doc: dict[str, Any]) -> None:
    """驗證目錄結構、來源追溯、欄位層級 provenance、推導欄位與物理自洽性。"""
    meta = doc.get("_meta")
    bodies = doc.get("bodies")
    if not isinstance(meta, dict) or not isinstance(bodies, list):
        raise ValueError("catalog must contain '_meta' object and 'bodies' list")

    if meta.get("canonicalPath") != CANONICAL_REL_PATH:
        raise ValueError(f"_meta.canonicalPath must be {CANONICAL_REL_PATH!r}")
    if meta.get("generator") != "server/scripts/build_body_catalog.py":
        raise ValueError("_meta.generator must be 'server/scripts/build_body_catalog.py'")
    if meta.get("count") != len(bodies):
        raise ValueError(f"_meta.count ({meta.get('count')}) != len(bodies) ({len(bodies)})")
    if len(bodies) != len(BODIES):
        raise ValueError(f"expected {len(BODIES)} bodies, got {len(bodies)}")

    expected_hash = compute_content_hash(bodies)
    if meta.get("contentHash") != expected_hash:
        raise ValueError(f"_meta.contentHash mismatch: {meta.get('contentHash')} != {expected_hash}")

    ids = [b["id"] for b in bodies]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate body id found")
    id_set = set(ids)
    naif_ids = [b["naifId"] for b in bodies]
    if len(naif_ids) != len(set(naif_ids)):
        raise ValueError("duplicate naifId found")

    planet_periods: list[float] = []
    for b in bodies:
        bid = b["id"]
        if b["parentId"] is not None and b["parentId"] not in id_set:
            raise ValueError(f"{bid}: unknown parentId {b['parentId']!r}")
        if "color" in b:
            raise ValueError(f"{bid}: display color must not be stored in shared scientific catalog")
        if b.get("provenance") != "catalog":
            raise ValueError(f"{bid}: provenance must be 'catalog'")

        derived = b.get("derivedFields")
        field_prov = b.get("fieldProvenance")
        if not isinstance(derived, list) or not derived:
            raise ValueError(f"{bid}: derivedFields must be a non-empty list")
        if not isinstance(field_prov, dict) or not field_prov:
            raise ValueError(f"{bid}: fieldProvenance must be a non-empty dict")

        for field in derived:
            if field not in b or b[field] is None:
                raise ValueError(f"{bid}: derivedFields entry {field!r} not present on body")
            if field_prov.get(field) != "derived":
                raise ValueError(f"{bid}: fieldProvenance[{field!r}] must be 'derived'")
        for field, prov in field_prov.items():
            if prov not in VALID_PROVENANCES:
                raise ValueError(f"{bid}: invalid fieldProvenance[{field!r}] = {prov!r}")
            if field not in b or b[field] is None:
                raise ValueError(f"{bid}: fieldProvenance entry {field!r} not present on body")

        sources = b.get("sources")
        if not isinstance(sources, list) or not sources:
            raise ValueError(f"{bid}: sources must be non-empty")
        for s in sources:
            if not isinstance(s.get("title"), str) or not s["title"].strip():
                raise ValueError(f"{bid}: source title missing")
            if not isinstance(s.get("url"), str) or not s["url"].startswith("https://"):
                raise ValueError(f"{bid}: source url must start with https://")
            if not isinstance(s.get("retrievedAt"), str) or not _is_valid_iso_datetime(s["retrievedAt"]):
                raise ValueError(f"{bid}: invalid source retrievedAt {s.get('retrievedAt')!r}")
            if not isinstance(s.get("license"), str) or not s["license"].strip():
                raise ValueError(f"{bid}: source license missing")

        # 物理數值自洽性
        if not (b["polarRadiusKm"] <= b["meanRadiusKm"] <= b["equatorialRadiusKm"]):
            raise ValueError(f"{bid}: meanRadiusKm out of [polar, equatorial] bounds")
        gm_from_mass = (b["massKg"] * G_SI) / 1e9
        if abs(gm_from_mass - b["gmKm3S2"]) / b["gmKm3S2"] >= 1e-5:
            raise ValueError(f"{bid}: massKg inconsistent with gmKm3S2")
        if b["rotationPeriodHours"] <= 0:
            raise ValueError(f"{bid}: rotationPeriodHours must be positive")
        if b["kind"] == "planet":
            period = b.get("orbitalPeriodDays")
            if not isinstance(period, (int, float)) or period <= 0:
                raise ValueError(f"{bid}: planet must have positive orbitalPeriodDays")
            planet_periods.append(float(period))

    if any(planet_periods[i] <= planet_periods[i - 1] for i in range(1, len(planet_periods))):
        raise ValueError("planet orbitalPeriodDays must increase monotonically from Mercury to Neptune")


def build_from_official_sources() -> dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    pck = tpc_values(kernel_text("pck00011.tpc"))
    gm = tpc_values(kernel_text("gm_de440.tpc"))
    a_au = table1_semi_major_axes()
    au_km = 149_597_870.7
    gm_sun = gm["BODY10_GM"][0]

    src = {
        "pck": {
            "title": "NAIF PCK pck00011.tpc (IAU WGCCRE 2015 rotation & shape)",
            "url": KERNELS["pck00011.tpc"][0],
            "retrievedAt": now,
            "license": "NAIF generic kernel, publicly available; acknowledgement encouraged",
        },
        "gm": {
            "title": "NAIF gm_de440.tpc (DE440 GM values)",
            "url": KERNELS["gm_de440.tpc"][0],
            "retrievedAt": now,
            "license": "NAIF generic kernel, publicly available; acknowledgement encouraged",
        },
        "table1": {
            "title": "JPL SSD Approximate Positions of the Planets, Table 1",
            "url": TABLE1_URL,
            "retrievedAt": now,
            "license": "No explicit license; SSD requests citation (NASA/JPL Solar System Dynamics)",
        },
    }
    raw_bodies: list[dict[str, Any]] = []
    for bid, naif, en, zh, kind, parent, t1 in BODIES:
        radii = pck[f"BODY{naif}_RADII"]
        w1 = pck[f"BODY{naif}_PM"][1]
        g = gm[f"BODY{naif}_GM"][0]
        rec: dict[str, Any] = {
            "id": bid,
            "name": {"en": en, "zhTW": zh},
            "kind": kind,
            "parentId": parent,
            "naifId": naif,
            "meanRadiusKm": round((radii[0] * radii[1] * radii[2]) ** (1 / 3), 4),
            "equatorialRadiusKm": radii[0],
            "polarRadiusKm": radii[2],
            "gmKm3S2": g,
            "massKg": float(f"{g * 1e9 / G_SI:.6e}"),
            "rotationPeriodHours": round(360.0 / abs(w1) * 24.0, 6),
            "rotationRetrograde": w1 < 0,
            "sources": [src["pck"], src["gm"]],
            "notes": [],
        }
        if t1:
            a_km = a_au[t1] * au_km
            rec["orbitalPeriodDays"] = round(2 * math.pi * math.sqrt(a_km**3 / gm_sun) / 86400.0, 4)
            rec["sources"].append(src["table1"])
        if bid == "earth":
            rec["notes"].append("orbitalPeriodDays 以地月質心的 Table 1 半長軸推算；位置則為地球本體中心。")
        if bid == "sun":
            rec["notes"].append("自轉週期為 IAU 模型的單一速率；實際太陽自轉隨緯度不同。")
        if bid == "jupiter":
            rec["notes"].append("自轉週期為 IAU System III（磁場）速率。")
        if bid == "moon":
            rec["notes"].append("orbitalPeriodDays 未提供（Table 1 不含月球）。")
        raw_bodies.append(rec)

    meta = {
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
    }
    return build_catalog_document(meta, raw_bodies)


def check_catalog(path: Path = OUT) -> dict[str, Any]:
    """離線驗證既有正式天體目錄 JSON（不重新從 NAIF／JPL 原始資料獨立重建）。

    驗證範圍：schema 欄位、來源欄位、物理自洽性、contentHash 與既有 JSON 經正規化後的逐位元格式一致性。
    待驗證事項：從原始 NAIF PCK／GM 核心與 JPL Table 1 獨立重建並比對數值需於有原始來源／網路時另行執行。
    """
    if not path.exists():
        raise SystemExit(f"catalog file not found: {path}")
    current_text = path.read_text(encoding="utf-8")
    current_doc = json.loads(current_text)
    validate_catalog_document(current_doc)
    rebuilt_doc = build_catalog_document(current_doc["_meta"], current_doc["bodies"])
    validate_catalog_document(rebuilt_doc)
    rebuilt_text = format_catalog_json(rebuilt_doc)
    if current_text != rebuilt_text:
        raise SystemExit(
            f"{path} is not in canonical normalized form; run `python server/scripts/build_body_catalog.py --normalize`"
        )
    return current_doc


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Build or validate shared/catalog/bodyCatalog.json")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--check",
        action="store_true",
        help="離線驗證既有 shared/catalog/bodyCatalog.json 的結構、來源、物理自洽性、contentHash 與正規化格式一致性（不從 NAIF/JPL 原始檔重建）",
    )
    mode.add_argument(
        "--normalize",
        action="store_true",
        help="離線依現有 shared/catalog/bodyCatalog.json 補齊契約欄位與 contentHash 並以標準格式寫回",
    )
    args = parser.parse_args(argv)

    if args.check:
        doc = check_catalog(OUT)
        print(f"OK: {CANONICAL_REL_PATH} ({doc['_meta']['count']} bodies, {doc['_meta']['contentHash']})")
        return

    if args.normalize:
        existing = json.loads(OUT.read_text(encoding="utf-8"))
        doc = build_catalog_document(existing["_meta"], existing["bodies"])
    else:
        doc = build_from_official_sources()

    validate_catalog_document(doc)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(format_catalog_json(doc), encoding="utf-8", newline="\n")
    for b in doc["bodies"]:
        print(
            f"{b['id']:8s} R={b['meanRadiusKm']:>10} GM={b['gmKm3S2']:.6e} Prot={b['rotationPeriodHours']:>10} h"
            f"{' (retro)' if b['rotationRetrograde'] else ''} Porb={b.get('orbitalPeriodDays', '-')}"
        )
    print(f"wrote {OUT} ({doc['_meta']['contentHash']})")


if __name__ == "__main__":
    main()
