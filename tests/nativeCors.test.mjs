import assert from 'node:assert/strict';
import { test } from 'node:test';
import welcome from '../netlify/functions/welcome.mjs';

test('welcome function supports only the fixed native preflight origin', async () => {
  const response = await welcome(
    new Request('https://example.netlify.app/.netlify/functions/welcome', {
      method: 'OPTIONS',
      headers: { Origin: 'https://localhost' },
    }),
  );
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://localhost');
  assert.equal(
    response.headers.get('access-control-allow-headers'),
    'Authorization, Content-Type, Accept',
  );
});
