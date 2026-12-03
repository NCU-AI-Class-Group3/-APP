import { describe, expect, it } from 'vitest';
import { AU_KM } from '../core/units';
import { distance, length, sub, vec3, type Vec3 } from '../core/vector';
import { AstronomyEngineProvider } from './astronomyEngineProvider';
import fixture from './fixtures/horizons-helio-icrf.json';

/**
 * Horizons 精度回歸（負責人：C）。
 * 參考：NASA/JPL Horizons（DE441 與衛星星曆），日心（太陽本體中心）、ICRF、幾何位置、TDB，本體中心。
 * 由 server/scripts/fetch_horizons_fixture.py 產生；8 個曆元，1850–2150。
 *
 * 驗收：八大行星的日心方向角誤差 < 36″（ROADMAP Phase 1）。
 * 另設「回歸護欄」＝ 2026-12-01 實測最大值略為放寬，用來偵測引擎或轉換被改壞；護欄不是精度宣稱。
 */
const ARCSEC_PER_RAD = (180 / Math.PI) * 3600;
const ACCEPTANCE_ARCSEC = 36;

const toVec = (a: readonly number[]): Vec3 => vec3(a[0] ?? NaN, a[1] ?? NaN, a[2] ?? NaN);
const angleArcsec = (p: Vec3, r: Vec3): number => {
  const c = (p.x * r.x + p.y * r.y + p.z * r.z) / (length(p) * length(r));
  return Math.acos(Math.min(1, Math.max(-1, c))) * ARCSEC_PER_RAD;
};

type Row = { jdTdb: number; positionKm: number[]; velocityKmS: number[] };
const rows = (id: string): Row[] => {
  const r = (fixture.bodies as Record<string, Row[]>)[id];
  if (!r) throw new Error(`no fixture for ${id}`);
  return r;
};

// 回歸護欄：2026-12-01 對 8 個曆元的實測最大值（註解中）× 約 1.25。三維誤差 km、方向角 ″、速度相對誤差
const GUARD: Record<string, { vecKm: number; angleArcsec: number; velRel: number }> = {
  mercury: { vecKm: 4_500, angleArcsec: 18, velRel: 4e-4 }, //   3,633 km  14.42″  3.08e-4
  venus: { vecKm: 4_500, angleArcsec: 9, velRel: 6e-5 }, //      3,609 km   6.69″  4.16e-5
  earth: { vecKm: 2_800, angleArcsec: 1.6, velRel: 6e-5 }, //    2,178 km   1.25″  4.52e-5
  mars: { vecKm: 5_200, angleArcsec: 4.2, velRel: 5e-5 }, //     4,159 km   3.31″  3.74e-5
  jupiter: { vecKm: 47_000, angleArcsec: 11, velRel: 2.7e-4 }, // 37,760 km   8.78″  2.12e-4
  saturn: { vecKm: 165_000, angleArcsec: 24, velRel: 2.3e-4 }, // 131,622 km 19.19″  1.83e-4
  uranus: { vecKm: 300_000, angleArcsec: 22, velRel: 2e-4 }, //  236,322 km 17.25″  1.56e-4
  neptune: { vecKm: 553_000, angleArcsec: 24.5, velRel: 4.5e-4 }, // 442,047 km 19.34″ 3.59e-4
};

const PLANETS = Object.keys(GUARD);
const provider = new AstronomyEngineProvider();

describe('AstronomyEngineProvider vs JPL Horizons (heliocentric ICRF, body centers, 1850–2150)', () => {
  it('fixture covers 8 planets + moon at 8 epochs with the documented definition', () => {
    expect(fixture._meta.definition).toContain('ICRF');
    expect(fixture._meta.definition).toContain('500@10');
    for (const id of [...PLANETS, 'moon']) expect(rows(id)).toHaveLength(8);
    expect(fixture.headers.earth[0]).toContain('Earth (399)'); // 地球本體，不是地月質心 (3)
  });

  for (const id of PLANETS) {
    it(`${id}: direction error < ${ACCEPTANCE_ARCSEC}″ at every epoch, within regression guard`, () => {
      const g = GUARD[id]!;
      for (const row of rows(id)) {
        const s = provider.getState(id, row.jdTdb);
        const ref = toVec(row.positionKm);
        const refV = toVec(row.velocityKmS);
        const ang = angleArcsec(s.positionKm, ref);
        expect(ang).toBeLessThan(ACCEPTANCE_ARCSEC);
        expect(ang).toBeLessThan(g.angleArcsec);
        expect(distance(s.positionKm, ref)).toBeLessThan(g.vecKm);
        expect(distance(s.velocityKmS!, refV) / length(refV)).toBeLessThan(g.velRel);
      }
    });
  }

  it('moon: geocentric position error < 50 km and geocentric direction < 15″ at every epoch', () => {
    // 月球對太陽的方向誤差不具意義；改以地心向量檢查（ELP 截斷模型）
    const earth = rows('earth');
    rows('moon').forEach((row, i) => {
      const geoRef = sub(toVec(row.positionKm), toVec(earth[i]!.positionKm));
      const geo = sub(provider.getState('moon', row.jdTdb).positionKm, provider.getState('earth', row.jdTdb).positionKm);
      expect(distance(geo, geoRef)).toBeLessThan(50);
      expect(angleArcsec(geo, geoRef)).toBeLessThan(15);
    });
  });

  it('earth is the body center, not the Earth–Moon barycenter', () => {
    // 地球中心到地月質心約 4,670 km；若誤用 EMB，誤差會遠大於 2,000 km 護欄。
    const row = rows('earth')[4]!; // 2026-12-01
    expect(distance(provider.getState('earth', row.jdTdb).positionKm, toVec(row.positionKm))).toBeLessThan(2_000);
  });

  it('heliocentric distances are physically plausible (0.3–31 au)', () => {
    for (const id of PLANETS) for (const row of rows(id)) {
      const au = length(provider.getState(id, row.jdTdb).positionKm) / AU_KM;
      expect(au).toBeGreaterThan(0.3);
      expect(au).toBeLessThan(31);
    }
  });
});
