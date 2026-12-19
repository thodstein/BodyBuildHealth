import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { loadSessions } from '../../../../../engines/workout-logger.engine';
import { TrainingTimelineCard } from '../TrainingTimelineCard';

vi.mock('../../../../../engines/workout-logger.engine', () => ({
  loadSessions: vi.fn(),
}));

const mockedLoadSessions = vi.mocked(loadSessions);

const DATE = '2026-12-19';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TrainingTimelineCard', () => {
  it('рендерит старт тренировки и кнопки вызывают onAddToMeal с нужными приёмами', () => {
    mockedLoadSessions.mockReturnValue([{ date: DATE, startTime: '18:00' } as any]);
    const onAddToMeal = vi.fn();

    const { container } = render(
      <TrainingTimelineCard
        selectedDate={DATE}
        dayMeals={{
          Завтрак: [{ name: 'Овсянка', p: 30, kcal: 500, time: '08:00' }],
          Ужин: [{ name: 'Рыба', p: 50, kcal: 700, time: '19:30' }],
        }}
        onAddToMeal={onAddToMeal}
      />,
    );

    expect(screen.getByText(/Тренировка в 18:00/)).toBeTruthy();
    expect(container.querySelector('[data-start-time="18:00"]')).not.toBeNull();
    expect(container.textContent).toContain('Белка до тренировки: 30 г');
    expect(container.textContent).toContain('Белка после: 50 г');

    fireEvent.click(screen.getByRole('button', { name: 'Добавить приём до тренировки' }));
    expect(onAddToMeal).toHaveBeenCalledWith('До тренировки');

    fireEvent.click(screen.getByRole('button', { name: 'Добавить приём после тренировки' }));
    expect(onAddToMeal).toHaveBeenCalledWith('После тренировки');
  });

  it('без сессии на дату — контейнер пуст', () => {
    mockedLoadSessions.mockReturnValue([{ date: '2026-12-18', startTime: '18:00' } as any]);

    const { container } = render(<TrainingTimelineCard selectedDate={DATE} dayMeals={{}} onAddToMeal={vi.fn()} />);

    expect(container.firstChild).toBeNull();
  });
});
