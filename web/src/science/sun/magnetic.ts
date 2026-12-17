/**
 * 太陽全域磁偶極場＋局部活動區雙極模型（P1D-2，`approx`；強度為**無因次示意值**，不對應高斯）。
 *
 * 座標：SUN_BODY（Z＝自轉軸），長度單位＝太陽半徑（R☉），場強為共同任意參考場 B_ref 的倍數（無因次）；B0 為全域偶極赤道場係數，僅在 B0=1 時等於參考場。
 * - 全域偶極：B = B0·(3(ê·r̂)r̂ − ê)/r³，ê＝偶極軸（可相對自轉軸傾斜）。此為勢場（∇·B=0、∇×B=0）。
 * - 活動區雙極：在太陽表面下深度 d 處埋一個**水平偶極**；其表面徑向場在水平距離 ±d/2 處各有一個極值
 *   （朝外／朝內），形成一正一負的兩個足點，故足點間距 ≈ d（平面近似）。因此 d 取自足點間距（弧度→R☉）。
 *   強度以「表面徑向場峰值」（無因次 B/B_ref）指定。這是勢場的簡化（無電流、無扭轉），**不是 PFSS，也不是 MHD**。
 * - 極性：領先足點（自轉方向前方、傾角使其較靠赤道，見 joy.ts）的極性由 Hale 定律給出（hale.ts）。
 *   偶極矩由負極性足點指向正極性足點（朝外）。
 * 不模擬：電流、扭轉、日冕磁場的非勢場成分、活動區的生滅與演化。
 */
import { vec3, type Vec3 } from '../../core/vector';
import { addScaled, DEG_TO_RAD, dot, isFiniteVec, normalize, wrapLongitudeDeg } from '../vec';
import { latLonToVec } from './frames';
import type { Polarity } from './hale';

export interface GlobalDipole {
  /** 偶極軸相對自轉軸的傾角（度）。 */
  readonly axisTiltDeg: number;
  /** 傾斜方位（度；繞自轉軸，自 +X 往 +Y）。 */
  readonly axisAzimuthDeg: number;
  /** r=1 赤道處場強係數 B0（≥0；無因次 B/B_ref）。 */
  readonly equatorialField: number;
  /** +1：偶極矩沿 +軸；−1：反向（週期極性反轉）。 */
  readonly polarity: Polarity;
}

export interface BipoleSpec {
  readonly latDeg: number;
  readonly lonDeg: number;
  /** 兩足點間距（度，大圓近似）；決定埋藏深度。 */
  readonly separationDeg: number;
  /** 傾角（度；Joy）。領先者較靠赤道。 */
  readonly tiltDeg: number;
  readonly leadingPolarity: Polarity;
  /** 表面徑向場峰值（無因次 B/B_ref，>0；平面近似的名義峰值）。 */
  readonly peakRadialField: number;
}

export interface BipoleSource {
  readonly spec: BipoleSpec;
  /** 埋藏偶極位置（R☉）。 */
  readonly position: Vec3;
  readonly moment: Vec3;
  readonly depthRsun: number;
  /** 領先／跟隨足點名義方向（單位向量，表面；實際峰值位置仍為平面模型近似）。 */
  readonly leadingFootDir: Vec3;
  readonly followingFootDir: Vec3;
}

export interface MagneticModel {
  readonly dipole: GlobalDipole | null;
  readonly dipoleMoment: Vec3;
  readonly bipoles: readonly BipoleSource[];
}

/** 水平埋藏偶極的表面徑向場峰值係數：B_r,max = (1.5 / 1.25^2.5)·m/d³ ≈ 0.8587·m/d³（發生於水平距離 d/2）。 */
export const BURIED_DIPOLE_PEAK_COEFF = 1.5 / 1.25 ** 2.5;

export function dipoleAxis(d: GlobalDipole): Vec3 {
  const t = d.axisTiltDeg * DEG_TO_RAD;
  const a = d.axisAzimuthDeg * DEG_TO_RAD;
  return vec3(Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t));
}

export function createBipole(spec: BipoleSpec): BipoleSource {
  const { latDeg, lonDeg, separationDeg, tiltDeg, leadingPolarity, peakRadialField } = spec;
  if (![latDeg, lonDeg, separationDeg, tiltDeg, peakRadialField].every(Number.isFinite)) throw new RangeError('雙極參數需為有限值');
  if (Math.abs(latDeg) >= 90 || tiltDeg < 0 || tiltDeg >= 90) throw new RangeError('中心不得為極點；傾角需在 [0,90)');
  if (leadingPolarity !== 1 && leadingPolarity !== -1) throw new RangeError('極性需為 ±1');
  if (!(separationDeg > 0)) throw new RangeError('足點間距需 > 0');
  if (!(peakRadialField > 0)) throw new RangeError('場強峰值需 > 0');
  const depth = separationDeg * DEG_TO_RAD; // 足點間距 ≈ 深度（平面近似）
  if (!(depth < 0.5)) throw new RangeError('足點間距過大（平面近似失效；上限約 28°）');
  const dir = latLonToVec(latDeg, lonDeg);
  const lat = latDeg * DEG_TO_RAD;
  const lon = wrapLongitudeDeg(lonDeg) * DEG_TO_RAD;
  const east = vec3(-Math.sin(lon), Math.cos(lon), 0);
  const north = vec3(-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat));
  const hemiSign = Math.sign(latDeg);
  const tilt = (hemiSign === 0 ? 0 : tiltDeg) * DEG_TO_RAD;
  // 指向領先足點：自轉方向前方（+λ），並朝赤道傾斜
  const toLeading = normalize(addScaled(vec3(east.x * Math.cos(tilt), east.y * Math.cos(tilt), east.z * Math.cos(tilt)), north, -hemiSign * Math.sin(tilt)));
  const mag = (peakRadialField * depth ** 3) / BURIED_DIPOLE_PEAK_COEFF;
  if (!(mag > 0) || !Number.isFinite(mag) || !(1 - depth < 1)) throw new RangeError('雙極深度或磁矩超出可表示範圍');
  const moment = vec3(toLeading.x * mag * leadingPolarity, toLeading.y * mag * leadingPolarity, toLeading.z * mag * leadingPolarity);
  const position = vec3(dir.x * (1 - depth), dir.y * (1 - depth), dir.z * (1 - depth));
  const half = Math.tan(depth / 2); // 精確大圓足點間距；埋藏深度與峰值仍為平面近似
  return {
    spec,
    position,
    moment,
    depthRsun: depth,
    leadingFootDir: normalize(addScaled(dir, toLeading, half)),
    followingFootDir: normalize(addScaled(dir, toLeading, -half)),
  };
}

export function createMagneticModel(dipole: GlobalDipole | null, bipoles: readonly BipoleSpec[] = []): MagneticModel {
  if (dipole) {
    if (dipole.polarity !== 1 && dipole.polarity !== -1) throw new RangeError('極性需為 ±1');
    if (!(dipole.equatorialField >= 0) || !Number.isFinite(dipole.equatorialField)) throw new RangeError('B0 需為有限非負數');
    if (!Number.isFinite(dipole.axisTiltDeg) || !Number.isFinite(dipole.axisAzimuthDeg)) throw new RangeError('偶極軸角度需為有限值');
  }
  const axis = dipole ? dipoleAxis(dipole) : vec3(0, 0, 1);
  const k = dipole ? dipole.equatorialField * dipole.polarity : 0;
  return { dipole, dipoleMoment: vec3(axis.x * k, axis.y * k, axis.z * k), bipoles: bipoles.map(createBipole) };
}

/** 點偶極 m（位於 `origin`）在 p 的場：(3(m·r̂)r̂ − m)/r³。r≈0 回傳 NaN。 */
export function pointDipoleField(p: Vec3, m: Vec3, origin: Vec3 = vec3(0, 0, 0)): Vec3 {
  const rx = p.x - origin.x;
  const ry = p.y - origin.y;
  const rz = p.z - origin.z;
  const r2 = rx * rx + ry * ry + rz * rz;
  if (!(r2 > 1e-24)) return vec3(NaN, NaN, NaN);
  const r = Math.sqrt(r2);
  const mr = m.x * rx + m.y * ry + m.z * rz;
  const inv5 = 1 / (r2 * r2 * r);
  const inv3 = 1 / (r2 * r);
  return vec3(3 * mr * rx * inv5 - m.x * inv3, 3 * mr * ry * inv5 - m.y * inv3, 3 * mr * rz * inv5 - m.z * inv3);
}

/** 總場（無因次 B/B_ref）＝全域偶極＋所有活動區雙極。 */
export function fieldAt(model: MagneticModel, p: Vec3): Vec3 {
  if (!isFiniteVec(p)) return vec3(NaN, NaN, NaN);
  let b = model.dipole ? pointDipoleField(p, model.dipoleMoment) : vec3(0, 0, 0);
  for (const s of model.bipoles) {
    const f = pointDipoleField(p, s.moment, s.position);
    b = vec3(b.x + f.x, b.y + f.y, b.z + f.z);
  }
  return b;
}

/** 表面徑向場 B·r̂（無因次 B/B_ref），供極性驗證。 */
export function radialFieldAt(model: MagneticModel, p: Vec3): number {
  const r = Math.hypot(p.x, p.y, p.z);
  const b = fieldAt(model, p);
  return dot(b, p) / r;
}
