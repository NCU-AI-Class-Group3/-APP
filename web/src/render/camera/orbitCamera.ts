import { vec3, ZERO, type Vec3 } from '../../core/vector';

/**
 * 軌道相機數學（B，Phase 0 移植）：目標點 + 球座標。與 Three.js、React 無關，可單元測試。
 * 座標為「場景單位、Three.js 軸向（Y 朝上）」，float64。
 */
export interface OrbitCameraOptions {
  readonly distanceUnits?: number;
  readonly yawRad?: number;
  readonly pitchRad?: number;
  readonly minDistanceUnits?: number;
  readonly maxDistanceUnits?: number;
}

const PITCH_LIMIT_RAD = Math.PI / 2 - 0.01;

export class OrbitCamera {
  distanceUnits: number;
  yawRad: number;
  pitchRad: number;
  minDistanceUnits: number;
  maxDistanceUnits: number;
  targetUnits: Vec3 = ZERO;

  constructor(o: OrbitCameraOptions = {}) {
    this.distanceUnits = o.distanceUnits ?? 100;
    this.yawRad = o.yawRad ?? 0;
    this.pitchRad = o.pitchRad ?? 0.3;
    this.minDistanceUnits = o.minDistanceUnits ?? 1e-3;
    this.maxDistanceUnits = o.maxDistanceUnits ?? 1e9;
  }

  rotate(dYawRad: number, dPitchRad: number): void {
    this.yawRad += dYawRad;
    this.pitchRad = Math.min(PITCH_LIMIT_RAD, Math.max(-PITCH_LIMIT_RAD, this.pitchRad + dPitchRad));
  }

  /** 指數縮放：同樣的滾輪量在任何尺度都有相同手感。 */
  zoom(factor: number): void {
    this.distanceUnits = Math.min(this.maxDistanceUnits, Math.max(this.minDistanceUnits, this.distanceUnits * factor));
  }

  follow(targetUnits: Vec3): void {
    this.targetUnits = targetUnits;
  }

  positionUnits(): Vec3 {
    const cp = Math.cos(this.pitchRad);
    const d = this.distanceUnits;
    const t = this.targetUnits;
    return vec3(t.x + d * cp * Math.sin(this.yawRad), t.y + d * Math.sin(this.pitchRad), t.z + d * cp * Math.cos(this.yawRad));
  }
}
