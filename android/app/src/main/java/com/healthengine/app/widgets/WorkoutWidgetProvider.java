package com.healthengine.app.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.Toast;

import com.healthengine.app.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/**
 * Homescreen-виджет «Проведение тренировки».
 *
 * Показывает упражнения назначенной на сегодня сессии (живой или из плана
 * `he_pl_runtime`) и даёт записать подход прямо с рабочего стола: «＋» в строке
 * открывает {@link WidgetQuickAddActivity} с весом/повторами/RIR/RPE, техникой,
 * паузой и заметкой — тем же набором параметров, что и в проведении тренировки.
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
                    mgr.notifyAppWidgetViewDataChanged(id, R.id.w_wo_list);
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
        // «Тренировка» читает training_json — после оптимистичной правки workout
        // (или синка JS) перерисовываем и её, иначе виджеты расходятся.
        try {
            TrainingWidgetProvider.updateAll(context);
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
                        + NutritionWidgetProvider.formatNum(volumeKg) + " кг");
            } else if (!subtitle.isEmpty()) {
                t.put("subtitle", subtitle);
            }
            t.put("live", live);
            t.put("progress", progress);
            t.put("actionLabel", live ? "+ Сет" : "▶ Начать");
            t.put("actionTarget", live ? WidgetStore.TARGET_TRAINING_QUICK : WidgetStore.TARGET_TRAINING_RUN);
            t.put("meta", volumeKg + " кг · " + progress + "%");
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
            JSONArray list = w.optJSONArray("exercises");
            if (list == null) return "";
            String first = "";
            for (int i = 0; i < list.length(); i++) {
                JSONObject ex = list.optJSONObject(i);
                if (ex == null) continue;
                String name = ex.optString("name", "");
                if (first.isEmpty()) first = name;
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
            d.put("progress", 0);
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

    static RemoteViews build(Context context, int widgetId) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_workout);
        JSONObject d = WidgetStore.getJson(context, WidgetStore.KEY_WORKOUT);

        String title = d.optString("title", "");
        String subtitle = d.optString("subtitle", "");
        String dayLabel = d.optString("dayLabel", "");
        boolean live = d.optBoolean("live", false);
        String startedAt = d.optString("startedAt", "");
        int setsDone = Math.max(0, d.optInt("setsDone", 0));
        int setsPlanned = Math.max(0, d.optInt("setsPlanned", 0));
        int volumeKg = Math.max(0, d.optInt("volumeKg", 0));
        int progress = Math.max(0, Math.min(100, d.optInt("progress", 0)));
        int dayIndex = Math.max(0, d.optInt("dayIndex", 0));
        int planDays = Math.max(0, d.optInt("planDays", 0));
        JSONArray exercises = d.optJSONArray("exercises");

        // Живая сессия: подпись считаем здесь, чтобы оптимистичные правки
        // (старт/подход) были видны без синка из WebView.
        String subLine;
        if (live) {
            subLine = setsDone + "/" + setsPlanned + " подх. · " + NutritionWidgetProvider.formatNum(volumeKg) + " кг";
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

        int count = exercises == null ? 0 : exercises.length();
        // Строки скроллятся обычным ListView через RemoteViewsService: фиксированных
        // пяти строк больше нет, поэтому виджет показывает все упражнения дня.
        Intent adapter = new Intent(context, WorkoutItemsWidgetService.class);
        adapter.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        adapter.setData(Uri.parse("he://wo-items/" + widgetId));
        v.setRemoteAdapter(R.id.w_wo_list, adapter);
        v.setEmptyView(R.id.w_wo_list, R.id.w_wo_empty);
        v.setViewVisibility(R.id.w_wo_list, count == 0 ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.w_wo_empty, count == 0 ? View.VISIBLE : View.GONE);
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
        v.setContentDescription(R.id.w_wo_root, a11y);
        return WidgetStyle.apply(context, v, R.id.w_wo_root);
    }
}
