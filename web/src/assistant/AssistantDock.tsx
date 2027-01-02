import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAppStore } from '../app/store';
import { julianDateTdbToDate } from '../core/time';
import { previewStillValid, staleness, type Staleness } from './staleness';
import { lastTripId, tripText, useNavigation, whenTripEnds, type Trip } from '../world/navigation';
import { parsePlan, PlanRun, type PlanState, type StepStatus } from './plan';
import { loadEduContent, type EduContent } from '../spacelab/education/content';
import { useLabStore } from '../spacelab/labStore';
import { useRouteStore } from '../spacelab/routeStore';
import { EVENT_PARAM_LIMITS, useWorldEvent } from '../world/worldEvent';
import { formatDistanceKm, previousFocusIds, sceneForTutor, worldSnapshot } from '../world/worldState';
import { captureView, describeAction, execute, focusBody, returnTo, needsConfirm, parseAction, previewAction, type Action, type ActionEnv } from './actions';
import './assistant.css';
import FormalAssessment from './FormalAssessment';
import { formalRefusal, isFormalAnswerRequest, type FormalOpen } from './formalGuard';
import { parseIntent, type BodyName } from './intents';

/** 各模組對應的實驗頁（與後端練習題模板的 page 一致）。 */
const MODULE_PAGE: Readonly<Record<string, 'interior' | 'solar-lab' | 'solar-wind' | 'magnetosphere' | 'space-weather' | 'aurora-ionosphere'>> = { M1: 'interior', M2: 'solar-lab', M3: 'solar-lab', M4: 'solar-wind', M5: 'magnetosphere', M6: 'space-weather', M7: 'aurora-ionosphere', M8: 'space-weather' };
import { offlineAnswer } from './offline';
import { clearAttempts, loadAttempts, masteryByConcept, nextRecommendation, recordAttempt, wrongBook, type Attempt } from './progress';
import { resolveSource } from './sources';
import { askTutor, fetchQuiz, fetchTutorStatus, gradeQuiz, warmTutor, type AskResponse, type HistoryTurn, type Quiz, type QuizGrade, type TutorStatus } from './tutorApi';

/**
 * 學習助教面板（Batch K）：在主世界、實驗頁與課程頁都能開啟的同一個面板。
 *
 * - 每次提問都附上「當下的世界狀態快照」（world/worldState），回答標示依據的事實種類、來源與所用模型；
 *   場景之後若改變（換了觀察對象、頁面或事件），舊回答會標成「依據的是先前的場景」。
 * - 助手不能自己操作世界：建議動作與從句子辨認出的操作都要通過 actions.ts 的允許清單；
 *   會改變實驗情境的動作先預覽、使用者確認後才執行，執行結果由世界狀態讀回，並可復原。
 * - 練習題由後端依場景出題與批改（答案不進前端）；後端離線時降級為只讀場景狀態＋本機教材的離線模式。
 */
type Msg =
  | { readonly id: number; readonly kind: 'user'; readonly text: string; readonly focusId: string }
  | { readonly id: number; readonly kind: 'bot'; readonly resp: AskResponse; readonly question: string; readonly auto: boolean }
  | { readonly id: number; readonly kind: 'preview'; readonly action: Action; readonly lines: readonly string[]; readonly followUp: string | null; readonly validFocusId?: string | null; state: 'pending' | 'done' | 'cancelled' }
  | { readonly id: number; readonly kind: 'result'; readonly ok: boolean; readonly text: string; readonly undo: { readonly label: string; run(): void } | null; undone: boolean }
  | { readonly id: number; readonly kind: 'plan'; readonly run: PlanRun }
  | { readonly id: number; readonly kind: 'note'; readonly text: string };

interface QuizState {
  readonly quiz: Quiz;
  readonly attempt: number;
  readonly hints: readonly string[];
  readonly last: QuizGrade | null;
  readonly done: boolean;
  readonly eventIdAtIssue: string | null;
}

interface WorldLike {
  readonly provider: { listBodies(): ReadonlyArray<{ id: string; name: Record<string, string | undefined>; aliases?: readonly string[]; parentId?: string | null }> };
}
const worldApi = (): WorldLike | undefined => (window as unknown as { __ASTRO_WORLD__?: WorldLike }).__ASTRO_WORLD__;

function bodyNames(): BodyName[] {
  try {
    return (worldApi()?.provider.listBodies() ?? []).map((b) => ({ id: b.id, names: [b.name.zhTW, b.name.en, ...(b.aliases ?? [])].filter((n): n is string => typeof n === 'string' && n.length > 0) }));
  } catch {
    return [];
  }
}

const MODULES = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8'] as const;
const STATUS_LABEL: Readonly<Record<AskResponse['status'], string>> = { answered: '', insufficient: '依據不足', 'no-data': '沒有這類資料', clarify: '需要你確認', refused: '不提供' };
const MODEL_STATE: Readonly<Record<string, string>> = { ready: '就緒', warming: '載入中（這段時間先用規則式回答）', cold: '尚未載入（先用規則式回答）', failed: '無法使用（改用規則式）', off: '未設定（規則式）' };
const GRADE_LABEL: Readonly<Record<QuizGrade['result'], string>> = { correct: '答對了', incorrect: '還不對', unit_missing: '少了單位', unit_mismatch: '單位不對', unparseable: '看不懂這個答案' };
const FAIL_REASON: Readonly<Record<string, string>> = { offline: '連不上本機後端', timeout: '後端回應逾時', http: '後端回報錯誤', invalid: '後端回應格式不正確', aborted: '已取消' };
const MODEL_SKIP: Readonly<Record<string, string>> = { 'deterministic-state': '距離與時刻由星曆直接計算，不經模型改寫', warming: '本機模型還在載入，這一題先用規則式', unavailable: '本機模型目前無法使用，已改用規則式', 'deterministic-comparison': '對照數值逐項對應，不經模型改寫', 'deterministic-calc': '代入計算逐項對應，不經模型改寫', timeout: '本機模型逾時', ungrounded: '模型回答未通過查核，已改用規則式', invalid: '模型回答格式不符，已改用規則式', insufficient: '模型判斷依據不足，已改用規則式', 'invalid-response': '模型回答未通過查核，已改用規則式' };
const STARTERS =['它現在離太陽多遠？', '地球磁層現在受到這次事件影響了嗎？', '只把行星際磁場 Bz 改成北向，其他條件一樣，跟剛才有什麼差別？', '飛到木衛二', '出一題考考我'];

let seq = 0;
const nextId = (): number => (seq += 1);
const newSubmissionId = (): string => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function SourceTag({ id, edu }: { id: string; edu: EduContent | null }) {
  const s = resolveSource(id, edu);
  return <span className="as-src">〔來源：{s.url ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a> : s.title}〕</span>;
}

const PLAN_LABEL: Readonly<Record<PlanState, string>> = { preview: '執行前預覽', running: '執行中', paused: '等你看完', done: '全部完成', cancelled: '已取消', failed: '未完成', invalid: '已失效' };
const STEP_LABEL: Readonly<Record<StepStatus, string>> = { waiting: '等待', running: '進行中', done: '完成', stopped: '未完成' };

function PlanCard({ run, busy, onUndo }: { run: PlanRun; busy: boolean; onUndo: () => void }) {
  const next = run.steps[run.index];
  return (
    <div className="as-msg as-preview" data-testid="assistant-msg" data-role="plan" data-state={run.state}>
      <span className="as-tag">{PLAN_LABEL[run.state]}</span>
      <strong>多步驟計畫</strong>
      <ol>
        {run.steps.map((s, i) => (
          <li key={i} data-status={run.status[i]}>{s.text}{run.state !== 'preview' && <em>（{STEP_LABEL[run.status[i] ?? 'waiting']}）</em>}</li>
        ))}
      </ol>
      {run.note && <div className="as-dim">{run.note}</div>}
      <div className="as-row">
        {(run.state === 'preview' || run.state === 'paused') && (
          <button type="button" className="as-primary" disabled={busy} data-testid="plan-next" onClick={() => void run.advance()}>
            {run.state === 'preview' ? '開始執行' : `繼續：${next?.text ?? ''}`}
          </button>
        )}
        {run.active && <button type="button" data-testid="plan-cancel" onClick={() => run.cancel()}>取消計畫</button>}
        {!run.active && run.moved && <button type="button" data-testid="plan-undo" onClick={onUndo}>復原：回到出發前的位置</button>}
      </div>
    </div>
  );
}

const jdLabel = (jdTdb: number): string => julianDateTdbToDate(jdTdb).toISOString().slice(0, 10);

export default function AssistantDock({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'chat' | 'quiz' | 'progress'>('chat');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<TutorStatus | null | 'offline'>(null);
  const [edu, setEdu] = useState<EduContent | null>(null);
  const [qs, setQs] = useState<QuizState | null>(null);
  const [answer, setAnswer] = useState('');
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [attempts, setAttempts] = useState<Attempt[]>(() => loadAttempts());
  const [useModel, setUseModel] = useState(true);
  const [formalModule, setFormalModule] = useState<string | null>(null);
  const formalRef = useRef<FormalOpen | null>(null);
  const onFormalOpen = useCallback((f: FormalOpen | null) => {
    formalRef.current = f;
  }, []);
  const focusId = useAppStore((s) => s.focusId);
  // 以「天」為單位訂閱，時間流動時不會每幀重繪
  const simDayJdTdb = useAppStore((s) => Math.floor(s.simTimeJdTdb * 2) / 2);
  const page = useRouteStore((s) => s.page) ?? 'world';
  const eventId = useWorldEvent((s) => (s.startJdTdb !== null ? s.id : ''));
  const level = useLabStore((s) => s.learningLevel);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;

  const env = useMemo<ActionEnv>(() => {
    const name = (id: string): string => bodyNames().find((b) => b.id === id)?.names[0] ?? id;
    return { hasBody: (id) => bodyNames().some((b) => b.id === id), bodyName: name, previousFocusId: () => useNavigation.getState().history.at(-1)?.bodyId ?? previousFocusIds()[0] ?? null };
  }, []);

  const push = useCallback((m: Msg) => setMsgs((list) => [...list, m].slice(-80)), []);
  const pollRef = useRef<(() => void) | null>(null);
  /**
   * 飛行追蹤：動作只代表「已開始」。結果只來自場景的 flight 事件（world/navigation，和主畫面導航列同一份狀態）：
   * 收到 arrived 才說「已抵達」；被新的航程取代、手動接手、切換尺度都明講已取消（EL-32）。
   */
  const watchers = useRef(new Set<() => void>());
  const trackFlight = useCallback(
    (targetId: string, targetName: string, afterTripId: number) => {
      const off = whenTripEnds({ bodyId: targetId, name: targetName }, afterTripId, (t, next) => {
        watchers.current.delete(off);
        if (!t) return push({ id: nextId(), kind: 'note', text: `飛往${targetName}：一直沒有收到抵達的結果，我不能確認已經到了。` });
        if (t.reason === 'superseded' && next === targetName) return; // 同一個目標再飛一次，不算改道
        if (t.status !== 'arrived') return push({ id: nextId(), kind: 'note', text: `${tripText(t, next)}。` });
        const snap = worldSnapshot();
        const alt = snap.camera?.nearestId === targetId ? snap.camera.altitudeKm : null;
        push({ id: nextId(), kind: 'note', text: `已抵達${targetName}${alt !== null ? `（相機離表面約 ${formatDistanceKm(alt)}${snap.scaleMode === 'display' ? '，展示尺度的畫面換算值' : ''}）` : ''}。` });
      });
      watchers.current.add(off);
    },
    [push],
  );
  useEffect(() => {
    const set = watchers.current;
    return () => set.forEach((off) => off());
  }, []);
  const modelStateRef = useRef<string | null>(null);
  /** 曾經降級（模型失敗、逾時或後端離線）且尚未通知恢復。 */
  const degradedRef = useRef(false);

  // 開啟時：查模型狀態並開始暖機；教材（來源標題、離線檢索）延後載入
  useEffect(() => {
    if (!open) return undefined;
    let on = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = (): void => {
      if (timer) clearTimeout(timer);
      void fetchTutorStatus().then((s) => {
        if (!on) return;
        setStatus(s ?? 'offline');
        // 降級與恢復都要讓使用者知道：狀態改變時在對話裡留一行說明（不靠使用者自己注意標籤）
        const now = !s ? 'offline' : s.modelConfigured ? s.modelState : 'off';
        const was = modelStateRef.current;
        modelStateRef.current = now;
        if (now === 'failed' || now === 'offline') degradedRef.current = true;
        if (was !== null && was !== now) {
          if (now === 'ready' && degradedRef.current) push({ id: nextId(), kind: 'note', text: was === 'offline' ? '後端已恢復連線，本機模型就緒；之後的回答會再用模型整理。' : '本機模型已恢復，之後的回答會再用模型整理（依據仍是列出的事實）。' });
          if (now === 'ready') degradedRef.current = false;
          else if (now === 'failed') push({ id: nextId(), kind: 'note', text: '本機模型目前無法使用：回答改由規則式產生（依據相同，文字較制式）。我會每 20 秒自動重試，恢復時會通知你。' });
          else if (now === 'offline' && was !== 'off') push({ id: nextId(), kind: 'note', text: '連不上本機後端：改用離線模式（只讀場景狀態與本機教材；無法出題、批改與正式評量）。恢復連線時會通知你。' });
        }
        if (s && (s.modelState === 'warming' || s.modelState === 'cold')) timer = setTimeout(poll, 4000);
        else if (s && s.modelConfigured && s.modelState === 'failed') timer = setTimeout(() => void warmTutor().then(poll), 20000);
        else if (!s) timer = setTimeout(poll, 15000);
      });
    };
    pollRef.current = poll;
    void warmTutor().then(poll);
    loadEduContent().then((c) => on && setEdu(c), () => undefined);
    inputRef.current?.focus();
    return () => {
      on = false;
      pollRef.current = null;
      if (timer) clearTimeout(timer);
    };
  }, [open, push]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, busy]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const ask = useCallback(
    async (question: string, auto = false): Promise<void> => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setBusy(true);
      // 提問當下凍結一份快照（焦點、選取、時間、事件與問題提到的天體位置）；之後場景繼續播放或改變，回答仍標示它依據的時刻
      const low = question.toLowerCase();
      const mentioned = bodyNames().filter((b) => b.names.some((n) => n.length >= 2 && low.includes(n.toLowerCase()))).map((b) => b.id);
      const snap = worldSnapshot(mentioned.slice(0, 8));
      const history: HistoryTurn[] = [];
      for (const m of msgsRef.current) {
        if (m.kind === 'user') history.push({ role: 'user', content: m.text, focusId: m.focusId });
        else if (m.kind === 'bot') history.push({ role: 'assistant', content: m.resp.reply, focusId: m.resp.resolvedBodyId ?? m.resp.sceneStamp.focusId });
      }
      // 最後一則 user 訊息就是這次的問題，不重複放進歷史
      if (!auto && history[history.length - 1]?.role === 'user') history.pop();
      const formalOpen = formalRef.current;
      const r = await askTutor(question, sceneForTutor(snap), history, { signal: ctrl.signal, useModel, formalOpen });
      if (ctrl.signal.aborted) return;
      setBusy(false);
      if (r.ok) {
        push({ id: nextId(), kind: 'bot', resp: r.data, question, auto });
        // 這一題若因模型逾時或不可用而降級，立刻更新狀態列（不要停在舊的「就緒」）
        if (r.data.model.fallback && r.data.model.fallbackReason === 'timeout') degradedRef.current = true;
        if (r.data.model.fallback && (r.data.model.fallbackReason === 'timeout' || r.data.model.fallbackReason === 'unavailable' || r.data.model.fallbackReason === 'warming')) pollRef.current?.();
        return;
      }
      if (r.kind === 'aborted') return;
      pollRef.current?.();
      setStatus('offline');
      const off = offlineAnswer(question, snap, edu, FAIL_REASON[r.kind] ?? r.kind, env.bodyName);
      // 後端離線時由面板自己擋：不代答尚未交卷的正式評量題
      push({ id: nextId(), kind: 'bot', resp: formalOpen && isFormalAnswerRequest(question, formalOpen.prompt) ? { ...off, reply: formalRefusal(formalOpen), status: 'refused', facts: [], passages: [], usedIds: [], suggestions: [] } : off, question, auto });
    },
    [edu, env, push, useModel],
  );

  const startQuiz = useCallback(
    async (req: { moduleId?: string; templateId?: string; variant?: boolean }): Promise<void> => {
      setTab('quiz');
      setQuizBusy(true);
      setQuizError('');
      const snap = worldSnapshot();
      const exclude = qs && !req.templateId ? [qs.quiz.templateId] : [];
      const r = await fetchQuiz({ scene: sceneForTutor(snap), level, exclude, ...(req.moduleId ? { moduleId: req.moduleId } : {}), ...(req.templateId ? { templateId: req.templateId } : {}), ...(req.variant ? { variant: true } : {}) });
      setQuizBusy(false);
      if (!r.ok) {
        setQuizError(`無法出題：${FAIL_REASON[r.kind] ?? r.kind}。出題與批改需要本機後端（答案不放在瀏覽器裡）。`);
        return;
      }
      setQs({ quiz: r.data, attempt: 1, hints: [], last: null, done: false, eventIdAtIssue: snap.event?.id ?? null });
      setAnswer('');
    },
    [level, qs],
  );

  /** 等事件舞台把新參數的模擬追上目前時間（最多 8 秒），再讀結果。 */
  const waitSynced = useCallback(async (): Promise<void> => {
    if (!useWorldEvent.getState().active) return;
    for (let i = 0; i < 32; i += 1) {
      await new Promise((r) => setTimeout(r, 250));
      if (useWorldEvent.getState().live?.synced) return;
    }
  }, []);

  const runAction = useCallback(
    async (a: Action, followUp: string | null): Promise<void> => {
      if (a.type === 'quiz') return startQuiz(a.templateId ? { templateId: a.templateId } : a.moduleId ? { moduleId: a.moduleId } : {});
      if (a.type === 'formal') {
        setFormalModule(a.moduleId ?? worldSnapshot().moduleId ?? 'M5');
        setTab('quiz');
        return;
      }
      if (a.type === 'review') return setTab('progress');
      const tripBefore = lastTripId();
      const res = execute(a, env);
      push({ id: nextId(), kind: 'result', ok: res.ok, text: res.message, undo: res.undo ?? null, undone: false });
      if (res.ok && res.flight) trackFlight(res.flight.targetId, res.flight.targetName, tripBefore);
      if (!res.ok) return;
      if (a.type === 'compare' || a.type === 'showRun' || a.type === 'restore' || a.type === 'eventParam') {
        setBusy(true);
        await waitSynced();
        if (a.type === 'compare') return ask(followUp ?? '這次對照的兩個情境，結果有什麼差別？', followUp === null);
      }
      if (followUp) {
        setBusy(true);
        await new Promise((r) => setTimeout(r, 400));
        return ask(followUp);
      }
      setBusy(false);
    },
    [ask, env, push, startQuiz, waitSynced],
  );

  const propose = useCallback(
    (raw: unknown, followUp: string | null): boolean => {
      const a = parseAction(raw, env);
      if (typeof a === 'string') {
        push({ id: nextId(), kind: 'note', text: `這個操作不能執行：${a}。世界狀態沒有改變。` });
        return false;
      }
      if (needsConfirm(a)) push({ id: nextId(), kind: 'preview', action: a, lines: previewAction(a), followUp, state: 'pending' });
      else void runAction(a, followUp);
      return true;
    },
    [env, push, runAction],
  );

  // 多步驟計畫：同時間只有一份有效；新的計畫會取消舊的
  const planRef = useRef<PlanRun | null>(null);
  const startPlan = useCallback(
    (steps: ConstructorParameters<typeof PlanRun>[0], originId: string): void => {
      planRef.current?.cancel();
      const flight = (bodyId: string, go: () => void) =>
        new Promise<{ trip: Trip | null; next?: string }>((resolve) => {
          const after = lastTripId();
          go();
          whenTripEnds({ bodyId, name: env.bodyName(bodyId) }, after, (trip, next) => resolve({ trip, ...(next ? { next } : {}) }));
        });
      const run = new PlanRun(steps, { bodyId: originId, view: captureView() }, {
        fly: (s) => flight(s.bodyId, () => focusBody(s.bodyId)),
        back: (view, id) => flight(id, () => returnTo(view, id)),
        ask: (question) => ask(question),
        onChange: () => setMsgs((l) => [...l]),
      });
      planRef.current = run;
      push({ id: nextId(), kind: 'plan', run });
    },
    [ask, env, push],
  );
  useEffect(() => planRef.current?.sceneChanged(focusId), [focusId]);
  useEffect(() => () => planRef.current?.cancel(), []);

  const send = useCallback(
    (raw: string): void => {
      const q = raw.trim();
      if (!q || busy) return;
      setTab('chat');
      push({ id: nextId(), kind: 'user', text: q, focusId: useAppStore.getState().focusId });
      setText('');
      const ev = useWorldEvent.getState();
      const before = worldSnapshot();
      const ctx = { bodies: bodyNames(), hasEvent: ev.startJdTdb !== null, hasComparison: ev.comparison !== null, bzNt: ev.params.bzNt, focusId: before.focusId, parentId: before.parentId };
      const steps = parsePlan(q, { ...ctx, nameOf: env.bodyName, parentOf: (id) => worldApi()?.provider.listBodies().find((b) => b.id === id)?.parentId ?? null });
      if (steps) {
        startPlan(steps, before.focusId);
        return;
      }
      const intent = parseIntent(q, ctx);
      if (intent?.askFirst) {
        // 先依「提問當下」的場景回答，再執行操作
        void ask(q).then(() => void propose(intent.action, null));
        return;
      }
      if (intent) {
        const ok = propose(intent.action, intent.alsoAsk ? q : null);
        if (ok || !intent.alsoAsk) return;
      }
      void ask(q);
    },
    [ask, busy, env, propose, push, startPlan],
  );

  const onSubmit = (e: FormEvent): void => {
    e.preventDefault();
    send(text);
  };

  const submitQuiz = async (value: string): Promise<void> => {
    if (!qs || qs.done || quizBusy || !value.trim()) return;
    setQuizBusy(true);
    setQuizError('');
    const r = await gradeQuiz(qs.quiz.token, value, qs.attempt, newSubmissionId());
    setQuizBusy(false);
    if (!r.ok) {
      setQuizError(`無法批改：${FAIL_REASON[r.kind] ?? r.kind}。你的答案還在，可以稍後再送出。`);
      return;
    }
    const g = r.data;
    if (g.result === 'unparseable') {
      setQs({ ...qs, last: g });
      return;
    }
    const hints = g.hint && !qs.hints.includes(g.hint) ? [...qs.hints, g.hint] : qs.hints;
    const done = g.result === 'correct' || g.reveal;
    if (!g.duplicate) setAttempts(recordAttempt({ submissionId: g.submissionId, templateId: g.templateId, moduleId: g.moduleId, conceptId: g.conceptId, title: qs.quiz.title, result: g.result, attempt: qs.attempt, hintsSeen: qs.hints.length, revealed: g.reveal && g.result !== 'correct', atIso: new Date().toISOString() }));
    setQs({ ...qs, attempt: qs.attempt + 1, hints, last: g, done });
    if (!done) setAnswer('');
  };

  const mastery = useMemo(() => masteryByConcept(attempts), [attempts]);
  const wrong = useMemo(() => wrongBook(attempts), [attempts]);
  const recommend = useMemo(() => nextRecommendation(attempts), [attempts]);
  const lastBotId = useMemo(() => [...msgs].reverse().find((m) => m.kind === 'bot')?.id ?? -1, [msgs]);
  const openWrong = wrong.filter((w) => !w.corrected).length;

  if (!open) return null;

  const statusText = status === null ? '檢查後端…' : status === 'offline' ? '後端離線：離線模式（只讀場景狀態與本機教材）' : status.modelConfigured ? `本機模型 ${status.modelName}：${MODEL_STATE[status.modelState] ?? status.modelState}` : '規則式回答（未設定本機模型）';
  const staleKind = (r: AskResponse): Staleness => staleness(r.sceneStamp, { jdTdb: simDayJdTdb, focusId, page, eventId });

  return (
    <aside className="as-dock" aria-label="學習助教" data-testid="assistant-dock">
      <header className="as-head">
        <strong>學習助教</strong>
        <span className="as-status" data-testid="assistant-status" data-state={status === null ? 'checking' : status === 'offline' ? 'offline' : status.modelState}>{statusText}</span>
        <button type="button" className="as-x" onClick={onClose} aria-label="收合助教" data-testid="assistant-close">×</button>
      </header>
      <div className="as-tabs" role="tablist" aria-label="助教功能">
        {(['chat', 'quiz', 'progress'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`assistant-tab-${t}`}>
            {t === 'chat' ? '問答' : t === 'quiz' ? '練習' : `進度${openWrong > 0 ? `（${openWrong}）` : ''}`}
          </button>
        ))}
      </div>

      {tab === 'chat' && (
        <>
          <div className="as-log" ref={logRef} role="log" aria-live="polite" aria-label="對話紀錄" tabIndex={0}>
            {msgs.length === 0 && (
              <div className="as-empty">
                <p>我會讀取你現在看到的場景（時間、觀察對象、進行中的日地事件與模型）再回答，並標出依據。可以問我，也可以請我操作：</p>
                <div className="as-chips">
                  {STARTERS.map((s) => (
                    <button key={s} type="button" onClick={() => send(s)}>{s}</button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m) => {
              if (m.kind === 'user') return <div key={m.id} className="as-msg as-user" data-testid="assistant-msg" data-role="user">{m.text}</div>;
              if (m.kind === 'note') return <div key={m.id} className="as-msg as-note" data-testid="assistant-msg" data-role="note">{m.text}</div>;
              if (m.kind === 'result')
                return (
                  <div key={m.id} className={`as-msg as-result${m.ok ? '' : ' as-fail'}`} data-testid="assistant-msg" data-role="result" data-ok={m.ok}>
                    <span className="as-tag">{m.ok ? '已執行（讀回世界狀態）' : '未執行'}</span>
                    {m.text}
                    {m.undo && !m.undone && (
                      <button
                        type="button"
                        className="as-undo"
                        data-testid="assistant-undo"
                        onClick={() => {
                          m.undo?.run();
                          m.undone = true;
                          push({ id: nextId(), kind: 'note', text: `已復原：${m.undo?.label ?? ''}。` });
                        }}
                      >
                        復原：{m.undo.label}
                      </button>
                    )}
                  </div>
                );
              if (m.kind === 'plan')
                return <PlanCard key={m.id} run={m.run} busy={busy} onUndo={() => { returnTo(m.run.origin.view, m.run.origin.bodyId); push({ id: nextId(), kind: 'note', text: `正在返回出發前的位置（${env.bodyName(m.run.origin.bodyId)}）；世界時間不會重設。` }); }} />;
              if (m.kind === 'preview')
                return (
                  <div key={m.id} className="as-msg as-preview" data-testid="assistant-msg" data-role="preview" data-state={m.state}>
                    <span className="as-tag">執行前預覽</span>
                    <strong>{describeAction(m.action, env)}</strong>
                    <ul>{m.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                    {m.state === 'pending' ? (
                      <div className="as-row">
                        <button
                          type="button"
                          className="as-primary"
                          data-testid="assistant-confirm"
                          onClick={() => {
                            if (!previewStillValid(m.validFocusId, worldSnapshot().focusId)) {
                              // 預覽建立之後使用者自己改看了別的天體：這一步已失效，不執行
                              m.state = 'cancelled';
                              push({ id: nextId(), kind: 'note', text: '這個步驟已失效：預覽建立之後你改看了別的天體，所以沒有執行，畫面留在你現在看的地方。需要的話請再說一次。' });
                              return;
                            }
                            m.state = 'done';
                            setMsgs((x) => [...x]);
                            void runAction(m.action, m.followUp);
                          }}
                        >
                          確認執行
                        </button>
                        <button
                          type="button"
                          data-testid="assistant-cancel"
                          onClick={() => {
                            m.state = 'cancelled';
                            push({ id: nextId(), kind: 'note', text: '已取消，世界狀態沒有改變。' });
                          }}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <em>{m.state === 'done' ? '已確認' : '已取消'}</em>
                    )}
                  </div>
                );
              const r = m.resp;
              const sk = staleKind(r);
              const stale = sk === 'scene';
              const used = r.facts.filter((f) => r.usedIds.includes(f.id));
              const shown = used.length > 0 ? used : r.facts.slice(0, 4);
              const sugg = m.id === lastBotId && !stale ? [...r.clarifyOptions, ...r.suggestions] : [];
              return (
                <div key={m.id} className="as-msg as-bot" data-testid="assistant-msg" data-role="bot" data-mode={r.mode} data-status={r.status} data-stale={stale} data-auto={m.auto}>
                  <div className="as-meta">
                    <span className="as-tag" data-testid="assistant-mode">{r.mode === 'llm' ? `本機模型 ${r.model.model}` : r.mode === 'offline' ? '離線模式' : '規則式（未經語言模型）'}</span>
                    {STATUS_LABEL[r.status] && <span className="as-tag as-warn">{STATUS_LABEL[r.status]}</span>}
                    {r.model.fallback && r.mode !== 'llm' && r.model.fallbackReason && <span className="as-tag as-warn">{MODEL_SKIP[r.model.fallbackReason] ?? `模型未用：${r.model.fallbackReason}`}</span>}
                    {r.latencyMs > 0 && <span className="as-dim">{(r.latencyMs / 1000).toFixed(1)} 秒</span>}
                  </div>
                  {m.auto && <div className="as-dim">（執行對照後自動讀取結果）</div>}
                  {stale && (
                    <div className="as-stale" data-testid="assistant-stale">
                      場景已改變：這則回答依據的是先前的場景（當時觀察對象：{env.bodyName(r.sceneStamp.focusId)}
                      {r.sceneStamp.page !== 'world' ? `，頁面：${r.sceneStamp.page}` : ''}）。
                    </div>
                  )}
                  {sk === 'date' && r.facts.length > 0 && (
                    <div className="as-stale" data-testid="assistant-stale-date">
                      模擬日期已改變：這則回答的位置與距離是 {jdLabel(r.sceneStamp.jdTdb)} 當時的數值，現在的日期不同，請重新發問。
                    </div>
                  )}
                  <div className="as-reply" data-testid="assistant-reply">{r.reply}</div>
                  {(shown.length > 0 || r.passages.length > 0) && (
                    <details className="as-facts" data-testid="assistant-facts">
                      <summary>依據（{shown.length} 項事實{r.passages.length > 0 ? `、${r.passages.length} 段教材` : ''}）</summary>
                      <ul>
                        {shown.map((f) => (
                          <li key={f.id} data-kind={f.kind}>
                            <span className={`as-kind as-kind-${f.kind}`}>{f.kindLabel}</span> <b>{f.label}</b>：{f.text}
                            {f.sourceId && <SourceTag id={f.sourceId} edu={edu} />}
                          </li>
                        ))}
                        {r.passages.map((p) => (
                          <li key={p.id} data-kind="passage">
                            <span className="as-kind as-kind-concept">教材</span> <b>{p.title}</b>：{p.text}
                            {p.url && <span className="as-src">〔<a href={p.url} target="_blank" rel="noreferrer noopener">來源</a>〕</span>}
                            {p.sourceIds.map((sid) => <SourceTag key={sid} id={sid} edu={edu} />)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {r.limits.length > 0 && <ul className="as-limits">{r.limits.map((l) => <li key={l}>{l}</li>)}</ul>}
                  {sugg.length > 0 && (
                    <div className="as-chips" data-testid="assistant-suggestions">
                      {sugg.map((raw, i) => {
                        const a = parseAction(raw, env);
                        if (typeof a === 'string') return null;
                        const label = typeof (raw as { label?: unknown }).label === 'string' ? (raw as { label: string }).label : describeAction(a, env);
                        const clarify = i < r.clarifyOptions.length;
                        return (
                          <button key={`${a.type}-${i}`} type="button" data-testid="assistant-suggestion" data-type={a.type} disabled={busy} onClick={() => (clarify && a.type === 'focus' ? void ask(`${m.question}（我指的是${env.bodyName(a.bodyId)}）`) : void propose(a, null))}>
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
            {busy && <div className="as-msg as-note" role="status" data-testid="assistant-busy">讀取場景並整理回答中…</div>}
          </div>
          <form className="as-form" onSubmit={onSubmit}>
            <label className="as-sr" htmlFor="as-input">向助教提問或請它操作</label>
            <textarea
              id="as-input"
              ref={inputRef}
              rows={2}
              maxLength={600}
              value={text}
              placeholder="問目前場景的問題，或說「飛到月球」「只把 Bz 改成北向做對照」"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(text);
                }
              }}
              data-testid="assistant-input"
            />
            <button type="submit" className="as-primary" disabled={busy || !text.trim()} data-testid="assistant-send">送出</button>
          </form>
          <label className="as-opt">
            <input type="checkbox" checked={useModel} onChange={(e) => setUseModel(e.target.checked)} data-testid="assistant-use-model" /> 使用本機語言模型整理回答（關閉則只用規則式；兩者都只依據列出的事實）
          </label>
        </>
      )}

      {tab === 'quiz' && (
        <div className="as-pane" data-testid="assistant-quiz">
          <div className="as-row">
            <button type="button" className="as-primary" disabled={quizBusy} onClick={() => void startQuiz({})} data-testid="quiz-from-scene">依目前場景出題</button>
            <label className="as-sr" htmlFor="as-mod">指定模組</label>
            <select
              id="as-mod"
              value=""
              onChange={(e) => {
                if (e.target.value) void startQuiz({ moduleId: e.target.value });
              }}
              data-testid="quiz-module"
            >
              <option value="">指定模組出題…</option>
              {MODULES.map((id) => <option key={id} value={id}>{id}{edu ? ` ${edu.modules.find((x) => x.id === id)?.title ?? ''}` : ''}</option>)}
            </select>
          </div>
          <p className="as-dim">練習題（非正式評量）：題目依場景或種子產生，由後端批改；答案與解析不在瀏覽器裡，答對或用完提示後才顯示。正式評量在下方或「課程」頁，兩處共用同一份成績。</p>
          {formalModule === null && (
            <div className="as-row">
              <button type="button" onClick={() => setFormalModule(worldSnapshot().moduleId ?? 'M5')} data-testid="formal-open">進入正式評量（教師題庫批改）</button>
            </div>
          )}
          {quizError && <p className="as-stale" role="alert" data-testid="quiz-error">{quizError}</p>}
          {qs && (
            <section className="as-quiz" data-testid="quiz-card" data-template={qs.quiz.templateId} data-done={qs.done} data-attempt={qs.attempt}>
              <div className="as-meta">
                <span className="as-tag">{qs.quiz.moduleId}</span>
                <span className="as-tag" data-testid="quiz-origin">{qs.quiz.variant ? '變式題（數字與原實驗不同）' : qs.quiz.sceneBased ? '取材自建題時的場景' : '獨立題目'}</span>
                {qs.quiz.sceneBased && qs.eventIdAtIssue !== null && qs.eventIdAtIssue !== eventId && <span className="as-tag as-warn">出題後情境已改變（以出題當時為準）</span>}
              </div>
              <h3>{qs.quiz.title}</h3>
              <p className="as-reply" data-testid="quiz-prompt">{qs.quiz.prompt}</p>
              {qs.quiz.kind === 'choice' ? (
                <div className="as-options" role="group" aria-label="選項">
                  {qs.quiz.options.map((o, i) => (
                    <button key={o} type="button" disabled={qs.done || quizBusy} onClick={() => void submitQuiz(String(i))} data-testid="quiz-option">
                      {String.fromCharCode(65 + i)}. {o}
                    </button>
                  ))}
                </div>
              ) : (
                <form
                  className="as-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitQuiz(answer);
                  }}
                >
                  <label className="as-sr" htmlFor="as-answer">你的答案</label>
                  <input id="as-answer" value={answer} maxLength={200} disabled={qs.done} onChange={(e) => setAnswer(e.target.value)} placeholder={qs.quiz.unit ? `數值與單位，例如 12.3 ${qs.quiz.unit}` : '數值'} data-testid="quiz-answer" autoComplete="off" />
                  <button type="submit" className="as-primary" disabled={qs.done || quizBusy || !answer.trim()} data-testid="quiz-submit">送出</button>
                </form>
              )}
              {qs.last && (
                <div className={`as-feedback as-fb-${qs.last.result}`} role="status" data-testid="quiz-feedback" data-result={qs.last.result}>
                  <b>{GRADE_LABEL[qs.last.result]}</b>　{qs.last.feedback}
                </div>
              )}
              {qs.hints.length > 0 && <ol className="as-hints" data-testid="quiz-hints">{qs.hints.map((h) => <li key={h} data-testid="quiz-hint">{h}</li>)}</ol>}
              {qs.last?.reveal && (
                <div className="as-explain" data-testid="quiz-explanation">
                  {qs.last.correctText && <p><b>參考答案：</b>{qs.last.correctText}</p>}
                  {qs.last.explanation && <p>{qs.last.explanation}</p>}
                  {qs.quiz.sourceIds.map((sid) => <SourceTag key={sid} id={sid} edu={edu} />)}
                </div>
              )}
              <div className="as-row">
                {!qs.done && qs.quiz.page && qs.quiz.page !== page && <button type="button" onClick={() => void propose({ type: 'openPage', page: qs.quiz.page }, null)} data-testid="quiz-go-phenomenon">回到現象看一次</button>}
                {qs.done && <button type="button" onClick={() => void startQuiz({ templateId: qs.quiz.templateId, variant: true })} data-testid="quiz-variant">同概念換數字再練一題</button>}
                {qs.done && <button type="button" className="as-primary" onClick={() => void startQuiz({})} data-testid="quiz-next">下一題</button>}
              </div>
            </section>
          )}
        </div>
      )}

      {formalModule !== null && (
        <div className="as-pane as-formal-pane" hidden={tab !== 'quiz'} data-testid="formal-pane">
          <FormalAssessment
            key={formalModule}
            moduleHint={formalModule}
            onOpenChange={onFormalOpen}
            onPractice={(m) => void startQuiz({ moduleId: m })}
            onOpenLab={(m) => { const pg = MODULE_PAGE[m]; if (pg) void runAction({ type: 'openPage', page: pg }, null); }}
          />
        </div>
      )}

      {tab === 'progress' && (
        <div className="as-pane" data-testid="assistant-progress">
          {attempts.length === 0 ? (
            <p>還沒有練習紀錄。到「練習」分頁出一題，作答結果會記在這台裝置上（不上傳）。</p>
          ) : (
            <>
              {recommend && (
                <p className="as-recommend" data-testid="progress-recommend">
                  建議下一步：<b>{recommend.title}</b>（{recommend.reason}）
                  <button type="button" className="as-primary" onClick={() => void startQuiz({ templateId: recommend.templateId, variant: true })} data-testid="progress-practice">練這題</button>
                </p>
              )}
              <h3>概念掌握度</h3>
              <ul className="as-mastery" data-testid="progress-mastery">
                {mastery.map((c) => (
                  <li key={c.conceptId} data-concept={c.conceptId} data-mastery={c.mastery.toFixed(2)}>
                    <span className="as-tag">{c.moduleId}</span> {c.title}
                    <span className="as-bar" role="img" aria-label={`掌握度 ${Math.round(c.mastery * 100)}%`}><i style={{ width: `${Math.round(c.mastery * 100)}%` }} /></span>
                    <span className="as-dim">{Math.round(c.mastery * 100)}%（{c.correct}/{c.tries} 題答對）</span>
                  </li>
                ))}
              </ul>
              <h3>錯題本</h3>
              {wrong.length === 0 ? (
                <p>目前沒有答錯的題目。</p>
              ) : (
                <ul className="as-wrong" data-testid="progress-wrong">
                  {wrong.map((w) => (
                    <li key={w.templateId} data-template={w.templateId} data-corrected={w.corrected}>
                      <span className="as-tag">{w.moduleId}</span> {w.title}　<span className="as-dim">答錯 {w.wrongCount} 次{w.corrected ? '，已訂正' : ''}</span>{' '}
                      <button type="button" onClick={() => void startQuiz({ templateId: w.templateId, variant: true })} data-testid="progress-retry">重練</button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="as-row">
                <button type="button" onClick={() => void propose({ type: 'openPage', page: 'courses' }, null)}>到課程頁做正式評量</button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('清除這台裝置上的全部練習紀錄？')) {
                      clearAttempts();
                      setAttempts([]);
                    }
                  }}
                  data-testid="progress-clear"
                >
                  清除紀錄
                </button>
              </div>
            </>
          )}
          <p className="as-dim">助教改實驗參數時的允許範圍：{Object.values(EVENT_PARAM_LIMITS).map((l) => `${l.label} ${l.min}–${l.max} ${l.unit}`).join('；')}。</p>
        </div>
      )}
    </aside>
  );
}
