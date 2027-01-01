import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.TRACKLY_ORIGIN || 'http://127.0.0.1:4173';
const out = '.browser-artifacts/expanded-request';
await fs.mkdir(out, { recursive: true });
const resultsPath = `${out}/results.json`;
const results = {
  origin,
  evidenceType: 'rendered-web-views-not-device-or-native-launcher',
  screenshots: [],
  styles: {},
  errors: [],
};

// Workspace routes use the app's supported local-demo mode. The sign-in route
// uses a synthetic public configuration so the enabled Google button can be
// inspected without contacting Supabase or using a real credential.
const demoConfig = {
  VITE_SUPABASE_URL: '',
  VITE_SUPABASE_ANON_KEY: '',
  VITE_NETLIFY_SITE_URL: '',
};
const captureAuthConfig = {
  VITE_SUPABASE_URL: 'https://trackly-capture.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'capture-only-public-key',
  VITE_NETLIFY_SITE_URL: '',
};
const saveResults = () => fs.writeFile(resultsPath, JSON.stringify(results, null, 2));
await saveResults();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await chromium.launch({ headless: true });

const captures = [
  {
    name: 'mobile-settings-widgets',
    route: '/settings',
    width: 390,
    height: 844,
    section: 'Home screen widgets',
    expectedText: ['Home screen widgets', 'Daily Quote (Public)'],
  },
  {
    name: 'mobile-settings-notifications',
    route: '/settings',
    width: 390,
    height: 844,
    section: 'Android notifications',
    expectedText: ['Android notifications', 'Enable Reminders'],
  },
  {
    name: 'desktop-settings',
    route: '/settings',
    width: 1440,
    height: 900,
    fullPage: true,
    expectedText: ['Home screen widgets', 'Android notifications'],
  },
  {
    name: 'mobile-tasks-add',
    route: '/tasks',
    width: 390,
    height: 844,
    expectedText: ['Tasks', 'Filter tasks'],
  },
  {
    name: 'mobile-google-sign-in',
    route: '/sign-in',
    width: 390,
    height: 844,
    config: captureAuthConfig,
    expectedText: ['Welcome back.', 'Continue with Google'],
  },
];

const capture = async (spec) => {
  const {
    name,
    route: routePath,
    width,
    height,
    fullPage = false,
    section,
    config = demoConfig,
    expectedText,
  } = spec;
  let context;
  try {
    // A fresh context prevents one route's auth state or transition history
    // from affecting another capture.
    context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.on('pageerror', (error) =>
      results.errors.push({ name, message: `pageerror: ${error.message}` }),
    );
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.includes('/trackly-public-config.js')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/javascript',
          body: `globalThis.__TRACKLY_PUBLIC_CONFIG__ = ${JSON.stringify(config)};\n`,
        });
        return;
      }
      if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) {
        await route.continue();
        return;
      }
      // Capture is offline: no real auth, sync, or third-party request is made.
      await route.abort();
    });

    await page.goto(origin + routePath, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForSelector('h1', { state: 'visible', timeout: 15000 });
    // RouteTransition intentionally shows its first-visit treatment for one
    // second. Wait for the real route, not the overlay, before taking evidence.
    await sleep(1200);
    await page.waitForFunction(
      () => !document.querySelector('.startup-screen, .cold-start-gate, .route-transition'),
      null,
      { timeout: 15000 },
    );
    await page.waitForFunction(
      (texts) => texts.every((text) => document.body.innerText.includes(text)),
      expectedText,
      { timeout: 15000 },
    );
    if (section) {
      await page.evaluate((text) => {
        const heading = [...document.querySelectorAll('h2')].find((item) =>
          item.textContent?.includes(text),
        );
        heading?.scrollIntoView({ block: 'start', behavior: 'auto' });
      }, section);
      await sleep(150);
    }

    const pageState = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      heading: document.querySelector('h1')?.textContent?.trim() || '',
      text: document.body.innerText.slice(0, 1200),
      overlayVisible: Boolean(
        document.querySelector('.startup-screen, .cold-start-gate, .route-transition'),
      ),
      googleDisabled: document.querySelector('.google-sign-in-button')?.disabled ?? null,
    }));
    if (pageState.overlayVisible) throw new Error('A startup or route overlay is still visible');

    const path = `${out}/${name}.png`;
    await page.screenshot({ path, fullPage });
    results.screenshots.push({
      name,
      route: routePath,
      width,
      height,
      fullPage,
      path,
      authMode: config === captureAuthConfig ? 'capture-only-public-config' : 'local-demo',
      ...pageState,
    });
    results.styles[name] = await page.evaluate(() => {
      const style = (selector) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const computed = getComputedStyle(element);
        return {
          background: computed.backgroundColor,
          color: computed.color,
          border: computed.borderColor,
          minHeight: computed.minHeight,
          disabled: element.disabled === true,
        };
      };
      return {
        google: style('.google-sign-in-button'),
        add: style('.action-menu-trigger, .btn-add'),
      };
    });
    if (name === 'mobile-google-sign-in') {
      const google = results.styles[name].google;
      if (!google || google.disabled || pageState.googleDisabled !== false) {
        throw new Error('Google sign-in was not in its enabled capture state');
      }
      if (google.background !== 'rgb(255, 255, 255)') {
        throw new Error(`Unexpected Google button background: ${google.background}`);
      }
    }
  } catch (error) {
    results.errors.push({ name, message: error instanceof Error ? error.message : String(error) });
  } finally {
    if (context) await context.close();
    await saveResults();
  }
};

try {
  for (const spec of captures) await capture(spec);
} finally {
  await saveResults();
  await browser.close();
}

const capturedNames = new Set(results.screenshots.map((item) => item.name));
const missing = captures.filter((spec) => !capturedNames.has(spec.name)).map((spec) => spec.name);
if (results.errors.length || missing.length || results.screenshots.length !== captures.length) {
  console.error(JSON.stringify(results, null, 2));
  throw new Error(
    `Incomplete UI evidence: missing=${missing.join(',') || 'none'} errors=${results.errors.length}`,
  );
}
console.log(JSON.stringify(results, null, 2));
