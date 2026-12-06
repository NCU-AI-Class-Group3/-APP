import { describe, expect, it } from 'vitest';
import type { BodyId } from '../core/types';
import type { Vec3 } from '../core/vector';
import { J2000_JD } from '../core/time';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { createEphemerisProvider } from '../ephemeris';
import { orbitPeriodDays, OrbitSampleCache, sampleOrbitKm } from './sceneModel';

/**
 * 軌道線連續性回歸測試（Phase 1.1）。
 *
 * 缺陷：`sampleOrbitKm` 以「平均週期」取樣含端點的 `[jd−P/2, jd+P/2]`，
 * 端點不會重合（火星約 9×10⁴ km、海王星約 1.7×10⁷ km），折線保持開放，
 * 接縫在放大後是可見缺口。
 *
 * 修正後契約：
 * - 取樣 `[start, start+span)` 的 count 個真實星曆點，再以第一個點閉合；
 * - 首尾**完全重合**，且閉合段與一般取樣段等長（不是跨越缺口的長弦）；
 * - coverage 短於一個週期時只描述弧線，**不得**強制閉合。
 */

const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const;
const COUNT = 192;
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** 與 `sampleOrbitKm` 相同的取樣窗規則（測試用來還原每個頂點的取樣時刻）。 */
function sampleWindow(provider: EphemerisProvider, id: BodyId, jdTdb: number, periodDays: number): { readonly start: number; readonly span: number } {
  let start = jdTdb - periodDays / 2;
  let span = periodDays;
  const cov = provider.coverage?.(id);
  if (cov) {
    span = Math.min(periodDays, cov.toJdTdb - cov.fromJdTdb);
    start = Math.min(Math.max(start, cov.fromJdTdb), cov.toJdTdb - span);
  }
  return { start, span };
}

describe('orbit continuity (Phase 1.1)', () => {
  const provider = createEphemerisProvider();
  const coverage = provider.coverage!('earth')!;
  const epochs = [J2000_JD, J2000_JD + 9850, coverage.fromJdTdb + 100, coverage.toJdTdb - 100];

  it('closes the orbit polyline exactly for all eight planets at multiple epochs', () => {
    for (const id of PLANETS) {
      const period = orbitPeriodDays(provider.getBody(id));
      if (period === null) throw new Error(`missing period for ${id}`);
      for (const jdTdb of epochs) {
        const pts = sampleOrbitKm(provider, id, jdTdb, period, COUNT);
        expect(pts).toHaveLength(COUNT + 1);
        // 接縫零缺口：最後一點就是第一個點。
        expect(distance(pts[0] as Vec3, pts[COUNT] as Vec3)).toBe(0);
        // 不得有零長度或重複的內部頂點。
        for (let i = 0; i < COUNT; i++) expect(distance(pts[i] as Vec3, pts[i + 1] as Vec3)).toBeGreaterThan(0);
      }
    }
  });

  it('the closing segment spans one sampling step, not a long chord across the orbit', () => {
    for (const id of PLANETS) {
      const period = orbitPeriodDays(provider.getBody(id));
      if (period === null) throw new Error(`missing period for ${id}`);
      for (const jdTdb of epochs) {
        const pts = sampleOrbitKm(provider, id, jdTdb, period, COUNT);
        const segments = Array.from({ length: COUNT }, (_, i) => distance(pts[i] as Vec3, pts[i + 1] as Vec3));
        const interior = segments.slice(0, -1); // 第 0…190 段（真實相鄰取樣）
        const closing = segments[segments.length - 1] as number;
        const minInterior = Math.min(...interior);
        const maxInterior = Math.max(...interior);
        // 閉合段必須落在一般段的量級內（等長取樣）；若閉合段特別長，代表畫出了不存在的弦。
        expect(closing).toBeGreaterThan(minInterior * 0.5);
        expect(closing).toBeLessThan(maxInterior * 1.5);
        // 同一條軌道上相鄰取樣段不應有數量級跳動（離心率造成的速率差 < 3 倍）。
        expect(maxInterior / minInterior).toBeLessThan(3);
      }
    }
  });

  it('keeps every sampled vertex on a real ephemeris state (only the closing vertex duplicates vertex 0)', () => {
    for (const id of PLANETS) {
      const period = orbitPeriodDays(provider.getBody(id));
      if (period === null) throw new Error(`missing period for ${id}`);
      const jdTdb = J2000_JD + 9850;
      const { start, span } = sampleWindow(provider, id, jdTdb, period);
      const pts = sampleOrbitKm(provider, id, jdTdb, period, COUNT);
      for (let i = 0; i < COUNT; i++) {
        const expected = provider.getState(id, start + (span * i) / COUNT).positionKm;
        // 零容差：頂點就是 provider 回傳的日心 ICRF 位置，沒有插值或捏造。
        expect(distance(pts[i] as Vec3, expected)).toBe(0);
      }
      // 唯一的重複點是閉合點。
      expect(distance(pts[0] as Vec3, pts[COUNT] as Vec3)).toBe(0);
    }
  });

  it('never force-connects an arc when coverage is shorter than one period', () => {
    // 週期 10⁶ 日 > coverage（1850–2150），取樣窗被截成一段弧：必須保持開放。
    const pts = sampleOrbitKm(provider, 'neptune', coverage.toJdTdb, 1_000_000, 8);
    expect(pts).toHaveLength(8);
    expect(distance(pts[0] as Vec3, pts[7] as Vec3)).toBeGreaterThan(1e6);
    expect(pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))).toBe(true);
  });

  it('OrbitSampleCache keeps the closed loop while time advances inside its refresh window', () => {
    const cache = new OrbitSampleCache(provider);
    const t0 = J2000_JD + 9850;
    for (const id of PLANETS) {
      const period = orbitPeriodDays(provider.getBody(id));
      if (period === null) throw new Error(`missing period for ${id}`);
      const first = cache.get(id, t0, period);
      expect(distance(first[0] as Vec3, first[first.length - 1] as Vec3)).toBe(0);
      // 仍在 P/20 的重算門檻內：回傳同一份已閉合樣本。
      const cached = cache.get(id, t0 + period / 21, period);
      expect(cached).toBe(first);
      // 超過門檻後重算：新樣本仍必須閉合（時間跳躍／播放時的實際路徑）。
      const refreshed = cache.get(id, t0 + period / 10, period);
      expect(refreshed).not.toBe(first);
      expect(distance(refreshed[0] as Vec3, refreshed[refreshed.length - 1] as Vec3)).toBe(0);
    }
  });
});
