# Trackly — Plan • Track • Achieve

A calm academic productivity workspace for planning classes, finishing coursework, building routines, and seeing progress.

## Features

- A focused daily dashboard with schedule, priority work, habits, and a weekly signal
- Weekly timetable for classes, study sessions, and events
- Searchable task workflow with priority, completion, and a task detail panel
- Habit check-ins with an interactive 28-day consistency heatmap
- Lightweight productivity insights powered by Recharts
- Local-first persistence via Zustand + browser Local Storage
- Responsive shell, semantic controls, keyboard-native buttons, and Netlify SPA configuration

## Stack

React 19, TypeScript, Vite, Wouter, Zustand, Recharts, Lucide React, and CSS design tokens, with Capacitor 8 for the installable Android shell. The independent web build and the native shell use the same Supabase/Netlify backend boundaries; public frontend values are documented in `.env.example`.

## Start locally

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

## Deployment

Deploy on Netlify using the included `netlify.toml`. Build command is `npm run build`, publish directory is `dist`. The SPA redirect rule ensures direct navigation to application routes works after deployment.

## Android / Capacitor

The root app also has a Capacitor Android project and mobile layout refinements. See [ANDROID.md](ANDROID.md) for public configuration, Supabase redirect prerequisites, build/signing commands, security boundaries, and the explicit device/APK verification limitations.

## Data and privacy

The demo stores workspace information in `localStorage` under `trackly-workspace`. Use **Settings → Export backup** to download a JSON snapshot. When Supabase is configured and a user is authenticated, the workspace is also mirrored to the user-scoped table in `supabase/schema.sql` with Row Level Security and Realtime synchronization. The study-material schema keeps private Storage, owner-scoped policies, and server-side quota/rate-limit RPCs; no migration is applied automatically by the app or Android build.

## Connect Supabase authentication and real-time sync

1. Create a Supabase project.
2. In **Authentication → Providers**, enable Google, supply Google OAuth credentials, and add your local and Netlify URLs under **Redirect URLs** (for example, `http://localhost:5173/app` and `https://your-site.netlify.app/app`). For Android, also add the exact custom-scheme callbacks listed in [ANDROID.md](ANDROID.md).
3. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor. It creates a user-scoped workspace table, Row Level Security policy, and Realtime publication.
4. Add these locally in `.env.local`, and in Netlify under **Site configuration → Environment variables**:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   VITE_NETLIFY_SITE_URL=https://your-site.netlify.app # required for the Android shell
   ```
5. Restart the development server or trigger a new Netlify deployment.

Once authenticated, Trackly mirrors the local-first workspace to Supabase and subscribes to workspace changes, so updates from another signed-in device appear in real time. Local Storage remains an immediate offline-friendly cache.

## Connect Google Calendar (optional)

Google Calendar authorization is separate from Supabase Google sign-in. The Timetable keeps local sessions by default; choose **Google Calendar** in the Add dialog only when you want to create a remote event. Remote events are read-only in the Timetable panel.

1. In Google Cloud, enable the Google Calendar API and create an OAuth **Web application** client. Add this exact authorized redirect URI, replacing the site hostname:
   `https://YOUR_SITE.netlify.app/.netlify/functions/google-calendar-callback`
   The function requires an HTTPS redirect URI. The same public HTTPS callback handles web and native authorization; native returns use the separate `trackly://calendar/callback` route. The existing Supabase `trackly://auth` contract is unchanged.
2. Review and apply [`supabase/migrations/20261228_google_calendar_secure_vault.sql`](supabase/migrations/20261228_google_calendar_secure_vault.sql) manually in Supabase SQL Editor. It creates owner-linked, encrypted OAuth-state/token tables with client access revoked; no migration is applied automatically.
3. Configure these **server-only** Netlify environment variables (never use a `VITE_` prefix for the secrets):
   ```env
   SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_KEY
   GOOGLE_CALENDAR_CLIENT_ID=YOUR_GOOGLE_OAUTH_CLIENT_ID
   GOOGLE_CALENDAR_CLIENT_SECRET=YOUR_GOOGLE_OAUTH_CLIENT_SECRET
   GOOGLE_CALENDAR_REDIRECT_URI=https://YOUR_SITE.netlify.app/.netlify/functions/google-calendar-callback
   GOOGLE_CALENDAR_ENCRYPTION_KEY=A_HIGH_ENTROPY_RANDOM_SECRET
   GOOGLE_CALENDAR_APP_URL=https://YOUR_SITE.netlify.app
   ```
   Keep a backup of the encryption key: changing it makes existing encrypted connections unusable and requires reconnecting. The browser receives only connection status and events, never Google access or refresh tokens.
4. The requested scope is only `https://www.googleapis.com/auth/calendar.events`, which permits event retrieval and creation. Trackly does not request the broad full-calendar scope. Missing or unexpected granted scopes require reauthorization. See [CALENDAR-SECURITY.md](CALENDAR-SECURITY.md) for the code review and the remaining live deployment checks.

## Connect the AI companion

The AI companion sends requests to the same-origin `/.netlify/functions/assistant` endpoint on the web and to the configured public Netlify URL in Android. It attaches the user's Supabase access token; your provider key never reaches the browser or APK. Configure these **server-only** Netlify environment variables:

```env
AI_API_URL=https://your-provider.example/v1/chat/completions
AI_API_KEY=your-private-key
AI_MODEL=your-model
```

The current function uses the OpenAI-compatible Chat Completions request/response shape. If your custom provider uses a different API schema, adapt `netlify/functions/assistant.mjs` to that provider’s documentation. Never use a `VITE_` prefix for AI secrets.

## Design updates

Trackly now uses **Gothic A1** for key heading treatments. Theme preference applies immediately and persists, including a dark reading mode.

## Resend email delivery

The optional Netlify Function at `netlify/functions/welcome.mjs` sends a welcome email only for an authenticated Supabase JWT caller. The browser obtains the current session token and sends an empty JSON body; recipient and display-name values are resolved from the verified Auth user, not from request-body fields.

Persistent delivery requires the separate, reviewed migration:

```text
supabase/migrations/20261228_welcome_email_delivery_outbox.sql
```

Apply that migration manually in Supabase after reviewing it. It was not executed by this repository change. Configure these **server-only** Netlify variables:

```env
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_KEY
RESEND_API_KEY=re_...
RESEND_FROM=Trackly <hello@your-verified-domain.com>
```

`SUPABASE_SERVICE_ROLE_KEY` is required by the outbox RPCs and must never be placed in a `VITE_*` variable or browser code. The anon key is public by design; the service-role key is privileged.

**Webhook email sending is disabled.** The function rejects webhook requests explicitly. Do not point a Supabase Auth **Send Email** hook at this endpoint: that hook replaces Supabase's authentication emails and is not a trusted welcome-event stream. A future webhook implementation must verify Standard Webhooks signatures over the raw body, use the stable `webhook-id`, and resolve the user from trusted Auth data before enabling persistent delivery.

Resend supports `Idempotency-Key` for `POST /emails`; the function uses a persistent key and the same payload on retries. Resend retains idempotency keys for 24 hours, so this is retry-safe within that window, not an exactly-once delivery guarantee. There is no background retry worker; a later request is needed to claim a pending or expired delivery. If email confirmation is required and sign-up returns no session, the browser does not call the JWT endpoint; a future trusted webhook or post-confirmation flow is required for that configuration.

For the Supabase **email confirmation** message itself to be sent through Resend, configure Resend SMTP in **Supabase Dashboard → Authentication → SMTP Settings**. Use your Resend SMTP credentials and a verified sending domain. This is separate from the optional welcome-email function; browser code must never contain SMTP, Resend, or service-role secret keys.
