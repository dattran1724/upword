import { ReviewRating, SM2State, SM2Result } from './types';

/**
 * SuperMemo SM-2 Spaced Repetition Algorithm
 *
 * @param current Current review state: repetitions, interval (days), easeFactor (min 1.3)
 * @param rating User feedback rating: 'again' | 'hard' | 'good' | 'easy'
 * @param baseDate Reference date for calculating nextReviewAt (defaults to new Date())
 * @returns Updated repetitions, interval, easeFactor and nextReviewAt ISO timestamp
 */
export function calculateNextReview(
  current: SM2State,
  rating: ReviewRating,
  baseDate: Date = new Date()
): SM2Result {
  let repetitions = current.repetitions;
  let interval = current.interval;
  let easeFactor = current.easeFactor ?? 2.5;

  // Rating mapping to SM-2 quality q (0-5)
  // again: 0, hard: 3, good: 4, easy: 5
  const qMap: Record<ReviewRating, number> = {
    again: 0,
    hard: 3,
    good: 4,
    easy: 5,
  };
  const q = qMap[rating];

  if (rating === 'again') {
    repetitions = 0;
    interval = 1;
  } else {
    if (repetitions === 0) {
      interval = 1;
    } else if (repetitions === 1) {
      interval = rating === 'hard' ? 3 : 6;
    } else {
      if (rating === 'hard') {
        interval = Math.max(interval + 1, Math.round(interval * 1.2));
      } else if (rating === 'good') {
        interval = Math.max(interval + 1, Math.round(interval * easeFactor));
      } else {
        // easy rating gets easeFactor plus 1.3 bonus
        interval = Math.max(interval + 1, Math.round(interval * easeFactor * 1.3));
      }
    }
    repetitions += 1;
  }

  // Ease factor formula: EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  easeFactor = easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));

  // Ease factor minimum bound is 1.3
  if (easeFactor < 1.3) {
    easeFactor = 1.3;
  }
  // Round to 2 decimal places
  easeFactor = Math.round(easeFactor * 100) / 100;

  // Calculate next review timestamp in ISO format
  const nextDate = new Date(baseDate.getTime() + interval * 24 * 60 * 60 * 1000);

  return {
    repetitions,
    interval,
    easeFactor,
    nextReviewAt: nextDate.toISOString(),
  };
}
