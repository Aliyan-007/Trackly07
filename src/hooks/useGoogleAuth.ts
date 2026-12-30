import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { isNativePlatform } from '../services/platform';

/** Shared Google button state for the authentication choice and auth forms. */
export function useGoogleAuth() {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const reset = () => {
      if (mounted.current) setBusy(false);
    };
    window.addEventListener('trackly:native-auth-error', reset);
    window.addEventListener('trackly:native-auth-complete', reset);
    return () => {
      mounted.current = false;
      window.removeEventListener('trackly:native-auth-error', reset);
      window.removeEventListener('trackly:native-auth-complete', reset);
    };
  }, []);

  const signIn = async () => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await auth.signInWithGoogle();
      // Web Supabase performs its own redirect. On Android the Custom Tab stays
      // open; callback success unmounts this screen and errors emit the event
      // above, which releases the button for a deliberate retry.
      if (!isNativePlatform() && mounted.current) setBusy(false);
    } catch (cause) {
      if (mounted.current) {
        setError(cause instanceof Error ? cause.message : 'Google sign-in could not start.');
        setBusy(false);
      }
    }
  };

  return { busy, error, signIn };
}
