/**
 * manual-quick-templates-wizard.test.tsx — хелперы быстрых шаблонов и визарда:
 *  - wizardMetaPatchFor: сплит/фокус/интенсивность — для bb/hybrid, прогрессия/объём — только bb,
 *    PL/arm не получают чужих meta-полей; пустые/невалидные значения игнорируются;
 *  - buildBBSkeleton: валидный splitPattern задаёт schedule/sessionTag/name,
 *    несовместимый с днями — авто-подбор как раньше;
 *  - состояния ББ-параметров визарда сбрасываются при смене направления,
 *    закрытии и повторном открытии.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  ProgramManagerPanelWithProvider,
  buildArmSkeleton,
  buildBBSkeleton,
  wizardMetaPatchFor,
} from '../ProgramManagerPanel';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('wizardMetaPatchFor: meta-поля по направлению', () => {
  const all = {
    splitPattern: 'fullbody_3',
    trainingFocus: 'strength',
    loadStrategy: 'wave',
    volumeGoal: 'mrv',
    intensityTechnique: 'drop_set',
  };

  it('bb пишет все пять параметров', () => {
    expect(wizardMetaPatchFor('bb', all)).toEqual({
      splitPattern: 'fullbody_3',
      trainingFocus: 'strength',
      loadStrategy: 'wave',
      volumeGoal: 'mrv',
      intensityTechnique: 'drop_set',
    });
  });

  it('hybrid пишет splitPattern, trainingFocus и intensityTechnique', () => {
    expect(wizardMetaPatchFor('hybrid', all)).toEqual({
      splitPattern: 'fullbody_3',
      trainingFocus: 'strength',
      intensityTechnique: 'drop_set',
    });
  });

  it('pl/arm не получают ББ-параметров', () => {
    expect(wizardMetaPatchFor('pl', all)).toEqual({});
    expect(wizardMetaPatchFor('arm', all)).toEqual({});
  });

  it('bb: focusGroup и specializationMode пишутся; hybrid/pl/arm их не получают', () => {
    expect(wizardMetaPatchFor('bb', { focusGroup: 'glutes', specializationMode: true })).toEqual({
      focusGroup: 'glutes',
      specializationMode: true,
    });
    expect(wizardMetaPatchFor('hybrid', { focusGroup: 'glutes', specializationMode: true })).toEqual({});
    expect(wizardMetaPatchFor('pl', { focusGroup: 'glutes', specializationMode: true })).toEqual({});
    expect(wizardMetaPatchFor('arm', { focusGroup: 'glutes', specializationMode: true })).toEqual({});
  });

  it('bb: невалидный focusGroup и specializationMode=false не пишутся', () => {
    expect(wizardMetaPatchFor('bb', { focusGroup: 'bogus', specializationMode: false })).toEqual({});
    expect(wizardMetaPatchFor('bb', { focusGroup: '  ', specializationMode: true })).toEqual({
      specializationMode: true,
    });
  });

  it('пустые и невалидные значения не пишутся', () => {
    expect(
      wizardMetaPatchFor('bb', {
        splitPattern: '  ',
        trainingFocus: 'nope',
        loadStrategy: 'x',
        volumeGoal: 'max',
        intensityTechnique: 'nope',
      }),
    ).toEqual({});
    expect(
      wizardMetaPatchFor('hybrid', {
        splitPattern: 'phul_4',
        loadStrategy: 'wave',
        volumeGoal: 'mrv',
        intensityTechnique: '  ',
      }),
    ).toEqual({
      splitPattern: 'phul_4',
    });
  });
});

describe('buildBBSkeleton: явный splitPattern', () => {
  it('совместимый splitPattern задаёт sessionTag в focus и name', () => {
    const weeks = buildBBSkeleton(4, 2, 'upper_lower_4');
    expect(weeks).toHaveLength(2);
    expect(weeks[0].sessions).toHaveLength(4);
    expect(weeks[0].sessions.map((s) => s.name)).toEqual(['Upper', 'Lower', 'Upper', 'Lower']);
    expect(weeks[0].sessions.map((s) => s.focus)).toEqual(['Upper', 'Lower', 'Upper', 'Lower']);
    expect(weeks[0].sessions.map((s) => s.dayOfWeek)).toEqual([0, 1, 3, 4]);
    expect(weeks[0].sessions.every((s) => s.blocks.length === 0)).toBe(true);
    expect(weeks[1].sessions.map((s) => s.name)).toEqual(['Upper', 'Lower', 'Upper', 'Lower']);
  });

  it('несовместимый с днями splitPattern игнорируется — авто-подбор как раньше', () => {
    const weeks = buildBBSkeleton(4, 1, 'ppl_6');
    expect(weeks[0].sessions).toHaveLength(4);
    expect(weeks[0].sessions.map((s) => s.name)).toEqual(['День 1', 'День 2', 'День 3', 'День 4']);
    expect(weeks[0].sessions.map((s) => s.focus)).toEqual(['Upper', 'Lower', 'Upper', 'Lower']);
  });
});

describe('buildArmSkeleton: дни недели без повторов', () => {
  it('6 дней получают канон тренировочных дней Пн·Ср·Пт·Вт·Чт·Сб (без повторов)', () => {
    const weeks = buildArmSkeleton(6, 1);
    const dows = weeks[0].sessions.map((s) => s.dayOfWeek);
    expect(dows).toEqual([0, 2, 4, 1, 3, 5]);
    expect(new Set(dows).size).toBe(6);
    expect(buildArmSkeleton(3, 1)[0].sessions.map((s) => s.dayOfWeek)).toEqual([0, 2, 4]);
  });
});

describe('визард: выбор Пауэрлифтинга переключает цель на powerlifting (RU-подпись в сводке)', () => {
  it('на шаге параметров цель показана RU-подписью, селект цели disabled', async () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    clickWizard(container);
    expect(await screen.findByText(/Визард — шаг 1 из 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Пауэрлифтинг/ }));
    fireEvent.click(screen.getByText('Далее →'));
    const goalLabel = container.querySelector('.manual-wiz-summary [data-goal-label]')?.textContent ?? '';
    expect(goalLabel).toBe('🏆 Пауэрлифтинг');
    expect(goalLabel).not.toContain('powerlifting');
    const summary = container.querySelector('.manual-wiz-summary')?.textContent ?? '';
    expect(summary).toContain('Пауэрлифтинг');
    expect(summary).not.toContain('powerlifting');
    expect(summary).not.toContain('hypertrophy');
    const goalField = screen.getByLabelText('Цель программы');
    expect(goalField).toBeDisabled();
    expect(goalField.textContent).toContain('Пауэрлифтинг');
    expect(goalField.textContent).not.toContain('—');
  });
});

describe('визард: состояния ББ-параметров сбрасываются', () => {
  it('смена направления и закрытие/повторное открытие очищают сплит/фокус/прогрессию/объём/интенсивность', async () => {
    const { container } = render(<ProgramManagerPanelWithProvider />);
    clickWizard(container);
    expect(await screen.findByText(/Визард — шаг 1 из 3/)).toBeInTheDocument();

    // Шаг 2 (ББ): выбираем сплит, стратегию прогрессии, интенсивность и специализацию.
    fireEvent.click(screen.getByText('Далее →'));
    selectOption('Сплит программы', /Верх\/Низ 4×\/нед · 4д\/7дн/);
    selectOption('Стратегия прогрессии', /Wave/);
    selectOption('Интенсивность', /Drop-set/);
    selectOption('Специализация (мышца)', /Ягодицы/);
    selectOption('Режим специализации', /вкл/);
    const summary = container.querySelector('.manual-wiz-bb-summary');
    expect(summary?.textContent).toContain('Верх/Низ 4×/нед');
    expect(summary?.textContent).toContain('Wave');
    expect(summary?.textContent).toContain('Drop-set');
    expect(summary?.textContent).toContain('Ягодицы');
    expect(summary?.textContent).toContain('Режим специализации');

    // Меняем направление на ПЛ и обратно на ББ — ББ-параметры сброшены.
    fireEvent.click(screen.getByText('← Назад'));
    fireEvent.click(screen.getByRole('button', { name: /Пауэрлифтинг/ }));
    fireEvent.click(screen.getByText('Далее →'));
    expect(screen.queryByLabelText('Сплит программы')).toBeNull();
    expect(screen.queryByLabelText('Интенсивность')).toBeNull();
    fireEvent.click(screen.getByText('← Назад'));
    fireEvent.click(screen.getByRole('button', { name: /Бодибилдинг/ }));
    fireEvent.click(screen.getByText('Далее →'));
    expect(screen.getByLabelText('Сплит программы').textContent).toContain('Авто');
    expect(screen.getByLabelText('Фокус тренировки').textContent).toContain('Авто');
    expect(screen.getByLabelText('Стратегия прогрессии').textContent).toContain('Авто');
    expect(screen.getByLabelText('Цель объёма').textContent).toContain('Авто');
    expect(screen.getByLabelText('Интенсивность').textContent).toContain('Авто');
    expect(screen.getByLabelText('Специализация (мышца)').textContent).toContain('Авто');
    expect(screen.getByLabelText('Режим специализации').textContent).toContain('выкл');
    expect(container.querySelector('.manual-wiz-bb-summary')).toBeNull();

    // Выбираем снова и закрываем через «Отмена» — после повторного открытия пусто.
    selectOption('Сплит программы', /Верх\/Низ 4×\/нед · 4д\/7дн/);
    selectOption('Стратегия прогрессии', /Wave/);
    selectOption('Интенсивность', /Rest-pause/);
    expect(container.querySelector('.manual-wiz-bb-summary')?.textContent).toContain('Wave');
    expect(container.querySelector('.manual-wiz-bb-summary')?.textContent).toContain('Rest-pause');
    fireEvent.click(screen.getByLabelText('Закрыть окно'));
    expect(screen.queryByText(/Визард — шаг 1 из 3/)).toBeNull();

    clickWizard(container);
    expect(await screen.findByText(/Визард — шаг 1 из 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Далее →'));
    expect(screen.getByLabelText('Сплит программы').textContent).toContain('Авто');
    expect(screen.getByLabelText('Стратегия прогрессии').textContent).toContain('Авто');
    expect(screen.getByLabelText('Интенсивность').textContent).toContain('Авто');
    expect(container.querySelector('.manual-wiz-bb-summary')).toBeNull();
  });
});

function clickWizard(container: HTMLElement) {
  const btn = container.querySelector('[data-manual-action="wizard"]') as HTMLElement | null;
  expect(btn, 'нет кнопки Визард').toBeTruthy();
  fireEvent.click(btn!);
}

function selectOption(label: string, optionName: RegExp) {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(screen.getByRole('option', { name: optionName }));
}
