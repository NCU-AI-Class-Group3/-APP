/**
 * 偶極場的解析解（P1D-2）：供積分器驗證與 L 殼公式（CURRICULUM M5 亦會用）。
 * 軸向偶極，磁緯度 λ（相對偶極赤道），距離 r 以太陽半徑為單位，B0＝r=1 赤道處場強（任意正規化單位）：
 *   B(r, λ) = B0 · r⁻³ · √(1 + 3 sin²λ)
 *   場線：r = L · cos²λ，L＝場線在赤道面的距離（apex，R☉）
 *   足點磁緯度 Λ：cos²Λ = 1/L ⇒ Λ = acos(1/√L)；L = 1/cos²Λ
 *
 * 誤差定義（積分驗證用，皆無因次或標明單位）：
 *   ε_r(p) = | |p| − L·cos²λ(p) | / L      （以 apex 距離 L 正規化的徑向相對誤差，無因次）
 *   ε_Λ    = | Λ_exit − acos(1/√L) |         （出口足點磁緯度誤差，單位：度）
 */
import type { Vec3 } from '../../core/vector';
import { dot, RAD_TO_DEG } from '../vec';

export function dipoleLShell(footMagLatDeg: number): number {
  if (!Number.isFinite(footMagLatDeg) || Math.abs(footMagLatDeg) > 90) throw new RangeError('磁緯度需在 [−90, 90]');
  const c = Math.cos((footMagLatDeg * Math.PI) / 180);
  return Math.abs(footMagLatDeg) === 90 ? Infinity : 1 / (c * c);
}

export function dipoleFootLatitudeDeg(lShell: number): number {
  if (!(lShell >= 1)) throw new RangeError('L 需 ≥ 1（太陽半徑單位）');
  return Math.acos(1 / Math.sqrt(lShell)) * RAD_TO_DEG;
}

export function dipoleLineRadius(lShell: number, magLatDeg: number): number {
  if (!Number.isFinite(lShell) || !(lShell >= 1) || !Number.isFinite(magLatDeg) || Math.abs(magLatDeg) > 90) throw new RangeError('有限 L 殼與磁緯度不合法');
  if (Math.abs(magLatDeg) === 90) return 0;
  const c = Math.cos((magLatDeg * Math.PI) / 180);
  return lShell * c * c;
}

export function dipoleFieldMagnitude(radiusRsun: number, magLatDeg: number, b0: number): number {
  if (![radiusRsun, magLatDeg, b0].every(Number.isFinite) || !(radiusRsun > 0) || Math.abs(magLatDeg) > 90 || b0 < 0) throw new RangeError('解析場強參數不合法');
  const s = Math.sin((magLatDeg * Math.PI) / 180);
  return (b0 / radiusRsun ** 3) * Math.sqrt(1 + 3 * s * s);
}

export interface DipoleLineError {
  /** max ε_r（無因次）。 */
  readonly maxRelativeRadial: number;
  /** rms ε_r（無因次）。 */
  readonly rmsRelativeRadial: number;
}

/** 以偶極軸單位向量 `axis` 計算折線各點相對解析場線 r=L·cos²λ 的徑向相對誤差。 */
export function dipoleLineError(points: readonly Vec3[], axis: Vec3, lShell: number): DipoleLineError {
  if (points.length === 0 || !Number.isFinite(lShell) || lShell < 1 || Math.abs(Math.hypot(axis.x, axis.y, axis.z) - 1) > 1e-12 || ![axis.x, axis.y, axis.z].every(Number.isFinite)) throw new RangeError('解析誤差參數不合法');
  let max = 0;
  let sumSq = 0;
  for (const p of points) {
    const r = Math.hypot(p.x, p.y, p.z);
    if (!(r > 0) || !Number.isFinite(r)) throw new RangeError('折線點不合法');
    const sinLat = Math.max(-1, Math.min(1, dot(p, axis) / r));
    const cos2 = 1 - sinLat * sinLat;
    const e = Math.abs(r - lShell * cos2) / lShell;
    if (e > max) max = e;
    sumSq += e * e;
  }
  return { maxRelativeRadial: max, rmsRelativeRadial: Math.sqrt(sumSq / points.length) };
}

/** 點 p 的磁緯度（度），軸向偶極。 */
export function magneticLatitudeDeg(p: Vec3, axis: Vec3): number {
  const r = Math.hypot(p.x, p.y, p.z);
  return Math.asin(Math.max(-1, Math.min(1, dot(p, axis) / r))) * RAD_TO_DEG;
}
