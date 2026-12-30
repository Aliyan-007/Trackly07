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
    let timeout = 0;
    setLoading(true);
    setSessionError(null);

    const restore = async () => {
      authDiagnostic({ event: 'session-restoration', status: 'started', authenticated: false });
      try {
        const session = client.auth.getSession();
        const result = await Promise.race([
          session,
          new Promise<never>((_, reject) => {
            timeout = window.setTimeout(
              () =>
                reject(
                  new Error(
                    'Session restoration took too long. Check your connection and try again.',
                  ),
                ),
              12000,
            );
          }),
        ]);
        if (!live) return;
        const authenticated = Boolean(result.data.session?.user);
        authDiagnostic({
          event: 'session-restoration',
          status: authenticated ? 'restored' : 'empty',
          authenticated,
        });
        setUser(result.data.session?.user ?? null);
      } catch (cause) {
        if (!live) return;
        authDiagnostic({
          event: 'session-restoration',
          status: 'error',
          authenticated: false,
        });
        setUser(null);
        setSessionError(message(cause));
      } finally {
        if (live) setLoading(false);
        window.clearTimeout(timeout);
      }
    };
    void restore();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (!live) return;
      setUser(session?.user ?? null);
      setSessionError(null);
      setLoading(false);
    });

    return () => {
      live = false;
      window.clearTimeout(timeout);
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
