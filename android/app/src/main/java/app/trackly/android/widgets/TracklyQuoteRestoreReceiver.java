package app.trackly.android.widgets;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Restores the public quote projection after boot, time, time-zone, and update events. */
public final class TracklyQuoteRestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            DailyQuoteScheduler.restore(context.getApplicationContext());
        }
    }
}
