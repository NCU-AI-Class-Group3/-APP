import { create } from 'zustand';

/**
 * 世界層的「日地事件」物件（Batch E1／H；不依賴 three、不依賴實驗頁面）。
 *
 * 事件原本只存在「太空天氣」頁面的元件狀態裡，離開頁面就消失；助手、書籤與其他頁面都讀不到。
 * 現在它是世界狀態的一部分：
 * - 事件有固定的 `id` 與參數；改參數會換成新的 `id`（＝另一次實驗），並記入修訂序號 `rev`。
 * - 事件時間軸（0–70 動畫秒）由實驗時鐘驅動，離開頁面時把位置存在 `tS`，回來從同一刻接續；
 *   `startJdTdb` 記錄事件起點對應的世界時間（建立當下的模擬時刻），供書籤與助手標示。
 * - 對照實驗（A/B）：保留原情境 A，只改一個參數成為 B；`restore()` 回到 A。兩者共用時間軸、種子與量測位置。
 *
 * 參數與 `spacelab/sim/eventSim.ts` 的 `EventParams` 結構相同（這裡不 import 以免把模擬拉進首屏）。
 */
export interface WorldEventParams {
  readonly v0KmS: number;
  readonly windKmS: number;
  readonly gammaE7: number;
  readonly halfWidthDeg: number;
  readonly densityCm3: number;
  readonly bzNt: number;
}

export const DEFAULT_WORLD_EVENT: WorldEventParams = { v0KmS: 1200, windKmS: 400, gammaE7: 0.5, halfWidthDeg: 40, densityCm3: 20, bzNt: -12 };

/** 各參數的允許範圍（與實驗頁滑桿相同）；助手改參數前以此驗證。 */
export const EVENT_PARAM_LIMITS: Readonly<Record<keyof WorldEventParams, { min: number; max: number; step: number; unit: string; label: string }>> = {
  v0KmS: { min: 500, max: 2500, step: 50, unit: 'km/s', label: 'CME 初速' },
  windKmS: { min: 300, max: 700, step: 10, unit: 'km/s', label: '背景太陽風速率' },
  gammaE7: { min: 0.2, max: 2, step: 0.1, unit: '×10⁻⁷ km⁻¹', label: '阻力參數 γ' },
  halfWidthDeg: { min: 20, max: 60, step: 5, unit: '°', label: 'CME 半張角' },
  densityCm3: { min: 5, max: 40, step: 1, unit: 'cm⁻³', label: '抵達時數密度' },
  bzNt: { min: -25, max: 15, step: 1, unit: 'nT', label: 'IMF Bz' },
};

export type EventParamKey = keyof WorldEventParams;
export const isEventParamKey = (k: string): k is EventParamKey => Object.prototype.hasOwnProperty.call(EVENT_PARAM_LIMITS, k);

/** 驗證單一參數值；超出範圍或不是有限數回傳錯誤訊息。 */
export function checkEventParam(key: EventParamKey, value: number): string | null {
  const l = EVENT_PARAM_LIMITS[key];
  if (!Number.isFinite(value)) return `${l.label}必須是數字`;
  if (value < l.min || value > l.max) return `${l.label}的允許範圍是 ${l.min} 到 ${l.max} ${l.unit}（收到 ${value}）`;
  return null;
}

/**
 * 事件的來源與方向（從活動區啟動時才有）。CME 沿「噴發當下活動區的徑向」直線傳播（教學簡化：不偏轉、方向在慣性系中固定）；
 * 該方向與日地連線的夾角小於半張角才會掃過地球。沒有來源＝固定朝向地球的教學事件。
 */
export interface EventSource {
  readonly regionId: string;
  /** 噴發方向：場景座標軸（Three.js 世界軸向）的單位向量；只是方向，不是位置。 */
  readonly dirScene: readonly [number, number, number];
  /** 噴發方向與「太陽→地球」的夾角（度）。 */
  readonly earthAngleDeg: number;
  readonly hitsEarth: boolean;
}

export interface EventLive {
  readonly stage: string;
  readonly frontRsun: number | null;
  readonly speedKmS: number | null;
  readonly standoffRe: number;
  readonly activity: number;
  readonly synced: boolean;
}

export interface ComparisonRun {
  readonly label: string;
  readonly eventId: string;
  readonly params: WorldEventParams;
}

export interface EventComparison {
  readonly changedKey: EventParamKey;
  readonly a: ComparisonRun;
  readonly b: ComparisonRun;
  /** 目前畫面套用的是哪一組。 */
  readonly active: 'a' | 'b';
}

interface WorldEventState {
  readonly id: string;
  readonly rev: number;
  readonly params: WorldEventParams;
  /** 事件時間軸位置（動畫秒）；實驗頁開啟時約 5 Hz 更新，關閉時保留最後位置。 */
  readonly tS: number;
  readonly playing: boolean;
  /** 事件起點對應的世界時間（JD TDB）；尚未開啟過事件為 null。 */
  readonly startJdTdb: number | null;
  readonly earthDistanceRsun: number | null;
  readonly source: EventSource | null;
  readonly live: EventLive | null;
  /** 事件舞台是否開啟（開啟時 tS 由實驗時鐘驅動）。 */
  readonly active: boolean;
  readonly comparison: EventComparison | null;
  /** 參數改變後時間軸要從頭重播（手動改參數）還是保留同一刻（對照切換、還原）。 */
  readonly timePolicy: 'replay' | 'keep';
  setParams: (p: Partial<WorldEventParams>) => void;
  /** 建立對照：保留目前情境為 A，只改 `key` 成為 B 並套用 B。 */
  compare: (key: EventParamKey, value: number) => string | null;
  /** 在 A／B 之間切換畫面套用的情境（不建立新事件）。 */
  showRun: (which: 'a' | 'b') => void;
  /** 還原成對照前的原情境 A，並結束對照。 */
  restore: () => void;
  reset: () => void;
  sync: (p: Partial<Pick<WorldEventState, 'tS' | 'playing' | 'live' | 'earthDistanceRsun' | 'active' | 'startJdTdb' | 'source'>>) => void;
}

let seq = 0;
const newId = (): string => `evt-${Date.now().toString(36)}-${(seq += 1)}`;

const sameParams = (a: WorldEventParams, b: WorldEventParams): boolean =>
  (Object.keys(EVENT_PARAM_LIMITS) as EventParamKey[]).every((k) => a[k] === b[k]);

export const useWorldEvent = create<WorldEventState>()((set, get) => ({
  id: 'evt-default',
  rev: 0,
  params: DEFAULT_WORLD_EVENT,
  tS: 0,
  playing: false,
  startJdTdb: null,
  earthDistanceRsun: null,
  source: null,
  live: null,
  active: false,
  comparison: null,
  timePolicy: 'replay',
  setParams: (p) => {
    const cur = get();
    const params = { ...cur.params, ...p };
    if (sameParams(params, cur.params)) return;
    // 手動改參數＝新的實驗；進行中的對照不再成立
    set({ params, id: newId(), rev: cur.rev + 1, comparison: null, live: null, timePolicy: 'replay' });
  },
  compare: (key, value) => {
    const err = checkEventParam(key, value);
    if (err) return err;
    const cur = get();
    const base = cur.comparison ? cur.comparison.a : { label: '原情境', eventId: cur.id, params: cur.params };
    if (base.params[key] === value) return `${EVENT_PARAM_LIMITS[key].label}已經是 ${value} ${EVENT_PARAM_LIMITS[key].unit}，沒有可比較的差異`;
    const l = EVENT_PARAM_LIMITS[key];
    const b: ComparisonRun = { label: `${l.label} ${value > 0 && key === 'bzNt' ? '+' : ''}${value} ${l.unit}`, eventId: newId(), params: { ...base.params, [key]: value } };
    set({ comparison: { changedKey: key, a: base, b, active: 'b' }, params: b.params, id: b.eventId, rev: cur.rev + 1, live: null, timePolicy: 'keep' });
    return null;
  },
  showRun: (which) => {
    const cur = get();
    if (!cur.comparison || cur.comparison.active === which) return;
    const run = cur.comparison[which];
    set({ comparison: { ...cur.comparison, active: which }, params: run.params, id: run.eventId, rev: cur.rev + 1, live: null, timePolicy: 'keep' });
  },
  restore: () => {
    const cur = get();
    if (!cur.comparison) return;
    set({ params: cur.comparison.a.params, id: cur.comparison.a.eventId, comparison: null, rev: cur.rev + 1, live: null, timePolicy: 'keep' });
  },
  reset: () => set((s) => ({ params: DEFAULT_WORLD_EVENT, id: newId(), rev: s.rev + 1, comparison: null, tS: 0, live: null, timePolicy: 'replay' })),
  sync: (p) => set(p),
}));
