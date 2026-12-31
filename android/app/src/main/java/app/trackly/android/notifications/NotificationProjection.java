package app.trackly.android.notifications;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Constructs a new allow-listed object; unknown input fields are never copied. */
final class NotificationProjection {
    static final int SCHEMA_VERSION = 1;
    private static final int MAX_REMINDERS = 60;
    private static final int MAX_TEXT = 180;

    private NotificationProjection() {}

    static JSONObject sanitize(String raw, String ownerId) throws JSONException {
        if (raw == null || raw.length() == 0 || raw.length() > 512 * 1024) {
            throw new JSONException("invalid payload");
        }
        JSONObject source = new JSONObject(raw);
        if (source.optInt("schemaVersion", -1) != SCHEMA_VERSION) throw new JSONException("version");
        if (ownerId == null || !ownerId.equals(source.optString("ownerId", ""))) {
            throw new JSONException("owner");
        }
        if (!validId(ownerId)) throw new JSONException("owner id");
        boolean enabled = source.optBoolean("enabled", false);
        JSONObject out = new JSONObject();
        out.put("schemaVersion", SCHEMA_VERSION);
        out.put("ownerId", ownerId);
        out.put("enabled", enabled);
        out.put("revision", text(source, "revision", "", 80));
        out.put("generatedAt", text(source, "generatedAt", "", 64));
        out.put("timezone", text(source, "timezone", "Local time", 80));
        out.put("hideDetails", source.optBoolean("hideDetails", true));
        out.put("quietHours", sanitizeQuietHours(source.optJSONObject("quietHours")));
        out.put("reminders", enabled ? sanitizeReminders(source.optJSONArray("reminders")) : new JSONArray());
        return out;
    }

    private static JSONObject sanitizeQuietHours(JSONObject input) throws JSONException {
        JSONObject out = new JSONObject();
        out.put("enabled", input != null && input.optBoolean("enabled", false));
        String start = input == null ? "" : input.optString("start", "");
        String end = input == null ? "" : input.optString("end", "");
        out.put("start", validTime(start) ? start : "22:00");
        out.put("end", validTime(end) ? end : "07:00");
        return out;
    }

    private static JSONArray sanitizeReminders(JSONArray input) throws JSONException {
        JSONArray out = new JSONArray();
        if (input == null) return out;
        for (int index = 0; index < input.length() && out.length() < MAX_REMINDERS; index++) {
            JSONObject item = input.optJSONObject(index);
            if (item == null) continue;
            String id = validId(item.optString("id", "")) ? item.optString("id") : "";
            String due = item.optString("due", "");
            String startTime = item.optString("startTime", "");
            String source = item.optString("source", "");
            String category = item.optString("category", "");
            String route = item.optString("route", "");
            if (id.length() == 0 || !validDate(due) || !validTime(startTime)) continue;
            if (!source.equals("task") && !source.equals("habit")
                    && !source.equals("calendar") && !source.equals("summary")) continue;
            if (!category.equals("tasks") && !category.equals("habits")
                    && !category.equals("calendar") && !category.equals("general")) continue;
            if (!route.equals("/app") && !route.equals("/tasks")
                    && !route.equals("/habits") && !route.equals("/timetable")) continue;
            if (!validCategory(source, category) || !routeFor(source).equals(route)) continue;
            long startAt = item.optLong("startAt", 0);
            boolean absolute = item.optBoolean("absolute", false);
            if (absolute && startAt <= 0) continue;
            JSONObject clean = new JSONObject();
            clean.put("id", id);
            clean.put("title", text(item, "title", "Trackly reminder", MAX_TEXT));
            clean.put("subject", text(item, "subject", "", MAX_TEXT));
            clean.put("due", due);
            clean.put("startTime", startTime);
            clean.put("startAt", Math.max(0, startAt));
            clean.put("leadMinutes", Math.max(0, Math.min(10_080, item.optInt("leadMinutes", 0))));
            clean.put("source", source);
            clean.put("category", category);
            clean.put("route", route);
            clean.put("repeat", item.optBoolean("repeat", false));
            clean.put("absolute", absolute);
            clean.put("overdue", item.optBoolean("overdue", false));
            clean.put("allDay", item.optBoolean("allDay", false));
            out.put(clean);
        }
        return out;
    }

    private static boolean validCategory(String source, String category) {
        if (source.equals("task")) return category.equals("tasks");
        if (source.equals("habit")) return category.equals("habits");
        if (source.equals("calendar")) return category.equals("calendar");
        // Task and habit summaries retain their own Android channel; only the
        // general summary uses the general category.
        return source.equals("summary")
                && (category.equals("tasks") || category.equals("habits") || category.equals("general"));
    }

    private static String routeFor(String source) {
        if (source.equals("task")) return "/tasks";
        if (source.equals("habit")) return "/habits";
        if (source.equals("calendar")) return "/timetable";
        return "/app";
    }

    private static String text(JSONObject object, String key, String fallback, int maximum) {
        String value = object.optString(key, fallback);
        if (value == null) value = fallback;
        value = value.replaceAll("[\\u0000-\\u001f\\u007f]", " ").trim();
        if (value.length() == 0) value = fallback;
        return value.length() > maximum ? value.substring(0, maximum) : value;
    }

    private static boolean validId(String value) {
        if (value == null || !value.matches("[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}")) return false;
        String lower = value.toLowerCase(Locale.US);
        return !lower.contains("access_token") && !lower.contains("refresh_token")
                && !lower.contains("secret") && !lower.contains("password");
    }

    static boolean validDate(String value) {
        if (value == null || !value.matches("\\d{4}-\\d{2}-\\d{2}")) return false;
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        format.setLenient(false);
        ParsePosition position = new ParsePosition(0);
        Date parsed = format.parse(value, position);
        return parsed != null && position.getIndex() == value.length() && value.equals(format.format(parsed));
    }

    static boolean validTime(String value) {
        return value != null && value.matches("(?:[01]\\d|2[0-3]):[0-5]\\d");
    }
}
