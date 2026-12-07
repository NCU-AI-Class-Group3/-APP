import { describe, expect, it } from 'vitest';
import type { BodyId } from '../core/types';
import type { Vec3 } from '../core/vector';
import { J2000_JD } from '../core/time';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { createEphemerisProvider } from '../ephemeris';
import { orbitPeriodFor } from './bodyExtras';
import { KeplerReferenceProvider } from './ephemerisReference/keplerProvider';
import { planetPeriodDays } from './ephemerisReference/kepler';
import { OrbitSampleCache, ORBIT_CLOSURE_MAX_RESIDUAL_STEPS, sampleOrbitKm } from './sceneModel';

/**
 * 軌道線連續性與護欄回歸測試（Phase 1.1）。
 *
 * 定位：軌道線是**近似視覺導引線**，不是嚴格時間序列的星曆軌跡。閉合只是把
 * 以平均週期取樣的折線收尾，不代表真實軌道必然閉合，也不保證閉合段等長。
 *
 * 缺陷：舊版以「平均週期」取樣含端點的 `[jd−P/2, jd+P/2]` 後直接畫成開放折線，
 * 端點不會重合（火星約 9×10⁴ km、海王星約 1.7×10⁷ km），放大後是可見缺口。
 *
 * 修正後契約：
 * - 取樣 `[start, start+span)` 的 count 個真實星曆點，再補一個收尾點（共 count+1）；
 * - 只有名義週期後的殘差不超過一個取樣步的護欄倍數時才閉合（重複第 0 點）；
 * - 殘差過大或 coverage 短於一個週期時保持開放，最後一點是有效區間的真實端點；
 * - 每個頂點都是 provider 在某個時刻的精確輸出，沒有插值或捏造。
 */

const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const;
const COUNT = 192;
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** 正式 SceneLogic 的週期選擇路徑：Provider 的 `orbitalPeriodDays` 優先，其次 JPL Table 1 fallback。 */
function scenePeriodDays(provider: EphemerisProvider, id: BodyId): number {
  const period = orbitPeriodFor(provider.getBody(id));
  if (!period) throw new Error(`missing period for ${id}`);
  return period.days;
}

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

/** 測試用 provider：位置是 (cos, sin, 0)·R、真實週期 truePeriodDays；只實作取樣需要的成員。 */
function circleProvider(truePeriodDays: number): EphemerisProvider {
  const base = createEphemerisProvider();
  const radiusKm = 1e8;
  return {
    id: 'test-circle',
    provenance: 'mock',
    listBodies: () => base.listBodies(),
    getBody: (id) => base.getBody(id),
    getState: (bodyId, jdTdb) => {
      const thetaRad = (2 * Math.PI * (jdTdb - J2000_JD)) / truePeriodDays;
      return {
        bodyId,
        frame: 'ICRF',
        centerId: 'sun',
        epochJdTdb: jdTdb,
        positionKm: { x: radiusKm * Math.cos(thetaRad), y: radiusKm * Math.sin(thetaRad), z: 0 },
        provenance: 'mock',
      };
    },
  };
}

/** 測試用 provider：沿 +x 等速漂移、沒有週期性（用來確認非週期軌跡不會被強制閉合）。 */
function linearProvider(kmPerDay: number): EphemerisProvider {
  const base = createEphemerisProvider();
  return {
    id: 'test-linear',
    provenance: 'mock',
    listBodies: () => base.listBodies(),
    getBody: (id) => base.getBody(id),
    getState: (bodyId, jdTdb) => ({
      bodyId,
      frame: 'ICRF',
      centerId: 'sun',
      epochJdTdb: jdTdb,
      positionKm: { x: kmPerDay * (jdTdb - J2000_JD), y: 0, z: 0 },
      provenance: 'mock',
    }),
  };
}

describe('orbit continuity (Phase 1.1)', () => {
  const provider = createEphemerisProvider();
  const coverage = provider.coverage!('earth')!;
  const epochs = [J2000_JD, J2000_JD + 9850, coverage.fromJdTdb + 100, coverage.toJdTdb - 100];

  it('closes the approximate guide exactly for all eight planets at multiple epochs', () => {
    for (const id of PLANETS) {
      const period = scenePeriodDays(provider, id);
      for (const jdTdb of epochs) {
        const pts = sampleOrbitKm(provider, id, jdTdb, period, COUNT);
        expect(pts).toHaveLength(COUNT + 1);
        // 視覺收尾：最後一點就是第一個點（不代表真實軌道嚴格週期）。
        expect(distance(pts[0] as Vec3, pts[COUNT] as Vec3)).toBe(0);
        // 不得有零長度或重複的內部頂點。
        for (let i = 0; i < COUNT; i++) expect(distance(pts[i] as Vec3, pts[i + 1] as Vec3)).toBeGreaterThan(0);
      }
    }
  });

  it('uses the production period-selection path: provider metadata first, JPL Table 1 fallback second', () => {
    // 正式 Astronomy Engine provider 的天體目錄提供 orbitalPeriodDays → 走 provider，而不是 fallback。
    for (const id of PLANETS) {
      const body = provider.getBody(id);
      const chosen = orbitPeriodFor(body);
      expect(chosen?.source).toBe('provider');
      expect(chosen?.days).toBe(body.orbitalPeriodDays);
      // 與 JPL Table 1 fallback 值確實不同，證明正式路徑不是走 fallback。
      expect(chosen?.days).not.toBe(planetPeriodDays(id));
    }

    // 明確提供 orbitalPeriodDays 時，provider 值優先於 fallback。
    expect(orbitPeriodFor({ ...provider.getBody('earth'), orbitalPeriodDays: 100 })).toEqual({ days: 100, source: 'provider' });

    // 沒有 orbitalPeriodDays 的 provider（Kepler 參考實作）→ fallback，且仍是 JPL Table 1 週期。
    const fallbackProvider = new KeplerReferenceProvider();
    for (const id of PLANETS) {
      expect(orbitPeriodFor(fallbackProvider.getBody(id))).toEqual({ days: planetPeriodDays(id), source: 'fallback' });
    }
    expect(orbitPeriodFor(fallbackProvider.getBody('sun'))).toBeNull();

    // fallback 週期也走同一條取樣／閉合路徑；參考實作在一個名義週期後仍可收尾。
    const jdTdb = J2000_JD + 3000;
    for (const id of PLANETS) {
      const period = scenePeriodDays(fallbackProvider, id);
      const pts = sampleOrbitKm(fallbackProvider, id, jdTdb, period, COUNT);
      expect(pts).toHaveLength(COUNT + 1);
      expect(distance(pts[0] as Vec3, pts[COUNT] as Vec3)).toBe(0);
    }
  });

  it('closing segment spans about one sampling step, not a long chord across the orbit', () => {
    for (const id of PLANETS) {
      const period = scenePeriodDays(provider, id);
      for (const jdTdb of epochs) {
        const pts = sampleOrbitKm(provider, id, jdTdb, period, COUNT);
        const segments = Array.from({ length: COUNT }, (_, i) => distance(pts[i] as Vec3, pts[i + 1] as Vec3));
        const interior = segments.slice(0, -1); // 第 0…190 段（真實相鄰取樣）
        const closing = segments[segments.length - 1] as number;
        const minInterior = Math.min(...interior);
        const maxInterior = Math.max(...interior);
        // 閉合段的相位跨距約一個取樣步；若特別長，代表畫出了橫跨軌道的長弦。
        expect(closing).toBeGreaterThan(minInterior * 0.5);
        expect(closing).toBeLessThan(maxInterior * 1.5);
        // 同一條軌道上相鄰取樣段不應有數量級跳動（離心率造成的速率差 < 3 倍）。
        expect(maxInterior / minInterior).toBeLessThan(3);
      }
    }
  });

  it('keeps every sampled vertex on a real ephemeris state (only the closing vertex duplicates vertex 0)', () => {
    for (const id of PLANETS) {
      const period = scenePeriodDays(provider, id);
      const jdTdb = J2000_JD + 9850;
      const { start, span } = sampleWindow(provider, id, jdTdb, period);
      const pts = sampleOrbitKm(provider, id, jdTdb, period, COUNT);
      for (let i = 0; i < COUNT; i++) {
        const expected = provider.getState(id, start + (span * i) / COUNT).positionKm;
        // 零容差：頂點就是 provider 回傳的日心 ICRF 位置，沒有插值或捏造。
        expect(distance(pts[i] as Vec3, expected)).toBe(0);
      }
      // 閉合時唯一的重複點是收尾點（護欄判定必須閉合，否則本測試不成立）。
      expect(distance(pts[0] as Vec3, pts[COUNT] as Vec3)).toBe(0);
    }
  });

  it('keeps an open arc and includes the last coverage endpoint (no omission, no out-of-range sampling)', () => {
    const cov = provider.coverage!('neptune')!;
    for (const jdTdb of [cov.fromJdTdb, cov.toJdTdb, cov.toJdTdb - 1]) {
      // 週期 10⁶ 日 > coverage（1850–2150）：取樣窗被截成一段弧，必須保持開放。
      const pts = sampleOrbitKm(provider, 'neptune', jdTdb, 1_000_000, 8);
      expect(pts).toHaveLength(9);
      // 弧線涵蓋整個有效區間，最後一點就是 coverage 終點（含端點）。
      expect(distance(pts[0] as Vec3, provider.getState('neptune', cov.fromJdTdb).positionKm)).toBe(0);
      expect(distance(pts[8] as Vec3, provider.getState('neptune', cov.toJdTdb).positionKm)).toBe(0);
      expect(distance(pts[0] as Vec3, pts[8] as Vec3)).toBeGreaterThan(1e6);
      expect(pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))).toBe(true);
    }
  });

  it('does not force a closure on a non-periodic trajectory', () => {
    const periodDays = 100;
    const kmPerDay = 1_000;
    const pts = sampleOrbitKm(linearProvider(kmPerDay), 'earth', J2000_JD, periodDays, 32);
    expect(pts).toHaveLength(33);
    const start = J2000_JD - periodDays / 2;
    // 頭尾是兩個不同的真實端點，沒有被複製成同一點。
    expect((pts[0] as Vec3).x).toBeCloseTo(kmPerDay * (start - J2000_JD), 6);
    expect((pts[32] as Vec3).x).toBeCloseTo(kmPerDay * (start + periodDays - J2000_JD), 6);
    expect(distance(pts[0] as Vec3, pts[32] as Vec3)).toBeGreaterThan(kmPerDay * periodDays * 0.9);
  });

  it('closes only while the seam residual stays within the guardrail', () => {
    const periodDays = 100;
    const count = 32;

    // 真實週期略長於名義週期：殘差小於一個取樣步 → 仍閉合（近似導引線的視覺收尾）。
    const nearly = sampleOrbitKm(circleProvider(periodDays * 1.015), 'earth', J2000_JD, periodDays, count);
    expect(nearly).toHaveLength(count + 1);
    expect(distance(nearly[0] as Vec3, nearly[count] as Vec3)).toBe(0);

    // 真實週期明顯不同：殘差超過護欄 → 保留開放，最後一點是名義週期後的真實端點。
    const far = sampleOrbitKm(circleProvider(periodDays * 1.125), 'earth', J2000_JD, periodDays, count);
    expect(far).toHaveLength(count + 1);
    const gap = distance(far[0] as Vec3, far[count] as Vec3);
    const step = distance(far[0] as Vec3, far[1] as Vec3);
    expect(gap).toBeGreaterThan(step * ORBIT_CLOSURE_MAX_RESIDUAL_STEPS);
    expect(gap).toBeGreaterThan(0);
    // 開放弧線的末端仍是真實取樣點（與倒數第二點相隔約一個取樣步）。
    expect(distance(far[count - 1] as Vec3, far[count] as Vec3)).toBeGreaterThan(step * 0.5);
  });

  it('OrbitSampleCache keeps the closed loop while time advances inside its refresh window', () => {
    const cache = new OrbitSampleCache(provider);
    const t0 = J2000_JD + 9850;
    for (const id of PLANETS) {
      const period = scenePeriodDays(provider, id);
      const first = cache.get(id, t0, period);
      expect(distance(first[0] as Vec3, first[first.length - 1] as Vec3)).toBe(0);
      // 仍在 P/20 的重算門檻內：回傳同一份已收尾樣本。
      const cached = cache.get(id, t0 + period / 21, period);
      expect(cached).toBe(first);
      // 超過門檻後重算：新樣本仍必須閉合（時間跳躍／播放時的實際路徑）。
      const refreshed = cache.get(id, t0 + period / 10, period);
      expect(refreshed).not.toBe(first);
      expect(distance(refreshed[0] as Vec3, refreshed[refreshed.length - 1] as Vec3)).toBe(0);
    }
  });
});
