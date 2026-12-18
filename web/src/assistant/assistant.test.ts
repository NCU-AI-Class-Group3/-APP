import { beforeEach, describe, expect, it } from 'vitest';
import { EVENT_LAUNCH_S, EVENT_TRANSIT_S, planEvent, DEFAULT_EVENT } from '../spacelab/sim/eventSim';
import { useWorldEvent, DEFAULT_WORLD_EVENT } from '../world/worldEvent';
import { EVENT_STAGE_T, describeAction, execute, needsConfirm, parseAction, previewAction, type ActionEnv } from './actions';
import { parseIntent, type IntentContext } from './intents';
import { masteryByConcept, nextRecommendation, recordAttempt, loadAttempts, wrongBook, PROGRESS_KEY, type Attempt } from './progress';
import { resolveSource } from './sources';

const BODIES = [
  { id: 'moon', names: ['月球', 'Moon'] },
  { id: 'europa', names: ['木衛二', 'Europa', '歐羅巴'] },
  { id: 'jupiter', names: ['木星', 'Jupiter'] },
  { id: 'earth', names: ['地球', 'Earth'] },
];
const env: ActionEnv = { hasBody: (id) => BODIES.some((b) => b.id === id), bodyName: (id) => BODIES.find((b) => b.id === id)?.names[0] ?? id, previousFocusId: () => 'earth' };
const ctx: IntentContext = { bodies: BODIES, hasEvent: true, hasComparison: false, bzNt: -12 };

describe('意圖解析（自然語言 → 允許清單動作）', () => {
  it('核心句：只改 Bz 為北向、其他不變 → 對照（而且還要回答問題）', () => {
    const r = parseIntent('只把行星際磁場 Bz 改成北向，其他條件一樣，跟剛才有什麼差別？', ctx);
    expect(r).toEqual({ action: { type: 'compare', key: 'bzNt', value: 8 }, alsoAsk: true });
  });
  it('換句話說也辨認得出來', () => {
    expect(parseIntent('把 IMF 的南北向分量設為 +5 nT 做對照', ctx)?.action).toEqual({ type: 'compare', key: 'bzNt', value: 5 });
    expect(parseIntent('Bz 改成南向 20', ctx)?.action).toEqual({ type: 'eventParam', key: 'bzNt', value: -20 });
    expect(parseIntent('把 CME 初速調到 2000', ctx)?.action).toEqual({ type: 'eventParam', key: 'v0KmS', value: 2000 });
    expect(parseIntent('密度改成 −3', ctx)?.action).toEqual({ type: 'eventParam', key: 'densityCm3', value: -3 });
  });
  it('飛往天體取最長的名稱相符者', () => {
    expect(parseIntent('飛到木衛二', ctx)?.action).toEqual({ type: 'focus', bodyId: 'europa' });
    expect(parseIntent('帶我去木星看看', ctx)?.action).toEqual({ type: 'focus', bodyId: 'jupiter' });
    expect(parseIntent('fly to Moon', ctx)?.action).toEqual({ type: 'focus', bodyId: 'moon' });
    expect(parseIntent('飛到月球，然後告訴我它多大？', ctx)).toEqual({ action: { type: 'focus', bodyId: 'moon' }, alsoAsk: true });
    // 帶修飾語的不是明確目的地：不亂飛
    expect(parseIntent('飛到木星的第九十九顆衛星', ctx)).toBeNull();
  });
  it('時間、頁面、練習與返回', () => {
    expect(parseIntent('快轉到抵達地球之前', ctx)?.action).toEqual({ type: 'eventSeek', stage: 'before-arrival' });
    expect(parseIntent('快轉到抵達之後的磁層響應', ctx)?.action).toEqual({ type: 'eventSeek', stage: 'response' });
    expect(parseIntent('暫停一下', ctx)?.action).toEqual({ type: 'setPaused', paused: true });
    expect(parseIntent('打開太空天氣實驗頁', ctx)?.action).toEqual({ type: 'openPage', page: 'space-weather' });
    expect(parseIntent('出一題考考我', ctx)).toEqual({ action: { type: 'quiz' }, alsoAsk: false });
    expect(parseIntent('回到剛才的地方', ctx)?.action).toEqual({ type: 'returnView' });
    expect(parseIntent('還原成原本的情境', ctx)?.action).toEqual({ type: 'restore' });
    expect(parseIntent('啟動一個朝向地球的教學 CME', ctx)?.action).toEqual({ type: 'eventStart' });
    expect(parseIntent('跟著 CME 前進', ctx)?.action).toEqual({ type: 'eventFollow', on: true });
    expect(parseIntent('停止跟隨', ctx)?.action).toEqual({ type: 'eventFollow', on: false });
    expect(parseIntent('回到同一個活動區', ctx)?.action).toEqual({ type: 'eventView', target: 'source' });
    expect(parseIntent('沿著磁力線飛到極區', ctx)?.action).toEqual({ type: 'eventView', target: 'pole' });
    expect(parseIntent('極區為什麼有極光', ctx)?.action ?? null).toBeNull();
  });
  it('一般提問不會被當成指令', () => {
    for (const q of ['CME 事件是什麼？', '月球離地球多遠？', '為什麼 Bz 南向時極光比較強？', '地球磁層現在受到這次事件影響了嗎？', '它繞著誰轉？', '現在的 Kp 指數是多少？', '什麼是自由飛行？']) expect(parseIntent(q, ctx)).toBeNull();
  });
  it('過長或空白輸入不處理', () => {
    expect(parseIntent('   ', ctx)).toBeNull();
    expect(parseIntent('飛到月球'.repeat(60), ctx)).toBeNull();
  });
});

describe('動作允許清單與驗證', () => {
  beforeEach(() => useWorldEvent.setState({ params: DEFAULT_WORLD_EVENT, id: 'evt-default', comparison: null, tS: 26, active: false, startJdTdb: 2461394.5, rev: 0, live: null, timePolicy: 'replay' }));

  it('不在清單內、天體不存在、數值越界都被拒絕', () => {
    expect(typeof parseAction({ type: 'deleteEverything' }, env)).toBe('string');
    expect(typeof parseAction({ type: 'focus', bodyId: 'nibiru' }, env)).toBe('string');
    expect(typeof parseAction({ type: 'focus', bodyId: '../../etc' }, env)).toBe('string');
    expect(typeof parseAction({ type: 'compare', key: 'bzNt', value: 99 }, env)).toBe('string');
    expect(typeof parseAction({ type: 'compare', key: 'bzNt', value: Number.NaN }, env)).toBe('string');
    expect(typeof parseAction({ type: 'eventParam', key: '__proto__', value: 1 }, env)).toBe('string');
    expect(typeof parseAction({ type: 'setTimeRate', daysPerSecond: 1e9 }, env)).toBe('string');
    expect(typeof parseAction({ type: 'openPage', page: 'admin' }, env)).toBe('string');
    expect(typeof parseAction('focus moon', env)).toBe('string');
    expect(parseAction({ type: 'compare', key: 'bzNt', value: 8, extra: 'ignored' }, env)).toEqual({ type: 'compare', key: 'bzNt', value: 8 });
  });

  it('只有改變實驗情境的動作需要確認，且預覽不改變狀態', () => {
    const a = parseAction({ type: 'compare', key: 'bzNt', value: 8 }, env);
    if (typeof a === 'string') throw new Error(a);
    expect(needsConfirm(a)).toBe(true);
    expect(needsConfirm({ type: 'focus', bodyId: 'moon' })).toBe(false);
    const lines = previewAction(a);
    expect(lines[0]).toContain('-12 nT');
    expect(lines[1]).toContain('+8 nT');
    expect(useWorldEvent.getState().comparison).toBeNull();
    expect(describeAction(a, env)).toContain('只把IMF Bz改成 +8 nT');
  });

  it('對照：保留 A、套用 B、時間位置不變；復原回到同一個事件', () => {
    const r = execute({ type: 'compare', key: 'bzNt', value: 8 }, env);
    const s = useWorldEvent.getState();
    expect(r.ok).toBe(true);
    expect(s.comparison?.a.eventId).toBe('evt-default');
    expect(s.comparison?.a.params.bzNt).toBe(-12);
    expect(s.params.bzNt).toBe(8);
    expect(s.tS).toBe(26);
    expect(s.timePolicy).toBe('keep');
    expect(r.message).toContain('t＝26.0');
    r.undo?.run();
    expect(useWorldEvent.getState().id).toBe('evt-default');
    expect(useWorldEvent.getState().params.bzNt).toBe(-12);
    expect(useWorldEvent.getState().comparison).toBeNull();
  });

  it('沒有差異的對照與沒有對照時的還原，如實回報未執行', () => {
    expect(execute({ type: 'compare', key: 'bzNt', value: -12 }, env).ok).toBe(false);
    expect(execute({ type: 'restore' }, env).ok).toBe(false);
    expect(useWorldEvent.getState().id).toBe('evt-default');
  });

  it('事件階段時間與模擬的階段定義一致', () => {
    const stages = planEvent(DEFAULT_EVENT).stages;
    const at = (t: number): string => stages.find((s) => t >= s.startS && t < s.endS)?.id ?? '';
    expect(EVENT_LAUNCH_S + EVENT_TRANSIT_S).toBe(28);
    expect(at(EVENT_STAGE_T.flare)).toBe('flare');
    expect(at(EVENT_STAGE_T.transit)).toBe('transit');
    expect(at(EVENT_STAGE_T['before-arrival'])).toBe('transit');
    expect(at(EVENT_STAGE_T.arrival)).toBe('arrival');
    expect(at(EVENT_STAGE_T.response)).toBe('response');
    expect(at(EVENT_STAGE_T.aurora)).toBe('aurora');
  });
});

describe('練習紀錄、錯題本與掌握度', () => {
  const mem = (): Storage => {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 };
  };
  const att = (o: Partial<Attempt>): Attempt => ({ submissionId: `s${Math.random()}`, templateId: 'm5-pressure', moduleId: 'M5', conceptId: 'pressure', title: '動壓', result: 'incorrect', attempt: 1, hintsSeen: 0, revealed: false, atIso: '2026-12-19T00:00:00Z', ...o });

  it('重複送出不重複記；壞掉的儲存內容視為沒有紀錄', () => {
    const st = mem();
    const a = att({ submissionId: 'same' });
    recordAttempt(a, st);
    expect(recordAttempt(a, st)).toHaveLength(1);
    st.setItem(PROGRESS_KEY, '{not json');
    expect(loadAttempts(st)).toEqual([]);
  });

  it('第一次就對＝1、提示後才對＝0.6、看了解析＝0', () => {
    const list = [
      att({ templateId: 'a', conceptId: 'c1', result: 'correct' }),
      att({ templateId: 'b', conceptId: 'c2', result: 'incorrect' }),
      att({ templateId: 'b', conceptId: 'c2', result: 'correct', attempt: 2, hintsSeen: 1 }),
      att({ templateId: 'c', conceptId: 'c3', result: 'incorrect' }),
      att({ templateId: 'c', conceptId: 'c3', result: 'incorrect', attempt: 2, hintsSeen: 1, revealed: true }),
    ];
    const m = Object.fromEntries(masteryByConcept(list).map((x) => [x.conceptId, x.mastery]));
    expect(m.c1).toBe(1);
    expect(m.c2).toBeCloseTo(0.6);
    expect(m.c3).toBe(0);
  });

  it('錯題本：答錯進榜，之後第一次就答對才算訂正；建議先練未訂正的', () => {
    const list = [att({ atIso: '2026-12-19T00:00:01Z' }), att({ attempt: 2, hintsSeen: 1, atIso: '2026-12-19T00:00:02Z' })];
    expect(wrongBook(list)[0]).toMatchObject({ templateId: 'm5-pressure', wrongCount: 2, corrected: false });
    expect(nextRecommendation(list)?.templateId).toBe('m5-pressure');
    const fixed = [...list, att({ result: 'correct', atIso: '2026-12-19T00:01:00Z' })];
    expect(wrongBook(fixed)[0]?.corrected).toBe(true);
  });

  it('紀錄不含答案、解析或題目內容', () => {
    const st = mem();
    recordAttempt(att({}), st);
    expect(st.getItem(PROGRESS_KEY)).not.toMatch(/explanation|correctText|prompt|token/);
  });
});

describe('來源解析', () => {
  it('科學來源有標題與網址；未知代碼原樣顯示，不捏造網址', () => {
    expect(resolveSource('shue1998', null).url).toMatch(/^https?:\/\//);
    expect(resolveSource('edu:M6', null).title).toContain('M6');
    expect(resolveSource('whatever', null)).toEqual({ id: 'whatever', title: 'whatever' });
  });
});
