package app.trackly.android.widgets;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Explicit, non-exported local-day quote alarm delivery. */
public final class TracklyQuoteRefreshReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !DailyQuoteScheduler.ACTION_REFRESH.equals(intent.getAction())) return;
        DailyQuoteScheduler.onAlarm(context.getApplicationContext());
    }
}
