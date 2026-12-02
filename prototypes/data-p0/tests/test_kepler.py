import math

import pytest

from astrocore import frames, kepler
from astrocore.constants import AU_KM


@pytest.mark.parametrize("e", [0.0, 0.0167, 0.2056, 0.5, 0.9, 0.99])
@pytest.mark.parametrize("m", [-3.0, -0.5, 0.0, 0.1, 1.0, 3.1])
def test_kepler_solver_residual(e, m):
    ecc = kepler.solve_kepler(m, e)
    assert abs(ecc - e * math.sin(ecc) - math.remainder(m, 2 * math.pi)) < 1e-11


def test_kepler_rejects_hyperbolic():
    with pytest.raises(ValueError):
        kepler.solve_kepler(1.0, 1.2)


def test_table1_validity_window():
    with pytest.raises(ValueError):
        kepler.approx_heliocentric_ecliptic_au("mars", 2_300_000.0)
    with pytest.raises(KeyError):
        kepler.approx_heliocentric_ecliptic_au("pluto", 2_451_545.0)


def test_mars_approx_vs_horizons_fixture(horizons_eclip):
    """近似模型 vs Horizons（DE441）：Mars 在 2026-12-01 的誤差應遠小於 JPL 名目上限的 3 倍（120″）。"""
    from astrocore.horizons import parse_vectors
    s = parse_vectors(horizons_eclip)["states"][0]
    approx = [c * AU_KM for c in kepler.approx_heliocentric_ecliptic_au("mars", s.jd_tdb)]
    err = frames.angular_separation_arcsec(approx, s.position_km)
    assert err < 120
    # 也確認不是「意外地太準」（若 < 0.01″ 可能誤用了高精度資料）
    assert err > 0.01


def test_orbital_period_earth():
    gm_sun = 1.3271244004127942e11  # gm_de440.tpc BODY10_GM（測試常數，對應下載檔內容）
    assert kepler.orbital_period_days(1.00000261, gm_sun) == pytest.approx(365.256, abs=0.01)
