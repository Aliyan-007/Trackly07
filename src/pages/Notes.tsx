import { useEffect, useState } from 'react';
import { ContextualAI } from '../components/shared/ContextualAI';
import { ActionMenu } from '../components/shared/ActionMenu';
import { Page } from '../layouts/AppLayout';
import { Plus, Trash2, Sparkles } from '../components/shared/Icons';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/shared/Feedback';
import { useTracklyStore } from '../stores/useTracklyStore';
import type { Note } from '../types';

const key = 'trackly-notes';

export function Notes() {
  const { notes, setNotes } = useTracklyStore();
  const [active, setActive] = useState(() => notes[0]?.id || '');
  const [aiOpen, setAiOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const note = notes.find((item) => item.id === active);

  // Mirror the legacy key for older installs; the workspace store is canonical.
  useEffect(() => localStorage.setItem(key, JSON.stringify(notes)), [notes]);
  useEffect(() => {
    if (!notes.some((item) => item.id === active)) setActive(notes[0]?.id || '');
  }, [notes, active]);

  const add = () => {
    const item: Note = {
      id: crypto.randomUUID(),
      title: 'Untitled note',
      content: '',
      updatedAt: new Date().toISOString(),
    };
    setNotes([item, ...notes]);
    setActive(item.id);
  };
  const update = (patch: Partial<Note>) =>
    setNotes(
      notes.map((item) =>
        item.id === active ? { ...item, ...patch, updatedAt: new Date().toISOString() } : item,
      ),
    );
  const remove = () => {
    const remaining = notes.filter((item) => item.id !== active);
    setNotes(remaining);
    setActive(remaining[0]?.id || '');
    setDeleting(false);
  };

  return (
    <Page
      title="Notes"
      eyebrow="A place for your thoughts"
      actions={
        <>
          <ContextualAI
            feature="notes"
            defaultPrompt="Help me organize and improve my notes."
            open={aiOpen}
            onOpenChange={setAiOpen}
            hideTrigger
          />
          <ActionMenu
            label="Note actions: ask AI or add"
            actions={[
              {
                id: 'ask-ai',
                label: 'Ask AI',
                icon: <Sparkles size={17} />,
                onSelect: () => setAiOpen(true),
              },
              {
                id: 'add',
                label: 'Add',
                icon: <Plus size={17} />,
                onSelect: add,
              },
            ]}
          />
        </>
      }
    >
      <div className="notes-layout">
        <aside className="notes-list card" aria-label="Your notes">
          {notes.map((item) => (
            <button
              className={'note-item ' + (active === item.id ? 'selected' : '')}
              onClick={() => setActive(item.id)}
              aria-pressed={active === item.id}
              key={item.id}
            >
              <b>{item.title || 'Untitled note'}</b>
              <span>{item.content || 'No content yet'}</span>
            </button>
          ))}
          {!notes.length && <p className="muted">Create your first note.</p>}
        </aside>
        <section className="card note-editor" aria-label="Note editor">
          {note ? (
            <>
              <label className="sr-only" htmlFor="note-title">
                Note title
              </label>
              <input
                id="note-title"
                className="note-title"
                value={note.title}
                onChange={(event) => update({ title: event.target.value })}
              />
              <div className="editor-tools">
                <button type="button" onClick={() => update({ content: note.content + '\n• ' })}>
                  • List
                </button>
                <button type="button" onClick={() => update({ content: note.content + '\n☐ ' })}>
                  ☐ Check
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => setDeleting(true)}
                  aria-label="Delete note"
                >
                  <Trash2 size={18} />
                </button>
              </div>
              <label className="sr-only" htmlFor="note-body">
                Note content
              </label>
              <textarea
                id="note-body"
                className="note-body"
                value={note.content}
                onChange={(event) => update({ content: event.target.value })}
                placeholder="Write whatever you want…"
              />
            </>
          ) : (
            <EmptyState
              title="A blank page is a good place to begin."
              description="Capture a thought, a lecture, or a next step. Your notes stay in this workspace."
              action="Create your first note"
              actionClassName="btn-add"
              onAction={add}
            />
          )}
        </section>
      </div>
      {deleting && note && (
        <ConfirmDialog
          title="Delete this note?"
          description={`“${note.title || 'Untitled note'}” will be permanently removed from this device.`}
          confirmLabel="Delete note"
          onCancel={() => setDeleting(false)}
          onConfirm={remove}
        />
      )}
    </Page>
  );
}
