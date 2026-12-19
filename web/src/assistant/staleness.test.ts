import { describe, expect, it } from 'vitest';
import { DATE_STALE_DAYS, previewStillValid, staleness } from './staleness';

const stamp = { jdTdb: 2462000.5, focusId: 'earth', page: 'world', eventId: null };
const now = { jdTdb: 2462000.5, focusId: 'earth', page: 'world', eventId: '' };

describe('助教回答時效', () => {
  it('同一場景、同一天：不標示', () => {
    expect(staleness(stamp, now)).toBe('fresh');
    expect(staleness(stamp, { ...now, jdTdb: now.jdTdb + DATE_STALE_DAYS - 0.01 })).toBe('fresh');
  });
  it('只改日期（往前或往後）：標示日期已改變，而不是場景已改變', () => {
    expect(staleness(stamp, { ...now, jdTdb: now.jdTdb + 800 })).toBe('date');
    expect(staleness(stamp, { ...now, jdTdb: now.jdTdb - DATE_STALE_DAYS })).toBe('date');
  });
  it('焦點、頁面或事件改變：標示場景已改變（優先於日期）', () => {
    expect(staleness(stamp, { ...now, focusId: 'europa' })).toBe('scene');
    expect(staleness(stamp, { ...now, page: 'sun' })).toBe('scene');
    expect(staleness(stamp, { ...now, eventId: 'cme-1', jdTdb: now.jdTdb + 30 })).toBe('scene');
    expect(staleness({ ...stamp, eventId: 'cme-1' }, now)).toBe('scene');
  });
  it('同一事件進行中時間前進：不因日期標示', () => {
    expect(staleness({ ...stamp, eventId: 'cme-1' }, { ...now, eventId: 'cme-1', jdTdb: now.jdTdb + 3 })).toBe('fresh');
  });
  it('時間不是有限值：不標示（不猜）', () => {
    expect(staleness({ ...stamp, jdTdb: Number.NaN }, now)).toBe('fresh');
  });
});

describe('多步操作的第二步預覽（EL-28）', () => {
  it('建立預覽後使用者改看別的天體：預覽失效', () => {
    expect(previewStillValid('jupiter', 'mars')).toBe(false);
  });
  it('觀察對象沒變：仍然有效', () => {
    expect(previewStillValid('jupiter', 'jupiter')).toBe(true);
  });
  it('一般單步預覽沒有記錄觀察對象：不受影響', () => {
    expect(previewStillValid(undefined, 'mars')).toBe(true);
    expect(previewStillValid(null, null)).toBe(true);
  });
});
