import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { getAccessToken } from '../../services/authToken';
import { isAndroidPlatform, isNativePlatform } from '../../services/platform';
import { useAuth } from '../../contexts/AuthContext';

/** Native lifecycle, system UI, keyboard, back navigation, and reconnect handling. */
export function NativeLifecycle() {
  const [location, navigate] = useLocation();
  const locationRef = useRef(location);
  const navigateRef = useRef(navigate);
  const [networkNotice, setNetworkNotice] = useState('');
  const { loading, sessionError } = useAuth();

  useEffect(() => {
    locationRef.current = location;
    navigateRef.current = navigate;
  }, [location, navigate]);

  // Keep layout clearance tied to the visible viewport when a software keyboard opens.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let restingHeight = window.innerHeight;

    const updateHeight = () => {
      document.documentElement.style.setProperty(
        '--app-viewport-height',
        `${viewport.height}px`,
      );
    };
    const update = () => {
      updateHeight();
      if (isNativePlatform()) return;
      const active = document.activeElement;
      const editing =
        active instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
      if (!editing) {
        restingHeight = viewport.height;
        document.body.classList.remove('keyboard-open');
        return;
      }
      const keyboardOpen = viewport.height < restingHeight - 120;
      document.body.classList.toggle('keyboard-open', keyboardOpen);
      if (!keyboardOpen) restingHeight = viewport.height;
    };

    viewport.addEventListener('resize', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
      document.body.classList.remove('keyboard-open');
    };
  }, []);

  // The native splash remains visible until real session initialization settles.
  useEffect(() => {
    if (!isAndroidPlatform() || loading) return;
    void SplashScreen.hide().catch(() => undefined);
  }, [loading, sessionError]);

  useEffect(() => {
    if (!isNativePlatform()) return;
    let disposed = false;
    let connected: boolean | undefined;
    const handles: PluginListenerHandle[] = [];

    const recover = async () => {
      try {
        await getAccessToken();
      } catch {
        // Supabase's auth state listener will surface an invalid session.
      }
      window.dispatchEvent(new Event('trackly:resume'));
    };

    const add = async (register: () => Promise<PluginListenerHandle>) => {
      try {
        const handle = await register();
        if (disposed) await handle.remove();
        else handles.push(handle);
      } catch {
        // Optional native capabilities must not disable the web app.
      }
    };

    if (isAndroidPlatform()) {
      void StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
      void StatusBar.setBackgroundColor({ color: '#fbfbfa' }).catch(() => undefined);
    }

    const revealActiveField = () => {
      document.body.classList.add('keyboard-open');
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
      ) {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.setTimeout(
          () => active.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' }),
          180,
        );
      }
    };
    const hideKeyboard = () => document.body.classList.remove('keyboard-open');

    void (async () => {
      await add(() =>
        Network.addListener('networkStatusChange', (status) => {
          if (!status.connected) {
            connected = false;
            if (!disposed)
              setNetworkNotice('You are offline. Your local workspace is still available.');
            return;
          }
          if (connected === false) {
            if (!disposed) setNetworkNotice('Connection restored. Syncing your workspace…');
            void recover().finally(() => {
              if (!disposed) setNetworkNotice('');
            });
          } else if (!disposed) {
            setNetworkNotice('');
          }
          connected = true;
        }),
      );
      await add(() =>
        App.addListener('appStateChange', (state) => {
          if (state.isActive) void recover();
        }),
      );
      await add(() =>
        App.addListener('backButton', ({ canGoBack }) => {
          if (document.querySelector('[role="dialog"]')) {
            document.dispatchEvent(new Event('trackly:close-dialog'));
            return;
          }
          if (canGoBack) {
            window.history.back();
            return;
          }
          const current = locationRef.current;
          if (current === '/' || current === '/app') {
            void App.exitApp();
          } else if (
            current === '/sign-in' ||
            current === '/sign-up' ||
            current === '/reset-password'
          ) {
            navigateRef.current('/');
          } else {
            navigateRef.current('/app');
          }
        }),
      );
      await add(() => Keyboard.addListener('keyboardWillShow', revealActiveField));
      await add(() => Keyboard.addListener('keyboardDidShow', revealActiveField));
      await add(() => Keyboard.addListener('keyboardWillHide', hideKeyboard));
      await add(() => Keyboard.addListener('keyboardDidHide', hideKeyboard));
    })();

    return () => {
      disposed = true;
      document.body.classList.remove('keyboard-open');
      handles.forEach((handle) => void handle.remove());
    };
  }, []);

  if (!networkNotice) return null;
  return (
    <div className="native-notice" role="status">
      <span>{networkNotice}</span>
      <button type="button" className="btn btn-soft" onClick={() => setNetworkNotice('')}>
        Dismiss
      </button>
    </div>
  );
}
