/**
 * ta-plan-library-2026-12.test.ts — P2-6: менеджер сохранённых планов ТА/стронг.
 * Список/авто-имя/isCurrent, переименование (список + KEY), удаление, сводка, мусор.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  deleteSavedSSPlan,
  formatSSPlanSummary,
  listSavedSSPlans,
  renameSavedSSPlan,
} from '../strength-sport-plan-library.engine';
import { saveStrengthSportPlan } from '../strength-sport-storage';

const LIST_KEY = 'he_strength_sport_plans_v1';
const PLAN_KEY = 'he_strength_sport_plan_v1';

function mkPlan(id: string, over: any = {}): any {
  const mode = over.mode ?? 'weightlifting';
  const weeks = over.weeks ?? 4;
  const level = over.level ?? 'intermediate';
  const workMax = over.workMax ?? { snatch: 80, cleanJerk: 100 };
  return {
    id,
    mode,
    goal: 'strength',
    level,
    weeks,
    patternId: '',
    weeksData: [],
    workMax,
    rationale: [],
    inputSnapshot: {
      mode,
      goal: 'strength',
      level,
      weeks,
      daysPerWeek: 3,
      workMax,
      ...(over.snapshot ?? {}),
    },
    ...(over.plan ?? {}),
  };
}

const planA = () => mkPlan('plan-a', { mode: 'weightlifting', weeks: 4, level: 'intermediate' });
const planB = () =>
  mkPlan('plan-b', {
    mode: 'strongman',
    weeks: 6,
    level: 'advanced',
    workMax: { yokeWalk: 220 },
  });

describe('P2-6: библиотека сохранённых планов ТА/стронг', () => {
  let store: Record<string, string> = {};
  let orig: any;

  beforeEach(() => {
    orig = (globalThis as any).localStorage;
    store = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = String(v);
      },
      removeItem: (k: string) => delete store[k],
    } as any;
  });

  afterEach(() => {
    (globalThis as any).localStorage = orig;
  });

  it('listSavedSSPlans: порядок стора (newest-first), autoName, режим/недели, isCurrent у последнего', () => {
    expect(saveStrengthSportPlan(planA())).toBe(true);
    expect(saveStrengthSportPlan(planB())).toBe(true);

    const views = listSavedSSPlans();
    expect(views.map((v) => v.id)).toEqual(['plan-b', 'plan-a']);
    expect(views[0].autoName).toBe('ТА/стронг · Силовой экстрим · 6 нед · Продвинутый');
    expect(views[1].autoName).toBe('ТА/стронг · Тяжёлая атлетика · 4 нед · Средний');
    expect(views[0]).toMatchObject({ mode: 'strongman', weeks: 6, level: 'advanced', isCurrent: true });
    expect(views[1]).toMatchObject({ mode: 'weightlifting', weeks: 4, level: 'intermediate', isCurrent: false });
    expect(views[0].name).toBe(views[0].autoName);
    expect(typeof views[0].savedAt).toBe('string');
    expect(views[0].savedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('renameSavedSSPlan: имя пишется в список и в KEY для текущего плана', () => {
    saveStrengthSportPlan(planA());
    saveStrengthSportPlan(planB());

    expect(renameSavedSSPlan('plan-b', '  Мой план  ')).toBe(true);
    let views = listSavedSSPlans();
    expect(views.find((v) => v.id === 'plan-b')?.name).toBe('Мой план');
    expect(views.find((v) => v.id === 'plan-b')?.autoName).toBe('ТА/стронг · Силовой экстрим · 6 нед · Продвинутый');
    const list = JSON.parse(store[LIST_KEY]);
    expect(list.find((p: any) => p.id === 'plan-b').name).toBe('Мой план');
    expect(JSON.parse(store[PLAN_KEY]).name).toBe('Мой план');

    // Не-текущий план: имя в списке, но KEY (текущий plan-b) не перезаписывается.
    expect(renameSavedSSPlan('plan-a', 'Старый план')).toBe(true);
    views = listSavedSSPlans();
    expect(views.find((v) => v.id === 'plan-a')?.name).toBe('Старый план');
    expect(JSON.parse(store[PLAN_KEY]).id).toBe('plan-b');
    expect(JSON.parse(store[PLAN_KEY]).name).toBe('Мой план');

    // Пустое имя / несуществующий id → false.
    expect(renameSavedSSPlan('plan-a', '   ')).toBe(false);
    expect(renameSavedSSPlan('plan-a', '')).toBe(false);
    expect(renameSavedSSPlan('nope', 'Имя')).toBe(false);

    // Cap 80 символов.
    expect(renameSavedSSPlan('plan-a', 'x'.repeat(100))).toBe(true);
    expect(listSavedSSPlans().find((v) => v.id === 'plan-a')?.name.length).toBe(80);
  });

  it('deleteSavedSSPlan: удаляет из списка (и KEY у текущего), повторный вызов → false', () => {
    saveStrengthSportPlan(planA());
    saveStrengthSportPlan(planB());

    expect(deleteSavedSSPlan('plan-a')).toBe(true);
    expect(listSavedSSPlans().map((v) => v.id)).toEqual(['plan-b']);
    expect(deleteSavedSSPlan('plan-a')).toBe(false);

    expect(deleteSavedSSPlan('plan-b')).toBe(true);
    expect(listSavedSSPlans()).toEqual([]);
    expect(store[PLAN_KEY]).toBeUndefined();
    expect(deleteSavedSSPlan('plan-b')).toBe(false);
  });

  it('formatSSPlanSummary: режим/недели/тотал ПМ и top workMax, пустой workMax не падает', () => {
    const wl = formatSSPlanSummary(planA());
    expect(wl).toContain('Тяжёлая атлетика');
    expect(wl).toContain('4 нед');
    expect(wl).toContain('Средний');
    expect(wl).toContain('тотал ПМ 180 кг');
    expect(wl).toContain('рывок 80');
    expect(wl).toContain('толчок 100');

    const smTop = formatSSPlanSummary(planB());
    expect(smTop).toContain('Силовой экстрим');
    expect(smTop).toContain('6 нед');
    expect(smTop).toContain('топ ПМ: йок 220 кг');

    const emptyWm = formatSSPlanSummary(mkPlan('empty', { workMax: {} }));
    expect(emptyWm).toContain('Тяжёлая атлетика');
    expect(emptyWm).toContain('4 нед');
    expect(emptyWm).not.toContain('ПМ');

    expect(formatSSPlanSummary(null as any)).toBe('');
  });

  it('renameSavedSSPlan: квота на второй записи (KEY) откатывает список, частичного состояния нет', () => {
    saveStrengthSportPlan(planA());
    saveStrengthSportPlan(planB());
    const prevListRaw = store[LIST_KEY];
    const prevKeyRaw = store[PLAN_KEY];
    const savedLocal = (globalThis as any).localStorage;
    (globalThis as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        if (k === PLAN_KEY) {
          const e: any = new Error('QuotaExceededError');
          e.name = 'QuotaExceededError';
          throw e;
        }
        store[k] = String(v);
      },
      removeItem: (k: string) => delete store[k],
    } as any;
    let ok: boolean | undefined;
    try {
      ok = renameSavedSSPlan('plan-b', 'Новое имя');
    } finally {
      (globalThis as any).localStorage = savedLocal;
    }
    expect(ok).toBe(false);
    expect(store[LIST_KEY]).toBe(prevListRaw);
    expect(store[PLAN_KEY]).toBe(prevKeyRaw);
    expect(JSON.parse(store[PLAN_KEY]).name).toBeUndefined();
  });

  it('битый JSON / мусор в localStorage не бросает и даёт []', () => {
    store[LIST_KEY] = '{битое';
    store[PLAN_KEY] = 'не json';
    expect(() => listSavedSSPlans()).not.toThrow();
    expect(listSavedSSPlans()).toEqual([]);

    store[LIST_KEY] = JSON.stringify([null, 42, { id: 5 }, { id: 'no-mode', mode: 'wat' }, { foo: 1 }]);
    expect(listSavedSSPlans()).toEqual([]);
  });

  it('нет localStorage — безопасные пустые результаты, без throw', () => {
    (globalThis as any).localStorage = undefined;
    expect(() => listSavedSSPlans()).not.toThrow();
    expect(listSavedSSPlans()).toEqual([]);
    expect(renameSavedSSPlan('plan-a', 'Имя')).toBe(false);
    expect(deleteSavedSSPlan('plan-a')).toBe(false);
  });
});
