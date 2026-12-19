"""產生 shared/catalog/worldBodies.json（Batch G：衛星、矮行星、小行星、彗星的擴充目錄）。

資料來源（不手抄、不憑記憶）：
- 軌道要素：NASA/JPL Horizons API（EPHEM_TYPE=ELEMENTS，幾何吻切要素，REF_PLANE=FRAME＝ICRF 赤道面）。
  衛星以母行星本體為中心；小天體與冥王星以太陽本體（500@10）為中心。
- 物理參數：衛星取 Horizons 物件資料頁的 Radius；小天體取 JPL SBDB API 的 diameter／rot_per／GM。

用法（需網路）：python server/scripts/build_world_bodies.py [--raw-dir <目錄>]
輸出的每筆資料都帶來源網址與擷取時間；解析不到的欄位保持缺漏（null），不填猜測值。

限制：吻切要素只在曆元附近精確；前端以二體 Kepler 傳播，屬近似（ephemeris-approx），不可當作星曆使用。
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pathlib
import re
import time
import urllib.parse
import urllib.request

EPOCH_JD = 2461041.5  # 2026-01-01 00:00 TDB
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"
SBDB = "https://ssd-api.jpl.nasa.gov/sbdb.api"
UA = {"User-Agent": "generic-catalog-builder"}

# (id, en, zhTW, kind, parentId, horizons COMMAND, center, sbdb sstr, aliases)
BODIES = [
    ("phobos", "Phobos", "福波斯（火衛一）", "moon", "mars", "401", "500@499", None, ["火衛一"]),
    ("deimos", "Deimos", "得摩斯（火衛二）", "moon", "mars", "402", "500@499", None, ["火衛二"]),
    ("io", "Io", "埃歐（木衛一）", "moon", "jupiter", "501", "500@599", None, ["木衛一", "艾奧"]),
    ("europa", "Europa", "歐羅巴（木衛二）", "moon", "jupiter", "502", "500@599", None, ["木衛二"]),
    ("ganymede", "Ganymede", "甘尼米德（木衛三）", "moon", "jupiter", "503", "500@599", None, ["木衛三"]),
    ("callisto", "Callisto", "卡利斯托（木衛四）", "moon", "jupiter", "504", "500@599", None, ["木衛四"]),
    ("mimas", "Mimas", "米瑪斯（土衛一）", "moon", "saturn", "601", "500@699", None, ["土衛一"]),
    ("enceladus", "Enceladus", "恩克拉多斯（土衛二）", "moon", "saturn", "602", "500@699", None, ["土衛二"]),
    ("tethys", "Tethys", "特提斯（土衛三）", "moon", "saturn", "603", "500@699", None, ["土衛三"]),
    ("dione", "Dione", "狄俄涅（土衛四）", "moon", "saturn", "604", "500@699", None, ["土衛四"]),
    ("rhea", "Rhea", "瑞亞（土衛五）", "moon", "saturn", "605", "500@699", None, ["土衛五"]),
    ("titan", "Titan", "泰坦（土衛六）", "moon", "saturn", "606", "500@699", None, ["土衛六"]),
    ("iapetus", "Iapetus", "伊阿珀托斯（土衛八）", "moon", "saturn", "608", "500@699", None, ["土衛八"]),
    ("miranda", "Miranda", "米蘭達（天衛五）", "moon", "uranus", "705", "500@799", None, ["天衛五"]),
    ("ariel", "Ariel", "艾瑞爾（天衛一）", "moon", "uranus", "701", "500@799", None, ["天衛一"]),
    ("umbriel", "Umbriel", "烏姆柏里厄爾（天衛二）", "moon", "uranus", "702", "500@799", None, ["天衛二"]),
    ("titania", "Titania", "泰坦妮亞（天衛三）", "moon", "uranus", "703", "500@799", None, ["天衛三"]),
    ("oberon", "Oberon", "奧伯龍（天衛四）", "moon", "uranus", "704", "500@799", None, ["天衛四"]),
    ("triton", "Triton", "崔頓（海衛一）", "moon", "neptune", "801", "500@899", None, ["海衛一"]),
    ("nereid", "Nereid", "涅瑞伊得（海衛二）", "moon", "neptune", "802", "500@899", None, ["海衛二"]),
    ("proteus", "Proteus", "普羅透斯（海衛八）", "moon", "neptune", "808", "500@899", None, ["海衛八"]),
    ("pluto", "Pluto", "冥王星", "dwarf-planet", "sun", "999", "500@10", "134340", ["134340"]),
    ("charon", "Charon", "凱倫（冥衛一）", "moon", "pluto", "901", "500@999", None, ["冥衛一", "卡戎"]),
    ("nix", "Nix", "尼克斯（冥衛二）", "moon", "pluto", "902", "500@999", None, ["冥衛二"]),
    ("hydra", "Hydra", "許德拉（冥衛三）", "moon", "pluto", "903", "500@999", None, ["冥衛三"]),
    ("kerberos", "Kerberos", "科伯羅司（冥衛四）", "moon", "pluto", "904", "500@999", None, ["冥衛四"]),
    ("styx", "Styx", "斯堤克斯（冥衛五）", "moon", "pluto", "905", "500@999", None, ["冥衛五"]),
    ("ceres", "Ceres", "穀神星", "dwarf-planet", "sun", "1;", "500@10", "1", ["1 Ceres"]),
    ("eris", "Eris", "鬩神星", "dwarf-planet", "sun", "136199;", "500@10", "136199", ["136199 Eris"]),
    ("haumea", "Haumea", "妊神星", "dwarf-planet", "sun", "136108;", "500@10", "136108", ["136108 Haumea"]),
    ("makemake", "Makemake", "鳥神星", "dwarf-planet", "sun", "136472;", "500@10", "136472", ["136472 Makemake"]),
    ("vesta", "Vesta", "灶神星", "asteroid", "sun", "4;", "500@10", "4", ["4 Vesta"]),
    ("pallas", "Pallas", "智神星", "asteroid", "sun", "2;", "500@10", "2", ["2 Pallas"]),
    ("eros", "Eros", "愛神星", "asteroid", "sun", "433;", "500@10", "433", ["433 Eros"]),
    ("bennu", "Bennu", "貝努", "asteroid", "sun", "101955;", "500@10", "101955", ["101955 Bennu"]),
    ("ryugu", "Ryugu", "龍宮", "asteroid", "sun", "162173;", "500@10", "162173", ["162173 Ryugu"]),
    ("halley", "1P/Halley", "哈雷彗星", "comet", "sun", "DES=1P;CAP;", "500@10", "1P", ["1P", "Halley"]),
    ("hale-bopp", "C/1995 O1 (Hale-Bopp)", "海爾－博普彗星", "comet", "sun", "DES=C/1995 O1;", "500@10", "C/1995 O1", ["Hale-Bopp", "C/1995 O1"]),
    ("churyumov-gerasimenko", "67P/Churyumov-Gerasimenko", "楚留莫夫－格拉希門克彗星（67P）", "comet", "sun", "DES=67P;CAP;", "500@10", "67P", ["67P"]),
    ("encke", "2P/Encke", "恩克彗星", "comet", "sun", "DES=2P;CAP;", "500@10", "2P", ["2P", "Encke"]),
]


def fetch(url: str, params: dict[str, str]) -> str:
    q = urllib.parse.urlencode(params, quote_via=urllib.parse.quote)
    req = urllib.request.Request(f"{url}?{q}", headers=UA)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001 — 重試三次後往上拋
            if attempt == 2:
                raise
            time.sleep(2)
    raise RuntimeError("unreachable")


def horizons_params(command: str, center: str) -> dict[str, str]:
    return {
        "format": "text", "COMMAND": f"'{command}'", "OBJ_DATA": "'YES'", "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'ELEMENTS'", "CENTER": f"'{center}'", "START_TIME": f"'JD{EPOCH_JD}'",
        "STOP_TIME": f"'JD{EPOCH_JD + 1}'", "STEP_SIZE": "'2d'", "REF_PLANE": "'FRAME'",
        "OUT_UNITS": "'KM-D'", "CSV_FORMAT": "'YES'",
    }


def horizons_url(command: str, center: str) -> str:
    return f"{HORIZONS}?{urllib.parse.urlencode(horizons_params(command, center), quote_via=urllib.parse.quote)}"


def parse_elements(text: str, command: str) -> dict[str, float]:
    m = re.search(r"\$\$SOE\s*(.*?)\s*\$\$EOE", text, re.S)
    if not m:
        raise RuntimeError(f"Horizons: no elements for {command}: {text[:400]}")
    cols = [c.strip() for c in m.group(1).splitlines()[0].split(",")]
    names = ["jd", "cal", "EC", "QR", "IN", "OM", "W", "Tp", "N", "MA", "TA", "A", "AD", "PR"]
    row = dict(zip(names, cols))
    return {k: float(row[k]) for k in names if k != "cal"}


def horizons_elements(command: str, center: str) -> tuple[dict[str, float], str, str]:
    text = fetch(HORIZONS, horizons_params(command, center))
    return parse_elements(text, command), text, horizons_url(command, center)


FIT_OFFSETS_DAYS = (20.0, 200.0, 2000.0)


def fit_text(command: str, center: str) -> str:
    params = horizons_params(command, center)
    del params["START_TIME"], params["STOP_TIME"], params["STEP_SIZE"]
    params["TLIST"] = "'" + ",".join(str(EPOCH_JD + d) for d in (0.0, *FIT_OFFSETS_DAYS)) + "'"
    return fetch(HORIZONS, params)


def fit_mean_motion(text: str, n0: float) -> float | None:
    """由多個曆元的平均黃經 λ=Ω+ω+M（Horizons 吻切要素）擬合長期平均運動（deg/day）。
    逐步拉長基線（20、200、2000 日），每一步用上一步的 n 決定整圈數，避免圈數模糊。"""
    m = re.search(r"\$\$SOE\s*(.*?)\s*\$\$EOE", text, re.S)
    if not m:
        return None
    rows = [[c.strip() for c in ln.split(",")] for ln in m.group(1).splitlines() if ln.strip()]
    if len(rows) < 1 + len(FIT_OFFSETS_DAYS):
        return None
    lon = [(float(r[0]), float(r[5]) + float(r[6]) + float(r[9])) for r in rows]  # OM + W + MA
    t0, l0 = lon[0]
    n = n0
    for t, l in lon[1:]:
        dt_days = t - t0
        turns = round((n * dt_days - (l - l0)) / 360.0)
        n = ((l - l0) + 360.0 * turns) / dt_days
    return n


def parse_mean_period_days(header: str) -> float | None:
    """衛星資料頁的平均公轉週期（日）。只在有效位數 ≥ 6 時採用（位數不足時不如吻切值）。"""
    m = re.search(r"Orbital period[^=\n]*=\s*([\d.]+)", header)
    if not m:
        return None
    digits = m.group(1).replace(".", "").lstrip("0")
    return float(m.group(1)) if len(digits) >= 6 else None


def parse_sat_radius(header: str) -> tuple[float | None, list[float] | None]:
    """Horizons 衛星資料頁的半徑：'Mean radius (km) = 1821.49' 或 'Radius (km) = 13.1 x11.1 x9.3'。"""
    m = re.search(r"[Rr]adius[^=\n]*\(km\)\s*=\s*([\d.]+)\s*x\s*([\d.]+)\s*x\s*([\d.]+)", header)
    if m:
        tri = [float(m.group(i)) for i in (1, 2, 3)]
        return round((tri[0] * tri[1] * tri[2]) ** (1 / 3), 3), tri
    m = re.search(r"[Mm]ean [Rr]adius[^=\n]*=\s*([\d.]+)", header) or re.search(r"[Rr]adius[^=\n]*\(km\)\s*=\s*([\d.]+)", header) or re.search(r"[Rr]adius[^=\n]*=\s*([\d.]+)", header)
    return (float(m.group(1)), None) if m else (None, None)


def sbdb_phys(sstr: str) -> tuple[dict[str, float], str]:
    url_params = {"sstr": sstr, "phys-par": "1"}
    data = json.loads(fetch(SBDB, url_params))
    out: dict[str, float] = {}
    for p in data.get("phys_par", []):
        if p.get("name") in ("diameter", "rot_per", "GM", "albedo", "extent") and p.get("value"):
            try:
                out[p["name"]] = float(p["value"])
            except ValueError:
                out[p["name"] + "_text"] = p["value"]  # type: ignore[assignment]
    return out, f"{SBDB}?{urllib.parse.urlencode(url_params)}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw-dir", default=None)
    ap.add_argument("--offline", action="store_true", help="不連網：重用 --raw-dir 內先前保存的 Horizons／SBDB 回應")
    args = ap.parse_args()
    root = pathlib.Path(__file__).resolve().parents[2]
    raw_dir = pathlib.Path(args.raw_dir) if args.raw_dir else None
    if raw_dir:
        raw_dir.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    target = root / "shared" / "catalog" / "worldBodies.json"
    if args.offline and target.exists():  # 離線重建：保留原擷取時間
        now = json.loads(target.read_text(encoding="utf-8"))["_meta"]["generatedAt"]
    bodies = []
    for bid, en, zh, kind, parent, command, center, sstr, aliases in BODIES:
        if args.offline:
            if not raw_dir:
                raise SystemExit("--offline 需要 --raw-dir")
            text = (raw_dir / f"horizons_{bid}.txt").read_text(encoding="utf-8")
            el, url = parse_elements(text, command), horizons_url(command, center)
        else:
            el, text, url = horizons_elements(command, center)
            if raw_dir:
                (raw_dir / f"horizons_{bid}.txt").write_text(text, encoding="utf-8")
        header = text.split("$$SOE")[0]
        sources = [{"title": f"NASA/JPL Horizons API — osculating elements of {en} (center {center}, ICRF, epoch JD {EPOCH_JD} TDB)", "url": url, "retrievedAt": now, "license": "NASA/JPL public data (US Government work)"}]
        radius, triaxial, rot_h, gm = None, None, None, None
        notes: list[str] = []
        if sstr and kind != "dwarf-planet" or bid in ("ceres", "eris", "haumea", "makemake", "pluto"):
            try:
                if args.offline and raw_dir:
                    phys = json.loads((raw_dir / f"sbdb_{bid}.json").read_text(encoding="utf-8"))
                    surl = f"{SBDB}?{urllib.parse.urlencode({'sstr': sstr or '', 'phys-par': '1'})}"
                else:
                    phys, surl = sbdb_phys(sstr or "")
                    if raw_dir:
                        (raw_dir / f"sbdb_{bid}.json").write_text(json.dumps(phys), encoding="utf-8")
                if "diameter" in phys:
                    radius = round(phys["diameter"] / 2, 4)
                rot_h = phys.get("rot_per")
                gm = phys.get("GM")
                sources.append({"title": f"NASA/JPL Small-Body Database API — physical parameters of {en}", "url": surl, "retrievedAt": now, "license": "NASA/JPL public data (US Government work)"})
            except Exception as exc:  # noqa: BLE001
                notes.append(f"SBDB 物理參數擷取失敗：{exc}")
        if radius is None:
            radius, triaxial = parse_sat_radius(header)
        synchronous = bool(re.search(r"[Rr]otational period\s*=\s*Synchronous", header)) or bool(re.search(r"Rot\. period[^=\n]*=\s*Synchronous", header, re.I))
        if kind == "moon" and rot_h is None and synchronous:
            rot_h = round(el["PR"] * 24, 6)
            notes.append("自轉週期取公轉週期（Horizons 資料頁標示 Synchronous）。")
        mean_period = parse_mean_period_days(header) if kind == "moon" else None
        mean_motion = el["N"]
        if kind == "moon" and not mean_period:
            fit_path = raw_dir / f"horizons_fit_{bid}.txt" if raw_dir else None
            if args.offline and fit_path and fit_path.exists():
                ftext = fit_path.read_text(encoding="utf-8")
            elif not args.offline:
                ftext = fit_text(command, center)
                if fit_path:
                    fit_path.write_text(ftext, encoding="utf-8")
                time.sleep(0.4)
            else:
                ftext = ""
            fitted = fit_mean_motion(ftext, el["N"]) if ftext else None
            if fitted and abs(fitted / el["N"] - 1) < 0.02:
                mean_motion = fitted
                notes.append("平均運動由 Horizons 四個曆元（+0、+20、+200、+2000 日）的平均黃經擬合（長期相位較吻切值穩定）；其餘要素為曆元的吻切值。")
        if mean_period:
            mean_motion = 360.0 / mean_period
            notes.append(f"平均運動取自 Horizons 資料頁的平均公轉週期 {mean_period} 日（長期相位較吻切值穩定）；其餘要素為吻切值。")
        if radius is None:
            notes.append("半徑無法自動解析；前端以最小可見尺寸顯示，並標示無資料。")
        bodies.append({
            "id": bid, "name": {"en": en, "zhTW": zh}, "aliases": aliases, "kind": kind, "parentId": parent,
            "horizonsCommand": command, "meanRadiusKm": radius, "triaxialRadiiKm": triaxial,
            "gmKm3S2": gm, "rotationPeriodHours": rot_h, "tidallyLocked": synchronous if kind == "moon" else None,
            "elements": {
                "frame": "ICRF", "centerId": parent, "epochJdTdb": el["jd"], "eccentricity": el["EC"],
                "periapsisKm": el["QR"], "inclinationDeg": el["IN"], "ascendingNodeDeg": el["OM"],
                "argPeriapsisDeg": el["W"], "meanAnomalyDeg": el["MA"], "meanMotionDegPerDay": mean_motion, "osculatingMeanMotionDegPerDay": el["N"],
                "semiMajorAxisKm": el["A"], "periodDays": el["PR"], "periapsisJdTdb": el["Tp"],
            },
            "provenance": "ephemeris-approx", "modelTier": "approx",
            "precisionNote": "吻切要素（單一曆元）＋二體 Kepler 傳播；離曆元越遠誤差越大，僅供視覺化與教學，不可作為星曆。",
            "sources": sources, "notes": notes,
        })
        if not args.offline:
            time.sleep(0.4)
        print(f"{bid:24s} n={mean_motion:.6f} meanP={mean_period} R={radius} tri={triaxial} rot_h={rot_h} e={el['EC']:.4f} a_km={el['A']:.4e} P_d={el['PR']:.4f} sync={synchronous}")
    out = {
        "_meta": {
            "generatedAt": now, "generator": "server/scripts/build_world_bodies.py", "epochJdTdb": EPOCH_JD,
            "method": "JPL Horizons osculating elements (REF_PLANE=FRAME → ICRF) + JPL SBDB physical parameters; two-body propagation in the frontend.",
        },
        "bodies": bodies,
    }
    target.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", target, len(bodies))


if __name__ == "__main__":
    main()
