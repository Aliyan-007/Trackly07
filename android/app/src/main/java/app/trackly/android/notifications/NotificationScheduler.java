package app.trackly.android.notifications;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.Calendar;

/** Inexact alarms; Android owns channels, delivery, permission state and restoration. */
final class NotificationScheduler {
    static final String ACTION_REMINDER = "app.trackly.android.action.REMIND";
    static final String EXTRA_REQUEST_CODE = "trackly_notification_request_code";
    static final String EXTRA_REVISION = "trackly_notification_revision";
    private static final long ALARM_WINDOW_MS = 5 * 60_000L;

    private NotificationScheduler() {}

    static final class Result {
        final int pending;
        final int cancelled;
        final boolean requiresPermission;
        final boolean notificationsEnabled;
        final String reason;

        Result(int pending, int cancelled, boolean requiresPermission, boolean notificationsEnabled, String reason) {
            this.pending = pending;
            this.cancelled = cancelled;
            this.requiresPermission = requiresPermission;
            this.notificationsEnabled = notificationsEnabled;
            this.reason = reason;
        }

        JSONObject toJson() throws JSONException {
            JSONObject out = new JSONObject();
            out.put("pending", pending);
            out.put("cancelled", cancelled);
            out.put("requiresPermission", requiresPermission);
            out.put("notificationsEnabled", notificationsEnabled);
            out.put("granted", !requiresPermission && notificationsEnabled);
            if (reason != null && reason.length() > 0) out.put("reason", reason);
            return out;
        }
    }

    static boolean permissionGranted(Context context) {
        return Build.VERSION.SDK_INT < 33
                || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                        == PackageManager.PERMISSION_GRANTED;
    }

    static boolean notificationsEnabled(Context context) {
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    static Result status(Context context) {
        JSONObject payload = NotificationStore.payload(context);
        JSONArray scheduled = NotificationStore.scheduled(context);
        boolean permission = permissionGranted(context);
        boolean enabled = notificationsEnabled(context);
        boolean active = enabled && permission && payload != null && payload.optBoolean("enabled", false);
        return new Result(
                active ? scheduled.length() : 0,
                0,
                !permission,
                enabled,
                !permission ? "permission-required" : !enabled ? "notifications-disabled" : null);
    }

    static Result replace(Context context, String ownerId, String raw) {
        JSONObject previous = NotificationStore.payload(context);
        int cancelled = cancelAlarms(context);
        try {
            JSONObject payload = NotificationProjection.sanitize(raw, ownerId);
            boolean sameRevision = previous != null
                    && previous.optString("ownerId", "").equals(payload.optString("ownerId", ""))
                    && previous.optString("revision", "").equals(payload.optString("revision", ""));
            if (!sameRevision) cancelPosted(context);
            if (!payload.optBoolean("enabled", false) || payload.optString("ownerId", "").length() == 0) {
                NotificationStore.clear(context);
                return new Result(0, cancelled, !permissionGranted(context), notificationsEnabled(context), null);
            }
            NotificationStore.write(context, payload);
            return schedule(context, cancelled);
        } catch (Exception exception) {
            // Invalid input must not leave an older owner's delivery active.
            NotificationStore.clear(context);
            cancelAlarms(context);
            cancelPosted(context);
            return new Result(0, cancelled, !permissionGranted(context), notificationsEnabled(context), "invalid-payload");
        }
    }

    static Result cancel(Context context) {
        int cancelled = cancelAlarms(context);
        cancelPosted(context);
        NotificationStore.clear(context);
        return new Result(0, cancelled, !permissionGranted(context), notificationsEnabled(context), null);
    }

    static Result reschedule(Context context) {
        return schedule(context, cancelAlarms(context));
    }

    private static Result schedule(Context context, int alreadyCancelled) {
        JSONObject payload = NotificationStore.payload(context);
        if (payload == null || !payload.optBoolean("enabled", false)) {
            return new Result(0, alreadyCancelled, !permissionGranted(context), notificationsEnabled(context), null);
        }
        if (!permissionGranted(context)) {
            return new Result(0, alreadyCancelled, true, notificationsEnabled(context), "permission-required");
        }
        if (!notificationsEnabled(context)) {
            return new Result(0, alreadyCancelled, false, false, "notifications-disabled");
        }
        createChannels(context);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) {
            return new Result(0, alreadyCancelled, false, notificationsEnabled(context), "alarms-unavailable");
        }
        JSONArray scheduled = new JSONArray();
        int pending = 0;
        long now = System.currentTimeMillis();
        JSONArray reminders = payload.optJSONArray("reminders");
        if (reminders != null) {
            for (int index = 0; index < reminders.length(); index++) {
                JSONObject reminder = reminders.optJSONObject(index);
                if (reminder == null) continue;
                Long trigger = nextTrigger(reminder, now);
                if (trigger == null || trigger <= now) continue;
                int requestCode = requestCode(payload, reminder);
                if (!reminder.optBoolean("repeat", false)
                        && NotificationStore.wasPosted(context, requestCode)) continue;
                PendingIntent pendingIntent = reminderIntent(
                        context, requestCode, payload.optString("revision", ""));
                // setWindow is deliberately inexact. No exact-alarm permission is requested.
                alarms.setWindow(
                        AlarmManager.RTC_WAKEUP,
                        trigger,
                        trigger + ALARM_WINDOW_MS,
                        pendingIntent);
                scheduled.put(requestCode);
                pending++;
            }
        }
        NotificationStore.setScheduled(context, scheduled);
        return new Result(pending, alreadyCancelled, false, true, null);
    }

    static void onReminder(Context context, Intent intent) {
        int requestCode = intent.getIntExtra(EXTRA_REQUEST_CODE, 0);
        String revision = intent.getStringExtra(EXTRA_REVISION);
        JSONObject payload = NotificationStore.payload(context);
        if (requestCode == 0 || payload == null || !payload.optBoolean("enabled", false)
                || revision == null || !revision.equals(payload.optString("revision", ""))) return;
        if (!permissionGranted(context) || !notificationsEnabled(context)) {
            cancelAlarms(context);
            return;
        }
        JSONArray reminders = payload.optJSONArray("reminders");
        JSONObject reminder = null;
        if (reminders != null) {
            for (int index = 0; index < reminders.length(); index++) {
                JSONObject candidate = reminders.optJSONObject(index);
                if (candidate != null && requestCode(payload, candidate) == requestCode) {
                    reminder = candidate;
                    break;
                }
            }
        }
        if (reminder == null) return;
        long now = System.currentTimeMillis();
        Long quietEnd = quietEnd(payload, now);
        if (quietEnd != null && quietEnd > now) {
            AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarms != null) {
                PendingIntent deferred = reminderIntent(context, requestCode, revision);
                alarms.setWindow(
                        AlarmManager.RTC_WAKEUP,
                        quietEnd,
                        quietEnd + ALARM_WINDOW_MS,
                        deferred);
            }
            return;
        }
        try {
            createChannels(context);
            NotificationManager manager =
                    (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            manager.notify(requestCode, NotificationFactory.build(context, payload, reminder, requestCode));
            NotificationStore.addPosted(context, requestCode);
            if (reminder.optBoolean("repeat", false)) {
                // Recompute the next daily occurrence from the persisted wall clock.
                reschedule(context);
            } else {
                JSONArray scheduled = NotificationStore.scheduled(context);
                JSONArray remaining = new JSONArray();
                for (int index = 0; index < scheduled.length(); index++) {
                    int candidate = scheduled.optInt(index, -1);
                    if (candidate != requestCode && candidate >= 0) remaining.put(candidate);
                }
                NotificationStore.setScheduled(context, remaining);
            }
        } catch (Exception ignored) {
            // A blocked channel or a destroyed process must not crash delivery.
        }
    }

    static void restore(Context context) {
        reschedule(context);
    }

    private static Long nextTrigger(JSONObject reminder, long now) {
        long lead = reminder.optLong("leadMinutes", 0) * 60_000L;
        if (reminder.optBoolean("absolute", false)) {
            long start = reminder.optLong("startAt", 0);
            if (start <= 0) return null;
            long trigger = start - lead;
            if (trigger <= now) return start > now ? now + 1000L : null;
            return trigger;
        }
        String due = reminder.optString("due", "");
        String start = reminder.optString("startTime", "09:00");
        if (!NotificationProjection.validDate(due) || !NotificationProjection.validTime(start)) return null;
        String[] date = due.split("-");
        String[] time = start.split(":");
        Calendar calendar = Calendar.getInstance();
        calendar.setLenient(false);
        calendar.set(Calendar.YEAR, Integer.parseInt(date[0]));
        calendar.set(Calendar.MONTH, Integer.parseInt(date[1]) - 1);
        calendar.set(Calendar.DAY_OF_MONTH, Integer.parseInt(date[2]));
        calendar.set(Calendar.HOUR_OF_DAY, Integer.parseInt(time[0]));
        calendar.set(Calendar.MINUTE, Integer.parseInt(time[1]));
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        calendar.add(Calendar.MINUTE, -(int) (lead / 60_000L));
        long eventStart = calendar.getTimeInMillis() + lead;
        long trigger = calendar.getTimeInMillis();
        if (trigger <= now) {
            // Overdue items are useful at the next safe opportunity, not only
            // when their original wall-clock deadline is still ahead.
            if (reminder.optBoolean("overdue", false)) return now + 1000L;
            // If the lead elapsed but the event is still ahead, deliver promptly
            // instead of dropping the reminder or skipping a repeating occurrence.
            if (eventStart > now) return now + 1000L;
            if (!reminder.optBoolean("repeat", false)) return null;
            while (calendar.getTimeInMillis() <= now) calendar.add(Calendar.DAY_OF_YEAR, 1);
        }
        return calendar.getTimeInMillis();
    }

    private static Long quietEnd(JSONObject payload, long now) {
        JSONObject quiet = payload.optJSONObject("quietHours");
        if (quiet == null || !quiet.optBoolean("enabled", false)) return null;
        String start = quiet.optString("start", "22:00");
        String end = quiet.optString("end", "07:00");
        if (!NotificationProjection.validTime(start) || !NotificationProjection.validTime(end)
                || start.equals(end)) return null;
        Calendar cursor = Calendar.getInstance();
        cursor.setTimeInMillis(now);
        int current = cursor.get(Calendar.HOUR_OF_DAY) * 60 + cursor.get(Calendar.MINUTE);
        int startMinutes = minutes(start);
        int endMinutes = minutes(end);
        boolean overnight = startMinutes > endMinutes;
        boolean inside = overnight
                ? current >= startMinutes || current < endMinutes
                : current >= startMinutes && current < endMinutes;
        if (!inside) return null;
        if (overnight && current >= startMinutes) cursor.add(Calendar.DAY_OF_YEAR, 1);
        cursor.set(Calendar.HOUR_OF_DAY, endMinutes / 60);
        cursor.set(Calendar.MINUTE, endMinutes % 60);
        cursor.set(Calendar.SECOND, 0);
        cursor.set(Calendar.MILLISECOND, 0);
        if (cursor.getTimeInMillis() <= now) cursor.add(Calendar.DAY_OF_YEAR, 1);
        return cursor.getTimeInMillis();
    }

    private static int minutes(String value) {
        String[] parts = value.split(":");
        return Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]);
    }

    private static int requestCode(JSONObject payload, JSONObject reminder) {
        // Stable across revisions so replacing an alarm also replaces its PendingIntent.
        String value = payload.optString("ownerId", "") + "|" + reminder.optString("id", "");
        int code = value.hashCode() & 0x7fffffff;
        return code == 0 ? 1 : code;
    }

    private static PendingIntent reminderIntent(Context context, int requestCode, String revision) {
        Intent intent = new Intent(context, TracklyReminderReceiver.class);
        intent.setAction(ACTION_REMINDER);
        intent.setData(new Uri.Builder()
                .scheme("trackly-reminder")
                .authority(String.valueOf(requestCode))
                .build());
        intent.setPackage(context.getPackageName());
        intent.putExtra(EXTRA_REQUEST_CODE, requestCode);
        intent.putExtra(EXTRA_REVISION, revision);
        return PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static int cancelAlarms(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        JSONArray scheduled = NotificationStore.scheduled(context);
        int cancelled = 0;
        for (int index = 0; index < scheduled.length(); index++) {
            int requestCode = scheduled.optInt(index, 0);
            if (requestCode == 0) continue;
            // Extras do not participate in PendingIntent identity. Recreate the
            // exact component/action/data/request-code identity used above.
            PendingIntent existing = PendingIntent.getBroadcast(
                    context,
                    requestCode,
                    new Intent(context, TracklyReminderReceiver.class)
                            .setAction(ACTION_REMINDER)
                            .setData(new Uri.Builder()
                                    .scheme("trackly-reminder")
                                    .authority(String.valueOf(requestCode))
                                    .build())
                            .setPackage(context.getPackageName()),
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (existing != null) {
                if (alarms != null) alarms.cancel(existing);
                existing.cancel();
                cancelled++;
            }
        }
        NotificationStore.setScheduled(context, new JSONArray());
        return cancelled;
    }

    private static void cancelPosted(Context context) {
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        JSONArray posted = NotificationStore.posted(context);
        if (manager != null) {
            for (int index = 0; index < posted.length(); index++) {
                int id = posted.optInt(index, -1);
                if (id >= 0) manager.cancel(id);
            }
        }
        NotificationStore.clearPosted(context);
    }

    private static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        createChannel(manager, "trackly_tasks", "Tasks", "Task due reminders", NotificationManager.IMPORTANCE_DEFAULT);
        createChannel(manager, "trackly_habits", "Habits", "Habit check-ins and daily progress", NotificationManager.IMPORTANCE_DEFAULT);
        createChannel(manager, "trackly_calendar", "Calendar", "Timetable and authorized Google Calendar reminders", NotificationManager.IMPORTANCE_DEFAULT);
        createChannel(manager, "trackly_general", "Summaries", "Optional Trackly daily summaries", NotificationManager.IMPORTANCE_LOW);
    }

    private static void createChannel(
            NotificationManager manager,
            String id,
            String name,
            String description,
            int importance) {
        NotificationChannel channel = new NotificationChannel(id, name, importance);
        channel.setDescription(description);
        channel.setShowBadge(true);
        channel.setLightColor(0xffff5a1f);
        manager.createNotificationChannel(channel);
    }
}
