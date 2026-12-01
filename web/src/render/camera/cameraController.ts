import { add, sub, vec3, ZERO, type Vec3 } from '../../core/vector';
import { adaptiveSpeed, FlyCamera, type FlyInput } from './flyCamera';
import { OrbitCamera } from './orbitCamera';

export type CameraMode = 'orbit' | 'free';

export interface CameraFrameInput {
  readonly dtSeconds: number;
  /** 焦點天體的場景世界座標（場景單位、Three.js 軸向、float64）。 */
  readonly focusId: string;
  readonly focusPositionUnits: Vec3;
  /** 自由飛行速度縮放用：相機到最近天體表面的距離（場景單位）。 */
  readonly nearestSurfaceUnits: number;
  readonly flyInput: FlyInput;
  readonly boost: boolean;
}

export interface CameraPose {
  readonly positionUnits: Vec3;
  readonly lookAtUnits: Vec3;
}

/** 對焦距離 = 天體場景半徑的倍數。 */
export const FOCUS_DISTANCE_RADII = 4;
/** 指數趨近速率（1/秒）。 */
export const APPROACH_RATE_PER_SECOND = 6;

/**
 * 相機控制核心（B，Phase 0 移植；純 TypeScript、float64、無 React／Three.js）。
 * - orbit 模式：追蹤焦點天體（無延遲），切換焦點時只讓「切換瞬間的偏移」平滑衰減；支援旋轉、縮放、平移、flyTo 距離趨近。
 * - free 模式：第一人稱自由飛行，速度隨最近表面距離縮放。
 * 所有座標為場景單位 + Three.js 軸向；渲染層再經 renderSpace 減去相機位置（camera-relative）。
 */
export class CameraController {
  readonly orbit = new OrbitCamera({ distanceUnits: 100, pitchRad: 0.5 });
  readonly fly = new FlyCamera();
  mode: CameraMode = 'orbit';
  panOffsetUnits: Vec3 = ZERO;

  private targetUnits: Vec3 = ZERO;
  private switchOffsetUnits: Vec3 = ZERO;
  private trackedId: string | null = null;
  private goalDistanceUnits: number | null = null;

  /** flyTo：對焦距離趨近到焦點半徑的 FOCUS_DISTANCE_RADII 倍，並清除平移。 */
  flyToRadius(radiusUnits: number): void {
    this.panOffsetUnits = ZERO;
    this.goalDistanceUnits = radiusUnits * FOCUS_DISTANCE_RADII;
    if (this.mode === 'free') this.mode = 'orbit';
  }

  /** 尺度切換：距離單位整體改變，直接對焦（不補間）並清除追蹤偏移。 */
  snapToRadius(radiusUnits: number): void {
    this.panOffsetUnits = ZERO;
    this.switchOffsetUnits = ZERO;
    this.trackedId = null;
    this.goalDistanceUnits = null;
    this.orbit.distanceUnits = radiusUnits * FOCUS_DISTANCE_RADII;
  }

  rotate(dYawRad: number, dPitchRad: number): void {
    if (this.mode === 'free') this.fly.look(dYawRad, dPitchRad);
    else this.orbit.rotate(dYawRad, dPitchRad);
  }

  zoom(factor: number): void {
    if (this.mode === 'free') return;
    this.goalDistanceUnits = null;
    this.orbit.zoom(factor);
  }

  /** 在相機平面平移（像素位移 → 場景單位，比例與目前距離成正比）。 */
  pan(dxPx: number, dyPx: number): void {
    if (this.mode === 'free') return;
    const k = this.orbit.distanceUnits * 0.0016;
    const rx = Math.cos(this.orbit.yawRad);
    const rz = -Math.sin(this.orbit.yawRad);
    this.panOffsetUnits = vec3(this.panOffsetUnits.x - rx * dxPx * k, this.panOffsetUnits.y + dyPx * k, this.panOffsetUnits.z - rz * dxPx * k);
  }

  toggleFree(): void {
    if (this.mode === 'orbit') {
      const p = this.orbit.positionUnits();
      this.fly.positionUnits = add(p, this.panOffsetUnits);
      this.fly.yawRad = this.orbit.yawRad + Math.PI;
      this.fly.pitchRad = -this.orbit.pitchRad;
      this.mode = 'free';
    } else {
      this.mode = 'orbit';
    }
  }

  update(i: CameraFrameInput): CameraPose {
    if (this.mode === 'free') {
      const speed = adaptiveSpeed(Math.max(i.nearestSurfaceUnits, 0)) * (i.boost ? 5 : 1);
      this.fly.step(i.dtSeconds, i.flyInput, speed);
      return { positionUnits: this.fly.positionUnits, lookAtUnits: add(this.fly.positionUnits, this.fly.direction()) };
    }
    const f = 1 - Math.exp(-i.dtSeconds * APPROACH_RATE_PER_SECOND);
    if (this.trackedId !== i.focusId) {
      this.switchOffsetUnits = this.trackedId === null ? ZERO : sub(this.targetUnits, i.focusPositionUnits);
      this.trackedId = i.focusId;
    }
    this.switchOffsetUnits = vec3(this.switchOffsetUnits.x * (1 - f), this.switchOffsetUnits.y * (1 - f), this.switchOffsetUnits.z * (1 - f));
    this.targetUnits = add(i.focusPositionUnits, this.switchOffsetUnits);
    if (this.goalDistanceUnits !== null) {
      this.orbit.distanceUnits += (this.goalDistanceUnits - this.orbit.distanceUnits) * f;
    }
    this.orbit.follow(add(this.targetUnits, this.panOffsetUnits));
    return { positionUnits: this.orbit.positionUnits(), lookAtUnits: this.orbit.targetUnits };
  }
}
