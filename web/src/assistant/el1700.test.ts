import { describe, expect, it } from 'vitest';
import type { WorldSnapshot } from '../world/worldState';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseAction, type ActionEnv } from './actions';
import { parseIntent, quizTopic, QUIZ_TOPICS, type IntentContext } from './intents';
import { offlineAnswer } from './offline';
import { masteryByConcept, wrongBook, type Attempt } from './progress';

/** E–L 17:00 輪回歸：多步驟指令、離線距離回答、格式錯誤不計入錯題本。 */
const BODIES = [
  { id: 'europa', names: ['木衛二', 'Europa'] },
  { id: 'jupiter', names: ['木星', 'Jupiter'] },
  { id: 'earth', names: ['地球', 'Earth'] },
  { id: 'sun', names: ['太陽', 'Sun'] },
];
const ctx: IntentContext = { bodies: BODIES, hasEvent: false, hasComparison: false, bzNt: -12, focusId: 'europa', parentId: 'jupiter' };

describe('多步驟指令：先回答、再飛往母行星、最後回到出發點', () => {
  it('「那它呢？它繞誰轉？帶我去母行星，再回到剛才的位置」', () => {
    const r = parseIntent('那它呢？它繞誰轉？帶我去母行星，再回到剛才的位置', ctx);
    expect(r).toEqual({ action: { type: 'focus', bodyId: 'jupiter' }, alsoAsk: true, askFirst: true, then: { type: 'focus', bodyId: 'europa' } });
  });
  it('只有操作時不會先問；沒有母體時交給 parseAction 拒絕，不亂飛', () => {
    expect(parseIntent('帶我去母行星', ctx)).toEqual({ action: { type: 'focus', bodyId: 'jupiter' }, alsoAsk: false });
    expect(parseIntent('帶我去母行星', { ...ctx, focusId: 'sun', parentId: null })?.action).toEqual({ type: 'focus', bodyId: '' });
  });
  it('提問在操作之後（飛過去再問）維持原行為：先飛再問', () => {
    expect(parseIntent('飛到木星，然後告訴我它多大？', ctx)).toEqual({ action: { type: 'focus', bodyId: 'jupiter' }, alsoAsk: true });
  });
  it('純提問不被當成指令', () => {
    expect(parseIntent('它現在離太陽多遠？', ctx)).toBeNull();
    expect(parseIntent('那跟太陽的距離呢', ctx)).toBeNull();
  });
});

const snap = (over: Partial<WorldSnapshot>): WorldSnapshot => ({
  schema: 2, version: 1, page: 'world', mode: null, jdTdb: 2461394, utcIso: '2026-12-19T12:00:00', daysPerSecond: 0, paused: true, focusId: 'earth', focusName: '地球', parentId: 'sun', selectedId: null,
  previousFocusIds: [], scaleMode: 'display', frame: 'ICRF', centerId: 'sun', focusSunDistanceKm: 1.4717e8, focusParentDistanceKm: null, camera: null, event: null, comparison: null, positionsKm: {}, layers: [], sunBand: null, sun: null, learningLevel: 'basic', moduleId: null, ...over,
});

describe('後端離線時的距離問題', () => {
  it('先回答目前觀察對象的星曆距離（AU、km、時刻），不是只丟一段不相干的教材', () => {
    const r = offlineAnswer('它現在離太陽多遠？', snap({}), null, '連不上本機後端');
    expect(r.mode).toBe('offline');
    expect(r.status).toBe('answered');
    expect(r.reply).toContain('地球此刻（2026-12-19 12:00:00 UTC，模擬時刻）距太陽 0.984 AU');
    expect(r.reply).toContain('1.472e+8 km');
  });
  it('觀察對象是太陽時請使用者指定；沒有距離資料時明說', () => {
    expect(offlineAnswer('它離太陽多遠', snap({ focusId: 'sun', focusName: '太陽', focusSunDistanceKm: null }), null, 'x').reply).toContain('請指定');
    const r = offlineAnswer('它離太陽多遠', snap({ focusSunDistanceKm: null }), null, 'x');
    expect(r.status).toBe('insufficient');
    expect(r.reply).toContain('無法回答');
  });
});

describe('錯題本與掌握度：格式問題不是答錯', () => {
  const base = { templateId: 'm5-pressure', moduleId: 'M5', conceptId: 'K-standoff', title: '太陽風動壓', hintsSeen: 0, revealed: false, atIso: '2026-12-19T04:00:00.000Z' };
  it('少寫單位、單位不符不進錯題本，也不拉低掌握度', () => {
    const attempts: Attempt[] = [
      { ...base, submissionId: 'a1', result: 'unit_missing', attempt: 1 },
      { ...base, submissionId: 'a2', result: 'unit_mismatch', attempt: 2 },
      { ...base, submissionId: 'a3', result: 'correct', attempt: 3 },
    ];
    expect(wrongBook(attempts)).toEqual([]);
    const m = masteryByConcept(attempts);
    expect(m).toHaveLength(1);
    expect(m[0]!.tries).toBe(1);
    expect(m[0]!.mastery).toBeGreaterThan(0);
  });
  it('真的答錯仍然記入，換一題第一次就答對才算訂正', () => {
    const attempts: Attempt[] = [
      { ...base, submissionId: 'b1', result: 'incorrect', attempt: 1 },
      { ...base, submissionId: 'b2', result: 'correct', attempt: 2, hintsSeen: 1 },
    ];
    expect(wrongBook(attempts)).toMatchObject([{ templateId: 'm5-pressure', wrongCount: 1, corrected: false }]);
    expect(wrongBook([...attempts, { ...base, submissionId: 'b3', result: 'correct', attempt: 1 }])[0]!.corrected).toBe(true);
  });
});

describe('出題可指定主題（旅程 3：M5 動壓題、M6 磁場方向題）', () => {
  const env: ActionEnv = { hasBody: () => true, bodyName: (id) => id, previousFocusId: () => null };
  const act = (t: string): unknown => parseIntent(t, ctx)?.action ?? null;
  it('「動壓」→ 動壓題模板；「磁場方向／Bz」→ Bz 題模板；只說模組 → 只帶模組', () => {
    expect(act('出一題 M5 動壓的題目')).toEqual({ type: 'quiz', templateId: 'm5-pressure' });
    expect(act('請出 M6 磁場方向題')).toEqual({ type: 'quiz', templateId: 'm6-bz' });
    expect(act('出一題磁層頂日下點的題')).toEqual({ type: 'quiz', templateId: 'm5-standoff' });
    expect(act('出一題 M5 的題目')).toEqual({ type: 'quiz', moduleId: 'M5' });
    expect(act('考考我')).toEqual({ type: 'quiz' });
  });
  it('不是出題的句子不會被當成出題（原本「出現…問題」會誤判）', () => {
    expect(act('南向 Bz 會出現什麼問題？')).not.toEqual(expect.objectContaining({ type: 'quiz' }));
    expect(quizTopic('隨便一題')).toEqual({});
    expect(quizTopic('M12 的題目')).toEqual({});
  });
  it('每個主題對應的模板 ID 都存在於後端題庫模板', () => {
    const src = readFileSync(resolve(__dirname, '../../../server/app/tutor/quiz.py'), 'utf8');
    const ids = new Set([...src.matchAll(/_tpl\("(m[1-8]-[a-z-]+)"/g)].map((m) => m[1]));
    expect(ids.size).toBeGreaterThanOrEqual(12);
    for (const [, id] of QUIZ_TOPICS) expect(ids.has(id), id).toBe(true);
    // 動作解析：不合格式的模板 ID 被丟掉，不會原樣送到後端
    expect(parseAction({ type: 'quiz', templateId: '../etc' }, env)).toEqual({ type: 'quiz' });
    expect(parseAction({ type: 'quiz', templateId: 'm5-pressure', moduleId: 'M5' }, env)).toEqual({ type: 'quiz', moduleId: 'M5', templateId: 'm5-pressure' });
  });
});

describe('production 實走發現的助教缺陷（EL-26、EL-27）', () => {
  it('EL-26「改去／改往／換去／轉往」是導航，和「帶我去」同一個結果', () => {
    const want = parseIntent('帶我去木衛二', { ...ctx, focusId: 'io' })?.action;
    expect(want).toMatchObject({ type: 'focus' });
    for (const q of ['改去木衛二', '改往木衛二', '換去木衛二', '轉往木衛二']) expect(parseIntent(q, { ...ctx, focusId: 'io' })?.action, q).toEqual(want);
  });
  it('EL-26 相鄰情況：「改到 800 km/s」仍是事件參數，不是導航', () => {
    expect(parseIntent('把 CME 初速改到 800 km/s', { ...ctx, hasEvent: true })?.action).toMatchObject({ type: 'eventParam' });
  });
  it('EL-27 使用者說「先不要改實驗」：整句當成提問，不產生任何操作', () => {
    expect(parseIntent('如果只把 IMF Bz 從南向改成北向，其他都不變，你預測磁層和極光會怎麼變？先不要改實驗', { ...ctx, hasEvent: true })).toBeNull();
    expect(parseIntent('別改參數，告訴我 Bz 改成北向會怎樣', { ...ctx, hasEvent: true })).toBeNull();
  });
  it('EL-27 相鄰情況：沒有說不要改時，同一句仍是對照實驗', () => {
    expect(parseIntent('只把 IMF Bz 改成北向 10 nT，其他不變，做對照', { ...ctx, hasEvent: true })?.action).toMatchObject({ type: 'compare', key: 'bzNt', value: 10 });
  });
});
