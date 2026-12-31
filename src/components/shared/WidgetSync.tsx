import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useCloudSync } from '../../contexts/CloudSync';
import { useTracklyStore } from '../../stores/useTracklyStore';
import { isAndroidPlatform } from '../../services/platform';
import {
  GOOGLE_CALENDAR_CALLBACK_EVENT,
  getGoogleCalendarStatus,
  googleCalendarErrorMessage,
  listGoogleCalendarEvents,
  type GoogleCalendarEvent,
} from '../../services/googleCalendar';
import {
  addWidgetWorkspaceListener,
  clearWidgetSnapshot,
  publishWidgetSnapshot,
} from '../../services/widgetBridge';
import { addDays } from '../../utils/date';
import {
  buildWidgetSnapshot,
  type WidgetCalendarState,
} from '../../utils/widgetProjection';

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
  const previousAuthOwner = useRef<string | null>(null);

  // A confirmed logout or identity change wipes the native projection. During
  // initial auth restoration we retain the last safe cache for offline display.
  useEffect(() => {
    if (!native || loading) return;
    const nextOwner = configured && user ? user.id : '';
    if (previousAuthOwner.current === null) {
      previousAuthOwner.current = nextOwner;
      if (!nextOwner) {
        setCalendarEvents([]);
        setCalendar(disconnectedCalendar);
        setCalendarLoading(false);
        void clearWidgetSnapshot().catch(() => undefined);
      }
      return;
    }
    if (previousAuthOwner.current !== nextOwner) {
      previousAuthOwner.current = nextOwner;
      setCalendarEvents([]);
      setCalendar(disconnectedCalendar);
      setCalendarLoading(false);
      void clearWidgetSnapshot().catch(() => undefined);
    }
  }, [native, loading, configured, user]);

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
        const message = googleCalendarErrorMessage(cause).toLowerCase();
        const expired =
          message.includes('reauth') ||
          message.includes('reconnect') ||
          message.includes('expired') ||
          message.includes('invalid token') ||
          message.includes('sign in again');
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
    window.addEventListener('trackly:resume', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener(GOOGLE_CALENDAR_CALLBACK_EVENT, refresh);
    return () => {
      window.removeEventListener('trackly:resume', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener(GOOGLE_CALENDAR_CALLBACK_EVENT, refresh);
    };
  }, [native]);

  return null;
}
