package app.trackly.android.widgets;

import android.graphics.Color;
import app.trackly.android.R;
import org.json.JSONObject;

/** Native copies of Trackly's actual Midnight and Pearl design tokens. */
final class WidgetTheme {
    final int background;
    final int surface;
    final int ink;
    final int muted;
    final int accent;
    final int onAccent;
    final int border;
    final int backgroundResource;

    private WidgetTheme(
            int background,
            int surface,
            int ink,
            int muted,
            int accent,
            int onAccent,
            int border,
            int backgroundResource) {
        this.background = background;
        this.surface = surface;
        this.ink = ink;
        this.muted = muted;
        this.accent = accent;
        this.onAccent = onAccent;
        this.border = border;
        this.backgroundResource = backgroundResource;
    }

    static WidgetTheme from(JSONObject snapshot) {
        String theme = snapshot == null ? "midnight" : snapshot.optString("theme", "midnight");
        theme = WidgetProjection.normalizeTheme(theme);
        boolean pearl = theme.equals("pearl") || theme.equals("anime") || theme.equals("nature");
        if (!pearl) {
            return new WidgetTheme(
                    Color.rgb(16, 18, 22),
                    Color.rgb(25, 28, 34),
                    Color.rgb(243, 244, 246),
                    Color.rgb(168, 173, 184),
                    Color.rgb(240, 122, 67),
                    Color.rgb(23, 24, 26),
                    Color.rgb(45, 49, 58),
                    R.drawable.widget_background_midnight);
        }
        return new WidgetTheme(
                Color.rgb(247, 247, 244),
                Color.rgb(255, 255, 255),
                Color.rgb(23, 24, 26),
                Color.rgb(98, 102, 109),
                Color.rgb(185, 79, 29),
                Color.rgb(255, 255, 255),
                Color.rgb(229, 229, 224),
                R.drawable.widget_background_pearl);
    }
}
