package com.healthengine.app.widgets;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import com.healthengine.app.R;

import java.util.ArrayList;
import java.util.List;

/**
 * Настройка экземпляра виджетов «Итоги» (W2), «Серия» (W3) и «Рекорд» (W4).
 *
 * Открывается системой через `android:configure` из info XML. Провайдер
 * определяется по `AppWidgetManager.getAppWidgetInfo(id).provider.getClassName()`:
 *  - «Итоги»: метрика (тренировки/тоннаж/подходы) и период (неделя/7 дней/месяц/
 *    30 дней/90 дней) → `summary_metric_<id>`, `summary_period_<id>`;
 *  - «Рекорд»: прокручиваемый radio-список упражнений из `summary_json`
 *    (`exerciseOrder`/`exercises`) → `summary_exercise_<id>`;
 *  - «Серия»: пояснение, что цель недели берётся из профиля, и «Готово».
 *
 * Верстка программная (без WebView и выпадающих списков): тёмная карточка,
 * все кнопки ≥48dp, выбранное состояние — фон/цвет/маркер + contentDescription
 * для TalkBack.
 * Работает и без снапшота: пустой список упражнений даёт понятную подсказку.
 */
public class WidgetSummaryConfigActivity extends Activity {

    private static final String MODE_SUMMARY = "summary";
    private static final String MODE_STREAK = "streak";
    private static final String MODE_RECORD = "record";
    private static final String MODE_UNKNOWN = "";

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private String mode = MODE_UNKNOWN;
    private String metric = SummaryWidgetProvider.METRIC_SESSIONS;
    private String period = SummaryWidgetProvider.PERIOD_WEEK;
    private String selectedExercise = "";
    private String theme = SummaryWidgetProvider.THEME_SYSTEM;

    private final List<TextView> metricChips = new ArrayList<>();
    private final List<String> metricValues = new ArrayList<>();
    private final List<TextView> periodChips = new ArrayList<>();
    private final List<String> periodValues = new ArrayList<>();
    private final List<TextView> exerciseChips = new ArrayList<>();
    private final List<String> exerciseNames = new ArrayList<>();
    private final List<TextView> themeChips = new ArrayList<>();
    private final List<String> themeValues = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            requestWindowFeature(Window.FEATURE_NO_TITLE);
        } catch (Exception ignored) {}

        Intent launch = getIntent();
        if (launch != null) {
            widgetId = launch.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                    AppWidgetManager.INVALID_APPWIDGET_ID);
        }
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        setResult(RESULT_CANCELED);
        mode = detectMode();
        theme = SummaryWidgetProvider.getTheme(this, widgetId);
        if (MODE_SUMMARY.equals(mode)) {
            metric = SummaryWidgetProvider.getMetric(this, widgetId);
            period = SummaryWidgetProvider.getPeriod(this, widgetId);
        } else if (MODE_RECORD.equals(mode)) {
            selectedExercise = RecordWidgetProvider.getExercise(this, widgetId);
        }
        try {
            setContentView(buildUi());
            refreshSelection();
        } catch (Exception e) {
            finish();
        }
    }

    private String detectMode() {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            if (mgr == null) return MODE_UNKNOWN;
            AppWidgetProviderInfo info = mgr.getAppWidgetInfo(widgetId);
            if (info == null || info.provider == null) return MODE_UNKNOWN;
            String cls = info.provider.getClassName();
            if (SummaryWidgetProvider.class.getName().equals(cls)) return MODE_SUMMARY;
            if (StreakWidgetProvider.class.getName().equals(cls)) return MODE_STREAK;
            if (RecordWidgetProvider.class.getName().equals(cls)) return MODE_RECORD;
        } catch (Exception ignored) {}
        return MODE_UNKNOWN;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private int col(int colorRes) {
        return getColor(colorRes);
    }

    private TextView label(String text, float sizeSp, int colorRes, boolean bold) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(sizeSp);
        tv.setTextColor(col(colorRes));
        if (bold) tv.setTypeface(Typeface.DEFAULT_BOLD);
        tv.setLineSpacing(dp(2), 1f);
        tv.setPadding(0, dp(6), 0, dp(4));
        return tv;
    }

    private TextView chip(String text, String contentDescription) {
        TextView b = new TextView(this);
        b.setText(text);
        b.setTextSize(13);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setIncludeFontPadding(false);
        b.setGravity(Gravity.CENTER);
        b.setMinHeight(dp(48));
        b.setMinimumHeight(dp(48));
        b.setPadding(dp(8), dp(8), dp(8), dp(8));
        b.setClickable(true);
        b.setFocusable(true);
        b.setContentDescription(contentDescription);
        b.setTag(contentDescription);
        return b;
    }

    private TextView actionButton(String text, String contentDescription, boolean primary,
                                  View.OnClickListener click) {
        TextView b = chip(text, contentDescription);
        b.setBackgroundResource(primary ? R.drawable.widget_action : R.drawable.widget_chip);
        b.setTextColor(col(primary ? R.color.widget_accent : R.color.widget_text));
        b.setOnClickListener(click);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(48), primary ? 1.3f : 1f);
        lp.setMargins(dp(3), dp(6), dp(3), dp(6));
        b.setLayoutParams(lp);
        return b;
    }

    private void styleChip(TextView b, boolean active) {
        if (b == null) return;
        b.setBackgroundResource(active ? R.drawable.widget_chip_on : R.drawable.widget_chip);
        b.setTextColor(col(active ? R.color.widget_on_accent : R.color.widget_text));
        b.setSelected(active);
    }

    private View buildUi() {
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(col(R.color.widget_summary_surface));
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(col(R.color.widget_summary_surface));
        root.setPadding(dp(18), dp(18), dp(18), dp(16));
        scroll.addView(root, new ScrollView.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT));

        if (MODE_SUMMARY.equals(mode)) {
            root.addView(label(getString(R.string.widget_summary_cfg_title_summary),
                    17, R.color.widget_accent, true));
            root.addView(label(getString(R.string.widget_summary_cfg_metric),
                    12, R.color.widget_muted, true));
            addChipRow(root, true,
                    new String[]{
                            getString(R.string.widget_summary_metric_sessions),
                            getString(R.string.widget_summary_metric_volume),
                            getString(R.string.widget_summary_metric_sets)
                    },
                    new String[]{
                            SummaryWidgetProvider.METRIC_SESSIONS,
                            SummaryWidgetProvider.METRIC_VOLUME,
                            SummaryWidgetProvider.METRIC_SETS
                    });
            root.addView(label(getString(R.string.widget_summary_cfg_period),
                    12, R.color.widget_muted, true));
            addChipRow(root, false,
                    new String[]{
                            getString(R.string.widget_summary_period_week),
                            getString(R.string.widget_summary_period_7d),
                            getString(R.string.widget_summary_period_month)
                    },
                    new String[]{
                            SummaryWidgetProvider.PERIOD_WEEK,
                            SummaryWidgetProvider.PERIOD_7D,
                            SummaryWidgetProvider.PERIOD_MONTH
                    });
            addChipRow(root, false,
                    new String[]{
                            getString(R.string.widget_summary_period_30d),
                            getString(R.string.widget_summary_period_90d)
                    },
                    new String[]{
                            SummaryWidgetProvider.PERIOD_30D,
                            SummaryWidgetProvider.PERIOD_90D
                    });
        } else if (MODE_RECORD.equals(mode)) {
            root.addView(label(getString(R.string.widget_summary_cfg_title_record),
                    17, R.color.widget_accent, true));
            root.addView(label(getString(R.string.widget_summary_cfg_exercise),
                    12, R.color.widget_muted, true));
            addExerciseList(root);
        } else if (MODE_STREAK.equals(mode)) {
            root.addView(label(getString(R.string.widget_summary_cfg_title_streak),
                    17, R.color.widget_accent, true));
            TextView hint = label(getString(R.string.widget_summary_cfg_streak_hint),
                    13, R.color.widget_text, false);
            root.addView(hint);
        } else {
            root.addView(label(getString(R.string.widget_summary_cfg_title),
                    17, R.color.widget_accent, true));
            root.addView(label(getString(R.string.widget_summary_cfg_unknown),
                    13, R.color.widget_text, false));
        }

        // Тема экземпляра: Система / Тёмная / Светлая — для «Итогов», «Серии» и «Рекорда».
        if (!MODE_UNKNOWN.equals(mode)) {
            root.addView(label(getString(R.string.widget_summary_cfg_theme),
                    12, R.color.widget_muted, true));
            addThemeRow(root);
        }

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        actions.setPadding(0, dp(10), 0, 0);

        boolean readyOnly = MODE_STREAK.equals(mode) || MODE_UNKNOWN.equals(mode);
        String saveLabel = getString(readyOnly
                ? R.string.widget_summary_cfg_ready
                : R.string.widget_summary_cfg_save);
        String saveCd = getString(readyOnly
                ? R.string.widget_summary_cfg_ready_cd
                : R.string.widget_summary_cfg_save_cd);
        TextView cancel = actionButton(getString(R.string.widget_summary_cfg_cancel),
                getString(R.string.widget_summary_cfg_cancel_cd), false, v -> finish());
        TextView save = actionButton(saveLabel, saveCd, true, v -> saveAndClose());
        actions.addView(cancel);
        actions.addView(save);
        root.addView(actions);
        return scroll;
    }

    private void addChipRow(LinearLayout root, boolean isMetric, String[] labels, String[] values) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        for (int i = 0; i < labels.length && i < values.length; i++) {
            final String value = values[i];
            String cdBase = getString(isMetric
                    ? R.string.widget_summary_cfg_metric_cd
                    : R.string.widget_summary_cfg_period_cd, labels[i]);
            TextView b = chip(labels[i], cdBase);
            b.setOnClickListener(v -> {
                if (isMetric) metric = value;
                else period = value;
                refreshSelection();
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(48), 1f);
            lp.setMargins(dp(2), dp(2), dp(2), dp(2));
            b.setLayoutParams(lp);
            row.addView(b);
            if (isMetric) {
                metricChips.add(b);
                metricValues.add(value);
            } else {
                periodChips.add(b);
                periodValues.add(value);
            }
        }
        root.addView(row);
    }

    private void addThemeRow(LinearLayout root) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        String[] labels = {
                getString(R.string.widget_summary_theme_system),
                getString(R.string.widget_summary_theme_dark),
                getString(R.string.widget_summary_theme_light)
        };
        String[] values = {
                SummaryWidgetProvider.THEME_SYSTEM,
                SummaryWidgetProvider.THEME_DARK,
                SummaryWidgetProvider.THEME_LIGHT
        };
        for (int i = 0; i < labels.length && i < values.length; i++) {
            final String value = values[i];
            String cdBase = getString(R.string.widget_summary_cfg_theme_cd, labels[i]);
            TextView b = chip(labels[i], cdBase);
            b.setOnClickListener(v -> {
                theme = value;
                refreshSelection();
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(48), 1f);
            lp.setMargins(dp(2), dp(2), dp(2), dp(2));
            b.setLayoutParams(lp);
            row.addView(b);
            themeChips.add(b);
            themeValues.add(value);
        }
        root.addView(row);
    }

    private void addExerciseList(LinearLayout root) {
        SummaryWidgetProvider.SummaryModel model = SummaryWidgetProvider.parse(this);
        List<String> names = RecordWidgetProvider.exerciseNames(model.raw);
        if (names.isEmpty()) {
            TextView empty = label(getString(R.string.widget_summary_cfg_exercise_empty),
                    13, R.color.widget_text, false);
            root.addView(empty);
            return;
        }
        if (selectedExercise.isEmpty() || !names.contains(selectedExercise)) {
            selectedExercise = names.get(0);
        }
        for (String name : names) {
            final String exName = name;
            String cdBase = getString(R.string.widget_summary_cfg_exercise_cd, name);
            TextView b = chip("", cdBase);
            b.setTypeface(Typeface.DEFAULT);
            b.setTextSize(13);
            b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            b.setIncludeFontPadding(false);
            b.setPadding(dp(12), dp(10), dp(12), dp(10));
            b.setMinHeight(dp(48));
            b.setMinimumHeight(dp(48));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.setMargins(0, dp(2), 0, dp(4));
            b.setLayoutParams(lp);
            b.setOnClickListener(v -> {
                selectedExercise = exName;
                refreshSelection();
            });
            root.addView(b);
            exerciseChips.add(b);
            exerciseNames.add(exName);
        }
    }

    private void refreshSelection() {
        String selectedWord = getString(R.string.widget_summary_cfg_selected);
        for (int i = 0; i < metricChips.size(); i++) {
            TextView b = metricChips.get(i);
            boolean active = metricValues.get(i).equals(metric);
            styleChip(b, active);
            bindContentDescription(b, active, selectedWord);
        }
        for (int i = 0; i < periodChips.size(); i++) {
            TextView b = periodChips.get(i);
            boolean active = periodValues.get(i).equals(period);
            styleChip(b, active);
            bindContentDescription(b, active, selectedWord);
        }
        for (int i = 0; i < exerciseChips.size(); i++) {
            TextView b = exerciseChips.get(i);
            boolean active = exerciseNames.get(i).equals(selectedExercise);
            styleChip(b, active);
            b.setText((active ? "● " : "○ ") + exerciseNames.get(i));
            bindContentDescription(b, active, selectedWord);
        }
        for (int i = 0; i < themeChips.size(); i++) {
            TextView b = themeChips.get(i);
            boolean active = themeValues.get(i).equals(theme);
            styleChip(b, active);
            bindContentDescription(b, active, selectedWord);
        }
    }

    private void bindContentDescription(TextView b, boolean active, String selectedWord) {
        if (b == null) return;
        Object tag = b.getTag();
        String cd = tag == null ? "" : tag.toString();
        b.setContentDescription(active ? cd + ", " + selectedWord : cd);
    }

    private void saveAndClose() {
        try {
            if (MODE_SUMMARY.equals(mode)) {
                SummaryWidgetProvider.setMetric(this, widgetId, metric);
                SummaryWidgetProvider.setPeriod(this, widgetId, period);
                SummaryWidgetProvider.setTheme(this, widgetId, theme);
                SummaryWidgetProvider.updateAll(this);
            } else if (MODE_RECORD.equals(mode)) {
                if (!selectedExercise.isEmpty()) {
                    RecordWidgetProvider.setExercise(this, widgetId, selectedExercise);
                }
                SummaryWidgetProvider.setTheme(this, widgetId, theme);
                RecordWidgetProvider.updateAll(this);
            } else if (MODE_STREAK.equals(mode)) {
                SummaryWidgetProvider.setTheme(this, widgetId, theme);
                StreakWidgetProvider.updateAll(this);
            } else {
                // Провайдер не определился (редкий сбой лаунчера) — просто перерисуем все сводные.
                SummaryWidgetProvider.updateAll(this);
                StreakWidgetProvider.updateAll(this);
                RecordWidgetProvider.updateAll(this);
            }
        } catch (Exception ignored) {}
        finishOk();
    }

    private void finishOk() {
        try {
            Intent result = new Intent();
            result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            setResult(RESULT_OK, result);
        } catch (Exception ignored) {}
        finish();
    }
}
