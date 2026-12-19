/**
 * ta-annual-overlay-read-2026-12.test.ts — планировщик ЧИТАЕТ годовой overlay
 * спец-блока (раньше хаб только писал `he_ta_annual_sync_v1`), и медли-слайдеры
 * конструктора доходят до циклового пути.
 */
import { describe, it, expect } from 'vitest';
import { buildAnnualFromSSCycles } from '../strength-sport-ss-annual.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { injectSMWeakPoints } from '../strength-sport-sm-injection.engine';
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
    const plan = withOverlay.blocks[0].plan!;
    expect(plan.rationale.join(' | ')).toMatch(/Годовой overlay ТА: фокус применён в нед 1, 2/);
    const week1 = plan.weeksData[0].sessions.flatMap((s) => s.exercises.map((e) => e.id));
    expect(week1).toContain('high_hang_snatch');
    // эффект: в покрытые недели добавлен объём коррекции
    const baseSets = base.blocks[0].plan!.weeksData[0].totalSets || 0;
    expect(plan.weeksData[0].totalSets || 0).toBeGreaterThan(baseSets);
  });

  it('без overlay (или вне блока) — план без изменений', () => {
    const base = buildAnnualFromSSCycles(['ss-ta-general-8'], INPUT, { annualOverlay: null });
    expect(base.blocks[0].plan!.rationale.join(' | ')).not.toMatch(/Годовой overlay/);
    const outside = buildAnnualFromSSCycles(['ss-ta-general-8'], INPUT, {
      annualOverlay: overlayFor(['snatch_pull_under'], [30, 31]) as any,
    });
    expect(outside.blocks[0].plan!.rationale.join(' | ')).not.toMatch(/Годовой overlay/);
    expect(outside.blocks[0].plan!.weeksData[0].totalSets).toBe(base.blocks[0].plan!.weeksData[0].totalSets);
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
      annualOverlaySM: overlayFor(['log_dip'], [1, 2]) as any,
    });
    const plan = withOverlay.blocks[0].plan!;
    expect(plan.rationale.join(' | ')).toMatch(/Годовой overlay стронга: фокус применён в нед 1, 2/);
  });

  it('без SM-overlay — без изменений', () => {
    const base = buildAnnualFromSSCycles(['ss-sm-moving-8'], SM_INPUT, { annualOverlaySM: null });
    expect(base.blocks[0].plan!.rationale.join(' | ')).not.toMatch(/Годовой overlay/);
  });
});

describe('гибридный год читает оба overlay', () => {
  const HY_INPUT: StrengthSportInput = {
    mode: 'hybrid',
    goal: 'strength',
    level: 'intermediate',
    weeks: 8,
    daysPerWeek: 3,
    workMax: { snatch: 100, cleanJerk: 125, backSquat: 200, deadlift: 200, logPress: 90, yokeWalk: 300 },
    startDate: '2027-01-04',
    bodyweight: 90,
    sex: 'male',
    equipment: ['barbell', 'other'],
  } as StrengthSportInput;

  it('hybrid-план получает и ТА, и стронг фокус-недели (с эффектом в сетах)', () => {
    const annual = buildAnnualFromSSCycles(['ss-hb-mix-8'], HY_INPUT, {
      mode: 'hybrid',
      annualOverlay: overlayFor(['snatch_pull_under'], [1]) as any,
      annualOverlaySM: overlayFor(['log_dip'], [1]) as any,
    });
    const plan = annual.blocks[0].plan!;
    const rationale = plan.rationale.join(' | ');
    expect(rationale).toMatch(/Годовой overlay ТА: фокус применён в нед 1/);
    expect(rationale).toMatch(/Годовой overlay стронга: фокус применён в нед 1/);
    // эффект, а не только подпись: коррекции реально в неделе 1
    const week1 = plan.weeksData[0].sessions.flatMap((s) => s.exercises.map((e) => e.id));
    expect(week1).toContain('high_hang_snatch'); // TA: snatch_pull_under
    expect(week1).toContain('jerk_dip'); // SM: log_dip
  });

  it('если коррекция уже есть — пишем «не применён», а не врём', () => {
    // yoke_walk в hybrid уже покрыт sandbag_carry (SM_FALLBACK_BY_WP) → dedup.
    const annual = buildAnnualFromSSCycles(['ss-hb-mix-8'], HY_INPUT, {
      mode: 'hybrid',
      annualOverlaySM: overlayFor(['yoke_walk'], [1]) as any,
    });
    const rationale = annual.blocks[0].plan!.rationale.join(' | ');
    expect(rationale).toMatch(/Годовой overlay стронга: не применён в нед 1 \(дубли\/бюджет\/делод\)/);
  });
});

describe('SM-инъекция: бюджет и пересчёт аудитов', () => {
  it('уважает недельный бюджет и пересчитывает тоннаж/аудиты', () => {
    const input: StrengthSportInput = {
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
      equipment: ['barbell', 'other'],
    } as StrengthSportInput;
    const plan = finalizeStrengthSportPlan(buildSSCyclePlan('ss-sm-moving-8', input));
    expect(plan.weeklyBudget).toBeGreaterThan(0);
    const tight = injectSMWeakPoints(plan, ['log_dip'] as any, { budget: 1 } as any);
    expect(tight.skippedBudget).toBeGreaterThan(0);
    expect(tight.injected).toBe(0);
    const before = plan.weeksData[0].totalTonnage || 0;
    const r = injectSMWeakPoints(plan, ['log_dip'] as any, {});
    expect(r.injected).toBeGreaterThan(0);
    const after = r.plan.weeksData[0];
    expect(after.totalTonnage).toBeGreaterThan(before);
    const sum = after.sessions.reduce(
      (a, s) => a + s.exercises.reduce((x, e) => x + e.workSets.reduce((y, ws) => y + ws.weight * ws.reps, 0), 0),
      0,
    );
    // Event-тоннаж исключён (F-5): workSets с дистанцией/лимитом времени (переноски/йок) не входят
    // в силовой тоннаж недели — вычитаем их из общей суммы weight*reps.
    const eventSum = after.sessions.reduce(
      (a, s) =>
        a +
        s.exercises.reduce(
          (x, e) =>
            x +
            e.workSets.reduce(
              (y, ws) => y + (Number(ws.distanceM) > 0 || Number(ws.timeCapS) > 0 ? ws.weight * ws.reps : 0),
              0,
            ),
          0,
        ),
      0,
    );
    expect(eventSum).toBeGreaterThan(0);
    expect(after.totalTonnage).toBe(sum - eventSum);
    expect(r.plan.volumeAudit?.weeks.length).toBe(plan.weeksData.length);
    expect(r.plan.inolAudit?.weeks.length).toBe(plan.weeksData.length);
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

  it('Волна 13: medleyEvents в цикловом пути — per-event значения для медли-дня', () => {
    const input: StrengthSportInput = {
      ...INPUT,
      mode: 'strongman',
      weeks: 4,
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
      equipment: ['barbell', 'other'],
      medleyPreview: { distanceM: 25, timeCapS: 75 },
      medleyEvents: [
        { id: 'yoke_walk', distanceM: 20, timeCapS: 60 },
        { id: 'farmers_walk_heavy', distanceM: 50, timeCapS: 90 },
        { id: 'atlas_stone_load', timeCapS: 120 },
      ],
    } as StrengthSportInput;
    const plan = finalizeStrengthSportPlan(buildSSCyclePlan('ss-sm-531-4', input));
    const eventDay = plan.weeksData[0].sessions.find((s) => s.sessionTag === 'event_day')!;
    expect(eventDay).toBeTruthy();
    const yoke = eventDay.exercises.find((e) => e.id === 'yoke_walk')!;
    const farmers = eventDay.exercises.find((e) => e.id === 'farmers_walk_heavy')!;
    const stone = eventDay.exercises.find((e) => e.id === 'atlas_stone_load')!;
    expect(yoke && farmers && stone).toBeTruthy();
    for (const ws of yoke.workSets) {
      expect((ws as any).distanceM).toBe(20);
      expect((ws as any).timeCapS).toBe(60);
    }
    expect(yoke.reps).toContain('20м');
    for (const ws of farmers.workSets) {
      expect((ws as any).distanceM).toBe(50);
      expect((ws as any).timeCapS).toBe(90);
    }
    expect(farmers.reps).toContain('50м');
    for (const ws of stone.workSets) expect((ws as any).timeCapS).toBe(120);
  });
});
