# Trackly Android / Capacitor guide

## Current status

The active root React 19 + TypeScript + Vite application is packaged with **Capacitor 8.7.2**. The legacy `trackly/` snapshot is not an input to this work and was not modified. The Android project is present under `android/`, and `npx cap sync android` completed successfully.

A real debug APK was built successfully on GitHub Actions using JDK 21, Android SDK 36, and Gradle 8.14.3 from source commit `a027993`. The current deliverable is `dist/apk/Trackly-debug.apk` (6,775,918 bytes; SHA-256 `611d79968bcf24333ec941a53cc68afb4be1e91988bc5ded9b19e72aa87364aa`), with an identical copy at the repository root as `Trackly-debug.apk`. It comes from hosted run `52817368285`; GitHub Actions artifact `18268845975` (`trackly-debug-apk`) was active when retrieved. The hosted `apksigner` and `aapt` checks passed. The APK was recovered from the workflow's recorded Git blob and checked locally for ZIP/CRC integrity and for the updated Assistant, shared empty states, calendar markup, and Today navigation in its packaged web assets. The local sandbox still has no Java/JDK, Gradle executable, Android SDK, `adb`, device, or emulator, so installation, launch, OAuth callbacks, and live backend flows remain unverified on a device.

## Native OAuth candidate — not device-verified

Commit `14177c3` is a candidate hardening change, not a verified Google OAuth fix. Hosted run `52803560197` built and verified a separate candidate APK, artifact `18262978334`; the local ignored copy is `Trackly-candidate-14177c3.apk` (6,767,726 bytes; SHA-256 `5fe2a1deb6bda2392c8d35c4b726729e6bb561f0023b155b88a2f8e9bd4a2805`). It has package `app.trackly.android`, version `1.0.0`/`1`, a v2 signature, and debug certificate DER SHA-256 `29c8e3f40cdafef15cd6c728df13fd66a3f8e210648af8bded0de1b8360ba1f7`. The tracked `Trackly-debug.apk` files remain the prior redesign build. No device or emulator is available here, so the candidate's real Android Google return, PKCE exchange, and session restoration have not been tested.

## Architecture and native configuration

- Web entry remains `index.html` → `src/main.tsx` → `src/App.tsx`; the independent web build still outputs `dist/`.
- `capacitor.config.ts` uses application ID `app.trackly.android`, app name `Trackly`, `webDir: dist`, and an HTTPS Android local scheme with cleartext disabled.
- Android version is `versionCode 1` / `versionName 1.0.0` in `android/app/build.gradle`.
- Launcher and splash resources use the existing Trackly book artwork. Status/navigation bars, `adjustResize`, external-browser opening, custom auth links, back handling, pause/resume recovery, and network recovery are configured.
- The source manifest requests only `INTERNET` and `ACCESS_NETWORK_STATE`. There is no broad storage permission. Private files are downloaded through Supabase and shared from app-private cache through Android's share sheet.
- Plugins are limited to App, Browser, Filesystem, Keyboard, Network, Share, SplashScreen, and StatusBar. No React Native or Flutter replacement is involved.

The generated Capacitor 8 Android configuration uses Java 21 source/target compatibility, compile/target SDK 36, Gradle wrapper 8.14.3, and Android Gradle plugin 8.13.0. Use a JDK 21 and Android SDK 36 (or the versions required by your updated Capacitor toolchain).

## Public client configuration

Copy `.env.example` to `.env.local` and fill only public frontend values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
VITE_NETLIFY_SITE_URL=https://YOUR_PUBLIC_SITE.netlify.app
```

`VITE_NETLIFY_SITE_URL` is required for the packaged Android shell because its local WebView origin cannot make relative Netlify Function requests. Web builds continue to use same-origin `/.netlify/functions/...` URLs. The URL must be the public HTTPS Netlify site, not a local proxy or a provider endpoint.

At build time, Vite reads only the three allowlisted public keys above and emits `dist/trackly-public-config.js`. The HTML loads that self-hosted script before the application bundle, which preserves the existing Netlify `script-src 'self'` CSP. The file contains no server-only environment values. Do not replace it with an inline script or serialize `process.env` into the client.

The HTML also loads `/trackly-native-platform.js` before the module bundle. Capacitor injects `WEBVIEW_SERVER_URL` before page scripts on Android; the bootstrap uses that marker or a native bridge to set Capacitor's custom-platform hint before `@capacitor/core` registers App and Browser. This keeps redirect selection on the custom scheme when a local WebView is not exposed as a native bridge. It does not prove Browser availability: sign-in fails closed with an unavailable-browser error instead of navigating to the website when the bridge is absent. Ordinary browser visits have no native marker and remain on the web platform. The script is same-origin, contains no credentials, and must not be replaced with an inline script.

Development builds emit `[trackly:auth]` diagnostics for platform selection, redirect selection, OAuth initiation, callback reception, PKCE exchange, and session restoration. Their payloads are allowlisted and contain no raw callback URLs, authorization codes, tokens, passwords, flow IDs, errors, or session objects.

Never put these in `VITE_*` variables, `capacitor.config.ts`, Android resources, or the APK:

- `SUPABASE_SERVICE_ROLE_KEY`
- `AI_API_URL` credentials or `AI_API_KEY`
- `RESEND_API_KEY`, SMTP credentials, or webhook secrets
- any other privileged backend secret

The Supabase anon key is public by design. AI, Resend, webhook, and service-role access remains in Netlify Functions/server configuration.

## Required backend prerequisites (not performed here)

1. Deploy the repository's Netlify Functions with the native CORS preflight support. The functions allow only the fixed Capacitor origin `https://localhost`; they do not reflect arbitrary origins or call a provider from the client.
2. In the existing Supabase project, an authorized administrator must add these exact redirect URLs under **Authentication → URL Configuration → Redirect URLs**:

   ```text
   trackly://auth/app
   trackly://auth/reset-password
   ```

   Also retain the appropriate public web callbacks for the independent web build. Configure Google OAuth and email confirmation/password recovery using the existing Supabase project. These dashboard changes were not made during this task.

   Optional Google Calendar authorization is deliberately separate: its public HTTPS Netlify callback returns `trackly://calendar/callback`, not a Supabase `trackly://auth` URL. Do not add the Calendar route to the Supabase redirect list. See [README.md](README.md#connect-google-calendar-optional) for the Google Cloud callback and encrypted server-vault setup.

3. Confirm that the existing private `study-materials` bucket, owner-scoped RLS policies, and server-side `consume_study_upload_quota` / `check_ai_rate_limit` functions are deployed and working. The security migration was not executed or validated during this Android work.
4. The separate `supabase/migrations/20261228_welcome_email_delivery_outbox.sql` migration is **not applied or required for Android setup**. Do not apply it as part of Android setup. Welcome delivery remains optional and best-effort; webhook email sending remains disabled.
5. No SQL, remote Supabase configuration, Netlify deployment, real email, or paid AI request was performed. Any database or remote configuration change needs separate explicit approval.

## Build and synchronize

From the repository root, with the public environment values above:

```bash
npm ci
npm run build
npx cap sync android
```

Or use the combined script:

```bash
npm run android:sync
```

The sync copies the current `dist/` into `android/app/src/main/assets/public/`; generated web assets and Gradle outputs are ignored. Re-run sync after every web change.

## Compile, install, and sign

With JDK 21, Android SDK 36, and `ANDROID_HOME`/`ANDROID_SDK_ROOT` configured:

```bash
cd android
gradlew.bat :app:assembleDebug
# On Linux/macOS, use ./gradlew :app:assembleDebug instead.
```

The native Gradle output is `android/app/build/outputs/apk/debug/app-debug.apk`. The verified deliverable copied from that output is:

```text
dist/apk/Trackly-debug.apk
```

Install it on a connected device/emulator with:

```bash
adb install dist/apk/Trackly-debug.apk
```

This hosted debug build uses an Android Debug certificate (SHA-256 `13:b4:cf:6b:58:e3:cd:19:31:9b:e7:0a:b4:96:7c:c6:41:47:b1:c4:77:a5:1a:ed:7d:5b:11:83:0c:93:24:b0`), which differs from the earlier baseline APK. Uninstall an older differently signed debug copy first; signature-compatible updates require reusing the original debug keystore.

The debug build and hosted APK verification were run successfully on GitHub Actions. The `adb install` command was **not run** because this sandbox has no device, emulator, or `adb`.

Open the project in Android Studio with `npm run android:open` when the SDK is available. For a release build, create a keystore and an ignored `android/signing.properties` file (do not commit passwords or private keys):

```properties
storeFile=/absolute/path/to/trackly-release.jks
storePassword=LOCAL_ONLY_PASSWORD
keyAlias=trackly
keyPassword=LOCAL_ONLY_KEY_PASSWORD
```

`android/app/build.gradle` reads that file only when it exists and applies it to the release signing config. Then run:

```bash
cd android
./gradlew :app:assembleRelease
```

The expected release output is `android/app/build/outputs/apk/release/app-release.apk`; it is not present or claimed here. Alternatively, use Android Studio's **Build → Generate Signed Bundle / APK** flow. Keep `android/signing.properties`, `.jks`, and `.keystore` files out of Git.

For a version bump, update `package.json`, `android/app/build.gradle` (`versionCode` and `versionName`), and—only if intentionally changing identity—`capacitor.config.ts` plus the Android `namespace`/`applicationId`. Re-run sync and tests before releasing.

## Verification performed in this environment

- `npm test`: **61 tests passed, 0 failed** (mocked mobile UI, authentication, responsive layout, loading, native PKCE/deep-link configuration, and native configuration checks, plus assistant authorization/rate limiting/CORS/timeouts, conversation persistence/isolation, welcome delivery, date handling, and file MIME rules).
- `npm run build`: TypeScript and Vite production build passed; route-level code splitting and on-demand PDF/PPTX parser loading are enabled.
- Browser validation: existing mocked e2e **18/18**, Assistant conversations **5/5**, journal/auth keyboard checks **5/5**, geometry checks **52/52**, and the 154-route responsive sweep found no document overflow, out-of-viewport elements, or browser errors. Pearl/Midnight persistence, reduced motion, and empty-state checks also passed.
- The hosted `npx cap sync android` step completed during run `52817368285`; the workflow then assembled the APK and uploaded artifact `18268845975`.
- Hosted run `52817368285`: `gradlew.bat :app:assembleDebug --no-daemon`, `apksigner verify`, and `aapt dump badging` all passed.
- Local inspection of the retrieved APK confirmed a valid ZIP/CRC set and the updated packaged web assets. The hosted Android tools performed the package and signature verification; no local `apksigner` or `aapt` executable is available.
- The hosted build used the public runtime configuration written by the workflow. No device installation, live Supabase/Netlify/Storage/Realtime/AI/email request, or ordinary-device performance validation was performed.
- `npm audit --summary` and `npm audit --omit=dev --summary`: each reported **0 vulnerabilities**. No `npm audit fix` was run.
- No live Supabase/Netlify/Resend/AI requests were made by the tests.

The Vite build retains large-chunk warnings for the analytics bundle, PDF worker, and lazy parser. These are performance warnings, not build failures; ordinary-device performance still needs measurement.

Still required on a device/emulator:

- sign-up, login, logout, persistent sessions, token refresh, password reset, email confirmation, supported Google OAuth redirects, expired sessions, and unauthorized requests;
- 320/360/375/390/393/412/430 px phone layouts plus 600/768/1024 px and landscape checks, touch targets, dialogs, forms, keyboard scrolling, back behavior, pause/resume, offline/online recovery, and ordinary-device performance;
- PDF/PPTX system picking, invalid and oversized files, large uploads and failures, private list/open/download/share behavior, and reconnection after upload;
- installation and launch on a physical device/emulator, plus signed-release/version verification.

## Security and limitations

The existing Supabase Auth, database/RLS, private Storage, server-side upload quotas, AI rate limits, and authenticated Netlify delivery remain the backend boundary. No direct AI-provider call was added to the client. Webhook email remains disabled. The existing quota RPC is consumed before upload/AI work; if a backend transaction or quota refund is needed after a failure, it requires a separately reviewed and approved backend change.

PDF/PPTX note generation requires readable text and a supported parser. Opening or sharing a file depends on the Android apps available on the device. Native auth deep links require the Supabase redirect allowlist entries above. APK generation, packaged metadata, and debug-signature verification were performed as described above; live authentication, RLS/Storage isolation, email delivery, AI behavior, Android layout behavior, and device installation/launch remain unverified.
