package app.trackly.android.widgets;

import android.content.BroadcastReceiver.PendingResult;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import app.trackly.android.MainActivity;
import org.json.JSONObject;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Executes explicit widget toggles off the main thread and finishes goAsync once. */
final class WidgetActions {
    static final String ACTION_TOGGLE_TASK = "app.trackly.android.action.TOGGLE_TASK";
    static final String ACTION_TOGGLE_HABIT = "app.trackly.android.action.TOGGLE_HABIT";
    static final String EXTRA_ID = "trackly_widget_id";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    private WidgetActions() {}

    static boolean isToggleAction(String action) {
        return ACTION_TOGGLE_TASK.equals(action) || ACTION_TOGGLE_HABIT.equals(action);
    }

    static void handle(
            final Context context,
            final Intent intent,
            final PendingResult result,
            final WidgetKind kind) {
        final Handler main = new Handler(Looper.getMainLooper());
        final String action = intent.getAction();
        final String id = intent.getStringExtra(EXTRA_ID);
        final boolean taskAction = ACTION_TOGGLE_TASK.equals(action);
        if ((taskAction && kind != WidgetKind.TODAY_TASKS)
                || (!taskAction && kind != WidgetKind.HABIT_PROGRESS)) {
            main.post(result::finish);
            return;
        }
        EXECUTOR.execute(
                () -> {
                    try {
                        WidgetSession.Session session = WidgetSession.get();
                        if (session == null || !session.canWrite() || !networkAvailable(context)) {
                            openFallback(context, taskAction, id);
                            return;
                        }
                        JSONObject consent = WidgetCache.read(context);
                        JSONObject categories =
                                consent != null ? consent.optJSONObject("categories") : null;
                        boolean categoryEnabled =
                                consent != null
                                        && consent.optBoolean("syncEnabled", false)
                                        && categories != null
                                        && categories.optBoolean(
                                                taskAction ? "tasks" : "habits", false);
                        if (!categoryEnabled) {
                            // A stale widget intent must not fetch or write a category
                            // that the user has since opted out of sharing.
                            openFallback(context, taskAction, id);
                            return;
                        }
                        JSONObject payload =
                                taskAction
                                        ? WidgetRepository.toggleTask(session, id)
                                        : WidgetRepository.toggleHabit(session, id);
                        if (!WidgetSession.isCurrent(session)) return;
                        JSONObject current = WidgetCache.read(context);
                        JSONObject updated =
                                WidgetProjection.fromWorkspace(
                                        payload, current, session.ownerId, true);
                        // Keep the old projection visibly outdated until React has
                        // fetched Google events and published a fresh snapshot.
                        WidgetCache.write(context, session.ownerId, updated.toString(), true);
                        WidgetRenderer.renderAll(context);
                        TracklyWidgetsPlugin plugin = WidgetSession.plugin();
                        if (plugin != null) plugin.notifyWorkspaceChanged(session.ownerId);
                    } catch (WidgetRepository.RepositoryException exception) {
                        WidgetCache.markStale(context);
                        WidgetRenderer.renderAll(context);
                        if (exception.authentication) openFallback(context, taskAction, id);
                        else showMessage(context, "Could not update. Open Trackly to retry.");
                    } catch (Exception exception) {
                        WidgetCache.markStale(context);
                        WidgetRenderer.renderAll(context);
                        showMessage(context, "Could not update. Open Trackly to retry.");
                    } finally {
                        main.post(result::finish);
                    }
                });
    }

    private static void openFallback(Context context, boolean taskAction, String id) {
        android.net.Uri uri =
                taskAction ? WidgetLinks.taskToggle(id) : WidgetLinks.habitToggle(id);
        Intent fallback = new Intent(Intent.ACTION_VIEW, uri);
        fallback.setClass(context, MainActivity.class);
        fallback.setPackage(context.getPackageName());
        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        new Handler(Looper.getMainLooper()).post(() -> context.startActivity(fallback));
    }

    private static void showMessage(Context context, String message) {
        new Handler(Looper.getMainLooper())
                .post(() -> Toast.makeText(context, message, Toast.LENGTH_SHORT).show());
    }

    private static boolean networkAvailable(Context context) {
        ConnectivityManager manager =
                (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (manager == null) return false;
        Network network = manager.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities capabilities = manager.getNetworkCapabilities(network);
        return capabilities != null
                && (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                        || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                        || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN));
    }
}
