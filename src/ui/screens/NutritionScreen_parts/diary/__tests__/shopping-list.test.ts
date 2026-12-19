import { aggregateShoppingList, formatShoppingList } from '../shopping-list';

const day = (items: any[]) => ({ meals: { Обед: items } });

describe('aggregateShoppingList', () => {
  it('берёт только последние days дней, обе границы включительно', () => {
    const diary = {
      '2026-12-07': day([{ name: 'Старый', qty: 999 }]),
      '2026-12-08': day([{ name: 'Гречка', qty: 100 }]),
      '2026-12-10': day([{ name: 'Рис', qty: 200 }]),
      '2026-12-11': day([{ name: 'Будущий', qty: 500 }]),
    };

    const items = aggregateShoppingList(diary, { days: 3, endDateISO: '2026-12-10' });

    expect(items.map((item) => item.name)).toEqual(['Рис', 'Гречка']);
  });

  it('окно пересекает границу месяца', () => {
    const diary = {
      '2026-11-29': day([{ name: 'Старый', qty: 100 }]),
      '2026-11-30': day([{ name: 'Граница', qty: 100 }]),
      '2026-12-02': day([{ name: 'Сегодня', qty: 100 }]),
    };

    const items = aggregateShoppingList(diary, { days: 3, endDateISO: '2026-12-02' });

    expect(items.map((item) => item.name).sort()).toEqual(['Граница', 'Сегодня']);
  });

  it('группирует «Курица» и «курица » в одну позицию, qty строкой разбирает в граммы', () => {
    const diary = {
      '2026-12-09': {
        meals: {
          Обед: [{ name: 'Курица', qty: 200 }],
          Ужин: [{ name: 'курица ', qty: '250 г' }],
        },
      },
      '2026-12-10': day([
        { name: '  Курица', qty: 50 },
        { name: 'Хлеб', qty: 100 },
      ]),
    };

    const items = aggregateShoppingList(diary, { days: 7, endDateISO: '2026-12-10' });

    expect(items[0]).toEqual({ name: 'Курица', grams: 500, times: 3 });
    expect(items[1]).toEqual({ name: 'Хлеб', grams: 100, times: 1 });
  });

  it('схлопывает пробелы в имени, пропускает пустые имена, без qty даёт 100 г', () => {
    const diary = {
      '2026-12-10': day([
        { name: 'Куриная   грудка', qty: 100 },
        { name: 'куриная грудка' },
        { name: '   ', qty: 500 },
        { name: '', qty: 500 },
      ]),
    };

    const items = aggregateShoppingList(diary, { days: 1, endDateISO: '2026-12-10' });

    expect(items).toEqual([{ name: 'Куриная грудка', grams: 200, times: 2 }]);
  });

  it('сортирует по граммам по убыванию и режет по limit', () => {
    const diary = {
      '2026-12-10': day([
        { name: 'А', qty: 100 },
        { name: 'Б', qty: 300 },
        { name: 'В', qty: 200 },
      ]),
    };

    expect(aggregateShoppingList(diary, { days: 1, endDateISO: '2026-12-10' }).map((i) => i.name)).toEqual([
      'Б',
      'В',
      'А',
    ]);
    expect(aggregateShoppingList(diary, { days: 1, endDateISO: '2026-12-10', limit: 2 }).map((i) => i.name)).toEqual([
      'Б',
      'В',
    ]);
  });

  it('по умолчанию лимит 20', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({ name: `Продукт ${i}`, qty: 100 }));
    const diary = { '2026-12-10': day(items) };

    expect(aggregateShoppingList(diary, { days: 1, endDateISO: '2026-12-10' })).toHaveLength(20);
  });

  it('пустой дневник даёт пустой список', () => {
    expect(aggregateShoppingList({}, { days: 7, endDateISO: '2026-12-10' })).toEqual([]);
  });
});

describe('formatShoppingList', () => {
  it('форматирует граммы и килограммы с запятой, с числом повторов', () => {
    const text = formatShoppingList(
      [
        { name: 'Курица', grams: 500, times: 2 },
        { name: 'Рис', grams: 1500, times: 3 },
        { name: 'Масло', grams: 1000, times: 1 },
      ],
      7,
    );

    expect(text).toBe('🛒 Список покупок на 7 дн.:\n• Курица — 500 г (×2)\n• Рис — 1,5 кг (×3)\n• Масло — 1,0 кг (×1)');
  });

  it('пустой список — отдельная строка', () => {
    expect(formatShoppingList([], 3)).toBe('🛒 Список покупок пуст: за этот период в дневнике ничего нет.');
  });
});
