/**
 * combat-pro8-annual-swap.test.ts — P1: год получает sparring-вход, замена
 * упражнения — вес по полной цепочке билдера.
 *
 * 1) `AnnualPlanBuildOptions` не знал `sparringLoad` → блоки года собирались без
 *    среза объёма / даунгрейда сплита / гейтов спарринга, которые получал
 *    одиночный план: снимок блока и его rationale расходились с `build()`.
 * 2) `swapEx` считал вес через `weightForCombatExerciseResolved({ goalMult })` —
 *    без female ×0.7/0.8, outside-множителя, equipment-fallback и округления
 *    <20 кг; и не синхронизировал `workSets[].restSeconds`, который читает плеер
 *    (program-runtime берёт отдых из сета, а не из карточки).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildCombatPlan, weightForCombatExercise } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildAnnualATR, buildAnnualPlans } from '../combat-annual';
import type { CombatInput } from '../combat.types';
import type { OutsideLoad } from '../../outside-load.engine';

const annual24 = () => buildAnnualATR('mma', 24, '2026-01-05', { cycles: 2 });

const SPAR: CombatInput['sparringLoad'] = { hardSparSessions: 3, techSparSessions: 2, wrestlingSessions: 0 };

describe('P1 — sparringLoad доезжает до планов блоков года', () => {
  it('в каждом блоке снимок несёт sparringLoad и rationale сборки его видит', () => {
    const res = buildAnnualPlans(annual24(), {
      buildCombatPlan,
      finalizeCombatPlan,
      sparringLoad: SPAR,
    } as any);

    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(b.status).toBe('built');
      expect(b.plan).toBeTruthy();
      const plan = b.plan!;
      // было: inputSnapshot.sparringLoad отсутствовал → блок жил без спарринга
      expect(plan.inputSnapshot?.sparringLoad?.hardSparSessions).toBe(3);
      expect(plan.inputSnapshot?.sparringLoad?.techSparSessions).toBe(2);
      // доказательство, что вход реально дошёл до сборки, а не только до снимка
      expect(plan.rationale.some((r) => r.includes('Спарринг'))).toBe(true);
    }
  });

  it('без sparringLoad — прежнее поведение: поля в снимке нет', () => {
    const res = buildAnnualPlans(annual24(), { buildCombatPlan, finalizeCombatPlan } as any);

    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(b.status).toBe('built');
      expect(b.plan).toBeTruthy();
      expect(b.plan!.inputSnapshot?.sparringLoad).toBeUndefined();
    }
  });
});

describe('P1 — вес замены по полной цепочке weightForCombatExercise', () => {
  const base: CombatInput = {
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: 6,
    daysPerWeek: 3,
    workMaxByExercise: { bench_bar: 100 },
    equipment: ['barbell'],
    bodyweight: 70,
  } as CombatInput;

  it('female-снимок (bodyweight 70) даёт вес ниже male при тех же workMax', () => {
    const male = weightForCombatExercise('bench_bar', { ...base, sex: 'male' }, 'power');
    const female = weightForCombatExercise('bench_bar', { ...base, sex: 'female' }, 'power');
    expect(male).toBeGreaterThan(0);
    // было в swapEx: goalMult без female-коэффициента → одинаковый вес у обоих
    expect(female).toBeLessThan(male);
  });

  it('high outsideLoad снижает вес и объём по существующей логике', () => {
    const high: OutsideLoad = {
      sessionsPerWeek: 5,
      avgDurationMin: 90,
      avgSRPE: 7,
      interference: 'high',
    };
    const wNone = weightForCombatExercise('bench_bar', base, 'power');
    const wHigh = weightForCombatExercise('bench_bar', { ...base, outsideLoad: high }, 'power');
    expect(wHigh).toBeLessThan(wNone);

    const totalSets = (p: ReturnType<typeof buildCombatPlan>): number =>
      p.weeksData.reduce(
        (s, wk) => s + wk.sessions.reduce((a, sess) => a + sess.exercises.reduce((x, e) => x + e.sets, 0), 0),
        0,
      );
    const planNone = buildCombatPlan({ ...base, startDate: '2026-01-05' } as CombatInput);
    const planHigh = buildCombatPlan({ ...base, startDate: '2026-01-05', outsideLoad: high } as CombatInput);
    // движок считает объём зала от outside-множителя (не новые числа — его кривая)
    expect(planHigh.outsideMetrics?.volumeMultiplier ?? 1).toBeLessThan(1);
    expect(totalSets(planHigh)).toBeLessThanOrEqual(totalSets(planNone));
  });
});

describe('CombatConstructor swapEx — source-guard', () => {
  const src = readFileSync('src/ui/screens/combat/CombatConstructor.tsx', 'utf8');

  it('вес замены — полная цепочка билдера, а не только *Resolved', () => {
    expect(src).toMatch(/weightForCombatExercise\(\s*newId/);
  });

  it('workSets синхронизируются с новым restSeconds (плеер читает per-set rest)', () => {
    expect(src).toMatch(/restSeconds:\s*ex\.restSeconds/);
  });
});
