/**
 * manual-wave15-quality-rir.test.ts — волна 15:
 *  - quality pure PL LMS использует общую с объёмом карту LMS-групп (ПР→quads, не legs-композит);
 *    MRV-over для LMS — по неокруглённому среднему рабочих недель (без делодов/пустых);
 *  - RIR-гигиена миграции/нормализации (BB и PL custom): битый RIR/null удаляется, валидный — сохраняется;
 *  - validateProgram PL custom проверяет RIR 0–5 и лимит 10 упражнений в день (DAY_CAP_EXCEEDED);
 *  - diffBulkProgress не печатает RIRundefined при отсутствующем RIR;
 *  - widget-sync после чек-ина не превращает отсутствующий RIR (null) в RIR 3/4.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computePlanQualityFor } from '../manual-quality.engine';
import { lmsGroupToMuscleKey } from '../manual-volume.engine';
import { diffBulkProgress } from '../manual-progression.engine';
import { createBlank, normalizeUserProgram, validateProgram } from '../../user-program/program-store';
import { formatPlanLine, resolveWorkoutPlan } from '../../../ui/native/widget-sync';
import { writePLCheckin } from '../../lms/pl-readiness-adjust.engine';
import { localIsoDate } from '../../../core/local-date';
import type {
  PLSet,
  UserBlock,
  UserProgram,
  UserSession,
  UserSet,
  UserWeek,
} from '../../user-program/user-program.types';

const cycleOverrides = vi.hoisted(() => new Map<string, any>());

vi.mock('../../../data/lms-cycles/lms-cycle-index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../data/lms-cycles/lms-cycle-index')>();
  return {
    ...actual,
    getCycleById: (id: string) => cycleOverrides.get(id) ?? actual.getCycleById(id),
  };
});

afterEach(() => {
  cycleOverrides.clear();
  localStorage.clear();
});

function makeLmsProgram(cycleId: string): UserProgram {
  return {
    meta: {
      id: `pl-lms-${cycleId}`,
      title: 'PL LMS',
      author: '',
      goal: 'pl_strength',
      level: 'intermediate',
      daysPerWeek: 3,
      weeks: 12,
      direction: 'pl',
      createdAt: '',
      updatedAt: '',
      source: 'custom',
    },
    pl: {
      direction: 'pl',
      sourceCycleId: cycleId,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: { squat: 150, bench: 100, dead: 180 },
    },
  };
}

function bbWeek(sets: UserSet[]): UserWeek {
  const block: UserBlock = {
    id: 'b1',
    type: 'compound',
    exerciseName: 'Жим штанги лёжа',
    muscle: 'chest',
    role: 'primary',
    sets,
  };
  const session: UserSession = {
    id: 's1',
    name: 'День 1',
    focus: 'chest',
    blocks: [block],
  };
  return { week: 1, phase: 'accumulation', deload: false, sessions: [session] };
}

function makeBbWithSets(sets: UserSet[]): UserProgram {
  const program = createBlank('bb');
  program.meta.id = 'rir-hygiene-bb';
  program.meta.weeks = 1;
  program.bb!.weeks = [bbWeek(sets)];
  return program;
}

function makePlCustomWithSets(sets: PLSet[]): UserProgram {
  const program = createBlank('pl');
  program.meta.id = 'rir-hygiene-pl';
  program.meta.weeks = 1;
  program.pl!.customWeeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      days: [
        {
          name: 'Присед',
          dayOfWeek: 0,
          exercises: [{ name: 'Присед', lift: 'squat', sets }],
        },
      ],
    },
  ];
  return program;
}

function plCustomDay(exerciseCount: number): UserProgram {
  const program = createBlank('pl');
  program.meta.id = 'pl-day-cap';
  program.meta.weeks = 1;
  program.pl!.customWeeks = [
    {
      week: 1,
      phase: 'accumulation',
      deload: false,
      days: [
        {
          name: 'День 1',
          dayOfWeek: 0,
          exercises: Array.from({ length: exerciseCount }, (_, i) => ({
            name: `Упражнение ${i + 1}`,
            lift: 'accessory' as const,
            sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
          })),
        },
      ],
    },
  ];
  return program;
}

/** Синтетический LMS-цикл: `weeksSets[i]` — подходов ПР в неделю i+1 (6 упражнений × N/6 сетов). */
function syntheticLmsCycle(id: string, weeksSets: number[], deloadWeeks: number[] = []): any {
  const weekSpec = (setsPerWeek: number) => [
    {
      exercises:
        setsPerWeek > 0
          ? Array.from({ length: 6 }, (_, i) => ({
              name: `Присед ${i + 1}`,
              group: 'ПР',
              coef: 1,
              mnosz: 1,
              sets: [{ pct: 0.7, reps: 5, sets: setsPerWeek / 6 }],
            }))
          : [],
    },
  ];
  const weeks = weeksSets.map(weekSpec);
  return {
    meta: {
      id,
      title: 'Synthetic LMS',
      direction: 'powerlifting',
      level: 'II-KMS',
      period: 'strength',
      sessionsPerWeek: 1,
      weeks: weeksSets.length,
      correctionPct: 0,
      sourceWeeks: true,
      description: '',
      howItWorks: '',
      conditions: [],
      deloadWeeks,
    },
    week1: weeks[0],
    weeks,
  };
}

function hybridForm2(): UserProgram {
  const program = createBlank('hybrid');
  program.meta.id = 'hybrid-form2-quads';
  program.meta.level = 'intermediate';
  program.meta.daysPerWeek = 2;
  program.meta.weeks = 2;
  const bbWeek = (n: number): UserWeek => ({
    week: n,
    phase: 'accumulation',
    deload: false,
    sessions: [
      {
        id: `bb-chest-${n}`,
        name: 'Грудь',
        focus: 'chest',
        blocks: [
          {
            id: `bb-c-${n}`,
            type: 'compound',
            exerciseName: 'Жим штанги лёжа',
            muscle: 'chest',
            role: 'primary',
            sets: [{ reps: 8, rir: 2, weight: 80 }],
          },
        ],
      },
      {
        id: `bb-back-${n}`,
        name: 'Спина',
        focus: 'back',
        blocks: [
          {
            id: `bb-b-${n}`,
            type: 'compound',
            exerciseName: 'Тяга штанги в наклоне',
            muscle: 'back',
            role: 'primary',
            sets: [{ reps: 8, rir: 2, weight: 70 }],
          },
        ],
      },
    ],
  });
  program.hybrid = {
    ...program.hybrid!,
    plRef: { sourceCycleId: 'cycle-01', sessionIndices: [0, 1, 2] },
    bbWeeks: [bbWeek(1), bbWeek(2)],
    workMax: { squat: 150, bench: 100, deadlift: 180 },
    level: 'intermediate',
    weeksOverride: 2,
    plInBbWeeks: false,
  };
  return program;
}

describe('quality PL LMS: общая карта с объёмом (ПР→quads)', () => {
  it('lmsGroupToMuscleKey: ПР/ноги → quads, ЖМ → chest', () => {
    expect(lmsGroupToMuscleKey('ПР')).toBe('quads');
    expect(lmsGroupToMuscleKey('пр')).toBe('quads');
    expect(lmsGroupToMuscleKey('ноги')).toBe('quads');
    expect(lmsGroupToMuscleKey('ЖМ')).toBe('chest');
    expect(lmsGroupToMuscleKey('ТГ')).toBe('back');
    expect(lmsGroupToMuscleKey('ОФП')).toBeUndefined();
  });

  it('PL LMS cycle-01: quads high (не over), без MRV-issue для quads, без legs/low, score ≥ 95', () => {
    const q = computePlanQualityFor(makeLmsProgram('cycle-01'), 'intermediate');
    const quads = q.perMuscle.find((m) => m.muscle === 'quads');
    expect(quads).toBeTruthy();
    expect(quads!.peakSets).toBeGreaterThan(0);
    // Пик 24 > MRV 20 — плановый пик цикла; среднее рабочих недель 19.25 ≤ 20 → high, не over.
    expect(quads!.status).toBe('high');
    // Композит legs больше не подменяет ПР: pure PL LMS оценивается по quads, как hybrid-объём.
    expect(q.perMuscle.some((m) => m.muscle === 'legs')).toBe(false);
    expect(q.perMuscle.some((m) => m.status === 'low')).toBe(false);
    expect(q.issues.some((i) => i.includes('недогруз'))).toBe(false);
    expect(q.issues.some((i) => i.includes('quads') && i.includes('MRV'))).toBe(false);
    expect(q.score).toBeGreaterThanOrEqual(95);
  });

  it('hybrid форма (2): ПЛ-часть цикла тоже даёт quads (без изменений)', () => {
    const q = computePlanQualityFor(hybridForm2(), 'intermediate');
    expect(q.perMuscle.find((m) => m.muscle === 'quads')?.peakSets ?? 0).toBeGreaterThan(0);
    expect(q.perMuscle.some((m) => m.muscle === 'legs')).toBe(false);
  });
});

describe('quality PL LMS: MRV-over по неокруглённому среднему рабочих недель', () => {
  it('4 недели × 24 сета ПР (среднее 24 > MRV 20) → quads over, issue про среднее/MRV', () => {
    cycleOverrides.set('synthetic-over', syntheticLmsCycle('synthetic-over', [24, 24, 24, 24]));
    const q = computePlanQualityFor(makeLmsProgram('synthetic-over'), 'intermediate');
    const quads = q.perMuscle.find((m) => m.muscle === 'quads');
    expect(quads?.status).toBe('over');
    expect(quads?.peakSets).toBe(24);
    const issue = q.issues.find((i) => i.includes('quads') && i.includes('MRV'));
    expect(issue).toBeTruthy();
    expect(issue).toContain('средн');
    expect(issue).toContain('24');
    expect(q.score).toBeLessThan(100);
  });

  it('делод- и пустые недели не занижают среднее: 3×24 + 1 делод 0 всё ещё over', () => {
    cycleOverrides.set('synthetic-deload', syntheticLmsCycle('synthetic-deload', [24, 24, 24, 0], [4]));
    const qDeload = computePlanQualityFor(makeLmsProgram('synthetic-deload'), 'intermediate');
    expect(qDeload.perMuscle.find((m) => m.muscle === 'quads')?.status).toBe('over');

    // Пустая неделя без флага делода тоже не маскирует хронический перебор.
    cycleOverrides.set('synthetic-empty', syntheticLmsCycle('synthetic-empty', [24, 24, 24, 0]));
    const qEmpty = computePlanQualityFor(makeLmsProgram('synthetic-empty'), 'intermediate');
    expect(qEmpty.perMuscle.find((m) => m.muscle === 'quads')?.status).toBe('over');
  });
});

describe('RIR-гигиена: normalizeUserProgram удаляет битый rir и сохраняет валидный', () => {
  it('BB: строка/NaN/Infinity/null/вне 0..5 удаляются, 0..5 и отсутствие — остаются', () => {
    const sets = [
      { reps: 8, rir: '3' },
      { reps: 8, rir: Number.NaN },
      { reps: 8, rir: Number.POSITIVE_INFINITY },
      { reps: 8, rir: null },
      { reps: 8, rir: 9 },
      { reps: 8, rir: -1 },
      { reps: 8, rir: 4 },
      { reps: 8, rir: 0 },
      { reps: 8, rir: 5 },
      { reps: 8 },
    ] as unknown as UserSet[];
    const normalized = normalizeUserProgram(makeBbWithSets(sets));
    expect(normalized).toBeTruthy();
    const out = normalized!.bb!.weeks[0].sessions[0].blocks[0].sets;
    for (let i = 0; i < 6; i++) {
      expect(out[i].rir).toBeUndefined();
      expect('rir' in out[i]).toBe(false);
    }
    expect(out[6].rir).toBe(4);
    expect(out[7].rir).toBe(0);
    expect(out[8].rir).toBe(5);
    expect('rir' in out[9]).toBe(false);
  });

  it('PL custom: битый rir/null удаляется, валидный и отсутствие сохраняются', () => {
    const sets = [
      { pct: 0.75, reps: 5, sets: 3, rir: '2' },
      { pct: 0.75, reps: 5, sets: 3, rir: Number.NaN },
      { pct: 0.75, reps: 5, sets: 3, rir: 6 },
      { pct: 0.75, reps: 5, sets: 3, rir: -1 },
      { pct: 0.75, reps: 5, sets: 3, rir: null },
      { pct: 0.75, reps: 5, sets: 3, rir: 3 },
      { pct: 0.75, reps: 5, sets: 3 },
    ] as unknown as PLSet[];
    const normalized = normalizeUserProgram(makePlCustomWithSets(sets));
    expect(normalized).toBeTruthy();
    const out = normalized!.pl!.customWeeks![0].days[0].exercises[0].sets;
    for (let i = 0; i < 5; i++) {
      expect(out[i].rir).toBeUndefined();
      expect('rir' in out[i]).toBe(false);
    }
    expect(out[5].rir).toBe(3);
    expect('rir' in out[6]).toBe(false);
  });

  it('rir: null = «не задано»: validateProgram BB/PL без RIR-ошибки, normalize удаляет поле', () => {
    const bbIssues = validateProgram(makeBbWithSets([{ reps: 8, rir: null } as unknown as UserSet]));
    expect(bbIssues.some((i) => i.code === 'RIR_RANGE')).toBe(false);
    const plIssues = validateProgram(
      makePlCustomWithSets([{ pct: 0.75, reps: 5, sets: 3, rir: null } as unknown as PLSet]),
    );
    expect(plIssues.some((i) => i.code === 'RIR_RANGE')).toBe(false);

    const bbNorm = normalizeUserProgram(makeBbWithSets([{ reps: 8, rir: null } as unknown as UserSet]))!;
    expect('rir' in bbNorm.bb!.weeks[0].sessions[0].blocks[0].sets[0]).toBe(false);
    const plNorm = normalizeUserProgram(
      makePlCustomWithSets([{ pct: 0.75, reps: 5, sets: 3, rir: null } as unknown as PLSet]),
    )!;
    expect('rir' in plNorm.pl!.customWeeks![0].days[0].exercises[0].sets[0]).toBe(false);
  });
});

describe('validateProgram PL custom: RIR 0–5', () => {
  const issuesForRir = (rir: unknown) =>
    validateProgram(makePlCustomWithSets([{ pct: 0.75, reps: 5, sets: 3, rir } as unknown as PLSet])).filter(
      (issue) => issue.code === 'RIR_RANGE',
    );

  it('rir 6 и -1 → ошибка RIR_RANGE с упоминанием RIR', () => {
    for (const bad of [6, -1]) {
      const issues = issuesForRir(bad);
      expect(issues.length).toBeGreaterThan(0);
      expect(issues[0].level).toBe('error');
      expect(issues[0].message).toContain('RIR');
    }
  });

  it('rir undefined и валидный rir 2 → без ошибки RIR_RANGE', () => {
    expect(issuesForRir(undefined)).toEqual([]);
    expect(issuesForRir(2)).toEqual([]);
  });

  it('нечисловой rir (строка) → ошибка RIR_RANGE', () => {
    const issues = issuesForRir('3');
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0].level).toBe('error');
  });
});

describe('validateProgram PL custom: лимит 10 упражнений в день', () => {
  it('11 упражнений в дне → error DAY_CAP_EXCEEDED', () => {
    const issues = validateProgram(plCustomDay(11));
    const cap = issues.find((i) => i.code === 'DAY_CAP_EXCEEDED');
    expect(cap).toBeTruthy();
    expect(cap!.level).toBe('error');
    expect(cap!.message).toContain('11');
    expect(cap!.message).toContain('лимит 10');
  });

  it('10 упражнений в дне → без DAY_CAP_EXCEEDED', () => {
    expect(validateProgram(plCustomDay(10)).some((i) => i.code === 'DAY_CAP_EXCEEDED')).toBe(false);
  });
});

describe('diffBulkProgress: без RIRundefined', () => {
  it('отсутствующий RIR печатается как «—», валидный — числом', () => {
    const before = makeBbWithSets([{ reps: 8, weight: 100 }]);
    const after = makeBbWithSets([{ reps: 8, weight: 105 }]);
    after.bb!.weeks[0].sessions[0].blocks[0].sets[0].weight = 105;

    const diff = diffBulkProgress(before, after);
    expect(diff).toHaveLength(1);
    expect(diff[0].before).toBe('100кг×8 RIR—');
    expect(diff[0].after).toBe('105кг×8 RIR—');
    expect(diff[0].before).not.toContain('undefined');
    expect(diff[0].after).not.toContain('undefined');

    const beforeRir = makeBbWithSets([{ reps: 8, weight: 100, rir: 2 }]);
    const afterRir = makeBbWithSets([{ reps: 8, weight: 105, rir: 2 }]);
    afterRir.bb!.weeks[0].sessions[0].blocks[0].sets[0].weight = 105;
    const diffRir = diffBulkProgress(beforeRir, afterRir);
    expect(diffRir[0].before).toBe('100кг×8 RIR2');
    expect(diffRir[0].after).toBe('105кг×8 RIR2');
  });
});

describe('widget-sync: чек-ин не печатает RIR, если RIR не назначался', () => {
  it('красный/жёлтый чек-ин: null-RIR остаётся null, назначенный RIR сдвигается', () => {
    const today = localIsoDate();
    localStorage.setItem(
      'he_pl_runtime',
      JSON.stringify({
        days: [
          {
            label: 'День 1',
            exercises: [
              {
                name: 'Присед',
                muscleGroup: 'legs',
                targetSets: [
                  { weight: 100, reps: 5, rir: null },
                  { weight: 100, reps: 5, rir: 2 },
                  { weight: 100, reps: 5, rir: null },
                  { weight: 100, reps: 5, rir: null },
                ],
              },
              {
                name: 'Жим',
                muscleGroup: 'chest',
                targetSets: [
                  { weight: 80, reps: 8, rir: null },
                  { weight: 80, reps: 8, rir: null },
                  { weight: 80, reps: 8, rir: null },
                ],
              },
            ],
          },
        ],
        focus: 'test',
        week: 1,
        track: 'bb',
      }),
    );

    // Красная зона: rirShift +2, объём ×0.6, вес ×0.95.
    writePLCheckin(localStorage, { sleepHours: 5, hrvRatio: 0.7, doms: 8, stress: 8 }, today);
    const red = resolveWorkoutPlan(today)!;
    expect(red.exercises[0].sets).toHaveLength(2);
    expect(red.exercises[0].sets.map((s) => s.rir)).toEqual([null, 4]);
    expect(red.exercises[1].sets.map((s) => s.rir)).toEqual([null, null]);
    expect(formatPlanLine(red.exercises[1])).not.toContain('RIR');

    // Жёлтая зона: rirShift +1, объём ×0.85 → 4 сета → 3; null не превращается в число.
    writePLCheckin(localStorage, { sleepHours: 6.5, hrvRatio: 0.85, doms: 0, stress: 0 }, today);
    const yellow = resolveWorkoutPlan(today)!;
    expect(yellow.exercises[0].sets).toHaveLength(3);
    expect(yellow.exercises[0].sets.map((s) => s.rir)).toEqual([null, 3, null]);
    expect(yellow.exercises[1].sets.map((s) => s.rir)).toEqual([null, null, null]);
    expect(formatPlanLine(yellow.exercises[1])).not.toContain('RIR');
  });
});
