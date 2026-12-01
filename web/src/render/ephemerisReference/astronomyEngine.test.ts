import * as Astronomy from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import { icrfToEcliptic } from '../../core/frames';
import { julianDateTdbToDate } from '../../core/time';
import { AU_KM } from '../../core/units';
import { vec3, type Vec3 } from '../../core/vector';
import { errorMetrics } from './errorMetrics';
import { horizonsRows } from './horizonsFixture';
import { PLANET_KEYS, planetEclipticKm, type PlanetKey } from './kepler';

/**
 * 正式前端星曆引擎 astronomy-engine（A 選定、C 實作 Provider）與 NASA/JPL Horizons 的對照——只讀取、不替換任何東西。
 * 目的：量化「既有 Kepler 原型」與「正式引擎」的相對精度，供 A／C 決定 B 的 Kepler 參考實作要不要保留。
 * 比較對象同 Kepler：行星系統質心（地球＝EMB；astronomy-engine 提供 Body.EMB），日心，ECLIPJ2000，1900–2050 的 4–5 個曆元。
 * 注意：astronomy-engine 的外行星是「本體中心」，Horizons 參考為系統質心，兩者差最大數千 km（含在誤差內）。
 */
const BODY: Record<PlanetKey, Astronomy.Body> = {
  mercury: Astronomy.Body.Mercury, venus: Astronomy.Body.Venus, earth: Astronomy.Body.EMB, mars: Astronomy.Body.Mars,
  jupiter: Astronomy.Body.Jupiter, saturn: Astronomy.Body.Saturn, uranus: Astronomy.Body.Uranus, neptune: Astronomy.Body.Neptune,
};

function engineEclipticKm(id: PlanetKey, jdTdb: number): Vec3 {
  const v = Astronomy.HelioVector(BODY[id], julianDateTdbToDate(jdTdb)); // EQJ（≈ICRF），AU
  return icrfToEcliptic(vec3(v.x * AU_KM, v.y * AU_KM, v.z * AU_KM));
}

// 量測（2026-12-01）：最壞三維向量誤差 km／三維方向角角秒；門檻略高於實測，為回歸護欄。
const ENGINE_LIMIT: Record<PlanetKey, { vecKm: number; angleArcsec: number }> = {
  mercury: { vecKm: 4e3, angleArcsec: 12 }, venus: { vecKm: 5e3, angleArcsec: 10 }, earth: { vecKm: 3e3, angleArcsec: 4 },
  mars: { vecKm: 6e3, angleArcsec: 6 }, jupiter: { vecKm: 3.5e4, angleArcsec: 9 }, saturn: { vecKm: 8e4, angleArcsec: 13 },
  uranus: { vecKm: 2.2e5, angleArcsec: 16 }, neptune: { vecKm: 4.5e5, angleArcsec: 22 },
};

const INNER = new Set<PlanetKey>(['mercury', 'venus', 'earth']);

describe('astronomy-engine vs Horizons (1900–2050), compared with the Kepler prototype', () => {
  for (const id of PLANET_KEYS) {
    it(`${id}: within regression limits; Kepler prototype is ${INNER.has(id) ? 'comparable' : 'never better'}`, () => {
      const L = ENGINE_LIMIT[id];
      for (const row of horizonsRows(id).filter((r) => r.jdTdb < 2470000)) {
        const eng = errorMetrics(engineEclipticKm(id, row.jdTdb), row.positionKm);
        const kep = errorMetrics(planetEclipticKm(id, row.jdTdb), row.positionKm);
        expect(eng.vec3dKm).toBeLessThan(L.vecKm);
        expect(eng.angle3dArcsec).toBeLessThan(L.angleArcsec);
        // ROADMAP Phase 1 驗收：與 Horizons 相差 < 0.01°（36″）
        expect(eng.angle3dArcsec).toBeLessThan(36);
        // 實測：火星～海王星在每個取樣曆元，正式引擎的三維誤差都不大於 Kepler 近似；
        // 水星、金星、地月質心兩者同量級（Kepler 在部分曆元反而較小），不做優劣斷言。
        if (!INNER.has(id)) expect(eng.vec3dKm).toBeLessThanOrEqual(kep.vec3dKm);
      }
    });
  }
});
