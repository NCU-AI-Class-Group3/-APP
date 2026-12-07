import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initialAppState, useAppStore } from '../app/store';
import type { ChatResponse } from '../contracts/api';
import { MockEphemerisProvider } from '../mocks/mockEphemeris';
import { AiPanel } from './AiPanel';
import { ControlPanel } from './ControlPanel';
import type { CommandExecutor } from './flightAdapter';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  useAppStore.setState(initialAppState(new Date('2000-01-01T11:58:55.816Z')));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (node: ReactNode) => act(() => root.render(node));
const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
const q = <T extends Element>(sel: string) => host.querySelector<T>(sel);
const click = (el: Element | null) =>
  act(() => {
    (el as HTMLElement).click();
  });
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const submitChat = (text: string) => {
  type(q<HTMLInputElement>('#ui-chat-in')!, text);
  act(() => {
    q<HTMLFormElement>('.ui-chat-form')!.requestSubmit();
  });
};

const provider = new MockEphemerisProvider();
const panel = () => <ControlPanel provider={provider} webgl={{ webgl1: true, webgl2: true }} backend={{ state: 'offline' }} chat={async () => null} />;

describe('ControlPanel ↔ Zustand store', () => {
  it('list click selects through dispatch and shows info; empty state before', () => {
    render(panel());
    expect(host.textContent).toContain('尚未選取天體');
    click(q('.ui-list li[data-id=mars]'));
    expect(useAppStore.getState().selectedId).toBe('mars');
    expect(q('[data-testid=info-body] h3')?.textContent).toContain('火星');
    expect(q('.ui-list li[data-id=mars]')?.getAttribute('aria-selected')).toBe('true');
  });
  it('reflects external dispatches (AI/URL) and drives store from buttons', () => {
    render(panel());
    expect(q('[data-testid=pause-button]')?.getAttribute('aria-label')).toBe('暫停');
    click(q('[data-testid=pause-button]'));
    expect(useAppStore.getState().paused).toBe(true);
    expect(q('[data-testid=pause-button]')?.getAttribute('aria-label')).toBe('播放');
    expect(q('[data-testid=rate-label]')?.textContent).toBe('已暫停（即時）');
    act(() => useAppStore.getState().dispatch({ type: 'setScale', mode: 'real' }));
    expect(q('[data-testid=scale-label]')?.textContent).toBe('真實尺度');
    expect(q('[data-testid=scale-button]')?.getAttribute('aria-pressed')).toBe('true');
  });
  it('speed buttons step along the ladder and disable at the ends', () => {
    render(panel());
    click(q('button[aria-label=加速]'));
    expect(useAppStore.getState().timeRateDaysPerSecond).toBeCloseTo(1 / 24, 9);
    for (let i = 0; i < 6; i++) click(q('button[aria-label=加速]'));
    expect(q<HTMLButtonElement>('button[aria-label=加速]')?.disabled).toBe(true);
  });
  it('search: no-result text is escaped; combobox ARIA resets when cleared', () => {
    render(panel());
    const input = q<HTMLInputElement>('#ui-q')!;
    type(input, '<img src=x onerror="window.__xss=1">');
    expect(q('.ui-results')?.querySelector('img')).toBeNull();
    expect(q('.ui-results')?.textContent).toContain('<img src=x');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    type(input, '');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  });
  it('info panel shows an error state for an unknown selection', () => {
    act(() => useAppStore.getState().dispatch({ type: 'select', bodyId: 'ghost' }));
    render(panel());
    expect(q('[role=alert]')?.textContent).toContain('無法載入');
  });
  it('flight button reports Mock status, not arrival', async () => {
    render(panel());
    click(q('.ui-list li[data-id=mars]'));
    click(q('.ui-fly button'));
    await flush();
    const st = q('[data-testid=flight-status]');
    expect(st?.getAttribute('data-status')).toBe('mock');
    expect(st?.textContent).not.toContain('已抵達');
    expect(useAppStore.getState().focusId).toBe('mars');
  });
});

describe('AiPanel security & states', () => {
  const evil = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
  const response: ChatResponse = {
    reply: evil,
    commands: [{ type: 'focus', bodyId: evil }],
    sources: [
      { title: evil, url: 'javascript:window.__xss=1' },
      { title: 'NASA', url: 'https://science.nasa.gov/' },
    ],
    engine: evil,
  };
  const failing: CommandExecutor = async () => ({ status: 'failed', message: `找不到天體「${evil}」` });

  it('renders all untrusted fields as text only', async () => {
    render(<AiPanel provider={provider} chat={async () => response} executor={failing} />);
    submitChat(evil);
    await flush();
    const log = q('.ui-chat')!;
    expect(log.querySelectorAll('img, script, svg, [onerror], [onload]').length).toBe(0);
    expect(log.textContent).toContain('<img src=x');
    const links = [...log.querySelectorAll('a')];
    expect(links).toHaveLength(0);
    expect(log.querySelectorAll('.ui-citation')).toHaveLength(2);
    expect(log.querySelector('.ui-citation')?.getAttribute('aria-label')).toContain(evil);
    expect((window as { __xss?: number }).__xss).toBeUndefined();
    expect(q('.ui-tool')?.getAttribute('data-status')).toBe('failed');
  });

  it('tool status goes running → succeeded (deferred executor)', async () => {
    let resolve!: (v: { status: 'succeeded'; message: string }) => void;
    const slow: CommandExecutor = () => new Promise((r) => (resolve = r));
    render(<AiPanel provider={provider} chat={async () => ({ reply: 'ok', commands: [{ type: 'focus', bodyId: 'mars' }], sources: [], engine: 'mock-x' })} executor={slow} />);
    submitChat('去火星');
    await flush();
    expect(q('.ui-tool')?.getAttribute('data-status')).toBe('running');
    expect(q('.ui-tool')?.textContent).toContain('執行中');
    await act(async () => {
      resolve({ status: 'succeeded', message: '完成' });
    });
    expect(q('.ui-tool')?.getAttribute('data-status')).toBe('succeeded');
  });

  it('shows an alert and runs nothing when the service is offline', async () => {
    let called = 0;
    render(
      <AiPanel
        provider={provider}
        chat={async () => null}
        executor={async () => {
          called++;
          return { status: 'succeeded', message: '' };
        }}
      />,
    );
    submitChat('hi');
    await flush();
    expect(q('[role=alert]')?.textContent).toContain('離線');
    expect(called).toBe(0);
  });
});

describe('source-level guard', () => {
  it('web/src/ui never uses dangerouslySetInnerHTML / innerHTML / eval', () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const files = readdirSync(dir).filter((n) => /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
    }
  });
});
