/**
 * ss-w23-path-b-engine.test.ts — W4B+W7A (TP-B-04/02/08/05/11/12) движковые инварианты:
 *   - детерминированный selection + decisionTrace builder/cycle;
 *   - excluded никогда не в плане; favorites/weakPoints/focus/contest/разнообразие;
 *   - статусы полей пути B (влияет / deprecated / snapshot / replace-only);
 *   - sessionDurationCapMin: детерминированный кап объёма/длительности, минимумы и primary;
 *   - e1RM/ПМ-подсказка advisory, skipped/event не учитываются, workMax не мутирует;
 *   - HRV-снимок/множители в rationale + worker=sync parity;
 *   - сезон не обещает ПЭД-бонусов; gym profile → equipment; source-guard чистого движка.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import {
  selectExercisesForSlot,
  applySessionDurationCap,
  estimateSessionDurationMin,
  boundDecisionTrace,
  DECISION_TRACE_MAX_CHARS,
} from '../strength-sport-exercise-selection.engine';
import { selectDiverse } from '../strength-sport-selection';
import { POOL_BY_TAG, hasSpecialtyEquipment } from '../strength-sport-pool.engine';
import { isAxialLoadExerciseSS } from '../strength-sport-mobility';
import {
  calibrateWorkMaxFromLogs,
  applyWorkMaxSuggestions,
  workMaxHintFromLogs,
} from '../strength-sport-pm-calibration.engine';
import { handleStrengthSportWorkerRequest } from '../strength-sport-build-worker-handler';
import {
  recommendSeasonPlan,
  buildSeasonSummaryText,
  seasonInputSignature,
} from '../strength-sport-season-planner.engine';
import { BUILTIN_GYM_PROFILES, equipmentForGymProfile } from '../strength-sport-gym-profiles.engine';
import type { StrengthSportExercise, StrengthSportInput, StrengthSportPlan } from '../strength-sport.types';

const WM = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 80,
  yokeWalk: 220,
  farmersWalk: 140,
  atlasStone: 120,
  tire: 300,
};

const WL_INPUT: StrengthSportInput = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
  workMax: { ...WM },
  equipment: ['barbell', 'other'],
};

const SM_INPUT: StrengthSportInput = {
  mode: 'strongman',
  goal: 'strength',
  level: 'advanced',
  weeks: 2,
  daysPerWeek: 4,
  workMax: { ...WM },
  equipment: ['barbell', 'other'],
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function allExercises(plan: StrengthSportPlan): StrengthSportExercise[] {
  return plan.weeksData.flatMap((w) => w.sessions).flatMap((s) => s.exercises);
}

function allIds(plan: StrengthSportPlan): string[] {
  return allExercises(plan).map((e) => e.id);
}

function contentSnapshot(plan: StrengthSportPlan) {
  return {
    weeksData: clone(plan.weeksData),
    rationale: clone(plan.rationale),
    validation: clone(plan.validation),
    weeklyBudget: plan.weeklyBudget,
    usedPlaceholderWorkMax: plan.usedPlaceholderWorkMax,
    decisionTrace: clone((plan as any).decisionTrace),
  };
}

/** Явные статусы полей пути B (TP-B-02/08): влияет / deprecated / snapshot / replace-only. */
const FIELD_STATUS = {
  favoriteExercises: 'influences: builder selection priority; path A template fixed',
  excludedExercises: 'influences: pool + selection + post-injections; never in plan',
  allowExotic: 'influences: builder filterByTier; path A template fixed',
  avoidAxialLoad: 'influences: builder pool preferNonAxial; path A gates',
  bodyweightCapability: 'replace-only: suggestExerciseAlternatives; build does not read',
  tireFixedMass: 'influences: builder tire_flip fixed implement weight; path A fixed',
  useContestTaper: 'deprecated/no-op: true/false same plan content',
  cardioSuggested: 'deprecated: finalize advisory only; no plan structure effect',
  wlCategoryKg: 'snapshot/reports-only: inputSnapshot/TaAuditCards; no structure effect',
  sessionDurationCapMin: 'influences: builder deterministic duration/volume cap',
} as const;

describe('TP-B-04: strength-sport-exercise-selection engine', () => {
  it('без новых входов совпадает с прежним selectDiverse; детерминизм и immutability входа', () => {
    for (const tag of Object.keys(POOL_BY_TAG)) {
      const pool = POOL_BY_TAG[tag];
      const poolBefore = JSON.stringify(pool);
      const a = selectExercisesForSlot({ pool, count: 4, tag, week: 1, day: 1, mode: 'strongman' });
      const b = selectExercisesForSlot({ pool, count: 4, tag, week: 1, day: 1, mode: 'strongman' });
      const legacy = selectDiverse(pool, tag, 4, new Set());
      expect(a.chosen, tag).toEqual(legacy);
      expect(b, tag).toEqual(a);
      expect(JSON.stringify(pool)).toBe(poolBefore);
      expect(a.trace.pool).toBe(pool.length);
      expect(a.trace.afterFilters).toBe(pool.length);
      expect(a.trace.chosen).toEqual(a.chosen);
    }
    // count > pool → вернуть сколько есть (не пусто); пустой пул → пусто.
    const short = selectExercisesForSlot({
      pool: ['snatch', 'hang_snatch'],
      count: 5,
      tag: 'snatch_day',
      week: 1,
      day: 1,
    });
    expect(short.chosen.length).toBe(2);
    expect(short.chosen.length).toBeGreaterThan(0);
    const empty = selectExercisesForSlot({ pool: [], count: 4, tag: 'snatch_day', week: 1, day: 1 });
    expect(empty.chosen).toEqual([]);
    const zero = selectExercisesForSlot({ pool: ['snatch'], count: 0, tag: 'snatch_day', week: 1, day: 1 });
    expect(zero.chosen).toEqual([]);
  });

  it('excludedExercises никогда не выбираются (case-insensitive), даже как favorites', () => {
    const res = selectExercisesForSlot({
      pool: ['snatch', 'hang_snatch', 'power_snatch', 'snatch_pull'],
      count: 4,
      tag: 'snatch_day',
      week: 1,
      day: 1,
      favoriteExercises: ['hang_snatch', 'SNATCH'],
      excludedExercises: ['HANG_SNATCH', 'snatch'],
    });
    expect(res.chosen).not.toContain('hang_snatch');
    expect(res.chosen).not.toContain('snatch');
    expect(res.trace.pool).toBe(4);
    expect(res.trace.afterFilters).toBe(2);
    expect(res.chosen.sort()).toEqual(['power_snatch', 'snatch_pull']);
  });

  it('favorites / weakPoints / focus / contest повышают приоритет в пуле', () => {
    const pool = POOL_BY_TAG.snatch_day;
    const base = selectExercisesForSlot({ pool, count: 4, tag: 'snatch_day', week: 1, day: 1 });
    const fav = selectExercisesForSlot({
      pool,
      count: 4,
      tag: 'snatch_day',
      week: 1,
      day: 1,
      favoriteExercises: ['hang_snatch'],
    });
    expect(base.chosen).toContain('snatch');
    expect(base.chosen).not.toContain('hang_snatch');
    expect(fav.chosen).toContain('hang_snatch');
    expect(fav.chosen[0]).toBe('hang_snatch');

    const strengthPool = POOL_BY_TAG.strength_day;
    const noWeak = selectExercisesForSlot({ pool: strengthPool, count: 4, tag: 'strength_day', week: 1, day: 1 });
    const weak = selectExercisesForSlot({
      pool: strengthPool,
      count: 4,
      tag: 'strength_day',
      week: 1,
      day: 1,
      weakPoints: ['jerk_lockout'],
    });
    expect(noWeak.chosen).toContain('bench_bar');
    expect(weak.chosen).toContain('pin_press');
    expect(weak.trace.weakPoints).toEqual(['jerk_lockout']);

    const noFocus = selectExercisesForSlot({ pool: strengthPool, count: 4, tag: 'strength_day', week: 1, day: 1 });
    const focus = selectExercisesForSlot({
      pool: strengthPool,
      count: 4,
      tag: 'strength_day',
      week: 1,
      day: 1,
      focus: 'overhead',
    });
    expect(noFocus.chosen).toContain('bench_bar');
    expect(focus.chosen).toContain('ohp');
    expect(focus.trace.focus).toBe('overhead');

    const eventPool = POOL_BY_TAG.event_day;
    const noContest = selectExercisesForSlot({ pool: eventPool, count: 3, tag: 'event_day', week: 1, day: 1 });
    const contest = selectExercisesForSlot({
      pool: eventPool,
      count: 3,
      tag: 'event_day',
      week: 1,
      day: 1,
      contestEvents: ['yoke_walk', 'atlas_stone_load'],
    });
    expect(noContest.chosen).not.toContain('yoke_walk');
    expect(contest.chosen).toContain('yoke_walk');
    expect(contest.chosen).toContain('atlas_stone_load');
  });

  it('разнообразие: не повторяет previousDayIds/recentIdsByWeek, если есть альтернатива', () => {
    const pool = ['back_squat', 'front_squat', 'squat', 'deadlift', 'bench_bar', 'ohp'];
    const base = selectExercisesForSlot({ pool, count: 4, tag: 'strength_day', week: 1, day: 1 });
    expect(base.chosen).toContain('back_squat');
    const prev = selectExercisesForSlot({
      pool,
      count: 4,
      tag: 'strength_day',
      week: 1,
      day: 2,
      previousDayIds: ['back_squat'],
    });
    expect(prev.chosen).not.toContain('back_squat');
    expect(prev.chosen).toContain('front_squat');
    const recent = selectExercisesForSlot({
      pool,
      count: 4,
      tag: 'strength_day',
      week: 1,
      day: 3,
      recentIdsByWeek: { 1: ['back_squat'] },
    });
    expect(recent.chosen).not.toContain('back_squat');
    // Другая неделя — история недели 1 не действует.
    const nextWeek = selectExercisesForSlot({
      pool,
      count: 4,
      tag: 'strength_day',
      week: 2,
      day: 1,
      recentIdsByWeek: { 1: ['back_squat'] },
    });
    expect(nextWeek.chosen).toContain('back_squat');
  });
});

describe('TP-B-04 / TP-B-02: builder selection + decisionTrace', () => {
  it('builder: 4 упражнения/день, детерминизм, decisionTrace заполнен и согласован с сессиями', () => {
    const a = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const b = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    expect(JSON.stringify(a.weeksData)).toBe(JSON.stringify(b.weeksData));
    expect((a as any).decisionTrace).toEqual((b as any).decisionTrace);

    for (const wk of a.weeksData) {
      for (const sess of wk.sessions) {
        expect(sess.exercises.length).toBeGreaterThanOrEqual(4);
        expect(sess.exercises.length).toBeLessThanOrEqual(5);
      }
    }
    const trace = (a as any).decisionTrace;
    expect(trace.v).toBe(1);
    expect(trace.weeks.length).toBe(a.weeksData.length);
    for (const wk of trace.weeks) {
      expect(typeof wk.week).toBe('number');
      expect(typeof wk.phase).toBe('string');
      expect(['phaseForWeek', 'phaseForDate']).toContain(wk.phaseSource);
      expect(typeof wk.deload).toBe('boolean');
    }
    const sessions = a.weeksData.flatMap((w) => w.sessions);
    expect(trace.selections.length).toBe(sessions.length);
    for (const sel of trace.selections) {
      const sess = a.weeksData.find((w) => w.week === sel.week)!.sessions.find((s) => s.day === sel.day)!;
      expect(sel.tag).toBe(sess.sessionTag);
      expect(sel.chosen).toEqual(sess.exercises.map((e) => e.id));
      expect(sel.pool).toBeGreaterThanOrEqual(sel.afterFilters);
      expect(sel.afterFilters).toBeGreaterThanOrEqual(sel.chosen.length);
    }
    expect(JSON.stringify(trace).length).toBeLessThanOrEqual(DECISION_TRACE_MAX_CHARS);
  });

  it('decisionTrace ограничен ~24 КБ на 16×6 плане (truncated при превышении), детерминирован', () => {
    const bigInput: StrengthSportInput = {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'enhanced',
      weeks: 16,
      daysPerWeek: 6,
      workMax: { ...WM },
      equipment: ['barbell', 'other'],
    };
    const p1 = buildStrengthSportPlan({ ...bigInput });
    const p2 = buildStrengthSportPlan({ ...bigInput });
    expect(JSON.stringify((p1 as any).decisionTrace)).toBe(JSON.stringify((p2 as any).decisionTrace));
    expect(JSON.stringify((p1 as any).decisionTrace).length).toBeLessThanOrEqual(DECISION_TRACE_MAX_CHARS);
    expect((p1 as any).decisionTrace.weeks.length).toBe(16);

    type HugeTrace = {
      v: 1;
      weeks: Array<{ week: number; phase: string }>;
      selections: Array<{
        week: number;
        day: number;
        tag: string;
        pool: number;
        afterFilters: number;
        chosen: string[];
      }>;
      truncated?: boolean;
    };
    const huge: HugeTrace = {
      v: 1 as const,
      weeks: Array.from({ length: 16 }, (_, i) => ({ week: i + 1, phase: 'accumulation' })),
      selections: Array.from({ length: 400 }, (_, i) => ({
        week: Math.floor(i / 25) + 1,
        day: (i % 25) + 1,
        tag: 'strength_day',
        pool: 12,
        afterFilters: 10,
        chosen: ['back_squat', 'deadlift', 'bench_bar', 'ohp'],
      })),
    };
    const before = JSON.stringify(huge);
    const bounded = boundDecisionTrace(huge, DECISION_TRACE_MAX_CHARS);
    expect(JSON.stringify(bounded).length).toBeLessThanOrEqual(DECISION_TRACE_MAX_CHARS);
    expect(bounded.truncated).toBe(true);
    expect(JSON.stringify(huge)).toBe(before); // вход не мутирован
    expect(JSON.stringify(boundDecisionTrace(huge, DECISION_TRACE_MAX_CHARS))).toBe(JSON.stringify(bounded));
  });

  it('favorites меняют состав сессии (в пуле/допустимо), но не бюджет/рационал/предупреждения', () => {
    const base = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const fav = buildStrengthSportPlan({
      ...WL_INPUT,
      workMax: { ...WM },
      favoriteExercises: ['hang_snatch'],
    });
    expect(allIds(base)).not.toContain('hang_snatch');
    expect(allIds(fav)).toContain('hang_snatch');
    expect(fav.weeklyBudget).toBe(base.weeklyBudget);
    expect(fav.usedPlaceholderWorkMax).toBe(base.usedPlaceholderWorkMax);
    expect(fav.rationale).toEqual(base.rationale);
    expect(fav.validation?.ok).toBe(base.validation?.ok);
    expect(fav.validation?.warnings).toEqual(base.validation?.warnings);
    expect((base as any).decisionTrace.selections[0].chosen).not.toContain('hang_snatch');
    expect((fav as any).decisionTrace.selections[0].chosen).toContain('hang_snatch');
  });

  it('contest events стронга присутствуют в плане; selection ставит их приоритетно', () => {
    const contest = {
      name: 'Local',
      events: [
        { id: 'yoke_walk', format: 'medley_distance', distanceM: 20, timeCapS: 60 },
        { id: 'farmers_walk_heavy', format: 'medley_distance', distanceM: 40 },
        { id: 'atlas_stone_load', format: 'loading_race' },
        { id: 'log_press', format: 'max', weight: 100 },
      ],
    };
    const plan = buildStrengthSportPlan({ ...SM_INPUT, workMax: { ...WM }, contest } as any);
    const ids = allIds(plan);
    for (const ev of ['yoke_walk', 'farmers_walk_heavy', 'atlas_stone_load', 'log_press']) {
      expect(ids, ev).toContain(ev);
    }
  });

  it('excludedExercises не попадают в план builder (включая контест-инъекции) и cycle', () => {
    const wl = buildStrengthSportPlan({
      ...WL_INPUT,
      workMax: { ...WM },
      excludedExercises: ['snatch', 'back_squat', 'pullup', 'SNATCH_PULL'],
    });
    const wlIds = allIds(wl).map((x) => x.toLowerCase());
    for (const bad of ['snatch', 'back_squat', 'pullup', 'snatch_pull']) {
      expect(wlIds, bad).not.toContain(bad);
    }
    for (const s of wl.weeksData.flatMap((w) => w.sessions)) expect(s.exercises.length).toBeGreaterThan(0);

    const contest = {
      name: 'Local',
      events: [
        { id: 'yoke_walk', format: 'medley_distance', distanceM: 20 },
        { id: 'farmers_walk_heavy', format: 'medley_distance', distanceM: 40 },
        { id: 'atlas_stone_load', format: 'loading_race' },
      ],
    };
    const sm = buildStrengthSportPlan({
      ...SM_INPUT,
      workMax: { ...WM },
      contest,
      excludedExercises: ['YOKE_WALK'],
    } as any);
    const smIds = allIds(sm).map((x) => x.toLowerCase());
    expect(smIds).not.toContain('yoke_walk');
    expect(smIds).toContain('atlas_stone_load');
    for (const s of sm.weeksData.flatMap((w) => w.sessions)) expect(s.exercises.length).toBeGreaterThan(0);

    const cycle = buildSSCyclePlan(
      'ss-ta-general-8',
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 8,
        daysPerWeek: 5,
        workMax: { ...WM },
        excludedExercises: ['back_squat'],
      } as StrengthSportInput,
      { cycleMode: 'faithful' },
    );
    expect(allIds(cycle).map((x) => x.toLowerCase())).not.toContain('back_squat');
  });

  it('cycle-to-plan: минимальный decisionTrace недель (phaseSource=template, phase/taper/deload/volume)', () => {
    const input: StrengthSportInput = {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 5,
      workMax: { ...WM },
    };
    const plan = buildSSCyclePlan('ss-ta-general-8', input, { cycleMode: 'faithful' });
    const planAdapt = buildSSCyclePlan('ss-ta-general-8', input, { cycleMode: 'adapt' });
    const trace = (planAdapt as any).decisionTrace;
    expect(trace?.v).toBe(1);
    expect(trace.weeks.length).toBe(8);
    for (const wk of trace.weeks) {
      expect(wk.week).toBeGreaterThanOrEqual(1);
      expect(typeof wk.phase).toBe('string');
      expect(wk.phaseSource).toBe('template');
    }
    // faithful строит тот же минимальный trace (selections нет — состав шаблонный).
    expect((plan as any).decisionTrace).toBeTruthy();
    expect((plan as any).decisionTrace.weeks.length).toBe(8);
  });

  it('allowExotic: экзотический стронг-id не выбирается при false и может выбираться при true', () => {
    const input = {
      ...SM_INPUT,
      level: 'intermediate' as const,
      weeks: 2,
      daysPerWeek: 4,
      workMax: { ...WM },
      equipment: ['barbell', 'other'],
      favoriteExercises: ['yoke_walk'],
    };
    const off = buildStrengthSportPlan({ ...input, allowExotic: false } as StrengthSportInput);
    const on = buildStrengthSportPlan({ ...input, allowExotic: true } as StrengthSportInput);
    expect(allIds(off)).not.toContain('yoke_walk');
    expect(allIds(on)).toContain('yoke_walk');
  });

  it('avoidAxialLoad: при true осевые не выбираются, когда пул даёт неосевые альтернативы', () => {
    const input = {
      ...WL_INPUT,
      weeks: 2,
      equipment: ['barbell'],
    };
    const normal = buildStrengthSportPlan({ ...input, workMax: { ...WM } } as StrengthSportInput);
    const avoided = buildStrengthSportPlan({
      ...input,
      workMax: { ...WM },
      avoidAxialLoad: true,
    } as StrengthSportInput);
    expect(allIds(normal).some((id) => isAxialLoadExerciseSS(id))).toBe(true);
    for (const id of allIds(avoided)) {
      expect(isAxialLoadExerciseSS(id), id).toBe(false);
    }
    for (const s of avoided.weeksData.flatMap((w) => w.sessions)) expect(s.exercises.length).toBeGreaterThan(0);
  });
});

describe('TP-B-08: sessionDurationCapMin и профиль зала', () => {
  it('applySessionDurationCap: формула 12×n+10, аксессуары/сеты, primary сохраняются, вход не мутирован', () => {
    expect(estimateSessionDurationMin(4)).toBe(58);
    expect(estimateSessionDurationMin(10, { masters: true })).toBe(120);
    const plan = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const original = plan.weeksData[0].sessions[0].exercises;
    const before = JSON.stringify(original);
    const res = applySessionDurationCap(original, 45);
    expect(JSON.stringify(original)).toBe(before);
    expect(res.changed).toBe(true);
    expect(res.durationMin).toBeLessThanOrEqual(45);
    expect(res.exercises.length).toBeLessThan(original.length);
    expect(res.exercises.every((e) => e.role === 'primary')).toBe(true);
    for (const ex of res.exercises) expect(ex.sets).toBe(ex.workSets.length);
    expect(res.minExceeded).toBe(false);
  });

  it('builder cap 45/30: детерминированно уменьшает объём/длительность, primary на месте, инварианты целы', () => {
    const base = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const baseByKey = new Map<string, StrengthSportExercise[]>();
    for (const w of base.weeksData) for (const s of w.sessions) baseByKey.set(`${w.week}:${s.day}`, s.exercises);
    const baseSets = base.weeksData.map((w) => w.totalSets || 0);

    const cap45a = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM }, sessionDurationCapMin: 45 });
    const cap45b = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM }, sessionDurationCapMin: 45 });
    expect(JSON.stringify(cap45a.weeksData)).toBe(JSON.stringify(cap45b.weeksData));
    expect((cap45a as any).decisionTrace).toEqual((cap45b as any).decisionTrace);
    for (const w of cap45a.weeksData) {
      for (const s of w.sessions) {
        expect(s.durationMin).toBeLessThanOrEqual(45);
        expect(s.exercises.length).toBeGreaterThan(0);
        const beforeExs = baseByKey.get(`${w.week}:${s.day}`)!;
        const beforePrimary = beforeExs.filter((e) => e.role === 'primary').map((e) => e.id);
        const afterPrimary = s.exercises.filter((e) => e.role === 'primary').map((e) => e.id);
        expect(afterPrimary).toEqual(beforePrimary);
        for (const ex of s.exercises) {
          expect(ex.sets).toBe(ex.workSets.length);
          expect(ex.sets).toBeGreaterThanOrEqual(ex.id === 'tire_flip' ? 1 : 2);
        }
      }
    }
    expect(cap45a.rationale.join('\n')).toContain('Сессия сокращена под лимит 45 мин (движок)');
    expect((cap45a.buildWarnings || []).join('\n')).toContain('Сессия сокращена под лимит 45 мин (движок)');
    expect(cap45a.weeksData.reduce((a, w) => a + (w.totalSets || 0), 0)).toBeLessThan(
      baseSets.reduce((a, b) => a + b, 0),
    );
    // totalSets/totalTonnage недели пересчитаны по фактическим сетам.
    for (const w of cap45a.weeksData) {
      const sumSets = w.sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);
      const sumTon = w.sessions.reduce(
        (a, s) => a + s.exercises.reduce((x, e) => x + e.workSets.reduce((y, ws) => y + ws.weight * ws.reps, 0), 0),
        0,
      );
      expect(w.totalSets).toBe(sumSets);
      expect(w.totalTonnage).toBeCloseTo(sumTon, 6);
    }

    // cap 30 ниже минимума 2 primary (34 мин): ниже минимума не режем, честное предупреждение.
    const cap30 = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM }, sessionDurationCapMin: 30 });
    const s30 = cap30.weeksData[0].sessions[0];
    expect(s30.exercises.filter((e) => e.role === 'primary').length).toBe(2);
    expect(s30.durationMin).toBe(34);
    expect(cap30.buildWarnings?.join('\n') || '').toContain('минимум 34 мин');
    expect(cap30.buildWarnings?.join('\n') || '').toContain('Сессия сокращена под лимит 30 мин (движок)');
    for (const s of cap30.weeksData.flatMap((w) => w.sessions)) {
      for (const e of s.exercises) expect(e.sets).toBe(e.workSets.length);
    }
  });

  it('без cap (undefined / cap >= оценки) план не меняется', () => {
    const base = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const undef = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM }, sessionDurationCapMin: undefined });
    const exact = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM }, sessionDurationCapMin: 58 });
    expect(JSON.stringify(undef.weeksData)).toBe(JSON.stringify(base.weeksData));
    expect(JSON.stringify(undef.rationale)).toBe(JSON.stringify(base.rationale));
    expect(JSON.stringify(exact.weeksData)).toBe(JSON.stringify(base.weeksData));
    expect(exact.buildWarnings || []).not.toContain('Сессия сокращена под лимит 58 мин (движок)');
  });

  it('gym profile «В поездке / минимум» → equipment [dumbbell]: пул без спецснарядов/штанг-фолбэк как раньше', () => {
    const travel = BUILTIN_GYM_PROFILES.find((p) => p.id === 'builtin_travel_min')!;
    const equipment = equipmentForGymProfile(travel);
    expect(equipment).toEqual(['dumbbell']);
    expect(hasSpecialtyEquipment(equipment)).toBe(false);
    const plan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'advanced',
      weeks: 2,
      daysPerWeek: 4,
      workMax: { ...WM },
      equipment,
    });
    const sessions = plan.weeksData.flatMap((w) => w.sessions);
    expect(sessions.length).toBeGreaterThan(0);
    for (const s of sessions) expect(s.exercises.length).toBeGreaterThan(0);
    const ids = allIds(plan);
    expect(ids).not.toContain('tire_flip');
    expect(ids).not.toContain('sled_push_sprint');
    const again = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'advanced',
      weeks: 2,
      daysPerWeek: 4,
      workMax: { ...WM },
      equipment,
    });
    expect(JSON.stringify(again.weeksData)).toBe(JSON.stringify(plan.weeksData));
  });
});

describe('TP-B-02: статусы полей (deprecated/no-op, snapshot, replace-only, influences)', () => {
  it('FIELD_STATUS перечисляет все поля списка TP-B-02/08 явно', () => {
    expect(Object.keys(FIELD_STATUS).sort()).toEqual(
      [
        'allowExotic',
        'avoidAxialLoad',
        'bodyweightCapability',
        'cardioSuggested',
        'excludedExercises',
        'favoriteExercises',
        'sessionDurationCapMin',
        'tireFixedMass',
        'useContestTaper',
        'wlCategoryKg',
      ].sort(),
    );
  });

  it('deprecated/no-op поля не меняют контент плана: useContestTaper, cardioSuggested', () => {
    const base = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    for (const field of ['useContestTaper', 'cardioSuggested'] as const) {
      const withTrue = buildStrengthSportPlan({
        ...WL_INPUT,
        workMax: { ...WM },
        [field]: true,
      } as StrengthSportInput);
      expect(contentSnapshot(withTrue), field).toEqual(contentSnapshot(base));
    }
  });

  it('snapshot/replace-only поля не меняют структуру плана: wlCategoryKg, bodyweightCapability', () => {
    const base = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const withCat = buildStrengthSportPlan({
      ...WL_INPUT,
      workMax: { ...WM },
      wlCategoryKg: 89,
      bodyweightCapability: { pullUpsStrict: 0, dipsStrict: 0 },
    } as StrengthSportInput);
    expect(JSON.stringify(withCat.weeksData)).toBe(JSON.stringify(base.weeksData));
    expect(JSON.stringify(withCat.rationale)).toBe(JSON.stringify(base.rationale));
    expect(JSON.stringify(withCat.validation)).toBe(JSON.stringify(base.validation));
    expect(withCat.inputSnapshot?.wlCategoryKg).toBe(89);
    expect(withCat.inputSnapshot?.bodyweightCapability).toEqual({ pullUpsStrict: 0, dipsStrict: 0 });
  });

  it('tireFixedMass влияет в builder (tire_flip = масса покрышки), без поля — прогрессия', () => {
    const input = {
      mode: 'strongman' as const,
      goal: 'strength' as const,
      level: 'advanced' as const,
      weeks: 2,
      daysPerWeek: 4,
      workMax: { ...WM, tire: 300 },
      equipment: ['barbell', 'other'],
      favoriteExercises: ['tire_flip'],
    };
    const fixed = buildStrengthSportPlan({ ...input, tireFixedMass: true } as StrengthSportInput);
    const prog = buildStrengthSportPlan({ ...input } as StrengthSportInput);
    const fixedTire = allExercises(fixed).filter((e) => e.id === 'tire_flip');
    const progTire = allExercises(prog).filter((e) => e.id === 'tire_flip');
    expect(fixedTire.length).toBeGreaterThan(0);
    expect(progTire.length).toBeGreaterThan(0);
    for (const e of fixedTire) {
      expect(e.weight).toBe(300);
      for (const ws of e.workSets) expect(ws.weight).toBe(300);
    }
    expect(progTire.some((e) => e.weight !== 300 || e.workSets.some((ws) => ws.weight !== 300))).toBe(true);
  });
});

describe('TP-B-05: e1RM/ПМ-подсказка advisory (журнал)', () => {
  it('skipped/event-записи не учитываются; подсказка не мутирует план/workMax; применение только явное', () => {
    const plan = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const planBefore = JSON.stringify(plan);
    const logs: any[] = [
      {
        planId: plan.id,
        week: 1,
        day: 1,
        exerciseId: 'snatch',
        setIndex: 0,
        occurrence: 0,
        targetWeightKg: 60,
        targetReps: 1,
        actualWeightKg: 84,
        actualReps: 1,
        made: true,
        skipped: false,
      },
      {
        planId: plan.id,
        week: 1,
        day: 1,
        exerciseId: 'clean_and_jerk',
        setIndex: 0,
        occurrence: 0,
        actualWeightKg: 180,
        actualReps: 1,
        made: true,
        skipped: true,
      },
      {
        planId: plan.id,
        week: 1,
        day: 1,
        exerciseId: 'yoke_walk',
        setIndex: 0,
        occurrence: 0,
        actualWeightKg: 300,
        actualReps: 1,
        actualDistanceM: 20,
        made: true,
        skipped: false,
      },
    ];
    const hint = calibrateWorkMaxFromLogs(plan, logs);
    const aliasHint = workMaxHintFromLogs(plan, logs);
    expect(aliasHint).toEqual(hint);
    expect(hint.suggestions.map((s) => s.key)).toEqual(['snatch']);
    expect(hint.suggestions[0].suggestedMaxKg).toBeGreaterThan(85);
    expect(hint.suggestions[0].basis[0].exerciseId).toBe('snatch');
    expect(JSON.stringify(plan)).toBe(planBefore); // подсказка не меняет план/workMax
    expect(plan.workMax.snatch).toBe(85);
    // Применение — только явным applyWorkMaxSuggestions (клон), исходный план не мутирован.
    const applied = applyWorkMaxSuggestions(plan, hint.suggestions);
    expect(applied.workMax.snatch).not.toBe(85);
    expect(plan.workMax.snatch).toBe(85);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(applied.buildWarningsStale).toBe(true);

    const empty = calibrateWorkMaxFromLogs(plan, []);
    expect(empty.suggestions).toEqual([]);
    expect(empty.warnings.join(' ')).toContain('журнал сессий пуст');
  });
});

describe('TP-B-11 / TP-B-12: множители в rationale, HRV-снимок, worker=sync, сезон', () => {
  it('rationale содержит фактические Recovery/Nutrition/Budget и HRV-историю из hrvReport', () => {
    const hrvHistory = [60, 60, 60, 60, 60, 60, 40];
    const without = buildStrengthSportPlan({ ...WL_INPUT, workMax: { ...WM } });
    const withHrv = buildStrengthSportPlan({
      ...WL_INPUT,
      workMax: { ...WM },
      hrvHistory,
    } as StrengthSportInput);
    const textWithout = without.rationale.join('\n');
    const textWith = withHrv.rationale.join('\n');
    expect(textWithout).toContain('Recovery ×1.00 · Nutrition ×1.00 · Budget');
    expect(textWithout).not.toContain('HRV-история');
    expect(textWith).toContain('Recovery ×0.85');
    expect(textWith).toContain('HRV-история (7 значений) → readiness ×0.85');
    expect(withHrv.weeklyBudget).toBeLessThan(without.weeklyBudget!);

    const nut = buildStrengthSportPlan({
      ...WL_INPUT,
      workMax: { ...WM },
      calorieSurplus: 400,
      proteinPerKg: 2.2,
    } as StrengthSportInput);
    expect(nut.rationale.join('\n')).toMatch(/Recovery ×1\.00 · Nutrition ×1\.21 · Budget/);
  });

  it('worker = sync байт-в-байт с hrvHistory и decisionTrace', () => {
    const input = {
      ...WL_INPUT,
      workMax: { ...WM },
      hrvHistory: [60, 60, 60, 60, 60, 60, 40],
    } as StrengthSportInput;
    const direct = buildStrengthSportPlan({ ...input, workMax: { ...WM } });
    const worker = handleStrengthSportWorkerRequest({ kind: 'build', input: { ...input, workMax: { ...WM } } }, {});
    expect(JSON.stringify(worker.plan)).toBe(JSON.stringify(direct));
    expect((worker.plan as any).decisionTrace).toEqual((direct as any).decisionTrace);
  });

  it('сезон/год детерминирован и не обещает ПЭД-влияния/доз', () => {
    const base = {
      mode: 'weightlifting' as const,
      level: 'intermediate',
      weeks: 20,
      daysPerWeek: 5,
      goal: 'strength',
    };
    const withPed = {
      ...base,
      peds: ['sample-substance'],
      pedDoses: { 'sample-substance': 500 },
      courseIntensity: 'heavy',
    } as any;
    const p1 = recommendSeasonPlan(withPed);
    const p2 = recommendSeasonPlan(withPed);
    expect(p1).toEqual(p2);
    const text = buildSeasonSummaryText(p1);
    expect(text).toContain('СЕЗОН');
    expect(text).not.toMatch(/ПЭД|pedDoses|ААС|\bмг\b|\bmg\b|бонус/i);
    expect(p1.rationale.join('\n')).not.toMatch(/ПЭД|pedDoses|ААС|\bмг\b|\bmg\b/i);
    // ПЭД-поля не входят в сигнатуру сезона.
    expect(seasonInputSignature(withPed)).toBe(seasonInputSignature(base as any));
  });

  it('source-guard: новый движок чистый (без DOM/storage/Date/random), модуль детерминирован', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/engines/strength-sport/strength-sport-exercise-selection.engine.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/Date\.now|new Date|Math\.random|localStorage|sessionStorage|document\.|window\./);
    expect(src).not.toMatch(/PMID|DOI|https?:\/\//);
  });
});
