import React, { useEffect, useState } from 'react';
import { deleteUser } from 'firebase/auth';
import { Bell, Download, Mail, Save, Trash2 } from 'lucide-react';
import { auth, authFetch } from '../lib/firebase';
import {
  deleteAllUserData,
  exportAllUserData,
  updateUserProfile,
} from '../lib/dataService';
import { useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/ThemeContext';
import { COMMON_TIMEZONES } from '../shared/weekUtils';
import type { AiTone, ReminderDay, ThemePreference, UserProfile } from '../shared/types';

interface SettingsViewProps {
  uid: string;
  profile: UserProfile;
  onRefresh: () => Promise<void>;
  onTriggerSchedulerCheck: () => Promise<void>;
}

const DAYS: ReminderDay[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function SettingsView({
  uid,
  profile,
  onRefresh,
  onTriggerSchedulerCheck,
}: SettingsViewProps) {
  const { refreshProfile } = useAuth();
  const { setTheme } = useTheme();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [photoURL, setPhotoURL] = useState(profile.photoURL || '');
  const [timezone, setTimezone] = useState(profile.timezone || 'UTC');
  const [reminderDay, setReminderDay] = useState<ReminderDay>(profile.reminderDay || 'Sunday');
  const [reminderTime, setReminderTime] = useState(profile.reminderTime || '19:00');
  const [inAppNotifications, setInAppNotifications] = useState(profile.inAppNotifications);
  const [emailNotifications, setEmailNotifications] = useState(profile.emailNotifications);
  const [browserNotifications, setBrowserNotifications] = useState(profile.browserNotifications);
  const [followUpReminder, setFollowUpReminder] = useState(profile.followUpReminder);
  const [themePref, setThemePref] = useState<ThemePreference>(profile.theme || 'light');
  const [aiEnabled, setAiEnabled] = useState(profile.aiEnabled);
  const [aiTone, setAiTone] = useState<AiTone>(profile.aiTone || 'analytical');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [smtpStatus, setSmtpStatus] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    authFetch(`/api/automation/status?timezone=${encodeURIComponent(timezone)}`)
      .then((r) => r.json())
      .then((d: { smtpConfigured?: boolean; localDay?: string; localTime?: string }) => {
        setSmtpStatus(
          d.smtpConfigured
            ? `SMTP Email Active · Local time: ${d.localDay} ${d.localTime}`
            : `SMTP Email unconfigured (in-app & browser active) · Local time: ${d.localDay} ${d.localTime}`,
        );
      })
      .catch(() => {});
  }, [timezone]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      await updateUserProfile(uid, {
        displayName,
        photoURL,
        timezone,
        reminderDay,
        reminderTime,
        inAppNotifications,
        emailNotifications,
        browserNotifications,
        followUpReminder,
        theme: themePref,
        aiEnabled,
        aiTone,
      });
      setTheme(themePref);
      await refreshProfile();
      await onTriggerSchedulerCheck();
      await onRefresh();
      setFeedback('Settings saved to database and schedule synced.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestBrowserPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setError('Browser notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setBrowserNotifications(true);
      new Notification('Weekly Review', {
        body: 'Browser reminders are now enabled for your Sunday check-ins.',
      });
      setFeedback('Browser notification permission granted.');
    } else {
      setBrowserNotifications(false);
      setError('Browser notification permission was denied.');
    }
  };

  const handleTestEmail = async () => {
    setFeedback(null);
    setError(null);
    try {
      const res = await authFetch('/api/automation/test-email', {
        method: 'POST',
        body: JSON.stringify({ timezone, displayName }),
      });
      const data = (await res.json()) as { delivered?: boolean; error?: string; recipient?: string };
      if (!res.ok || !data.delivered) {
        setError(data.error || 'Could not send test email.');
      } else {
        setFeedback(`Test Sunday reminder email sent to ${data.recipient}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test email failed.');
    }
  };

  const handleExportJson = async () => {
    const archive = await exportAllUserData(uid);
    const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `weekly-review-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteAllUserData(uid);
      if (auth.currentUser) {
        await deleteUser(auth.currentUser);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (You may need to sign in again recently before deleting your auth account.)`
          : 'Failed to delete account.',
      );
      setDeleting(false);
    }
  };

  const allTimezones = Array.from(new Set([timezone, ...COMMON_TIMEZONES]));

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your profile, Sunday reminder schedule, notification channels, theme, AI behavior, and data privacy.
        </p>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Profile */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input
                type="email"
                disabled
                value={profile.email}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 text-slate-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Profile Picture URL (Optional)</label>
            <input
              type="url"
              value={photoURL}
              onChange={(e) => setPhotoURL(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </section>

        {/* Sunday Reminder Schedule & Notifications */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">Automatic Sunday Review Schedule</h2>
            {smtpStatus && <span className="text-[11px] font-mono text-slate-500">{smtpStatus}</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {allTimezones.map((tzOpt) => (
                  <option key={tzOpt} value={tzOpt}>
                    {tzOpt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reminder Day</label>
              <select
                value={reminderDay}
                onChange={(e) => setReminderDay(e.target.value as ReminderDay)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reminder Time</label>
              <input
                type="time"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 text-sm">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={inAppNotifications}
                onChange={(e) => setInAppNotifications(e.target.checked)}
                className="rounded accent-blue-600"
              />
              <span>In-app Sunday reminder notifications</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(e) => setEmailNotifications(e.target.checked)}
                className="rounded accent-blue-600"
              />
              <span>Email reminders (requires server SMTP credentials)</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={browserNotifications}
                onChange={(e) => setBrowserNotifications(e.target.checked)}
                className="rounded accent-blue-600"
              />
              <span>Browser push notifications</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={followUpReminder}
                onChange={(e) => setFollowUpReminder(e.target.checked)}
                className="rounded accent-blue-600"
              />
              <span>Send next-day follow-up if review is still incomplete</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={handleRequestBrowserPermission}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Enable Browser Notifications</span>
            </button>
            <button
              type="button"
              onClick={handleTestEmail}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Test Reminder Email</span>
            </button>
          </div>
        </section>

        {/* Theme & AI Settings */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Appearance & AI Preferences</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Theme</label>
              <select
                value={themePref}
                onChange={(e) => setThemePref(e.target.value as ThemePreference)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">AI Coach Tone</label>
              <select
                value={aiTone}
                onChange={(e) => setAiTone(e.target.value as AiTone)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="analytical">Analytical & Structured</option>
                <option value="direct">Direct & Pragmatic</option>
                <option value="encouraging">Encouraging & Warm</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm pt-1">
            <input
              type="checkbox"
              checked={aiEnabled}
              onChange={(e) => setAiEnabled(e.target.checked)}
              className="rounded accent-blue-600"
            />
            <span>Automatically run AI Weekly Analysis when completing a review</span>
          </label>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
          </button>
        </div>
      </form>

      {/* Data Export & Account Deletion */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold">Data Portability & Account</h2>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-4 h-4" />
            <span>Export Full JSON Archive</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Account & All Data</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-600">Permanently erase everything?</span>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAccount}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
