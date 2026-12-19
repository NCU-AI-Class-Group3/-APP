/**
 * CME 行星際傳播：Drag-Based Model（Vršnak et al. 2013；SL-M8）。資料層級：`approx`。
 *
 *   dv/dt = −γ (v − w) |v − w|        γ：阻力參數（km⁻¹），w：背景太陽風速（km/s），皆為常數
 * 解析解（s = sign(v0 − w)）：
 *   v(t) = w + (v0 − w)/(1 + s γ (v0 − w) t)
 *   r(t) = r0 + w t + (s/γ) ln(1 + s γ (v0 − w) t)
 * 限制：一維、常數 γ 與 w、不含 CME 膨脹／偏轉／交互作用；到達時間誤差在實務上常達 ±10 小時量級。
 * 這是教學用簡化模型，**不是研究級即時預報**；輸出不得用來推定 Kp／Dst／G 等級（磁暴強度主要取決於 IMF Bz，
 * 本模型不含磁場）。
 */
import { PHYSICS, requireFinite } from '../physics';

export interface DbmInput {
  /** 起始日心距離（R☉），常取 20。 */
  readonly r0Rsun: number;
  /** 起始速度（km/s）。 */
  readonly v0KmS: number;
  /** 背景太陽風速 w（km/s）。 */
  readonly windKmS: number;
  /** 阻力參數 γ（km⁻¹），典型 0.2–2 ×10⁻⁷。 */
  readonly gammaPerKm: number;
}

const RSUN_KM = PHYSICS.rSunM / 1e3;
const AU_KM = PHYSICS.auM / 1e3;

function check(i: DbmInput): void {
  requireFinite(i.r0Rsun, 'r0Rsun', 1, 215);
  requireFinite(i.v0KmS, 'v0KmS', 50, 5000);
  requireFinite(i.windKmS, 'windKmS', 100, 1500);
  requireFinite(i.gammaPerKm, 'gammaPerKm', 1e-9, 1e-5);
}

export function dbmSpeedKmS(i: DbmInput, tS: number): number {
  check(i);
  requireFinite(tS, 'tS', 0, 1e8);
  const dv = i.v0KmS - i.windKmS;
  return i.windKmS + dv / (1 + i.gammaPerKm * Math.abs(dv) * tS);
}

/** 日心距離（km）。 */
export function dbmDistanceKm(i: DbmInput, tS: number): number {
  check(i);
  requireFinite(tS, 'tS', 0, 1e8);
  const dv = i.v0KmS - i.windKmS;
  const s = dv >= 0 ? 1 : -1;
  return i.r0Rsun * RSUN_KM + i.windKmS * tS + (s / i.gammaPerKm) * Math.log(1 + i.gammaPerKm * Math.abs(dv) * tS);
}

export interface DbmArrival {
  readonly transitS: number;
  readonly arrivalSpeedKmS: number;
}

/** 抵達指定日心距離（預設 1 AU）的傳播時間與到達速度；二分法求根（r(t) 單調遞增）。 */
export function dbmArrival(i: DbmInput, targetKm: number = AU_KM): DbmArrival {
  check(i);
  requireFinite(targetKm, 'targetKm', i.r0Rsun * RSUN_KM, 1e10);
  let lo = 0;
  let hi = 3600;
  while (dbmDistanceKm(i, hi) < targetKm) {
    hi *= 2;
    if (hi > 1e8) throw new RangeError('DBM：在時間上限內未抵達目標距離');
  }
  for (let k = 0; k < 100; k += 1) {
    const mid = 0.5 * (lo + hi);
    if (dbmDistanceKm(i, mid) < targetKm) lo = mid;
    else hi = mid;
  }
  const transitS = 0.5 * (lo + hi);
  return { transitS, arrivalSpeedKmS: dbmSpeedKmS(i, transitS) };
}

export const DBM_UNITS = { RSUN_KM, AU_KM } as const;
