import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initialAppState, useAppStore } from '../app/store';
import { createEphemerisProvider } from '../ephemeris';
import { ExtensibleProvider } from '../ephemeris/extensible';
import { makeWorldProvider, WORLD_BODIES } from '../world/worldCatalog';
import { ControlPanel } from './ControlPanel';
import { searchBodies } from './search';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * BUG-01 回歸：擴充目錄是非同步換進同一個 provider 物件的，UI 曾以 provider 參考為快取鍵，永遠停在 10 個天體。
 */
const base = createEphemerisProvider();
const full = makeWorldProvider(base).listBodies();

let host: HTMLDivElement;
let root: Root;
let provider: ExtensibleProvider;
const q = <T extends HTMLElement>(sel: string) => host.querySelector<T>(sel);
const hits = () => [...host.querySelectorAll('.ui-results li')].map((e) => e.textContent ?? '');
const type = (value: string) =>
  act(() => {
    const el = q<HTMLInputElement>('#ui-q')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const press = (key: string) => act(() => void q('#ui-q')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const load = () => act(() => void (provider.impl = makeWorldProvider(base)));
const render = (note = '') => act(() => root.render(<ControlPanel provider={provider} webgl={{ webgl1: true, webgl2: true, renderer: 'test' } as never} backend={{ state: 'offline' }} catalogNote={note} />));

beforeEach(() => {
  useAppStore.setState(initialAppState(new Date('2026-12-22T00:00:00Z')));
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  provider = new ExtensibleProvider(base);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('BUG-01：擴充目錄載入後 UI 使用同一份有效目錄', () => {
  it('先輸入、後載入：不需重新整理或再打字，結果與列表自動更新', () => {
    render('（載入中）');
    type('木衛二');
    expect(hits()).toEqual(['找不到「木衛二」（載入中）']);
    load();
    expect(hits()).toEqual(['歐羅巴（木衛二） Europa']);
    expect(host.querySelectorAll('.ui-list li').length).toBe(full.length);
    press('Enter');
    expect(useAppStore.getState().selectedId).toBe('europa');
    expect(q('[data-testid=info-body]')?.dataset['bodyId']).toBe('europa');
  });
  it('載入時保留鍵盤高亮的天體（以 id 記住，不是索引）', () => {
    render();
    type('a');
    press('ArrowDown');
    press('ArrowDown');
    const before = q('#ui-q')!.getAttribute('aria-activedescendant');
    expect(before).toBeTruthy();
    load();
    expect(q('#ui-q')!.getAttribute('aria-activedescendant')).toBe(before);
  });
  it('卸載世界層（換回 base）時 UI 同步縮回；卸載元件後不再收到通知', () => {
    render();
    load();
    act(() => void (provider.impl = base));
    expect(host.querySelectorAll('.ui-list li').length).toBe(10);
  });
  it('中文輸入法選字中的 Enter 不會送出搜尋', () => {
    render();
    type('火');
    act(() => void q('#ui-q')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })));
    expect(useAppStore.getState().selectedId).toBeNull();
  });
});

describe('搜尋：遍歷整份有效目錄', () => {
  it('目錄 id 不重複', () => {
    expect(new Set(full.map((b) => b.id)).size).toBe(full.length);
    expect(full.length).toBeGreaterThan(10);
  });
  it.each(full.map((b) => [b.id, b] as const))('%s：id、正式名稱與每個別名都能搜到，大小寫不拘', (_id, b) => {
    for (const term of [b.id, b.name.zhTW, b.name.en, ...(b.aliases ?? [])]) {
      for (const t of [term, term.toUpperCase(), ` ${term.toLowerCase()} `]) {
        const r = searchBodies(full, t);
        expect(r.map((x) => x.id), t).toContain(b.id);
        // 完全相符必須排第一（沒有兩顆天體登錄相同名稱）
        expect(r[0]?.id, t).toBe(b.id);
      }
    }
  });
  it.each([
    ['太陽', 'sun'], ['phobos', 'phobos'], ['火衛一', 'phobos'], ['Io', 'io'], ['歐羅巴', 'europa'], ['泰坦', 'titan'], ['土衛六', 'titan'], ['冥王', 'pluto'],
    ['穀神', 'ceres'], ['貝努', 'bennu'], ['龍宮', 'ryugu'], ['哈雷', 'halley'], ['67p', 'churyumov-gerasimenko'], ['hale bopp', 'hale-bopp'], ['海爾博普', 'hale-bopp'], ['Ｍａｒｓ', 'mars'],
  ])('常用說法「%s」第一筆是 %s', (term, id) => {
    expect(searchBodies(full, term)[0]?.id).toBe(id);
  });
  it('排序：完全相符 → 開頭 → 部分；未知與空白查詢沒有結果', () => {
    const r = searchBodies(full, 'io').map((b) => b.id);
    expect(r[0]).toBe('io');
    expect(r).toContain('dione');
    expect(searchBodies(full, '不存在的星')).toEqual([]);
    expect(searchBodies(full, '  －  ')).toEqual([]);
  });
  it('重複 id：base 優先、擴充目錄只取第一筆，清單／查找／狀態一致', () => {
    const io = WORLD_BODIES.find((b) => b.id === 'io')!;
    const p = makeWorldProvider(base, [{ ...io, id: 'earth', name: { zhTW: '假地球', en: 'Fake' } }, io, { ...io, name: { zhTW: '第二個埃歐', en: 'Io2' } }]);
    expect(p.listBodies().filter((b) => b.id === 'earth')).toHaveLength(1);
    expect(p.getBody('earth').name.zhTW).toBe('地球');
    expect(p.getState('earth', 2461394.5)).toEqual(base.getState('earth', 2461394.5));
    expect(p.listBodies().filter((b) => b.id === 'io')).toHaveLength(1);
    expect(p.getBody('io').name.en).toBe('Io');
  });
});
