import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { timeRangeOf } from '../App';
import { SceneLogic, toContractEvent } from '../render/sceneLogic';
import type { AppState } from './store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { SceneEvent } from '../contracts/scene';
import { createEphemerisProvider, VALIDATED_RANGE_JD_TDB } from '../ephemeris';
import { MockEphemerisProvider } from '../mocks/mockEphemeris';
import { createCommandRunner } from './commandRunner';
import { createSceneHub } from './sceneHub';
import { advance, clampTime, initialAppState, reduce, useAppStore } from './store';

const RANGE = { fromJdTdb: 2_396_758.5, toJdTdb: 2_506_331.5 };

describe('store: simulation time is limited to the ephemeris coverage', () => {
  beforeEach(() => useAppStore.setState(initialAppState(new Date('2026-12-01T00:00:00Z'))));

  it('clampTime reports which edge was hit', () => {
    expect(clampTime(1, RANGE)).toEqual({ jdTdb: RANGE.fromJdTdb, limit: 'start' });
    expect(clampTime(3e6, RANGE)).toEqual({ jdTdb: RANGE.toJdTdb, limit: 'end' });
    expect(clampTime(2_460_000, RANGE)).toEqual({ jdTdb: 2_460_000, limit: null });
    expect(clampTime(1, null)).toEqual({ jdTdb: 1, limit: null });
  });

  it('setTime outside the range is clamped and flagged', () => {
    const s = { ...initialAppState(), simTimeRangeJdTdb: RANGE };
    const next = reduce(s, { type: 'setTime', jdTdb: RANGE.toJdTdb + 1000 });
    expect([next.simTimeJdTdb, next.timeLimit]).toEqual([RANGE.toJdTdb, 'end']);
    expect(reduce(next, { type: 'setTime', jdTdb: 2_460_000 }).timeLimit).toBeNull();
  });

  it('the clock stops at the edge and pauses instead of extrapolating', () => {
    const s = { ...initialAppState(), simTimeRangeJdTdb: RANGE, simTimeJdTdb: RANGE.toJdTdb - 1, timeRateDaysPerSecond: 365 };
    expect(advance(s, 1)).toEqual({ simTimeJdTdb: RANGE.toJdTdb, timeLimit: 'end', paused: true });
    const back = { ...s, timeRateDaysPerSecond: -365, simTimeJdTdb: RANGE.fromJdTdb + 1 };
    expect(advance(back, 1)).toEqual({ simTimeJdTdb: RANGE.fromJdTdb, timeLimit: 'start', paused: true });
  });

  it('setTimeRange clamps the current time immediately', () => {
    useAppStore.getState().setTimeRange({ fromJdTdb: 2_300_000, toJdTdb: 2_400_000 });
    expect(useAppStore.getState().simTimeJdTdb).toBe(2_400_000);
    expect(useAppStore.getState().timeLimit).toBe('end');
  });
});

describe('timeRangeOf', () => {
  it('uses the provider coverage (astronomy-engine: 1850–2150 TDB)', () => {
    expect(timeRangeOf(createEphemerisProvider())).toEqual({ fromJdTdb: VALIDATED_RANGE_JD_TDB[0], toJdTdb: VALIDATED_RANGE_JD_TDB[1] });
  });

  it('is unlimited for providers without coverage (Mock)', () => {
    expect(timeRangeOf(new MockEphemerisProvider())).toBeNull();
  });

  it('intersects per-body coverage', () => {
    const base = new MockEphemerisProvider();
    const p: EphemerisProvider = { id: base.id, listBodies: () => base.listBodies(), getBody: (id) => base.getBody(id), getState: (id, jd) => base.getState(id, jd), coverage: (id) => (id === 'mars' ? { fromJdTdb: 10, toJdTdb: 20 } : { fromJdTdb: 0, toJdTdb: 100 }) };
    expect(timeRangeOf(p)).toEqual({ fromJdTdb: 10, toJdTdb: 20 });
  });
});

describe('CommandRunner: one execution path for UI and AI; arrived only from the scene', () => {
  const provider = new MockEphemerisProvider();
  let hub: ReturnType<typeof createSceneHub>;
  let dispatched: unknown[];
  const live = () => hub.attach({ command: () => undefined });

  beforeEach(() => {
    vi.useFakeTimers();
    hub = createSceneHub();
    dispatched = [];
  });
  afterEach(() => vi.useRealTimers());

  const runner = () => createCommandRunner({ provider, dispatch: (c) => dispatched.push(c), scene: hub, startTimeoutMs: 1000 });
  const flightFor = (requestId: string, phase: 'started' | 'arrived' | 'cancelled' | 'failed', reason?: string): SceneEvent =>
    (reason ? { type: 'flight', bodyId: 'mars', requestId, phase, reason } : { type: 'flight', bodyId: 'mars', requestId, phase }) as SceneEvent;

  it('focus resolves arrived only after the matching arrived event', async () => {
    live();
    const r = runner();
    let done = false;
    const p = r.fly('mars').then((x) => ((done = true), x));
    const sent = dispatched[0] as { type: string; requestId: string };
    expect(sent).toMatchObject({ type: 'focus', bodyId: 'mars' });
    hub.emit(flightFor(sent.requestId, 'started'));
    hub.emit(flightFor('someone-else', 'arrived'));
    await Promise.resolve();
    expect(done).toBe(false);
    hub.emit(flightFor(sent.requestId, 'arrived'));
    expect(await p).toMatchObject({ status: 'arrived', bodyId: 'mars', requestId: sent.requestId });
  });

  it('reports cancelled and failed with the scene reason', async () => {
    live();
    const r = runner();
    const p1 = r.fly('mars');
    const id1 = (dispatched[0] as { requestId: string }).requestId;
    hub.emit(flightFor(id1, 'started'));
    hub.emit(flightFor(id1, 'cancelled', 'superseded'));
    expect(await p1).toMatchObject({ status: 'cancelled', reason: 'superseded' });
    const p2 = r.fly('mars');
    const id2 = (dispatched[1] as { requestId: string }).requestId;
    hub.emit(flightFor(id2, 'failed', 'out-of-range'));
    expect(await p2).toMatchObject({ status: 'failed', reason: 'out-of-range' });
  });

  it('fails with timeout when the scene never starts the flight', async () => {
    live();
    const p = runner().fly('mars');
    vi.advanceTimersByTime(1001);
    expect(await p).toMatchObject({ status: 'failed', reason: 'timeout' });
  });

  it('is unverified (never "arrived") when no scene is mounted', async () => {
    expect(await runner().fly('mars')).toMatchObject({ status: 'unverified', reason: 'scene-not-mounted' });
    expect(dispatched).toHaveLength(1);
  });

  it('rejects invalid commands and unknown bodies without dispatching', async () => {
    const r = runner();
    expect(await r.run({ type: 'rm -rf' })).toMatchObject({ status: 'rejected', reason: 'invalid-command' });
    expect(await r.run({ type: 'focus', bodyId: 'pluto' })).toMatchObject({ status: 'rejected', reason: 'unknown-body' });
    expect(await r.run({ type: 'select', bodyId: 'pluto' })).toMatchObject({ status: 'rejected', reason: 'unknown-body' });
    expect(dispatched).toEqual([]);
    expect(await r.run({ type: 'setScale', mode: 'real' })).toMatchObject({ status: 'succeeded' });
    expect(dispatched).toEqual([{ type: 'setScale', mode: 'real' }]);
  });

  it('keeps an AI-provided requestId', async () => {
    live();
    const p = runner().run({ type: 'focus', bodyId: 'mars', requestId: 'ai-7' });
    expect(dispatched[0]).toEqual({ type: 'focus', bodyId: 'mars', requestId: 'ai-7' });
    hub.emit(flightFor('ai-7', 'arrived'));
    expect(await p).toMatchObject({ status: 'arrived', requestId: 'ai-7' });
  });
});

describe('SceneHub + CommandRunner on the real scene core (B) and real ephemeris (C)', () => {
  // 與 App 相同的接線，但不需要 WebGL：B 的 SceneLogic 是與 DOM 無關的場景狀態機。
  function wire() {
    const provider = createEphemerisProvider();
    const hub = createSceneHub();
    const logic = new SceneLogic(provider);
    logic.subscribe((e) => {
      const c = toContractEvent(e);
      if (c) hub.emit(c);
    });
    let state: AppState = { ...initialAppState(new Date('2026-12-02T00:00:00Z')), simTimeRangeJdTdb: { fromJdTdb: VALIDATED_RANGE_JD_TDB[0], toJdTdb: VALIDATED_RANGE_JD_TDB[1] } };
    const toInput = (s: AppState) => ({
      jdTdb: s.simTimeJdTdb,
      focusId: s.focusId,
      focusRequestId: s.focusRequestId,
      selectedId: s.selectedId,
      scaleMode: s.scaleMode,
      reducedMotion: false,
    });
    logic.applyInput(toInput(state));
    const events: SceneEvent[] = [];
    hub.subscribe((e) => events.push(e));
    const runner = createCommandRunner({
      provider,
      scene: hub,
      dispatch: (c) => {
        state = reduce(state, c);
        logic.applyInput(toInput(state));
      },
    });
    const frames = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) logic.frame(1 / 60, {}, false);
    };
    return { hub, logic, runner, events, frames, getState: () => state };
  }

  it('fly → real started/arrived for the same requestId; state follows', async () => {
    const w = wire();
    w.hub.attach({ command: (c) => w.logic.command(c) });
    const pending = w.runner.fly('saturn');
    w.frames(6);
    const r = await pending;
    expect(r.status).toBe('arrived');
    const flights = w.events.filter((e) => e.type === 'flight');
    expect(flights.map((e) => e.type === 'flight' && [e.phase, e.requestId])).toEqual([
      ['started', r.requestId],
      ['arrived', r.requestId],
    ]);
    expect([w.getState().focusId, w.getState().focusRequestId]).toEqual(['saturn', r.requestId]);
  });

  it('a new destination supersedes the running flight; user zoom cancels with user-input', async () => {
    const w = wire();
    w.hub.attach({ command: (c) => w.logic.command(c) });
    const first = w.runner.fly('neptune');
    w.frames(0.05);
    const second = w.runner.fly('mars');
    w.frames(0.05);
    w.logic.camera.zoom(1.2); // 使用者縮放（SceneInput 的滾輪）
    w.frames(1 / 60); // 場景在下一幀送出事件
    expect(await first).toMatchObject({ status: 'cancelled', reason: 'superseded' });
    expect(await second).toMatchObject({ status: 'cancelled', reason: 'user-input' });
  });

  it('scene-reported failure reaches the caller with the requestId (unknown body bypassing the runner check)', () => {
    const w = wire();
    w.logic.applyInput({ jdTdb: w.getState().simTimeJdTdb, focusId: 'pluto', focusRequestId: 'direct-1', selectedId: null, scaleMode: 'display', reducedMotion: false });
    expect(w.events.filter((e) => e.type === 'flight')).toEqual([
      { type: 'flight', bodyId: 'pluto', phase: 'failed', requestId: 'direct-1', reason: 'unknown-body' },
    ]);
  });

  it('camera commands through the hub change the mode and emit camera events', () => {
    const w = wire();
    w.hub.attach({ command: (c) => w.logic.command(c) });
    w.hub.command({ type: 'setCameraMode', mode: 'free' });
    w.frames(0.3);
    expect(w.hub.lastCamera()).toMatchObject({ type: 'camera', mode: 'free' });
    w.hub.command({ type: 'resetCamera' });
    w.frames(0.3);
    expect(w.hub.lastCamera()).toMatchObject({ mode: 'orbit' });
  });

  it('without a mounted scene the result is unverified, never arrived', async () => {
    const w = wire();
    expect(await w.runner.fly('mars')).toMatchObject({ status: 'unverified', reason: 'scene-not-mounted' });
  });
});
