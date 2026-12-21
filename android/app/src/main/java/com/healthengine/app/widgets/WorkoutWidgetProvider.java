package com.healthengine.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.Toast;

import com.healthengine.app.R;
import com.healthengine.app.WorkoutTileService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Homescreen-виджет «Проведение тренировки» — адаптивный (2×2 компакт, 4×1
 * полоса, 4×2 средний, 4×5+ полный со скроллящимся ListView).
 *
 * Полный layout (`widget_workout.xml`) показывает все упражнения дня через
 * {@link WorkoutItemsWidgetService}, отдых с системным Chronometer и кнопки
 * ±15/Пропустить, отмену последнего подхода и старт/финиш. Компактный/средний/
 * полоса рисуют текущее упражнение, прогресс, следующую цель, отдых и главное
 * действие без ListView. Размер выбирается по опциям AppWidgetManager, поэтому
 * `onAppWidgetOptionsChanged` перерисовывает виджет после ресайза.
 *
 * «▶ Начать» работает без открытия приложения: кладёт `workout_start` в очередь,
 * которую JS применяет при следующем запуске. «✓ Завершить» сначала открывает
 * {@link WidgetFinishConfirmActivity}: случайный тап по кнопке не должен молча
 * закрывать живую сессию — финиш ставится только после подтверждения. Снапшот
 * при этом правится оптимистично, чтобы прогресс был виден сразу.
 */
public class WorkoutWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_START = "com.healthengine.app.action.WIDGET_WORKOUT_START";
    public static final String ACTION_FINISH = "com.healthengine.app.action.WIDGET_WORKOUT_FINISH";
    /** Ночная перерисовка: «сегодня» сменилось, а updatePeriodMillis не привязан к полуночи. */
    public static final String ACTION_MIDNIGHT = "com.healthengine.app.action.WIDGET_WORKOUT_MIDNIGHT";

    private static final int C_TEXT = 0xFFE2ECFF;
    private static final int C_MUTED = 0xFF8FA3C4;
    private static final int C_ACCENT = 0xFFC9F73A;

    private static final int KIND_STRIP = 0;
    private static final int KIND_COMPACT = 1;
    private static final int KIND_MEDIUM = 2;
    private static final int KIND_LARGE = 3;

    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        updateAll(context);
        scheduleMidnight(context);
    }

    @Override
    public void onEnabled(Context context) {
        super.onEnabled(context);
        scheduleMidnight(context);
    }

    @Override
    public void onDisabled(Context context) {
        cancelMidnight(context);
        super.onDisabled(context);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        super.onDeleted(context, appWidgetIds);
        if (appWidgetIds == null) return;
        for (int id : appWidgetIds) {
            try {
                WidgetStore.clearWorkoutWidgetState(context, id);
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager mgr, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, mgr, appWidgetId, newOptions);
        try {
            mgr.updateAppWidget(appWidgetId, buildWithOptions(context, appWidgetId, newOptions));
            if (layoutKind(newOptions) == KIND_LARGE) {
                mgr.notifyAppWidgetViewDataChanged(appWidgetId, R.id.w_wo_list);
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        try {
            if (intent == null) return;
            String action = intent.getAction();
            if (ACTION_MIDNIGHT.equals(action)) {
                // One-shot будильник: перерисовали виджеты под новый день и сразу
                // поставили следующий — иначе после первой полуночи тишина.
                updateAll(context);
                scheduleMidnight(context);
            } else if (ACTION_START.equals(action)) {
                JSONObject item = new JSONObject();
                item.put("type", "workout_start");
                item.put("ts", System.currentTimeMillis());
                if (WidgetStore.enqueueWorkout(context, item) >= 0) {
                    optimisticStart(context);
                } else {
                    // Очередь не легла на диск: «● Идёт» рисовать нельзя — подходы
                    // ушли бы в сессию, которой после синка не существует.
                    Toast.makeText(context, "Не удалось сохранить старт: нет места", Toast.LENGTH_SHORT).show();
                }
                updateAll(context);
            } else if (ACTION_FINISH.equals(action)) {
                // Ветка оставлена для хостов с закэшированным PendingIntent прошлой
                // версии: новый тап по «✓ Завершить» идёт через диалог подтверждения.
                JSONObject item = new JSONObject();
                item.put("type", "workout_finish");
                item.put("ts", System.currentTimeMillis());
                if (WidgetStore.enqueueWorkout(context, item) >= 0) {
                    optimisticFinish(context);
                } else {
                    Toast.makeText(context, "Не удалось сохранить финиш: нет места", Toast.LENGTH_SHORT).show();
                }
                updateAll(context);
            }
        } catch (Exception ignored) {}
    }

    public static void updateAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, WorkoutWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                mgr.updateAppWidget(id, build(context, id));
                // Список упражнений живёт в RemoteViewsService: без notify он
                // остался бы на прежнем наборе строк после старта/подхода/финиша.
                try {
                    if (layoutKind(context, id) == KIND_LARGE) {
                        mgr.notifyAppWidgetViewDataChanged(id, R.id.w_wo_list);
                    }
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
        // «Тренировка» читает training_json — после оптимистичной правки workout
        // (или синка JS) перерисовываем и её, иначе виджеты расходятся.
        try {
            TrainingWidgetProvider.updateAll(context);
        } catch (Exception ignored) {}
        // Остальные поверхности живого слоя читают тот же workout_json.
        try {
            WorkoutLiveNotification.update(context);
        } catch (Exception ignored) {}
        try {
            QuickSetWidgetProvider.updateAll(context);
        } catch (Exception ignored) {}
        try {
            WorkoutTileService.requestUpdate(context);
        } catch (Exception ignored) {}
        try {
            WorkoutShortcuts.update(context);
        } catch (Exception ignored) {}
    }

    /**
     * Обновить только строку встроенного таймера в больших «Проведениях»
     * (таймер общий с TimerWidgetProvider, живёт в timer_json). Остальные
     * поверхности тренировки не трогаем — их состояние не менялось.
     */
    public static void refreshEmbeddedTimer(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName cn = new ComponentName(context, WorkoutWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            for (int id : ids) {
                try {
                    if (layoutKind(context, id) != KIND_LARGE) continue;
                    mgr.updateAppWidget(id, build(context, id));
                    mgr.notifyAppWidgetViewDataChanged(id, R.id.w_wo_list);
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    /**
     * Перерисовать виджеты в ближайшую локальную полночь (+5 с).
     *
     * updatePeriodMillis — 30 минут и не привязан к смене дня, поэтому «День N/M»
     * и план «на сегодня» отставали бы до получаса. setAndAllowWhileIdle — неточный
     * будильник: он не требует гранта SCHEDULE_EXACT_ALARM (на Android 12+ точный
     * тик без гранта молча не сработал бы), а сдвиг на минуты для смены дня не важен.
     */
    static void scheduleMidnight(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Calendar next = Calendar.getInstance();
            next.add(Calendar.DAY_OF_MONTH, 1);
            next.set(Calendar.HOUR_OF_DAY, 0);
            next.set(Calendar.MINUTE, 0);
            next.set(Calendar.SECOND, 5);
            next.set(Calendar.MILLISECOND, 0);
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), midnightIntent(context));
        } catch (Exception ignored) {}
    }

    /** Последний виджет снят: ночной будильник больше не нужен. */
    static void cancelMidnight(Context context) {
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(midnightIntent(context));
        } catch (Exception ignored) {}
    }

    /** PendingIntent один на все вызовы: setAndAllowWhileIdle заменяет прежнюю постановку. */
    static PendingIntent midnightIntent(Context context) {
        Intent i = new Intent(context, WorkoutWidgetProvider.class);
        i.setAction(ACTION_MIDNIGHT);
        return PendingIntent.getBroadcast(context, 85, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static RemoteViews build(Context context, int widgetId) {
        return buildWithOptions(context, widgetId, null);
    }

    private static RemoteViews buildWithOptions(Context context, int widgetId, Bundle options) {
        JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);
        int kind = layoutKind(context, widgetId);
        if (options != null) {
            int optKind = layoutKind(options);
            // Нули в newOptions (хост ещё не прислал размер) не должны сбрасывать
            // уже известный размер из getAppWidgetOptions.
            if (optKind != KIND_LARGE || hasSize(options)) kind = optKind;
        }
        try {
            if (kind == KIND_STRIP) return buildStrip(context, d);
            if (kind == KIND_COMPACT) return buildCompact(context, d);
            if (kind == KIND_MEDIUM) return buildMedium(context, d, widgetId);
        } catch (Exception ignored) {
            // Битый/неполный снапшот не должен ронять лончер — падаем в полный layout.
        }
        return buildLarge(context, d, widgetId);
    }

    private static boolean hasSize(Bundle o) {
        if (o == null) return false;
        int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        return w > 0 || h > 0;
    }

    /** Размер виджета по опциям AppWidgetManager: полоса / компакт / средний / полный. */
    static int layoutKind(Context context, int widgetId) {
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return KIND_LARGE;
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            return layoutKind(mgr.getAppWidgetOptions(widgetId));
        } catch (Exception e) {
            return KIND_LARGE;
        }
    }

    static int layoutKind(Bundle o) {
        if (o == null) return KIND_LARGE;
        int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        if (w <= 0 && h <= 0) return KIND_LARGE;
        if (h > 0 && h < 96) return KIND_STRIP;
        if (w > 0 && w < 190) return KIND_COMPACT;
        if (h > 0 && h < 230) return KIND_MEDIUM;
        return KIND_LARGE;
    }

    // ---- Large (4×5+, ListView со всеми упражнениями) ----

    private static RemoteViews buildLarge(Context context, JSONObject d, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_workout);
        long nowWall = System.currentTimeMillis();

        String title = d.optString("title", "");
        String subtitle = d.optString("subtitle", "");
        String dayLabel = d.optString("dayLabel", "");
        boolean live = d.optBoolean("live", false);
        boolean paused = d.optBoolean("paused", false);
        String startedAt = d.optString("startedAt", "");
        int setsDone = Math.max(0, d.optInt("setsDone", 0));
        int setsPlanned = Math.max(0, d.optInt("setsPlanned", 0));
        int volumeKg = Math.max(0, d.optInt("volumeKg", 0));
        int progress = Math.max(0, Math.min(100, d.optInt("progress", 0)));
        int dayIndex = Math.max(0, d.optInt("dayIndex", 0));
        int planDays = Math.max(0, d.optInt("planDays", 0));
        JSONArray exercises = d.optJSONArray("exercises");
        WorkoutSnapshot.RestInfo rest = WorkoutSnapshot.rest(d);
        WorkoutSnapshot.LastSetInfo last = WorkoutSnapshot.lastSet(d);
        boolean restActive = rest.isActive(nowWall);

        // Живая сессия: подпись считаем здесь, чтобы оптимистичные правки
        // (старт/подход) были видны без синка из WebView.
        String subLine;
        if (live) {
            subLine = setsDone + "/" + setsPlanned + " подх. · "
                    + WorkoutSnapshot.formatVolumeWithUnit(d, volumeKg);
            if (paused) subLine = "пауза · " + subLine;
        } else if (!subtitle.isEmpty()) {
            subLine = subtitle;
        } else {
            subLine = title.isEmpty() ? "Откройте план тренировок" : "План дня";
        }
        if (title.isEmpty()) {
            title = "Тренировка";
        }
        v.setTextViewText(R.id.w_wo_title, title);
        v.setTextViewText(R.id.w_wo_sub, subLine);
        v.setTextColor(R.id.w_wo_sub, live ? C_ACCENT : C_TEXT);
        v.setProgressBar(R.id.w_wo_progress, 100, progress, false);

        // «День N/M · <label>» — тот же день, что у виджета «Тренировка».
        // Подпись дня из JS уже может начинаться с «День 2 · …» — снимаем этот
        // префикс, иначе штамп читается «День 2/3 · День 2 · Верх».
        String dayInfo = planDays > 0 ? ("День " + (dayIndex + 1) + "/" + planDays) : "";
        String dayBody = stripDayPrefix(dayLabel);
        if (!dayBody.isEmpty()) dayInfo = dayInfo.isEmpty() ? dayBody : dayInfo + " · " + dayBody;
        if (!dayInfo.isEmpty()) {
            if (live && !startedAt.isEmpty()) dayInfo = dayInfo + " · с " + startedAt;
            v.setTextViewText(R.id.w_wo_stamp, dayInfo);
        } else if (live && !startedAt.isEmpty()) {
            v.setTextViewText(R.id.w_wo_stamp, "с " + startedAt);
        } else {
            v.setTextViewText(R.id.w_wo_stamp, setsPlanned > 0 ? setsPlanned + " подх." : "");
        }

        bindUndo(v, context, d, R.id.w_wo_undo, last, live);
        bindRestBox(v, context, d, rest, nowWall,
                R.id.w_wo_rest_box, R.id.w_wo_rest_label,
                R.id.w_wo_rest_chrono, R.id.w_wo_rest_static,
                true, R.id.w_wo_rest_minus, R.id.w_wo_rest_plus, R.id.w_wo_rest_skip);

        int count = exercises == null ? 0 : exercises.length();
        // Строки скроллятся обычным ListView через RemoteViewsService: фиксированных
        // пяти строк больше нет, поэтому виджет показывает все упражнения дня.
        Intent adapter = new Intent(context, WorkoutItemsWidgetService.class);
        adapter.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        adapter.setData(Uri.parse("he://wo-items/" + widgetId));
        v.setRemoteAdapter(R.id.w_wo_list, adapter);
        // Клики по строкам ListView (открыть/✓/✎) на Android 12+ не срабатывают
        // через прямой setOnClickPendingIntent во ViewService — нужен один
        // mutable-шаблон на коллекцию + fill-in intent в элементах.
        Intent itemTemplate = WorkoutActionReceiver.actionIntent(
                context, WorkoutActionReceiver.ACTION_ITEM_CLICK, "he://wo-item/" + widgetId);
        int itemPiFlags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent itemPi = PendingIntent.getBroadcast(
                context, widgetId * 100 + 350, itemTemplate, itemPiFlags);
        v.setPendingIntentTemplate(R.id.w_wo_list, itemPi);
        v.setEmptyView(R.id.w_wo_list, R.id.w_wo_empty);
        // Встроенный таймер показывается и в пустом дне (отдых/нет плана),
        // поэтому ListView остаётся видимым, когда в нём есть хотя бы он.
        boolean timerRowVisible = false;
        try {
            timerRowVisible = WidgetStore.getWorkoutTimerVisible(context, widgetId);
        } catch (Exception ignored) {}
        boolean showList = count > 0 || timerRowVisible;
        v.setViewVisibility(R.id.w_wo_list, showList ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.w_wo_empty, showList ? View.GONE : View.VISIBLE);
        if (count == 0) {
            // Пустой слот плана (день отдыха) — это не «плана нет»: иначе виджет
            // противоречит подписи «День N/M · отдых».
            String emptyText = planDays > 0
                    ? "День отдыха — упражнений нет"
                    : (title.startsWith("✓") ? "Готово к следующей тренировке" : "План не найден — откройте Тренировку");
            v.setTextViewText(R.id.w_wo_empty, emptyText);
        }

        // «▶ Начать» — по-прежнему broadcast без открытия приложения. «✓ Завершить»
        // ведёт в WidgetFinishConfirmActivity: случайный тап по кнопке не должен
        // молча закрывать живую сессию, финиш ставится только после подтверждения.
        v.setTextViewText(R.id.w_wo_action, live ? "✓ Завершить" : "▶ Начать");
        v.setTextColor(R.id.w_wo_action, live ? C_TEXT : C_ACCENT);
        if (live) {
            Intent confirm = new Intent(context, WidgetFinishConfirmActivity.class);
            confirm.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            v.setOnClickPendingIntent(R.id.w_wo_action, PendingIntent.getActivity(
                    context, 84, confirm,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        } else {
            Intent action = new Intent(context, WorkoutWidgetProvider.class);
            action.setAction(ACTION_START);
            v.setOnClickPendingIntent(R.id.w_wo_action, PendingIntent.getBroadcast(
                    context, 81, action,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        v.setContentDescription(R.id.w_wo_action,
                live ? "Завершить тренировку — откроется подтверждение" : "Начать тренировку");

        // «День ▾» — выбор дня плана до старта: RemoteViews не умеет выпадающие
        // списки, поэтому открываем диалоговую Activity. Во время живой сессии
        // день не меняем — подходы уже принадлежат текущей сессии.
        boolean canPickDay = !live && planDays > 1;
        v.setViewVisibility(R.id.w_wo_day, canPickDay ? View.VISIBLE : View.GONE);
        if (canPickDay) {
            Intent pickDay = new Intent(context, WidgetDayPickerActivity.class);
            pickDay.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            v.setOnClickPendingIntent(R.id.w_wo_day, PendingIntent.getActivity(
                    context, 86, pickDay,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            v.setContentDescription(R.id.w_wo_day, "Выбрать день плана");
        }

        v.setOnClickPendingIntent(R.id.w_wo_open,
                TrainingWidgetProvider.openApp(context, WidgetStore.TARGET_TRAINING_RUN, 82));
        v.setContentDescription(R.id.w_wo_open, "Открыть тренировку в приложении");
        v.setOnClickPendingIntent(R.id.w_wo_root,
                TrainingWidgetProvider.openApp(context, WidgetStore.TARGET_TRAINING, 83));

        String a11y = "Проведение тренировки: " + title + ", "
                + setsDone + " из " + setsPlanned + " подходов";
        if (count > 0 && exercises != null) {
            JSONObject first = exercises.optJSONObject(0);
            if (first != null) a11y = a11y + ", первое упражнение " + first.optString("name", "");
        }
        if (restActive) {
            a11y = a11y + (rest.countUp
                    ? ", секундомер " + WorkoutSnapshot.formatClock(rest.elapsedAt(nowWall))
                    : ", отдых " + WorkoutSnapshot.formatClock(rest.remainingSec(nowWall)));
        }
        v.setContentDescription(R.id.w_wo_root, a11y);
        return WidgetStyle.apply(context, v, R.id.w_wo_root);
    }

    // ---- Medium (4×2): текущее упражнение, отдых с ±15/Пропустить, действия ----

    private static RemoteViews buildMedium(Context context, JSONObject d, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_workout_medium);
        long nowWall = System.currentTimeMillis();
        boolean live = d.optBoolean("live", false);
        boolean paused = d.optBoolean("paused", false);
        String startedAt = d.optString("startedAt", "");
        String rawTitle = WorkoutSnapshot.clip(d.optString("title", ""), 60);
        int setsDone = Math.max(0, d.optInt("setsDone", 0));
        int setsPlanned = Math.max(0, d.optInt("setsPlanned", 0));
        int volumeKg = Math.max(0, d.optInt("volumeKg", 0));
        int progress = Math.max(0, Math.min(100, d.optInt("progress", 0)));
        int planDays = Math.max(0, d.optInt("planDays", 0));
        WorkoutSnapshot.RestInfo rest = WorkoutSnapshot.rest(d);
        WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(d);
        WorkoutSnapshot.LastSetInfo last = WorkoutSnapshot.lastSet(d);
        boolean restActive = rest.isActive(nowWall);
        WorkoutSnapshot.Target quick = live ? WorkoutSnapshot.currentTarget(d) : null;

        v.setTextViewText(R.id.w_wo_m_stamp, shortStamp(d, live, startedAt));
        String title = live && !cur.exerciseName.isEmpty()
                ? cur.exerciseName
                : (rawTitle.isEmpty() ? "Тренировка" : rawTitle);
        if (live && paused) title = "Пауза · " + title;
        v.setTextViewText(R.id.w_wo_m_title, title);

        String subLine;
        if (live) {
            String sets = setsPlanned > 0 ? (setsDone + "/" + setsPlanned) : String.valueOf(setsDone);
            subLine = sets + " подх. · " + WorkoutSnapshot.formatVolumeWithUnit(d, volumeKg);
        } else {
            String sub = WorkoutSnapshot.clip(d.optString("subtitle", ""), 80);
            subLine = sub.isEmpty()
                    ? (planDays > 0 ? "План дня" : "Откройте план тренировок")
                    : sub;
        }
        v.setTextViewText(R.id.w_wo_m_sub, subLine);
        v.setTextColor(R.id.w_wo_m_sub, live ? C_ACCENT : C_TEXT);
        v.setProgressBar(R.id.w_wo_m_progress, 100, progress, false);

        bindUndo(v, context, d, R.id.w_wo_m_undo, last, live);
        bindRestBox(v, context, d, rest, nowWall,
                R.id.w_wo_m_rest_box, R.id.w_wo_m_rest_label,
                R.id.w_wo_m_rest_chrono, R.id.w_wo_m_rest_static,
                true, R.id.w_wo_m_rest_minus, R.id.w_wo_m_rest_plus, R.id.w_wo_m_rest_skip);

        String targetLine;
        if (live) {
            targetLine = workTargetLine(d, cur);
            if (targetLine.isEmpty()) {
                if (!cur.nextExerciseName.isEmpty()) targetLine = "далее " + cur.nextExerciseName;
                else if (!d.optString("subtitle", "").isEmpty()) {
                    targetLine = WorkoutSnapshot.clip(d.optString("subtitle", ""), 80);
                } else targetLine = "Откройте тренировку";
            }
            if (paused) targetLine = "Пауза · " + targetLine;
        } else {
            targetLine = idleTargetLine(d);
        }
        v.setTextViewText(R.id.w_wo_m_target, targetLine);
        int targetVis = restActive ? View.GONE : View.VISIBLE;
        v.setViewVisibility(R.id.w_wo_m_target, targetVis);
        v.setViewVisibility(R.id.w_wo_m_actions, restActive ? View.GONE : View.VISIBLE);

        boolean canPickDay = !live && planDays > 1;
        v.setViewVisibility(R.id.w_wo_m_day, canPickDay ? View.VISIBLE : View.GONE);
        if (canPickDay) {
            v.setOnClickPendingIntent(R.id.w_wo_m_day, dayPickerPI(context, 94));
            v.setContentDescription(R.id.w_wo_m_day, "Выбрать день плана");
        }

        v.setViewVisibility(R.id.w_wo_m_finish, live ? View.VISIBLE : View.GONE);
        if (live) {
            v.setTextViewText(R.id.w_wo_m_finish, "✓ Завершить");
            v.setOnClickPendingIntent(R.id.w_wo_m_finish, finishConfirmPI(context, 95));
            v.setContentDescription(R.id.w_wo_m_finish, "Завершить тренировку — откроется подтверждение");
        }

        if (!live) {
            v.setTextViewText(R.id.w_wo_m_action, "▶ Начать");
            v.setTextColor(R.id.w_wo_m_action, C_ACCENT);
            v.setOnClickPendingIntent(R.id.w_wo_m_action, startPI(context, 91));
            v.setContentDescription(R.id.w_wo_m_action, "Начать тренировку");
        } else if (!restActive && quick != null && quick.valid()) {
            v.setTextViewText(R.id.w_wo_m_action, "✓ Записать");
            v.setTextColor(R.id.w_wo_m_action, C_ACCENT);
            bindSetAddTarget(v, context, R.id.w_wo_m_action, 92,
                    "he://wo-m-set/" + widgetId, quick);
            v.setContentDescription(R.id.w_wo_m_action,
                    "Записать подход: " + quick.exerciseName + ", " + WorkoutSnapshot.targetTextFor(d, quick));
        } else {
            v.setTextViewText(R.id.w_wo_m_action, "Открыть");
            v.setTextColor(R.id.w_wo_m_action, C_ACCENT);
            v.setOnClickPendingIntent(R.id.w_wo_m_action,
                    WorkoutActions.openRunPI(context, d, 92, "he://wo-m-run/" + widgetId));
            v.setContentDescription(R.id.w_wo_m_action, "Открыть тренировку");
        }

        v.setOnClickPendingIntent(R.id.w_wo_m_open,
                WorkoutActions.openRunPI(context, d, 93, "he://wo-m-open/" + widgetId));
        v.setContentDescription(R.id.w_wo_m_open, "Открыть тренировку в приложении");
        v.setOnClickPendingIntent(R.id.w_wo_m_root,
                WorkoutActions.openRunPI(context, d, 90, "he://wo-m-root/" + widgetId));

        String a11y = "Проведение тренировки: " + title + ", "
                + setsDone + " из " + setsPlanned + " подходов";
        if (restActive) {
            a11y = a11y + (rest.countUp
                    ? ", секундомер " + WorkoutSnapshot.formatClock(rest.elapsedAt(nowWall))
                    : ", отдых " + WorkoutSnapshot.formatClock(rest.remainingSec(nowWall)));
        } else if (targetLine != null && !targetLine.isEmpty()) {
            a11y = a11y + ", " + targetLine;
        }
        v.setContentDescription(R.id.w_wo_m_root, a11y);
        return WidgetStyle.apply(context, v, R.id.w_wo_m_root);
    }

    // ---- Compact (2×2): текущее упражнение, прогресс, отдых, главное действие ----

    private static RemoteViews buildCompact(Context context, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_workout_compact);
        long nowWall = System.currentTimeMillis();
        boolean live = d.optBoolean("live", false);
        boolean paused = d.optBoolean("paused", false);
        String startedAt = d.optString("startedAt", "");
        String rawTitle = WorkoutSnapshot.clip(d.optString("title", ""), 60);
        int setsDone = Math.max(0, d.optInt("setsDone", 0));
        int setsPlanned = Math.max(0, d.optInt("setsPlanned", 0));
        int volumeKg = Math.max(0, d.optInt("volumeKg", 0));
        int progress = Math.max(0, Math.min(100, d.optInt("progress", 0)));
        int planDays = Math.max(0, d.optInt("planDays", 0));
        WorkoutSnapshot.RestInfo rest = WorkoutSnapshot.rest(d);
        WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(d);
        boolean restActive = rest.isActive(nowWall);
        WorkoutSnapshot.Target quick = live ? WorkoutSnapshot.currentTarget(d) : null;

        v.setTextViewText(R.id.w_wo_c_stamp, shortStamp(d, live, startedAt));
        String title = live && !cur.exerciseName.isEmpty()
                ? cur.exerciseName
                : (rawTitle.isEmpty() ? "Тренировка" : rawTitle);
        if (live && paused) title = "Пауза · " + title;
        v.setTextViewText(R.id.w_wo_c_title, title);

        String subLine;
        if (live) {
            String sets = setsPlanned > 0 ? (setsDone + "/" + setsPlanned) : String.valueOf(setsDone);
            if (quick != null && quick.valid()) {
                subLine = sets + " · " + WorkoutSnapshot.targetTextFor(d, quick);
            } else {
                subLine = sets + " подх. · " + WorkoutSnapshot.formatVolumeWithUnit(d, volumeKg);
            }
        } else {
            subLine = idleTargetLine(d);
        }
        v.setTextViewText(R.id.w_wo_c_sub, subLine);
        v.setTextColor(R.id.w_wo_c_sub, live ? C_ACCENT : C_TEXT);
        v.setViewVisibility(R.id.w_wo_c_sub, restActive ? View.GONE : View.VISIBLE);
        v.setProgressBar(R.id.w_wo_c_progress, 100, progress, false);

        bindRestBox(v, context, d, rest, nowWall,
                R.id.w_wo_c_rest_box, R.id.w_wo_c_rest_label,
                R.id.w_wo_c_rest_chrono, R.id.w_wo_c_rest_static,
                false, 0, 0, 0);

        if (!live) {
            v.setTextViewText(R.id.w_wo_c_action, "▶ Начать");
            v.setTextColor(R.id.w_wo_c_action, C_ACCENT);
            v.setOnClickPendingIntent(R.id.w_wo_c_action, startPI(context, 71));
            v.setContentDescription(R.id.w_wo_c_action, "Начать тренировку");
        } else if (!restActive && quick != null && quick.valid()) {
            v.setTextViewText(R.id.w_wo_c_action, "✓ Записать");
            v.setTextColor(R.id.w_wo_c_action, C_ACCENT);
            bindSetAddTarget(v, context, R.id.w_wo_c_action, 72, "he://wo-c-set", quick);
            v.setContentDescription(R.id.w_wo_c_action,
                    "Записать подход: " + quick.exerciseName + ", " + WorkoutSnapshot.targetTextFor(d, quick));
        } else if (!restActive) {
            // Живая сессия без следующей цели: компакт ведёт в подтверждение финиша.
            v.setTextViewText(R.id.w_wo_c_action, "✓ Завершить");
            v.setTextColor(R.id.w_wo_c_action, C_TEXT);
            v.setOnClickPendingIntent(R.id.w_wo_c_action, finishConfirmPI(context, 72));
            v.setContentDescription(R.id.w_wo_c_action, "Завершить тренировку — откроется подтверждение");
        } else {
            v.setTextViewText(R.id.w_wo_c_action, "Открыть");
            v.setTextColor(R.id.w_wo_c_action, C_ACCENT);
            v.setOnClickPendingIntent(R.id.w_wo_c_action,
                    WorkoutActions.openRunPI(context, d, 72, "he://wo-c-open"));
            v.setContentDescription(R.id.w_wo_c_action, "Открыть тренировку");
        }

        v.setOnClickPendingIntent(R.id.w_wo_c_root,
                WorkoutActions.openRunPI(context, d, 70, "he://wo-c-root"));
        String a11y = "Проведение тренировки: " + title
                + ", " + setsDone + (setsPlanned > 0 ? " из " + setsPlanned : "") + " подходов";
        if (restActive) {
            a11y = a11y + (rest.countUp
                    ? ", секундомер " + WorkoutSnapshot.formatClock(rest.elapsedAt(nowWall))
                    : ", отдых " + WorkoutSnapshot.formatClock(rest.remainingSec(nowWall)));
        }
        v.setContentDescription(R.id.w_wo_c_root, a11y);
        return WidgetStyle.apply(context, v, R.id.w_wo_c_root);
    }

    // ---- Strip (4×1): одна строка — название/цель, отдых, кнопка ----

    private static RemoteViews buildStrip(Context context, JSONObject d) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_workout_strip);
        long nowWall = System.currentTimeMillis();
        boolean live = d.optBoolean("live", false);
        boolean paused = d.optBoolean("paused", false);
        String rawTitle = WorkoutSnapshot.clip(d.optString("title", ""), 60);
        int setsDone = Math.max(0, d.optInt("setsDone", 0));
        int setsPlanned = Math.max(0, d.optInt("setsPlanned", 0));
        int volumeKg = Math.max(0, d.optInt("volumeKg", 0));
        WorkoutSnapshot.RestInfo rest = WorkoutSnapshot.rest(d);
        WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(d);
        boolean restActive = rest.isActive(nowWall);
        WorkoutSnapshot.Target quick = live ? WorkoutSnapshot.currentTarget(d) : null;

        String title = live && !cur.exerciseName.isEmpty()
                ? cur.exerciseName
                : (rawTitle.isEmpty() ? "Тренировка" : rawTitle);
        if (live && paused) title = "Пауза · " + title;
        v.setTextViewText(R.id.w_wo_s_title, title);

        String subLine;
        if (live) {
            String sets = setsPlanned > 0 ? (setsDone + "/" + setsPlanned) : String.valueOf(setsDone);
            if (quick != null && quick.valid()) subLine = sets + " · " + WorkoutSnapshot.targetTextFor(d, quick);
            else subLine = sets + " подх. · " + WorkoutSnapshot.formatVolumeWithUnit(d, volumeKg);
        } else {
            subLine = shortStamp(d, false, "");
            if (subLine.isEmpty()) subLine = idleTargetLine(d);
        }
        v.setTextViewText(R.id.w_wo_s_sub, subLine);
        v.setViewVisibility(R.id.w_wo_s_sub, restActive ? View.GONE : View.VISIBLE);

        bindRestBox(v, context, d, rest, nowWall,
                R.id.w_wo_s_rest_box, R.id.w_wo_s_rest_label,
                R.id.w_wo_s_rest_chrono, R.id.w_wo_s_rest_static,
                false, 0, 0, 0);

        if (!live) {
            v.setTextViewText(R.id.w_wo_s_action, "▶ Начать");
            v.setTextColor(R.id.w_wo_s_action, C_ACCENT);
            v.setOnClickPendingIntent(R.id.w_wo_s_action, startPI(context, 61));
            v.setContentDescription(R.id.w_wo_s_action, "Начать тренировку");
        } else if (!restActive && quick != null && quick.valid()) {
            v.setTextViewText(R.id.w_wo_s_action, "✓ Записать");
            v.setTextColor(R.id.w_wo_s_action, C_ACCENT);
            bindSetAddTarget(v, context, R.id.w_wo_s_action, 62, "he://wo-s-set", quick);
            v.setContentDescription(R.id.w_wo_s_action,
                    "Записать подход: " + quick.exerciseName + ", " + WorkoutSnapshot.targetTextFor(d, quick));
        } else {
            v.setTextViewText(R.id.w_wo_s_action, "Открыть");
            v.setTextColor(R.id.w_wo_s_action, C_ACCENT);
            v.setOnClickPendingIntent(R.id.w_wo_s_action,
                    WorkoutActions.openRunPI(context, d, 62, "he://wo-s-open"));
            v.setContentDescription(R.id.w_wo_s_action, "Открыть тренировку");
        }

        v.setOnClickPendingIntent(R.id.w_wo_s_root,
                WorkoutActions.openRunPI(context, d, 60, "he://wo-s-root"));
        String a11y = "Проведение тренировки: " + title
                + ", " + setsDone + (setsPlanned > 0 ? " из " + setsPlanned : "") + " подходов";
        if (restActive) {
            a11y = a11y + (rest.countUp
                    ? ", секундомер " + WorkoutSnapshot.formatClock(rest.elapsedAt(nowWall))
                    : ", отдых " + WorkoutSnapshot.formatClock(rest.remainingSec(nowWall)));
        }
        v.setContentDescription(R.id.w_wo_s_root, a11y);
        return WidgetStyle.apply(context, v, R.id.w_wo_s_root);
    }

    // ---- Общие элементы адаптивных layout'ов ----

    private static String shortStamp(JSONObject d, boolean live, String startedAt) {
        int planDays = Math.max(0, d.optInt("planDays", 0));
        int dayIndex = Math.max(0, d.optInt("dayIndex", 0));
        String info;
        if (planDays > 0) {
            info = "День " + (dayIndex + 1) + "/" + planDays;
        } else {
            String label = stripDayPrefix(d.optString("dayLabel", ""));
            String rawTitle = WorkoutSnapshot.stripMarkers(d.optString("title", ""));
            info = !live && label.equals(rawTitle) ? "" : label;
        }
        if (live && startedAt != null && !startedAt.isEmpty()) {
            info = info.isEmpty() ? ("с " + startedAt) : (info + " · с " + startedAt);
        }
        return info;
    }

    private static String idleTargetLine(JSONObject d) {
        int planDays = Math.max(0, d.optInt("planDays", 0));
        String sub = WorkoutSnapshot.clip(d.optString("subtitle", ""), 80);
        if (!sub.isEmpty()) return sub;
        if (planDays > 0) return "План дня";
        String title = WorkoutSnapshot.stripMarkers(d.optString("title", ""));
        if (title.isEmpty()) return "План не найден — откройте Тренировку";
        return "Откройте план тренировок";
    }

    private static String workTargetLine(JSONObject d, WorkoutSnapshot.CurrentInfo cur) {
        if (cur == null) return "";
        String target = "";
        if (cur.validTarget()) {
            target = "цель " + WorkoutSnapshot.formatSetFor(d, cur.targetWeight, cur.targetReps, cur.bodyweight);
            if (cur.targetRir != null) target += " @ RIR " + cur.targetRir;
        }
        String prev = "";
        if (cur.hasPrev()) {
            prev = "прошлый раз " + WorkoutSnapshot.formatSetFor(d, cur.prevWeight, cur.prevReps, cur.bodyweight);
            if (cur.prevRir != null) prev += " @ RIR " + cur.prevRir;
        }
        return WorkoutSnapshot.joinNonEmpty(" · ", target, prev);
    }

    /**
     * Полоса отдыха: Chronometer с обратным отсчётом для таймера или с прямым —
     * для секундомера (системный тик, без наших секундных будильников); на паузе —
     * статичный отсчёт. Если Chronometer недоступен, показываем статичный отсчёт.
     */
    private static boolean bindRestBox(
            RemoteViews v,
            Context context,
            JSONObject d,
            WorkoutSnapshot.RestInfo rest,
            long nowWall,
            int boxId,
            int labelId,
            int chronoId,
            int staticId,
            boolean controls,
            int minusId,
            int plusId,
            int skipId) {
        if (rest == null || !rest.isActive(nowWall)) {
            try {
                v.setViewVisibility(boxId, View.GONE);
            } catch (Exception ignored) {}
            return false;
        }
        try {
            v.setViewVisibility(boxId, View.VISIBLE);
            boolean running = rest.isRunning(nowWall);
            boolean countUp = rest.countUp;
            int shownSec = countUp ? rest.elapsedAt(nowWall) : rest.remainingSec(nowWall);
            String label;
            if (countUp) {
                label = rest.sourceLabel.isEmpty() ? "Секундомер" : rest.sourceLabel;
            } else {
                label = rest.sourceLabel.isEmpty() ? "Отдых" : ("Отдых · " + rest.sourceLabel);
            }
            if (!running) label = label + " · пауза";
            v.setTextViewText(labelId, label);

            boolean chronoBound = false;
            if (running) {
                try {
                    long base = countUp
                            ? SystemClock.elapsedRealtime() - rest.elapsedMs(nowWall)
                            : SystemClock.elapsedRealtime() + rest.remainingMs(nowWall);
                    v.setChronometerCountDown(chronoId, !countUp);
                    v.setChronometer(chronoId, base, null, true);
                    chronoBound = true;
                } catch (Throwable ignored) {
                    chronoBound = false;
                }
            }
            if (chronoBound) {
                v.setViewVisibility(chronoId, View.VISIBLE);
                v.setViewVisibility(staticId, View.GONE);
            } else {
                // Пауза или Chronometer недоступен — честный статичный отсчёт.
                v.setViewVisibility(chronoId, View.GONE);
                v.setViewVisibility(staticId, View.VISIBLE);
                v.setTextViewText(staticId, WorkoutSnapshot.formatClock(shownSec));
            }

            if (controls) {
                if (countUp) {
                    // Секундомер не двигают на ±15: прячем кнопки и оставляем «Стоп».
                    if (minusId != 0) v.setViewVisibility(minusId, View.GONE);
                    if (plusId != 0) v.setViewVisibility(plusId, View.GONE);
                } else {
                    if (minusId != 0) {
                        v.setViewVisibility(minusId, View.VISIBLE);
                        Intent minus = WorkoutActionReceiver.actionIntent(
                                context, WorkoutActionReceiver.ACTION_REST_ADD, "he://wo-act/rest-minus");
                        minus.putExtra(WorkoutActionReceiver.EXTRA_DELTA_SEC, -15);
                        v.setOnClickPendingIntent(minusId, WorkoutActions.broadcastPI(context, minus, 8921));
                        v.setContentDescription(minusId, "Уменьшить отдых на 15 секунд");
                    }
                    if (plusId != 0) {
                        v.setViewVisibility(plusId, View.VISIBLE);
                        Intent plus = WorkoutActionReceiver.actionIntent(
                                context, WorkoutActionReceiver.ACTION_REST_ADD, "he://wo-act/rest-plus");
                        plus.putExtra(WorkoutActionReceiver.EXTRA_DELTA_SEC, 15);
                        v.setOnClickPendingIntent(plusId, WorkoutActions.broadcastPI(context, plus, 8922));
                        v.setContentDescription(plusId, "Увеличить отдых на 15 секунд");
                    }
                }

                if (skipId != 0) {
                    v.setViewVisibility(skipId, View.VISIBLE);
                    Intent skip = WorkoutActionReceiver.actionIntent(
                            context, WorkoutActionReceiver.ACTION_REST_SKIP, "he://wo-act/rest-skip");
                    v.setOnClickPendingIntent(skipId, WorkoutActions.broadcastPI(context, skip, 8923));
                    v.setTextViewText(skipId, countUp ? "Стоп" : "Пропустить");
                    v.setContentDescription(skipId,
                            countUp ? "Остановить секундомер" : "Пропустить отдых");
                }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static void bindUndo(
            RemoteViews v,
            Context context,
            JSONObject d,
            int undoId,
            WorkoutSnapshot.LastSetInfo last,
            boolean live) {
        boolean show = live && (d.optBoolean("canUndo", false) || last != null);
        try {
            v.setViewVisibility(undoId, show ? View.VISIBLE : View.GONE);
            if (show) {
                Intent undo = WorkoutActionReceiver.actionIntent(
                        context, WorkoutActionReceiver.ACTION_SET_UNDO, "he://wo-act/undo");
                v.setOnClickPendingIntent(undoId, WorkoutActions.broadcastPI(context, undo, 8924));
                v.setContentDescription(undoId, "Отменить последний подход");
            }
        } catch (Exception ignored) {}
    }

    private static void bindSetAddTarget(
            RemoteViews v,
            Context context,
            int viewId,
            int requestCode,
            String dataUri,
            WorkoutSnapshot.Target target) {
        if (target == null || !target.valid()) return;
        Intent add = WorkoutActionReceiver.actionIntent(
                context, WorkoutActionReceiver.ACTION_SET_ADD, dataUri);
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
        v.setOnClickPendingIntent(viewId, WorkoutActions.broadcastPI(context, add, requestCode));
    }

    private static PendingIntent startPI(Context context, int requestCode) {
        Intent action = new Intent(context, WorkoutWidgetProvider.class);
        action.setAction(ACTION_START);
        action.setData(Uri.parse("he://wo-start/" + requestCode));
        return PendingIntent.getBroadcast(context, requestCode, action,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent finishConfirmPI(Context context, int requestCode) {
        Intent confirm = new Intent(context, WidgetFinishConfirmActivity.class);
        confirm.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        confirm.setData(Uri.parse("he://wo-finish/" + requestCode));
        return PendingIntent.getActivity(context, requestCode, confirm,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent dayPickerPI(Context context, int requestCode) {
        Intent pickDay = new Intent(context, WidgetDayPickerActivity.class);
        pickDay.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        pickDay.setData(Uri.parse("he://wo-day/" + requestCode));
        return PendingIntent.getActivity(context, requestCode, pickDay,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /**
     * После нативного тапа «＋/Старт/Завершить» виджеты «Тренировка» и
     * «Проведение» должны говорить одно и то же. Оба читают РАЗНЫЕ ключи
     * (`training_json` и `workout_json`), поэтому оптимистичную правку
     * workout-снапшота зеркалим в training-снапшот: live/прогресс/подписи
     * кнопки и день плана. Следующий синк из WebView всё равно заменит оба
     * снапшота авторитетными данными.
     */
    static void syncTrainingFromWorkout(Context context, boolean finished) {
        try {
            JSONObject w = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);
            JSONObject t = WidgetStore.getJson(context, WidgetStore.KEY_TRAINING);
            boolean live = w.optBoolean("live", false);
            int progress = Math.max(0, Math.min(100, w.optInt("progress", 0)));
            int setsDone = Math.max(0, w.optInt("setsDone", 0));
            int setsPlanned = Math.max(0, w.optInt("setsPlanned", 0));
            int volumeKg = Math.max(0, w.optInt("volumeKg", 0));
            String title = w.optString("title", "");
            String subtitle = w.optString("subtitle", "");

            if (!title.isEmpty()) t.put("title", title);
            // Живая подпись считается так же, как в build() «Проведения»: иначе
            // «Тренировка» показывала бы план-подпись вместо «N/M подх. · V кг».
            if (live) {
                t.put("subtitle", setsDone + "/" + setsPlanned + " подх. · "
                        + WorkoutSnapshot.formatVolumeWithUnit(w, volumeKg));
            } else if (!subtitle.isEmpty()) {
                t.put("subtitle", subtitle);
            }
            t.put("live", live);
            t.put("progress", progress);
            t.put("actionLabel", live ? "+ Сет" : "▶ Начать");
            t.put("actionTarget", live ? WidgetStore.TARGET_TRAINING_QUICK : WidgetStore.TARGET_TRAINING_RUN);
            t.put("meta", WorkoutSnapshot.formatVolumeWithUnit(w, volumeKg) + " · " + progress + "%");
            if (w.has("units")) t.put("units", WorkoutSnapshot.isImperial(w) ? "imperial" : "metric");
            t.put("nextExercise", nextExerciseName(w));
            // День плана — тот же, что у «Проведения»: виджет «Тренировка» рисует
            // «День N/M» и не расходится с соседним виджетом.
            if (w.has("dayLabel")) t.put("dayLabel", w.optString("dayLabel", ""));
            if (w.has("dayIndex")) t.put("dayIndex", Math.max(0, w.optInt("dayIndex", 0)));
            if (w.has("planDays")) t.put("planDays", Math.max(0, w.optInt("planDays", 0)));
            // Финиш: подпись «Ждём синк с плеера…» уже лежит в workout.subtitle;
            // счётчики не обещаем сохранёнными, но и не оставляем «+ Сет».
            if (finished) {
                t.put("live", false);
                t.put("progress", 0);
                t.put("actionLabel", "▶ Начать");
                t.put("actionTarget", WidgetStore.TARGET_TRAINING_RUN);
            }
            t.put("updatedAt", System.currentTimeMillis());
            WidgetStore.putJson(context, WidgetStore.KEY_TRAINING, t);
        } catch (Exception ignored) {}
    }

    /** «День 2 · Верх» → «Верх»: номер дня уже печатает штамп «День N/M». */
    private static String stripDayPrefix(String label) {
        String s = label == null ? "" : label.trim();
        return s.replaceFirst("^День\\s*\\d+(\\s*/\\s*\\d+)?\\s*[·:–—-]?\\s*", "").trim();
    }

    /** Первое упражнение с незакрытым планом, иначе первое в списке. */
    private static String nextExerciseName(JSONObject w) {
        try {
            WorkoutSnapshot.CurrentInfo cur = WorkoutSnapshot.current(w);
            if (!cur.nextExerciseName.isEmpty()) return cur.nextExerciseName;
            JSONArray list = w.optJSONArray("exercises");
            if (list == null) return cur.exerciseName;
            String first = "";
            for (int i = 0; i < list.length(); i++) {
                JSONObject ex = list.optJSONObject(i);
                if (ex == null) continue;
                String name = ex.optString("name", "");
                if (first.isEmpty()) first = name;
                if (ex.optBoolean("isNext", false)) return name;
                int done = Math.max(0, ex.optInt("done", 0));
                int planned = Math.max(0, ex.optInt("planned", 0));
                if (planned <= 0 || done < planned) return name;
            }
            return first;
        } catch (Exception ignored) {
            return "";
        }
    }

    /** Сессия запущена: до синка с JS показываем «идёт». */
    static void optimisticStart(Context context) {
        try {
            JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);
            d.put("live", true);
            d.put("startedAt", new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date()));
            // Новая тренировка не наследует прогресс/тоннаж прошлой: иначе до синка
            // виджет показывал «12/12» и 100% под новым стартом.
            d.put("setsDone", 0);
            d.put("volumeKg", 0);
            d.put("progress", 0);
            d.put("paused", false);
            d.put("canUndo", false);
            d.remove("rest");
            d.remove("lastSet");
            JSONArray exs = d.optJSONArray("exercises");
            if (exs != null) {
                for (int i = 0; i < exs.length(); i++) {
                    JSONObject ex = exs.optJSONObject(i);
                    if (ex != null) ex.put("done", 0);
                }
                d.put("exercises", exs);
            }
            String title = d.optString("title", "");
            if (!title.startsWith("● ")) d.put("title", "● " + title.replace("✓ ", "").trim());
            WidgetStore.putJson(context, WidgetStore.KEY_WORKOUT, d);
            syncTrainingFromWorkout(context, false);
        } catch (Exception ignored) {}
    }

    /** Сессия завершена: до синка показываем отметку, а не «идёт». */
    static void optimisticFinish(Context context) {
        try {
            JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);
            d.put("live", false);
            d.put("paused", false);
            d.put("progress", 0);
            d.put("canUndo", false);
            d.remove("rest");
            d.remove("lastSet");
            d.put("title", "✓ " + d.optString("title", "").replace("● ", "").replace("✓ ", "").trim());
            // Не обещаем "сохранена": сессию закрывает и записывает плеер, до синка
            // подписываем ожидание (иначе подходы окажутся на момент, когда их ещё нет).
            d.put("subtitle", "Ждём синк с плеера…");
            WidgetStore.putJson(context, WidgetStore.KEY_WORKOUT, d);
            syncTrainingFromWorkout(context, true);
        } catch (Exception ignored) {}
    }

    /**
     * «＋» строки списка: снапшот пометил упражнение как bodyweight — редактор
     * подхода получит EXTRA_BODYWEIGHT и разрешит вес 0 («свой вес»).
     */
    static void putBodyweightExtra(Intent intent, JSONObject exercise) {
        if (intent == null || exercise == null) return;
        if (exercise.optBoolean("bodyweight", false)) {
            intent.putExtra(WidgetQuickAddActivity.EXTRA_BODYWEIGHT, true);
        }
    }

    /**
     * Подход записан с виджета: инкремент прогресса и объёма до синка с JS.
     * Возврат объёма — weight × reps, как в журнале тренировок.
     */
    static void optimisticSet(Context context, String exerciseName, double weight, int reps) {
        try {
            JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);
            JSONArray list = d.optJSONArray("exercises");
            if (list != null) {
                for (int i = 0; i < list.length(); i++) {
                    JSONObject ex = list.optJSONObject(i);
                    if (ex == null) continue;
                    if (!exerciseName.equals(ex.optString("name", ""))) continue;
                    ex.put("done", Math.max(0, ex.optInt("done", 0)) + 1);
                    // Дробный вес (12.5 кг на гантелях) не округляем до 13: снапшот
                    // и диалог должны показывать то же число.
                    ex.put("weight", Math.max(0, weight));
                    ex.put("reps", Math.max(0, reps));
                    list.put(i, ex);
                    break;
                }
                d.put("exercises", list);
            }
            int done = Math.max(0, d.optInt("setsDone", 0)) + 1;
            int planned = Math.max(0, d.optInt("setsPlanned", 0));
            d.put("setsDone", done);
            // Свой вес (weight 0) добавляет 0 кг: подход считается, тоннаж — нет.
            d.put("volumeKg", Math.max(0, d.optInt("volumeKg", 0)) + (int) Math.round(Math.max(0, weight) * Math.max(0, reps)));
            d.put("progress", planned > 0 ? Math.min(100, Math.round(done * 100f / planned)) : 100);
            WidgetStore.putJson(context, WidgetStore.KEY_WORKOUT, d);
            syncTrainingFromWorkout(context, false);
        } catch (Exception ignored) {}
    }
}
