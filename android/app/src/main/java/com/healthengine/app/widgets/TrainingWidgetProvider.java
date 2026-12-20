package com.healthengine.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

import com.healthengine.app.MainActivity;
import com.healthengine.app.R;

import org.json.JSONObject;

/**
 * Homescreen-виджет «Тренировка»: что делать сейчас (живая сессия / план дня),
 * прогресс подходами и две кнопки — «Начать/+ Сет» и «Открыть».
 */
public class TrainingWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, TrainingWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                mgr.updateAppWidget(id, build(context));
            }
        } catch (Exception ignored) {}
    }

    static RemoteViews build(Context context) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_training);
        JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_TRAINING);
        String title = d.optString("title", "");
        String subtitle = d.optString("subtitle", "");
        String meta = d.optString("meta", "");
        // День плана — общий с виджетом «Проведение»: «День N/M» перед подписью.
        String dayLabel = d.optString("dayLabel", "");
        int dayIndex = Math.max(0, d.optInt("dayIndex", 0));
        int planDays = Math.max(0, d.optInt("planDays", 0));
        // Старый снапшот без title, но с днём плана: показываем хотя бы подпись дня.
        if (title.isEmpty() && !dayLabel.isEmpty()) title = dayLabel;
        String actionLabel = d.optString("actionLabel", "");
        String actionTarget = d.optString("actionTarget", "");
        String nextExercise = d.optString("nextExercise", "");
        int weekProgress = Math.max(0, Math.min(100, d.optInt("weekProgress", 0)));
        String lastSessionDate = d.optString("lastSessionDate", "");
        int lastSessionVolume = Math.max(0, d.optInt("lastSessionVolume", 0));
        int progress = Math.max(0, Math.min(100, d.optInt("progress", 0)));
        boolean live = d.optBoolean("live", false);
        String routineToday = WorkoutSnapshot.clip(d.optString("routineToday", ""), 40);
        // Рутина дня — только для не-живой сессии: идущую тренировку не перекрываем.
        String routineLine = !live && !routineToday.isEmpty()
                ? context.getString(R.string.widget_training_routine_today, routineToday)
                : "";
        if (title.isEmpty()) {
            v.setTextViewText(R.id.w_training_title, "Тренировка");
            v.setTextViewText(R.id.w_training_sub,
                    routineLine.isEmpty() ? "Откройте план недели" : routineLine);
            v.setTextViewText(R.id.w_training_meta, "Health Engine");
            v.setProgressBar(R.id.w_training_progress, 100, 0, false);
            v.setTextViewText(R.id.w_training_act, "▶ Начать");
        } else {
            v.setTextViewText(R.id.w_training_title, title);
            String subLine = subtitle.isEmpty() ? " " : subtitle;
            // Один и тот же «День N/M», что на «Проведении»: иначе два виджета
            // показывают разные тренировки на одном рабочем столе.
            if (planDays > 0) {
                subLine = "День " + (dayIndex + 1) + "/" + planDays + " · " + subLine;
            }
            if (!nextExercise.isEmpty() && live) {
                subLine = subLine + "\n next: " + nextExercise;
            }
            // Рутина дня дополняет подпись плана первой строкой (sub maxLines=2).
            if (!routineLine.isEmpty()) {
                subLine = routineLine + "\n" + subLine;
            }
            v.setTextViewText(R.id.w_training_sub, subLine);
            String stamp = "";
            long at = d.optLong("updatedAt", 0L);
            if (at > 0) {
                stamp = new java.text.SimpleDateFormat("dd.MM HH:mm", java.util.Locale.getDefault())
                        .format(new java.util.Date(at));
            }
            String metaLine = meta.isEmpty() ? stamp : (stamp.isEmpty() ? meta : meta + " · " + stamp);
            if (weekProgress > 0) {
                metaLine = (metaLine.isEmpty() ? "" : metaLine + " · ") + "нед " + weekProgress + "%";
            }
            if (!live && !lastSessionDate.isEmpty()) {
                String last = "посл. " + lastSessionDate;
                if (lastSessionVolume > 0) {
                    last = last + " · " + WorkoutSnapshot.formatVolumeWithUnit(d, lastSessionVolume);
                }
                metaLine = (metaLine.isEmpty() ? "" : metaLine + " · ") + last;
            }
            v.setTextViewText(R.id.w_training_meta, metaLine.isEmpty() ? " " : metaLine);
            v.setProgressBar(R.id.w_training_progress, 100, progress, false);
            v.setTextViewText(R.id.w_training_act, actionLabel.isEmpty() ? (live ? "+ Сет" : "▶ Начать") : actionLabel);
        }
        v.setOnClickPendingIntent(R.id.w_training_root, openApp(context, WidgetStore.TARGET_TRAINING, 11));
        v.setOnClickPendingIntent(R.id.w_training_open, openApp(context, WidgetStore.TARGET_TRAINING, 12));
        // Действие: живая сессия — быстрый сет, иначе — открыть проведение.
        String act = actionTarget.isEmpty()
                ? (live ? WidgetStore.TARGET_TRAINING_QUICK : WidgetStore.TARGET_TRAINING_RUN)
                : actionTarget;
        v.setOnClickPendingIntent(R.id.w_training_act, openApp(context, act, 13));
        if (!routineLine.isEmpty()) {
            String baseCd = context.getString(R.string.widget_training_desc);
            v.setContentDescription(R.id.w_training_root,
                    baseCd.isEmpty() ? routineLine : baseCd + ". " + routineLine);
        }
        return WidgetStyle.apply(context, v, R.id.w_training_root);
    }

    static PendingIntent openApp(Context context, String target, int code) {
        return openAppWithExtra(context, target, null, null, code);
    }

    /**
     * Уникальный requestCode на экземпляр виджета: extras не входят в
     * Intent.filterEquals, поэтому без своего кода два виджета «Итоги» (разные
     * периоды) или «Рекорд» (разные упражнения) делили бы один PendingIntent и
     * последний build() перетирал бы extras соседа.
     */
    static int widgetCode(int base, int widgetId) {
        return base * 100000 + (widgetId & 0xFFFF);
    }

    /** Тап по W2/W3: открыть «Итоги» дневника на выбранном периоде. */
    static PendingIntent openAppSummary(Context context, String period, int code) {
        return openAppWithExtra(context, WidgetStore.TARGET_TRAINING_SUMMARY,
                WidgetStore.EXTRA_SUMMARY_PERIOD, period, code);
    }

    /** Тап по W4: открыть лист упражнения из дневника. */
    static PendingIntent openAppExercise(Context context, String exercise, int code) {
        return openAppWithExtra(context, WidgetStore.TARGET_TRAINING_EXERCISE,
                WidgetStore.EXTRA_EXERCISE, exercise, code);
    }

    private static PendingIntent openAppWithExtra(Context context, String target,
                                                  String extraKey, String extraValue, int code) {
        Intent i = new Intent(context, MainActivity.class);
        i.setAction(WidgetStore.ACTION_OPEN);
        i.putExtra(WidgetStore.EXTRA_TARGET, target);
        if (extraKey != null && extraValue != null && !extraValue.isEmpty()) {
            i.putExtra(extraKey, extraValue);
        }
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, code, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
