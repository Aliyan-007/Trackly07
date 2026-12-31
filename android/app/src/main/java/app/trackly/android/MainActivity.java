package app.trackly.android;

import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import app.trackly.android.widgets.TracklyWidgetsPlugin;
import app.trackly.android.notifications.TracklyNotificationsPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    protected void load() {
        // BridgeActivity calls load() from onCreate; register before its bridge is built.
        registerPlugin(TracklyWidgetsPlugin.class);
        registerPlugin(TracklyNotificationsPlugin.class);
        super.load();
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSystemBars();
    }

    @Override
    public void onResume() {
        super.onResume();
        configureSystemBars();
    }

    private void configureSystemBars() {
        Window window = getWindow();
        // Reapply the colors supplied by Capacitor/theme instead of a hardcoded value.
        window.setStatusBarColor(window.getStatusBarColor());
        window.setNavigationBarColor(window.getNavigationBarColor());
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(window, window.getDecorView());
        int visibility = window.getDecorView().getSystemUiVisibility();
        // Capacitor and the React theme own the colors. Preserve their contrast
        // choices when Android resumes the activity instead of forcing light bars.
        controller.setAppearanceLightStatusBars(
                (visibility & View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) != 0);
        controller.setAppearanceLightNavigationBars(
                (visibility & View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR) != 0);
    }
}
