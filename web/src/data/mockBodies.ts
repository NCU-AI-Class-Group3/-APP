import { J2000_JD } from '../core/time';
import type { CelestialBody, StateVector } from '../core/types';
import { vec3 } from '../core/vector';

/**
 * Phase 0 Mock 資料。
 *
 * - 物理常數：IAU / JPL 公布值（平均半徑、GM）。
 * - 位置：J2000.0 曆元的日心 ICRF 座標，由 astronomy-engine 2.1.19 計算後取整至 km，
 *   僅供骨架與測試使用；Phase 1 起改由星曆引擎即時計算，不得把這些靜態值當成任意時刻的位置。
 */
export const MOCK_BODIES: readonly CelestialBody[] = [
  {
    id: 'sun',
    name: { en: 'Sun', zhTW: '太陽' },
    kind: 'star',
    parentId: null,
    naifId: 10,
    meanRadiusKm: 695_700,
    gmKm3S2: 1.327_124_400_18e11,
    color: '#ffd27a',
  },
  {
    id: 'earth',
    name: { en: 'Earth', zhTW: '地球' },
    kind: 'planet',
    parentId: 'sun',
    naifId: 399,
    meanRadiusKm: 6_371.0084,
    gmKm3S2: 398_600.435_436,
    color: '#3b7bd8',
  },
  {
    id: 'moon',
    name: { en: 'Moon', zhTW: '月球' },
    kind: 'moon',
    parentId: 'earth',
    naifId: 301,
    meanRadiusKm: 1_737.4,
    gmKm3S2: 4_902.800_066,
    color: '#b9b9b9',
  },
  {
    id: 'mars',
    name: { en: 'Mars', zhTW: '火星' },
    kind: 'planet',
    parentId: 'sun',
    naifId: 499,
    meanRadiusKm: 3_389.5,
    gmKm3S2: 42_828.375_214,
    color: '#c1440e',
  },
];

const helio = (bodyId: string, x: number, y: number, z: number): StateVector => ({
  bodyId,
  frame: 'ICRF',
  centerId: 'sun',
  epochJdTdb: J2000_JD,
  positionKm: vec3(x, y, z),
});

/** J2000.0 日心 ICRF 位置（km）。 */
export const MOCK_STATES_J2000: readonly StateVector[] = [
  helio('sun', 0, 0, 0),
  helio('earth', -26_498_277, 132_755_388, 57_556_470),
  helio('moon', -26_789_877, 132_488_679, 57_480_370),
  helio('mars', 208_047_207, 212_377, -5_528_840),
];

export function getMockBody(id: string): CelestialBody {
  const body = MOCK_BODIES.find((b) => b.id === id);
  if (!body) throw new Error(`Unknown body id: ${id}`);
  return body;
}
