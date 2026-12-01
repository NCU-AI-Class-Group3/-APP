import type { EphemerisProvider } from '../contracts/ephemeris';
import type { CelestialBody, DataPrecision, DataProvenance, StateVector } from '../core/types';
import { kmToAu } from '../core/units';
import { distance, length } from '../core/vector';

export const NO_DATA = '暫無資料';

/** 以通用的 kind 對照表顯示類型；未知 kind 直接顯示原字串（為恆星、系外行星等未來類型預留）。 */
const KIND_ZH: Readonly<Record<string, string>> = {
  star: '恆星',
  planet: '行星',
  'dwarf-planet': '矮行星',
  moon: '衛星',
  asteroid: '小行星',
  comet: '彗星',
  spacecraft: '太空船',
};
export const kindLabel = (kind: string): string => KIND_ZH[kind] ?? kind;

/** 標準重力常數 G（CODATA 2018：6.67430e-11 m³ kg⁻¹ s⁻²）換算為 km³ kg⁻¹ s⁻²。僅用於由 GM 推導質量。 */
const G_KM3_KG_S2 = 6.6743e-20;

export interface InfoField {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  /** 補充說明（推導方式、方向等）。 */
  readonly note?: string;
}

const fmt = (n: number, digits = 1): string => n.toLocaleString('en-US', { maximumFractionDigits: digits });
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 讀取契約外的延伸欄位（C 的目錄目前放在 provider 回傳物件上）；型別不符一律視為缺值，不以 0 代替。 */
function extra(body: CelestialBody, key: string): unknown {
  return (body as unknown as Record<string, unknown>)[key];
}

export function massKg(body: CelestialBody): { value: number; derived: boolean } | null {
  const m = extra(body, 'massKg');
  if (isNum(m) && m > 0) return { value: m, derived: true };
  if (isNum(body.gmKm3S2) && body.gmKm3S2 > 0) return { value: body.gmKm3S2 / G_KM3_KG_S2, derived: true };
  return null;
}

export function rotationInfo(body: CelestialBody): { hours: number; retrograde: boolean } | null {
  const h = body.rotationPeriodHours;
  if (!isNum(h) || h === 0) return null;
  const retro = h < 0 || extra(body, 'rotationRetrograde') === true;
  return { hours: Math.abs(h), retrograde: retro };
}

function safeName(provider: EphemerisProvider, id: string): string {
  try {
    return provider.getBody(id).name.zhTW;
  } catch {
    return id;
  }
}

/** 資訊面板欄位。所有缺值一律顯示「暫無資料」，不填入假數值。 */
export function buildFields(provider: EphemerisProvider, body: CelestialBody, state: StateVector | null, jdTdb: number): InfoField[] {
  const f: InfoField[] = [];
  f.push({ key: 'kind', label: '類型', value: kindLabel(body.kind) });
  f.push({ key: 'parent', label: '母天體', value: body.parentId ? safeName(provider, body.parentId) : '—' });
  f.push({ key: 'radius', label: '平均半徑', value: isNum(body.meanRadiusKm) ? `${fmt(body.meanRadiusKm)} km` : NO_DATA });

  const mass = massKg(body);
  f.push({
    key: 'mass',
    label: '質量',
    value: mass ? `${mass.value.toExponential(3)} kg` : NO_DATA,
    ...(mass ? { note: '由 GM／G 推導（derived）' } : {}),
  });

  const rot = rotationInfo(body);
  f.push({
    key: 'rotation',
    label: '自轉週期',
    value: rot ? `${fmt(rot.hours, 2)} 小時` : NO_DATA,
    ...(rot?.retrograde ? { note: '逆行自轉' } : {}),
  });
  f.push({
    key: 'orbit',
    label: '公轉週期',
    value: isNum(body.orbitalPeriodDays) ? `${fmt(body.orbitalPeriodDays, 2)} 日` : NO_DATA,
    ...(isNum(body.orbitalPeriodDays) ? { note: body.parentId && body.parentId !== 'sun' ? `繞 ${safeName(provider, body.parentId)}` : '恆星週期' } : {}),
  });

  if (state) {
    f.push({ key: 'dist-sun', label: '即時距離（太陽）', value: `${kmToAu(length(state.positionKm)).toFixed(4)} AU（${fmt(length(state.positionKm), 0)} km）` });
    if (body.parentId && body.parentId !== 'sun') {
      try {
        const p = provider.getState(body.parentId, jdTdb);
        f.push({ key: 'dist-parent', label: `即時距離（${safeName(provider, body.parentId)}）`, value: `${fmt(distance(state.positionKm, p.positionKm), 0)} km` });
      } catch {
        f.push({ key: 'dist-parent', label: '即時距離（母天體）', value: NO_DATA });
      }
    }
  } else {
    f.push({ key: 'dist-sun', label: '即時距離（太陽）', value: NO_DATA });
  }
  return f;
}

const PROVENANCE_ZH: Record<DataProvenance, string> = {
  measured: '觀測／量測值',
  catalog: '官方目錄／常數檔',
  derived: '由其他數值推導',
  'ephemeris-high': '高精度星曆',
  'ephemeris-approx': '近似星曆模型',
  illustrative: '示意值',
  mock: 'Mock 測試資料',
};
export const provenanceLabel = (p: DataProvenance | undefined): string => (p ? PROVENANCE_ZH[p] : NO_DATA);

const UNIT_ZH: Record<DataPrecision['unit'], string> = { km: 'km', arcsec: '角秒', percent: '%', s: '秒' };

/** 定量精度必須附比較基準（契約規定）；沒有就顯示「暫無資料」。 */
export function precisionText(p: DataPrecision | undefined): string {
  if (!p) return NO_DATA;
  return `${p.statistic === 'max' ? '最大' : '典型'}誤差 ${fmt(p.uncertainty, 3)} ${UNIT_ZH[p.unit]}（${p.basis}）`;
}
