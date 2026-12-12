/**
 * combat-pro7-integration.test.ts — PRO-7: мосты не выдумывают атлета и не
 * теряют режим плана.
 * 1) combatToNutritionPayload без массы тела отдаёт null-макросы с честной
 *    нотой вместо КБЖУ для фолбэк-80кг (payload применяется в IndividualPlanContext).
 * 2) combatPlanToUserProgram переносит lowImpactMode/impactLoad в combatMeta —
 *    ручная библиотека видит, что план собран без ударного плио.
 */
import { describe, it, expect } from 'vitest';
import { buildCombatPlan } from '../combat-builder.engine';
import { combatToNutritionPayload, combatPlanToUserProgram } from '../combat-integration.engine';

const STUB_NULL_KEYS = [
  'kcal',
  'proteinG',
  'carbsG',
  'fatG',
  'fiberG',
  'waterMl',
  'sodiumMg',
  'weeklyTrainingKcal',
] as const;

const baseInput = {
  discipline: 'mma',
  goal: 'power',
  level: 'intermediate',
  weeks: 4,
  daysPerWeek: 3,
} as any;

describe('PRO-7 combatToNutritionPayload: масса тела — обязательный вход', () => {
  it('без bodyweight — все числовые поля null и нота про вес', () => {
    const nut = combatToNutritionPayload(buildCombatPlan({ ...baseInput }));
    for (const key of STUB_NULL_KEYS) expect(nut[key]).toBeNull();
    expect(nut.note).toContain('Укажите вес тела в антропометрии');
    expect(nut.note).toContain('КБЖУ моста не рассчитаны');
    expect(nut.mealInput).toBeUndefined();
    expect(nut.orsMmol).toBeUndefined();
    expect(nut.weighInType).toBeUndefined();
  });

  it('с bodyweight 80 — прежние числа (P2/C5/F0.6, Atwater)', () => {
    const nut = combatToNutritionPayload(buildCombatPlan({ ...baseInput, bodyweight: 80 }));
    expect(nut.proteinG).toBe(160);
    expect(nut.carbsG).toBe(400);
    expect(nut.fatG).toBe(48);
    expect(nut.kcal).toBe(160 * 4 + 400 * 4 + 48 * 9);
    expect(nut.fiberG).toBe(28);
    expect(nut.waterMl).toBe(2800);
    expect(nut.sodiumMg).toBe(5000);
    expect(typeof nut.weeklyTrainingKcal).toBe('number');
    expect(nut.mealInput).toBeUndefined();
  });

  it('протокол весогонки без массы — та же заглушка, без mealInput', () => {
    const plan = buildCombatPlan({
      ...baseInput,
      goal: 'weight_cut',
      weightCutKg: 4,
    } as any);
    // Протокол в снимке есть (builder нормализует weightCutKg), массы — нет.
    expect(plan.inputSnapshot?.weightCutProtocol).toBeTruthy();
    const nut = combatToNutritionPayload(plan);
    for (const key of STUB_NULL_KEYS) expect(nut[key]).toBeNull();
    expect(nut.note).toContain('Укажите вес тела в антропометрии');
    expect(nut.mealInput).toBeUndefined();
  });

  it('протокол весогонки с массой — прежняя ISSN-ветка', () => {
    const plan = buildCombatPlan({
      ...baseInput,
      goal: 'weight_cut',
      weightCutKg: 4,
      bodyweight: 80,
    } as any);
    const nut = combatToNutritionPayload(plan);
    expect(nut.mealInput).toBeDefined();
    expect(nut.note).toContain('Весогонка');
    expect(typeof nut.kcal).toBe('number');
    expect(nut.kcal!).toBeGreaterThan(0);
    expect(nut.orsMmol).toBe(65);
  });
});

describe('PRO-7 combatPlanToUserProgram: combatMeta несёт режим плана', () => {
  it('lowImpactMode:true → флаг и impactLoad в combatMeta', () => {
    const plan = buildCombatPlan({ ...baseInput, weeks: 2, lowImpactMode: true } as any);
    const prog = combatPlanToUserProgram(plan);
    expect(prog.combat.combatMeta.lowImpactMode).toBe(true);
    expect(prog.combat.combatMeta.impactLoad).toBeTruthy();
    expect(typeof prog.combat.combatMeta.impactLoad.plyoSets).toBe('number');
    expect(Array.isArray(prog.combat.combatMeta.impactLoad.perWeek)).toBe(true);
  });

  it('без флага → lowImpactMode:false, impactLoad:null у планов без сводки', () => {
    const plan = buildCombatPlan({ ...baseInput, weeks: 2 } as any);
    const prog = combatPlanToUserProgram(plan);
    expect(prog.combat.combatMeta.lowImpactMode).toBe(false);
    // Сводка сборки не теряется…
    expect(prog.combat.combatMeta.impactLoad).toEqual(plan.impactLoad);
    // …а сохранённый план со старым/пустым impactLoad не превращает null в объект.
    const legacy = combatPlanToUserProgram({ ...plan, impactLoad: null } as any);
    expect(legacy.combat.combatMeta.impactLoad).toBeNull();
  });
});
