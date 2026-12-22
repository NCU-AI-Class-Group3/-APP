import { icrfToEcliptic } from '../core/frames';
import type { BodyId, CelestialBody, StateVector } from '../core/types';
import { AU_KM } from '../core/units';
import { add, length, scale, sub, vec3, type Vec3 } from '../core/vector';

/**
 * 科學座標 → 渲染座標的唯一轉換管線。
 *
 *   科學層（float64, km, ICRF, 日心）
 *     → ① 轉到 ECLIPJ2000（黃道面 = 水平面）
 *     → ② 依尺度模式映射成「場景單位」（仍為 float64）
 *     → ③ Floating Origin：減去目前焦點的場景座標（float64 相減，避免精度流失）
 *     → ④ 軸向轉換成 Three.js（Y 軸朝上）後才交給 Object3D（GPU 端為 float32）
 *
 * 規則：Three.js 物件上的 position 永遠是「相對於 floating origin」的小數值，
 * 任何元件都不得把絕對日心座標直接寫進 Object3D。
 */

export type { ScaleMode } from '../contracts/commands';
import type { ScaleMode } from '../contracts/commands';

export interface ScaleConfig {
  /** 1 場景單位代表多少 km。 */
  readonly kmPerUnit: number;
  /** 衛星相對母星距離的放大倍數（避免展示模式中月球埋在地球裡）。 */
  readonly satelliteDistanceFactor: number;
  /** 天體半徑（km）→ 場景半徑。 */
  readonly radiusToUnits: (body: CelestialBody) => number;
}

export const SCALE_CONFIGS: Record<ScaleMode, ScaleConfig> = {
  /** 真實尺度：1 單位 = 1000 km，距離與半徑同比例。 */
  real: {
    kmPerUnit: 1_000,
    satelliteDistanceFactor: 1,
    radiusToUnits: (body) => body.meanRadiusKm / 1_000,
  },
  /** 展示尺度：1 AU = 100 單位，半徑以對數壓縮放大，衛星距離 ×40。 */
  display: {
    kmPerUnit: AU_KM / 100,
    satelliteDistanceFactor: 40,
    radiusToUnits: (body) => 0.5 + 2 * Math.log10(body.meanRadiusKm / 1_000 + 1),
  },
};

/** 尺度換算時，距天體幾倍半徑以內保留「半徑倍數」；到兩倍此值以外改為保留物理位置。 */
export const SCALE_NEAR_RADII = 20;

/**
 * 相機到天體的距離（以該天體半徑為單位）在兩種尺度間的對應。展示尺度的半徑是非線性放大的，不存在單一全域比例：
 * - 近處（≤ 20 R）：倍數不變 → 天體在畫面上的大小不變；
 * - 遠處（展示尺度 ≥ 40 R）：物理距離不變 → 行星際空間的相對方位不變；
 * - 之間在對數空間線性銜接。單調且可逆：來回切換回到同一點，不累積漂移。
 */
export function convertRadii(radii: number, body: CelestialBody, to: ScaleMode): number {
  if (radii <= SCALE_NEAR_RADII) return radii;
  const d = SCALE_CONFIGS.display;
  // 展示尺度的 1 個半徑相當於幾個真實半徑
  const m = (d.radiusToUnits(body) * d.kmPerUnit) / body.meanRadiusKm;
  const slope = 1 + Math.log2(m);
  const u = radii / SCALE_NEAR_RADII;
  if (to === 'real') return u < 2 ? SCALE_NEAR_RADII * u ** slope : radii * m;
  return u < 2 * m ? SCALE_NEAR_RADII * u ** (1 / slope) : radii / m;
}

/** ECLIPJ2000（X, Y 在黃道面，Z 指向黃北極）→ Three.js（Y 朝上）。為行列式 +1 的純旋轉。 */
export function eclipticToThreeAxes(v: Vec3): Vec3 {
  return vec3(v.x, v.z, -v.y);
}

export interface BodyLookup {
  readonly getBody: (id: BodyId) => CelestialBody;
  readonly getState: (id: BodyId) => StateVector;
}

/**
 * 天體的「場景座標」（float64，尚未扣除 floating origin，軸向仍為黃道座標）。
 * 衛星依母星位置 + 放大後的相對位移遞迴計算。
 */
export function sceneWorldPosition(id: BodyId, mode: ScaleMode, lookup: BodyLookup): Vec3 {
  const cfg = SCALE_CONFIGS[mode];
  const body = lookup.getBody(id);
  const state = lookup.getState(id);
  if (state.frame !== 'ICRF' || state.centerId !== 'sun') {
    throw new Error(`renderSpace expects heliocentric ICRF states, got ${state.frame}/${state.centerId}`);
  }
  const helioEcl = icrfToEcliptic(state.positionKm);

  const parent = body.parentId ? lookup.getBody(body.parentId) : null;
  if (parent && parent.kind !== 'star' && cfg.satelliteDistanceFactor !== 1) {
    const parentEcl = icrfToEcliptic(lookup.getState(parent.id).positionKm);
    const rel = sub(helioEcl, parentEcl);
    const dKm = length(rel);
    let k = cfg.satelliteDistanceFactor / cfg.kmPerUnit;
    // 近距衛星（火衛、土衛一…）放大後仍會落在母星的展示半徑內：以母星展示半徑的對數倍數為下限（示意，兩者皆隨距離遞增，順序不變）
    const minUnits = cfg.radiusToUnits(parent) * (1.5 + 1.5 * Math.log10(Math.max(1, dKm / parent.meanRadiusKm)));
    if (dKm > 0 && dKm * k < minUnits) k = minUnits / dKm;
    const offsetUnits = scale(rel, k);
    return add(sceneWorldPosition(parent.id, mode, lookup), offsetUnits);
  }
  return scale(helioEcl, 1 / cfg.kmPerUnit);
}

/** 套用 floating origin 後的 Three.js 座標，可直接寫入 Object3D.position。 */
export function toRenderPosition(worldUnits: Vec3, originUnits: Vec3): Vec3 {
  return eclipticToThreeAxes(sub(worldUnits, originUnits));
}

/** 模擬 GPU 端 float32 儲存（測試用，示範為何需要 floating origin）。 */
export function toFloat32(v: Vec3): Vec3 {
  return vec3(Math.fround(v.x), Math.fround(v.y), Math.fround(v.z));
}
