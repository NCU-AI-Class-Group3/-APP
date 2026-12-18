import { describe, expect, it } from 'vitest';
import { parseGradeResponse, recordGrade, summarize, type GradeBook, type GradeResponse } from './assessment';

const g = (id: string, result: GradeResponse['result'], score = 0): GradeResponse => ({ questionId: id, result, score, maxScore: 4, feedback: '', explanation: '', expectedUnit: null, rubric: [] });

describe('評量批改紀錄（本機）', () => {
  it('後端回應需通過型別收斂；不合法者視為失敗', () => {
    expect(parseGradeResponse({ questionId: 'Q', result: 'correct', score: 4, maxScore: 4, feedback: 'ok', explanation: 'e', expectedUnit: 'deg', rubric: ['a', 1] })).toEqual({
      questionId: 'Q', result: 'correct', score: 4, maxScore: 4, feedback: 'ok', explanation: 'e', expectedUnit: 'deg', rubric: ['a'],
    });
    expect(parseGradeResponse({ questionId: 'Q', result: 'maybe', score: 4, maxScore: 4 })).toBeNull();
    expect(parseGradeResponse({ questionId: 'Q', result: 'correct', score: Number.NaN, maxScore: 4 })).toBeNull();
    expect(parseGradeResponse(null)).toBeNull();
  });

  it('累計嘗試次數；無法判讀不計入', () => {
    let book: GradeBook = {};
    book = recordGrade(book, g('A', 'unit_missing'), 1);
    book = recordGrade(book, g('A', 'unparseable'), 2);
    book = recordGrade(book, g('A', 'correct', 4), 3);
    expect(book.A).toEqual({ result: 'correct', score: 4, maxScore: 4, attempts: 2, atMs: 3 });
  });

  it('進度統計與錯題清單', () => {
    let book: GradeBook = {};
    book = recordGrade(book, g('A', 'correct', 4), 1);
    book = recordGrade(book, g('B', 'incorrect'), 1);
    book = recordGrade(book, g('C', 'unit_mismatch'), 1);
    book = recordGrade(book, g('D', 'needs_review'), 1);
    book = recordGrade(book, g('Z', 'correct', 4), 1);
    const s = summarize(book, ['A', 'B', 'C', 'D', 'E']);
    expect(s).toEqual({ total: 5, attempted: 4, correct: 1, wrongIds: ['B', 'C'], reviewIds: ['D'], autoAccuracy: 1 / 3 });
    expect(summarize({}, ['A']).autoAccuracy).toBeNull();
  });
});
