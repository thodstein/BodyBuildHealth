/**
 * voice-food-parser.test.ts — голосовая фраза → позиции очереди дневника.
 *
 * Проверяем то, что ломало минимальный «наговорить текст»:
 *  • падежи и команды («добавь в обед курицу двести грамм»);
 *  • счётные продукты без единиц («два яйца», «три яблока», «два банана»);
 *  • «полкило» / кг / литры и «5 процентов»;
 *  • несколько блюд в одной фразе и запятые внутри КБЖУ;
 *  • честный unresolved вместо выдуманного продукта;
 *  • «протеин 30 г» — продукт, а не макрос «Б 30 г».
 */
import { describe, expect, it } from 'vitest';
import { resolveFoodAlias } from '../../../../../engines/nutrition-ocr-parser';
import {
  lookupVoiceFood,
  parseStructuredVoiceSegment,
  parseVoiceFoodUtterance,
  voiceWordLemmas,
} from '../voice-food-parser';
import {
  extractVoiceMealType,
  normalizeVoiceFoodText,
  splitVoiceFoodSegments,
  stripVoiceCommandWords,
} from '../voice-food-text';

describe('voice-food-text: единицы, команды, приём пищи, сегменты', () => {
  it('килограммы, литры, полкило, проценты → канонические единицы', () => {
    expect(normalizeVoiceFoodText('0,5 кг творога')).toBe('500 г творога');
    expect(normalizeVoiceFoodText('полкило творога')).toBe('500 г творога');
    expect(normalizeVoiceFoodText('полтора литра кефира')).toBe('1500 мл кефира');
    expect(normalizeVoiceFoodText('творог пять процентов')).toBe('творог 5%');
    expect(normalizeVoiceFoodText('два литра молока')).toBe('2000 мл молока');
  });

  it('«протеин 30 г» не превращается в макрос «Б 30 г»', () => {
    expect(normalizeVoiceFoodText('протеин тридцать грамм')).toBe('протеин 30 г');
    expect(normalizeVoiceFoodText('белки тридцать пять')).toBe('Б 35');
  });

  it('команды в начале фразы снимаются, еда остаётся', () => {
    expect(stripVoiceCommandWords('добавь курицу 200 г')).toBe('курицу 200 г');
    expect(stripVoiceCommandWords('я сегодня съел два яйца')).toBe('два яйца');
    expect(stripVoiceCommandWords('запиши, пожалуйста, творог 200 г')).toBe('творог 200 г');
    expect(stripVoiceCommandWords('съела на ужин творог 200 г')).toBe('на ужин творог 200 г');
  });

  it('приём пищи вытаскивается и нормализуется', () => {
    expect(extractVoiceMealType('добавь в обед курицу 200 г')).toEqual({
      mealType: 'Обед',
      text: 'добавь курицу 200 г',
    });
    expect(extractVoiceMealType('на завтрак овсянка 200 г')).toEqual({
      mealType: 'Завтрак',
      text: 'овсянка 200 г',
    });
    expect(extractVoiceMealType('второй завтрак омлет 150 г')).toEqual({
      mealType: 'Второй завтрак',
      text: 'омлет 150 г',
    });
    expect(extractVoiceMealType('творог 200 г').mealType).toBeUndefined();
  });

  it('несколько блюд делятся, а КБЖУ последнего блюда — нет', () => {
    expect(splitVoiceFoodSegments('курица 200 г и гречка 100 г')).toEqual(['курица 200 г', 'гречка 100 г']);
    expect(splitVoiceFoodSegments('курица 200 г, гречка 100 г')).toEqual(['курица 200 г', 'гречка 100 г']);
    expect(splitVoiceFoodSegments('курица 200 г, белки 35, жиры 7, углеводы 0')).toEqual([
      'курица 200 г, белки 35, жиры 7, углеводы 0',
    ]);
    expect(splitVoiceFoodSegments('курица 200 г, 330 ккал')).toEqual(['курица 200 г, 330 ккал']);
  });
});

describe('voice-food-parser: падежи и продукты', () => {
  it('леммы для падежей не уводят в чужое блюдо', () => {
    expect(voiceWordLemmas('курицу')[0]).toBe('курица');
    expect(voiceWordLemmas('гречку')[0]).toBe('гречка');
    expect(voiceWordLemmas('овсянку')[0]).toBe('овсянка');
    expect(voiceWordLemmas('молока')[0]).toBe('молоко');
    expect(voiceWordLemmas('оливкового')[0]).toBe('оливковое');
    expect(lookupVoiceFood('курицу')?.id).toBe('chicken_breast');
    expect(lookupVoiceFood('куриной грудки')?.id).toBe('chicken_breast');
    expect(lookupVoiceFood('овсянки')?.id).toBe('oats');
    expect(lookupVoiceFood('протеина')?.id).toBe('whey_protein');
  });

  it('структурный разбор: продукт+граммы и граммы+продукт', () => {
    expect(parseStructuredVoiceSegment('курица 200 г')).toMatchObject({
      matched: true,
      item: { name: 'Куриная грудка (вареная)', qtyGrams: 200, foodId: 'chicken_breast' },
    });
    expect(parseStructuredVoiceSegment('500 г творога')).toMatchObject({
      matched: true,
      item: { name: 'Творог 5%', qtyGrams: 500, foodId: 'cottage_cheese_5' },
    });
    // форма распознана, но продукта нет в каталоге — без выдуманного item
    expect(parseStructuredVoiceSegment('2 бутерброда')).toEqual({ matched: true });
  });
});

describe('voice-food-parser: полные фразы', () => {
  it('«Курица двести грамм» → куриная грудка 200 г (КБЖУ на 100 г + микросы)', () => {
    const res = parseVoiceFoodUtterance('Курица двести грамм');
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      name: 'Куриная грудка (вареная)',
      qtyGrams: 200,
      kcal: 165,
      p: 31,
      f: 3.6,
      c: 0,
      foodId: 'chicken_breast',
    });
    expect(res.items[0].micros && Object.keys(res.items[0].micros).length).toBeGreaterThan(0);
    expect(res.unresolved).toEqual([]);
  });

  it('«добавь в обед курицу двести грамм» → приём Обед + чистое имя', () => {
    const res = parseVoiceFoodUtterance('добавь в обед курицу двести грамм');
    expect(res.mealType).toBe('Обед');
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({ name: 'Куриная грудка (вареная)', qtyGrams: 200, foodId: 'chicken_breast' });
  });

  it('«на завтрак овсянка двести грамм» → Завтрак и овсянка, а не мука', () => {
    const res = parseVoiceFoodUtterance('на завтрак овсянка двести грамм');
    expect(res.mealType).toBe('Завтрак');
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({ name: 'Овсянка (на воде)', qtyGrams: 200, foodId: 'oats' });
  });

  it('«курица двести грамм и гречка сто грамм» → две позиции', () => {
    const res = parseVoiceFoodUtterance('курица двести грамм и гречка сто грамм');
    expect(res.items).toHaveLength(2);
    expect(res.items.map((i) => [i.foodId, i.qtyGrams])).toEqual([
      ['chicken_breast', 200],
      ['buckwheat', 100],
    ]);
  });

  it('«съел два яйца и бутерброд» → яйца 120 г + честный unresolved', () => {
    const res = parseVoiceFoodUtterance('съел два яйца и бутерброд');
    expect(res.items).toHaveLength(1);
    // 1 яйцо по каталогу 60 г: два = 120 г
    expect(res.items[0]).toMatchObject({ name: 'Яйцо куриное целое', qtyGrams: 120, foodId: 'egg_whole' });
    expect(res.unresolved).toEqual(['бутерброд']);
  });

  it('«два банана» и «три яблока» → штуки по весу порции каталога', () => {
    expect(parseVoiceFoodUtterance('два банана').items[0]).toMatchObject({
      name: 'Банан',
      qtyGrams: 236,
      foodId: 'banana',
    });
    expect(parseVoiceFoodUtterance('три яблока').items[0]).toMatchObject({
      name: 'Яблоко',
      qtyGrams: 540,
      foodId: 'apple',
    });
  });

  it('«полкило творога» и «пятьсот грамм творога» → 500 г', () => {
    for (const phrase of ['полкило творога', '0,5 кг творога', 'пятьсот грамм творога']) {
      const res = parseVoiceFoodUtterance(phrase);
      expect(res.items[0]).toMatchObject({ name: 'Творог 5%', qtyGrams: 500, foodId: 'cottage_cheese_5' });
    }
  });

  it('«протеин тридцать грамм» → порошок 30 г, а не макрос', () => {
    const res = parseVoiceFoodUtterance('протеин тридцать грамм');
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({ name: 'Протеин сывороточный', qtyGrams: 30, foodId: 'whey_protein' });
  });

  it('«творог пять процентов двести грамм» → Творог 5%', () => {
    const res = parseVoiceFoodUtterance('творог пять процентов двести грамм');
    expect(res.items[0]).toMatchObject({ name: 'Творог 5%', qtyGrams: 200, foodId: 'cottage_cheese_5' });
  });

  it('процент жирности уважается: «творог 2%» → Творог 2%, а не 5%', () => {
    const res = parseVoiceFoodUtterance('творог 2 процента 150 г');
    expect(res.items[0]).toMatchObject({ name: 'Творог 2%', qtyGrams: 150, foodId: 'cheese_cottage_2' });
    expect(res.items[0].kcal).toBe(95);
    expect(parseVoiceFoodUtterance('молоко 3.2% двести мл').items[0]).toMatchObject({
      name: 'Молоко 3.2%',
      qtyGrams: 200,
    });
    // процента нет в каталоге — не подменяем другим процентом
    const missing = parseVoiceFoodUtterance('творог 4% 150 г');
    expect(missing.items).toEqual([]);
    expect(missing.unresolved).toEqual(['творог 4% 150 г']);
  });

  it('явные макросы словами сохраняются как введены, без дубля «Блюдо»', () => {
    const res = parseVoiceFoodUtterance('курица двести грамм, белки тридцать пять, жиры семь, углеводы ноль');
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({ name: 'курица', qtyGrams: 200, p: 17.5, f: 3.5, c: 0 });
    expect(res.items[0].foodId).toBe('chicken_breast');
  });

  it('явные ккал с неизвестным продуктом не выдают себя за базу (⚠ проверьте)', () => {
    const res = parseVoiceFoodUtterance('бутерброд 200 г 450 ккал');
    expect(res.items).toHaveLength(1);
    expect(res.items[0].name).toBe('бутерброд');
    expect(res.items[0].qtyGrams).toBe(200);
    expect(res.items[0].kcal).toBe(225);
    expect(res.items[0].confidence).toBeLessThan(0.5);
  });

  it('непонятная фраза → unresolved и ноль выдуманных позиций', () => {
    for (const phrase of [
      'бутерброд с колбасой',
      'кофе с молоком',
      'овсянка с бананом',
      'чай с сахаром',
      '2 бутерброда',
    ]) {
      const res = parseVoiceFoodUtterance(phrase);
      expect(res.items).toEqual([]);
      expect(res.unresolved).toEqual([phrase]);
    }
    expect(parseVoiceFoodUtterance('330 ккал')).toMatchObject({ items: [], unresolved: [] });
    expect(parseVoiceFoodUtterance('').items).toEqual([]);
  });

  it('падежи больше не цепляют чужие продукты (Snowball-основы + алиасы)', () => {
    // Раньше: сметаной → «Тан», гречневой кашей → «Соба», макаронами → «Мак»,
    // лососем → «Поке с лососем», орехами → «Орех пили», протеиновый батончик → порошок.
    const cases: Array<[string, string, string]> = [
      ['сметаной 50 г', 'Сметана 15%', 'sour_cream_15'],
      ['гречневой кашей 200 г', 'Гречка (вареная)', 'buckwheat'],
      ['макаронами 200 г', 'Макароны из твердых сортов', 'pasta_durum'],
      ['лососем 200 г', 'Лосось атлантический', 'salmon_atlantic'],
      ['орехами 30 г', 'Орехи (грецкие/миндаль)', 'nuts_mix'],
      ['огурцом 100 г', 'Огурец', 'cucumber'],
      ['яблочком 1', 'Яблоко', 'apple'],
      ['протеиновый батончик 60 г', 'Протеиновый батончик', 'protein_bar'],
      ['омлет из 2 яиц 150 г', 'Омлет из 2 яиц', 'omelette'],
    ];
    for (const [phrase, name, id] of cases) {
      const res = parseVoiceFoodUtterance(phrase);
      expect(res.items, phrase).toHaveLength(1);
      expect(res.items[0], phrase).toMatchObject({ name, foodId: id });
    }
    expect(parseVoiceFoodUtterance('омлет из трёх яиц').items[0]).toMatchObject({
      name: 'Омлет из 2 яиц',
      foodId: 'omelette',
    });
  });

  it('точный алиас не срабатывает на кусок чужой фразы', () => {
    expect(resolveFoodAlias('гречневая каша')?.id).toBe('buckwheat');
    expect(resolveFoodAlias('протеиновый батончик')).toBeUndefined();
    expect(resolveFoodAlias('кофе с молоком')).toBeUndefined();
    expect(resolveFoodAlias('омлет из 2 яиц')).toBeUndefined();
  });

  it('домашние меры: ложки, стаканы, половина банана и «с половиной»', () => {
    expect(parseVoiceFoodUtterance('две столовые ложки оливкового масла').items[0]).toMatchObject({
      name: 'Оливковое масло',
      qtyGrams: 30,
      foodId: 'olive_oil',
    });
    expect(parseVoiceFoodUtterance('столовая ложка масла').items[0]).toMatchObject({
      name: 'Сливочное масло',
      qtyGrams: 15,
      foodId: 'butter',
    });
    expect(parseVoiceFoodUtterance('2 стакана молока').items[0]).toMatchObject({
      name: 'Молоко 2.5%',
      qtyGrams: 400,
      foodId: 'milk',
    });
    expect(parseVoiceFoodUtterance('половина банана').items[0]).toMatchObject({
      name: 'Банан',
      qtyGrams: 59,
      foodId: 'banana',
    });
    expect(parseVoiceFoodUtterance('пол яблока').items[0]).toMatchObject({ name: 'Яблоко', qtyGrams: 90 });
    expect(parseVoiceFoodUtterance('полбанана').items[0]).toMatchObject({ name: 'Банан', qtyGrams: 59 });
    expect(parseVoiceFoodUtterance('два с половиной яйца').items[0]).toMatchObject({
      name: 'Яйцо куриное целое',
      qtyGrams: 150,
    });
    expect(parseVoiceFoodUtterance('чайная ложка сахара')).toMatchObject({
      items: [],
      unresolved: ['5 г сахара'],
    });
  });

  it('продукт без количества берёт порцию каталога (яблоко 180 г, банан 118 г)', () => {
    expect(parseVoiceFoodUtterance('яблоко').items[0]).toMatchObject({ name: 'Яблоко', qtyGrams: 180 });
    expect(parseVoiceFoodUtterance('банан').items[0]).toMatchObject({ name: 'Банан', qtyGrams: 118 });
    expect(parseVoiceFoodUtterance('омлет 150 г').items[0]).toMatchObject({
      name: 'Омлет из 2 яиц',
      qtyGrams: 150,
      foodId: 'omelette',
    });
  });
});
