import { describe, expect, it } from 'vitest';
import {
  ELEMENT_SALT_ASSUMPTION,
  ELEMENT_SALT_RECORDS,
  elementFraction,
  elementMgFromSalt,
  elementSymbolForSalt,
  saltKeysForElement,
  saltMgFromElement,
  type ElementSymbol,
} from '../element-salt';

/** Проверка с допуском: null сам по себе — провал. */
function expectClose(actual: number | null, expected: number, tolerance: number): void {
  expect(actual).not.toBeNull();
  if (actual === null) throw new Error('ожидалось число, получен null');
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

const FRACTION_CASES: ReadonlyArray<readonly [string, number]> = [
  ['mg_oxide', 0.603],
  ['ca_carbonate', 0.4004],
  ['fe_sulfate', 0.2009],
  ['mg_citrate', 0.1616],
  ['zn_picolinate', 0.2112],
  ['cr_picolinate', 0.1243],
  ['se_selenomethionine', 0.4027],
];

describe('element-salt — доля элемента по формуле PubChem', () => {
  it.each(FRACTION_CASES)('%s ≈ %d', (key, expected) => {
    expectClose(elementFraction(key), expected, 0.003);
  });

  it('доля всегда в диапазоне 0..1', () => {
    for (const key of Object.keys(ELEMENT_SALT_RECORDS)) {
      const fraction = elementFraction(key);
      expect(fraction).not.toBeNull();
      if (fraction === null) continue;
      expect(fraction).toBeGreaterThan(0);
      expect(fraction).toBeLessThanOrEqual(1);
    }
  });
});

describe('element-salt — конверсия соль ↔ элемент', () => {
  it('1000 мг цитрата магния ≈ 161.6 мг магния', () => {
    expectClose(elementMgFromSalt(1000, 'mg_citrate'), 161.6, 2);
  });

  it('200 мг магния ≈ 1237 мг цитрата магния', () => {
    expectClose(saltMgFromElement(200, 'mg_citrate'), 1237, 20);
  });

  it('обратная конверсия возвращает исходную дозу соли', () => {
    const saltMg = 500;
    const elementMg = elementMgFromSalt(saltMg, 'zn_picolinate');
    expect(elementMg).not.toBeNull();
    if (elementMg === null) return;
    expectClose(saltMgFromElement(elementMg, 'zn_picolinate'), saltMg, 0.001);
  });

  it('mg_bisglycinate считается по формуле mg_glycinate', () => {
    expect(elementFraction('mg_bisglycinate')).toBe(elementFraction('mg_glycinate'));
    expect(elementMgFromSalt(172.42, 'mg_bisglycinate')).toBeCloseTo(24.305, 6);
  });
});

describe('element-salt — невалидные входы дают null', () => {
  it('неизвестный ключ', () => {
    expect(elementFraction('mg_unknown')).toBeNull();
    expect(elementFraction('')).toBeNull();
    expect(elementMgFromSalt(100, 'mg_unknown')).toBeNull();
    expect(saltMgFromElement(100, 'mg_unknown')).toBeNull();
    expect(elementSymbolForSalt('mg_unknown')).toBeNull();
  });

  it('нулевое, отрицательное, NaN и Infinity количество', () => {
    for (const bad of [0, -1, -100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(elementMgFromSalt(bad, 'mg_citrate')).toBeNull();
      expect(saltMgFromElement(bad, 'mg_citrate')).toBeNull();
    }
  });
});

describe('element-salt — ключи и элементы', () => {
  it('Mg включает цитрат, оксид, глицинат и таурат', () => {
    expect(saltKeysForElement('Mg')).toEqual(
      expect.arrayContaining(['mg_citrate', 'mg_oxide', 'mg_glycinate', 'mg_taurate']),
    );
  });

  it('ключи каждого элемента ссылаются на свой элемент', () => {
    const elements: ElementSymbol[] = ['Mg', 'Zn', 'Fe', 'Ca', 'Cr', 'Se'];
    for (const element of elements) {
      const keys = saltKeysForElement(element);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(elementSymbolForSalt(key)).toBe(element);
      }
    }
  });
});

describe('element-salt — целостность реестра', () => {
  it('в реестре 15 проверенных солей', () => {
    expect(Object.keys(ELEMENT_SALT_RECORDS)).toHaveLength(15);
  });

  it('у каждой записи есть формула, масса, атомы и CID', () => {
    for (const [key, record] of Object.entries(ELEMENT_SALT_RECORDS)) {
      expect(record.key).toBe(key);
      expect(record.formula.length).toBeGreaterThan(0);
      expect(record.molarMass).toBeGreaterThan(0);
      expect(Number.isFinite(record.molarMass)).toBe(true);
      expect(record.atomsPerMolecule).toBeGreaterThanOrEqual(1);
      expect(Number.isInteger(record.atomsPerMolecule)).toBe(true);
      expect(record.pubchemCid).toBeGreaterThan(0);
      expect(Number.isInteger(record.pubchemCid)).toBe(true);
      expect(elementSymbolForSalt(key)).toBe(record.element);
    }
  });

  it('текст-допущение не пустой', () => {
    expect(ELEMENT_SALT_ASSUMPTION.length).toBeGreaterThan(0);
    expect(ELEMENT_SALT_ASSUMPTION).toContain('формул');
  });
});
