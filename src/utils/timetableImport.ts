import type { ScheduleItem } from '../types';

export const MAX_TIMETABLE_FILE_BYTES = 10 * 1024 * 1024;
export const TIMETABLE_FILE_TYPES = [
  'pdf',
  'xlsx',
  'xls',
  'csv',
  'png',
  'jpg',
  'jpeg',
] as const;
export type TimetableFileKind = (typeof TIMETABLE_FILE_TYPES)[number];
export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export type TimetableDraft = {
  id: string;
  subject: string;
  day: number | null;
  start: string;
  end: string;
  location: string;
  teacher: string;
  semester: string;
  recurrence: 'weekly' | 'once';
  date: string;
  recurrenceStart: string;
  recurrenceEnd: string;
  sourceName: string;
  issues: string[];
  include: boolean;
  /** A user explicitly overrode automatic duplicate exclusion for this row. */
  duplicateOverride?: boolean;
};

export type ImportConflict = {
  duplicate: string[];
  overlaps: string[];
};

const clean = (value: unknown, maximum = 240): string =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maximum)
    : '';

const headerKey = (value: unknown): string =>
  clean(value, 80)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const aliases: Record<string, string[]> = {
  subject: ['subject', 'course', 'course title', 'module', 'class', 'class name', 'title'],
  day: ['day', 'weekday', 'days', 'day of week'],
  start: ['start', 'start time', 'from', 'begin', 'begin time'],
  end: ['end', 'end time', 'to', 'finish', 'finish time'],
  location: ['location', 'room', 'venue', 'classroom'],
  teacher: ['teacher', 'instructor', 'lecturer', 'professor', 'faculty'],
  semester: ['semester', 'term', 'session'],
  date: ['date', 'class date', 'event date'],
  recurrenceStart: ['recurrence start', 'start date', 'semester start', 'term start', 'from date'],
  recurrenceEnd: ['recurrence end', 'end date', 'semester end', 'term end', 'to date'],
  recurrence: ['recurrence', 'repeat', 'frequency'],
};

const fieldForHeader = (value: unknown): keyof typeof aliases | null => {
  const key = headerKey(value);
  if (!key) return null;
  return (
    Object.entries(aliases).find(([, names]) => names.includes(key))?.[0] as
      | keyof typeof aliases
      | null
  ) || null;
};

export function normalizeTime(value: unknown): string {
  const raw = clean(value, 40).toUpperCase().replace(/\./g, ':');
  if (!raw) return '';
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/.exec(raw);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const meridiem = match[3];
  if (minute > 59 || hour > 24 || (hour === 24 && minute !== 0)) return '';
  if (meridiem) {
    if (hour < 1 || hour > 12) return '';
    if (meridiem === 'PM' && hour !== 12) hour += 12;
    if (meridiem === 'AM' && hour === 12) hour = 0;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function normalizeDate(value: unknown): string {
  const raw = clean(value, 80);
  if (!raw) return '';
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (match) {
    const date = new Date(`${raw}T12:00:00`);
    const localKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return !Number.isNaN(date.getTime()) && localKey === raw ? raw : '';
  }
  const months: Record<string, number> = {
    jan: 0,
    january: 0,
    feb: 1,
    february: 1,
    mar: 2,
    march: 2,
    apr: 3,
    april: 3,
    may: 4,
    jun: 5,
    june: 5,
    jul: 6,
    july: 6,
    aug: 7,
    august: 7,
    sep: 8,
    sept: 8,
    september: 8,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    dec: 11,
    december: 11,
  };
  match = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(raw);
  if (!match) match = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(raw);
  if (!match) return '';
  const firstIsDay = /^\d/.test(match[1]);
  const day = Number(firstIsDay ? match[1] : match[2]);
  const month = months[(firstIsDay ? match[2] : match[1]).toLowerCase()];
  const year = Number(match[3]);
  if (month === undefined || day < 1 || day > 31) return '';
  const date = new Date(year, month, day, 12);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return '';
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function weekdayNumber(value: unknown): number | null {
  const raw = headerKey(value);
  if (!raw) return null;
  if (/^\d$/.test(raw)) return Number(raw);
  const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const full = names.findIndex((name) => name === raw || name.startsWith(`${raw} `));
  if (full >= 0) return full;
  const short = ['sun', 'mon', 'tue', 'tues', 'wed', 'thu', 'thur', 'thurs', 'fri', 'sat'];
  const index = short.indexOf(raw);
  if (index < 0) return null;
  return [0, 1, 2, 2, 3, 3, 3, 3, 4, 5][index];
}

function minutes(value: string): number {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function dateValue(value: string): Date | null {
  if (!value) return null;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(value: Date, amount: number): Date {
  const result = new Date(value);
  result.setDate(result.getDate() + amount);
  return result;
}

function isoDate(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function newDraft(sourceName: string, index: number): TimetableDraft {
  return {
    id: `import-${index + 1}-${Math.random().toString(36).slice(2, 8)}`,
    subject: '',
    day: null,
    start: '',
    end: '',
    location: '',
    teacher: '',
    semester: '',
    recurrence: 'weekly',
    date: '',
    recurrenceStart: '',
    recurrenceEnd: '',
    sourceName,
    issues: [],
    include: true,
    duplicateOverride: false,
  };
}

function validateDraft(draft: TimetableDraft): string[] {
  const issues: string[] = [];
  if (!draft.subject.trim()) issues.push('Subject is required.');
  if (!draft.start || !draft.end) issues.push('Start and end times are required.');
  if (draft.start && draft.end && minutes(draft.end) <= minutes(draft.start)) {
    issues.push('End time must be after start time.');
  }
  if (draft.recurrence === 'once') {
    if (!draft.date || !dateValue(draft.date)) issues.push('A valid event date is required.');
  } else {
    if (draft.day === null) issues.push('Choose a weekday or change this row to a one-off event.');
    if (draft.recurrenceStart && !dateValue(draft.recurrenceStart)) issues.push('Recurrence start date is invalid.');
    if (draft.recurrenceEnd && !dateValue(draft.recurrenceEnd)) issues.push('Recurrence end date is invalid.');
    if (
      draft.recurrenceStart &&
      draft.recurrenceEnd &&
      dateValue(draft.recurrenceStart) &&
      dateValue(draft.recurrenceEnd) &&
      draft.recurrenceStart > draft.recurrenceEnd
    ) {
      issues.push('Recurrence end date must not be before its start date.');
    }
  }
  return issues;
}

export function refreshDraftIssues(draft: TimetableDraft): TimetableDraft {
  return { ...draft, issues: validateDraft(draft) };
}

function rowFromValues(
  values: Record<string, string>,
  sourceName: string,
  index: number,
): TimetableDraft | null {
  const draft = newDraft(sourceName, index);
  draft.subject = clean(values.subject);
  draft.start = normalizeTime(values.start);
  draft.end = normalizeTime(values.end);
  draft.location = clean(values.location);
  draft.teacher = clean(values.teacher);
  draft.semester = clean(values.semester);
  draft.date = normalizeDate(values.date);
  draft.recurrenceStart = normalizeDate(values.recurrenceStart);
  draft.recurrenceEnd = normalizeDate(values.recurrenceEnd);
  const day = weekdayNumber(values.day);
  draft.day = day;
  const frequency = headerKey(values.recurrence);
  if (frequency.includes('once') || frequency.includes('single') || draft.date) draft.recurrence = 'once';
  if (frequency.includes('week') || draft.recurrenceStart || draft.recurrenceEnd) draft.recurrence = 'weekly';
  if (!draft.date && draft.day === null) {
    // Do not silently turn an unlabeled row into a recurring class.
    draft.issues.push('No explicit weekday or date was found.');
  }
  return refreshDraftIssues(draft);
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let delimiter = ',';
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) delimiter = ';';
  if (firstLine.includes('\t') && !firstLine.includes(',')) delimiter = '\t';
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else field += character;
    } else if (character === '"') quoted = true;
    else if (character === delimiter) {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      field = '';
    } else field += character;
  }
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function joinWrappedMetadata(text: string): string {
  const joined: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const previous = joined[joined.length - 1];
    if (previous) {
      const semesterContinuation =
        /^(?:Fall|Spring|Summer)\s+\d{4}$/i.test(line) &&
        /\b\d{1,2}:\d{2}\b/.test(previous);
      const valueContinuation =
        /(?:semester|term|start date|end date|recurrence start|recurrence end|dates?)\s*:\s*$/i.test(previous);
      const splitDate = /\d{4}(?:-\d{2})?-\s*$/.test(previous);
      if (semesterContinuation || valueContinuation || splitDate) {
        joined[joined.length - 1] = `${previous}${splitDate ? '' : ' '}${line}`;
        continue;
      }
    }
    joined.push(line);
  }
  return joined.join('\n');
}

function rowsFromText(text: string): string[][] {
  text = joinWrappedMetadata(text);
  if (/^[\s\S]*[,;\t][\s\S]*$/.test(text) && text.split(/\r?\n/).length <= 200) {
    const csvRows = parseCsvRows(text);
    if (csvRows.length && csvRows[0].length > 1) return csvRows;
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.includes('\t') ? line.split('\t') : line.split('|').length > 1 ? line.split('|') : [line]));
}

function rowsToDrafts(rows: string[][], sourceName: string): TimetableDraft[] {
  if (!rows.length) return [];
  const headers = rows[0].map(fieldForHeader);
  const hasHeader = headers.filter(Boolean).length >= 2 && headers.includes('subject');
  const drafts: TimetableDraft[] = [];
  const startRow = hasHeader ? 1 : 0;
  for (let rowIndex = startRow; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    if (!row.some((value) => clean(value))) continue;
    const values: Record<string, string> = {};
    if (hasHeader) {
      headers.forEach((field, column) => {
        if (field) values[field] = clean(row[column]);
      });
    } else {
      // Tab/pipe rows without a header use the conventional column order.
      const fields = ['subject', 'day', 'start', 'end', 'location', 'teacher', 'semester'];
      row.forEach((value, column) => {
        if (column < fields.length) values[fields[column]] = clean(value);
      });
      if (row.length === 1) {
        const line = clean(row[0], 1000);
        if (
          /(?:^|\s)subject(?:\s|$)/i.test(line) &&
          /(?:^|\s)day(?:\s|$)/i.test(line) &&
          /start time/i.test(line) &&
          /end time/i.test(line)
        ) {
          continue;
        }
        const timeMatches = Array.from(
          line.matchAll(/\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*(?:AM|PM)\b/gi),
        );
        const hasSchedule = Boolean(timeMatches.length >= 2);
        const dayMatch = /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sun|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat)\b/i.exec(line);
        const dateMatch = /\b\d{4}-\d{2}-\d{2}\b/.exec(line);
        const anchor = dayMatch || dateMatch;
        const isDocumentHeading = !hasSchedule && !anchor && rows.length > 1;
        if (isDocumentHeading) continue;
        if (anchor && timeMatches.length >= 2) {
          const anchorIndex = anchor.index || 0;
          values.subject = clean(line.slice(0, anchorIndex)).replace(/^(?:subject|class|course)\s*:?\s*/i, '');
          if (dayMatch) values.day = dayMatch[1];
          if (dateMatch && !dayMatch) values.date = dateMatch[0];
          values.start = normalizeTime(timeMatches[0][0]);
          values.end = normalizeTime(timeMatches[1][0]);
          let remainder = clean(line.slice((timeMatches[1].index || 0) + timeMatches[1][0].length));
          const semester = /(?:semester|term)\s*:?\s*([A-Za-z]+\s+\d{4})|\b((?:Fall|Spring|Summer)\s+\d{4})\b/i.exec(remainder);
          if (semester) values.semester = clean(semester[1] || semester[2]);
          const range = /(?:dates?|recurrence)\s*:?\s*(\d{4}-\d{2}-\d{2})\s+(?:to|through|-)\s+(\d{4}-\d{2}-\d{2})/i.exec(remainder);
          if (range) {
            values.recurrenceStart = range[1];
            values.recurrenceEnd = range[2];
          }
          const startDate = /(?:start date|recurrence start|semester start)\s*:?\s*(\d{4}-\d{2}-\d{2})/i.exec(remainder);
          const endDate = /(?:end date|recurrence end|semester end)\s*:?\s*(\d{4}-\d{2}-\d{2})/i.exec(remainder);
          if (startDate) values.recurrenceStart = startDate[1];
          if (endDate) values.recurrenceEnd = endDate[1];
          remainder = remainder
            .replace(/(?:semester|term)\s*:?\s*[A-Za-z]+\s+\d{4}|\b(?:Fall|Spring|Summer)\s+\d{4}\b/gi, ' ')
            .replace(/(?:dates?|recurrence)\s*:?\s*\d{4}-\d{2}-\d{2}\s+(?:to|through|-)\s+\d{4}-\d{2}-\d{2}/gi, ' ')
            .replace(/(?:start date|recurrence start|semester start|end date|recurrence end|semester end)\s*:?\s*\d{4}-\d{2}-\d{2}/gi, ' ');
          const teacherLabel = /(?:teacher|instructor|lecturer)\s*:?\s*(.+?)(?=\s+(?:semester|term|start date|end date|dates|location|room|venue)\b|$)/i.exec(remainder);
          const teacher = teacherLabel || /\b(?:Dr|Prof|Professor|Mr|Ms|Mrs)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/.exec(remainder);
          if (teacher) {
            values.teacher = clean(teacher[1] || teacher[0]);
            remainder = remainder.replace(teacher[0], ' ');
          }
          values.location = clean(remainder.replace(/^(?:location|room|venue)\s*:?\s*/i, '').trim());
        } else values.subject = line;
      }
    }
    const draft = rowFromValues(values, sourceName, drafts.length);
    if (draft) drafts.push(draft);
  }
  return drafts;
}

export function parseTimetableText(text: string, sourceName = 'Timetable'): TimetableDraft[] {
  return rowsToDrafts(rowsFromText(text), sourceName);
}

export function parseTimetableRows(rows: unknown[][], sourceName = 'Timetable'): TimetableDraft[] {
  const stringRows = rows.map((row) =>
    Array.isArray(row) ? row.map((value) => (value instanceof Date ? isoDate(value) : clean(value, 1000))) : [],
  );
  return rowsToDrafts(stringRows, sourceName);
}

export function parseTimetableCsv(text: string, sourceName = 'Timetable'): TimetableDraft[] {
  return rowsToDrafts(parseCsvRows(text), sourceName);
}

export function getTimetableFileKind(file: Pick<File, 'name' | 'type'>): TimetableFileKind | null {
  const name = file.name.toLowerCase();
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  if (!TIMETABLE_FILE_TYPES.includes(extension as TimetableFileKind)) return null;
  const mime = file.type.toLowerCase().split(';')[0].trim();
  const mimeKinds: Record<string, TimetableFileKind[]> = {
    'application/pdf': ['pdf'],
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
    'application/vnd.ms-excel': ['xls'],
    'text/csv': ['csv'],
    'application/csv': ['csv'],
    'image/png': ['png'],
    'image/jpeg': ['jpg', 'jpeg'],
  };
  const accepted = mimeKinds[mime];
  if (accepted && !accepted.includes(extension as TimetableFileKind)) return null;
  return extension as TimetableFileKind;
}

export function validateTimetableFile(file: Pick<File, 'name' | 'size' | 'type'>): TimetableFileKind {
  if (!file.size) throw new Error('The selected timetable file is empty.');
  if (file.size > MAX_TIMETABLE_FILE_BYTES) throw new Error('Timetable files must be 10 MB or smaller.');
  const kind = getTimetableFileKind(file);
  if (!kind) throw new Error('Choose a PDF, XLSX, XLS, CSV, PNG, JPG, or JPEG timetable file.');
  return kind;
}

export function assertTimetableSignature(bytes: Uint8Array, kind: TimetableFileKind): void {
  const ascii = new TextDecoder().decode(bytes.slice(0, 8));
  const valid =
    kind === 'pdf'
      ? ascii.startsWith('%PDF-')
      : kind === 'xlsx'
        ? bytes[0] === 0x50 && bytes[1] === 0x4b
        : kind === 'xls'
          ? (bytes[0] === 0xd0 && bytes[1] === 0xcf) || (bytes[0] === 0x50 && bytes[1] === 0x4b)
          : kind === 'png'
            ? bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            : kind === 'jpg' || kind === 'jpeg'
              ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
              : !bytes.includes(0);
  if (!valid) throw new Error(`The selected file does not contain a valid ${kind.toUpperCase()} payload.`);
}

export function draftToSchedule(draft: TimetableDraft): ScheduleItem | null {
  const cleanDraft = refreshDraftIssues(draft);
  if (cleanDraft.issues.length || cleanDraft.day === null && cleanDraft.recurrence === 'weekly') return null;
  const date = cleanDraft.recurrence === 'once' ? dateValue(cleanDraft.date) : null;
  if (cleanDraft.recurrence === 'once' && !date) return null;
  return {
    id: '',
    title: cleanDraft.subject.trim(),
    day: cleanDraft.day ?? date!.getDay(),
    start: cleanDraft.start,
    end: cleanDraft.end,
    kind: 'class',
    color: '#527da8',
    location: cleanDraft.location || undefined,
    teacher: cleanDraft.teacher || undefined,
    semester: cleanDraft.semester || undefined,
    date: cleanDraft.recurrence === 'once' ? cleanDraft.date : undefined,
    recurrenceStart: cleanDraft.recurrence === 'weekly' ? cleanDraft.recurrenceStart || undefined : undefined,
    recurrenceEnd: cleanDraft.recurrence === 'weekly' ? cleanDraft.recurrenceEnd || undefined : undefined,
    source: 'import',
    importLabel: `Imported · ${cleanDraft.sourceName}`,
  };
}

function normalized(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function overlapRange(
  leftStart: string,
  leftEnd: string,
  rightStart: string,
  rightEnd: string,
): boolean {
  return (!leftStart || !rightEnd || leftStart <= rightEnd) && (!rightStart || !leftEnd || rightStart <= leftEnd);
}

function draftRange(draft: TimetableDraft, reference = new Date()): { start: string; end: string } {
  if (draft.recurrence === 'once') return { start: draft.date, end: draft.date };
  const start = draft.recurrenceStart || isoDate(reference);
  const end = draft.recurrenceEnd || isoDate(addDays(reference, 91));
  return { start, end };
}

function scheduleRange(item: ScheduleItem, reference = new Date()): { start: string; end: string } {
  if (item.date) return { start: item.date, end: item.date };
  return {
    start: item.recurrenceStart || isoDate(reference),
    end: item.recurrenceEnd || isoDate(addDays(reference, 91)),
  };
}

function sameDayOrDate(draft: TimetableDraft, item: ScheduleItem): boolean {
  if (draft.recurrence === 'once') {
    if (item.date) return draft.date === item.date;
    const date = dateValue(draft.date);
    return Boolean(date && item.day === date.getDay());
  }
  if (item.date) {
    const date = dateValue(item.date);
    return Boolean(date && draft.day === date.getDay());
  }
  return draft.day === item.day;
}

export function findImportConflicts(
  drafts: TimetableDraft[],
  existing: ScheduleItem[],
  reference = new Date(),
): Map<string, ImportConflict> {
  const result = new Map<string, ImportConflict>();
  const valid = drafts.map((draft) => ({ draft, schedule: draftToSchedule(draft) })).filter((entry) => entry.schedule);
  for (const { draft } of valid) {
    const duplicate = existing
      .filter((item) => {
        if (normalized(item.title) !== normalized(draft.subject) || item.start !== draft.start || item.end !== draft.end) return false;
        if (!sameDayOrDate(draft, item)) return false;
        const draftWhen = draftRange(draft, reference);
        const itemWhen = scheduleRange(item, reference);
        return overlapRange(draftWhen.start, draftWhen.end, itemWhen.start, itemWhen.end);
      })
      .map((item) => item.title);
    const overlaps = existing
      .filter((item) => {
        if (item.start === draft.start && item.end === draft.end && normalized(item.title) === normalized(draft.subject)) return false;
        const left = minutes(draft.start);
        const right = minutes(item.start);
        const leftEnd = minutes(draft.end);
        const rightEnd = minutes(item.end);
        if (left >= rightEnd || right >= leftEnd || !sameDayOrDate(draft, item)) return false;
        const draftWhen = draftRange(draft, reference);
        const itemWhen = scheduleRange(item, reference);
        return overlapRange(draftWhen.start, draftWhen.end, itemWhen.start, itemWhen.end);
      })
      .map((item) => `${item.title} ${item.start}–${item.end}`);
    for (const other of valid) {
      if (other.draft.id === draft.id) continue;
      if (other.draft.start === draft.start && other.draft.end === draft.end && normalized(other.draft.subject) === normalized(draft.subject) && sameDayOrDate(draft, other.schedule!)) {
        duplicate.push(`Duplicate row: ${other.draft.subject}`);
      }
      const left = minutes(draft.start);
      const right = minutes(other.draft.start);
      if (left < minutes(other.draft.end) && right < minutes(draft.end) && sameDayOrDate(draft, other.schedule!)) {
        overlaps.push(`${other.draft.subject} ${other.draft.start}–${other.draft.end}`);
      }
    }
    result.set(draft.id, { duplicate: Array.from(new Set(duplicate)), overlaps: Array.from(new Set(overlaps)) });
  }
  return result;
}

export function conflictSummary(conflict?: ImportConflict): string {
  if (!conflict) return '';
  const parts = [];
  if (conflict.duplicate.length) parts.push(`${conflict.duplicate.length} possible duplicate${conflict.duplicate.length === 1 ? '' : 's'}`);
  if (conflict.overlaps.length) parts.push(`${conflict.overlaps.length} overlapping session${conflict.overlaps.length === 1 ? '' : 's'}`);
  return parts.join(' · ');
}
