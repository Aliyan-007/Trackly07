export type ScheduleSuggestion = {
  title: string;
  day: number;
  start: string;
  end: string;
  kind: 'study' | 'class' | 'event';
  color: string;
};

export type WorkspaceSuggestion =
  | { type: 'complete_task' | 'toggle_habit'; id: string }
  | ({ type: 'add_schedule' } & ScheduleSuggestion);

const invalidTimetable = () =>
  new Error('The AI timetable response was invalid. Please try again.');
const invalidWorkspace = () =>
  new Error('The AI workspace response was invalid. Please try again.');
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 200) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max
    ? value.trim()
    : null;
const minutes = (value: unknown) => {
  if (typeof value !== 'string') return null;
  if (value === '24:00') return 24 * 60;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
const schedule = (value: unknown): ScheduleSuggestion => {
  if (!record(value)) throw invalidTimetable();
  const title = text(value.title);
  const day = value.day;
  const start = value.start;
  const end = value.end;
  const kind = value.kind;
  const color = value.color;
  const startMinutes = minutes(start);
  const endMinutes = minutes(end);
  if (
    !title ||
    !Number.isInteger(day) ||
    (day as number) < 0 ||
    (day as number) > 6 ||
    startMinutes === null ||
    endMinutes === null ||
    endMinutes <= startMinutes ||
    !['study', 'class', 'event'].includes(kind as string) ||
    typeof color !== 'string' ||
    !/^#[0-9a-f]{6}$/i.test(color)
  ) {
    throw invalidTimetable();
  }
  return {
    title,
    day: day as number,
    start: start as string,
    end: end as string,
    kind: kind as ScheduleSuggestion['kind'],
    color,
  };
};

/** Parse the structured response requested from the timetable AI endpoint. */
export function parseTimetableAI(message: string): {
  message: string;
  changes: ScheduleSuggestion[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(message);
  } catch {
    throw invalidTimetable();
  }
  if (!record(parsed) || typeof parsed.message !== 'string') throw invalidTimetable();
  if (!Array.isArray(parsed.changes) || parsed.changes.length > 20) throw invalidTimetable();
  return {
    message: parsed.message.trim() || 'Here is a plan that fits around your week.',
    changes: parsed.changes.map(schedule),
  };
}

/** Workspace replies may be plain text, but any structured changes must be valid. */
export function parseWorkspaceAI(message: string): {
  message: string;
  changes: WorkspaceSuggestion[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(message);
  } catch {
    return { message, changes: [] };
  }
  if (!record(parsed) || typeof parsed.message !== 'string') throw invalidWorkspace();
  if (parsed.changes === undefined) return { message: parsed.message, changes: [] };
  if (!Array.isArray(parsed.changes) || parsed.changes.length > 20) throw invalidWorkspace();
  const changes = parsed.changes.map((value): WorkspaceSuggestion => {
    if (!record(value) || typeof value.type !== 'string') throw invalidWorkspace();
    if (value.type === 'complete_task' || value.type === 'toggle_habit') {
      const id = text(value.id, 200);
      if (!id) throw invalidWorkspace();
      return { type: value.type, id };
    }
    if (value.type === 'add_schedule') {
      try {
        return {
          type: 'add_schedule',
          ...schedule({
            ...value,
            kind: value.kind ?? 'study',
            color: value.color ?? '#54a580',
          }),
        };
      } catch {
        throw invalidWorkspace();
      }
    }
    throw invalidWorkspace();
  });
  return { message: parsed.message, changes };
}
