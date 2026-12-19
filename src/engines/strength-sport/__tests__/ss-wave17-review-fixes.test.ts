/**
 * ss-wave17-review-fixes.test.ts — фикс-раунд волны 17 по находкам ревью:
 *  - P1: finalize не инжектит спец-упражнения (сани/покрышка/мешок) в план без
 *    спецснарядов; со спецснарядами/`other`/`specialty`/пустым equipment — как раньше;
 *  - P2-1: при явной mock-неделе и поломке синглов (mockMeet=null) stale
 *    mockMeetWarnings/rationale очищаются;
 *  - P2-2: правка/удаление дублей exerciseId в сессии через PlanEditLoc.occurrence;
 *  - P3-1: plannedSetsForExerciseSS/plannedTonnageForExerciseSS согласованы на
 *    workSets: [] (0/0), legacy-фолбэк только без workSets;
 *  - P3-2: addExerciseToSession заполняет distanceM/timeCapS из EVENT_META для
 *    любого ивент-упражнения (как builder), не только carry;
 *  - P3-3: явная mock-неделя — старая разминка не переносится при смене opener.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';
import {
  plannedSetsForExerciseSS,
  plannedTonnageForExerciseSS,
  recomputeWeekTotals,
} from '../strength-sport-aggregates';
import { addExerciseToSession, applyExerciseToWeeks, removeExerciseFromPlan } from '../strength-sport-plan-edit.engine';
import { EVENT_META } from '../strength-sport-event-types';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

// Спец-ивенты/снаряды, которым нужны йок/камни/лог/сани/мешок/покрышка (как в
// ss-wave17-equipment-semantics): без спецснарядов их не должно быть в плане.
const HARD_SPECIALTY_IDS = new Set([
  'log_press',
  'axle_press',
  'viking_press',
  'circus_db_press',
  'circus_db_medley',
  'yoke_walk',
  'frame_carry',
  'husafell_carry',
  'conan_wheel',
  'shield_carry',
  'duck_walk',
  'atlas_stone_load',
  'atlas_stone_over_bar',
  'natural_stone_shoulder',
  'stone_lift',
  'sandbag_load',
  'sandbag_over_bar',
  'sandbag_shoulder',
  'sandbag_carry',
  'keg_toss',
  'keg_over_bar',
  'keg_load',
  'tire_flip',
  'truck_pull',
  'arm_over_arm',
  'car_deadlift_18',
  'car_deadlift_side',
  'sled_push_sprint',
  'sled_drag',
  'sled_push',
]);

function allExerciseIds(plan: StrengthSportPlan): string[] {
  return plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)));
}

function allWarnings(plan: StrengthSportPlan): string[] {
  return [...(plan.validation?.warnings || []), ...(plan.buildWarnings || []), ...plan.rationale];
}

// ───────────────────────────── P1: спецснаряды в finalize ─────────────────────────────

describe('Волна 17 (ревью, P1): finalize не инжектит спец-упражнения без спецснарядов', () => {
  const baseInput = {
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    daysPerWeek: 2,
  } as const;

  for (const weeks of [4, 6] as const) {
    it(`strongman weeks=${weeks}, equipment=['dumbbell']: нет sled_push_sprint/sandbag_carry и спец-айди`, () => {
      const built = buildStrengthSportPlan({ ...baseInput, weeks, equipment: ['dumbbell'] } as any);
      const fin = finalizeStrengthSportPlan(built);
      const ids = allExerciseIds(fin);
      expect(ids).not.toContain('sled_push_sprint');
      expect(ids).not.toContain('sandbag_carry');
      expect(ids).not.toContain('tire_flip');
      expect(ids).not.toContain('sled_drag');
      expect(ids).not.toContain('sled_push');
      const hard = [...new Set(ids.filter((id) => HARD_SPECIALTY_IDS.has(id)))];
      expect(hard).toEqual([]);
      // Ни кондиция-инъекции, ни QL-инъекции с захардкоженным весом.
      const injectedCond = fin.weeksData.some((w) =>
        w.sessions.some((s) =>
          s.exercises.some((e) => (e.comment || '').includes('Кондиция') && (e.comment || '').includes('(auto)')),
        ),
      );
      expect(injectedCond).toBe(false);
      const qlInjected = allWarnings(fin).some((w) => w.includes('QL — вставлен'));
      expect(qlInjected).toBe(false);
    });
  }

  /** Синтетический strongman-план: 4 недели по одной сессии, 2 упражнения (мало сетов). */
  function makeFinalizePlan(equipment?: string[]): StrengthSportPlan {
    const mkEx = (id: string, name: string, sets: number): StrengthSportExercise =>
      ({
        id,
        name,
        group: 'legs',
        pattern: 'squat',
        role: 'primary',
        character: 'тяж',
        sets,
        reps: '3',
        rir: 2,
        weight: 100,
        workSets: Array.from({ length: sets }, () => ({ weight: 100, reps: 3, rir: 2, pct: 70 })),
        warmupSets: [],
      }) as any;
    const weeksData: StrengthSportWeek[] = [1, 2, 3, 4].map((week) => ({
      week,
      phase: 'accumulation',
      deload: false,
      totalSets: 0,
      totalTonnage: 0,
      sessions: [
        {
          day: 1,
          week,
          sessionTag: 'strength_day',
          character: 'тяж',
          exercises: [mkEx('back_squat', 'Присед', 2), mkEx('deadlift', 'Становая', 2)],
        },
      ],
    }));
    return {
      id: `p-w17-fin-${equipment ? equipment.join('_') || 'empty' : 'none'}`,
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      patternId: 'test',
      weeksData,
      workMax: { backSquat: 140, deadlift: 180, farmersWalk: 120, atlasStone: 100 },
      rationale: [],
      inputSnapshot: {
        mode: 'strongman',
        goal: 'strength',
        level: 'intermediate',
        weeks: 4,
        daysPerWeek: 2,
        ...(equipment !== undefined ? { equipment } : {}),
      },
    } as any;
  }

  it('QL-ветка: при axial>=10 без спецснарядов sandbag_carry не вставляется, со спецснарядами — как раньше', () => {
    const mkAxial = (equipment: string[]) => {
      const p = makeFinalizePlan(equipment);
      const sess = p.weeksData[0].sessions[0];
      const mk = (id: string, name: string): StrengthSportExercise =>
        ({
          id,
          name,
          group: 'legs',
          pattern: 'squat',
          role: 'primary',
          character: 'тяж',
          sets: 5,
          reps: '3',
          rir: 2,
          weight: 100,
          workSets: Array.from({ length: 5 }, () => ({ weight: 100, reps: 3, rir: 2, pct: 70 })),
          warmupSets: [],
        }) as any;
      sess.exercises = [mk('back_squat', 'Присед'), mk('deadlift', 'Становая')]; // axialSets = 10
      return p;
    };

    const noSpec = finalizeStrengthSportPlan(mkAxial(['dumbbell']));
    expect(allExerciseIds(noSpec)).not.toContain('sandbag_carry');
    expect(allWarnings(noSpec).some((w) => w.includes('QL — вставлен'))).toBe(false);

    const withSpec = finalizeStrengthSportPlan(mkAxial(['barbell', 'other']));
    expect(allExerciseIds(withSpec)).toContain('sandbag_carry');
    expect(allWarnings(withSpec).some((w) => w.includes('QL — вставлен'))).toBe(true);
  });

  it('кондиция-инъекция: со спецснарядами (other/specialty/пустой/без equipment) как раньше, без них — не инжектится', () => {
    const make = (equipment?: string[]) => finalizeStrengthSportPlan(makeFinalizePlan(equipment));
    const withOther = make(['barbell', 'other']);
    const withSpecialty = make(['barbell', 'specialty']);
    const withEmpty = make([]);
    const withUndefined = make(undefined);
    const noSpec = make(['dumbbell']);

    for (const [label, p] of [
      ['other', withOther],
      ['specialty', withSpecialty],
      ['empty', withEmpty],
      ['undefined', withUndefined],
    ] as const) {
      const ids = allExerciseIds(p);
      // Чётные недели: 2 → tire_flip (week%4===2), 4 → sled_push_sprint (week%4===0).
      expect(ids, label).toContain('tire_flip');
      expect(ids, label).toContain('sled_push_sprint');
    }
    // Единая семантика спецснарядов: результат совпадает.
    expect(JSON.stringify(withSpecialty.weeksData)).toBe(JSON.stringify(withOther.weeksData));
    expect(JSON.stringify(withEmpty.weeksData)).toBe(JSON.stringify(withOther.weeksData));
    expect(JSON.stringify(withUndefined.weeksData)).toBe(JSON.stringify(withOther.weeksData));

    const noSpecIds = allExerciseIds(noSpec);
    expect(noSpecIds).not.toContain('tire_flip');
    expect(noSpecIds).not.toContain('sled_push_sprint');
    expect(allWarnings(noSpec).some((w) => w.includes('добавлен Покрышка кондиция'))).toBe(false);
  });

  it('grip-prehab: без спецснарядов plate_pinch/dead_hang не инжектятся при хват-сетах > 12; со спецснарядами — инжектятся', () => {
    const make = (equipment: string[]) => {
      const p = makeFinalizePlan(equipment);
      const sess = p.weeksData[0].sessions[0];
      // finalize режет primary до cap 5 сетов на упражнение — хват-сеты > 12 набираем тремя ивентами.
      const mkGrip = (id: string, name: string): StrengthSportExercise =>
        ({
          id,
          name,
          group: 'back',
          pattern: 'carry',
          role: 'primary',
          character: 'сила',
          sets: 5,
          reps: '1',
          rir: 2,
          weight: 100,
          workSets: Array.from({ length: 5 }, () => ({ weight: 100, reps: 1, rir: 2, pct: 80 })),
          warmupSets: [],
        }) as any;
      sess.exercises.push(
        mkGrip('farmers_walk_heavy', 'Фермерская походка'),
        mkGrip('yoke_walk', 'Йок'),
        mkGrip('frame_carry', 'Фрейм'),
      );
      recomputeWeekTotals(p.weeksData[0]);
      return finalizeStrengthSportPlan(p);
    };
    const noSpec = make(['dumbbell']);
    expect(allExerciseIds(noSpec)).not.toContain('plate_pinch');
    expect(allExerciseIds(noSpec)).not.toContain('dead_hang');
    const withSpec = make(['barbell', 'other']);
    expect(allExerciseIds(withSpec)).toContain('plate_pinch');
    expect(allExerciseIds(withSpec)).toContain('dead_hang');
  });
});

// ───────────────────────── P2-1 / P3-3: mockMeet derived ─────────────────────────

const TA_WM = { snatch: 80, cleanJerk: 100, backSquat: 140, frontSquat: 120, deadlift: 180, overheadPress: 60 };

function buildExplicitMockPlan(): StrengthSportPlan {
  const input = {
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 12,
    daysPerWeek: 5,
    workMax: { ...TA_WM },
    equipment: ['barbell', 'other'],
  } as any;
  return finalizeStrengthSportPlan(buildSSCyclePlan(SS_TA_COMP_12, input, { cycleMode: 'faithful' }));
}

function mockSinglesExercise(plan: StrengthSportPlan, weekNo: number, id: string): StrengthSportExercise {
  const week = plan.weeksData.find((w) => w.week === weekNo);
  if (!week) throw new Error(`Неделя ${weekNo} не найдена`);
  const ex = week.sessions
    .flatMap((s) => s.exercises)
    .find((e) => e.id === id && e.workSets.filter((ws) => Number(ws.reps) === 1).length >= 3);
  if (!ex) throw new Error(`В неделе ${weekNo} нет ${id} с 3+ синглами`);
  return ex;
}

function singleIndexes(ex: StrengthSportExercise): number[] {
  return ex.workSets.map((ws, i) => (Number(ws.reps) === 1 ? i : -1)).filter((i) => i >= 0);
}

describe('Волна 17 (ревью, P2-1): stale mockMeetWarnings/rationale при явной mock-неделе', () => {
  it('обнуление сингла → mockMeet=null, mockMeetWarnings очищены, stale rationale удалена; чужие строки целы', () => {
    const plan = buildExplicitMockPlan();
    expect(plan.mockMeet?.week).toBe(12);
    expect(plan.mockMeetWeek).toBe(12);
    const explicitPrefix = '🏁 Mock-неделя 12: заявки из явной разметки недели';
    expect(plan.rationale.some((r) => r.startsWith(explicitPrefix))).toBe(true);
    plan.mockMeetWarnings = ['STALE_MOCK_WARN'];

    const snatch = mockSinglesExercise(plan, 12, 'snatch');
    const at = singleIndexes(snatch)[0];
    const saved = snatch.workSets[at];
    snatch.workSets[at] = { ...saved, weight: 0, pct: 0 };

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetWeek).toBe(12);
    expect(plan.mockMeetWarnings).toBeUndefined();
    expect(plan.rationale.some((r) => r.startsWith(explicitPrefix))).toBe(false);
    expect(plan.rationale.some((r) => r.includes('🏁 Mock-неделя 12'))).toBe(false);
    // Чужие rationale-строки не удалены.
    expect(plan.rationale.some((r) => r.includes('📚 Интернет-цикл'))).toBe(true);

    // Вес вернули — карточка вернулась (mockMeetWeek сохранён).
    snatch.workSets[at] = { ...saved };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet?.week).toBe(12);
    expect(plan.mockMeet!.snatch).toContain(saved.weight);
  });

  it('strongmanMock: обнуление весов mock-недели → карточка null, stale rationale симуляции удалена', () => {
    const plan = finalizeStrengthSportPlan(
      buildSSCyclePlan(
        'ss-sm-peak-8',
        {
          mode: 'strongman',
          goal: 'strength',
          level: 'intermediate',
          weeks: 8,
          daysPerWeek: 4,
          workMax: { yokeWalk: 200, logPress: 100, deadlift: 220, atlasStone: 120, farmersWalk: 140 },
          equipment: ['barbell', 'other'],
        } as any,
        { cycleMode: 'faithful' },
      ),
    );
    expect(plan.strongmanMock?.week).toBe(7);
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-неделя 7: симуляция ивентов'))).toBe(true);
    const week = plan.weeksData.find((w) => w.week === 7)!;
    for (const s of week.sessions)
      for (const e of s.exercises) e.workSets = e.workSets.map((ws) => ({ ...ws, weight: 0, pct: 0 }));
    refreshStrengthSportDerived(plan);
    expect(plan.strongmanMock ?? null).toBeNull();
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-неделя 7: симуляция ивентов'))).toBe(false);
  });

  it('явная рабочая неделя и проекционная ветка не сломаны', () => {
    // Явная mock-неделя: правка обычной недели не гасит карточку.
    const plan = buildExplicitMockPlan();
    const snatchW1 = plan.weeksData[0].sessions.flatMap((s) => s.exercises).find((e) => e.id === 'snatch')!;
    if (snatchW1.workSets[0])
      snatchW1.workSets[0] = { ...snatchW1.workSets[0], weight: snatchW1.workSets[0].weight + 1 };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet?.week).toBe(12);
    expect(plan.mockMeet!.snatch.length).toBe(3);

    // Проекционная ветка (без недели-источника) по-прежнему пересобирается от ПМ.
    const projected = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 4,
      workMax: { ...TA_WM },
      competitionDate: '2026-12-20',
      startDate: '2026-10-25',
      equipment: ['barbell', 'other'],
    } as any);
    const before = projected.mockMeet!;
    expect(before).toBeTruthy();
    expect(before.week).toBeUndefined();
    projected.workMax = { ...projected.workMax, snatch: 95, cleanJerk: 115 } as any;
    refreshStrengthSportDerived(projected);
    expect(projected.mockMeet).toBeTruthy();
    expect(projected.mockMeet!.week).toBeUndefined();
    expect(projected.mockMeet!.snatch[0]).toBeGreaterThan(before.snatch[0]);
  });
});

describe('Волна 17 (ревью, P3-3): явная mock-неделя — разминка следует за новым opener', () => {
  it('смена opener → snatchWarmup пересчитан от нового opener (не перенесён старый), cleanJerkWarmup сохранён', () => {
    const plan = buildExplicitMockPlan();
    const before = plan.mockMeet!;
    expect(before.snatchWarmup?.length).toBeGreaterThan(0);
    const oldOpener = before.snatch[0];
    const oldSnatchWarmup = before.snatchWarmup!.map((w) => ({ ...w }));
    const oldCjWarmup = before.cleanJerkWarmup!.map((w) => ({ ...w }));

    const snatch = mockSinglesExercise(plan, 12, 'snatch');
    const idx = singleIndexes(snatch);
    const newOpener = oldOpener - 5;
    expect(newOpener).toBeGreaterThan(0);
    snatch.workSets[idx[0]] = { ...snatch.workSets[idx[0]], weight: newOpener };

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.snatch[0]).toBe(newOpener);
    const freshWarmup = plan.mockMeet!.snatchWarmup!;
    expect(freshWarmup.length).toBeGreaterThan(0);
    const openerSum = freshWarmup.reduce((a, w) => a + w.weight, 0);
    expect(openerSum).toBeGreaterThan(0);
    // pct разминки теперь считается от нового opener (старый перенос дал бы старые pct).
    for (const w of freshWarmup) {
      expect(w.pct).toBeCloseTo(w.weight / newOpener, 5);
    }
    expect(freshWarmup.map((w) => w.pct)).not.toEqual(oldSnatchWarmup.map((w) => w.pct));
    // opener толчка не менялся — разминка толчка соответствует прежней.
    expect(plan.mockMeet!.cleanJerkWarmup).toEqual(oldCjWarmup);
  });
});

// ───────────────────────── P2-2: дубли exerciseId ─────────────────────────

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

function mkSession(weekNo: number, day: number, exercises: StrengthSportExercise[]): StrengthSportSession {
  return {
    day,
    week: weekNo,
    sessionTag: 'strength_day',
    character: 'тяж',
    exercises,
  };
}

/** 2 недели: нед 1 день 1 [back_squat(120), back_squat(95, дубль), clean], нед 2 день 1 [back_squat(100), clean]. */
function makeDupPlan(): StrengthSportPlan {
  const clean = (): StrengthSportExercise =>
    mkEx('clean', 'Взятие на грудь', [mkSet(60, 5, 2, { pct: 50 })], {
      group: 'back',
      pattern: 'hinge',
      role: 'accessory',
      character: 'памп',
      reps: '5',
    });
  const heavy = (): StrengthSportExercise =>
    mkEx('back_squat', 'Присед тяжёлый', [mkSet(120, 3, 2, { pct: 80 })], { weight: 120 });
  const light = (): StrengthSportExercise =>
    mkEx('back_squat', 'Присед лёгкий (дубль)', [mkSet(95, 5, 3, { pct: 63 })], { weight: 95, reps: '5' });
  const stale = (): StrengthSportExercise =>
    mkEx('back_squat', 'Присед (старый)', [mkSet(100, 5, 3, { pct: 65 })], { weight: 100, reps: '5' });

  const week1: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [mkSession(1, 1, [heavy(), light(), clean()])],
  };
  const week2: StrengthSportWeek = {
    week: 2,
    phase: 'accumulation',
    deload: false,
    sessions: [mkSession(2, 1, [stale(), clean()])],
  };
  return {
    id: 'p-w17-review-dup',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test',
    weeksData: [week1, week2],
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    rationale: ['исходный план'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 1,
      workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
    },
  } as any;
}

describe('Волна 17 (ревью, P2-2): occurrence для дублей exerciseId в сессии', () => {
  it('remove occurrence=1 удаляет второй back_squat, первый остаётся; вход не мутирован', () => {
    const plan = makeDupPlan();
    const before = JSON.stringify(plan);
    const res = removeExerciseFromPlan(plan, { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 1 });
    expect(res.ok, res.error).toBe(true);
    const next = res.plan!;
    const exs = next.weeksData[0].sessions[0].exercises;
    expect(exs.map((e) => e.id)).toEqual(['back_squat', 'clean']);
    expect(exs[0].name).toBe('Присед тяжёлый');
    expect(exs[0].weight).toBe(120);
    expect(res.changedWeeks).toEqual([1]);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('apply occurrence=1 берёт веса второго вхождения и обновляет все вхождения id в целевых неделях', () => {
    const plan = makeDupPlan();
    const before = JSON.stringify(plan);
    const res = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 1 }, 'all');
    expect(res.ok, res.error).toBe(true);
    const next = res.plan!;
    const w2 = next.weeksData[1].sessions[0].exercises[0];
    expect(w2.id).toBe('back_squat');
    expect(w2.name).toBe('Присед лёгкий (дубль)');
    expect(w2.weight).toBe(95);
    expect(w2.workSets).toEqual([mkSet(95, 5, 3, { pct: 63 })]);
    expect(res.changedWeeks).toEqual([2]);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('без occurrence при дублях — прежняя ошибка «неоднозначна» (apply и remove)', () => {
    const plan = makeDupPlan();
    const before = JSON.stringify(plan);
    const applyRes = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'back_squat' }, 'all');
    expect(applyRes.ok).toBe(false);
    expect(applyRes.error).toContain('несколько раз');
    const rmRes = removeExerciseFromPlan(plan, { week: 1, day: 1, exerciseId: 'back_squat' });
    expect(rmRes.ok).toBe(false);
    expect(rmRes.error).toContain('несколько раз');
    expect(JSON.stringify(plan)).toBe(before);
  });

  it('occurrence вне диапазона / occurrence=0: вне диапазона — not found, 0 — первое вхождение', () => {
    const plan = makeDupPlan();
    const oob = removeExerciseFromPlan(plan, { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 2 });
    expect(oob.ok).toBe(false);
    expect(oob.error).toContain('не найдены');

    const first = applyExerciseToWeeks(plan, { week: 1, day: 1, exerciseId: 'back_squat', occurrence: 0 }, 'all');
    expect(first.ok, first.error).toBe(true);
    const w2 = first.plan!.weeksData[1].sessions[0].exercises[0];
    expect(w2.name).toBe('Присед тяжёлый');
    expect(w2.weight).toBe(120);
  });
});

// ───────────────────────── P3-1: planned sets/tonnage ─────────────────────────

describe('Волна 17 (ревью, P3-1): plannedSets/plannedTonnage согласованы на workSets: []', () => {
  it('workSets: [] → 0/0 (без legacy-фолбэка); без workSets → sets / sets*reps*weight; валидные workSets — как раньше', () => {
    const emptyWs = { sets: 4, reps: '3', weight: 80, workSets: [] };
    expect(plannedSetsForExerciseSS(emptyWs)).toBe(0);
    expect(plannedTonnageForExerciseSS(emptyWs)).toBe(0);

    const legacy = { sets: 4, reps: '3', weight: 80 };
    expect(plannedSetsForExerciseSS(legacy)).toBe(4);
    expect(plannedTonnageForExerciseSS(legacy)).toBe(960);
    expect(plannedTonnageForExerciseSS({ ...legacy, workSets: undefined })).toBe(960);
    expect(plannedTonnageForExerciseSS({ ...legacy, workSets: null } as any)).toBe(960);

    const ws = {
      sets: 99,
      reps: '3',
      weight: 80,
      workSets: [
        { weight: 80, reps: 3 },
        { weight: 0, reps: 3 },
        { weight: 100, reps: 2 },
      ],
    };
    expect(plannedSetsForExerciseSS(ws)).toBe(3);
    expect(plannedTonnageForExerciseSS(ws)).toBe(440);
  });

  it('recomputeWeekTotals: независимые суммы из входных данных (пустой workSets не даёт тоннаж)', () => {
    const week: StrengthSportWeek = {
      week: 1,
      phase: 'accumulation',
      sessions: [
        {
          day: 1,
          week: 1,
          sessionTag: 'strength_day',
          character: 'тяж',
          exercises: [
            { id: 'empty_ws', name: 'Empty', sets: 4, reps: '3', weight: 80, workSets: [] } as any,
            { id: 'legacy', name: 'Legacy', sets: 4, reps: '3', weight: 80 } as any,
            {
              id: 'ws',
              name: 'WS',
              sets: 4,
              reps: '3',
              weight: 80,
              workSets: [
                { weight: 80, reps: 3 },
                { weight: 100, reps: 2 },
              ],
            } as any,
          ],
        },
      ],
    };
    // Прежние (битые) итоги недели должны быть перезаписаны, а не сохранены.
    week.totalSets = 999;
    week.totalTonnage = 999999;
    const [emptyEx, legacyEx, wsEx] = week.sessions[0].exercises;

    // Ожидания посчитаны вручную из входных данных, а не сравнением хелперов с самими собой:
    //  empty_ws: workSets: [] → 0 сетов / 0 кг (legacy sets=4, reps=3, weight=80 не считаются);
    //  legacy: без workSets → 4 сета / 4×3×80 = 960 кг;
    //  ws: два сета → 2 сета / 80×3 + 100×2 = 440 кг.
    expect(plannedSetsForExerciseSS(emptyEx)).toBe(0);
    expect(plannedTonnageForExerciseSS(emptyEx)).toBe(0);
    expect(plannedSetsForExerciseSS(legacyEx)).toBe(4);
    expect(plannedTonnageForExerciseSS(legacyEx)).toBe(4 * 3 * 80);
    expect(plannedSetsForExerciseSS(wsEx)).toBe(2);
    expect(plannedTonnageForExerciseSS(wsEx)).toBe(80 * 3 + 100 * 2);

    recomputeWeekTotals(week);
    const expectedSets = 0 + 4 + 2;
    const expectedTonnage = 0 + 4 * 3 * 80 + (80 * 3 + 100 * 2);
    expect(expectedSets).toBe(6);
    expect(expectedTonnage).toBe(1400);
    expect(week.totalSets).toBe(expectedSets);
    expect(week.totalTonnage).toBe(expectedTonnage);
  });
});

// ───────────────────────── P3-2: EVENT_META для не-carry ─────────────────────────

function makeSimplePlan(): StrengthSportPlan {
  return {
    id: 'p-w17-review-event-meta',
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test',
    weeksData: [
      {
        week: 1,
        phase: 'accumulation',
        deload: false,
        sessions: [mkSession(1, 1, [mkEx('back_squat', 'Присед', [mkSet(100, 3, 2, { pct: 75 })])])],
      },
      {
        week: 2,
        phase: 'accumulation',
        deload: false,
        sessions: [mkSession(2, 1, [mkEx('back_squat', 'Присед', [mkSet(105, 3, 2, { pct: 78 })])])],
      },
    ],
    workMax: { backSquat: 140, deadlift: 180, logPress: 100, atlasStone: 120, tire: 300, sled: 150 },
    rationale: [],
    inputSnapshot: {
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 1,
      workMax: { backSquat: 140, deadlift: 180, logPress: 100, atlasStone: 120, tire: 300, sled: 150 },
    },
  } as any;
}

describe('Волна 17 (ревью, P3-2): addExerciseToSession заполняет distanceM/timeCapS из EVENT_META', () => {
  it('tire_flip / conan_wheel / atlas_stone_load получают те же distanceM/timeCapS, что builder', () => {
    const builderPlan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      equipment: ['barbell', 'other'],
      workMax: { backSquat: 180, deadlift: 220, farmersWalk: 140, yokeWalk: 220, atlasStone: 130, tire: 300 },
    } as any);
    const builderExs = new Map<string, StrengthSportExercise>();
    for (const w of builderPlan.weeksData)
      for (const s of w.sessions) for (const e of s.exercises) if (!builderExs.has(e.id)) builderExs.set(e.id, e);

    for (const id of ['tire_flip', 'conan_wheel', 'atlas_stone_load']) {
      const plan = makeSimplePlan();
      const res = addExerciseToSession(plan, { week: 1, day: 1 }, id);
      expect(res.ok, `${id}: ${res.error}`).toBe(true);
      const ex = res.plan!.weeksData[0].sessions[0].exercises.find((e) => e.id === id)!;
      expect(ex, id).toBeTruthy();
      expect(ex.workSets.length).toBe(ex.sets);
      const ev = EVENT_META[id] as any;
      const ref = builderExs.get(id)?.workSets[0] as any;
      for (const ws of ex.workSets as any[]) {
        if (ev.defaultTimeCapS) expect(ws.timeCapS, `${id} timeCapS`).toBe(ev.defaultTimeCapS);
        else expect(ws.timeCapS, `${id} timeCapS`).toBeUndefined();
        if (ev.defaultDistanceM) expect(ws.distanceM, `${id} distanceM`).toBe(ev.defaultDistanceM);
        else expect(ws.distanceM, `${id} distanceM`).toBeUndefined();
        // Сравнение с builder-эталоном, если ивент есть в собранном силовом плане.
        if (ref) {
          expect(ws.timeCapS, `${id} vs builder timeCapS`).toBe(ref.timeCapS);
          expect(ws.distanceM, `${id} vs builder distanceM`).toBe(ref.distanceM);
        }
      }
    }
  });
});
