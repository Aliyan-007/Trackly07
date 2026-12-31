package app.trackly.android.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Explicit, non-exported alarm delivery; no content is accepted from other apps. */
public final class TracklyReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !NotificationScheduler.ACTION_REMINDER.equals(intent.getAction())) return;
        NotificationScheduler.onReminder(context.getApplicationContext(), intent);
    }
}
