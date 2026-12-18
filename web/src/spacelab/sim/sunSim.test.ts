import { describe, expect, it } from 'vitest';
import { leadingPolarity, shearLagDeg } from '../../science';
import { EMERGE_END_DAY, EMERGE_START_DAY, LOOP_PARTICLES_PER_LINE, LoopFlow, PROMINENCE_CAPACITY, PROMINENCE_START_DAY, Prominence, SPOT_DECAY_START_DAY, SpotField, emergence, eruptionFlare, eruptionFront, lagTurns, rotateToAxis, windingSegments } from './sunSim';
import type { ParticleBuffers } from './windSim';

const lonOf = (p: Float32Array, o: number): number => (Math.atan2(p[o + 1]!, p[o]!) * 180) / Math.PI;

describe('較差自轉纏繞磁力線', () => {
  it('第 0 天是沿經線的直線；赤道上的點永遠不動（隨赤道轉的座標）', () => {
    const a = windingSegments(0, 4, 40);
    for (let k = 0; k < 40; k += 1) expect(Math.abs(lonOf(a.positions, k * 6))).toBeLessThan(1e-4);
    const b = windingSegments(120, 4, 40);
    // 第 20 段的起點在赤道（-78 + 156·20/40 = 0）
    expect(Math.abs(lonOf(b.positions, 20 * 6))).toBeLessThan(1e-4);
    expect(b.positions.every(Number.isFinite)).toBe(true);
  });
  it('高緯落後量等於 Snodgrass–Ulrich 剖面的剪切量，且隨時間線性增加', () => {
    const days = 20;
    const b = windingSegments(days, 1, 156);
    // 第 126 段起點緯度 = -78 + 126 = 48°
    const lon = lonOf(b.positions, 126 * 6);
    expect(-lon).toBeCloseTo(shearLagDeg(48, days), 3);
    expect(lagTurns(60, 240)).toBeCloseTo(2 * lagTurns(60, 120), 9);
    expect(lagTurns(60, 240)).toBeGreaterThan(1.5);
    expect(lagTurns(0, 240)).toBe(0);
    // 南北對稱
    expect(lonOf(b.positions, 30 * 6)).toBeCloseTo(lonOf(b.positions, 126 * 6), 3);
  });
  it('纏繞越久，中緯線段越偏橙（被拉向東西方向）；非法天數拋錯', () => {
    const early = windingSegments(5, 1, 96);
    const late = windingSegments(200, 1, 96);
    const k = 70; // 中緯
    expect(late.rgba[k * 8]!).toBeGreaterThan(early.rgba[k * 8]! + 0.3);
    expect(() => windingSegments(-1)).toThrow(RangeError);
    expect(() => windingSegments(Number.NaN)).toThrow(RangeError);
  });
});

describe('活動區磁環與電漿流動（示意）', () => {
  const buffers = (n: number): ParticleBuffers => ({ position: new Float32Array(n * 3), tail: new Float32Array(n * 3), color: new Float32Array(n * 3), size: new Float32Array(n), alpha: new Float32Array(n) });
  it('南北半球領先極性相反（Hale）、領先者較靠赤道（Joy）；有封閉磁環', () => {
    const f = new LoopFlow(18, 25, 3);
    expect(f.bipoles[0]!.leadingPolarity).toBe(leadingPolarity(18, 25));
    expect(f.bipoles[1]!.leadingPolarity).toBe(-f.bipoles[0]!.leadingPolarity);
    expect(f.bipoles[0]!.tiltDeg).toBeGreaterThan(0);
    expect(f.loops.length).toBeGreaterThan(8);
    expect(new LoopFlow(30, 25, 3).bipoles[0]!.tiltDeg).toBeGreaterThan(f.bipoles[0]!.tiltDeg);
    expect(() => new LoopFlow(60, 25, 3)).toThrow(RangeError);
  });
  it('浮現前沒有磁環與粒子；浮現後粒子都在磁環高度內並沿磁環移動；同種子可重現', () => {
    const f = new LoopFlow(18, 25, 3);
    const o = buffers(f.capacity);
    expect(emergence(EMERGE_START_DAY)).toBe(0);
    expect(emergence(EMERGE_END_DAY)).toBe(1);
    expect(f.segments(EMERGE_START_DAY - 1).positions.length).toBe(0);
    expect(f.write(3, EMERGE_START_DAY - 1, o)).toBe(0);
    const n = f.write(30, 200, o);
    expect(n).toBe(f.loops.length * LOOP_PARTICLES_PER_LINE);
    for (let i = 0; i < n; i += 1) {
      const r = Math.hypot(o.position[i * 3]!, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
      expect(r).toBeGreaterThan(1.0);
      expect(r).toBeLessThan(1.6);
    }
    const x0 = o.position[0]!;
    const o2 = buffers(f.capacity);
    new LoopFlow(18, 25, 3).write(30, 200, o2);
    expect(o2.position[0]).toBe(x0);
    f.write(30.5, 200, o2);
    expect(o2.position[0]).not.toBe(x0);
    // 半浮現時磁環較矮
    const half = f.segments(110).positions;
    const full = f.segments(200).positions;
    const maxR = (p: Float32Array): number => { let m = 0; for (let i = 0; i < p.length; i += 3) m = Math.max(m, Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!)); return m; };
    expect(maxR(half)).toBeLessThan(maxR(full));
  });
});

describe('日珥與爆發（概念示意）', () => {
  const buffers = (n: number): ParticleBuffers => ({ position: new Float32Array(n * 3), tail: new Float32Array(n * 3), color: new Float32Array(n * 3), size: new Float32Array(n), alpha: new Float32Array(n) });
  it('日珥質量隨時間累積；粒子懸在南半球活動區磁環上、集中在環頂附近', () => {
    const flow = new LoopFlow(18, 25, 3);
    const prom = new Prominence(flow, 3);
    const o = buffers(PROMINENCE_CAPACITY);
    expect(Prominence.mass(PROMINENCE_START_DAY)).toBe(0);
    expect(prom.write(1, PROMINENCE_START_DAY, 0, o)).toBe(0);
    const half = prom.write(1, PROMINENCE_START_DAY + 35, 0, o);
    const full = prom.write(1, 240, 0, o);
    expect(half).toBeGreaterThan(50);
    expect(full).toBe(PROMINENCE_CAPACITY);
    expect(half).toBeLessThan(full);
    let high = 0;
    for (let i = 0; i < full; i += 1) {
      const r = Math.hypot(o.position[i * 3]!, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
      expect(r).toBeGreaterThan(1);
      expect(o.position[i * 3 + 2]!).toBeLessThan(0.05); // 南半球
      if (r > 1.08) high += 1;
    }
    expect(high).toBeGreaterThan(full * 0.5);
    const ax = prom.axis(240);
    expect(Math.hypot(...ax)).toBeCloseTo(1, 9);
    expect(ax[2]).toBeLessThan(0);
  });
  it('爆發：先閃焰後拋出；日珥被抬升並變淡，結束時消失', () => {
    expect(eruptionFront(0)).toBeNull();
    expect(eruptionFront(0.1)).toBeNull();
    expect(eruptionFront(0.5)!).toBeGreaterThan(1.05);
    expect(eruptionFront(1)!).toBeCloseTo(8.55, 6);
    expect(eruptionFront(1)!).toBeGreaterThan(eruptionFront(0.5)!);
    expect(eruptionFlare(0)).toBe(0);
    expect(eruptionFlare(0.1)).toBeCloseTo(1, 9);
    expect(eruptionFlare(0.9)).toBeLessThan(0.05);
    const prom = new Prominence(new LoopFlow(18, 25, 3), 3);
    const a = buffers(PROMINENCE_CAPACITY);
    const b = buffers(PROMINENCE_CAPACITY);
    prom.write(2, 240, 0, a);
    const n = prom.write(2, 240, 0.6, b);
    expect(n).toBe(PROMINENCE_CAPACITY);
    const r = (o: ParticleBuffers, i: number): number => Math.hypot(o.position[i * 3]!, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
    expect(r(b, 5)).toBeGreaterThan(r(a, 5) * 2);
    expect(b.alpha[5]!).toBeLessThan(a.alpha[5]!);
    expect(prom.write(2, 240, 1, b)).toBe(0);
  });
  it('rotateToAxis：+X 轉到指定軸，長度不變', () => {
    const o = buffers(2);
    o.position.set([2, 0, 0, 0, 1, 0]);
    o.tail.set([1, 0, 0, 0, 0, 3]);
    const axis: [number, number, number] = [0, 0.6, -0.8];
    rotateToAxis(o, 2, axis);
    expect(o.position[0]).toBeCloseTo(0, 5);
    expect(o.position[1]).toBeCloseTo(1.2, 5);
    expect(o.position[2]).toBeCloseTo(-1.6, 5);
    expect(Math.hypot(o.position[3]!, o.position[4]!, o.position[5]!)).toBeCloseTo(1, 5);
    expect(o.position[3]! * axis[0] + o.position[4]! * axis[1] + o.position[5]! * axis[2]).toBeCloseTo(0, 5);
    expect(Math.hypot(o.tail[3]!, o.tail[4]!, o.tail[5]!)).toBeCloseTo(3, 5);
  });
});

describe('黑子演化（概念示意）', () => {
  it('面積隨浮現成長；衰減期後隨黑子衰減得比領先黑子多', () => {
    expect(SpotField.area(EMERGE_START_DAY, true)).toBe(0);
    expect(SpotField.area(EMERGE_END_DAY, true)).toBeCloseTo(1, 9);
    expect(SpotField.area(EMERGE_END_DAY, false)).toBeCloseTo(1, 9);
    expect(SpotField.area(SPOT_DECAY_START_DAY, false)).toBeCloseTo(1, 9);
    expect(SpotField.area(240, true)).toBeCloseTo(0.8, 6);
    expect(SpotField.area(240, false)).toBeCloseTo(0.25, 6);
  });
  it('斑點貼在日面上、位於活動區緯度附近；浮現前沒有黑子；結果可重現', () => {
    const flow = new LoopFlow(18, 25, 3);
    const spots = new SpotField(flow, 3);
    const mk = (): ParticleBuffers => ({ position: new Float32Array(spots.capacity * 3), tail: new Float32Array(spots.capacity * 3), color: new Float32Array(spots.capacity * 3), size: new Float32Array(spots.capacity), alpha: new Float32Array(spots.capacity) });
    const a = mk();
    expect(spots.write(EMERGE_START_DAY - 1, a)).toBe(0);
    const n = spots.write(170, a);
    expect(n).toBe(spots.capacity);
    for (let i = 0; i < n; i += 1) {
      const r = Math.hypot(a.position[i * 3]!, a.position[i * 3 + 1]!, a.position[i * 3 + 2]!);
      expect(r).toBeCloseTo(1.0035, 4);
      const lat = Math.abs((Math.asin(a.position[i * 3 + 2]! / r) * 180) / Math.PI);
      expect(lat).toBeGreaterThan(4);
      expect(lat).toBeLessThan(36);
      expect(a.color[i * 3]!).toBeLessThan(0.4); // 暗色
    }
    const b = mk();
    new SpotField(new LoopFlow(18, 25, 3), 3).write(170, b);
    expect(Array.from(b.position)).toEqual(Array.from(a.position));
    // 衰減期：部分黑子（後隨）變小
    const late = mk();
    spots.write(240, late);
    let smaller = 0;
    let kept = 0;
    for (let i = 0; i < n; i += 1) {
      const ratio = late.size[i]! / a.size[i]!;
      if (ratio < 0.6) smaller += 1;
      else if (ratio > 0.85) kept += 1;
    }
    expect(smaller).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(0);
  });
});
