import { describe, expect, it } from 'vitest';
import { isQualityLevel, looksLikeIntegratedGpu, QUALITY_LEVELS, QUALITY_PRESETS, RENDER_SCALE_STEPS, ResolutionGovernor, governorStartStep, looksLikeSoftwareRenderer } from './quality';
import { MAX_VISUAL_RATE, PHASE_PERIODS_S, sunPhases, VisualClock } from './visuals/sunTime';

/** 以固定幀時間餵給狀態機，回傳每次調整的 [時間, scale]。 */
function run(g: ResolutionGovernor, seq: (tS: number) => number, seconds: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let t = 0;
  while (t < seconds) {
    const ms = seq(t);
    t += ms / 1000;
    const r = g.push(ms, t);
    if (r !== null) out.push([Number(t.toFixed(2)), r]);
  }
  return out;
}

describe('quality presets', () => {
  it('has all four levels with budgets matching ROADMAP (High 14 ms, Ultra 28 ms)', () => {
    expect([...QUALITY_LEVELS]).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(QUALITY_PRESETS.high.budgetMs).toBe(14);
    expect(QUALITY_PRESETS.ultra.budgetMs).toBe(28);
    expect(QUALITY_PRESETS.low.post).toBe(false);
    expect(QUALITY_PRESETS.ultra.cellLayers).toBeGreaterThanOrEqual(QUALITY_PRESETS.high.cellLayers);
  });
  it('validates level strings', () => {
    expect(isQualityLevel('high')).toBe(true);
    expect(isQualityLevel('HIGH')).toBe(false);
    expect(isQualityLevel(3)).toBe(false);
  });
  it('detects integrated GPUs but not discrete ones', () => {
    expect(looksLikeIntegratedGpu('ANGLE (AMD, AMD Radeon 740M Graphics (0x00001901) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(true);
    expect(looksLikeIntegratedGpu('ANGLE (Intel, Intel(R) UHD Graphics 630, D3D11)')).toBe(true);
    expect(looksLikeIntegratedGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU (0x000028E1) Direct3D11, D3D11)')).toBe(false);
    expect(looksLikeIntegratedGpu('ANGLE (AMD, AMD Radeon RX 7600, D3D11)')).toBe(false);
  });
});

describe('ResolutionGovernor (anti-oscillation)', () => {
  it('does not change while healthy at 60 Hz (16.7 ms) even with a 14 ms budget', () => {
    const g = new ResolutionGovernor(14);
    expect(run(g, () => 16.7, 60)).toEqual([]);
    expect(g.scale).toBe(1);
  });
  it('steps down one level at a time with ≥3 s cooldown under sustained overload', () => {
    const g = new ResolutionGovernor(14);
    const ch = run(g, () => 30, 6);
    expect(ch.length).toBeGreaterThanOrEqual(1);
    expect(ch[0]?.[1]).toBe(RENDER_SCALE_STEPS[1]);
    for (let i = 1; i < ch.length; i++) expect((ch[i]?.[0] ?? 0) - (ch[i - 1]?.[0] ?? 0)).toBeGreaterThanOrEqual(3);
  });
  it('locks after 2 changes per minute instead of oscillating', () => {
    const g = new ResolutionGovernor(14);
    // 交替：過載 5 s、輕載 12 s … 模擬在邊界來回
    const ch = run(g, (t) => (Math.floor(t / 8) % 2 === 0 ? 30 : 4), 60);
    expect(ch.length).toBeLessThanOrEqual(2 + 1); // 每分鐘最多調整 2 次（滑動視窗，邊界容許 +1）
  });
  it('steps back up only after 10 s of headroom, then waits 30 s before the next step', () => {
    const g = new ResolutionGovernor(14, {}, 3);
    const ch = run(g, () => 4, 80);
    expect(ch[0]?.[0]).toBeGreaterThanOrEqual(10);
    expect(ch[0]?.[1]).toBe(RENDER_SCALE_STEPS[2]);
    expect((ch[1]?.[0] ?? 0) - (ch[0]?.[0] ?? 0)).toBeGreaterThanOrEqual(30);
  });
  it('ignores hidden-tab long frames (>250 ms)', () => {
    const g = new ResolutionGovernor(14);
    for (let i = 0; i < 100; i++) expect(g.push(1000, i)).toBeNull();
    expect(g.scale).toBe(1);
  });
});

describe('software renderer starts at the lowest render scale (E-06／E-07)', () => {
  it('detects SwiftShader / llvmpipe / Basic Render, not real GPUs', () => {
    expect(looksLikeSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe(true);
    expect(looksLikeSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(looksLikeSoftwareRenderer('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)')).toBe(true);
    expect(looksLikeSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 4050 Laptop GPU Direct3D11)')).toBe(false);
    expect(looksLikeSoftwareRenderer('ANGLE (AMD, AMD Radeon(TM) 740M Graphics Direct3D11)')).toBe(false);
  });
  it('start step: software → 0.5; otherwise unchanged (Low → 0.7, others → 1)', () => {
    const scale = (base: number, sw: boolean) => new ResolutionGovernor(10, {}, governorStartStep(base, sw)).scale;
    expect(scale(1, true)).toBe(0.5);
    expect(scale(0.75, true)).toBe(0.5);
    expect(scale(1, false)).toBe(1);
    expect(scale(0.75, false)).toBe(0.7);
  });
  it('long frames are ignored when the page is not known to be steadily visible (hidden tab / background throttling)', () => {
    const g = new ResolutionGovernor(10, {}, governorStartStep(1, false));
    for (let i = 0; i < 200; i++) g.push(600, i * 0.6);
    expect(g.scale).toBe(1);
  });
});

describe('real slow GPU: sustained >250 ms frames while the page stays visible (R-05)', () => {
  it('drops straight to the lowest step after 8 consecutive slow visible frames', () => {
    const g = new ResolutionGovernor(10);
    const out: Array<number | null> = [];
    for (let i = 0; i < 8; i++) out.push(g.push(400, (i + 1) * 0.25, true));
    expect(out.slice(0, 7).every((x) => x === null)).toBe(true);
    expect(out[7]).toBe(0.5);
    expect(g.scale).toBe(0.5);
    for (let i = 0; i < 50; i++) expect(g.push(400, 3 + i * 0.25, true)).toBeNull();
  });
  it('a frame spanning a visibility change breaks the run (returning to a hidden tab is not a slow GPU)', () => {
    const g = new ResolutionGovernor(10);
    for (let round = 0; round < 10; round++) {
      for (let i = 0; i < 7; i++) g.push(1000, round * 2 + i * 0.25, true);
      g.push(5000, round * 2 + 1.9, false);
    }
    expect(g.scale).toBe(1);
  });
  it('isolated hitches (shader compile, loading) do not trigger it; a normal frame resets the run', () => {
    const g = new ResolutionGovernor(14);
    let t = 0;
    for (let i = 0; i < 600; i++) {
      const ms = i % 60 < 5 ? 300 : 12; // 每 60 幀有連續 5 幀卡頓
      t += Math.min(ms, 250) / 1000;
      g.push(ms, t, true);
    }
    expect(g.scale).toBe(1);
  });
  it('still works after the oscillation lock, and can recover upward later through the normal path', () => {
    const g = new ResolutionGovernor(10, { upStableS: 1, upCooldownS: 1, maxChangesPerMinute: 5 });
    let t = 0;
    for (let i = 0; i < 8; i++) g.push(300, (t += 0.25), true);
    expect(g.scale).toBe(0.5);
    let up: number | null = null;
    for (let i = 0; i < 400 && up === null; i++) up = g.push(5, (t += 0.005), true);
    expect(up).toBe(0.6);
    const locked = new ResolutionGovernor(10, { downCooldownS: 0, maxChangesPerMinute: 1 });
    let u = 0;
    for (let i = 0; i < 200; i++) locked.push(40, (u += 0.04), true);
    expect(locked.locked).toBe(true);
    expect(locked.scale).toBe(0.85);
    for (let i = 0; i < 8; i++) locked.push(300, (u += 0.25), true);
    expect(locked.scale).toBe(0.5);
  });
});

describe('visual clock (virtual-clock driven, no wall clock)', () => {
  it('phases are in [0,1) and periodic over the declared periods', () => {
    for (const t of [0, 1.5, 1e6, -3.2]) for (const p of sunPhases(t)) expect(p).toBeGreaterThanOrEqual(0), expect(p).toBeLessThan(1);
    const a = sunPhases(12.3);
    const b = sunPhases(12.3 + PHASE_PERIODS_S[0] * PHASE_PERIODS_S[1] * PHASE_PERIODS_S[2]);
    for (let i = 0; i < 3; i++) expect(b[i] as number).toBeCloseTo(a[i] as number, 6);
  });
  it('clamps simulation rate to avoid strobing at high time multipliers', () => {
    const c = new VisualClock();
    c.advance(2_460_000, 0.016, false);
    const before = c.seconds;
    c.advance(2_460_000 + 1, 0.016, false); // +1 day in one frame
    expect(c.seconds - before).toBeCloseTo(MAX_VISUAL_RATE * 0.016, 6);
  });
  it('keeps boiling slowly when time is paused, freezes under reduced motion', () => {
    const c = new VisualClock();
    c.advance(2_460_000, 0.016, false);
    const s0 = c.seconds;
    c.advance(2_460_000, 0.016, false);
    expect(c.seconds).toBeGreaterThan(s0);
    const r = new VisualClock();
    r.advance(2_460_000, 0.016, true);
    r.advance(2_460_000 + 0.001, 0.016, true);
    expect(r.seconds).toBe(0);
  });
});
