import { describe, expect, it } from 'vitest';
import { supersededFlightNote } from './flightNotes';

describe('飛行途中改道（EL-32）', () => {
  it('前一段飛行尚未結束就改飛別處：明確標示舊行程已取消並指出新目標', () => {
    const note = supersededFlightNote({ id: 'io', name: '木衛一' }, { id: 'europa', name: '木衛二' });
    expect(note).toContain('飛往木衛一的行程已取消');
    expect(note).toContain('木衛二');
  });
  it('沒有進行中的飛行、或再次飛往同一個目標時不產生訊息', () => {
    expect(supersededFlightNote(null, { id: 'europa', name: '木衛二' })).toBeNull();
    expect(supersededFlightNote({ id: 'europa', name: '木衛二' }, { id: 'europa', name: '木衛二' })).toBeNull();
  });
});
