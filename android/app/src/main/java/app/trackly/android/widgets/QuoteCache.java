package app.trackly.android.widgets;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

/** Private storage for public quote metadata only; never shares the workspace cache. */
final class QuoteCache {
    private static final String PREFERENCES = "trackly_daily_quote_v1";
    private static final String SNAPSHOT = "snapshot";
    private static final String STALE = "stale";

    private QuoteCache() {}

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    static JSONObject read(Context context) {
        SharedPreferences preferences = preferences(context);
        String raw = preferences.getString(SNAPSHOT, null);
        if (raw == null) return null;
        try {
            return DailyQuote.sanitize(raw, preferences.getBoolean(STALE, false));
        } catch (JSONException exception) {
            clear(context);
            return null;
        }
    }

    static void write(Context context, JSONObject quote) throws JSONException {
        JSONObject clean = DailyQuote.sanitize(quote.toString(), quote.optBoolean("stale", false));
        preferences(context)
                .edit()
                .putString(SNAPSHOT, clean.toString())
                .putBoolean(STALE, clean.optBoolean("stale", false))
                .apply();
    }

    static void disable(Context context) {
        try {
            JSONObject current = read(context);
            JSONObject disabled = new JSONObject();
            disabled.put("enabled", false);
            disabled.put("text", "");
            disabled.put("author", "");
            disabled.put("index", 0);
            disabled.put("date", WidgetProjection.today());
            disabled.put("updatedAt", WidgetProjection.nowIso());
            disabled.put("theme", current != null ? current.optString("theme", "midnight") : "midnight");
            disabled.put("stale", true);
            write(context, disabled);
        } catch (JSONException exception) {
            clear(context);
        }
    }

    static void markStale(Context context) {
        JSONObject current = read(context);
        if (current == null) return;
        try {
            current.put("stale", true);
            write(context, current);
        } catch (JSONException ignored) {
            // The next local/day or bridge publish will replace the metadata.
        }
    }

    static void clear(Context context) {
        preferences(context).edit().clear().apply();
    }
}
