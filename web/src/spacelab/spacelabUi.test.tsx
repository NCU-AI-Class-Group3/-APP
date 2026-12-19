import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import content from './education/data/content.json';
import stems from './education/data/assessmentStems.json';
import { loadAssessmentStems, loadEduContent, type EduContent } from './education/content';
import { EXPERIMENT_BINDINGS, PAGES, bindingFor } from './education/registry';
import { answer, tokens } from './education/tutor';
import { useAppStore } from '../app/store';
import { RATE_LADDER } from '../ui/timeRates';
import { useLabStore } from './labStore';
import { PAGE_IDS, isPageId } from './pageIds';
import { pageFromHash, useRouteStore } from './routeStore';
import { SpaceLabHost } from './SpaceLabHost';
import SpaceLabShell from './SpaceLabShell';
import * as science from '../science';

const edu = content as unknown as EduContent;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('教材匯出（公開安全性）', () => {
  it('8 模組、15 課堂、15 實驗、96 題幹', () => {
    expect(edu.modules.length).toBe(8);
    expect(edu.lessons.length).toBe(15);
    expect(edu.experiments.length).toBe(15);
    expect((stems as unknown[]).length).toBe(96);
    for (const m of edu.modules) expect(m.levels.map((l) => l.level).sort()).toEqual(['advanced', 'basic', 'derivation']);
  });
  it('評量題幹不含答案、解析或評分規準；前端原始碼目錄沒有 AI 評估集', () => {
    const raw = JSON.stringify(stems);
    for (const k of ['"answer"', '"explanation"', '"grading"', '"common_errors"', '"criteria"', '"rubric"']) expect(raw).not.toContain(k);
    const all = JSON.stringify(content);
    for (const k of ['required_criteria', 'forbidden_claims', 'AI-DEV-', 'AI-TEST-', '"answer"']) expect(all).not.toContain(k);
    const root = resolve(__dirname, '..', '..');
    const hits: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        if (n === 'node_modules' || n === 'dist') continue;
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/ai_eval|\.jsonl$/i.test(n)) hits.push(p);
      }
    };
    walk(root);
    expect(hits).toEqual([]);
  });
  it('教材不含講義原文檔或影像路徑', () => {
    expect(JSON.stringify(content)).not.toMatch(/\.(pdf|png|jpe?g|mp4)"/i);
  });
});

describe('實驗對照表', () => {
  it('15 項實驗逐一對應到存在的頁面；每個 API 名稱都存在於正式科學層', () => {
    expect(EXPERIMENT_BINDINGS.map((b) => b.experimentId).sort()).toEqual(edu.experiments.map((e) => e.id).sort());
    for (const b of EXPERIMENT_BINDINGS) {
      expect(isPageId(b.page)).toBe(true);
      for (const api of b.api) {
        const parts = api.split('.');
        let cur: unknown = science;
        for (const p of parts) cur = (cur as Record<string, unknown>)[p];
        expect(cur, api).toBeDefined();
      }
      if (b.status !== 'available') expect(b.gaps.length, b.experimentId).toBeGreaterThan(0);
    }
  });
  it('沒有 API 的實驗不得標為 available', () => {
    for (const b of EXPERIMENT_BINDINGS) if (b.api.length === 0) expect(b.status).not.toBe('available');
  });
  it('13 個頁面、id 與 PAGE_IDS 一致', () => {
    expect(PAGES.map((p) => p.id)).toEqual([...PAGE_IDS]);
    expect(PAGES.length).toBe(13);
  });
});

describe('路由', () => {
  it('hash 解析：非 lab 路徑為 null；未知頁回首頁', () => {
    expect(pageFromHash('')).toBeNull();
    expect(pageFromHash('#/other')).toBeNull();
    expect(pageFromHash('#/lab')).toBe('home');
    expect(pageFromHash('#/lab/solar-wind')).toBe('solar-wind');
    expect(pageFromHash('#/lab/<script>')).toBe('home');
    expect(pageFromHash('#/lab/nope')).toBe('home');
  });
});

describe('離線課程助手', () => {
  it('詞彙命中：回傳定義、層級與來源', () => {
    const a = answer('什麼是損失錐？', edu, 'basic');
    expect(a.matched).toBe(true);
    expect(a.blocks[0]!.sourceIds.length + a.blocks.length).toBeGreaterThan(1);
    expect(a.blocks.some((b) => /損失錐/.test(b.title + b.text))).toBe(true);
    expect(a.caveat).toMatch(/離線/);
  });
  it('迷思糾正', () => {
    const a = answer('L=4 表示高度四個地球半徑嗎', edu, 'advanced');
    expect(a.blocks.some((b) => b.kind === 'misconception' && /高度三個/.test(b.text))).toBe(true);
  });
  it('實驗引導：提供可前往的實驗與狀態', () => {
    const a = answer('帶我做 Parker 螺旋的實驗', edu, 'basic');
    expect(a.actions.some((x) => x.page === 'solar-wind')).toBe(true);
  });
  it('無關問題不臆測；即時／預報類明確說明不支援', () => {
    const a = answer('今晚晚餐吃什麼比較好', edu, 'basic');
    expect(a.matched).toBe(false);
    expect(a.blocks).toEqual([]);
    expect(a.caveat).toMatch(/找不到|不提供推測/);
    const b = answer('明天會不會有磁暴？請預報', edu, 'basic');
    expect(b.caveat).toMatch(/沒有即時資料與預報功能/);
    expect(answer('   ', edu, 'basic').matched).toBe(false);
  });
  it('tokens：中文雙字組與英數單字', () => {
    expect(tokens('Parker 螺旋角')).toEqual(expect.arrayContaining(['parker', '螺旋', '旋角']));
  });
});

describe('學習進度（本機）', () => {
  beforeEach(() => useLabStore.getState().resetProgress());
  it('標記實驗、儲存作答（上限 2000 字）、清除', () => {
    useLabStore.getState().markExperiment('EXP-M4-parker', true);
    useLabStore.getState().markExperiment('EXP-M4-parker', true);
    useLabStore.getState().saveAnswer('Q-M5-01', 'x'.repeat(3000));
    expect(useLabStore.getState().progress.experiments).toEqual(['EXP-M4-parker']);
    expect(useLabStore.getState().progress.answers['Q-M5-01']!.length).toBe(2000);
    expect(JSON.parse(localStorage.getItem('spacelab.progress.v1')!).experiments).toEqual(['EXP-M4-parker']);
    useLabStore.getState().saveAnswer('Q-M5-01', '  ');
    expect(useLabStore.getState().progress.answers).toEqual({});
    useLabStore.getState().resetProgress();
    expect(useLabStore.getState().progress.experiments).toEqual([]);
  });
});

describe('殼層與各頁（jsdom 煙霧測試；無 3D 控制器）', () => {
  let host: HTMLDivElement;
  let root: Root;
  const render = (n: ReactNode): void => act(() => root.render(n));
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    act(() => useRouteStore.getState().close());
  });

  // EL-15：原本 13 頁放在同一個測試裡依序渲染（單獨跑約 1 秒），完整套件平行執行時曾花到 5.35 秒，超過預設 5 秒而偶發失敗。
  // 改成每頁一個測試：斷言完全相同、各自適用預設時限；另外固定頁數，避免少測一頁沒人發現。
  // 完整套件（75 個檔案平行）下，教材 JSON 的第一次動態 import 要等測試伺服器轉譯，曾超過下面 3 秒的等待而讓第一個
  // 用到教材的頁面（courses）停在「載入中」。先在這裡把教材載好（時限另計），逐頁測試只量渲染本身。
  beforeAll(async () => {
    await Promise.all([loadEduContent(), loadAssessmentStems()]);
  }, 60_000);
  it('頁面清單共 13 頁', () => {
    expect(PAGE_IDS.length).toBe(13);
  });
  it.each([...PAGE_IDS])('%s 頁可渲染、無錯誤邊界；實驗錨點存在', async (id) => {
    act(() => useRouteStore.getState().open(id));
    render(<SpaceLabShell scene={{ controller: null }} />);
    // 教材 JSON 為動態載入：等到內容出現（最多 3 秒），而不是只等一個 tick
    for (let i = 0; i < 150 && (host.querySelector('.sl-main')?.textContent?.length ?? 0) <= 50; i += 1) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
    }
    expect(host.querySelector('[data-testid=sl-page-error]'), id).toBeNull();
    expect(host.querySelector('[data-testid=spacelab-shell]')?.getAttribute('data-page')).toBe(id);
    expect(host.querySelector('.sl-main')!.textContent!.length, `${id}：${host.querySelector('.sl-main')!.textContent}`).toBeGreaterThan(50);
    for (const b of EXPERIMENT_BINDINGS.filter((x) => x.page === id)) expect(host.querySelector(`#${b.anchor}`), b.experimentId).not.toBeNull();
  });

  it('無控制器時 3D 連動頁顯示降級提示，不拋錯', () => {
    act(() => useRouteStore.getState().open('sunspots'));
    render(<SpaceLabShell scene={{ controller: null }} />);
    expect(host.textContent).toMatch(/3D 場景尚未就緒/);
    expect(host.textContent).toMatch(/不代表真實開放磁力線/);
  });

  it('導覽：aria-current、Esc 關閉、docked 屬性', () => {
    act(() => useRouteStore.getState().open('solar-wind'));
    render(<SpaceLabShell scene={{ controller: null }} />);
    expect(host.querySelector('[aria-current=page]')?.textContent).toBe('太陽風與日球層');
    expect(document.documentElement.getAttribute('data-spacelab')).toBe('full');
    act(() => (host.querySelector('[data-testid=sl-nav-solar-lab]') as HTMLButtonElement).click());
    expect(document.documentElement.getAttribute('data-spacelab')).toBe('docked');
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(useRouteStore.getState().page).toBeNull();
    // 回歸：焦點在殼層內時（殼層會擋下按鍵冒泡），Esc 仍須關閉；下拉選單內的 Esc 不關閉
    act(() => useRouteStore.getState().open('home'));
    render(<SpaceLabShell scene={{ controller: null }} />);
    act(() => void host.querySelector('[data-testid=sl-page-select]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(useRouteStore.getState().page).toBe('home');
    act(() => void host.querySelector('.sl-main')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(useRouteStore.getState().page).toBeNull();
    expect(host.querySelector('[data-testid=spacelab-shell]')).toBeNull();
    expect(document.documentElement.hasAttribute('data-spacelab')).toBe(false);
  });

  it('每個實驗頁都標示科學層級與模型限制；滑桿有標籤與 aria-valuetext', () => {
    for (const id of ['interior', 'solar-wind', 'magnetosphere', 'aurora-ionosphere', 'space-weather'] as const) {
      act(() => useRouteStore.getState().open(id));
      render(<SpaceLabShell scene={{ controller: null }} />);
      expect(host.querySelectorAll('.sl-model [data-level]').length, id).toBeGreaterThan(0);
      for (const r of host.querySelectorAll<HTMLInputElement>('input[type=range]')) {
        expect(r.getAttribute('aria-valuetext'), id).toBeTruthy();
        expect(host.querySelector(`label[for="${r.id}"]`), id).not.toBeNull();
      }
      for (const svg of host.querySelectorAll('svg[role=img]')) expect(svg.getAttribute('aria-label') ?? svg.getAttribute('aria-labelledby'), id).toBeTruthy();
    }
  });

  it('探索頁：無控制器時磁層圖層降級為讀數；磁層頁可跳轉到 3D 圖層', () => {
    act(() => useRouteStore.getState().open('solar-system'));
    render(<SpaceLabShell scene={{ controller: null }} />);
    const card = host.querySelector('#exp-magnetosphere-3d')!;
    expect(card.textContent).toMatch(/3D 場景尚未就緒/);
    expect(card.textContent).toMatch(/未受太陽風壓縮的純偶極場/);
    act(() => (host.querySelector('[data-testid=mag3d-visible]') as HTMLInputElement).click());
    expect(host.querySelector('[data-testid=sl-page-error]')).toBeNull();
    expect([...card.querySelectorAll('.sl-readout')].some((e) => /磁層頂日下點10\.9/.test(e.textContent ?? ''))).toBe(true);
    // 日側壓縮選項：切換不拋錯，磁層頂讀數不變（只改磁力線）
    act(() => (host.querySelector('[data-testid=mag3d-compressed]') as HTMLInputElement).click());
    expect(host.querySelector('[data-testid=sl-page-error]')).toBeNull();
    expect([...card.querySelectorAll('.sl-readout')].some((e) => /磁層頂日下點10\.9/.test(e.textContent ?? ''))).toBe(true);
    expect(card.textContent).toMatch(/平面鏡像偶極/);
    // 捕獲粒子：積分後顯示結果與漂移方向；清除後讀數消失
    act(() => (host.querySelector('[data-testid=mag3d-p-launch]') as HTMLButtonElement).click());
    expect(card.textContent).toMatch(/捕獲：繞行約一圈/);
    expect([...card.querySelectorAll('.sl-readout')].some((e) => /掃過經度.*向西/.test(e.textContent ?? ''))).toBe(true);
    act(() => (host.querySelector('[data-testid=mag3d-p-clear]') as HTMLButtonElement).click());
    expect(card.textContent).not.toMatch(/捕獲：繞行約一圈/);
    // Parker 3D 圖層：無控制器時不拋錯、讀數顯示「—」而不是假數值
    const parkerCard = host.querySelector('#exp-parker-3d')!;
    act(() => (host.querySelector('[data-testid=parker3d-visible]') as HTMLInputElement).click());
    expect(host.querySelector('[data-testid=sl-page-error]')).toBeNull();
    expect([...parkerCard.querySelectorAll('.sl-readout')].some((e) => /地球處螺旋角—/.test(e.textContent ?? ''))).toBe(true);
    expect(parkerCard.textContent).toMatch(/只在真實尺度下繪製/);
    // CME 圖層：發射後使用主畫面時間列的階梯流速；無控制器時不拋錯；清除後回到未發射
    const cme = host.querySelector('#exp-cme-3d')!;
    expect(cme.textContent).toMatch(/尚未發射/);
    act(() => (host.querySelector('[data-testid=cme3d-launch]') as HTMLButtonElement).click());
    expect(RATE_LADDER.some((r) => r.daysPerSecond === useAppStore.getState().timeRateDaysPerSecond)).toBe(true);
    expect(useAppStore.getState().scaleMode).toBe('real');
    expect(cme.textContent).toMatch(/傳播中/);
    expect(cme.textContent).toMatch(/本圖層不推定磁暴等級/);
    expect(host.querySelector('[data-testid=sl-page-error]')).toBeNull();
    act(() => (host.querySelector('[data-testid=cme3d-clear]') as HTMLButtonElement).click());
    expect(cme.textContent).toMatch(/尚未發射/);
    act(() => useRouteStore.getState().open('magnetosphere'));
    render(<SpaceLabShell scene={{ controller: null }} />);
    act(() => (host.querySelector('[data-testid=goto-mag3d]') as HTMLButtonElement).click());
    expect(useRouteStore.getState().page).toBe('solar-system');
  });

  it('太空天氣：缺資料顯示「無資料」、卡林頓事件不出現 G 等級數值', () => {
    act(() => useRouteStore.getState().open('space-weather'));
    render(<SpaceLabShell scene={{ controller: null }} />);
    const sel = host.querySelector<HTMLSelectElement>('[data-testid=sw-event]')!;
    act(() => {
      sel.value = 'carrington-1859';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const text = [...host.querySelectorAll('.sl-readout')].map((e) => e.textContent).join('|');
    expect(text).toMatch(/Kp 極大無資料/);
    expect(text).toMatch(/G 等級（由 Kp）無資料/);
    expect(text).toMatch(/Dst 極小無資料/);
    expect(host.textContent).toMatch(/不是觀測資料重播/);
  });
});

describe('原型隔離（不得匯入 React 16／原型 vendor／mock provider）', () => {
  it('spacelab 原始碼不含原型相依', () => {
    const dir = resolve(__dirname);
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n)) files.push(p);
      }
    };
    walk(dir);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/vendor\/react|MockSceneAdapter|MockDataProvider|react-router|from ['"]\.\.\/\.\.\/mocks/);
      expect(src, f).not.toMatch(/new\s+RenderSceneController|new\s+THREE\.WebGLRenderer/);
    }
    expect(bindingFor('EXP-M4-parker')?.status).toBe('available');
  });
});

describe('入口元件不隨父層每幀重繪', () => {
  it('SpaceLabHost 是 memo 元件，且 App 傳入的 scene 為 useMemo 的穩定參考', () => {
    expect((SpaceLabHost as unknown as { $$typeof: symbol }).$$typeof).toBe(Symbol.for('react.memo'));
    // App 訂閱模擬時間、每幀重繪：若直接寫 scene={{ controller }} 會讓開啟中的頁面每幀重新渲染
    const app = readFileSync(resolve(__dirname, '..', 'App.tsx'), 'utf8');
    expect(app).toMatch(/const labScene = useMemo\(\(\) => \(\{ controller \}\), \[controller\]\)/);
    expect(app).toMatch(/<SpaceLabHost scene=\{labScene\} \/>/);
    expect(app).not.toMatch(/scene=\{\{/);
  });
});
