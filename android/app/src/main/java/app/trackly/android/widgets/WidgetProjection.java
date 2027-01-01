package app.trackly.android.widgets;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/** Whitelist and size-bound the only projection persisted for launcher widgets. */
final class WidgetProjection {
    private static final int MAX_TEXT = 240;
    private static final int MAX_ITEMS = 100;
    private static final int MAX_EVENTS = 12;

    private WidgetProjection() {}

    static JSONObject sanitize(String raw, String ownerId, boolean stale) throws JSONException {
        if (raw == null || raw.length() == 0 || raw.length() > 512 * 1024 || ownerId == null) {
            throw new JSONException("invalid projection");
        }
        JSONObject source = new JSONObject(raw);
        if (!ownerId.equals(source.optString("ownerId", "")) || !validOwner(ownerId)) {
            throw new JSONException("owner mismatch");
        }
        boolean syncEnabled = source.optBoolean("syncEnabled", false);
        JSONObject categories = sanitizeCategories(source.optJSONObject("categories"));
        JSONObject out = new JSONObject();
        out.put("ownerId", ownerId);
        out.put("date", validDate(source.optString("date", "")) ? source.optString("date") : today());
        out.put("updatedAt", text(source, "updatedAt", nowIso(), 64));
        out.put("theme", normalizeTheme(source.optString("theme", "midnight")));
        out.put("syncEnabled", syncEnabled);
        out.put("categories", categories);
        out.put("stale", stale || !syncEnabled || source.optBoolean("stale", false));
        out.put(
                "tasks",
                syncEnabled && categories.optBoolean("tasks", false)
                        ? sanitizeTasks(source.optJSONArray("tasks"))
                        : new JSONArray());
        out.put(
                "habits",
                syncEnabled && categories.optBoolean("habits", false)
                        ? sanitizeHabits(source.optJSONArray("habits"))
                        : new JSONArray());
        out.put(
                "events",
                syncEnabled && categories.optBoolean("calendar", false)
                        ? sanitizeEvents(source.optJSONArray("events"))
                        : new JSONArray());
        out.put(
                "calendar",
                syncEnabled && categories.optBoolean("calendar", false)
                        ? sanitizeCalendar(source.optJSONObject("calendar"))
                        : sanitizeCalendar(null));
        return out;
    }

    /**
     * Reuse the existing owner workspace for a native toggle, but copy only the
     * widget fields into the cache. The raw payload is never cached here.
     */
    static JSONObject fromWorkspace(
            JSONObject payload, JSONObject current, String ownerId, boolean stale) throws JSONException {
        boolean syncEnabled = current != null && current.optBoolean("syncEnabled", false);
        JSONObject categories =
                sanitizeCategories(current != null ? current.optJSONObject("categories") : null);
        JSONObject out = new JSONObject();
        out.put("ownerId", ownerId);
        out.put("date", today());
        out.put("updatedAt", nowIso());
        out.put("theme", current != null ? normalizeTheme(current.optString("theme", "midnight")) : "midnight");
        out.put("syncEnabled", syncEnabled);
        out.put("categories", categories);
        out.put("stale", stale || !syncEnabled);
        out.put(
                "tasks",
                syncEnabled && categories.optBoolean("tasks", false)
                        ? sanitizeTasks(payload.optJSONArray("tasks"))
                        : new JSONArray());
        out.put(
                "habits",
                syncEnabled && categories.optBoolean("habits", false)
                        ? habitsFromPayload(payload.optJSONArray("habits"))
                        : new JSONArray());
        out.put(
                "events",
                syncEnabled && categories.optBoolean("calendar", false) && current != null
                        ? sanitizeEvents(current.optJSONArray("events"))
                        : new JSONArray());
        out.put(
                "calendar",
                syncEnabled && categories.optBoolean("calendar", false) && current != null
                        ? sanitizeCalendar(current.optJSONObject("calendar"))
                        : sanitizeCalendar(null));
        return out;
    }

    private static JSONObject sanitizeCategories(JSONObject input) throws JSONException {
        JSONObject out = new JSONObject();
        out.put("tasks", input != null && input.optBoolean("tasks", false));
        out.put("habits", input != null && input.optBoolean("habits", false));
        out.put("calendar", input != null && input.optBoolean("calendar", false));
        return out;
    }

    private static JSONArray sanitizeTasks(JSONArray input) throws JSONException {
        JSONArray out = new JSONArray();
        if (input == null) return out;
        for (int index = 0; index < input.length() && out.length() < MAX_ITEMS; index++) {
            JSONObject item = input.optJSONObject(index);
            if (item == null || item.optBoolean("archived", false)) continue;
            String id = id(item.optString("id", ""));
            String due = item.optString("due", "");
            if (id.length() == 0 || !validDate(due)) continue;
            JSONObject clean = new JSONObject();
            clean.put("id", id);
            clean.put("title", text(item, "title", "Untitled task", MAX_TEXT));
            clean.put("subject", text(item, "subject", "", MAX_TEXT));
            clean.put("due", due);
            String priority = item.optString("priority", "medium");
            clean.put(
                    "priority",
                    priority.equals("high") || priority.equals("low") ? priority : "medium");
            String status = item.optString("status", "todo");
            clean.put(
                    "status",
                    status.equals("doing") || status.equals("done") ? status : "todo");
            out.put(clean);
        }
        return out;
    }

    private static JSONArray sanitizeHabits(JSONArray input) throws JSONException {
        JSONArray out = new JSONArray();
        if (input == null) return out;
        for (int index = 0; index < input.length() && out.length() < MAX_ITEMS; index++) {
            JSONObject item = input.optJSONObject(index);
            if (item == null) continue;
            String id = id(item.optString("id", ""));
            if (id.length() == 0) continue;
            JSONObject clean = new JSONObject();
            clean.put("id", id);
            clean.put("name", text(item, "name", "Untitled habit", MAX_TEXT));
            clean.put("completedDates", dates(item.optJSONArray("completedDates"), 8));
            out.put(clean);
        }
        return out;
    }

    private static JSONArray habitsFromPayload(JSONArray input) throws JSONException {
        JSONArray out = new JSONArray();
        if (input == null) return out;
        Set<String> nearby = nearbyDates();
        for (int index = 0; index < input.length() && out.length() < MAX_ITEMS; index++) {
            JSONObject item = input.optJSONObject(index);
            if (item == null) continue;
            String id = id(item.optString("id", ""));
            if (id.length() == 0) continue;
            JSONObject clean = new JSONObject();
            clean.put("id", id);
            clean.put("name", text(item, "name", "Untitled habit", MAX_TEXT));
            JSONArray source = item.optJSONArray("completedDates");
            if (source == null) source = item.optJSONArray("completed");
            JSONArray dates = new JSONArray();
            if (source != null) {
                for (int dateIndex = 0; dateIndex < source.length(); dateIndex++) {
                    String value = source.optString(dateIndex, "");
                    if (validDate(value) && nearby.contains(value)) dates.put(value);
                }
            }
            clean.put("completedDates", dates);
            out.put(clean);
        }
        return out;
    }

    private static JSONArray sanitizeEvents(JSONArray input) throws JSONException {
        JSONArray out = new JSONArray();
        if (input == null) return out;
        for (int index = 0; index < input.length() && out.length() < MAX_EVENTS; index++) {
            JSONObject item = input.optJSONObject(index);
            if (item == null) continue;
            String source = item.optString("source", "");
            if (!source.equals("local") && !source.equals("google")) continue;
            String date = item.optString("date", "");
            if (!validDate(date)) continue;
            JSONObject clean = new JSONObject();
            clean.put("id", id(item.optString("id", "")));
            clean.put("title", text(item, "title", "Untitled event", MAX_TEXT));
            clean.put("date", date);
            clean.put("start", text(item, "start", "", 64));
            clean.put("end", text(item, "end", "", 64));
            clean.put("startLabel", text(item, "startLabel", item.optBoolean("allDay") ? "All day" : "", 80));
            clean.put("endLabel", text(item, "endLabel", "", 80));
            clean.put("dateLabel", text(item, "dateLabel", date, 80));
            clean.put("timeZone", text(item, "timeZone", "", 80));
            clean.put("allDay", item.optBoolean("allDay", false));
            clean.put("location", text(item, "location", "", MAX_TEXT));
            clean.put("source", source);
            JSONArray sources = new JSONArray();
            JSONArray inputSources = item.optJSONArray("sources");
            if (inputSources != null) {
                for (int sourceIndex = 0; sourceIndex < inputSources.length(); sourceIndex++) {
                    String value = inputSources.optString(sourceIndex, "");
                    if ((value.equals("local") || value.equals("google")) && !contains(sources, value)) {
                        sources.put(value);
                    }
                }
            }
            if (sources.length() == 0) sources.put(source);
            clean.put("sources", sources);
            out.put(clean);
        }
        return out;
    }

    private static JSONObject sanitizeCalendar(JSONObject input) throws JSONException {
        JSONObject out = new JSONObject();
        boolean connected = input != null && input.optBoolean("connected", false);
        out.put("configured", input != null && input.optBoolean("configured", false));
        out.put("connected", connected);
        out.put("authorizationExpired", input != null && input.optBoolean("authorizationExpired", false));
        out.put("unavailable", input != null && input.optBoolean("unavailable", false));
        return out;
    }

    private static JSONArray dates(JSONArray input, int maximum) throws JSONException {
        JSONArray out = new JSONArray();
        if (input == null) return out;
        Set<String> seen = new HashSet<>();
        for (int index = 0; index < input.length() && out.length() < maximum; index++) {
            String value = input.optString(index, "");
            if (validDate(value) && seen.add(value)) out.put(value);
        }
        return out;
    }

    private static boolean contains(JSONArray array, String value) {
        for (int index = 0; index < array.length(); index++) {
            if (value.equals(array.optString(index, ""))) return true;
        }
        return false;
    }

    private static String text(JSONObject object, String key, String fallback, int maximum) {
        String value = object.optString(key, fallback);
        if (value == null) value = fallback;
        value = value.replaceAll("[\\u0000-\\u001f\\u007f]", " ").trim();
        if (value.length() == 0) value = fallback;
        return value.length() > maximum ? value.substring(0, maximum) : value;
    }

    private static String id(String value) {
        if (value == null) return "";
        String clean = value.trim();
        if (!clean.matches("[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}")) return "";
        String lower = clean.toLowerCase(Locale.US);
        if (lower.contains("access_token") || lower.contains("refresh_token")
                || lower.contains("secret") || lower.contains("password")) return "";
        return clean;
    }

    private static boolean validOwner(String value) {
        return value != null && value.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    }

    static String normalizeTheme(String value) {
        if (value == null) return "midnight";
        if (value.equals("dark")) return "midnight";
        if (value.equals("light")) return "pearl";
        return validTheme(value) ? value : "midnight";
    }

    static boolean validTheme(String value) {
        return value != null
                && (value.equals("midnight")
                || value.equals("pearl")
                || value.equals("light")
                || value.equals("dark")
                || value.equals("superhero")
                || value.equals("anime")
                || value.equals("galaxy")
                || value.equals("nature")
                || value.equals("cyberpunk"));
    }

    static boolean validDate(String value) {
        if (value == null || !value.matches("\\d{4}-\\d{2}-\\d{2}")) return false;
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        format.setLenient(false);
        ParsePosition position = new ParsePosition(0);
        Date parsed = format.parse(value, position);
        return parsed != null && position.getIndex() == value.length() && value.equals(format.format(parsed));
    }

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    static String nowIso() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date());
    }

    private static Set<String> nearbyDates() {
        Set<String> result = new HashSet<>();
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        for (int offset = -1; offset <= 1; offset++) {
            Calendar calendar = Calendar.getInstance();
            calendar.add(Calendar.DATE, offset);
            result.add(format.format(calendar.getTime()));
        }
        return result;
    }
}
