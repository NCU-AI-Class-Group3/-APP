import { OBLIQUITY_J2000_RAD } from './units';
import { vec3, type Vec3 } from './vector';

/**
 * 參考座標系。
 *
 * - ICRF：國際天球參考框架（≈ J2000 平赤道座標）。JPL Horizons、astronomy-engine (EQJ)
 *   的預設輸出，本專案「科學層」的標準座標系。
 * - ECLIPJ2000：J2000 平黃道座標。XY 平面 = 黃道面，方便繪製軌道，僅作為渲染前的中間座標。
 *
 * 中心（center）另外以 body id 表示，例如 'sun'（日心）、'earth'（地心）。
 * 註：嚴格來說 ICRF 與 J2000 平赤道有 ~20 mas 的框架偏差，本專案忽略不計。
 */
export type FrameId = 'ICRF' | 'ECLIPJ2000';

const COS_E = Math.cos(OBLIQUITY_J2000_RAD);
const SIN_E = Math.sin(OBLIQUITY_J2000_RAD);

/** ICRF（赤道）→ ECLIPJ2000（黃道）：繞 X 軸旋轉 +ε。 */
export function icrfToEcliptic(v: Vec3): Vec3 {
  return vec3(v.x, COS_E * v.y + SIN_E * v.z, -SIN_E * v.y + COS_E * v.z);
}

/** ECLIPJ2000（黃道）→ ICRF（赤道）。 */
export function eclipticToIcrf(v: Vec3): Vec3 {
  return vec3(v.x, COS_E * v.y - SIN_E * v.z, SIN_E * v.y + COS_E * v.z);
}
