/**
 * combat-pro7-reds-sex.test.ts — P1: чек-лист RED-S не спрашивает у мужчины
 * про менструальный цикл. Домен «менструальная дисфункция» существует только
 * у женщин (IOC RED-S 2018, PMID 29773536), поэтому у мужского профиля
 * остаётся 7 применимых пунктов и счётчик идёт только по ним.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  REDS_CHECK_ITEMS,
  redsCheckItemsFor,
  redsCheckCount,
  saveRedsCheck,
  resolveScreenInputs,
} from '../combat-measurements.engine';

beforeEach(() => localStorage.clear());

const ids = (items: readonly { id: string }[]) => items.map((item) => item.id);

describe('PRO-7 RED-S: пункты зависят от пола профиля', () => {
  it('мужчине — 7 пунктов без менструального цикла', () => {
    const items = redsCheckItemsFor('male');
    expect(items).toHaveLength(7);
    expect(ids(items)).not.toContain('menstrual_cycle');
    // порядок остальных пунктов не меняется — фильтр, а не пересборка списка
    expect(ids(items)).toEqual(ids(REDS_CHECK_ITEMS).filter((id) => id !== 'menstrual_cycle'));
  });

  it('женщине и профилю без пола — все 8 пунктов', () => {
    for (const sex of ['female', null, undefined] as const) {
      const items = redsCheckItemsFor(sex);
      expect(items).toHaveLength(8);
      expect(ids(items)).toContain('menstrual_cycle');
    }
    expect(REDS_CHECK_ITEMS).toHaveLength(8);
  });

  it('пункт про менструацию помечен как женский, остальные — без ограничения', () => {
    for (const item of REDS_CHECK_ITEMS) {
      if (item.id === 'menstrual_cycle') expect(item.sex).toBe('female');
      else expect(item.sex).toBeUndefined();
    }
  });

  it('счётчик у мужчины игнорирует отмеченную аменорею', () => {
    const check = { menstrual_cycle: true, fatigue_persistent: true };
    expect(redsCheckCount(check, 'male')).toBe(1);
    expect(redsCheckCount(check)).toBe(2);
    expect(redsCheckCount(check, null)).toBe(2);
    expect(redsCheckCount(check, 'female')).toBe(2);
  });

  it('счётчик не считает неизвестные id и не-boolean', () => {
    expect(redsCheckCount({ menstrual_cycle: true, bogus: true, fatigue_persistent: 'yes' } as any, 'male')).toBe(0);
  });
});

describe('PRO-7 RED-S: resolveScreenInputs учитывает пол при подсчёте чек-листа', () => {
  it('мужской профиль: menstrual + fatigue дают 1 пункт из чек-листа', () => {
    saveRedsCheck({ menstrual_cycle: true, fatigue_persistent: true });
    const r = resolveScreenInputs({}, {}, { sex: 'male' });
    expect(r.cat2Flags).toBe(1);
    expect(r.source.cat2Flags).toBe('checklist');
  });

  it('без пола те же два пункта дают 2 — пол не обязателен для старых вызовов', () => {
    saveRedsCheck({ menstrual_cycle: true, fatigue_persistent: true });
    const r = resolveScreenInputs({}, {});
    expect(r.cat2Flags).toBe(2);
    expect(r.source.cat2Flags).toBe('checklist');
  });

  it('у мужчины только аменорея — это честный 0 из чек-листа, а не 1', () => {
    saveRedsCheck({ menstrual_cycle: true });
    const r = resolveScreenInputs({}, {}, { sex: 'male' });
    expect(r.cat2Flags).toBe(0);
    expect(r.source.cat2Flags).toBe('checklist');
  });

  it('женский профиль считает аменорею, ручное число по-прежнему приоритетнее', () => {
    saveRedsCheck({ menstrual_cycle: true, fatigue_persistent: true });
    expect(resolveScreenInputs({}, {}, { sex: 'female' }).cat2Flags).toBe(2);
    const manual = resolveScreenInputs({}, { cat2Flags: 3 }, { sex: 'male' });
    expect(manual.cat2Flags).toBe(3);
    expect(manual.source.cat2Flags).toBe('manual');
  });
});
