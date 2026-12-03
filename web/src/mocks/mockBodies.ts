import fixture from '../../../shared/fixtures/bodies.json';
import type { CelestialBody, StateVector } from '../core/types';
import { vec3 } from '../core/vector';

/**
 * Mock 天體資料（負責人：A）。來源為前後端共用的 shared/fixtures/bodies.json。
 *
 * - 物理常數：IAU / JPL 公布值。
 * - 位置：J2000.0 日心 ICRF（km），只對應單一時刻；隨時間變化請用 MockEphemerisProvider。
 */
export interface MockBody extends CelestialBody {
  /** Mock 圓軌道週期（日）。僅供動畫，非科學資料；太陽為 null。 */
  readonly mockOrbitalPeriodDays: number | null;
}

export const MOCK_EPOCH_JD_TDB: number = fixture._meta.epochJdTdb;

export const MOCK_BODIES: readonly MockBody[] = fixture.bodies.map((b) => ({
  ...b,
  kind: b.kind as CelestialBody['kind'],
}));

export const MOCK_STATES_J2000: readonly StateVector[] = fixture.statesJ2000.map((s) => ({
  bodyId: s.bodyId,
  frame: 'ICRF',
  centerId: 'sun',
  epochJdTdb: MOCK_EPOCH_JD_TDB,
  positionKm: vec3(s.positionKm.x, s.positionKm.y, s.positionKm.z),
}));

export function getMockBody(id: string): MockBody {
  const body = MOCK_BODIES.find((b) => b.id === id);
  if (!body) throw new Error(`Unknown body id: ${id}`);
  return body;
}
