/**
 * manual-wave14-catalog-replace.test.tsx — P2: явные canReplace-связи FULL-каталога
 * (TA/SS-дополнения, в т.ч. вне своей группы) видны в Шаге 3 лаборатории и в
 * калькуляторе упражнений, а базовые SUBSTITUTION_MAP-замены не сломаны.
 *
 * deficit_snatch (legs, canReplace: ['snatch_pull']) → snatch_pull (back).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  EXERCISE_CATALOG_FULL,
  canReplace,
  getExerciseByIdFull,
  getSubstitutes,
} from '../../../../core/exercise-catalog';
import ProSubstituteTab from '../ExerciseLabProSubstitute';
import { ExerciseCalcTab } from '../ExerciseCalcTab';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** Кликает по PopupSelect с данным label и выбирает опцию с данным текстом. */
function pickFromPopup(label: string, optionText: string) {
  fireEvent.click(screen.getByText(label));
  const dialog = screen.getByRole('dialog');
  fireEvent.click(within(dialog).getByText(optionText));
}

describe('FULL-каталог: canReplace-связи записей в заменах (P2)', () => {
  it('предусловие: deficit_snatch → snatch_pull разрешена и обе записи в FULL', () => {
    const a = getExerciseByIdFull('deficit_snatch');
    const b = getExerciseByIdFull('snatch_pull');
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    expect(a!.group).not.toBe(b!.group);
    expect(a!.canReplace).toContain('snatch_pull');
    expect(canReplace('deficit_snatch', 'snatch_pull')).toBe(true);
    expect(EXERCISE_CATALOG_FULL.some((e) => e.id === 'deficit_snatch')).toBe(true);
    expect(EXERCISE_CATALOG_FULL.some((e) => e.id === 'snatch_pull')).toBe(true);
  });

  it('Шаг 3: для deficit_snatch «Рывковая тяга» (snatch_pull) есть в допустимых и в списке', async () => {
    const pull = getExerciseByIdFull('snatch_pull')!;
    render(<ProSubstituteTab selectedId="deficit_snatch" />);

    await waitFor(() => {
      expect(screen.getByText(/Force-векторы · Ноги/)).toBeTruthy();
    });
    // Допустимые замены (rankedSubs): явная canReplace-связь из другой группы.
    expect(screen.getByText(/Допустимые \(1\)/)).toBeTruthy();
    expect(screen.getAllByText(pull.name).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Прямая замена из каталога').length).toBeGreaterThan(0);
    // Кандидат расширил subExList → виден и в секции «Все в группе».
    expect(screen.getByText(/Все в группе/)).toBeTruthy();
  });

  it('Шаг 3: базовое squat по-прежнему показывает замены из SUBSTITUTION_MAP', async () => {
    const mapSubs = getSubstitutes('squat')?.substitutes ?? [];
    expect(mapSubs.length).toBeGreaterThan(0);
    const valid = mapSubs
      .map((s) => ({ id: s.id, name: getExerciseByIdFull(s.id)?.name }))
      .filter((s): s is { id: string; name: string } => !!s.name && canReplace('squat', s.id));
    expect(valid.length).toBeGreaterThan(0);

    render(<ProSubstituteTab selectedId="squat" />);
    await waitFor(() => {
      expect(screen.getByText(/Force-векторы · Ноги/)).toBeTruthy();
    });
    expect(screen.getByText(/Допустимые \(/)).toBeTruthy();
    for (const v of valid) {
      expect(screen.getAllByText(v.name).length).toBeGreaterThan(0);
    }
  });

  it('Калькулятор: для deficit_snatch в «Возможные замены» попадает «Рывковая тяга»', async () => {
    const snatch = getExerciseByIdFull('deficit_snatch')!;
    const pull = getExerciseByIdFull('snatch_pull')!;
    render(<ExerciseCalcTab />);

    // Группа → legs, затем выбор supplement-упражнения из FULL.
    pickFromPopup('Группа мышц', 'Ноги');
    pickFromPopup('Упражнение', snatch.name);
    fireEvent.click(screen.getByText(/Подобрать замену/));

    await waitFor(() => {
      expect(screen.getByText(/Возможные замены/)).toBeTruthy();
    });
    expect(screen.getAllByText(pull.name).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Прямая замена из каталога').length).toBeGreaterThan(0);
  });

  it('Калькулятор: базовое squat сохраняет замены из SUBSTITUTION_MAP', async () => {
    const squat = getExerciseByIdFull('squat')!;
    const valid = (getSubstitutes('squat')?.substitutes ?? [])
      .filter((s) => canReplace('squat', s.id) && !!getExerciseByIdFull(s.id))
      .map((s) => getExerciseByIdFull(s.id)!.name);
    expect(valid.length).toBeGreaterThan(0);

    render(<ExerciseCalcTab />);
    pickFromPopup('Группа мышц', 'Ноги');
    pickFromPopup('Упражнение', squat.name);
    fireEvent.click(screen.getByText(/Подобрать замену/));

    await waitFor(() => {
      expect(screen.getByText(/Возможные замены/)).toBeTruthy();
    });
    for (const name of valid) {
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    }
  });
});
