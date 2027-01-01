import type { Habit, Preferences, ScheduleItem, Task, WidgetSyncPreferences } from '../types';
import { normalizeTheme, normalizeWidgetSyncPreferences } from './preferenceDefaults.ts';
import type { GoogleCalendarEvent, GoogleCalendarStatus } from '../services/googleCalendar';
export const WIDGET_CALENDAR_DAYS = 14;
const MAX_WIDGET_TEXT = 240;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Keep this pure module directly executable by the repository's Node test
// runner. These mirror src/utils/date.ts without a runtime extensionless import.
const localDate = (value: Date): string => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const addDays = (value: Date, amount: number): Date => {
  const result = new Date(value);
  result.setDate(result.getDate() + amount);
  return result;
};
const sameEvent = (
  item: Pick<ScheduleItem, 'date' | 'day' | 'recurrenceStart' | 'recurrenceEnd'>,
  date: Date,
): boolean => {
  const key = localDate(date);
  if (item.date) return item.date === key;
  if (item.recurrenceStart && key < item.recurrenceStart) return false;
  if (item.recurrenceEnd && key > item.recurrenceEnd) return false;
  return item.day === date.getDay();
};

export type WidgetTask = {
  id: string;
  title: string;
  subject: string;
  due: string;
  priority: Task['priority'];
  status: Task['status'];
};

export type WidgetHabit = {
  id: string;
  name: string;
  completedDates: string[];
};

export type WidgetCalendarEvent = {
  id: string;
  title: string;
  date: string;
  start: string | null;
  end: string | null;
  startLabel: string;
  endLabel: string;
  dateLabel: string;
  timeZone: string;
  allDay: boolean;
  location: string;
  source: 'local' | 'google';
  sources: ('local' | 'google')[];
};

export type WidgetCalendarState = {
  configured: boolean;
  connected: boolean;
  authorizationExpired: boolean;
  unavailable: boolean;
};

export type WidgetSnapshot = {
  ownerId: string;
  date: string;
  updatedAt: string;
  theme: Preferences['theme'];
  stale: boolean;
  syncEnabled: boolean;
  categories: Pick<WidgetSyncPreferences, 'tasks' | 'habits' | 'calendar'>;
  tasks: WidgetTask[];
  habits: WidgetHabit[];
  events: WidgetCalendarEvent[];
  calendar: WidgetCalendarState;
};

export type WidgetSnapshotInput = {
  ownerId: string;
  tasks: Task[];
  habits: Habit[];
  schedule: ScheduleItem[];
  googleEvents?: GoogleCalendarEvent[];
  calendar?: Partial<GoogleCalendarStatus> & {
    authorizationExpired?: boolean;
    unavailable?: boolean;
  };
  theme?: Preferences['theme'];
  now?: Date;
  stale?: boolean;
  widgetSync?: Partial<WidgetSyncPreferences>;
};

const cleanText = (value: unknown, fallback = ''): string => {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return cleaned.slice(0, MAX_WIDGET_TEXT) || fallback;
};

const cleanId = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const id = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}$/.test(id) ? id : '';
};

const validDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  DATE_RE.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00`));

const dateLabel = (value: string): string => {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return value;
  }
};

const timeLabel = (value: Date): string => {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(value);
  } catch {
    return value.toISOString();
  }
};

const deviceTimeZone = (): string => {
  try {
    return cleanText(Intl.DateTimeFormat().resolvedOptions().timeZone, 'Local time');
  } catch {
    return 'Local time';
  }
};

const timedDate = (date: string, time: string): Date | null => {
  if (!validDate(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const result = new Date(`${date}T${time}:00`);
  return Number.isNaN(result.getTime()) ? null : result;
};

const normalize = (value: string): string =>
  value
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const eventKey = (event: WidgetCalendarEvent, startTime: number | null): string => {
  const when = event.allDay
    ? event.date
    : startTime === null
      ? event.startLabel
      : String(startTime);
  return `${normalize(event.title)}|${when}|${normalize(event.location)}`;
};

const makeLocalEvents = (
  schedule: ScheduleItem[],
  now: Date,
  today: string,
): { event: WidgetCalendarEvent; startTime: number | null }[] => {
  const result: { event: WidgetCalendarEvent; startTime: number | null }[] = [];
  const zone = deviceTimeZone();
  for (let offset = 0; offset < WIDGET_CALENDAR_DAYS; offset++) {
    const day = addDays(now, offset);
    const date = localDate(day);
    for (const item of schedule) {
      if (!sameEvent(item, day)) continue;
      const start = timedDate(date, item.start);
      let end = timedDate(date, item.end);
      if (!start || !end) continue;
      if (end.getTime() <= start.getTime()) end = addDays(end, 1);
      if (end.getTime() < now.getTime()) continue;
      const title = cleanText(item.title, 'Untitled event');
      const event: WidgetCalendarEvent = {
        id: `local:${cleanId(item.id) || 'event'}:${date}`,
        title,
        date,
        start: start.toISOString(),
        end: end.toISOString(),
        startLabel: timeLabel(start),
        endLabel: timeLabel(end),
        dateLabel: dateLabel(date),
        timeZone: zone,
        allDay: false,
        location: cleanText(item.location),
        source: 'local',
        sources: ['local'],
      };
      result.push({ event, startTime: start.getTime() });
    }
  }
  // A one-off item with an explicit date outside the rolling window is not
  // silently turned into a recurring event.
  void today;
  return result;
};

const makeGoogleEvents = (
  events: GoogleCalendarEvent[],
  now: Date,
  today: string,
): { event: WidgetCalendarEvent; startTime: number | null }[] => {
  const result: { event: WidgetCalendarEvent; startTime: number | null }[] = [];
  for (const item of events) {
    if (!item || item.status === 'cancelled' || !item.start) continue;
    const title = cleanText(item.summary, 'Untitled event');
    const location = cleanText(item.location);
    const allDay = Boolean(item.start.date && !item.start.dateTime);
    if (allDay) {
      const date = item.start.date || '';
      const endDate = item.end?.date || date;
      if (!validDate(date) || !validDate(endDate) || endDate <= today) continue;
      if (date > localDate(addDays(now, WIDGET_CALENDAR_DAYS))) continue;
      const event: WidgetCalendarEvent = {
        id: `google:${cleanId(item.id) || 'event'}`,
        title,
        date,
        start: null,
        end: null,
        startLabel: 'All day',
        endLabel: endDate === date ? '' : `Until ${dateLabel(endDate)}`,
        dateLabel: dateLabel(date),
        timeZone: cleanText(item.start.timeZone || item.end?.timeZone),
        allDay: true,
        location,
        source: 'google',
        sources: ['google'],
      };
      result.push({ event, startTime: null });
      continue;
    }
    const rawStart = item.start.dateTime;
    if (!rawStart) continue;
    const start = new Date(rawStart);
    if (Number.isNaN(start.getTime())) continue;
    const end = item.end?.dateTime ? new Date(item.end.dateTime) : null;
    const endTime = end && !Number.isNaN(end.getTime()) ? end.getTime() : start.getTime();
    if (endTime < now.getTime()) continue;
    if (start.getTime() > addDays(now, WIDGET_CALENDAR_DAYS).getTime()) continue;
    const date = localDate(start);
    const event: WidgetCalendarEvent = {
      id: `google:${cleanId(item.id) || 'event'}`,
      title,
      date,
      start: start.toISOString(),
      end: endTime === start.getTime() ? null : new Date(endTime).toISOString(),
      startLabel: timeLabel(start),
      endLabel: endTime === start.getTime() ? '' : timeLabel(new Date(endTime)),
      dateLabel: dateLabel(date),
      timeZone: cleanText(item.start.timeZone || item.end?.timeZone, deviceTimeZone()),
      allDay: false,
      location,
      source: 'google',
      sources: ['google'],
    };
    result.push({ event, startTime: start.getTime() });
  }
  return result;
};

/** Merge local and Google occurrences without inventing an event or losing its source. */
export function mergeWidgetEvents(
  local: { event: WidgetCalendarEvent; startTime: number | null }[],
  google: { event: WidgetCalendarEvent; startTime: number | null }[],
): WidgetCalendarEvent[] {
  const merged = new Map<string, { event: WidgetCalendarEvent; startTime: number | null }>();
  for (const candidate of [...google, ...local]) {
    const key = eventKey(candidate.event, candidate.startTime);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, candidate);
      continue;
    }
    const sources = Array.from(new Set([...existing.event.sources, ...candidate.event.sources]));
    // Prefer the local occurrence for in-app navigation when both sources agree.
    const primary = candidate.event.source === 'local' ? candidate : existing;
    merged.set(key, {
      event: { ...primary.event, sources: sources.sort() },
      startTime: candidate.startTime ?? existing.startTime,
    });
  }
  return Array.from(merged.values())
    .sort((a, b) => {
      if (a.event.allDay !== b.event.allDay) return a.event.allDay ? -1 : 1;
      const left = a.startTime ?? Date.parse(`${a.event.date}T00:00:00`);
      const right = b.startTime ?? Date.parse(`${b.event.date}T00:00:00`);
      return left - right || a.event.title.localeCompare(b.event.title);
    })
    .slice(0, 12)
    .map(({ event }) => event);
}

export function buildWidgetSnapshot(input: WidgetSnapshotInput): WidgetSnapshot {
  const now = input.now ? new Date(input.now) : new Date();
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const today = localDate(safeNow);
  // Direct projection callers retain the original opt-out-compatible behavior;
  // the application always passes its saved, explicitly consented preference.
  const widgetSync = normalizeWidgetSyncPreferences(input.widgetSync ?? { enabled: true });
  const categories = {
    tasks: widgetSync.tasks,
    habits: widgetSync.habits,
    calendar: widgetSync.calendar,
  };
  const calendar: WidgetCalendarState =
    widgetSync.enabled && categories.calendar
      ? {
          configured: input.calendar?.configured === true,
          connected: input.calendar?.connected === true,
          authorizationExpired: input.calendar?.authorizationExpired === true,
          unavailable: input.calendar?.unavailable === true,
        }
      : { configured: false, connected: false, authorizationExpired: false, unavailable: false };
  const tasks: WidgetTask[] =
    widgetSync.enabled && categories.tasks
      ? input.tasks
          .filter((task) => task && !task.archived && cleanId(task.id) && validDate(task.due))
          .map((task) => ({
            id: cleanId(task.id),
            title: cleanText(task.title, 'Untitled task'),
            subject: cleanText(task.subject),
            due: task.due,
            priority: task.priority,
            status: task.status,
          }))
          .sort((a, b) => {
            const aToday = a.due === today ? 0 : a.due < today && a.status !== 'done' ? 1 : 2;
            const bToday = b.due === today ? 0 : b.due < today && b.status !== 'done' ? 1 : 2;
            return aToday - bToday || a.due.localeCompare(b.due) || a.title.localeCompare(b.title);
          })
          .slice(0, 100)
      : [];
  const nearbyDates = new Set<string>();
  for (let offset = -1; offset <= 1; offset++) nearbyDates.add(localDate(addDays(safeNow, offset)));
  const habits: WidgetHabit[] =
    widgetSync.enabled && categories.habits
      ? input.habits
          .filter((habit) => habit && cleanId(habit.id))
          .map((habit) => ({
            id: cleanId(habit.id),
            name: cleanText(habit.name, 'Untitled habit'),
            completedDates: Array.from(
              new Set((Array.isArray(habit.completed) ? habit.completed : []).filter(validDate)),
            )
              .filter((date) => nearbyDates.has(date))
              .sort(),
          }))
          .slice(0, 100)
      : [];
  const local =
    widgetSync.enabled && categories.calendar
      ? makeLocalEvents(input.schedule || [], safeNow, today)
      : [];
  const google =
    widgetSync.enabled &&
    categories.calendar &&
    calendar.connected &&
    !calendar.authorizationExpired
      ? makeGoogleEvents(input.googleEvents || [], safeNow, today)
      : [];
  return {
    ownerId: widgetSync.enabled ? cleanId(input.ownerId) : '',
    date: today,
    updatedAt: safeNow.toISOString(),
    theme: normalizeTheme(input.theme),
    stale: input.stale === true,
    syncEnabled: widgetSync.enabled,
    categories,
    tasks,
    habits,
    events: mergeWidgetEvents(local, google),
    calendar,
  };
}

export function emptyWidgetSnapshot(theme: Preferences['theme'] = 'midnight'): WidgetSnapshot {
  return buildWidgetSnapshot({
    ownerId: '',
    tasks: [],
    habits: [],
    schedule: [],
    theme,
    stale: true,
    widgetSync: { enabled: false, tasks: false, habits: false, calendar: false },
  });
}
