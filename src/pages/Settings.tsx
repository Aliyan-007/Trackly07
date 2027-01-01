import { legacyThemes, themes, type AppTheme } from '../themes/themeConfig';
import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { useAuth } from '../contexts/AuthContext';
import { useCloudSync } from '../contexts/CloudSync';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ProfileSkeleton } from '../components/shared/Feedback';
import { Download, LogOut } from '../components/shared/Icons';
import { downloadBlob } from '../services/download';
import { isAndroidPlatform } from '../services/platform';
import { clearDailyQuote, clearWidgetSnapshot } from '../services/widgetBridge';
import {
  NOTIFICATION_STATUS_EVENT,
  clearReminderNotifications,
  getNotificationStatus,
  requestNotificationPermission,
  type NativeNotificationResult,
} from '../services/notificationBridge';
import {
  normalizeNotificationPreferences,
  normalizeWidgetSyncPreferences,
  type NotificationPreferencesInput,
} from '../utils/preferenceDefaults';
import type { WidgetSyncPreferences } from '../types';

const PERMISSION_DENIAL_KEY = 'trackly.notification-permission-denied.v1';

function readPermissionDenial(): boolean {
  try {
    return localStorage.getItem(PERMISSION_DENIAL_KEY) === 'denied';
  } catch {
    return false;
  }
}

function savePermissionDenial(denied: boolean) {
  try {
    if (denied) localStorage.setItem(PERMISSION_DENIAL_KEY, 'denied');
    else localStorage.removeItem(PERMISSION_DENIAL_KEY);
  } catch {
    // The in-memory state still prevents repeated prompts in this session.
  }
}

const reminderLabels: Record<string, string> = {
  classes: 'Classes',
  tasks: 'Tasks due today',
  habits: 'Habit check-ins',
  overdue: 'Overdue tasks',
};

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="checkbox-label reminder-row">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

export function Settings() {
  const {
    ownerId,
    preferences,
    setPreferences,
    tasks,
    habits,
    schedule,
    notes,
    journalEntries,
    reset,
  } = useTracklyStore();
  const { user, updateProfile, signOut, configured } = useAuth();
  const { status } = useCloudSync();
  const native = isAndroidPlatform();
  const savedLegacyTheme = legacyThemes.find((theme) => theme.id === preferences.theme);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(
    user?.user_metadata?.full_name || user?.email?.split('@')[0] || '',
  );
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [notificationStatus, setNotificationStatus] = useState<NativeNotificationResult | null>(
    null,
  );
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(readPermissionDenial);

  const showNotice = (value: string, error = false) => {
    setNotice(value);
    setNoticeError(error);
  };

  const updateNotifications = (patch: NotificationPreferencesInput) => {
    const current = preferences.notifications;
    setPreferences({
      notifications: normalizeNotificationPreferences({
        ...current,
        ...patch,
        categories: { ...current.categories, ...patch.categories },
        quietHours: { ...current.quietHours, ...patch.quietHours },
      }),
    });
  };

  const updateWidgetSync = (patch: Partial<WidgetSyncPreferences>) => {
    setPreferences({
      widgetSync: normalizeWidgetSyncPreferences({ ...preferences.widgetSync, ...patch }),
    });
    if (patch.dailyQuote === false) void clearDailyQuote().catch(() => undefined);
  };

  useEffect(() => {
    if (!native) return;
    let active = true;
    const refresh = () => {
      void getNotificationStatus()
        .then((result) => {
          if (!active || !result) return;
          setNotificationStatus(result);
          if (result.granted || result.requiresPermission === false) {
            setPermissionDenied(false);
            savePermissionDenial(false);
          }
        })
        .catch(() => undefined);
    };
    refresh();
    const listener = (event: Event) => {
      const result = (event as CustomEvent<NativeNotificationResult>).detail;
      if (active && result) {
        setNotificationStatus(result);
        if (result.granted || result.requiresPermission === false) {
          setPermissionDenied(false);
          savePermissionDenial(false);
        }
      }
    };
    window.addEventListener(NOTIFICATION_STATUS_EVENT, listener);
    return () => {
      active = false;
      window.removeEventListener(NOTIFICATION_STATUS_EVENT, listener);
    };
  }, [native, preferences.notifications.enabled]);

  const permissionRequired =
    notificationStatus?.requiresPermission === true ||
    notificationStatus?.reason === 'permission-required';
  const systemNotificationsDisabled = notificationStatus?.notificationsEnabled === false;

  const applyNotificationResult = (result: NativeNotificationResult | null) => {
    setNotificationStatus(result);
    const denied = result?.requiresPermission === true;
    if (denied) {
      setPermissionDenied(true);
      savePermissionDenial(true);
    } else if (result?.granted || result?.requiresPermission === false) {
      setPermissionDenied(false);
      savePermissionDenial(false);
    }
    return denied;
  };

  const allowNotifications = async () => {
    if (!native || notificationBusy) return;
    if (permissionDenied) {
      showNotice(
        'Android notification permission was denied. Enable notifications for Trackly in Android system settings, then reopen Settings.',
        true,
      );
      return;
    }
    setNotificationBusy(true);
    showNotice('');
    try {
      const result = await requestNotificationPermission();
      const denied = applyNotificationResult(result);
      if (denied) {
        showNotice(
          'Android notification permission required. Reminders are not active until permission is granted.',
          true,
        );
      } else if (result?.notificationsEnabled === false) {
        showNotice(
          'Android notifications are disabled in system settings. Reminders are not active.',
          true,
        );
      } else if (!configured || !user) {
        showNotice(
          'Android notification permission granted. Sign in to enable owner-scoped reminders.',
          false,
        );
      } else {
        showNotice('Android notification permission granted. You can now enable reminders.', false);
      }
    } catch {
      showNotice('Android notification permission could not be checked. Please try again.', true);
    } finally {
      setNotificationBusy(false);
    }
  };

  const changeNotifications = async (enabled: boolean) => {
    if (enabled && permissionDenied) {
      showNotice(
        'Android notification permission was denied. Enable it in Android system settings before turning reminders on.',
        true,
      );
      return;
    }
    if (enabled && (!configured || !user || ownerId !== user.id)) {
      showNotice('Sign in to the current workspace before enabling owner-scoped reminders.', true);
      return;
    }
    updateNotifications({ enabled });
    if (!native) return;
    setNotificationBusy(true);
    try {
      const result = enabled
        ? await requestNotificationPermission()
        : await clearReminderNotifications();
      const denied = applyNotificationResult(result);
      if (!enabled) showNotice('Android notifications turned off and alarms cancelled.', false);
      else if (denied) {
        showNotice(
          'Android notification permission required. Reminders are not active until permission is granted.',
          true,
        );
      } else if (result?.notificationsEnabled === false) {
        showNotice('Android notifications are disabled in system settings.', true);
      } else {
        showNotice('Notifications enabled. Choose the categories you want.', false);
      }
    } catch {
      showNotice('The notification setting could not be applied. Please try again.', true);
    } finally {
      setNotificationBusy(false);
    }
  };

  const changeWidgetSync = (enabled: boolean) => {
    updateWidgetSync({ enabled });
    if (!enabled) void clearWidgetSnapshot().catch(() => undefined);
  };

  const exportData = async () => {
    if (exporting) return;
    setExporting(true);
    showNotice('');
    try {
      const data = { tasks, habits, schedule, notes, journalEntries, preferences };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      showNotice(await downloadBlob(blob, 'trackly-backup.json', 'application/json'));
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Backup could not be exported.', true);
    } finally {
      setExporting(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !name.trim()) return;
    setSaving(true);
    showNotice('');
    const message = await updateProfile(name.trim());
    if (message) showNotice(message, true);
    else {
      setEditing(false);
      showNotice('Profile updated.');
    }
    setSaving(false);
  };

  const notificationMessage = !native
    ? 'Android reminders are delivered by the mobile app. This preference is saved for that app.'
    : !configured || !user || ownerId !== user.id
      ? 'Owner-scoped reminders require a signed-in workspace.'
      : !preferences.notifications.enabled
        ? 'Notifications are off.'
        : permissionDenied
          ? 'Permission was denied. Reminders stay off; enable Trackly notifications in Android system settings.'
          : permissionRequired
          ? 'Android notification permission required. Reminders are not active.'
          : systemNotificationsDisabled
            ? 'Android notifications are disabled in system settings. Reminders are not active.'
            : notificationStatus?.granted
              ? `Delivery allowed. ${notificationStatus.pending} upcoming reminder${notificationStatus.pending === 1 ? '' : 's'} scheduled.`
              : 'Notification delivery has not been confirmed yet.';

  return (
    <Page title="Settings" eyebrow="Make Trackly yours">
      {configured && user && status === 'loading' ? (
        <ProfileSkeleton />
      ) : (
        <div className="settings-stack">
          <section className="card settings-section">
            <h2>Profile</h2>
            <p className="muted">{user?.email || 'You are viewing the local demo workspace.'}</p>
            <button className="btn btn-soft" onClick={() => setEditing(true)} disabled={!user}>
              Edit profile
            </button>
            {notice && (
              <p
                className="form-status"
                data-tone={noticeError ? 'error' : 'success'}
                role={noticeError ? 'alert' : 'status'}
              >
                {notice}
              </p>
            )}
          </section>

          <section className="card settings-section">
            <h2>Appearance</h2>
            <p className="muted">Choose the feel that helps you focus.</p>
            <div className="theme-options">
              {themes.map((theme) => (
                <button
                  key={theme.id}
                  title={theme.description}
                  aria-pressed={preferences.theme === theme.id}
                  className={'btn ' + (preferences.theme === theme.id ? 'btn-primary' : 'btn-soft')}
                  onClick={() => setPreferences({ theme: theme.id as AppTheme })}
                >
                  <span aria-hidden="true">{theme.icon}</span> {theme.label}
                </button>
              ))}
              {savedLegacyTheme && (
                <button
                  title={savedLegacyTheme.description}
                  aria-pressed
                  className="btn btn-primary"
                  onClick={() => setPreferences({ theme: savedLegacyTheme.id })}
                >
                  <span aria-hidden="true">{savedLegacyTheme.icon}</span>{' '}
                  {savedLegacyTheme.label} (saved legacy)
                </button>
              )}
            </div>
          </section>

          <section className="card settings-section">
            <h2>Home screen widgets</h2>
            <p className="muted">
              Opt in to share private tasks, habits, and upcoming events with Android widgets.
              Daily Quote is public, works without sign-in or notification permission, and has its
              own category switch. Google Calendar authorization remains separate in Timetable.
            </p>
            <Toggle
              label="Share with Android widgets"
              checked={preferences.widgetSync.enabled}
              onChange={changeWidgetSync}
            />
            <div className="reminder-list">
              <Toggle
                label="Daily Quote (public)"
                checked={preferences.widgetSync.dailyQuote}
                onChange={(checked) => updateWidgetSync({ dailyQuote: checked })}
              />
              {preferences.widgetSync.enabled && (
                <>
                  <Toggle
                    label="Tasks"
                    checked={preferences.widgetSync.tasks}
                    onChange={(checked) => updateWidgetSync({ tasks: checked })}
                  />
                  <Toggle
                    label="Habits"
                    checked={preferences.widgetSync.habits}
                    onChange={(checked) => updateWidgetSync({ habits: checked })}
                  />
                  <Toggle
                    label="Calendar"
                    checked={preferences.widgetSync.calendar}
                    onChange={(checked) => updateWidgetSync({ calendar: checked })}
                  />
                </>
              )}
            </div>
          </section>

          <section className="card settings-section">
            <h2>Android notifications</h2>
            <p className="muted">
              Reminders are opt-in and use inexact Android alarms. Notification categories, Google
              Calendar authorization, widget sharing, and Android permission are independent.
            </p>
            <Toggle
              label="Enable reminders"
              checked={preferences.notifications.enabled}
              onChange={(checked) => void changeNotifications(checked)}
            />
            <fieldset className="settings-fieldset" disabled={!preferences.notifications.enabled}>
              <div className="reminder-list">
                <Toggle
                  label="Task categories"
                  checked={preferences.notifications.categories.tasks}
                  onChange={(checked) => updateNotifications({ categories: { tasks: checked } })}
                />
                <Toggle
                  label="Habit categories"
                  checked={preferences.notifications.categories.habits}
                  onChange={(checked) => updateNotifications({ categories: { habits: checked } })}
                />
                <Toggle
                  label="Calendar categories"
                  checked={preferences.notifications.categories.calendar}
                  onChange={(checked) => updateNotifications({ categories: { calendar: checked } })}
                />
                <Toggle
                  label="Summary categories"
                  checked={preferences.notifications.categories.general}
                  onChange={(checked) => updateNotifications({ categories: { general: checked } })}
                />
                <Toggle
                  label="Upcoming task reminders"
                  checked={preferences.notifications.taskReminders}
                  onChange={(checked) => updateNotifications({ taskReminders: checked })}
                />
                <Toggle
                  label="Overdue tasks"
                  checked={preferences.notifications.overdueReminders}
                  onChange={(checked) => updateNotifications({ overdueReminders: checked })}
                />
                <Toggle
                  label="Important deadlines (high priority)"
                  checked={preferences.notifications.importantTaskReminders}
                  onChange={(checked) => updateNotifications({ importantTaskReminders: checked })}
                />
                <Toggle
                  label="Habit check-ins"
                  checked={preferences.notifications.habitReminders}
                  onChange={(checked) => updateNotifications({ habitReminders: checked })}
                />
                <Toggle
                  label="Calendar reminders"
                  checked={preferences.notifications.calendarReminders}
                  onChange={(checked) => updateNotifications({ calendarReminders: checked })}
                />
              </div>
              <div className="settings-form-grid">
                <label htmlFor="reminder-time">
                  Daily reminder time
                  <input
                    id="reminder-time"
                    className="input"
                    type="time"
                    value={preferences.notifications.reminderTime}
                    onChange={(event) => updateNotifications({ reminderTime: event.target.value })}
                  />
                </label>
                <label htmlFor="task-lead">
                  Task lead time (minutes)
                  <input
                    id="task-lead"
                    className="input"
                    type="number"
                    min="0"
                    max="10080"
                    value={preferences.notifications.taskLeadMinutes}
                    onChange={(event) =>
                      updateNotifications({ taskLeadMinutes: Number(event.target.value) })
                    }
                  />
                </label>
                <label htmlFor="event-lead">
                  Event lead time (minutes)
                  <input
                    id="event-lead"
                    className="input"
                    type="number"
                    min="0"
                    max="10080"
                    value={preferences.notifications.eventLeadMinutes}
                    onChange={(event) =>
                      updateNotifications({ eventLeadMinutes: Number(event.target.value) })
                    }
                  />
                </label>
              </div>
              <Toggle
                label="Quiet hours"
                checked={preferences.notifications.quietHours.enabled}
                onChange={(checked) => updateNotifications({ quietHours: { enabled: checked } })}
              />
              {preferences.notifications.quietHours.enabled && (
                <div className="settings-form-grid">
                  <label htmlFor="quiet-start">
                    Quiet hours start
                    <input
                      id="quiet-start"
                      className="input"
                      type="time"
                      value={preferences.notifications.quietHours.start}
                      onChange={(event) =>
                        updateNotifications({ quietHours: { start: event.target.value } })
                      }
                    />
                  </label>
                  <label htmlFor="quiet-end">
                    Quiet hours end
                    <input
                      id="quiet-end"
                      className="input"
                      type="time"
                      value={preferences.notifications.quietHours.end}
                      onChange={(event) =>
                        updateNotifications({ quietHours: { end: event.target.value } })
                      }
                    />
                  </label>
                </div>
              )}
              <div className="reminder-list">
                <Toggle
                  label="Daily task summary"
                  checked={preferences.notifications.dailyTaskSummary}
                  onChange={(checked) => updateNotifications({ dailyTaskSummary: checked })}
                />
                <Toggle
                  label="Daily habit summary"
                  checked={preferences.notifications.dailyHabitSummary}
                  onChange={(checked) => updateNotifications({ dailyHabitSummary: checked })}
                />
                <Toggle
                  label="Daily general summary"
                  checked={preferences.notifications.dailyGeneralSummary}
                  onChange={(checked) => updateNotifications({ dailyGeneralSummary: checked })}
                />
                <Toggle
                  label="Hide reminder details on the lock screen"
                  checked={preferences.notifications.hideDetails}
                  onChange={(checked) => updateNotifications({ hideDetails: checked })}
                />
              </div>
            </fieldset>
            <p className="form-status" role="status">
              {notificationMessage}
            </p>
            {native && (
              <button
                type="button"
                className="btn btn-soft"
                disabled={notificationBusy || permissionDenied}
                onClick={() => void allowNotifications()}
              >
                {notificationBusy
                  ? 'Checking permission…'
                  : permissionDenied
                    ? 'Permission denied in Android settings'
                    : 'Allow Android notifications'}
              </button>
            )}
          </section>

          <section className="card settings-section">
            <h2>Google Calendar</h2>
            <p className="muted">
              Connect or disconnect Google Calendar separately in Timetable. Notification and widget
              preferences never change that authorization.
            </p>
            <Link href="/timetable" className="btn btn-soft">
              Manage Google Calendar
            </Link>
          </section>

          <section className="card settings-section">
            <h2>Calendar</h2>
            <p className="muted">Choose how weeks are displayed in your timetable.</p>
            <Toggle
              label="Week starts on Monday"
              checked={preferences.weekStartsMonday}
              onChange={(checked) => setPreferences({ weekStartsMonday: checked })}
            />
          </section>

          <section className="card settings-section">
            <h2>In-app reminder preferences</h2>
            <p className="muted">These preferences do not enable Android notifications.</p>
            <div className="reminder-list">
              {Object.entries(preferences.reminders).map(([key, value]) => (
                <Toggle
                  key={key}
                  label={reminderLabels[key] || key}
                  checked={value}
                  onChange={(checked) =>
                    setPreferences({
                      reminders: { ...preferences.reminders, [key]: checked },
                    })
                  }
                />
              ))}
            </div>
          </section>

          <section className="card settings-section">
            <h2>Your data</h2>
            <p className="muted">
              Your workspace is saved securely in this browser and syncs when signed in.
            </p>
            <div className="data-actions">
              <button
                className="btn btn-soft"
                disabled={exporting}
                onClick={() => void exportData()}
              >
                <Download size={17} />
                {exporting ? 'Preparing backup…' : 'Export backup'}
              </button>
              <button className="btn btn-danger-soft" onClick={() => setConfirmReset(true)}>
                Restore sample data
              </button>
              <button className="btn btn-danger-soft" onClick={() => void signOut()}>
                <LogOut size={17} /> Log out
              </button>
            </div>
          </section>
        </div>
      )}

      {editing && (
        <Modal title="Edit profile" onClose={() => setEditing(false)}>
          <form className="stack-form" onSubmit={save}>
            <label>
              Name
              <input
                className="input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                autoComplete="name"
              />
            </label>
            <button className="btn btn-primary" disabled={saving || !name.trim()}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </form>
        </Modal>
      )}

      {confirmReset && (
        <ConfirmDialog
          title="Restore the sample workspace?"
          description="This replaces your current tasks, habits, and timetable with Trackly’s sample data. Export a backup first if you want to keep them."
          confirmLabel="Restore sample data"
          cancelLabel="Cancel"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            reset();
            setConfirmReset(false);
            showNotice('Sample workspace restored.');
          }}
        />
      )}
    </Page>
  );
}
