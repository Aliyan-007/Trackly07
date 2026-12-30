export type AuthDiagnostic =
  | {
      event: 'platform';
      platform: string;
      native: boolean;
      nativeBridge: boolean;
    }
  | {
      event: 'redirect';
      platform: 'native' | 'web';
      path: '/app' | '/reset-password';
      destination: 'custom-scheme' | 'web-origin';
    }
  | {
      event: 'oauth-started';
      platform: 'native' | 'web';
      destination: 'custom-scheme' | 'web-origin';
    }
  | { event: 'callback-received'; source: 'native' | 'web' | 'other' }
  | {
      event: 'pkce-exchange';
      destination: '/app' | '/reset-password';
      credential: 'pkce' | 'token-pair' | 'email';
      correlation: 'pending' | 'callback' | 'none';
    }
  | {
      event: 'session-restoration';
      status: 'started' | 'restored' | 'empty' | 'error';
      authenticated: boolean;
    };

/**
 * Development-only, allowlisted auth telemetry. The payload type deliberately
 * excludes raw URLs, credentials, flow IDs, errors, and session objects.
 */
export function authDiagnostic(diagnostic: AuthDiagnostic): void {
  if (typeof import.meta.env === 'undefined' || !import.meta.env.DEV) return;
  console.debug('[trackly:auth]', diagnostic);
}
