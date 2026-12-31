export type WidgetDeepLinkDestination = {
  path: '/app' | '/tasks' | '/tasks/add' | '/habits' | '/timetable';
  taskId?: string;
  habitId?: string;
  action?: 'toggle';
  date?: string;
  eventId?: string;
};

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PATHS = new Set(['/app', '/tasks', '/tasks/add', '/habits', '/timetable']);

const validId = (value: string | null): value is string =>
  value !== null && ID_RE.test(value) && !/access_token|refresh_token|secret|password/i.test(value);

const validDate = (value: string): boolean => {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(year, month - 1, day, 12);
  return (
    parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
  );
};

/**
 * Parse only the credential-free widget contract. OAuth and Calendar callbacks
 * are intentionally not handled here; their existing listeners keep ownership.
 */
export function parseWidgetDeepLink(rawUrl: string): WidgetDeepLinkDestination | null {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'trackly:' ||
    url.hostname !== 'widget' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !PATHS.has(url.pathname)
  ) {
    return null;
  }
  const entries = Array.from(url.searchParams.entries());
  const keys = entries.map(([key]) => key);
  if (new Set(keys).size !== keys.length) return null;
  const params = new URLSearchParams(url.searchParams);
  const allowed = (values: string[]) =>
    Array.from(params.keys()).every((key) => values.includes(key));
  const destination: WidgetDeepLinkDestination = {
    path: url.pathname as WidgetDeepLinkDestination['path'],
  };

  if (url.pathname === '/app') {
    if (entries.length !== 0) return null;
    return destination;
  }
  if (url.pathname === '/tasks/add') {
    if (entries.length !== 0) return null;
    return destination;
  }
  if (url.pathname === '/tasks') {
    if (!allowed(['task', 'add', 'action'])) return null;
    const add = params.get('add');
    const task = params.get('task');
    const action = params.get('action');
    if (add !== null) {
      if (add !== '1' || task !== null || action !== null || entries.length !== 1) return null;
      return { path: '/tasks/add' };
    }
    if (task !== null) {
      if (!validId(task)) return null;
      destination.taskId = task;
    }
    if (action !== null) {
      if (action !== 'toggle' || !destination.taskId) return null;
      destination.action = 'toggle';
    }
    return destination;
  }
  if (url.pathname === '/habits') {
    if (!allowed(['habit', 'action'])) return null;
    const habit = params.get('habit');
    const action = params.get('action');
    if (habit !== null) {
      if (!validId(habit)) return null;
      destination.habitId = habit;
    }
    if (action !== null) {
      if (action !== 'toggle' || !destination.habitId) return null;
      destination.action = 'toggle';
    }
    return destination;
  }
  if (!allowed(['date', 'event'])) return null;
  const date = params.get('date');
  const event = params.get('event');
  if (date !== null) {
    if (!validDate(date)) return null;
    destination.date = date;
  }
  if (event !== null) {
    if (!validId(event)) return null;
    destination.eventId = event;
  }
  return destination;
}

/** Add the quick-add marker without confusing it with a task identifier. */
export function widgetTasksAddDestination(): WidgetDeepLinkDestination {
  return { path: '/tasks/add' };
}

export function widgetDestinationUrl(destination: WidgetDeepLinkDestination): string {
  const url = new URL(`trackly://widget${destination.path}`);
  if (destination.taskId) url.searchParams.set('task', destination.taskId);
  if (destination.habitId) url.searchParams.set('habit', destination.habitId);
  if (destination.action) url.searchParams.set('action', destination.action);
  if (destination.date) url.searchParams.set('date', destination.date);
  if (destination.eventId) url.searchParams.set('event', destination.eventId);
  if (destination.path === '/tasks/add') {
    // The path itself is the quick-add contract; no query is needed.
    return url.toString();
  }
  return url.toString();
}

export function widgetRoute(destination: WidgetDeepLinkDestination): string {
  if (destination.path === '/tasks/add') return '/tasks?add=1';
  const params = new URLSearchParams();
  if (destination.taskId) params.set('task', destination.taskId);
  if (destination.habitId) params.set('habit', destination.habitId);
  if (destination.action) params.set('action', destination.action);
  if (destination.date) params.set('date', destination.date);
  if (destination.eventId) params.set('event', destination.eventId);
  const query = params.toString();
  return `${destination.path}${query ? `?${query}` : ''}`;
}
