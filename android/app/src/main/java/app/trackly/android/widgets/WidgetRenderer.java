package app.trackly.android.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import app.trackly.android.R;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Binds native RemoteViews only; no React or CSS is rendered by a launcher. */
final class WidgetRenderer {
    private static final int MAX_ROWS = 3;
    private static final int[] TASK_ROWS = {
        R.id.widget_task_row_1, R.id.widget_task_row_2, R.id.widget_task_row_3
    };
    private static final int[] TASK_TITLES = {
        R.id.widget_task_title_1, R.id.widget_task_title_2, R.id.widget_task_title_3
    };
    private static final int[] TASK_METAS = {
        R.id.widget_task_meta_1, R.id.widget_task_meta_2, R.id.widget_task_meta_3
    };
    private static final int[] TASK_TOGGLES = {
        R.id.widget_task_toggle_1, R.id.widget_task_toggle_2, R.id.widget_task_toggle_3
    };
    private static final int[] EVENT_ROWS = {
        R.id.widget_event_row_1, R.id.widget_event_row_2, R.id.widget_event_row_3
    };
    private static final int[] EVENT_TITLES = {
        R.id.widget_event_title_1, R.id.widget_event_title_2, R.id.widget_event_title_3
    };
    private static final int[] EVENT_METAS = {
        R.id.widget_event_meta_1, R.id.widget_event_meta_2, R.id.widget_event_meta_3
    };
    private static final int[] EVENT_SOURCES = {
        R.id.widget_event_source_1, R.id.widget_event_source_2, R.id.widget_event_source_3
    };
    private static final int[] HABIT_ROWS = {
        R.id.widget_habit_row_1, R.id.widget_habit_row_2, R.id.widget_habit_row_3
    };
    private static final int[] HABIT_NAMES = {
        R.id.widget_habit_name_1, R.id.widget_habit_name_2, R.id.widget_habit_name_3
    };
    private static final int[] HABIT_METAS = {
        R.id.widget_habit_meta_1, R.id.widget_habit_meta_2, R.id.widget_habit_meta_3
    };
    private static final int[] HABIT_TOGGLES = {
        R.id.widget_habit_toggle_1, R.id.widget_habit_toggle_2, R.id.widget_habit_toggle_3
    };

    private WidgetRenderer() {}

    static void renderAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        update(context, manager, ids(context, TodayTasksWidgetProvider.class), WidgetKind.TODAY_TASKS);
        update(
                context,
                manager,
                ids(context, UpcomingCalendarWidgetProvider.class),
                WidgetKind.UPCOMING_CALENDAR);
        update(context, manager, ids(context, HabitProgressWidgetProvider.class), WidgetKind.HABIT_PROGRESS);
        update(context, manager, ids(context, QuickAddTaskWidgetProvider.class), WidgetKind.QUICK_ADD_TASK);
        update(context, manager, ids(context, DailyQuoteWidgetProvider.class), WidgetKind.DAILY_QUOTE);
    }

    static void update(
            Context context, AppWidgetManager manager, int[] appWidgetIds, WidgetKind kind) {
        if (appWidgetIds == null) return;
        JSONObject snapshot = WidgetCache.read(context);
        if (snapshot == null) snapshot = emptySnapshot();
        JSONObject savedTheme = ThemeCache.read(context);
        if (kind == WidgetKind.DAILY_QUOTE) {
            JSONObject quote = QuoteCache.read(context);
            WidgetTheme quoteTheme = WidgetTheme.from(
                    savedTheme != null ? savedTheme : quote != null ? quote : snapshot);
            for (int appWidgetId : appWidgetIds) {
                RemoteViews views = new RemoteViews(context.getPackageName(), layout(kind));
                bindQuote(context, views, quote, quoteTheme, appWidgetId);
                manager.updateAppWidget(appWidgetId, views);
            }
            return;
        }
        WidgetTheme theme = WidgetTheme.from(savedTheme != null ? savedTheme : snapshot);
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), layout(kind));
            bind(context, views, snapshot, theme, kind, appWidgetId);
            manager.updateAppWidget(appWidgetId, views);
        }
    }

    private static int[] ids(Context context, Class<?> provider) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, provider));
    }

    private static int layout(WidgetKind kind) {
        switch (kind) {
            case UPCOMING_CALENDAR:
                return R.layout.widget_upcoming_calendar;
            case HABIT_PROGRESS:
                return R.layout.widget_habit_progress;
            case QUICK_ADD_TASK:
                return R.layout.widget_quick_add_task;
            case DAILY_QUOTE:
                return R.layout.widget_daily_quote;
            case TODAY_TASKS:
            default:
                return R.layout.widget_today_tasks;
        }
    }

    private static void bind(
            Context context,
            RemoteViews views,
            JSONObject snapshot,
            WidgetTheme theme,
            WidgetKind kind,
            int appWidgetId) {
        String owner = snapshot.optString("ownerId", "");
        boolean authenticated = authenticated(snapshot);
        boolean stale =
                snapshot.optBoolean("stale", false)
                        || !authenticated && owner.length() > 0
                        || !snapshot.optBoolean("syncEnabled", false) && owner.length() > 0;
        if (!WidgetProjection.today().equals(snapshot.optString("date", ""))) stale = true;
        views.setInt(R.id.widget_root, "setBackgroundResource", theme.backgroundResource);
        String title =
                kind == WidgetKind.UPCOMING_CALENDAR
                        ? "Upcoming Calendar"
                        : kind == WidgetKind.HABIT_PROGRESS
                                ? "Habit Progress"
                                : kind == WidgetKind.QUICK_ADD_TASK ? "Quick Add Task" : "Today’s Tasks";
        text(views, R.id.widget_title, title, theme.ink);
        text(
                views,
                R.id.widget_subtitle,
                kind == WidgetKind.UPCOMING_CALENDAR
                        ? "Local + Google"
                        : kind == WidgetKind.HABIT_PROGRESS
                                ? "Daily consistency"
                                : kind == WidgetKind.QUICK_ADD_TASK
                                        ? "Existing task form"
                                        : shortToday(),
                theme.muted);
        text(
                views,
                R.id.widget_status,
                owner.length() == 0
                        ? "Sign in to sync"
                        : stale ? "Outdated · open Trackly to refresh" : "Up to date",
                stale || owner.length() == 0 ? theme.accent : theme.muted);
        views.setViewVisibility(R.id.widget_empty, View.GONE);
        click(
                views,
                R.id.widget_open,
                WidgetLinks.activity(context, openUri(kind), WidgetLinks.requestCode("open", appWidgetId, 1)));
        switch (kind) {
            case TODAY_TASKS:
                bindTasks(context, views, snapshot, theme, authenticated, stale, appWidgetId);
                break;
            case UPCOMING_CALENDAR:
                bindCalendar(context, views, snapshot, theme, owner, appWidgetId);
                break;
            case HABIT_PROGRESS:
                bindHabits(context, views, snapshot, theme, authenticated, appWidgetId);
                break;
            case QUICK_ADD_TASK:
                bindQuickAdd(context, views, snapshot, theme, authenticated, appWidgetId);
                break;
        }
    }

    private static void bindQuote(
            Context context,
            RemoteViews views,
            JSONObject quote,
            WidgetTheme theme,
            int appWidgetId) {
        boolean enabled = quote != null && quote.optBoolean("enabled", false);
        boolean stale = !enabled
                || quote.optBoolean("stale", false)
                || !WidgetProjection.today().equals(quote.optString("date", ""));
        views.setInt(R.id.widget_root, "setBackgroundResource", theme.backgroundResource);
        text(views, R.id.widget_title, "Daily Quote", theme.ink);
        text(views, R.id.widget_subtitle, "A little perspective", theme.muted);
        text(
                views,
                R.id.widget_status,
                enabled
                        ? stale ? "Offline · saved quote" : "Daily quote · up to date"
                        : "Daily Quote is off",
                stale || !enabled ? theme.accent : theme.muted);
        text(views, R.id.widget_open, "Open Trackly", theme.ink);
        click(
                views,
                R.id.widget_open,
                WidgetLinks.activity(
                        context,
                        WidgetLinks.quote(),
                        WidgetLinks.requestCode("quote-open", appWidgetId, 80)));
        views.setViewVisibility(R.id.widget_refresh, enabled ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_quote_text, enabled ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_quote_author, enabled ? View.VISIBLE : View.GONE);
        if (!enabled) {
            text(
                    views,
                    R.id.widget_empty,
                    "Enable Daily Quote in Trackly Settings.\nNo sign-in or notification permission is needed.",
                    theme.muted);
            views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
            return;
        }
        text(views, R.id.widget_quote_text, quote.optString("text", ""), theme.ink);
        text(views, R.id.widget_quote_author, "— " + quote.optString("author", ""), theme.muted);
        text(
                views,
                R.id.widget_empty,
                stale ? "Saved quote · refresh when you open Trackly" : "",
                theme.muted);
        views.setViewVisibility(R.id.widget_empty, stale ? View.VISIBLE : View.GONE);
        action(views, R.id.widget_refresh, "Refresh quote", theme);
        views.setContentDescription(R.id.widget_refresh, "Refresh today’s Daily Quote");
        click(
                views,
                R.id.widget_refresh,
                WidgetLinks.broadcast(
                        context,
                        DailyQuoteWidgetProvider.class,
                        DailyQuoteScheduler.ACTION_REFRESH,
                        "refresh",
                        appWidgetId,
                        81));
    }

    private static void bindTasks(
            Context context,
            RemoteViews views,
            JSONObject snapshot,
            WidgetTheme theme,
            boolean authenticated,
            boolean stale,
            int appWidgetId) {
        String today = WidgetProjection.today();
        List<JSONObject> visible = new ArrayList<>();
        int completed = 0;
        JSONArray tasks = snapshot.optJSONArray("tasks");
        if (tasks != null) {
            for (int index = 0; index < tasks.length(); index++) {
                JSONObject task = tasks.optJSONObject(index);
                if (task == null) continue;
                String due = task.optString("due", "");
                boolean done = task.optString("status", "todo").equals("done");
                if (due.equals(today)) {
                    if (done) completed++;
                    visible.add(task);
                } else if (due.compareTo(today) < 0 && !done) {
                    visible.add(task);
                }
            }
        }
        Collections.sort(visible, taskComparator(today));
        int remaining = 0;
        for (JSONObject task : visible) {
            if (!task.optString("status", "todo").equals("done")) remaining++;
        }
        text(views, R.id.widget_date, shortToday(), theme.ink);
        text(
                views,
                R.id.widget_counts,
                completed + " completed · " + remaining + " remaining",
                theme.muted);
        text(
                views,
                R.id.widget_empty,
                authenticated
                        ? "No tasks due today.\nTap Add a task to get started."
                        : "Sign in to see your real daily tasks.",
                theme.muted);
        views.setViewVisibility(R.id.widget_empty, visible.isEmpty() ? View.VISIBLE : View.GONE);
        for (int row = 0; row < MAX_ROWS; row++) {
            if (row >= visible.size()) {
                views.setViewVisibility(TASK_ROWS[row], View.GONE);
                continue;
            }
            JSONObject task = visible.get(row);
            String id = task.optString("id", "");
            boolean done = task.optString("status", "todo").equals("done");
            String due = task.optString("due", today);
            String meta =
                    (due.equals(today) ? "Today" : shortDate(due))
                            + (task.optString("subject", "").length() > 0
                                    ? " · " + task.optString("subject", "")
                                    : "")
                            + (due.compareTo(today) < 0 && !done ? " · Overdue" : "")
                            + (done ? " · Completed" : "");
            views.setViewVisibility(TASK_ROWS[row], View.VISIBLE);
            text(views, TASK_TITLES[row], task.optString("title", "Untitled task"), theme.ink);
            text(views, TASK_METAS[row], meta, due.compareTo(today) < 0 && !done ? danger(theme) : theme.muted);
            semanticAction(views, TASK_TOGGLES[row], done ? "Reopen" : "Complete", theme, done);
            views.setContentDescription(
                    TASK_TOGGLES[row], (done ? "Reopen " : "Complete ") + task.optString("title", "task"));
            click(
                    views,
                    TASK_ROWS[row],
                    WidgetLinks.activity(
                            context,
                            WidgetLinks.task(id),
                            WidgetLinks.requestCode(id, appWidgetId, 10 + row)));
            click(
                    views,
                    TASK_TOGGLES[row],
                    WidgetLinks.broadcast(
                            context,
                            TodayTasksWidgetProvider.class,
                            WidgetActions.ACTION_TOGGLE_TASK,
                            id,
                            appWidgetId,
                            20 + row));
        }
        click(
                views,
                R.id.widget_quick_add,
                WidgetLinks.activity(
                        context,
                        WidgetLinks.tasksAdd(),
                        WidgetLinks.requestCode("add", appWidgetId, 30)));
        action(views, R.id.widget_quick_add, "Add a task", theme);
        text(views, R.id.widget_open, "All tasks", theme.ink);
        if (stale && !visible.isEmpty()) {
            text(views, R.id.widget_status, "Outdated · changes need a refresh", theme.accent);
        }
    }

    private static void bindCalendar(
            Context context,
            RemoteViews views,
            JSONObject snapshot,
            WidgetTheme theme,
            String owner,
            int appWidgetId) {
        String today = WidgetProjection.today();
        List<JSONObject> events = new ArrayList<>();
        JSONArray input = snapshot.optJSONArray("events");
        if (input != null) {
            for (int index = 0; index < input.length() && events.size() < MAX_ROWS; index++) {
                JSONObject event = input.optJSONObject(index);
                if (event != null && event.optString("date", "").compareTo(today) >= 0) events.add(event);
            }
        }
        JSONObject calendar = snapshot.optJSONObject("calendar");
        boolean connected = calendar != null && calendar.optBoolean("connected", false);
        boolean configured = calendar != null && calendar.optBoolean("configured", false);
        boolean expired = calendar != null && calendar.optBoolean("authorizationExpired", false);
        boolean unavailable = calendar != null && calendar.optBoolean("unavailable", false);
        String calendarStatus =
                expired
                        ? "Google authorization expired · reconnect in Timetable"
                        : !connected && configured
                                ? "Google disconnected · local events remain"
                                : !configured
                                        ? "Google not configured · local events remain"
                                        : unavailable ? "Calendar unavailable · saved events may be old" : "Local + Google";
        text(views, R.id.widget_calendar_status, calendarStatus, expired || unavailable ? theme.accent : theme.muted);
        String empty;
        if (owner.length() == 0) {
            empty = "Sign in to see your upcoming events.";
        } else if (expired) {
            empty = "Reconnect Google Calendar in Timetable.\nYour local timetable is unchanged.";
        } else if (!connected && configured) {
            empty = "Google Calendar is disconnected.\nLocal events still appear here.";
        } else if (!configured) {
            empty = "Connect Google Calendar in Timetable.\nLocal events appear here.";
        } else {
            empty = unavailable ? "No current events available.\nSaved events may be outdated." : "No upcoming events.";
        }
        text(views, R.id.widget_empty, empty, theme.muted);
        views.setViewVisibility(R.id.widget_empty, events.isEmpty() ? View.VISIBLE : View.GONE);
        for (int row = 0; row < MAX_ROWS; row++) {
            if (row >= events.size()) {
                views.setViewVisibility(EVENT_ROWS[row], View.GONE);
                continue;
            }
            JSONObject event = events.get(row);
            String id = event.optString("id", "");
            String date = event.optString("date", today);
            String time = event.optBoolean("allDay", false)
                    ? "All day"
                    : event.optString("startLabel", "") +
                            (event.optString("endLabel", "").length() > 0
                                    ? " – " + event.optString("endLabel", "")
                                    : "");
            String zone = event.optString("timeZone", "");
            String meta = event.optString("dateLabel", date) + " · " + time + (zone.length() > 0 ? " · " + zone : "");
            views.setViewVisibility(EVENT_ROWS[row], View.VISIBLE);
            text(views, EVENT_TITLES[row], event.optString("title", "Untitled event"), theme.ink);
            text(views, EVENT_METAS[row], meta, theme.muted);
            text(views, EVENT_SOURCES[row], sourceLabel(event), info(theme));
            click(
                    views,
                    EVENT_ROWS[row],
                    WidgetLinks.activity(
                            context,
                            WidgetLinks.timetable(date, id),
                            WidgetLinks.requestCode(id, appWidgetId, 40 + row)));
        }
        text(views, R.id.widget_open, "Open timetable", theme.ink);
    }

    private static void bindHabits(
            Context context,
            RemoteViews views,
            JSONObject snapshot,
            WidgetTheme theme,
            boolean authenticated,
            int appWidgetId) {
        String today = WidgetProjection.today();
        JSONArray input = snapshot.optJSONArray("habits");
        int total = input == null ? 0 : input.length();
        int completed = 0;
        if (input != null) {
            for (int index = 0; index < input.length(); index++) {
                JSONObject habit = input.optJSONObject(index);
                if (habit != null && completedToday(habit, today)) completed++;
            }
        }
        text(
                views,
                R.id.widget_habit_counts,
                completed + " of " + total + " completed · " + (total - completed) + " remaining",
                theme.muted);
        views.setInt(R.id.widget_habit_progress, "setMax", Math.max(total, 1));
        views.setInt(R.id.widget_habit_progress, "setProgress", completed);
        String empty = authenticated ? "No habits yet.\nOpen Habits to start one." : "Sign in to see your habits.";
        text(views, R.id.widget_empty, empty, theme.muted);
        views.setViewVisibility(R.id.widget_empty, total == 0 ? View.VISIBLE : View.GONE);
        for (int row = 0; row < MAX_ROWS; row++) {
            JSONObject habit = input != null && row < input.length() ? input.optJSONObject(row) : null;
            if (habit == null) {
                views.setViewVisibility(HABIT_ROWS[row], View.GONE);
                continue;
            }
            String id = habit.optString("id", "");
            boolean done = completedToday(habit, today);
            views.setViewVisibility(HABIT_ROWS[row], View.VISIBLE);
            text(views, HABIT_NAMES[row], habit.optString("name", "Untitled habit"), theme.ink);
            text(views, HABIT_METAS[row], done ? "Completed today" : "Not completed today", theme.muted);
            semanticAction(views, HABIT_TOGGLES[row], done ? "Undo" : "Done", theme, done);
            views.setContentDescription(
                    HABIT_TOGGLES[row], (done ? "Undo " : "Complete ") + habit.optString("name", "habit"));
            click(
                    views,
                    HABIT_ROWS[row],
                    WidgetLinks.activity(
                            context,
                            WidgetLinks.habit(id),
                            WidgetLinks.requestCode(id, appWidgetId, 50 + row)));
            click(
                    views,
                    HABIT_TOGGLES[row],
                    WidgetLinks.broadcast(
                            context,
                            HabitProgressWidgetProvider.class,
                            WidgetActions.ACTION_TOGGLE_HABIT,
                            id,
                            appWidgetId,
                            60 + row));
        }
        text(views, R.id.widget_open, "Open habits", theme.ink);
    }

    private static void bindQuickAdd(
            Context context,
            RemoteViews views,
            JSONObject snapshot,
            WidgetTheme theme,
            boolean authenticated,
            int appWidgetId) {
        text(
                views,
                R.id.widget_quick_description,
                authenticated
                        ? "Create a task in Trackly’s existing form. Tasks refresh after saving."
                        : "Sign in to create a task and sync it to your widgets.",
                theme.muted);
        action(views, R.id.widget_quick_add, "Add a task", theme);
        text(views, R.id.widget_open, "All tasks", theme.ink);
        click(
                views,
                R.id.widget_quick_add,
                WidgetLinks.activity(
                        context,
                        WidgetLinks.tasksAdd(),
                        WidgetLinks.requestCode("quick-add", appWidgetId, 70)));
    }

    private static boolean authenticated(JSONObject snapshot) {
        WidgetSession.Session session = WidgetSession.get();
        return session != null
                && session.canWrite()
                && snapshot.optBoolean("syncEnabled", false)
                && session.ownerId.equals(snapshot.optString("ownerId", ""));
    }

    private static boolean completedToday(JSONObject habit, String today) {
        JSONArray dates = habit.optJSONArray("completedDates");
        if (dates == null) return false;
        for (int index = 0; index < dates.length(); index++) {
            if (today.equals(dates.optString(index, ""))) return true;
        }
        return false;
    }

    private static String sourceLabel(JSONObject event) {
        JSONArray sources = event.optJSONArray("sources");
        boolean local = false;
        boolean google = false;
        if (sources != null) {
            for (int index = 0; index < sources.length(); index++) {
                String source = sources.optString(index, "");
                local |= source.equals("local");
                google |= source.equals("google");
            }
        }
        if (local && google) return "Local + Google";
        return google ? "Google" : "Local";
    }

    private static Uri openUri(WidgetKind kind) {
        switch (kind) {
            case UPCOMING_CALENDAR:
                return WidgetLinks.timetable(WidgetProjection.today(), "");
            case HABIT_PROGRESS:
                return WidgetLinks.habit("");
            case QUICK_ADD_TASK:
            case TODAY_TASKS:
            default:
                return WidgetLinks.tasks();
        }
    }

    private static Comparator<JSONObject> taskComparator(final String today) {
        return new Comparator<JSONObject>() {
            @Override
            public int compare(JSONObject left, JSONObject right) {
                String leftDue = left.optString("due", "");
                String rightDue = right.optString("due", "");
                boolean leftDone = left.optString("status", "todo").equals("done");
                boolean rightDone = right.optString("status", "todo").equals("done");
                int leftGroup = leftDone ? 2 : leftDue.compareTo(today) < 0 ? 0 : 1;
                int rightGroup = rightDone ? 2 : rightDue.compareTo(today) < 0 ? 0 : 1;
                if (leftGroup != rightGroup) return leftGroup - rightGroup;
                int due = leftDue.compareTo(rightDue);
                return due != 0 ? due : left.optString("title", "").compareTo(right.optString("title", ""));
            }
        };
    }

    private static void text(RemoteViews views, int id, String value, int color) {
        views.setTextViewText(id, value == null ? "" : value);
        views.setTextColor(id, color);
    }

    private static boolean pearl(WidgetTheme theme) {
        return theme.backgroundResource == R.drawable.widget_background_pearl;
    }

    private static int sage(WidgetTheme theme) {
        return pearl(theme) ? Color.rgb(66, 107, 75) : Color.rgb(130, 168, 137);
    }

    private static int danger(WidgetTheme theme) {
        return pearl(theme) ? Color.rgb(168, 78, 78) : Color.rgb(217, 140, 140);
    }

    private static int info(WidgetTheme theme) {
        return pearl(theme) ? Color.rgb(66, 107, 150) : Color.rgb(141, 182, 223);
    }

    private static void action(RemoteViews views, int id, String label, WidgetTheme theme) {
        views.setInt(id, "setBackgroundColor", theme.accent);
        text(views, id, label, theme.onAccent);
    }

    private static void semanticAction(
            RemoteViews views, int id, String label, WidgetTheme theme, boolean completed) {
        int color = completed ? sage(theme) : theme.accent;
        views.setInt(id, "setBackgroundColor", color);
        text(views, id, label, completed && pearl(theme) ? Color.rgb(255, 255, 255) : theme.onAccent);
    }

    private static void click(RemoteViews views, int id, PendingIntent pendingIntent) {
        if (pendingIntent != null) views.setOnClickPendingIntent(id, pendingIntent);
    }

    private static String shortToday() {
        return new SimpleDateFormat("EEE, MMM d", Locale.getDefault()).format(new Date());
    }

    private static String shortDate(String value) {
        if (!WidgetProjection.validDate(value)) return value;
        try {
            Date date = new SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(value);
            return new SimpleDateFormat("MMM d", Locale.getDefault()).format(date);
        } catch (Exception ignored) {
            return value;
        }
    }

    private static JSONObject emptySnapshot() {
        try {
            JSONObject snapshot = new JSONObject();
            snapshot.put("ownerId", "");
            snapshot.put("date", WidgetProjection.today());
            snapshot.put("updatedAt", "");
            snapshot.put("theme", "midnight");
            snapshot.put("syncEnabled", false);
            JSONObject categories = new JSONObject();
            categories.put("tasks", false);
            categories.put("habits", false);
            categories.put("calendar", false);
            snapshot.put("categories", categories);
            snapshot.put("stale", true);
            snapshot.put("tasks", new JSONArray());
            snapshot.put("habits", new JSONArray());
            snapshot.put("events", new JSONArray());
            snapshot.put("calendar", new JSONObject());
            return snapshot;
        } catch (JSONException ignored) {
            return new JSONObject();
        }
    }
}
