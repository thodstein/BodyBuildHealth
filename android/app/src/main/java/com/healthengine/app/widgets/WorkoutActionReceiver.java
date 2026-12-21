package com.healthengine.app.widgets;

import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.SystemClock;
import android.widget.Toast;

import com.healthengine.app.MainActivity;
import com.healthengine.app.R;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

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
    public static final String EXTRA_WIDGET_ID = "widgetId";
    public static final String EXTRA_DRAFT_OP = "draftOp";
    /** baseKey рендера встроенного редактора: защита от двойного/устаревшего тапа. */
    public static final String EXTRA_DRAFT_BASE = "draftBase";
    public static final String EXTRA_TIMER_CMD = "timerCmd";
    public static final String EXTRA_TIMER_SECONDS = "timerSeconds";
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

    /** Защита от двойного тапа по «✓»: окно как у WidgetQuickAddActivity. */
    private static final long SAVE_DEBOUNCE_MS = 700;
    private static final Map<String, Long> LAST_SAVE_AT = new HashMap<>();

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

    /** Один шаблон ListView обслуживает действия строк (open/add/edit/pick/draft/timer/configure). */
    private static void handleItemClick(Context context, Intent intent) {
        String kind = intent.getStringExtra(EXTRA_ITEM_KIND);
        if ("pick".equals(kind)) {
            handlePick(context, intent);
            WorkoutActions.refreshAll(context);
            return;
        }
        if ("draft".equals(kind)) {
            handleDraft(context, intent);
            WorkoutActions.refreshAll(context);
            return;
        }
        if ("timer".equals(kind)) {
            // handleCmd сам обновляет TimerWidgetProvider и встроенную строку
            // «Проведения» (refreshEmbeddedTimer); workout_json не меняется.
            handleTimer(context, intent);
            return;
        }
        if ("configure".equals(kind)) {
            handleConfigure(context, intent);
            return;
        }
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
        if (name.isEmpty() || reps <= 0 || !Double.isFinite(weight) || weight < 0
                || (weight <= 0 && !bodyweight)) {
            Toast.makeText(context, "Укажите вес и повторы", Toast.LENGTH_SHORT).show();
            return;
        }
        int setNumber = Math.max(0, intent.getIntExtra(EXTRA_SET_NUMBER, 0));
        String setType = intent.getStringExtra(EXTRA_SET_TYPE);
        String side = intent.getStringExtra(EXTRA_SIDE);
        // Двойной тап по «✓» до перерисовки не должен записать тот же сет дважды.
        String data = intent.getDataString() == null ? "" : intent.getDataString();
        String debounceKey = "set:" + data + ":" + name + ":" + setNumber;
        if (isRecentSave(debounceKey)) return;
        // One-tap «✓» пишет план: RIR цели — прескрипция, а не измерение.
        boolean ok = WorkoutActions.enqueueSetAdd(
                context,
                name,
                Math.min(500, weight),
                Math.min(100, reps),
                null,
                true,
                setNumber,
                bodyweight,
                setType,
                side);
        if (!ok) {
            Toast.makeText(context, "Не удалось сохранить подход: нет места", Toast.LENGTH_SHORT).show();
        } else {
            markSaved(debounceKey);
        }
    }

    /** Строка списка «✎»: выбрать упражнение для встроенного редактора виджета. */
    private static void handlePick(Context context, Intent intent) {
        int widgetId = intent.getIntExtra(EXTRA_WIDGET_ID, -1);
        String exercise = intent.getStringExtra(EXTRA_EXERCISE);
        WorkoutInlineState.selectExercise(context, widgetId, exercise);
    }

    /**
     * Встроенный редактор подхода: шаги −/+ веса/повторов, RIR и «✓ Записать».
     * Запись идёт тем же ACK-путём workout_queue, что и one-tap «✓».
     */
    private static void handleDraft(Context context, Intent intent) {
        int widgetId = intent.getIntExtra(EXTRA_WIDGET_ID, -1);
        String op = intent.getStringExtra(EXTRA_DRAFT_OP);
        if (widgetId < 0 || op == null) return;
        String expectedBase = intent.getStringExtra(EXTRA_DRAFT_BASE);
        JSONObject snapshot = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);
        if (!WorkoutInlineState.OP_SAVE.equals(op)) {
            WorkoutInlineState.applyOp(context, snapshot, widgetId, op, expectedBase);
            return;
        }
        String debounceKey = "draft:" + widgetId;
        if (isRecentSave(debounceKey)) return;
        WorkoutInlineState.SaveResult res =
                WorkoutInlineState.saveSet(context, snapshot, widgetId, expectedBase);
        if (res.code == WorkoutInlineState.SAVE_STALE) {
            // Подход уже записан этим же тапом (или цель сменилась) — молча no-op.
            return;
        }
        if (res.code == WorkoutInlineState.SAVE_OK) {
            // Окно дебаунса ставим только после успешной записи: отклонённый
            // подход (нет веса/повторов/места) можно сразу исправить и повторить.
            markSaved(debounceKey);
            String weight = WorkoutSnapshot.formatWeightFor(snapshot, res.weightKg);
            int msg = res.imperial ? R.string.nut_qa_toast_set_added_lb : R.string.nut_qa_toast_set_added;
            Toast.makeText(context, context.getString(msg, weight, res.reps), Toast.LENGTH_SHORT).show();
        } else if (res.code == WorkoutInlineState.SAVE_WEIGHT_REQUIRED) {
            Toast.makeText(context, context.getString(R.string.nut_qa_error_weight_required), Toast.LENGTH_SHORT).show();
        } else if (res.code == WorkoutInlineState.SAVE_REPS_REQUIRED) {
            Toast.makeText(context, context.getString(R.string.nut_qa_error_reps_required), Toast.LENGTH_SHORT).show();
        } else if (res.code == WorkoutInlineState.SAVE_QUEUE_FULL) {
            Toast.makeText(context, context.getString(R.string.nut_qa_toast_set_queue_full), Toast.LENGTH_SHORT).show();
        } else {
            Toast.makeText(context, context.getString(R.string.widget_workout_ed_no_exercise), Toast.LENGTH_SHORT).show();
        }
    }

    /** Встроенный таймер: общее состояние timer_json с отдельным виджетом «Таймер». */
    private static void handleTimer(Context context, Intent intent) {
        String cmd = intent.getStringExtra(EXTRA_TIMER_CMD);
        int seconds = intent.getIntExtra(EXTRA_TIMER_SECONDS, 0);
        if (cmd != null) TimerWidgetProvider.handleCmd(context, cmd, seconds);
    }

    /** «⚙» во встроенном таймере: настройка этого экземпляра виджета. */
    private static void handleConfigure(Context context, Intent intent) {
        int widgetId = intent.getIntExtra(EXTRA_WIDGET_ID, -1);
        if (widgetId < 0) return;
        try {
            Intent cfg = new Intent(context, WidgetWorkoutConfigActivity.class);
            cfg.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            cfg.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            context.startActivity(cfg);
        } catch (Exception ignored) {}
    }

    /** Один и тот же подход/цель нельзя записать дважды в окне 700 мс. */
    private static synchronized boolean isRecentSave(String key) {
        String k = key == null ? "set" : key;
        Long prev = LAST_SAVE_AT.get(k);
        return prev != null && SystemClock.elapsedRealtime() - prev < SAVE_DEBOUNCE_MS;
    }

    private static synchronized void markSaved(String key) {
        LAST_SAVE_AT.put(key == null ? "set" : key, SystemClock.elapsedRealtime());
    }
}
