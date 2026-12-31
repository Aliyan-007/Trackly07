import { getAccessToken } from './authToken';
import { fetchWithTimeout } from './http';
import { canOpenNativeOAuth, getNetlifyFunctionUrl, isNativePlatform } from './platform';
import { readGoogleCalendarWebCallback } from '../utils/googleCalendarCallback';

export const GOOGLE_CALENDAR_CALLBACK_EVENT = 'trackly:google-calendar-callback';
export const GOOGLE_CALENDAR_CONNECTION_EVENT = 'trackly:google-calendar-connection';
export const GOOGLE_CALENDAR_CALLBACK_STORAGE_KEY = 'trackly.google-calendar-callback.v1';
const GOOGLE_CALENDAR_EVENTS_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export type GoogleCalendarEventDate = {
  date?: string;
  dateTime?: string;
  timeZone?: string;
};

export type GoogleCalendarEvent = {
  id: string;
  summary: string;
  start: GoogleCalendarEventDate | null;
  end: GoogleCalendarEventDate | null;
  location?: string;
  description?: string;
  htmlLink?: string;
  status?: string;
};

export type GoogleCalendarStatus = {
  configured: boolean;
  connected: boolean;
  calendarId?: string;
  scope?: string;
};

export type GoogleCalendarCallbackStatus = 'connected' | 'cancelled' | 'error';

export type GoogleCalendarConnection = {
  connected: boolean;
  reason?: 'disconnected' | 'revoked' | 'expired';
};

/** Only a boolean/reason crosses to widgets and notifications—never tokens. */
let lastConnectionAnnouncement = '';

export function announceGoogleCalendarConnection(
  connected: boolean,
  reason?: GoogleCalendarConnection['reason'],
  force = false,
): void {
  if (typeof window === 'undefined') return;
  const key = `${connected ? 'connected' : 'disconnected'}:${reason || ''}`;
  // A failed list/request can otherwise retrigger the same refresh forever.
  if (!force && lastConnectionAnnouncement === key) return;
  lastConnectionAnnouncement = key;
  const detail: GoogleCalendarConnection = { connected, ...(reason ? { reason } : {}) };
  window.dispatchEvent(
    new CustomEvent<GoogleCalendarConnection>(GOOGLE_CALENDAR_CONNECTION_EVENT, { detail }),
  );
}

export function isGoogleCalendarAuthorizationFailure(cause: unknown): boolean {
  const message = errorMessage(cause).toLowerCase();
  return (
    message.includes('reauth') ||
    message.includes('reconnect') ||
    message.includes('expired') ||
    message.includes('invalid token') ||
    message.includes('sign in again') ||
    message.includes('revoked')
  );
}

export type GoogleCalendarCreateInput = {
  title: string;
  start: string;
  end: string;
  location?: string;
  description?: string;
};

type CalendarErrorPayload = { error?: unknown; code?: unknown };

function errorMessage(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : 'Google Calendar could not be updated. Please try again.';
}

async function calendarRequest<T>(body: Record<string, unknown>): Promise<T> {
  let token: string;
  try {
    token = await getAccessToken();
  } catch (cause) {
    throw new Error(errorMessage(cause));
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      getNetlifyFunctionUrl('google-calendar'),
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
      },
      15_000,
      'Google Calendar took too long to respond. Please try again.',
    );
  } catch (cause) {
    throw new Error(errorMessage(cause));
  }

  let payload: CalendarErrorPayload & T;
  try {
    payload = (await response.json()) as CalendarErrorPayload & T;
  } catch {
    throw new Error('Google Calendar returned an unreadable response. Please try again.');
  }
  if (!response.ok) {
    throw new Error(
      typeof payload.error === 'string'
        ? payload.error
        : 'Google Calendar could not complete the request. Please try again.',
    );
  }
  return payload;
}

export async function getGoogleCalendarStatus(): Promise<GoogleCalendarStatus> {
  const status = await calendarRequest<GoogleCalendarStatus>({ action: 'status' });
  announceGoogleCalendarConnection(
    status.connected === true,
    status.connected === true ? undefined : 'disconnected',
  );
  return status;
}

export async function listGoogleCalendarEvents(
  timeMin: string,
  timeMax: string,
): Promise<GoogleCalendarEvent[]> {
  try {
    const result = await calendarRequest<{ events: GoogleCalendarEvent[] }>({
      action: 'list',
      timeMin,
      timeMax,
    });
    return Array.isArray(result.events) ? result.events : [];
  } catch (cause) {
    if (isGoogleCalendarAuthorizationFailure(cause)) {
      announceGoogleCalendarConnection(false, 'revoked');
    }
    throw cause;
  }
}

export async function createGoogleCalendarEvent(
  input: GoogleCalendarCreateInput,
): Promise<GoogleCalendarEvent> {
  try {
    const result = await calendarRequest<{ event: GoogleCalendarEvent }>({
      action: 'create',
      event: input,
    });
    if (!result.event) throw new Error('Google Calendar did not return the created event.');
    return result.event;
  } catch (cause) {
    if (isGoogleCalendarAuthorizationFailure(cause)) {
      announceGoogleCalendarConnection(false, 'expired');
    }
    throw cause;
  }
}

export async function disconnectGoogleCalendar(): Promise<void> {
  await calendarRequest({ action: 'disconnect' });
  announceGoogleCalendarConnection(false, 'disconnected', true);
}

function validateAuthorizationUrl(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Google Calendar did not return a sign-in link.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Google Calendar returned an invalid sign-in link.');
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'accounts.google.com' ||
    url.pathname !== '/o/oauth2/v2/auth' ||
    url.searchParams.get('scope') !== GOOGLE_CALENDAR_EVENTS_SCOPE ||
    url.searchParams.get('response_type') !== 'code' ||
    url.searchParams.get('code_challenge_method') !== 'S256' ||
    !url.searchParams.get('state') ||
    !url.searchParams.get('code_challenge')
  ) {
    throw new Error('Google Calendar returned an invalid sign-in link.');
  }
  return url.toString();
}

/** Start the separate Google authorization flow, never the Supabase sign-in flow. */
export async function connectGoogleCalendar(returnTo: 'web' | 'native'): Promise<void> {
  const result = await calendarRequest<{ authorizationUrl?: unknown }>({
    action: 'connect',
    returnTo,
  });
  const authorizationUrl = validateAuthorizationUrl(result.authorizationUrl);
  if (returnTo === 'web') {
    if (typeof window === 'undefined')
      throw new Error('Google sign-in is only available in a browser.');
    window.location.assign(authorizationUrl);
    return;
  }

  if (!isNativePlatform() || !canOpenNativeOAuth()) {
    throw new Error(
      'Google Calendar authorization is unavailable in this app session. Please reopen Trackly.',
    );
  }
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url: authorizationUrl });
}

export function isGoogleCalendarNativeCallback(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return (
      url.protocol === 'trackly:' && url.hostname === 'calendar' && url.pathname === '/callback'
    );
  } catch {
    return false;
  }
}

export function rememberGoogleCalendarCallback(status: GoogleCalendarCallbackStatus): void {
  try {
    window.sessionStorage.setItem(GOOGLE_CALENDAR_CALLBACK_STORAGE_KEY, status);
  } catch {
    // The in-memory event still reaches an already mounted Timetable.
  }
}

function takeRememberedCallback(): GoogleCalendarCallbackStatus | null {
  let status: string | null = null;
  try {
    status = window.sessionStorage.getItem(GOOGLE_CALENDAR_CALLBACK_STORAGE_KEY);
    window.sessionStorage.removeItem(GOOGLE_CALENDAR_CALLBACK_STORAGE_KEY);
  } catch {
    return null;
  }
  return status === 'connected' || status === 'cancelled' || status === 'error' ? status : null;
}

export function consumeGoogleCalendarCallback(): GoogleCalendarCallbackStatus | null {
  if (typeof window === 'undefined') return null;
  if (!isNativePlatform()) {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('google_calendar')) return takeRememberedCallback();

    // The server always returns to /timetable. On any other route, remove the
    // entire query/fragment immediately rather than leaving credentials behind.
    if (url.pathname !== '/timetable') {
      window.history.replaceState(window.history.state, '', url.pathname);
      return null;
    }

    const status = readGoogleCalendarWebCallback(url.searchParams.toString());
    const validReturn = status !== null && !url.hash;
    if (validReturn) {
      url.searchParams.delete('google_calendar');
      window.history.replaceState(
        window.history.state,
        '',
        `${url.pathname}${url.search}${url.hash}`,
      );
      return status;
    }

    // A malformed Calendar return can contain credentials or duplicate values.
    // Remove the whole query/fragment rather than leaving secrets in the URL or
    // allowing another auth callback to interpret them.
    window.history.replaceState(window.history.state, '', `${url.pathname}`);
    return 'error';
  }

  return takeRememberedCallback();
}

export function googleCalendarErrorMessage(cause: unknown): string {
  return errorMessage(cause);
}
