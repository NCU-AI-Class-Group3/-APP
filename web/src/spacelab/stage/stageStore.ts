import { create } from 'zustand';
import { DEFAULT_MAGNETO, type MagnetoPhase, type WindState } from '../sim/magnetoSim';
import type { WindView } from '../sim/windSim';

/** 舞台介面狀態與各實驗的共用參數：3D 動畫、圖表與讀數讀同一份（改一處，三者同步）。 */
interface StageUiState {
  /** 右側面板收合：只留 3D 場景與播放列。 */
  readonly panelHidden: boolean;
  /** 使用者強制改用 2D 版面（不啟用 3D 舞台）。 */
  readonly flat: boolean;
  /** 目前實驗宣告的教學時間壓縮說明（顯示在播放列）。 */
  readonly timeNote: string;
  readonly caption: string;
  setPanelHidden: (v: boolean) => void;
  setFlat: (v: boolean) => void;
  setTimeNote: (s: string) => void;
  setCaption: (s: string) => void;
}

export const useStageUi = create<StageUiState>()((set) => ({
  panelHidden: false,
  flat: false,
  timeNote: '',
  caption: '',
  setPanelHidden: (panelHidden) => set({ panelHidden }),
  setFlat: (flat) => set({ flat, panelHidden: false }),
  setTimeNote: (timeNote) => set({ timeNote }),
  setCaption: (caption) => set({ caption }),
}));

export interface WindTracked {
  readonly radiusRsun: number;
  readonly speedKmS: number;
  readonly mach: number;
}

interface WindLabState {
  readonly temperatureMK: number;
  readonly densityCm3: number;
  readonly view: WindView;
  readonly showParticles: boolean;
  readonly showSpiral: boolean;
  readonly showCritical: boolean;
  /** 被追蹤電漿團的即時狀態（約 5 Hz）；舞台未啟用時為 null。 */
  readonly tracked: WindTracked | null;
  /** CME 初速（km/s）與噴發的動畫時刻（null＝尚未噴發）；前緣即時狀態約 5 Hz。 */
  readonly cmeV0KmS: number;
  readonly cmeLaunchT: number | null;
  readonly cmeFront: { readonly radiusRsun: number; readonly speedKmS: number; readonly dbm: boolean } | null;
  set: (p: Partial<Pick<WindLabState, 'temperatureMK' | 'densityCm3' | 'view' | 'showParticles' | 'showSpiral' | 'showCritical' | 'tracked' | 'cmeV0KmS' | 'cmeLaunchT' | 'cmeFront'>>) => void;
}

export const useWindLab = create<WindLabState>()((set) => ({
  temperatureMK: 1,
  densityCm3: 5,
  view: 'near',
  showParticles: true,
  showSpiral: true,
  showCritical: true,
  tracked: null,
  cmeV0KmS: 1200,
  cmeLaunchT: null,
  cmeFront: null,
  set: (p) => set(p),
}));

export interface MagnetoLive {
  readonly phase: MagnetoPhase;
  readonly standoffRe: number;
  readonly bowShockRe: number;
  readonly pressureNPa: number;
  readonly bzNt: number;
  readonly activity: number;
  readonly arrivalS: number | null;
  readonly particles: number;
  /** 模擬目前所在的動畫時間；拖曳時間軸後會落後時鐘一小段時間（快轉中）。 */
  readonly simT: number;
}

export type MagnetoShot = 'overview' | 'dayside' | 'inner' | 'aurora';

interface MagnetoLabState {
  readonly storm: WindState;
  readonly showWind: boolean;
  readonly showField: boolean;
  readonly showBoundaries: boolean;
  readonly showTrapped: boolean;
  readonly showAurora: boolean;
  readonly shot: MagnetoShot;
  readonly live: MagnetoLive | null;
  set: (p: Partial<Pick<MagnetoLabState, 'storm' | 'showWind' | 'showField' | 'showBoundaries' | 'showTrapped' | 'showAurora' | 'shot' | 'live'>>) => void;
}

export const useMagnetoLab = create<MagnetoLabState>()((set) => ({
  storm: DEFAULT_MAGNETO.storm,
  showWind: true,
  showField: true,
  showBoundaries: true,
  showTrapped: true,
  showAurora: true,
  shot: 'overview',
  live: null,
  set: (p) => set(p),
}));
