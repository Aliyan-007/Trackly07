import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getEventDate,
  localDate,
  sameEvent,
  weekStart,
} from '../src/utils/date.ts';

const session = (day, date) => ({ day, date, title: 'test', start: '09:00', end: '10:00' });

test('week starts honor the preference without changing calendar weekdays', () => {
  const wednesday = new Date(2024, 0, 3, 12);
  assert.equal(localDate(weekStart(wednesday, true)), '2024-01-01');
  assert.equal(localDate(weekStart(wednesday, false)), '2023-12-31');
  assert.equal(weekStart(wednesday, true).getDay(), 1);
  assert.equal(weekStart(wednesday, false).getDay(), 0);
});

test('recurring sessions stay on their actual weekday in either week layout', () => {
  const wednesday = new Date(2024, 0, 3, 12);
  const sunday = session(0);
  assert.equal(getEventDate(sunday, wednesday, true), '2024-01-07');
  assert.equal(getEventDate(sunday, wednesday, false), '2023-12-31');
  assert.equal(sameEvent(sunday, new Date(2024, 0, 7, 12)), true);
  assert.equal(sameEvent(sunday, new Date(2024, 0, 8, 12)), false);
});

test('one-off sessions retain their explicit local date', () => {
  const dated = session(1, '2024-02-29');
  assert.equal(getEventDate(dated, new Date(2024, 0, 3, 12), true), '2024-02-29');
  assert.equal(sameEvent(dated, new Date(2024, 1, 29, 12)), true);
  assert.equal(sameEvent(dated, new Date(2024, 1, 28, 12)), false);
});

test('imported recurrence ranges include their boundaries and exclude other weeks', () => {
  const weekly = { ...session(1), recurrenceStart: '2024-01-08', recurrenceEnd: '2024-01-22' };
  assert.equal(sameEvent(weekly, new Date(2024, 0, 1, 12)), false);
  assert.equal(sameEvent(weekly, new Date(2024, 0, 8, 12)), true);
  assert.equal(sameEvent(weekly, new Date(2024, 0, 15, 12)), true);
  assert.equal(sameEvent(weekly, new Date(2024, 0, 22, 12)), true);
  assert.equal(sameEvent(weekly, new Date(2024, 0, 29, 12)), false);
});

test('local date formatting uses device calendar fields rather than UTC slices', () => {
  const value = new Date(2024, 0, 2, 0, 30);
  assert.equal(localDate(value), '2024-01-02');
});
