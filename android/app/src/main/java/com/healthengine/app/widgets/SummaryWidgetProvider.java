package com.healthengine.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Homescreen-виджет «Итоги» (W2, 4×2).
 *
 * Читает общий снапшот `summary_json` (ключ SharedPreferences `he_widgets`) и
 * сам агрегирует `days` под выбранные на экземпляре метрику и период:
 * `summary_metric_<widgetId>` ∈ sessions|volume|sets (по умолчанию sessions),
 * `summary_period_<widgetId>` ∈ week|7d|month|30d|90d (по умолчанию week).
 * Ничего не пересчитывает (eRM/серия/рекорд недели приходят готовыми из JS),
 * отсутствующие поля не превращает в выдуманные нули: нет `days` — пустое
 * состояние «Пока нет данных — запишите тренировку».
 */
public class SummaryWidgetProvider extends AppWidgetProvider {

    /** Ключ SharedPreferences("he_widgets") со сводкой (дублирует WidgetStore.KEY_SUMMARY). */
    public static final String KEY_SUMMARY = "summary_json";

    public static final String METRIC_SESSIONS = "sessions";
    public static final String METRIC_VOLUME = "volume";
    public static final String METRIC_SETS = "sets";

    public static final String PERIOD_WEEK = "week";
    public static final String PERIOD_7D = "7d";
    public static final String PERIOD_MONTH = "month";
    public static final String PERIOD_30D = "30d";
    public static final String PERIOD_90D = "90d";

    public static final String THEME_SYSTEM = "system";
    public static final String THEME_DARK = "dark";
    public static final String THEME_LIGHT = "light";

    /** Per-widget настройки экземпляра (ключи с префиксом, как у питания/календаря). */
    public static final String KEY_METRIC_PREFIX = "summary_metric_";
    public static final String KEY_PERIOD_PREFIX = "summary_period_";
    /** Тема экземпляра W2–W4: system|dark|light (по умолчанию system). */
    public static final String KEY_THEME_PREFIX = "summary_theme_";

    /** PendingIntent requestCode (вне диапазона существующих 11–86). */
    private static final int PI_OPEN = 150;

    static final class DayAgg {
        final LocalDate date;
        int sessions;
        int sets;
        double volumeKg;

        DayAgg(LocalDate date) {
            this.date = date;
        }
    }

    static final class Totals {
        double sessions;
        double sets;
        double volumeKg;
    }

    static final class SummaryModel {
        JSONObject raw = new JSONObject();
        /** Время последнего JS-синка (мс epoch); 0 — не передали. */
        long updatedAt;
        boolean hasDays;
        LocalDate lastDate;
        final Map<LocalDate, DayAgg> days = new LinkedHashMap<>();
        boolean hasGoal;
        int goalSessions;
        boolean hasStreak;
        int streakWeeks;
        boolean hasRestDays;
        int restDaysThisWeek;
        /** Единицы профиля из снапшота: true — imperial (числа по-прежнему кг). */
        boolean imperial;
    }

    static final class Window {
        LocalDate curStart;
        LocalDate curEnd;
        LocalDate prevStart;
        LocalDate prevEnd;
        boolean hasPrev;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if (mgr == null) return;
            ComponentName cn = new ComponentName(context, SummaryWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                try {
                    mgr.updateAppWidget(id, build(context, id));
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    static RemoteViews build(Context context, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_summary);
        String theme = getTheme(context, widgetId);
        boolean light = WidgetStyle.isLightEffective(context, theme);
        try {
            bind(context, v, widgetId);
        } catch (Exception ignored) {
            // Битый/неполный снапшот не должен ронять лончер — честное пустое состояние.
            try {
                bindEmpty(context, v, light);
            } catch (Exception ignored2) {}
        }
        return WidgetStyle.applyThemed(context, v, R.id.w_sum_root, theme, "summary");
    }

    private static void bind(Context context, RemoteViews v, int widgetId) {
        SummaryModel m = parse(context);
        String metric = getMetric(context, widgetId);
        String period = getPeriod(context, widgetId);
        String theme = getTheme(context, widgetId);
        boolean light = WidgetStyle.isLightEffective(context, theme);
        LocalDate today = LocalDate.now();
        LocalDate monday = mondayOf(today);

        v.setOnClickPendingIntent(R.id.w_sum_root,
                TrainingWidgetProvider.openAppSummary(context, period,
                        TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)));
        v.setTextViewText(R.id.w_sum_today,
                context.getString(R.string.widget_summary_today_marker,
                        weekdayShort(context, today.getDayOfWeek().getValue())));

        String periodLabel = periodLabel(context, period);
        String metricWord = metricWord(context, metric);
        v.setTextViewText(R.id.w_sum_period,
                context.getString(R.string.widget_summary_period_caption, periodLabel, metricWord));

        // Полоса 7 дней (Пн–Вс текущей локальной недели): тренировка — акцент,
        // сегодня — отдельный id w_sum_today + подложка-чип, пусто — muted.
        for (int i = 0; i < 7; i++) {
            int id = dayStripId(i);
            LocalDate day = monday.plusDays(i);
            DayAgg agg = m.days.get(day);
            boolean trained = agg != null && agg.sessions > 0;
            int colorRes;
            if (trained) colorRes = R.color.widget_accent;
            else if (day.equals(today)) colorRes = R.color.widget_text_strong;
            else colorRes = R.color.widget_muted;
            v.setTextColor(id, WidgetStyle.resolveToken(context, light, colorRes));
            v.setContentDescription(id, context.getString(R.string.widget_summary_day_cd,
                    weekdayShort(context, i + 1),
                    context.getString(trained
                            ? R.string.widget_summary_trained_word
                            : R.string.widget_summary_no_training_word)));
            if (day.equals(today)) {
                try {
                    v.setInt(id, "setBackgroundResource",
                            light ? R.drawable.widget_chip_light : R.drawable.widget_chip);
                } catch (Exception ignored) {}
            }
        }

        if (!m.hasDays) {
            bindEmpty(context, v, light);
            v.setContentDescription(R.id.w_sum_root,
                    withUpdated(context, m, context.getString(R.string.widget_summary_empty)));
            return;
        }

        Window win = windowFor(period, today, m.lastDate);
        Totals cur = sum(m, win.curStart, win.curEnd);
        Totals prev = win.hasPrev ? sum(m, win.prevStart, win.prevEnd) : new Totals();
        double curVal = metricValue(cur, metric);
        double prevVal = win.hasPrev ? metricValue(prev, metric) : 0.0;

        String valueText = metricValueText(context, metric, period, curVal, m.goalSessions, m.imperial);
        v.setTextViewText(R.id.w_sum_value, valueText);
        v.setTextColor(R.id.w_sum_value,
                WidgetStyle.resolveToken(context, light, R.color.widget_text_strong));

        String delta = deltaText(context, curVal, prevVal, win.hasPrev);
        v.setTextViewText(R.id.w_sum_sub, delta);
        int deltaColor = R.color.widget_muted;
        if (win.hasPrev && prevVal > 0.0) {
            if (curVal > prevVal) deltaColor = R.color.widget_accent;
            else if (curVal < prevVal) deltaColor = R.color.widget_danger;
        }
        v.setTextColor(R.id.w_sum_sub, WidgetStyle.resolveToken(context, light, deltaColor));

        if (m.hasStreak && m.streakWeeks > 0) {
            v.setViewVisibility(R.id.w_sum_streak, View.VISIBLE);
            v.setTextViewText(R.id.w_sum_streak,
                    context.getString(R.string.widget_summary_streak_fmt, m.streakWeeks));
        } else {
            v.setViewVisibility(R.id.w_sum_streak, View.GONE);
        }

        String prText = weekPrText(context, m.raw);
        boolean hasPr = !prText.isEmpty();
        if (!hasPr) prText = context.getString(R.string.widget_summary_no_pr);
        v.setTextViewText(R.id.w_sum_pr, prText);
        v.setTextColor(R.id.w_sum_pr,
                WidgetStyle.resolveToken(context, light, hasPr ? R.color.widget_text : R.color.widget_muted));

        v.setContentDescription(R.id.w_sum_root, withUpdated(context, m, context.getString(R.string.widget_summary_cd,
                periodLabel, metricWord, valueText, delta, prText)));
    }

    private static void bindEmpty(Context context, RemoteViews v, boolean light) {
        String dash = context.getString(R.string.widget_summary_dash);
        v.setTextViewText(R.id.w_sum_value, dash);
        v.setTextColor(R.id.w_sum_value, WidgetStyle.resolveToken(context, light, R.color.widget_muted));
        v.setTextViewText(R.id.w_sum_sub, context.getString(R.string.widget_summary_empty));
        v.setTextColor(R.id.w_sum_sub, WidgetStyle.resolveToken(context, light, R.color.widget_muted));
        v.setViewVisibility(R.id.w_sum_streak, View.GONE);
        v.setTextViewText(R.id.w_sum_pr, context.getString(R.string.widget_summary_no_pr));
        v.setTextColor(R.id.w_sum_pr, WidgetStyle.resolveToken(context, light, R.color.widget_muted));
        v.setContentDescription(R.id.w_sum_root, context.getString(R.string.widget_summary_empty));
        for (int i = 0; i < 7; i++) {
            try {
                v.setTextColor(dayStripId(i),
                        WidgetStyle.resolveToken(context, light, R.color.widget_muted));
            } catch (Exception ignored) {}
        }
    }

    // ---- Модель и агрегация (package-private: используют «Серия», «Рекорд», конфиг) ----

    static SummaryModel parse(Context context) {
        SummaryModel m = new SummaryModel();
        JSONObject raw;
        try {
            raw = WidgetStore.getJson(context, KEY_SUMMARY);
        } catch (Exception e) {
            raw = new JSONObject();
        }
        if (raw == null) raw = new JSONObject();
        m.raw = raw;
        m.updatedAt = Math.max(0L, raw.optLong("updatedAt", 0L));
        m.imperial = "imperial".equals(str(raw, "units"));

        JSONArray days = raw.optJSONArray("days");
        boolean anyActivity = false;
        if (days != null) {
            for (int i = 0; i < days.length(); i++) {
                JSONObject o;
                try {
                    o = days.optJSONObject(i);
                } catch (Exception e) {
                    o = null;
                }
                if (o == null) continue;
                LocalDate date = isoDate(str(o, "date"));
                if (date == null) continue;
                DayAgg agg = m.days.get(date);
                if (agg == null) {
                    agg = new DayAgg(date);
                    m.days.put(date, agg);
                }
                int dSessions = nonNegInt(o, "sessions");
                int dSets = nonNegInt(o, "sets");
                double dVolume = nonNegDouble(o, "volumeKg");
                agg.sessions += dSessions;
                agg.sets += dSets;
                agg.volumeKg += dVolume;
                if (dSessions > 0 || dSets > 0 || dVolume > 0.0) anyActivity = true;
            }
        }
        // 90 нулевых дней — это не «есть данные»: пустая история обязана давать
        // честное «Пока нет данных — запишите тренировку», а не 0/цель и 0 нед.
        m.hasDays = !m.days.isEmpty() && anyActivity;
        LocalDate max = null;
        for (LocalDate d : m.days.keySet()) {
            if (max == null || d.isAfter(max)) max = d;
        }
        m.lastDate = max;
        m.hasGoal = raw.has("goalSessionsPerWeek") && !raw.isNull("goalSessionsPerWeek");
        m.goalSessions = clamp(nonNegInt(raw, "goalSessionsPerWeek"), 0, 21);
        m.hasStreak = raw.has("streakWeeks") && !raw.isNull("streakWeeks");
        m.streakWeeks = clamp(nonNegInt(raw, "streakWeeks"), 0, 100000);
        m.hasRestDays = raw.has("restDaysThisWeek") && !raw.isNull("restDaysThisWeek");
        m.restDaysThisWeek = clamp(nonNegInt(raw, "restDaysThisWeek"), 0, 7);
        return m;
    }

    /**
     * Свежесть снапшота для accessibility: «обновлено 10:42» (локальное время).
     * Пусто без корректного `updatedAt` — старый мост/снапшот не притворяется свежим.
     */
    static String updatedSuffix(Context context, SummaryModel m) {
        if (context == null || m == null || m.updatedAt <= 0L) return "";
        try {
            String hm = new java.text.SimpleDateFormat("HH:mm", Locale.getDefault())
                    .format(new java.util.Date(m.updatedAt));
            return context.getString(R.string.widget_summary_updated_fmt, hm);
        } catch (Exception e) {
            return "";
        }
    }

    static String withUpdated(Context context, SummaryModel m, String base) {
        String b = base == null ? "" : base;
        String s = updatedSuffix(context, m);
        if (s.isEmpty()) return b;
        return b.isEmpty() ? s : b + " · " + s;
    }

    static Window windowFor(String period, LocalDate today, LocalDate lastDate) {
        Window w = new Window();
        LocalDate t = today == null ? LocalDate.now() : today;
        String p = normalizePeriod(period);
        if (PERIOD_7D.equals(p)) {
            w.curStart = t.minusDays(6);
            w.curEnd = t;
            w.prevStart = t.minusDays(13);
            w.prevEnd = t.minusDays(7);
            w.hasPrev = true;
        } else if (PERIOD_MONTH.equals(p)) {
            // Календарный месяц текущей даты, а не последней записи в снапшоте:
            // иначе без открытия приложения с прошлого месяца «Месяц» показывал
            // бы прошлый месяц под текущей подписью.
            w.curStart = t.withDayOfMonth(1);
            w.curEnd = w.curStart.plusMonths(1).minusDays(1);
            w.prevEnd = w.curStart.minusDays(1);
            w.prevStart = w.prevEnd.withDayOfMonth(1);
            w.hasPrev = true;
        } else if (PERIOD_30D.equals(p)) {
            w.curStart = t.minusDays(29);
            w.curEnd = t;
            w.prevStart = t.minusDays(59);
            w.prevEnd = t.minusDays(30);
            w.hasPrev = true;
        } else if (PERIOD_90D.equals(p)) {
            w.curStart = t.minusDays(89);
            w.curEnd = t;
            w.hasPrev = false;
        } else {
            LocalDate monday = mondayOf(t);
            w.curStart = monday;
            w.curEnd = monday.plusDays(6);
            w.prevStart = monday.minusDays(7);
            w.prevEnd = monday.minusDays(1);
            w.hasPrev = true;
        }
        return w;
    }

    static Totals sum(SummaryModel m, LocalDate start, LocalDate end) {
        Totals t = new Totals();
        if (m == null || start == null || end == null) return t;
        for (DayAgg d : m.days.values()) {
            if (d.date.isBefore(start) || d.date.isAfter(end)) continue;
            t.sessions += d.sessions;
            t.sets += d.sets;
            t.volumeKg += d.volumeKg;
        }
        return t;
    }

    static double metricValue(Totals t, String metric) {
        if (t == null) return 0.0;
        if (METRIC_VOLUME.equals(metric)) return t.volumeKg;
        if (METRIC_SETS.equals(metric)) return t.sets;
        return t.sessions;
    }

    static String metricValueText(Context ctx, String metric, String period, double value, int goal) {
        return metricValueText(ctx, metric, period, value, goal, false);
    }

    static String metricValueText(Context ctx, String metric, String period, double value, int goal,
                                  boolean imperial) {
        if (METRIC_VOLUME.equals(metric)) return formatVolume(ctx, value, imperial);
        int n = (int) Math.round(Math.max(0.0, value));
        if (METRIC_SETS.equals(metric)) return NutritionWidgetProvider.formatNum(n);
        // Недельная цель показывается только у недельных окон; за месяц 12/4 вводило бы в заблуждение.
        boolean weekly = PERIOD_WEEK.equals(normalizePeriod(period)) || PERIOD_7D.equals(normalizePeriod(period));
        if (weekly && goal > 0) {
            return ctx.getString(R.string.widget_summary_sessions_goal, n, goal);
        }
        return String.valueOf(n);
    }

    /** 850 -> «850 кг», 12400 -> «12.4 т» (как в дневнике/итогах). */
    static String formatVolume(Context ctx, double kg) {
        return formatVolume(ctx, kg, false);
    }

    /** Тоннаж в единицах профиля: метрика — кг/т, imperial — «27 337 lb». */
    static String formatVolume(Context ctx, double kg, boolean imperial) {
        double v = kg;
        if (Double.isNaN(v) || Double.isInfinite(v) || v < 0.0) v = 0.0;
        if (imperial) {
            long lb = Math.round(WorkoutSnapshot.kgToLb(v));
            int whole = (int) Math.min(Integer.MAX_VALUE, Math.max(0L, lb));
            return ctx.getString(R.string.widget_summary_volume_lb,
                    NutritionWidgetProvider.formatNum(whole));
        }
        if (v >= 1000.0) {
            double tons = Math.round(v / 100.0) / 10.0;
            String num = String.format(Locale.US, "%.1f", tons);
            return ctx.getString(R.string.widget_summary_volume_t, num);
        }
        int whole = (int) Math.round(v);
        return ctx.getString(R.string.widget_summary_volume_kg,
                NutritionWidgetProvider.formatNum(whole));
    }

    static String deltaText(Context ctx, double cur, double prev, boolean hasPrev) {
        if (!hasPrev) return ctx.getString(R.string.widget_summary_delta_no_base);
        if (prev <= 0.0) {
            if (cur <= 0.0) return ctx.getString(R.string.widget_summary_delta_no_data);
            return ctx.getString(R.string.widget_summary_delta_no_base);
        }
        long pct = Math.round(((cur - prev) / prev) * 100.0);
        pct = Math.max(-999, Math.min(999, pct));
        if (pct == 0) return ctx.getString(R.string.widget_summary_delta_same);
        if (pct > 0) return ctx.getString(R.string.widget_summary_delta_up, pct);
        return ctx.getString(R.string.widget_summary_delta_down, Math.abs(pct));
    }

    static String weekPrText(Context context, JSONObject raw) {
        if (context == null || raw == null) return "";
        JSONObject pr = raw.optJSONObject("weekPr");
        if (pr == null) return "";
        String exercise = clip(str(pr, "exercise"), 60);
        String text = clip(str(pr, "text"), 100);
        if (!text.isEmpty() && !exercise.isEmpty()) {
            return context.getString(R.string.widget_summary_pr_named, exercise, text);
        }
        if (!text.isEmpty()) return context.getString(R.string.widget_summary_pr_text, text);
        if (!exercise.isEmpty()) return context.getString(R.string.widget_summary_pr_text, exercise);
        return "";
    }

    // ---- Per-widget настройки (summary_metric_<widgetId>, summary_period_<widgetId>) ----

    public static String normalizeMetric(String value) {
        if (METRIC_VOLUME.equals(value) || METRIC_SETS.equals(value)) return value;
        return METRIC_SESSIONS;
    }

    public static String normalizePeriod(String value) {
        if (PERIOD_7D.equals(value) || PERIOD_MONTH.equals(value)
                || PERIOD_30D.equals(value) || PERIOD_90D.equals(value)) {
            return value;
        }
        return PERIOD_WEEK;
    }

    public static String getMetric(Context ctx, int widgetId) {
        try {
            return normalizeMetric(WidgetStore.prefs(ctx)
                    .getString(KEY_METRIC_PREFIX + widgetId, METRIC_SESSIONS));
        } catch (Exception e) {
            return METRIC_SESSIONS;
        }
    }

    public static void setMetric(Context ctx, int widgetId, String metric) {
        try {
            WidgetStore.prefs(ctx).edit()
                    .putString(KEY_METRIC_PREFIX + widgetId, normalizeMetric(metric)).apply();
        } catch (Exception ignored) {}
    }

    public static String getPeriod(Context ctx, int widgetId) {
        try {
            return normalizePeriod(WidgetStore.prefs(ctx)
                    .getString(KEY_PERIOD_PREFIX + widgetId, PERIOD_WEEK));
        } catch (Exception e) {
            return PERIOD_WEEK;
        }
    }

    public static void setPeriod(Context ctx, int widgetId, String period) {
        try {
            WidgetStore.prefs(ctx).edit()
                    .putString(KEY_PERIOD_PREFIX + widgetId, normalizePeriod(period)).apply();
        } catch (Exception ignored) {}
    }

    public static String normalizeTheme(String theme) {
        if (THEME_DARK.equals(theme) || THEME_LIGHT.equals(theme)) return theme;
        return THEME_SYSTEM;
    }

    public static String getTheme(Context ctx, int widgetId) {
        try {
            return normalizeTheme(WidgetStore.prefs(ctx)
                    .getString(KEY_THEME_PREFIX + widgetId, THEME_SYSTEM));
        } catch (Exception e) {
            return THEME_SYSTEM;
        }
    }

    public static void setTheme(Context ctx, int widgetId, String theme) {
        try {
            WidgetStore.prefs(ctx).edit()
                    .putString(KEY_THEME_PREFIX + widgetId, normalizeTheme(theme)).apply();
        } catch (Exception ignored) {}
    }

    // ---- Форматтеры и безопасные чтения JSON ----

    static LocalDate mondayOf(LocalDate date) {
        if (date == null) return null;
        int shift = date.getDayOfWeek().getValue() - 1;
        return date.minusDays(shift);
    }

    static LocalDate isoDate(String value) {
        if (value == null) return null;
        String v = value.trim();
        if (v.length() < 10) return null;
        try {
            return LocalDate.parse(v.substring(0, 10));
        } catch (Exception e) {
            return null;
        }
    }

    static String periodLabel(Context ctx, String period) {
        String p = normalizePeriod(period);
        int res = R.string.widget_summary_period_week;
        if (PERIOD_7D.equals(p)) res = R.string.widget_summary_period_7d;
        else if (PERIOD_MONTH.equals(p)) res = R.string.widget_summary_period_month;
        else if (PERIOD_30D.equals(p)) res = R.string.widget_summary_period_30d;
        else if (PERIOD_90D.equals(p)) res = R.string.widget_summary_period_90d;
        return ctx.getString(res);
    }

    static String metricWord(Context ctx, String metric) {
        String m = normalizeMetric(metric);
        int res = R.string.widget_summary_unit_sessions;
        if (METRIC_VOLUME.equals(m)) res = R.string.widget_summary_unit_volume;
        else if (METRIC_SETS.equals(m)) res = R.string.widget_summary_unit_sets;
        return ctx.getString(res);
    }

    static String weekdayShort(Context ctx, int isoDayOfWeek) {
        int res;
        switch (isoDayOfWeek) {
            case 1: res = R.string.widget_summary_wd_mon; break;
            case 2: res = R.string.widget_summary_wd_tue; break;
            case 3: res = R.string.widget_summary_wd_wed; break;
            case 4: res = R.string.widget_summary_wd_thu; break;
            case 5: res = R.string.widget_summary_wd_fri; break;
            case 6: res = R.string.widget_summary_wd_sat; break;
            default: res = R.string.widget_summary_wd_sun; break;
        }
        try {
            return ctx.getString(res);
        } catch (Exception e) {
            return "";
        }
    }

    private static int dayStripId(int i) {
        switch (i) {
            case 0: return R.id.w_sum_d0;
            case 1: return R.id.w_sum_d1;
            case 2: return R.id.w_sum_d2;
            case 3: return R.id.w_sum_d3;
            case 4: return R.id.w_sum_d4;
            case 5: return R.id.w_sum_d5;
            default: return R.id.w_sum_d6;
        }
    }

    static String str(JSONObject o, String key) {
        if (o == null || key == null) return "";
        try {
            if (!o.has(key) || o.isNull(key)) return "";
            String s = o.optString(key, "");
            return s == null ? "" : s.trim();
        } catch (Exception e) {
            return "";
        }
    }

    static int nonNegInt(JSONObject o, String key) {
        if (o == null || key == null || !o.has(key) || o.isNull(key)) return 0;
        try {
            double d = o.optDouble(key, 0.0);
            if (Double.isNaN(d) || Double.isInfinite(d) || d <= 0.0) return 0;
            return (int) Math.round(Math.min(d, 1000000000.0));
        } catch (Exception e) {
            return 0;
        }
    }

    static double nonNegDouble(JSONObject o, String key) {
        if (o == null || key == null || !o.has(key) || o.isNull(key)) return 0.0;
        try {
            double d = o.optDouble(key, 0.0);
            if (Double.isNaN(d) || Double.isInfinite(d) || d <= 0.0) return 0.0;
            return Math.min(d, 1.0e12);
        } catch (Exception e) {
            return 0.0;
        }
    }

    static Double finiteDouble(JSONObject o, String key) {
        if (o == null || key == null || !o.has(key) || o.isNull(key)) return null;
        try {
            double d = o.optDouble(key, Double.NaN);
            if (Double.isNaN(d) || Double.isInfinite(d)) return null;
            return d;
        } catch (Exception e) {
            return null;
        }
    }

    static String clip(String value, int max) {
        if (value == null) return "";
        String v = value.trim();
        return v.length() > max ? v.substring(0, max) : v;
    }

    static int clamp(int value, int min, int max) {
        if (value < min) return min;
        return Math.min(value, max);
    }
}
