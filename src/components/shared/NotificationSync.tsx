import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useCloudSync } from '../../contexts/CloudSync';
import { useTracklyStore } from '../../stores/useTracklyStore';
import { isAndroidPlatform } from '../../services/platform';
import {
  GOOGLE_CALENDAR_CALLBACK_EVENT,
  GOOGLE_CALENDAR_CONNECTION_EVENT,
  getGoogleCalendarStatus,
  listGoogleCalendarEvents,
  type GoogleCalendarEvent,
  type GoogleCalendarConnection,
} from '../../services/googleCalendar';
import {
  NOTIFICATION_STATUS_EVENT,
  clearReminderNotifications,
  publishReminderPayload,
  restoreReminderNotifications,
  type NativeNotificationResult,
} from '../../services/notificationBridge';
import { buildReminderPayload } from '../../services/notificationProjection';
import { addDays } from '../../utils/date';

const announce = (result: NativeNotificationResult | null) => {
  if (result) {
    window.dispatchEvent(
      new CustomEvent<NativeNotificationResult>(NOTIFICATION_STATUS_EVENT, { detail: result }),
    );
  }
};

/**
 * Synchronizes only the notification opt-in projection. This component does
 * not enable widgets, start Google authorization, or request Android permission.
 */
export function NotificationSync() {
  const native = isAndroidPlatform();
  const { user, loading, configured } = useAuth();
  const { status: cloudStatus, online } = useCloudSync();
  const ownerId = useTracklyStore((state) => state.ownerId);
  const tasks = useTracklyStore((state) => state.tasks);
  const habits = useTracklyStore((state) => state.habits);
  const schedule = useTracklyStore((state) => state.schedule);
  const notifications = useTracklyStore((state) => state.preferences.notifications);
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEvent[]>([]);
  const [calendarRevision, setCalendarRevision] = useState(0);
  const previousAuthOwner = useRef<string | null>(ownerId);

  // A confirmed logout or identity change removes native delivery immediately,
  // including an owner change that happened during auth restoration.
  useEffect(() => {
    if (!native || loading) return;
    const nextOwner = configured && user ? user.id : '';
    if (previousAuthOwner.current !== nextOwner || ownerId !== nextOwner) {
      previousAuthOwner.current = nextOwner;
      setCalendarEvents([]);
      void clearReminderNotifications()
        .then(announce)
        .catch(() => undefined);
    }
  }, [native, loading, configured, user, ownerId]);

  const shouldFetchCalendar =
    native &&
    !loading &&
    configured &&
    !!user &&
    ownerId === user.id &&
    cloudStatus === 'ready' &&
    online &&
    notifications.enabled &&
    notifications.categories.calendar &&
    notifications.calendarReminders;

  // Use an existing Google connection only. Never initiate authorization here.
  useEffect(() => {
    if (!shouldFetchCalendar || !user) {
      setCalendarEvents([]);
      return;
    }
    let active = true;
    const refresh = async () => {
      try {
        const status = await getGoogleCalendarStatus();
        if (!active) return;
        if (!status.connected) {
          setCalendarEvents([]);
          return;
        }
        const now = new Date();
        const events = await listGoogleCalendarEvents(
          now.toISOString(),
          addDays(now, 14).toISOString(),
        );
        if (active) setCalendarEvents(events);
      } catch {
        // Local reminders remain usable; never fall back to raw/uncached Google data.
        if (active) setCalendarEvents([]);
      }
    };
    void refresh();
    return () => {
      active = false;
    };
  }, [shouldFetchCalendar, user, calendarRevision]);

  useEffect(() => {
    if (!native) return;
    const refresh = () => {
      setCalendarRevision((value) => value + 1);
      void restoreReminderNotifications()
        .then(announce)
        .catch(() => undefined);
    };
    const connectionChanged = (event: Event) => {
      const detail = (event as CustomEvent<GoogleCalendarConnection>).detail;
      if (detail && !detail.connected) setCalendarEvents([]);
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

  useEffect(() => {
    if (!native || loading) return;
    const nextOwner = configured && user ? user.id : '';
    if (!nextOwner || ownerId !== nextOwner) {
      if (!loading && (!configured || !user)) {
        void clearReminderNotifications()
          .then(announce)
          .catch(() => undefined);
      }
      return;
    }
    if (cloudStatus === 'idle' || cloudStatus === 'loading') return;
    if (!notifications.enabled) {
      void clearReminderNotifications()
        .then(announce)
        .catch(() => undefined);
      return;
    }
    const payload = buildReminderPayload({
      ownerId: nextOwner,
      tasks,
      habits,
      events: [...schedule, ...(shouldFetchCalendar ? calendarEvents : [])],
      preferences: notifications,
    });
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      void publishReminderPayload(payload)
        .then(announce)
        .catch(() => undefined);
    }, 200);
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
    shouldFetchCalendar,
    tasks,
    habits,
    schedule,
    calendarEvents,
    notifications,
    calendarRevision,
  ]);

  return null;
}
