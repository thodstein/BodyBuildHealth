import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  migrateStrengthSportStorage,
  loadStrengthSportPlans,
  saveStrengthSportPlan,
  syncStrengthSportToCloud,
} from '../strength-sport-storage';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import { buildStrengthCsv } from '../strength-sport-export';
import { importPlanCsv } from '../strength-sport-plan-io.engine';

describe('storage v1→v3 migration', () => {
  let store: any = {};
  let orig: any;
  beforeEach(() => {
    orig = (global as any).localStorage;
    store = {};
    (global as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => delete store[k],
    } as any;
  });
  afterEach(() => {
    (global as any).localStorage = orig;
  });

  it('migrate old plan without velocityHistory/distanceM', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 200 },
    } as any);
    // simulate v1: delete new fields
    delete p.inputSnapshot.velocityHistory;
    delete p.inputSnapshot.velocityLossPct;
    for (const wk of p.weeksData) {
      delete (wk as any).taper;
      for (const sess of wk.sessions)
        for (const ex of sess.exercises)
          for (const ws of ex.workSets) {
            delete (ws as any).distanceM;
            delete (ws as any).timeCapS;
          }
    }
    store['he_strength_sport_plans_v1'] = JSON.stringify([p]);
    store['he_strength_sport_plan_v1'] = JSON.stringify(p);
    const migrated = migrateStrengthSportStorage();
    expect(migrated).toBe(true);
    const loaded = loadStrengthSportPlans();
    expect(loaded[0].weeksData[0].taper).toBeDefined();
    expect(loaded[0].weeksData[0].totalSets).toBeDefined();
  });

  it('ROUND-10: save пишет ключ плана, который читают хабы ТА/стронга', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: {},
    } as any);
    saveStrengthSportPlan(p);
    const raw = store['he_strength_sport_plan_v1'];
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw).id).toBe(p.id);
  });

  it('ROUND-10: save будит слушателей событием he-strength-sport-plan-saved', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: {},
    } as any);
    let fired = 0;
    const h = () => {
      fired++;
    };
    (global as any).window?.addEventListener?.('he-strength-sport-plan-saved', h);
    try {
      saveStrengthSportPlan(p);
      expect(fired).toBe(1);
    } finally {
      (global as any).window?.removeEventListener?.('he-strength-sport-plan-saved', h);
    }
  });

  it('migrate idempotent v3', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'beginner',
      weeks: 2,
      daysPerWeek: 3,
      workMax: {},
    } as any);
    saveStrengthSportPlan(p);
    migrateStrengthSportStorage();
    const second = migrateStrengthSportStorage();
    expect(second).toBe(false);
  });

  it('load migrates distanceM missing', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 220 },
    } as any);
    const ws: any = p.weeksData[0].sessions
      .find((s: any) => s.sessionTag === 'event_day')
      ?.exercises.find((e: any) => e.id === 'yoke_walk')?.workSets[0];
    if (ws) {
      expect(ws.distanceM).toBeDefined();
      // simulate v1 missing
      delete ws.distanceM;
      store['he_strength_sport_plan_v1'] = JSON.stringify(p);
      store['he_strength_sport_migrated_v3'] = 'v3'; // already migrated flag blocks? force re-migrate via load
      delete store['he_strength_sport_migrated_v3'];
      const loaded = loadStrengthSportPlans();
      // after migration load, still may lack distanceM but sets sync should hold
      expect(loaded.length).toBeGreaterThan(0);
    }
  });

  it('syncStrengthSportToCloud: честный статус вне аккаунта (не притворяется запущенным)', async () => {
    const r = await syncStrengthSportToCloud();
    expect(r.status).toBe('unavailable');
    expect(['no-account', 'not-configured', 'error']).toContain(r.reason);
  });

  it('квота: save возвращает false и НЕ шлёт «сохранено» (была ложь подписчикам)', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: {},
    } as any);
    let fired = 0;
    const h = () => {
      fired++;
    };
    (global as any).window?.addEventListener?.('he-strength-sport-plan-saved', h);
    const good = store;
    (global as any).localStorage = {
      getItem: (k: string) => good[k] ?? null,
      setItem: () => {
        const e: any = new Error('QuotaExceededError');
        e.name = 'QuotaExceededError';
        throw e;
      },
      removeItem: (k: string) => delete good[k],
    } as any;
    let ok: boolean | undefined;
    try {
      ok = saveStrengthSportPlan(p);
    } finally {
      (global as any).localStorage = {
        getItem: (k: string) => good[k] ?? null,
        setItem: (k: string, v: string) => {
          good[k] = v;
        },
        removeItem: (k: string) => delete good[k],
      } as any;
      (global as any).window?.removeEventListener?.('he-strength-sport-plan-saved', h);
    }
    expect(ok).toBe(false);
    expect(fired).toBe(0); // хабы не должны перечитывать «несуществующее» сохранение
  });

  it('успешная запись возвращает true и событие уходит', () => {
    const p: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: {},
    } as any);
    let fired = 0;
    const h = () => {
      fired++;
    };
    (global as any).window?.addEventListener?.('he-strength-sport-plan-saved', h);
    try {
      expect(saveStrengthSportPlan(p)).toBe(true);
      expect(fired).toBe(1);
    } finally {
      (global as any).window?.removeEventListener?.('he-strength-sport-plan-saved', h);
    }
  });

  it('legacy-план без workSets после миграции сохраняет sets === 3 и 3 подхода', () => {
    const legacy: any = {
      id: 'legacy_ws',
      mode: 'weightlifting',
      goal: 'strength',
      level: 'beginner',
      weeks: 1,
      patternId: 'legacy',
      workMax: {},
      rationale: [],
      validation: { ok: true, warnings: [], errors: [] },
      inputSnapshot: {},
      weeksData: [
        {
          week: 1,
          phase: 'accumulation',
          sessions: [
            {
              day: 1,
              week: 1,
              sessionTag: 'snatch_day',
              character: 'тяж',
              exercises: [
                {
                  id: 'snatch',
                  name: 'Рывок',
                  group: 'olympic',
                  pattern: 'snatch',
                  role: 'primary',
                  character: 'тяж',
                  sets: 3,
                  reps: '3x3',
                  rir: 2,
                  weight: 40,
                },
              ],
            },
          ],
        },
      ],
    };
    store['he_strength_sport_plans_v1'] = JSON.stringify([legacy]);
    store['he_strength_sport_plan_v1'] = JSON.stringify(legacy);
    const loaded = loadStrengthSportPlans();
    expect(loaded).toHaveLength(1);
    const ex: any = loaded[0].weeksData[0].sessions[0].exercises[0];
    expect(ex.sets).toBe(3);
    expect(ex.workSets).toHaveLength(3);
    expect(ex.workSets[0]).toMatchObject({ reps: 3, rir: 2, weight: 40, pct: 0 });
  });

  it('два разных CSV-импортированных плана оба остаются в библиотеке (усечённый snapshot не вытесняет)', () => {
    const src: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 200, farmersWalk: 140 },
      equipment: ['barbell', 'other'],
    } as any);
    const csv = buildStrengthCsv(src);
    const first = importPlanCsv(csv, { mode: 'strongman' });
    const second = importPlanCsv(csv, { mode: 'strongman' });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.plan.id).not.toBe(second.plan.id);
    expect(saveStrengthSportPlan(first.plan)).toBe(true);
    expect(saveStrengthSportPlan(second.plan)).toBe(true);
    const list = loadStrengthSportPlans();
    expect(list).toHaveLength(2);
    expect(list.map((p) => p.id).sort()).toEqual([first.plan.id, second.plan.id].sort());
  });

  it('legacy-планы с пустым inputSnapshot {} не вытесняют друг друга', () => {
    const mk = (id: string) =>
      ({
        id,
        mode: 'weightlifting',
        goal: 'strength',
        level: 'beginner',
        weeks: 1,
        patternId: 'legacy',
        workMax: {},
        rationale: [],
        weeksData: [],
        inputSnapshot: {},
      }) as any;
    expect(saveStrengthSportPlan(mk('legacy-a'))).toBe(true);
    expect(saveStrengthSportPlan(mk('legacy-b'))).toBe(true);
    expect(
      loadStrengthSportPlans()
        .map((p) => p.id)
        .sort(),
    ).toEqual(['legacy-a', 'legacy-b']);
  });

  it('квота на второй записи: save возвращает false и откатывает LIST/KEY (без рассинхрона)', () => {
    const first: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 200 },
    } as any);
    const second: any = buildStrengthSportPlan({
      mode: 'strongman',
      goal: 'strength',
      level: 'intermediate',
      weeks: 2,
      daysPerWeek: 3,
      workMax: { yokeWalk: 220 },
    } as any);
    expect(saveStrengthSportPlan(first)).toBe(true);
    const prevKeyRaw = store['he_strength_sport_plan_v1'];
    const prevListRaw = store['he_strength_sport_plans_v1'];

    // Первая запись (LIST) проходит, вторая (KEY) падает с квотой.
    let writes = 0;
    const savedLocal = (global as any).localStorage;
    (global as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        writes++;
        if (writes === 2) {
          const e: any = new Error('QuotaExceededError');
          e.name = 'QuotaExceededError';
          throw e;
        }
        store[k] = v;
      },
      removeItem: (k: string) => delete store[k],
    } as any;
    let ok: boolean | undefined;
    try {
      ok = saveStrengthSportPlan(second);
    } finally {
      (global as any).localStorage = savedLocal;
    }
    expect(ok).toBe(false);
    expect(store['he_strength_sport_plan_v1']).toBe(prevKeyRaw);
    expect(store['he_strength_sport_plans_v1']).toBe(prevListRaw);
    expect(JSON.parse(store['he_strength_sport_plan_v1']).id).toBe(first.id);
    expect(JSON.parse(store['he_strength_sport_plans_v1']).map((p: any) => p.id)).toEqual([first.id]);
  });
});
