/**
 * 電漿基本量（SI；`approx`：理想 MHD、單流體、質子—電子電漿）。
 * 供太陽風—磁層交互作用使用：Alfvén 速度、聲速、快磁聲速、馬赫數、電漿 β、Debye 長度。
 */
import { PHYSICS, requireFinite } from './physics';

/** Alfvén 速度 v_A = B / √(μ0 ρ)，ρ = n m_p（忽略電子質量與氦）。 */
export function alfvenSpeedMS(fieldT: number, numberDensityM3: number): number {
  requireFinite(fieldT, 'fieldT', 0, 1e3);
  requireFinite(numberDensityM3, 'numberDensityM3', Number.MIN_VALUE);
  return fieldT / Math.sqrt(PHYSICS.mu0 * numberDensityM3 * PHYSICS.mp);
}

/** 電漿聲速 c_s = √(γ k_B (T_e + T_p) / m_p)。 */
export function soundSpeedMS(protonTemperatureK: number, electronTemperatureK: number = protonTemperatureK, gamma = 5 / 3): number {
  requireFinite(protonTemperatureK, 'protonTemperatureK', 0);
  requireFinite(electronTemperatureK, 'electronTemperatureK', 0);
  requireFinite(gamma, 'gamma', 1, 3);
  return Math.sqrt((gamma * PHYSICS.kB * (protonTemperatureK + electronTemperatureK)) / PHYSICS.mp);
}

/** 垂直於磁場傳播的快磁聲速 v_ms = √(v_A² + c_s²)（各傳播角中的最大值）。 */
export function fastMagnetosonicSpeedMS(alfvenMS: number, soundMS: number): number {
  requireFinite(alfvenMS, 'alfvenMS', 0);
  requireFinite(soundMS, 'soundMS', 0);
  return Math.hypot(alfvenMS, soundMS);
}

/** 電漿 β = 熱壓 / 磁壓 = n k_B (T_e + T_p) / (B² / 2μ0)。 */
export function plasmaBeta(numberDensityM3: number, protonTemperatureK: number, electronTemperatureK: number, fieldT: number): number {
  requireFinite(numberDensityM3, 'numberDensityM3', 0);
  requireFinite(protonTemperatureK, 'protonTemperatureK', 0);
  requireFinite(electronTemperatureK, 'electronTemperatureK', 0);
  requireFinite(fieldT, 'fieldT', Number.MIN_VALUE);
  return (numberDensityM3 * PHYSICS.kB * (protonTemperatureK + electronTemperatureK)) / ((fieldT * fieldT) / (2 * PHYSICS.mu0));
}

/** 磁壓 B²/2μ0（Pa）。 */
export function magneticPressurePa(fieldT: number): number {
  requireFinite(fieldT, 'fieldT', 0);
  return (fieldT * fieldT) / (2 * PHYSICS.mu0);
}

/** 電子 Debye 長度 λ_D = √(ε0 k_B T_e / (n e²))。 */
export function debyeLengthM(electronTemperatureK: number, numberDensityM3: number): number {
  requireFinite(electronTemperatureK, 'electronTemperatureK', 0);
  requireFinite(numberDensityM3, 'numberDensityM3', Number.MIN_VALUE);
  return Math.sqrt((PHYSICS.eps0 * PHYSICS.kB * electronTemperatureK) / (numberDensityM3 * PHYSICS.e * PHYSICS.e));
}

export interface SolarWindMach {
  readonly alfvenSpeedKmS: number;
  readonly soundSpeedKmS: number;
  readonly fastSpeedKmS: number;
  readonly alfvenMach: number;
  readonly sonicMach: number;
  /** 快磁聲馬赫數（以垂直傳播的快磁聲速計；為各傳播角中最小的馬赫數）。 */
  readonly fastMach: number;
  readonly beta: number;
}

/** 太陽風的特徵速度與馬赫數。輸入：n（cm⁻³）、v（km/s）、|B|（nT）、T_p、T_e（K）。 */
export function solarWindMach(densityCm3: number, speedKmS: number, fieldNt: number, protonTemperatureK: number, electronTemperatureK: number = protonTemperatureK): SolarWindMach {
  requireFinite(speedKmS, 'speedKmS', 0, 5000);
  requireFinite(fieldNt, 'fieldNt', 0, 1e4);
  const n = requireFinite(densityCm3, 'densityCm3', 1e-3, 1e4) * 1e6;
  const b = fieldNt * 1e-9;
  const va = alfvenSpeedMS(b, n);
  const cs = soundSpeedMS(protonTemperatureK, electronTemperatureK);
  const vf = fastMagnetosonicSpeedMS(va, cs);
  const v = speedKmS * 1e3;
  return {
    alfvenSpeedKmS: va / 1e3,
    soundSpeedKmS: cs / 1e3,
    fastSpeedKmS: vf / 1e3,
    alfvenMach: va > 0 ? v / va : Infinity,
    sonicMach: cs > 0 ? v / cs : Infinity,
    fastMach: vf > 0 ? v / vf : Infinity,
    beta: b > 0 ? plasmaBeta(n, protonTemperatureK, electronTemperatureK, b) : Infinity,
  };
}
