import { describe, expect, it } from 'vitest';
import { DEFAULT_EVENT, EVENT_DURATION_S, planEvent } from '../spacelab/sim/eventSim';
import { arrivalHours, eventHours, eventTs, launchHours } from './eventTime';

describe('日地事件：事件時間軸 ↔ 物理時間', () => {
  const plan = planEvent(DEFAULT_EVENT);

  it('單調遞增且互為反函數', () => {
    let prev = -1;
    for (let t = 0; t <= EVENT_DURATION_S; t += 0.5) {
      const h = eventHours(t, plan);
      expect(h).toBeGreaterThan(prev);
      prev = h;
      expect(eventTs(h, plan)).toBeCloseTo(t, 6);
    }
  });

  it('抵達時刻＝起始段＋DBM 傳播時間，並對應時間軸 28 s', () => {
    expect(arrivalHours(plan)).toBeCloseTo(launchHours(plan) + plan.transitHours, 9);
    expect(eventTs(arrivalHours(plan), plan)).toBeCloseTo(28, 6);
    // 預設情境的 DBM 傳播約 62 小時（與後端 tutor/physics 重算的 62.3 h 一致）
    expect(plan.transitHours).toBeGreaterThan(60);
    expect(plan.transitHours).toBeLessThan(65);
  });

  it('起始段以初速等速通過 1.1→20 R☉；抵達後 1 動畫秒＝30 秒', () => {
    expect(launchHours(plan)).toBeCloseTo((18.9 * 695_700) / 1200 / 3600, 9);
    expect(eventHours(29, plan) - eventHours(28, plan)).toBeCloseTo(30 / 3600, 9);
  });

  it('範圍外的輸入被夾住，不產生 NaN', () => {
    expect(eventTs(-5, plan)).toBe(0);
    expect(eventTs(Number.NaN, plan)).toBe(0);
    expect(eventTs(1e9, plan)).toBe(EVENT_DURATION_S);
    expect(eventHours(Number.NaN, plan)).toBe(0);
    expect(eventHours(999, plan)).toBeCloseTo(eventHours(EVENT_DURATION_S, plan), 9);
  });

  it('CME 較快時抵達較早，但事件時間軸上的抵達位置不變', () => {
    const fast = planEvent({ ...DEFAULT_EVENT, v0KmS: 2000 });
    expect(arrivalHours(fast)).toBeLessThan(arrivalHours(plan));
    expect(eventTs(arrivalHours(fast), fast)).toBeCloseTo(28, 6);
  });
});
