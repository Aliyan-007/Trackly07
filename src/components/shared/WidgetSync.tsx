import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useCloudSync } from '../../contexts/CloudSync';
import { useTracklyStore } from '../../stores/useTracklyStore';
import { isAndroidPlatform } from '../../services/platform';
import {
  GOOGLE_CALENDAR_CALLBACK_EVENT,
  GOOGLE_CALENDAR_CONNECTION_EVENT,
  getGoogleCalendarStatus,
  isGoogleCalendarAuthorizationFailure,
  listGoogleCalendarEvents,
  type GoogleCalendarEvent,
  type GoogleCalendarConnection,
} from '../../services/googleCalendar';
import {
  addWidgetWorkspaceListener,
  clearWidgetSnapshot,
  publishDailyQuote,
  publishWidgetSnapshot,
  publishWidgetTheme,
} from '../../services/widgetBridge';
import { addDays, localDate } from '../../utils/date';
import { buildWidgetSnapshot, type WidgetCalendarState } from '../../utils/widgetProjection';
import { buildDailyQuoteSnapshot } from '../../utils/dailyQuoteProjection';
import { quoteIndexForDate, quoteOfTheDay } from '../../utils/quotes';

const disconnectedCalendar: WidgetCalendarState = {
  configured: false,
  connected: false,
  authorizationExpired: false,
  unavailable: false,
};

/** Event-driven native projection sync; web builds intentionally do nothing. */
export function WidgetSync() {
  const native = isAndroidPlatform();
  const { user, loading, configured } = useAuth();
  const { status: cloudStatus, online, retry } = useCloudSync();
  const ownerId = useTracklyStore((state) => state.ownerId);
  const tasks = useTracklyStore((state) => state.tasks);
  const habits = useTracklyStore((state) => state.habits);
  const schedule = useTracklyStore((state) => state.schedule);
  const theme = useTracklyStore((state) => state.preferences.theme);
  const widgetSync = useTracklyStore((state) => state.preferences.widgetSync);
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEvent[]>([]);
  const [calendar, setCalendar] = useState<WidgetCalendarState>(disconnectedCalendar);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarRevision, setCalendarRevision] = useState(0);
  const [quoteDate, setQuoteDate] = useState(() => localDate());
  const previousAuthOwner = useRef<string | null>(ownerId);

  // Appearance is independent of private widget sharing and authentication.
  // This keeps all five widgets on Trackly's saved theme, never Android dark mode.
  useEffect(() => {
    if (!native) return;
    void publishWidgetTheme(theme).catch(() => undefined);
  }, [native, theme]);

  // The quote is public and account-independent. A local midnight timer keeps
  // an open app current; Android's inexact alarm handles closed-app refreshes.
  useEffect(() => {
    if (!native) return;
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = window.setTimeout(
      () => setQuoteDate(localDate()),
      Math.max(1_000, nextMidnight.getTime() - now.getTime() + 1_000),
    );
    return () => window.clearTimeout(timer);
  }, [native, quoteDate]);

  useEffect(() => {
    if (!native) return;
    const snapshot = buildDailyQuoteSnapshot({
      quote: quoteOfTheDay(),
      index: quoteIndexForDate(),
      enabled: widgetSync.dailyQuote,
      theme,
      stale: !online,
    });
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void publishDailyQuote(snapshot).catch(() => undefined);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    native,
    widgetSync.dailyQuote,
    widgetSync.enabled,
    theme,
    online,
    ownerId,
    user?.id,
    quoteDate,
  ]);

  // Keep a same-owner offline cache, but wipe it on logout or any identity
  // change—even when the stored owner changed while auth was restoring.
  useEffect(() => {
    if (!native || loading) return;
    const nextOwner = configured && user ? user.id : '';
    if (previousAuthOwner.current !== nextOwner || ownerId !== nextOwner) {
      previousAuthOwner.current = nextOwner;
      setCalendarEvents([]);
      setCalendar(disconnectedCalendar);
      setCalendarLoading(false);
      void clearWidgetSnapshot().catch(() => undefined);
    }
  }, [native, loading, configured, user, ownerId]);

  useEffect(() => {
    if (!online) setCalendarLoading(false);
  }, [online]);

  // Fetch Google only when an authenticated workspace is ready, the schedule or
  // connection changes, or a native write/resume explicitly requests a refresh.
  useEffect(() => {
    if (
      !native ||
      loading ||
      !configured ||
      !user ||
      ownerId !== user.id ||
      cloudStatus === 'idle' ||
      cloudStatus === 'loading' ||
      !online ||
      !widgetSync.enabled ||
      !widgetSync.calendar
    ) {
      if (!widgetSync.enabled || !widgetSync.calendar) setCalendarEvents([]);
      return;
    }
    let active = true;
    const refresh = async () => {
      setCalendarLoading(true);
      try {
        const status = await getGoogleCalendarStatus();
        if (!active) return;
        const nextCalendar: WidgetCalendarState = {
          configured: status.configured,
          connected: status.connected,
          authorizationExpired: false,
          unavailable: false,
        };
        setCalendar(nextCalendar);
        if (!status.connected) {
          setCalendarEvents([]);
          return;
        }
        const now = new Date();
        const events = await listGoogleCalendarEvents(
          now.toISOString(),
          addDays(now, 14).toISOString(),
        );
        if (!active) return;
        setCalendarEvents(events);
        setCalendar(nextCalendar);
      } catch (cause) {
        if (!active) return;
        const expired = isGoogleCalendarAuthorizationFailure(cause);
        setCalendar((current) => ({
          ...current,
          connected: expired ? false : current.connected,
          authorizationExpired: expired,
          unavailable: !expired,
        }));
        if (expired) setCalendarEvents([]);
      } finally {
        if (active) setCalendarLoading(false);
      }
    };
    void refresh();
    return () => {
      active = false;
    };
  }, [
    native,
    loading,
    configured,
    user,
    ownerId,
    cloudStatus,
    online,
    calendarRevision,
    schedule,
    widgetSync.enabled,
    widgetSync.calendar,
  ]);

  // Publish only real, owner-matched workspace data. Seed/demo rows are never
  // sent while auth or cloud hydration is unresolved.
  useEffect(() => {
    if (!native || loading || !configured || !user || ownerId !== user.id) return;
    if (cloudStatus === 'idle' || cloudStatus === 'loading') return;
    if (!widgetSync.enabled) {
      void clearWidgetSnapshot().catch(() => undefined);
      return;
    }
    const snapshot = buildWidgetSnapshot({
      ownerId: user.id,
      tasks,
      habits,
      schedule,
      googleEvents: calendarEvents,
      calendar,
      theme,
      stale: !online || cloudStatus === 'error' || calendar.unavailable || calendarLoading,
      widgetSync,
    });
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void publishWidgetSnapshot(snapshot).catch(() => undefined);
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    native,
    loading,
    configured,
    user,
    ownerId,
    cloudStatus,
    online,
    tasks,
    habits,
    schedule,
    theme,
    calendarEvents,
    calendar,
    calendarLoading,
    widgetSync.enabled,
    widgetSync.tasks,
    widgetSync.habits,
    widgetSync.calendar,
  ]);

  // Native task/habit writes notify only the owner id. Refresh the existing
  // cloud and Google services, then publish the resulting real projection.
  useEffect(() => {
    if (!native || !user) return;
    let disposed = false;
    let handle: { remove: () => Promise<void> } | null = null;
    void addWidgetWorkspaceListener((event) => {
      if (disposed || event.ownerId !== user.id) return;
      setCalendarRevision((value) => value + 1);
      retry();
    })
      .then((registered) => {
        if (disposed) void registered?.remove();
        else handle = registered;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      if (handle) void handle.remove();
    };
  }, [native, user, retry]);

  useEffect(() => {
    if (!native) return;
    const refresh = () => setCalendarRevision((value) => value + 1);
    const connectionChanged = (event: Event) => {
      const detail = (event as CustomEvent<GoogleCalendarConnection>).detail;
      if (detail && !detail.connected) {
        setCalendarEvents([]);
        setCalendar(disconnectedCalendar);
      }
      refresh();
    };
    window.addEventListener('trackly:resume', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener(GOOGLE_CALENDAR_CALLBACK_EVENT, refresh);
    window.addEventListener(GOOGLE_CALENDAR_CONNECTION_EVENT, connectionChanged);
    return () => {
      window.removeEventListener('trackly:resume', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener(GOOGLE_CALENDAR_CALLBACK_EVENT, refresh);
      window.removeEventListener(GOOGLE_CALENDAR_CONNECTION_EVENT, connectionChanged);
    };
  }, [native]);

  return null;
}
