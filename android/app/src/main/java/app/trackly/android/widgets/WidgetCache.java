package app.trackly.android.widgets;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

/** Private, owner-scoped cache containing only WidgetProjection fields. */
final class WidgetCache {
    private static final String PREFERENCES = "trackly_widget_projection_v1";
    private static final String OWNER = "owner";
    private static final String SNAPSHOT = "snapshot";

    private WidgetCache() {}

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    static String owner(Context context) {
        return preferences(context).getString(OWNER, "");
    }

    static JSONObject read(Context context) {
        SharedPreferences preferences = preferences(context);
        String raw = preferences.getString(SNAPSHOT, null);
        String owner = preferences.getString(OWNER, "");
        if (raw == null || owner.length() == 0) return null;
        try {
            return WidgetProjection.sanitize(raw, owner, preferences.getBoolean("stale", false));
        } catch (JSONException exception) {
            clear(context);
            return null;
        }
    }

    static void write(Context context, String ownerId, String raw, boolean stale) throws JSONException {
        JSONObject clean = WidgetProjection.sanitize(raw, ownerId, stale);
        // Clear first when identity changes; never merge two owners' projections.
        if (!ownerId.equals(owner(context))) preferences(context).edit().clear().commit();
        preferences(context)
                .edit()
                .putString(OWNER, ownerId)
                .putString(SNAPSHOT, clean.toString())
                .putBoolean("stale", clean.optBoolean("stale", false))
                .apply();
    }

    static void markStale(Context context) {
        JSONObject current = read(context);
        if (current == null) return;
        try {
            current.put("stale", true);
            write(context, current.optString("ownerId", ""), current.toString(), true);
        } catch (JSONException ignored) {
            // The next authenticated publish will replace the cache.
        }
    }

    static void clear(Context context) {
        preferences(context).edit().clear().apply();
    }
}
