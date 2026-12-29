import { useEffect, useState } from 'react';
import { ContextualAI } from '../components/shared/ContextualAI';
import { Page } from '../layouts/AppLayout';
import { Plus, Trash2 } from '../components/shared/Icons';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

type Entry = { id: string; title: string; content: string; mood: string; date: string };
const storage = 'trackly-journal';
const safeEntries = () => {
  try {
    const value = JSON.parse(localStorage.getItem(storage) || '[]');
    return Array.isArray(value) ? (value as Entry[]) : [];
  } catch {
    return [];
  }
};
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
  const [entries, setEntries] = useState<Entry[]>(safeEntries);
  const [active, setActive] = useState(() => entries[0]?.id || '');
  const [theme, setTheme] = useState(() => localStorage.getItem(themeStorage) || 'Midnight');
  const [deleting, setDeleting] = useState(false);
  const entry = entries.find((item) => item.id === active);
  useEffect(() => localStorage.setItem(storage, JSON.stringify(entries)), [entries]);
  useEffect(() => localStorage.setItem(themeStorage, theme), [theme]);

  const add = () => {
    const item: Entry = {
      id: crypto.randomUUID(),
      title: 'Today’s entry',
      content: '',
      mood: 'Reflective',
      date: new Date().toLocaleDateString(),
    };
    setEntries((current) => [item, ...current]);
    setActive(item.id);
  };
  const update = (patch: Partial<Entry>) =>
    setEntries((current) =>
      current.map((item) => (item.id === active ? { ...item, ...patch } : item)),
    );
  const remove = () => {
    const remaining = entries.filter((item) => item.id !== active);
    setEntries(remaining);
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
          />
          <button className="btn btn-primary" onClick={add}>
            <Plus size={17} /> New entry
          </button>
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
                  <label>
                    <span className="sr-only">Entry mood</span>
                    <select
                      value={entry.mood}
                      onChange={(event) => update({ mood: event.target.value })}
                    >
                      {['Reflective', 'Calm', 'Happy', 'Focused', 'Tired'].map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </label>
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
              <div className="empty-workspace">
                <h2 className="serif">Make room for your own voice.</h2>
                <p>Your journal is private, personal, and shaped by this theme.</p>
                <button className="btn btn-primary" onClick={add}>
                  Write today
                </button>
              </div>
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
