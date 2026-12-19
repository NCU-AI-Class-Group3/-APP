import { describe, expect, it } from 'vitest';
import { length, sub, vec3, ZERO } from '../../core/vector';
import { CameraController, FOCUS_DISTANCE_RADII } from './cameraController';
import { adaptiveSpeed, FlyCamera } from './flyCamera';
import { OrbitCamera } from './orbitCamera';

// ── 原 core.test.js：orbit camera（2 項）──────────────────────────────────────────
describe('orbit camera', () => {
  it('clamps pitch and distance', () => {
    const c = new OrbitCamera({ distanceUnits: 10, minDistanceUnits: 2, maxDistanceUnits: 50 });
    c.rotate(0, 10);
    expect(c.pitchRad).toBeLessThan(Math.PI / 2);
    c.zoom(0.001);
    expect(c.distanceUnits).toBe(2);
    c.zoom(1e6);
    expect(c.distanceUnits).toBe(50);
  });
  it('stays at `distance` from target', () => {
    const c = new OrbitCamera({ distanceUnits: 25, yawRad: 1, pitchRad: 0.5 });
    c.follow(vec3(3, 4, 5));
    expect(length(sub(c.positionUnits(), vec3(3, 4, 5)))).toBeCloseTo(25, 9);
  });
});

// ── 原 poc.test.js：fly camera（2 項）─────────────────────────────────────────────
describe('fly camera', () => {
  it('moves along look direction', () => {
    const c = new FlyCamera(vec3(0, 0, 0), 0, 0);
    c.step(2, { fwd: true }, 10);
    expect(c.positionUnits.z).toBeCloseTo(20, 9);
  });
  it('clamps pitch; speed scales with distance', () => {
    const c = new FlyCamera();
    c.look(0, 10);
    expect(c.pitchRad).toBeLessThan(Math.PI / 2);
    expect(adaptiveSpeed(1000)).toBeGreaterThan(adaptiveSpeed(1));
  });
});

// ── 新增：CameraController（把 PoC main.js 的追蹤／flyTo／平移／模式切換邏輯抽成純函式核心）────────────
const baseInput = { dtSeconds: 1 / 60, nearestSurfaceUnits: 100, flyInput: {}, boost: false } as const;

describe('CameraController', () => {
  it('orbit mode follows the focus body exactly, even when it moves fast (no lag)', () => {
    const c = new CameraController();
    c.update({ ...baseInput, focusId: 'a', focusPositionUnits: vec3(0, 0, 0) });
    for (let i = 0; i < 120; i++) {
      const pos = vec3(1e4 * i, 0, 0); // 高時間倍率下焦點每幀移動 1e4 單位
      const pose = c.update({ ...baseInput, focusId: 'a', focusPositionUnits: pos });
      expect(pose.lookAtUnits.x).toBeCloseTo(pos.x, 6);
    }
  });

  it('flyTo: distance approaches FOCUS_DISTANCE_RADII × radius and pan is cleared', () => {
    const c = new CameraController();
    c.pan(100, 50);
    expect(length(c.panOffsetUnits)).toBeGreaterThan(0);
    c.flyTo('a', 6.4);
    expect(length(c.panOffsetUnits)).toBe(0);
    for (let i = 0; i < 300; i++) c.update({ ...baseInput, focusId: 'a', focusPositionUnits: ZERO });
    expect(c.orbit.distanceUnits).toBeCloseTo(6.4 * FOCUS_DISTANCE_RADII, 3);
  });

  it('manual zoom cancels the flyTo goal', () => {
    const c = new CameraController();
    c.flyTo('a', 10);
    c.zoom(2);
    const d = c.orbit.distanceUnits;
    for (let i = 0; i < 60; i++) c.update({ ...baseInput, focusId: 'a', focusPositionUnits: ZERO });
    expect(c.orbit.distanceUnits).toBe(d);
  });

  it('switching focus blends smoothly: the first frame does not jump, then converges to the new body', () => {
    const c = new CameraController();
    c.update({ ...baseInput, focusId: 'a', focusPositionUnits: vec3(0, 0, 0) });
    const first = c.update({ ...baseInput, focusId: 'b', focusPositionUnits: vec3(1000, 0, 0) });
    expect(first.lookAtUnits.x).toBeLessThan(100); // 剛切換時仍接近舊目標
    let pose = first;
    for (let i = 0; i < 600; i++) pose = c.update({ ...baseInput, focusId: 'b', focusPositionUnits: vec3(1000, 0, 0) });
    expect(pose.lookAtUnits.x).toBeCloseTo(1000, 3);
  });

  it('snapToRadius (scale change) sets distance immediately without interpolation', () => {
    const c = new CameraController();
    c.snapToRadius(2);
    expect(c.orbit.distanceUnits).toBe(2 * FOCUS_DISTANCE_RADII);
  });

  it('free-fly toggle keeps the camera where it was and moves along the view direction', () => {
    const c = new CameraController();
    c.orbit.rotate(0.4, 0.2);
    const before = c.orbit.positionUnits();
    c.toggleFree();
    expect(c.mode).toBe('free');
    expect(length(sub(c.fly.positionUnits, before))).toBeLessThan(1e-9);
    const p0 = c.fly.positionUnits;
    const pose = c.update({ ...baseInput, dtSeconds: 1, focusId: 'a', focusPositionUnits: ZERO, flyInput: { fwd: true } });
    expect(length(sub(pose.positionUnits, p0))).toBeGreaterThan(0);
    // 往前飛 = 朝 lookAt 方向
    const toLook = sub(pose.lookAtUnits, pose.positionUnits);
    expect(length(toLook)).toBeCloseTo(1, 9);
    c.toggleFree();
    expect(c.mode).toBe('orbit');
  });

  it('同一瞬間切換尺度並進入自由飛行：相機跟著焦點座標的整體改變移動，不會留在舊座標（原錯誤：真實尺度下被留在太陽旁）', () => {
    const c = new CameraController();
    const display = vec3(300, 0, 40); // 展示尺度下的地球位置
    const real = vec3(149_000, 0, 20_000); // 真實尺度下的地球位置
    c.snapToRadius(2);
    c.update({ ...baseInput, focusId: 'earth', focusPositionUnits: display });
    const offset = sub(c.orbit.positionUnits(), display);
    // 使用者先按尺度（下一幀才生效）、馬上按自由飛行
    c.setMode('free');
    c.snapToRadius(6.371);
    const pose = c.update({ ...baseInput, focusId: 'earth', focusPositionUnits: real });
    expect(length(sub(sub(pose.positionUnits, real), offset))).toBeLessThan(1e-6);
    // 離太陽（原點）很遠，而不是停在展示尺度的座標附近
    expect(length(pose.positionUnits)).toBeGreaterThan(100_000);
  });

  it('相鄰情況：進自由飛行後焦點沒有移動 → 相機不動；換了焦點天體 → 不跟著跳', () => {
    const c = new CameraController();
    c.update({ ...baseInput, focusId: 'earth', focusPositionUnits: vec3(300, 0, 40) });
    const before = c.orbit.positionUnits();
    c.setMode('free');
    const same = c.update({ ...baseInput, focusId: 'earth', focusPositionUnits: vec3(300, 0, 40) });
    expect(length(sub(same.positionUnits, before))).toBeLessThan(1e-9);
    const other = c.update({ ...baseInput, focusId: 'mars', focusPositionUnits: vec3(-900, 0, 0) });
    expect(length(sub(other.positionUnits, before))).toBeLessThan(1e-9);
  });

  it('free-fly speed scales with distance to the nearest surface (boost ×5)', () => {
    const run = (nearest: number, boost: boolean) => {
      const c = new CameraController();
      c.toggleFree();
      const p0 = c.fly.positionUnits;
      const pose = c.update({ ...baseInput, dtSeconds: 1, focusId: 'a', focusPositionUnits: ZERO, nearestSurfaceUnits: nearest, boost, flyInput: { fwd: true } });
      return length(sub(pose.positionUnits, p0));
    };
    expect(run(1e6, false)).toBeGreaterThan(run(10, false) * 1000);
    expect(run(100, true)).toBeCloseTo(run(100, false) * 5, 6);
  });
});
