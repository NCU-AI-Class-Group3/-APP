import { describe, expect, it } from 'vitest';
import { advanceLongitudeDeg, shearLagDeg, siderealPeriodDays, siderealRateDegPerDay, SNODGRASS_ULRICH_1990_DOPPLER } from './rotation';

describe('差動自轉（S&U 1990 光球 Doppler，approx）', () => {
  it('係數為負責人指定值', () => {
    expect(SNODGRASS_ULRICH_1990_DOPPLER).toEqual({ aDegPerDay: 14.713, bDegPerDay: -2.396, cDegPerDay: -1.787 });
  });

  it('赤道：14.713 deg/day → 週期約 24.47 天（不是 25.05 天）', () => {
    expect(siderealRateDegPerDay(0)).toBeCloseTo(14.713, 12);
    expect(siderealPeriodDays(0)).toBeCloseTo(360 / 14.713, 10);
    expect(siderealPeriodDays(0)).toBeGreaterThan(24.46);
    expect(siderealPeriodDays(0)).toBeLessThan(24.48);
  });

  it('極點：A+B+C = 10.530 deg/day → 約 34.19 天', () => {
    expect(siderealRateDegPerDay(90)).toBeCloseTo(14.713 - 2.396 - 1.787, 12);
    expect(siderealPeriodDays(90)).toBeCloseTo(360 / 10.53, 8);
  });

  it('60°：sin²=0.75 手算 11.9108 deg/day', () => {
    const expected = 14.713 - 2.396 * 0.75 - 1.787 * 0.5625;
    expect(siderealRateDegPerDay(60)).toBeCloseTo(expected, 10);
    expect(siderealRateDegPerDay(60)).toBeCloseTo(11.9108, 3);
  });

  it('南北對稱、隨緯度單調遞減', () => {
    let prev = Infinity;
    for (let lat = 0; lat <= 90; lat += 5) {
      expect(siderealRateDegPerDay(lat)).toBeCloseTo(siderealRateDegPerDay(-lat), 12);
      const w = siderealRateDegPerDay(lat);
      expect(w).toBeLessThan(prev);
      prev = w;
    }
  });

  it('無效輸入丟 RangeError', () => {
    expect(() => siderealRateDegPerDay(91)).toThrow(RangeError);
    expect(() => siderealRateDegPerDay(Number.NaN)).toThrow(RangeError);
    expect(() => siderealPeriodDays(0, { aDegPerDay: -1, bDegPerDay: 0, cDegPerDay: 0 })).toThrow(RangeError);
    expect(() => advanceLongitudeDeg(Number.NaN, 0, 1)).toThrow(RangeError);
  });

  it('經度推進：赤道一個週期回到原處；結果包在 (−180, 180]', () => {
    const p = siderealPeriodDays(0);
    expect(advanceLongitudeDeg(30, 0, p)).toBeCloseTo(30, 9);
    expect(advanceLongitudeDeg(170, 0, 1)).toBeCloseTo(170 + 14.713 - 360, 9);
    for (const d of [-1000, 0, 7.3, 1e4]) {
      const v = advanceLongitudeDeg(0, 45, d);
      expect(v).toBeGreaterThan(-180);
      expect(v).toBeLessThanOrEqual(180);
    }
  });

  it('剪切：赤道為 0、高緯落後且與天數成正比', () => {
    expect(shearLagDeg(0, 10)).toBe(0);
    const perDay = 14.713 - siderealRateDegPerDay(60);
    expect(shearLagDeg(60, 1)).toBeCloseTo(perDay, 12);
    expect(shearLagDeg(60, 10)).toBeCloseTo(10 * perDay, 10);
    expect(shearLagDeg(60, 1)).toBeGreaterThan(2.7);
  });
});
