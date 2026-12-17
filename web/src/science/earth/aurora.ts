/**
 * 極光（SL-M6）。
 *
 * - 發光譜線（`approx`／secondary）：廣為引用的極光主要譜線與典型發光高度量級；本輪未逐一讀取原始光譜文獻。
 * - 極光橢圓（`concept`）：以 Kp 線性外推赤道側邊界的**概念模型**，不是 Feldstein–Starkov、OVATION 等經驗模型；
 *   僅表現「地磁活動增強 → 橢圓擴大並向赤道移動」的定性趨勢，數值不可作為預報或觀測。
 * - 本模組不含大氣化學、能量沉降或輻射傳輸計算。
 */
import { requireFinite } from '../physics';
import { sci } from '../types';

export interface AuroralEmission {
  readonly id: string;
  readonly species: string;
  readonly wavelengthNm: number;
  readonly colorName: string;
  /** 顯示色（sRGB 近似，概念用色，非光度學換算）。 */
  readonly displayHex: string;
  /** 典型發光高度範圍（km），量級。 */
  readonly altitudeKm: readonly [number, number];
  readonly note: string;
}

export const AURORAL_EMISSIONS = sci<readonly AuroralEmission[]>(
  [
    { id: 'oi5577', species: 'O (¹S→¹D)', wavelengthNm: 557.7, colorName: '綠', displayHex: '#6dff7a', altitudeKm: [100, 200], note: '最常見的極光綠線；氧原子禁線，壽命約 0.7 s。' },
    { id: 'oi6300', species: 'O (¹D→³P)', wavelengthNm: 630.0, colorName: '紅', displayHex: '#ff4b4b', altitudeKm: [200, 400], note: '高空紅線；激發態壽命約 110 s，低處會被碰撞去激發。' },
    { id: 'n2p4278', species: 'N₂⁺ (1NG)', wavelengthNm: 427.8, colorName: '藍', displayHex: '#5a7dff', altitudeKm: [90, 150], note: '氮分子離子第一負帶；高能電子沉降或日照極光較明顯。' },
    { id: 'n2p3914', species: 'N₂⁺ (1NG)', wavelengthNm: 391.4, colorName: '紫（近紫外）', displayHex: '#a070ff', altitudeKm: [90, 150], note: '肉眼不易見。' },
    { id: 'n21pg', species: 'N₂ (1PG)', wavelengthNm: 670, colorName: '紅／粉紅下緣', displayHex: '#ff7ab8', altitudeKm: [80, 100], note: '高能電子深入低空時，極光弧下緣呈粉紅；帶狀光譜，波長為代表值。' },
  ],
  'nm／km',
  'secondary',
  ['chapman1931'],
  '譜線波長為廣為引用的標準值；高度為典型量級。本輪未讀原始光譜文獻，來源待補一手引用。',
);

export interface OvalBoundary {
  /** 赤道側邊界磁緯（度）。 */
  readonly equatorwardDeg: number;
  /** 極側邊界磁緯（度）。 */
  readonly polewardDeg: number;
}

/**
 * 概念極光橢圓：磁地方時 `mltHours`（0＝午夜、12＝正午）與 Kp（0–9）。
 * 午夜側較低緯、正午側較高緯；Kp 每升 1 級赤道側邊界南移約 2°（概念斜率）。
 */
export function conceptualOval(kp: number, mltHours: number): OvalBoundary {
  requireFinite(kp, 'kp', 0, 9);
  requireFinite(mltHours, 'mltHours', 0, 24);
  const night = 0.5 * (1 + Math.cos((mltHours / 24) * 2 * Math.PI)); // 1 午夜、0 正午
  const equatorwardDeg = 66 + 6 * (1 - night) - 2 * kp;
  const width = 3 + 0.7 * kp + 2 * night;
  return { equatorwardDeg, polewardDeg: Math.min(89, equatorwardDeg + width) };
}

/** 概念模型下，磁緯 `magLatDeg` 的觀測者在午夜是否位於橢圓下方或其赤道側可見範圍（約 4°）。 */
export function auroraVisibility(kp: number, magLatDeg: number): 'overhead' | 'horizon' | 'none' {
  const o = conceptualOval(kp, 0);
  const lat = Math.abs(requireFinite(magLatDeg, 'magLatDeg', -90, 90));
  if (lat >= o.equatorwardDeg && lat <= o.polewardDeg) return 'overhead';
  return lat >= o.equatorwardDeg - 4 && lat < o.equatorwardDeg ? 'horizon' : 'none';
}

/**
 * 沉降電子能量 → 主要沉積高度的概念對應（keV → km）：能量越高穿得越深。
 * 以 log 內插常見教科書量級（0.1 keV≈250 km、1 keV≈150 km、10 keV≈105 km、100 keV≈80 km）；`concept`。
 */
export function conceptualStoppingAltitudeKm(energyKeV: number): number {
  requireFinite(energyKeV, 'energyKeV', 0.05, 300);
  const pts: readonly (readonly [number, number])[] = [
    [0.05, 300],
    [0.1, 250],
    [1, 150],
    [10, 105],
    [100, 80],
    [300, 70],
  ];
  const x = Math.log10(energyKeV);
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [e0, h0] = pts[i]!;
    const [e1, h1] = pts[i + 1]!;
    if (energyKeV <= e1) {
      const t = (x - Math.log10(e0)) / (Math.log10(e1) - Math.log10(e0));
      return h0 + (h1 - h0) * t;
    }
  }
  return 70;
}
