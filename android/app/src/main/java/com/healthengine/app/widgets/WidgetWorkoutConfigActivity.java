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

/**
 * Настройка экземпляра виджета «Проведение» (android:configure + reconfigurable):
 * встроенный таймер — показывать/скрыть и три быстрых пресета.
 *
 * Настройки per-widget в WidgetStore; после сохранения перерисовывается
 * только этот экземпляр. Таймер использует общий timer_json (как отдельный
 * виджет «Таймер»), поэтому состояние и команды у них согласованы.
 */
public class WidgetWorkoutConfigActivity extends Activity {

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private boolean timerVisible = true;
    private final int[] presets = new int[] {60, 90, 180};
    private Button timerOn;
    private Button timerOff;
    private final TextView[] presetValue = new TextView[3];

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            requestWindowFeature(Window.FEATURE_NO_TITLE);
        } catch (Exception ignored) {}
        Intent launch = getIntent();
        if (launch != null) {
            widgetId = launch.getIntExtra(
                    AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        }
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        // Activity экспортирована ради APPWIDGET_CONFIGURE: если хост уже знает
        // провайдера, чужой widgetId молча отклоняем. info == null не блокируем:
        // на части лончеров при первом добавлении провайдер ещё не привязан.
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            AppWidgetProviderInfo info = mgr.getAppWidgetInfo(widgetId);
            if (info != null && info.provider != null
                    && !WorkoutWidgetProvider.class.getName().equals(info.provider.getClassName())) {
                finish();
                return;
            }
        } catch (Exception ignored) {}
        setResult(RESULT_CANCELED);
        timerVisible = WidgetStore.getWorkoutTimerVisible(this, widgetId);
        for (int i = 0; i < 3; i++) {
            presets[i] = WidgetStore.getWorkoutTimerPreset(this, widgetId, i + 1);
        }
        setContentView(buildUi());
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
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(18), dp(18), dp(18), dp(16));
        root.setBackgroundColor(0xFF141417);

        root.addView(title(getString(R.string.widget_workout_cfg_title), 16, 0xFFC9F73A));
        root.addView(title(getString(R.string.widget_workout_cfg_timer), 12, 0xFF8FA3C4));
        LinearLayout toggleRow = row();
        timerOn = chip(getString(R.string.widget_workout_cfg_timer_on), v -> {
            timerVisible = true;
            refreshSelection();
        });
        timerOff = chip(getString(R.string.widget_workout_cfg_timer_off), v -> {
            timerVisible = false;
            refreshSelection();
        });
        toggleRow.addView(timerOn);
        toggleRow.addView(timerOff);
        root.addView(toggleRow);

        root.addView(title(getString(R.string.widget_workout_cfg_presets), 12, 0xFF8FA3C4));
        for (int i = 0; i < 3; i++) {
            final int slot = i;
            LinearLayout presetRow = row();
            TextView label = title(getString(R.string.widget_workout_cfg_preset, slot + 1), 12, 0xFFE2ECFF);
            label.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout.LayoutParams labelLp = new LinearLayout.LayoutParams(0, dp(48), 1.2f);
            label.setLayoutParams(labelLp);
            Button minus = chip("−15", v -> {
                presets[slot] = WidgetStore.normalizeWorkoutTimerSeconds(presets[slot] - 15, presets[slot]);
                refreshSelection();
            });
            minus.setContentDescription(getString(
                    R.string.widget_workout_cfg_preset, slot + 1) + ": −15");
            TextView value = title(formatTimer(presets[slot]), 14, 0xFFC9F73A);
            value.setGravity(Gravity.CENTER);
            value.setLayoutParams(new LinearLayout.LayoutParams(0, dp(48), 0.9f));
            presetValue[slot] = value;
            Button plus = chip("+15", v -> {
                presets[slot] = WidgetStore.normalizeWorkoutTimerSeconds(presets[slot] + 15, presets[slot]);
                refreshSelection();
            });
            plus.setContentDescription(getString(
                    R.string.widget_workout_cfg_preset, slot + 1) + ": +15");
            presetRow.addView(label);
            presetRow.addView(minus);
            presetRow.addView(value);
            presetRow.addView(plus);
            root.addView(presetRow);
        }

        TextView hint = title(getString(R.string.widget_workout_cfg_hint), 10, 0xFF8FA3C4);
        hint.setPadding(0, dp(8), 0, dp(8));
        root.addView(hint);

        LinearLayout actions = row();
        Button cancel = chip(getString(R.string.widget_workout_cfg_cancel), v -> finish());
        Button save = chip(getString(R.string.widget_workout_cfg_save), v -> saveAndClose());
        actions.addView(cancel);
        actions.addView(save);
        root.addView(actions);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(0xFF141417);
        scroll.addView(root);
        return scroll;
    }

    private static String formatTimer(int seconds) {
        int s = Math.max(0, seconds);
        int m = s / 60;
        int r = s % 60;
        return m + ":" + (r < 10 ? "0" : "") + r;
    }

    private void style(Button b, boolean active) {
        if (b == null) return;
        b.setBackgroundResource(active ? R.drawable.widget_chip_on : R.drawable.widget_chip);
        b.setTextColor(active ? 0xFF07111F : 0xFFE2ECFF);
    }

    private void refreshSelection() {
        style(timerOn, timerVisible);
        style(timerOff, !timerVisible);
        for (int i = 0; i < 3; i++) {
            if (presetValue[i] != null) presetValue[i].setText(formatTimer(presets[i]));
        }
    }

    private void saveAndClose() {
        try {
            WidgetStore.setWorkoutTimerVisible(this, widgetId, timerVisible);
            for (int i = 0; i < 3; i++) {
                WidgetStore.setWorkoutTimerPreset(this, widgetId, i + 1, presets[i]);
            }
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            try {
                mgr.updateAppWidget(widgetId, WorkoutWidgetProvider.build(this, widgetId));
            } catch (Exception ignored) {}
            try {
                mgr.notifyAppWidgetViewDataChanged(widgetId, R.id.w_wo_list);
            } catch (Exception ignored) {}
            Intent result = new Intent();
            result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            setResult(RESULT_OK, result);
        } catch (Exception ignored) {}
        finish();
    }
}
