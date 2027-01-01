import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseTimetableText } from '../src/utils/timetableImport.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('local timetable extraction preserves schedules and skips document headings', () => {
  const drafts = parseTimetableText(
    [
      'Trackly University',
      'Fall 2026 Timetable',
      'Subject Day Start Time End Time Location Teacher Semester',
      'Advanced Data Structures Monday 09:00 10:30 Hall C Dr. Ada Smith Fall 2026',
      'Linear Algebra Friday 10:00 11:00 Room 8 Dr. Nina Cole Semester: Spring 2027 Start Date: 2027-01-18 End Date: 2027-05-14',
    ].join('\n'),
    'university.pdf',
  );
  assert.equal(drafts.length, 2);
  assert.deepEqual(
    drafts.map(({ subject, day, start, end, location, teacher, semester }) => ({ subject, day, start, end, location, teacher, semester })),
    [
      { subject: 'Advanced Data Structures', day: 1, start: '09:00', end: '10:30', location: 'Hall C', teacher: 'Dr. Ada Smith', semester: 'Fall 2026' },
      { subject: 'Linear Algebra', day: 5, start: '10:00', end: '11:00', location: '8', teacher: 'Dr. Nina Cole', semester: 'Spring 2027' },
    ],
  );
  assert.equal(drafts[0].recurrence, 'weekly');
  assert.equal(drafts[1].recurrenceStart, '2027-01-18');
  assert.equal(drafts[1].recurrenceEnd, '2027-05-14');
  assert.ok(drafts.every((draft) => draft.issues.length === 0));
});

test('wrapped PDF and OCR metadata stays attached to the class row', () => {
  const wrapped = [
    'Subject Day Start Time End Time Location Teacher Semester',
    'Advanced Data Structures Monday 09:00 10:30 Hall C Dr. Ada Smith',
    'Fall 2026',
    'Linear Algebra Friday 10:00 11:00 Room 8 Dr. Nina Cole Semester:',
    'Spring 2027 Start Date: 2027-',
    '01-18 End Date: 2027-05-14',
  ].join('\n');
  const drafts = parseTimetableText(wrapped, 'wrapped.pdf');
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].semester, 'Fall 2026');
  assert.equal(drafts[0].teacher, 'Dr. Ada Smith');
  assert.equal(drafts[1].semester, 'Spring 2027');
  assert.equal(drafts[1].recurrenceStart, '2027-01-18');
  assert.equal(drafts[1].recurrenceEnd, '2027-05-14');
  assert.ok(drafts.every((draft) => draft.issues.length === 0));
});

test('OCR language assets use the Android-compatible uncompressed path', () => {
  const parser = read('src/services/timetableFileParser.ts');
  assert.match(parser, /gzip: false/);
  assert.match(parser, /langPath: '\/ocr\/tessdata'/);
  assert.ok(existsSync(new URL('../public/ocr/tessdata/eng.traineddata', import.meta.url)));
});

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

test('Pearl and Midnight tokens have one global semantic source', () => {
  const tokens = read('src/styles/tokens.css');
  const globalCss = read('src/styles/index.css');
  for (const [token, value] of [
    ['--pearl-bg', '#f7f7f4'],
    ['--pearl-surface', '#ffffff'],
    ['--pearl-ink', '#17181a'],
    ['--pearl-muted', '#62666d'],
    ['--pearl-border', '#e5e5e0'],
    ['--midnight-bg', '#101216'],
    ['--midnight-surface', '#191c22'],
    ['--midnight-ink', '#f3f4f6'],
    ['--midnight-muted', '#a8adb8'],
    ['--midnight-border', '#2d313a'],
    ['--warm-orange', '#b94f1d'],
    ['--sage', '#65866c'],
    ['--calm-blue', '#527da8'],
    ['--muted-red', '#a84e4e'],
  ]) {
    assert.match(tokens, new RegExp(`${token}: ${value}`));
  }
  assert.match(tokens, /html\[data-theme='midnight'\]/);
  assert.match(tokens, /html\[data-theme='pearl'\]/);
  assert.doesNotMatch(globalCss, /html\[data-theme='dark'\]\s*\{\s*--t-bg/);
  assert.match(read('src/main.tsx'), /import '\.\/styles\/tokens\.css'/);
  assert.match(read('src/main.tsx'), /import '\.\/styles\/design-system\.css'/);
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
  assert.match(capacitor, /backgroundColor: '#101216'/);
  assert.match(capacitor, /androidSplashResourceName: 'splash_black'/);
  assert.match(colors, /name="trackly_startup_background">#101216/);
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
