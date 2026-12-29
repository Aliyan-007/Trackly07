import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import welcome from '../netlify/functions/welcome.mjs';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const SUPABASE_URL = 'https://supabase.test';
const ANON_KEY = 'anon-test';
const SERVICE_ROLE_KEY = 'service-role-test';
const JWT = 'valid-user-jwt';
const RESEND_FROM = 'Trackly <hello@example.com>';
const WEBHOOK_KEY = Buffer.from('test-webhook-signing-key-with-entropy');
const WEBHOOK_SECRET = `v1,whsec_${WEBHOOK_KEY.toString('base64')}`;
const ENDPOINT = 'https://trackly.test/.netlify/functions/welcome';

function response(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function header(headers, name) {
  const key = Object.keys(headers || {}).find((key) => key.toLowerCase() === name.toLowerCase());
  return key ? headers[key] : undefined;
}

function request(body = {}, headers = {}) {
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function jwtRequest(body = {}, token = JWT) {
  return request(body, { Authorization: `Bearer ${token}` });
}

function webhookRequest(payload, { valid = true } = {}) {
  const rawBody = JSON.stringify(payload);
  const id = 'webhook-event-00000000-0000-4000-8000-000000000001';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = valid
    ? crypto
        .createHmac('sha256', WEBHOOK_KEY)
        .update(`${id}.${timestamp}.${rawBody}`)
        .digest('base64')
    : Buffer.alloc(32, 1).toString('base64');
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': timestamp,
      'webhook-signature': `v1,${signature}`,
    },
    body: rawBody,
  });
}

function createHarness(options = {}) {
  const state = {
    now: Date.now(),
    deliveries: new Map(),
    byEvent: new Map(),
    byUser: new Map(),
    rpcCalls: [],
    resendCalls: [],
    resendByKey: new Map(),
    actualSends: 0,
    idCounter: 0,
    claimCounter: 0,
    failRpc: options.failRpc || null,
    failCompleteOnce: Boolean(options.failCompleteOnce),
    resendResults: [...(options.resendResults || [])],
    resendDelay: options.resendDelay || 0,
    userName: options.userName || 'Owner',
  };

  const id = () => `00000000-0000-4000-8000-${String(++state.idCounter).padStart(12, '0')}`;
  const claimId = () => `10000000-0000-4000-8000-${String(++state.claimCounter).padStart(12, '0')}`;
  const user = {
    id: USER_ID,
    email: 'owner@example.com',
    user_metadata: { full_name: state.userName },
  };

  async function rpc(name, args, headers) {
    state.rpcCalls.push({ name, args });
    if (
      header(headers, 'authorization') !== `Bearer ${SERVICE_ROLE_KEY}` ||
      header(headers, 'apikey') !== SERVICE_ROLE_KEY
    ) {
      return response(401, { message: 'mock service-role check failed' });
    }
    if (state.failRpc === name) return response(500, { message: 'mock database failure' });

    if (name === 'enqueue_welcome_email_delivery') {
      const eventKey = args.p_event_key;
      const userId = args.p_user_id;
      if (userId !== USER_ID) return response(404, { message: 'unknown user' });
      const existing = state.byEvent.get(eventKey) || state.byUser.get(userId);
      if (existing) {
        if (existing.event_key !== eventKey || existing.user_id !== userId) {
          return response(409, { message: 'conflicting event' });
        }
        if (existing.recipient.toLowerCase() !== user.email.toLowerCase()) {
          return response(409, { message: 'recipient changed' });
        }
        return response(200, existing);
      }
      const row = {
        id: id(),
        user_id: userId,
        event_key: eventKey,
        idempotency_key: `welcome:${eventKey}`,
        recipient: user.email,
        display_name: state.userName,
        sender: args.p_sender,
        status: 'pending',
        attempt_count: 0,
        max_attempts: 5,
        next_attempt_at: new Date(0).toISOString(),
        lease_expires_at: null,
        claim_token: null,
        provider_id: null,
        last_error: null,
        created_at: new Date(state.now).toISOString(),
        updated_at: new Date(state.now).toISOString(),
        sent_at: null,
      };
      state.deliveries.set(row.id, row);
      state.byEvent.set(row.event_key, row);
      state.byUser.set(row.user_id, row);
      return response(200, row);
    }

    if (name === 'claim_welcome_email_delivery') {
      const row = state.deliveries.get(args.p_delivery_id);
      if (!row) return response(404, { message: 'unknown delivery' });
      if (row.status === 'sent') return response(200, { action: 'skip', reason: 'already_sent' });
      if (row.status === 'failed') return response(200, { action: 'skip', reason: 'failed' });
      if (
        row.status === 'sending' &&
        row.lease_expires_at &&
        new Date(row.lease_expires_at).getTime() > state.now
      ) {
        return response(200, { action: 'skip', reason: 'in_progress' });
      }
      if (new Date(row.next_attempt_at).getTime() > state.now) {
        return response(200, { action: 'skip', reason: 'retry_later' });
      }
      if (row.attempt_count >= row.max_attempts) {
        row.status = 'failed';
        row.claim_token = null;
        row.lease_expires_at = null;
        return response(200, { action: 'skip', reason: 'retry_exhausted' });
      }
      row.status = 'sending';
      row.attempt_count += 1;
      row.claim_token = claimId();
      row.lease_expires_at = new Date(state.now + 5 * 60 * 1000).toISOString();
      row.next_attempt_at = new Date(state.now).toISOString();
      row.last_error = null;
      return response(200, { action: 'send', delivery: { ...row } });
    }

    if (name === 'complete_welcome_email_delivery') {
      if (state.failCompleteOnce) {
        state.failCompleteOnce = false;
        return response(500, { message: 'mock completion failure' });
      }
      const row = state.deliveries.get(args.p_delivery_id);
      if (!row) return response(404, { message: 'unknown delivery' });
      if (row.status === 'sent') return response(200, row);
      if (row.status !== 'sending' || row.claim_token !== args.p_claim_token) {
        return response(409, { message: 'stale claim' });
      }
      row.status = 'sent';
      row.provider_id = args.p_provider_id;
      row.claim_token = null;
      row.lease_expires_at = null;
      row.sent_at = new Date(state.now).toISOString();
      return response(200, row);
    }

    if (name === 'fail_welcome_email_delivery') {
      const row = state.deliveries.get(args.p_delivery_id);
      if (!row) return response(404, { message: 'unknown delivery' });
      if (row.status === 'sent') return response(200, row);
      if (row.status !== 'sending' || row.claim_token !== args.p_claim_token) {
        return response(409, { message: 'stale claim' });
      }
      row.status = args.p_retryable && row.attempt_count < row.max_attempts ? 'pending' : 'failed';
      row.next_attempt_at = new Date(
        state.now + (row.status === 'pending' ? row.attempt_count * 1000 : 0),
      ).toISOString();
      row.claim_token = null;
      row.lease_expires_at = null;
      row.last_error = args.p_error;
      return response(200, row);
    }

    return response(404, { message: 'unknown RPC' });
  }

  async function resend(headers, body) {
    const parsedBody = JSON.parse(body);
    const idempotencyKey = header(headers, 'idempotency-key');
    state.resendCalls.push({ headers, body: parsedBody, idempotencyKey });
    const previous = state.resendByKey.get(idempotencyKey);
    if (previous) {
      if (previous.body !== body) return response(409, { name: 'invalid_idempotent_request' });
      return response(200, previous.responseBody);
    }
    if (state.resendDelay) {
      await new Promise((resolve) => setTimeout(resolve, state.resendDelay));
    }
    const result = state.resendResults.shift() || {
      status: 200,
      body: { id: `email-${state.actualSends + 1}` },
    };
    if (result.status >= 200 && result.status < 300) {
      state.actualSends += 1;
      state.resendByKey.set(idempotencyKey, { body, responseBody: result.body });
    }
    return response(result.status, result.body);
  }

  const fetchMock = async (url, options = {}) => {
    const value = String(url);
    if (value === `${SUPABASE_URL}/auth/v1/user`) {
      if (header(options.headers, 'authorization') === `Bearer ${JWT}`) {
        return response(200, user);
      }
      return response(401, { message: 'invalid token' });
    }
    if (value.includes('/rest/v1/rpc/')) {
      const name = value.split('/rest/v1/rpc/')[1];
      return rpc(name, JSON.parse(options.body || '{}'), options.headers);
    }
    if (value === 'https://api.resend.com/emails') {
      return resend(options.headers, options.body);
    }
    throw new Error(`Unexpected mocked fetch: ${value}`);
  };

  return { state, fetchMock };
}

function setup(options = {}) {
  const harness = createHarness(options);
  process.env.SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_ANON_KEY = ANON_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = SERVICE_ROLE_KEY;
  process.env.RESEND_API_KEY = 'resend-test';
  process.env.RESEND_FROM = RESEND_FROM;
  process.env.WELCOME_WEBHOOK_SECRET = WEBHOOK_SECRET;
  globalThis.fetch = harness.fetchMock;
  return harness;
}

async function body(response) {
  return response.json();
}

test('welcome email security and reliability', async (t) => {
  await t.test('rejects missing and invalid JWTs without database or email calls', async () => {
    const harness = setup();
    let result = await welcome(request());
    assert.equal(result.status, 401);
    result = await welcome(jwtRequest({}, 'invalid-jwt'));
    assert.equal(result.status, 401);
    assert.equal(harness.state.rpcCalls.length, 0);
    assert.equal(harness.state.resendCalls.length, 0);
  });

  await t.test('rejects invalid webhook signatures and disables valid webhooks', async () => {
    const harness = setup();
    const payload = {
      user: { id: USER_ID, email: 'attacker@example.com' },
      email_data: { email_action_type: 'signup' },
    };
    let result = await welcome(webhookRequest(payload, { valid: false }));
    assert.equal(result.status, 401);
    assert.equal((await body(result)).code, 'INVALID_WEBHOOK_SIGNATURE');
    result = await welcome(webhookRequest(payload));
    assert.equal(result.status, 403);
    assert.equal((await body(result)).code, 'WEBHOOK_DISABLED');
    result = await welcome(request(payload, { 'x-welcome-webhook-secret': 'invalid' }));
    assert.equal(result.status, 403);
    assert.equal((await body(result)).code, 'WEBHOOK_DISABLED');
    assert.equal(harness.state.rpcCalls.length, 0);
    assert.equal(harness.state.resendCalls.length, 0);
  });

  await t.test('duplicate webhook events cannot send email while disabled', async () => {
    const harness = setup();
    const payload = { user: { id: USER_ID, email: 'owner@example.com' } };
    const first = await welcome(webhookRequest(payload));
    const second = await welcome(webhookRequest(payload));
    assert.equal(first.status, 403);
    assert.equal(second.status, 403);
    assert.equal(harness.state.resendCalls.length, 0);
    assert.equal(harness.state.rpcCalls.length, 0);
  });

  await t.test(
    'uses the verified recipient, ignores body recipients, and escapes HTML',
    async () => {
      const harness = setup({ userName: '<img src=x onerror="x"> & \'quoted\'' });
      const result = await welcome(
        jwtRequest({ email: 'attacker@example.com', name: '<script>alert(1)</script>' }),
      );
      assert.equal(result.status, 200);
      assert.deepEqual(await body(result), { sent: true });
      assert.equal(harness.state.resendCalls.length, 1);
      const sent = harness.state.resendCalls[0];
      assert.deepEqual(sent.body.to, ['owner@example.com']);
      assert.equal(sent.idempotencyKey, `welcome:jwt:${USER_ID}`);
      assert.match(sent.body.html, /&lt;img src=x onerror=&quot;x&quot;&gt;/);
      assert.doesNotMatch(sent.body.html, /<script>/);
    },
  );

  await t.test('prevents duplicate JWT delivery', async () => {
    const harness = setup();
    const first = await welcome(jwtRequest());
    const second = await welcome(jwtRequest());
    assert.equal(first.status, 200);
    assert.deepEqual(await body(second), { skipped: true, reason: 'already_sent' });
    assert.equal(harness.state.resendCalls.length, 1);
    assert.equal(harness.state.actualSends, 1);
  });

  await t.test('allows only one concurrent duplicate claim', async () => {
    const harness = setup({ resendDelay: 25 });
    const results = await Promise.all([welcome(jwtRequest()), welcome(jwtRequest())]);
    assert.equal(harness.state.resendCalls.length, 1);
    assert.equal(harness.state.actualSends, 1);
    assert.equal(results.filter((result) => result.status === 200).length, 2);
    assert.ok(
      results.some(async () => true) &&
        (await Promise.all(results.map(async (result) => body(result)))).some(
          (value) => value.skipped === true,
        ),
    );
  });

  await t.test('retries a Resend failure without consuming the claim permanently', async () => {
    const harness = setup({
      resendResults: [
        { status: 500, body: { name: 'server_error' } },
        { status: 200, body: { id: 'email-retry' } },
      ],
    });
    const first = await welcome(jwtRequest());
    assert.equal(first.status, 503);
    assert.equal(harness.state.resendCalls.length, 1);
    harness.state.now += 2000;
    const second = await welcome(jwtRequest());
    assert.equal(second.status, 200);
    assert.deepEqual(await body(second), { sent: true });
    assert.equal(harness.state.resendCalls.length, 2);
    assert.equal(harness.state.actualSends, 1);
    assert.equal(
      harness.state.resendCalls[0].idempotencyKey,
      harness.state.resendCalls[1].idempotencyKey,
    );
  });

  await t.test(
    'survives a restart and uncertain completion with the same idempotency key',
    async () => {
      const harness = setup({ failCompleteOnce: true });
      const first = await welcome(jwtRequest());
      assert.equal(first.status, 503);
      assert.equal((await body(first)).code, 'DELIVERY_STATUS_UNCONFIRMED');
      assert.equal(harness.state.actualSends, 1);
      harness.state.now += 6 * 60 * 1000;

      const freshModule = await import(`../netlify/functions/welcome.mjs?restart=${Date.now()}`);
      const second = await freshModule.default(jwtRequest());
      assert.equal(second.status, 200);
      assert.equal(harness.state.resendCalls.length, 2);
      assert.equal(harness.state.actualSends, 1);
      assert.equal(
        harness.state.resendCalls[0].idempotencyKey,
        harness.state.resendCalls[1].idempotencyKey,
      );
    },
  );

  await t.test('does not send email when enqueue or claim database operations fail', async () => {
    let harness = setup({ failRpc: 'enqueue_welcome_email_delivery' });
    let result = await welcome(jwtRequest());
    assert.equal(result.status, 503);
    assert.equal(harness.state.resendCalls.length, 0);

    harness = setup({ failRpc: 'claim_welcome_email_delivery' });
    result = await welcome(jwtRequest());
    assert.equal(result.status, 503);
    assert.equal(harness.state.resendCalls.length, 0);
  });
});
