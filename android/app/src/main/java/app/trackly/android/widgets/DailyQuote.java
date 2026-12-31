package app.trackly.android.widgets;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;

/** Public quote-only projection and canonical offline collection reader. */
final class DailyQuote {
    private static final int MAX_TEXT = 240;
    private static final int MAX_AUTHOR = 120;
    private static final int MAX_RAW = 16 * 1024;

    private DailyQuote() {}

    static JSONObject sanitize(String raw, boolean stale) throws JSONException {
        if (raw == null || raw.length() == 0 || raw.length() > MAX_RAW) {
            throw new JSONException("invalid quote");
        }
        JSONObject source = new JSONObject(raw);
        boolean enabled = source.optBoolean("enabled", false);
        JSONObject out = new JSONObject();
        out.put("enabled", enabled);
        out.put("text", enabled ? text(source, "text", "", MAX_TEXT) : "");
        out.put("author", enabled ? text(source, "author", "", MAX_AUTHOR) : "");
        out.put("index", enabled ? Math.max(0, source.optInt("index", 0)) : 0);
        out.put("date", WidgetProjection.validDate(source.optString("date", ""))
                ? source.optString("date") : WidgetProjection.today());
        out.put("updatedAt", text(source, "updatedAt", WidgetProjection.nowIso(), 64));
        out.put("theme", validTheme(source.optString("theme", "dark")));
        out.put("stale", stale || !enabled || source.optBoolean("stale", false));
        if (enabled && (out.optString("text", "").length() == 0
                || out.optString("author", "").length() == 0)) {
            throw new JSONException("incomplete quote");
        }
        return out;
    }

    /** Select the same local-day quote as quoteOfTheDay() in TypeScript. */
    static JSONObject fromAsset(Context context, String theme, boolean stale) throws JSONException {
        JSONArray quotes = readCollection(context);
        if (quotes == null || quotes.length() == 0) throw new JSONException("empty quote collection");
        int index = Calendar.getInstance().get(Calendar.DAY_OF_YEAR) % quotes.length();
        return quoteAt(quotes, index, theme, stale);
    }

    /** Manual refresh advances within the day; the next alarm restores the daily quote. */
    static JSONObject nextFromAsset(Context context, String theme, boolean stale) throws JSONException {
        JSONArray quotes = readCollection(context);
        if (quotes == null || quotes.length() == 0) throw new JSONException("empty quote collection");
        JSONObject current = QuoteCache.read(context);
        int currentIndex = current == null ? -1 : current.optInt("index", -1);
        int index = currentIndex >= 0 && currentIndex < quotes.length()
                ? (currentIndex + 1) % quotes.length()
                : Calendar.getInstance().get(Calendar.DAY_OF_YEAR) % quotes.length();
        return quoteAt(quotes, index, theme, stale);
    }

    private static JSONObject quoteAt(JSONArray quotes, int index, String theme, boolean stale)
            throws JSONException {
        JSONObject item = quotes.optJSONObject(index);
        if (item == null) throw new JSONException("invalid quote collection");
        JSONObject quote = new JSONObject();
        quote.put("enabled", true);
        quote.put("text", text(item, "text", "", MAX_TEXT));
        quote.put("author", text(item, "author", "", MAX_AUTHOR));
        quote.put("index", index);
        quote.put("date", WidgetProjection.today());
        quote.put("updatedAt", WidgetProjection.nowIso());
        quote.put("theme", validTheme(theme));
        quote.put("stale", stale);
        return sanitize(quote.toString(), stale);
    }

    private static JSONArray readCollection(Context context) throws JSONException {
        InputStream input = null;
        try {
            input = context.getApplicationContext().getAssets().open("quotes.json");
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[2048];
            int count;
            int total = 0;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > MAX_RAW) throw new JSONException("quote collection too large");
                output.write(buffer, 0, count);
            }
            JSONObject root = new JSONObject(new String(output.toByteArray(), StandardCharsets.UTF_8));
            return root.optJSONArray("quotes");
        } catch (IOException exception) {
            throw new JSONException("quote collection unavailable");
        } finally {
            if (input != null) {
                try {
                    input.close();
                } catch (IOException ignored) {
                    // The collection is local; a close failure is not actionable.
                }
            }
        }
    }

    private static String text(JSONObject object, String key, String fallback, int maximum) {
        String value = object.optString(key, fallback);
        if (value == null) value = fallback;
        value = value.replaceAll("[\\u0000-\\u001f\\u007f]", " ").trim();
        if (value.length() == 0) value = fallback;
        return value.length() > maximum ? value.substring(0, maximum) : value;
    }

    private static boolean validTheme(String value) {
        return value.equals("light") || value.equals("dark") || value.equals("superhero")
                || value.equals("anime") || value.equals("galaxy") || value.equals("nature")
                || value.equals("cyberpunk");
    }
}
