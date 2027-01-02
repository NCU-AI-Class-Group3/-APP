import { afterEach, describe, expect, it } from 'vitest';
import { createEphemerisProvider } from '../ephemeris';
import { dateToJulianDateTdb } from '../core/time';
import { CLEAR_TAU, currentDust, dustAt, GROW_DAYS, isDustSeason, marsSeason, STORM_DAYS, sunlight, useMarsDust, windPush } from './marsDust';

const provider = createEphemerisProvider();
const jd = (iso: string) => dateToJulianDateTdb(new Date(iso));

describe('火星季節與日照', () => {
  // The Planetary Society／NASA 火星曆：第 36、37、38 火星年的 Ls＝0
  it.each(['2021-02-07T00:00:00Z', '2022-12-26T12:00:00Z', '2024-11-12T12:00:00Z'])('%s 是北半球春分（Ls≈0）', (iso) => {
    const { lsDeg } = marsSeason(provider, jd(iso));
    expect(Math.min(lsDeg, 360 - lsDeg)).toBeLessThan(0.6);
  });
  it('2018-06 機會號遇到的沙塵暴在 Ls≈190 附近，屬沙塵季', () => {
    const { lsDeg } = marsSeason(provider, jd('2018-06-10T00:00:00Z'));
    expect(lsDeg).toBeGreaterThan(185);
    expect(lsDeg).toBeLessThan(200);
    expect(isDustSeason(lsDeg)).toBe(true);
  });
  it('大氣頂日照：平均日距 1.524 AU 時約 586 W/m²（NASA Mars Fact Sheet 586.2）', () => {
    expect(sunlight(1.524, 0).topWM2).toBeCloseTo(586.2, 0);
  });
  it('τ 增加：直射光以指數消失，漫射光仍在；總量不低於直射也不高於大氣頂', () => {
    const clear = sunlight(1.5, CLEAR_TAU);
    const storm = sunlight(1.5, 10.8);
    expect(clear.directWM2 / clear.topWM2).toBeCloseTo(Math.exp(-0.5), 10);
    expect(storm.directWM2 / storm.topWM2).toBeLessThan(3e-5);
    expect(storm.totalMaxWM2 / storm.topWM2).toBeCloseTo(0.26, 2);
    let prev = Infinity;
    for (let t = 0; t <= 11; t += 0.25) {
      const s = sunlight(1.5, t, 40);
      expect(s.totalMaxWM2).toBeLessThan(prev);
      expect(s.totalMaxWM2).toBeGreaterThanOrEqual(s.directWM2);
      expect(s.totalMaxWM2).toBeLessThanOrEqual(s.topWM2);
      prev = s.totalMaxWM2;
    }
    expect(sunlight(1.5, 1, 0)).toMatchObject({ directWM2: 0, totalMaxWM2: 0 });
  });
  it('火星 30 m/s 的風只相當於地球上約 4 m/s 的推力', () => {
    expect(windPush(30).pressurePa).toBeCloseTo(9, 6);
    expect(windPush(30).earthEquivalentMS).toBeCloseTo(3.85, 2);
  });
});

describe('沙塵暴時間軸', () => {
  afterEach(() => useMarsDust.setState({ startJdTdb: null, peakTau: 8 }));
  it('連續、不為負、峰值在擴張結束；開始前與結束後回到平時的天空', () => {
    let prev = dustAt(0, 9);
    let max = 0;
    for (let d = 0; d <= STORM_DAYS; d += 0.1) {
      const s = dustAt(d, 9);
      expect(Math.abs(s.tau - prev.tau)).toBeLessThan(0.1);
      expect(s.tau).toBeGreaterThanOrEqual(CLEAR_TAU);
      expect(s.radiusDeg).toBeGreaterThanOrEqual(prev.radiusDeg - 1e-9);
      max = Math.max(max, s.tau);
      prev = s;
    }
    expect(max).toBeCloseTo(9, 2);
    expect(dustAt(GROW_DAYS, 9)).toMatchObject({ phase: 'global', radiusDeg: 180 });
    expect(dustAt(-3, 9)).toEqual({ tau: CLEAR_TAU, radiusDeg: 0, phase: 'clear' });
    expect(dustAt(Number.NaN, 9).phase).toBe('clear');
    expect(dustAt(STORM_DAYS, 9).tau).toBeLessThan(1);
  });
  it('狀態只由世界時間決定：倒轉回同一刻得到同一結果', () => {
    useMarsDust.getState().start(2461000);
    const a = currentDust(2461010);
    currentDust(2461090);
    expect(currentDust(2461010)).toEqual(a);
    expect(currentDust(2460999).phase).toBe('clear');
  });
  it('強度限制在允許範圍，非數值不改變', () => {
    const { setPeak } = useMarsDust.getState();
    setPeak(99);
    expect(useMarsDust.getState().peakTau).toBe(11);
    setPeak(Number.NaN);
    expect(useMarsDust.getState().peakTau).toBe(11);
  });
});
