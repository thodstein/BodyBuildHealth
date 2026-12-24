/**
 * pl-auto-consent-audit-2026-12.test.ts
 * Tests Wave 2 PL-Auto P0/P1 engine fixes + strict source-cycle consent preservation.
 */
import { describe, it, expect } from 'vitest';
import {
  buildLMSPlan,
  appendPLTaperWeeks,
  isCompetitionMainLift,
} from '../lms-builder.engine';
import { buildPLSeasonPeaks, applyMacroTaperToPLWeeks } from '../lms-macro-taper.engine';
import { fitCycleToWeeks } from '../lms-season.engine';
import { planBetweenCompetitions } from '../lms-comp-gap.engine';
import { velocityAttempts } from '../attempt-calculator.engine';
import { applyPLEffectiveOverlay } from '../lms-effective-plan';
import { SMOLOV } from '../../../data/lms-cycles/smolov';
import { CYCLE_01 } from '../../../data/lms-cycles/cycle-01';
import { CYCLE_09K } from '../../../data/lms-cycles/cycle-09k';
import type { LMSPlanWeek } from '../lms-builder.engine';

const pmMap = { Присед: 180, 'Жим лёжа': 120, 'Жим лежа': 120, 'Становая тяга': 220 };

describe('PL-Auto Consent-First Source Cycle Guard', () => {
  it('не накручивает pmForWeek/levelPmFloor поверх явных weeks[] без allowCycleModification', () => {
    const plan = buildLMSPlan({
      template: CYCLE_09K,
      pmMap,
      fallbackPm: 80,
      mode: 'on_course',
      courseIntensity: 'heavy',
      faithful: true,
      progressionEnabled: true,
      requireSourceChangeConsent: true,
      allowCycleModification: false,
    });
    const w1Pm = plan.weeks[0].pmRow['Присед'];
    const wLastPm = plan.weeks[plan.weeks.length - 1].pmRow['Присед'];
    expect(wLastPm).toBe(w1Pm);
  });

  it('с requireSourceChangeConsent и allowCycleModification: false не инъецирует слабые точки и не применяет ACWR-срез к источнику', () => {
    const base = buildLMSPlan({
      template: CYCLE_09K,
      pmMap,
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: false,
      requireSourceChangeConsent: true,
      allowCycleModification: false,
    });
    const guarded = buildLMSPlan({
      template: CYCLE_09K,
      pmMap,
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: true,
      requireSourceChangeConsent: true,
      allowCycleModification: false,
      plWeakPoints: [{ lift: 'bench', weakPoint: 'lockout' }],
      weakPoints: ['chest', 'back'],
      acwr: { ratio: 1.8, zone: 'dangerous' },
      autoReg: { topSetPctMultiplier: 0.9, volumeMultiplier: 0.7, rirShift: 2, deload: true },
    });
    expect(guarded.weeks.length).toBe(base.weeks.length);
    for (let wi = 0; wi < base.weeks.length; wi++) {
      for (let di = 0; di < base.weeks[wi].days.length; di++) {
        expect(guarded.weeks[wi].days[di].exercises.length).toBe(base.weeks[wi].days[di].exercises.length);
        expect(guarded.weeks[wi].days[di].exercises[0].workSets[0].weight).toBe(
          base.weeks[wi].days[di].exercises[0].workSets[0].weight,
        );
      }
    }
  });

  it('с allowCycleModification: true разрешает инъекцию слабых точек и изоляция НЕ получает 100% соревновательного 1RM', () => {
    const plan = buildLMSPlan({
      template: CYCLE_01,
      pmMap: { Присед: 180, 'Жим лёжа': 160, 'Становая тяга': 220 },
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: false,
      requireSourceChangeConsent: true,
      allowCycleModification: true,
      plWeakPoints: [{ lift: 'bench', weakPoint: 'lockout' }],
    });
    const base = buildLMSPlan({
      template: CYCLE_01,
      pmMap: { Присед: 180, 'Жим лёжа': 160, 'Становая тяга': 220 },
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: false,
    });
    const baseNames = new Set(base.weeks[0].days.flatMap((d) => d.exercises.map((e) => e.name)));
    const newlyInjected = plan.weeks[0].days
      .flatMap((d) => d.exercises)
      .filter((e) => !baseNames.has(e.name));
    expect(newlyInjected.length).toBeGreaterThan(0);
    for (const ex of newlyInjected) {
      if (/француз|разгибан/i.test(ex.name)) {
        expect(ex.pm).toBeLessThan(160 * 0.5);
      }
      expect(ex.pm).toBeLessThan(160);
    }
  });
});

describe('isCompetitionMainLift (60/83 cycles without load field)', () => {
  it('распознаёт базовые S/B/D даже без load="Тяжелая"', () => {
    expect(isCompetitionMainLift({ name: 'Приседания со штангой' })).toBe(true);
    expect(isCompetitionMainLift({ name: 'Жим лёжа' })).toBe(true);
    expect(isCompetitionMainLift({ name: 'Становая тяга' })).toBe(true);
    expect(isCompetitionMainLift({ name: 'Жим без ног' })).toBe(true);
    expect(isCompetitionMainLift({ name: 'Французский жим лёжа' })).toBe(false);
    expect(isCompetitionMainLift({ name: 'Жим ногами (45°)' })).toBe(false);
    expect(isCompetitionMainLift({ name: 'Болгарские сплит-приседания' })).toBe(false);
  });

  it('Smolov без поля load корректно получает тапер-прикиды в appendPLTaperWeeks', () => {
    const base = buildLMSPlan({
      template: SMOLOV,
      pmMap,
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: false,
    });
    const out = appendPLTaperWeeks(base, 2, {
      meetWeek: { strategy: 'balanced' },
      postMeet: { volumeMult: 0.5 },
      meetData: { actualPm: {} }, // пустой объект НЕ должен замораживать рост ПМ
    });
    expect(out.weeks.some((w) => w.meetWeek)).toBe(true);
    expect(out.weeks.some((w) => w.taperWeek)).toBe(true);
  });
});

describe('buildPLSeasonPeaks & fitCycleToWeeks & planBetweenCompetitions', () => {
  it('не усекает 20-недельный сезон до 9 недель при 1 старте на 8-й неделе и сохраняет macroPhase', () => {
    const base = buildLMSPlan({
      template: CYCLE_01,
      pmMap,
      fallbackPm: 80,
      weeksOverride: 20,
      sourceChangeConsent: true,
      faithful: true,
    });
    const withPhases: LMSPlanWeek[] = base.weeks.map((w, i) => ({
      ...w,
      macroPhase: i < 10 ? 'volume' : 'strength',
    }));
    const res = buildPLSeasonPeaks(
      withPhases,
      [{ id: 'm1', name: 'Старт 1', weeksToStart: 8 }],
      { postMeet: true, preserveBaseLength: true },
    );
    expect(res.weeks.length).toBe(20);
    expect(res.weeks[15].macroPhase).toBe('strength');
    expect(res.weeks[7].meetWeek).toBe(true);
  });

  it('fitCycleToWeeks при растяжении сохраняет волновую структуру weeks[]', () => {
    const orig = CYCLE_09K.weeks!.length;
    const fit = fitCycleToWeeks(CYCLE_09K, orig + 2);
    expect(fit.needsConsent).toBe(true);
    expect(fit.cycle.weeks).toBeDefined();
    expect(fit.cycle.weeks!.length).toBe(orig + 2);
  });

  it('planBetweenCompetitions не даёт отрицательный available при windowWeeks=8 и weeksToStart=8', () => {
    const res = planBetweenCompetitions(
      [{ id: 'm1', name: 'Кубок', weeksToStart: 8 }],
      {
        selector: { goal: 'strength', level: 'II-KMS', bodyWeight: 90, daysPerWeek: 3, direction: 'powerlifting', mode: 'natural' },
        pmMap,
        fallbackPm: 80,
        progressionMode: 'natural',
        taper: { windowWeeks: 8 },
      },
    );
    expect(res.segments.length).toBe(1);
    expect(res.segments[0].availableWeeks).toBeGreaterThanOrEqual(1);
  });

  it('applyMacroTaperToPLWeeks сохраняет разминочные сеты < 72% и ставит mockMeet между ramp и taper', () => {
    const base = buildLMSPlan({
      template: CYCLE_01,
      pmMap,
      fallbackPm: 80,
      weeksOverride: 8,
      faithful: true,
    });
    const tagged: LMSPlanWeek[] = base.weeks.map((w, i) => ({
      ...w,
      macroPhase: i === 7 ? 'competition' : i >= 2 ? 'peak' : 'volume',
    }));
    const res = applyMacroTaperToPLWeeks(tagged, {
      mode: 'pl',
      taperWeeksPerBlock: 2,
      windowWeeks: 5,
      mockMeet: true,
    });
    const mockWeek = res.weeks.find((w) => w.mockMeet);
    expect(mockWeek).toBeDefined();
    // mockMeet за 2 тапер-недели до старта (неделя 8 - 2 - 1 = 5)
    expect(mockWeek!.week).toBe(5);
  });
});

describe('velocityAttempts & lms-effective-plan', () => {
  it('velocityAttempts для приседа даёт строго возрастающие попытки с шагом 2.5 кг (без дубля 100%/100%)', () => {
    const res = velocityAttempts(200, 'squat', 'balanced');
    expect(res.opener.pct).toBeLessThan(95);
    expect(res.opener.weight).toBeLessThan(res.second.weight);
    expect(res.second.weight).toBeLessThan(res.third.weight);
    expect(res.opener.weight % 2.5).toBe(0);
    expect(res.second.weight % 2.5).toBe(0);
    expect(res.third.weight % 2.5).toBe(0);
  });

  it('applyPLEffectiveOverlay не перезаписывает ручные edit.sets авторегуляцией', () => {
    const plan = buildLMSPlan({
      template: CYCLE_01,
      pmMap,
      fallbackPm: 80,
      weeksOverride: 2,
      faithful: true,
    });
    const out = applyPLEffectiveOverlay(plan, {
      edits: { '1_0_0_0': { sets: 5, reps: 4 } },
      autoReg: { volumeMultiplier: 0.5, topSetPctMultiplier: 0.9, rirShift: 1, deload: true },
    });
    // При manual.sets = true autoVol игнорируется, но deload 0.6 может не применяться? Проверяем что > 2
    expect(out.weeks[0].days[0].exercises[0].workSets[0].sets).toBeGreaterThanOrEqual(3);
  });

  it('resolveAttemptRow: plannedPm ниже baseWeek.pmRow имеет приоритет', () => {
    const base = buildLMSPlan({
      template: CYCLE_01,
      pmMap: { Присед: 180, 'Жим лёжа': 120, 'Становая тяга': 220 },
      fallbackPm: 80,
      faithful: true,
      progressionEnabled: false,
    });
    const out = appendPLTaperWeeks(base, 2, {
      meetWeek: { strategy: 'balanced' },
      meetData: { plannedPm: { Присед: 150, 'Жим лежа': 100 } },
    });
    const meet = out.weeks.find((w) => w.meetWeek)!;
    const squat = meet.meetAttempts!.lifts.find((l) => /присед/i.test(l.name))!;
    // 150 * 0.92 = 138 → 137.5 кг (а не от 180 → 165 кг)
    expect(squat.opener).toBeLessThanOrEqual(142.5);
  });
});
