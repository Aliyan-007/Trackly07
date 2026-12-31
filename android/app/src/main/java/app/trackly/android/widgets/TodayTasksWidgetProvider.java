package app.trackly.android.widgets;

/** Today's Tasks launcher provider. */
public final class TodayTasksWidgetProvider extends BaseWidgetProvider {
    @Override
    protected WidgetKind getKind() {
        return WidgetKind.TODAY_TASKS;
    }
}
