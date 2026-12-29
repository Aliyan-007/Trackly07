import { supabase } from './supabase';

/** Return a current user token, refreshing it shortly before it expires. */
export async function getAccessToken(): Promise<string> {
  if (!supabase) throw new Error('Sign in to Trackly before using this feature.');

  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error('Your session could not be read. Please try again.');
  let session = data.session;
  if (!session) throw new Error('Your session has expired. Please sign in again.');

  const expiresSoon =
    typeof session.expires_at === 'number' && session.expires_at * 1000 < Date.now() + 60_000;
  if (expiresSoon) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error || !refreshed.data.session) {
      throw new Error(
        'Your session could not be refreshed. Check your connection or sign in again.',
      );
    }
    session = refreshed.data.session;
  }
  return session.access_token;
}
