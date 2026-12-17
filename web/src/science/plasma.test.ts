import { describe, expect, it } from 'vitest';
import { PHYSICS } from './physics';
import * as plasma from './plasma';

describe('電漿基本量', () => {
  it('Alfvén 速度：5 nT、5 cm⁻³ 約 49 km/s；與 B 成正比、與 √n 成反比', () => {
    const va = plasma.alfvenSpeedMS(5e-9, 5e6);
    expect(va / 1e3).toBeCloseTo(48.8, 0);
    expect(plasma.alfvenSpeedMS(10e-9, 5e6) / va).toBeCloseTo(2, 12);
    expect(plasma.alfvenSpeedMS(5e-9, 20e6) / va).toBeCloseTo(0.5, 12);
  });
  it('β 的定義自洽：β = (2/γ) c_s² / v_A²', () => {
    const n = 7e6, tp = 8e4, te = 1.4e5, b = 6e-9;
    const cs = plasma.soundSpeedMS(tp, te);
    const va = plasma.alfvenSpeedMS(b, n);
    expect(plasma.plasmaBeta(n, tp, te, b)).toBeCloseTo(((2 / (5 / 3)) * cs * cs) / (va * va), 10);
    expect(plasma.plasmaBeta(n, tp, te, b)).toBeCloseTo((n * PHYSICS.kB * (tp + te)) / plasma.magneticPressurePa(b), 10);
  });
  it('典型 1 AU 太陽風為超音速、超 Alfvén 速：快磁聲馬赫數約 5–8，且不大於其他兩種馬赫數', () => {
    const m = plasma.solarWindMach(5, 400, 5, 1e5, 1e5);
    expect(m.fastMach).toBeGreaterThan(5);
    expect(m.fastMach).toBeLessThan(8);
    expect(m.fastMach).toBeLessThanOrEqual(Math.min(m.alfvenMach, m.sonicMach));
    expect(m.fastSpeedKmS).toBeCloseTo(Math.hypot(m.alfvenSpeedKmS, m.soundSpeedKmS), 9);
    expect(m.beta).toBeGreaterThan(0.3);
    expect(m.beta).toBeLessThan(5);
  });
  it('強磁場、低密度（如磁雲）使馬赫數下降', () => {
    expect(plasma.solarWindMach(2, 450, 25, 3e4, 1e5).fastMach).toBeLessThan(plasma.solarWindMach(5, 450, 5, 1e5, 1e5).fastMach);
  });
  it('Debye 長度：1 AU 太陽風（10⁵ K、5 cm⁻³）約 10 m', () => {
    const d = plasma.debyeLengthM(1e5, 5e6);
    expect(d).toBeGreaterThan(5);
    expect(d).toBeLessThan(15);
  });
  it('零磁場、零溫度的極限不產生 NaN；非法輸入拋 RangeError', () => {
    const m = plasma.solarWindMach(5, 400, 0, 1e5);
    expect(m.alfvenMach).toBe(Infinity);
    expect(m.beta).toBe(Infinity);
    expect(Number.isFinite(m.fastMach)).toBe(true);
    expect(plasma.solarWindMach(5, 400, 0, 0).fastMach).toBe(Infinity);
    expect(() => plasma.alfvenSpeedMS(5e-9, 0)).toThrow(RangeError);
    expect(() => plasma.plasmaBeta(5e6, 1e5, 1e5, 0)).toThrow(RangeError);
    expect(() => plasma.solarWindMach(Number.NaN, 400, 5, 1e5)).toThrow(RangeError);
  });
});
