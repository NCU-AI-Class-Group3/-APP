/**
 * Hale 極性定律（P1D-1，規則式；層級 `concept`／`approx`）。
 *
 * 定性規則（有文獻支持，見 sources.haleLawSecondary）：同一週期內，同一半球雙極黑子群的領先極性相同；
 * 南北半球相反；每個新週期反轉。大多數活動區遵守，**anti-Hale 例外本模型不產生**。
 * 極性的**符號慣例**（偶數週期北半球領先為正或負）已核對 Cycle 24/25 磁圖統計，仍允許注入 `HaleConvention`。
 */
import { HALE_NORTH_LEADING_POLARITY_EVEN_CYCLE } from './constants';

/** +1＝磁場朝外（N 極性），−1＝朝內（S 極性）。 */
export type Polarity = 1 | -1;

export interface HaleConvention {
  /** 偶數週期、北半球領先黑子的極性。 */
  readonly northLeadingPolarityEvenCycle: Polarity;
}

export const DEFAULT_HALE_CONVENTION: HaleConvention = {
  northLeadingPolarityEvenCycle: HALE_NORTH_LEADING_POLARITY_EVEN_CYCLE.value,
};

export type Hemisphere = 'north' | 'south';

export function hemisphereOf(latDeg: number): Hemisphere {
  if (!Number.isFinite(latDeg) || Math.abs(latDeg) > 90) throw new RangeError('緯度需為有限值');
  if (latDeg === 0) throw new RangeError('緯度 0° 無法判定半球（Hale 規則於赤道不定義）');
  return latDeg > 0 ? 'north' : 'south';
}

export function leadingPolarity(latDeg: number, cycleNumber: number, convention: HaleConvention = DEFAULT_HALE_CONVENTION): Polarity {
  if (!Number.isSafeInteger(cycleNumber)) throw new RangeError('週期編號需為整數');
  if (convention.northLeadingPolarityEvenCycle !== 1 && convention.northLeadingPolarityEvenCycle !== -1) throw new RangeError('極性需為 ±1');
  const hemiSign = hemisphereOf(latDeg) === 'north' ? 1 : -1;
  const paritySign = Math.abs(cycleNumber) % 2 === 0 ? 1 : -1;
  return (convention.northLeadingPolarityEvenCycle * hemiSign * paritySign) as Polarity;
}

/** 跟隨黑子的極性永遠與領先相反（雙極）。 */
export function followingPolarity(latDeg: number, cycleNumber: number, convention: HaleConvention = DEFAULT_HALE_CONVENTION): Polarity {
  return (-leadingPolarity(latDeg, cycleNumber, convention)) as Polarity;
}
