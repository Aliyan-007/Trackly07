import { getAccessToken } from './authToken';
import { fetchWithTimeout } from './http';
import { getNetlifyFunctionUrl } from './platform';

/** Best-effort authenticated welcome delivery; never calls Resend from the client. */
export async function requestWelcome(): Promise<void> {
  const token = await getAccessToken();
  const response = await fetchWithTimeout(
    getNetlifyFunctionUrl('welcome'),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: '{}',
    },
    12_000,
    'Welcome email delivery timed out. You can continue using Trackly.',
  );
  if (!response.ok) {
    let message = 'Welcome email delivery is unavailable.';
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // The non-JSON response is intentionally not exposed to the user.
    }
    throw new Error(message);
  }
}
