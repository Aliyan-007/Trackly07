import type { AiConversation, AiMessage } from '../types/ai';

export const AI_HISTORY_KEY = 'trackly-ai-history';
export const AI_CONVERSATIONS_KEY = 'trackly-ai-conversations-v2';

export const AI_WELCOME_MESSAGE: AiMessage = {
  role: 'assistant',
  content:
    'I’m your calm study companion. I can suggest and apply changes to tasks, habits, and your timetable after you approve them.',
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const browserStorage = (): StorageLike | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

const makeId = () => {
  try {
    return (
      globalThis.crypto?.randomUUID?.() ||
      `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  } catch {
    return `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
};

const timestamp = () => new Date().toISOString();

const messagesFrom = (value: unknown): AiMessage[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const message = entry as Partial<AiMessage>;
    if (
      (message.role !== 'user' && message.role !== 'assistant') ||
      typeof message.content !== 'string'
    )
      return [];
    return [{ role: message.role, content: message.content }];
  });
};

const conversationFrom = (value: unknown): AiConversation | null => {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<AiConversation>;
  if (typeof item.id !== 'string' || typeof item.ownerId !== 'string' || !item.id || !item.ownerId)
    return null;
  const createdAt = typeof item.createdAt === 'string' ? item.createdAt : timestamp();
  const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt : createdAt;
  const messages = messagesFrom(item.messages);
  return {
    id: item.id,
    ownerId: item.ownerId,
    title:
      typeof item.title === 'string' && item.title.trim() ? item.title : titleForMessages(messages),
    messages: messages.length ? messages : [AI_WELCOME_MESSAGE],
    createdAt,
    updatedAt,
  };
};

const readAll = (storage: StorageLike | null): AiConversation[] => {
  if (!storage) return [];
  try {
    const raw = storage.getItem(AI_CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const values = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { conversations?: unknown }).conversations)
        ? (parsed as { conversations: unknown[] }).conversations
        : [];
    return values.flatMap((value) => {
      const conversation = conversationFrom(value);
      return conversation ? [conversation] : [];
    });
  } catch {
    return [];
  }
};

const writeAll = (storage: StorageLike | null, conversations: AiConversation[]) => {
  if (!storage) return false;
  try {
    storage.setItem(AI_CONVERSATIONS_KEY, JSON.stringify({ version: 2, conversations }));
    return true;
  } catch {
    // The in-memory conversation still works in storage-restricted WebViews.
    return false;
  }
};

export function titleForMessages(messages: AiMessage[]): string {
  const firstUserMessage = messages.find((message) => message.role === 'user');
  if (!firstUserMessage) return 'New conversation';
  const title = firstUserMessage.content.trim().replace(/\s+/g, ' ');
  if (!title) return 'New conversation';
  return title.length > 48 ? `${title.slice(0, 47).trimEnd()}…` : title;
}

export function createAiConversation(
  ownerId: string,
  storage?: StorageLike | null,
): AiConversation {
  const store = storage === undefined ? browserStorage() : storage;
  const now = timestamp();
  const conversation: AiConversation = {
    id: makeId(),
    ownerId,
    title: 'New conversation',
    messages: [{ ...AI_WELCOME_MESSAGE }],
    createdAt: now,
    updatedAt: now,
  };
  writeAll(store, [...readAll(store), conversation]);
  return conversation;
}

/** Load this account's chats, migrating the old single message array once. */
export function loadAiConversations(
  ownerId: string,
  storage?: StorageLike | null,
): AiConversation[] {
  const store = storage === undefined ? browserStorage() : storage;
  if (!store) return [createAiConversation(ownerId, null)];
  const all = readAll(store);
  const existing = all.filter((conversation) => conversation.ownerId === ownerId);
  let legacyRaw: string | null = null;
  try {
    legacyRaw = store.getItem(AI_HISTORY_KEY);
  } catch {
    legacyRaw = null;
  }

  if (existing.length) {
    // The old key was global; once an account has migrated records it is safe to
    // retire that ambiguous source rather than duplicating it on another login.
    if (legacyRaw !== null) {
      try {
        store.removeItem(AI_HISTORY_KEY);
      } catch {
        // Storage restrictions must not prevent the in-memory workspace.
      }
    }
    return existing;
  }

  let legacyMessages: AiMessage[] = [];
  if (legacyRaw) {
    try {
      legacyMessages = messagesFrom(JSON.parse(legacyRaw));
    } catch {
      legacyMessages = [];
    }
  }
  const now = timestamp();
  const conversation: AiConversation = {
    id: makeId(),
    ownerId,
    title: titleForMessages(legacyMessages),
    messages: legacyMessages.length ? legacyMessages : [{ ...AI_WELCOME_MESSAGE }],
    createdAt: now,
    updatedAt: now,
  };
  const next = [...all, conversation];
  writeAll(store, next);
  if (legacyRaw !== null) {
    try {
      store.removeItem(AI_HISTORY_KEY);
    } catch {
      // Keep the migrated in-memory copy if storage cannot be changed.
    }
  }
  return [conversation];
}

/** Update an existing record only; a deleted conversation is never recreated. */
export function saveAiConversation(
  ownerId: string,
  conversation: AiConversation,
  storage?: StorageLike | null,
): boolean {
  const store = storage === undefined ? browserStorage() : storage;
  const all = readAll(store);
  const index = all.findIndex((item) => item.id === conversation.id && item.ownerId === ownerId);
  if (index < 0) return false;
  const next = { ...conversation, ownerId, updatedAt: timestamp() };
  all[index] = next;
  writeAll(store, all);
  return true;
}

export function deleteAiConversation(
  ownerId: string,
  conversationId: string,
  storage?: StorageLike | null,
): AiConversation[] {
  const store = storage === undefined ? browserStorage() : storage;
  const all = readAll(store);
  const next = all.filter((item) => !(item.id === conversationId && item.ownerId === ownerId));
  writeAll(store, next);
  return next.filter((item) => item.ownerId === ownerId);
}
