import { describe, it, expect } from 'vitest';
import {
  entryHasTaken,
  entryTakenUnits,
  intakeDoseUnits,
  normalizeDoseSlots,
  supplementDayProgress,
} from '../support-diary-units';

describe('support-diary-units (F-03)', () => {
  it('normalizeDoseSlots: валидные слоты, дубли по слоту — последний выигрывает, мусор отброшен', () => {
    const slots = normalizeDoseSlots([
      { slot: 'morning', taken: true },
      { slot: 'evening', taken: false, dose: '200 мг' },
      { slot: 'evening', taken: true, dose: '300 мг' },
      { slot: 'noon', taken: true },
      null,
      'x',
      { slot: 'night', taken: 'yes' },
      { slot: 'afternoon', taken: true, time: '13:30' },
    ]);
    expect(slots).toEqual([
      { slot: 'morning', taken: true },
      { slot: 'evening', taken: true, dose: '300 мг' },
      { slot: 'night', taken: false },
      { slot: 'afternoon', taken: true, time: '13:30' },
    ]);
  });

  it('intakeDoseUnits: обычная запись = 1 единица, слоты = N единиц, пусто = пропуск', () => {
    expect(intakeDoseUnits({ taken: true })).toEqual({ total: 1, taken: 1 });
    expect(intakeDoseUnits({ taken: false })).toEqual({ total: 1, taken: 0 });
    expect(intakeDoseUnits(undefined)).toEqual({ total: 1, taken: 0 });
    expect(
      intakeDoseUnits({
        taken: true,
        doses: [
          { slot: 'morning', taken: true },
          { slot: 'evening', taken: false },
        ],
      }),
    ).toEqual({ total: 2, taken: 1 });
  });

  it('entryTakenUnits / entryHasTaken считают слоты и обычные вещества', () => {
    const entry = {
      substances: {
        a: {
          taken: true,
          doses: [
            { slot: 'morning', taken: true },
            { slot: 'evening', taken: false },
          ],
        },
        b: { taken: true },
        c: { taken: false },
      },
    };
    // a: 1 из 2 слотов (taken-агрегат не удваивает), b: 1, c: 0 → 2
    expect(entryTakenUnits(entry)).toBe(2);
    expect(entryHasTaken(entry)).toBe(true);
    expect(entryHasTaken({ substances: { a: { taken: false, doses: [{ slot: 'morning', taken: false }] } } })).toBe(
      false,
    );
    expect(entryHasTaken(null)).toBe(false);
  });
});

describe('supplementDayProgress (F-04: план/ручные/слоты)', () => {
  it('план 2 и принято 1: ручное вещество вне плана не делает день выполненным', () => {
    const entry = {
      date: '2026-12-21',
      substances: { a: { taken: true }, b: { taken: false }, manual_x: { taken: true } },
    };
    expect(supplementDayProgress(entry, ['a', 'b'])).toEqual({ takenUnits: 1, totalUnits: 2, done: false });
  });

  it('слоты доз считаются единицами; частичный приём не done, полный — done', () => {
    const partial = {
      substances: {
        a: {
          taken: true,
          doses: [
            { slot: 'morning', taken: true },
            { slot: 'evening', taken: false },
          ],
        },
      },
    };
    expect(supplementDayProgress(partial, ['a', 'b'])).toEqual({ takenUnits: 1, totalUnits: 3, done: false });
    const full = {
      substances: {
        a: {
          taken: true,
          doses: [
            { slot: 'morning', taken: true },
            { slot: 'evening', taken: true },
          ],
        },
        b: { taken: true },
      },
    };
    expect(supplementDayProgress(full, ['a', 'b'])).toEqual({ takenUnits: 3, totalUnits: 3, done: true });
  });

  it('день без записи при плане = 0 из плана; без плана — по записанным веществам', () => {
    expect(supplementDayProgress(undefined, ['a', 'b'])).toEqual({ takenUnits: 0, totalUnits: 2, done: false });
    const manual = { substances: { x: { taken: true }, y: { taken: false } } };
    expect(supplementDayProgress(manual, [])).toEqual({ takenUnits: 1, totalUnits: 2, done: false });
    expect(supplementDayProgress(manual, null)).toEqual({ takenUnits: 1, totalUnits: 2, done: false });
    expect(supplementDayProgress({ substances: {} }, ['a', 'a', ' '])).toEqual({
      takenUnits: 0,
      totalUnits: 1,
      done: false,
    });
  });
});
