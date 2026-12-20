package com.healthengine.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;

import com.healthengine.app.R;

import org.json.JSONObject;

/**
 * Двойной виджет «Аналитика питания»: две независимые половины.
 *
 * В каждой половине своя метрика и свой период — их можно менять прямо на
 * рабочем столе, без открытия приложения и без экрана настроек:
 *  · тап по названию метрики листает ккал → белки → жиры → углеводы → вода;
 *  · чипы «Д · Н · М» переключают день / неделю / месяц.
 *
 * Настройки хранятся per-widget (WidgetStore: nutrition_panel_metric_<id>_<part>,
 * nutrition_panel_period_<id>_<part>), поэтому две половины одного виджета и
 * разные экземпляры на столе не влияют друг на друга.
 *
 * Для недели и месяца показывается СРЕДНЕЕ в день против дневной цели
 * (сумма за 30 дней с дневной целью несравнима), а в подписи — сумма за период
 * и число дней с записями. Агрегаты приходят готовыми в снапшоте `periods`,
 * который пишет JS-мост (widget-bridge → syncNutrition).
 */
public class NutritionPanelWidgetProvider extends AppWidgetProvider {

    /** Переключение периода половины: day / week / month. */
    public static final String ACTION_PERIOD = "com.healthengine.app.action.WIDGET_NUT_PANEL_PERIOD";
    /** Следующая метрика половины. */
    public static final String ACTION_METRIC = "com.healthengine.app.action.WIDGET_NUT_PANEL_METRIC";
    public static final String EXTRA_WIDGET_ID = "widget_id";
    /** Половина виджета: 1 или 2. */
    public static final String EXTRA_PART = "part";
    public static final String EXTRA_PERIOD = "period";

    /** Порядок листания метрик — совпадает с WidgetStore.normalizeMetric. */
    private static final String[] METRICS = {"kcal", "protein", "fat", "carbs", "water"};
    private static final int[] NAMES = {
            R.string.nut_metric_kcal, R.string.nut_metric_protein, R.string.nut_metric_fat,
            R.string.nut_metric_carbs, R.string.nut_metric_water
    };
    private static final int[] UNITS = {
            R.string.nut_unit_kcal, R.string.nut_unit_g, R.string.nut_unit_g,
            R.string.nut_unit_g, R.string.nut_unit_ml
    };
    private static final int[] COLORS = {
            R.color.widget_accent, R.color.widget_protein, R.color.widget_fat,
            R.color.widget_carbs, R.color.widget_water
    };

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        try {
            if (intent == null) return;
            String action = intent.getAction();
            if (!ACTION_PERIOD.equals(action) && !ACTION_METRIC.equals(action)) return;
            int widgetId = intent.getIntExtra(EXTRA_WIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return;
            int part = intent.getIntExtra(EXTRA_PART, 1) == 2 ? 2 : 1;
            if (ACTION_PERIOD.equals(action)) {
                WidgetStore.setPanelPeriod(context, widgetId, part, intent.getStringExtra(EXTRA_PERIOD));
            } else {
                WidgetStore.setPanelMetric(context, widgetId, part,
                        nextMetric(WidgetStore.getPanelMetric(context, widgetId, part)));
            }
            updateWidget(context, widgetId);
        } catch (Exception ignored) {}
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        try {
            for (int id : appWidgetIds) WidgetStore.clearNutritionState(context, id);
        } catch (Exception ignored) {}
        super.onDeleted(context, appWidgetIds);
    }

    static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, NutritionPanelWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) mgr.updateAppWidget(id, build(context, id));
        } catch (Exception ignored) {}
    }

    static void updateWidget(Context context, int widgetId) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            mgr.updateAppWidget(widgetId, build(context, widgetId));
        } catch (Exception ignored) {}
    }

    private static String nextMetric(String current) {
        for (int i = 0; i < METRICS.length; i++) {
            if (METRICS[i].equals(current)) return METRICS[(i + 1) % METRICS.length];
        }
        return METRICS[0];
    }

    static RemoteViews build(Context context, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_nutrition_panel);
        JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_NUTRITION);
        JSONObject periods = d.optJSONObject("periods");
        buildPart(v, context, widgetId, 1, d, periods);
        buildPart(v, context, widgetId, 2, d, periods);
        return WidgetStyle.apply(context, v, R.id.wp_root);
    }

    /** Идентификаторы одной половины: у RemoteViews нет «поиска по префиксу». */
    private static final class PartIds {
        final int root;
        final int metric;
        final int pDay;
        final int pWeek;
        final int pMonth;
        final int value;
        final int pct;
        final int sub;
        final int[] bars;

        PartIds(int root, int metric, int pDay, int pWeek, int pMonth,
                int value, int pct, int sub, int[] bars) {
            this.root = root;
            this.metric = metric;
            this.pDay = pDay;
            this.pWeek = pWeek;
            this.pMonth = pMonth;
            this.value = value;
            this.pct = pct;
            this.sub = sub;
            this.bars = bars;
        }
    }

    private static PartIds ids(int part) {
        if (part == 2) {
            return new PartIds(R.id.wp2_root, R.id.wp2_metric, R.id.wp2_p_day, R.id.wp2_p_week,
                    R.id.wp2_p_month, R.id.wp2_value, R.id.wp2_pct, R.id.wp2_sub,
                    new int[]{R.id.wp2_bar_kcal, R.id.wp2_bar_protein, R.id.wp2_bar_fat,
                            R.id.wp2_bar_carbs, R.id.wp2_bar_water});
        }
        return new PartIds(R.id.wp1_root, R.id.wp1_metric, R.id.wp1_p_day, R.id.wp1_p_week,
                R.id.wp1_p_month, R.id.wp1_value, R.id.wp1_pct, R.id.wp1_sub,
                new int[]{R.id.wp1_bar_kcal, R.id.wp1_bar_protein, R.id.wp1_bar_fat,
                        R.id.wp1_bar_carbs, R.id.wp1_bar_water});
    }

    private static void buildPart(RemoteViews v, Context ctx, int widgetId, int part,
                                  JSONObject d, JSONObject periods) {
        PartIds ids = ids(part);
        String metric = WidgetStore.getPanelMetric(ctx, widgetId, part);
        String period = WidgetStore.getPanelPeriod(ctx, widgetId, part);

        // Период берём из снапшота; если его нет (старый снапшот до синка) —
        // падаем на верхний уровень, где лежат цифры за сегодня.
        JSONObject src = periods == null ? null : periods.optJSONObject(period);
        if (src == null) src = d;

        int idx = 0;
        for (int i = 0; i < METRICS.length; i++) {
            if (METRICS[i].equals(metric)) idx = i;
        }

        int total = valueOf(src, metric);
        int target = targetOf(d, metric);
        boolean isWater = "water".equals(metric);
        String countKey = isWater ? "waterDays" : "days";
        int days = Math.max(0, src.optInt(countKey, 0));
        // Старый снапшот без periods: дней нет — считаем день с данными по
        // фактическим записям, а не по одной заданной цели (пустой день с
        // целью — всё равно пустой день).
        if (!(src.opt(countKey) instanceof Number)) {
            if (isWater) {
                days = total > 0 ? 1 : 0;
            } else {
                boolean hasFood = src.optInt("kcal", 0) > 0 || src.optInt("protein", 0) > 0
                        || src.optInt("fat", 0) > 0 || src.optInt("carbs", 0) > 0;
                days = hasFood ? 1 : 0;
            }
        }

        boolean sum = !"day".equals(period);
        int shown = sum ? (days > 0 ? Math.round(total / (float) days) : 0) : total;
        int pctRaw = target > 0 ? Math.max(0, Math.round(shown * 100f / target)) : 0;
        // День без записей (еды или воды) — не «0%» и не «Осталось»:
        // значение и процент честно «—», подпись — «записей нет».
        boolean has = sum ? days > 0 : (isWater ? (days > 0 || total > 0) : days > 0);
        int pct = has ? Math.min(100, pctRaw) : 0;
        String unit = ctx.getString(UNITS[idx]);

        // ---- шапка: метрика и период ----
        String metricName = ctx.getString(NAMES[idx]);
        v.setTextViewText(ids.metric, metricName);
        v.setTextColor(ids.metric, has ? ctx.getColor(COLORS[idx]) : ctx.getColor(R.color.widget_muted));
        NutritionWidgetProvider.stylePeriodChip(ctx, v, ids.pDay, "day".equals(period));
        NutritionWidgetProvider.stylePeriodChip(ctx, v, ids.pWeek, "week".equals(period));
        NutritionWidgetProvider.stylePeriodChip(ctx, v, ids.pMonth, "month".equals(period));

        // ---- значение и процент цели ----
        v.setTextViewText(ids.value,
                has ? ctx.getString(sum ? R.string.nut_value_avg : R.string.nut_value_plain,
                        NutritionWidgetProvider.formatNum(shown), unit) : "—");
        v.setTextColor(ids.value, has ? ctx.getColor(R.color.widget_text_strong) : ctx.getColor(R.color.widget_muted));
        v.setTextViewText(ids.pct, target > 0 && has ? (pctRaw + "%") : "—");
        v.setTextColor(ids.pct,
                has && target > 0 && shown > target ? ctx.getColor(R.color.widget_danger)
                        : (has && pctRaw >= 100 ? ctx.getColor(R.color.widget_accent)
                        : ctx.getColor(R.color.widget_muted)));

        // ---- подпись: остаток дня или сумма и дни за период ----
        String sub;
        if (!has) {
            // У воды свой счётчик дней: при еде без воды «записей нет» — неправда.
            sub = "water".equals(metric)
                    ? ctx.getString(R.string.nut_water_not_logged_period,
                            NutritionWidgetProvider.periodWord(ctx, period))
                    : NutritionWidgetProvider.noEntriesLabel(ctx, period);
        } else if (sum) {
            String daysText = ctx.getResources().getQuantityString(R.plurals.nut_days_count, days, days);
            sub = ctx.getString(R.string.nut_panel_sum,
                    NutritionWidgetProvider.formatNum(total), unit, daysText,
                    days > 1 ? ctx.getString(R.string.nut_panel_avg_per_day_suffix) : "");
        } else if (target > 0) {
            int left = target - shown;
            sub = left > 0
                    ? ctx.getString(R.string.nut_panel_left,
                            NutritionWidgetProvider.formatNum(left), unit,
                            NutritionWidgetProvider.formatNum(target))
                    : (left == 0
                            ? ctx.getString(R.string.nut_panel_goal_closed,
                                    NutritionWidgetProvider.formatNum(target), unit)
                            : ctx.getString(R.string.nut_panel_over,
                                    NutritionWidgetProvider.formatNum(-left), unit,
                                    NutritionWidgetProvider.formatNum(target)));
        } else {
            sub = ctx.getString(R.string.nut_panel_no_target);
        }
        v.setTextViewText(ids.sub, sub);
        v.setTextColor(ids.sub, has && target > 0 && shown > target
                ? ctx.getColor(R.color.widget_danger) : ctx.getColor(R.color.widget_muted));

        // ---- полоска цвета метрики (одна из пяти, остальные скрыты) ----
        for (int i = 0; i < METRICS.length; i++) {
            boolean on = METRICS[i].equals(metric);
            v.setViewVisibility(ids.bars[i], on ? View.VISIBLE : View.GONE);
            if (on) v.setProgressBar(ids.bars[i], 100, pct, false);
        }

        // ---- действия ----
        v.setOnClickPendingIntent(ids.metric, metricAction(ctx, widgetId, part));
        v.setOnClickPendingIntent(ids.pDay, periodAction(ctx, widgetId, part, "day"));
        v.setOnClickPendingIntent(ids.pWeek, periodAction(ctx, widgetId, part, "week"));
        v.setOnClickPendingIntent(ids.pMonth, periodAction(ctx, widgetId, part, "month"));
        v.setOnClickPendingIntent(ids.root,
                TrainingWidgetProvider.openApp(ctx, WidgetStore.TARGET_NUTRITION,
                        220000 + Math.abs(widgetId) % 500 * 2 + part));

        // TalkBack: половина читается одной фразой с названием метрики и периода.
        String periodText = NutritionWidgetProvider.periodWord(ctx, period);
        String targetSuffix = target > 0
                ? ctx.getString(R.string.nut_panel_a11y_of, NutritionWidgetProvider.formatNum(target))
                : "";
        String daysSuffix = sum
                ? ctx.getResources().getQuantityString(R.plurals.nut_days_entries, days, days)
                : "";
        String a11y;
        if (has) {
            a11y = ctx.getString(R.string.nut_panel_a11y_has,
                    metricName.replace(" ▸", ""),
                    periodText,
                    NutritionWidgetProvider.formatNum(shown),
                    unit,
                    targetSuffix,
                    daysSuffix);
        } else {
            a11y = ctx.getString(R.string.nut_panel_a11y_no_entries,
                    metricName.replace(" ▸", ""), periodText);
        }
        v.setContentDescription(ids.root, a11y);
    }

    private static int valueOf(JSONObject src, String metric) {
        if (src == null) return 0;
        if ("water".equals(metric)) return Math.max(0, src.optInt("waterMl", 0));
        return Math.max(0, src.optInt(metric, 0));
    }

    private static int targetOf(JSONObject d, String metric) {
        if (d == null) return 0;
        if ("protein".equals(metric)) return Math.max(0, d.optInt("targetProtein", 0));
        if ("fat".equals(metric)) return Math.max(0, d.optInt("targetFat", 0));
        if ("carbs".equals(metric)) return Math.max(0, d.optInt("targetCarbs", 0));
        if ("water".equals(metric)) return Math.max(0, d.optInt("waterTargetMl", 0));
        return Math.max(0, d.optInt("targetKcal", 0));
    }

    private static int slot(String period) {
        if ("week".equals(period)) return 2;
        if ("month".equals(period)) return 3;
        return 1;
    }

    /** Код запроса растёт с widgetId: у каждого экземпляра свои PendingIntent. */
    private static int requestCode(int widgetId, int part, int slot) {
        return 210000 + Math.abs(widgetId) % 500 * 16 + (part - 1) * 8 + slot;
    }

    private static PendingIntent periodAction(Context ctx, int widgetId, int part, String period) {
        Intent i = new Intent(ctx, NutritionPanelWidgetProvider.class);
        i.setAction(ACTION_PERIOD);
        i.putExtra(EXTRA_WIDGET_ID, widgetId);
        i.putExtra(EXTRA_PART, part);
        i.putExtra(EXTRA_PERIOD, period);
        return PendingIntent.getBroadcast(ctx, requestCode(widgetId, part, slot(period)), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent metricAction(Context ctx, int widgetId, int part) {
        Intent i = new Intent(ctx, NutritionPanelWidgetProvider.class);
        i.setAction(ACTION_METRIC);
        i.putExtra(EXTRA_WIDGET_ID, widgetId);
        i.putExtra(EXTRA_PART, part);
        return PendingIntent.getBroadcast(ctx, requestCode(widgetId, part, 0), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
