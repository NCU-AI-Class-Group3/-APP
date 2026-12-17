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

/**
 * Chapman–Ferraro 平面鏡像偶極（概念）：把磁層頂當成位於 x = standoffRe、垂直日地連線的無限大理想導體平面，
 * 以位於 x = 2·standoffRe 的同向鏡像偶極滿足平面上法向分量為零。結果：日下點場強為純偶極的 2 倍、日側磁力線被壓縮。
 * 層級 `concept`：真實磁層頂是彎曲的、夜側有磁尾電流，這個模型都沒有；只在 x < standoffRe 的半空間有意義。無傾角。
 */
export function imageDipoleFieldT(pRe: Vec3, standoffRe: number, bEqT: number = PHYSICS.bEqEarthT): Vec3 {
  requireFinite(standoffRe, 'standoffRe', 2, 100);
  const a = earthDipoleFieldT(pRe, 0, bEqT);
  const b = earthDipoleFieldT(vec3(pRe.x - 2 * standoffRe, pRe.y, pRe.z), 0, bEqT);
  return vec3(a.x + b.x, a.y + b.y, a.z + b.z);
}

export interface CompressedLine {
  readonly points: Vec3[];
  /** true＝回到地表（封閉）；false＝離開計算域（碰到 x = standoffRe 平面、超過 maxRadiusRe 或步數用盡），僅代表計算域截斷。 */
  readonly closed: boolean;
}

/**
 * 在鏡像偶極場中，由北半球地表足點（不變緯度 `invLatRad`、磁經度 `lonRad`，0＝向日）沿磁力線以 RK4 追蹤到南半球地表。
 * 步長隨地心距離放大（0.03·r R_E）。
 */
export function traceCompressedLine(invLatRad: number, lonRad: number, standoffRe: number, maxRadiusRe = 60, maxSteps = 4000): CompressedLine {
  requireFinite(invLatRad, 'invLatRad', 0.05, Math.PI / 2 - 1e-3);
  requireFinite(lonRad, 'lonRad', -1e3, 1e3);
  requireFinite(maxRadiusRe, 'maxRadiusRe', 2, 1e3);
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 2 || maxSteps > 100_000) throw new RangeError('maxSteps 需為 2–100000 的整數');
  // 北半球地表的磁場指向地內：沿 −B 才是離開地表的方向
  const dir = (p: Vec3): Vec3 => {
    const b = imageDipoleFieldT(p, standoffRe, 1);
    const m = Math.hypot(b.x, b.y, b.z);
    return vec3(-b.x / m, -b.y / m, -b.z / m);
  };
  const at = (p: Vec3, d: Vec3, h: number): Vec3 => vec3(p.x + d.x * h, p.y + d.y * h, p.z + d.z * h);
  let p = vec3(Math.cos(invLatRad) * Math.cos(lonRad), Math.cos(invLatRad) * Math.sin(lonRad), Math.sin(invLatRad));
  const points: Vec3[] = [p];
  for (let i = 0; i < maxSteps; i += 1) {
    const r = Math.hypot(p.x, p.y, p.z);
    const h = 0.03 * r;
    const k1 = dir(p);
    const k2 = dir(at(p, k1, h / 2));
    const k3 = dir(at(p, k2, h / 2));
    const k4 = dir(at(p, k3, h));
    const q = vec3(p.x + (h / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x), p.y + (h / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y), p.z + (h / 6) * (k1.z + 2 * k2.z + 2 * k3.z + k4.z));
    const rq = Math.hypot(q.x, q.y, q.z);
    if (rq < 1) {
      // 內插到地表
      const t = (r - 1) / (r - rq);
      points.push(vec3(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, p.z + (q.z - p.z) * t));
      return { points, closed: true };
    }
    if (q.x >= standoffRe * 0.98 || rq > maxRadiusRe || !Number.isFinite(rq)) return { points, closed: false };
    points.push(q);
    p = q;
  }
  return { points, closed: false };
}
