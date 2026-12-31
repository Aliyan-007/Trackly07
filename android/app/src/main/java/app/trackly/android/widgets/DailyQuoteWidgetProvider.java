package app.trackly.android.widgets;

import android.content.Context;
import android.content.Intent;

/** Daily Quote launcher provider with a local manual-refresh action. */
public final class DailyQuoteWidgetProvider extends BaseWidgetProvider {
    @Override
    protected WidgetKind getKind() {
        return WidgetKind.DAILY_QUOTE;
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && DailyQuoteScheduler.ACTION_REFRESH.equals(intent.getAction())) {
            DailyQuoteScheduler.manualRefresh(context.getApplicationContext());
            return;
        }
        super.onReceive(context, intent);
    }
}
