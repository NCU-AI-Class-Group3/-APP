import { create } from 'zustand';

/**
 * 主世界太陽觀測的狀態（E–L 17:00 輪；不依賴 three）。
 *
 * 觀測模式、剖面與選取的活動區是世界狀態的一部分：HUD、助教動作與場景快照讀寫同一份，
 * 繪製由延遲載入的 world/visuals/sunObserve.ts 依此更新（沒有第二套世界或相機）。
 * 三種模式都是**程序化合成外觀**，不是儀器影像；Hα 與 EUV 的顏色是假色（增強色彩）。
 */
export type SunBand = 'white' | 'halpha' | 'euv';

export const SUN_BANDS: Readonly<Record<SunBand, { label: string; layer: string; shows: string; legend: readonly string[]; note: string }>> = {
  white: {
    label: '白光',
    layer: '光球（約 5800 K）',
    shows: '米粒組織、黑子（本影與半影）、光斑、臨邊昏暗',
    legend: ['暗斑＝黑子：磁場強、對流受抑制，比周圍冷約 1500 K', '亮斑＝光斑（活動區周圍的磁通量管）', '邊緣較暗＝臨邊昏暗（斜看只看到較高較冷的層）'],
    note: '合成外觀：程序化的米粒與示意的活動區佈局，不是即時影像。',
  },
  halpha: {
    label: 'Hα',
    layer: '色球（656.3 nm，約 1 萬 K）',
    shows: '色球網絡、譜斑（活動區亮區）、暗條、日面邊緣的日珥與針狀體',
    legend: ['深紅色＝假色（單一譜線的亮度以紅色呈現）', '亮區＝譜斑：活動區上方較熱的色球', '暗色細線＝暗條：懸在日面上方較冷較密的電漿，轉到邊緣外就是發亮的日珥', '邊緣亮環＝針狀體與色球厚度'],
    note: '合成外觀（假色）：暗條、譜斑位置跟隨同一組示意活動區；不是望遠鏡影像。',
  },
  euv: {
    label: 'EUV',
    layer: '日冕（17.1 nm 附近，約 100 萬 K）',
    shows: '活動區的高溫磁環、冕洞、臨邊增亮；光球與黑子本身看不到',
    legend: ['金黃色＝假色（沿用 17.1 nm 影像常見的配色）', '亮弧＝沿磁環的高溫電漿，足點落在同一組活動區', '兩極較暗＝冕洞：磁力線向外開放、電漿密度低（示意）', '邊緣較亮＝光學薄的日冕沿視線累積'],
    note: '合成外觀（假色、增強對比）：磁環與冕洞為示意，不能用來判讀真實日冕。',
  },
};

export interface SunCutaway {
  readonly on: boolean;
  /** 切開的楔形角度（度）。 */
  readonly wedgeDeg: number;
  /** 顯示能量傳遞動畫（輻射層光子隨機行走、對流層翻騰；示意）。 */
  readonly energy: boolean;
  /** 探針位置 r/R☉（0–1）。 */
  readonly probeR: number;
}

interface SunObserveState {
  readonly band: SunBand;
  readonly cutaway: SunCutaway;
  /** 選取的活動區（持續 ID，例如 AR-03）；沒有選取為 null。 */
  readonly regionId: string | null;
  readonly markers: boolean;
  setBand: (b: SunBand) => void;
  setCutaway: (p: Partial<SunCutaway>) => void;
  selectRegion: (id: string | null) => void;
  setMarkers: (on: boolean) => void;
  /** 還原成預設觀測（白光、關閉剖面；保留選取的活動區）。 */
  reset: () => void;
}

export const DEFAULT_CUTAWAY: SunCutaway = { on: false, wedgeDeg: 90, energy: true, probeR: 0.5 };
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, Number.isFinite(x) ? x : a));

export const useSunObserve = create<SunObserveState>()((set) => ({
  band: 'white',
  cutaway: DEFAULT_CUTAWAY,
  regionId: null,
  markers: true,
  setBand: (band) => set({ band }),
  setCutaway: (p) => set((s) => ({ cutaway: { ...s.cutaway, ...p, wedgeDeg: clamp(p.wedgeDeg ?? s.cutaway.wedgeDeg, 40, 180), probeR: clamp(p.probeR ?? s.cutaway.probeR, 0, 1) } })),
  selectRegion: (regionId) => set({ regionId }),
  setMarkers: (markers) => set({ markers }),
  reset: () => set((s) => ({ band: 'white', cutaway: { ...DEFAULT_CUTAWAY, probeR: s.cutaway.probeR } })),
}));

/** 是否有任何非預設的太陽觀測狀態（決定要不要載入觀測模組）。 */
export const sunObserveActive = (s: Pick<SunObserveState, 'band' | 'cutaway' | 'regionId'> = useSunObserve.getState()): boolean => s.band !== 'white' || s.cutaway.on || s.regionId !== null;
