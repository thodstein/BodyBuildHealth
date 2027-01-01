/**
 * UI-тесты плеера рутин мобильности/растяжки (D-10):
 * старт/пауза/следующий/стоп, таймер шага, счётчик повторов, «сделано»,
 * streak-бейдж, CSV импорт/экспорт, TTS (звук выкл по умолчанию, fallback без
 * speechSynthesis), вкладка «Рутина» в WorkoutTimersPanel.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MobilityRoutinePlayer, WorkoutTimersPanel } from '../WorkoutTimersPanel';
import { MOBILITY_ROUTINES_KEY, MOBILITY_STREAK_KEY } from '../../../../engines/stretch-session.engine';

function fillCsv(container: HTMLElement, csv: string): void {
  const area = container.querySelector('[aria-label="CSV рутины"]') as HTMLTextAreaElement;
  fireEvent.change(area, { target: { value: csv } });
}

describe('Плеер рутины (D-10)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('старт/пауза/тик таймера/следующий/сделано/стоп', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 12, 0, 0));
    const { container } = render(<MobilityRoutinePlayer />);
    const player = () => container.querySelector('[data-widget="routine-player"]') as HTMLElement;
    expect(player()).not.toBeNull();
    expect(player().textContent).toContain('Рутина мобильности');
    expect(player().textContent).toContain('Шаг 1 /');
    expect(player().textContent).toContain('Готов');
    const toggle = () => container.querySelector('[data-act="routine-toggle"]') as HTMLButtonElement;
    const timer = () => container.querySelector('[role="timer"]') as HTMLElement;
    expect(toggle().textContent).toBe('Старт');
    const initial = timer().textContent;
    expect(initial).toMatch(/^\d{2}:\d{2}$/);

    fireEvent.click(toggle());
    expect(toggle().textContent).toBe('Пауза');
    expect(player().textContent).toContain('Идёт');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const afterTick = timer().textContent;
    expect(afterTick).not.toBe(initial);

    // пауза: таймер стоит
    fireEvent.click(toggle());
    expect(toggle().textContent).toBe('Продолжить');
    expect(player().textContent).toContain('Пауза');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(timer().textContent).toBe(afterTick);

    // продолжить: снова идёт
    fireEvent.click(toggle());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(timer().textContent).not.toBe(afterTick);

    // «Следующий»: шаг меняется, шаг по умолчанию считается выполненным по таймеру? нет — пропуск без зачёта
    const stepBefore = Number(container.querySelector('[data-routine-step]')?.getAttribute('data-routine-step'));
    fireEvent.click(container.querySelector('[data-act="routine-next"]') as HTMLElement);
    const stepAfter = Number(container.querySelector('[data-routine-step]')?.getAttribute('data-routine-step'));
    expect(stepAfter).toBe(stepBefore + 1);
    const seq = Array.from(container.querySelectorAll('[data-routine-sequence] li'));
    expect(seq[stepAfter]?.getAttribute('data-step-state')).toBe('current');

    // «Сделано»: следующий шаг и статус running
    fireEvent.click(container.querySelector('[data-act="routine-done"]') as HTMLElement);
    expect(Number(container.querySelector('[data-routine-step]')?.getAttribute('data-routine-step'))).toBe(
      stepAfter + 1,
    );

    // «Стоп»: сброс на первый шаг, статус idle
    fireEvent.click(container.querySelector('[data-act="routine-stop"]') as HTMLElement);
    expect(Number(container.querySelector('[data-routine-step]')?.getAttribute('data-routine-step'))).toBe(0);
    expect(toggle().textContent).toBe('Старт');
    expect(player().textContent).toContain('Готов');
    expect(timer().textContent).toBe(initial);
  });

  it('завершение по таймеру: «Готово», streak 1 и запись в he_mobility_streak_v1', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 12, 0, 0));
    const { container } = render(<MobilityRoutinePlayer />);
    fillCsv(container, 'name,type,seconds,reps,instructions\nШаг,time,2,,\n');
    fireEvent.click(container.querySelector('[data-act="routine-csv-import"]') as HTMLElement);
    expect(container.querySelector('[data-routine-status="ok"]')?.textContent).toContain('загружена');
    expect(container.querySelector('[role="timer"]')?.textContent).toBe('00:02');
    expect(container.querySelector('[data-routine-streak]')?.getAttribute('data-routine-streak')).toBe('0');
    expect(container.querySelector('[data-routine-streak]')?.textContent).toContain('0 дней');

    fireEvent.click(container.querySelector('[data-act="routine-toggle"]') as HTMLElement);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(container.querySelector('[data-widget="routine-player"]')?.textContent).toContain('Готово');
    expect(container.querySelector('[data-act="routine-toggle"]')?.textContent).toBe('Заново');
    expect(container.querySelector('[data-routine-streak]')?.getAttribute('data-routine-streak')).toBe('1');
    expect(container.querySelector('[data-routine-streak]')?.textContent).toContain('1 день');
    const stored = JSON.parse(localStorage.getItem(MOBILITY_STREAK_KEY) || '{}');
    expect(stored.dates).toEqual(['2027-01-10']);
  });

  it('пропуск последнего шага кнопкой «Следующий» завершает плеер, но не засчитывает streak', () => {
    const { container } = render(<MobilityRoutinePlayer />);
    fillCsv(container, 'name,type,seconds,reps,instructions\nШаг,time,30,,\n');
    fireEvent.click(container.querySelector('[data-act="routine-csv-import"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="routine-toggle"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="routine-next"]') as HTMLElement);
    expect(container.querySelector('[data-widget="routine-player"]')?.textContent).toContain('Готово');
    expect(container.querySelector('[data-routine-streak]')?.getAttribute('data-routine-streak')).toBe('0');
    expect(localStorage.getItem(MOBILITY_STREAK_KEY)).toBeNull();
  });

  it('шаг по повторам: счётчик, +1/−1 и автопереход на цели', () => {
    const { container } = render(<MobilityRoutinePlayer />);
    fillCsv(container, 'name,type,seconds,reps,instructions\nКруги плечами,reps,,2,Медленно\n');
    fireEvent.click(container.querySelector('[data-act="routine-csv-import"]') as HTMLElement);
    expect(container.querySelector('[data-step-type]')?.getAttribute('data-step-type')).toBe('reps');
    expect(container.querySelector('[data-reps-counter]')?.textContent).toBe('0 / 2');
    // до старта повторы недоступны
    expect((container.querySelector('[data-act="routine-rep-plus"]') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(container.querySelector('[data-act="routine-toggle"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="routine-rep-plus"]') as HTMLElement);
    expect(container.querySelector('[data-reps-counter]')?.textContent).toBe('1 / 2');
    fireEvent.click(container.querySelector('[data-act="routine-rep-minus"]') as HTMLElement);
    expect(container.querySelector('[data-reps-counter]')?.textContent).toBe('0 / 2');
    fireEvent.click(container.querySelector('[data-act="routine-rep-plus"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="routine-rep-plus"]') as HTMLElement);
    expect(container.querySelector('[data-widget="routine-player"]')?.textContent).toContain('Готово');
    expect(container.querySelector('[data-routine-streak]')?.getAttribute('data-routine-streak')).toBe('1');
  });

  it('CSV: импорт сохраняет рутину, экспорт возвращает CSV, битый CSV — честная ошибка', () => {
    const { container } = render(<MobilityRoutinePlayer />);
    const csv = 'name,type,seconds,reps,instructions\nНаклон,time,30,,"Мягко, без рывков"\nКруги,reps,,10,Медленно';
    fillCsv(container, csv);
    fireEvent.click(container.querySelector('[data-act="routine-csv-import"]') as HTMLElement);
    const stored = JSON.parse(localStorage.getItem(MOBILITY_ROUTINES_KEY) || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].steps).toHaveLength(2);
    expect(stored[0].steps[0]).toMatchObject({ name: 'Наклон', type: 'time', seconds: 30, reps: null });
    expect(stored[0].steps[1]).toMatchObject({ name: 'Круги', type: 'reps', seconds: null, reps: 10 });
    expect(container.querySelector('[data-widget="routine-player"]')?.textContent).toContain('Наклон');
    expect(container.querySelector('[data-widget="routine-player"]')?.textContent).toContain('Мягко, без рывков');

    fireEvent.click(container.querySelector('[data-act="routine-csv-export"]') as HTMLElement);
    const area = container.querySelector('[aria-label="CSV рутины"]') as HTMLTextAreaElement;
    expect(area.value.split('\n')[0]).toBe('name,type,seconds,reps,instructions');
    expect(area.value).toContain('"Мягко, без рывков"');
    expect(area.value).toContain('Круги,reps,,10,Медленно');

    // битый CSV: чужой заголовок
    fillCsv(container, 'a,b,c\n1,2,3');
    fireEvent.click(container.querySelector('[data-act="routine-csv-import"]') as HTMLElement);
    expect(screen.getByRole('alert').textContent).toContain('заголовок');
    expect(JSON.parse(localStorage.getItem(MOBILITY_ROUTINES_KEY) || '[]')).toHaveLength(1);

    // нарушение «время ИЛИ повторы»
    fillCsv(container, 'name,type,seconds,reps,instructions\nШ,time,30,5,');
    fireEvent.click(container.querySelector('[data-act="routine-csv-import"]') as HTMLElement);
    expect(screen.getByRole('alert').textContent).toContain('одновременно');

    // удаление сохранённой рутины возвращает стартовую
    fireEvent.click(container.querySelector('[data-act="routine-delete"]') as HTMLElement);
    expect(JSON.parse(localStorage.getItem(MOBILITY_ROUTINES_KEY) || '[]')).toHaveLength(0);
    expect(container.querySelector('[data-widget="routine-player"]')?.textContent).toContain('растяжка');
  });

  it('TTS: звук по умолчанию выключен; при включении озвучивает шаги; выключение отменяет', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    class FakeUtterance {
      text: string;
      lang = '';
      rate = 1;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('speechSynthesis', { speak, cancel });

    const { container } = render(<MobilityRoutinePlayer />);
    const soundBtn = () => container.querySelector('[data-act="routine-sound"]') as HTMLButtonElement;
    expect(soundBtn().getAttribute('aria-pressed')).toBe('false');
    expect(soundBtn().textContent).toContain('Озвучка шагов: выкл');

    fireEvent.click(container.querySelector('[data-act="routine-toggle"]') as HTMLElement);
    expect(speak).not.toHaveBeenCalled();

    fireEvent.click(soundBtn());
    expect(soundBtn().getAttribute('aria-pressed')).toBe('true');
    expect(speak).toHaveBeenCalledTimes(1);
    const first = speak.mock.calls[0][0] as FakeUtterance;
    expect(first.text.length).toBeGreaterThan(0);
    expect(first.lang).toBe('ru-RU');

    fireEvent.click(container.querySelector('[data-act="routine-next"]') as HTMLElement);
    expect(speak).toHaveBeenCalledTimes(2);

    fireEvent.click(soundBtn());
    expect(cancel).toHaveBeenCalled();
    const callsAfterOff = speak.mock.calls.length;
    fireEvent.click(container.querySelector('[data-act="routine-next"]') as HTMLElement);
    expect(speak.mock.calls.length).toBe(callsAfterOff);
  });

  it('без speechSynthesis плеер работает без ошибок (graceful fallback)', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    vi.stubGlobal('SpeechSynthesisUtterance', undefined);
    const { container } = render(<MobilityRoutinePlayer />);
    fireEvent.click(container.querySelector('[data-act="routine-toggle"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="routine-sound"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-act="routine-next"]') as HTMLElement);
    expect(container.querySelector('[data-widget="routine-player"]')?.textContent).toContain('Идёт');
  });

  it('WorkoutTimersPanel: вкладка «Рутина» открывает плеер', () => {
    const { container } = render(<WorkoutTimersPanel />);
    expect(container.querySelector('[data-widget="routine-player"]')).toBeNull();
    const tab = Array.from(container.querySelectorAll('[role="tab"]')).find(
      (el) => el.getAttribute('data-tab') === 'routine',
    ) as HTMLElement;
    expect(tab).toBeTruthy();
    expect(tab.textContent).toBe('Рутина');
    fireEvent.click(tab);
    expect(container.querySelector('[data-widget="routine-player"]')).not.toBeNull();
  });

  it('в плеере нет нативных select/checkbox; кнопки ≥44px', () => {
    const { container } = render(<MobilityRoutinePlayer />);
    const root = container.querySelector('[data-widget="routine-player"]') as HTMLElement;
    expect(root.querySelectorAll('select, input[type="checkbox"]').length).toBe(0);
    for (const btn of Array.from(root.querySelectorAll('button')) as HTMLButtonElement[]) {
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
  });
});
