import type { PluginListenerHandle } from '@capacitor/core';
import { getAccessToken } from './authToken';
import { getPublicConfig } from './publicConfig';
import { isAndroidPlatform } from './platform';
import type { WidgetSnapshot } from '../utils/widgetProjection';
import type { DailyQuoteSnapshot } from '../utils/dailyQuoteProjection';
import type { Preferences } from '../types';

export type WidgetWorkspaceChanged = { ownerId: string };

type NativeWidgets = {
  publishSnapshot: (options: {
    ownerId: string;
    snapshot: string;
    accessToken: string;
    supabaseUrl: string;
    anonKey: string;
    stale: boolean;
  }) => Promise<void>;
  publishQuote: (options: { snapshot: string }) => Promise<void>;
  publishTheme: (options: { snapshot: string }) => Promise<void>;
  clear: () => Promise<void>;
  clearQuote: () => Promise<void>;
  refresh: () => Promise<void>;
  addListener: (
    eventName: 'workspaceChanged',
    listener: (event: WidgetWorkspaceChanged) => void,
  ) => Promise<PluginListenerHandle>;
};

let nativePromise: Promise<NativeWidgets | null> | undefined;

function nativeWidgets(): Promise<NativeWidgets | null> {
  if (!isAndroidPlatform()) return Promise.resolve(null);
  if (!nativePromise) {
    nativePromise = import('@capacitor/core').then(({ registerPlugin }) =>
      registerPlugin<NativeWidgets>('TracklyWidgets'),
    );
  }
  return nativePromise;
}

/** Publish only the whitelisted projection; the access token remains volatile natively. */
export async function publishWidgetSnapshot(snapshot: WidgetSnapshot): Promise<void> {
  const native = await nativeWidgets();
  if (!native || !snapshot.ownerId) return;
  const config = getPublicConfig();
  let accessToken = '';
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      accessToken = await getAccessToken();
    } catch {
      // The projection can still be cached and labelled outdated offline.
    }
  }
  await native.publishSnapshot({
    ownerId: snapshot.ownerId,
    snapshot: JSON.stringify(snapshot),
    accessToken,
    supabaseUrl: config.VITE_SUPABASE_URL,
    anonKey: config.VITE_SUPABASE_ANON_KEY,
    stale: snapshot.stale || !accessToken,
  });
}

/** Publish appearance only; this never includes owner or workspace data. */
export async function publishWidgetTheme(theme: Preferences['theme']): Promise<void> {
  const native = await nativeWidgets();
  if (native) await native.publishTheme({ snapshot: JSON.stringify({ theme }) });
}

/** Publish only public quote fields; no owner, token, or workspace data crosses. */
export async function publishDailyQuote(snapshot: DailyQuoteSnapshot): Promise<void> {
  const native = await nativeWidgets();
  if (!native) return;
  if (!snapshot.enabled) {
    await native.clearQuote();
    return;
  }
  await native.publishQuote({ snapshot: JSON.stringify(snapshot) });
}

export async function clearDailyQuote(): Promise<void> {
  const native = await nativeWidgets();
  if (native) await native.clearQuote();
}

export async function clearWidgetSnapshot(): Promise<void> {
  const native = await nativeWidgets();
  // Clear only owner-scoped workspace data. The separate public quote category
  // is cleared by clearDailyQuote when its own consent is disabled.
  if (native) await native.clear();
}

export async function refreshWidgetViews(): Promise<void> {
  const native = await nativeWidgets();
  if (native) await native.refresh();
}

export async function addWidgetWorkspaceListener(
  listener: (event: WidgetWorkspaceChanged) => void,
): Promise<PluginListenerHandle | null> {
  const native = await nativeWidgets();
  if (!native) return null;
  return native.addListener('workspaceChanged', listener);
}
