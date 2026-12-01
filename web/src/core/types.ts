import type { FrameId } from './frames';
import type { Vec3 } from './vector';

export type BodyId = string;

export type BodyKind =
  | 'star'
  | 'planet'
  | 'dwarf-planet'
  | 'moon'
  | 'asteroid'
  | 'comet'
  | 'spacecraft';

export interface LocalizedName {
  readonly en: string;
  readonly zhTW: string;
}

/** 天體的物理／識別資料（不隨時間變化）。 */
export interface CelestialBody {
  readonly id: BodyId;
  readonly name: LocalizedName;
  readonly kind: BodyKind;
  /** 繞行的母天體；太陽為 null。 */
  readonly parentId: BodyId | null;
  /** NAIF SPICE ID，用於對接 JPL Horizons（例：地球 399、火星 499）。 */
  readonly naifId?: number;
  /** 平均半徑（km）。 */
  readonly meanRadiusKm: number;
  /** 標準重力參數 GM（km³/s²）。 */
  readonly gmKm3S2?: number;
  /** 渲染預設顏色（僅視覺用途）。 */
  readonly color: string;
}

/** 某一時刻的狀態向量（科學層）。 */
export interface StateVector {
  readonly bodyId: BodyId;
  readonly frame: FrameId;
  /** 座標原點所在天體，例如 'sun' 代表日心。 */
  readonly centerId: BodyId;
  /** 曆元（儒略日 TDB）。 */
  readonly epochJdTdb: number;
  readonly positionKm: Vec3;
  readonly velocityKmS?: Vec3;
}
