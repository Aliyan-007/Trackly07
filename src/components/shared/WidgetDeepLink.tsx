import { App } from '@capacitor/app';
import { useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import { isNativePlatform } from '../../services/platform';
import { parseWidgetDeepLink, widgetRoute } from '../../utils/widgetDeepLink';

/** Handles only trackly://widget/...; NativeAuth and Calendar retain their callbacks. */
export function WidgetDeepLink() {
  const [, navigate] = useLocation();
  const handled = useRef(new Set<string>());

  useEffect(() => {
    if (!isNativePlatform()) return;
    let disposed = false;
    let listener: { remove: () => Promise<void> } | undefined;
    const handle = (rawUrl: string) => {
      const destination = parseWidgetDeepLink(rawUrl);
      if (!destination || handled.current.has(rawUrl)) return;
      handled.current.add(rawUrl);
      navigate(widgetRoute(destination), { replace: true });
    };
    const register = async () => {
      const opened = await App.addListener('appUrlOpen', ({ url }) => handle(url));
      if (disposed) {
        await opened.remove();
        return;
      }
      listener = opened;
      const launch = await App.getLaunchUrl();
      if (launch?.url) handle(launch.url);
    };
    void register().catch(() => undefined);
    return () => {
      disposed = true;
      if (listener) void listener.remove();
    };
  }, [navigate]);

  return null;
}
