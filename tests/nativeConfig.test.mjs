import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const config = read('capacitor.config.ts');
const manifest = read('android/app/src/main/AndroidManifest.xml');
const gradle = read('android/app/build.gradle');
const activity = read('android/app/src/main/java/app/trackly/android/MainActivity.java');

test('uses a local HTTPS Capacitor shell and explicit Trackly version', () => {
  assert.match(config, /appId: 'app\.trackly\.android'/);
  assert.match(config, /webDir: 'dist'/);
  assert.match(config, /androidScheme: 'https'/);
  assert.match(config, /cleartext: false/);
  assert.match(gradle, /versionCode 1/);
  assert.match(gradle, /versionName "1\.0\.0"/);
});

test('declares auth deep links and keyboard resizing without broad storage access', () => {
  assert.match(manifest, /android:scheme="trackly"/);
  assert.match(manifest, /android:host="auth"/);
  assert.match(manifest, /android:windowSoftInputMode="adjustResize"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  for (const permission of [
    'READ_EXTERNAL_STORAGE',
    'WRITE_EXTERNAL_STORAGE',
    'MANAGE_EXTERNAL_STORAGE',
  ]) {
    assert.doesNotMatch(manifest, new RegExp(permission));
  }
});

test('keeps privileged backend configuration out of native client files', () => {
  const nativeClient = [config, manifest, activity].join('\n');
  for (const secret of [
    'SUPABASE_SERVICE_ROLE_KEY',
    'AI_API_KEY',
    'RESEND_API_KEY',
    'WELCOME_WEBHOOK_SECRET',
    'GOOGLE_CALENDAR_CLIENT_SECRET',
    'GOOGLE_CALENDAR_ENCRYPTION_KEY',
  ]) {
    assert.doesNotMatch(nativeClient, new RegExp(secret));
  }
  assert.match(activity, /setAppearanceLightNavigationBars/);
  assert.match(activity, /setNavigationBarColor/);
});
