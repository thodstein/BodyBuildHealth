import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { ExerciseDetailPage, type ExerciseDetailExercise, type ExerciseDetailHistory } from '../ExerciseDetailPage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const baseExercise: ExerciseDetailExercise = {
  id: 'Barbell_Squat',
  name: 'Присед со штангой',
  force: 'push',
  level: 'beginner',
  mechanic: 'compound',
  equipment: 'barbell',
  primary: ['quadriceps', 'glutes'],
  secondary: ['hamstrings', 'lower back'],
  category: 'strength',
  instructions: [
    'Встаньте под штангу и снимите её со стоек.',
    'Присядьте ниже параллели, сохраняя спину нейтральной.',
    'Встаньте мощно, выдохните в верхней точке.',
  ],
};

const baseHistory: ExerciseDetailHistory = {
  bestE1rm: 182.5,
  bestDate: '2026-12-01',
  latestE1rm: 180,
  lastDoneDate: '2026-12-20',
  daysSince: 3,
  points: [
    { date: '2026-11-01', e1rm: 170 },
    { date: '2026-12-01', e1rm: 182.5 },
  ],
  totalTonnage: 12450,
  totalSets: 42,
  prCount: 5,
};

const baseAlternatives = [
  { id: 'Front_Squat', name: 'Фронтальный присед', equipment: 'barbell', primary: ['quadriceps'] },
  { id: 'Leg_Press', name: 'Жим ногами', equipment: 'machine', primary: ['quadriceps', 'glutes'] },
];

describe('ExerciseDetailPage — карточка упражнения', () => {
  it('рендерит упражнение целиком: заголовок, теги, мышцы, инструкции, заметку и альтернативы', () => {
    const onBack = vi.fn();
    const onSubstitute = vi.fn();
    const onAddCustom = vi.fn();
    const onOpenBiomechanics = vi.fn();

    render(
      <ExerciseDetailPage
        exercise={baseExercise}
        history={baseHistory}
        alternatives={baseAlternatives}
        onBack={onBack}
        onSubstitute={onSubstitute}
        onAddCustom={onAddCustom}
        onOpenBiomechanics={onOpenBiomechanics}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Присед со штангой' })).toBeInTheDocument();

    // Теги характеристик с локальной RU-локализацией.
    expect(screen.getByText('Оборудование: штанга')).toBeInTheDocument();
    expect(screen.getByText('Механика: многосуставное')).toBeInTheDocument();
    expect(screen.getByText('Уровень: новичок')).toBeInTheDocument();
    expect(screen.getByText('Категория: силовое')).toBeInTheDocument();
    expect(screen.getByText('Усилие: толкающее')).toBeInTheDocument();

    // Мышцы: основные и дополнительные.
    expect(screen.getByText('квадрицепс')).toBeInTheDocument();
    expect(screen.getByText('ягодицы')).toBeInTheDocument();
    expect(screen.getByText('бицепс бедра')).toBeInTheDocument();
    expect(screen.getByText('поясница')).toBeInTheDocument();

    // Инструкции — нумерованный список из трёх шагов.
    const steps = screen.getByText('Встаньте под штангу и снимите её со стоек.').closest('ol');
    expect(steps).not.toBeNull();
    expect(steps!.querySelectorAll('li')).toHaveLength(3);

    // Безопасность.
    expect(screen.getByText('Не диагноз; при боли остановитесь и обратитесь к врачу')).toBeInTheDocument();

    // Действия.
    fireEvent.click(screen.getByRole('button', { name: '← К упражнению' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Открыть в Биомеханике' }));
    expect(onOpenBiomechanics).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Добавить своё упражнение' }));
    expect(onAddCustom).toHaveBeenCalledTimes(1);

    // Альтернативы: своя кнопка «Заменить» на каждой строке.
    const replaceButtons = screen.getAllByRole('button', { name: 'Заменить' });
    expect(replaceButtons).toHaveLength(2);
    fireEvent.click(replaceButtons[1]);
    expect(onSubstitute).toHaveBeenCalledTimes(1);
    expect(onSubstitute).toHaveBeenCalledWith('Leg_Press');
  });

  it('показывает историю: метрики, график с aria-label и таблицу точек', () => {
    render(<ExerciseDetailPage exercise={baseExercise} history={baseHistory} />);

    const metrics = screen.getByRole('group', { name: 'История упражнения: Присед со штангой' });
    expect(within(metrics).getByText('Лучший e1RM')).toBeInTheDocument();
    expect(within(metrics).getByText('182,5')).toBeInTheDocument();
    expect(within(metrics).getByText('от 01.12.2026')).toBeInTheDocument();
    expect(within(metrics).getByText('3 дня назад')).toBeInTheDocument();
    expect(within(metrics).getByText('PR')).toBeInTheDocument();
    expect(within(metrics).getByText('5')).toBeInTheDocument();
    expect(within(metrics).getByText('Тоннаж')).toBeInTheDocument();
    expect(within(metrics).getByText('12450')).toBeInTheDocument();
    expect(within(metrics).getByText('42 сета')).toBeInTheDocument();

    const chart = screen.getByRole('img', { name: /e1RM по датам: Присед со штангой/ });
    expect(chart.getAttribute('aria-label')).toContain('01.11: 170 кг');
    expect(chart.getAttribute('aria-label')).toContain('01.12: 182,5 кг');

    const table = screen.getByRole('table', { name: 'Точки e1RM: Присед со штангой' });
    expect(within(table).getByText('01.11.2026')).toBeInTheDocument();
    expect(within(table).getByText('01.12.2026')).toBeInTheDocument();
    expect(within(table).getByText('182,5')).toBeInTheDocument();
  });

  it('ограничивает график 12 точками, а таблица показывает все точки', () => {
    const points = Array.from({ length: 14 }, (_, i) => ({
      date: `2026-01-${String(i + 1).padStart(2, '0')}`,
      e1rm: 100 + i,
    }));
    const { container } = render(
      <ExerciseDetailPage exercise={baseExercise} history={{ ...baseHistory, points, bestE1rm: 113 }} />,
    );

    const chart = screen.getByRole('img', { name: /e1RM по датам/ });
    expect(chart.querySelectorAll('.tstudio-barchart-col')).toHaveLength(12);
    expect(chart.getAttribute('aria-label')).not.toContain('01.01:');
    expect(chart.getAttribute('aria-label')).toContain('03.01: 102 кг');
    expect(chart.getAttribute('aria-label')).toContain('14.01: 113 кг');

    const table = screen.getByRole('table', { name: /Точки e1RM/ });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(14);
    expect(container.querySelectorAll('.tstudio-exercise-steps')).toHaveLength(1);
  });

  it('честно показывает «Инструкции не добавлены» при пустых инструкциях', () => {
    render(<ExerciseDetailPage exercise={{ ...baseExercise, instructions: [] }} />);
    expect(screen.getByText('Инструкции не добавлены')).toBeInTheDocument();
    expect(document.querySelector('.tstudio-exercise-steps')).toBeNull();
  });

  it('без истории показывает пустое состояние, а не выдуманные числа', () => {
    const { rerender } = render(<ExerciseDetailPage exercise={baseExercise} history={null} />);
    expect(screen.getByText('История появится после тренировок')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /e1RM по датам/ })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();

    rerender(<ExerciseDetailPage exercise={baseExercise} history={{ bestE1rm: null, points: [] }} />);
    expect(screen.getByText('История появится после тренировок')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /История упражнения/ })).toBeNull();
  });

  it('без обработчиков скрывает необязательные кнопки, но оставляет заметку безопасности', () => {
    render(<ExerciseDetailPage exercise={{ ...baseExercise, instructions: [] }} />);
    expect(screen.queryByRole('button', { name: '← К упражнению' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Открыть в Биомеханике' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Добавить своё упражнение' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Заменить' })).toBeNull();
    expect(screen.getByText('Не диагноз; при боли остановитесь и обратитесь к врачу')).toBeInTheDocument();
  });

  it('не содержит нативных select/checkbox/radio', () => {
    const { container } = render(
      <ExerciseDetailPage
        exercise={baseExercise}
        history={baseHistory}
        alternatives={baseAlternatives}
        onBack={() => {}}
        onSubstitute={() => {}}
        onAddCustom={() => {}}
        onOpenBiomechanics={() => {}}
      />,
    );
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.querySelector('input[type="radio"]')).toBeNull();
  });
});
