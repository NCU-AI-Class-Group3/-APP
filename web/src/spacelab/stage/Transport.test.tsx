import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useLabClock } from '../sim/labClock';
import { useStageUi } from './stageStore';
import { Transport } from './Transport';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('實驗播放列（Transport）', () => {
  let host: HTMLDivElement;
  let root: Root;
  const q = <T extends HTMLElement>(id: string): T => host.querySelector(`[data-testid="${id}"]`) as T;
  const setInput = (el: HTMLInputElement | HTMLSelectElement, value: string): void => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  };

  beforeEach(() => {
    useLabClock.getState().configure({ duration: 40, loop: false, rate: 1, playing: true });
    useLabClock.getState().seek(0);
    useStageUi.setState({ panelHidden: false, flat: false, timeNote: '', caption: '' });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root.render(<Transport />));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('播放／暫停切換；暫停時 tick 不推進時間，播放時依速度推進', () => {
    expect(q('sl-transport').dataset.playing).toBe('true');
    act(() => q<HTMLButtonElement>('sl-play').click());
    expect(q('sl-transport').dataset.playing).toBe('false');
    expect(q('sl-play').textContent).toBe('播放');
    act(() => useLabClock.getState().tick(1));
    expect(useLabClock.getState().t).toBe(0);
    act(() => q<HTMLButtonElement>('sl-play').click());
    act(() => setInput(q<HTMLSelectElement>('sl-rate'), '0.5'));
    act(() => useLabClock.getState().tick(1));
    expect(useLabClock.getState().t).toBeCloseTo(0.5, 9);
  });

  it('拖曳時間軸會暫停並跳到該時刻；重播回到 0 並開始播放', () => {
    act(() => setInput(q<HTMLInputElement>('sl-seek'), '12.5'));
    expect(useLabClock.getState().t).toBe(12.5);
    expect(useLabClock.getState().playing).toBe(false);
    expect(q('sl-time').textContent).toContain('12.5 / 40 s');
    const epoch = useLabClock.getState().epoch;
    act(() => q<HTMLButtonElement>('sl-replay').click());
    expect(useLabClock.getState().t).toBe(0);
    expect(useLabClock.getState().playing).toBe(true);
    expect(useLabClock.getState().epoch).toBe(epoch + 1);
  });

  it('時間不超過情境長度；沒有固定長度時不顯示時間軸', () => {
    act(() => useLabClock.getState().tick(0.1));
    act(() => setInput(q<HTMLInputElement>('sl-seek'), '40'));
    act(() => useLabClock.getState().play());
    // 已在結尾按播放：從頭開始
    expect(useLabClock.getState().t).toBe(0);
    act(() => useLabClock.getState().configure({ duration: null, loop: true }));
    expect(host.querySelector('[data-testid="sl-seek"]')).toBeNull();
    expect(q('sl-time').textContent).toContain('動畫時間');
  });

  it('種子可改；時間壓縮說明與字幕來自舞台狀態；收合面板切換狀態', () => {
    act(() => setInput(q<HTMLInputElement>('sl-seed'), '42'));
    expect(useLabClock.getState().seed).toBe(42);
    expect(host.querySelector('[data-testid="sl-timenote"]')).toBeNull();
    act(() => {
      useStageUi.getState().setTimeNote('教學時間壓縮：1 動畫秒 ＝ 30 秒');
      useStageUi.getState().setCaption('字幕（教學情境，非預報）');
    });
    expect(q('sl-timenote').textContent).toContain('30 秒');
    expect(q('sl-caption').textContent).toContain('非預報');
    act(() => q<HTMLButtonElement>('sl-panel-toggle').click());
    expect(useStageUi.getState().panelHidden).toBe(true);
    expect(q('sl-panel-toggle').textContent).toBe('展開面板');
  });

  it('播放列內的按鍵不會冒泡到主畫面（避免觸發場景快捷鍵）', () => {
    let leaked = 0;
    const onKey = (): void => { leaked += 1; };
    document.body.addEventListener('keydown', onKey);
    act(() => { q('sl-play').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); });
    document.body.removeEventListener('keydown', onKey);
    expect(leaked).toBe(0);
  });
});
