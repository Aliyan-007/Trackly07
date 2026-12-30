export type AuthRedirectPath = '/app' | '/reset-password';

export const NATIVE_AUTH_REDIRECT_BASE = 'trackly://auth';

/**
 * Keep the web callback on the web origin and the installed-app callback on the
 * custom scheme. In particular, never use the WebView's https://localhost origin
 * as an OAuth redirect target.
 */
export function getAuthRedirectUrlForPlatform(
  native: boolean,
  webOrigin: string | undefined,
  path: AuthRedirectPath,
): string {
  if (native) return `${NATIVE_AUTH_REDIRECT_BASE}${path}`;
  if (!webOrigin) return path;
  return new URL(path, webOrigin).toString();
}

export function isNativeAuthCallbackUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'trackly:' &&
      url.hostname === 'auth' &&
      (url.pathname === '/app' || url.pathname === '/reset-password')
    );
  } catch {
    return false;
  }
}
