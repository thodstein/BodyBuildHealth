import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { TempoPacerV2, phaseAtSecond, tempoCycleSeconds, type TempoPhases } from '../TempoPacerV2';

const PHASES: TempoPhases = { eccentric: 3, bottomPause: 1, concentric: 1, topPause: 0 };
const ZEROES: TempoPhases = { eccentric: 0, bottomPause: 0, concentric: 0, topPause: 0 };

const originalVibrate = Object.getOwnPropertyDescriptor(navigator, 'vibrate');

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalVibrate) {
    Object.defineProperty(navigator, 'vibrate', originalVibrate);
  } else {
    try {
      Object.defineProperty(navigator, 'vibrate', {
        value: undefined,
        configurable: true,
        writable: true,
      });
    } catch {
      /* ignore */
    }
  }
});

class MockAudioContext {
  static created = 0;
  static starts = 0;
  currentTime = 0;
  destination = {};
  constructor() {
    MockAudioContext.created++;
  }
  createOscillator() {
    return {
      type: 'sine',
      frequency: { value: 0 },
      connect: () => {},
      start: () => {
        MockAudioContext.starts++;
      },
      stop: () => {},
    };
  }
  createGain() {
    return { gain: { value: 0 }, connect: () => {} };
  }
  close() {
    return Promise.resolve();
  }
}

function installVibrate() {
  const vibrate = vi.fn();
  Object.defineProperty(navigator, 'vibrate', {
    value: vibrate,
    configurable: true,
    writable: true,
  });
  return vibrate;
}

describe('TempoPacerV2 — чистые помощники', () => {
  it('tempoCycleSeconds суммирует фазы, все нули и мусор → 0', () => {
    expect(tempoCycleSeconds(PHASES)).toBe(5);
    expect(tempoCycleSeconds({ eccentric: 2, bottomPause: 0, concentric: 1, topPause: 1 })).toBe(4);
    expect(tempoCycleSeconds(ZEROES)).toBe(0);
    expect(
      tempoCycleSeconds({ eccentric: -2, bottomPause: Number.NaN, concentric: 0, topPause: 0 } as TempoPhases),
    ).toBe(0);
  });

  it('phaseAtSecond идёт по фазам, пропускает нулевые, считает повторы', () => {
    expect(phaseAtSecond(PHASES, 0)).toEqual({ phase: 'eccentric', left: 3, rep: 1 });
    expect(phaseAtSecond(PHASES, 2)).toEqual({ phase: 'eccentric', left: 1, rep: 1 });
    expect(phaseAtSecond(PHASES, 3)).toEqual({ phase: 'bottomPause', left: 1, rep: 1 });
    expect(phaseAtSecond(PHASES, 4)).toEqual({ phase: 'concentric', left: 1, rep: 1 });
    expect(phaseAtSecond(PHASES, 5)).toEqual({ phase: 'eccentric', left: 3, rep: 2 });
    expect(phaseAtSecond(PHASES, 9)).toEqual({ phase: 'concentric', left: 1, rep: 2 });

    const withTop: TempoPhases = { eccentric: 2, bottomPause: 0, concentric: 1, topPause: 1 };
    expect(phaseAtSecond(withTop, 3)).toEqual({ phase: 'topPause', left: 1, rep: 1 });
    expect(phaseAtSecond(withTop, 4)).toEqual({ phase: 'eccentric', left: 2, rep: 2 });

    expect(phaseAtSecond(ZEROES, 0)).toBeNull();
  });
});

describe('TempoPacerV2 — визуальный пейсер', () => {
  it('переключает фазы по секундам 3-1-1-0 и останавливается на конце повторов', () => {
    const onStop = vi.fn();
    render(<TempoPacerV2 phases={PHASES} reps={2} onStop={onStop} />);

    expect(screen.getByText('Эксцентрика')).toBeInTheDocument();
    expect(screen.getByText('3 с')).toBeInTheDocument();
    expect(screen.getByText('Повтор 1 из 2')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(screen.getByRole('button', { name: 'Стоп' })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText('Пауза внизу')).toBeInTheDocument();
    expect(screen.getByText('1 с')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Концентрика')).toBeInTheDocument();

    // topPause = 0 пропускается → следующий повтор начинается с эксцентрики.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('Эксцентрика')).toBeInTheDocument();
    expect(screen.getByText('3 с')).toBeInTheDocument();
    expect(screen.getByText('Повтор 2 из 2')).toBeInTheDocument();

    // Второй повтор (ещё 5 с) завершает подход и вызывает onStop один раз.
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Старт' })).toBeInTheDocument();
    expect(screen.getByText('Повтор 1 из 2')).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('кнопка «Стоп» останавливает таймер и сбрасывает фазу', () => {
    const onStop = vi.fn();
    render(<TempoPacerV2 phases={PHASES} reps={3} onStop={onStop} />);

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText('2 с')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Стоп' }));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(screen.getByRole('button', { name: 'Старт' })).toBeInTheDocument();
    expect(screen.getByText('3 с')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByText('3 с')).toBeInTheDocument();
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('размонтирование очищает интервал', () => {
    const { unmount } = render(<TempoPacerV2 phases={PHASES} reps={5} />);
    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('при нулевом темпе честно пишет «Темп не задан» и блокирует старт', () => {
    render(<TempoPacerV2 phases={ZEROES} />);
    expect(screen.getByText('Темп не задан: все фазы равны нулю.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Старт' })).toBeDisabled();
  });

  it('звук и вибрация выключены по умолчанию: AudioContext и vibrate не вызываются', () => {
    MockAudioContext.created = 0;
    MockAudioContext.starts = 0;
    vi.stubGlobal('AudioContext', MockAudioContext);
    const vibrate = installVibrate();

    render(<TempoPacerV2 phases={PHASES} reps={3} />);
    const soundBtn = screen.getByRole('button', { name: 'Звук' });
    const vibrateBtn = screen.getByRole('button', { name: 'Вибрация' });
    expect(soundBtn).toHaveAttribute('aria-pressed', 'false');
    expect(vibrateBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Звук и вибрация выключены по умолчанию')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(MockAudioContext.created).toBe(0);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('включает звук и вибрацию переключателями aria-pressed и тикает метрономом', () => {
    MockAudioContext.created = 0;
    MockAudioContext.starts = 0;
    vi.stubGlobal('AudioContext', MockAudioContext);
    const vibrate = installVibrate();

    render(<TempoPacerV2 phases={PHASES} reps={10} bpm={60} />);
    fireEvent.click(screen.getByRole('button', { name: 'Звук' }));
    fireEvent.click(screen.getByRole('button', { name: 'Вибрация' }));
    expect(screen.getByRole('button', { name: 'Звук' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Вибрация' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    // Первый тик сразу на старте (60 BPM → интервал 1000 мс).
    expect(MockAudioContext.created).toBe(1);
    expect(MockAudioContext.starts).toBe(1);
    expect(vibrate).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(MockAudioContext.starts).toBe(3);

    // BPM 120 → тик каждые 500 мс (плюс немедленный тик при смене).
    fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '120' } });
    expect(MockAudioContext.starts).toBe(4);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(MockAudioContext.starts).toBe(6);
  });

  it('степпер BPM меняет значение в пределах 40–200, по умолчанию 60', () => {
    render(<TempoPacerV2 phases={PHASES} />);
    const input = screen.getByLabelText('BPM') as HTMLInputElement;
    expect(input.value).toBe('60');

    fireEvent.click(screen.getByRole('button', { name: 'BPM: увеличить' }));
    expect(input.value).toBe('61');

    fireEvent.change(input, { target: { value: '120' } });
    expect(input.value).toBe('120');

    fireEvent.change(input, { target: { value: '500' } });
    expect(input.value).toBe('200');

    fireEvent.change(input, { target: { value: '10' } });
    expect(input.value).toBe('40');
  });
});
