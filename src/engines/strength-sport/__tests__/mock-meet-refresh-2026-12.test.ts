/**
 * mock-meet-refresh-2026-12.test.ts — ручная правка заявки в mock-неделе
 * должна пересобирать plan.mockMeet: карточка «Mock-старт» и отчёт не
 * показывают старые заявки (explicit-разметка и generated mock-сессия).
 */
import { describe, it, expect } from 'vitest';
import { SS_TA_COMP_12 } from '../../../data/ss-cycles/ss-ta-comp-12';
import { SS_TA_COMPLETE_12 } from '../../../data/ss-cycles/ss-ta-complete-12';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildStrengthSportReport, finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import type { StrengthSportExercise, StrengthSportPlan } from '../strength-sport.types';

const WM = {
  snatch: 80,
  cleanJerk: 100,
  backSquat: 140,
  frontSquat: 120,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
} as any;

const inputFor = (over: any = {}) =>
  ({
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 12,
    daysPerWeek: 5,
    workMax: WM,
    equipment: ['barbell', 'other'],
    ...over,
  }) as any;

// Упражнение недели с 3+ синглами (заявки mock-недели).
function singlesExercise(plan: StrengthSportPlan, weekNo: number, id: string): StrengthSportExercise {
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

function setThirdSingle(ex: StrengthSportExercise, weight: number, pct: number): void {
  const idx = singleIndexes(ex);
  const at = idx[idx.length - 1];
  ex.workSets[at] = { ...ex.workSets[at], weight, pct };
}

function buildPlan(template: typeof SS_TA_COMP_12 | typeof SS_TA_COMPLETE_12): StrengthSportPlan {
  return finalizeStrengthSportPlan(buildSSCyclePlan(template, inputFor(), { cycleMode: 'faithful' }));
}

describe('refreshStrengthSportDerived: mockMeet из mock-недели', () => {
  it('comp-12 (explicit mock нед.12): правка сингла рывка → plan.mockMeet и отчёт без старой заявки', () => {
    const plan = buildPlan(SS_TA_COMP_12);
    expect(plan.mockMeet?.week).toBe(12);
    expect(plan.mockMeetWeek).toBe(12);
    expect(plan.mockMeet!.snatch).not.toContain(77);

    const snatch = singlesExercise(plan, 12, 'snatch');
    setThirdSingle(snatch, 77, 96);

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.week).toBe(12);
    expect(plan.mockMeet!.snatch).toContain(77);
    expect(plan.mockMeet!.total).toBe(plan.mockMeet!.snatch[2] + plan.mockMeet!.cleanJerk[2]);
    expect(buildStrengthSportReport(plan)).toContain('77');
    expect(plan.rationale.join(' ')).toMatch(/карточка = план:.*77/);
  });

  it('complete-12 (generated mock нед.11): правка сингла толчка → plan.mockMeet и отчёт обновлены', () => {
    const plan = buildPlan(SS_TA_COMPLETE_12);
    expect(plan.mockMeet?.week).toBe(11);
    expect(plan.mockMeetWeek).toBe(11);
    expect(plan.mockMeet!.cleanJerk).not.toContain(88);

    const cj = singlesExercise(plan, 11, 'clean_and_jerk');
    setThirdSingle(cj, 88, 88);

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.week).toBe(11);
    expect(plan.mockMeet!.cleanJerk).toContain(88);
    expect(plan.mockMeet!.total).toBe(plan.mockMeet!.snatch[2] + plan.mockMeet!.cleanJerk[2]);
    expect(buildStrengthSportReport(plan)).toContain('88');
  });

  it('стёртый вес mock-сингла: mockMeet=null, mockMeetWeek сохранён; вес вернули — карточка вернулась', () => {
    const plan = buildPlan(SS_TA_COMP_12);
    expect(plan.mockMeetWeek).toBe(12);

    const snatch = singlesExercise(plan, 12, 'snatch');
    const at = singleIndexes(snatch)[0];
    const saved = snatch.workSets[at];
    snatch.workSets[at] = { ...saved, weight: 0, pct: 0 };

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetWeek).toBe(12);

    snatch.workSets[at] = { ...saved, weight: 77, pct: 96 };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.snatch).toContain(77);
    expect(plan.mockMeetWeek).toBe(12);
  });

  it('старый сохранённый план: mockMeetWeek бэкфиллится из mockMeet.week и переживает null', () => {
    const plan = buildPlan(SS_TA_COMP_12);
    plan.mockMeetWeek = undefined; // как у плана до 2026-12
    expect(plan.mockMeet?.week).toBe(12);

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeetWeek).toBe(12);

    const snatch = singlesExercise(plan, 12, 'snatch');
    const at = singleIndexes(snatch)[0];
    const saved = snatch.workSets[at];
    snatch.workSets[at] = { ...saved, weight: 0, pct: 0 };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetWeek).toBe(12);

    snatch.workSets[at] = { ...saved, weight: 77, pct: 96 };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.snatch).toContain(77);
  });

  it('complete-12 generated: после null→restore разминка и warnings возвращаются', () => {
    const plan = buildPlan(SS_TA_COMPLETE_12);
    const before = plan.mockMeet!;
    const warmup = before.snatchWarmup!.map((w) => ({ ...w }));
    const warnings = [...before.warnings];

    const cj = singlesExercise(plan, 11, 'clean_and_jerk');
    const at = singleIndexes(cj)[0];
    const saved = cj.workSets[at];
    cj.workSets[at] = { ...saved, weight: 0, pct: 0 };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet ?? null).toBeNull();

    cj.workSets[at] = { ...saved };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBeTruthy();
    expect(plan.mockMeet!.snatchWarmup).toEqual(warmup);
    expect(plan.mockMeet!.warnings).toEqual(warnings);
  });

  it('complete-12 generated: refresh сохраняет разминку и IWF-warnings', () => {
    const plan = buildPlan(SS_TA_COMPLETE_12);
    const before = plan.mockMeet!;
    expect(before.snatchWarmup?.length).toBeGreaterThan(0);
    expect(before.cleanJerkWarmup?.length).toBeGreaterThan(0);
    const snatchWarmup = before.snatchWarmup!.map((w) => ({ ...w }));
    const cleanJerkWarmup = before.cleanJerkWarmup!.map((w) => ({ ...w }));
    const warnings = [...before.warnings];

    setThirdSingle(singlesExercise(plan, 11, 'clean_and_jerk'), 101, 101);
    refreshStrengthSportDerived(plan);

    expect(plan.mockMeet!.snatchWarmup).toEqual(snatchWarmup);
    expect(plan.mockMeet!.cleanJerkWarmup).toEqual(cleanJerkWarmup);
    expect(plan.mockMeet!.warnings).toEqual(warnings);
    expect(plan.mockMeet!.note).toMatch(/фактических синглов недели 11/);
    expect(plan.mockMeet!.note).not.toMatch(/явной разметки/);
  });

  it('warnings пересчитываются из новых попыток, а не переносятся', () => {
    const plan = buildPlan(SS_TA_COMP_12);
    const snatch = singlesExercise(plan, 12, 'snatch');
    const idx = singleIndexes(snatch);
    const saved = snatch.workSets[idx[2]];
    snatch.workSets[idx[2]] = { ...saved, weight: 1, pct: 1 };

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet!.warnings.join(' ')).toMatch(/ниже предыдущей/);

    snatch.workSets[idx[2]] = { ...saved };
    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet!.warnings.join(' ')).not.toMatch(/ниже предыдущей/);
  });

  it('без mockMeet и mockMeetWeek refresh не падает и не создаёт mockMeet', () => {
    const plan = buildPlan(SS_TA_COMPLETE_12);
    plan.mockMeet = null;
    plan.mockMeetWeek = undefined;

    expect(() => refreshStrengthSportDerived(plan)).not.toThrow();
    expect(plan.mockMeet ?? null).toBeNull();
  });

  it('mockMeet без недели (fallback по ПМ) правкой недели не пересобирается', () => {
    const plan = buildPlan(SS_TA_COMPLETE_12);
    const fallback = { ...plan.mockMeet!, week: undefined };
    plan.mockMeet = fallback;
    plan.mockMeetWeek = undefined;
    const snatch = singlesExercise(plan, 12, 'snatch');
    setThirdSingle(snatch, 77, 96);

    refreshStrengthSportDerived(plan);
    expect(plan.mockMeet).toBe(fallback);
    expect(plan.mockMeet!.week).toBeUndefined();
  });
});
