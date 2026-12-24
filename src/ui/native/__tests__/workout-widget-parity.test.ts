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
import { clearPlanDaySelection, readPlanDaySelection, writePlanDaySelection } from '../../../core/plan-day-selection';
import { readActivePlanDay } from '../../../core/active-plan-day';
import { localIsoDate } from '../../../core/local-date';
import { writeActivePlanDay } from '../../../core/active-plan-day';
import { publishCombatSession } from '../../screens/combat/combat-start-session';
import { buildCombatPlan } from '../../../engines/combat/combat-builder.engine';
import {
  applyReadinessToDay,
  evaluatePLReadiness,
  writePLCheckin,
  type PLMorningCheckin,
} from '../../../engines/lms/pl-readiness-adjust.engine';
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
  return logSet(session, 0, { setNumber: 1, weightKg: 70, reps: 10, rpe: 8, rir: 2, notes: '' }).session;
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
    live = logSet(live, 0, { setNumber: 1, weightKg: 100, reps: 5, rpe: 8, rir: 2, notes: '' }).session;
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

  it('старт с виджета фиксирует точный день сессии', () => {
    writePlanDaySelection(localIsoDate(), 1);
    applyWidgetQueue([{ type: 'workout_start', ts: Date.now() }]);
    const active = loadActiveSession();
    expect(active).not.toBeNull();
    // Выбор дня 2 применяется при старте и записывается в active-plan-day.
    expect(readActivePlanDay(active!.sessionId)?.dayIndex).toBe(1);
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

  it('утренний чек-ин готовности: вес/RIR/подходы те же, что у плеера', () => {
    const today = localIsoDate();
    writePlanDaySelection(today, 1);

    // Красная зона: сон 5 ч, HRV 70 %, боль и стресс 8/10.
    const checkin: PLMorningCheckin = { sleepHours: 5, hrvRatio: 0.7, doms: 8, stress: 8 };
    const saved = writePLCheckin(localStorage, checkin, today);
    expect(saved?.verdict.level).toBe('red');
    const verdict = saved!.verdict;
    expect(verdict).toEqual(evaluatePLReadiness(checkin));

    const plan = resolveWorkoutPlan(today);
    expect(plan?.dayIndex).toBe(1);

    // Ровно то, что плеер применяет к дню плана перед показом/стартом.
    const playerDay = applyReadinessToDay(DAYS[1].exercises, verdict);
    const asWidgetShape = (sets: { weight: number; reps: number; rir: number | null }[]) =>
      sets.map((s) => ({ weight: s.weight, reps: s.reps, rir: s.rir }));
    expect(plan!.exercises.map((ex) => ({ name: ex.name, sets: asWidgetShape(ex.sets) }))).toEqual(
      playerDay.map((ex) => ({ name: ex.name, sets: asWidgetShape(ex.targetSets) })),
    );
    // Не identity: объём урезан, вес красной зоны пересчитан по блинным шагам.
    expect(plan!.exercises[0].sets.length).toBe(1);
    expect(plan!.exercises[0].sets[0]).toMatchObject({ weight: 75, reps: 8, rir: 4 });
    expect(plan!.plannedSets).toBe(playerDay.reduce((n, ex) => n + ex.targetSets.length, 0));
  });

  it('зелёный чек-ин и вчерашняя запись план не меняют', () => {
    const today = localIsoDate();
    clearPlanDaySelection();

    // Зелёная зона — identity: ни вес, ни RIR, ни число подходов не трогаем.
    const green: PLMorningCheckin = { sleepHours: 9, hrvRatio: 1.1, doms: 0, stress: 0 };
    expect(writePLCheckin(localStorage, green, today)?.verdict.level).toBe('green');
    expect(resolveWorkoutPlan(today)!.exercises[0].sets).toEqual(DAYS[0].exercises[0].targetSets);

    // Вчерашний «красный» чек-ин на сегодня не действует (readPLCheckin проверяет дату).
    const red: PLMorningCheckin = { sleepHours: 5, hrvRatio: 0.7, doms: 8, stress: 8 };
    writePLCheckin(localStorage, red, addDaysIso(today, -1));
    expect(resolveWorkoutPlan(today)!.exercises[0].sets).toEqual(DAYS[0].exercises[0].targetSets);
  });

  it('точный день живой сессии важнее совпадения имён', () => {
    const today = localIsoDate();
    // Сессия собрана из упражнений ДНЯ 1 (индекс 1), выбор указывает на день 0,
    // а плеер зафиксировал для неё день 2 — виджет обязан показать/писать день 2.
    let live = startSession('Живой день', 2);
    live = addExerciseToSession(live, {
      id: 'bench',
      name: 'Жим лёжа',
      pattern: 'horizontal_push',
      muscleGroup: 'chest',
    });
    live = logSet(live, 0, { setNumber: 1, weightKg: 80, reps: 8, rpe: 8, rir: 2, notes: '' }).session;
    saveActiveSession({ ...live, sessionId: 'sess_live', date: today }, 1);
    writePlanDaySelection(today, 0);
    writeActivePlanDay('sess_live', 2);

    const training = collectTraining();
    const workout = collectWorkout();
    expect(training.dayIndex).toBe(2);
    expect(workout.dayIndex).toBe(2);
    expect(workout.dayLabel).toBe('День 3 · Тяга');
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

describe('публикация плана единоборств: виджеты показывают день сессии', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('plan-day-selection, «Тренировка» и «Проведение» = dayIdx публикации', () => {
    const plan = buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
    } as any);
    // Сессия не первого дня недели: виджет обязан взять выбор, а не «день 0».
    const session = plan.weeksData[2]!.sessions[1] ?? plan.weeksData[2]!.sessions[0]!;
    const today = localIsoDate();
    const res = publishCombatSession(plan, 3, session.day, { startDate: today, today });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(readPlanDaySelection()).toMatchObject({ date: today, dayIndex: res.dayIdx });
    const training = collectTraining();
    const workout = collectWorkout();
    expect(training.dayIndex).toBe(res.dayIdx);
    expect(workout.dayIndex).toBe(res.dayIdx);
    expect(training.planDays).toBe(plan.weeksData[2]!.sessions.length);
    expect(workout.planDays).toBe(training.planDays);
    // Тот же день отдаёт единый резолвер — иначе плеер и виджет разъедутся.
    expect(resolveWorkoutPlan(today)?.dayIndex).toBe(res.dayIdx);
  });
});
