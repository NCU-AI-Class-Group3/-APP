/**
 * 助手可執行的動作（Batch K4）：封閉的允許清單。
 *
 * - 助手（後端建議、前端意圖解析）只能提出這裡列出的動作；`parseAction` 把任何外部資料（unknown）收斂成型別，
 *   不認得的類型、超出範圍的數值、不存在的天體／頁面一律拒絕。語言模型不能產生或執行動作。
 * - 會改變實驗情境的動作（`needsConfirm`）必須先顯示預覽，由使用者確認才執行。
 * - `execute` 執行後**重新讀取世界狀態**回報實際結果（不是回報「我打算做的事」），可復原的動作回傳 `undo`。
 * 不依賴 three；只透過既有 store 與世界 API 操作。
 */
import { useAppStore } from '../app/store';
import { isPageId, type PageId } from '../spacelab/pageIds';
import { useRouteStore } from '../spacelab/routeStore';
import { useLabClock } from '../spacelab/sim/labClock';
import type { SavedView } from '../world/navigation';
import type { WorldSunApi } from '../world/sunRuntime';
import { EVENT_PARAM_LIMITS, checkEventParam, isEventParamKey, useWorldEvent, type EventParamKey } from '../world/worldEvent';

export type Action =
  | { readonly type: 'focus'; readonly bodyId: string }
  | { readonly type: 'returnView' }
  | { readonly type: 'openPage'; readonly page: PageId }
  | { readonly type: 'closePage' }
  | { readonly type: 'setPaused'; readonly paused: boolean }
  | { readonly type: 'setTimeRate'; readonly daysPerSecond: number }
  | { readonly type: 'setScale'; readonly mode: 'real' | 'display' }
  | { readonly type: 'setCameraMode'; readonly mode: 'orbit' | 'free' }
  | { readonly type: 'setDisplayMode'; readonly mode: 'immersive' | 'cinematic' | 'science' | 'teaching' }
  | { readonly type: 'eventStart' }
  | { readonly type: 'sunBand'; readonly band: 'white' | 'halpha' | 'euv' }
  | { readonly type: 'sunCutaway'; readonly on: boolean }
  | { readonly type: 'sunRegion'; readonly op: 'select' | 'goto' | 'launch'; readonly regionId?: string }
  | { readonly type: 'eventFollow'; readonly on: boolean }
  | { readonly type: 'eventView'; readonly target: 'source' | 'pole' }
  | { readonly type: 'eventSeek'; readonly stage: EventStageId }
  | { readonly type: 'eventParam'; readonly key: EventParamKey; readonly value: number }
  | { readonly type: 'compare'; readonly key: EventParamKey; readonly value: number }
  | { readonly type: 'showRun'; readonly which: 'a' | 'b' }
  | { readonly type: 'restore' }
  | { readonly type: 'quiz'; readonly moduleId?: string; readonly templateId?: string }
  | { readonly type: 'formal'; readonly moduleId?: string }
  | { readonly type: 'review' };

export const EVENT_STAGE_IDS = ['flare', 'transit', 'before-arrival', 'arrival', 'response', 'aurora'] as const;
export type EventStageId = (typeof EVENT_STAGE_IDS)[number];
/** 各階段在事件時間軸上的位置（動畫秒；與 spacelab/sim/eventSim.ts 的 LAUNCH 6／TRANSIT 22 相同，Vitest 交叉檢查）。 */
export const EVENT_STAGE_T: Readonly<Record<EventStageId, number>> = { flare: 0, transit: 6.5, 'before-arrival': 26, arrival: 28.5, response: 38, aurora: 51 };
const STAGE_LABEL: Readonly<Record<EventStageId, string>> = { flare: '閃焰與 CME 起始', transit: 'CME 行星際傳播', 'before-arrival': 'CME 抵達地球之前', arrival: 'CME 抵達地球', response: '磁層響應', aurora: '粒子沉降與極光' };
const SUN_BAND_LABEL = { white: '白光', halpha: 'Hα', euv: 'EUV（極紫外）' } as const;
const MODE_LABEL = { immersive: '沉浸', cinematic: '電影', science: '科學', teaching: '教學' } as const;
const TIME_RATE_MAX = 4000;

export interface ActionEnv {
  /** 天體是否存在（由世界層的同一個星曆提供者判斷）。 */
  hasBody(id: string): boolean;
  bodyName(id: string): string;
  previousFocusId(): string | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** 把外部資料收斂成允許清單內的動作；失敗回傳原因字串。 */
export function parseAction(raw: unknown, env: ActionEnv): Action | string {
  if (!isObj(raw) || typeof raw.type !== 'string') return '不是有效的動作';
  switch (raw.type) {
    case 'focus': {
      const id = raw.bodyId;
      if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id) || !env.hasBody(id)) return '找不到這個天體';
      return { type: 'focus', bodyId: id };
    }
    case 'returnView':
      return env.previousFocusId() ? { type: 'returnView' } : '沒有可以返回的上一個觀察對象';
    case 'openPage':
      return typeof raw.page === 'string' && isPageId(raw.page) ? { type: 'openPage', page: raw.page } : '沒有這個頁面';
    case 'closePage':
      return { type: 'closePage' };
    case 'setPaused':
      return typeof raw.paused === 'boolean' ? { type: 'setPaused', paused: raw.paused } : '暫停狀態必須是 true 或 false';
    case 'setTimeRate': {
      const v = raw.daysPerSecond;
      if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > TIME_RATE_MAX) return `時間倍率必須在 ±${TIME_RATE_MAX} 日／秒以內`;
      return { type: 'setTimeRate', daysPerSecond: v };
    }
    case 'setScale':
      return raw.mode === 'real' || raw.mode === 'display' ? { type: 'setScale', mode: raw.mode } : '尺度只有「真實」與「展示」';
    case 'setCameraMode':
      return raw.mode === 'orbit' || raw.mode === 'free' ? { type: 'setCameraMode', mode: raw.mode } : '相機模式只有環繞與自由飛行';
    case 'setDisplayMode':
      return raw.mode === 'immersive' || raw.mode === 'cinematic' || raw.mode === 'science' || raw.mode === 'teaching' ? { type: 'setDisplayMode', mode: raw.mode } : '沒有這個顯示模式';
    case 'eventStart':
      return { type: 'eventStart' };
    case 'sunBand':
      return raw.band === 'white' || raw.band === 'halpha' || raw.band === 'euv' ? { type: 'sunBand', band: raw.band } : '觀測模式只有白光、Hα 與 EUV';
    case 'sunCutaway':
      return typeof raw.on === 'boolean' ? { type: 'sunCutaway', on: raw.on } : '剖面只能開或關';
    case 'sunRegion': {
      if (raw.op !== 'select' && raw.op !== 'goto' && raw.op !== 'launch') return '活動區的操作只有選取、飛過去與啟動 CME';
      if (raw.regionId === undefined) return { type: 'sunRegion', op: raw.op };
      return typeof raw.regionId === 'string' && /^AR-[0-9]{2}$/.test(raw.regionId) ? { type: 'sunRegion', op: raw.op, regionId: raw.regionId } : '活動區編號格式是 AR-01';
    }
    case 'eventView':
      return raw.target === 'source' || raw.target === 'pole' ? { type: 'eventView', target: raw.target } : '視角目標只有來源活動區與極區';
    case 'eventFollow':
      return typeof raw.on === 'boolean' ? { type: 'eventFollow', on: raw.on } : { type: 'eventFollow', on: true };
    case 'eventSeek': {
      const s = EVENT_STAGE_IDS.find((x) => x === raw.stage);
      return s ? { type: 'eventSeek', stage: s } : '沒有這個事件階段';
    }
    case 'eventParam':
    case 'compare': {
      if (typeof raw.key !== 'string' || !isEventParamKey(raw.key)) return '這個參數不在可調整的清單內';
      if (typeof raw.value !== 'number') return '參數值必須是數字';
      const err = checkEventParam(raw.key, raw.value);
      if (err) return err;
      return { type: raw.type, key: raw.key, value: raw.value };
    }
    case 'showRun':
      return raw.which === 'a' || raw.which === 'b' ? { type: 'showRun', which: raw.which } : '只能切換到 A 或 B';
    case 'restore':
      return { type: 'restore' };
    case 'quiz':
      return {
        type: 'quiz',
        ...(typeof raw.moduleId === 'string' && /^M[1-8]$/.test(raw.moduleId) ? { moduleId: raw.moduleId } : {}),
        ...(typeof raw.templateId === 'string' && /^m[1-8]-[a-z-]{2,24}$/.test(raw.templateId) ? { templateId: raw.templateId } : {}),
      };
    case 'formal':
      return typeof raw.moduleId === 'string' && /^M[1-8]$/.test(raw.moduleId) ? { type: 'formal', moduleId: raw.moduleId } : { type: 'formal' };
    case 'review':
      return { type: 'review' };
    default:
      return '這個動作不在允許清單內';
  }
}

/** 會改變實驗情境、需要先預覽並確認的動作。 */
export const needsConfirm = (a: Action): boolean => a.type === 'eventParam' || a.type === 'compare' || a.type === 'restore';

const fmtParam = (key: EventParamKey, v: number): string => `${key === 'bzNt' && v > 0 ? '+' : ''}${v} ${EVENT_PARAM_LIMITS[key].unit}`;

/** 給使用者看的動作說明（按鈕文字）。 */
export function describeAction(a: Action, env: ActionEnv): string {
  switch (a.type) {
    case 'focus':
      return `飛往${env.bodyName(a.bodyId)}`;
    case 'returnView': {
      const p = env.previousFocusId();
      return p ? `回到剛才的${env.bodyName(p)}` : '回到上一個觀察對象';
    }
    case 'openPage':
      return `開啟「${a.page}」頁面`;
    case 'closePage':
      return '回到太陽系主畫面';
    case 'setPaused':
      return a.paused ? '暫停時間' : '繼續播放';
    case 'setTimeRate':
      return `時間倍率設為 ${a.daysPerSecond} 日／秒`;
    case 'setScale':
      return a.mode === 'real' ? '切換成真實比例' : '切換成展示比例';
    case 'setCameraMode':
      return a.mode === 'free' ? '進入自由飛行' : '回到環繞視角';
    case 'setDisplayMode':
      return `切換成${MODE_LABEL[a.mode]}模式`;
    case 'eventStart':
      return '在主世界啟動朝向地球的教學 CME';
    case 'sunBand':
      return `把主世界的太陽切到${SUN_BAND_LABEL[a.band]}（合成外觀）`;
    case 'sunCutaway':
      return a.on ? '在主世界展開太陽內部剖面' : '關閉太陽內部剖面';
    case 'sunRegion':
      return a.op === 'launch' ? `從活動區 ${a.regionId ?? '（目前選取的）'} 啟動教學 CME` : a.op === 'goto' ? `飛到活動區 ${a.regionId ?? '（目前選取的）'} 上空` : `選取活動區 ${a.regionId ?? ''}`;
    case 'eventView':
      return a.target === 'source' ? '飛到這次事件的來源活動區上空' : '飛到地球極區上空（磁力線匯聚、極光橢圓）';
    case 'eventFollow':
      return a.on ? '跟隨 CME 前緣飛行' : '停止跟隨 CME';
    case 'eventSeek':
      return `把事件時間移到「${STAGE_LABEL[a.stage]}」`;
    case 'eventParam':
      return `把${EVENT_PARAM_LIMITS[a.key].label}改成 ${fmtParam(a.key, a.value)}（新的實驗，從頭播放）`;
    case 'compare':
      return `對照實驗：只把${EVENT_PARAM_LIMITS[a.key].label}改成 ${fmtParam(a.key, a.value)}`;
    case 'showRun':
      return `顯示情境 ${a.which.toUpperCase()}`;
    case 'restore':
      return '還原成原本的情境';
    case 'quiz':
      return '出一題練習題';
    case 'formal':
      return '開啟正式評量（教師題庫批改）';
    case 'review':
      return '看我的錯題本與進度';
  }
}

/** 確認前的預覽：改變前後的值，以及不會動到的東西。 */
export function previewAction(a: Action): readonly string[] {
  const ev = useWorldEvent.getState();
  if (a.type === 'compare') {
    const base = ev.comparison ? ev.comparison.a.params : ev.params;
    const l = EVENT_PARAM_LIMITS[a.key];
    return [`原情境 A（保留）：${l.label} ${fmtParam(a.key, base[a.key])}`, `對照情境 B（新增）：${l.label} ${fmtParam(a.key, a.value)}`, '其餘參數、亂數種子與事件時間位置都不變；可隨時還原成 A。'];
  }
  if (a.type === 'eventParam') {
    const l = EVENT_PARAM_LIMITS[a.key];
    return [`${l.label}：${fmtParam(a.key, ev.params[a.key])} → ${fmtParam(a.key, a.value)}`, '這會建立一次新的實驗並從頭播放；目前的對照（若有）會結束。'];
  }
  if (a.type === 'restore') return ev.comparison ? [`回到原情境 A（${ev.comparison.a.label}），結束對照；事件時間位置不變。`] : ['目前沒有進行中的對照。'];
  return [];
}

export interface ActionResult {
  readonly ok: boolean;
  /** 執行後從世界狀態讀回的實際結果。 */
  readonly message: string;
  readonly undo?: { readonly label: string; run(): void };
  /** 這個動作開始了一段飛行：面板據此追蹤並回報「已抵達」或「已取消」。 */
  readonly flight?: { readonly targetId: string; readonly targetName: string };
}

interface WorldLike {
  flyTo(bodyId: string): void;
  goBack(): boolean;
  canGoBack(): boolean;
  captureView(): SavedView | null;
  goToView(v: SavedView): boolean;
  mode(): string;
  setMode(m: 'immersive' | 'cinematic' | 'science' | 'teaching'): void;
  cameraMode(): 'orbit' | 'free';
  setCameraMode(m: 'orbit' | 'free'): void;
  readonly event: { start(): void; seek(tS: number, pause?: boolean): void; follow(on: boolean): void; gotoSource(): void; gotoPole(): void; info(): { tS: number; stageLabel: string; frontRsun: number | null; etaHours: number; following: boolean; standoffRe: number; activity: number } | null };
  readonly sun: WorldSunApi;
}
const world = (): WorldLike | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { __ASTRO_WORLD__?: WorldLike }).__ASTRO_WORLD__);

/** 實驗頁面會蓋住主世界；飛往天體前先回到主畫面。 */
function toWorld(): void {
  const route = useRouteStore.getState();
  if (route.page !== null && route.page !== 'solar-system') route.close();
}

/** 目前停穩的觀察姿態（飛行途中或世界層未載入為 null）。 */
export const captureView = (): SavedView | null => world()?.captureView() ?? null;

/** 回到指定的觀察姿態；沒有姿態紀錄時退回該天體的預設視角。 */
export function returnTo(view: SavedView | null, bodyId: string): void {
  toWorld();
  if (!view || !world()?.goToView(view)) focusBody(bodyId);
}

export function focusBody(id: string): void {
  toWorld();
  const w = world();
  if (w) w.flyTo(id);
  else useAppStore.getState().dispatch({ type: 'focus', bodyId: id });
}

/** 把事件時間軸移到指定位置（事件舞台開啟時由實驗時鐘驅動；未開啟時只記錄位置，開啟後從該處接續）。 */
function seekEvent(tS: number): void {
  const ev = useWorldEvent.getState();
  if (ev.active) {
    const c = useLabClock.getState();
    c.pause();
    c.seek(tS);
  } else {
    ev.sync({ tS, playing: false });
  }
}

/** 執行動作並讀回實際狀態。呼叫前必須已通過 `parseAction`；需要確認的動作由介面確認後才呼叫。 */
export function execute(a: Action, env: ActionEnv): ActionResult {
  const app = useAppStore.getState();
  const route = useRouteStore.getState();
  const ev = useWorldEvent.getState();
  switch (a.type) {
    case 'focus':
    case 'returnView': {
      const target = a.type === 'focus' ? a.bodyId : env.previousFocusId();
      if (!target || !env.hasBody(target)) return { ok: false, message: '找不到要前往的天體。' };
      const before = app.focusId;
      const beforePage = route.page;
      const view = captureView();
      const w = a.type === 'returnView' ? world() : undefined;
      const exact = w?.canGoBack() === true;
      if (!exact && before === target && route.page === null) return { ok: true, message: `目前已經在觀察${env.bodyName(target)}。` };
      if (exact) {
        toWorld();
        w?.goBack();
      } else focusBody(target);
      const now = useAppStore.getState().focusId;
      if (now !== target) return { ok: false, message: `無法前往${env.bodyName(target)}（焦點仍是${env.bodyName(now)}）。` };
      return {
        ok: true,
        message: `已開始${exact ? '返回' : '飛往'}${env.bodyName(target)}：觀察對象已改為${env.bodyName(target)}，相機正在飛${exact ? '回剛才的角度與距離' : '過去'}；世界時間沒有重設。抵達或被取消時我會再告訴你。`,
        flight: { targetId: target, targetName: env.bodyName(target) },
        undo: { label: `回到${env.bodyName(before)}`, run: () => (beforePage ? useRouteStore.getState().open(beforePage) : returnTo(view, before)) },
      };
    }
    case 'openPage': {
      const before = route.page;
      route.open(a.page);
      return { ok: useRouteStore.getState().page === a.page, message: `已開啟「${a.page}」頁面。`, undo: { label: '回到原本的畫面', run: () => (before ? useRouteStore.getState().open(before) : useRouteStore.getState().close()) } };
    }
    case 'closePage': {
      const before = route.page;
      route.close();
      return { ok: true, message: '已回到太陽系主畫面。', ...(before ? { undo: { label: '回到剛才的頁面', run: () => useRouteStore.getState().open(before) } } : {}) };
    }
    case 'setPaused': {
      const before = app.paused;
      app.dispatch({ type: 'setPaused', paused: a.paused });
      if (ev.active) (a.paused ? useLabClock.getState().pause() : useLabClock.getState().play());
      const now = useAppStore.getState().paused;
      return { ok: now === a.paused, message: `世界時間${now ? '已暫停' : '播放中'}${ev.active ? `，事件時間軸${useLabClock.getState().playing ? '播放中' : '已暫停'}（t＝${useLabClock.getState().t.toFixed(1)} 動畫秒）` : ''}。`, undo: { label: before ? '恢復暫停' : '恢復播放', run: () => useAppStore.getState().dispatch({ type: 'setPaused', paused: before }) } };
    }
    case 'setTimeRate': {
      const before = app.timeRateDaysPerSecond;
      app.dispatch({ type: 'setTimeRate', daysPerSecond: a.daysPerSecond });
      const now = useAppStore.getState().timeRateDaysPerSecond;
      return { ok: now === a.daysPerSecond, message: `時間倍率現在是 ${now} 日／秒。`, undo: { label: `改回 ${before} 日／秒`, run: () => useAppStore.getState().dispatch({ type: 'setTimeRate', daysPerSecond: before }) } };
    }
    case 'setScale': {
      const before = app.scaleMode;
      app.dispatch({ type: 'setScale', mode: a.mode });
      const now = useAppStore.getState().scaleMode;
      return { ok: now === a.mode, message: now === 'real' ? '現在是真實比例（大小與距離同一比例）。' : '現在是展示比例（天體放大、距離壓縮，不可用來量測）。', undo: { label: '改回原本的比例', run: () => useAppStore.getState().dispatch({ type: 'setScale', mode: before }) } };
    }
    case 'setCameraMode': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法切換相機模式。' };
      const before = w.cameraMode();
      if (route.page !== null && route.page !== 'solar-system') route.close();
      w.setCameraMode(a.mode);
      const now = w.cameraMode();
      return { ok: now === a.mode, message: now === 'free' ? '已進入自由飛行：W/S 前後、A/D 左右、E/Q 上下、Z/C 滾轉、拖曳轉向、Esc 退出。' : '已回到環繞視角。', undo: { label: before === 'free' ? '回到自由飛行' : '回到環繞視角', run: () => world()?.setCameraMode(before) } };
    }
    case 'setDisplayMode': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法切換顯示模式。' };
      const before = w.mode();
      w.setMode(a.mode);
      const now = w.mode();
      return { ok: now === a.mode, message: `顯示模式現在是「${MODE_LABEL[a.mode]}」。`, undo: { label: '改回原本的模式', run: () => world()?.setMode(before as 'immersive') } };
    }
    case 'eventStart': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法啟動事件。' };
      if (route.page !== null) route.close();
      const had = ev.startJdTdb !== null;
      w.event.start();
      const now = useWorldEvent.getState();
      return { ok: now.startJdTdb !== null, message: `${had ? '已重新' : '已'}在主世界啟動教學 CME（事件 ${now.id}），起點是目前的世界時間；前緣固定朝向地球，依 DBM 前進。這是教學情境，不是預報。` };
    }
    case 'sunBand': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法切換太陽觀測模式。' };
      if (route.page !== null) route.close();
      const before = w.sun.band();
      w.sun.setBand(a.band);
      const far = useAppStore.getState().focusId !== 'sun' ? '（你目前不在太陽附近；說「帶我去太陽」就能看到。）' : '';
      return { ok: w.sun.band() === a.band, message: `太陽現在以${SUN_BAND_LABEL[a.band]}顯示：這是程序化合成的假色外觀，不是儀器影像；相機、時間與選取的活動區都沒變。${far}`, undo: { label: '改回原本的觀測模式', run: () => world()?.sun.setBand(before) } };
    }
    case 'sunCutaway': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法操作剖面。' };
      if (route.page !== null) route.close();
      w.sun.setCutaway({ on: a.on });
      const p = w.sun.probe();
      return { ok: w.sun.cutaway().on === a.on, message: a.on ? `已在主世界展開太陽內部剖面（同一顆太陽、同一台相機）。探針在 r = ${p.rOverR.toFixed(2)} R☉，位於${p.zoneLabel}；讀值是 Model S 標準太陽模型內插，切面顏色是示意。` : '已關閉剖面；相機、時間、觀測模式與選取的活動區都沒變。', undo: { label: a.on ? '關閉剖面' : '重新展開剖面', run: () => world()?.sun.setCutaway({ on: !a.on }) } };
    }
    case 'sunRegion': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法操作活動區。' };
      const id = a.regionId ?? w.sun.selectedRegion()?.id ?? null;
      const r = id ? w.sun.regions().find((x) => x.id === id) : undefined;
      if (!id) return { ok: false, message: '目前沒有選取活動區。先說「選 AR-01」，或在太陽觀測面板選一個。' };
      if (!r) return { ok: false, message: `找不到活動區 ${id}；目前有 ${w.sun.regions().map((x) => x.id).join('、')}。` };
      if (route.page !== null) route.close();
      const geo = r.visibleFromEarth ? `在面向地球的半球，離日面中央 ${r.earthAngleDeg.toFixed(0)}°` : '此刻在太陽背面';
      if (a.op === 'select') {
        w.sun.selectRegion(id);
        return { ok: w.sun.selectedRegion()?.id === id, message: `已選取活動區 ${id}（${geo}）。白光的黑子、Hα 的譜斑、EUV 的磁環足點都是這同一區。` };
      }
      if (a.op === 'goto') {
        w.sun.gotoRegion(id);
        return { ok: w.sun.selectedRegion()?.id === id, message: `正在飛到活動區 ${id} 上空（${geo}）。` };
      }
      w.sun.launchFrom(id);
      const now = useWorldEvent.getState();
      const hits = now.source?.hitsEarth ?? true;
      return { ok: now.startJdTdb !== null && now.source?.regionId === id, message: `已從活動區 ${id} 啟動教學 CME（事件 ${now.id}）：噴發方向離日地連線 ${(now.source?.earthAngleDeg ?? 0).toFixed(0)}°，${hits ? '會掃過地球，可以跟著前緣到地球' : '不會掃過地球——這是「太陽有爆發、地球沒事」的對照，磁層維持平靜'}。教學情境，不是預報。` };
    }
    case 'eventView': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法移動視角。' };
      if (a.target === 'source' && ev.startJdTdb === null) return { ok: false, message: '目前沒有進行中的日地事件，所以沒有來源活動區；先啟動教學 CME。' };
      if (route.page !== null) route.close();
      if (a.target === 'source') w.event.gotoSource();
      else w.event.gotoPole();
      const ok = w.cameraMode() === 'free';
      const info = w.event.info();
      return { ok, message: a.target === 'source' ? '已飛到來源活動區上空（日面上朝向地球的亮斑；位置是教學簡化）。事件與時間都沒有改變。' : `已飛到地球北極區上空的夜側：磁力線在這裡匯聚，綠色光帶是極光橢圓（示意）${info ? `；目前磁層頂日下點 ${info.standoffRe.toFixed(2)} R_E、極光活動度 ${info.activity.toFixed(2)}` : ''}。時間沒有改變，Esc 退出飛行。` };
    }
    case 'eventFollow': {
      const w = world();
      if (!w) return { ok: false, message: '世界層尚未載入，無法跟隨。' };
      if (ev.startJdTdb === null) return { ok: false, message: '目前沒有進行中的日地事件；先啟動教學 CME。' };
      if (route.page !== null) route.close();
      w.event.follow(a.on);
      const info = w.event.info();
      return { ok: info?.following === a.on, message: a.on ? `已進入自由飛行並跟隨 CME 前緣${info?.frontRsun != null ? `（目前距太陽 ${info.frontRsun.toFixed(0)} R☉）` : ''}；仍可自由轉向與推進，Esc 退出。` : '已停止跟隨 CME。', undo: { label: a.on ? '停止跟隨' : '恢復跟隨', run: () => world()?.event.follow(!a.on) } };
    }
    case 'eventSeek': {
      const beforeT = ev.active ? useLabClock.getState().t : ev.tS;
      const t = EVENT_STAGE_T[a.stage];
      const w = world();
      if (route.page !== 'space-weather' && w) {
        // 主世界（或其他頁面）：事件由世界時間驅動，移動世界時間到對應時刻；不重設、不換事件
        const beforeJd = app.simTimeJdTdb;
        const beforePaused = app.paused;
        w.event.seek(t);
        const info = w.event.info();
        return {
          ok: info !== null && Math.abs(info.tS - t) < 0.1,
          message: `世界時間已移到事件的「${STAGE_LABEL[a.stage]}」（事件時間軸 t＝${t} 動畫秒）並暫停${info ? `；${info.frontRsun === null ? 'CME 尚未噴發' : `CME 前緣距太陽 ${info.frontRsun.toFixed(0)} R☉`}，${info.etaHours > 0 ? `約 ${info.etaHours.toFixed(1)} 小時後抵達地球` : '已抵達地球'}` : ''}。`,
          undo: { label: '回到剛才的世界時間', run: () => { useAppStore.getState().dispatch({ type: 'setTime', jdTdb: beforeJd }); useAppStore.getState().dispatch({ type: 'setPaused', paused: beforePaused }); } },
        };
      }
      if (route.page !== 'space-weather') route.open('space-weather');
      if (ev.startJdTdb === null) useWorldEvent.getState().sync({ startJdTdb: app.simTimeJdTdb });
      seekEvent(t);
      return { ok: true, message: `事件時間軸已移到 t＝${t} 動畫秒（${STAGE_LABEL[a.stage]}）並暫停；事件編號 ${useWorldEvent.getState().id} 不變。`, undo: { label: '回到剛才的時間位置', run: () => seekEvent(beforeT) } };
    }
    case 'eventParam': {
      const before = ev.params[a.key];
      ev.setParams({ [a.key]: a.value });
      const now = useWorldEvent.getState();
      const l = EVENT_PARAM_LIMITS[a.key];
      return { ok: now.params[a.key] === a.value, message: `${l.label}現在是 ${fmtParam(a.key, now.params[a.key])}（新的事件 ${now.id}，從頭播放）。`, undo: { label: `改回 ${fmtParam(a.key, before)}`, run: () => useWorldEvent.getState().setParams({ [a.key]: before }) } };
    }
    case 'compare': {
      const err = ev.compare(a.key, a.value);
      if (err) return { ok: false, message: err };
      const now = useWorldEvent.getState();
      const c = now.comparison;
      if (!c || c.b.params[a.key] !== a.value) return { ok: false, message: '對照沒有建立成功。' };
      return {
        ok: true,
        message: `已建立對照：A「${c.a.label}」保留，B「${c.b.label}」正在套用（事件 ${c.b.eventId}）；時間位置維持在 t＝${(now.active ? useLabClock.getState().t : now.tS).toFixed(1)} 動畫秒。${now.active ? '' : '日地事件舞台目前未開啟，結果由模型重算；到「太空天氣」頁可看到畫面變化。'}`,
        undo: { label: '還原成原情境 A', run: () => useWorldEvent.getState().restore() },
      };
    }
    case 'showRun': {
      if (!ev.comparison) return { ok: false, message: '目前沒有進行中的對照。' };
      ev.showRun(a.which);
      const c = useWorldEvent.getState().comparison;
      return { ok: c?.active === a.which, message: `畫面現在套用情境 ${a.which.toUpperCase()}「${c ? c[a.which].label : ''}」。` };
    }
    case 'restore': {
      const c = ev.comparison;
      if (!c) return { ok: false, message: '目前沒有進行中的對照，情境沒有改變。' };
      ev.restore();
      const now = useWorldEvent.getState();
      return { ok: now.comparison === null && now.id === c.a.eventId, message: `已還原成原情境（事件 ${now.id}，${EVENT_PARAM_LIMITS[c.changedKey].label} ${fmtParam(c.changedKey, now.params[c.changedKey])}）。`, undo: { label: '重新套用對照 B', run: () => void useWorldEvent.getState().compare(c.changedKey, c.b.params[c.changedKey]) } };
    }
    case 'quiz':
    case 'formal':
    case 'review':
      // 由面板自己處理（出題、切到進度分頁）
      return { ok: true, message: '' };
  }
}
