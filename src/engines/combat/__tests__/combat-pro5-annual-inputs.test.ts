/**
 * combat-pro5-annual-inputs.test.ts — PRO-5: входы профиля/нагрузки доезжают
 * до планов блоков года. Раньше buildAnnualPlans собирал блоки из урезанного
 * набора входов: «Кондиция: Выкл», «Без осевой», исключённые упражнения и
 * стиль боя терялись, и блоки получали auto-кондицию и осевые приседы/тяги.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';
import { buildAnnualATR, buildAnnualPlans } from '../combat-annual';
import type { CombatPlan } from '../combat.types';

const flatIds = (plan: CombatPlan): string[] =>
  plan.weeksData.flatMap((w) => w.sessions.flatMap((s) => s.exercises.map((e) => e.id)));

const annual24 = () => buildAnnualATR('mma', 24, '2026-01-05', { cycles: 2 });

describe('PRO-5 — входы года доезжают до блоков', () => {
  it('conditioningMode off + avoidAxialLoad + excluded + fightStyle — в каждом блоке', () => {
    const res = buildAnnualPlans(annual24(), {
      buildCombatPlan,
      finalizeCombatPlan,
      conditioningMode: 'off',
      avoidAxialLoad: true,
      favoriteExercises: ['bench_bar'],
      excludedExercises: ['squat'],
      fightStyle: 'striker',
    } as any);

    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(b.status).toBe('built');
      expect(b.plan).toBeTruthy();
      const plan = b.plan!;
      expect(plan.inputSnapshot?.conditioningMode).toBe('off');
      expect(plan.conditioning ?? null).toBeNull();
      expect(plan.inputSnapshot?.avoidAxialLoad).toBe(true);
      expect(plan.inputSnapshot?.fightStyle).toBe('striker');
      // осевые сняты: присед/фронт-присед/трэп-тяга не попадают ни в одну неделю
      const ids = flatIds(plan);
      expect(ids).not.toContain('squat');
      expect(ids).not.toContain('front_squat');
      expect(ids).not.toContain('trap_bar_dead');
    }
  });

  it('без опций — прежнее поведение: conditioningMode не задан', () => {
    const res = buildAnnualPlans(annual24(), { buildCombatPlan, finalizeCombatPlan } as any);
    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(b.status).toBe('built');
      expect(b.plan).toBeTruthy();
      expect(b.plan!.inputSnapshot?.conditioningMode).toBeUndefined();
    }
  });

  it('excludedExercises bench_bar — ни в одном блоке нет bench_bar', () => {
    const res = buildAnnualPlans(annual24(), {
      buildCombatPlan,
      finalizeCombatPlan,
      excludedExercises: ['bench_bar'],
    } as any);
    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(b.status).toBe('built');
      expect(b.plan).toBeTruthy();
      expect(flatIds(b.plan!)).not.toContain('bench_bar');
    }
  });
});
