import { AU_KM, DEG_TO_RAD } from '../../core/units';
import { J2000_JD, DAYS_PER_JULIAN_CENTURY } from '../../core/time';
import { vec3, type Vec3 } from '../../core/vector';
import table from './data/jplTable1.json';

/**
 * Kepler 近似星曆（B，Phase 0 成果移植；參考實作，**不是**正式星曆）。
 * 資料：NASA/JPL「Approximate Positions of the Planets」Table 1（1800–2050），由
 * `tools/fetch-jpl-table1.mjs` 從官方頁面產生，不含手打數值。單位：a [au]、e 無因次、I/L/varpi/node [deg]，
 * 變化率為每儒略世紀。「earth」列是**地月質心**（EM Bary），不是地球本體。
 * 輸出：日心、ECLIPJ2000（平黃道與春分點 J2000）、km、時間引數 JD TDB。
 */
export type PlanetKey = 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';

export interface OrbitalElements {
  readonly a: number;
  readonly e: number;
  readonly I: number;
  readonly L: number;
  readonly varpi: number;
  readonly node: number;
}

export const PLANET_KEYS: readonly PlanetKey[] = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
export const ELEMENTS = table.elements as Record<PlanetKey, OrbitalElements>;
export const RATES = table.rates as Record<PlanetKey, OrbitalElements>;

export interface NominalError {
  readonly lonArcsec: number;
  readonly latArcsec: number;
  readonly distKm: number;
}

export const TABLE1_META = {
  source: table._source,
  retrievedAt: table._retrievedAt,
  validity: table._validity,
  nominalErrors: table.nominalErrors1800_2050 as Record<PlanetKey, NominalError>,
} as const;

export function isPlanetKey(id: string): id is PlanetKey {
  return (PLANET_KEYS as readonly string[]).includes(id);
}

/** Kepler 第三定律（太陽質量 ≫ 行星質量的近似）。 */
export const orbitalPeriodDays = (aAu: number): number => 365.25 * Math.pow(aAu, 1.5);

/** 以 Table 1 的 a 計算行星公轉週期（日）。 */
export const planetPeriodDays = (id: PlanetKey): number => orbitalPeriodDays(ELEMENTS[id].a);

/** 解 Kepler 方程式 E − e·sinE = M（弧度）。 */
export function solveKepler(meanAnomalyRad: number, e: number): number {
  const M = ((meanAnomalyRad + Math.PI) % (2 * Math.PI)) - Math.PI;
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 30; i++) {
    const dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

function elementsAt(el: OrbitalElements, rate: OrbitalElements | null, centuries: number): OrbitalElements {
  if (!rate) return el;
  return {
    a: el.a + rate.a * centuries,
    e: el.e + rate.e * centuries,
    I: el.I + rate.I * centuries,
    L: el.L + rate.L * centuries,
    varpi: el.varpi + rate.varpi * centuries,
    node: el.node + rate.node * centuries,
  };
}

/**
 * 日心 ECLIPJ2000 位置（km，float64）。
 * `rate` 為 null 時只用 J2000 要素與 Kepler 第三定律（僅供畫軌道線，不適合算位置）。
 */
export function eclipticPositionKm(el: OrbitalElements, rate: OrbitalElements | null, jdTdb: number): Vec3 {
  const days = jdTdb - J2000_JD;
  const e = elementsAt(el, rate, days / DAYS_PER_JULIAN_CENTURY);
  // 有速率時 L 已含長期平均運動項；否則退回 Kepler 第三定律。
  const nRadPerDay = rate ? 0 : (2 * Math.PI) / orbitalPeriodDays(e.a);
  const M = (e.L - e.varpi) * DEG_TO_RAD + nRadPerDay * days;
  const E = solveKepler(M, e.e);
  const xp = e.a * (Math.cos(E) - e.e);
  const yp = e.a * Math.sqrt(1 - e.e * e.e) * Math.sin(E);
  const w = (e.varpi - e.node) * DEG_TO_RAD;
  const Om = e.node * DEG_TO_RAD;
  const I = e.I * DEG_TO_RAD;
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(Om), sO = Math.sin(Om), cI = Math.cos(I), sI = Math.sin(I);
  const x = (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp;
  const y = (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp;
  const z = sw * sI * xp + cw * sI * yp;
  return vec3(x * AU_KM, y * AU_KM, z * AU_KM);
}

/** 行星（Table 1 列）日心 ECLIPJ2000 位置，含世紀速率。 */
export const planetEclipticKm = (id: PlanetKey, jdTdb: number): Vec3 => eclipticPositionKm(ELEMENTS[id], RATES[id], jdTdb);
