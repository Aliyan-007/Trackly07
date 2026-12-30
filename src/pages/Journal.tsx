import { useEffect, useState } from 'react';
import { ContextualAI } from '../components/shared/ContextualAI';
import { ActionMenu } from '../components/shared/ActionMenu';
import { MoodSelector } from '../components/journal/MoodSelector';
import { Page } from '../layouts/AppLayout';
import { Plus, Trash2, Sparkles } from '../components/shared/Icons';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/shared/Feedback';
import { useTracklyStore } from '../stores/useTracklyStore';
import type { JournalEntry } from '../types';

const storage = 'trackly-journal';
const themeStorage = 'trackly-journal-theme';
const themes = [
  'Midnight',
  'Sage',
  'Ocean',
  'Rose',
  'Lavender',
  'Sand',
  'Superhero',
  'Fairytale magic',
  'Princess',
  'Pirate adventure',
];
const slug = (value: string) => value.toLowerCase().split(' ').join('');

export function Journal() {
  const { journalEntries: entries, setJournalEntries } = useTracklyStore();
  const [active, setActive] = useState(() => entries[0]?.id || '');
  const [aiOpen, setAiOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(themeStorage) || 'Midnight');
  const [deleting, setDeleting] = useState(false);
  const entry = entries.find((item) => item.id === active);

  useEffect(() => localStorage.setItem(storage, JSON.stringify(entries)), [entries]);
  useEffect(() => localStorage.setItem(themeStorage, theme), [theme]);
  useEffect(() => {
    if (!entries.some((item) => item.id === active)) setActive(entries[0]?.id || '');
  }, [entries, active]);

  const add = () => {
    const item: JournalEntry = {
      id: crypto.randomUUID(),
      title: 'Today’s entry',
      content: '',
      mood: 'Reflective',
      date: new Date().toLocaleDateString(),
    };
    setJournalEntries([item, ...entries]);
    setActive(item.id);
  };
  const update = (patch: Partial<JournalEntry>) =>
    setJournalEntries(entries.map((item) => (item.id === active ? { ...item, ...patch } : item)));
  const remove = () => {
    const remaining = entries.filter((item) => item.id !== active);
    setJournalEntries(remaining);
    setActive(remaining[0]?.id || '');
    setDeleting(false);
  };

  return (
    <Page
      title="Journal"
      eyebrow="A private place to return to"
      actions={
        <>
          <ContextualAI
            feature="journal"
            defaultPrompt="Give me a gentle reflection prompt for today."
            open={aiOpen}
            onOpenChange={setAiOpen}
            hideTrigger
          />
          <ActionMenu
            label="Journal actions"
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
      <div className={'journal-full ' + slug(theme)}>
        <section className="journal-hero">
          <div>
            <span className="eyebrow">YOUR JOURNAL THEME</span>
            <h2 className="serif">{theme}</h2>
            <p>
              Everything in this space—writing, cards, background, and empty states—belongs to your
              chosen mood.
            </p>
          </div>
          <div className="theme-picker" aria-label="Journal themes">
            {themes.map((item) => (
              <button
                key={item}
                type="button"
                className={theme === item ? 'active' : ''}
                aria-pressed={theme === item}
                onClick={() => setTheme(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </section>
        <div className="journal-layout">
          <aside className="card journal-list" aria-label="Your journal entries">
            {entries.map((item) => (
              <button
                className={active === item.id ? 'selected' : ''}
                aria-pressed={active === item.id}
                onClick={() => setActive(item.id)}
                key={item.id}
              >
                <b>{item.title || 'Today’s entry'}</b>
                <span>
                  {item.date} · {item.mood}
                </span>
              </button>
            ))}
            {!entries.length && <p className="muted">Your private writing begins here.</p>}
          </aside>
          <section className="card journal-editor" aria-label="Journal editor">
            {entry ? (
              <>
                <label className="sr-only" htmlFor="journal-title">
                  Entry title
                </label>
                <input
                  id="journal-title"
                  className="note-title"
                  value={entry.title}
                  onChange={(event) => update({ title: event.target.value })}
                />
                <div className="editor-tools">
                  <MoodSelector value={entry.mood} onChange={(mood) => update({ mood })} />
                  <button
                    type="button"
                    className="danger"
                    onClick={() => setDeleting(true)}
                    aria-label="Delete entry"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
                <label className="sr-only" htmlFor="journal-body">
                  Journal entry
                </label>
                <textarea
                  id="journal-body"
                  className="note-body"
                  value={entry.content}
                  onChange={(event) => update({ content: event.target.value })}
                  placeholder="What is on your mind today?"
                />
              </>
            ) : (
              <EmptyState
                title="Make room for your own voice."
                description="Your journal is private, personal, and shaped by this theme."
                action="Write today"
                onAction={add}
              />
            )}
          </section>
        </div>
      </div>
      {deleting && entry && (
        <ConfirmDialog
          title="Delete this journal entry?"
          description={`“${entry.title || 'Today’s entry'}” will be permanently removed from this device.`}
          confirmLabel="Delete entry"
          cancelLabel="Keep writing"
          onCancel={() => setDeleting(false)}
          onConfirm={remove}
        />
      )}
    </Page>
  );
}
