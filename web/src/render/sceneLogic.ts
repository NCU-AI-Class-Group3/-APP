import type { SceneEvent, SceneFrameInput } from '../contracts/scene';
import type { BodyId, CelestialBody } from '../core/types';
import { ZERO, type Vec3 } from '../core/vector';
import { CameraController, type CameraMode, type FlightEvent, type FlightPhase, type FlightReason, MAX_SPEED_SCALE, MIN_SPEED_SCALE } from './camera/cameraController';
import type { FlyInput } from './camera/flyCamera';
import { orbitPeriodFor, rotationAngleFor } from './bodyExtras';
import { SCALE_CONFIGS, toRenderPosition, type ScaleMode } from './renderSpace';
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
  | { readonly type: 'setReducedMotion'; readonly enabled: boolean };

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
    case 'setReducedMotion':
      return typeof input.enabled === 'boolean' ? { type: 'setReducedMotion', enabled: input.enabled } : null;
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
  readonly reason?: FlightReason;
}

export type RenderSceneEvent =
  | Exclude<SceneEvent, { readonly type: 'flight' }>
  | RenderFlightEvent
  | { readonly type: 'cameraMode'; readonly mode: CameraMode };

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
  private readonly bodies: readonly CelestialBody[];
  private readonly orbitCache: OrbitSampleCache;
  private listeners = new Set<(e: RenderSceneEvent) => void>();

  constructor(private readonly provider: EphemerisProvider) {
    this.bodies = provider.listBodies();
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

  /** 套用最新輸入。冪等：相同輸入重複呼叫沒有副作用；焦點改變 → flyTo；尺度改變 → 直接對焦。 */
  applyInput(next: SceneFrameInput): void {
    const prev = this.input;
    this.input = next;
    this.selectedId = next.selectedId;
    if (!prev) {
      if (this.known(next.focusId)) this.focusId = next.focusId;
      else this.camera.failFlight(next.focusId);
      this.camera.snapToRadius(this.radiusOf(this.focusId, next.scaleMode));
    } else if (next.scaleMode !== prev.scaleMode) {
      this.camera.snapToRadius(this.radiusOf(this.focusId, next.scaleMode));
      if (next.focusId !== prev.focusId && this.known(next.focusId)) this.focusId = next.focusId;
    } else if (next.focusId !== prev.focusId) {
      if (this.known(next.focusId)) {
        this.focusId = next.focusId;
        this.camera.flyTo(next.focusId, this.radiusOf(next.focusId, next.scaleMode), !this.reducedMotion);
      } else {
        this.camera.failFlight(next.focusId);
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
        if (this.camera.mode !== before) this.emit({ type: 'cameraMode', mode: this.camera.mode });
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
      case 'setReducedMotion':
        this.reducedMotion = c.enabled;
        break;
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

    const pose = this.camera.update({
      dtSeconds: Math.min(dtSeconds, 0.1),
      focusId: this.focusId,
      focusPositionUnits: worldToThree(focusEcl),
      nearestSurfaceUnits: nearestSurfaceDistanceUnits(this.camera.fly.positionUnits, surface),
      flyInput,
      boost,
      speedScale: this.flySpeedScale,
    });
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
    return {
      mode: this.camera.mode,
      focusId: this.focusId,
      selectedId: this.selectedId,
      scaleMode: mode,
      bodies,
      orbits,
      lookAt: toRenderPosition(threeAxesToEcliptic(pose.lookAtUnits), camEcl),
      cameraDistanceUnits: this.camera.mode === 'orbit' ? this.camera.orbit.distanceUnits : 0,
    };
  }

  dispose(): void {
    this.camera.dispose();
    this.flushCameraEvents();
    this.listeners.clear();
  }

  private flushCameraEvents(): void {
    for (const e of this.camera.drainEvents()) this.emit(toRenderFlightEvent(e));
  }
}

function toRenderFlightEvent(e: FlightEvent): RenderFlightEvent {
  return e.reason === undefined
    ? { type: 'flight', bodyId: e.bodyId, phase: e.phase, flightId: e.flightId }
    : { type: 'flight', bodyId: e.bodyId, phase: e.phase, flightId: e.flightId, reason: e.reason };
}

/** 轉成 A 草案的 `SceneEvent`；契約尚未定義的事件（flight `failed`、`cameraMode`）回傳 null。 */
export function toContractEvent(e: RenderSceneEvent): SceneEvent | null {
  switch (e.type) {
    case 'cameraMode':
      return null;
    case 'flight':
      return e.phase === 'failed' ? null : { type: 'flight', bodyId: e.bodyId, phase: e.phase };
    default:
      return e;
  }
}
