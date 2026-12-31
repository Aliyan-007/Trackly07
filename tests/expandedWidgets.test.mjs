import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { quotes, quoteForDate, quoteIndexForDate } from '../src/utils/quotes.ts';
import { buildDailyQuoteSnapshot } from '../src/utils/dailyQuoteProjection.ts';
import {
  buildReminderPayload,
} from '../src/services/notificationProjection.ts';
import { defaultNotificationPreferences } from '../src/utils/preferenceDefaults.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ownerId = '123e4567-e89b-42d3-a456-426614174000';
const now = new Date(2026, 11, 28, 12, 0, 0);

const task = (id, due, priority = 'medium') => ({
  id,
  title: `Task ${id}`,
  subject: 'Science',
  due,
  priority,
  status: 'todo',
  tags: [],
  createdAt: now.toISOString(),
});
const habit = {
  id: 'habit-1',
  name: 'Read',
  icon: 'BookOpen',
  color: '#7c6ee6',
  target: 1,
  completed: [],
  createdAt: now.toISOString(),
};

test('the web and Android quote fallback use the same canonical collection', () => {
  const canonical = JSON.parse(read('shared/quotes.json'));
  assert.deepEqual(
    quotes.map(([text, author]) => ({ text, author })),
    canonical.quotes,
  );
  const date = new Date(2026, 0, 1, 12);
  assert.equal(quoteForDate(date), quotes[quoteIndexForDate(date)]);
  assert.ok(quotes.some(([text, author]) => text === quoteForDate(date)[0] && author === quoteForDate(date)[1]));
});

test('Daily Quote projection is public, allow-listed, and empty when disabled', () => {
  const quote = quotes[0];
  const enabled = buildDailyQuoteSnapshot({
    quote,
    index: 0,
    enabled: true,
    theme: 'dark',
    now,
    stale: true,
  });
  assert.equal(enabled.ownerId, undefined);
  assert.equal(enabled.text, quote[0]);
  assert.equal(enabled.author, quote[1]);
  assert.equal(enabled.stale, true);
  const disabled = buildDailyQuoteSnapshot({
    quote,
    index: 0,
    enabled: false,
    theme: 'light',
    now,
  });
  assert.equal(disabled.text, '');
  assert.equal(disabled.author, '');
  assert.equal(disabled.stale, true);
  assert.doesNotMatch(JSON.stringify(disabled), /access_token|refresh_token|ownerId/);
});

test('overdue and important task controls are independent and deduplicated', () => {
  const preferences = {
    ...defaultNotificationPreferences,
    enabled: true,
    taskReminders: true,
    overdueReminders: true,
    importantTaskReminders: true,
    habitReminders: false,
    calendarReminders: false,
    dailyTaskSummary: false,
    dailyHabitSummary: false,
    dailyGeneralSummary: false,
  };
  const payload = buildReminderPayload({
    ownerId,
    tasks: [task('old', '2026-12-27'), task('high', '2026-12-29', 'high'), task('normal', '2026-12-30')],
    habits: [],
    preferences,
    now,
  });
  const overdue = payload.reminders.find((item) => item.overdue);
  assert.equal(overdue.title, 'Overdue: Task old');
  assert.equal(overdue.category, 'tasks');
  const important = payload.reminders.filter((item) => item.title.startsWith('Important deadline:'));
  assert.equal(important.length, 1);
  assert.equal(important[0].id.includes('high'), true);
  assert.equal(payload.reminders.filter((item) => item.id.includes('high')).length, 1);

  const withoutOptionalTasks = buildReminderPayload({
    ownerId,
    tasks: [task('old', '2026-12-27'), task('high', '2026-12-29', 'high')],
    habits: [],
    preferences: {
      ...preferences,
      taskReminders: false,
      overdueReminders: false,
      importantTaskReminders: false,
    },
    now,
  });
  assert.equal(withoutOptionalTasks.reminders.length, 0);
});

test('task and habit summaries retain their own native categories', () => {
  const payload = buildReminderPayload({
    ownerId,
    tasks: [task('today', '2026-12-28')],
    habits: [habit],
    preferences: {
      ...defaultNotificationPreferences,
      enabled: true,
      taskReminders: false,
      overdueReminders: false,
      importantTaskReminders: false,
      habitReminders: false,
      calendarReminders: false,
      dailyTaskSummary: true,
      dailyHabitSummary: true,
      dailyGeneralSummary: true,
    },
    now,
  });
  const summaries = payload.reminders.filter((item) => item.source === 'summary');
  assert.deepEqual(summaries.map((item) => item.category).sort(), ['general', 'habits', 'tasks']);
  assert.ok(summaries.every((item) => item.route === '/app'));
});

test('five native providers and quote scheduling are declared without exact alarms', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /DailyQuoteWidgetProvider/);
  assert.match(manifest, /TracklyQuoteRefreshReceiver/);
  assert.match(manifest, /TracklyQuoteRestoreReceiver/);
  const renderer = read('android/app/src/main/java/app/trackly/android/widgets/WidgetRenderer.java');
  assert.match(renderer, /RemoteViews/);
  assert.match(renderer, /bindQuote/);
  const scheduler = read('android/app/src/main/java/app/trackly/android/widgets/DailyQuoteScheduler.java');
  assert.match(scheduler, /setWindow/);
  assert.doesNotMatch(scheduler, /setExact|SCHEDULE_EXACT_ALARM/);
  const provider = read('android/app/src/main/java/app/trackly/android/widgets/DailyQuoteWidgetProvider.java');
  assert.match(provider, /DailyQuoteScheduler\.manualRefresh/);
  const plugin = read('android/app/src/main/java/app/trackly/android/widgets/TracklyWidgetsPlugin.java');
  assert.match(plugin, /DailyQuoteScheduler\.schedule/);
  assert.match(plugin, /DailyQuoteScheduler\.cancel/);
  assert.match(scheduler, /DailyQuote\.nextFromAsset/);
});

test('Calendar connection announcements contain only connection state', () => {
  const source = read('src/services/googleCalendar.ts');
  assert.match(source, /GOOGLE_CALENDAR_CONNECTION_EVENT/);
  assert.match(source, /const detail: GoogleCalendarConnection = \{ connected/);
  assert.doesNotMatch(source, /detail[^\n]*(access_token|refresh_token|calendarId)/);
  assert.match(source, /export function isGoogleCalendarAuthorizationFailure/);
  assert.match(source, /message\.includes\('revoked'\)/);
  const widgetSync = read('src/components/shared/WidgetSync.tsx');
  assert.match(widgetSync, /isGoogleCalendarAuthorizationFailure\(cause\)/);
});
