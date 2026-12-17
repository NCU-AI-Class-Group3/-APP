/**
 * 太陽科學常數（P1D-1）。每個值都帶單位、查證狀態與來源；`pending` 不得當事實使用。
 * 本檔不含任何捏造的文獻數值：沒有查到的就是 pending。
 */
import { sci } from '../types';

// ── 差動自轉：Snodgrass & Ulrich (1990) 光球 Doppler 特徵，恆星自轉率 ─────────────────────────
// ω(φ) = A + B·sin²φ + C·sin⁴φ（deg/day）。適用於光球 Doppler 特徵的近似模型（approx）。
const SU_NOTE = '負責人指定；原論文未直接讀取（見 sources.ts）。僅適用光球 Doppler 特徵。';
export const ROTATION_A_DEG_PER_DAY = sci(14.713, 'deg/day', 'secondary', ['snodgrassUlrich1990'], SU_NOTE);
export const ROTATION_B_DEG_PER_DAY = sci(-2.396, 'deg/day', 'secondary', ['snodgrassUlrich1990', 'ervin2022'], `${SU_NOTE} 另一二手來源列出不同的 B、C，需核對原論文。`);
export const ROTATION_C_DEG_PER_DAY = sci(-1.787, 'deg/day', 'secondary', ['snodgrassUlrich1990', 'ervin2022'], SU_NOTE);

/** 講義 CURRICULUM 的赤道 25.05 d（黑子等其他示蹤物／定義）與本模型 24.47 d 不同；差異來源未逐項查證。 */
export const HANDOUT_EQUATOR_PERIOD_DAYS = sci(25.05, 'day', 'pending', ['handoutSporer'], '講義與維基百科常見值；與 S&U Doppler 剖面不同，示蹤物與週期定義的差異本輪未查證。');
export const HANDOUT_POLE_PERIOD_DAYS = sci(34.4, 'day', 'pending', ['handoutSporer'], '同上。');

/** Carrington 恆星自轉率（慣例值）。憑一般知識填入，**未查證**。 */
export const CARRINGTON_SIDEREAL_RATE_DEG_PER_DAY = sci(14.1844, 'deg/day', 'pending', [], '慣例值，本輪未查證來源。');

// ── 自轉軸（IAU WGCCRE 2015）─────────────────────────────────────────────────────────────
export const SUN_POLE_RA_DEG = sci(286.13, 'deg', 'secondary', ['iauWgccre2015'], '搜尋摘要確認；原表未讀到。期間限定的建議值。');
export const SUN_POLE_DEC_DEG = sci(63.87, 'deg', 'secondary', ['iauWgccre2015'], '同上。');

// ── Joy 定律（傾角）：沿用 P1B 的示意係數，無文獻依據 ───────────────────────────────────────
/** tilt ≈ k·|lat|；k=0.5 沿用 P1B 示意值。文獻量級與散布未查證，故 pending。 */
export const JOY_TILT_COEFFICIENT = sci(0.5, '1', 'pending', ['p1bCarryover', 'haleLawSecondary'], '僅定性：傾角隨緯度增加（統計定律，個別區域散布大）。係數 pending。');

// ── Hale 極性定律：極性符號慣例 ────────────────────────────────────────────────────────────
/** 偶數週期、北半球領先黑子的極性（+1＝磁場朝外／N，−1＝朝內／S）。哪個符號正確本輪未查證，故 pending。 */
export const HALE_NORTH_LEADING_POLARITY_EVEN_CYCLE = sci<1 | -1>(-1, '1', 'pending', ['haleLawSecondary'], '符號慣例待查證；定性規則（半球相反、每週期反轉）有文獻支持，符號本身沒有。');

// ── 週期 ──────────────────────────────────────────────────────────────────────────────────
/** 平均約 11 年；個別週期長度不同（未查證範圍）。均勻週期為近似。 */
export const MEAN_CYCLE_LENGTH_YEARS = sci(11, 'year', 'pending', ['livingReviewsActiveRegions'], '「約 11 年」為通用說法，本輪未取得一手數值。');
/** 第 25 週期起點：2019-12（月解析度）。此處取該月 1 日 00:00 UTC 的儒略日（約定，不代表官方日期）。 */
export const CYCLE_25_START_JD = sci(2458818.5, 'day (JD)', 'secondary', ['sidcCycle25Wikipedia'], '2019-12-01 00:00；官方只給「月」。');
export const CYCLE_25_NUMBER = sci(25, '1', 'secondary', ['sidcCycle25Wikipedia'], '週期編號 25 與起點同出自維基百科轉述 SIDC；未讀 SIDC 原公告。');

/** Spörer 定律：黑子帶平均緯度由週期初約 35° 漂移到末約 5°（講義趨勢，非文獻數值）。 */
export const SPORER_LAT_START_DEG = sci(35, 'deg', 'pending', ['handoutSporer'], '講義 p28 趨勢；未對照原頁。');
export const SPORER_LAT_END_DEG = sci(5, 'deg', 'pending', ['handoutSporer'], '同上。');

// ── 活動區／黑子／大氣：未查證參數（原樣保留 pending；P1D 不使用其數值做科學宣稱）────────────────
export const UMBRA_TO_PENUMBRA_RADIUS_RATIO = sci(0.4, '1', 'pending', ['p1bCarryover'], '典型 0.3–0.5 為一般說法，未查證。');
export const PENUMBRA_RADIUS_MM_RANGE = sci([5, 60] as const, 'Mm', 'pending', ['p1bCarryover'], '量級，未查證。');
export const SPOT_LATITUDE_BAND_DEG = sci([5, 35] as const, 'deg', 'pending', ['handoutSporer', 'p1bCarryover'], '緯度帶；P1B 實際用 6–30°。');
export const GRANULE_SCALE_KM = sci(1000, 'km', 'pending', ['p1bCarryover'], '米粒尺度約 1000 km（講義轉述），未查證。');
export const PHOTOSPHERE_THICKNESS_KM = sci(500, 'km', 'pending', ['handoutSporer'], '講義轉述。');
export const LIMB_DARKENING_U = sci(null as number | null, '1', 'pending', [], '肢體昏暗係數 u 尚未查證，不提供數值。');

/** 供測試／UI 遍歷：所有常數的註冊表。 */
export const SUN_CONSTANTS = {
  ROTATION_A_DEG_PER_DAY,
  ROTATION_B_DEG_PER_DAY,
  ROTATION_C_DEG_PER_DAY,
  HANDOUT_EQUATOR_PERIOD_DAYS,
  HANDOUT_POLE_PERIOD_DAYS,
  CARRINGTON_SIDEREAL_RATE_DEG_PER_DAY,
  SUN_POLE_RA_DEG,
  SUN_POLE_DEC_DEG,
  JOY_TILT_COEFFICIENT,
  HALE_NORTH_LEADING_POLARITY_EVEN_CYCLE,
  MEAN_CYCLE_LENGTH_YEARS,
  CYCLE_25_START_JD,
  CYCLE_25_NUMBER,
  SPORER_LAT_START_DEG,
  SPORER_LAT_END_DEG,
  UMBRA_TO_PENUMBRA_RADIUS_RATIO,
  PENUMBRA_RADIUS_MM_RANGE,
  SPOT_LATITUDE_BAND_DEG,
  GRANULE_SCALE_KM,
  PHOTOSPHERE_THICKNESS_KM,
  LIMB_DARKENING_U,
} as const;
