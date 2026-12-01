import { SECONDS_PER_DAY } from '../core/time';

/** 時間流速階梯（每真實秒前進幾天；負值＝倒轉）。 */
export const RATE_LADDER: readonly { readonly label: string; readonly daysPerSecond: number }[] = [
  { label: '倒轉 365 天/秒', daysPerSecond: -365 },
  { label: '倒轉 30 天/秒', daysPerSecond: -30 },
  { label: '倒轉 1 天/秒', daysPerSecond: -1 },
  { label: '倒轉 1 小時/秒', daysPerSecond: -1 / 24 },
  { label: '即時', daysPerSecond: 1 / SECONDS_PER_DAY },
  { label: '1 小時/秒', daysPerSecond: 1 / 24 },
  { label: '1 天/秒', daysPerSecond: 1 },
  { label: '30 天/秒', daysPerSecond: 30 },
  { label: '365 天/秒', daysPerSecond: 365 },
];

/** 目前流速在階梯中的位置；不在階梯上時取最接近者。 */
export function rateIndex(daysPerSecond: number): number {
  let best = 0;
  for (let i = 1; i < RATE_LADDER.length; i++) {
    const a = RATE_LADDER[i];
    const b = RATE_LADDER[best];
    if (a && b && Math.abs(a.daysPerSecond - daysPerSecond) < Math.abs(b.daysPerSecond - daysPerSecond)) best = i;
  }
  return best;
}
