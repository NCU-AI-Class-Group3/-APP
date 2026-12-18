import { describe, expect, it } from 'vitest';
import { ionosphere } from '../../science';
import { FOUNTAIN_CAPACITY, FountainFlow, IONO_CAPACITY, IONO_HEIGHT_EXAGGERATION, IonoCloud, RE_KM, criticalFrequencyHz, daylightOf, densityAt, radioRays } from './ionoSim';
import type { ParticleBuffers } from './windSim';

const N = IONO_CAPACITY + FOUNTAIN_CAPACITY;
const buffers = (): ParticleBuffers => ({ position: new Float32Array(N * 3), tail: new Float32Array(N * 3), color: new Float32Array(N * 3), size: new Float32Array(N), alpha: new Float32Array(N) });

describe('電離層點雲（Chapman 多層模型取樣）', () => {
  it('日照比例：日側 1、夜側 0；密度與既有模型一致', () => {
    expect(daylightOf(1)).toBe(1);
    expect(daylightOf(-1)).toBe(0);
    expect(densityAt(110, 1, 45, 0)).toBeCloseTo(ionosphere.electronDensityM3(110, 0, 1), 0);
    expect(densityAt(300, 1, 0, 0.8)).toBeCloseTo(ionosphere.electronDensityM3(300, 0, 1) * ionosphere.fountainRelativeDensity(0, 0.8), 0);
  });
  it('日側的點遠多於夜側；夜側幾乎沒有 E 區（<150 km）的點', () => {
    const cloud = new IonoCloud(0, 3);
    const { day, night } = cloud.split();
    expect(cloud.count).toBeGreaterThan(2000);
    expect(day).toBeGreaterThan(night * 1.5);
    const o = buffers();
    cloud.write(0, o);
    let nightLow = 0;
    let dayLow = 0;
    const rLow = 1 + (150 / RE_KM) * IONO_HEIGHT_EXAGGERATION;
    for (let i = 0; i < cloud.count; i += 1) {
      const x = o.position[i * 3]!;
      const r = Math.hypot(x, o.position[i * 3 + 1]!, o.position[i * 3 + 2]!);
      expect(r).toBeGreaterThan(1);
      if (r < rLow) { if (x < -0.3) nightLow += 1; else if (x > 0.3) dayLow += 1; }
    }
    expect(dayLow).toBeGreaterThan(nightLow * 3);
  });
  it('赤道噴泉增強時，磁緯 ±15° 附近的 F 區點數相對磁赤道增加；同種子可重現', () => {
    const ratio = (k: number): number => {
      const c = new IonoCloud(k, 3);
      const o = buffers();
      c.write(0, o);
      let crest = 0;
      let eq = 0;
      const rF = 1 + (200 / RE_KM) * IONO_HEIGHT_EXAGGERATION;
      for (let i = 0; i < c.count; i += 1) {
        const x = o.position[i * 3]!;
        const z = o.position[i * 3 + 2]!;
        const r = Math.hypot(x, o.position[i * 3 + 1]!, z);
        if (x < 0.2 || r < rF) continue;
        const lat = Math.abs((Math.asin(z / r) * 180) / Math.PI);
        if (lat < 5) eq += 1;
        else if (lat > 10 && lat < 20) crest += 1;
      }
      return crest / Math.max(1, eq);
    };
    expect(ratio(1)).toBeGreaterThan(ratio(0) * 1.3);
    const a = buffers();
    const b = buffers();
    new IonoCloud(0.5, 9).write(1, a);
    new IonoCloud(0.5, 9).write(1, b);
    expect(Array.from(a.position.subarray(0, 300))).toEqual(Array.from(b.position.subarray(0, 300)));
    expect(() => new IonoCloud(2, 1)).toThrow(RangeError);
  });
});

describe('赤道噴泉示蹤（概念）', () => {
  it('先在磁赤道上升，再滑向 ±15°；強度 0 沒有示蹤點', () => {
    expect(FountainFlow.path(0, 1).latDeg).toBe(0);
    expect(FountainFlow.path(0.4, 1).heightKm).toBeGreaterThan(FountainFlow.path(0, 1).heightKm + 300);
    expect(FountainFlow.path(0.999, 1).latDeg).toBeCloseTo(15, 0);
    expect(FountainFlow.path(0.999, 1).heightKm).toBeLessThan(FountainFlow.path(0.4, 1).heightKm);
    expect(FountainFlow.path(0.4, 1).heightKm).toBeGreaterThan(FountainFlow.path(0.4, 0.3).heightKm);
    const f = new FountainFlow(2);
    const o = buffers();
    expect(f.write(1, 0, o)).toBe(0);
    const n = f.write(1, 1, o);
    expect(n).toBe(FOUNTAIN_CAPACITY);
    for (let i = 0; i < n; i += 1) expect(o.position[i * 3]!).toBeGreaterThan(0); // 只在日側
  });
});

describe('電波射線（正割定律＋既有反射高度）', () => {
  it('日側臨界頻率高於夜側；低頻兩側都反射，高頻都穿透，中間頻率只有日側反射較多', () => {
    const lo = radioRays(2).summary;
    expect(lo.foF2DayMHz).toBeGreaterThan(lo.foF2NightMHz * 1.3);
    expect(lo.foF2DayMHz * 1e6).toBeCloseTo(criticalFrequencyHz(Math.cos((20 * Math.PI) / 180)), 3);
    expect(lo.dayReflected).toBe(lo.perSide);
    expect(lo.nightReflected).toBe(lo.perSide);
    const hi = radioRays(55).summary;
    expect(hi.dayReflected).toBe(0);
    expect(hi.nightReflected).toBe(0);
    const mid = radioRays(Math.round((lo.foF2DayMHz + lo.foF2NightMHz) / 2)).summary;
    expect(mid.dayReflected).toBeGreaterThan(mid.nightReflected);
  });
  it('同一頻率：低仰角（斜入射）比垂直入射更容易反射（MUF = f_c·sec i）', () => {
    const s = radioRays(1).summary;
    const f = s.foF2DayMHz * 1.5; // 超過臨界頻率：近垂直穿透，低仰角仍反射
    const r = radioRays(f).summary;
    expect(r.dayReflected).toBeGreaterThan(0);
    expect(r.dayReflected).toBeLessThan(r.perSide);
  });
  it('幾何有限、都在地表之上；非法頻率拋錯', () => {
    const r = radioRays(7);
    expect(r.positions.every(Number.isFinite)).toBe(true);
    expect(r.rgba.length).toBe((r.positions.length / 3) * 4);
    for (let i = 0; i < r.positions.length; i += 3) expect(Math.hypot(r.positions[i]!, r.positions[i + 1]!, r.positions[i + 2]!)).toBeGreaterThan(0.999);
    expect(() => radioRays(0)).toThrow(RangeError);
  });
});
