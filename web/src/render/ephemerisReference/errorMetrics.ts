import { length, sub, type Vec3 } from '../../core/vector';

/**
 * 位置誤差指標——刻意分開，不可混為單一數字（B，Phase 0 成果移植）。
 * 輸入：模型 p 與參考 r，皆為日心、同一黃道座標系（km）。
 */
const ARCSEC_PER_RAD = (180 / Math.PI) * 3600;
const wrapPi = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export interface ErrorMetrics {
  /** 三維位置向量誤差 |p−r|（km）。 */
  readonly vec3dKm: number;
  /** 日心徑向距離誤差 |p|−|r|（km，有號）。 */
  readonly radialKm: number;
  /** 黃經誤差（角秒，有號）。 */
  readonly lonArcsec: number;
  /** 黃緯誤差（角秒，有號）。 */
  readonly latArcsec: number;
  /** 三維方向角誤差：p 與 r 的夾角（角秒）。 */
  readonly angle3dArcsec: number;
}

export function errorMetrics(p: Vec3, r: Vec3): ErrorMetrics {
  const pn = length(p);
  const rn = length(r);
  const cosAngle = (p.x * r.x + p.y * r.y + p.z * r.z) / (pn * rn);
  return {
    vec3dKm: length(sub(p, r)),
    radialKm: pn - rn,
    lonArcsec: wrapPi(Math.atan2(p.y, p.x) - Math.atan2(r.y, r.x)) * ARCSEC_PER_RAD,
    latArcsec: (Math.asin(p.z / pn) - Math.asin(r.z / rn)) * ARCSEC_PER_RAD,
    angle3dArcsec: Math.acos(Math.min(1, Math.max(-1, cosAngle))) * ARCSEC_PER_RAD,
  };
}
