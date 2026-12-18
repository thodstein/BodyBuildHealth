/**
 * ss-wave15-live-validation-replan.test.ts — волна 15:
 *  - живая валидация плана (checkStrengthSportPlanLive): пересчёт по текущему плану без
 *    снимка plan.validation, детерминизм, отсутствие мутаций входа, ошибки/предупреждения;
 *  - validateStrengthSportPlan возвращает живую проверку, refreshStrengthSportDerived
 *    обновляет plan.validation, план-коуч читает живые ошибки;
 *  - replanRemainder: маркер с сигнатурой содержимого недель (no-op только при той же
 *    неделе+sig), замена старых маркеров без дублей, повторная пересборка после ручной
 *    правки, derived-аудиты после пересборки, нулевые/NaN-логи не задают прожитую неделю,
 *    различие предупреждений «нет ненулевых весов» / «не изменилось после округления».
 */
import { describe, expect, it } from 'vitest';
import { checkStrengthSportPlanLive, type LivePlanValidation } from '../strength-sport-plan-validate.engine';
import { validateStrengthSportPlan, buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { replanRemainder } from '../strength-sport-replan.engine';
import { buildPlanCoach } from '../strength-sport-plan-coach.engine';
import { PCT_MIN, PCT_MAX } from '../strength-sport-load-edit.engine';
import { recomputeWeekTotals } from '../strength-sport-aggregates';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

const TINY_ID = 'ss-wave15-tiny';

function clonePlan<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function mkSet(weight: number, reps = 5, pct?: number, rir = 2): StrengthSportSet {
  const s: StrengthSportSet = { reps, rir, weight };
  if (pct !== undefined) s.pct = pct;
  return s;
}

function mkExercise(
  id: string,
  weights: number[],
  opts: { reps?: number; pct?: number; withPct?: boolean; warmups?: number[] } = {},
): StrengthSportExercise {
  const reps = opts.reps ?? 5;
  const withPct = opts.withPct ?? true;
  const pct = opts.pct ?? 80;
  const workSets = weights.map((w) => {
    const s = mkSet(w, reps);
    if (withPct) s.pct = pct;
    return s;
  });
  const warmups = opts.warmups ?? (weights.length > 0 ? [Math.max(2.5, Math.max(...weights) * 0.5)] : []);
  return {
    id,
    name: id,
    group: 'legs',
    pattern: 'squat',
    role: 'primary',
    character: 'тяж',
    sets: workSets.length,
    reps: String(reps),
    rir: 2,
    weight: weights.length ? Math.max(...weights) : 0,
    workSets,
    warmupSets: warmups.map((w) => mkSet(w, 5)),
  };
}

function tinyPlan(opts: { dirtyWeek1Totals?: boolean } = {}): StrengthSportPlan {
  const mkSession = (weekNo: number, exercises: StrengthSportExercise[]): StrengthSportSession => ({
    day: 1,
    week: weekNo,
    sessionTag: 'strength_day',
    character: 'тяж',
    exercises,
  });
  const week1: StrengthSportWeek = {
    week: 1,
    phase: 'accumulation',
    deload: false,
    taper: false,
    sessions: [
      mkSession(1, [
        mkExercise('lift', [100, 100], { pct: 80 }),
        mkExercise('body', [0], { reps: 10, pct: 0, warmups: [] }),
        mkExercise('nopct', [50], { withPct: false }),
      ]),
    ],
  };
  const mkFutureWeek = (weekNo: number): StrengthSportWeek => ({
    week: weekNo,
    phase: weekNo === 2 ? 'accumulation' : 'intensification',
    deload: false,
    taper: false,
    sessions: [
      mkSession(weekNo, [
        mkExercise('lift', [100, 100], { pct: 80 }),
        mkExercise('body', [0], { reps: 10, pct: 0, warmups: [] }),
        mkExercise('nopct', [50], { withPct: false }),
        mkExercise('futureOnly', [60], { reps: 5, pct: 80 }),
      ]),
    ],
  });
  const weeksData = [week1, mkFutureWeek(2), mkFutureWeek(3)];
  for (const wk of weeksData) recomputeWeekTotals(wk);
  if (opts.dirtyWeek1Totals) {
    weeksData[0].totalSets = 999;
    weeksData[0].totalTonnage = 777;
  }
  return {
    id: TINY_ID,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    patternId: 'test',
    weeksData,
    workMax: { snatch: 100 },
    rationale: ['исходный план'],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 3,
      daysPerWeek: 1,
      workMax: { snatch: 100 },
    },
  };
}

function mkLog(params: {
  week: number;
  exerciseId: string;
  actualWeightKg: number;
  actualReps?: number;
  setIndex?: number;
  made?: boolean;
  planId?: string;
  id?: string;
  ts?: number;
}): SSessionSetLog {
  const actualReps = params.actualReps ?? 5;
  const setIndex = params.setIndex ?? 0;
  const made = params.made ?? true;
  return {
    id: params.id ?? `log|w${params.week}|${params.exerciseId}|s${setIndex}`,
    planId: params.planId ?? TINY_ID,
    date: '2026-01-05',
    week: params.week,
    day: 1,
    sessionTag: 'strength_day',
    exerciseId: params.exerciseId,
    exerciseName: params.exerciseId,
    setIndex,
    targetWeightKg: 100,
    targetReps: 5,
    actualWeightKg: params.actualWeightKg,
    actualReps,
    missedReps: made ? 0 : Math.max(0, 5 - actualReps),
    made,
    ts: params.ts ?? 1000 + params.week * 100 + setIndex,
  };
}

function tinyLiftLogs(scale: number): SSessionSetLog[] {
  return [
    mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 100 * scale, setIndex: 0 }),
    mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 100 * scale, setIndex: 1 }),
    mkLog({ week: 1, exerciseId: 'nopct', actualWeightKg: 50 * scale, setIndex: 0 }),
  ];
}

function logsForPlanWeek(plan: StrengthSportPlan, weekNo: number, weightScale = 1): SSessionSetLog[] {
  const out: SSessionSetLog[] = [];
  let seq = 0;
  for (const wk of plan.weeksData) {
    if (Number(wk.week) !== weekNo) continue;
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        ex.workSets.forEach((ws, setIndex) => {
          const targetWeightKg = Number(ws.weight) || 0;
          const targetReps = Number(ws.reps) || 0;
          out.push({
            id: `${plan.id}|w${weekNo}|d${sess.day}|${ex.id}|s${setIndex}`,
            planId: plan.id,
            date: '2026-01-05',
            week: weekNo,
            day: sess.day,
            sessionTag: sess.sessionTag,
            exerciseId: ex.id,
            exerciseName: ex.name,
            setIndex,
            targetWeightKg,
            targetReps,
            actualWeightKg: targetWeightKg > 0 ? targetWeightKg * weightScale : targetWeightKg,
            actualReps: targetReps,
            missedReps: 0,
            made: true,
            ts: 1000 + seq,
          });
          seq += 1;
        });
      }
    }
  }
  return out;
}

const WM_FULL = {
  snatch: 80,
  cleanJerk: 100,
  clean: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 90,
  yokeWalk: 220,
  farmersWalk: 140,
  atlasStone: 110,
} as any;

describe('checkStrengthSportPlanLive: живая валидация без снимка plan.validation', () => {
  it('чистый план: ok true, errors/warnings пусты, live:true, вход не мутирован, детерминизм', () => {
    const plan = tinyPlan();
    const before = JSON.stringify(plan);
    const first = checkStrengthSportPlanLive(plan);
    const second = checkStrengthSportPlanLive(plan);
    expect(first.ok).toBe(true);
    expect(first.live).toBe(true);
    expect(first.errors).toEqual([]);
    expect(first.warnings).toEqual([]);
    expect(second).toEqual(first);
    expect(JSON.stringify(plan)).toBe(before);
    expect(first.ok).toBe(first.errors.length === 0);
  });

  it('validateStrengthSportPlan игнорирует устаревший снимок plan.validation (в обе стороны)', () => {
    const staleError = clonePlan(tinyPlan());
    staleError.validation = { ok: false, warnings: ['старое предупреждение'], errors: ['старая ошибка'] };
    const runner = validateStrengthSportPlan(staleError) as LivePlanValidation;
    expect(runner.live).toBe(true);
    expect(runner.ok).toBe(true);
    expect(runner.errors).toEqual([]);
    expect(runner.warnings).toEqual([]);
    // снимок на входе не переписан самой проверкой
    expect(staleError.validation).toEqual({
      ok: false,
      warnings: ['старое предупреждение'],
      errors: ['старая ошибка'],
    });

    const staleOk = clonePlan(tinyPlan());
    staleOk.validation = { ok: true, warnings: [], errors: [] };
    staleOk.weeksData[1].sessions[0].exercises[0].sets = 3; // workSets.length = 2
    const broken = validateStrengthSportPlan(staleOk);
    expect(broken.ok).toBe(false);
    expect(broken.errors.some((e) => e.includes('sets=3') && e.includes('workSets.length=2'))).toBe(true);
    expect(staleOk.validation).toEqual({ ok: true, warnings: [], errors: [] });
  });

  it('refreshStrengthSportDerived обновляет validation: ошибка появляется и исчезает после правки', () => {
    const plan = tinyPlan();
    plan.validation = { ok: true, warnings: [], errors: [] };
    const ex = plan.weeksData[1].sessions[0].exercises.find((e) => e.id === 'lift')!;
    (ex.workSets[0] as any).weight = Number.NaN;
    refreshStrengthSportDerived(plan);
    expect(plan.validation?.ok).toBe(false);
    expect((plan.validation as any).live).toBe(true);
    expect(plan.validation!.errors.some((e) => e.includes('вес не число'))).toBe(true);

    ex.workSets[0].weight = 100;
    refreshStrengthSportDerived(plan);
    expect(plan.validation?.ok).toBe(true);
    expect(plan.validation!.errors).toEqual([]);
  });

  it('реальные планы builder (mode×goal×days) не дают ошибок живой проверки', () => {
    for (const mode of ['weightlifting', 'strongman', 'hybrid'] as const) {
      for (const goal of ['strength', 'hypertrophy', 'technique', 'maintenance'] as const) {
        for (const daysPerWeek of [3, 5]) {
          const plan = buildStrengthSportPlan({
            mode,
            goal,
            level: 'intermediate',
            weeks: 4,
            daysPerWeek,
            workMax: { ...WM_FULL },
            equipment: ['barbell', 'other'],
            sex: 'male',
            age: 30,
            startDate: '2026-10-01',
          } as any);
          const v = checkStrengthSportPlanLive(plan);
          expect(v.ok, `${mode}/${goal}/${daysPerWeek}d errors: ${v.errors.join(' | ')}`).toBe(true);
          expect(v.errors, `${mode}/${goal}/${daysPerWeek}d: ${v.errors.join(' | ')}`).toEqual([]);
        }
      }
    }
  });

  it('планы из каталога циклов (аксессуары 15–25% ПМ): ss-sm-base-12 и ss-sm-trio-12 → ok:true, errors пуст', () => {
    for (const id of ['ss-sm-base-12', 'ss-sm-trio-12'] as const) {
      const plan = buildSSCyclePlan(
        id,
        {
          mode: 'strongman',
          goal: 'strength',
          level: 'intermediate',
          weeks: 12,
          daysPerWeek: id === 'ss-sm-trio-12' ? 3 : 4,
          workMax: { ...WM_FULL },
          equipment: ['barbell', 'other'],
          sex: 'male',
          age: 30,
          startDate: '2027-01-04',
          bodyweight: 95,
        } as any,
        { cycleMode: 'faithful' },
      );
      const v = checkStrengthSportPlanLive(plan);
      expect(v.errors, `${id}: ${v.errors.join(' | ')}`).toEqual([]);
      expect(v.ok, `${id}: ${v.errors.join(' | ')}`).toBe(true);
      // pct ниже PCT_MIN у аксессуаров — предупреждение, а не ошибка.
      expect(
        v.warnings.some((w) => w.includes('pct=') && w.includes('PCT_MIN')),
        `${id} warnings: ${v.warnings.join(' | ')}`,
      ).toBe(true);
    }
  });

  it('refreshStrengthSportDerived: placeholder-ПМ появляется/исчезает в warnings по факту workMax', () => {
    const plan = tinyPlan();
    const ex = plan.weeksData[0].sessions[0].exercises[1];
    ex.id = 'snatch';
    ex.name = 'Рывок';
    plan.workMax = {};
    refreshStrengthSportDerived(plan);
    expect(plan.usedPlaceholderWorkMax).toContain('snatch');
    expect(plan.validation?.ok).toBe(true);
    expect(
      plan.validation!.warnings.some(
        (w) => w.includes('ПМ не заданы/некорректны') && w.includes('snatch') && w.includes('60/80/100/120'),
      ),
    ).toBe(true);

    plan.workMax = { snatch: 100 };
    refreshStrengthSportDerived(plan);
    expect(plan.usedPlaceholderWorkMax).toBeUndefined();
    expect(plan.validation!.warnings.some((w) => w.includes('ПМ не заданы/некорректны'))).toBe(false);
  });
});

describe('checkStrengthSportPlanLive: errors (структурные ошибки текущего плана)', () => {
  it('weeksData отсутствует/пуст/не массив → errors, ok:false', () => {
    for (const weeksData of [undefined, [], 'bad']) {
      const plan: any = clonePlan(tinyPlan());
      plan.weeksData = weeksData;
      const v = checkStrengthSportPlanLive(plan);
      expect(v.ok).toBe(false);
      expect(v.errors.some((e) => e.includes('weeksData'))).toBe(true);
      expect(v.live).toBe(true);
    }
  });

  it('структурно битый план (null в sessions/exercises, workSets не массив/[null]) → ok:false + errors без исключения', () => {
    const cases: Array<[string, (plan: any) => void, string]> = [
      ['sessions:[null]', (p) => (p.weeksData[2].sessions = [null]), 'сессия #1 не является объектом'],
      [
        'exercises:[null]',
        (p) => (p.weeksData[2].sessions[0].exercises = [null]),
        'упражнение #1 не является объектом',
      ],
      ['workSets:{}', (p) => (p.weeksData[2].sessions[0].exercises[0].workSets = {}), 'workSets не является массивом'],
      [
        'workSets:[null]',
        (p) => (p.weeksData[2].sessions[0].exercises[0].workSets = [null]),
        'workSets[0] не является объектом',
      ],
    ];
    for (const [name, mutate, expected] of cases) {
      const plan = clonePlan(tinyPlan());
      mutate(plan);
      let v!: LivePlanValidation;
      expect(() => (v = checkStrengthSportPlanLive(plan)), name).not.toThrow();
      expect(v.ok, name).toBe(false);
      expect(
        v.errors.some((e) => e.includes(expected)),
        `${name}: ${v.errors.join(' | ')}`,
      ).toBe(true);
      // Пересчёт недельных сумм для структурно битой недели не запускается — нет ложных сверок totalSets.
      expect(
        v.warnings.some((w) => w.includes('totalSets=')),
        `${name}: ${v.warnings.join(' | ')}`,
      ).toBe(false);
    }

    // recomputeWeekTotals устойчив к тем же формам напрямую (валидные недели считаются как раньше).
    const brokenWeeks: Array<[any, number]> = [
      [{ sessions: [null] }, 0],
      [{ sessions: [{ exercises: [null] }] }, 0],
      [{ sessions: [{ exercises: [{ sets: 1, workSets: {} }] }] }, 1],
      [{ sessions: [{ exercises: [{ sets: 1, workSets: [null] }] }] }, 1],
      [null, -1],
    ];
    for (const [wk, expectedSets] of brokenWeeks) {
      expect(() => recomputeWeekTotals(wk as StrengthSportWeek)).not.toThrow();
      if (wk) {
        expect(wk.totalSets).toBe(expectedSets);
        expect(wk.totalTonnage).toBe(0);
      }
    }
  });

  it('номер недели: невалидный и дубль', () => {
    const invalid = clonePlan(tinyPlan());
    invalid.weeksData[1].week = 0;
    const v1 = checkStrengthSportPlanLive(invalid);
    expect(v1.ok).toBe(false);
    expect(v1.errors.some((e) => e.includes('некорректный номер недели'))).toBe(true);

    const dup = clonePlan(tinyPlan());
    dup.weeksData[1].week = 1;
    const v2 = checkStrengthSportPlanLive(dup);
    expect(v2.ok).toBe(false);
    expect(v2.errors.some((e) => e.includes('дубль номера недели 1'))).toBe(true);
  });

  it('пустой id упражнения и sets/workSets: нечисловые/отрицательные/несовпадение', () => {
    const emptyId = clonePlan(tinyPlan());
    emptyId.weeksData[0].sessions[0].exercises[0].id = '   ';
    const vId = checkStrengthSportPlanLive(emptyId);
    expect(vId.ok).toBe(false);
    expect(vId.errors.some((e) => e.includes('пустой id'))).toBe(true);

    const nonNumSets = clonePlan(tinyPlan());
    (nonNumSets.weeksData[0].sessions[0].exercises[0] as any).sets = '2';
    const vSets = checkStrengthSportPlanLive(nonNumSets);
    expect(vSets.ok).toBe(false);
    expect(vSets.errors.some((e) => e.includes('sets не число'))).toBe(true);

    const negSets = clonePlan(tinyPlan());
    negSets.weeksData[0].sessions[0].exercises[0].sets = -1;
    const vNeg = checkStrengthSportPlanLive(negSets);
    expect(vNeg.ok).toBe(false);
    expect(vNeg.errors.some((e) => e.includes('sets отрицательный'))).toBe(true);

    const mismatch = clonePlan(tinyPlan());
    mismatch.weeksData[0].sessions[0].exercises[0].sets = 3;
    const vMismatch = checkStrengthSportPlanLive(mismatch);
    expect(vMismatch.ok).toBe(false);
    expect(vMismatch.errors.some((e) => e.includes('sets=3') && e.includes('workSets.length=2'))).toBe(true);

    const badWs = clonePlan(tinyPlan());
    (badWs.weeksData[0].sessions[0].exercises[0] as any).workSets = 'bad';
    const vBadWs = checkStrengthSportPlanLive(badWs);
    expect(vBadWs.ok).toBe(false);
    expect(vBadWs.errors.some((e) => e.includes('workSets не является массивом'))).toBe(true);
  });

  it('workSets/упражнение: вес, повторы, RIR — нечисловые/отрицательные', () => {
    const cases: Array<[string, (plan: StrengthSportPlan) => void, string]> = [
      [
        'weight NaN',
        (p) => ((p.weeksData[0].sessions[0].exercises[0].workSets[0] as any).weight = Number.NaN),
        'вес не число',
      ],
      [
        'weight negative',
        (p) => (p.weeksData[0].sessions[0].exercises[0].workSets[0].weight = -5),
        'вес отрицательный',
      ],
      [
        'reps string',
        (p) => ((p.weeksData[0].sessions[0].exercises[0].workSets[0] as any).reps = '5'),
        'повторы не число',
      ],
      [
        'reps negative',
        (p) => (p.weeksData[0].sessions[0].exercises[0].workSets[0].reps = -1),
        'повторы отрицательные',
      ],
      [
        'rir NaN',
        (p) => ((p.weeksData[0].sessions[0].exercises[0].workSets[0] as any).rir = Number.NaN),
        'RIR не число',
      ],
      ['rir negative', (p) => (p.weeksData[0].sessions[0].exercises[0].workSets[0].rir = -1), 'RIR отрицательный'],
      [
        'ex weight non-number',
        (p) => ((p.weeksData[0].sessions[0].exercises[0] as any).weight = '100'),
        'вес упражнения не число',
      ],
      [
        'ex weight negative',
        (p) => (p.weeksData[0].sessions[0].exercises[0].weight = -1),
        'вес упражнения отрицательный',
      ],
      [
        'ex rir non-number',
        (p) => ((p.weeksData[0].sessions[0].exercises[0] as any).rir = Number.NaN),
        'RIR упражнения не число',
      ],
      ['ex reps empty', (p) => (p.weeksData[0].sessions[0].exercises[0].reps = '  '), 'reps упражнения пусто'],
    ];
    for (const [name, mutate, expected] of cases) {
      const plan = clonePlan(tinyPlan());
      mutate(plan);
      const v = checkStrengthSportPlanLive(plan);
      expect(v.ok, name).toBe(false);
      expect(
        v.errors.some((e) => e.includes(expected)),
        `${name}: ${v.errors.join(' | ')}`,
      ).toBe(true);
    }
  });

  it('pct: нечисловой/вне коридора PCT_MIN..PCT_MAX; 0 — сентинел; 0<pct<PCT_MIN в обычной неделе — warning, в тейпер/делод — тихо', () => {
    const make = (pct: any) => {
      const plan = clonePlan(tinyPlan());
      (plan.weeksData[0].sessions[0].exercises[0].workSets[0] as any).pct = pct;
      return checkStrengthSportPlanLive(plan);
    };
    expect(make('80').ok).toBe(false);
    expect(make('80').errors.some((e) => e.includes('pct не число'))).toBe(true);
    expect(make(-1).ok).toBe(false);
    expect(make(-1).errors.some((e) => e.includes(`вне коридора ${PCT_MIN}–${PCT_MAX}`))).toBe(true);
    // 0 < pct < PCT_MIN в обычной неделе — warning (аксессуары циклов 15–25% ПМ), не error.
    const belowMin = make(PCT_MIN - 1);
    expect(belowMin.ok).toBe(true);
    expect(belowMin.errors).toEqual([]);
    expect(
      belowMin.warnings.some((w) => w.includes(`pct=${PCT_MIN - 1}`) && w.includes('PCT_MIN')),
      belowMin.warnings.join(' | '),
    ).toBe(true);
    expect(make(PCT_MAX + 1).ok).toBe(false);
    expect(make(PCT_MAX + 1).errors.some((e) => e.includes(`вне коридора ${PCT_MIN}–${PCT_MAX}`))).toBe(true);
    expect(make(PCT_MIN).ok).toBe(true);
    expect(make(PCT_MAX).ok).toBe(true);
    expect(make(0).ok).toBe(true);
    expect(make(undefined).ok).toBe(true);
    // Тейпер/делод-неделя: множители тейпера могут честно опускать pct ниже PCT_MIN (builder peaking) — тихо.
    const taperPlan = clonePlan(tinyPlan());
    (taperPlan.weeksData[0] as any).taper = true;
    (taperPlan.weeksData[0].sessions[0].exercises[0].workSets[0] as any).pct = 29.4;
    const taperV = checkStrengthSportPlanLive(taperPlan);
    expect(taperV.ok).toBe(true);
    expect(taperV.warnings.some((w) => w.includes('ниже PCT_MIN'))).toBe(false);
    const deloadPlan = clonePlan(tinyPlan());
    (deloadPlan.weeksData[0] as any).deload = true;
    (deloadPlan.weeksData[0].sessions[0].exercises[0].workSets[0] as any).pct = 15;
    const deloadV = checkStrengthSportPlanLive(deloadPlan);
    expect(deloadV.ok).toBe(true);
    expect(deloadV.warnings.some((w) => w.includes('ниже PCT_MIN'))).toBe(false);
    const taperTooHigh = clonePlan(tinyPlan());
    (taperTooHigh.weeksData[0] as any).taper = true;
    (taperTooHigh.weeksData[0].sessions[0].exercises[0].workSets[0] as any).pct = PCT_MAX + 1;
    expect(checkStrengthSportPlanLive(taperTooHigh).ok).toBe(false);
  });
});

describe('checkStrengthSportPlanLive: warnings (мягкие несогласованности)', () => {
  it('plan.weeks ≠ weeksData.length, rationale не массив, пустые sessions/exercises', () => {
    const mismatch = clonePlan(tinyPlan());
    mismatch.weeks = 5;
    const v = checkStrengthSportPlanLive(mismatch);
    expect(v.ok).toBe(true);
    expect(v.warnings.some((w) => w.includes('plan.weeks=5') && w.includes('weeksData=3'))).toBe(true);

    const badRationale = clonePlan(tinyPlan());
    (badRationale as any).rationale = 'нет';
    const vr = checkStrengthSportPlanLive(badRationale);
    expect(vr.ok).toBe(true);
    expect(vr.warnings.some((w) => w.includes('rationale не является массивом'))).toBe(true);

    const emptySessions = clonePlan(tinyPlan());
    emptySessions.weeksData[2].sessions = [];
    recomputeWeekTotals(emptySessions.weeksData[2]);
    const vs = checkStrengthSportPlanLive(emptySessions);
    expect(vs.ok).toBe(true);
    expect(vs.warnings.some((w) => w.includes('нет ни одной сессии'))).toBe(true);

    const emptyExercises = clonePlan(tinyPlan());
    emptyExercises.weeksData[2].sessions[0].exercises = [];
    recomputeWeekTotals(emptyExercises.weeksData[2]);
    const ve = checkStrengthSportPlanLive(emptyExercises);
    expect(ve.ok).toBe(true);
    expect(ve.warnings.some((w) => w.includes('нет ни одного упражнения'))).toBe(true);
  });

  it('дубль exercise.id в сессии и legacy-упражнение без workSets → warnings, не errors', () => {
    const dup = clonePlan(tinyPlan());
    const sess = dup.weeksData[2].sessions[0];
    sess.exercises.push(clonePlan(sess.exercises[0]));
    recomputeWeekTotals(dup.weeksData[2]);
    const vd = checkStrengthSportPlanLive(dup);
    expect(vd.ok).toBe(true);
    expect(vd.warnings.some((w) => w.includes('упражнение lift встречается в сессии повторно'))).toBe(true);

    const legacy = clonePlan(tinyPlan());
    delete (legacy.weeksData[2].sessions[0].exercises[0] as any).workSets;
    const vl = checkStrengthSportPlanLive(legacy);
    expect(vl.ok).toBe(true);
    expect(vl.warnings.some((w) => w.includes('нет workSets (legacy-формат)'))).toBe(true);
  });

  it('bodyweight-упражнение с весом/pct > 0 → warning; 0 кг / pct 0 — чисто', () => {
    const plan = clonePlan(tinyPlan());
    const ex = plan.weeksData[2].sessions[0].exercises[3]; // futureOnly
    ex.id = 'pullup';
    ex.name = 'Подтягивания';
    ex.weight = 15;
    ex.workSets[0].weight = 15;
    ex.workSets[0].pct = 50;
    ex.warmupSets = [];
    const v = checkStrengthSportPlanLive(plan);
    expect(v.ok).toBe(true);
    expect(
      v.warnings.some((w) => w.includes('bodyweight-упражнение pullup') && w.includes('15 кг') && w.includes('50%')),
    ).toBe(true);
    expect(v.warnings.some((w) => w.includes('0 кг / pct 0'))).toBe(true);

    ex.weight = 0;
    ex.workSets[0].weight = 0;
    ex.workSets[0].pct = 0;
    const clean = checkStrengthSportPlanLive(plan);
    expect(clean.ok).toBe(true);
    expect(clean.warnings.some((w) => w.includes('bodyweight-упражнение'))).toBe(false);
  });

  it('недельные totalSets/totalTonnage расходятся с пересчётом → warnings; вход не мутируется', () => {
    const plan = tinyPlan({ dirtyWeek1Totals: true });
    const before = JSON.stringify(plan);
    const v = checkStrengthSportPlanLive(plan);
    expect(v.ok).toBe(true);
    expect(v.errors).toEqual([]);
    expect(v.warnings.some((w) => w.includes('totalSets=999') && w.includes('≠ пересчёт'))).toBe(true);
    expect(v.warnings.some((w) => w.includes('totalTonnage=777') && w.includes('≠ пересчёт'))).toBe(true);
    expect(JSON.stringify(plan)).toBe(before);
    expect(plan.weeksData[0].totalSets).toBe(999);
    expect(plan.weeksData[0].totalTonnage).toBe(777);
    // Повторный вызов детерминирован и не «починил» вход.
    expect(checkStrengthSportPlanLive(plan)).toEqual(v);
  });

  it('план-коуч и coach_validation_errors читают живую проверку (снимок игнорируется)', () => {
    const broken = clonePlan(tinyPlan());
    broken.weeksData[1].week = 1; // дубль недели — живая ошибка
    broken.validation = { ok: true, warnings: [], errors: [] };
    const report = buildPlanCoach(broken, { logs: [], checkins: [] });
    const tip = report.tips.find((t) => t.id === 'coach_validation_errors');
    expect(tip).toBeTruthy();
    expect(tip!.text).toContain('дубль номера недели 1');
    expect(tip!.source).toContain('strength-sport-plan-validate.engine.ts');

    const clean = clonePlan(tinyPlan());
    clean.validation = { ok: false, warnings: [], errors: ['устаревшая ошибка'] };
    const cleanReport = buildPlanCoach(clean, { logs: [], checkins: [] });
    expect(cleanReport.tips.some((t) => t.id === 'coach_validation_errors')).toBe(false);
  });
});

describe('replanRemainder: маркер с sig, derived-поля, прожитые недели', () => {
  it('маркер содержит [sig:<hash>]; повторный вызов с той же неделей+sig — no-op без дублей', () => {
    const plan = tinyPlan();
    const planBefore = JSON.stringify(plan);
    const logs = tinyLiftLogs(1.1);
    const logsBefore = JSON.stringify(logs);
    const first = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(first.ok).toBe(true);
    expect(first.changedWeeks).toEqual([2, 3]);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);

    // Прожитая неделя заморожена (deep-equal, но не тот же объект).
    expect(first.plan!.weeksData[0]).toEqual(plan.weeksData[0]);
    expect(first.plan!.weeksData[0]).not.toBe(plan.weeksData[0]);

    const markers = first.plan!.rationale.filter((r) => r.startsWith('Остаток пересобран по факту журнала после нед '));
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatch(/^Остаток пересобран по факту журнала после нед 1 \[sig:[0-9a-f]{8}\]:/);

    const firstSnapshot = JSON.stringify(first.plan);
    const second = replanRemainder(first.plan!, logs, { completedThroughWeek: 1 });
    expect(second.ok).toBe(true);
    expect(second.changedWeeks).toEqual([]);
    expect(second.changedExercises).toEqual([]);
    expect(second.warnings).toEqual([]);
    expect(second.note).toMatch(/уже пересобран/);
    expect(second.plan!.rationale).toEqual(first.plan!.rationale);
    expect(second.plan!.weeksData).toEqual(first.plan!.weeksData);
    expect(JSON.stringify(first.plan)).toBe(firstSnapshot);
    const markersAfter = second.plan!.rationale.filter((r) =>
      r.startsWith('Остаток пересобран по факту журнала после нед '),
    );
    expect(markersAfter).toHaveLength(1);
  });

  it('старый маркер без [sig:] не блокирует пересборку и заменяется одним актуальным', () => {
    const plan = tinyPlan();
    plan.rationale = [...plan.rationale, 'Остаток пересобран по факту журнала после нед 1: legacy-без-sig'];
    const logs = tinyLiftLogs(1.1);
    const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([2, 3]);
    expect(res.plan!.rationale.some((r) => r.includes('legacy-без-sig'))).toBe(false);
    const markers = res.plan!.rationale.filter((r) => r.startsWith('Остаток пересобран по факту журнала после нед '));
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatch(/^Остаток пересобран по факту журнала после нед 1 \[sig:[0-9a-f]{8}\]:/);
    // исходный rationale (2 строки) → legacy-маркер заменён, не добавлен вторым
    expect(res.plan!.rationale).toHaveLength(plan.rationale.length);
  });

  it('ручная правка веса после пересборки меняет sig → повторный replan снова применяет пересборку', () => {
    const plan = tinyPlan();
    const logs = tinyLiftLogs(1.1);
    const first = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(first.ok).toBe(true);
    expect(first.changedWeeks).toEqual([2, 3]);

    const edited = first.plan!;
    const markerBefore = edited.rationale.find((r) => r.startsWith('Остаток пересобран по факту журнала после нед '))!;
    const lift = edited.weeksData[1].sessions[0].exercises.find((e) => e.id === 'lift')!;
    lift.weight = 130;
    lift.workSets.forEach((ws) => (ws.weight = 130));
    lift.warmupSets?.forEach((ws) => (ws.weight = 65));
    recomputeWeekTotals(edited.weeksData[1]);
    const editedBefore = JSON.stringify(edited);

    const again = replanRemainder(edited, logs, { completedThroughWeek: 1 });
    expect(again.ok).toBe(true);
    expect(JSON.stringify(edited)).toBe(editedBefore);
    expect(again.changedWeeks).toContain(2);
    const liftAfter = again.plan!.weeksData[1].sessions[0].exercises.find((e) => e.id === 'lift')!;
    // 130 × 1.1 = 143 → округление до 2.5 кг = 142.5 (не прежние 110×1.1).
    expect(liftAfter.workSets.map((ws) => ws.weight)).toEqual([142.5, 142.5]);

    const markers = again.plan!.rationale.filter((r) => r.startsWith('Остаток пересобран по факту журнала после нед '));
    expect(markers).toHaveLength(1);
    expect(markers[0]).not.toBe(markerBefore);
    expect(markers[0]).toMatch(/^Остаток пересобран по факту журнала после нед 1 \[sig:[0-9a-f]{8}\]:/);
    expect(again.plan!.rationale).toHaveLength(edited.rationale.length);
  });

  it('другая completedThroughWeek: маркер прошлой недели не блокирует, старый заменяется', () => {
    const plan = tinyPlan();
    const first = replanRemainder(plan, tinyLiftLogs(1.1), { completedThroughWeek: 1 });
    expect(first.ok).toBe(true);
    const base = first.plan!;

    // Факт недели 2 выше плана (150 кг против 110 в плане после первой пересборки).
    const logs2: SSessionSetLog[] = [
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 0 }),
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 1 }),
      mkLog({ week: 2, exerciseId: 'lift', actualWeightKg: 150, setIndex: 0 }),
      mkLog({ week: 2, exerciseId: 'lift', actualWeightKg: 150, setIndex: 1 }),
      mkLog({ week: 1, exerciseId: 'nopct', actualWeightKg: 55, setIndex: 0 }),
    ];
    const second = replanRemainder(base, logs2, { completedThroughWeek: 2 });
    expect(second.ok).toBe(true);
    expect(second.changedWeeks).toEqual([3]);
    const markers = second.plan!.rationale.filter((r) =>
      r.startsWith('Остаток пересобран по факту журнала после нед '),
    );
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatch(/^Остаток пересобран по факту журнала после нед 2 \[sig:[0-9a-f]{8}\]:/);
    // Прожитые недели 1–2 не изменились.
    expect(second.plan!.weeksData[1]).toEqual(base.weeksData[1]);
    expect(second.plan!.weeksData[0]).toEqual(base.weeksData[0]);
  });

  it('после применения изменений derived-аудиты/прогноз/заявки/placeholder/validation обновлены', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 82,
      sex: 'male',
      workMax: { ...WM_FULL },
    } as any);
    plan.workMax = { ...WM_FULL };
    const logs = logsForPlanWeek(plan, 1, 1.1);
    expect(logs.length).toBeGreaterThan(0);

    const staleVolume: any = { weeks: [], highWeeks: [], lowWeeks: [], note: 'STALE_VOLUME', source: 'stale' };
    const staleInol: any = { weeks: [], note: 'STALE_INOL', source: 'stale' };
    const staleForecast: any = { ...(plan.forecast || {}), note: 'STALE_FORECAST', source: 'stale' };
    const staleWl: any = { ...(plan.wlMeetPlan || {}), total: -999 };
    const staleValidation = { ok: true, warnings: [], errors: ['STALE_ERROR'] };
    plan.volumeAudit = staleVolume;
    plan.inolAudit = staleInol;
    plan.forecast = staleForecast;
    plan.wlMeetPlan = staleWl;
    plan.usedPlaceholderWorkMax = ['staleKey'];
    plan.validation = staleValidation;
    const planBefore = JSON.stringify(plan);

    const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks.length).toBeGreaterThan(0);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(plan.validation).toEqual(staleValidation); // вход не мутирован

    const out = res.plan!;
    expect(out.validation).not.toBe(staleValidation);
    expect((out.validation as any).live).toBe(true);
    expect(out.validation!.ok).toBe(true);
    expect(out.validation!.errors).toEqual([]);
    expect(out.volumeAudit).not.toBe(staleVolume);
    expect(JSON.stringify(out.volumeAudit)).not.toContain('STALE_VOLUME');
    expect(out.inolAudit).not.toBe(staleInol);
    expect(JSON.stringify(out.inolAudit)).not.toContain('STALE_INOL');
    expect(out.forecast).not.toBe(staleForecast);
    expect(JSON.stringify(out.forecast)).not.toContain('STALE_FORECAST');
    expect(out.wlMeetPlan).not.toBe(staleWl);
    expect(Number(out.wlMeetPlan?.total)).toBeGreaterThan(0);
    expect(out.usedPlaceholderWorkMax).toBeUndefined();
    // Прожитая неделя 1 осталась deep-equal исходной.
    expect(out.weeksData[0]).toEqual(plan.weeksData.find((w) => w.week === 1));
  });

  it('после пересборки обновляется и mockMeet из фактических синглов mock-недели', () => {
    const plan = tinyPlan();
    plan.workMax = { snatch: 100, cleanJerk: 120 };
    const mkSingles = (id: string, weights: number[], pcts: number[]): StrengthSportExercise => ({
      id,
      name: id,
      group: 'olympic',
      pattern: 'olympic',
      role: 'primary',
      character: 'тяж',
      sets: weights.length,
      reps: '1',
      rir: 1,
      weight: Math.max(...weights),
      workSets: weights.map((w, i) => ({ weight: w, reps: 1, rir: 1, pct: pcts[i] })),
      warmupSets: [],
    });
    plan.weeksData[1].sessions[0].exercises.push(
      mkSingles('snatch', [80, 85, 90], [80, 85, 90]),
      mkSingles('clean_and_jerk', [100, 110, 120], [83, 92, 100]),
    );
    recomputeWeekTotals(plan.weeksData[1]);
    (plan as any).mockMeetWeek = 2;
    (plan as any).mockMeet = {
      strategy: 'balanced',
      week: 2,
      snatch: [1, 2, 3],
      cleanJerk: [1, 2, 3],
      total: -999,
      warnings: ['STALE_MOCK'],
      note: 'STALE_MOCK',
    };
    const res = replanRemainder(plan, tinyLiftLogs(1.1), { completedThroughWeek: 1 });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toContain(2);
    const mock = res.plan!.mockMeet!;
    expect(mock).toBeTruthy();
    expect(mock.total).toBe(210);
    expect(mock.snatch).toEqual([80, 85, 90]);
    expect(mock.cleanJerk).toEqual([100, 110, 120]);
    expect(mock.note).not.toContain('STALE_MOCK');
    expect(mock.warnings.join(' ')).not.toContain('STALE_MOCK');
    expect(res.plan!.mockMeetWeek).toBe(2);
    // derived (mockMeet/прогноз/аудиты) не трогает прожитые недели.
    expect(res.plan!.weeksData[0]).toEqual(plan.weeksData[0]);
  });

  it('frozen-недели с «грязными» totalSets/totalTonnage остаются deep-equal после derived', () => {
    const plan = tinyPlan({ dirtyWeek1Totals: true });
    const logs = tinyLiftLogs(1.1);
    const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([2, 3]);
    const frozen = res.plan!.weeksData.find((w) => w.week === 1)!;
    expect(frozen).toEqual(plan.weeksData.find((w) => w.week === 1)!);
    expect(frozen.totalSets).toBe(999);
    expect(frozen.totalTonnage).toBe(777);
  });

  it('нулевые/NaN-логи не задают прожитую неделю (авто и явная completedThroughWeek)', () => {
    // Неделя 1 — положительная нагрузка, неделя 3 — нулевой вес/повторы: прожита только 1.
    const plan = tinyPlan();
    const logs = [
      ...tinyLiftLogs(1.1),
      mkLog({ week: 3, exerciseId: 'lift', actualWeightKg: 0, actualReps: 5, setIndex: 0, id: 'zero-w3' }),
      mkLog({ week: 3, exerciseId: 'lift', actualWeightKg: 110, actualReps: 0, setIndex: 1, id: 'zero-reps-w3' }),
    ];
    const auto = replanRemainder(plan, logs);
    expect(auto.ok).toBe(true);
    expect(auto.changedWeeks).toEqual([2, 3]);
    expect(auto.plan!.rationale.some((r) => r.includes('после нед 1 [sig:'))).toBe(true);
    // Нулевой лог недели 3 не заморозил неделю 3: её веса масштабированы.
    const wk3 = auto.plan!.weeksData.find((w) => w.week === 3)!;
    const lift3 = wk3.sessions[0].exercises.find((e) => e.id === 'lift')!;
    expect(lift3.workSets.map((ws) => ws.weight)).toEqual([110, 110]);

    // Только нулевые/NaN-логи → прожитых записей нет, ok:false (и авто, и явно).
    const zeroOnly = [
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 0, actualReps: 5, setIndex: 0 }),
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: Number.NaN, actualReps: 5, setIndex: 1 }),
      mkLog({ week: 2, exerciseId: 'lift', actualWeightKg: 110, actualReps: 0, setIndex: 0 }),
    ];
    for (const res of [
      replanRemainder(plan, zeroOnly),
      replanRemainder(plan, zeroOnly, { completedThroughWeek: 1 }),
      replanRemainder(plan, zeroOnly, { completedThroughWeek: 2 }),
    ]) {
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
      expect(res.plan).toBeUndefined();
    }
  });

  it('warnings различают «нет ненулевых весов» и «не изменилось после округления до 2.5 кг»', () => {
    // Факт 101 кг при плане 100 → ×1.01, но 100×1.01=101 округляется до 100 (шаг 2.5 кг).
    const roundingPlan = tinyPlan();
    const rounding = replanRemainder(
      roundingPlan,
      [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 101, setIndex: 0 })],
      { completedThroughWeek: 1 },
    );
    expect(rounding.ok).toBe(true);
    expect(rounding.changedWeeks).toEqual([]);
    const roundingLiftWarnings = rounding.warnings.filter((w) => w.includes('lift') && w.includes('округления'));
    expect(roundingLiftWarnings).toHaveLength(1);
    expect(roundingLiftWarnings[0]).toContain('вес не изменился после округления до 2.5 кг');
    expect(rounding.warnings.some((w) => w.includes('в будущих неделях нет ненулевых весов'))).toBe(false);

    // Будущие недели без ненулевых весов у lift (все веса 0) → другой текст предупреждения.
    const noWeightPlan = tinyPlan();
    for (const wkNo of [2, 3]) {
      const wk = noWeightPlan.weeksData.find((w) => w.week === wkNo)!;
      const ex = wk.sessions[0].exercises.find((e) => e.id === 'lift')!;
      ex.weight = 0;
      ex.workSets.forEach((ws) => {
        ws.weight = 0;
        ws.pct = 0;
      });
      ex.warmupSets = [];
      recomputeWeekTotals(wk);
    }
    const noWeight = replanRemainder(
      noWeightPlan,
      [
        mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 0 }),
        mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 1 }),
      ],
      { completedThroughWeek: 1 },
    );
    expect(noWeight.ok).toBe(true);
    expect(noWeight.changedWeeks).toEqual([]);
    const noWeightLiftWarnings = noWeight.warnings.filter(
      (w) => w.includes('lift') && w.includes('в будущих неделях нет ненулевых весов'),
    );
    expect(noWeightLiftWarnings).toHaveLength(1);
    expect(noWeightLiftWarnings[0]).toContain('вес не изменён');
    expect(noWeight.warnings.some((w) => w.includes('после округления до 2.5 кг'))).toBe(false);
  });

  it('pct при масштабировании клампится: 102 ×1.15 → ≤PCT_MAX, 30 ×0.85 → ≥PCT_MIN, validation без pct-ошибок', () => {
    const setFuturePct = (plan: StrengthSportPlan, pct: number): void => {
      for (const wkNo of [2, 3]) {
        const wk = plan.weeksData.find((w) => w.week === wkNo)!;
        const lift = wk.sessions[0].exercises.find((e) => e.id === 'lift')!;
        lift.workSets.forEach((ws) => (ws.pct = pct));
      }
    };

    // Старый pct 102 × 1.15 = 117.3 → кламп к PCT_MAX (110), а не pct=117.
    const highPlan = tinyPlan();
    setFuturePct(highPlan, 102);
    const high = replanRemainder(highPlan, tinyLiftLogs(1.15), { completedThroughWeek: 1 });
    expect(high.ok).toBe(true);
    expect(high.changedWeeks).toEqual([2, 3]);
    for (const wkNo of [2, 3]) {
      const lift = high
        .plan!.weeksData.find((w) => w.week === wkNo)!
        .sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(lift.workSets.map((ws) => ws.pct)).toEqual([PCT_MAX, PCT_MAX]);
      expect(lift.workSets.every((ws) => (ws.pct ?? 0) <= PCT_MAX)).toBe(true);
      expect(lift.workSets.map((ws) => ws.weight)).toEqual([115, 115]);
    }
    expect(high.plan!.validation!.ok).toBe(true);
    expect(high.plan!.validation!.errors.filter((e) => e.includes('pct'))).toEqual([]);

    // Старый pct 30 × 0.85 = 25.5 → кламп к PCT_MIN (30), а не pct=26.
    const lowPlan = tinyPlan();
    setFuturePct(lowPlan, PCT_MIN);
    const low = replanRemainder(lowPlan, tinyLiftLogs(0.85), { completedThroughWeek: 1 });
    expect(low.ok).toBe(true);
    expect(low.changedWeeks).toEqual([2, 3]);
    for (const wkNo of [2, 3]) {
      const lift = low
        .plan!.weeksData.find((w) => w.week === wkNo)!
        .sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(lift.workSets.map((ws) => ws.pct)).toEqual([PCT_MIN, PCT_MIN]);
      expect(lift.workSets.every((ws) => (ws.pct ?? 0) >= PCT_MIN)).toBe(true);
      expect(lift.workSets.map((ws) => ws.weight)).toEqual([85, 85]);
    }
    expect(low.plan!.validation!.ok).toBe(true);
    expect(low.plan!.validation!.errors.filter((e) => e.includes('pct'))).toEqual([]);
  });

  it('после replan плана из билдера (×1.15 и ×0.85) validation не содержит pct-ошибок', () => {
    for (const scale of [1.15, 0.85]) {
      const plan = buildStrengthSportPlan({
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 6,
        daysPerWeek: 3,
        bodyweight: 82,
        sex: 'male',
        workMax: { ...WM_FULL },
      } as any);
      plan.workMax = { ...WM_FULL };
      const logs = logsForPlanWeek(plan, 1, scale);
      expect(logs.length, `scale ${scale}`).toBeGreaterThan(0);
      const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });
      expect(res.ok, `scale ${scale}`).toBe(true);
      expect(res.changedWeeks.length, `scale ${scale}`).toBeGreaterThan(0);
      const v = res.plan!.validation!;
      expect(v.ok, `scale ${scale}: ${v.errors.join(' | ')}`).toBe(true);
      expect(
        v.errors.filter((e) => e.includes('pct')),
        `scale ${scale}`,
      ).toEqual([]);
    }
  });
});
