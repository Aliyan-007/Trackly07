/**
 * Optional Resend welcome email endpoint.
 *
 * JWT callers must present a Supabase access token. The recipient and display
 * name are resolved from the verified Auth user and the persistent outbox;
 * request-body email/name fields are never used for delivery.
 *
 * Webhook sending is deliberately disabled. Standard Webhooks signatures are
 * checked when webhook headers are present, but even a valid signed webhook is
 * rejected until a trusted event-to-user mapping and persistent webhook claim
 * are implemented. No module-local cooldown is used for delivery idempotency.
 *
 * The outbox RPCs require the server-only SUPABASE_SERVICE_ROLE_KEY. Resend
 * idempotency keys make retries safe for 24 hours when the key and payload are
 * identical; this is not an exactly-once delivery guarantee.
 */
import crypto from 'node:crypto';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 20 * 1024;
const MAX_NAME_CHARS = 80;
const WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;
const REQUEST_TIMEOUT_MS = 10_000;
const RESEND_TIMEOUT_MS = 10_000;
const SKIP_REASONS = new Set([
  'already_sent',
  'in_progress',
  'retry_later',
  'failed',
  'retry_exhausted',
  'unsupported_status',
]);
const NATIVE_CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://localhost',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
  Vary: 'Origin',
};

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...NATIVE_CORS_HEADERS,
    },
  });
}

function errorResponse(error) {
  if (error instanceof HttpError) {
    return json(error.status, {
      error: error.message,
      ...(error.code ? { code: error.code } : {}),
    });
  }
  console.error('Welcome function error:', error?.name || 'Error');
  return json(500, { error: 'Unexpected welcome email error.' });
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getHeader(req, name) {
  if (req.headers?.get) return req.headers.get(name);
  if (!req.headers) return null;
  const key = Object.keys(req.headers).find((key) => key.toLowerCase() === name.toLowerCase());
  return key ? req.headers[key] : null;
}

async function fetchWithTimeout(url, options, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!url || !anonKey) {
    throw new HttpError(503, 'Authentication service is not configured.', 'AUTH_NOT_CONFIGURED');
  }
  return { url: url.replace(/\/$/, ''), anonKey };
}

async function verifyJwt(req) {
  const authHeader = getHeader(req, 'authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new HttpError(401, 'Authentication required.', 'AUTH_REQUIRED');
  }
  const token = authHeader.slice(7).trim();
  if (!token) throw new HttpError(401, 'Authentication required.', 'AUTH_REQUIRED');

  const { url, anonKey } = supabaseConfig();
  let response;
  try {
    response = await fetchWithTimeout(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
    });
  } catch {
    throw new HttpError(502, 'Unable to verify authentication token.', 'AUTH_UNAVAILABLE');
  }
  if (!response.ok) {
    throw new HttpError(401, 'Invalid or expired session token.', 'INVALID_TOKEN');
  }

  let user;
  try {
    user = await response.json();
  } catch {
    throw new HttpError(502, 'Unable to verify authentication token.', 'AUTH_UNAVAILABLE');
  }
  if (!user?.id || !UUID_RE.test(user.id) || typeof user.email !== 'string') {
    throw new HttpError(401, 'Invalid or expired session token.', 'INVALID_TOKEN');
  }
  const email = user.email.trim();
  if (!EMAIL_RE.test(email)) {
    throw new HttpError(400, 'Authenticated account has no valid email.', 'INVALID_RECIPIENT');
  }
  return { id: user.id.toLowerCase(), email };
}

function decodeWebhookSecret(value) {
  const encoded = value
    .trim()
    .replace(/^v1,whsec_/, '')
    .replace(/^whsec_/, '');
  const key = Buffer.from(encoded, 'base64');
  return key.length > 0 ? key : null;
}

/** Verify Standard Webhooks HMAC-SHA256 signatures over the raw request body. */
function verifyStandardWebhook(rawBody, req) {
  const secret = process.env.WELCOME_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return {
      status: 403,
      body: { error: 'Webhook email delivery is disabled.', code: 'WEBHOOK_DISABLED' },
    };
  }

  const id = getHeader(req, 'webhook-id')?.trim();
  const timestamp = getHeader(req, 'webhook-timestamp')?.trim();
  const signatureHeader = getHeader(req, 'webhook-signature')?.trim();
  if (!id || !timestamp || !signatureHeader || !/^\d+$/.test(timestamp)) {
    return {
      status: 401,
      body: { error: 'Invalid webhook authentication.', code: 'INVALID_WEBHOOK_SIGNATURE' },
    };
  }
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > WEBHOOK_TIMESTAMP_TOLERANCE_SECONDS) {
    return {
      status: 401,
      body: { error: 'Invalid webhook authentication.', code: 'INVALID_WEBHOOK_SIGNATURE' },
    };
  }

  const signatures = signatureHeader.split(/\s+/).filter(Boolean);
  for (const candidate of secret.split('|')) {
    const key = decodeWebhookSecret(candidate);
    if (!key) continue;
    const expected = crypto
      .createHmac('sha256', key)
      .update(`${id}.${timestamp}.${rawBody}`)
      .digest();
    for (const signature of signatures) {
      const match = /^v1,(.+)$/.exec(signature);
      if (!match) continue;
      const provided = Buffer.from(match[1], 'base64');
      if (provided.length === expected.length && crypto.timingSafeEqual(provided, expected)) {
        return { valid: true };
      }
    }
  }
  return {
    status: 401,
    body: { error: 'Invalid webhook authentication.', code: 'INVALID_WEBHOOK_SIGNATURE' },
  };
}

async function callRpc(functionName, args) {
  const { url } = supabaseConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    throw new HttpError(503, 'Welcome delivery is not configured.', 'DELIVERY_NOT_CONFIGURED');
  }

  let response;
  try {
    response = await fetchWithTimeout(`${url}/rest/v1/rpc/${functionName}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
  } catch {
    throw new HttpError(503, 'Welcome delivery database unavailable.', 'DELIVERY_DB_UNAVAILABLE');
  }

  let raw;
  try {
    raw = await response.text();
  } catch {
    throw new HttpError(503, 'Welcome delivery database unavailable.', 'DELIVERY_DB_UNAVAILABLE');
  }
  if (!response.ok) {
    throw new HttpError(503, 'Welcome delivery database unavailable.', 'DELIVERY_DB_UNAVAILABLE');
  }
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed[0] : parsed;
  } catch {
    throw new HttpError(503, 'Welcome delivery database unavailable.', 'DELIVERY_DB_UNAVAILABLE');
  }
}

function validateDelivery(delivery, user, eventKey, claimed = false) {
  const expectedKey = `welcome:${eventKey}`;
  if (
    !delivery ||
    typeof delivery !== 'object' ||
    typeof delivery.id !== 'string' ||
    !UUID_RE.test(delivery.id) ||
    typeof delivery.user_id !== 'string' ||
    delivery.user_id.toLowerCase() !== user.id ||
    delivery.event_key !== eventKey ||
    typeof delivery.recipient !== 'string' ||
    !EMAIL_RE.test(delivery.recipient) ||
    delivery.recipient.toLowerCase() !== user.email.toLowerCase() ||
    delivery.idempotency_key !== expectedKey ||
    typeof delivery.sender !== 'string' ||
    !delivery.sender.trim()
  ) {
    throw new HttpError(503, 'Welcome delivery data is inconsistent.', 'DELIVERY_DATA_INVALID');
  }
  if (
    claimed &&
    (delivery.status !== 'sending' ||
      typeof delivery.claim_token !== 'string' ||
      !UUID_RE.test(delivery.claim_token))
  ) {
    throw new HttpError(503, 'Welcome delivery claim is invalid.', 'DELIVERY_CLAIM_INVALID');
  }
  return delivery;
}

function parseIgnoredBody(rawBody) {
  if (!rawBody.trim()) return;
  try {
    const body = JSON.parse(rawBody);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid body');
  } catch {
    throw new HttpError(400, 'Invalid JSON request body.', 'INVALID_JSON');
  }
  // Deliberately do not use body.email, body.name, body.user_id, or body.event_id.
}

function providerErrorCode(raw) {
  try {
    const body = raw ? JSON.parse(raw) : {};
    return String(body?.name || body?.code || body?.error?.name || body?.error?.code || '');
  } catch {
    return '';
  }
}

function isRetryableProviderResponse(status, code) {
  if (status === 409) return code === 'concurrent_idempotent_requests';
  return status === 408 || status === 429 || status >= 500;
}

async function recordFailure(delivery, message, retryable) {
  try {
    await callRpc('fail_welcome_email_delivery', {
      p_delivery_id: delivery.id,
      p_claim_token: delivery.claim_token,
      p_error: message,
      p_retryable: retryable,
    });
  } catch {
    return json(503, {
      error: 'Welcome delivery status could not be updated. Retry later.',
      code: 'DELIVERY_DB_UNAVAILABLE',
    });
  }
  return json(retryable ? 503 : 502, {
    error: retryable
      ? 'Welcome email could not be sent; retry later.'
      : 'Welcome email could not be sent.',
    retryable,
  });
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: NATIVE_CORS_HEADERS });
  }
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed.' });

  let rawBody;
  try {
    rawBody = await req.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request payload is too large.', 'PAYLOAD_TOO_LARGE');
    }
  } catch (error) {
    return errorResponse(error);
  }

  const hasStandardWebhookHeaders =
    getHeader(req, 'webhook-id') ||
    getHeader(req, 'webhook-timestamp') ||
    getHeader(req, 'webhook-signature');
  const hasLegacyWebhookHeader = getHeader(req, 'x-welcome-webhook-secret');
  if (hasStandardWebhookHeaders || hasLegacyWebhookHeader) {
    if (hasLegacyWebhookHeader && !hasStandardWebhookHeaders) {
      return json(403, { error: 'Webhook email delivery is disabled.', code: 'WEBHOOK_DISABLED' });
    }
    const verification = verifyStandardWebhook(rawBody, req);
    if (!verification.valid) return json(verification.status, verification.body);
    return json(403, { error: 'Webhook email delivery is disabled.', code: 'WEBHOOK_DISABLED' });
  }

  let user;
  try {
    user = await verifyJwt(req);
    parseIgnoredBody(rawBody);
  } catch (error) {
    return errorResponse(error);
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM?.trim();
  if (!resendKey || !from) return json(200, { skipped: true, reason: 'email_not_configured' });

  // JWT retries use a stable per-account event, not a random request ID.
  const eventKey = `jwt:${user.id}`;
  let enrolled;
  try {
    enrolled = await callRpc('enqueue_welcome_email_delivery', {
      p_event_key: eventKey,
      p_user_id: user.id,
      p_sender: from,
    });
    validateDelivery(enrolled, user, eventKey);
  } catch (error) {
    return errorResponse(error);
  }

  let claim;
  try {
    claim = await callRpc('claim_welcome_email_delivery', { p_delivery_id: enrolled.id });
  } catch (error) {
    return errorResponse(error);
  }
  if (claim?.action === 'skip') {
    if (!SKIP_REASONS.has(claim.reason)) {
      return json(503, { error: 'Welcome delivery claim failed.', code: 'DELIVERY_CLAIM_INVALID' });
    }
    return json(200, { skipped: true, reason: claim.reason });
  }
  if (claim?.action !== 'send') {
    return json(503, { error: 'Welcome delivery claim failed.', code: 'DELIVERY_CLAIM_INVALID' });
  }

  let delivery;
  try {
    delivery = validateDelivery(claim.delivery, user, eventKey, true);
  } catch (error) {
    return errorResponse(error);
  }

  const safeName = escapeHtml(String(delivery.display_name || 'there').slice(0, MAX_NAME_CHARS));
  let response;
  let raw;
  try {
    response = await fetchWithTimeout(
      'https://api.resend.com/emails',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': delivery.idempotency_key,
        },
        body: JSON.stringify({
          from: delivery.sender,
          to: [delivery.recipient],
          subject: 'Welcome to Trackly',
          html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto"><h1>Welcome to Trackly, ${safeName}.</h1><p>Your calmer academic workspace is ready. Plan one small thing, then begin.</p></div>`,
        }),
      },
      RESEND_TIMEOUT_MS,
    );
    raw = await response.text();
  } catch {
    return recordFailure(delivery, 'Resend request failed or timed out', true);
  }

  let providerBody;
  try {
    providerBody = raw ? JSON.parse(raw) : null;
  } catch {
    providerBody = null;
  }

  if (!response.ok) {
    const code = providerErrorCode(raw);
    return recordFailure(
      delivery,
      `Resend HTTP ${response.status}`,
      isRetryableProviderResponse(response.status, code),
    );
  }
  if (!providerBody || typeof providerBody.id !== 'string' || !providerBody.id) {
    return recordFailure(delivery, 'Resend returned an unrecognized response', true);
  }

  try {
    const completed = await callRpc('complete_welcome_email_delivery', {
      p_delivery_id: delivery.id,
      p_claim_token: delivery.claim_token,
      p_provider_id: providerBody.id,
    });
    if (completed?.status !== 'sent') throw new Error('Delivery was not marked sent');
  } catch {
    return json(503, {
      error:
        'Welcome email was accepted, but its status could not be confirmed. Retry will reuse the same idempotency key.',
      code: 'DELIVERY_STATUS_UNCONFIRMED',
    });
  }
  return json(200, { sent: true });
};
