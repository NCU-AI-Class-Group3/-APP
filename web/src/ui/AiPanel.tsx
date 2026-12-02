import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAppStore } from '../app/store';
import type { ChatKind, ChatRequest, ChatResponse } from '../contracts/api';
import type { Command } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { describeCommand, type CommandExecutor, type ToolStatus } from './flightAdapter';
import { stopSceneKeys } from './keys';
import { safeHttpUrl } from './search';

export type ChatFn = (req: ChatRequest, signal?: AbortSignal) => Promise<ChatResponse | null>;

type Item =
  | { kind: 'user'; id: number; text: string }
  | { kind: 'assistant'; id: number; text: string; chatKind: ChatKind; sources: { title: string; url: string }[]; engine: string; suggested: Command[] }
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
/** 引擎是否為 Mock／規則式（依 engine 字串；後端未標示時視為未知，不宣稱是 LLM）。 */
const isRuleBased = (engine: string): boolean => engine.startsWith('mock') || engine.includes('rules');

const STATUS_TEXT: Record<ToolStatus, string> = {
  running: '⏳ 執行中',
  succeeded: '✔ 已完成',
  failed: '✖ 失敗',
  cancelled: '⊘ 已取消',
  mock: '◐ Mock（非真實操作結果）',
};

/**
 * AI 助手 UI（負責人：D）。後端回傳的所有欄位都視為不可信輸入：
 * 一律以文字節點渲染；來源連結只允許 http(s)；指令先經 postChat 內 parseCommand 驗證，
 * 再由 executor 檢查天體存在並依場景事件判定結果。
 * 「已抵達」只在場景對同一個 requestId 回報 arrived 後才顯示；UI 不推測目的地，也不沿用目前選取天體。
 * `suggestedCommands` 只顯示為按鈕，使用者點擊才執行。
 */
export function AiPanel({ provider, chat, executor }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const idRef = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const nextId = () => ++idRef.current;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abortRef.current?.abort();
    };
  }, []);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items]);

  const push = (item: Item) => setItems((xs) => [...xs, item].slice(-MAX_ITEMS));
  const patchTool = (id: number, status: ToolStatus, message: string) =>
    setItems((xs) => xs.map((x) => (x.kind === 'tool' && x.id === id ? { ...x, status, message } : x)));

  const run = async (command: Command) => {
    const id = nextId();
    push({ kind: 'tool', id, command, status: 'running', message: '' });
    try {
      const r = await executor(command);
      if (mounted.current) patchTool(id, r.status, r.message);
    } catch {
      if (mounted.current) patchTool(id, 'failed', '執行時發生錯誤');
    }
  };

  const ask = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    push({ kind: 'user', id: nextId(), text: message });
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const { focusId, simTimeJdTdb } = useAppStore.getState();
    const res = await chat({ message, context: { focusId, jdTdb: simTimeJdTdb } }, ctrl.signal);
    if (ctrl.signal.aborted) return;
    if (!res) {
      push({ kind: 'error', id: nextId(), text: 'AI 服務離線或發生錯誤，未執行任何指令。（前端其他功能仍可使用）' });
      setBusy(false);
      return;
    }
    push({
      kind: 'assistant',
      id: nextId(),
      text: res.reply,
      chatKind: res.kind ?? 'chat',
      sources: res.sources,
      engine: res.engine,
      suggested: res.suggestedCommands ?? [],
    });
    // 只有 commands（使用者明確要求的操作）會自動執行；suggestedCommands 需使用者點擊。
    for (const command of res.commands) await run(command);
    if (mounted.current) setBusy(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = input;
    setInput('');
    void ask(v);
  };

  return (
    <section aria-labelledby="ui-ai-h" className="ui-ai">
      <h2 id="ui-ai-h">AI 助手</h2>
      <div ref={logRef} className="ui-chat" role="log" aria-live="polite" aria-label="AI 對話">
        {items.length === 0 && <p className="ui-state">試試下方的建議問題，或輸入「帶我去火星」。</p>}
        {items.map((it) => {
          switch (it.kind) {
            case 'user':
              return (
                <div key={it.id} className="ui-msg ui-user">
                  {it.text}
                </div>
              );
            case 'assistant':
              return (
                <div key={it.id} className="ui-msg" data-engine={it.engine} data-chat-kind={it.chatKind}>
                  <span className="ui-kind" data-testid="ai-kind">
                    {KIND_LABEL[it.chatKind]}
                  </span>
                  {it.text}
                  {it.sources.map((s, i) => {
                    const href = safeHttpUrl(s.url);
                    return (
                      <span key={i} className="ui-src">
                        📎 {href ? <a href={href} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}
                      </span>
                    );
                  })}
                  <span className="ui-src" data-testid="ai-engine">
                    引擎：{it.engine}
                    {isRuleBased(it.engine) ? '（Mock／規則式，非 LLM）' : ''}
                  </span>
                  {it.suggested.length > 0 && (
                    <span className="ui-suggest">
                      {it.suggested.map((c, i) => (
                        <button key={i} type="button" disabled={busy} onClick={() => void run(c)} data-testid="ai-suggested">
                          建議操作：{describeCommand(provider, c)}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              );
            case 'tool':
              return (
                <div key={it.id} className="ui-tool" data-status={it.status} role="status">
                  {STATUS_TEXT[it.status]} 場景操作「{describeCommand(provider, it.command)}」
                  {it.message ? ` — ${it.message}` : ''}
                </div>
              );
            case 'error':
              return (
                <div key={it.id} className="ui-msg ui-err" role="alert">
                  {it.text}
                </div>
              );
          }
        })}
      </div>
      <div className="ui-chips">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => void ask(s)}>
            {s}
          </button>
        ))}
      </div>
      <form className="ui-chat-form" onSubmit={submit}>
        <label className="sr" htmlFor="ui-chat-in">
          詢問 AI
        </label>
        <input id="ui-chat-in" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={stopSceneKeys} placeholder="詢問 AI…" autoComplete="off" maxLength={2000} />
        <button type="submit" disabled={busy}>
          送出
        </button>
      </form>
    </section>
  );
}
