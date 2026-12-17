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

import { buildTrappedParticle, mergeSegments, PARTICLE_MAX_STEPS } from './earthField';

describe('捕獲粒子 3D 軌跡（Boris 積分）', () => {
  it('10 MeV 質子 L=3、60°：留在殼層附近、向西漂移約一圈、|u| 守恆', () => {
    const d = buildTrappedParticle({ species: 'proton', energyEv: 1e7, l: 3, pitchDeg: 60 });
    expect(d.stats.end).toBe('maxSteps');
    expect(d.stats.truncated).toBe(false);
    expect(d.positions.every(Number.isFinite)).toBe(true);
    expect(d.positions.length).toBe(d.stats.segments * 6);
    for (let i = 0; i < d.positions.length; i += 3) {
      const r = Math.hypot(d.positions[i]!, d.positions[i + 1]!, d.positions[i + 2]!);
      expect(r).toBeGreaterThan(1.5);
      expect(r).toBeLessThan(3.4);
    }
    expect(d.stats.driftDeg).toBeLessThan(-300); // 質子向西
    expect(d.stats.driftDeg).toBeGreaterThan(-420);
    expect(d.stats.maxSpeedDrift).toBeLessThan(1e-9);
  });
  it('電子向東漂移', () => {
    const d = buildTrappedParticle({ species: 'electron', energyEv: 3e6, l: 4, pitchDeg: 70 });
    expect(d.stats.driftDeg).toBeGreaterThan(0);
  });
  it('損失錐內的粒子沉降：在 100 km 高度停止', () => {
    const d = buildTrappedParticle({ species: 'proton', energyEv: 1e7, l: 3, pitchDeg: 3 });
    expect(d.stats.end).toBe('stopped');
    const n = d.positions.length;
    expect(Math.hypot(d.positions[n - 3]!, d.positions[n - 2]!, d.positions[n - 1]!)).toBeLessThan(1.05);
  });
  it('步數上限：積分不滿一圈時如實標示 truncated', () => {
    const d = buildTrappedParticle({ species: 'proton', energyEv: 1e6, l: 2, pitchDeg: 60 });
    expect(d.stats.steps).toBe(PARTICLE_MAX_STEPS);
    expect(d.stats.truncated).toBe(true);
    expect(Math.abs(d.stats.driftDeg)).toBeLessThan(300);
  });
  it('mergeSegments：串接並略過 null', () => {
    const a = { positions: new Float32Array([1, 2, 3, 4, 5, 6]), colors: new Float32Array(6).fill(0.5) };
    const m = mergeSegments(a, null, a);
    expect(m.positions.length).toBe(12);
    expect(m.colors.length).toBe(12);
    expect(m.positions[6]).toBe(1);
  });
});

describe('磁層圖層：日側壓縮（鏡像偶極概念）', () => {
  it('壓縮模式：線段皆有限；日側 L=10 磁力線最遠點比純偶極近；不超出磁層頂', () => {
    const base = { densityCm3: 5, speedKmS: 400, bzNt: 0, mach: 8 };
    const plain = buildMagnetosphereScene(base);
    const comp = buildMagnetosphereScene({ ...base, compressed: true });
    expect(comp.positions.every(Number.isFinite)).toBe(true);
    expect(comp.stats.fieldLines).toBe(plain.stats.fieldLines);
    expect(comp.stats.standoffRe).toBe(plain.stats.standoffRe);
    // 藍色磁力線線段（顏色比例 0.3:0.79:0.94）在日地連線附近的最大 x
    const maxFieldX = (d: typeof plain): number => {
      let m = 0;
      for (let i = 0; i < d.positions.length; i += 3) {
        const isField = Math.abs(d.colors[i]! / d.colors[i + 2]! - 0.3 / 0.94) < 1e-3;
        if (isField && Math.abs(d.positions[i + 1]!) < 1e-6 && Math.abs(d.positions[i + 2]!) < 0.5) m = Math.max(m, d.positions[i]!);
      }
      return m;
    };
    expect(maxFieldX(plain)).toBeCloseTo(10, 1);
    expect(maxFieldX(comp)).toBeLessThan(9.5);
    expect(maxFieldX(comp)).toBeGreaterThan(6);
    expect(maxFieldX(comp)).toBeLessThan(comp.stats.standoffRe);
  });
});
