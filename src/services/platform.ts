import { Capacitor } from '@capacitor/core';
import { getPublicConfig } from './publicConfig';
import { getAuthRedirectUrlForPlatform, type AuthRedirectPath } from '../utils/authRedirect';
import { authDiagnostic } from '../utils/authDiagnostics';

export type NetlifyFunctionName = 'assistant' | 'welcome' | 'google-calendar';

type CapacitorWindow = Window & {
  WEBVIEW_SERVER_URL?: string;
  androidBridge?: { postMessage?: unknown };
  webkit?: { messageHandlers?: { bridge?: { postMessage?: unknown } } };
};

function capacitorWindow(): CapacitorWindow | undefined {
  return typeof window === 'undefined' ? undefined : (window as CapacitorWindow);
}

function hasNativeServerMarker(): boolean {
  const value = capacitorWindow()?.WEBVIEW_SERVER_URL;
  return typeof value === 'string' && value.length > 0;
}

function markerPlatform(): 'android' | 'ios' | null {
  const current = capacitorWindow();
  if (current?.webkit?.messageHandlers?.bridge) return 'ios';
  if (current?.androidBridge || hasNativeServerMarker()) return 'android';
  return null;
}

export function isNativePlatform(): boolean {
  // The early bootstrap normally makes Capacitor report the platform itself.
  // Keep the native-server fallback for WebViews that omit androidBridge from
  // the page global; never treat the local https://localhost origin as web auth.
  return Capacitor.isNativePlatform() || markerPlatform() !== null;
}

export function isAndroidPlatform(): boolean {
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform === 'android';
  return markerPlatform() === 'android';
}

/**
 * Browser.open must use the native plugin, not its web fallback. In particular,
 * a missing bridge must produce an error instead of a website OAuth redirect.
 */
export function canOpenNativeOAuth(): boolean {
  const current = capacitorWindow();
  const androidReady = typeof current?.androidBridge?.postMessage === 'function';
  const iosReady = typeof current?.webkit?.messageHandlers?.bridge?.postMessage === 'function';
  return Capacitor.isNativePlatform() && (androidReady || iosReady);
}

/**
 * Web keeps same-origin Netlify requests. A packaged Android WebView has a
 * local origin, so it must use the explicitly configured public HTTPS site.
 */
export function getNetlifyFunctionUrl(name: NetlifyFunctionName): string {
  const path = `/.netlify/functions/${name}`;
  if (!isNativePlatform()) return path;

  const configured = getPublicConfig().VITE_NETLIFY_SITE_URL;
  if (!configured) {
    throw new Error(
      'The Android backend URL is not configured. Set the public VITE_NETLIFY_SITE_URL and rebuild the app.',
    );
  }

  let site: URL;
  try {
    site = new URL(configured);
  } catch {
    throw new Error('VITE_NETLIFY_SITE_URL must be a valid public HTTPS URL.');
  }
  if (site.protocol !== 'https:') {
    throw new Error('VITE_NETLIFY_SITE_URL must use HTTPS in the Android app.');
  }
  return new URL(path, site).toString();
}

/** Supabase redirect allowlists need the exact web or custom-scheme callback. */
export function getAuthRedirectUrl(path: AuthRedirectPath): string {
  const native = isNativePlatform();
  authDiagnostic({
    event: 'platform',
    platform: Capacitor.getPlatform(),
    native,
    nativeBridge: canOpenNativeOAuth(),
  });
  authDiagnostic({
    event: 'redirect',
    platform: native ? 'native' : 'web',
    path,
    destination: native ? 'custom-scheme' : 'web-origin',
  });
  return getAuthRedirectUrlForPlatform(
    native,
    typeof window === 'undefined' ? undefined : window.location.origin,
    path,
  );
}

/** Open a user-requested external link without sending it through the WebView. */
export async function openExternalUrl(value: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('This link is not valid.');
  }

  const native = isNativePlatform();
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && !native)) {
    throw new Error('Only safe web links can be opened.');
  }

  if (native) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url: url.toString() });
    return;
  }

  if (typeof window !== 'undefined') {
    const opened = window.open(url.toString(), '_blank', 'noopener,noreferrer');
    if (opened) opened.opener = null;
  }
}
