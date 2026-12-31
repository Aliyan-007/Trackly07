package app.trackly.android.notifications;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import app.trackly.android.MainActivity;
import app.trackly.android.R;
import org.json.JSONObject;

/** Builds notifications without putting reminder content into launch intents. */
final class NotificationFactory {
    private NotificationFactory() {}

    static android.app.Notification build(
            Context context,
            JSONObject payload,
            JSONObject reminder,
            int requestCode) {
        String category = reminder.optString("category", "general");
        String source = reminder.optString("source", "summary");
        boolean hideDetails = payload.optBoolean("hideDetails", true);
        String fallbackTitle = source.equals("task")
                ? "Task reminder"
                : source.equals("habit")
                        ? "Habit check-in"
                        : source.equals("calendar") ? "Calendar reminder" : "Trackly summary";
        String title = hideDetails ? fallbackTitle : reminder.optString("title", fallbackTitle);
        String subject = reminder.optString("subject", "");
        String fallbackText = !hideDetails && subject.length() > 0
                ? subject
                : "Open Trackly for details.";
        String text = hideDetails ? "Open Trackly to view your workspace." : fallbackText;
        String channel = channelFor(category);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setContentIntent(contentIntent(context, reminder.optString("route", "/app"), requestCode));
        return builder.build();
    }

    private static String channelFor(String category) {
        if (category.equals("tasks")) return "trackly_tasks";
        if (category.equals("habits")) return "trackly_habits";
        if (category.equals("calendar")) return "trackly_calendar";
        return "trackly_general";
    }

    private static PendingIntent contentIntent(Context context, String route, int requestCode) {
        String safeRoute = route.equals("/app") || route.equals("/tasks")
                || route.equals("/habits") || route.equals("/timetable") ? route : "/app";
        Uri uri = new Uri.Builder().scheme("trackly").authority("widget").path(safeRoute).build();
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.setClass(context, MainActivity.class);
        intent.setPackage(context.getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int contentRequestCode = (requestCode ^ 0x40000000) & 0x7fffffff;
        return PendingIntent.getActivity(
                context,
                contentRequestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
