import { describe, expect, it } from 'vitest';
import { ENUMBERS } from '../../data/enumbers';
import {
  additivesSummary,
  describeAdditives,
  extractEnumbers,
  lookupEnumber,
  normalizeEnumberTag,
} from '../enumbers.engine';

describe('enumbers: normalizeEnumberTag', () => {
  it('нормализует теги OFF и варианты записи к каноническому коду', () => {
    expect(normalizeEnumberTag('en:e330')).toBe('E330');
    expect(normalizeEnumberTag('EN:E330')).toBe('E330');
    expect(normalizeEnumberTag('e330')).toBe('E330');
    expect(normalizeEnumberTag('E 330')).toBe('E330');
    expect(normalizeEnumberTag('e-160a')).toBe('E160a');
    expect(normalizeEnumberTag('en:e150d')).toBe('E150d');
    expect(normalizeEnumberTag('330')).toBe('E330');
    expect(normalizeEnumberTag('  e330  ')).toBe('E330');
  });

  it('мусор и не-E строки → null', () => {
    const garbage: unknown[] = ['', '   ', 'en:', 'foo', 'e', 'e12', 'e12345', 'E330x999', 123, null, undefined, {}];
    for (const bad of garbage) {
      expect(normalizeEnumberTag(bad)).toBeNull();
    }
  });
});

describe('enumbers: справочник', () => {
  it('коды канонические, названия и категории заполнены, объём 60–120', () => {
    const entries = Object.entries(ENUMBERS);
    expect(entries.length).toBeGreaterThanOrEqual(60);
    expect(entries.length).toBeLessThanOrEqual(120);
    for (const [key, entry] of entries) {
      expect(entry.code).toBe(key);
      expect(normalizeEnumberTag(key)).toBe(key);
      expect(entry.name.trim().length).toBeGreaterThan(0);
      expect(entry.category.trim().length).toBeGreaterThan(0);
    }
    expect(ENUMBERS.E330.name).toBe('Лимонная кислота');
  });
});

describe('enumbers: lookupEnumber', () => {
  it('известный код из тега OFF → name/category/known=true', () => {
    expect(lookupEnumber('en:e330')).toEqual({
      code: 'E330',
      name: 'Лимонная кислота',
      category: 'регулятор кислотности',
      known: true,
    });
    expect(lookupEnumber('E621')).toMatchObject({
      code: 'E621',
      name: 'Глутамат натрия',
      category: 'усилитель вкуса',
      known: true,
    });
  });

  it('валидный неизвестный код → только code и known=false, без выдуманного названия', () => {
    const unknown = lookupEnumber('E999');
    expect(unknown).toEqual({ code: 'E999', known: false });
    expect(unknown && 'name' in unknown).toBe(false);
    expect(unknown && 'category' in unknown).toBe(false);
  });

  it('не код E → null', () => {
    expect(lookupEnumber('not-a-code')).toBeNull();
    expect(lookupEnumber('')).toBeNull();
    expect(lookupEnumber(null)).toBeNull();
  });
});

describe('enumbers: extractEnumbers', () => {
  it('извлекает коды из свободного текста с дедупликацией и порядком', () => {
    expect(extractEnumbers('Состав: сахар, E330 (лимонная кислота), e322, E 621 и снова e330.')).toEqual([
      'E330',
      'E322',
      'E621',
    ]);
  });

  it('массив тегов OFF (с префиксом en: и без), строки с несколькими кодами', () => {
    expect(extractEnumbers(['en:e330', 'en:e322', 'en:e160a'])).toEqual(['E330', 'E322', 'E160a']);
    expect(extractEnumbers(['en:e330, en:e322', 'en:E472e'])).toEqual(['E330', 'E322', 'E472e']);
  });

  it('мусор и не-E числа игнорируются', () => {
    expect(extractEnumbers(['', 'en:', 'foo', 123, null, 'E12', 'en:e'])).toEqual([]);
    expect(extractEnumbers(null)).toEqual([]);
    expect(extractEnumbers(42)).toEqual([]);
    expect(extractEnumbers('витамин E 1000 мг и E 2024 год')).toEqual([]);
  });
});

describe('enumbers: describeAdditives и additivesSummary', () => {
  it('описывает известные и неизвестные, известные получают название', () => {
    const described = describeAdditives(['en:e330', 'en:e322', 'en:e999', 'e330']);
    expect(described).toHaveLength(3);
    expect(described[0]).toEqual({
      code: 'E330',
      name: 'Лимонная кислота',
      category: 'регулятор кислотности',
      known: true,
    });
    expect(described[1]).toMatchObject({ code: 'E322', name: 'Лецитины', category: 'эмульгатор', known: true });
    expect(described[2]).toEqual({ code: 'E999', known: false });
    expect(described[2].name).toBeUndefined();
  });

  it('count ограничивает число позиций; мусор → пустой список', () => {
    expect(describeAdditives(['en:e330', 'en:e322', 'en:e621'], 2).map((x) => x.code)).toEqual(['E330', 'E322']);
    expect(describeAdditives(['foo', '', 123])).toEqual([]);
    expect(describeAdditives(null)).toEqual([]);
  });

  it('additivesSummary: известные/неизвестные и строка для UI', () => {
    const s = additivesSummary(['en:e330', 'en:e322', 'en:e999']);
    expect(s).toMatchObject({ total: 3, known: 2, unknown: 1, unknownCodes: ['E999'] });
    expect(s.text).toContain('2 из 3');
    expect(s.text).toContain('E999');

    const empty = additivesSummary([]);
    expect(empty).toMatchObject({ total: 0, known: 0, unknown: 0, unknownCodes: [] });
    expect(empty.text).toContain('не указаны');
  });
});
