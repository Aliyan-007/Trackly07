import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.env.TRACKLY_ORIGIN || 'http://127.0.0.1:4173';
const out = '.browser-artifacts/expanded-request';
await fs.mkdir(out, { recursive: true });
const config = `globalThis.__TRACKLY_PUBLIC_CONFIG__ = ${JSON.stringify({
  VITE_SUPABASE_URL: '',
  VITE_SUPABASE_ANON_KEY: '',
  VITE_NETLIFY_SITE_URL: '',
})};\n`;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const errors = [];
const screenshots = [];
const styles = {};
page.on('pageerror', (error) => errors.push(error.message));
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
  await page.waitForFunction(
    () =>
      !document.querySelector(
        '.startup-screen, .cold-start-gate, .app-loading, .skeleton-page, .skeleton-list, .ai-history-loading',
      ) && document.querySelector('.page-content, .auth-page, .landing-page'),
    null,
    { timeout: 20000 },
  );
  await sleep(300);
};
const goto = async (route) => {
  let lastError;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      await page.goto(origin + route, { waitUntil: 'domcontentloaded', timeout: 30000 });
      return;
    } catch (error) {
      lastError = error;
      await sleep(500);
    }
  }
  throw lastError;
};
const capture = async (name, route, width, height, fullPage = false, section) => {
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
  screenshots.push({ name, route, width, height, fullPage, path });
  styles[name] = await page.evaluate(() => {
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
};
try {
  await capture('mobile-settings-widgets', '/settings', 390, 844, false, 'Home screen widgets');
  await capture('mobile-settings-notifications', '/settings', 390, 844, false, 'Android notifications');
  await capture('desktop-settings', '/settings', 1440, 900, true);
  await capture('mobile-tasks-add', '/tasks', 390, 844);
  await capture('mobile-google-sign-in', '/auth-choice', 390, 844);
  await fs.writeFile(`${out}/results.json`, JSON.stringify({ origin, screenshots, styles, errors }, null, 2));
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.ok(styles['mobile-tasks-add'].add, 'The add action was not rendered');
  assert.ok(styles['mobile-google-sign-in'].google, 'The Google button was not rendered');
  console.log(JSON.stringify({ screenshots: screenshots.length, styles, errors }, null, 2));
} finally {
  await browser.close();
}
