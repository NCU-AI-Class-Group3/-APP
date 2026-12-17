/**
 * Joy 定律（P1D-1，`approx`）：雙極活動區的傾角隨緯度增加，領先黑子較靠赤道。
 * 這是**統計定律**：個別區域散布很大（有研究報告相當比例的區域不遵守），本檔只給平均傾向的幾何。
 * 傾角係數 k（tilt ≈ k·|lat|）**未查證**：預設沿用 P1B 的示意值 0.5（pending），呼叫端可注入文獻值。
 */
import { JOY_TILT_COEFFICIENT } from './constants';
import { DEG_TO_RAD } from '../vec';

export const DEFAULT_JOY_COEFFICIENT = JOY_TILT_COEFFICIENT.value;

/** 平均傾角（度，≥ 0）＝ k·|lat|；k 必須為有限非負數。 */
export function joyTiltDeg(latDeg: number, coefficient: number = DEFAULT_JOY_COEFFICIENT): number {
  if (!Number.isFinite(latDeg) || Math.abs(latDeg) > 90) throw new RangeError(`緯度需在 [−90, 90]：${latDeg}`);
  if (!Number.isFinite(coefficient) || coefficient < 0) throw new RangeError('Joy 係數需為有限非負數');
  return coefficient * Math.abs(latDeg);
}

export interface BipoleFootLatitudes {
  readonly leadingLatDeg: number;
  readonly followingLatDeg: number;
}

/**
 * 以區域中心緯度、兩足點間距（度，沿大圓近似）與傾角（度）求領先／跟隨足點緯度：
 * 領先者較靠赤道（北半球緯度較低、南半球絕對值較小）。赤道上（lat=0）無偏向，傾角視為 0。
 */
export function bipoleFootLatitudes(centerLatDeg: number, separationDeg: number, tiltDeg: number): BipoleFootLatitudes {
  if (![centerLatDeg, separationDeg, tiltDeg].every(Number.isFinite)) throw new RangeError('參數需為有限值');
  if (separationDeg < 0) throw new RangeError('間距需 ≥ 0');
  const hemiSign = Math.sign(centerLatDeg); // 0 → 無偏向
  const dLat = (separationDeg / 2) * Math.sin(tiltDeg * DEG_TO_RAD);
  return { leadingLatDeg: centerLatDeg - hemiSign * dLat, followingLatDeg: centerLatDeg + hemiSign * dLat };
}
