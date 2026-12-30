import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  canOpenNativeOAuth,
  getAuthRedirectUrl,
  isNativePlatform,
  openExternalUrl,
} from '../services/platform';
import { supabase, isSupabaseConfigured } from '../services/supabase';
import { authDiagnostic } from '../utils/authDiagnostics';
import { clearPendingNativeOAuthFlow, rememberNativeOAuthFlow } from '../utils/nativeOAuthFlow';
import { rememberAuthCallbackError } from '../utils/authCallbackError';

const INVALID_SESSION_MESSAGE =
  'Your session is invalid or has been revoked. Please sign in again.';
const SESSION_REQUEST_TIMEOUT_MS = 12000;

type AuthFailure = { name?: unknown; status?: unknown; message?: unknown };

/** Network and server outages must not discard an otherwise usable offline session. */
function isRetryableSessionValidationError(cause: unknown): boolean {
  const error = cause as AuthFailure | null;
  const status = typeof error?.status === 'number' ? error.status : null;
  return (
    error?.name === 'AuthRetryableFetchError' ||
    error?.name === 'AuthUnknownError' ||
    status === 0 ||
    (status !== null && status >= 500) ||
    error?.message === 'Session restoration took too long. Check your connection and try again.'
  );
}

/** Bound each auth request so a stalled WebView cannot leave startup pending forever. */
function withSessionDeadline<T>(operation: Promise<T>): Promise<T> {
  let timer: number | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      const error = new Error(
        'Session restoration took too long. Check your connection and try again.',
      );
      error.name = 'AuthRetryableFetchError';
      reject(error);
    }, SESSION_REQUEST_TIMEOUT_MS);
  });
  return Promise.race([operation, deadline]).finally(() => window.clearTimeout(timer));
}

export type SignUpResult = {
  error: string | null;
  confirmationRequired: boolean;
};

type Auth = {
  user: User | null;
  loading: boolean;
  configured: boolean;
  sessionError: string | null;
  retrySession: () => void;
  signInWithGoogle: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (
    email: string,
    password: string,
    fullName?: string,
    role?: string,
  ) => Promise<SignUpResult>;
  sendPasswordReset: (email: string) => Promise<string | null>;
  updatePassword: (password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  updateProfile: (fullName: string) => Promise<string | null>;
};

const C = createContext<Auth | null>(null);
const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : 'Something went wrong. Please try again.';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionAttempt, setSessionAttempt] = useState(0);

  const retrySession = useCallback(() => {
    setSessionError(null);
    setLoading(isSupabaseConfigured);
    setSessionAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      setSessionError(null);
      return;
    }
    const client = supabase;
    let live = true;
    // INITIAL_SESSION is emitted immediately by Supabase. Do not let that
    // preliminary event expose a route before our explicit restoration finishes.
    let initialized = false;
    setLoading(true);
    setSessionError(null);

    const restore = async () => {
      authDiagnostic({ event: 'session-restoration', status: 'started', authenticated: false });
      const invalidate = async () => {
        try {
          await withSessionDeadline(client.auth.signOut({ scope: 'local' }));
        } catch {
          // Local removal happens before Supabase's logout request; a stalled
          // network request must not keep the invalid session on screen.
        }
        if (!live) return;
        rememberAuthCallbackError(INVALID_SESSION_MESSAGE);
        setUser(null);
        setSessionError(null);
      };
      try {
        const result = await withSessionDeadline(client.auth.getSession());
        if (!live) return;
        if (result.error) throw result.error;
        let session = result.data.session;
        if (
          session &&
          typeof session.expires_at === 'number' &&
          session.expires_at * 1000 <= Date.now()
        ) {
          const refreshed = await withSessionDeadline(client.auth.refreshSession());
          if (!live) return;
          if (refreshed.error) {
            if (!isRetryableSessionValidationError(refreshed.error)) {
              await invalidate();
              return;
            }
            throw refreshed.error;
          }
          if (!refreshed.data.session) {
            await invalidate();
            return;
          }
          session = refreshed.data.session;
        }
        if (!session?.user) {
          authDiagnostic({ event: 'session-restoration', status: 'empty', authenticated: false });
          setUser(null);
          return;
        }

        let restoredUser = session.user;
        // getSession reads local storage; getUser verifies the token with Supabase.
        // A network outage is different from a revoked token and must not log out
        // someone who still has a usable offline workspace.
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          try {
            const verified = await withSessionDeadline(client.auth.getUser(session.access_token));
            if (!live) return;
            if (verified.error) {
              if (!isRetryableSessionValidationError(verified.error)) {
                await invalidate();
                return;
              }
            } else if (!verified.data.user) {
              await invalidate();
              return;
            } else {
              restoredUser = verified.data.user;
            }
          } catch (cause) {
            if (!isRetryableSessionValidationError(cause)) throw cause;
          }
        }
        authDiagnostic({ event: 'session-restoration', status: 'restored', authenticated: true });
        setUser(restoredUser);
      } catch (cause) {
        if (!live) return;
        authDiagnostic({ event: 'session-restoration', status: 'error', authenticated: false });
        setUser(null);
        setSessionError(message(cause));
      } finally {
        if (live) {
          initialized = true;
          setLoading(false);
        }
      }
    };
    void restore();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!live) return;
      if (event === 'SIGNED_OUT') {
        initialized = true;
        setUser(null);
        setSessionError(null);
        setLoading(false);
        return;
      }
      // The explicit restore above is authoritative for INITIAL_SESSION. Other
      // events still update the user immediately after sign-in or token refresh.
      if (event === 'INITIAL_SESSION' && !initialized) return;
      setUser(session?.user ?? null);
      setLoading(false);
      if (event === 'TOKEN_REFRESHED' && !session) {
        setSessionError('Your session has expired. Please sign in again.');
      }
    });

    return () => {
      live = false;
      subscription.unsubscribe();
    };
  }, [sessionAttempt]);

  return (
    <C.Provider
      value={{
        user,
        loading,
        configured: isSupabaseConfigured,
        sessionError,
        retrySession,
        signInWithGoogle: async () => {
          if (!supabase) throw new Error('Supabase is not configured.');
          const native = isNativePlatform();
          const redirectTo = getAuthRedirectUrl('/app');
          authDiagnostic({
            event: 'oauth-started',
            platform: native ? 'native' : 'web',
            destination: native ? 'custom-scheme' : 'web-origin',
          });
          const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo,
              skipBrowserRedirect: native,
            },
          });
          if (oauthError) throw oauthError;
          if (native) {
            if (!data.url) throw new Error('Google sign-in could not start. Please try again.');
            // Keep the exact custom-scheme redirect allow-list entry intact. The
            // flow selector is correlated locally instead of appending a query
            // parameter that exact Supabase allow-list entries would reject.
            rememberNativeOAuthFlow(data.flowId ?? null, redirectTo);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('trackly:native-oauth-started'));
            }
            try {
              if (!canOpenNativeOAuth()) {
                throw new Error(
                  'The native browser is unavailable. Close and reopen Trackly, then try again.',
                );
              }
              await openExternalUrl(data.url);
            } catch (cause) {
              clearPendingNativeOAuthFlow();
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('trackly:native-auth-error'));
              }
              throw cause;
            }
          }
        },
        signIn: async (email, password) => {
          if (!supabase) return 'Add Supabase environment variables to enable sign-in.';
          const { data, error: signInError } = await supabase.auth.signInWithPassword({
            email,
            password,
          });
          if (signInError) return message(signInError);
          if (data.user) setUser(data.user);
          return null;
        },
        signUp: async (email, password, fullName?: string, role?: string) => {
          if (!supabase) {
            return {
              error: 'Add Supabase environment variables to enable registration.',
              confirmationRequired: false,
            };
          }
          const { data, error: signUpError } = await supabase.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: getAuthRedirectUrl('/app'),
              data: { full_name: fullName || email.split('@')[0], role: role || 'Student' },
            },
          });
          if (signUpError) {
            return { error: message(signUpError), confirmationRequired: false };
          }
          if (data.session) {
            if (data.user) setUser(data.user);
            return { error: null, confirmationRequired: false };
          }
          return { error: null, confirmationRequired: true };
        },
        sendPasswordReset: async (email) => {
          if (!supabase) return 'Supabase is not configured.';
          const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: getAuthRedirectUrl('/reset-password'),
          });
          return resetError ? message(resetError) : null;
        },
        updatePassword: async (password) => {
          if (!supabase) return 'Supabase is not configured.';
          const { error: updateError } = await supabase.auth.updateUser({ password });
          return updateError ? message(updateError) : null;
        },
        signOut: async () => {
          try {
            await supabase?.auth.signOut();
          } finally {
            clearPendingNativeOAuthFlow();
            setUser(null);
          }
        },
        updateProfile: async (fullName) => {
          if (!supabase) return 'Supabase is not configured.';
          const { data, error: profileError } = await supabase.auth.updateUser({
            data: { full_name: fullName },
          });
          if (data.user) setUser(data.user);
          return profileError ? message(profileError) : null;
        },
      }}
    >
      {children}
    </C.Provider>
  );
}

export function useAuth() {
  const context = useContext(C);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
