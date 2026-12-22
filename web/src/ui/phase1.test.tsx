import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialAppState, useAppStore } from '../app/store';
import type { ChatRequest, ChatResponse } from '../contracts/api';
import type { EphemerisProvider, JdTdbRange } from '../contracts/ephemeris';
import type { BodyKind, CelestialBody, StateVector } from '../core/types';
import { dateToJulianDateTdb } from '../core/time';
import { vec3 } from '../core/vector';
import { MockEphemerisProvider } from '../mocks/mockEphemeris';
import { buildFields, massKg, NO_DATA, precisionText } from './bodyInfo';
import { ControlPanel } from './ControlPanel';
import type { ChatFn } from './AiPanel';
import { coverageOf, profileOf, rangeStatus, safeIsoDate } from './ephemerisProfile';
import { createSceneBridge, type SceneBridgeHost } from './sceneBridge';
import { searchBodies } from './search';
import { useUiStore } from './uiStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** 測試用「正式風格」提供者：10 個天體、別名、來源、精度、有效範圍。僅測試用，非任何真實資料來源。 */
const RANGE: JdTdbRange = { fromJdTdb: 2_396_758.5, toJdTdb: 2_506_331.5 };
const mk = (id: string, zhTW: string, en: string, kind: BodyKind, parentId: string | null, extra: Partial<CelestialBody> = {}): CelestialBody => ({
  id, name: { zhTW, en }, kind, parentId, meanRadiusKm: 1000, color: '#fff', ...extra,
});
const BODIES: CelestialBody[] = [
  mk('sun', '太陽', 'Sun', 'star', null, { gmKm3S2: 132712440018, rotationPeriodHours: 609.12, aliases: ['日', 'Sol'] }),
  ...['mercury:水星', 'venus:金星', 'earth:地球', 'mars:火星', 'jupiter:木星', 'saturn:土星', 'uranus:天王星', 'neptune:海王星'].map((s, i) => {
    const [id = '', zh = ''] = s.split(':');
    return mk(id, zh, id[0]!.toUpperCase() + id.slice(1), 'planet', 'sun', {
      gmKm3S2: 1e5 * (i + 1),
      orbitalPeriodDays: 100 * (i + 1),
      ...(id === 'venus' ? { rotationPeriodHours: -5832.5 } : {}),
      ...(id === 'mars' ? { aliases: ['紅色行星', 'Red Planet'], sources: [{ title: 'NAIF PCK', url: 'https://naif.jpl.nasa.gov/', retrievedAt: '2026-12-01T00:00:00Z' }, { title: 'bad', url: 'javascript:alert(1)', retrievedAt: '2026-12-01T00:00:00Z' }] } : {}),
    });
  }),
  mk('moon', '月球', 'Moon', 'moon', 'earth', { gmKm3S2: 4902.8, aliases: ['月亮', 'Luna'] }),
];
const state = (id: string, jd: number): StateVector => {
  const i = BODIES.findIndex((b) => b.id === id);
  return { bodyId: id, frame: 'ICRF', centerId: 'sun', epochJdTdb: jd, positionKm: vec3(1.5e8 * i + jd * 1e-3, 0, 0), precision: { uncertainty: 36, unit: 'arcsec', statistic: 'max', basis: 'vs JPL Horizons, 1900–2050' } };
};
class FormalLikeProvider implements EphemerisProvider {
  readonly id = 'formal-test';
  readonly provenance = 'ephemeris-approx' as const;
  listBodies() { return BODIES; }
  getBody(id: string) { const b = BODIES.find((x) => x.id === id); if (!b) throw new Error('unknown'); return b; }
  getState(id: string, jd: number) { this.getBody(id); return state(id, jd); }
  coverage(): JdTdbRange { return RANGE; }
}
const formal = new FormalLikeProvider();
const mock = new MockEphemerisProvider();

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value() { this.setAttribute('open', ''); } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value() { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); } });
  }
  useAppStore.setState(initialAppState(new Date('2026-12-01T00:00:00Z')));
  useUiStore.setState({ showOrbits: true, showLabels: true, flySpeedScale: 1 });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (node: ReactNode) => act(() => root.render(node));
const q = <T extends Element>(sel: string) => host.querySelector<T>(sel);
const click = (el: Element | null) => act(() => { (el as HTMLElement).click(); });
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
/** 參考資料對話框是動態載入的 chunk：等到它掛上。 */
const panelLoaded = () => act(async () => { await import('./ReferencePanel'); await Promise.resolve(); });
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const webgl = { webgl1: true, webgl2: true };
const panel = (p: EphemerisProvider, extra: { scene?: SceneBridgeHost; chat?: ChatFn } = {}) => (
  <ControlPanel provider={p} webgl={webgl} backend={{ state: 'offline' }} chat={extra.chat ?? (async () => null)} {...(extra.scene ? { scene: extra.scene } : {})} />
);

describe('data & provenance (no hard-coded "Mock")', () => {
  it('lists 10 bodies from the provider', () => {
    render(panel(formal));
    expect(host.querySelectorAll('.ui-list li').length).toBe(10);
  });
  it('badge follows the provider: engine vs mock vs unknown', () => {
    render(panel(formal));
    expect(q('[data-testid=provider-badge]')?.textContent).toBe('Astronomy Engine 星曆');
    expect(host.textContent).not.toContain('Mock 星曆');
    expect(profileOf(formal).detail).toContain('並非 NASA 即時觀測資料');
    render(panel(mock));
    expect(q('[data-testid=provider-badge]')?.textContent).toBe('Mock 測試資料');
    expect(profileOf({ id: 'x', listBodies: () => [], getBody: formal.getBody, getState: formal.getState } as EphemerisProvider).tone).toBe('unknown');
  });
  it('info panel keeps core fields while the reference page exposes sources and precision', async () => {
    render(panel(formal));
    click(q('.ui-list li[data-id=mars]'));
    const t = q('[data-testid=info-body]')!.textContent!;
    expect(t).toContain('火星');
    expect(t).toContain('質量');
    expect(t).toContain('由 GM／G 推導');
    expect(q('[data-field=rotation] dd')?.textContent).toBe(NO_DATA); // mars 無自轉資料 → 不填假值
    expect(q('[data-field=orbit] dd')?.textContent).toContain('400');
    expect(q('[data-field=precision]')).toBeNull();
    click(q('#ui-reference-btn'));
    await panelLoaded();
    const body = q('.ui-reference-body[data-selected=true]')!;
    expect(body.textContent).toContain('36');
    expect(body.textContent).toContain('vs JPL Horizons');
    const links = [...body.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['https://naif.jpl.nasa.gov/']); // javascript: 不成為連結
    expect(body.textContent).toContain('bad');
  });
  it('retrograde rotation (Venus) is labelled; Moon shows distance to parent', () => {
    render(panel(formal));
    click(q('.ui-list li[data-id=venus]'));
    expect(q('[data-field=rotation]')?.textContent).toContain('逆行');
    click(q('.ui-list li[data-id=moon]'));
    expect(q('[data-field=dist-parent]')).not.toBeNull();
  });
  it('mass is derived from GM / G only when GM exists', () => {
    expect(massKg(BODIES[0]!)?.value).toBeGreaterThan(1.9e30);
    expect(massKg(mk('x', 'x', 'x', 'asteroid', 'sun'))).toBeNull();
    const f = buildFields(formal, mk('x', 'x', 'x', 'asteroid', 'sun'), null, 2451545);
    expect(f.find((x) => x.key === 'mass')?.value).toBe(NO_DATA);
    expect(precisionText(undefined)).toBe(NO_DATA);
  });
});

describe('search (extensible, aliases)', () => {
  it('matches zh/en names and aliases; exact matches first; unknown kinds are fine', () => {
    expect(searchBodies(BODIES, '紅色行星').map((b) => b.id)).toEqual(['mars']);
    expect(searchBodies(BODIES, 'luna').map((b) => b.id)).toEqual(['moon']);
    expect(searchBodies(BODIES, '月').map((b) => b.id)).toEqual(['moon']);
    expect(searchBodies([...BODIES, mk('proxima-b', '比鄰星b', 'Proxima b', 'exoplanet' as BodyKind, null)], 'proxima')[0]?.id).toBe('proxima-b');
  });
});

describe('time limit (store.timeLimit from PR 15) replaces extrapolation', () => {
  it('shows boundary banners for start/end and hides the extrapolation banner', () => {
    render(panel(formal));
    expect(q('[data-testid=time-limit-banner]')).toBeNull();
    act(() => useAppStore.setState({ timeLimit: 'end', paused: true } as never));
    const b = q('[data-testid=time-limit-banner]');
    expect(b?.getAttribute('data-limit')).toBe('end');
    expect(b?.textContent).toContain('終點');
    expect(b?.textContent).toContain('1850–2150');
    expect(b?.textContent).toContain('不會外推');
    expect(q('[data-testid=out-of-range-banner]')).toBeNull();
    act(() => useAppStore.setState({ timeLimit: 'start' } as never));
    expect(q('[data-testid=time-limit-banner]')?.textContent).toContain('起點');
    act(() => useAppStore.setState({ timeLimit: null } as never));
    expect(q('[data-testid=time-limit-banner]')).toBeNull();
    useAppStore.setState({ timeLimit: undefined } as never);
  });
});

describe('validated range & invalid dates (stores without timeLimit)', () => {
  it('detects out-of-range and shows a warning banner without losing control', () => {
    render(panel(formal));
    expect(q('[data-testid=out-of-range-banner]')).toBeNull();
    act(() => useAppStore.getState().dispatch({ type: 'setTime', jdTdb: dateToJulianDateTdb(new Date('2300-01-01T00:00:00Z')) }));
    expect(q('[data-testid=out-of-range-banner]')?.textContent).toContain('超出星曆驗證範圍');
    expect(q('[data-testid=out-of-range-banner]')?.textContent).toContain('1850');
    click(q('.ui-list li[data-id=earth]'));
    expect(q('[data-testid=info-out-of-range]')).not.toBeNull();
    expect(q('.ui-list li[data-id=earth]')?.getAttribute('aria-selected')).toBe('true'); // 仍可操作
    expect(rangeStatus(formal, 2_451_545).inRange).toBe(true);
    expect(coverageOf(formal, 'earth')).toEqual(RANGE);
  });
  it('NaN simulation time: no crash, message shown', () => {
    useAppStore.setState({ simTimeJdTdb: Number.NaN });
    render(panel(formal));
    expect(q('[data-testid=out-of-range-banner]')?.textContent).toContain('無效');
    expect(safeIsoDate(Number.NaN)).toBe('');
    click(q('.ui-list li[data-id=earth]'));
    expect(q('[data-testid=info-body]')).not.toBeNull();
  });
  it('a provider that throws only breaks the info block, not the page', () => {
    const bad = { id: 'formal-test', provenance: 'ephemeris-approx' as const, listBodies: () => BODIES, getBody: formal.getBody, getState: () => { throw new Error('boom'); }, coverage: () => RANGE } as EphemerisProvider;
    useAppStore.setState({ selectedId: 'mars' });
    render(panel(bad));
    expect(q('[data-testid=info-body]')?.textContent).toContain('位置資料載入失敗');
    expect(q('.ui-list')).not.toBeNull();
    expect(q('[data-testid=pause-button]')).not.toBeNull();
  });
  it('time controls really change the displayed position (store → provider)', () => {
    render(panel(formal));
    click(q('.ui-list li[data-id=mars]'));
    const before = q('[data-field=dist-sun] dd')?.textContent;
    act(() => useAppStore.getState().dispatch({ type: 'setTime', jdTdb: dateToJulianDateTdb(new Date('1900-06-01T00:00:00Z')) }));
    expect(q('[data-field=dist-sun] dd')?.textContent).not.toBe(before);
  });
});

describe('scene bridge: camera controls and real flight events', () => {
  it('camera controls are disabled and say so when the scene is not wired', () => {
    render(panel(formal));
    expect(q('[data-testid=camera-offline]')).not.toBeNull();
    for (const id of ['camera-mode-free', 'camera-reset', 'toggle-orbits', 'toggle-labels']) expect(q<HTMLButtonElement>(`[data-testid=${id}]`)?.disabled).toBe(true);
  });
  it('sends SceneCommands through the bridge and reflects camera events', () => {
    const bridge = createSceneBridge();
    const command = vi.fn();
    act(() => bridge.attach({ command }));
    render(panel(formal, { scene: bridge }));
    expect(command).toHaveBeenCalledWith({ type: 'showOrbits', visible: true }); // attach 後同步 UI 設定
    click(q('[data-testid=camera-mode-free]'));
    expect(command).toHaveBeenCalledWith({ type: 'setCameraMode', mode: 'free' });
    click(q('[data-testid=camera-reset]'));
    expect(command).toHaveBeenCalledWith({ type: 'resetCamera' });
    click(q('[data-testid=toggle-orbits]'));
    expect(command).toHaveBeenCalledWith({ type: 'showOrbits', visible: false });
    click(q('[data-testid=toggle-labels]'));
    expect(command).toHaveBeenCalledWith({ type: 'showLabels', visible: false });
    const slider = q<HTMLInputElement>('[data-testid=fly-speed]')!;
    type(slider, '1'); // 對數刻度 +1 → ×10
    expect(command).toHaveBeenCalledWith({ type: 'setFlySpeedScale', scale: 10 });
    expect(useUiStore.getState().flySpeedScale).toBe(10);
    act(() => bridge.emit({ type: 'camera', mode: 'free', focusId: 'earth', altitudeKm: 12345 }));
    expect(q('[data-testid=camera-mode-free]')?.getAttribute('aria-pressed')).toBe('true');
    expect(q('[data-testid=camera-altitude]')?.textContent).toContain('12,345');
  });
  it('fly button: arrived / cancelled(user-input) / failed come from scene events; stale events are ignored', async () => {
    const bridge = createSceneBridge();
    act(() => bridge.attach({ command: () => undefined }));
    render(panel(formal, { scene: bridge }));
    click(q('.ui-list li[data-id=mars]'));
    click(q('.ui-fly button'));
    const rid = useAppStore.getState().focusRequestId!;
    expect(q('[data-testid=flight-status]')?.getAttribute('data-status')).toBe('pending');
    act(() => bridge.emit({ type: 'flight', bodyId: 'mars', phase: 'started', requestId: rid }));
    expect(q('[data-testid=flight-status]')?.getAttribute('data-status')).toBe('running');
    act(() => bridge.emit({ type: 'flight', bodyId: 'mars', phase: 'cancelled', requestId: rid, reason: 'user-input' }));
    expect(q('[data-testid=flight-status]')?.textContent).toContain('使用者手動操作相機');
    // 再飛一次；舊 requestId 的 arrived 不得讓新飛行完成
    click(q('.ui-fly button'));
    const rid2 = useAppStore.getState().focusRequestId!;
    expect(rid2).not.toBe(rid);
    act(() => bridge.emit({ type: 'flight', bodyId: 'mars', phase: 'arrived', requestId: rid }));
    expect(q('[data-testid=flight-status]')?.getAttribute('data-status')).toBe('pending');
    act(() => bridge.emit({ type: 'flight', bodyId: 'mars', phase: 'failed', requestId: rid2, reason: 'unknown-body' }));
    expect(q('[data-testid=flight-status]')?.getAttribute('data-status')).toBe('failed');
    expect(q('[data-testid=flight-status]')?.textContent).toContain('場景找不到該天體');
  });
});

describe('AI panel: kinds, tool states, suggested actions', () => {
  const ask = async (text: string) => {
    type(q<HTMLInputElement>('#ui-chat-in')!, text);
    act(() => q<HTMLFormElement>('.ui-chat-form')!.requestSubmit());
    await flush();
  };

  it('"帶我去火星" shows 已抵達 only after the scene reports arrived for that requestId', async () => {
    const bridge = createSceneBridge();
    act(() => bridge.attach({ command: () => undefined }));
    const chat = async (): Promise<ChatResponse> => ({ reply: '好的', kind: 'action', commands: [{ type: 'focus', bodyId: 'mars' }], sources: [], engine: 'mock-rules' });
    render(panel(formal, { scene: bridge, chat }));
    await ask('帶我去火星');
    const tool = () => q('.ui-tool')!;
    expect(tool().getAttribute('data-status')).toBe('running');
    expect(tool().textContent).not.toContain('已抵達');
    expect(q('[data-testid=ai-kind]')?.textContent).toBe('場景操作');
    expect(q('[data-testid=ai-engine]')?.textContent).toContain('Mock／規則式');
    const rid = useAppStore.getState().focusRequestId!;
    act(() => bridge.emit({ type: 'flight', bodyId: 'mars', phase: 'started', requestId: rid }));
    expect(tool().textContent).not.toContain('已抵達');
    await act(async () => bridge.emit({ type: 'flight', bodyId: 'mars', phase: 'arrived', requestId: rid }));
    expect(tool().getAttribute('data-status')).toBe('succeeded');
    expect(tool().textContent).toContain('已抵達 火星');
  });

  it('cancelled flight is shown as cancelled with the reason', async () => {
    const bridge = createSceneBridge();
    act(() => bridge.attach({ command: () => undefined }));
    render(panel(formal, { scene: bridge, chat: async () => ({ reply: 'ok', commands: [{ type: 'focus', bodyId: 'jupiter' }], sources: [], engine: 'mock-rules' }) }));
    await ask('去木星');
    const rid = useAppStore.getState().focusRequestId!;
    await act(async () => bridge.emit({ type: 'flight', bodyId: 'jupiter', phase: 'cancelled', requestId: rid, reason: 'user-input' }));
    expect(q('.ui-tool')?.getAttribute('data-status')).toBe('cancelled');
    expect(q('.ui-tool')?.textContent).toContain('使用者手動操作相機');
  });

  it('without a wired scene the result is labelled Mock, never 已完成／已抵達', async () => {
    render(panel(formal, { chat: async () => ({ reply: 'ok', commands: [{ type: 'focus', bodyId: 'mars' }], sources: [], engine: 'mock-rules' }) }));
    await ask('去火星');
    expect(q('.ui-tool')?.getAttribute('data-status')).toBe('mock');
    expect(q('.ui-tool')?.textContent).not.toContain('已抵達');
    expect(q('.ui-tool')?.textContent).not.toContain('已完成');
  });

  it('science answers are labelled; suggestedCommands run only on click', async () => {
    render(panel(formal, { chat: async () => ({ reply: '火星半徑約…', kind: 'science', commands: [], suggestedCommands: [{ type: 'focus', bodyId: 'mars' }], sources: [], engine: 'ollama:x' }) }));
    await ask('火星有多大？');
    expect(q('[data-testid=ai-kind]')?.textContent).toBe('科學資料');
    expect(q('[data-testid=ai-engine]')?.textContent).not.toContain('Mock');
    expect(q('.ui-tool')).toBeNull(); // 尚未執行
    expect(useAppStore.getState().focusId).toBe('earth');
    click(q('[data-testid=ai-suggested]'));
    await flush();
    expect(q('.ui-tool')).not.toBeNull();
    expect(useAppStore.getState().focusId).toBe('mars');
  });

  it('sends successful turns as history for the next request', async () => {
    const requests: ChatRequest[] = [];
    const chat: ChatFn = async (request) => {
      requests.push(request);
      return { reply: `回答 ${requests.length}`, kind: 'science', commands: [], sources: [], engine: 'mock-rules' };
    };
    render(panel(formal, { chat }));
    await ask('火星有多大？');
    await ask('那它的衛星呢？');
    expect(requests[1]?.history).toEqual([
      { role: 'user', content: '火星有多大？' },
      { role: 'assistant', content: '回答 1' },
    ]);
  });

  it('cancels the pending request and reports that only waiting stopped', async () => {
    const chat: ChatFn = (_request, signal) =>
      new Promise((resolve) => {
        signal?.addEventListener('abort', () => resolve({ ok: false, kind: 'aborted', retryable: false }), { once: true });
      });
    render(panel(formal, { chat }));
    type(q<HTMLInputElement>('#ui-chat-in')!, '火星資料');
    act(() => q<HTMLFormElement>('.ui-chat-form')!.requestSubmit());
    await flush();
    expect(q('[data-testid=ai-loading]')).not.toBeNull();
    click(q('[data-testid=ai-cancel]'));
    await flush();
    expect(q('[role=alert]')?.textContent).toContain('已停止等待');
    expect(q('[role=alert]')?.textContent).toContain('後端可能仍會完成');
  });

  it('does not execute scene commands from a successful reply that arrives after cancellation', async () => {
    let resolveChat: ((response: ChatResponse) => void) | undefined;
    const sceneCommand = vi.fn();
    const bridge = createSceneBridge();
    act(() => bridge.attach({ command: sceneCommand }));
    const chat: ChatFn = () =>
      new Promise((resolve) => {
        resolveChat = resolve;
      });
    render(panel(formal, { scene: bridge, chat }));
    await flush();
    sceneCommand.mockClear();
    type(q<HTMLInputElement>('#ui-chat-in')!, '帶我去火星');
    act(() => q<HTMLFormElement>('.ui-chat-form')!.requestSubmit());
    await flush();
    click(q('[data-testid=ai-cancel]'));
    await flush();
    await act(async () => {
      if (!resolveChat) throw new Error('Chat request did not start');
      resolveChat({ reply: '已準備前往火星', commands: [{ type: 'focus', bodyId: 'mars' }], sources: [], engine: 'mock-rules' });
      await Promise.resolve();
    });
    expect(sceneCommand).not.toHaveBeenCalled();
    expect(q('.ui-tool')).toBeNull();
  });

  it('labels insufficient evidence and renders empty source URLs as non-links with citation metadata', async () => {
    render(panel(formal, {
      chat: async () => ({
        reply: '資料不足。',
        kind: 'science',
        answerStatus: 'insufficient-evidence',
        commands: [{ type: 'focus', bodyId: 'mars' }],
        sources: [{
          title: '計算紀錄',
          url: '',
          id: 'calc-1',
          kind: 'computation',
          evidence: 'derived',
          retrievedAt: '2026-12-06',
          license: 'own-wording',
          version: 2,
        }],
        engine: 'mock-rules',
      }),
    }));
    await ask('今天火星多大？');
    expect(q('[data-answer-status=insufficient-evidence]')?.textContent).toContain('資料不足');
    expect(q('[data-testid=ai-source] .ui-citation')?.textContent).toBe('[1]');
    click(q('[data-testid=ai-source] .ui-citation'));
    await panelLoaded();
    const source = q('[data-testid=reference-focused-source]')!;
    expect(source.querySelector('a')).toBeNull();
    expect(source.textContent).toContain('計算紀錄');
    expect(source.textContent).toContain('資料版本2');
    expect(source.textContent).toContain('own-wording');
    expect(q('.ui-tool')).toBeNull();
  });

  it('unknown destination from the backend fails without moving anything', async () => {
    render(panel(formal, { chat: async () => ({ reply: 'x', commands: [{ type: 'focus', bodyId: 'andromeda' }], sources: [], engine: 'mock-rules' }) }));
    useAppStore.getState().dispatch({ type: 'select', bodyId: 'earth' });
    await ask('帶我去仙女座');
    expect(q('.ui-tool')?.getAttribute('data-status')).toBe('failed');
    expect(useAppStore.getState().focusId).toBe('earth');
  });
});
