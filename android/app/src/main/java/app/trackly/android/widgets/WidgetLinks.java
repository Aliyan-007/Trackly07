package app.trackly.android.widgets;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import app.trackly.android.MainActivity;
import java.util.Locale;

/** Credential-free, explicit PendingIntents used by RemoteViews. */
final class WidgetLinks {
    private WidgetLinks() {}

    static Uri quote() {
        return widgetUri("/app");
    }

    static Uri tasks() {
        return widgetUri("/tasks");
    }

    static Uri tasksAdd() {
        return widgetUri("/tasks/add");
    }

    static Uri task(String id) {
        if (!safeId(id)) return tasks();
        return widgetUri("/tasks").buildUpon().appendQueryParameter("task", id).build();
    }

    static Uri habit(String id) {
        if (!safeId(id)) return widgetUri("/habits");
        return widgetUri("/habits").buildUpon().appendQueryParameter("habit", id).build();
    }

    static Uri habitToggle(String id) {
        if (!safeId(id)) return widgetUri("/habits");
        return widgetUri("/habits")
                .buildUpon()
                .appendQueryParameter("habit", id)
                .appendQueryParameter("action", "toggle")
                .build();
    }

    static Uri taskToggle(String id) {
        if (!safeId(id)) return tasks();
        return widgetUri("/tasks")
                .buildUpon()
                .appendQueryParameter("task", id)
                .appendQueryParameter("action", "toggle")
                .build();
    }

    static Uri timetable(String date, String eventId) {
        Uri.Builder builder = widgetUri("/timetable").buildUpon();
        if (date != null && WidgetProjection.validDate(date)) {
            builder.appendQueryParameter("date", date);
        }
        if (safeId(eventId)) builder.appendQueryParameter("event", eventId);
        return builder.build();
    }

    static PendingIntent activity(Context context, Uri uri, int requestCode) {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.setClass(context, MainActivity.class);
        intent.setPackage(context.getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent broadcast(
            Context context,
            Class<? extends BaseWidgetProvider> provider,
            String action,
            String id,
            int appWidgetId,
            int salt) {
        Intent intent = new Intent(context, provider);
        intent.setAction(action);
        intent.setPackage(context.getPackageName());
        intent.putExtra(WidgetActions.EXTRA_ID, id);
        return PendingIntent.getBroadcast(
                context,
                requestCode(id, appWidgetId, salt),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static int requestCode(String value, int appWidgetId, int salt) {
        int result = (appWidgetId + 1) * 0x9e3779b9;
        result ^= value == null ? 0 : value.hashCode();
        result ^= salt * 0x85ebca6b;
        return result & 0x7fffffff;
    }

    private static Uri widgetUri(String path) {
        return new Uri.Builder().scheme("trackly").authority("widget").path(path).build();
    }

    private static boolean safeId(String value) {
        if (value == null || !value.matches("[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}")) return false;
        String lower = value.toLowerCase(Locale.US);
        return !lower.contains("access_token")
                && !lower.contains("refresh_token")
                && !lower.contains("secret")
                && !lower.contains("password");
    }
}
