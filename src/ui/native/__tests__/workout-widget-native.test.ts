/**
 * workout-widget-native.test.ts — структурные проверки нативной части виджетов
 * «Тренировка» / «Проведение тренировки».
 *
 * Локального javac/gradle нет, поэтому Java-источники читаем как текст и
 * фиксируем контракт, на который опирается JS:
 *  - очередь тренировки отдельно от питания (`workout_queue`);
 *  - bodyweight-упражнение разрешает вес 0 и помечается в очереди;
 *  - тап по строке несёт day_index + exercise в one-shot launch target.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const WIDGET_DIR = 'android/app/src/main/java/com/healthengine/app/widgets';
const read = (file: string) => readFileSync(path.resolve(process.cwd(), WIDGET_DIR, file), 'utf8');
const readApp = (file: string) =>
  readFileSync(path.resolve(process.cwd(), 'android/app/src/main/java/com/healthengine/app', file), 'utf8');

/** Тело метода между его сигнатурой и следующей сигнатурой: для точечных проверок. */
function between(src: string, from: string, to: string): string {
  const start = src.indexOf(from);
  const end = src.indexOf(to, start + from.length);
  expect(start, `не найдено начало: ${from}`).toBeGreaterThanOrEqual(0);
  expect(end, `не найден конец: ${to}`).toBeGreaterThan(start);
  return src.slice(start, end);
}

/**
 * Каждый `WidgetStore.enqueue(<receiver>, item)` обязан стоять в условии отказа:
 * иначе виджет/редактор нарисует «добавлено», которого нет в очереди.
 */
function expectEnqueueChecked(src: string, receiver: string) {
  const call = `WidgetStore.enqueue(${receiver}, item)`;
  const total = src.split(call).length - 1;
  const checked = src.split(`${call} < 0`).length - 1;
  expect(total, `${call}: вызов не найден`).toBeGreaterThan(0);
  expect(checked, `${call}: отказ не проверяется`).toBe(total);
}

describe('нативный виджет «Проведение»: отдельная очередь тренировки', () => {
  const store = read('WidgetStore.java');
  const provider = read('WorkoutWidgetProvider.java');
  const quickAdd = read('WidgetQuickAddActivity.java');
  const bridge = read('WidgetBridgePlugin.java');

  it('WidgetStore: enqueue с id, read-only drain и ack по id', () => {
    expect(store).toContain('KEY_QUEUE = "nutrition_queue"');
    expect(store).toContain('KEY_WORKOUT_QUEUE = "workout_queue"');
    expect(store).toContain('getWorkoutQueue(');
    expect(store).toContain('enqueueWorkout(');
    expect(store).toContain('drainWorkoutQueue(');
    expect(store).toContain('ackWorkoutQueue(');
    expect(store).toContain('workoutQueueSize(');
    // Каждый элемент тренировки получает стабильный id: по нему JS подтверждает
    // применение, а не «всю очередь оптом».
    const enqueue = between(store, 'public static int enqueueWorkout', 'public static JSONArray drainWorkoutQueue');
    expect(enqueue).toContain('UUID.randomUUID().toString()');
    expect(enqueue).toContain('item.put("id"');
    expect(enqueue).toContain('pushToQueue(ctx, KEY_WORKOUT_QUEUE, item, 200)');

    // Drain тренировки read-only: элементы остаются до ack (kill между drain и
    // записью в localStorage больше не теряет подход). Граница — следующий метод:
    // `takeWorkoutQueue` ниже намеренно остаётся destructive-совместимостью.
    const drain = between(
      store,
      'public static JSONArray drainWorkoutQueue',
      'public static JSONArray takeWorkoutQueue',
    );
    expect(drain).toContain('readQueue(ctx, KEY_WORKOUT_QUEUE)');
    expect(drain).not.toContain('takeQueue');
    expect(drain).not.toContain('remove(');

    // Ack снимает только перечисленные id и возвращает остаток очереди.
    const ack = between(store, 'public static JSONArray ackWorkoutQueue', 'public static int workoutQueueSize');
    expect(ack).toContain('KEY_WORKOUT_QUEUE');
    expect(ack).toContain('optString("id"');
    expect(ack).toContain('putString(KEY_WORKOUT_QUEUE');
    expect(ack).toContain('commit()');

    // Очередь питания не изменилась: drainQueue по-прежнему снимает её с диска.
    expect(store).toContain('takeQueue(ctx, KEY_QUEUE)');
    expect(store).toContain('remove(key).commit()');

    // Все read-modify-write под одним локом: виджет пишет с main thread, а
    // Capacitor-плагин — со своего HandlerThread (иначе ack терял новый подход).
    expect(store).toContain('private static final Object QUEUE_LOCK');
    expect(store.match(/synchronized \(QUEUE_LOCK\)/g)?.length).toBeGreaterThanOrEqual(4);
    // Отказ commit() — не «успех»: -1 вместо размера очереди, а оптимистичные
    // старт/финиш/подход в провайдере рисуются только при >= 0.
    expect(store).toContain('return ok ? arr.length() : -1;');
    expect(provider).toContain('enqueueWorkout(context, item) >= 0');
    expect(quickAdd).toContain('WidgetStore.enqueueWorkout(this, item) < 0');
  });

  it('старт/финиш и подход с виджета идут в workout_queue, а не в очередь питания', () => {
    expect(provider).toContain('WidgetStore.enqueueWorkout(context, item)');
    expect(provider).not.toMatch(/WidgetStore\.enqueue\(context, item\)/);

    const saveSet = between(quickAdd, 'private boolean saveSet', 'private static double parseDecimal');
    expect(saveSet).toContain('WidgetStore.enqueueWorkout(this, item)');
    expect(saveSet).not.toContain('WidgetStore.enqueue(this, item)');

    // Питание/вода/задача/заметка остались на прежней очереди.
    const foodWater = between(quickAdd, 'private boolean saveFood', 'private boolean saveSet');
    expect(foodWater).toContain('WidgetStore.enqueue(this, item)');
  });

  it('мост отдаёт workout-очередь отдельным методом; ack снимает применённые id', () => {
    expect(bridge).toMatch(/@PluginMethod\s+public void drainWorkoutQueue/);
    const drainWorkout = between(bridge, 'public void drainWorkoutQueue', 'public void ackWorkoutQueue');
    expect(drainWorkout).toContain('WidgetStore.drainWorkoutQueue(ctx)');
    expect(drainWorkout).toContain('ret.put("items", arr.toString())');
    expect(drainWorkout).toContain('ret.put("count", arr.length())');

    const ack = between(bridge, 'public void ackWorkoutQueue', 'public void queueSize');
    expect(bridge).toMatch(/@PluginMethod\s+public void ackWorkoutQueue/);
    expect(ack).toContain('call.getArray("ids")');
    expect(ack).toContain('WidgetStore.ackWorkoutQueue(ctx');
    expect(ack).toContain('ret.put("ok", true)');
    expect(ack).toContain('ret.put("queue"');

    const drainQueue = between(bridge, 'public void drainQueue', 'public void drainWorkoutQueue');
    expect(drainQueue).toContain('WidgetStore.drainQueue(ctx)');
    expect(drainQueue).not.toContain('drainWorkoutQueue');
    expect(drainQueue).not.toContain('ackWorkoutQueue');
  });
});

describe('bodyweight 0 с виджета', () => {
  const service = read('WorkoutItemsWidgetService.java');
  const quickAdd = read('WidgetQuickAddActivity.java');
  const provider = read('WorkoutWidgetProvider.java');

  it('снапшот bodyweight доезжает до редактора как EXTRA_BODYWEIGHT', () => {
    expect(service).toContain('WorkoutWidgetProvider.putBodyweightExtra(editFill, ex)');
    expect(provider).toContain('exercise.optBoolean("bodyweight", false)');
    expect(provider).toContain('WidgetQuickAddActivity.EXTRA_BODYWEIGHT');
    expect(quickAdd).toContain('public static final String EXTRA_BODYWEIGHT');
    expect(quickAdd).toContain('intent.getBooleanExtra(EXTRA_BODYWEIGHT, false)');
  });

  it('saveSet разрешает вес 0 только для bodyweight и не теряет флаг в очереди', () => {
    const saveSet = between(quickAdd, 'private boolean saveSet', 'private static double parseDecimal');
    expect(saveSet).toContain('if (weight <= 0 && !bodyweightAllowed)');
    expect(saveSet).toContain(
      'boolean bodyweightAllowed = bodyweight && name != null && name.trim().equals(exerciseName.trim())',
    );
    expect(saveSet).toContain('item.put("weight", weight);');
    expect(saveSet).toContain('if (bodyweightAllowed) item.put("bodyweight", true);');
  });

  it('переименование упражнения в диалоге снимает bodyweight-флаг', () => {
    const saveSet = between(quickAdd, 'private boolean saveSet', 'private static double parseDecimal');
    expect(saveSet).toContain('name.trim().equals(exerciseName.trim())');
  });

  it('оптимистичный тоннаж считает подход, но не выдумывает кг при весе 0', () => {
    expect(provider).toContain('Math.max(0, weight) * Math.max(0, reps)');
  });
});

describe('deep link строки «Проведения»: день плана и упражнение', () => {
  const store = read('WidgetStore.java');
  const service = read('WorkoutItemsWidgetService.java');
  const main = readApp('MainActivity.java');
  const bridge = read('WidgetBridgePlugin.java');

  it('WidgetStore объявляет extras строки и one-shot ключи запуска', () => {
    expect(store).toContain('EXTRA_DAY_INDEX = "day_index"');
    expect(store).toContain('EXTRA_EXERCISE = "exercise"');
    expect(store).toContain('KEY_LAUNCH_DAY_INDEX = "launch_day_index"');
    expect(store).toContain('KEY_LAUNCH_EXERCISE = "launch_exercise"');
  });

  it('клики строк идут через fill-in шаблон ListView, а не прямой PendingIntent в ViewService', () => {
    const provider = read('WorkoutWidgetProvider.java');
    const receiver = read('WorkoutActionReceiver.java');
    const template = between(provider, 'Intent itemTemplate', 'v.setEmptyView');
    expect(template).toContain('ACTION_ITEM_CLICK');
    expect(template).toContain('setPendingIntentTemplate(R.id.w_wo_list, itemPi)');
    expect(template).toContain('FLAG_MUTABLE');

    const rowFill = between(service, 'Intent rowFill', 'Intent editFill');
    expect(rowFill).toContain('EXTRA_ITEM_KIND, "open"');
    expect(rowFill).toContain('WidgetStore.EXTRA_DAY_INDEX, dayIndex');
    expect(rowFill).toContain('WidgetStore.EXTRA_EXERCISE, name');
    expect(rowFill).toContain('setOnClickFillInIntent(R.id.w_wo_item_root, rowFill)');

    // «✓» и «✎» — отдельные fill-in действия; редактор не несёт day_index.
    const editFill = between(service, 'Intent editFill', 'Intent addFill');
    expect(editFill).not.toContain('EXTRA_DAY_INDEX');
    expect(editFill).toContain('EXTRA_ITEM_KIND, "edit"');
    const addFill = between(service, 'Intent addFill', 'return v;');
    expect(addFill).toContain('EXTRA_ITEM_KIND, "add"');
    expect(addFill).toContain('WorkoutActionReceiver.EXTRA_EXERCISE, target.exerciseName');
    expect(addFill).not.toContain('EXTRA_DAY_INDEX');

    // Приёмник turn-а: open открывает MainActivity с target/dayIndex/exercise,
    // add пишет подход, edit запускает WidgetQuickAddActivity.
    const handleItem = between(receiver, 'private static void handleItemClick', 'private static void handleSetAdd');
    expect(handleItem).toContain('new Intent(context, MainActivity.class)');
    expect(handleItem).toContain('WidgetStore.ACTION_OPEN');
    expect(handleItem).toContain('WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_TRAINING_RUN');
    expect(handleItem).toContain('WidgetStore.EXTRA_DAY_INDEX');
    expect(handleItem).toContain('WidgetStore.EXTRA_EXERCISE');
    expect(handleItem).toContain('he://wo-row-open/');
    expect(handleItem).toContain('WidgetQuickAddActivity.class');
  });

  it('MainActivity сохраняет launch_day_index/launch_exercise как one-shot', () => {
    expect(main).toContain('WidgetStore.EXTRA_DAY_INDEX');
    expect(main).toContain('WidgetStore.EXTRA_EXERCISE');
    expect(main).toContain('WidgetStore.setLaunchDayIndex(this');
    expect(main).toContain('WidgetStore.setLaunchExercise(this');
    expect(main).toContain('WidgetStore.clearLaunchMeta(this)');
  });

  it('getLaunchTarget добавляет dayIndex/exercise, не ломая контракт target', () => {
    const method = between(bridge, 'public void getLaunchTarget', 'public void requestPinWidget');
    expect(method).toContain('consumeLaunchTarget');
    expect(method).toContain('consumeLaunchDayIndex');
    expect(method).toContain('consumeLaunchExercise');
    expect(method).toContain('ret.put("target", t)');
    expect(method).toContain('ret.put("target", null)');
    expect(method).toContain('ret.put("dayIndex", dayIndex)');
    expect(method).toContain('ret.put("exercise"');
  });
});

describe('честные подписи виджета не тронуты', () => {
  const provider = read('WorkoutWidgetProvider.java');
  const quickAdd = read('WidgetQuickAddActivity.java');

  it('ждём синк с плеера, кнопки + Сет / ▶ Начать и target-ы на месте', () => {
    expect(provider).toContain('Ждём синк с плеера');
    expect(provider).toContain('live ? "+ Сет" : "▶ Начать"');
    expect(provider).toContain('WidgetStore.TARGET_TRAINING_RUN');
    expect(provider).toContain('WidgetStore.TARGET_TRAINING_QUICK');
    expect(quickAdd).toContain('DEFAULT_MEALS');
  });
});

const ANDROID_MAIN = 'android/app/src/main';
const readMain = (file: string) => readFileSync(path.resolve(process.cwd(), ANDROID_MAIN, file), 'utf8');

/**
 * Блок элемента от `android:id` до закрывающего `/>` — та же граница, по которой
 * scripts/check-apk-markers.mjs считает 48dp-таргеты.
 */
function tapTargetBlock(src: string, id: string): string {
  const start = src.indexOf(`android:id="@+id/${id}"`);
  expect(start, `не найден android:id="${id}"`).toBeGreaterThanOrEqual(0);
  const end = src.indexOf('/>', start);
  expect(end, `элемент ${id} не закрыт`).toBeGreaterThan(start);
  return src.slice(start, end);
}

function expectTapTarget(src: string, id: string) {
  const block = tapTargetBlock(src, id);
  const sizes = [/android:minHeight="(\d+)dp"/.exec(block), /android:layout_height="(\d+)dp"/.exec(block)]
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]));
  expect(
    sizes.some((n) => n >= 48),
    `${id}: нужен тап-таргет >= 48dp`,
  ).toBe(true);
}

describe('«✓ Завершить»: подтверждение вместо мгновенного финиша', () => {
  const provider = read('WorkoutWidgetProvider.java');
  const confirm = read('WidgetFinishConfirmActivity.java');
  const manifest = readMain('AndroidManifest.xml');
  const layout = readMain('res/layout/activity_widget_finish_confirm.xml');

  it('живой тап открывает Activity подтверждения, не-живой остаётся broadcast-стартом', () => {
    expect(provider).toContain('WidgetFinishConfirmActivity.class');
    expect(provider).toContain('PendingIntent.getActivity(');
    expect(provider).toContain('PendingIntent.getBroadcast(');

    const actionBlock = between(
      provider,
      '// «▶ Начать» — по-прежнему broadcast без открытия приложения',
      'v.setOnClickPendingIntent(R.id.w_wo_open',
    );
    expect(actionBlock).toContain('WidgetFinishConfirmActivity.class');
    expect(actionBlock).toContain('PendingIntent.getActivity');
    expect(actionBlock).not.toContain('ACTION_FINISH');
    expect(actionBlock).toContain('action.setAction(ACTION_START)');
    expect(actionBlock).toContain('PendingIntent.getBroadcast');

    // Старые площадки с закэшированным PendingIntent не должны потерять финиш.
    expect(provider).toContain('ACTION_FINISH.equals(action)');
  });

  it('подтверждение ставит workout_finish в workout_queue и обновляет виджеты', () => {
    expect(confirm).toContain('R.layout.activity_widget_finish_confirm');
    expect(confirm).toContain('item.put("type", "workout_finish")');
    expect(confirm).toContain('WidgetStore.enqueueWorkout(this, item)');
    expect(confirm).toContain('WorkoutWidgetProvider.optimisticFinish(this)');
    expect(confirm).toContain('WorkoutWidgetProvider.updateAll(this)');
    expect(confirm).not.toContain('WidgetStore.enqueue(this, item)');
    // Отмена — просто закрыть диалог, ничего не ставя в очередь.
    expect(confirm).toContain('findViewById(R.id.w_wo_confirm_cancel).setOnClickListener(v -> finish());');
  });

  it('диалог: заголовок, done/planned из снапшота, обе кнопки', () => {
    expect(layout).toContain('Завершить тренировку?');
    expect(layout).toContain('w_wo_confirm_body');
    expect(confirm).toContain('setsDone');
    expect(confirm).toContain('setsPlanned');
    expect(layout).toContain('Отмена');
    expect(layout).toContain('Завершить');
  });

  it('кнопки диалога >=48dp и с contentDescription', () => {
    for (const id of ['w_wo_confirm_cancel', 'w_wo_confirm_finish']) {
      expectTapTarget(layout, id);
      expect(tapTargetBlock(layout, id)).toContain('android:contentDescription=');
    }
  });

  it('Activity зарегистрирована как неэкспортируемый диалог', () => {
    const activity = between(manifest, '.widgets.WidgetFinishConfirmActivity', '/>');
    expect(activity).toContain('android:exported="false"');
    expect(activity).toContain('android:theme="@style/WidgetQuickAddTheme"');
  });
});

describe('выбор дня плана с виджета «Проведение»', () => {
  const provider = read('WorkoutWidgetProvider.java');
  const picker = read('WidgetDayPickerActivity.java');
  const manifest = readMain('AndroidManifest.xml');
  const widget = readMain('res/layout/widget_workout.xml');
  const layout = readMain('res/layout/activity_widget_day_picker.xml');

  it('кнопка «День ▾» видна только без живой сессии и открывает диалог', () => {
    expect(provider).toContain('WidgetDayPickerActivity.class');
    expect(provider).toContain('boolean canPickDay = !live && planDays > 1;');
    expect(provider).toContain('v.setViewVisibility(R.id.w_wo_day');
    expect(provider).toContain('setContentDescription(R.id.w_wo_day');
  });

  it('диалог отдаёт dayIndex тем же launch-контрактом, что тап по строке', () => {
    expect(picker).toContain('WidgetStore.EXTRA_DAY_INDEX');
    expect(picker).toContain('WidgetStore.TARGET_TRAINING_RUN');
    expect(picker).toContain('WidgetStore.KEY_WORKOUT');
    expect(picker).toContain('MAX_DAYS');
    expect(picker).toContain('ACTION_OPEN');
  });

  it('Activity зарегистрирована, кнопки >=48dp', () => {
    const activity = between(manifest, '.widgets.WidgetDayPickerActivity', '/>');
    expect(activity).toContain('android:exported="false"');
    expect(activity).toContain('android:theme="@style/WidgetQuickAddTheme"');
    expectTapTarget(widget, 'w_wo_day');
    expectTapTarget(layout, 'w_dp_cancel');
    expectTapTarget(layout, 'w_dp_prev');
    expectTapTarget(layout, 'w_dp_next');
    // Дальние дни доступны листанием, а не только окном вокруг текущего.
    expect(picker).toContain('w_dp_prev');
    expect(picker).toContain('w_dp_next');
    expect(picker).toContain('renderWindow');
  });
});

describe('полуночный рефреш виджета «Проведение»', () => {
  const provider = read('WorkoutWidgetProvider.java');
  const manifest = readMain('AndroidManifest.xml');

  it('действие объявлено в провайдере и в intent-filter ресивера', () => {
    expect(provider).toContain('ACTION_MIDNIGHT = "com.healthengine.app.action.WIDGET_WORKOUT_MIDNIGHT"');
    const receiver = between(manifest, '.widgets.WorkoutWidgetProvider', '</receiver>');
    expect(receiver).toContain('com.healthengine.app.action.WIDGET_WORKOUT_MIDNIGHT');
  });

  it('onUpdate и onEnabled ставят будильник, onDisabled снимает', () => {
    expect(between(provider, 'public void onUpdate', 'public void onEnabled')).toContain('scheduleMidnight(context)');
    expect(between(provider, 'public void onEnabled', 'public void onDisabled')).toContain('scheduleMidnight(context)');
    expect(between(provider, 'public void onDisabled', 'public void onReceive')).toContain('cancelMidnight(context)');
  });

  it('наступление полуночи перерисовывает виджеты и планирует следующую', () => {
    const receive = between(provider, 'public void onReceive', 'public static void updateAll');
    expect(receive).toContain('ACTION_MIDNIGHT.equals(action)');
    expect(receive).toContain('updateAll(context)');
    expect(receive).toContain('scheduleMidnight(context)');
  });

  it('будильник неточный: setAndAllowWhileIdle, без опоры на exact-alarm', () => {
    const schedule = between(provider, 'static void scheduleMidnight', 'static void cancelMidnight');
    expect(schedule).toContain('Calendar.DAY_OF_MONTH, 1');
    expect(schedule).toContain('AlarmManager.RTC_WAKEUP');
    expect(schedule).toContain('setAndAllowWhileIdle');
    expect(schedule).not.toContain('setExact');

    const intent = between(provider, 'static PendingIntent midnightIntent', 'static RemoteViews build');
    expect(intent).toContain('PendingIntent.getBroadcast');
    expect(intent).toContain('ACTION_MIDNIGHT');
  });
});

describe('статический превью виджета «Проведение»', () => {
  const info = readMain('res/xml/widget_workout_info.xml');
  const preview = readMain('res/layout/widget_workout_preview.xml');

  it('previewLayout — превью, initialLayout остаётся живым списком', () => {
    expect(info).toContain('android:previewLayout="@layout/widget_workout_preview"');
    expect(info).toContain('android:initialLayout="@layout/widget_workout"');
  });

  it('превью: день, упражнения, прогресс и кнопки без ListView', () => {
    expect(preview).toContain('День 2/3 · Верх');
    expect(preview).toContain('Жим лёжа');
    expect(preview).toContain('Тяга штанги в наклоне');
    expect(preview).toContain('Разведения гантелей');
    expect(preview).toContain('ProgressBar');
    expect(preview).toContain('✓ Завершить');
    expect(preview).toContain('Открыть');
    expect(preview).not.toContain('<ListView');
  });

  it('кнопки превью >=48dp с contentDescription', () => {
    for (const id of ['w_wo_preview_action', 'w_wo_preview_open']) {
      expectTapTarget(preview, id);
      expect(tapTargetBlock(preview, id)).toContain('android:contentDescription=');
    }
  });

  it('кнопка строки в превью — как у живого виджета («✓»), а не мёртвый «＋»', () => {
    // Превью рисует одну кнопку записи подхода в строке (живая строка: ✎/✓/⋯).
    // «＋» в превью обещал кнопку, которой в живом виджете нет.
    expect(preview).not.toContain('＋');
    expect(preview).toContain('android:text="✓"');
    expect(preview).toContain('android:contentDescription="Записать подход: Жим лёжа"');
  });
});

describe('доступность кнопок живого виджета', () => {
  const provider = read('WorkoutWidgetProvider.java');

  it('действие и «Открыть» получают contentDescription из build()', () => {
    expect(provider).toContain('v.setContentDescription(R.id.w_wo_action');
    expect(provider).toContain('v.setContentDescription(R.id.w_wo_open');
    expect(provider).toContain('Завершить тренировку — откроется подтверждение');
  });
});

describe('названия дней плана в пикере', () => {
  const bridge = read('WidgetBridgePlugin.java');
  const picker = read('WidgetDayPickerActivity.java');
  const layout = readMain('res/layout/activity_widget_day_picker.xml');

  it('syncWorkout кладёт dayLabels в workout_json: до 200 подписей по 40 символов', () => {
    const sync = between(bridge, 'public void syncWorkout', 'public void queueNutrition');
    expect(sync).toContain('call.getArray("dayLabels")');
    expect(sync).toContain('obj.put("dayLabels", cleanDayLabels(');

    const clean = between(bridge, 'private static JSONArray cleanDayLabels', 'private static final Pattern ISO_DATE');
    expect(clean).toContain('out.length() < 200');
    expect(clean).toContain('clip((String) value, 40)');
    // Битый/пустой вход — пустой массив, а не отказ всего syncWorkout.
    expect(clean).toContain('return new JSONArray();');
  });

  it('диалог читает optJSONArray и показывает label в тексте и contentDescription', () => {
    expect(picker).toContain('d.optJSONArray("dayLabels")');
    const button = between(picker, 'private TextView dayButton', 'private void pickDay');
    expect(button).toContain('!label.isEmpty()');
    expect(button).toContain('" · " + label');
    expect(button).toContain('" · сейчас"');
    expect(button).toContain('setContentDescription(');
    expect(button).toContain('+ label');
    // Окно вокруг текущего дня не сузилось.
    expect(picker).toContain('MAX_DAYS = 6');
  });

  it('w_dp_cancel остаётся тап-таргетом >= 48dp', () => {
    expectTapTarget(layout, 'w_dp_cancel');
  });
});

describe('отказ записи в очередь не выглядит успехом', () => {
  const providers = ['CalendarWidgetProvider.java', 'NutritionWidgetProvider.java', 'WaterQuickWidgetProvider.java'];

  it('редактор быстрого добавления проверяет enqueue до оптимистичных методов', () => {
    const quickAdd = read('WidgetQuickAddActivity.java');
    expectEnqueueChecked(quickAdd, 'this');
    // Пять путей: еда, правка порции, вода, задача, заметка.
    expect(quickAdd.match(/WidgetStore\.enqueue\(this, item\) < 0/g)?.length).toBe(5);
    expect(quickAdd).toContain('getString(R.string.nut_qa_toast_queue_full)');
  });

  it('провайдеры календаря/питания/воды проверяют enqueue с Context', () => {
    for (const file of providers) {
      const src = read(file);
      expectEnqueueChecked(src, 'context');
      // Тост отказа может брать строку из ресурсов (локализация) — важно, что он есть.
      expect(src).toMatch(/Toast\.makeText\(context, (?:context\.getString\(R\.string\.\w+\)|"Не удалось)/);
      // Ни одного «голого» enqueue: результат обязан попасть в условие.
      expect(src).not.toMatch(/^\s*WidgetStore\.enqueue\(context, item\);/m);
    }
  });

  it('Quick Settings тайл при отказе не обновляет UI и не показывает успех', () => {
    const tile = readApp('WaterTileService.java');
    expect(tile).toContain('queued = WidgetStore.enqueue(this, item)');
    expect(tile).toContain('if (queued < 0) return;');
    expect(tile).not.toMatch(/^\s*WidgetStore\.enqueue\(this, item\);/m);
  });
});

describe('переполнение очередей — явный отказ', () => {
  const store = read('WidgetStore.java');
  const push = between(
    store,
    'private static int pushToQueue(Context ctx, String key, JSONObject item, int cap)',
    'private static JSONArray takeQueue',
  );

  it('pushToQueue не вытесняет старый элемент, а возвращает -2', () => {
    expect(push).toContain('if (arr.length() >= cap) return -2;');
    expect(push).not.toContain('remove(0)');
    expect(push).not.toContain('while (arr.length()');
  });

  it('лимиты очередей сохранены: питание 50, тренировка 200', () => {
    expect(store).toContain('return pushToQueue(ctx, key, item, 50);');
    expect(store).toContain('pushToQueue(ctx, KEY_WORKOUT_QUEUE, item, 200)');
  });

  it('enqueue и enqueueWorkout возвращают код pushToQueue как есть', () => {
    const food = between(store, 'public static int enqueue(Context ctx', 'public static JSONArray drainQueue');
    expect(food).toContain('return pushToQueue(ctx, KEY_QUEUE, item);');
    const workout = between(store, 'public static int enqueueWorkout', 'public static JSONArray drainWorkoutQueue');
    expect(workout).toContain('return pushToQueue(ctx, KEY_WORKOUT_QUEUE, item, 200);');
  });
});

describe('отдых «Секундомер» (countUp): контракт workout_json.rest', () => {
  const snapshot = read('WorkoutSnapshot.java');
  const restClass = between(snapshot, 'static final class RestInfo', 'static final class CurrentInfo');
  const restParse = between(snapshot, 'static RestInfo rest(JSONObject d)', 'static CurrentInfo current(JSONObject d)');

  it('RestInfo парсит countUp/countUpStartedAtMs/elapsedSec с clamp', () => {
    expect(restClass).toContain('boolean countUp;');
    expect(restClass).toContain('long countUpStartedAtMs;');
    expect(restClass).toContain('int elapsedSec;');
    expect(restParse).toContain('r.countUp = o.optBoolean("countUp", false);');
    expect(restParse).toContain('r.countUpStartedAtMs = Math.max(0L, o.optLong("countUpStartedAtMs", 0L));');
    expect(restParse).toContain('r.elapsedSec = clamp(o.optInt("elapsedSec", 0), 0, 86400);');
  });

  it('isRunning/isActive/remainingSec учитывают countUp, не ломая timer', () => {
    const running = between(restClass, 'boolean isRunning(long nowWall)', '/** Идёт ли отдых');
    expect(running).toContain('active && running && (countUp || endAtMs > nowWall)');

    const active = between(restClass, 'boolean isActive(long nowWall)', 'int remainingSec(long nowWall)');
    expect(active).toContain('if (countUp) return true;');
    // Прежняя timer-ветка на месте.
    expect(active).toContain('if (endAtMs > 0) return endAtMs > nowWall;');
    expect(active).toContain('return remainingSec(nowWall) > 0 || endAtMs > nowWall;');

    const rem = between(restClass, 'int remainingSec(long nowWall)', 'long remainingMs(long nowWall)');
    expect(rem).toContain('if (countUp) return 0;');
    expect(rem).toContain('Math.ceil(Math.max(0L, endAtMs - nowWall) / 1000.0)');
  });

  it('elapsedAt/elapsedMs считают секундомер вверх и возвращают 0 для таймера', () => {
    const elapsedAt = between(restClass, 'int elapsedAt(long nowWall)', 'long elapsedMs(long nowWall)');
    expect(elapsedAt).toContain('if (!countUp) return 0;');
    expect(elapsedAt).toContain('running && countUpStartedAtMs > 0');
    expect(elapsedAt).toContain('nowWall - countUpStartedAtMs');
    expect(elapsedAt).toContain('return clamp(elapsedSec, 0, 86400);');
    expect(restClass).toContain('return elapsedAt(nowWall) * 1000L;');
  });

  it('плитка Quick Settings тоже показывает секундомер, а не «Отдых 00:00»', () => {
    const tile = between(snapshot, 'public static String tileSubtitle', 'static String stripDayPrefix');
    expect(tile).toContain('"Секундомер " + formatClock(rest.elapsedAt(now))');
    expect(tile).toContain('"Отдых " + formatClock(rest.remainingSec(now))');
  });

  it('виджет «Быстрый сет» показывает секундомер/паузу, а не «Отдых 00:00»', () => {
    const quick = read('QuickSetWidgetProvider.java');
    expect(quick).toContain('String restTxt = rest.countUp');
    expect(quick).toContain('"Секундомер " + WorkoutSnapshot.formatClock(rest.elapsedAt(nowWall))');
    expect(quick).toContain('"Отдых " + WorkoutSnapshot.formatClock(rest.remainingSec(nowWall))');
    expect(quick).toContain('if (!rest.isRunning(nowWall)) restTxt += " · пауза";');
  });
});

describe('live-уведомление: отдых «Секундомер»', () => {
  const notif = read('WorkoutLiveNotification.java');
  const postLive = between(notif, 'private static boolean postLive', 'private static void addRestActions');
  const restActions = between(notif, 'private static void addRestActions', 'private static void addSetAction');
  // Ветка countUp целиком (внутри неё есть свой if/else для running/paused).
  const countUpStart = postLive.indexOf('if (rest.countUp) {');
  const timerStart = postLive.indexOf('title = (restRunning ? "Отдых "', countUpStart);
  expect(countUpStart).toBeGreaterThanOrEqual(0);
  expect(timerStart).toBeGreaterThan(countUpStart);
  const countUpBranch = postLive.slice(countUpStart, timerStart);

  it('заголовок, критичный текст и Chronometer вверх; без ложного прогресса', () => {
    expect(countUpBranch).toContain('"Секундомер"');
    expect(countUpBranch).toContain('"Секундомер на паузе " + WorkoutSnapshot.formatClock(elapsed)');
    expect(countUpBranch).toContain('progressMax = 1;');
    expect(countUpBranch).toContain('progressVal = 0;');
    expect(countUpBranch).toContain('criticalText = WorkoutSnapshot.formatClock(elapsed);');
    expect(countUpBranch).toContain('usesChronometer = true;');
    expect(countUpBranch).toContain('countDown = false;');
    expect(countUpBranch).toContain('showWhen = true;');
    expect(countUpBranch).toContain('rest.countUpStartedAtMs > 0');
    expect(countUpBranch).toContain('nowWall - elapsed * 1000L');
    expect(countUpBranch).toContain('usesChronometer = false;');
    expect(countUpBranch).toContain('showWhen = false;');
    expect(countUpBranch).toContain('when = nowWall;');
    // detail общий с таймером: упражнение · подход · далее.
    expect(postLive).toContain('WorkoutSnapshot.joinNonEmpty(" · ", exName, setPart, nextPart)');
  });

  it('timer-ветка сохраняет обратный отсчёт, прогресс и when=endAt', () => {
    expect(postLive).toContain('title = (restRunning ? "Отдых " : "Отдых на паузе ")');
    expect(postLive).toContain('countDown = true;');
    expect(postLive).toContain('WorkoutSnapshot.clamp(rest.elapsedSec(nowWall), 0, progressMax)');
    expect(postLive).toContain('when = endAt;');
  });

  it('addRestActions: countUp — только «Стоп» (rest_skip), timer — −15/+15/Пропустить', () => {
    expect(notif).toContain('addRestActions(ctx, b, rest);');
    expect(restActions).toContain('boolean countUp = rest != null && rest.countUp;');
    const minusPlus = between(restActions, 'if (!countUp) {', 'Intent skip =');
    expect(minusPlus).toContain('"he://wo-act/rest-minus"');
    expect(minusPlus).toContain('REQ_REST_MINUS');
    expect(minusPlus).toContain('"−15"');
    expect(minusPlus).toContain('"he://wo-act/rest-plus"');
    expect(minusPlus).toContain('REQ_REST_PLUS');
    expect(minusPlus).toContain('"+15"');
    expect(restActions).toContain('WorkoutActionReceiver.ACTION_REST_SKIP, "he://wo-act/rest-skip"');
    expect(restActions).toContain('countUp ? "Стоп" : "Пропустить"');
    expect(restActions).toContain('REQ_REST_SKIP');
    // Request code'ы действий отдыха уникальны.
    const codes = [...notif.matchAll(/REQ_REST_(?:MINUS|PLUS|SKIP) = (\d+)/g)].map((m) => m[1]);
    expect(codes).toHaveLength(3);
    expect(new Set(codes).size).toBe(3);
  });
});

describe('виджет «Проведение»: отдых «Секундомер»', () => {
  const provider = read('WorkoutWidgetProvider.java');
  const bindRest = between(provider, 'private static boolean bindRestBox(', 'private static void bindUndo');

  it('подпись и значение: «Секундомер», пауза, elapsedAt', () => {
    expect(bindRest).toContain('boolean countUp = rest.countUp;');
    expect(bindRest).toContain('int shownSec = countUp ? rest.elapsedAt(nowWall) : rest.remainingSec(nowWall);');
    expect(bindRest).toContain('label = rest.sourceLabel.isEmpty() ? "Секундомер" : rest.sourceLabel;');
    expect(bindRest).toContain('label = rest.sourceLabel.isEmpty() ? "Отдых" : ("Отдых · " + rest.sourceLabel);');
    expect(bindRest).toContain('if (!running) label = label + " · пауза";');
  });

  it('running countUp — Chronometer вверх; пауза/фолбэк — статичный formatClock', () => {
    expect(bindRest).toContain('SystemClock.elapsedRealtime() - rest.elapsedMs(nowWall)');
    expect(bindRest).toContain('SystemClock.elapsedRealtime() + rest.remainingMs(nowWall)');
    expect(bindRest).toContain('v.setChronometerCountDown(chronoId, !countUp);');
    expect(bindRest).toContain('v.setChronometer(chronoId, base, null, true);');
    expect(bindRest).toContain('WorkoutSnapshot.formatClock(shownSec)');
  });

  it('±15 скрыты в countUp, «Стоп» вместо «Пропустить»; timer возвращает VISIBLE', () => {
    expect(bindRest).toContain('if (minusId != 0) v.setViewVisibility(minusId, View.GONE);');
    expect(bindRest).toContain('if (plusId != 0) v.setViewVisibility(plusId, View.GONE);');
    expect(bindRest).toContain('v.setViewVisibility(minusId, View.VISIBLE);');
    expect(bindRest).toContain('v.setViewVisibility(plusId, View.VISIBLE);');
    expect(bindRest).toContain('v.setViewVisibility(skipId, View.VISIBLE);');
    expect(bindRest).toContain('v.setTextViewText(skipId, countUp ? "Стоп" : "Пропустить");');
    expect(bindRest).toContain('WorkoutActionReceiver.ACTION_REST_SKIP');
  });

  it('a11y всех четырёх layout-ов: «секундомер» для countUp, «отдых» для timer', () => {
    const countUpA11y =
      provider.match(/", секундомер " \+ WorkoutSnapshot\.formatClock\(rest\.elapsedAt\(nowWall\)\)/g) ?? [];
    const timerA11y =
      provider.match(/", отдых " \+ WorkoutSnapshot\.formatClock\(rest\.remainingSec\(nowWall\)\)/g) ?? [];
    expect(countUpA11y).toHaveLength(4);
    expect(timerA11y).toHaveLength(4);
  });
});

describe('единицы профиля (kg/lb) и рутина дня в виджетах тренировки', () => {
  const snapshot = read('WorkoutSnapshot.java');
  const provider = read('WorkoutWidgetProvider.java');
  const training = read('TrainingWidgetProvider.java');
  const notif = read('WorkoutLiveNotification.java');
  const bridge = read('WidgetBridgePlugin.java');

  it('WorkoutSnapshot: isImperial/formatWeightFor/formatSetFor/targetTextFor/formatVolumeWithUnit', () => {
    expect(snapshot).toContain('static boolean isImperial(JSONObject snapshot)');
    expect(snapshot).toContain('"imperial".equals(snapshot.optString("units", ""))');
    expect(snapshot).toContain('static String formatWeightFor(JSONObject snapshot, double kg)');
    expect(snapshot).toContain(
      'static String formatSetFor(JSONObject snapshot, double weight, int reps, boolean bodyweight)',
    );
    expect(snapshot).toContain('static String targetTextFor(JSONObject snapshot, Target t)');
    expect(snapshot).toContain('static String formatVolumeWithUnit(JSONObject snapshot, int volumeKg)');
    expect(snapshot).toContain('return NutritionWidgetProvider.formatNum(lb) + " lb";');
    expect(snapshot).toContain('return NutritionWidgetProvider.formatNum(v) + " кг";');
    const weightFor = between(
      snapshot,
      'static double weightFor(JSONObject snapshot, double kg)',
      'static String formatWeightFor',
    );
    expect(weightFor).toContain('if (!isImperial(snapshot)) return kg;');
    expect(weightFor).toContain('Math.round(kgToLb(kg) * 10.0) / 10.0');
  });

  it('WorkoutWidgetProvider/WorkoutLiveNotification: все веса/тоннаж через хелперы снапшота', () => {
    expect(provider).toContain('WorkoutSnapshot.formatVolumeWithUnit(d, volumeKg)');
    expect(provider).toContain('WorkoutSnapshot.formatVolumeWithUnit(w, volumeKg)');
    expect(provider).toContain('WorkoutSnapshot.formatSetFor(d, cur.targetWeight, cur.targetReps, cur.bodyweight)');
    expect(provider).toContain('WorkoutSnapshot.formatSetFor(d, cur.prevWeight, cur.prevReps, cur.bodyweight)');
    expect(provider).toContain('WorkoutSnapshot.targetTextFor(d, quick)');
    expect(provider).not.toContain('NutritionWidgetProvider.formatNum(volumeKg) + " кг"');
    expect(notif).toContain('String subText = buildSummary(d, setsDone, setsPlanned, volumeKg)');
    expect(notif).toContain('WorkoutSnapshot.formatVolumeWithUnit(d, volume)');
    expect(notif).toContain('WorkoutSnapshot.formatSetFor(');
    expect(notif).not.toContain('NutritionWidgetProvider.formatNum(volume) + " кг"');
    expect(notif).not.toContain('NutritionWidgetProvider.formatNum(volumeKg) + " кг"');
    // В queue/optimistic-путь по-прежнему уходит кг (display-only конвертация).
    expect(provider).toContain('add.putExtra(WorkoutActionReceiver.EXTRA_WEIGHT, target.weight);');
  });

  it('WidgetBridgePlugin: units санитизируется (imperial только точным значением) и пишется в 3 снапшота', () => {
    expect(bridge).toContain('private static String cleanUnits(String raw)');
    expect(bridge).toContain('return "imperial".equals(raw) ? "imperial" : "metric";');
    const syncTraining = between(bridge, 'public void syncTraining', 'public void syncCompliance');
    expect(syncTraining).toContain('obj.put("units", cleanUnits(call.getString("units", "")));');
    expect(syncTraining).toContain('obj.put("routineToday", clip(call.getString("routineToday", ""), 40));');
    const syncSummary = between(bridge, 'public void syncSummary', 'private static JSONArray copyJsonArray');
    expect(syncSummary).toContain('obj.put("units", cleanUnits(call.getString("units", "")));');
    const syncWorkout = between(bridge, 'public void syncWorkout', 'public void queueNutrition');
    expect(syncWorkout).toContain('obj.put("units", cleanUnits(call.getString("units", "")));');
  });

  it('D5: routineToday показывается в «Тренировке» только вне живой сессии', () => {
    expect(training).toContain('String routineToday = WorkoutSnapshot.clip(d.optString("routineToday", ""), 40);');
    expect(training).toContain('String routineLine = !live && !routineToday.isEmpty()');
    expect(training).toContain('context.getString(R.string.widget_training_routine_today, routineToday)');
    expect(training).toContain('setContentDescription(R.id.w_training_root');
    expect(training).toContain('return WidgetStyle.apply(context, v, R.id.w_training_root);');
  });
});

describe('imperial: строки списка, быстрый сет и редактор подхода (display-only, очередь в кг)', () => {
  const service = read('WorkoutItemsWidgetService.java');
  const quickset = read('QuickSetWidgetProvider.java');
  const quickAdd = read('WidgetQuickAddActivity.java');

  it('WorkoutItemsWidgetService: строки и prefill через снапшот, старых metric-хелперов нет', () => {
    expect(service).toContain('WorkoutSnapshot.formatSetFor(snapshot,');
    expect(service.match(/WorkoutSnapshot\.formatSetFor\(snapshot,/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(service).not.toContain('WorkoutSnapshot.formatSet(');
    expect(service).not.toContain('WorkoutSnapshot.formatWeight(');
    expect(service).toContain('WorkoutSnapshot.formatWeightFor(snapshot, prefillWeight)');
    expect(service).not.toContain('" кг"');
    // «✓» пишет в очередь канонические кг (target.weight), не lb-подпись.
    expect(service).toContain('addFill.putExtra(WorkoutActionReceiver.EXTRA_WEIGHT, target.weight);');
  });

  it('QuickSetWidgetProvider: цель в единицах снапшота, очередь в кг', () => {
    expect(quickset).toContain('WorkoutSnapshot.targetTextFor(d, target)');
    expect(quickset.match(/WorkoutSnapshot\.targetTextFor\(d, target\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(quickset).not.toContain('WorkoutSnapshot.targetText(');
    expect(quickset).not.toContain('" кг"');
    expect(quickset).toContain('add.putExtra(WorkoutActionReceiver.EXTRA_WEIGHT, target.weight);');
  });

  it('WidgetQuickAddActivity: подпись/тост в lb, ввод lb → кг перед workout_queue', () => {
    expect(quickAdd).toContain('workoutSnapshot = WidgetStore.getJson(this, WidgetStore.KEY_WORKOUT);');
    expect(quickAdd).toContain('imperial = WorkoutSnapshot.isImperial(workoutSnapshot);');
    expect(quickAdd).toContain('applyWeightUnitLabel(setRow)');
    expect(quickAdd).toContain('R.string.nut_qa_label_weight_lb');
    expect(quickAdd).toContain('R.string.nut_qa_label_weight_kg');
    expect(quickAdd).toContain('R.string.nut_qa_toast_set_added_lb');
    expect(quickAdd).not.toContain('" кг"');
    const saveSet = between(quickAdd, 'private boolean saveSet', 'private static double parseDecimal');
    const convertAt = saveSet.indexOf('WorkoutSnapshot.lbToKg(enteredWeight)');
    const clampAt = saveSet.indexOf('double weight = Math.max(0, Math.min(500, kgWeight));');
    const putAt = saveSet.indexOf('item.put("weight", weight);');
    expect(convertAt).toBeGreaterThanOrEqual(0);
    expect(clampAt).toBeGreaterThan(convertAt);
    expect(putAt).toBeGreaterThan(clampAt);
    // Клампим уже канонические кг, а не отображаемые lb (иначе 600 lb → 500 lb).
    expect(saveSet).not.toContain('Math.min(500, parseDecimal(weightEt))');
    expect(saveSet).toContain('WorkoutWidgetProvider.optimisticSet(this, name, weight, reps);');
  });

  it('строки imperial-подхода есть в RU/EN ресурсах', () => {
    const ru = readMain('res/values/widget_quickadd_strings.xml');
    const en = readMain('res/values-en/widget_quickadd_strings.xml');
    expect(ru).toContain('<string name="nut_qa_label_weight_lb">Вес, lb</string>');
    expect(en).toContain('<string name="nut_qa_label_weight_lb">Weight, lb</string>');
    expect(ru).toContain('%1$s lb × %2$d');
    expect(en).toContain('%1$s lb × %2$d');
  });
});

describe('WorkoutActions: ±15 не трогает секундомер', () => {
  const actions = read('WorkoutActions.java');
  const restAdd = between(actions, 'static boolean enqueueRestAdd', 'static boolean enqueueRestSkip');

  it('enqueueRestAdd сразу возвращает false для countUp', () => {
    const guard = restAdd.indexOf('if (restInfo.countUp) return false;');
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(restAdd.indexOf('if (!restInfo.isActive(now)) return false;')).toBeGreaterThan(guard);
    expect(restAdd.indexOf('WidgetStore.enqueueWorkout(ctx, item)')).toBeGreaterThan(guard);
    // Timer-путь не тронут.
    expect(restAdd).toContain('rest.put("totalSec", total);');
    expect(restAdd).toContain('rest.put("endAtMs", endAt);');
  });
});
