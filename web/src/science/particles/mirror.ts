/**
 * 磁鏡、損失錐與偶極場中的捕獲粒子（SL-M5）。解析式（`approx`：絕熱近似、偶極場、無碰撞）。
 */
import { vec3 } from '../../core/vector';
import { dipoleFieldRatio, earthDipoleFieldT, equatorialFieldT } from '../earth/dipole';
import { PHYSICS, requireFinite } from '../physics';
import { cross, normalize } from '../vec';
import { speedFromKineticEnergy, type ParticleState, type Species } from './boris';

/** 磁鏡條件：sin²α_0 = B_0/B_m。回傳能被鏡比 R = B_max/B_min 捕獲的最小投擲角（損失錐半角，rad）。 */
export function lossConeAngleRad(mirrorRatio: number): number {
  requireFinite(mirrorRatio, 'mirrorRatio', 1, 1e12);
  return Math.asin(Math.sqrt(1 / mirrorRatio));
}

/** 偶極 L 殼的赤道損失錐（鏡點在 r = `atmosphereRe`，預設地表 1 R_E）：sin²α = B_eq/B(λ_foot)。 */
export function dipoleLossConeRad(l: number, atmosphereRe = 1): number {
  requireFinite(l, 'L', 1.0001, 1e4);
  requireFinite(atmosphereRe, 'atmosphereRe', 1, l);
  const footLat = Math.acos(Math.sqrt(atmosphereRe / l));
  return lossConeAngleRad(dipoleFieldRatio(footLat));
}

/**
 * 偶極場中赤道投擲角 α_eq 的鏡點磁緯（rad）：解 B(λ_m)/B_eq = 1/sin²α_eq（二分法）。
 * α_eq = 90° 回傳 0。
 */
export function mirrorLatitudeRad(equatorialPitchRad: number): number {
  requireFinite(equatorialPitchRad, 'equatorialPitchRad', 1e-6, Math.PI - 1e-6);
  const target = 1 / Math.sin(equatorialPitchRad) ** 2;
  if (target <= 1 + 1e-15) return 0;
  let lo = 0;
  let hi = Math.PI / 2 - 1e-9;
  for (let i = 0; i < 100; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (dipoleFieldRatio(mid) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** 粒子是否被捕獲（鏡點高於大氣）：α_eq 在損失錐外。 */
export function isTrapped(equatorialPitchRad: number, l: number, atmosphereRe = 1): boolean {
  const a = Math.min(equatorialPitchRad, Math.PI - equatorialPitchRad);
  return a > dipoleLossConeRad(l, atmosphereRe);
}

/**
 * 彈跳週期近似（s）：T_b ≈ (4 L R_E / v)(1.30 − 0.56 sin α_eq)（Hamlin 等常用近似；`approx`，
 * 本輪未讀原文，僅供量級讀數）。
 */
export function bouncePeriodApproxS(l: number, speedMS: number, equatorialPitchRad: number): number {
  requireFinite(speedMS, 'speedMS', 1, PHYSICS.c);
  return ((4 * l * PHYSICS.rEarthM) / speedMS) * (1.3 - 0.56 * Math.sin(equatorialPitchRad));
}

/**
 * 在偶極赤道面 (L, 0, 0)·R_E 建立初始狀態：動能 `energyEv`、赤道投擲角 α_eq。
 * 位置單位 m；磁軸無傾斜（+Z）。垂直分量沿 +Y。
 */
export function equatorialLaunchState(l: number, energyEv: number, equatorialPitchRad: number, species: Species): ParticleState {
  requireFinite(l, 'L', 1.05, 1e3);
  const { speedMS, gamma } = speedFromKineticEnergy(energyEv, species);
  const u = gamma * speedMS;
  const b = normalize(earthDipoleFieldT(vec3(l, 0, 0)));
  const perp = normalize(cross(b, vec3(1, 0, 0)));
  const cp = Math.cos(equatorialPitchRad);
  const sp = Math.sin(equatorialPitchRad);
  return {
    positionM: vec3(l * PHYSICS.rEarthM, 0, 0),
    uMS: vec3(u * (cp * b.x + sp * perp.x), u * (cp * b.y + sp * perp.y), u * (cp * b.z + sp * perp.z)),
  };
}

/** 偶極場函式（輸入 m、輸出 Tesla），供積分器使用。 */
export function earthDipoleFieldSI(bEqT: number = PHYSICS.bEqEarthT): (pM: { x: number; y: number; z: number }) => { x: number; y: number; z: number } {
  const re = PHYSICS.rEarthM;
  return (p) => earthDipoleFieldT(vec3(p.x / re, p.y / re, p.z / re), 0, bEqT);
}

export { equatorialFieldT };
