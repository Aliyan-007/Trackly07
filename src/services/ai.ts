import { getAccessToken } from './authToken';
import { fetchWithTimeout } from './http';
import { getNetlifyFunctionUrl } from './platform';

const AI_TIMEOUT_MS = 35_000;

/** Calls only the authenticated server-side Netlify AI endpoint. */
export async function requestAI(payload: unknown): Promise<{ message: string }> {
  const token = await getAccessToken();
  let response: Response;
  try {
    response = await fetchWithTimeout(
      getNetlifyFunctionUrl('assistant'),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      },
      AI_TIMEOUT_MS,
      'AI request timed out. Check your connection and try again.',
    );
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error('AI is unavailable. Check your connection and try again.');
  }

  let raw = '';
  try {
    raw = await response.text();
  } catch {
    throw new Error('The AI response was interrupted. Please try again.');
  }

  let body: { message?: string; error?: string } = {};
  try {
    body = raw ? (JSON.parse(raw) as { message?: string; error?: string }) : {};
  } catch {
    throw new Error('The AI endpoint returned an unreadable response. Please try again.');
  }

  if (response.status === 401) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  if (!response.ok) {
    throw new Error(body.error || `AI request failed (${response.status}). Please try again.`);
  }
  if (typeof body.message !== 'string' || !body.message.trim())
    throw new Error('The AI endpoint returned an empty response. Please try again.');
  return { message: body.message };
}
