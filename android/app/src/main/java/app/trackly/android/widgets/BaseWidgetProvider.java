package app.trackly.android.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Shared lifecycle for the five providers; each kind still has its own receiver. */
public abstract class BaseWidgetProvider extends AppWidgetProvider {
    protected abstract WidgetKind getKind();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        WidgetRenderer.update(context, manager, appWidgetIds, getKind());
    }

    @Override
    public void onAppWidgetOptionsChanged(
            Context context,
            AppWidgetManager manager,
            int appWidgetId,
            Bundle newOptions) {
        WidgetRenderer.update(context, manager, new int[] {appWidgetId}, getKind());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && WidgetActions.isToggleAction(intent.getAction())) {
            PendingResult result = goAsync();
            WidgetActions.handle(context, intent, result, getKind());
            return;
        }
        super.onReceive(context, intent);
    }
}
