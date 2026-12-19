import { describe, expect, it } from 'vitest';
import { PHYSICS } from '../physics';
import * as boris from './boris';
import * as mirror from './mirror';

/** 以 Boris 積分量測方位角平均變化率，換算繞行一周的時間（帶正負號：+ 為向東）。 */
function measuredDrift(species: boris.Species, energyEv: number, l: number, pitchRad: number, gyros: number): { periodS: number; sense: number } {
  const { gamma } = boris.speedFromKineticEnergy(energyEv, species);
  const gyroT = (2 * Math.PI) / boris.gyroFrequencyRadS(species, mirror.equatorialFieldT(l), gamma);
  const dt = gyroT / 40;
  const steps = Math.round(gyros * 40);
  const traj = boris.integrateTrajectory(mirror.equatorialLaunchState(l, energyEv, pitchRad, species), species, mirror.earthDipoleFieldSI(), { dtS: dt, maxSteps: steps, sampleEvery: 4 });
  expect(traj.end).toBe('maxSteps');
  // 展開方位角後做最小平方直線擬合，消去迴旋與彈跳的振盪
  let prev = 0;
  let unwrapped = 0;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  const n = traj.sampleCount;
  for (let i = 0; i < n; i += 1) {
    const phi = Math.atan2(traj.positionsM[i * 3 + 1]!, traj.positionsM[i * 3]!);
    if (i > 0) {
      let d = phi - prev;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      unwrapped += d;
    }
    prev = phi;
    const t = i * 4 * dt;
    sx += t; sy += unwrapped; sxx += t * t; sxy += t * unwrapped;
  }
  const rate = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  return { periodS: (2 * Math.PI) / Math.abs(rate), sense: Math.sign(rate) };
}

describe('梯度—曲率漂移（數值積分對解析式）', () => {
  it('α_eq = 90°：1 MeV 質子 L=3 的漂移週期與純梯度漂移解析解相符（1% 內），方向向西', () => {
    const { speedMS, gamma } = boris.speedFromKineticEnergy(1e6, boris.PROTON);
    const analytic = mirror.driftPeriodApproxS(3, speedMS, gamma, Math.PI / 2, boris.PROTON);
    const m = measuredDrift(boris.PROTON, 1e6, 3, Math.PI / 2, 600);
    expect(Math.abs(m.periodS / analytic - 1)).toBeLessThan(0.01);
    expect(m.sense).toBe(mirror.driftSense(boris.PROTON));
    expect(m.sense).toBe(-1);
  });
  it('電子向東漂移；1 MeV 電子 L=4、90° 週期與解析解相符（1% 內），約十餘分鐘', () => {
    const { speedMS, gamma } = boris.speedFromKineticEnergy(1e6, boris.ELECTRON);
    const analytic = mirror.driftPeriodApproxS(4, speedMS, gamma, Math.PI / 2, boris.ELECTRON);
    expect(analytic).toBeGreaterThan(600);
    expect(analytic).toBeLessThan(1500);
    const m = measuredDrift(boris.ELECTRON, 1e6, 4, Math.PI / 2, 3000);
    expect(m.sense).toBe(1);
    expect(Math.abs(m.periodS / analytic - 1)).toBeLessThan(0.01);
  });
  it('α_eq = 45°：彈跳平均近似式與數值相差在 5% 內（近似式本身的精度）', () => {
    const { speedMS, gamma } = boris.speedFromKineticEnergy(1e6, boris.PROTON);
    const approx = mirror.driftPeriodApproxS(3, speedMS, gamma, Math.PI / 4, boris.PROTON);
    const m = measuredDrift(boris.PROTON, 1e6, 3, Math.PI / 4, 2600);
    expect(Math.abs(m.periodS / approx - 1)).toBeLessThan(0.05);
  });
  it('週期與 L、能量成反比；非法輸入拋 RangeError', () => {
    const f = (l: number, v: number): number => mirror.driftPeriodApproxS(l, v, 1, 1, boris.PROTON);
    expect(f(2, 1e7) / f(4, 1e7)).toBeCloseTo(2, 12);
    expect(f(3, 1e7) / f(3, 2e7)).toBeCloseTo(4, 12);
    expect(() => mirror.driftPeriodApproxS(0.5, 1e7, 1, 1, boris.PROTON)).toThrow(RangeError);
    expect(() => mirror.driftPeriodApproxS(3, PHYSICS.c * 2, 1, 1, boris.PROTON)).toThrow(RangeError);
    expect(() => mirror.driftPeriodApproxS(3, 1e7, 0.5, 1, boris.PROTON)).toThrow(RangeError);
  });
});
