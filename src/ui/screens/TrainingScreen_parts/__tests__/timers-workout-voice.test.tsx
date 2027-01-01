/**
 * UI-тесты D-16: голосовые счёты (TTS) в таймерах и «тренировка из таймеров»:
 * голос off by default, переключатели 44px/aria-pressed, фразы фаз и счёт
 * раундов/повторов, сборка/предпросмотр/CRUD тренировок, плеер
 * Старт/Пауза/Пропустить/Стоп, общий голос панели (интервалы, отдых, рутина).
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { TimersTab } from '../TimersTab';
import { WorkoutTimersPanel } from '../WorkoutTimersPanel';
import { saveTimerPreset } from '../../../../engines/studios/timer-presets.engine';
import { TIMER_VOICE_KEY } from '../../../../engines/studios/timer-voice.engine';
import {
  TIMER_WORKOUT_KEY,
  buildWorkoutFromPresets,
  listTimerWorkouts,
  saveTimerWorkout,
} from '../../../../engines/studios/timer-workout.engine';

interface UtteranceLike {
  text: string;
  lang: string;
  rate: number;
}

function mockSpeech() {
  const speak = vi.fn<(utterance: UtteranceLike) => void>();
  const cancel = vi.fn<() => void>();
  class FakeUtterance implements UtteranceLike {
    text: string;
    lang = '';
    rate = 1;
    constructor(text: string) {
      this.text = text;
    }
  }
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', { speak, cancel });
  return {
    speak,
    cancel,
    texts: () => speak.mock.calls.map((call) => call[0].text),
  };
}

function numberInputs(container: HTMLElement): HTMLInputElement[] {
  return Array.from(container.querySelectorAll('input[type="number"]')) as HTMLInputElement[];
}

function setTimer(container: HTMLElement, work: number, rest: number, rounds: number): void {
  const nums = numberInputs(container);
  expect(nums).toHaveLength(3);
  fireEvent.change(nums[0], { target: { value: String(work) } });
  fireEvent.change(nums[1], { target: { value: String(rest) } });
  fireEvent.change(nums[2], { target: { value: String(rounds) } });
}

function click(container: ParentNode, selector: string): void {
  const el = container.querySelector(selector) as HTMLElement | null;
  expect(el, selector).not.toBeNull();
  fireEvent.click(el as HTMLElement);
}

describe('TimersTab — голосовые счёты (D-16)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('голос по умолчанию выключен: speechSynthesis не вызывается; кнопки 44px, без select/checkbox', () => {
    vi.useFakeTimers();
    const { speak, cancel, texts } = mockSpeech();
    const { container } = render(<TimersTab />);
    const block = container.querySelector('[data-voice="timer"]') as HTMLElement;
    expect(block).not.toBeNull();
    const toggles = Array.from(block.querySelectorAll('button[data-toggle]')) as HTMLButtonElement[];
    expect(toggles.map((b) => b.textContent)).toEqual(['Голос (TTS)', 'Объявлять фазы', 'Считать повторы']);
    for (const btn of toggles) {
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(container.querySelectorAll('select, input[type="checkbox"]').length).toBe(0);

    setTimer(container, 2, 2, 2);
    click(container, '.tt-controls .tt-btn--primary');
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(speak).not.toHaveBeenCalled();
    expect(texts()).toEqual([]);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('включение голоса: фразы фаз и счёт раундов, настройка сохраняется и переживает ремаунт', () => {
    vi.useFakeTimers();
    const { speak, cancel, texts } = mockSpeech();
    const { container, unmount } = render(<TimersTab />);
    click(container, '[data-toggle="voice-enabled"]');
    click(container, '[data-toggle="voice-phases"]');
    click(container, '[data-toggle="voice-reps"]');
    for (const toggle of ['voice-enabled', 'voice-phases', 'voice-reps']) {
      expect(container.querySelector(`[data-toggle="${toggle}"]`)?.getAttribute('aria-pressed')).toBe('true');
    }
    expect(JSON.parse(localStorage.getItem(TIMER_VOICE_KEY) || '{}')).toEqual({
      enabled: true,
      announcePhases: true,
      countReps: true,
    });
    expect((container.querySelector('[data-voice="timer"]') as HTMLElement).textContent).toContain('голос включён');

    setTimer(container, 2, 2, 2);
    click(container, '.tt-controls .tt-btn--primary');
    expect(texts()).toEqual(['Работа']);
    expect(speak.mock.calls[0][0]).toMatchObject({ lang: 'ru-RU', rate: 1 });
    expect(cancel).toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(texts()[texts().length - 1]).toBe('раз. Отдых');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(texts()[texts().length - 1]).toBe('Работа');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(texts()[texts().length - 1]).toBe('два. Готово');
    expect(texts()).toEqual(['Работа', 'раз. Отдых', 'Работа', 'два. Готово']);

    const cancelBefore = cancel.mock.calls.length;
    click(container, '[data-toggle="voice-enabled"]');
    expect(cancel.mock.calls.length).toBe(cancelBefore + 1);
    expect(JSON.parse(localStorage.getItem(TIMER_VOICE_KEY) || '{}').enabled).toBe(false);

    unmount();
    cleanup();
    const second = render(<TimersTab />);
    expect(second.container.querySelector('[data-toggle="voice-enabled"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(second.container.querySelector('[data-toggle="voice-phases"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(second.container.querySelector('[data-toggle="voice-reps"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('без speechSynthesis голос не роняет таймер (тихий фолбэк)', () => {
    vi.useFakeTimers();
    vi.stubGlobal('speechSynthesis', undefined);
    vi.stubGlobal('SpeechSynthesisUtterance', undefined);
    const { container } = render(<TimersTab />);
    click(container, '[data-toggle="voice-enabled"]');
    click(container, '[data-toggle="voice-phases"]');
    click(container, '[data-toggle="voice-reps"]');
    setTimer(container, 1, 1, 1);
    click(container, '.tt-controls .tt-btn--primary');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector('.tt-phase')?.textContent).toContain('Готово');
  });
});

describe('TimersTab — «Тренировка из таймеров» (D-16)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function seedPresets() {
    const tabata = saveTimerPreset({
      name: 'Табата',
      workSec: 20,
      restSec: 10,
      rounds: 2,
      stages: [
        { label: 'Спринт', durationSec: 20, color: 'accent', kind: 'work' },
        { label: 'Пауза', durationSec: 10, color: 'dim', kind: 'rest' },
      ],
    });
    const strong = saveTimerPreset({
      name: 'Силовой',
      workSec: 30,
      restSec: 5,
      rounds: 1,
      stages: [
        { label: 'Работа', durationSec: 30, color: 'accent', kind: 'work' },
        { label: 'Отдых', durationSec: 5, color: 'dim', kind: 'rest' },
      ],
    });
    return { tabata, strong };
  }

  it('сборка из пресетов в порядке выбора, предпросмотр, сохранение, ошибка пустого выбора и удаление', () => {
    seedPresets();
    const { container } = render(<TimersTab />);
    const section = container.querySelector('[data-timer-workout="1"]') as HTMLElement;
    expect(section).not.toBeNull();
    expect(section.textContent).toContain('Тренировка из таймеров');
    expect(section.textContent).toContain('Сохранённых тренировок пока нет');
    expect(section.querySelectorAll('select, input[type="checkbox"]').length).toBe(0);

    const addButtons = Array.from(container.querySelectorAll('[data-act="preset-add-workout"]')) as HTMLElement[];
    expect(addButtons).toHaveLength(2);
    fireEvent.click(addButtons[0]);
    fireEvent.click(addButtons[1]);
    const order = Array.from(container.querySelectorAll('[data-workout-preset-order]')) as HTMLElement[];
    expect(order).toHaveLength(2);
    expect(order[0].textContent).toContain('Табата');
    expect(order[1].textContent).toContain('Силовой');

    fireEvent.change(container.querySelector('[data-timer-workout-name]') as HTMLInputElement, {
      target: { value: 'Утро' },
    });
    click(container, '[data-act="workout-build"]');
    const preview = container.querySelector('[data-workout-preview="1"]') as HTMLElement;
    expect(preview).not.toBeNull();
    expect(preview.textContent).toContain('Утро');
    expect(preview.textContent).toContain('2 блока');
    expect(preview.textContent).toContain('01:20');
    const previewBlocks = Array.from(preview.querySelectorAll('[data-workout-preview-block]')) as HTMLElement[];
    expect(previewBlocks).toHaveLength(2);
    expect(previewBlocks[0].textContent).toContain('Табата');
    expect(previewBlocks[0].textContent).toContain('2 раунда');
    expect(previewBlocks[0].textContent).toContain('этапов 3');
    expect(previewBlocks[1].textContent).toContain('Силовой');
    expect(preview.querySelector('[data-workout-total]')?.getAttribute('data-workout-total')).toBe('80');
    expect(listTimerWorkouts()).toHaveLength(1);
    expect(listTimerWorkouts()[0].name).toBe('Утро');
    expect(localStorage.getItem(TIMER_WORKOUT_KEY)).toContain('Утро');
    expect(container.querySelectorAll('[data-timer-workout-id]')).toHaveLength(1);

    // все кнопки секции — 44px
    for (const btn of Array.from(section.querySelectorAll('button')) as HTMLButtonElement[]) {
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }

    // повторная сборка без выбранных пресетов — честная ошибка
    click(container, '[data-act="workout-build"]');
    expect(container.querySelector('[data-workout-msg="error"]')?.textContent).toContain('хотя бы один пресет');
    expect(listTimerWorkouts()).toHaveLength(1);

    // удаление очищает список и предпросмотр
    click(container, '[data-act="workout-delete"]');
    expect(listTimerWorkouts()).toEqual([]);
    expect(container.querySelector('[data-timer-workout-id]')).toBeNull();
    expect(container.querySelector('[data-workout-preview="1"]')).toBeNull();
    expect(section.textContent).toContain('Сохранённых тренировок пока нет');
  });

  it('сохранённая тренировка читается из he_timer_workout_v1, загружается и запускается', () => {
    const preset = saveTimerPreset({
      name: 'Мини',
      workSec: 2,
      restSec: 1,
      rounds: 2,
      stages: [
        { label: 'Работа', durationSec: 2, color: 'accent', kind: 'work' },
        { label: 'Отдых', durationSec: 1, color: 'dim', kind: 'rest' },
      ],
    });
    const built = saveTimerWorkout(buildWorkoutFromPresets([preset.id], 'Сохранённая'));
    const { container, unmount } = render(<TimersTab />);
    const item = container.querySelector(`[data-timer-workout-id="${built.id}"]`) as HTMLElement;
    expect(item).not.toBeNull();
    expect(item.textContent).toContain('Сохранённая');
    expect(item.textContent).toContain('00:05');
    fireEvent.click(item.querySelector('[data-act="workout-load"]') as HTMLElement);
    const preview = container.querySelector('[data-workout-preview="1"]') as HTMLElement;
    expect(preview.textContent).toContain('Сохранённая');
    expect((container.querySelector('[data-timer-workout-name]') as HTMLInputElement).value).toBe('Сохранённая');
    expect(container.querySelectorAll('[data-workout-preset-order]')).toHaveLength(1);

    fireEvent.click(item.querySelector('[data-act="workout-run"]') as HTMLElement);
    expect(container.querySelector('[data-workout-player="1"]')).not.toBeNull();

    unmount();
    cleanup();
    const again = render(<TimersTab />);
    expect(again.container.querySelectorAll('[data-timer-workout-id]')).toHaveLength(1);
  });

  it('плеер: старт/пауза/продолжить/пропуск/стоп, переход блоков и завершение', () => {
    vi.useFakeTimers();
    saveTimerPreset({
      name: 'Короткая',
      workSec: 2,
      restSec: 1,
      rounds: 2,
      stages: [
        { label: 'Работа', durationSec: 2, color: 'accent', kind: 'work' },
        { label: 'Отдых', durationSec: 1, color: 'dim', kind: 'rest' },
      ],
    });
    saveTimerPreset({
      name: 'Финиш',
      workSec: 3,
      restSec: 1,
      rounds: 1,
      stages: [
        { label: 'Работа', durationSec: 3, color: 'accent', kind: 'work' },
        { label: 'Отдых', durationSec: 1, color: 'dim', kind: 'rest' },
      ],
    });
    const { container } = render(<TimersTab />);
    const addButtons = Array.from(container.querySelectorAll('[data-act="preset-add-workout"]')) as HTMLElement[];
    fireEvent.click(addButtons[0]);
    fireEvent.click(addButtons[1]);
    fireEvent.change(container.querySelector('[data-timer-workout-name]') as HTMLInputElement, {
      target: { value: 'Цикл' },
    });
    click(container, '[data-act="workout-build"]');
    expect(container.querySelector('[data-workout-preview="1"]')?.textContent).toContain('00:08');

    click(container, '[data-act="workout-start"]');
    const player = () => container.querySelector('[data-workout-player="1"]') as HTMLElement;
    expect(player()).not.toBeNull();
    expect(player().textContent).toContain('Плеер: Цикл');
    expect(player().textContent).toContain('Блок 1 / 2');
    expect(player().textContent).toContain('00:02');
    const toggle = () => player().querySelector('[data-act="workout-player-toggle"]') as HTMLButtonElement;
    const skip = () => player().querySelector('[data-act="workout-player-skip"]') as HTMLButtonElement;
    const stop = () => player().querySelector('[data-act="workout-player-stop"]') as HTMLButtonElement;
    for (const btn of Array.from(player().querySelectorAll('button')) as HTMLButtonElement[]) {
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    expect(toggle().textContent).toBe('Старт');
    expect(player().getAttribute('data-workout-status')).toBe('idle');

    fireEvent.click(toggle());
    expect(player().getAttribute('data-workout-status')).toBe('running');
    expect(toggle().textContent).toBe('Пауза');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(player().textContent).toContain('00:01');

    fireEvent.click(toggle());
    expect(player().getAttribute('data-workout-status')).toBe('paused');
    expect(toggle().textContent).toBe('Продолжить');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(player().textContent).toContain('00:01');
    fireEvent.click(toggle());
    expect(player().getAttribute('data-workout-status')).toBe('running');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(player().getAttribute('data-workout-stage')).toBe('1');
    expect(player().textContent).toContain('Отдых');
    expect(player().textContent).toContain('00:01');

    fireEvent.click(skip());
    expect(player().getAttribute('data-workout-stage')).toBe('2');
    expect(player().textContent).toContain('00:02');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(player().getAttribute('data-workout-block')).toBe('1');
    expect(player().textContent).toContain('Блок 2 / 2');
    expect(player().textContent).toContain('Финиш');
    expect(player().textContent).toContain('00:03');

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(player().getAttribute('data-workout-status')).toBe('done');
    expect(toggle().textContent).toBe('Заново');
    expect(player().textContent).toContain('Тренировка завершена');
    expect(player().textContent).toContain('00:00');

    fireEvent.click(toggle());
    expect(player().getAttribute('data-workout-status')).toBe('running');
    expect(player().textContent).toContain('Блок 1 / 2');
    expect(player().textContent).toContain('00:02');

    fireEvent.click(stop());
    expect(player().getAttribute('data-workout-status')).toBe('idle');
    expect(toggle().textContent).toBe('Старт');

    fireEvent.click(player().querySelector('[data-act="workout-player-close"]') as HTMLElement);
    expect(container.querySelector('[data-workout-player="1"]')).toBeNull();
    expect(container.querySelector('[data-workout-preview="1"]')).not.toBeNull();
  });

  it('плеер с голосом: объявляет фазы этапов и считает завершённые раунды', () => {
    vi.useFakeTimers();
    const { speak, texts } = mockSpeech();
    const preset = saveTimerPreset({
      name: 'Речь',
      workSec: 2,
      restSec: 1,
      rounds: 2,
      stages: [
        { label: 'Спринт', durationSec: 2, color: 'accent', kind: 'work' },
        { label: 'Пауза', durationSec: 1, color: 'dim', kind: 'rest' },
      ],
    });
    const built = saveTimerWorkout(buildWorkoutFromPresets([preset.id], 'Речь-тренировка'));
    const { container } = render(<TimersTab />);
    click(container, '[data-toggle="voice-enabled"]');
    click(container, '[data-toggle="voice-phases"]');
    click(container, '[data-toggle="voice-reps"]');
    click(container, `[data-timer-workout-id="${built.id}"] [data-act="workout-run"]`);
    click(container, '[data-act="workout-player-toggle"]');
    expect(texts()).toEqual(['Работа: Спринт']);
    expect(speak.mock.calls[0][0]).toMatchObject({ lang: 'ru-RU', rate: 1 });

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(texts()[texts().length - 1]).toBe('раз. Отдых: Пауза');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(texts()[texts().length - 1]).toBe('Работа: Спринт');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(texts()[texts().length - 1]).toBe('два. Готово');
    expect(speak.mock.calls.every((call) => call[0].lang === 'ru-RU')).toBe(true);
  });
});

describe('WorkoutTimersPanel — голосовые счёты (D-16)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('голос по умолчанию выключен: интервалы не говорят', () => {
    vi.useFakeTimers();
    const { speak } = mockSpeech();
    const { container } = render(<WorkoutTimersPanel />);
    const controls = container.querySelector('[data-voice="panel"]') as HTMLElement;
    expect(controls).not.toBeNull();
    const buttons = Array.from(controls.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent)).toEqual(['Голос (TTS)', 'Объявлять фазы', 'Считать повторы']);
    for (const btn of buttons) {
      expect(btn.getAttribute('aria-pressed')).toBe('false');
      expect(parseFloat(btn.style.minHeight || '0')).toBeGreaterThanOrEqual(44);
    }
    click(container, '[data-tab="interval"]');
    click(container, '[data-act="int-toggle"]');
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(speak).not.toHaveBeenCalled();
  });

  it('включение голоса сохраняется; интервалы объявляют фазы и считают раунды; сброс отменяет речь', () => {
    vi.useFakeTimers();
    const { speak, cancel, texts } = mockSpeech();
    const { container } = render(<WorkoutTimersPanel />);
    for (const key of ['enabled', 'phases', 'reps']) {
      click(container, `[data-voice-toggle="${key}"]`);
    }
    expect(JSON.parse(localStorage.getItem(TIMER_VOICE_KEY) || '{}')).toEqual({
      enabled: true,
      announcePhases: true,
      countReps: true,
    });
    click(container, '[data-tab="interval"]');
    click(container, '[data-act="int-toggle"]');
    expect(texts()).toEqual(['Работа']);
    expect(speak.mock.calls[0][0]).toMatchObject({ lang: 'ru-RU', rate: 1 });
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(texts()[texts().length - 1]).toBe('раз. Отдых');
    const cancelBefore = cancel.mock.calls.length;
    click(container, '[data-act="int-reset"]');
    expect(cancel.mock.calls.length).toBeGreaterThan(cancelBefore);
  });

  it('отдых: озвучивает старт и завершение', () => {
    vi.useFakeTimers();
    const { texts } = mockSpeech();
    const { container } = render(<WorkoutTimersPanel />);
    click(container, '[data-voice-toggle="enabled"]');
    click(container, '[data-voice-toggle="phases"]');
    click(container, '[data-act="rest-toggle"]');
    expect(texts()).toEqual(['Отдых']);
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(texts()[texts().length - 1]).toBe('Готово');
  });

  it('рутина мобильности подчиняется общему голосу: шаг и счёт повторов без дублей', () => {
    const { texts } = mockSpeech();
    const { container } = render(<WorkoutTimersPanel />);
    click(container, '[data-voice-toggle="enabled"]');
    click(container, '[data-voice-toggle="phases"]');
    click(container, '[data-voice-toggle="reps"]');
    click(container, '[data-tab="routine"]');
    const area = container.querySelector('[aria-label="CSV рутины"]') as HTMLTextAreaElement;
    fireEvent.change(area, {
      target: { value: 'name,type,seconds,reps,instructions\nКруги,reps,,2,Медленно\nНаклон,time,2,,\n' },
    });
    click(container, '[data-act="routine-csv-import"]');
    click(container, '[data-act="routine-toggle"]');
    expect(texts()[0]).toBe('Круги. Медленно');
    click(container, '[data-act="routine-rep-plus"]');
    expect(texts()[texts().length - 1]).toBe('раз');
    click(container, '[data-act="routine-rep-plus"]');
    expect(texts()[texts().length - 1]).toBe('два. Наклон');
    expect(texts()).toEqual(['Круги. Медленно', 'раз', 'два. Наклон']);
  });
});
