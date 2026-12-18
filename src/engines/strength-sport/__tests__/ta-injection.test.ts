import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildStrengthSportPlan } from '../strength-sport-builder.engine';
import {
  injectTAWeakPoints,
  snapshotTAPlanForInject,
  rollbackTAPlanInject,
  hasTAPlanPrev,
  TA_PLAN_KEY,
  TA_PLAN_PREV_KEY,
} from '../strength-sport-ta-injection.engine';
import type { WLWeakPoint } from '../strength-sport-weakpoint';

describe('TA injection PRO — MRV + dedup parity', () => {
  function basePlan() {
    return buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { snatch: 80, backSquat: 120, deadlift: 160 },
    } as any);
  }
  it('инъецирует 1 коррекцию на weakPoint', () => {
    const p = basePlan();
    const r = injectTAWeakPoints(p, ['snatch_off_floor' as WLWeakPoint]);
    expect(r.injected).toBe(1);
    expect(r.plan.weeksData[0].sessions.some((s) => s.exercises.some((e) => e.id === 'deficit_snatch'))).toBe(true);
  });
  it('П6: не-штанга (tspine_ext) не вставляется — честный скип с fallback на штангу', () => {
    const p = basePlan();
    const r = injectTAWeakPoints(p, ['snatch_overhead' as WLWeakPoint], {
      preferredCorr: { snatch_overhead: 'tspine_ext' },
    });
    const hasTspine = r.plan.weeksData[0].sessions.some((s) => s.exercises.some((e: any) => e.id === 'tspine_ext'));
    expect(hasTspine).toBe(false);
    expect(r.notes.join(' ').toLowerCase()).toMatch(/не штанга/);
    // fallback: штанговый кандидат всё равно вставлен
    expect(r.injected).toBe(1);
  });
  it('Д2: гантель (single_arm_press) тоже скипается — только штанга/тренажёр', () => {
    const p = basePlan();
    const r = injectTAWeakPoints(p, ['press_start' as WLWeakPoint], {
      preferredCorr: { press_start: 'single_arm_press' },
    });
    const hasDb = r.plan.weeksData[0].sessions.some((s) => s.exercises.some((e: any) => e.id === 'single_arm_press'));
    expect(hasDb).toBe(false);
    expect(r.notes.join(' ').toLowerCase()).toMatch(/не штанга \(dumbbell\)/);
    expect(r.injected).toBe(1);
  });
  it('dedup: повторный вызов не дублирует', () => {
    const p = basePlan();
    const r1 = injectTAWeakPoints(p, ['snatch_off_floor' as WLWeakPoint]);
    const r2 = injectTAWeakPoints(r1.plan, ['snatch_off_floor' as WLWeakPoint]);
    expect(r2.injected).toBe(0);
    expect(r2.skippedDup).toBe(1);
  });
  it('budget cap: при переполнении пропускает', () => {
    const p = basePlan();
    // форсируем низкий budget 5 (невозможно)
    const r = injectTAWeakPoints(p, ['snatch_off_floor' as WLWeakPoint, 'clean_off_floor' as WLWeakPoint], {
      budget: 5,
    });
    expect(r.skippedBudget).toBeGreaterThan(0);
  });
  it('dayMap: инъекция в указанный день', () => {
    const p = basePlan();
    const r = injectTAWeakPoints(p, ['jerk_dip' as WLWeakPoint], { dayMap: { jerk_dip: [2] } });
    expect(r.injected).toBe(1);
    expect(r.plan.weeksData[0].sessions[1].exercises.some((e) => e.id === 'jerk_dip')).toBe(true);
  });
  it('не мутирует исходный', () => {
    const p = basePlan();
    const before = JSON.stringify(p);
    injectTAWeakPoints(p, ['snatch_mid' as WLWeakPoint]);
    expect(JSON.stringify(p)).toBe(before);
  });
  it('Волна 13: pause_squat @70% в неделю 2 → ws.pct=70, чужие pct не изменились', () => {
    const p = basePlan();
    const beforePcts = p.weeksData.map((wk: any) =>
      wk.sessions.map((s: any) => s.exercises.map((e: any) => (e.workSets || []).map((ws: any) => ws.pct))),
    );
    const r = injectTAWeakPoints(p, ['squat_bottom' as WLWeakPoint], {
      weekIdxs: [1],
      dayMap: { squat_bottom: [1] },
      protocols: { squat_bottom: { sets: 3, reps: 5, pct: 70 } },
    });
    expect(r.injected).toBe(1);
    // Чужие pct (включая faithful-циклы/варианты) не пересчитываются.
    for (let wi = 0; wi < p.weeksData.length; wi++) {
      for (let si = 0; si < p.weeksData[wi].sessions.length; si++) {
        const oldEx = p.weeksData[wi].sessions[si].exercises;
        const newEx = r.plan.weeksData[wi].sessions[si].exercises;
        for (let ei = 0; ei < oldEx.length; ei++) {
          expect(newEx[ei].id).toBe(oldEx[ei].id);
          expect(newEx[ei].workSets.map((ws: any) => ws.pct)).toEqual(oldEx[ei].workSets.map((ws: any) => ws.pct));
        }
      }
    }
    const added = r.plan.weeksData[1].sessions[0].exercises.find((e: any) => e.id === 'pause_squat')!;
    expect(added).toBeTruthy();
    expect(added.workSets.map((ws: any) => ws.pct)).toEqual([70, 70, 70]);
    expect(added.workSets[0].weight).toBeGreaterThan(0);
  });
  it('property: 48 combos injection weeklySets ≤ Budget + no NaN', () => {
    const levels: any[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];
    const goals: any[] = ['strength', 'hypertrophy', 'peaking', 'technique'];
    const days = [2, 3, 4];
    let checked = 0;
    for (const level of levels)
      for (const goal of goals)
        for (const d of days) {
          const p = buildStrengthSportPlan({
            mode: 'weightlifting',
            goal,
            level,
            weeks: 4,
            daysPerWeek: d,
            workMax: { snatch: 70, backSquat: 120, deadlift: 150 },
          } as any);
          const budget = 85 + (level === 'advanced' ? 25 : level === 'enhanced' ? 50 : 0);
          const r = injectTAWeakPoints(p, ['snatch_off_floor' as WLWeakPoint, 'jerk_dip' as WLWeakPoint]);
          const weeklySets = r.plan.weeksData[0].sessions.reduce(
            (a: number, s: any) => a + s.exercises.reduce((aa: number, e: any) => aa + (e.sets || 0), 0),
            0,
          );
          expect(weeklySets).toBeLessThanOrEqual(budget + 15); // + inject budget
          expect(Number.isFinite(weeklySets)).toBe(true);
          checked++;
        }
    expect(checked).toBe(48);
  });
  it('property: 192 combos injection (modes×levels×goals×days) without throw', () => {
    const modes: any[] = ['weightlifting', 'strongman', 'hybrid'];
    const levels: any[] = ['beginner', 'intermediate', 'advanced', 'enhanced'];
    const goals: any[] = ['strength', 'hypertrophy', 'peaking', 'technique'];
    const days = [2, 3, 4, 5];
    let checked = 0;
    for (const mode of modes)
      for (const level of levels)
        for (const goal of goals)
          for (const d of days) {
            const p = buildStrengthSportPlan({
              mode,
              goal,
              level,
              weeks: 4,
              daysPerWeek: d,
              workMax: { snatch: 70, backSquat: 120, deadlift: 150 },
            } as any);
            const r = injectTAWeakPoints(
              p,
              mode === 'weightlifting'
                ? ['snatch_off_floor' as WLWeakPoint]
                : mode === 'strongman'
                  ? ['pull_start' as WLWeakPoint]
                  : ['squat_bottom' as WLWeakPoint],
            );
            expect(r.plan.weeksData.length).toBe(4);
            expect(Number.isFinite(r.plan.weeksData[0].totalSets || 0)).toBe(true);
            checked++;
          }
    expect(checked).toBe(192);
  });
});

describe('TA injection v2 E6 — все недели + preferred + spec + откат', () => {
  function basePlan() {
    return buildStrengthSportPlan({
      mode: 'weightlifting',
      goal: 'strength',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 3,
      workMax: { snatch: 80, backSquat: 120, deadlift: 160 },
    } as any);
  }
  it('weekIdxs все недели: инъецирует в каждую рабочую', () => {
    const p = basePlan();
    const workIdxs = p.weeksData.map((w: any, i: number) => (w.deload ? -1 : i)).filter((i: number) => i >= 0);
    const r = injectTAWeakPoints(p, ['snatch_off_floor' as WLWeakPoint], { weekIdxs: [0, 1, 2, 3] });
    expect(r.injected).toBe(workIdxs.length);
    for (const wi of workIdxs) {
      expect(
        r.plan.weeksData[wi].sessions.some((s: any) => s.exercises.some((e: any) => e.id === 'deficit_snatch')),
      ).toBe(true);
    }
  });
  it('preferred идёт первым, повтор ставит fallback', () => {
    const p = basePlan();
    const r1 = injectTAWeakPoints(p, ['snatch_mid' as WLWeakPoint], { preferredCorr: { snatch_mid: 'snatch_pull' } });
    expect(r1.injected).toBe(1);
    expect(r1.plan.weeksData[0].sessions.some((s: any) => s.exercises.some((e: any) => e.id === 'snatch_pull'))).toBe(
      true,
    );
    const r2 = injectTAWeakPoints(r1.plan, ['snatch_mid' as WLWeakPoint], {
      preferredCorr: { snatch_mid: 'snatch_pull' },
    });
    expect(r2.injected).toBe(1); // fallback pause_snatch
    expect(r2.skippedDup).toBe(1);
  });
  it('C8: preferred из библиотеки (tall_snatch) вставляется с именем библиотеки, а не подменяется legacy', () => {
    const p = basePlan();
    const r = injectTAWeakPoints(p, ['snatch_pull_under' as WLWeakPoint], {
      preferredCorr: { snatch_pull_under: 'tall_snatch' },
    });
    expect(r.injected).toBe(1);
    const ex = r.plan.weeksData[0].sessions.flatMap((s: any) => s.exercises).find((e: any) => e.id === 'tall_snatch');
    expect(ex).toBeTruthy();
    expect(ex.name).toMatch(/Высокий/);
    expect(r.notes.some((n) => n.includes('tall_snatch'))).toBe(true);
  });
  it('C8: мусорный preferred игнорируется — legacy fallback (high_hang_snatch)', () => {
    const p = basePlan();
    const r = injectTAWeakPoints(p, ['snatch_pull_under' as WLWeakPoint], {
      preferredCorr: { snatch_pull_under: 'nope' },
    });
    expect(r.injected).toBe(1);
    expect(
      r.plan.weeksData[0].sessions.flatMap((s: any) => s.exercises).some((e: any) => e.id === 'high_hang_snatch'),
    ).toBe(true);
  });
  it('targetSetsByWeek: волна 3→4', () => {
    const p = basePlan();
    const r = injectTAWeakPoints(p, ['jerk_dip' as WLWeakPoint], {
      weekIdxs: [0, 2],
      targetSetsByWeek: [{}, {}, { jerk_dip: 4 }],
    });
    const w0 = r.plan.weeksData[0].sessions.flatMap((s: any) => s.exercises).find((e: any) => e.id === 'jerk_dip');
    const w2 = r.plan.weeksData[2].sessions.flatMap((s: any) => s.exercises).find((e: any) => e.id === 'jerk_dip');
    expect(w0.sets).toBe(3);
    expect(w2.sets).toBe(4);
  });
  it('snapshot/rollback round-trip', () => {
    let store: any = {};
    const orig = (global as any).localStorage;
    (global as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    } as any;
    try {
      expect(snapshotTAPlanForInject()).toBe(false);
      store[TA_PLAN_KEY] = JSON.stringify({ v: 1 });
      expect(snapshotTAPlanForInject()).toBe(true);
      expect(hasTAPlanPrev()).toBe(true);
      store[TA_PLAN_KEY] = JSON.stringify({ v: 2 });
      expect(rollbackTAPlanInject()).toBe(true);
      expect(JSON.parse(store[TA_PLAN_KEY]).v).toBe(1);
      expect(hasTAPlanPrev()).toBe(false);
      expect(store[TA_PLAN_PREV_KEY]).toBeUndefined();
    } finally {
      (global as any).localStorage = orig;
    }
  });
  it('V6-B2 stale: план пересобран (другой id) — откат запрещён, план цел', () => {
    let store: any = {};
    const orig = (global as any).localStorage;
    (global as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    } as any;
    try {
      store[TA_PLAN_KEY] = JSON.stringify({ id: 'plan-A', v: 1 });
      expect(snapshotTAPlanForInject()).toBe(true);
      store[TA_PLAN_KEY] = JSON.stringify({ id: 'plan-B', v: 2 }); // пересборка в конструкторе
      expect(rollbackTAPlanInject()).toBe(false);
      expect(JSON.parse(store[TA_PLAN_KEY]).id).toBe('plan-B'); // новый план не тронут
      expect(store[TA_PLAN_PREV_KEY]).toBeUndefined(); // stale очищен
      expect(hasTAPlanPrev()).toBe(false);
    } finally {
      (global as any).localStorage = orig;
    }
  });
  it('V6-B2 legacy-снапшот (сырой план) — старое поведение', () => {
    let store: any = {};
    const orig = (global as any).localStorage;
    (global as any).localStorage = {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
      removeItem: (k: string) => {
        delete store[k];
      },
    } as any;
    try {
      store[TA_PLAN_KEY] = JSON.stringify({ id: 'plan-A', v: 2 });
      store[TA_PLAN_PREV_KEY] = JSON.stringify({ id: 'plan-A', v: 1 }); // формат до V6
      expect(rollbackTAPlanInject()).toBe(true);
      expect(JSON.parse(store[TA_PLAN_KEY]).v).toBe(1);
    } finally {
      (global as any).localStorage = orig;
    }
  });
});
