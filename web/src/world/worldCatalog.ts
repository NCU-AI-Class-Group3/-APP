import raw from '../../../shared/catalog/worldBodies.json';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { JdTdbRange } from '../contracts/ephemeris';
import type { BodyId, BodyKind, CelestialBody, DataSource, StateVector } from '../core/types';
import { add, scale, ZERO, type Vec3 } from '../core/vector';
import { keplerState, orbitBasis, type OrbitBasis, type OrbitalElements } from './kepler';

/**
 * 擴充天體目錄（Batch G；動態載入，不進首屏 chunk）。
 * 資料由 `server/scripts/build_world_bodies.py` 自 NASA/JPL Horizons 與 SBDB 產生（見 JSON 的 `_meta` 與每筆 `sources`）。
 * 位置為吻切要素的二體傳播（ephemeris-approx）：適合視覺化與教學，不可作為星曆。
 */
/** 軌道中心是「母天體＋伴星」的質心，不是母天體本體（冥王星的四顆小衛星繞冥王星—凱倫質心）。 */
export interface BarycentricCenter {
  readonly companionId: BodyId;
  /** 伴星質量／系統總質量。 */
  readonly companionMassFraction: number;
}

export interface WorldBody extends CelestialBody {
  readonly elements: OrbitalElements & { readonly centerId: BodyId; readonly barycentric?: BarycentricCenter };
  readonly basis: OrbitBasis;
  readonly triaxialRadiiKm?: readonly [number, number, number];
  readonly tidallyLocked: boolean;
  /** 最近一次近心點時刻（JD TDB；Horizons Tp）。 */
  readonly periapsisJdTdb: number;
  /** true＝JPL 沒有提供半徑，`meanRadiusKm` 是讓天體可見的示意值（UI 必須標示）。 */
  readonly radiusIsPlaceholder: boolean;
  readonly modelTier: 'approx';
  readonly precisionNote: string;
  readonly notes: readonly string[];
}

/** 純展示色（非科學資料）。 */
const COLORS: Readonly<Record<string, string>> = {
  io: '#e8d460', europa: '#d9cdb4', ganymede: '#9c8f80', callisto: '#6b5e52', titan: '#e0a040', enceladus: '#f4f8ff',
  triton: '#d8c0b8', pluto: '#c9a98a', charon: '#8f8880', ceres: '#8a8680', vesta: '#a8a090', halley: '#9fd8ff',
  'hale-bopp': '#9fd8ff', 'churyumov-gerasimenko': '#9fd8ff', encke: '#9fd8ff', iapetus: '#a89878', mimas: '#b8b8b8',
};

/** JPL 未提供半徑時的示意半徑（km）；只為了讓天體可被看見與選取。 */
const PLACEHOLDER_RADIUS_KM = 500;

function toBody(b: (typeof raw.bodies)[number]): WorldBody {
  const el = b.elements;
  const elements = {
    centerId: el.centerId,
    epochJdTdb: el.epochJdTdb,
    eccentricity: el.eccentricity,
    semiMajorAxisKm: el.semiMajorAxisKm,
    inclinationDeg: el.inclinationDeg,
    ascendingNodeDeg: el.ascendingNodeDeg,
    argPeriapsisDeg: el.argPeriapsisDeg,
    meanAnomalyDeg: el.meanAnomalyDeg,
    meanMotionDegPerDay: el.meanMotionDegPerDay,
    periodDays: el.periodDays,
    ...('barycentric' in el && el.barycentric ? { barycentric: el.barycentric as BarycentricCenter } : {}),
  };
  const radiusKm = typeof b.meanRadiusKm === 'number' ? b.meanRadiusKm : null;
  const tri = Array.isArray(b.triaxialRadiiKm) && b.triaxialRadiiKm.length === 3 ? (b.triaxialRadiiKm as unknown as [number, number, number]) : undefined;
  return {
    id: b.id,
    name: b.name,
    aliases: b.aliases,
    kind: b.kind as BodyKind,
    parentId: b.parentId,
    meanRadiusKm: radiusKm ?? PLACEHOLDER_RADIUS_KM,
    ...(typeof b.gmKm3S2 === 'number' ? { gmKm3S2: b.gmKm3S2 } : {}),
    ...(typeof b.rotationPeriodHours === 'number' ? { rotationPeriodHours: b.rotationPeriodHours } : {}),
    // 不提供 orbitalPeriodDays：擴充天體的軌道線由 world 圖層依要素繪製（只在聚焦／選取時顯示，避免預設畫面佈滿線條）
    color: COLORS[b.id] ?? (b.kind === 'comet' ? '#9fd8ff' : '#a9a39a'),
    sources: b.sources as readonly DataSource[],
    provenance: 'ephemeris-approx',
    ...(radiusKm === null ? { fieldProvenance: { meanRadiusKm: 'illustrative' as const } } : {}),
    elements,
    basis: orbitBasis(elements),
    ...(tri ? { triaxialRadiiKm: tri } : {}),
    tidallyLocked: b.tidallyLocked === true,
    periapsisJdTdb: el.periapsisJdTdb,
    radiusIsPlaceholder: radiusKm === null,
    modelTier: 'approx',
    precisionNote: b.precisionNote,
    notes: b.notes,
  };
}

export const WORLD_BODIES: readonly WorldBody[] = Object.freeze(raw.bodies.map(toBody));
export const WORLD_META = raw._meta;
const BY_ID: ReadonlyMap<BodyId, WorldBody> = new Map(WORLD_BODIES.map((b) => [b.id, b]));

export function findWorldBody(id: BodyId): WorldBody | undefined {
  return BY_ID.get(id);
}



/** 軌道中心相對於母天體本體的位置與速度（質心軌道才不為零）。 */
export function orbitCenterOffset(b: WorldBody, jdTdb: number): { positionKm: Vec3; velocityKmS: Vec3 } {
  const bc = b.elements.barycentric;
  const companion = bc ? BY_ID.get(bc.companionId) : undefined;
  if (!bc || !companion) return { positionKm: ZERO, velocityKmS: ZERO };
  const c = keplerState(companion.elements, jdTdb, companion.basis);
  return { positionKm: scale(c.positionKm, bc.companionMassFraction), velocityKmS: scale(c.velocityKmS, bc.companionMassFraction) };
}

/** 擴充天體的日心 ICRF 狀態＝母天體狀態（遞迴）＋二體相對狀態。 */
function stateOf(id: BodyId, jdTdb: number, base: EphemerisProvider): StateVector {
  const b = BY_ID.get(id);
  if (!b) return base.getState(id, jdTdb);
  if (!Number.isFinite(jdTdb)) throw new RangeError(`Invalid jdTdb: ${jdTdb}`);
  const orbit = keplerState(b.elements, jdTdb, b.basis);
  const center = orbitCenterOffset(b, jdTdb);
  const rel = { positionKm: add(center.positionKm, orbit.positionKm), velocityKmS: add(center.velocityKmS, orbit.velocityKmS) };
  const parent = stateOf(b.elements.centerId, jdTdb, base);
  return {
    bodyId: id,
    frame: 'ICRF',
    centerId: 'sun',
    epochJdTdb: jdTdb,
    positionKm: add(parent.positionKm, rel.positionKm),
    velocityKmS: parent.velocityKmS ? add(parent.velocityKmS, rel.velocityKmS) : rel.velocityKmS,
    provenance: 'ephemeris-approx',
  };
}

/**
 * 合成提供者：既有天體一律由 `base` 計算；擴充天體為二體近似（ephemeris-approx），有效時間範圍沿用 base（以太陽為準）。
 */
export function makeWorldProvider(base: EphemerisProvider, extra: readonly WorldBody[] = WORLD_BODIES): EphemerisProvider {
  // 重複 id：以 base（正式星曆）為準，擴充目錄內重複者只取第一筆；清單、查找與狀態計算用同一份索引
  const seen = new Set(base.listBodies().map((b) => b.id));
  const own = new Map<BodyId, WorldBody>();
  for (const b of extra) if (!seen.has(b.id) && !own.has(b.id)) own.set(b.id, b);
  const all: readonly CelestialBody[] = Object.freeze([...base.listBodies(), ...own.values()]);
  return {
    id: base.id,
    provenance: base.provenance,
    listBodies: () => all,
    getBody: (id) => own.get(id) ?? base.getBody(id),
    getState: (id, jdTdb) => (own.has(id) ? stateOf(id, jdTdb, base) : base.getState(id, jdTdb)),
    coverage: (id): JdTdbRange | null => (base.coverage ? base.coverage(own.has(id) ? 'sun' : id) : null),
  };
}
