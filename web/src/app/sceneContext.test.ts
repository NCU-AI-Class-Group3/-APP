import { describe, expect, it } from 'vitest';
import { CHAT_LIMITS, CHAT_SOFT_REQUEST_BYTES, SCIENCE_TOOL_NAMES, type ChatTurn } from '../contracts/api';
import { parseCommand } from '../contracts/commands';
import { createEphemerisProvider, VALIDATED_RANGE_JD_TDB } from '../ephemeris';
import {
  AI_CAPABILITIES,
  buildChatContext,
  chatRequestBytes,
  codePointLength,
  newChatRequestId,
  prepareChatRequest,
  toWellFormed,
  trimHistory,
} from './sceneContext';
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
    const turns = Array.from({ length: 24 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: `m${i}` }));
    const out = trimHistory(turns);
    expect(out).toHaveLength(CHAT_LIMITS.maxHistoryTurns);
    expect(out[0]).toEqual({ role: 'user', content: 'm14' });
    expect(out.at(-1)?.content).toBe('m23');
    // 25 則（以 user 結尾）時，最近 10 則的第一則是 assistant → 移除，剩 9 則且以 user 開頭
    const odd = trimHistory([...turns, { role: 'user', content: 'm24' }]);
    expect(odd).toHaveLength(CHAT_LIMITS.maxHistoryTurns - 1);
    expect(odd[0]?.role).toBe('user');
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

  it('drops empty and whitespace-only turns', () => {
    expect(trimHistory([{ role: 'user', content: '' }, { role: 'user', content: '  ' }, { role: 'user', content: 'q' }, { role: 'assistant', content: 'ok' }])).toEqual([
      { role: 'user', content: 'q' },
      { role: 'assistant', content: 'ok' },
    ]);
  });

  it('always starts with a user turn (drops an orphaned answer whose question was trimmed)', () => {
    const turns = [
      { role: 'user' as const, content: 'q1' },
      { role: 'assistant' as const, content: 'a'.repeat(1990) },
      { role: 'user' as const, content: 'q2' },
      ...Array.from({ length: 3 }, () => [
        { role: 'assistant' as const, content: 'b'.repeat(1990) },
        { role: 'user' as const, content: 'q' },
      ]).flat(),
    ];
    const out = trimHistory(turns);
    expect(out[0]?.role).toBe('user');
    expect(out.reduce((n, t) => n + codePointLength(t.content), 0)).toBeLessThanOrEqual(CHAT_LIMITS.maxHistoryChars);
  });

  it('counts emoji and CJK extension characters as one code point and never splits surrogate pairs', () => {
    const emoji = '😀'.repeat(2500); // JS length 5000, 2500 code points
    const ext = '𠀀'.repeat(2500); // U+20000
    const out = trimHistory([
      { role: 'user', content: emoji },
      { role: 'assistant', content: ext },
    ]);
    for (const t of out) {
      expect(codePointLength(t.content)).toBe(CHAT_LIMITS.maxMessageChars);
      expect(t.content.endsWith('…')).toBe(true);
      expect(t.content).toBe(toWellFormed(t.content)); // 無孤立 surrogate
    }
    expect(out[0]!.content.length).toBe((CHAT_LIMITS.maxMessageChars - 1) * 2 + 1);
  });

  it('keeps a history turn of exactly maxMessageChars code points untouched', () => {
    const exact = '天'.repeat(CHAT_LIMITS.maxMessageChars);
    expect(trimHistory([{ role: 'user', content: exact }])[0]?.content).toBe(exact);
  });

  it('replaces lone surrogates in history with U+FFFD', () => {
    expect(trimHistory([{ role: 'user', content: 'a\uD83Db\uDE00c' }])[0]?.content).toBe('a�b�c');
  });
});

describe('code point helpers', () => {
  it.each([
    ['ascii', 'abc', 3],
    ['繁體中文', '天文地圖', 4],
    ['emoji', '😀🪐', 2],
    ['ZWJ sequence counts each code point', '👨‍👩‍👧', 5],
    ['CJK extension B', '𠀀𪚥', 2],
    ['lone surrogate counts as 1 (same as Python)', '\uD83D', 1],
    ['control chars', '\u0001\n\t', 3],
  ])('%s', (_label, text, n) => {
    expect(codePointLength(text)).toBe(n);
  });

  it('toWellFormed keeps valid pairs and replaces only lone surrogates', () => {
    expect(toWellFormed('😀')).toBe('😀');
    expect(toWellFormed('\uDE00\uD83D')).toBe('��'); // 順序顛倒＝兩個孤立 surrogate
    expect(new TextEncoder().encode(toWellFormed('x\uD800')).byteLength).toBe(4); // x + EF BF BD
  });
});

describe('prepareChatRequest', () => {
  const provider = createEphemerisProvider();
  const context = buildChatContext({ ...initialAppState(), selectedId: null, simTimeRangeJdTdb: null }, provider);
  const pair = (i: number, size: number, ch = '天'): ChatTurn[] => [
    { role: 'user', content: `${i}${ch.repeat(size)}` },
    { role: 'assistant', content: `${i}${ch.repeat(size)}` },
  ];

  it('builds a request with context, history and requestId and reports the exact UTF-8 size', () => {
    const r = prepareChatRequest({ message: '火星有多大？', context, history: pair(1, 3), requestId: 'chat-1' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request).toEqual({ message: '火星有多大？', context, history: pair(1, 3), requestId: 'chat-1' });
    expect(r.bytes).toBe(new TextEncoder().encode(JSON.stringify(r.request)).byteLength);
    expect(r.droppedTurns).toBe(0);
  });

  it.each([
    ['ascii', 'a'],
    ['繁體中文', '天'],
    ['emoji', '😀'],
    ['CJK extension B', '𠀀'],
    ['control char', '\u0001'],
    ['JSON escape (quote)', '"'],
    ['JSON escape (backslash)', '\\'],
  ])('accepts exactly %s × maxMessageChars and rejects one more without truncating', (_label, ch) => {
    const exact = prepareChatRequest({ message: ch.repeat(CHAT_LIMITS.maxMessageChars) });
    expect(exact.ok).toBe(true);
    if (exact.ok) expect(exact.request.message).toBe(ch.repeat(CHAT_LIMITS.maxMessageChars));
    expect(prepareChatRequest({ message: ch.repeat(CHAT_LIMITS.maxMessageChars + 1) })).toEqual({
      ok: false,
      issue: { code: 'message-too-long', length: CHAT_LIMITS.maxMessageChars + 1, max: CHAT_LIMITS.maxMessageChars },
    });
  });

  it('rejects an empty or whitespace-only message', () => {
    expect(prepareChatRequest({ message: '  \n' })).toEqual({ ok: false, issue: { code: 'empty-message' } });
  });

  it('replaces lone surrogates in the message instead of sending invalid UTF-8', () => {
    const r = prepareChatRequest({ message: '火星\uD83D' });
    expect(r.ok && r.request.message).toBe('火星�');
    expect(r.ok && r.replacedInvalidChars).toBe(true);
    expect(r.ok && JSON.stringify(r.request)).not.toMatch(/\\ud[89ab]/i);
  });

  it('drops the oldest history first to fit the 28 KiB soft budget, keeping message and context', () => {
    // 控制字元在 JSON 中跳脫為 \u0001（6 bytes）：4 則 × 2000 字 ≈ 48 KB，字數合法但超過位元組預算
    const history = [...pair(1, 1999, '\u0001'), ...pair(2, 1999, '\u0001')];
    const message = '最新的問題';
    const r = prepareChatRequest({ message, context, history });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.bytes).toBeLessThanOrEqual(CHAT_SOFT_REQUEST_BYTES);
    expect(r.request.message).toBe(message);
    expect(r.request.context).toEqual(context);
    expect(r.request.history?.[0]?.role).toBe('user');
    expect(r.request.history?.at(-1)).toEqual(history.at(-1)); // 保留最新
    expect(r.droppedTurns).toBeGreaterThan(0);
  });

  it('result always satisfies every contract limit (turns, code points, bytes)', () => {
    const history = Array.from({ length: 30 }, (_, i) => pair(i, 800, i % 2 ? '😀' : '天')).flat();
    const r = prepareChatRequest({ message: '😀'.repeat(2000), context, history });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const h = r.request.history ?? [];
    expect(h.length).toBeLessThanOrEqual(CHAT_LIMITS.maxHistoryTurns);
    expect(h.reduce((n, t) => n + codePointLength(t.content), 0)).toBeLessThanOrEqual(CHAT_LIMITS.maxHistoryChars);
    expect(h.every((t) => codePointLength(t.content) <= CHAT_LIMITS.maxMessageChars)).toBe(true);
    expect(chatRequestBytes(r.request)).toBeLessThanOrEqual(CHAT_SOFT_REQUEST_BYTES);
    expect(h[0]?.role).toBe('user');
  });

  it('returns request-too-large when even message + context exceed the budget', () => {
    const r = prepareChatRequest({ message: '\u0001'.repeat(2000), context }, 4096);
    expect(r).toMatchObject({ ok: false, issue: { code: 'request-too-large', max: 4096 } });
  });

  it('never allows a budget above the 32 KiB backend limit', () => {
    const r = prepareChatRequest({ message: 'hi', history: pair(1, 1999, '\u0001').concat(pair(2, 1999, '\u0001')) }, 10_000_000);
    expect(r.ok && r.bytes).toBeLessThanOrEqual(CHAT_LIMITS.maxRequestBytes);
  });

  it('forwards allowCloud when specified and accounts for it in bytes', () => {
    const r = prepareChatRequest({ message: '火星多大？', allowCloud: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request.allowCloud).toBe(false);
    expect(r.bytes).toBe(new TextEncoder().encode(JSON.stringify(r.request)).byteLength);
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
