package com.healthengine.app.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.widget.RemoteViews;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

/**
 * Homescreen-виджет «Рекорд» (W4, 2×2).
 *
 * Показывает выбранное упражнение из `summary_json.exercises`: лучший e1RM,
 * лучший подход, последнюю тренировку и дельту за 4 недели. Упражнение
 * хранится per-widget в `summary_exercise_<widgetId>`; если оно не выбрано или
 * пропало из снапшота — берётся первый из `exerciseOrder`, иначе первый ключ
 * `exercises`, иначе пустое состояние «Пока нет данных — запишите тренировку».
 */
public class RecordWidgetProvider extends AppWidgetProvider {

    /** Per-widget выбранное упражнение (ключ с префиксом, как у питания/календаря). */
    public static final String KEY_EXERCISE_PREFIX = "summary_exercise_";

    /** PendingIntent requestCode (вне диапазона существующих 11–86). */
    private static final int PI_OPEN = 152;

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if (mgr == null) return;
            ComponentName cn = new ComponentName(context, RecordWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                try {
                    mgr.updateAppWidget(id, build(context, id));
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    static RemoteViews build(Context context, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_summary_record);
        String theme = SummaryWidgetProvider.getTheme(context, widgetId);
        boolean light = WidgetStyle.isLightEffective(context, theme);
        try {
            bind(context, v, widgetId);
        } catch (Exception ignored) {
            try {
                bindEmpty(context, v, light);
            } catch (Exception ignored2) {}
        }
        return WidgetStyle.applyThemed(context, v, R.id.w_rec_root, theme, "record");
    }

    private static void bind(Context context, RemoteViews v, int widgetId) {
        SummaryWidgetProvider.SummaryModel m = SummaryWidgetProvider.parse(context);
        String theme = SummaryWidgetProvider.getTheme(context, widgetId);
        boolean light = WidgetStyle.isLightEffective(context, theme);
        String name = resolveExercise(context, m, widgetId);
        // Тап — лист упражнения в дневнике (W4); пустое имя → просто «Итоги».
        int openCode = TrainingWidgetProvider.widgetCode(PI_OPEN, widgetId);
        if (!name.isEmpty()) {
            v.setOnClickPendingIntent(R.id.w_rec_root,
                    TrainingWidgetProvider.openAppExercise(context, name, openCode));
        } else {
            v.setOnClickPendingIntent(R.id.w_rec_root,
                    TrainingWidgetProvider.openAppSummary(context, SummaryWidgetProvider.PERIOD_WEEK, openCode));
        }
        JSONObject exercises = m.raw.optJSONObject("exercises");
        JSONObject ex = (exercises != null && !name.isEmpty())
                ? exercises.optJSONObject(name)
                : null;
        if (ex == null) {
            bindEmpty(context, v, light);
            v.setContentDescription(R.id.w_rec_root,
                    SummaryWidgetProvider.withUpdated(context, m, context.getString(R.string.widget_summary_empty)));
            return;
        }

        String dash = context.getString(R.string.widget_summary_rec_dash);
        boolean imperial = m.imperial;
        int weightUnitRes = imperial ? R.string.widget_summary_rec_lb : R.string.widget_summary_rec_kg;
        v.setTextViewText(R.id.w_rec_name, SummaryWidgetProvider.clip(name, 60));

        Double e1rm = SummaryWidgetProvider.finiteDouble(ex, "bestE1rm");
        String e1rmText = dash;
        if (e1rm != null && e1rm > 0.0) {
            e1rmText = context.getString(weightUnitRes,
                    WorkoutSnapshot.formatWeightFor(m.raw, e1rm));
        }
        v.setTextViewText(R.id.w_rec_e1rm, e1rmText);
        v.setTextColor(R.id.w_rec_e1rm, WidgetStyle.resolveToken(context, light,
                dash.equals(e1rmText) ? R.color.widget_muted : R.color.widget_text_strong));

        String bestSet = SummaryWidgetProvider.str(ex, "bestSet");
        if (bestSet.isEmpty()) {
            Double bestWeight = SummaryWidgetProvider.finiteDouble(ex, "bestWeight");
            if (bestWeight != null && bestWeight > 0.0) {
                bestSet = context.getString(weightUnitRes,
                        WorkoutSnapshot.formatWeightFor(m.raw, bestWeight));
            }
        }
        String bestText = bestSet.isEmpty() ? dash : SummaryWidgetProvider.clip(bestSet, 24);
        v.setTextViewText(R.id.w_rec_best, bestText);

        String lastDate = shortDate(SummaryWidgetProvider.str(ex, "lastDate"));
        String lastSet = SummaryWidgetProvider.clip(SummaryWidgetProvider.str(ex, "lastSet"), 24);
        String lastText;
        if (!lastDate.isEmpty() && !lastSet.isEmpty()) {
            lastText = context.getString(R.string.widget_summary_rec_last_fmt,
                    SummaryWidgetProvider.clip(lastDate, 12), lastSet);
        } else if (!lastSet.isEmpty()) {
            lastText = lastSet;
        } else if (!lastDate.isEmpty()) {
            lastText = SummaryWidgetProvider.clip(lastDate, 12);
        } else {
            lastText = dash;
        }
        v.setTextViewText(R.id.w_rec_last, lastText);

        Double delta = SummaryWidgetProvider.finiteDouble(ex, "delta4wKg");
        String deltaText;
        int deltaColor;
        if (delta == null) {
            deltaText = context.getString(R.string.widget_summary_rec_no_base);
            deltaColor = R.color.widget_muted;
        } else {
            // Дельта в снапшоте — кг; подпись переводим в единицы профиля.
            double shown = imperial ? Math.round(WorkoutSnapshot.kgToLb(delta) * 10.0) / 10.0 : delta;
            double rounded = Math.round(shown * 10.0) / 10.0;
            String signed;
            if (rounded > 0.0) {
                signed = "+" + WorkoutSnapshot.formatWeight(rounded);
                deltaColor = R.color.widget_accent;
            } else if (rounded < 0.0) {
                signed = "-" + WorkoutSnapshot.formatWeight(-rounded);
                deltaColor = R.color.widget_danger;
            } else {
                signed = "0";
                deltaColor = R.color.widget_muted;
            }
            deltaText = context.getString(imperial
                    ? R.string.widget_summary_rec_delta_lb
                    : R.string.widget_summary_rec_delta_fmt, signed);
        }
        v.setTextViewText(R.id.w_rec_delta, deltaText);
        v.setTextColor(R.id.w_rec_delta, WidgetStyle.resolveToken(context, light, deltaColor));

        v.setContentDescription(R.id.w_rec_root, SummaryWidgetProvider.withUpdated(context, m,
                context.getString(R.string.widget_summary_record_cd, name, e1rmText, bestText, lastText, deltaText)));
    }

    private static void bindEmpty(Context context, RemoteViews v, boolean light) {
        String dash = context.getString(R.string.widget_summary_rec_dash);
        v.setTextViewText(R.id.w_rec_name, context.getString(R.string.widget_summary_empty_short));
        v.setTextViewText(R.id.w_rec_e1rm, dash);
        v.setTextColor(R.id.w_rec_e1rm, WidgetStyle.resolveToken(context, light, R.color.widget_muted));
        v.setTextViewText(R.id.w_rec_best, dash);
        v.setTextViewText(R.id.w_rec_last, dash);
        v.setTextViewText(R.id.w_rec_delta, context.getString(R.string.widget_summary_empty_hint));
        v.setTextColor(R.id.w_rec_delta, WidgetStyle.resolveToken(context, light, R.color.widget_muted));
        v.setContentDescription(R.id.w_rec_root, context.getString(R.string.widget_summary_empty));
    }

    // ---- Per-widget упражнение ----

    public static String getExercise(Context ctx, int widgetId) {
        try {
            String v = WidgetStore.prefs(ctx).getString(KEY_EXERCISE_PREFIX + widgetId, "");
            return v == null ? "" : v.trim();
        } catch (Exception e) {
            return "";
        }
    }

    public static void setExercise(Context ctx, int widgetId, String exercise) {
        try {
            String v = exercise == null ? "" : exercise.trim();
            if (v.isEmpty()) {
                WidgetStore.prefs(ctx).edit().remove(KEY_EXERCISE_PREFIX + widgetId).apply();
            } else {
                WidgetStore.prefs(ctx).edit().putString(KEY_EXERCISE_PREFIX + widgetId, v).apply();
            }
        } catch (Exception ignored) {}
    }

    static String resolveExercise(Context ctx, SummaryWidgetProvider.SummaryModel m, int widgetId) {
        if (m == null) return "";
        JSONObject exercises = m.raw.optJSONObject("exercises");
        if (exercises == null || exercises.length() == 0) return "";
        String stored = getExercise(ctx, widgetId);
        if (!stored.isEmpty() && exercises.has(stored)) return stored;
        JSONArray order = m.raw.optJSONArray("exerciseOrder");
        if (order != null) {
            for (int i = 0; i < order.length(); i++) {
                String n;
                try {
                    n = order.optString(i, "");
                } catch (Exception ignored) {
                    n = "";
                }
                n = n == null ? "" : n.trim();
                if (!n.isEmpty() && exercises.has(n)) return n;
            }
        }
        try {
            Iterator<String> it = exercises.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (k != null && !k.trim().isEmpty()) return k;
            }
        } catch (Exception ignored) {}
        return "";
    }

    /** Список упражнений для настройки: exerciseOrder (только существующие), затем остальные ключи exercises. */
    static List<String> exerciseNames(JSONObject summary) {
        List<String> out = new ArrayList<>();
        if (summary == null) return out;
        JSONObject exercises = summary.optJSONObject("exercises");
        if (exercises == null || exercises.length() == 0) return out;
        JSONArray order = summary.optJSONArray("exerciseOrder");
        if (order != null) {
            for (int i = 0; i < order.length(); i++) {
                String n;
                try {
                    n = order.optString(i, "");
                } catch (Exception e) {
                    n = "";
                }
                n = n == null ? "" : n.trim();
                if (!n.isEmpty() && exercises.has(n) && !out.contains(n)) out.add(n);
            }
        }
        try {
            Iterator<String> it = exercises.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (k != null && !k.trim().isEmpty() && !out.contains(k)) out.add(k);
            }
        } catch (Exception ignored) {}
        return out;
    }

    static String shortDate(String iso) {
        String raw = iso == null ? "" : iso.trim();
        if (raw.isEmpty()) return "";
        LocalDate d = SummaryWidgetProvider.isoDate(raw);
        if (d == null) return raw;
        return String.format(Locale.US, "%02d.%02d", d.getMonthValue(), d.getDayOfMonth());
    }
}
