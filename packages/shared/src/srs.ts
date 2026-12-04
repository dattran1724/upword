import { SRSGrade, SRSCalculationResult } from './types';

/**
 * SuperMemo SM-2 Spaced Repetition Algorithm
 * @param grade 0 (Again), 1 (Hard), 2 (Good), 3 (Easy)
 * @param previousRepetitions consecutive successful repetitions
 * @param previousInterval previous review interval in days
 * @param previousEaseFactor current ease factor (default: 2.5)
 */
export function calculateSRS(
  grade: SRSGrade,
  previousRepetitions = 0,
  previousInterval = 0,
  previousEaseFactor = 2.5
): SRSCalculationResult {
  let repetitions = previousRepetitions;
  let interval = previousInterval;
  let ease_factor = previousEaseFactor;

  // Grade mapping for SM-2 formula:
  // grade 0 (Again) -> 0
  // grade 1 (Hard) -> 3
  // grade 2 (Good) -> 4
  // grade 3 (Easy) -> 5
  const qMap: Record<SRSGrade, number> = {
    0: 0,
    1: 3,
    2: 4,
    3: 5,
  };
  const q = qMap[grade];

  if (grade === 0) {
    repetitions = 0;
    interval = 1;
  } else {
    if (repetitions === 0) {
      interval = 1;
    } else if (repetitions === 1) {
      interval = grade === 1 ? 3 : 6;
    } else {
      interval = Math.round(interval * ease_factor);
    }
    repetitions += 1;
  }

  // Calculate new ease factor: EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  ease_factor = ease_factor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (ease_factor < 1.3) {
    ease_factor = 1.3;
  }

  const next_review_at = new Date();
  next_review_at.setDate(next_review_at.getDate() + interval);

  return {
    interval,
    repetitions,
    ease_factor: Number(ease_factor.toFixed(2)),
    next_review_at,
  };
}
