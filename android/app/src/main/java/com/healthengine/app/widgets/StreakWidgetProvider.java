package com.healthengine.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.widget.RemoteViews;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

/**
 * Homescreen-виджет «Серия» (W3, 2×2).
 *
 * Читает `summary_json`: большая серия (`streakWeeks`), цель недели
 * (`goalSessionsPerWeek`) и прогресс текущей недели (сумма `days` пн–вс по
 * локальной дате), дни отдыха/тренировок и 8 недельных точек (`weeks`/`days`).
 * Без цели прогресс-полоса остаётся пустой (0 из max=1), а не рисует выдуманную
 * цель; без `days` — пустое состояние «Пока нет данных — запишите тренировку».
 */
public class StreakWidgetProvider extends AppWidgetProvider {

    /** PendingIntent requestCode (вне диапазона существующих 11–86). */
    private static final int PI_OPEN = 151;

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if (mgr == null) return;
            ComponentName cn = new ComponentName(context, StreakWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                try {
                    mgr.updateAppWidget(id, build(context, id));
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    static RemoteViews build(Context context, int widgetId) {
        String theme = SummaryWidgetProvider.getTheme(context, widgetId);
        boolean light = WidgetStyle.isLightEffective(context, theme);
        // На API 26–30 RemoteViews не умеет setProgressTintList: для светлой темы
        // берём layout-копию с @color/widget_light_* (ID те же, applyThemed совместим).
        int layoutRes = light && Build.VERSION.SDK_INT < 31
                ? R.layout.widget_summary_streak_light
                : R.layout.widget_summary_streak;
        RemoteViews v = new RemoteViews(context.getPackageName(), layoutRes);
        try {
            bind(context, v, widgetId);
        } catch (Exception ignored) {
            try {
                bindEmpty(context, v, light);
            } catch (Exception ignored2) {}
        }
        return WidgetStyle.applyThemed(context, v, R.id.w_stk_root, theme, "streak");
    }

    private static void bind(Context context, RemoteViews v, int widgetId) {
        SummaryWidgetProvider.SummaryModel m = SummaryWidgetProvider.parse(context);
        String theme = SummaryWidgetProvider.getTheme(context, widgetId);
        boolean light = WidgetStyle.isLightEffective(context, theme);
        // Тап — «Итоги» за текущую неделю (там регулярность/серия и дни).
        v.setOnClickPendingIntent(R.id.w_stk_root,
                TrainingWidgetProvider.openAppSummary(context, SummaryWidgetProvider.PERIOD_WEEK,
                        TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId)));

        if (!m.hasDays) {
            bindEmpty(context, v, light);
            v.setContentDescription(R.id.w_stk_root,
                    SummaryWidgetProvider.withUpdated(context, m, context.getString(R.string.widget_summary_empty)));
            return;
        }

        LocalDate today = LocalDate.now();
        LocalDate monday = SummaryWidgetProvider.mondayOf(today);
        int weekSessions = weekSessions(m, monday);
        int goal = m.hasGoal ? Math.max(0, m.goalSessions) : 0;

        String streakText;
        int streakColor;
        if (m.hasStreak) {
            if (m.streakWeeks > 0) {
                streakText = context.getString(R.string.widget_summary_streak_fmt, m.streakWeeks);
                streakColor = R.color.widget_accent;
            } else {
                streakText = context.getString(R.string.widget_summary_streak_zero);
                streakColor = R.color.widget_text_strong;
            }
        } else {
            streakText = context.getString(R.string.widget_summary_empty_short);
            streakColor = R.color.widget_text_strong;
        }
        v.setTextViewText(R.id.w_stk_streak, streakText);
        v.setTextColor(R.id.w_stk_streak, WidgetStyle.resolveToken(context, light, streakColor));

        // max = max(1, goal), progress = min(goal, weekSessions) — без цели полоса пустая.
        int max = Math.max(1, goal);
        int progress = Math.min(goal, Math.max(0, weekSessions));
        v.setProgressBar(R.id.w_stk_progress, max, progress, false);

        String goalText;
        if (goal > 0) {
            goalText = context.getString(R.string.widget_summary_streak_goal_fmt, weekSessions, goal);
        } else {
            goalText = context.getString(R.string.widget_summary_streak_goal_plain, weekSessions);
        }
        v.setTextViewText(R.id.w_stk_goal, goalText);

        String weekText;
        if (m.hasRestDays) {
            weekText = context.getString(R.string.widget_summary_streak_week_fmt,
                    weekSessions, m.restDaysThisWeek);
        } else {
            weekText = context.getString(R.string.widget_summary_streak_week_plain, weekSessions);
        }
        v.setTextViewText(R.id.w_stk_week, weekText);

        Map<LocalDate, Integer> fromWeeks = weeklySessionsFromWeeks(m.raw);
        Map<LocalDate, Integer> fromDays = weeklySessionsFromDays(m.days);
        for (int i = 0; i < 8; i++) {
            LocalDate weekStart = monday.minusWeeks(7 - i);
            Integer sessionsObj = fromWeeks.get(weekStart);
            if (sessionsObj == null) sessionsObj = fromDays.get(weekStart);
            int sessions = sessionsObj == null ? 0 : Math.max(0, sessionsObj);
            int id = weekDotId(i);
            boolean active = sessions > 0;
            v.setTextColor(id, WidgetStyle.resolveToken(context, light,
                    active ? R.color.widget_accent : R.color.widget_muted));
            String cd = active
                    ? context.getString(R.string.widget_summary_streak_dot_cd, i + 1, sessions)
                    : context.getString(R.string.widget_summary_streak_dot_empty_cd, i + 1);
            v.setContentDescription(id, cd);
        }

        v.setContentDescription(R.id.w_stk_root, SummaryWidgetProvider.withUpdated(context, m,
                context.getString(R.string.widget_summary_streak_root_cd, streakText, goalText)));
    }

    private static void bindEmpty(Context context, RemoteViews v, boolean light) {
        v.setTextViewText(R.id.w_stk_streak, context.getString(R.string.widget_summary_empty_short));
        v.setTextColor(R.id.w_stk_streak, WidgetStyle.resolveToken(context, light, R.color.widget_muted));
        v.setTextViewText(R.id.w_stk_goal, context.getString(R.string.widget_summary_empty_hint));
        v.setTextViewText(R.id.w_stk_week, "");
        v.setProgressBar(R.id.w_stk_progress, 1, 0, false);
        for (int i = 0; i < 8; i++) {
            int id = weekDotId(i);
            v.setTextColor(id, WidgetStyle.resolveToken(context, light, R.color.widget_muted));
            v.setContentDescription(id, context.getString(R.string.widget_summary_empty_short));
        }
        v.setContentDescription(R.id.w_stk_root, context.getString(R.string.widget_summary_empty));
    }

    /** Тренировки текущей недели (пн–вс) — строго по `days`. */
    static int weekSessions(SummaryWidgetProvider.SummaryModel m, LocalDate monday) {
        if (m == null || monday == null) return 0;
        LocalDate end = monday.plusDays(6);
        int total = 0;
        for (SummaryWidgetProvider.DayAgg d : m.days.values()) {
            if (d.date.isBefore(monday) || d.date.isAfter(end)) continue;
            total += d.sessions;
        }
        return total;
    }

    private static Map<LocalDate, Integer> weeklySessionsFromDays(
            Map<LocalDate, SummaryWidgetProvider.DayAgg> days) {
        Map<LocalDate, Integer> out = new HashMap<>();
        if (days == null) return out;
        for (SummaryWidgetProvider.DayAgg d : days.values()) {
            if (d.sessions <= 0) continue;
            LocalDate mon = SummaryWidgetProvider.mondayOf(d.date);
            if (mon == null) continue;
            Integer prev = out.get(mon);
            out.put(mon, (prev == null ? 0 : prev) + d.sessions);
        }
        return out;
    }

    private static Map<LocalDate, Integer> weeklySessionsFromWeeks(JSONObject raw) {
        Map<LocalDate, Integer> out = new HashMap<>();
        if (raw == null) return out;
        JSONArray weeks = raw.optJSONArray("weeks");
        if (weeks == null) return out;
        for (int i = 0; i < weeks.length(); i++) {
            JSONObject o = weeks.optJSONObject(i);
            if (o == null) continue;
            LocalDate start = SummaryWidgetProvider.isoDate(SummaryWidgetProvider.str(o, "start"));
            if (start == null) continue;
            LocalDate mon = SummaryWidgetProvider.mondayOf(start);
            if (mon == null) continue;
            int sessions = SummaryWidgetProvider.nonNegInt(o, "sessions");
            Integer prev = out.get(mon);
            if (prev == null || sessions > prev) out.put(mon, sessions);
        }
        return out;
    }

    private static int weekDotId(int i) {
        switch (i) {
            case 0: return R.id.w_stk_w0;
            case 1: return R.id.w_stk_w1;
            case 2: return R.id.w_stk_w2;
            case 3: return R.id.w_stk_w3;
            case 4: return R.id.w_stk_w4;
            case 5: return R.id.w_stk_w5;
            case 6: return R.id.w_stk_w6;
            default: return R.id.w_stk_w7;
        }
    }
}
