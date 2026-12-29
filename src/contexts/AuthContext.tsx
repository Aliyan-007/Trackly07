import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { getAuthRedirectUrl, isNativePlatform, openExternalUrl } from '../services/platform';
import { supabase, isSupabaseConfigured } from '../services/supabase';

export type SignUpResult = {
  error: string | null;
  confirmationRequired: boolean;
};

type Auth = {
  user: User | null;
  loading: boolean;
  configured: boolean;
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        setUser(data.session?.user ?? null);
        setLoading(false);
      })
      .catch(() => {
        setUser(null);
        setLoading(false);
      });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  const error = (cause: unknown) =>
    cause instanceof Error ? cause.message : 'Something went wrong. Please try again.';

  return (
    <C.Provider
      value={{
        user,
        loading,
        configured: isSupabaseConfigured,
        signInWithGoogle: async () => {
          if (!supabase) throw new Error('Supabase is not configured.');
          const native = isNativePlatform();
          const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo: getAuthRedirectUrl('/app'),
              // The system browser can complete OAuth and return to the app scheme.
              skipBrowserRedirect: native,
            },
          });
          if (oauthError) throw oauthError;
          if (native) {
            if (!data.url) throw new Error('Google sign-in could not start. Please try again.');
            await openExternalUrl(data.url);
          }
        },
        signIn: async (email, password) => {
          if (!supabase) return 'Add Supabase environment variables to enable sign-in.';
          const { data, error: signInError } = await supabase.auth.signInWithPassword({
            email,
            password,
          });
          if (signInError) return error(signInError);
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
            return { error: error(signUpError), confirmationRequired: false };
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
          return resetError ? error(resetError) : null;
        },
        updatePassword: async (password) => {
          if (!supabase) return 'Supabase is not configured.';
          const { error: updateError } = await supabase.auth.updateUser({ password });
          return updateError ? error(updateError) : null;
        },
        signOut: async () => {
          try {
            await supabase?.auth.signOut();
          } finally {
            // Always clear the local authenticated view, even if the network
            // logout request cannot reach Supabase.
            setUser(null);
          }
        },
        updateProfile: async (fullName) => {
          if (!supabase) return 'Supabase is not configured.';
          const { data, error: profileError } = await supabase.auth.updateUser({
            data: { full_name: fullName },
          });
          if (data.user) setUser(data.user);
          return profileError ? error(profileError) : null;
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
