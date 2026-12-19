import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../physics';
import * as parker from './parker';

const AU = PHYSICS.auM;
const omega = parker.angularSpeedRadS(25.38);

describe('Parker 螺旋：路徑長與連接經度', () => {
  it('弧長解析式與數值積分 ∫√(1+(Ωr/v)²) dr 相符', () => {
    const v = 4e5;
    const n = 20000;
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const r = ((i + 0.5) / n) * AU;
      sum += Math.sqrt(1 + ((omega * r) / v) ** 2) * (AU / n);
    }
    expect(parker.parkerSpiralPathLengthM(AU, v, omega) / sum).toBeCloseTo(1, 8);
  });
  it('1 AU、400 km/s：路徑約 1.17 AU、連接經度約 W61°；風越快越接近徑向', () => {
    expect(parker.parkerSpiralPathLengthM(AU, 4e5, omega) / AU).toBeCloseTo(1.17, 2);
    const lon = parker.parkerConnectionLongitudeDeg(AU, 4e5, omega);
    expect(lon).toBeGreaterThan(58);
    expect(lon).toBeLessThan(64);
    expect(parker.parkerConnectionLongitudeDeg(AU, 8e5, omega)).toBeCloseTo(lon / 2, 10);
    expect(parker.parkerSpiralPathLengthM(AU, 8e5, omega)).toBeLessThan(parker.parkerSpiralPathLengthM(AU, 4e5, omega));
  });
  it('極限：不自轉時為直線；r→0 時弧長→r；路徑永不短於直線', () => {
    expect(parker.parkerSpiralPathLengthM(AU, 4e5, 0)).toBe(AU);
    expect(parker.parkerSpiralPathLengthM(1e6, 4e5, omega) / 1e6).toBeCloseTo(1, 9);
    for (const r of [0.3, 1, 5]) expect(parker.parkerSpiralPathLengthM(r * AU, 4e5, omega)).toBeGreaterThanOrEqual(r * AU);
  });
  it('連接經度等於螺旋角的正切（弧度）：Δφ = tan ψ', () => {
    const psi = parker.parkerSpiralAngleRad(AU, 4e5, omega);
    expect((parker.parkerConnectionLongitudeDeg(AU, 4e5, omega) * Math.PI) / 180).toBeCloseTo(Math.tan(psi), 12);
  });
  it('非法輸入拋 RangeError', () => {
    expect(() => parker.parkerSpiralPathLengthM(-1, 4e5, omega)).toThrow(RangeError);
    expect(() => parker.parkerSpiralPathLengthM(AU, 0, omega)).toThrow(RangeError);
  });
});
