package com.healthengine.app.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

import com.healthengine.app.MainActivity;
import com.healthengine.app.R;

import org.json.JSONObject;

/**
 * Виджет «Быстрый сет»: один тап — следующий подход или старт тренировки.
 *
 * Живая сессия и есть валидная цель (current/nextSet/lastSet/план) → тап
 * пишет `set_add` через {@link WorkoutActionReceiver} (очередь + оптимистичный
 * снапшот, без открытия приложения). Живая сессия без цели → открывает
 * проведение. Нет сессии → {@link WidgetStartWorkoutActivity} ставит
 * `workout_start` в очередь и открывает проведение тренировки.
 */
public class QuickSetWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, QuickSetWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                mgr.updateAppWidget(id, build(context));
            }
        } catch (Exception ignored) {}
    }

    static RemoteViews build(Context context) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_quickset);
        JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);
        long nowWall = System.currentTimeMillis();
        boolean live = d.optBoolean("live", false);
        WorkoutSnapshot.RestInfo rest = WorkoutSnapshot.rest(d);
        boolean restActive = rest.isActive(nowWall);
        WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(d);
        WorkoutSnapshot.Target target = live ? WorkoutSnapshot.currentTarget(d) : WorkoutSnapshot.nextTarget(d);
        boolean canSet = live && target != null && target.valid();

        String title;
        String sub;
        String actLabel;
        PendingIntent actionPI;
        String desc;

        if (live) {
            String targetStr = target != null && target.valid() ? WorkoutSnapshot.targetTextFor(d, target) : "";
            title = !cur.exerciseName.isEmpty()
                    ? cur.exerciseName
                    : (target != null && target.exerciseName != null && !target.exerciseName.isEmpty()
                    ? target.exerciseName
                    : "Тренировка идёт");
            if (restActive) {
                String restTxt = rest.countUp
                        ? "Секундомер " + WorkoutSnapshot.formatClock(rest.elapsedAt(nowWall))
                        : "Отдых " + WorkoutSnapshot.formatClock(rest.remainingSec(nowWall));
                if (!rest.isRunning(nowWall)) restTxt += " · пауза";
                sub = targetStr.isEmpty() ? restTxt : (restTxt + " · " + targetStr);
            } else if (canSet) {
                String sn = target.setNumber > 0
                        ? ("Подход " + target.setNumber + (target.setTotal > 0 ? "/" + target.setTotal : "") + " · ")
                        : "";
                sub = sn + targetStr;
            } else {
                sub = "Открыть тренировку";
            }
            if (canSet) {
                actLabel = "✓ " + targetStr;
                Intent add = WorkoutActionReceiver.actionIntent(
                        context, WorkoutActionReceiver.ACTION_SET_ADD, "he://quickset/set");
                add.putExtra(WorkoutActionReceiver.EXTRA_EXERCISE, target.exerciseName);
                add.putExtra(WorkoutActionReceiver.EXTRA_WEIGHT, target.weight);
                add.putExtra(WorkoutActionReceiver.EXTRA_REPS, target.reps);
                add.putExtra(WorkoutActionReceiver.EXTRA_RIR, target.rir == null ? -1 : target.rir);
                add.putExtra(WorkoutActionReceiver.EXTRA_SET_NUMBER, target.setNumber);
                if (target.bodyweight) add.putExtra(WorkoutActionReceiver.EXTRA_BODYWEIGHT, true);
                if (target.setType != null && !target.setType.isEmpty()) {
                    add.putExtra(WorkoutActionReceiver.EXTRA_SET_TYPE, target.setType);
                }
                if (target.side != null && !target.side.isEmpty()) {
                    add.putExtra(WorkoutActionReceiver.EXTRA_SIDE, target.side);
                }
                actionPI = WorkoutActions.broadcastPI(context, add, 22);
                desc = "Записать подход: " + title + ", " + targetStr;
            } else {
                actLabel = "Открыть →";
                actionPI = WorkoutActions.openRunPI(context, d, 22, "he://quickset/open");
                desc = "Открыть тренировку";
            }
        } else {
            String day = idleDayLabel(d);
            title = day.isEmpty() ? "Тренировка" : day;
            String targetStr = target != null && target.valid() ? WorkoutSnapshot.targetTextFor(d, target) : "";
            if (target != null && target.valid()) {
                sub = target.exerciseName + " · " + targetStr;
            } else {
                String s = WorkoutSnapshot.clip(d.optString("subtitle", ""), 48);
                sub = s.isEmpty() ? "План дня" : s;
            }
            actLabel = "▶ Начать";
            Intent start = new Intent(context, WidgetStartWorkoutActivity.class);
            start.setData(Uri.parse("he://quickset/start"));
            start.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            actionPI = PendingIntent.getActivity(context, 22, start,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            desc = "Начать тренировку";
        }

        v.setTextViewText(R.id.w_quickset_title, title);
        v.setTextViewText(R.id.w_quickset_sub, sub);
        v.setTextViewText(R.id.w_quickset_act, actLabel);
        v.setOnClickPendingIntent(R.id.w_quickset_root, actionPI);
        v.setOnClickPendingIntent(R.id.w_quickset_act, actionPI);
        v.setContentDescription(R.id.w_quickset_root, "Быстрый сет: " + title + ", " + sub + ". " + desc);
        v.setContentDescription(R.id.w_quickset_act, desc);
        return WidgetStyle.apply(context, v, R.id.w_quickset_root);
    }

    private static String idleDayLabel(JSONObject d) {
        int planDays = Math.max(0, d.optInt("planDays", 0));
        int dayIndex = Math.max(0, d.optInt("dayIndex", 0));
        String label = WorkoutSnapshot.stripDayPrefix(d.optString("dayLabel", ""));
        if (planDays > 0) {
            String s = "День " + (Math.min(planDays - 1, dayIndex) + 1) + "/" + planDays;
            return label.isEmpty() ? s : (s + " · " + label);
        }
        return label;
    }

    static PendingIntent openApp(Context context, String target, int code) {
        Intent i = new Intent(context, MainActivity.class);
        i.setAction(WidgetStore.ACTION_OPEN);
        i.putExtra(WidgetStore.EXTRA_TARGET, target);
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, code, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
