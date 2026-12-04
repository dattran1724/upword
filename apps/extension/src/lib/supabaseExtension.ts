/**
 * Supabase client for Chrome Extension context.
 *
 * Key difference from web app: We CANNOT use localStorage because:
 * 1. MV3 service workers lose context between events (no persistent memory)
 * 2. Content scripts run in isolated contexts per-tab
 * 3. chrome.storage.local is the only reliable cross-context store in MV3
 *
 * This custom storage adapter bridges Supabase's storage interface to
 * chrome.storage.local so auth tokens persist correctly.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { extensionStorage } from './storage';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export async function warmStorageCache(): Promise<void> {
  await chrome.storage.local.get(null);
}

let _client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: extensionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return _client;
}
