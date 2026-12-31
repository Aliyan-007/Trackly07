package app.trackly.android.widgets;

/** Daily Habit Progress launcher provider. */
public final class HabitProgressWidgetProvider extends BaseWidgetProvider {
    @Override
    protected WidgetKind getKind() {
        return WidgetKind.HABIT_PROGRESS;
    }
}
