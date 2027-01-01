import { describe, it, expect } from 'vitest';
import {
  UNKNOWN_INTERACTION_NOTE,
  analyzeStackInteractions,
  canonicalStackId,
  resolveCatalogIdByName,
  stackSubstanceName,
} from '../supp-interactions.engine';

function pairOf(ids: string[], a: string, b: string) {
  const report = analyzeStackInteractions(ids);
  return report.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a));
}

describe('supp-interactions: пустой и одиночный стек', () => {
  it('пустой/одиночный/дубликаты → нет пар и матрицы', () => {
    expect(analyzeStackInteractions([])).toEqual({ pairs: [], groups: [], matrix: [] });
    expect(analyzeStackInteractions(['zinc'])).toEqual({ pairs: [], groups: [], matrix: [] });
    const dup = analyzeStackInteractions(['zinc', 'ZINC', ' zinc ']);
    expect(dup.pairs).toEqual([]);
    expect(dup.matrix).toEqual([]);
  });
});

describe('supp-interactions: пары из существующих баз проекта', () => {
  it('zinc + copper → конфликт high из support-interactions-db', () => {
    const p = pairOf(['zinc', 'copper'], 'zinc', 'copper')!;
    expect(p.kind).toBe('conflict');
    expect(p.severity).toBe('high');
    expect(p.note.length).toBeGreaterThan(0);
    expect(p.source).toContain('support-interactions-db.ts:INT_ZINC_COPPER');
  });

  it('iron + vitamin_c → синергия (высокая тяжесть из сети)', () => {
    const p = pairOf(['iron', 'vitamin_c'], 'iron', 'vitamin_c')!;
    expect(p.kind).toBe('synergy');
    expect(p.severity).toBe('high');
    expect(p.source).toContain('support-synergy-network.ts');
    expect(p.note.length).toBeGreaterThan(0);
  });

  it('vitamin_d3 + magnesium → синергия, алиасы и регистр нормализуются', () => {
    const p = pairOf(['vitamin_d3', 'magnesium'], 'vitamin_d3', 'magnesium')!;
    expect(p.kind).toBe('synergy');
    expect(p.severity).toBe('high');
    const upper = pairOf(['VITAMIN_D3', 'MAGNESIUM'], 'VITAMIN_D3', 'MAGNESIUM')!;
    expect(upper.kind).toBe('synergy');
    const alias = pairOf(['cholecalciferol', 'magnesium'], 'cholecalciferol', 'magnesium')!;
    expect(alias.kind).toBe('synergy');
  });

  it('berberine + metformin: конфликт важнее осторожности и синергии (низкий конфликт из каталога)', () => {
    const p = pairOf(['berberine', 'metformin'], 'berberine', 'metformin')!;
    expect(p.kind).toBe('conflict');
    expect(p.severity).toBe('low');
    expect(p.source).toContain('support-catalog-data.ts:metformin.conflicts');
  });

  it('пара без записи → unknown + «нет данных о взаимодействии», не «безопасно»', () => {
    const p = pairOf(['creatine', 'biotin'], 'creatine', 'biotin')!;
    expect(p.kind).toBe('unknown');
    expect(p.severity).toBe('none');
    expect(p.note).toBe(UNKNOWN_INTERACTION_NOTE);
    expect(p.note).toBe('нет данных о взаимодействии');
    expect(p.source).toBe('нет данных');
    expect(p.note.toLowerCase()).not.toContain('безопас');
  });

  it('ручные пары каталога (support-catalog-data.ts) тоже учитываются', () => {
    const p = pairOf(['milk_thistle', 'ciprofloxacin'], 'milk_thistle', 'ciprofloxacin')!;
    expect(p.kind).toBe('conflict');
    expect(p.severity).toBe('low');
    expect(p.source).toContain('support-catalog-data.ts');
  });
});

describe('supp-interactions: матрица и стеки эффектов', () => {
  it('матрица: все упорядоченные пары без диагонали, симметрична', () => {
    const ids = ['zinc', 'copper', 'iron'];
    const report = analyzeStackInteractions(ids);
    expect(report.pairs).toHaveLength(3);
    expect(report.matrix).toHaveLength(6);
    expect(report.matrix.every((c) => c.a !== c.b)).toBe(true);
    const ab = report.matrix.find((c) => c.a === 'zinc' && c.b === 'copper')!;
    const ba = report.matrix.find((c) => c.a === 'copper' && c.b === 'zinc')!;
    expect(ab).toMatchObject({ kind: 'conflict', severity: 'high' });
    expect(ba).toMatchObject({ kind: 'conflict', severity: 'high' });
    const unknownPairs = report.pairs.filter((p) => p.kind === 'unknown');
    expect(report.matrix.filter((c) => c.kind === 'unknown').length).toBe(unknownPairs.length * 2);
  });

  it('группы «стеки эффектов»: NAC + TUDCA + расторопша → печень (≥2 позиций по каталогу)', () => {
    const report = analyzeStackInteractions(['nac', 'tudca', 'milk_thistle']);
    const liver = report.groups.find((g) => g.effect.includes('Печень'));
    expect(liver).toBeTruthy();
    expect(liver!.items).toEqual(expect.arrayContaining(['nac', 'tudca', 'milk_thistle']));
    expect(liver!.note).toContain('support-catalog-data.ts');
    // по умолчанию группы из одной позиции не попадают
    const solo = analyzeStackInteractions(['creatine']);
    expect(solo.groups).toEqual([]);
    const withSingles = analyzeStackInteractions(['creatine', 'zinc'], { minGroupSize: 1 });
    expect(withSingles.groups.length).toBeGreaterThan(0);
  });
});

describe('supp-interactions: вспомогательные функции', () => {
  it('canonicalStackId сводит известные алиасы к одному токену', () => {
    expect(canonicalStackId('vitamin_d3')).toBe(canonicalStackId('VITAMIN_D'));
    expect(canonicalStackId('iron_bisglycinate')).toBe(canonicalStackId('iron'));
    expect(canonicalStackId('methylcobalamin')).toBe(canonicalStackId('vitamin_b12'));
    expect(canonicalStackId('p5p')).toBe(canonicalStackId('vitamin_b6'));
    expect(canonicalStackId('methylfolate')).toBe(canonicalStackId('folate'));
    expect(canonicalStackId('selenium_sup')).toBe(canonicalStackId('selenium'));
    expect(canonicalStackId('carnitine')).toBe(canonicalStackId('l_carnitine'));
    expect(canonicalStackId('theanine')).toBe(canonicalStackId('l_theanine'));
  });

  it('имя каталога и поиск id по названию', () => {
    expect(stackSubstanceName('magnesium')).toBe('Магний');
    expect(stackSubstanceName('unknown_x')).toBe('unknown_x');
    expect(resolveCatalogIdByName('Магний')).toBe('magnesium');
    expect(resolveCatalogIdByName('Витамин D3')).toBe('vitamin_d3');
    expect(resolveCatalogIdByName('')).toBeNull();
    expect(resolveCatalogIdByName('нет-такого-вещества-xyz')).toBeNull();
  });
});
