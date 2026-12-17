/**
 * 地球中心偶極磁場（SL-M5）。資料層級：`approx`（中心偶極；不含 IGRF 高階項、外源場與太陽風壓縮）。
 *
 * 座標：地心、右手系，+X 指向太陽、+Z 為參考北（教學用理想化「日地系」；不是 GSM／SM 的嚴格實作）。
 * 單位：位置 R_E（無因次倍數）、磁場 Tesla。磁北軸由 +Z 朝 +X 傾斜 `tiltRad`（繞 +Y）。
 * 契約：與太陽層共用 `core/vector` 的 Vec3 與 `fieldLine` 的弧長 RK4 概念；磁力線追蹤見 `traceDipoleLine`（解析式）。
 */
import { vec3, type Vec3 } from '../../core/vector';
import { PHYSICS, requireFinite } from '../physics';
import { dot } from '../vec';

export function dipoleNorthAxis(tiltRad = 0): Vec3 {
  requireFinite(tiltRad, 'tiltRad', -Math.PI, Math.PI);
  return vec3(Math.sin(tiltRad), 0, Math.cos(tiltRad));
}

/** 偶極場 B(p)（Tesla），p 單位 R_E。r < 0.1 R_E 拋錯（點偶極奇點）。 */
export function earthDipoleFieldT(pRe: Vec3, tiltRad = 0, bEqT: number = PHYSICS.bEqEarthT): Vec3 {
  const r = Math.hypot(pRe.x, pRe.y, pRe.z);
  requireFinite(r, 'radiusRe', 0.1, 1e6);
  requireFinite(bEqT, 'bEqT', 1e-12, 1);
  const n = dipoleNorthAxis(tiltRad);
  const ux = pRe.x / r;
  const uy = pRe.y / r;
  const uz = pRe.z / r;
  const k = -3 * dot(n, vec3(ux, uy, uz));
  const s = bEqT / (r * r * r);
  return vec3((n.x + k * ux) * s, (n.y + k * uy) * s, (n.z + k * uz) * s);
}

/** 磁緯（rad）：相對磁赤道面。 */
export function magneticLatitudeRad(pRe: Vec3, tiltRad = 0): number {
  const r = Math.hypot(pRe.x, pRe.y, pRe.z);
  requireFinite(r, 'radiusRe', 1e-9, 1e9);
  return Math.asin(Math.max(-1, Math.min(1, dot(pRe, dipoleNorthAxis(tiltRad)) / r)));
}

/** McIlwain L（偶極近似）：L = r / cos²λ。磁極上回傳 null（未定義）。 */
export function lShell(pRe: Vec3, tiltRad = 0): number | null {
  const r = Math.hypot(pRe.x, pRe.y, pRe.z);
  const c = Math.cos(magneticLatitudeRad(pRe, tiltRad));
  return Math.abs(c) < 1e-10 ? null : r / (c * c);
}

/** L 殼在地表（r＝1 R_E）的不變緯度（rad）：cos²Λ = 1/L。 */
export function invariantLatitudeRad(l: number): number {
  requireFinite(l, 'L', 1, 1e6);
  return Math.acos(Math.sqrt(1 / l));
}

/** 偶極磁力線上的場強比 B(λ)/B_eq = sqrt(1 + 3 sin²λ)/cos⁶λ。 */
export function dipoleFieldRatio(latRad: number): number {
  requireFinite(latRad, 'latRad', -Math.PI / 2 + 1e-9, Math.PI / 2 - 1e-9);
  const s = Math.sin(latRad);
  return Math.sqrt(1 + 3 * s * s) / Math.cos(latRad) ** 6;
}

/** L 殼赤道場強（Tesla）：B_eq(L) = B_E / L³。 */
export function equatorialFieldT(l: number, bEqT: number = PHYSICS.bEqEarthT): number {
  requireFinite(l, 'L', 1, 1e6);
  return bEqT / l ** 3;
}

/**
 * 解析偶極磁力線（r = L cos²λ）在子午面的折線，由南足點到北足點（r ≥ 1 R_E 的部分）。
 * `lonRad` 為磁經度（0＝向日側子午面）。回傳世界座標（含傾角），單位 R_E。
 * L ≤ 1 時整條線在地表內，回傳空陣列（消費端須處理少於兩點）。
 */
export function traceDipoleLine(l: number, lonRad = 0, tiltRad = 0, segments = 96): Vec3[] {
  requireFinite(l, 'L', 0.1, 1e4);
  requireFinite(lonRad, 'lonRad', -1e3, 1e3);
  if (!Number.isSafeInteger(segments) || segments < 2 || segments > 4096) throw new RangeError('segments 需為 2–4096 的整數');
  if (l <= 1) return [];
  const lat0 = Math.acos(Math.sqrt(1 / l));
  const ct = Math.cos(tiltRad);
  const st = Math.sin(tiltRad);
  const out: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const lat = -lat0 + (2 * lat0 * i) / segments;
    const r = l * Math.cos(lat) ** 2;
    const mx = r * Math.cos(lat) * Math.cos(lonRad);
    const my = r * Math.cos(lat) * Math.sin(lonRad);
    const mz = r * Math.sin(lat);
    out.push(vec3(ct * mx + st * mz, my, -st * mx + ct * mz));
  }
  return out;
}
