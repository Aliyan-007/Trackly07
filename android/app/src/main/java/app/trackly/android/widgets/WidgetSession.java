package app.trackly.android.widgets;

import android.content.Context;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Holds only the current volatile Supabase access token. It is never written to
 * SharedPreferences, an intent, a broadcast, a deep link, or a log statement.
 */
final class WidgetSession {
    static final class Session {
        final String ownerId;
        final String accessToken;
        final String supabaseUrl;
        final String anonKey;

        Session(String ownerId, String accessToken, String supabaseUrl, String anonKey) {
            this.ownerId = ownerId;
            this.accessToken = accessToken;
            this.supabaseUrl = supabaseUrl;
            this.anonKey = anonKey;
        }

        boolean canWrite() {
            return accessToken.length() > 0 && supabaseUrl.length() > 0 && anonKey.length() > 0;
        }
    }

    private static final AtomicReference<Session> CURRENT = new AtomicReference<>();
    private static volatile TracklyWidgetsPlugin plugin;

    private WidgetSession() {}

    static void publish(
            Context context,
            String ownerId,
            String accessToken,
            String supabaseUrl,
            String anonKey) {
        // A new owner must never inherit the previous owner's projection.
        if (!ownerId.equals(WidgetCache.owner(context))) WidgetCache.clear(context);
        CURRENT.set(new Session(ownerId, accessToken, supabaseUrl, anonKey));
    }

    static Session get() {
        return CURRENT.get();
    }

    static boolean isCurrent(Session session) {
        Session current = CURRENT.get();
        return current != null
                && (current == session
                        || (current.ownerId.equals(session.ownerId)
                                && current.accessToken.equals(session.accessToken)));
    }

    static void clear(Context context) {
        CURRENT.set(null);
        WidgetCache.clear(context);
    }

    /** Process death drops credentials but deliberately retains the safe cache. */
    static void clearCredentials() {
        CURRENT.set(null);
    }

    static void setPlugin(TracklyWidgetsPlugin value) {
        plugin = value;
    }

    static TracklyWidgetsPlugin plugin() {
        return plugin;
    }
}
