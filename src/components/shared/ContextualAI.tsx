import { useState } from 'react';
import { Modal } from '../ui/Modal';
import { requestAI } from '../../services/ai';
import { RefreshCw } from './Icons';

export function ContextualAI({
  feature,
  defaultPrompt,
  context,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}: {
  feature: string;
  defaultPrompt: string;
  context?: unknown;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };

  const execute = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setReply('');
    setError('');
    try {
      const result = await requestAI({
        messages: [{ role: 'user', content: prompt.trim() }],
        context: { feature, ...(context as object) },
      });
      setReply(result.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI is unavailable. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {open && (
        <Modal title={`Ask AI about ${feature}`} onClose={() => setOpen(false)}>
          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault();
              void execute();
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
          {busy && (
            <p className="muted form-status" role="status">
              Looking for a realistic plan…
            </p>
          )}
          {error && (
            <div className="inline-error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => void execute()}
                disabled={busy}
              >
                <RefreshCw size={16} /> Retry
              </button>
            </div>
          )}
          {reply && (
            <div className="ai-result" role="status">
              {reply}
            </div>
          )}
        </Modal>
      )}
      {!hideTrigger && (
        <button className="btn btn-soft" onClick={() => setOpen(true)}>
          Ask AI
        </button>
      )}
    </>
  );
}
