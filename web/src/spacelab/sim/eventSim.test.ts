import { describe, expect, it } from 'vitest';
import { dbm, physics } from '../../science';
import { CME_CLOUD_CAPACITY, CmeCloud, DEFAULT_EVENT, EVENT_DURATION_S, EVENT_LAUNCH_S, EVENT_TRANSIT_S, planEvent } from './eventSim';
import { MAG_DURATION_S, MagnetoSim } from './magnetoSim';
import type { ParticleBuffers } from './windSim';

const AU_RSUN = physics.PHYSICS.auM / physics.PHYSICS.rSunM;

describe('日地事件情境的時間規劃', () => {
  it('CME 前緣在傳播段結束時剛好抵達地球；傳播時間與到達速度等於 DBM 結果', () => {
    const plan = planEvent(DEFAULT_EVENT);
    const ref = dbm.dbmArrival({ r0Rsun: 20, v0KmS: 1200, windKmS: 400, gammaPerKm: 0.5e-7 });
    expect(plan.transitHours).toBeCloseTo(ref.transitS / 3600, 6);
    expect(plan.arrivalSpeedKmS).toBeCloseTo(ref.arrivalSpeedKmS, 6);
    expect(plan.frontRsun(EVENT_LAUNCH_S + EVENT_TRANSIT_S)!).toBeCloseTo(AU_RSUN, 3);
    expect(plan.frontRsun(0.5)).toBeNull();
    expect(plan.frontSpeedKmS(2)).toBeNull();
    expect(plan.frontSpeedKmS(EVENT_LAUNCH_S)!).toBeCloseTo(1200, 6);
    // 單調向外；20 R☉ 以內的示意段與 DBM 段在 20 R☉ 相接
    expect(plan.frontRsun(EVENT_LAUNCH_S)!).toBeCloseTo(20, 6);
    let prev = 0;
    for (let t = 1.5; t <= EVENT_DURATION_S; t += 0.5) {
      const r = plan.frontRsun(t)!;
      expect(r).toBeGreaterThan(prev);
      prev = r;
    }
  });
  it('階段連續覆蓋整段情境，且總長不超過磁層模擬的長度', () => {
    const plan = planEvent(DEFAULT_EVENT);
    expect(plan.stages.map((s) => s.id)).toEqual(['flare', 'transit', 'arrival', 'response', 'aurora']);
    for (let i = 1; i < plan.stages.length; i += 1) expect(plan.stages[i]!.startS).toBe(plan.stages[i - 1]!.endS);
    expect(plan.stages.at(-1)!.endS).toBe(EVENT_DURATION_S);
    expect(EVENT_DURATION_S).toBeLessThanOrEqual(MAG_DURATION_S);
    expect(plan.stageAt(0).id).toBe('flare');
    expect(plan.stageAt(EVENT_LAUNCH_S + 1).id).toBe('transit');
    expect(plan.stageAt(999).id).toBe('aurora');
    expect(plan.flare(0)).toBe(0);
    expect(plan.flare(1.2)).toBeCloseTo(1, 9);
    expect(plan.flare(8)).toBeLessThan(0.05);
  });
  it('磁層在 CME 抵達前不變；抵達後才響應，增壓段速度取 DBM 到達速度', () => {
    const plan = planEvent(DEFAULT_EVENT);
    expect(plan.magneto.onsetS).toBe(EVENT_LAUNCH_S + EVENT_TRANSIT_S);
    expect(plan.magneto.storm.speedKmS).toBeCloseTo(plan.arrivalSpeedKmS, 6);
    const sim = new MagnetoSim(plan.magneto, 1, false);
    const r0 = sim.magnetopause.standoffRe;
    sim.advanceTo(plan.magneto.onsetS);
    expect(sim.magnetopause.standoffRe).toBeCloseTo(r0, 9);
    sim.advanceTo(plan.magneto.onsetS + 20);
    expect(sim.magnetopause.standoffRe).toBeLessThan(r0 - 2);
  });
  it('北向 B_z：同樣的 CME 抵達，但概念活動度明顯較低（不必然有磁暴或極光）', () => {
    const south = planEvent(DEFAULT_EVENT);
    const north = planEvent({ ...DEFAULT_EVENT, bzNt: 10 });
    const a = new MagnetoSim(south.magneto, 1, false);
    const b = new MagnetoSim(north.magneto, 1, false);
    a.advanceTo(55);
    b.advanceTo(55);
    expect(b.activity).toBeLessThan(a.activity - 0.3);
    expect(north.stages.at(-1)!.caption).toMatch(/不等於一定有磁暴或極光/);
  });
  it('較慢的 CME 花更久抵達；非法參數拋 RangeError', () => {
    expect(planEvent({ ...DEFAULT_EVENT, v0KmS: 600 }).transitHours).toBeGreaterThan(planEvent(DEFAULT_EVENT).transitHours);
    expect(() => planEvent({ ...DEFAULT_EVENT, halfWidthDeg: Number.NaN })).toThrow(RangeError);
    expect(() => planEvent({ ...DEFAULT_EVENT, v0KmS: 1e9 })).toThrow(RangeError);
  });
});

describe('CME 粒子雲（概念示意）', () => {
  const buffers = (): ParticleBuffers => ({ position: new Float32Array(CME_CLOUD_CAPACITY * 3), tail: new Float32Array(CME_CLOUD_CAPACITY * 3), color: new Float32Array(CME_CLOUD_CAPACITY * 3), size: new Float32Array(CME_CLOUD_CAPACITY), alpha: new Float32Array(CME_CLOUD_CAPACITY) });
  it('粒子都在圓錐內、不超過前緣；尚未噴發時只有閃焰亮點可見', () => {
    const cloud = new CmeCloud(40, 5);
    const o = buffers();
    const n = cloud.write(100, 0, 3, o);
    expect(o.position.every(Number.isFinite)).toBe(true);
    let far = 0;
    for (let i = 260; i < n; i += 1) {
      const x = o.position[i * 3]!;
      const r = Math.hypot(x, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
      expect(r).toBeLessThan(100 * 1.025);
      expect(Math.acos(x / r)).toBeLessThan((40.01 * Math.PI) / 180);
      if (r > 85) far += 1;
    }
    expect(far).toBeGreaterThan((n - 260) * 0.4);
    cloud.write(null, 0.8, 1, o);
    expect(o.alpha[0]).toBeCloseTo(0.8, 6);
    expect(o.alpha[1000]).toBe(0);
    expect(Math.hypot(o.position[0]!, o.position[1]!, o.position[2]!)).toBeLessThan(1.2);
  });
});
