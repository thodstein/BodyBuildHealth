import { describe, expect, it } from 'vitest';
import { parseNutritionText } from '../../../../../engines/nutrition-ocr-parser';
import { normalizeVoiceFoodText, parseRussianNumeral, splitVoiceFoodSegments } from '../voice-food-text';

const itemsOf = (voicePhrase: string) =>
  parseNutritionText(normalizeVoiceFoodText(voicePhrase)).flatMap((m) => m.items) as any[];

describe('voice-food-text: разбор русских числительных', () => {
  it('простые и составные числа', () => {
    expect(parseRussianNumeral(['ноль'])).toBe(0);
    expect(parseRussianNumeral(['пять'])).toBe(5);
    expect(parseRussianNumeral(['двести', 'тридцать', 'пять'])).toBe(235);
    expect(parseRussianNumeral(['сто', 'пятьдесят'])).toBe(150);
    expect(parseRussianNumeral(['две', 'тысячи'])).toBe(2000);
    expect(parseRussianNumeral(['тысяча', 'двести'])).toBe(1200);
  });

  it('нестандартный порядок и «ноль» посреди фразы не переводятся', () => {
    expect(parseRussianNumeral(['пять', 'сто'])).toBeNull();
    expect(parseRussianNumeral(['два', 'ноль'])).toBeNull();
    expect(parseRussianNumeral(['абракадабра'])).toBeNull();
  });
});

describe('voice-food-text: нормализация фразы', () => {
  it('числительные + единицы → канонические «г», «ккал»', () => {
    expect(normalizeVoiceFoodText('Курица двести грамм')).toBe('Курица 200 г');
    expect(normalizeVoiceFoodText('творог двести пятьдесят граммов')).toBe('творог 250 г');
    expect(normalizeVoiceFoodText('банан сто пятьдесят грамм')).toBe('банан 150 г');
    expect(normalizeVoiceFoodText('курица двести грамм, триста тридцать килокалорий.')).toBe('курица 200 г, 330 ккал');
    expect(normalizeVoiceFoodText('кефир двести пятьдесят миллилитров')).toBe('кефир 250 мл');
    expect(normalizeVoiceFoodText('два штуки')).toBe('2 шт');
  });

  it('словесные метки макросов перед числом → Б/Ж/У', () => {
    expect(normalizeVoiceFoodText('Курица двести грамм, белки тридцать пять, жиры семь, углеводы ноль.')).toBe(
      'Курица 200 г, Б 35, Ж 7, У 0',
    );
    expect(normalizeVoiceFoodText('творог 200 г, белки 36, жиры 10, углеводы 6')).toBe('творог 200 г, Б 36, Ж 10, У 6');
  });

  it('«два белка» (еда) не превращается в макрос, порядок слов сохраняется', () => {
    expect(normalizeVoiceFoodText('два белка')).toBe('2 белка');
    expect(normalizeVoiceFoodText('пять сто грамм')).toBe('пять сто г');
    expect(normalizeVoiceFoodText('')).toBe('');
  });

  it('домашние меры: ложки, стаканы, половина, «с половиной», родительный падеж', () => {
    expect(normalizeVoiceFoodText('две столовые ложки оливкового масла')).toBe('30 г оливкового масла');
    expect(normalizeVoiceFoodText('чайная ложка сахара')).toBe('5 г сахара');
    expect(normalizeVoiceFoodText('2 столовые ложки масла')).toBe('30 г масла');
    expect(normalizeVoiceFoodText('2 стакана молока')).toBe('400 мл молока');
    expect(normalizeVoiceFoodText('половина банана')).toBe('0,5 банана');
    expect(normalizeVoiceFoodText('два с половиной яйца')).toBe('2,5 яйца');
    expect(normalizeVoiceFoodText('омлет из трёх яиц')).toBe('омлет из 3 яиц');
  });

  it('запятая внутри десятичной дроби не делит фразу на блюда', () => {
    expect(splitVoiceFoodSegments('0,5 банана и 2,5 яйца')).toEqual(['0,5 банана', '2,5 яйца']);
    expect(splitVoiceFoodSegments('курица 200 г, гречка 100 г')).toEqual(['курица 200 г', 'гречка 100 г']);
  });
});

describe('voice-food-text: фраза голоса доводится до разобранной позиции дневника', () => {
  it('«Курица двести грамм» → одна позиция 200 г', () => {
    const items = itemsOf('Курица двести грамм');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Курица', qtyGrams: 200 });
  });

  it('фраза с ккал: «курица двести грамм триста тридцать килокалорий»', () => {
    const items = itemsOf('курица двести грамм триста тридцать килокалорий');
    expect(items).toHaveLength(1);
    expect(items[0].qtyGrams).toBe(200);
  });

  it('макросы словами без ккал — одна позиция, а не дубль «Блюдо»', () => {
    const items = itemsOf('Курица двести грамм, белки тридцать пять, жиры семь, углеводы ноль.');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Курица', qtyGrams: 200, p: 17.5, f: 3.5, c: 0 });
  });

  it('макросы словами и ккал: творог двести грамм сто тридцать килокалорий…', () => {
    const items = itemsOf('творог двести грамм сто тридцать килокалорий белки восемнадцать жиры пять углеводы три');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'творог', qtyGrams: 200, p: 9, f: 2.5, c: 1.5 });
  });

  it('цифры с полными словами «грамм/калорий» больше не ломают позицию', () => {
    const items = itemsOf('творог 250 грамм 130 калорий');
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('творог');
    expect(items[0].qtyGrams).toBe(250);
  });
});
