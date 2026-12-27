/**
 * pl-path-hygiene-2026-12-21.test.ts — гигиена каталога для второго пути (P0-5/P2-2):
 *  - нерезолвленные имена упражнений закрыты явным whitelist'ом (без новых молча);
 *  - RPE-нотация источника резолвится (не считается «неизвестным упражнением»);
 *  - армрестлинг исключён из ПЛ-синтеза, прогрессирующие без явных недель — из блоков.
 */
import { describe, expect, it } from 'vitest';
import {
  collectPLSourceExerciseNames,
  getPLSourceIndex,
  isPLSynthEligibleCycle,
  resolvePLSourceExercise,
} from '../pl-source-index.engine';
import { LMS_CYCLES, normalizeCycleDirection } from '../../../data/lms-cycles/lms-cycle-index';

/** Whitelist реально нерезолвленных имён текущего каталога (не расширять молча новыми!).
 *  2026-12-27: 6 имён шаблонов зарезолвлены алиасами (Присед ТА, Прыжки на box, Выпрыгивания,
 *  Сгибание/Сгибания обратным хватом, Жим-разводка) — в whitelist остались только «Опциональная тяга». */
const KNOWN_UNRESOLVED = ['Опциональная тяга', 'Опциональная тяга (см. инстр)'] as const;

const PSEUDO = ['Отдых', 'Тест: проходка', 'Тест: проходка до макс'];

describe('Гигиена ПЛ-каталога для синтеза', () => {
  it('нерезолвленные имена = известный whitelist (без новых)', () => {
    const names = collectPLSourceExerciseNames(getPLSourceIndex());
    const unresolved = names.filter((n) => !resolvePLSourceExercise(n) && !PSEUDO.includes(n));
    expect(unresolved.sort()).toEqual([...KNOWN_UNRESOLVED].sort());
  });

  it('псевдо-упражнения источника не считаются упражнениями для резолва', () => {
    for (const n of PSEUDO) expect(resolvePLSourceExercise(n)).toBeNull();
  });

  it('RPE-нотация источника резолвится в каталог', () => {
    expect(resolvePLSourceExercise('Присед @RPE8')).toBeTruthy();
    expect(resolvePLSourceExercise('Жим лежа @RPE8')).toBeTruthy();
    expect(resolvePLSourceExercise('Жим стоя @RPE8')).toBeTruthy();
  });

  it('армрестлинг вне ПЛ-синтеза; ББ-циклы вне; прогрессирующие не дают блоков', () => {
    const idx = getPLSourceIndex();
    const arm = LMS_CYCLES.filter(
      (c) => normalizeCycleDirection(c.meta.direction) === 'strength' && c.meta.direction === 'armwrestling',
    );
    expect(arm.length).toBeGreaterThan(0);
    expect(arm.every((c) => !isPLSynthEligibleCycle(c))).toBe(true);
    expect(idx.cycles.some((c) => c.meta.direction === 'armwrestling')).toBe(false);
    expect(idx.blocks.every((b) => Array.isArray(b.template.weeks) && b.template.weeks.length > 0)).toBe(true);
    expect(idx.skipped.some((s) => s.reason.includes('week1+прогрессия'))).toBe(true);
  });
});
