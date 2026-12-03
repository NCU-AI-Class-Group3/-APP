"""Phase 0 — 實際探測各天文資料來源的可用性、回應格式、額度標頭與 CORS。

用法：  .venv/Scripts/python scripts/probe_sources.py
輸出：  data/reports/source_probe.json（含時間戳、HTTP 狀態、延遲、關鍵標頭、回應摘要）

NASA_API_KEY 從環境變數讀取；未設定時使用 NASA 公開的 DEMO_KEY（額度極低，只供探測）。
本腳本只做 GET/HEAD 讀取，不寫入任何遠端服務。
"""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "reports" / "source_probe.json"
ORIGIN = "http://localhost:5173"  # 模擬前端開發伺服器 Origin，用來檢查 CORS
UA = {"User-Agent": "ncu-astro-map-phase0-probe/0.1 (educational)"}

NASA_KEY = os.environ.get("NASA_API_KEY", "DEMO_KEY")

PROBES = [
    {
        "id": "nasa_open_apis_apod",
        "source": "NASA Open APIs (api.nasa.gov) — APOD",
        "method": "GET",
        "url": "https://api.nasa.gov/planetary/apod",
        "params": {"api_key": NASA_KEY, "date": "2026-11-01"},
    },
    {
        "id": "nasa_open_apis_neows",
        "source": "NASA Open APIs (api.nasa.gov) — NeoWs lookup",
        "method": "GET",
        "url": "https://api.nasa.gov/neo/rest/v1/neo/3542519",
        "params": {"api_key": NASA_KEY},
    },
    {
        "id": "jpl_horizons_vectors",
        "source": "NASA/JPL Horizons API",
        "method": "GET",
        "url": "https://ssd.jpl.nasa.gov/api/horizons.api",
        "params": {
            "format": "json", "COMMAND": "'399'", "OBJ_DATA": "'NO'", "MAKE_EPHEM": "'YES'",
            "EPHEM_TYPE": "'VECTORS'", "CENTER": "'500@10'", "START_TIME": "'2000-01-01 12:00'",
            "STOP_TIME": "'2000-01-02 12:00'", "STEP_SIZE": "'1 d'", "VEC_TABLE": "'2'",
            "REF_SYSTEM": "'ICRF'", "REF_PLANE": "'FRAME'", "OUT_UNITS": "'KM-S'", "TIME_TYPE": "'TDB'",
            "CSV_FORMAT": "'YES'",
        },
    },
    {
        "id": "jpl_ssd_sbdb",
        "source": "NASA/JPL SSD — Small-Body Database API",
        "method": "GET",
        "url": "https://ssd-api.jpl.nasa.gov/sbdb.api",
        "params": {"sstr": "Ceres", "phys-par": "1"},
    },
    {
        "id": "jpl_ssd_approx_elements",
        "source": "NASA/JPL SSD — Approximate planetary elements (Standish) Table 1",
        "method": "GET",
        "url": "https://ssd.jpl.nasa.gov/planets/approx_pos.html",
        "params": {},
    },
    {
        "id": "nasa_exoplanet_archive_tap",
        "source": "NASA Exoplanet Archive TAP (pscomppars)",
        "method": "GET",
        "url": "https://exoplanetarchive.ipac.caltech.edu/TAP/sync",
        "params": {
            "query": "select top 3 pl_name,hostname,pl_rade,pl_bmasse,pl_orbper from pscomppars where pl_name like 'TRAPPIST-1%'",
            "format": "json",
        },
    },
    {
        "id": "pds_registry_api",
        "source": "NASA PDS Registry Search API",
        "method": "GET",
        "url": "https://pds.mcp.nasa.gov/api/search/1/products",
        "params": {"limit": "1"},
    },
    {
        "id": "pds_geosciences_node",
        "source": "NASA PDS Geosciences Node (Mars/Moon data volumes)",
        "method": "HEAD",
        "url": "https://pds-geosciences.wustl.edu/",
        "params": {},
    },
    {
        "id": "usgs_astrogeology_stac",
        "source": "USGS Astrogeology STAC API (planetary map/terrain products)",
        "method": "GET",
        "url": "https://stac.astrogeology.usgs.gov/api/collections",
        "params": {},
    },
    {
        "id": "usgs_planetary_nomenclature",
        "source": "USGS/IAU Gazetteer of Planetary Nomenclature",
        "method": "HEAD",
        "url": "https://planetarynames.wr.usgs.gov/",
        "params": {},
    },
    {
        "id": "esa_gaia_tap",
        "source": "ESA Gaia Archive TAP (DR3)",
        "method": "GET",
        "url": "https://gea.esac.esa.int/tap-server/tap/sync",
        "params": {
            "REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "json",
            "QUERY": "SELECT TOP 3 source_id, ra, dec, parallax, phot_g_mean_mag FROM gaiadr3.gaia_source WHERE phot_g_mean_mag < 3",
        },
    },
    {
        "id": "gaia_dr3_ari_mirror_tap",
        "source": "Gaia DR3 via ARI Heidelberg GAVO TAP mirror (學術鏡像，非 ESA 官方站)",
        "method": "POST",
        "url": "https://gaia.ari.uni-heidelberg.de/tap/sync",
        "params": {},
        "data": {
            "REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "json",
            "QUERY": "SELECT TOP 3 source_id, ra, dec, parallax, phot_g_mean_mag FROM gaiadr3.gaia_source WHERE phot_g_mean_mag < 2",
        },
    },
    {
        "id": "naif_lsk",
        "source": "NASA NAIF generic kernels — LSK naif0012.tls",
        "method": "HEAD",
        "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/naif0012.tls",
        "params": {},
    },
    {
        "id": "naif_pck",
        "source": "NASA NAIF generic kernels — PCK pck00011.tpc",
        "method": "HEAD",
        "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc",
        "params": {},
    },
    {
        "id": "naif_gm",
        "source": "NASA NAIF generic kernels — gm_de440.tpc",
        "method": "HEAD",
        "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc",
        "params": {},
    },
    {
        "id": "naif_spk_de440s",
        "source": "NASA NAIF generic kernels — SPK de440s.bsp",
        "method": "HEAD",
        "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440s.bsp",
        "params": {},
    },
]

KEEP_HEADERS = [
    "content-type", "content-length", "access-control-allow-origin", "last-modified",
    "x-ratelimit-limit", "x-ratelimit-remaining", "cache-control",
]


def run_probe(p: dict) -> dict:
    rec = {k: p[k] for k in ("id", "source", "method", "url")}
    headers = {**UA, "Origin": ORIGIN}
    t0 = time.perf_counter()
    try:
        r = requests.request(p["method"], p["url"], params=p["params"], data=p.get("data"),
                             headers=headers, timeout=45, allow_redirects=True)
        rec["elapsed_s"] = round(time.perf_counter() - t0, 3)
        rec["http_status"] = r.status_code
        rec["final_url_host"] = requests.utils.urlparse(r.url).netloc
        rec["headers"] = {h: r.headers.get(h) for h in KEEP_HEADERS if r.headers.get(h) is not None}
        rec["cors_allows_browser"] = r.headers.get("access-control-allow-origin") in ("*", ORIGIN)
        if p["method"] in ("GET", "POST"):
            body = r.text
            rec["body_bytes"] = len(r.content)
            try:
                js = r.json()
                rec["body_format"] = "json"
                if isinstance(js, dict):
                    rec["json_top_keys"] = list(js.keys())[:15]
                elif isinstance(js, list):
                    rec["json_list_len"] = len(js)
                    rec["json_first_item"] = js[0] if js else None
            except ValueError:
                rec["body_format"] = "text/html" if "<html" in body[:500].lower() else "text"
            # 回應內容可能回顯 api_key（例如 NeoWs 的 links），一律遮蔽
            import re
            rec["body_head"] = re.sub(r"api_key=[^&\"\s]+", "api_key=REDACTED", body[:400])
    except requests.RequestException as e:
        rec["elapsed_s"] = round(time.perf_counter() - t0, 3)
        rec["error"] = f"{type(e).__name__}: {e}"
    # 不把 API key 寫進報告
    rec["url_note"] = "api_key 參數已省略" if "api_key" in p["params"] else None
    return rec


def main() -> int:
    results = []
    for p in PROBES:
        rec = run_probe(p)
        results.append(rec)
        print(f"{rec['id']:32s} status={rec.get('http_status', 'ERR')} t={rec['elapsed_s']}s "
              f"cors={rec.get('cors_allows_browser')} {rec.get('error', '')}")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "probed_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "simulated_origin": ORIGIN,
        "nasa_key_mode": "env NASA_API_KEY" if "NASA_API_KEY" in os.environ else "DEMO_KEY",
        "results": results,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
