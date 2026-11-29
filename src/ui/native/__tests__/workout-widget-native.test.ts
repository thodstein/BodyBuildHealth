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

describe('нативный виджет «Проведение»: отдельная очередь тренировки', () => {
  const store = read('WidgetStore.java');
  const provider = read('WorkoutWidgetProvider.java');
  const quickAdd = read('WidgetQuickAddActivity.java');
  const bridge = read('WidgetBridgePlugin.java');

  it('WidgetStore держит workout_queue рядом с nutrition_queue и общие helpers', () => {
    expect(store).toContain('KEY_QUEUE = "nutrition_queue"');
    expect(store).toContain('KEY_WORKOUT_QUEUE = "workout_queue"');
    expect(store).toContain('getWorkoutQueue(');
    expect(store).toContain('enqueueWorkout(');
    expect(store).toContain('drainWorkoutQueue(');
    expect(store).toContain('workoutQueueSize(');
    // Очередь тренировки пишется/читается своим ключом, а не KEY_QUEUE питания.
    expect(store).toContain('pushToQueue(ctx, KEY_WORKOUT_QUEUE, item)');
    expect(store).toContain('takeQueue(ctx, KEY_WORKOUT_QUEUE)');
    // Очередь снимается с диска синхронно: kill между drain и записью не должен
    // вернуть те же подходы повторно.
    expect(store).toContain('remove(key).commit()');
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

  it('мост отдаёт workout-очередь отдельным методом; drainQueue — по-прежнему питание', () => {
    expect(bridge).toMatch(/@PluginMethod\s+public void drainWorkoutQueue/);
    const drainWorkout = between(bridge, 'public void drainWorkoutQueue', 'public void queueSize');
    expect(drainWorkout).toContain('WidgetStore.drainWorkoutQueue(ctx)');
    expect(drainWorkout).toContain('ret.put("items", arr.toString())');
    expect(drainWorkout).toContain('ret.put("count", arr.length())');

    const drainQueue = between(bridge, 'public void drainQueue', 'public void drainWorkoutQueue');
    expect(drainQueue).toContain('WidgetStore.drainQueue(ctx)');
    expect(drainQueue).not.toContain('drainWorkoutQueue');
  });
});

describe('bodyweight 0 с виджета', () => {
  const service = read('WorkoutItemsWidgetService.java');
  const quickAdd = read('WidgetQuickAddActivity.java');
  const provider = read('WorkoutWidgetProvider.java');

  it('снапшот bodyweight доезжает до редактора как EXTRA_BODYWEIGHT', () => {
    expect(service).toContain('WorkoutWidgetProvider.putBodyweightExtra(setIntent, ex)');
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

  it('тап по строке — ACTION_OPEN с target/dayIndex/exercise и уникальным data', () => {
    const rowIntent = between(service, 'Intent rowIntent', 'Intent setIntent');
    expect(rowIntent).toContain('new Intent(ctx, MainActivity.class)');
    expect(rowIntent).toContain('WidgetStore.ACTION_OPEN');
    expect(rowIntent).toContain('WidgetStore.EXTRA_TARGET, WidgetStore.TARGET_TRAINING_RUN');
    expect(rowIntent).toContain('WidgetStore.EXTRA_DAY_INDEX, dayIndex');
    expect(rowIntent).toContain('WidgetStore.EXTRA_EXERCISE, name');
    expect(rowIntent).toContain('he://wo-row/');
    expect(rowIntent).toContain('setData(');

    // «＋» открывает редактор подхода и не притворяется deep link'ом строки.
    const setIntent = between(service, 'Intent setIntent', 'return v;');
    expect(setIntent).not.toContain('EXTRA_DAY_INDEX');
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
