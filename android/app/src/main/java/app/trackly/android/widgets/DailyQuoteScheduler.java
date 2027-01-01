package app.trackly.android.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import org.json.JSONObject;
import java.util.Calendar;

/** Local-day quote refresh; inexact alarms avoid exact-alarm permission. */
final class DailyQuoteScheduler {
    static final String ACTION_REFRESH = "app.trackly.android.action.REFRESH_DAILY_QUOTE";
    private static final int REQUEST_CODE = 7301;
    private static final long WINDOW_MS = 5 * 60_000L;

    private DailyQuoteScheduler() {}

    static void refresh(Context context) {
        refresh(context, false);
    }

    static void manualRefresh(Context context) {
        refresh(context, true);
    }

    private static void refresh(Context context, boolean advance) {
        Context app = context.getApplicationContext();
        JSONObject current = QuoteCache.read(app);
        if (current == null || !current.optBoolean("enabled", false)) {
            cancel(app);
            WidgetRenderer.renderAll(app);
            return;
        }
        try {
            boolean offline = !networkAvailable(app);
            JSONObject quote = advance
                    ? DailyQuote.nextFromAsset(app, current.optString("theme", "midnight"), offline)
                    : DailyQuote.fromAsset(app, current.optString("theme", "midnight"), offline);
            QuoteCache.write(app, quote);
            WidgetRenderer.renderAll(app);
            schedule(app);
        } catch (Exception exception) {
            QuoteCache.markStale(app);
            WidgetRenderer.renderAll(app);
        }
    }

    static void onAlarm(Context context) {
        refresh(context);
    }

    static void restore(Context context) {
        Context app = context.getApplicationContext();
        JSONObject current = QuoteCache.read(app);
        if (current == null) {
            cancel(app);
            return;
        }
        if (!current.optBoolean("enabled", false)) {
            cancel(app);
            WidgetRenderer.renderAll(app);
            return;
        }
        refresh(app);
    }

    static void schedule(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        PendingIntent pending = refreshIntent(context, PendingIntent.FLAG_UPDATE_CURRENT);
        if (pending == null) return;
        alarms.cancel(pending);
        Calendar next = Calendar.getInstance();
        next.add(Calendar.DAY_OF_YEAR, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        long trigger = next.getTimeInMillis();
        alarms.setWindow(AlarmManager.RTC_WAKEUP, trigger, trigger + WINDOW_MS, pending);
    }

    static void cancel(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pending = refreshIntent(context, PendingIntent.FLAG_NO_CREATE);
        if (pending != null) {
            if (alarms != null) alarms.cancel(pending);
            pending.cancel();
        }
    }

    private static PendingIntent refreshIntent(Context context, int flags) {
        Intent intent = new Intent(context, TracklyQuoteRefreshReceiver.class);
        intent.setAction(ACTION_REFRESH);
        intent.setData(new Uri.Builder().scheme("trackly-quote").authority("daily").build());
        intent.setPackage(context.getPackageName());
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static boolean networkAvailable(Context context) {
        ConnectivityManager manager =
                (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (manager == null) return false;
        Network network = manager.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities capabilities = manager.getNetworkCapabilities(network);
        return capabilities != null
                && (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                        || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                        || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
    }
}
