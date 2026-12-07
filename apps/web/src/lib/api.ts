import { supabase } from '../lib/supabase';
import type { VocabularyItem } from '@upword/shared';

export interface UpsertVocabularyResult {
  vocabulary: VocabularyItem;
  duplicate: boolean;
}

async function findVocabularyForUser(
  word: string,
  userId: string,
): Promise<VocabularyItem | null> {
  const { data, error } = await supabase
    .from('vocabularies')
    .select('*')
    .eq('user_id', userId)
    .ilike('word', word.trim())
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as VocabularyItem | null;
}

async function updateExistingVocabulary(
  existing: VocabularyItem,
  contextSentence?: string | null,
  sourceUrl?: string | null,
): Promise<UpsertVocabularyResult> {
  const updates: Partial<VocabularyItem> = {
    next_review_at: new Date().toISOString(),
    wrong_count: (existing.wrong_count ?? 0) + 1,
  };
  if (contextSentence?.trim()) updates.context_sentence = contextSentence.trim();
  if (sourceUrl?.trim()) updates.source_url = sourceUrl.trim();

  const { data, error } = await supabase
    .from('vocabularies')
    .update(updates)
    .eq('id', existing.id)
    .select()
    .single();
  if (error) throw error;
  return { vocabulary: data as VocabularyItem, duplicate: true };
}

export async function findVocabularyByWord(word: string): Promise<VocabularyItem | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  return findVocabularyForUser(word, user.id);
}

export async function refreshExistingVocabulary(
  word: string,
  contextSentence?: string,
  sourceUrl?: string,
): Promise<UpsertVocabularyResult> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const existing = await findVocabularyForUser(word, user.id);
  if (!existing) throw new Error('Từ vựng không còn trong kho. Vui lòng thử thêm lại.');
  return updateExistingVocabulary(existing, contextSentence, sourceUrl);
}

export async function fetchVocabularies(): Promise<VocabularyItem[]> {
  const { data, error } = await supabase
    .from('vocabularies')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as VocabularyItem[];
}

export async function fetchDueVocabularies(): Promise<VocabularyItem[]> {
  const { data, error } = await supabase
    .from('vocabularies')
    .select('*')
    .lte('next_review_at', new Date().toISOString())
    .order('next_review_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as VocabularyItem[];
}

export async function fetchVocabulariesByRating(
  rating: VocabularyItem['last_rating'],
): Promise<VocabularyItem[]> {
  if (!rating) throw new Error('Review rating is required.');

  const { data, error } = await supabase
    .from('vocabularies')
    .select('*')
    .eq('last_rating', rating)
    .order('next_review_at', { ascending: true });
  if (error) {
    const errorMessage = error.message.toLowerCase();
    const missingRatingColumn = error.code === '42703'
      || error.code === 'PGRST204'
      || (errorMessage.includes('last_rating')
        && (errorMessage.includes('schema cache')
          || errorMessage.includes('does not exist')
          || errorMessage.includes('could not find')));

    if (missingRatingColumn) {
      throw new Error(
        "Supabase chưa có cột last_rating. Mở SQL Editor của project Supabase và chạy: ALTER TABLE public.vocabularies ADD COLUMN IF NOT EXISTS last_rating text;",
      );
    }

    throw new Error(`Không thể tải nhóm ôn tập: ${error.message}`);
  }
  return (data ?? []) as VocabularyItem[];
}

export async function upsertVocabulary(
  vocab: Omit<VocabularyItem, 'id' | 'user_id' | 'created_at'>
): Promise<UpsertVocabularyResult> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const normalizedWord = vocab.word.trim();
  if (!normalizedWord) throw new Error('Vui lòng nhập từ vựng.');

  const existing = await findVocabularyForUser(normalizedWord, user.id);
  if (existing) {
    return updateExistingVocabulary(existing, vocab.context_sentence, vocab.source_url);
  }

  const { data, error } = await supabase
    .from('vocabularies')
    .insert({ ...vocab, word: normalizedWord, user_id: user.id })
    .select()
    .single();
  if (!error) return { vocabulary: data as VocabularyItem, duplicate: false };

  if (error.code === '23505') {
    const racedDuplicate = await findVocabularyForUser(normalizedWord, user.id);
    if (racedDuplicate) {
      return updateExistingVocabulary(racedDuplicate, vocab.context_sentence, vocab.source_url);
    }
  }
  throw error;
}

export async function updateSRSProgress(
  id: string,
  updates: {
    repetitions: number;
    interval: number;
    ease_factor: number;
    next_review_at: string;
    last_rating: NonNullable<VocabularyItem['last_rating']>;
  }
): Promise<void> {
  const { error } = await supabase
    .from('vocabularies')
    .update(updates)
    .eq('id', id);
  if (error) throw error;
}

export async function adjustWrongCount(id: string, delta: number): Promise<number> {
  const { data: vocab, error: fetchError } = await supabase
    .from('vocabularies')
    .select('wrong_count')
    .eq('id', id)
    .single();
  if (fetchError) throw fetchError;

  const nextCount = Math.max(0, ((vocab.wrong_count as number | null) ?? 0) + delta);
  const { error: updateError } = await supabase
    .from('vocabularies')
    .update({ wrong_count: nextCount })
    .eq('id', id);
  if (updateError) throw updateError;
  return nextCount;
}

export async function resetNextReviewForWords(wordIds: string[]): Promise<void> {
  if (wordIds.length === 0) return;
  const { error } = await supabase
    .from('vocabularies')
    .update({ next_review_at: new Date().toISOString() })
    .in('id', wordIds);
  if (error) throw error;
}

export async function deleteVocabulary(id: string): Promise<void> {
  const { error } = await supabase.from('vocabularies').delete().eq('id', id);
  if (error) throw error;
}

export async function enrichVocab(payload: {
  word: string;
  context_sentence?: string;
  source_url?: string;
}): Promise<Record<string, unknown>> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const url = `${supabaseUrl}/functions/v1/hyper-action`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? `HTTP ${res.status}`);
  }
  return res.json();
}
