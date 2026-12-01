// DRAFT 0.1 — 與 celestial-body.schema.json / ephemeris-state.schema.json 對應的 TypeScript 介面。
// 狀態：提案，待 A 確認後再搬入共同 repo 的共用型別目錄；C 不自行修改 A 的共用型別。

export type PrecisionClass =
  | "high_precision_ephemeris" // JPL DE / Horizons / SPICE
  | "catalog_value"            // 官方目錄量測值（NAIF PCK、Exoplanet Archive…）
  | "derived"                  // 由其他值計算（例：mass = GM/G）
  | "approximate_model"        // 近似 Kepler 軌道，只能用於展示
  | "display_only";            // 純視覺，無科學意義

export type Unit =
  | "kg" | "km" | "km^3/s^2" | "m/s^2" | "d" | "h" | "s" | "K"
  | "pc" | "ly" | "au" | "deg" | "M_earth" | "R_earth";

export interface Quantity {
  value: number;
  unit: Unit;
  uncertainty_plus?: number | null;
  uncertainty_minus?: number | null;
  source_ref: string;          // -> SourceRef.id
  precision_class?: PrecisionClass;
  method?: string;             // derived 值的公式
}

export interface SourceRef {
  id: string;
  title: string;
  publisher: string;
  url: string;
  version?: string;
  retrieved_at: string;        // ISO-8601
  license: string;
  attribution?: string;
  citation?: string;
}

export interface Epoch {
  jd_tdb: number;              // 標準曆元
  utc_iso: string;
  jd_utc?: number;
  jd_tt?: number;
}

export type Vec3 = [number, number, number];

export interface EphemerisState {
  body_id: string;
  center_id: string;           // "sun" | "ssb" | parent id
  frame: "ICRF" | "ECLIPJ2000";
  epoch: Epoch;
  position_km: Vec3;           // 科學座標：km，永不預先縮放
  velocity_km_s: Vec3;
  aberration?: "geometric" | "astrometric" | "apparent";
  precision_class: "high_precision_ephemeris" | "approximate_model";
  expected_error_km?: number | null;
  source_ref: string;
  stale?: boolean;
}

export interface Orbit {
  model: "keplerian_mean_elements" | "osculating_elements" | "catalog_elements";
  center_id: string;
  frame: "ECLIPJ2000" | "ICRF" | "SKY_PLANE";
  epoch_jd_tdb?: number | null;
  semi_major_axis?: Quantity;
  eccentricity?: number | null;
  inclination?: Quantity;
  longitude_ascending_node?: Quantity;
  longitude_perihelion?: Quantity;
  mean_longitude?: Quantity;
  orbital_period_sidereal?: Quantity;
  rates_per_century?: Record<string, number>;
  valid_jd_tdb_range?: [number, number];
  source_ref: string;
  precision_class?: PrecisionClass;
}

export interface MediaAsset {
  kind: "albedo" | "normal" | "bump" | "night_lights" | "clouds" | "dem" | "landmarks";
  url: string;
  resolution?: string;
  license: string;
  license_verified: boolean;   // false = 尚未確認授權，不得進正式產品
  attribution?: string;
}

export interface CelestialBody {
  schema_version: "0.1.0-draft";
  id: string;                  // "earth", "moon", "exoplanet:trappist-1-e"
  external_ids?: {
    naif_id?: number;
    horizons_command?: string;
    exoplanet_archive_pl_name?: string;
    gaia_dr3_source_id?: string; // string：超過 2^53
    wikidata?: string;
  };
  names: { en: string; zh_TW: string; aliases?: string[] };
  category: "star" | "planet" | "dwarf_planet" | "moon" | "exoplanet" | "asteroid" | "comet" | "spacecraft" | "barycenter";
  subcategory?: "terrestrial" | "gas_giant" | "ice_giant" | "main_sequence_star" | "unknown" | null;
  system_id: string;
  parent_id: string | null;
  physical: {
    mass?: Quantity;
    gm?: Quantity;
    radius_mean?: Quantity;
    radius_equatorial?: Quantity;
    radius_polar?: Quantity;
    surface_gravity?: Quantity;
    rotation_period_sidereal?: Quantity;
    rotation_retrograde?: boolean;
    equilibrium_temperature?: Quantity;
  };
  orbit?: Orbit;
  state?: EphemerisState;
  star_system?: {
    host_name?: string;
    distance?: Quantity;
    ra_deg?: number;
    dec_deg?: number;
    discovery_method?: string;
    discovery_year?: number;
  };
  media?: { textures?: MediaAsset[]; terrain?: MediaAsset[] };
  sources: SourceRef[];
  quality: { precision_class: PrecisionClass; missing_fields?: string[]; notes?: string[] };
  updated_at: string;
}
