import { vec3, type Vec3 } from '../core/vector';

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

export const cross = (a: Vec3, b: Vec3): Vec3 => vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);

/** a + b·k */
export const addScaled = (a: Vec3, b: Vec3, k: number): Vec3 => vec3(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);

/** 單位化；零向量或非有限值回傳全 NaN（呼叫端須檢查）。 */
export function normalize(a: Vec3): Vec3 {
  const n = Math.hypot(a.x, a.y, a.z);
  if (!(n > 0) || !Number.isFinite(n)) return vec3(NaN, NaN, NaN);
  return vec3(a.x / n, a.y / n, a.z / n);
}

export const isFiniteVec = (a: Vec3): boolean => Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z);

/** 經度包到 (−180, 180]。 */
export function wrapLongitudeDeg(lonDeg: number): number {
  const w = ((((lonDeg + 180) % 360) + 360) % 360) - 180;
  return w === -180 ? 180 : w;
}
