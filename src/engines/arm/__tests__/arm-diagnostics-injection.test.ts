import { beforeEach, describe, it, expect, vi } from 'vitest';
import { buildArmPlan } from '../arm-builder.engine';
import { finalizeArmPlan } from '../arm-finalize.engine';
import {
  injectArmCorrections,
  pushArmPlanHistory,
  loadArmPlanHistory,
  clearArmPlanHistory,
  restoreArmPlanHistory,
  ARM_PLAN_HISTORY_KEY,
  ARM_PLAN_HISTORY_CAP,
} from '../arm-diagnostics-injection.engine';
import type { ArmWeakPoint } from '../arm-biomechanics.engine';

function basePlan(level = 'intermediate', pattern = 'arm_3_full') {
  const p = buildArmPlan({
    discipline: 'armwrestling',
    patternId: pattern,
    level,
    goal: 'strength',
    technique: 'toproll',
    weeks: 4,
    gripFocus: 'support',
  } as any);
  return finalizeArmPlan(p, { level });
}

describe('arm-diagnostics-injection', () => {
  it('пусто → 0', () => {
    const plan = basePlan();
    const res = injectArmCorrections(plan, []);
    expect(res.injected).toBe(0);
  });
  it('1 точка → 3× в подходящий день (pron_open → TablePronation)', () => {
    const plan = basePlan();
    const beforeSets = plan.weeks[0].sessions.reduce((a, s) => a + s.exercises.reduce((aa, e) => aa + e.sets, 0), 0);
    const res = injectArmCorrections(plan, ['pron_open' as ArmWeakPoint]);
    expect(res.injected).toBe(1);
    expect(res.notes[0]).toContain('pron_open');
    const afterSets = res.plan.weeks[0].sessions.reduce((a, s) => a + s.exercises.reduce((aa, e) => aa + e.sets, 0), 0);
    expect(afterSets).toBe(beforeSets + 3);
    // вставленный ex есть (pronation_cable или альтернатива pronation_sledge)
    const found = res.plan.weeks[0].sessions.some((s) =>
      s.exercises.some((e) =>
        ['pronation_cable', 'pronation_sledge', 'pronation_strap', 'indian_clubs'].includes(e.exerciseId || ''),
      ),
    );
    expect(found).toBe(true);
    const injected = res.plan.weeks[0].sessions
      .flatMap((s) => s.exercises)
      .find(
        (e) =>
          e.provenance === 'diagnostic' &&
          ['pronation_cable', 'pronation_sledge', 'pronation_strap', 'indian_clubs'].includes(e.exerciseId || ''),
      );
    expect(injected?.provenance).toBe('diagnostic');
    expect(injected?.loadMode).toBeTruthy();
    expect(injected?.workSets.every((set) => set.weight === 0)).toBe(true);
  });
  it('dedup: второй раз тот же — skip или альтернатива', () => {
    const plan = basePlan();
    const r1 = injectArmCorrections(plan, ['pron_open' as ArmWeakPoint]);
    const r2 = injectArmCorrections(r1.plan, ['pron_open' as ArmWeakPoint]);
    expect(r1.injected).toBe(1);
    // второй раз — либо инъекция альтернативы, либо skip по dedup/бюджету/tendon
    expect(r2.injected + r2.skippedDup + r2.skippedBudget).toBeGreaterThanOrEqual(1);
    // per-session no duplicate ids (cross-session duplicates allowed)
    for (const sess of r2.plan.weeks[0].sessions) {
      const sids = sess.exercises.map((e) => e.exerciseId).filter(Boolean) as string[];
      expect(new Set(sids).size).toBe(sids.length);
    }
  });
  it('budget: превышение — skipBudget', () => {
    const plan = basePlan();
    const res = injectArmCorrections(plan, ['cup_start', 'cup_hold', 'rising_top'] as ArmWeakPoint[], { budget: 10 });
    expect(res.skippedBudget).toBeGreaterThan(0);
  });
  it('humerus guard: side_pin при side 6 — skipHumerus', () => {
    // соберём план где side уже 6
    const plan = basePlan();
    // искусственно накачаем side
    const wp = plan.weeks[0].sessions[0];
    wp.exercises.push({
      muscle: 'side_pressure',
      name: 'Боковое давление на блоке',
      role: 'primary',
      character: 'тяж',
      sets: 6,
      repsRange: [3, 6],
      rir: 2,
      workSets: [{ reps: 5, rir: 2, weight: 30 } as any],
    } as any);
    const res = injectArmCorrections(plan, ['side_pin' as ArmWeakPoint]);
    expect(res.skippedHumerus).toBeGreaterThan(0);
  });
  it('3 точки max, per-day ≤8, budget ok', () => {
    const plan = basePlan('advanced');
    const res = injectArmCorrections(plan, ['cup_start', 'pron_lock', 'back_drag'] as ArmWeakPoint[]);
    expect(res.injected).toBeGreaterThanOrEqual(2);
    expect(res.injected).toBeLessThanOrEqual(3);
    for (const sess of res.plan.weeks[0].sessions) expect(sess.exercises.length).toBeLessThanOrEqual(8);
  });
  it('side inject идёт в SidePress dayTag', () => {
    const plan = basePlan();
    const res = injectArmCorrections(plan, ['side_mid' as ArmWeakPoint]);
    expect(res.injected).toBe(1);
    const target = res.plan.weeks[0].sessions.find((s) =>
      s.exercises.some((e) =>
        ['side_press_cable', 'side_belt_table', 'side_press_table', 'table_pushdown_iso'].includes(e.exerciseId || ''),
      ),
    );
    expect(target).toBeTruthy();
  });
});

describe('arm-diagnostics-injection: журнал снимков плана (2026-12)', () => {
  beforeEach(() => {
    localStorage.removeItem(ARM_PLAN_HISTORY_KEY);
    localStorage.removeItem('he_arm_plan_saved');
    localStorage.removeItem('he_arm_last_plan');
  });

  it('push/load: raw JSON, соседние дубли не пишутся, хвост режется до cap 5', () => {
    expect(loadArmPlanHistory()).toEqual([]);
    expect(pushArmPlanHistory('{"a":1}')).toEqual(['{"a":1}']);
    expect(pushArmPlanHistory('{"a":1}')).toEqual(['{"a":1}']);
    for (let i = 2; i <= 7; i++) pushArmPlanHistory(JSON.stringify({ a: i }));
    const hist = loadArmPlanHistory();
    expect(hist).toHaveLength(ARM_PLAN_HISTORY_CAP);
    expect(hist.map((s) => JSON.parse(s).a)).toEqual([3, 4, 5, 6, 7]);
    // несоседний дубль допустим; cap меньше дефолтного работает
    pushArmPlanHistory('{"a":3}', 2);
    expect(loadArmPlanHistory().map((s) => JSON.parse(s).a)).toEqual([7, 3]);
  });

  it('битое хранилище / не-массив / нестроки безопасно → []', () => {
    localStorage.setItem(ARM_PLAN_HISTORY_KEY, '{broken');
    expect(loadArmPlanHistory()).toEqual([]);
    localStorage.setItem(ARM_PLAN_HISTORY_KEY, JSON.stringify({ x: 1 }));
    expect(loadArmPlanHistory()).toEqual([]);
    localStorage.setItem(ARM_PLAN_HISTORY_KEY, JSON.stringify(['{"a":1}', 42, null, '  ', '{"a":2}']));
    expect(loadArmPlanHistory()).toEqual(['{"a":1}', '{"a":2}']);
  });

  it('ошибки localStorage (quota/чтение) → []/null, clear не бросает', () => {
    const realSet = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === ARM_PLAN_HISTORY_KEY) throw new Error('QuotaExceededError');
      return realSet(k, v);
    });
    try {
      expect(pushArmPlanHistory('{"a":1}')).toEqual([]);
    } finally {
      spy.mockRestore();
    }
    const realGet = localStorage.getItem.bind(localStorage);
    const getSpy = vi.spyOn(localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === ARM_PLAN_HISTORY_KEY) throw new Error('SecurityError');
      return realGet(k);
    });
    try {
      expect(loadArmPlanHistory()).toEqual([]);
      expect(restoreArmPlanHistory(0)).toBeNull();
    } finally {
      getSpy.mockRestore();
    }
    expect(() => clearArmPlanHistory()).not.toThrow();
    localStorage.setItem(ARM_PLAN_HISTORY_KEY, '["x"]');
    clearArmPlanHistory();
    expect(loadArmPlanHistory()).toEqual([]);
  });

  it('restoreArmPlanHistory: битый снимок (не-JSON / null / массив / примитив) → null, хранилище не тронуто', () => {
    localStorage.setItem('he_arm_plan_saved', '{"cur":1}');
    localStorage.setItem('he_arm_last_plan', '{"cur":1}');
    for (const bad of ['not-json', '{broken', 'null', '[]', '42', '"str"']) {
      const rawHistory = JSON.stringify([bad]);
      localStorage.setItem(ARM_PLAN_HISTORY_KEY, rawHistory);
      expect(restoreArmPlanHistory(0)).toBeNull();
      expect(localStorage.getItem('he_arm_plan_saved')).toBe('{"cur":1}');
      expect(localStorage.getItem('he_arm_last_plan')).toBe('{"cur":1}');
      expect(localStorage.getItem(ARM_PLAN_HISTORY_KEY)).toBe(rawHistory);
    }
  });

  it('restoreArmPlanHistory: невалидная форма плана ({} / пустые weeks) → null, хранилище не тронуто', () => {
    localStorage.setItem('he_arm_plan_saved', '{"cur":1}');
    localStorage.setItem('he_arm_last_plan', '{"cur":1}');
    for (const bad of ['{}', '{"weeks":[]}', '{"plan":{"weeks":[]}}']) {
      const rawHistory = JSON.stringify([bad]);
      localStorage.setItem(ARM_PLAN_HISTORY_KEY, rawHistory);
      expect(restoreArmPlanHistory(0)).toBeNull();
      expect(localStorage.getItem('he_arm_plan_saved')).toBe('{"cur":1}');
      expect(localStorage.getItem('he_arm_last_plan')).toBe('{"cur":1}');
      expect(localStorage.getItem(ARM_PLAN_HISTORY_KEY)).toBe(rawHistory);
    }
  });

  it('restoreArmPlanHistory: принимает плоский план с weeks и обёртку {plan:{weeks}}', () => {
    const flat = JSON.stringify({ weeks: [{ week: 1 }], v: 1 });
    const wrapped = JSON.stringify({ plan: { weeks: [{ week: 1 }], v: 2 }, meta: true });
    localStorage.setItem(ARM_PLAN_HISTORY_KEY, JSON.stringify([flat, wrapped]));
    expect(restoreArmPlanHistory(1)).toBe(wrapped);
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(wrapped);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(wrapped);
    expect(loadArmPlanHistory()).toEqual([flat]);
  });

  it('restoreArmPlanHistory: сбой записи (quota/throw) → null, полу-записи откатываются', () => {
    const s1 = JSON.stringify({ v: 1, weeks: [{ week: 1 }] });
    const s2 = JSON.stringify({ v: 2, weeks: [{ week: 1 }] });
    const histRaw = JSON.stringify([s1, s2]);
    localStorage.setItem(ARM_PLAN_HISTORY_KEY, histRaw);
    localStorage.setItem('he_arm_plan_saved', '{"cur":1}');
    localStorage.setItem('he_arm_last_plan', '{"cur":1}');
    const realSet = localStorage.setItem.bind(localStorage);
    for (const failKey of ['he_arm_plan_saved', 'he_arm_last_plan', ARM_PLAN_HISTORY_KEY]) {
      const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
        if (k === failKey) throw new Error('QuotaExceededError');
        return realSet(k, v);
      });
      try {
        expect(restoreArmPlanHistory(1)).toBeNull();
      } finally {
        spy.mockRestore();
      }
      expect(localStorage.getItem('he_arm_plan_saved')).toBe('{"cur":1}');
      expect(localStorage.getItem('he_arm_last_plan')).toBe('{"cur":1}');
      expect(localStorage.getItem(ARM_PLAN_HISTORY_KEY)).toBe(histRaw);
    }
  });

  it('restoreArmPlanHistory(idx): пишет saved+last_plan, срезает стек до idx, невалидный idx → null', () => {
    const s0 = JSON.stringify({ v: 0, weeks: [{ week: 1 }] });
    const s1 = JSON.stringify({ v: 1, weeks: [{ week: 1 }] });
    const s2 = JSON.stringify({ v: 2, weeks: [{ week: 1 }] });
    pushArmPlanHistory(s0);
    pushArmPlanHistory(s1);
    pushArmPlanHistory(s2);
    expect(restoreArmPlanHistory(-1)).toBeNull();
    expect(restoreArmPlanHistory(3)).toBeNull();
    expect(restoreArmPlanHistory(1)).toBe(s1);
    expect(localStorage.getItem('he_arm_plan_saved')).toBe(s1);
    expect(localStorage.getItem('he_arm_last_plan')).toBe(s1);
    expect(loadArmPlanHistory()).toEqual([s0]);
    expect(restoreArmPlanHistory(0)).toBe(s0);
    expect(loadArmPlanHistory()).toEqual([]);
    expect(localStorage.getItem(ARM_PLAN_HISTORY_KEY)).toBeNull();
  });
});
