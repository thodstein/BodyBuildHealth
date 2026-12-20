package com.healthengine.app.widgets;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;

import com.healthengine.app.MainActivity;

/**
 * Приёмник действий тренировки с виджетов, live-уведомления и быстрого сета.
 *
 * Каждое действие кладёт элемент в `workout_queue` (ACK-протокол как у
 * `workout_start`/`workout_finish`/`set_add`) и оптимистично правит
 * `workout_json`; затем перерисовывает виджеты/уведомление/плитку/шорткаты.
 * Явный intent (component = этот класс) из PendingIntent, поэтому receiver
 * не экспортируется наружу.
 */
public class WorkoutActionReceiver extends BroadcastReceiver {

    public static final String ACTION_REST_ADD = "com.healthengine.app.action.WORKOUT_REST_ADD";
    public static final String ACTION_REST_SKIP = "com.healthengine.app.action.WORKOUT_REST_SKIP";
    public static final String ACTION_SET_ADD = "com.healthengine.app.action.WORKOUT_SET_ADD";
    public static final String ACTION_SET_UNDO = "com.healthengine.app.action.WORKOUT_SET_UNDO";
    public static final String ACTION_PAUSE = "com.healthengine.app.action.WORKOUT_PAUSE";
    public static final String ACTION_DISMISS_DONE = "com.healthengine.app.action.WORKOUT_DISMISS_DONE";
    /** Клик по строке ListView большого виджета (fill-in intent: open / add / edit). */
    public static final String ACTION_ITEM_CLICK = "com.healthengine.app.action.WORKOUT_ITEM_CLICK";

    public static final String EXTRA_ITEM_KIND = "itemKind";
    public static final String EXTRA_DELTA_SEC = "deltaSec";
    public static final String EXTRA_PAUSED = "paused";
    public static final String EXTRA_EXERCISE = "exerciseName";
    public static final String EXTRA_WEIGHT = "weight";
    public static final String EXTRA_REPS = "reps";
    /** −1 (или отсутствует) — RIR не задан, не выдумываем 0 «до отказа». */
    public static final String EXTRA_RIR = "rir";
    public static final String EXTRA_SET_NUMBER = "setNumber";
    public static final String EXTRA_BODYWEIGHT = "bodyweight";
    public static final String EXTRA_SET_TYPE = "setType";
    public static final String EXTRA_SIDE = "side";

    static Intent actionIntent(Context ctx, String action, String dataUri) {
        Intent i = new Intent(ctx, WorkoutActionReceiver.class);
        i.setAction(action);
        i.setData(Uri.parse(dataUri));
        return i;
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;
        try {
            if (ACTION_DISMISS_DONE.equals(action)) {
                WorkoutLiveNotification.cancelCompletion(context);
                return;
            }
            if (ACTION_ITEM_CLICK.equals(action)) {
                handleItemClick(context, intent);
                return;
            }
            if (ACTION_REST_ADD.equals(action)) {
                int delta = intent.getIntExtra(EXTRA_DELTA_SEC, 0);
                if (delta != 0) WorkoutActions.enqueueRestAdd(context, delta);
            } else if (ACTION_REST_SKIP.equals(action)) {
                WorkoutActions.enqueueRestSkip(context);
            } else if (ACTION_PAUSE.equals(action)) {
                WorkoutActions.enqueuePause(context, intent.getBooleanExtra(EXTRA_PAUSED, true));
            } else if (ACTION_SET_ADD.equals(action)) {
                handleSetAdd(context, intent);
            } else if (ACTION_SET_UNDO.equals(action)) {
                if (!WorkoutActions.enqueueSetUndo(context)) {
                    Toast.makeText(context, "Нечего отменять", Toast.LENGTH_SHORT).show();
                }
            } else {
                return;
            }
            WorkoutActions.refreshAll(context);
        } catch (Exception ignored) {
            // Действие с рабочего стола/шторки не должно ронять процесс.
        }
    }

    /** Один шаблон ListView обслуживает три действия строки через fill-in intent. */
    private static void handleItemClick(Context context, Intent intent) {
        String kind = intent.getStringExtra(EXTRA_ITEM_KIND);
        if ("add".equals(kind)) {
            handleSetAdd(context, intent);
            WorkoutActions.refreshAll(context);
            return;
        }
        if ("edit".equals(kind)) {
            try {
                Intent editor = new Intent(context, WidgetQuickAddActivity.class);
                editor.setAction(WidgetQuickAddActivity.ACTION_SET);
                if (intent.getExtras() != null) editor.putExtras(intent.getExtras());
                editor.putExtra(WidgetQuickAddActivity.EXTRA_KIND, WidgetQuickAddActivity.KIND_SET);
                editor.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                context.startActivity(editor);
            } catch (Exception ignored) {}
            return;
        }
        // По умолчанию — открыть проведение на дне и упражнении строки.
        try {
            Intent open = new Intent(context, MainActivity.class);
            open.setAction(WidgetStore.ACTION_OPEN);
            open.putExtra(WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_TRAINING_RUN);
            if (intent.hasExtra(WidgetStore.EXTRA_DAY_INDEX)) {
                open.putExtra(WidgetStore.EXTRA_DAY_INDEX,
                        intent.getIntExtra(WidgetStore.EXTRA_DAY_INDEX, -1));
            }
            String exercise = intent.getStringExtra(WidgetStore.EXTRA_EXERCISE);
            if (exercise != null && !exercise.trim().isEmpty()) {
                open.putExtra(WidgetStore.EXTRA_EXERCISE, exercise.trim());
            }
            open.setData(android.net.Uri.parse("he://wo-row-open/" + System.currentTimeMillis()));
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            context.startActivity(open);
        } catch (Exception ignored) {}
    }

    private static void handleSetAdd(Context context, Intent intent) {
        String name = intent.getStringExtra(EXTRA_EXERCISE);
        name = name == null ? "" : name.trim();
        double weight = intent.getDoubleExtra(EXTRA_WEIGHT, 0);
        int reps = intent.getIntExtra(EXTRA_REPS, 0);
        boolean bodyweight = intent.getBooleanExtra(EXTRA_BODYWEIGHT, false);
        int rirRaw = intent.getIntExtra(EXTRA_RIR, -1);
        Integer rir = (rirRaw >= 0 && rirRaw <= 10) ? Integer.valueOf(rirRaw) : null;
        if (name.isEmpty() || reps <= 0 || !Double.isFinite(weight) || weight < 0
                || (weight <= 0 && !bodyweight)) {
            Toast.makeText(context, "Укажите вес и повторы", Toast.LENGTH_SHORT).show();
            return;
        }
        int setNumber = Math.max(0, intent.getIntExtra(EXTRA_SET_NUMBER, 0));
        String setType = intent.getStringExtra(EXTRA_SET_TYPE);
        String side = intent.getStringExtra(EXTRA_SIDE);
        boolean ok = WorkoutActions.enqueueSetAdd(
                context,
                name,
                Math.min(500, weight),
                Math.min(100, reps),
                rir,
                setNumber,
                bodyweight,
                setType,
                side);
        if (!ok) {
            Toast.makeText(context, "Не удалось сохранить подход: нет места", Toast.LENGTH_SHORT).show();
        }
    }
}
