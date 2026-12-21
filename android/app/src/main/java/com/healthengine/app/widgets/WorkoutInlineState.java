package com.healthengine.app.widgets;

import android.content.Context;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Состояние встроенного редактора подхода виджета «Проведение».
 *
 * Редактор живёт прямо в виджете (строка ListView + fill-in действия), поэтому
 * черновик хранится per-widget в {@link WidgetStore}. Значения по умолчанию
 * берутся из цели следующего подхода; RIR не подставляется как измеренный,
 * пока пользователь не выбрал его сам (как в нативном редакторе подхода).
 * Вес в черновике всегда канонические кг, показ/шаг — в единицах профиля.
 */
public final class WorkoutInlineState {

    static final String OP_WEIGHT_MINUS = "weight_minus";
    static final String OP_WEIGHT_PLUS = "weight_plus";
    static final String OP_REPS_MINUS = "reps_minus";
    static final String OP_REPS_PLUS = "reps_plus";
    static final String OP_RIR_NEXT = "rir_next";
    static final String OP_RESET = "reset";
    static final String OP_SAVE = "save";

    static final int SAVE_OK = 0;
    static final int SAVE_EMPTY = 1;
    static final int SAVE_WEIGHT_REQUIRED = 2;
    static final int SAVE_REPS_REQUIRED = 3;
    static final int SAVE_QUEUE_FULL = 4;
    /** Кнопка нажата на устаревшем рендере (двойной тап/смена цели) — не пишем. */
    static final int SAVE_STALE = 5;

    private WorkoutInlineState() {}

    static final class Draft {
        String exerciseName = "";
        int exerciseIndex = -1;
        double weightKg;
        int reps;
        /** Введённый RIR; null — не выбирали (в очередь уйдёт rirMissing=true). */
        Integer rir;
        boolean rirTouched;
        int setNumber;
        int setTotal;
        int done;
        int planned;
        boolean bodyweight;
        String setType = "";
        String side = "";
        String baseKey = "";
        double targetWeight;
        int targetReps;
        Integer targetRir;
        boolean valid;
    }

    static final class SaveResult {
        int code = SAVE_EMPTY;
        String exerciseName = "";
        double weightKg;
        int reps;
        boolean bodyweight;
        boolean imperial;
    }

    /** Выбрать упражнение для встроенного редактора (тап по «✎» в строке списка). */
    static boolean selectExercise(Context ctx, int widgetId, String name) {
        if (ctx == null || widgetId < 0) return false;
        String clean = WorkoutSnapshot.clip(name, 60);
        if (clean.isEmpty()) return false;
        WidgetStore.setWorkoutSelectedExercise(ctx, widgetId, clean);
        WidgetStore.clearWorkoutDraft(ctx, widgetId);
        return true;
    }

    /** Эффективный черновик: сохранённый (если та же цель) или значения из цели. */
    static Draft resolve(Context ctx, JSONObject snapshot, int widgetId) {
        Draft out = new Draft();
        if (ctx == null || snapshot == null) return out;
        JSONArray list = snapshot.optJSONArray("exercises");
        if (list == null || list.length() == 0) return out;

        int idx = -1;
        JSONObject ex = null;
        String selected = WidgetStore.getWorkoutSelectedExercise(ctx, widgetId);
        if (!selected.isEmpty()) {
            idx = indexOf(list, selected);
            if (idx >= 0) ex = list.optJSONObject(idx);
        }
        if (ex == null) {
            WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(snapshot);
            if (cur.exerciseIndex >= 0 && cur.exerciseIndex < list.length()) {
                JSONObject cand = list.optJSONObject(cur.exerciseIndex);
                if (cand != null && !cur.exerciseName.isEmpty()
                        && cur.exerciseName.equals(cand.optString("name", ""))) {
                    idx = cur.exerciseIndex;
                    ex = cand;
                }
            }
            if (ex == null && !cur.exerciseName.isEmpty()) {
                int byName = indexOf(list, cur.exerciseName);
                if (byName >= 0) {
                    idx = byName;
                    ex = list.optJSONObject(byName);
                }
            }
        }
        if (ex == null) {
            WorkoutSnapshot.Target next = WorkoutSnapshot.nextTarget(snapshot);
            if (next != null && !next.exerciseName.isEmpty()) {
                int byName = indexOf(list, next.exerciseName);
                if (byName >= 0) {
                    idx = byName;
                    ex = list.optJSONObject(byName);
                }
            }
        }
        if (ex == null) {
            for (int i = 0; i < list.length(); i++) {
                JSONObject cand = list.optJSONObject(i);
                if (cand != null && cand.optBoolean("isNext", false)) {
                    idx = i;
                    ex = cand;
                    break;
                }
            }
        }
        if (ex == null) {
            idx = 0;
            ex = list.optJSONObject(0);
        }
        if (ex == null) return out;

        String name = WorkoutSnapshot.clip(ex.optString("name", ""), 60);
        if (name.isEmpty()) return out;
        out.exerciseName = name;
        out.exerciseIndex = idx;
        out.done = Math.max(0, ex.optInt("done", 0));
        out.planned = Math.max(0, ex.optInt("planned", 0));
        out.bodyweight = ex.optBoolean("bodyweight", false)
                || WorkoutSnapshot.bodyweightFor(snapshot, idx, name);

        WorkoutSnapshot.Target target = WorkoutSnapshot.exerciseTarget(snapshot, ex, idx);
        if (target != null) {
            out.bodyweight = out.bodyweight || target.bodyweight;
            out.targetWeight = WorkoutSnapshot.clampDouble(target.weight, 0, 500);
            out.targetReps = WorkoutSnapshot.clamp(target.reps, 0, 100);
            out.targetRir = target.rir;
            out.setNumber = target.setNumber > 0 ? target.setNumber : out.done + 1;
            out.setTotal = target.setTotal > 0 ? target.setTotal : out.planned;
            out.setType = WorkoutSnapshot.clip(target.setType, 16);
            out.side = WorkoutSnapshot.clip(target.side, 2);
            out.weightKg = out.targetWeight;
            out.reps = out.targetReps;
        } else {
            out.targetWeight = WorkoutSnapshot.clampDouble(ex.optDouble("weight", 0), 0, 500);
            out.targetReps = WorkoutSnapshot.clamp(ex.optInt("reps", 0), 0, 100);
            out.targetRir = WorkoutSnapshot.rirOf(ex, "rir");
            out.setNumber = out.done + 1;
            out.setTotal = out.planned;
            out.setType = WorkoutSnapshot.clip(ex.optString("setType", ""), 16);
            out.side = WorkoutSnapshot.clip(ex.optString("side", ""), 2);
            out.weightKg = out.targetWeight;
            out.reps = out.targetReps;
        }
        if (out.weightKg <= 0 && out.bodyweight) out.weightKg = 0;
        out.baseKey = buildBaseKey(snapshot, out);

        JSONObject saved = WidgetStore.getWorkoutDraft(ctx, widgetId);
        boolean useSaved = saved != null
                && name.equals(saved.optString("exerciseName", ""))
                && out.baseKey.equals(saved.optString("baseKey", ""));
        if (useSaved) {
            double w = saved.optDouble("weightKg", out.weightKg);
            if (!Double.isNaN(w) && !Double.isInfinite(w)) {
                out.weightKg = round2(WorkoutSnapshot.clampDouble(w, 0, 500));
            }
            out.reps = WorkoutSnapshot.clamp(saved.optInt("reps", out.reps), 0, 100);
            out.rirTouched = saved.optBoolean("rirTouched", false);
            if (out.rirTouched && saved.has("rir") && !saved.isNull("rir")) {
                int r = saved.optInt("rir", -1);
                if (r >= 0 && r <= 10) {
                    out.rir = r;
                } else {
                    out.rirTouched = false;
                    out.rir = null;
                }
            } else {
                out.rirTouched = false;
                out.rir = null;
            }
        } else {
            out.rirTouched = false;
            out.rir = null;
        }
        out.valid = true;
        return out;
    }

    /** Применить шаг редактора (−/+ вес/повторы, RIR, сброс) и сохранить черновик. */
    static boolean applyOp(Context ctx, JSONObject snapshot, int widgetId, String op) {
        return applyOp(ctx, snapshot, widgetId, op, null);
    }

    /**
     * То же с токеном рендера: fill-in intent несёт baseKey черновика, поэтому
     * запоздалый тап со старой строки после сохранения/смены цели — no-op.
     */
    static boolean applyOp(
            Context ctx, JSONObject snapshot, int widgetId, String op, String expectedBaseKey) {
        if (ctx == null || op == null) return false;
        Draft d = resolve(ctx, snapshot, widgetId);
        if (!d.valid) return false;
        if (expectedBaseKey != null && !expectedBaseKey.isEmpty() && !expectedBaseKey.equals(d.baseKey)) {
            return false;
        }
        if (OP_RESET.equals(op)) {
            WidgetStore.clearWorkoutDraft(ctx, widgetId);
            return true;
        }
        if (OP_WEIGHT_MINUS.equals(op) || OP_WEIGHT_PLUS.equals(op)) {
            double step = weightStepKg(snapshot, d);
            double next = OP_WEIGHT_PLUS.equals(op) ? d.weightKg + step : d.weightKg - step;
            d.weightKg = round2(WorkoutSnapshot.clampDouble(next, 0, 500));
        } else if (OP_REPS_MINUS.equals(op) || OP_REPS_PLUS.equals(op)) {
            int next = OP_REPS_PLUS.equals(op) ? d.reps + 1 : d.reps - 1;
            d.reps = WorkoutSnapshot.clamp(next, 0, 100);
        } else if (OP_RIR_NEXT.equals(op)) {
            if (!d.rirTouched || d.rir == null) {
                // Явный выбор пользователя: первый шаг — 0 («до отказа»), не подстановка.
                d.rir = 0;
                d.rirTouched = true;
            } else if (d.rir >= 10) {
                d.rir = null;
                d.rirTouched = false;
            } else {
                d.rir = d.rir + 1;
                d.rirTouched = true;
            }
        } else {
            return false;
        }
        persistDraft(ctx, widgetId, d);
        return true;
    }

    /** Записать подход из черновика в workout_queue; при ошибке — код для Toast. */
    static SaveResult saveSet(Context ctx, JSONObject snapshot, int widgetId) {
        return saveSet(ctx, snapshot, widgetId, null);
    }

    /**
     * Запись с токеном рендера (baseKey). Двойной тап по «✓ Записать» или тап
     * по старой строке после смены цели не должен записать второй/чужой подход.
     */
    static SaveResult saveSet(
            Context ctx, JSONObject snapshot, int widgetId, String expectedBaseKey) {
        SaveResult res = new SaveResult();
        if (ctx == null) return res;
        Draft d = resolve(ctx, snapshot, widgetId);
        res.exerciseName = d.exerciseName;
        res.weightKg = d.weightKg;
        res.reps = d.reps;
        res.bodyweight = d.bodyweight;
        res.imperial = WorkoutSnapshot.isImperial(snapshot);
        if (!d.valid) {
            res.code = SAVE_EMPTY;
            return res;
        }
        if (expectedBaseKey != null && !expectedBaseKey.isEmpty() && !expectedBaseKey.equals(d.baseKey)) {
            res.code = SAVE_STALE;
            return res;
        }
        if (!Double.isFinite(d.weightKg) || d.weightKg < 0 || d.weightKg > 500
                || (d.weightKg <= 0 && !d.bodyweight)) {
            res.code = SAVE_WEIGHT_REQUIRED;
            return res;
        }
        if (d.reps <= 0 || d.reps > 100) {
            res.code = SAVE_REPS_REQUIRED;
            return res;
        }
        Integer rir = d.rirTouched ? d.rir : null;
        boolean rirMissing = !d.rirTouched || rir == null;
        double weight = round2(Math.max(0, d.weightKg));
        boolean ok = WorkoutActions.enqueueSetAdd(
                ctx,
                d.exerciseName,
                weight,
                d.reps,
                rir,
                rirMissing,
                d.setNumber,
                d.bodyweight,
                d.setType,
                d.side);
        if (!ok) {
            res.code = SAVE_QUEUE_FULL;
            return res;
        }
        res.weightKg = weight;
        WidgetStore.clearWorkoutDraft(ctx, widgetId);
        // Закрыли последний плановый подход выбранного упражнения — возвращаем
        // выбор к текущему упражнению следующего подхода (следующий синк/цель).
        if (d.planned > 0 && d.done < d.planned && d.done + 1 >= d.planned) {
            WidgetStore.clearWorkoutSelectedExercise(ctx, widgetId);
        }
        res.code = SAVE_OK;
        return res;
    }

    static String targetLine(Context ctx, JSONObject snapshot, Draft d) {
        if (ctx == null || d == null || !d.valid) return "";
        if (d.targetReps > 0 && (d.targetWeight > 0 || d.bodyweight)) {
            String text = WorkoutSnapshot.formatSetFor(snapshot, d.targetWeight, d.targetReps, d.bodyweight);
            if (d.targetRir != null) text = text + " @ RIR " + d.targetRir;
            return ctx.getString(R.string.widget_workout_ed_target, text);
        }
        return ctx.getString(R.string.widget_workout_ed_target_none);
    }

    private static void persistDraft(Context ctx, int widgetId, Draft d) {
        try {
            JSONObject out = new JSONObject();
            out.put("exerciseName", d.exerciseName);
            out.put("baseKey", d.baseKey);
            out.put("weightKg", round2(d.weightKg));
            out.put("reps", d.reps);
            out.put("rirTouched", d.rirTouched);
            if (d.rirTouched && d.rir != null) out.put("rir", d.rir);
            else out.put("rir", JSONObject.NULL);
            out.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putWorkoutDraft(ctx, widgetId, out);
        } catch (Exception ignored) {}
    }

    private static double weightStepKg(JSONObject snapshot, Draft d) {
        double step = 2.5;
        WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(snapshot);
        if (cur != null && d.exerciseName.equals(cur.exerciseName)) {
            double top = snapshot.optDouble("weightStep", 0);
            if (top > 0 && top <= 50) step = top;
        }
        if (WorkoutSnapshot.isImperial(snapshot)) {
            // Шаг в lb — «плиты» по 5 lb, а не 5.5 lb из пересчёта 2.5 кг.
            double rawLb = WorkoutSnapshot.kgToLb(step);
            double lb = Math.max(5, Math.round(rawLb / 5.0) * 5.0);
            step = WorkoutSnapshot.lbToKg(lb);
        }
        return step;
    }

    private static String buildBaseKey(JSONObject snapshot, Draft d) {
        int day = WorkoutSnapshot.clamp(snapshot.optInt("dayIndex", 0), 0, 9999);
        return d.exerciseName + "|" + day + "|" + d.done + "|" + d.planned + "|" + d.setNumber
                + "|" + round2(d.targetWeight) + "|" + d.targetReps
                + "|" + (d.targetRir == null ? "-" : d.targetRir)
                + "|" + d.setType + "|" + d.side + "|" + (d.bodyweight ? "1" : "0");
    }

    private static int indexOf(JSONArray list, String name) {
        if (list == null || name == null || name.isEmpty()) return -1;
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o != null && name.equals(o.optString("name", ""))) return i;
        }
        return -1;
    }

    private static double round2(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) return 0;
        return Math.round(value * 100.0) / 100.0;
    }
}
