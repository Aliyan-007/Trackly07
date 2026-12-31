package app.trackly.android.widgets;

import android.graphics.Color;
import app.trackly.android.R;
import org.json.JSONObject;

/** Native equivalents of Trackly's actual Pearl and Midnight design tokens. */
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
        String theme = snapshot == null ? "light" : snapshot.optString("theme", "light");
        boolean midnight =
                theme.equals("dark")
                        || theme.equals("superhero")
                        || theme.equals("galaxy")
                        || theme.equals("cyberpunk");
        if (midnight) {
            // tokens.css: --t-bg #090909, --t-surface #111111, --t-ink #ffffff,
            // --t-muted #b1b1b1, --t-border #292929, --t-accent #ff5a1f.
            return new WidgetTheme(
                    Color.rgb(9, 9, 9),
                    Color.rgb(17, 17, 17),
                    Color.rgb(255, 255, 255),
                    Color.rgb(177, 177, 177),
                    Color.rgb(255, 90, 31),
                    Color.rgb(23, 23, 23),
                    Color.rgb(41, 41, 41),
                    R.drawable.widget_background_midnight);
        }
        // tokens.css Pearl: --t-bg #fbfbfa, --t-surface #ffffff, --t-ink #181817,
        // --t-muted #6c6b65, --t-border #e7e6e1, --t-accent #ff5a1f.
        return new WidgetTheme(
                Color.rgb(251, 251, 250),
                Color.rgb(255, 255, 255),
                Color.rgb(24, 24, 23),
                Color.rgb(108, 107, 101),
                Color.rgb(255, 90, 31),
                Color.rgb(23, 23, 23),
                Color.rgb(231, 230, 225),
                R.drawable.widget_background_pearl);
    }
}
