import { requestAI } from '../services/ai';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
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
const safeMessages = () => {
  try {
    const x = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(x) && x.length
      ? x
      : [
          {
            role: 'assistant',
            content:
              'I’m your calm study companion. I can suggest and apply changes to tasks, habits, and your timetable after you approve them.',
          },
        ];
  } catch {
    return [
      {
        role: 'assistant',
        content: 'I’m your calm study companion. Ask me what you want to plan.',
      },
    ];
  }
};
export function Assistant() {
  const store = useTracklyStore();
  const [messages, setMessages] = useState<Message[]>(safeMessages),
    [input, setInput] = useState(''),
    [loading, setLoading] = useState(false),
    [changes, setChanges] = useState<Change[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => localStorage.setItem(key, JSON.stringify(messages)), [messages]);
  useEffect(() => {
    const panel = scrollRef.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }, [messages, loading]);
  const context = useMemo(
    () => ({
      tasks: store.tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, due: t.due })),
      habits: store.habits.map((h) => ({
        id: h.id,
        name: h.name,
        completedToday: h.completed.includes(new Date().toISOString().slice(0, 10)),
      })),
      schedule: store.schedule,
    }),
    [store.tasks, store.habits, store.schedule],
  );
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const next = [...messages, { role: 'user' as const, content: input }];
    setMessages(next);
    setInput('');
    setLoading(true);
    try {
      const body = await requestAI({ mode: 'workspace', messages: next, context });
      let parsed: { message?: string; changes?: Change[] };
      try {
        parsed = JSON.parse(body.message);
      } catch {
        parsed = { message: body.message };
      }
      setMessages([...next, { role: 'assistant', content: parsed.message || body.message }]);
      setChanges(parsed.changes || []);
    } catch (err) {
      setMessages([
        ...next,
        {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Something went wrong.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };
  const apply = () => {
    changes.forEach((c) => {
      if (c.type === 'complete_task' && c.id) store.updateTask(c.id, { status: 'done' });
      if (c.type === 'toggle_habit' && c.id) store.toggleHabit(c.id);
      if (c.type === 'add_schedule' && c.title && c.start && c.end)
        store.addSchedule({
          title: c.title,
          day: c.day ?? 1,
          start: c.start,
          end: c.end,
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
          <b>Trackly AI</b>
          <span className="muted">Your conversation is saved on this device.</span>
        </header>
        <div className="ai-scroll" ref={scrollRef} aria-live="polite" aria-busy={loading}>
          {messages.map((m, i) => (
            <div key={i} className={'ai-message ' + m.role}>
              {m.content}
            </div>
          ))}
          {loading && (
            <div className="muted" role="status">
              Thinking through it…
            </div>
          )}
        </div>
        {changes.length > 0 && (
          <div className="ai-changes">
            <b>Proposed changes</b>
            {changes.map((c, i) => (
              <span key={i}>
                {c.type.split('_').join(' ')} {c.title || c.id}
              </span>
            ))}
            <button type="button" className="btn btn-primary" onClick={apply}>
              Apply changes
            </button>
          </div>
        )}
        <form onSubmit={send}>
          <input
            className="input"
            aria-label="Message Trackly AI"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. Complete my reading task and plan study time tomorrow"
          />
          <button className="btn btn-primary" type="submit" disabled={loading || !input.trim()}>
            Send
          </button>
        </form>
      </div>
    </Page>
  );
}
