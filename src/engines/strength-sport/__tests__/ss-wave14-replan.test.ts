/**
 * ss-wave14-replan.test.ts — пересборка остатка плана ТА/стронга по факту журнала (волна 14, P1-3).
 * Паритет с BB replan: прожитые недели не меняются, остаток масштабируется по факту e1RM
 * прожитых недель; структура/сеты/reps/rir не меняются; эвристика клампится ×0.85..×1.15.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { replanRemainder } from '../strength-sport-replan.engine';
import { PCT_MAX, PCT_MIN } from '../strength-sport-load-edit.engine';
import type { SSessionSetLog } from '../strength-sport-session-runner.engine';
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from '../strength-sport.types';

const TINY_ID = 'ss-replan-tiny';

function buildPlan(weeks = 6): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks,
    daysPerWeek: 3,
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
  });
}

interface LogGenOpts {
  skipExerciseId?: string;
  onlyExerciseId?: string;
  made?: boolean;
  planId?: string;
}

function logsForWeeks(
  plan: StrengthSportPlan,
  weekNumbers: number[],
  weightScale: number,
  opts: LogGenOpts = {},
): SSessionSetLog[] {
  const wanted = new Set(weekNumbers);
  const out: SSessionSetLog[] = [];
  let seq = 0;
  for (const wk of plan.weeksData) {
    const wkNo = Number(wk.week);
    if (!wanted.has(wkNo)) continue;
    for (let sIdx = 0; sIdx < wk.sessions.length; sIdx++) {
      const sess = wk.sessions[sIdx];
      for (const ex of sess.exercises) {
        if (opts.skipExerciseId && ex.id === opts.skipExerciseId) continue;
        if (opts.onlyExerciseId && ex.id !== opts.onlyExerciseId) continue;
        ex.workSets.forEach((ws, setIndex) => {
          const targetWeightKg = Number(ws.weight) || 0;
          const targetReps = Number(ws.reps) || 0;
          const actualWeightKg = targetWeightKg > 0 ? targetWeightKg * weightScale : targetWeightKg;
          const actualReps = targetReps;
          const made = opts.made ?? actualReps >= targetReps;
          out.push({
            id: `${plan.id}|w${wkNo}|d${sess.day}|s${sIdx}|${ex.id}|s${setIndex}`,
            planId: opts.planId ?? plan.id,
            date: '2026-01-05',
            week: wkNo,
            day: sess.day,
            sessionTag: sess.sessionTag,
            exerciseId: ex.id,
            exerciseName: ex.name,
            setIndex,
            targetWeightKg,
            targetReps,
            actualWeightKg,
            actualReps,
            missedReps: Math.max(0, targetReps - actualReps),
            made,
            ts: 1000 + seq,
          });
          seq += 1;
        });
      }
    }
  }
  return out;
}

function weekShape(wk: StrengthSportWeek) {
  return {
    week: wk.week,
    phase: wk.phase,
    volumeTag: wk.volumeTag,
    deload: wk.deload,
    taper: wk.taper,
    sessions: wk.sessions.map((s) => ({
      day: s.day,
      week: s.week,
      sessionTag: s.sessionTag,
      date: s.date,
      time: s.time,
      character: s.character,
      focus: s.focus,
      durationMin: s.durationMin,
      loadScore: s.loadScore,
      exercises: s.exercises.map((e) => ({
        id: e.id,
        name: e.name,
        group: e.group,
        pattern: e.pattern,
        role: e.role,
        character: e.character,
        sets: e.sets,
        reps: e.reps,
        rir: e.rir,
        tempo: e.tempo,
        restSeconds: e.restSeconds,
        comment: e.comment,
        isCompetitionLift: e.isCompetitionLift,
        workSets: e.workSets.map((ws) => ({
          reps: ws.reps,
          rir: ws.rir,
          tempo: ws.tempo,
          restSeconds: ws.restSeconds,
          distanceM: ws.distanceM,
          timeCapS: ws.timeCapS,
        })),
        warmupCount: Array.isArray(e.warmupSets) ? e.warmupSets.length : -1,
        warmupSets: (e.warmupSets ?? []).map((ws) => ({
          reps: ws.reps,
          rir: ws.rir,
          tempo: ws.tempo,
          restSeconds: ws.restSeconds,
        })),
      })),
    })),
  };
}

function expectedScaledWeight(w: number, factor: number): number {
  if (!(w > 0)) return w;
  return Math.max(0, Math.round((w * factor) / 2.5) * 2.5);
}

function expectedScaledPct(oldPct: number, factor: number): number {
  const low = Math.min(oldPct, PCT_MIN);
  return Math.min(PCT_MAX, Math.max(low, Math.round(oldPct * factor)));
}

function exerciseWeights(ex: StrengthSportExercise): number[] {
  const out: number[] = [];
  if (typeof ex.weight === 'number') out.push(ex.weight);
  for (const ws of ex.workSets ?? []) out.push(Number(ws.weight));
  for (const ws of ex.warmupSets ?? []) out.push(Number(ws.weight));
  return out;
}

function expectedChanges(plan: StrengthSportPlan, factorById: Map<string, number>, afterWeek: number) {
  const weeks = new Set<number>();
  const exercises = new Set<string>();
  for (const wk of plan.weeksData) {
    const wn = Number(wk.week);
    if (!(wn > afterWeek)) continue;
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        const factor = factorById.get(ex.id);
        if (factor === undefined) continue;
        const changed = exerciseWeights(ex).some(
          (w) => Number.isFinite(w) && w > 0 && expectedScaledWeight(w, factor) !== w,
        );
        if (changed) {
          weeks.add(wn);
          exercises.add(ex.id);
        }
      }
    }
  }
  return { weeks: [...weeks].sort((a, b) => a - b), exercises: [...exercises].sort() };
}

function positiveExerciseIds(plan: StrengthSportPlan, inWeeks: (weekNo: number) => boolean): Set<string> {
  const ids = new Set<string>();
  for (const wk of plan.weeksData) {
    if (!inWeeks(Number(wk.week))) continue;
    for (const sess of wk.sessions) {
      for (const ex of sess.exercises) {
        const positive =
          Number(ex.weight) > 0 || ex.workSets.some((ws) => Number(ws.weight) > 0 && Number(ws.reps) > 0);
        if (positive) ids.add(ex.id);
      }
    }
  }
  return ids;
}

function expectPlanScaledByFactors(
  original: StrengthSportPlan,
  resultPlan: StrengthSportPlan,
  throughWeek: number,
  factorById: Map<string, number>,
): void {
  expect(resultPlan.weeksData).toHaveLength(original.weeksData.length);
  for (const origWk of original.weeksData) {
    const wkNo = Number(origWk.week);
    const resWk = resultPlan.weeksData.find((w) => Number(w.week) === wkNo);
    expect(resWk).toBeDefined();
    if (wkNo <= throughWeek) {
      expect(resWk).toEqual(origWk);
      continue;
    }
    expect(weekShape(resWk!)).toEqual(weekShape(origWk));
    let manualTonnage = 0;
    for (let si = 0; si < origWk.sessions.length; si++) {
      const origSess = origWk.sessions[si];
      const resSess = resWk!.sessions[si];
      expect(resSess).toBeDefined();
      for (let ei = 0; ei < origSess.exercises.length; ei++) {
        const origEx = origSess.exercises[ei];
        const resEx = resSess.exercises[ei];
        expect(resEx).toBeDefined();
        const factor = factorById.get(origEx.id);
        if (factor === undefined) {
          expect(resEx).toEqual(origEx);
          for (const ws of resEx.workSets) manualTonnage += ws.weight * ws.reps;
          continue;
        }
        const anyWeightChanges = exerciseWeights(origEx).some(
          (w) => Number.isFinite(w) && w > 0 && expectedScaledWeight(w, factor) !== w,
        );
        if (!anyWeightChanges) {
          expect(resEx).toEqual(origEx);
          for (const ws of resEx.workSets) manualTonnage += ws.weight * ws.reps;
          continue;
        }
        expect(resEx.weight).toBe(expectedScaledWeight(Number(origEx.weight), factor));
        expect(resEx.workSets).toHaveLength(origEx.workSets.length);
        for (let wi = 0; wi < origEx.workSets.length; wi++) {
          const ow = origEx.workSets[wi];
          const rw = resEx.workSets[wi];
          expect(rw.weight).toBe(expectedScaledWeight(Number(ow.weight), factor));
          if (typeof ow.pct === 'number' && ow.pct > 0) {
            expect(rw.pct).toBe(expectedScaledPct(ow.pct, factor));
          } else {
            expect(rw.pct).toBe(ow.pct);
            expect('pct' in rw).toBe('pct' in ow);
          }
          manualTonnage += rw.weight * rw.reps;
        }
        const origWarmups = origEx.warmupSets ?? [];
        const resWarmups = resEx.warmupSets ?? [];
        expect(resWarmups).toHaveLength(origWarmups.length);
        for (let wi = 0; wi < origWarmups.length; wi++) {
          expect(resWarmups[wi].weight).toBe(expectedScaledWeight(Number(origWarmups[wi].weight), factor));
        }
      }
    }
    expect(resWk!.totalSets).toBe(origWk.totalSets);
    expect(resWk!.totalTonnage).toBe(manualTonnage);
  }
}

function mkSet(weight: number, reps = 5, pct?: number): StrengthSportSet {
  const s: StrengthSportSet = { reps, rir: 2, weight };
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

function tinyPlan(): StrengthSportPlan {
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
    // Намеренно «грязные» totals: прожитая неделя не должна пересчитываться.
    totalSets: 999,
    totalTonnage: 777,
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
    volumeTag: 'base',
    deload: false,
    taper: false,
    totalSets: 0,
    totalTonnage: 0,
    sessions: [
      mkSession(weekNo, [
        mkExercise('lift', [100, 100], { pct: 80 }),
        mkExercise('body', [0], { reps: 10, pct: 0, warmups: [] }),
        mkExercise('nopct', [50], { withPct: false }),
        mkExercise('futureOnly', [60], { reps: 5, pct: 80 }),
      ]),
    ],
  });
  return {
    id: TINY_ID,
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 3,
    patternId: 'test',
    weeksData: [week1, mkFutureWeek(2), mkFutureWeek(3)],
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

describe('replanRemainder: пересборка остатка по факту журнала (builder, ТА)', () => {
  it('факт выше плана на 10%: прожитые недели заморожены, остаток масштабирован, структура сохранена', () => {
    const plan = buildPlan(6);
    const originalSnapshot = JSON.stringify(plan);
    const livedPositive = positiveExerciseIds(plan, (w) => w >= 1 && w <= 2);
    const futurePositive = positiveExerciseIds(plan, (w) => w > 2);
    const untouchedId = Array.from(livedPositive)
      .sort()
      .find((id) => futurePositive.has(id));
    expect(untouchedId).toBeTruthy();

    const logs = logsForWeeks(plan, [1, 2], 1.1, { skipExerciseId: untouchedId });
    const logsSnapshot = JSON.stringify(logs);
    const res = replanRemainder(plan, logs, { completedThroughWeek: 2 });

    expect(res.ok).toBe(true);
    expect(res.error).toBeUndefined();
    expect(res.plan).toBeDefined();
    expect(res.plan).not.toBe(plan);
    expect(res.plan!.weeksData).not.toBe(plan.weeksData);
    expect(JSON.stringify(plan)).toBe(originalSnapshot);
    expect(JSON.stringify(logs)).toBe(logsSnapshot);

    // Прожитые недели 1–2 deep-equal оригиналу и не те же объекты.
    for (const wkNo of [1, 2]) {
      const origWk = plan.weeksData.find((w) => Number(w.week) === wkNo)!;
      const resWk = res.plan!.weeksData.find((w) => Number(w.week) === wkNo)!;
      expect(resWk).toEqual(origWk);
      expect(resWk).not.toBe(origWk);
    }

    const factorById = new Map<string, number>();
    for (const id of livedPositive) if (id !== untouchedId) factorById.set(id, 1.1);
    expectPlanScaledByFactors(plan, res.plan!, 2, factorById);

    // Упражнение без факта не изменилось ни в одной будущей неделе.
    for (const wk of res.plan!.weeksData) {
      if (Number(wk.week) <= 2) continue;
      const origWk = plan.weeksData.find((w) => Number(w.week) === Number(wk.week))!;
      for (let si = 0; si < origWk.sessions.length; si++) {
        for (let ei = 0; ei < origWk.sessions[si].exercises.length; ei++) {
          const origEx = origWk.sessions[si].exercises[ei];
          if (origEx.id === untouchedId) {
            expect(wk.sessions[si].exercises[ei]).toEqual(origEx);
          }
        }
      }
    }

    const expected = expectedChanges(plan, factorById, 2);
    expect(expected.weeks.length).toBeGreaterThan(0);
    expect(expected.exercises.length).toBeGreaterThan(0);
    expect(res.changedWeeks).toEqual(expected.weeks);
    expect(res.changedExercises).toEqual(expected.exercises);
    expect(res.changedExercises).not.toContain(untouchedId);

    const rationale = res.plan!.rationale;
    expect(rationale.slice(0, plan.rationale.length)).toEqual(plan.rationale);
    expect(rationale).toHaveLength(plan.rationale.length + 1);
    const line = rationale[rationale.length - 1];
    expect(line).toMatch(/^Остаток пересобран по факту журнала после нед 2 \[sig:[0-9a-f]{8}\]:/);
    expect(line).toContain(`изменено упражнений ${expected.exercises.length}`);
    expect(line).toContain(`недель ${expected.weeks.join(', ')}`);
    expect(line).toContain('эвристика приложения; прожитые недели не тронуты');

    expect(res.warnings.some((w) => w.includes('факт e1RM') && w.includes('vs план') && w.includes('×1.1'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('нет факта по упражнениям:') && w.includes(untouchedId!))).toBe(true);
    expect(res.note).toMatch(/эвристика/i);
  });

  it('факт ниже плана на 10%: веса остатка снижены, прожитые недели заморожены', () => {
    const plan = buildPlan(6);
    const before = JSON.stringify(plan);
    const logs = logsForWeeks(plan, [1, 2], 0.9);
    const res = replanRemainder(plan, logs, { completedThroughWeek: 2 });

    expect(res.ok).toBe(true);
    expect(JSON.stringify(plan)).toBe(before);
    const factorById = new Map<string, number>();
    for (const id of positiveExerciseIds(plan, (w) => w >= 1 && w <= 2)) factorById.set(id, 0.9);
    expectPlanScaledByFactors(plan, res.plan!, 2, factorById);
    expect(res.changedWeeks.length).toBeGreaterThan(0);

    let decreased = false;
    for (const wk of res.plan!.weeksData) {
      if (Number(wk.week) <= 2) continue;
      const origWk = plan.weeksData.find((w) => Number(w.week) === Number(wk.week))!;
      for (let si = 0; si < origWk.sessions.length; si++) {
        for (let ei = 0; ei < origWk.sessions[si].exercises.length; ei++) {
          const rex = wk.sessions[si].exercises[ei];
          const oex = origWk.sessions[si].exercises[ei];
          if (rex.weight > 0 && rex.weight < oex.weight) decreased = true;
        }
      }
    }
    expect(decreased).toBe(true);
    expect(res.warnings.some((w) => w.includes('×0.9'))).toBe(true);
  });
});

describe('replanRemainder: мелкий план — структура, pct, warmup, bodyweight, no-fact', () => {
  it('масштабирует workSets/exercise.weight/warmupSets и pct, не трогает 0/без pct/без факта, пересчитывает totals', () => {
    const plan = tinyPlan();
    const beforeSnapshot = JSON.stringify(plan);
    const logs = [
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 0 }),
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 1 }),
      mkLog({ week: 1, exerciseId: 'nopct', actualWeightKg: 55, setIndex: 0 }),
      // bodyweight-упражнение: плановый e1RM прожитых недель = 0 → пропуск, вес 0 остаётся 0.
      mkLog({ week: 1, exerciseId: 'body', actualWeightKg: 10, actualReps: 10, setIndex: 0 }),
    ];
    const logsSnapshot = JSON.stringify(logs);
    const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });

    expect(res.ok).toBe(true);
    expect(JSON.stringify(plan)).toBe(beforeSnapshot);
    expect(JSON.stringify(logs)).toBe(logsSnapshot);
    expect(res.plan).not.toBe(plan);
    expect(res.changedWeeks).toEqual([2, 3]);
    expect(res.changedExercises).toEqual(['lift', 'nopct']);

    // Прожитая неделя 1 заморожена байт-в-байт (включая «грязные» totals).
    const resW1 = res.plan!.weeksData.find((w) => w.week === 1)!;
    expect(resW1).toEqual(plan.weeksData.find((w) => w.week === 1)!);
    expect(resW1.totalTonnage).toBe(777);

    for (const wkNo of [2, 3]) {
      const origWk = plan.weeksData.find((w) => w.week === wkNo)!;
      const resWk = res.plan!.weeksData.find((w) => w.week === wkNo)!;
      expect(weekShape(resWk)).toEqual(weekShape(origWk));
      const origEx = (id: string) => origWk.sessions[0].exercises.find((e) => e.id === id)!;
      const resEx = (id: string) => resWk.sessions[0].exercises.find((e) => e.id === id)!;

      // lift: 100 → 110 (×1.1), pct 80 → 88, warmup 50 → 55, exercise.weight 100 → 110.
      expect(resEx('lift').weight).toBe(110);
      expect(resEx('lift').workSets.map((s) => s.weight)).toEqual([110, 110]);
      expect(resEx('lift').workSets.map((s) => s.pct)).toEqual([88, 88]);
      expect(resEx('lift').warmupSets?.map((s) => s.weight)).toEqual([55]);
      expect(resEx('lift').sets).toBe(2);
      expect(resEx('lift').reps).toBe(origEx('lift').reps);
      expect(resEx('lift').rir).toBe(origEx('lift').rir);

      // nopct: pct не появляется, если его не было; 50 → 55.
      expect(resEx('nopct').weight).toBe(55);
      expect(resEx('nopct').workSets[0].weight).toBe(55);
      expect('pct' in resEx('nopct').workSets[0]).toBe(false);
      expect(resEx('nopct').warmupSets?.[0].weight).toBe(27.5);

      // bodyweight/0 остаётся 0 (факт есть, но планового e1RM нет).
      expect(resEx('body')).toEqual(origEx('body'));
      expect(resEx('body').workSets[0].weight).toBe(0);
      expect(resEx('body').workSets[0].pct).toBe(0);

      // futureOnly без факта не изменён.
      expect(resEx('futureOnly')).toEqual(origEx('futureOnly'));

      // totals пересчитаны через recomputeWeekTotals (были 0/0).
      expect(resWk.totalSets).toBe(5);
      expect(resWk.totalTonnage).toBe(110 * 5 * 2 + 55 * 5 + 60 * 5);
    }

    const rationale = res.plan!.rationale;
    expect(rationale).toHaveLength(plan.rationale.length + 1);
    expect(rationale[0]).toBe('исходный план');
    expect(rationale[1]).toMatch(/после нед 1 \[sig:[0-9a-f]{8}\]:/);
    expect(rationale[1]).toContain('изменено упражнений 2');
    expect(rationale[1]).toContain('недель 2, 3');
    expect(rationale[1]).toContain('эвристика приложения; прожитые недели не тронуты');

    expect(res.warnings.some((w) => w.includes('lift') && w.includes('→ ×1.1') && w.includes('нед 2, 3'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('нет факта по упражнениям:') && w.includes('futureOnly'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('body') && w.includes('пропущено'))).toBe(true);
    expect(res.note).toMatch(/эвристика/i);
  });

  it('pct клампится в коридор: 102 ×1.15 → PCT_MAX (110), 30 ×0.85 → PCT_MIN (30), старый <PCT_MIN не поднимается', () => {
    const withFuturePct = (pct: number): StrengthSportPlan => {
      const plan = tinyPlan();
      for (const wkNo of [2, 3]) {
        const wk = plan.weeksData.find((w) => w.week === wkNo)!;
        const ex = wk.sessions[0].exercises.find((e) => e.id === 'lift')!;
        ex.workSets.forEach((ws) => (ws.pct = pct));
      }
      return plan;
    };

    const high = replanRemainder(withFuturePct(102), [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 115 })], {
      completedThroughWeek: 1,
    });
    expect(high.ok).toBe(true);
    for (const wkNo of [2, 3]) {
      const ex = high.plan!.weeksData.find((w) => w.week === wkNo)!.sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(ex.workSets.map((s) => s.pct)).toEqual([PCT_MAX, PCT_MAX]);
      expect(Math.max(...ex.workSets.map((s) => s.pct!))).toBeLessThanOrEqual(PCT_MAX);
    }

    const low = replanRemainder(withFuturePct(PCT_MIN), [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 85 })], {
      completedThroughWeek: 1,
    });
    expect(low.ok).toBe(true);
    for (const wkNo of [2, 3]) {
      const ex = low.plan!.weeksData.find((w) => w.week === wkNo)!.sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(ex.workSets.map((s) => s.pct)).toEqual([PCT_MIN, PCT_MIN]);
      expect(Math.min(...ex.workSets.map((s) => s.pct!))).toBeGreaterThanOrEqual(PCT_MIN);
    }

    // Существующий pct < PCT_MIN не поднимается до PCT_MIN при росте (аксессуары циклов).
    const accessory = replanRemainder(
      withFuturePct(20),
      [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 115 })],
      { completedThroughWeek: 1 },
    );
    expect(accessory.ok).toBe(true);
    for (const wkNo of [2, 3]) {
      const ex = accessory
        .plan!.weeksData.find((w) => w.week === wkNo)!
        .sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(ex.workSets.map((s) => s.pct)).toEqual([23, 23]); // 20 × 1.15 = 23, не 30
    }
  });

  it('факт +40% → кламп ×1.15, факт −40% → кламп ×0.85 (эвристика приложения)', () => {
    const planUp = tinyPlan();
    const up = replanRemainder(planUp, [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 140 })], {
      completedThroughWeek: 1,
    });
    expect(up.ok).toBe(true);
    expect(up.changedWeeks).toEqual([2, 3]);
    expect(up.changedExercises).toEqual(['lift']);
    for (const wkNo of [2, 3]) {
      const wk = up.plan!.weeksData.find((w) => w.week === wkNo)!;
      const ex = wk.sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(ex.weight).toBe(115); // 100 × 1.15, а не 100 × 1.4 = 140
      expect(ex.workSets.map((s) => s.weight)).toEqual([115, 115]);
      expect(ex.workSets.map((s) => s.pct)).toEqual([92, 92]);
      expect(ex.warmupSets?.map((s) => s.weight)).toEqual([57.5]);
    }
    expect(up.warnings.some((w) => w.includes('кламп эвристики 0.85..1.15') && w.includes('×1.4'))).toBe(true);

    const planDown = tinyPlan();
    const down = replanRemainder(planDown, [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 60 })], {
      completedThroughWeek: 1,
    });
    expect(down.ok).toBe(true);
    expect(down.changedWeeks).toEqual([2, 3]);
    expect(down.changedExercises).toEqual(['lift']);
    for (const wkNo of [2, 3]) {
      const wk = down.plan!.weeksData.find((w) => w.week === wkNo)!;
      const ex = wk.sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(ex.weight).toBe(85); // 100 × 0.85, а не 100 × 0.6 = 60
      expect(ex.workSets.map((s) => s.weight)).toEqual([85, 85]);
      expect(ex.workSets.map((s) => s.pct)).toEqual([68, 68]);
      expect(ex.warmupSets?.map((s) => s.weight)).toEqual([42.5]);
    }
    expect(down.warnings.some((w) => w.includes('кламп эвристики 0.85..1.15') && w.includes('×0.6'))).toBe(true);
  });

  it('factor ≈ 1 (±0.005) → изменений нет: клон без правок rationale', () => {
    const plan = tinyPlan();
    const before = JSON.stringify(plan);
    // 100.4 / 100 = 1.004 — в пределах ±0.005.
    const logs = [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 100.4 })];
    const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });

    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([]);
    expect(res.changedExercises).toEqual([]);
    expect(res.plan).toBeDefined();
    expect(res.plan).not.toBe(plan);
    expect(res.plan!.weeksData).toEqual(plan.weeksData);
    expect(res.plan!.rationale).toEqual(plan.rationale);
    expect(res.plan!.rationale).toHaveLength(plan.rationale.length);
    expect(JSON.stringify(plan)).toBe(before);
    expect(res.warnings.some((w) => w.includes('вес оставлен без изменений'))).toBe(true);
    expect(res.note).toMatch(/эвристика/i);

    // Повторный вызов на неизменённом клоне — тоже без изменений.
    const again = replanRemainder(res.plan!, logs, { completedThroughWeek: 1 });
    expect(again.ok).toBe(true);
    expect(again.changedWeeks).toEqual([]);
    expect(again.plan!.weeksData).toEqual(plan.weeksData);
  });

  it('повторный вызов на результат с той же completedThroughWeek — no-op без двойного масштабирования', () => {
    const plan = tinyPlan();
    const logs = [
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 0 }),
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 1 }),
      mkLog({ week: 1, exerciseId: 'nopct', actualWeightKg: 55, setIndex: 0 }),
    ];
    const first = replanRemainder(plan, logs, { completedThroughWeek: 1 });
    expect(first.ok).toBe(true);
    expect(first.changedWeeks).toEqual([2, 3]);
    const firstSnapshot = JSON.stringify(first.plan);

    const second = replanRemainder(first.plan!, logs, { completedThroughWeek: 1 });
    expect(second.ok).toBe(true);
    expect(second.error).toBeUndefined();
    expect(second.changedWeeks).toEqual([]);
    expect(second.changedExercises).toEqual([]);
    expect(second.plan).not.toBe(first.plan);
    expect(second.plan!.weeksData).toEqual(first.plan!.weeksData);
    expect(second.plan!.rationale).toEqual(first.plan!.rationale);
    expect(JSON.stringify(first.plan)).toBe(firstSnapshot);
    expect(second.note).toMatch(/уже пересобран/i);
    // Вес остатка остался 110, а не 121 (нет двойного ×1.1).
    const wk2ex = second.plan!.weeksData.find((w) => w.week === 2)!.sessions[0].exercises.find((e) => e.id === 'lift')!;
    expect(wk2ex.workSets.map((s) => s.weight)).toEqual([110, 110]);
  });

  it('completedThroughWeek не задан → берётся максимальная прожитая неделя плана по журналу', () => {
    const plan = tinyPlan();
    // Неделя 1: факт 110; неделя 2: факт ровно плановый 100 → max прожитая = 2, недели 1–2 заморожены.
    const logs = [
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 0 }),
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 1 }),
      mkLog({ week: 2, exerciseId: 'lift', actualWeightKg: 100, setIndex: 0 }),
      mkLog({ week: 2, exerciseId: 'lift', actualWeightKg: 100, setIndex: 1 }),
    ];
    const derived = replanRemainder(plan, logs);
    const explicit = replanRemainder(plan, logs, { completedThroughWeek: 2 });
    expect(derived.ok).toBe(true);
    expect(explicit.ok).toBe(true);
    expect(derived.changedWeeks).toEqual([3]);
    expect(explicit.changedWeeks).toEqual([3]);
    expect(derived.plan!.weeksData).toEqual(explicit.plan!.weeksData);
    expect(derived.plan!.rationale).toEqual(explicit.plan!.rationale);
    expect(derived.plan!.weeksData.find((w) => w.week === 2)).toEqual(plan.weeksData.find((w) => w.week === 2));
    const wk3ex = derived
      .plan!.weeksData.find((w) => w.week === 3)!
      .sessions[0].exercises.find((e) => e.id === 'lift')!;
    expect(wk3ex.workSets.map((s) => s.weight)).toEqual([110, 110]);
  });

  it('completedThroughWeek > plan.weeks клампится: будущих недель нет → ок без изменений', () => {
    const plan = tinyPlan();
    const logs = [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110 })];
    const res = replanRemainder(plan, logs, { completedThroughWeek: 99 });
    expect(res.ok).toBe(true);
    expect(res.changedWeeks).toEqual([]);
    expect(res.changedExercises).toEqual([]);
    expect(res.plan).not.toBe(plan);
    expect(res.plan!.weeksData).toEqual(plan.weeksData);
    expect(res.plan!.rationale).toEqual(plan.rationale);
    expect(res.note).toMatch(/эвристика/i);
  });
});

describe('replanRemainder: канонический журнал (дедуп слота, ревью P2)', () => {
  it('дубль слота: старый ошибочный высокий вес (меньший ts, раньше в массиве) не завышает коэффициент', () => {
    const plan = tinyPlan();
    const planBefore = JSON.stringify(plan);
    const logs = [
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 150, setIndex: 0, id: 'old-wrong', ts: 1000 }),
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 0, id: 'new-correct', ts: 5000 }),
      mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, setIndex: 1, id: 'set-1', ts: 1500 }),
    ];
    const logsBefore = JSON.stringify(logs);
    const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });

    expect(res.ok).toBe(true);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
    expect(res.changedWeeks).toEqual([2, 3]);
    expect(res.changedExercises).toEqual(['lift']);

    for (const wkNo of [2, 3]) {
      const ex = res.plan!.weeksData.find((w) => w.week === wkNo)!.sessions[0].exercises.find((e) => e.id === 'lift')!;
      // Каноническая запись — newer 110×5 → ×1.1 (110/100); старый 150 дал бы ×1.5 → кламп 1.15 (115).
      expect(ex.weight).toBe(110);
      expect(ex.workSets.map((s) => s.weight)).toEqual([110, 110]);
      expect(ex.workSets.map((s) => s.pct)).toEqual([88, 88]);
      expect(ex.warmupSets?.map((s) => s.weight)).toEqual([55]);
    }
    expect(res.warnings.some((w) => w.includes('lift') && w.includes('→ ×1.1') && !w.includes('кламп'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('кламп эвристики'))).toBe(false);
  });

  it('дубль с невалидной нагрузкой (NaN/0) не перебивает валидную запись того же слота', () => {
    const invalidVariants: Array<{ name: string; override: Partial<SSessionSetLog> }> = [
      { name: 'NaN-вес', override: { actualWeightKg: NaN, actualReps: 5, ts: 9000, id: 'invalid' } },
      { name: 'NaN-повторы', override: { actualWeightKg: 110, actualReps: NaN, ts: 9000, id: 'invalid' } },
      { name: 'нулевой вес', override: { actualWeightKg: 0, actualReps: 5, ts: 9000, id: 'invalid' } },
      { name: 'нулевые повторы', override: { actualWeightKg: 110, actualReps: 0, ts: 9000, id: 'invalid' } },
    ];
    for (const variant of invalidVariants) {
      const plan = tinyPlan();
      const valid = mkLog({
        week: 1,
        exerciseId: 'lift',
        actualWeightKg: 110,
        actualReps: 5,
        setIndex: 0,
        id: 'valid',
        ts: 1000,
      });
      const invalid: SSessionSetLog = {
        ...mkLog({
          week: 1,
          exerciseId: 'lift',
          actualWeightKg: 110,
          actualReps: 5,
          setIndex: 0,
          id: 'invalid',
          ts: 1000,
        }),
        ...variant.override,
      };
      const logs = [valid, invalid];
      const planBefore = JSON.stringify(plan);
      const logsBefore = JSON.stringify(logs);
      const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });

      expect(res.ok, variant.name).toBe(true);
      expect(JSON.stringify(plan), variant.name).toBe(planBefore);
      expect(JSON.stringify(logs), variant.name).toBe(logsBefore);
      expect(res.changedWeeks, variant.name).toEqual([2, 3]);
      expect(res.changedExercises, variant.name).toEqual(['lift']);
      const ex = res.plan!.weeksData.find((w) => w.week === 2)!.sessions[0].exercises.find((e) => e.id === 'lift')!;
      expect(ex.weight, variant.name).toBe(110);
      expect(
        ex.workSets.map((s) => s.weight),
        variant.name,
      ).toEqual([110, 110]);
      expect(
        ex.workSets.map((s) => s.pct),
        variant.name,
      ).toEqual([88, 88]);
    }
  });
});

describe('replanRemainder: ошибки входа и неизменность входа', () => {
  const errorCases: Array<[string, () => ReturnType<typeof replanRemainder>]> = [
    [
      'plan null',
      () =>
        replanRemainder(null, [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 100 })], {
          completedThroughWeek: 1,
        }),
    ],
    ['plan undefined', () => replanRemainder(undefined, [], { completedThroughWeek: 1 })],
    [
      'plan без weeksData',
      () => replanRemainder({ ...tinyPlan(), weeksData: undefined } as any, [], { completedThroughWeek: 1 }),
    ],
    [
      'plan с пустым weeksData',
      () => replanRemainder({ ...tinyPlan(), weeksData: [] } as any, [], { completedThroughWeek: 1 }),
    ],
  ];

  it('plan null/без weeksData → ok:false + error, поля результата пустые', () => {
    for (const [, run] of errorCases) {
      const res = run();
      expect(res.ok).toBe(false);
      expect(typeof res.error).toBe('string');
      expect(res.error!.length).toBeGreaterThan(0);
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
      expect(res.changedExercises).toEqual([]);
      expect(res.warnings).toEqual([]);
    }
  });

  it('completedThroughWeek ≤0 / нецелое / NaN/Infinity → ok:false + error, вход не мутирован', () => {
    const plan = tinyPlan();
    const logs = [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110 })];
    const planBefore = JSON.stringify(plan);
    const logsBefore = JSON.stringify(logs);
    for (const ctw of [0, -1, 1.5, NaN, Infinity, -Infinity]) {
      const res = replanRemainder(plan, logs, { completedThroughWeek: ctw });
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
    }
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(logs)).toBe(logsBefore);
  });

  it('нет журнала / нет валидных записей по плану в прожитых неделях → ok:false + error', () => {
    const plan = tinyPlan();
    const planBefore = JSON.stringify(plan);
    const cases: Array<Array<Partial<SSessionSetLog>>> = [
      [],
      [mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110, planId: 'other-plan' })],
      // запись только в будущей неделе (не прожита)
      [mkLog({ week: 2, exerciseId: 'lift', actualWeightKg: 110 })],
      // запись в несуществующей неделе плана
      [mkLog({ week: 99, exerciseId: 'lift', actualWeightKg: 110 })],
      // невалидная нагрузка (NaN)
      [
        {
          ...mkLog({ week: 1, exerciseId: 'lift', actualWeightKg: 110 }),
          actualWeightKg: NaN,
        },
      ],
    ];
    for (const logs of cases) {
      const res = replanRemainder(plan, logs, { completedThroughWeek: 1 });
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
      expect(res.plan).toBeUndefined();
      expect(res.changedWeeks).toEqual([]);
      expect(res.changedExercises).toEqual([]);
    }
    // Без completedThroughWeek и без журнала/без записей плана — тоже ошибка.
    for (const logs of [[], cases[1]] as Array<Array<Partial<SSessionSetLog>>>) {
      const res = replanRemainder(plan, logs);
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
    }
    expect(JSON.stringify(plan)).toBe(planBefore);
  });

  it('logs null/undefined трактуется как пустой журнал → ok:false', () => {
    const plan = tinyPlan();
    expect(replanRemainder(plan, null, { completedThroughWeek: 1 }).ok).toBe(false);
    expect(replanRemainder(plan, undefined, { completedThroughWeek: 1 }).ok).toBe(false);
  });
});
