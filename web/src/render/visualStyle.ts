/**
 * 純視覺設定與計算（B）。**這裡的所有數值都是展示用的簡化／示意，不是科學資料**，
 * 不得被 UI／AI 當成事實引用；科學資料（位置、半徑、自轉、公轉）一律來自 EphemerisProvider。
 */
export const VISUAL_ONLY = true as const;

/** 環境光（讓夜側仍可辨識；視覺用）。 */
export const AMBIENT_INTENSITY = 0.2;

/** 土星環的簡化視覺：以土星赤道半徑的倍數表示，**示意值，非測量資料**；環面傾角亦為示意。 */
export const SATURN_RING_VISUAL = { innerRadii: 1.2, outerRadii: 2.3, tiltRad: (26.7 * Math.PI) / 180 } as const;

/** 太陽發光：光暈半徑為太陽場景半徑的倍數（示意）。 */
export const SUN_GLOW_RADII = 4;

/** 高亮環與光暈的最小螢幕尺寸（像素）：天體很小時仍看得見。 */
export const HIGHLIGHT_MIN_PX = 40;
export const GLOW_MIN_PX = 90;

/**
 * 選取高亮環是否顯示。自發光的恆星（太陽）在畫面上已大於高亮環最小尺寸時隱藏：
 * 否則緊貼肢緣的琥珀色環看起來像不存在的黃色色球／環帶（P1A 視覺驗收問題）。
 * 其他天體沿用原規則：在畫面上很大（半徑超過半個視野的 45%）時隱藏。
 * `radiusFrac`＝天體半徑／(距離·tan(fov/2))。
 */
export function highlightVisible(kind: string, radiusFrac: number, heightPx: number): boolean {
  if (radiusFrac >= 0.45) return false;
  if (kind === 'star' && radiusFrac * heightPx >= HIGHLIGHT_MIN_PX) return false;
  return true;
}

export const ORBIT_COLOR_SELECTED = 0xffb703;
export const ORBIT_COLOR_FOCUS = 0xffd166;
export const ORBIT_COLOR_DEFAULT = 0x4cc9f0;

export interface OrbitLineStyle {
  readonly color: number;
  readonly opacity: number;
}

/** 軌道線可讀性：選取最亮（琥珀）、焦點次之、其餘半透明。 */
export function orbitLineStyle(opts: { readonly selected: boolean; readonly focus: boolean }): OrbitLineStyle {
  if (opts.selected) return { color: ORBIT_COLOR_SELECTED, opacity: 0.95 };
  if (opts.focus) return { color: ORBIT_COLOR_FOCUS, opacity: 0.7 };
  return { color: ORBIT_COLOR_DEFAULT, opacity: 0.4 };
}

/**
 * 讓一個標記在螢幕上至少有 `minPx` 像素大：回傳場景單位的標記「直徑」。
 * 標記直徑 = max(自然直徑, 距離 × (2·tan(fov/2)/螢幕高度px) × minPx)。
 */
export function markerDiameterUnits(naturalDiameterUnits: number, distanceUnits: number, fovRad: number, heightPx: number, minPx: number): number {
  if (heightPx <= 0 || distanceUnits <= 0) return naturalDiameterUnits;
  const unitsPerPx = (distanceUnits * 2 * Math.tan(fovRad / 2)) / heightPx;
  return Math.max(naturalDiameterUnits, unitsPerPx * minPx);
}
