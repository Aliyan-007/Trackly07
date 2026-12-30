const CALLBACK_ERROR_KEY = 'trackly.auth-callback-error.v1';

export function rememberAuthCallbackError(value: string): void {
  try {
    sessionStorage.setItem(CALLBACK_ERROR_KEY, value);
  } catch {
    // The callback screen still explains the failure if storage is unavailable.
  }
}

/** Read once so a callback error survives navigation without becoming a loop. */
export function consumeAuthCallbackError(): string {
  try {
    const value = sessionStorage.getItem(CALLBACK_ERROR_KEY);
    if (value) sessionStorage.removeItem(CALLBACK_ERROR_KEY);
    return value || '';
  } catch {
    return '';
  }
}
