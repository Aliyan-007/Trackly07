import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, test } from 'node:test';
import {
  CALENDAR_SCOPE,
  calendarCallbackHandler,
  calendarHandler,
  decryptPayload,
  encryptPayload,
} from '../netlify/lib/googleCalendarServer.mjs';
import {
  parseGoogleCalendarNativeCallback,
  readGoogleCalendarWebCallback,
} from '../src/utils/googleCalendarCallback.ts';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ENV_KEYS = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'GOOGLE_CALENDAR_CLIENT_ID',
  'GOOGLE_CALENDAR_CLIENT_SECRET',
  'GOOGLE_CALENDAR_REDIRECT_URI',
  'GOOGLE_CALENDAR_ENCRYPTION_KEY',
  'GOOGLE_CALENDAR_APP_URL',
  'VITE_NETLIFY_SITE_URL',
];
const originalEnvironment = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'public-anon-test-key';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  process.env.GOOGLE_CALENDAR_CLIENT_ID = 'google-client-id';
  process.env.GOOGLE_CALENDAR_CLIENT_SECRET = 'google-client-secret';
  process.env.GOOGLE_CALENDAR_REDIRECT_URI =
    'https://example.netlify.app/.netlify/functions/google-calendar-callback';
  process.env.GOOGLE_CALENDAR_ENCRYPTION_KEY = 'test-only-encryption-key';
  process.env.GOOGLE_CALENDAR_APP_URL = 'https://example.netlify.app';
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_ANON_KEY;
  delete process.env.VITE_NETLIFY_SITE_URL;
  globalThis.fetch = async () => {
    throw new Error('Unexpected network call in Calendar test');
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    if (originalEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnvironment[key];
  }
});

function json(body, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiEvent(body, method = 'POST') {
  return {
    httpMethod: method,
    headers: { authorization: 'Bearer supabase-user-token' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  };
}

function callbackEvent(params) {
  return { httpMethod: 'GET', queryStringParameters: params };
}

function authResponse() {
  return json({ id: USER_ID, email: 'owner@example.test' });
}

test('Calendar uses the narrow event scope and an owner-scoped encrypted vault', async () => {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/user')) return authResponse();
    if (url.includes('/rest/v1/google_calendar_oauth_states')) return json([], 201);
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await calendarHandler(apiEvent({ action: 'connect', returnTo: 'web' }));
  assert.equal(result.statusCode, 200);
  const authorizationUrl = new URL(JSON.parse(result.body).authorizationUrl);
  assert.equal(authorizationUrl.searchParams.get('scope'), CALENDAR_SCOPE);
  assert.equal(
    authorizationUrl.searchParams.get('scope'),
    'https://www.googleapis.com/auth/calendar.events',
  );
  assert.equal(authorizationUrl.searchParams.get('access_type'), 'offline');
  assert.equal(authorizationUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorizationUrl.searchParams.get('include_granted_scopes'), null);
  assert.ok(authorizationUrl.searchParams.get('state'));
  assert.ok(authorizationUrl.searchParams.get('code_challenge'));

  const stateCall = calls.find((call) => call.url.includes('google_calendar_oauth_states'));
  const savedState = JSON.parse(stateCall.init.body);
  assert.equal(savedState.user_id, USER_ID);
  assert.ok(savedState.state_hash);
  assert.ok(savedState.encrypted_verifier);
  assert.equal(savedState.verifier, undefined);
  assert.equal(savedState.access_token, undefined);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer supabase-user-token');
  assert.equal(stateCall.init.headers.Authorization, 'Bearer service-role-test-key');
});

test('Calendar status queries only the authenticated owner and never returns tokens', async () => {
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/user')) return authResponse();
    if (url.includes('/rest/v1/google_calendar_connections')) return json([]);
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await calendarHandler(apiEvent({ action: 'status' }));
  assert.equal(result.statusCode, 200);
  assert.deepEqual(JSON.parse(result.body), { connected: false, configured: true });
  const vaultCall = calls.find((call) => call.url.includes('google_calendar_connections'));
  assert.ok(vaultCall.url.includes(`user_id=eq.${USER_ID}`));
  assert.equal(vaultCall.init.headers.Authorization, 'Bearer service-role-test-key');
  assert.doesNotMatch(result.body, /access_token|refresh_token|encrypted_tokens/);
});

test('Calendar retrieval and creation use server-held Google credentials', async () => {
  const encryptedTokens = encryptPayload({
    access_token: 'google-access-token',
    refresh_token: 'google-refresh-token',
    expiry_date: Date.now() + 3_600_000,
    scope: CALENDAR_SCOPE,
  });
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/user')) return authResponse();
    if (url.includes('/rest/v1/google_calendar_connections')) {
      return json([{ encrypted_tokens: encryptedTokens, calendar_id: 'primary' }]);
    }
    if (
      url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events') &&
      !init.method
    ) {
      return json({
        items: [
          {
            id: 'event-1',
            summary: 'Study session',
            start: { dateTime: '2026-12-28T09:00:00Z' },
            end: { dateTime: '2026-12-28T10:00:00Z' },
          },
        ],
      });
    }
    if (
      url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events') &&
      init.method === 'POST'
    ) {
      return json(
        {
          id: 'event-2',
          summary: 'Created event',
          start: { dateTime: '2026-12-28T11:00:00Z' },
          end: { dateTime: '2026-12-28T12:00:00Z' },
        },
        200,
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const listed = await calendarHandler(
    apiEvent({
      action: 'list',
      timeMin: '2026-12-28T00:00:00Z',
      timeMax: '2026-12-29T00:00:00Z',
    }),
  );
  assert.equal(listed.statusCode, 200);
  assert.equal(JSON.parse(listed.body).events[0].summary, 'Study session');
  assert.doesNotMatch(listed.body, /google-access-token|google-refresh-token|encrypted_tokens/);

  const created = await calendarHandler(
    apiEvent({
      action: 'create',
      event: {
        title: 'Created event',
        start: '2026-12-28T11:00:00Z',
        end: '2026-12-28T12:00:00Z',
      },
    }),
  );
  assert.equal(created.statusCode, 201);
  assert.equal(JSON.parse(created.body).event.id, 'event-2');
  assert.doesNotMatch(created.body, /google-access-token|google-refresh-token/);
  const googleCalls = calls.filter((call) => call.url.startsWith('https://www.googleapis.com/'));
  assert.ok(googleCalls.length >= 2);
  assert.ok(
    googleCalls.every((call) => call.init.headers.Authorization === 'Bearer google-access-token'),
  );
  const createCall = googleCalls.find((call) => call.init.method === 'POST');
  assert.ok(createCall.url.includes('sendUpdates=none'));
  assert.equal(JSON.parse(createCall.init.body).summary, 'Created event');
  assert.doesNotMatch(createCall.init.body, /google-refresh-token/);
});

test('OAuth callback exchanges the code server-side and redirects without credentials', async () => {
  const state = 'single-use-state-value';
  const verifier = 'test-pkce-verifier-with-enough-entropy-123456';
  const calls = [];
  let savedConnection;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes('/rest/v1/rpc/consume_google_calendar_oauth_state')) {
      return json([
        {
          user_id: USER_ID,
          encrypted_verifier: encryptPayload(verifier, 'oauth-verifier'),
          return_to: 'web',
        },
      ]);
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      return json({
        access_token: 'google-access-token',
        refresh_token: 'google-refresh-token',
        expires_in: 3600,
        scope: CALENDAR_SCOPE,
      });
    }
    if (url.includes('/rest/v1/google_calendar_connections') && !init.method) return json([]);
    if (url.includes('/rest/v1/google_calendar_connections') && init.method === 'POST') {
      savedConnection = { url, init };
      return json([], 201);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await calendarCallbackHandler(callbackEvent({ code: 'single-use-code', state }));
  assert.equal(result.statusCode, 302);
  assert.equal(
    result.headers.Location,
    'https://example.netlify.app/timetable?google_calendar=connected',
  );
  assert.doesNotMatch(result.headers.Location, /code=|state=|access_token|refresh_token/);

  const stateCall = calls.find((call) => call.url.includes('consume_google_calendar_oauth_state'));
  const stateBody = JSON.parse(stateCall.init.body);
  assert.equal(stateBody.p_state_hash, createHash('sha256').update(state).digest('hex'));
  assert.doesNotMatch(stateCall.init.body, new RegExp(state));
  const tokenCall = calls.find((call) => call.url === 'https://oauth2.googleapis.com/token');
  const tokenBody = new URLSearchParams(tokenCall.init.body);
  assert.equal(tokenBody.get('code'), 'single-use-code');
  assert.equal(tokenBody.get('code_verifier'), verifier);
  assert.equal(tokenBody.get('client_secret'), 'google-client-secret');

  assert.ok(savedConnection);
  const savedBody = JSON.parse(savedConnection.init.body);
  assert.equal(savedBody.user_id, USER_ID);
  assert.ok(savedBody.encrypted_tokens);
  assert.doesNotMatch(savedBody.encrypted_tokens, /google-access-token|google-refresh-token/);
  const decrypted = decryptPayload(savedBody.encrypted_tokens);
  assert.equal(decrypted.access_token, 'google-access-token');
  assert.equal(decrypted.refresh_token, 'google-refresh-token');
});

test('A replayed or invalid OAuth state cannot exchange a code', async () => {
  let tokenCalls = 0;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('consume_google_calendar_oauth_state')) return json([]);
    if (url === 'https://oauth2.googleapis.com/token') tokenCalls += 1;
    throw new Error(`Unexpected URL: ${url}`);
  };
  const result = await calendarCallbackHandler(
    callbackEvent({ code: 'replayed-code', state: 'invalid-state' }),
  );
  assert.equal(result.statusCode, 302);
  assert.match(result.headers.Location, /google_calendar=error/);
  assert.equal(tokenCalls, 0);
});

test('Native Calendar returns are separate from Supabase auth and reject credentials', () => {
  assert.equal(
    parseGoogleCalendarNativeCallback('trackly://calendar/callback?status=connected'),
    'connected',
  );
  assert.equal(
    parseGoogleCalendarNativeCallback('trackly://calendar/callback?status=cancelled'),
    'cancelled',
  );
  assert.throws(() => parseGoogleCalendarNativeCallback('trackly://auth/app?code=supabase-code'));
  assert.throws(() =>
    parseGoogleCalendarNativeCallback(
      'trackly://calendar/callback?status=connected&access_token=secret',
    ),
  );
  assert.throws(() =>
    parseGoogleCalendarNativeCallback('trackly://calendar/callback?status=connected&status=error'),
  );
  assert.throws(() =>
    parseGoogleCalendarNativeCallback(
      'trackly://calendar/callback?status=connected&error=access_denied',
    ),
  );
  assert.throws(() =>
    parseGoogleCalendarNativeCallback(
      'trackly://calendar/callback?status=connected&id_token=secret',
    ),
  );
  assert.equal(readGoogleCalendarWebCallback('?google_calendar=cancelled'), 'cancelled');
  assert.equal(readGoogleCalendarWebCallback('?google_calendar=unknown'), null);
});

test('The dedicated migration has no client table policies or plaintext token column', () => {
  const migration = readFileSync(
    new URL('../supabase/migrations/20261228_google_calendar_secure_vault.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /google_calendar_connections/);
  assert.match(migration, /encrypted_tokens text not null/);
  assert.match(migration, /references auth\.users\(id\) on delete cascade/);
  assert.match(migration, /enable row level security/);
  assert.match(
    migration,
    /revoke all on table public\.google_calendar_connections from public, anon, authenticated, service_role/,
  );
  assert.match(
    migration,
    /revoke all on table public\.google_calendar_oauth_states from public, anon, authenticated, service_role/,
  );
  assert.match(
    migration,
    /revoke all on function public\.consume_google_calendar_oauth_state\(text\) from public, anon, authenticated, service_role/,
  );
  assert.match(
    migration,
    /grant select, insert, update, delete on table public\.google_calendar_connections to service_role/,
  );
  assert.doesNotMatch(migration, /create policy/i);
  assert.doesNotMatch(migration, /access_token text|refresh_token text/);
});

test('Calendar rejects broader granted scopes and keeps redirects on the OAuth origin', async () => {
  process.env.GOOGLE_CALENDAR_APP_URL = 'https://evil.example';
  const verifier = 'test-pkce-verifier-with-enough-entropy-123456';
  let savedConnection = false;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.includes('/rest/v1/rpc/consume_google_calendar_oauth_state')) {
      return json([
        {
          user_id: USER_ID,
          encrypted_verifier: encryptPayload(verifier, 'oauth-verifier'),
          return_to: 'web',
        },
      ]);
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      return json({
        access_token: 'google-access-token',
        refresh_token: 'google-refresh-token',
        expires_in: 3600,
        scope: `${CALENDAR_SCOPE} https://www.googleapis.com/auth/calendar`,
      });
    }
    if (url.includes('/rest/v1/google_calendar_connections') && !init.method) return json([]);
    if (url.includes('/rest/v1/google_calendar_connections') && init.method === 'POST') {
      savedConnection = true;
      return json([], 201);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const result = await calendarCallbackHandler(
    callbackEvent({ code: 'single-use-code', state: 'single-use-state-value' }),
  );
  assert.equal(result.statusCode, 302);
  const location = new URL(result.headers.Location);
  assert.equal(location.origin, 'https://example.netlify.app');
  assert.equal(location.searchParams.get('google_calendar'), 'error');
  assert.equal(savedConnection, false);
});

test('Calendar keeps the encrypted connection when Google revocation fails', async () => {
  const encryptedTokens = encryptPayload({
    access_token: 'google-access-token',
    refresh_token: 'google-refresh-token',
    expiry_date: Date.now() + 3_600_000,
    scope: CALENDAR_SCOPE,
  });
  let revokeFails = true;
  let deletes = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return authResponse();
    if (url.includes('/rest/v1/google_calendar_connections') && !init.method) {
      return json([{ encrypted_tokens: encryptedTokens, calendar_id: 'primary' }]);
    }
    if (url === 'https://oauth2.googleapis.com/revoke') {
      return revokeFails ? json({ error: 'unavailable' }, 503) : json({});
    }
    if (url.includes('/rest/v1/google_calendar_connections') && init.method === 'DELETE') {
      deletes += 1;
      return json(null, 204);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const failed = await calendarHandler(apiEvent({ action: 'disconnect' }));
  assert.equal(failed.statusCode, 502);
  assert.equal(deletes, 0);
  assert.doesNotMatch(failed.body, /google-refresh-token|google-access-token/);

  revokeFails = false;
  const disconnected = await calendarHandler(apiEvent({ action: 'disconnect' }));
  assert.equal(disconnected.statusCode, 200);
  assert.deepEqual(JSON.parse(disconnected.body), { disconnected: true, revoked: true });
  assert.equal(deletes, 1);
});

test('Calendar CORS allows exact configured origins and rejects lookalikes', async () => {
  const preflight = (origin) => calendarHandler({ httpMethod: 'OPTIONS', headers: { origin } });
  assert.equal(
    (await preflight('https://example.netlify.app')).headers['Access-Control-Allow-Origin'],
    'https://example.netlify.app',
  );
  assert.equal(
    (await preflight('https://localhost')).headers['Access-Control-Allow-Origin'],
    'https://localhost',
  );
  for (const origin of ['https://evil.example', 'https://example.netlify.app.evil.example']) {
    const response = await preflight(origin);
    assert.equal(response.statusCode, 204);
    assert.equal(response.headers['Access-Control-Allow-Origin'], undefined);
  }
});

test('Calendar callback rejects missing scopes and ambiguous or credential parameters', async () => {
  let saves = 0;
  let tokenCalls = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.includes('/rest/v1/rpc/consume_google_calendar_oauth_state')) {
      return json([
        {
          user_id: USER_ID,
          encrypted_verifier: encryptPayload(
            'test-pkce-verifier-with-enough-entropy-123456',
            'oauth-verifier',
          ),
          return_to: 'web',
        },
      ]);
    }
    if (url === 'https://oauth2.googleapis.com/token') {
      tokenCalls += 1;
      return json({ access_token: 'google-access-token', refresh_token: 'google-refresh-token' });
    }
    if (url.includes('/rest/v1/google_calendar_connections') && init.method === 'POST') saves += 1;
    throw new Error(`Unexpected URL: ${url}`);
  };
  const missingScope = await calendarCallbackHandler(
    callbackEvent({ code: 'code-without-scope', state: 'state-without-scope' }),
  );
  assert.equal(missingScope.statusCode, 302);
  assert.match(missingScope.headers.Location, /google_calendar=error/);
  assert.equal(tokenCalls, 1);
  assert.equal(saves, 0);

  const before = tokenCalls;
  for (const event of [
    {
      httpMethod: 'GET',
      rawUrl:
        'https://example.netlify.app/.netlify/functions/google-calendar-callback?code=one&code=two&state=state',
    },
    callbackEvent({ code: 'code', state: 'state', access_token: 'must-not-be-used' }),
  ]) {
    const result = await calendarCallbackHandler(event);
    assert.equal(result.statusCode, 302);
    assert.match(result.headers.Location, /google_calendar=error/);
  }
  assert.equal(tokenCalls, before);
  assert.equal(saves, 0);
});

test('Calendar return parsers reject extra parameters, duplicates, and fragments', () => {
  assert.throws(() =>
    parseGoogleCalendarNativeCallback('trackly://calendar/callback?status=connected&foo=bar'),
  );
  assert.throws(() =>
    parseGoogleCalendarNativeCallback(
      'trackly://calendar/callback?status=connected#access_token=secret',
    ),
  );
  assert.equal(
    readGoogleCalendarWebCallback('?google_calendar=connected&access_token=secret'),
    null,
  );
  assert.equal(
    readGoogleCalendarWebCallback('?google_calendar=connected&google_calendar=error'),
    null,
  );
});
