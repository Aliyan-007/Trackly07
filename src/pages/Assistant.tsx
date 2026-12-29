import { requestAI } from '../services/ai';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { SkeletonBlock } from '../components/shared/Feedback';
import { RefreshCw } from '../components/shared/Icons';

type Message = { role: 'user' | 'assistant'; content: string };
type Change = {
  type: 'complete_task' | 'toggle_habit' | 'add_schedule';
  id?: string;
  title?: string;
  day?: number;
  start?: string;
  end?: string;
};
const key = 'trackly-ai-history';
const initialMessage: Message = {
  role: 'assistant',
  content:
    'I’m your calm study companion. I can suggest and apply changes to tasks, habits, and your timetable after you approve them.',
};
const safeMessages = () => {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) && value.length ? (value as Message[]) : [initialMessage];
  } catch {
    return [initialMessage];
  }
};

export function Assistant() {
  const store = useTracklyStore();
  const [messages, setMessages] = useState<Message[]>(safeMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [changes, setChanges] = useState<Change[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => localStorage.setItem(key, JSON.stringify(messages)), [messages]);
  useEffect(() => {
    const panel = scrollRef.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [messages, loading, error]);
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
        completedToday: habit.completed.includes(new Date().toISOString().slice(0, 10)),
      })),
      schedule: store.schedule,
    }),
    [store.tasks, store.habits, store.schedule],
  );

  const run = async (conversation: Message[]) => {
    setLoading(true);
    setError('');
    try {
      const body = await requestAI({ mode: 'workspace', messages: conversation, context });
      let parsed: { message?: string; changes?: Change[] };
      try {
        parsed = JSON.parse(body.message);
      } catch {
        parsed = { message: body.message };
      }
      setMessages([
        ...conversation,
        { role: 'assistant', content: parsed.message || body.message },
      ]);
      setChanges(parsed.changes || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI is unavailable. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!input.trim() || loading) return;
    const next = [...messages, { role: 'user' as const, content: input.trim() }];
    setMessages(next);
    setInput('');
    setChanges([]);
    await run(next);
  };

  const apply = () => {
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
          color: '#54a580',
          location: 'AI planned',
        });
    });
    setChanges([]);
  };

  return (
    <Page title="Study companion" eyebrow="Thoughtful help, with your approval">
      <div className="card ai-window">
        <header>
          <div>
            <b>Trackly AI</b>
            <span className="muted">Your conversation is saved on this device.</span>
          </div>
          <span className="pill">Private workspace</span>
        </header>
        <div className="ai-scroll" ref={scrollRef} aria-live="polite" aria-busy={loading}>
          {messages.map((message, index) => (
            <div key={`${index}-${message.role}`} className={'ai-message ' + message.role}>
              {message.content}
            </div>
          ))}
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
              disabled={loading}
              onClick={() => void run(messages)}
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
                {change.type.split('_').join(' ')} {change.title || change.id}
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
            rows={2}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="e.g. Complete my reading task and plan study time tomorrow"
          />
          <button className="btn btn-primary" type="submit" disabled={loading || !input.trim()}>
            {loading ? 'Thinking…' : 'Send'}
          </button>
        </form>
      </div>
    </Page>
  );
}
