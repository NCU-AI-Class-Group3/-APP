/**
 * SpaceLab P1D 來源紀錄（只收「實際看過」的來源；書目細節未核對者在 note 說明，不補寫）。
 * 取得日皆為本輪實際查閱日。大檔／影像不入庫。
 */
import type { SourceRef } from './types';

export const SOURCES = {
  snodgrassUlrich1990: {
    id: 'snodgrassUlrich1990',
    title: 'Snodgrass & Ulrich (1990)：太陽光球 Doppler 特徵的自轉剖面 ω(φ)=A+B·sin²φ+C·sin⁴φ',
    accessedOn: '2026-12-18',
    note:
      '係數 A=14.713、B=−2.396、C=−1.787（deg/day，恆星）由專案負責人指定，並與 2026-12-18 的網路搜尋摘要（Mount Wilson 論文表、Imperial 表、JSol’Ex 文章）一致；' +
      '未取得原論文全文，書目卷頁未核對，故不寫入。適用於光球 Doppler 特徵；不同示蹤物（黑子、磁特徵、日冕）係數不同。',
  },
  ervin2022: {
    id: 'ervin2022',
    title: 'Ervin et al. (2022), AJ 163, 272：Leveraging space-based data from the nearest Solar-type star…',
    url: 'https://arxiv.org/pdf/2204.09014',
    accessedOn: '2026-12-18',
    note: '搜尋摘要稱該文列出 14.713、2.293、1.787（與 B、C 的符號／數值不同，可能是不同公式形式）；本輪未讀全文，僅作為「二手來源之間存在差異」的紀錄，不作為採用值。',
  },
  nasaSdoChannels: {
    id: 'nasaSdoChannels',
    title: 'NASA SDO — Data channels（AIA／HMI 波段表）',
    url: 'https://sdo.gsfc.nasa.gov/data/channels.php',
    accessedOn: '2026-12-18',
    note: '以 WebFetch 擷取頁面表格；離子名稱羅馬數字大小寫已標準化（頁面原文為小寫 i/ii/iv…），其餘依頁面。',
  },
  iauWgccre2015: {
    id: 'iauWgccre2015',
    title: 'Archinal et al. (2018), Report of the IAU WGCCRE: 2015, Celest. Mech. Dyn. Astron. 130:22',
    url: 'https://doi.org/10.1007/s10569-017-9805-5',
    accessedOn: '2026-12-18',
    note:
      '太陽自轉軸 α0=286.13°、δ0=63.87° 由 2026-12-18 搜尋摘要（含該報告與維基百科）確認；本輪嘗試讀取 PDF 但取得的只是單頁 CrossMark 檔，' +
      '**未讀到原表**，因此 W0 與自轉率 Ẇ 未採用。該報告的建議值只在指定期間有效。',
  },
  livingReviewsActiveRegions: {
    id: 'livingReviewsActiveRegions',
    title: 'Evolution of Active Regions（Living Reviews in Solar Physics，DOI 10.1007/lrsp-2015-1）',
    url: 'https://link.springer.com/article/10.1007/lrsp-2015-1',
    accessedOn: '2026-12-18',
    note: '只讀到搜尋摘要（蝴蝶圖、Joy、Hale 為發電機模型的支柱）；作者、卷頁與全文未核對，僅作定性依據。',
  },
  haleLawSecondary: {
    id: 'haleLawSecondary',
    title: 'Hale polarity law／Joy law 的定性敘述（搜尋摘要：維基百科 Hale’s law／Joy’s law、McClintock 2016、arXiv:1809.08980）',
    url: 'https://en.wikipedia.org/wiki/Hale%27s_law',
    accessedOn: '2026-12-18',
    note: '同一半球領先極性相同、跨赤道相反、每週期反轉；Joy 為統計定律、個別區域散布大。具體極性符號（哪個半球哪個週期為正）本輪未查證。',
  },
  handoutSporer: {
    id: 'handoutSporer',
    title: '課程講義 0917 p28（蝴蝶圖 35°→5° 趨勢；經 CURRICULUM.md 轉述）',
    accessedOn: '2026-12-17',
    note: '講義中文內文未逐頁核對（CURRICULUM 讀取限制）；僅作趨勢量級，非文獻數值。',
  },
  sidcCycle25Wikipedia: {
    id: 'sidcCycle25Wikipedia',
    title: '維基百科 List of solar cycles（轉述 SIDC：第 25 週期自 2019 年 12 月起）',
    url: 'https://en.wikipedia.org/wiki/List_of_solar_cycles',
    accessedOn: '2026-12-18',
    note: '只到「月」的解析度；SIDC 原始公告未直接讀取。',
  },
  p1bCarryover: {
    id: 'p1bCarryover',
    title: 'P1B 程式註解中的示意值（sunSpots.ts）',
    accessedOn: '2026-12-18',
    note: '沿用先前版本的示意參數，無文獻依據；一律 pending。',
  },
} as const satisfies Record<string, SourceRef>;

export type SourceId = keyof typeof SOURCES;
