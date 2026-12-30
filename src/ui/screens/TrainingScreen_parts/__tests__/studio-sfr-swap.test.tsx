/**
 * studio-sfr-swap.test.tsx — L-V7 «SFR-замены и профиль сопротивления».
 *  - рекомендации движка (findBetterExerciseSwaps) оформлены как «рекомендации с Δ»:
 *    текущее упражнение + SFR/тир/профиль сопротивления/стабильность/распорка,
 *    опции с SFR, Δ SFR, профилем, причиной и кнопкой «Заменить»;
 *  - переключатель цели (масса/сила) сохраняет aria-label + aria-pressed;
 *  - deep-link «Открыть в лаборатории» шлёт training-open-tab с detail 'exercise_lab';
 *  - пустой список — честный EmptyState; нет SFR-данных — прочерки, не NaN/undefined;
 *  - справочник «SFR-экономика (справка)» — LedgerTable с профилем и стабильностью.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  SfrSwapCard,
  buildSfrReferenceRows,
  formatSfr,
  formatSfrDelta,
  lengthBiasLabel,
  stabilityLabel,
  type SfrSwapGoal,
} from '../StudioSfrSwapCard';
import {
  findBetterExerciseSwaps,
  type ExerciseSwapRec,
  type ProExerciseRow,
} from '../../../../engines/volume-optimizer-pro.engine';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const BENCH_ROW: ProExerciseRow = { id: 'r1', exerciseId: 'bench_bar', week: 1, day: 1, weight: 80, reps: 5, sets: 4 };
const ROW_ROW: ProExerciseRow = { id: 'r2', exerciseId: 'row_bar', week: 1, day: 2, weight: 60, reps: 8, sets: 3 };
const ROWS: ProExerciseRow[] = [BENCH_ROW, ROW_ROW];

function swapsFor(goal: SfrSwapGoal): ExerciseSwapRec[] {
  return findBetterExerciseSwaps([BENCH_ROW], 'intermediate', { goal, level: 'intermediate' });
}

const HYPER_SWAPS = swapsFor('hypertrophy');
const STRENGTH_SWAPS = swapsFor('strength');

function renderCard(overrides: Partial<React.ComponentProps<typeof SfrSwapCard>> = {}) {
  const onGoalChange = vi.fn();
  const onSwap = vi.fn();
  const props: React.ComponentProps<typeof SfrSwapCard> = {
    swaps: HYPER_SWAPS,
    goal: 'hypertrophy',
    onGoalChange,
    onSwap,
    equipment: ['barbell', 'cable'],
    level: 'intermediate',
    rows: ROWS,
    ...overrides,
  };
  const view = render(<SfrSwapCard {...props} />);
  return { ...view, onGoalChange, onSwap };
}

describe('StudioSfrSwapCard — чистые помощники (профиль и Δ)', () => {
  it('подписи профиля сопротивления: lengthened / mid / peak', () => {
    expect(lengthBiasLabel('lengthened')).toBe('растянутая позиция (lengthened)');
    expect(lengthBiasLabel('shortened')).toBe('пиковое сокращение (peak)');
    expect(lengthBiasLabel('short')).toBe('пиковое сокращение (peak)');
    expect(lengthBiasLabel('mid')).toBe('средняя (mid)');
    expect(lengthBiasLabel(undefined)).toBe('профиль не указан');
  });

  it('подписи стабильности: supported / free / unstable', () => {
    expect(stabilityLabel('supported')).toBe('с опорой');
    expect(stabilityLabel('free')).toBe('свободный вес');
    expect(stabilityLabel('unstable')).toBe('нестабильно');
    expect(stabilityLabel(undefined)).toBe('стабильность не указана');
  });

  it('formatSfr / formatSfrDelta: аккуратные прочерки вместо NaN/undefined', () => {
    expect(formatSfr(2.3332555)).toBe('2.33');
    expect(formatSfr(0)).toBe('0.00');
    expect(formatSfr(Number.NaN)).toBe('—');
    expect(formatSfr(undefined)).toBe('—');
    expect(formatSfrDelta(1.7108)).toBe('+1.71 SFR');
    expect(formatSfrDelta(-0.2)).toBe('-0.20 SFR');
    expect(formatSfrDelta(0)).toBe('0.00 SFR');
    expect(formatSfrDelta(null)).toBe('—');
    expect(formatSfrDelta(Number.NaN)).toBe('—');
  });

  it('buildSfrReferenceRows: уникальные упражнения, без дублей и неизвестных id', () => {
    const dupRows: ProExerciseRow[] = [
      { ...BENCH_ROW, id: 'a' },
      { ...BENCH_ROW, id: 'b' },
      ROW_ROW,
      { id: 'c', exerciseId: 'no_such_exercise', week: 1, day: 1, weight: 1, reps: 1, sets: 1 },
    ];
    const refs = buildSfrReferenceRows(dupRows);
    expect(refs.map((r) => r.exerciseId)).toEqual(['bench_bar', 'row_bar']);
    expect(refs[0].name).toBe('Жим штанги лёжа');
    expect(refs[0].tier).toBe('B');
    expect(refs[0].sfr).toBeCloseTo(85 / 115.001, 6);
    expect(refs[0].bestFor).toBe('Сила + масса груди/трицепса');
    expect(refs[0].lengthBias).toBe('средняя (mid)');
    expect(refs[0].stability).toBe('свободный вес');
    expect(refs[1].name).toBe('Тяга штанги в наклоне (прямой хват)');
    expect(buildSfrReferenceRows(dupRows, 1)).toHaveLength(1);
    expect(buildSfrReferenceRows(undefined)).toEqual([]);
  });
});

describe('StudioSfrSwapCard — рекомендации с Δ и объяснением (цель «масса»)', () => {
  it('текущее упражнение: SFR 0.74, тир B, профиль mid, свободный вес, распорка 60/100, goalNote', () => {
    const { container } = renderCard();
    expect(HYPER_SWAPS).toHaveLength(1);
    const rec = screen.getByRole('article', { name: 'SFR-замена: Жим штанги лёжа' });

    expect(within(rec).getByText('Жим штанги лёжа')).toBeTruthy();
    expect(within(rec).getByText('Тир B')).toBeTruthy();
    expect(within(rec).getByText('SFR 0.74')).toBeTruthy();
    expect(within(rec).getByText('Профиль сопротивления: средняя (mid)')).toBeTruthy();
    expect(within(rec).getByText('Стабильность: свободный вес')).toBeTruthy();
    expect(within(rec).getByText('Распорка/пояс: 60/100')).toBeTruthy();
    expect(within(rec).getByText('Лучше всего для: Сила + масса груди/трицепса')).toBeTruthy();
    expect(within(rec).getByText('масса: нейтрально')).toBeTruthy();
    expect(container.textContent).not.toContain('NaN');
    expect(container.textContent).not.toContain('undefined');
  });

  it('опции: SFR, Δ +1.71 SFR, растянутая позиция (lengthened), с опорой, причина движка', () => {
    const { container } = renderCard();
    const firstOption = HYPER_SWAPS[0].betterOptions[0];
    expect(firstOption.exerciseId).toBe('cable_fly');

    const options = screen.getAllByRole('listitem');
    expect(options).toHaveLength(HYPER_SWAPS[0].betterOptions.length);

    const option = options[0];
    expect(within(option).getByText(firstOption.name)).toBeTruthy();
    expect(within(option).getByText('SFR 2.45')).toBeTruthy();
    expect(within(option).getByText('Δ +1.71 SFR')).toBeTruthy();
    expect(within(option).getByText('Профиль: растянутая позиция (lengthened)')).toBeTruthy();
    expect(within(option).getByText('Стабильность: с опорой')).toBeTruthy();
    expect(within(option).getByText('Лучше всего для: Пиковое сокращение, пампинг')).toBeTruthy();
    expect(within(option).getByText(/Высший SFR-тир/)).toBeTruthy();
    expect(within(option).getByText(/на длине/)).toBeTruthy();

    const deltas = Array.from(container.querySelectorAll('.tstudio-sfr-delta'));
    expect(deltas).toHaveLength(HYPER_SWAPS[0].betterOptions.length);
    deltas.forEach((el) => {
      expect(el.getAttribute('data-delta')).toBe('up');
      expect(el.textContent).toBe('Δ +1.71 SFR');
    });
  });

  it('кнопка «Заменить» есть у каждой опции и зовёт onSwap(current, option)', () => {
    const { onSwap } = renderCard();
    const opts = HYPER_SWAPS[0].betterOptions;
    const swapButtons = screen.getAllByRole('button', { name: /^Заменить на / });
    expect(swapButtons).toHaveLength(opts.length);

    fireEvent.click(swapButtons[0]);
    expect(onSwap).toHaveBeenCalledTimes(1);
    expect(onSwap).toHaveBeenLastCalledWith('bench_bar', opts[0].exerciseId);

    fireEvent.click(swapButtons[1]);
    expect(onSwap).toHaveBeenCalledTimes(2);
    expect(onSwap).toHaveBeenLastCalledWith('bench_bar', opts[1].exerciseId);

    // Прошлая логика «только первая опция» снята: каждая опция применяется.
    fireEvent.click(swapButtons[2]);
    expect(onSwap).toHaveBeenLastCalledWith('bench_bar', opts[2].exerciseId);
  });

  it('цель «масса» активна (aria-pressed), клик по «сила» зовёт onGoalChange', () => {
    const { onGoalChange } = renderCard();
    const mass = screen.getByLabelText('SFR-цель: масса');
    const strength = screen.getByLabelText('SFR-цель: сила');
    expect(mass.getAttribute('aria-pressed')).toBe('true');
    expect(strength.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(strength);
    expect(onGoalChange).toHaveBeenCalledTimes(1);
    expect(onGoalChange).toHaveBeenCalledWith('strength');
  });

  it('заметка про инвентарь: перечисляет оборудование и отсечение чужих замен', () => {
    renderCard();
    expect(screen.getByText(/Инвентарь: barbell, cable · чужие упражнения отсечены из замен/)).toBeTruthy();
  });

  it('заметка про инвентарь без профиля: без фильтра по оборудованию; новичкам — примечание', () => {
    renderCard({ equipment: undefined, level: 'beginner' });
    expect(screen.getByText(/Инвентарь в профиле не задан — замены без фильтра по оборудованию/)).toBeTruthy();
    expect(screen.getByText(/новичкам движок не предлагает сложные паттерны/)).toBeTruthy();
  });
});

describe('StudioSfrSwapCard — цель «сила» пересчитывает SFR и Δ', () => {
  it('bench_bar: тир A, SFR 0.85; опции SFR 2.33, Δ +1.48 SFR, сила-приоритет', () => {
    renderCard({ swaps: STRENGTH_SWAPS, goal: 'strength' });
    expect(screen.getByLabelText('SFR-цель: сила').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('SFR-цель: масса').getAttribute('aria-pressed')).toBe('false');

    const rec = screen.getByRole('article', { name: 'SFR-замена: Жим штанги лёжа' });
    expect(within(rec).getByText('Тир A')).toBeTruthy();
    expect(within(rec).getByText('SFR 0.85')).toBeTruthy();
    expect(within(rec).getByText('сила-приоритет: специфичность лифта')).toBeTruthy();

    const option = screen.getAllByRole('listitem')[0];
    expect(within(option).getByText('SFR 2.33')).toBeTruthy();
    expect(within(option).getByText('Δ +1.48 SFR')).toBeTruthy();
  });
});

describe('StudioSfrSwapCard — связь с Exercise Lab', () => {
  it('«Открыть в лаборатории» диспатчит training-open-tab с detail exercise_lab', () => {
    const events: unknown[] = [];
    const handler = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener('training-open-tab', handler);
    try {
      renderCard({ swaps: HYPER_SWAPS.slice(0, 1) });
      expect(events).toEqual([]);
      fireEvent.click(screen.getByLabelText('Открыть упражнение в лаборатории'));
      expect(events).toEqual(['exercise_lab']);
    } finally {
      window.removeEventListener('training-open-tab', handler);
    }
  });

  it('onOpenLab переопределяет переход и не шлёт событие', () => {
    const onOpenLab = vi.fn();
    const events: unknown[] = [];
    const handler = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener('training-open-tab', handler);
    try {
      renderCard({ swaps: HYPER_SWAPS.slice(0, 1), onOpenLab });
      fireEvent.click(screen.getByLabelText('Открыть упражнение в лаборатории'));
      expect(onOpenLab).toHaveBeenCalledTimes(1);
      expect(events).toEqual([]);
    } finally {
      window.removeEventListener('training-open-tab', handler);
    }
  });
});

describe('StudioSfrSwapCard — пустые и неполные данные', () => {
  it('пустой список замен: EmptyState, цель и справка остаются, без NaN/undefined', () => {
    const { container } = renderCard({ swaps: [], rows: undefined, equipment: undefined });
    expect(screen.getByText('Замен не найдено')).toBeTruthy();
    expect(screen.getByText(/SFR-профиль упражнений не лучше текущего или нет данных SFR-DB/)).toBeTruthy();
    expect(screen.getByLabelText('SFR-цель: масса')).toBeTruthy();
    expect(screen.getByLabelText('SFR-цель: сила')).toBeTruthy();
    expect(screen.getByText('Нет данных SFR для упражнений программы.')).toBeTruthy();
    expect(screen.getByText('SFR-экономика (справка)')).toBeTruthy();
    expect(container.textContent).not.toContain('NaN');
    expect(container.textContent).not.toContain('undefined');
  });

  it('неизвестные упражнения без SFR-данных: прочерки и честные подписи, onSwap работает', () => {
    const unknownSwaps: ExerciseSwapRec[] = [
      {
        currentExerciseId: 'unknown_ex_1',
        currentName: 'Неизвестное упражнение',
        currentSFR: Number.NaN,
        betterOptions: [
          {
            exerciseId: 'unknown_ex_2',
            name: 'Кандидат без SFR',
            sfr: Number.NaN,
            muscleMatch: 100,
            reason: 'Тестовая причина замены',
          },
        ],
      },
    ];
    const { onSwap, container } = renderCard({ swaps: unknownSwaps, rows: undefined });
    expect(screen.getByText('Неизвестное упражнение')).toBeTruthy();
    expect(screen.getAllByText('SFR —')).toHaveLength(2);
    expect(screen.getByText('Δ —')).toBeTruthy();
    expect(screen.getByText('Профиль сопротивления: профиль не указан')).toBeTruthy();
    expect(screen.getAllByText(/Стабильность: стабильность не указана/)).toHaveLength(2);
    expect(screen.getByText('Кандидат без SFR')).toBeTruthy();
    expect(screen.getByText('Профиль: профиль не указан')).toBeTruthy();
    expect(screen.getByText('Тестовая причина замены')).toBeTruthy();

    const deltas = Array.from(container.querySelectorAll('.tstudio-sfr-delta'));
    expect(deltas).toHaveLength(1);
    expect(deltas[0].getAttribute('data-delta')).toBe('na');

    expect(container.textContent).not.toContain('NaN');
    expect(container.textContent).not.toContain('undefined');

    fireEvent.click(screen.getByRole('button', { name: 'Заменить на Кандидат без SFR' }));
    expect(onSwap).toHaveBeenCalledWith('unknown_ex_1', 'unknown_ex_2');
  });
});

describe('StudioSfrSwapCard — справочник «SFR-экономика (справка)» и дисклеймер', () => {
  it('LedgerTable: колонки Упражнение/Тир/SFR/Лучше всего для/Профиль/Стабильность и строки программы', () => {
    renderCard();
    expect(screen.getByText('SFR-экономика (справка)')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'SFR-экономика упражнений' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Упражнение', 'Тир', 'SFR', 'Лучше всего для', 'Профиль', 'Стабильность']);
    const bodyRows = table.querySelectorAll('tbody tr');
    expect(bodyRows).toHaveLength(2);
    expect(table.textContent).toContain('Жим штанги лёжа');
    expect(table.textContent).toContain('Тяга штанги в наклоне (прямой хват)');
    expect(table.textContent).toContain('0.74');
    expect(table.textContent).toContain('0.77');
    expect(table.textContent).toContain('средняя (mid)');
    expect(table.textContent).toContain('свободный вес');
  });

  it('Note про ориентир и Maeo 2023 (идея), не индивидуальный прогноз', () => {
    const { container } = renderCard();
    const note = container.querySelector('.tstudio-note');
    expect(note).not.toBeNull();
    expect(note?.textContent).toContain('SFR и профиль сопротивления — ориентир');
    expect(note?.textContent).toContain('Maeo 2023 (идея)');
    expect(note?.textContent).toContain('не индивидуальный прогноз');
  });
});
