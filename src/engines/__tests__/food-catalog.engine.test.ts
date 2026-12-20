import { describe, expect, it } from 'vitest';
import {
  convertServingTo100,
  isValidEan,
  mergeFoodResults,
  parseFoodCardText,
  validateMacroClaim,
} from '../food-catalog.engine';

describe('food-catalog.engine: EAN/UPC', () => {
  it('валидные и невалидные коды', () => {
    expect(isValidEan('4810268033827')).toBe(true); // EAN-13 Савушкин 5%
    expect(isValidEan('4607025392460')).toBe(true); // Простоквашино 2%
    expect(isValidEan('4810268033828')).toBe(false); // битая контрольная цифра
    expect(isValidEan('12345678')).toBe(false);
    expect(isValidEan('')).toBe(false);
    expect(isValidEan({} as any)).toBe(false);
  });
  it('12-значный UPC-A тоже проверяется', () => {
    expect(isValidEan('036000291452')).toBe(true);
  });
});

describe('food-catalog.engine: claim и порции', () => {
  it('нормальный claim проходит, абсурдный — нет', () => {
    expect(validateMacroClaim({ kcal: 121, protein: 16, fat: 5, carbs: 3 }).ok).toBe(true);
    expect(validateMacroClaim({ kcal: 1200, protein: 10, fat: 5, carbs: 3 }).ok).toBe(false);
    expect(validateMacroClaim({ kcal: 300, protein: 150, fat: 5, carbs: 3 }).ok).toBe(false);
  });
  it('Atwater-расхождение даёт предупреждение, но не ломает claim', () => {
    const res = validateMacroClaim({ kcal: 500, protein: 40, fat: 1, carbs: 2 });
    expect(res.ok).toBe(true);
    expect(res.warnings.some((w) => /Atwater/i.test(w))).toBe(true);
  });
  it('конвертация «на порцию 30 г» → на 100 г', () => {
    const out = convertServingTo100({ kcal: 120, protein: 11, fat: 4, carbs: 9, fiber: 3 } as any, 30);
    expect(out.kcal).toBe(400);
    expect(out.protein).toBe(36.7);
    expect(out.fat).toBe(13.3);
    expect(out.carbs).toBe(30);
    expect(out.fiber).toBe(10);
  });
  it('пропуски/NaN/null не превращаются в 0 (ни в claim, ни в пересчёте порции)', () => {
    const partial = validateMacroClaim({ kcal: 100, protein: 10 } as any);
    expect(partial.ok).toBe(false);
    expect(partial.atwaterKcal).toBeNull();
    expect(partial.warnings.some((w) => /Atwater/i.test(w))).toBe(false);
    expect(validateMacroClaim({ kcal: 121, protein: null as any, fat: 5, carbs: 3 }).errors).toContain(
      'protein: нет числа',
    );
    const conv = convertServingTo100({ kcal: 120, protein: null as any, fat: 2, carbs: 1 }, 30);
    expect(conv.protein).toBeNull();
    expect(convertServingTo100({ kcal: 120, protein: 5, fat: 2, carbs: 1 }, 0).kcal).toBe(120);
  });
});

describe('food-catalog.engine: разбор карточки Ozon/WB/сети', () => {
  it('стандартная карточка на 100 г', () => {
    const res = parseFoodCardText(
      'Протеиновый батончик Bombbar\nБренд: Bombbar\nМасса нетто: 60 г\nПищевая ценность на 100 г: белки 25 г, жиры 10 г, углеводы 30 г, энергетическая ценность 310 ккал\nСостав: ...',
    );
    expect(res.ok).toBe(true);
    expect(res.name).toContain('Bombbar');
    expect(res.brand).toBe('Bombbar');
    expect(res.packG).toBe(60);
    expect(res.basis).toBe('100g');
    expect(res.per100).toEqual({ kcal: 310, protein: 25, fat: 10, carbs: 30 });
  });
  it('значения на порцию 30 г пересчитываются на 100 г', () => {
    const res = parseFoodCardText(
      'Протеин Impact Whey\nПищевая ценность на порцию 30 г: белки 23 г, жиры 2 г, углеводы 1 г, 120 ккал',
    );
    expect(res.ok).toBe(true);
    expect(res.servingG).toBe(30);
    expect(res.basis).toBe('serving');
    expect(res.per100.kcal).toBe(400);
    expect(res.per100.protein).toBe(76.7);
    expect(res.warnings.some((w) => /пересчитано/i.test(w))).toBe(true);
  });
  it('пустой текст и отсутствие КБЖУ — не ok', () => {
    const empty = parseFoodCardText('');
    expect(empty.ok).toBe(false);
    expect(Number.isNaN(empty.per100.kcal)).toBe(true);
    expect(empty.partialPer100.kcal).toBeNull();
    expect(empty.missingFields).toEqual(['kcal', 'protein', 'fat', 'carbs']);
    const noMacros = parseFoodCardText('Творог Савушкин 5%');
    expect(noMacros.ok).toBe(false);
    expect(noMacros.warnings.some((w) => /Не найдено/i.test(w))).toBe(true);
    expect(Number.isNaN(noMacros.per100.protein)).toBe(true);
  });
  it('неполная карточка честно отклоняется: пропуск перечислен, 0 не подставлен', () => {
    const res = parseFoodCardText('Творог Савушкин 5%\nПищевая ценность на 100 г: белки 16 г, жиры 5 г, 121 ккал');
    expect(res.ok).toBe(false);
    expect(res.per100.protein).toBe(16);
    expect(res.per100.fat).toBe(5);
    expect(res.per100.kcal).toBe(121);
    expect(Number.isNaN(res.per100.carbs)).toBe(true);
    expect(res.partialPer100).toEqual({ kcal: 121, protein: 16, fat: 5, carbs: null });
    expect(res.missingFields).toEqual(['carbs']);
    expect(res.warnings.some((w) => /Не указаны поля КБЖУ.*углеводы/i.test(w))).toBe(true);
  });
  it('при отсутствии ккал калорийность не выводится из неполных макросов', () => {
    const noKcal = parseFoodCardText('Творог\nПищевая ценность на 100 г: белки 20 г, жиры 5 г, углеводы 60 г');
    expect(noKcal.ok).toBe(false);
    expect(Number.isNaN(noKcal.per100.kcal)).toBe(true);
    expect(noKcal.missingFields).toEqual(['kcal']);
    expect(noKcal.warnings.some((w) => /Не указаны поля КБЖУ.*ккал/i.test(w))).toBe(true);
    expect(noKcal.warnings.some((w) => /рассчитана по БЖУ/i.test(w))).toBe(false);

    const onlyProtein = parseFoodCardText('Творог\nПищевая ценность на 100 г: белки 20 г');
    expect(onlyProtein.ok).toBe(false);
    expect(Number.isNaN(onlyProtein.per100.kcal)).toBe(true);
    expect(onlyProtein.missingFields).toEqual(['kcal', 'fat', 'carbs']);
  });
  it('неполная карточка на порцию пересчитывает найденное, но не выдумывает пропуск', () => {
    const res = parseFoodCardText(
      'Протеин Impact Whey\nПищевая ценность на порцию 30 г: белки 23 г, углеводы 1 г, 120 ккал',
    );
    expect(res.ok).toBe(false);
    expect(res.servingG).toBe(30);
    expect(res.basis).toBe('serving');
    expect(res.per100.kcal).toBe(400);
    expect(res.per100.protein).toBe(76.7);
    expect(Number.isNaN(res.per100.fat)).toBe(true);
    expect(res.partialPer100.fat).toBeNull();
    expect(res.missingFields).toEqual(['fat']);
    expect(res.warnings.some((w) => /пересчитано/i.test(w))).toBe(true);
  });
  it('жирность не путается с жирами', () => {
    const res = parseFoodCardText(
      'Молоко 2.5%\nПищевая ценность на 100 г: жирность 2.5, белки 2.9, жиры 2.5, углеводы 4.7, 52 ккал',
    );
    expect(res.ok).toBe(true);
    expect(res.per100.fat).toBe(2.5);
  });
});

describe('food-catalog.engine: mergeFoodResults', () => {
  const query = 'творог савушкин';
  it('объединяет источники и дедуплицирует по штрихкоду', () => {
    const merged = mergeFoodResults(query, [
      {
        source: 'off',
        items: [
          {
            id: 'off1',
            name: 'Творог Савушкин 5%',
            barcode: '4810268033827',
            kcal: 117,
            protein: 16,
            fat: 5,
            carbs: 2,
          },
        ],
      },
      {
        source: 'label',
        items: [
          {
            id: 'lab1',
            name: 'Творог Савушкин 5%',
            barcode: '4810268033827',
            kcal: 121,
            protein: 16,
            fat: 5,
            carbs: 3,
            verified: true,
          },
        ],
      },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].sources).toContain('off');
    expect(merged[0].sources).toContain('label');
    expect(merged[0].trust).toBe('verified');
    expect(merged[0].item.kcal).toBe(121);
  });
  it('точное совпадение выше вхождения и доверие влияет на порядок', () => {
    const merged = mergeFoodResults('творог', [
      { source: 'community', items: [{ name: 'Сырники с творогом', kcal: 220, protein: 15, fat: 9, carbs: 20 }] },
      { source: 'label', items: [{ name: 'Творог 5%', kcal: 121, protein: 16, fat: 5, carbs: 3, verified: true }] },
    ]);
    expect(merged[0].item.name).toBe('Творог 5%');
    expect(merged[0].trust).toBe('verified');
  });
  it('разные продукты не склеиваются', () => {
    const merged = mergeFoodResults('творог', [
      { source: 'db', items: [{ name: 'Творог 0%', kcal: 79, protein: 18, fat: 0, carbs: 1 }] },
      { source: 'db', items: [{ name: 'Творог 9%', kcal: 159, protein: 16, fat: 9, carbs: 2 }] },
    ]);
    expect(merged).toHaveLength(2);
  });
});
