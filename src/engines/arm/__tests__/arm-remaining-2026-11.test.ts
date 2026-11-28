import { describe, it, expect } from 'vitest';
import { acwrMultFor } from '../arm-pro5-core.engine';
import { computeArmPerMuscleACWR } from '../arm-acwr.engine';
import { armAcwrZone } from '../arm-diary-autoreg.engine';
import { ARM_MUSCLES } from '../arm-types';
import { canonicalizeArmMuscle, armTendonSetForExercises } from '../arm-tendon-sets.engine';
import { aggregateArmVolume } from '../arm-volume.engine';
import { ARM_VOLUME_LANDMARKS_DB, getArmLandmarks } from '../arm-volume-landmarks.engine';
import { ARM_MUSCLE_SG, ARM_MUSCLE_SIBLINGS } from '../arm-day-types';
import { ARM_BODY_REGION_MUSCLES } from '../arm-body-region.engine';
import { injectArmCorrections } from '../arm-diagnostics-injection.engine';
import { rebalanceArmIndirectOverflow } from '../arm-indirect-rebalance.engine';
import { shiftIsoDate } from '../../../core/local-date';

// ─── 1. ACWR: один метод (EWMA training-load.engine) ───
function diaryDay(n: number, rpe: number, mins = 60) {
  return { dateIso: `2026-01-${String(n).padStart(2, '0')}`, srpe: rpe, durationMin: mins };
}

describe('arm ACWR: канон EWMA для плана и дневника', () => {
  it('ровная нагрузка → ok, скачок ×3 за неделю → danger', () => {
    const steady = acwrMultFor({
      diary: Array.from({ length: 28 }, (_, i) => diaryDay(i + 1, 5)),
    });
    expect(steady.zone).toBe('ok');
    expect(steady.ratio).toBeCloseTo(1, 2);
    expect(steady.mult).toBe(1);

    const jump = acwrMultFor({
      diary: [
        ...Array.from({ length: 21 }, (_, i) => diaryDay(i + 1, 5)),
        ...Array.from({ length: 7 }, (_, i) => diaryDay(i + 22, 15)),
      ],
    });
    expect(jump.zone).toBe('danger');
    expect(jump.ratio!).toBeGreaterThan(1.5);
    expect(jump.mult).toBe(0.65);
    expect(jump.note).toContain('EWMA');
  });

  it('per-muscle ACWR тоже EWMA: скачок → danger, ровный фон → ok', () => {
    const refIso = '2026-03-28';
    const sess = (daysAgo: number, sets: number) => ({
      date: shiftIsoDate(refIso, -daysAgo),
      exercises: [{ muscle: 'pronators', sets: new Array(sets).fill({}) }],
    });
    const spike = computeArmPerMuscleACWR([sess(1, 10), sess(20, 2)], refIso);
    expect(spike['pronators'].zone).toBe('danger');

    const even = computeArmPerMuscleACWR(
      [1, 8, 15, 22, 28].map((daysAgo) => sess(daysAgo, 4)),
      refIso,
    );
    expect(even['pronators'].zone).toBe('ok');
  });

  it('armAcwrZone — зона по готовому ratio, без деления средних', () => {
    expect(armAcwrZone(2)).toBe('danger');
    expect(armAcwrZone(1.4)).toBe('caution');
    expect(armAcwrZone(1)).toBe('ok');
  });

  it('тонкая хроника (lowBase) не отправляет первую неделю в делод', () => {
    // 8 записей за 2 дня: хроника почти нулевая, канон помечает lowBase.
    const diary = Array.from({ length: 8 }, (_, i) => diaryDay(1 + (i % 2), 15));
    const r = acwrMultFor({ diary });
    expect(r.zone).not.toBe('danger');
    expect(r.mult).toBeGreaterThanOrEqual(0.85);
    expect(String(r.note || '')).toContain('lowBase');
  });
});

// ─── 2. biceps_short: только legacy-алиас ───
describe('biceps_short вне планирующих данных', () => {
  it('канонизация сохраняет сеты в biceps_long и не теряет объём', () => {
    expect(canonicalizeArmMuscle('biceps_short')).toBe('biceps_long');
    const agg = aggregateArmVolume([
      {
        sessions: [
          {
            exercises: [{ muscle: 'biceps_short', sets: 3, movementPattern: 'bicep_curl' }],
          },
        ],
      },
    ] as any);
    expect(agg.biceps_long.directSets).toBe(3);
    expect(agg.biceps_short).toBeUndefined();
  });

  it('планирующие таблицы без short; getArmLandmarks не падает', () => {
    expect((ARM_MUSCLES as readonly string[]).includes('biceps_short')).toBe(false);
    expect(ARM_MUSCLE_SG.biceps_short).toBeUndefined();
    expect(ARM_MUSCLE_SIBLINGS.biceps_short).toBeUndefined();
    expect((ARM_MUSCLE_SIBLINGS.biceps_long || []).includes('biceps_short')).toBe(false);
    expect(ARM_BODY_REGION_MUSCLES.biceps_short).toBeUndefined();
    for (const lvl of ['beginner', 'intermediate', 'advanced', 'enhanced'] as const) {
      expect(ARM_VOLUME_LANDMARKS_DB[lvl].biceps_short).toBeUndefined();
    }
    // Legacy-алиас канонизируется: границы семейства, а не generic-fallback.
    expect(getArmLandmarks('intermediate', 'biceps_short')).toEqual(getArmLandmarks('intermediate', 'biceps_long'));
  });
  it('legacy-упражнение biceps_short режется indirect-балансом как biceps_long', () => {
    const plan: any = {
      weeks: [
        {
          week: 1,
          sessions: [
            {
              sessionTag: 'Grip',
              exercises: [
                {
                  muscle: 'biceps_short',
                  role: 'accessory',
                  sets: 6,
                  workSets: Array.from({ length: 6 }, () => ({ reps: 8, rir: 3, weight: 0 })),
                  provenance: 'catalog',
                },
              ],
            },
          ],
        },
      ],
      mrvByMuscle: { biceps_long: 4 },
      rationale: [],
    };
    rebalanceArmIndirectOverflow(plan, 'intermediate');
    expect(plan.weeks[0].sessions[0].exercises[0].sets).toBeLessThan(6);
  });
});

// ─── 3. Ребаланс после хаб-инъекции ───
function mkExercise(muscle: string, sets: number, movementPattern?: string) {
  return {
    muscle,
    name: `ex_${muscle}`,
    role: 'accessory',
    character: 'памп',
    sets,
    repsRange: [8, 12],
    rir: 2,
    workSets: Array.from({ length: sets }, () => ({ reps: 10, rir: 2, weight: 10 })),
    movementPattern,
  } as any;
}

function mkInjectionPlan() {
  return {
    pattern: { id: 'arm_test' },
    weeks: [
      {
        week: 1,
        phase: 'accumulation',
        sessions: [
          {
            day: 1,
            weekOffset: 0,
            character: 'тяж',
            sessionTag: 'TablePronation',
            exercises: [mkExercise('pronators', 5, 'pronation'), mkExercise('wrist_flexors', 2, 'cupping')],
          },
        ],
      },
    ],
    rotationMuscleVolume: {},
    rationale: [] as string[],
    level: 'intermediate',
    discipline: 'armwrestling',
    mrvByMuscle: { pronators: 7, wrist_flexors: 99 },
    weeklyVolume: { 1: {} },
  } as any;
}

describe('rebalance после инъекции диагностики', () => {
  it('прямой ребаланс срезает effective-перегруз до MRV', () => {
    const plan = mkInjectionPlan();
    plan.weeks[0].sessions[0].exercises.push(mkExercise('pronators', 5, 'pronation'));
    rebalanceArmIndirectOverflow(plan, 'intermediate');
    const agg = aggregateArmVolume([plan.weeks[0]]);
    expect(agg.pronators.directSets).toBeLessThan(10);
    expect(agg.pronators.directSets).toBeLessThanOrEqual(7);
    expect(plan.rationale.join(' ')).toContain('indirect-aware');
  });

  it('инъекция → rebalance → weeklyVolume/tendonBudget пересчитаны, sets===workSets', () => {
    const before = aggregateArmVolume([mkInjectionPlan().weeks[0]]);
    expect(before.pronators.directSets).toBe(5);

    const res = injectArmCorrections(mkInjectionPlan(), ['pron_open'], {
      level: 'intermediate',
      weekIdxs: [0],
      targetSets: { pron_open: 4 },
    });
    expect(res.injected).toBe(1);

    const week = res.plan.weeks[0];
    const agg = aggregateArmVolume([week]);
    // 5 прямых сетов до + 4 инъецированных = 9; после ребаланса — ≤ MRV 7.
    expect(agg.pronators.directSets).toBeLessThan(9);
    expect(agg.pronators.directSets).toBeLessThanOrEqual(7);
    // Доза осознанной коррекции не режется ребалансом (protectDiagnostic).
    const injected = week.sessions
      .flatMap((s) => s.exercises)
      .find((e) => e.provenance === 'diagnostic' && e.muscle === 'pronators')!;
    expect(injected.sets).toBe(4);

    expect(res.plan.weeklyVolume![1].pronators.directSets).toBe(agg.pronators.directSets);
    const budget = res.plan.tendonBudget![1];
    expect(budget).toBeTruthy();
    const exercises = week.sessions.flatMap((s) => s.exercises);
    expect(budget.totalSets).toBe(armTendonSetForExercises(exercises as any).totalSets);
    for (const sess of week.sessions) {
      for (const ex of sess.exercises) expect(ex.sets).toBe(ex.workSets.length);
    }
    expect(res.notes.some((n) => n.includes('после ребаланса остался effective-перегруз'))).toBe(false);
  });
});
