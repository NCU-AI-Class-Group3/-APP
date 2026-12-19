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
    url: 'https://articles.adsabs.harvard.edu/pdf/1990ApJ...351..309S',
    note: '原文 ApJ 351:309–316，p309 摘要與 p315 Table 1（頁面圖像）已核對。Doppler residuals 2.972、−0.484、−0.361 μrad/s；不同示蹤物係數不同。',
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
  naifSunPck: {
    id: 'naifSunPck',
    title: 'NASA/JPL NAIF pck00011.tpc (2022-12-27), Sun orientation constants',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc',
    accessedOn: '2026-12-18',
    note: '直接核對 BODY10_POLE_RA/DEC/PM；2015 IAU 報告未更動太陽方向值。W 仍由呼叫端提供。',
  },
  chenHale2025: {
    id: 'chenHale2025',
    title: 'Chen et al. (2025), Statistical Analyses of Solar Active Regions in SDO/HMI Magnetograms Detected by the Unsupervised Machine Learning Method DSARD',
    url: 'https://doi.org/10.3847/1538-4365/adfdd8',
    accessedOn: '2026-12-18',
    note: '文章索引正文核對 Cycle 24 北半球領先負極、Cycle 25 正極；亦見 Zhao et al. MNRAS 545 staf2140 §3（https://doi.org/10.1093/mnras/staf2140）。非每個活動區均遵守。',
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
  modelS1996: {
    id: 'modelS1996',
    title: 'Christensen-Dalsgaard et al. (1996), Science 272, 1286：太陽 Model S（cptrho.l5bi.d.15c）',
    url: 'https://users-phys.au.dk/~jcd/solar_models/cptrho.l5bi.d.15c',
    accessedOn: '2026-12-18',
    note: '2026-12-18 直接下載原始表（2482 列；SHA-256 65ecb920ed81b6b41f733cb8ab6f8c30941f7c743b0b6fec831de30e9a7322cc），本專案只收錄 25 列抽樣數值並線性／對數內插；欄位 r/R、c、ρ、p、Γ1、T。原檔不入庫；再散布條款未逐字查證。',
  },
  parker1958: {
    id: 'parker1958',
    title: 'Parker (1958), ApJ 128, 664：Dynamics of the Interplanetary Gas and Magnetic Fields',
    url: 'https://doi.org/10.1086/146579',
    accessedOn: '2026-12-18',
    note: '等溫太陽風與螺旋磁場的原始文獻；本輪未重新讀取原文，公式採通行教科書形式（等溫跨音速解、tanψ=Ωr sinθ/v），列 secondary。',
  },
  shue1998: {
    id: 'shue1998',
    title: 'Shue et al. (1998), JGR 103(A8), 17691：Magnetopause location under extreme solar wind conditions',
    url: 'https://doi.org/10.1029/98JA01103',
    accessedOn: '2026-12-18',
    note: '磁層頂經驗模型 r=r0(2/(1+cosθ))^α；係數 10.22、1.29、0.184、8.14、0.58、0.007、0.024、指數 −1/6.6。本輪未重新讀取原文，係數與 SL-MAG 原型 docs/formulas.json 交叉比對一致，列 secondary。',
  },
  farrisRussell1994: {
    id: 'farrisRussell1994',
    title: 'Farris & Russell (1994), JGR 99(A9), 17681：弓形震波 standoff 距離',
    url: 'https://doi.org/10.1029/94JA01020',
    accessedOn: '2026-12-18',
    note: '僅採用 standoff 比例式 Δ/r0=1.1·((γ−1)M²+2)/((γ+1)(M²−1))；本輪未讀原文，列 secondary。震波外形為概念圓錐曲線，非該文結果。',
  },
  chapmanFerraro1931: {
    id: 'chapmanFerraro1931',
    title: 'Chapman & Ferraro (1931), Terrestrial Magnetism and Atmospheric Electricity 36, 77：磁暴新理論（平面導體與鏡像偶極）',
    url: 'https://doi.org/10.1029/TE036i002p00077',
    accessedOn: '2026-12-18',
    note: '僅採用「無限大導體平面＋同向鏡像偶極」的教科書概念（平面上法向場為零、日下點場強加倍）；書目資料（題名、卷期、頁碼、DOI）經 Crossref 核對；本輪未讀原文內容，列 secondary。不含原文其他推論。',
  },
  boris1970: {
    id: 'boris1970',
    title: 'Boris (1970) 粒子推進法；Birdsall & Langdon, Plasma Physics via Computer Simulation',
    accessedOn: '2026-12-18',
    note: '演算法為標準教科書內容（半步電場—磁旋轉—半步電場）；本輪未讀原文，以解析迴旋運動與能量守恆測試驗證實作。',
  },
  codata2018: {
    id: 'codata2018',
    title: 'CODATA 2018 基本物理常數（NIST）；IAU 2015 Resolution B3 標稱太陽／地球常數',
    url: 'https://physics.nist.gov/cuu/Constants/',
    accessedOn: '2026-12-18',
    note: 'e、k_B 為 2019 SI 定義值（精確）；m_e、m_p、ε0、μ0 為 CODATA 2018 推薦值；GM☉、R☉ 為 IAU 2015 標稱值。本輪未重新開啟網頁逐一核對，列 secondary。',
  },
  chapman1931: {
    id: 'chapman1931',
    title: 'Chapman (1931) 電離層生成函數；Rishbeth & Garriott (1969) Introduction to Ionospheric Physics',
    accessedOn: '2026-12-18',
    note: 'α-Chapman 層 n=n0·exp(½(1−y−secχ·e^{−y}))；教科書形式，本輪未讀原文，列 secondary。層高與密度量級為教學典型值（concept）。',
  },
  vrsnak2013: {
    id: 'vrsnak2013',
    title: 'Vršnak et al. (2013), Solar Phys. 285, 295：Propagation of Interplanetary CMEs — The Drag-Based Model',
    url: 'https://doi.org/10.1007/s11207-012-0035-4',
    accessedOn: '2026-12-18',
    note: 'DBM 解析解；本輪未讀原文，公式以數值積分交叉驗證（見測試），列 secondary。γ、w 為使用者參數，非預報。',
  },
  noaaScales: {
    id: 'noaaScales',
    title: 'NOAA Space Weather Scales（G／S／R）',
    url: 'https://www.swpc.noaa.gov/noaa-scales-explanation',
    accessedOn: '2026-12-18',
    note: '等級門檻（G：Kp 5–9；S：≥10 MeV 質子通量 10–10⁵ pfu；R：GOES X 射線 M1／M5／X1／X10／X20）；本輪未重新開啟頁面核對，列 secondary。',
  },
  obrienMcPherron2000: {
    id: 'obrienMcPherron2000',
    title: "O'Brien & McPherron (2000) An empirical phase space analysis of ring current dynamics, JGR 105, 7707；Burton et al. (1975)",
    url: 'https://agupubs.onlinelibrary.wiley.com/doi/10.1029/2002GL015556',
    accessedOn: '2026-12-18',
    note: '係數（Q = −4.4(VBs − 0.49)、τ = 2.40 exp(9.74/(4.69+VBs))、Dst* = Dst − 7.26√P + 11）由引用該模型的後續論文（連結為 O’Brien et al. 2002 GRL；另 Earth Planets Space 54, 2002）之摘述核對一致；未取得 2000 年原文，列 secondary。',
  },
  historicalEventsSecondary: {
    id: 'historicalEventsSecondary',
    title: '歷史太空天氣事件摘要值（WDC Kyoto Dst、NOAA SWPC、GFZ Kp 之公開彙整）',
    url: 'https://wdc.kugi.kyoto-u.ac.jp/dstdir/',
    accessedOn: '2026-12-18',
    note: '事件日期與極值為廣泛引用之摘要值，本輪**未**逐筆下載原始時間序列核對，一律 secondary；不含逐時觀測序列，不得稱為觀測重播。',
  },
  slMagPrototype: {
    id: 'slMagPrototype',
    title: 'SL-MAG 磁層原型（SpaceLab-Magnetosphere-Prototype.zip，SHA-256 21d51de8…）docs/formulas.json、validation',
    accessedOn: '2026-12-18',
    note: '獨立參考實作；本專案以 repo Vec3 與單位後綴重寫，並以其驗證 fixture（L=4、Shue 係數）交叉比對。',
  },
} as const satisfies Record<string, SourceRef>;

export type SourceId = keyof typeof SOURCES;
