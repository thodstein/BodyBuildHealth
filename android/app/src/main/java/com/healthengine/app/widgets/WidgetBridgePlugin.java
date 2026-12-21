package com.healthengine.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.healthengine.app.MainActivity;
import com.healthengine.app.WorkoutTileService;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.regex.Pattern;

/**
 * WidgetBridgePlugin — Capacitor-мост «WebView <-> homescreen-виджеты».
 *
 * JS пишет снапшоты (тренировка/комплаенс/питание) и команды таймера,
 * забирает очередь быстрого добавления и one-shot launch target.
 * Вне native (web/Telegram) плагин недоступен — JS-сторона молча
 * деградирует к localStorage-фолбэку, виджетов там нет.
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    private void updateAll(Context ctx) {
        try {
            TrainingWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            WorkoutWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            ComplianceWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            NutritionWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            TimerWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            CalendarWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            NotesWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            WaterQuickWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        // «Быстрый сет» тоже подхватывает настройку прозрачности.
        try {
            QuickSetWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            SummaryWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            StreakWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
        try {
            RecordWidgetProvider.updateAll(ctx);
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void syncTraining(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject obj = new JSONObject();
            obj.put("title", call.getString("title", ""));
            obj.put("subtitle", call.getString("subtitle", ""));
            obj.put("meta", call.getString("meta", ""));
            obj.put("progress", Math.max(0, Math.min(100, call.getInt("progress", 0))));
            obj.put("live", call.getBoolean("live", false));
            obj.put("actionLabel", call.getString("actionLabel", ""));
            obj.put("actionTarget", call.getString("actionTarget", ""));
            obj.put("nextExercise", call.getString("nextExercise", ""));
            obj.put("weekProgress", Math.max(0, Math.min(100, call.getInt("weekProgress", 0))));
            obj.put("lastSessionDate", call.getString("lastSessionDate", ""));
            obj.put("lastSessionVolume", Math.max(0, call.getInt("lastSessionVolume", 0)));
            obj.put("units", cleanUnits(call.getString("units", "")));
            obj.put("routineToday", clip(call.getString("routineToday", ""), 40));
            // День плана — общий с виджетом «Проведение»: подпись и «День N/M».
            int trPlanDays = Math.max(0, call.getInt("planDays", 0));
            int trDayIndex = Math.max(0, call.getInt("dayIndex", 0));
            if (trPlanDays > 0) trDayIndex = Math.min(trPlanDays - 1, trDayIndex);
            obj.put("dayLabel", clip(call.getString("dayLabel", ""), 60));
            obj.put("dayIndex", trDayIndex);
            obj.put("planDays", trPlanDays);
            obj.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putJson(ctx, WidgetStore.KEY_TRAINING, obj);
            TrainingWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncTraining failed");
        }
    }

    @PluginMethod
    public void syncCompliance(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject obj = new JSONObject();
            obj.put("pct", call.getInt("pct", 0));
            obj.put("label", call.getString("label", ""));
            obj.put("detail", call.getString("detail", ""));
            obj.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putJson(ctx, WidgetStore.KEY_COMPLIANCE, obj);
            ComplianceWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncCompliance failed");
        }
    }

    @PluginMethod
    public void syncNutrition(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject obj = new JSONObject();
            obj.put("kcal", call.getInt("kcal", 0));
            obj.put("targetKcal", call.getInt("targetKcal", 0));
            obj.put("protein", call.getInt("protein", 0));
            obj.put("fat", call.getInt("fat", 0));
            obj.put("carbs", call.getInt("carbs", 0));
            obj.put("targetProtein", call.getInt("targetProtein", 0));
            obj.put("targetFat", call.getInt("targetFat", 0));
            obj.put("targetCarbs", call.getInt("targetCarbs", 0));
            obj.put("waterMl", call.getInt("waterMl", 0));
            obj.put("waterTargetMl", call.getInt("waterTargetMl", 0));
            // Версия контракта и время сборки снапшота: JS шлёт v=2 и свой
            // updatedAt; старый мост без них получает разумные значения по умолчанию.
            int snapshotVersion = 1;
            Object versionRaw = call.getData() == null ? null : call.getData().opt("v");
            if (versionRaw instanceof Number) snapshotVersion = Math.max(1, ((Number) versionRaw).intValue());
            obj.put("v", snapshotVersion);
            // Агрегаты за день/неделю/месяц: считает JS (collectNutrition), виджет
            // только переключает период. Ключи жёстко нормализуем — RemoteViews
            // читает их напрямую, мусор из моста ему нельзя.
            JSObject periodsRaw = call.getObject("periods");
            if (periodsRaw != null) {
                JSONObject periods = new JSONObject(periodsRaw.toString());
                JSONObject clean = new JSONObject();
                for (String key : new String[]{"day", "week", "month"}) {
                    JSONObject p = periods.optJSONObject(key);
                    if (p == null) continue;
                    JSONObject stats = new JSONObject();
                    stats.put("kcal", clampInt(p.optInt("kcal", 0)));
                    stats.put("protein", clampInt(p.optInt("protein", 0)));
                    stats.put("fat", clampInt(p.optInt("fat", 0)));
                    stats.put("carbs", clampInt(p.optInt("carbs", 0)));
                    stats.put("waterMl", clampInt(p.optInt("waterMl", 0)));
                    stats.put("days", clampInt(p.optInt("days", 0)));
                    stats.put("waterDays", clampInt(p.optInt("waterDays", 0)));
                    clean.put(key, stats);
                }
                if (clean.length() > 0) obj.put("periods", clean);
            }
            obj.put("queue", WidgetStore.queueSize(ctx));
            // Последняя запись дня — кнопка «↩» на виджете.
            JSObject lastFoodRaw = call.getObject("lastFood");
            if (lastFoodRaw != null) {
                JSONObject last = new JSONObject(lastFoodRaw.toString());
                String lname = last.optString("name", "").trim();
                if (!lname.isEmpty()) {
                    JSONObject clean = new JSONObject();
                    clean.put("name", clip(lname, 40));
                    clean.put("meal", clip(last.optString("meal", ""), 32));
                    // Адрес записи: по нему «↩» снимает именно её.
                    String ldate = last.optString("date", "");
                    if (ISO_DATE.matcher(ldate).matches()) clean.put("date", ldate);
                    int lindex = last.optInt("index", -1);
                    if (lindex >= 0) clean.put("index", lindex);
                    clean.put("kcal", clampInt(last.optInt("kcal", 0)));
                    clean.put("protein", clampInt(last.optInt("protein", 0)));
                    clean.put("fat", clampInt(last.optInt("fat", 0)));
                    clean.put("carbs", clampInt(last.optInt("carbs", 0)));
                    int qty = clampInt(last.optInt("qty", 0));
                    if (qty > 0) clean.put("qty", qty);
                    obj.put("lastFood", clean);
                }
            }
            // Последние дни (итоги + позиции) — листание дат и список дня.
            JSObject daysRaw = call.getObject("days");
            if (daysRaw != null) obj.put("days", cleanDays(new JSONObject(daysRaw.toString())));
            // Чипы «недавние / избранное».
            JSArray quickRaw = call.getArray("quick");
            if (quickRaw != null) {
                JSONArray quick = new JSONArray(quickRaw.toString());
                JSONArray cleanQuick = new JSONArray();
                for (int i = 0; i < quick.length() && cleanQuick.length() < 6; i++) {
                    JSONObject f = quick.optJSONObject(i);
                    if (f == null) continue;
                    String name = f.optString("name", "").trim();
                    if (name.isEmpty()) continue;
                    JSONObject cf = new JSONObject();
                    cf.put("name", clip(name, 28));
                    cf.put("kcal", clampInt(f.optInt("kcal", 0)));
                    cf.put("p", clampInt(f.optInt("p", 0)));
                    cf.put("f", clampInt(f.optInt("f", 0)));
                    cf.put("c", clampInt(f.optInt("c", 0)));
                    int qty = clampInt(f.optInt("qty", 0));
                    cf.put("qty", qty > 0 ? qty : 100);
                    String meal = f.optString("meal", "");
                    if (!meal.isEmpty()) cf.put("meal", clip(meal, 32));
                    if (f.optBoolean("fav", false)) cf.put("fav", true);
                    // id продукта: тап по чипу добавит продукт, а не безымянное блюдо.
                    String foodId = clip(f.optString("foodId", ""), 64);
                    if (!foodId.isEmpty()) cf.put("foodId", foodId);
                    cleanQuick.put(cf);
                }
                if (cleanQuick.length() > 0) obj.put("quick", cleanQuick);
            }
            // Умные чипы v2: до 12, с группой/приёмом; мусор и пустые имена
            // отбрасываем — RemoteViews читает поля напрямую.
            JSArray quickGroupsRaw = call.getArray("quickGroups");
            if (quickGroupsRaw != null) {
                JSONArray quickGroups = new JSONArray(quickGroupsRaw.toString());
                JSONArray cleanGroups = new JSONArray();
                for (int i = 0; i < quickGroups.length() && cleanGroups.length() < 12; i++) {
                    JSONObject f = quickGroups.optJSONObject(i);
                    if (f == null) continue;
                    String name = f.optString("name", "").trim();
                    if (name.isEmpty()) continue;
                    JSONObject cg = new JSONObject();
                    cg.put("name", clip(name, 28));
                    cg.put("kcal", clampInt(f.optInt("kcal", 0)));
                    cg.put("p", clampInt(f.optInt("p", 0)));
                    cg.put("f", clampInt(f.optInt("f", 0)));
                    cg.put("c", clampInt(f.optInt("c", 0)));
                    int qty = clampInt(f.optInt("qty", 0));
                    cg.put("qty", qty > 0 ? qty : 100);
                    String meal = clip(f.optString("meal", ""), 32);
                    if (!meal.isEmpty()) cg.put("meal", meal);
                    if (f.optBoolean("fav", false)) cg.put("fav", true);
                    String foodId = clip(f.optString("foodId", ""), 64);
                    if (!foodId.isEmpty()) cg.put("foodId", foodId);
                    String group = clip(f.optString("group", ""), 16);
                    if ("usual".equals(group) || "repeat".equals(group) || "favorite".equals(group)
                            || "recent".equals(group) || "plan".equals(group)) {
                        cg.put("group", group);
                    }
                    cleanGroups.put(cg);
                }
                if (cleanGroups.length() > 0) obj.put("quickGroups", cleanGroups);
            }
            // Приёмы пищи дневника (пресеты + свои): по ним редактор еды строит
            // чипы. Без списка на виджете было только 4 приёма из 9.
            JSArray mealsRaw = call.getArray("meals");
            if (mealsRaw != null) {
                JSONArray meals = new JSONArray(mealsRaw.toString());
                JSONArray cleanMeals = new JSONArray();
                for (int i = 0; i < meals.length() && cleanMeals.length() < 20; i++) {
                    String m = meals.optString(i, "").trim();
                    if (m.isEmpty()) continue;
                    String cm = clip(m, 32);
                    boolean dup = false;
                    for (int j = 0; j < cleanMeals.length(); j++) {
                        if (cm.equalsIgnoreCase(cleanMeals.optString(j, ""))) {
                            dup = true;
                            break;
                        }
                    }
                    if (!dup) cleanMeals.put(cm);
                }
                if (cleanMeals.length() > 0) obj.put("meals", cleanMeals);
            }
            long updatedAt = System.currentTimeMillis();
            Object updatedRaw = call.getData() == null ? null : call.getData().opt("updatedAt");
            if (updatedRaw instanceof Number && ((Number) updatedRaw).longValue() > 0) {
                updatedAt = ((Number) updatedRaw).longValue();
            }
            obj.put("updatedAt", updatedAt);
            WidgetStore.putJson(ctx, WidgetStore.KEY_NUTRITION, obj);
            NutritionWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncNutrition failed");
        }
    }

    private static int clampInt(int value) {
        return Math.max(0, Math.min(10_000_000, value));
    }

    /**
     * Названия дней плана для нативного пикера: индекс массива = день плана,
     * поэтому пустые позиции сохраняем, а не выбрасываем. Максимум 200 подписей
     * по 40 символов — как `syncWorkoutWidget` в widget-bridge.ts. Битый вход
     * даёт пустой массив, а не отказ всего syncWorkout.
     */
    private static JSONArray cleanDayLabels(JSArray raw) {
        JSONArray out = new JSONArray();
        if (raw == null) return out;
        try {
            JSONArray arr = new JSONArray(raw.toString());
            for (int i = 0; i < arr.length() && out.length() < 200; i++) {
                Object value = arr.opt(i);
                out.put(value instanceof String ? clip((String) value, 40) : "");
            }
        } catch (Exception ignored) {
            return new JSONArray();
        }
        return out;
    }

    private static final Pattern ISO_DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");

    /** Обрезка строки: лишние символы в RemoteViews всё равно не покажутся. */
    private static String clip(String value, int max) {
        String v = value == null ? "" : value.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    /** Единицы отображения: imperial только точным значением, иначе metric. */
    private static String cleanUnits(String raw) {
        return "imperial".equals(raw) ? "imperial" : "metric";
    }

    /**
     * Дни дневника для виджета: только ISO-ключи, 7 самых свежих, позиции
     * обрезаны по 50 (как `WIDGET_DAY_ITEMS_CAP` в widget-bridge.ts — сверяет
     * тест №53). Мусор из моста в префы не попадает — widget читает JSON
     * напрямую и на неожиданных типах падает в пустой виджет.
     */
    private static JSONObject cleanDays(JSONObject days) throws JSONException {
        JSONObject out = new JSONObject();
        List<String> keys = new ArrayList<>();
        Iterator<String> it = days.keys();
        while (it.hasNext()) {
            String key = it.next();
            if (ISO_DATE.matcher(key).matches()) keys.add(key);
        }
        Collections.sort(keys);
        for (int i = Math.max(0, keys.size() - 7); i < keys.size(); i++) {
            String key = keys.get(i);
            JSONObject day = days.optJSONObject(key);
            if (day == null) continue;
            JSONObject clean = new JSONObject();
            clean.put("kcal", clampInt(day.optInt("kcal", 0)));
            clean.put("p", clampInt(day.optInt("p", 0)));
            clean.put("f", clampInt(day.optInt("f", 0)));
            clean.put("c", clampInt(day.optInt("c", 0)));
            clean.put("waterMl", clampInt(day.optInt("waterMl", 0)));
            JSONArray items = day.optJSONArray("items");
            JSONArray cleanItems = new JSONArray();
            if (items != null) {
                for (int j = 0; j < items.length() && cleanItems.length() < 50; j++) {
                    JSONObject item = items.optJSONObject(j);
                    if (item == null) continue;
                    String name = item.optString("name", "").trim();
                    if (name.isEmpty()) continue;
                    JSONObject ci = new JSONObject();
                    ci.put("name", clip(name, 40));
                    ci.put("kcal", clampInt(item.optInt("kcal", 0)));
                    ci.put("p", clampInt(item.optInt("p", 0)));
                    ci.put("f", clampInt(item.optInt("f", 0)));
                    ci.put("c", clampInt(item.optInt("c", 0)));
                    ci.put("meal", clip(item.optString("meal", ""), 32));
                    ci.put("index", Math.max(0, item.optInt("index", 0)));
                    int qty = clampInt(item.optInt("qty", 0));
                    if (qty > 0) ci.put("qty", qty);
                    // id продукта нужен чипам «недавние» и «✕»: без него запись
                    // с виджета теряла продукт в дневнике.
                    String foodId = clip(item.optString("foodId", ""), 64);
                    if (!foodId.isEmpty()) ci.put("foodId", foodId);
                    cleanItems.put(ci);
                }
            }
            clean.put("items", cleanItems);
            out.put(key, clean);
        }
        return out;
    }

    // ---- Расширенный снапшот «Проведения»: чистка необязательных полей ----

    private static int clampRange(int value, int min, int max) {
        if (value < min) return min;
        if (value > max) return max;
        return value;
    }

    private static double cleanWeight(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value) || value < 0) return 0;
        double v = Math.min(500.0, value);
        return Math.round(v * 100.0) / 100.0;
    }

    private static Object cleanRir(JSONObject o, String key) {
        if (o == null || !o.has(key) || o.isNull(key)) return JSONObject.NULL;
        double d = o.optDouble(key, Double.NaN);
        if (Double.isNaN(d) || Double.isInfinite(d)) return JSONObject.NULL;
        return clampRange((int) Math.round(d), 0, 10);
    }

    private static String cleanSetType(String value) {
        String v = clip(value == null ? "" : value, 16);
        if ("workarm".equals(v) || "work".equals(v) || "drop".equals(v) || "failure".equals(v)) return v;
        return "";
    }

    private static String cleanSide(String value) {
        String v = clip(value == null ? "" : value, 2);
        if ("L".equals(v) || "R".equals(v)) return v;
        return "";
    }

    private static JSONObject cleanWorkoutRest(JSONObject rest) throws JSONException {
        if (rest == null) return null;
        JSONObject out = new JSONObject();
        out.put("active", rest.optBoolean("active", false));
        out.put("running", rest.optBoolean("running", false));
        out.put("endAtMs", Math.max(0L, rest.optLong("endAtMs", 0L)));
        out.put("totalSec", clampRange(rest.optInt("totalSec", 0), 0, 86400));
        if (rest.has("remainingSec") && !rest.isNull("remainingSec")) {
            out.put("remainingSec", clampRange(rest.optInt("remainingSec", 0), 0, 86400));
        }
        if (rest.has("pausedSec") && !rest.isNull("pausedSec")) {
            out.put("pausedSec", clampRange(rest.optInt("pausedSec", 0), 0, 86400));
        }
        if (rest.optBoolean("countUp", false)) {
            out.put("countUp", true);
            long countUpStartedAtMs = Math.max(0L, rest.optLong("countUpStartedAtMs", 0L));
            if (countUpStartedAtMs > 0) out.put("countUpStartedAtMs", countUpStartedAtMs);
            if (rest.has("elapsedSec") && !rest.isNull("elapsedSec")) {
                out.put("elapsedSec", clampRange(rest.optInt("elapsedSec", 0), 0, 86400));
            }
        }
        String source = clip(rest.optString("source", ""), 24);
        if (!source.isEmpty()) out.put("source", source);
        String sourceLabel = clip(rest.optString("sourceLabel", ""), 48);
        if (!sourceLabel.isEmpty()) out.put("sourceLabel", sourceLabel);
        int exIdx = rest.optInt("exerciseIndex", -1);
        if (exIdx >= 0) out.put("exerciseIndex", Math.min(999, exIdx));
        String exName = clip(rest.optString("exerciseName", ""), 60);
        if (!exName.isEmpty()) out.put("exerciseName", exName);
        String nextLabel = clip(rest.optString("nextLabel", ""), 80);
        if (!nextLabel.isEmpty()) out.put("nextLabel", nextLabel);
        return out;
    }

    private static JSONObject cleanWorkoutCurrent(JSONObject cur) throws JSONException {
        if (cur == null) return null;
        JSONObject out = new JSONObject();
        out.put("exerciseIndex", clampRange(cur.optInt("exerciseIndex", -1), -1, 999));
        out.put("exerciseName", clip(cur.optString("exerciseName", ""), 60));
        out.put("setNumber", clampRange(cur.optInt("setNumber", 0), 0, 999));
        out.put("setTotal", clampRange(cur.optInt("setTotal", 0), 0, 999));
        out.put("targetWeight", cleanWeight(cur.optDouble("targetWeight", 0)));
        out.put("targetReps", clampRange(cur.optInt("targetReps", 0), 0, 100));
        out.put("targetRir", cleanRir(cur, "targetRir"));
        if (cur.has("prevWeight") && !cur.isNull("prevWeight")) {
            out.put("prevWeight", cleanWeight(cur.optDouble("prevWeight", 0)));
        }
        if (cur.has("prevReps") && !cur.isNull("prevReps")) {
            out.put("prevReps", clampRange(cur.optInt("prevReps", 0), 0, 100));
        }
        if (cur.has("prevRir")) out.put("prevRir", cleanRir(cur, "prevRir"));
        String nextName = clip(cur.optString("nextExerciseName", ""), 60);
        if (!nextName.isEmpty()) out.put("nextExerciseName", nextName);
        if (cur.optBoolean("bodyweight", false)) out.put("bodyweight", true);
        return out;
    }

    private static JSONObject cleanWorkoutLastSet(JSONObject last, String fallbackName) throws JSONException {
        if (last == null) return null;
        String name = clip(last.optString("exerciseName", fallbackName), 60);
        if (name.isEmpty() && !last.has("weight") && !last.has("reps")) return null;
        JSONObject out = new JSONObject();
        String qid = clip(last.optString("queueId", ""), 64);
        if (!qid.isEmpty()) out.put("queueId", qid);
        out.put("exerciseName", name);
        out.put("setNumber", clampRange(last.optInt("setNumber", 0), 0, 999));
        out.put("weight", cleanWeight(last.optDouble("weight", 0)));
        out.put("reps", clampRange(last.optInt("reps", 0), 0, 100));
        if (last.has("rir")) out.put("rir", cleanRir(last, "rir"));
        if (last.has("at")) out.put("at", Math.max(0L, last.optLong("at", 0L)));
        return out;
    }

    private static JSONObject cleanExerciseLastSet(JSONObject last) throws JSONException {
        if (last == null) return null;
        JSONObject out = new JSONObject();
        out.put("weight", cleanWeight(last.optDouble("weight", 0)));
        out.put("reps", clampRange(last.optInt("reps", 0), 0, 100));
        out.put("rir", cleanRir(last, "rir"));
        return out;
    }

    private static JSONObject cleanWorkoutNextSet(JSONObject next) throws JSONException {
        if (next == null) return null;
        JSONObject out = new JSONObject();
        out.put("weight", cleanWeight(next.optDouble("weight", 0)));
        out.put("reps", clampRange(next.optInt("reps", 0), 0, 100));
        out.put("rir", cleanRir(next, "rir"));
        out.put("setNumber", clampRange(next.optInt("setNumber", 0), 0, 999));
        out.put("total", clampRange(next.optInt("total", 0), 0, 999));
        if (next.optBoolean("extra", false)) out.put("extra", true);
        String setType = cleanSetType(next.optString("setType", ""));
        if (!setType.isEmpty()) out.put("setType", setType);
        String side = cleanSide(next.optString("side", ""));
        if (!side.isEmpty()) out.put("side", side);
        return out;
    }

    /**
     * Упражнения дня: те же поля, что читает старый виджет, + lastSet/nextSet/
     * isNext/extra. Битый массив — пустой (виджет не падает), лишние строки
     * сверх 40 отбрасываются.
     */
    private static JSONArray cleanWorkoutExercises(JSArray raw) {
        JSONArray out = new JSONArray();
        if (raw == null) return out;
        try {
            JSONArray arr = new JSONArray(raw.toString());
            for (int i = 0; i < arr.length() && out.length() < 40; i++) {
                JSONObject ex = arr.optJSONObject(i);
                if (ex == null) continue;
                String name = clip(ex.optString("name", ""), 60);
                if (name.isEmpty()) continue;
                JSONObject ce = new JSONObject();
                ce.put("name", name);
                ce.put("plan", clip(ex.optString("plan", ""), 48));
                ce.put("done", clampRange(ex.optInt("done", 0), 0, 999));
                ce.put("planned", clampRange(ex.optInt("planned", 0), 0, 999));
                ce.put("weight", cleanWeight(ex.optDouble("weight", 0)));
                ce.put("reps", clampRange(ex.optInt("reps", 0), 0, 100));
                ce.put("rir", cleanRir(ex, "rir"));
                ce.put("restSec", clampRange(ex.optInt("restSec", 0), 0, 3600));
                ce.put("bodyweight", ex.optBoolean("bodyweight", false));
                JSONObject last = ex.optJSONObject("lastSet");
                if (last != null) ce.put("lastSet", cleanExerciseLastSet(last));
                JSONObject next = ex.optJSONObject("nextSet");
                if (next != null) ce.put("nextSet", cleanWorkoutNextSet(next));
                if (ex.optBoolean("isNext", false)) ce.put("isNext", true);
                if (ex.has("extra") && !ex.isNull("extra")) {
                    ce.put("extra", clampRange(ex.optInt("extra", 0), 0, 999));
                }
                String setType = cleanSetType(ex.optString("setType", ""));
                if (!setType.isEmpty()) ce.put("setType", setType);
                String side = cleanSide(ex.optString("side", ""));
                if (!side.isEmpty()) ce.put("side", side);
                out.put(ce);
            }
        } catch (Exception ignored) {
            return new JSONArray();
        }
        return out;
    }

    /**
     * Каталог продуктов для поиска в нативном редакторе еды. JS присылает его
     * один раз на версию FOOD_DB, поэтому метод не трогает виджеты.
     */
    @PluginMethod
    public void syncNutritionFoods(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONArray arr = new JSONArray(call.getString("items", "[]"));
            JSONArray clean = new JSONArray();
            for (int i = 0; i < arr.length() && clean.length() < 2000; i++) {
                JSONObject f = arr.optJSONObject(i);
                if (f == null) continue;
                String name = f.optString("name", "").trim();
                if (name.isEmpty()) continue;
                JSONObject cf = new JSONObject();
                // id продукта: редактор положит его в очередь `food`, и дневник
                // узнает продукт (избранное, состав, «полезность»).
                String id = clip(f.optString("id", ""), 64);
                if (!id.isEmpty()) cf.put("id", id);
                cf.put("n", clip(name, 64));
                String brand = clip(f.optString("brand", ""), 60);
                if (!brand.isEmpty()) cf.put("br", brand);
                // Алиасы (синонимы/транслит/названия сетей) — строкой через « | »:
                // нативный поиск ищет и по ним, а не только по name.contains.
                Object aliasesRaw = f.opt("aliases");
                if (aliasesRaw instanceof JSONArray) {
                    JSONArray aliases = (JSONArray) aliasesRaw;
                    StringBuilder sb = new StringBuilder();
                    for (int a = 0; a < aliases.length() && a < 12; a++) {
                        String alias = clip(aliases.optString(a, ""), 36).trim();
                        if (alias.isEmpty()) continue;
                        if (sb.length() > 0) sb.append(" | ");
                        sb.append(alias);
                    }
                    if (sb.length() > 0) cf.put("al", clip(sb.toString(), 240));
                }
                int portionG = f.optInt("portionG", 0);
                if (portionG > 0) cf.put("g", clampInt(portionG));
                String servingLabel = clip(f.optString("servingLabel", ""), 48);
                if (!servingLabel.isEmpty()) cf.put("sl", servingLabel);
                String category = clip(f.optString("category", ""), 24);
                if (!category.isEmpty()) cf.put("cat", category);
                String source = clip(f.optString("source", ""), 24);
                if (!source.isEmpty()) cf.put("src", source);
                cf.put("k", clampInt(f.optInt("kcal", 0)));
                cf.put("p", clampInt(f.optInt("p", 0)));
                cf.put("f", clampInt(f.optInt("f", 0)));
                cf.put("c", clampInt(f.optInt("c", 0)));
                clean.put(cf);
            }
            JSONObject obj = new JSONObject();
            obj.put("version", clip(call.getString("version", ""), 64));
            obj.put("items", clean);
            obj.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putJson(ctx, WidgetStore.KEY_FOODS, obj);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncNutritionFoods failed");
        }
    }

    @PluginMethod
    public void queueWater(PluginCall call) {
        try {
            Context ctx = getContext();
            int ml = call.getInt("ml", 250);
            if (ml <= 0) ml = 250;
            if (ml > 2000) ml = 2000;
            JSONObject item = new JSONObject();
            item.put("type", "water");
            item.put("ml", ml);
            item.put("ts", System.currentTimeMillis());
            int size = WidgetStore.enqueue(ctx, item);
            if (size >= 0) NutritionWidgetProvider.optimisticWater(ctx, ml);
            NutritionWidgetProvider.updateAll(ctx);
            try {
                WaterQuickWidgetProvider.updateAll(ctx);
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", size >= 0);
            ret.put("queue", Math.max(0, size));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("queueWater failed");
        }
    }

    @PluginMethod
    public void syncCalendar(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject obj = new JSONObject();
            obj.put("date", call.getString("date", ""));
            obj.put("dateLabel", call.getString("dateLabel", ""));
            JSArray tasks = call.getArray("tasks");
            obj.put("tasks", tasks == null ? new JSONArray() : tasks);
            // Широкий диапазон задач для нативных режимов «неделя»/«месяц».
            JSArray items = call.getArray("items");
            if (items != null) obj.put("items", items);
            obj.put("total", Math.max(0, call.getInt("total", 0)));
            obj.put("done", Math.max(0, call.getInt("done", 0)));
            obj.put("overdue", Math.max(0, call.getInt("overdue", 0)));
            obj.put("queue", WidgetStore.queueSize(ctx));
            obj.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putJson(ctx, WidgetStore.KEY_CALENDAR, obj);
            CalendarWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncCalendar failed");
        }
    }

    @PluginMethod
    public void syncNotes(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject obj = new JSONObject();
            JSArray notes = call.getArray("notes");
            obj.put("notes", notes == null ? new JSONArray() : notes);
            obj.put("total", Math.max(0, call.getInt("total", 0)));
            obj.put("pinned", Math.max(0, call.getInt("pinned", 0)));
            obj.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putJson(ctx, WidgetStore.KEY_NOTES, obj);
            NotesWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncNotes failed");
        }
    }

    /** `summary_json` для виджетов «Итоги»/«Серия»/«Рекорд» (JS уже клипает поля). */
    @PluginMethod
    public void syncSummary(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject obj = new JSONObject();
            obj.put("version", 1);
            obj.put("units", cleanUnits(call.getString("units", "")));
            // Время сбора снапшота из JS (а не момент доставки через мост):
            // задержанный/повторный вызов не должен выглядеть «свежим».
            long summaryUpdatedAt = System.currentTimeMillis();
            try {
                Object updatedRaw = call.getData() == null ? null : call.getData().opt("updatedAt");
                if (updatedRaw instanceof Number) {
                    long v = ((Number) updatedRaw).longValue();
                    if (v > 0L) summaryUpdatedAt = v;
                }
            } catch (Exception ignored) {}
            obj.put("updatedAt", summaryUpdatedAt);
            obj.put("goalSessionsPerWeek", Math.max(0, Math.min(7, call.getInt("goalSessionsPerWeek", 0))));
            obj.put("streakWeeks", Math.max(0, Math.min(520, call.getInt("streakWeeks", 0))));
            obj.put("restDaysThisWeek", Math.max(0, Math.min(7, call.getInt("restDaysThisWeek", 0))));
            JSArray weeks = call.getArray("weeks");
            obj.put("weeks", copyJsonArray(weeks, 12));
            JSArray days = call.getArray("days");
            obj.put("days", copyJsonArray(days, 90));
            JSArray prs = call.getArray("prs");
            obj.put("prs", copyJsonArray(prs, 5));
            JSArray order = call.getArray("exerciseOrder");
            obj.put("exerciseOrder", copyJsonArray(order, 40));
            JSObject ex = call.getObject("exercises");
            obj.put("exercises", ex == null ? new JSONObject() : new JSONObject(ex.toString()));
            JSObject weekPr = call.getObject("weekPr");
            if (weekPr != null) {
                JSONObject w = new JSONObject(weekPr.toString());
                JSONObject clean = new JSONObject();
                clean.put("exercise", clip(w.optString("exercise", ""), 60));
                clean.put("text", clip(w.optString("text", ""), 80));
                clean.put("deltaKg", w.optDouble("deltaKg", 0.0));
                obj.put("weekPr", clean);
            } else {
                obj.put("weekPr", JSONObject.NULL);
            }
            WidgetStore.putJson(ctx, WidgetStore.KEY_SUMMARY, obj);
            try {
                SummaryWidgetProvider.updateAll(ctx);
            } catch (Exception ignored) {}
            try {
                StreakWidgetProvider.updateAll(ctx);
            } catch (Exception ignored) {}
            try {
                RecordWidgetProvider.updateAll(ctx);
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncSummary failed");
        }
    }

    /** Глубокая копия массива из JS-моста с ограничением длины (битый вход → []). */
    private static JSONArray copyJsonArray(JSArray raw, int max) {
        JSONArray out = new JSONArray();
        if (raw == null) return out;
        try {
            JSONArray arr = new JSONArray(raw.toString());
            for (int i = 0; i < arr.length() && i < max; i++) out.put(arr.opt(i));
        } catch (Exception ignored) {
            return new JSONArray();
        }
        return out;
    }

    @PluginMethod
    public void syncWorkout(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject obj = new JSONObject();
            obj.put("title", call.getString("title", ""));
            obj.put("subtitle", call.getString("subtitle", ""));
            obj.put("live", call.getBoolean("live", false));
            obj.put("startedAt", call.getString("startedAt", ""));
            obj.put("setsDone", Math.max(0, call.getInt("setsDone", 0)));
            obj.put("setsPlanned", Math.max(0, call.getInt("setsPlanned", 0)));
            obj.put("volumeKg", Math.max(0, call.getInt("volumeKg", 0)));
            obj.put("units", cleanUnits(call.getString("units", "")));
            obj.put("progress", Math.max(0, Math.min(100, call.getInt("progress", 0))));
            // День плана: нативный виджет рисует «День N/M · label».
            int woPlanDays = Math.max(0, call.getInt("planDays", 0));
            int woDayIndex = Math.max(0, call.getInt("dayIndex", 0));
            if (woPlanDays > 0) woDayIndex = Math.min(woPlanDays - 1, woDayIndex);
            obj.put("dayLabel", clip(call.getString("dayLabel", ""), 60));
            obj.put("dayIndex", woDayIndex);
            obj.put("planDays", woPlanDays);
            // Названия дней по индексу плана: нативный пикер «День ▾» рисует
            // «День N · Верх» вместо безликого «День N». Мусор из моста и
            // длинные подписи в снапшот не попадают.
            obj.put("dayLabels", cleanDayLabels(call.getArray("dayLabels")));
            JSArray list = call.getArray("exercises");
            obj.put("exercises", cleanWorkoutExercises(list));
            // Расширенный контракт (все поля необязательны): старый JS/MIX-сборка
            // просто не шлёт их, виджет и уведомление читают отсутствие как пусто.
            JSONObject restRaw = call.getObject("rest");
            if (restRaw != null) {
                try {
                    JSONObject rest = cleanWorkoutRest(new JSONObject(restRaw.toString()));
                    if (rest != null) obj.put("rest", rest);
                } catch (Exception ignored) {}
            }
            JSONObject currentRaw = call.getObject("current");
            if (currentRaw != null) {
                try {
                    JSONObject cur = cleanWorkoutCurrent(new JSONObject(currentRaw.toString()));
                    if (cur != null) obj.put("current", cur);
                } catch (Exception ignored) {}
            }
            JSONObject lastSetRaw = call.getObject("lastSet");
            if (lastSetRaw != null) {
                try {
                    JSONObject last = cleanWorkoutLastSet(new JSONObject(lastSetRaw.toString()), "");
                    if (last != null) obj.put("lastSet", last);
                } catch (Exception ignored) {}
            }
            obj.put("paused", call.getBoolean("paused", false));
            obj.put("canUndo", call.getBoolean("canUndo", false));
            int elapsedSec = call.getInt("elapsedSec", -1);
            if (elapsedSec >= 0) obj.put("elapsedSec", Math.min(7 * 86400, elapsedSec));
            Double weightStep = call.getDouble("weightStep", 0.0);
            if (weightStep != null && weightStep > 0 && weightStep <= 50) {
                obj.put("weightStep", Math.round(weightStep * 100.0) / 100.0);
            }
            obj.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putJson(ctx, WidgetStore.KEY_WORKOUT, obj);
            WorkoutWidgetProvider.updateAll(ctx);
            try {
                WorkoutLiveNotification.update(ctx);
            } catch (Exception ignored) {}
            try {
                QuickSetWidgetProvider.updateAll(ctx);
            } catch (Exception ignored) {}
            try {
                WorkoutTileService.requestUpdate(ctx);
            } catch (Exception ignored) {}
            try {
                WorkoutShortcuts.update(ctx);
            } catch (Exception ignored) {}
            try {
                TimerWidgetProvider.updateAll(ctx);
            } catch (Exception ignored) {}
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("syncWorkout failed");
        }
    }

    @PluginMethod
    public void queueNutrition(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject item = new JSONObject();
            item.put("type", "food");
            item.put("name", call.getString("name", ""));
            item.put("kcal", call.getInt("kcal", 0));
            item.put("p", call.getInt("p", 0));
            item.put("f", call.getInt("f", 0));
            item.put("c", call.getInt("c", 0));
            item.put("meal", call.getString("meal", "snack"));
            int qty = call.getInt("qty", 0);
            if (qty > 0) item.put("qty", Math.min(5000, qty));
            item.put("ts", System.currentTimeMillis());
            int size = WidgetStore.enqueue(ctx, item);
            NutritionWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", size >= 0);
            ret.put("queue", Math.max(0, size));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("queueNutrition failed");
        }
    }

    @PluginMethod
    public void queueTaskToggle(PluginCall call) {
        try {
            Context ctx = getContext();
            String id = call.getString("id", "");
            if (id == null || id.isEmpty()) {
                JSObject ret = new JSObject();
                ret.put("ok", false);
                ret.put("queue", WidgetStore.queueSize(ctx));
                call.resolve(ret);
                return;
            }
            boolean done = call.getBoolean("done", true);
            JSONObject item = new JSONObject();
            item.put("type", "task");
            item.put("id", id);
            item.put("done", done);
            item.put("ts", System.currentTimeMillis());
            int size = WidgetStore.enqueue(ctx, item);
            if (size >= 0) CalendarWidgetProvider.optimisticTaskDone(ctx, id, done);
            CalendarWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", size >= 0);
            ret.put("queue", Math.max(0, size));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("queueTaskToggle failed");
        }
    }

    /** Очередь питания (вода/еда/задачи/заметки) — workout-очередь сюда не входит. */
    @PluginMethod
    public void drainQueue(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONArray arr = WidgetStore.drainQueue(ctx);
            NutritionWidgetProvider.updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("items", arr.toString());
            ret.put("count", arr.length());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("drainQueue failed");
        }
    }

    /** Очередь «Проведения» (set_add / workout_start / workout_finish) отдельно от питания. */
    @PluginMethod
    public void drainWorkoutQueue(PluginCall call) {
        try {
            Context ctx = getContext();
            // readOnly=true (новый JS): читаем без удаления, снимаем только по ack.
            // Без флага (старый JS в смешанной сборке): прежний destructive drain,
            // иначе старый код применял бы одни и те же подходы каждый синк.
            boolean readOnly = call.getBoolean("readOnly", false);
            JSONArray arr = readOnly
                    ? WidgetStore.drainWorkoutQueue(ctx)
                    : WidgetStore.takeWorkoutQueue(ctx);
            JSObject ret = new JSObject();
            ret.put("items", arr.toString());
            ret.put("count", arr.length());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("drainWorkoutQueue failed");
        }
    }

    /**
     * Подтвердить применённые элементы очереди «Проведения»: снимает только
     * перечисленные id. Очередь питания не трогает — её дрень по-прежнему
     * очищает хранилище сам.
     */
    @PluginMethod
    public void ackWorkoutQueue(PluginCall call) {
        try {
            Context ctx = getContext();
            JSArray raw = call.getArray("ids");
            List<String> ids = new ArrayList<>();
            if (raw != null) {
                for (int i = 0; i < raw.length(); i++) {
                    String id = raw.optString(i, "");
                    if (id != null && !id.isEmpty()) ids.add(id);
                }
            }
            JSONArray rest = WidgetStore.ackWorkoutQueue(ctx, ids.toArray(new String[0]));
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("queue", rest.length());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("ackWorkoutQueue failed");
        }
    }

    @PluginMethod
    public void queueSize(PluginCall call) {
        try {
            JSObject ret = new JSObject();
            // Очередь для индикатора «на синке»: питание + подходы, иначе подходы
            // с рабочего стола не видны в счётчике.
            ret.put("queue", WidgetStore.queueSize(getContext()) + WidgetStore.workoutQueueSize(getContext()));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("queueSize failed");
        }
    }

    /**
     * Открыть системные настройки уведомлений приложения: баннер «отдых закончится
     * молча» должен вести туда, где это чинится (POST_NOTIFICATIONS на Android 13+).
     */
    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("openNotificationSettings failed");
        }
    }

    // ---- Прозрачность фона виджетов ----

    @PluginMethod
    public void getWidgetOpacity(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("opacity", WidgetStore.getWidgetOpacity(getContext()));
        call.resolve(ret);
    }

    /** 100 / 85 / 70 / 50 — фон всех виджетов перерисовывается сразу. */
    @PluginMethod
    public void setWidgetOpacity(PluginCall call) {
        try {
            Context ctx = getContext();
            WidgetStore.setWidgetOpacity(ctx, call.getInt("opacity", 100));
            updateAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("opacity", WidgetStore.getWidgetOpacity(ctx));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("setWidgetOpacity failed");
        }
    }

    // ---- Timer ----

    @PluginMethod
    public void timerCommand(PluginCall call) {
        try {
            Context ctx = getContext();
            String action = call.getString("action", "toggle");
            int seconds = call.getInt("seconds", 0);
            JSONObject st = WidgetStore.getTimer(ctx);
            long now = SystemClock.elapsedRealtime();
            boolean running = st.optBoolean("running", false);
            int duration = st.optInt("durationSec", 90);
            int remaining = st.optInt("remainingSec", duration);

            if ("preset".equals(action) && seconds > 0) {
                if (seconds > 3600) seconds = 3600;
                duration = seconds;
                remaining = seconds;
                running = true;
                st.put("durationSec", duration);
                st.put("remainingSec", remaining);
                st.put("running", true);
                st.put("endAt", now + remaining * 1000L);
            } else if ("start".equals(action)) {
                if (seconds > 0) {
                    if (seconds > 3600) seconds = 3600;
                    duration = seconds;
                    remaining = seconds;
                    st.put("durationSec", duration);
                }
                if (remaining <= 0) remaining = duration;
                running = true;
                st.put("remainingSec", remaining);
                st.put("running", true);
                st.put("endAt", now + remaining * 1000L);
            } else if ("pause".equals(action)) {
                if (running) {
                    long endAt = st.optLong("endAt", now);
                    remaining = (int) Math.max(0, (endAt - now) / 1000L);
                    st.put("remainingSec", remaining);
                }
                running = false;
                st.put("running", false);
                st.put("endAt", 0L);
            } else if ("toggle".equals(action)) {
                if (running) {
                    long endAt = st.optLong("endAt", now);
                    remaining = (int) Math.max(0, (endAt - now) / 1000L);
                    st.put("remainingSec", remaining);
                    st.put("running", false);
                    st.put("endAt", 0L);
                    running = false;
                } else {
                    if (remaining <= 0) remaining = duration;
                    st.put("remainingSec", remaining);
                    st.put("running", true);
                    st.put("endAt", now + remaining * 1000L);
                    running = true;
                }
            } else if ("reset".equals(action)) {
                remaining = duration;
                running = false;
                st.put("remainingSec", remaining);
                st.put("running", false);
                st.put("endAt", 0L);
            }
            WidgetStore.putTimer(ctx, st);
            TimerWidgetProvider.syncExpiryAlarm(ctx, st, now);
            TimerWidgetProvider.updateAll(ctx);

            JSObject ret = new JSObject();
            ret.put("running", running);
            ret.put("remainingSec", remaining);
            ret.put("durationSec", duration);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("timerCommand failed");
        }
    }

    @PluginMethod
    public void getTimerState(PluginCall call) {
        try {
            Context ctx = getContext();
            JSONObject st = WidgetStore.getTimer(ctx);
            if (st.optBoolean("running", false)) {
                long now = SystemClock.elapsedRealtime();
                long endAt = st.optLong("endAt", now);
                int remaining = (int) Math.max(0, (endAt - now) / 1000L);
                st.put("remainingSec", remaining);
                if (remaining <= 0) {
                    st.put("running", false);
                    st.put("remainingSec", 0);
                    st.put("endAt", 0L);
                    WidgetStore.putTimer(ctx, st);
                    TimerWidgetProvider.cancelExpiry(ctx);
                    TimerWidgetProvider.updateAll(ctx);
                }
            }
            JSObject ret = new JSObject();
            ret.put("running", st.optBoolean("running", false));
            ret.put("remainingSec", st.optInt("remainingSec", 90));
            ret.put("durationSec", st.optInt("durationSec", 90));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("getTimerState failed");
        }
    }

    // ---- Launch target (one-shot deep link from widget tap) ----

    @PluginMethod
    public void getLaunchTarget(PluginCall call) {
        try {
            Context ctx = getContext();
            String t;
            int dayIndex;
            String exercise;
            String summaryPeriod;
            // Один захват на все one-shot поля: MainActivity пишет их тоже под
            // WidgetStore.class, иначе poll мог бы прочитать новую цель без меты.
            synchronized (WidgetStore.class) {
                t = WidgetStore.consumeLaunchTarget(ctx);
                // Метаданные тапа по строке «Проведения»: -1/"" — обычный тап, не строка.
                dayIndex = WidgetStore.consumeLaunchDayIndex(ctx);
                exercise = WidgetStore.consumeLaunchExercise(ctx);
                summaryPeriod = WidgetStore.consumeLaunchSummaryPeriod(ctx);
            }
            JSObject ret = new JSObject();
            if (t != null) ret.put("target", t);
            else ret.put("target", null);
            ret.put("dayIndex", dayIndex);
            ret.put("exercise", exercise == null ? "" : exercise);
            ret.put("summaryPeriod", summaryPeriod == null ? "" : summaryPeriod);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("getLaunchTarget failed");
        }
    }

    // ---- Share-target карточки товара (системное «Поделиться в Health Engine») ----

    /**
     * Одноразово отдать JS текст/скриншот карточки товара, сохранённые
     * FoodCardShareActivity, и очистить префы: повторный запуск не должен
     * показать ту же карточку второй раз.
     */
    @PluginMethod
    public void getFoodCardShare(PluginCall call) {
        try {
            Context ctx = getContext();
            String text = WidgetStore.getFoodCardShareText(ctx);
            String imageBase64 = WidgetStore.getFoodCardShareImage(ctx);
            String mime = WidgetStore.getFoodCardShareImageMime(ctx);
            long at = WidgetStore.getFoodCardShareAt(ctx);
            WidgetStore.clearFoodCardShare(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("text", text == null ? "" : text);
            ret.put("imageBase64", imageBase64 == null ? "" : imageBase64);
            ret.put("mime", mime == null ? "" : mime);
            ret.put("at", at);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("getFoodCardShare failed");
        }
    }

    // ---- Pin to home screen (Android 8+) ----

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                ret.put("requested", false);
                ret.put("reason", "api<26");
                call.resolve(ret);
                return;
            }
            Context ctx = getContext();
            String kind = call.getString("kind", "training");
            Class<?> provider = providerFor(kind);
            if (provider == null) {
                ret.put("requested", false);
                ret.put("reason", "unknown-kind");
                call.resolve(ret);
                return;
            }
            AppWidgetManager mgr = ctx.getSystemService(AppWidgetManager.class);
            if (mgr == null || !mgr.isRequestPinAppWidgetSupported()) {
                ret.put("requested", false);
                ret.put("reason", "not-supported");
                call.resolve(ret);
                return;
            }
            ComponentName cn = new ComponentName(ctx, provider);
            Intent success = new Intent(ctx, MainActivity.class);
            success.setAction(WidgetStore.ACTION_OPEN);
            success.putExtra(WidgetStore.EXTRA_TARGET, kindToTarget(kind));
            PendingIntent pi = PendingIntent.getActivity(
                    ctx, ("pin:" + kind).hashCode(), success,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            mgr.requestPinAppWidget(cn, null, pi);
            ret.put("requested", true);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("requested", false);
            call.resolve(ret);
        }
    }

    private Class<?> providerFor(String kind) {
        if ("training".equals(kind)) return TrainingWidgetProvider.class;
        if ("workout".equals(kind)) return WorkoutWidgetProvider.class;
        if ("timer".equals(kind)) return TimerWidgetProvider.class;
        if ("compliance".equals(kind)) return ComplianceWidgetProvider.class;
        if ("summary".equals(kind)) return SummaryWidgetProvider.class;
        if ("streak".equals(kind)) return StreakWidgetProvider.class;
        if ("record".equals(kind)) return RecordWidgetProvider.class;
        if ("nutrition".equals(kind)) return NutritionWidgetProvider.class;
        if ("nutrition_panel".equals(kind)) return NutritionPanelWidgetProvider.class;
        if ("water".equals(kind)) return WaterQuickWidgetProvider.class;
        if ("calendar".equals(kind)) return CalendarWidgetProvider.class;
        if ("notes".equals(kind)) return NotesWidgetProvider.class;
        return null;
    }

    private String kindToTarget(String kind) {
        if ("summary".equals(kind) || "streak".equals(kind)) return WidgetStore.TARGET_TRAINING_SUMMARY;
        if ("record".equals(kind)) return WidgetStore.TARGET_TRAINING_EXERCISE;
        if ("training".equals(kind) || "timer".equals(kind)) return WidgetStore.TARGET_TRAINING;
        if ("workout".equals(kind)) return WidgetStore.TARGET_TRAINING_RUN;
        if ("nutrition".equals(kind)) return WidgetStore.TARGET_NUTRITION;
        if ("nutrition_panel".equals(kind)) return WidgetStore.TARGET_NUTRITION;
        if ("water".equals(kind)) return WidgetStore.TARGET_NUTRITION;
        if ("compliance".equals(kind)) return WidgetStore.TARGET_SUPPORT;
        if ("calendar".equals(kind)) return WidgetStore.TARGET_CALENDAR;
        if ("notes".equals(kind)) return WidgetStore.TARGET_NOTES;
        return WidgetStore.TARGET_HOME;
    }

    @PluginMethod
    public void refreshAll(PluginCall call) {
        try {
            Context ctx = getContext();
            updateAll(ctx);
            WorkoutActions.refreshAll(ctx);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("refreshAll failed");
        }
    }
}
