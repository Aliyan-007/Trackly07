import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseWorkspaceAI } from '../src/utils/aiChanges.ts';
import { paletteAlpha, paletteColor } from '../src/utils/palette.ts';

test('legacy graphic colors are mapped only for presentation without changing custom colors', () => {
  assert.equal(paletteColor('#54a580'), 'var(--t-graphic-5)');
  assert.equal(paletteColor(' #6366F1 '), 'var(--t-graphic-1)');
  assert.equal(paletteColor('#123456'), '#123456');
  assert.match(paletteAlpha('#54a580'), /^color-mix\(/);
  assert.equal(paletteAlpha('#123456'), '#1234561a');
});

test('workspace AI keeps schedule colors in the persisted hex contract', () => {
  const result = parseWorkspaceAI(
    JSON.stringify({
      message: 'Apply this session',
      changes: [
        {
          type: 'add_schedule',
          title: 'Custom session',
          day: 2,
          start: '11:00',
          end: '12:00',
          color: '#123456',
        },
      ],
    }),
  );
  assert.equal(result.changes[0].color, '#123456');
});
