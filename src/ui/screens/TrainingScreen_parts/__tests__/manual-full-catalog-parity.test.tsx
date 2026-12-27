/**
 * manual-full-catalog-parity.test.tsx — P0: лаборатория упражнений и «Быстрое добавление»
 * работают по полному каталогу (`EXERCISE_CATALOG_FULL` = база + TA/SS-дополнения),
 * а не только по базовому `EXERCISE_CATALOG`.
 *
 * Проверяем на динамических данных: supplement-only упражнения из FULL реально
 * попадают в пулы/фильтры/регионы/рендер вкладок и в карточки быстрого добавления.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EXERCISE_CATALOG, EXERCISE_CATALOG_FULL, getExerciseByIdFull } from '../../../../core/exercise-catalog';
import { EXERCISE_LAB_CATALOG } from '../../../../core/exercise-catalog-lab';
import { REGION_MAP, broadGroupOf, getExerciseRegion } from '../ExerciseLabShared';
import {
  QUICK_ADD_GROUP_KEYS,
  QUICK_GROUP_BUCKETS,
  catalogPoolForQuickGroup,
  quickAddExercisesForGroup,
} from '../manual-quick-groups';
import { GROUP_RU } from '../program-types';
import PrescriptionTab from '../ExerciseLabPrescription';
import TechniqueTab from '../ExerciseLabTechnique';
import CompareTab from '../ExerciseLabCompare';
import ProSubstituteTab from '../ExerciseLabProSubstitute';

const supplementOnly = EXERCISE_CATALOG_FULL.filter((e) => !EXERCISE_CATALOG.some((b) => b.id === e.id));

/** Маппинг группы каталога → ключ карточки GROUP_RU (из QUICK_GROUP_BUCKETS). */
const QUICK_KEY_FOR_GROUP: Record<string, string> = {
  chest: 'chest',
  back: 'back',
  legs: 'legs',
  shoulders: 'shoulders',
  arms: 'arms',
  core: 'core',
  triceps: 'arms',
  calves: 'legs',
};

/** Какие группы каталога включает broad-ключ быстрого добавления. */
const GROUPS_BY_QUICK_KEY: Record<string, readonly string[]> = {
  chest: ['chest'],
  back: ['back'],
  legs: ['legs', 'calves'],
  shoulders: ['shoulders'],
  arms: ['arms', 'triceps'],
  core: ['core'],
};

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function idsSorted(xs: Array<{ id: string }>): string[] {
  return xs.map((x) => x.id).sort();
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('FULL-каталог: supplement-only упражнения и быстрое добавление', () => {
  it('EXERCISE_CATALOG_FULL добавляет TA/SS-дополнения к базе', () => {
    expect(supplementOnly.length).toBeGreaterThan(0);
    for (const ex of supplementOnly) {
      expect(getExerciseByIdFull(ex.id)?.name, ex.id).toBe(ex.name);
      expect(
        EXERCISE_CATALOG.some((b) => b.id === ex.id),
        ex.id,
      ).toBe(false);
    }
  });

  it('каждый supplement входит в пул и строки быстрого добавления своей группы', () => {
    const uncoveredGroups = new Set<string>();
    const missing: string[] = [];
    for (const ex of supplementOnly) {
      const g = ex.group ?? '';
      const key = QUICK_KEY_FOR_GROUP[g];
      if (!key || !GROUP_RU[key] || !QUICK_GROUP_BUCKETS[key]?.groups.includes(g)) {
        uncoveredGroups.add(g);
        continue;
      }
      const pool = catalogPoolForQuickGroup(key);
      const rows = quickAddExercisesForGroup(key, { excludedExercises: [] });
      const inPool = pool.some((p) => p.id === ex.id && p.name === ex.name);
      const inRows = rows.some((r) => r.id === ex.id && r.name === ex.name);
      if (!inPool || !inRows) missing.push(`${ex.id}:${g}→${key}`);
    }
    // Все фактические группы supplement-упражнений покрыты бакетами GROUP_RU.
    expect([...uncoveredGroups]).toEqual([]);
    expect(missing).toEqual([]);
  });

  it('счётчики FULL согласованы с пулом быстрого добавления по broad-группам', () => {
    for (const [key, groups] of Object.entries(GROUPS_BY_QUICK_KEY)) {
      expect(QUICK_ADD_GROUP_KEYS).toContain(key);
      expect(GROUP_RU[key], key).toBeTruthy();
      const expected = EXERCISE_CATALOG_FULL.filter((e) => groups.includes(e.group ?? ''));
      expect(expected.length, key).toBeGreaterThan(0);
      expect(idsSorted(catalogPoolForQuickGroup(key)), key).toEqual(idsSorted(expected));
      expect(idsSorted(quickAddExercisesForGroup(key, {})), key).toEqual(idsSorted(expected));
    }

    // «Общее» — весь FULL-каталог, включая TA/SS-дополнения.
    expect(catalogPoolForQuickGroup('full')).toHaveLength(EXERCISE_CATALOG_FULL.length);
    expect(idsSorted(catalogPoolForQuickGroup('full'))).toEqual(idsSorted(EXERCISE_CATALOG_FULL));

    // «Руки» включают supplement-упражнения рук (triceps/arms) наравне с каталогом.
    const armsSupplements = supplementOnly.filter((e) => e.group === 'arms' || e.group === 'triceps');
    expect(armsSupplements.length).toBeGreaterThan(0);
    const armsRows = quickAddExercisesForGroup('arms', { excludedExercises: [] });
    const armsIds = new Set(armsRows.map((r) => r.id));
    for (const ex of armsSupplements) expect(armsIds.has(ex.id), ex.id).toBe(true);
  });

  it('гранулярные группы видят supplement-упражнения, а все строки — из FULL', () => {
    const tricepEx = supplementOnly.find(
      (e) => e.group === 'arms' && /трицепс/i.test(`${e.targetMuscle ?? ''} ${e.name}`),
    );
    expect(tricepEx).toBeTruthy();
    expect(catalogPoolForQuickGroup('triceps').some((e) => e.id === tricepEx!.id)).toBe(true);
    expect(quickAddExercisesForGroup('triceps', {}).some((r) => r.id === tricepEx!.id)).toBe(true);

    const legSupplements = supplementOnly.filter((e) => e.group === 'legs');
    expect(legSupplements.length).toBeGreaterThan(0);
    const legsPool = new Set(catalogPoolForQuickGroup('legs').map((e) => e.id));
    for (const ex of legSupplements) expect(legsPool.has(ex.id), ex.id).toBe(true);

    const fullIds = new Set(EXERCISE_CATALOG_FULL.map((e) => e.id));
    for (const key of QUICK_ADD_GROUP_KEYS) {
      const rows = quickAddExercisesForGroup(key, {});
      expect(rows.length, key).toBeGreaterThan(0);
      for (const r of rows) expect(fullIds.has(r.id), `${key}:${r.id}`).toBe(true);
    }
  });
});

describe('FULL-каталог: регион упражнения (getExerciseRegion)', () => {
  it('регион считается для supplement-упражнений, а для остальных fallback не падает и валиден', () => {
    // Известные TA/SS-упражнения: без поиска по FULL fallback ничего не находил и давал 'all'.
    expect(getExerciseRegion('tricep_pushdown', 'arms')).toBe('triceps');
    expect(getExerciseRegion('kettlebell_swing', 'legs')).toBe('hamstrings');
    expect(getExerciseRegion('ab_rollout', 'core')).toBe('abs');
    expect(getExerciseRegion('hanging_leg_raise', 'core')).toBe('abs');
    expect(getExerciseRegion('db_shrug', 'back')).toBe('upper_back');

    let resolvedSupplements = 0;
    for (const ex of supplementOnly) {
      const g = ex.group ?? '';
      const valid = new Set(['all', ...(REGION_MAP[g] ?? []).map((r) => r.id)]);
      let region: string | undefined;
      expect(() => {
        region = getExerciseRegion(ex.id, g);
      }, ex.id).not.toThrow();
      expect(valid.has(region!), `${ex.id} (${g}) → ${region}`).toBe(true);
      if (region !== 'all') resolvedSupplements++;
    }
    // По данным часть TA/SS-дополнений однозначно маппится в регион (остальные — честный 'all').
    expect(resolvedSupplements).toBeGreaterThan(0);

    // Неизвестный id не падает.
    expect(getExerciseRegion('not_a_real_exercise_id', 'chest')).toBe('all');
  });

  it('каждое FULL-упражнение возвращает только допустимый для своей группы регион', () => {
    const bad: string[] = [];
    for (const ex of EXERCISE_CATALOG_FULL) {
      const g = ex.group ?? '';
      if (!REGION_MAP[g]) continue;
      const valid = new Set(['all', ...REGION_MAP[g].map((r) => r.id)]);
      const r = getExerciseRegion(ex.id, g);
      if (!valid.has(r)) bad.push(`${ex.id} (${g}): ${r}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('FULL-каталог: вкладки лаборатории находят supplement-упражнение', () => {
  it('Шаг 1 (PrescriptionTab): selectedId supplement → карточка и имя отображаются', async () => {
    const sup = EXERCISE_CATALOG_FULL.find((e) => e.id === 'kettlebell_swing');
    expect(sup).toBeTruthy();
    render(<PrescriptionTab selectedId={sup!.id} />);

    await waitFor(() => {
      expect(screen.getByText(/Как читать графики Шага 1/)).toBeTruthy();
    });
    // Не пустая карточка «Выберите упражнение…».
    expect(screen.queryByText(/Выберите упражнение выше/)).toBeNull();
    expect(screen.getByText(/Профиль сопротивления/)).toBeTruthy();
    expect(screen.getByText(/Диагноз упражнения/)).toBeTruthy();
    // Имя supplement-упражнения попадает в историю диагнозов (кнопка «Имя · score»).
    await waitFor(() => {
      expect(screen.getByText(new RegExp(`^${escapeRe(sup!.name)} · \\d+$`))).toBeTruthy();
    });
  });

  it('Шаг 2 (TechniqueTab): список группы показывает supplement и счётчик объединённого каталога', () => {
    const sup = EXERCISE_CATALOG_FULL.find((e) => e.id === 'ab_rollout');
    expect(sup).toBeTruthy();
    // 2026-12-27: TechniqueTab считает по объединённому каталогу (FULL + ARM-only) в broad-группе.
    const totalInGroup = EXERCISE_LAB_CATALOG.filter((e) => broadGroupOf(e.group) === broadGroupOf(sup!.group)).length;
    const { container } = render(<TechniqueTab selectedId={sup!.id} />);
    fireEvent.click(screen.getByText(/Списком/));
    expect(screen.getAllByText(sup!.name).length).toBeGreaterThan(0);
    expect(container.textContent || '').toContain(`${totalInGroup} из ${totalInGroup} упражнений`);
  });

  it('Шаг 3 (ProSubstituteTab): selectedId supplement синхронизируется и отображается', async () => {
    const sup = EXERCISE_CATALOG_FULL.find((e) => e.id === 'tricep_pushdown');
    expect(sup).toBeTruthy();
    render(<ProSubstituteTab selectedId={sup!.id} />);

    await waitFor(() => {
      expect(screen.getByText(new RegExp(`Force-векторы · ${GROUP_RU[sup!.group]}`))).toBeTruthy();
    });
    expect(screen.getAllByText(sup!.name).length).toBeGreaterThan(0);
  });

  it('Шаг 4 (CompareTab): supplement-упражнение выбирается и сравнивается', () => {
    const sup = EXERCISE_CATALOG_FULL.find((e) => e.id === 'tricep_pushdown');
    expect(sup).toBeTruthy();
    render(<CompareTab initialId1={sup!.id} initialId2="bench_bar" />);
    expect(screen.getAllByText(sup!.name).length).toBeGreaterThan(0);
    expect(screen.queryByText('Выберите упражнение')).toBeNull();
  });
});
