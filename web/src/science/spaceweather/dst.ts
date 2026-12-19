/**
 * 環電流與 Dst 指數的經驗注入—衰減模型（O'Brien & McPherron 2000；Burton et al. 1975 形式）。
 *
 *   dDst* / dt = Q(VBs) − Dst* / τ(VBs)
 *   Q   = −4.4 (VBs − 0.49)   [nT/h]，VBs > 0.49 mV/m；否則 0
 *   τ   = 2.40 exp(9.74 / (4.69 + VBs))   [h]
 *   Dst = Dst* + 7.26 √P_dyn − 11        [nT；P_dyn 單位 nPa]
 *
 * VBs = v · B_s：太陽風速率乘以 IMF 南向分量（B_s = max(0, −B_z)），1 km/s · 1 nT = 10⁻³ mV/m。
 *
 * 層級：approx（由逐時觀測統計擬合的經驗模型）。來源狀態 secondary：係數由引用該模型的後續論文核對，
 * 本輪未取得 2000 年原文。
 *
 * 限制（UI 必須呈現）：
 * - 這是教學用的指數反應模型，不是預報；輸入是使用者假設的太陽風，不是觀測。
 * - 只描述環電流的統計平均反應；不含次暴、尾電流、磁層預處理等效應，超級磁暴會低估或高估。
 * - 模型說明：決定磁暴強度的是「南向磁場 × 速度」與其持續時間，不是 CME 速度本身。
 */
import { requireFinite } from '../physics';
import { dynamicPressureNPa } from '../heliosphere/parker';

export const DST_INJECTION_THRESHOLD_MV_PER_M = 0.49;

/** 太陽風電場的重聯有效分量 VBs（mV/m）。北向 IMF（B_z ≥ 0）為 0。 */
export function vbsMvPerM(speedKmS: number, bzNt: number): number {
  requireFinite(speedKmS, 'speedKmS', 0, 5000);
  requireFinite(bzNt, 'bzNt', -500, 500);
  return speedKmS * Math.max(0, -bzNt) * 1e-3;
}

/** 環電流注入率 Q（nT/h，≤ 0）。 */
export function injectionNtPerH(vbs: number): number {
  requireFinite(vbs, 'vbs', 0);
  return vbs > DST_INJECTION_THRESHOLD_MV_PER_M ? -4.4 * (vbs - DST_INJECTION_THRESHOLD_MV_PER_M) : 0;
}

/** 環電流衰減時間 τ（h）：VBs = 0 時約 19.2 h，強驅動時趨近 2.4 h。 */
export function decayTimeH(vbs: number): number {
  requireFinite(vbs, 'vbs', 0);
  return 2.4 * Math.exp(9.74 / (4.69 + vbs));
}

/** 壓力修正：Dst = Dst* + 7.26 √P − 11（nT）。 */
export function dstFromPressureCorrected(dstStarNt: number, dynamicPressureNPaValue: number): number {
  requireFinite(dstStarNt, 'dstStarNt');
  requireFinite(dynamicPressureNPaValue, 'dynamicPressureNPa', 0);
  return dstStarNt + 7.26 * Math.sqrt(dynamicPressureNPaValue) - 11;
}

/** 固定驅動下的平衡值 Dst*_∞ = Q τ（nT）。 */
export function steadyStateDstStarNt(vbs: number): number {
  return injectionNtPerH(vbs) * decayTimeH(vbs);
}

export interface SolarWindSample {
  readonly speedKmS: number;
  readonly bzNt: number;
  readonly densityCm3: number;
}

export interface DstSeries {
  /** 時間（h），長度 = 步數 + 1。 */
  readonly timeH: readonly number[];
  readonly dstStarNt: readonly number[];
  readonly dstNt: readonly number[];
  readonly vbsMvPerM: readonly number[];
  readonly minDstNt: number;
  readonly minDstTimeH: number;
}

/**
 * 以 RK4 積分 Dst*（驅動在每一步內視為常數）。`driver(tH)` 回傳該時刻的太陽風。
 * `dtH` 預設 0.1 h；τ 最小 2.4 h，步長遠小於衰減時間。
 */
export function integrateDst(driver: (timeH: number) => SolarWindSample, durationH: number, initialDstStarNt = 0, dtH = 0.1): DstSeries {
  requireFinite(durationH, 'durationH', 0, 24 * 60);
  requireFinite(dtH, 'dtH', 1e-3, 1);
  requireFinite(initialDstStarNt, 'initialDstStarNt', -5000, 500);
  const steps = Math.ceil(durationH / dtH);
  const timeH: number[] = [];
  const star: number[] = [];
  const dst: number[] = [];
  const vbsOut: number[] = [];
  let y = initialDstStarNt;
  let minDst = Infinity;
  let minT = 0;
  for (let i = 0; i <= steps; i += 1) {
    const t = i * dtH;
    const sw = driver(t);
    const vbs = vbsMvPerM(sw.speedKmS, sw.bzNt);
    const d = dstFromPressureCorrected(y, dynamicPressureNPa(sw.densityCm3, sw.speedKmS));
    timeH.push(t);
    star.push(y);
    dst.push(d);
    vbsOut.push(vbs);
    if (d < minDst) {
      minDst = d;
      minT = t;
    }
    const q = injectionNtPerH(vbs);
    const tau = decayTimeH(vbs);
    const f = (v: number): number => q - v / tau;
    const k1 = f(y);
    const k2 = f(y + 0.5 * dtH * k1);
    const k3 = f(y + 0.5 * dtH * k2);
    const k4 = f(y + dtH * k3);
    y += (dtH / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
  }
  return { timeH, dstStarNt: star, dstNt: dst, vbsMvPerM: vbsOut, minDstNt: minDst, minDstTimeH: minT };
}

/** 教學情境：背景太陽風中插入一段南向 IMF（CME 磁雲或鞘區的簡化）。 */
export function southwardIntervalDriver(p: { quietSpeedKmS: number; stormSpeedKmS: number; bzNt: number; densityCm3: number; startH: number; durationH: number }): (timeH: number) => SolarWindSample {
  return (t) => {
    const on = t >= p.startH && t < p.startH + p.durationH;
    return { speedKmS: on ? p.stormSpeedKmS : p.quietSpeedKmS, bzNt: on ? p.bzNt : 0, densityCm3: p.densityCm3 };
  };
}
