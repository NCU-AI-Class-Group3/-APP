import math
from datetime import datetime, timezone

import pytest

from astrocore import frames, timescales, units
from astrocore.constants import AU_KM, LIGHT_YEAR_KM


def test_exact_definitions():
    assert AU_KM == 149_597_870.7
    assert LIGHT_YEAR_KM == pytest.approx(9_460_730_472_580.8, rel=1e-15)
    assert units.convert_length(1, "pc", "au") == pytest.approx(206_264.806_247, rel=1e-11)


def test_length_roundtrip():
    for u in ("m", "km", "au", "ly", "pc", "R_earth", "R_jup", "R_sun"):
        assert units.convert_length(units.convert_length(123.456, u, "ly"), "ly", u) == pytest.approx(123.456, rel=1e-14)


def test_unit_errors():
    with pytest.raises(units.UnitError):
        units.convert_length(1, "furlong", "km")
    with pytest.raises(units.UnitError):
        units.mass_to_kg(1, "M_moon")


def test_against_astropy_units():
    import astropy.units as u
    assert units.convert_length(1, "ly", "km") == pytest.approx((1 * u.lyr).to(u.km).value, rel=1e-14)
    assert units.mass_to_kg(1, "M_earth") == pytest.approx((1 * u.M_earth).to(u.kg).value, rel=1e-12)


def test_jd_known_values():
    # J2000.0 = 2000-01-01 12:00 → JD 2451545.0；Meeus 例 7.a：1957-10-04.81 → 2436116.31
    assert timescales.calendar_to_jd(2000, 1, 1, 12) == 2451545.0
    assert timescales.calendar_to_jd(1957, 10, 4.81) == pytest.approx(2436116.31, abs=1e-9)
    y, m, d, f = timescales.jd_to_calendar(2436116.31)
    assert (y, m, d) == (1957, 10, 4) and f == pytest.approx(0.81, abs=1e-9)


def test_leap_seconds():
    utc = lambda *a: datetime(*a, tzinfo=timezone.utc)  # noqa: E731
    assert timescales.tai_minus_utc(utc(2016, 12, 31, 23, 59, 59)) == 36
    assert timescales.tai_minus_utc(utc(2017, 1, 1)) == 37
    assert timescales.tai_minus_utc(utc(2026, 12, 1)) == 37
    with pytest.raises(ValueError):
        timescales.tai_minus_utc(utc(1960, 1, 1))
    with pytest.raises(ValueError):
        timescales.utc_to_jd_tt(datetime(2026, 1, 1))  # naive datetime 拒絕


@pytest.mark.parametrize("dt", [
    datetime(1980, 1, 6, tzinfo=timezone.utc),
    datetime(2000, 1, 1, 12, tzinfo=timezone.utc),
    datetime(2017, 1, 1, 0, 0, 1, tzinfo=timezone.utc),
    datetime(2026, 12, 1, tzinfo=timezone.utc),
    datetime(2045, 7, 4, 6, 30, tzinfo=timezone.utc),
])
def test_time_scales_vs_astropy(dt):
    from astropy.time import Time
    t = Time(dt.strftime("%Y-%m-%dT%H:%M:%S"), scale="utc")
    # float64 JD 的解析度約 40 µs；容差 100 µs
    assert abs(timescales.utc_to_jd_tt(dt) - t.tt.jd) * 86400 < 1e-4
    assert abs(timescales.utc_to_jd_tdb(dt) - t.tdb.jd) * 86400 < 1e-4


def test_icrf_to_ecliptic_matches_horizons(horizons_icrf, horizons_eclip):
    from astrocore.horizons import parse_vectors
    a = parse_vectors(horizons_icrf)
    b = parse_vectors(horizons_eclip)
    assert a["frame"] == "ICRF" and b["frame"] == "ECLIPJ2000"
    for sa, sb in zip(a["states"], b["states"]):
        rot = frames.icrf_to_eclipj2000(sa.position_km)
        assert frames.norm([rot[i] - sb.position_km[i] for i in range(3)]) < 1e-3  # < 1 m
        back = frames.eclipj2000_to_icrf(rot)
        assert frames.norm([back[i] - sa.position_km[i] for i in range(3)]) < 1e-6


def test_spherical_roundtrip_and_separation():
    v = frames.spherical_to_cartesian(2.5, 123.4, -45.6)
    r, lon, lat = frames.cartesian_to_spherical(v)
    assert (r, lon, lat) == pytest.approx((2.5, 123.4, -45.6))
    assert frames.angular_separation_arcsec((1, 0, 0), (math.cos(1e-6), math.sin(1e-6), 0)) == pytest.approx(
        math.degrees(1e-6) * 3600, rel=1e-6)
