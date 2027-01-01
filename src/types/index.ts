export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'doing' | 'done';
export interface Task {
  id: string;
  title: string;
  subject: string;
  due: string;
  priority: Priority;
  status: TaskStatus;
  tags: string[];
  subtasks?: { title: string; done: boolean }[];
  archived?: boolean;
  createdAt: string;
  completedAt?: string;
}
export interface Habit {
  id: string;
  name: string;
  icon: string;
  color: string;
  target: number;
  completed: string[];
  createdAt: string;
}
export interface ScheduleItem {
  id: string;
  title: string;
  day: number;
  start: string;
  end: string;
  kind: 'class' | 'study' | 'event';
  color: string;
  location?: string;
  /** Recurring classes have a weekday; one-off events also have an explicit date. */
  date?: string;
  /** Inclusive limits for a recurring imported class. Never inferred from ambiguous text. */
  recurrenceStart?: string;
  recurrenceEnd?: string;
  semester?: string;
  teacher?: string;
  source?: 'manual' | 'ai' | 'import';
  importLabel?: string;
  linkedHabitId?: string;
}
export interface Note {
  id: string;
  title: string;
  content: string;
  updatedAt: string;
}
export interface JournalEntry {
  id: string;
  title: string;
  content: string;
  mood: string;
  date: string;
}
export type WidgetSyncPreferences = {
  /** Master consent for private workspace data in native widgets. */
  enabled: boolean;
  tasks: boolean;
  habits: boolean;
  calendar: boolean;
  /** Public quote content is independent of sign-in and notification permission. */
  dailyQuote: boolean;
};

export type NotificationCategory = 'tasks' | 'habits' | 'calendar' | 'general';

export type NotificationPreferences = {
  enabled: boolean;
  categories: Record<NotificationCategory, boolean>;
  taskReminders: boolean;
  overdueReminders: boolean;
  importantTaskReminders: boolean;
  habitReminders: boolean;
  calendarReminders: boolean;
  reminderTime: string;
  taskLeadMinutes: number;
  eventLeadMinutes: number;
  quietHours: { enabled: boolean; start: string; end: string };
  dailyTaskSummary: boolean;
  dailyHabitSummary: boolean;
  dailyGeneralSummary: boolean;
  hideDetails: boolean;
};

export interface Preferences {
  theme: 'midnight' | 'pearl' | 'superhero' | 'anime' | 'galaxy' | 'nature' | 'cyberpunk';
  reminders: { classes: boolean; tasks: boolean; habits: boolean; overdue: boolean };
  weekStartsMonday: boolean;
  widgetSync: WidgetSyncPreferences;
  notifications: NotificationPreferences;
}
