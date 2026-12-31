package app.trackly.android.notifications;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Private persistence for delivery metadata only; never stores auth or Google tokens. */
final class NotificationStore {
    private static final String PREFERENCES = "trackly_notification_delivery_v1";
    private static final String OWNER = "owner";
    private static final String PAYLOAD = "payload";
    private static final String SCHEDULED = "scheduled";
    private static final String POSTED = "posted";

    private NotificationStore() {}

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    static synchronized String owner(Context context) {
        return preferences(context).getString(OWNER, "");
    }

    static synchronized JSONObject payload(Context context) {
        String raw = preferences(context).getString(PAYLOAD, null);
        if (raw == null) return null;
        try {
            return NotificationProjection.sanitize(raw, owner(context));
        } catch (JSONException exception) {
            clear(context);
            return null;
        }
    }

    static synchronized void write(Context context, JSONObject payload) throws JSONException {
        String owner = payload.optString("ownerId", "");
        if (owner.length() == 0) {
            clear(context);
            return;
        }
        if (!owner.equals(owner(context))) preferences(context).edit().clear().commit();
        preferences(context)
                .edit()
                .putString(OWNER, owner)
                .putString(PAYLOAD, payload.toString())
                .apply();
    }

    static synchronized JSONArray scheduled(Context context) {
        return array(preferences(context).getString(SCHEDULED, "[]"));
    }

    static synchronized void setScheduled(Context context, JSONArray values) {
        preferences(context).edit().putString(SCHEDULED, values.toString()).apply();
    }

    static synchronized JSONArray posted(Context context) {
        return array(preferences(context).getString(POSTED, "[]"));
    }

    static synchronized boolean wasPosted(Context context, int notificationId) {
        JSONArray values = posted(context);
        for (int index = 0; index < values.length(); index++) {
            if (values.optInt(index, -1) == notificationId) return true;
        }
        return false;
    }

    static synchronized void addPosted(Context context, int notificationId) throws JSONException {
        JSONArray values = posted(context);
        for (int index = 0; index < values.length(); index++) {
            if (values.optInt(index, -1) == notificationId) return;
        }
        values.put(notificationId);
        preferences(context).edit().putString(POSTED, values.toString()).apply();
    }

    static synchronized void clearPosted(Context context) {
        preferences(context).edit().remove(POSTED).apply();
    }

    static synchronized void clear(Context context) {
        preferences(context).edit().clear().apply();
    }

    private static JSONArray array(String raw) {
        try {
            return new JSONArray(raw);
        } catch (JSONException exception) {
            return new JSONArray();
        }
    }
}
