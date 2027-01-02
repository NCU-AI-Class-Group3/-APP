import type { SceneEvent, SceneFrameInput } from '../contracts/scene';
import type { BodyId, CelestialBody } from '../core/types';
import { add, length, scale, sub, ZERO, type Vec3 } from '../core/vector';
import { ARRIVE_TOLERANCE, CameraController, FOCUS_DISTANCE_RADII, type CameraMode, type FlightEvent, type FlightPhase, type FlightReason, MAX_SPEED_SCALE, MIN_SPEED_SCALE } from './camera/cameraController';
import type { FlyInput } from './camera/flyCamera';
import { orbitPeriodFor, rotationAngleFor } from './bodyExtras';
import { convertRadii, SCALE_CONFIGS, SCALE_NEAR_RADII, toRenderPosition, type ScaleMode } from './renderSpace';
import { isQualityLevel, type QualityLevel } from './quality';
import {
  allWorldPositions,
  heliocentricIcrfToSceneWorld,
  nearestSurfaceDistanceUnits,
  OrbitSampleCache,
  threeAxesToEcliptic,
  worldToThree,
} from './sceneModel';
import type { EphemerisProvider } from '../contracts/ephemeris';

/**
 * 場景邏輯核心（B）：與 WebGL／DOM／React 完全無關的狀態機，因此可在單元測試中完整驗證。
 * 持有相機控制、選取、顯示開關、飛行事件；每幀 `frame()` 產生「已扣除相機位置（camera-relative）」的渲染模型，
 * Three.js 外殼（`sceneController.ts`）只負責把這個模型寫進 GPU 物件。
 */

/** 場景指令（相機／顯示層；**不是**全域 Command）。B 的建議，待 A 定案後才成為共用介面。 */
export type SceneCommand =
  | { readonly type: 'setCameraMode'; readonly mode: CameraMode }
  | { readonly type: 'setFlySpeedScale'; readonly scale: number }
  | { readonly type: 'showOrbits'; readonly visible: boolean }
  | { readonly type: 'showLabels'; readonly visible: boolean }
  | { readonly type: 'resetCamera' }
  | { readonly type: 'setQuality'; readonly quality: QualityLevel };
// 減少動態效果改由 SceneFrameInput.reducedMotion 傳入（INTERFACES §5 v1），不再是場景指令。

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** 驗證外部輸入（AI／URL／測試資料）；不合法回傳 null。 */
export function parseSceneCommand(input: unknown): SceneCommand | null {
  if (!isObj(input)) return null;
  switch (input.type) {
    case 'setCameraMode':
      return input.mode === 'orbit' || input.mode === 'free' ? { type: 'setCameraMode', mode: input.mode } : null;
    case 'setFlySpeedScale':
      return typeof input.scale === 'number' && Number.isFinite(input.scale) && input.scale > 0 ? { type: 'setFlySpeedScale', scale: input.scale } : null;
    case 'showOrbits':
      return typeof input.visible === 'boolean' ? { type: 'showOrbits', visible: input.visible } : null;
    case 'showLabels':
      return typeof input.visible === 'boolean' ? { type: 'showLabels', visible: input.visible } : null;
    case 'resetCamera':
      return { type: 'resetCamera' };
    case 'setQuality':
      return isQualityLevel(input.quality) ? { type: 'setQuality', quality: input.quality } : null;
    default:
      return null;
  }
}

/** A 的 `SceneEvent.flight` 的超集合：多出 `failed`、`flightId`、`reason`（B 的建議，待 A 定案）。 */
export interface RenderFlightEvent {
  readonly type: 'flight';
  readonly bodyId: BodyId;
  readonly phase: FlightPhase;
  readonly flightId?: number;
  /** 觸發這次飛行的 focus 指令 requestId（INTERFACES §5 v1）；場景自行發起（例如首次對焦）時為 null。 */
  readonly requestId: string | null;
  readonly reason?: FlightReason;
}

export type RenderSceneEvent =
  | Exclude<SceneEvent, { readonly type: 'flight' }>
  | RenderFlightEvent
  | { readonly type: 'cameraMode'; readonly mode: CameraMode }
  | Extract<SceneEvent, { readonly type: 'camera' }>;

/** 相機事件節流間隔（INTERFACES §5：≤ 4 Hz）。 */
export const CAMERA_EVENT_INTERVAL_S = 0.25;

/** 軌道相機到焦點天體中心的最小距離（天體半徑倍數）：避免穿入天體表面。 */
export const MIN_SURFACE_DISTANCE_RADII = 1.02;

export interface FrameBody {
  readonly body: CelestialBody;
  /** 相機相對座標（Three.js 軸向、場景單位），可直接寫入 Object3D.position。 */
  readonly renderPosition: Vec3;
  readonly radiusUnits: number;
  readonly rotationRad: number;
}

export interface FrameOrbit {
  readonly id: BodyId;
  /** 相機相對座標的軌道點（Three.js 軸向）。 */
  readonly points: readonly Vec3[];
  readonly focus: boolean;
  readonly selected: boolean;
}

export interface FrameModel {
  readonly mode: CameraMode;
  readonly focusId: BodyId;
  readonly selectedId: BodyId | null;
  readonly scaleMode: ScaleMode;
  readonly bodies: readonly FrameBody[];
  readonly orbits: readonly FrameOrbit[];
  /** 相機注視點（相機相對座標）。 */
  readonly lookAt: Vec3;
  /** 相機上方（單位向量，Three.js 軸向）；自由飛行滾轉後不再是 +Y。 */
  readonly up: Vec3;
  readonly cameraDistanceUnits: number;
}

export class SceneLogic {
  readonly camera = new CameraController();
  selectedId: BodyId | null = null;
  orbitsVisible = true;
  labelsVisible = true;
  flySpeedScale = 1;
  reducedMotion = false;

  private input: SceneFrameInput | null = null;
  private focusId: BodyId;
  /** 即時讀取：擴充目錄（Batch G）載入後天體會增加。 */
  private get bodies(): readonly CelestialBody[] {
    return this.provider.listBodies();
  }
  /** 最近一次定位相機時所用的天體位置（Three.js 軸向）：尺度切換時，舊機位是相對這一份座標的。 */
  private world: { readonly mode: ScaleMode; readonly at: ReadonlyMap<BodyId, Vec3> } | null = null;
  private readonly orbitCache: OrbitSampleCache;
  private listeners = new Set<(e: RenderSceneEvent) => void>();
  /** flightId → requestId（A 整合：v1 契約要求 flight 事件帶回 focus 的 requestId）。 */
  private readonly flightRequests = new Map<number, string | null>();
  /** 下一個 started／failed 事件要對應的 requestId。 */
  private pendingRequestId: string | null = null;
  private cameraEventElapsedS = Number.POSITIVE_INFINITY;

  constructor(private readonly provider: EphemerisProvider) {
    this.focusId = this.bodies[0]?.id ?? 'sun';
    this.orbitCache = new OrbitSampleCache(provider);
  }

  subscribe(listener: (e: RenderSceneEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(e: RenderSceneEvent): void {
    for (const l of [...this.listeners]) l(e);
  }

  get currentFocusId(): BodyId {
    return this.focusId;
  }

  private known(id: BodyId): boolean {
    return this.bodies.some((b) => b.id === id);
  }

  private radiusOf(id: BodyId, mode: ScaleMode): number {
    const b = this.bodies.find((x) => x.id === id);
    return b ? SCALE_CONFIGS[mode].radiusToUnits(b) : 1;
  }

  private worldAt(jdTdb: number, mode: ScaleMode): Map<BodyId, Vec3> {
    const m = allWorldPositions(this.provider, jdTdb, mode);
    for (const [id, p] of m) m.set(id, worldToThree(p));
    return m;
  }

  /**
   * 尺度切換（BUG-02）。錨定策略（docs/ARCHITECTURE.md §3）：
   * - 環繞：錨點＝焦點天體，保留半徑倍數距離；焦點是太陽且拉遠時改保留物理距離（行星版面不變）。
   * - 自由飛行：錨點＝換算成展示尺度後「以半徑計最近」的天體（畫面上最大的那顆；觀察目標在近處時優先），方向不變、距離依 convertRadii。
   */
  private rescale(next: SceneFrameInput, cancel: boolean): void {
    const from = this.world;
    const to = next.scaleMode;
    const focus = this.bodies.find((b) => b.id === this.focusId);
    if (!from || !focus) return this.camera.snapToRadius(this.radiusOf(this.focusId, to));
    const oldR = SCALE_CONFIGS[from.mode].radiusToUnits;
    const newR = SCALE_CONFIGS[to].radiusToUnits;
    const at = this.worldAt(next.jdTdb, to);
    const pos = this.camera.fly.positionUnits;
    let fly = pos;
    let best = Infinity;
    for (const b of this.bodies) {
      const p = from.at.get(b.id);
      const q = at.get(b.id);
      if (!p || !q) continue;
      const rel = sub(pos, p);
      const d = length(rel);
      const x = d / oldR(b);
      let rank = from.mode === 'real' ? convertRadii(x, b, 'display') : x;
      // 觀察目標在近處時優先：在歐羅巴旁邊飛，錨點是歐羅巴而不是佔滿背景的木星（太陽除外：內行星全在它的「近處」）
      if (b === focus && b.kind !== 'star' && rank <= SCALE_NEAR_RADII) rank /= 4;
      if (d > 0 && rank < best) {
        best = rank;
        fly = add(q, scale(rel, (convertRadii(x, b, to) * newR(b)) / d));
      }
    }
    const radiusRatio = newR(focus) / oldR(focus);
    this.camera.rescale(
      {
        focusId: focus.id,
        focusPositionUnits: at.get(focus.id) ?? ZERO,
        radiusRatio,
        distance: (d) => (focus.kind === 'star' ? convertRadii(d / oldR(focus), focus, to) * newR(focus) : d * radiusRatio),
        flyPositionUnits: fly,
      },
      cancel,
    );
    // 展示尺度下衛星離母星很近：換算後若落進別的天體，沿視線拉近到外面
    const { orbit } = this.camera;
    for (let i = 0; i < 60 && this.bodies.some((b) => b !== focus && length(sub(orbit.positionUnits(), at.get(b.id) ?? ZERO)) < newR(b) * MIN_SURFACE_DISTANCE_RADII); i++) {
      orbit.distanceUnits = Math.max(newR(focus) * MIN_SURFACE_DISTANCE_RADII, orbit.distanceUnits * 0.92);
    }
    this.world = { mode: to, at };
  }

  /** 環繞相機是否已停在焦點的預設對焦距離（縮放遠了就不能說「已抵達」）。 */
  private atFocusView(next: SceneFrameInput): boolean {
    const goal = this.radiusOf(next.focusId, next.scaleMode) * FOCUS_DISTANCE_RADII;
    return Math.abs(this.camera.orbit.distanceUnits / goal - 1) <= ARRIVE_TOLERANCE * 2 && length(this.camera.panOffsetUnits) <= goal * ARRIVE_TOLERANCE;
  }

  /** 場景目前畫的尺度（store 已改、下一幀才套用時仍是舊的）；還沒畫過回傳 null。 */
  get scaleMode(): ScaleMode | null {
    return this.input?.scaleMode ?? null;
  }

  /** 套用最新輸入。冪等：相同輸入重複呼叫沒有副作用；尺度改變 → 換算相機；焦點改變 → flyTo（同一幀兩者都變時先換算再飛）。 */
  applyInput(next: SceneFrameInput): void {
    const prev = this.input;
    this.input = next;
    this.selectedId = next.selectedId;
    this.reducedMotion = next.reducedMotion;
    const newRequest = next.focusRequestId !== null && next.focusRequestId !== prev?.focusRequestId;
    if (newRequest) this.pendingRequestId = next.focusRequestId;
    if (!prev) {
      if (this.known(next.focusId)) this.focusId = next.focusId;
      else this.camera.failFlight(next.focusId);
      this.camera.snapToRadius(this.radiusOf(this.focusId, next.scaleMode));
    } else {
      const fly = next.focusId !== prev.focusId;
      if (next.scaleMode !== prev.scaleMode) {
        this.rescale(next, !fly);
        this.flushCameraEvents();
      }
      if (!this.known(next.focusId)) {
        if (fly || newRequest) this.camera.failFlight(next.focusId);
      } else if (fly || (newRequest && (this.camera.mode === 'free' || this.camera.activeFlight || this.camera.hasNextPose(next.focusId) || !this.atFocusView(next)))) {
        this.focusId = next.focusId;
        this.camera.flyTo(next.focusId, this.radiusOf(next.focusId, next.scaleMode), !this.reducedMotion);
      } else if (newRequest) {
        // 同一天體再次要求聚焦（例如 AI 再說一次「帶我去火星」）且相機已停在目標：立即回報 started → arrived。
        // 還在飛或正在自由飛行時走上面的真實飛行，不得提前宣稱抵達。
        this.pendingRequestId = null;
        this.emit({ type: 'flight', bodyId: next.focusId, phase: 'started', requestId: next.focusRequestId });
        this.emit({ type: 'flight', bodyId: next.focusId, phase: 'arrived', requestId: next.focusRequestId });
      }
    }
    this.flushCameraEvents();
  }

  command(c: SceneCommand): void {
    const scaleMode = this.input?.scaleMode ?? 'display';
    switch (c.type) {
      case 'setCameraMode': {
        const before = this.camera.mode;
        this.camera.setMode(c.mode);
        if (this.camera.mode !== before) {
          this.emit({ type: 'cameraMode', mode: this.camera.mode });
          this.cameraEventElapsedS = Number.POSITIVE_INFINITY; // 下一幀立即送出 camera 事件
        }
        break;
      }
      case 'setFlySpeedScale':
        this.flySpeedScale = Math.min(MAX_SPEED_SCALE, Math.max(MIN_SPEED_SCALE, c.scale));
        break;
      case 'showOrbits':
        this.orbitsVisible = c.visible;
        break;
      case 'showLabels':
        this.labelsVisible = c.visible;
        break;
      case 'resetCamera': {
        const before = this.camera.mode;
        this.camera.reset(this.radiusOf(this.focusId, scaleMode));
        if (before !== 'orbit') this.emit({ type: 'cameraMode', mode: 'orbit' });
        break;
      }
      case 'setQuality':
        break; // 由 RenderSceneController 處理（需要 GPU 資源）
    }
    this.flushCameraEvents();
  }

  /** 使用者在 3D 中點選（SceneInput）或外部要求選取：發出 select 事件。 */
  pickBody(bodyId: BodyId): void {
    if (this.known(bodyId)) this.emit({ type: 'select', bodyId });
  }

  /** 切換自由飛行（F 鍵）。 */
  toggleFreeFlight(): void {
    this.command({ type: 'setCameraMode', mode: this.camera.mode === 'free' ? 'orbit' : 'free' });
  }

  toggleOrbits(): void {
    this.orbitsVisible = !this.orbitsVisible;
  }

  /** 每幀：float64 世界座標 → 相機 → camera-relative 渲染模型（全程走 renderSpace 的唯一管線）。 */
  frame(dtSeconds: number, flyInput: FlyInput, boost: boolean): FrameModel | null {
    const input = this.input;
    if (!input) return null;
    const mode = input.scaleMode;
    const cfg = SCALE_CONFIGS[mode];
    const worldEcl = allWorldPositions(this.provider, input.jdTdb, mode);
    const focusEcl = worldEcl.get(this.focusId) ?? ZERO;
    const surface = this.bodies.map((b) => ({ positionUnits: worldToThree(worldEcl.get(b.id) ?? ZERO), radiusUnits: cfg.radiusToUnits(b) }));
    this.world = { mode, at: new Map(this.bodies.map((b, i) => [b.id, surface[i]!.positionUnits])) };

    // 距離下限：相機不得進入焦點天體內部（穿模）；太陽近距觀察用
    const focusBody = this.bodies.find((b) => b.id === this.focusId);
    if (focusBody) this.camera.orbit.minDistanceUnits = cfg.radiusToUnits(focusBody) * MIN_SURFACE_DISTANCE_RADII;
    const modeBefore = this.camera.mode;
    const pose = this.camera.update({
      dtSeconds: Math.min(dtSeconds, 0.1),
      focusId: this.focusId,
      focusPositionUnits: worldToThree(focusEcl),
      nearestSurfaceUnits: nearestSurfaceDistanceUnits(this.camera.fly.positionUnits, surface),
      flyInput,
      boost,
      speedScale: this.flySpeedScale,
      surfaces: surface,
    });
    // 飛回收藏的自由飛行視角：抵達時相機自己切換模式，要讓介面知道
    if (this.camera.mode !== modeBefore) this.emit({ type: 'cameraMode', mode: this.camera.mode });
    const camEcl = threeAxesToEcliptic(pose.positionUnits);

    const bodies: FrameBody[] = this.bodies.map((body) => ({
      body,
      renderPosition: toRenderPosition(worldEcl.get(body.id) ?? ZERO, camEcl),
      radiusUnits: cfg.radiusToUnits(body),
      rotationRad: rotationAngleFor(body, input.jdTdb),
    }));

    const orbits: FrameOrbit[] = [];
    if (this.orbitsVisible) {
      for (const body of this.bodies) {
        const period = orbitPeriodFor(body);
        if (!period) continue;
        const samples = this.orbitCache.get(body.id, input.jdTdb, period.days);
        orbits.push({
          id: body.id,
          points: samples.map((km) => toRenderPosition(heliocentricIcrfToSceneWorld(km, mode), camEcl)),
          focus: body.id === this.focusId,
          selected: body.id === this.selectedId,
        });
      }
    }

    this.flushCameraEvents();
    this.cameraEventElapsedS += Math.max(0, dtSeconds);
    if (this.cameraEventElapsedS >= CAMERA_EVENT_INTERVAL_S) {
      this.cameraEventElapsedS = 0;
      this.emit({ type: 'camera', mode: this.camera.mode, focusId: this.focusId, altitudeKm: this.altitudeKm(mode) });
    }
    return {
      mode: this.camera.mode,
      focusId: this.focusId,
      selectedId: this.selectedId,
      scaleMode: mode,
      bodies,
      orbits,
      lookAt: toRenderPosition(threeAxesToEcliptic(pose.lookAtUnits), camEcl),
      up: pose.upUnits,
      cameraDistanceUnits: this.camera.mode === 'orbit' ? this.camera.orbit.distanceUnits : 0,
    };
  }

  dispose(): void {
    this.camera.dispose();
    this.flushCameraEvents();
    this.listeners.clear();
  }

  /**
   * 相機到焦點天體表面的距離（km）。真實尺度為實際高度；展示尺度下半徑經對數放大，
   * 此值以場景距離 × kmPerUnit 換算，只供參考（INTERFACES §5）。
   */
  private altitudeKm(mode: ScaleMode): number {
    const cfg = SCALE_CONFIGS[mode];
    const body = this.bodies.find((b) => b.id === this.focusId);
    if (this.camera.mode === 'orbit') {
      const surfaceUnits = this.camera.orbit.distanceUnits - (body ? cfg.radiusToUnits(body) : 0);
      return Math.max(0, surfaceUnits * cfg.kmPerUnit);
    }
    const input = this.input;
    if (!input) return 0;
    const worldEcl = allWorldPositions(this.provider, input.jdTdb, mode);
    const surface = this.bodies.map((b) => ({ positionUnits: worldToThree(worldEcl.get(b.id) ?? ZERO), radiusUnits: cfg.radiusToUnits(b) }));
    return Math.max(0, nearestSurfaceDistanceUnits(this.camera.fly.positionUnits, surface) * cfg.kmPerUnit);
  }

  private flushCameraEvents(): void {
    for (const e of this.camera.drainEvents()) {
      let requestId: string | null;
      if (e.phase === 'started' || (e.phase === 'failed' && !this.flightRequests.has(e.flightId))) {
        requestId = this.pendingRequestId;
        this.pendingRequestId = null;
        this.flightRequests.set(e.flightId, requestId);
      } else {
        requestId = this.flightRequests.get(e.flightId) ?? null;
      }
      if (e.phase !== 'started') this.flightRequests.delete(e.flightId);
      this.emit(toRenderFlightEvent(e, requestId));
    }
  }
}

function toRenderFlightEvent(e: FlightEvent, requestId: string | null): RenderFlightEvent {
  return e.reason === undefined
    ? { type: 'flight', bodyId: e.bodyId, phase: e.phase, flightId: e.flightId, requestId }
    : { type: 'flight', bodyId: e.bodyId, phase: e.phase, flightId: e.flightId, requestId, reason: e.reason };
}

/**
 * 轉成正式契約 v1 的 `SceneEvent`（INTERFACES §5）。`cameraMode` 不在契約中——模式改變會在下一幀以
 * `camera` 事件送出，因此這裡回傳 null；`flightId` 為 B 的內部編號，不輸出。
 */
export function toContractEvent(e: RenderSceneEvent): SceneEvent | null {
  switch (e.type) {
    case 'cameraMode':
      return null;
    case 'flight':
      return e.reason === undefined
        ? { type: 'flight', bodyId: e.bodyId, phase: e.phase, requestId: e.requestId }
        : { type: 'flight', bodyId: e.bodyId, phase: e.phase, requestId: e.requestId, reason: e.reason };
    default:
      return e;
  }
}
