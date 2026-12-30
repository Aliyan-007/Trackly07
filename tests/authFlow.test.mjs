import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getAuthRedirectUrlForPlatform,
  isNativeAuthCallbackUrl,
} from '../src/utils/authRedirect.ts';
import {
  clearPendingNativeOAuthFlow,
  NATIVE_OAUTH_FLOW_STORAGE_KEY,
  NATIVE_OAUTH_FLOW_TTL_MS,
  readPendingNativeOAuthFlow,
  rememberNativeOAuthFlow,
} from '../src/utils/nativeOAuthFlow.ts';
import {
  completeNativeAuthWithClient,
  isNativeAuthCancellation,
  nativeAuthFailureMessage,
  parseNativeAuthCallback,
} from '../src/utils/nativeAuthCallback.ts';
import { createNativeCallbackGuard } from '../src/utils/nativeCallbackGuard.ts';

const user = { id: 'mock-user' };
const flowId = '0123456789abcdef0123456789abcdef';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    values,
  };
}

test('web and Android auth redirects stay on their exact platform callback', () => {
  assert.equal(
    getAuthRedirectUrlForPlatform(false, 'https://trackly.example', '/app'),
    'https://trackly.example/app',
  );
  assert.equal(
    getAuthRedirectUrlForPlatform(false, 'https://trackly.example', '/reset-password'),
    'https://trackly.example/reset-password',
  );
  assert.equal(
    getAuthRedirectUrlForPlatform(true, 'https://localhost', '/app'),
    'trackly://auth/app',
  );
  assert.equal(
    getAuthRedirectUrlForPlatform(true, 'https://localhost', '/reset-password'),
    'trackly://auth/reset-password',
  );
  assert.equal(isNativeAuthCallbackUrl('trackly://auth/app?code=secret'), true);
  assert.equal(isNativeAuthCallbackUrl('https://localhost/app?code=secret'), false);
  assert.equal(isNativeAuthCallbackUrl('trackly://other/app'), false);
});

test('PKCE flow IDs are validated and passed to the matching verifier slot', async () => {
  const callback = parseNativeAuthCallback(
    `trackly://auth/app?code=mock-code&sb_flow_id=${flowId}`,
  );
  assert.equal(callback.flowId, flowId);
  assert.throws(
    () => parseNativeAuthCallback('trackly://auth/app?code=mock-code&sb_flow_id=bad'),
    /invalid authentication state/,
  );

  const calls = [];
  const client = {
    exchangeCodeForSession: async (code, options) => {
      calls.push({ code, options });
      return { data: { user }, error: null };
    },
    setSession: async () => ({ data: { user }, error: null }),
    verifyOtp: async () => ({ data: { user }, error: null }),
  };
  const result = await completeNativeAuthWithClient(
    `trackly://auth/app?code=mock-code&sb_flow_id=${flowId}`,
    client,
  );
  assert.equal(result.user, user);
  assert.deepEqual(calls, [{ code: 'mock-code', options: { flowId } }]);
});

test('a pending flow ID is used when the native callback omits it', async () => {
  const calls = [];
  const client = {
    exchangeCodeForSession: async (code, options) => {
      calls.push({ code, options });
      return { data: { user }, error: null };
    },
    setSession: async () => ({ data: { user }, error: null }),
    verifyOtp: async () => ({ data: { user }, error: null }),
  };
  const result = await completeNativeAuthWithClient(
    'trackly://auth/app?code=mock-code',
    client,
    flowId,
  );
  assert.equal(result.user, user);
  assert.deepEqual(calls, [{ code: 'mock-code', options: { flowId } }]);
});

test('pending native flow correlation expires without storing credentials', () => {
  const storage = memoryStorage();
  const now = 1_000_000;
  rememberNativeOAuthFlow(flowId, 'trackly://auth/app', now, storage);
  assert.equal(readPendingNativeOAuthFlow(now + 1000, storage).flowId, flowId);
  assert.equal(readPendingNativeOAuthFlow(now + NATIVE_OAUTH_FLOW_TTL_MS + 1, storage), null);
  assert.equal(storage.getItem(NATIVE_OAUTH_FLOW_STORAGE_KEY), null);

  rememberNativeOAuthFlow(flowId, 'https://wrong.example/app', now, storage);
  assert.equal(readPendingNativeOAuthFlow(now, storage), null);
  rememberNativeOAuthFlow(flowId, 'trackly://auth/app', now, storage);
  clearPendingNativeOAuthFlow(storage);
  assert.equal(storage.getItem(NATIVE_OAUTH_FLOW_STORAGE_KEY), null);
});

test('cancellation and network failures have safe distinct messages', () => {
  assert.equal(
    isNativeAuthCancellation('trackly://auth/app?error=access_denied&error_description=secret'),
    true,
  );
  assert.equal(isNativeAuthCancellation('trackly://auth/app?code=mock-code'), false);
  assert.match(
    nativeAuthFailureMessage(new TypeError('Failed to fetch'), 'fallback'),
    /Network error/,
  );
  assert.equal(nativeAuthFailureMessage(new Error('invalid'), 'fallback'), 'fallback');
});

test('duplicate callback keys are ignored until a new OAuth attempt resets the guard', () => {
  const guard = createNativeCallbackGuard();
  assert.equal(guard.begin('code:mock-code'), true);
  assert.equal(guard.isActive(), true);
  assert.equal(guard.begin('code:mock-code'), false);
  guard.finish();
  assert.equal(guard.begin('code:mock-code'), false);
  guard.reset();
  assert.equal(guard.begin('code:mock-code'), true);
});

test('mocked thrown network errors are normalized without leaking callback credentials', async () => {
  const client = {
    exchangeCodeForSession: async () => {
      throw new TypeError('Failed to fetch mock-code');
    },
    setSession: async () => ({ data: { user }, error: null }),
    verifyOtp: async () => ({ data: { user }, error: null }),
  };
  await assert.rejects(
    completeNativeAuthWithClient('trackly://auth/app?code=mock-code', client),
    (error) => {
      assert.match(error.message, /Network error/);
      assert.doesNotMatch(error.message, /mock-code/);
      return true;
    },
  );
});
