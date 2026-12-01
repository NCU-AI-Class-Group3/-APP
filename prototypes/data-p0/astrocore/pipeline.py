"""最小資料管線 PoC：官方來源 → 擷取 → 欄位驗證 → 單位標準化 → 統一 JSON → 本機快取。

來源：
- NAIF pck00011.tpc（半徑、自轉）、gm_de440.tpc（GM）       → catalog_value
- JPL SSD Approximate elements Table 1（軌道要素）           → approximate_model
- JPL Horizons（指定時刻位置速度向量，DE441）                → high_precision_ephemeris
- NASA Exoplanet Archive pscomppars（系外行星）              → catalog_value
"""
from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

from . import kepler, naif, timescales, units
from .constants import G_SI
from .exoplanets import fetch_planets, parse_reflink
from .horizons import fetch_vectors

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_DIR = ROOT / "schemas"
NOW = lambda: datetime.now(timezone.utc).isoformat(timespec="seconds")  # noqa: E731

SOLAR_SYSTEM = [
    # id, naif, horizons, en, zh_TW, category, subcategory, parent, table1 key
    ("sun", 10, "10", "Sun", "太陽", "star", "main_sequence_star", None, None),
    ("mercury", 199, "199", "Mercury", "水星", "planet", "terrestrial", "sun", "mercury"),
    ("venus", 299, "299", "Venus", "金星", "planet", "terrestrial", "sun", "venus"),
    ("earth", 399, "399", "Earth", "地球", "planet", "terrestrial", "sun", "emb"),
    ("mars", 499, "499", "Mars", "火星", "planet", "terrestrial", "sun", "mars"),
    ("jupiter", 599, "599", "Jupiter", "木星", "planet", "gas_giant", "sun", "jupiter"),
    ("saturn", 699, "699", "Saturn", "土星", "planet", "gas_giant", "sun", "saturn"),
    ("uranus", 799, "799", "Uranus", "天王星", "planet", "ice_giant", "sun", "uranus"),
    ("neptune", 899, "899", "Neptune", "海王星", "planet", "ice_giant", "sun", "neptune"),
    ("moon", 301, "301", "Moon", "月球", "moon", "terrestrial", "earth", None),
]

DEFAULT_EXOPLANETS = ["TRAPPIST-1 e", "Proxima Cen b", "51 Peg b", "HD 209458 b", "Kepler-452 b"]


def _src(sid, title, publisher, url, license_, citation=None, version=None):
    d = {"id": sid, "title": title, "publisher": publisher, "url": url, "retrieved_at": NOW(), "license": license_}
    if citation:
        d["citation"] = citation
    if version:
        d["version"] = version
    return d


SOURCES = {
    "naif_pck00011": _src("naif_pck00011", "PCK pck00011.tpc (IAU WGCCRE 2015 rotation & shape)", "NASA NAIF",
                          "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc",
                          "NAIF generic kernel, publicly available; acknowledgement encouraged (naif.jpl.nasa.gov/naif/rules.html)"),
    "naif_gm_de440": _src("naif_gm_de440", "gm_de440.tpc (DE440 GM values)", "NASA NAIF",
                          "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc",
                          "NAIF generic kernel, publicly available; acknowledgement encouraged"),
    "jpl_approx_table1": _src("jpl_approx_table1", "Approximate Positions of the Planets, Table 1 (1800–2050)",
                              "NASA/JPL Solar System Dynamics", "https://ssd.jpl.nasa.gov/planets/approx_pos.html",
                              "No explicit license on page; SSD requests citation",
                              citation="NASA/JPL Solar System Dynamics. Approximate Positions of the Planets. https://ssd.jpl.nasa.gov"),
    "jpl_horizons": _src("jpl_horizons", "JPL Horizons API (VECTORS)", "NASA/JPL Solar System Dynamics",
                         "https://ssd.jpl.nasa.gov/api/horizons.api",
                         "No explicit license; SSD requests citation",
                         citation="NASA/JPL Solar System Dynamics, Horizons System. https://ssd.jpl.nasa.gov/horizons/"),
    "nasa_exoplanet_archive": _src("nasa_exoplanet_archive", "Planetary Systems Composite Parameters (pscomppars)",
                                   "NASA Exoplanet Archive (Caltech/IPAC)",
                                   "https://exoplanetarchive.ipac.caltech.edu/TAP/sync",
                                   "Acknowledgement required per exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html; cite per-parameter references (*_reflink)",
                                   citation="This research has made use of the NASA Exoplanet Archive, which is operated by the "
                                            "California Institute of Technology, under contract with NASA under the Exoplanet "
                                            "Exploration Program."),
}


def _q(value, unit, ref, pc=None, method=None, plus=None, minus=None):
    if value is None or (isinstance(value, float) and not math.isfinite(value)):
        return None
    d = {"value": float(value), "unit": unit, "source_ref": ref}
    if pc:
        d["precision_class"] = pc
    if method:
        d["method"] = method
    if plus is not None:
        d["uncertainty_plus"] = float(plus)
    if minus is not None:
        d["uncertainty_minus"] = float(minus)
    return d


def _clean(d: dict) -> dict:
    return {k: v for k, v in d.items() if v is not None}


def build_solar_system(epoch_utc: datetime) -> list[dict]:
    naif.load_text_kernels()
    gm_sun = naif.body_constants(10)["GM"][0]
    table = kepler.load_table1()
    epoch = timescales.time_record(epoch_utc)
    tdb_str = _jd_to_horizons_tdb(epoch["jd_tdb"])
    bodies = []
    for bid, nid, hcmd, en, zh, cat, sub, parent, tkey in SOLAR_SYSTEM:
        c = naif.body_constants(nid)
        missing, notes, refs = [], [], {"naif_pck00011", "naif_gm_de440", "jpl_horizons"}
        phys = {}
        if c["RADII"]:
            a_, b_, c_ = c["RADII"]
            phys["radius_equatorial"] = _q(a_, "km", "naif_pck00011", "catalog_value")
            phys["radius_polar"] = _q(c_, "km", "naif_pck00011", "catalog_value")
            phys["radius_mean"] = _q((a_ * b_ * c_) ** (1 / 3), "km", "naif_pck00011", "derived",
                                     "volumetric mean (a·b·c)^(1/3) of PCK triaxial radii")
        else:
            missing += ["radius"]
        if c["GM"]:
            gm = c["GM"][0]
            phys["gm"] = _q(gm, "km^3/s^2", "naif_gm_de440", "catalog_value")
            phys["mass"] = _q(units.gm_km3_s2_to_mass_kg(gm), "kg", "naif_gm_de440", "derived",
                              f"mass = GM / G, G = {G_SI} (CODATA 2018); limited by G uncertainty ~2.2e-5")
            if phys.get("radius_mean"):
                phys["surface_gravity"] = _q(units.surface_gravity_m_s2(gm, phys["radius_mean"]["value"]), "m/s^2",
                                             "naif_gm_de440", "derived", "g = GM / R_mean^2 (no rotation/oblateness)")
        else:
            missing += ["mass", "gm"]
        if c["PM"] and c["PM"][1]:
            w1 = c["PM"][1]
            phys["rotation_period_sidereal"] = _q(360.0 / abs(w1), "d", "naif_pck00011", "derived",
                                                  "P = 360° / |W1| (IAU rotation model prime-meridian rate)")
            phys["rotation_retrograde"] = w1 < 0
        if bid == "jupiter":
            notes.append("Jupiter rotation is System III (magnetic field) rate from IAU model.")
        if bid == "sun":
            notes.append("Sun rotation is IAU Carrington-type rate; actual solar rotation is latitude-dependent.")

        orbit = None
        if tkey:
            r = table["elements"][tkey]
            refs.add("jpl_approx_table1")
            orbit = _clean({
                "model": "keplerian_mean_elements", "center_id": "sun", "frame": "ECLIPJ2000",
                "epoch_jd_tdb": 2451545.0,
                "semi_major_axis": _q(r["a"][0], "au", "jpl_approx_table1", "approximate_model"),
                "eccentricity": r["e"][0],
                "inclination": _q(r["I"][0], "deg", "jpl_approx_table1", "approximate_model"),
                "longitude_ascending_node": _q(r["long_node"][0], "deg", "jpl_approx_table1", "approximate_model"),
                "longitude_perihelion": _q(r["long_peri"][0], "deg", "jpl_approx_table1", "approximate_model"),
                "mean_longitude": _q(r["L"][0], "deg", "jpl_approx_table1", "approximate_model"),
                "orbital_period_sidereal": _q(kepler.orbital_period_days(r["a"][0], gm_sun), "d", "naif_gm_de440",
                                              "derived", "Kepler 3rd law with GM_sun (DE440), planet mass neglected"),
                "rates_per_century": {k: v[1] for k, v in r.items()},
                "valid_jd_tdb_range": table["valid_jd_tdb_range"],
                "source_ref": "jpl_approx_table1", "precision_class": "approximate_model",
            })
            if tkey == "emb":
                notes.append("Orbit elements are for the Earth-Moon barycenter, not Earth's center (offset ≈ 4,670 km).")
        elif bid == "moon":
            missing.append("orbit")
            notes.append("No mean-element orbit in Phase 0; use Horizons geocentric state vectors.")

        center = "500@399" if bid == "moon" else ("500@0" if bid == "sun" else "500@10")
        center_id = {"500@399": "earth", "500@0": "ssb", "500@10": "sun"}[center]
        hv = fetch_vectors(hcmd, center, tdb_str, _jd_to_horizons_tdb(epoch["jd_tdb"] + 1 / 1440), "1 d", "FRAME")
        s = hv["states"][0]
        state = {"body_id": bid, "center_id": center_id, "frame": "ICRF",
                 "epoch": {"jd_tdb": s["jd_tdb"], "utc_iso": epoch["utc_iso"], "jd_utc": epoch["jd_utc"],
                           "jd_tt": epoch["jd_tt"]},
                 "position_km": list(s["position_km"]), "velocity_km_s": list(s["velocity_km_s"]),
                 "aberration": "geometric", "precision_class": "high_precision_ephemeris",
                 "source_ref": "jpl_horizons", "stale": hv["cache"]["stale"]}
        _validate_state(state)

        body = _clean({
            "schema_version": "0.1.0-draft", "id": bid,
            "external_ids": {"naif_id": nid, "horizons_command": hcmd},
            "names": {"en": en, "zh_TW": zh}, "category": cat, "subcategory": sub,
            "system_id": "solar-system", "parent_id": parent,
            "physical": _clean(phys), "orbit": orbit, "state": state,
            "sources": [SOURCES[k] for k in sorted(refs)],
            "quality": {"precision_class": "catalog_value", "missing_fields": missing, "notes": notes},
            "updated_at": NOW(),
        })
        body["parent_id"] = parent  # 必填欄位，太陽為 null，不可被 _clean 移除
        bodies.append(body)
    return bodies


def _jd_to_horizons_tdb(jd_tdb: float) -> str:
    """Horizons 接受 'JD 2461375.5' 格式；以 TDB 解讀（TIME_TYPE=TDB）。"""
    return f"JD {jd_tdb:.9f}"


def _validate_state(state: dict) -> None:
    for k in ("position_km", "velocity_km_s"):
        v = state[k]
        if len(v) != 3 or not all(isinstance(x, (int, float)) and math.isfinite(x) for x in v):
            raise ValueError(f"invalid {k}: {v}")
    if math.hypot(*state["velocity_km_s"]) > 1000:
        raise ValueError("velocity magnitude implausible (>1000 km/s) — unit error?")


def exoplanet_slug(pl_name: str) -> str:
    s = "".join(ch.lower() if ch.isalnum() else "-" for ch in pl_name)
    while "--" in s:
        s = s.replace("--", "-")
    return s.strip("-")


def normalize_exoplanet(row: dict) -> dict:
    """Exoplanet Archive 列 → CelestialBody。保留原始單位（R_earth、M_earth）並另算 km/kg。缺值寫入 missing_fields。"""
    required = ["pl_name", "hostname"]
    for k in required:
        if not row.get(k):
            raise ValueError(f"exoplanet row missing required field {k}")
    missing = [k for k in ("pl_rade", "pl_bmasse", "pl_orbper", "pl_orbsmax", "sy_dist") if row.get(k) is None]
    ref = "nasa_exoplanet_archive"
    rade, bm = row.get("pl_rade"), row.get("pl_bmasse")
    phys = _clean({
        "radius_mean": _q(units.convert_length(rade, "R_earth", "km"), "km", ref, "derived",
                          "pl_rade × IAU nominal R_earth (6378.1 km)") if rade is not None else None,
        "mass": _q(units.mass_to_kg(bm, "M_earth"), "kg", ref, "derived",
                   f"pl_bmasse × IAU nominal GM_earth / G; mass provenance: {row.get('pl_bmassprov')}")
        if bm is not None else None,
        "equilibrium_temperature": _q(row.get("pl_eqt"), "K", ref, "catalog_value"),
    })
    if rade is not None and bm is not None:
        gm = units.mass_to_kg(bm, "M_earth") * G_SI / 1e9
        phys["surface_gravity"] = _q(units.surface_gravity_m_s2(gm, phys["radius_mean"]["value"]), "m/s^2", ref,
                                     "derived", "g = GM / R^2 from catalog radius and mass")
    notes = []
    if row.get("pl_bmassprov") and "Msini" in str(row.get("pl_bmassprov")):
        notes.append("Mass is a minimum mass (M sin i) — true mass may be larger.")
    refs = {k: parse_reflink(row.get(f"{k}_reflink")) for k in ("pl_rade", "pl_bmasse", "pl_orbper")}
    for k, r in refs.items():
        if r and r["calculated"]:
            notes.append(f"{k} is an Archive-calculated value (not directly measured): {r['url']}")
    if row.get("pl_bmassprov") == "M-R relationship":
        notes.append("Mass estimated from a mass-radius relationship, not measured.")
        if "mass" in phys:
            phys["mass"]["precision_class"] = "derived"
    orbit = _clean({
        "model": "catalog_elements", "center_id": "star:" + exoplanet_slug(row["hostname"]), "frame": "SKY_PLANE",
        "semi_major_axis": _q(row.get("pl_orbsmax"), "au", ref, "catalog_value"),
        "eccentricity": row.get("pl_orbeccen"),
        "inclination": _q(row.get("pl_orbincl"), "deg", ref, "catalog_value"),
        "orbital_period_sidereal": _q(row.get("pl_orbper"), "d", ref, "catalog_value"),
        "source_ref": ref, "precision_class": "catalog_value",
    })
    star = _clean({
        "host_name": row["hostname"],
        "distance": _q(row.get("sy_dist"), "pc", ref, "catalog_value"),
        "ra_deg": row.get("ra"), "dec_deg": row.get("dec"),
        "discovery_method": row.get("discoverymethod"), "discovery_year": row.get("disc_year"),
    })
    src = dict(SOURCES[ref])
    ref_txt = "; ".join(f"{k}: {r['label']} <{r['url']}>" for k, r in refs.items() if r)
    src["citation"] = src["citation"] + (f" Parameter references — {ref_txt}" if ref_txt else "")
    if row.get("pl_pubdate"):
        src["version"] = f"pl_pubdate {row['pl_pubdate']}"
    return {
        "schema_version": "0.1.0-draft", "id": "exoplanet:" + exoplanet_slug(row["pl_name"]),
        "external_ids": {"exoplanet_archive_pl_name": row["pl_name"]},
        "names": {"en": row["pl_name"], "zh_TW": row["pl_name"]},
        "category": "exoplanet", "subcategory": "unknown",
        "system_id": exoplanet_slug(row["hostname"]), "parent_id": "star:" + exoplanet_slug(row["hostname"]),
        "physical": phys, "orbit": orbit, "star_system": star, "sources": [src],
        "quality": {"precision_class": "catalog_value", "missing_fields": missing,
                    "notes": notes + ["Chinese name not standardized; English designation used."]},
        "updated_at": NOW(),
    }


def validate_bodies(bodies: list[dict]) -> list[str]:
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource

    body_schema = json.loads((SCHEMA_DIR / "celestial-body.schema.json").read_text(encoding="utf-8"))
    state_schema = json.loads((SCHEMA_DIR / "ephemeris-state.schema.json").read_text(encoding="utf-8"))
    registry = Registry().with_resources([
        (state_schema["$id"], Resource.from_contents(state_schema)),
        (body_schema["$id"], Resource.from_contents(body_schema)),
    ])
    v = Draft202012Validator(body_schema, registry=registry)
    errors = []
    seen = set()
    for b in bodies:
        if b["id"] in seen:
            errors.append(f"duplicate id {b['id']}")
        seen.add(b["id"])
        for e in v.iter_errors(b):
            errors.append(f"{b.get('id')}: {'/'.join(map(str, e.path))}: {e.message}")
    return errors


def run(epoch_utc: datetime, exoplanets: list[str] | None = None) -> dict:
    bodies = build_solar_system(epoch_utc)
    exo = fetch_planets(exoplanets or DEFAULT_EXOPLANETS)
    for row in exo["rows"]:
        bodies.append(normalize_exoplanet(row))
    found = {r["pl_name"] for r in exo["rows"]}
    not_found = [n for n in (exoplanets or DEFAULT_EXOPLANETS) if n not in found]
    errors = validate_bodies(bodies)
    return {"generated_at": NOW(), "epoch_utc": epoch_utc.isoformat(), "bodies": bodies,
            "exoplanets_not_found": not_found, "schema_errors": errors}
