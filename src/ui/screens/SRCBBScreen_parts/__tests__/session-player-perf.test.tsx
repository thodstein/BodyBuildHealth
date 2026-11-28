/**
 * session-player-perf.test.tsx — «проведение тренировки» не тормозит:
 *  - числа подхода (вес/повторы) живут в локальном черновике SetNumberField и
 *    не перерисовывают SessionPlayer на каждый символ;
 *  - отдых/часы сессии тикают в листовых компонентах, а не state'ом родителя;
 *  - localStorage таймера отдыха пишется на переходах, не каждую секунду;
 *  - завершённая тренировка сразу пушит homescreen-виджеты;
 *  - оценка техники 3..5 ставится в плеере и переживает правку веса.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { SetNumberField } from '../session-player/SetNumberField';
import { SessionPlayer, type PlayerDay } from '../SessionPlayer';
import { StrengthDiary } from '../../../../engines/strength-diary.engine';
import { localIsoDate, loadActiveSession } from '../../../../engines/workout-logger.engine';
import * as widgetSync from '../../../native/widget-sync';

vi.mock('../../../native/widget-sync', () => ({
  pushWorkoutWidget: vi.fn(),
  pushTrainingWidget: vi.fn(),
}));

const btn = (root: ParentNode, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').includes(text)) as
    HTMLButtonElement | undefined;

const plannedDay = (): PlayerDay => ({
  label: 'День 1 · жим',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: [
        { weight: 80, reps: 8, rir: 2 },
        { weight: 82.5, reps: 8, rir: 2 },
      ],
    },
  ],
});

const singleSetDay = (): PlayerDay => ({
  label: 'День 1 · жим',
  exercises: [
    {
      name: 'Жим штанги лёжа',
      muscleGroup: 'chest',
      restSec: 90,
      targetSets: [{ weight: 80, reps: 8, rir: 2 }],
    },
  ],
});

function startMain(container: HTMLElement) {
  fireEvent.click(btn(container, 'Начать тренировку')!);
  fireEvent.click(btn(container, 'К основной части')!);
}

const restWrites = (keys: string[]) => keys.filter((k) => k === 'he_workout_rest_timer_v1');

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.spyOn(StrengthDiary.prototype, 'getLastSession').mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

describe('SetNumberField — черновик без setState родителя', () => {
  it('change не коммитит, blur коммитит один раз с числом', () => {
    const onCommit = vi.fn();
    const onDraft = vi.fn();
    const { container } = render(<SetNumberField value={80} onCommit={onCommit} onDraft={onDraft} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '85.5' } });
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe('85.5');

    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(85.5);
  });

  it('Enter коммитит один раз', () => {
    const onCommit = vi.fn();
    const { container } = render(<SetNumberField value={80} onCommit={onCommit} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(90);
  });

  it('пустое значение откатывается к внешнему и не коммитит', () => {
    const onCommit = vi.fn();
    const { container } = render(<SetNumberField value={80} onCommit={onCommit} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe('80');
  });

  it('внешнее значение обновляет черновик (степпер/пульт)', () => {
    const onCommit = vi.fn();
    const { container, rerender } = render(<SetNumberField value={80} onCommit={onCommit} ariaLabel="вес" />);
    const input = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    expect(input.value).toBe('80');

    rerender(<SetNumberField value={100} onCommit={onCommit} ariaLabel="вес" />);
    expect(input.value).toBe('100');
  });
});

describe('SessionPlayer — изолированные таймеры', () => {
  const player = readFileSync('src/ui/screens/SRCBBScreen_parts/SessionPlayer.tsx', 'utf8');

  it("секунды таймеров не живут state'ом родителя (иначе тик = рендер всего дерева)", () => {
    expect(player).not.toMatch(/const \[timerSec, setTimerSec\]/);
    expect(player).not.toMatch(/const \[sessionTimerSec, setSessionTimerSec\]/);
    expect(player).not.toMatch(/const \[interExTimerSec, setInterExTimerSec\]/);
    expect(player).toContain('InterExTimerCard');
    expect(player).not.toContain('remainingSec: timerSec');
    expect(player).not.toContain('}, [phase, timerSec,');
  });

  it('отдых пишется в localStorage на переходах, а не каждый тик', async () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const keys: string[] = [];
    const original = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      keys.push(key);
      original(key, value);
    });

    // Первый подход стартует отдых (автостарт включён по умолчанию).
    fireEvent.click(btn(container, 'OK')!);
    await act(async () => {
      vi.advanceTimersByTime(10000);
    });

    expect(restWrites(keys).length).toBeGreaterThan(0);
    expect(restWrites(keys).length).toBeLessThanOrEqual(3);
    // Счётчик при этом реально идёт: 180с (compound, грудь) − 10с = 02:50.
    const strip = container.querySelector('[data-session="rest-strip"]');
    expect(strip?.textContent).toContain('02:50');
    unmount();
  });

  it('ввод веса не пишет активную сессию и таймер на каждый символ', () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    const keys: string[] = [];
    const original = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      keys.push(key);
      original(key, value);
    });

    const weight = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '8' } });
    fireEvent.change(weight, { target: { value: '85' } });
    fireEvent.change(weight, { target: { value: '85.5' } });

    expect(keys.filter((k) => k === 'he_workout_active_v1' || k === 'he_workout_rest_timer_v1')).toHaveLength(0);
    expect(weight.value).toBe('85.5');
    unmount();
  });
});

describe('SessionPlayer — завершение пушит виджеты', () => {
  it('после сохранённой тренировки оба виджета обновляются', async () => {
    const { container, unmount } = render(<SessionPlayer days={[plannedDay()]} weekNumber={1} focus="PL" />);
    startMain(container);
    fireEvent.click(btn(container, 'OK')!);
    // Автосейв подхода тоже пушит (троттлинг) — его вызовы не считаем.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    vi.clearAllMocks();

    fireEvent.click(container.querySelector('[data-act="finish-session"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-session="exit-confirm"] [data-act="exit-save"]') as HTMLElement);

    expect(loadActiveSession()).toBeNull();
    await vi.waitFor(() => {
      expect(widgetSync.pushWorkoutWidget).toHaveBeenCalled();
      expect(widgetSync.pushTrainingWidget).toHaveBeenCalled();
    });
    unmount();
  });
});

describe('SessionPlayer — оценка техники 3..5', () => {
  it('оценка 4 переживает правку веса (не теряется в he_workout_active_v1)', () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    fireEvent.click(container.querySelector('[data-act="set-technique-4"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    let active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(4);

    // Правка уже записанного подхода: меняем вес и пишем снова.
    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    const weight = container.querySelector('input[aria-label="вес"]') as HTMLInputElement;
    fireEvent.change(weight, { target: { value: '85' } });
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(85);
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(4);
    unmount();
  });

  it('оценка с нативного виджета не стирается правкой веса', () => {
    const day = singleSetDay();
    const { container, unmount } = render(<SessionPlayer days={[day]} weekNumber={1} focus="PL" />);
    startMain(container);

    act(() => {
      window.dispatchEvent(
        new CustomEvent('he-workout-widget-set', {
          detail: { exerciseName: day.exercises[0].name, weight: 80, reps: 8, rir: 2, technique: 4, handled: false },
        }),
      );
    });
    expect(
      JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null')?.exercises?.[0]?.sets?.[0]?.techniqueScore,
    ).toBe(4);

    fireEvent.click(container.querySelector('[data-act="edit-set"]') as HTMLElement);
    fireEvent.change(container.querySelector('input[aria-label="вес"]') as HTMLInputElement, {
      target: { value: '85' },
    });
    fireEvent.click(container.querySelector('[data-act="log-set"]') as HTMLElement);

    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.weightKg).toBe(85);
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(4);
    unmount();
  });

  it('тап «3» пишет techniqueScore 3, шкала 1/2 не предлагается, легенда на месте', () => {
    const { container, unmount } = render(<SessionPlayer days={[singleSetDay()]} weekNumber={1} focus="PL" />);
    startMain(container);

    expect(container.textContent).toContain('Оценка техники: 5 — чисто · 4 — мелкие ошибки · 3 — заметные ошибки');
    expect(container.querySelectorAll('[data-pl="set-technique"] button')).toHaveLength(3);
    expect(container.querySelector('[data-act="set-technique-1"]')).toBeNull();
    expect(container.querySelector('[data-act="set-technique-2"]')).toBeNull();

    const three = container.querySelector('[data-act="set-technique-3"]') as HTMLElement;
    fireEvent.click(three);
    expect(three.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(btn(container, 'OK')!);
    const active = JSON.parse(localStorage.getItem('he_workout_active_v1') || 'null');
    expect(active?.exercises?.[0]?.sets?.[0]?.techniqueScore).toBe(3);
    // Дата живой сессии — сегодняшняя, ключ действительно тот.
    expect(active?.date).toBe(localIsoDate());
    unmount();
  });
});
