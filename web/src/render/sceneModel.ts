import type { EphemerisProvider } from '../contracts/ephemeris';
import { icrfToEcliptic } from '../core/frames';
import type { BodyId, CelestialBody, StateVector } from '../core/types';
import { scale, vec3, type Vec3 } from '../core/vector';
import { isPlanetKey, planetPeriodDays } from './ephemerisReference/kepler';
import { eclipticToThreeAxes, sceneWorldPosition, SCALE_CONFIGS, type BodyLookup, type ScaleMode } from './renderSpace';

/**
 * 場景模型（B）：把 EphemerisProvider 的科學狀態轉成「場景世界座標」與軌道取樣。
 * 純函式、無 React／Three.js；Three.js 層只負責把結果（減去相機位置後）寫進物件。
 * 所有座標轉換都走 renderSpace.ts（唯一管線）；此檔只組合它。
 */

/** Three.js 軸向（Y 朝上）→ ECLIPJ2000。`eclipticToThreeAxes` 的反函式。 */
export const threeAxesToEcliptic = (v: Vec3): Vec3 => vec3(v.x, -v.z, v.y);

/** 日心 ICRF 位置（km）→ 場景世界座標（ECLIPJ2000 軸向、float64、尚未扣除相機）。僅用於非衛星天體（如軌道線取樣點）。 */
export const heliocentricIcrfToSceneWorld = (positionKm: Vec3, mode: ScaleMode): Vec3 =>
  scale(icrfToEcliptic(positionKm), 1 / SCALE_CONFIGS[mode].kmPerUnit);

/** 以單次呼叫內的快取，讓衛星遞迴取母星狀態時不重複呼叫 provider。 */
export function makeLookup(provider: EphemerisProvider, jdTdb: number): BodyLookup {
  const cache = new Map<BodyId, StateVector>();
  return {
    getBody: (id) => provider.getBody(id),
    getState: (id) => {
      let s = cache.get(id);
      if (!s) {
        s = provider.getState(id, jdTdb);
        cache.set(id, s);
      }
      return s;
    },
  };
}

/** 所有天體的場景世界座標（ECLIPJ2000 軸向）。 */
export function allWorldPositions(provider: EphemerisProvider, jdTdb: number, mode: ScaleMode): Map<BodyId, Vec3> {
  const lookup = makeLookup(provider, jdTdb);
  const out = new Map<BodyId, Vec3>();
  for (const b of provider.listBodies()) out.set(b.id, sceneWorldPosition(b.id, mode, lookup));
  return out;
}

/** 轉成 Three.js 軸向的世界座標（相機控制核心使用的座標系）。 */
export const worldToThree = (worldEcl: Vec3): Vec3 => eclipticToThreeAxes(worldEcl);

/**
 * 軌道週期（日）。只對 JPL Table 1 的八大行星有值（P = 365.25·a^1.5，a 來自官方 Table 1）；其他天體回傳 null＝不畫軌道線。
 * 待 C 的天體目錄提供軌道資料後，改讀目錄（見 docs/INTERFACE_PROPOSALS.md）。
 */
export function orbitPeriodDays(body: CelestialBody): number | null {
  return isPlanetKey(body.id) ? planetPeriodDays(body.id) : null;
}

/**
 * 以 provider 取樣一整個公轉週期（以 jdTdb 為中心）的日心 ICRF 位置（km）。
 *
 * 軌道是週期性閉曲線，因此取樣 count 個點覆蓋**半開**區間 `[start, start+span)`，
 * 再以第一個點補成閉合點：最後一段的相位跨距與其他段相同（→ 等長），
 * 不是跨越缺口的長弦；count+1 點折線的首尾完全重合，接縫不會留下可見缺口。
 *
 * 註：舊版取樣 `[start, start+span]`（含端點）後直接畫成開放折線，端點因
 * 「平均週期 ≠ 瞬時週期」而有殘差（火星約 9×10⁴ km、海王星約 1.7×10⁷ km），
 * 放大後就是接縫缺口。閉合點只是重複第一個**真實星曆取樣點**，沒有捏造位置。
 *
 * 若取樣窗受星曆 coverage（INTERFACES §4）限制而短於一個完整週期，樣本只描述
 * 一段弧，此時**不閉合**（回傳 count 點），避免把不存在於軌道上的弦畫出來。
 */
export function sampleOrbitKm(provider: EphemerisProvider, id: BodyId, jdTdb: number, periodDays: number, count: number): Vec3[] {
  // 取樣窗預設為 jdTdb ± 半週期；若超出星曆 coverage（INTERFACES §4），把窗平移到範圍內，
  // 週期比 coverage 還長時只取樣整個 coverage——不得以超出範圍的時間呼叫 getState（A，Phase 1 整合）。
  let start = jdTdb - periodDays / 2;
  let span = periodDays;
  const cov = provider.coverage?.(id);
  if (cov) {
    span = Math.min(periodDays, cov.toJdTdb - cov.fromJdTdb);
    start = Math.min(Math.max(start, cov.fromJdTdb), cov.toJdTdb - span);
  }
  const steps = Math.max(1, count);
  const out: Vec3[] = [];
  for (let i = 0; i < steps; i++) {
    out.push(provider.getState(id, start + (span * i) / steps).positionKm);
  }
  const first = out[0];
  if (first && span >= periodDays * (1 - 1e-9)) out.push(vec3(first.x, first.y, first.z));
  return out;
}

/** 到最近天體表面的距離（場景單位）；自由飛行速度縮放用。位置皆為 Three.js 軸向的場景世界座標。 */
export function nearestSurfaceDistanceUnits(
  cameraUnits: Vec3,
  bodies: ReadonlyArray<{ readonly positionUnits: Vec3; readonly radiusUnits: number }>,
): number {
  let near = Infinity;
  for (const b of bodies) {
    const d = Math.hypot(b.positionUnits.x - cameraUnits.x, b.positionUnits.y - cameraUnits.y, b.positionUnits.z - cameraUnits.z) - b.radiusUnits;
    if (d < near) near = d;
  }
  return Number.isFinite(near) ? near : 1;
}

/**
 * 軌道取樣快取：每個天體的一整圈取樣（科學層 km）只在時間偏離超過 1/20 週期時重算；
 * 每幀只需把已快取的 km 取樣點轉成相機相對座標。
 */
export class OrbitSampleCache {
  private readonly entries = new Map<BodyId, { samplesKm: Vec3[]; atJdTdb: number }>();

  constructor(
    private readonly provider: EphemerisProvider,
    private readonly sampleCount = 192,
  ) {}

  get(id: BodyId, jdTdb: number, periodDays: number): readonly Vec3[] {
    const e = this.entries.get(id);
    if (e && Math.abs(jdTdb - e.atJdTdb) <= periodDays / 20) return e.samplesKm;
    const samplesKm = sampleOrbitKm(this.provider, id, jdTdb, periodDays, this.sampleCount);
    this.entries.set(id, { samplesKm, atJdTdb: jdTdb });
    return samplesKm;
  }
}
