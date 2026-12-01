import type { BodyId, CelestialBody, StateVector } from '../core/types';

/**
 * 星曆提供者（負責人：介面 A／實作 C）。
 *
 * 規範：
 * - `getState` 回傳「日心 ICRF、km」的狀態向量（frame = 'ICRF'、centerId = 'sun'）。
 * - 必須是同步、純函式：同一 (bodyId, jdTdb) 永遠回傳相同結果，渲染層每幀都會呼叫。
 *   需要網路資料（Horizons）時，由實作自行預先載入／快取，不得在 getState 內發出請求。
 * - 未知 bodyId 擲出 Error。
 */
export interface EphemerisProvider {
  /** 提供者識別，例如 'mock-circular'、'astronomy-engine'。 */
  readonly id: string;
  /** 此提供者支援的所有天體。 */
  listBodies(): readonly CelestialBody[];
  getBody(bodyId: BodyId): CelestialBody;
  getState(bodyId: BodyId, jdTdb: number): StateVector;
}
