import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { SOURCES, SUN_CONSTANTS, aurora, interior, physics } from '../../science';
import { useUiStore } from '../../ui/uiStore';
import { LEARNING_LEVEL_LABEL, loadAssessmentStems, loadEduContent, type AssessmentStem, type EduContent, type LearningLevel } from '../education/content';
import { EXPERIMENT_BINDINGS, PAGES, bindingFor, type PageId } from '../education/registry';
import { answer, type TutorAnswer } from '../education/tutor';
import { useLabStore } from '../labStore';
import { useRouteStore } from '../routeStore';
import { Card, LevelBadge, Notice, Readout, Readouts, Segmented, StatusBadge, Toggle } from '../ui';

const STATUS_TEXT = { available: '可操作', partial: '部分完成', unavailable: '未實作' } as const;
const STAGE: Record<string, string> = { predict: '預測', explore: '探索', explain: '解釋', reflect: '反思' };

function useEdu(): { content: EduContent | null; error: boolean } {
  const [content, setContent] = useState<EduContent | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    loadEduContent().then(
      (c) => alive && setContent(c),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, []);
  return { content, error };
}

export function goTo(page: PageId, anchor?: string): void {
  useRouteStore.getState().open(page);
  if (anchor) setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }), 60);
}

function LevelPicker() {
  const level = useLabStore((s) => s.learningLevel);
  const setLevel = useLabStore((s) => s.setLearningLevel);
  return <Segmented<LearningLevel> label="學習層級" value={level} options={(Object.keys(LEARNING_LEVEL_LABEL) as LearningLevel[]).map((id) => ({ id, label: LEARNING_LEVEL_LABEL[id] }))} onChange={setLevel} />;
}

// ── 首頁 ──────────────────────────────────────────────────────────────

export function HomePage() {
  const progress = useLabStore((s) => s.progress);
  const done = progress.experiments.length;
  const counts = { available: 0, partial: 0, unavailable: 0 };
  for (const b of EXPERIMENT_BINDINGS) counts[b.status] += 1;
  return (
    <div className="sl-page">
      <section className="sl-hero">
        <h2>AstroMap SpaceLab</h2>
        <p>從太陽核心到地球電離層的互動式太空科學實驗室：每個實驗都接到可驗證的科學模型，並標示內容層級、來源與模型限制。</p>
        <p className="sl-dim">候選版本（研發用）：尚未通過正式科學審查、人工畫質驗收與發布驗收。</p>
        <div className="sl-btnrow">
          <button type="button" className="sl-primary" onClick={() => goTo('courses')}>開始課程</button>
          <button type="button" onClick={() => goTo('solar-lab')}>進入太陽實驗室</button>
          <button type="button" onClick={() => goTo('solar-system')}>太陽系探索</button>
        </div>
      </section>
      <div className="sl-tiles">
        {PAGES.filter((p) => p.id !== 'home').map((p) => (
          <button key={p.id} type="button" className="sl-tile" onClick={() => goTo(p.id)}>
            <small>{p.group}</small>
            <b>{p.title}</b>
            <span>{EXPERIMENT_BINDINGS.filter((b) => b.page === p.id).length > 0 ? `${EXPERIMENT_BINDINGS.filter((b) => b.page === p.id).length} 項實驗` : p.docked ? '3D 場景' : '資料與工具'}</span>
          </button>
        ))}
      </div>
      <Card title="實驗完成度與學習進度">
        <Readouts>
          <Readout label="可操作實驗" value={String(counts.available)} unit="/ 15" />
          <Readout label="部分完成" value={String(counts.partial)} unit="/ 15" />
          <Readout label="未實作" value={String(counts.unavailable)} unit="/ 15" />
          <Readout label="我已完成" value={String(done)} unit="/ 15" note="只存在本機瀏覽器" />
        </Readouts>
        <p className="sl-dim">內容層級：<LevelBadge level="concept" /> <LevelBadge level="approx" /> <LevelBadge level="simulated" /> <LevelBadge level="observed" />　查證狀態：<StatusBadge status="verified" /> <StatusBadge status="secondary" /> <StatusBadge status="pending" /></p>
      </Card>
    </div>
  );
}

// ── 互動課程 ──────────────────────────────────────────────────────────

export function CoursesPage() {
  const { content, error } = useEdu();
  const level = useLabStore((s) => s.learningLevel);
  const progress = useLabStore((s) => s.progress);
  const mark = useLabStore((s) => s.markExperiment);
  const saveAnswer = useLabStore((s) => s.saveAnswer);
  const [moduleId, setModuleId] = useState('M1');
  const [stems, setStems] = useState<readonly AssessmentStem[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadAssessmentStems().then((s) => alive && setStems(s), () => alive && setStems([]));
    return () => {
      alive = false;
    };
  }, []);
  if (error) return <div className="sl-page"><Notice kind="warn">課程資料載入失敗。請重新整理；其他實驗頁不受影響。</Notice></div>;
  if (!content) return <div className="sl-page"><p className="sl-dim" role="status">載入課程資料…</p></div>;
  const m = content.modules.find((x) => x.id === moduleId) ?? content.modules[0]!;
  const lv = m.levels.find((l) => l.level === level);
  const eqs = content.equations.filter((e) => (lv && lv.equation_ids.length ? lv.equation_ids : level === 'basic' ? [] : m.equation_ids).includes(e.id));
  const terms = content.glossary.filter((t) => m.glossary_ids.includes(t.id));
  const lessons = content.lessons.filter((l) => m.lesson_ids.includes(l.id));
  const myStems = (stems ?? []).filter((s) => s.module_id === m.id && (level === 'derivation' || s.difficulty !== 'derivation') && (level !== 'basic' || s.difficulty === 'basic'));
  return (
    <div className="sl-page">
      <div className="sl-controls">
        <div className="sl-tabs" role="tablist" aria-label="課程模組">
          {content.modules.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={x.id === m.id} onClick={() => setModuleId(x.id)}>{x.id} {x.title}</button>
          ))}
        </div>
        <LevelPicker />
      </div>
      <Card title={`${m.id}　${m.title}`} actions={<LevelBadge level={m.science_level} />}>
        <p>{m.summary}</p>
        <h4>學習目標</h4>
        <ul className="sl-list">{m.objectives.map((o) => <li key={o.id}>{o.text}</li>)}</ul>
        <h4>{LEARNING_LEVEL_LABEL[level]}說明</h4>
        <p>{lv?.text ?? '此層級沒有內容。'}</p>
        {level !== 'basic' && (<><h4>核心概念</h4><ul className="sl-list">{m.core_concepts.map((c) => <li key={c}>{c}</li>)}</ul></>)}
        {eqs.length > 0 && (
          <>
            <h4>公式</h4>
            <table className="sl-table" tabIndex={0}>
              <thead><tr><th>公式</th><th>變數與單位</th><th>推導與假設</th></tr></thead>
              <tbody>
                {eqs.map((e) => (
                  <tr key={e.id}>
                    <th className="sl-mono">{e.display}<br /><LevelBadge level={e.science_level} /></th>
                    <td>{e.variables.map((v) => <div key={v.symbol}><span className="sl-mono">{v.symbol}</span>：{v.description}（{v.unit}）</div>)}<div>→ <span className="sl-mono">{e.output.symbol}</span>（{e.output.unit}）</div></td>
                    <td>{e.derivation}<br /><small className="sl-dim">假設：{e.assumptions.join('；')}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <h4>常見迷思</h4>
        <ul className="sl-list">{m.misconceptions.map((x) => <li key={x.claim}><s>{x.claim}</s> → {x.correction}</li>)}</ul>
        <details><summary>詞彙（{terms.length}）</summary><dl className="sl-terms">{terms.map((t) => <div key={t.id}><dt>{t.zh} <small>{t.en}</small></dt><dd>{t.definition}</dd></div>)}</dl></details>
        <details><summary>觀測案例（僅外部參考，不含資料）</summary><ul className="sl-list">{m.observation_cases.map((o) => <li key={o.title}><b>{o.title}</b>：{o.description}</li>)}</ul></details>
      </Card>
      {lessons.map((l) => (
        <Card key={l.id} title={`課堂：${l.title}`} actions={<LevelBadge level={l.science_level} />}>
          <ol className="sl-flow">{l.learning_flow.map((f) => <li key={f.stage}><b>{STAGE[f.stage] ?? f.stage}</b>{f.text}</li>)}</ol>
          {l.experiment_ids.map((id) => {
            const x = content.experiments.find((e) => e.id === id);
            const b = bindingFor(id);
            if (!x || !b) return null;
            const isDone = progress.experiments.includes(id);
            return (
              <div key={id} className="sl-exp" data-status={b.status}>
                <header><b>實驗：{x.title}</b><span className={`sl-badge sl-exp-${b.status}`}>{STATUS_TEXT[b.status]}</span></header>
                <p><b>任務</b>：{x.student_task}　<b>預期</b>：{x.expected_result}</p>
                <ol className="sl-list">{x.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                {x.guiding_questions.map((g) => <p key={g} className="sl-dim">引導問題：{g}</p>)}
                {b.gaps.length > 0 && <Notice kind="warn">尚未完成：{b.gaps.join('；')}</Notice>}
                {b.status === 'unavailable' ? <p className="sl-dim">紙筆替代：{x.fallback.instructions}</p> : (
                  <div className="sl-btnrow">
                    <button type="button" className="sl-primary" onClick={() => goTo(b.page, b.anchor)}>開啟實驗</button>
                    <Toggle label="我已完成此實驗" checked={isDone} onChange={(v) => mark(id, v)} />
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      ))}
      <Card title={`評量（${myStems.length} 題；${LEARNING_LEVEL_LABEL[level]}）`}>
        <Notice>題目只含題幹：為避免公開教師答案，本平台<strong>不含答案與評分規準</strong>，也不自動評分。作答只儲存在本機瀏覽器，供自我檢核或交給教師依評分規準批閱。</Notice>
        {stems === null ? <p className="sl-dim" role="status">載入題目…</p> : myStems.length === 0 ? <p className="sl-dim">此層級沒有題目。</p> : (
          <ol className="sl-quiz">
            {myStems.map((s) => (
              <li key={s.id}>
                <label htmlFor={`q-${s.id}`}>{s.prompt} <small className="sl-dim">（{s.id}・{s.difficulty}）</small></label>
                <textarea id={`q-${s.id}`} rows={2} maxLength={2000} defaultValue={progress.answers[s.id] ?? ''} onBlur={(e) => saveAnswer(s.id, e.target.value)} placeholder="在此作答（離開欄位時自動儲存於本機）" />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

// ── 科學資料來源 ──────────────────────────────────────────────────────

export function SourcesPage() {
  const { content } = useEdu();
  const sciSources = Object.values(SOURCES) as { id: string; title: string; url?: string; accessedOn: string; note?: string }[];
  const constants = [
    ...Object.entries(SUN_CONSTANTS).map(([k, v]) => ({ k, v })),
    ...Object.entries(physics).filter(([, v]) => typeof v === 'object' && v !== null && 'status' in v && 'unit' in v).map(([k, v]) => ({ k, v: v as (typeof SUN_CONSTANTS)[keyof typeof SUN_CONSTANTS] })),
    { k: 'CONVECTION_ZONE_BASE_R', v: interior.CONVECTION_ZONE_BASE_R }, { k: 'CORE_OUTER_R', v: interior.CORE_OUTER_R }, { k: 'AURORAL_EMISSIONS', v: { ...aurora.AURORAL_EMISSIONS, value: '（5 條譜線，見極光頁）' } },
  ];
  return (
    <div className="sl-page">
      <Card title="科學模型來源">
        <p className="sl-dim">查證狀態定義——已查證：本專案直接讀到一手來源並核對；二手來源：未讀一手原文；待查證：不得當作事實。</p>
        <table className="sl-table" tabIndex={0}>
          <thead><tr><th>來源</th><th>查閱日</th><th>核對說明</th></tr></thead>
          <tbody>{sciSources.map((s) => <tr key={s.id}><th>{s.url ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a> : s.title}</th><td className="sl-mono">{s.accessedOn}</td><td>{s.note}</td></tr>)}</tbody>
        </table>
      </Card>
      <Card title="科學常數與查證狀態">
        <table className="sl-table" tabIndex={0}>
          <thead><tr><th>名稱</th><th>數值</th><th>單位</th><th>狀態</th><th>說明</th></tr></thead>
          <tbody>
            {constants.map(({ k, v }) => (
              <tr key={k}><th className="sl-mono">{k}</th><td className="sl-mono">{v.value === null ? '未提供' : Array.isArray(v.value) ? v.value.join('–') : String(v.value)}</td><td>{v.unit}</td><td><StatusBadge status={v.status} /></td><td>{v.note}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="教材來源與授權狀態">
        <Notice>教材內容為專案新撰文字（Education Pack 白名單匯出），其開源／出版授權<strong>尚待專案所有人指定</strong>。課程講義原檔、圖片與外部機構影像皆未收錄；外部來源僅提供連結與事實轉述。</Notice>
        {!content ? <p className="sl-dim" role="status">載入中…</p> : (
          <table className="sl-table" tabIndex={0}>
            <thead><tr><th>識別碼</th><th>來源</th><th>類型</th><th>查閱日</th><th>授權處置</th></tr></thead>
            <tbody>{content.sources.map((s) => <tr key={s.id}><th className="sl-mono">{s.id}</th><td>{s.url ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a> : s.title}</td><td>{s.kind}</td><td className="sl-mono">{s.accessed}</td><td>{s.license}</td></tr>)}</tbody>
          </table>
        )}
        <p className="sl-dim">地圖／星曆等原 AstroMap 資料來源見主畫面的「資料來源」面板。</p>
      </Card>
    </div>
  );
}

// ── AI 教學助手 ───────────────────────────────────────────────────────

const SAMPLES = ['什麼是損失錐？', 'Parker 螺旋角怎麼算？', 'L=4 是高度四個地球半徑嗎？', '帶我做磁層頂的實驗', '電漿頻率公式'];

export function AssistantPage() {
  const { content, error } = useEdu();
  const level = useLabStore((s) => s.learningLevel);
  const [q, setQ] = useState('');
  const [log, setLog] = useState<{ q: string; a: TutorAnswer }[]>([]);
  const ask = (text: string): void => {
    if (!content || text.trim() === '') return;
    setLog((l) => [...l.slice(-9), { q: text.trim().slice(0, 300), a: answer(text, content, level) }]);
    setQ('');
  };
  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    ask(q);
  };
  const srcTitle = useMemo(() => new Map((content?.sources ?? []).map((s) => [s.id, s.title])), [content]);
  return (
    <div className="sl-page">
      <Card title="課程助手（離線）" actions={<LevelPicker />}>
        <Notice>此助手<strong>完全離線</strong>：以關鍵字在課程教材中檢索並原文引用，不使用雲端 AI、不傳送任何資料。它不會生成教材以外的內容；找不到時會直接說明。一般天文問答與場景語音指令請使用主畫面右側的「AI 助手」（需要後端服務；雲端模型預設關閉）。</Notice>
        {error && <Notice kind="warn">教材載入失敗，助手暫時無法使用。</Notice>}
        <div className="sl-chat" aria-live="polite">
          {log.length === 0 && <p className="sl-dim">試試下面的範例問題，或自行輸入。</p>}
          {log.map((t, i) => (
            <article key={i} className="sl-turn">
              <p className="sl-q">{t.q}</p>
              {t.a.blocks.map((b, k) => (
                <section key={k} className="sl-a">
                  <h4>{b.title} <LevelBadge level={b.level} /></h4>
                  <p>{b.text}</p>
                  {b.sourceIds.length > 0 && <small className="sl-dim">來源：{b.sourceIds.map((id) => srcTitle.get(id) ?? id).join('；')}</small>}
                </section>
              ))}
              {t.a.actions.length > 0 && (
                <div className="sl-btnrow">
                  {t.a.actions.map((a) => <button key={a.anchor} type="button" onClick={() => goTo(a.page, a.anchor)}>開啟實驗：{a.label}（{STATUS_TEXT[a.status]}）</button>)}
                </div>
              )}
              <p className="sl-caveat">{t.a.caveat}</p>
            </article>
          ))}
        </div>
        <form onSubmit={onSubmit} className="sl-ask">
          <label htmlFor="sl-ask-input" className="sr">向課程助手提問</label>
          <input id="sl-ask-input" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder="輸入課程相關問題…" disabled={!content} data-testid="tutor-input" />
          <button type="submit" className="sl-primary" disabled={!content || q.trim() === ''}>送出</button>
        </form>
        <div className="sl-btnrow">{SAMPLES.map((s) => <button key={s} type="button" disabled={!content} onClick={() => ask(s)}>{s}</button>)}</div>
      </Card>
    </div>
  );
}

// ── 系統設定 ──────────────────────────────────────────────────────────

export function SettingsPage({ onQuality }: { onQuality: (q: 'low' | 'medium' | 'high' | 'ultra') => void }) {
  const reduceMotion = useUiStore((s) => s.reduceMotion);
  const setReduceMotion = useUiStore((s) => s.setReduceMotion);
  const lowPower = useLabStore((s) => s.lowPower);
  const setLowPower = useLabStore((s) => s.setLowPower);
  const reset = useLabStore((s) => s.resetProgress);
  const progress = useLabStore((s) => s.progress);
  const [quality, setQuality] = useState<'low' | 'medium' | 'high' | 'ultra'>('high');
  return (
    <div className="sl-page">
      <Card title="顯示與效能">
        <Segmented label="3D 畫質" value={quality} options={[{ id: 'low', label: '低' }, { id: 'medium', label: '中' }, { id: 'high', label: '高' }, { id: 'ultra', label: '極高' }]} onChange={(v) => { setQuality(v); onQuality(v); }} />
        <Toggle label="低效能模式" hint="切到低畫質（關閉後處理與太陽大氣）；適合內顯或筆電省電" checked={lowPower} onChange={(v) => { setLowPower(v); const q = v ? 'low' : 'high'; setQuality(q); onQuality(q); }} testId="low-power" />
        <Toggle label="減少動態效果" hint="停用鏡頭飛行補間與自動動畫" checked={reduceMotion} onChange={setReduceMotion} />
        <p className="sl-dim">正式效能目標以 RTX 4050（6 GB）1080p 量測；其他硬體請依實際流暢度調整。</p>
      </Card>
      <Card title="學習層級"><LevelPicker /></Card>
      <Card title="隱私與資料">
        <ul className="sl-list">
          <li>學習進度與作答只儲存在本機瀏覽器（localStorage），不會上傳。</li>
          <li>SpaceLab 的實驗與課程助手皆離線運作，不連接外部服務。</li>
          <li>主畫面 AI 助手的雲端模型預設關閉；啟用方式與說明見主畫面的設定。</li>
        </ul>
        <Readouts>
          <Readout label="已完成實驗" value={String(progress.experiments.length)} />
          <Readout label="已儲存作答" value={String(Object.keys(progress.answers).length)} />
        </Readouts>
        <button type="button" onClick={() => { if (window.confirm('確定清除本機的學習進度與作答？此動作無法復原。')) reset(); }}>清除本機學習紀錄</button>
      </Card>
      <Card title="鍵盤操作">
        <ul className="sl-list">
          <li><kbd>Tab</kbd>／<kbd>Shift</kbd>+<kbd>Tab</kbd>：在控制項間移動；滑桿以方向鍵、<kbd>Home</kbd>、<kbd>End</kbd> 調整。</li>
          <li><kbd>Esc</kbd>：關閉 SpaceLab 面板回到場景。</li>
          <li>主畫面：<kbd>/</kbd> 聚焦搜尋。</li>
        </ul>
      </Card>
    </div>
  );
}
