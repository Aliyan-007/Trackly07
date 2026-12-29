import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { completeNativeAuth } from '../../services/nativeAuth';
import { isNativePlatform } from '../../services/platform';
import { supabase } from '../../services/supabase';

/** Bridges Android auth deep links into Supabase without putting tokens in the URL bar. */
export function NativeAuth() {
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const lastUrl = useRef('');

  useEffect(() => {
    if (!isNativePlatform() || !supabase) return;
    let disposed = false;
    let listener: PluginListenerHandle | undefined;

    const closeSystemBrowser = async () => {
      const { Browser } = await import('@capacitor/browser');
      await Browser.close().catch(() => undefined);
    };

    const handle = async (rawUrl: string) => {
      if (!rawUrl.startsWith('trackly:') || lastUrl.current === rawUrl) return;
      lastUrl.current = rawUrl;
      try {
        const result = await completeNativeAuth(rawUrl);
        await closeSystemBrowser();
        if (disposed) return;
        setError('');
        window.history.replaceState(null, '', result.path);
        if (result.recovery) window.dispatchEvent(new Event('trackly:password-recovery'));
        window.dispatchEvent(new Event('popstate'));
      } catch (cause) {
        await closeSystemBrowser();
        if (!disposed) {
          setError(cause instanceof Error ? cause.message : 'Sign-in could not be completed.');
        }
      }
    };

    const register = async () => {
      const opened = await App.addListener('appUrlOpen', ({ url }) => void handle(url));
      if (disposed) {
        await opened.remove();
        return;
      }
      listener = opened;
      const launch = await App.getLaunchUrl();
      if (launch?.url) await handle(launch.url);
    };
    void register().catch((cause) => {
      if (!disposed)
        setError(cause instanceof Error ? cause.message : 'Unable to open sign-in link.');
    });

    return () => {
      disposed = true;
      if (listener) void listener.remove();
    };
  }, [attempt]);

  if (!error) return null;
  return (
    <div className="native-notice" role="alert">
      <span>{error}</span>
      <div className="button-row">
        <button
          type="button"
          className="btn btn-soft"
          onClick={() => {
            lastUrl.current = '';
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </button>
        <button type="button" className="btn btn-soft" onClick={() => setError('')}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
