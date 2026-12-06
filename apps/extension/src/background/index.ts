/**
 * Background Service Worker — Manifest V3
 *
 * Responsibilities:
 * 1. Persist Supabase session via chrome.storage.local (warm cache on startup)
 * 2. Handle SAVE_VOCABULARY messages from content script:
 *    - Call Edge Function `enrich-vocab` with user's Bearer token
 *    - Upsert the enriched word into Supabase `vocabularies` table
 *    - Return success / error back to the content script
 * 3. Handle GET_RECENT_VOCAB messages from popup
 * 4. Handle AUTH_SIGN_IN / AUTH_SIGN_OUT from popup
 * 5. Handle GET_SESSION from popup
 */

import { warmStorageCache, getSupabaseClient } from '../lib/supabaseExtension';

// Warm the cache immediately when the service worker starts so that
// synchronous `getItem` calls inside the Supabase client work correctly.
warmStorageCache().then(() => {
  console.log('[UpWORD BG] Storage cache warmed, Supabase client ready.');
});

const EDGE_FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/hyper-action`;

// ─── Message Router ───────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  switch (message.type) {
    case 'PING':
      sendResponse({ status: 'PONG' });
      return false;

    case 'SAVE_VOCABULARY':
      handleSaveVocabulary(message.payload)
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, error: String(err) }));
      return true; // keep channel open for async response

    case 'ENRICH_VOCABULARY':
      handleEnrichVocabulary(message.payload)
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, error: String(err) }));
      return true;

    case 'GENERATE_WORD_EXAMPLE':
      handleGenerateWordExample(message.payload)
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, error: String(err) }));
      return true;

    case 'GET_RECENT_VOCAB':
      handleGetRecentVocab()
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, error: String(err) }));
      return true;

    case 'AUTH_SIGN_IN':
      handleSignIn(message.payload.email, message.payload.password)
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, error: String(err) }));
      return true;

    case 'AUTH_SIGN_OUT':
      handleSignOut()
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, error: String(err) }));
      return true;

    case 'GET_SESSION':
      handleGetSession()
        .then((result) => sendResponse(result))
        .catch((err) => sendResponse({ success: false, error: String(err) }));
      return true;

    default:
      return false;
  }
});

// ─── Handlers ─────────────────────────────────────────────────────────────────

interface VocabularyPayload {
  word: string;
  context_sentence?: string;
  source_url?: string;
  enriched?: Record<string, unknown>;
}

async function getAuthenticatedSession() {
  await warmStorageCache();
  const supabase = getSupabaseClient();
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session) throw new Error('Not authenticated. Please sign in via the UpWORD popup.');
  return { supabase, session };
}

async function requestEnrichment(
  payload: VocabularyPayload,
  accessToken: string,
  mode: 'quick' | 'example' = 'quick',
): Promise<Record<string, unknown>> {
  const requestBody = mode === 'example'
    ? { word: payload.word.trim(), mode }
    : {
      word: payload.word.trim(),
      context_sentence: payload.context_sentence,
      source_url: payload.source_url,
      mode,
    };
  const response = await fetch(EDGE_FUNCTION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI enrichment failed: ${response.status} ${errorText}`);
  }
  return await response.json() as Record<string, unknown>;
}

async function handleGenerateWordExample(payload: { word: string }): Promise<{
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
}> {
  try {
    const word = payload.word?.trim();
    if (!word) throw new Error('A vocabulary word is required to generate an example.');

    const { session } = await getAuthenticatedSession();
    const example = await requestEnrichment({ word }, session.access_token, 'example');
    if (typeof example.context_sentence !== 'string' || !example.context_sentence.trim()) {
      throw new Error('AI did not return an example sentence.');
    }
    return { success: true, data: example };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function handleEnrichVocabulary(payload: VocabularyPayload): Promise<{
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
}> {
  try {
    const { session } = await getAuthenticatedSession();
    const enriched = await requestEnrichment(payload, session.access_token);
    if (typeof enriched.meaning_vi !== 'string' || !enriched.meaning_vi.trim()) {
      throw new Error('AI did not return a Vietnamese translation.');
    }
    return { success: true, data: enriched };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function handleSaveVocabulary(payload: {
  word: string;
  context_sentence?: string;
  source_url?: string;
  enriched?: Record<string, unknown>;
}): Promise<{ success: boolean; error?: string; data?: unknown }> {
  try {
    const { supabase, session } = await getAuthenticatedSession();
    const enriched = payload.enriched ?? await requestEnrichment(payload, session.access_token);
    if (typeof enriched.meaning_vi !== 'string' || !enriched.meaning_vi.trim()) {
      throw new Error('AI did not return a Vietnamese translation.');
    }

    return await persistEnrichedVocabulary(supabase, session.user.id, payload, enriched);
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function persistEnrichedVocabulary(
  supabase: ReturnType<typeof getSupabaseClient>,
  userId: string,
  payload: VocabularyPayload,
  enriched: Record<string, unknown>,
): Promise<{ success: boolean; error?: string; data?: unknown }> {
  const record = {
    user_id: userId,
    word: (enriched.word as string)?.trim() || payload.word.trim(),
    meaning_vi: enriched.meaning_vi as string || '',
    context_sentence: enriched.context_sentence as string || payload.context_sentence?.trim() || null,
    source_url: enriched.source_url as string || payload.source_url?.trim() || null,
  };

  const { data: existing, error: findError } = await supabase
    .from('vocabularies')
    .select('id')
    .eq('user_id', userId)
    .ilike('word', record.word)
    .limit(1)
    .maybeSingle();
  if (findError) return { success: false, error: `DB error: ${findError.message}` };

  if (existing) {
    const { error: updateError } = await supabase
      .from('vocabularies')
      .update(record)
      .eq('id', existing.id);
    if (updateError) return { success: false, error: `DB error: ${updateError.message}` };
  } else {
    const { error: insertError } = await supabase
      .from('vocabularies')
      .insert(record);
    if (insertError) return { success: false, error: `DB error: ${insertError.message}` };
  }

  return { success: true, data: enriched };
}

async function handleGetRecentVocab(): Promise<{
  success: boolean;
  data?: unknown[];
  error?: string;
}> {
  await warmStorageCache();
  const supabase = getSupabaseClient();

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    return { success: false, error: 'Not authenticated' };
  }

  const { data, error } = await supabase
    .from('vocabularies')
    .select('id, word, meaning_vi, part_of_speech, phonetic, audio_url, created_at')
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) return { success: false, error: error.message };
  return { success: true, data: data ?? [] };
}

async function handleSignIn(email: string, password: string): Promise<{
  success: boolean;
  error?: string;
  user?: unknown;
}> {
  await warmStorageCache();
  const supabase = getSupabaseClient();

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { success: false, error: error.message };
  return { success: true, user: data.user };
}

async function handleSignOut(): Promise<{ success: boolean; error?: string }> {
  await warmStorageCache();
  const supabase = getSupabaseClient();

  const { error } = await supabase.auth.signOut();
  if (error) return { success: false, error: error.message };
  return { success: true };
}

async function handleGetSession(): Promise<{
  success: boolean;
  session?: unknown;
  error?: string;
}> {
  await warmStorageCache();
  const supabase = getSupabaseClient();

  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) return { success: false, error: error.message };
  return { success: true, session };
}
