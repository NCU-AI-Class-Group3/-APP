import { describe, expect, it } from 'vitest';
import { magnetopause } from '../science';
import { MAGNETOSPHERE_L_SHELLS, buildMagnetosphereScene } from './earthField';

const quiet = { densityCm3: 5, speedKmS: 400, bzNt: 0, mach: 8 };
const storm = { densityCm3: 30, speedKmS: 900, bzNt: -20, mach: 8 };

describe('地球磁層 3D 圖層資料', () => {
  it('陣列長度一致、全為有限值、線段數正確', () => {
    const d = buildMagnetosphereScene(quiet);
    expect(d.positions.length).toBe(d.colors.length);
    expect(d.positions.length % 6).toBe(0);
    expect(d.stats.segments).toBe(d.positions.length / 6);
    expect(d.positions.every(Number.isFinite)).toBe(true);
    expect(d.colors.every((c) => c >= 0 && c <= 1)).toBe(true);
    expect(d.stats.fieldLines).toBe(MAGNETOSPHERE_L_SHELLS.length * 12);
  });
  it('讀數與科學層一致（平靜：磁層頂約 10–11 R_E，震波在其外）', () => {
    const d = buildMagnetosphereScene(quiet);
    expect(d.stats.standoffRe).toBeCloseTo(magnetopause.shue1998(0, d.stats.dynamicPressureNPa).standoffRe, 12);
    expect(d.stats.standoffRe).toBeGreaterThan(9.5);
    expect(d.stats.standoffRe).toBeLessThan(11.5);
    expect(d.stats.bowShockRe).toBeGreaterThan(d.stats.standoffRe);
  });
  it('沒有任何磁力線頂點落在磁層頂之外；沒有任何頂點在地球內或超出尾向截斷', () => {
    for (const p of [quiet, storm]) {
      const d = buildMagnetosphereScene(p);
      const mp = magnetopause.shue1998(p.bzNt, d.stats.dynamicPressureNPa);
      let maxSunward = 0;
      for (let i = 0; i < d.positions.length; i += 3) {
        const x = d.positions[i]!;
        const r = Math.hypot(x, d.positions[i + 1]!, d.positions[i + 2]!);
        expect(r).toBeGreaterThan(0.999);
        expect(x).toBeGreaterThanOrEqual(-40.001);
        // 磁力線顏色為藍綠（R 分量小於 G）
        if (d.colors[i]! < d.colors[i + 1]! && d.colors[i + 2]! > d.colors[i]!) {
          const theta = Math.min(Math.acos(x / r), (175 * Math.PI) / 180);
          expect(r).toBeLessThanOrEqual(magnetopause.magnetopauseRadiusRe(mp, theta) + 1e-4);
        }
        maxSunward = Math.max(maxSunward, x);
      }
      expect(maxSunward).toBeCloseTo(d.stats.bowShockRe, 3);
    }
  });
  it('太陽風增強：磁層頂內縮、被裁切的磁力線變多', () => {
    const a = buildMagnetosphereScene(quiet);
    const b = buildMagnetosphereScene(storm);
    expect(b.stats.standoffRe).toBeLessThan(a.stats.standoffRe);
    expect(b.stats.standoffRe).toBeLessThan(6.6); // 同步軌道暴露
    expect(b.stats.clippedLines).toBeGreaterThan(a.stats.clippedLines);
  });
  it('非法輸入由科學層拋 RangeError', () => {
    expect(() => buildMagnetosphereScene({ ...quiet, speedKmS: Number.NaN })).toThrow(RangeError);
    expect(() => buildMagnetosphereScene({ ...quiet, mach: 0.5 })).toThrow(RangeError);
  });
});
