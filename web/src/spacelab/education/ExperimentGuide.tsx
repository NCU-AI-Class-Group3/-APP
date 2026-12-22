import { useEffect, useState } from 'react';
import { useLabStore } from '../labStore';
import type { PageId } from '../pageIds';
import { useRouteStore } from '../routeStore';
import { loadEduContent, type EduExperiment } from './content';
import { useExperimentGuide } from './guideStore';
import { bindingFor } from './registry';
import { LESSON_VIEWS, openLessonView } from '../../world/lessonViews';

/**
 * 實驗頁上方的課程引導列：顯示「課程帶進來的」實驗步驟（先預測、逐步操作、對照預期、回到課程）。
 * 不建立新的實驗：操作的就是這一頁原本的實驗（日地事件頁就是主世界保留的那一個事件）。
 */
export function ExperimentGuide({ page }: { page: PageId }) {
  const id = useExperimentGuide((s) => s.experimentId);
  const step = useExperimentGuide((s) => s.step);
  const prediction = useExperimentGuide((s) => s.prediction);
  const [exp, setExp] = useState<EduExperiment | null>(null);
  const [showExpected, setShowExpected] = useState(false);
  const [viewError, setViewError] = useState(false);
  const done = useLabStore((s) => (id ? s.progress.experiments.includes(id) : false));
  const b = id ? bindingFor(id) : undefined;
  useEffect(() => {
    let on = true;
    setExp(null);
    setShowExpected(false);
    if (id) loadEduContent().then((c) => on && setExp(c.experiments.find((e) => e.id === id) ?? null), () => undefined);
    return () => {
      on = false;
    };
  }, [id]);
  if (!id || !b || b.page !== page || !exp) return null;
  const g = useExperimentGuide.getState();
  const n = exp.steps.length;
  const cur = Math.min(step, n);
  const finished = cur >= n;
  const view = LESSON_VIEWS[id];
  const backToCourse = (markDone: boolean): void => {
    if (markDone) useLabStore.getState().markExperiment(id, true);
    g.stop();
    useRouteStore.getState().open('courses');
  };
  return (
    <section className="sl-guide" aria-label="課程實驗引導" data-testid="exp-guide" data-experiment={id} data-step={cur} data-steps={n} data-done={done}>
      <header>
        <b>課程實驗：{exp.title}</b>
        <span className="sl-badge">{exp.module_id}・{finished ? '步驟完成' : `第 ${cur + 1}／${n} 步`}</span>
        <button type="button" onClick={() => document.getElementById(b.anchor)?.scrollIntoView({ block: 'start' })} data-testid="exp-guide-anchor">跳到實驗區塊</button>
        <button type="button" onClick={() => backToCourse(false)} data-testid="exp-guide-leave">先回課程（保留進度）</button>
      </header>
      <p><b>任務</b>：{exp.student_task}</p>
      <label className="sl-guide-predict">
        <span>先預測：{exp.guiding_questions[0] ?? '你認為會看到什麼？'}</span>
        <input type="text" maxLength={400} value={prediction} onChange={(e) => g.setPrediction(e.target.value)} placeholder="寫下你的預測（只存在這個分頁，不上傳）" data-testid="exp-guide-prediction" />
      </label>
      <ol className="sl-list">
        {exp.steps.map((s, i) => (
          <li key={s} data-state={i < cur ? 'done' : i === cur ? 'current' : 'todo'} aria-current={i === cur ? 'step' : undefined}>{i < cur ? '✓ ' : ''}{s}</li>
        ))}
      </ol>
      <div className="sl-btnrow">
        <button type="button" disabled={cur === 0} onClick={() => g.setStep(cur - 1)} data-testid="exp-guide-prev">上一步</button>
        {!finished && <button type="button" className="sl-primary" onClick={() => g.setStep(cur + 1)} data-testid="exp-guide-next">{cur + 1 === n ? '完成最後一步' : '這一步做完了，下一步'}</button>}
        <button type="button" aria-expanded={showExpected} onClick={() => setShowExpected((v) => !v)} data-testid="exp-guide-expected-toggle">{showExpected ? '收起預期結果' : '對照預期結果'}</button>
        {finished && <button type="button" className="sl-primary" onClick={() => backToCourse(true)} data-testid="exp-guide-finish">標記完成並回到課程</button>}
      </div>
      {view && (
        <p className="sl-guide-world">
          <button type="button" onClick={() => void openLessonView(id).then((ok) => setViewError(!ok))} data-testid="exp-guide-world">在主世界看：{view.label}</button>{' '}
          <span className="sl-dim">{viewError ? '主世界還在載入，請稍後再按一次。' : `看什麼：${view.look}。步驟與預測會保留，看完可一鍵回來。`}</span>
        </p>
      )}
      {showExpected && (
        <p className="sl-notice" data-testid="exp-guide-expected">
          <b>預期</b>：{exp.expected_result}{prediction.trim() ? `　你的預測：「${prediction.trim()}」——與畫面上看到的一樣嗎？` : '　（你還沒寫預測；先寫下來再對照，比較能發現自己的想法哪裡不同。）'}
        </p>
      )}
      {b.gaps.length > 0 && <p className="sl-dim">這個實驗尚未完成的部分：{b.gaps.join('；')}</p>}
      {exp.limitations.length > 0 && <p className="sl-dim">限制：{exp.limitations.join('；')}</p>}
    </section>
  );
}
