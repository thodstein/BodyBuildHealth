/**
 * combat-pro4-intensity-var-graphs.test.ts — PRO-4:
 *  · cluster синхронизирует заголовок упражнения с workSets (инвариант «заголовок = сеты»);
 *  · id варианта включает дисциплину/недели/состав — разные планы с одинаковыми
 *    суммами больше не затирают друг друга;
 *  · ACWR 7/28 и траектория веса считаются честно и детерминированно.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { applyCombatIntensity } from '../combat-intensity';
import { variantFromPlan, addCombatVariant, loadCombatVariants } from '../combat-variants';
import { buildAcwrSeries, buildWeightSeries } from '../combat-graphs';
import type { CombatPlan } from '../combat.types';

beforeEach(() => localStorage.clear());

const isoDay = (offset: number): string => new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10);

describe('PRO-4.1 — cluster не ломает инвариант «заголовок = сеты»', () => {
  const mk = (over: any = {}) =>
    finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 3,
        daysPerWeek: 3,
        bodyweight: 80,
        ...over,
      } as any),
    );

  const keyOf = (w: any, sess: any, ex: any) => `${w.week}-${sess.day}-${ex.id}`;

  it('у затронутых упражнений reps/restSeconds совпадают с workSets, у остальных — прежние', () => {
    const base = mk();
    const plan = mk({ intensityTech: 'cluster' });

    const baseline = new Map<string, string>();
    for (const w of base.weeksData)
      for (const sess of w.sessions)
        for (const ex of sess.exercises) {
          baseline.set(keyOf(w, sess, ex), ex.reps);
        }

    let affected = 0;
    for (const w of plan.weeksData) {
      for (const sess of w.sessions) {
        for (const ex of sess.exercises) {
          if (ex.comment?.includes('Cluster:')) {
            affected++;
            expect(ex.reps).toBe('3');
            expect(ex.restSeconds).toBe(20);
            expect(ex.workSets.length).toBeGreaterThan(0);
            for (const ws of ex.workSets) {
              expect(ws.reps).toBe(3);
              expect(ws.restSeconds).toBe(20);
              expect(ws.rir).toBe(2);
            }
          } else {
            // незатронутые упражнения не переписаны
            expect(ex.reps).toBe(baseline.get(keyOf(w, sess, ex)));
          }
        }
      }
    }
    expect(affected).toBeGreaterThan(0);
  });

  it('rest_pause/myo_reps не трогают reps заголовка', () => {
    const plan = applyCombatIntensity(
      buildCombatPlan({ discipline: 'mma', goal: 'power', level: 'intermediate', weeks: 2, daysPerWeek: 3 } as any),
      'rest_pause',
    );
    for (const w of plan.weeksData)
      for (const sess of w.sessions)
        for (const ex of sess.exercises) {
          expect(ex.reps).not.toBe('3');
        }
  });
});

describe('PRO-4.2 — id варианта включает дисциплину, недели и состав', () => {
  const mk = (over: any = {}) =>
    finalizeCombatPlan(
      buildCombatPlan({
        discipline: 'mma',
        goal: 'power',
        level: 'intermediate',
        weeks: 3,
        daysPerWeek: 3,
        bodyweight: 80,
        ...over,
      } as any),
    );

  /** Искусственно выравниваем суммы: id не должен зависеть только от них. */
  const alignTotals = (base: CombatPlan, target: CombatPlan): CombatPlan => {
    const copy: CombatPlan = JSON.parse(JSON.stringify(target));
    base.weeksData.forEach((w, i) => {
      if (!copy.weeksData[i]) return;
      copy.weeksData[i].totalSets = w.totalSets;
      (copy.weeksData[i] as any).totalTonnage = (w as any).totalTonnage;
    });
    return copy;
  };

  it('разные планы с одинаковыми weeks/days/суммами получают разные id и оба сохраняются', () => {
    const a = mk({ discipline: 'mma' });
    const b = alignTotals(a, mk({ discipline: 'boxing' }));

    expect(variantFromPlan(a, 'A').id).not.toBe(variantFromPlan(b, 'B').id);
    addCombatVariant(a, 'A');
    addCombatVariant(b, 'B');
    const names = loadCombatVariants().map((v) => v.name);
    expect(names).toContain('A');
    expect(names).toContain('B');
    expect(loadCombatVariants().length).toBe(2);
  });

  it('тот же план дважды — тот же id (идемпотентность), даже после сериализации', () => {
    const plan = mk();
    const clone: CombatPlan = JSON.parse(JSON.stringify(plan));
    const id = variantFromPlan(plan, 'A').id;
    expect(variantFromPlan(clone, 'A').id).toBe(id);
    addCombatVariant(plan, 'A');
    addCombatVariant(clone, 'B');
    expect(loadCombatVariants().length).toBe(1);
  });
});

describe('PRO-4.3 — buildAcwrSeries', () => {
  const loads = Array.from({ length: 40 }, (_, i) => ({ date: isoDay(i), load: i < 20 ? 50 : 150 }));
  const manualRatio = (idx: number): number => {
    const sum = (from: number, to: number) => loads.slice(from, to + 1).reduce((a, x) => a + x.load, 0);
    const acute = sum(idx - 6, idx) / 7;
    const chronic = sum(idx - 27, idx) / 28;
    return Math.round((acute / chronic) * 100) / 100;
  };

  it('первая точка — только после полных 28 дней, ratio считается по формуле 7/28', () => {
    const series = buildAcwrSeries(loads);
    expect(series[0].date).toBe(isoDay(27));
    expect(series[0].ratio).toBeCloseTo(manualRatio(27), 2);
    expect(series[series.length - 1].date).toBe(isoDay(39));
    expect(series[series.length - 1].ratio).toBeCloseTo(manualRatio(39), 2);
    expect(series[0].zone).toBe('dangerous'); // 1.91 — над 1.5
    expect(series[series.length - 1].zone).toBe('optimal'); // ~1.05
  });

  it('пустой массив и короткая история (<28 дней) → []', () => {
    expect(buildAcwrSeries([])).toEqual([]);
    expect(buildAcwrSeries(loads.slice(0, 20))).toEqual([]);
    expect(
      buildAcwrSeries([
        { date: 'не-дата', load: 100 },
        { date: '2026-02-31', load: 100 },
      ]),
    ).toEqual([]);
  });

  it('зоны по порогам проекта 0.8 / 1.3 / 1.5', () => {
    const flat = (v: number) => Array.from({ length: 35 }, (_, i) => ({ date: isoDay(i), load: v }));
    const base = flat(100);
    const withSpike = [
      ...base.slice(0, 28),
      ...Array.from({ length: 7 }, (_, i) => ({ date: isoDay(28 + i), load: 200 })),
    ];
    const s = buildAcwrSeries(withSpike);
    expect(s[s.length - 1].zone).toBe('dangerous');
    const under = buildAcwrSeries([
      ...base.slice(0, 28),
      ...Array.from({ length: 7 }, (_, i) => ({ date: isoDay(28 + i), load: 10 })),
    ]);
    expect(under[under.length - 1].zone).toBe('undertrained');
  });
});

describe('PRO-4.3 — buildWeightSeries', () => {
  // 4 замера: 82.0 → 80.5; в каждом из двух последних 7-дневных окон ≥2 точек
  const weighins = [
    { date: '2026-01-09', kg: 82.0 },
    { date: '2026-01-10', kg: 81.8 },
    { date: '2026-01-16', kg: 81.0 },
    { date: '2026-01-22', kg: 80.5 },
  ];

  it('сортирует по дате и считает отрицательный темп', () => {
    const shuffled = [weighins[2], weighins[0], weighins[3], weighins[1]];
    const s = buildWeightSeries(shuffled);
    expect(s.points.map((p) => p.date)).toEqual(weighins.map((p) => p.date));
    expect(s.trendKgPerWeek).not.toBeNull();
    expect(s.trendKgPerWeek as number).toBeLessThan(0);
  });

  it('ETA к 79 кг положительный и ≤180 дней; цель не задана — ETA null', () => {
    const s = buildWeightSeries(weighins, { targetKg: 79 });
    expect(s.etaToTargetDays).not.toBeNull();
    expect(s.etaToTargetDays as number).toBeGreaterThan(0);
    expect(s.etaToTargetDays as number).toBeLessThanOrEqual(180);
    expect(s.note).toMatch(/не гарантия/);
    expect(buildWeightSeries(weighins, { targetKg: null }).etaToTargetDays).toBeNull();
  });

  it('плоский вес — ETA null; мало данных — честная оговорка', () => {
    const flat = weighins.map((p) => ({ ...p, kg: 80 }));
    const s = buildWeightSeries(flat, { targetKg: 79 });
    expect(s.trendKgPerWeek).toBe(0);
    expect(s.etaToTargetDays).toBeNull();
    const short = buildWeightSeries(
      [
        { date: '2026-01-01', kg: 82 },
        { date: '2026-01-02', kg: 81.9 },
      ],
      { targetKg: 79 },
    );
    expect(short.trendKgPerWeek).toBeNull();
    expect(short.etaToTargetDays).toBeNull();
    expect(short.note).toMatch(/мало данных/i);
    expect(buildWeightSeries([]).points).toEqual([]);
  });

  it('отсекает мусорные даты и веса', () => {
    const s = buildWeightSeries([
      { date: '2026-02-31', kg: 80 },
      { date: '2026-01-01', kg: 0 },
      { date: '2026-01-02', kg: 80 },
    ]);
    expect(s.points).toEqual([{ date: '2026-01-02', kg: 80 }]);
  });
});
