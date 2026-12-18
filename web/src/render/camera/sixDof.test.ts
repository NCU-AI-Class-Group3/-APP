import { describe, expect, it } from 'vitest';
import { vec3 } from '../../core/vector';
import { CameraController } from './cameraController';
import { FlyCamera, pushOutOfBodies, ROLL_RATE_RAD_PER_SECOND } from './flyCamera';

const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: { x: number; y: number; z: number }) => Math.hypot(a.x, a.y, a.z);
const DEG = Math.PI / 180;

describe('六自由度飛行相機（Batch E2）', () => {
  it('預設姿態與原本五自由度的定義相同：yaw=0 朝 +Z、上方 +Y', () => {
    const c = new FlyCamera();
    expect(c.direction().z).toBeCloseTo(1, 12);
    expect(c.up().y).toBeCloseTo(1, 12);
    // 右方 = 前方 × 上方的反向（畫面右邊）：朝 +Z 看時畫面右邊是 −X
    expect(c.right().x).toBeCloseTo(-1, 12);
    expect(c.leveled).toBe(true);
  });

  it('前、右、上三軸恆為正交單位向量（任意旋轉組合之後）', () => {
    const c = new FlyCamera(vec3(0, 0, 0), 0.7, -0.4);
    for (let i = 0; i < 5000; i += 1) {
      c.roll(0.013);
      c.look(0.021, -0.017);
    }
    const f = c.direction();
    const r = c.right();
    const u = c.up();
    for (const v of [f, r, u]) expect(len(v)).toBeCloseTo(1, 9);
    expect(dot(f, r)).toBeCloseTo(0, 9);
    expect(dot(f, u)).toBeCloseTo(0, 9);
    expect(dot(r, u)).toBeCloseTo(0, 9);
  });

  it('滾轉 90°：視線不變、上方轉到原本的左右方向；rollRad 讀回 90°', () => {
    const c = new FlyCamera(vec3(0, 0, 0), 0.3, 0.2);
    const f0 = c.direction();
    const r0 = c.right();
    c.roll(90 * DEG);
    expect(dot(c.direction(), f0)).toBeCloseTo(1, 12);
    expect(Math.abs(dot(c.up(), r0))).toBeCloseTo(1, 9);
    expect(c.rollRad / DEG).toBeCloseTo(90, 6);
    expect(c.leveled).toBe(false);
  });

  it('滾轉後沿局部軸移動：升降沿相機上方、左右沿相機右方', () => {
    const c = new FlyCamera();
    c.roll(90 * DEG);
    const u = c.up();
    const r = c.right();
    c.step(1, { up: true }, 2);
    expect(c.positionUnits.x).toBeCloseTo(2 * u.x, 9);
    expect(c.positionUnits.y).toBeCloseTo(2 * u.y, 9);
    c.positionUnits = vec3(0, 0, 0);
    c.step(1, { right: true }, 3);
    expect(c.positionUnits.x).toBeCloseTo(3 * r.x, 9);
    expect(c.positionUnits.y).toBeCloseTo(3 * r.y, 9);
    // 滾轉 90° 後相機的「右」是世界的上下方向
    expect(Math.abs(r.y)).toBeCloseTo(1, 9);
  });

  it('位移與幀率無關：60 幀 × 1/60 s 與 1 幀 × 1 s 的位移相同；滾轉角亦同', () => {
    const a = new FlyCamera();
    const b = new FlyCamera();
    for (let i = 0; i < 60; i += 1) a.step(1 / 60, { fwd: true, right: true, rollRight: true }, 5);
    b.step(1, { rollRight: true }, 5);
    expect(a.rollRad).toBeCloseTo(ROLL_RATE_RAD_PER_SECOND, 6);
    expect(b.rollRad).toBeCloseTo(ROLL_RATE_RAD_PER_SECOND, 6);
    const c = new FlyCamera();
    const d = new FlyCamera();
    for (let i = 0; i < 60; i += 1) c.step(1 / 60, { fwd: true, right: true, up: true }, 5);
    d.step(1, { fwd: true, right: true, up: true }, 5);
    expect(c.positionUnits.x).toBeCloseTo(d.positionUnits.x, 9);
    expect(c.positionUnits.y).toBeCloseTo(d.positionUnits.y, 9);
    expect(c.positionUnits.z).toBeCloseTo(d.positionUnits.z, 9);
  });

  it('全自由模式可以越過極點，不翻轉、不卡住', () => {
    const c = new FlyCamera();
    c.roll(1e-9); // 進入全自由
    let prev = c.direction();
    for (let i = 0; i < 400; i += 1) {
      c.look(0, 1 * DEG);
      const d = c.direction();
      // 每步視線只轉 1°（沒有跳變）
      expect(Math.acos(Math.min(1, dot(prev, d))) / DEG).toBeCloseTo(1, 4);
      prev = d;
    }
    // 轉了 400° ＝ 一圈又 40°
    expect(Math.asin(c.direction().y) / DEG).toBeCloseTo(40, 4);
  });

  it('水平鎖定時俯仰有上限，視線不會翻過頭頂', () => {
    const c = new FlyCamera();
    c.look(0, 10);
    expect(c.pitchRad).toBeLessThan(Math.PI / 2);
    expect(c.up().y).toBeGreaterThan(0);
  });

  it('水平復位：保留視線、滾轉歸零', () => {
    const c = new FlyCamera(vec3(0, 0, 0), 1.1, 0.3);
    c.roll(1.3);
    const f = c.direction();
    c.level();
    expect(dot(c.direction(), f)).toBeCloseTo(1, 9);
    expect(c.rollRad).toBeCloseTo(0, 9);
    expect(c.leveled).toBe(true);
  });

  it('對準目標：視線指向目標', () => {
    const c = new FlyCamera(vec3(1, 2, 3));
    c.roll(0.5);
    c.lookToward(vec3(4, -2, 9));
    const d = c.direction();
    const n = Math.hypot(3, -4, 6);
    expect(d.x).toBeCloseTo(3 / n, 9);
    expect(d.y).toBeCloseTo(-4 / n, 9);
    expect(d.z).toBeCloseTo(6 / n, 9);
  });

  it('防穿透：落在天體內部的位置被推回安全球殼，外部位置不變', () => {
    const body = [{ positionUnits: vec3(10, 0, 0), radiusUnits: 2 }];
    const inside = pushOutOfBodies(vec3(10.5, 0, 0), body, 1.02);
    expect(Math.hypot(inside.x - 10, inside.y, inside.z)).toBeCloseTo(2.04, 9);
    const centre = pushOutOfBodies(vec3(10, 0, 0), body, 1.02);
    expect(Math.hypot(centre.x - 10, centre.y, centre.z)).toBeCloseTo(2.04, 9);
    const outside = vec3(20, 1, 1);
    expect(pushOutOfBodies(outside, body)).toBe(outside);
  });
});

describe('相機控制器的自由飛行（Batch E2）', () => {
  const frame = (focus = vec3(0, 0, 0), flyInput = {}) => ({ dtSeconds: 1 / 60, focusId: 'earth', focusPositionUnits: focus, nearestSurfaceUnits: 5, flyInput, boost: false, surfaces: [{ positionUnits: focus, radiusUnits: 1 }] });

  it('環繞模式的上方固定為 +Y；自由飛行滾轉後上方跟著傾斜', () => {
    const c = new CameraController();
    expect(c.update(frame()).upUnits).toEqual(vec3(0, 1, 0));
    c.setMode('free');
    c.roll(90 * DEG);
    const up = c.update(frame()).upUnits;
    expect(Math.abs(up.y)).toBeLessThan(1e-6);
  });

  it('焦點天體移動時，自由飛行的相機跟著平移（不會被甩開）', () => {
    const c = new CameraController();
    c.update(frame());
    c.setMode('free');
    const p0 = c.update(frame(vec3(0, 0, 0))).positionUnits;
    const p1 = c.update(frame(vec3(1000, 0, -500))).positionUnits;
    expect(p1.x - p0.x).toBeCloseTo(1000, 6);
    expect(p1.z - p0.z).toBeCloseTo(-500, 6);
  });

  it('朝天體飛行不會進入內部', () => {
    const c = new CameraController();
    c.orbit.distanceUnits = 3;
    c.update(frame());
    c.setMode('free');
    for (let i = 0; i < 2000; i += 1) {
      const p = c.update({ ...frame(vec3(0, 0, 0), { fwd: true }), nearestSurfaceUnits: 50 }).positionUnits;
      expect(Math.hypot(p.x, p.y, p.z)).toBeGreaterThanOrEqual(1.02 - 1e-9);
    }
  });

  it('離開自由飛行回到進入前的環繞視角', () => {
    const c = new CameraController();
    c.orbit.distanceUnits = 8;
    c.orbit.yawRad = 0.4;
    c.orbit.pitchRad = 0.2;
    const before = c.update(frame());
    c.setMode('free');
    for (let i = 0; i < 100; i += 1) c.update(frame(vec3(0, 0, 0), { fwd: true, rollRight: true }));
    c.setMode('orbit');
    const after = c.update(frame());
    expect(after.positionUnits.x).toBeCloseTo(before.positionUnits.x, 9);
    expect(after.positionUnits.y).toBeCloseTo(before.positionUnits.y, 9);
    expect(after.upUnits).toEqual(vec3(0, 1, 0));
  });

  it('進入自由飛行的第一幀視線仍朝向原本的焦點（平順交接）', () => {
    const c = new CameraController();
    c.orbit.distanceUnits = 8;
    c.orbit.yawRad = 0.4;
    c.orbit.pitchRad = 0.2;
    const orbit = c.update(frame());
    c.setMode('free');
    const free = c.update(frame());
    expect(free.positionUnits.x).toBeCloseTo(orbit.positionUnits.x, 9);
    const d = { x: free.lookAtUnits.x - free.positionUnits.x, y: free.lookAtUnits.y - free.positionUnits.y, z: free.lookAtUnits.z - free.positionUnits.z };
    const t = { x: -orbit.positionUnits.x, y: -orbit.positionUnits.y, z: -orbit.positionUnits.z };
    expect(dot(d, t) / len(t)).toBeCloseTo(1, 9);
  });
});
