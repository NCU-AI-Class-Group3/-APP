/**
 * Parker 等溫太陽風與 Parker 螺旋（SL-M4）。資料層級：`approx`。
 *
 * 模型：球對稱、定常、等溫（聲速 c_s 常數）、僅重力與壓力梯度、無磁力與自轉對流速的回饋。
 *   (v² − c_s²)(1/v)(dv/dr) = 2c_s²/r − GM/r²
 * 跨音速解通過臨界點 r_c = GM/(2c_s²)、v = c_s，滿足
 *   (v/c_s)² − ln (v/c_s)² = 4 ln(r/r_c) + 4 r_c/r − 3
 * r < r_c 取次音速分支、r > r_c 取超音速分支。
 * 限制：真實太陽風非等溫、有快慢風與磁場結構；本模型不是 MHD 模擬，也不是預報。
 * 單位：SI（m、m/s、K）；介面以後綴標示。座標：日心、赤道面極座標（φ 逆時針為正，與太陽自轉同向）。
 */
import { PHYSICS, requireFinite } from '../physics';

/** 等溫聲速 c_s = sqrt(k_B T / (μ m_p))；μ＝平均分子量（完全游離氫 0.5；含氦約 0.6）。 */
export function isothermalSoundSpeedMS(temperatureK: number, meanMolecularWeight = 0.6): number {
  requireFinite(temperatureK, 'temperatureK', 1e3, 1e8);
  requireFinite(meanMolecularWeight, 'meanMolecularWeight', 0.4, 2);
  return Math.sqrt((PHYSICS.kB * temperatureK) / (meanMolecularWeight * PHYSICS.mp));
}

/** 臨界（音速）半徑 r_c = GM/(2c_s²)，單位 m。 */
export function criticalRadiusM(soundSpeedMS: number): number {
  requireFinite(soundSpeedMS, 'soundSpeedMS', 1, 1e7);
  return PHYSICS.gmSun / (2 * soundSpeedMS * soundSpeedMS);
}

/** Parker 方程右側 RHS(r) = 4 ln(r/r_c) + 4 r_c/r − 3（≥ 1，等號在 r = r_c）。 */
export function parkerRhs(rOverRc: number): number {
  requireFinite(rOverRc, 'r/r_c', 1e-6, 1e9);
  return 4 * Math.log(rOverRc) + 4 / rOverRc - 3;
}

export type ParkerBranch = 'transonic' | 'subsonic' | 'supersonic';

/**
 * 解 w − ln w = RHS，w = (v/c_s)²。回傳馬赫數 M = v/c_s。
 * - `transonic`：物理的太陽風解（r<r_c 次音速、r>r_c 超音速）。
 * - `subsonic`／`supersonic`：全域取單一分支（「微風」解與非物理的超音速入流解），教學對照用。
 * 以二分法求根（函數在各分支單調）；殘差見 `parkerResidual` 與測試。
 */
export function parkerMach(rOverRc: number, branch: ParkerBranch = 'transonic'): number {
  const rhs = parkerRhs(rOverRc);
  const upper = branch === 'supersonic' || (branch === 'transonic' && rOverRc > 1);
  if (rhs <= 1 + 1e-15) return 1;
  // 以 s = ln w 為變數二分（避免極小 w 的乘積下溢）：g(s) = e^s − s − RHS；上分支 s>0 遞增、下分支 s<0 遞減
  const g = (s: number): number => Math.exp(s) - s - rhs;
  let lo: number;
  let hi: number;
  if (upper) {
    lo = 0;
    hi = Math.log(rhs + Math.log(rhs + 2) + 2);
    while (g(hi) < 0) hi += 1;
  } else {
    hi = 0;
    lo = -rhs - 1; // g(lo) = e^lo + 1 > 0
  }
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (mid === lo || mid === hi) break;
    if (g(mid) > 0 === upper) hi = mid;
    else lo = mid;
  }
  return Math.exp(0.25 * (lo + hi));
}

/** Parker 方程殘差（測試與 UI「求根殘差」讀數）。 */
export function parkerResidual(rOverRc: number, mach: number): number {
  const w = mach * mach;
  return w - Math.log(w) - parkerRhs(rOverRc);
}

export interface ParkerWindPoint {
  readonly radiusM: number;
  readonly speedMS: number;
  readonly mach: number;
  /** 以 1 AU 數密度定標的質量守恆密度 n(r) = n_1AU · (r_1AU² v_1AU)/(r² v)，單位 m⁻³。 */
  readonly numberDensityM3: number;
}

export interface ParkerWindModel {
  readonly temperatureK: number;
  readonly soundSpeedMS: number;
  readonly criticalRadiusM: number;
  readonly speedAt1AuMS: number;
  at(radiusM: number): ParkerWindPoint;
}

/** 建立跨音速 Parker 風模型。`densityAt1AuM3` 為 1 AU 質子數密度（邊界條件，使用者輸入）。 */
export function createParkerWind(temperatureK: number, densityAt1AuM3 = 5e6, meanMolecularWeight = 0.6): ParkerWindModel {
  requireFinite(densityAt1AuM3, 'densityAt1AuM3', 1e3, 1e12);
  const cs = isothermalSoundSpeedMS(temperatureK, meanMolecularWeight);
  const rc = criticalRadiusM(cs);
  const v1 = cs * parkerMach(PHYSICS.auM / rc);
  const flux = densityAt1AuM3 * PHYSICS.auM * PHYSICS.auM * v1;
  return {
    temperatureK,
    soundSpeedMS: cs,
    criticalRadiusM: rc,
    speedAt1AuMS: v1,
    at(radiusM: number): ParkerWindPoint {
      requireFinite(radiusM, 'radiusM', PHYSICS.rSunM, 1e15);
      const mach = parkerMach(radiusM / rc);
      const speedMS = cs * mach;
      return { radiusM, speedMS, mach, numberDensityM3: flux / (radiusM * radiusM * speedMS) };
    },
  };
}

/** 太陽恆星自轉角速度（rad/s），由週期（日）換算。 */
export function angularSpeedRadS(siderealPeriodDays: number): number {
  requireFinite(siderealPeriodDays, 'siderealPeriodDays', 1, 1000);
  return (2 * Math.PI) / (siderealPeriodDays * 86400);
}

/**
 * Parker 螺旋角 ψ（磁力線與徑向夾角，rad）：tan ψ = Ω (r − r0) sinθ / v，定速徑向外流、磁場凍結。
 * `colatitudeRad` θ 為餘緯（赤道面 π/2）。r0 為源面半徑（預設 0：常見近似 tanψ = Ωr sinθ/v）。
 */
export function parkerSpiralAngleRad(radiusM: number, speedMS: number, omegaRadS: number, colatitudeRad = Math.PI / 2, sourceRadiusM = 0): number {
  requireFinite(radiusM, 'radiusM', 0, 1e15);
  requireFinite(speedMS, 'speedMS', 1e3, 1e7);
  requireFinite(omegaRadS, 'omegaRadS', 0, 1e-3);
  requireFinite(colatitudeRad, 'colatitudeRad', 0, Math.PI);
  requireFinite(sourceRadiusM, 'sourceRadiusM', 0, radiusM);
  return Math.atan((omegaRadS * (radiusM - sourceRadiusM) * Math.sin(colatitudeRad)) / speedMS);
}

/**
 * Parker 螺旋磁力線方位角：φ(r) = φ0 − Ω (r − r0)/v（定速）。慣性系中磁力線為阿基米德螺線；
 * 電漿本身沿徑向外流（不是沿螺線流動）。
 */
export function parkerSpiralLongitudeRad(radiusM: number, speedMS: number, omegaRadS: number, footLongitudeRad = 0, sourceRadiusM = 0): number {
  requireFinite(speedMS, 'speedMS', 1e3, 1e7);
  return footLongitudeRad - (omegaRadS * (radiusM - sourceRadiusM)) / speedMS;
}

/**
 * 沿 Parker 螺旋磁力線由太陽到日心距離 r 的弧長（m；赤道面、定速、源面半徑 0）。
 * 阿基米德螺線 r = aφ（a = v/Ω）：s = (a/2)[ψ√(1+ψ²) + asinh ψ]，ψ = r/a = tan(螺旋角)。
 * 1 AU、400 km/s 時約 1.17 AU，比直線距離長。
 */
export function parkerSpiralPathLengthM(radiusM: number, speedMS: number, omegaRadS: number): number {
  requireFinite(radiusM, 'radiusM', 0, 1e15);
  requireFinite(speedMS, 'speedMS', 1e3, 1e7);
  requireFinite(omegaRadS, 'omegaRadS', 0, 1e-3);
  if (omegaRadS === 0) return radiusM;
  const a = speedMS / omegaRadS;
  const psi = radiusM / a;
  return (a / 2) * (psi * Math.sqrt(1 + psi * psi) + Math.asinh(psi));
}

/**
 * 與日心距離 r 處觀測者以磁力線相連的日面足點，相對「日面正對觀測者的子午線」的經度（度，正值＝西）：
 * Δφ = Ω r / v。1 AU、400 km/s 約 W60°——這是日面西半球閃焰的高能粒子較容易抵達地球的原因（統計趨勢）。
 */
export function parkerConnectionLongitudeDeg(radiusM: number, speedMS: number, omegaRadS: number): number {
  return (-parkerSpiralLongitudeRad(radiusM, speedMS, omegaRadS) * 180) / Math.PI;
}

/** 太陽風動壓 P_dyn = m_p n v²（僅質子），輸入 n（cm⁻³）、v（km/s），輸出 nPa。 */
export function dynamicPressureNPa(densityCm3: number, speedKmS: number): number {
  requireFinite(densityCm3, 'densityCm3', 0, 1e4);
  requireFinite(speedKmS, 'speedKmS', 0, 5000);
  return PHYSICS.mp * densityCm3 * 1e6 * (speedKmS * 1e3) ** 2 * 1e9;
}
