/**
 * combat-mev-calibration.test.ts — C-P1-6: планировочная калибровка ориентиров
 * объёма по прошлым планам (не медицинская норма), санитизация и Storage.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  COMBAT_MEV_CALIBRATION_KEY,
  COMBAT_MEV_CALIBRATION_MAX_SETS,
  calibrateCombatMevFromPlans,
  clearCombatMevCalibration,
  loadCombatMevCalibration,
  sanitizeCombatMevCalibration,
  saveCombatMevCalibration,
} from '../combat-mev-calibration';
import type { CombatPlan } from '../combat.types';

function mkPlan(weeksData: any[]): CombatPlan {
  return {
    id: 'cb_cal',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: weeksData.length,
    patternId: 'combat_3',
    rationale: [],
    weeksData,
  } as any;
}

const ex = (group: string, pattern: string, sets: number, workSetsLen?: number) => ({
  id: `${group}_${pattern}`,
  name: `${group} ${pattern}`,
  group,
  pattern,
  sets,
  ...(workSetsLen != null
    ? { workSets: Array.from({ length: workSetsLen }, () => ({ reps: 5, rir: 2, weight: 20 })) }
    : {}),
});

describe('combat-mev-calibration · калибровка по прошлым планам', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('observed max по рабочим неделям, skip делод/тапер, масштаб 0.8–1.2 от base.mav', () => {
    const planA = mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            exercises: [
              ex('neck', 'isolation', 12, 12), // neck 12
              ex('grip', 'isolation', 8, 8), // grip 8
              ex('core', 'rotation', 14), // rotational 14
              ex('legs', 'plyo', 4), // plyo 4 (не legs)
              ex('legs', 'squat', 6), // legs 6
              ex('chest', 'horizontal_push', 6), // push 6
              ex('shoulders', 'vertical_push', 6), // push +6 = 12
              ex('back', 'horizontal_pull', 12), // pull 12
              ex('arms', 'isolation', 20), // вне ориентиров — игнор
              ex('traps', 'isolation', 20), // вне ориентиров — игнор
            ],
          },
        ],
      },
      {
        week: 2,
        phase: 'accumulation',
        sessions: [{ exercises: [ex('neck', 'isolation', 5), ex('core', 'rotation', 6)] }],
      },
      {
        week: 3,
        phase: 'deload',
        deload: true,
        sessions: [{ exercises: [ex('neck', 'isolation', 40), ex('grip', 'isolation', 40)] }],
      },
      {
        week: 4,
        phase: 'taper',
        taper: true,
        sessions: [{ exercises: [ex('neck', 'isolation', 40), ex('legs', 'squat', 40)] }],
      },
    ]);
    const planB = mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [{ exercises: [ex('neck', 'isolation', 4), ex('core', 'rotation', 6)] }],
      },
    ]);

    const cal = calibrateCombatMevFromPlans([planA, planB], 'intermediate');
    expect(cal).toEqual({
      // base intermediate: neck 6/8/12 ×1.2 → 7/10/14
      neck: { mev: 7, mav: 10, mrv: 14 },
      // grip 6/10/16 ×0.8 → 5/8/13
      grip: { mev: 5, mav: 8, mrv: 13 },
      // rotational 6/10/14 ×1.2 → 7/12/17
      rotational: { mev: 7, mav: 12, mrv: 17 },
      // plyo 3/5/8 ×0.8 → 2/4/6
      plyo: { mev: 2, mav: 4, mrv: 6 },
      // legs 8/12/18 ×0.8 (clamp снизу) → 6/10/14
      legs: { mev: 6, mav: 10, mrv: 14 },
      // push 8/12/18 ×1.0 → без изменений (включён для прозрачности)
      push: { mev: 8, mav: 12, mrv: 18 },
      // pull 8/12/18 ×1.0
      pull: { mev: 8, mav: 12, mrv: 18 },
    });
    expect(cal.unilateral).toBeUndefined();
    for (const lm of Object.values(cal)) {
      expect(lm.mev).toBeLessThanOrEqual(lm.mav);
      expect(lm.mav).toBeLessThanOrEqual(lm.mrv);
      expect(lm.mev).toBeGreaterThan(0);
    }
  });

  it('workSets.length приоритетнее ex.sets; пустые/делод-планы → {}', () => {
    const plan = mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            exercises: [
              {
                id: 'n',
                name: 'n',
                group: 'neck',
                pattern: 'isolation',
                sets: 99,
                workSets: Array(3).fill({ reps: 5, rir: 2, weight: 5 }),
              },
            ],
          },
        ],
      },
    ]);
    const cal = calibrateCombatMevFromPlans([plan], 'intermediate');
    // observed 3 / base.mav 8 = 0.375 → clamp 0.8 → 6/8/12 ×0.8 = 5/6/10
    expect(cal).toEqual({ neck: { mev: 5, mav: 6, mrv: 10 } });

    const onlyDeload = mkPlan([
      { week: 1, phase: 'deload', deload: true, sessions: [{ exercises: [ex('neck', 'isolation', 50)] }] },
      { week: 2, phase: 'taper', taper: true, sessions: [{ exercises: [ex('neck', 'isolation', 50)] }] },
    ]);
    expect(calibrateCombatMevFromPlans([onlyDeload], 'intermediate')).toEqual({});
    expect(calibrateCombatMevFromPlans([], 'intermediate')).toEqual({});
    expect(calibrateCombatMevFromPlans(null as any, 'beginner')).toEqual({});
  });

  it('unilateral: выпады (group legs + pattern lunge) дают отдельный ориентир, не legs', () => {
    const plan = mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        sessions: [{ exercises: [ex('legs', 'lunge', 5), ex('legs', 'squat', 6)] }],
      },
    ]);
    const cal = calibrateCombatMevFromPlans([plan], 'intermediate');
    // unilateral: 5 / base.mav 8 = 0.625 → clamp 0.8 → 4/8/12 ×0.8 = 3/6/10
    expect(cal.unilateral).toEqual({ mev: 3, mav: 6, mrv: 10 });
    // legs: 6 / 12 = 0.5 → clamp 0.8 → 8/12/18 ×0.8 = 6/10/14
    expect(cal.legs).toEqual({ mev: 6, mav: 10, mrv: 14 });
  });

  it('недели в сезоне (inSeason) исключены из калибровки', () => {
    const plan = mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        inSeason: true,
        sessions: [{ exercises: [ex('neck', 'isolation', 30, 30)] }],
      },
      { week: 2, phase: 'accumulation', sessions: [{ exercises: [ex('neck', 'isolation', 4, 4)] }] },
    ]);
    const cal = calibrateCombatMevFromPlans([plan], 'intermediate');
    // observed max = 4 (не 30 из inSeason) → 4/8 = 0.5 → clamp 0.8 → 6/8/12 ×0.8 = 5/6/10
    expect(cal).toEqual({ neck: { mev: 5, mav: 6, mrv: 10 } });
    const onlySeason = mkPlan([
      {
        week: 1,
        phase: 'accumulation',
        inSeason: true,
        sessions: [{ exercises: [ex('neck', 'isolation', 30, 30)] }],
      },
    ]);
    expect(calibrateCombatMevFromPlans([onlySeason], 'intermediate')).toEqual({});
  });
});

describe('combat-mev-calibration · sanitize + storage', () => {
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('sanitize: конечные неотрицательные, [0, 40], mev<=mav<=mrv, плохие группы игнорируются', () => {
    expect(sanitizeCombatMevCalibration(null)).toEqual({});
    expect(sanitizeCombatMevCalibration([])).toEqual({});
    const clean = sanitizeCombatMevCalibration({
      neck: { mev: 10, mav: 5, mrv: 8 }, // выравнивается вверх → 10/10/10
      grip: { mev: 0, mav: 5, mrv: 8 }, // нижняя граница 0 допустима
      legs: { mev: '8', mav: '12', mrv: '18' },
      push: { mev: 4.6, mav: 4.1, mrv: 3.2 }, // 5/5/5
      back: { mev: NaN, mav: 5, mrv: 8 },
      foo: { mev: 1, mav: 2, mrv: 3 }, // неизвестная группа
      plyo: { mev: 3, mav: 5 }, // нет mrv
      rotational: 'bad',
    });
    expect(clean).toEqual({
      neck: { mev: 10, mav: 10, mrv: 10 },
      grip: { mev: 0, mav: 5, mrv: 8 },
      legs: { mev: 8, mav: 12, mrv: 18 },
      push: { mev: 5, mav: 5, mrv: 5 },
    });
  });

  it('sanitize: технический кламп [0, 40]; отрицательные/NaN/Infinity отбрасываются', () => {
    const clean = sanitizeCombatMevCalibration({
      neck: { mev: 45, mav: 50, mrv: 99 }, // → 40/40/40
      grip: { mev: 5, mav: 50, mrv: 41 }, // → 5/40/40
      legs: { mev: 8, mav: 12, mrv: 80 }, // → 8/12/40
      push: { mev: '2', mav: '3.6', mrv: '41' }, // → 2/4/40
      back: { mev: -1, mav: 5, mrv: 8 }, // отрицательное → группа отброшена
      rotational: { mev: 4, mav: -5, mrv: 8 }, // отрицательное → группа отброшена
      plyo: { mev: 4, mav: 8, mrv: Infinity }, // не конечное → группа отброшена
      unilateral: { mev: NaN, mav: 2, mrv: 3 }, // NaN → группа отброшена
    });
    expect(clean).toEqual({
      neck: { mev: 40, mav: 40, mrv: 40 },
      grip: { mev: 5, mav: 40, mrv: 40 },
      legs: { mev: 8, mav: 12, mrv: 40 },
      push: { mev: 2, mav: 4, mrv: 40 },
    });
    for (const lm of Object.values(clean)) {
      expect(lm.mev).toBeGreaterThanOrEqual(0);
      expect(lm.mrv).toBeLessThanOrEqual(COMBAT_MEV_CALIBRATION_MAX_SETS);
      expect(lm.mev).toBeLessThanOrEqual(lm.mav);
      expect(lm.mav).toBeLessThanOrEqual(lm.mrv);
    }
  });

  it('save/load/clear: безопасно к битому JSON и пустому значению', () => {
    expect(loadCombatMevCalibration()).toBeNull();
    const cal = { neck: { mev: 6, mav: 8, mrv: 12 }, push: { mev: 8, mav: 12, mrv: 18 } };
    expect(saveCombatMevCalibration(cal)).toBe(true);
    expect(loadCombatMevCalibration()).toEqual(cal);

    localStorage.setItem(COMBAT_MEV_CALIBRATION_KEY, '{oops');
    expect(loadCombatMevCalibration()).toBeNull();

    expect(saveCombatMevCalibration({ grip: { mev: -5, mav: 8, mrv: 12 } } as any)).toBe(true);
    expect(loadCombatMevCalibration()).toBeNull();

    expect(saveCombatMevCalibration(cal)).toBe(true);
    clearCombatMevCalibration();
    expect(loadCombatMevCalibration()).toBeNull();
    expect(localStorage.getItem(COMBAT_MEV_CALIBRATION_KEY)).toBeNull();
  });
});
