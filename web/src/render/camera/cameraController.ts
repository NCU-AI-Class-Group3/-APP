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
  /** 自由飛行速度倍率（預設 1）。 */
  readonly speedScale?: number;
}

export interface CameraPose {
  readonly positionUnits: Vec3;
  readonly lookAtUnits: Vec3;
}

export type FlightPhase = 'started' | 'arrived' | 'cancelled' | 'failed';
export type FlightReason = 'superseded' | 'user-input' | 'unknown-body' | 'scale-changed' | 'reset' | 'disposed';

/** 飛行事件（B 的建議語意；對應 A 草案的 SceneEvent.flight，多出 `failed`、`flightId`、`reason`）。 */
export interface FlightEvent {
  readonly flightId: number;
  readonly bodyId: string;
  readonly phase: FlightPhase;
  readonly reason?: FlightReason;
}

/** 對焦距離 = 天體場景半徑的倍數。 */
export const FOCUS_DISTANCE_RADII = 4;
/** 指數趨近速率（1/秒）。 */
export const APPROACH_RATE_PER_SECOND = 6;
/** 抵達判定：距離與切換偏移都小於目標距離的此比例。 */
export const ARRIVE_TOLERANCE = 0.01;

export const DEFAULT_YAW_RAD = 0;
export const DEFAULT_PITCH_RAD = 0.5;
export const MIN_SPEED_SCALE = 0.1;
export const MAX_SPEED_SCALE = 10;

interface Flight {
  readonly flightId: number;
  readonly bodyId: string;
}

/**
 * 相機控制核心（B；純 TypeScript、float64、無 React／Three.js）。
 * - orbit 模式：追蹤焦點天體（無延遲），切換焦點時只讓「切換瞬間的偏移」平滑衰減；旋轉、縮放、平移、flyTo 距離趨近。
 * - free 模式：第一人稱自由飛行，速度隨最近表面距離縮放（可再乘 speedScale）。
 * - 飛行事件：`flyTo()` 產生 started（並對前一個進行中的飛行產生 cancelled(superseded)）；距離與切換偏移趨近完成時
 *   產生 arrived；使用者縮放／平移／進入自由飛行、尺度切換、重設相機則產生 cancelled(reason)。事件以 `drainEvents()` 取出。
 */
export class CameraController {
  readonly orbit = new OrbitCamera({ distanceUnits: 100, pitchRad: DEFAULT_PITCH_RAD });
  readonly fly = new FlyCamera();
  mode: CameraMode = 'orbit';
  panOffsetUnits: Vec3 = ZERO;

  private targetUnits: Vec3 = ZERO;
  private switchOffsetUnits: Vec3 = ZERO;
  private trackedId: string | null = null;
  private goalDistanceUnits: number | null = null;
  private flight: Flight | null = null;
  private nextFlightId = 1;
  private events: FlightEvent[] = [];

  /** 目前進行中的飛行（供除錯／狀態回報）。 */
  get activeFlight(): Readonly<Flight> | null {
    return this.flight;
  }

  /** 取出並清空尚未被讀取的飛行事件（依發生順序）。 */
  drainEvents(): FlightEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /**
   * flyTo：開始飛往 `bodyId`，距離趨近到其半徑的 FOCUS_DISTANCE_RADII 倍，並清除平移。
   * `animate=false`（減少動態效果）時直接到位，started／arrived 連續發出。
   */
  flyTo(bodyId: string, radiusUnits: number, animate = true): void {
    this.cancelFlight('superseded');
    const flight: Flight = { flightId: this.nextFlightId++, bodyId };
    this.panOffsetUnits = ZERO;
    if (this.mode === 'free') this.mode = 'orbit';
    this.events.push({ flightId: flight.flightId, bodyId, phase: 'started' });
    if (!animate) {
      this.orbit.distanceUnits = radiusUnits * FOCUS_DISTANCE_RADII;
      this.goalDistanceUnits = null;
      this.switchOffsetUnits = ZERO;
      this.trackedId = null; // 下一幀直接貼齊新焦點
      this.events.push({ flightId: flight.flightId, bodyId, phase: 'arrived' });
      return;
    }
    this.flight = flight;
    this.goalDistanceUnits = radiusUnits * FOCUS_DISTANCE_RADII;
  }

  /** 飛行失敗（例如未知天體）：只發出事件，相機不動。 */
  failFlight(bodyId: string, reason: FlightReason = 'unknown-body'): void {
    this.cancelFlight('superseded');
    this.events.push({ flightId: this.nextFlightId++, bodyId, phase: 'failed', reason });
  }

  /** 尺度切換：距離單位整體改變，直接對焦（不補間）並清除追蹤偏移。 */
  snapToRadius(radiusUnits: number): void {
    this.cancelFlight('scale-changed');
    this.panOffsetUnits = ZERO;
    this.switchOffsetUnits = ZERO;
    this.trackedId = null;
    this.goalDistanceUnits = null;
    this.orbit.distanceUnits = radiusUnits * FOCUS_DISTANCE_RADII;
  }

  /** 重設相機：回到預設角度、清除平移、回到軌道模式，距離趨近預設對焦距離（無飛行事件）。 */
  reset(radiusUnits: number): void {
    this.cancelFlight('reset');
    this.mode = 'orbit';
    this.panOffsetUnits = ZERO;
    this.orbit.yawRad = DEFAULT_YAW_RAD;
    this.orbit.pitchRad = DEFAULT_PITCH_RAD;
    this.goalDistanceUnits = radiusUnits * FOCUS_DISTANCE_RADII;
  }

  rotate(dYawRad: number, dPitchRad: number): void {
    if (this.mode === 'free') this.fly.look(dYawRad, dPitchRad);
    else this.orbit.rotate(dYawRad, dPitchRad);
  }

  zoom(factor: number): void {
    if (this.mode === 'free') return;
    this.cancelFlight('user-input');
    this.goalDistanceUnits = null;
    this.orbit.zoom(factor);
  }

  /** 在相機平面平移（像素位移 → 場景單位，比例與目前距離成正比）。 */
  pan(dxPx: number, dyPx: number): void {
    if (this.mode === 'free') return;
    this.cancelFlight('user-input');
    const k = this.orbit.distanceUnits * 0.0016;
    const rx = Math.cos(this.orbit.yawRad);
    const rz = -Math.sin(this.orbit.yawRad);
    this.panOffsetUnits = vec3(this.panOffsetUnits.x - rx * dxPx * k, this.panOffsetUnits.y + dyPx * k, this.panOffsetUnits.z - rz * dxPx * k);
  }

  toggleFree(): void {
    this.setMode(this.mode === 'orbit' ? 'free' : 'orbit');
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    if (mode === 'free') {
      this.cancelFlight('user-input');
      const p = this.orbit.positionUnits();
      this.fly.positionUnits = add(p, this.panOffsetUnits);
      this.fly.yawRad = this.orbit.yawRad + Math.PI;
      this.fly.pitchRad = -this.orbit.pitchRad;
    }
    this.mode = mode;
  }

  /** 場景銷毀：進行中的飛行以 cancelled(disposed) 結束。 */
  dispose(): void {
    this.cancelFlight('disposed');
  }

  update(i: CameraFrameInput): CameraPose {
    if (this.mode === 'free') {
      const scale = Math.min(MAX_SPEED_SCALE, Math.max(MIN_SPEED_SCALE, i.speedScale ?? 1));
      const speed = adaptiveSpeed(Math.max(i.nearestSurfaceUnits, 0)) * (i.boost ? 5 : 1) * scale;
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
      this.checkArrived();
    }
    this.orbit.follow(add(this.targetUnits, this.panOffsetUnits));
    return { positionUnits: this.orbit.positionUnits(), lookAtUnits: this.orbit.targetUnits };
  }

  private checkArrived(): void {
    const goal = this.goalDistanceUnits;
    if (goal === null) return;
    const tol = goal * ARRIVE_TOLERANCE;
    if (!this.flight) {
      // reset 等無飛行事件的趨近：到位後釋放目標距離，之後不再干預手動縮放。
      if (Math.abs(this.orbit.distanceUnits - goal) <= tol) this.goalDistanceUnits = null;
      return;
    }
    const offset = Math.hypot(this.switchOffsetUnits.x, this.switchOffsetUnits.y, this.switchOffsetUnits.z);
    if (Math.abs(this.orbit.distanceUnits - goal) <= tol && offset <= tol) {
      this.events.push({ flightId: this.flight.flightId, bodyId: this.flight.bodyId, phase: 'arrived' });
      this.flight = null;
      this.goalDistanceUnits = null;
      this.orbit.distanceUnits = goal;
    }
  }

  private cancelFlight(reason: FlightReason): void {
    if (!this.flight) return;
    this.events.push({ flightId: this.flight.flightId, bodyId: this.flight.bodyId, phase: 'cancelled', reason });
    this.flight = null;
  }
}
