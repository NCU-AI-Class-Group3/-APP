import json
from pathlib import Path

import pytest

from astrocore import pipeline
from astrocore.exoplanets import _adql_quote, parse_reflink

SAMPLE = Path(__file__).resolve().parents[1] / "data" / "samples" / "bodies.sample.json"

ROW = {
    "pl_name": "Test-1 b", "hostname": "Test-1", "sy_dist": 12.3, "pl_rade": 1.0, "pl_bmasse": 1.0,
    "pl_bmassprov": "Mass", "pl_orbper": 10.0, "pl_orbsmax": 0.1, "pl_orbeccen": 0.0, "pl_orbincl": 89.0,
    "pl_eqt": 300, "discoverymethod": "Transit", "disc_year": 2020, "ra": 10.0, "dec": -5.0,
    "pl_rade_reflink": "<a refstr=X_2020 href=https://ui.adsabs.harvard.edu/abs/x target=ref> X et al. 2020</a>",
    "pl_bmasse_reflink": "<a refstr=CALCULATED_VALUE href=/docs/pscp_calc.html target=_blank>Calculated Value</a>",
    "pl_orbper_reflink": None, "pl_pubdate": "2020-01",
}


def test_sample_file_validates_against_schema():
    data = json.loads(SAMPLE.read_text(encoding="utf-8"))
    assert pipeline.validate_bodies(data["bodies"]) == []
    ids = [b["id"] for b in data["bodies"]]
    for required in ["sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune", "moon"]:
        assert required in ids
    assert sum(1 for i in ids if i.startswith("exoplanet:")) >= 3


def test_sample_physical_sanity():
    data = {b["id"]: b for b in json.loads(SAMPLE.read_text(encoding="utf-8"))["bodies"]}
    earth = data["earth"]["physical"]
    assert earth["mass"]["value"] == pytest.approx(5.972e24, rel=1e-3)
    assert earth["surface_gravity"]["value"] == pytest.approx(9.82, abs=0.01)
    assert data["venus"]["physical"]["rotation_retrograde"] is True
    assert data["uranus"]["physical"]["rotation_retrograde"] is True
    assert data["mars"]["orbit"]["orbital_period_sidereal"]["value"] == pytest.approx(686.98, abs=0.05)
    assert data["moon"]["state"]["center_id"] == "earth"
    # 月地距離 356,000–407,000 km
    assert 356_000 < sum(c * c for c in data["moon"]["state"]["position_km"]) ** 0.5 < 407_000
    for b in data.values():
        assert b["sources"], b["id"]
        assert all(s["license"] for s in b["sources"])


def test_no_display_scaled_fields_in_scientific_data():
    text = SAMPLE.read_text(encoding="utf-8")
    for banned in ("scene_", "display_scale", "render_radius"):
        assert banned not in text


def test_normalize_exoplanet_units_and_flags():
    b = pipeline.normalize_exoplanet(ROW)
    assert b["id"] == "exoplanet:test-1-b"
    assert b["physical"]["radius_mean"]["value"] == pytest.approx(6378.1)
    assert b["physical"]["mass"]["unit"] == "kg"
    assert any("calculated" in n for n in b["quality"]["notes"])
    assert pipeline.validate_bodies([b]) == []


def test_normalize_exoplanet_missing_values():
    row = dict(ROW, pl_rade=None, pl_bmasse=None, sy_dist=None)
    b = pipeline.normalize_exoplanet(row)
    assert set(b["quality"]["missing_fields"]) >= {"pl_rade", "pl_bmasse", "sy_dist"}
    assert "radius_mean" not in b["physical"] and "surface_gravity" not in b["physical"]
    assert pipeline.validate_bodies([b]) == []


def test_normalize_exoplanet_rejects_missing_required():
    with pytest.raises(ValueError):
        pipeline.normalize_exoplanet(dict(ROW, pl_name=None))


def test_schema_rejects_bad_records():
    b = pipeline.normalize_exoplanet(ROW)
    bad = json.loads(json.dumps(b))
    bad["physical"]["mass"]["unit"] = "pounds"
    bad["id"] = "Bad ID"
    errs = pipeline.validate_bodies([bad, b, b])
    assert any("unit" in e for e in errs)
    assert any("Bad ID" in e or "pattern" in e for e in errs)
    assert any("duplicate" in e for e in errs)


def test_reflink_and_adql_quote():
    r = parse_reflink(ROW["pl_bmasse_reflink"])
    assert r["calculated"] and r["url"].startswith("https://exoplanetarchive")
    assert parse_reflink(None) is None
    assert _adql_quote("O'Brien b") == "'O''Brien b'"
    with pytest.raises(ValueError):
        _adql_quote("x'; drop table ps;--")
