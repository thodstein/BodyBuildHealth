/**
 * ss-wave19-add-meta.test.ts — волна 19 (ТА/стронг, движок):
 *  - B-10: мета вне SS_EX_META подставляется из существующих справочников
 *    (EXERCISE_CATALOG_FULL/EXERCISE_ALIAS_MAP через getExerciseMeta), иначе —
 *    честный generic 'unknown'; все listInstructionIds() резолвятся в не-generic
 *    мету (why-происхождение id добавляется не как pattern 'unknown');
 *  - B-10: warning при весе 0 разделён: нет реального ПМ → «ПМ не задан — задай
 *    вес вручную»; реальный ПМ есть, но resolveStrengthSportWeight дал 0 →
 *    «Вес не рассчитан по ПМ — задай вес вручную»;
 *  - totals/validation/derived корректны, вход не мутируется.
 */
import { describe, expect, it } from 'vitest';
import { addExerciseToSession, type PlanEditResult } from '../strength-sport-plan-edit.engine';
import {
  SS_EX_META,
  basePmFallbackKey,
  getExerciseMeta,
  resolveStrengthSportWeight,
} from '../strength-sport-pool.engine';
import { listInstructionIds } from '../strength-sport-exercise-instructions.engine';
import { validateStrengthSportPlan } from '../strength-sport-builder.engine';
import { pctForSS } from '../strength-sport-loading';
import { getExerciseByIdFull } from '../../../core/exercise-catalog';
import { EXERCISE_ALIAS_MAP } from '../../../data/lms-cycles/exercise-alias-map';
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

function mkSession(weekNo: number, day: number, exercises: StrengthSportExercise[]): StrengthSportSession {
  return {
    day,
    week: weekNo,
    sessionTag: day === 1 ? 'snatch_day' : 'strength_day',
    character: 'тяж',
    exercises,
  };
}

function makePlan(): StrengthSportPlan {
  const clean = (): StrengthSportExercise =>
    mkEx('clean', 'Взятие на грудь', [mkSet(60, 5, 2, { pct: 50 })], {
      group: 'back',
      pattern: 'hinge',
      role: 'accessory',
      character: 'памп',
      reps: '5',
    });
  const week1: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    sessions: [
      mkSession(1, 1, [
        mkEx('back_squat', 'Присед со штангой', [mkSet(120, 3, 2, { pct: 80 })], { isCompetitionLift: true }),
        clean(),
      ]),
      mkSession(1, 2, [mkEx('front_squat', 'Фронтальный присед', [mkSet(90, 3, 2, { pct: 75 })])]),
    ],
  };
  const workMax = {
    snatch: 100,
    cleanJerk: 120,
    backSquat: 150,
    frontSquat: 125,
    deadlift: 190,
    overheadPress: 70,
  };
  return {
    id: 'p-w19-add-meta',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 1,
    patternId: 'test',
    weeksData: [week1],
    workMax: JSON.parse(JSON.stringify(workMax)),
    rationale: ['исходный план'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 1,
      daysPerWeek: 2,
      workMax: JSON.parse(JSON.stringify(workMax)),
    },
  } as StrengthSportPlan;
}

function expectOk(res: PlanEditResult): StrengthSportPlan {
  expect(res.ok, res.error).toBe(true);
  expect(res.error).toBeUndefined();
  expect(res.plan).toBeTruthy();
  return res.plan as StrengthSportPlan;
}

function weekSets(week: StrengthSportWeek): number {
  let sum = 0;
  for (const s of week.sessions || []) {
    for (const e of s.exercises || []) sum += Math.max(0, Number(e.sets) || 0);
  }
  return sum;
}

function weekTonnage(week: StrengthSportWeek): number {
  let sum = 0;
  for (const s of week.sessions || []) {
    for (const e of s.exercises || []) {
      for (const ws of e.workSets || []) {
        const w = Number(ws.weight);
        const r = Number(ws.reps);
        if (Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0) sum += w * r;
      }
    }
  }
  return sum;
}

describe('Волна 19 (B-10): мета вне SS_EX_META из существующих справочников', () => {
  it('getExerciseMeta: каталог-только id (bench_db) даёт реальные name/group/pattern/equipment, не generic', () => {
    expect(SS_EX_META['bench_db']).toBeUndefined();
    const cat = getExerciseByIdFull('bench_db');
    expect(cat).toBeTruthy();
    const meta = getExerciseMeta('bench_db');
    expect(meta).toBeTruthy();
    expect(meta!.name).toBe(cat!.name);
    expect(meta!.group).toBe(cat!.group);
    expect(meta!.pattern).not.toBe('unknown');
    expect(meta!.pattern).toBe(cat!.movementPattern || (cat as any).pattern);
    expect(meta!.equipment).toBeTruthy();
  });

  it('getExerciseMeta: алиас из EXERCISE_ALIAS_MAP резолвится в запись каталога', () => {
    expect(SS_EX_META['присед']).toBeUndefined();
    expect(EXERCISE_ALIAS_MAP['присед']).toBe('squat');
    const cat = getExerciseByIdFull('squat');
    expect(cat).toBeTruthy();
    const meta = getExerciseMeta('присед');
    expect(meta).toBeTruthy();
    expect(meta!.name).toBe(cat!.name);
    expect(meta!.group).toBe(cat!.group);
    expect(meta!.pattern).not.toBe('unknown');
  });

  it('неизвестный id вне каталога/алиасов остаётся честным generic (pattern unknown, без выдумок)', () => {
    const meta = getExerciseMeta('nope_xyz_wave19');
    expect(meta).toBeTruthy();
    expect(meta!.name).toBe('nope_xyz_wave19');
    expect(meta!.group).toBe('legs');
    expect(meta!.pattern).toBe('unknown');
    expect(meta!.equipment).toBe('barbell');
  });

  it('все listInstructionIds() резолвятся в не-generic мету (нет id без meta/каталога)', () => {
    const ids = listInstructionIds();
    expect(ids.length).toBeGreaterThan(0);
    // На текущем HEAD все 101 id уже присутствуют в SS_EX_META (волна 14 добавила 12 why-only; W1C — plate_pinch/dead_hang);
    // fallback на каталог/алиасы страхует будущие why-only id вне SS_EX_META.
    for (const id of ids) {
      const meta = getExerciseMeta(id);
      expect(meta, id).toBeTruthy();
      expect(meta!.pattern, id).not.toBe('unknown');
      expect(meta!.group, id).toBeTruthy();
      expect(String(meta!.name || '').trim().length, id).toBeGreaterThan(0);
    }
  });

  it('why-происхождение id (hammer_curl/good_morning) добавляется с реальной метой, totals/validation/derived корректны', () => {
    for (const id of ['hammer_curl', 'good_morning']) {
      const plan = makePlan();
      const before = JSON.stringify(plan);
      const meta = getExerciseMeta(id)!;
      expect(meta.pattern, id).not.toBe('unknown');
      const res = addExerciseToSession(plan, { week: 1, day: 1 }, id);
      const next = expectOk(res);
      expect(res.added, id).toBe(true);
      expect(JSON.stringify(plan), id).toBe(before);

      const ex = next.weeksData[0].sessions[0].exercises.slice(-1)[0];
      expect(ex.id, id).toBe(id);
      expect(ex.name, id).toBe(meta.name);
      expect(ex.group, id).toBe(meta.group);
      expect(ex.pattern, id).toBe(meta.pattern);
      expect(ex.pattern, id).not.toBe('unknown');

      const live = validateStrengthSportPlan(next);
      expect(live.errors, id).toEqual([]);
      expect(next.validation, id).toEqual(live);
      expect(next.weeksData[0].totalSets, id).toBe(weekSets(plan.weeksData[0]) + ex.sets);
      const expectedTonnage =
        weekTonnage(plan.weeksData[0]) +
        ex.workSets.reduce((a, ws) => a + (Number(ws.weight) > 0 ? Number(ws.weight) * Number(ws.reps) : 0), 0);
      expect(next.weeksData[0].totalTonnage, id).toBeCloseTo(expectedTonnage, 6);
    }
  });
});

describe('Волна 19 (B-10): честный warning при весе 0', () => {
  it('нет реального ПМ → «ПМ не задан — задай вес вручную» (+ ключ фолбэка)', () => {
    const plan = makePlan();
    delete (plan.workMax as any).overheadPress;
    delete (plan.inputSnapshot!.workMax as any).overheadPress;
    const before = JSON.stringify(plan);
    expect(basePmFallbackKey('ohp', plan.workMax)).toBe('overheadPress');

    const res = addExerciseToSession(plan, { week: 1, day: 2 }, 'ohp');
    const next = expectOk(res);
    const text = res.warnings.join(' ');
    expect(text).toContain('ПМ не задан — задай вес вручную');
    expect(text).toContain('overheadPress');
    expect(text).not.toContain('Вес не рассчитан по ПМ');
    expect(JSON.stringify(plan)).toBe(before);

    const ex = next.weeksData[0].sessions[1].exercises.slice(-1)[0];
    expect(ex.id).toBe('ohp');
    expect(ex.weight).toBe(0);
    expect(ex.workSets.every((s) => s.weight === 0 && s.pct === undefined)).toBe(true);
    const live = validateStrengthSportPlan(next);
    expect(live.errors).toEqual([]);
    expect(live.warnings.some((w) => w.includes('ПМ не заданы/некорректны') && w.includes('overheadPress'))).toBe(true);
    expect(next.validation).toEqual(live);
  });

  it('реальный ПМ есть, но resolveStrengthSportWeight вернул 0 → «Вес не рассчитан по ПМ — задай вес вручную»', () => {
    const plan = makePlan();
    // Крошечный, но реальный ПМ (артефакт ввода): 1 кг × 75% → округление до 2.5 кг даёт 0.
    plan.workMax = { ...(plan.workMax as any), overheadPress: 1 } as any;
    plan.inputSnapshot!.workMax = { ...(plan.inputSnapshot!.workMax as any), overheadPress: 1 } as any;
    const before = JSON.stringify(plan);
    expect(basePmFallbackKey('ohp', plan.workMax)).toBeNull();
    const weightInput: any = {
      ...(plan.inputSnapshot as any),
      weeks: plan.weeks,
      level: plan.inputSnapshot?.level ?? plan.level,
      goal: plan.inputSnapshot?.goal ?? plan.goal,
      workMax: plan.workMax,
    };
    const pctFraction = pctForSS('accumulation', 'strength', 'strength_day');
    expect(resolveStrengthSportWeight('ohp', weightInput, pctFraction, 1)).toBe(0);

    const res = addExerciseToSession(plan, { week: 1, day: 2 }, 'ohp');
    const next = expectOk(res);
    const text = res.warnings.join(' ');
    expect(text).toContain('Вес не рассчитан по ПМ — задай вес вручную');
    expect(text).not.toContain('ПМ не задан');
    expect(JSON.stringify(plan)).toBe(before);

    const ex = next.weeksData[0].sessions[1].exercises.slice(-1)[0];
    expect(ex.id).toBe('ohp');
    expect(ex.weight).toBe(0);
    expect(ex.workSets).toHaveLength(ex.sets);
    expect(ex.workSets.every((s) => s.weight === 0 && s.pct === undefined)).toBe(true);
    expect(next.weeksData[0].totalSets).toBe(weekSets(plan.weeksData[0]) + ex.sets);
    expect(next.weeksData[0].totalTonnage).toBe(weekTonnage(plan.weeksData[0]));
    const live = validateStrengthSportPlan(next);
    expect(live.errors).toEqual([]);
    // Реальный ПМ (не placeholder) — предупреждения про демо-веса нет.
    expect(live.warnings.some((w) => w.includes('overheadPress'))).toBe(false);
    expect(next.validation).toEqual(live);
  });
});
