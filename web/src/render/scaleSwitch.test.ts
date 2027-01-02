import { describe, expect, it } from 'vitest';
import type { SceneFrameInput } from '../contracts/scene';
import { add, length, scale, sub, vec3, type Vec3 } from '../core/vector';
import { createEphemerisProvider } from '../ephemeris';
import { makeWorldProvider } from '../world/worldCatalog';
import { convertRadii, SCALE_CONFIGS, type ScaleMode } from './renderSpace';
import { SceneLogic, type FrameModel, type RenderSceneEvent } from './sceneLogic';

/** BUG-02 回歸：展示 ↔ 真實尺度切換時，相機曾被重設距離、落在太陽內部，或來回後漂移到別處。 */
const provider = makeWorldProvider(createEphemerisProvider());
const JD = 2461396.5;
const BODIES = ['sun', 'earth', 'moon', 'jupiter', 'europa', 'saturn', 'pluto', 'halley', 'churyumov-gerasimenko', 'bennu', 'phobos'];

function make(focusId: string, scaleMode: ScaleMode = 'display') {
  const logic = new SceneLogic(provider);
  const events: RenderSceneEvent[] = [];
  logic.subscribe((e) => events.push(e));
  let input: SceneFrameInput = { jdTdb: JD, focusId, focusRequestId: null, selectedId: focusId, scaleMode, reducedMotion: false };
  let model!: FrameModel;
  const step = (n = 1, fly: Parameters<SceneLogic['frame']>[1] = {}) => {
    for (let i = 0; i < n; i += 1) model = logic.frame(1 / 60, fly, false)!;
    return model;
  };
  const set = (o: Partial<SceneFrameInput>) => logic.applyInput((input = { ...input, ...o }));
  set({});
  step();
  return { logic, events, step, set, flights: () => events.filter((e) => e.type === 'flight'), get model() { return model; } };
}
type S = ReturnType<typeof make>;
const flip = (m: ScaleMode): ScaleMode => (m === 'real' ? 'display' : 'real');
/** 相機看某天體：距離（半徑倍數）與方向（單位向量）。 */
const look = (s: S, id: string) => {
  const b = s.model.bodies.find((x) => x.body.id === id)!;
  const d = length(b.renderPosition);
  return { radii: d / b.radiusUnits, dir: scale(b.renderPosition, 1 / d) };
};
const viewDir = (s: S) => scale(s.model.lookAt, 1 / length(s.model.lookAt));
const angleDeg = (a: Vec3, b: Vec3) => (Math.asin(Math.min(1, length(sub(a, b)) / 2)) * 360) / Math.PI;
const assertSane = (s: S) => {
  for (const b of s.model.bodies) {
    expect(Number.isFinite(b.renderPosition.x + b.renderPosition.y + b.renderPosition.z), b.body.id).toBe(true);
    expect(length(b.renderPosition), `相機在 ${b.body.id} 內部`).toBeGreaterThanOrEqual(b.radiusUnits);
  }
  for (const v of [s.model.lookAt, s.model.up]) expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
};

describe('convertRadii：兩種尺度間的距離對應', () => {
  it.each(['sun', 'earth', 'jupiter', 'bennu'])('%s：單調、可逆；近處倍數不變、遠處物理距離不變', (id) => {
    const b = provider.getBody(id);
    let prev = 0;
    for (let x = 1; x < 1e5; x *= 1.07) {
      const y = convertRadii(x, b, 'real');
      expect(y).toBeGreaterThan(prev);
      expect(convertRadii(y, b, 'display') / x).toBeCloseTo(1, 9);
      if (x <= 20) expect(y).toBe(x);
      const km = x * SCALE_CONFIGS.display.radiusToUnits(b) * SCALE_CONFIGS.display.kmPerUnit;
      if (x >= 40) expect((y * b.meanRadiusKm) / km).toBeCloseTo(1, 9);
      prev = y;
    }
  });
});

describe('A. 環繞觀察時切換尺度', () => {
  for (const id of BODIES) {
    it.each([1.5, 4, 12, 60])(`${id} 距離 %d R：觀察方向與天體大小不變，30 次交替不漂移`, (radii) => {
      const s = make(id);
      s.logic.camera.orbit.yawRad = 0.9;
      s.logic.camera.orbit.pitchRad = -0.35;
      s.logic.camera.orbit.distanceUnits = radii * SCALE_CONFIGS.display.radiusToUnits(provider.getBody(id));
      s.step();
      const a = look(s, id);
      const seen: Record<ScaleMode, number[]> = { display: [], real: [] };
      let mode: ScaleMode = 'display';
      for (let i = 0; i < 30; i += 1) {
        mode = flip(mode);
        s.set({ scaleMode: mode });
        s.step();
        assertSane(s);
        const b = look(s, id);
        expect(angleDeg(a.dir, b.dir)).toBeLessThan(1e-4);
        expect(s.model.focusId).toBe(id);
        expect(s.model.selectedId).toBe(id);
        seen[mode].push(b.radii);
      }
      // 太陽拉遠（> 20 R）時保留的是行星版面（物理距離）；近距衛星拉遠時可能為了不落進母星而拉近一次。其餘倍數都不變
      if (radii <= 12 && id !== 'phobos' && id !== 'europa') expect(seen.real[0]! / a.radii).toBeCloseTo(1, 6);
      for (const m of ['display', 'real'] as const) for (const v of seen[m].slice(1)) expect(v / seen[m][1]!).toBeCloseTo(1, 6);
    });
  }
  it('太陽全景（行星軌道都在畫面內）：切到真實尺度後各行星仍在同一方向', () => {
    const s = make('sun');
    s.logic.camera.orbit.distanceUnits = 900;
    s.step();
    const before = new Map(['earth', 'jupiter', 'neptune'].map((id) => [id, look(s, id).dir]));
    s.set({ scaleMode: 'real' });
    s.step();
    for (const [id, d] of before) expect(angleDeg(d, look(s, id).dir), id).toBeLessThan(0.01);
  });
  it('平移後切換：焦點天體在畫面上的位置與大小都不變', () => {
    const s = make('jupiter');
    s.logic.camera.pan(140, -60);
    s.step();
    const a = look(s, 'jupiter');
    const v = viewDir(s);
    s.set({ scaleMode: 'real' });
    s.step();
    expect(look(s, 'jupiter').radii / a.radii).toBeCloseTo(1, 9);
    expect(angleDeg(look(s, 'jupiter').dir, a.dir)).toBeLessThan(1e-4);
    expect(angleDeg(viewDir(s), v)).toBeLessThan(1e-4);
  });
});

describe('B. 自由飛行時切換尺度', () => {
  it.each(BODIES)('%s 近處：錨定天體的大小與方向、相機姿態（含滾轉）不變，30 次交替不漂移', (id) => {
    const s = make(id);
    s.logic.camera.orbit.yawRad = 2.2;
    s.logic.camera.setMode('free');
    s.logic.camera.rotate(0.2, 0.1);
    s.logic.camera.roll(0.6);
    s.step();
    const a = look(s, id);
    const v = viewDir(s);
    const up = s.model.up;
    let mode: ScaleMode = 'display';
    for (let i = 0; i < 30; i += 1) {
      mode = flip(mode);
      s.set({ scaleMode: mode });
      s.step();
      assertSane(s);
      const b = look(s, id);
      expect(b.radii / a.radii).toBeCloseTo(1, 5);
      expect(angleDeg(a.dir, b.dir)).toBeLessThan(1e-3);
      expect(angleDeg(viewDir(s), v)).toBeLessThan(1e-3);
      expect(length(sub(s.model.up, up))).toBeLessThan(1e-9);
      expect(s.model.mode).toBe('free');
    }
  });
  it('原始缺陷：在太陽旁自由飛行切到真實尺度，不會落到太陽內部再被推到表面', () => {
    const s = make('sun');
    s.logic.camera.setMode('free');
    s.step();
    s.set({ scaleMode: 'real' });
    s.step();
    expect(look(s, 'sun').radii).toBeCloseTo(4, 6);
  });
  it('飛到別的天體旁（焦點仍是地球）：以眼前最大的天體為錨點', () => {
    const s = make('earth');
    s.logic.camera.setMode('free');
    const cam = s.logic.camera.fly;
    const mars = s.model.bodies.find((b) => b.body.id === 'mars')!;
    cam.positionUnits = add(add(cam.positionUnits, mars.renderPosition), vec3(0, 0, 6 * mars.radiusUnits));
    s.step();
    const a = look(s, 'mars');
    s.set({ scaleMode: 'real' });
    s.step();
    expect(look(s, 'mars').radii / a.radii).toBeCloseTo(1, 6);
    expect(angleDeg(look(s, 'mars').dir, a.dir)).toBeLessThan(1e-3);
    expect(s.model.focusId).toBe('earth');
  });
  it.each([7, 101, 2027, 9973])('任意位置來回 30 次：不漂移、不穿模、數值有限（種子 %i）', (start) => {
    let seed = start;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 10; k += 1) {
      const s = make('earth');
      s.logic.camera.setMode('free');
      const r = 10 ** (rnd() * 3.2);
      const [u, w] = [rnd() * 2 * Math.PI, rnd() - 0.5];
      s.logic.camera.fly.positionUnits = vec3(r * Math.cos(u), r * 0.2 * w, r * Math.sin(u));
      s.step(2);
      const at: Record<ScaleMode, Vec3[]> = { display: [], real: [] };
      let mode: ScaleMode = 'display';
      for (let i = 0; i < 30; i += 1) {
        mode = flip(mode);
        s.set({ scaleMode: mode });
        s.step();
        assertSane(s);
        at[mode].push(s.logic.camera.fly.positionUnits);
      }
      for (const m of ['display', 'real'] as const) expect(length(sub(at[m].at(-1)!, at[m][1]!)) / length(at[m][1]!), `r=${r} ${m}`).toBeLessThan(1e-6);
    }
  });
  it('按下自由飛行與切換尺度在同一幀（任一順序）結果相同', () => {
    const a = make('earth');
    a.logic.camera.setMode('free');
    a.set({ scaleMode: 'real' });
    a.step();
    const b = make('earth');
    b.set({ scaleMode: 'real' });
    b.logic.camera.setMode('free');
    b.step();
    expect(look(a, 'earth').radii).toBeCloseTo(4, 6);
    expect(length(sub(a.logic.camera.fly.positionUnits, b.logic.camera.fly.positionUnits))).toBeLessThan(1e-3);
  });
});

describe('C／D. 飛行途中切換、同一幀切換尺度與焦點', () => {
  it('飛行途中切換：明確取消（scale-changed），鏡頭定位到目的地，之後不再出現 arrived', () => {
    const s = make('earth');
    s.set({ focusId: 'jupiter', focusRequestId: 'r1' });
    s.step(5);
    s.set({ scaleMode: 'real' });
    s.step();
    expect(look(s, 'jupiter').radii).toBeCloseTo(4, 6);
    s.step(300);
    expect(s.flights().map((e) => (e.type === 'flight' ? [e.phase, e.reason, e.requestId] : []))).toEqual([['started', undefined, 'r1'], ['cancelled', 'scale-changed', 'r1']]);
  });
  it('同一幀切換尺度與焦點：仍是一趟有始有終的飛行（原缺陷：沒有任何事件，UI 等到逾時）', () => {
    const s = make('moon');
    s.set({ focusId: 'saturn', scaleMode: 'real', focusRequestId: 'r2' });
    expect(s.flights().map((e) => e.type === 'flight' && e.phase)).toEqual(['started']);
    s.step();
    // 起點是換算後的舊焦點（月球）附近，不是瞬間跳到土星，也不是停在舊尺度的座標
    const dist = (id: string) => length(s.model.bodies.find((b) => b.body.id === id)!.renderPosition);
    expect(dist('moon')).toBeLessThan(dist('saturn') / 5);
    s.step(600);
    expect(s.flights().map((e) => (e.type === 'flight' ? [e.phase, e.requestId] : []))).toEqual([['started', 'r2'], ['arrived', 'r2']]);
    expect(look(s, 'saturn').radii).toBeCloseTo(4, 2);
    assertSane(s);
  });
  it('一幀之內切過去又切回來：相機不動', () => {
    const s = make('earth');
    s.logic.camera.setMode('free');
    s.step();
    const p = s.logic.camera.fly.positionUnits;
    s.set({ scaleMode: 'real' });
    s.set({ scaleMode: 'display' });
    s.step();
    expect(length(sub(s.logic.camera.fly.positionUnits, p))).toBeLessThan(1e-6);
  });
  it('切換尺度的同時跳日期：相機仍跟著焦點天體', () => {
    const s = make('earth');
    s.logic.camera.setMode('free');
    s.step();
    s.set({ scaleMode: 'real', jdTdb: JD + 120 });
    s.step();
    expect(look(s, 'earth').radii).toBeCloseTo(4, 5);
  });
  it('播放中（每幀 0.5 日）交替切換：距離倍數不漂移', () => {
    const s = make('jupiter');
    let mode: ScaleMode = 'display';
    for (let i = 1; i <= 120; i += 1) {
      if (i % 4 === 0) mode = flip(mode);
      s.set({ jdTdb: JD + i * 0.5, scaleMode: mode });
      s.step();
      expect(look(s, 'jupiter').radii).toBeCloseTo(4, 6);
    }
  });
  it('切換尺度不改變物理位置', () => {
    const before = provider.getState('earth', JD);
    const s = make('earth');
    s.set({ scaleMode: 'real' });
    s.step();
    expect(provider.getState('earth', JD)).toEqual(before);
  });
});

describe('抵達只能由真實飛行宣告', () => {
  it('還在飛往同一目標時再次要求：舊請求被取代，新請求等真的到了才 arrived', () => {
    const s = make('earth');
    s.set({ focusId: 'mars', focusRequestId: 'a' });
    s.step(3);
    s.set({ focusRequestId: 'b' });
    const seq = () => s.flights().map((e) => (e.type === 'flight' ? `${e.requestId}:${e.phase}` : ''));
    expect(seq()).toEqual(['a:started', 'a:cancelled', 'b:started']);
    s.step(400);
    expect(seq().at(-1)).toBe('b:arrived');
  });
  it('自由飛行中要求回到同一焦點：真的飛回去；第一幀不跳鏡頭', () => {
    const s = make('mars');
    s.logic.camera.setMode('free');
    s.logic.camera.rotate(1, 0.2);
    s.step(120, { fwd: true });
    const a = look(s, 'mars');
    const v = viewDir(s);
    s.set({ focusRequestId: 'back' });
    expect(s.flights().map((e) => e.type === 'flight' && e.phase)).toEqual(['started']);
    s.step();
    expect(look(s, 'mars').radii / a.radii).toBeGreaterThan(0.7);
    expect(angleDeg(viewDir(s), v)).toBeLessThan(0.01);
    s.step(400);
    expect(s.flights().at(-1)).toMatchObject({ phase: 'arrived', requestId: 'back' });
    expect(look(s, 'mars').radii).toBeCloseTo(4, 2);
  });
});

describe('自由飛行的速度限制與碰撞防護', () => {
  it('全速衝向太陽：不會穿過去，也不會進入內部', () => {
    const s = make('sun', 'real');
    s.logic.command({ type: 'setFlySpeedScale', scale: 10 });
    s.logic.command({ type: 'setCameraMode', mode: 'free' });
    const dir = look(s, 'sun').dir;
    for (let i = 0; i < 200; i += 1) {
      s.logic.frame(0.1, { fwd: true }, true);
      s.step();
      assertSane(s);
      expect(angleDeg(look(s, 'sun').dir, dir)).toBeLessThan(1);
    }
  });
  it('真實尺度的貝努旁：一秒內的位移與天體大小相稱（原本固定最低 50 km/s，一秒飛過 200 個半徑）', () => {
    const s = make('bennu', 'real');
    s.logic.command({ type: 'setCameraMode', mode: 'free' });
    s.step(60, { back: true });
    expect(look(s, 'bennu').radii).toBeLessThan(20);
  });
});
