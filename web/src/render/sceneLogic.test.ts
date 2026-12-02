import { describe, expect, it } from 'vitest';
import type { SceneFrameInput } from '../contracts/scene';
import { createEphemerisProvider } from '../ephemeris';
import { KeplerReferenceProvider } from './ephemerisReference/keplerProvider';
import { orbitPeriodFor, readBodyExtras, rotationAngleFor, rotationPeriodSigned } from './bodyExtras';
import { layoutLabels, estimateLabelWidthPx, type LabelCandidate } from './labels';
import { parseSceneCommand, SceneLogic, toContractEvent, type RenderSceneEvent } from './sceneLogic';
import { markerDiameterUnits, orbitLineStyle, ORBIT_COLOR_SELECTED } from './visualStyle';
import { CameraController } from './camera/cameraController';
import { ZERO } from '../core/vector';
import { sampleOrbitKm } from './sceneModel';

const JD = 2461375.5;
const input = (o: Partial<SceneFrameInput> = {}): SceneFrameInput => ({
  jdTdb: JD,
  focusId: 'earth',
  focusRequestId: null,
  selectedId: null,
  scaleMode: 'display',
  reducedMotion: false,
  ...o,
});

function make(provider = new KeplerReferenceProvider()) {
  const logic = new SceneLogic(provider);
  const events: RenderSceneEvent[] = [];
  logic.subscribe((e) => events.push(e));
  const flights = () => events.filter((e) => e.type === 'flight');
  const run = (seconds: number, fi: Parameters<SceneLogic['frame']>[1] = {}, boost = false) => {
    for (let t = 0; t < seconds; t += 1 / 60) logic.frame(1 / 60, fi, boost);
  };
  return { logic, events, flights, run };
}

describe('SceneLogic: flyTo events (started / arrived / cancelled / failed)', () => {
  it('first input snaps without a flight; a later focus change emits started then arrived', () => {
    const { logic, flights, run } = make();
    logic.applyInput(input());
    expect(flights()).toHaveLength(0);
    run(0.5);
    logic.applyInput(input({ focusId: 'mars' }));
    expect(flights().map((e) => e.type === 'flight' && e.phase)).toEqual(['started']);
    run(3);
    const phases = flights().map((e) => e.type === 'flight' && e.phase);
    expect(phases).toEqual(['started', 'arrived']);
    const arrived = flights()[1];
    expect(arrived?.type === 'flight' && arrived.bodyId).toBe('mars');
  });

  it('a new focus during a flight cancels the previous one (superseded) and starts the next', () => {
    const { logic, flights, run } = make();
    logic.applyInput(input());
    run(0.2);
    logic.applyInput(input({ focusId: 'mars' }));
    run(0.1);
    logic.applyInput(input({ focusId: 'venus' }));
    run(4);
    const seq = flights().map((e) => (e.type === 'flight' ? `${e.bodyId}:${e.phase}${e.reason ? `(${e.reason})` : ''}` : ''));
    expect(seq).toEqual(['mars:started', 'mars:cancelled(superseded)', 'venus:started', 'venus:arrived']);
    // flightId 遞增且彼此不同
    const ids = flights().map((e) => (e.type === 'flight' ? e.flightId : undefined));
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).toBe(ids[3]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('manual zoom or pan during a flight cancels it (user-input)', () => {
    const { logic, flights, run } = make();
    logic.applyInput(input());
    run(0.2);
    logic.applyInput(input({ focusId: 'mars' }));
    run(0.1);
    logic.camera.zoom(0.9);
    run(0.1);
    const last = flights().at(-1);
    expect(last?.type === 'flight' && last.phase).toBe('cancelled');
    expect(last?.type === 'flight' && last.reason).toBe('user-input');
  });

  it('unknown focus emits failed(unknown-body), keeps the previous focus and does not crash', () => {
    const { logic, flights, run } = make();
    logic.applyInput(input());
    logic.applyInput(input({ focusId: 'no-such-body' }));
    const f = flights().at(-1);
    expect(f?.type === 'flight' && f.phase).toBe('failed');
    expect(f?.type === 'flight' && f.reason).toBe('unknown-body');
    expect(logic.currentFocusId).toBe('earth');
    expect(() => run(0.5)).not.toThrow();
  });

  it('scale change snaps and cancels a running flight (scale-changed)', () => {
    const { logic, flights, run } = make();
    logic.applyInput(input());
    run(0.2);
    logic.applyInput(input({ focusId: 'mars' }));
    run(0.1);
    logic.applyInput(input({ focusId: 'mars', scaleMode: 'real' }));
    const last = flights().at(-1);
    expect(last?.type === 'flight' && last.reason).toBe('scale-changed');
    expect(logic.camera.orbit.distanceUnits).toBeGreaterThan(0);
  });

  it('applyInput is idempotent for identical input', () => {
    const { logic, events } = make();
    logic.applyInput(input());
    logic.applyInput(input());
    logic.applyInput(input());
    expect(events).toEqual([]);
  });

  it('reduced motion: flyTo snaps and emits started+arrived immediately', () => {
    const { logic, flights, run } = make();
    logic.applyInput(input({ reducedMotion: true }));
    logic.applyInput(input({ focusId: 'jupiter', reducedMotion: true }));
    expect(flights().map((e) => e.type === 'flight' && e.phase)).toEqual(['started', 'arrived']);
    run(0.1);
    expect(logic.camera.orbit.distanceUnits).toBeCloseTo(4 * 0.5 + 4 * 2 * Math.log10(69911 / 1000 + 1), 0); // 4 × 展示半徑
  });

  it('dispose cancels an in-flight flight (disposed)', () => {
    const { logic, flights, run } = make();
    logic.applyInput(input());
    run(0.2);
    logic.applyInput(input({ focusId: 'mars' }));
    run(0.1);
    logic.dispose();
    const last = flights().at(-1);
    // dispose 會清空監聽器，但事件在清空前送出
    expect(last?.type === 'flight' && last.reason).toBe('disposed');
  });
});

describe('SceneLogic: commands, selection, frame model', () => {
  it('camera mode / speed scale / orbits / labels / reset', () => {
    const { logic, events, run } = make();
    logic.applyInput(input());
    logic.command({ type: 'setCameraMode', mode: 'free' });
    expect(logic.camera.mode).toBe('free');
    expect(events.at(-1)).toEqual({ type: 'cameraMode', mode: 'free' });
    logic.command({ type: 'setFlySpeedScale', scale: 100 });
    expect(logic.flySpeedScale).toBe(10); // 夾在 0.1–10
    logic.command({ type: 'setFlySpeedScale', scale: 0.001 });
    expect(logic.flySpeedScale).toBe(0.1);
    logic.command({ type: 'showOrbits', visible: false });
    expect(logic.frame(1 / 60, {}, false)?.orbits).toHaveLength(0);
    logic.command({ type: 'showOrbits', visible: true });
    expect(logic.frame(1 / 60, {}, false)?.orbits.length).toBeGreaterThan(0);
    logic.command({ type: 'showLabels', visible: false });
    expect(logic.labelsVisible).toBe(false);
    logic.camera.orbit.rotate(1, 0.3);
    logic.command({ type: 'resetCamera' });
    expect(logic.camera.mode).toBe('orbit');
    expect(events.at(-1)).toEqual({ type: 'cameraMode', mode: 'orbit' });
    expect(logic.camera.orbit.yawRad).toBe(0);
    expect(logic.camera.orbit.pitchRad).toBe(0.5);
    run(0.1);
  });

  it('fly speed scale changes how far free-flight moves', () => {
    const dist = (scale: number) => {
      const { logic, run } = make();
      logic.applyInput(input());
      logic.command({ type: 'setCameraMode', mode: 'free' });
      logic.command({ type: 'setFlySpeedScale', scale });
      const p0 = logic.camera.fly.positionUnits;
      run(1, { fwd: true });
      const p1 = logic.camera.fly.positionUnits;
      return Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
    };
    // 速度＝距最近表面距離×0.8×倍率；移動會改變表面距離，所以不是嚴格 4 倍，但必須明顯更遠
    expect(dist(4)).toBeGreaterThan(dist(1) * 1.5);
    expect(dist(0.1)).toBeLessThan(dist(1) * 0.5);
  });

  it('selection comes from the input and is reflected in the frame model; picking emits a contract select event', () => {
    const { logic, events } = make();
    logic.applyInput(input({ selectedId: 'mars' }));
    expect(logic.frame(1 / 60, {}, false)?.selectedId).toBe('mars');
    logic.pickBody('venus');
    expect(events.at(-1)).toEqual({ type: 'select', bodyId: 'venus' });
    logic.pickBody('no-such'); // 未知天體不發事件
    expect(events.filter((e) => e.type === 'select')).toHaveLength(1);
  });

  it('frame model is camera-relative: the camera body is at distance, all positions are small near the camera (real scale, 30 AU)', () => {
    const { logic } = make();
    logic.applyInput(input({ focusId: 'neptune', scaleMode: 'real' }));
    const m = logic.frame(1 / 60, {}, false);
    const n = m?.bodies.find((b) => b.body.id === 'neptune');
    expect(n).toBeDefined();
    if (!n || !m) return;
    expect(Math.hypot(n.renderPosition.x, n.renderPosition.y, n.renderPosition.z)).toBeCloseTo(m.cameraDistanceUnits, 6);
    expect(Math.hypot(m.lookAt.x, m.lookAt.y, m.lookAt.z)).toBeLessThan(1e3);
  });

  it('works with the official provider too (contract-compatible), nine planets + moon', () => {
    const { logic } = make(createEphemerisProvider() as KeplerReferenceProvider);
    logic.applyInput(input());
    const m = logic.frame(1 / 60, {}, false);
    expect(m?.bodies.length).toBeGreaterThanOrEqual(4);
  });

  it('frame() before any input returns null (no crash)', () => {
    const { logic } = make();
    expect(logic.frame(1 / 60, {}, false)).toBeNull();
  });
});

describe('scene command validation and contract event mapping', () => {
  it('parseSceneCommand accepts valid commands and rejects the rest', () => {
    expect(parseSceneCommand({ type: 'setCameraMode', mode: 'free' })).toEqual({ type: 'setCameraMode', mode: 'free' });
    expect(parseSceneCommand({ type: 'setCameraMode', mode: 'fly' })).toBeNull();
    expect(parseSceneCommand({ type: 'setFlySpeedScale', scale: 2 })).toEqual({ type: 'setFlySpeedScale', scale: 2 });
    expect(parseSceneCommand({ type: 'setFlySpeedScale', scale: -1 })).toBeNull();
    expect(parseSceneCommand({ type: 'setFlySpeedScale', scale: Number.NaN })).toBeNull();
    expect(parseSceneCommand({ type: 'showOrbits', visible: 'yes' })).toBeNull();
    expect(parseSceneCommand({ type: 'resetCamera' })).toEqual({ type: 'resetCamera' });
    expect(parseSceneCommand(null)).toBeNull();
    expect(parseSceneCommand({ type: 'nope' })).toBeNull();
  });

  it('toContractEvent (v1): flight keeps requestId/reason and drops flightId; cameraMode is internal', () => {
    expect(toContractEvent({ type: 'cameraMode', mode: 'free' })).toBeNull();
    expect(toContractEvent({ type: 'flight', bodyId: 'mars', phase: 'failed', flightId: 1, requestId: 'r1', reason: 'unknown-body' })).toEqual({
      type: 'flight',
      bodyId: 'mars',
      phase: 'failed',
      requestId: 'r1',
      reason: 'unknown-body',
    });
    expect(toContractEvent({ type: 'flight', bodyId: 'mars', phase: 'arrived', flightId: 1, requestId: null })).toEqual({
      type: 'flight',
      bodyId: 'mars',
      phase: 'arrived',
      requestId: null,
    });
    expect(toContractEvent({ type: 'select', bodyId: 'mars' })).toEqual({ type: 'select', bodyId: 'mars' });
  });
});

describe('SceneLogic: v1 contract integration (A)', () => {
  it('orbit sampling stays inside the provider coverage near its edges (no EphemerisRangeError)', () => {
    const provider = createEphemerisProvider();
    const cov = provider.coverage!('neptune')!;
    for (const jd of [cov.fromJdTdb, cov.toJdTdb, cov.toJdTdb - 1]) {
      const pts = sampleOrbitKm(provider, 'neptune', jd, 60_190, 64);
      expect(pts).toHaveLength(65);
      expect(pts.every((p) => Number.isFinite(p.x))).toBe(true);
    }
    expect(() => sampleOrbitKm(provider, 'neptune', cov.toJdTdb, 1e6, 8)).not.toThrow(); // 週期 > coverage
  });

  const flightsOf = (events: RenderSceneEvent[]) =>
    events.flatMap((e) => (e.type === 'flight' ? [{ phase: e.phase, requestId: e.requestId, reason: e.reason }] : []));

  it('carries the focus requestId through started → arrived', () => {
    const { logic, events, run } = make();
    logic.applyInput(input());
    logic.applyInput(input({ focusId: 'mars', focusRequestId: 'req-1' }));
    run(5);
    expect(flightsOf(events)).toEqual([
      { phase: 'started', requestId: 'req-1', reason: undefined },
      { phase: 'arrived', requestId: 'req-1', reason: undefined },
    ]);
  });

  it('superseded flight keeps its own requestId; the new one gets the new requestId', () => {
    const { logic, events, run } = make();
    logic.applyInput(input());
    logic.applyInput(input({ focusId: 'mars', focusRequestId: 'a' }));
    run(0.05);
    logic.applyInput(input({ focusId: 'jupiter', focusRequestId: 'b' }));
    run(5);
    const f = flightsOf(events);
    expect(f).toContainEqual({ phase: 'cancelled', requestId: 'a', reason: 'superseded' });
    expect(f.at(-1)).toEqual({ phase: 'arrived', requestId: 'b', reason: undefined });
  });

  it('unknown body fails with the request id', () => {
    const { logic, events } = make();
    logic.applyInput(input());
    logic.applyInput(input({ focusId: 'pluto', focusRequestId: 'x' }));
    expect(flightsOf(events)).toEqual([{ phase: 'failed', requestId: 'x', reason: 'unknown-body' }]);
  });

  it('re-requesting the current focus reports started + arrived immediately for that requestId', () => {
    const { logic, events } = make();
    logic.applyInput(input());
    logic.applyInput(input({ focusRequestId: 'again' }));
    expect(flightsOf(events)).toEqual([
      { phase: 'started', requestId: 'again', reason: undefined },
      { phase: 'arrived', requestId: 'again', reason: undefined },
    ]);
  });

  it('emits throttled camera events (≤ 4 Hz) with a non-negative altitude', () => {
    const { logic, events, run } = make();
    logic.applyInput(input());
    run(1);
    const cams = events.filter((e) => e.type === 'camera');
    expect(cams.length).toBeGreaterThanOrEqual(3);
    expect(cams.length).toBeLessThanOrEqual(5);
    for (const c of cams) {
      if (c.type !== 'camera') continue;
      expect(c.focusId).toBe('earth');
      expect(c.mode).toBe('orbit');
      expect(c.altitudeKm).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('CameraController.flyTo without animation / reset', () => {
  it('animate=false emits started+arrived at once and jumps to the target distance', () => {
    const c = new CameraController();
    c.flyTo('a', 2, false);
    expect(c.drainEvents().map((e) => e.phase)).toEqual(['started', 'arrived']);
    expect(c.orbit.distanceUnits).toBe(8);
    c.update({ dtSeconds: 1 / 60, focusId: 'a', focusPositionUnits: ZERO, nearestSurfaceUnits: 1, flyInput: {}, boost: false });
    expect(c.drainEvents()).toEqual([]);
  });
  it('reset approaches the default distance without flight events and releases the goal so manual zoom sticks', () => {
    const c = new CameraController();
    c.reset(3);
    for (let i = 0; i < 300; i++) c.update({ dtSeconds: 1 / 60, focusId: 'a', focusPositionUnits: ZERO, nearestSurfaceUnits: 1, flyInput: {}, boost: false });
    expect(Math.abs(c.orbit.distanceUnits - 12)).toBeLessThan(12 * 0.011); // 抵達容差 1%
    expect(c.drainEvents()).toEqual([]);
    c.orbit.distanceUnits = 50;
    for (let i = 0; i < 60; i++) c.update({ dtSeconds: 1 / 60, focusId: 'a', focusPositionUnits: ZERO, nearestSurfaceUnits: 1, flyInput: {}, boost: false });
    expect(c.orbit.distanceUnits).toBe(50);
  });
});

describe('labels layout', () => {
  const c = (id: string, x: number, y: number, priority = 1, extra: Partial<LabelCandidate> = {}): LabelCandidate => ({ id, text: id, xPx: x, yPx: y, radiusPx: 5, priority, behind: false, ...extra });
  it('places non-overlapping labels and hides overlapping lower-priority ones', () => {
    const placed = layoutLabels([c('earth', 100, 100, 1), c('moon', 102, 101, 0), c('mars', 400, 300, 1)], 800, 600);
    expect(placed.map((p) => p.id).sort()).toEqual(['earth', 'mars']);
  });
  it('higher priority (selected) wins an overlap', () => {
    const placed = layoutLabels([c('a', 100, 100, 1), c('b', 100, 100, 3)], 800, 600);
    expect(placed.map((p) => p.id)).toEqual(['b']);
  });
  it('drops labels behind the camera or off screen', () => {
    const placed = layoutLabels([c('behind', 100, 100, 1, { behind: true }), c('off', -500, 100), c('nan', Number.NaN, 5), c('ok', 50, 50)], 800, 600);
    expect(placed.map((p) => p.id)).toEqual(['ok']);
  });
  it('CJK text is estimated wider than Latin', () => {
    expect(estimateLabelWidthPx('地球')).toBeGreaterThan(estimateLabelWidthPx('ab'));
  });
});

describe('visual style helpers (visual-only, not scientific data)', () => {
  it('selected orbit is brightest amber; others dimmer', () => {
    expect(orbitLineStyle({ selected: true, focus: false }).color).toBe(ORBIT_COLOR_SELECTED);
    expect(orbitLineStyle({ selected: true, focus: false }).opacity).toBeGreaterThan(orbitLineStyle({ selected: false, focus: true }).opacity);
    expect(orbitLineStyle({ selected: false, focus: true }).opacity).toBeGreaterThan(orbitLineStyle({ selected: false, focus: false }).opacity);
  });
  it('marker diameter grows with distance so it keeps a minimum on-screen size, never smaller than the body', () => {
    const fov = (50 * Math.PI) / 180;
    const near = markerDiameterUnits(10, 20, fov, 800, 40);
    const far = markerDiameterUnits(10, 2000, fov, 800, 40);
    expect(near).toBe(10);
    expect(far).toBeGreaterThan(10);
    expect(markerDiameterUnits(10, 0, fov, 800, 40)).toBe(10);
  });
});

describe('body extras: provider data first, B fallback second, always flagged', () => {
  it('reads C-style optional fields structurally', () => {
    const body = { id: 'x', name: { en: 'X', zhTW: 'X' }, kind: 'planet', parentId: 'sun', meanRadiusKm: 1, color: '#fff', rotationPeriodHours: 10, rotationRetrograde: true, orbitalPeriodDays: 100 } as never;
    expect(readBodyExtras(body)).toMatchObject({ rotationPeriodHours: 10, rotationRetrograde: true, orbitalPeriodDays: 100 });
    expect(rotationPeriodSigned(body)).toEqual({ hours: -10, source: 'provider' });
    expect(orbitPeriodFor(body)).toEqual({ days: 100, source: 'provider' });
  });
  it('falls back to B’s placeholder / JPL Table 1 only when the provider has nothing, and says so', () => {
    const p = new KeplerReferenceProvider();
    expect(rotationPeriodSigned(p.getBody('earth'))?.source).toBe('fallback');
    expect(orbitPeriodFor(p.getBody('earth'))?.source).toBe('fallback');
    expect(orbitPeriodFor(p.getBody('sun'))).toBeNull();
  });
  it('rotation direction: retrograde runs backwards', () => {
    const fwd = { id: 'x', name: { en: '', zhTW: '' }, kind: 'planet', parentId: null, meanRadiusKm: 1, color: '#fff', rotationPeriodHours: 24 } as never;
    const rev = { id: 'x', name: { en: '', zhTW: '' }, kind: 'planet', parentId: null, meanRadiusKm: 1, color: '#fff', rotationPeriodHours: 24, rotationRetrograde: true } as never;
    const a0 = rotationAngleFor(fwd, 1000.0);
    const a1 = rotationAngleFor(fwd, 1000.1);
    const b0 = rotationAngleFor(rev, 1000.0);
    const b1 = rotationAngleFor(rev, 1000.1);
    const wrap = (d: number) => Math.atan2(Math.sin(d), Math.cos(d)); // 角度差正規化到 (−π, π]
    expect(wrap(a1 - a0)).toBeGreaterThan(0);
    expect(wrap(b1 - b0)).toBeLessThan(0);
  });
});
