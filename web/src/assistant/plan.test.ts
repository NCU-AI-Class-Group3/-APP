import { describe, expect, it, vi } from 'vitest';
import type { Trip } from '../world/navigation';
import type { WorldSnapshot } from '../world/worldState';
import { offlineAnswer } from './offline';
import { parsePlan, PlanRun, type PlanDeps } from './plan';

const BODIES = [
  { id: 'europa', names: ['木衛二', 'Europa'] },
  { id: 'jupiter', names: ['木星', 'Jupiter'] },
  { id: 'titan', names: ['土衛六', 'Titan'] },
  { id: 'saturn', names: ['土星', 'Saturn'] },
  { id: 'earth', names: ['地球', 'Earth'] },
  { id: 'sun', names: ['太陽', 'Sun'] },
];
const PARENT: Record<string, string> = { europa: 'jupiter', titan: 'saturn', jupiter: 'sun', saturn: 'sun', earth: 'sun' };
const ctx = { bodies: BODIES, hasEvent: false, hasComparison: false, bzNt: -5, focusId: 'earth', parentId: 'sun', parentOf: (id: string) => PARENT[id] ?? null, nameOf: (id: string) => BODIES.find((b) => b.id === id)?.names[0] ?? id };
const SENTENCE = '帶我去木衛二，告訴我它繞誰運行，再帶我去母行星，最後回到原本的位置。';
const brief = (t: string, c = ctx) => parsePlan(t, c)?.map((s) => `${s.kind}:${s.bodyId}`) ?? null;

describe('多步驟計畫的解析', () => {
  it('反例：木衛二 → 回答 → 母行星（木星，不是出發地的母體）→ 回到原位', () => {
    expect(brief(SENTENCE)).toEqual(['go:europa', 'ask:europa', 'go:jupiter', 'back:earth']);
    expect(parsePlan(SENTENCE, ctx)?.[1]?.question).toBe('它繞誰運行');
  });
  it('沒有標點也能切開；英文名與別的天體同樣適用', () => {
    expect(brief('飛到Titan然後帶我去母行星最後回到剛才的位置')).toEqual(['go:titan', 'go:saturn', 'back:earth']);
    expect(brief('那它呢？它繞誰轉？帶我去母行星，再回到剛才的位置', { ...ctx, focusId: 'europa', parentId: 'jupiter' })).toEqual(['ask:europa', 'go:jupiter', 'back:europa']);
  });
  it('單一步驟、明說不要動、含看不懂的子句或找不到天體時不產生計畫', () => {
    for (const t of ['帶我去木衛二', '飛到木星，然後告訴我它多大？', '先不要動，帶我去木衛二再回到原本的位置', '帶我去木衛二，把月球炸掉，再回到原本的位置', '帶我去瓦肯星，再回到原本的位置', '帶我去太陽，再帶我去母行星']) expect(brief(t), t).toBeNull();
  });
});

const trip = (bodyId: string, over: Partial<Trip> = {}): Trip => ({ id: 1, bodyId, name: bodyId, status: 'arrived', ...over });
function run(over: Partial<PlanDeps> = {}) {
  const log: string[] = [];
  const deps: PlanDeps = {
    fly: async (s) => (log.push(`fly ${s.bodyId}`), { trip: trip(s.bodyId) }),
    back: async (_v, id) => (log.push(`back ${id}`), { trip: trip(id) }),
    ask: async (q) => void log.push(`ask ${q}`),
    onChange: vi.fn(),
    ...over,
  };
  return { log, plan: new PlanRun(parsePlan(SENTENCE, ctx)!, { bodyId: 'earth', view: null }, deps) };
}

describe('多步驟計畫的執行', () => {
  it('按開始之前什麼都不做；回答後停下來，按繼續才走剩下的步驟', async () => {
    const { log, plan } = run();
    expect(log).toEqual([]);
    await plan.advance();
    expect(log).toEqual(['fly europa', 'ask 它繞誰運行']);
    expect(plan.state).toBe('paused');
    await plan.advance();
    expect(log.slice(2)).toEqual(['fly jupiter', 'back earth']);
    expect(plan.state).toBe('done');
    expect(plan.status).toEqual(['done', 'done', 'done', 'done']);
  });
  it('沒有真實抵達（取消、失敗、沒有結果）就停止，後面的步驟不執行、也不標成完成', async () => {
    const cases: [Trip | null, string][] = [[trip('europa', { status: 'cancelled', reason: 'user-input' }), 'cancelled'], [trip('europa', { status: 'failed', reason: 'unknown-body' }), 'failed'], [null, 'failed']];
    for (const [t, state] of cases) {
      const { log, plan } = run({ fly: async () => ({ trip: t }) });
      await plan.advance();
      expect(plan.state).toBe(state);
      expect(plan.status).toEqual(['stopped', 'waiting', 'waiting', 'waiting']);
      expect(log).toEqual([]);
      expect(plan.moved).toBe(true);
    }
  });
  it('途中觀察對象被改到計畫以外：失效，不能再繼續', async () => {
    const { log, plan } = run();
    await plan.advance();
    plan.sceneChanged('europa');
    expect(plan.state).toBe('paused');
    plan.sceneChanged('saturn');
    expect(plan.state).toBe('invalid');
    await plan.advance();
    expect(log).toHaveLength(2);
  });
  it('執行到一半取消：正在飛的步驟不會在事後被標成完成', async () => {
    let land = (_: { trip: Trip }) => undefined as void;
    const { plan } = run({ fly: () => new Promise((r) => (land = r)) });
    const p = plan.advance();
    plan.cancel();
    land({ trip: trip('europa') });
    await p;
    expect(plan.state).toBe('cancelled');
    expect(plan.status[0]).toBe('stopped');
  });
});

const snap = (over: Partial<WorldSnapshot> = {}): WorldSnapshot => ({
  schema: 2, version: 1, page: 'world', mode: null, jdTdb: 2461394, utcIso: '2026-12-19T12:00:00', daysPerSecond: 0, paused: true, focusId: 'europa', focusName: '木衛二', parentId: 'jupiter', selectedId: null,
  previousFocusIds: [], scaleMode: 'real', frame: 'ICRF', centerId: 'sun', focusSunDistanceKm: 7.8e8, focusParentDistanceKm: 6.7e5, camera: null, event: null, comparison: null, positionsKm: { earth: [1.4717e8, 0, 0] }, layers: [], sunBand: null, sun: null, learningLevel: 'basic', moduleId: null, ...over,
});
const off = (q: string) => offlineAnswer(q, snap(), null, '連不上本機後端', (id) => ctx.nameOf(id));

describe('後端離線時的三個反例', () => {
  it('母天體由目錄回答', () => {
    expect(off('它繞誰運行')).toMatchObject({ status: 'answered', mode: 'offline' });
    expect(off('它繞誰運行').reply).toContain('木衛二繞木星運行');
  });
  it('預測題：不更動實驗、只給方向並說明不能重算', () => {
    const r = off('先不要改實驗，請預測如果 IMF Bz 由北向改成南向，磁層可能如何變化。');
    expect(r.reply).toContain('沒有更動實驗');
    expect(r.reply).toContain('Bz 轉為南向');
    expect(r.reply).toContain('不能重算模型');
    expect(off('如果 Bz 由南向改成北向，極光會怎樣？').reply).toContain('Bz 轉為北向');
  });
  it('切換尺度後的日地距離：沒有改變，且是地球的距離不是焦點的', () => {
    const r = off('我剛剛切換了真實尺度，現在的物理日地距離有改變嗎？');
    expect(r.reply).toContain('沒有改變');
    expect(r.reply).toContain('地球此刻');
    expect(r.reply).toContain('1.472e+8 km');
    expect(r.reply).not.toContain('木衛二此刻（');
  });
});
