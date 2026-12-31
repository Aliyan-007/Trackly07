import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  completeNativeAuthWithClient,
  parseNativeAuthCallback,
} from '../src/utils/nativeAuthCallback.ts';
import {
  TARGET_PHONE_WIDTHS,
  TARGET_VIEWPORT_WIDTHS,
  hasAccessibleTouchTarget,
  hasUnintendedOverflow,
  isCompactCalendar,
} from '../src/utils/responsive.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const user = { id: 'mock-user', email: 'student@example.test' };
const successfulClient = () => ({
  exchangeCodeForSession: async () => ({ data: { user }, error: null }),
  setSession: async () => ({ data: { user }, error: null }),
  verifyOtp: async () => ({ data: { user }, error: null }),
});

test('native callback parser accepts verified app and recovery destinations', () => {
  assert.deepEqual(parseNativeAuthCallback('trackly://auth/app?code=mock-code'), {
    path: '/app',
    code: 'mock-code',
    accessToken: undefined,
    refreshToken: undefined,
    tokenHash: undefined,
    otpType: undefined,
    recovery: false,
  });
  const recovery = parseNativeAuthCallback(
    'trackly://auth/reset-password#access_token=mock-access&refresh_token=mock-refresh&type=recovery',
  );
  assert.equal(recovery.path, '/reset-password');
  assert.equal(recovery.recovery, true);
  assert.equal(recovery.accessToken, 'mock-access');
});

test('native callback parser rejects unsupported links without leaking credentials', () => {
  for (const value of [
    'https://example.test/auth/app?code=mock-code',
    'trackly://other/app?code=mock-code',
    'trackly://auth/unknown?code=mock-code',
    'trackly://auth/app',
    'trackly://auth/app?error=access_denied&error_description=mock-secret',
    'trackly://auth/app?token_hash=mock-hash&type=unsupported',
  ]) {
    assert.throws(
      () => parseNativeAuthCallback(value),
      (error) => {
        assert.doesNotMatch(error.message, /mock-secret|mock-code|mock-hash/);
        return true;
      },
    );
  }
});

test('mocked auth client completes code, token-pair, and OTP exchanges', async () => {
  const calls = [];
  const client = {
    exchangeCodeForSession: async (code) => {
      calls.push(['code', code]);
      return { data: { user }, error: null };
    },
    setSession: async (tokens) => {
      calls.push(['session', tokens]);
      return { data: { user }, error: null };
    },
    verifyOtp: async (value) => {
      calls.push(['otp', value]);
      return { data: { user }, error: null };
    },
  };
  const codeResult = await completeNativeAuthWithClient(
    'trackly://auth/app?code=mock-code',
    client,
  );
  assert.equal(codeResult.user, user);
  const sessionResult = await completeNativeAuthWithClient(
    'trackly://auth/app#access_token=mock-access&refresh_token=mock-refresh',
    client,
  );
  assert.equal(sessionResult.user, user);
  const otpResult = await completeNativeAuthWithClient(
    'trackly://auth/reset-password?token_hash=mock-hash&type=recovery',
    client,
  );
  assert.equal(otpResult.recovery, true);
  assert.deepEqual(
    calls.map(([kind]) => kind),
    ['code', 'session', 'otp'],
  );
});

test('mocked auth failures become safe retryable errors', async () => {
  const client = {
    ...successfulClient(),
    exchangeCodeForSession: async () => ({ data: { user: null }, error: new Error('mock secret') }),
  };
  await assert.rejects(
    completeNativeAuthWithClient('trackly://auth/app?code=mock-code', client),
    (error) => {
      assert.match(error.message, /invalid or expired/);
      assert.doesNotMatch(error.message, /mock secret|mock-code/);
      return true;
    },
  );
});

test('responsive contract covers every requested viewport width and touch target', () => {
  assert.deepEqual([...TARGET_PHONE_WIDTHS], [320, 360, 375, 390, 412, 430]);
  assert.deepEqual([...TARGET_VIEWPORT_WIDTHS], [320, 360, 375, 390, 393, 412, 430, 600, 768, 1024]);
  for (const width of TARGET_VIEWPORT_WIDTHS) assert.equal(isCompactCalendar(width), true);
  assert.equal(isCompactCalendar(1024), true);
  assert.equal(isCompactCalendar(1440), false);
  assert.equal(hasAccessibleTouchTarget(48), true);
  assert.equal(hasAccessibleTouchTarget(44), false);
  assert.equal(hasUnintendedOverflow(320, 320), false);
  assert.equal(hasUnintendedOverflow(321, 320), false);
  assert.equal(hasUnintendedOverflow(322, 320), true);
});

test('shared CSS has fluid breakpoints, safe areas, reduced motion, and no remote fonts', () => {
  const css = read('src/styles/index.css');
  assert.doesNotMatch(css, /fonts\.googleapis|@import\s+url/i);
  for (const breakpoint of ['1100px', '900px', '700px', '600px', '480px']) {
    assert.match(css, new RegExp(`max-width: ${breakpoint}`));
  }
  assert.match(css, /minmax\(0, 1fr\)/);
  assert.match(css, /min-height: 48px/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(css, /min-width: 720px|min-width: 630px/);
});

test('all registered routes and shared loading states remain present', () => {
  const app = read('src/App.tsx');
  for (const route of [
    '/',
    '/auth-choice',
    '/how-it-works',
    '/sign-in',
    '/sign-up',
    '/reset-password',
    '/app',
    '/tasks',
    '/habits',
    '/timetable',
    '/analytics',
    '/assistant',
    '/notes',
    '/journal',
    '/study-files',
    '/settings',
  ]) {
    assert.match(app, new RegExp(`path="${route === '/' ? '\\/' : route.replace('/', '\\/')}"`));
  }
  const feedback = read('src/components/shared/Feedback.tsx');
  for (const name of [
    'StartupScreen',
    'DashboardSkeleton',
    'TimetableSkeleton',
    'ProfileSkeleton',
    'MaterialSkeleton',
    'CloudNotice',
  ]) {
    assert.match(feedback, new RegExp(`export function ${name}`));
  }
  assert.match(read('src/contexts/CloudSync.tsx'), /retry|Retry/);
  assert.match(
    read('src/pages/StudyFiles.tsx'),
    /MaterialSkeleton|upload-progress|deleteStudyMaterial/,
  );
});

test('journal empty states use the selected mood palette', () => {
  const css = read('src/styles/index.css');
  const rule = css.match(/\.journal-full \.empty-state\s*\{([^}]*)\}/s);
  assert.ok(rule, 'Journal empty-state palette override is missing');
  assert.match(rule[1], /--t-surface: var\(--journal-surface\)/);
  assert.match(rule[1], /--t-ink: var\(--journal-ink\)/);
  assert.match(rule[1], /--t-muted: var\(--journal-muted\)/);
  assert.match(rule[1], /--t-on-primary: var\(--journal-surface\)/);
});

test('native launch and auth configuration preserve secure deep links', () => {
  const capacitor = read('capacitor.config.ts');
  const lifecycle = read('src/components/shared/NativeLifecycle.tsx');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const redirect = read('src/utils/authRedirect.ts');
  assert.match(capacitor, /launchAutoHide: false/);
  assert.match(capacitor, /androidScaleType: 'CENTER'/);
  assert.match(capacitor, /launchShowDuration: 0/);
  assert.match(lifecycle, /SplashScreen\.hide/);
  assert.match(lifecycle, /loading/);
  assert.match(manifest, /android:windowSoftInputMode="adjustResize"/);
  assert.equal((manifest.match(/android:scheme="trackly"/g) || []).length, 2);
  assert.match(manifest, /android:host="auth"/);
  assert.match(manifest, /android:host="calendar" android:path="\/callback"/);
  assert.match(read('src/components/shared/GoogleCalendarReturn.tsx'), /appUrlOpen/);
  assert.match(redirect, /NATIVE_AUTH_REDIRECT_BASE = 'trackly:\/\/auth'/);
  assert.match(redirect, /url\.protocol === 'trackly:'/);
  assert.match(read('src/components/shared/PasswordInput.tsx'), /Show|Hide/);
  assert.match(read('src/App.tsx'), /StatusBar\.setStyle/);
  assert.doesNotMatch(lifecycle, /StatusBar\.setStyle/);
});
