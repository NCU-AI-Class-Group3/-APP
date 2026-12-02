import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { timeRangeOf, toFlightResult } from '../App';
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

describe('toFlightResult (A → D FlightAdapter)', () => {
  it('maps only a real arrival to "arrived"; no scene → mock-applied (not completed)', () => {
    expect(toFlightResult({ status: 'arrived', requestId: 'r', bodyId: 'mars' }).status).toBe('arrived');
    expect(toFlightResult({ status: 'unverified', requestId: 'r', bodyId: 'mars', reason: 'scene-not-mounted' }).status).toBe('mock-applied');
    expect(toFlightResult({ status: 'cancelled', requestId: 'r', bodyId: 'mars', reason: 'user-input' }).message).toContain('使用者操作相機');
    expect(toFlightResult({ status: 'failed', requestId: 'r', bodyId: 'mars', reason: 'out-of-range' }).message).toContain('超出星曆有效範圍');
  });
});
