import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAppStore } from '../app/store';
import type { ChatRequest, ChatResponse } from '../contracts/api';
import type { Command } from '../contracts/commands';
import type { CommandExecutor, ToolStatus } from './flightAdapter';
import { stopSceneKeys } from './keys';
import { safeHttpUrl } from './search';

export type ChatFn = (req: ChatRequest, signal?: AbortSignal) => Promise<ChatResponse | null>;

type Item =
  | { kind: 'user'; id: number; text: string }
  | { kind: 'assistant'; id: number; text: string; sources: { title: string; url: string }[]; engine: string }
  | { kind: 'tool'; id: number; command: Command; status: ToolStatus; message: string }
  | { kind: 'error'; id: number; text: string };

interface Props {
  chat: ChatFn;
  executor: CommandExecutor;
}

const SUGGESTIONS = ['火星有多大？', '帶我飛到火星', '切換為真實尺度'];
const MAX_ITEMS = 60;

const describe = (c: Command): string => `${c.type}(${JSON.stringify(Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'type')))})`;

const STATUS_TEXT: Record<ToolStatus, string> = { running: '⏳ 執行中', succeeded: '✔ 已完成', failed: '✖ 失敗' };

/**
 * AI 助手 UI（負責人：D）。後端（A 的 /api/ai/chat）回傳的所有欄位都視為不可信輸入：
 * 一律以文字節點渲染；來源連結只允許 http(s)；指令先經 postChat 內 parseCommand 驗證，
 * 再由 executor 檢查天體存在。UI 不自行推測目的地，也不沿用目前選取天體。
 */
export function AiPanel({ chat, executor }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const idRef = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const nextId = () => ++idRef.current;

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items]);

  const push = (item: Item) => setItems((xs) => [...xs, item].slice(-MAX_ITEMS));
  const patchTool = (id: number, status: ToolStatus, message: string) =>
    setItems((xs) => xs.map((x) => (x.kind === 'tool' && x.id === id ? { ...x, status, message } : x)));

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
    push({ kind: 'assistant', id: nextId(), text: res.reply, sources: res.sources, engine: res.engine });
    for (const command of res.commands) {
      const id = nextId();
      push({ kind: 'tool', id, command, status: 'running', message: '' });
      try {
        const r = await executor(command);
        patchTool(id, r.status, r.message);
      } catch {
        patchTool(id, 'failed', '執行時發生錯誤');
      }
    }
    setBusy(false);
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
        {items.length === 0 && <p className="ui-state">試試下方的建議問題，或輸入「帶我飛到火星」。</p>}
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
                <div key={it.id} className="ui-msg" data-engine={it.engine}>
                  {it.text}
                  {it.sources.map((s, i) => {
                    const href = safeHttpUrl(s.url);
                    return (
                      <span key={i} className="ui-src">
                        📎 {href ? <a href={href} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}
                      </span>
                    );
                  })}
                  <span className="ui-src">引擎：{it.engine}{it.engine.startsWith('mock') ? '（Mock）' : ''}</span>
                </div>
              );
            case 'tool':
              return (
                <div key={it.id} className="ui-tool" data-status={it.status} role="status">
                  {STATUS_TEXT[it.status]} 指令 {describe(it.command)}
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
