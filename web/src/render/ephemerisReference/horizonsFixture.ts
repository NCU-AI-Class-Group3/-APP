import { vec3, type Vec3 } from '../../core/vector';
import raw from './fixtures/horizons-heliocentric.json';

/**
 * NASA/JPL Horizons（DE441）參考向量的型別化讀取（B，Phase 0 成果）。
 * 由 tools/fetch-horizons.mjs 產生；定義：幾何位置、ECLIPJ2000（Ecliptic of J2000.0）、km、TIME_TYPE=TDB。
 * 主要目標為行星**系統質心**（ID 1–8；3＝地月質心），中心＝太陽（500@10）；`*_body` 為本體中心；SSB 集合為太陽系質心中心。
 */
export interface HorizonsRow {
  readonly jdTdb: number;
  readonly positionKm: Vec3;
}

type RawRows = ReadonlyArray<{ readonly jd: number; readonly km: readonly number[] }>;

const toRows = (rows: RawRows): HorizonsRow[] =>
  rows.map((r) => ({ jdTdb: r.jd, positionKm: vec3(r.km[0] ?? NaN, r.km[1] ?? NaN, r.km[2] ?? NaN) }));

const mapRows = (o: Record<string, RawRows>): Record<string, HorizonsRow[]> =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, toRows(v)]));

export const HORIZONS = {
  source: raw.source,
  fetchedAt: raw.fetchedAt,
  definition: raw.definition,
  epochsJdTdb: raw.epochsJD as readonly number[],
  headers: raw.headers as Record<string, readonly string[]>,
  /** 太陽中心、系統質心目標。鍵：mercury venus emb mars jupiter saturn uranus neptune、*_body、earth_body。 */
  sunCentered: mapRows(raw.vectors as unknown as Record<string, RawRows>),
  /** 太陽系質心（SSB）中心；僅用於量化原點選擇的影響。 */
  ssbCentered: mapRows(raw.vectorsSSB as unknown as Record<string, RawRows>),
} as const;

/** Table 1 的列（PlanetKey）→ Horizons 目標鍵（地球列＝地月質心 emb）。 */
export const HORIZONS_KEY: Readonly<Record<string, string>> = {
  mercury: 'mercury', venus: 'venus', earth: 'emb', mars: 'mars', jupiter: 'jupiter', saturn: 'saturn', uranus: 'uranus', neptune: 'neptune',
};

export function horizonsRows(planetKey: string): readonly HorizonsRow[] {
  const key = HORIZONS_KEY[planetKey];
  const rows = key ? HORIZONS.sunCentered[key] : undefined;
  if (!rows) throw new Error(`No Horizons fixture for ${planetKey}`);
  return rows;
}
