/**
 * 歷史太空天氣事件摘要（SL-M8）。
 *
 * 資料誠實聲明：以下為廣泛引用的**事件摘要值**（日期、閃焰等級、Dst 極小值、Kp 極大值），
 * 本輪**未**逐筆下載 WDC Kyoto／GFZ／NOAA 原始序列核對，全部標為 `secondary`。
 * - 不含逐時觀測序列，因此「歷史事件重播」僅為摘要時間軸，**不是觀測資料重播**。
 * - 未知或不確定的欄位為 null；UI 必須顯示「無資料」，不得補值。
 * - Dst 為 WDC Kyoto 指數（1957 年起）；1859 事件只有後人重建估計，範圍很大，不列單一數值。
 */
import type { VerificationStatus } from '../types';

export interface SpaceWeatherEvent {
  readonly id: string;
  readonly name: string;
  /** 主要磁暴日期（UTC，YYYY-MM-DD）。 */
  readonly stormDate: string;
  /** 相關最大閃焰等級（GOES；無儀器紀錄為 null）。 */
  readonly flareClass: string | null;
  readonly flareDate: string | null;
  /** Dst 極小值（nT）；無可靠單一數值為 null。 */
  readonly dstMinNt: number | null;
  /** 行星際 Kp 極大值（0–9）；無資料為 null。 */
  readonly kpMax: number | null;
  /** CME 由太陽到地球的約略傳播時間（小時）；不確定為 null。 */
  readonly transitHours: number | null;
  readonly impacts: readonly string[];
  readonly status: VerificationStatus;
  readonly sourceIds: readonly string[];
  readonly note: string;
}

export const SPACE_WEATHER_EVENTS: readonly SpaceWeatherEvent[] = [
  {
    id: 'carrington-1859',
    name: '卡林頓事件',
    stormDate: '1859-09-02',
    flareClass: null,
    flareDate: '1859-09-01',
    dstMinNt: null,
    kpMax: null,
    transitHours: 17.6,
    impacts: ['電報系統故障與火花', '低緯地區可見極光'],
    status: 'secondary',
    sourceIds: ['historicalEventsSecondary'],
    note: '早於 Dst／Kp／GOES 紀錄；強度僅有後人依地磁儀紀錄的重建估計（各研究差異很大），本表不列數值。白光閃焰由 Carrington 與 Hodgson 目視紀錄；傳播時間約 17.6 小時為常引用值。',
  },
  {
    id: 'quebec-1989',
    name: '1989 年 3 月魁北克大停電磁暴',
    stormDate: '1989-03-13',
    flareClass: null,
    flareDate: null,
    dstMinNt: -589,
    kpMax: 9,
    transitHours: null,
    impacts: ['Hydro-Québec 電網崩潰，停電約 9 小時', '衛星姿態與通訊異常'],
    status: 'secondary',
    sourceIds: ['historicalEventsSecondary'],
    note: 'Dst 極小值 −589 nT 為常引用的 Kyoto 最終值（太空時代最強）；相關閃焰等級本輪未核對，不列。',
  },
  {
    id: 'halloween-2003',
    name: '2003 年萬聖節磁暴',
    stormDate: '2003-10-30',
    flareClass: 'X17.2',
    flareDate: '2003-10-28',
    dstMinNt: -383,
    kpMax: 9,
    transitHours: 19,
    impacts: ['瑞典馬爾默短暫停電', '多顆衛星異常；航班改道', 'GNSS 增強系統服務中斷'],
    status: 'secondary',
    sourceIds: ['historicalEventsSecondary'],
    note: '10/28 X17.2 閃焰之 CME 約 19 小時抵達；10/30 Dst 極小 −383 nT。同期 11/04 另有飽和的超大閃焰（估計 X28 以上），不在本列。',
  },
  {
    id: 'st-patrick-2015',
    name: '2015 年聖派翠克節磁暴',
    stormDate: '2015-03-17',
    flareClass: null,
    flareDate: '2015-03-15',
    dstMinNt: -223,
    kpMax: 8,
    transitHours: null,
    impacts: ['第 24 週期最強磁暴之一；中緯度可見極光', 'GNSS 定位誤差增加'],
    status: 'secondary',
    sourceIds: ['historicalEventsSecondary'],
    note: 'Dst 極小值常見 −223 nT（臨時值）與 −234 nT（最終值）兩種引用，本表採前者並於此註明差異；驅動閃焰僅 C 級，等級未核對不列。',
  },
  {
    id: 'september-2017',
    name: '2017 年 9 月太陽活動',
    stormDate: '2017-09-08',
    flareClass: 'X9.3',
    flareDate: '2017-09-06',
    dstMinNt: null,
    kpMax: 8,
    transitHours: null,
    impacts: ['日照面 HF 通訊中斷（R3）', '9/10 另有 X8.2 閃焰與地面粒子增強事件'],
    status: 'secondary',
    sourceIds: ['historicalEventsSecondary'],
    note: 'X9.3 為第 24 週期最大閃焰。Dst 極小值本輪未核對（常見引用約 −120 nT 量級），不列數值。',
  },
  {
    id: 'gannon-2024',
    name: '2024 年 5 月磁暴（Gannon storm）',
    stormDate: '2024-05-11',
    flareClass: 'X5.8',
    flareDate: '2024-05-11',
    dstMinNt: -412,
    kpMax: 9,
    transitHours: null,
    impacts: ['2003 年以來首次 G5；極低緯度可見極光', '精準農業 GNSS 定位中斷', '低軌衛星阻力增加'],
    status: 'secondary',
    sourceIds: ['historicalEventsSecondary'],
    note: '活動區 AR 13664 連續多次 X 級閃焰與多個 CME。Dst 極小 −412 nT 為常引用的臨時值，可能隨最終值修訂。',
  },
];

export function eventById(id: string): SpaceWeatherEvent | undefined {
  return SPACE_WEATHER_EVENTS.find((e) => e.id === id);
}
