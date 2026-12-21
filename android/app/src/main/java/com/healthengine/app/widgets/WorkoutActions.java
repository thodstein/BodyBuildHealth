package com.healthengine.app.widgets;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import com.healthengine.app.MainActivity;
import com.healthengine.app.WorkoutTileService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;

/**
 * Нативные действия тренировки: постановка элементов в `workout_queue`
 * (тот же ACK-протокол, что у старта/финиша/подхода) и оптимистичная правка
 * `workout_json`, чтобы виджет/уведомление/плитка отвечали сразу, до синка JS.
 *
 * Ошибка записи в очередь (переполнение/commit) — не успех: оптимистичная
 * правка не применяется, вызывающий показывает ошибку.
 */
public final class WorkoutActions {

    private WorkoutActions() {}

    static final String TYPE_SET_ADD = "set_add";
    static final String TYPE_SET_UNDO = "set_undo";
    static final String TYPE_REST_ADD = "rest_add";
    static final String TYPE_REST_SKIP = "rest_skip";
    static final String TYPE_WORKOUT_START = "workout_start";
    static final String TYPE_WORKOUT_PAUSE = "workout_pause";

    /** Перерисовать всё, что читает workout_json: виджеты, тренировку, уведомление, плитку, шорткаты. */
    public static void refreshAll(Context ctx) {
        try {
            WorkoutWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            WorkoutLiveNotification.update(ctx);
        } catch (Exception ignored) {}
        try {
            WorkoutTileService.requestUpdate(ctx);
        } catch (Exception ignored) {}
        try {
            WorkoutShortcuts.update(ctx);
        } catch (Exception ignored) {}
    }

    public static boolean startWorkout(Context ctx) {
        try {
            JSONObject item = new JSONObject();
            item.put("type", TYPE_WORKOUT_START);
            item.put("ts", System.currentTimeMillis());
            if (WidgetStore.enqueueWorkout(ctx, item) < 0) return false;
            WorkoutWidgetProvider.optimisticStart(ctx);
            refreshAll(ctx);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static boolean enqueuePause(Context ctx, boolean paused) {
        try {
            JSONObject item = new JSONObject();
            item.put("type", TYPE_WORKOUT_PAUSE);
            item.put("paused", paused);
            item.put("ts", System.currentTimeMillis());
            if (WidgetStore.enqueueWorkout(ctx, item) < 0) return false;
            JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
            d.put("paused", paused);
            WidgetStore.putJson(ctx, WidgetStore.KEY_WORKOUT, d);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * ±15 с отдыха: в очередь `rest_add`, оптимистично двигаем endAtMs/totalSec
     * (для паузы — remainingSec/pausedSec). Отдых, истёкший к моменту тапа,
     * не воскрешаем; -15 до нуля закрывает отдых.
     */
    static boolean enqueueRestAdd(Context ctx, int deltaSec) {
        if (deltaSec == 0) return false;
        int delta = WorkoutSnapshot.clamp(deltaSec, -120, 120);
        if (delta == 0) return false;
        try {
            JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
            WorkoutSnapshot.RestInfo restInfo = WorkoutSnapshot.rest(d);
            // Секундомер не двигают на ±15: не воскрешаем/не портим его rest_add'ом.
            if (restInfo.countUp) return false;
            long now = System.currentTimeMillis();
            if (!restInfo.isActive(now)) return false;
            JSONObject item = new JSONObject();
            item.put("type", TYPE_REST_ADD);
            item.put("deltaSec", delta);
            item.put("ts", now);
            if (WidgetStore.enqueueWorkout(ctx, item) < 0) return false;

            JSONObject rest = d.optJSONObject("rest");
            if (rest == null) rest = new JSONObject();
            boolean running = rest.optBoolean("running", false);
            int total = Math.max(1, rest.optInt("totalSec", restInfo.totalSec));
            total = WorkoutSnapshot.clamp(total + delta, 1, 86400);
            rest.put("totalSec", total);
            if (running) {
                long endAt = rest.optLong("endAtMs", 0L);
                if (endAt <= 0) endAt = now + Math.max(0, restInfo.remainingSec(now)) * 1000L;
                endAt += delta * 1000L;
                if (endAt <= now) {
                    rest.put("active", false);
                    rest.put("running", false);
                    rest.put("remainingSec", 0);
                    rest.put("pausedSec", 0);
                    rest.put("endAtMs", now);
                } else {
                    rest.put("endAtMs", endAt);
                    rest.put("remainingSec",
                            WorkoutSnapshot.clamp((int) Math.ceil((endAt - now) / 1000.0), 0, 86400));
                }
            } else {
                int rem = rest.has("remainingSec")
                        ? rest.optInt("remainingSec", 0)
                        : rest.optInt("pausedSec", 0);
                if (rem <= 0) rem = restInfo.remainingSec(now) > 0 ? restInfo.remainingSec(now) : total;
                rem = WorkoutSnapshot.clamp(rem + delta, 0, 86400);
                rest.put("remainingSec", rem);
                rest.put("pausedSec", rem);
                if (rem <= 0) {
                    rest.put("active", false);
                    rest.put("running", false);
                    rest.put("endAtMs", 0L);
                }
            }
            d.put("rest", rest);
            WidgetStore.putJson(ctx, WidgetStore.KEY_WORKOUT, d);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static boolean enqueueRestSkip(Context ctx) {
        try {
            JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
            JSONObject rest = d.optJSONObject("rest");
            if (rest == null || !rest.optBoolean("active", false)) return false;
            JSONObject item = new JSONObject();
            item.put("type", TYPE_REST_SKIP);
            item.put("ts", System.currentTimeMillis());
            if (WidgetStore.enqueueWorkout(ctx, item) < 0) return false;
            rest.put("active", false);
            rest.put("running", false);
            rest.put("remainingSec", 0);
            rest.put("pausedSec", 0);
            d.put("rest", rest);
            WidgetStore.putJson(ctx, WidgetStore.KEY_WORKOUT, d);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Подход из виджета/уведомления/QuickSet: очередь + оптимистичный снапшот.
     *
     * `rirMissing=true` — RIR не вводили (one-tap «✓» пишет план, а не измерение):
     * в очередь уходит заполнитель rir=0 + флаг, иначе цель плана RIR 2
     * превращалась бы в «измеренный» RIR 2. Встроенный редактор виджета при
     * явном выборе RIR передаёт rirMissing=false и значение 0…10.
     */
    static boolean enqueueSetAdd(
            Context ctx,
            String exerciseName,
            double weight,
            int reps,
            Integer rir,
            boolean rirMissing,
            int setNumber,
            boolean bodyweight,
            String setType,
            String side) {
        try {
            String name = WorkoutSnapshot.clip(exerciseName, 60);
            if (name.isEmpty()) return false;
            if (!Double.isFinite(weight) || weight < 0 || weight > 500) return false;
            if (reps <= 0 || reps > 100) return false;
            if (weight <= 0 && !bodyweight) return false;
            Integer cleanRir = (rir != null && rir >= 0 && rir <= 10) ? rir : null;
            boolean missing = rirMissing || cleanRir == null;
            String cleanType = validSetType(setType);
            String cleanSide = validSide(side);

            long now = System.currentTimeMillis();
            String queueId = UUID.randomUUID().toString();
            JSONObject item = new JSONObject();
            item.put("type", TYPE_SET_ADD);
            item.put("id", queueId);
            item.put("exerciseName", name);
            item.put("weight", weight);
            item.put("reps", reps);
            if (missing) {
                item.put("rir", 0);
                item.put("rirMissing", true);
            } else {
                item.put("rir", cleanRir);
                item.put("rirMissing", false);
            }
            // RPE не вводили: 0-заполнитель (не 10!). JS выведет RPE = 10 − RIR
            // только для явно введённого RIR (rirMissing=false).
            item.put("rpe", 0);
            if (setNumber > 0) item.put("setNumber", Math.min(999, setNumber));
            if (!cleanType.isEmpty()) item.put("setType", cleanType);
            if (!cleanSide.isEmpty()) item.put("side", cleanSide);
            if (bodyweight) item.put("bodyweight", true);
            item.put("ts", now);

            if (WidgetStore.enqueueWorkout(ctx, item) < 0) return false;

            JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
            applyOptimisticSet(ctx, d, name, weight, reps, missing ? null : cleanRir,
                    queueId, setNumber, bodyweight, now);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void applyOptimisticSet(
            Context ctx,
            JSONObject d,
            String exerciseName,
            double weight,
            int reps,
            Integer rir,
            String queueId,
            int setNumber,
            boolean bodyweight,
            long now) throws Exception {
        boolean wasLive = d.optBoolean("live", false);
        JSONArray list = d.optJSONArray("exercises");
        if (list != null) {
            for (int i = 0; i < list.length(); i++) {
                JSONObject ex = list.optJSONObject(i);
                if (ex == null) continue;
                if (!exerciseName.equals(ex.optString("name", ""))) continue;
                ex.put("done", Math.max(0, ex.optInt("done", 0)) + 1);
                ex.put("weight", Math.max(0, weight));
                ex.put("reps", Math.max(0, reps));
                if (rir != null) ex.put("rir", rir);
                else ex.put("rir", JSONObject.NULL);
                if (bodyweight) ex.put("bodyweight", true);
                JSONObject exLast = new JSONObject();
                exLast.put("weight", Math.max(0, weight));
                exLast.put("reps", Math.max(0, reps));
                exLast.put("rir", rir == null ? JSONObject.NULL : rir);
                ex.put("lastSet", exLast);
                // Следующая цель этого упражнения нативно неизвестна — не показываем
                // устаревший nextSet как «следующий»; JS пришлёт авторитетный снапшот.
                ex.remove("nextSet");
                list.put(i, ex);
                break;
            }
            d.put("exercises", list);
        }

        int done = Math.max(0, d.optInt("setsDone", 0)) + 1;
        int planned = Math.max(0, d.optInt("setsPlanned", 0));
        d.put("setsDone", done);
        d.put("volumeKg",
                Math.max(0, d.optInt("volumeKg", 0))
                        + (int) Math.round(Math.max(0, weight) * Math.max(0, reps)));
        d.put("progress", planned > 0 ? Math.min(100, Math.round(done * 100f / planned)) : 100);

        if (!wasLive) {
            d.put("live", true);
            d.put("paused", false);
            if (d.optString("startedAt", "").isEmpty()) {
                d.put("startedAt", new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(now)));
            }
            String base = WorkoutSnapshot.stripMarkers(d.optString("title", ""));
            d.put("title", "● " + (base.isEmpty() ? "Тренировка" : base));
        }

        JSONObject lastTop = new JSONObject();
        lastTop.put("queueId", queueId == null ? "" : queueId);
        lastTop.put("exerciseName", exerciseName);
        lastTop.put("setNumber", setNumber > 0 ? setNumber : done);
        lastTop.put("weight", Math.max(0, weight));
        lastTop.put("reps", Math.max(0, reps));
        if (rir != null) lastTop.put("rir", rir);
        lastTop.put("at", now);
        d.put("lastSet", lastTop);
        d.put("canUndo", true);

        try {
            JSONObject cur = d.optJSONObject("current");
            if (cur != null && exerciseName.equals(cur.optString("exerciseName", ""))) {
                int sn = cur.optInt("setNumber", 0);
                int tot = cur.optInt("setTotal", 0);
                int nextSn = sn > 0 ? sn + 1 : (setNumber > 0 ? setNumber + 1 : 0);
                if (tot > 0) nextSn = Math.min(tot, nextSn);
                if (nextSn > 0) cur.put("setNumber", nextSn);
                cur.put("prevWeight", Math.max(0, weight));
                cur.put("prevReps", Math.max(0, reps));
                cur.put("prevRir", rir == null ? JSONObject.NULL : rir);
                if (bodyweight) cur.put("bodyweight", true);
                d.put("current", cur);
            }
        } catch (Exception ignored) {}

        WidgetStore.putJson(ctx, WidgetStore.KEY_WORKOUT, d);
        WorkoutWidgetProvider.syncTrainingFromWorkout(ctx, false);
    }

    /** Отмена последнего подхода, записанного с виджета/уведомления. */
    static boolean enqueueSetUndo(Context ctx) {
        try {
            JSONObject d = WidgetStore.getJson(ctx, WidgetStore.KEY_WORKOUT);
            if (!d.optBoolean("live", false)) return false;
            JSONObject last = d.optJSONObject("lastSet");
            WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(d);
            WorkoutSnapshot.LastSetInfo lastInfo = WorkoutSnapshot.lastSet(d);
            if (last == null && lastInfo == null && !d.optBoolean("canUndo", false)) return false;

            JSONObject item = new JSONObject();
            item.put("type", TYPE_SET_UNDO);
            String exName = "";
            int setNumber = 0;
            String queueId = "";
            if (last != null) {
                exName = WorkoutSnapshot.clip(last.optString("exerciseName", ""), 60);
                setNumber = Math.max(0, last.optInt("setNumber", 0));
                queueId = WorkoutSnapshot.clip(last.optString("queueId", ""), 64);
            } else if (lastInfo != null) {
                exName = lastInfo.exerciseName;
                setNumber = lastInfo.setNumber;
                queueId = lastInfo.queueId;
            } else if (!cur.exerciseName.isEmpty()) {
                exName = cur.exerciseName;
                setNumber = cur.setNumber;
            }
            if (!exName.isEmpty()) item.put("exerciseName", exName);
            if (setNumber > 0) item.put("setNumber", setNumber);
            if (!queueId.isEmpty()) item.put("queueId", queueId);
            item.put("ts", System.currentTimeMillis());
            if (WidgetStore.enqueueWorkout(ctx, item) < 0) return false;

            if (last != null || lastInfo != null) {
                String name = last != null ? exName : lastInfo.exerciseName;
                double weight = last != null
                        ? Math.max(0, last.optDouble("weight", 0))
                        : Math.max(0, lastInfo.weight);
                int reps = last != null ? Math.max(0, last.optInt("reps", 0)) : Math.max(0, lastInfo.reps);
                int done = Math.max(0, d.optInt("setsDone", 0) - 1);
                int planned = Math.max(0, d.optInt("setsPlanned", 0));
                d.put("setsDone", done);
                d.put("volumeKg",
                        Math.max(0, d.optInt("volumeKg", 0)
                                - (int) Math.round(weight * reps)));
                d.put("progress", planned > 0
                        ? Math.min(100, Math.round(done * 100f / planned))
                        : (done > 0 ? 100 : 0));
                JSONArray list = d.optJSONArray("exercises");
                if (list != null && !name.isEmpty()) {
                    for (int i = 0; i < list.length(); i++) {
                        JSONObject ex = list.optJSONObject(i);
                        if (ex == null) continue;
                        if (!name.equals(ex.optString("name", ""))) continue;
                        ex.put("done", Math.max(0, ex.optInt("done", 0) - 1));
                        ex.remove("lastSet");
                        list.put(i, ex);
                        break;
                    }
                    d.put("exercises", list);
                }
            }
            d.remove("lastSet");
            d.put("canUndo", false);
            WidgetStore.putJson(ctx, WidgetStore.KEY_WORKOUT, d);
            WorkoutWidgetProvider.syncTrainingFromWorkout(ctx, false);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Intent открытия проведения тренировки (с фокусом на текущем упражнении). */
    public static Intent openRunIntent(Context ctx, JSONObject d, String dataUri) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setAction(WidgetStore.ACTION_OPEN);
        i.putExtra(WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_TRAINING_RUN);
        JSONObject snap = d == null ? new JSONObject() : d;
        int planDays = Math.max(0, snap.optInt("planDays", 0));
        if (planDays > 0) {
            int dayIndex = Math.max(0, Math.min(planDays - 1, snap.optInt("dayIndex", 0)));
            i.putExtra(WidgetStore.EXTRA_DAY_INDEX, dayIndex);
        }
        String ex = WorkoutSnapshot.current(snap).exerciseName;
        if (ex.isEmpty()) {
            JSONArray list = snap.optJSONArray("exercises");
            if (list != null) {
                for (int k = 0; k < list.length(); k++) {
                    JSONObject row = list.optJSONObject(k);
                    if (row != null && row.optBoolean("isNext", false)) {
                        ex = WorkoutSnapshot.clip(row.optString("name", ""), 60);
                        break;
                    }
                }
            }
        }
        if (!ex.isEmpty()) i.putExtra(WidgetStore.EXTRA_EXERCISE, ex);
        i.setData(Uri.parse(dataUri == null || dataUri.isEmpty() ? "he://wo-open" : dataUri));
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return i;
    }

    static PendingIntent openRunPI(Context ctx, JSONObject d, int requestCode, String dataUri) {
        return PendingIntent.getActivity(ctx, requestCode, openRunIntent(ctx, d, dataUri),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent broadcastPI(Context ctx, Intent intent, int requestCode) {
        return PendingIntent.getBroadcast(ctx, requestCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String validSetType(String value) {
        if (value == null) return "";
        String v = value.trim();
        if ("workarm".equals(v) || "work".equals(v) || "drop".equals(v) || "failure".equals(v)) return v;
        return "";
    }

    private static String validSide(String value) {
        if (value == null) return "";
        String v = value.trim();
        if ("L".equals(v) || "R".equals(v)) return v;
        return "";
    }
}
