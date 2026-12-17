/**
 * 太陽活動週期相位與 Hale 週期奇偶（P1D-1，`approx`）。
 *
 * 近似：把每個週期視為**等長**（預設 MEAN_CYCLE_LENGTH_YEARS，pending），自第 25 週期起點往前後外推編號。
 * 真實週期長度不一，這只是教學近似；**不預測下一週期強度**（CURRICULUM M3 驗收）。
 */
import {
  CYCLE_25_NUMBER,
  CYCLE_25_START_JD,
  MEAN_CYCLE_LENGTH_YEARS,
  SPORER_LAT_END_DEG,
  SPORER_LAT_START_DEG,
} from './constants';

const DAYS_PER_JULIAN_YEAR = 365.25;

export interface CycleAnchor {
  readonly cycleNumber: number;
  readonly startJd: number;
  readonly lengthDays: number;
}

export const DEFAULT_CYCLE_ANCHOR: CycleAnchor = {
  cycleNumber: CYCLE_25_NUMBER.value,
  startJd: CYCLE_25_START_JD.value,
  lengthDays: MEAN_CYCLE_LENGTH_YEARS.value * DAYS_PER_JULIAN_YEAR,
};

export interface CycleState {
  readonly cycleNumber: number;
  /** 0（起點）… <1（終點）。 */
  readonly phase: number;
  /** Hale 極性循環：偶數週期 → 'even'。 */
  readonly parity: 'even' | 'odd';
}

export function cycleState(jd: number, anchor: CycleAnchor = DEFAULT_CYCLE_ANCHOR): CycleState {
  if (!Number.isFinite(jd)) throw new RangeError('jd 需為有限值');
  if (!Number.isFinite(anchor.startJd) || !Number.isFinite(anchor.lengthDays) || !(anchor.lengthDays > 0) || !Number.isSafeInteger(anchor.cycleNumber)) throw new RangeError('週期基準不合法');
  const k = Math.floor((jd - anchor.startJd) / anchor.lengthDays);
  const phase = (jd - anchor.startJd) / anchor.lengthDays - k;
  const cycleNumber = anchor.cycleNumber + k;
  if (!Number.isSafeInteger(cycleNumber) || !(phase >= 0 && phase < 1)) throw new RangeError('週期超出數值範圍');
  return { cycleNumber, phase, parity: Math.abs(cycleNumber) % 2 === 0 ? 'even' : 'odd' };
}

/**
 * Spörer 定律（蝴蝶圖）：黑子帶平均緯度（絕對值，度）隨週期相位由 `SPORER_LAT_START_DEG` 線性漂移到 `SPORER_LAT_END_DEG`。
 * 兩端數值為講義趨勢（pending）；真實漂移非線性且兩半球可不對稱。
 */
export function sporerMeanLatitudeDeg(phase: number): number {
  if (!Number.isFinite(phase)) throw new RangeError('phase 需為有限值');
  const p = Math.min(1, Math.max(0, phase));
  return SPORER_LAT_START_DEG.value + (SPORER_LAT_END_DEG.value - SPORER_LAT_START_DEG.value) * p;
}
