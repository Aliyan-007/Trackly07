export type NativeAuthCallback = {
  path: '/app' | '/reset-password';
  code?: string;
  flowId?: string;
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
  exchangeCodeForSession: (
    code: string,
    options?: { flowId?: string },
  ) => Promise<AuthResult<T>>;
  setSession: (tokens: { access_token: string; refresh_token: string }) => Promise<AuthResult<T>>;
  verifyOtp: (value: {
    token_hash: string;
    type: 'signup' | 'recovery' | 'magiclink' | 'email';
  }) => Promise<AuthResult<T>>;
};

/** Recognize a provider cancellation without exposing provider error details. */
export function isNativeAuthCancellation(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'trackly:' || url.hostname !== 'auth') return false;
    const params = new URLSearchParams(url.search);
    new URLSearchParams(url.hash.replace(/^#/, '')).forEach((value, key) => {
      if (!params.has(key)) params.set(key, value);
    });
    return ['access_denied', 'cancelled', 'user_cancelled'].includes(params.get('error') || '');
  } catch {
    return false;
  }
}

/** Keep network failures distinct from an invalid or expired callback. */
export function nativeAuthFailureMessage(cause: unknown, fallback: string): string {
  const candidate = cause as { name?: unknown; message?: unknown } | null;
  const name = typeof candidate?.name === 'string' ? candidate.name : '';
  const text = typeof candidate?.message === 'string' ? candidate.message : '';
  if (
    name === 'AuthRetryableFetchError' ||
    name === 'TypeError' ||
    /fetch failed|network error|failed to fetch/i.test(text)
  ) {
    return 'Network error while completing sign-in. Check your connection and try again.';
  }
  return fallback;
}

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
  const flowId = params.get('sb_flow_id') || undefined;
  if (flowId && !/^[a-zA-Z0-9_-]{8,64}$/.test(flowId)) {
    throw new Error('This sign-in link has invalid authentication state. Please try again.');
  }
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
    ...(flowId ? { flowId } : {}),
    accessToken,
    refreshToken,
    tokenHash,
    otpType: supportedOtp,
    recovery: url.pathname === '/reset-password' || otpType === 'recovery',
  };
}

async function authUser<T>(
  operation: () => Promise<AuthResult<T>>,
  fallback: string,
): Promise<T> {
  try {
    const { data, error } = await operation();
    if (error) throw error;
    if (!data.user) throw new Error(fallback);
    return data.user;
  } catch (cause) {
    throw new Error(nativeAuthFailureMessage(cause, fallback));
  }
}

/** Execute a validated callback against an injected auth client (real or mocked). */
export async function completeNativeAuthWithClient<T>(
  rawUrl: string,
  client: AuthClient<T>,
  flowId?: string,
): Promise<NativeAuthSessionResult<T>> {
  const callback = parseNativeAuthCallback(rawUrl);
  const selectedFlowId = flowId ?? callback.flowId;
  let user: T | null = null;

  if (callback.code) {
    user = await authUser(
      () =>
        client.exchangeCodeForSession(
          callback.code!,
          selectedFlowId ? { flowId: selectedFlowId } : undefined,
        ),
      'This sign-in link is invalid or expired. Please request a new one.',
    );
  } else if (callback.accessToken && callback.refreshToken) {
    user = await authUser(
      () =>
        client.setSession({
          access_token: callback.accessToken!,
          refresh_token: callback.refreshToken!,
        }),
      'This sign-in link is invalid or expired. Please request a new one.',
    );
  } else if (callback.tokenHash && callback.otpType) {
    user = await authUser(
      () =>
        client.verifyOtp({
          token_hash: callback.tokenHash!,
          type: callback.otpType!,
        }),
      'This email link is invalid or expired. Please request a new one.',
    );
  }

  return {
    path: callback.recovery ? '/reset-password' : callback.path,
    user,
    recovery: callback.recovery,
  };
}
