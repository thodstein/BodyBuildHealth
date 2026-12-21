import { describe, expect, it } from 'vitest';
import { compileArmReadyProgram, filterReadyPrograms, readyProgramToPlanInput } from '../arm-ready-program.engine';
import { ARM_READY_PROGRAMS, getReadyProgramById } from '../arm-ready-programs';
import { ARM_SPLIT_PATTERNS } from '../arm-split-patterns';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';

function findNonFinite(value: unknown, path = 'root'): string | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? null : `${path}=${String(value)}`;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const bad = findNonFinite(value[i], `${path}[${i}]`);
      if (bad) return bad;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'planSnapshotId' || k === 'validation' || k === 'report' || k === 'metrics') continue;
      const bad = findNonFinite(v, `${path}.${k}`);
      if (bad) return bad;
    }
  }
  return null;
}

function requireProgram(id: string) {
  const p = getReadyProgramById(id);
  expect(p, `program ${id}`).toBeTruthy();
  return p!;
}

describe('ARM ready program compiler — faithful / adapt', () => {
  it('компилирует каждую программу faithful: структура, workSets, валидность, без NaN', () => {
    for (const program of ARM_READY_PROGRAMS) {
      const res = compileArmReadyProgram(program);
      expect(res.warnings, `${program.id} warnings`).toEqual([]);
      expect(res.diff, `${program.id} diff`).toEqual([]);
      const plan = res.plan;
      expect(plan.weeks, program.id).toHaveLength(program.weeks);
      expect(plan.pattern.id, program.id).toBeTruthy();
      expect(
        ARM_SPLIT_PATTERNS.some((p) => p.id === plan.pattern.id),
        `${program.id} pattern`,
      ).toBe(true);
      expect(plan.discipline, program.id).toBe(program.discipline);
      expect(plan.goal, program.id).toBe(program.goals[0]);
      expect(plan.technique, program.id).toBe(program.techniques[0]);
      expect(plan.level, program.id).toBe(program.levels[0]);
      expect(plan.planSnapshotId, program.id).toBeTruthy();
      expect(plan.inputSnapshot, program.id).toBeTruthy();
      expect((plan.inputSnapshot as any).readyProgramId, program.id).toBe(program.id);
      expect((plan.inputSnapshot as any).readyProgramMode, program.id).toBe('faithful');
      expect(plan.volumeLandmarks?.length, program.id).toBe(18);
      expect(plan.mrvByMuscle, program.id).toBeTruthy();
      expect(plan.weeklyVolume, program.id).toBeTruthy();
      expect(plan.validation, program.id).toBeTruthy();
      expect(plan.validation!.errors, `${program.id} validation.errors`).toEqual([]);
      expect(plan.validation!.mrvOverflow || [], `${program.id} mrvOverflow`).toEqual([]);
      expect(findNonFinite(plan), `${program.id} non-finite`).toBeNull();

      for (let wi = 0; wi < plan.weeks.length; wi++) {
        const wk = plan.weeks[wi];
        const srcWk = program.weeksPlan[wi];
        expect(wk.week, program.id).toBe(wi + 1);
        expect(wk.phase, `${program.id} Н${wk.week}`).toBe(srcWk.phase);
        expect(wk.sessions, `${program.id} Н${wk.week} sessions`).toHaveLength(srcWk.sessions.length);
        for (let si = 0; si < wk.sessions.length; si++) {
          const sess = wk.sessions[si];
          const srcSess = srcWk.sessions[si];
          expect(sess.sessionTag, `${program.id} Н${wk.week}`).toBe(srcSess.sessionTag);
          expect(sess.day, `${program.id} Н${wk.week}`).toBe(srcSess.dayIndex);
          expect(sess.weekOffset, `${program.id} Н${wk.week}`).toBe(wi);
          expect(sess.exercises.length, `${program.id} Н${wk.week}/${sess.sessionTag}`).toBe(srcSess.exercises.length);
          expect(sess.durationMin, `${program.id} Н${wk.week}/${sess.sessionTag}`).toBeGreaterThan(0);
          for (let ei = 0; ei < sess.exercises.length; ei++) {
            const ex = sess.exercises[ei];
            const srcEx = srcSess.exercises[ei];
            expect(ex.exerciseId, `${program.id} Н${wk.week}`).toBe(srcEx.exerciseId);
            expect(ex.sets, `${program.id} Н${wk.week} ${ex.exerciseId}`).toBe(srcEx.sets);
            expect(ex.workSets.length, `${program.id} Н${wk.week} ${ex.exerciseId}`).toBe(ex.sets);
            expect(Number.isFinite(ex.rir), `${program.id} rir`).toBe(true);
            expect(ex.rir).toBeGreaterThanOrEqual(0);
            expect(ex.rir).toBeLessThanOrEqual(5);
            for (const ws of ex.workSets) {
              expect(Number.isFinite(ws.weight), `${program.id} ${ex.exerciseId} weight`).toBe(true);
              expect(ws.weight, `${program.id} ${ex.exerciseId} weight>=0`).toBeGreaterThanOrEqual(0);
              expect(Number.isFinite(ws.rir), `${program.id} ${ex.exerciseId} ws.rir`).toBe(true);
              expect(ws.rir).toBeGreaterThanOrEqual(0);
              expect(ws.rir).toBeLessThanOrEqual(5);
            }
            if (!Array.isArray(srcEx.repsRange)) {
              expect(ex.isStatic, `${program.id} ${ex.exerciseId} static`).toBe(true);
              expect(ex.repsRange).toEqual([1, 1]);
              expect(ex.holdSeconds, `${program.id} ${ex.exerciseId} hold`).toBe(srcEx.repsRange.holdSec);
            } else {
              expect(ex.repsRange, `${program.id} ${ex.exerciseId} reps`).toEqual(srcEx.repsRange);
            }
          }
        }
      }
    }
  }, 30000);

  it('компилирует каждую программу adapt без опций: структура = faithful, без лишних diff/warnings', () => {
    for (const program of ARM_READY_PROGRAMS) {
      const faithful = compileArmReadyProgram(program, { mode: 'faithful' });
      const adapt = compileArmReadyProgram(program, { mode: 'adapt' });
      expect(adapt.warnings, `${program.id} adapt warnings`).toEqual([]);
      expect(adapt.diff, `${program.id} adapt diff`).toEqual([]);
      expect(adapt.plan.weeks, `${program.id} adapt weeks`).toEqual(faithful.plan.weeks);
      expect(adapt.plan.planSnapshotId, program.id).toBeTruthy();
      expect(adapt.plan.validation?.errors || [], `${program.id} adapt errors`).toEqual([]);
      expect(findNonFinite(adapt.plan), `${program.id} adapt non-finite`).toBeNull();
    }
  }, 30000);

  it('детерминирован: одинаковые opts → одинаковый JSON и snapshot id', () => {
    const program = requireProgram('aw_hook_strength_8w');
    const opts = {
      mode: 'adapt' as const,
      workMax: { wrist_flexors: 25, supinators: 18, brachialis: 12, back_pressure: 40 },
      equipment: ['dumbbell', 'band'],
      maxSessionMinutes: 60,
      targetWeeks: 6,
      planStartDate: '2026-04-06',
    };
    const a = compileArmReadyProgram(program, opts);
    const b = compileArmReadyProgram(program, opts);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.plan.planSnapshotId).toBe(b.plan.planSnapshotId);
    expect(a.plan.weeks).toHaveLength(6);
  });

  it('workMax переводит pctWorkMax в кг; без workMax внешние веса 0 (без NaN)', () => {
    const program = requireProgram('aw_hook_strength_8w');
    const noMax = compileArmReadyProgram(program);
    const noMaxEx = noMax.plan.weeks[0].sessions
      .flatMap((s) => s.exercises)
      .find((e) => e.exerciseId === 'wrist_curl_belt');
    expect(noMaxEx).toBeTruthy();
    expect(noMaxEx!.workSets.every((ws) => ws.weight === 0)).toBe(true);

    const withMax = compileArmReadyProgram(program, {
      workMax: { wrist_flexors: 20, supinators: 16, brachialis: 12, back_pressure: 40, shoulder_stab: 5 },
    });
    const ex = withMax.plan.weeks[0].sessions
      .flatMap((s) => s.exercises)
      .find((e) => e.exerciseId === 'wrist_curl_belt');
    expect(ex).toBeTruthy();
    expect(ex!.workSets.length).toBeGreaterThan(0);
    for (const ws of ex!.workSets) {
      expect(ws.weight).toBeGreaterThan(0);
      expect(Number.isFinite(ws.weight)).toBe(true);
    }
    const bandEx = withMax.plan.weeks[0].sessions.flatMap((s) => s.exercises).find((e) => e.equipment === 'band');
    expect(bandEx).toBeTruthy();
    expect(bandEx!.workSets.every((ws) => ws.weight === 0)).toBe(true);
    expect(findNonFinite(withMax.plan)).toBeNull();
  });

  it('адаптация оборудования: swap/remove с diff+warning, остаётся только доступное оборудование', () => {
    const program = requireProgram('aw_hook_strength_8w');
    const res = compileArmReadyProgram(program, { equipment: ['dumbbell', 'band'] });
    expect(res.diff.length).toBeGreaterThan(0);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(res.diff.some((d) => d.kind === 'equipment_swap' || d.kind === 'equipment_remove')).toBe(true);
    expect(res.plan.safetyWarnings && res.plan.safetyWarnings.length > 0).toBe(true);
    const allowed = new Set(['dumbbell', 'band']);
    for (const wk of res.plan.weeks) {
      for (const sess of wk.sessions) {
        expect(sess.exercises.length).toBeGreaterThan(0);
        for (const ex of sess.exercises) {
          const cat = ARM_EXERCISES.find((c) => c.id === ex.exerciseId);
          expect(cat).toBeTruthy();
          expect(allowed.has(String(cat!.equipment)), `${ex.exerciseId} (${cat!.equipment})`).toBe(true);
        }
      }
    }
    expect(findNonFinite(res.plan)).toBeNull();
  });

  it('травма: exclude убирает мышцу; volumePct снижает сеты; изменения не тихие', () => {
    const program = requireProgram('aw_hook_beginner_4w');
    const excluded = compileArmReadyProgram(program, { injuries: [{ muscle: 'wrist_flexors', exclude: true }] });
    expect(excluded.diff.some((d) => d.kind === 'injury_exclude')).toBe(true);
    expect(excluded.warnings.length).toBeGreaterThan(0);
    for (const wk of excluded.plan.weeks) {
      for (const sess of wk.sessions) {
        for (const ex of sess.exercises) expect(ex.muscle).not.toBe('wrist_flexors');
      }
    }
    expect(excluded.plan.validation?.errors || []).toEqual([]);
    expect(findNonFinite(excluded.plan)).toBeNull();

    const base = compileArmReadyProgram(program);
    const reduced = compileArmReadyProgram(program, { injuries: [{ muscle: 'wrist_flexors', volumePct: 50 }] });
    expect(reduced.diff.some((d) => d.kind === 'injury_volume')).toBe(true);
    expect(reduced.warnings.length).toBeGreaterThan(0);
    const baseSets = base.plan.weeks[0].sessions
      .flatMap((s) => s.exercises)
      .filter((e) => e.muscle === 'wrist_flexors')
      .map((e) => e.sets);
    const redSets = reduced.plan.weeks[0].sessions
      .flatMap((s) => s.exercises)
      .filter((e) => e.muscle === 'wrist_flexors')
      .map((e) => e.sets);
    expect(redSets.length).toBe(baseSets.length);
    expect(baseSets.length).toBeGreaterThan(0);
    expect(redSets.some((v, i) => v < baseSets[i])).toBe(true);
    for (const sess of reduced.plan.weeks[0].sessions) {
      for (const ex of sess.exercises) expect(ex.workSets.length).toBe(ex.sets);
    }
  });

  it('maxSessionMinutes обрезает сессии до лимита с diff time_trim и warning', () => {
    const program = requireProgram('aw_pro_table_grip_6d_12w');
    const unlimited = compileArmReadyProgram(program);
    const maxUnlimited = Math.max(...unlimited.plan.weeks[0].sessions.map((s) => Number(s.durationMin) || 0));
    expect(maxUnlimited).toBeGreaterThan(45);
    const res = compileArmReadyProgram(program, { maxSessionMinutes: 45 });
    expect(res.diff.some((d) => d.kind === 'time_trim')).toBe(true);
    expect(res.warnings.length).toBeGreaterThan(0);
    for (const wk of res.plan.weeks) {
      for (const sess of wk.sessions) {
        expect(sess.durationMin, `${sess.sessionTag} Н${wk.week}`).toBeLessThanOrEqual(45);
        expect(sess.exercises.length).toBeGreaterThan(0);
        for (const ex of sess.exercises) {
          expect(ex.workSets.length).toBe(ex.sets);
          expect(ex.sets).toBeGreaterThanOrEqual(1);
        }
      }
    }
    expect(findNonFinite(res.plan)).toBeNull();
  });

  it('targetWeeks: adapt масштабирует недели; faithful игнорирует с предупреждением; clamp по rules', () => {
    const program = requireProgram('aw_balanced_hypertrophy_12w');
    const scaled = compileArmReadyProgram(program, { mode: 'adapt', targetWeeks: 4 });
    expect(scaled.plan.weeks).toHaveLength(4);
    expect(scaled.plan.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4]);
    expect(scaled.diff.some((d) => d.kind === 'weeks_scale')).toBe(true);
    expect(scaled.warnings.length).toBeGreaterThan(0);
    expect(scaled.plan.validation?.errors || []).toEqual([]);

    const faithful = compileArmReadyProgram(program, { mode: 'faithful', targetWeeks: 4 });
    expect(faithful.plan.weeks).toHaveLength(12);
    expect(faithful.diff.some((d) => d.kind === 'weeks_ignored')).toBe(true);
    expect(faithful.warnings.length).toBeGreaterThan(0);

    const clamped = compileArmReadyProgram(program, { mode: 'adapt', targetWeeks: 99 });
    expect(clamped.plan.weeks).toHaveLength(12);
    expect(clamped.diff.some((d) => d.kind === 'weeks_clamped')).toBe(true);
    expect(clamped.warnings.length).toBeGreaterThan(0);

    const growProgram = requireProgram('aw_hook_hypertrophy_6w');
    const grown = compileArmReadyProgram(growProgram, { mode: 'adapt', targetWeeks: 8 });
    expect(grown.plan.weeks).toHaveLength(8);
    expect(grown.diff.some((d) => d.kind === 'weeks_scale')).toBe(true);
  });

  it('daysPerWeek: adapt срезает сессии; faithful игнорирует с diff/warning', () => {
    const program = requireProgram('aw_balanced_strength_8w');
    const trimmed = compileArmReadyProgram(program, { mode: 'adapt', daysPerWeek: 2 });
    expect(trimmed.plan.weeks.every((w) => w.sessions.length === 2)).toBe(true);
    expect(trimmed.diff.some((d) => d.kind === 'days_trim')).toBe(true);
    expect(trimmed.warnings.length).toBeGreaterThan(0);

    const faithful = compileArmReadyProgram(program, { mode: 'faithful', daysPerWeek: 2 });
    expect(faithful.plan.weeks.every((w) => w.sessions.length === 4)).toBe(true);
    expect(faithful.diff.some((d) => d.kind === 'days_ignored')).toBe(true);
    expect(faithful.warnings.length).toBeGreaterThan(0);
  });

  it('planStartDate сохраняется в снапшоте; невалидная дата даёт warning', () => {
    const program = requireProgram('aw_hook_beginner_4w');
    const ok = compileArmReadyProgram(program, { planStartDate: '2026-03-02' });
    expect((ok.plan.inputSnapshot as any).planStartWeek).toBe('2026-03-02');
    expect(ok.warnings).toEqual([]);
    expect(ok.diff).toEqual([]);
    expect(ok.plan.weeks).toHaveLength(4);

    const bad = compileArmReadyProgram(program, { planStartDate: '2026-13-99' });
    expect(bad.warnings.length).toBeGreaterThan(0);
    expect((bad.plan.inputSnapshot as any).planStartWeek).toBeUndefined();
  });

  it('level: override фиксируется в diff/warning; ниже minLevel поднимается явно', () => {
    const program = requireProgram('aw_hook_peaking_6w'); // advanced
    const lower = compileArmReadyProgram(program, { level: 'beginner' });
    expect(lower.plan.level).toBe('advanced');
    expect(lower.diff.some((d) => d.kind === 'level_clamped')).toBe(true);
    expect(lower.warnings.length).toBeGreaterThan(0);
    const higher = compileArmReadyProgram(requireProgram('aw_hook_beginner_4w'), { level: 'intermediate' });
    expect(higher.plan.level).toBe('intermediate');
    expect(higher.diff.some((d) => d.kind === 'level_override')).toBe(true);
    expect(higher.warnings.length).toBeGreaterThan(0);
  });

  it('filterReadyPrograms: фильтры по сегменту/цели/уровню/стилю/неделям/дням/тегу/поиску', () => {
    expect(filterReadyPrograms()).toHaveLength(64);
    expect(filterReadyPrograms({ segment: 'special' })).toHaveLength(6);
    expect(filterReadyPrograms({ discipline: 'armlifting' })).toHaveLength(22);
    expect(filterReadyPrograms({ discipline: 'hybrid' })).toHaveLength(8);
    expect(filterReadyPrograms({ segment: 'armwrestling', technique: 'hook' }).length).toBeGreaterThan(0);
    expect(filterReadyPrograms({ level: 'enhanced' }).length).toBeGreaterThan(0);
    expect(filterReadyPrograms({ goal: 'peaking' }).every((p) => p.goals.includes('peaking'))).toBe(true);
    expect(filterReadyPrograms({ weeksMax: 4 }).every((p) => p.weeks <= 4)).toBe(true);
    expect(filterReadyPrograms({ daysMin: 5 }).every((p) => p.daysPerWeek >= 5)).toBe(true);
    expect(filterReadyPrograms({ equipmentProfile: 'travel' })).toHaveLength(1);
    expect(filterReadyPrograms({ implement: 'rolling_thunder' }).length).toBeGreaterThan(0);
    const female = filterReadyPrograms({ tag: 'female' });
    expect(female).toHaveLength(2);
    expect(female.every((p) => p.tags.includes('female'))).toBe(true);
    const query = filterReadyPrograms({ query: 'хук' });
    expect(query.length).toBeGreaterThan(0);
    expect(query.every((p) => /хук/i.test(`${p.title} ${p.tags.join(' ')} ${p.description}`))).toBe(true);
    expect(filterReadyPrograms({ segment: 'special', goal: 'maintenance' }).length).toBeGreaterThan(0);
    // стабильный порядок и отсутствие мутации
    const copy = ARM_READY_PROGRAMS.slice();
    const got = filterReadyPrograms({ segment: 'all', discipline: 'all' });
    expect(got.map((p) => p.id)).toEqual(copy.map((p) => p.id));
  });

  it('оборудование/травма не роняют ни одну программу каталога; оставшиеся упражнения доступны', () => {
    const allowed = new Set(['dumbbell', 'band']);
    for (const program of ARM_READY_PROGRAMS) {
      const eq = compileArmReadyProgram(program, { equipment: ['dumbbell', 'band'] });
      expect(eq.plan.weeks, `${program.id} weeks`).toHaveLength(program.weeks);
      expect(findNonFinite(eq.plan), `${program.id} equipment non-finite`).toBeNull();
      for (const wk of eq.plan.weeks) {
        for (const sess of wk.sessions) {
          expect(sess.exercises.length, `${program.id} Н${wk.week} ${sess.sessionTag}`).toBeGreaterThan(0);
          for (const ex of sess.exercises) {
            const cat = ARM_EXERCISES.find((c) => c.id === ex.exerciseId);
            expect(cat, `${program.id} ${ex.exerciseId}`).toBeTruthy();
            expect(allowed.has(String(cat!.equipment)), `${program.id} ${ex.exerciseId} ${cat!.equipment}`).toBe(true);
          }
        }
      }
      if (program.discipline === 'armwrestling' || program.discipline === 'hybrid') {
        const inj = compileArmReadyProgram(program, { injuries: [{ muscle: 'wrist_flexors', exclude: true }] });
        expect(findNonFinite(inj.plan), `${program.id} injury non-finite`).toBeNull();
        for (const wk of inj.plan.weeks) {
          for (const sess of wk.sessions) {
            for (const ex of sess.exercises) expect(ex.muscle, `${program.id} injury wrist`).not.toBe('wrist_flexors');
          }
        }
      }
    }
  }, 30000);

  it('readyProgramToPlanInput отдаёт совместимый вход билдера (patternId, weeks, level, equipment)', () => {
    const program = requireProgram('al_rt_strength_8w');
    const input = readyProgramToPlanInput(program);
    expect(input.discipline).toBe('armlifting');
    expect(input.weeks).toBe(8);
    expect(input.daysPerWeek).toBe(4);
    expect(input.level).toBe('intermediate');
    expect(ARM_SPLIT_PATTERNS.some((p) => p.id === input.patternId)).toBe(true);
    const pattern = ARM_SPLIT_PATTERNS.find((p) => p.id === input.patternId)!;
    expect(pattern.sessionsPerRotation).toBe(program.daysPerWeek);

    const adapted = readyProgramToPlanInput(program, {
      mode: 'adapt',
      targetWeeks: 6,
      level: 'advanced',
      equipment: ['dumbbell', 'band'],
      workMax: { grip_support: 30 },
      planStartDate: '2026-05-04',
    });
    expect(adapted.weeks).toBe(6);
    expect(adapted.level).toBe('advanced');
    expect(adapted.workMax).toEqual({ grip_support: 30 });
    expect(adapted.planStartWeek).toBe('2026-05-04');
    expect(adapted.equipment).toEqual(['dumbbell', 'band']);

    const byId = readyProgramToPlanInput('aw_hook_beginner_4w');
    expect(byId.weeks).toBe(4);
    expect(byId.discipline).toBe('armwrestling');
  });
});
