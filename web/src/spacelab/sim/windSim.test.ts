import { describe, expect, it } from 'vitest';
import { parker, physics } from '../../science';
import { advanceClock, clampTime, seededRandom, useLabClock } from './labClock';
import { PULSE_R0_RSUN, WIND_CAPACITY, WIND_R_HELIO_RSUN, WindSim, buildWindProfile, pulseArrival, pulseFront, sweptRadius, type ParticleBuffers } from './windSim';

const buffers = (): ParticleBuffers => ({ position: new Float32Array(WIND_CAPACITY * 3), tail: new Float32Array(WIND_CAPACITY * 3), color: new Float32Array(WIND_CAPACITY * 3), size: new Float32Array(WIND_CAPACITY), alpha: new Float32Array(WIND_CAPACITY) });

describe('LabClock（統一動畫時鐘）', () => {
  const base = { t: 0, playing: true, rate: 1, duration: null, loop: true } as const;
  it('暫停時不漂移；播放時依倍率前進', () => {
    const paused = { ...base, playing: false, t: 3 };
    expect(advanceClock(paused, 10)).toBe(paused);
    expect(advanceClock({ ...base, rate: 0.25 }, 2).t).toBeCloseTo(0.5, 12);
    expect(advanceClock(base, Number.NaN)).toBe(base);
    expect(advanceClock(base, -1)).toBe(base);
  });
  it('有限長度情境：到終點停止（不循環）或回到開頭（循環）', () => {
    const end = advanceClock({ ...base, duration: 10, loop: false, t: 9.5 }, 2);
    expect(end.t).toBe(10);
    expect(end.playing).toBe(false);
    expect(advanceClock({ ...base, duration: 10, loop: true, t: 9.5 }, 2).t).toBeCloseTo(1.5, 12);
    expect(clampTime(99, 10)).toBe(10);
    expect(clampTime(-5, null)).toBe(0);
    expect(clampTime(Number.NaN, 10)).toBe(0);
  });
  it('store：暫停後 tick 不改變時間；seek／replay／換種子', () => {
    const c = useLabClock.getState();
    c.configure({ duration: 20, loop: false });
    useLabClock.getState().tick(1.5);
    expect(useLabClock.getState().t).toBeCloseTo(1.5, 12);
    useLabClock.getState().pause();
    for (let i = 0; i < 100; i += 1) useLabClock.getState().tick(0.016);
    expect(useLabClock.getState().t).toBeCloseTo(1.5, 12);
    useLabClock.getState().seek(12);
    expect(useLabClock.getState().t).toBe(12);
    expect(useLabClock.getState().playing).toBe(false);
    const epoch = useLabClock.getState().epoch;
    useLabClock.getState().replay();
    expect(useLabClock.getState().t).toBe(0);
    expect(useLabClock.getState().playing).toBe(true);
    expect(useLabClock.getState().epoch).toBe(epoch + 1);
    useLabClock.getState().setRate(3);
    expect(useLabClock.getState().rate).toBe(1);
    useLabClock.getState().setRate(0.25);
    expect(useLabClock.getState().rate).toBe(0.25);
    useLabClock.getState().configure({ duration: null, loop: true });
  });
  it('固定種子的亂數可重現', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(seededRandom(43)()).not.toBe(xs[0]);
  });
});

describe('太陽風示蹤粒子（Parker v(r)）', () => {
  it('速度表與科學模型一致；行進時間與距離互為反函數', () => {
    const p = buildWindProfile(1e6);
    const wind = parker.createParkerWind(1e6);
    expect(p.startRadiusRsun).toBeGreaterThan(1.5);
    expect(p.startRadiusRsun).toBeLessThan(3);
    expect(p.speedKmS(p.startRadiusRsun) / p.soundSpeedKmS).toBeCloseTo(0.08, 1);
    for (const r of [3, 5, 20, 100, 215]) {
      expect(p.speedKmS(r)).toBeCloseTo(wind.at(r * physics.PHYSICS.rSunM).speedMS / 1e3, 0);
      expect(p.radiusAt(p.travelTimeS(r))).toBeCloseTo(r, 2);
    }
    expect(p.criticalRadiusRsun).toBeCloseTo(wind.criticalRadiusM / physics.PHYSICS.rSunM, 9);
    // 在臨界半徑處速度等於音速
    expect(p.speedKmS(p.criticalRadiusRsun) / p.soundSpeedKmS).toBeCloseTo(1, 2);
  });
  it('較熱的日冕：臨界點較近、風較快、抵達 1 AU 較早', () => {
    const cool = buildWindProfile(0.8e6);
    const hot = buildWindProfile(2e6);
    expect(hot.criticalRadiusRsun).toBeLessThan(cool.criticalRadiusRsun);
    expect(hot.speedAt1AuKmS).toBeGreaterThan(cool.speedAt1AuKmS);
    expect(hot.travelTimeS(215)).toBeLessThan(cool.travelTimeS(215));
  });
  it('同一 (種子, 參數, 時間) 完全可重現；不同時間粒子向外移動', () => {
    const a = new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'near' }, 7);
    const b = new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'near' }, 7);
    const A = buffers();
    const B = buffers();
    const n = a.evaluate(5000, A, 600);
    expect(b.evaluate(5000, B, 600)).toBe(n);
    expect(Array.from(A.position.subarray(0, n * 3))).toEqual(Array.from(B.position.subarray(0, n * 3)));
    expect(A.position.subarray(0, n * 3).every(Number.isFinite)).toBe(true);
    // 純徑向運動：短時間後方向不變、距離增加（排除剛好循環重生的粒子）
    b.evaluate(5600, B, 600);
    let outward = 0;
    let checked = 0;
    for (let i = 0; i < a.ambientCount; i += 97) {
      const r0 = Math.hypot(A.position[i * 3]!, A.position[i * 3 + 1]!, A.position[i * 3 + 2]!);
      const r1 = Math.hypot(B.position[i * 3]!, B.position[i * 3 + 1]!, B.position[i * 3 + 2]!);
      if (r1 < r0) continue;
      checked += 1;
      const cos = (A.position[i * 3]! * B.position[i * 3]! + A.position[i * 3 + 1]! * B.position[i * 3 + 1]! + A.position[i * 3 + 2]! * B.position[i * 3 + 2]!) / (r0 * r1);
      if (cos > 1 - 1e-6) outward += 1;
    }
    expect(checked).toBeGreaterThan(20);
    expect(outward).toBe(checked);
    expect(new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'near' }, 8).evaluate(5000, B, 600)).toBe(n);
    expect(Array.from(B.position.subarray(0, 30))).not.toEqual(Array.from(A.position.subarray(0, 30)));
  });
  it('拖尾長度隨速度增加（越遠越快 → 越長），顏色由次音速到超音速改變', () => {
    const s = new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'near' }, 3);
    const o = buffers();
    const n = s.evaluate(0, o, 900);
    let inner = { len: 0, blue: 0, k: 0 };
    let outer = { len: 0, blue: 0, k: 0 };
    for (let i = 0; i < s.ambientCount; i += 1) {
      const r = Math.hypot(o.position[i * 3]!, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
      const len = Math.hypot(o.position[i * 3]! - o.tail[i * 3]!, o.position[i * 3 + 1]! - o.tail[i * 3 + 1]!, o.position[i * 3 + 2]! - o.tail[i * 3 + 2]!);
      const bucket = r < 3 ? inner : r > 15 ? outer : null;
      if (!bucket) continue;
      bucket.len += len;
      bucket.blue += o.color[i * 3 + 2]!;
      bucket.k += 1;
    }
    expect(n).toBeGreaterThan(s.ambientCount);
    expect(inner.k).toBeGreaterThan(10);
    expect(outer.k).toBeGreaterThan(10);
    expect(outer.len / outer.k).toBeGreaterThan(3 * (inner.len / inner.k));
    expect(outer.blue / outer.k).toBeGreaterThan(inner.blue / inner.k + 0.4);
  });
  it('數密度自然滿足質量守恆：殼層內粒子數 ∝ Δr / v', () => {
    const s = new WindSim({ temperatureMK: 1, densityCm3: 25, view: 'near' }, 11);
    const o = buffers();
    s.evaluate(1234, o, 0);
    const count = (a: number, b: number): number => {
      let c = 0;
      for (let i = 0; i < s.ambientCount; i += 1) {
        const r = Math.hypot(o.position[i * 3]!, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
        if (r >= a && r < b) c += 1;
      }
      return c;
    };
    const p = s.profile;
    const expected = (p.travelTimeS(5) - p.travelTimeS(4)) / (p.travelTimeS(20) - p.travelTimeS(16));
    const got = count(4, 5) / count(16, 20);
    expect(got / expected).toBeGreaterThan(0.85);
    expect(got / expected).toBeLessThan(1.15);
  });
  it('粒子數依通量 n·v 等比例；超過容量時標示飽和', () => {
    const a = new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'near' }, 1);
    const b = new WindSim({ temperatureMK: 1, densityCm3: 10, view: 'near' }, 1);
    expect(b.ambientCount / a.ambientCount).toBeCloseTo(2, 1);
    expect(a.saturated).toBe(false);
    expect(new WindSim({ temperatureMK: 3, densityCm3: 60, view: 'near' }, 1).saturated).toBe(true);
  });
  it('足點釋放的電漿團都落在同一條 Parker 螺旋線上；線在 1 AU 的螺旋角與解析式相符', () => {
    const s = new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'helio' }, 5);
    const o = buffers();
    const t = 3.3e5;
    const n = s.evaluate(t, o, 0);
    const foot = s.footLongitude(t);
    const omega = (2 * Math.PI) / (27.2753 * 86400);
    for (let k = s.ambientCount; k < n; k += 13) {
      const x = o.position[k * 3]!;
      const y = o.position[k * 3 + 1]!;
      const r = Math.hypot(x, y);
      if (r < s.profile.startRadiusRsun * 1.05 || r > WIND_R_HELIO_RSUN * 0.98) continue;
      const want = foot - omega * s.profile.travelTimeS(r);
      const d = Math.atan2(Math.sin(Math.atan2(y, x) - want), Math.cos(Math.atan2(y, x) - want));
      expect(Math.abs(d)).toBeLessThan(2e-3);
    }
    const seg = s.spiralSegments(t, 1, 300);
    expect(seg.positions.every(Number.isFinite)).toBe(true);
    // 在 r≈215 R☉ 處量線段與徑向的夾角
    let best = -1;
    for (let i = 0; i < seg.positions.length / 6; i += 1) if (Math.hypot(seg.positions[i * 6]!, seg.positions[i * 6 + 1]!) < 215) best = i;
    const ax = seg.positions[best * 6]!;
    const ay = seg.positions[best * 6 + 1]!;
    const bx = seg.positions[best * 6 + 3]!;
    const by = seg.positions[best * 6 + 4]!;
    const rr = Math.hypot(ax, ay);
    const cos = ((bx - ax) * ax + (by - ay) * ay) / (rr * Math.hypot(bx - ax, by - ay));
    const analytic = parker.parkerSpiralAngleRad(215 * physics.PHYSICS.rSunM, s.profile.speedKmS(215) * 1e3, omega);
    expect(Math.acos(cos)).toBeCloseTo(analytic, 1);
  });
  it('被追蹤的電漿團跨越音速臨界點：馬赫數由 < 1 單調增加到 > 1', () => {
    const s = new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'near' }, 5);
    const first = s.tracked(1);
    expect(first.mach).toBeLessThan(1);
    let prev = first;
    let crossed = false;
    for (let t = 600; t < s.lifetimeS * 0.98; t += 600) {
      const p = s.tracked(t);
      expect(p.radiusRsun).toBeGreaterThanOrEqual(prev.radiusRsun);
      expect(p.mach).toBeGreaterThanOrEqual(prev.mach - 1e-9);
      if (prev.mach < 1 && p.mach >= 1) {
        crossed = true;
        expect(p.radiusRsun / s.profile.criticalRadiusRsun).toBeGreaterThan(0.9);
        expect(p.radiusRsun / s.profile.criticalRadiusRsun).toBeLessThan(1.15);
      }
      prev = p;
    }
    expect(crossed).toBe(true);
  });
  it('非法參數拋 RangeError', () => {
    expect(() => new WindSim({ temperatureMK: Number.NaN, densityCm3: 5, view: 'near' }, 1)).toThrow(RangeError);
    expect(() => new WindSim({ temperatureMK: 1, densityCm3: -1, view: 'near' }, 1)).toThrow(RangeError);
  });
});

describe('CME 前緣掃過背景風（教學情境）', () => {
  const pulse = { launchS: 1000, v0KmS: 1200, halfWidthDeg: 40 };
  it('噴發前沒有前緣；20 R☉ 內等速（非 DBM）；之後依 DBM 減速趨近背景風速，距離單調增加且在 20 R☉ 連續', () => {
    expect(pulseFront(pulse, 430, 999)).toBeNull();
    const rsunKm = physics.PHYSICS.rSunM / 1e3;
    const tIn = ((PULSE_R0_RSUN - 1) * rsunKm) / 1200;
    const a = pulseFront(pulse, 430, 1000 + tIn * 0.5)!;
    expect(a.dbm).toBe(false);
    expect(a.speedKmS).toBe(1200);
    expect(a.radiusRsun).toBeCloseTo(1 + 9.5, 6);
    const just = pulseFront(pulse, 430, 1000 + tIn + 1)!;
    expect(just.dbm).toBe(true);
    expect(just.radiusRsun).toBeCloseTo(PULSE_R0_RSUN, 1);
    let prev = just;
    for (let h = 2; h <= 60; h += 2) {
      const f = pulseFront(pulse, 430, 1000 + tIn + h * 3600)!;
      expect(f.radiusRsun).toBeGreaterThan(prev.radiusRsun);
      expect(f.speedKmS).toBeLessThan(prev.speedKmS);
      expect(f.speedKmS).toBeGreaterThan(430);
      prev = f;
    }
    // 抵達 1 AU 的時間與前緣函式一致
    const arr = pulseArrival(pulse, 430);
    const au = physics.PHYSICS.auM / physics.PHYSICS.rSunM;
    expect(pulseFront(pulse, 430, 1000 + arr.transitS)!.radiusRsun).toBeCloseTo(au, 0);
    expect(arr.arrivalSpeedKmS).toBeGreaterThan(430);
    expect(arr.arrivalSpeedKmS).toBeLessThan(1200);
    expect(() => pulseFront({ ...pulse, v0KmS: 9999 }, 430, 2000)).toThrow();
  });
  it('sweptRadius：連續、單調（粒子不互相穿越）、前緣外與遠後方不受影響、鞘層變薄', () => {
    const front = 100;
    expect(sweptRadius(101, front)).toEqual([101, 0]);
    expect(sweptRadius(40, front)).toEqual([40, 0]);
    let prev = -Infinity;
    for (let r = 45; r <= 105; r += 0.05) {
      const [r2] = sweptRadius(r, front);
      expect(r2).toBeGreaterThanOrEqual(prev - 1e-9);
      expect(r2 - prev < 1 || prev === -Infinity).toBe(true); // 沒有跳躍
      prev = r2;
    }
    const [inner, k1] = sweptRadius(front - 23.9, front);
    expect(k1).toBe(1);
    expect(front - inner).toBeLessThan(23.9 * 0.31);
    expect(sweptRadius(front - 30, front)[1]).toBe(2);
  });
  it('粒子：只有錐內、前緣後方的粒子被掃起並變色；錐外與未噴發時完全相同；同一時間結果可重現', () => {
    const sim = new WindSim({ temperatureMK: 1, densityCm3: 5, view: 'helio' }, 7);
    const a = buffers();
    const b = buffers();
    const tS = 3e5;
    const p = { launchS: tS - 30 * 3600, v0KmS: 1200, halfWidthDeg: 40 };
    const n = sim.evaluate(tS, a, 3600);
    expect(sim.evaluate(tS, b, 3600, p)).toBe(n);
    const front = pulseFront(p, sim.profile.speedAt1AuKmS, tS)!.radiusRsun;
    let moved = 0;
    let sheath = 0;
    for (let i = 0; i < sim.ambientCount; i += 1) {
      const ra = Math.hypot(a.position[i * 3]!, a.position[i * 3 + 1]!, a.position[i * 3 + 2]!);
      const rb = Math.hypot(b.position[i * 3]!, b.position[i * 3 + 1]!, b.position[i * 3 + 2]!);
      const cos = a.position[i * 3]! / ra;
      if (Math.abs(rb - ra) > 1e-6) {
        moved += 1;
        expect(rb).toBeGreaterThan(ra); // 被往前推
        expect(rb).toBeLessThanOrEqual(front + 1e-6);
        expect(cos).toBeGreaterThan(Math.cos((50 * Math.PI) / 180));
        if (b.color[i * 3]! > 1.6) sheath += 1;
      } else if (cos < Math.cos((51 * Math.PI) / 180)) expect(b.color[i * 3]).toBe(a.color[i * 3]);
    }
    expect(moved).toBeGreaterThan(20);
    expect(sheath).toBeGreaterThan(5);
    const c = buffers();
    sim.evaluate(tS, c, 3600, p);
    expect(Array.from(c.position.subarray(0, 300))).toEqual(Array.from(b.position.subarray(0, 300)));
    // 噴發前的時間：與沒有 CME 相同
    sim.evaluate(p.launchS - 10, a, 3600);
    sim.evaluate(p.launchS - 10, c, 3600, p);
    expect(Array.from(c.position.subarray(0, 300))).toEqual(Array.from(a.position.subarray(0, 300)));
  });
});
