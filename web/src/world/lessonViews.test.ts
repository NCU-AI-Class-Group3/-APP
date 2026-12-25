import { describe, expect, it, vi } from 'vitest';
import { EXPERIMENT_BINDINGS } from '../spacelab/education/registry';
import { EVENT_DURATION_S, planEvent } from '../spacelab/sim/eventSim';
import type { WorldApi } from './install';
import { LESSON_VIEWS } from './lessonViews';
import { useWorldEvent } from './worldEvent';

function fakeWorld() {
  const log: string[] = [];
  const w = {
    flyTo: (id: string) => void log.push(`fly ${id}`),
    sun: { setBand: (b: string) => void log.push(`band ${b}`), setCutaway: (c: { on: boolean }) => void log.push(`cut ${c.on}`) },
    event: { start: vi.fn(() => { log.push('start'); useWorldEvent.setState({ startJdTdb: 1 }); }), seek: (t: number) => void log.push(`seek ${t}`), follow: () => void log.push('follow'), gotoPole: () => void log.push('pole') },
  } as unknown as WorldApi;
  return { w, log };
}

describe('課程實驗 → 主世界畫面（J）', () => {
  it('15 個課程實驗都有對應的天體／視角，且說明看什麼', () => {
    for (const b of EXPERIMENT_BINDINGS) {
      const v = LESSON_VIEWS[b.experimentId];
      expect(v, b.experimentId).toBeDefined();
      expect(v!.look.length).toBeGreaterThan(5);
      const { w, log } = fakeWorld();
      useWorldEvent.setState({ startJdTdb: null });
      v!.run(w);
      expect(log.some((x) => /^(fly|pole|follow)/.test(x)), b.experimentId).toBe(true);
      for (const x of log.filter((y) => y.startsWith('seek'))) expect(Number(x.slice(5))).toBeLessThan(EVENT_DURATION_S);
    }
    useWorldEvent.setState({ startJdTdb: null });
  });
  it('已有進行中的事件就沿用，不重新啟動（同一個事件、參數與課程進度）', () => {
    useWorldEvent.setState({ startJdTdb: 2461000 });
    const { w, log } = fakeWorld();
    LESSON_VIEWS['EXP-M6-aurora']!.run(w);
    expect(log).toEqual(['seek 51', 'pole']);
    useWorldEvent.setState({ startJdTdb: null });
  });
  it('定位的時刻落在說明的階段：傳播中、抵達前、磁層響應、極光', () => {
    const plan = planEvent(useWorldEvent.getState().params, 215);
    const stage = (t: number) => plan.stageAt(t).id;
    expect(stage(15)).toBe('transit');
    expect(stage(26)).toBe('transit');
    expect(stage(38)).toBe('response');
    expect(stage(51)).toBe('aurora');
  });
});
