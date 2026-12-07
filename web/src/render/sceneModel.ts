import type { EphemerisProvider } from '../contracts/ephemeris';
import { icrfToEcliptic } from '../core/frames';
import type { BodyId, CelestialBody, StateVector } from '../core/types';
import { distance, scale, vec3, type Vec3 } from '../core/vector';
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
 * 閉合護欄：名義週期後的殘差最多可以是取樣段長度中位數的幾倍。
 * 超過此倍數代表閉合段會變成明顯長於一般段的弦，寧可保留開放軌跡。
 */
export const ORBIT_CLOSURE_MAX_RESIDUAL_STEPS = 1.5;

/** 取樣窗是否覆蓋完整名義週期的相對容差（浮點誤差用）。 */
const FULL_PERIOD_REL_TOLERANCE = 1e-9;

/** 取樣段長度的中位數（km）；作為殘差護欄的局部尺度，避免單一離心率極值主導。 */
function medianSegmentKm(points: readonly Vec3[]): number {
  if (points.length < 2) return 0;
  const segments: number[] = [];
  for (let i = 1; i < points.length; i++) segments.push(distance(points[i - 1] as Vec3, points[i] as Vec3));
  segments.sort((a, b) => a - b);
  return segments[Math.floor(segments.length / 2)] as number;
}

/**
 * 取樣一條軌道「近似視覺導引線」的日心 ICRF 位置（km）。
 *
 * 定位很重要：軌道線是給使用者參考的**近似導引線**，不是嚴格時間序列的星曆軌跡。
 * 取樣窗以天體目錄的**平均**兩體週期 P 為長度，但真實狀態在 `start+span` 不會
 * 精確回到 `start` 的位置（平均週期 ≠ 瞬時／實際週期，且真實軌道受攝動），所以
 * 「首尾重合」只是視覺上的收尾，**不是**「真實軌道必然閉合」的證明。每個取樣
 * 頂點仍是 `provider.getState` 在某個真實時刻的精確輸出；唯一不落在取樣時刻上的
 * 線段是閉合段。
 *
 * 取樣 count 個頂點覆蓋半開區間 `[start, start+span)`，間距為 `span/count`。
 * 閉合段（最後一個頂點 → 第 0 個頂點）的相位跨距約為一個取樣步，因此長度量級
 * 與其他段相近，不會是橫跨整條軌道的長弦；但因殘差存在，它與真實星曆在該相位
 * 區間的弧線仍有一個小於取樣步的差異（見下方護欄）。
 *
 * 護欄：
 * - 只有取樣窗真的覆蓋完整名義週期（`span ≈ P`）才**考慮**閉合。
 * - 閉合前量測殘差 `|state(start+span) − state(start)|`，並以取樣段長度中位數
 *   為局部尺度；若殘差超過 {@link ORBIT_CLOSURE_MAX_RESIDUAL_STEPS} 倍，代表
 *   閉合會畫出軌道上不存在的弦，此時**保留開放軌跡**、不強制閉合。
 * - coverage（INTERFACES §4）短於一個週期時只描述一段弧，同樣保持開放；且最後
 *   一點就是有效區間的最後端點（含端點、不越界取樣）。
 *
 * 註：舊版取樣 `[start, start+span]`（含端點）後直接畫成開放折線，端點因
 * 「平均週期 ≠ 瞬時週期」而有殘差（火星約 9×10⁴ km、海王星約 1.7×10⁷ km），
 * 放大後就是接縫缺口。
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
  // 星曆是含端點的區間，但浮點運算可能讓 start+span 略超過 cov.to；一律夾回有效範圍。
  const atJdTdb = (t: number): number => (cov ? Math.min(Math.max(t, cov.fromJdTdb), cov.toJdTdb) : t);

  const steps = Math.max(1, count);
  const out: Vec3[] = [];
  for (let i = 0; i < steps; i++) {
    out.push(provider.getState(id, atJdTdb(start + (span * i) / steps)).positionKm);
  }

  const first = out[0] as Vec3;
  // 開放弧線也要包含有效區間的最後端點（舊版只取到 start+span·(steps−1)/steps，會漏掉末端）。
  const endPoint = provider.getState(id, atJdTdb(start + span)).positionKm;

  const coversFullPeriod = span >= periodDays * (1 - FULL_PERIOD_REL_TOLERANCE);
  let canClose = false;
  if (coversFullPeriod && steps >= 3) {
    // 殘差以「取樣段中位長度」為尺度：超過護欄值時閉合段會突兀地比其他段長，保留開放軌跡。
    const localStepKm = medianSegmentKm(out);
    const residualKm = distance(first, endPoint);
    canClose = localStepKm > 0 && residualKm <= localStepKm * ORBIT_CLOSURE_MAX_RESIDUAL_STEPS;
  }

  // 閉合＝重複第 0 點（近似導引線的視覺收尾）；開放＝接上真實端點。
  return canClose ? [...out, vec3(first.x, first.y, first.z)] : [...out, endPoint];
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
 * 軌道取樣快取：每個天體的近似軌道導引線（科學層 km）只在時間偏離超過 1/20 週期時重算；
 * 每幀只需把已快取的 km 取樣點轉成相機相對座標。樣本可能是閉合線，也可能是
 * coverage 不足／殘差過大時的開放弧線，呼叫端以點數與首尾關係判斷即可。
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
