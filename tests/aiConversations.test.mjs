import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  AI_CONVERSATIONS_KEY,
  AI_HISTORY_KEY,
  createAiConversation,
  deleteAiConversation,
  loadAiConversations,
  saveAiConversation,
  titleForMessages,
} from '../src/services/aiConversations.ts';

const memoryStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    values,
  };
};

const message = (role, content) => ({ role, content });

test('legacy AI messages migrate once into a titled account conversation', () => {
  const storage = memoryStorage();
  storage.setItem(
    AI_HISTORY_KEY,
    JSON.stringify([
      message('user', '  Plan   my   week  '),
      message('assistant', 'Here is a plan.'),
    ]),
  );
  const loaded = loadAiConversations('owner-a', storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].ownerId, 'owner-a');
  assert.equal(loaded[0].title, 'Plan my week');
  assert.deepEqual(loaded[0].messages[0], message('user', '  Plan   my   week  '));
  assert.equal(storage.getItem(AI_HISTORY_KEY), null);
  assert.equal(JSON.parse(storage.getItem(AI_CONVERSATIONS_KEY)).version, 2);
  assert.equal(loadAiConversations('owner-a', storage)[0].id, loaded[0].id);
});

test('new chats and updates are isolated by owner and deletion does not recreate records', () => {
  const storage = memoryStorage();
  const first = createAiConversation('owner-a', storage);
  const second = createAiConversation('owner-b', storage);
  assert.notEqual(first.id, second.id);
  const updated = {
    ...first,
    title: titleForMessages([message('user', 'First question')]),
    messages: [message('user', 'First question'), message('assistant', 'First answer')],
  };
  assert.equal(saveAiConversation('owner-a', updated, storage), true);
  assert.equal(loadAiConversations('owner-a', storage)[0].title, 'First question');
  assert.equal(loadAiConversations('owner-b', storage)[0].id, second.id);
  const remaining = deleteAiConversation('owner-a', first.id, storage);
  assert.deepEqual(remaining, []);
  assert.equal(saveAiConversation('owner-a', updated, storage), false);
  assert.equal(loadAiConversations('owner-a', storage).length, 1);
  assert.notEqual(loadAiConversations('owner-a', storage)[0].id, first.id);
  assert.equal(loadAiConversations('owner-b', storage)[0].id, second.id);
});

test('malformed local history is ignored without throwing or leaking credentials', () => {
  const storage = memoryStorage();
  storage.setItem(AI_CONVERSATIONS_KEY, '{not json');
  storage.setItem(AI_HISTORY_KEY, '{also not json');
  const loaded = loadAiConversations('owner-a', storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].title, 'New conversation');
  assert.doesNotMatch(JSON.stringify(loaded), /not json|also not json/);
});

test('refinement stylesheet preserves tokens, touch targets, safe areas, and reduced motion', () => {
  const css = readFileSync(new URL('../src/styles/refinement.css', import.meta.url), 'utf8');
  const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
  assert.match(css, /html\[data-theme='dark'\]/);
  assert.match(tokens, /--t-display:/);
  assert.match(css, /border-radius: 16px/);
  assert.match(css, /min-height: 48px/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /ai-history-toggle/);
  assert.doesNotMatch(css, /fonts\.googleapis|@import\s+url/i);
});
