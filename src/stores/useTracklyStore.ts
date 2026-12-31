import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Habit, JournalEntry, Note, Preferences, ScheduleItem, Task } from '../types';
import { localDate } from '../utils/date';
import {
  DEFAULT_THEME,
  defaultNotificationPreferences,
  defaultWidgetSyncPreferences,
  normalizeNotificationPreferences,
  normalizeTheme,
  normalizeWidgetSyncPreferences,
} from '../utils/preferenceDefaults';

const today = () => localDate();
const d = (n: number) => {
  const x = new Date();
  x.setDate(x.getDate() + n);
  return localDate(x);
};
function readLegacyList<T>(key: string): T[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}
let applyingRemoteHydration = false;
export const isApplyingRemoteHydration = () => applyingRemoteHydration;

const legacyNotes = readLegacyList<Note>('trackly-notes');
const legacyJournalEntries = readLegacyList<JournalEntry>('trackly-journal');
const defaultPreferences: Preferences = {
  theme: DEFAULT_THEME,
  reminders: { classes: true, tasks: true, habits: false, overdue: true },
  weekStartsMonday: true,
  widgetSync: defaultWidgetSyncPreferences,
  notifications: defaultNotificationPreferences,
};
const normalizePreferences = (value?: Partial<Preferences>): Preferences => ({
  ...defaultPreferences,
  ...value,
  theme: normalizeTheme(value?.theme),
  reminders: { ...defaultPreferences.reminders, ...(value?.reminders || {}) },
  widgetSync: normalizeWidgetSyncPreferences(value?.widgetSync),
  notifications: normalizeNotificationPreferences(value?.notifications),
});

const createSeedTasks = (): Task[] => [
  {
    id: 't1',
    title: 'Finish cognitive science reading',
    subject: 'Psychology',
    due: today(),
    priority: 'high',
    status: 'doing',
    tags: ['Reading'],
    createdAt: today(),
  },
  {
    id: 't2',
    title: 'Problem set 04',
    subject: 'Calculus',
    due: d(1),
    priority: 'high',
    status: 'todo',
    tags: ['Assignment'],
    createdAt: today(),
  },
  {
    id: 't3',
    title: 'Outline history essay',
    subject: 'History',
    due: d(3),
    priority: 'medium',
    status: 'todo',
    tags: ['Writing'],
    createdAt: today(),
  },
  {
    id: 't4',
    title: 'Review lecture notes',
    subject: 'Biology',
    due: d(-1),
    priority: 'low',
    status: 'done',
    tags: ['Revision'],
    createdAt: today(),
  },
];
const createSeedHabits = (): Habit[] => [
  {
    id: 'h1',
    name: 'Deep study',
    icon: 'BookOpen',
    color: '#6366f1',
    target: 5,
    completed: [today(), d(-1), d(-2), d(-4)],
    createdAt: today(),
  },
  {
    id: 'h2',
    name: 'Move my body',
    icon: 'Activity',
    color: '#ed7d61',
    target: 4,
    completed: [today(), d(-2), d(-3)],
    createdAt: today(),
  },
  {
    id: 'h3',
    name: 'Read 20 minutes',
    icon: 'Coffee',
    color: '#c59d5f',
    target: 6,
    completed: [d(-1), d(-2), d(-3), d(-5)],
    createdAt: today(),
  },
];
const createSeedSchedule = (): ScheduleItem[] => [
  {
    id: 's1',
    title: 'Calculus II',
    day: 1,
    start: '09:00',
    end: '10:30',
    kind: 'class',
    color: '#6366f1',
    location: 'Hall B',
  },
  {
    id: 's2',
    title: 'Psychology seminar',
    day: 1,
    start: '13:00',
    end: '14:30',
    kind: 'class',
    color: '#df7c62',
    location: 'Room 204',
  },
  {
    id: 's3',
    title: 'Library study',
    day: 2,
    start: '10:00',
    end: '12:00',
    kind: 'study',
    color: '#54a580',
    location: 'Main Library',
  },
  {
    id: 's4',
    title: 'History',
    day: 3,
    start: '11:00',
    end: '12:30',
    kind: 'class',
    color: '#c59d5f',
    location: 'Arts 12',
  },
  {
    id: 's5',
    title: 'Study group',
    day: 4,
    start: '15:00',
    end: '16:30',
    kind: 'event',
    color: '#6b8fc9',
    location: 'Café',
  },
];
type State = {
  ownerId: string;
  tasks: Task[];
  habits: Habit[];
  schedule: ScheduleItem[];
  notes: Note[];
  journalEntries: JournalEntry[];
  preferences: Preferences;
  setOwnerId: (ownerId: string) => void;
  clearWorkspace: (preservePreferences?: boolean) => void;
  setNotes: (notes: Note[]) => void;
  setJournalEntries: (entries: JournalEntry[]) => void;
  addTask: (t: Omit<Task, 'id' | 'createdAt'>) => void;
  updateTask: (id: string, p: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  addHabit: (h: Omit<Habit, 'id' | 'completed' | 'createdAt'>) => string;
  updateHabit: (id: string, p: Partial<Habit>) => void;
  toggleHabit: (id: string, date?: string) => void;
  deleteHabit: (id: string) => void;
  addSchedule: (s: Omit<ScheduleItem, 'id'>) => void;
  updateSchedule: (id: string, p: Partial<ScheduleItem>) => void;
  deleteSchedule: (id: string) => void;
  setPreferences: (p: Partial<Preferences>) => void;
  reset: () => void;
  hydrate: (
    data: Partial<
      Pick<State, 'tasks' | 'habits' | 'schedule' | 'notes' | 'journalEntries' | 'preferences'>
    >,
  ) => void;
};
export const useTracklyStore = create<State>()(
  persist(
    (set) => ({
      ownerId: 'demo',
      tasks: createSeedTasks(),
      habits: createSeedHabits(),
      schedule: createSeedSchedule(),
      notes: legacyNotes,
      journalEntries: legacyJournalEntries,
      preferences: defaultPreferences,
      setOwnerId: (ownerId) => set({ ownerId }),
      clearWorkspace: (preservePreferences = false) =>
        set((state) => ({
          tasks: [],
          habits: [],
          schedule: [],
          notes: [],
          journalEntries: [],
          // Logout is not a theme/preference reset. A new account receives safe
          // consent defaults, while the user's selected appearance survives.
          preferences: preservePreferences
            ? state.preferences
            : {
                ...defaultPreferences,
                theme: state.preferences.theme,
                widgetSync: { ...defaultWidgetSyncPreferences, enabled: false },
                notifications: { ...defaultNotificationPreferences, enabled: false },
              },
        })),
      setNotes: (notes) => set({ notes }),
      setJournalEntries: (journalEntries) => set({ journalEntries }),
      addTask: (t) =>
        set((s) => ({
          tasks: [
            ...s.tasks,
            { ...t, id: crypto.randomUUID(), createdAt: new Date().toISOString() },
          ],
        })),
      updateTask: (id, p) =>
        set((s) => ({
          tasks: s.tasks.map((task) => {
            if (task.id !== id) return task;
            const next = { ...task, ...p };
            if (p.status === 'done' && task.status !== 'done') {
              next.completedAt = new Date().toISOString();
            } else if (p.status && p.status !== 'done') {
              next.completedAt = undefined;
            }
            return next;
          }),
        })),
      deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      addHabit: (h) => {
        const id = crypto.randomUUID();
        set((s) => ({
          habits: [...s.habits, { ...h, id, completed: [], createdAt: new Date().toISOString() }],
        }));
        return id;
      },
      updateHabit: (id, p) =>
        set((s) => ({
          habits: s.habits.map((habit) => (habit.id === id ? { ...habit, ...p } : habit)),
        })),
      toggleHabit: (id, date) =>
        set((s) => {
          const day = date || localDate();
          return {
            habits: s.habits.map((habit) =>
              habit.id !== id
                ? habit
                : {
                    ...habit,
                    completed: habit.completed.includes(day)
                      ? habit.completed.filter((value) => value !== day)
                      : [...habit.completed, day],
                  },
            ),
          };
        }),
      deleteHabit: (id) => set((s) => ({ habits: s.habits.filter((h) => h.id !== id) })),
      addSchedule: (x) =>
        set((s) => ({ schedule: [...s.schedule, { ...x, id: crypto.randomUUID() }] })),
      updateSchedule: (id, p) =>
        set((s) => ({
          schedule: s.schedule.map((item) => (item.id === id ? { ...item, ...p } : item)),
        })),
      deleteSchedule: (id) =>
        set((s) => ({ schedule: s.schedule.filter((item) => item.id !== id) })),
      setPreferences: (p) =>
        set((s) => ({
          preferences: normalizePreferences({
            ...s.preferences,
            ...p,
            reminders: { ...s.preferences.reminders, ...(p.reminders || {}) },
            widgetSync: normalizeWidgetSyncPreferences({
              ...s.preferences.widgetSync,
              ...(p.widgetSync || {}),
            }),
            notifications: normalizeNotificationPreferences({
              ...s.preferences.notifications,
              ...(p.notifications || {}),
              categories: {
                ...s.preferences.notifications.categories,
                ...(p.notifications?.categories || {}),
              },
              quietHours: {
                ...s.preferences.notifications.quietHours,
                ...(p.notifications?.quietHours || {}),
              },
            }),
          }),
        })),
      reset: () =>
        set({
          tasks: createSeedTasks(),
          habits: createSeedHabits(),
          schedule: createSeedSchedule(),
        }),
      hydrate: (data) => {
        if (!data || typeof data !== 'object') return;
        applyingRemoteHydration = true;
        try {
          set((current) => ({
            ...(Array.isArray(data.tasks) ? { tasks: data.tasks } : {}),
            ...(Array.isArray(data.habits) ? { habits: data.habits } : {}),
            ...(Array.isArray(data.schedule) ? { schedule: data.schedule } : {}),
            ...(Array.isArray(data.notes) ? { notes: data.notes } : {}),
            ...(Array.isArray(data.journalEntries) ? { journalEntries: data.journalEntries } : {}),
            preferences: normalizePreferences({
              ...current.preferences,
              ...(data.preferences || {}),
              reminders: {
                ...current.preferences.reminders,
                ...(data.preferences?.reminders || {}),
              },
              widgetSync: {
                ...current.preferences.widgetSync,
                ...(data.preferences?.widgetSync || {}),
              },
              notifications: {
                ...current.preferences.notifications,
                ...(data.preferences?.notifications || {}),
                categories: {
                  ...current.preferences.notifications.categories,
                  ...(data.preferences?.notifications?.categories || {}),
                },
                quietHours: {
                  ...current.preferences.notifications.quietHours,
                  ...(data.preferences?.notifications?.quietHours || {}),
                },
              },
            }),
          }));
        } finally {
          applyingRemoteHydration = false;
        }
      },
    }),
    {
      name: 'trackly-workspace',
      partialize: (s) => ({
        ownerId: s.ownerId,
        tasks: s.tasks,
        habits: s.habits,
        schedule: s.schedule,
        notes: s.notes,
        journalEntries: s.journalEntries,
        preferences: s.preferences,
      }),
      merge: (persisted, current) => {
        const saved = (
          persisted && typeof persisted === 'object' ? persisted : {}
        ) as Partial<State>;
        return {
          ...current,
          ownerId: typeof saved.ownerId === 'string' ? saved.ownerId : current.ownerId,
          tasks: Array.isArray(saved.tasks) ? saved.tasks : current.tasks,
          habits: Array.isArray(saved.habits) ? saved.habits : current.habits,
          schedule: Array.isArray(saved.schedule) ? saved.schedule : current.schedule,
          notes: Array.isArray(saved.notes) ? saved.notes : legacyNotes,
          journalEntries: Array.isArray(saved.journalEntries)
            ? saved.journalEntries
            : legacyJournalEntries,
          preferences: normalizePreferences(saved.preferences),
        };
      },
    },
  ),
);
