import { useAppStore } from '../app/store';
import { useRouteStore } from '../spacelab/routeStore';
import type { WorldApi } from './install';
import { useWorldEvent } from './worldEvent';

/**
 * 課程實驗 → 主世界的對應畫面（J）：同一顆太陽、同一個地球、同一次日地事件。
 *
 * - 已有進行中的事件就沿用（同一個 ID 與參數），只把時間移到要看的階段；沒有才啟動教學事件。
 * - 課程進度（步驟、預測）留在 guideStore，離開實驗頁不會清掉；主世界有「回到課程實驗」可以接續。
 */
export interface LessonView {
  readonly label: string;
  readonly look: string;
  readonly run: (w: WorldApi) => void;
}

const sun = (w: WorldApi, band: 'white' | 'halpha' | 'euv', cutaway = false): void => {
  w.flyTo('sun');
  w.sun.setBand(band);
  w.sun.setCutaway({ on: cutaway });
};
const eventAt = (w: WorldApi, tS: number): void => {
  const s = useWorldEvent.getState();
  if (s.startJdTdb === null) w.event.start();
  w.event.seek(tS);
};

export const LESSON_VIEWS: Readonly<Record<string, LessonView>> = {
  'EXP-M1-interior': { label: '太陽內部剖面', look: '切口裡由內而外：亮白核心、橙色輻射層、對流層底的亮線', run: (w) => sun(w, 'white', true) },
  'EXP-M1-rotation': { label: '太陽自轉（1 秒＝1 天）', look: '活動區隨自轉由東緣移向西緣', run: (w) => { sun(w, 'white'); useAppStore.getState().dispatch({ type: 'setTimeRate', daysPerSecond: 1 }); useAppStore.getState().dispatch({ type: 'setPaused', paused: false }); } },
  'EXP-M2-atmosphere': { label: '色球（Hα 合成外觀）', look: '譜斑、暗條與臨邊的日珥', run: (w) => sun(w, 'halpha') },
  'EXP-M2-bands': { label: '日冕（EUV 合成外觀）', look: '活動區上方的磁環；再到「太陽觀測」切換三種波段比較同一位置', run: (w) => sun(w, 'euv') },
  'EXP-M3-cycle': { label: '太陽黑子（白光）', look: '黑子分布在低緯度兩側的活動帶', run: (w) => sun(w, 'white') },
  'EXP-M3-magnetic': { label: '活動區磁環（EUV）', look: '磁環連接同一活動區的兩個極性', run: (w) => sun(w, 'euv') },
  'EXP-M4-parker': { label: 'CME 在行星際空間傳播', look: '前緣乘著太陽風往外；讀出距離與速度', run: (w) => { eventAt(w, 15); w.event.follow(true); } },
  'EXP-M5-pressure': { label: 'CME 抵達後被壓縮的磁層', look: '磁層頂日下點距離比平靜時小', run: (w) => { eventAt(w, 32); w.flyTo('earth'); } },
  'EXP-M5-lshell': { label: '地球極區上空的磁力線', look: '磁力線在極區匯聚：L 殼越大，足點緯度越高', run: (w) => w.event.gotoPole() },
  'EXP-M5-mirror': { label: '地球極區上空的磁力線', look: '磁力線匯聚處磁場變強，帶電粒子在這裡折返', run: (w) => w.event.gotoPole() },
  'EXP-M6-indices': { label: '磁層響應階段的地球', look: '磁尾被拉長、極光活動度上升', run: (w) => { eventAt(w, 38); w.flyTo('earth'); } },
  'EXP-M6-aurora': { label: '極光橢圓', look: '綠色光帶繞著磁極，不是繞著地理北極', run: (w) => { eventAt(w, 51); w.event.gotoPole(); } },
  'EXP-M7-radio': { label: '極區上空（夜側）', look: '日夜交界：電離層的密度隨日照改變', run: (w) => w.event.gotoPole() },
  'EXP-M7-fountain': { label: '地球日側', look: '赤道兩側是電離層噴泉效應發生的位置（主世界不畫電離層密度）', run: (w) => w.flyTo('earth') },
  'EXP-M8-impact': { label: 'CME 抵達地球之前', look: '從這一刻繼續播放，看前緣抵達與磁層被壓縮', run: (w) => { eventAt(w, 26); w.flyTo('earth'); } },
};

const world = (): WorldApi | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { __ASTRO_WORLD__?: WorldApi }).__ASTRO_WORLD__);

/** 離開實驗頁並把主世界帶到對應的天體、視角與事件階段；世界層還沒載入時回傳 false、停在原頁。 */
export async function openLessonView(experimentId: string): Promise<boolean> {
  const v = LESSON_VIEWS[experimentId];
  const w = world();
  if (!v || !w) return false;
  useRouteStore.getState().close();
  // 實驗頁的時鐘交還世界時間之後再定位，否則會被交接覆蓋
  const frame = (): Promise<void> => new Promise((r) => setTimeout(r, 30));
  for (let i = 0; i < 100 && useWorldEvent.getState().active; i += 1) await frame();
  const f0 = window.__ASTRO_DEBUG__?.frames ?? 0;
  for (let i = 0; i < 100 && (window.__ASTRO_DEBUG__?.frames ?? 0) < f0 + 2; i += 1) await frame();
  v.run(w);
  return true;
}
