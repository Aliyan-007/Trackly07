import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { completeNativeAuth } from '../../services/nativeAuth';
import { getPublicConfig } from '../../services/publicConfig';
import { isNativePlatform } from '../../services/platform';
import { supabase } from '../../services/supabase';
import {
  clearPendingNativeOAuthFlow,
  hasPendingNativeOAuthFlow,
  NATIVE_OAUTH_FLOW_TTL_MS,
  readPendingNativeOAuthFlow,
} from '../../utils/nativeOAuthFlow';
import {
  isNativeAuthCancellation,
  nativeAuthFailureMessage,
  parseNativeAuthCallback,
} from '../../utils/nativeAuthCallback';
import { createNativeCallbackGuard } from '../../utils/nativeCallbackGuard';
import { authDiagnostic } from '../../utils/authDiagnostics';

const CANCELLED_MESSAGE = 'Google sign-in was cancelled. You can try again when you are ready.';
const WEB_CALLBACK_MESSAGE =
  'Authentication returned to the website instead of Trackly. Check the Supabase redirect URLs, then try again.';

function isConfiguredWebAuthCallback(rawUrl: string): boolean {
  const configured = getPublicConfig().VITE_NETLIFY_SITE_URL;
  if (!configured) return false;
  try {
    const callback = new URL(rawUrl);
    const site = new URL(configured);
    if (callback.origin !== site.origin) return false;
    if (!['/', '/app', '/reset-password', '/auth/callback'].includes(callback.pathname)) {
      return false;
    }
    const params = new URLSearchParams(callback.search);
    new URLSearchParams(callback.hash.replace(/^#/, '')).forEach((value, key) => {
      if (!params.has(key)) params.set(key, value);
    });
    return Boolean(
      params.get('code') ||
      params.get('access_token') ||
      params.get('error') ||
      params.get('error_description'),
    );
  } catch {
    return false;
  }
}

/** Bridges Android auth deep links into Supabase without logging credentials. */
export function NativeAuth() {
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const guardRef = useRef(createNativeCallbackGuard());
  const guard = guardRef.current;
  const oauthAttemptActive = useRef(false);

  useEffect(() => {
    if (!isNativePlatform() || !supabase) return;
    let disposed = false;
    let listener: PluginListenerHandle | undefined;
    let browserListener: PluginListenerHandle | undefined;
    let cancellationTimer = 0;

    const clearCancellationTimer = () => {
      if (cancellationTimer) window.clearTimeout(cancellationTimer);
      cancellationTimer = 0;
    };

    const closeSystemBrowser = async () => {
      try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.close().catch(() => undefined);
      } catch {
        // The deep link/session result is still useful if browser cleanup is unavailable.
      }
    };

    const showError = (value: string) => {
      if (disposed) return;
      setError(value);
      window.dispatchEvent(new Event('trackly:native-auth-error'));
    };

    const handle = async (rawUrl: string) => {
      const webCallback = isConfiguredWebAuthCallback(rawUrl);
      authDiagnostic({
        event: 'callback-received',
        source: webCallback ? 'web' : rawUrl.startsWith('trackly://auth/') ? 'native' : 'other',
      });
      if (webCallback) {
        if (!guard.begin('web-callback')) return;
        oauthAttemptActive.current = false;
        clearPendingNativeOAuthFlow();
        await closeSystemBrowser();
        guard.finish();
        showError(WEB_CALLBACK_MESSAGE);
        return;
      }
      if (!rawUrl.startsWith('trackly://auth/')) return;

      if (isNativeAuthCancellation(rawUrl)) {
        if (!guard.begin('cancelled')) return;
        oauthAttemptActive.current = false;
        clearPendingNativeOAuthFlow();
        await closeSystemBrowser();
        guard.finish();
        showError(CANCELLED_MESSAGE);
        return;
      }

      let callback: ReturnType<typeof parseNativeAuthCallback>;
      try {
        callback = parseNativeAuthCallback(rawUrl);
      } catch (cause) {
        if (!guard.begin('invalid-callback')) return;
        oauthAttemptActive.current = false;
        await closeSystemBrowser();
        guard.finish();
        showError(
          cause instanceof Error
            ? cause.message
            : 'This sign-in link is not valid. Please try again.',
        );
        return;
      }

      // Codes are single-use. The key stays in memory after completion so a
      // duplicate appUrlOpen event cannot exchange the same code twice.
      const callbackKey = callback.code ? `code:${callback.code}` : rawUrl;
      if (!guard.begin(callbackKey)) return;
      clearCancellationTimer();

      try {
        const pending = readPendingNativeOAuthFlow(Date.now(), undefined, true);
        if (
          callback.code &&
          callback.path === '/app' &&
          pending &&
          Date.now() - pending.startedAt > NATIVE_OAUTH_FLOW_TTL_MS
        ) {
          throw new Error('This sign-in link is invalid or expired. Please request a new one.');
        }
        if (callback.flowId && pending?.flowId && callback.flowId !== pending.flowId) {
          throw new Error('This sign-in link has invalid authentication state. Please try again.');
        }
        const flowId =
          callback.flowId ??
          (callback.code && callback.path === '/app' ? (pending?.flowId ?? undefined) : undefined);
        authDiagnostic({
          event: 'pkce-exchange',
          destination: callback.path,
          credential: callback.code
            ? 'pkce'
            : callback.accessToken && callback.refreshToken
              ? 'token-pair'
              : 'email',
          correlation: callback.flowId ? 'callback' : flowId ? 'pending' : 'none',
        });
        const result = await completeNativeAuth(rawUrl, flowId);
        clearPendingNativeOAuthFlow();
        await closeSystemBrowser();
        if (disposed) return;
        setError('');
        window.history.replaceState(window.history.state, '', result.path);
        if (result.recovery) window.dispatchEvent(new Event('trackly:password-recovery'));
        window.dispatchEvent(new Event('trackly:native-auth-complete'));
        window.dispatchEvent(new Event('popstate'));
      } catch (cause) {
        const fallback = cause instanceof Error ? cause.message : 'Sign-in could not be completed.';
        const message = nativeAuthFailureMessage(cause, fallback);
        if (!message.startsWith('Network error')) clearPendingNativeOAuthFlow();
        await closeSystemBrowser();
        showError(message);
      } finally {
        oauthAttemptActive.current = false;
        guard.finish();
      }
    };

    const onBrowserFinished = () => {
      if (
        disposed ||
        guard.isActive() ||
        (!oauthAttemptActive.current && !hasPendingNativeOAuthFlow())
      )
        return;
      clearCancellationTimer();
      // A successful deep link can arrive just before browserFinished. Give it
      // a short grace period before treating the event as a cancellation.
      cancellationTimer = window.setTimeout(() => {
        if (
          disposed ||
          guard.isActive() ||
          (!oauthAttemptActive.current && !hasPendingNativeOAuthFlow())
        )
          return;
        oauthAttemptActive.current = false;
        clearPendingNativeOAuthFlow();
        guard.reset();
        showError(CANCELLED_MESSAGE);
      }, 1500);
    };

    const onStarted = () => {
      if (guard.isActive()) return;
      oauthAttemptActive.current = true;
      guard.reset();
      if (!disposed) setError('');
    };
    const onAuthError = () => {
      oauthAttemptActive.current = false;
    };

    const register = async () => {
      const opened = await App.addListener('appUrlOpen', ({ url }) => void handle(url));
      if (disposed) {
        await opened.remove();
        return;
      }
      listener = opened;
      const { Browser } = await import('@capacitor/browser');
      browserListener = await Browser.addListener('browserFinished', onBrowserFinished);
      if (disposed) {
        await browserListener.remove();
        return;
      }
      const launch = await App.getLaunchUrl();
      if (launch?.url) await handle(launch.url);
    };
    window.addEventListener('trackly:native-oauth-started', onStarted);
    window.addEventListener('trackly:native-auth-error', onAuthError);
    void register().catch((cause) => {
      oauthAttemptActive.current = false;
      if (!disposed)
        showError(cause instanceof Error ? cause.message : 'Unable to open sign-in link.');
    });

    return () => {
      disposed = true;
      oauthAttemptActive.current = false;
      clearCancellationTimer();
      window.removeEventListener('trackly:native-oauth-started', onStarted);
      window.removeEventListener('trackly:native-auth-error', onAuthError);
      if (listener) void listener.remove();
      if (browserListener) void browserListener.remove();
    };
  }, [attempt, guard]);

  if (!error) return null;
  return (
    <div className="native-notice" role="alert">
      <span>{error}</span>
      <div className="button-row">
        <button
          type="button"
          className="btn btn-soft"
          onClick={() => {
            oauthAttemptActive.current = false;
            guard.reset();
            setError('');
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </button>
        <button
          type="button"
          className="btn btn-soft"
          onClick={() => {
            oauthAttemptActive.current = false;
            clearPendingNativeOAuthFlow();
            guard.reset();
            setError('');
          }}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
