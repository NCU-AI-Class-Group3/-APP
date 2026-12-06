import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnswerStatus } from '../contracts/api';
import { fetchAiStatus, postChat, postChatResult } from './api';

const MARS = { type: 'focus', bodyId: 'mars' };

function stubResponse(body: unknown, status = 200): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })),
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('postChat operation safety (contract v2.1)', () => {
  it.each<AnswerStatus>(['insufficient-evidence', 'out-of-scope', 'refused', 'error'])(
    'drops commands and suggestions when answerStatus is %s (defence in depth)',
    async (answerStatus) => {
      stubResponse({ reply: 'x', kind: 'action', commands: [MARS], suggestedCommands: [MARS], sources: [], engine: 't', answerStatus });
      const res = await postChat({ message: 'hi' });
      expect(res?.commands).toEqual([]);
      expect(res?.suggestedCommands).toEqual([]);
    },
  );

  it('drops commands when an error object is present', async () => {
    stubResponse({ reply: 'x', commands: [MARS], sources: [], engine: 't', error: { code: 'timeout', message: 'm', retryable: true } });
    expect((await postChat({ message: 'hi' }))?.commands).toEqual([]);
  });

  it('keeps validated commands for answered and v1 (no answerStatus) responses', async () => {
    stubResponse({ reply: 'x', kind: 'action', commands: [MARS, { type: 'exec' }], sources: [], engine: 't', answerStatus: 'answered' });
    expect((await postChat({ message: 'hi' }))?.commands).toEqual([MARS]);
    stubResponse({ reply: 'x', commands: [MARS], sources: [], engine: 'mock-rules' });
    expect((await postChat({ message: 'hi' }))?.commands).toEqual([MARS]);
  });
});

describe('postChatResult & fetchAiStatus (PHASE2_PLAN R4 / R5 / R7)', () => {
  it('returns ok:true with sanitized data and forwards allowCloud', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ reply: 'ok', kind: 'science', commands: [MARS], sources: [], engine: 'rules', answerStatus: 'answered' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const res = await postChatResult({ message: '火星多大？', allowCloud: false });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.commands).toEqual([MARS]);
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ message: '火星多大？', allowCloud: false });
  });

  it('returns aborted without calling fetch when signal is already aborted', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const ctrl = new AbortController();
    ctrl.abort();
    expect(await postChatResult({ message: 'hi' }, { signal: ctrl.signal })).toEqual({
      ok: false,
      kind: 'aborted',
      retryable: false,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('distinguishes caller abort from timeout and offline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
      ),
    );
    const ctrl = new AbortController();
    const p = postChatResult({ message: 'hi' }, { signal: ctrl.signal, timeoutMs: 5000 });
    ctrl.abort();
    expect(await p).toEqual({ ok: false, kind: 'aborted', retryable: false });

    vi.useFakeTimers();
    const pTimeout = postChatResult({ message: 'hi' }, { timeoutMs: 100 });
    await vi.advanceTimersByTimeAsync(101);
    expect(await pTimeout).toEqual({ ok: false, kind: 'timeout', code: 'timeout', retryable: true });

    vi.useRealTimers();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));
    expect(await postChatResult({ message: 'hi' })).toEqual({ ok: false, kind: 'offline', code: 'unavailable', retryable: true });
  });

  it.each([
    [413, 'payload-too-large', false],
    [422, 'invalid-request', false],
    [429, 'rate-limited', true],
    [503, 'internal', true],
  ] as const)('maps HTTP %i to ChatErrorCode %s', async (status, code, retryable) => {
    stubResponse({ detail: 'err' }, status);
    expect(await postChatResult({ message: 'hi' })).toEqual({ ok: false, kind: 'http', status, code, retryable });
  });

  it('returns kind=backend when response has error or answerStatus=error and strips commands', async () => {
    stubResponse({
      reply: '模型逾時',
      kind: 'error',
      answerStatus: 'error',
      commands: [MARS],
      suggestedCommands: [MARS],
      sources: [],
      engine: 'gemini',
      error: { code: 'timeout', message: 'model inference timed out', retryable: true },
    });
    const res = await postChatResult({ message: 'hi' });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res).toMatchObject({ ok: false, kind: 'backend', status: 200, code: 'timeout', retryable: true });
    expect(res.data?.commands).toEqual([]);
    expect(res.data?.suggestedCommands).toEqual([]);
  });

  it('fetchAiStatus returns status payload or null on error/malformed response', async () => {
    const payload = {
      cloudEnabled: false,
      providers: [{ provider: 'rules', model: 'rule-based-v1', configured: true, enabled: true, health: 'ok' }],
      knowledgeBase: 'mock-keyword@1',
      retriever: 'mock-keyword',
    };
    stubResponse(payload);
    expect(await fetchAiStatus()).toEqual(payload);
    stubResponse({ invalid: true });
    expect(await fetchAiStatus()).toBeNull();
    stubResponse({}, 503);
    expect(await fetchAiStatus()).toBeNull();
  });
});
