import { App } from '@capacitor/app';
import { useEffect, useRef } from 'react';
import { useLocation, useSearch } from 'wouter';
import { isNativePlatform } from '../../services/platform';
import { parseWidgetDeepLink, widgetRoute } from '../../utils/widgetDeepLink';

/** Handles only trackly://widget/...; NativeAuth and Calendar retain their callbacks. */
export function WidgetDeepLink() {
  const [location, navigate] = useLocation();
  const search = useSearch();
  const handled = useRef(new Map<string, string>());

  // Forget a link after its one-time navigation has been consumed. This lets
  // the same widget button be used again without allowing launch/event duplicates.
  useEffect(() => {
    const currentRoute = `${location}${search ? `?${search}` : ''}`;
    for (const [rawUrl, route] of handled.current) {
      if (route !== currentRoute) handled.current.delete(rawUrl);
    }
  }, [location, search]);

  useEffect(() => {
    if (!isNativePlatform()) return;
    let disposed = false;
    let listener: { remove: () => Promise<void> } | undefined;
    const handle = (rawUrl: string) => {
      const destination = parseWidgetDeepLink(rawUrl);
      if (!destination) return;
      const route = widgetRoute(destination);
      if (handled.current.get(rawUrl) === route) return;
      handled.current.set(rawUrl, route);
      navigate(route, { replace: true });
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
