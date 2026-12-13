/**
 * combat-test-week.test.ts — G2: тестовая неделя единоборств.
 *
 * Инварианты:
 *  - every=0/undefined → план не меняется (deep equal) и тестовой сессии нет;
 *  - тест ставится в делод/рабочую неделю, НИКОГДА в тапер/последнюю;
 *  - сессия `test`: синглы RIR1, вес 0 (атлет вписывает факт), лимиты соблюдены;
 *  - инъекция и повторная финализация идемпотентны;
 *  - suggestion: пустой вес → pending («вписать»), введённый → e1RM в patch;
 *  - фолбэк без primary — bench_bar/squat/trap_bar_dead, но только если
 *    admitCombatExercise из снимка входа (возраст/травмы/мобильность/оборудование)
 *    их допускает; иначе план не меняется и есть заметка;
 *  - `testWeekResults` (id → кг) переносится в тестовую сессию при пересборке:
 *    вписанный факт не теряется.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { sessionLimitsForCombat } from '../combat-limits';
import {
  combatTestWeekSuggestion,
  injectCombatTestWeek,
  planCombatTestWeeks,
  COMBAT_TEST_EXERCISE_COMMENT,
  COMBAT_TEST_SESSION_TAG,
} from '../combat-test-week';
import type { CombatExercise, CombatInput, CombatPlan, CombatSession, CombatWeek } from '../combat.types';

const BASE: CombatInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 8,
  daysPerWeek: 3,
  bodyweight: 80,
};

const build = (over: Partial<CombatInput> = {}): CombatPlan => buildCombatPlan({ ...BASE, ...over });
const finalize = (over: Partial<CombatInput> = {}): CombatPlan => finalizeCombatPlan(build(over));
const testSessions = (plan: CombatPlan): CombatSession[] =>
  plan.weeksData.flatMap((w) => w.sessions.filter((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG));
const hostWeekOf = (plan: CombatPlan): CombatWeek | undefined =>
  plan.weeksData.find((w) => w.sessions.some((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const accessoryOnly = (id = 'deadbug'): CombatExercise => ({
  id,
  name: 'Мёртвый жук',
  group: 'core',
  pattern: 'anti_extension',
  role: 'accessory',
  character: 'памп',
  sets: 2,
  reps: '8',
  rir: 3,
  weight: 0,
  workSets: [
    { reps: 8, rir: 3, weight: 0 },
    { reps: 8, rir: 3, weight: 0 },
  ],
});

const mkWeek = (
  week: number,
  phase: CombatWeek['phase'],
  flags: { deload?: boolean; taper?: boolean } = {},
): CombatWeek => ({
  week,
  phase,
  ...flags,
  sessions: [
    {
      day: 1,
      week,
      sessionTag: 'full_conditioning',
      character: 'памп',
      exercises: [accessoryOnly()],
    },
  ],
});

const syntheticPlan = (
  weeks: CombatWeek[],
  level: CombatInput['level'] = 'intermediate',
  snapshot: Partial<CombatInput> = {},
): CombatPlan => ({
  id: 'cb_test_week_synthetic',
  discipline: 'mma',
  goal: 'power',
  level,
  weeks: weeks.length,
  patternId: 'test',
  weeksData: weeks,
  rationale: [],
  inputSnapshot: { ...BASE, weeks: weeks.length, ...snapshot },
});

describe('G2: номера тестовых недель', () => {
  it('кратность N в пределах плана; 0/undefined → []', () => {
    expect(planCombatTestWeeks(16, 8)).toEqual([8, 16]);
    expect(planCombatTestWeeks(8, 4)).toEqual([4, 8]);
    expect(planCombatTestWeeks(8, 0)).toEqual([]);
    expect(planCombatTestWeeks(8)).toEqual([]);
    expect(planCombatTestWeeks(0, 4)).toEqual([]);
  });
});

describe('G2: инъекция тестовой недели', () => {
  it('every=0 → план байт-в-байт прежний, тестовой сессии нет', () => {
    const plan = finalize();
    const before = clone(plan);
    const res = injectCombatTestWeek(plan, 0);
    expect(res.applied).toBe(0);
    expect(res.plan).toEqual(before);
    expect(clone(res.plan)).toEqual(before);
    expect(testSessions(plan)).toHaveLength(0);

    // и через финализатор: явный 0 — та же старая форма
    const zero = finalize({ testWeekEvery: 0 });
    expect(testSessions(zero)).toHaveLength(0);
  });

  it('every=4 на 8 недель → ровно один тест в делоде/рабочей неделе, не в тапере', () => {
    const plan = finalize({ testWeekEvery: 4 });
    const sessions = testSessions(plan);
    expect(sessions).toHaveLength(1);
    const host = hostWeekOf(plan)!;
    expect(host).toBeTruthy();
    expect(host.deload).toBe(true); // приоритет: делод (неделя 4 в 8-недельном power-плане)
    expect(host.taper).not.toBe(true);
    expect(host.phase).not.toBe('taper');
    expect(host.phase).not.toBe('realization');
    expect(host.testWeek).toBe(true);
    for (const w of plan.weeksData) {
      if (w.taper || w.phase === 'taper' || w.phase === 'realization')
        expect(w.sessions.some((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG)).toBe(false);
      if (w.week === plan.weeksData.length)
        expect(w.sessions.some((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG)).toBe(false);
    }
  });

  it('форма тестовой сессии: синглы RIR1, вес 0, primary недели, лимиты, день = max+1', () => {
    const plan = finalize({ testWeekEvery: 4 });
    const host = hostWeekOf(plan)!;
    const sess = host.sessions.find((s) => s.sessionTag === COMBAT_TEST_SESSION_TAG)!;
    expect(sess.sessionTag).toBe(COMBAT_TEST_SESSION_TAG);
    expect(sess.character).toBe('лёг');
    expect(sess.week).toBe(host.week);
    const otherDays = host.sessions.filter((s) => s !== sess).map((s) => Number(s.day) || 0);
    expect(sess.day).toBe(Math.max(0, ...otherDays) + 1);

    const lim = sessionLimitsForCombat(plan.level, false);
    expect(sess.exercises.length).toBeGreaterThan(0);
    expect(sess.exercises.length).toBeLessThanOrEqual(3);
    expect(sess.exercises.length).toBeLessThanOrEqual(lim.maxExercises);
    const ids = sess.exercises.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const totalSets = sess.exercises.reduce((a, e) => a + e.sets, 0);
    expect(totalSets).toBeLessThanOrEqual(22);
    expect(totalSets).toBeLessThanOrEqual(lim.maxSets);

    // id взяты из primary этой же недели (фолбэк не понадобился)
    const weekPrimaryIds = new Set(
      host.sessions
        .filter((s) => s !== sess)
        .flatMap((s) => s.exercises.filter((e) => e.role === 'primary').map((e) => e.id)),
    );
    for (const ex of sess.exercises) {
      expect(weekPrimaryIds.has(ex.id)).toBe(true);
      expect(ex.role).toBe('primary');
      expect(ex.sets).toBe(1);
      expect(ex.workSets).toHaveLength(ex.sets);
      expect(ex.reps).toBe('1');
      expect(ex.rir).toBe(1);
      expect(ex.weight).toBe(0);
      expect(ex.workSets[0]).toMatchObject({ reps: 1, rir: 1, weight: 0 });
      expect(ex.provenanceSource).toBe('combat-test-week');
      expect(ex.comment).toBe(COMBAT_TEST_EXERCISE_COMMENT);
    }
  });

  it('every=8 на 8 недель: тест не попадает в последнюю/таперную неделю', () => {
    const plan = finalize({ testWeekEvery: 8 });
    const sessions = testSessions(plan);
    expect(sessions).toHaveLength(1);
    const host = hostWeekOf(plan)!;
    expect(host.week).toBeLessThan(plan.weeksData.length);
    expect(host.taper).not.toBe(true);
    expect(host.deload).toBe(true);
  });

  it('идемпотентность: повторная инъекция и повторный finalize не дублируют тест', () => {
    const plan = finalize({ testWeekEvery: 4 });
    expect(testSessions(plan)).toHaveLength(1);
    const again = injectCombatTestWeek(plan, 4);
    expect(again.applied).toBe(0);
    expect(testSessions(plan)).toHaveLength(1);
    const refinal = finalizeCombatPlan(plan);
    expect(testSessions(refinal)).toHaveLength(1);
    expect(refinal.id).toBe(plan.id);
  });

  it('без делода: последняя рабочая неделя перед тапером, не тапер и не последняя', () => {
    const synthetic = syntheticPlan([
      mkWeek(1, 'gpp'),
      mkWeek(2, 'gpp'),
      mkWeek(3, 'gpp'),
      mkWeek(4, 'gpp'),
      mkWeek(5, 'taper', { taper: true }),
      mkWeek(6, 'taper', { taper: true }),
    ]);
    const res = injectCombatTestWeek(synthetic, 2);
    expect(res.applied).toBe(1);
    const host = hostWeekOf(synthetic)!;
    expect(host.week).toBe(4);
    expect(host.taper).not.toBe(true);
  });

  it('все недели тапер/делод/последняя → план не меняется, без падения', () => {
    const synthetic = syntheticPlan([mkWeek(1, 'deload', { deload: true }), mkWeek(2, 'taper', { taper: true })]);
    // единственная делод-неделя — неделя 1 (не последняя) → валидный хост есть
    const res = injectCombatTestWeek(synthetic, 2);
    expect(res.applied).toBe(1);

    const allTaper = syntheticPlan([mkWeek(1, 'taper', { taper: true }), mkWeek(2, 'taper', { taper: true })]);
    const before = clone(allTaper);
    const none = injectCombatTestWeek(allTaper, 1);
    expect(none.applied).toBe(0);
    expect(allTaper).toEqual(before);
  });

  it('нет primary в неделе → фолбэк bench_bar/squat/trap_bar_dead', () => {
    const synthetic = syntheticPlan([
      mkWeek(1, 'gpp'),
      mkWeek(2, 'deload', { deload: true }),
      mkWeek(3, 'gpp'),
      mkWeek(4, 'gpp'),
    ]);
    const res = injectCombatTestWeek(synthetic, 2);
    expect(res.applied).toBe(1);
    const sess = testSessions(synthetic)[0];
    expect(sess.exercises.map((e) => e.id)).toEqual(['bench_bar', 'squat', 'trap_bar_dead']);
    expect(sess.exercises.every((e) => e.weight === 0 && e.workSets[0].weight === 0)).toBe(true);
  });

  it('14 лет + нет primary → тест не вставляется, план не меняется, есть заметка', () => {
    const synthetic = syntheticPlan(
      [mkWeek(1, 'gpp'), mkWeek(2, 'deload', { deload: true }), mkWeek(3, 'gpp'), mkWeek(4, 'gpp')],
      'intermediate',
      { age: 14 },
    );
    const before = clone(synthetic);
    const res = injectCombatTestWeek(synthetic, 2);
    expect(res.applied).toBe(0);
    expect(testSessions(synthetic)).toHaveLength(0);
    expect(res.notes.some((n) => n.includes('не добавлена') && n.includes('14'))).toBe(true);
    expect(synthetic).toEqual(before);
  });

  it('оборудование без штанги + нет primary → штанговый фолбэк не вставляется; со штангой — вставляется', () => {
    const weeks = [mkWeek(1, 'gpp'), mkWeek(2, 'deload', { deload: true }), mkWeek(3, 'gpp'), mkWeek(4, 'gpp')];
    const noBarbell = syntheticPlan(weeks, 'intermediate', { equipment: ['dumbbell', 'machine', 'cable'] });
    const before = clone(noBarbell);
    const res = injectCombatTestWeek(noBarbell, 2);
    expect(res.applied).toBe(0);
    expect(testSessions(noBarbell)).toHaveLength(0);
    expect(res.notes.some((n) => n.includes('не добавлена'))).toBe(true);
    expect(noBarbell).toEqual(before);

    const withBarbell = syntheticPlan(
      [mkWeek(1, 'gpp'), mkWeek(2, 'deload', { deload: true }), mkWeek(3, 'gpp'), mkWeek(4, 'gpp')],
      'intermediate',
      { equipment: ['barbell'] },
    );
    const ok = injectCombatTestWeek(withBarbell, 2);
    expect(ok.applied).toBe(1);
    expect(testSessions(withBarbell)[0].exercises.map((e) => e.id)).toEqual(['bench_bar', 'squat', 'trap_bar_dead']);
  });

  it('реальный план: оборудование без штанги → тестовая сессия не вставляется, есть заметка', () => {
    const plan = finalize({ testWeekEvery: 4, equipment: ['dumbbell', 'machine', 'cable'] });
    expect(testSessions(plan)).toHaveLength(0);
    expect(plan.rationale.some((r) => r.includes('не добавлена') && r.includes('штанги'))).toBe(true);
  });

  it('avoidAxialLoad: осевые squat/trap_bar_dead отсекаются, неосевой bench_bar остаётся', () => {
    const synthetic = syntheticPlan(
      [mkWeek(1, 'gpp'), mkWeek(2, 'deload', { deload: true }), mkWeek(3, 'gpp'), mkWeek(4, 'gpp')],
      'intermediate',
      { avoidAxialLoad: true, equipment: ['barbell'] },
    );
    const res = injectCombatTestWeek(synthetic, 2);
    expect(res.applied).toBe(1);
    expect(testSessions(synthetic)[0].exercises.map((e) => e.id)).toEqual(['bench_bar']);
  });

  it('исключённые фолбэк-движения → тест не вставляется, запрет не обходится', () => {
    const synthetic = syntheticPlan(
      [mkWeek(1, 'gpp'), mkWeek(2, 'deload', { deload: true }), mkWeek(3, 'gpp'), mkWeek(4, 'gpp')],
      'intermediate',
      { excludedExercises: ['bench_bar', 'squat', 'trap_bar_dead'] },
    );
    const res = injectCombatTestWeek(synthetic, 2);
    expect(res.applied).toBe(0);
    expect(testSessions(synthetic)).toHaveLength(0);
    expect(res.notes.some((n) => n.includes('не добавлена'))).toBe(true);
  });

  it('testWeekResults: вписанный вес переносится в пересборку, suggestion без pending', () => {
    const plan = finalize({ testWeekEvery: 4, testWeekResults: { bench_bar: 100 } });
    const sess = testSessions(plan)[0];
    const bench = sess.exercises.find((e) => e.id === 'bench_bar');
    expect(bench).toBeTruthy();
    expect(bench!.weight).toBe(100);
    expect(bench!.workSets[0].weight).toBe(100);
    expect(bench!.provenanceSource).toBe('combat-test-week');

    const sug = combatTestWeekSuggestion(plan);
    expect(sug.patch.bench_bar).toBeGreaterThanOrEqual(100);
    expect(sug.pending).not.toContain('bench_bar');
  });
});

describe('G2: предложение workMax по тестовой неделе', () => {
  it('пустой вес → pending (не молча 0), patch пуст, notes называют неделю', () => {
    const plan = finalize({ testWeekEvery: 4 });
    const sess = testSessions(plan)[0];
    const ids = sess.exercises.map((e) => e.id).sort();
    const sug = combatTestWeekSuggestion(plan);
    expect(sug.patch).toEqual({});
    expect([...sug.pending].sort()).toEqual(ids);
    expect(sug.notes.length).toBeGreaterThan(0);
    for (const note of sug.notes) expect(note).toContain('Н4');
  });

  it('вписанный вес 100 → patch 100..103 для id, pending его больше не содержит', () => {
    const plan = finalize({ testWeekEvery: 4 });
    const edited = clone(plan);
    const sess = testSessions(edited)[0];
    const bench = sess.exercises.find((e) => e.id === 'bench_bar')!;
    bench.weight = 100;
    bench.workSets[0].weight = 100;

    const sug = combatTestWeekSuggestion(edited);
    expect(sug.patch.bench_bar).toBeGreaterThanOrEqual(100);
    expect(sug.patch.bench_bar).toBeLessThanOrEqual(103);
    expect(sug.pending).not.toContain('bench_bar');
    for (const ex of sess.exercises) {
      if (ex.id === 'bench_bar') continue;
      expect(sug.pending).toContain(ex.id);
    }
    expect(sug.notes.some((n) => n.includes('Н4') && n.includes('100'))).toBe(true);
  });

  it('без тестовых упражнений suggestion пуст', () => {
    const plan = finalize();
    expect(combatTestWeekSuggestion(plan)).toEqual({ patch: {}, pending: [], notes: [] });
  });
});
