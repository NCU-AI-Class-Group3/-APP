import type { EphemerisProvider } from '../../contracts/ephemeris';
import { eclipticToIcrf } from '../../core/frames';
import type { BodyId, CelestialBody, StateVector } from '../../core/types';
import { ZERO } from '../../core/vector';
import { isPlanetKey, planetEclipticKm, TABLE1_META } from './kepler';

/**
 * 參考用 EphemerisProvider（B，Phase 0 成果）——**不是正式星曆、不接入 App**。
 * 用途：在 C 的 astronomy-engine 實作完成前，驗證 render/ 能以「契約規定的」ICRF 日心狀態驅動八大行星場景，
 * 並提供與 astronomy-engine／Horizons 的對照基準。正式星曆由 C 實作（`web/src/ephemeris/`）。
 *
 * 已知限制（見 docs/phase0-research/KNOWN_LIMITATIONS.md）：
 * - 資料為 JPL Table 1（1800–2050）近似式；「earth」位置是**地月質心**，與地球本體差約 4.9×10³ km。
 * - 沒有月球；外行星誤差超出 JPL 官方標稱，原點（日心 vs 太陽系質心）未解。
 * - 半徑／顏色為展示用的暫代值（PoC），待 C 的天體目錄取代。
 */
const BODIES: readonly CelestialBody[] = [
  { id: 'sun', name: { en: 'Sun', zhTW: '太陽' }, kind: 'star', parentId: null, naifId: 10, meanRadiusKm: 695_700, color: '#ffcc33' },
  { id: 'mercury', name: { en: 'Mercury', zhTW: '水星' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 2_439.7, color: '#b5a99a' },
  { id: 'venus', name: { en: 'Venus', zhTW: '金星' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 6_051.8, color: '#e8c27a' },
  { id: 'earth', name: { en: 'Earth', zhTW: '地球' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 6_371, color: '#4a90e2' },
  { id: 'mars', name: { en: 'Mars', zhTW: '火星' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 3_389.5, color: '#d9593a' },
  { id: 'jupiter', name: { en: 'Jupiter', zhTW: '木星' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 69_911, color: '#d8b48a' },
  { id: 'saturn', name: { en: 'Saturn', zhTW: '土星' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 58_232, color: '#e4cf9a' },
  { id: 'uranus', name: { en: 'Uranus', zhTW: '天王星' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 25_362, color: '#7fdbdb' },
  { id: 'neptune', name: { en: 'Neptune', zhTW: '海王星' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 24_622, color: '#3f54ba' },
];

export class KeplerReferenceProvider implements EphemerisProvider {
  readonly id = 'kepler-jpl-table1';
  readonly source = TABLE1_META.source;
  readonly validity = TABLE1_META.validity;

  listBodies(): readonly CelestialBody[] {
    return BODIES;
  }

  getBody(bodyId: BodyId): CelestialBody {
    const body = BODIES.find((b) => b.id === bodyId);
    if (!body) throw new Error(`Unknown body id: ${bodyId}`);
    return body;
  }

  getState(bodyId: BodyId, jdTdb: number): StateVector {
    this.getBody(bodyId);
    const positionKm = isPlanetKey(bodyId) ? eclipticToIcrf(planetEclipticKm(bodyId, jdTdb)) : ZERO;
    return { bodyId, frame: 'ICRF', centerId: 'sun', epochJdTdb: jdTdb, positionKm };
  }
}
