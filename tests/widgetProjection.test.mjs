import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWidgetSnapshot } from '../src/utils/widgetProjection.ts';
import { parseWidgetDeepLink, widgetRoute } from '../src/utils/widgetDeepLink.ts';

const ownerId = '123e4567-e89b-42d3-a456-426614174000';
const now = new Date(2026, 11, 28, 12, 0, 0);
const today = '2026-12-28';
const task = (id, title, due, status = 'todo') => ({
  id,
  title,
  subject: 'Science',
  due,
  priority: 'high',
  status,
  tags: [],
  createdAt: now.toISOString(),
});
const habit = (completed) => ({
  id: 'habit-1',
  name: 'Read 20 minutes',
  icon: 'BookOpen',
  color: '#7c6ee6',
  target: 5,
  completed,
  createdAt: now.toISOString(),
});
const session = {
  id: 'session-1',
  title: 'Study group',
  day: now.getDay(),
  start: '13:00',
  end: '14:00',
  kind: 'study',
  color: '#6366f1',
  location: 'Library',
};

test('widget projection contains real task and nearby habit fields only', () => {
  const snapshot = buildWidgetSnapshot({
    ownerId,
    tasks: [
      task('task-1', 'Finish reading', today),
      task('old', 'Old done', '2026-12-01', 'done'),
      { ...task('archived', 'Hidden', today), archived: true },
    ],
    habits: [habit([today, '2026-12-27', '2026-01-01'])],
    schedule: [],
    now,
    calendar: { configured: true, connected: false },
  });
  assert.equal(snapshot.ownerId, ownerId);
  assert.equal(snapshot.date, today);
  assert.equal(snapshot.tasks.length, 2);
  assert.deepEqual(snapshot.habits[0].completedDates, ['2026-12-27', today]);
  assert.equal('completed' in snapshot.habits[0], false);
  const serialized = JSON.stringify(snapshot);
  for (const forbidden of [
    'notes',
    'journalEntries',
    'access_token',
    'refresh_token',
    'password',
  ]) {
    assert.equal(serialized.includes(forbidden), false);
  }
});

test('local and Google occurrences are deduplicated while both sources remain visible', () => {
  const start = new Date(2026, 11, 28, 13, 0, 0);
  const snapshot = buildWidgetSnapshot({
    ownerId,
    tasks: [],
    habits: [],
    schedule: [session],
    googleEvents: [
      {
        id: 'google-1',
        summary: session.title,
        start: { dateTime: start.toISOString(), timeZone: 'UTC' },
        end: { dateTime: new Date(2026, 11, 28, 14, 0, 0).toISOString(), timeZone: 'UTC' },
        location: session.location,
        status: 'confirmed',
      },
    ],
    now,
    calendar: { configured: true, connected: true },
  });
  const occurrences = snapshot.events.filter(
    (event) => event.date === today && event.title === session.title,
  );
  assert.equal(occurrences.length, 1);
  assert.equal(occurrences[0].source, 'local');
  assert.deepEqual(new Set(occurrences[0].sources), new Set(['local', 'google']));
});

test('widget category opt-outs remain effective in the projection', () => {
  const snapshot = buildWidgetSnapshot({
    ownerId,
    tasks: [task('task-1', 'Finish reading', today)],
    habits: [habit([])],
    schedule: [session],
    googleEvents: [],
    now,
    calendar: { configured: true, connected: true },
    widgetSync: { enabled: true, tasks: false, habits: false, calendar: false },
  });
  assert.equal(snapshot.syncEnabled, true);
  assert.deepEqual(snapshot.categories, { tasks: false, habits: false, calendar: false });
  assert.deepEqual(snapshot.tasks, []);
  assert.deepEqual(snapshot.habits, []);
  assert.deepEqual(snapshot.events, []);
  assert.equal(snapshot.calendar.connected, false);
});

test('all-day events and safe disconnected or expired calendar states are preserved', () => {
  const googleEvent = {
    id: 'all-day-1',
    summary: 'Campus day',
    start: { date: '2026-12-29' },
    end: { date: '2026-12-30' },
    status: 'confirmed',
  };
  const connected = buildWidgetSnapshot({
    ownerId,
    tasks: [],
    habits: [],
    schedule: [],
    googleEvents: [googleEvent],
    now,
    calendar: { configured: true, connected: true },
  });
  assert.equal(connected.events.length, 1);
  assert.equal(connected.events[0].allDay, true);
  assert.equal(connected.events[0].startLabel, 'All day');
  assert.equal(connected.events[0].source, 'google');

  for (const calendar of [
    { configured: true, connected: false },
    { configured: true, connected: true, authorizationExpired: true },
  ]) {
    const snapshot = buildWidgetSnapshot({
      ownerId,
      tasks: [],
      habits: [],
      schedule: [],
      googleEvents: [googleEvent],
      now,
      calendar,
    });
    assert.equal(snapshot.events.length, 0);
  }
});

test('widget deep links accept only the explicit credential-free contract', () => {
  assert.deepEqual(parseWidgetDeepLink('trackly://widget/tasks?task=task-1'), {
    path: '/tasks',
    taskId: 'task-1',
  });
  assert.deepEqual(parseWidgetDeepLink('trackly://widget/tasks?task=task-1&action=toggle'), {
    path: '/tasks',
    taskId: 'task-1',
    action: 'toggle',
  });
  assert.deepEqual(parseWidgetDeepLink('trackly://widget/tasks/add'), { path: '/tasks/add' });
  assert.equal(widgetRoute({ path: '/tasks/add' }), '/tasks?add=1');
  assert.deepEqual(parseWidgetDeepLink('trackly://widget/habits?habit=habit-1&action=toggle'), {
    path: '/habits',
    habitId: 'habit-1',
    action: 'toggle',
  });
  assert.deepEqual(
    parseWidgetDeepLink(
      'trackly://widget/timetable?date=2026-12-28&event=local:session-1:2026-12-28',
    ),
    { path: '/timetable', date: '2026-12-28', eventId: 'local:session-1:2026-12-28' },
  );
});

test('widget deep links reject credentials, duplicates, malformed routes, and OAuth callbacks', () => {
  const rejected = [
    'https://example.test/widget/tasks',
    'trackly://other/tasks',
    'trackly://widget/unknown',
    'trackly://widget/tasks?task=one&task=two',
    'trackly://widget/tasks?access_token=secret',
    'trackly://widget/tasks?refresh_token=secret',
    'trackly://widget/tasks?add=1&task=task-1',
    'trackly://widget/habits?habit=habit-1&action=delete',
    'trackly://widget/timetable?date=2026-02-30',
    'trackly://widget/timetable?date=2026-12-28#access_token=secret',
    'trackly://auth/app?code=secret',
    'trackly://calendar/callback?status=connected',
  ];
  for (const value of rejected) assert.equal(parseWidgetDeepLink(value), null, value);
});
