import { themes, type AppTheme } from '../themes/themeConfig';
import { useState } from 'react';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { useAuth } from '../contexts/AuthContext';
import { useCloudSync } from '../contexts/CloudSync';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ProfileSkeleton } from '../components/shared/Feedback';
import { Download, LogOut } from '../components/shared/Icons';
import { downloadBlob } from '../services/download';

const reminderLabels: Record<string, string> = {
  classes: 'Classes',
  tasks: 'Tasks due today',
  habits: 'Habit check-ins',
  overdue: 'Overdue tasks',
};

export function Settings() {
  const {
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
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(
    user?.user_metadata?.full_name || user?.email?.split('@')[0] || '',
  );
  const [notice, setNotice] = useState('');
  const [noticeError, setNoticeError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const showNotice = (value: string, error = false) => {
    setNotice(value);
    setNoticeError(error);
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
            </div>
          </section>

          <section className="card settings-section">
            <h2>Calendar</h2>
            <p className="muted">Choose how weeks are displayed in your timetable.</p>
            <label className="checkbox-label reminder-row">
              <span>Week starts on Monday</span>
              <input
                type="checkbox"
                checked={preferences.weekStartsMonday}
                onChange={(event) =>
                  setPreferences({ weekStartsMonday: event.target.checked })
                }
              />
            </label>
          </section>

          <section className="card settings-section">
            <h2>Gentle reminders</h2>
            <p className="muted">Choose which reminders you want to keep.</p>
            <div className="reminder-list">
              {Object.entries(preferences.reminders).map(([key, value]) => (
                <label className="checkbox-label reminder-row" key={key}>
                  <span>{reminderLabels[key] || key}</span>
                  <input
                    type="checkbox"
                    checked={value}
                    onChange={(event) =>
                      setPreferences({
                        reminders: { ...preferences.reminders, [key]: event.target.checked },
                      })
                    }
                  />
                </label>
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
