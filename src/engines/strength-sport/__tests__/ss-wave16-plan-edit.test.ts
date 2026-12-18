/**
 * ss-wave16-plan-edit.test.ts — волна 16 (ТА/стронг планировщик):
 *  - applyExerciseToWeeks: scope all/later, полная копия упражнения (workSets/
 *    warmupSets/вес/pct/reps/rir/tempo/restSeconds/comment/dupLabel/character),
 *    сессия того же дня или первая сессия недели, пропуск отсутствующих недель
 *    с warning, исходная неделя не тронута, totals/derived обновлены,
 *    changedWeeks/повторный apply без изменений, вход не мутирован;
 *  - ошибки локации (week/day/exerciseId) без мутации входа;
 *  - removeExerciseFromPlan: удаление, отказ на единственном упражнении сессии,
 *    warning «больше не встречается», ошибки, immutable.
 */
import { describe, expect, it } from 'vitest';
import { applyExerciseToWeeks, removeExerciseFromPlan, type PlanEditResult } from '../strength-sport-plan-edit.engine';
import { validateStrengthSportPlan } from '../strength-sport-builder.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

function mkSet(weight: number, reps: number, rir: number, extra: Partial<StrengthSportSet> = {}): StrengthSportSet {
  return { weight, reps, rir, ...extra };
}

function mkEx(
  id: string,
  name: string,
  workSets: StrengthSportSet[],
  over: Partial<StrengthSportExercise> = {},
): StrengthSportExercise {
  const weights = workSets.map((s) => Number(s.weight)).filter((w) => w > 0);
  return {
    id,
    name,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: '3',
    rir: 2,
    weight: weights.length ? Math.max(...weights) : 0,
    workSets,
    ...over,
  };
}

function sourceSquat(): StrengthSportExercise {
  return mkEx(
    'back_squat',
    'Присед со штангой',
    [
      mkSet(120, 3, 2, { pct: 80, dupLabel: 'тяж', tempo: '31X1', restSeconds: 180 }),
      mkSet(110, 3, 3, { pct: 73, dupLabel: 'сред' }),
    ],
    {
      sets: 2,
      reps: '3',
      rir: 2,
      weight: 120,
      tempo: '31X1',
      restSeconds: 180,
      comment: 'комментарий источника',
      character: 'тяж',
      warmupSets: [mkSet(60, 5, 5, { pct: 40 })],
      isCompetitionLift: true,
    },
  );
}

function staleSquat(): StrengthSportExercise {
  return mkEx('back_squat', 'Присед (старый)', [mkSet(100, 5, 3, { pct: 65, dupLabel: 'лёг' })], {
    sets: 1,
    reps: '5',
    rir: 3,
    weight: 100,
    tempo: '20X0',
    restSeconds: 60,
    comment: 'старый комментарий',
    character: 'лёг',
    warmupSets: [mkSet(40, 8, 5)],
  });
}

function mkSession(weekNo: number, day: number, exercises: StrengthSportExercise[]): StrengthSportSession {
  return {
    day,
    week: weekNo,
    sessionTag: day === 1 ? 'snatch_day' : 'strength_day',
    character: 'тяж',
    exercises,
  };
}

/**
 * 4 недели:
 *  - нед 1: день 1 [back_squat(источник), clean, unique_once], день 2 [front_squat, solo_once];
 *  - нед 2: день 1 [back_squat(старый), clean], день 2 [front_squat];
 *  - нед 3: только день 2 [back_squat(старый)] — нет сессии дня 1 → fallback на первую сессию;
 *  - нед 4: день 1 [clean] — back_squat отсутствует → пропуск с warning.
 */
function makePlan(): StrengthSportPlan {
  const clean = (): StrengthSportExercise =>
    mkEx('clean', 'Взятие на грудь', [mkSet(60, 5, 2, { pct: 50 })], {
      group: 'back',
      pattern: 'hinge',
      role: 'accessory',
      character: 'памп',
      reps: '5',
    });
  const frontSquat = (): StrengthSportExercise =>
    mkEx('front_squat', 'Фронтальный присед', [mkSet(90, 3, 2, { pct: 75 })], {
      pattern: 'squat',
    });

  const week1: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      mkSession(1, 1, [
        sourceSquat(),
        clean(),
        mkEx('unique_once', 'Уникальное', [mkSet(30, 8, 2)], {
          group: 'core',
          pattern: 'isolation',
          role: 'accessory',
        }),
      ]),
      mkSession(1, 2, [
        frontSquat(),
        mkEx('solo_once', 'Один раз', [mkSet(25, 10, 1)], { group: 'core', pattern: 'isolation', role: 'accessory' }),
      ]),
    ],
  };
  const week2: StrengthSportWeek = {
    week: 2,
    phase: 'accumulation',
    deload: false,
    sessions: [mkSession(2, 1, [staleSquat(), clean()]), mkSession(2, 2, [frontSquat()])],
    totalSets: 999,
    totalTonnage: 1,
  };
  const week3Ex = staleSquat();
  week3Ex.comment = 'старый комментарий нед 3';
  const week3: StrengthSportWeek = {
    week: 3,
    phase: 'intensification',
    deload: false,
    sessions: [mkSession(3, 2, [week3Ex])],
  };
  const week4: StrengthSportWeek = {
    week: 4,
    phase: 'peaking',
    deload: false,
    sessions: [mkSession(4, 1, [clean()])],
  };
  return {
    id: 'p-w16-edit',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 4,
    patternId: 'test',
    weeksData: [week1, week2, week3, week4],
    workMax: {
      snatch: 100,
      cleanJerk: 120,
      backSquat: 150,
      frontSquat: 125,
      deadlift: 190,
      overheadPress: 70,
    },
    rationale: ['исходный план'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 2,
      workMax: { snatch: 100, cleanJerk: 120, backSquat: 150, frontSquat: 125, deadlift: 190, overheadPress: 70 },
    },
  };
}

const SRC_LOC = { week: 1, day: 1, exerciseId: 'back_squat' };

function expectOk(res: PlanEditResult): StrengthSportPlan {
  expect(res.ok, res.error).toBe(true);
  expect(res.error).toBeUndefined();
  expect(res.plan).toBeTruthy();
  return res.plan as StrengthSportPlan;
}

describe('Волна 16: applyExerciseToWeeks', () => {
  it("scope='all': копирует упражнение в целевые недели (та же сессия дня / первая сессия), пропускает отсутствующие с warning", () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    const srcEx = plan.weeksData[0].sessions[0].exercises[0];

    const res = applyExerciseToWeeks(plan, SRC_LOC, 'all');
    const next = expectOk(res);

    // Нед 2 (день 1) и нед 3 (fallback на первую сессию недели — день 2) изменены; нед 4 без back_squat — warning.
    expect(res.changedWeeks).toEqual([2, 3]);
    expect(res.warnings.some((w) => w.includes('Нед 4'))).toBe(true);

    // Вход не мутирован.
    expect(JSON.stringify(plan)).toBe(snapshot);
    expect(next).not.toBe(plan);
    // rationale не тронут.
    expect(next.rationale).toEqual(['исходный план']);
    // Исходная неделя не тронута.
    expect(next.weeksData[0]).toEqual(plan.weeksData[0]);

    // Полная копия исходного упражнения: workSets/warmupSets/вес/pct/reps/rir/tempo/restSeconds/comment/dupLabel/character.
    const w2 = next.weeksData[1].sessions[0].exercises[0];
    expect(w2).toEqual(srcEx);
    expect(w2).not.toBe(srcEx);
    expect(w2.id).toBe('back_squat');
    expect(w2.name).toBe('Присед со штангой');
    expect(w2.workSets).toEqual(srcEx.workSets);
    expect(w2.workSets).not.toBe(srcEx.workSets);
    expect(w2.workSets[0]).toEqual({
      weight: 120,
      reps: 3,
      rir: 2,
      pct: 80,
      dupLabel: 'тяж',
      tempo: '31X1',
      restSeconds: 180,
    });
    expect(w2.workSets[1].dupLabel).toBe('сред');
    expect(w2.warmupSets).toEqual(srcEx.warmupSets);
    expect(w2.warmupSets).not.toBe(srcEx.warmupSets);
    expect(w2.sets).toBe(2);
    expect(w2.reps).toBe('3');
    expect(w2.rir).toBe(2);
    expect(w2.weight).toBe(120);
    expect(w2.tempo).toBe('31X1');
    expect(w2.restSeconds).toBe(180);
    expect(w2.comment).toBe('комментарий источника');
    expect(w2.character).toBe('тяж');
    // Копии в разных неделях не разделяют ссылки.
    const w3 = next.weeksData[2].sessions[0].exercises[0];
    expect(w3).toEqual(srcEx);
    expect(w3.workSets).not.toBe(w2.workSets);

    // Прочие упражнения сессий не тронуты.
    expect(next.weeksData[1].sessions[0].exercises[1]).toEqual(plan.weeksData[1].sessions[0].exercises[1]);
    expect(next.weeksData[2].sessions[0].exercises).toHaveLength(1);
    // Нед 4 не изменена.
    expect(next.weeksData[3]).toEqual(plan.weeksData[3]);

    // Недельные totals пересчитаны у изменённых недель: нед 2 = 2×(120*3+110*3) + clean 60*5 + front_squat 90*3
    // = 690 + 300 + 270 = 1260 (4 сета); нед 3 = source 690 (2 сета).
    expect(next.weeksData[1].totalSets).toBe(4);
    expect(next.weeksData[1].totalTonnage).toBe(1260);
    expect(next.weeksData[2].totalSets).toBe(2);
    expect(next.weeksData[2].totalTonnage).toBe(690);
    // Derived обновлён (валидация живая и совпадает с проверкой результата).
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
  });

  it("scope='later': только недели с week > loc.week; ранние и исходная недели не тронуты", () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    const res = applyExerciseToWeeks(plan, { week: 2, day: 1, exerciseId: 'back_squat' }, 'later');
    const next = expectOk(res);

    expect(res.changedWeeks).toEqual([3]);
    expect(res.warnings.some((w) => w.includes('Нед 4'))).toBe(true);
    // Нед 1 и нед 2 не тронуты (нед 2 — исходная).
    expect(next.weeksData[0]).toEqual(plan.weeksData[0]);
    expect(next.weeksData[1]).toEqual(plan.weeksData[1]);
    // Нед 3 получила копию источника = упражнение нед 2 (исходная нед 1 не участвует в scope 'later').
    const w3 = next.weeksData[2].sessions[0].exercises[0];
    expect(w3).toEqual(plan.weeksData[1].sessions[0].exercises[0]);
    expect(w3.weight).toBe(100);
    expect(JSON.stringify(plan)).toBe(snapshot);
  });

  it('повторный apply без изменений: ok:true, changedWeeks:[], warning, план не меняется', () => {
    const plan = makePlan();
    const first = expectOk(applyExerciseToWeeks(plan, SRC_LOC, 'all'));
    const firstSnapshot = JSON.stringify(first);
    const res = applyExerciseToWeeks(first, SRC_LOC, 'all');
    const second = expectOk(res);

    expect(res.changedWeeks).toEqual([]);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(res.warnings.join(' ')).toContain('Изменений нет');
    expect(JSON.stringify(second)).toBe(firstSnapshot);
    expect(JSON.stringify(first)).toBe(firstSnapshot);
  });

  it('отсутствующая локация (week/day/exerciseId) → ok:false + error, вход не мутирован', () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    for (const loc of [
      { week: 99, day: 1, exerciseId: 'back_squat' },
      { week: 1, day: 99, exerciseId: 'back_squat' },
      { week: 1, day: 1, exerciseId: 'nope' },
      { week: 1, day: 1, exerciseId: '' },
      { week: NaN, day: 1, exerciseId: 'back_squat' },
    ]) {
      const res = applyExerciseToWeeks(plan, loc, 'all');
      expect(res.ok).toBe(false);
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
      expect(typeof res.error).toBe('string');
      expect((res.error || '').length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(plan)).toBe(snapshot);
  });
});

describe('Волна 16: removeExerciseFromPlan', () => {
  it('удаляет упражнение, пересчитывает totals и derived; warning если больше не встречается в плане', () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    const res = removeExerciseFromPlan(plan, { week: 1, day: 2, exerciseId: 'solo_once' });
    const next = expectOk(res);

    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings.some((w) => w.includes('больше не встречается'))).toBe(true);
    expect(res.warnings.join(' ')).toContain('Один раз');
    expect(JSON.stringify(plan)).toBe(snapshot);
    const w1d2 = next.weeksData[0].sessions[1];
    expect(w1d2.exercises.map((e) => e.id)).toEqual(['front_squat']);
    expect(next.weeksData[0].sessions[0]).toEqual(plan.weeksData[0].sessions[0]);
    expect(next.weeksData[1]).toEqual(plan.weeksData[1]);
    // Totals нед 1 пересчитаны: было 3+2+1=6 упражнений-сетов… теперь без solo_once.
    const expectedSets =
      plan.weeksData[0].sessions[0].exercises.reduce((acc, e) => acc + e.workSets.length, 0) +
      plan.weeksData[0].sessions[1].exercises
        .filter((e) => e.id !== 'solo_once')
        .reduce((acc, e) => acc + e.workSets.length, 0);
    expect(next.weeksData[0].totalSets).toBe(expectedSets);
    const expectedTonnage =
      plan.weeksData[0].sessions[0].exercises.reduce(
        (acc, e) => acc + e.workSets.reduce((s, ws) => s + ws.weight * ws.reps, 0),
        0,
      ) +
      plan.weeksData[0].sessions[1].exercises
        .filter((e) => e.id !== 'solo_once')
        .reduce((acc, e) => acc + e.workSets.reduce((s, ws) => s + ws.weight * ws.reps, 0), 0);
    expect(next.weeksData[0].totalTonnage).toBe(expectedTonnage);
    expect(next.validation).toEqual(validateStrengthSportPlan(next));
    expect(next.rationale).toEqual(['исходный план']);
  });

  it('удаление упражнения, которое встречается и в других неделях → без warning «больше не встречается»', () => {
    const plan = makePlan();
    const res = removeExerciseFromPlan(plan, { week: 1, day: 1, exerciseId: 'clean' });
    const next = expectOk(res);
    expect(res.changedWeeks).toEqual([1]);
    expect(res.warnings).toEqual([]);
    expect(next.weeksData[0].sessions[0].exercises.map((e) => e.id)).toEqual(['back_squat', 'unique_once']);
  });

  it('единственное упражнение сессии → ok:false + error, план не меняется', () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    const res = removeExerciseFromPlan(plan, { week: 2, day: 2, exerciseId: 'front_squat' });
    expect(res.ok).toBe(false);
    expect(res.plan).toBeUndefined();
    expect(res.error).toBe('Нельзя удалить единственное упражнение сессии');
    expect(res.changedWeeks).toEqual([]);
    expect(JSON.stringify(plan)).toBe(snapshot);
  });

  it('несуществующая локация → ok:false + error, вход не мутирован', () => {
    const plan = makePlan();
    const snapshot = JSON.stringify(plan);
    for (const loc of [
      { week: 99, day: 1, exerciseId: 'back_squat' },
      { week: 1, day: 99, exerciseId: 'back_squat' },
      { week: 1, day: 1, exerciseId: 'nope' },
    ]) {
      const res = removeExerciseFromPlan(plan, loc);
      expect(res.ok).toBe(false);
      expect(res.plan).toBeUndefined();
      expect(typeof res.error).toBe('string');
      expect((res.error || '').length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(plan)).toBe(snapshot);
  });
});
