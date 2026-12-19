import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../physics';
import * as r from './radiation';

describe('光球輻射', () => {
  const T = r.SOLAR_EFFECTIVE_TEMPERATURE_K.value;
  it('Stefan–Boltzmann：標稱 R☉、T_eff 重現 IAU 標稱光度（0.1% 內）', () => {
    const L = r.blackbodyLuminosityW(PHYSICS.rSunM, T);
    expect(Math.abs(L / r.SOLAR_LUMINOSITY_W.value - 1)).toBeLessThan(1e-3);
  });
  it('1 AU 輻照度約 1361 W/m²（IAU 標稱太陽常數，0.1% 內）', () => {
    expect(Math.abs(r.irradianceWPerM2(r.SOLAR_LUMINOSITY_W.value, PHYSICS.auM) / 1361 - 1)).toBeLessThan(1e-3);
  });
  it('Wien：5772 K 峰值約 502 nm，且確為 Planck 函數的數值極大', () => {
    const peak = r.wienPeakWavelengthM(T);
    expect(peak * 1e9).toBeCloseTo(502.04, 1);
    const b0 = r.planckSpectralRadiance(peak, T);
    expect(r.planckSpectralRadiance(peak * 0.99, T)).toBeLessThan(b0);
    expect(r.planckSpectralRadiance(peak * 1.01, T)).toBeLessThan(b0);
  });
  it('Planck 函數對波長積分 × π = σT⁴（數值積分 0.1% 內）', () => {
    // 對數等距梯形積分，50 nm – 200 μm
    const n = 4000;
    const a = Math.log(5e-8);
    const b = Math.log(2e-4);
    let sum = 0;
    for (let i = 0; i <= n; i += 1) {
      const lam = Math.exp(a + ((b - a) * i) / n);
      const w = i === 0 || i === n ? 0.5 : 1;
      sum += w * r.planckSpectralRadiance(lam, T) * lam;
    }
    const integral = (sum * (b - a)) / n;
    expect(Math.abs((Math.PI * integral) / r.radiantExitanceWPerM2(T) - 1)).toBeLessThan(1e-3);
  });
  it('極短波長不產生 NaN（指數溢位時趨近 0）', () => {
    expect(r.planckSpectralRadiance(1e-10, 300)).toBe(0);
  });
  it('臨邊昏暗：中心 1、邊緣 0.4、單調；μ 與日面半徑換算', () => {
    expect(r.eddingtonLimbDarkening(1)).toBe(1);
    expect(r.eddingtonLimbDarkening(0)).toBeCloseTo(0.4, 12);
    expect(r.eddingtonLimbDarkening(0.5)).toBeGreaterThan(r.eddingtonLimbDarkening(0.4));
    expect(r.muFromDiskRadius(0)).toBe(1);
    expect(r.muFromDiskRadius(1)).toBe(0);
    expect(r.muFromDiskRadius(0.6)).toBeCloseTo(0.8, 12);
  });
  it('灰大氣：τ = 2/3 處 T = T_eff；表面 τ=0 約 0.841 T_eff', () => {
    expect(r.eddingtonTemperatureK(2 / 3, T)).toBeCloseTo(T, 9);
    expect(r.eddingtonTemperatureK(0, T) / T).toBeCloseTo(0.5 ** 0.25, 12);
  });
  it('非法輸入拋 RangeError', () => {
    expect(() => r.planckSpectralRadiance(0, T)).toThrow(RangeError);
    expect(() => r.planckSpectralRadiance(5e-7, Number.NaN)).toThrow(RangeError);
    expect(() => r.eddingtonLimbDarkening(1.2)).toThrow(RangeError);
    expect(() => r.muFromDiskRadius(-0.1)).toThrow(RangeError);
    expect(() => r.wienPeakWavelengthM(0)).toThrow(RangeError);
  });
});
