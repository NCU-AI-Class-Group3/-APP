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
import math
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


# 繞「冥王星—凱倫」質心運行的小衛星。以冥王星本體為中心的吻切要素會被冥王星自己的擺動（約 2130 km）污染：
# 冥衛五的週期會變成 69 日（實際約 20.2 日），次序也會排錯；改以質心向量擬合平均軌道。
CIRCUMBINARY = ("nix", "hydra", "kerberos", "styx")
CIRCUMBINARY_CENTER = "500@9"
MEAN_SPAN_DAYS, MEAN_STEP_DAYS = 2000, 5
CHARON_GM_KM3S2 = 106.10  # Horizons 901 資料頁（PLU060；Brozović & Jacobson 2024）

# Horizons 資料頁的自轉週期欄位是空白，但 IAU 自轉模型的自轉率與平均公轉率相同（同步自轉）。
# 自轉率（deg/day）：Archinal et al. (2018), Report of the IAU WGCCRE 2015, Celest. Mech. Dyn. Astr. 130:22。
IAU_SYNCHRONOUS_DEG_PER_DAY = {"titan": 22.5769768, "charon": 56.3625225, "proteus": 320.7655228}


def fetch_vectors(command: str, center: str, start_jd: float, days: float, step_days: int) -> str:
    return fetch(HORIZONS, {
        "format": "text", "COMMAND": f"'{command}'", "OBJ_DATA": "'NO'", "MAKE_EPHEM": "'YES'", "EPHEM_TYPE": "'VECTORS'",
        "CENTER": f"'{center}'", "START_TIME": f"'JD{start_jd}'", "STOP_TIME": f"'JD{start_jd + days}'", "STEP_SIZE": f"'{step_days}d'",
        "REF_PLANE": "'FRAME'", "OUT_UNITS": "'KM-S'", "VEC_TABLE": "'2'", "CSV_FORMAT": "'YES'",
    })


def parse_vectors(text: str) -> list[tuple[float, list[float], list[float]]]:
    m = re.search(r"\$\$SOE\s*(.*?)\s*\$\$EOE", text, re.S)
    if not m:
        raise RuntimeError(f"Horizons: no vectors: {text[:400]}")
    rows = [[c.strip() for c in ln.split(",")] for ln in m.group(1).splitlines() if ln.strip()]
    return [(float(c[0]), [float(x) for x in c[2:5]], [float(x) for x in c[5:8]]) for c in rows]


def _cross(a: list[float], b: list[float]) -> list[float]:
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def _dot(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def _unit(a: list[float]) -> list[float]:
    n = math.sqrt(_dot(a, a))
    return [x / n for x in a]


def fit_mean_orbit(rows: list[tuple[float, list[float], list[float]]], n0_deg_per_day: float) -> dict[str, float]:
    """近圓軌道的平均要素：平均半徑、平均軌道面、黃經對時間的迴歸（平均運動），以及半徑的一階諧波（離心率）。
    曆元為第一列的時刻。只適用於離心率很小的軌道（e² 項忽略）。"""
    normals = [_unit(_cross(p, v)) for _, p, v in rows]
    w = _unit([sum(n[i] for n in normals) for i in range(3)])
    node = _unit(_cross([0.0, 0.0, 1.0], w))
    m = _cross(w, node)
    t0 = rows[0][0]
    ts, lon, rad = [], [], []
    for t, p, _ in rows:
        raw = math.degrees(math.atan2(_dot(p, m), _dot(p, node)))
        if lon:
            guess = lon[-1] + n0_deg_per_day * (t - t0 - ts[-1])
            raw += 360.0 * round((guess - raw) / 360.0)
        ts.append(t - t0)
        lon.append(raw)
        rad.append(math.sqrt(_dot(p, p)))
    k = len(ts)
    tm, lm = sum(ts) / k, sum(lon) / k
    n = sum((t - tm) * (x - lm) for t, x in zip(ts, lon)) / sum((t - tm) ** 2 for t in ts)
    lam0 = lm - n * tm
    a = sum(rad) / k
    # r ≈ a(1 − k·cosλ − h·sinλ)
    ec = -2.0 * sum((r / a - 1) * math.cos(math.radians(lam0 + n * t)) for r, t in zip(rad, ts)) / k
    es = -2.0 * sum((r / a - 1) * math.sin(math.radians(lam0 + n * t)) for r, t in zip(rad, ts)) / k
    e = math.hypot(ec, es)
    peri = math.degrees(math.atan2(es, ec)) % 360.0
    ma = (lam0 - peri) % 360.0
    period = 360.0 / n
    return {"jd": t0, "EC": e, "QR": a * (1 - e), "IN": math.degrees(math.acos(w[2])), "OM": math.degrees(math.atan2(node[1], node[0])) % 360.0,
            "W": peri, "MA": ma, "N": n, "A": a, "PR": period, "Tp": t0 - (ma if ma <= 180 else ma - 360) / n}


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
    ap.add_argument("--only", default=None, help="只更新這些 id（逗號分隔），其餘沿用現有檔案")
    args = ap.parse_args()
    only = set(args.only.split(",")) if args.only else None
    root = pathlib.Path(__file__).resolve().parents[2]
    raw_dir = pathlib.Path(args.raw_dir) if args.raw_dir else None
    if raw_dir:
        raw_dir.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    target = root / "shared" / "catalog" / "worldBodies.json"
    if args.offline and target.exists():  # 離線重建：保留原擷取時間
        now = json.loads(target.read_text(encoding="utf-8"))["_meta"]["generatedAt"]
    previous = json.loads(target.read_text(encoding="utf-8")) if only else None
    kept = {b["id"]: b for b in previous["bodies"]} if previous else {}
    bodies = []
    for bid, en, zh, kind, parent, command, center, sstr, aliases in BODIES:
        if only and bid not in only:
            bodies.append(kept[bid])
            continue
        if bid in CIRCUMBINARY:
            center = CIRCUMBINARY_CENTER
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
        iau_rate = IAU_SYNCHRONOUS_DEG_PER_DAY.get(bid)
        if iau_rate and abs(iau_rate / el["N"] - 1) < 0.01:
            synchronous, rot_h = True, round(360.0 / iau_rate * 24, 6)
            notes.append("自轉週期取自 IAU WGCCRE 2015 自轉模型；自轉率與平均公轉率相同（同步自轉）。")
            sources.append({"title": f"Archinal et al. (2018), Report of the IAU Working Group on Cartographic Coordinates and Rotational Elements: 2015 — {en}", "url": "https://doi.org/10.1007/s10569-017-9805-5", "retrievedAt": now, "license": "citation"})
        barycentric = None
        if bid in CIRCUMBINARY:
            vec_path = raw_dir / f"horizons_vec_{bid}.txt" if raw_dir else None
            if args.offline and vec_path:
                vtext = vec_path.read_text(encoding="utf-8")
            else:
                vtext = fetch_vectors(command, center, EPOCH_JD, MEAN_SPAN_DAYS, MEAN_STEP_DAYS)
                if vec_path:
                    vec_path.write_text(vtext, encoding="utf-8")
            system_gm = float(re.search(r"Keplerian GM\s*:\s*([\d.E+-]+)", text).group(1)) / 86400.0**2  # type: ignore[union-attr]
            el = fit_mean_orbit(parse_vectors(vtext), el["N"])
            barycentric = {"companionId": "charon", "companionMassFraction": round(CHARON_GM_KM3S2 / system_gm, 6)}
            notes.append(f"繞冥王星—凱倫質心的平均軌道：由 Horizons {MEAN_SPAN_DAYS} 日的質心位置擬合（每 {MEAN_STEP_DAYS} 日一點），不是單一曆元的吻切要素。")
        mean_period = parse_mean_period_days(header) if kind == "moon" and not barycentric else None
        mean_motion = el["N"]
        if kind == "moon" and not mean_period and not barycentric:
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
                **({"barycentric": barycentric} if barycentric else {}),
            },
            "provenance": "ephemeris-approx", "modelTier": "approx",
            "precisionNote": "質心平均軌道＋二體 Kepler 傳播；忽略雙星造成的短週期擾動，僅供視覺化與教學，不可作為星曆。" if barycentric else "吻切要素（單一曆元）＋二體 Kepler 傳播；離曆元越遠誤差越大，僅供視覺化與教學，不可作為星曆。",
            "sources": sources, "notes": notes,
        })
        if not args.offline:
            time.sleep(0.4)
        print(f"{bid:24s} n={mean_motion:.6f} meanP={mean_period} R={radius} tri={triaxial} rot_h={rot_h} e={el['EC']:.4f} a_km={el['A']:.4e} P_d={el['PR']:.4f} sync={synchronous}")
    out = {
        "_meta": {
            "generatedAt": previous["_meta"]["generatedAt"] if previous else now, **({"partialUpdateAt": now, "partialUpdateIds": sorted(only)} if only else {}), "generator": "server/scripts/build_world_bodies.py", "epochJdTdb": EPOCH_JD,
            "method": "JPL Horizons osculating elements (REF_PLANE=FRAME → ICRF) + JPL SBDB physical parameters; two-body propagation in the frontend.",
        },
        "bodies": bodies,
    }
    target.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", target, len(bodies))


if __name__ == "__main__":
    main()
