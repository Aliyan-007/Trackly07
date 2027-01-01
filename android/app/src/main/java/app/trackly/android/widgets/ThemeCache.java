package app.trackly.android.widgets;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONException;
import org.json.JSONObject;

/** Theme-only, non-private preference shared by all five native widgets. */
final class ThemeCache {
    private static final String PREFERENCES = "trackly_widget_theme_v1";
    private static final String THEME = "theme";

    private ThemeCache() {}

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    static JSONObject read(Context context) {
        String theme = preferences(context).getString(THEME, "");
        if (theme.length() == 0 || !WidgetProjection.validTheme(theme)) return null;
        try {
            JSONObject value = new JSONObject();
            value.put("theme", WidgetProjection.normalizeTheme(theme));
            return value;
        } catch (JSONException ignored) {
            return null;
        }
    }

    static void write(Context context, String theme) {
        if (!WidgetProjection.validTheme(theme)) return;
        preferences(context).edit().putString(THEME, WidgetProjection.normalizeTheme(theme)).apply();
    }
}
