package com.healthengine.app.widgets;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Безопасный разбор расширенного снапшота «Проведения тренировки» (`workout_json`)
 * и общие форматтеры для виджетов, live-уведомления, плитки и быстрого сета.
 *
 * Поля `rest`, `current`, `lastSet`, `nextSet`, `paused`, `canUndo`, `elapsedSec`
 * необязательны: старый JS или смешанная сборка их не шлют, поэтому любой
 * отсутствующий/битый объект даёт пустую модель, а не падение виджета.
 */
public final class WorkoutSnapshot {

    private WorkoutSnapshot() {}

    static final class RestInfo {
        boolean active;
        boolean running;
        long endAtMs;
        int totalSec;
        int remainingSec;
        int pausedSec;
        boolean countUp;
        long countUpStartedAtMs;
        int elapsedSec;
        String source = "";
        String sourceLabel = "";
        int exerciseIndex = -1;
        String exerciseName = "";
        String nextLabel = "";

        boolean isRunning(long nowWall) {
            return active && running && (countUp || endAtMs > nowWall);
        }

        /** Идёт ли отдых прямо сейчас; истёкший по endAtMs отдых уже не активен. */
        boolean isActive(long nowWall) {
            if (!active) return false;
            // Секундомер присутствует в снапшоте только пока он активен (в т.ч. пауза
            // в первую секунду с elapsedSec=0); снимает его rest_skip (active=false).
            if (countUp) return true;
            if (running) {
                if (endAtMs > 0) return endAtMs > nowWall;
                return remainingSec > 0 || pausedSec > 0;
            }
            return remainingSec(nowWall) > 0 || endAtMs > nowWall;
        }

        int remainingSec(long nowWall) {
            if (!active) return 0;
            if (countUp) return 0;
            if (running && endAtMs > 0) {
                return clamp((int) Math.ceil(Math.max(0L, endAtMs - nowWall) / 1000.0), 0, 86400);
            }
            if (remainingSec > 0) return remainingSec;
            if (pausedSec > 0) return pausedSec;
            if (endAtMs > nowWall) {
                return clamp((int) Math.ceil((endAtMs - nowWall) / 1000.0), 0, 86400);
            }
            return 0;
        }

        long remainingMs(long nowWall) {
            if (!active || countUp) return 0L;
            if (running && endAtMs > 0) return Math.max(0L, endAtMs - nowWall);
            return remainingSec(nowWall) * 1000L;
        }

        /** Сколько уже прошло от общего отдыха (для прогресса/полосы таймера). */
        int elapsedSec(long nowWall) {
            int total = totalSec > 0 ? totalSec : Math.max(1, remainingSec(nowWall));
            int rem = clamp(remainingSec(nowWall), 0, total);
            return Math.max(0, total - rem);
        }

        /** Прошедшие секунды секундомера (countUp); для таймера — 0. */
        int elapsedAt(long nowWall) {
            if (!countUp) return 0;
            if (running && countUpStartedAtMs > 0) {
                long diff = Math.max(0L, nowWall - countUpStartedAtMs) / 1000L;
                return clamp((int) Math.min(86400L, diff), 0, 86400);
            }
            return clamp(elapsedSec, 0, 86400);
        }

        long elapsedMs(long nowWall) {
            return elapsedAt(nowWall) * 1000L;
        }
    }

    static final class CurrentInfo {
        boolean present;
        int exerciseIndex = -1;
        String exerciseName = "";
        int setNumber;
        int setTotal;
        double targetWeight;
        int targetReps;
        Integer targetRir;
        Double prevWeight;
        Integer prevReps;
        Integer prevRir;
        String nextExerciseName = "";
        boolean bodyweight;

        boolean validTarget() {
            return targetReps > 0 && (targetWeight > 0 || bodyweight);
        }

        boolean hasPrev() {
            return prevWeight != null && prevReps != null && prevReps > 0;
        }
    }

    static final class LastSetInfo {
        String queueId = "";
        String exerciseName = "";
        int setNumber;
        double weight;
        int reps;
        long at;
    }

    static final class Target {
        String exerciseName = "";
        double weight;
        int reps;
        Integer rir;
        int setNumber;
        int setTotal;
        boolean bodyweight;
        String setType = "";
        String side = "";

        boolean valid() {
            return exerciseName != null && !exerciseName.isEmpty()
                    && reps > 0 && (weight > 0 || bodyweight);
        }
    }

    static RestInfo rest(JSONObject d) {
        RestInfo r = new RestInfo();
        JSONObject o = d == null ? null : d.optJSONObject("rest");
        if (o == null) return r;
        r.active = o.optBoolean("active", false);
        r.running = o.optBoolean("running", false);
        r.endAtMs = Math.max(0L, o.optLong("endAtMs", 0L));
        r.totalSec = clamp(o.optInt("totalSec", 0), 0, 86400);
        r.remainingSec = clamp(o.optInt("remainingSec", 0), 0, 86400);
        r.pausedSec = clamp(o.optInt("pausedSec", 0), 0, 86400);
        r.countUp = o.optBoolean("countUp", false);
        r.countUpStartedAtMs = Math.max(0L, o.optLong("countUpStartedAtMs", 0L));
        r.elapsedSec = clamp(o.optInt("elapsedSec", 0), 0, 86400);
        r.source = clip(o.optString("source", ""), 24);
        r.sourceLabel = clip(o.optString("sourceLabel", ""), 48);
        r.exerciseIndex = o.optInt("exerciseIndex", -1);
        r.exerciseName = clip(o.optString("exerciseName", ""), 60);
        r.nextLabel = clip(o.optString("nextLabel", ""), 80);
        return r;
    }

    static CurrentInfo current(JSONObject d) {
        CurrentInfo c = new CurrentInfo();
        JSONObject o = d == null ? null : d.optJSONObject("current");
        if (o == null) return c;
        c.present = true;
        c.exerciseIndex = o.optInt("exerciseIndex", -1);
        c.exerciseName = clip(o.optString("exerciseName", ""), 60);
        c.setNumber = clamp(o.optInt("setNumber", 0), 0, 999);
        c.setTotal = clamp(o.optInt("setTotal", 0), 0, 999);
        c.targetWeight = clampDouble(o.optDouble("targetWeight", 0), 0, 500);
        c.targetReps = clamp(o.optInt("targetReps", 0), 0, 100);
        c.targetRir = rirOf(o, "targetRir");
        c.prevWeight = optDoubleObj(o, "prevWeight");
        c.prevReps = optIntObj(o, "prevReps");
        c.prevRir = rirOf(o, "prevRir");
        c.nextExerciseName = clip(o.optString("nextExerciseName", ""), 60);
        c.bodyweight = o.optBoolean("bodyweight", false);
        if (!c.bodyweight && d != null) {
            c.bodyweight = bodyweightFor(d, c.exerciseIndex, c.exerciseName);
        }
        return c;
    }

    /** Верхнеуровневый последний подход (для отмены/уведомления). */
    static LastSetInfo lastSet(JSONObject d) {
        if (d == null) return null;
        return parseLastSet(d.optJSONObject("lastSet"), "");
    }

    static LastSetInfo parseLastSet(JSONObject o, String fallbackName) {
        if (o == null) return null;
        LastSetInfo l = new LastSetInfo();
        l.queueId = clip(o.optString("queueId", ""), 64);
        l.exerciseName = clip(o.optString("exerciseName", fallbackName), 60);
        l.setNumber = clamp(o.optInt("setNumber", 0), 0, 999);
        l.weight = clampDouble(o.optDouble("weight", 0), 0, 500);
        l.reps = clamp(o.optInt("reps", 0), 0, 100);
        l.at = Math.max(0L, o.optLong("at", 0L));
        return l;
    }

    static boolean bodyweightFor(JSONObject d, int exerciseIndex, String exerciseName) {
        if (d == null) return false;
        JSONArray list = d.optJSONArray("exercises");
        if (list == null) return false;
        if (exerciseIndex >= 0 && exerciseIndex < list.length()) {
            JSONObject ex = list.optJSONObject(exerciseIndex);
            if (ex != null && ex.optBoolean("bodyweight", false)) return true;
        }
        if (exerciseName != null && !exerciseName.isEmpty()) {
            for (int i = 0; i < list.length(); i++) {
                JSONObject ex = list.optJSONObject(i);
                if (ex == null) continue;
                if (exerciseName.equals(ex.optString("name", ""))) {
                    return ex.optBoolean("bodyweight", false);
                }
            }
        }
        return false;
    }

    /**
     * Следующий целевой подход упражнения строки: nextSet, иначе повтор lastSet,
     * иначе поля weight/reps/rir из снапшота (план/последний подход).
     * null — валидной цели нет: «✓» должен открыть редактор, а не писать 0 кг.
     */
    static Target exerciseTarget(JSONObject d, JSONObject ex, int position) {
        if (ex == null) return null;
        String name = clip(ex.optString("name", ""), 60);
        if (name.isEmpty()) return null;
        boolean bw = ex.optBoolean("bodyweight", false) || bodyweightFor(d, position, name);
        int done = Math.max(0, ex.optInt("done", 0));
        int planned = Math.max(0, ex.optInt("planned", 0));
        String exSetType = clip(ex.optString("setType", ""), 16);
        String exSide = clip(ex.optString("side", ""), 2);

        JSONObject next = ex.optJSONObject("nextSet");
        if (next != null) {
            double w = clampDouble(next.optDouble("weight", 0), 0, 500);
            int reps = clamp(next.optInt("reps", 0), 0, 100);
            if (reps > 0 && (w > 0 || bw)) {
                Target t = new Target();
                t.exerciseName = name;
                t.weight = w;
                t.reps = reps;
                t.rir = rirOf(next, "rir");
                int sn = next.optInt("setNumber", done + 1);
                t.setNumber = sn > 0 ? sn : done + 1;
                int total = next.optInt("total", planned);
                t.setTotal = Math.max(0, total);
                t.bodyweight = bw;
                String st = clip(next.optString("setType", ""), 16);
                t.setType = st.isEmpty() ? exSetType : st;
                String sd = clip(next.optString("side", ""), 2);
                t.side = sd.isEmpty() ? exSide : sd;
                return t;
            }
        }

        JSONObject last = ex.optJSONObject("lastSet");
        if (last != null) {
            double w = clampDouble(last.optDouble("weight", 0), 0, 500);
            int reps = clamp(last.optInt("reps", 0), 0, 100);
            if (reps > 0 && (w > 0 || bw)) {
                Target t = new Target();
                t.exerciseName = name;
                t.weight = w;
                t.reps = reps;
                t.rir = rirOf(last, "rir");
                t.setNumber = Math.max(1, done + 1);
                t.setTotal = planned;
                t.bodyweight = bw;
                t.setType = exSetType;
                t.side = exSide;
                return t;
            }
        }

        double w = clampDouble(ex.optDouble("weight", 0), 0, 500);
        int reps = clamp(ex.optInt("reps", 0), 0, 100);
        if (reps > 0 && (w > 0 || bw)) {
            Target t = new Target();
            t.exerciseName = name;
            t.weight = w;
            t.reps = reps;
            t.rir = rirOf(ex, "rir");
            t.setNumber = Math.max(1, done + 1);
            t.setTotal = planned;
            t.bodyweight = bw;
            t.setType = exSetType;
            t.side = exSide;
            return t;
        }
        return null;
    }

    /** Текущая цель из current, иначе первая валидная цель дня. */
    static Target currentTarget(JSONObject d) {
        CurrentInfo c = current(d);
        if (c.validTarget() && !c.exerciseName.isEmpty()) {
            Target t = new Target();
            t.exerciseName = c.exerciseName;
            t.weight = c.targetWeight;
            t.reps = c.targetReps;
            t.rir = c.targetRir;
            t.setNumber = c.setNumber;
            t.setTotal = c.setTotal;
            t.bodyweight = c.bodyweight;
            return t;
        }
        return nextTarget(d);
    }

    /** Первая валидная цель дня: isNext → первый незакрытый → любой с целью. */
    static Target nextTarget(JSONObject d) {
        JSONArray list = d == null ? null : d.optJSONArray("exercises");
        if (list == null) return null;
        for (int i = 0; i < list.length(); i++) {
            JSONObject ex = list.optJSONObject(i);
            if (ex == null || !ex.optBoolean("isNext", false)) continue;
            Target t = exerciseTarget(d, ex, i);
            if (t != null) return t;
        }
        for (int i = 0; i < list.length(); i++) {
            JSONObject ex = list.optJSONObject(i);
            if (ex == null) continue;
            int done = Math.max(0, ex.optInt("done", 0));
            int planned = Math.max(0, ex.optInt("planned", 0));
            if (planned <= 0 || done < planned) {
                Target t = exerciseTarget(d, ex, i);
                if (t != null) return t;
            }
        }
        for (int i = 0; i < list.length(); i++) {
            Target t = exerciseTarget(d, list.optJSONObject(i), i);
            if (t != null) return t;
        }
        return null;
    }

    /** Совместимость: старые вызовы без снапшота показывают метрику. */
    static String targetText(Target t) {
        if (t == null) return "";
        return formatSet(t.weight, t.reps, t.bodyweight);
    }

    /** Подзаголовок Quick Settings плитки: отдых / текущее упражнение / день плана. */
    public static String tileSubtitle(JSONObject d) {
        if (d == null) return "Начать тренировку";
        long now = System.currentTimeMillis();
        RestInfo rest = rest(d);
        if (rest.isActive(now)) {
            String s = rest.countUp
                    ? "Секундомер " + formatClock(rest.elapsedAt(now))
                    : "Отдых " + formatClock(rest.remainingSec(now));
            if (!rest.isRunning(now)) s += " · пауза";
            return s;
        }
        boolean live = d.optBoolean("live", false);
        if (live) {
            if (d.optBoolean("paused", false)) return "Пауза";
            CurrentInfo cur = current(d);
            String name = !cur.exerciseName.isEmpty() ? cur.exerciseName : stripMarkers(d.optString("title", ""));
            if (name.isEmpty()) name = "Тренировка";
            int done = Math.max(0, d.optInt("setsDone", 0));
            int planned = Math.max(0, d.optInt("setsPlanned", 0));
            String sets = planned > 0 ? (done + "/" + planned) : (done > 0 ? String.valueOf(done) : "");
            return sets.isEmpty() ? name : (name + " · " + sets);
        }
        int planDays = Math.max(0, d.optInt("planDays", 0));
        if (planDays > 0) {
            int dayIndex = Math.max(0, Math.min(planDays - 1, d.optInt("dayIndex", 0)));
            String label = stripDayPrefix(d.optString("dayLabel", ""));
            String s = "День " + (dayIndex + 1) + "/" + planDays;
            return label.isEmpty() ? s : (s + " · " + label);
        }
        String dayLabel = stripDayPrefix(d.optString("dayLabel", ""));
        if (!dayLabel.isEmpty()) return dayLabel;
        return "Начать тренировку";
    }

    static String stripDayPrefix(String label) {
        String s = label == null ? "" : label.trim();
        if (s.startsWith("День") || s.startsWith("день")) {
            return s.replaceFirst("^[Дд]ень\\s*\\d+(\\s*/\\s*\\d+)?\\s*[·:–—-]?\\s*", "").trim();
        }
        return s;
    }

    static String formatWeight(double w) {
        if (Double.isNaN(w) || Double.isInfinite(w) || w < 0) w = 0;
        double r = Math.round(w * 100.0) / 100.0;
        if (Math.abs(r - Math.rint(r)) < 0.0001) return String.valueOf((long) Math.rint(r));
        return String.valueOf(r);
    }

    static final double KG_PER_LB = 0.45359237;

    /**
     * Империальные единицы отображения из снапшота (`units == "imperial"`).
     * Только точное значение: старые/битые снапшоты без поля остаются метрикой.
     */
    static boolean isImperial(JSONObject snapshot) {
        if (snapshot == null) return false;
        try {
            return "imperial".equals(snapshot.optString("units", ""));
        } catch (Exception e) {
            return false;
        }
    }

    static double kgToLb(double kg) {
        return kg / KG_PER_LB;
    }

    static double lbToKg(double lb) {
        return lb * KG_PER_LB;
    }

    /** Вес в единицах снапшота: кг как есть, lb — с округлением до 0.1. */
    static double weightFor(JSONObject snapshot, double kg) {
        if (Double.isNaN(kg) || Double.isInfinite(kg)) return kg;
        if (!isImperial(snapshot)) return kg;
        return Math.round(kgToLb(kg) * 10.0) / 10.0;
    }

    /** Число веса без подписи единицы: «80» / «176.4». */
    static String formatWeightFor(JSONObject snapshot, double kg) {
        return formatWeight(weightFor(snapshot, kg));
    }

    static String formatSet(double weight, int reps) {
        return formatWeight(weight) + "×" + Math.max(0, reps);
    }

    static String formatSet(double weight, int reps, boolean bodyweight) {
        int r = Math.max(0, reps);
        if (bodyweight && weight <= 0) return "свой вес×" + r;
        return formatWeight(weight) + "×" + r;
    }

    /** Подход в единицах снапшота: «80×8» / «176.4×8» (вес в JSON остаётся кг). */
    static String formatSetFor(JSONObject snapshot, double weight, int reps) {
        return formatSetFor(snapshot, weight, reps, false);
    }

    static String formatSetFor(JSONObject snapshot, double weight, int reps, boolean bodyweight) {
        int r = Math.max(0, reps);
        if (bodyweight && weight <= 0) return "свой вес×" + r;
        return formatWeightFor(snapshot, weight) + "×" + r;
    }

    static String targetTextFor(JSONObject snapshot, Target t) {
        if (t == null) return "";
        return formatSetFor(snapshot, t.weight, t.reps, t.bodyweight);
    }

    /** Тоннаж с единицей: «1 240 кг» / «2 734 lb» (в JSON объём остаётся кг). */
    static String formatVolumeWithUnit(JSONObject snapshot, int volumeKg) {
        int v = Math.max(0, volumeKg);
        if (isImperial(snapshot)) {
            int lb = (int) Math.min(Integer.MAX_VALUE, Math.round(kgToLb(v)));
            return NutritionWidgetProvider.formatNum(lb) + " lb";
        }
        return NutritionWidgetProvider.formatNum(v) + " кг";
    }

    static String formatClock(int seconds) {
        int s = Math.max(0, seconds);
        int m = s / 60;
        int sec = s % 60;
        return (m < 10 ? "0" : "") + m + ":" + (sec < 10 ? "0" : "") + sec;
    }

    static String stripMarkers(String title) {
        String t = title == null ? "" : title.trim();
        while (t.startsWith("● ") || t.startsWith("✓ ")) {
            t = t.substring(2).trim();
        }
        return t;
    }

    static String joinNonEmpty(String sep, String... parts) {
        StringBuilder sb = new StringBuilder();
        if (parts != null) {
            for (String p : parts) {
                if (p == null) continue;
                String s = p.trim();
                if (s.isEmpty()) continue;
                if (sb.length() > 0) sb.append(sep);
                sb.append(s);
            }
        }
        return sb.toString();
    }

    static String clip(String value, int max) {
        if (value == null) return "";
        String v = value.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    static int clamp(int value, int min, int max) {
        if (value < min) return min;
        if (value > max) return max;
        return value;
    }

    static double clampDouble(double value, double min, double max) {
        if (Double.isNaN(value) || Double.isInfinite(value)) return min;
        if (value < min) return min;
        if (value > max) return max;
        return value;
    }

    static Integer rirOf(JSONObject o, String key) {
        if (o == null || !o.has(key) || o.isNull(key)) return null;
        double v = o.optDouble(key, Double.NaN);
        if (Double.isNaN(v) || Double.isInfinite(v)) return null;
        return clamp((int) Math.round(v), 0, 10);
    }

    private static Integer optIntObj(JSONObject o, String key) {
        if (o == null || !o.has(key) || o.isNull(key)) return null;
        try {
            return o.optInt(key, 0);
        } catch (Exception e) {
            return null;
        }
    }

    private static Double optDoubleObj(JSONObject o, String key) {
        if (o == null || !o.has(key) || o.isNull(key)) return null;
        double v = o.optDouble(key, Double.NaN);
        if (Double.isNaN(v) || Double.isInfinite(v)) return null;
        return v;
    }
}
