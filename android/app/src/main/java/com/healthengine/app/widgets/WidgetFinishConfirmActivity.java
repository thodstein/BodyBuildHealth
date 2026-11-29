package com.healthengine.app.widgets;

import android.app.Activity;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

import com.healthengine.app.R;

import org.json.JSONObject;

/**
 * Подтверждение завершения живой тренировки с виджета «Проведение».
 *
 * Раньше тап по «✓ Завершить» сразу клал `workout_finish` в очередь: случайное
 * касание на рабочем столе закрывало сессию, и восстановить её было нечем.
 * Теперь кнопка открывает этот компактный диалог (без WebView): «Завершить»
 * ставит тот же `workout_finish` в {@link WidgetStore#KEY_WORKOUT_QUEUE} и
 * оптимистично правит снапшот, «Отмена» просто закрывает диалог — виджет и
 * живая сессия остаются как были.
 *
 * Подпись «Ждём синк с плеера…» после подтверждения не меняется: сессию
 * закрывает и записывает плеер, виджет лишь ставит задачу.
 */
public class WidgetFinishConfirmActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_widget_finish_confirm);

        try {
            Window w = getWindow();
            int width = (int) (getResources().getDisplayMetrics().widthPixels * 0.92f);
            w.setLayout(width, WindowManager.LayoutParams.WRAP_CONTENT);
        } catch (Exception ignored) {}

        TextView body = findViewById(R.id.w_wo_confirm_body);
        if (body != null) {
            body.setText(describeProgress(WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT)));
        }

        findViewById(R.id.w_wo_confirm_cancel).setOnClickListener(v -> finish());
        findViewById(R.id.w_wo_confirm_finish).setOnClickListener(v -> confirmFinish());
    }

    /**
     * «Сделано N из M подходов» — только если снапшот их знает. Без плана цифры
     * не выдумываем: пишем лишь то, что сессию закроет плеер при следующем синке.
     */
    static String describeProgress(JSONObject d) {
        int done = Math.max(0, d.optInt("setsDone", 0));
        int planned = Math.max(0, d.optInt("setsPlanned", 0));
        String tail = " Сессию закроет плеер при следующем синке.";
        if (planned > 0) {
            return "Сделано " + Math.min(done, planned) + " из " + planned + " подходов." + tail;
        }
        if (done > 0) {
            return "Записано подходов: " + done + "." + tail;
        }
        return "Сессию закроет плеер при следующем синке.";
    }

    private void confirmFinish() {
        try {
            JSONObject d = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);
            // Пока диалог висел, сессию мог закрыть плеер: повторный финиш не
            // ставим и новую сессию (если её успели начать) не закрываем.
            if (d.optBoolean("live", false)) {
                JSONObject item = new JSONObject();
                item.put("type", "workout_finish");
                item.put("ts", System.currentTimeMillis());
                if (WidgetStore.enqueueWorkout(this, item) >= 0) {
                    WorkoutWidgetProvider.optimisticFinish(this);
                } else {
                    Toast.makeText(this, "Не удалось сохранить финиш: нет места", Toast.LENGTH_SHORT).show();
                }
            }
            WorkoutWidgetProvider.updateAll(this);
        } catch (Exception ignored) {}
        finish();
    }
}
