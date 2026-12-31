export type GoogleCalendarCallbackStatus = 'connected' | 'cancelled' | 'error';

const STATUSES = new Set<GoogleCalendarCallbackStatus>(['connected', 'cancelled', 'error']);

function invalidCallback(message: string): Error {
  return new Error(message);
}

/** Accept only the credential-free Calendar return link, never Supabase auth tokens. */
export function parseGoogleCalendarNativeCallback(rawUrl: string): GoogleCalendarCallbackStatus {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw invalidCallback('This Google Calendar return link is invalid.');
  }
  if (
    url.protocol !== 'trackly:' ||
    url.hostname !== 'calendar' ||
    url.pathname !== '/callback' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash
  ) {
    throw invalidCallback('This Google Calendar return link is not supported.');
  }

  // Do not merely blacklist token names: any parameter other than the single
  // status is outside this callback's contract and must not be propagated.
  const parameters = [...url.searchParams.entries()];
  if (parameters.some(([key]) => key !== 'status')) {
    throw invalidCallback(
      'This Google Calendar return link contains unsupported parameters or credentials.',
    );
  }
  const statuses = url.searchParams.getAll('status');
  const status = statuses[0];
  if (statuses.length !== 1 || !status || !STATUSES.has(status as GoogleCalendarCallbackStatus)) {
    throw invalidCallback('This Google Calendar return link has an invalid status.');
  }
  return status as GoogleCalendarCallbackStatus;
}

export function readGoogleCalendarWebCallback(search: string): GoogleCalendarCallbackStatus | null {
  const parameters = new URLSearchParams(search);
  const statuses = parameters.getAll('google_calendar');
  if (
    statuses.length !== 1 ||
    [...parameters.keys()].some((key) => key !== 'google_calendar') ||
    !STATUSES.has(statuses[0] as GoogleCalendarCallbackStatus)
  ) {
    return null;
  }
  return statuses[0] as GoogleCalendarCallbackStatus;
}
