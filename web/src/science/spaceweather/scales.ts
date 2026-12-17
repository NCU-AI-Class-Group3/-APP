/**
 * NOAA 太空天氣等級與地磁指數（SL-M8）。門檻為 NOAA 公開定義（secondary：本輪未重新開啟頁面核對）。
 *
 * 嚴格限制：
 * - G 等級只能由 **Kp 觀測值**決定；本模組**不提供**由 CME 速度或其他量推定 G／Kp／Dst 的函式。
 * - 缺資料時回傳 null，不補值。
 */
import { requireFinite } from '../physics';

export type GScale = 0 | 1 | 2 | 3 | 4 | 5;

/** G 等級：Kp 5→G1、6→G2、7→G3、8（含 9−）→G4、9→G5；Kp < 5 為 0（未達風暴）。 */
export function gScaleFromKp(kp: number | null): GScale | null {
  if (kp === null) return null;
  requireFinite(kp, 'kp', 0, 9);
  if (kp >= 9) return 5;
  if (kp >= 8) return 4;
  if (kp >= 7) return 3;
  if (kp >= 6) return 2;
  return kp >= 5 ? 1 : 0;
}

/** R 等級（無線電中斷）：GOES 0.1–0.8 nm X 射線峰值通量（W/m²）：M1 1e-5→R1、M5→R2、X1→R3、X10→R4、X20→R5。 */
export function rScaleFromXrayFlux(peakFluxWm2: number | null): GScale | null {
  if (peakFluxWm2 === null) return null;
  requireFinite(peakFluxWm2, 'peakFluxWm2', 0, 1);
  if (peakFluxWm2 >= 2e-3) return 5;
  if (peakFluxWm2 >= 1e-3) return 4;
  if (peakFluxWm2 >= 1e-4) return 3;
  if (peakFluxWm2 >= 5e-5) return 2;
  return peakFluxWm2 >= 1e-5 ? 1 : 0;
}

/** S 等級（太陽輻射風暴）：≥10 MeV 質子通量（pfu）：10→S1、10²→S2、10³→S3、10⁴→S4、10⁵→S5。 */
export function sScaleFromProtonFlux(pfu: number | null): GScale | null {
  if (pfu === null) return null;
  requireFinite(pfu, 'pfu', 0, 1e9);
  if (pfu >= 1e5) return 5;
  if (pfu >= 1e4) return 4;
  if (pfu >= 1e3) return 3;
  if (pfu >= 1e2) return 2;
  return pfu >= 10 ? 1 : 0;
}

/** 閃焰分級字串（如 "X9.3"、"M5"）→ 峰值通量（W/m²）。格式不符回傳 null。 */
export function flareClassToFlux(flareClass: string): number | null {
  const m = /^([ABCMX])(\d+(?:\.\d+)?)$/.exec(flareClass.trim().toUpperCase());
  if (!m) return null;
  const base = { A: 1e-8, B: 1e-7, C: 1e-6, M: 1e-5, X: 1e-4 }[m[1] as 'A' | 'B' | 'C' | 'M' | 'X'];
  const k = Number(m[2]);
  return Number.isFinite(k) && k > 0 ? base * k : null;
}

/** 峰值通量 → 閃焰分級字串。 */
export function fluxToFlareClass(peakFluxWm2: number): string {
  requireFinite(peakFluxWm2, 'peakFluxWm2', 1e-9, 1);
  const letters = ['A', 'B', 'C', 'M', 'X'] as const;
  const idx = Math.max(0, Math.min(4, Math.floor(Math.log10(peakFluxWm2) + 8)));
  return `${letters[idx]}${(peakFluxWm2 / 10 ** (idx - 8)).toFixed(1)}`;
}

export type DstStormClass = 'quiet' | 'weak' | 'moderate' | 'intense' | 'super';

/** Dst 極小值分級（nT；常用門檻 −30／−50／−100／−250，secondary，見 Gonzalez et al. 1994 的慣用分類）。 */
export function dstStormClass(dstMinNt: number | null): DstStormClass | null {
  if (dstMinNt === null) return null;
  requireFinite(dstMinNt, 'dstMinNt', -5000, 500);
  if (dstMinNt <= -250) return 'super';
  if (dstMinNt <= -100) return 'intense';
  if (dstMinNt <= -50) return 'moderate';
  return dstMinNt <= -30 ? 'weak' : 'quiet';
}

export interface ImpactNote {
  readonly domain: 'power' | 'gnss' | 'hfRadio' | 'satellite' | 'aviation';
  readonly label: string;
  readonly driver: 'G' | 'S' | 'R';
  /** 各等級（1–5）的定性影響摘要（依 NOAA 等級說明之原創摘述）。 */
  readonly byLevel: readonly [string, string, string, string, string];
}

export const IMPACTS: readonly ImpactNote[] = [
  { domain: 'power', label: '電網／地面工程', driver: 'G', byLevel: ['電網可能有微弱波動', '高緯電力系統可能出現電壓警報', '需進行電壓校正；部分保護裝置可能誤動作', '可能有大範圍電壓控制問題；地磁感應電流影響管線', '可能大範圍電壓失控、變壓器受損、部分電網崩潰'] },
  { domain: 'gnss', label: 'GNSS 定位', driver: 'G', byLevel: ['影響輕微', '高緯定位偶有誤差', '衛星導航間歇性問題', '衛星導航可能劣化數小時', '衛星導航可能劣化數日'] },
  { domain: 'hfRadio', label: '短波（HF）通訊', driver: 'R', byLevel: ['日照面 HF 輕微衰減', '日照面 HF 中斷數十分鐘', '日照面大範圍 HF 中斷約一小時', '日照面多數 HF 中斷一至兩小時', '整個日照面 HF 完全中斷數小時'] },
  { domain: 'satellite', label: '衛星運作', driver: 'S', byLevel: ['影響輕微', '偶發單粒子翻轉', '單粒子翻轉、影像雜訊、太陽能板效率略降', '記憶體錯誤、星象儀受擾、太陽能板劣化', '部分衛星可能失效、嚴重影像雜訊、姿態控制受擾'] },
  { domain: 'aviation', label: '極區航線／輻射劑量', driver: 'S', byLevel: ['極區 HF 輕微影響', '高緯高空航班乘員輻射劑量略增', '極區 HF 劣化；建議太空人避免艙外活動', '極區 HF 中斷；高緯航班輻射風險增加', '極區 HF 完全中斷；高緯航班與艙外活動具高輻射風險'] },
];
