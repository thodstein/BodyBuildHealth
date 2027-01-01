/**
 * Тесты аудио-сигналов старта ARM (D-20, волна 30): чистый движок тонов
 * (`start-signal.engine.ts`) и WebAudio-плеер с безопасными фолбэками
 * (`start-signal-player.ts`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_SIGNAL_TONES,
  SIGNAL_LABELS,
  SIGNAL_MAX_DURATION_MS,
  SIGNAL_MAX_FREQ_HZ,
  SIGNAL_MAX_GAP_MS,
  SIGNAL_MIN_DURATION_MS,
  SIGNAL_MIN_FREQ_HZ,
  SIGNAL_TONE_RECIPES,
  START_SIGNAL_COMMANDS,
  buildStartSignalTones,
  clampSignalTone,
  normalizeSignalTones,
  signalLabel,
  type StartSignalCommand,
  type StartSignalTone,
} from '../start-signal.engine';
import {
  DEFAULT_SIGNAL_VOLUME,
  clampSignalVolume,
  closeStartSignalContext,
  isStartSignalSupported,
  playStartSignal,
} from '../start-signal-player';

describe('start-signal.engine', () => {
  it('buildStartSignalTones: число тонов для всех команд', () => {
    expect(buildStartSignalTones('ready')).toHaveLength(1);
    expect(buildStartSignalTones('go')).toHaveLength(2);
    expect(buildStartSignalTones('stop')).toHaveLength(1);
    expect(buildStartSignalTones('rest')).toHaveLength(3);
  });

  it('эталонные раскладки: частоты/длительности/паузы', () => {
    expect(buildStartSignalTones('ready')).toEqual([{ freqHz: 880, durationMs: 150, gapAfterMs: 0 }]);
    expect(buildStartSignalTones('go')).toEqual([
      { freqHz: 1100, durationMs: 120, gapAfterMs: 70 },
      { freqHz: 1100, durationMs: 120, gapAfterMs: 0 },
    ]);
    expect(buildStartSignalTones('stop')).toEqual([{ freqHz: 300, durationMs: 350, gapAfterMs: 0 }]);
    expect(buildStartSignalTones('rest')).toEqual([
      { freqHz: 660, durationMs: 100, gapAfterMs: 80 },
      { freqHz: 660, durationMs: 100, gapAfterMs: 80 },
      { freqHz: 660, durationMs: 100, gapAfterMs: 0 },
    ]);
  });

  it('все тоны в допустимых диапазонах, целые, у последнего пауза 0', () => {
    for (const command of START_SIGNAL_COMMANDS) {
      const tones = buildStartSignalTones(command);
      expect(tones.length).toBeGreaterThan(0);
      expect(tones.length).toBeLessThanOrEqual(MAX_SIGNAL_TONES);
      for (const tone of tones) {
        expect(Number.isInteger(tone.freqHz)).toBe(true);
        expect(tone.freqHz).toBeGreaterThanOrEqual(SIGNAL_MIN_FREQ_HZ);
        expect(tone.freqHz).toBeLessThanOrEqual(SIGNAL_MAX_FREQ_HZ);
        expect(Number.isInteger(tone.durationMs)).toBe(true);
        expect(tone.durationMs).toBeGreaterThanOrEqual(SIGNAL_MIN_DURATION_MS);
        expect(tone.durationMs).toBeLessThanOrEqual(SIGNAL_MAX_DURATION_MS);
        expect(Number.isInteger(tone.gapAfterMs)).toBe(true);
        expect(tone.gapAfterMs).toBeGreaterThanOrEqual(0);
        expect(tone.gapAfterMs).toBeLessThanOrEqual(SIGNAL_MAX_GAP_MS);
      }
      expect(tones[tones.length - 1].gapAfterMs).toBe(0);
    }
  });

  it('детерминизм: одинаковые вызовы равны, мутация результата не влияет на следующий', () => {
    const first = buildStartSignalTones('go');
    const second = buildStartSignalTones('go');
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first[0]).not.toBe(second[0]);
    first[0].freqHz = 123;
    first.push({ freqHz: 1000, durationMs: 100, gapAfterMs: 0 });
    expect(buildStartSignalTones('go')).toEqual(second);
    expect(SIGNAL_TONE_RECIPES.go[0].freqHz).toBe(1100);
  });

  it('неизвестная команда → [] и пустая подпись', () => {
    expect(buildStartSignalTones('bogus' as StartSignalCommand)).toEqual([]);
    expect(signalLabel('bogus' as StartSignalCommand)).toBe('');
  });

  it('SIGNAL_LABELS / signalLabel: русские подписи всех команд', () => {
    expect(SIGNAL_LABELS).toEqual({
      ready: 'Приготовиться',
      go: 'Старт',
      stop: 'Стоп',
      rest: 'Отдых',
    });
    expect(signalLabel('ready')).toBe('Приготовиться');
    expect(signalLabel('go')).toBe('Старт');
    expect(signalLabel('stop')).toBe('Стоп');
    expect(signalLabel('rest')).toBe('Отдых');
  });

  it('clampSignalTone: частоты 100–2000 Гц, длительности 40–1000 мс, пауза 0–1000 мс', () => {
    expect(clampSignalTone({ freqHz: 50, durationMs: 1, gapAfterMs: -20 })).toEqual({
      freqHz: 100,
      durationMs: 40,
      gapAfterMs: 0,
    });
    expect(clampSignalTone({ freqHz: 9999, durationMs: 5000, gapAfterMs: 5000 })).toEqual({
      freqHz: 2000,
      durationMs: 1000,
      gapAfterMs: 1000,
    });
    expect(clampSignalTone({ freqHz: 555.6, durationMs: 99.4, gapAfterMs: 33.5 })).toEqual({
      freqHz: 556,
      durationMs: 99,
      gapAfterMs: 34,
    });
    expect(clampSignalTone({ freqHz: Number.NaN, durationMs: Infinity, gapAfterMs: Number.NaN })).toEqual({
      freqHz: SIGNAL_MIN_FREQ_HZ,
      durationMs: SIGNAL_MIN_DURATION_MS,
      gapAfterMs: 0,
    });
  });

  it('normalizeSignalTones: не больше 6 тонов, лишние отбрасываются', () => {
    const eight: StartSignalTone[] = Array.from({ length: 8 }, (_, i) => ({
      freqHz: 400 + i * 100,
      durationMs: 100,
      gapAfterMs: 50,
    }));
    const normalized = normalizeSignalTones(eight);
    expect(normalized).toHaveLength(MAX_SIGNAL_TONES);
    expect(normalized.map((t) => t.freqHz)).toEqual([400, 500, 600, 700, 800, 900]);
    expect(normalizeSignalTones([])).toEqual([]);
    expect(normalized[0]).not.toBe(eight[0]);
  });
});

// ─── WebAudio-мок ────────────────────────────────────────────────────────────

interface GainEvent {
  kind: 'set' | 'ramp';
  value: number;
  time: number;
}

class MockGainParam {
  value = 0;
  events: GainEvent[] = [];
  setValueAtTime(value: number, time: number): this {
    this.events.push({ kind: 'set', value, time });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.events.push({ kind: 'ramp', value, time });
    return this;
  }
}

class MockGainNode {
  gain = new MockGainParam();
  connectedTo: unknown[] = [];
  connect(dest: unknown): unknown {
    this.connectedTo.push(dest);
    return dest;
  }
  disconnect(): void {}
}

class MockOscillatorNode {
  type = 'sine';
  frequency = { value: 0 };
  connectedTo: unknown[] = [];
  startAt: number | null = null;
  stopAt: number | null = null;
  connect(dest: unknown): unknown {
    this.connectedTo.push(dest);
    return dest;
  }
  disconnect(): void {}
  start(when = 0): void {
    this.startAt = when;
  }
  stop(when = 0): void {
    this.stopAt = when;
  }
}

class MockAudioContext {
  static created = 0;
  static resumed = 0;
  static closed = 0;
  static oscillators: MockOscillatorNode[] = [];
  static gains: MockGainNode[] = [];
  static instances: MockAudioContext[] = [];

  currentTime = 5;
  destination = { kind: 'destination' };
  state: 'suspended' | 'running' | 'closed' = 'suspended';

  constructor() {
    MockAudioContext.created += 1;
    MockAudioContext.instances.push(this);
  }

  createOscillator(): MockOscillatorNode {
    const osc = new MockOscillatorNode();
    MockAudioContext.oscillators.push(osc);
    return osc;
  }

  createGain(): MockGainNode {
    const gain = new MockGainNode();
    MockAudioContext.gains.push(gain);
    return gain;
  }

  resume(): Promise<void> {
    MockAudioContext.resumed += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  close(): Promise<void> {
    MockAudioContext.closed += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}

function resetAudioMock(): void {
  MockAudioContext.created = 0;
  MockAudioContext.resumed = 0;
  MockAudioContext.closed = 0;
  MockAudioContext.oscillators = [];
  MockAudioContext.gains = [];
  MockAudioContext.instances = [];
}

describe('start-signal-player', () => {
  beforeEach(() => {
    resetAudioMock();
  });

  afterEach(async () => {
    await closeStartSignalContext();
    vi.unstubAllGlobals();
    resetAudioMock();
  });

  it('isStartSignalSupported: false без AudioContext, true с AudioContext/webkitAudioContext', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(isStartSignalSupported()).toBe(false);

    vi.stubGlobal('AudioContext', MockAudioContext);
    expect(isStartSignalSupported()).toBe(true);

    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', MockAudioContext);
    expect(isStartSignalSupported()).toBe(true);
  });

  it('без AudioContext playStartSignal → false без исключения', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    await expect(playStartSignal('go')).resolves.toBe(false);
    await expect(playStartSignal('ready', { volume: 0.5 })).resolves.toBe(false);
    expect(MockAudioContext.created).toBe(0);
  });

  it('AudioContext есть: тоны планируются (oscillator + gain + огибающая), контекст переиспользуется', async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);

    await expect(playStartSignal('go', { volume: 0.5 })).resolves.toBe(true);
    expect(MockAudioContext.created).toBe(1);
    expect(MockAudioContext.resumed).toBe(1);
    expect(MockAudioContext.oscillators).toHaveLength(2);
    expect(MockAudioContext.gains).toHaveLength(2);
    expect(MockAudioContext.oscillators.map((o) => o.frequency.value)).toEqual([1100, 1100]);
    expect(MockAudioContext.oscillators.every((o) => o.type === 'sine')).toBe(true);

    const [first, second] = MockAudioContext.oscillators;
    // currentTime = 5, старт через 10 мс; длительность 120 мс, пауза 70 мс.
    expect(first.startAt).toBeCloseTo(5.01, 5);
    expect(first.stopAt).toBeCloseTo(5.01 + 0.12, 5);
    expect(second.startAt).toBeCloseTo(5.01 + 0.12 + 0.07, 5);
    expect(second.stopAt).toBeCloseTo(5.01 + 0.12 + 0.07 + 0.12, 5);

    // oscillator → gain → destination
    expect(first.connectedTo[0]).toBe(MockAudioContext.gains[0]);
    expect(second.connectedTo[0]).toBe(MockAudioContext.gains[1]);
    expect(MockAudioContext.gains[0].connectedTo[0]).toBe(MockAudioContext.instances[0].destination);
    expect(MockAudioContext.gains[1].connectedTo[0]).toBe(MockAudioContext.instances[0].destination);

    // Огибающая: 0 → 0.5 (атака 5 мс) → 0.5 (релиз 20 мс до конца) → 0.
    expect(MockAudioContext.gains[0].gain.value).toBe(0.5);
    const events = MockAudioContext.gains[0].gain.events;
    expect(events).toHaveLength(4);
    expect(events[0].kind).toBe('set');
    expect(events[0].value).toBe(0);
    expect(events[0].time).toBeCloseTo(first.startAt as number, 5);
    expect(events[1].kind).toBe('ramp');
    expect(events[1].value).toBe(0.5);
    expect(events[1].time).toBeCloseTo((first.startAt as number) + 0.005, 5);
    expect(events[2].kind).toBe('set');
    expect(events[2].value).toBe(0.5);
    expect(events[2].time).toBeCloseTo((first.startAt as number) + 0.1, 5);
    expect(events[3].kind).toBe('ramp');
    expect(events[3].value).toBe(0);
    expect(events[3].time).toBeCloseTo(first.stopAt as number, 5);

    // Повторный вызов переиспользует тот же контекст (без resume: он уже running).
    await expect(playStartSignal('ready')).resolves.toBe(true);
    expect(MockAudioContext.created).toBe(1);
    expect(MockAudioContext.resumed).toBe(1);
    expect(MockAudioContext.oscillators).toHaveLength(3);
    expect(MockAudioContext.oscillators[2].frequency.value).toBe(880);
  });

  it('muted: true → false и ничего не создаётся', async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    await expect(playStartSignal('go', { muted: true })).resolves.toBe(false);
    await expect(playStartSignal('ready', { muted: true, volume: 1 })).resolves.toBe(false);
    expect(MockAudioContext.created).toBe(0);
    expect(MockAudioContext.oscillators).toHaveLength(0);
    expect(MockAudioContext.gains).toHaveLength(0);
  });

  it('громкость клэмпится в 0…1, по умолчанию DEFAULT_SIGNAL_VOLUME', async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    await playStartSignal('ready', { volume: 5 });
    expect(MockAudioContext.gains[0].gain.value).toBe(1);
    await playStartSignal('ready', { volume: -3 });
    expect(MockAudioContext.gains[1].gain.value).toBe(0);
    await playStartSignal('ready');
    expect(MockAudioContext.gains[2].gain.value).toBe(DEFAULT_SIGNAL_VOLUME);
    await playStartSignal('ready', { volume: Number.NaN });
    expect(MockAudioContext.gains[3].gain.value).toBe(DEFAULT_SIGNAL_VOLUME);

    expect(clampSignalVolume(-1)).toBe(0);
    expect(clampSignalVolume(0)).toBe(0);
    expect(clampSignalVolume(0.35)).toBe(0.35);
    expect(clampSignalVolume(2)).toBe(1);
    expect(clampSignalVolume(Number.NaN)).toBe(DEFAULT_SIGNAL_VOLUME);
    expect(clampSignalVolume(Infinity)).toBe(DEFAULT_SIGNAL_VOLUME);
    expect(clampSignalVolume('0.5')).toBe(DEFAULT_SIGNAL_VOLUME);
    expect(clampSignalVolume(undefined)).toBe(DEFAULT_SIGNAL_VOLUME);
  });

  it('неизвестная команда → false без создания контекста', async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    await expect(playStartSignal('bogus' as StartSignalCommand)).resolves.toBe(false);
    expect(MockAudioContext.created).toBe(0);
  });

  it('webkitAudioContext используется, если AudioContext отсутствует', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', MockAudioContext);
    await expect(playStartSignal('stop')).resolves.toBe(true);
    expect(MockAudioContext.created).toBe(1);
    expect(MockAudioContext.oscillators.map((o) => o.frequency.value)).toEqual([300]);
  });

  it('упрощённый AudioParam без setValueAtTime/linearRamp: громкость ставится через value', async () => {
    class MinimalGain {
      gain = { value: 0 };
      connect(): void {}
    }
    class MinimalOscillator {
      type = 'sine';
      frequency = { value: 0 };
      started = false;
      stopped = false;
      connect(): void {}
      start(): void {
        this.started = true;
      }
      stop(): void {
        this.stopped = true;
      }
    }
    class MinimalAudioContext {
      static created = 0;
      static gains: MinimalGain[] = [];
      static oscillators: MinimalOscillator[] = [];
      currentTime = 1;
      destination = {};
      constructor() {
        MinimalAudioContext.created += 1;
      }
      createOscillator(): MinimalOscillator {
        const osc = new MinimalOscillator();
        MinimalAudioContext.oscillators.push(osc);
        return osc;
      }
      createGain(): MinimalGain {
        const gain = new MinimalGain();
        MinimalAudioContext.gains.push(gain);
        return gain;
      }
      close(): Promise<void> {
        return Promise.resolve();
      }
    }
    vi.stubGlobal('AudioContext', MinimalAudioContext);
    await expect(playStartSignal('ready', { volume: 0.4 })).resolves.toBe(true);
    expect(MinimalAudioContext.created).toBe(1);
    expect(MinimalAudioContext.gains[0].gain.value).toBe(0.4);
    expect(MinimalAudioContext.oscillators[0].frequency.value).toBe(880);
    expect(MinimalAudioContext.oscillators[0].started).toBe(true);
    expect(MinimalAudioContext.oscillators[0].stopped).toBe(true);
  });

  it('ошибки WebAudio ловятся и возвращают false', async () => {
    class ThrowingCtor {
      constructor() {
        throw new Error('AudioContext недоступен');
      }
    }
    vi.stubGlobal('AudioContext', ThrowingCtor);
    await expect(playStartSignal('ready')).resolves.toBe(false);

    class ThrowingOscillatorContext extends MockAudioContext {
      createOscillator(): MockOscillatorNode {
        throw new Error('boom');
      }
    }
    resetAudioMock();
    vi.stubGlobal('AudioContext', ThrowingOscillatorContext);
    await expect(playStartSignal('ready')).resolves.toBe(false);
    // Контекст-неудачник не должен ломать следующий успешный вызов.
    resetAudioMock();
    vi.stubGlobal('AudioContext', MockAudioContext);
    await expect(playStartSignal('ready')).resolves.toBe(true);
  });

  it('closeStartSignalContext закрывает контекст; следующий вызов создаёт новый', async () => {
    vi.stubGlobal('AudioContext', MockAudioContext);
    await playStartSignal('ready');
    expect(MockAudioContext.created).toBe(1);
    await closeStartSignalContext();
    expect(MockAudioContext.closed).toBe(1);
    await closeStartSignalContext();
    expect(MockAudioContext.closed).toBe(1);
    await playStartSignal('ready');
    expect(MockAudioContext.created).toBe(2);
  });
});
