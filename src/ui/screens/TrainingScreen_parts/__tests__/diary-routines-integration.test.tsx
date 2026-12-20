/**
 * diary-routines-integration.test.tsx — интеграция D5 в хаб дневника:
 * «Ещё → Мои рутины» рендерит библиотеку RoutineTemplatesCard; старт рутины
 * кладёт одноразовый payload в `he_diary_template`, переключает хаб в полную
 * форму записи, и форма забирает шаблон при монтировании (без потери события).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrainingDiaryHub } from '../TrainingDiaryHub';
import { RoutineTemplatesCard } from '../RoutineTemplatesCard';
import { ROUTINE_TEMPLATES_KEY } from '../../../../engines/routine-templates.engine';

const baseProps: any = {
  diary: {
    checkProgressionAlerts: async () => [],
    saveWorkoutLog: async () => {},
    saveStrengthLog: async () => {},
    deleteWorkoutLog: async () => {},
    updateWorkoutLog: async () => {},
  },
  diaryStats: [],
  diaryProgress: [],
  historyWorkouts: [],
  macrocycle: null,
  selectedWeek: 1,
  level: 'intermediate',
  onRefresh: () => {},
  trainingOutput: null,
  goal: 'bulk',
  daysPerWeek: 4,
  splitType: 'auto',
  periodizationType: 'auto',
  mesoLength: 12,
  tprofile: {
    weakPoints: [],
    bodyWeight: 80,
    onCourse: false,
    courseIntensity: 1,
    goal: 'bulk',
    level: 'intermediate',
  },
  linked: { profile: { settings: { personal: { height: 175 } } } },
};

function seedRoutine() {
  const now = '2026-12-20T09:00:00.000Z';
  localStorage.setItem(
    ROUTINE_TEMPLATES_KEY,
    JSON.stringify([
      {
        id: 'r_upper',
        name: 'Тяжёлый верх',
        exercises: [
          {
            name: 'Жим штанги лёжа',
            exerciseId: 'bench_press',
            sets: [
              { weight: 80, reps: 5, rir: 2 },
              { weight: 80, reps: 5, rir: 2 },
            ],
          },
        ],
        createdAt: now,
        updatedAt: now,
        weekdays: [],
      },
    ]),
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Дневник + «Мои рутины» (D5)', () => {
  it('«Ещё» содержит пункт «Мои рутины»', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode="more" />);
    expect(html).toContain('data-act="more-routines"');
    expect(html).toContain('Мои рутины');
  });

  it('SSR: режим routines рендерит карточку без window/localStorage-падений', () => {
    const html = renderToStaticMarkup(<TrainingDiaryHub {...baseProps} initialMode={'routines' as any} />);
    expect(html).toContain('Мои рутины');
    expect(html).toContain('Пустая рутина');
    expect(html).not.toContain('NaN');
  });

  it('старт рутины → полная форма записи с упражнениями из шаблона, payload съеден', async () => {
    seedRoutine();
    render(<TrainingDiaryHub {...baseProps} initialMode="more" />);
    fireEvent.click(screen.getByRole('button', { name: /Мои рутины/ }));
    expect(await screen.findByTestId('routine-templates-card')).toBeTruthy();
    const startBtn = screen.getByTitle('Начать рутину Тяжёлый верх');
    fireEvent.click(startBtn);
    // Хаб переключился на «Сегодня» (запись), сегмент — «Подробно» (полная форма).
    expect(await screen.findByText(/Подробно/)).toBeTruthy();
    expect(document.querySelector('.td-seg [data-active="true"]')?.textContent).toContain('Подробно');
    // Одноразовый payload забрала форма при монтировании.
    expect(localStorage.getItem('he_diary_template')).toBeNull();
    expect(screen.getAllByDisplayValue('80').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Жим штанги лёжа/).length).toBeGreaterThan(0);
  });

  it('сбой localStorage при старте рутины: режим не переключается, показана ошибка', async () => {
    seedRoutine();
    const origSet = window.localStorage.setItem.bind(window.localStorage);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'he_diary_template') throw new Error('QuotaExceededError');
      return origSet(key, value);
    });
    try {
      render(<TrainingDiaryHub {...baseProps} initialMode={'routines' as any} />);
      await act(async () => {
        fireEvent.click(screen.getByTitle('Начать рутину Тяжёлый верх'));
      });
      expect(screen.getByTestId('routine-templates-card')).toBeTruthy();
      expect(screen.getByTestId('routine-templates-status').textContent).toContain('Не удалось передать рутину');
      expect(localStorage.getItem('he_routine_templates_v1')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('«Рутина на сегодня»: подсказка на «Сегодня» с быстрым стартом', async () => {
    const todayIdx = (new Date().getDay() + 6) % 7;
    const now = '2026-12-20T09:00:00.000Z';
    localStorage.setItem(
      ROUTINE_TEMPLATES_KEY,
      JSON.stringify([
        {
          id: 'r_today',
          name: 'Верх тела',
          exercises: [{ name: 'Жим штанги лёжа', exerciseId: 'bench_bar', sets: [{ weight: 80, reps: 5, rir: 2 }] }],
          createdAt: now,
          updatedAt: now,
          weekdays: [todayIdx],
        },
      ]),
    );
    render(<TrainingDiaryHub {...baseProps} initialMode="record" />);
    const card = await screen.findByTestId('today-routine-card');
    expect(card.textContent).toContain('РУТИНА НА СЕГОДНЯ');
    expect(card.textContent).toContain('Верх тела');
    await act(async () => {
      fireEvent.click(within(card).getByText('▶ Начать'));
    });
    expect(await screen.findByText(/Подробно/)).toBeTruthy();
    expect(document.querySelector('.td-seg [data-active="true"]')?.textContent).toContain('Подробно');
    expect(localStorage.getItem('he_diary_template')).toBeNull();
    expect(screen.getAllByDisplayValue('80').length).toBeGreaterThan(0);
  });

  it('удаление рутины можно отменить (↩ Отменить) без window.confirm', async () => {
    seedRoutine();
    render(<RoutineTemplatesCard historyWorkouts={[]} />);
    const item = await screen.findByTestId('routine-item');
    await act(async () => {
      fireEvent.click(within(item).getByText('Удалить'));
    });
    await act(async () => {
      fireEvent.click(within(screen.getByTestId('routine-delete-confirm')).getByText('Удалить'));
    });
    expect(screen.queryByTestId('routine-item')).toBeNull();
    expect(JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]')).toHaveLength(0);
    const undo = await screen.findByTestId('routine-undo-delete');
    expect(undo.textContent).toContain('Удалена рутина: Тяжёлый верх');
    await act(async () => {
      fireEvent.click(within(undo).getByText(/Отменить/));
    });
    expect(await screen.findByTestId('routine-item')).toBeTruthy();
    expect(screen.queryByTestId('routine-undo-delete')).toBeNull();
    const restored = JSON.parse(localStorage.getItem(ROUTINE_TEMPLATES_KEY) || '[]');
    expect(restored).toHaveLength(1);
    expect(restored[0].name).toBe('Тяжёлый верх');
    expect(restored[0].exercises[0].sets).toHaveLength(2);
  });

  it('пустая рутина не запускается (кнопка disabled)', async () => {
    seedRoutine();
    render(<TrainingDiaryHub {...baseProps} initialMode={'routines' as any} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Пустая рутина/ }));
    });
    // Новая пустая рутина появляется в списке с недоступной кнопкой старта.
    const titles = screen.getAllByTitle('В рутине нет упражнений — добавьте состав');
    expect(titles.length).toBeGreaterThan(0);
    for (const el of titles) expect((el as HTMLButtonElement).disabled).toBe(true);
  });
});
