package com.healthengine.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import com.healthengine.app.biometry.BiometryPlugin;
import com.healthengine.app.updater.AppUpdaterPlugin;
import com.healthengine.app.widgets.WidgetBridgePlugin;
import com.healthengine.app.widgets.WidgetStore;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(DynamicColorPlugin.class);
        registerPlugin(HeSpeechPlugin.class);
        registerPlugin(ThermalGuardPlugin.class);
        registerPlugin(BiometryPlugin.class);
        super.onCreate(savedInstanceState);
        ensureNotificationChannels();
        captureWidgetTarget(getIntent());
    }

    /**
     * TOP: именованные каналы уведомлений (тренировки / вода / таймер).
     * LocalNotifications без каналов падает в общий шум; здесь у каждого
     * свой приоритет и описание. Только создание — отправка как раньше.
     */
    private void ensureNotificationChannels() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) return;
            createChannel(nm, "he_training", "Тренировки",
                    "Напоминания о тренировках и планах", NotificationManager.IMPORTANCE_DEFAULT);
            createChannel(nm, "he_water", "Вода и питание",
                    "Напоминания о воде и приёмах пищи", NotificationManager.IMPORTANCE_DEFAULT);
            createChannel(nm, "he_timer", "Таймер отдыха",
                    "Сигналы таймера отдыха между подходами", NotificationManager.IMPORTANCE_HIGH);
        } catch (Exception ignored) {}
    }

    private void createChannel(NotificationManager nm, String id, String name, String desc, int importance) {
        try {
            if (nm.getNotificationChannel(id) != null) return;
            NotificationChannel ch = new NotificationChannel(id, name, importance);
            ch.setDescription(desc);
            nm.createNotificationChannel(ch);
        } catch (Exception ignored) {}
    }

    /**
     * Разрешение микрофона: окно показывает мы сами (ActivityCompat), поэтому
     * результат приходит сюда, а не в Capacitor. Передаём его плагину HeSpeech —
     * иначе он не смог бы отличить «отказали» от «окно не показали».
     */
    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        HeSpeechPlugin.deliverPermissionResult(requestCode, grantResults);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureWidgetTarget(intent);
    }

    /** Тап по виджету -> one-shot target, JS забирает через WidgetBridge.getLaunchTarget(). */
    private void captureWidgetTarget(Intent intent) {
        try {
            if (intent == null) return;
            if (!WidgetStore.ACTION_OPEN.equals(intent.getAction())) return;
            // Атомарно с getLaunchTarget (poll раз в 3 с): JS не должен увидеть
            // новую цель с уже очищенными/старыми метаданными.
            synchronized (WidgetStore.class) {
                String target = intent.getStringExtra(WidgetStore.EXTRA_TARGET);
                // Метаданные тапа по строке «Проведения»: день плана и упражнение.
                // Сначала чистим прошлые значения, чтобы обычный тап по виджету не
                // унаследовал день от неразобранного ранее deep link'а.
                WidgetStore.clearLaunchMeta(this);
                if (target != null && !target.isEmpty()) {
                    WidgetStore.setLaunchTarget(this, target);
                } else {
                    WidgetStore.clearLaunchTarget(this);
                }
                if (intent.hasExtra(WidgetStore.EXTRA_DAY_INDEX)) {
                    WidgetStore.setLaunchDayIndex(this,
                            intent.getIntExtra(WidgetStore.EXTRA_DAY_INDEX, -1));
                }
                String exercise = intent.getStringExtra(WidgetStore.EXTRA_EXERCISE);
                if (exercise != null && !exercise.trim().isEmpty()) {
                    WidgetStore.setLaunchExercise(this, exercise.trim());
                }
                // Период «Итогов» из тапа по W2/W3 (week|7d|month|30d|90d).
                String period = intent.getStringExtra(WidgetStore.EXTRA_SUMMARY_PERIOD);
                if (period != null && !period.trim().isEmpty()) {
                    WidgetStore.setLaunchSummaryPeriod(this, period.trim());
                }
            }
        } catch (Exception ignored) {}
    }
}
