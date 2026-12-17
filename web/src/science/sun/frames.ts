/**
 * 太陽座標系與必要的純函式轉換（P1D-1）。
 *
 * SUN_BODY（科學層）：原點＝太陽中心，**Z＝自轉軸（北）**，X＝λ=0 方向，Y＝λ=+90° 方向（右手系）：
 *   (x, y, z) = (cosφ·cosλ, cosφ·sinλ, sinφ)。λ 沿自轉方向增加（見 rotation.ts）。
 * 渲染（P1B 的 SunVisual 物件座標）：Y 向上、(x, y, z) = (cosφ·sinλ, sinφ, cosφ·cosλ)。
 *   對應 `sunBodyToRenderYUp`：(X, Y, Z) → (Y, Z, X)（行列式 +1，右手系保持）。**P1D-1／2 不接渲染**，此函式供日後整合。
 * ICRF → SUN_BODY：IAU 慣例 R = Rz(W)·Rx(90°−δ0)·Rz(90°+α0)。α0、δ0 見 constants（verified；NAIF PCK）；
 * 本初子午線角 W 由呼叫端提供；本模組不自行推進場景時間。
 */
import { vec3, type Vec3 } from '../../core/vector';
import { SUN_POLE_DEC_DEG, SUN_POLE_RA_DEG } from './constants';
import { DEG_TO_RAD, RAD_TO_DEG, wrapLongitudeDeg } from '../vec';

/** 3×3 矩陣，列優先（row-major）。 */
export type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

export function latLonToVec(latDeg: number, lonDeg: number): Vec3 {
  if (!Number.isFinite(latDeg) || Math.abs(latDeg) > 90 || !Number.isFinite(lonDeg)) throw new RangeError('緯經度不合法');
  if (Math.abs(latDeg) === 90) return vec3(0, 0, Math.sign(latDeg));
  const p = latDeg * DEG_TO_RAD;
  const l = wrapLongitudeDeg(lonDeg) * DEG_TO_RAD;
  return vec3(Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p));
}

/** 回傳 (緯度, 經度)（度；經度 (−180, 180]）；零向量或非有限值回傳 NaN。 */
export function vecToLatLon(v: Vec3): { latDeg: number; lonDeg: number } {
  const r = Math.hypot(v.x, v.y, v.z);
  if (!(r > 0) || !Number.isFinite(r)) return { latDeg: NaN, lonDeg: NaN };
  const latDeg = Math.atan2(v.z, Math.hypot(v.x, v.y)) * RAD_TO_DEG;
  const lonDeg = Math.hypot(v.x, v.y) === 0 ? 0 : wrapLongitudeDeg(Math.atan2(v.y, v.x) * RAD_TO_DEG);
  return { latDeg, lonDeg };
}

export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  const o: number[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[i * 3 + k]! * b[k * 3 + j]!;
      o.push(s);
    }
  }
  return o as unknown as Mat3;
}

export const mat3Transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

export const mat3Apply = (m: Mat3, v: Vec3): Vec3 =>
  vec3(m[0] * v.x + m[1] * v.y + m[2] * v.z, m[3] * v.x + m[4] * v.y + m[5] * v.z, m[6] * v.x + m[7] * v.y + m[8] * v.z);

/** 被動（座標系）繞 Z 旋轉 θ。 */
export function rotZ(thetaRad: number): Mat3 {
  const c = Math.cos(thetaRad);
  const s = Math.sin(thetaRad);
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}

/** 被動繞 X 旋轉 θ。 */
export function rotX(thetaRad: number): Mat3 {
  const c = Math.cos(thetaRad);
  const s = Math.sin(thetaRad);
  return [1, 0, 0, 0, c, s, 0, -s, c];
}

/** ICRF → SUN_BODY 的旋轉矩陣。`primeMeridianWDeg`＝本初子午線角 W（呼叫端提供）。 */
export function icrfToSunBodyMatrix(
  primeMeridianWDeg: number,
  poleRaDeg: number = SUN_POLE_RA_DEG.value,
  poleDecDeg: number = SUN_POLE_DEC_DEG.value,
): Mat3 {
  if (![primeMeridianWDeg, poleRaDeg, poleDecDeg].every(Number.isFinite) || Math.abs(poleDecDeg) > 90) throw new RangeError('角度需為有限值');
  return mat3Mul(mat3Mul(rotZ(primeMeridianWDeg * DEG_TO_RAD), rotX((90 - poleDecDeg) * DEG_TO_RAD)), rotZ((90 + poleRaDeg) * DEG_TO_RAD));
}

export const sunBodyToIcrfMatrix = (primeMeridianWDeg: number): Mat3 => mat3Transpose(icrfToSunBodyMatrix(primeMeridianWDeg));

/** 自轉軸在 ICRF 的單位向量。 */
export function sunPoleIcrf(poleRaDeg: number = SUN_POLE_RA_DEG.value, poleDecDeg: number = SUN_POLE_DEC_DEG.value): Vec3 {
  if (![poleRaDeg, poleDecDeg].every(Number.isFinite) || Math.abs(poleDecDeg) > 90) throw new RangeError('自轉軸角度不合法');
  const a = poleRaDeg * DEG_TO_RAD;
  const d = poleDecDeg * DEG_TO_RAD;
  return vec3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d));
}

export const sunBodyToRenderYUp = (v: Vec3): Vec3 => vec3(v.y, v.z, v.x);
export const renderYUpToSunBody = (v: Vec3): Vec3 => vec3(v.z, v.x, v.y);
