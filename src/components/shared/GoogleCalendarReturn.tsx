import { useEffect } from 'react';
import { App } from '@capacitor/app';
import { isNativePlatform } from '../../services/platform';
import {
  GOOGLE_CALENDAR_CALLBACK_EVENT,
  consumeGoogleCalendarCallback,
  isGoogleCalendarNativeCallback,
  rememberGoogleCalendarCallback,
  type GoogleCalendarCallbackStatus,
} from '../../services/googleCalendar';
import { parseGoogleCalendarNativeCallback } from '../../utils/googleCalendarCallback';

/**
 * Listen for Calendar returns without changing NativeAuth's Supabase ownership
 * of trackly://auth. A credential-free status is all that crosses the bridge.
 */
export function GoogleCalendarReturn() {
  useEffect(() => {
    if (!isNativePlatform()) {
      // Clean a web Calendar return before WebAuthCallback can interpret any
      // extra parameters. Timetable consumes the remembered status after mount.
      const url = new URL(window.location.href);
      if (url.searchParams.has('google_calendar')) {
        const status = consumeGoogleCalendarCallback();
        if (status) rememberGoogleCalendarCallback(status);
      }
      return;
    }
    let disposed = false;
    let listener: { remove: () => Promise<void> } | undefined;

    const handle = async (rawUrl: string) => {
      if (!isGoogleCalendarNativeCallback(rawUrl)) return;
      let status: GoogleCalendarCallbackStatus;
      try {
        status = parseGoogleCalendarNativeCallback(rawUrl);
      } catch {
        status = 'error';
      }
      rememberGoogleCalendarCallback(status);
      window.dispatchEvent(
        new CustomEvent<GoogleCalendarCallbackStatus>(GOOGLE_CALENDAR_CALLBACK_EVENT, {
          detail: status,
        }),
      );
      try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.close();
      } catch {
        // The deep-link status is still useful if browser cleanup is unavailable.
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

    void register().catch(() => undefined);
    return () => {
      disposed = true;
      if (listener) void listener.remove();
    };
  }, []);

  return null;
}
