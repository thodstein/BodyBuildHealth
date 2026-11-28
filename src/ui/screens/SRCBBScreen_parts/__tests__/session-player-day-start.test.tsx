/**
 * session-player-day-start.test.tsx — день тренировки выбирается явно:
 *  - тап по чипу дня пишет выбор в `he_plan_day_selected` (его читает ExecutionZone/виджет);
 *  - «Сегодня» стоит на дне, который был initialDayIndex при монтировании,
 *    и не переезжает при ручном выборе (это снимок, а не живой dayIdx);
 *  - «Начать тренировку» стартует именно выбранный день;
 *  - выбор сразу пушит homescreen-виджеты, но не блокирует UI.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { localIsoDate } from '../../../../engines/workout-logger.engine';
import * as widgetSync from '../../../native/widget-sync';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const dayOf = (label: string, name: string): PlayerDay => ({
  label,
  exercises: [{ name, muscleGroup: 'chest', restSec: 90, targetSets: [{ weight: 80, reps: 8, rir: 2 }] }],
});

const days = (): PlayerDay[] => [
  dayOf('День 1 · жим', 'Жим штанги лёжа'),
  dayOf('День 2 · присед', 'Приседания со штангой'),
  dayOf('День 3 · тяга', 'Становая тяга'),
];

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const dayChips = (root: ParentNode) =>
  Array.from(root.querySelectorAll('button[aria-label^="Выбрать"]')) as HTMLButtonElement[];

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('SessionPlayer — явный выбор дня', () => {
  it('чип пишет {date, dayIndex} и «Начать тренировку» стартует этот день', async () => {
    const { container, unmount } = render(
      <SessionPlayer days={days()} weekNumber={1} focus="BB" initialDayIndex={0} />,
    );

    const chips = dayChips(container);
    expect(chips).toHaveLength(3);
    // «Сегодня» — на дне из initialDayIndex.
    expect(chips[0].textContent).toContain('Сегодня');
    expect(chips[2].textContent).not.toContain('Сегодня');

    fireEvent.click(chips[2]);

    // 0-based индекс: третий чип = dayIndex 2.
    expect(JSON.parse(localStorage.getItem('he_plan_day_selected') || 'null')).toMatchObject({
      date: localIsoDate(),
      dayIndex: 2,
    });

    // Метка «Сегодня» осталась снимком на первом дне, а не переехала за выбором.
    const after = dayChips(container);
    expect(after[0].textContent).toContain('Сегодня');
    expect(after[2].textContent).not.toContain('Сегодня');

    // Стартовая кнопка явно называет выбранный день.
    expect(btn(container, 'Начать тренировку')?.textContent).toContain('день 3/3');

    // Виджетам сказали обновиться (ленивый import не блокирует).
    await vi.waitFor(() => {
      expect(widgetSync.pushWorkoutWidget).toHaveBeenCalled();
      expect(widgetSync.pushTrainingWidget).toHaveBeenCalled();
    });

    fireEvent.click(btn(container, 'Начать тренировку')!);
    fireEvent.click(btn(container, 'К основной части')!);

    expect(container.textContent).toContain('Становая тяга');
    expect(container.textContent).not.toContain('Жим штанги лёжа');
    unmount();
  });
});
