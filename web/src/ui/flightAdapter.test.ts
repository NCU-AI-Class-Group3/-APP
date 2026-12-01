import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialAppState, useAppStore } from '../app/store';
import type { Command } from '../contracts/commands';
import { MockEphemerisProvider } from '../mocks/mockEphemeris';
import { createCommandExecutor, createFocusOnlyAdapter } from './flightAdapter';

const provider = new MockEphemerisProvider();
const setup = () => {
  const dispatch = vi.fn((c: Command) => useAppStore.getState().dispatch(c));
  const flight = createFocusOnlyAdapter(provider, dispatch);
  return { dispatch, flight, exec: createCommandExecutor(provider, dispatch, flight) };
};

describe('focus-only flight adapter (Mock)', () => {
  beforeEach(() => useAppStore.setState(initialAppState()));

  it('dispatches focus and reports mock-applied — never "arrived"', async () => {
    const { flight } = setup();
    const r = await flight.fly('mars');
    expect(r.status).toBe('mock-applied');
    expect(r.message).toContain('Mock');
    expect(useAppStore.getState().focusId).toBe('mars');
  });
  it('fails for unknown bodies without dispatching (no guessing)', async () => {
    const { flight, dispatch } = setup();
    expect((await flight.fly('andromeda')).status).toBe('failed');
    expect(dispatch).not.toHaveBeenCalled();
    expect(useAppStore.getState().focusId).toBe('earth');
  });
  it('honours an already-aborted signal', async () => {
    const { flight, dispatch } = setup();
    const c = new AbortController();
    c.abort();
    expect((await flight.fly('mars', c.signal)).status).toBe('cancelled');
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('command executor', () => {
  beforeEach(() => useAppStore.setState(initialAppState()));

  it('select of unknown id fails and leaves selection untouched', async () => {
    const { exec } = setup();
    useAppStore.getState().dispatch({ type: 'select', bodyId: 'earth' });
    expect((await exec({ type: 'select', bodyId: 'nope' })).status).toBe('failed');
    expect(useAppStore.getState().selectedId).toBe('earth');
  });
  it('applies scale / pause / time commands through dispatch (Zustand sync)', async () => {
    const { exec } = setup();
    expect((await exec({ type: 'setScale', mode: 'real' })).status).toBe('succeeded');
    expect((await exec({ type: 'setPaused', paused: true })).status).toBe('succeeded');
    await exec({ type: 'setTimeRate', daysPerSecond: 30 });
    const s = useAppStore.getState();
    expect([s.scaleMode, s.paused, s.timeRateDaysPerSecond]).toEqual(['real', true, 30]);
  });
});
