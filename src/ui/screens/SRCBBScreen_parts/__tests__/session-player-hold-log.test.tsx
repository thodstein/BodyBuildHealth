/**
 * session-player-hold-log.test.tsx — G9/G15/G2/G6/G5/G14 в плеере.
 *
 * Контракт:
 *  - у сета с плановым `holdSec` есть поле «секунды удержания»; введённое значение
 *    уходит в живой подход (`he_workout_active_v1`) и строка показывает «⏱ Nс»;
 *  - `%1RM` и целевая скорость — бейджи у цели, фактическая скорость (v м/с) остаётся;
 *  - разминка дня, формат боя и техника упражнения видны до/во время старта.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { loadActiveSession } from '../../../../engines/workout-logger.engine';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const holdDay = (): PlayerDay[] => [
  {
    label: 'День 1 · кор',
    exercises: [
      {
        name: 'Планка',
        muscleGroup: 'core',
        restSec: 60,
        isBodyweight: true,
        targetSets: [{ weight: 0, reps: 1, rir: 2, holdSec: 45 }],
      },
    ],
  },
];

const briefDay = (): PlayerDay[] => [
  {
    label: 'День 1 · жим',
    warmup: '3 мин пульс + мобилити плеч',
    note: 'делод: RIR выше плана',
    fightSim: { line: 'Раунды: 6×3 мин / 1 мин' },
    exercises: [
      {
        name: 'Жим лёжа',
        muscleGroup: 'chest',
        restSec: 90,
        technique: 'Лопатки сведены, ноги в пол',
        targetSets: [{ weight: 80, reps: 5, rir: 2, pct: 75, targetVelocity: 0.55 }],
      },
    ],
  },
];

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

describe('SessionPlayer — G9 поле секунд удержания', () => {
  it('поле есть только у сета с holdSec и пишет введённые секунды в живой подход', async () => {
    const { container } = render(<SessionPlayer days={holdDay()} weekNumber={1} focus="COMBAT" />);
    // дать async-эффектам плеера (диагностика/дневник) осесть в act
    await act(async () => {});

    // До старта в фазе ready редакторов подходов нет.
    expect(container.querySelector('input[aria-label="секунды удержания"]')).toBeNull();

    fireEvent.click(btn(container, 'Начать тренировку')!);
    fireEvent.click(btn(container, 'К основной части')!);

    const holdInput = (await waitFor(() => {
      const input = container.querySelector('input[aria-label="секунды удержания"]') as HTMLInputElement | null;
      expect(input).not.toBeNull();
      return input;
    })) as HTMLInputElement;
    // Прескрипция плана видна в поле (45 с), а не выдуманный ноль.
    expect(holdInput.value).toBe('45');

    fireEvent.change(holdInput, { target: { value: '30' } });
    fireEvent.blur(holdInput);

    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    await waitFor(() => {
      const logged = loadActiveSession();
      expect(logged?.exercises?.[0]?.sets?.[0]?.holdSec).toBe(30);
    });
    // Записанная строка показывает удержание, а не прячет факт.
    const loggedHold = container.querySelector('[data-pl="set-hold-logged"]') as HTMLElement | null;
    expect(loggedHold?.textContent || '').toContain('⏱ 30с');

    // Очистка поля = «холда не было»: план не возвращается и в дневник не уезжает.
    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    const editHold = container.querySelector('input[aria-label="секунды удержания"]') as HTMLInputElement | null;
    expect(editHold?.value).toBe('30');
    fireEvent.change(editHold!, { target: { value: '' } });
    fireEvent.blur(editHold!);
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    await waitFor(() => {
      const cleared = loadActiveSession();
      expect(cleared?.exercises?.[0]?.sets?.[0]?.holdSec).toBeUndefined();
    });
    expect(container.querySelector('[data-pl="set-hold-logged"]')).toBeNull();
  });
});

describe('SessionPlayer — G5/G14/G6/G15 день и цель', () => {
  it('разминка, формат боя, техника, %1RM и целевая скорость видны; факт скорости не убран', async () => {
    const { container } = render(<SessionPlayer days={briefDay()} weekNumber={1} focus="COMBAT" />);
    await act(async () => {});

    expect(container.querySelector('[data-pl="day-warmup"]')?.textContent || '').toContain(
      '3 мин пульс + мобилити плеч',
    );
    expect(container.querySelector('[data-pl="day-fightsim"]')?.textContent || '').toContain('Раунды: 6×3 мин / 1 мин');
    expect(container.querySelector('[data-pl="day-note"]')?.textContent || '').toContain('делод');

    fireEvent.click(btn(container, 'Начать тренировку')!);
    fireEvent.click(btn(container, 'К основной части')!);

    expect(container.querySelector('[data-pl="ex-technique"]')?.textContent || '').toContain(
      'Лопатки сведены, ноги в пол',
    );
    expect(container.querySelector('[data-pl="set-pct"]')?.textContent || '').toContain('75% 1RM');
    expect(container.querySelector('[data-pl="set-target-velocity"]')?.textContent || '').toContain('0.55 м/с');
    // Целевая скорость — не замена фактическому вводу VBT.
    expect(container.querySelector('input[aria-label="скорость м/с"]')).not.toBeNull();
    // У сета без холда поля удержания нет — ничего не выдумываем.
    expect(container.querySelector('input[aria-label="секунды удержания"]')).toBeNull();
  });
});
