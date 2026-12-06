import type { FrameId } from './frames';
import type { Vec3 } from './vector';

/**
 * 天體 ID：小寫英文，例如 'sun'、'earth'、'moon'、'mars'、'ganymede'。
 * 保留字 'ssb' = 太陽系質心（只可出現在 StateVector.centerId，不是天體）。
 */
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

/** 資料來源（可追溯引用）。 */
export interface DataSource {
  readonly title: string;
  /** 只允許 http(s)；UI 會再驗證。 */
  readonly url: string;
  /** 擷取時間，ISO-8601 UTC。 */
  readonly retrievedAt: string;
  readonly license?: string;
}

/**
 * 資料來源類型（「這個數值是怎麼來的」）。與精度、是否過期分開記錄：
 * - measured：觀測／量測值（例：IAU 公布的半徑）
 * - catalog：官方目錄或常數檔（NAIF PCK、Exoplanet Archive）
 * - derived：由其他數值計算（例：質量 = GM / G）
 * - ephemeris-high：高精度星曆（JPL Horizons、DE440s、SPICE）
 * - ephemeris-approx：近似模型（astronomy-engine、Kepler 要素）
 * - illustrative：示意值，缺乏觀測資料
 * - mock：開發用假資料，不得當作科學資料顯示
 */
export type DataProvenance =
  | 'measured'
  | 'catalog'
  | 'derived'
  | 'ephemeris-high'
  | 'ephemeris-approx'
  | 'illustrative'
  | 'mock';

/** 定量精度：必須說明比較基準，不可只寫等級。 */
export interface DataPrecision {
  /** 典型或最大誤差的數值。 */
  readonly uncertainty: number;
  readonly unit: 'km' | 'arcsec' | 'percent' | 's';
  /** 'typical' 或 'max'。 */
  readonly statistic: 'typical' | 'max';
  /** 比較基準與範圍，例：'vs JPL Horizons DE441, 8 planets, 1900–2050, ICRF'。 */
  readonly basis: string;
}

/** 天體的物理／識別資料（不隨時間變化）。選填欄位缺少 = 未知，UI 顯示「無資料」，不得以 0 代替。 */
export interface CelestialBody {
  readonly id: BodyId;
  readonly name: LocalizedName;
  /** 搜尋用別名（中英文、俗名、編號），不含 name 本身。 */
  readonly aliases?: readonly string[];
  readonly kind: BodyKind;
  /** 繞行的母天體；太陽為 null。 */
  readonly parentId: BodyId | null;
  /** NAIF SPICE ID（地球本體 399、地月質心 3、火星 499、月球 301）。 */
  readonly naifId?: number;
  /** 平均半徑（km）。 */
  readonly meanRadiusKm: number;
  /** 標準重力參數 GM（km³/s²）。質量若顯示，須標示為 derived（GM / G）。 */
  readonly gmKm3S2?: number;
  /** 恆星自轉週期（小時，正值）。v1.1：方向改由 rotationRetrograde 表示（C、B、D 的既有實作）。 */
  readonly rotationPeriodHours?: number;
  /** true = 逆行自轉（金星、天王星）。 */
  readonly rotationRetrograde?: boolean;
  /** 自轉軸北極方向（IAU WGCCRE，ICRF，J2000）。 */
  readonly northPoleIcrf?: { readonly raDeg: number; readonly decDeg: number };
  /** 轉軸傾角（相對於軌道面，度）。 */
  readonly axialTiltDeg?: number;
  /** 恆星軌道週期（日），供軌道線取樣；太陽為未定義。 */
  readonly orbitalPeriodDays?: number;
  /** 渲染預設顏色（僅視覺用途，由前端展示設定提供）。 */
  readonly color: string;
  readonly sources?: readonly DataSource[];
  readonly provenance?: DataProvenance;
  /** 天體層級為 catalog 時，另外標示哪些欄位屬推導值（例：massKg、orbitalPeriodDays）。 */
  readonly derivedFields?: readonly string[];
  /** 必要時的欄位層級來源覆寫。 */
  readonly fieldProvenance?: Readonly<Record<string, DataProvenance>>;
}

/**
 * 某一時刻的狀態向量（科學層）。
 * - 目標一律是「天體本體中心」（地球 = 399，不是地月質心 3）。
 * - 標準輸出：frame 'ICRF'、centerId 'sun'（太陽本體中心，不是太陽系質心 'ssb'）。
 */
export interface StateVector {
  readonly bodyId: BodyId;
  readonly frame: FrameId;
  /** 座標原點所在天體，例如 'sun' 代表日心；'ssb' = 太陽系質心。 */
  readonly centerId: BodyId;
  /** 曆元（儒略日 TDB）。 */
  readonly epochJdTdb: number;
  readonly positionKm: Vec3;
  readonly velocityKmS?: Vec3;
  readonly provenance?: DataProvenance;
  readonly precision?: DataPrecision;
  /** true = 即時來源失敗，回傳的是過期快取。 */
  readonly stale?: boolean;
}
