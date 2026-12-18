/**
 * 課程頁的評量區塊（Batch K2）。
 * - 後端批改可用：計算題自動批改（數值容許誤差＋單位檢查）、基礎／推理題可選選項模式、作答後才顯示解析與迷思提示、
 *   進度統計與錯題複習。
 * - 後端不可用（預設）：只有題幹與本機作答，維持自我檢核；不顯示任何答案。
 */
import { useEffect, useMemo, useState } from 'react';
import { useLabStore } from '../labStore';
import { Card, Notice } from '../ui';
import { LEARNING_LEVEL_LABEL, type AssessmentStem, type LearningLevel } from './content';
import {
  RESULT_LABEL,
  fetchAssessmentStatus,
  fetchOptions,
  loadGradeBook,
  postGrade,
  recordGrade,
  saveGradeBook,
  summarize,
  type GradeBook,
  type GradeResponse,
} from './assessment';

const TYPE_LABEL: Record<string, string> = { basic: '基礎', reasoning: '推理', calculation: '計算', practical: '實作', open: '開放' };

interface ItemProps {
  readonly stem: AssessmentStem;
  readonly grading: boolean;
  readonly saved: string;
  readonly record: GradeBook[string] | undefined;
  readonly onSave: (text: string) => void;
  readonly onGraded: (g: GradeResponse) => void;
}

function QuizItem({ stem, grading, saved, record, onSave, onGraded }: ItemProps) {
  const [text, setText] = useState(saved);
  const [options, setOptions] = useState<readonly string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<GradeResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const submit = async (answer: string, asChoice: boolean): Promise<void> => {
    if (busy || answer.trim() === '') return;
    setBusy(true);
    setFailed(false);
    const g = await postGrade(stem.id, answer, asChoice);
    setBusy(false);
    if (!g) {
      setFailed(true);
      return;
    }
    setLast(g);
    onGraded(g);
  };
  const canChoose = grading && (stem.type === 'basic' || stem.type === 'reasoning');
  const state = last?.result ?? record?.result;
  return (
    <li data-result={state ?? 'none'}>
      <label htmlFor={`q-${stem.id}`}>
        {stem.prompt} <small className="sl-dim">（{stem.id}・{TYPE_LABEL[stem.type] ?? stem.type}・{stem.difficulty}）</small>
        {state && <span className={`sl-badge sl-grade-${state}`}>{RESULT_LABEL[state]}{record && record.attempts > 1 ? `・第 ${record.attempts} 次` : ''}</span>}
      </label>
      <textarea
        id={`q-${stem.id}`}
        rows={2}
        maxLength={2000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => onSave(text)}
        placeholder={stem.type === 'calculation' ? '在此作答：數值 單位（例如 47.0 deg、4.3e-12 J）' : '在此作答（離開欄位時自動儲存於本機）'}
      />
      {grading && (
        <div className="sl-btnrow">
          <button type="button" className="sl-primary" disabled={busy || text.trim() === ''} onClick={() => void submit(text, false)}>{busy ? '批改中…' : '批改'}</button>
          {canChoose && options === null && (
            <button type="button" disabled={busy} onClick={() => void fetchOptions(stem.id).then(setOptions)}>改用選項作答</button>
          )}
        </div>
      )}
      {options !== null && options.length > 0 && (
        <div className="sl-btnrow" role="group" aria-label={`${stem.id} 選項`}>
          {options.map((o) => <button key={o} type="button" disabled={busy} onClick={() => { setText(o); onSave(o); void submit(o, true); }}>{o}</button>)}
        </div>
      )}
      {failed && <p className="sl-caveat" role="status">批改服務沒有回應；作答已保存在本機，可稍後再試。</p>}
      {last && (
        <div className="sl-grade" role="status">
          <p><b>{RESULT_LABEL[last.result]}</b>（{last.score}／{last.maxScore} 分）　{last.feedback}{last.expectedUnit && last.result !== 'correct' ? `　題目要求的單位：${last.expectedUnit === '1' ? '無因次' : last.expectedUnit}` : ''}</p>
          {last.explanation && <p><b>解析</b>：{last.explanation}</p>}
          {last.rubric.length > 0 && <details><summary>評分規準（自我檢核用）</summary><ul className="sl-list">{last.rubric.map((r) => <li key={r}>{r}</li>)}</ul></details>}
        </div>
      )}
    </li>
  );
}

export function AssessmentQuiz({ stems, moduleId, level }: { stems: readonly AssessmentStem[] | null; moduleId: string; level: LearningLevel }) {
  const answers = useLabStore((s) => s.progress.answers);
  const saveAnswer = useLabStore((s) => s.saveAnswer);
  const [grading, setGrading] = useState(false);
  const [book, setBook] = useState<GradeBook>(() => loadGradeBook());
  const [wrongOnly, setWrongOnly] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    void fetchAssessmentStatus(ac.signal).then((s) => !ac.signal.aborted && setGrading(s.available));
    return () => ac.abort();
  }, []);
  const mine = useMemo(
    () => (stems ?? []).filter((s) => s.module_id === moduleId && (level === 'derivation' || s.difficulty !== 'derivation') && (level !== 'basic' || s.difficulty === 'basic')),
    [stems, moduleId, level],
  );
  const sum = useMemo(() => summarize(book, mine.map((s) => s.id)), [book, mine]);
  const all = useMemo(() => summarize(book, (stems ?? []).map((s) => s.id)), [book, stems]);
  const shown = wrongOnly ? mine.filter((s) => sum.wrongIds.includes(s.id)) : mine;
  const onGraded = (g: GradeResponse): void => {
    setBook((b) => {
      const next = recordGrade(b, g, Date.now());
      saveGradeBook(next);
      return next;
    });
  };
  return (
    <Card title={`評量（${mine.length} 題；${LEARNING_LEVEL_LABEL[level]}）`}>
      {grading ? (
        <Notice>批改由後端進行：計算題檢查<strong>數值容許誤差與單位</strong>；基礎與推理題可用文字或選項作答；實作與開放題只提供評分規準供自我檢核。解析在作答後才顯示。作答與批改紀錄只儲存在本機瀏覽器。</Notice>
      ) : (
        <Notice>題目只含題幹：為避免公開教師答案，本平台<strong>不含答案與評分規準</strong>，也不自動評分。作答只儲存在本機瀏覽器，供自我檢核或交給教師依評分規準批閱。</Notice>
      )}
      {(grading || all.attempted > 0) && (
        <div className="sl-progress" data-testid="quiz-progress">
          <span>本模組：已批改 {sum.attempted}／{sum.total}・正確 {sum.correct}・待加強 {sum.wrongIds.length}・待人工評量 {sum.reviewIds.length}</span>
          <span>全部：{all.attempted}／{all.total}{all.autoAccuracy !== null ? `・自動批改正確率 ${(all.autoAccuracy * 100).toFixed(0)}%` : ''}</span>
          <label><input type="checkbox" checked={wrongOnly} onChange={(e) => setWrongOnly(e.target.checked)} /> 只看錯題（{sum.wrongIds.length}）</label>
        </div>
      )}
      {stems === null ? <p className="sl-dim" role="status">載入題目…</p> : mine.length === 0 ? <p className="sl-dim">此層級沒有題目。</p> : shown.length === 0 ? <p className="sl-dim">本模組目前沒有錯題。</p> : (
        <ol className="sl-quiz">
          {shown.map((s) => (
            <QuizItem key={s.id} stem={s} grading={grading} saved={answers[s.id] ?? ''} record={book[s.id]} onSave={(t) => saveAnswer(s.id, t)} onGraded={onGraded} />
          ))}
        </ol>
      )}
    </Card>
  );
}
