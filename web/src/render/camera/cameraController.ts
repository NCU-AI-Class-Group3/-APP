import { add, length, scale as mul, sub, vec3, ZERO, type Vec3 } from '../../core/vector';
import { adaptiveSpeed, FlyCamera, pushOutOfBodies, type FlyInput } from './flyCamera';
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
  /** 所有天體的位置與半徑（場景單位）：自由飛行防穿透用；省略時不做防穿透。 */
  readonly surfaces?: ReadonlyArray<{ readonly positionUnits: Vec3; readonly radiusUnits: number }>;
}

export interface CameraPose {
  readonly positionUnits: Vec3;
  readonly lookAtUnits: Vec3;
  /** 相機上方（單位向量，Three.js 軸向）。環繞模式固定為 +Y；自由飛行滾轉後會傾斜。 */
  readonly upUnits: Vec3;
}

const WORLD_UP: Vec3 = vec3(0, 1, 0);

export type FlightPhase = 'started' | 'arrived' | 'cancelled' | 'failed';
export type FlightReason = 'superseded' | 'user-input' | 'unknown-body' | 'scale-changed' | 'reset' | 'disposed';

/** 飛行事件（B 的建議語意；對應 A 草案的 SceneEvent.flight，多出 `failed`、`flightId`、`reason`）。 */
export interface FlightEvent {
  readonly flightId: number;
  readonly bodyId: string;
  readonly phase: FlightPhase;
  readonly reason?: FlightReason;
}

/** 尺度切換的換算結果（由 SceneLogic 依兩種尺度的天體位置算出；長度皆為新尺度的場景單位）。 */
export interface RescaleInput {
  readonly focusId: string;
  readonly focusPositionUnits: Vec3;
  /** 焦點天體半徑：新尺度 ÷ 舊尺度。 */
  readonly radiusRatio: number;
  /** 環繞距離換算（舊單位 → 新單位）。 */
  readonly distance: (oldUnits: number) => number;
  /** 自由飛行相機在新尺度的位置（環繞模式忽略）。 */
  readonly flyPositionUnits: Vec3;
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
/** 自由飛行最低速度（場景單位／秒）；靠近小天體時再隨其半徑縮小。 */
const MIN_SPEED_UNITS = 0.05;
export const MAX_SPEED_SCALE = 10;

interface Flight {
  readonly flightId: number;
  readonly bodyId: string;
}

/**
 * 相機控制核心（B；純 TypeScript、float64、無 React／Three.js）。
 * - orbit 模式：追蹤焦點天體（無延遲），切換焦點時只讓「切換瞬間的偏移」平滑衰減；旋轉、縮放、平移、flyTo 距離趨近。
 * - free 模式：第一人稱六自由度飛行（平移 3＋俯仰／偏航／滾轉），速度隨最近表面距離縮放（可再乘 speedScale）；
 *   位置隨焦點天體移動、不會進入天體內部；離開自由飛行時回到進入前的環繞視角。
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
  /** 自由飛行的隨動參考：上一幀焦點天體的位置。焦點天體移動（時間快轉、衛星公轉）時相機跟著平移，不會被甩開。 */
  private freeAnchor: { id: string; positionUnits: Vec3 } | null = null;
  /** 最後一幀看到的焦點（兩種模式都更新；進自由飛行時當作錨點）。 */
  private lastFocus: { id: string; positionUnits: Vec3 } | null = null;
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
    if (this.mode === 'free') {
      // 從自由飛行出發：環繞視角接在目前機位上（同一點、同一視線），再平順飛向目標；滾轉歸零
      this.mode = 'orbit';
      const { yawRad, pitchRad, positionUnits } = this.fly;
      this.orbit.yawRad = yawRad + Math.PI;
      this.orbit.pitchRad = -pitchRad;
      this.targetUnits = sub(positionUnits, sub(this.orbit.positionUnits(), this.orbit.targetUnits));
      this.trackedId = '';
    }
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

  /**
   * 尺度切換：場景單位、天體半徑與位置同時改變。保留觀察方向（yaw／pitch／roll 不動）與構圖：
   * 環繞距離與平移依焦點半徑換算，自由飛行位置由呼叫端換算。
   * 進行中的飛行以 cancelled(scale-changed) 結束，鏡頭直接定位到原目的地（不留在舊座標的半路上）。
   */
  rescale(r: RescaleInput, cancel = true): void {
    if (cancel) this.cancelFlight('scale-changed');
    const before = this.orbit.distanceUnits;
    this.orbit.distanceUnits = this.goalDistanceUnits !== null ? this.goalDistanceUnits * r.radiusRatio : r.distance(before);
    this.goalDistanceUnits = null;
    this.panOffsetUnits = mul(this.panOffsetUnits, this.orbit.distanceUnits / before);
    this.switchOffsetUnits = ZERO;
    this.targetUnits = r.focusPositionUnits;
    this.trackedId = r.focusId;
    this.orbit.follow(add(this.targetUnits, this.panOffsetUnits));
    this.fly.positionUnits = r.flyPositionUnits;
    this.lastFocus = { id: r.focusId, positionUnits: r.focusPositionUnits };
    this.freeAnchor = this.lastFocus; // 位移已換算完，下一幀不再補一次焦點位移
  }

  /** 首次對焦：直接到位（不補間）並清除追蹤偏移。 */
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

  /** 自由飛行：繞視線滾轉（rad；右滾為正）。環繞模式下無作用。 */
  roll(dRollRad: number): void {
    if (this.mode === 'free') this.fly.roll(dRollRad);
  }

  /** 自由飛行：水平復位（滾轉歸零、保留視線方向）。 */
  level(): void {
    if (this.mode === 'free') this.fly.level();
  }

  /** 自由飛行：把視線對準目前的焦點天體（不移動位置）。 */
  aimAtFocus(): void {
    if (this.mode === 'free' && this.freeAnchor) this.fly.lookToward(this.freeAnchor.positionUnits);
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
      this.fly.setYawPitch(this.orbit.yawRad + Math.PI, -this.orbit.pitchRad);
      // 錨點取環繞模式最後一幀的焦點位置：相機位置就是依那個位置算的。若設成 null，而焦點座標在下一幀前整體改變
      //（同一瞬間切換尺度：展示尺度 → 真實尺度），相機會留在舊座標——真實尺度下那裡是太陽旁邊。
      this.freeAnchor = this.lastFocus;
    }
    this.mode = mode;
  }

  /** 場景銷毀：進行中的飛行以 cancelled(disposed) 結束。 */
  dispose(): void {
    this.cancelFlight('disposed');
  }

  update(i: CameraFrameInput): CameraPose {
    this.lastFocus = { id: i.focusId, positionUnits: i.focusPositionUnits };
    if (this.mode === 'free') {
      const scale = Math.min(MAX_SPEED_SCALE, Math.max(MIN_SPEED_SCALE, i.speedScale ?? 1));
      // 隨焦點天體移動：相機位置是相對焦點的，世界時間快轉時不會被留在原地
      if (this.freeAnchor && this.freeAnchor.id === i.focusId) {
        const d = sub(i.focusPositionUnits, this.freeAnchor.positionUnits);
        if (Number.isFinite(d.x + d.y + d.z)) this.fly.positionUnits = add(this.fly.positionUnits, d);
      }
      this.freeAnchor = { id: i.focusId, positionUnits: i.focusPositionUnits };
      // 最近表面距離在隨動之後才量（時間快轉時，焦點一幀可移動數千單位）
      let near = i.surfaces?.length ? Infinity : i.nearestSurfaceUnits;
      let floor = MIN_SPEED_UNITS;
      for (const s of i.surfaces ?? []) {
        const gap = length(sub(this.fly.positionUnits, s.positionUnits)) - s.radiusUnits;
        if (gap < near) {
          near = gap;
          floor = Math.min(MIN_SPEED_UNITS, s.radiusUnits * 0.2); // 小天體旁的最低速度隨半徑縮小，否則一秒就飛過頭
        }
      }
      near = Math.max(near, 0);
      const speed = adaptiveSpeed(near, 0.8, floor) * (i.boost ? 5 : 1) * scale;
      // 單幀位移不超過到最近表面的距離：加速或低幀率時不會整顆穿過去
      const cap = i.surfaces?.length ? Math.max(floor, (0.9 * near) / Math.max(i.dtSeconds, 1e-6)) : Infinity;
      this.fly.step(i.dtSeconds, i.flyInput, Math.min(speed, cap));
      if (i.surfaces) this.fly.positionUnits = pushOutOfBodies(this.fly.positionUnits, i.surfaces);
      return { positionUnits: this.fly.positionUnits, lookAtUnits: add(this.fly.positionUnits, this.fly.direction()), upUnits: this.fly.up() };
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
    return { positionUnits: this.orbit.positionUnits(), lookAtUnits: this.orbit.targetUnits, upUnits: WORLD_UP };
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
