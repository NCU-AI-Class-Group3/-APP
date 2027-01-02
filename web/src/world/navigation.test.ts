import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../app/store';
import { createEphemerisProvider } from '../ephemeris';
import type { FlyInput } from '../render/camera/flyCamera';
import { SceneLogic, type RenderSceneEvent } from '../render/sceneLogic';
import type { RenderSceneController } from '../render/sceneController';
import { SCALE_CONFIGS } from '../render/renderSpace';
import { makeWorldProvider } from './worldCatalog';
import { installNavigation, lastTripId, newNavRequestId, tripText, useNavigation, whenTripEnds, type NavigationApi, type Trip } from './navigation';

/** 正式的 SceneLogic（相機、飛行事件）接上導航狀態；只有 GPU 層不在。 */
const initial = useAppStore.getState();
const NO_INPUT: FlyInput = {};
const provider = makeWorldProvider(createEphemerisProvider());
let logic: SceneLogic;
let nav: NavigationApi;
let guided = false;

const app = () => useAppStore.getState();
const sync = () => logic.applyInput({ jdTdb: app().simTimeJdTdb, focusId: app().focusId, focusRequestId: app().focusRequestId, selectedId: app().selectedId, scaleMode: app().scaleMode, reducedMotion: false });
const step = (n = 1) => {
  for (let i = 0; i < n; i += 1) {
    sync();
    logic.frame(1 / 60, NO_INPUT, false);
  }
};
const fly = (bodyId: string) => app().dispatch({ type: 'focus', bodyId, requestId: newNavRequestId() });
const settle = () => {
  for (let i = 0; i < 40 && useNavigation.getState().trip?.status === 'running'; i += 1) step(20);
  step(400);
};
const cam = () => logic.camera;
const pose = () => ({ yaw: cam().orbit.yawRad, pitch: cam().orbit.pitchRad, d: cam().orbit.distanceUnits });

beforeEach(() => {
  useAppStore.setState({ ...initial, paused: true }, true);
  guided = false;
  logic = new SceneLogic(provider);
  const controller = {
    getCameraRig: () => logic.camera,
    getState: () => ({ scaleMode: logic.scaleMode }),
    subscribeAll: (l: (e: RenderSceneEvent) => void) => logic.subscribe(l),
  } as unknown as RenderSceneController;
  nav = installNavigation(provider, controller, () => guided);
  step(3);
});
afterEach(() => {
  nav.dispose();
  vi.useRealTimers();
});

describe('單一有效航程（EL-32）', () => {
  it('出發＝飛行中；只有場景回報 arrived 才是已抵達', () => {
    fly('mars');
    step();
    expect(useNavigation.getState().trip).toMatchObject({ bodyId: 'mars', status: 'running' });
    step(5);
    expect(useNavigation.getState().trip?.status).toBe('running');
    settle();
    expect(useNavigation.getState().trip).toMatchObject({ bodyId: 'mars', status: 'arrived' });
  });

  it('途中改道：舊航程標示已取消並說明改去哪裡，任何時刻只有一段在飛', async () => {
    const seen: string[] = [];
    const off = useNavigation.subscribe((s) => void seen.push(`${s.trip?.bodyId}:${s.trip?.status}`));
    const notes: string[] = [];
    const after = lastTripId();
    fly('mars');
    step(5);
    whenTripEnds({ bodyId: 'mars', name: '火星' }, after, (t, next) => void notes.push(t ? tripText(t, next) : 'timeout'));
    const after2 = lastTripId();
    fly('jupiter');
    step(5);
    whenTripEnds({ bodyId: 'jupiter', name: '木星' }, after2, (t, next) => void notes.push(t ? tripText(t, next) : 'timeout'));
    await Promise.resolve();
    expect(notes).toEqual(['飛往火星的航程已取消：途中改飛往木星']);
    expect(useNavigation.getState().trip).toMatchObject({ bodyId: 'jupiter', status: 'running' });
    settle();
    expect(notes).toEqual(['飛往火星的航程已取消：途中改飛往木星', '已抵達木星']);
    expect(useNavigation.getState().ended.map((t) => `${t.bodyId}:${t.status}`)).toEqual(['jupiter:arrived', 'mars:cancelled']);
    expect(seen.lastIndexOf('mars:running')).toBeLessThan(seen.indexOf('jupiter:running'));
    off();
  });

  it('同一幀內連續改道兩次：從未開始的航程也回報被取代，不會無聲消失', async () => {
    const got: (Trip | null)[] = [];
    whenTripEnds({ bodyId: 'mars', name: '火星' }, lastTripId(), (t) => void got.push(t));
    fly('mars');
    fly('saturn');
    step(3);
    await Promise.resolve();
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ name: '火星', status: 'cancelled', reason: 'superseded' });
  });

  it('手動縮放接手＝已取消；沒有結果時逾時回報 null，不當成抵達', async () => {
    fly('mars');
    step(5);
    cam().zoom(1.1);
    step();
    expect(useNavigation.getState().trip).toMatchObject({ status: 'cancelled', reason: 'user-input' });
    vi.useFakeTimers();
    const got: (Trip | null)[] = [];
    whenTripEnds({ bodyId: 'venus', name: '金星' }, lastTripId(), (t) => void got.push(t), 1000);
    vi.advanceTimersByTime(1001);
    expect(got).toEqual([null]);
  });

  it('電影運鏡的鏡頭切換不算使用者的航程，也不寫入返回紀錄', () => {
    guided = true;
    fly('mars');
    step(30);
    expect(useNavigation.getState().trip).toBeNull();
    expect(useNavigation.getState().history).toHaveLength(0);
  });
});

describe('返回上一個觀察位置', () => {
  it('回到同一個焦點、角度與距離', () => {
    cam().rotate(0.7, 0.2);
    cam().zoom(1.8);
    step(5);
    const a = pose();
    fly('europa');
    settle();
    cam().rotate(1, 0);
    expect(nav.back()?.bodyId).toBe('earth');
    settle();
    expect(app().focusId).toBe('earth');
    const b = pose();
    expect(b.d / a.d).toBeCloseTo(1, 3);
    expect(Math.cos(b.yaw - a.yaw)).toBeCloseTo(1, 5);
    expect(b.pitch).toBeCloseTo(a.pitch, 3);
    expect(nav.back()).toBeNull();
  });

  it('飛行途中改道：返回的是最後停穩的地方，不是半路', () => {
    fly('mars');
    step(5);
    fly('jupiter');
    settle();
    expect(useNavigation.getState().history.map((v) => v.bodyId)).toEqual(['earth']);
  });

  it('自由飛行的位置、視線與滾轉也能返回', () => {
    cam().setMode('free');
    cam().fly.positionUnits = { x: cam().fly.positionUnits.x + 3, y: cam().fly.positionUnits.y + 2, z: cam().fly.positionUnits.z };
    cam().fly.look(0.3, -0.1);
    cam().fly.roll(0.5);
    step(2);
    const at = cam().fly.positionUnits;
    const dir = cam().fly.direction();
    const roll = cam().fly.rollRad;
    fly('mars');
    settle();
    expect(cam().mode).toBe('orbit');
    nav.back();
    settle();
    expect(cam().mode).toBe('free');
    const now = cam().fly.positionUnits;
    expect(Math.hypot(now.x - at.x, now.y - at.y, now.z - at.z)).toBeLessThan(1e-3);
    const d = cam().fly.direction();
    expect(d.x * dir.x + d.y * dir.y + d.z * dir.z).toBeCloseTo(1, 6);
    expect(cam().fly.rollRad).toBeCloseTo(roll, 5);
  });

  it('在另一個尺度返回：保留方向與焦點半徑倍數，不落入天體內部', () => {
    const v = nav.capture()!;
    fly('europa');
    settle();
    app().dispatch({ type: 'setScale', mode: 'real' });
    step(3);
    expect(nav.goTo(v)).toBe(true);
    settle();
    expect(app().scaleMode).toBe('real');
    const earth = provider.getBody('earth');
    expect(pose().d / SCALE_CONFIGS.real.radiusToUnits(earth)).toBeCloseTo(v.distRadii, 2);
    // 收藏「當時」：連尺度一起恢復
    expect(nav.goTo({ ...v, scale: 'display' }, true)).toBe(true);
    expect(app().scaleMode).toBe('display');
  });

  it('不存在的天體或損壞的數值不動作', () => {
    const v = nav.capture()!;
    expect(nav.goTo({ ...v, bodyId: 'nope' })).toBe(false);
    expect(nav.goTo({ ...v, distRadii: Number.NaN })).toBe(false);
    expect(app().focusId).toBe('earth');
  });

  it('焦點相同但已縮放遠離時，再次前往是真的飛行，不會立刻宣稱抵達', () => {
    cam().zoom(30);
    step(2);
    fly('earth');
    step(1);
    expect(useNavigation.getState().trip?.status).toBe('running');
    settle();
    expect(useNavigation.getState().trip?.status).toBe('arrived');
  });
});
