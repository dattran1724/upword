import { describe, expect, it } from 'vitest';
import type { VocabularyItem } from '../types';
import {
  chunkVocabList,
  getLast48hVocab,
  getTodayVocabCount,
  getTopWrongVocab,
} from '../sprintHelper';

function vocabulary(id: string, createdAt: string, wrongCount = 0): VocabularyItem {
  return {
    id,
    user_id: 'user',
    word: id,
    meaning_vi: id,
    repetitions: 0,
    interval: 0,
    ease_factor: 2.5,
    wrong_count: wrongCount,
    next_review_at: createdAt,
    created_at: createdAt,
  };
}

describe('sprint helper functions', () => {
  const now = new Date(2026, 11, 5, 10, 0, 0);

  it('counts words created today in the local timezone', () => {
    const list = [
      vocabulary('today-early', new Date(2026, 11, 5, 0, 0).toISOString()),
      vocabulary('today-late', new Date(2026, 11, 5, 9, 59).toISOString()),
      vocabulary('yesterday', new Date(2026, 11, 4, 23, 59).toISOString()),
    ];

    expect(getTodayVocabCount(list, now)).toBe(2);
  });

  it('includes only vocabulary created in the trailing 48 hours', () => {
    const list = [
      vocabulary('inside', new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()),
      vocabulary('boundary', new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString()),
      vocabulary('outside', new Date(now.getTime() - 48 * 60 * 60 * 1000 - 1).toISOString()),
      vocabulary('future', new Date(now.getTime() + 1).toISOString()),
    ];

    expect(getLast48hVocab(list, now).map(({ id }) => id)).toEqual(['inside', 'boundary']);
  });

  it('sorts words with wrong counts descending and ignores unset or zero values', () => {
    const list = [
      vocabulary('two', now.toISOString(), 2),
      vocabulary('none', now.toISOString()),
      vocabulary('four', now.toISOString(), 4),
      vocabulary('zero', now.toISOString(), 0),
    ];

    expect(getTopWrongVocab(list).map(({ id }) => id)).toEqual(['four', 'two']);
  });

  it('chunks vocabulary without losing order or entries', () => {
    const list = Array.from({ length: 65 }, (_, index) => vocabulary(String(index), now.toISOString()));
    const chunks = chunkVocabList(list, 30);

    expect(chunks.map((chunk) => chunk.length)).toEqual([30, 30, 5]);
    expect(chunks.flat().map(({ id }) => id)).toEqual(list.map(({ id }) => id));
  });

  it('returns no chunks for an empty list and rejects invalid chunk sizes', () => {
    expect(chunkVocabList([])).toEqual([]);
    expect(() => chunkVocabList([], 0)).toThrow(RangeError);
  });
});
