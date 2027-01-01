import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  buildReminderPayload,
  isQuietHours,
  reminderDeliveryDate,
} from '../src/services/notificationProjection.ts';
import {
  defaultNotificationPreferences,
  defaultWidgetSyncPreferences,
  normalizeTheme,
} from '../src/utils/preferenceDefaults.ts';
import { parseWidgetDeepLink, widgetRoute } from '../src/utils/widgetDeepLink.ts';

const ownerId = '123e4567-e89b-42d3-a456-426614174000';
const now = new Date(2026, 11, 28, 12, 0, 0);
const preferences = {
  ...defaultNotificationPreferences,
  enabled: true,
  dailyGeneralSummary: true,
};
const task = {
  id: 'task-1',
  title: 'Finish reading',
  subject: 'Science',
  due: '2026-12-28',
  priority: 'high',
  status: 'todo',
  tags: [],
  createdAt: now.toISOString(),
};
const habit = {
  id: 'habit-1',
  name: 'Read',
  icon: 'BookOpen',
  color: '#7c6ee6',
  target: 1,
  completed: [],
  createdAt: now.toISOString(),
};
const localEvent = {
  id: 'local-1',
  title: 'Study group',
  day: now.getDay(),
  start: '13:00',
  end: '14:00',
  kind: 'study',
  color: '#6366f1',
};
const googleEvent = {
  id: 'google-1',
  summary: 'Private appointment',
  description: 'must not cross the boundary',
  start: { dateTime: new Date(2026, 11, 29, 15, 30).toISOString(), timeZone: 'UTC' },
  end: { dateTime: new Date(2026, 11, 29, 16, 30).toISOString(), timeZone: 'UTC' },
  htmlLink: 'https://calendar.google.com/private',
};

test('widget and notification consent default off and invalid themes recover to Midnight', () => {
  assert.equal(defaultWidgetSyncPreferences.enabled, false);
  assert.equal(defaultNotificationPreferences.enabled, false);
  assert.equal(defaultNotificationPreferences.hideDetails, true);
  assert.equal(normalizeTheme('not-a-theme'), 'midnight');
  assert.equal(normalizeTheme('midnight'), 'midnight');
  assert.equal(normalizeTheme('pearl'), 'pearl');
  assert.equal(normalizeTheme('dark'), 'midnight');
  assert.equal(normalizeTheme('light'), 'pearl');
  assert.equal(normalizeTheme('superhero'), 'superhero');
});

test('reminder projection is owner-scoped, allow-listed, and maps both calendar sources', () => {
  const payload = buildReminderPayload({
    ownerId,
    tasks: [task],
    habits: [habit],
    events: [localEvent, googleEvent],
    preferences,
    now,
  });
  assert.equal(payload.ownerId, ownerId);
  assert.equal(payload.enabled, true);
  assert.ok(payload.reminders.some((item) => item.source === 'task'));
  assert.ok(payload.reminders.some((item) => item.source === 'habit' && item.repeat));
  const google = payload.reminders.find((item) => item.title === 'Private appointment');
  assert.equal(google.absolute, true);
  assert.equal(typeof google.startAt, 'number');
  const serialized = JSON.stringify(payload);
  for (const forbidden of [
    'description',
    'htmlLink',
    'calendarId',
    'access_token',
    'refresh_token',
    'must not cross',
  ]) {
    assert.equal(serialized.includes(forbidden), false, forbidden);
  }
  for (const item of payload.reminders) {
    assert.ok(
      item.route === '/app' ||
        item.route === '/tasks' ||
        item.route === '/habits' ||
        item.route === '/timetable',
    );
    assert.equal('start' in item, false);
    assert.equal('end' in item, false);
  }
});

test('malformed calendar entries are ignored without losing valid reminders', () => {
  const payload = buildReminderPayload({
    ownerId,
    tasks: [],
    habits: [],
    events: [null, 'bad', 42, { id: 'bad' }, { ...googleEvent, start: 'bad' }, googleEvent],
    preferences,
    now,
  });
  assert.equal(
    payload.reminders.some((item) => item.title === 'Private appointment'),
    true,
  );
});

test('disabled projections cannot retain reminders and delivery dates honor projected leads', () => {
  const disabled = buildReminderPayload({
    ownerId,
    tasks: [task],
    habits: [habit],
    events: [localEvent, googleEvent],
    preferences: { ...preferences, enabled: false },
    now,
  });
  assert.equal(disabled.enabled, false);
  assert.deepEqual(disabled.reminders, []);
  const payload = buildReminderPayload({ ownerId, tasks: [task], habits: [], preferences, now });
  const reminder = payload.reminders.find((item) => item.source === 'task');
  const delivery = reminderDeliveryDate(reminder, preferences, now);
  assert.equal(delivery.getHours(), 8);
  assert.equal(delivery.getMinutes(), 0);
});

test('quiet hours cross midnight without deferring a same-day end to tomorrow', () => {
  const quiet = { enabled: true, start: '22:00', end: '07:00' };
  assert.equal(isQuietHours({ quietHours: quiet }, new Date(2026, 11, 28, 23, 0)), true);
  assert.equal(isQuietHours({ quietHours: quiet }, new Date(2026, 11, 29, 6, 0)), true);
  assert.equal(isQuietHours({ quietHours: quiet }, new Date(2026, 11, 29, 8, 0)), false);
});

test('notification summary deep links stay credential-free and route to Dashboard', () => {
  const destination = parseWidgetDeepLink('trackly://widget/app');
  assert.deepEqual(destination, { path: '/app' });
  assert.equal(widgetRoute(destination), '/app');
  assert.equal(parseWidgetDeepLink('trackly://widget/app?task=private'), null);
});

test('Android declarations use inexact alarms and restore after boot and timezone changes', () => {
  const manifest = readFileSync(
    new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url),
    'utf8',
  );
  const scheduler = readFileSync(
    new URL(
      '../android/app/src/main/java/app/trackly/android/notifications/NotificationScheduler.java',
      import.meta.url,
    ),
    'utf8',
  );
  const plugin = readFileSync(
    new URL(
      '../android/app/src/main/java/app/trackly/android/notifications/TracklyNotificationsPlugin.java',
      import.meta.url,
    ),
    'utf8',
  );
  assert.match(manifest, /POST_NOTIFICATIONS/);
  assert.match(manifest, /RECEIVE_BOOT_COMPLETED/);
  assert.match(manifest, /TIMEZONE_CHANGED/);
  assert.match(manifest, /TracklyReminderReceiver/);
  assert.match(scheduler, /setWindow/);
  assert.doesNotMatch(scheduler, /setExact|SCHEDULE_EXACT_ALARM/);
  assert.match(plugin, /requestPermissionForAlias/);
  assert.match(plugin, /PermissionCallback/);
});
