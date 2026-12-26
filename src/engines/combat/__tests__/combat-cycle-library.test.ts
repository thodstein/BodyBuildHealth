/**
 * combat-cycle-library.test.ts — библиотека готовых циклов: валидность,
 * уникальность id, применение цикла = те же параметры сборки.
 */
import { describe, it, expect } from 'vitest';
import { COMBAT_CYCLE_LIBRARY, getCombatCycle, validateCombatCycles } from '../combat-cycle-library';
import { buildCombatPlan } from '../combat-builder.engine';
import { finalizeCombatPlan } from '../combat-finalize.engine';

describe('combat cycle library', () => {
  it('все циклы валидны (паттерн/дни/недели)', () => {
    expect(validateCombatCycles()).toEqual([]);
    expect(COMBAT_CYCLE_LIBRARY.length).toBeGreaterThanOrEqual(25);
  });

  it('каждый вид спорта покрыт: бокс 13, борьба 12, ММА 13, кик 11, общая 11 (всего 60)', () => {
    // было→стало (Э5.1 PRO-волна): 13→25 циклов — добавлены весогонка по дисциплинам,
    // кэмпы борьбы/общей, enhanced×2, отель, женская база, teen, поддержание в сезоне;
    // P0-3: 25→40 (15 пресетов), P2-6: 40→60 (+20 пресетов, по 4 на дисциплину)
    const by = (d: string) => COMBAT_CYCLE_LIBRARY.filter((c) => c.discipline === d).length;
    expect(by('boxing')).toBe(13);
    expect(by('wrestling')).toBe(12);
    expect(by('mma')).toBe(13);
    expect(by('kickboxing')).toBe(11);
    expect(by('general')).toBe(11);
    expect(COMBAT_CYCLE_LIBRARY.length).toBe(60);
  });

  it('id уникальны, getCombatCycle находит/не находит', () => {
    const ids = COMBAT_CYCLE_LIBRARY.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(getCombatCycle('cb-mma-camp-8')?.weeks).toBe(8);
    expect(getCombatCycle('nope')).toBeNull();
  });

  it('цикл собирается движком без ошибок', () => {
    for (const c of COMBAT_CYCLE_LIBRARY) {
      const plan = finalizeCombatPlan(
        buildCombatPlan({
          discipline: c.discipline,
          goal: c.goal,
          level: 'intermediate',
          weeks: c.weeks,
          daysPerWeek: c.daysPerWeek,
          periodizationModel: c.periodizationModel,
          patternId: c.patternId,
        } as any),
      );
      expect(plan.weeks).toBe(c.weeks);
      expect(plan.validation!.ok).toBe(true);
    }
  });
});
