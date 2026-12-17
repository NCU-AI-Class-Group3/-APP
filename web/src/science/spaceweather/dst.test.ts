import { describe, expect, it } from 'vitest';
import * as dst from './dst';

const quiet = { speedKmS: 400, bzNt: 0, densityCm3: 5 };

describe('Dst 經驗模型（O’Brien & McPherron 2000 形式）', () => {
  it('VBs：北向 IMF 為 0；400 km/s × 5 nT 南向 = 2 mV/m', () => {
    expect(dst.vbsMvPerM(400, 5)).toBe(0);
    expect(dst.vbsMvPerM(400, 0)).toBe(0);
    expect(dst.vbsMvPerM(400, -5)).toBeCloseTo(2, 12);
  });
  it('注入門檻 0.49 mV/m；斜率 −4.4 nT/h 每 mV/m', () => {
    expect(dst.injectionNtPerH(0.49)).toBe(0);
    expect(dst.injectionNtPerH(0.3)).toBe(0);
    expect(dst.injectionNtPerH(1.49)).toBeCloseTo(-4.4, 12);
    expect(dst.injectionNtPerH(10.49)).toBeCloseTo(-44, 10);
  });
  it('衰減時間：VBs=0 約 19.15 h（與引用文獻所述一致），強驅動趨近 2.4 h，單調遞減', () => {
    expect(dst.decayTimeH(0)).toBeCloseTo(19.15, 1);
    expect(dst.decayTimeH(1e6)).toBeCloseTo(2.4, 3);
    expect(dst.decayTimeH(5)).toBeLessThan(dst.decayTimeH(1));
  });
  it('北向 IMF 不產生磁暴：Dst* 維持 0；Dst 只有壓力項', () => {
    const s = dst.integrateDst(() => ({ speedKmS: 800, bzNt: 20, densityCm3: 5 }), 48);
    expect(Math.max(...s.dstStarNt.map(Math.abs))).toBe(0);
    expect(s.dstNt[0]!).toBeGreaterThan(0); // 高動壓使 Dst 為正（急始的壓縮效應）
  });
  it('固定南向驅動：數值解收斂到平衡值 Qτ', () => {
    const vbs = dst.vbsMvPerM(500, -10);
    const s = dst.integrateDst(() => ({ speedKmS: 500, bzNt: -10, densityCm3: 5 }), 200);
    expect(s.dstStarNt.at(-1)!).toBeCloseTo(dst.steadyStateDstStarNt(vbs), 3);
    expect(dst.steadyStateDstStarNt(vbs)).toBeLessThan(-50);
  });
  it('恢復相：驅動停止後以 τ(0) 指數衰減（與解析解比較）', () => {
    const s = dst.integrateDst(() => quiet, 30, -100);
    const tau = dst.decayTimeH(0);
    const i = s.timeH.findIndex((t) => Math.abs(t - 20) < 1e-9);
    expect(s.dstStarNt[i]!).toBeCloseTo(-100 * Math.exp(-20 / tau), 6);
  });
  it('步長減半結果不變（RK4 已收斂）', () => {
    const driver = dst.southwardIntervalDriver({ quietSpeedKmS: 400, stormSpeedKmS: 700, bzNt: -20, densityCm3: 10, startH: 6, durationH: 8 });
    const a = dst.integrateDst(driver, 72, 0, 0.1);
    const b = dst.integrateDst(driver, 72, 0, 0.05);
    expect(Math.abs(a.minDstNt - b.minDstNt)).toBeLessThan(0.05);
  });
  it('決定強度的是 VBs 與持續時間，不是速度本身：同速度下北向無磁暴、南向有；南向持續越久越深', () => {
    const run = (bz: number, hours: number): number => dst.integrateDst(dst.southwardIntervalDriver({ quietSpeedKmS: 400, stormSpeedKmS: 1500, bzNt: bz, densityCm3: 5, startH: 2, durationH: hours }), 72).minDstNt;
    expect(run(20, 12)).toBeGreaterThan(-30);
    expect(run(-20, 12)).toBeLessThan(-100);
    expect(run(-20, 12)).toBeLessThan(run(-20, 3));
    // 慢而強南向 可以 比 快而弱南向 更強
    const slowStrong = dst.integrateDst(dst.southwardIntervalDriver({ quietSpeedKmS: 400, stormSpeedKmS: 450, bzNt: -25, densityCm3: 5, startH: 2, durationH: 10 }), 72).minDstNt;
    const fastWeak = dst.integrateDst(dst.southwardIntervalDriver({ quietSpeedKmS: 400, stormSpeedKmS: 1200, bzNt: -3, densityCm3: 5, startH: 2, durationH: 10 }), 72).minDstNt;
    expect(slowStrong).toBeLessThan(fastWeak);
  });
  it('壓力修正與非法輸入', () => {
    expect(dst.dstFromPressureCorrected(-100, 4)).toBeCloseTo(-100 + 14.52 - 11, 10);
    expect(() => dst.vbsMvPerM(Number.NaN, 0)).toThrow(RangeError);
    expect(() => dst.injectionNtPerH(-1)).toThrow(RangeError);
    expect(() => dst.integrateDst(() => quiet, -1)).toThrow(RangeError);
    expect(() => dst.integrateDst(() => quiet, 10, 0, 5)).toThrow(RangeError);
  });
});
