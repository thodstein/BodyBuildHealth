/**
 * combat-pro8-export-loop.test.ts — боевой план → ручная программа → runtime плеера.
 *
 * Дефекты, которые ловят эти локи (замеры до фикса):
 *  - «Мёртвый жук»/«Лодочка»/изометрии шеи имеют вес 0, но `isBodyweight` угадывался
 *    регуляркой по имени → workout-logger отклонял подход `weightKg<=0` без
 *    `bodyweight:true`, и сессию нельзя было завершить;
 *  - `UserBlock.warmupSets` существовал, но экспорт его не заполнял;
 *  - сессия ехала с `name: 'upper_power'` и без `dayOfWeek`;
 *  - `weeklyTrainingKcal` умножал уже недельные сеты ещё на `sessionsPerWeek/3`
 *    (50 сетов/нед и 4 дня → 2533 вместо 1900);
 *  - кардио-пейлоад выдумывал 5 сессий спарринга из самого факта `sparringLoad`.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { combatPlanToUserProgram, combatToCardioPayload, combatToNutritionPayload } from '../combat-integration.engine';
import type { CombatExercise, CombatPlan, CombatSession, CombatSet } from '../combat.types';

const cSet = (weight: number, reps = 8, extra: Partial<CombatSet> = {}): CombatSet => ({
  reps,
  rir: 2,
  weight,
  ...extra,
});

function cExercise(
  id: string,
  name: string,
  group: string,
  workSets: CombatSet[],
  extra: Partial<CombatExercise> = {},
): CombatExercise {
  return {
    id,
    name,
    group,
    pattern: 'isolation',
    role: 'accessory',
    character: 'памп',
    sets: workSets.length,
    reps: '8-10',
    rir: 2,
    weight: workSets[0]?.weight ?? 0,
    workSets,
    ...extra,
  };
}

function cSession(day: number, sessionTag: string, exercises: CombatExercise[]): CombatSession {
  return { day, week: 1, sessionTag, character: 'тяж', exercises, durationMin: 50 };
}

function minimalPlan(sessions: CombatSession[], over: Partial<CombatPlan> = {}): CombatPlan {
  const totalSets = sessions.reduce(
    (sum, session) => sum + session.exercises.reduce((count, exercise) => count + exercise.workSets.length, 0),
    0,
  );
  return {
    id: 'cb_pro8_test',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    weeksData: [{ week: 1, phase: 'accumulation', sessions, totalSets }],
    rationale: [],
    inputSnapshot: {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: sessions.length,
      bodyweight: 80,
      sex: 'male',
    } as CombatPlan['inputSnapshot'],
    ...over,
  };
}

const blocksOf = (program: any): any[] =>
  program.combat.weeks.flatMap((week: any) => week.sessions.flatMap((session: any) => session.blocks));
const blockByName = (program: any, name: string): any => blocksOf(program).find((block) => block.exerciseName === name);

/** Жим 80 кг + core/шея с нулевым весом — реальный расклад боевого плана. */
function bodyweightPlan(): CombatPlan {
  return minimalPlan([
    cSession(1, 'upper_power', [
      cExercise('bench_bar', 'Жим лёжа', 'chest', [cSet(80, 5), cSet(72.5, 5)]),
      cExercise('deadbug', 'Мёртвый жук', 'core', [cSet(0, 8), cSet(0, 8), cSet(0, 8)]),
      cExercise('neck_isometric_side', 'Изометрия боковая', 'neck', [cSet(0, 1, { holdSeconds: 15 })]),
    ]),
  ]);
}

describe('P0: вес 0 — это своё тело, а не «неизвестная штанга»', () => {
  it('экспорт ставит isBodyweight блокам с нулевым весом (deadbug/шея), жим — без флага', () => {
    const program = combatPlanToUserProgram(bodyweightPlan());

    expect(blockByName(program, 'Мёртвый жук').isBodyweight).toBe(true);
    expect(blockByName(program, 'Изометрия боковая').isBodyweight).toBe(true);
    // 80 кг — не свой вес: флага быть не должно (плеер не логирует это как BW).
    expect(blockByName(program, 'Жим лёжа').isBodyweight).toBeUndefined();
  });

  it('реальный план builder: каждый нулевой блок экспортируется с isBodyweight', () => {
    const plan = finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'advanced',
        weeks: 6,
        daysPerWeek: 3,
        bodyweight: 80,
      } as any),
    );
    const program = combatPlanToUserProgram(plan);
    const zeroBlocks = blocksOf(program).filter(
      (block) => block.sets.length > 0 && block.sets.every((set: any) => Number(set.weight) <= 0),
    );

    expect(zeroBlocks.length).toBeGreaterThan(0);
    for (const block of zeroBlocks) expect(block.isBodyweight, block.exerciseName).toBe(true);
    // Автодобавки ядра/шеи (0 кг) — именно те, что не ловились регуляркой по имени.
    expect(
      zeroBlocks.some(
        (block) =>
          ['Мёртвый жук', 'Лодочка', 'Боковая планка'].includes(block.exerciseName) ||
          String(block.exerciseName).startsWith('Изометрия'),
      ),
    ).toBe(true);
  });
});

describe('P1: разминка, день недели и русские имена', () => {
  it('warmupSets блока переносятся в экспорт (weight → load)', () => {
    const bench = cExercise('bench_bar', 'Жим лёжа', 'chest', [cSet(80, 5), cSet(72.5, 5)], {
      role: 'primary',
      character: 'тяж',
      warmupSets: [cSet(32.5, 8), cSet(47.5, 5), cSet(60, 3)],
    });
    const program = combatPlanToUserProgram(minimalPlan([cSession(1, 'upper_power', [bench])]));

    expect(blockByName(program, 'Жим лёжа').warmupSets).toEqual([
      { load: 32.5, reps: 8 },
      { load: 47.5, reps: 5 },
      { load: 60, reps: 3 },
    ]);
  });

  it('dayOfWeek = day-1, name — RU-тег, focus — сырой тег', () => {
    const program = combatPlanToUserProgram(
      minimalPlan([
        cSession(1, 'upper_power', [cExercise('bench_bar', 'Жим лёжа', 'chest', [cSet(80, 5)])]),
        cSession(3, 'lower_power', [cExercise('squat', 'Присед', 'legs', [cSet(100, 5)])]),
      ]),
    );
    const [upper, lower] = program.combat.weeks[0].sessions;

    expect(upper.dayOfWeek).toBe(0);
    expect(upper.name).toBe('Верх · тяж');
    expect(upper.focus).toBe('upper_power');
    expect(lower.dayOfWeek).toBe(2);
    expect(lower.name).toBe('Низ · тяж');
  });
});

describe('P2: недельный расход и внешние сессии — без выдуманных множителей', () => {
  it('50 сетов/нед и 4 тренировки → 1900 ккал, а не 2533', () => {
    const sessions = [1, 2, 3, 4].map((day) => cSession(day, 'upper_power', []));
    const plan = minimalPlan(sessions, {
      weeksData: [{ week: 1, phase: 'accumulation', sessions, totalSets: 50 }],
    });

    const nut = combatToNutritionPayload(plan);

    expect(nut.weeklyTrainingKcal).toBe(1900);
    expect(nut.weeklyTrainingKcal).not.toBe(2533);
    expect(nut.note).toContain('1900');
  });

  it('одна техническая сессия спарринга не превращается в 5 maintenance-сессий', () => {
    const plan = minimalPlan(
      [cSession(1, 'upper_power', [cExercise('bench_bar', 'Жим лёжа', 'chest', [cSet(80, 5)])])],
      {
        inputSnapshot: {
          discipline: 'mma',
          goal: 'power',
          level: 'intermediate',
          weeks: 1,
          daysPerWeek: 1,
          bodyweight: 80,
          sparringLoad: { hardSparSessions: 0, techSparSessions: 1, wrestlingSessions: 0 },
        } as CombatPlan['inputSnapshot'],
      },
    );

    // Нет кондиции и всего 1 внезальная сессия — кардио-пейлоада быть не должно.
    expect(combatToCardioPayload(plan)).toBeNull();

    // Даже когда кондиция есть, выдуманное «5» не включает maintenance.
    (plan as any).conditioning = { sessions: [[]] };
    const card = combatToCardioPayload(plan);
    expect(card).not.toBeNull();
    expect(card!.needsAerobicMaintenance).toBe(false);
  });

  it('5 реальных внешних сессий — maintenance Zone2 остаётся', () => {
    const plan = minimalPlan([cSession(1, 'upper_power', [])], {
      inputSnapshot: {
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 1,
        daysPerWeek: 1,
        bodyweight: 80,
        outsideLoad: { sessionsPerWeek: 5, avgDurationMin: 90, avgSRPE: 7 },
      } as CombatPlan['inputSnapshot'],
    });

    const card = combatToCardioPayload(plan);
    expect(card).not.toBeNull();
    expect(card!.zone2MinPerWeek).toBe(30);
    expect(card!.needsAerobicMaintenance).toBe(true);
  });
});
