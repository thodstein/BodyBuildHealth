package com.healthengine.app.widgets;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.healthengine.app.R;

import java.util.ArrayList;
import java.util.List;

/**
 * Настройка экземпляра виджета «Питание» (Android 12+ reconfigurable):
 * период по умолчанию, приём по умолчанию, умные чипы (обычные приёмы/как
 * вчера), блок воды, Б/Ж/У и список еды. Настройки хранятся per-widget в
 * WidgetStore и сразу перерисовывают только этот экземпляр.
 */
public class WidgetNutritionConfigActivity extends Activity {

    /** Подписи четырёх канонических приёмов: порядок слотов как в NutritionWidgetProvider. */
    private static final int[] MEAL_LABEL_IDS = {
            R.string.nut_cfg_meal_breakfast,
            R.string.nut_cfg_meal_lunch,
            R.string.nut_cfg_meal_dinner,
            R.string.nut_cfg_meal_snack,
    };

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private String period = "day";
    private String defaultMeal = "";
    private boolean smartChips = true;
    private boolean showWater = true;
    private boolean showMacros = true;
    private boolean showList = true;
    private LinearLayout root;
    private Button mealAuto;
    private final List<Button> mealChips = new ArrayList<>();
    private final List<String> mealKeys = new ArrayList<>();
    private Button periodDay;
    private Button periodWeek;
    private Button periodMonth;
    private Button smartOn;
    private Button smartOff;
    private Button waterOn;
    private Button waterOff;
    private Button macrosOn;
    private Button macrosOff;
    private Button listOn;
    private Button listOff;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            requestWindowFeature(Window.FEATURE_NO_TITLE);
        } catch (Exception ignored) {}
        Intent launch = getIntent();
        if (launch != null) {
            widgetId = launch.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        }
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        // Best-effort проверка владельца: не открываем настройку для чужого
        // или не-виджетного id. null допустим — первичная настройка до привязки.
        try {
            AppWidgetManager ownerMgr = AppWidgetManager.getInstance(this);
            AppWidgetProviderInfo info = ownerMgr.getAppWidgetInfo(widgetId);
            if (info != null && (info.provider == null
                    || !getPackageName().equals(info.provider.getPackageName())
                    || !NutritionWidgetProvider.class.getName().equals(info.provider.getClassName()))) {
                finish();
                return;
            }
        } catch (Exception ignored) {
            // Сбой запроса владельца не должен блокировать настройку виджета.
        }
        setResult(RESULT_CANCELED);
        period = WidgetStore.getNutritionPeriod(this, widgetId);
        defaultMeal = WidgetStore.getNutritionMeal(this, widgetId);
        smartChips = WidgetStore.getNutritionSmartChips(this, widgetId);
        showWater = WidgetStore.getNutritionWaterVisible(this, widgetId);
        showMacros = WidgetStore.getNutritionShowMacros(this, widgetId);
        showList = WidgetStore.getNutritionShowList(this, widgetId);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(0xFF141417);
        scroll.setFillViewport(true);
        scroll.addView(buildUi());
        setContentView(scroll);
        refreshSelection();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private TextView title(String text, int sizeSp, int color) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(sizeSp);
        tv.setTextColor(color);
        tv.setPadding(0, dp(4), 0, dp(4));
        return tv;
    }

    private Button chip(String text, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(12);
        b.setMinHeight(dp(48));
        b.setMinimumHeight(dp(48));
        b.setPadding(dp(8), dp(6), dp(8), dp(6));
        b.setOnClickListener(click);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(48), 1f);
        lp.setMargins(dp(2), dp(4), dp(2), dp(4));
        b.setLayoutParams(lp);
        return b;
    }

    private LinearLayout row() {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setGravity(Gravity.CENTER_VERTICAL);
        return r;
    }

    private View buildUi() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(18), dp(18), dp(18), dp(16));
        root.setBackgroundColor(0xFF141417);

        root.addView(title(getString(R.string.widget_nutrition_config_title), 16, 0xFFC9F73A));
        root.addView(title(getString(R.string.widget_nutrition_config_period), 12, 0xFF8FA3C4));
        LinearLayout periodRow = row();
        periodDay = chip(getString(R.string.nut_cfg_period_day), v -> { period = "day"; refreshSelection(); });
        periodWeek = chip(getString(R.string.nut_cfg_period_week), v -> { period = "week"; refreshSelection(); });
        periodMonth = chip(getString(R.string.nut_cfg_period_month), v -> { period = "month"; refreshSelection(); });
        periodRow.addView(periodDay);
        periodRow.addView(periodWeek);
        periodRow.addView(periodMonth);
        root.addView(periodRow);

        root.addView(title(getString(R.string.widget_nutrition_config_meal), 12, 0xFF8FA3C4));
        LinearLayout mealRowTop = row();
        LinearLayout mealRowBottom = row();
        mealAuto = chip(getString(R.string.nut_cfg_meal_auto), v -> { defaultMeal = ""; refreshSelection(); });
        mealRowTop.addView(mealAuto);
        addMealChip(mealRowTop, MEAL_LABEL_IDS[0], 0);
        addMealChip(mealRowTop, MEAL_LABEL_IDS[1], 1);
        addMealChip(mealRowBottom, MEAL_LABEL_IDS[2], 2);
        addMealChip(mealRowBottom, MEAL_LABEL_IDS[3], 3);
        root.addView(mealRowTop);
        root.addView(mealRowBottom);

        root.addView(title(getString(R.string.widget_nutrition_config_smart), 12, 0xFF8FA3C4));
        LinearLayout smartRow = row();
        smartOn = chip(getString(R.string.nut_cfg_smart_on), v -> { smartChips = true; refreshSelection(); });
        smartOff = chip(getString(R.string.nut_cfg_smart_off), v -> { smartChips = false; refreshSelection(); });
        smartRow.addView(smartOn);
        smartRow.addView(smartOff);
        root.addView(smartRow);

        root.addView(title(getString(R.string.nut_cfg_water_title), 12, 0xFF8FA3C4));
        LinearLayout waterRow = row();
        waterOn = chip(getString(R.string.nut_cfg_water_on), v -> { showWater = true; refreshSelection(); });
        waterOff = chip(getString(R.string.nut_cfg_water_off), v -> { showWater = false; refreshSelection(); });
        waterRow.addView(waterOn);
        waterRow.addView(waterOff);
        root.addView(waterRow);

        root.addView(title(getString(R.string.widget_nutrition_config_macros), 12, 0xFF8FA3C4));
        LinearLayout macrosRow = row();
        macrosOn = chip(getString(R.string.nut_cfg_show), v -> { showMacros = true; refreshSelection(); });
        macrosOff = chip(getString(R.string.nut_cfg_hide), v -> { showMacros = false; refreshSelection(); });
        macrosRow.addView(macrosOn);
        macrosRow.addView(macrosOff);
        root.addView(macrosRow);

        root.addView(title(getString(R.string.widget_nutrition_config_list), 12, 0xFF8FA3C4));
        LinearLayout listRow = row();
        listOn = chip(getString(R.string.nut_cfg_show), v -> { showList = true; refreshSelection(); });
        listOff = chip(getString(R.string.nut_cfg_hide), v -> { showList = false; refreshSelection(); });
        listRow.addView(listOn);
        listRow.addView(listOff);
        root.addView(listRow);

        LinearLayout actions = row();
        Button cancel = chip(getString(R.string.widget_nutrition_config_cancel), v -> finish());
        Button save = chip(getString(R.string.widget_nutrition_config_save), v -> saveAndClose());
        actions.addView(cancel);
        actions.addView(save);
        root.addView(actions);
        return root;
    }

    private void style(Button b, boolean active) {
        if (b == null) return;
        b.setBackgroundResource(active ? R.drawable.widget_chip_on : R.drawable.widget_chip);
        b.setTextColor(active ? 0xFF07111F : 0xFFE2ECFF);
    }

    /** Чип приёма по умолчанию: подпись из ресурсов, значение — канонический ключ дневника. */
    private void addMealChip(LinearLayout parent, int labelRes, int slot) {
        String key = NutritionWidgetProvider.defaultMealKey(slot);
        Button b = chip(getString(labelRes), v -> { defaultMeal = key; refreshSelection(); });
        mealChips.add(b);
        mealKeys.add(key);
        parent.addView(b);
    }

    private void refreshSelection() {
        style(periodDay, "day".equals(period));
        style(periodWeek, "week".equals(period));
        style(periodMonth, "month".equals(period));
        style(mealAuto, defaultMeal == null || defaultMeal.isEmpty());
        for (int i = 0; i < mealChips.size(); i++) {
            style(mealChips.get(i), mealKeys.get(i).equals(defaultMeal));
        }
        style(smartOn, smartChips);
        style(smartOff, !smartChips);
        style(waterOn, showWater);
        style(waterOff, !showWater);
        style(macrosOn, showMacros);
        style(macrosOff, !showMacros);
        style(listOn, showList);
        style(listOff, !showList);
    }

    private void saveAndClose() {
        try {
            WidgetStore.setNutritionPeriod(this, widgetId, period);
            WidgetStore.setNutritionMeal(this, widgetId, defaultMeal);
            WidgetStore.setNutritionSmartChips(this, widgetId, smartChips);
            WidgetStore.setNutritionWaterVisible(this, widgetId, showWater);
            WidgetStore.setNutritionShowMacros(this, widgetId, showMacros);
            WidgetStore.setNutritionShowList(this, widgetId, showList);
            WidgetStore.setNutritionDayOffset(this, widgetId, 0);
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            try {
                mgr.updateAppWidget(widgetId, NutritionWidgetProvider.build(this, widgetId));
            } catch (Exception ignored) {}
            Intent result = new Intent();
            result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            setResult(RESULT_OK, result);
        } catch (Exception ignored) {}
        finish();
    }
}
