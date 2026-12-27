import { describe, expect, it } from 'vitest';
import {
  buildExerciseLibrary,
  exerciseLibraryDetail,
  exerciseLibrarySize,
  filterExerciseLibrary,
  libraryFamilyFacets,
  libraryGroupFacets,
  searchExerciseLibraryIds,
} from '../strength-sport-exercise-library.engine';

describe('ss-exercise-library-2026-12-25: индекс библиотеки упражнений ТА/стронга', () => {
  it('159 упражнений (121 + 38 TA-дополнений), уникальные id, биомеханика/целевые мышцы у 112', () => {
    const entries = buildExerciseLibrary();
    expect(exerciseLibrarySize()).toBe(159);
    expect(entries).toHaveLength(159);
    expect(new Set(entries.map((e) => e.id)).size).toBe(159);
    expect(entries.every((e) => e.name.length > 0 && e.group && e.family && e.pattern)).toBe(true);
    expect(entries.filter((e) => e.hasBiomech)).toHaveLength(112);
    expect(entries.filter((e) => e.hasTargetMuscle)).toHaveLength(112);
    expect(entries.some((e) => e.id === 'snatch' && e.family === 'classic' && e.group === 'legs')).toBe(true);
    expect(entries.some((e) => e.id === 'yoke_walk' && e.family === 'strongman')).toBe(true);
  });

  it('фасеты групп и семейств покрывают все 159 упражнений', () => {
    const groups = libraryGroupFacets();
    const families = libraryFamilyFacets();
    expect(groups.reduce((a, g) => a + g.count, 0)).toBe(159);
    expect(families.reduce((a, f) => a + f.count, 0)).toBe(159);
    expect(groups.find((g) => g.id === 'legs')?.count).toBe(76);
    expect(families.find((f) => f.id === 'strongman')?.count).toBe(35);
    expect(families.map((f) => f.id).slice(0, 3)).toEqual(['classic', 'pull', 'squat']);
  });

  it('поиск по синонимам/ё→е/латинице и фильтры группы/семейства', () => {
    const entries = buildExerciseLibrary();
    expect(searchExerciseLibraryIds('')).toHaveLength(159);
    expect(searchExerciseLibraryIds('йок')).toContain('yoke_walk');
    expect(searchExerciseLibraryIds('yoke')).toContain('yoke_walk');
    expect(searchExerciseLibraryIds('SNATCH')).toEqual(
      expect.arrayContaining(['snatch', 'power_snatch', 'hang_snatch']),
    );
    expect(filterExerciseLibrary(entries, { query: 'присед' }).map((e) => e.id)).toEqual(
      expect.arrayContaining(['back_squat', 'front_squat', 'squat']),
    );
    expect(filterExerciseLibrary(entries, { group: 'legs' })).toHaveLength(76);
    expect(filterExerciseLibrary(entries, { family: 'strongman' })).toHaveLength(35);
    expect(filterExerciseLibrary(entries, { group: 'legs', family: 'strongman' })).toHaveLength(18);
    expect(
      filterExerciseLibrary(entries, { query: 'йок', group: 'legs', family: 'strongman' }).map((e) => e.id),
    ).toEqual(['yoke_walk']);
    expect(filterExerciseLibrary(entries, { query: '   ' })).toHaveLength(159);
    expect(filterExerciseLibrary(entries, { group: 'unknown-group' })).toEqual([]);
    expect(filterExerciseLibrary(entries, { family: 'unknown-family' })).toEqual([]);
    expect(filterExerciseLibrary(entries, { query: 'zzzzzz-no-such-exercise' })).toEqual([]);
  });

  it('детальная карточка: инструкция + what/why/source; неизвестный id → null', () => {
    const snatch = exerciseLibraryDetail('snatch');
    expect(snatch?.summary?.name).toContain('Рывок');
    expect(snatch?.instruction?.steps.length).toBeGreaterThanOrEqual(2);
    expect(snatch?.instruction?.cues.length).toBeGreaterThanOrEqual(1);
    expect(snatch?.instruction?.sourceNote).toBeTruthy();
    expect(snatch?.why?.why).toContain('Соревновательное');
    expect(snatch?.why?.what).toContain('Скоростно');
    expect(snatch?.why?.source).toContain('Everett');
    expect(exerciseLibraryDetail('yoke_walk')?.instruction?.alternatives.length).toBeGreaterThan(0);
    expect(exerciseLibraryDetail('')).toBeNull();
    expect(exerciseLibraryDetail('no_such_id')).toBeNull();
  });
});
