import { describe, it, expect } from 'vitest';
import { calculateNextReview } from '../sm2';

describe('SM-2 Algorithm (calculateNextReview)', () => {
  const fixedBaseDate = new Date('2026-01-01T00:00:00.000Z');

  it('resets repetitions to 0 and interval to 1 on "again" rating', () => {
    const current = { repetitions: 4, interval: 25, easeFactor: 2.5 };
    const result = calculateNextReview(current, 'again', fixedBaseDate);

    expect(result.repetitions).toBe(0);
    expect(result.interval).toBe(1);
    expect(result.easeFactor).toBeLessThan(2.5);
    expect(result.nextReviewAt).toBe('2026-01-02T00:00:00.000Z');
  });

  it('sets interval to 1 for first review on "good" rating', () => {
    const current = { repetitions: 0, interval: 0, easeFactor: 2.5 };
    const result = calculateNextReview(current, 'good', fixedBaseDate);

    expect(result.repetitions).toBe(1);
    expect(result.interval).toBe(1);
    expect(result.easeFactor).toBe(2.5); // q=4: EF remains unchanged
    expect(result.nextReviewAt).toBe('2026-01-02T00:00:00.000Z');
  });

  it('sets interval to 6 for second review on "good" rating', () => {
    const current = { repetitions: 1, interval: 1, easeFactor: 2.5 };
    const result = calculateNextReview(current, 'good', fixedBaseDate);

    expect(result.repetitions).toBe(2);
    expect(result.interval).toBe(6);
    expect(result.easeFactor).toBe(2.5);
    expect(result.nextReviewAt).toBe('2026-01-07T00:00:00.000Z');
  });

  it('sets interval to 3 for second review on "hard" rating and decreases easeFactor', () => {
    const current = { repetitions: 1, interval: 1, easeFactor: 2.5 };
    const result = calculateNextReview(current, 'hard', fixedBaseDate);

    expect(result.repetitions).toBe(2);
    expect(result.interval).toBe(3);
    expect(result.easeFactor).toBe(2.36); // 2.5 - 0.14
    expect(result.nextReviewAt).toBe('2026-01-04T00:00:00.000Z');
  });

  it('increases easeFactor and awards bonus interval on "easy" rating', () => {
    const current = { repetitions: 2, interval: 6, easeFactor: 2.5 };
    const result = calculateNextReview(current, 'easy', fixedBaseDate);

    expect(result.repetitions).toBe(3);
    // 6 * 2.5 * 1.3 = 19.5 -> 20
    expect(result.interval).toBe(20);
    expect(result.easeFactor).toBe(2.6); // 2.5 + 0.1
  });

  it('multiplies previous interval by easeFactor for subsequent "good" reviews', () => {
    const current = { repetitions: 2, interval: 6, easeFactor: 2.5 };
    const result = calculateNextReview(current, 'good', fixedBaseDate);

    expect(result.repetitions).toBe(3);
    // 6 * 2.5 = 15
    expect(result.interval).toBe(15);
    expect(result.easeFactor).toBe(2.5);
    expect(result.nextReviewAt).toBe('2026-01-16T00:00:00.000Z');
  });

  it('never lets easeFactor drop below 1.3', () => {
    let state = { repetitions: 0, interval: 0, easeFactor: 1.35 };

    // Consecutive "again" ratings
    state = calculateNextReview(state, 'again', fixedBaseDate);
    expect(state.easeFactor).toBe(1.3);

    state = calculateNextReview(state, 'again', fixedBaseDate);
    expect(state.easeFactor).toBe(1.3);
  });
});
