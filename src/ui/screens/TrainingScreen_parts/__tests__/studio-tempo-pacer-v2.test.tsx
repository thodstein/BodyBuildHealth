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
  static closes = 0;
  static resumes = 0;
  static disconnected = 0;
  static freqs: number[] = [];
  static lastOsc: { onended: (() => void) | null } | null = null;
  currentTime = 0;
  destination = {};
  state = 'suspended';
  constructor() {
    MockAudioContext.created++;
  }
  resume() {
    MockAudioContext.resumes++;
    this.state = 'running';
    return Promise.resolve();
  }
  createOscillator() {
    const osc: {
      type: string;
      frequency: { value: number };
      connect: () => void;
      disconnect: () => void;
      start: () => void;
      stop: () => void;
      onended: (() => void) | null;
    } = {
      type: 'sine',
      frequency: { value: 0 },
      connect: () => {},
      disconnect: () => {
        MockAudioContext.disconnected++;
      },
      start: () => {
        MockAudioContext.starts++;
        MockAudioContext.freqs.push(osc.frequency.value);
      },
      stop: () => {},
      onended: null,
    };
    MockAudioContext.lastOsc = osc;
    return osc;
  }
  createGain() {
    return {
      gain: { value: 0 },
      connect: () => {},
      disconnect: () => {
        MockAudioContext.disconnected++;
      },
    };
  }
  close() {
    MockAudioContext.closes++;
    return Promise.resolve();
  }
}

function resetAudioMock() {
  MockAudioContext.created = 0;
  MockAudioContext.starts = 0;
  MockAudioContext.closes = 0;
  MockAudioContext.resumes = 0;
  MockAudioContext.disconnected = 0;
  MockAudioContext.freqs = [];
  MockAudioContext.lastOsc = null;
}

const PHASES_4: TempoPhases = { eccentric: 1, bottomPause: 1, concentric: 1, topPause: 1 };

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
    resetAudioMock();
    vi.stubGlobal('AudioContext', MockAudioContext);
    const vibrate = installVibrate();

    render(<TempoPacerV2 phases={PHASES} reps={3} />);
    const soundBtn = screen.getByRole('button', { name: 'Звук' });
    const vibrateBtn = screen.getByRole('button', { name: 'Вибрация' });
    expect(soundBtn).toHaveAttribute('aria-pressed', 'false');
    expect(vibrateBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Звук и вибрация выключены по умолчанию')).toBeInTheDocument();
    expect(screen.getByTestId('tempo-tone-legend').textContent).toContain('фаза = тон');

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(MockAudioContext.created).toBe(0);
    expect(MockAudioContext.starts).toBe(0);
    expect(MockAudioContext.freqs).toEqual([]);
    expect(MockAudioContext.closes).toBe(0);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('включает звук и вибрацию переключателями aria-pressed и тикает метрономом', () => {
    resetAudioMock();
    vi.stubGlobal('AudioContext', MockAudioContext);
    const vibrate = installVibrate();
    const metronomeTicks = () => MockAudioContext.freqs.filter((f) => f === 880).length;

    render(<TempoPacerV2 phases={PHASES} reps={10} bpm={60} />);
    fireEvent.click(screen.getByRole('button', { name: 'Звук' }));
    fireEvent.click(screen.getByRole('button', { name: 'Вибрация' }));
    expect(screen.getByRole('button', { name: 'Звук' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Вибрация' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    // На старте: немедленный тик метронома (60 BPM → 1000 мс) + фазовый тон эксцентрики.
    expect(MockAudioContext.created).toBe(1);
    expect(metronomeTicks()).toBe(1);
    expect(MockAudioContext.freqs).toContain(330);
    expect(vibrate).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(metronomeTicks()).toBe(3);

    // BPM 120 → тик каждые 500 мс (плюс немедленный тик при смене).
    fireEvent.change(screen.getByLabelText('BPM'), { target: { value: '120' } });
    expect(metronomeTicks()).toBe(4);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(metronomeTicks()).toBe(6);
  });

  it('фазовые тоны: 4 разной частоты по фазам при включённом звуке', () => {
    resetAudioMock();
    vi.stubGlobal('AudioContext', MockAudioContext);

    render(<TempoPacerV2 phases={PHASES_4} soundEnabled />);
    expect(screen.getByTestId('tempo-tone-legend').textContent).toContain('фаза = тон');
    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    // Тоны фаз (без тиков метронома 880 Гц): 330 → 262 → 587 → 440.
    for (let i = 0; i < 3; i++) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }
    const phaseTones = MockAudioContext.freqs.filter((f) => f !== 880);
    expect(phaseTones).toEqual([330, 262, 587, 440]);
    expect(new Set(phaseTones).size).toBe(4);
  });

  it('без AudioContext в окружении пейсер молчит и не падает', () => {
    resetAudioMock();
    vi.stubGlobal('AudioContext', undefined);
    render(<TempoPacerV2 phases={PHASES_4} soundEnabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText('Пауза вверху')).toBeInTheDocument();
    expect(MockAudioContext.created).toBe(0);
  });

  it('cleanup: Стоп и размонтирование закрывают AudioContext', () => {
    resetAudioMock();
    vi.stubGlobal('AudioContext', MockAudioContext);
    const { unmount } = render(<TempoPacerV2 phases={PHASES_4} soundEnabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(MockAudioContext.created).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Стоп' }));
    expect(MockAudioContext.closes).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(MockAudioContext.created).toBe(2);
    unmount();
    expect(MockAudioContext.closes).toBe(2);
  });

  it('авто-стоп по числу повторов закрывает аудиоконтекст и не играет лишний тон', () => {
    resetAudioMock();
    vi.stubGlobal('AudioContext', MockAudioContext);
    render(<TempoPacerV2 phases={PHASES_4} reps={1} soundEnabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(MockAudioContext.created).toBe(1);
    for (let i = 0; i < 4; i++) {
      act(() => {
        vi.advanceTimersByTime(1000);
      });
    }
    expect(MockAudioContext.closes).toBe(1);
    expect(MockAudioContext.created).toBe(1);
    // Тон верхней паузы (440) на 3-й секунде есть, лишнего тона эксцентрики на финише нет.
    expect(MockAudioContext.freqs.filter((f) => f !== 880)).toEqual([330, 262, 587, 440]);
    // Авто-стоп отключил активные ноды (не только закрыл контекст).
    expect(MockAudioContext.disconnected).toBeGreaterThan(0);
  });

  it('resume для autoplay-политики; ноды отключаются по onended, на Стоп и при размонтировании', () => {
    resetAudioMock();
    vi.stubGlobal('AudioContext', MockAudioContext);
    const { unmount } = render(<TempoPacerV2 phases={PHASES_4} soundEnabled />);

    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(MockAudioContext.created).toBe(1);
    // Контекст создан после клика, но в autoplay-политике стартует suspended → resume.
    expect(MockAudioContext.resumes).toBe(1);
    expect(MockAudioContext.disconnected).toBe(0);

    // Последний созданный осциллятор — фазовый тон (330 Гц); onended отключает osc+gain.
    const osc = MockAudioContext.lastOsc!;
    expect(typeof osc.onended).toBe('function');
    act(() => {
      osc.onended?.();
    });
    expect(MockAudioContext.disconnected).toBe(2);
    // Повторный onended идемпотентен (ноды не отключаются дважды).
    act(() => {
      osc.onended?.();
    });
    expect(MockAudioContext.disconnected).toBe(2);

    // Стоп отключает оставшиеся активные ноды (метроном) и закрывает контекст.
    fireEvent.click(screen.getByRole('button', { name: 'Стоп' }));
    expect(MockAudioContext.disconnected).toBeGreaterThan(2);
    expect(MockAudioContext.closes).toBe(1);
    const afterStop = MockAudioContext.disconnected;

    // Повторный старт создаёт новый контекст и снова вызывает resume.
    fireEvent.click(screen.getByRole('button', { name: 'Старт' }));
    expect(MockAudioContext.created).toBe(2);
    expect(MockAudioContext.resumes).toBe(2);

    // Размонтирование отключает ноды второго контекста и закрывает его.
    unmount();
    expect(MockAudioContext.disconnected).toBeGreaterThan(afterStop);
    expect(MockAudioContext.closes).toBe(2);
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
