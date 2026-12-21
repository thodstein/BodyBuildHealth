package com.healthengine.app.widgets;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/**
 * WidgetStore — SharedPreferences-хранилище данных для homescreen-виджетов APK.
 *
 * Почему не localStorage WebView: виджеты (AppWidgetProvider) живут вне WebView
 * и не видят его localStorage. JS-мост (WidgetBridgePlugin) пишет сюда снапшоты,
 * провайдеры виджетов только читают. Очередь питания — до 50 записей, очередь
 * «Проведения» — до 200 (живёт до ACK от JS).
 */
public final class WidgetStore {

    public static final String PREFS = "he_widgets";

    /**
     * Один лок на все read-modify-write операции очередей. Виджет пишет с main
     * thread (`onReceive`), а дрена/ack идут на HandlerThread плагина Capacitor:
     * без лока ack мог перезаписать только что добавленный подход.
     */
    private static final Object QUEUE_LOCK = new Object();

    public static final String KEY_TRAINING = "training_json";
    public static final String KEY_COMPLIANCE = "compliance_json";
    public static final String KEY_NUTRITION = "nutrition_json";
    /** Каталог продуктов для поиска в нативном редакторе еды (пишет JS раз на версию). */
    public static final String KEY_FOODS = "nutrition_foods_json";
    public static final String KEY_CALENDAR = "calendar_json";
    public static final String KEY_NOTES = "notes_json";
    /** Снапшот «проведения тренировки»: упражнения дня и прогресс. */
    public static final String KEY_WORKOUT = "workout_json";
    /** Сводка для виджетов «Итоги»/«Серия»/«Рекорд» (90 дней, 12 недель, рекорды). */
    public static final String KEY_SUMMARY = "summary_json";
    public static final String KEY_QUEUE = "nutrition_queue";
    /** Очередь «Проведения» (подход/старт/финиш) — отдельно от питания: JS дренит её своим методом. */
    public static final String KEY_WORKOUT_QUEUE = "workout_queue";
    /** Per-widget черновик встроенного редактора подхода виджета «Проведение». */
    public static final String KEY_WORKOUT_DRAFT_PREFIX = "workout_draft_";
    /** Per-widget выбранное упражнение для встроенного редактора. */
    public static final String KEY_WORKOUT_SELECTED_PREFIX = "workout_selected_";
    /** Per-widget видимость встроенного таймера (по умолчанию показываем). */
    public static final String KEY_WORKOUT_TIMER_VISIBLE_PREFIX = "workout_timer_visible_";
    /** Per-widget длительность быстрых пресетов встроенного таймера (15…600 с). */
    public static final String KEY_WORKOUT_TIMER_PRESET_PREFIX = "workout_timer_preset_";
    public static final String KEY_TIMER = "timer_json";
    public static final String KEY_LAUNCH_TARGET = "launch_target";
    /** One-shot метаданные тапа по строке «Проведения»: день плана и упражнение. */
    public static final String KEY_LAUNCH_DAY_INDEX = "launch_day_index";
    public static final String KEY_LAUNCH_EXERCISE = "launch_exercise";
    /** Период «Итогов» из тапа по W2/W3 (week|7d|month|30d|90d). */
    public static final String KEY_LAUNCH_SUMMARY_PERIOD = "launch_summary_period";
    /** Share-target «Поделиться в Health Engine»: текст карточки товара (≤4000 символов). */
    public static final String KEY_FOOD_SHARE_TEXT = "food_share_text";
    /** Скриншот карточки (Base64, NO_WRAP) и его MIME. */
    public static final String KEY_FOOD_SHARE_IMAGE = "food_share_image";
    public static final String KEY_FOOD_SHARE_IMAGE_MIME = "food_share_image_mime";
    /** Когда пришёл share (мс epoch); 0 — данных нет. */
    public static final String KEY_FOOD_SHARE_AT = "food_share_at";
    /** Прозрачность фона виджетов в процентах: 100 / 85 / 70 / 50. */
    public static final String KEY_OPACITY = "widget_opacity";

    /** Per-widget состояние календаря: режим день/неделя/месяц и опорная дата. */
    public static final String KEY_CAL_MODE_PREFIX = "calendar_mode_";
    public static final String KEY_CAL_ANCHOR_PREFIX = "calendar_anchor_";
    /** Per-widget фильтр типов событий: all / task / training / supp / pharma. */
    public static final String KEY_CAL_FILTER_PREFIX = "calendar_filter_";

    /** Per-widget период аналитики питания: day / week / month. */
    public static final String KEY_NUT_PERIOD_PREFIX = "nutrition_period_";
    /** Двойной виджет аналитики: метрика и период каждой половины (part = 1|2). */
    public static final String KEY_NP_METRIC_PREFIX = "nutrition_panel_metric_";
    public static final String KEY_NP_PERIOD_PREFIX = "nutrition_panel_period_";
    /**
     * Per-widget сдвиг дня на виджете «Питание»: 0 — сегодня, −1 — вчера.
     * Ограничен последней неделей: снапшот несёт только 7 дней.
     */
    public static final String KEY_NUT_DAY_PREFIX = "nutrition_dayoffset_";
    /** Умные чипы (обычные приёмы/как вчера) per-widget: по умолчанию включены. */
    public static final String KEY_NUT_SMART_PREFIX = "nutrition_smart_chips_";
    /** Показывать блок воды в полном виджете per-widget: по умолчанию да. */
    public static final String KEY_NUT_WATER_PREFIX = "nutrition_show_water_";

    /** Intent action: открыть приложение из виджета. */
    public static final String ACTION_OPEN = "com.healthengine.app.action.WIDGET_OPEN";
    public static final String EXTRA_TARGET = "target";
    /** Индекс дня плана из тапа по строке виджета «Проведение» (0-based; −1 — не было). */
    public static final String EXTRA_DAY_INDEX = "day_index";
    /** Упражнение из тапа по строке виджета «Проведение». */
    public static final String EXTRA_EXERCISE = "exercise";
    /** Период «Итогов» из тапа по виджету W2/W3: week|7d|month|30d|90d. */
    public static final String EXTRA_SUMMARY_PERIOD = "summary_period";

    /** Targets for JS router (DashboardNative). */
    public static final String TARGET_TRAINING = "training";
    /** Сразу вкладка «Проведение тренировки» (runtime) зоны тренировок. */
    public static final String TARGET_TRAINING_RUN = "training_run";
    /** Открыть проведение и записать следующий подход (быстрый сет с рабочего стола). */
    public static final String TARGET_TRAINING_QUICK = "training_quick";
    /** Открыть экран «Итоги» дневника на выбранном периоде (W2/W3). */
    public static final String TARGET_TRAINING_SUMMARY = "training_summary";
    /** Открыть лист упражнения из дневника (W4 «Рекорд»). */
    public static final String TARGET_TRAINING_EXERCISE = "training_exercise";
    public static final String TARGET_NUTRITION = "nutrition";
    /** Питание + сразу открыть сканер штрихкода. */
    public static final String TARGET_NUTRITION_ADD = "nutrition_add";
    public static final String TARGET_NUTRITION_SCAN = "nutrition_scan";
    /** Питание + сразу открыть камеру для распознавания этикетки/блюда. */
    public static final String TARGET_NUTRITION_PHOTO = "nutrition_photo";
    /** Питание + импорт карточки товара из системного «Поделиться» (текст/скриншот). */
    public static final String TARGET_NUTRITION_CARD_IMPORT = "nutrition_card_import";
    public static final String TARGET_SUPPORT = "support";
    public static final String TARGET_CALENDAR = "calendar";
    public static final String TARGET_NOTES = "notes";
    public static final String TARGET_HOME = "home";

    private WidgetStore() {}

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static void putJson(Context ctx, String key, JSONObject obj) {
        prefs(ctx).edit().putString(key, obj.toString()).apply();
    }

    public static JSONObject getJson(Context ctx, String key) {
        String raw = prefs(ctx).getString(key, null);
        if (raw == null) return new JSONObject();
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** Общее чтение очереди: битый/отсутствующий JSON — пустой массив, не падение виджета. */
    private static JSONArray readQueue(Context ctx, String key) {
        String raw = prefs(ctx).getString(key, null);
        if (raw == null) return new JSONArray();
        try {
            return new JSONArray(raw);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static int pushToQueue(Context ctx, String key, JSONObject item) {
        return pushToQueue(ctx, key, item, 50);
    }

    private static int pushToQueue(Context ctx, String key, JSONObject item, int cap) {
        synchronized (QUEUE_LOCK) {
            JSONArray arr = readQueue(ctx, key);
            // Переполнение — явный отказ (-2), а не тихая потеря: старый элемент
            // не вытесняем и новый не добавляем. Вызывающий по `<0` показывает
            // ошибку вместо «добавлено», иначе запись исчезала бы при drain.
            if (arr.length() >= cap) return -2;
            arr.put(item);
            // commit(), не apply(): hard kill сразу после тапа «＋» не должен терять
            // элемент, который виджет уже показал как записанный. Очередь тренировки
            // живёт до ack, поэтому её потолок выше.
            // Отказ записи возвращаем как -1: вызывающий не должен рисовать
            // оптимистичный «подход», которого нет на диске.
            boolean ok = prefs(ctx).edit().putString(key, arr.toString()).commit();
            return ok ? arr.length() : -1;
        }
    }

    private static JSONArray takeQueue(Context ctx, String key) {
        synchronized (QUEUE_LOCK) {
            JSONArray arr = readQueue(ctx, key);
            // commit(), не apply(): очередь питания должна исчезнуть с диска ДО возврата
            // в JS. Иначе kill процесса между drain и записью в localStorage вернёт те
            // же воду/еду повторно и задвоит записи дневника.
            prefs(ctx).edit().remove(key).commit();
            return arr;
        }
    }

    /** Очередь быстрого добавления (вода/еда из виджета без открытия приложения). */
    public static JSONArray getQueue(Context ctx) {
        return readQueue(ctx, KEY_QUEUE);
    }

    public static int enqueue(Context ctx, JSONObject item) {
        return pushToQueue(ctx, KEY_QUEUE, item);
    }

    /** Забрать очередь и очистить (вызывает JS при старте приложения). */
    public static JSONArray drainQueue(Context ctx) {
        return takeQueue(ctx, KEY_QUEUE);
    }

    public static int queueSize(Context ctx) {
        return readQueue(ctx, KEY_QUEUE).length();
    }

    // ---- Очередь «Проведения тренировки»: отдельно от питания ----

    public static JSONArray getWorkoutQueue(Context ctx) {
        return readQueue(ctx, KEY_WORKOUT_QUEUE);
    }

    public static int enqueueWorkout(Context ctx, JSONObject item) {
        // Стабильный id: JS подтверждает конкретные элементы после применения,
        // поэтому drain может быть read-only, а повторный drain — безопасным.
        try {
            if (item.optString("id", "").isEmpty()) {
                item.put("id", UUID.randomUUID().toString());
            }
        } catch (Exception ignored) {
            // Без id элемент всё равно попадёт в очередь; JS применит его, но не сможет ack.
        }
        return pushToQueue(ctx, KEY_WORKOUT_QUEUE, item, 200);
    }

    /**
     * Прочитать очередь тренировки БЕЗ удаления: JS сначала применяет элементы,
     * потом подтверждает их id через {@link #ackWorkoutQueue}. Kill между drain и
     * записью в localStorage больше не теряет подход — элемент ждёт в очереди.
     */
    public static JSONArray drainWorkoutQueue(Context ctx) {
        synchronized (QUEUE_LOCK) {
            JSONArray arr = readQueue(ctx, KEY_WORKOUT_QUEUE);
            // Очередь старой сборки/элементы без id: выдаём стабильный id при первом
            // чтении и сохраняем, иначе их нельзя подтвердить и они применятся повторно.
            boolean changed = false;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                if (item.optString("id", "").isEmpty()) {
                    try {
                        item.put("id", UUID.randomUUID().toString());
                        arr.put(i, item);
                        changed = true;
                    } catch (Exception ignored) {}
                }
            }
            if (changed) {
                boolean ok = prefs(ctx).edit().putString(KEY_WORKOUT_QUEUE, arr.toString()).commit();
                // Новые id не легли на диск — не отдаём их JS: применённый подход
                // нельзя было бы подтвердить, а следующий drain выдал бы ДРУГИЕ id
                // и тот же подход записался бы повторно.
                if (!ok) return new JSONArray();
            }
            return arr;
        }
    }

    /**
     * Старый контракт для смешанной сборки (старый JS без ack): забрать очередь
     * тренировки с удалением. Новый JS всегда просит readOnly — иначе повторный
     * синк применял бы те же подходы второй раз.
     */
    public static JSONArray takeWorkoutQueue(Context ctx) {
        return takeQueue(ctx, KEY_WORKOUT_QUEUE);
    }

    /**
     * Подтвердить применённые элементы очереди тренировки: снимает только
     * элементы с перечисленными id, остальные оставляет. Возвращает остаток.
     *
     * Элементы без id (очередь старой сборки) не удаляем: подтвердить их нечем,
     * а снять необработанное — значит потерять подход.
     */
    public static JSONArray ackWorkoutQueue(Context ctx, String[] ids) {
        synchronized (QUEUE_LOCK) {
            JSONArray arr = readQueue(ctx, KEY_WORKOUT_QUEUE);
            if (ids == null || ids.length == 0) return arr;
            Set<String> ack = new HashSet<>();
            for (String id : ids) {
                if (id != null && !id.isEmpty()) ack.add(id);
            }
            if (ack.isEmpty()) return arr;
            JSONArray rest = new JSONArray();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "");
                if (id.isEmpty() || !ack.contains(id)) rest.put(item);
            }
            // commit(): подтверждённое должно исчезнуть с диска до ответа JS. Если
            // процесс убьют после применения, JS-дедуп по id не задвоит подход.
            prefs(ctx).edit().putString(KEY_WORKOUT_QUEUE, rest.toString()).commit();
            return rest;
        }
    }

    public static int workoutQueueSize(Context ctx) {
        return readQueue(ctx, KEY_WORKOUT_QUEUE).length();
    }

    // ---- «Проведение»: per-widget встроенный редактор подхода и таймер ----

    public static String getWorkoutSelectedExercise(Context ctx, int widgetId) {
        if (widgetId < 0) return "";
        return prefs(ctx).getString(KEY_WORKOUT_SELECTED_PREFIX + widgetId, "");
    }

    public static void setWorkoutSelectedExercise(Context ctx, int widgetId, String name) {
        if (widgetId < 0) return;
        String clean = name == null ? "" : name.trim();
        if (clean.length() > 60) clean = clean.substring(0, 60);
        SharedPreferences.Editor e = prefs(ctx).edit();
        if (clean.isEmpty()) e.remove(KEY_WORKOUT_SELECTED_PREFIX + widgetId);
        else e.putString(KEY_WORKOUT_SELECTED_PREFIX + widgetId, clean);
        e.apply();
    }

    public static void clearWorkoutSelectedExercise(Context ctx, int widgetId) {
        if (widgetId < 0) return;
        prefs(ctx).edit().remove(KEY_WORKOUT_SELECTED_PREFIX + widgetId).apply();
    }

    public static JSONObject getWorkoutDraft(Context ctx, int widgetId) {
        if (widgetId < 0) return null;
        String raw = prefs(ctx).getString(KEY_WORKOUT_DRAFT_PREFIX + widgetId, null);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    public static void putWorkoutDraft(Context ctx, int widgetId, JSONObject draft) {
        if (widgetId < 0 || draft == null) return;
        prefs(ctx).edit().putString(KEY_WORKOUT_DRAFT_PREFIX + widgetId, draft.toString()).apply();
    }

    public static void clearWorkoutDraft(Context ctx, int widgetId) {
        if (widgetId < 0) return;
        prefs(ctx).edit().remove(KEY_WORKOUT_DRAFT_PREFIX + widgetId).apply();
    }

    public static boolean getWorkoutTimerVisible(Context ctx, int widgetId) {
        if (widgetId < 0) return true;
        return prefs(ctx).getBoolean(KEY_WORKOUT_TIMER_VISIBLE_PREFIX + widgetId, true);
    }

    public static void setWorkoutTimerVisible(Context ctx, int widgetId, boolean visible) {
        if (widgetId < 0) return;
        prefs(ctx).edit().putBoolean(KEY_WORKOUT_TIMER_VISIBLE_PREFIX + widgetId, visible).apply();
    }

    public static int getWorkoutTimerPreset(Context ctx, int widgetId, int slot) {
        int fallback = defaultWorkoutTimerPreset(slot);
        if (widgetId < 0) return fallback;
        int value = prefs(ctx).getInt(KEY_WORKOUT_TIMER_PRESET_PREFIX + widgetId + "_" + slot, fallback);
        return normalizeWorkoutTimerSeconds(value, fallback);
    }

    public static void setWorkoutTimerPreset(Context ctx, int widgetId, int slot, int seconds) {
        if (widgetId < 0) return;
        int fallback = defaultWorkoutTimerPreset(slot);
        prefs(ctx).edit()
                .putInt(KEY_WORKOUT_TIMER_PRESET_PREFIX + widgetId + "_" + slot,
                        normalizeWorkoutTimerSeconds(seconds, fallback))
                .apply();
    }

    private static int defaultWorkoutTimerPreset(int slot) {
        if (slot == 2) return 90;
        if (slot == 3) return 180;
        return 60;
    }

    /** Длительность встроенного таймера: 15…600 с с шагом 15 с. */
    public static int normalizeWorkoutTimerSeconds(int value, int fallback) {
        int base = fallback > 0 ? fallback : 60;
        int v = value > 0 ? value : base;
        v = Math.max(15, Math.min(600, v));
        int snapped = Math.round(v / 15f) * 15;
        return Math.max(15, Math.min(600, snapped));
    }

    /** Снятый с рабочего стола экземпляр «Проведения» не оставляет per-widget хвостов. */
    public static void clearWorkoutWidgetState(Context ctx, int widgetId) {
        if (widgetId < 0) return;
        SharedPreferences.Editor e = prefs(ctx).edit()
                .remove(KEY_WORKOUT_DRAFT_PREFIX + widgetId)
                .remove(KEY_WORKOUT_SELECTED_PREFIX + widgetId)
                .remove(KEY_WORKOUT_TIMER_VISIBLE_PREFIX + widgetId);
        for (int slot = 1; slot <= 3; slot++) {
            e.remove(KEY_WORKOUT_TIMER_PRESET_PREFIX + widgetId + "_" + slot);
        }
        e.apply();
    }

    public static void setLaunchTarget(Context ctx, String target) {
        if (target == null) return;
        prefs(ctx).edit().putString(KEY_LAUNCH_TARGET, target).apply();
    }

    /** Обычный ACTION_OPEN без target не должен оставлять старую цель. */
    public static void clearLaunchTarget(Context ctx) {
        prefs(ctx).edit().remove(KEY_LAUNCH_TARGET).apply();
    }

    /** Прочитать и сразу очистить (one-shot deep link из виджета). */
    public static String consumeLaunchTarget(Context ctx) {
        String t = prefs(ctx).getString(KEY_LAUNCH_TARGET, null);
        if (t != null) prefs(ctx).edit().remove(KEY_LAUNCH_TARGET).apply();
        return t;
    }

    public static void setLaunchDayIndex(Context ctx, int dayIndex) {
        prefs(ctx).edit().putInt(KEY_LAUNCH_DAY_INDEX, dayIndex).apply();
    }

    /** Прочитать и сразу очистить; −1 — индекса дня в deep link не было. */
    public static int consumeLaunchDayIndex(Context ctx) {
        SharedPreferences p = prefs(ctx);
        int value = p.getInt(KEY_LAUNCH_DAY_INDEX, -1);
        if (p.contains(KEY_LAUNCH_DAY_INDEX)) p.edit().remove(KEY_LAUNCH_DAY_INDEX).apply();
        return value;
    }

    public static void setLaunchExercise(Context ctx, String exercise) {
        if (exercise == null) return;
        prefs(ctx).edit().putString(KEY_LAUNCH_EXERCISE, exercise).apply();
    }

    /** Прочитать и сразу очистить; null — упражнения в deep link не было. */
    public static String consumeLaunchExercise(Context ctx) {
        String value = prefs(ctx).getString(KEY_LAUNCH_EXERCISE, null);
        if (value != null) prefs(ctx).edit().remove(KEY_LAUNCH_EXERCISE).apply();
        return value;
    }

    public static void setLaunchSummaryPeriod(Context ctx, String period) {
        if (period == null) return;
        prefs(ctx).edit().putString(KEY_LAUNCH_SUMMARY_PERIOD, period).apply();
    }

    /** Прочитать и сразу очистить; null — периода «Итогов» в deep link не было. */
    public static String consumeLaunchSummaryPeriod(Context ctx) {
        String value = prefs(ctx).getString(KEY_LAUNCH_SUMMARY_PERIOD, null);
        if (value != null) prefs(ctx).edit().remove(KEY_LAUNCH_SUMMARY_PERIOD).apply();
        return value;
    }

    /** Сбросить метаданные строки: обычный тап по виджету не должен унаследовать старый день. */
    public static void clearLaunchMeta(Context ctx) {
        prefs(ctx).edit().remove(KEY_LAUNCH_DAY_INDEX).remove(KEY_LAUNCH_EXERCISE)
                .remove(KEY_LAUNCH_SUMMARY_PERIOD).apply();
    }

    // ---- Share-target карточки товара (системное «Поделиться в Health Engine») ----

    /** Сохранить share-карточку: текст и/или скриншот (Base64, NO_WRAP) с MIME. */
    public static void putFoodCardShare(Context ctx, String text, String imageBase64, String mime) {
        SharedPreferences.Editor e = prefs(ctx).edit();
        if (text != null && !text.isEmpty()) e.putString(KEY_FOOD_SHARE_TEXT, text);
        else e.remove(KEY_FOOD_SHARE_TEXT);
        if (imageBase64 != null && !imageBase64.isEmpty()) {
            e.putString(KEY_FOOD_SHARE_IMAGE, imageBase64);
            e.putString(KEY_FOOD_SHARE_IMAGE_MIME, mime == null ? "" : mime);
        } else {
            e.remove(KEY_FOOD_SHARE_IMAGE);
            e.remove(KEY_FOOD_SHARE_IMAGE_MIME);
        }
        e.putLong(KEY_FOOD_SHARE_AT, System.currentTimeMillis());
        // commit(): JS заберёт share сразу после старта MainActivity — не теряем при kill.
        e.commit();
    }

    public static String getFoodCardShareText(Context ctx) {
        return prefs(ctx).getString(KEY_FOOD_SHARE_TEXT, "");
    }

    public static String getFoodCardShareImage(Context ctx) {
        return prefs(ctx).getString(KEY_FOOD_SHARE_IMAGE, "");
    }

    public static String getFoodCardShareImageMime(Context ctx) {
        return prefs(ctx).getString(KEY_FOOD_SHARE_IMAGE_MIME, "");
    }

    public static long getFoodCardShareAt(Context ctx) {
        return prefs(ctx).getLong(KEY_FOOD_SHARE_AT, 0L);
    }

    /** Очистить share-карточку: JS читает её одноразово через WidgetBridge. */
    public static void clearFoodCardShare(Context ctx) {
        prefs(ctx).edit()
                .remove(KEY_FOOD_SHARE_TEXT)
                .remove(KEY_FOOD_SHARE_IMAGE)
                .remove(KEY_FOOD_SHARE_IMAGE_MIME)
                .remove(KEY_FOOD_SHARE_AT)
                .commit();
    }

    // ---- Calendar widget view state ----

    public static String getCalendarMode(Context ctx, int widgetId) {
        String v = prefs(ctx).getString(KEY_CAL_MODE_PREFIX + widgetId, "day");
        if ("week".equals(v) || "month".equals(v)) return v;
        return "day";
    }

    public static void setCalendarMode(Context ctx, int widgetId, String mode) {
        if (mode == null) mode = "day";
        if (!"day".equals(mode) && !"week".equals(mode) && !"month".equals(mode)) mode = "day";
        prefs(ctx).edit().putString(KEY_CAL_MODE_PREFIX + widgetId, mode).apply();
    }

    public static String getCalendarAnchor(Context ctx, int widgetId) {
        return prefs(ctx).getString(KEY_CAL_ANCHOR_PREFIX + widgetId, "");
    }

    public static void setCalendarAnchor(Context ctx, int widgetId, String isoDate) {
        if (isoDate == null || isoDate.isEmpty()) return;
        prefs(ctx).edit().putString(KEY_CAL_ANCHOR_PREFIX + widgetId, isoDate).apply();
    }

    /** Фильтр событий календаря: all показывает всё, остальное — один тип. */
    public static String getCalendarFilter(Context ctx, int widgetId) {
        return normalizeFilter(prefs(ctx).getString(KEY_CAL_FILTER_PREFIX + widgetId, "all"));
    }

    public static void setCalendarFilter(Context ctx, int widgetId, String filter) {
        prefs(ctx).edit().putString(KEY_CAL_FILTER_PREFIX + widgetId, normalizeFilter(filter)).apply();
    }

    public static String normalizeFilter(String value) {
        if ("task".equals(value) || "training".equals(value)
                || "supp".equals(value) || "pharma".equals(value)) {
            return value;
        }
        return "all";
    }

    public static void clearCalendarState(Context ctx, int widgetId) {
        prefs(ctx).edit()
                .remove(KEY_CAL_MODE_PREFIX + widgetId)
                .remove(KEY_CAL_ANCHOR_PREFIX + widgetId)
                .remove(KEY_CAL_FILTER_PREFIX + widgetId)
                .apply();
    }

    // ---- Питание: период дня/недели/месяца и половины двойного виджета ----

    public static String getNutritionPeriod(Context ctx, int widgetId) {
        return normalizePeriod(prefs(ctx).getString(KEY_NUT_PERIOD_PREFIX + widgetId, "day"));
    }

    public static void setNutritionPeriod(Context ctx, int widgetId, String period) {
        prefs(ctx).edit().putString(KEY_NUT_PERIOD_PREFIX + widgetId, normalizePeriod(period)).apply();
    }

    /** Сдвиг дня (0 сегодня, −1 вчера…), ограничен −6..0 — глубже снапшот не хранит. */
    public static int getNutritionDayOffset(Context ctx, int widgetId) {
        int value = prefs(ctx).getInt(KEY_NUT_DAY_PREFIX + widgetId, 0);
        return Math.max(-6, Math.min(0, value));
    }

    public static void setNutritionDayOffset(Context ctx, int widgetId, int offset) {
        prefs(ctx).edit().putInt(KEY_NUT_DAY_PREFIX + widgetId, Math.max(-6, Math.min(0, offset))).apply();
    }

    public static boolean getNutritionSmartChips(Context ctx, int widgetId) {
        return prefs(ctx).getBoolean(KEY_NUT_SMART_PREFIX + widgetId, true);
    }

    public static void setNutritionSmartChips(Context ctx, int widgetId, boolean enabled) {
        prefs(ctx).edit().putBoolean(KEY_NUT_SMART_PREFIX + widgetId, enabled).apply();
    }

    public static boolean getNutritionWaterVisible(Context ctx, int widgetId) {
        return prefs(ctx).getBoolean(KEY_NUT_WATER_PREFIX + widgetId, true);
    }

    public static void setNutritionWaterVisible(Context ctx, int widgetId, boolean visible) {
        prefs(ctx).edit().putBoolean(KEY_NUT_WATER_PREFIX + widgetId, visible).apply();
    }

    /** Метрика половины двойного виджета: kcal / protein / fat / carbs / water. */
    public static String getPanelMetric(Context ctx, int widgetId, int part) {
        String def = part == 2 ? "protein" : "kcal";
        return normalizeMetric(prefs(ctx).getString(KEY_NP_METRIC_PREFIX + widgetId + "_" + part, def));
    }

    public static void setPanelMetric(Context ctx, int widgetId, int part, String metric) {
        prefs(ctx).edit()
                .putString(KEY_NP_METRIC_PREFIX + widgetId + "_" + part, normalizeMetric(metric))
                .apply();
    }

    public static String getPanelPeriod(Context ctx, int widgetId, int part) {
        String def = part == 2 ? "week" : "day";
        return normalizePeriod(prefs(ctx).getString(KEY_NP_PERIOD_PREFIX + widgetId + "_" + part, def));
    }

    public static void setPanelPeriod(Context ctx, int widgetId, int part, String period) {
        prefs(ctx).edit()
                .putString(KEY_NP_PERIOD_PREFIX + widgetId + "_" + part, normalizePeriod(period))
                .apply();
    }

    public static String normalizePeriod(String value) {
        if ("week".equals(value) || "month".equals(value)) return value;
        return "day";
    }

    public static String normalizeMetric(String value) {
        if ("protein".equals(value) || "fat".equals(value) || "carbs".equals(value)
                || "water".equals(value)) {
            return value;
        }
        return "kcal";
    }

    public static void clearNutritionState(Context ctx, int widgetId) {
        SharedPreferences.Editor e = prefs(ctx).edit()
                .remove(KEY_NUT_PERIOD_PREFIX + widgetId)
                .remove(KEY_NUT_DAY_PREFIX + widgetId)
                .remove(KEY_NUT_SMART_PREFIX + widgetId)
                .remove(KEY_NUT_WATER_PREFIX + widgetId);
        for (int part = 1; part <= 2; part++) {
            e.remove(KEY_NP_METRIC_PREFIX + widgetId + "_" + part);
            e.remove(KEY_NP_PERIOD_PREFIX + widgetId + "_" + part);
        }
        e.apply();
    }

    // ---- Прозрачность фона виджетов ----

    /** Текущая прозрачность в процентах (100 — плотный фон). */
    public static int getWidgetOpacity(Context ctx) {
        int v = prefs(ctx).getInt(KEY_OPACITY, 100);
        return normalizeOpacity(v);
    }

    public static void setWidgetOpacity(Context ctx, int value) {
        prefs(ctx).edit().putInt(KEY_OPACITY, normalizeOpacity(value)).apply();
    }

    /** Разрешены четыре ступени: 100 / 85 / 70 / 50. */
    public static int normalizeOpacity(int value) {
        if (value >= 100) return 100;
        if (value >= 85) return 85;
        if (value >= 70) return 70;
        if (value >= 50) return 50;
        return 50;
    }

    // ---- Timer state ----

    public static JSONObject getTimer(Context ctx) {
        JSONObject t = getJson(ctx, KEY_TIMER);
        if (!t.has("durationSec")) {
            try {
                t.put("durationSec", 90);
                t.put("remainingSec", 90);
                t.put("running", false);
                t.put("endAt", 0L);
            } catch (Exception ignored) {}
        }
        return t;
    }

    public static void putTimer(Context ctx, JSONObject t) {
        putJson(ctx, KEY_TIMER, t);
    }
}
