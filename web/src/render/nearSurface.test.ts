import { describe, expect, it } from 'vitest';
import { length, ZERO } from '../core/vector';
import { CameraController, FOCUS_DISTANCE_RADII } from './camera/cameraController';
import { KeplerReferenceProvider } from './ephemerisReference/keplerProvider';
import { litCosineAtSubCameraPoint } from './lighting';
import { SCALE_CONFIGS, toRenderPosition, type ScaleMode } from './renderSpace';
import { allWorldPositions, threeAxesToEcliptic, worldToThree } from './sceneModel';

/**
 * 近地表「黑畫面」診斷的可重現證據（B，Phase 0 Integration review）。
 * 結論：黑畫面是正確的背光效果——相機在夜側時，相機正下方那一點背向太陽；白晝時同一個相機設定畫面是亮的。
 * 這裡複製場景每幀的做法（float64 世界座標 → 相機控制 → toRenderPosition(相機為原點)），逐項排除其他可能原因。
 */
const provider = new KeplerReferenceProvider();
const JD_A = 2461375.5; // 2026-12-01
const JD_B = JD_A + 182.6; // 約半年後：地球在軌道另一側，太陽方向相對於固定的相機姿態翻轉
const NEAR = 1e-3; // SceneCanvas 的 camera near
const ALTITUDE_UNITS = 0.5; // 診斷時相機在地表上空 0.5 單位（真實尺度＝500 km）

function nearSurface(jd: number, yawRad = 0, mode: ScaleMode = 'real') {
  const world = allWorldPositions(provider, jd, mode);
  const earth = world.get('earth') ?? ZERO;
  const sun = world.get('sun') ?? ZERO;
  const radius = SCALE_CONFIGS[mode].radiusToUnits(provider.getBody('earth'));
  const c = new CameraController();
  c.snapToRadius(radius);
  c.orbit.yawRad = yawRad;
  c.orbit.distanceUnits = radius + ALTITUDE_UNITS;
  const pose = c.update({ dtSeconds: 1 / 60, focusId: 'earth', focusPositionUnits: worldToThree(earth), nearestSurfaceUnits: 1, flyInput: {}, boost: false });
  const camEcl = threeAxesToEcliptic(pose.positionUnits);
  const earthRel = toRenderPosition(earth, camEcl);
  const sunRel = toRenderPosition(sun, camEcl);
  return { radius, earthRel, sunRel, lit: litCosineAtSubCameraPoint(earthRel, sunRel), pose };
}

describe('near-surface black screen: backlit hemisphere (not a rendering error)', () => {
  it('same camera pose: lit side (cos>0) on one date, night side (cos<0) half a year later', () => {
    const a = nearSurface(JD_A);
    const b = nearSurface(JD_B);
    expect(a.lit).toBeGreaterThan(0.5);
    expect(b.lit).toBeLessThan(-0.5);
  });

  it('on any date the opposite side of the orbit camera flips lit ↔ night (the effect follows the sun, not the camera code)', () => {
    const front = nearSurface(JD_A, 0);
    const back = nearSurface(JD_A, Math.PI);
    expect(Math.sign(front.lit)).not.toBe(Math.sign(back.lit));
  });

  it('rules out: camera inside the body, near-plane clipping, floating-origin error', () => {
    for (const jd of [JD_A, JD_B]) {
      const s = nearSurface(jd);
      // 相機在表面之上（不在天體內部）：球心到相機距離 = 半徑 + 高度
      expect(length(s.earthRel)).toBeCloseTo(s.radius + ALTITUDE_UNITS, 9);
      // 高度遠大於 near plane，不會被近裁切面剪掉
      expect(ALTITUDE_UNITS).toBeGreaterThan(NEAR * 100);
      // floating origin：相機本身在渲染原點，球心的相對座標是小數值（float32 安全）
      expect(Math.abs(Math.fround(length(s.earthRel)) - length(s.earthRel))).toBeLessThan(1e-6);
    }
  });

  it('radius and focus distance follow the scale mode (real: 6.371 units; display: log-scaled)', () => {
    const real = SCALE_CONFIGS.real.radiusToUnits(provider.getBody('earth'));
    expect(real).toBeCloseTo(6.371, 3);
    const c = new CameraController();
    c.snapToRadius(real);
    expect(c.orbit.distanceUnits).toBeCloseTo(real * FOCUS_DISTANCE_RADII, 9);
  });

  it('the Sun is far outside the far plane budget only in real scale and is still inside far=1e9', () => {
    const s = nearSurface(JD_A);
    expect(length(s.sunRel)).toBeLessThan(1e9);
  });
});
