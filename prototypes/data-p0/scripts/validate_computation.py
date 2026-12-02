"""Phase 0 — 天文運算可行性驗證（實際數值比對）。

1. 單位換算：自寫常數 vs astropy.units
2. 時間尺度：自寫 UTC→JD(UTC/TT/TDB) vs Astropy/ERFA
3. 座標轉換：Horizons ICRF 向量經自寫旋轉 → 與 Horizons ECLIPTIC 輸出比較
4. 近似 Kepler 軌道（JPL Table 1）vs Horizons（DE441）於 1900–2050 多個時間點
5. DE440s（本機 SPK，jplephem）vs Horizons（DE441），檢驗離線高精度方案
結果寫入 data/reports/computation_validation.json。需要網路（Horizons），結果會快取於 .cache/。
"""
from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from astrocore import frames, kepler, naif, timescales, units  # noqa: E402
from astrocore.constants import AU_KM  # noqa: E402
from astrocore.horizons import fetch_vectors  # noqa: E402

OUT = ROOT / "data" / "reports" / "computation_validation.json"
PLANETS = {"mercury": "199", "venus": "299", "emb": "3", "mars": "499", "jupiter": "599",
           "saturn": "699", "uranus": "799", "neptune": "899"}


def check_units() -> dict:
    import astropy.units as u

    cases = [
        ("1 au -> km", units.convert_length(1, "au", "km"), (1 * u.au).to(u.km).value),
        ("1 ly -> km", units.convert_length(1, "ly", "km"), (1 * u.lyr).to(u.km).value),
        ("1 pc -> au", units.convert_length(1, "pc", "au"), (1 * u.pc).to(u.au).value),
        ("1 ly -> au", units.convert_length(1, "ly", "au"), (1 * u.lyr).to(u.au).value),
        ("4.2465 ly -> pc", units.convert_length(4.2465, "ly", "pc"), (4.2465 * u.lyr).to(u.pc).value),
        ("1 R_jup -> km", units.convert_length(1, "R_jup", "km"), (1 * u.R_jup).to(u.km).value),
        ("1 R_sun -> km", units.convert_length(1, "R_sun", "km"), (1 * u.R_sun).to(u.km).value),
        ("1 M_earth -> kg", units.mass_to_kg(1, "M_earth"), (1 * u.M_earth).to(u.kg).value),
        ("1 M_jup -> kg", units.mass_to_kg(1, "M_jup"), (1 * u.M_jup).to(u.kg).value),
    ]
    rows = [{"case": c, "ours": a, "astropy": b, "rel_diff": abs(a - b) / abs(b)} for c, a, b in cases]
    return {"rows": rows, "max_rel_diff": max(r["rel_diff"] for r in rows)}


def check_time() -> dict:
    import erfa
    from astropy.time import Time

    samples = [
        datetime(1972, 1, 1, 0, 0, 0, tzinfo=timezone.utc),
        datetime(1999, 12, 31, 23, 59, 59, tzinfo=timezone.utc),
        datetime(2000, 1, 1, 11, 58, 55, 816000, tzinfo=timezone.utc),  # ≈ J2000.0 TT
        datetime(2016, 12, 31, 23, 59, 59, tzinfo=timezone.utc),
        datetime(2017, 1, 1, 0, 0, 0, tzinfo=timezone.utc),
        datetime(2026, 12, 1, 0, 0, 0, tzinfo=timezone.utc),
        datetime(2049, 6, 1, 12, 0, 0, tzinfo=timezone.utc),
    ]
    rows = []
    for dt in samples:
        t = Time(dt.strftime("%Y-%m-%dT%H:%M:%S.%f"), scale="utc")
        rows.append({
            "utc": dt.isoformat(),
            "jd_tt_ours": timescales.utc_to_jd_tt(dt),
            "jd_tt_astropy": t.tt.jd,
            "d_tt_us": (timescales.utc_to_jd_tt(dt) - t.tt.jd) * 86400e6,
            "d_tdb_us": (timescales.utc_to_jd_tdb(dt) - t.tdb.jd) * 86400e6,
            "d_jd_utc_us": (timescales.utc_to_jd_utc(dt) - t.jd) * 86400e6,
            "tai_minus_utc_ours": timescales.tai_minus_utc(dt),
            # erfa.dat：SOFA 的 TAI−UTC 表（避免閏秒日 UTC quasi-JD 造成的假差異）
            "tai_minus_utc_erfa": float(erfa.dat(dt.year, dt.month, dt.day, 0.5)),
        })
    return {
        "reference": "astropy.time (ERFA/SOFA), astropy-iers-data bundled",
        "rows": rows,
        "max_abs_tt_us": max(abs(r["d_tt_us"]) for r in rows),
        "max_abs_tdb_us": max(abs(r["d_tdb_us"]) for r in rows),
        "note": "JD 以 float64 表示，在 JD≈2.46e6 時解析度約 40 µs；表中微秒級差異大多來自浮點而非演算法。",
    }


def check_frames() -> dict:
    a = fetch_vectors("499", "500@10", "2026-12-01 00:00", "2026-12-02 00:00", "1 d", "FRAME")
    b = fetch_vectors("499", "500@10", "2026-12-01 00:00", "2026-12-02 00:00", "1 d", "ECLIPTIC")
    out = []
    for sa, sb in zip(a["states"], b["states"]):
        rot = frames.icrf_to_eclipj2000(sa["position_km"])
        diff = frames.norm([rot[i] - sb["position_km"][i] for i in range(3)])
        out.append({"jd_tdb": sa["jd_tdb"], "pos_diff_km": diff,
                    "relative": diff / frames.norm(sb["position_km"])})
    return {"body": "Mars (499) heliocentric", "rows": out,
            "max_pos_diff_km": max(r["pos_diff_km"] for r in out),
            "horizons_api_version": a["api_version"]}


def check_kepler_vs_horizons() -> dict:
    table = kepler.load_table1()
    nominal = table["nominal_errors_1800_2050"]
    result = {}
    for body, cmd in PLANETS.items():
        epochs = fetch_vectors(cmd, "500@10", "1900-01-01 00:00", "2050-01-01 00:00", "25 y", "ECLIPTIC")["states"]
        epochs += fetch_vectors(cmd, "500@10", "2026-12-01 00:00", "2026-12-01 00:01", "1 d", "ECLIPTIC")["states"][:1]
        rows = []
        for s in epochs:
            approx_km = [c * AU_KM for c in kepler.approx_heliocentric_ecliptic_au(body, s["jd_tdb"], table)]
            ref = s["position_km"]
            _, lon_a, lat_a = frames.cartesian_to_spherical(approx_km)
            _, lon_r, lat_r = frames.cartesian_to_spherical(ref)
            dlon = (lon_a - lon_r + 180) % 360 - 180
            rows.append({
                "calendar_tdb": s["calendar_tdb"],
                "jd_tdb": s["jd_tdb"],
                "pos_error_km": frames.norm([approx_km[i] - ref[i] for i in range(3)]),
                "angular_error_arcsec": frames.angular_separation_arcsec(approx_km, ref),
                "d_lon_arcsec": dlon * 3600,
                "d_lat_arcsec": (lat_a - lat_r) * 3600,
                "d_r_km": frames.norm(approx_km) - frames.norm(ref),
            })
        result[body] = {
            "rows": rows,
            "max_pos_error_km": max(r["pos_error_km"] for r in rows),
            "max_angular_error_arcsec": max(r["angular_error_arcsec"] for r in rows),
            "max_abs_d_lon_arcsec": max(abs(r["d_lon_arcsec"]) for r in rows),
            "max_abs_d_lat_arcsec": max(abs(r["d_lat_arcsec"]) for r in rows),
            "max_abs_d_r_km": max(abs(r["d_r_km"]) for r in rows),
            "jpl_nominal_error_lon_lat_arcsec_r_1000km": nominal[body],
        }
    return {"reference": "JPL Horizons (DE441), heliocentric ECLIPJ2000, geometric",
            "model": "JPL SSD approximate elements Table 1 (1800–2050)", "bodies": result}


def check_de440s_vs_horizons() -> dict:
    from jplephem.spk import SPK

    kernel = SPK.open(str(naif.ensure_kernel("de440s.bsp")))
    pairs = {(s.center, s.target) for s in kernel.segments}

    def ssb_pos(target: int, jd: float):
        if (0, target) in pairs:
            return list(kernel[0, target].compute(jd))
        bary = target // 100
        return [a + b for a, b in zip(kernel[0, bary].compute(jd), kernel[bary, target].compute(jd))]

    rows = []
    targets = [("10", 10), ("199", 199), ("299", 299), ("399", 399), ("301", 301), ("4", 4), ("5", 5),
               ("6", 6), ("7", 7), ("8", 8)]
    for cmd, tid in targets:
        s = fetch_vectors(cmd, "500@0", "2026-12-01 00:00", "2026-12-01 00:01", "1 d", "FRAME")["states"][0]
        if (0, tid) not in pairs and not ((0, tid // 100) in pairs and (tid // 100, tid) in pairs):
            rows.append({"target": cmd, "skipped": "not in de440s"})
            continue
        p = ssb_pos(tid, s["jd_tdb"])
        rows.append({"target": cmd, "jd_tdb": s["jd_tdb"],
                     "pos_diff_km": frames.norm([p[i] - s["position_km"][i] for i in range(3)])})
    done = [r for r in rows if "pos_diff_km" in r]
    return {"local": "de440s.bsp via jplephem (ICRF, SSB-centered)",
            "reference": "JPL Horizons 500@0 ICRF (DE441 for planets)", "rows": rows,
            "max_pos_diff_km": max(r["pos_diff_km"] for r in done),
            "segments": sorted(f"{c}->{t}" for c, t in pairs)}


def main() -> None:
    report = {"generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    for name, fn in [("units", check_units), ("time", check_time), ("frames", check_frames),
                     ("kepler_vs_horizons", check_kepler_vs_horizons), ("de440s_vs_horizons", check_de440s_vs_horizons)]:
        try:
            report[name] = fn()
            print(f"[ok] {name}")
        except Exception as e:  # noqa: BLE001
            report[name] = {"error": f"{type(e).__name__}: {e}"}
            print(f"[FAIL] {name}: {e}")
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    # 摘要
    print("units max rel diff:", report["units"].get("max_rel_diff"))
    print("time max |dTT| us:", report["time"].get("max_abs_tt_us"), " max |dTDB| us:", report["time"].get("max_abs_tdb_us"))
    print("frames max diff km:", report["frames"].get("max_pos_diff_km"))
    if "bodies" in report["kepler_vs_horizons"]:
        for b, v in report["kepler_vs_horizons"]["bodies"].items():
            print(f"  kepler {b:8s} max pos err {v['max_pos_error_km']:>14,.0f} km  "
                  f"max ang {v['max_angular_error_arcsec']:8.1f}\"  dlon {v['max_abs_d_lon_arcsec']:7.1f}\" "
                  f"dlat {v['max_abs_d_lat_arcsec']:6.1f}\" dr {v['max_abs_d_r_km']:>12,.0f} km  nominal {v['jpl_nominal_error_lon_lat_arcsec_r_1000km']}")
    print("de440s max diff km:", report["de440s_vs_horizons"].get("max_pos_diff_km"))
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
