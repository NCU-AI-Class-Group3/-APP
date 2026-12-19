/**
 * 電離層（SL-M7）。
 *
 * - α-Chapman 層（`approx`）：n(z, χ) = n_m0 · exp(½ (1 − y − sec χ · e^{−y}))，y = (z − z_m0)/H。
 *   峰值密度隨天頂角 n_m(χ) = n_m0 √cos χ、峰高 z_m(χ) = z_m0 + H ln sec χ。
 *   適用：單一成分、等溫、平面分層、單色輻射、光化學平衡（E、F1 層較合適；F2 層受輸運主導，僅示意）。
 *   χ ≥ 85° 時 sec χ 近似失效（應改用 Chapman 掠射函數），本實作限制 χ ≤ 85°。
 * - 電漿頻率 f_p = (1/2π)√(n e²/(ε0 m_e)) ≈ 8.98 √n（Hz，n：m⁻³）。垂直入射臨界頻率 f_c = f_p(n_max)。
 * - 斜向傳播 MUF = f_c · sec i（平面地球、平面電離層「正割定律」；`approx`）。
 * - 層參數 `TEACHING_LAYERS` 為教學典型量級（`concept`），不是特定時地的觀測或 IRI 模型輸出。
 */
import { PHYSICS, requireFinite } from '../physics';

export interface ChapmanLayer {
  readonly id: 'D' | 'E' | 'F1' | 'F2';
  /** 天頂角 0 時的峰值電子密度（m⁻³）。 */
  readonly peakDensityM3: number;
  /** 天頂角 0 時的峰高（km）。 */
  readonly peakHeightKm: number;
  /** 標高 H（km）。 */
  readonly scaleHeightKm: number;
  /** 夜間殘留比例（0–1；概念參數：D、E、F1 夜間幾乎消失，F2 因復合慢而殘留）。 */
  readonly nightFraction: number;
}

/** 教學典型量級（`concept`；中緯度、日間、太陽活動中等的教科書示意值）。 */
export const TEACHING_LAYERS: readonly ChapmanLayer[] = [
  { id: 'D', peakDensityM3: 1e9, peakHeightKm: 80, scaleHeightKm: 6, nightFraction: 0.001 },
  { id: 'E', peakDensityM3: 1.5e11, peakHeightKm: 110, scaleHeightKm: 10, nightFraction: 0.02 },
  { id: 'F1', peakDensityM3: 3e11, peakHeightKm: 190, scaleHeightKm: 30, nightFraction: 0.01 },
  { id: 'F2', peakDensityM3: 1e12, peakHeightKm: 300, scaleHeightKm: 55, nightFraction: 0.3 },
];

export const MAX_CHAPMAN_ZENITH_RAD = (85 * Math.PI) / 180;

/** α-Chapman 電子密度（m⁻³）。 */
export function chapmanDensityM3(heightKm: number, zenithRad: number, layer: Pick<ChapmanLayer, 'peakDensityM3' | 'peakHeightKm' | 'scaleHeightKm'>): number {
  requireFinite(heightKm, 'heightKm', 0, 5000);
  requireFinite(zenithRad, 'zenithRad', 0, MAX_CHAPMAN_ZENITH_RAD);
  requireFinite(layer.scaleHeightKm, 'scaleHeightKm', 0.1, 1000);
  const y = (heightKm - layer.peakHeightKm) / layer.scaleHeightKm;
  return layer.peakDensityM3 * Math.exp(0.5 * (1 - y - Math.exp(-y) / Math.cos(zenithRad)));
}

/** Chapman 層峰值（密度、峰高）隨天頂角的解析式。 */
export function chapmanPeak(zenithRad: number, layer: Pick<ChapmanLayer, 'peakDensityM3' | 'peakHeightKm' | 'scaleHeightKm'>): { densityM3: number; heightKm: number } {
  requireFinite(zenithRad, 'zenithRad', 0, MAX_CHAPMAN_ZENITH_RAD);
  const c = Math.cos(zenithRad);
  return { densityM3: layer.peakDensityM3 * Math.sqrt(c), heightKm: layer.peakHeightKm - layer.scaleHeightKm * Math.log(c) };
}

/**
 * 多層合成剖面（m⁻³）。`daylight` ∈ [0,1]：1＝日間（依天頂角的 Chapman 生成），0＝夜間
 * （各層以 `nightFraction` 殘留，概念處理——不是復合／輸運的時間積分）。
 */
export function electronDensityM3(heightKm: number, zenithRad: number, daylight = 1, layers: readonly ChapmanLayer[] = TEACHING_LAYERS): number {
  requireFinite(daylight, 'daylight', 0, 1);
  let n = 0;
  for (const l of layers) {
    const day = chapmanDensityM3(heightKm, Math.min(zenithRad, MAX_CHAPMAN_ZENITH_RAD), l);
    const night = chapmanDensityM3(heightKm, 0, l) * l.nightFraction;
    n += daylight * day + (1 - daylight) * night;
  }
  return n;
}

/** 電漿頻率（Hz），n：m⁻³。 */
export function plasmaFrequencyHz(densityM3: number): number {
  requireFinite(densityM3, 'densityM3', 0, 1e30);
  return Math.sqrt((densityM3 * PHYSICS.e * PHYSICS.e) / (PHYSICS.eps0 * PHYSICS.me)) / (2 * Math.PI);
}

/** 由臨界頻率反推峰值密度（m⁻³）。 */
export function densityFromPlasmaFrequencyM3(frequencyHz: number): number {
  requireFinite(frequencyHz, 'frequencyHz', 0, 1e12);
  return ((2 * Math.PI * frequencyHz) ** 2 * PHYSICS.eps0 * PHYSICS.me) / (PHYSICS.e * PHYSICS.e);
}

/** 正割定律 MUF（Hz）：f_c · sec i，i 為電波在層底的入射角（rad，< 85°）。 */
export function maximumUsableFrequencyHz(criticalFrequencyHz: number, incidenceRad: number): number {
  requireFinite(incidenceRad, 'incidenceRad', 0, MAX_CHAPMAN_ZENITH_RAD);
  return criticalFrequencyHz / Math.cos(incidenceRad);
}

export type RadioOutcome = 'reflected' | 'penetrates';

/** 垂直入射電波的結果：f < f_c 反射、否則穿透（忽略吸收、碰撞與地磁分裂）。 */
export function verticalRadioOutcome(frequencyHz: number, peakDensityM3: number): RadioOutcome {
  return frequencyHz < plasmaFrequencyHz(peakDensityM3) ? 'reflected' : 'penetrates';
}

/**
 * 垂直入射的反射高度（km）：由下往上找第一個 f_p(z) ≥ f 的高度；穿透回傳 null。
 * 掃描 60–1000 km、步長 1 km 後線性內插。
 */
export function reflectionHeightKm(frequencyHz: number, zenithRad: number, daylight = 1, layers: readonly ChapmanLayer[] = TEACHING_LAYERS): number | null {
  requireFinite(frequencyHz, 'frequencyHz', 1e3, 1e9);
  let prevF = plasmaFrequencyHz(electronDensityM3(60, zenithRad, daylight, layers));
  if (prevF >= frequencyHz) return 60;
  for (let z = 61; z <= 1000; z += 1) {
    const f = plasmaFrequencyHz(electronDensityM3(z, zenithRad, daylight, layers));
    if (f >= frequencyHz) return z - 1 + (frequencyHz - prevF) / (f - prevF);
    prevF = f;
  }
  return null;
}

/**
 * 赤道噴泉（EIA）概念剖面（`concept`）：磁赤道上方 E×B 上抬、沿磁力線向兩側擴散，
 * 在磁緯 ±`crestLatDeg` 形成雙峰。回傳相對 F2 峰值密度（赤道槽為 1 − `troughDepth`）。
 * 這是形狀示意，不是 SAMI／TIEGCM 類模式輸出；`upliftStrength` ∈ [0,1] 控制雙峰強度。
 */
export function fountainRelativeDensity(magLatDeg: number, upliftStrength: number, crestLatDeg = 15, crestWidthDeg = 7): number {
  requireFinite(magLatDeg, 'magLatDeg', -90, 90);
  requireFinite(upliftStrength, 'upliftStrength', 0, 1);
  const g = (c: number): number => Math.exp(-((magLatDeg - c) ** 2) / (2 * crestWidthDeg * crestWidthDeg));
  const base = Math.exp(-(magLatDeg * magLatDeg) / (2 * 30 * 30));
  const trough = 1 - 0.45 * upliftStrength * Math.exp(-(magLatDeg * magLatDeg) / (2 * 6 * 6));
  return base * trough + 0.6 * upliftStrength * (g(crestLatDeg) + g(-crestLatDeg));
}
