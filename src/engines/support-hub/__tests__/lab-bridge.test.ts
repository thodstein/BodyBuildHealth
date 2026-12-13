/**
 * lab-bridge.test.ts — мост «по анализам».
 *
 * Первый фикстур — реальный бланк из §2 плана хаба (ALT 95, HCT 54, ферритин 18,
 * 25(OH)D 17, B12 180, Mg 0.7, Zn 9, LDL 4.4, TG 2.6, CRP 7, креатинин 105,
 * E2 75, PRL 22, TT 45). Титрации берутся из `computeTierAdjustments`, новых
 * чисел тест не вводит.
 */
import { describe, it, expect } from 'vitest';
import { buildLabBridge, type LabLike } from '../lab-bridge';

const RX_IDS = ['anastrozole', 'cabergoline', 'telmisartan', 'metoprolol', 'letrozole', 'exemestane'];

/** Бланк §2 плана: пятнадцать показателей, все единицы переводимы. */
const BLANK: LabLike[] = [
  { code: 'ALT', value: 95, unit: 'U/L' },
  { code: 'AST', value: 60, unit: 'U/L' },
  { code: 'HCT', value: 54, unit: '%' },
  { code: 'FERRITIN', value: 18, unit: 'ng/mL' },
  { code: 'VITAMIN_D', value: 17, unit: 'ng/mL' },
  { code: 'B12', value: 180, unit: 'pg/mL' },
  { code: 'MAGNESIUM', value: 0.7, unit: 'mmol/L' },
  { code: 'ZINC', value: 9, unit: 'mcmol/L' },
  { code: 'LDL', value: 4.4 },
  { code: 'TRIGLYCERIDES', value: 2.6 },
  { code: 'CRP', value: 7 },
  { code: 'CREATININE', value: 105 },
  { code: 'ESTRADIOL', value: 75 },
  { code: 'PRL', value: 22 },
  { code: 'TESTOSTERONE', value: 45 },
];

describe('buildLabBridge: бланк §2', () => {
  const result = buildLabBridge(BLANK, 'male');

  it('читает весь бланк, ни одна единица не уходит в unread', () => {
    expect(result.used).toBe(BLANK.length);
    expect(result.unread).toEqual([]);
    expect(result.flags).toEqual([]);
  });

  it('даёт ожидаемые титрации: tudca ×2, B12 ×1.5, Mg ×2, Zn ×1.5, omega3 ×1.5', () => {
    expect(result.factors.get('tudca')).toBe(2);
    expect(result.factors.get('vitamin_b12')).toBe(1.5);
    expect(result.factors.get('magnesium')).toBe(2);
    expect(result.factors.get('zinc')).toBe(1.5);
    expect(result.factors.get('omega3')).toBe(1.5);
  });

  it('ступени видны в tierSummary (ALT 95 — вторая, HCT 54 — вторая, D 17 — вторая)', () => {
    const tierOf = (marker: string) => result.tierSummary.find((row) => row.marker === marker)?.tier;
    expect(tierOf('ALT')).toBe(2);
    expect(tierOf('HCT')).toBe(2);
    expect(tierOf('VITAMIN_D')).toBe(2);
  });

  it('id ступеней переводится в каталог хаба: iron_bisglycinate → iron', () => {
    expect(result.addIds).toContain('iron');
    expect(result.addIds).not.toContain('iron_bisglycinate');
  });

  it('Rx не попадают в addIds (показываются только как титрации)', () => {
    for (const id of RX_IDS) expect(result.addIds, id).not.toContain(id);
  });

  it('addIds не дублируются', () => {
    expect(new Set(result.addIds).size).toBe(result.addIds.length);
  });
});

describe('buildLabBridge: стопы и блокировки', () => {
  it('фикстур «ферритин 400 + HCT 55 + D 80»: стоп даёт только HCT 55 — «не добавлять железо»', () => {
    const result = buildLabBridge(
      [
        { code: 'FERRITIN', value: 400, unit: 'ng/mL' },
        { code: 'HCT', value: 55, unit: '%' },
        { code: 'VITAMIN_D', value: 80, unit: 'ng/mL' },
      ],
      'male',
    );

    // Ферритин 400 — ровно верх нормы [30, 400] (tier 0, deriveTier сравнивает
    // строго `>`), D 80 — норма [30, 100] (шкала односторонняя, высокого тира нет).
    // HCT 55 — ступень 2 без алерта, но high-ветка правила требует «STOP iron»,
    // поэтому мост обязан отдать стоп без ⛔ и без stopCourse.
    expect(result.stops.map((stop) => stop.marker)).toEqual(['HCT']);
    expect(result.stops[0].blockedIds).toContain('iron');
    expect(result.stops[0].stopCourse).toBe(false);
    expect(result.stops[0].message).toContain('высокое');
    expect(result.addIds).not.toContain('iron');
    expect(result.tierSummary.some((row) => row.marker === 'HCT' && row.tier === 2)).toBe(true);
    expect(result.tierSummary.some((row) => row.marker === 'FERRITIN')).toBe(false);
    expect(result.tierSummary.some((row) => row.marker === 'VITAMIN_D')).toBe(false);
  });

  it('HCT 55 (ступень 2, без алерта) даёт один стоп «не добавлять» с железом', () => {
    const result = buildLabBridge([{ code: 'HCT', value: 55, unit: '%' }], 'male');

    const stops = result.stops.filter((stop) => stop.marker === 'HCT');
    expect(stops).toHaveLength(1);
    expect(stops[0].blockedIds).toEqual(['iron']);
    expect(stops[0].message).not.toBe('');
    expect(stops[0].stopCourse).toBe(false);
  });

  it('HCT 60 (экстренная ступень) блокирует железо стопом', () => {
    const result = buildLabBridge([{ code: 'HCT', value: 60, unit: '%' }], 'male');

    expect(result.stops.map((stop) => stop.marker)).toContain('HCT');
    expect(result.stops.flatMap((stop) => stop.blockedIds)).toContain('iron');
    expect(result.stops.find((stop) => stop.marker === 'HCT')?.stopCourse).toBe(true);
    // Алерт уже дал стоп — второй, из tierSummary, не появляется.
    expect(result.stops.filter((stop) => stop.marker === 'HCT')).toHaveLength(1);
    expect(result.addIds).not.toContain('iron');
  });

  it('высокий ферритин (ступень 1) даёт стоп с железом из high-ветки', () => {
    const result = buildLabBridge([{ code: 'FERRITIN', value: 500, unit: 'ng/mL' }], 'male');

    const stop = result.stops.find((item) => item.marker === 'FERRITIN');
    expect(stop).toBeDefined();
    expect(stop?.blockedIds).toContain('iron');
    expect(stop?.message).toContain('высокое');
    expect(stop?.stopCourse).toBe(false);
    expect(result.stops.filter((item) => item.marker === 'FERRITIN')).toHaveLength(1);
  });

  it('нормальный ферритин 100 железо не блокирует', () => {
    const result = buildLabBridge([{ code: 'FERRITIN', value: 100, unit: 'ng/mL' }], 'male');

    expect(result.stops).toEqual([]);
    expect(result.stops.flatMap((stop) => stop.blockedIds)).not.toContain('iron');
  });

  it('ферритин 1200: алерт без ⛔, но стоп «не добавлять» с железом всё равно есть', () => {
    const result = buildLabBridge([{ code: 'FERRITIN', value: 1200, unit: 'ng/mL' }], 'male');

    // Правило FERRITIN tier3 (`lab-tier-recommendations.ts`) — алерт «избыток
    // железа» без stopCourse и без ⛔, поэтому сам по себе он не стоп. Но ступень
    // ≥1 с high-веткой — стоп: «не добавлять», stopCourse:false.
    const stop = result.stops.find((item) => item.marker === 'FERRITIN');
    expect(stop?.blockedIds).toContain('iron');
    expect(stop?.stopCourse).toBe(false);
    expect(result.stops.filter((item) => item.marker === 'FERRITIN')).toHaveLength(1);
    // Железо при этом не назначается: у tier3 нет add-ветки.
    expect(result.addIds).not.toContain('iron');
  });

  it('витамин D 80 — норма шкалы (direction low): стопа нет, высокого ряда не существует', () => {
    const result = buildLabBridge([{ code: 'VITAMIN_D', value: 80, unit: 'ng/mL' }], 'male');

    // LAB_TIERS.VITAMIN_D: normal [30, 100], direction 'low'. Верх нормы 100 —
    // не ступень: `deriveTier` выше нормы возвращает 0, high-ветка правила
    // недостижима, и выдумывать высокий порог ради блокировки D3 модуль не будет.
    expect(result.tierSummary).toEqual([]);
    expect(result.stops).toEqual([]);
    expect(result.addIds).not.toContain('vitamin_d3');
  });

  it('глюкоза 3.0 (низкая сторона) блокирует берберин и ALA', () => {
    const result = buildLabBridge([{ code: 'GLUCOSE', value: 3.0, unit: 'mmol/L' }], 'male');

    const stop = result.stops.find((item) => item.marker === 'GLUCOSE');
    expect(stop).toBeDefined();
    expect(stop?.blockedIds).toContain('berberine');
    expect(stop?.blockedIds).toContain('alpha_lipoic');
  });

  it('высокий витамин D не даёт ступени: шкала односторонняя (low), высокого тира нет', () => {
    const result = buildLabBridge([{ code: 'VITAMIN_D', value: 120, unit: 'ng/mL' }], 'male');

    // LAB_TIERS.VITAMIN_D: normal [30, 100], direction 'low'. Для значений выше
    // нормы `deriveTier` возвращает 0, алерта нет — блокировать D3 нечем, и
    // выдумывать высокий порог модуль не будет.
    expect(result.tierSummary).toEqual([]);
    expect(result.stops).toEqual([]);
    expect(result.addIds).not.toContain('vitamin_d3');
  });
});

describe('buildLabBridge: честные флаги и даты', () => {
  it('пустой список — no_labs, ничего не назначено', () => {
    const result = buildLabBridge([]);

    expect(result.used).toBe(0);
    expect(result.flags).toContain('no_labs');
    expect(result.unread).toEqual([]);
    expect(result.addIds).toEqual([]);
    expect(result.stops).toEqual([]);
    expect(result.titrations).toEqual([]);
    expect(result.tierSummary).toEqual([]);
    expect(result.factors.size).toBe(0);
    expect(result.oldestDate).toBeUndefined();
  });

  it('null/undefined — тот же no_labs', () => {
    expect(buildLabBridge(null).flags).toContain('no_labs');
    expect(buildLabBridge(undefined).used).toBe(0);
  });

  it('непереводимая единица (КФК-МВ в нг/мл) уходит в unread, а не в норму', () => {
    const result = buildLabBridge([{ code: 'CK_MB', value: 10, unit: 'ng/mL' }], 'male');

    expect(result.used).toBe(0);
    expect(result.unread).toEqual([{ code: 'CK_MB', value: 10, unit: 'ng/mL' }]);
    expect(result.flags).toContain('no_labs');
    expect(result.flags).toContain('partial_labs');
  });

  it('oldestDate — самая ранняя валидная дата бланка', () => {
    const result = buildLabBridge([
      { code: 'ALT', value: 50, unit: 'U/L', date: '2026-01-15' },
      { code: 'AST', value: 45, unit: 'U/L', date: '2025-12-01' },
      { code: 'CRP', value: 2, unit: 'mg/L', date: 'не дата' },
    ]);

    expect(result.oldestDate).toBe('2025-12-01');
  });
});
