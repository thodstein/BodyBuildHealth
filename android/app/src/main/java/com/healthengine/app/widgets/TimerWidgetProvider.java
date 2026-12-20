package com.healthengine.app.widgets;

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
    public static final String EXTRA_CMD = "cmd";
    public static final String EXTRA_SECONDS = "seconds";

    public static final String CMD_PRESET = "preset";
    public static final String CMD_TOGGLE = "toggle";
    public static final String CMD_RESET = "reset";

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        try {
            if (intent == null || intent.getAction() == null) return;
            if (ACTION_CMD.equals(intent.getAction())) {
                handleCmd(context, intent);
            }
        } catch (Exception ignored) {}
    }

    static void handleCmd(Context context, Intent intent) {
        String cmd = intent.getStringExtra(EXTRA_CMD);
        if (cmd == null) return;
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
                int seconds = intent.getIntExtra(EXTRA_SECONDS, 0);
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
