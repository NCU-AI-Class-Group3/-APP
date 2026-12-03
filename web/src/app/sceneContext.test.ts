import { describe, expect, it } from 'vitest';
import { CHAT_LIMITS, SCIENCE_TOOL_NAMES } from '../contracts/api';
import { parseCommand } from '../contracts/commands';
import { createEphemerisProvider, VALIDATED_RANGE_JD_TDB } from '../ephemeris';
import { AI_CAPABILITIES, buildChatContext, newChatRequestId, trimHistory } from './sceneContext';
import { initialAppState } from './store';

describe('buildChatContext (Phase 2 M0)', () => {
  const provider = createEphemerisProvider();
  const range = { fromJdTdb: VALIDATED_RANGE_JD_TDB[0], toJdTdb: VALIDATED_RANGE_JD_TDB[1] };

  it('includes date, focus, selection, scale, valid range, operable bodies and capabilities', () => {
    const state = { ...initialAppState(new Date('2026-12-03T00:00:00Z')), focusId: 'earth', selectedId: 'mars', simTimeRangeJdTdb: range };
    const ctx = buildChatContext(state, provider);
    expect(ctx).toMatchObject({ focusId: 'earth', selectedId: 'mars', scaleMode: 'display', validRangeJdTdb: range });
    expect(ctx.jdTdb).toBeCloseTo(state.simTimeJdTdb, 9);
    expect(ctx.bodyIds).toEqual(['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon']);
    expect(ctx.capabilities).toEqual([...AI_CAPABILITIES]);
  });

  it('omits selection and range when absent', () => {
    const ctx = buildChatContext({ ...initialAppState(), selectedId: null, simTimeRangeJdTdb: null }, provider);
    expect('selectedId' in ctx).toBe(false);
    expect('validRangeJdTdb' in ctx).toBe(false);
  });

  it('every advertised capability is a Command type parseCommand accepts', () => {
    const samples: Record<string, unknown> = {
      focus: { type: 'focus', bodyId: 'mars' },
      select: { type: 'select', bodyId: null },
      setTime: { type: 'setTime', jdTdb: 2461377.5 },
      setTimeRate: { type: 'setTimeRate', daysPerSecond: 1 },
      setPaused: { type: 'setPaused', paused: true },
      setScale: { type: 'setScale', mode: 'real' },
    };
    for (const c of AI_CAPABILITIES) expect(parseCommand(samples[c])).not.toBeNull();
  });
});

describe('trimHistory', () => {
  it('keeps the most recent turns within the turn limit', () => {
    const turns = Array.from({ length: 25 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: `m${i}` }));
    const out = trimHistory(turns);
    expect(out).toHaveLength(CHAT_LIMITS.maxHistoryTurns);
    expect(out.at(-1)?.content).toBe('m24');
  });

  it('respects the total character budget and truncates single long turns', () => {
    const out = trimHistory([
      { role: 'user', content: 'a'.repeat(5000) },
      { role: 'assistant', content: 'b'.repeat(1990) },
      { role: 'user', content: 'c'.repeat(1990) },
      { role: 'assistant', content: 'd'.repeat(1990) },
      { role: 'user', content: 'e'.repeat(1990) },
    ]);
    const total = out.reduce((n, t) => n + t.content.length, 0);
    expect(total).toBeLessThanOrEqual(CHAT_LIMITS.maxHistoryChars);
    expect(out.every((t) => t.content.length <= CHAT_LIMITS.maxMessageChars)).toBe(true);
    expect(out.at(-1)?.content[0]).toBe('e');
  });

  it('drops empty turns', () => {
    expect(trimHistory([{ role: 'user', content: '' }, { role: 'assistant', content: 'ok' }])).toEqual([{ role: 'assistant', content: 'ok' }]);
  });
});

describe('contract constants', () => {
  it('request id fits the 64-char limit', () => {
    expect(newChatRequestId().length).toBeLessThanOrEqual(64);
    expect(newChatRequestId()).not.toBe(newChatRequestId());
  });

  it('reserved science tools are read-only names only', () => {
    expect([...SCIENCE_TOOL_NAMES]).toEqual(['getBodyInfo', 'getDistance', 'compareBodies', 'getSceneContext']);
  });
});
