import { Capacitor } from '@capacitor/core';
import { getPublicConfig } from './publicConfig';
import { getAuthRedirectUrlForPlatform, type AuthRedirectPath } from '../utils/authRedirect';

export type NetlifyFunctionName = 'assistant' | 'welcome';

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function isAndroidPlatform(): boolean {
  return Capacitor.getPlatform() === 'android';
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
  return getAuthRedirectUrlForPlatform(
    isNativePlatform(),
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
