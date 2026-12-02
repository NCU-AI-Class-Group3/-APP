import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialAppState, useAppStore } from '../app/store';
import type { Command } from '../contracts/commands';
import { MockEphemerisProvider } from '../mocks/mockEphemeris';
import { createCommandExecutor, startFocus, type ExecutorDeps } from './flightAdapter';
import { FlightTracker } from './flightTracker';
import { createSceneBridge } from './sceneBridge';

const provider = new MockEphemerisProvider();

function setup(live: boolean) {
  const dispatch = vi.fn((c: Command) => useAppStore.getState().dispatch(c));
  const bridge = createSceneBridge();
  if (live) bridge.attach({ command: () => undefined });
  const tracker = new FlightTracker({ startTimeoutMs: 50 });
  const deps: ExecutorDeps = { provider, dispatch, tracker, bridge };
  return { dispatch, bridge, tracker, deps, exec: createCommandExecutor(deps) };
}

describe('focus without a wired scene (Mock)', () => {
  beforeEach(() => useAppStore.setState(initialAppState()));

  it('dispatches focus with a requestId and reports mock — never "arrived"', async () => {
    const { deps } = setup(false);
    const { requestId, done } = startFocus(deps, 'mars');
    const r = await done;
    expect(r.status).toBe('mock');
    expect(r.message).toContain('Mock');
    expect(r.message).not.toContain('已抵達');
    expect(useAppStore.getState().focusId).toBe('mars');
    expect(useAppStore.getState().focusRequestId).toBe(requestId);
  });
  it('fails for unknown bodies without dispatching (no guessing)', async () => {
    const { deps, dispatch } = setup(false);
    expect((await startFocus(deps, 'andromeda').done).status).toBe('failed');
    expect(dispatch).not.toHaveBeenCalled();
    expect(useAppStore.getState().focusId).toBe('earth');
  });
});

describe('focus with a live scene (real events)', () => {
  beforeEach(() => useAppStore.setState(initialAppState()));

  it('succeeds only after arrived for the same requestId', async () => {
    const { deps, tracker } = setup(true);
    const { requestId, done } = startFocus(deps, 'mars');
    let settled = false;
    void done.then(() => (settled = true));
    tracker.handle({ type: 'flight', bodyId: 'mars', phase: 'started', requestId });
    await Promise.resolve();
    expect(settled).toBe(false);
    tracker.handle({ type: 'flight', bodyId: 'mars', phase: 'arrived', requestId });
    const r = await done;
    expect(r.status).toBe('succeeded');
    expect(r.message).toContain('arrived');
  });
  it('cancelled and failed carry a readable reason', async () => {
    const a = setup(true);
    const s1 = startFocus(a.deps, 'mars');
    a.tracker.handle({ type: 'flight', bodyId: 'mars', phase: 'cancelled', requestId: s1.requestId, reason: 'user-input' });
    const r1 = await s1.done;
    expect(r1.status).toBe('cancelled');
    expect(r1.message).toContain('使用者手動操作相機');
    const s2 = startFocus(a.deps, 'earth');
    a.tracker.handle({ type: 'flight', bodyId: 'earth', phase: 'failed', requestId: s2.requestId, reason: 'out-of-range' });
    const r2 = await s2.done;
    expect(r2.status).toBe('failed');
    expect(r2.message).toContain('超出星曆有效範圍');
  });
  it('fails with a timeout when the scene never reports started', async () => {
    const { deps } = setup(true);
    const r = await startFocus(deps, 'mars').done;
    expect(r.status).toBe('failed');
    expect(r.message).toContain('未在時限內回應');
  });
});

describe('command executor', () => {
  beforeEach(() => useAppStore.setState(initialAppState()));

  it('select of unknown id fails and leaves selection untouched', async () => {
    const { exec } = setup(false);
    useAppStore.getState().dispatch({ type: 'select', bodyId: 'earth' });
    expect((await exec({ type: 'select', bodyId: 'nope' })).status).toBe('failed');
    expect(useAppStore.getState().selectedId).toBe('earth');
  });
  it('applies scale / pause / time commands through dispatch (Zustand sync)', async () => {
    const { exec } = setup(false);
    expect((await exec({ type: 'setScale', mode: 'real' })).status).toBe('succeeded');
    expect((await exec({ type: 'setPaused', paused: true })).status).toBe('succeeded');
    await exec({ type: 'setTimeRate', daysPerSecond: 30 });
    const s = useAppStore.getState();
    expect([s.scaleMode, s.paused, s.timeRateDaysPerSecond]).toEqual(['real', true, 30]);
  });
});
