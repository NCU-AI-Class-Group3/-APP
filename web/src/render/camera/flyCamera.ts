import { vec3, type Vec3 } from '../../core/vector';

/**
 * 自由飛行相機數學（B，Phase 0 移植；Batch E2 擴充為六自由度）。座標：場景單位、Three.js 軸向、float64。
 *
 * 姿態以單位四元數保存（相機局部 −Z 為前、+Y 為上、+X 為右），六個自由度：
 * 平移 3（前後、左右、升降，全部沿相機**局部**軸）＋旋轉 3（偏航、俯仰、滾轉）。
 *
 * 兩種視角控制：
 * - **水平鎖定**（預設，`leveled === true`）：偏航繞世界 +Y、俯仰限制在 ±89.4°，地平線保持水平——與原本五自由度的手感相同。
 * - **全自由**（做過滾轉之後）：偏航／俯仰／滾轉都繞相機局部軸，沒有俯仰上限，越過極點不會翻轉或卡住。
 *   `level()` 把滾轉歸零並回到水平鎖定。
 * 每次旋轉後重新正規化四元數，長時間旋轉不會累積誤差。
 */
export interface FlyInput {
  readonly fwd?: boolean;
  readonly back?: boolean;
  readonly left?: boolean;
  readonly right?: boolean;
  readonly up?: boolean;
  readonly down?: boolean;
  /** 滾轉（繞視線）：左＝逆時針（畫面順時針轉動）。 */
  readonly rollLeft?: boolean;
  readonly rollRight?: boolean;
}

const PITCH_LIMIT_RAD = Math.PI / 2 - 0.01;
/** 鍵盤滾轉角速度（rad/s）。 */
export const ROLL_RATE_RAD_PER_SECOND = 1.2;

interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

const qMul = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

const qAxis = (x: number, y: number, z: number, angleRad: number): Quat => {
  const s = Math.sin(angleRad / 2);
  return { x: x * s, y: y * s, z: z * s, w: Math.cos(angleRad / 2) };
};

const qNorm = (q: Quat): Quat => {
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
};

/** 以四元數旋轉向量。 */
const qRot = (q: Quat, v: Vec3): Vec3 => {
  const { x, y, z, w } = q;
  const tx = 2 * (y * v.z - z * v.y);
  const ty = 2 * (z * v.x - x * v.z);
  const tz = 2 * (x * v.y - y * v.x);
  return vec3(v.x + w * tx + (y * tz - z * ty), v.y + w * ty + (z * tx - x * tz), v.z + w * tz + (x * ty - y * tx));
};

/** 偏航 yaw、俯仰 pitch（無滾轉）的姿態：前方 = (cos p·sin y, sin p, cos p·cos y)。 */
const fromYawPitch = (yawRad: number, pitchRad: number): Quat =>
  // 局部前方是 −Z：先繞 X 俯仰，再繞世界 Y 偏航（+π 讓 yaw=0 朝 +Z，沿用原本的定義）
  qNorm(qMul(qAxis(0, 1, 0, yawRad + Math.PI), qAxis(1, 0, 0, pitchRad)));

export class FlyCamera {
  positionUnits: Vec3;
  private q: Quat;
  private _leveled = true;

  constructor(positionUnits: Vec3 = vec3(0, 0, 0), yawRad = 0, pitchRad = 0) {
    this.positionUnits = positionUnits;
    this.q = fromYawPitch(yawRad, pitchRad);
  }

  /** 是否處於水平鎖定（沒有滾轉）。 */
  get leveled(): boolean {
    return this._leveled;
  }

  get yawRad(): number {
    const d = this.direction();
    return Math.atan2(d.x, d.z);
  }

  set yawRad(v: number) {
    this.setYawPitch(v, this.pitchRad);
  }

  get pitchRad(): number {
    return Math.asin(Math.max(-1, Math.min(1, this.direction().y)));
  }

  set pitchRad(v: number) {
    this.setYawPitch(this.yawRad, v);
  }

  /** 滾轉角（rad）：相機的上方相對「不滾轉時的上方」繞視線轉了多少；右滾為正。 */
  get rollRad(): number {
    const f = this.direction();
    const u = this.up();
    // 不滾轉時的右方：世界 +Y × 前方的反向；視線接近垂直時以目前的右方為準（滾轉無定義，回傳 0）
    const hx = -f.z;
    const hz = f.x;
    const hn = Math.hypot(hx, hz);
    if (hn < 1e-6) return 0;
    const r0 = vec3(hx / hn, 0, hz / hn);
    const u0 = vec3(r0.y * f.z - r0.z * f.y, r0.z * f.x - r0.x * f.z, r0.x * f.y - r0.y * f.x);
    const cos = u.x * u0.x + u.y * u0.y + u.z * u0.z;
    const sin = u.x * r0.x + u.y * r0.y + u.z * r0.z;
    return Math.atan2(sin, cos);
  }

  /** 設定無滾轉的姿態（回到水平鎖定）。 */
  setYawPitch(yawRad: number, pitchRad: number): void {
    this.q = fromYawPitch(yawRad, Math.min(PITCH_LIMIT_RAD, Math.max(-PITCH_LIMIT_RAD, pitchRad)));
    this._leveled = true;
  }

  /** 視角轉動：正的 dYaw 向左轉、正的 dPitch 向上看。 */
  look(dYawRad: number, dPitchRad: number): void {
    if (this._leveled) {
      this.setYawPitch(this.yawRad + dYawRad, this.pitchRad + dPitchRad);
      return;
    }
    this.q = qNorm(qMul(this.q, qMul(qAxis(0, 1, 0, dYawRad), qAxis(1, 0, 0, dPitchRad))));
  }

  /** 繞視線滾轉；正值向右滾（畫面逆時針轉）。之後偏航／俯仰改繞相機局部軸。 */
  roll(dRollRad: number): void {
    if (dRollRad === 0) return;
    this._leveled = false;
    this.q = qNorm(qMul(this.q, qAxis(0, 0, -1, dRollRad)));
  }

  /** 水平復位：保留視線方向，把滾轉歸零並回到水平鎖定。 */
  level(): void {
    const d = this.direction();
    this.setYawPitch(Math.atan2(d.x, d.z), Math.asin(Math.max(-1, Math.min(1, d.y))));
  }

  /** 對準目標：視線轉向 `targetUnits`（水平復位）。目標與相機重合時不動作。 */
  lookToward(targetUnits: Vec3): void {
    const dx = targetUnits.x - this.positionUnits.x;
    const dy = targetUnits.y - this.positionUnits.y;
    const dz = targetUnits.z - this.positionUnits.z;
    const n = Math.hypot(dx, dy, dz);
    if (!(n > 0) || !Number.isFinite(n)) return;
    this.setYawPitch(Math.atan2(dx, dz), Math.asin(Math.max(-1, Math.min(1, dy / n))));
  }

  direction(): Vec3 {
    return qRot(this.q, vec3(0, 0, -1));
  }

  right(): Vec3 {
    return qRot(this.q, vec3(1, 0, 0));
  }

  up(): Vec3 {
    return qRot(this.q, vec3(0, 1, 0));
  }

  /**
   * 依輸入移動與滾轉；speedUnitsPerSecond 為場景單位／秒。位移 = 速度 × dt，與幀率無關；
   * 六個方向都沿相機局部軸（前後＝視線、左右＝右方、升降＝相機上方）。
   */
  step(dtSeconds: number, input: FlyInput, speedUnitsPerSecond: number): void {
    const rollDir = (input.rollRight ? 1 : 0) - (input.rollLeft ? 1 : 0);
    if (rollDir !== 0) this.roll(rollDir * ROLL_RATE_RAD_PER_SECOND * dtSeconds);
    const d = this.direction();
    const r = this.right();
    const upv = this.up();
    const f = (input.fwd ? 1 : 0) - (input.back ? 1 : 0);
    const s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const u = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    if (f === 0 && s === 0 && u === 0) return;
    const k = speedUnitsPerSecond * dtSeconds;
    const p = this.positionUnits;
    this.positionUnits = vec3(p.x + (d.x * f + r.x * s + upv.x * u) * k, p.y + (d.y * f + r.y * s + upv.y * u) * k, p.z + (d.z * f + r.z * s + upv.z * u) * k);
  }
}

/** 速度隨「到最近天體表面的距離」縮放，讓各尺度的飛行手感一致。 */
export function adaptiveSpeed(distToSurfaceUnits: number, factor = 0.8, minSpeedUnitsPerSecond = 0.05): number {
  return Math.max(minSpeedUnitsPerSecond, distToSurfaceUnits * factor);
}

/**
 * 防穿透：相機落在任一天體的安全球殼（半徑 × `clearance`）內時，沿徑向推回殼面；回傳修正後的位置。
 * 剛好在球心時沿 +Y 推出。只處理自由飛行；受控的內部剖面模式不經過這裡。
 */
export function pushOutOfBodies(positionUnits: Vec3, bodies: ReadonlyArray<{ readonly positionUnits: Vec3; readonly radiusUnits: number }>, clearance = 1.02): Vec3 {
  let p = positionUnits;
  for (const b of bodies) {
    const dx = p.x - b.positionUnits.x;
    const dy = p.y - b.positionUnits.y;
    const dz = p.z - b.positionUnits.z;
    const d = Math.hypot(dx, dy, dz);
    const min = b.radiusUnits * clearance;
    if (d >= min) continue;
    if (d < 1e-12) p = vec3(b.positionUnits.x, b.positionUnits.y + min, b.positionUnits.z);
    else p = vec3(b.positionUnits.x + (dx / d) * min, b.positionUnits.y + (dy / d) * min, b.positionUnits.z + (dz / d) * min);
  }
  return p;
}
