import { describe, expect, it } from 'vitest';
import { INTERIOR_CAPACITY, InteriorSim, R_CORE, R_CZ, ringSegments } from './interiorSim';
import type { ParticleBuffers } from './windSim';

const buffers = (): ParticleBuffers => ({ position: new Float32Array(INTERIOR_CAPACITY * 3), tail: new Float32Array(INTERIOR_CAPACITY * 3), color: new Float32Array(INTERIOR_CAPACITY * 3), size: new Float32Array(INTERIOR_CAPACITY), alpha: new Float32Array(INTERIOR_CAPACITY) });
const ALL = { core: true, radiative: true, convective: true, escape: true };
const NONE = { core: false, radiative: false, convective: false, escape: false };
const radii = (o: ParticleBuffers, n: number): number[] => Array.from({ length: n }, (_, i) => Math.hypot(o.position[i * 3]!, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!));

describe('太陽內部剖面動畫（示意）', () => {
  it('分區半徑取自既有內部模型', () => {
    expect(R_CORE).toBe(0.25);
    expect(R_CZ).toBe(0.713);
  });
  it('各區粒子留在各自的半徑範圍；全部用滿容量；數值有限', () => {
    const sim = new InteriorSim(7);
    const o = buffers();
    expect(sim.write(12.3, ALL, o)).toBe(INTERIOR_CAPACITY);
    expect(o.position.every(Number.isFinite)).toBe(true);
    const core = sim.write(12.3, { ...NONE, core: true }, o);
    for (const r of radii(o, core)) expect(r).toBeLessThan(R_CORE);
    const rad = sim.write(12.3, { ...NONE, radiative: true }, o);
    for (const r of radii(o, rad)) {
      expect(r).toBeGreaterThan(R_CORE - 0.04);
      expect(r).toBeLessThan(R_CZ + 1e-6);
    }
    for (let i = 0; i < rad; i += 1) expect(o.position[i * 3]!).toBeGreaterThan(-0.03); // 保留的半球
    const conv = sim.write(12.3, { ...NONE, convective: true }, o);
    for (const r of radii(o, conv)) {
      expect(r).toBeGreaterThan(R_CZ - 1e-6);
      expect(r).toBeLessThan(1 + 1e-6);
    }
    const esc = sim.write(12.3, { ...NONE, escape: true }, o);
    for (const r of radii(o, esc)) expect(r).toBeGreaterThan(1);
    expect(sim.write(1, NONE, o)).toBe(0);
  });
  it('輻射層：路徑曲折（走過的路遠大於淨位移），但長時間平均是向外的', () => {
    const sim = new InteriorSim(7);
    const p = new Float32Array(3);
    let path = 0;
    let net = 0;
    let outward = 0;
    for (let i = 0; i < 200; i += 1) {
      // 取同一個行走者一個週期內的 40 個取樣（避開週期交界）
      let prev: [number, number, number] | null = null;
      let first = 0;
      let last = 0;
      let len = 0;
      for (let s = 0; s < 40; s += 1) {
        sim.walker(i, s * 0.5, p, 0);
        const r = Math.hypot(p[0]!, p[1]!, p[2]!);
        if (prev) {
          const d = Math.hypot(p[0]! - prev[0], p[1]! - prev[1], p[2]! - prev[2]);
          if (d > 0.2) { prev = null; len = 0; first = r; } else len += d;
        } else first = r;
        prev = [p[0]!, p[1]!, p[2]!];
        last = r;
      }
      path += len;
      net += Math.abs(last - first);
      outward += last - first;
    }
    expect(path).toBeGreaterThan(net * 1.8);
    expect(outward).toBeGreaterThan(0);
  });
  it('對流：同一時刻有上升（亮）也有下沉（暗）的粒子；隨時間循環', () => {
    const sim = new InteriorSim(7);
    const o = buffers();
    const n = sim.write(3, { ...NONE, convective: true }, o);
    const a = Array.from(o.alpha.subarray(0, n));
    expect(Math.max(...a)).toBeGreaterThan(0.9);
    expect(Math.min(...a)).toBeLessThan(0.5);
    const x0 = o.position[0]!;
    const o2 = buffers();
    sim.write(3 + 6, { ...NONE, convective: true }, o2);
    expect(o2.position[0]!).toBeCloseTo(x0, 5); // 週期 6 動畫秒
    sim.write(4, { ...NONE, convective: true }, o2);
    expect(o2.position[0]).not.toBe(x0);
  });
  it('同種子可重現；不同種子不同', () => {
    const a = buffers();
    const b = buffers();
    new InteriorSim(5).write(9, ALL, a);
    new InteriorSim(5).write(9, ALL, b);
    expect(Array.from(a.position)).toEqual(Array.from(b.position));
    new InteriorSim(6).write(9, ALL, b);
    expect(b.position[900]).not.toBe(a.position[900]);
  });
  it('剖面圓在 x＝0 平面上、半徑正確；非法半徑拋錯', () => {
    const s = ringSegments([{ r: 0.713, rgba: [1, 1, 1, 1] }], 60);
    expect(s.positions.length).toBe(360);
    for (let i = 0; i < s.positions.length; i += 3) {
      expect(s.positions[i]).toBe(0);
      expect(Math.hypot(s.positions[i + 1]!, s.positions[i + 2]!)).toBeCloseTo(0.713, 6);
    }
    expect(() => ringSegments([{ r: 0, rgba: [1, 1, 1, 1] }])).toThrow(RangeError);
  });
});
