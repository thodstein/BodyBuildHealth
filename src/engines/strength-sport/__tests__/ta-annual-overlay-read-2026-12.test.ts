/**
 * ta-annual-overlay-read-2026-12.test.ts — планировщик ЧИТАЕТ годовой overlay
 * спец-блока (раньше хаб только писал `he_ta_annual_sync_v1`), и медли-слайдеры
 * конструктора доходят до циклового пути.
 */
import { describe, it, expect } from 'vitest';
import { buildAnnualFromSSCycles } from '../strength-sport-ss-annual.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import type { StrengthSportInput } from '../strength-sport.types';

const INPUT: StrengthSportInput = {
  mode: 'weightlifting',
  goal: 'strength',
  level: 'intermediate',
  weeks: 8,
  daysPerWeek: 4,
  workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, frontSquat: 160, deadlift: 200 },
  startDate: '2027-01-04',
  bodyweight: 81,
  sex: 'male',
} as StrengthSportInput;

const overlayFor = (focus: any[], weeks: number[]) => ({
  updatedAt: '2026-12-13T00:00:00.000Z',
  startWeek: 1,
  weeks: weeks.map((w) => ({ week: w, focus, note: 'spec' })),
});

describe('годовой overlay ТА читается планировщиком', () => {
  it('фокус overlay применяется к неделям года и подписан в rationale', () => {
    const base = buildAnnualFromSSCycles(['ss-ta-general-8'], INPUT, { annualOverlay: null });
    const withOverlay = buildAnnualFromSSCycles(['ss-ta-general-8'], INPUT, {
      annualOverlay: overlayFor(['snatch_pull_under'], [1, 2]) as any,
    });
    const plan = withOverlay.blocks[0].plan;
    expect(plan.rationale.join(' | ')).toMatch(/Годовой overlay ТА: фокус snatch_pull_under в нед 1, 2/);
    // эффект: в покрытые недели добавлен объём коррекции
    const baseSets = base.blocks[0].plan.weeksData[0].totalSets || 0;
    expect(plan.weeksData[0].totalSets || 0).toBeGreaterThan(baseSets);
  });

  it('без overlay (или вне блока) — план без изменений', () => {
    const base = buildAnnualFromSSCycles(['ss-ta-general-8'], INPUT, { annualOverlay: null });
    expect(base.blocks[0].plan.rationale.join(' | ')).not.toMatch(/Годовой overlay/);
    const outside = buildAnnualFromSSCycles(['ss-ta-general-8'], INPUT, {
      annualOverlay: overlayFor(['snatch_pull_under'], [30, 31]) as any,
    });
    expect(outside.blocks[0].plan.rationale.join(' | ')).not.toMatch(/Годовой overlay/);
    expect(outside.blocks[0].plan.weeksData[0].totalSets).toBe(base.blocks[0].plan.weeksData[0].totalSets);
  });
});

describe('годовой overlay стронга читается планировщиком', () => {
  const SM_INPUT: StrengthSportInput = {
    mode: 'strongman',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 4,
    workMax: {
      deadlift: 220,
      backSquat: 180,
      overheadPress: 80,
      logPress: 90,
      yokeWalk: 300,
      farmersWalk: 120,
      atlasStone: 120,
    },
    startDate: '2027-01-04',
    bodyweight: 95,
    sex: 'male',
  } as StrengthSportInput;

  it('фокус overlay стронга применяется к неделям года', () => {
    const withOverlay = buildAnnualFromSSCycles(['ss-sm-moving-8'], SM_INPUT, {
      annualOverlaySM: overlayFor(['yoke_walk'], [1, 2]) as any,
    });
    const plan = withOverlay.blocks[0].plan;
    expect(plan.rationale.join(' | ')).toMatch(/Годовой overlay стронга: фокус yoke_walk в нед 1, 2/);
  });

  it('без SM-overlay — без изменений', () => {
    const base = buildAnnualFromSSCycles(['ss-sm-moving-8'], SM_INPUT, { annualOverlaySM: null });
    expect(base.blocks[0].plan.rationale.join(' | ')).not.toMatch(/Годовой overlay/);
  });
});

describe('медли-слайдеры в цикловом пути', () => {
  it('переноски event_day получают дистанцию/cap из medleyPreview', () => {
    const input: StrengthSportInput = {
      ...INPUT,
      mode: 'strongman',
      workMax: {
        deadlift: 220,
        backSquat: 180,
        overheadPress: 80,
        logPress: 90,
        yokeWalk: 300,
        farmersWalk: 120,
        atlasStone: 120,
      },
      medleyPreview: { distanceM: 25, timeCapS: 75 },
      equipment: ['barbell', 'other'],
    } as StrengthSportInput;
    const plan = finalizeStrengthSportPlan(buildSSCyclePlan('ss-sm-moving-8', input));
    const eventDay = plan.weeksData[0].sessions.find((s) => s.sessionTag === 'event_day');
    expect(eventDay).toBeTruthy();
    const carries = eventDay!.exercises.filter((e) => e.pattern === 'carry');
    expect(carries.length).toBeGreaterThanOrEqual(1);
    for (const c of carries.slice(0, 2)) {
      expect(c.workSets[0].distanceM).toBe(25);
      expect(c.workSets[0].timeCapS).toBe(75);
    }
  });
});
