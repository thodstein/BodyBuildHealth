/**
 * ta-builder-invariants-2026-11.test.ts — инварианты параметрического билдера
 * для всех режимов/целей/уровней/частот/полов/возрастов/оборудования.
 */
import { describe, expect, it } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';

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

const modes = ['weightlifting', 'strongman', 'hybrid'] as const;
const goals = ['strength', 'hypertrophy', 'peaking', 'technique', 'maintenance'] as const;
const levels = ['beginner', 'intermediate', 'advanced'] as const;
const days = [2, 3, 4, 5, 6];
const workMaxes = [WM_FULL, { snatch: 60, cleanJerk: 80 }, {}];

function checkPlan(plan: any, label: string) {
  expect(plan.weeksData.length, `${label}: weeks`).toBe(plan.weeks);
  expect(
    plan.weeksData.every((w: any) => w.sessions.length > 0),
    `${label}: empty week`,
  ).toBe(true);
  for (const w of plan.weeksData) {
    for (const s of w.sessions) {
      expect(s.exercises.length, `${label}: empty session`).toBeGreaterThan(0);
      for (const e of s.exercises) {
        expect(e.sets, `${label}/${e.id}: sets`).toBeGreaterThan(0);
        for (const ws of e.workSets || []) {
          expect(Number.isFinite(Number(ws.weight)), `${label}/${e.id}: weight`).toBe(true);
          expect(Number(ws.weight), `${label}/${e.id}: negative`).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(Number(ws.reps)), `${label}/${e.id}: reps`).toBe(true);
          expect(Number.isFinite(Number(ws.rir)), `${label}/${e.id}: rir`).toBe(true);
        }
      }
    }
  }
  if (plan.mode !== 'weightlifting') expect(plan.mockMeet, `${label}: mock только ТА`).toBeFalsy();
  if (plan.mode === 'weightlifting' && plan.goal === 'peaking' && plan.inputSnapshot?.competitionDate && plan.wlMeetPlan) {
    expect(plan.mockMeet, `${label}: mock для peaking+date`).toBeTruthy();
  }
  if (plan.mode === 'weightlifting' && plan.goal !== 'peaking') {
    expect(plan.mockMeet, `${label}: mock не навязывается вне peaking`).toBeFalsy();
  }
}

describe('Параметрический ТА/стронг-билдер: инварианты', () => {
  it('матрица режимов/целей/уровней/частот/ПМ', () => {
    for (const mode of modes) {
      for (const goal of goals) {
        for (const level of levels) {
          for (const d of days) {
            for (const wm of workMaxes) {
              const label = `${mode}/${goal}/${level}/${d}d/${Object.keys(wm).length}pm`;
              let plan: any;
              try {
                plan = buildStrengthSportPlan({
                  mode,
                  goal,
                  level,
                  weeks: goal === 'peaking' ? 8 : 4,
                  daysPerWeek: d,
                  workMax: wm,
                  equipment: ['barbell'],
                  sex: 'female',
                  age: level === 'beginner' ? 15 : 30,
                  startDate: '2026-10-01',
                  competitionDate: goal === 'peaking' ? '2026-12-20' : undefined,
                } as any);
              } catch (e: any) {
                throw new Error(`${label}: ${e?.message || e}`);
              }
              checkPlan(plan, label);
            }
          }
        }
      }
    }
  }, 60000);

  it('пустой и отрицательный ПМ не дают NaN/отрицательных весов', () => {
    const plan = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { snatch: -10, cleanJerk: NaN, backSquat: 0 } as any,
      equipment: [],
    } as any);
    checkPlan(plan, 'negative/NaN');
    expect(plan.validation?.ok).toBe(true);
  });
});
