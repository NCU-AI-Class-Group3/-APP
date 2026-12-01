import agentCases from '../../../shared/fixtures/agent_cases.json';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseCommand } from '../contracts/commands';
import { initialAppState, reduce, useAppStore } from './store';

describe('parseCommand', () => {
  it('accepts every command in the shared agent fixture', () => {
    for (const c of agentCases.cases) {
      for (const cmd of c.expected ?? []) expect(parseCommand(cmd)).toEqual(cmd);
    }
  });

  it('accepts an optional focus requestId and rejects invalid ones', () => {
    expect(parseCommand({ type: 'focus', bodyId: 'mars', requestId: 'ai-1' })).toEqual({ type: 'focus', bodyId: 'mars', requestId: 'ai-1' });
    expect(parseCommand({ type: 'focus', bodyId: 'mars', requestId: null })).toEqual({ type: 'focus', bodyId: 'mars' });
    expect(parseCommand({ type: 'focus', bodyId: 'mars', requestId: '' })).toBeNull();
    expect(parseCommand({ type: 'focus', bodyId: 'mars', requestId: 'x'.repeat(65) })).toBeNull();
    expect(parseCommand({ type: 'focus', bodyId: 'mars', requestId: 7 })).toBeNull();
  });

  it('rejects malformed input', () => {
    for (const bad of [null, 'focus', {}, { type: 'focus' }, { type: 'setScale', mode: 'huge' }, { type: 'setTime', jdTdb: Number.NaN }, { type: 'rm -rf' }]) {
      expect(parseCommand(bad)).toBeNull();
    }
  });
});

describe('app store', () => {
  beforeEach(() => useAppStore.setState(initialAppState(new Date('2000-01-01T11:58:55.816Z'))));

  it('starts at the given date in TDB', () => {
    expect(useAppStore.getState().simTimeJdTdb).toBeCloseTo(2_451_545, 6);
  });

  it('applies commands through dispatch', () => {
    const { dispatch } = useAppStore.getState();
    dispatch({ type: 'focus', bodyId: 'mars' });
    dispatch({ type: 'setScale', mode: 'real' });
    const s = useAppStore.getState();
    expect([s.focusId, s.selectedId, s.scaleMode, s.focusRequestId]).toEqual(['mars', 'mars', 'real', null]);
    dispatch({ type: 'focus', bodyId: 'moon', requestId: 'r1' });
    expect(useAppStore.getState().focusRequestId).toBe('r1');
  });

  it('advances time by rate × dt and stops while paused', () => {
    const { dispatch, tick } = useAppStore.getState();
    dispatch({ type: 'setTimeRate', daysPerSecond: 10 });
    tick(0.5);
    expect(useAppStore.getState().simTimeJdTdb).toBeCloseTo(2_451_550, 6);
    dispatch({ type: 'setPaused', paused: true });
    tick(1);
    expect(useAppStore.getState().simTimeJdTdb).toBeCloseTo(2_451_550, 6);
  });

  it('reduce is pure', () => {
    const s = initialAppState();
    const next = reduce(s, { type: 'setPaused', paused: true });
    expect(s.paused).toBe(false);
    expect(next.paused).toBe(true);
  });
});
