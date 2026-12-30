export type NativeOAuthFlowStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type PendingNativeOAuthFlow = {
  flowId: string | null;
  redirectTo: string;
  startedAt: number;
};

export const NATIVE_OAUTH_FLOW_STORAGE_KEY = 'trackly.native-oauth-flow.v1';
export const NATIVE_OAUTH_FLOW_TTL_MS = 10 * 60 * 1000;

const FLOW_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

function defaultStorage(): NativeOAuthFlowStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Store only the non-secret PKCE flow selector and its expiry. The code
 * verifier, authorization code, access token and refresh token stay in
 * Supabase's own storage and are never copied here.
 */
export function rememberNativeOAuthFlow(
  flowId: string | null,
  redirectTo: string,
  now = Date.now(),
  storage: NativeOAuthFlowStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  const value: PendingNativeOAuthFlow = {
    flowId: flowId && FLOW_ID_PATTERN.test(flowId) ? flowId : null,
    redirectTo,
    startedAt: now,
  };
  try {
    storage.setItem(NATIVE_OAUTH_FLOW_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private mode. Supabase can still complete
    // the callback using its own verifier storage.
  }
}

export function readPendingNativeOAuthFlow(
  now = Date.now(),
  storage: NativeOAuthFlowStorage | null = defaultStorage(),
  includeExpired = false,
): PendingNativeOAuthFlow | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(NATIVE_OAUTH_FLOW_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const value = JSON.parse(raw) as Partial<PendingNativeOAuthFlow>;
    const valid =
      typeof value.startedAt === 'number' &&
      Number.isFinite(value.startedAt) &&
      value.startedAt <= now + 60_000 &&
      value.redirectTo === 'trackly://auth/app' &&
      (value.flowId === null ||
        (typeof value.flowId === 'string' && FLOW_ID_PATTERN.test(value.flowId)));
    if (!valid) {
      clearPendingNativeOAuthFlow(storage);
      return null;
    }
    const pending = value as PendingNativeOAuthFlow;
    if (now - pending.startedAt > NATIVE_OAUTH_FLOW_TTL_MS && !includeExpired) {
      clearPendingNativeOAuthFlow(storage);
      return null;
    }
    return pending;
  } catch {
    clearPendingNativeOAuthFlow(storage);
    return null;
  }
}

export function hasPendingNativeOAuthFlow(
  now = Date.now(),
  storage: NativeOAuthFlowStorage | null = defaultStorage(),
): boolean {
  return readPendingNativeOAuthFlow(now, storage) !== null;
}

export function clearPendingNativeOAuthFlow(
  storage: NativeOAuthFlowStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(NATIVE_OAUTH_FLOW_STORAGE_KEY);
  } catch {
    // A storage failure must not prevent the rest of authentication cleanup.
  }
}
