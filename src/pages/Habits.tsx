import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import { ContextualAI } from '../components/shared/ContextualAI';
import { ActionMenu } from '../components/shared/ActionMenu';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { useCloudSync } from '../contexts/CloudSync';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  Plus,
  Flame,
  BookOpen,
  Droplets,
  Activity,
  Moon,
  Trash2,
  Pencil,
  Sparkles,
} from '../components/shared/Icons';
import { localDate } from '../utils/date';
import { quoteOfTheDay } from '../utils/quotes';
import type { Habit } from '../types';
import { paletteColor } from '../utils/palette';

const recentDates = () =>
  Array.from({ length: 28 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (27 - index));
    return localDate(date);
  });
const suggestions = [
  ['Deep study', 'BookOpen', '#7c6ee6'],
  ['Read 20 minutes', 'BookOpen', '#bd8b55'],
  ['Move my body', 'Activity', '#42a37b'],
  ['Drink water', 'Droplets', '#4f91d0'],
  ['Sleep on time', 'Moon', '#896ac3'],
] as const;

const addHour = (value: string) => {
  const [hours, minutes] = value.split(':').map(Number);
  const total = Math.min(hours * 60 + minutes + 60, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

const currentStreak = (completed: string[]) => {
  const values = new Set(completed);
  const cursor = new Date();
  let count = 0;
  while (values.has(localDate(cursor))) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
};

export function Habits() {
  const { habits, toggleHabit, addHabit, updateHabit, addSchedule, deleteHabit } =
    useTracklyStore();
  const { status: cloudStatus } = useCloudSync();
  const [, navigate] = useLocation();
  const search = useSearch();
  const handledWidgetSearch = useRef('');
  const [adding, setAdding] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [editing, setEditing] = useState<Habit | null>(null);
  const [name, setName] = useState('');
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#7c6ee6');
  const [editTarget, setEditTarget] = useState(5);
  const [scheduleIt, setScheduleIt] = useState(false);
  const [day, setDay] = useState(1);
  const [start, setStart] = useState('18:00');
  const [deleting, setDeleting] = useState<Pick<Habit, 'id' | 'name'> | null>(null);

  useEffect(() => {
    if (!search || handledWidgetSearch.current === search) return;
    const params = new URLSearchParams(search);
    const habitId = params.get('habit');
    if (!habitId) return;
    if (cloudStatus === 'idle' || cloudStatus === 'loading') return;
    handledWidgetSearch.current = search;
    const habit = habits.find((item) => item.id === habitId);
    if (habit && params.get('action') === 'toggle') {
      toggleHabit(habit.id);
    } else if (habit) {
      setEditing(habit);
      setEditName(habit.name);
      setEditColor(habit.color);
      setEditTarget(habit.target);
    }
    navigate('/habits', { replace: true });
  }, [search, habits, toggleHabit, cloudStatus, navigate]);

  const today = localDate();
  const dates = recentDates();
  const quote = quoteOfTheDay();

  const addSuggestion = (habit: string, color: string) => {
    if (!habits.some((item) => item.name === habit))
      addHabit({ name: habit, icon: 'BookOpen', color, target: 5 });
  };

  return (
    <Page
      title="Habits"
      eyebrow="Consistency, not perfection"
      actions={
        <>
          <ContextualAI
            feature="habits"
            defaultPrompt="Suggest a realistic habit plan for this week."
            open={aiOpen}
            onOpenChange={setAiOpen}
            hideTrigger
          />
          <ActionMenu
            label="Habit actions: ask AI or add"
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
                onSelect: () => setAdding(true),
              },
            ]}
          />
        </>
      }
    >
      <section className="card quote-card">
        <span className="eyebrow">TODAY’S WORD</span>
        <blockquote className="serif">“{quote[0]}”</blockquote>
        <div className="muted tiny">— {quote[1]}</div>
      </section>

      <section className="starter-habits">
        <div>
          <span className="eyebrow">START SIMPLY</span>
          <h2 className="serif">Choose one promise for yourself.</h2>
          <p className="muted">
            Small routines make a more dependable week. Add only what feels realistic.
          </p>
        </div>
        <div className="suggestion-grid">
          {suggestions.map(([label, icon, color]) => {
            const Icon =
              icon === 'Droplets'
                ? Droplets
                : icon === 'Activity'
                  ? Activity
                  : icon === 'Moon'
                    ? Moon
                    : BookOpen;
            const exists = habits.some((item) => item.name === label);
            return (
              <button
                key={label}
                disabled={exists}
                onClick={() => addSuggestion(label, color)}
                className="suggestion"
              >
                <span className="suggestion-icon" style={{ background: paletteColor(color) }}>
                  <Icon size={16} />
                </span>
                <span>{label}</span>
                {exists ? <small>Added</small> : <Plus size={17} />}
              </button>
            );
          })}
        </div>
      </section>

      <div className="habit-grid">
        {habits.map((habit) => {
          const completed = habit.completed.includes(today);
          const percent = Math.round(
            (habit.completed.filter((date) => dates.includes(date)).length / dates.length) * 100,
          );
          const streak = currentStreak(habit.completed);
          return (
            <article className="card habit-card" key={habit.id}>
              <div className="habit-card-heading">
                <div>
                  <span
                    className="habit-color"
                    style={{ background: paletteColor(habit.color) }}
                    aria-hidden="true"
                  />
                  <h2>{habit.name}</h2>
                  <p className="muted">This month · {percent}% complete</p>
                </div>
                <div className="habit-card-actions">
                  <button
                    aria-label={`Edit ${habit.name}`}
                    className="icon-button"
                    onClick={() => {
                      setEditing(habit);
                      setEditName(habit.name);
                      setEditColor(habit.color);
                      setEditTarget(habit.target);
                    }}
                  >
                    <Pencil size={18} />
                  </button>
                  <button
                    aria-label={`Delete ${habit.name}`}
                    className="icon-button danger"
                    onClick={() => setDeleting({ id: habit.id, name: habit.name })}
                  >
                    <Trash2 size={18} />
                  </button>
                  <span className="habit-streak" aria-label={`${streak} day streak`}>
                    <Flame size={16} fill="currentColor" /> {streak}
                  </span>
                </div>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-label={`${habit.name} monthly progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <span style={{ width: `${percent}%`, background: paletteColor(habit.color) }} />
              </div>
              <div className="habit-days" aria-label={`Recent days for ${habit.name}`}>
                {dates.map((date) => {
                  const complete = habit.completed.includes(date);
                  const dayNumber = new Date(`${date}T00:00:00`).getDate();
                  return (
                    <button
                      key={date}
                      onClick={() => toggleHabit(habit.id, date)}
                      aria-label={`${habit.name} on ${date}${complete ? ', completed' : ''}`}
                      aria-pressed={complete}
                      title={date}
                      className="habit-day"
                      style={{
                        borderColor: complete ? paletteColor(habit.color) : undefined,
                        background: complete ? paletteColor(habit.color) : undefined,
                        color: complete ? 'var(--t-on-graphic)' : undefined,
                      }}
                    >
                      {dayNumber}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => toggleHabit(habit.id)}
                className={'btn ' + (completed ? 'btn-soft' : 'btn-primary')}
                aria-pressed={completed}
              >
                {completed ? 'Completed today' : 'Complete today'}
              </button>
            </article>
          );
        })}
      </div>
      {!habits.length && (
        <div className="card empty-state" role="status">
          <h2 className="serif">Start with one realistic routine.</h2>
          <p className="muted">Choose a suggestion above or create your own habit.</p>
        </div>
      )}

      {adding && (
        <Modal title="A new small promise" onClose={() => setAdding(false)}>
          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              const id = addHabit({
                name: name.trim(),
                icon: 'BookOpen',
                color: '#7c6ee6',
                target: 5,
              });
              if (scheduleIt)
                addSchedule({
                  title: name.trim(),
                  day,
                  start,
                  end: addHour(start),
                  kind: 'study',
                  color: '#7c6ee6',
                  location: 'Habit session',
                  linkedHabitId: id,
                });
              setAdding(false);
              setName('');
              setScheduleIt(false);
            }}
          >
            <label>
              Habit name
              <input
                className="input"
                autoFocus
                required
                placeholder="e.g. Review notes"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={scheduleIt}
                onChange={(event) => setScheduleIt(event.target.checked)}
              />
              Schedule this habit in timetable
            </label>
            {scheduleIt && (
              <div className="form-row">
                <label>
                  Day
                  <select
                    className="input"
                    value={day}
                    onChange={(event) => setDay(+event.target.value)}
                  >
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, index) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Start time
                  <input
                    className="input"
                    type="time"
                    value={start}
                    onChange={(event) => setStart(event.target.value)}
                  />
                </label>
              </div>
            )}
            <button className="btn btn-primary btn-add">Create habit</button>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal title="Edit habit" onClose={() => setEditing(null)}>
          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault();
              const nextName = editName.trim();
              if (!nextName) return;
              updateHabit(editing.id, {
                name: nextName,
                color: editColor,
                target: Math.max(1, editTarget),
              });
              setEditing(null);
            }}
          >
            <label>
              Habit name
              <input
                className="input"
                autoFocus
                required
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </label>
            <div className="form-row">
              <label>
                Color
                <input
                  className="input"
                  type="color"
                  value={editColor}
                  onChange={(event) => setEditColor(event.target.value)}
                  aria-label="Habit color"
                />
              </label>
              <label>
                Weekly target
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={7}
                  required
                  value={editTarget}
                  onChange={(event) => setEditTarget(Number(event.target.value))}
                />
              </label>
            </div>
            <button className="btn btn-primary">Save habit</button>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          description="This habit and its check-in history will be removed from this workspace."
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            deleteHabit(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </Page>
  );
}
