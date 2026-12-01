import { describe, expect, it } from 'vitest';
import { J2000_JD } from '../../core/time';
import { AU_KM } from '../../core/units';
import { length, sub } from '../../core/vector';
import { ELEMENTS, eclipticPositionKm, orbitalPeriodDays, solveKepler, RATES, TABLE1_META, planetEclipticKm } from './kepler';
import { errorMetrics } from './errorMetrics';
import { HORIZONS, horizonsRows } from './horizonsFixture';
import { PLANET_KEYS } from './kepler';

// ── 原 poc.test.js：kepler（4 項）────────────────────────────────────────────
describe('kepler', () => {
  it('solves Kepler equation', () => {
    const E = solveKepler(1.2, 0.3);
    expect(E - 0.3 * Math.sin(E)).toBeCloseTo(1.2, 10);
  });
  it('Earth stays within perihelion/aphelion bounds for a year', () => {
    for (let d = 0; d < 366; d += 5) {
      const r = length(eclipticPositionKm(ELEMENTS.earth, null, J2000_JD + d)) / AU_KM;
      expect(r).toBeGreaterThan(0.982);
      expect(r).toBeLessThan(1.018);
    }
  });
  it('orbit closes after one period', () => {
    const el = ELEMENTS.mars;
    const T = orbitalPeriodDays(el.a);
    const a = eclipticPositionKm(el, null, J2000_JD + 100);
    const b = eclipticPositionKm(el, null, J2000_JD + 100 + T);
    expect(length(sub(a, b))).toBeLessThan(1);
  });
  it('Earth period ~365.25 d, Neptune ~165 yr', () => {
    expect(orbitalPeriodDays(1)).toBeCloseTo(365.25, 0);
    expect(orbitalPeriodDays(ELEMENTS.neptune.a) / 365.25).toBeGreaterThan(164);
    expect(orbitalPeriodDays(ELEMENTS.neptune.a) / 365.25).toBeLessThan(166);
  });
});

// ── 原 jpl-table1-and-metrics.test.js：官方 Table 1 資料完整性（2 項）────────────────
describe('official JPL Table 1 data integrity (values come from tools/fetch-jpl-table1.mjs, not typed)', () => {
  it('has provenance metadata', () => {
    expect(TABLE1_META.source).toBe('https://ssd.jpl.nasa.gov/planets/approx_pos.html');
    expect(TABLE1_META.validity).toMatch(/1800.*2050/);
    expect(Date.parse(TABLE1_META.retrievedAt)).toBeGreaterThan(0);
  });
  it('spot-checks against the official page (guards against hand-typed/remembered values)', () => {
    // 這三個變化率曾因憑記憶輸入而錯誤（誤用 Table 2a 數值）。
    expect(RATES.saturn.varpi).toBe(-0.41897216);
    expect(RATES.uranus.varpi).toBe(0.40805281);
    expect(RATES.neptune.varpi).toBe(-0.32241464);
    expect(ELEMENTS.earth).toMatchObject({ a: 1.00000261, e: 0.01671123, node: 0 }); // EM Bary 列
    expect(Object.keys(ELEMENTS)).toHaveLength(8);
  });
});

// ── 原 jpl-table1-and-metrics.test.js：誤差指標（3 項）──────────────────────────────
describe('error metrics are separate quantities', () => {
  const v = (x: number, y: number, z: number) => ({ x, y, z });
  it('pure radial error: no angular error', () => {
    const m = errorMetrics(v(2, 0, 0), v(1, 0, 0));
    expect(m.radialKm).toBe(1);
    expect(m.lonArcsec).toBe(0);
    expect(m.latArcsec).toBe(0);
    expect(m.angle3dArcsec).toBe(0);
  });
  it('pure longitude offset: no radial error, lat 0', () => {
    const m = errorMetrics(v(Math.cos(1e-4), Math.sin(1e-4), 0), v(1, 0, 0));
    expect(m.radialKm).toBeCloseTo(0, 12);
    expect(m.lonArcsec).toBeCloseTo(1e-4 * 206264.806, 3);
    expect(m.latArcsec).toBe(0);
  });
  it('pure latitude offset', () => {
    const m = errorMetrics(v(Math.cos(1e-4), 0, Math.sin(1e-4)), v(1, 0, 0));
    expect(m.latArcsec).toBeCloseTo(1e-4 * 206264.806, 3);
    expect(m.lonArcsec).toBe(0);
  });
});

// ── 原 jpl-crossval.test.js（9 項）：舊版回歸護欄（三維誤差／日心距離，角秒），門檻不變 ──────────
const LEGACY_LIMIT: Record<string, number> = { mercury: 20, venus: 30, earth: 15, mars: 80, jupiter: 400, saturn: 700, uranus: 250, neptune: 120 };
describe('Kepler model vs NASA/JPL Horizons (1900-2050) — legacy regression guard', () => {
  for (const name of PLANET_KEYS) {
    it(name, () => {
      for (const v of horizonsRows(name).filter((x) => x.jdTdb < 2470000)) {
        const err = length(sub(planetEclipticKm(name, v.jdTdb), v.positionKm));
        expect((err / length(v.positionKm)) * 206264.806).toBeLessThan(LEGACY_LIMIT[name] ?? 0);
      }
    });
  }
  it('exposes (does not hide) degradation outside the window: 2100 error exceeds 2026 for Saturn', () => {
    const rows = horizonsRows('saturn');
    const at = (jd: number) => {
      const v = rows.find((x) => x.jdTdb === jd);
      if (!v) throw new Error('missing epoch');
      return length(sub(planetEclipticKm('saturn', jd), v.positionKm));
    };
    expect(at(2488068.5)).toBeGreaterThan(at(2461375.5));
  });
});

// ── 原 jpl-table1-and-metrics.test.js：模型限制 vs 產品視覺門檻（16 項）＋參考定義（1 項）──────────────
// (a) 模型限制＝此近似式實際達到的精度（實測，略高於實測值的回歸護欄）；(b) 產品驗收門檻＝提案，待 A／D／產品負責人確認。
const MODEL_LIMIT: Record<string, { lon: number; lat: number; radialKm: number; vecKm: number }> = {
  mercury: { lon: 12, lat: 1.2, radialKm: 1.2e3, vecKm: 3.5e3 }, venus: { lon: 17, lat: 1.2, radialKm: 4.5e3, vecKm: 9e3 },
  earth: { lon: 7, lat: 1, radialKm: 4e3, vecKm: 6e3 }, mars: { lon: 65, lat: 2.5, radialKm: 2.2e4, vecKm: 8e4 },
  jupiter: { lon: 340, lat: 8, radialKm: 6.2e5, vecKm: 1.3e6 }, saturn: { lon: 600, lat: 22, radialKm: 2.1e6, vecKm: 4.8e6 },
  uranus: { lon: 90, lat: 2.5, radialKm: 1.4e6, vecKm: 1.4e6 }, neptune: { lon: 50, lat: 1.5, radialKm: 1.1e6, vecKm: 1.3e6 },
};
const PRODUCT_GATE = { angle3dArcsec: 900 /* 0.25° */, vecRelative: 0.005 /* 日心距離的 0.5% */ };

describe('Kepler model vs Horizons, each metric on its own (1900-2050)', () => {
  for (const name of PLANET_KEYS) {
    it(`${name}: model limits`, () => {
      const L = MODEL_LIMIT[name];
      if (!L) throw new Error('no limit');
      for (const v of horizonsRows(name).filter((x) => x.jdTdb < 2470000)) {
        const m = errorMetrics(planetEclipticKm(name, v.jdTdb), v.positionKm);
        expect(Math.abs(m.lonArcsec)).toBeLessThan(L.lon);
        expect(Math.abs(m.latArcsec)).toBeLessThan(L.lat);
        expect(Math.abs(m.radialKm)).toBeLessThan(L.radialKm);
        expect(m.vec3dKm).toBeLessThan(L.vecKm);
      }
    });
    it(`${name}: product visual gate (proposal)`, () => {
      for (const v of horizonsRows(name).filter((x) => x.jdTdb < 2470000)) {
        const m = errorMetrics(planetEclipticKm(name, v.jdTdb), v.positionKm);
        expect(m.angle3dArcsec).toBeLessThan(PRODUCT_GATE.angle3dArcsec);
        expect(m.vec3dKm / length(v.positionKm)).toBeLessThan(PRODUCT_GATE.vecRelative);
      }
    });
  }
});

describe('reference definition', () => {
  it('fixture is Sun-centered (500@10) barycenters, TDB, ecliptic J2000, km', () => {
    expect(HORIZONS.definition).toMatch(/ecliptic and mean equinox of J2000/);
    expect(HORIZONS.definition).toMatch(/TDB/);
    const h = (HORIZONS.headers['mars/sun'] ?? []).join('\n');
    expect(h).toMatch(/Center body name: Sun \(10\)/);
    expect(h).toMatch(/Ecliptic of J2000\.0/);
    expect(h).toMatch(/KM-S/);
    expect(h).toMatch(/GEOMETRIC/);
    expect((HORIZONS.headers['mars/sun'] ?? [])[0]).toMatch(/Barycenter \(4\)/);
  });
});
