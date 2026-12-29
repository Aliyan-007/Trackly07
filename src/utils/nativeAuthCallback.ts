export type NativeAuthCallback = {
  path: '/app' | '/reset-password';
  code?: string;
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
  otpType?: 'signup' | 'recovery' | 'magiclink' | 'email';
  recovery: boolean;
};

export type NativeAuthSessionResult<T> = {
  path: '/app' | '/reset-password';
  user: T | null;
  recovery: boolean;
};

type AuthResult<T> = { data: { user: T }; error: unknown };
type AuthClient<T> = {
  exchangeCodeForSession: (code: string) => Promise<AuthResult<T>>;
  setSession: (tokens: { access_token: string; refresh_token: string }) => Promise<AuthResult<T>>;
  verifyOtp: (value: {
    token_hash: string;
    type: 'signup' | 'recovery' | 'magiclink' | 'email';
  }) => Promise<AuthResult<T>>;
};

/** Validate a custom-scheme callback without logging or persisting its credentials. */
export function parseNativeAuthCallback(rawUrl: string): NativeAuthCallback {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('The sign-in link is invalid. Please request a new one.');
  }
  if (url.protocol !== 'trackly:' || url.hostname !== 'auth') {
    throw new Error('This Trackly sign-in link is not supported.');
  }
  if (url.pathname !== '/app' && url.pathname !== '/reset-password') {
    throw new Error('This Trackly sign-in link has an unknown destination.');
  }

  const params = new URLSearchParams(url.search);
  const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
  fragment.forEach((value, key) => {
    if (!params.has(key)) params.set(key, value);
  });

  if (params.get('error_description') || params.get('error')) {
    throw new Error('Sign-in could not be completed. Please try again or request a new link.');
  }

  const code = params.get('code') || undefined;
  const accessToken = params.get('access_token') || undefined;
  const refreshToken = params.get('refresh_token') || undefined;
  const tokenHash = params.get('token_hash') || undefined;
  const otpType = params.get('type');
  const supportedOtp =
    otpType && ['signup', 'recovery', 'magiclink', 'email'].includes(otpType)
      ? (otpType as NativeAuthCallback['otpType'])
      : undefined;

  if (tokenHash && otpType && !supportedOtp) {
    throw new Error('This email confirmation link is not supported. Please request a new one.');
  }
  if (!code && !(accessToken && refreshToken) && !(tokenHash && supportedOtp)) {
    throw new Error(
      'This sign-in link is missing its authentication credentials. Request a new link.',
    );
  }

  return {
    path: url.pathname,
    code,
    accessToken,
    refreshToken,
    tokenHash,
    otpType: supportedOtp,
    recovery: url.pathname === '/reset-password' || otpType === 'recovery',
  };
}

/** Execute a validated callback against an injected auth client (real or mocked). */
export async function completeNativeAuthWithClient<T>(
  rawUrl: string,
  client: AuthClient<T>,
): Promise<NativeAuthSessionResult<T>> {
  const callback = parseNativeAuthCallback(rawUrl);
  let user: T | null = null;

  if (callback.code) {
    const { data, error } = await client.exchangeCodeForSession(callback.code);
    if (error)
      throw new Error('This sign-in link is invalid or expired. Please request a new one.');
    user = data.user;
  } else if (callback.accessToken && callback.refreshToken) {
    const { data, error } = await client.setSession({
      access_token: callback.accessToken,
      refresh_token: callback.refreshToken,
    });
    if (error)
      throw new Error('This sign-in link is invalid or expired. Please request a new one.');
    user = data.user;
  } else if (callback.tokenHash && callback.otpType) {
    const { data, error } = await client.verifyOtp({
      token_hash: callback.tokenHash,
      type: callback.otpType,
    });
    if (error) throw new Error('This email link is invalid or expired. Please request a new one.');
    user = data.user;
  }

  return {
    path: callback.recovery ? '/reset-password' : callback.path,
    user,
    recovery: callback.recovery,
  };
}
