"""產生前端星曆回歸測試用的 JPL Horizons 參考向量（負責人：C）。

輸出：web/src/ephemeris/fixtures/horizons-helio-icrf.json
定義：日心（太陽本體中心 500@10）、ICRF（REF_PLANE=FRAME）、幾何位置（無光行時間修正）、
      km 與 km/s、TIME_TYPE=TDB；目標為行星與月球的**本體中心**（NAIF 199…899、301），不是系統質心。

只使用 Python 標準函式庫，不新增依賴。需要網路；結果應提交到 Git（小型 fixture），重跑可重建。
用法（於 repo 根目錄）：
    python server/scripts/fetch_horizons_fixture.py
"""
from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
OUT = Path(__file__).resolve().parents[2] / "web" / "src" / "ephemeris" / "fixtures" / "horizons-helio-icrf.json"
USER_AGENT = "astro-map-edu"  # DATA_SOURCES §5

TARGETS = {
    "mercury": "199", "venus": "299", "earth": "399", "mars": "499", "jupiter": "599",
    "saturn": "699", "uranus": "799", "neptune": "899", "moon": "301",
}
# 驗證區間 1850–2150（TDB 0h），含 J2000.0 與 2026-12-01
EPOCHS_JD_TDB = [
    2396758.5,  # 1850-01-01
    2415020.5,  # 1900-01-01
    2433282.5,  # 1950-01-01
    2451545.0,  # 2000-01-01 12:00（J2000.0）
    2461375.5,  # 2026-12-01
    2469807.5,  # 2050-01-01
    2488069.5,  # 2100-01-01
    2506331.5,  # 2150-01-01
]


def query(command: str) -> dict:
    params = {
        "format": "json", "COMMAND": f"'{command}'", "OBJ_DATA": "'NO'", "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'VECTORS'", "CENTER": "'500@10'", "REF_SYSTEM": "'ICRF'", "REF_PLANE": "'FRAME'",
        "VEC_TABLE": "'2'", "VEC_CORR": "'NONE'", "OUT_UNITS": "'KM-S'", "TIME_TYPE": "'TDB'", "CSV_FORMAT": "'YES'",
        "TLIST_TYPE": "'JD'", "TLIST": " ".join(f"'{jd}'" for jd in EPOCHS_JD_TDB),
    }
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:  # noqa: BLE001
            if attempt == 2:
                raise
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("unreachable")


def parse(payload: dict) -> tuple[list[str], list[dict]]:
    text = payload["result"]
    if "$$SOE" not in text:
        raise RuntimeError("Horizons returned no ephemeris: " + text[:300])
    header, rest = text.split("$$SOE", 1)
    for needed in ("Output units    : KM-S", "Reference frame : ICRF", "Center body name: Sun (10)"):
        if needed not in header:
            raise RuntimeError(f"unexpected Horizons header, missing {needed!r}")
    keep = [ln.strip() for ln in header.splitlines()
            if ln.startswith(("Target body name", "Center body name", "Output units", "Output type", "Reference frame"))]
    rows = []
    for line in rest.split("$$EOE", 1)[0].strip().splitlines():
        cells = [c.strip() for c in line.split(",") if c.strip()]
        jd = float(cells[0])
        x, y, z, vx, vy, vz = (float(c) for c in cells[2:8])
        rows.append({"jdTdb": jd, "positionKm": [x, y, z], "velocityKmS": [vx, vy, vz]})
    if len(rows) != len(EPOCHS_JD_TDB):
        raise RuntimeError(f"expected {len(EPOCHS_JD_TDB)} rows, got {len(rows)}")
    return keep, rows


def main() -> None:
    out: dict = {
        "_meta": {
            "source": "NASA/JPL Horizons API",
            "url": API,
            "retrievedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "definition": "heliocentric (center 500@10 = Sun body center), ICRF (REF_PLANE=FRAME), geometric, km & km/s, TIME_TYPE=TDB, body centers (NAIF 199..899, 301)",
            "citation": "NASA/JPL Solar System Dynamics, Horizons System. https://ssd.jpl.nasa.gov/horizons/",
            "generator": "server/scripts/fetch_horizons_fixture.py",
            "epochsJdTdb": EPOCHS_JD_TDB,
        },
        "headers": {},
        "bodies": {},
    }
    for body, cmd in TARGETS.items():
        payload = query(cmd)
        out["_meta"].setdefault("apiVersion", payload.get("signature", {}).get("version"))
        headers, rows = parse(payload)
        out["headers"][body] = headers
        out["bodies"][body] = rows
        print(f"{body:8s} {len(rows)} rows  {headers[0]}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
