/**
 * widget-bridge.test.ts — JS-фасад виджетов APK.
 * Вне native (jsdom = web) плагин недоступен: проверяем фолбэк-пути
 * (снапшоты/очередь в localStorage), чистые хелперы и разбор очереди
 * виджет -> дневники. Ни один вызов не бросает наружу.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import {
  formatTimer,
  clampPct,
  clampMl,
  parseQueueItems,
  queueWaterMl,
  queueFood,
  queueWidgetSize,
  drainWidgetQueue,
  ackWorkoutQueue,
  syncTrainingWidget,
  syncComplianceWidget,
  syncNutritionWidget,
  syncWorkoutWidget,
  consumeWidgetLaunchTarget,
  consumeWidgetLaunch,
  requestPinWidget,
  widgetTimerCommand,
  getWidgetTimerState,
  readFallbackSnapshot,
  resetWidgetBridgeCache,
  normalizeWidgetOpacity,
  widgetOpacity,
  setWidgetOpacity,
  WIDGET_OPACITIES,
  WIDGET_DAY_ITEMS_CAP,
} from '../widget-bridge';
import {
  applyWidgetQueue,
  normalizeMealKey,
  collectWorkout,
  collectCompliance,
  collectNutrition,
  addDaysIso,
  resolveWorkoutPlan,
  formatPlanLine,
  trainingWeekdays,
  collectCalendar,
  watchNutritionForWidgets,
} from '../../ui/native/widget-sync';
import { localIsoDate } from '../local-date';
import { notifyPlRuntimeSaved } from '../pl-runtime-events';
import { PL_CHECKIN_EVENT } from '../../engines/lms/pl-readiness-adjust.engine';
import { saveSessions, startSession } from '../../engines/workout-logger.engine';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { MEAL_PRESETS } from '../../ui/screens/NutritionScreen_parts/diary/hooks/useDiaryMealTypes';

beforeEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  resetWidgetBridgeCache();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  resetWidgetBridgeCache();
});

describe('чистые хелперы', () => {
  it('1. formatTimer MM:SS', () => {
    expect(formatTimer(0)).toBe('00:00');
    expect(formatTimer(90)).toBe('01:30');
    expect(formatTimer(65)).toBe('01:05');
    expect(formatTimer(3600)).toBe('60:00');
    expect(formatTimer(-5)).toBe('00:00');
    expect(formatTimer(NaN)).toBe('00:00');
  });

  it('2. clampPct/clampMl', () => {
    expect(clampPct(150)).toBe(100);
    expect(clampPct(-3)).toBe(0);
    expect(clampPct(72.4)).toBe(72);
    expect(clampPct(NaN)).toBe(0);
    expect(clampMl(0)).toBe(250);
    expect(clampMl(-10)).toBe(250);
    expect(clampMl(5000)).toBe(2000);
    expect(clampMl(330)).toBe(330);
  });

  it('3. parseQueueItems фильтрует мусор', () => {
    expect(parseQueueItems('not-json')).toEqual([]);
    expect(parseQueueItems('{"a":1}')).toEqual([]);
    expect(
      parseQueueItems(
        JSON.stringify([
          { type: 'water', ml: 250, ts: 1 },
          { type: 'food', name: 'X', ts: 2 },
          { type: 'unknown' },
          null,
          42,
        ]),
      ),
    ).toEqual([
      { type: 'water', ml: 250, ts: 1 },
      { type: 'food', name: 'X', ts: 2 },
    ]);
  });

  it('3b. parseQueueItems сохраняет действия live-тренировки (отдых/пауза/undo)', () => {
    const items = parseQueueItems(
      JSON.stringify([
        { type: 'rest_add', deltaSec: 15, id: 'r1', ts: 1 },
        { type: 'rest_skip', id: 'r2', ts: 2 },
        { type: 'set_undo', id: 'r3', ts: 3 },
        { type: 'workout_pause', paused: true, id: 'r4', ts: 4 },
      ]),
    );
    expect(items.map((it) => it.type)).toEqual(['rest_add', 'rest_skip', 'set_undo', 'workout_pause']);
    expect(items[0]).toMatchObject({ deltaSec: 15, id: 'r1' });
    expect(items[3]).toMatchObject({ paused: true, id: 'r4' });
  });
});

describe('фолбэк вне native', () => {
  it('4. очередь воды копится и дренируется с очисткой', async () => {
    expect(await queueWidgetSize()).toBe(0);
    expect(await queueWaterMl(250)).toBe(1);
    expect(await queueWaterMl(500)).toBe(2);
    expect(await queueWidgetSize()).toBe(2);
    const items = await drainWidgetQueue();
    expect(items.length).toBe(2);
    expect(items[0].type).toBe('water');
    expect(await queueWidgetSize()).toBe(0);
    expect(await drainWidgetQueue()).toEqual([]);
  });

  it('5. очередь еды режет невалидные значения', async () => {
    await queueFood({ name: 'Творог', kcal: 240, p: 34, f: 10, c: 6, meal: 'snack' });
    await queueFood({ name: '', kcal: NaN, p: -1, f: 0, c: 0, meal: 'lunch' });
    const items = await drainWidgetQueue();
    expect(items.length).toBe(2);
    expect(items[1].kcal).toBe(0);
    expect(items[1].p).toBe(0);
  });

  it('6. снапшоты пишутся в фолбэк и читаются', async () => {
    expect(await syncTrainingWidget({ title: 'A', subtitle: 'B', meta: 'C' })).toBe(false);
    expect(await syncComplianceWidget({ pct: 142, label: 'L', detail: 'D' })).toBe(false);
    expect(
      await syncNutritionWidget({
        kcal: 1,
        targetKcal: 2,
        protein: 3,
        fat: 4,
        carbs: 5,
        targetProtein: 6,
        targetFat: 7,
        targetCarbs: 8,
        waterMl: 9,
        waterTargetMl: 10,
      }),
    ).toBe(false);
    const n = readFallbackSnapshot('nutrition') as {
      kcal: number;
      protein: number;
      fat: number;
      carbs: number;
      waterMl: number;
      targetProtein: number;
      targetFat: number;
      targetCarbs: number;
      waterTargetMl: number;
    };
    expect(n.kcal).toBe(1);
    expect(n.fat).toBe(4);
    expect(n.carbs).toBe(5);
    expect(n.targetProtein).toBe(6);
    expect(n.targetCarbs).toBe(8);
    expect(n.waterTargetMl).toBe(10);
    const t = readFallbackSnapshot('training') as { title: string };
    expect(t.title).toBe('A');
    const c = readFallbackSnapshot('compliance') as { pct: number };
    expect(c.pct).toBe(100);
  });

  it('7. launch target и pin вне native — безопасные no-op', async () => {
    expect(await consumeWidgetLaunchTarget()).toBeNull();
    expect(await requestPinWidget('timer')).toEqual({ requested: false, reason: 'not-native' });
  });

  it('8. таймер вне native возвращает фолбэк без бросков', async () => {
    expect(await widgetTimerCommand('preset', 60)).toEqual({
      running: true,
      remainingSec: 60,
      durationSec: 60,
    });
    expect(await getWidgetTimerState()).toEqual({
      running: false,
      remainingSec: 90,
      durationSec: 90,
    });
  });

  it('8b. ackWorkoutQueue вне native — безопасный no-op', async () => {
    await expect(ackWorkoutQueue(['w1', 'w2'])).resolves.toEqual({ ok: false, queue: 0 });
    await expect(ackWorkoutQueue([])).resolves.toEqual({ ok: false, queue: 0 });
  });
});

describe('очередь -> дневники', () => {
  it('9. вода из виджета падает в he_water_log', async () => {
    await queueWaterMl(250);
    await queueWaterMl(500);
    const applied = applyWidgetQueue(await drainWidgetQueue());
    expect(applied).toEqual({
      waterMl: 750,
      waterRemovedMl: 0,
      foods: 0,
      foodsRemoved: 0,
      foodsEdited: 0,
      tasks: 0,
      tasksAdded: 0,
      notesAdded: 0,
      setsAdded: 0,
      setsPending: 0,
      workoutsStarted: 0,
      workoutsFinished: 0,
    });
    const log = JSON.parse(localStorage.getItem('he_water_log') || '[]');
    // Канон даты — локальный календарь (`local-date`), а не UTC: `toISOString()`
    // в UTC+10 до 10:00 утра отдаёт «вчера», и тест падал только по утрам.
    const today = localIsoDate();
    const row = log.find((e: { date: string }) => e.date === today);
    expect(row.amountMl).toBe(750);
  });

  it('10. еда из виджета падает в nutrition_diary_v2 (секция дневника)', async () => {
    await queueFood({ name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 55, meal: 'breakfast' });
    const applied = applyWidgetQueue(await drainWidgetQueue());
    expect(applied).toEqual({
      waterMl: 0,
      waterRemovedMl: 0,
      foods: 1,
      foodsRemoved: 0,
      foodsEdited: 0,
      tasks: 0,
      tasksAdded: 0,
      notesAdded: 0,
      setsAdded: 0,
      setsPending: 0,
      workoutsStarted: 0,
      workoutsFinished: 0,
    });
    const diary = JSON.parse(localStorage.getItem('nutrition_diary_v2') || '{}');
    const dates = Object.keys(diary).filter((k) => k !== '__version');
    expect(dates.length).toBe(1);
    // Английский ключ виджета приводим к подписи дневника, иначе блюдо
    // оказывается в невидимой секции «breakfast».
    expect(diary[dates[0]].meals['Завтрак'][0].name).toBe('Овсянка');
    expect(diary[dates[0]].meals['Завтрак'][0].kcal).toBe(300);
  });

  it('11. битый элемент не роняет остальные', async () => {
    await queueWaterMl(250);
    const applied = applyWidgetQueue([
      { type: 'water', ml: 100, ts: Date.now() },
      { type: 'food', name: '', ts: Date.now() },
      null as never,
    ]);
    expect(applied.waterMl).toBe(100);
    expect(applied.foods).toBe(0);
  });

  it('12. задача из виджета отмечается в планшете', async () => {
    const { addCoachTask, readCoachPlanner, writeCoachPlanner, emptyCoachPlanner } =
      await import('../../engines/coach/coach-planner.engine');
    const added = addCoachTask(emptyCoachPlanner(), { title: 'Сдать ферритин', date: localIsoDate() });
    writeCoachPlanner(localStorage, added.store);
    const applied = applyWidgetQueue([{ type: 'task', id: added.task!.id, done: true, ts: Date.now() }]);
    expect(applied.tasks).toBe(1);
    const stored = readCoachPlanner(localStorage);
    expect(stored.items.find((t) => t.id === added.task!.id)?.done).toBe(true);
  });

  it('13. быстрая задача из виджета создаётся с нативным id', async () => {
    const { readCoachPlanner } = await import('../../engines/coach/coach-planner.engine');
    const applied = applyWidgetQueue([
      {
        type: 'task_add',
        id: 'w_task_1',
        title: 'Позвонить тренеру',
        date: localIsoDate(),
        time: '18:00',
        priority: 'high',
        ts: Date.now(),
      },
    ]);
    expect(applied.tasksAdded).toBe(1);
    const stored = readCoachPlanner(localStorage);
    const task = stored.items.find((t) => t.id === 'w_task_1');
    expect(task?.title).toBe('Позвонить тренеру');
    expect(task?.time).toBe('18:00');
    expect(task?.priority).toBe('high');
  });

  it('14. быстрая заметка из виджета создаётся с чек-листом', async () => {
    const { readCoachNotes } = await import('../../engines/coach/coach-notes.engine');
    const applied = applyWidgetQueue([
      {
        type: 'note_add',
        id: 'w_note_1',
        title: 'После тренировки',
        checklist: [
          { id: 'c_1', text: 'Растяжка', done: false },
          { id: 'c_2', text: 'Протеин', done: false },
        ],
        ts: Date.now(),
      },
    ]);
    expect(applied.notesAdded).toBe(1);
    const note = readCoachNotes(localStorage).items.find((n) => n.id === 'w_note_1');
    expect(note?.title).toBe('После тренировки');
    expect(note?.checklist?.length).toBe(2);
  });

  it('15. отметка «сделано» у только что добавленной с виджета задачи не теряется', async () => {
    const { readCoachPlanner } = await import('../../engines/coach/coach-planner.engine');
    // Порядок как в очереди: сначала задача, потом её отметка.
    const applied = applyWidgetQueue([
      { type: 'task', id: 'w_task_2', done: true, ts: Date.now() },
      {
        type: 'task_add',
        id: 'w_task_2',
        title: 'Выпить креатин',
        date: localIsoDate(),
        ts: Date.now(),
      },
    ]);
    expect(applied.tasksAdded).toBe(1);
    const stored = readCoachPlanner(localStorage);
    const task = stored.items.find((t) => t.id === 'w_task_2');
    expect(task?.title).toBe('Выпить креатин');
    expect(task?.done).toBe(true);
  });
});

describe('прозрачность фона виджетов', () => {
  it('16. ступени 100 / 85 / 70 / 50', () => {
    expect(WIDGET_OPACITIES).toEqual([100, 85, 70, 50]);
    expect(normalizeWidgetOpacity(100)).toBe(100);
    expect(normalizeWidgetOpacity(92)).toBe(85);
    expect(normalizeWidgetOpacity(80)).toBe(70);
    expect(normalizeWidgetOpacity(60)).toBe(50);
    expect(normalizeWidgetOpacity(0)).toBe(50);
    expect(normalizeWidgetOpacity(Number.NaN)).toBe(100);
  });

  it('17. вне APK прозрачность 100 и вызовы не бросают', async () => {
    expect(await widgetOpacity()).toBe(100);
    expect(await setWidgetOpacity(80)).toBe(70);
  });
});

describe('приёмы пищи из виджета', () => {
  it('18. английские ключи приводятся к подписям дневника', () => {
    expect(normalizeMealKey('breakfast')).toBe('Завтрак');
    expect(normalizeMealKey('lunch')).toBe('Обед');
    expect(normalizeMealKey('dinner')).toBe('Ужин');
    expect(normalizeMealKey('snack')).toBe('Перекус');
    expect(normalizeMealKey('Ужин')).toBe('Ужин');
    expect(normalizeMealKey('')).toBe('Перекус');
  });
});

describe('виджет «Проведение тренировки»', () => {
  const ACTIVE_KEY = 'he_workout_active_v1';
  const LOG_KEY = 'he_workout_log_v2';

  // День плана выбирается по дню недели (`pickPlanDayIndex`), поэтому «сегодня»
  // фиксируем на понедельнике: иначе для 2-дневного плана во вторник–воскресенье
  // резолвится другой день («Низ A» с одним упражнением вместо «Верх A»), и тесты
  // падают не из-за кода, а из-за даты прогона.
  // Плата: настоящий день недели в этих тестах больше не проверяется — если виджет обязан
  // реагировать на реальный день, нужен отдельный кейс без подмены даты.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 23, 10, 0, 0)); // Пн 2026-11-23, 10:00 локального времени
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const PLAN = {
    days: [
      {
        label: 'Верх A',
        exercises: [
          {
            name: 'Жим лёжа',
            muscleGroup: 'chest',
            restSec: 120,
            targetSets: [
              { weight: 80, reps: 8, rir: 2 },
              { weight: 80, reps: 8, rir: 1 },
            ],
          },
          {
            name: 'Тяга блока',
            muscleGroup: 'back',
            targetSets: [{ weight: 60, reps: 12, rir: 3 }],
          },
        ],
      },
      {
        label: 'Низ A',
        exercises: [{ name: 'Присед', muscleGroup: 'legs', targetSets: [{ weight: 100, reps: 5, rir: 2 }] }],
      },
    ],
    focus: 'upper_lower',
    week: 3,
    track: 'bb',
  };

  const seedPlan = () => localStorage.setItem('he_pl_runtime', JSON.stringify(PLAN));

  it('19. план дня: упражнения, подходы и строка плана', () => {
    seedPlan();
    const plan = resolveWorkoutPlan(localIsoDate());
    expect(plan).not.toBeNull();
    expect(plan!.exercises.length).toBe(2);
    expect(plan!.plannedSets).toBe(3);
    expect(formatPlanLine(plan!.exercises[0])).toBe('2×8 · 80 кг');
    // Один подход в плане — RIR выводится, диапазоны не выдумываются.
    expect(formatPlanLine(plan!.exercises[1])).toBe('1×12 · 60 кг · RIR 3');
  });

  it('20. без живой сессии снапшот показывает план с нулевым прогрессом', () => {
    seedPlan();
    const snap = collectWorkout();
    expect(snap.live).toBe(false);
    expect(snap.title).not.toMatch(/●/);
    expect(snap.exercises[0].name).toBe('Жим лёжа');
    expect(snap.exercises[0].done).toBe(0);
    expect(snap.exercises[0].planned).toBe(2);
    expect(snap.exercises[0].weight).toBe(80);
    expect(snap.setsPlanned).toBe(3);
    expect(snap.progress).toBe(0);
  });

  it('20b. bodyweight-флаг: подтягивания true, штанга false — и он доезжает до моста', async () => {
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: [
          {
            label: 'День A',
            exercises: [
              { name: 'Подтягивания', muscleGroup: 'back', targetSets: [{ weight: 0, reps: 8, rir: 2 }] },
              { name: 'Жим лёжа', muscleGroup: 'chest', targetSets: [{ weight: 80, reps: 8, rir: 2 }] },
            ],
          },
        ],
      }),
    );

    const snap = collectWorkout();
    expect(snap.exercises.find((ex) => ex.name === 'Подтягивания')?.bodyweight).toBe(true);
    expect(snap.exercises.find((ex) => ex.name === 'Жим лёжа')?.bodyweight).toBe(false);

    // Именно boolean (без округления/строк): нативный «＋» по нему разрешает 0 кг.
    await syncWorkoutWidget(snap);
    const stored = readFallbackSnapshot('workout') as {
      exercises: { name: string; bodyweight?: boolean }[];
    };
    expect(stored.exercises.find((ex) => ex.name === 'Подтягивания')?.bodyweight).toBe(true);
    expect(stored.exercises.find((ex) => ex.name === 'Жим лёжа')?.bodyweight).toBe(false);
  });

  it('20c. rest-секундомер (countUp) доезжает до нативного моста без потери полей', async () => {
    seedPlan();
    const snap = collectWorkout();
    await syncWorkoutWidget({
      ...snap,
      rest: {
        active: true,
        running: true,
        endAtMs: 0,
        totalSec: 0,
        remainingSec: 0,
        countUp: true,
        countUpStartedAtMs: 1797740000000,
        elapsedSec: 42,
        source: 'plan',
        sourceLabel: 'Секундомер',
        exerciseIndex: 0,
        exerciseName: 'Жим лёжа',
        nextLabel: '82.5×8',
      },
    });
    const stored = readFallbackSnapshot('workout') as {
      rest?: {
        active: boolean;
        running: boolean;
        endAtMs: number;
        countUp?: boolean;
        countUpStartedAtMs?: number;
        elapsedSec?: number;
      };
    };
    expect(stored.rest).toMatchObject({
      active: true,
      running: true,
      endAtMs: 0,
      countUp: true,
      countUpStartedAtMs: 1797740000000,
      elapsedSec: 42,
    });
  });

  it('21. подход с виджета запускает сессию из плана и пишется в live-сессию', () => {
    seedPlan();
    const applied = applyWidgetQueue([
      { type: 'set_add', exerciseName: 'Жим лёжа', weight: 82.5, reps: 7, rir: 2, ts: Date.now() },
    ]);
    expect(applied.setsAdded).toBe(1);
    expect(applied.workoutsStarted).toBe(1);

    const active = JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null');
    expect(active).not.toBeNull();
    expect(active.exercises.length).toBe(2);
    const set = active.exercises[0].sets[0];
    expect(set.weightKg).toBe(82.5);
    expect(set.reps).toBe(7);
    expect(set.rir).toBe(2);
    // RPE выводится как 10 − RIR, если не задан явно.
    expect(set.rpe).toBe(8);
    expect(active.plannedSetsTotal).toBe(3);

    // Снапшот после записи: живая сессия, прогресс 1 из 3.
    const snap = collectWorkout();
    expect(snap.live).toBe(true);
    expect(snap.setsDone).toBe(1);
    expect(snap.exercises[0].done).toBe(1);
    expect(snap.progress).toBe(33);
  });

  it('22. техника и пауза сохраняются в подходе', () => {
    seedPlan();
    applyWidgetQueue([
      {
        type: 'set_add',
        exerciseName: 'Жим лёжа',
        weight: 100,
        reps: 3,
        rir: 1,
        rpe: 9.5,
        technique: 5,
        pause: true,
        notes: 'локти ближе',
        ts: Date.now(),
      },
    ]);
    const active = JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null');
    const set = active.exercises[0].sets[0];
    expect(set.rpe).toBe(9.5);
    expect(set.techniqueScore).toBe(5);
    expect(set.pause).toBe(true);
    expect(set.notes).toBe('локти ближе');
  });

  it('23. «Завершить» сохраняет сессию в журнал и очищает живую', () => {
    seedPlan();
    applyWidgetQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, rir: 2, ts: Date.now() }]);
    const res = applyWidgetQueue([{ type: 'workout_finish', ts: Date.now() }]);
    expect(res.workoutsFinished).toBe(1);
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull();

    const log = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
    expect(log.length).toBe(1);
    expect(log[0].totalSets).toBe(1);
    expect(log[0].exercises[0].exerciseName).toBe('Жим лёжа');
    // После завершения виджет снова показывает план, а не «идёт».
    expect(collectWorkout().live).toBe(false);
  });

  it('24. вес 0 отклоняется: ни подхода, ни сессии', () => {
    seedPlan();
    const res = applyWidgetQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 0, reps: 8, ts: Date.now() }]);
    expect(res.setsAdded).toBe(0);
    expect(res.workoutsStarted).toBe(0);
    expect(localStorage.getItem(ACTIVE_KEY)).toBeNull();
  });

  it('25. без плана снапшот честно пуст и не выдумывает упражнения', () => {
    const snap = collectWorkout();
    expect(snap.exercises).toEqual([]);
    expect(snap.subtitle).toContain('План не найден');
  });

  it('26. график тренировок дня: настройка профиля и раскладка daysPerWeek', () => {
    expect(trainingWeekdays({ daysPerWeek: 3 })).toEqual([true, false, true, false, true, false, false]);
    expect(
      trainingWeekdays({
        daysPerWeek: 3,
        schedule: {
          enabled: true,
          scheduleType: 'weekly',
          weeklyDays: [true, false, false, true, false, false, false],
        },
      }),
    ).toEqual([true, false, false, true, false, false, false]);
  });
});

describe('календарь: тренировки, БАДы, фарма и дела', () => {
  it('27. график тренировок попадает в события календаря', () => {
    const cal = collectCalendar();
    const training = cal.items.filter((i) => i.kind === 'training');
    expect(training.length).toBeGreaterThan(30);
    // Дни недели тренировок повторяются по графику, а не «каждый день».
    const dows = new Set(training.map((t) => new Date(`${t.date}T00:00:00`).getDay()));
    expect(dows.size).toBeGreaterThan(0);
    expect(dows.size).toBeLessThan(7);
    expect(training[0].title).toContain('Тренировка');
  });

  it('28. БАДы и инъекции видны, «сделано» берётся из дневников', () => {
    const today = localIsoDate();
    localStorage.setItem('he_support_plan_result', JSON.stringify(['mag', 'd3']));
    localStorage.setItem(
      'he_support_diary',
      JSON.stringify([{ date: today, substances: { mag: { taken: true }, d3: { taken: true } } }]),
    );
    const dow = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
    localStorage.setItem(
      'he_injection_schedule',
      JSON.stringify([
        { id: 'inj1', substance: 'Тестостерон энантат', dose: '250 мг', daysOfWeek: [dow], active: true },
      ]),
    );
    localStorage.setItem(
      'he_injection_diary',
      JSON.stringify([{ date: today, substance: 'Тестостерон энантат', dose: '250 мг' }]),
    );

    const cal = collectCalendar();
    const supp = cal.items.find((i) => i.kind === 'supp' && i.date === today);
    expect(supp).toBeTruthy();
    expect(supp!.done).toBe(true);
    expect(supp!.title).toContain('БАДы');

    const pharma = cal.items.find((i) => i.kind === 'pharma' && i.date === today);
    expect(pharma).toBeTruthy();
    expect(pharma!.done).toBe(true);
    expect(pharma!.title).toContain('Тестостерон');
  });

  it('29. личные дела остаются в календаре с kind=task', async () => {
    const { addCoachTask, readCoachPlanner, writeCoachPlanner, emptyCoachPlanner } =
      await import('../../engines/coach/coach-planner.engine');
    const added = addCoachTask(emptyCoachPlanner(), { title: 'Позвонить врачу', date: localIsoDate() });
    writeCoachPlanner(localStorage, added.store);

    const cal = collectCalendar();
    const task = cal.items.find((i) => i.id === added.task!.id);
    expect(task).toBeTruthy();
    expect(task!.kind).toBe('task');
    expect(task!.title).toBe('Позвонить врачу');
  });
});

describe('аналитика питания: день, неделя, месяц', () => {
  it('30. еда из виджета несёт порцию и приём пищи', async () => {
    await queueFood({ name: 'Овсянка', kcal: 350, p: 12, f: 8, c: 55, meal: 'Завтрак', qty: 250 });
    await queueFood({ name: 'Гигантская порция', kcal: 900, p: 1, f: 1, c: 1, meal: 'lunch', qty: 99999 });
    const items = await drainWidgetQueue();
    expect(items[0].qty).toBe(250);
    expect(items[0].meal).toBe('Завтрак');
    // Порция ограничена 5 кг — как и в дневнике.
    expect(items[1].qty).toBe(5000);
  });

  it('31. syncNutritionWidget держит периоды и обрезает отрицательные значения', async () => {
    const ok = await syncNutritionWidget({
      kcal: 100,
      targetKcal: 2000,
      protein: 10,
      fat: 5,
      carbs: 20,
      targetProtein: 100,
      targetFat: 60,
      targetCarbs: 200,
      waterMl: 300,
      waterTargetMl: 2000,
      periods: {
        day: { kcal: 100, protein: 10, fat: 5, carbs: 20, waterMl: 300, days: 1, waterDays: 1 },
        week: { kcal: -50, protein: 70, fat: -1, carbs: 120, waterMl: -10, days: 2, waterDays: 1 },
        month: { kcal: 1200, protein: 70, fat: 40, carbs: 120, waterMl: 900, days: 3, waterDays: 3 },
      },
    });
    // Вне native — фолбэк-снапшот, но контракт периодов тот же.
    expect(ok).toBe(false);
    const snap = readFallbackSnapshot('nutrition') as {
      periods: Record<string, { kcal: number; fat: number; waterMl: number; days: number }>;
    };
    expect(snap.periods.week.kcal).toBe(0);
    expect(snap.periods.week.fat).toBe(0);
    expect(snap.periods.week.waterMl).toBe(0);
    expect(snap.periods.month.days).toBe(3);
  });

  it('32. collectNutrition: неделя с Пн и месяц включают записи периода', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const { addWater } = await import('../../engines/nutrition-tracker.engine');

    const today = localIsoDate();
    const [y, m, d] = today.split('-').map(Number);
    const mondayIdx = (new Date(y, m - 1, d).getDay() + 6) % 7; // 0 = Пн
    const monday = addDaysIso(today, -mondayIdx);
    const otherDay = mondayIdx === 0 ? null : monday;

    // Запись в понедельник текущей недели + сегодня (дальше от недели не уходим).
    const entryKcal: Record<string, number> = {};
    entryKcal[today] = 620;
    if (otherDay && otherDay !== today) entryKcal[otherDay] = 500;

    const meals: Record<string, { meals: Record<string, any[]> }> = {};
    for (const [date, kcal] of Object.entries(entryKcal)) {
      meals[date] = {
        meals: { lunch: [{ name: 'Блюдо', kcal, p: 30, f: 10, c: 50, qty: 150 }] },
      };
    }
    writeDiaryV2(meals as any);
    addWater(400);

    const sum = (from: string, to: string) =>
      Object.entries(entryKcal)
        .filter(([date]) => date >= from && date <= to)
        .reduce((acc, [, kcal]) => acc + kcal, 0);
    const count = (from: string, to: string) =>
      Object.keys(entryKcal).filter((date) => date >= from && date <= to).length;

    const monthFirst = `${y}-${`${m}`.padStart(2, '0')}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const monthLast = `${y}-${`${m}`.padStart(2, '0')}-${`${lastDay}`.padStart(2, '0')}`;
    const weekLast = addDaysIso(monday, 6);

    const n = collectNutrition();
    expect(n.periods.day.kcal).toBe(entryKcal[today]);
    expect(n.periods.day.waterMl).toBe(400);
    expect(n.periods.week.kcal).toBe(sum(monday, weekLast));
    expect(n.periods.week.days).toBe(count(monday, weekLast));
    expect(n.periods.month.kcal).toBe(sum(monthFirst, monthLast));
    expect(n.periods.month.days).toBe(count(monthFirst, monthLast));
    // Неделя может пересекать границу месяца (Пн 30 ноя + Чт 3 дек) — сравнивать
    // month.days >= week.days нельзя: это не инвариант календаря.
    expect(n.periods.month.days).toBeGreaterThanOrEqual(1);
  });

  it('33. collectNutrition: цели как на экране «Питание» — из плана, не из профиля', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const { publishPlanTargets, PLAN_TARGETS_KEY } =
      await import('../../ui/screens/NutritionScreen_parts/IndividualPlan/plan-targets-bridge');

    const today = localIsoDate();
    writeDiaryV2({
      [today]: { meals: { lunch: [{ name: 'Блюдо', kcal: 700, p: 40, f: 20, c: 70, qty: 200 }] } },
    } as any);

    publishPlanTargets({ kcal: 2150, protein: 180, fats: 60, carbs: 210 });
    const n = collectNutrition();

    // Цели — ровно те, что видит дневник (мост плана), а не профильный расчёт.
    expect(n.targetKcal).toBe(2150);
    expect(n.targetProtein).toBe(180);
    expect(n.targetFat).toBe(60);
    expect(n.targetCarbs).toBe(210);
    // Факт КБЖУ берётся из дневника и целью не подменяется.
    expect(n.kcal).toBe(700);
    expect(n.protein).toBe(40);
    expect(n.fat).toBe(20);
    expect(n.carbs).toBe(70);
    expect(JSON.parse(localStorage.getItem(PLAN_TARGETS_KEY) || '{}').kcal).toBe(2150);
  });

  it('34. без плана цели виджета остаются профильными, мусорный план их не подменяет', async () => {
    const { PLAN_TARGETS_KEY } =
      await import('../../ui/screens/NutritionScreen_parts/IndividualPlan/plan-targets-bridge');
    const before = collectNutrition();
    expect(before.targetKcal).toBeGreaterThan(0);
    expect(before.targetProtein).toBeGreaterThan(0);

    // Полупустой/нулевой план — не цель: мост отбрасывает его (kcal <= 0).
    localStorage.setItem(PLAN_TARGETS_KEY, JSON.stringify({ kcal: 0, protein: 999, fats: 1, carbs: 1 }));
    const after = collectNutrition();
    expect(after.targetKcal).toBe(before.targetKcal);
    expect(after.targetProtein).toBe(before.targetProtein);
    // Вода планом не задаётся — цель остаётся профильной.
    expect(after.waterTargetMl).toBeGreaterThan(0);
  });

  it('35. правка дневника сразу пере-пушивает снапшот питания', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    vi.useFakeTimers();
    try {
      const off = watchNutritionForWidgets(10);
      const today = localIsoDate();
      writeDiaryV2({
        [today]: { meals: { lunch: [{ name: 'Блюдо', kcal: 480, p: 30, f: 12, c: 55 }] } },
      } as any);
      await vi.advanceTimersByTimeAsync(60);

      const snap = readFallbackSnapshot('nutrition') as {
        kcal: number;
        protein: number;
        periods: { day: { kcal: number; protein: number } };
      };
      // Снапшот обновлён без возврата приложения в фокус — цифры стола совпадают.
      expect(snap.kcal).toBe(480);
      expect(snap.protein).toBe(30);
      expect(snap.periods.day.kcal).toBe(480);
      expect(snap.periods.day.protein).toBe(30);
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('35b. правка плана (he-pl-runtime-updated) сразу пере-пушивает оба виджета тренировки', async () => {
    vi.useFakeTimers();
    try {
      const off = watchNutritionForWidgets(10);
      // Достаточно одного снимка: syncAllWidgets пишет снапшоты всех виджетов.
      localStorage.removeItem('he_widget_fallback_training');
      localStorage.removeItem('he_widget_fallback_workout');

      // План опубликован (так же, как из конструктора/редактора).
      notifyPlRuntimeSaved();
      await vi.advanceTimersByTimeAsync(80);

      // Оба снапшота пересобраны без возврата приложения в фокус.
      expect(JSON.parse(localStorage.getItem('he_widget_fallback_training') || 'null')).not.toBeNull();
      expect(JSON.parse(localStorage.getItem('he_widget_fallback_workout') || 'null')).not.toBeNull();
      off();
    } finally {
      vi.useRealTimers();
    }
  });

  it('35c. чек-ин готовности сразу пере-пушивает виджеты, отписка снимает слушатель', async () => {
    vi.useFakeTimers();
    try {
      const off = watchNutritionForWidgets(10);
      localStorage.removeItem('he_widget_fallback_training');

      // Чек-ин меняет объём/RIR дня — виджет «Проведение» должен увидеть это
      // тем же дебаунсом, без возврата приложения в фокус.
      window.dispatchEvent(new Event(PL_CHECKIN_EVENT));
      await vi.advanceTimersByTimeAsync(80);
      expect(JSON.parse(localStorage.getItem('he_widget_fallback_training') || 'null')).not.toBeNull();

      // После отписки событие больше не запускает синк.
      off();
      localStorage.removeItem('he_widget_fallback_training');
      window.dispatchEvent(new Event(PL_CHECKIN_EVENT));
      await vi.advanceTimersByTimeAsync(80);
      expect(localStorage.getItem('he_widget_fallback_training')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('36. «−250 мл» на виджете снимает воду и не уходит ниже нуля', async () => {
    const { addWater, loadWaterLog } = await import('../../engines/nutrition-tracker.engine');
    addWater(400);

    const first = applyWidgetQueue([{ type: 'water_remove', ml: 250, ts: Date.now() }]);
    expect(first.waterRemovedMl).toBe(250);
    const today = localIsoDate();
    const left = () =>
      (loadWaterLog() as { date: string; amountMl: number }[]).find((e) => e.date === today)?.amountMl ?? 0;
    expect(left()).toBe(150);

    // Порция-ошибка больше остатка: снимаем сколько есть и не уходим в минус.
    const second = applyWidgetQueue([{ type: 'water_remove', ml: 500, ts: Date.now() }]);
    expect(second.waterRemovedMl).toBe(150);
    expect(left()).toBe(0);
  });

  it('37. «↩» на виджете снимает последнюю запись еды дня', async () => {
    const { writeDiaryV2, readDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 50, qty: 200 }],
          Обед: [
            { name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 },
            { name: 'Рис', kcal: 200, p: 4, f: 1, c: 42, qty: 150 },
          ],
        },
      },
    } as any);

    // «↩» обещает отменить ровно ту запись, что виджет показал в lastFood.
    expect(collectNutrition().lastFood?.name).toBe('Рис');
    applyWidgetQueue([{ type: 'food_remove', ts: Date.now() }]);

    const diary = readDiaryV2() as Record<string, { meals: Record<string, { name: string }[]> }>;
    expect(diary[today].meals['Обед'].map((f) => f.name)).toEqual(['Курица']);
    // Завтрак не тронут: снимается только последняя запись, не весь день.
    expect(diary[today].meals['Завтрак']).toHaveLength(1);
  });

  it('38. collectNutrition отдаёт lastFood с приёмом пищи и порцией', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: { Ужин: [{ name: 'Лосось', kcal: 320, p: 34, f: 18, c: 0, qty: 180 }] },
      },
    } as any);

    const n = collectNutrition();
    expect(n.lastFood).toEqual({
      name: 'Лосось',
      meal: 'Ужин',
      date: today,
      index: 0,
      kcal: 320,
      protein: 34,
      fat: 18,
      carbs: 0,
      qty: 180,
    });
  });

  it('39. пустой день: lastFood нет, «↩» ничего не снимает', async () => {
    const n = collectNutrition();
    expect(n.lastFood).toBeUndefined();
    const res = applyWidgetQueue([{ type: 'food_remove', ts: Date.now() }]);
    expect(res.foodsRemoved).toBe(0);
  });

  it('40. collectNutrition отдаёт 7 дней с позициями и адресами meal/index', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    const yesterday = addDaysIso(today, -1);
    writeDiaryV2({
      [today]: {
        meals: { Завтрак: [{ name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 50, qty: 200 }] },
      },
      [yesterday]: {
        meals: {
          Обед: [
            { name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 },
            { name: 'Рис', kcal: 200, p: 4, f: 1, c: 42, qty: 150 },
          ],
        },
      },
    } as any);

    const n = collectNutrition();
    // Ровно неделя: стрелка «‹» на виджете глубже −6 не уходит.
    expect(Object.keys(n.days)).toHaveLength(7);
    expect(n.days[today].kcal).toBe(300);
    expect(n.days[today].items[0]).toMatchObject({
      name: 'Овсянка',
      meal: 'Завтрак',
      index: 0,
      qty: 200,
    });
    // Порядок как в дневнике, индекс — адрес записи внутри приёма.
    expect(n.days[yesterday].items.map((i) => i.name)).toEqual(['Курица', 'Рис']);
    expect(n.days[yesterday].items.map((i) => i.index)).toEqual([0, 1]);
  });

  it('41. «✕» удаляет позицию по дате, приёму и индексу, а не последнюю вообще', async () => {
    const { writeDiaryV2, readDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    const yesterday = addDaysIso(today, -1);
    writeDiaryV2({
      [today]: {
        meals: { Завтрак: [{ name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 50, qty: 200 }] },
      },
      [yesterday]: {
        meals: {
          Обед: [
            { name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 },
            { name: 'Рис', kcal: 200, p: 4, f: 1, c: 42, qty: 150 },
          ],
        },
      },
    } as any);

    const res = applyWidgetQueue([{ type: 'food_remove', date: yesterday, meal: 'Обед', index: 0, ts: Date.now() }]);
    expect(res.foodsRemoved).toBe(1);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, { name: string }[]> }>;
    expect(diary[yesterday].meals['Обед'].map((f) => f.name)).toEqual(['Рис']);
    // Сегодняшний день не тронут: адрес бил в конкретную запись.
    expect(diary[today].meals['Завтрак']).toHaveLength(1);
  });

  it('42. quick: недавние блюда дневника без повторов по названию', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    const yesterday = addDaysIso(today, -1);
    writeDiaryV2({
      [today]: {
        meals: { Завтрак: [{ name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 }] },
      },
      [yesterday]: {
        meals: {
          Обед: [
            { name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 },
            { name: 'Рис', kcal: 200, p: 4, f: 1, c: 42, qty: 150 },
          ],
        },
      },
    } as any);

    const names = collectNutrition().quick.map((q) => q.name);
    expect(names.filter((n) => n === 'Курица')).toHaveLength(1);
    expect(names).toContain('Рис');
    expect(names.length).toBeLessThanOrEqual(6);
  });

  it('43. снапшот режет дни до 7 свежих и чипы до 6 с именем', async () => {
    const days: Record<string, any> = {};
    for (let n = 0; n < 9; n++) {
      days[addDaysIso(localIsoDate(), -n)] = {
        kcal: 100,
        p: 10,
        f: 5,
        c: 20,
        waterMl: 250,
        items: [{ name: `Блюдо ${n}`, kcal: 100, p: 10, f: 5, c: 20, meal: 'Обед', index: 0 }],
      };
    }
    days['not-a-date'] = { kcal: 999, items: [] };

    await syncNutritionWidget({
      kcal: 100,
      targetKcal: 2000,
      protein: 10,
      fat: 5,
      carbs: 20,
      targetProtein: 100,
      targetFat: 60,
      targetCarbs: 200,
      waterMl: 250,
      waterTargetMl: 2000,
      days,
      quick: [
        ...Array.from({ length: 8 }, (_, i) => ({
          name: `Блюдо ${i}`,
          kcal: 100,
          p: 10,
          f: 5,
          c: 20,
          qty: 100,
        })),
        { name: '   ', kcal: 999, p: 0, f: 0, c: 0 },
      ],
    });

    const snap = readFallbackSnapshot('nutrition') as {
      days: Record<string, unknown>;
      quick: { name: string; qty?: number }[];
    };
    const keys = Object.keys(snap.days);
    expect(keys).toHaveLength(7);
    // Мусорный ключ отброшен, старые дни — первыми в отсечке.
    expect(keys).not.toContain('not-a-date');
    expect(keys).toContain(localIsoDate());
    expect(snap.quick).toHaveLength(6);
    expect(snap.quick.every((q) => q.name.trim().length > 0)).toBe(true);
  });

  it('44. «✕» с несходящимся адресом не сносит последнюю запись дня', async () => {
    const { writeDiaryV2, readDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 50, qty: 200 }],
          Обед: [{ name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 }],
        },
      },
    } as any);

    // Дневник уже другой (позицию убрали в приложении): адрес не сошёлся,
    // и удалять «последнюю вообще» нельзя — иначе снесём чужую еду.
    const res = applyWidgetQueue([{ type: 'food_remove', date: today, meal: 'Завтрак', index: 5, ts: Date.now() }]);
    expect(res.foodsRemoved).toBe(0);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, { name: string }[]> }>;
    expect(diary[today].meals['Завтрак'].map((f) => f.name)).toEqual(['Овсянка']);
    expect(diary[today].meals['Обед'].map((f) => f.name)).toEqual(['Курица']);
  });

  it('45. список дня идёт в порядке дневника, а не в порядке появления приёмов', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    // Ужин записали первым — в JSON он идёт раньше завтрака.
    writeDiaryV2({
      [today]: {
        meals: {
          Ужин: [{ name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 }],
          Завтрак: [
            { name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 50, qty: 200 },
            { name: 'Яйца', kcal: 140, p: 12, f: 10, c: 1, qty: 100 },
          ],
        },
      },
    } as any);

    const items = collectNutrition().days[today].items;
    expect(items.map((i) => `${i.meal}:${i.name}`)).toEqual(['Завтрак:Овсянка', 'Завтрак:Яйца', 'Ужин:Курица']);
    // Адрес внутри приёма не зависит от позиции в плоском списке.
    expect(items.map((i) => i.index)).toEqual([0, 1, 0]);
  });

  it('46. «↩» по адресу из lastFood снимает именно её, а не последнюю в дне', async () => {
    const { writeDiaryV2, readDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Завтрак: [{ name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 50, qty: 200 }],
          Ужин: [{ name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 }],
        },
      },
    } as any);

    // Виджет показал «↩» для завтрака (его только что добавили из редактора),
    // хотя последняя запись дня — ужин. Очередь несёт адрес этой записи.
    const res = applyWidgetQueue([{ type: 'food_remove', date: today, meal: 'Завтрак', index: 0, ts: Date.now() }]);
    expect(res.foodsRemoved).toBe(1);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, { name: string }[]> }>;
    expect(diary[today].meals['Завтрак']).toBeUndefined();
    expect(diary[today].meals['Ужин'].map((f) => f.name)).toEqual(['Курица']);
  });

  it('47. еда из очереди: пустая порция = 100 г, своя порция сохраняется', async () => {
    const { readDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();

    const res = applyWidgetQueue([
      // Старый/чужой клиент мог не прислать qty: это 100 г, а не 1 г.
      { type: 'food', name: 'Овсянка', kcal: 300, p: 10, f: 6, c: 50, meal: 'breakfast', ts: Date.now() },
      // Своя порция из редактора не подменяется.
      { type: 'food', name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 200, meal: 'lunch', ts: Date.now() },
      // Верхняя граница как у поля «Порция» (5000 г): мусор не растёт в дневнике.
      { type: 'food', name: 'Арбуз', kcal: 30, p: 1, f: 0, c: 7, qty: 999999, meal: 'snack', ts: Date.now() },
    ]);
    expect(res.foods).toBe(3);

    const diary = readDiaryV2() as Record<string, { meals: Record<string, { name: string; qty: number }[]> }>;
    expect(diary[today].meals['Завтрак'][0]).toMatchObject({ name: 'Овсянка', qty: 100 });
    expect(diary[today].meals['Обед'][0]).toMatchObject({ name: 'Курица', qty: 200 });
    expect(diary[today].meals['Перекус'][0]).toMatchObject({ name: 'Арбуз', qty: 5000 });
  });

  it('47b. еда с виджета штампуется временем из ts, источником и foodState', async () => {
    const { readDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const { FOOD_DB } = await import('../nutrition-database');
    const dry = FOOD_DB.find((f) => f.foodState === 'dry')!;
    const ts = new Date(2026, 11, 19, 8, 45).getTime();

    const res = applyWidgetQueue([
      {
        type: 'food',
        name: dry.name,
        kcal: 300,
        p: 10,
        f: 3,
        c: 60,
        qty: 100,
        meal: 'breakfast',
        foodId: dry.id,
        ts,
      },
      {
        type: 'food',
        name: 'Своя еда',
        kcal: 120,
        p: 5,
        f: 2,
        c: 15,
        qty: 100,
        meal: 'lunch',
        source: 'card_text',
        ts: ts + 60_000,
      },
    ]);
    expect(res.foods).toBe(2);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diary['2026-12-19'].meals['Завтрак'][0]).toMatchObject({
      name: dry.name,
      time: '08:45',
      source: 'db',
      foodState: dry.foodState,
    });
    expect(diary['2026-12-19'].meals['Обед'][0]).toMatchObject({
      name: 'Своя еда',
      time: '08:46',
      source: 'card_text',
    });
  });

  it('47c. квота дневника: еда/удаление/правка уходят в retry-буфер и повторяются', async () => {
    const { readDiaryV2, writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: { meals: { Обед: [{ name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 }] } },
    } as any);
    const foodItem = {
      type: 'food' as const,
      name: 'Овсянка',
      kcal: 300,
      p: 10,
      f: 6,
      c: 50,
      qty: 100,
      meal: 'breakfast',
      ts: Date.now(),
    };
    const qtyItem = { type: 'food_qty' as const, date: today, meal: 'Обед', index: 0, qty: 300, ts: Date.now() };
    const removeItem = { type: 'food_remove' as const, date: today, meal: 'Обед', index: 0, ts: Date.now() };

    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'nutrition_diary_v2') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    let failed: ReturnType<typeof applyWidgetQueue>;
    try {
      failed = applyWidgetQueue([foodItem, qtyItem, removeItem]);
    } finally {
      quota.mockRestore();
    }
    expect(failed.foods).toBe(0);
    expect(failed.foodsEdited).toBe(0);
    expect(failed.foodsRemoved).toBe(0);
    expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toEqual([foodItem, qtyItem, removeItem]);
    // Ни одна запись не пропала: все три элемента ждут следующего прохода.
    const diaryBefore = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diaryBefore[today].meals['Обед']).toHaveLength(1);
    expect(diaryBefore[today].meals['Обед'][0].qty).toBe(150);
    expect(diaryBefore[today].meals['Завтрак']).toBeUndefined();

    const retried = applyWidgetQueue([]);
    expect(retried.foods).toBe(1);
    expect(retried.foodsEdited).toBe(1);
    expect(retried.foodsRemoved).toBe(1);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
    const diaryAfter = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diaryAfter[today].meals['Завтрак'][0].name).toBe('Овсянка');
    expect(diaryAfter[today].meals['Обед']).toBeUndefined();
  });

  it('47c2. повтор retry-буфера идемпотентен: еда не дублируется, удаление/правка не бьют по чужой строке', async () => {
    const { readDiaryV2, writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    const base = Date.now();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            { name: 'Курица', kcal: 250, p: 40, f: 8, c: 0, qty: 150 },
            { name: 'Рис', kcal: 200, p: 4, f: 1, c: 42, qty: 150 },
          ],
        },
      },
    } as any);
    const foodItem = {
      type: 'food' as const,
      name: 'Овсянка',
      kcal: 300,
      p: 10,
      f: 6,
      c: 50,
      qty: 100,
      meal: 'breakfast',
      ts: base,
    };
    const qtyItem = { type: 'food_qty' as const, date: today, meal: 'Обед', index: 0, qty: 300, ts: base + 1 };
    const removeItem = { type: 'food_remove' as const, date: today, meal: 'Обед', index: 1, ts: base + 2 };

    // 1) Первая попытка падает по квоте дневника → все три операции в retry-буфере
    //    (адресанты удаления/правки фиксируются в аннотациях).
    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'nutrition_diary_v2') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      applyWidgetQueue([foodItem, qtyItem, removeItem]);
    } finally {
      quota.mockRestore();
    }
    expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toHaveLength(3);

    // 2) Повтор применяет операции, но буфер «не успевает очиститься» (kill между
    //    записью дневника и удалением ключа retry-буфера).
    const realRemoveItem = localStorage.removeItem.bind(localStorage);
    const stuckBuffer = vi.spyOn(localStorage, 'removeItem').mockImplementation((key: string) => {
      if (key === 'he_widget_set_retry_v1') return;
      realRemoveItem(key);
    });
    let applied: ReturnType<typeof applyWidgetQueue>;
    try {
      applied = applyWidgetQueue([]);
    } finally {
      stuckBuffer.mockRestore();
    }
    expect(applied.foods).toBe(1);
    expect(applied.foodsEdited).toBe(1);
    expect(applied.foodsRemoved).toBe(1);
    const after = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(after[today].meals['Завтрак']).toHaveLength(1);
    expect(after[today].meals['Обед'].map((x) => [x.name, x.qty])).toEqual([['Курица', 300]]);

    // 3) Тот же буфер доигрывается ещё раз: без дубля, лишней правки и удаления.
    const replayed = applyWidgetQueue([]);
    expect(replayed.foods).toBe(0);
    expect(replayed.foodsEdited).toBe(0);
    expect(replayed.foodsRemoved).toBe(0);
    const afterReplay = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(afterReplay[today].meals['Завтрак']).toHaveLength(1);
    expect(afterReplay[today].meals['Обед'].map((x) => [x.name, x.qty])).toEqual([['Курица', 300]]);
  });

  it('47d. квота воды: +250 и −250 не теряются, а повторяются из буфера', async () => {
    const { addWater, loadWaterLog } = await import('../../engines/nutrition-tracker.engine');
    addWater(400);
    const today = localIsoDate();
    const ml = () =>
      (loadWaterLog() as { date: string; amountMl: number }[]).find((e) => e.date === today)?.amountMl ?? 0;

    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_water_log') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    let failed: ReturnType<typeof applyWidgetQueue>;
    try {
      failed = applyWidgetQueue([
        { type: 'water', ml: 250, ts: 1 },
        { type: 'water_remove', ml: 250, ts: 2 },
      ]);
    } finally {
      quota.mockRestore();
    }
    expect(failed.waterMl).toBe(0);
    expect(failed.waterRemovedMl).toBe(0);
    expect(JSON.parse(localStorage.getItem('he_widget_set_retry_v1') || '[]')).toHaveLength(2);
    expect(ml()).toBe(400);

    const retried = applyWidgetQueue([]);
    expect(retried.waterMl).toBe(250);
    expect(retried.waterRemovedMl).toBe(250);
    expect(ml()).toBe(400);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
  });

  it('47e. если не легли ни дневник, ни retry-буфер — retryWriteFailed виден, pending не врёт', async () => {
    const item = {
      type: 'food' as const,
      name: 'Овсянка',
      kcal: 300,
      p: 10,
      f: 6,
      c: 50,
      qty: 100,
      meal: 'breakfast',
      ts: Date.now(),
    };
    const realSetItem = localStorage.setItem.bind(localStorage);
    const quota = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'nutrition_diary_v2' || key === 'he_widget_set_retry_v1') {
        throw new DOMException('quota', 'QuotaExceededError');
      }
      realSetItem(key, value);
    });
    let failed: ReturnType<typeof applyWidgetQueue>;
    try {
      failed = applyWidgetQueue([item]);
    } finally {
      quota.mockRestore();
    }
    expect(failed.foods).toBe(0);
    expect(failed.retryWriteFailed).toBe(true);
    expect(failed.setsPending).toBe(0);
    expect(localStorage.getItem('he_widget_set_retry_v1')).toBeNull();
  });

  it('48. приёмы пищи как в дневнике: пресеты + свои, без повторов и мусора', () => {
    // Тот же ключ, что читает `useDiaryMealTypes`.
    localStorage.setItem('he_custom_meals', JSON.stringify(['Полдник', '  Свой приём  ', 42]));

    const n = collectNutrition();
    expect(n.meals.slice(0, MEAL_PRESETS.length)).toEqual(MEAL_PRESETS);
    // «Полдник» уже есть в пресетах, число 42 — не приём.
    expect(n.meals).toEqual([...MEAL_PRESETS, 'Свой приём']);
  });

  it('49. Java-копии порядка приёмов совпадают с MEAL_PRESETS', () => {
    const widgetDir = 'android/app/src/main/java/com/healthengine/app/widgets';
    const read = (file: string) => readFileSync(path.resolve(process.cwd(), widgetDir, file), 'utf8');
    /** Строки массива `marker = { "a", "b" };` — порядок приёмов. */
    const pick = (src: string, marker: string): string[] => {
      const at = src.indexOf(marker);
      const start = at < 0 ? -1 : src.indexOf('{', at);
      const end = start < 0 ? -1 : src.indexOf('};', start);
      if (start < 0 || end < 0) throw new Error(`массив не найден: ${marker}`);
      return [...src.slice(start, end).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    };
    // Порядок в Java из TS не выводится — это копия. Тест ловит её расхождение
    // с единым источником: иначе список дня и `lastFood` на виджете разъедутся.
    expect(pick(read('NutritionWidgetProvider.java'), 'MEAL_ORDER = {')).toEqual(MEAL_PRESETS);
    expect(pick(read('WidgetQuickAddActivity.java'), 'DEFAULT_MEALS = {')).toEqual(MEAL_PRESETS);
  });

  it('50. снапшот чистит приёмы: пустые, повторы и лишние отбрасываются', async () => {
    await syncNutritionWidget({
      kcal: 0,
      targetKcal: 2000,
      protein: 0,
      fat: 0,
      carbs: 0,
      targetProtein: 100,
      targetFat: 60,
      targetCarbs: 200,
      waterMl: 0,
      waterTargetMl: 2000,
      meals: [' Завтрак ', '', 'завтрак', ...Array.from({ length: 30 }, (_, i) => `Приём ${i}`)],
    });

    const snap = readFallbackSnapshot('nutrition') as { meals?: string[] };
    expect(snap.meals?.[0]).toBe('Завтрак');
    // « завтрак » — тот же приём, в списке он один.
    expect(snap.meals?.filter((m) => m.toLowerCase() === 'завтрак')).toHaveLength(1);
    expect(snap.meals).toHaveLength(20);
  });

  it('51. еда из каталога: foodId доезжает до дневника, без него ключа нет', async () => {
    const { readDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();

    // Очередь из нативного редактора: продукт, выбранный в поиске каталога.
    const res = applyWidgetQueue([
      {
        type: 'food',
        name: 'Курица',
        kcal: 248,
        p: 47,
        f: 5,
        c: 0,
        qty: 150,
        meal: 'lunch',
        foodId: 'chicken_breast',
        ts: Date.now(),
      },
      // Блюдо, набранное руками: продукта в базе нет.
      { type: 'food', name: 'Своё блюдо', kcal: 300, p: 10, f: 10, c: 20, qty: 250, meal: 'dinner', ts: Date.now() },
    ]);
    expect(res.foods).toBe(2);

    const diary = readDiaryV2() as Record<string, { meals: Record<string, { name: string; foodId?: string }[]> }>;
    expect(diary[today].meals['Обед'][0]).toMatchObject({ name: 'Курица', foodId: 'chicken_breast' });
    // Пустой foodId в дневник не пишем: «блюдо без продукта» — легальное состояние.
    expect(diary[today].meals['Ужин'][0]).not.toHaveProperty('foodId');

    // Разбор очереди поле не теряет.
    expect(parseQueueItems(JSON.stringify([{ type: 'food', name: 'X', foodId: 'f1' }]))[0].foodId).toBe('f1');
  });

  it('52. foodId продукта доезжает до снапшота: и в дни, и в чипы', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    // Избранное хранит id продукта — чип должен его сохранить.
    localStorage.setItem('he_food_favs', JSON.stringify(['chicken_breast']));
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            { name: 'Курица', foodId: 'chicken_breast', kcal: 248, p: 47, f: 5, c: 0, qty: 150 },
            { name: 'Гречка', foodId: 'buckwheat', kcal: 150, p: 5, f: 1, c: 30, qty: 200 },
          ],
        },
      },
    } as any);

    const n = collectNutrition();
    expect(n.days[today].items.map((it) => it.foodId)).toEqual(['chicken_breast', 'buckwheat']);
    // Избранное идёт первым чипом; «недавнее» из дневника тоже помнит продукт.
    expect(n.quick[0]).toMatchObject({ foodId: 'chicken_breast', fav: true });
    expect(n.quick.some((q) => !q.fav && q.foodId === 'buckwheat')).toBe(true);

    await syncNutritionWidget(n);
    const snap = readFallbackSnapshot('nutrition') as {
      days?: Record<string, { items: { foodId?: string }[] }>;
      quick?: { foodId?: string; fav?: boolean }[];
    };
    expect(snap.days?.[today].items.map((it) => it.foodId)).toEqual(['chicken_breast', 'buckwheat']);
    expect(snap.quick?.[0]).toMatchObject({ foodId: 'chicken_breast', fav: true });
    expect(snap.quick?.some((q) => !q.fav && q.foodId === 'buckwheat')).toBe(true);
  });

  it('52b. чип избранного отдаёт порцию упаковки, а не всегда 100 г', async () => {
    // FIX (аудит NUT-38): порошок 400 ккал/100 г добавлялся с виджета порцией
    // 100 г, хотя на упаковке 30 г (1 мерная ложка).
    localStorage.setItem('he_food_favs', JSON.stringify(['whey_protein']));
    localStorage.removeItem('he_food_favs_meta');
    const n = collectNutrition();
    const chip = n.quick.find((q) => q.foodId === 'whey_protein');
    expect(chip?.qty).toBe(30);
    // КБЖУ чипа — итог за порцию, а не per-100: 400 ккал × 0.3 = 120.
    expect(chip?.kcal).toBe(120);
    expect(chip?.p).toBe(24);
  });

  it('52c. source умного чипа доезжает до quickGroups снапшота (и режется до 24)', async () => {
    await syncNutritionWidget({
      kcal: 0,
      targetKcal: 2000,
      protein: 0,
      fat: 0,
      carbs: 0,
      targetProtein: 100,
      targetFat: 60,
      targetCarbs: 200,
      waterMl: 0,
      waterTargetMl: 2000,
      quick: [{ name: 'Чип', kcal: 100, p: 1, f: 1, c: 1, source: 'manual' }],
      quickGroups: [
        { name: 'Из плана · Обед', kcal: 500, p: 40, f: 10, c: 50, group: 'plan', meal: 'Обед', source: 'plan' },
        {
          name: 'Обычный завтрак',
          kcal: 300,
          p: 12,
          f: 6,
          c: 50,
          group: 'usual',
          meal: 'Завтрак',
          source: 'template',
        },
        {
          name: 'Творог',
          kcal: 121,
          p: 16,
          f: 5,
          c: 3,
          group: 'favorite',
          source: 'label_photo_with_a_very_long_source_name',
        },
        { name: 'Недавнее', kcal: 100, p: 5, f: 2, c: 10, group: 'recent' },
      ],
    });

    const snap = readFallbackSnapshot('nutrition') as {
      quick?: { name: string; source?: string }[];
      quickGroups?: { name: string; source?: string; group?: string }[];
    };
    expect(snap.quick?.[0]).toMatchObject({ name: 'Чип', source: 'manual' });
    expect(snap.quickGroups?.find((q) => q.name === 'Из плана · Обед')).toMatchObject({
      group: 'plan',
      source: 'plan',
    });
    expect(snap.quickGroups?.find((q) => q.name === 'Обычный завтрак')).toMatchObject({
      group: 'usual',
      source: 'template',
    });
    expect(snap.quickGroups?.find((q) => q.name === 'Творог')?.source).toBe('label_photo_with_a_very_');
    expect(snap.quickGroups?.find((q) => q.name === 'Недавнее')).not.toHaveProperty('source');
  });

  it('53. предел позиций дня в снапшоте совпадает с Java-мостом', () => {
    const src = readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/java/com/healthengine/app/widgets/WidgetBridgePlugin.java'),
      'utf8',
    );
    // Предел живёт в двух местах (JS и Java) — третий раз он уже расходился.
    const m = /cleanItems\.length\(\)\s*<\s*(\d+)/.exec(src);
    expect(m).not.toBeNull();
    expect(Number(m?.[1])).toBe(WIDGET_DAY_ITEMS_CAP);
  });

  it('54. порция из дневника «150 г» доезжает в снапшот числом', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    // Старые записи хранят вес строкой — `Number('150 г')` даёт NaN, и виджет
    // терял порцию, которую дневник показывает в строке.
    writeDiaryV2({
      [today]: {
        meals: { Обед: [{ name: 'Курица', kcal: 248, p: 47, f: 5, c: 0, qty: '150 г' as any }] },
      },
    } as any);

    const n = collectNutrition();
    expect(n.days[today].items[0].qty).toBe(150);
    expect(n.lastFood?.qty).toBe(150);
  });

  it('55. активный день не теряет хвост списка: предел 50 позиций', async () => {
    const { writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: Array.from({ length: 60 }, (_, i) => ({
            name: `Блюдо ${i}`,
            kcal: 100,
            p: 10,
            f: 5,
            c: 20,
            qty: 100,
          })),
        },
      },
    } as any);

    // Сборка списка и чистка в мосте режут одинаково: иначе запись была бы
    // видна до синка и пропадала после.
    const n = collectNutrition();
    expect(n.days[today].items).toHaveLength(WIDGET_DAY_ITEMS_CAP);
    expect(n.days[today].items[49]).toMatchObject({ name: 'Блюдо 49', index: 49 });

    await syncNutritionWidget(n);
    const snap = readFallbackSnapshot('nutrition') as {
      days?: Record<string, { items: { name: string; index: number }[] }>;
    };
    expect(snap.days?.[today].items).toHaveLength(WIDGET_DAY_ITEMS_CAP);
    // Порядок и адреса не смещаются: обрезается только хвост.
    expect(snap.days?.[today].items[49]).toMatchObject({ name: 'Блюдо 49', index: 49 });
  });

  it('56. правка порции с виджета: пересчёт по адресу, как в дневнике', async () => {
    const { readDiaryV2, writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: {
        meals: {
          Обед: [
            {
              name: 'Курица',
              foodId: 'chicken_breast',
              kcal: 248,
              p: 47,
              f: 5,
              c: 0,
              qty: 150,
              micros: { iron_mg: 3 },
            },
            { name: 'Рис', kcal: 200, p: 4, f: 1, c: 42, qty: 150 },
          ],
        },
      },
    } as any);

    const res = applyWidgetQueue([{ type: 'food_qty', date: today, meal: 'Обед', index: 0, qty: 300, ts: Date.now() }]);
    expect(res.foodsEdited).toBe(1);

    const diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    const [chicken, rice] = diary[today].meals['Обед'];
    // 150 г → 300 г: вдвое больше еды, микроэлементы тоже.
    expect(chicken).toMatchObject({
      name: 'Курица',
      foodId: 'chicken_breast',
      qty: 300,
      kcal: 496,
      p: 94,
      f: 10,
      c: 0,
    });
    expect(chicken.micros.iron_mg).toBe(6);
    // Соседняя запись дня не тронута.
    expect(rice).toMatchObject({ name: 'Рис', qty: 150, kcal: 200 });
  });

  it('57. правка порции: адрес не сошёлся — запись не меняется', async () => {
    const { readDiaryV2, writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: { meals: { Обед: [{ name: 'Курица', kcal: 248, p: 47, f: 5, c: 0, qty: 150 }] } },
    } as any);

    const res = applyWidgetQueue([
      // Другой приём и индекс за пределами списка: в дневнике ничего не меняем.
      { type: 'food_qty', date: today, meal: 'Ужин', index: 0, qty: 300, ts: Date.now() },
      { type: 'food_qty', date: today, meal: 'Обед', index: 5, qty: 300, ts: Date.now() },
      // Без адреса — тоже ничего: «правку последней» не угадываем.
      { type: 'food_qty', qty: 300, ts: Date.now() },
    ]);
    expect(res.foodsEdited).toBe(0);
    const diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diary[today].meals['Обед']).toHaveLength(1);
    expect(diary[today].meals['Обед'][0]).toMatchObject({ qty: 150, kcal: 248 });
    // Очередь такое событие не теряет: нативная сторона шлёт `food_qty`.
    expect(parseQueueItems(JSON.stringify([{ type: 'food_qty', qty: 100 }]))).toHaveLength(1);
  });

  it('58. правка порции: битая порция игнорируется, огромная обрезается', async () => {
    const { readDiaryV2, writeDiaryV2 } = await import('../../ui/screens/NutritionScreen_parts/diary-storage-v2');
    const today = localIsoDate();
    writeDiaryV2({
      [today]: { meals: { Обед: [{ name: 'Курица', kcal: 248, p: 47, f: 5, c: 0, qty: 150 }] } },
    } as any);

    const res = applyWidgetQueue([
      { type: 'food_qty', date: today, meal: 'Обед', index: 0, qty: 0, ts: Date.now() },
      { type: 'food_qty', date: today, meal: 'Обед', index: 0, qty: -20, ts: Date.now() },
    ]);
    expect(res.foodsEdited).toBe(0);
    let diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    expect(diary[today].meals['Обед'][0].qty).toBe(150);

    applyWidgetQueue([{ type: 'food_qty', date: today, meal: 'Обед', index: 0, qty: 99999, ts: Date.now() }]);
    diary = readDiaryV2() as Record<string, { meals: Record<string, any[]> }>;
    // Потолок тот же, что у поля «Порция» в редакторе.
    expect(diary[today].meals['Обед'][0].qty).toBe(5000);
  });
});

describe('виджет: недельная цель и честный RIR', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 23, 10, 0, 0)); // Пн 2026-11-23
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('59. цель недели — дни графика профиля, а не длина 48-дневного цикла', () => {
    // Цикл 48 дней: длина массива `days` — это длина цикла, а не недели.
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: Array.from({ length: 48 }, (_, i) => ({
          label: `Д${i + 1}`,
          exercises: [{ name: 'Жим лёжа', targetSets: [{ weight: 80, reps: 8, rir: 2 }] }],
        })),
      }),
    );
    // График профиля — 4 тренировки в неделю (путь, которым профиль сидят в widget-workout-integrity).
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { training: { daysPerWeek: 4 } } }));

    const compliance = collectCompliance();
    // Раньше цель бралась из длины плана (48 → клампинг до 7) и печаталось «0 из 7».
    expect(compliance.detail).toBe('0 из 4');
    expect(compliance.pct).toBe(0);
  });

  it('60. RIR печатается только назначенный: без него — null и без «RIR» в строке', () => {
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: [
          {
            label: 'Верх A',
            exercises: [
              { name: 'Жим лёжа', targetSets: [{ weight: 80, reps: 8 }] },
              { name: 'Тяга блока', targetSets: [{ weight: 60, reps: 12, rir: 3 }] },
            ],
          },
        ],
      }),
    );

    const plan = resolveWorkoutPlan(localIsoDate());
    expect(plan).not.toBeNull();
    // План RIR не назначал — выдуманного «RIR 2» больше нет.
    expect(plan!.exercises[0].sets[0].rir).toBeNull();
    expect(formatPlanLine(plan!.exercises[0])).not.toContain('RIR');
    // Назначенный RIR печатается как раньше.
    expect(formatPlanLine(plan!.exercises[1])).toContain('· RIR 3');
  });

  it('61. счётчик недели считает по датам Пн–Вс, а не по номеру недели плана', () => {
    localStorage.setItem('he_profile_v2', JSON.stringify({ settings: { training: { daysPerWeek: 4 } } }));
    // Плеер и виджет пишут в сессию номер недели ПЛАНА (1..N), а не ISO-неделю года.
    // Раньше кольцо искало сессии по ISO-номеру и показывало «0 из 4» весь год.
    expect(saveSessions([startSession('День A', 3)])).toBe(true);

    const compliance = collectCompliance();
    expect(compliance.detail).toBe('1 из 4');
    expect(compliance.pct).toBe(25);
  });

  it('62. RIR плана клампится в 0…10, как в календаре (rir: 15 → «RIR 10»)', () => {
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: [
          {
            label: 'День 1',
            exercises: [{ name: 'Жим лёжа', targetSets: [{ weight: 80, reps: 8, rir: 15 }] }],
          },
        ],
      }),
    );

    const plan = resolveWorkoutPlan(localIsoDate());
    expect(plan).not.toBeNull();
    // RIR — шкала 0…10 (RPE = 10 − RIR). Календарь клэмпит сам rir, виджет печатал 15.
    expect(plan!.exercises[0].sets[0].rir).toBe(10);
    expect(formatPlanLine(plan!.exercises[0])).toContain('· RIR 10');
  });

  // День плана: у первого упражнения RIR не назначен, у второго назначен (3).
  const seedPlanRirMix = () =>
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: [
          {
            label: 'Верх A',
            exercises: [
              { name: 'Жим лёжа', targetSets: [{ weight: 80, reps: 8 }] },
              { name: 'Тяга блока', targetSets: [{ weight: 60, reps: 12, rir: 3 }] },
            ],
          },
        ],
      }),
    );

  it('63. снапшот не выдумывает RIR: план без RIR → null, назначенный RIR → значение', () => {
    seedPlanRirMix();

    const planSnap = collectWorkout();
    expect(planSnap.exercises[0].name).toBe('Жим лёжа');
    // План RIR не назначал — в снапшоте null, а не выдуманный 0 («до отказа»).
    expect(planSnap.exercises[0].rir).toBeNull();
    expect(planSnap.exercises[1].rir).toBe(3);

    // Записанный подход важнее плана: RIR 2 из подхода попадает в снапшот.
    applyWidgetQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, rir: 2, ts: Date.now() }]);
    expect(collectWorkout().exercises[0].rir).toBe(2);
  });

  it('64. «Завершить» при провале записи не стирает живую сессию', () => {
    seedPlanRirMix();
    applyWidgetQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, rir: 2, ts: Date.now() }]);
    const before = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(before).not.toBeNull();

    // Квота: журнал не пишется, и живая сессия остаётся единственной копией тренировки.
    const realSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_workout_log_v2') throw new DOMException('quota', 'QuotaExceededError');
      realSetItem(key, value);
    });
    let res: ReturnType<typeof applyWidgetQueue> | undefined;
    try {
      res = applyWidgetQueue([{ type: 'workout_finish', ts: Date.now() }]);
    } finally {
      spy.mockRestore();
    }

    expect(res?.workoutsFinished).toBe(0);
    const after = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(after).not.toBeNull();
    expect(after.sessionId).toBe(before.sessionId);
    expect(after.exercises[0].sets.length).toBe(1);
    expect(after.exercises[0].sets[0].rir).toBe(2);
    // В журнал ничего не легло: «сохранено» не соврали.
    expect(localStorage.getItem('he_workout_log_v2')).toBeNull();
  });
});

/**
 * Свежий модуль моста с «нативным» плагином: статические импорты этого файла
 * остаются веб-версией, а merge-пути проверяются без реального APK.
 */
async function nativeBridge(pluginImpl: Record<string, unknown>) {
  vi.resetModules();
  vi.doMock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
    registerPlugin: () => pluginImpl,
  }));
  return import('../widget-bridge');
}

describe('две очереди и точный запуск из виджета (нативный мост)', () => {
  afterEach(() => {
    vi.doUnmock('@capacitor/core');
    vi.resetModules();
  });

  it('drainWidgetQueue: питание + подходы в одном массиве, подходы в конце', async () => {
    const bridge = await nativeBridge({
      drainQueue: async () => ({ items: JSON.stringify([{ type: 'water', ml: 250, ts: 1 }]), count: 1 }),
      drainWorkoutQueue: async () => ({
        items: JSON.stringify([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: 2 }]),
        count: 1,
      }),
    });

    const items = await bridge.drainWidgetQueue();
    // Ни одна очередь не потеряна: вода применяется первой, подход — после.
    expect(items.map((it) => it.type)).toEqual(['water', 'set_add']);
  });

  it('нативный дрень питания упал: фолбэк-очередь + подходы не теряются', async () => {
    localStorage.setItem('he_widget_fallback_queue', JSON.stringify([{ type: 'water', ml: 250, ts: 1 }]));
    const bridge = await nativeBridge({
      drainQueue: async () => {
        throw new Error('native down');
      },
      drainWorkoutQueue: async () => ({
        items: JSON.stringify([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 80, reps: 8, ts: 2 }]),
        count: 1,
      }),
    });

    const items = await bridge.drainWidgetQueue();
    expect(items.map((it) => it.type)).toEqual(['water', 'set_add']);
    // Прежний фолбэк-ключ очищен, как и раньше.
    expect(localStorage.getItem('he_widget_fallback_queue')).toBeNull();
  });

  it('drainWorkoutQueue отсутствует/падает — питание всё равно доезжает', async () => {
    const bridge = await nativeBridge({
      drainQueue: async () => ({ items: JSON.stringify([{ type: 'food', name: 'Овсянка', ts: 1 }]), count: 1 }),
      drainWorkoutQueue: async () => {
        throw new Error('old apk');
      },
    });

    const items = await bridge.drainWidgetQueue();
    expect(items.map((it) => it.type)).toEqual(['food']);
  });

  it('drainWorkoutQueue: новый JS просит readOnly, чтобы ack снимал применённое', async () => {
    let seen: unknown = null;
    const bridge = await nativeBridge({
      drainQueue: async () => ({ items: '[]', count: 0 }),
      drainWorkoutQueue: async (o: unknown) => {
        seen = o;
        return { items: '[]', count: 0 };
      },
    });

    await bridge.drainWidgetQueue();
    // Без readOnly новый APK снял бы очередь до применения; со старым JS — наоборот.
    expect(seen).toEqual({ readOnly: true });
  });

  it('queue*-функции: native ok:false → -1, успех → длина очереди', async () => {
    const bridge = await nativeBridge({
      queueWater: async () => ({ ok: false, queue: 0 }),
      queueNutrition: async () => ({ ok: false, queue: 0 }),
      queueTaskToggle: async () => ({ ok: false, queue: 0 }),
      drainQueue: async () => ({ items: '[]', count: 0 }),
    });

    expect(await bridge.queueWaterMl(250)).toBe(-1);
    expect(await bridge.queueFood({ name: 'Творог', kcal: 200, p: 20, f: 5, c: 6, meal: 'snack' })).toBe(-1);
    expect(await bridge.queueTaskToggle('t1', true)).toBe(-1);
  });

  it('openNotificationSettings: true только при ok:true, старый APK — false', async () => {
    const good = await nativeBridge({ openNotificationSettings: async () => ({ ok: true }) });
    await expect(good.openNotificationSettings()).resolves.toBe(true);

    const old = await nativeBridge({});
    await expect(old.openNotificationSettings()).resolves.toBe(false);
  });

  it('consumeWidgetLaunch: target + dayIndex + exercise; старый API — только target', async () => {
    const bridge = await nativeBridge({
      getLaunchTarget: async () => ({ target: 'training_run', dayIndex: 2, exercise: '  Жим лёжа ' }),
    });

    await expect(bridge.consumeWidgetLaunch()).resolves.toEqual({
      target: 'training_run',
      dayIndex: 2,
      exercise: 'Жим лёжа',
    });
    // Старый потребитель (App/Dashboard) продолжает получать только цель.
    await expect(bridge.consumeWidgetLaunchTarget()).resolves.toBe('training_run');
  });

  it('consumeWidgetLaunch: неизвестная цель — безопасный null', async () => {
    const bridge = await nativeBridge({
      getLaunchTarget: async () => ({ target: 'bogus', dayIndex: 1 }),
    });

    await expect(bridge.consumeWidgetLaunch()).resolves.toBeNull();
    await expect(bridge.consumeWidgetLaunchTarget()).resolves.toBeNull();
  });

  it('ackWorkoutQueue: native получает только непустые id и возвращает остаток очереди', async () => {
    const calls: string[][] = [];
    const bridge = await nativeBridge({
      ackWorkoutQueue: async ({ ids }: { ids: string[] }) => {
        calls.push(ids);
        return { ok: true, queue: 1 };
      },
    });

    await expect(bridge.ackWorkoutQueue(['w1', '', 'w2'])).resolves.toEqual({ ok: true, queue: 1 });
    // Пустые id не уходят в native: ack подтверждает конкретные элементы.
    expect(calls).toEqual([['w1', 'w2']]);
  });
});
