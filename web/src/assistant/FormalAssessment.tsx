import { useEffect, useMemo, useState } from 'react';
import { RESULT_LABEL, fetchAssessmentStatus, loadGradeBook, postGrade, recordGrade, saveGradeBook, summarize, type AssessmentStatus, type GradeBook, type GradeResponse } from '../spacelab/education/assessment';
import { loadAssessmentStems, type AssessmentStem } from '../spacelab/education/content';
import type { FormalOpen } from './formalGuard';

/**
 * 助教面板裡的正式評量（E–L 17:00 輪）。
 *
 * 與課程頁是同一套契約：題幹來自公開的 assessmentStems.json；批改走 `/api/assessment/grade`，由教師私有題庫
 * （後端 `ASTRO_ASSESSMENT_KEYS_DIR`）判分；成績簿與課程頁共用（localStorage `spacelab.grades.v1`）。
 * 這裡不持有任何答案或規準：解析只隨單題批改結果由後端回傳並顯示，不會交給助教對話。
 * 題庫未配置時只說明原因並引導去練習題，不產生任何成績。
 * 作答中（尚未交卷）的題目會經 `onOpenChange` 告知面板，助教據此拒絕代答。
 */
const MODULES = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8'] as const;
const TYPE_LABEL: Record<string, string> = { basic: '基礎', reasoning: '推理', calculation: '計算', practical: '實作', open: '開放' };

export interface FormalProps {
  readonly moduleHint: string | null;
  readonly onOpenChange: (f: FormalOpen | null) => void;
  readonly onPractice: (moduleId: string) => void;
  readonly onOpenLab: (moduleId: string) => void;
}

export default function FormalAssessment({ moduleHint, onOpenChange, onPractice, onOpenLab }: FormalProps) {
  const [status, setStatus] = useState<AssessmentStatus | null>(null);
  const [stems, setStems] = useState<readonly AssessmentStem[] | null>(null);
  const [moduleId, setModuleId] = useState<string>(moduleHint && /^M[1-8]$/.test(moduleHint) ? moduleHint : 'M5');
  const [index, setIndex] = useState<number | null>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [last, setLast] = useState<GradeResponse | null>(null);
  const [book, setBook] = useState<GradeBook>(() => loadGradeBook());

  const refresh = (): void => {
    setStatus(null);
    void fetchAssessmentStatus().then(setStatus);
  };
  useEffect(() => {
    const ac = new AbortController();
    void fetchAssessmentStatus(ac.signal).then((s) => !ac.signal.aborted && setStatus(s));
    loadAssessmentStems().then((s) => !ac.signal.aborted && setStems(s), () => !ac.signal.aborted && setStems([]));
    return () => ac.abort();
  }, []);

  const mine = useMemo(() => (stems ?? []).filter((s) => s.module_id === moduleId), [stems, moduleId]);
  const sum = useMemo(() => summarize(book, mine.map((s) => s.id)), [book, mine]);
  const stem = index !== null ? mine[index] ?? null : null;
  const open = stem !== null && last === null;

  // 作答中的題目（尚未交卷）告知面板；交卷或離開後清掉
  useEffect(() => {
    onOpenChange(open && stem ? { questionId: stem.id, prompt: stem.prompt } : null);
  }, [open, stem, onOpenChange]);
  useEffect(() => () => onOpenChange(null), [onOpenChange]);

  const start = (i: number): void => {
    setIndex(i);
    setAnswer('');
    setLast(null);
    setFailed(false);
  };
  const submit = async (): Promise<void> => {
    if (!stem || busy || answer.trim() === '') return;
    setBusy(true);
    setFailed(false);
    const g = await postGrade(stem.id, answer, false);
    setBusy(false);
    if (!g) {
      setFailed(true);
      return;
    }
    setLast(g);
    setBook((b) => {
      const next = recordGrade(b, g, Date.now());
      saveGradeBook(next);
      return next;
    });
  };

  return (
    <section className="as-quiz" data-testid="formal" data-available={status ? status.available : 'loading'} data-open={open ? stem?.id ?? '' : ''} aria-label="正式評量">
      <h3>正式評量（教師題庫批改）</h3>
      {status === null && <p className="as-dim" role="status">查詢題庫狀態…</p>}
      {status !== null && !status.available && (
        <div data-testid="formal-unavailable">
          <p className="as-reply">
            這台裝置目前<strong>沒有配置正式評量題庫</strong>，所以無法進行正式評量，也不會產生任何正式成績。
            原因：{status.reason ?? '後端沒有回報原因'}。
          </p>
          <p className="as-dim">正式評量的答案與評分規準是教師的私有資料，只放在後端（環境變數 ASTRO_ASSESSMENT_KEYS_DIR 指定的目錄），不隨程式散布，也不會出現在瀏覽器或助教對話裡。由教師或管理者配置後，這裡與「課程」頁會同時啟用。</p>
          <div className="as-row">
            <button type="button" className="as-primary" onClick={() => onPractice(moduleId)} data-testid="formal-practice">先做 {moduleId} 的練習題（不計正式成績）</button>
            <button type="button" onClick={() => onOpenLab(moduleId)} data-testid="formal-lab">回到 {moduleId} 的實驗</button>
            <button type="button" onClick={refresh} data-testid="formal-retry">重新檢查</button>
          </div>
        </div>
      )}
      {status !== null && status.available && (
        <div data-testid="formal-available">
          <div className="as-row">
            <label className="as-sr" htmlFor="as-formal-mod">評量模組</label>
            <select id="as-formal-mod" value={moduleId} onChange={(e) => { setModuleId(e.target.value); setIndex(null); setLast(null); setAnswer(''); }} data-testid="formal-module">
              {MODULES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <span className="as-dim" data-testid="formal-summary">本模組 {mine.length} 題・已作答 {sum.attempted}・正確 {sum.correct}{sum.wrongIds.length > 0 ? `・待訂正 ${sum.wrongIds.length}` : ''}</span>
          </div>
          <p className="as-dim">這是正式評量：由教師題庫批改，成績與「課程」頁共用、只存在這台裝置。作答中助教不會代答或提示這一題；交卷後才顯示批改結果與解析。</p>
          {stem === null && mine.length > 0 && (
            <div className="as-row">
              <button type="button" className="as-primary" onClick={() => start(0)} data-testid="formal-start">開始 {moduleId} 正式評量</button>
              {sum.wrongIds.length > 0 && <button type="button" onClick={() => start(Math.max(0, mine.findIndex((s) => s.id === sum.wrongIds[0])))} data-testid="formal-redo">從待訂正的題目開始</button>}
            </div>
          )}
          {stems !== null && mine.length === 0 && <p className="as-dim">這個模組沒有題目。</p>}
          {stem && index !== null && (
            <div data-testid="formal-question" data-question={stem.id} data-result={last?.result ?? ''}>
              <div className="as-meta">
                <span className="as-tag">{stem.id}</span>
                <span className="as-tag">{TYPE_LABEL[stem.type] ?? stem.type}・{stem.difficulty}</span>
                <span className="as-tag">第 {index + 1}／{mine.length} 題</span>
                {book[stem.id] && <span className="as-tag">已作答 {book[stem.id]!.attempts} 次・上次：{RESULT_LABEL[book[stem.id]!.result]}</span>}
              </div>
              <p className="as-reply" data-testid="formal-prompt">{stem.prompt}</p>
              <label className="as-sr" htmlFor="as-formal-answer">作答</label>
              <textarea id="as-formal-answer" rows={2} maxLength={500} value={answer} disabled={busy || last !== null} onChange={(e) => setAnswer(e.target.value)} placeholder={stem.type === 'calculation' ? '數值 單位（例如 47.0 deg、4.3e-12 J）' : '在此作答'} data-testid="formal-answer" />
              <div className="as-row">
                {last === null && <button type="button" className="as-primary" disabled={busy || answer.trim() === ''} onClick={() => void submit()} data-testid="formal-submit">{busy ? '批改中…' : '交卷'}</button>}
                {last !== null && <button type="button" onClick={() => start(index)} data-testid="formal-again">再作答一次</button>}
                {last !== null && index + 1 < mine.length && <button type="button" className="as-primary" onClick={() => start(index + 1)} data-testid="formal-next">下一題</button>}
                <button type="button" onClick={() => onOpenLab(moduleId)} data-testid="formal-open-lab">回到 {moduleId} 的實驗</button>
                <button type="button" onClick={() => { setIndex(null); setLast(null); }} data-testid="formal-leave">離開評量</button>
              </div>
              {failed && <p className="as-stale" role="alert" data-testid="formal-failed">批改服務沒有回應，這次沒有記錄成績；你的答案還在，可以稍後再交卷。</p>}
              {last && (
                <div role="status" data-testid="formal-result" data-result={last.result}>
                  <p className="as-reply"><strong>{RESULT_LABEL[last.result]}</strong>（{last.score}／{last.maxScore} 分）　{last.feedback}{last.expectedUnit && last.result !== 'correct' ? `　題目要求的單位：${last.expectedUnit === '1' ? '無因次' : last.expectedUnit}` : ''}</p>
                  {last.explanation && <p className="as-reply"><strong>解析</strong>：{last.explanation}</p>}
                  {last.result === 'needs_review' && <p className="as-dim">這一題需要人工或自我評量，系統沒有自動判定對錯。</p>}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
