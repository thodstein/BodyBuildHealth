/**
 * ss-wave17-engine-fixes.test.ts — волна 17, движковые фиксы ТА/стронг:
 *  - P2-1: проекционные mockMeet/strongmanMock пересобираются после смены ПМ;
 *  - P2-3: пустой buildWarnings: [] не отключает fallback на validation.warnings;
 *  - P3-8: единая политика planned sets/тоннажа (recomputeWeekTotals ↔ buildWeekProgress ↔ log-progress);
 *  - P3-9: текстовая строка планового лифта без факта показывает план/тоннаж/adherence.
 */
import { describe, expect, it } from 'vitest';
import { SS_TA_COMPLETE_12 } from '../../../data/ss-cycles/ss-ta-complete-12';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { refreshStrengthSportDerived } from '../strength-sport-derived.engine';
import { applyMesocycleProgression } from '../strength-sport-mesocycle';
import { recomputeWeekTotals } from '../strength-sport-aggregates';
import {
  buildWeekProgress,
  plannedSetsForExerciseSS,
  plannedTonnageForExerciseSS,
} from '../strength-sport-plan-history.engine';
import { buildLogProgress, formatLogProgressText } from '../strength-sport-log-progress.engine';
import { buildMockMeet } from '../strength-sport-ta-mock.engine';
import { buildStrongmanMock } from '../strength-sport-sm-mock.engine';
import type { StrengthSportPlan, StrengthSportWeek } from '../strength-sport.types';

const TA_WM = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
};

const SM_WM = {
  logPress: 100,
  overheadPress: 70,
  deadlift: 250,
  axleDeadlift: 260,
  yokeWalk: 300,
  farmersWalk: 140,
  atlasStone: 150,
  circusDbPress: 60,
};

function gatePlan(over: Record<string, any> = {}): StrengthSportPlan {
  return {
    id: 'p-gate-w17',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    patternId: 'test',
    weeksData: [],
    workMax: { snatch: 100, backSquat: 150 },
    rationale: [],
    ...over,
  } as any;
}

function logPlan(weeksData: any[]): StrengthSportPlan {
  return {
    id: 'p-w17-log',
    mode: 'weightlifting',
    goal: 'strength',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'test',
    weeksData,
    workMax: { snatch: 100, cleanJerk: 120 },
    rationale: [],
    inputSnapshot: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: weeksData.length,
      daysPerWeek: 1,
    },
  } as any;
}

describe('P2-1: проекционные mock-карточки пересобираются после смены ПМ', () => {
  it('strongmanMock без недели: новый workMax → новые веса/попытки, заметка сохранена', () => {
    const plan = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 4,
      workMax: { ...SM_WM },
      competitionDate: '2027-01-15',
      equipment: ['barbell', 'other'],
    } as any);
    const before = plan.strongmanMock!;
    expect(before).toBeTruthy();
    expect(before.events.length).toBeGreaterThan(0);
    expect(before.week).toBeUndefined();
    const noteBefore = before.note;
    const eventIds = before.events.map((e) => e.id);
    const weeksBefore = JSON.stringify(plan.weeksData);

    const newWm: Record<string, number> = {};
    for (const [k, v] of Object.entries(plan.workMax)) {
      if (typeof v === 'number' && v > 0) newWm[k] = v * 1.2;
    }
    plan.workMax = { ...plan.workMax, ...newWm };
    const workMaxBefore = JSON.stringify(plan.workMax);
    refreshStrengthSportDerived(plan);

    const after = plan.strongmanMock!;
    expect(after).toBeTruthy();
    expect(after.week).toBeUndefined();
    const expected = buildStrongmanMock(plan.workMax, eventIds, before.strategy)!;
    expect(after.events).toEqual(expected.events);
    expect(after.totalLoadKg).toBe(expected.totalLoadKg);
    expect(after.totalLoadKg).toBeGreaterThan(before.totalLoadKg);
    expect(after.note).toBe(noteBefore);
    // Вход (недели/workMax) не мутирован.
    expect(JSON.stringify(plan.weeksData)).toBe(weeksBefore);
    expect(JSON.stringify(plan.workMax)).toBe(workMaxBefore);
  });

  it('mockMeet без недели: новый workMax → карточка совпадает с buildMockMeet от нового ПМ', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 4,
      workMax: { ...TA_WM },
      competitionDate: '2026-12-20',
      startDate: '2026-10-25',
      equipment: ['barbell', 'other'],
    } as any);
    const before = plan.mockMeet!;
    expect(before).toBeTruthy();
    expect(before.week).toBeUndefined();
    const noteBefore = before.note;
    const weeksBefore = JSON.stringify(plan.weeksData);

    plan.workMax = { ...plan.workMax, snatch: 100, cleanJerk: 125 };
    refreshStrengthSportDerived(plan);

    const expected = buildMockMeet(plan.workMax, before.strategy, plan.inputSnapshot?.entryTotalKg)!;
    const after = plan.mockMeet!;
    expect(after).toBeTruthy();
    expect(after.week).toBeUndefined();
    expect(after.snatch).toEqual(expected.snatch);
    expect(after.cleanJerk).toEqual(expected.cleanJerk);
    expect(after.total).toBe(expected.total);
    expect(after.snatch[0]).toBeGreaterThan(before.snatch[0]);
    expect(after.note).toBe(noteBefore);
    expect(JSON.stringify(plan.weeksData)).toBe(weeksBefore);
  });

  it('проекция без нужных ПМ: refresh не падает и честно гасит карточку (stale весов не остаётся)', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 4,
      workMax: { ...TA_WM },
      competitionDate: '2026-12-20',
      startDate: '2026-10-25',
      equipment: ['barbell', 'other'],
    } as any);
    expect(plan.mockMeet).toBeTruthy();
    plan.rationale.push('чужой rationale');
    plan.mockMeetWarnings = ['STALE_MOCK_WARN'];
    plan.workMax = { snatch: 0, cleanJerk: 0 } as any;
    expect(() => refreshStrengthSportDerived(plan)).not.toThrow();
    // Волна 18: проекционная карточка гаснет, stale warnings/rationale убраны.
    expect(plan.mockMeet ?? null).toBeNull();
    expect(plan.mockMeetWarnings).toBeUndefined();
    expect(plan.rationale.some((r) => r.startsWith('🏁 Mock-старт к '))).toBe(false);
    expect(plan.rationale).toContain('чужой rationale');
  });

  it('явная mock-неделя: смена workMax не подменяет заявки из недели', () => {
    const plan = buildSSCyclePlan(
      SS_TA_COMPLETE_12,
      {
        mode: 'weightlifting',
        goal: 'strength',
        level: 'intermediate',
        weeks: 12,
        daysPerWeek: 5,
        workMax: { snatch: 80, cleanJerk: 100, backSquat: 140 },
        equipment: ['barbell', 'other'],
      } as any,
      { cycleMode: 'faithful' },
    );
    expect(plan.mockMeet?.week).toBe(11);
    const beforeSnatch = [...plan.mockMeet!.snatch];
    const beforeCJ = [...plan.mockMeet!.cleanJerk];

    plan.workMax = { ...plan.workMax, snatch: 110, cleanJerk: 135 };
    refreshStrengthSportDerived(plan);

    expect(plan.mockMeet?.week).toBe(11);
    expect(plan.mockMeet!.snatch).toEqual(beforeSnatch);
    expect(plan.mockMeet!.cleanJerk).toEqual(beforeCJ);
  });
});

describe('P2-3: гейт мезоцикла — пустой buildWarnings fallback на validation.warnings', () => {
  it('buildWarnings: [] + 5 live-warnings → блок (как fallback)', () => {
    const prev = gatePlan({
      buildWarnings: [],
      validation: { ok: true, warnings: ['s1', 's2', 's3', 's4', 's5'], errors: [] },
    });
    const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(next.mesocycleNote)).toContain('Без прогрессии');
    expect(next.workMax.snatch).toBe(100);
    expect(next.workMax.backSquat).toBe(150);
  });

  it('buildWarnings: [] + ≤4 live-warnings → прогрессия по fallback разрешена', () => {
    const prev = gatePlan({
      buildWarnings: [],
      validation: { ok: true, warnings: ['s1', 's2'], errors: [] },
    });
    const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(next.mesocycleNote)).toContain('Прогрессия');
    expect(next.workMax.snatch).toBeGreaterThan(100);
  });

  it('непустой buildWarnings (≤4) при 5 live-warnings → не блокирует', () => {
    const prev = gatePlan({
      buildWarnings: ['w1', 'w2', 'w3', 'w4'],
      validation: { ok: true, warnings: ['s1', 's2', 's3', 's4', 's5'], errors: [] },
    });
    const next = applyMesocycleProgression(prev, { workMax: { snatch: 100, backSquat: 150 } });
    expect(String(next.mesocycleNote)).toContain('Прогрессия');
    expect(next.workMax.snatch).toBeGreaterThan(100);
  });
});

describe('P3-8: единая политика planned sets/тоннажа', () => {
  it('хелперы: workSets.length важнее sets; legacy-фолбэк; нулевые/отрицательные веса не в тоннаже', () => {
    expect(plannedSetsForExerciseSS({ workSets: [{}, {}], sets: 99 })).toBe(2);
    expect(plannedSetsForExerciseSS({ sets: 4 })).toBe(4);
    expect(plannedSetsForExerciseSS({ workSets: [], sets: 4 })).toBe(0);
    expect(
      plannedTonnageForExerciseSS({
        workSets: [
          { weight: 100, reps: 3 },
          { weight: 0, reps: 3 },
        ],
        sets: 99,
      }),
    ).toBe(300);
    expect(plannedTonnageForExerciseSS({ workSets: [{ weight: -50, reps: 3 }], sets: 1 })).toBe(0);
    expect(plannedTonnageForExerciseSS({ sets: 4, reps: '3', weight: 80 })).toBe(960);
    expect(plannedTonnageForExerciseSS({ sets: 4, reps: '3x3', weight: 80 })).toBe(0);
    expect(plannedTonnageForExerciseSS({ sets: 4, reps: '3', weight: 0 })).toBe(0);
    expect(plannedTonnageForExerciseSS(null)).toBe(0);
  });

  it('recomputeWeekTotals совпадает с buildWeekProgress и log-progress; вход не мутирован', () => {
    const week: StrengthSportWeek = {
      week: 1,
      phase: 'accumulation',
      sessions: [
        {
          day: 1,
          week: 1,
          sessionTag: 'strength_day',
          character: 'тяж',
          exercises: [
            // legacy без workSets: sets*reps*weight
            { id: 'legacy', name: 'Legacy', sets: 3, reps: '5', weight: 60 } as any,
            // sets ≠ workSets.length: план берётся из workSets
            {
              id: 'mismatch',
              name: 'Mismatch',
              sets: 99,
              reps: '3',
              weight: 100,
              workSets: [
                { weight: 100, reps: 3 },
                { weight: 80, reps: 2 },
              ],
            } as any,
            // нулевые/отрицательные веса и reps = 0 не входят в тоннаж, но сеты считаются
            {
              id: 'broken',
              name: 'Broken',
              sets: 4,
              reps: '2',
              weight: 50,
              workSets: [
                { weight: 0, reps: 5 },
                { weight: -100, reps: 5 },
                { weight: 100, reps: 0 },
                { weight: 50, reps: 2 },
              ],
            } as any,
          ],
        },
      ],
    };
    const plan = logPlan([week]);
    const sessionsBefore = JSON.stringify(week.sessions);
    recomputeWeekTotals(week);
    // exercises/workSets не мутированы пересчётом
    expect(JSON.stringify(week.sessions)).toBe(sessionsBefore);
    expect(week.totalSets).toBe(9); // 3 + 2 + 4
    expect(week.totalTonnage).toBe(1460); // 900 + 460 + 100

    const planBefore = JSON.stringify(plan);
    const wp = buildWeekProgress(plan, []);
    expect(wp[0].plannedSets).toBe(9);
    expect(wp[0].tonnagePlannedKg).toBe(1460);

    const report = buildLogProgress(plan, [])!;
    expect(JSON.stringify(plan)).toBe(planBefore);
    const legacy = report.lifts.find((l) => l.exerciseId === 'legacy')!;
    const mismatch = report.lifts.find((l) => l.exerciseId === 'mismatch')!;
    const broken = report.lifts.find((l) => l.exerciseId === 'broken')!;
    expect(legacy).toMatchObject({ plannedSets: 3, plannedTonnageKg: 900, adherencePct: 0 });
    expect(mismatch).toMatchObject({ plannedSets: 2, plannedTonnageKg: 460, adherencePct: 0 });
    expect(broken).toMatchObject({ plannedSets: 4, plannedTonnageKg: 100, adherencePct: 0 });
    expect(legacy.plannedSets + mismatch.plannedSets + broken.plannedSets).toBe(wp[0].plannedSets);
    expect(legacy.plannedTonnageKg + mismatch.plannedTonnageKg + broken.plannedTonnageKg).toBe(wp[0].tonnagePlannedKg);
    expect(report.weeks[0].plannedSets).toBe(wp[0].plannedSets);
    expect(report.weeks[0].tonnagePlannedKg).toBe(wp[0].tonnagePlannedKg);
  });
});

describe('P3-9: текст отчёта показывает план у лифта без факта', () => {
  it('zero-lift строка содержит план/тоннаж/adherence 0% (по-русски, без выдуманных чисел)', () => {
    const plan = logPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            week: 1,
            sessionTag: 'snatch_day',
            character: 'тяж',
            exercises: [
              {
                id: 'snatch',
                name: 'Рывок',
                sets: 2,
                reps: '3',
                workSets: [
                  { weight: 80, reps: 3 },
                  { weight: 80, reps: 3 },
                ],
              },
              {
                id: 'cleanJerk',
                name: 'Толчок',
                sets: 3,
                reps: '2',
                workSets: [
                  { weight: 100, reps: 2 },
                  { weight: 100, reps: 2 },
                  { weight: 100, reps: 2 },
                ],
              },
            ],
          },
        ],
      },
    ]);
    const logs = [
      {
        id: 'w17-log-1',
        planId: 'p-w17-log',
        date: '2026-12-01',
        week: 1,
        day: 1,
        sessionTag: 'snatch_day',
        exerciseId: 'snatch',
        exerciseName: 'Рывок',
        setIndex: 0,
        actualWeightKg: 80,
        actualReps: 3,
        made: true,
        ts: 1_800_000_000_000,
      },
    ] as any[];
    const report = buildLogProgress(plan, logs, { nowMs: 1_800_000_000_000 })!;
    expect(report.hasLogs).toBe(true);
    const cj = report.lifts.find((l) => l.exerciseId === 'cleanJerk')!;
    expect(cj.attempts).toBe(0);
    expect(cj.byWeek).toEqual([]);
    expect(cj).toMatchObject({ plannedSets: 3, plannedTonnageKg: 600, adherencePct: 0 });

    const text = formatLogProgressText(report);
    expect(text).toContain('- Толчок: 0/0; лучший e1RM —; лучший вес —; план 3 сетов · тоннаж 600 кг · adherence 0%');
    expect(text).not.toContain('лучший e1RM 0 кг');
    expect(text).not.toContain('лучший вес 0 кг');
  });
});
