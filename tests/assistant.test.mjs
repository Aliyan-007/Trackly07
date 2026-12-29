import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { handler } from '../netlify/functions/assistant.mjs';

const originalFetch = globalThis.fetch;
const environmentKeys = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'AI_API_URL',
  'AI_API_KEY',
  'AI_MODEL',
];
const originalEnvironment = Object.fromEntries(
  environmentKeys.map((key) => [key, process.env[key]]),
);

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'public-anon-test-key';
  process.env.AI_API_URL = 'https://ai.example.test/v1/chat/completions';
  process.env.AI_API_KEY = 'server-only-test-key';
  process.env.AI_MODEL = 'test-model';
  globalThis.fetch = async () => {
    throw new Error('Unexpected network call in test');
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of environmentKeys) {
    if (originalEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnvironment[key];
  }
});

function event(body = { messages: [{ role: 'user', content: 'Plan my week' }] }) {
  return {
    httpMethod: 'POST',
    headers: { authorization: 'Bearer user-access-token' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockBackend({ allowed = true, upstreamStatus = 200 } = {}) {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/user')) return json({ id: 'user-1', email: 'student@example.test' });
    if (url.endsWith('/rest/v1/rpc/check_ai_rate_limit')) return json(allowed);
    if (url === process.env.AI_API_URL) {
      return upstreamStatus === 200
        ? json({ choices: [{ message: { content: 'A calm study plan' } }] })
        : json({ error: 'rate limited' }, upstreamStatus);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  return calls;
}

test('answers the fixed native CORS preflight without authentication or network calls', async () => {
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    throw new Error('Unexpected network call');
  };
  const result = await handler({ httpMethod: 'OPTIONS', headers: { origin: 'https://localhost' } });
  assert.equal(result.statusCode, 204);
  assert.equal(result.headers['Access-Control-Allow-Origin'], 'https://localhost');
  assert.equal(called, false);
});

test('rejects a missing bearer token without contacting any service', async () => {
  const result = await handler({ ...event(), headers: {} });
  assert.equal(result.statusCode, 401);
  assert.match(JSON.parse(result.body).error, /Authentication required/);
});

test('rejects an expired Supabase token before rate limiting or AI', async () => {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ url: String(input), init });
    return json({ error: 'expired' }, 401);
  };
  const result = await handler(event());
  assert.equal(result.statusCode, 401);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/auth\/v1\/user$/);
});

test('enforces the shared rate limit without calling the AI provider', async () => {
  const calls = mockBackend({ allowed: false });
  const result = await handler(event());
  assert.equal(result.statusCode, 429);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => !call.url.includes('ai.example.test')));
});

test('attaches the user token to Supabase and only the server key to AI', async () => {
  const calls = mockBackend();
  const result = await handler(event());
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body), { message: 'A calm study plan' });

  const authCall = calls.find((call) => call.url.endsWith('/auth/v1/user'));
  const rateCall = calls.find((call) => call.url.endsWith('/rest/v1/rpc/check_ai_rate_limit'));
  const aiCall = calls.find((call) => call.url === process.env.AI_API_URL);
  assert.equal(authCall.init.headers.Authorization, 'Bearer user-access-token');
  assert.equal(rateCall.init.headers.Authorization, 'Bearer user-access-token');
  assert.ok(authCall.init.signal instanceof AbortSignal);
  assert.ok(rateCall.init.signal instanceof AbortSignal);
  assert.equal(aiCall.init.headers.Authorization, 'Bearer server-only-test-key');
  assert.equal(aiCall.init.headers.apikey, undefined);
});

test('returns a service error when token verification is unreachable', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('offline');
  };
  const result = await handler(event());
  assert.equal(result.statusCode, 502);
  assert.match(JSON.parse(result.body).error, /Unable to verify authentication token/);
});

test('does not call the provider when the shared rate-limit service fails', async () => {
  const calls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/auth/v1/user')) {
      return json({ id: 'user-1', email: 'student@example.test' });
    }
    throw new TypeError('offline');
  };
  const result = await handler(event());
  assert.equal(result.statusCode, 503);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((url) => !url.includes('ai.example.test')));
});

test('returns a client error for malformed JSON after authentication', async () => {
  const calls = mockBackend();
  const result = await handler(event('not-json'));
  assert.equal(result.statusCode, 400);
  assert.equal(calls.length, 2);
});

test('does not call a provider when server AI configuration is absent', async () => {
  delete process.env.AI_API_URL;
  delete process.env.AI_API_KEY;
  const calls = mockBackend();
  const result = await handler(event());
  assert.equal(result.statusCode, 503);
  assert.ok(calls.every((call) => !call.url.includes('ai.example.test')));
});
