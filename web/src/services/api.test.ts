import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnswerStatus } from '../contracts/api';
import { postChat } from './api';

const MARS = { type: 'focus', bodyId: 'mars' };

function stubResponse(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })),
  );
}

afterEach(() => {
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
