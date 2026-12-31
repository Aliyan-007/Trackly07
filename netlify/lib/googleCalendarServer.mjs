import crypto from 'node:crypto';

export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_CALENDAR_URL = 'https://www.googleapis.com/calendar/v3';
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 16 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NATIVE_CORS_ORIGINS = new Set(['https://localhost', 'capacitor://localhost']);

function corsHeaders(event) {
  const requestOrigin = event?.headers?.origin || event?.headers?.Origin;
  const allowed = new Set(NATIVE_CORS_ORIGINS);
  for (const name of [
    'GOOGLE_CALENDAR_APP_URL',
    'VITE_NETLIFY_SITE_URL',
    'GOOGLE_CALENDAR_REDIRECT_URI',
  ]) {
    try {
      const url = new URL(env(name));
      if (url.protocol === 'https:' && !url.username && !url.password) allowed.add(url.origin);
    } catch {
      // Invalid optional configuration must not become a CORS allowlist entry.
    }
  }
  // Direct function invocations without an Origin retain the native default.
  // A real request with an unlisted origin gets no allow-origin header.
  const origin = requestOrigin === undefined ? 'https://localhost' : requestOrigin;
  return {
    ...(allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    Vary: 'Origin',
  };
}

export class CalendarHttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const json = (statusCode, body, event) => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...corsHeaders(event),
  },
  body: JSON.stringify(body),
});

const redirect = (location) => ({
  statusCode: 302,
  headers: {
    Location: location,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  },
  body: '',
});

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function env(name) {
  return process.env[name]?.trim() || '';
}

function supabaseConfig() {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL');
  const anonKey = env('SUPABASE_ANON_KEY') || env('VITE_SUPABASE_ANON_KEY');
  const serviceRoleKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceRoleKey) {
    throw new CalendarHttpError(
      503,
      'CALENDAR_NOT_CONFIGURED',
      'Google Calendar is not configured on the server. Add the required Supabase and Google settings.',
    );
  }
  return { url: url.replace(/\/$/, ''), anonKey, serviceRoleKey };
}

function googleConfig() {
  const clientId = env('GOOGLE_CALENDAR_CLIENT_ID');
  const clientSecret = env('GOOGLE_CALENDAR_CLIENT_SECRET');
  const redirectUri = env('GOOGLE_CALENDAR_REDIRECT_URI');
  const encryptionKey = env('GOOGLE_CALENDAR_ENCRYPTION_KEY');
  if (!clientId || !clientSecret || !redirectUri || !encryptionKey) {
    throw new CalendarHttpError(
      503,
      'CALENDAR_NOT_CONFIGURED',
      'Google Calendar is not configured on the server. Add the Google OAuth client, redirect URI, and encryption key.',
    );
  }
  let redirect;
  try {
    redirect = new URL(redirectUri);
  } catch {
    throw new CalendarHttpError(
      503,
      'CALENDAR_NOT_CONFIGURED',
      'The Google Calendar redirect URI is invalid.',
    );
  }
  if (redirect.protocol !== 'https:' || redirect.username || redirect.password) {
    throw new CalendarHttpError(
      503,
      'CALENDAR_NOT_CONFIGURED',
      'The Google Calendar redirect URI must use HTTPS without embedded credentials.',
    );
  }
  return { clientId, clientSecret, redirectUri, encryptionKey };
}

function isConfigured() {
  try {
    supabaseConfig();
    googleConfig();
    return true;
  } catch {
    return false;
  }
}

async function verifySupabaseToken(authHeader) {
  const { url, anonKey } = supabaseConfig();
  if (!authHeader?.startsWith('Bearer ')) {
    throw new CalendarHttpError(401, 'AUTH_REQUIRED', 'Sign in to use Google Calendar.');
  }
  const token = authHeader.slice(7).trim();
  if (!token) throw new CalendarHttpError(401, 'AUTH_REQUIRED', 'Sign in to use Google Calendar.');
  let response;
  try {
    response = await fetchWithTimeout(`${url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
    });
  } catch {
    throw new CalendarHttpError(
      502,
      'AUTH_UNAVAILABLE',
      'Authentication is temporarily unavailable. Please try again.',
    );
  }
  if (!response.ok) {
    throw new CalendarHttpError(
      401,
      'INVALID_TOKEN',
      'Your session has expired. Please sign in again.',
    );
  }
  let user;
  try {
    user = await response.json();
  } catch {
    throw new CalendarHttpError(
      502,
      'AUTH_UNAVAILABLE',
      'Authentication returned an unreadable response.',
    );
  }
  if (!user?.id || !UUID_RE.test(user.id)) {
    throw new CalendarHttpError(
      401,
      'INVALID_TOKEN',
      'Your session is invalid. Please sign in again.',
    );
  }
  return user.id.toLowerCase();
}

async function supabaseRequest(path, options = {}) {
  const { url, serviceRoleKey } = supabaseConfig();
  let response;
  try {
    response = await fetchWithTimeout(`${url}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new CalendarHttpError(
      503,
      'CALENDAR_STORAGE_UNAVAILABLE',
      'Secure Calendar storage is temporarily unavailable.',
    );
  }
  if (!response.ok) {
    throw new CalendarHttpError(
      503,
      'CALENDAR_STORAGE_UNAVAILABLE',
      'Secure Calendar storage could not complete the request. Apply the Calendar migration and try again.',
    );
  }
  if (response.status === 204) return null;
  try {
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  } catch {
    throw new CalendarHttpError(
      502,
      'CALENDAR_STORAGE_UNAVAILABLE',
      'Secure Calendar storage returned an unreadable response.',
    );
  }
}

function encryptionKey(purpose) {
  const { encryptionKey: secret } = googleConfig();
  return crypto.createHash('sha256').update(`trackly-calendar:${purpose}:${secret}`).digest();
}

/** AES-256-GCM keeps both OAuth verifiers and tokens encrypted before database storage. */
export function encryptPayload(value, purpose = 'calendar-tokens') {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(purpose), iv);
  cipher.setAAD(Buffer.from(purpose));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((part) => part.toString('base64url')).join('.');
}

export function decryptPayload(payload, purpose = 'calendar-tokens') {
  try {
    const [iv, tag, encrypted, extra] = String(payload || '').split('.');
    if (!iv || !tag || !encrypted || extra) throw new Error('Invalid payload');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      encryptionKey(purpose),
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAAD(Buffer.from(purpose));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64url')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8'));
  } catch {
    throw new CalendarHttpError(
      401,
      'REAUTH_REQUIRED',
      'Google Calendar authorization is invalid. Please connect again.',
    );
  }
}

function randomState() {
  return crypto.randomBytes(32).toString('base64url');
}

function stateHash(state) {
  return crypto.createHash('sha256').update(state).digest('hex');
}

function pkceChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

/** Google may return a scope list; never silently retain broader permissions. */
function calendarScope(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new CalendarHttpError(
      401,
      'REAUTH_REQUIRED',
      'Google Calendar authorization has an invalid scope. Please connect again.',
    );
  }
  const scopes = value.trim().split(/\s+/).filter(Boolean);
  if (scopes.length !== 1 || scopes[0] !== CALENDAR_SCOPE) {
    throw new CalendarHttpError(
      401,
      'REAUTH_REQUIRED',
      'Google Calendar authorization has unexpected permissions. Please connect again.',
    );
  }
  return CALENDAR_SCOPE;
}

function tokenExpiry(value) {
  const expiresIn = value === undefined || value === null ? 3600 : Number(value);
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new CalendarHttpError(
      502,
      'GOOGLE_UNAVAILABLE',
      'Google returned an invalid authorization expiry. Please try again.',
    );
  }
  return Date.now() + expiresIn * 1000;
}

export async function createAuthorizationUrl(userId, returnTo) {
  if (returnTo !== 'web' && returnTo !== 'native') {
    throw new CalendarHttpError(
      400,
      'INVALID_RETURN_TARGET',
      'The Calendar return target is invalid.',
    );
  }
  const { clientId, redirectUri } = googleConfig();
  supabaseConfig();
  const state = randomState();
  const verifier = crypto.randomBytes(64).toString('base64url');
  const encryptedVerifier = encryptPayload(verifier, 'oauth-verifier');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await supabaseRequest('google_calendar_oauth_states', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      state_hash: stateHash(state),
      user_id: userId,
      encrypted_verifier: encryptedVerifier,
      return_to: returnTo,
      expires_at: expiresAt,
    }),
  });
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', CALENDAR_SCOPE);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', pkceChallenge(verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  return url.toString();
}

async function consumeAuthorizationState(state) {
  if (!state || state.length > 512) {
    throw new CalendarHttpError(
      400,
      'INVALID_STATE',
      'The Google authorization state is invalid. Please try again.',
    );
  }
  const rows = await supabaseRequest('rpc/consume_google_calendar_oauth_state', {
    method: 'POST',
    body: JSON.stringify({ p_state_hash: stateHash(state) }),
  });
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row?.user_id || !UUID_RE.test(row.user_id) || !row.encrypted_verifier) {
    throw new CalendarHttpError(
      400,
      'INVALID_STATE',
      'This Google authorization link is invalid or expired. Please try again.',
    );
  }
  if (row.return_to !== 'web' && row.return_to !== 'native') {
    throw new CalendarHttpError(
      400,
      'INVALID_STATE',
      'This Google authorization link is invalid. Please try again.',
    );
  }
  const verifier = decryptPayload(row.encrypted_verifier, 'oauth-verifier');
  if (typeof verifier !== 'string' || verifier.length < 43 || verifier.length > 128) {
    throw new CalendarHttpError(
      400,
      'INVALID_STATE',
      'This Google authorization link is invalid or expired. Please try again.',
    );
  }
  return {
    userId: row.user_id.toLowerCase(),
    verifier,
    returnTo: row.return_to,
  };
}

async function getConnection(userId) {
  const rows = await supabaseRequest(
    `google_calendar_connections?user_id=eq.${encodeURIComponent(userId)}&select=encrypted_tokens,calendar_id&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return null;
  const tokens = decryptPayload(row.encrypted_tokens);
  if (
    !tokens ||
    typeof tokens !== 'object' ||
    Array.isArray(tokens) ||
    typeof tokens.access_token !== 'string' ||
    !tokens.access_token ||
    typeof tokens.refresh_token !== 'string' ||
    !tokens.refresh_token
  ) {
    throw new CalendarHttpError(
      401,
      'REAUTH_REQUIRED',
      'Google Calendar authorization is incomplete. Please connect again.',
    );
  }
  return {
    ...tokens,
    scope: calendarScope(tokens.scope),
    calendarId: row.calendar_id || 'primary',
  };
}

async function saveConnection(userId, tokens) {
  await supabaseRequest('google_calendar_connections?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      user_id: userId,
      encrypted_tokens: encryptPayload(tokens),
      calendar_id: 'primary',
      updated_at: new Date().toISOString(),
    }),
  });
}

async function deleteConnection(userId) {
  await supabaseRequest(`google_calendar_connections?user_id=eq.${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

async function refreshConnection(connection) {
  const { clientId, clientSecret } = googleConfig();
  if (!connection.refresh_token) {
    throw new CalendarHttpError(401, 'REAUTH_REQUIRED', 'Google Calendar needs to be reconnected.');
  }
  let response;
  try {
    response = await fetchWithTimeout(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: connection.refresh_token,
        grant_type: 'refresh_token',
      }).toString(),
    });
  } catch {
    throw new CalendarHttpError(
      502,
      'GOOGLE_UNAVAILABLE',
      'Google Calendar is temporarily unavailable. Please try again.',
    );
  }
  if (!response.ok) {
    throw new CalendarHttpError(
      401,
      'REAUTH_REQUIRED',
      'Google Calendar authorization expired. Please connect again.',
    );
  }
  let refreshed;
  try {
    refreshed = await response.json();
  } catch {
    throw new CalendarHttpError(
      502,
      'GOOGLE_UNAVAILABLE',
      'Google returned an unreadable authorization response.',
    );
  }
  if (typeof refreshed.access_token !== 'string' || !refreshed.access_token) {
    throw new CalendarHttpError(
      502,
      'GOOGLE_UNAVAILABLE',
      'Google did not return an access token.',
    );
  }
  const updated = {
    access_token: refreshed.access_token,
    refresh_token:
      typeof refreshed.refresh_token === 'string' && refreshed.refresh_token
        ? refreshed.refresh_token
        : connection.refresh_token,
    expiry_date: tokenExpiry(refreshed.expires_in),
    scope: calendarScope(refreshed.scope || connection.scope),
    token_type: refreshed.token_type || 'Bearer',
  };
  return updated;
}

async function validConnection(userId) {
  const connection = await getConnection(userId);
  if (!connection) {
    throw new CalendarHttpError(404, 'NOT_CONNECTED', 'Connect Google Calendar first.');
  }
  if (connection.access_token && Number(connection.expiry_date || 0) > Date.now() + 60_000) {
    return connection;
  }
  const updated = await refreshConnection(connection);
  await saveConnection(userId, updated);
  return { ...updated, calendarId: connection.calendarId };
}

async function googleRequest(userId, path, options = {}, retry = true) {
  const connection = await validConnection(userId);
  let response;
  try {
    response = await fetchWithTimeout(`${GOOGLE_CALENDAR_URL}/${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${connection.access_token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new CalendarHttpError(
      502,
      'GOOGLE_UNAVAILABLE',
      'Google Calendar is temporarily unavailable. Please try again.',
    );
  }
  if (response.status === 401 && retry) {
    const refreshed = await refreshConnection(connection);
    await saveConnection(userId, refreshed);
    return googleRequest(userId, path, options, false);
  }
  if (!response.ok) {
    if (response.status === 401) {
      throw new CalendarHttpError(
        401,
        'REAUTH_REQUIRED',
        'Google Calendar authorization expired. Please connect again.',
      );
    }
    if (response.status === 403) {
      throw new CalendarHttpError(
        403,
        'GOOGLE_PERMISSION',
        'Google Calendar permission was denied. Check the granted access and try again.',
      );
    }
    throw new CalendarHttpError(
      502,
      'GOOGLE_UNAVAILABLE',
      `Google Calendar request failed (${response.status}). Please try again.`,
    );
  }
  try {
    return await response.json();
  } catch {
    throw new CalendarHttpError(
      502,
      'GOOGLE_UNAVAILABLE',
      'Google Calendar returned an unreadable response.',
    );
  }
}

function validDate(value, label) {
  if (typeof value !== 'string' || !value || !Number.isFinite(Date.parse(value))) {
    throw new CalendarHttpError(400, 'INVALID_DATE', `${label} must be a valid date and time.`);
  }
  return new Date(value).toISOString();
}

function eventInput(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 200) {
    throw new CalendarHttpError(
      400,
      'INVALID_TITLE',
      'Event title must be between 1 and 200 characters.',
    );
  }
  const start = validDate(body.start, 'Start');
  const end = validDate(body.end, 'End');
  if (Date.parse(end) <= Date.parse(start)) {
    throw new CalendarHttpError(400, 'INVALID_TIME_RANGE', 'Event end must be after its start.');
  }
  if (Date.parse(end) - Date.parse(start) > 7 * 24 * 60 * 60 * 1000) {
    throw new CalendarHttpError(
      400,
      'INVALID_TIME_RANGE',
      'Events cannot be longer than seven days.',
    );
  }
  const location = typeof body.location === 'string' ? body.location.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (location.length > 300 || description.length > 5000) {
    throw new CalendarHttpError(
      400,
      'INVALID_EVENT_DETAILS',
      'Event location or description is too long.',
    );
  }
  return { title, start, end, location, description };
}

export function sanitizeEvent(event) {
  if (!event || typeof event !== 'object') return null;
  const dateTime = (value) => {
    if (!value || typeof value !== 'object') return null;
    return {
      ...(typeof value.dateTime === 'string' ? { dateTime: value.dateTime } : {}),
      ...(typeof value.date === 'string' ? { date: value.date } : {}),
      ...(typeof value.timeZone === 'string' ? { timeZone: value.timeZone } : {}),
    };
  };
  return {
    id: typeof event.id === 'string' ? event.id : '',
    summary: typeof event.summary === 'string' ? event.summary : 'Untitled event',
    start: dateTime(event.start),
    end: dateTime(event.end),
    ...(typeof event.location === 'string' ? { location: event.location } : {}),
    ...(typeof event.description === 'string' ? { description: event.description } : {}),
    ...(typeof event.htmlLink === 'string' ? { htmlLink: event.htmlLink } : {}),
    status: typeof event.status === 'string' ? event.status : 'confirmed',
  };
}

async function listEvents(userId, timeMin, timeMax) {
  const start = validDate(timeMin || new Date().toISOString(), 'Start');
  const end = validDate(timeMax || new Date(Date.now() + 30 * 86400000).toISOString(), 'End');
  if (
    Date.parse(end) <= Date.parse(start) ||
    Date.parse(end) - Date.parse(start) > 366 * 86400000
  ) {
    throw new CalendarHttpError(
      400,
      'INVALID_DATE_RANGE',
      'Choose a valid calendar date range of up to one year.',
    );
  }
  const query = new URLSearchParams({
    timeMin: start,
    timeMax: end,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '100',
    showDeleted: 'false',
  });
  const result = await googleRequest(userId, `calendars/primary/events?${query}`);
  return Array.isArray(result.items) ? result.items.map(sanitizeEvent).filter(Boolean) : [];
}

async function status(userId) {
  if (!isConfigured()) return { connected: false, configured: false };
  const connection = await getConnection(userId);
  if (!connection) return { connected: false, configured: true };
  const now = new Date();
  const query = new URLSearchParams({
    timeMin: now.toISOString(),
    timeMax: new Date(now.getTime() + 86400000).toISOString(),
    singleEvents: 'true',
    maxResults: '1',
  });
  await googleRequest(userId, `calendars/primary/events?${query}`);
  return { connected: true, configured: true, calendarId: 'primary', scope: CALENDAR_SCOPE };
}

async function createEvent(userId, body) {
  const input = eventInput(body);
  const result = await googleRequest(userId, 'calendars/primary/events?sendUpdates=none', {
    method: 'POST',
    body: JSON.stringify({
      summary: input.title,
      start: { dateTime: input.start },
      end: { dateTime: input.end },
      ...(input.location ? { location: input.location } : {}),
      ...(input.description ? { description: input.description } : {}),
    }),
  });
  return sanitizeEvent(result);
}

async function disconnect(userId) {
  const connection = await getConnection(userId);
  if (!connection) return { disconnected: true, revoked: false, alreadyDisconnected: true };
  let response;
  try {
    response = await fetchWithTimeout(GOOGLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: connection.refresh_token }).toString(),
    });
  } catch {
    throw new CalendarHttpError(
      502,
      'REVOCATION_FAILED',
      'Google Calendar could not be revoked. Your connection was kept so you can retry.',
    );
  }
  if (!response.ok) {
    throw new CalendarHttpError(
      502,
      'REVOCATION_FAILED',
      'Google Calendar could not be revoked. Your connection was kept so you can retry.',
    );
  }
  // Do not discard the only encrypted copy when revocation failed. A successful
  // revoke followed by a storage failure is still surfaced as an error.
  await deleteConnection(userId);
  return { disconnected: true, revoked: true };
}

const CALLBACK_PARAMETER_NAMES = new Set([
  'code',
  'state',
  'error',
  'error_description',
  'error_uri',
  'scope',
]);

function invalidCallbackParameters() {
  return new CalendarHttpError(
    400,
    'INVALID_CALLBACK',
    'The Google authorization response is invalid. Please try again.',
  );
}

function queryParameters(event) {
  const result = Object.create(null);
  const add = (key, value) => {
    if (
      !CALLBACK_PARAMETER_NAMES.has(key) ||
      Object.hasOwn(result, key) ||
      typeof value !== 'string'
    ) {
      throw invalidCallbackParameters();
    }
    result[key] = value;
  };

  // Prefer the raw URL so duplicate keys cannot be collapsed by a framework
  // adapter before they reach this function.
  if (event.rawUrl) {
    let url;
    try {
      url = new URL(event.rawUrl);
    } catch {
      throw invalidCallbackParameters();
    }
    for (const [key, value] of url.searchParams) add(key, value);
    return result;
  }
  if (event.multiValueQueryStringParameters) {
    for (const [key, values] of Object.entries(event.multiValueQueryStringParameters)) {
      if (!Array.isArray(values) || values.length !== 1) throw invalidCallbackParameters();
      add(key, values[0]);
    }
    return result;
  }
  for (const [key, value] of Object.entries(event.queryStringParameters || {})) add(key, value);
  return result;
}

function webReturnUrl(status) {
  // The OAuth redirect URI is the canonical allowlist. An optional app URL can
  // select the same HTTPS origin, but can never redirect to an unrelated host.
  const redirectOrigin = new URL(googleConfig().redirectUri).origin;
  let returnOrigin = redirectOrigin;
  const configured = env('GOOGLE_CALENDAR_APP_URL') || env('VITE_NETLIFY_SITE_URL');
  if (configured) {
    try {
      const candidate = new URL(configured);
      if (
        candidate.protocol === 'https:' &&
        !candidate.username &&
        !candidate.password &&
        candidate.origin === redirectOrigin
      ) {
        returnOrigin = candidate.origin;
      }
    } catch {
      // Fall back to the already validated OAuth redirect origin.
    }
  }
  const destination = new URL('/timetable', returnOrigin);
  destination.searchParams.set('google_calendar', status);
  return destination.toString();
}

function callbackRedirect(returnTo, status) {
  if (returnTo === 'native') return redirect(`trackly://calendar/callback?status=${status}`);
  return redirect(webReturnUrl(status));
}

export async function calendarHandler(event) {
  if (event.httpMethod === 'OPTIONS')
    return { statusCode: 204, headers: corsHeaders(event), body: '' };
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed.' }, event);
  try {
    const userId = await verifySupabaseToken(
      event.headers?.authorization || event.headers?.Authorization || '',
    );
    const rawBody = event.body || '';
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      throw new CalendarHttpError(413, 'PAYLOAD_TOO_LARGE', 'Request payload is too large.');
    }
    let body;
    try {
      body = JSON.parse(rawBody || '{}');
    } catch {
      throw new CalendarHttpError(400, 'INVALID_JSON', 'Invalid JSON request body.');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new CalendarHttpError(400, 'INVALID_JSON', 'Invalid JSON request body.');
    }
    const action = body.action;
    if (action === 'status') {
      return json(200, await status(userId), event);
    }
    if (!isConfigured()) {
      throw new CalendarHttpError(
        503,
        'CALENDAR_NOT_CONFIGURED',
        'Google Calendar is not configured on the server. Add the required Google and Supabase settings.',
      );
    }
    if (action === 'connect') {
      return json(
        200,
        { authorizationUrl: await createAuthorizationUrl(userId, body.returnTo) },
        event,
      );
    }
    if (action === 'list' || action === 'refresh') {
      return json(200, { events: await listEvents(userId, body.timeMin, body.timeMax) }, event);
    }
    if (action === 'create') {
      return json(201, { event: await createEvent(userId, body.event || body) }, event);
    }
    if (action === 'disconnect') return json(200, await disconnect(userId), event);
    throw new CalendarHttpError(400, 'INVALID_ACTION', 'Unsupported Calendar action.');
  } catch (error) {
    if (error instanceof CalendarHttpError)
      return json(error.status, { error: error.message, code: error.code }, event);
    console.error('Google Calendar function error:', error?.name || 'Error');
    return json(500, { error: 'Unexpected Google Calendar error. Please try again.' }, event);
  }
}

export async function calendarCallbackHandler(event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed.' }, event);
  let returnTo = 'web';
  try {
    const params = queryParameters(event);
    if (params.error) {
      if (params.state) {
        try {
          returnTo = (await consumeAuthorizationState(params.state)).returnTo;
        } catch {
          // A safe web error is preferable to reflecting provider details.
        }
      }
      return callbackRedirect(returnTo, params.error === 'access_denied' ? 'cancelled' : 'error');
    }
    if (!params.code || !params.state) return callbackRedirect('web', 'error');
    const state = await consumeAuthorizationState(params.state);
    returnTo = state.returnTo;
    const { clientId, clientSecret, redirectUri } = googleConfig();
    let response;
    try {
      response = await fetchWithTimeout(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code: params.code,
          code_verifier: state.verifier,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
    } catch {
      return callbackRedirect(returnTo, 'error');
    }
    if (!response.ok) return callbackRedirect(returnTo, 'error');
    let tokens;
    try {
      tokens = await response.json();
    } catch {
      return callbackRedirect(returnTo, 'error');
    }
    if (typeof tokens.access_token !== 'string' || !tokens.access_token) {
      return callbackRedirect(returnTo, 'error');
    }
    let refreshToken =
      typeof tokens.refresh_token === 'string' && tokens.refresh_token
        ? tokens.refresh_token
        : null;
    if (!refreshToken) {
      // A vault read failure must not be mistaken for an empty account and then
      // overwritten by a partial authorization response.
      const existing = await getConnection(state.userId);
      refreshToken = existing?.refresh_token || null;
    }
    if (typeof refreshToken !== 'string' || !refreshToken) {
      return callbackRedirect(returnTo, 'error');
    }
    await saveConnection(state.userId, {
      access_token: tokens.access_token,
      refresh_token: refreshToken,
      expiry_date: tokenExpiry(tokens.expires_in),
      scope: calendarScope(tokens.scope),
      token_type: tokens.token_type || 'Bearer',
    });
    return callbackRedirect(returnTo, 'connected');
  } catch (error) {
    if (!(error instanceof CalendarHttpError)) {
      console.error('Google Calendar callback error:', error?.name || 'Error');
    }
    return callbackRedirect(returnTo, 'error');
  }
}
