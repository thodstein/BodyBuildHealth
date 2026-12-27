/**
 * Аудит ручного планировщика 2026-12-27:
 *  1) клон любой программы ручной библиотеки валиден и сохраняется (8-дневные сплиты,
 *     rest-дни с sets:0, неканонические фазы 'Rest-pause'/'Адаптация', RIR 6-7);
 *  2) импорт отклоняет мусорные week.week и meta.cycleLength;
 *  3) deload-неделя авто-заполненного BB-плана (уже снижена билдером) не режется дважды.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cloneFromLibrary,
  createBlank,
  createFromBuild,
  isUserProgramShape,
  loadUserPrograms,
  normalizeUserProgram,
  trySaveUserProgram,
  validateProgram,
} from '../program-store';
import type { UserWeek } from '../user-program.types';
import { buildManualLibraryPrograms } from '../../../ui/screens/TrainingScreen_parts/manual-library-sources';
import { normalizeProgramsForBackup } from '../../../ui/screens/TrainingScreen_parts/manual-backup';
import { ORIGINAL_PROGRAMS } from '../../../ui/screens/TrainingScreen_parts/programs-data';
import { buildBBUserProgramFromProfile } from '../../../ui/screens/TrainingScreen_parts/auto-fill-draft';
import { DEFAULT_PROFILE } from '../../../ui/screens/TrainingScreen_parts/training-profile';
import { autodraftBBPlan } from '../../manual-constructor/manual-draft.engine';
import { applyPhaseModulation } from '../../manual-constructor/manual-phase.engine';

const errorCodes = (program: any): string[] =>
  validateProgram(program)
    .filter((issue) => issue.level === 'error')
    .map((issue) => issue.code);

let libraryCache: ReturnType<typeof buildManualLibraryPrograms> | null = null;
const manualLibrary = () => (libraryCache ??= buildManualLibraryPrograms());

let cloneCache: ReturnType<typeof cloneFromLibrary>[] | null = null;
const clonedManualLibrary = () => (cloneCache ??= manualLibrary().map((source) => cloneFromLibrary(source)));

const libraryProgram = (id: string) => {
  const found = manualLibrary().find((program) => program.id === id);
  if (!found) throw new Error(`нет программы ${id} в ручной библиотеке`);
  return found;
};

beforeEach(() => {
  localStorage.clear();
});

describe('P1 — клон программы ручной библиотеки валиден и сохраняется', () => {
  it('каждая программа buildManualLibraryPrograms проходит validateProgram без error', () => {
    const library = manualLibrary();
    const clones = clonedManualLibrary();
    expect(library.length).toBeGreaterThan(80);
    expect(library.some((program) => program.id === 'split_8day_advanced')).toBe(true);
    expect(library.some((program) => program.id === 'women_glutes_8day')).toBe(true);
    expect(library.some((program) => program.id === 'doggcrap_dc')).toBe(true);

    const failures: string[] = [];
    library.forEach((source, index) => {
      const clone = clones[index];
      const errors = errorCodes(clone);
      if (errors.length) failures.push(`${source.id}: ${errors.join(', ')}`);
      expect(clone.meta.daysPerWeek, source.id).toBeGreaterThanOrEqual(1);
      expect(clone.meta.daysPerWeek, source.id).toBeLessThanOrEqual(7);
      expect(clone.meta.weeks, source.id).toBe(clone.bb!.weeks.length);
      for (const week of clone.bb!.weeks) {
        expect(['accumulation', 'intensification', 'deload', 'peaking'], source.id).toContain(week.phase);
      }
    });
    expect(failures).toEqual([]);
  });

  it('trySaveUserProgram не возвращает invalid ни для одной программы библиотеки', () => {
    const library = manualLibrary();
    const clones = clonedManualLibrary();
    library.forEach((source, index) => {
      localStorage.clear();
      const clone = clones[index];
      const saved = trySaveUserProgram(clone);
      expect(saved.reason, source.id).not.toBe('invalid');
      expect(saved.ok, source.id).toBe(true);
      expect(
        saved.programs.some((program) => program.meta.id === clone.meta.id),
        source.id,
      ).toBe(true);
    });
  });

  it('8-дневные программы: rest-дни остаются пустыми сессиями, daysPerWeek = 7 (clamp)', () => {
    for (const id of ['split_8day_advanced', 'women_glutes_8day']) {
      const source = libraryProgram(id);
      const clone = cloneFromLibrary(source);
      expect(clone.meta.daysPerWeek, id).toBe(7);
      expect(clone.bb!.weeks[0].sessions, id).toHaveLength(source.weeks[0].days.length);
      expect(clone.bb!.weeks[0].sessions.length, id).toBeGreaterThan(7);
      expect(
        clone.bb!.weeks[0].sessions.some((session) => session.blocks.length === 0),
        id,
      ).toBe(true);
      expect(errorCodes(clone), id).toEqual([]);
      expect(
        validateProgram(clone).some((issue) => issue.code === 'WEEK_TOO_MANY_SESSIONS' && issue.level === 'warning'),
        id,
      ).toBe(true);
      expect(trySaveUserProgram(clone).ok, id).toBe(true);
      const blocks = clone.bb!.weeks.flatMap((week) => week.sessions.flatMap((session) => session.blocks));
      expect(blocks.length, id).toBeGreaterThan(0);
      expect(
        blocks.every((block) => block.sets.length > 0),
        id,
      ).toBe(true);
      expect(
        blocks.every((block) => block.sets.every((set) => typeof set.rir === 'number' && set.rir >= 0 && set.rir <= 5)),
        id,
      ).toBe(true);
    }
  });

  it('неканонические фазы библиотеки приводятся к Phase (Rest-pause, Адаптация)', () => {
    const dc = cloneFromLibrary(libraryProgram('doggcrap_dc'));
    expect(dc.bb!.weeks[0].phase).toBe('intensification');
    const metabolic = cloneFromLibrary(libraryProgram('metabolic_giant_sets'));
    expect(metabolic.bb!.weeks[0].phase).toBe('accumulation');
  });

  it('исходники без описанных недель дают сохраняемый скелет с meta.weeks = 1', () => {
    for (const source of ORIGINAL_PROGRAMS) {
      const clone = cloneFromLibrary(source);
      expect(errorCodes(clone), source.id).toEqual([]);
      expect(clone.meta.weeks, source.id).toBe(1);
      expect(clone.meta.daysPerWeek, source.id).toBeGreaterThanOrEqual(1);
      expect(clone.meta.daysPerWeek, source.id).toBeLessThanOrEqual(7);
      expect(isUserProgramShape(JSON.parse(JSON.stringify(clone))), source.id).toBe(true);
    }
  });
});

describe('P2 — валидация week.week и meta.cycleLength', () => {
  function withBadWeek(direction: 'bb' | 'arm' | 'combat' | 'pl' | 'hybrid', week: unknown): any {
    if (direction === 'pl') {
      const program = createBlank('pl');
      (program.pl!.customWeeks![0] as any).week = week;
      return program;
    }
    if (direction === 'hybrid') {
      const program = createBlank('hybrid');
      program.hybrid!.bbWeeks = [{ week: week as number, phase: 'accumulation', deload: false, sessions: [] }];
      return program;
    }
    const program = createBlank(direction);
    const body = direction === 'bb' ? program.bb! : direction === 'arm' ? program.arm! : program.combat!;
    (body.weeks[0] as any).week = week;
    return program;
  }

  it.each(['<img src=x onerror=alert(1)>', '', 0, -3, 1.5, Number.NaN])(
    'мусорный week.week=%s: validateProgram даёт error, isUserProgramShape = false',
    (badWeek) => {
      for (const direction of ['bb', 'arm', 'combat', 'pl', 'hybrid'] as const) {
        const program = withBadWeek(direction, badWeek);
        expect(errorCodes(program), `${direction} validate`).toContain('BAD_WEEK_NUMBER');
        const candidate = withBadWeek(direction, badWeek);
        if (direction === 'pl' && Number.isInteger(badWeek)) {
          // ПЛ customWeeks и до аудита проверял только Number.isInteger (0/-3 отсекает validateProgram).
          expect(isUserProgramShape(candidate), 'pl shape (legacy Number.isInteger)').toBe(true);
        } else {
          expect(isUserProgramShape(candidate), `${direction} shape`).toBe(false);
        }
      }
    },
  );

  it('legacy-неделя без поля week не блокируется validateProgram (runtime ищет по индексу)', () => {
    const program = createBlank('bb');
    delete (program.bb!.weeks[0] as any).week;
    const issues = validateProgram(program);
    expect(errorCodes(program)).not.toContain('BAD_WEEK_NUMBER');
    expect(issues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);
  });

  it('legacy BB без week проходит normalize/load/бэкап и не получает BAD_WEEK_NUMBER/WEEK_NUMBERS', () => {
    const raw = {
      meta: { id: 'legacy_bb_no_week', title: 'Legacy BB', direction: 'bb', daysPerWeek: 1, weeks: 2 },
      bb: {
        weeks: [
          { phase: 'accumulation', deload: false, sessions: [{ id: 's1', name: 'День 1', focus: '', blocks: [] }] },
          { phase: 'accumulation', deload: false, sessions: [{ id: 's2', name: 'День 2', focus: '', blocks: [] }] },
        ],
      },
    };

    const rawIssues = validateProgram(raw as any);
    expect(rawIssues.some((issue) => issue.code === 'BAD_WEEK_NUMBER')).toBe(false);
    expect(rawIssues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);

    const normalized = normalizeUserProgram(JSON.parse(JSON.stringify(raw)));
    expect(normalized).toBeTruthy();
    expect(normalized!.bb!.weeks.map((week) => week.week)).toEqual([1, 2]);
    const normalizedIssues = validateProgram(normalized!);
    expect(normalizedIssues.some((issue) => issue.code === 'BAD_WEEK_NUMBER')).toBe(false);
    expect(normalizedIssues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);

    localStorage.setItem('he_user_programs', JSON.stringify([raw]));
    const loaded = loadUserPrograms();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].bb!.weeks.map((week) => week.week)).toEqual([1, 2]);
    const loadedIssues = validateProgram(loaded[0]);
    expect(loadedIssues.some((issue) => issue.code === 'BAD_WEEK_NUMBER')).toBe(false);
    expect(loadedIssues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);

    const backup = normalizeProgramsForBackup(JSON.stringify([raw]));
    expect(backup?.dropped).toBe(0);
    expect(backup?.programs).toHaveLength(1);
    const backupIssues = validateProgram(backup!.programs[0]);
    expect(backupIssues.some((issue) => issue.code === 'BAD_WEEK_NUMBER')).toBe(false);
    expect(backupIssues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);
  });

  it('legacy Hybrid без week проходит normalize/бэкап и не получает BAD_WEEK_NUMBER/WEEK_NUMBERS', () => {
    const raw = {
      meta: { id: 'legacy_hybrid_no_week', title: 'Legacy Hybrid', direction: 'hybrid', daysPerWeek: 1, weeks: 2 },
      hybrid: {
        plRef: { sourceCycleId: 'cycle-01', sessionIndices: [] },
        bbWeeks: [
          { phase: 'accumulation', deload: false, sessions: [] },
          { phase: 'accumulation', deload: false, sessions: [] },
        ],
        notes: '',
      },
    };

    const rawIssues = validateProgram(raw as any);
    expect(rawIssues.some((issue) => issue.code === 'BAD_WEEK_NUMBER')).toBe(false);
    expect(rawIssues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);

    const normalized = normalizeUserProgram(JSON.parse(JSON.stringify(raw)));
    expect(normalized).toBeTruthy();
    expect(normalized!.hybrid!.bbWeeks.map((week) => week.week)).toEqual([1, 2]);
    const normalizedIssues = validateProgram(normalized!);
    expect(normalizedIssues.filter((issue) => issue.level === 'error')).toEqual([]);
    expect(normalizedIssues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);

    const backup = normalizeProgramsForBackup(JSON.stringify([raw]));
    expect(backup?.dropped).toBe(0);
    expect(backup?.programs).toHaveLength(1);
    const backupIssues = validateProgram(backup!.programs[0]);
    expect(backupIssues.some((issue) => issue.code === 'BAD_WEEK_NUMBER')).toBe(false);
    expect(backupIssues.some((issue) => issue.code === 'WEEK_NUMBERS')).toBe(false);
  });

  it.each(['bb', 'hybrid'] as const)(
    'мусорный week=<img ...> (%s) по-прежнему отклоняется normalize и бэкапом',
    (direction) => {
      const raw =
        direction === 'bb'
          ? {
              meta: { id: 'bad_week_bb', title: 'Bad BB', direction: 'bb', daysPerWeek: 1, weeks: 1 },
              bb: {
                weeks: [{ week: '<img src=x onerror=alert(1)>', phase: 'accumulation', deload: false, sessions: [] }],
              },
            }
          : {
              meta: { id: 'bad_week_hybrid', title: 'Bad Hybrid', direction: 'hybrid', daysPerWeek: 1, weeks: 1 },
              hybrid: {
                plRef: { sourceCycleId: 'cycle-01', sessionIndices: [] },
                bbWeeks: [{ week: '<img src=x onerror=alert(1)>', phase: 'accumulation', deload: false, sessions: [] }],
                notes: '',
              },
            };
      expect(errorCodes(raw as any)).toContain('BAD_WEEK_NUMBER');
      expect(isUserProgramShape(JSON.parse(JSON.stringify(raw)))).toBe(false);
      expect(normalizeUserProgram(raw)).toBeNull();
      expect(normalizeProgramsForBackup(JSON.stringify([raw]))).toBeNull();
    },
  );

  it.each([4, 10, 0, 7.5, '<img src=x onerror=alert(1)>', null])(
    'недопустимый meta.cycleLength=%s: error BAD_CYCLE_LENGTH и shape = false',
    (badCycle) => {
      const program = createBlank('bb');
      (program.meta as any).cycleLength = badCycle;
      expect(errorCodes(program)).toContain('BAD_CYCLE_LENGTH');

      const candidate = JSON.parse(JSON.stringify(createBlank('bb')));
      candidate.meta.cycleLength = badCycle;
      expect(isUserProgramShape(candidate)).toBe(false);
    },
  );

  it('легитимные cycleLength 5-9 и отсутствие поля проходят валидацию', () => {
    for (const value of [undefined, 5, 6, 7, 8, 9]) {
      const program = createBlank('bb');
      if (value !== undefined) (program.meta as any).cycleLength = value;
      expect(errorCodes(program), String(value)).not.toContain('BAD_CYCLE_LENGTH');
      const candidate = JSON.parse(JSON.stringify(program));
      expect(isUserProgramShape(candidate), String(value)).toBe(true);
    }
  });

  it('trySaveUserProgram отклоняет мусорные week/cycleLength как invalid', () => {
    const badWeek = createBlank('bb');
    (badWeek.bb!.weeks[0] as any).week = '<img src=x>';
    expect(trySaveUserProgram(badWeek)).toMatchObject({ ok: false, reason: 'invalid' });

    const badCycle = createBlank('bb');
    (badCycle.meta as any).cycleLength = 12;
    expect(trySaveUserProgram(badCycle)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('P3 — deload авто-заполненного BB-плана не применяется дважды', () => {
  const profile = {
    ...DEFAULT_PROFILE,
    equipment: ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'],
  };
  const autoOptions = {
    title: 'Auto BB',
    goal: 'hypertrophy',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    prof: profile,
    trainingFocus: 'hypertrophy' as const,
  };
  const planOptions = {
    level: 'intermediate',
    goal: 'hypertrophy',
    daysPerWeek: 4,
    weeks: 8,
    equipment: profile.equipment,
    weakPoints: profile.weakPoints,
    avoidAxialLoad: profile.avoidAxialLoad,
    favoriteExercises: profile.favoriteExercises,
    excludedExercises: profile.excludedExercises,
    workMax: profile.workMax,
    onCourse: profile.onCourse,
    courseIntensity: profile.courseIntensity,
    injuries: profile.injuries,
    trainingFocus: 'hypertrophy',
  } as any;

  const planWeekSets = (week: any): number =>
    week.sessions.reduce(
      (sum: number, session: any) =>
        sum + session.exercises.reduce((count: number, exercise: any) => count + (exercise.workSets?.length ?? 0), 0),
      0,
    );
  const blockWeekSets = (week: any): number =>
    week.sessions.reduce(
      (sum: number, session: any) =>
        sum + session.blocks.reduce((count: number, block: any) => count + block.sets.length, 0),
      0,
    );
  const planWeekRirs = (week: any): unknown[] =>
    week.sessions.flatMap((session: any) =>
      session.exercises.flatMap((exercise: any) => (exercise.workSets ?? []).map((set: any) => set.rir)),
    );
  const blockWeekRirs = (week: any): unknown[] =>
    week.sessions.flatMap((session: any) =>
      session.blocks.flatMap((block: any) => block.sets.map((set: any) => set.rir)),
    );

  it('weekFromBuild помечает deloadApplied только у deload-недель билдера', () => {
    const plan = autodraftBBPlan(planOptions);
    const builderDeloadWeeks = new Set(
      plan.weeks.filter((week: any) => Boolean(week.deload || week.phase === 'deload')).map((week: any) => week.week),
    );
    expect(builderDeloadWeeks.size).toBeGreaterThan(0);

    const program = createFromBuild(plan, { title: 'Из сборки', goal: 'hypertrophy', level: 'intermediate' });
    for (const week of program.bb!.weeks) {
      if (builderDeloadWeeks.has(week.week)) {
        expect(week.deload, `нед ${week.week}`).toBe(true);
        expect(week.deloadApplied, `нед ${week.week}`).toBe(true);
      } else {
        expect(week.deloadApplied, `нед ${week.week}`).toBeUndefined();
      }
    }
  });

  it('applyPhaseModulation не режет повторно deload-неделю билдера: подходы и RIR совпадают с планом', () => {
    const plan = autodraftBBPlan(planOptions);
    const built = createFromBuild(plan, { title: 'Из сборки', goal: 'hypertrophy', level: 'intermediate' });
    const modulated = applyPhaseModulation(built.bb!.weeks, {
      goal: 'hypertrophy',
      level: 'intermediate',
      weeksTotal: 8,
      trainingFocus: 'hypertrophy',
    });
    const builderDeloadWeeks = plan.weeks.filter((week: any) => Boolean(week.deload || week.phase === 'deload'));
    expect(builderDeloadWeeks.length).toBeGreaterThan(0);

    for (const planWeek of builderDeloadWeeks) {
      const outWeek = modulated.find((week) => week.week === planWeek.week)!;
      expect(outWeek.phase, `нед ${planWeek.week}`).toBe('deload');
      expect(outWeek.deloadApplied, `нед ${planWeek.week}`).toBe(true);
      expect(blockWeekSets(outWeek), `нед ${planWeek.week}`).toBe(planWeekSets(planWeek));
      expect(blockWeekRirs(outWeek), `нед ${planWeek.week}`).toEqual(planWeekRirs(planWeek));
    }
  });

  it('buildBBUserProgramFromProfile: deload-недели равны ожиданию билдера по подходам и RIR', () => {
    const auto = buildBBUserProgramFromProfile(autoOptions);
    const plan = autodraftBBPlan(planOptions);
    const builderDeloadWeeks = plan.weeks.filter((week: any) => Boolean(week.deload || week.phase === 'deload'));
    expect(builderDeloadWeeks.length).toBeGreaterThan(0);

    for (const planWeek of builderDeloadWeeks) {
      const week = auto.bb!.weeks.find((item) => item.week === planWeek.week)!;
      expect(week.phase, `нед ${planWeek.week}`).toBe('deload');
      expect(week.deload, `нед ${planWeek.week}`).toBe(true);
      expect(week.deloadApplied, `нед ${planWeek.week}`).toBe(true);
      expect(blockWeekSets(week), `нед ${planWeek.week}`).toBe(planWeekSets(planWeek));
      expect(blockWeekRirs(week), `нед ${planWeek.week}`).toEqual(planWeekRirs(planWeek));
    }
    for (const week of auto.bb!.weeks) {
      if (!builderDeloadWeeks.some((planWeek: any) => planWeek.week === week.week)) {
        expect(week.deloadApplied, `нед ${week.week}`).toBeUndefined();
      }
    }
  });

  it('недели обычного редактора без deloadApplied по-прежнему получают протокол делода один раз', () => {
    const weeks: UserWeek[] = Array.from({ length: 8 }, (_, index) => ({
      week: index + 1,
      phase: 'accumulation',
      deload: false,
      sessions: [
        {
          id: `s${index}`,
          name: 'День 1',
          focus: '',
          blocks: [
            {
              id: `b${index}`,
              type: 'compound',
              exerciseName: 'Жим',
              muscle: 'chest',
              role: 'primary',
              sets: Array.from({ length: 5 }, () => ({ reps: 8, rir: 2, weight: 80 })),
            },
          ],
        },
      ],
    }));
    const opts = { goal: 'hypertrophy', level: 'intermediate', weeksTotal: 8 };
    const once = applyPhaseModulation(weeks, opts);
    const deloadOnce = once.find((week) => week.phase === 'deload')!;
    expect(deloadOnce.deloadApplied).toBe(true);
    expect(deloadOnce.sessions[0].blocks[0].sets).toHaveLength(4);
    expect(deloadOnce.sessions[0].blocks[0].sets[0].rir).toBe(5);

    const twice = applyPhaseModulation(once, opts);
    const deloadTwice = twice.find((week) => week.phase === 'deload')!;
    expect(deloadTwice.sessions[0].blocks[0].sets).toHaveLength(4);
    expect(deloadTwice.sessions[0].blocks[0].sets.every((set) => set.rir === 5)).toBe(true);
  });
});
