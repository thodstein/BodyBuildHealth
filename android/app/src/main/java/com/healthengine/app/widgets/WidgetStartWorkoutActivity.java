package com.healthengine.app.widgets;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Toast;

import org.json.JSONObject;

/**
 * Невидимый трамплин виджета «Быстрый сет» для состояния без живой сессии:
 * ставит `workout_start` в очередь (оптимистично «● Идёт») и открывает
 * проведение тренировки. Нужен Activity, а не broadcast, потому что Android
 * 10+ блокирует запуск Activity из фонового receiver'а.
 */
public class WidgetStartWorkoutActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            JSONObject d = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
            if (!d.optBoolean("live", false)) {
                if (!WorkoutActions.startWorkout(this)) {
                    Toast.makeText(this, "Не удалось начать тренировку: нет места", Toast.LENGTH_SHORT).show();
                }
                d = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
            }
            Intent i = WorkoutActions.openRunIntent(this, d, "he://quickset/open");
            startActivity(i);
        } catch (Exception ignored) {}
        finish();
    }
}
