import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { buildChatContext, newChatRequestId, prepareChatRequest, trimHistory } from '../app/sceneContext';
import { useAppStore } from '../app/store';
import type {
  AiProviderStatus,
  AiStatusResponse,
  AnswerStatus,
  ChatKind,
  ChatRequest,
  ChatResponse,
  ChatResult,
  ChatTurn,
  EvidenceType,
  LlmProvider,
  SourceKind,
  SourceRef,
} from '../contracts/api';
import { parseCommand, type Command } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { fetchAiStatus } from '../services/api';
import { describeCommand, type CommandExecutor, type ToolStatus } from './flightAdapter';
import { stopSceneKeys } from './keys';
import { safeHttpUrl } from './search';

export type ChatFn = (req: ChatRequest, signal?: AbortSignal) => Promise<ChatResponse | ChatResult | null>;

type Item =
  | { kind: 'user'; id: number; text: string }
  | {
      kind: 'assistant';
      id: number;
      text: string;
      chatKind: ChatKind;
      answerStatus?: AnswerStatus;
      sources: SourceRef[];
      engine: string;
      engineProvider?: LlmProvider;
      fallback?: string;
      suggested: Command[];
    }
  | { kind: 'tool'; id: number; command: Command; status: ToolStatus; message: string }
  | { kind: 'error'; id: number; text: string };

interface Props {
  provider: EphemerisProvider;
  chat: ChatFn;
  executor: CommandExecutor;
}

const SUGGESTIONS = ['火星有多大？', '帶我去火星', '切換為真實尺度'];
const MAX_ITEMS = 60;

const KIND_LABEL: Record<ChatKind, string> = { chat: '一般回答', science: '科學資料', action: '場景操作', error: '錯誤' };
const ANSWER_STATUS_LABEL: Record<AnswerStatus, string> = {
  answered: '有資料支持',
  'insufficient-evidence': '資料不足',
  'out-of-scope': '超出天文範圍',
  refused: '無法回答',
  error: '服務錯誤',
};
const EVIDENCE_LABEL: Record<EvidenceType, string> = {
  measured: '實測',
  catalog: '目錄資料',
  derived: '推導',
  definition: '定義',
  explanation: '科普說明',
};
const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  'knowledge-base': '知識庫',
  'official-api': '官方 API',
  catalog: '目錄',
  computation: '計算',
};
const PROVIDER_LABEL = { gemini: 'Gemini', ollama: 'Ollama', rules: '規則式' } as const;
const ERROR_TEXT: Readonly<Record<string, string>> = {
  timeout: 'AI 回應逾時，請稍後重試。',
  'rate-limited': '服務目前請求過多，請稍後重試。',
  'quota-exceeded': 'AI 服務額度已用完。',
  unavailable: 'AI 服務離線或目前無法連線。',
  'invalid-request': '請求格式不符，請檢查問題內容後重試。',
  'payload-too-large': '對話內容超過服務可接受的大小。',
  internal: 'AI 服務發生錯誤，請稍後重試。',
  'invalid-response': '模型回應格式錯誤。',
};
const DISABLED_REASON: Record<NonNullable<AiProviderStatus['reason']>, string> = {
  'cloud-disabled': '後端未啟用雲端',
  'missing-api-key': '未設定金鑰',
  'no-base-url': '未設定服務網址',
};
const FALLBACK_REASON: Record<string, string> = {
  'cloud-disabled': '雲端 AI 未啟用',
  'missing-api-key': '未設定雲端金鑰',
  'no-base-url': '未設定服務網址',
  unavailable: '服務連線失敗',
  timeout: '回應逾時',
  'rate-limited': '請求過多',
  'quota-exceeded': '額度用盡',
  'invalid-response': '模型回應格式錯誤',
};

const isRuleBased = (engine: string, provider?: string): boolean =>
  provider === 'rules' || engine.startsWith('mock') || engine.includes('rules');

const STATUS_TEXT: Record<ToolStatus, string> = {
  running: '⏳ 執行中',
  succeeded: '✔ 已完成',
  failed: '✖ 失敗',
  cancelled: '⊘ 已取消',
  mock: '◐ Mock（非真實操作結果）',
};

function sanitizeResponse(response: ChatResponse): ChatResponse {
  const inert =
    (response.answerStatus !== undefined && response.answerStatus !== 'answered') ||
    response.error !== undefined ||
    response.kind === 'error';
  const commands = (values: unknown): Command[] =>
    inert ? [] : Array.isArray(values) ? values.map(parseCommand).filter((value): value is Command => value !== null) : [];
  return {
    ...response,
    commands: commands(response.commands),
    suggestedCommands: commands(response.suggestedCommands),
  };
}

function asResult(output: ChatResponse | ChatResult | null): ChatResult {
  if (output && 'ok' in output) {
    if (!output.ok) return output;
    const data = sanitizeResponse(output.data);
    if (data.answerStatus === 'error' || data.error) {
      return {
        ok: false,
        kind: 'backend',
        status: output.data.error ? 200 : undefined,
        code: data.error?.code ?? 'internal',
        retryable: data.error?.retryable ?? false,
        ...(data.error ? { error: data.error } : {}),
        data,
      };
    }
    return { ok: true, data };
  }
  if (!output) return { ok: false, kind: 'offline', code: 'unavailable', retryable: true };
  const data = sanitizeResponse(output);
  if (data.answerStatus === 'error' || data.error) {
    return {
      ok: false,
      kind: 'backend',
      code: data.error?.code ?? 'internal',
      retryable: data.error?.retryable ?? false,
      ...(data.error ? { error: data.error } : {}),
      data,
    };
  }
  return { ok: true, data };
}

function statusLabel(status: AiProviderStatus): string {
  if (!status.configured) return status.reason ? DISABLED_REASON[status.reason] : '設定不完整';
  if (!status.enabled) return status.reason ? DISABLED_REASON[status.reason] : '未啟用';
  if (status.health === 'down') return status.lastError ? ERROR_TEXT[status.lastError] ?? '最近呼叫失敗' : '最近呼叫失敗';
  if (status.health === 'ok') return '最近呼叫成功';
  return '已設定；尚未確認連線';
}

function responseEngine(response: ChatResponse): string {
  return response.model ? `${PROVIDER_LABEL[response.model.provider]} · ${response.model.model}` : response.engine;
}

/**
 * AI 助手 UI。服務狀態僅呈現後端回報；資料不足與降級狀態明確標示。
 * 指令沿用既有 executor，飛行完成仍只由場景的 arrived 事件判定。
 */
export function AiPanel({ provider, chat, executor }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [requestPending, setRequestPending] = useState(false);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [allowCloud, setAllowCloud] = useState(false);
  const idRef = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const statusAbortRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const busyRef = useRef(false);
  const historyRef = useRef<ChatTurn[]>([]);
  const nextId = () => ++idRef.current;

  const refreshAiStatus = useCallback(async () => {
    statusAbortRef.current?.abort();
    const ctrl = new AbortController();
    statusAbortRef.current = ctrl;
    setStatusLoading(true);
    try {
      const value = await fetchAiStatus(ctrl.signal);
      if (mounted.current && !ctrl.signal.aborted && statusAbortRef.current === ctrl) {
        setStatus(value);
        if (!value?.cloudEnabled) setAllowCloud(false);
      }
    } finally {
      if (statusAbortRef.current === ctrl) {
        statusAbortRef.current = null;
        if (mounted.current) setStatusLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refreshAiStatus();
    return () => {
      mounted.current = false;
      statusAbortRef.current?.abort();
      abortRef.current?.abort();
    };
  }, [refreshAiStatus]);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items]);

  const push = (item: Item) => {
    if (mounted.current) setItems((xs) => [...xs, item].slice(-MAX_ITEMS));
  };
  const patchTool = (id: number, toolStatus: ToolStatus, message: string) =>
    setItems((xs) => xs.map((x) => (x.kind === 'tool' && x.id === id ? { ...x, status: toolStatus, message } : x)));

  const run = async (command: Command) => {
    const id = nextId();
    push({ kind: 'tool', id, command, status: 'running', message: '' });
    try {
      const result = await executor(command);
      if (mounted.current) patchTool(id, result.status, result.message);
    } catch {
      if (mounted.current) patchTool(id, 'failed', '執行時發生錯誤');
    }
  };

  const ask = async (text: string) => {
    const message = text.trim();
    if (!message || busyRef.current) return;
    const allowCloudForRequest = allowCloud;
    setAllowCloud(false);
    busyRef.current = true;
    setBusy(true);
    push({ kind: 'user', id: nextId(), text: message });

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRequestPending(true);
    let statusRefreshStarted = false;
    try {
      const appState = useAppStore.getState();
      const prepared = prepareChatRequest({
        message,
        context: buildChatContext(appState, provider),
        history: historyRef.current,
        requestId: newChatRequestId(),
        allowCloud: allowCloudForRequest,
      });
      if (!prepared.ok) {
        const textByCode = {
          'empty-message': '請輸入問題。',
          'message-too-long': `問題過長（最多 ${'max' in prepared.issue ? prepared.issue.max : 0} 個字元）。`,
          'request-too-large': '對話內容過大，請重新開始一段較短的對話。',
        } as const;
        push({ kind: 'error', id: nextId(), text: textByCode[prepared.issue.code] });
        return;
      }

      const output = await chat(prepared.request, ctrl.signal);
      if (mounted.current) {
        void refreshAiStatus();
        statusRefreshStarted = true;
      }
      const result = asResult(output);
      if (!mounted.current) return;
      if (ctrl.signal.aborted || (!result.ok && result.kind === 'aborted')) {
        push({ kind: 'error', id: nextId(), text: '已停止等待；同步後端可能仍會完成目前的模型呼叫。' });
        return;
      }
      if (!result.ok) {
        const detail =
          result.kind === 'offline' || result.status === 503
            ? ERROR_TEXT.unavailable
            : result.error?.code
              ? ERROR_TEXT[result.error.code]
              : result.code
                ? ERROR_TEXT[result.code]
                : null;
        const retry = result.retryable ? ' 可以稍後重試。' : '';
        push({
          kind: 'error',
          id: nextId(),
          text: `${detail ?? 'AI 服務離線或發生錯誤，未執行任何指令。'}${retry}`,
        });
        if (result.data) {
          push({
            kind: 'assistant',
            id: nextId(),
            text: result.data.reply,
            chatKind: result.data.kind ?? 'error',
            answerStatus: result.data.answerStatus,
            sources: result.data.sources,
            engine: responseEngine(result.data),
            ...(result.data.model ? { engineProvider: result.data.model.provider } : {}),
            suggested: [],
          });
        }
        return;
      }

      const response = result.data;
      const engine = responseEngine(response);
      push({
        kind: 'assistant',
        id: nextId(),
        text: response.reply,
        chatKind: response.kind ?? 'chat',
        answerStatus: response.answerStatus,
        sources: response.sources,
        engine,
        ...(response.model ? { engineProvider: response.model.provider } : {}),
        ...(response.model?.fallback
          ? { fallback: response.model.fallbackReason ? FALLBACK_REASON[response.model.fallbackReason] ?? '已切換備援服務' : '已切換備援服務' }
          : {}),
        suggested: response.suggestedCommands ?? [],
      });
      historyRef.current = trimHistory([
        ...historyRef.current,
        { role: 'user', content: prepared.request.message },
        { role: 'assistant', content: response.reply },
      ]);
      setRequestPending(false);
      abortRef.current = null;
      for (const command of response.commands) await run(command);
    } catch {
      if (mounted.current) push({ kind: 'error', id: nextId(), text: 'AI 服務離線或發生錯誤，未執行任何指令。' });
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      if (mounted.current) {
        if (!statusRefreshStarted) void refreshAiStatus();
        setRequestPending(false);
        setBusy(false);
      }
      busyRef.current = false;
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = input;
    setInput('');
    void ask(value);
  };

  return (
    <section aria-labelledby="ui-ai-h" className="ui-ai">
      <h2 id="ui-ai-h">AI 助手</h2>
      <section className="ui-ai-status" aria-label="AI 服務狀態" data-testid="ai-status">
        <h3>服務狀態</h3>
        {statusLoading ? (
          <p role="status">正在讀取後端回報…</p>
        ) : status ? (
          <>
            <ul>
              {status.providers.map((item, index) => (
                <li key={`${item.provider}-${item.model}-${index}`} data-provider={item.provider}>
                  {PROVIDER_LABEL[item.provider]}（{item.model}）：{statusLabel(item)}
                </li>
              ))}
            </ul>
            <p>知識庫：{status.knowledgeBase}；檢索：{status.retriever}</p>
            <p>{status.cloudEnabled ? '後端已允許雲端服務；每次請求仍由下方選項限制。' : '雲端 AI 由後端關閉，前端無法將它開啟。'}</p>
          </>
        ) : (
          <p role="status">尚未取得後端 AI 狀態；目前無法確認模型、知識庫或檢索服務是否可用。</p>
        )}
        <label className="ui-cloud-choice">
          <input
            type="checkbox"
            checked={allowCloud}
            disabled={!status?.cloudEnabled || statusLoading || busy}
            onChange={(event) => setAllowCloud(event.currentTarget.checked)}
            data-testid="ai-allow-cloud"
          />
          本次允許使用雲端（僅在後端已啟用時有效；預設不允許）
        </label>
      </section>
      <div ref={logRef} className="ui-chat" role="log" aria-live="polite" aria-label="AI 對話" aria-busy={busy}>
        {items.length === 0 && <p className="ui-state">試試下方的建議問題，或輸入「帶我去火星」。</p>}
        {items.map((item) => {
          switch (item.kind) {
            case 'user':
              return (
                <div key={item.id} className="ui-msg ui-user">
                  {item.text}
                </div>
              );
            case 'assistant':
              return (
                <div key={item.id} className="ui-msg" data-engine={item.engine} data-chat-kind={item.chatKind}>
                  <span className="ui-kind" data-testid="ai-kind">
                    {KIND_LABEL[item.chatKind]}
                  </span>
                  {item.answerStatus && !(item.chatKind === 'action' && item.answerStatus === 'answered') && (
                    <span className={`ui-answer-status${item.answerStatus === 'insufficient-evidence' ? ' is-warning' : ''}`} data-answer-status={item.answerStatus}>
                      {ANSWER_STATUS_LABEL[item.answerStatus]}
                    </span>
                  )}
                  {item.answerStatus === 'insufficient-evidence' && (
                    <strong className="ui-evidence-warning" role="status">目前資料不足以支持明確回答，請勿將推測視為事實。</strong>
                  )}
                  {item.text}
                  {item.sources.map((source, index) => {
                    const href = safeHttpUrl(source.url);
                    return (
                      <span key={`${source.id ?? source.title}-${index}`} className="ui-src" data-testid="ai-source">
                        📎 {href ? <a href={href} target="_blank" rel="noopener noreferrer">{source.title}</a> : source.title}
                        {source.id ? <span> · ID {source.id}</span> : null}
                        {source.kind ? <span> · {SOURCE_KIND_LABEL[source.kind]}</span> : null}
                        {source.evidence ? <span> · 證據：{EVIDENCE_LABEL[source.evidence]}</span> : null}
                        {source.version !== undefined ? <span> · 版本 {source.version}</span> : null}
                        {source.retrievedAt ? <span> · 擷取 {source.retrievedAt}</span> : null}
                        {source.license ? <span> · 授權：{source.license}</span> : null}
                      </span>
                    );
                  })}
                  <span className="ui-src" data-testid="ai-engine">
                    回覆來源：{item.engine}
                    {isRuleBased(item.engine, item.engineProvider)
                      ? '（Mock／規則式，非 LLM）'
                      : ''}
                  </span>
                  {item.fallback && <span className="ui-fallback" data-testid="ai-fallback">已降級：{item.fallback}</span>}
                  {item.suggested.length > 0 && (
                    <span className="ui-suggest">
                      {item.suggested.map((command, index) => (
                        <button key={index} type="button" disabled={busy} onClick={() => void run(command)} data-testid="ai-suggested">
                          建議操作：{describeCommand(provider, command)}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              );
            case 'tool':
              return (
                <div key={item.id} className="ui-tool" data-status={item.status} role="status">
                  {STATUS_TEXT[item.status]} 場景操作「{describeCommand(provider, item.command)}」
                  {item.message ? ` — ${item.message}` : ''}
                </div>
              );
            case 'error':
              return (
                <div key={item.id} className="ui-msg ui-err" role="alert">
                  {item.text}
                </div>
              );
          }
        })}
      </div>
      {requestPending && (
        <div className="ui-ai-loading" role="status" data-testid="ai-loading">
          正在等待 AI 回覆…
          <button type="button" onClick={() => abortRef.current?.abort()} data-testid="ai-cancel">停止等待</button>
        </div>
      )}
      <div className="ui-chips">
        {SUGGESTIONS.map((suggestion) => (
          <button key={suggestion} type="button" disabled={busy} onClick={() => void ask(suggestion)}>
            {suggestion}
          </button>
        ))}
      </div>
      <form className="ui-chat-form" onSubmit={submit}>
        <label className="sr" htmlFor="ui-chat-in">
          詢問 AI
        </label>
        <input id="ui-chat-in" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={stopSceneKeys} placeholder="詢問 AI…" autoComplete="off" maxLength={2000} disabled={busy} />
        <button type="submit" disabled={busy}>
          送出
        </button>
      </form>
    </section>
  );
}
