import type { VocabularyItem } from './types';

export function getTodayVocabCount(list: VocabularyItem[], now = new Date()): number {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();

  return list.filter((item) => {
    const createdAt = new Date(item.created_at);
    return createdAt.getFullYear() === year
      && createdAt.getMonth() === month
      && createdAt.getDate() === day;
  }).length;
}

export function getLast48hVocab(list: VocabularyItem[], now = new Date()): VocabularyItem[] {
  const cutoff = now.getTime() - 48 * 60 * 60 * 1000;
  return list.filter((item) => {
    const createdAt = new Date(item.created_at).getTime();
    return Number.isFinite(createdAt) && createdAt >= cutoff && createdAt <= now.getTime();
  });
}

export function getTopWrongVocab(list: VocabularyItem[]): VocabularyItem[] {
  return list
    .filter((item) => (item.wrong_count ?? 0) > 0)
    .slice()
    .sort((a, b) => (b.wrong_count ?? 0) - (a.wrong_count ?? 0));
}

export function chunkVocabList(list: VocabularyItem[], chunkSize = 30): VocabularyItem[][] {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new RangeError('chunkSize must be a positive integer');
  }

  const chunks: VocabularyItem[][] = [];
  for (let index = 0; index < list.length; index += chunkSize) {
    chunks.push(list.slice(index, index + chunkSize));
  }
  return chunks;
}
