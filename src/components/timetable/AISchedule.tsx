import { requestAI } from '../../services/ai';
import { useState } from 'react';
import { Modal } from '../ui/Modal';
import { useTracklyStore } from '../../stores/useTracklyStore';
import { RefreshCw } from '../shared/Icons';

type Change = {
  title: string;
  day: number;
  start: string;
  end: string;
  kind: 'study' | 'class' | 'event';
  color: string;
};

export function AISchedule({ onClose }: { onClose: () => void }) {
  const { schedule, tasks, addSchedule } = useTracklyStore();
  const [prompt, setPrompt] = useState(
    'Find two realistic study sessions for my highest-priority work this week.',
  );
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [changes, setChanges] = useState<Change[]>([]);

  const ask = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setStatus('Thinking through your week…');
    setError('');
    setChanges([]);
    try {
      const data = await requestAI({
        mode: 'timetable',
        messages: [{ role: 'user', content: prompt.trim() }],
        context: { schedule, tasks: tasks.filter((task) => task.status !== 'done') },
      });
      const parsed = JSON.parse(data.message);
      setChanges(Array.isArray(parsed.changes) ? parsed.changes : []);
      setStatus(parsed.message || 'Here is a plan that fits around your week.');
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not generate a timetable suggestion.',
      );
      setStatus('');
    } finally {
      setBusy(false);
    }
  };
  const apply = () => {
    changes.forEach((change) => addSchedule(change));
    onClose();
  };
  return (
    <Modal title="Ask AI to shape your week" onClose={onClose}>
      <form
        className="stack-form"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <label>
          What should change?
          <textarea
            className="input"
            rows={4}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <button className="btn btn-primary" disabled={busy || !prompt.trim()}>
          {busy ? 'Thinking…' : 'Generate a plan'}
        </button>
      </form>
      {status && (
        <p className="muted form-status" role="status">
          {status}
        </p>
      )}
      {error && (
        <div className="inline-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-soft" onClick={() => void ask()} disabled={busy}>
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      )}
      {changes.length > 0 && (
        <div className="ai-suggestions">
          {changes.map((change, index) => (
            <div className="ai-suggestion" key={`${change.title}-${index}`}>
              <b>{change.title}</b>
              <span className="muted">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][change.day] ||
                  `Day ${change.day}`}{' '}
                · {change.start}–{change.end}
              </span>
            </div>
          ))}
          <button className="btn btn-soft" onClick={apply}>
            Add these {changes.length} sessions
          </button>
        </div>
      )}
    </Modal>
  );
}
