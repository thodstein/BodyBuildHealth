import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  LoadHeatmapCard,
  ReturnToTrainingCard,
  WeeklyReviewCard,
  type LoadHeatmapCardProps,
  type ReturnToTrainingCardProps,
  type WeeklyReviewCardProps,
} from '../StudioLoadExtras';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const REVIEW: WeeklyReviewCardProps['review'] = {
  hasData: true,
  flags: [
    { id: 'f1', text: 'ACWR выше привычного окна', tone: 'warn' },
    { id: 'f2', text: 'Сон меньше 6 часов три дня', tone: 'danger' },
    { id: 'f3', text: 'Белок в норме', tone: 'ok' },
    { id: 'f4', text: 'Вес стабилен', tone: 'info' },
  ],
  suggestions: [{ id: 's1', text: 'Добавьте день отдыха' }],
  summary: {
    acwr: '1.42',
    readiness: '68',
    weightDeltaKg: -0.4,
    avgKcal: 2350,
    avgProtein: 160,
    strengthTop: [
      { exercise: 'Присед', deltaPct: 5.2 },
      { exercise: 'Жим', deltaPct: -1.5 },
    ],
  },
};

describe('WeeklyReviewCard — недельный разбор', () => {
  it('рендерит метрики, флаги с тоном и текстом, силу и подсказки', () => {
    const onGoRecovery = vi.fn();
    const { container } = render(<WeeklyReviewCard review={REVIEW} onGoRecovery={onGoRecovery} />);

    expect(screen.getByRole('heading', { name: 'Недельный разбор' })).toBeInTheDocument();
    expect(screen.getByText('1.42')).toBeInTheDocument();
    expect(screen.getByText('68')).toBeInTheDocument();
    expect(screen.getByText('-0.4')).toBeInTheDocument();
    expect(screen.getByText('2350')).toBeInTheDocument();
    expect(screen.getByText('160')).toBeInTheDocument();

    expect(container.querySelectorAll('.tstudio-status-tag').length).toBe(4);
    expect(container.querySelector('.tstudio-review-flag[data-tone="warn"]')).not.toBeNull();
    expect(container.querySelector('.tstudio-review-flag[data-tone="danger"]')).not.toBeNull();
    expect(container.querySelector('.tstudio-review-flag[data-tone="ok"]')).not.toBeNull();
    expect(container.querySelector('.tstudio-review-flag[data-tone="info"]')).not.toBeNull();
    for (const flag of REVIEW.flags) {
      expect(screen.getByText(flag.text)).toBeInTheDocument();
    }
    expect(screen.getByText('Внимание')).toBeInTheDocument();
    expect(screen.getByText('Риск')).toBeInTheDocument();
    expect(screen.getByText('ОК')).toBeInTheDocument();
    expect(screen.getByText('Инфо')).toBeInTheDocument();

    expect(screen.getByText('Присед')).toBeInTheDocument();
    expect(screen.getByText('+5.2%')).toBeInTheDocument();
    expect(screen.getByText('-1.5%')).toBeInTheDocument();
    expect(screen.getByText('Добавьте день отдыха')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Чек-ин восстановления →' }));
    expect(onGoRecovery).toHaveBeenCalledTimes(1);
  });

  it('без данных показывает честные прочерки и пустое состояние', () => {
    const { container } = render(
      <WeeklyReviewCard
        review={{
          ...REVIEW,
          hasData: false,
          summary: {
            acwr: '',
            readiness: '',
            weightDeltaKg: null,
            avgKcal: null,
            avgProtein: null,
            strengthTop: [],
          },
        }}
      />,
    );
    expect(screen.getByText('Недельных данных пока недостаточно')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(5);
    expect(screen.queryByText('Флаги недели')).toBeNull();
    expect(screen.queryByText('ACWR выше привычного окна')).toBeNull();
    expect(container.querySelector('.tstudio-review-flag')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Чек-ин восстановления →' })).toBeNull();
  });
});

const day = (
  date: string,
  load: number,
  sessions: number,
  level: 0 | 1 | 2 | 3 | 4,
): LoadHeatmapCardProps['heatmap']['days'][number] => ({ date, load, sessions, level });

const WEEK1 = [
  day('2026-12-01', 0, 0, 0),
  day('2026-12-02', 120, 1, 1),
  day('2026-12-03', 240, 1, 2),
  day('2026-12-04', 0, 0, 0),
  day('2026-12-05', 360, 2, 3),
  day('2026-12-06', 480, 2, 4),
  day('2026-12-07', 0, 0, 0),
];
const WEEK2 = [
  day('2026-12-08', 100, 1, 1),
  day('2026-12-09', 0, 0, 0),
  day('2026-12-10', 200, 1, 2),
  day('2026-12-11', 0, 0, 0),
  day('2026-12-12', 300, 1, 3),
  day('2026-12-13', 500, 2, 4),
  day('2026-12-14', 0, 0, 0),
];

const HEATMAP: LoadHeatmapCardProps['heatmap'] = {
  days: [...WEEK1, ...WEEK2],
  weeks: [WEEK1, WEEK2],
  maxLoad: 520,
  activeDays: 9,
  totalLoad: 1240,
  streakDays: 4,
};

describe('LoadHeatmapCard — карта нагрузки', () => {
  it('рисует клетки недель с aria-label даты/нагрузки и текстовую сводку', () => {
    const { container } = render(<LoadHeatmapCard heatmap={HEATMAP} />);
    expect(container.querySelectorAll('.tstudio-heatmap-grid .tstudio-heatmap-cell').length).toBe(14);
    expect(screen.getByRole('group', { name: 'Календарь нагрузки по неделям' })).toBeInTheDocument();
    expect(screen.getByLabelText('2026-12-01: 0 AU, сессий 0')).toBeInTheDocument();
    expect(screen.getByLabelText('2026-12-02: 120 AU, сессий 1')).toBeInTheDocument();
    expect(screen.getByLabelText('2026-12-13: 500 AU, сессий 2')).toBeInTheDocument();

    const summary = screen.getByRole('img', { name: /Активных дней: 9/ });
    expect(summary).toHaveAttribute('role', 'img');
    expect(summary.textContent).toContain('Суммарная нагрузка: 1240 AU');
    expect(summary.textContent).toContain('Серия: 4 дн');
    expect(summary.textContent).toContain('Максимум: 520 AU');
    expect(container.querySelectorAll('.tstudio-heatmap-grid .tstudio-heatmap-cell[data-level="4"]').length).toBe(2);
  });

  it('без недель показывает пустое состояние', () => {
    render(
      <LoadHeatmapCard heatmap={{ days: [], weeks: [], maxLoad: 0, activeDays: 0, totalLoad: 0, streakDays: 0 }} />,
    );
    expect(screen.getByText('Нет данных о нагрузке')).toBeInTheDocument();
  });
});

describe('ReturnToTrainingCard — возврат после перерыва', () => {
  const BASE: ReturnToTrainingCardProps['result'] = {
    active: true,
    layoffDays: 21,
    volumeMultiplier: 0.8,
    weightMultiplier: 0.9,
    rirTarget: 3,
    reason: '21 день перерыва — начните с 80% объёма и весом 90%.',
  };

  it('неактивный результат возвращает null', () => {
    const { container } = render(<ReturnToTrainingCard result={{ ...BASE, active: false }} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText('Возврат после перерыва')).toBeNull();
  });

  it('активный результат показывает дни, множители, RIR, причину и оговорку', () => {
    render(<ReturnToTrainingCard result={BASE} />);
    expect(screen.getByRole('heading', { name: 'Возврат после перерыва' })).toBeInTheDocument();
    expect(screen.getByText('21')).toBeInTheDocument();
    expect(screen.getByText('×0.8')).toBeInTheDocument();
    expect(screen.getByText('×0.9')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText(BASE.reason)).toBeInTheDocument();
    expect(screen.getByText(/не медицинская норма/)).toBeInTheDocument();
  });
});
