import type { NotificationPreferences, Preferences, WidgetSyncPreferences } from '../types';

/** New users default to Midnight. Existing saved values are normalized, never cleared. */
export const DEFAULT_THEME = 'midnight' as const;
export const APP_THEME_IDS = ['midnight', 'pearl'] as const;
export type LegacyThemeId = 'light' | 'dark' | 'superhero' | 'anime' | 'galaxy' | 'nature' | 'cyberpunk';

export function normalizeTheme(value: unknown): Preferences['theme'] {
  if (APP_THEME_IDS.includes(value as (typeof APP_THEME_IDS)[number])) {
    return value as Preferences['theme'];
  }
  // Legacy IDs remain a lossless migration path for saved workspaces.
  if (value === 'dark') return 'midnight';
  if (value === 'light') return 'pearl';
  // Preserve explicitly selected alternate palettes instead of silently discarding them.
  if (
    typeof value === 'string' &&
    ['superhero', 'anime', 'galaxy', 'nature', 'cyberpunk'].includes(value)
  ) {
    return value as Preferences['theme'];
  }
  return DEFAULT_THEME;
}

export const defaultWidgetSyncPreferences: WidgetSyncPreferences = {
  // Widget data is opt-in. Existing saved preferences are normalized without
  // discarding the user's theme or workspace data.
  enabled: false,
  tasks: true,
  habits: true,
  calendar: true,
  // Public quote content has its own category switch and never requires
  // private workspace sharing, sign-in, or notification permission.
  dailyQuote: true,
};

export const defaultNotificationPreferences: NotificationPreferences = {
  enabled: false,
  categories: { tasks: true, habits: true, calendar: true, general: true },
  taskReminders: true,
  overdueReminders: true,
  importantTaskReminders: true,
  habitReminders: true,
  calendarReminders: true,
  reminderTime: '09:00',
  taskLeadMinutes: 60,
  eventLeadMinutes: 30,
  quietHours: { enabled: false, start: '22:00', end: '07:00' },
  dailyTaskSummary: false,
  dailyHabitSummary: false,
  dailyGeneralSummary: false,
  // Generic previews are the privacy-preserving default.
  hideDetails: true,
};

export type NotificationPreferencesInput = Partial<
  Omit<NotificationPreferences, 'categories' | 'quietHours'>
> & {
  categories?: Partial<NotificationPreferences['categories']>;
  quietHours?: Partial<NotificationPreferences['quietHours']>;
};

export type WidgetSyncPreferencesInput = Partial<WidgetSyncPreferences>;

const booleanValue = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const timeValue = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    return fallback;
  }
  return value;
};

const minutesValue = (value: unknown, fallback: number, maximum: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(0, Math.round(value)));
};

export function normalizeWidgetSyncPreferences(
  value?: WidgetSyncPreferencesInput,
): WidgetSyncPreferences {
  return {
    enabled: booleanValue(value?.enabled, defaultWidgetSyncPreferences.enabled),
    tasks: booleanValue(value?.tasks, defaultWidgetSyncPreferences.tasks),
    habits: booleanValue(value?.habits, defaultWidgetSyncPreferences.habits),
    calendar: booleanValue(value?.calendar, defaultWidgetSyncPreferences.calendar),
    dailyQuote: booleanValue(value?.dailyQuote, defaultWidgetSyncPreferences.dailyQuote),
  };
}

export function normalizeNotificationPreferences(
  value?: NotificationPreferencesInput,
): NotificationPreferences {
  const categories = value?.categories;
  const quietHours = value?.quietHours;
  return {
    enabled: booleanValue(value?.enabled, defaultNotificationPreferences.enabled),
    categories: {
      tasks: booleanValue(categories?.tasks, defaultNotificationPreferences.categories.tasks),
      habits: booleanValue(categories?.habits, defaultNotificationPreferences.categories.habits),
      calendar: booleanValue(
        categories?.calendar,
        defaultNotificationPreferences.categories.calendar,
      ),
      general: booleanValue(categories?.general, defaultNotificationPreferences.categories.general),
    },
    taskReminders: booleanValue(value?.taskReminders, defaultNotificationPreferences.taskReminders),
    overdueReminders: booleanValue(
      value?.overdueReminders,
      defaultNotificationPreferences.overdueReminders,
    ),
    importantTaskReminders: booleanValue(
      value?.importantTaskReminders,
      defaultNotificationPreferences.importantTaskReminders,
    ),
    habitReminders: booleanValue(value?.habitReminders, defaultNotificationPreferences.habitReminders),
    calendarReminders: booleanValue(value?.calendarReminders, defaultNotificationPreferences.calendarReminders),
    reminderTime: timeValue(value?.reminderTime, defaultNotificationPreferences.reminderTime),
    taskLeadMinutes: minutesValue(value?.taskLeadMinutes, defaultNotificationPreferences.taskLeadMinutes, 10_080),
    eventLeadMinutes: minutesValue(value?.eventLeadMinutes, defaultNotificationPreferences.eventLeadMinutes, 10_080),
    quietHours: {
      enabled: booleanValue(quietHours?.enabled, defaultNotificationPreferences.quietHours.enabled),
      start: timeValue(quietHours?.start, defaultNotificationPreferences.quietHours.start),
      end: timeValue(quietHours?.end, defaultNotificationPreferences.quietHours.end),
    },
    dailyTaskSummary: booleanValue(value?.dailyTaskSummary, defaultNotificationPreferences.dailyTaskSummary),
    dailyHabitSummary: booleanValue(value?.dailyHabitSummary, defaultNotificationPreferences.dailyHabitSummary),
    dailyGeneralSummary: booleanValue(value?.dailyGeneralSummary, defaultNotificationPreferences.dailyGeneralSummary),
    hideDetails: booleanValue(value?.hideDetails, defaultNotificationPreferences.hideDetails),
  };
}
