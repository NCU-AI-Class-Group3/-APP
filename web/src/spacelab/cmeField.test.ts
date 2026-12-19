import { describe, expect, it } from 'vitest';
import { buildCmeScene, earthInsideCone } from './cmeField';

describe('CME 前緣 3D 圖層資料', () => {
  it('前緣頂點都在半徑 r 的球面上、與軸夾角不超過半角；側邊由日面到前緣', () => {
    const p = { distanceRsun: 120, halfWidthDeg: 40, directionDeg: 25 };
    const d = buildCmeScene(p);
    expect(d.positions.length).toBe(d.segments * 6);
    expect(d.positions.every(Number.isFinite)).toBe(true);
    const ax = [Math.cos((25 * Math.PI) / 180), Math.sin((25 * Math.PI) / 180), 0];
    let onFront = 0;
    let atSurface = 0;
    for (let i = 0; i < d.positions.length; i += 3) {
      const v = [d.positions[i]!, d.positions[i + 1]!, d.positions[i + 2]!];
      const r = Math.hypot(v[0]!, v[1]!, v[2]!);
      const ang = (Math.acos(Math.min(1, (v[0]! * ax[0]! + v[1]! * ax[1]!) / r)) * 180) / Math.PI;
      expect(ang).toBeLessThanOrEqual(40.01);
      if (Math.abs(r - 120) < 1e-3) onFront += 1;
      else {
        expect(r).toBeCloseTo(1, 4);
        atSurface += 1;
      }
    }
    expect(onFront).toBeGreaterThan(100);
    expect(atSurface).toBe(12);
  });
  it('正對地球（方向 0°）時前緣鼻端在 +X 軸上', () => {
    const d = buildCmeScene({ distanceRsun: 50, halfWidthDeg: 30, directionDeg: 0 });
    let maxX = 0;
    for (let i = 0; i < d.positions.length; i += 3) maxX = Math.max(maxX, d.positions[i]!);
    expect(maxX).toBeCloseTo(50, 4);
  });
  it('地球是否在圓錐內：只看方向與半角', () => {
    expect(earthInsideCone(30, 0)).toBe(true);
    expect(earthInsideCone(30, 30)).toBe(true);
    expect(earthInsideCone(30, -31)).toBe(false);
    expect(earthInsideCone(60, 90)).toBe(false);
  });
  it('非法輸入拋 RangeError', () => {
    expect(() => buildCmeScene({ distanceRsun: 0.5, halfWidthDeg: 30, directionDeg: 0 })).toThrow(RangeError);
    expect(() => buildCmeScene({ distanceRsun: 50, halfWidthDeg: 0, directionDeg: 0 })).toThrow(RangeError);
    expect(() => buildCmeScene({ distanceRsun: 50, halfWidthDeg: 30, directionDeg: Number.NaN })).toThrow(RangeError);
    expect(() => earthInsideCone(120, 0)).toThrow(RangeError);
  });
});
