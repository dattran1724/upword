import { supabase } from '../lib/supabase';
import type { VocabularyItem } from '@upword/shared';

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

export async function upsertVocabulary(
  vocab: Omit<VocabularyItem, 'id' | 'user_id' | 'created_at'>
): Promise<VocabularyItem> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const normalizedWord = vocab.word.trim();
  if (!normalizedWord) throw new Error('Vui lòng nhập từ vựng.');

  const { data: existing, error: findError } = await supabase
    .from('vocabularies')
    .select('id')
    .eq('user_id', user.id)
    .ilike('word', normalizedWord)
    .limit(1)
    .maybeSingle();
  if (findError) throw findError;

  if (existing) {
    const { data, error } = await supabase
      .from('vocabularies')
      .update({ ...vocab, word: normalizedWord })
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    return data as VocabularyItem;
  }

  const { data, error } = await supabase
    .from('vocabularies')
    .insert({ ...vocab, word: normalizedWord, user_id: user.id })
    .select()
    .single();
  if (error) throw error;
  return data as VocabularyItem;
}

export async function updateSRSProgress(
  id: string,
  updates: {
    repetitions: number;
    interval: number;
    ease_factor: number;
    next_review_at: string;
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
