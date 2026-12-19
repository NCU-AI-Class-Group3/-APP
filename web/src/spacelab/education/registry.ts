/**
 * 教學實驗 → 正式實作的對照（SL-EDU 的 15 項實驗）。
 * Education Pack 內所有實驗原標 `not_implemented`；此處逐項對應到 SpaceLab 頁面與正式科學 API。
 * `available`：已接上正式科學模組並有單元測試；`partial`：可操作但部分需求（列於 gaps）未完成；
 * `unavailable`：未實作，只提供教材的紙筆替代方案。不得因為有頁面就標 available。
 */
import type { PageId } from '../pageIds';

export type { PageId } from '../pageIds';
export { isPageId } from '../pageIds';

export interface ExperimentBinding {
  readonly experimentId: string;
  readonly page: PageId;
  /** 頁內區塊錨點（元素 id）。 */
  readonly anchor: string;
  readonly status: 'available' | 'partial' | 'unavailable';
  /** 使用的正式科學 API（`web/src/science`）。 */
  readonly api: readonly string[];
  readonly gaps: readonly string[];
}

export const EXPERIMENT_BINDINGS: readonly ExperimentBinding[] = [
  { experimentId: 'EXP-M1-interior', page: 'interior', anchor: 'exp-interior', status: 'available', api: ['interior.interiorAt', 'interior.interiorZone', 'interior.ppChainEnergy'], gaps: [] },
  { experimentId: 'EXP-M1-rotation', page: 'solar-lab', anchor: 'exp-rotation', status: 'available', api: ['siderealRateDegPerDay', 'siderealPeriodDays', 'shearLagDeg'], gaps: ['3D 日面未依緯度做差動剪切動畫（圖表與讀數為正式模型）'] },
  { experimentId: 'EXP-M2-atmosphere', page: 'interior', anchor: 'exp-atmosphere', status: 'partial', api: [], gaps: ['大氣溫度—高度剖面無正式來源資料（未收錄 VAL-C 等模型表），僅提供分層概念與講義量級；不繪製數值剖面'] },
  { experimentId: 'EXP-M2-bands', page: 'solar-lab', anchor: 'exp-bands', status: 'partial', api: ['SDO_CHANNELS'], gaps: ['波段表為 NASA SDO 頁面資料；3D 場景未提供逐波段合成影像（僅白光概念渲染），不提供真實儀器影像'] },
  { experimentId: 'EXP-M3-cycle', page: 'solar-lab', anchor: 'exp-cycle', status: 'available', api: ['cycleState', 'sporerMeanLatitudeDeg', 'leadingPolarity'], gaps: ['蝴蝶圖為 Spörer 線性趨勢的合成示意，非黑子觀測紀錄'] },
  { experimentId: 'EXP-M3-magnetic', page: 'sunspots', anchor: 'exp-magnetic', status: 'available', api: ['createMagneticModel', 'traceFromFootpoint', 'joyTiltDeg', 'leadingPolarity'], gaps: ['場強為無因次示意值，不換算 Tesla／Gauss；磁能估算未實作'] },
  { experimentId: 'EXP-M4-parker', page: 'solar-wind', anchor: 'exp-parker', status: 'available', api: ['parker.createParkerWind', 'parker.parkerSpiralAngleRad', 'parker.parkerMach'], gaps: [] },
  { experimentId: 'EXP-M5-pressure', page: 'magnetosphere', anchor: 'exp-pressure', status: 'available', api: ['magnetopause.shue1998', 'magnetopause.bowShockStandoffRe', 'parker.dynamicPressureNPa'], gaps: [] },
  { experimentId: 'EXP-M5-lshell', page: 'magnetosphere', anchor: 'exp-lshell', status: 'available', api: ['earthDipole.traceDipoleLine', 'earthDipole.lShell', 'earthDipole.invariantLatitudeRad'], gaps: [] },
  { experimentId: 'EXP-M5-mirror', page: 'magnetosphere', anchor: 'exp-mirror', status: 'available', api: ['boris.integrateTrajectory', 'mirror.dipoleLossConeRad', 'mirror.mirrorLatitudeRad', 'mirror.driftPeriodApproxS'], gaps: [] },
  { experimentId: 'EXP-M6-indices', page: 'space-weather', anchor: 'exp-indices', status: 'partial', api: ['swScales.gScaleFromKp', 'swScales.dstStormClass', 'dst.integrateDst'], gaps: ['無 Kp／Dst／AE 逐時觀測序列；Dst 曲線為經驗模型對假設太陽風的反應（非觀測、非預報）；AE 指數無資料'] },
  { experimentId: 'EXP-M6-aurora', page: 'aurora-ionosphere', anchor: 'exp-aurora', status: 'partial', api: ['aurora.conceptualOval', 'aurora.AURORAL_EMISSIONS'], gaps: ['極光橢圓為概念模型，未實作 Feldstein–Starkov／OVATION 等經驗模型'] },
  { experimentId: 'EXP-M7-radio', page: 'aurora-ionosphere', anchor: 'exp-radio', status: 'available', api: ['ionosphere.plasmaFrequencyHz', 'ionosphere.reflectionHeightKm', 'ionosphere.chapmanDensityM3'], gaps: ['層參數為教學典型值，非 IRI 或觀測'] },
  { experimentId: 'EXP-M7-fountain', page: 'aurora-ionosphere', anchor: 'exp-fountain', status: 'partial', api: ['ionosphere.fountainRelativeDensity'], gaps: ['形狀示意，無 E×B 漂移與擴散的物理計算；無 TEC 觀測資料'] },
  { experimentId: 'EXP-M8-impact', page: 'space-weather', anchor: 'exp-impact', status: 'partial', api: ['dbm.dbmArrival', 'swScales.rScaleFromXrayFlux', 'swEvents.SPACE_WEATHER_EVENTS'], gaps: ['歷史事件為摘要值（secondary），非觀測序列重播；無即時資料連線（離線狀態明示）'] },
];

export function bindingFor(experimentId: string): ExperimentBinding | undefined {
  return EXPERIMENT_BINDINGS.find((b) => b.experimentId === experimentId);
}

export const PAGES: readonly { id: PageId; title: string; group: string; docked: boolean }[] = [
  { id: 'home', title: 'SpaceLab 首頁', group: '總覽', docked: false },
  { id: 'solar-system', title: '太陽系探索', group: '總覽', docked: true },
  { id: 'solar-lab', title: '太陽物理實驗室', group: '太陽', docked: true },
  { id: 'interior', title: '太陽內部與大氣', group: '太陽', docked: false },
  { id: 'sunspots', title: '黑子與磁場', group: '太陽', docked: true },
  { id: 'solar-wind', title: '太陽風與日球層', group: '日地空間', docked: false },
  { id: 'magnetosphere', title: '地球磁層', group: '日地空間', docked: false },
  { id: 'aurora-ionosphere', title: '極光與電離層', group: '日地空間', docked: false },
  { id: 'space-weather', title: '太空天氣', group: '日地空間', docked: false },
  { id: 'courses', title: '互動課程', group: '學習', docked: false },
  { id: 'sources', title: '科學資料來源', group: '學習', docked: false },
  { id: 'assistant', title: 'AI 教學助手', group: '學習', docked: false },
  { id: 'settings', title: '系統設定', group: '系統', docked: false },
];
