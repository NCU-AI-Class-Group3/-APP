import { describe, expect, it } from 'vitest';
import { cycleState, DEFAULT_CYCLE_ANCHOR, sporerMeanLatitudeDeg } from './cycle';
import { followingPolarity, leadingPolarity, type HaleConvention } from './hale';
import { bipoleFootLatitudes, joyTiltDeg } from './joy';

const NEG: HaleConvention = { northLeadingPolarityEvenCycle: -1 };
const POS: HaleConvention = { northLeadingPolarityEvenCycle: 1 };

describe('Hale 極性定律（規則式；符號慣例為注入參數）', () => {
  it('同週期南北相反、跟隨與領先相反、下一週期反轉', () => {
    for (const conv of [NEG, POS]) {
      for (let c = 20; c <= 30; c++) {
        const n = leadingPolarity(20, c, conv);
        expect(leadingPolarity(-20, c, conv)).toBe(-n);
        expect(followingPolarity(20, c, conv)).toBe(-n);
        expect(leadingPolarity(20, c + 1, conv)).toBe(-n);
      }
    }
  });

  it('11 個週期內每個半球逐週期交替且與慣例一致', () => {
    const seq: number[] = [];
    for (let c = 20; c <= 30; c++) seq.push(leadingPolarity(15, c, NEG));
    seq.forEach((v, i) => expect(v).toBe(i % 2 === 0 ? -1 : 1)); // 週期 20 為偶數
  });

  it('同半球內與緯度無關；赤道與非整數週期丟錯', () => {
    expect(leadingPolarity(5, 24, NEG)).toBe(leadingPolarity(35, 24, NEG));
    expect(() => leadingPolarity(0, 24)).toThrow(RangeError);
    expect(() => leadingPolarity(10, 24.5)).toThrow(RangeError);
    expect(() => leadingPolarity(Number.NaN, 24)).toThrow(RangeError);
  });
});

describe('Joy 定律（k 未查證，作為參數）', () => {
  it('tilt = k·|lat|，隨緯度單調增加；南北對稱', () => {
    expect(joyTiltDeg(20, 0.3)).toBeCloseTo(6, 12);
    expect(joyTiltDeg(-20, 0.3)).toBeCloseTo(6, 12);
    expect(joyTiltDeg(30, 0.3)).toBeGreaterThan(joyTiltDeg(10, 0.3));
  });

  it('領先足點較靠赤道（兩半球）；赤道無偏向', () => {
    const n = bipoleFootLatitudes(20, 8, 10);
    expect(Math.abs(n.leadingLatDeg)).toBeLessThan(Math.abs(n.followingLatDeg));
    expect(n.leadingLatDeg).toBeLessThan(20);
    const s = bipoleFootLatitudes(-20, 8, 10);
    expect(Math.abs(s.leadingLatDeg)).toBeLessThan(Math.abs(s.followingLatDeg));
    expect(s.leadingLatDeg).toBeGreaterThan(-20);
    const e = bipoleFootLatitudes(0, 8, 10);
    expect(e.leadingLatDeg).toBe(0);
    expect(e.followingLatDeg).toBe(0);
  });

  it('大圓幾何：南北對稱，傾角 0 時兩足點同緯度（不等於中心緯度）', () => {
    const f = bipoleFootLatitudes(25, 6, 12);
    const south = bipoleFootLatitudes(-25, 6, 12);
    expect(south.leadingLatDeg).toBeCloseTo(-f.leadingLatDeg, 12);
    expect(south.followingLatDeg).toBeCloseTo(-f.followingLatDeg, 12);
    const untilted = bipoleFootLatitudes(25, 6, 0);
    const rad = Math.PI / 180;
    expect(untilted.leadingLatDeg).toBeCloseTo(Math.asin(Math.sin(25 * rad) * Math.cos(3 * rad)) / rad, 12);
    expect(untilted.followingLatDeg).toBe(untilted.leadingLatDeg);
  });

  it('無效輸入丟錯', () => {
    expect(() => joyTiltDeg(95)).toThrow(RangeError);
    expect(() => joyTiltDeg(10, -1)).toThrow(RangeError);
    expect(() => bipoleFootLatitudes(10, -1, 5)).toThrow(RangeError);
    expect(() => bipoleFootLatitudes(Number.NaN, 1, 1)).toThrow(RangeError);
  });
});

describe('週期相位（等長近似）', () => {
  const a = DEFAULT_CYCLE_ANCHOR;
  it('起點＝第 25 週期、phase 0、奇數', () => {
    const s = cycleState(a.startJd);
    expect(s.cycleNumber).toBe(25);
    expect(s.phase).toBeCloseTo(0, 12);
    expect(s.parity).toBe('odd');
  });
  it('半週期 phase 0.5；跨週期遞增編號；起點之前為第 24 週期（偶）', () => {
    expect(cycleState(a.startJd + a.lengthDays / 2).phase).toBeCloseTo(0.5, 12);
    expect(cycleState(a.startJd + a.lengthDays * 1.25).cycleNumber).toBe(26);
    const before = cycleState(a.startJd - 1);
    expect(before.cycleNumber).toBe(24);
    expect(before.parity).toBe('even');
    expect(before.phase).toBeGreaterThan(0.99);
    expect(before.phase).toBeLessThan(1);
  });
  it('phase 恆在 [0,1)；非有限值丟錯', () => {
    for (let k = -5; k <= 5; k += 0.37) {
      const p = cycleState(a.startJd + k * a.lengthDays).phase;
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(1);
    }
    expect(() => cycleState(Number.NaN)).toThrow(RangeError);
    expect(() => cycleState(1, { ...a, lengthDays: 0 })).toThrow(RangeError);
  });
  it('Spörer 緯度由 35° 漂到 5°（線性、鉗制；數值為 pending 趨勢）', () => {
    expect(sporerMeanLatitudeDeg(0)).toBe(35);
    expect(sporerMeanLatitudeDeg(1)).toBe(5);
    expect(sporerMeanLatitudeDeg(0.5)).toBeCloseTo(20, 12);
    expect(sporerMeanLatitudeDeg(-1)).toBe(35);
    expect(sporerMeanLatitudeDeg(2)).toBe(5);
    expect(() => sporerMeanLatitudeDeg(Number.NaN)).toThrow(RangeError);
  });
});
