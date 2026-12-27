/**
 * pl-catalog-availability-2026-12-27.test.ts — доступность каталога в ПЛ-планировщике:
 *  - все алиасы ведут в существующий EXERCISE_CATALOG;
 *  - имена упражнений из LMS-циклов резолвятся (кроме ARM-специфичных названий cycle-04 и
 *    служебных строк «Отдых»/«Тест: проходка…»/«Опциональная тяга…» — не упражнения каталога);
 *  - каждое основное упражнение каталога резолвится по имени (findCatalogExerciseByLabel);
 *  - новые алиасы аудита 2026-12-27 резолвят реальные шаблонные имена.
 */
import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { LMS_CYCLES } from '../../../data/lms-cycles/lms-cycle-index';
import { EXERCISE_ALIAS_MAP, resolveCatalogId } from '../../../data/lms-cycles/exercise-alias-map';
import { findCatalogExerciseByLabel } from '../lms-builder.engine';

const catalogIds = new Set(EXERCISE_CATALOG.map((e) => e.id));

const ALLOWED_UNRESOLVED = new Set([
  // ARM-специфичные названия цикла cycle-04 (армрестлинг; ведутся ARM-каталогом/ARM-планировщиком)
  'Иммитация верха',
  'Боковой нажим',
  'Отведение СБ',
  'Приведение к плечу',
  'Кисть РР',
  'Пронация СБ',
  // служебные строки шаблонов, не упражнения каталога
  'Опциональная тяга (см. инстр)',
  'Опциональная тяга',
  'Тест: проходка до макс',
  'Тест: проходка',
  'Отдых',
]);

function cycleExerciseNames(): string[] {
  const names = new Set<string>();
  for (const c of LMS_CYCLES) {
    for (const day of c.week1 || []) for (const ex of day.exercises || []) names.add(ex.name);
    for (const wk of c.weeks || [])
      for (const day of wk || []) for (const ex of day.exercises || []) names.add(ex.name);
  }
  return [...names];
}

describe('ПЛ-планировщик: доступность каталога упражнений', () => {
  it('все алиасы EXERCISE_ALIAS_MAP указывают на существующий EXERCISE_CATALOG', () => {
    const bad = Object.entries(EXERCISE_ALIAS_MAP)
      .filter(([, id]) => !catalogIds.has(id))
      .map(([alias, id]) => `${alias}→${id}`);
    expect(bad).toEqual([]);
  });

  it('новые алиасы аудита резолвят шаблонные имена в существующие id', () => {
    expect(resolveCatalogId('Присед ТА')).toBe('squat');
    expect(resolveCatalogId('Прыжки на box')).toBe('box_jump');
    expect(resolveCatalogId('Выпрыгивания')).toBe('jump_squat');
    expect(resolveCatalogId('Сгибание обратным хватом')).toBe('reverse_curl_cable');
    expect(resolveCatalogId('Сгибания обратным хватом')).toBe('reverse_curl_cable');
    expect(resolveCatalogId('Жим-разводка')).toBe('bench_db');
  });

  it('имена упражнений циклов резолвятся, кроме документированных ARM/служебных строк', () => {
    const unresolved = cycleExerciseNames().filter((n) => !findCatalogExerciseByLabel(n));
    expect(unresolved.filter((n) => !ALLOWED_UNRESOLVED.has(n))).toEqual([]);
    // Разрешённые нерезолвленные — ровно ARM-названия и служебные строки, а не реальные упражнения.
    expect(unresolved.every((n) => ALLOWED_UNRESOLVED.has(n))).toBe(true);
  });

  it('каждое упражнение основного каталога находится по имени (findCatalogExerciseByLabel)', () => {
    const missing = EXERCISE_CATALOG.filter((e) => !findCatalogExerciseByLabel(e.name)).map((e) => e.id);
    expect(missing).toEqual([]);
  });
});
