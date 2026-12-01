import type { EphemerisProvider, JdTdbRange } from '../contracts/ephemeris';
import { julianDateTdbToDate } from '../core/time';
import type { BodyId } from '../core/types';

/**
 * 星曆來源的「如實標示」（負責人：D）。UI 不寫死「Mock」或「NASA」：
 * 一律由 provider 的 `provenance`／`id`／`coverage()` 決定，缺少時退回 id 對照表，仍未知則標示「來源未標示」。
 */
export type ProfileTone = 'mock' | 'engine' | 'high' | 'illustrative' | 'unknown';

export interface ProviderProfile {
  readonly tone: ProfileTone;
  /** 徽章短文字。 */
  readonly badge: string;
  /** 完整說明。 */
  readonly detail: string;
  /** 是否為開發用 Mock（不得當作科學資料）。 */
  readonly isMock: boolean;
}

/** C 以 Horizons 實際驗證的區間 1850-01-01 ～ 2150-01-01（TDB）；見 ephemeris/astronomyEngineProvider.ts。僅在 provider 未提供 coverage() 時使用。 */
const ENGINE_VALIDATED: JdTdbRange = { fromJdTdb: 2_396_758.5, toJdTdb: 2_506_331.5 };

export function profileOf(provider: EphemerisProvider): ProviderProfile {
  const prov = provider.provenance;
  if (prov === 'mock' || (prov === undefined && provider.id.startsWith('mock'))) {
    return { tone: 'mock', badge: 'Mock 測試資料', detail: '開發用假資料（簡化圓軌道），不是科學資料。', isMock: true };
  }
  if (provider.id === 'astronomy-engine' || prov === 'ephemeris-approx') {
    return {
      tone: 'engine',
      badge: 'Astronomy Engine 星曆',
      detail: '位置由 astronomy-engine 演算法計算，並非 NASA 即時觀測資料；與 JPL Horizons 的比對與驗證區間見資料來源說明。',
      isMock: false,
    };
  }
  if (prov === 'ephemeris-high') {
    return { tone: 'high', badge: '高精度星曆', detail: '來自高精度星曆（如 JPL Horizons／DE440）。', isMock: false };
  }
  if (prov === 'illustrative') {
    return { tone: 'illustrative', badge: '示意軌道', detail: '示意用軌道，不是觀測或高精度星曆資料。', isMock: false };
  }
  return { tone: 'unknown', badge: '星曆來源未標示', detail: `星曆提供者「${provider.id}」未標示資料來源類型。`, isMock: false };
}

/** 有效範圍：優先用 provider.coverage()；僅 astronomy-engine 退回已知驗證區間。null = 無限制／未知。 */
export function coverageOf(provider: EphemerisProvider, bodyId: BodyId): JdTdbRange | null {
  if (provider.coverage) {
    try {
      return provider.coverage(bodyId);
    } catch {
      return null;
    }
  }
  return provider.id === 'astronomy-engine' ? ENGINE_VALIDATED : null;
}

export interface RangeStatus {
  readonly inRange: boolean;
  readonly coverage: JdTdbRange | null;
}

/** 任一天體超出其有效範圍即視為超出（未驗證外推）。非有限的時間也視為超出。 */
export function rangeStatus(provider: EphemerisProvider, jdTdb: number): RangeStatus {
  if (!Number.isFinite(jdTdb)) return { inRange: false, coverage: null };
  for (const b of provider.listBodies()) {
    const cov = coverageOf(provider, b.id);
    if (cov && (jdTdb < cov.fromJdTdb || jdTdb > cov.toJdTdb)) return { inRange: false, coverage: cov };
  }
  return { inRange: true, coverage: coverageOf(provider, provider.listBodies()[0]?.id ?? '') };
}

/** 安全的 UTC 日期（YYYY-MM-DD）；無效時間回傳空字串，不擲錯。 */
export function safeIsoDate(jdTdb: number): string {
  if (!Number.isFinite(jdTdb)) return '';
  const d = julianDateTdbToDate(jdTdb);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

export function safeIsoMinute(jdTdb: number): string {
  if (!Number.isFinite(jdTdb)) return '';
  const d = julianDateTdbToDate(jdTdb);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 16).replace('T', ' ');
}

export function rangeText(r: JdTdbRange): string {
  // 邊界是 TDB 午夜，轉成 UTC 會落在前一天 23:58；顯示年份時加 1 小時容差。
  return `${safeIsoDate(r.fromJdTdb + 1 / 24).slice(0, 4)}–${safeIsoDate(r.toJdTdb + 1 / 24).slice(0, 4)} 年`;
}
