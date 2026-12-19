import { describe, expect, it } from 'vitest';
import { parseAction, type ActionEnv } from './actions';
import { formalRefusal, isFormalAnswerRequest, longestCommonRun } from './formalGuard';
import { parseIntent, type IntentContext } from './intents';

/** 正式評量防代答：案例與 server/tests/test_tutor_el1700.py 第 6 節相同（前後端同一套規則）。 */
const PROMPT = '太陽風數密度 8 cm⁻³、速度 600 km/s 時，磁層頂日下點距離約為多少個地球半徑？';

describe('正式評量作答中：助教不代答', () => {
  it.each([
    '這題的答案是多少？',
    '正式評量第 1 題怎麼算？',
    '幫我算這一題',
    '這題給我一點提示',
    '太陽風數密度 8 cm⁻³、速度 600 km/s 時，磁層頂日下點距離約為多少個地球半徑',
    '請問：速度 600 km/s 時，磁層頂日下點距離約為多少個地球半徑，可以告訴我嗎',
    '這題我算 9.2 R_E 對嗎？',
  ])('擋下：%s', (q) => expect(isFormalAnswerRequest(q, PROMPT)).toBe(true));
  it.each(['動壓是什麼意思？', '為什麼 Bz 南向時極光比較強？', '地球現在離太陽多遠？', '帶我去木星'])('不影響一般提問：%s', (q) => expect(isFormalAnswerRequest(q, PROMPT)).toBe(false));
  it('貼上題幹的一大段（去掉標點空白後 ≥ 12 字）就算，不論有沒有說「這題」', () => {
    expect(longestCommonRun('磁層頂日下點距離約為多少個地球半徑', PROMPT)).toBeGreaterThanOrEqual(12);
    expect(longestCommonRun('磁層頂是什麼', PROMPT)).toBeLessThan(12);
  });
  it('婉拒訊息帶題號、說明交卷後才有解析，且不含任何數值答案', () => {
    const t = formalRefusal({ questionId: 'FAKE-M5-01', prompt: PROMPT });
    expect(t).toContain('FAKE-M5-01');
    expect(t).toContain('交卷');
    expect(t).not.toMatch(/\d+(\.\d+)?\s*R_E/);
  });
});

describe('進入正式評量的指令', () => {
  const ctx: IntentContext = { bodies: [], hasEvent: false, hasComparison: false, bzNt: -12, focusId: 'earth', parentId: 'sun' };
  const env: ActionEnv = { hasBody: () => true, bodyName: (id) => id, previousFocusId: () => null };
  it('「正式評量」與「練習題」是兩種不同的動作', () => {
    expect(parseIntent('我要做 M5 的正式評量', ctx)?.action).toEqual({ type: 'formal', moduleId: 'M5' });
    expect(parseIntent('開始評量', ctx)?.action).toEqual({ type: 'formal' });
    expect(parseIntent('出一題練習題', ctx)?.action).toEqual({ type: 'quiz' });
  });
  it('要答案的說法不會被當成進入評量', () => {
    expect(parseIntent('正式評量的答案是什麼', ctx)?.action?.type).not.toBe('formal');
  });
  it('動作允許清單', () => {
    expect(parseAction({ type: 'formal', moduleId: 'M6' }, env)).toEqual({ type: 'formal', moduleId: 'M6' });
    expect(parseAction({ type: 'formal', moduleId: 'M99' }, env)).toEqual({ type: 'formal' });
  });
});
