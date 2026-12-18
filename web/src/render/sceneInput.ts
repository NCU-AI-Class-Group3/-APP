import type { CameraController } from './camera/cameraController';
import type { FlyInput } from './camera/flyCamera';
import { sceneShouldHandleKey } from './inputGuards';

/**
 * 場景輸入控制（B）：滑鼠（旋轉／平移／縮放／點選）與鍵盤（F、WASD／QE／Shift、O；
 * 自由飛行另有 Z／C 滾轉、R 水平復位、T 對準目標、X 煞停、-／= 調速、Esc 退出）。
 * 與 React 無關：`new SceneInput(...)` 綁定、`dispose()` 解除；同一個實例的所有監聽器都在 dispose 時移除，
 * 因此 React Strict Mode 的「掛載→卸載→再掛載」只會留下一組監聽器。
 * 失效保護：Pointer capture（拖曳出視窗仍收得到 up）、pointercancel／lostpointercapture 結束拖曳、
 * 視窗失焦或分頁隱藏時清除按鍵（避免 WASD 持續移動）、輸入框聚焦時忽略按下（但 keyup 仍會清除按鍵）。
 */
export interface InputElement {
  addEventListener(type: string, listener: (e: Event) => void, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
  getBoundingClientRect(): { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
  setPointerCapture?(pointerId: number): void;
  releasePointerCapture?(pointerId: number): void;
  hasPointerCapture?(pointerId: number): boolean;
}

export interface InputWindow {
  addEventListener(type: string, listener: (e: Event) => void): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
}

export interface InputDocument {
  readonly hidden: boolean;
  addEventListener(type: string, listener: (e: Event) => void): void;
  removeEventListener(type: string, listener: (e: Event) => void): void;
}

export interface SceneInputHooks {
  readonly controller: CameraController;
  /** 在 (xPx, yPx)（相對畫布左上，CSS 像素；畫布目前的寬高）選取；回傳天體 id 或 null。每次點擊都以「當下」尺寸呼叫，resize 後座標仍正確。 */
  readonly pick: (xPx: number, yPx: number, widthPx: number, heightPx: number) => string | null;
  readonly onPick?: (bodyId: string | null) => void;
  readonly onToggleOrbits?: () => void;
  /** F 鍵：省略時直接呼叫 controller.toggleFree()；提供時改由呼叫端處理（例如發出事件）。 */
  readonly onToggleFree?: () => void;
  /** Esc（自由飛行中）：離開自由飛行、回到進入前的環繞視角。省略時直接切回 orbit。 */
  readonly onExitFree?: () => void;
  /** `-`／`=`：自由飛行速度倍率乘上 factor。 */
  readonly onFlySpeed?: (factor: number) => void;
}

/** 點擊與拖曳的判定距離（像素）：小於此值視為點擊。 */
export const CLICK_MAX_MOVE_PX = 4;

const ROTATE_YAW_PER_PX = 0.005;
const ROTATE_PITCH_PER_PX = 0.005;
const LOOK_PER_PX = 0.003;
const ZOOM_PER_WHEEL_UNIT = 0.001;
const FLY_KEYS: ReadonlySet<string> = new Set(['w', 'a', 's', 'd', 'q', 'e', 'z', 'c', 'shift']);

export class SceneInput {
  private keys: Record<string, boolean> = {};
  private downAt: { readonly x: number; readonly y: number; readonly id: number } | null = null;
  private disposed = false;

  private readonly handlers: ReadonlyArray<readonly [target: 'el' | 'win' | 'doc', type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions]>;

  constructor(
    private readonly el: InputElement,
    private readonly win: InputWindow,
    private readonly doc: InputDocument | null,
    private readonly hooks: SceneInputHooks,
  ) {
    const h = {
      contextmenu: (e: Event) => e.preventDefault(),
      pointerdown: (e: PointerEvent) => this.onPointerDown(e),
      pointermove: (e: PointerEvent) => this.onPointerMove(e),
      pointerup: (e: PointerEvent) => this.onPointerUp(e),
      pointercancel: (e: PointerEvent) => this.endDrag(e.pointerId),
      lostpointercapture: (e: PointerEvent) => this.endDrag(e.pointerId, false),
      wheel: (e: WheelEvent) => this.hooks.controller.zoom(Math.exp(e.deltaY * ZOOM_PER_WHEEL_UNIT)),
      keydown: (e: KeyboardEvent) => this.onKeyDown(e),
      keyup: (e: KeyboardEvent) => {
        this.keys[e.key.toLowerCase()] = false;
      },
      blur: () => this.clearKeys(),
      visibilitychange: () => {
        if (this.doc?.hidden) {
          this.clearKeys();
          this.endDrag(null);
        }
      },
    };
    this.handlers = [
      ['el', 'contextmenu', h.contextmenu as unknown as (e: Event) => void],
      ['el', 'pointerdown', h.pointerdown as unknown as (e: Event) => void],
      ['el', 'pointermove', h.pointermove as unknown as (e: Event) => void],
      ['el', 'pointerup', h.pointerup as unknown as (e: Event) => void],
      ['el', 'pointercancel', h.pointercancel as unknown as (e: Event) => void],
      ['el', 'lostpointercapture', h.lostpointercapture as unknown as (e: Event) => void],
      ['el', 'wheel', h.wheel as unknown as (e: Event) => void, { passive: true }],
      ['win', 'keydown', h.keydown as unknown as (e: Event) => void],
      ['win', 'keyup', h.keyup as unknown as (e: Event) => void],
      ['win', 'blur', h.blur as unknown as (e: Event) => void],
      ['doc', 'visibilitychange', h.visibilitychange as unknown as (e: Event) => void],
    ];
    for (const [t, type, fn, opts] of this.handlers) {
      if (t === 'el') this.el.addEventListener(type, fn, opts);
      else if (t === 'win') this.win.addEventListener(type, fn);
      else this.doc?.addEventListener(type, fn);
    }
  }

  /** 目前按下的飛行方向鍵（供每幀讀取）。 */
  flyInput(): FlyInput {
    const k = this.keys;
    return { fwd: k['w'], back: k['s'], left: k['a'], right: k['d'], up: k['e'], down: k['q'], rollLeft: k['z'], rollRight: k['c'] };
  }

  get boost(): boolean {
    return this.keys['shift'] === true;
  }

  /** 螢幕按鈕（觸控）按下／放開一個飛行鍵；與鍵盤共用同一組狀態。 */
  setKey(key: string, down: boolean): void {
    if (FLY_KEYS.has(key)) this.keys[key] = down;
  }

  /** 放開所有按鍵（煞停）。 */
  releaseAll(): void {
    this.clearKeys();
  }

  /** 解除所有監聽器並釋放 pointer capture；可重複呼叫。 */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.endDrag(null);
    for (const [t, type, fn] of this.handlers) {
      if (t === 'el') this.el.removeEventListener(type, fn);
      else if (t === 'win') this.win.removeEventListener(type, fn);
      else this.doc?.removeEventListener(type, fn);
    }
    this.clearKeys();
  }

  private clearKeys(): void {
    this.keys = {};
  }

  private onPointerDown(e: PointerEvent): void {
    this.downAt = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try {
      this.el.setPointerCapture?.(e.pointerId);
    } catch {
      /* 指標已失效（例如合成事件）：略過 capture，拖曳仍以 e.buttons 判定。 */
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (!e.buttons) return;
    const c = this.hooks.controller;
    if (c.mode === 'free') c.rotate(-e.movementX * LOOK_PER_PX, -e.movementY * LOOK_PER_PX);
    else if (e.buttons & 2) c.pan(e.movementX, e.movementY);
    else c.rotate(-e.movementX * ROTATE_YAW_PER_PX, e.movementY * ROTATE_PITCH_PER_PX);
  }

  private onPointerUp(e: PointerEvent): void {
    const down = this.downAt;
    this.endDrag(e.pointerId);
    if (!down || e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) >= CLICK_MAX_MOVE_PX) return;
    const r = this.el.getBoundingClientRect();
    const id = this.hooks.pick(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
    this.hooks.onPick?.(id);
  }

  /** 結束拖曳：清除點擊候選並釋放 pointer capture。 */
  private endDrag(pointerId: number | null, release = true): void {
    const id = pointerId ?? this.downAt?.id ?? null;
    this.downAt = null;
    if (release && id !== null) {
      try {
        if (this.el.hasPointerCapture?.(id)) this.el.releasePointerCapture?.(id);
      } catch {
        /* 指標已不存在 */
      }
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (!sceneShouldHandleKey({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, target: e.target as HTMLElement | null })) return;
    const k = e.key.toLowerCase();
    this.keys[k] = true;
    const c = this.hooks.controller;
    if (k === 'f') (this.hooks.onToggleFree ?? (() => c.toggleFree()))();
    else if (k === 'o') this.hooks.onToggleOrbits?.();
    else if (c.mode === 'free') {
      // 自由飛行專用鍵：R 水平復位、T 對準目標、X 煞停、-／= 調速、Esc 退出並回到進入前的視角
      if (k === 'r') c.level();
      else if (k === 't') c.aimAtFocus();
      else if (k === 'x') this.clearKeys();
      else if (k === '-' || k === '_') this.hooks.onFlySpeed?.(1 / 1.5);
      else if (k === '=' || k === '+') this.hooks.onFlySpeed?.(1.5);
      else if (k === 'escape') {
        this.clearKeys();
        (this.hooks.onExitFree ?? (() => c.setMode('orbit')))();
      }
    }
  }
}
