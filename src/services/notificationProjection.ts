import type { Habit, NotificationPreferences, ScheduleItem, Task } from '../types';
import type { GoogleCalendarEvent } from './googleCalendar';
import { localDate } from '../utils/date.ts';
import { normalizeNotificationPreferences } from '../utils/preferenceDefaults.ts';

export const REMINDER_SCHEMA_VERSION = 1 as const;

export type ReminderRoute = '/app' | '/tasks' | '/habits' | '/timetable';

/** The complete allow-listed contract accepted by the Android notification plugin. */
export type ReminderInput = {
  id: string;
  title: string;
  subject?: string;
  due: string;
  startTime: string;
  allDay?: boolean;
  status?: string;
  source: 'task' | 'habit' | 'calendar' | 'summary';
  category: 'tasks' | 'habits' | 'calendar' | 'general';
  route: ReminderRoute;
  repeat?: boolean;
  /** Google timed events retain their instant; local wall-clock reminders do not. */
  absolute?: boolean;
  startAt?: number;
  leadMinutes?: number;
  /** Overdue items are delivered once at the next safe opportunity. */
  overdue?: boolean;
};

export type ReminderPayload = {
  schemaVersion: typeof REMINDER_SCHEMA_VERSION;
  ownerId: string;
  enabled: boolean;
  revision: string;
  generatedAt: string;
  timezone: string;
  hideDetails: boolean;
  quietHours: NotificationPreferences['quietHours'];
  reminders: ReminderInput[];
};

export type ReminderScheduleResult = {
  pending: number;
  cancelled: number;
  granted?: boolean;
  notificationsEnabled?: boolean;
  reason?: string;
  error?: string;
  requiresPermission: boolean;
};

const SAFE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,255}$/;
const MAX_LEAD_MINUTES = 10_080;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const cleanId = (value: unknown): string => {
  const id = typeof value === 'string' ? value.trim() : '';
  if (!SAFE_ID.test(id)) return '';
  if (/access_token|refresh_token|secret|password/i.test(id)) return '';
  return id;
};

const cleanText = (value: unknown, fallback = ''): string => {
  if (typeof value !== 'string') return fallback;
  const text = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, 180);
  return text || fallback;
};

const validDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day, 12);
  return (
    parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
  );
};

const validTime = (value: unknown): value is string =>
  typeof value === 'string' && TIME_RE.test(value);

const safeLead = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(MAX_LEAD_MINUTES, Math.round(value)))
    : fallback;

const localStart = (date: string, time: string): Date => new Date(`${date}T${time}:00`);

export function localTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Local quiet hours, including ranges that cross midnight. */
export function isQuietHours(
  preferences: Pick<NotificationPreferences, 'quietHours'>,
  now: Date = new Date(),
): boolean {
  const { enabled, start, end } = preferences.quietHours;
  if (!enabled || !validTime(start) || !validTime(end) || start === end) return false;
  const current = localTime(now);
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export function shouldDeferForQuietHours(
  reminderDate: Date,
  preferences: Pick<NotificationPreferences, 'quietHours'>,
  now: Date = new Date(),
): boolean {
  return isQuietHours(preferences, reminderDate) || isQuietHours(preferences, now);
}

function reminderId(kind: string, id: string, date: string, time: string): string {
  return cleanId(`${kind}:${id}:${date}:${time}`);
}

function baseReminder(
  input: Omit<ReminderInput, 'category' | 'route' | 'leadMinutes'> & {
    category?: 'tasks' | 'habits' | 'calendar' | 'general';
    leadMinutes?: number;
  },
): ReminderInput {
  const category =
    input.source === 'summary'
      ? (input.category ?? 'general')
      : input.source === 'task'
        ? 'tasks'
        : input.source === 'habit'
          ? 'habits'
          : 'calendar';
  return {
    ...input,
    category,
    route:
      input.source === 'task'
        ? '/tasks'
        : input.source === 'habit'
          ? '/habits'
          : input.source === 'calendar'
            ? '/timetable'
            : '/app',
    leadMinutes: safeLead(input.leadMinutes, 0),
  };
}

function taskReminders(
  tasks: Task[],
  preferences: NotificationPreferences,
  now: Date,
): ReminderInput[] {
  if (!preferences.enabled || !preferences.categories.tasks) return [];
  const today = localDate(now);
  const result: ReminderInput[] = [];
  const candidates = tasks
    .filter(
      (task) =>
        task &&
        task.status !== 'done' &&
        !task.archived &&
        validDate(task.due) &&
        cleanId(task.id),
    )
    .sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));

  for (const task of candidates) {
    const id = cleanId(task.id);
    if (task.due < today) {
      // Overdue has its own independent switch and is delivered once at the
      // next safe opportunity, even when the original due time has passed.
      if (!preferences.overdueReminders) continue;
      result.push(
        baseReminder({
          id: reminderId('overdue', id, today, preferences.reminderTime),
          title: `Overdue: ${cleanText(task.title, 'Task reminder')}`,
          subject: cleanText(task.subject),
          due: today,
          startTime: preferences.reminderTime,
          status: task.status,
          source: 'task',
          leadMinutes: 0,
          overdue: true,
        }),
      );
      continue;
    }

    const important = task.priority === 'high' && preferences.importantTaskReminders;
    if (!important && !preferences.taskReminders) continue;
    const lead = safeLead(preferences.taskLeadMinutes, 60);
    result.push(
      baseReminder({
        id: reminderId(important ? 'important' : 'task', id, task.due, '09:00'),
        title: important
          ? `Important deadline: ${cleanText(task.title, 'Task reminder')}`
          : cleanText(task.title, 'Task reminder'),
        subject: cleanText(task.subject),
        due: task.due,
        startTime: '09:00',
        status: task.status,
        source: 'task',
        leadMinutes: lead,
      }),
    );
  }
  return result.slice(0, 45);
}

function habitReminders(
  habits: Habit[],
  preferences: NotificationPreferences,
  now: Date,
): ReminderInput[] {
  if (!preferences.enabled || !preferences.categories.habits || !preferences.habitReminders)
    return [];
  const today = localDate(now);
  return habits
    .filter((habit) => {
      if (!habit || !cleanId(habit.id)) return false;
      const completed = Array.isArray(habit.completed) ? habit.completed : [];
      return !completed.includes(today);
    })
    .slice(0, 20)
    .map((habit) =>
      baseReminder({
        id: reminderId('habit', cleanId(habit.id), today, preferences.reminderTime),
        title: cleanText(habit.name, 'Habit reminder'),
        due: today,
        startTime: preferences.reminderTime,
        source: 'habit',
        repeat: true,
      }),
    );
}

type CalendarProjection = {
  id: string;
  title: string;
  date: string;
  startTime: string;
  allDay: boolean;
  absolute: boolean;
  startAt?: number;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isGoogleEvent = (event: unknown): event is GoogleCalendarEvent =>
  isObject(event) && 'summary' in event && 'start' in event;

function localCalendarProjections(schedule: ScheduleItem[], now: Date): CalendarProjection[] {
  const result: CalendarProjection[] = [];
  const today = localDate(now);
  for (const item of schedule) {
    if (!isObject(item) || !cleanId(item.id) || !validTime(item.start)) continue;
    // Materialize a bounded set of occurrences. This preserves weekday alarms
    // after a reboot without asking native code to understand app recurrences.
    for (let offset = 0; offset < 14; offset += 1) {
      const day = new Date(now);
      day.setDate(day.getDate() + offset);
      const date = localDate(day);
      if (item.date ? item.date !== date : item.day !== day.getDay()) continue;
      if (!validDate(date)) continue;
      const start = localStart(date, item.start);
      if (start.getTime() <= now.getTime() || date < today) continue;
      result.push({
        id: cleanId(item.id),
        title: cleanText(item.title, 'Calendar reminder'),
        date,
        startTime: item.start,
        allDay: false,
        absolute: false,
      });
      if (item.date) break;
    }
  }
  return result;
}

function googleCalendarProjections(events: GoogleCalendarEvent[], now: Date): CalendarProjection[] {
  const result: CalendarProjection[] = [];
  const today = localDate(now);
  for (const event of events) {
    if (
      !isObject(event) ||
      event.status === 'cancelled' ||
      !isObject(event.start) ||
      !cleanId(event.id)
    )
      continue;
    const dateTime = event.start.dateTime;
    if (dateTime !== undefined && typeof dateTime !== 'string') continue;
    if (event.start.date && !dateTime) {
      const date = event.start.date;
      if (!validDate(date) || date < today) continue;
      result.push({
        id: cleanId(event.id),
        title: cleanText(event.summary, 'Calendar reminder'),
        date,
        startTime: '09:00',
        allDay: true,
        absolute: false,
      });
      continue;
    }
    if (!dateTime) continue;
    const start = new Date(dateTime);
    if (Number.isNaN(start.getTime()) || start.getTime() <= now.getTime()) continue;
    result.push({
      id: cleanId(event.id),
      title: cleanText(event.summary, 'Calendar reminder'),
      date: localDate(start),
      startTime: localTime(start),
      allDay: false,
      absolute: true,
      startAt: start.getTime(),
    });
  }
  return result;
}

function eventReminders(
  events: Array<ScheduleItem | GoogleCalendarEvent>,
  preferences: NotificationPreferences,
  now: Date,
): ReminderInput[] {
  if (!preferences.enabled || !preferences.categories.calendar || !preferences.calendarReminders)
    return [];
  const local = localCalendarProjections(
    events.filter((event): event is ScheduleItem => !!event && !isGoogleEvent(event)),
    now,
  );
  const google = googleCalendarProjections(
    events.filter((event): event is GoogleCalendarEvent => !!event && isGoogleEvent(event)),
    now,
  );
  const seen = new Set<string>();
  const projections = [...local, ...google].filter((event) => {
    const key = `${event.date}|${event.startTime}|${event.title.toLocaleLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const lead = safeLead(preferences.eventLeadMinutes, 30);
  return projections
    .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`))
    .slice(0, 30)
    .map((event) =>
      baseReminder({
        id: reminderId('calendar', event.id, event.date, event.startTime),
        title: event.title,
        due: event.date,
        startTime: event.startTime,
        allDay: event.allDay,
        source: 'calendar',
        absolute: event.absolute,
        startAt: event.startAt,
        leadMinutes: lead,
      }),
    );
}

function summaries(
  tasks: Task[],
  habits: Habit[],
  preferences: NotificationPreferences,
  now: Date,
): ReminderInput[] {
  if (!preferences.enabled) return [];
  const today = localDate(now);
  const result: ReminderInput[] = [];
  const pendingTasks = tasks.filter(
    (task) =>
      task &&
      task.status !== 'done' &&
      !task.archived &&
      validDate(task.due) &&
      task.due <= today,
  );
  const incompleteHabits = habits.filter(
    (habit) =>
      habit &&
      cleanId(habit.id) &&
      !(Array.isArray(habit.completed) ? habit.completed : []).includes(today),
  );
  const addSummary = (
    enabled: boolean,
    category: 'tasks' | 'habits',
    id: string,
    title: string,
  ) => {
    if (!enabled || !preferences.categories[category]) return;
    result.push(
      baseReminder({
        id: reminderId('summary', id, today, preferences.reminderTime),
        title,
        due: today,
        startTime: preferences.reminderTime,
        source: 'summary',
        category,
        repeat: true,
      }),
    );
  };
  if (pendingTasks.length) {
    addSummary(
      preferences.dailyTaskSummary,
      'tasks',
      'tasks',
      pendingTasks.some((task) => task.due < today)
        ? `${pendingTasks.length} task${pendingTasks.length === 1 ? '' : 's'} need attention`
        : `${pendingTasks.length} task${pendingTasks.length === 1 ? '' : 's'} due today`,
    );
  }
  if (incompleteHabits.length) {
    addSummary(
      preferences.dailyHabitSummary,
      'habits',
      'habits',
      `${incompleteHabits.length} habit${incompleteHabits.length === 1 ? '' : 's'} to review`,
    );
  }
  if (preferences.dailyGeneralSummary && (pendingTasks.length || incompleteHabits.length)) {
    if (preferences.categories.general) {
      result.push(
        baseReminder({
          id: reminderId('summary', 'general', today, preferences.reminderTime),
          title: 'Your Trackly daily summary is ready',
          due: today,
          startTime: preferences.reminderTime,
          source: 'summary',
          repeat: true,
        }),
      );
    }
  }
  return result;
}

/**
 * Builds a sanitized, owner-scoped notification payload. No tokens, cookies,
 * calendar credentials, or raw Google API responses are included.
 */
export function buildReminderPayload(input: {
  ownerId: string;
  tasks: Task[];
  habits: Habit[];
  events?: Array<ScheduleItem | GoogleCalendarEvent>;
  preferences: NotificationPreferences;
  now?: Date;
}): ReminderPayload {
  const now = input.now ? new Date(input.now) : new Date();
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const preferences = normalizeNotificationPreferences(input.preferences);
  const ownerId = cleanId(input.ownerId);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  if (!ownerId || !preferences.enabled) {
    return {
      schemaVersion: REMINDER_SCHEMA_VERSION,
      ownerId,
      enabled: false,
      revision: '',
      generatedAt: safeNow.toISOString(),
      timezone,
      hideDetails: true,
      quietHours: preferences.quietHours,
      reminders: [],
    };
  }
  const tasks = Array.isArray(input.tasks) ? input.tasks : [];
  const habits = Array.isArray(input.habits) ? input.habits : [];
  const events = Array.isArray(input.events) ? input.events : [];
  const reminders = [
    ...taskReminders(tasks, preferences, safeNow),
    ...habitReminders(habits, preferences, safeNow),
    ...eventReminders(events, preferences, safeNow),
    ...summaries(tasks, habits, preferences, safeNow),
  ].slice(0, 60);
  const revisionSource = JSON.stringify({
    ownerId,
    reminders,
    quietHours: preferences.quietHours,
    hideDetails: preferences.hideDetails,
  });
  // A stable non-cryptographic revision is sufficient for native deduplication.
  let hash = 2166136261;
  for (let index = 0; index < revisionSource.length; index += 1) {
    hash ^= revisionSource.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return {
    schemaVersion: REMINDER_SCHEMA_VERSION,
    ownerId,
    enabled: true,
    revision: (hash >>> 0).toString(36),
    generatedAt: safeNow.toISOString(),
    timezone,
    hideDetails: preferences.hideDetails,
    quietHours: preferences.quietHours,
    reminders,
  };
}

export function reminderDeliveryDate(
  reminder: ReminderInput,
  preferences: NotificationPreferences,
  now: Date = new Date(),
): Date | null {
  if (reminder.absolute && typeof reminder.startAt === 'number') {
    const date = new Date(reminder.startAt - safeLead(reminder.leadMinutes, 0) * 60_000);
    return date.getTime() >= now.getTime() ? date : null;
  }
  if (!validDate(reminder.due) || !validTime(reminder.startTime)) return null;
  const date = new Date(
    localStart(reminder.due, reminder.startTime).getTime() -
      safeLead(reminder.leadMinutes, 0) * 60_000,
  );
  if (date.getTime() < now.getTime() - 24 * 60 * 60_000) return null;
  // Keep the preferences argument part of this public helper's contract while
  // using the already projected lead for owner-scoped native delivery.
  void preferences;
  return date;
}
