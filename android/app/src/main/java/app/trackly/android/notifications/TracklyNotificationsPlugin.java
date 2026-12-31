package app.trackly.android.notifications;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Locale;
import java.util.regex.Pattern;

/** Capacitor boundary for the allow-listed, owner-scoped reminder projection. */
@CapacitorPlugin(
        name = "TracklyNotifications",
        permissions = {
            @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
        })
public final class TracklyNotificationsPlugin extends Plugin {
    private static final Pattern SAFE_OWNER =
            Pattern.compile("[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}");

    @PluginMethod
    public void replace(PluginCall call) {
        String ownerId = call.getString("ownerId", "");
        String payload = call.getString("payload", "");
        if (!validOwner(ownerId)) {
            // Fail closed: a malformed identity must not leave the previous
            // owner's alarms or posted details active.
            NotificationScheduler.cancel(getContext());
            call.reject("Invalid notification owner");
            return;
        }
        try {
            resolveResult(call, NotificationScheduler.replace(getContext(), ownerId, payload));
        } catch (Exception exception) {
            call.reject("Notification projection could not be saved");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        try {
            resolveResult(call, NotificationScheduler.cancel(getContext()));
        } catch (Exception exception) {
            call.reject("Notifications could not be cleared");
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        try {
            resolveResult(call, NotificationScheduler.status(getContext()));
        } catch (Exception exception) {
            call.reject("Notification status is unavailable");
        }
    }

    @PluginMethod
    public void restore(PluginCall call) {
        try {
            resolveResult(call, NotificationScheduler.reschedule(getContext()));
        } catch (Exception exception) {
            call.reject("Notifications could not be restored");
        }
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || NotificationScheduler.permissionGranted(getContext())) {
            try {
                resolveResult(call, NotificationScheduler.reschedule(getContext()));
            } catch (Exception exception) {
                call.reject("Notifications could not be restored");
            }
            return;
        }
        // Capacitor saves this call and returns it to permissionResult. A denial
        // resolves with requiresPermission=true so React can show the real state.
        requestPermissionForAlias("notifications", call, "permissionResult");
    }

    @PermissionCallback
    public void permissionResult(PluginCall call) {
        try {
            resolveResult(call, NotificationScheduler.reschedule(getContext()));
        } catch (Exception exception) {
            call.reject("Notification permission could not be applied");
        }
    }

    private static void resolveResult(PluginCall call, NotificationScheduler.Result result)
            throws Exception {
        call.resolve(JSObject.fromJSONObject(result.toJson()));
    }

    private static boolean validOwner(String value) {
        if (value == null || !SAFE_OWNER.matcher(value).matches()) return false;
        String lower = value.toLowerCase(Locale.US);
        return !lower.contains("access_token") && !lower.contains("refresh_token")
                && !lower.contains("secret") && !lower.contains("password");
    }
}
