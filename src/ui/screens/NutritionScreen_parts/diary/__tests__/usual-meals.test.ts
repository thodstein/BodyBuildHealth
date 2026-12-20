import { describe, expect, it } from 'vitest';
import { buildRepeatYesterday, buildUsualMeals, repeatMealToQuick, usualMealToQuick } from '../usual-meals';

const TODAY = '2026-12-20';
const diary = {
  '2026-12-19': {
    meals: {
      Завтрак: [
        { name: 'Овсянка', kcal: 300, p: 12, f: 6, c: 50, qty: 250, foodId: 'oats' },
        { name: 'Кофе', kcal: 20, p: 1, f: 0, c: 2, qty: 200 },
      ],
      Обед: [{ name: 'Курица с рисом', kcal: 520, p: 45, f: 10, c: 60, qty: 350 }],
    },
  },
  '2026-12-18': {
    meals: {
      Завтрак: [
        { name: 'Овсянка', kcal: 280, p: 11, f: 5, c: 48, qty: 220, foodId: 'oats' },
        { name: 'Яйцо', kcal: 78, p: 7, f: 5, c: 1, qty: 50 },
      ],
      Обед: [{ name: 'Курица с рисом', kcal: 500, p: 44, f: 9, c: 58, qty: 340 }],
    },
  },
  '2026-12-17': {
    meals: {
      Завтрак: [{ name: 'Овсянка', kcal: 290, p: 12, f: 6, c: 49, qty: 240, foodId: 'oats' }],
    },
  },
};

describe('usual-meals', () => {
  it('строит обычный завтрак по большинству дней и не берёт сегодня/вчера', () => {
    const usual = buildUsualMeals(diary, TODAY);
    const breakfast = usual.find((u) => u.meal === 'Завтрак');
    expect(breakfast).toBeTruthy();
    expect(breakfast!.label).toBe('Обычный завтрак');
    expect(breakfast!.items.map((i) => i.name)).toEqual(['Овсянка']);
    expect(breakfast!.basedOnDays).toBe(3);
    // Значения — из самого свежего вхождения (вчера 2026-12-19), а не из старого дня.
    expect(breakfast!.items[0]).toMatchObject({ kcal: 300, p: 12, f: 6, c: 50, qty: 250 });
    expect(breakfast!.total.kcal).toBe(300);
    const quick = usualMealToQuick(breakfast!);
    expect(quick?.meal).toBe('Завтрак');
    expect(quick?.kcal).toBe(breakfast!.total.kcal);
  });
  it('пустой дневник → нет шаблонов', () => {
    expect(buildUsualMeals({}, TODAY)).toEqual([]);
    expect(buildRepeatYesterday({}, TODAY)).toEqual([]);
  });
  it('строковая порция «250 г» парсится, а не падает в 100', () => {
    const legacy = {
      '2026-12-19': {
        meals: {
          Завтрак: [{ name: 'Овсянка', kcal: 310, p: 13, f: 7, c: 51, qty: '250 г' }],
        },
      },
      '2026-12-18': {
        meals: {
          Завтрак: [{ name: 'Овсянка', kcal: 200, p: 8, f: 4, c: 30, qty: '100 г' }],
        },
      },
    };
    const breakfast = buildUsualMeals(legacy, TODAY).find((u) => u.meal === 'Завтрак')!;
    expect(breakfast.items[0]).toMatchObject({ name: 'Овсянка', kcal: 310, p: 13, f: 7, c: 51, qty: 250 });
    expect(breakfast.total.kcal).toBe(310);
    const repeat = buildRepeatYesterday(legacy, TODAY);
    expect(repeat[0].items[0].qty).toBe(250);
    expect(repeatMealToQuick(repeat[0])?.qty).toBe(250);
  });
  it('микронутриенты из истории сохраняются в обычном приёме и в «Как вчера»', () => {
    const withMicros = {
      '2026-12-19': {
        meals: {
          Завтрак: [
            {
              name: 'Гречка',
              kcal: 250,
              p: 8,
              f: 2,
              c: 50,
              qty: 200,
              micros: { iron: 2.5, magnesium: 80 },
            },
          ],
        },
      },
      '2026-12-18': {
        meals: {
          Завтрак: [
            {
              name: 'Гречка',
              kcal: 240,
              p: 8,
              f: 2,
              c: 48,
              qty: 190,
              micros: { iron: 2.1, magnesium: 70 },
            },
          ],
        },
      },
    };
    const usual = buildUsualMeals(withMicros, TODAY).find((u) => u.meal === 'Завтрак')!;
    expect(usual.items[0]).toMatchObject({
      name: 'Гречка',
      micros: { iron: 2.5, magnesium: 80 },
    });
    const repeat = buildRepeatYesterday(withMicros, TODAY);
    expect(repeat[0].items[0]).toMatchObject({
      name: 'Гречка',
      micros: { iron: 2.5, magnesium: 80 },
    });
  });
  it('«Как вчера» возвращает вчерашние приёмы целиком', () => {
    const repeat = buildRepeatYesterday(diary, TODAY);
    expect(repeat.map((r) => r.meal)).toEqual(['Завтрак', 'Обед']);
    expect(repeat[0].items.map((i) => i.name)).toEqual(['Овсянка', 'Кофе']);
    expect(repeat[0].total.kcal).toBe(320);
    const quick = repeatMealToQuick(repeat[1]);
    expect(quick?.name).toBe('Как вчера · Обед');
    expect(quick?.kcal).toBe(520);
    expect(quick?.meal).toBe('Обед');
  });
});
