import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Dashboard Add and Tasks share the real task form', () => {
  const dashboard = read('src/pages/Dashboard.tsx');
  const tasks = read('src/pages/Tasks.tsx');
  const form = read('src/components/tasks/TaskForm.tsx');
  assert.match(dashboard, /import \{ TaskForm \}/);
  assert.match(dashboard, /setAddOpen\(true\)/);
  assert.match(dashboard, /\{addOpen && <TaskForm/);
  assert.match(tasks, /import \{ TaskForm \}/);
  assert.match(form, /<Modal title="Add a task"/);
  assert.match(form, /add\(\{/);
  assert.match(form, /status: 'todo'/);
});

test('Dashboard widgets navigate from the card without hijacking nested controls', () => {
  const widget = read('src/components/dashboard/DashboardWidget.tsx');
  const dashboard = read('src/pages/Dashboard.tsx');
  assert.match(widget, /useLocation/);
  assert.match(widget, /role="link"/);
  assert.match(widget, /tabIndex=\{0\}/);
  assert.match(widget, /isInteractiveTarget/);
  assert.match(widget, /navigate\(href\)/);
  assert.match(widget, /event\.key === 'Enter'/);
  for (const [name, href] of [
    ['calendar', '/timetable'],
    ['tasks', '/tasks'],
    ['habits', '/habits'],
    ['insights', '/analytics'],
    ['thoughts', '/journal'],
  ]) {
    assert.match(dashboard, new RegExp(`widget="${name}"`));
    assert.match(dashboard, new RegExp(`href="${href.replace('/', '\\/')}"`));
  }
});

test('plus menu retains keyboard, outside dismissal, and reduced-motion behavior', () => {
  const menu = read('src/components/shared/ActionMenu.tsx');
  assert.match(menu, /role="menu"/);
  assert.match(menu, /role="menuitem"/);
  assert.match(menu, /event\.key === 'Escape'/);
  assert.match(menu, /event\.key !== 'ArrowDown' && event\.key !== 'ArrowUp'/);
  assert.match(menu, /document\.addEventListener\('pointerdown'/);
  assert.match(menu, /setOpen\(false\)/);
  assert.match(menu, /triggerRef\.current\?\.focus\(\)/);
  assert.doesNotMatch(menu, /closeTimerRef|setTimeout\([^)]*160/);
  assert.match(read('src/styles/refinement.css'), /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(menu, /if \(!items\.length\) return/);
});

test('Pearl and Midnight tokens have one global source and recovered values', () => {
  const tokens = read('src/styles/tokens.css');
  const globalCss = read('src/styles/index.css');
  for (const [token, value] of [
    ['--t-bg', '#fbfbfa'],
    ['--t-surface', '#ffffff'],
    ['--t-ink', '#181817'],
    ['--t-muted', '#6c6b65'],
    ['--t-border', '#e7e6e1'],
    ['--t-primary', '#171717'],
    ['--t-accent', '#ff5a1f'],
  ]) {
    assert.match(tokens, new RegExp(`${token}: ${value}`));
  }
  for (const [token, value] of [
    ['--t-bg', '#090909'],
    ['--t-surface', '#111111'],
    ['--t-ink', '#ffffff'],
    ['--t-muted', '#b1b1b1'],
    ['--t-border', '#292929'],
    ['--t-primary', '#f8f6f0'],
  ]) {
    assert.match(tokens, new RegExp(`${token}: ${value}`));
  }
  assert.doesNotMatch(globalCss, /html\[data-theme='dark'\]\s*\{\s*--t-bg/);
  assert.match(read('src/main.tsx'), /import '\.\/styles\/tokens\.css'/);
});

test('startup uses the two-stage centered indicator without delaying an available route', () => {
  const gate = read('src/components/shared/ColdStartGate.tsx');
  const feedback = read('src/components/shared/Feedback.tsx');
  const css = read('src/styles/refinement.css');
  const capacitor = read('capacitor.config.ts');
  const colors = read('android/app/src/main/res/values/colors.xml');
  assert.match(gate, /CenteredLoader/);
  assert.doesNotMatch(gate, /trackly-logo\.png/);
  assert.match(gate, /if \(!loading\) return null/);
  assert.match(feedback, /LOADER_MESSAGE_DELAY_MS = 2000/);
  assert.match(feedback, /Things are getting ready\.\.\./);
  assert.match(css, /\.centered-loader/);
  assert.match(css, /--t-startup-bg/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(capacitor, /backgroundColor: '#000000'/);
  assert.match(capacitor, /androidSplashResourceName: 'splash_black'/);
  assert.match(colors, /name="trackly_startup_background">#000000/);
});

test('Journal selected states use palette-local readable foreground and background tokens', () => {
  const index = read('src/styles/index.css');
  const refinement = read('src/styles/refinement.css');
  const selects = read('src/styles/journal-selects.css');
  assert.match(index, /color-mix\(in srgb, var\(--journal-ink\) 10%, var\(--journal-surface\)\)/);
  assert.match(index, /\.journal-full \.journal-list button\.selected span/);
  assert.match(selects, /\.journal-theme-select/);
  assert.match(selects, /\.journal-selects \.mood-select/);
  assert.match(selects, /--journal-ink/);
  assert.doesNotMatch(refinement, /\.journal-full\.midnight \.note-item\.selected/);
});

test('Journal mood selector preserves every mood and the existing entry field', () => {
  const selector = read('src/components/journal/MoodSelector.tsx');
  const journal = read('src/pages/Journal.tsx');
  assert.match(selector, /\['Reflective', 'Calm', 'Happy', 'Focused', 'Tired'\]/);
  assert.match(selector, /<select/);
  assert.match(selector, /<label[^>]+htmlFor=\{id\}/);
  assert.match(selector, /value=\{value\}/);
  assert.match(selector, /onChange=\{\(event\) => onChange\(event\.target\.value\)\}/);
  assert.doesNotMatch(selector, /aria-pressed/);
  assert.match(journal, /value=\{entry\?\.mood \|\| draftMood\}/);
  assert.match(journal, /onChange=\{changeMood\}/);
  assert.match(journal, /mood: draftMood/);
  assert.match(journal, /setJournalEntries/);
});
