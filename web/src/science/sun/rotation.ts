/**
 * 太陽差動自轉（P1D-1，`approx`）。
 *
 * 模型：ω(φ) = A + B·sin²φ + C·sin⁴φ（deg/day，**恆星**自轉率，φ＝日面緯度）。
 * 預設係數為 Snodgrass & Ulrich (1990) 的光球 Doppler 特徵剖面（A=14.713、B=−2.396、C=−1.787；
 * 狀態 `verified`（原表換算之近似值），見 constants／sources）。**它是光球 Doppler 特徵的近似旋轉模型**，不是黑子、磁特徵或日冕的自轉；
 * 其他示蹤物的係數不同，且本模型不含自轉率隨週期的變化。
 *
 * 經度約定：本檔的「自轉經度」λ 沿自轉方向增加（與 P1B 的物件座標一致：繞自轉軸正向旋轉時 λ 增加）。
 * 領先（leading）黑子在自轉方向的前方＝λ 較大者。此約定與 Carrington 經度的對應關係**待查證**，故不宣稱等同。
 */
import {
  ROTATION_A_DEG_PER_DAY,
  ROTATION_B_DEG_PER_DAY,
  ROTATION_C_DEG_PER_DAY,
} from './constants';
import { DEG_TO_RAD, wrapLongitudeDeg } from '../vec';

export interface RotationProfile {
  readonly aDegPerDay: number;
  readonly bDegPerDay: number;
  readonly cDegPerDay: number;
}

export const SNODGRASS_ULRICH_1990_DOPPLER: RotationProfile = {
  aDegPerDay: ROTATION_A_DEG_PER_DAY.value,
  bDegPerDay: ROTATION_B_DEG_PER_DAY.value,
  cDegPerDay: ROTATION_C_DEG_PER_DAY.value,
};

function checkLat(latDeg: number): void {
  if (!Number.isFinite(latDeg) || Math.abs(latDeg) > 90) throw new RangeError(`緯度需在 [−90, 90] 度：${latDeg}`);
}

/** 緯度 φ 的恆星自轉率（deg/day）。南北對稱。 */
export function siderealRateDegPerDay(latDeg: number, profile: RotationProfile = SNODGRASS_ULRICH_1990_DOPPLER): number {
  checkLat(latDeg);
  const s2 = Math.sin(latDeg * DEG_TO_RAD) ** 2;
  if (![profile.aDegPerDay, profile.bDegPerDay, profile.cDegPerDay].every(Number.isFinite)) throw new RangeError('自轉係數需為有限值');
  const rate = profile.aDegPerDay + profile.bDegPerDay * s2 + profile.cDegPerDay * s2 * s2;
  if (!Number.isFinite(rate)) throw new RangeError('自轉率超出有限數值範圍');
  return rate;
}

/** 恆星自轉週期（天）＝360／ω。速率非正（係數不合理）時丟錯。 */
export function siderealPeriodDays(latDeg: number, profile: RotationProfile = SNODGRASS_ULRICH_1990_DOPPLER): number {
  const w = siderealRateDegPerDay(latDeg, profile);
  if (!(w > 0)) throw new RangeError(`自轉率需為正：${w} deg/day`);
  return 360 / w;
}

/** 經過 `days` 天後的經度，包到 (−180, 180]。
 * frameRateDegPerDay=0（預設）表示相對固定慣性方向；若座標本身自轉（SUN_BODY），必須傳入該座標的恆星自轉率，避免重複自轉。
 */
export function advanceLongitudeDeg(
  lon0Deg: number,
  latDeg: number,
  days: number,
  profile: RotationProfile = SNODGRASS_ULRICH_1990_DOPPLER,
  frameRateDegPerDay = 0,
): number {
  if (![lon0Deg, days, frameRateDegPerDay].every(Number.isFinite)) throw new RangeError('經度、天數與參考系速率需為有限值');
  const deltaDeg = (siderealRateDegPerDay(latDeg, profile) - frameRateDegPerDay) * days;
  if (!Number.isFinite(deltaDeg)) throw new RangeError('經度增量超出有限數值範圍');
  return wrapLongitudeDeg(wrapLongitudeDeg(lon0Deg) + wrapLongitudeDeg(deltaDeg));
}

/**
 * 相對赤道的差動剪切（度）：緯度 φ 的特徵相對赤道特徵在 `days` 天後落後的經度量（≥ 0 表示較慢）。
 * 教學互動「差動自轉」用：同一條經線上的點隨時間被拉開。
 */
export function shearLagDeg(latDeg: number, days: number, profile: RotationProfile = SNODGRASS_ULRICH_1990_DOPPLER): number {
  if (!Number.isFinite(days)) throw new RangeError('天數需為有限值');
  const lagDeg = (siderealRateDegPerDay(0, profile) - siderealRateDegPerDay(latDeg, profile)) * days;
  if (!Number.isFinite(lagDeg)) throw new RangeError('剪切量超出有限數值範圍');
  return lagDeg;
}
