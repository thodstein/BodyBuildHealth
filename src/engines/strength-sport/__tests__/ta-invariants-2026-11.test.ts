/**
 * ta-invariants-2026-11.test.ts — инварианты сборки всех ТА/стронг-циклов.
 * Цель: ни один цикл/режим/уровень/пол/возраст/оборудование не даёт
 * NaN, отрицательных весов, пустых сессий, битых дат и mock не в ТА.
 */
import { describe, expect, it } from 'vitest';
import { SS_CYCLES } from '../../../data/ss-cycles/ss-cycle-index';
import { buildSSCyclePlan } from '../strength-sport-ss-cycle-to-plan.engine';

const WM_FULL = {
  snatch: 85,
  cleanJerk: 105,
  backSquat: 150,
  frontSquat: 125,
  deadlift: 180,
  overheadPress: 60,
  bench: 90,
  logPress: 70,
  yokeWalk: 200,
  farmersWalk: 140,
  atlasStone: 100,
} as any;

const CASES: Array<{ name: string; input: any; opts?: any }> = [
  {
    name: 'intermediate/strength/5d',
    input: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      daysPerWeek: 5,
      workMax: WM_FULL,
      equipment: ['barbell', 'other'],
    },
  },
  {
    name: 'advanced/peaking/date',
    input: {
      mode: 'weightlifting',
      goal: 'peaking',
      level: 'advanced',
      daysPerWeek: 4,
      workMax: WM_FULL,
      equipment: ['barbell', 'other'],
      startDate: '2026-10-01',
      competitionDate: '2026-12-20',
      contestStrategy: 'aggressive',
    },
  },
  {
    name: 'beginner/technique/2d',
    input: {
      mode: 'weightlifting',
      goal: 'technique',
      level: 'beginner',
      daysPerWeek: 2,
      workMax: WM_FULL,
      equipment: ['barbell'],
    },
  },
  {
    name: 'female/45y/low-max',
    input: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      daysPerWeek: 5,
      workMax: { snatch: 0, cleanJerk: 0, backSquat: 80, frontSquat: 60, deadlift: 100, overheadPress: 30 },
      sex: 'female',
      age: 45,
      equipment: ['barbell'],
    },
  },
  {
    name: 'injury/no-equipment/snatch>cj',
    input: {
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      daysPerWeek: 5,
      workMax: { snatch: 120, cleanJerk: 80, backSquat: 100, frontSquat: 90, deadlift: 140, overheadPress: 50 },
      equipment: [],
      injuries: ['knee', 'shoulder'],
    },
  },
  {
    name: 'strongman/events',
    input: {
      mode: 'strongman',
      goal: 'peaking',
      level: 'intermediate',
      daysPerWeek: 4,
      workMax: WM_FULL,
      equipment: ['barbell', 'other'],
      startDate: '2026-10-01',
      competitionDate: '2026-12-20',
    },
  },
];

function assertFinite(weight: any, where: string) {
  expect(Number.isFinite(Number(weight)), `${where}: weight=${weight}`).toBe(true);
  expect(Number(weight), `${where}: weight negative`).toBeGreaterThanOrEqual(0);
}

describe('ТА-инварианты: все 47 циклов', () => {
  for (const c of SS_CYCLES) {
    it(`${c.meta.id} (${c.meta.mode})`, () => {
      for (const cs of CASES) {
        if (cs.input.mode !== c.meta.mode && c.meta.mode !== 'hybrid') continue;
        // TP-A-03: гейт уровня — новичку недоступны циклы без beginner в meta.level.
        if (cs.input.level === 'beginner' && !c.meta.level.includes('beginner')) continue;
        let plan: any;
        try {
          plan = buildSSCyclePlan(
            c,
            { ...cs.input, weeks: c.meta.weeks, daysPerWeek: Math.min(cs.input.daysPerWeek, 6) },
            { cycleMode: 'faithful' },
          );
        } catch (e: any) {
          // Болгарский daily-max без согласия — ожидаемый гейт.
          if (c.meta.bulgarian && String(e?.message || '').includes('Болгарский')) continue;
          throw new Error(`${c.meta.id}/${cs.name}: ${e?.message || e}`);
        }
        expect(plan.weeksData.length, `${c.meta.id}/${cs.name}: weeks`).toBe(c.meta.weeks);
        expect(plan.validation?.ok, `${c.meta.id}/${cs.name}: validation`).toBe(true);

        for (const wk of plan.weeksData) {
          expect(wk.week).toBeGreaterThan(0);
          expect(wk.sessions.length, `${c.meta.id}/${cs.name}/w${wk.week}: sessions`).toBeGreaterThan(0);
          for (const sess of wk.sessions) {
            expect(
              sess.exercises.length,
              `${c.meta.id}/${cs.name}/w${wk.week}/d${sess.day}: exercises`,
            ).toBeGreaterThan(0);
            if (cs.input.startDate) expect(sess.date, `${c.meta.id}/${cs.name}: date`).toBeTruthy();
            for (const ex of sess.exercises) {
              expect(ex.id, `${c.meta.id}/${cs.name}: id`).toBeTruthy();
              expect(ex.sets, `${c.meta.id}/${cs.name}/${ex.id}: sets`).toBeGreaterThan(0);
              for (const ws of ex.workSets || []) {
                assertFinite(ws.weight, `${c.meta.id}/${cs.name}/${ex.id}`);
                assertFinite(ws.reps, `${c.meta.id}/${cs.name}/${ex.id}: reps`);
                assertFinite(ws.rir, `${c.meta.id}/${cs.name}/${ex.id}: rir`);
                if (ws.pct != null) assertFinite(ws.pct, `${c.meta.id}/${cs.name}/${ex.id}: pct`);
              }
            }
          }
        }

        if (c.meta.mode !== 'weightlifting') {
          expect(plan.mockMeet, `${c.meta.id}: mockMeet должен быть только ТА`).toBeFalsy();
          expect(
            plan.weeksData.some((w: any) => w.sessions.some((s: any) => s.sessionTag === 'mock_meet')),
            `${c.meta.id}: mock_meet сессия только ТА`,
          ).toBe(false);
        }
      }
    });
  }
});
