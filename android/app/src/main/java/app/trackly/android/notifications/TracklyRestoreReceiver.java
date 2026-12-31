package app.trackly.android.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Restores persisted projections after boot, timezone changes, and app updates. */
public final class TracklyRestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            NotificationScheduler.restore(context.getApplicationContext());
        }
    }
}
