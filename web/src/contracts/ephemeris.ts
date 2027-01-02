import type { BodyId, CelestialBody, DataProvenance, StateVector } from '../core/types';

/** 有效時間範圍（含端點，儒略日 TDB）。 */
export interface JdTdbRange {
  readonly fromJdTdb: number;
  readonly toJdTdb: number;
}

/** getState 的 jdTdb 超出提供者有效範圍時擲出。 */
export class EphemerisRangeError extends RangeError {
  constructor(
    readonly bodyId: BodyId,
    readonly jdTdb: number,
    readonly coverage: JdTdbRange,
  ) {
    super(`jdTdb ${jdTdb} outside ${bodyId} coverage [${coverage.fromJdTdb}, ${coverage.toJdTdb}]`);
    this.name = 'EphemerisRangeError';
  }
}

/**
 * 星曆提供者（負責人：介面 A／實作 C）。
 *
 * 規範：
 * - `getState` 回傳「天體本體中心、日心 ICRF、km」的狀態向量（frame = 'ICRF'、centerId = 'sun'）。
 * - 時間參數是 TDB 儒略日，不是 UTC；實作不得經過 JS `Date` 轉換
 *   （例：astronomy-engine 以 `AstroTime.FromTerrestrialTime(jdTdb - 2451545)` 建立時間）。
 * - 同步、純函式：同一 (bodyId, jdTdb) 永遠回傳相同結果，渲染層每幀呼叫。
 *   需要網路資料時由實作預先載入／快取，不得在 getState 內發出請求。
 * - 未知 bodyId 擲出 Error；超出 `coverage(bodyId)` 擲出 `EphemerisRangeError`。
 *   降級（換用較低精度提供者）由組合用的 provider 負責，並在 StateVector.provenance 如實標示。
 */
export interface EphemerisProvider {
  /** 提供者識別，例如 'mock-circular'、'astronomy-engine'。 */
  readonly id: string;
  /** 此提供者輸出的資料類型；Mock 必須是 'mock'。 */
  readonly provenance?: DataProvenance;
  /** 此提供者支援的所有天體。 */
  listBodies(): readonly CelestialBody[];
  getBody(bodyId: BodyId): CelestialBody;
  getState(bodyId: BodyId, jdTdb: number): StateVector;
  /** 某天體的有效時間範圍；null = 不支援該天體；未實作 = 無限制。 */
  coverage?(bodyId: BodyId): JdTdbRange | null;
  /**
   * 目錄（`listBodies()` 的內容）改變時通知；未實作 = 目錄固定不變。
   * 實作者必須讓 `listBodies()` 在兩次通知之間回傳同一個陣列參考（UI 以參考比較判斷是否重繪）。
   */
  subscribe?(listener: () => void): () => void;
}
