/**
 * 光球輻射（教學近似）：黑體 Planck 函數、Wien 位移、Stefan–Boltzmann 光度、Eddington 灰大氣臨邊昏暗。
 *
 * 限制（UI 必須一併呈現）：
 * - 太陽光譜不是嚴格黑體（有吸收線、連續譜不透明度隨波長變化）；此處只給等效溫度黑體。
 * - 臨邊昏暗採 Eddington 灰大氣線性律，與實際隨波長變化的觀測係數不同。
 * - 色球、過渡區與日冕不是黑體輻射（譜線發射、非局部熱平衡），本模組不適用。
 */
import { PHYSICS, requireFinite } from '../physics';
import { sci } from '../types';

const N = '2019 SI 定義值或由定義值導出（精確）；本輪未重新開啟來源頁核對。';
export const PLANCK_J_S = sci(6.62607015e-34, 'J s', 'secondary', ['codata2018'], N);
export const STEFAN_BOLTZMANN_W_PER_M2_K4 = sci(5.670374419e-8, 'W m^-2 K^-4', 'secondary', ['codata2018'], N);
export const WIEN_DISPLACEMENT_M_K = sci(2.897771955e-3, 'm K', 'secondary', ['codata2018'], N);
/** IAU 2015 Resolution B3 標稱太陽有效溫度與光度。 */
export const SOLAR_EFFECTIVE_TEMPERATURE_K = sci(5772, 'K', 'secondary', ['codata2018'], 'IAU 2015 Resolution B3 標稱值 (T_eff)☉ᴺ。');
export const SOLAR_LUMINOSITY_W = sci(3.828e26, 'W', 'secondary', ['codata2018'], 'IAU 2015 Resolution B3 標稱值 L☉ᴺ。');

/** 黑體光譜輻射率 B_λ(T)，單位 W m⁻² sr⁻¹ m⁻¹。 */
export function planckSpectralRadiance(wavelengthM: number, temperatureK: number): number {
  requireFinite(wavelengthM, 'wavelengthM', Number.MIN_VALUE);
  requireFinite(temperatureK, 'temperatureK', Number.MIN_VALUE);
  const { c, kB } = PHYSICS;
  const h = PLANCK_J_S.value;
  const x = (h * c) / (wavelengthM * kB * temperatureK);
  // x 很大時 expm1 溢位為 Infinity，結果正確地趨近 0
  return (2 * h * c * c) / wavelengthM ** 5 / Math.expm1(x);
}

/** Wien 位移定律：B_λ 峰值波長（m）。 */
export function wienPeakWavelengthM(temperatureK: number): number {
  return WIEN_DISPLACEMENT_M_K.value / requireFinite(temperatureK, 'temperatureK', Number.MIN_VALUE);
}

/** 黑體表面輻射出射度 σT⁴（W m⁻²）。 */
export function radiantExitanceWPerM2(temperatureK: number): number {
  return STEFAN_BOLTZMANN_W_PER_M2_K4.value * requireFinite(temperatureK, 'temperatureK', 0) ** 4;
}

/** 半徑 R、有效溫度 T 的球形黑體光度 4πR²σT⁴（W）。 */
export function blackbodyLuminosityW(radiusM: number, temperatureK: number): number {
  return 4 * Math.PI * requireFinite(radiusM, 'radiusM', 0) ** 2 * radiantExitanceWPerM2(temperatureK);
}

/** 距離 d 處的輻照度 L/(4πd²)（W m⁻²）。 */
export function irradianceWPerM2(luminosityW: number, distanceM: number): number {
  return requireFinite(luminosityW, 'luminosityW', 0) / (4 * Math.PI * requireFinite(distanceM, 'distanceM', Number.MIN_VALUE) ** 2);
}

/**
 * Eddington 灰大氣臨邊昏暗：I(μ)/I(1) = (2 + 3μ)/5，μ = cos θ（日面中心 μ=1，邊緣 μ=0）。
 * 層級：approx。
 */
export function eddingtonLimbDarkening(mu: number): number {
  return (2 + 3 * requireFinite(mu, 'mu', 0, 1)) / 5;
}

/** 日面投影半徑比 ρ = r/R（0 中心、1 邊緣）對應的 μ = √(1 − ρ²)。 */
export function muFromDiskRadius(rho: number): number {
  return Math.sqrt(1 - requireFinite(rho, 'rho', 0, 1) ** 2);
}

/** 灰大氣 T(τ)：T⁴ = ¾ T_eff⁴ (τ + ⅔)；τ = ⅔ 處 T = T_eff。 */
export function eddingtonTemperatureK(opticalDepth: number, effectiveTemperatureK: number): number {
  requireFinite(opticalDepth, 'opticalDepth', 0);
  requireFinite(effectiveTemperatureK, 'effectiveTemperatureK', 0);
  return effectiveTemperatureK * (0.75 * (opticalDepth + 2 / 3)) ** 0.25;
}
