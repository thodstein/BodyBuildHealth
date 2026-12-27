/**
 * ss-catalog-full-parity-2026-12-27.test.ts — все упражнения каталога доступны
 * в ТА/стронг-планировщике (библиотека, инструкции, добавление в план):
 *  - 105 supplement-only id (TA/SS) все входят в listInstructionIds/addable-каталог;
 *  - инструкции не generic (source != generic), steps≥2, cues/mistakes/equipment непустые;
 *  - библиотека = 159 упражнений (121 + 38 TA-дополнений из FULL).
 */
import { describe, expect, it } from 'vitest';
import { EXERCISE_CATALOG, EXERCISE_CATALOG_FULL, getExerciseByIdFull } from '../../../core/exercise-catalog';
import { TA_CATALOG_SUPPLEMENT, SS_CATALOG_SUPPLEMENT } from '../../../core/exercise-catalog-ta-supplement';
import { ADDABLE_BY_ID, ADDABLE_CATALOG } from '../strength-sport-plan-edit-catalog';
import { getExerciseInstructions, listInstructionIds } from '../strength-sport-exercise-instructions.engine';
import { buildExerciseLibrary, exerciseLibrarySize } from '../strength-sport-exercise-library.engine';
import { getExerciseMeta } from '../strength-sport-pool.engine';

const mainIds = new Set(EXERCISE_CATALOG.map((e) => e.id));
const supplementOnly = EXERCISE_CATALOG_FULL.filter((e) => !mainIds.has(e.id));

describe('ТА/SS: все упражнения FULL доступны в планировщике', () => {
  it('supplement-only = 105; все в addable-каталоге и listInstructionIds', () => {
    expect(supplementOnly).toHaveLength(105);
    const instrIds = new Set(listInstructionIds());
    const missing = supplementOnly.filter((e) => !ADDABLE_BY_ID.has(e.id) || !instrIds.has(e.id)).map((e) => e.id);
    expect(missing).toEqual([]);
    expect(ADDABLE_CATALOG).toHaveLength(159);
    expect(exerciseLibrarySize()).toBe(159);
    const libIds = new Set(buildExerciseLibrary().map((e) => e.id));
    expect(supplementOnly.filter((e) => !libIds.has(e.id)).map((e) => e.id)).toEqual([]);
  });

  it('все 105 supplement-only: не-generic инструкции с шагами, подсказками, ошибками, инвентарём', () => {
    const bad: string[] = [];
    for (const ex of supplementOnly) {
      const instr = getExerciseInstructions(ex.id);
      if (!instr) {
        bad.push(`${ex.id}:no-instr`);
        continue;
      }
      if (instr.source === 'generic') bad.push(`${ex.id}:generic`);
      if (instr.steps.length < 2 || !instr.steps.every((s) => s.trim().length > 0)) bad.push(`${ex.id}:steps`);
      if (instr.cues.length < 1) bad.push(`${ex.id}:cues`);
      if (instr.mistakes.length < 1) bad.push(`${ex.id}:mistakes`);
      if (instr.equipment.length < 1) bad.push(`${ex.id}:equipment`);
      if (!instr.name || !instr.pattern || !instr.group) bad.push(`${ex.id}:meta`);
      const meta = getExerciseMeta(ex.id);
      if (!meta || !String(meta.technique || '').trim()) bad.push(`${ex.id}:pool-meta`);
    }
    expect(bad).toEqual([]);
  });

  it('TA/SS дополнения покрывают все свои id (58 + 47) и резолвятся в FULL', () => {
    expect(TA_CATALOG_SUPPLEMENT).toHaveLength(58);
    expect(SS_CATALOG_SUPPLEMENT).toHaveLength(47);
    for (const ex of [...TA_CATALOG_SUPPLEMENT, ...SS_CATALOG_SUPPLEMENT]) {
      expect(getExerciseByIdFull(ex.id), ex.id).toBeTruthy();
      expect(ADDABLE_BY_ID.has(ex.id), `${ex.id} addable`).toBe(true);
    }
  });
});
