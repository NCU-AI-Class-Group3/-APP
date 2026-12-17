/**
 * 磁層頂與弓形震波（SL-M5）。
 *
 * - 磁層頂：Shue et al. (1998) 經驗模型（`approx`，經驗式）：r(θ) = r0 (2/(1+cosθ))^α
 *     r0 = [10.22 + 1.29 tanh(0.184 (Bz + 8.14))] · Dp^(−1/6.6)     （R_E；Bz nT、Dp nPa）
 *     α  = (0.58 − 0.007 Bz) · [1 + 0.024 ln Dp]
 *   θ 為與日地連線（+X）的夾角；軸對稱。適用範圍為原文擬合區間，極端條件屬外推。
 * - 弓形震波 standoff：Farris & Russell (1994) 比例式（`approx`）；震波外形以同型圓錐曲線表示（`concept`）。
 * - 壓力平衡估計（教學）：B²/2μ0 = k·ρv²（偶極、f＝2 壓縮因子的 Chapman–Ferraro 量級），僅供與 Shue 對照。
 *
 * 重要：偶極場（`dipole.ts`）、Shue 邊界與概念震波彼此**不具物理自洽性**（偶極場不因邊界而壓縮，
 * 邊界內外也沒有磁鞘場模型）；UI 必須標示。
 */
import { PHYSICS, requireFinite } from '../physics';

export interface ShueParams {
  readonly standoffRe: number;
  readonly alpha: number;
}

export function shue1998(bzNt: number, dynamicPressureNPa: number): ShueParams {
  requireFinite(bzNt, 'bzNt', -100, 100);
  requireFinite(dynamicPressureNPa, 'dynamicPressureNPa', 0.01, 200);
  const standoffRe = (10.22 + 1.29 * Math.tanh(0.184 * (bzNt + 8.14))) * dynamicPressureNPa ** (-1 / 6.6);
  const alpha = (0.58 - 0.007 * bzNt) * (1 + 0.024 * Math.log(dynamicPressureNPa));
  return { standoffRe, alpha };
}

/** Shue 磁層頂半徑 r(θ)（R_E）。θ ∈ [0, π)；θ→π 發散（開放磁尾），上限 179°。 */
export function magnetopauseRadiusRe(params: ShueParams, thetaRad: number): number {
  requireFinite(thetaRad, 'thetaRad', 0, (179 * Math.PI) / 180);
  return params.standoffRe * (2 / (1 + Math.cos(thetaRad))) ** params.alpha;
}

/**
 * 弓形震波日下點距離（R_E）：r_bs = r_mp · [1 + 1.1 ((γ−1)M² + 2)/((γ+1)(M² − 1))]。
 * `mach` 為上游磁聲馬赫數（> 1）；γ 預設 5/3。
 */
export function bowShockStandoffRe(magnetopauseStandoffRe: number, mach: number, gamma = 5 / 3): number {
  requireFinite(magnetopauseStandoffRe, 'magnetopauseStandoffRe', 1, 100);
  requireFinite(mach, 'mach', 1.05, 100);
  requireFinite(gamma, 'gamma', 1.01, 3);
  const m2 = mach * mach;
  return magnetopauseStandoffRe * (1 + (1.1 * ((gamma - 1) * m2 + 2)) / ((gamma + 1) * (m2 - 1)));
}

/** 概念弓形震波外形（`concept`）：r(θ) = r_bs · (2/(1+cosθ))^α_bs，α_bs 預設 0.78（僅為視覺上較磁層頂張開）。 */
export function bowShockRadiusRe(standoffRe: number, thetaRad: number, flare = 0.78): number {
  requireFinite(thetaRad, 'thetaRad', 0, (175 * Math.PI) / 180);
  return standoffRe * (2 / (1 + Math.cos(thetaRad))) ** flare;
}

/**
 * 壓力平衡的日下點距離估計（R_E，教學量級）：(f·B_E/r³)²/(2μ0) = κ·P_dyn，
 * f＝2（平面邊界使磁場加倍的 Chapman–Ferraro 理想化）、κ＝1 → r = (f² B_E²/(2μ0 P))^(1/6)。
 */
export function pressureBalanceStandoffRe(dynamicPressureNPa: number, bEqT: number = PHYSICS.bEqEarthT, compression = 2): number {
  requireFinite(dynamicPressureNPa, 'dynamicPressureNPa', 0.01, 200);
  return ((compression * compression * bEqT * bEqT) / (2 * PHYSICS.mu0 * dynamicPressureNPa * 1e-9)) ** (1 / 6);
}

export type MagnetosphereRegion = 'solarWind' | 'magnetosheath' | 'magnetosphere' | 'earth';

/** 以 Shue 邊界與概念震波分類一點所在區域（X 向日、ρ 為離日地連線距離；R_E）。 */
export function classifyRegion(xRe: number, rhoRe: number, mp: ShueParams, bowStandoffRe: number): MagnetosphereRegion {
  const r = Math.hypot(xRe, rhoRe);
  if (r <= 1) return 'earth';
  const theta = Math.min(Math.atan2(rhoRe, xRe), (175 * Math.PI) / 180);
  if (r <= magnetopauseRadiusRe(mp, theta)) return 'magnetosphere';
  return r <= bowShockRadiusRe(bowStandoffRe, theta) ? 'magnetosheath' : 'solarWind';
}
