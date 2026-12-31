package app.trackly.android.widgets;

/** Upcoming local and Google Calendar launcher provider. */
public final class UpcomingCalendarWidgetProvider extends BaseWidgetProvider {
    @Override
    protected WidgetKind getKind() {
        return WidgetKind.UPCOMING_CALENDAR;
    }
}
