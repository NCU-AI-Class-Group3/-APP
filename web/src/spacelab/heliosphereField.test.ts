import { describe, expect, it } from 'vitest';
import { buildParkerScene } from './heliosphereField';

const base = { speedKmS: 400, siderealPeriodDays: 25.38, earthDistanceRsun: 215.03, arms: 8, maxAu: 3 };

describe('Parker 螺旋 3D 圖層資料', () => {
  it('全在黃道面、有限值、線段數 = arms × 240', () => {
    const d = buildParkerScene(base);
    expect(d.stats.segments).toBe(8 * 240);
    expect(d.positions.length).toBe(d.stats.segments * 6);
    expect(d.positions.every(Number.isFinite)).toBe(true);
    for (let i = 2; i < d.positions.length; i += 3) expect(d.positions[i]).toBe(0);
  });
  it('第一條線（金色）通過地球：r = 地球距離時落在 +X 軸上', () => {
    const d = buildParkerScene(base);
    let best = Infinity;
    for (let i = 0; i < 240 * 6; i += 3) {
      const x = d.positions[i]!;
      const y = d.positions[i + 1]!;
      best = Math.min(best, Math.hypot(x - base.earthDistanceRsun, y));
    }
    // 取樣間距約 2.7 R☉；最近取樣點離地球應在一個取樣間距內
    expect(best).toBeLessThan(3);
    expect(d.colors[0]).toBeCloseTo(1, 6);
  });
  it('由北方看磁力線向順時針方向後彎（太陽逆時針自轉）：同一條線上 r 增加時方位角遞減', () => {
    const d = buildParkerScene({ ...base, arms: 1 });
    let prev = Math.atan2(d.positions[1]!, d.positions[0]!);
    let total = 0;
    for (let i = 3; i < 240 * 6; i += 6) {
      const a = Math.atan2(d.positions[i + 1]!, d.positions[i]!);
      let dA = a - prev;
      if (dA > Math.PI) dA -= 2 * Math.PI;
      if (dA < -Math.PI) dA += 2 * Math.PI;
      expect(dA).toBeLessThanOrEqual(1e-9);
      total += dA;
      prev = a;
    }
    expect(total).toBeLessThan(-1);
  });
  it('讀數：1 AU、400 km/s 螺旋角約 45°；風速加倍螺旋變直', () => {
    const a = buildParkerScene(base).stats;
    const b = buildParkerScene({ ...base, speedKmS: 800 }).stats;
    expect(a.spiralAngleDeg).toBeGreaterThan(43);
    expect(a.spiralAngleDeg).toBeLessThan(49);
    expect(b.spiralAngleDeg).toBeLessThan(a.spiralAngleDeg);
    expect(b.pathLengthAu).toBeLessThan(a.pathLengthAu);
  });
  it('非法輸入拋 RangeError', () => {
    expect(() => buildParkerScene({ ...base, arms: 0 })).toThrow(RangeError);
    expect(() => buildParkerScene({ ...base, maxAu: Number.NaN })).toThrow(RangeError);
    expect(() => buildParkerScene({ ...base, earthDistanceRsun: 0 })).toThrow(RangeError);
  });
});
