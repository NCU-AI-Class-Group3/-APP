import { describe, expect, it } from 'vitest';
import { leadingPolarity, shearLagDeg } from '../../science';
import { EMERGE_END_DAY, EMERGE_START_DAY, LOOP_PARTICLES_PER_LINE, LoopFlow, emergence, lagTurns, windingSegments } from './sunSim';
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
