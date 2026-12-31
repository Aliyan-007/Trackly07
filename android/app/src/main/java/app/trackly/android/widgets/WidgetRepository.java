package app.trackly.android.widgets;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Pattern;

/** Owner-scoped access to the existing trackly_workspaces table through PostgREST/RLS. */
final class WidgetRepository {
    private static final int TIMEOUT_MS = 10_000;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_.:-]{0,255}");

    static final class RepositoryException extends Exception {
        final boolean authentication;

        RepositoryException(String message, boolean authentication) {
            super(message);
            this.authentication = authentication;
        }
    }

    private WidgetRepository() {}

    static JSONObject toggleTask(WidgetSession.Session session, String taskId)
            throws RepositoryException, JSONException {
        if (!validId(taskId)) throw new RepositoryException("Invalid task", false);
        JSONObject payload = load(session);
        JSONArray tasks = payload.optJSONArray("tasks");
        if (tasks == null) throw new RepositoryException("Workspace is unavailable", false);
        for (int index = 0; index < tasks.length(); index++) {
            JSONObject task = tasks.optJSONObject(index);
            if (task == null || !taskId.equals(task.optString("id", ""))) continue;
            boolean done = task.optString("status", "todo").equals("done");
            task.put("status", done ? "todo" : "done");
            if (done) task.remove("completedAt");
            else task.put("completedAt", WidgetProjection.nowIso());
            save(session, payload);
            return payload;
        }
        throw new RepositoryException("Task not found", false);
    }

    static JSONObject toggleHabit(WidgetSession.Session session, String habitId)
            throws RepositoryException, JSONException {
        if (!validId(habitId)) throw new RepositoryException("Invalid habit", false);
        JSONObject payload = load(session);
        JSONArray habits = payload.optJSONArray("habits");
        if (habits == null) throw new RepositoryException("Workspace is unavailable", false);
        String today = WidgetProjection.today();
        for (int index = 0; index < habits.length(); index++) {
            JSONObject habit = habits.optJSONObject(index);
            if (habit == null || !habitId.equals(habit.optString("id", ""))) continue;
            JSONArray completed = habit.optJSONArray("completed");
            if (completed == null) completed = new JSONArray();
            boolean found = false;
            JSONArray next = new JSONArray();
            for (int dateIndex = 0; dateIndex < completed.length(); dateIndex++) {
                String value = completed.optString(dateIndex, "");
                if (today.equals(value)) found = true;
                else next.put(value);
            }
            if (!found) next.put(today);
            habit.put("completed", next);
            save(session, payload);
            return payload;
        }
        throw new RepositoryException("Habit not found", false);
    }

    private static JSONObject load(WidgetSession.Session session)
            throws RepositoryException, JSONException {
        // ownerId is a validated UUID supplied by the authenticated bridge.
        String query =
                "select=user_id,payload,updated_at&user_id=eq."
                        + session.ownerId
                        + "&limit=1";
        String body = request(session, "GET", "/rest/v1/trackly_workspaces?" + query, null);
        JSONArray rows;
        try {
            rows = new JSONArray(body);
        } catch (JSONException exception) {
            throw new RepositoryException("Workspace response was invalid", false);
        }
        if (rows.length() != 1) throw new RepositoryException("Workspace not found", false);
        JSONObject row = rows.optJSONObject(0);
        if (row == null || !session.ownerId.equalsIgnoreCase(row.optString("user_id", ""))) {
            throw new RepositoryException("Workspace owner did not match", true);
        }
        Object value = row.opt("payload");
        JSONObject payload = value instanceof JSONObject ? (JSONObject) value : null;
        if (payload == null && value instanceof String) {
            try {
                payload = new JSONObject((String) value);
            } catch (JSONException ignored) {
                payload = null;
            }
        }
        if (payload == null) throw new RepositoryException("Workspace payload was invalid", false);
        return payload;
    }

    private static void save(WidgetSession.Session session, JSONObject payload)
            throws RepositoryException, JSONException {
        if (!WidgetSession.isCurrent(session)) {
            throw new RepositoryException("Session changed", true);
        }
        JSONObject row = new JSONObject();
        String updatedAt = WidgetProjection.nowIso();
        // Match CloudSync's last-write-wins metadata so its hydration guard
        // accepts this native change instead of restoring an older device copy.
        payload.put("clientUpdatedAt", updatedAt);
        row.put("user_id", session.ownerId);
        row.put("payload", payload);
        row.put("updated_at", updatedAt);
        request(
                session,
                "POST",
                "/rest/v1/trackly_workspaces?on_conflict=user_id",
                row.toString());
    }

    private static String request(
            WidgetSession.Session session, String method, String path, String body)
            throws RepositoryException {
        HttpURLConnection connection = null;
        try {
            String base = session.supabaseUrl.endsWith("/")
                    ? session.supabaseUrl.substring(0, session.supabaseUrl.length() - 1)
                    : session.supabaseUrl;
            connection = (HttpURLConnection) new URL(base + path).openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("apikey", session.anonKey);
            connection.setRequestProperty("Authorization", "Bearer " + session.accessToken);
            connection.setRequestProperty("Cache-Control", "no-store");
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("Prefer", "return=minimal");
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(bytes.length);
                OutputStream output = connection.getOutputStream();
                output.write(bytes);
                output.close();
            }
            int status = connection.getResponseCode();
            if (status == HttpURLConnection.HTTP_UNAUTHORIZED || status == HttpURLConnection.HTTP_FORBIDDEN) {
                throw new RepositoryException("Session expired", true);
            }
            if (status < 200 || status >= 300) {
                throw new RepositoryException("Workspace request failed", false);
            }
            if (body == null) return readLimited(connection.getInputStream());
            return "";
        } catch (RepositoryException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new RepositoryException("Workspace is offline or unavailable", false);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String readLimited(InputStream input) throws IOException, RepositoryException {
        if (input == null) return "[]";
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int total = 0;
        int count;
        while ((count = input.read(buffer)) != -1) {
            total += count;
            if (total > MAX_RESPONSE_BYTES) throw new RepositoryException("Response too large", false);
            output.write(buffer, 0, count);
        }
        input.close();
        return new String(output.toByteArray(), StandardCharsets.UTF_8);
    }

    private static boolean validId(String value) {
        return value != null && ID.matcher(value).matches()
                && !value.toLowerCase(Locale.US).contains("access_token")
                && !value.toLowerCase(Locale.US).contains("refresh_token")
                && !value.toLowerCase(Locale.US).contains("secret")
                && !value.toLowerCase(Locale.US).contains("password");
    }
}
