import catalog from '../../../shared/catalog/bodyCatalog.json';
import type { BodyId, BodyKind, CelestialBody, DataProvenance } from '../core/types';

/**
 * 正式天體目錄（資料內容由 C 維護於 `shared/catalog/bodyCatalog.json`）。
 * 數值由 `server/scripts/build_body_catalog.py` 從 NAIF／JPL 官方檔案產生，
 * 不手抄、不憑記憶填寫；方法與來源見 bodyCatalog.json 的 `_meta` 與每筆 `sources`。
 * `color` 為純展示屬性，由前端 `DISPLAY_COLORS` 提供，不寫入科學目錄。
 */

export interface DataSourceRef {
  readonly title: string;
  readonly url: string;
  readonly retrievedAt: string;
  readonly license: string;
}

export interface BodyCatalogEntry extends CelestialBody {
  readonly naifId: number;
  readonly gmKm3S2: number;
  readonly equatorialRadiusKm: number;
  readonly polarRadiusKm: number;
  /** 由 GM / G 推導（受 G 的不確定度 ~2.2e-5 限制）。 */
  readonly massKg: number;
  /** 恆星自轉週期（小時，正值）；方向見 rotationRetrograde。 */
  readonly rotationPeriodHours: number;
  readonly rotationRetrograde: boolean;
  /** 兩體近似的恆星公轉週期（日）；月球未提供。 */
  readonly orbitalPeriodDays?: number;
  readonly sources: readonly DataSourceRef[];
  readonly notes: readonly string[];
}

/**
 * 渲染預設色（僅視覺用途，非科學資料）。沿用 A 的 Mock（sun、earth、moon、mars）與
 * B 的 Phase 0 場景（其餘行星）既有色碼，避免畫面突然改變。
 */
const DISPLAY_COLORS: Readonly<Record<BodyId, string>> = {
  sun: '#ffd27a',
  mercury: '#b5a99a',
  venus: '#e8c27a',
  earth: '#3b7bd8',
  mars: '#c1440e',
  jupiter: '#d8b48a',
  saturn: '#e4cf9a',
  uranus: '#7fdbdb',
  neptune: '#3f54ba',
  moon: '#b9b9b9',
};

const KINDS: readonly BodyKind[] = ['star', 'planet', 'dwarf-planet', 'moon', 'asteroid', 'comet', 'spacecraft'];
const PROVENANCES: readonly DataProvenance[] = [
  'measured',
  'catalog',
  'derived',
  'ephemeris-high',
  'ephemeris-approx',
  'illustrative',
  'mock',
];

function isDataProvenance(value: unknown): value is DataProvenance {
  return typeof value === 'string' && (PROVENANCES as readonly string[]).includes(value);
}

function toEntry(raw: (typeof catalog.bodies)[number]): BodyCatalogEntry {
  if (!KINDS.includes(raw.kind as BodyKind)) throw new Error(`Invalid kind for ${raw.id}: ${raw.kind}`);
  const extra = raw as Record<string, unknown>;
  const color = typeof extra['color'] === 'string' && extra['color'] !== '' ? extra['color'] : DISPLAY_COLORS[raw.id];
  if (!color) throw new Error(`No display color for ${raw.id}`);
  const aliases = Array.isArray(extra['aliases'])
    ? extra['aliases'].filter((item): item is string => typeof item === 'string' && item !== '')
    : undefined;
  const provenance = isDataProvenance(extra['provenance']) ? extra['provenance'] : undefined;
  const derivedFields = Array.isArray(extra['derivedFields'])
    ? extra['derivedFields'].filter((item): item is string => typeof item === 'string' && item !== '')
    : undefined;
  const rawFieldProv = extra['fieldProvenance'];
  let fieldProvenance: Readonly<Record<string, DataProvenance>> | undefined;
  if (rawFieldProv && typeof rawFieldProv === 'object' && !Array.isArray(rawFieldProv)) {
    const entries = Object.entries(rawFieldProv as Record<string, unknown>).filter(([, v]) => isDataProvenance(v)) as [
      string,
      DataProvenance,
    ][];
    if (entries.length > 0) fieldProvenance = Object.fromEntries(entries);
  }
  return {
    id: raw.id,
    name: raw.name,
    ...(aliases && aliases.length > 0 ? { aliases } : {}),
    kind: raw.kind as BodyKind,
    parentId: raw.parentId,
    naifId: raw.naifId,
    meanRadiusKm: raw.meanRadiusKm,
    gmKm3S2: raw.gmKm3S2,
    color,
    ...(provenance ? { provenance } : {}),
    ...(derivedFields && derivedFields.length > 0 ? { derivedFields } : {}),
    ...(fieldProvenance ? { fieldProvenance } : {}),
    equatorialRadiusKm: raw.equatorialRadiusKm,
    polarRadiusKm: raw.polarRadiusKm,
    massKg: raw.massKg,
    rotationPeriodHours: raw.rotationPeriodHours,
    rotationRetrograde: raw.rotationRetrograde,
    ...('orbitalPeriodDays' in raw && typeof raw.orbitalPeriodDays === 'number'
      ? { orbitalPeriodDays: raw.orbitalPeriodDays }
      : {}),
    sources: raw.sources,
    notes: raw.notes,
  };
}

/** 太陽、八大行星、月球（順序：太陽 → 由內而外 → 月球）。 */
export const BODY_CATALOG: readonly BodyCatalogEntry[] = Object.freeze(catalog.bodies.map(toEntry));

export const BODY_CATALOG_META = catalog._meta;

const BY_ID: ReadonlyMap<BodyId, BodyCatalogEntry> = new Map(BODY_CATALOG.map((b) => [b.id, b]));

/** 未知 id 回傳 undefined。 */
export function findCatalogEntry(bodyId: BodyId): BodyCatalogEntry | undefined {
  return BY_ID.get(bodyId);
}
