/**
 * arm-catalog-full-parity-2026-12-27.test.ts — доступность ARM-каталога:
 *  - все 167 упражнений имеют полные описания (technique ≥60, comments ≥40, уникальные);
 *  - для каждого есть guide/why/instruction/quality/media;
 *  - все 167 достижимы в ранжировании селектора (rankArmExerciseCandidates).
 */
import { describe, expect, it } from 'vitest';
import { ARM_EXERCISES, validateArmCatalog } from '../../../core/exercise-catalog-arm';
import { armExerciseGuide, armExerciseGuideIds } from '../arm-exercise-guide';
import { armExerciseWhy } from '../arm-exercise-why';
import { armExerciseInstruction } from '../arm-exercise-instructions';
import { armExerciseQuality } from '../arm-exercise-quality';
import { ARM_EXERCISE_MEDIA_MAP, armExerciseMediaFor } from '../../../data/exercise-arm-media';
import { rankArmExerciseCandidates } from '../arm-exercise-selector.engine';

describe('ARM-каталог: 167 упражнений доступны и описаны', () => {
  it('валидация каталога и описания на топ-уровне', () => {
    expect(ARM_EXERCISES).toHaveLength(167);
    expect(validateArmCatalog()).toEqual([]);
    expect(ARM_EXERCISES.filter((e) => String(e.technique || '').trim().length < 60).map((e) => e.id)).toEqual([]);
    expect(ARM_EXERCISES.filter((e) => String(e.comments || '').trim().length < 40).map((e) => e.id)).toEqual([]);
    expect(new Set(ARM_EXERCISES.map((e) => String(e.technique).trim())).size).toBe(167);
    expect(new Set(ARM_EXERCISES.map((e) => String(e.comments).trim())).size).toBe(167);
  });

  it('guide/why/instruction/quality/media есть для всех 167', () => {
    const bad: string[] = [];
    expect(armExerciseGuideIds().length).toBe(167);
    for (const ex of ARM_EXERCISES) {
      if (!armExerciseGuide(ex.id)) bad.push(`${ex.id}:guide`);
      if (!armExerciseWhy(ex.id)) bad.push(`${ex.id}:why`);
      if (!armExerciseInstruction(ex.id)) bad.push(`${ex.id}:instruction`);
      if (!armExerciseQuality(ex.id)) bad.push(`${ex.id}:quality`);
      if (!ARM_EXERCISE_MEDIA_MAP[ex.id] || !armExerciseMediaFor(ex.id)) bad.push(`${ex.id}:media`);
    }
    expect(bad).toEqual([]);
  });

  it('селектор ARM ранжирует все 167 (доступны в подборе)', () => {
    const ranked = rankArmExerciseCandidates({});
    expect(ranked).toHaveLength(167);
    expect(new Set(ranked.map((r) => r.id)).size).toBe(167);
    const idsWithScore = ranked.filter((r) => Number.isFinite(r.score)).map((r) => r.id);
    expect(idsWithScore).toHaveLength(167);
  });
});
