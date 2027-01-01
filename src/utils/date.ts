import type { ScheduleItem } from '../types';

/** Device-local date helpers. Never use UTC ISO slices for calendar UI. */
export const localDate = (value = new Date()) => {
  const y = value.getFullYear(),
    m = String(value.getMonth() + 1).padStart(2, '0'),
    d = String(value.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};
export const friendlyDate = (value = new Date()) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(
    value,
  );
export const weekRange = () => {
  const now = new Date(),
    start = weekStart(now, false);
  const end = addDays(start, 6);
  const f = (d: Date) =>
    new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(d);
  return `${f(start)} — ${f(end)}`;
};

export const addDays = (date: Date, amount: number) => {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
};

/** Return the first visible day without changing the stored calendar weekday. */
export const weekStart = (date: Date, mondayStart = true) => {
  const firstDay = mondayStart ? 1 : 0;
  return addDays(date, -((date.getDay() - firstDay + 7) % 7));
};

export const sameEvent = (
  item: Pick<ScheduleItem, 'date' | 'day' | 'recurrenceStart' | 'recurrenceEnd'>,
  date: Date,
) => {
  const key = localDate(date);
  if (item.date) return item.date === key;
  if (item.recurrenceStart && key < item.recurrenceStart) return false;
  if (item.recurrenceEnd && key > item.recurrenceEnd) return false;
  return item.day === date.getDay();
};

export const getEventDate = (item: ScheduleItem, referenceDate: Date, mondayStart = true) => {
  if (item.date) return item.date;
  const start = weekStart(referenceDate, mondayStart);
  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = addDays(start, offset);
    if (sameEvent(item, candidate)) return localDate(candidate);
  }
  // The caller still checks sameEvent before rendering. This fallback only
  // supplies a readable value to the edit form outside a recurrence window.
  const offset = (item.day - start.getDay() + 7) % 7;
  return localDate(addDays(start, offset));
};
