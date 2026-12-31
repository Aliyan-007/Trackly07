import { requestAI } from '../services/ai';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { useAuth } from '../contexts/AuthContext';
import { SkeletonBlock } from '../components/shared/Feedback';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Plus, RefreshCw, Trash2, MessageSquare } from '../components/shared/Icons';
import { localDate } from '../utils/date';
import { parseWorkspaceAI, type WorkspaceSuggestion } from '../utils/aiChanges';
import type { AiConversation, AiMessage } from '../types/ai';
import {
  createAiConversation,
  deleteAiConversation,
  loadAiConversations,
  saveAiConversation,
  titleForMessages,
} from '../services/aiConversations';

const historyDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export function Assistant() {
  const store = useTracklyStore();
  const { user } = useAuth();
  const ownerId = user?.id || 'demo';
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [changesByConversation, setChangesByConversation] = useState<
    Record<string, WorkspaceSuggestion[]>
  >({});
  const [deleting, setDeleting] = useState<AiConversation | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const conversationsRef = useRef<AiConversation[]>([]);
  const scrollPositionRef = useRef({ id: null as string | null, count: 0 });

  const commitConversations = (next: AiConversation[]) => {
    conversationsRef.current = next;
    setConversations(next);
  };

  useEffect(() => {
    let live = true;
    setHistoryLoading(true);
    const loaded = loadAiConversations(ownerId);
    if (!live) return;
    commitConversations(loaded);
    setActiveId((current) =>
      current && loaded.some((conversation) => conversation.id === current)
        ? current
        : loaded[0]?.id || null,
    );
    setDrafts({});
    setPendingIds(new Set());
    setErrors({});
    setChangesByConversation({});
    setHistoryLoading(false);
    return () => {
      live = false;
    };
  }, [ownerId]);

  const active =
    conversations.find(
      (conversation) => conversation.id === activeId && conversation.ownerId === ownerId,
    ) || null;
  const input = activeId ? drafts[activeId] || '' : '';
  const loading = activeId !== null && pendingIds.has(activeId);
  const error = activeId ? errors[activeId] || '' : '';
  const changes = activeId ? changesByConversation[activeId] || [] : [];

  useEffect(() => {
    const panel = scrollRef.current;
    if (!panel || !active) return;
    const previous = scrollPositionRef.current;
    const conversationChanged = previous.id !== active.id;
    const messageAdded = active.messages.length > previous.count;
    if (conversationChanged) panel.scrollTop = 0;
    else if (messageAdded || loading || error) panel.scrollTop = panel.scrollHeight;
    scrollPositionRef.current = { id: active.id, count: active.messages.length };
  }, [active?.id, active?.messages.length, loading, error]);

  const context = useMemo(
    () => ({
      tasks: store.tasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        due: task.due,
      })),
      habits: store.habits.map((habit) => ({
        id: habit.id,
        name: habit.name,
        completedToday: habit.completed.includes(localDate()),
      })),
      schedule: store.schedule,
    }),
    [store.tasks, store.habits, store.schedule],
  );

  const replaceConversation = (updated: AiConversation) => {
    commitConversations(
      conversationsRef.current.map((conversation) =>
        conversation.id === updated.id && conversation.ownerId === ownerId ? updated : conversation,
      ),
    );
  };

  const run = async (conversationId: string, conversationMessages: AiMessage[]) => {
    setPendingIds((current) => new Set(current).add(conversationId));
    setErrors((current) => {
      const next = { ...current };
      delete next[conversationId];
      return next;
    });
    try {
      const body = await requestAI({
        mode: 'workspace',
        messages: conversationMessages,
        context,
      });
      const parsed = parseWorkspaceAI(body.message);
      const target = conversationsRef.current.find(
        (conversation) => conversation.id === conversationId && conversation.ownerId === ownerId,
      );
      if (target) {
        const updated: AiConversation = {
          ...target,
          messages: [...conversationMessages, { role: 'assistant', content: parsed.message }],
        };
        saveAiConversation(ownerId, updated);
        replaceConversation(updated);
        setChangesByConversation((current) => ({
          ...current,
          [conversationId]: parsed.changes,
        }));
      }
    } catch (cause) {
      setErrors((current) => ({
        ...current,
        [conversationId]:
          cause instanceof Error ? cause.message : 'AI is unavailable. Please try again.',
      }));
    } finally {
      setPendingIds((current) => {
        const next = new Set(current);
        next.delete(conversationId);
        return next;
      });
    }
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || loading || !input.trim()) return;
    const content = input.trim();
    const nextMessages: AiMessage[] = [...active.messages, { role: 'user', content }];
    const updated: AiConversation = {
      ...active,
      messages: nextMessages,
      title: active.title === 'New conversation' ? titleForMessages(nextMessages) : active.title,
    };
    saveAiConversation(ownerId, updated);
    replaceConversation(updated);
    setDrafts((current) => ({ ...current, [active.id]: '' }));
    setChangesByConversation((current) => {
      const next = { ...current };
      delete next[active.id];
      return next;
    });
    await run(active.id, nextMessages);
  };

  const newChat = () => {
    const conversation = createAiConversation(ownerId);
    commitConversations([...conversationsRef.current, conversation]);
    setActiveId(conversation.id);
    setHistoryOpen(false);
    setErrors((current) => {
      const next = { ...current };
      delete next[conversation.id];
      return next;
    });
  };

  const removeChat = () => {
    if (!deleting) return;
    const id = deleting.id;
    deleteAiConversation(ownerId, id);
    const remaining = conversationsRef.current.filter((conversation) => conversation.id !== id);
    commitConversations(remaining);
    if (remaining.length) {
      setActiveId((current) =>
        current === id
          ? [...remaining].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0].id
          : current,
      );
    } else {
      setActiveId(null);
    }
    setPendingIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setErrors((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setChangesByConversation((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setDeleting(null);
  };

  const apply = () => {
    if (!active) return;
    changes.forEach((change) => {
      if (change.type === 'complete_task' && change.id)
        store.updateTask(change.id, { status: 'done' });
      if (change.type === 'toggle_habit' && change.id) store.toggleHabit(change.id);
      if (change.type === 'add_schedule' && change.title && change.start && change.end)
        store.addSchedule({
          title: change.title,
          day: change.day ?? 1,
          start: change.start,
          end: change.end,
          kind: 'study',
          color: change.color,
          location: 'AI planned',
        });
    });
    setChangesByConversation((current) => {
      const next = { ...current };
      delete next[active.id];
      return next;
    });
  };

  const sortedConversations = [...conversations].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );

  return (
    <Page title="Study companion" eyebrow="Thoughtful help, with your approval" className="ai-page">
      {historyLoading ? (
        <div className="card ai-window ai-history-loading" role="status">
          <SkeletonBlock className="skeleton-title" />
          <SkeletonBlock />
          <SkeletonBlock className="skeleton-short" />
          <span className="sr-only">Loading your conversations…</span>
        </div>
      ) : (
        <div className={`ai-layout${historyOpen ? ' history-open' : ''}`}>
          <aside className="card ai-history" aria-labelledby="ai-history-title">
            <div className="ai-history-heading">
              <div>
                <span className="eyebrow">YOUR CONVERSATIONS</span>
                <h2 id="ai-history-title">History</h2>
              </div>
              <div className="ai-history-actions">
                <button
                  type="button"
                  className="btn btn-soft ai-history-close"
                  onClick={() => setHistoryOpen(false)}
                >
                  Close
                </button>
                <button type="button" className="btn btn-primary btn-add" onClick={newChat}>
                  <Plus size={16} /> New Chat
                </button>
              </div>
            </div>
            <div className="ai-history-list">
              {sortedConversations.map((conversation) => {
                const selected = conversation.id === activeId;
                return (
                  <div
                    className={`ai-history-item${selected ? ' active' : ''}`}
                    key={conversation.id}
                  >
                    <button
                      type="button"
                      className="ai-history-select"
                      aria-pressed={selected}
                      onClick={() => {
                        setActiveId(conversation.id);
                        setHistoryOpen(false);
                      }}
                    >
                      <MessageSquare size={16} aria-hidden="true" />
                      <span>
                        <b>{conversation.title}</b>
                        <small>
                          {historyDate(conversation.updatedAt)} · {conversation.messages.length}{' '}
                          messages
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ai-history-delete"
                      aria-label={`Delete chat ${conversation.title}`}
                      title="Delete chat"
                      onClick={() => setDeleting(conversation)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
              {!sortedConversations.length && (
                <p className="muted ai-history-empty">No conversations yet. Start a new chat.</p>
              )}
            </div>
          </aside>

          <section className="card ai-window" aria-label="AI conversation">
            <header>
              <div>
                <b>{active?.title || 'Trackly AI'}</b>
                <span className="muted">
                  {active
                    ? 'Saved on this device · your workspace stays private'
                    : 'Start a conversation with your study companion'}
                </span>
              </div>
              <div className="ai-window-actions">
                <button
                  type="button"
                  className="btn btn-soft ai-history-toggle"
                  aria-expanded={historyOpen}
                  onClick={() => setHistoryOpen((current) => !current)}
                >
                  <MessageSquare size={16} /> History
                </button>
                {active && (
                  <button
                    type="button"
                    className="btn btn-soft ai-delete-chat"
                    aria-label="Delete Chat"
                    title="Delete Chat"
                    onClick={() => setDeleting(active)}
                  >
                    <Trash2 size={16} /> Delete Chat
                  </button>
                )}
              </div>
            </header>
            <div
              className="ai-scroll"
              ref={scrollRef}
              role="log"
              aria-live="polite"
              aria-busy={loading}
            >
              {active?.messages.map((message, index) => (
                <div key={`${index}-${message.role}`} className={'ai-message ' + message.role}>
                  {message.content}
                </div>
              ))}
              {!active && (
                <div className="ai-empty-state">
                  <MessageSquare size={24} aria-hidden="true" />
                  <h2 className="serif">A fresh page for your ideas.</h2>
                  <p className="muted">Start a new chat to ask for a plan or a little clarity.</p>
                  <button type="button" className="btn btn-primary btn-add" onClick={newChat}>
                    <Plus size={16} /> New Chat
                  </button>
                </div>
              )}
              {loading && (
                <div className="ai-loading" role="status">
                  <SkeletonBlock className="skeleton-title" />
                  <SkeletonBlock />
                  <SkeletonBlock className="skeleton-short" />
                  <span className="sr-only">Trackly AI is thinking…</span>
                </div>
              )}
            </div>
            {error && (
              <div className="inline-error" role="alert">
                <span>{error}</span>
                <button
                  type="button"
                  className="btn btn-soft"
                  disabled={loading || !active}
                  onClick={() => active && void run(active.id, active.messages)}
                >
                  <RefreshCw size={16} /> Retry
                </button>
              </div>
            )}
            {changes.length > 0 && (
              <div className="ai-changes">
                <b>Proposed changes</b>
                {changes.map((change, index) => (
                  <span key={index}>
                    {change.type.split('_').join(' ')}{' '}
                    {change.type === 'add_schedule' ? change.title : change.id}
                  </span>
                ))}
                <button type="button" className="btn btn-primary" onClick={apply}>
                  Apply changes
                </button>
              </div>
            )}
            <form onSubmit={(event) => void send(event)} className="ai-composer">
              <label className="sr-only" htmlFor="ai-message">
                Message Trackly AI
              </label>
              <textarea
                id="ai-message"
                className="input"
                rows={1}
                value={input}
                disabled={!active || loading}
                onChange={(event) => {
                  if (!activeId) return;
                  setDrafts((current) => ({ ...current, [activeId]: event.target.value }));
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={active ? 'Ask Trackly AI…' : 'Start a new chat…'}
              />
              <button
                className="btn btn-primary"
                type="submit"
                disabled={!active || loading || !input.trim()}
              >
                {loading ? 'Thinking…' : 'Send'}
              </button>
            </form>
          </section>
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this chat?"
          description={`“${deleting.title}” and its ${deleting.messages.length} messages will be permanently removed from this device. Your tasks, habits, and timetable will not change.`}
          confirmLabel="Delete chat"
          cancelLabel="Keep chat"
          onCancel={() => setDeleting(null)}
          onConfirm={removeChat}
        />
      )}
    </Page>
  );
}
