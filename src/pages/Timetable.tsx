import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { TimetableSkeleton } from '../components/shared/Feedback';
import { ActionMenu } from '../components/shared/ActionMenu';
import { useCloudSync } from '../contexts/CloudSync';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Sparkles,
  CalendarDays,
  RefreshCw,
  Upload,
} from '../components/shared/Icons';
import { AISchedule } from '../components/timetable/AISchedule';
import { TimetableImport } from '../components/timetable/TimetableImport';
import type { ScheduleItem } from '../types';
import { addDays, getEventDate, localDate, sameEvent, weekStart } from '../utils/date';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useLocation, useSearch } from 'wouter';
import { COMPACT_CALENDAR_MAX_WIDTH } from '../utils/responsive';
import { paletteAlpha, paletteColor } from '../utils/palette';
import {
  GOOGLE_CALENDAR_CALLBACK_EVENT,
  connectGoogleCalendar,
  consumeGoogleCalendarCallback,
  createGoogleCalendarEvent,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  googleCalendarErrorMessage,
  listGoogleCalendarEvents,
  type GoogleCalendarCallbackStatus,
  type GoogleCalendarEvent,
  type GoogleCalendarStatus,
} from '../services/googleCalendar';
import { isSupabaseConfigured } from '../services/supabase';
import { isNativePlatform } from '../services/platform';

type View = 'day' | 'week' | 'month' | 'agenda';

const DAY_START = 0;
const DAY_END = 24 * 60;
const MINUTES_PER_HOUR = 60;
const PIXELS_PER_MINUTE = 1.1;
const HOUR_HEIGHT = MINUTES_PER_HOUR * PIXELS_PER_MINUTE;

const mins = (value: string) => {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
};

const timeFromMinutes = (minutes: number) => {
  const safeMinutes = Math.max(DAY_START, Math.min(DAY_END, minutes));

  if (safeMinutes === DAY_END) {
    return '24:00';
  }

  return `${String(Math.floor(safeMinutes / 60)).padStart(2, '0')}:${String(
    safeMinutes % 60,
  ).padStart(2, '0')}`;
};

export function Timetable() {
  const { schedule, tasks, preferences, addSchedule, updateSchedule, deleteSchedule } =
    useTracklyStore();
  const { status: cloudStatus } = useCloudSync();
  const [, navigate] = useLocation();
  const search = useSearch();
  const handledWidgetSearch = useRef('');

  const [view, setView] = useState<View>('week');
  const compact = useMediaQuery(`(max-width: ${COMPACT_CALENDAR_MAX_WIDTH}px)`);
  const [cursor, setCursor] = useState(new Date());
  const [add, setAdd] = useState(false);
  const [ai, setAi] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<GoogleCalendarStatus>({
    configured: false,
    connected: false,
  });
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEvent[]>([]);
  const [googleError, setGoogleError] = useState('');
  const [googleNotice, setGoogleNotice] = useState('');
  const [googleStatusLoading, setGoogleStatusLoading] = useState(false);
  const [googleEventsLoading, setGoogleEventsLoading] = useState(false);
  const [googleConnecting, setGoogleConnecting] = useState(false);
  const [googleSaving, setGoogleSaving] = useState(false);
  const [googleRefreshKey, setGoogleRefreshKey] = useState(0);
  const [googleDestination, setGoogleDestination] = useState<'local' | 'google'>('local');
  const [confirmGoogleDisconnect, setConfirmGoogleDisconnect] = useState(false);

  useEffect(() => {
    if (!search || handledWidgetSearch.current === search) return;
    const params = new URLSearchParams(search);
    const date = params.get('date');
    const eventId = params.get('event');
    if (!date && !eventId) return;
    if (cloudStatus === 'idle' || cloudStatus === 'loading') return;
    handledWidgetSearch.current = search;
    let targetDate = date;
    if (eventId?.startsWith('local:')) {
      const match = /^local:(.*):(\d{4}-\d{2}-\d{2})$/.exec(eventId);
      const item = match ? schedule.find((entry) => entry.id === match[1]) : undefined;
      if (item && match) {
        targetDate = match[2];
        setSelected({ ...item, date: match[2] });
      }
    }
    if (targetDate) {
      const parsed = new Date(`${targetDate}T12:00:00`);
      if (!Number.isNaN(parsed.getTime()) && localDate(parsed) === targetDate) {
        setCursor(parsed);
        setView('day');
      }
    }
    navigate('/timetable', { replace: true });
  }, [search, cloudStatus, schedule, navigate]);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(localDate());
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');

  const [selected, setSelected] = useState<ScheduleItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const today = localDate();

  const refreshGoogleStatus = useCallback(async (announce = false) => {
    if (!isSupabaseConfigured) {
      setGoogleStatus({ configured: false, connected: false });
      setGoogleEvents([]);
      if (announce) setGoogleError('Sign in to Trackly before connecting Google Calendar.');
      return;
    }
    setGoogleStatusLoading(true);
    try {
      const next = await getGoogleCalendarStatus();
      setGoogleStatus(next);
      setGoogleError('');
      if (announce) {
        setGoogleNotice(
          next.connected
            ? 'Google Calendar connected. Your local timetable is unchanged.'
            : next.configured
              ? 'Google Calendar is not connected. You can try again.'
              : 'Google Calendar setup is incomplete. Check the server configuration.',
        );
      }
      setGoogleRefreshKey((key) => key + 1);
    } catch (cause) {
      setGoogleStatus((current) => ({ ...current, connected: false }));
      setGoogleError(googleCalendarErrorMessage(cause));
      if (announce) setGoogleNotice('');
    } finally {
      setGoogleStatusLoading(false);
    }
  }, []);

  const handleGoogleCallback = useCallback(
    (status: GoogleCalendarCallbackStatus) => {
      if (status === 'connected') {
        setGoogleNotice('Finishing Google Calendar authorization…');
        setGoogleError('');
        void refreshGoogleStatus(true);
      } else if (status === 'cancelled') {
        setGoogleNotice('Google Calendar authorization was cancelled. You can try again.');
      } else {
        setGoogleError('Google Calendar could not be connected. Please try again.');
      }
    },
    [refreshGoogleStatus],
  );

  useEffect(() => {
    void refreshGoogleStatus();
  }, [refreshGoogleStatus]);

  useEffect(() => {
    const initial = consumeGoogleCalendarCallback();
    if (initial) handleGoogleCallback(initial);
    const listener = (event: Event) => {
      const status = (event as CustomEvent<GoogleCalendarCallbackStatus>).detail;
      if (status === 'connected' || status === 'cancelled' || status === 'error') {
        // The global native listener also persists a status for cold starts.
        // Clear it when an already mounted Timetable receives the event.
        consumeGoogleCalendarCallback();
        handleGoogleCallback(status);
      }
    };
    window.addEventListener(GOOGLE_CALENDAR_CALLBACK_EVENT, listener);
    return () => window.removeEventListener(GOOGLE_CALENDAR_CALLBACK_EVENT, listener);
  }, [handleGoogleCallback]);

  const handleGoogleConnect = async () => {
    setGoogleConnecting(true);
    setGoogleError('');
    setGoogleNotice('');
    try {
      await connectGoogleCalendar(isNativePlatform() ? 'native' : 'web');
    } catch (cause) {
      setGoogleError(googleCalendarErrorMessage(cause));
    } finally {
      setGoogleConnecting(false);
    }
  };

  const handleGoogleDisconnect = async () => {
    setGoogleConnecting(true);
    setGoogleError('');
    try {
      await disconnectGoogleCalendar();
      setGoogleStatus({ configured: true, connected: false });
      setGoogleEvents([]);
      setGoogleNotice('Google Calendar disconnected. Local calendar events were not changed.');
      setConfirmGoogleDisconnect(false);
    } catch (cause) {
      setGoogleError(googleCalendarErrorMessage(cause));
    } finally {
      setGoogleConnecting(false);
    }
  };

  const week = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) =>
        addDays(weekStart(cursor, preferences.weekStartsMonday), index),
      ),
    [cursor, preferences.weekStartsMonday],
  );

  const range =
    view === 'month'
      ? new Intl.DateTimeFormat(undefined, {
          month: 'long',
          year: 'numeric',
        }).format(cursor)
      : view === 'week'
        ? `${new Intl.DateTimeFormat(undefined, {
            month: 'short',
            day: 'numeric',
          }).format(week[0])} — ${new Intl.DateTimeFormat(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }).format(week[6])}`
        : view === 'agenda'
          ? `${new Intl.DateTimeFormat(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }).format(cursor)} — ${new Intl.DateTimeFormat(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }).format(addDays(cursor, 13))}`
          : new Intl.DateTimeFormat(undefined, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            }).format(cursor);

  const move = (amount: number) => {
    setCursor((current) => {
      const next = new Date(current);

      if (view === 'month') {
        next.setMonth(next.getMonth() + amount);
      } else if (view === 'week') {
        next.setDate(next.getDate() + amount * 7);
      } else if (view === 'agenda') {
        next.setDate(next.getDate() + amount * 14);
      } else {
        next.setDate(next.getDate() + amount);
      }

      return next;
    });
  };

  const visible = (dateValue: Date) =>
    schedule
      .filter((item) => sameEvent(item, dateValue))
      .sort((a, b) => mins(a.start) - mins(b.start));

  const calendarDays = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);

    const startOfCalendar = weekStart(first, preferences.weekStartsMonday);

    return Array.from({ length: 42 }, (_, index) => addDays(startOfCalendar, index));
  }, [cursor, preferences.weekStartsMonday]);

  const googleRange = useMemo(() => {
    let rawStart = cursor;
    let rawEnd = addDays(cursor, 1);
    if (view === 'week') {
      rawStart = week[0];
      rawEnd = addDays(week[6], 1);
    } else if (view === 'month') {
      rawStart = calendarDays[0];
      rawEnd = addDays(calendarDays[41], 1);
    } else if (view === 'agenda') {
      rawEnd = addDays(cursor, 14);
    }
    const startOfDay = (value: Date) =>
      new Date(value.getFullYear(), value.getMonth(), value.getDate());
    const start = startOfDay(rawStart);
    const end = startOfDay(rawEnd);
    return { start: start.toISOString(), end: (end > start ? end : addDays(start, 1)).toISOString() };
  }, [calendarDays, cursor, view, week]);

  useEffect(() => {
    if (!googleStatus.connected) {
      setGoogleEvents([]);
      return;
    }
    let active = true;
    setGoogleEventsLoading(true);
    listGoogleCalendarEvents(googleRange.start, googleRange.end)
      .then((events) => {
        if (!active) return;
        setGoogleEvents(events);
        setGoogleError('');
      })
      .catch((cause) => {
        if (active) setGoogleError(googleCalendarErrorMessage(cause));
      })
      .finally(() => {
        if (active) setGoogleEventsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [googleRange.end, googleRange.start, googleRefreshKey, googleStatus.connected]);

  const handleDelete = () => {
    if (!selected) return;

    deleteSchedule(selected.id);
    setConfirmDelete(false);
    setSelected(null);
  };

  const resetAddForm = () => {
    setTitle('');
    setDate(localDate());
    setStart('09:00');
    setEnd('10:00');
    setGoogleDestination('local');
  };

  const saveNewEvent = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle || mins(end) <= mins(start)) return;

    if (googleDestination === 'google') {
      if (!googleStatus.connected) {
        setGoogleError('Connect Google Calendar before saving to Google.');
        return;
      }
      const startDate = new Date(`${date}T${start}:00`);
      const endDate = new Date(`${date}T${end}:00`);
      if (
        Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime()) ||
        endDate <= startDate
      ) {
        setGoogleError('Choose a valid date and time for the Google Calendar event.');
        return;
      }
      setGoogleSaving(true);
      setGoogleError('');
      try {
        await createGoogleCalendarEvent({
          title: trimmedTitle,
          start: startDate.toISOString(),
          end: endDate.toISOString(),
          location: 'Calendar session',
        });
        setGoogleNotice('Event added to Google Calendar. Your local timetable was not changed.');
        setGoogleRefreshKey((key) => key + 1);
        resetAddForm();
        setAdd(false);
      } catch (cause) {
        setGoogleError(googleCalendarErrorMessage(cause));
      } finally {
        setGoogleSaving(false);
      }
      return;
    }

    const chosen = new Date(`${date}T00:00:00`);
    addSchedule({
      title: trimmedTitle,
      day: chosen.getDay(),
      date,
      start,
      end,
      kind: 'study',
      color: '#54a580',
      location: 'Calendar session',
    });
    resetAddForm();
    setAdd(false);
  };

  return (
    <Page
      title="Calendar"
      eyebrow={range}
      headerClassName="calendar-page-header"
      actions={
        <div className="calendar-actions">
          <div className="calendar-navigation" aria-label="Calendar navigation">
            <button
              className="icon-button calendar-arrow"
              onClick={() => move(-1)}
              aria-label="Previous"
            >
              <ChevronLeft size={19} />
            </button>
            <button className="btn btn-soft calendar-today" onClick={() => setCursor(new Date())}>
              Today
            </button>
            <button
              className="icon-button calendar-arrow"
              onClick={() => move(1)}
              aria-label="Next"
            >
              <ChevronRight size={19} />
            </button>
          </div>
          <ActionMenu
            label="Calendar actions: ask AI or add"
            actions={[
              {
                id: 'ask-ai',
                label: 'Ask AI',
                icon: <Sparkles size={17} />,
                onSelect: () => setAi(true),
              },
              {
                id: 'google-calendar',
                label: googleStatus.connected ? 'Refresh Google Calendar' : 'Connect Google Calendar',
                icon: googleStatus.connected ? <RefreshCw size={17} /> : <CalendarDays size={17} />,
                onSelect: () => {
                  if (googleStatus.connected) {
                    setGoogleRefreshKey((key) => key + 1);
                  } else {
                    void handleGoogleConnect();
                  }
                },
              },
              {
                id: 'import-timetable',
                label: 'Import Timetable',
                icon: <Upload size={17} />,
                onSelect: () => setImportOpen(true),
              },
              {
                id: 'add',
                label: 'Add',
                icon: <Plus size={17} />,
                onSelect: () => {
                  resetAddForm();
                  setAdd(true);
                },
              },
            ]}
          />
        </div>
      }
    >
      <section className="card google-calendar-panel" aria-labelledby="google-calendar-heading">
        <div className="google-calendar-panel-heading">
          <div>
            <span className="eyebrow">GOOGLE CALENDAR</span>
            <h2 id="google-calendar-heading">Your events, in one place</h2>
            <p>
              {googleStatusLoading
                ? 'Checking your Google Calendar connection…'
                : googleStatus.connected
                  ? 'Connected. Google events below are read-only; local sessions stay separate.'
                  : 'Connect Google separately to view and create events. Your local timetable still works.'}
            </p>
          </div>
          <div className="google-calendar-panel-actions">
            {googleStatus.connected ? (
              <>
                <button
                  type="button"
                  className="btn btn-soft"
                  disabled={googleEventsLoading}
                  onClick={() => setGoogleRefreshKey((key) => key + 1)}
                >
                  <RefreshCw size={16} /> Refresh
                </button>
                <button
                  type="button"
                  className="btn btn-soft"
                  disabled={googleConnecting}
                  onClick={() => setConfirmGoogleDisconnect(true)}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={googleConnecting || googleStatusLoading}
                onClick={() => void handleGoogleConnect()}
              >
                <CalendarDays size={16} />
                {googleConnecting ? 'Opening Google…' : 'Connect Google Calendar'}
              </button>
            )}
          </div>
        </div>
        <p className="google-calendar-security-note">
          Google authorization is separate from Trackly sign-in. Tokens remain encrypted on the server.
        </p>
        {googleError && (
          <p className="form-error google-calendar-message" role="alert">
            {googleError}
          </p>
        )}
        {googleNotice && (
          <p className="google-calendar-message google-calendar-success" role="status">
            {googleNotice}
          </p>
        )}
        {googleStatus.connected && (
          <div className="google-calendar-events">
            <h3>Events in this view</h3>
            {googleEventsLoading ? (
              <p className="muted">Loading Google events…</p>
            ) : googleEvents.length ? (
              <ul>
                {googleEvents.map((event) => {
                  const link = safeGoogleEventLink(event.htmlLink);
                  return (
                    <li key={event.id || `${event.summary}-${event.start?.dateTime || event.start?.date}`}>
                      <div>
                        <b>{event.summary || 'Untitled event'}</b>
                        <time>{formatGoogleEventTime(event)}</time>
                        {event.location && <small>{event.location}</small>}
                      </div>
                      {link && (
                        <a href={link} target="_blank" rel="noreferrer" aria-label={`Open ${event.summary} in Google Calendar`}>
                          Open
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted">No Google events in this view.</p>
            )}
          </div>
        )}
      </section>

      <div className="calendar-views" role="tablist">
        {(['day', 'week', 'month', 'agenda'] as View[]).map((item) => (
          <button
            role="tab"
            aria-selected={view === item}
            className={view === item ? 'active' : ''}
            key={item}
            onClick={() => setView(item)}
          >
            {item === 'agenda' ? 'Hours' : item[0].toUpperCase() + item.slice(1)}
          </button>
        ))}
      </div>

      {cloudStatus === 'loading' && <TimetableSkeleton />}

      {view === 'week' &&
        cloudStatus !== 'loading' &&
        (compact ? (
          <MobileWeek
            dates={week}
            today={today}
            schedule={schedule}
            tasks={tasks}
            onEdit={setSelected}
          />
        ) : (
          <WeekGrid
            dates={week}
            today={today}
            schedule={schedule}
            tasks={tasks}
            onEdit={setSelected}
            onMove={(id, changes) => updateSchedule(id, changes)}
          />
        ))}

      {view === 'day' && cloudStatus !== 'loading' && (
        <DayView
          date={cursor}
          events={visible(cursor)}
          tasks={tasks.filter((task) => task.due === localDate(cursor))}
        />
      )}

      {view === 'month' && cloudStatus !== 'loading' && (
        <MonthView
          days={calendarDays}
          cursor={cursor}
          events={visible}
          tasks={tasks}
          onPick={(day) => {
            setCursor(day);
            setView('day');
          }}
        />
      )}

      {view === 'agenda' && cloudStatus !== 'loading' && <Agenda start={cursor} events={visible} />}

      {ai && <AISchedule onClose={() => setAi(false)} />}
      {importOpen && <TimetableImport onClose={() => setImportOpen(false)} />}

      {selected && (
        <Modal
          title="Edit calendar session"
          onClose={() => {
            setConfirmDelete(false);
            setSelected(null);
          }}
        >
          <div className="stack-form">
            {selected.source === 'import' && (
              <p className="imported-event-label">{selected.importLabel || 'Imported timetable session'}</p>
            )}
            <input
              className="input"
              aria-label="Session title"
              value={selected.title}
              onChange={(event) =>
                setSelected({
                  ...selected,
                  title: event.target.value,
                })
              }
            />

            <input
              className="input"
              type="date"
              aria-label="Session date"
              value={selected.date || getEventDate(selected, cursor, preferences.weekStartsMonday)}
              onChange={(event) => {
                const value = event.target.value;

                if (!value) return;

                const selectedDate = new Date(`${value}T00:00:00`);

                setSelected({
                  ...selected,
                  date: value,
                  day: selectedDate.getDay(),
                });
              }}
            />

            <div className="form-row">
              <input
                className="input"
                type="time"
                aria-label="Session start time"
                value={selected.start}
                onChange={(event) =>
                  setSelected({
                    ...selected,
                    start: event.target.value,
                  })
                }
              />

              <input
                className="input"
                type="time"
                aria-label="Session end time"
                value={selected.end}
                onChange={(event) =>
                  setSelected({
                    ...selected,
                    end: event.target.value,
                  })
                }
              />
            </div>

            <div className="button-row">
              <button
                className="btn btn-primary"
                onClick={() => {
                  if (!selected.title.trim() || mins(selected.end) <= mins(selected.start)) {
                    return;
                  }

                  updateSchedule(selected.id, selected);
                  setSelected(null);
                }}
              >
                Save changes
              </button>

              <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={17} /> Delete
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmDelete && selected && (
        <ConfirmDialog
          title="Delete this calendar session?"
          description={`“${selected.title}” will be removed from your timetable. This action cannot be undone.`}
          confirmLabel="Yes, delete"
          cancelLabel="Cancel"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}

      {add && (
        <Modal title="Add to calendar" onClose={() => setAdd(false)}>
          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveNewEvent();
            }}
          >
            <input
              autoFocus
              className="input"
              aria-label="Session title"
              placeholder="Class, study session, or event"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />

            <input
              className="input"
              type="date"
              aria-label="Session date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />

            <div className="form-row">
              <input
                className="input"
                type="time"
                aria-label="Start time"
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />

              <input
                className="input"
                type="time"
                aria-label="End time"
                value={end}
                onChange={(event) => setEnd(event.target.value)}
              />
            </div>

            {googleStatus.connected && (
              <div className="google-event-destination">
                <label htmlFor="google-event-destination">Save event to</label>
                <select
                  id="google-event-destination"
                  className="input"
                  value={googleDestination}
                  onChange={(event) => setGoogleDestination(event.target.value as 'local' | 'google')}
                >
                  <option value="local">Trackly calendar (local)</option>
                  <option value="google">Google Calendar</option>
                </select>
              </div>
            )}
            {add && googleError && (
              <p className="form-error" role="alert">
                {googleError}
              </p>
            )}
            <button className="btn btn-primary btn-add" type="submit" disabled={googleSaving}>
              {googleSaving
                ? 'Saving…'
                : googleDestination === 'google' && googleStatus.connected
                  ? 'Add to Google Calendar'
                  : 'Add to calendar'}
            </button>
          </form>
        </Modal>
      )}

      {confirmGoogleDisconnect && (
        <Modal
          title="Disconnect Google Calendar?"
          onClose={() => setConfirmGoogleDisconnect(false)}
        >
          <div className="stack-form">
            <p>
              This removes Trackly’s server-side Google authorization. Events already in Google
              Calendar and your local timetable will not be deleted.
            </p>
            <div className="button-row">
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => setConfirmGoogleDisconnect(false)}
              >
                Keep connected
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={googleConnecting}
                onClick={() => void handleGoogleDisconnect()}
              >
                {googleConnecting ? 'Disconnecting…' : 'Disconnect'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Page>
  );
}

function formatGoogleEventTime(event: GoogleCalendarEvent): string {
  const format = (value: GoogleCalendarEvent['start']) => {
    const raw = value?.dateTime || value?.date;
    if (!raw) return 'Time not provided';
    const parsed = value?.date ? new Date(`${raw}T00:00:00`) : new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    const options: Intl.DateTimeFormatOptions = value?.dateTime
      ? { dateStyle: 'medium', timeStyle: 'short' }
      : { dateStyle: 'medium' };
    return new Intl.DateTimeFormat(undefined, options).format(parsed);
  };
  return `${format(event.start)} – ${format(event.end)}`;
}

function safeGoogleEventLink(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function MobileWeek({
  dates,
  today,
  schedule,
  tasks,
  onEdit,
}: {
  dates: Date[];
  today: string;
  schedule: ScheduleItem[];
  tasks: Array<{ id: string; title: string; due?: string; status?: string }>;
  onEdit: (item: ScheduleItem) => void;
}) {
  return (
    <div className="mobile-week" aria-label="Weekly schedule">
      {dates.map((date) => {
        const dateKey = localDate(date);
        const events = schedule
          .filter((item) => sameEvent(item, date))
          .sort((a, b) => mins(a.start) - mins(b.start));
        const due = tasks.filter((task) => task.due === dateKey && task.status !== 'done');
        return (
          <section
            className={'card mobile-week-day' + (dateKey === today ? ' today' : '')}
            key={dateKey}
          >
            <header>
              <h2>{new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date)}</h2>
              <span>
                {new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(
                  date,
                )}
              </span>
            </header>
            <div className="mobile-week-events">
              {events.map((item) => (
                <button
                  type="button"
                  className="mobile-week-event"
                  key={item.id}
                  style={{ borderColor: paletteColor(item.color) }}
                  onClick={() => onEdit(item)}
                  aria-label={`Edit ${item.title}, ${item.start} to ${item.end}`}
                >
                  <time>
                    {item.start}–{item.end}
                  </time>
                  <span>
                    <b>{item.title}</b>
                    <small>{item.location || item.kind}</small>
                  </span>
                </button>
              ))}
              {due.map((task) => (
                <p className="mobile-week-task" key={task.id}>
                  Due: {task.title}
                </p>
              ))}
              {!events.length && !due.length && (
                <p className="mobile-week-empty">Nothing scheduled. Enjoy the open space.</p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function WeekGrid({
  dates,
  today,
  schedule,
  tasks,
  onEdit,
  onMove,
}: {
  dates: Date[];
  today: string;
  schedule: ScheduleItem[];
  tasks: Array<{
    id: string;
    title: string;
    due?: string;
    status?: string;
  }>;
  onEdit: (item: ScheduleItem) => void;
  onMove: (id: string, changes: Partial<ScheduleItem>) => void;
}) {
  const now = new Date();
  const current = now.getHours() * 60 + now.getMinutes();

  return (
    <div className="card timetable-card">
      <div className="timetable-grid">
        <div className="timetable-head">
          <div />

          {dates.map((date) => (
            <div
              key={localDate(date)}
              className={'day-head ' + (localDate(date) === today ? 'today' : '')}
            >
              {new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date)}

              <div>{date.getDate()}</div>
            </div>
          ))}
        </div>

        <div className="timetable-body">
          <div className="timetable-hours" aria-hidden="true">
            {Array.from({ length: 24 }, (_, hour) => (
              <span
                className="hour"
                key={hour}
                style={{
                  top: hour * HOUR_HEIGHT,
                }}
              >
                {String(hour).padStart(2, '0')}:00
              </span>
            ))}
          </div>

          <div className="timetable-events">
            {Array.from({ length: 25 }, (_, hour) => (
              <div
                key={`line-${hour}`}
                style={{
                  position: 'absolute',
                  top: hour * HOUR_HEIGHT,
                  left: 56,
                  right: 0,
                  borderTop: '1px solid var(--t-border)',
                  pointerEvents: 'none',
                }}
              />
            ))}

            {schedule.map((item) => {
              const column = dates.findIndex((date) => sameEvent(item, date));

              if (column < 0) return null;

              const startMinutes = mins(item.start);
              const endMinutes = Math.min(DAY_END, mins(item.end));

              const isNow =
                localDate(dates[column]) === today &&
                startMinutes <= current &&
                endMinutes > current;

              return (
                <EventBlock
                  key={item.id}
                  item={item}
                  col={column}
                  dates={dates}
                  active={isNow}
                  onEdit={onEdit}
                  onMove={onMove}
                />
              );
            })}

            {tasks
              .filter(
                (task) =>
                  task.due &&
                  dates.some((date) => localDate(date) === task.due) &&
                  task.status !== 'done',
              )
              .map((task) => {
                const column = dates.findIndex((date) => localDate(date) === task.due);

                return (
                  <div
                    className="calendar-task"
                    key={task.id}
                    style={{
                      position: 'absolute',
                      left: `calc(56px + (100% - 56px) / 7 * ${column})`,
                    }}
                  >
                    • {task.title}
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}

function EventBlock({
  item,
  col,
  dates,
  active,
  onEdit,
  onMove,
}: {
  item: ScheduleItem;
  col: number;
  dates: Date[];
  active: boolean;
  onEdit: (item: ScheduleItem) => void;
  onMove: (id: string, changes: Partial<ScheduleItem>) => void;
}) {
  const startMinutes = mins(item.start);
  const endMinutes = Math.min(DAY_END, mins(item.end));

  const top = startMinutes * PIXELS_PER_MINUTE;

  const height = Math.max((endMinutes - startMinutes) * PIXELS_PER_MINUTE, 34);

  const [offset, setOffset] = useState({
    x: 0,
    y: 0,
  });

  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    grabOffsetY: number;
    body: HTMLElement;
    moved: boolean;
  } | null>(null);

  const ignoreClick = useRef(false);

  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;

    const body = event.currentTarget.closest('.timetable-body');

    if (!(body instanceof HTMLElement)) return;

    const bounds = event.currentTarget.getBoundingClientRect();

    event.currentTarget.setPointerCapture(event.pointerId);

    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabOffsetY: event.clientY - bounds.top,
      body,
      moved: false,
    };
  };

  const moveDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;

    if (!current || current.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - current.startX;

    const deltaY = event.clientY - current.startY;

    if (Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4) {
      current.moved = true;
    }

    if (current.moved) {
      setOffset({
        x: deltaX,
        y: deltaY,
      });
    }
  };

  const finishDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;

    if (!current || current.pointerId !== event.pointerId) {
      return;
    }

    drag.current = null;
    setOffset({ x: 0, y: 0 });

    if (!current.moved) return;

    ignoreClick.current = true;

    window.setTimeout(() => {
      ignoreClick.current = false;
    }, 0);

    const bounds = current.body.getBoundingClientRect();

    const columnWidth = (bounds.width - 56) / 7;

    const nextColumn = Math.max(
      0,
      Math.min(6, Math.floor((event.clientX - bounds.left - 56) / columnWidth)),
    );

    const duration = endMinutes - startMinutes;

    const dropTop = event.clientY - bounds.top + current.body.scrollTop - current.grabOffsetY;

    // Snap to 30 minutes.
    const snappedStart = Math.round(dropTop / (30 * PIXELS_PER_MINUTE)) * 30;

    const nextStart = Math.max(DAY_START, Math.min(DAY_END - duration, snappedStart));

    const nextDate = dates[nextColumn];

    onMove(item.id, {
      day: nextDate.getDay(),
      start: timeFromMinutes(nextStart),
      end: timeFromMinutes(nextStart + duration),
      ...(item.date
        ? {
            date: localDate(nextDate),
          }
        : {}),
    });
  };

  return (
    <button
      type="button"
      onPointerDown={beginDrag}
      onPointerMove={moveDrag}
      onPointerUp={finishDrag}
      onPointerCancel={() => {
        drag.current = null;
        setOffset({ x: 0, y: 0 });
      }}
      onClick={() => {
        if (!ignoreClick.current) {
          onEdit(item);
        }
      }}
      className={'timetable-event ' + (active ? 'active ' : '')}
      style={{
        position: 'absolute',
        left: `calc(56px + (100% - 56px) / 7 * ${col})`,
        top,
        width: 'calc((100% - 56px) / 7 - 8px)',
        height,
        borderColor: paletteColor(item.color),
        background: paletteAlpha(item.color),
        transform:
          offset.x || offset.y ? `translate(${offset.x}px, ${offset.y}px) scale(1.03)` : undefined,
      }}
    >
      <b>{item.title}</b>

      <span>
        {item.start}–{item.end}
      </span>

      {item.source === 'import' && <small className="imported-event-label">{item.importLabel || 'Imported'}</small>}
      {active && <em>Now</em>}
    </button>
  );
}

function DayView({
  date,
  events,
  tasks,
}: {
  date: Date;
  events: ScheduleItem[];
  tasks: Array<{
    id: string;
    title: string;
  }>;
}) {
  return (
    <section className="card day-view">
      <div className="day-scroll">
        {Array.from({ length: 24 }, (_, hour) => (
          <div className="day-hour" key={hour}>
            <span>{String(hour).padStart(2, '0')}:00</span>

            <div>
              {events
                .filter((event) => Math.floor(mins(event.start) / 60) === hour)
                .map((event) => (
                  <article
                    key={event.id}
                    style={{
                      borderColor: paletteColor(event.color),
                    }}
                  >
                    <b>{event.title}</b>

                    <small>
                      {event.start}–{event.end}
                    </small>
                  </article>
                ))}
            </div>
          </div>
        ))}
      </div>

      {tasks.length > 0 && (
        <div className="day-tasks">
          <b>
            Tasks due on{' '}
            {new Intl.DateTimeFormat(undefined, {
              month: 'short',
              day: 'numeric',
            }).format(date)}
          </b>

          {tasks.map((task) => (
            <span key={task.id}>• {task.title}</span>
          ))}
        </div>
      )}
    </section>
  );
}

function MonthView({
  days,
  cursor,
  events,
  tasks,
  onPick,
}: {
  days: Date[];
  cursor: Date;
  events: (date: Date) => ScheduleItem[];
  tasks: Array<{
    id: string;
    title: string;
    due?: string;
  }>;
  onPick: (date: Date) => void;
}) {
  return (
    <section className="card month-view">
      <div className="month-head">
        {days.slice(0, 7).map((date) => (
          <b key={localDate(date)}>
            {new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date)}
          </b>
        ))}
      </div>

      <div className="month-grid">
        {days.map((date) => {
          const inMonth =
            date.getMonth() === cursor.getMonth() && date.getFullYear() === cursor.getFullYear();

          const items = events(date);

          const due = tasks.filter((task) => task.due === localDate(date));

          return (
            <button
              className={!inMonth ? 'muted-day' : ''}
              onClick={() => onPick(date)}
              key={localDate(date)}
            >
              <span className="month-day-number">
                {date.getDate()}
                <small className="month-day-label">
                  {new Intl.DateTimeFormat(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  }).format(date)}
                </small>
              </span>

              <span className="month-day-events">
                {items.slice(0, 2).map((event) => (
                  <i
                    key={event.id}
                    style={{
                      background: paletteColor(event.color),
                    }}
                  >
                    {event.title}
                  </i>
                ))}

                {due.slice(0, 1).map((task) => (
                  <em key={task.id}>• {task.title}</em>
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Agenda({ start, events }: { start: Date; events: (date: Date) => ScheduleItem[] }) {
  const days = Array.from({ length: 14 }, (_, index) => addDays(start, index));

  return (
    <section className="card agenda-view">
      {days.map((date) => (
        <div key={localDate(date)}>
          <h3>
            {new Intl.DateTimeFormat(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            }).format(date)}
          </h3>

          {events(date).length ? (
            events(date).map((event) => (
              <article
                key={event.id}
                style={{
                  borderColor: paletteColor(event.color),
                }}
              >
                <b>
                  {event.start} · {event.title}
                </b>

                <span>
                  {event.end} · {event.location || 'Scheduled'}
                </span>
              </article>
            ))
          ) : (
            <p className="muted">Nothing scheduled</p>
          )}
        </div>
      ))}
    </section>
  );
}
