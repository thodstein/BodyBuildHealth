/**
 * training-calendar-test-battery.test.tsx — G7: тест-батарея единоборств
 * видна в календаре тренировок.
 *
 * «Сегодня» закреплено на 2026-03-01 (Вс): месяц — март 2026, план стартует
 * 2026-03-02 (Пн), тестовая неделя 4 / день 4 → 2026-03-26. Маркер обязан
 * появиться и на будущей дате (тест не «пропадает» из вида), но остаётся
 * неинтерактивным: тап уходит в обычное открытие недели.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { TrainingCalendarTab } from '../TrainingCalendarTab';
import { COMBAT_TEST_BATTERY } from '../../../../engines/combat/combat-measurements.engine';

const START = '2026-03-02'; // понедельник
const TEST_DATE = '2026-03-26'; // неделя 4, день 4

function combatPlan(withTest: boolean) {
  const weeks = [1, 2, 3, 4];
  return {
    id: withTest ? 'cb-cal-battery' : 'cb-cal-no-test',
    discipline: 'mma',
    goal: 'power',
    level: 'intermediate',
    weeks: weeks.length,
    patternId: 'cb_3',
    rationale: [],
    weeksData: weeks.map((week) => ({
      week,
      phase: 'accumulation',
      testWeek: withTest && week === 4,
      sessions: [
        { day: 1, week, sessionTag: 'upper_power', character: 'тяж', exercises: [] },
        ...(withTest && week === 4
          ? [
              {
                day: 4,
                week,
                sessionTag: 'test',
                character: 'лёг',
                exercises: [
                  {
                    id: 'bench_bar',
                    name: 'Жим штанги лёжа',
                    group: 'chest',
                    pattern: 'horizontal_push',
                    role: 'primary',
                    character: 'лёг',
                    sets: 1,
                    reps: '1',
                    rir: 1,
                    weight: 0,
                    workSets: [{ reps: 1, rir: 1, weight: 0 }],
                    provenanceSource: 'combat-test-week',
                  },
                ],
              },
            ]
          : []),
      ],
    })),
    inputSnapshot: {
      discipline: 'mma',
      goal: 'power',
      level: 'intermediate',
      weeks: weeks.length,
      daysPerWeek: 3,
      startDate: START,
      testWeekEvery: withTest ? 4 : undefined,
    },
  };
}

function freezeMarch2026() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 2, 1, 9, 0, 0));
}

describe('TrainingCalendarTab — тест-батарея', () => {
  beforeEach(() => {
    localStorage.clear();
    freezeMarch2026();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('тестовая неделя ставит маркер «🧪 Тест» на плановую дату', async () => {
    localStorage.setItem('he_combat_plan_v1', JSON.stringify(combatPlan(true)));
    const { container } = render(<TrainingCalendarTab />);

    await waitFor(() => expect(container.querySelectorAll('.cal-cell').length).toBeGreaterThan(0));
    const marker = container.querySelector('[data-test-battery]') as HTMLElement | null;
    expect(marker).not.toBeNull();
    expect(marker!.textContent).toContain('🧪 Тест');
    // В один день — вся батарея: 1ПМ + хват + CMJ + поле.
    expect(marker!.getAttribute('data-test-battery')).toBe('1rm|grip|cmj|field');
    expect(marker!.closest('.cal-cell')?.getAttribute('data-date')).toBe(TEST_DATE);
  });

  it('без тестовой недели маркера нет', async () => {
    localStorage.setItem('he_combat_plan_v1', JSON.stringify(combatPlan(false)));
    const { container } = render(<TrainingCalendarTab />);

    await waitFor(() => expect(container.querySelectorAll('.cal-cell').length).toBeGreaterThan(0));
    expect(container.querySelector('[data-test-battery]')).toBeNull();
  });

  it('без плана единоборств маркера нет — календарь прежний', async () => {
    const { container } = render(<TrainingCalendarTab />);

    await waitFor(() => expect(container.querySelectorAll('.cal-cell').length).toBeGreaterThan(0));
    expect(container.querySelector('[data-test-battery]')).toBeNull();
    expect(container.querySelectorAll('.cal-cell[data-status="missed"]')).toHaveLength(0);
  });

  it('маркер появляется по he-combat-updated без перемонтирования', async () => {
    const { container } = render(<TrainingCalendarTab />);
    await waitFor(() => expect(container.querySelectorAll('.cal-cell').length).toBeGreaterThan(0));
    expect(container.querySelector('[data-test-battery]')).toBeNull();

    localStorage.setItem('he_combat_plan_v1', JSON.stringify(combatPlan(true)));
    act(() => {
      window.dispatchEvent(new Event('he-combat-updated'));
    });

    await waitFor(() => expect(container.querySelector('[data-test-battery]')).not.toBeNull());
  });

  it('журналы шлют he-combat-tests-updated: маркер обновляется без StorageEvent', async () => {
    // Та же вкладка: `storage` не срабатывает, экран журналов шлёт своё событие.
    vi.setSystemTime(new Date(2026, 2, 27, 9, 0, 0));
    localStorage.setItem('he_combat_plan_v1', JSON.stringify(combatPlan(true)));
    const { container } = render(<TrainingCalendarTab />);

    await waitFor(() => expect(container.querySelector('[data-test-battery]')).not.toBeNull());
    const titleOf = () => (container.querySelector('[data-test-battery]') as HTMLElement).getAttribute('title') || '';
    expect(titleOf()).toContain('Хват: динамометр (L+R): ожидает 0/2');

    localStorage.setItem(
      'he_combat_grip_kg_v1',
      JSON.stringify([
        { date: TEST_DATE, hand: 'L', gripKg: 50 },
        { date: TEST_DATE, hand: 'R', gripKg: 52 },
      ]),
    );
    act(() => {
      window.dispatchEvent(new CustomEvent('he-combat-tests-updated'));
    });

    await waitFor(() => expect(titleOf()).toContain('Хват: динамометр (L+R): выполнено'));
  });

  it('запись журналов обновляет маркер: обе руки и вся батарея → «выполнено»', async () => {
    // Плановая дата теста 26.03 уже наступила — иначе будущие даты журналов
    // честно не засчитываются (future facts не считаются).
    vi.setSystemTime(new Date(2026, 2, 27, 9, 0, 0));
    localStorage.setItem('he_combat_plan_v1', JSON.stringify(combatPlan(true)));
    const { container } = render(<TrainingCalendarTab />);

    await waitFor(() => expect(container.querySelector('[data-test-battery]')).not.toBeNull());
    const marker = container.querySelector('[data-test-battery]') as HTMLElement;
    expect(marker.getAttribute('title')).toContain('ожидает 0/2');
    expect(marker.getAttribute('title')).toContain('ожидает 0/7');

    localStorage.setItem(
      'he_combat_grip_kg_v1',
      JSON.stringify([
        { date: TEST_DATE, hand: 'L', gripKg: 50 },
        { date: TEST_DATE, hand: 'R', gripKg: 52 },
      ]),
    );
    localStorage.setItem(
      'he_combat_tests_v1',
      JSON.stringify(
        COMBAT_TEST_BATTERY.map((test) => ({
          date: TEST_DATE,
          testId: test.id,
          value: (test.plausible[0] + test.plausible[1]) / 2,
        })),
      ),
    );
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'he_combat_tests_v1' }));
    });

    await waitFor(() => {
      const title = (container.querySelector('[data-test-battery]') as HTMLElement).getAttribute('title') || '';
      expect(title).toContain('Хват: динамометр (L+R): выполнено');
      expect(title).toContain('Батарея поля (7 тестов): выполнено');
    });
  });
});
