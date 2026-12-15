/**
 * combat-test-persistence.test.ts — G2/G7/G13: тест переживает сохранение.
 *
 *  - подтверждённый тест пишется в датированный журнал 1ПМ (`he_combat_1rm_v1`);
 *  - точные максимумы уходят в профиль (`settings.training.workMaxByExercise`,
 *    производный `workMax` — через `exerciseWorkMaxToMuscle`);
 *  - гидратация берёт `testWeekEvery/testWeekResults/workMaxByExercise` из
 *    снимка плана, поэтому remount/загрузка плана не просит вес заново.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildCombatPlan,
  combatPlanId,
  combatTestPersistenceFromSnapshot,
  mergeCombatTestWorkMax,
} from '../combat-builder.engine';
import { COMBAT_1RM_KEY, addCombat1Rm, loadCombat1Rm } from '../combat-1rm-journal';
import { getProfile, updateSection } from '../../../core/profile-manager';
import { exerciseWorkMaxToMuscle } from '../../workmax-exercises';
import { loadCombatPlans, saveCombatPlan } from '../combat-storage';

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  } as unknown as Storage;
};

describe('G2 · тест → журнал 1ПМ', () => {
  let store: Storage;
  beforeEach(() => {
    store = mem();
  });

  it('каждый подтверждённый id пишется в датированный журнал (source=test_week)', () => {
    const patch: Record<string, number> = { bench_bar: 102.5, squat: 150 };
    for (const [exerciseId, weightKg] of Object.entries(patch)) {
      expect(addCombat1Rm({ exerciseId, weightKg, reps: 1, source: 'test_week' }, store)).toMatchObject({
        exerciseId,
        weightKg,
        reps: 1,
        source: 'test_week',
      });
    }
    const entries = loadCombat1Rm(store);
    expect(entries.map((e) => e.exerciseId).sort()).toEqual(['bench_bar', 'squat']);
    expect(entries.find((e) => e.exerciseId === 'squat')?.weightKg).toBe(150);
    // дата дефолтная (локальная сегодня) — журнал датирован, не «вечный» максимум
    expect(entries.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date))).toBe(true);
  });

  it('невалидный вес не создаёт запись (честный отказ, а не 0 кг)', () => {
    expect(addCombat1Rm({ exerciseId: 'bench_bar', weightKg: 0 }, store)).toBeNull();
    expect(loadCombat1Rm(store)).toEqual([]);
    expect(store.getItem(COMBAT_1RM_KEY)).toBeNull();
  });
});

describe('G2 · тест → профиль settings.training', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('workMaxByExercise + производный workMax сохраняются в профиль', () => {
    const merged = { bench_bar: 102.5, squat: 150 };
    const prev = (getProfile()?.settings as any)?.training?.workMax || {};
    updateSection('training', {
      workMaxByExercise: merged,
      workMax: exerciseWorkMaxToMuscle(merged, prev),
    });
    const training = (getProfile()?.settings as any)?.training;
    expect(training.workMaxByExercise).toEqual(merged);
    // chest — max по упражнениям груди, quads — по приседу; прежние группы сохранены
    expect(training.workMax.chest).toBe(102.5);
    expect(training.workMax.quads).toBe(150);
  });

  it('патч теста вливается в существующую карту профиля, чужие максимумы не теряются', () => {
    updateSection('training', { workMaxByExercise: { bench_bar: 100, incline_bar: 60 } });
    const existing = (getProfile()?.settings as any)?.training?.workMaxByExercise;
    const merged = mergeCombatTestWorkMax(existing, { bench_bar: 105 });
    expect(merged).toEqual({ bench_bar: 105, incline_bar: 60 });
    updateSection('training', { workMaxByExercise: merged });
    expect((getProfile()?.settings as any)?.training?.workMaxByExercise).toEqual({
      bench_bar: 105,
      incline_bar: 60,
    });
  });
});

describe('G2 · id плана различает тестовую неделю', () => {
  const base = { discipline: 'mma', goal: 'power', level: 'intermediate', weeks: 6, daysPerWeek: 3 } as any;
  it('testWeekEvery > 0 входит в id; 0/undefined — старый id', () => {
    expect(combatPlanId({ ...base, testWeekEvery: 4 })).not.toBe(combatPlanId(base));
    expect(combatPlanId({ ...base, testWeekEvery: 0 })).toBe(combatPlanId(base));
    expect(combatPlanId({ ...base, testWeekEvery: 4 })).toBe(combatPlanId({ ...base, testWeekEvery: 4 }));
  });

  it('autoDeloadWeek > 0 входит в id; отсутствие — старый id', () => {
    expect(combatPlanId({ ...base, autoDeloadWeek: 3 })).not.toBe(combatPlanId(base));
    expect(combatPlanId({ ...base, autoDeloadWeek: 0 })).toBe(combatPlanId(base));
  });
});

describe('G2/G13 · гидратация из снимка плана', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('после save/load плана снимок сохраняет тестовые веса для гидратации', () => {
    const plan = buildCombatPlan({
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      bodyweight: 80,
      testWeekEvery: 4,
      testWeekResults: { bench_bar: 105 },
      workMaxByExercise: { bench_bar: 105 },
    } as any);
    saveCombatPlan(plan);
    const loaded = loadCombatPlans()[0];
    expect(combatTestPersistenceFromSnapshot(loaded.inputSnapshot)).toEqual({
      testWeekEvery: 4,
      testWeekResults: { bench_bar: 105 },
      workMaxByExercise: { bench_bar: 105 },
    });
  });

  it('берёт testWeekEvery/testWeekResults/workMaxByExercise, мусор отбрасывает', () => {
    expect(
      combatTestPersistenceFromSnapshot({
        testWeekEvery: 4,
        testWeekResults: { bench_bar: 105, squat: 150 },
        workMaxByExercise: { bench_bar: 105, squat: 150, bad: 'x', zero: 0 },
      }),
    ).toEqual({
      testWeekEvery: 4,
      testWeekResults: { bench_bar: 105, squat: 150 },
      workMaxByExercise: { bench_bar: 105, squat: 150 },
    });
  });

  it('пустой/битый снимок — нули и пустые карты (не выдумывает веса)', () => {
    expect(combatTestPersistenceFromSnapshot(null)).toEqual({
      testWeekEvery: 0,
      testWeekResults: {},
      workMaxByExercise: {},
    });
    expect(
      combatTestPersistenceFromSnapshot({ testWeekEvery: -2, testWeekResults: [], workMaxByExercise: 'x' }),
    ).toEqual({ testWeekEvery: 0, testWeekResults: {}, workMaxByExercise: {} });
  });
});
