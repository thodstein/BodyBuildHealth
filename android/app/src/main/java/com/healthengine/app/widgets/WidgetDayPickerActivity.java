package com.healthengine.app.widgets;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.healthengine.app.MainActivity;
import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Выбор дня плана с виджета «Проведение».
 *
 * Зачем отдельная Activity: RemoteViews не умеет выпадающие списки, а обычный
 * тап «▶ Начать» всегда стартует день по расписанию. Здесь пользователь явно
 * выбирает день, диалог пишет one-shot EXTRA_DAY_INDEX и открывает приложение —
 * дальше MainActivity сохраняет метаданные, JS забирает их через getLaunchTarget
 * и применяет writePlanDaySelection тем же путём, что тап по строке виджета.
 *
 * Дни берём из уже сохранённого снапшота workout_json: planDays + текущий dayIndex.
 * План не мутируем — выбор живёт на дату (he_plan_day_selected).
 */
public class WidgetDayPickerActivity extends Activity {

    /** Сколько дней показываем за раз: окно вокруг текущего дня, а не первые N. */
    private static final int MAX_DAYS = 6;

    private int planDays = 0;
    private int current = -1;
    private int windowStart = 0;
    private JSONArray labels = null;
    private LinearLayout list;
    private TextView hint;
    private TextView prev;
    private TextView next;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_widget_day_picker);

        list = findViewById(R.id.w_dp_list);
        hint = findViewById(R.id.w_dp_hint);
        TextView cancel = findViewById(R.id.w_dp_cancel);
        prev = findViewById(R.id.w_dp_prev);
        next = findViewById(R.id.w_dp_next);

        try {
            JSONObject d = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
            planDays = Math.max(0, d.optInt("planDays", 0));
            current = d.has("dayIndex") ? Math.max(0, d.optInt("dayIndex", 0)) : -1;
            // Названия дней пишет WidgetBridgePlugin.syncWorkout; старый снапшот
            // без них — прежние «День N».
            labels = d.optJSONArray("dayLabels");
        } catch (Exception ignored) {
            // Битый снапшот — покажем честное «нет плана», не падаем.
        }

        if (planDays <= 0) {
            hint.setText("План не найден — откройте Тренировку");
            prev.setVisibility(View.GONE);
            next.setVisibility(View.GONE);
        } else {
            // Окно вокруг текущего дня: в 12-недельном цикле planDays=48, и «первые
            // 6» не давали добраться до текущей недели. current может быть вне
            // диапазона (битый снапшот) — тогда показываем начало.
            int cur = current >= 0 && current < planDays ? current : 0;
            windowStart = 0;
            if (planDays > MAX_DAYS) {
                windowStart = Math.max(0, Math.min(planDays - MAX_DAYS, cur - MAX_DAYS / 2));
            }
            renderWindow();
        }

        prev.setOnClickListener(v -> {
            windowStart = Math.max(0, windowStart - MAX_DAYS);
            renderWindow();
        });
        next.setOnClickListener(v -> {
            windowStart = Math.min(maxStart(), windowStart + MAX_DAYS);
            renderWindow();
        });
        cancel.setOnClickListener(v -> finish());
    }

    private int maxStart() {
        return Math.max(0, planDays - MAX_DAYS);
    }

    /** Перерисовать окно дней и состояние ‹ ›. */
    private void renderWindow() {
        list.removeAllViews();
        int start = Math.max(0, Math.min(maxStart(), windowStart));
        int end = Math.min(planDays, start + MAX_DAYS);
        if (start > 0 || end < planDays) {
            hint.setText("Дни " + (start + 1) + "–" + end + " из " + planDays);
        } else {
            hint.setText("Тренировка начнётся с выбранного дня");
        }
        for (int i = start; i < end; i++) {
            list.addView(dayButton(i, i == current, dayLabelOf(labels, i)));
        }
        prev.setEnabled(start > 0);
        prev.setAlpha(start > 0 ? 1f : 0.4f);
        next.setEnabled(end < planDays);
        next.setAlpha(end < planDays ? 1f : 0.4f);
    }

    /** Подпись дня из снапшота: пустая или короткий массив — прежний «День N». */
    private static String dayLabelOf(JSONArray labels, int dayIndex) {
        if (labels == null || dayIndex < 0 || dayIndex >= labels.length()) return "";
        return labels.optString(dayIndex, "").trim();
    }

    private TextView dayButton(final int dayIndex, boolean isCurrent, String label) {
        TextView b = new TextView(this);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = dp(6);
        b.setLayoutParams(lp);
        b.setBackgroundResource(R.drawable.widget_action);
        b.setGravity(Gravity.CENTER);
        b.setMinHeight(dp(48));
        b.setPadding(dp(12), dp(10), dp(12), dp(10));
        b.setTextSize(14);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setTextColor(isCurrent ? 0xFFC9F73A : 0xFFE2ECFF);
        String text = "День " + (dayIndex + 1);
        if (!label.isEmpty()) text = text + " · " + label;
        b.setText(text + (isCurrent ? " · сейчас" : ""));
        b.setContentDescription("Начать день " + (dayIndex + 1) + " плана"
                + (label.isEmpty() ? "" : ": " + label));
        b.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                pickDay(dayIndex);
            }
        });
        return b;
    }

    /**
     * Открыть приложение на выбранном дне. EXTRA_DAY_INDEX переживает рестарт
     * процесса: MainActivity складывает его в WidgetStore, JS забирает позже.
     */
    private void pickDay(int dayIndex) {
        try {
            Intent i = new Intent(this, MainActivity.class);
            i.setAction(WidgetStore.ACTION_OPEN);
            i.putExtra(WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_TRAINING_RUN);
            i.putExtra(WidgetStore.EXTRA_DAY_INDEX, Math.max(0, dayIndex));
            i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(i);
        } catch (Exception ignored) {
            // Приложение не запустилось — диалог закрываем, виджет не трогаем.
        }
        finish();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
