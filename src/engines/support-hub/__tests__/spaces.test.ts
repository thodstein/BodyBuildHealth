import { describe, expect, it } from 'vitest';
import { canUseAsSupplementAnalog, isPointDoseAllowed, spaceLabelRu, spaceOf, type SubstanceSpace } from '../spaces';

const ALL_SPACES: SubstanceSpace[] = ['supplement', 'aas', 'rx', 'peptide'];

describe('spaceOf — PHARMA_DB (класс важнее имени)', () => {
  it('ААС-класс → aas', () => {
    expect(spaceOf({ id: 'test_enan', source: 'pharma', pharmaClass: 'testosterone' })).toBe('aas');
    expect(spaceOf({ id: 's23', source: 'pharma', pharmaClass: 'sarm' })).toBe('aas');
  });

  it('ГР и инсулин → rx', () => {
    expect(spaceOf({ id: 'hgh', source: 'pharma', pharmaClass: 'gh' })).toBe('rx');
    expect(spaceOf({ id: 'insulin_rapid', source: 'pharma', pharmaClass: 'insulin' })).toBe('rx');
  });

  it('пептидный класс PHARMA_DB → peptide', () => {
    expect(spaceOf({ id: 'cjc1295', source: 'pharma', pharmaClass: 'peptide_ghrh' })).toBe('peptide');
  });

  it('прочий класс PHARMA_DB → rx', () => {
    expect(spaceOf({ id: 'anastro', source: 'pharma', pharmaClass: 'thyroid' })).toBe('rx');
    expect(spaceOf({ id: 'unknown_pharma', source: 'pharma' })).toBe('rx');
  });
});

describe('spaceOf — каталожные БАДы', () => {
  it('минералы/витамины с тегом hormonal остаются supplement', () => {
    expect(
      spaceOf({ id: 'magnesium', source: 'catalog', nameRu: 'Магний', nameEn: 'Magnesium', categories: ['mineral'] }),
    ).toBe('supplement');
    expect(
      spaceOf({
        id: 'vitamin_d3',
        source: 'catalog',
        nameRu: 'Витамин D3',
        nameEn: 'Vitamin D3',
        categories: ['vitamin', 'bone', 'hormonal', 'immunomodulator'],
      }),
    ).toBe('supplement');
    expect(
      spaceOf({
        id: 'zinc',
        source: 'catalog',
        nameRu: 'Цинк',
        nameEn: 'Zinc',
        categories: ['mineral', 'antioxidant', 'immunomodulator', 'skin', 'hormonal'],
      }),
    ).toBe('supplement');
  });

  it('травы/адаптогены без pharma-тега → supplement (трибулус, мелатонин)', () => {
    expect(
      spaceOf({
        id: 'tribulus',
        source: 'catalog',
        nameRu: 'Трибулус',
        nameEn: 'Tribulus terrestris',
        categories: ['herb', 'hormonal'],
      }),
    ).toBe('supplement');
    expect(
      spaceOf({
        id: 'melatonin',
        source: 'catalog',
        nameRu: 'Мелатонин',
        nameEn: 'Melatonin',
        categories: ['hormonal', 'neuroprotector'],
      }),
    ).toBe('supplement');
  });

  it('D-аспарагиновая кислота (amino + hormonal + pharma) → supplement', () => {
    expect(
      spaceOf({
        id: 'daa',
        source: 'catalog',
        nameRu: 'D-Аспарагиновая кислота',
        nameEn: 'D-Aspartic Acid',
        categories: ['amino', 'hormonal', 'pharma'],
      }),
    ).toBe('supplement');
  });

  it('обычные БАДы с категорией anabolic остаются supplement', () => {
    expect(
      spaceOf({
        id: 'whey_protein',
        source: 'catalog',
        nameRu: 'Сывороточный протеин',
        nameEn: 'Whey Protein',
        categories: ['protein', 'amino_acid', 'anabolic'],
      }),
    ).toBe('supplement');
    expect(
      spaceOf({
        id: 'leucine',
        source: 'catalog',
        nameRu: 'Лейцин (BCAA)',
        nameEn: 'Leucine',
        categories: ['amino_acid', 'anabolic', 'mTOR'],
      }),
    ).toBe('supplement');
    expect(
      spaceOf({
        id: 'ecdysterone',
        source: 'catalog',
        nameRu: 'Экдистерон',
        nameEn: 'Ecdysterone',
        categories: ['adaptogen', 'anabolic'],
      }),
    ).toBe('supplement');
  });
});

describe('spaceOf — каталожные препараты', () => {
  it('тестостерон и местеролон → aas', () => {
    expect(
      spaceOf({
        id: 'testosterone',
        source: 'catalog',
        nameRu: 'Тестостерон',
        nameEn: 'Testosterone',
        categories: ['pharma', 'hormonal'],
      }),
    ).toBe('aas');
    expect(
      spaceOf({
        id: 'mesterolone',
        source: 'catalog',
        nameRu: 'Местеролон (Провирон)',
        nameEn: 'Mesterolone',
        categories: ['pharma', 'aas_derivative', 'androgen'],
      }),
    ).toBe('aas');
  });

  it('ХГЧ и анастрозол → rx', () => {
    expect(
      spaceOf({
        id: 'hcg',
        source: 'catalog',
        nameRu: 'ХГЧ 5000 МЕ',
        nameEn: 'HCG',
        categories: ['peptide', 'hormonal', 'pharma'],
      }),
    ).toBe('rx');
    expect(
      spaceOf({
        id: 'anastrozole',
        source: 'catalog',
        nameRu: 'Анастрозол',
        nameEn: 'Anastrozole',
        categories: ['pharma', 'ai', 'estrogen'],
      }),
    ).toBe('rx');
  });

  it('пептидная категория → peptide (CJC-1295, GHK-Cu)', () => {
    expect(
      spaceOf({
        id: 'cjc1295',
        source: 'catalog',
        nameRu: 'CJC-1295 (с модагриком)',
        nameEn: 'CJC-1295',
        categories: ['peptide', 'hormonal', 'pharma'],
      }),
    ).toBe('peptide');
    expect(
      spaceOf({
        id: 'ghk_cu',
        source: 'catalog',
        nameRu: 'GHK-Cu',
        nameEn: 'GHK-Cu',
        categories: ['peptide', 'joint', 'antioxidant'],
      }),
    ).toBe('peptide');
  });

  it('кардио/метаболические препараты без пищевых категорий → rx', () => {
    expect(
      spaceOf({
        id: 'telmisartan',
        source: 'catalog',
        nameRu: 'Тельмисартан',
        nameEn: 'Telmisartan',
        categories: ['pharma', 'cardioprotector', 'metabolic'],
      }),
    ).toBe('rx');
    expect(
      spaceOf({
        id: 'finasteride',
        source: 'catalog',
        nameRu: 'Финастерид',
        nameEn: 'Finasteride',
        categories: ['pharma', 'hormonal'],
      }),
    ).toBe('rx');
    expect(
      spaceOf({
        id: 'PHARMA_TADALAFIL',
        source: 'catalog',
        nameRu: 'Тадалафил',
        nameEn: 'Tadalafil',
        categories: ['pharma', 'cardioprotector'],
      }),
    ).toBe('rx');
    expect(
      spaceOf({
        id: 'antibiotic_drugs',
        source: 'catalog',
        nameRu: 'Антибиотики',
        nameEn: 'Antibiotic Drugs',
        categories: ['pharma', 'immunomodulator'],
      }),
    ).toBe('rx');
  });

  it('id вида *_drugs и goal-категории лекарств не пропускают в supplement', () => {
    expect(
      spaceOf({
        id: 'ppi_drugs',
        source: 'catalog',
        nameRu: 'Омепразол',
        nameEn: 'Omeprazole',
        categories: ['pharma', 'gut'],
      }),
    ).toBe('rx');
    expect(
      spaceOf({
        id: 'voltaren_gel',
        source: 'catalog',
        nameRu: 'Вольтарен гель (диклофенак местно)',
        nameEn: 'Voltaren gel',
        categories: ['pharma', 'nsaid', 'anti_inflammatory', 'joint'],
      }),
    ).toBe('rx');
  });

  it('экземестан (pharma + steroidal) → rx, а не aas', () => {
    expect(
      spaceOf({
        id: 'exemestane',
        source: 'catalog',
        nameRu: 'Экземестан (Аромазин)',
        nameEn: 'Exemestane',
        categories: ['pharma', 'aromatase_inhibitor', 'steroidal'],
      }),
    ).toBe('rx');
  });

  it('пустой/неизвестный вход → supplement', () => {
    expect(spaceOf({ id: '' })).toBe('supplement');
    expect(spaceOf({ id: 'mystery_supp', source: 'catalog' })).toBe('supplement');
  });
});

describe('spaceOf — границы пространств', () => {
  it('isPointDoseAllowed только для supplement', () => {
    for (const space of ALL_SPACES) {
      expect(isPointDoseAllowed(space)).toBe(space === 'supplement');
    }
  });

  it('canUseAsSupplementAnalog только для supplement', () => {
    for (const space of ALL_SPACES) {
      expect(canUseAsSupplementAnalog(space)).toBe(space === 'supplement');
    }
  });

  it('у каждого пространства есть непустая уникальная русская подпись', () => {
    const labels = ALL_SPACES.map(spaceLabelRu);
    expect(labels.every((label) => label.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(ALL_SPACES.length);
  });
});
