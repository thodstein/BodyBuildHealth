/**
 * pl-goal-plan.test.ts — цель по разряду из pl-norms (P1-3): только таблицы, без догадок.
 */
import { describe, expect, it } from 'vitest';
import { evaluatePLRankGoal, PL_GOAL_RANK_OPTIONS } from '../pl-goal-plan.engine';
import { getNormTable, findCategory } from '../../pl-norms.engine';

const PM = { Присед: 150, 'Жим лежа': 110, 'Становая тяга': 180 };

describe('evaluatePLRankGoal', () => {
  it('ФПР/IPF классика мужчины: тотал, категория и цели берутся из таблицы', () => {
    const res = evaluatePLRankGoal({
      fed: 'fpr',
      gear: 'classic',
      sex: 'male',
      bodyWeight: 83,
      plannedPm: PM,
      targetRank: 'kms',
    });
    expect(res.ok).toBe(true);
    expect(res.tableFound).toBe(true);
    expect(res.total).toBe(440);
    expect(res.liftsFound).toBe(3);
    const table = getNormTable('fpr_classic', 'total', 'male')!;
    const cat = findCategory(table, 83);
    expect(res.categoryLabel).toBe(cat.label);
    expect(res.targetTotal).toBe(cat.ranks.kms);
    expect(res.gapKg).toBe(Math.round(((cat.ranks.kms ?? 0) - 440) * 10) / 10);
    expect(res.note).toContain('Сверяйте с официальной таблицей');
  });

  it('цель уже достигнута: reached=true, gap ≤ 0', () => {
    const res = evaluatePLRankGoal({
      fed: 'fpr',
      gear: 'classic',
      sex: 'male',
      bodyWeight: 83,
      plannedPm: { Присед: 250, 'Жим лежа': 180, 'Становая тяга': 260 },
      targetRank: 'ii',
    });
    expect(res.ok).toBe(true);
    expect(res.reached).toBe(true);
    expect(res.gapKg).toBeLessThanOrEqual(0);
    expect(res.note).toContain('уже достигнута');
  });

  it('неполный тотал: разряд и цель не считаются', () => {
    const res = evaluatePLRankGoal({
      fed: 'fpr',
      sex: 'male',
      bodyWeight: 83,
      plannedPm: { Присед: 150, 'Жим лежа': 110 },
      targetRank: 'kms',
    });
    expect(res.ok).toBe(false);
    expect(res.incomplete).toBe(true);
    expect(res.targetTotal).toBeNull();
    expect(res.gapKg).toBeNull();
    expect(res.note).toContain('Тотал неполный');
  });

  it('неизвестная федерация → честная заметка, без выдуманного порога', () => {
    const res = evaluatePLRankGoal({
      fed: 'other',
      sex: 'male',
      bodyWeight: 83,
      plannedPm: PM,
      targetRank: 'kms',
    });
    expect(res.ok).toBe(false);
    expect(res.federationFound).toBe(false);
    expect(res.targetTotal).toBeNull();
    expect(res.note).toContain('таблицы нормативов в справочнике нет');
  });

  it('женская WRPF без таблицы → tableFound=false, а не мужская подстановка', () => {
    const res = evaluatePLRankGoal({
      fed: 'wpc',
      sex: 'female',
      bodyWeight: 63,
      plannedPm: PM,
      targetRank: 'kms',
    });
    expect(res.ok).toBe(false);
    expect(res.tableFound).toBe(false);
    expect(res.targetTotal).toBeNull();
    expect(res.note).toContain('таблицы по этому полу/дисциплине нет');
  });

  it('нормализует федерацию (регистр/пробелы) и не смешивает дисциплины', () => {
    const upper = evaluatePLRankGoal({
      fed: ' FPR ',
      gear: 'classic',
      sex: 'male',
      bodyWeight: 83,
      plannedPm: PM,
      targetRank: 'kms',
    });
    expect(upper.ok).toBe(true);
    expect(upper.targetTotal).toBeTruthy();
    const nonTotal = evaluatePLRankGoal({
      fed: 'fpr',
      sex: 'male',
      bodyWeight: 83,
      plannedPm: PM,
      targetRank: 'kms',
      discipline: 'bench',
    });
    expect(nonTotal.ok).toBe(false);
    expect(nonTotal.targetTotal).toBeNull();
    expect(nonTotal.note).toContain('только для троеборья');
  });

  it('опции целей — взрослые разряды', () => {
    expect(PL_GOAL_RANK_OPTIONS).toEqual(['iii', 'ii', 'i', 'kms', 'ms', 'msmk']);
  });
});
