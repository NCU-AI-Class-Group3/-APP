import type { CelestialBody } from '../core/types';
import { ROTATION_PERIOD_HOURS } from './bodyAppearance';
import { isPlanetKey, planetPeriodDays } from './ephemerisReference/kepler';

/**
 * 從 Provider 回傳的天體物件讀取「共用型別沒有、但 C 的正式目錄有」的選填欄位（B）。
 * 不 import C 的模組、不依賴它的型別：以結構型別逐欄位檢查（Issue #8 定案前的過渡做法）。
 * 讀不到時才退回 B 的展示用暫代值（見下方 `source` 欄位，UI／文件可據此標示來源）。
 */
export interface BodyExtras {
  /** 恆星自轉週期（小時，正值）。 */
  readonly rotationPeriodHours?: number;
  readonly rotationRetrograde?: boolean;
  /** 兩體近似的公轉週期（日）。 */
  readonly orbitalPeriodDays?: number;
  readonly equatorialRadiusKm?: number;
}

export type ExtrasSource = 'provider' | 'fallback' | 'none';

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

export function readBodyExtras(body: CelestialBody): BodyExtras {
  const o = body as unknown as Record<string, unknown>;
  const retro = o['rotationRetrograde'];
  return {
    rotationPeriodHours: num(o['rotationPeriodHours']),
    rotationRetrograde: typeof retro === 'boolean' ? retro : undefined,
    orbitalPeriodDays: num(o['orbitalPeriodDays']),
    equatorialRadiusKm: num(o['equatorialRadiusKm']),
  };
}

/** 自轉：週期（小時，負值＝逆行）與來源。Provider 優先，其次 B 的暫代值（未核對）。 */
export function rotationPeriodSigned(body: CelestialBody): { readonly hours: number; readonly source: ExtrasSource } | null {
  const e = readBodyExtras(body);
  if (e.rotationPeriodHours !== undefined) return { hours: e.rotationRetrograde ? -e.rotationPeriodHours : e.rotationPeriodHours, source: 'provider' };
  const fb = ROTATION_PERIOD_HOURS[body.id];
  return fb === undefined ? null : { hours: fb, source: 'fallback' };
}

/** 繞自轉軸的旋轉角（rad）；無資料回傳 0。 */
export function rotationAngleFor(body: CelestialBody, jdTdb: number): number {
  const r = rotationPeriodSigned(body);
  if (!r) return 0;
  const turns = (jdTdb * 24) / r.hours;
  return (turns - Math.floor(turns)) * 2 * Math.PI;
}

/** 公轉週期（日）：Provider 優先；其次 JPL Table 1 的 a（僅八大行星）；否則 null＝不畫軌道線。 */
export function orbitPeriodFor(body: CelestialBody): { readonly days: number; readonly source: ExtrasSource } | null {
  const e = readBodyExtras(body);
  if (e.orbitalPeriodDays !== undefined) return { days: e.orbitalPeriodDays, source: 'provider' };
  return isPlanetKey(body.id) ? { days: planetPeriodDays(body.id), source: 'fallback' } : null;
}
