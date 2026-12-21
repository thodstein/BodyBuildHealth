package com.healthengine.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.widget.RemoteViews;

import com.healthengine.app.R;

import org.json.JSONObject;

/**
 * Homescreen-виджет «Таймер»: автономный таймер отдыха.
 * Работает БЕЗ открытия приложения: пресеты, старт/пауза, сброс.
 *
 * Обратный отсчёт рисует системный {@code Chronometer} (setChronometer +
 * setChronometerCountDown): секундные AlarmManager-тики и broadcast ACTION_TICK
 * больше не нужны — состояние в WidgetStore обновляется только командами и
 * синком JS. Для паузы/остановки Chronometer получает base = now + remaining
 * и started=false, поэтому показывает замерший остаток.
 */
public class TimerWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_CMD = "com.healthengine.app.action.TIMER_CMD";
    /** Одноразовый будильник на конец отсчёта (не секундный тик). */
    public static final String ACTION_EXPIRY = "com.healthengine.app.action.TIMER_EXPIRY";
    public static final String EXTRA_CMD = "cmd";
    public static final String EXTRA_SECONDS = "seconds";

    public static final String CMD_PRESET = "preset";
    public static final String CMD_TOGGLE = "toggle";
    public static final String CMD_RESET = "reset";
    private static final int REQ_EXPIRY = 98;

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        try {
            // Переармируем один будильник конца (AlarmManager мог потерять его
            // после force-stop/обновления); истёкший таймер сразу гасим.
            syncExpiryAlarm(context, WidgetStore.getTimer(context), SystemClock.elapsedRealtime());
        } catch (Exception ignored) {}
        updateAll(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        try {
            if (intent == null || intent.getAction() == null) return;
            if (ACTION_CMD.equals(intent.getAction())) {
                handleCmd(context, intent);
            } else if (ACTION_EXPIRY.equals(intent.getAction())) {
                handleExpiry(context);
            }
        } catch (Exception ignored) {}
    }

    /**
     * Конец отсчёта: снять running/endAt в timer_json и перерисовать поверхности.
     * Будильник один на запуск (ELAPSED_REALTIME_WAKEUP по endAt), не секундный тик.
     */
    static void handleExpiry(Context context) {
        if (context == null) return;
        try {
            JSONObject st = WidgetStore.getTimer(context);
            long now = SystemClock.elapsedRealtime();
            boolean running = st.optBoolean("running", false);
            long endAt = st.optLong("endAt", 0L);
            if (running && endAt > now + 500L) {
                // Сработал заметно раньше срока — переносим, не гасим.
                syncExpiryAlarm(context, st, now);
                return;
            }
            if (running && endAt > 0) {
                // В пределах 500 мс до endAt тоже считаем отсчёт завершённым.
                st.put("running", false);
                st.put("remainingSec", 0);
                st.put("endAt", 0L);
                WidgetStore.putTimer(context, st);
            }
        } catch (Exception ignored) {}
        cancelExpiry(context);
        updateAll(context);
    }

    /**
     * Один будильник на конец отсчёта: системный Chronometer тикает сам, а по
     * нулю виджет должен перерисоваться в «Готово», а не показывать -00:01.
     */
    static void syncExpiryAlarm(Context context, JSONObject st, long nowElapsed) {
        if (context == null || st == null) return;
        try {
            boolean running = st.optBoolean("running", false);
            long endAt = st.optLong("endAt", 0L);
            if (!running || endAt <= 0) {
                cancelExpiry(context);
                return;
            }
            if (endAt <= nowElapsed) {
                st.put("running", false);
                st.put("remainingSec", 0);
                st.put("endAt", 0L);
                WidgetStore.putTimer(context, st);
                cancelExpiry(context);
                return;
            }
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, endAt, expiryIntent(context));
        } catch (Exception ignored) {}
    }

    static void cancelExpiry(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(expiryIntent(context));
        } catch (Exception ignored) {}
    }

    static PendingIntent expiryIntent(Context context) {
        Intent i = new Intent(context, TimerWidgetProvider.class);
        i.setAction(ACTION_EXPIRY);
        return PendingIntent.getBroadcast(context, REQ_EXPIRY, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void handleCmd(Context context, Intent intent) {
        if (context == null || intent == null) return;
        handleCmd(context, intent.getStringExtra(EXTRA_CMD), intent.getIntExtra(EXTRA_SECONDS, 0));
    }

    /**
     * Общая команда таймера: её используют и отдельный виджет «Таймер», и
     * встроенный таймер «Проведения» (через WorkoutActionReceiver). Состояние
     * одно (`timer_json`), поэтому поверхности не расходятся.
     */
    static void handleCmd(Context context, String cmd, int presetSeconds) {
        if (context == null || cmd == null) return;
        JSONObject st = WidgetStore.getTimer(context);
        long now = SystemClock.elapsedRealtime();
        try {
            boolean running = st.optBoolean("running", false);
            int duration = st.optInt("durationSec", 90);
            if (duration <= 0) duration = 90;
            if (duration > 3600) duration = 3600;
            int remaining = st.optInt("remainingSec", duration);
            long endAt = st.optLong("endAt", 0L);
            if (CMD_PRESET.equals(cmd)) {
                int seconds = presetSeconds;
                if (seconds <= 0) return;
                if (seconds > 3600) seconds = 3600;
                st.put("durationSec", seconds);
                st.put("remainingSec", seconds);
                st.put("running", true);
                st.put("endAt", now + seconds * 1000L);
                WidgetStore.putTimer(context, st);
            } else if (CMD_TOGGLE.equals(cmd)) {
                if (running) {
                    int rem = endAt > 0 ? (int) Math.max(0, (endAt - now) / 1000L) : remaining;
                    if (rem > 0) {
                        st.put("remainingSec", rem);
                        st.put("running", false);
                        st.put("endAt", 0L);
                        WidgetStore.putTimer(context, st);
                    } else {
                        // Отсчёт уже дошёл до нуля: тап запускает новый круг.
                        int dur = duration > 0 ? duration : 90;
                        st.put("remainingSec", dur);
                        st.put("running", true);
                        st.put("endAt", now + dur * 1000L);
                        WidgetStore.putTimer(context, st);
                    }
                } else {
                    int rem = remaining;
                    if (rem <= 0) rem = duration;
                    if (rem <= 0) rem = 90;
                    st.put("remainingSec", rem);
                    st.put("running", true);
                    st.put("endAt", now + rem * 1000L);
                    WidgetStore.putTimer(context, st);
                }
            } else if (CMD_RESET.equals(cmd)) {
                st.put("remainingSec", duration);
                st.put("running", false);
                st.put("endAt", 0L);
                WidgetStore.putTimer(context, st);
            }
            syncExpiryAlarm(context, st, now);
        } catch (Exception ignored) {}
        updateAll(context);
    }

    static PendingIntent cmdIntent(Context context, String cmd, int seconds, int code) {
        Intent i = new Intent(context, TimerWidgetProvider.class);
        i.setAction(ACTION_CMD);
        i.putExtra(EXTRA_CMD, cmd);
        i.putExtra(EXTRA_SECONDS, seconds);
        return PendingIntent.getBroadcast(context, code, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, TimerWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                mgr.updateAppWidget(id, build(context));
            }
        } catch (Exception ignored) {}
        // Встроенный таймер «Проведения» читает тот же timer_json: команда из
        // отдельного виджета/JS-моста должна сразу обновить только его строку,
        // без повторной перерисовки тренировки/уведомления/плитки.
        try {
            WorkoutWidgetProvider.refreshEmbeddedTimer(context);
        } catch (Exception ignored) {}
    }

    static RemoteViews build(Context context) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_timer);
        JSONObject st = WidgetStore.getTimer(context);
        boolean running = st.optBoolean("running", false);
        int duration = Math.max(1, st.optInt("durationSec", 90));
        int remaining = st.optInt("remainingSec", duration);
        long nowElapsed = SystemClock.elapsedRealtime();
        long endAt = st.optLong("endAt", 0L);
        if (running) {
            remaining = endAt > 0
                    ? (int) Math.max(0, (endAt - nowElapsed) / 1000L)
                    : remaining;
        }
        boolean active = running && remaining > 0;
        boolean done = !active && remaining <= 0;

        String state = active ? "идёт…" : (done ? "готово · нажмите сброс" : "пауза");
        v.setTextViewText(R.id.w_timer_state, state);

        // Системный Chronometer: обратный отсчёт без наших секундных будильников.
        // На паузе/нуле base=now+remaining и started=false → замерший остаток.
        try {
            long base = nowElapsed + Math.max(0, remaining) * 1000L;
            v.setChronometerCountDown(R.id.w_timer_time, true);
            v.setChronometer(R.id.w_timer_time, base, null, active);
        } catch (Throwable t) {
            try {
                int m = Math.max(0, remaining) / 60;
                int s = Math.max(0, remaining) % 60;
                String time = (m < 10 ? "0" + m : String.valueOf(m))
                        + ":" + (s < 10 ? "0" + s : String.valueOf(s));
                v.setString(R.id.w_timer_time, "setText", time);
            } catch (Exception ignored) {}
        }
        try {
            int max = Math.max(1, duration);
            v.setProgressBar(R.id.w_timer_bar, max, Math.max(0, Math.min(max, remaining)), false);
        } catch (Exception ignored) {}
        v.setTextViewText(R.id.w_timer_toggle, active ? "Пауза" : "Старт");

        v.setOnClickPendingIntent(R.id.w_timer_p30, cmdIntent(context, CMD_PRESET, 30, 91));
        v.setOnClickPendingIntent(R.id.w_timer_p60, cmdIntent(context, CMD_PRESET, 60, 92));
        v.setOnClickPendingIntent(R.id.w_timer_p90, cmdIntent(context, CMD_PRESET, 90, 93));
        v.setOnClickPendingIntent(R.id.w_timer_p180, cmdIntent(context, CMD_PRESET, 180, 94));
        v.setOnClickPendingIntent(R.id.w_timer_toggle, cmdIntent(context, CMD_TOGGLE, 0, 95));
        v.setOnClickPendingIntent(R.id.w_timer_reset, cmdIntent(context, CMD_RESET, 0, 96));
        v.setOnClickPendingIntent(R.id.w_timer_open,
                TrainingWidgetProvider.openApp(context, WidgetStore.TARGET_TRAINING, 97));
        return WidgetStyle.apply(context, v, R.id.w_timer_root);
    }
}
