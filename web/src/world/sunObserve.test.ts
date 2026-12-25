import { beforeEach, describe, expect, it } from 'vitest';
import { generateSunSpotLayout } from '../render/visuals/sunSpots';
import { CONVECTION_ZONE_BASE_R, CORE_OUTER_R } from '../science/sun/interior';
import { parseAction, type ActionEnv } from '../assistant/actions';
import { parseIntent, type IntentContext } from '../assistant/intents';
import { angleDeg, buildRegions, regionGeometry, regionIdOf } from './activeRegions';
import { SUN_BANDS, sunObserveActive, useSunObserve } from './sunObserveState';
import { probeAt } from './sunRuntime';
import { SphereGeometry } from 'three';
import { coronalLoopPoints, loopTubes, OVERLAY_SCALE, OVERLAY_SEGMENTS } from './visuals/sunObserve';

/** E–L 17:00 輪：主世界太陽的活動區持續 ID、事件方向幾何、觀測狀態與探針讀值。 */
describe('活動區：持續 ID 與同一組黑子', () => {
  const layout = generateSunSpotLayout();
  const regions = buildRegions(layout);
  it('ID 由佈局決定，重建後不變；每個黑子都屬於某個活動區', () => {
    expect(regions.map((r) => r.id)).toEqual(layout.regions.map((r) => regionIdOf(r.id)));
    expect(buildRegions(generateSunSpotLayout()).map((r) => [r.id, r.latitudeDeg, r.longitudeDeg])).toEqual(regions.map((r) => [r.id, r.latitudeDeg, r.longitudeDeg]));
    expect(new Set(regions.map((r) => r.id)).size).toBe(regions.length);
    expect(regions.reduce((n, r) => n + r.spotCount, 0)).toBe(layout.spots.length);
    for (const r of regions) expect(r.id).toMatch(/^AR-\d{2}$/);
  });
  it('活動區方向是單位向量，且與佈局的黑子群同一個位置', () => {
    for (const r of regions) {
      expect(Math.hypot(...r.dirBody)).toBeCloseTo(1, 6);
      const spots = layout.spots.filter((s) => regionIdOf(s.regionId) === r.id);
      for (const s of spots) expect(angleDeg({ x: s.dir[0], y: s.dir[1], z: s.dir[2] }, { x: r.dirBody[0], y: r.dirBody[1], z: r.dirBody[2] })).toBeLessThan(15);
    }
  });
});

describe('事件方向幾何（可手算）', () => {
  const earth = { x: 1, y: 0, z: 0 };
  const at = (deg: number) => ({ x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180), z: 0 });
  it('夾角不超過半張角才會掃過地球', () => {
    expect(regionGeometry(at(0), earth, 40)).toMatchObject({ visibleFromEarth: true, hitsEarth: true });
    expect(regionGeometry(at(39), earth, 40).hitsEarth).toBe(true);
    expect(regionGeometry(at(41), earth, 40).hitsEarth).toBe(false);
    expect(regionGeometry(at(41), earth, 45).hitsEarth).toBe(true);
    expect(regionGeometry(at(70), earth, 40).earthAngleDeg).toBeCloseTo(70, 6);
  });
  it('超過 90° 在背面：看不到也不會命中', () => {
    expect(regionGeometry(at(89), earth, 40).visibleFromEarth).toBe(true);
    expect(regionGeometry(at(91), earth, 40)).toMatchObject({ visibleFromEarth: false, hitsEarth: false });
    expect(regionGeometry(at(180), earth, 90).hitsEarth).toBe(false);
  });
  it('只看方向，與向量長度無關', () => {
    expect(regionGeometry({ x: 5, y: 5, z: 0 }, { x: 3e8, y: 0, z: 0 }, 40).earthAngleDeg).toBeCloseTo(45, 6);
  });
});

describe('觀測狀態', () => {
  beforeEach(() => useSunObserve.getState().reset());
  it('三種模式都標示為合成外觀，並各有圖例', () => {
    for (const b of ['white', 'halpha', 'euv'] as const) {
      expect(SUN_BANDS[b].note).toMatch(/合成|示意/);
      expect(SUN_BANDS[b].legend.length).toBeGreaterThan(1);
    }
    expect(SUN_BANDS.halpha.note + SUN_BANDS.euv.note).toMatch(/假色/);
  });
  it('切換波段不改變剖面與選取的活動區；關閉剖面不改變波段與選取', () => {
    const s = useSunObserve.getState();
    s.selectRegion('AR-03');
    s.setCutaway({ on: true, probeR: 0.8 });
    s.setBand('euv');
    expect(useSunObserve.getState()).toMatchObject({ band: 'euv', regionId: 'AR-03', cutaway: { on: true, probeR: 0.8 } });
    useSunObserve.getState().setCutaway({ on: false });
    expect(useSunObserve.getState()).toMatchObject({ band: 'euv', regionId: 'AR-03', cutaway: { on: false, probeR: 0.8 } });
    expect(sunObserveActive()).toBe(true);
    useSunObserve.getState().reset();
    expect(useSunObserve.getState()).toMatchObject({ band: 'white', cutaway: { on: false } });
  });
  it('切口角度與探針位置被限制在允許範圍', () => {
    useSunObserve.getState().setCutaway({ wedgeDeg: 999, probeR: 7 });
    expect(useSunObserve.getState().cutaway).toMatchObject({ wedgeDeg: 180, probeR: 1 });
    useSunObserve.getState().setCutaway({ wedgeDeg: 1, probeR: -3 });
    expect(useSunObserve.getState().cutaway).toMatchObject({ wedgeDeg: 40, probeR: 0 });
  });
});

describe('剖面探針（Model S 內插）', () => {
  const CORE = CORE_OUTER_R.value;
  const CZ = CONVECTION_ZONE_BASE_R.value;
  it('分層邊界取科學層的常數；溫度與密度由內而外單調下降', () => {
    expect(probeAt(CORE - 0.01).zone).toBe('core');
    expect(probeAt(CORE + 0.01).zone).toBe('radiative');
    expect(probeAt(CZ - 0.005).zone).toBe('radiative');
    expect(probeAt(CZ + 0.005).zone).toBe('convective');
    const rs = [0, 0.1, 0.25, 0.5, 0.713, 0.9, 0.99];
    const t = rs.map((r) => probeAt(r).temperatureK);
    const d = rs.map((r) => probeAt(r).densityGCm3);
    for (let i = 1; i < rs.length; i += 1) {
      expect(t[i]!).toBeLessThan(t[i - 1]!);
      expect(d[i]!).toBeLessThan(d[i - 1]!);
    }
  });
  it('與 Model S 的公開數量級一致（核心約 1.5×10⁷ K、150 g/cm³；對流層底約 2×10⁶ K）', () => {
    expect(probeAt(0).temperatureK).toBeGreaterThan(1.4e7);
    expect(probeAt(0).temperatureK).toBeLessThan(1.65e7);
    expect(probeAt(0).densityGCm3).toBeGreaterThan(130);
    expect(probeAt(0).densityGCm3).toBeLessThan(170);
    expect(probeAt(CZ).temperatureK).toBeGreaterThan(1.8e6);
    expect(probeAt(CZ).temperatureK).toBeLessThan(2.5e6);
  });
});

describe('助教的太陽觀測指令', () => {
  const ctx: IntentContext = { bodies: [{ id: 'sun', names: ['太陽', 'sun'] }], hasEvent: false, hasComparison: false, bzNt: -12, focusId: 'sun', parentId: null };
  const env: ActionEnv = { hasBody: () => true, bodyName: (id) => id, previousFocusId: () => null };
  const act = (t: string) => parseIntent(t, ctx)?.action ?? null;
  it('切換觀測模式、開關剖面', () => {
    expect(act('切到 Hα')).toEqual({ type: 'sunBand', band: 'halpha' });
    expect(act('換成 EUV 看看')).toEqual({ type: 'sunBand', band: 'euv' });
    expect(act('改回白光')).toEqual({ type: 'sunBand', band: 'white' });
    expect(act('展開太陽內部剖面')).toEqual({ type: 'sunCutaway', on: true });
    expect(act('關閉剖面')).toEqual({ type: 'sunCutaway', on: false });
  });
  it('活動區：選取、飛過去、從該區啟動 CME（不是預設朝向地球的事件）', () => {
    expect(act('選 AR-3')).toEqual({ type: 'sunRegion', op: 'select', regionId: 'AR-03' });
    expect(act('飛到 AR-07')).toEqual({ type: 'sunRegion', op: 'goto', regionId: 'AR-07' });
    expect(act('從這個活動區啟動 CME')).toEqual({ type: 'sunRegion', op: 'launch' });
    expect(act('從 AR-01 活動區發動日冕物質拋射')).toEqual({ type: 'sunRegion', op: 'launch', regionId: 'AR-01' });
    expect(act('啟動 CME')).toEqual({ type: 'eventStart' });
  });
  it('提問不被當成指令', () => {
    expect(act('Hα 看到的是哪一層？')).toBeNull();
    expect(act('為什麼 EUV 看不到黑子？')).toBeNull();
    expect(act('剖面裡的亮線是什麼？')).toBeNull();
  });
  it('動作允許清單：拒絕不合法的波段與活動區編號', () => {
    expect(parseAction({ type: 'sunBand', band: 'xray' }, env)).toBeTypeOf('string');
    expect(parseAction({ type: 'sunRegion', op: 'launch', regionId: 'AR-1; rm' }, env)).toBeTypeOf('string');
    expect(parseAction({ type: 'sunRegion', op: 'explode' }, env)).toBeTypeOf('string');
    expect(parseAction({ type: 'sunCutaway', on: 'yes' }, env)).toBeTypeOf('string');
    expect(parseAction({ type: 'sunRegion', op: 'goto', regionId: 'AR-07' }, env)).toEqual({ type: 'sunRegion', op: 'goto', regionId: 'AR-07' });
  });
});

describe('EUV 活動區日冕環（示意幾何）', () => {
  const dir: [number, number, number] = [0.6, 0.3, 0.74];
  const loops = coronalLoopPoints(dir, 0.08, 2, 4);
  const len = (p: number[]): number => Math.hypot(p[0]!, p[1]!, p[2]!);
  const ang = (p: number[]): number => {
    const n = Math.hypot(...dir);
    return Math.acos(Math.min(1, (p[0]! * dir[0] + p[1]! * dir[1] + p[2]! * dir[2]) / (len(p) * n)));
  };
  it('兩個足點都落在光球上、在活動區附近；弧頂高於光球', () => {
    expect(loops).toHaveLength(4);
    for (const pts of loops) {
      const a = pts[0]!;
      const b = pts[pts.length - 1]!;
      expect(len(a)).toBeCloseTo(1.001, 6);
      expect(len(b)).toBeCloseTo(1.001, 6);
      expect(ang(a)).toBeLessThan(0.08 * 2);
      expect(ang(b)).toBeLessThan(0.08 * 2);
      const apex = Math.max(...pts.map(len));
      expect(apex).toBeGreaterThan(1.02);
      expect(apex).toBeLessThan(1.25);
      // 兩足點分開（不是一根直立的柱子）
      expect(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)).toBeGreaterThan(0.05);
    }
  });
  it('同一束裡各環高度不同（不是同心套索）；同一輸入結果相同；不同活動區不同', () => {
    const apex = loops.map((pts) => Math.max(...pts.map(len)));
    expect(new Set(apex.map((x) => x.toFixed(3))).size).toBeGreaterThan(2);
    expect(coronalLoopPoints(dir, 0.08, 2, 4)).toEqual(loops);
    expect(coronalLoopPoints(dir, 0.08, 3, 4)).not.toEqual(loops);
  });
  it('極區方向也不產生 NaN', () => {
    for (const pts of coronalLoopPoints([0, 1, 0], 0.05, 0, 2)) for (const p of pts) expect(Number.isFinite(len(p))).toBe(true);
  });
});

describe('日冕環細管幾何（自組，不引入首屏沒用過的 three 類別）', () => {
  it('頂點都在折線周圍 radius 以內、數量與索引正確、沒有 NaN', () => {
    const loops = coronalLoopPoints([0.6, 0.3, 0.74], 0.08, 2, 3, 10);
    const t = loopTubes(loops, 0.002, 4);
    expect(t.positions.length).toBe(3 * 11 * 4 * 3);
    expect(t.indices.length).toBe(3 * 10 * 4 * 6);
    expect(Math.max(...t.indices)).toBe(3 * 11 * 4 - 1);
    for (let v = 0; v < t.positions.length / 3; v += 1) {
      const p = loops[Math.floor(v / 44)]![Math.floor((v % 44) / 4)]!;
      const d = Math.hypot(t.positions[v * 3]! - p[0]!, t.positions[v * 3 + 1]! - p[1]!, t.positions[v * 3 + 2]! - p[2]!);
      expect(d).toBeCloseTo(0.002, 9);
    }
  });
  it('少於 3 個點的折線被略過', () => {
    expect(loopTubes([[[0, 0, 1], [0, 1, 0]]], 0.01, 4)).toEqual({ positions: [], indices: [] });
  });
});

describe('Hα／EUV 疊加球不會穿到太陽本體底下', () => {
  it('每個三角面的最低點仍在本體（單位球）外側', () => {
    const p = new SphereGeometry(1, ...OVERLAY_SEGMENTS).toNonIndexed().getAttribute('position');
    let min = Infinity;
    for (let i = 0; i < p.count; i += 3) {
      // 離球心最近的是最長邊（四邊形對角線）中點或面心：逐一取最小
      const v = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)] as const);
      const at = (w: readonly number[]) => Math.hypot(...[0, 1, 2].map((c) => v.reduce((sum, q, k) => sum + q[c]! * w[k]!, 0)));
      min = Math.min(min, at([1 / 3, 1 / 3, 1 / 3]), at([0.5, 0.5, 0]), at([0, 0.5, 0.5]), at([0.5, 0, 0.5]));
    }
    expect(min * OVERLAY_SCALE).toBeGreaterThan(1);
  });
});
