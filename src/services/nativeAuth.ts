import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { completeNativeAuthWithClient } from '../utils/nativeAuthCallback';

export type NativeAuthResult = {
  path: '/app' | '/reset-password';
  user: User | null;
  recovery: boolean;
};

/**
 * Complete a Supabase callback delivered to the Android custom-scheme activity.
 * Tokens are consumed by Supabase and are never written to logs or storage here.
 */
export async function completeNativeAuth(
  rawUrl: string,
  flowId?: string,
): Promise<NativeAuthResult> {
  if (!supabase) throw new Error('Supabase is not configured.');
  return completeNativeAuthWithClient(rawUrl, supabase.auth, flowId);
}
