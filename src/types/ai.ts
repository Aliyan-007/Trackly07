export type AiMessage = {
  role: 'user' | 'assistant';
  content: string;
};

/** A device-local conversation. Workspace data remains in the existing Zustand store. */
export type AiConversation = {
  id: string;
  ownerId: string;
  title: string;
  messages: AiMessage[];
  createdAt: string;
  updatedAt: string;
};
