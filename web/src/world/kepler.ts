import { vec3, type Vec3 } from '../core/vector';

/**
 * 二體 Kepler 傳播（Batch E/G；科學層，不依賴 three）。
 * 輸入為 JPL Horizons 的吻切要素（REF_PLANE=FRAME＝ICRF 赤道面），輸出「相對於中心天體」的 ICRF 位置／速度。
 * 限制：吻切要素只在曆元附近精確，離曆元越遠誤差越大（衛星的交點退行、攝動都未納入）；屬 ephemeris-approx。
 * 公式來源：Murray & Dermott (1999) Solar System Dynamics §2.4、§2.8。
 */
export interface OrbitalElements {
  readonly epochJdTdb: number;
  readonly eccentricity: number;
  readonly semiMajorAxisKm: number;
  readonly inclinationDeg: number;
  readonly ascendingNodeDeg: number;
  readonly argPeriapsisDeg: number;
  readonly meanAnomalyDeg: number;
  readonly meanMotionDegPerDay: number;
  readonly periodDays: number;
}

const DEG = Math.PI / 180;
const TWO_PI = 2 * Math.PI;

/** 解 Kepler 方程式 M = E − e·sin E（橢圓，e < 1）；Newton 法，高離心率以 π 起始確保收斂。 */
export function solveKeplerRad(meanAnomalyRad: number, eccentricity: number): number {
  const m = meanAnomalyRad - TWO_PI * Math.floor((meanAnomalyRad + Math.PI) / TWO_PI); // [-π, π)
  let e = eccentricity < 0.8 ? m : Math.PI * Math.sign(m || 1);
  for (let i = 0; i < 60; i++) {
    const d = (e - eccentricity * Math.sin(e) - m) / (1 - eccentricity * Math.cos(e));
    e -= d;
    if (Math.abs(d) < 1e-13) break;
  }
  return e;
}

export interface OrbitBasis {
  /** 近心點方向與軌道面內垂直方向（ICRF 單位向量）。 */
  readonly p: Vec3;
  readonly q: Vec3;
  /** 軌道面法向量（角動量方向）。 */
  readonly n: Vec3;
}

export function orbitBasis(el: OrbitalElements): OrbitBasis {
  const cO = Math.cos(el.ascendingNodeDeg * DEG);
  const sO = Math.sin(el.ascendingNodeDeg * DEG);
  const ci = Math.cos(el.inclinationDeg * DEG);
  const si = Math.sin(el.inclinationDeg * DEG);
  const cw = Math.cos(el.argPeriapsisDeg * DEG);
  const sw = Math.sin(el.argPeriapsisDeg * DEG);
  return {
    p: vec3(cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si),
    q: vec3(-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si),
    n: vec3(sO * si, -cO * si, ci),
  };
}

/** 相對中心天體的位置（km）與速度（km/s），ICRF。 */
export function keplerState(el: OrbitalElements, jdTdb: number, basis: OrbitBasis = orbitBasis(el)): { positionKm: Vec3; velocityKmS: Vec3 } {
  const e = el.eccentricity;
  const a = el.semiMajorAxisKm;
  const nRadPerDay = el.meanMotionDegPerDay * DEG;
  const E = solveKeplerRad((el.meanAnomalyDeg + el.meanMotionDegPerDay * (jdTdb - el.epochJdTdb)) * DEG, e);
  const cE = Math.cos(E);
  const sE = Math.sin(E);
  const b = a * Math.sqrt(1 - e * e);
  const x = a * (cE - e);
  const y = b * sE;
  const eDot = nRadPerDay / (1 - e * cE) / 86400; // rad/s
  const vx = -a * sE * eDot;
  const vy = b * cE * eDot;
  const { p, q } = basis;
  return {
    positionKm: vec3(p.x * x + q.x * y, p.y * x + q.y * y, p.z * x + q.z * y),
    velocityKmS: vec3(p.x * vx + q.x * vy, p.y * vx + q.y * vy, p.z * vx + q.z * vy),
  };
}

/** 一整圈軌道的取樣（相對中心天體，km，ICRF）；以偏近點角等分，近心點附近不會過疏。 */
export function sampleOrbitRelativeKm(el: OrbitalElements, count: number, basis: OrbitBasis = orbitBasis(el)): Vec3[] {
  const out: Vec3[] = [];
  const a = el.semiMajorAxisKm;
  const b = a * Math.sqrt(1 - el.eccentricity * el.eccentricity);
  for (let i = 0; i <= count; i++) {
    const E = (i / count) * TWO_PI;
    const x = a * (Math.cos(E) - el.eccentricity);
    const y = b * Math.sin(E);
    out.push(vec3(basis.p.x * x + basis.q.x * y, basis.p.y * x + basis.q.y * y, basis.p.z * x + basis.q.z * y));
  }
  return out;
}
