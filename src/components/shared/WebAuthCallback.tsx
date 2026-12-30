import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '../../contexts/AuthContext';
import { isNativePlatform } from '../../services/platform';
import { StartupScreen } from './Feedback';
import { rememberAuthCallbackError } from '../../utils/authCallbackError';

type CallbackDetails = {
  destination: '/app' | '/reset-password';
  recovery: boolean;
  error: string | null;
};

function readCallback(): CallbackDetails | null {
  if (typeof window === 'undefined' || isNativePlatform()) return null;
  const url = new URL(window.location.href);
  const params = new URLSearchParams(url.search);
  new URLSearchParams(url.hash.replace(/^#/, '')).forEach((value, key) => {
    if (!params.has(key)) params.set(key, value);
  });
  const hasCallback = Boolean(
    params.get('code') ||
    params.get('access_token') ||
    params.get('token_hash') ||
    params.get('error') ||
    params.get('error_description'),
  );
  if (!hasCallback) return null;

  const providerError = params.get('error');
  const recovery = url.pathname === '/reset-password' || params.get('type') === 'recovery';
  return {
    destination: recovery ? '/reset-password' : '/app',
    recovery,
    error: providerError
      ? providerError === 'access_denied'
        ? 'Google sign-in was cancelled. You can try again when you are ready.'
        : 'Sign-in could not be completed. Please try again or request a new link.'
      : null,
  };
}

/** Capture web OAuth destinations while leaving Supabase's own PKCE exchange intact. */
export function WebAuthCallback() {
  const { user, loading, sessionError } = useAuth();
  const [, navigate] = useLocation();
  const callback = useRef<CallbackDetails | null>(readCallback());
  const [active, setActive] = useState(() => callback.current !== null);
  const [error, setError] = useState('');

  useEffect(() => {
    const details = callback.current;
    if (!details || !active) return;
    if (loading) return;

    if (details.error || sessionError || !user) {
      const message =
        details.error ||
        sessionError ||
        'This sign-in link is invalid or expired. Please request a new one.';
      setError(message);
      rememberAuthCallbackError(message);
      const cleanDestination = details.recovery ? '/reset-password' : '/sign-in';
      window.history.replaceState(window.history.state, '', cleanDestination);
      setActive(false);
      navigate(cleanDestination);
      return;
    }

    window.history.replaceState(window.history.state, '', details.destination);
    if (details.recovery) window.dispatchEvent(new Event('trackly:password-recovery'));
    setActive(false);
    navigate(details.destination);
  }, [active, loading, navigate, sessionError, user]);

  if (!active || !callback.current || loading || sessionError) return null;
  if (error) {
    return (
      <div className="startup-screen web-auth-callback" role="alert">
        <section className="startup-card">
          <h1 className="serif">We couldn’t complete sign-in.</h1>
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setActive(false);
              navigate(callback.current?.recovery ? '/reset-password' : '/sign-in');
            }}
          >
            Back to authentication
          </button>
        </section>
      </div>
    );
  }
  return (
    <div className="web-auth-callback" role="status">
      <StartupScreen stage="Completing secure sign-in…" />
    </div>
  );
}
