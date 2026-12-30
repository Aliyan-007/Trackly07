import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicConfig } from './publicConfig';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = getPublicConfig();
export const supabase: SupabaseClient | undefined =
  url && key
    ? createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
      })
    : undefined;
export const isSupabaseConfigured = Boolean(supabase);
