import { describe, expect, it } from 'vitest';
import { magnetopause, parker } from '../../science';
import { boundaryTimeline, DEFAULT_MAGNETO, MAG_CAPACITY, MAG_DURATION_S, MAG_SPAWN_X, MagnetoSim, PrecipitationSim, auroraGeometry, reSpeed } from './magnetoSim';
import type { ParticleBuffers } from './windSim';
import { advanceClock, CATCH_UP_HOLD_S, clockMayAdvance, type ClockCore } from './labClock';

const buffers = (n = MAG_CAPACITY): ParticleBuffers => ({ position: new Float32Array(n * 3), tail: new Float32Array(n * 3), color: new Float32Array(n * 3), size: new Float32Array(n), alpha: new Float32Array(n) });

describe('磁層動態情境（平靜 → 增壓 → 恢復）', () => {
  it('t = 0 已是穩態繞流：邊界等於 Shue 模型的平靜值，粒子充滿上游與磁鞘', () => {
    const s = new MagnetoSim(DEFAULT_MAGNETO, 1);
    const q = DEFAULT_MAGNETO.quiet;
    const expected = magnetopause.shue1998(q.bzNt, parker.dynamicPressureNPa(q.densityCm3, q.speedKmS));
    expect(s.magnetopause.standoffRe).toBeCloseTo(expected.standoffRe, 9);
    expect(s.phase).toBe('quiet');
    expect(s.particleCount).toBeGreaterThan(1500);
    const o = buffers();
    const n = s.write(o);
    expect(o.position.subarray(0, n * 3).every(Number.isFinite)).toBe(true);
    let tail = 0;
    for (let i = 0; i < n; i += 1) if (o.position[i * 3]! < -20) tail += 1;
    expect(tail).toBeGreaterThan(100);
  });

  it('太陽風粒子不進入磁層頂內部（繞流）', () => {
    const s = new MagnetoSim(DEFAULT_MAGNETO, 2);
    for (const t of [0, 20, 30, 45]) {
      s.advanceTo(t);
      const o = buffers();
      const n = s.write(o);
      const mp = s.magnetopause;
      let insideCount = 0;
      for (let i = 0; i < n; i += 1) {
        const x = o.position[i * 3]!;
        const rho = Math.hypot(o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
        const r = Math.hypot(x, rho);
        const th = Math.min(Math.acos(x / r), (150 * Math.PI) / 180);
        if (r < magnetopause.magnetopauseRadiusRe(mp, th) * 0.97 && th < (149 * Math.PI) / 180) insideCount += 1;
      }
      // 邊界正在移動時允許極少數粒子暫時落在新邊界內側
      expect(insideCount / n).toBeLessThan(0.01);
    }
  });

  it('前緣抵達前地球附近沒有任何變化；抵達後磁層頂才內縮，之後恢復', () => {
    const s = new MagnetoSim(DEFAULT_MAGNETO, 3);
    const r0 = s.magnetopause.standoffRe;
    const p = DEFAULT_MAGNETO;
    const travel = (MAG_SPAWN_X - s.bowShockStandoffRe) / reSpeed(p.storm.speedKmS);
    s.advanceTo(p.onsetS + travel * 0.8);
    expect(s.phase).toBe('approaching');
    expect(s.arrivalS).toBeNull();
    expect(s.magnetopause.standoffRe).toBeCloseTo(r0, 9);
    s.advanceTo(p.onsetS + travel + 6);
    expect(s.arrivalS).not.toBeNull();
    expect(s.arrivalS!).toBeGreaterThan(p.onsetS + travel - 0.2);
    expect(s.arrivalS!).toBeLessThan(p.onsetS + travel + 0.2);
    expect(s.phase).toBe('compressed');
    const storm = magnetopause.shue1998(p.storm.bzNt, parker.dynamicPressureNPa(p.storm.densityCm3, p.storm.speedKmS));
    expect(s.magnetopause.standoffRe).toBeLessThan(r0 - 2);
    expect(s.magnetopause.standoffRe).toBeGreaterThan(storm.standoffRe - 0.05);
    expect(s.magnetopause.standoffRe).toBeLessThan(storm.standoffRe * 1.08);
    expect(s.activity).toBeGreaterThan(0.6);
    s.advanceTo(MAG_DURATION_S);
    expect(s.magnetopause.standoffRe).toBeGreaterThan(r0 * 0.97);
    expect(s.phase).toBe('quiet');
    expect(s.activity).toBeLessThan(0.25);
  });

  it('增壓段的粒子較密（通量 n·v）且較快', () => {
    const s = new MagnetoSim(DEFAULT_MAGNETO, 4);
    const o = buffers();
    const density = (lo: number, hi: number): number => {
      const n = s.write(o);
      let c = 0;
      for (let i = 0; i < n; i += 1) if (o.position[i * 3]! > lo && o.position[i * 3]! < hi) c += 1;
      return c;
    };
    const before = density(24, 34);
    s.advanceTo(DEFAULT_MAGNETO.onsetS + 4.5);
    const slab = s.slab()!;
    expect(slab.lead).toBeLessThan(24);
    const after = density(24, 34);
    const q = DEFAULT_MAGNETO.quiet;
    const st = DEFAULT_MAGNETO.storm;
    // 線密度 ∝ 通量／速度 ＝ n
    expect(after / before).toBeGreaterThan(0.75 * (st.densityCm3 / q.densityCm3));
    expect(after / before).toBeLessThan(1.25 * (st.densityCm3 / q.densityCm3));
  });

  it('可重現：同一 (種子, 參數, t) 得到相同狀態；倒回後重算結果相同', () => {
    const a = new MagnetoSim(DEFAULT_MAGNETO, 9);
    const b = new MagnetoSim(DEFAULT_MAGNETO, 9);
    a.advanceTo(30);
    b.advanceTo(50);
    b.advanceTo(30);
    expect(b.time).toBeCloseTo(a.time, 9);
    expect(b.particleCount).toBe(a.particleCount);
    const A = buffers();
    const B = buffers();
    a.write(A);
    b.write(B);
    expect(Array.from(B.position.subarray(0, 600))).toEqual(Array.from(A.position.subarray(0, 600)));
    expect(b.magnetopause.standoffRe).toBe(a.magnetopause.standoffRe);
    // 暫停＝不呼叫 advanceTo：狀態不變
    const c0 = a.particleCount;
    a.advanceTo(30);
    expect(a.particleCount).toBe(c0);
    // 共推進 110 動畫秒（3,300 步 × 上萬顆粒子），單獨執行約 2.5 秒；預設 5 秒時限在 69 個測試檔平行時偶發逾時
  }, 20000);

  it('調整增壓參數會改變結果：較弱的增壓 → 內縮較少', () => {
    const strong = new MagnetoSim(DEFAULT_MAGNETO, 5);
    const weak = new MagnetoSim({ ...DEFAULT_MAGNETO, storm: { densityCm3: 8, speedKmS: 450, bzNt: 0 } }, 5);
    strong.advanceTo(40);
    weak.advanceTo(40);
    expect(weak.magnetopause.standoffRe).toBeGreaterThan(strong.magnetopause.standoffRe + 1.5);
    expect(weak.activity).toBeLessThan(strong.activity);
  });

  it('磁力線：全部有限、在磁層頂內；增壓時日側最遠點內縮', () => {
    const s = new MagnetoSim(DEFAULT_MAGNETO, 6);
    const quiet = s.fieldLineSegments();
    s.advanceTo(34);
    const comp = s.fieldLineSegments();
    const maxX = (d: { positions: Float32Array }): number => {
      let m = 0;
      for (let i = 0; i < d.positions.length; i += 3) m = Math.max(m, d.positions[i]!);
      return m;
    };
    expect(quiet.positions.length).toBeGreaterThan(600);
    expect(quiet.rgba.length).toBe((quiet.positions.length / 3) * 4);
    expect(quiet.positions.every(Number.isFinite)).toBe(true);
    expect(comp.positions.every(Number.isFinite)).toBe(true);
    expect(maxX(comp)).toBeLessThan(maxX(quiet) - 1);
    expect(maxX(comp)).toBeLessThan(s.magnetopause.standoffRe);
  });

  it('邊界時間序列（無粒子）與完整模擬的邊界一致', () => {
    const tl = boundaryTimeline(DEFAULT_MAGNETO, 6);
    const s = new MagnetoSim(DEFAULT_MAGNETO, 77);
    for (const row of tl) {
      s.advanceTo(row.t);
      expect(row.standoffRe).toBeCloseTo(s.magnetopause.standoffRe, 9);
    }
    expect(Math.min(...tl.map((r) => r.standoffRe))).toBeLessThan(tl[0]!.standoffRe - 2);
  });

  it('非法參數拋 RangeError', () => {
    expect(() => new MagnetoSim({ ...DEFAULT_MAGNETO, storm: { densityCm3: Number.NaN, speedKmS: 600, bzNt: 0 } }, 1)).toThrow(RangeError);
  });
});

describe('極光幕與沉降粒子（概念示意）', () => {
  it('極光幕在地表上方約 100 km 起，活動度升高時橢圓向低緯擴張', () => {
    const lowLat = (act: number): number => {
      const g = auroraGeometry(act);
      expect(g.positions.every(Number.isFinite)).toBe(true);
      expect(Math.max(...g.indices)).toBeLessThan(g.positions.length / 3);
      let min = 90;
      for (let i = 0; i < g.positions.length; i += 3) {
        const r = Math.hypot(g.positions[i]!, g.positions[i + 1]!, g.positions[i + 2]!);
        expect(r).toBeGreaterThan(1.015);
        expect(r).toBeLessThan(1.24);
        min = Math.min(min, (Math.asin(Math.abs(g.positions[i + 2]!) / r) * 180) / Math.PI);
      }
      return min;
    };
    expect(lowLat(0.9)).toBeLessThan(lowLat(0.1) - 5);
  });
  it('沉降粒子沿磁力線往地球移動，數量隨活動度增加，位置有限且在地表之上', () => {
    const p = new PrecipitationSim(600, 3);
    const o = buffers(600);
    const few = p.write(1, 0.05, o);
    const many = p.write(1, 0.9, o);
    expect(many).toBeGreaterThan(few * 3);
    for (let i = 0; i < many; i += 1) {
      const r = Math.hypot(o.position[i * 3]!, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
      const rt = Math.hypot(o.tail[i * 3]!, o.tail[i * 3 + 1]!, o.tail[i * 3 + 2]!);
      expect(Number.isFinite(r)).toBe(true);
      expect(r).toBeGreaterThan(1.01);
      expect(rt).toBeGreaterThanOrEqual(r - 1e-6);
    }
  });
});

describe('磁力線分幀追蹤', () => {
  it('分批完成的結果與一次做完相同；工作建立後模擬繼續前進不影響該批', () => {
    const sim = new MagnetoSim(DEFAULT_MAGNETO, 1, false);
    sim.advanceTo(5);
    const whole = sim.fieldLineSegments();
    const job = sim.fieldLineJob();
    let steps = 0;
    while (!job.step(6)) {
      steps += 1;
      sim.advanceTo(5 + steps); // 中途邊界已改變
    }
    expect(steps).toBeGreaterThan(8);
    const sliced = job.result();
    expect(sliced.positions.length).toBe(whole.positions.length);
    expect(Array.from(sliced.positions)).toEqual(Array.from(whole.positions));
    expect(Array.from(sliced.rgba)).toEqual(Array.from(whole.rgba));
    // 之後重建會反映新的（被壓縮的）邊界
    sim.advanceTo(30);
    expect(sim.fieldLineSegments().positions.length).not.toBe(whole.positions.length);
  });
});

describe('分幀快轉', () => {
  it('限制每次呼叫的步數時回報尚未追上；追上後的狀態與一次走完完全相同', () => {
    const whole = new MagnetoSim(DEFAULT_MAGNETO, 4);
    expect(whole.advanceTo(30)).toBe(true);
    const sliced = new MagnetoSim(DEFAULT_MAGNETO, 4);
    let calls = 0;
    while (!sliced.advanceTo(30, 16)) calls += 1;
    expect(calls).toBeGreaterThan(50);
    expect(sliced.time).toBe(whole.time);
    expect(sliced.magnetopause.standoffRe).toBe(whole.magnetopause.standoffRe);
    expect(sliced.particleCount).toBe(whole.particleCount);
    const mk = (): ParticleBuffers => ({ position: new Float32Array(MAG_CAPACITY * 3), tail: new Float32Array(MAG_CAPACITY * 3), color: new Float32Array(MAG_CAPACITY * 3), size: new Float32Array(MAG_CAPACITY), alpha: new Float32Array(MAG_CAPACITY) });
    const a = mk();
    const b = mk();
    whole.write(a);
    sliced.write(b);
    expect(Array.from(b.position.subarray(0, 600))).toEqual(Array.from(a.position.subarray(0, 600)));
    // 倒回：第一次呼叫就重設，之後同樣分幀追上
    expect(sliced.advanceTo(5, 16)).toBe(false);
    expect(sliced.time).toBeLessThan(1);
  });
});

describe('拖曳時間軸後的追趕（M-13：慢機器上模擬永遠追不上播放中的時鐘）', () => {
  // 模擬一台每幀只算得動 2 步的機器：每幀 0.2 秒，播放速度 1× 需要 6 步才跟得上。
  const run = (hold: boolean): { lag: number; clock: number } => {
    const sim = new MagnetoSim(DEFAULT_MAGNETO, 5);
    let clock: ClockCore = { t: 16, rate: 1, playing: true, duration: 70, loop: false };
    for (let frame = 0; frame < 400; frame++) {
      if (!hold || clockMayAdvance(clock.t, sim.time, MAG_DURATION_S)) clock = advanceClock(clock, 0.2);
      sim.advanceTo(clock.t, 2);
    }
    return { lag: clock.t - sim.time, clock: clock.t };
  };

  it('重現：時鐘不等模擬時，落後量只增不減', () => {
    expect(run(false).lag).toBeGreaterThan(16);
  });

  it('修正：落後超過門檻時時鐘等待，模擬追上並維持在「已同步」的 0.6 秒內', () => {
    const r = run(true);
    expect(r.lag).toBeLessThan(0.6);
    expect(r.lag).toBeGreaterThanOrEqual(0);
    expect(r.clock).toBeGreaterThan(16);
  });

  it('正常播放（落後不超過一個步長）與往回拖曳都不擋時鐘', () => {
    expect(clockMayAdvance(10, 10 - 1 / 30, MAG_DURATION_S)).toBe(true);
    expect(clockMayAdvance(5, 40, MAG_DURATION_S)).toBe(true);
    expect(clockMayAdvance(10, 10 - CATCH_UP_HOLD_S - 0.01, MAG_DURATION_S)).toBe(false);
    // 時鐘超過模擬總長時，以模擬總長為目標，不會永遠卡住
    expect(clockMayAdvance(MAG_DURATION_S + 30, MAG_DURATION_S, MAG_DURATION_S)).toBe(true);
    expect(CATCH_UP_HOLD_S).toBeLessThan(0.6);
  });

});
