/**
 * Netlify classic function handler. Works with Groq and OpenAI-compatible chat APIs.
 * Enforces Supabase JWT verification, strict payload validation, token limits,
 * upstream timeouts, and the shared Supabase `check_ai_rate_limit` RPC.
 *
 * The RPC is the authoritative quota boundary. It must be deployed and working;
 * this function does not substitute a per-instance in-memory counter.
 */
const MAX_BODY_BYTES = 100 * 1024; // 100 KB
const MAX_MESSAGES = 30;
const MAX_MESSAGE_CHARS = 25_000;
const MAX_TOKENS = 1500;
const UPSTREAM_TIMEOUT_MS = 25_000;
const SUPABASE_TIMEOUT_MS = 10_000;

const ALLOWED_MODES = new Set(['general', 'workspace', 'timetable']);
const ALLOWED_ROLES = new Set(['user', 'assistant']);

async function fetchWithTimeout(url, options, timeoutMs = SUPABASE_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

// Capacitor's Android HTTPS local origin is the only cross-origin caller that
// needs CORS. Other web callers continue to use same-origin Netlify requests.
const NATIVE_CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://localhost',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
  Vary: 'Origin',
};

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...NATIVE_CORS_HEADERS,
  },
  body: JSON.stringify(body),
});

async function verifySupabaseToken(authHeader) {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { error: 'Authentication service is not configured.', status: 503 };
  }
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { error: 'Authentication required.', status: 401 };
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return { error: 'Authentication required.', status: 401 };
  }
  try {
    const res = await fetchWithTimeout(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
    });
    if (!res.ok) {
      return { error: 'Invalid or expired session token.', status: 401 };
    }
    const user = await res.json();
    if (!user?.id) {
      return { error: 'Invalid or expired session token.', status: 401 };
    }
    return { user };
  } catch {
    return { error: 'Unable to verify authentication token.', status: 502 };
  }
}

async function checkSharedRateLimit(token) {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { allowed: false, status: 503, error: 'Rate-limiting service is not configured.' };
  }
  try {
    const res = await fetchWithTimeout(
      `${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/check_ai_rate_limit`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: supabaseAnonKey,
          'Content-Type': 'application/json',
        },
        body: '{}',
      },
    );
    if (!res.ok) {
      return { allowed: false, status: 503, error: 'Rate-limiting service unavailable.' };
    }
    const allowed = await res.json();
    if (allowed !== true) {
      return {
        allowed: false,
        status: 429,
        error: 'Too many AI requests. Please wait a moment and try again.',
      };
    }
    return { allowed: true };
  } catch {
    return { allowed: false, status: 503, error: 'Rate-limiting service unavailable.' };
  }
}

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: NATIVE_CORS_HEADERS, body: '' };
  }
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed.' });

  const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
  const authResult = await verifySupabaseToken(authHeader);
  if (authResult.error) return json(authResult.status, { error: authResult.error });

  const token = authHeader.slice(7).trim();
  const rateResult = await checkSharedRateLimit(token);
  if (!rateResult.allowed) {
    return json(rateResult.status, { error: rateResult.error });
  }

  const rawBody = event.body || '';
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return json(413, { error: 'Request payload is too large.' });
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBody || '{}');
  } catch {
    return json(400, { error: 'Invalid JSON request body.' });
  }

  const { messages, context = {}, mode = 'general' } = parsed;
  if (!ALLOWED_MODES.has(mode)) {
    return json(400, { error: 'Unsupported assistant mode.' });
  }
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return json(400, { error: `Messages must be a non-empty array of at most ${MAX_MESSAGES}.` });
  }

  const sanitizedMessages = [];
  for (const msg of messages) {
    if (
      !msg ||
      typeof msg !== 'object' ||
      !ALLOWED_ROLES.has(msg.role) ||
      typeof msg.content !== 'string' ||
      !msg.content.trim() ||
      msg.content.length > MAX_MESSAGE_CHARS
    ) {
      return json(400, { error: 'Each message must have a valid role and non-empty content.' });
    }
    sanitizedMessages.push({ role: msg.role, content: msg.content });
  }

  const url = process.env.AI_API_URL?.trim();
  const key = process.env.AI_API_KEY?.trim();
  const model = process.env.AI_MODEL?.trim() || 'llama-3.3-70b-versatile';
  if (!url || !key) {
    return json(503, {
      error:
        'AI is not configured. Add AI_API_URL, AI_API_KEY, and AI_MODEL in Netlify environment variables, then redeploy.',
    });
  }

  const instruction =
    mode === 'workspace'
      ? 'Reply ONLY with JSON: {"message":string,"changes":[{"type":"complete_task"|"toggle_habit"|"add_schedule","id":string,"title":string,"day":0-6,"start":"HH:MM","end":"HH:MM"}]}. Only propose changes supported by supplied ids. Never apply anything yourself.'
      : mode === 'timetable'
        ? 'Reply ONLY with valid JSON in this exact format: {"message":"short explanation","changes":[{"title":"string","day":0,"start":"HH:MM","end":"HH:MM","kind":"study","color":"#54a580"}]}. day is 0 Sunday through 6 Saturday. Include only new sessions to add; never invent fixed classes.'
        : 'Reply in concise, plain text.';

  const system = {
    role: 'system',
    content: `You are Trackly’s calm academic planning assistant. Help students plan realistically, break down work, and protect rest. ${instruction} Current workspace context: ${JSON.stringify(context)}. Do not claim to have performed actions outside this conversation.`,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [system, ...sanitizedMessages],
        temperature: 0.5,
        max_tokens: MAX_TOKENS,
      }),
      signal: controller.signal,
    });
    const raw = await upstream.text();
    let result = {};
    try {
      result = raw ? JSON.parse(raw) : {};
    } catch {
      console.error('AI provider returned non-JSON:', upstream.status);
      return json(502, {
        error: `AI provider returned an invalid response (${upstream.status}).`,
      });
    }
    if (!upstream.ok) {
      console.error('AI provider error status:', upstream.status);
      return json(502, {
        error: `AI provider request failed (${upstream.status}).`,
      });
    }
    const message = result?.choices?.[0]?.message?.content;
    if (!message) {
      return json(502, { error: 'The AI provider returned no message.' });
    }
    return json(200, { message });
  } catch (error) {
    if (error?.name === 'AbortError') {
      return json(504, { error: 'AI request timed out. Please try again.' });
    }
    console.error('Trackly assistant function error:', error?.name || 'Error');
    return json(500, { error: 'Unexpected AI function error.' });
  } finally {
    clearTimeout(timeoutId);
  }
};
