import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseTimetableAI, parseWorkspaceAI } from '../src/utils/aiChanges.ts';

const validSession = {
  title: 'Review notes',
  day: 1,
  start: '09:00',
  end: '10:00',
  kind: 'study',
  color: '#54a580',
};

test('timetable AI accepts only complete, chronological session suggestions', () => {
  const result = parseTimetableAI(
    JSON.stringify({ message: 'A useful plan', changes: [validSession] }),
  );
  assert.equal(result.message, 'A useful plan');
  assert.deepEqual(result.changes, [validSession]);
});

test('timetable AI rejects malformed JSON and unsafe schedule fields', () => {
  for (const value of [
    'not json',
    JSON.stringify({ message: 'bad', changes: [{ ...validSession, day: 9 }] }),
    JSON.stringify({ message: 'bad', changes: [{ ...validSession, start: '10:00', end: '09:00' }] }),
    JSON.stringify({ message: 'bad', changes: [{ ...validSession, color: 'red' }] }),
  ]) {
    assert.throws(() => parseTimetableAI(value), /invalid/);
  }
});

test('workspace AI supports plain text and validated workspace changes', () => {
  assert.deepEqual(parseWorkspaceAI('A plain answer'), {
    message: 'A plain answer',
    changes: [],
  });
  const result = parseWorkspaceAI(
    JSON.stringify({
      message: 'Apply these',
      changes: [
        { type: 'complete_task', id: 'task-1' },
        { type: 'add_schedule', title: 'Review', day: 2, start: '11:00', end: '12:00' },
      ],
    }),
  );
  assert.equal(result.changes.length, 2);
  assert.equal(result.changes[1].kind, 'study');
  assert.equal(result.changes[1].color, '#54a580');
});

test('workspace AI rejects unknown actions and malformed ids', () => {
  for (const changes of [
    [{ type: 'delete_everything', id: 'task-1' }],
    [{ type: 'complete_task', id: '' }],
    [{ type: 'add_schedule', title: 'Bad', day: 1, start: '25:00', end: '26:00' }],
  ]) {
    assert.throws(
      () => parseWorkspaceAI(JSON.stringify({ message: 'bad', changes })),
      /invalid/,
    );
  }
});
