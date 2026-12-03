import { describe, expect, it } from 'vitest';
import { REAL_TIME_RATE } from '../app/store';
import { RATE_LADDER, rateIndex } from './timeRates';

describe('time rate ladder', () => {
  it('is strictly increasing and contains real time (store default)', () => {
    for (let i = 1; i < RATE_LADDER.length; i++) expect(RATE_LADDER[i]!.daysPerSecond).toBeGreaterThan(RATE_LADDER[i - 1]!.daysPerSecond);
    expect(RATE_LADDER[rateIndex(REAL_TIME_RATE)]!.label).toBe('即時');
  });
  it('picks the nearest step for off-ladder rates', () => {
    expect(RATE_LADDER[rateIndex(2)]!.daysPerSecond).toBe(1);
    expect(RATE_LADDER[rateIndex(1e9)]!.daysPerSecond).toBe(365);
    expect(RATE_LADDER[rateIndex(-1e9)]!.daysPerSecond).toBe(-365);
  });
});
