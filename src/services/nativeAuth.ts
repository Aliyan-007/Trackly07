import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type NativeAuthResult = {
  path: '/app' | '/reset-password';
  user: User | null;
  recovery: boolean;
};

/**
 * Complete a Supabase callback delivered to the Android custom-scheme activity.
 * Tokens are consumed by Supabase and are never written to logs or storage here.
 */
export async function completeNativeAuth(rawUrl: string): Promise<NativeAuthResult> {
  if (!supabase) throw new Error('Supabase is not configured.');

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('The sign-in link is invalid. Please request a new one.');
  }
  if (url.protocol !== 'trackly:' || url.hostname !== 'auth') {
    throw new Error('This Trackly sign-in link is not supported.');
  }
  if (url.pathname !== '/app' && url.pathname !== '/reset-password') {
    throw new Error('This Trackly sign-in link has an unknown destination.');
  }

  const params = new URLSearchParams(url.search);
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
  fragment.forEach((value, key) => {
    if (!params.has(key)) params.set(key, value);
  });

  const authError = params.get('error_description') || params.get('error');
  if (authError)
    throw new Error('Sign-in could not be completed. Please try again or request a new link.');

  let user: User | null = null;
  const code = params.get('code');
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  const tokenHash = params.get('token_hash');
  const otpType = params.get('type');

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error)
      throw new Error('This sign-in link is invalid or expired. Please request a new one.');
    user = data.user;
  } else if (accessToken && refreshToken) {
    const { data, error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error)
      throw new Error('This sign-in link is invalid or expired. Please request a new one.');
    user = data.user;
  } else if (tokenHash && otpType) {
    if (!['signup', 'recovery', 'magiclink', 'email'].includes(otpType)) {
      throw new Error('This email confirmation link is not supported. Please request a new one.');
    }
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as 'signup' | 'recovery' | 'magiclink' | 'email',
    });
    if (error) throw new Error('This email link is invalid or expired. Please request a new one.');
    user = data.user;
  }

  if (!code && !(accessToken && refreshToken) && !(tokenHash && otpType)) {
    throw new Error(
      'This sign-in link is missing its authentication credentials. Request a new link.',
    );
  }

  return {
    path: url.pathname,
    user,
    recovery: url.pathname === '/reset-password' || params.get('type') === 'recovery',
  };
}
