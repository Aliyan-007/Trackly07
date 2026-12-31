# Google Calendar security review

Review date: 2026-12-28

Scope: `netlify/lib/googleCalendarServer.mjs`, both Calendar Netlify function entry points, the Calendar client/callback components, and `supabase/migrations/20261228_google_calendar_secure_vault.sql`.

## Security design

- The only requested Google scope is `https://www.googleapis.com/auth/calendar.events`. The broad full-calendar scope is not requested.
- Browser callers must present a Supabase bearer token. The function verifies it with Supabase `/auth/v1/user` and derives the owner UUID from that verified response, never from a request-body user ID.
- OAuth uses PKCE S256 and a random 256-bit state. Only the SHA-256 state hash is stored. State expires after 10 minutes and is consumed atomically by the database function, preventing replay.
- OAuth verifiers and Google tokens are encrypted with AES-256-GCM. Random 12-byte IVs, authentication tags, purpose-specific AAD, and purpose-specific derived keys are used. The encryption key is server-only and is not stored in the migration or browser bundle.
- Vault reads and deletes include the verified owner UUID. Writes use the verified user ID or the user ID recovered from the consumed state row. Client roles have no table policies or table access; the function uses the service role server-side.
- Google access and refresh tokens are never returned to the browser. API responses contain sanitized event fields and generic errors; error logging records error names rather than token or provider response bodies.
- Event input is bounded and validated. Dates are normalized to ISO values, ranges are bounded, titles/details have length limits, and outbound Google requests use fixed HTTPS endpoints.
- Web and native callbacks are separate from Supabase auth. The public HTTPS OAuth callback returns either the configured web `/timetable` URL or the fixed `trackly://calendar/callback` route with only `connected`, `cancelled`, or `error` status. Credential-bearing, duplicate, unexpected, and fragment-bearing return parameters are rejected or removed.
- CORS allows only the fixed native origins and exact configured HTTPS origins. Arbitrary and lookalike origins receive no allow-origin header.

## Findings addressed in this pass

1. Missing, malformed, or broader granted scopes now require reauthorization instead of being assumed safe. A refresh may retain a previously validated exact scope when Google omits scope, but never accepts a new broader scope.
2. Token response shape and expiry are validated before encrypted storage.
3. Failed Google revocation no longer deletes the only encrypted local connection. The client keeps the connection visible and reports that it can be retried.
4. Web return origins are constrained to the OAuth redirect origin; an unrelated `GOOGLE_CALENDAR_APP_URL` cannot become a redirect target.
5. Raw callback query parsing rejects duplicate keys and unexpected/credential parameters instead of allowing framework adapters to collapse them.
6. A failed vault read is no longer treated as an empty connection during callback refresh-token fallback.
7. Calendar web returns are cleaned globally before Supabase auth callback handling, including malformed URLs and off-route returns.
8. Migration privilege resets explicitly include `service_role` before granting only the required privileges.

## Migration/deployment requirements

The migration is reviewed but **not applied** by this repository change. Apply it manually in Supabase SQL Editor after reviewing it.

- Apply as a privileged migration role such as `postgres`; verify the security-definer function owner and privileges after deployment. The function uses an empty `search_path` and fully qualified objects.
- `service_role` bypasses RLS. Owner isolation therefore depends on the function's owner-scoped UUID filters and the migration's least-privilege grants. Do not grant client table policies or expose the service-role key.
- Confirm that no pre-existing client policies or broader grants remain on either vault table or the state-consumption function.
- Keep a backup of `GOOGLE_CALENDAR_ENCRYPTION_KEY`; losing or changing it makes existing encrypted connections unusable and requires reconnection.

## Verification and remaining live gates

Automated tests exercise the server with mocked Supabase/Google responses and the callback parsers with credential/duplicate cases. Browser probes exercise the real rendered loading, transition, Journal, and URL-cleanup behavior with mocked auth/network responses. These are not live OAuth or native-device acceptance tests.

Before production acceptance, complete all of these against the deployed backend and a real device/browser:

1. Apply and verify the migration, including RLS, function ownership, grants, and owner isolation with two test accounts.
2. Configure the server-only Google/Supabase secrets and exact HTTPS redirect URI.
3. Complete web Google authorization, verify the exact granted scope, and confirm tokens never appear in browser storage, URLs, logs, or responses.
4. Complete native `Browser.open` authorization and the `trackly://calendar/callback` return; verify cancellation, replay, duplicate parameters, and credential parameters.
5. Verify token refresh with omitted scope and with an unexpected broader scope; verify revocation success and failure behavior.
6. Verify CORS from the deployed web origin and the actual Capacitor origin.

Residual design note: state is random, hashed, single-use, expiring, and PKCE-protected, but it is not additionally bound to a browser cookie. A cookie-only check would be incompatible with some external native browser profiles. The native/web threat model and this defense-in-depth gap should be reviewed during the live acceptance above; no claim of browser-session binding is made here.
