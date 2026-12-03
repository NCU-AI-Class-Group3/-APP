import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { CameraController } from './camera/cameraController';
import { SceneInput } from './sceneInput';

/** jsdom 的 MouseEvent 沒有 pointerId／movementX，這裡補上（只是測試用的合成事件）。 */
function ptr(type: string, init: { x?: number; y?: number; button?: number; buttons?: number; id?: number; mx?: number; my?: number } = {}): Event {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: init.x ?? 0, clientY: init.y ?? 0, button: init.button ?? 0, buttons: init.buttons ?? 0 });
  Object.defineProperty(e, 'pointerId', { value: init.id ?? 1 });
  Object.defineProperty(e, 'movementX', { value: init.mx ?? 0 });
  Object.defineProperty(e, 'movementY', { value: init.my ?? 0 });
  return e;
}
const key = (type: 'keydown' | 'keyup', k: string, target: EventTarget = window, extra: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, ...extra }));

describe('SceneInput lifecycle', () => {
  let el: HTMLCanvasElement;
  let controller: CameraController;
  let pick: Mock<(x: number, y: number, w: number, h: number) => string | null>;
  let onPick: Mock<(id: string | null) => void>;
  let captured: Set<number>;
  let rect: { left: number; top: number; width: number; height: number };

  const make = () =>
    new SceneInput(el, window, document, {
      controller,
      pick: (x, y, w, h) => pick(x, y, w, h),
      onPick: (id) => onPick(id),
    });

  beforeEach(() => {
    el = document.createElement('canvas');
    document.body.appendChild(el);
    controller = new CameraController();
    pick = vi.fn<(x: number, y: number, w: number, h: number) => string | null>(() => 'earth');
    onPick = vi.fn<(id: string | null) => void>();
    captured = new Set();
    rect = { left: 10, top: 20, width: 800, height: 600 };
    el.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
    el.setPointerCapture = (id: number) => void captured.add(id);
    el.releasePointerCapture = (id: number) => void captured.delete(id);
    el.hasPointerCapture = (id: number) => captured.has(id);
  });
  afterEach(() => {
    el.remove();
    vi.restoreAllMocks();
  });

  function countListeners() {
    const adds: string[] = [];
    const removes: string[] = [];
    for (const [name, t] of [['el', el], ['win', window], ['doc', document]] as const) {
      const a = t.addEventListener.bind(t);
      const r = t.removeEventListener.bind(t);
      vi.spyOn(t, 'addEventListener').mockImplementation((type: string, l: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
        adds.push(`${name}:${type}`);
        a(type, l, o);
      });
      vi.spyOn(t, 'removeEventListener').mockImplementation((type: string, l: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => {
        removes.push(`${name}:${type}`);
        r(type, l, o);
      });
    }
    return { adds, removes };
  }

  it('dispose removes every listener it added (add/remove are symmetric)', () => {
    const { adds, removes } = countListeners();
    const input = make();
    expect(adds.length).toBeGreaterThanOrEqual(10);
    input.dispose();
    expect([...removes].sort()).toEqual([...adds].sort());
  });

  it('dispose is idempotent and stops all input from affecting the controller', () => {
    const input = make();
    input.dispose();
    input.dispose();
    const yaw = controller.orbit.yawRad;
    el.dispatchEvent(ptr('pointerdown', { buttons: 1 }));
    el.dispatchEvent(ptr('pointermove', { buttons: 1, mx: 50 }));
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 500 }));
    key('keydown', 'w');
    key('keydown', 'f');
    expect(controller.orbit.yawRad).toBe(yaw);
    expect(controller.mode).toBe('orbit');
    expect(input.flyInput().fwd).toBeUndefined();
  });

  it('React Strict Mode (mount → unmount → mount) leaves exactly one active listener set', () => {
    const first = make();
    first.dispose(); // Strict Mode 模擬的卸載
    const second = make();
    el.dispatchEvent(ptr('pointerdown', { buttons: 1 }));
    el.dispatchEvent(ptr('pointermove', { buttons: 1, mx: 10, my: 0 }));
    // 只旋轉一次：10 px × 0.005 rad/px（若有兩組監聽器會是兩倍）
    expect(controller.orbit.yawRad).toBeCloseTo(0 - 10 * 0.005, 12);
    key('keydown', 'f');
    expect(controller.mode).toBe('free'); // 若有兩組監聽器，F 會切換兩次而回到 orbit
    second.dispose();
  });

  it('pointer capture is taken on pointerdown and released on pointerup', () => {
    const input = make();
    el.dispatchEvent(ptr('pointerdown', { id: 7, buttons: 1 }));
    expect(captured.has(7)).toBe(true);
    el.dispatchEvent(ptr('pointerup', { id: 7, buttons: 0 }));
    expect(captured.has(7)).toBe(false);
    input.dispose();
  });

  it('pointercancel releases capture, ends the drag and suppresses the click', () => {
    const input = make();
    el.dispatchEvent(ptr('pointerdown', { id: 3, x: 100, y: 100, buttons: 1 }));
    expect(captured.has(3)).toBe(true);
    el.dispatchEvent(ptr('pointercancel', { id: 3 }));
    expect(captured.has(3)).toBe(false);
    // 取消後的 pointerup 不應被當成點選
    el.dispatchEvent(ptr('pointerup', { id: 3, x: 100, y: 100, buttons: 0 }));
    expect(pick).not.toHaveBeenCalled();
    // 取消後（buttons=0）的移動不會旋轉或平移：狀態不會卡住
    const yaw = controller.orbit.yawRad;
    el.dispatchEvent(ptr('pointermove', { buttons: 0, mx: 80, my: 80 }));
    expect(controller.orbit.yawRad).toBe(yaw);
    input.dispose();
  });

  it('dispose while dragging releases pointer capture', () => {
    const input = make();
    el.dispatchEvent(ptr('pointerdown', { id: 5, buttons: 1 }));
    expect(captured.has(5)).toBe(true);
    input.dispose();
    expect(captured.has(5)).toBe(false);
  });

  it('left drag rotates, right drag pans (and does not rotate), both stop when buttons are released', () => {
    const input = make();
    el.dispatchEvent(ptr('pointerdown', { buttons: 1 }));
    el.dispatchEvent(ptr('pointermove', { buttons: 1, mx: 20, my: 10 }));
    expect(controller.orbit.yawRad).toBeCloseTo(-0.1, 12);
    expect(controller.orbit.pitchRad).toBeCloseTo(0.5 + 0.05, 12);
    el.dispatchEvent(ptr('pointerup', { x: 50, y: 50, buttons: 0 }));
    const yaw = controller.orbit.yawRad;
    el.dispatchEvent(ptr('pointermove', { buttons: 0, mx: 100 }));
    expect(controller.orbit.yawRad).toBe(yaw);

    el.dispatchEvent(ptr('pointerdown', { button: 2, buttons: 2 }));
    el.dispatchEvent(ptr('pointermove', { button: 2, buttons: 2, mx: 10, my: 10 }));
    expect(controller.panOffsetUnits.y).toBeGreaterThan(0);
    expect(controller.orbit.yawRad).toBe(yaw);
    input.dispose();
  });

  it('click (<4 px) picks; a drag (≥4 px) does not', () => {
    const input = make();
    el.dispatchEvent(ptr('pointerdown', { x: 100, y: 100, buttons: 1 }));
    el.dispatchEvent(ptr('pointerup', { x: 102, y: 101, buttons: 0 }));
    expect(pick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith('earth');
    el.dispatchEvent(ptr('pointerdown', { x: 100, y: 100, buttons: 1 }));
    el.dispatchEvent(ptr('pointerup', { x: 140, y: 100, buttons: 0 }));
    expect(pick).toHaveBeenCalledTimes(1);
    input.dispose();
  });

  it('after a resize the pick coordinates use the current canvas rect (relative to its top-left and current size)', () => {
    const input = make();
    el.dispatchEvent(ptr('pointerdown', { x: 110, y: 120, buttons: 1 }));
    el.dispatchEvent(ptr('pointerup', { x: 110, y: 120, buttons: 0 }));
    expect(pick).toHaveBeenLastCalledWith(100, 100, 800, 600);
    rect = { left: 0, top: 50, width: 400, height: 300 }; // resize + 版面位移
    el.dispatchEvent(ptr('pointerdown', { x: 110, y: 120, buttons: 1 }));
    el.dispatchEvent(ptr('pointerup', { x: 110, y: 120, buttons: 0 }));
    expect(pick).toHaveBeenLastCalledWith(110, 70, 400, 300);
    input.dispose();
  });

  it('WASD: held keys are reported, and cleared on window blur', () => {
    const input = make();
    key('keydown', 'w');
    key('keydown', 'd');
    key('keydown', 'Shift');
    expect(input.flyInput()).toMatchObject({ fwd: true, right: true });
    expect(input.boost).toBe(true);
    window.dispatchEvent(new Event('blur'));
    expect(input.flyInput().fwd).toBeFalsy();
    expect(input.flyInput().right).toBeFalsy();
    expect(input.boost).toBe(false);
    input.dispose();
  });

  it('WASD: held keys are cleared when the tab becomes hidden', () => {
    const input = make();
    key('keydown', 'w');
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    expect(input.flyInput().fwd).toBeFalsy();
    input.dispose();
  });

  it('keys typed in an input field are ignored, but a keyup still clears a key that was held before focusing the field', () => {
    const input = make();
    key('keydown', 'w'); // 在畫面上按住 W
    const field = document.createElement('input');
    document.body.appendChild(field);
    key('keydown', 'a', field); // 在輸入框中輸入：忽略
    expect(input.flyInput().left).toBeFalsy();
    key('keyup', 'w', field); // 焦點移到輸入框後才放開 W：仍要清除，否則會一直前進
    expect(input.flyInput().fwd).toBeFalsy();
    field.remove();
    input.dispose();
  });

  it('browser shortcuts (Ctrl+F) do not toggle free-fly; plain F does', () => {
    const input = make();
    key('keydown', 'f', window, { ctrlKey: true });
    expect(controller.mode).toBe('orbit');
    key('keydown', 'f');
    expect(controller.mode).toBe('free');
    input.dispose();
  });
});
