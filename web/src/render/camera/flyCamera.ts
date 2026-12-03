import { vec3, type Vec3 } from '../../core/vector';

/** 自由飛行相機數學（B，Phase 0 移植）。座標：場景單位、Three.js 軸向、float64。 */
export interface FlyInput {
  readonly fwd?: boolean;
  readonly back?: boolean;
  readonly left?: boolean;
  readonly right?: boolean;
  readonly up?: boolean;
  readonly down?: boolean;
}

const PITCH_LIMIT_RAD = Math.PI / 2 - 0.01;

export class FlyCamera {
  positionUnits: Vec3;
  yawRad: number;
  pitchRad: number;

  constructor(positionUnits: Vec3 = vec3(0, 0, 0), yawRad = 0, pitchRad = 0) {
    this.positionUnits = positionUnits;
    this.yawRad = yawRad;
    this.pitchRad = pitchRad;
  }

  look(dYawRad: number, dPitchRad: number): void {
    this.yawRad += dYawRad;
    this.pitchRad = Math.min(PITCH_LIMIT_RAD, Math.max(-PITCH_LIMIT_RAD, this.pitchRad + dPitchRad));
  }

  direction(): Vec3 {
    const cp = Math.cos(this.pitchRad);
    return vec3(cp * Math.sin(this.yawRad), Math.sin(this.pitchRad), cp * Math.cos(this.yawRad));
  }

  right(): Vec3 {
    return vec3(Math.cos(this.yawRad), 0, -Math.sin(this.yawRad));
  }

  /** 依輸入移動；speedUnitsPerSecond 為場景單位／秒。 */
  step(dtSeconds: number, input: FlyInput, speedUnitsPerSecond: number): void {
    const d = this.direction();
    const r = this.right();
    const f = (input.fwd ? 1 : 0) - (input.back ? 1 : 0);
    const s = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const u = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    const k = speedUnitsPerSecond * dtSeconds;
    const p = this.positionUnits;
    this.positionUnits = vec3(p.x + (d.x * f + r.x * s) * k, p.y + (d.y * f + r.y * s + u) * k, p.z + (d.z * f + r.z * s) * k);
  }
}

/** 速度隨「到最近天體表面的距離」縮放，讓各尺度的飛行手感一致。 */
export function adaptiveSpeed(distToSurfaceUnits: number, factor = 0.8, minSpeedUnitsPerSecond = 0.05): number {
  return Math.max(minSpeedUnitsPerSecond, distToSurfaceUnits * factor);
}
