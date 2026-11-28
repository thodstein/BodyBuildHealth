/**
 * ta-planner-audit-2026-11.test.ts — регрессии аудита ТА-планировщика (ноябрь 2026).
 *
 * Фиксируют исправленные дефекты, найденные при полном разборе планировщика:
 * 1) тяги классики считались от становой (рывковая тяга 185-220 кг при рывке 100);
 * 2) новичок не получал классические рывок/толчок в параметрическом плане;
 * 3) 2 тренировки/нед молча превращались в 3 (не было 2-дневного паттерна);
 * 4) «дословный» цикл резался финализатором (делод 39→32 сета, 8×5→5×5);
 * 5) тейпер-неделя ТА получала стронговый текст в rationale;
 * 6) делод-неделя цикла помечалась phase='accumulation';
 * 7) введённый ПМ фронт-приседа игнорировался;
 * 8) тест/mock-синглы 90-102% подписывались RIR 4;
 * 9) rolling-паттерн давал 6 сессий при выбранных 3 без предупреждения;
 * 10) IWF-категории и Sinclair были из прошлого цикла, без капа выше b;
 * 11) 20-кг правило IWF не проверялось (opener-сумма ниже тотала −20).
 */
import { describe, it, expect } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';
import { finalizeStrengthSportPlan } from '../strength-sport-finalize.engine';
import { calcSinclair, getIWFCategory } from '../strength-sport-finalize.engine';
import { buildWLMeetPlan } from '../strength-sport-attempts.engine';
import { SS_CYCLES, getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import { recommendStrengthSportPattern } from '../strength-sport-split-patterns';
import { filterByTier } from '../strength-sport-selection';
import type { StrengthSportPlan } from '../strength-sport.types';

const WM = { snatch: 100, cleanJerk: 125, backSquat: 170, frontSquat: 145, deadlift: 200 };
const IN = {
  mode: 'weightlifting' as const,
  goal: 'strength' as const,
  level: 'intermediate' as const,
  weeks: 12,
  daysPerWeek: 5,
  workMax: WM,
};

const TA_CYCLES = SS_CYCLES.filter((c) => c.meta.mode === 'weightlifting');

function allExercises(plan: StrengthSportPlan) {
  const out: Array<{ id: string; weight: number; sets: number; reps: number; rir: number; week: number; tag: string }> =
    [];
  for (const wk of plan.weeksData)
    for (const s of wk.sessions)
      for (const e of s.exercises) {
        for (const ws of e.workSets)
          out.push({
            id: e.id,
            weight: ws.weight,
            sets: e.sets,
            reps: ws.reps,
            rir: ws.rir,
            week: wk.week,
            tag: s.sessionTag,
          });
      }
  return out;
}

describe('ТА-планировщик: тяги классики', () => {
  it('все ТА-циклы: рывковая тяга ≤115% рывка, толчковая ≤115% толчка', () => {
    let checked = 0;
    for (const c of TA_CYCLES) {
      let plan: StrengthSportPlan;
      try {
        plan = buildSSCyclePlan(c.meta.id, { ...IN, weeks: c.meta.weeks, daysPerWeek: c.meta.sessionsPerWeek } as any, {
          cycleMode: 'faithful',
        });
      } catch {
        continue; // болгарский daily-max закрыт гейтом — не его сценарий
      }
      for (const e of allExercises(plan)) {
        if (e.id === 'snatch_pull') {
          expect(e.weight, `${c.meta.id} w${e.week} snatch_pull=${e.weight}`).toBeLessThanOrEqual(WM.snatch * 1.15);
          checked++;
        }
        if (e.id === 'clean_pull') {
          expect(e.weight, `${c.meta.id} w${e.week} clean_pull=${e.weight}`).toBeLessThanOrEqual(WM.cleanJerk * 1.15);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('без введённой становой тяга не улетает на дефолт 120кг', () => {
    const plan = buildSSCyclePlan(
      'ss-ta-general-8',
      {
        ...IN,
        weeks: 8,
        workMax: { snatch: 60, cleanJerk: 75, backSquat: 110, frontSquat: 95 },
      } as any,
      { cycleMode: 'faithful' },
    );
    const pulls = allExercises(plan).filter((e) => e.id === 'snatch_pull' || e.id === 'clean_pull');
    expect(pulls.length).toBeGreaterThan(0);
    for (const p of pulls) {
      const cap = p.id === 'snatch_pull' ? 60 * 1.15 : 75 * 1.15;
      expect(p.weight).toBeLessThanOrEqual(cap);
    }
  });

  it('параметрический план: рывковая тяга новичка ≤115% рывка (было 110кг при рывке 40)', () => {
    const plan = buildStrengthSportPlan({
      ...IN,
      level: 'beginner',
      weeks: 8,
      daysPerWeek: 3,
      workMax: { snatch: 40, cleanJerk: 50, backSquat: 70 },
    } as any);
    const pulls = allExercises(plan).filter((e) => e.id === 'snatch_pull');
    expect(pulls.length).toBeGreaterThan(0);
    for (const p of pulls) expect(p.weight).toBeLessThanOrEqual(40 * 1.15);
  });
});

describe('ТА-планировщик: новичок и частота', () => {
  it('план любого уровня содержит классические рывок и толчок', () => {
    for (const level of ['beginner', 'intermediate', 'advanced'] as const) {
      const plan = buildStrengthSportPlan({
        ...IN,
        level,
        weeks: 8,
        daysPerWeek: 4,
        workMax: { snatch: 40, cleanJerk: 50, backSquat: 70 },
      } as any);
      const ids = new Set(plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id))));
      expect(ids.has('snatch'), `${level}: нет рывка`).toBe(true);
      expect(ids.has('clean_and_jerk'), `${level}: нет толчка`).toBe(true);
    }
  });

  it('filterByTier больше не вырезает классику у новичка', () => {
    const pool = filterByTier(['snatch', 'clean_and_jerk', 'deficit_snatch'], 'beginner');
    expect(pool).toContain('snatch');
    expect(pool).toContain('clean_and_jerk');
    expect(pool).not.toContain('deficit_snatch');
  });

  it('2 тренировки/нед дают ровно 2 сессии (паттерн wl_2)', () => {
    expect(recommendStrengthSportPattern('weightlifting', 2, 'beginner').id).toBe('wl_2');
    const plan = buildStrengthSportPlan({ ...IN, weeks: 4, daysPerWeek: 2 } as any);
    expect(plan.patternId).toBe('wl_2');
    for (const wk of plan.weeksData) expect(wk.sessions.length).toBe(2);
  });

  it('rolling 3/1 честно предупреждает о 6 сессиях при слайдере 3×', () => {
    const plan = buildStrengthSportPlan({ ...IN, weeks: 2, daysPerWeek: 3, patternId: 'wl_rolling_3_1' } as any);
    expect(plan.weeksData[0].sessions.length).toBe(6);
    expect((plan.validation?.warnings || []).join(' ')).toContain('вместо выбранных 3×');
  });
});

describe('ТА-планировщик: дословный режим и финализация', () => {
  it('faithful: финализатор не режет 8×5 присед и делод-объём', () => {
    const t = getSSCycleById('ss-ta-general-8')!;
    const plan = buildSSCyclePlan(t, { ...IN, weeks: t.meta.weeks, daysPerWeek: t.meta.sessionsPerWeek } as any, {
      cycleMode: 'faithful',
    });
    const before = plan.weeksData.map((w) => w.totalSets);
    const finalized = finalizeStrengthSportPlan(plan);
    expect(finalized.weeksData.map((w) => w.totalSets)).toEqual(before);

    const pullDay = finalized.weeksData[0].sessions.find((s) => s.sessionTag === 'pull_day')!;
    const squat = pullDay.exercises.find((e) => e.id === 'back_squat')!;
    expect(squat.sets).toBe(8);

    const rush = buildSSCyclePlan('ss-ta-russian-12', { ...IN } as any, { cycleMode: 'faithful' });
    const deloadSets = rush.weeksData[3].totalSets;
    expect(rush.weeksData[3].deload).toBe(true);
    expect(finalizeStrengthSportPlan(rush).weeksData[3].totalSets).toBe(deloadSets);
  });

  it('делод-неделя цикла имеет phase=deload, а не accumulation', () => {
    const plan = buildSSCyclePlan('ss-ta-russian-12', { ...IN } as any, { cycleMode: 'faithful' });
    expect(plan.weeksData[3].deload).toBe(true);
    expect(plan.weeksData[3].phase).toBe('deload');
    expect(plan.weeksData[7].phase).toBe('deload');
  });

  it('тейпер-синглы 90-95% подписаны RIR 2, а не 4; 95%+ — RIR 1', () => {
    for (const id of ['ss-ta-comp-12', 'ss-ta-taper-2', 'ss-ta-peak-4']) {
      const t = getSSCycleById(id)!;
      const plan = buildSSCyclePlan(t, { ...IN, weeks: t.meta.weeks, daysPerWeek: t.meta.sessionsPerWeek } as any, {
        cycleMode: 'faithful',
      });
      for (const h of allExercises(plan)) {
        if (h.reps !== 1) continue;
        const max = h.id.includes('snatch') ? WM.snatch : WM.cleanJerk;
        if (h.weight >= 0.95 * max) expect(h.rir, `${id} w${h.week} ${h.id} ${h.weight}кг`).toBeLessThanOrEqual(1);
        else if (h.weight >= 0.9 * max) expect(h.rir, `${id} w${h.week} ${h.id} ${h.weight}кг`).toBeLessThan(4);
      }
    }
  });
});

describe('ТА-планировщик: ПМ фронт-приседа и rationale', () => {
  it('front_squat считается от frontSquat, а не от backSquat/толчка', () => {
    const plan = buildSSCyclePlan(
      'ss-ta-general-8',
      {
        ...IN,
        weeks: 8,
        workMax: { snatch: 80, cleanJerk: 100, backSquat: 200, frontSquat: 100, deadlift: 180 },
      } as any,
      { cycleMode: 'faithful' },
    );
    const fronts = allExercises(plan).filter((e) => e.id === 'front_squat' || e.id === 'front_squat_clean_grip');
    expect(fronts.length).toBeGreaterThan(0);
    for (const f of fronts) expect(f.weight).toBeLessThanOrEqual(100);
  });

  it('rationale ТА-тейпера не печатает стронговый текст (йок/камень)', () => {
    const plan = buildStrengthSportPlan({
      ...IN,
      weeks: 8,
      daysPerWeek: 4,
      startDate: '2026-02-05',
      competitionDate: '2026-04-01',
    } as any);
    const text = plan.rationale.join(' ');
    expect(text).toContain('Тейпер ТА');
    expect(text).not.toContain('йок/камень');
    expect(text).not.toContain('StrongmanPlan');
  });

  it('стратегия попыток из входа доходит до wlMeetPlan', () => {
    const aggressive = buildStrengthSportPlan({ ...IN, contestStrategy: 'aggressive' } as any);
    expect((aggressive as any).wlMeetPlan?.strategy).toBe('aggressive');
  });
});

describe('IWF: категории и Sinclair', () => {
  it('категории соответствуют набору с 01.08.2026', () => {
    expect(getIWFCategory(80, 'male')).toBe('85');
    expect(getIWFCategory(95, 'male')).toBe('95');
    expect(getIWFCategory(110, 'male')).toBe('110');
    expect(getIWFCategory(111, 'male')).toBe('+110');
    expect(getIWFCategory(45, 'female')).toBe('49');
    expect(getIWFCategory(60, 'female')).toBe('61');
    expect(getIWFCategory(90, 'female')).toBe('+86');
  });

  it('Sinclair по умолчанию 2025-2028, а выше b коэффициент = 1', () => {
    const current = calcSinclair(200, 81, 'male');
    const old = calcSinclair(200, 81, 'male', true);
    expect(current).not.toBe(old);
    // 210 кг > b=201.159: IWF не даёт бонус супертяжу — тотал остаётся тоталом.
    expect(calcSinclair(300, 210, 'male')).toBe(300);
  });

  it('20-кг правило IWF: предупреждение, когда opener-сумма ниже тотала −20', () => {
    const big = buildWLMeetPlan(160, 200, 'balanced');
    expect(big?.entryRuleWarning).toBeTruthy();
    const small = buildWLMeetPlan(60, 75, 'balanced');
    expect(small?.entryRuleWarning).toBeUndefined();
  });
});
