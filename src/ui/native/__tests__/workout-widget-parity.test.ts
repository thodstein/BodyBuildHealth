/**
 * workout-widget-parity.test.ts — виджеты «Тренировка» и «Проведение» показывают
 * ОДИН И ТОТ ЖЕ день плана.
 *
 *  - явный выбор дня в приложении (`he_plan_day_selected`) применяется в
 *    resolveWorkoutPlan и, значит, в обоих снапшотах;
 *  - без выбора оба берут день движка;
 *  - живая сессия по-прежнему важнее плана;
 *  - вчерашний выбор не переезжает на сегодня;
 *  - нативный список упражнений — скроллящийся ListView/RemoteViewsService,
 *    а не пять фиксированных строк;
 *  - путь `set_add` без открытого плеера хранит фактический вес отдельно от
 *    планового (90 кг при плане 80 кг не подменяют предписание).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { addDaysIso, applyWidgetQueue, collectTraining, collectWorkout, resolveWorkoutPlan } from '../widget-sync';
import { clearPlanDaySelection, writePlanDaySelection } from '../../../core/plan-day-selection';
import { localIsoDate } from '../../../core/local-date';
import {
  addExerciseToSession,
  loadActiveSession,
  logSet,
  saveActiveSession,
  startSession,
} from '../../../engines/workout-logger.engine';

const DAYS = [
  {
    label: 'День 1 · Низ',
    exercises: [{ name: 'Присед', muscleGroup: 'legs', targetSets: [{ weight: 100, reps: 5, rir: 2 }] }],
  },
  {
    label: 'День 2 · Верх',
    exercises: [
      {
        name: 'Жим лёжа',
        muscleGroup: 'chest',
        targetSets: [
          { weight: 80, reps: 8, rir: 2 },
          { weight: 82.5, reps: 8, rir: 1 },
        ],
      },
      { name: 'Тяга блока', muscleGroup: 'back', targetSets: [{ weight: 60, reps: 12, rir: 3 }] },
      { name: 'Разведения', muscleGroup: 'chest', targetSets: [{ weight: 12.5, reps: 15, rir: 2 }] },
    ],
  },
  {
    label: 'День 3 · Тяга',
    exercises: [{ name: 'Становая', muscleGroup: 'legs', targetSets: [{ weight: 140, reps: 5, rir: 2 }] }],
  },
];

const seedPlan = () =>
  localStorage.setItem('he_pl_runtime', JSON.stringify({ days: DAYS, focus: 'upper_lower', week: 2, track: 'bb' }));

/** Живая сессия с одним подходом — «идёт» в обоих снапшотах. */
function liveSession() {
  let session = startSession('Живой день', 2);
  session = addExerciseToSession(session, {
    id: 'row',
    name: 'Тяга штанги',
    pattern: 'horizontal_pull',
    muscleGroup: 'back',
  });
  return logSet(session, 0, { setNumber: 1, weightKg: 70, reps: 10, rpe: 8, rir: 2 }).session;
}

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('виджеты тренировки: один день плана', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Пн 2026-11-23: без профиля движок даёт день 0 (первый тренировочный день).
    vi.setSystemTime(new Date(2026, 10, 23, 10, 0, 0));
    localStorage.clear();
    seedPlan();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('явный выбор дня: оба виджета показывают выбранный день', () => {
    const today = localIsoDate();
    writePlanDaySelection(today, 1);

    const plan = resolveWorkoutPlan(today);
    expect(plan?.dayIndex).toBe(1);

    const training = collectTraining();
    const workout = collectWorkout();

    // Заголовок «Тренировки» — та же подпись дня, что у «Проведения».
    expect(training.title).toBe('День 2 · Верх');
    expect(workout.title).toBe(training.title);
    expect(workout.dayLabel).toBe(training.title);
    expect(training.dayIndex).toBe(1);
    expect(workout.dayIndex).toBe(1);
    expect(training.planDays).toBe(3);
    expect(workout.planDays).toBe(3);
    // Дробный вес (12.5 кг) доезжает до нативного «＋» без округления до 13.
    expect(workout.exercises.find((ex) => ex.name === 'Разведения')?.weight).toBe(12.5);

    // Подписи описывают один и тот же день: 3 упражнения, 4 плановых подхода.
    expect(training.subtitle).toBe('3 упр. · 4 подх.');
    expect(workout.subtitle).toBe('3 упр. · 4 подхода');
    expect(training.actionTarget).toBe('training_run');
  });

  it('без выбора оба берут день движка', () => {
    const today = localIsoDate();
    clearPlanDaySelection();

    const plan = resolveWorkoutPlan(today);
    expect(plan?.dayIndex).toBe(0);

    const training = collectTraining();
    const workout = collectWorkout();
    expect(training.title).toBe('День 1 · Низ');
    expect(workout.title).toBe(training.title);
    expect(training.dayIndex).toBe(0);
    expect(workout.dayIndex).toBe(0);
    expect(training.subtitle).toBe('1 упр. · 1 подх.');
  });

  it('живая сессия важнее плана в обоих снапшотах', () => {
    saveActiveSession(liveSession(), 4);

    const training = collectTraining();
    const workout = collectWorkout();
    expect(training.live).toBe(true);
    expect(workout.live).toBe(true);
    expect(training.title).toContain('Живой день');
    expect(workout.title).toContain('●');
    expect(training.actionTarget).toBe('training_quick');
    expect(training.actionLabel).toBe('+ Сет');
    expect(workout.exercises.some((ex) => ex.name === 'Тяга штанги')).toBe(true);
    // День плана у обоих один и тот же, даже когда сессия «своя».
    expect(training.dayIndex).toBe(workout.dayIndex);
  });

  it('живая сессия держит свой день, даже если в карточке выбран другой', () => {
    // Сессия дня 1 (Присед — упражнение дня 1), а выбор указывает на день 2.
    let live = startSession('Живой день', 2);
    live = addExerciseToSession(live, { id: 'squat', name: 'Присед', pattern: 'squat', muscleGroup: 'legs' });
    live = logSet(live, 0, { setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2 }).session;
    saveActiveSession(live, 1);
    writePlanDaySelection(localIsoDate(), 1);

    const training = collectTraining();
    const workout = collectWorkout();
    // День — из живой сессии, а не из выбора: иначе «＋» на виджете писал бы чужое.
    expect(training.dayIndex).toBe(0);
    expect(workout.dayIndex).toBe(0);
    expect(training.title).toContain('Живой день');
    expect(workout.title).toContain('День 1 · Низ');
    expect(workout.exercises.some((ex) => ex.name === 'Присед')).toBe(true);
  });

  it('вчерашний выбор дня не переезжает на сегодня', () => {
    const today = localIsoDate();
    writePlanDaySelection(addDaysIso(today, -1), 2);

    const training = collectTraining();
    const workout = collectWorkout();
    expect(training.dayIndex).toBe(0);
    expect(workout.dayIndex).toBe(0);
    expect(training.title).toBe('День 1 · Низ');
    expect(workout.title).toBe(training.title);
  });

  it('set_add хранит факт и предписание СВОЕГО подхода (80→90, 82.5→85)', () => {
    // Жим лёжа — день 2 плана: закрепляем его, иначе подход вне плана дня.
    writePlanDaySelection(localIsoDate(), 1);
    applyWidgetQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 90, reps: 8, rir: 2, ts: Date.now() }]);
    applyWidgetQueue([{ type: 'set_add', exerciseName: 'Жим лёжа', weight: 85, reps: 8, rir: 2, ts: Date.now() }]);

    const active = loadActiveSession();
    const sets = active?.exercises.find((e) => e.exerciseName === 'Жим лёжа')?.sets ?? [];
    expect(sets[0]?.weightKg).toBe(90);
    expect(sets[0]?.plannedWeight).toBe(80);
    expect(sets[0]?.plannedReps).toBe(8);
    expect(sets[0]?.plannedRir).toBe(2);
    // Второй подход сверяется со вторым предписанием, а не с первым.
    expect(sets[1]?.weightKg).toBe(85);
    expect(sets[1]?.plannedWeight).toBe(82.5);
    expect(sets[1]?.plannedRir).toBe(1);
  });
});

describe('нативный виджет «Проведение»: скроллящийся список', () => {
  it('макет — ListView, фиксированных w_wo_row1..5 больше нет', () => {
    const layout = read('android/app/src/main/res/layout/widget_workout.xml');
    expect(layout).toContain('<ListView');
    expect(layout).toContain('@+id/w_wo_list');
    expect(layout).not.toContain('w_wo_row1');
    expect(layout).not.toContain('w_wo_row5');
    expect(layout).toContain('@+id/w_wo_empty');
  });

  it('провайдер подключает RemoteViewsService и не рисует строки вручную', () => {
    const provider = read('android/app/src/main/java/com/healthengine/app/widgets/WorkoutWidgetProvider.java');
    expect(provider).toContain('WorkoutItemsWidgetService');
    expect(provider).toContain('setRemoteAdapter(R.id.w_wo_list');
    expect(provider).toContain('setEmptyView(R.id.w_wo_list');
    expect(provider).toContain('notifyAppWidgetViewDataChanged');
    expect(provider).not.toContain('w_wo_row1');
    expect(provider).not.toContain('ROW_IDS');
  });

  it('сервис — RemoteViewsService, читает тот же KEY_WORKOUT', () => {
    const service = read('android/app/src/main/java/com/healthengine/app/widgets/WorkoutItemsWidgetService.java');
    expect(service).toContain('extends RemoteViewsService');
    expect(service).toContain('WidgetStore.KEY_WORKOUT');
    expect(service).toContain('R.layout.widget_workout_item');
    expect(service).toContain('WidgetQuickAddActivity.KIND_SET');
  });

  it('строка списка содержит 48dp «＋» и сервис зарегистрирован в манифесте', () => {
    const item = read('android/app/src/main/res/layout/widget_workout_item.xml');
    expect(item).toContain('@+id/w_wo_item_add');
    expect(item).toMatch(/android:id="@\+id\/w_wo_item_add"[\s\S]*?android:layout_height="48dp"/);

    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('WorkoutItemsWidgetService');
    expect(manifest).toContain('android.permission.BIND_REMOTEVIEWS');
  });
});
