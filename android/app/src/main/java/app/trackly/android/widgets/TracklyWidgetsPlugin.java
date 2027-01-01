package app.trackly.android.widgets;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URI;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Capacitor boundary between the authenticated React workspace and native widgets. */
@CapacitorPlugin(name = "TracklyWidgets")
public final class TracklyWidgetsPlugin extends Plugin {
    private static final Pattern UUID =
            Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    private static final int MAX_SNAPSHOT_BYTES = 256 * 1024;

    @Override
    public void load() {
        WidgetSession.setPlugin(this);
    }

    @PluginMethod
    public void publishSnapshot(PluginCall call) {
        String ownerId = call.getString("ownerId", "");
        String accessToken = call.getString("accessToken", "");
        String supabaseUrl = call.getString("supabaseUrl", "");
        String anonKey = call.getString("anonKey", "");
        String snapshot = call.getString("snapshot", "");
        try {
            if (!validOwner(ownerId)) {
                WidgetCache.clear(getContext());
                throw new IllegalArgumentException();
            }
            // Identity changes clear the previous owner before any new config or
            // payload validation can fail.
            if (!ownerId.equals(WidgetCache.owner(getContext()))) WidgetCache.clear(getContext());
            if (!validPublicUrl(supabaseUrl)
                    || anonKey.length() == 0
                    || !validSecretField(anonKey, 512)) {
                throw new IllegalArgumentException();
            }
            if (accessToken.length() > 16_384 || !validSecretField(accessToken, 16_384)) {
                throw new IllegalArgumentException();
            }
            if (snapshot.length() == 0 || snapshot.length() > MAX_SNAPSHOT_BYTES) {
                throw new IllegalArgumentException();
            }
            boolean stale = Boolean.TRUE.equals(call.getBoolean("stale"));
            WidgetProjection.sanitize(snapshot, ownerId, stale);
            WidgetCache.write(getContext(), ownerId, snapshot, stale);
            WidgetSession.publish(getContext(), ownerId, accessToken, supabaseUrl, anonKey);
            WidgetRenderer.renderAll(getContext());
            call.resolve();
        } catch (Exception exception) {
            // Fail closed on malformed identity/configuration/projection input;
            // never leave the previous owner's volatile write session active.
            WidgetSession.clear(getContext());
            WidgetRenderer.renderAll(getContext());
            // Never include plugin input or a server/response body in errors.
            call.reject("Invalid or unavailable widget snapshot");
        } finally {
            call.getData().remove("accessToken");
        }
    }

    @PluginMethod
    public void publishTheme(PluginCall call) {
        String snapshot = call.getString("snapshot", "");
        try {
            if (snapshot.length() == 0 || snapshot.length() > 1024) {
                throw new IllegalArgumentException();
            }
            JSONObject value = new JSONObject(snapshot);
            String theme = value.optString("theme", "");
            if (!WidgetProjection.validTheme(theme) || value.length() != 1) {
                throw new IllegalArgumentException();
            }
            // This payload contains no owner, workspace, credentials, or file data.
            ThemeCache.write(getContext(), theme);
            WidgetRenderer.renderAll(getContext());
            call.resolve();
        } catch (Exception exception) {
            call.reject("Invalid widget theme");
        }
    }

    @PluginMethod
    public void publishQuote(PluginCall call) {
        String snapshot = call.getString("snapshot", "");
        try {
            if (snapshot.length() == 0 || snapshot.length() > 16 * 1024) {
                throw new IllegalArgumentException();
            }
            JSONObject clean = DailyQuote.sanitize(snapshot, false);
            if (!clean.optBoolean("enabled", false)) throw new IllegalArgumentException();
            QuoteCache.write(getContext(), clean);
            DailyQuoteScheduler.schedule(getContext());
            WidgetRenderer.renderAll(getContext());
            call.resolve();
        } catch (Exception exception) {
            // Do not include quote input or any other plugin data in errors.
            call.reject("Invalid or unavailable Daily Quote projection");
        }
    }

    @PluginMethod
    public void clearQuote(PluginCall call) {
        QuoteCache.clear(getContext());
        DailyQuoteScheduler.cancel(getContext());
        WidgetRenderer.renderAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        WidgetSession.clear(getContext());
        WidgetCache.clear(getContext());
        WidgetRenderer.renderAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        WidgetRenderer.renderAll(getContext());
        call.resolve();
    }

    void notifyWorkspaceChanged(String ownerId) {
        JSObject data = new JSObject();
        data.put("ownerId", ownerId);
        // Deliberately no token, raw workspace, notes, journal, or event payload.
        notifyListeners("workspaceChanged", data);
    }

    @Override
    protected void handleOnDestroy() {
        if (WidgetSession.plugin() == this) WidgetSession.setPlugin(null);
        WidgetSession.clearCredentials();
    }

    private static boolean validOwner(String value) {
        return value != null && UUID.matcher(value).matches();
    }

    private static boolean validPublicUrl(String value) {
        try {
            URI uri = new URI(value);
            return uri.getScheme() != null
                    && uri.getScheme().equalsIgnoreCase("https")
                    && uri.getHost() != null
                    && uri.getUserInfo() == null
                    && uri.getQuery() == null
                    && uri.getFragment() == null
                    && value.length() <= 2048;
        } catch (Exception exception) {
            return false;
        }
    }

    private static boolean validSecretField(String value, int maximum) {
        if (value == null || value.length() > maximum) return false;
        for (int index = 0; index < value.length(); index++) {
            char character = value.charAt(index);
            if (Character.isWhitespace(character) || character < 32 || character == 127) return false;
        }
        return true;
    }
}
