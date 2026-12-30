import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const bootstrap = read('public/trackly-native-platform.js');
const capacitorCore = read('node_modules/@capacitor/core/dist/index.cjs.js');

function initializeCapacitor(markers = {}) {
  const window = { ...markers, console };
  window.window = window;
  window.globalThis = window;
  const context = {
    window,
    globalThis: window,
    console,
    module: { exports: {} },
    exports: {},
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  vm.createContext(context);
  vm.runInContext(bootstrap, context);
  vm.runInContext(capacitorCore, context);
  return window;
}

test('the native bootstrap runs before the application module', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('/trackly-native-platform.js') < html.indexOf('/src/main.tsx'));
  assert.match(html, /<script src="\/trackly-native-platform\.js"><\/script>/);
});

test('a plain browser remains on the web platform', () => {
  const window = initializeCapacitor();
  assert.equal(window.Capacitor.getPlatform(), 'web');
  assert.equal(window.Capacitor.isNativePlatform(), false);
  assert.equal(window.CapacitorCustomPlatform, undefined);
});

test('the Android local-server marker initializes native before core loads', () => {
  const window = initializeCapacitor({ WEBVIEW_SERVER_URL: 'https://localhost' });
  assert.equal(window.Capacitor.getPlatform(), 'android');
  assert.equal(window.Capacitor.isNativePlatform(), true);
  assert.equal(window.CapacitorCustomPlatform.name, 'android');
});

test('an Android bridge and an iOS bridge retain their platform identities', () => {
  const android = initializeCapacitor({ androidBridge: { postMessage() {} } });
  assert.equal(android.Capacitor.getPlatform(), 'android');
  assert.equal(android.Capacitor.isNativePlatform(), true);

  const ios = initializeCapacitor({
    webkit: { messageHandlers: { bridge: { postMessage() {} } } },
  });
  assert.equal(ios.Capacitor.getPlatform(), 'ios');
  assert.equal(ios.Capacitor.isNativePlatform(), true);
});

test('an existing custom platform is not overwritten', () => {
  const window = initializeCapacitor({
    WEBVIEW_SERVER_URL: 'https://localhost',
    CapacitorCustomPlatform: { name: 'custom', plugins: {} },
  });
  assert.equal(window.Capacitor.getPlatform(), 'custom');
  assert.equal(window.CapacitorCustomPlatform.name, 'custom');
});

test('native initialization selects the app callback without changing web auth', async () => {
  const { getAuthRedirectUrlForPlatform } = await import('../src/utils/authRedirect.ts');
  const nativeWindow = initializeCapacitor({ WEBVIEW_SERVER_URL: 'https://localhost' });
  assert.equal(
    getAuthRedirectUrlForPlatform(
      nativeWindow.Capacitor.isNativePlatform(),
      'https://localhost',
      '/app',
    ),
    'trackly://auth/app',
  );

  const webWindow = initializeCapacitor();
  assert.equal(
    getAuthRedirectUrlForPlatform(
      webWindow.Capacitor.isNativePlatform(),
      'https://trackly07.netlify.app',
      '/app',
    ),
    'https://trackly07.netlify.app/app',
  );
});

test('Supabase authorize URLs preserve the exact native and web redirect targets', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const { getAuthRedirectUrlForPlatform } = await import('../src/utils/authRedirect.ts');
  const cases = [
    {
      markers: { WEBVIEW_SERVER_URL: 'https://localhost' },
      origin: 'https://localhost',
      expected: 'trackly://auth/app',
    },
    {
      markers: {},
      origin: 'https://trackly07.netlify.app',
      expected: 'https://trackly07.netlify.app/app',
    },
  ];

  for (const item of cases) {
    const window = initializeCapacitor(item.markers);
    const redirectTo = getAuthRedirectUrlForPlatform(
      window.Capacitor.isNativePlatform(),
      item.origin,
      '/app',
    );
    const client = createClient('https://test.supabase.co', 'public-test-key', {
      auth: {
        flowType: 'pkce',
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    try {
      // This method constructs the authorize URL locally; it does not contact
      // Supabase or Google. The mocked runtime supplies only the platform choice.
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      assert.equal(error, null);
      assert.ok(data.url);
      const authorize = new URL(data.url);
      assert.equal(authorize.searchParams.get('provider'), 'google');
      assert.equal(authorize.searchParams.get('redirect_to'), item.expected);
      assert.ok(authorize.searchParams.get('code_challenge'));
    } finally {
      await client.auth.stopAutoRefresh();
    }
  }
});
