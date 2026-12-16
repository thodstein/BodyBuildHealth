/**
 * manual-editor-fixes.test.tsx — регрессы ручного редактора:
 *  1. ротация ПЛ обновляет не только имя, но и lift/muscle альтернативы;
 *  2. «Заменить» блок без травмы предлагает ротацию (findRotationAlternatives),
 *     а при реальной травме остаётся на findSubstitutions;
 *  3. cloneWeek переносит deloadApplied — повторное переключение deload
 *     на клон-неделе не режет подходы второй раз.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import React, { useState } from 'react';
import {
  BBEditor,
  PLEditor,
  applyPlRotationAlternative,
  applySubstitutionLoad,
  blockSubstitutionCandidates,
  expandInjuredMuscles,
  plLiftForCatalogExercise,
} from '../ProgramEditorComponents';

// Лаборатория упражнений — тяжёлая модалка; здесь проверяем только колбэк
// выбора: что PLEditor пересчитывает lift/muscle выбранного упражнения.
vi.mock('../ExerciseLabPicker', () => ({
  ExerciseLabPicker: ({ onSelect, value }: { onSelect: (ex: any) => void; value: string }) => (
    <button
      type="button"
      data-test-lab-select
      onClick={() => onSelect({ id: 'leg_press', name: 'Жим ногами (45°)', group: 'legs' })}
    >
      lab:{value}
    </button>
  ),
}));
import { ConfirmDialogProvider } from '../ConfirmDialog';
import { createBlank } from '../../../../engines/user-program/program-store';
import type {
  BBProgramBody,
  PLProgramBody,
  PLWeek,
  UserBlock,
} from '../../../../engines/user-program/user-program.types';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('ПЛ-ротация: lift и muscle альтернативы', () => {
  it('lift выводится из альтернативы: жим ногами/гантели — accessory, не старый squat/bench', () => {
    expect(plLiftForCatalogExercise({ name: 'Приседания со штангой', group: 'legs' })).toBe('squat');
    expect(plLiftForCatalogExercise({ name: 'Жим ногами (45°)', group: 'legs' })).toBe('accessory');
    expect(plLiftForCatalogExercise({ name: 'Жим гантелей лёжа', group: 'chest' })).toBe('accessory');
    expect(plLiftForCatalogExercise({ name: 'Становая тяга (классика)', group: 'back' })).toBe('dead');
    expect(plLiftForCatalogExercise({ name: 'Тяга штанги в наклоне (прямой хват)', group: 'back' })).toBe('accessory');
  });

  it('applyPlRotationAlternative обновляет name, lift и muscle (группа каталога)', () => {
    const original = {
      name: 'Приседания со штангой',
      lift: 'squat' as const,
      muscle: 'quads',
      sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
      note: 'оставить',
    };
    const next = applyPlRotationAlternative(original, { name: 'Жим ногами (45°)', group: 'legs' });

    expect(next).toMatchObject({
      name: 'Жим ногами (45°)',
      lift: 'accessory',
      muscle: 'legs',
      sets: original.sets,
      note: 'оставить',
    });
    // исходный объект не мутирован
    expect(original).toMatchObject({ name: 'Приседания со штангой', lift: 'squat', muscle: 'quads' });
  });

  it('кнопка «Ротация ПЛ» в PLEditor обновляет lift/muscle во всех неделях', () => {
    const weeks: PLWeek[] = Array.from({ length: 4 }, (_, i) => ({
      week: i + 1,
      phase: 'accumulation' as const,
      deload: false,
      days: [
        {
          name: 'День 1',
          dayOfWeek: 0,
          exercises: [
            {
              name: 'Приседания со штангой',
              lift: 'squat' as const,
              muscle: 'legs',
              sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
            },
          ],
        },
      ],
    }));
    const body: PLProgramBody = {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: { squat: 140 },
      customWeeks: weeks,
    };
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <PLEditor body={body} onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    // Альтернатива №4 для приседа по каталогу (canReplace + substitutionGroup) — жим ногами.
    fireEvent.click(screen.getByRole('button', { name: 'Жим ногами (45°)' }));
    const next = onChange.mock.calls.at(-1)?.[0] as PLProgramBody;
    const updated = next.customWeeks!.map((w) => w.days[0].exercises[0]);

    expect(updated).toHaveLength(4);
    expect(updated.every((ex) => ex.name === 'Жим ногами (45°)')).toBe(true);
    expect(updated.every((ex) => ex.lift === 'accessory')).toBe(true);
    expect(updated.every((ex) => ex.muscle === 'legs')).toBe(true);
  });

  it('выбор упражнения в лаборатории PLEditor пересчитывает lift (не оставляет старую дисциплину)', () => {
    const body: PLProgramBody = {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [],
      weakPoints: [],
      notes: '',
      workMax: { squat: 140 },
      customWeeks: [
        {
          week: 1,
          phase: 'accumulation',
          deload: false,
          days: [
            {
              name: 'День 1',
              dayOfWeek: 0,
              exercises: [
                {
                  name: 'Приседания со штангой',
                  lift: 'squat',
                  muscle: 'legs',
                  sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 2 }],
                },
              ],
            },
          ],
        },
      ],
    };
    const onChange = vi.fn();
    const { container } = render(
      <ConfirmDialogProvider>
        <PLEditor body={body} onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    // Неделя в PLEditor свёрнута по умолчанию — раскрываем, чтобы увидеть упражнение.
    fireEvent.click(screen.getByRole('button', { name: /Неделя 1/ }));
    fireEvent.click(container.querySelector('[data-test-lab-select]') as HTMLElement);
    const next = onChange.mock.calls.at(-1)?.[0] as PLProgramBody;
    const updated = next.customWeeks![0].days[0].exercises[0];
    // Жим ногами — не соревновательный лифт: accessory, а не старый squat.
    expect(updated).toMatchObject({ name: 'Жим ногами (45°)', lift: 'accessory', muscle: 'legs' });
  });
});

describe('Замена блока без травмы: ротация вместо no-op', () => {
  function bbBodyWithSquat(): BBProgramBody {
    const base = createBlank('bb').bb!;
    const block: UserBlock = {
      id: 'blk-squat',
      type: 'compound',
      exerciseName: 'Приседания со штангой',
      muscle: 'legs',
      role: 'primary',
      sets: [{ reps: 5, rir: 2, weight: 100, restSec: 180 }],
    };
    return {
      ...base,
      weeks: [
        {
          ...base.weeks[0],
          sessions: [{ ...base.weeks[0].sessions[0], blocks: [block] }],
        },
      ],
    };
  }

  it('blockSubstitutionCandidates без травмы возвращает ротацию без исходного упражнения', () => {
    const candidates = blockSubstitutionCandidates('Приседания со штангой', 'legs', new Set());
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.some((r) => r.exercise.name === 'Фронтальные приседания')).toBe(true);
    expect(candidates.every((r) => r.exercise.name !== 'Приседания со штангой')).toBe(true);
  });

  it('без безопасных альтернатив при реальной травме — честный фолбэк «уменьшенная нагрузка», без травмирующих кандидатов', () => {
    const candidates = blockSubstitutionCandidates('Приседания со штангой', 'legs', new Set(['legs']));
    expect(candidates).toHaveLength(1);
    expect(candidates[0].exercise.name).toBe('Приседания со штангой');
    expect(candidates[0].weightPct).toBe(0.6);
    expect(candidates[0].volumePct).toBe(0.5);
  });

  it('травма PRO-ключом (quads) закрывает и блок с каталог-группой (legs)', () => {
    // В профиле травма может быть `quads`, а блок — `legs`: точное сравнение
    // строк пропускало травму и предлагало приседания/жим ногами.
    expect(expandInjuredMuscles(new Set(['quads'])).has('legs')).toBe(true);
    expect(expandInjuredMuscles(new Set(['legs'])).has('quads')).toBe(true);

    const candidates = blockSubstitutionCandidates('Приседания со штангой', 'legs', new Set(['quads']));
    expect(candidates.length).toBeGreaterThan(0);
    // Ни один кандидат-замена не нагружает травмированные ноги; исходное
    // упражнение допустимо только как честный фолбэк со сниженной нагрузкой.
    for (const candidate of candidates) {
      const isReducedSame = candidate.exercise.name === 'Приседания со штангой' && candidate.weightPct < 1;
      if (!isReducedSame) expect(candidate.exercise.group).not.toBe('legs');
    }
  });

  it('applySubstitutionLoad применяет множители движка: 4×100 → 2×60 (0.6/0.5), 1/1 не меняет', () => {
    const sets = [
      { weight: 100, reps: 5, rir: 2 },
      { weight: 100, reps: 5, rir: 2 },
      { weight: 100, reps: 5, rir: 2 },
      { weight: 100, reps: 5, rir: 2 },
    ];
    const reduced = applySubstitutionLoad(sets, { weightPct: 0.6, volumePct: 0.5 });
    expect(reduced).toHaveLength(2);
    expect(reduced.every((set) => set.weight === 60)).toBe(true);
    // Обычная замена (1/1) возвращает исходный массив без изменений.
    expect(applySubstitutionLoad(sets, { weightPct: 1, volumePct: 1 })).toBe(sets);
  });

  it('кнопка 🔄 в BBEditor показывает альтернативы и применяет выбор', () => {
    const onChange = vi.fn();
    render(
      <ConfirmDialogProvider>
        <BBEditor body={bbBodyWithSquat()} level="intermediate" onChange={onChange} />
      </ConfirmDialogProvider>,
    );

    fireEvent.click(screen.getByTitle('Подобрать замену — учтёт оборудование и травмы, не меняя объём'));
    const panelTitle = screen.getByText(/Замены для «Приседания со штангой»/);
    const panel = panelTitle.parentElement as HTMLElement;
    const alternative = within(panel).getByText('Фронтальные приседания');
    fireEvent.click(alternative.closest('button') as HTMLButtonElement);

    const next = onChange.mock.calls.at(-1)?.[0] as BBProgramBody;
    expect(next.weeks[0].sessions[0].blocks[0]).toMatchObject({
      exerciseName: 'Фронтальные приседания',
      muscle: 'legs',
    });
  });
});

describe('PLEditor cloneWeek: deloadApplied', () => {
  it('клон deload-недели сохраняет deloadApplied и не режет подходы при повторном deload', () => {
    const body: PLProgramBody = {
      direction: 'pl',
      sourceCycleId: null,
      schedule: [{ sessionIdx: 0, dayOfWeek: 0 }],
      weakPoints: [],
      notes: '',
      workMax: {},
      customWeeks: [
        {
          week: 1,
          phase: 'deload',
          deload: true,
          deloadApplied: true,
          days: [
            {
              name: 'День 1',
              dayOfWeek: 0,
              exercises: [
                {
                  name: 'Присед',
                  lift: 'squat',
                  muscle: 'legs',
                  sets: [{ pct: 0.75, reps: 5, sets: 3, rir: 4 }],
                },
              ],
            },
          ],
        },
      ],
    };
    const onBody = vi.fn();
    function Harness() {
      const [state, setState] = useState(body);
      return (
        <ConfirmDialogProvider>
          <PLEditor
            body={state}
            onChange={(next) => {
              onBody(next);
              setState(next);
            }}
          />
        </ConfirmDialogProvider>
      );
    }
    render(<Harness />);

    fireEvent.click(screen.getByLabelText('Копировать неделю 1'));
    const cloned = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(cloned.customWeeks).toHaveLength(2);
    expect(cloned.customWeeks![1]).toMatchObject({ week: 2, phase: 'deload', deload: true, deloadApplied: true });

    // Выключаем и снова включаем deload на клоне: протокол уже применён — подходы не режутся.
    fireEvent.click(screen.getByLabelText('Deload недели 2'));
    fireEvent.click(screen.getByLabelText('Deload недели 2'));
    const after = onBody.mock.calls.at(-1)?.[0] as PLProgramBody;
    expect(after.customWeeks![1]).toMatchObject({ deload: true, phase: 'deload', deloadApplied: true });
    expect(after.customWeeks![1].days[0].exercises[0].sets[0]).toMatchObject({ sets: 3, rir: 4 });
  });
});
