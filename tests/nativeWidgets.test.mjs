import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const providers = [
  ['TodayTasksWidgetProvider', 'widget_today_tasks_info', 'widget_today_tasks'],
  ['UpcomingCalendarWidgetProvider', 'widget_upcoming_calendar_info', 'widget_upcoming_calendar'],
  ['HabitProgressWidgetProvider', 'widget_habit_progress_info', 'widget_habit_progress'],
  ['QuickAddTaskWidgetProvider', 'widget_quick_add_task_info', 'widget_quick_add_task'],
  ['DailyQuoteWidgetProvider', 'widget_daily_quote_info', 'widget_daily_quote'],
];
const manifest = read('android/app/src/main/AndroidManifest.xml');

test('all five native AppWidgetProvider receivers and metadata are registered', () => {
  assert.match(
    read('android/app/src/main/java/app/trackly/android/widgets/BaseWidgetProvider.java'),
    /extends AppWidgetProvider/,
  );
  assert.match(
    read('android/app/src/main/java/app/trackly/android/widgets/WidgetRenderer.java'),
    /RemoteViews/,
  );
  assert.match(
    read('android/app/src/main/java/app/trackly/android/widgets/WidgetRenderer.java'),
    /AppWidgetManager/,
  );
  for (const [provider, metadata, layout] of providers) {
    assert.match(manifest, new RegExp(`\\.widgets\\.${provider}`));
    assert.match(manifest, new RegExp(`@xml/${metadata}`));
    const infoPath = `android/app/src/main/res/xml/${metadata}.xml`;
    const layoutPath = `android/app/src/main/res/layout/${layout}.xml`;
    assert.equal(existsSync(new URL(`../${infoPath}`, import.meta.url)), true, infoPath);
    assert.equal(existsSync(new URL(`../${layoutPath}`, import.meta.url)), true, layoutPath);
    const info = read(infoPath);
    assert.match(info, /android:initialLayout=/);
    assert.match(info, /android:previewImage=/);
    assert.match(info, /android:resizeMode="horizontal\|vertical"/);
    assert.match(info, /android:updatePeriodMillis="0"/);
    assert.match(
      read(`android/app/src/main/java/app/trackly/android/widgets/${provider}.java`),
      /extends BaseWidgetProvider/,
    );
  }
});

test('widget deep links are separate from unchanged OAuth and Calendar callbacks', () => {
  for (const path of ['/tasks', '/tasks/add', '/habits', '/timetable']) {
    assert.match(manifest, new RegExp(`android:host="widget" android:path="${path}"`));
  }
  assert.match(manifest, /android:host="auth"/);
  assert.match(manifest, /android:host="calendar" android:path="\/callback"/);
  const links = read('android/app/src/main/java/app/trackly/android/widgets/WidgetLinks.java');
  assert.match(links, /FLAG_IMMUTABLE/);
  assert.match(links, /PendingIntent\.getActivity/);
  assert.match(links, /PendingIntent\.getBroadcast/);
});

test('native widget rebuilds preserve category consent and block stale opted-out intents', () => {
  const projection = read(
    'android/app/src/main/java/app/trackly/android/widgets/WidgetProjection.java',
  );
  const actions = read('android/app/src/main/java/app/trackly/android/widgets/WidgetActions.java');
  assert.match(projection, /out\.put\("syncEnabled"/);
  assert.match(projection, /sanitizeCategories/);
  assert.match(projection, /categories\.optBoolean\("habits"/);
  assert.match(actions, /consent\.optBoolean\("syncEnabled"/);
  assert.match(actions, /taskAction \? "tasks" : "habits"/);
});

test('native widget code does not contain privileged backend configuration', () => {
  const native = [
    'TracklyWidgetsPlugin.java',
    'WidgetRepository.java',
    'WidgetSession.java',
    'WidgetLinks.java',
  ]
    .map((file) => read(`android/app/src/main/java/app/trackly/android/widgets/${file}`))
    .join('\n');
  for (const forbidden of [
    'SUPABASE_SERVICE_ROLE_KEY',
    'GOOGLE_CALENDAR_CLIENT_SECRET',
    'GOOGLE_CALENDAR_ENCRYPTION_KEY',
  ]) {
    assert.doesNotMatch(native, new RegExp(forbidden));
  }
  assert.match(native, /remove\("accessToken"\)/);
  assert.match(native, /AtomicReference/);
});
