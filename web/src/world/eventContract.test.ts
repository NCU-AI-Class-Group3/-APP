import { describe, expect, it } from 'vitest';
import { DEFAULT_EVENT, EVENT_DURATION_S, planEvent } from '../spacelab/sim/eventSim';
import { eventHours, eventTs } from './eventTime';
import fixture from './fixtures/eventContract.json';

/**
 * 事件契約 v2（E–L 17:00 輪）：同一個事件在面板、主世界、助教、出題只有一組傳播時間與動壓。
 * 基準 `fixtures/eventContract.json` 由與程式解析解彼此獨立的 RK4 積分產生（腳本在工作樹外的 scripts/el1700-gen-event-fixture.py），
 * 後端 `server/tests/test_tutor_el1700.py` 讀同一份檔案。
 */
const PROTON_MASS_KG = 1.67262192369e-27; // CODATA 2018
const dynamicPressureNPa = (densityCm3: number, speedKmS: number): number => PROTON_MASS_KG * densityCm3 * 1e6 * (speedKmS * 1e3) ** 2 * 1e9;

describe('事件契約：TypeScript 與獨立 RK4 基準一致', () => {
  for (const c of fixture.cases) {
    it(`${c.name}（${c.note}）`, () => {
      const plan = planEvent({ ...DEFAULT_EVENT, v0KmS: c.input.v0KmS, windKmS: c.input.windKmS, gammaE7: c.input.gammaE7, densityCm3: c.input.densityCm3 }, c.input.earthDistanceRsun);
      expect(Math.abs(plan.transitHours - c.expected.transitHours)).toBeLessThanOrEqual(fixture.tolerance.transitHours);
      expect(Math.abs(plan.arrivalSpeedKmS - c.expected.arrivalSpeedKmS)).toBeLessThanOrEqual(fixture.tolerance.arrivalSpeedKmS);
      expect(Math.abs(dynamicPressureNPa(c.input.densityCm3, plan.arrivalSpeedKmS) - c.expected.dynamicPressureNPa)).toBeLessThanOrEqual(fixture.tolerance.dynamicPressureNPa);
      expect(plan.magneto.storm.speedKmS).toBeCloseTo(plan.arrivalSpeedKmS, 9);
    });
  }

  it('兩個合法終點（星曆日距與固定 1 AU）差 1.4 小時：必須標示用哪一個，不能混用', () => {
    const eph = planEvent(DEFAULT_EVENT, 211.54);
    const au = planEvent(DEFAULT_EVENT);
    expect(eph.transitHours).toBeCloseTo(60.884, 2);
    expect(au.transitHours).toBeCloseTo(62.287, 2);
    expect(dynamicPressureNPa(20, eph.arrivalSpeedKmS).toFixed(2)).toBe('7.77');
    expect(dynamicPressureNPa(20, au.arrivalSpeedKmS).toFixed(2)).toBe('7.72');
  });

  it('只改 Bz 不改變傳播時間、到達速度與動壓', () => {
    const a = planEvent({ ...DEFAULT_EVENT, bzNt: -12 }, 213.3);
    const b = planEvent({ ...DEFAULT_EVENT, bzNt: 8 }, 213.3);
    expect(b.transitHours).toBe(a.transitHours);
    expect(b.arrivalSpeedKmS).toBe(a.arrivalSpeedKmS);
    expect(b.magneto.storm.bzNt).not.toBe(a.magneto.storm.bzNt);
  });
});

describe('EL-16：定位到事件時間 t 之後讀回必須是 t', () => {
  const START_JD = 2461394.0;
  /** 世界時間（float64 JD）→ 事件時間，與 eventRuntime 的每幀換算相同。 */
  const readBack = (t: number, planSeek: ReturnType<typeof planEvent>, planRead: ReturnType<typeof planEvent>): number => {
    const jd = START_JD + eventHours(t, planSeek) / 24;
    return eventTs((jd - START_JD) * 24, planRead);
  };

  it('原錯誤的機制：定位後日地距離被重新取樣（−0.035 R☉），抵達後的事件位置漂移 2 動畫秒以上', () => {
    const atStart = planEvent(DEFAULT_EVENT, 211.54);
    const resampled = planEvent(DEFAULT_EVENT, 211.505);
    const back = readBack(45, atStart, resampled);
    expect(back - 45).toBeGreaterThan(1.5); // 上輪實測 seek(45) → 47.406
  });

  it('日地距離在事件期間固定時，t＝26、38、45 與其他值的讀回誤差只剩 JD 的浮點解析度', () => {
    const plan = planEvent(DEFAULT_EVENT, 211.54);
    for (const t of [0, 3, 6, 6.5, 17.25, 26, 28, 28.5, 38, 45, 51, 69.5, EVENT_DURATION_S]) {
      // JD≈2.46e6 的 float64 解析度約 4.7e-10 日＝40 µs；抵達後 1 動畫秒＝30 s → 讀回誤差 < 2e-6 動畫秒，傳播段更小
      expect(Math.abs(readBack(t, plan, plan) - t)).toBeLessThan(5e-3);
    }
  });

  it('不同日期（遠日點附近）與非預設參數同樣穩定', () => {
    const plan = planEvent({ ...DEFAULT_EVENT, v0KmS: 2000, windKmS: 500, gammaE7: 0.2 }, 218.6);
    for (const t of [26, 38, 45]) expect(Math.abs(readBack(t, plan, plan) - t)).toBeLessThan(5e-3);
  });
});
