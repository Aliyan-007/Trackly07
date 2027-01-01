import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.TRACKLY_ORIGIN || 'http://127.0.0.1:4173';
const out = '.browser-artifacts/expanded-request';
await fs.mkdir(out, { recursive: true });
const resultsPath = `${out}/results.json`;
const results = { origin, screenshots: [], styles: {}, errors: [] };
const config = `globalThis.__TRACKLY_PUBLIC_CONFIG__ = ${JSON.stringify({
  VITE_SUPABASE_URL: '',
  VITE_SUPABASE_ANON_KEY: '',
  VITE_NETLIFY_SITE_URL: '',
})};\n`;
const saveResults = () => fs.writeFile(resultsPath, JSON.stringify(results, null, 2));
await saveResults();
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('pageerror', (error) => results.errors.push({ name: 'page', message: error.message }));
await page.route('**/*', async (route) => {
  const url = route.request().url();
  if (url.includes('/trackly-public-config.js')) {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: config });
    return;
  }
  if (url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:')) {
    await route.continue();
    return;
  }
  await route.abort();
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async () => {
  // A route may legitimately render a sign-in or landing surface instead of a
  // workspace page. Wait for startup to finish, but still capture that surface.
  await page
    .waitForFunction(() => !document.querySelector('.startup-screen, .cold-start-gate'), null, {
      timeout: 15000,
    })
    .catch(() => undefined);
  await sleep(500);
};
const goto = async (route) => {
  let lastError;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 15000 });
      return;
    } catch (error) {
      lastError = error;
      await sleep(500);
    }
  }
  throw lastError;
};
const capture = async (name, route, width, height, fullPage = false, section) => {
  try {
    await page.setViewportSize({ width, height });
    await goto(route);
    await settle();
    if (section) {
      await page.evaluate((text) => {
        const heading = [...document.querySelectorAll('h2')].find((item) => item.textContent?.includes(text));
        heading?.scrollIntoView({ block: 'start', behavior: 'auto' });
      }, section);
      await sleep(150);
    }
    const path = `${out}/${name}.png`;
    await page.screenshot({ path, fullPage });
    const pageState = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      heading: document.querySelector('h1')?.textContent?.trim() || '',
      text: document.body.innerText.slice(0, 500),
    }));
    results.screenshots.push({ name, route, width, height, fullPage, path, ...pageState });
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
        };
      };
      return { google: style('.google-sign-in-button'), add: style('.action-menu-trigger, .btn-add') };
    });
  } catch (error) {
    results.errors.push({ name, message: error instanceof Error ? error.message : String(error) });
  } finally {
    await saveResults();
  }
};
try {
  await capture('mobile-settings-widgets', '/settings', 390, 844, false, 'Home screen widgets');
  await capture('mobile-settings-notifications', '/settings', 390, 844, false, 'Android notifications');
  await capture('desktop-settings', '/settings', 1440, 900, true);
  await capture('mobile-tasks-add', '/tasks', 390, 844);
  await capture('mobile-google-sign-in', '/sign-in', 390, 844);
} finally {
  await saveResults();
  await browser.close();
}
if (results.screenshots.length === 0) {
  throw new Error(`No screenshots captured: ${JSON.stringify(results.errors)}`);
}
console.log(JSON.stringify(results, null, 2));
