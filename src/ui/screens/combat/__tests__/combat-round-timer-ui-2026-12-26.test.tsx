/**
 * combat-round-timer-ui-2026-12-26.test.tsx — P1-6: UI таймера раундов
 * («режим перчаток»).
 *
 * Проверяем: рендер и data-cb-хуки, старт/пауза/сброс/завершение на fake
 * timers, пресеты и EMOM, синхронизацию с fightSim плана, кнопки ≥44px и
 * режим перчаток, опциональные звук/вибрацию, очистку setInterval и исходники
 * (без нативных контролов/опасных API; CSS на токенах + reduced-motion).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CbRoundTimer } from '../cb-round-timer';
import { COMBAT_ROUND_TIMER_PRESETS } from '../../../../engines/combat/combat-round-timer';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

beforeEach(() => {
  cleanup();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  try {
    delete (window as any).AudioContext;
    delete (window as any).webkitAudioContext;
  } catch {
    /* ignore */
  }
  try {
    delete (navigator as any).vibrate;
  } catch {
    /* ignore */
  }
});

describe('P1-6 UI: рендер и хуки', () => {
  it('дефолтный пресет 5×3/1: табло 03:00, 19:00 всего, прогресс, 44px-кнопки', () => {
    const { container } = render(<CbRoundTimer />);
    const root = container.querySelector('[data-cb="round-timer"]') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('data-status')).toBe('idle');
    expect(root.getAttribute('data-phase')).toBe('work');
    expect(root.getAttribute('data-glove')).toBe('off');
    expect(container.querySelector('[data-cb="rt-title"]')?.textContent).toBe('Бой · 5×3 мин');
    expect(container.querySelector('[data-cb="rt-phase"]')?.textContent).toBe('Работа');
    expect(container.querySelector('[data-cb="rt-time"]')?.textContent).toBe('03:00');
    expect(container.querySelector('[data-cb="rt-round"]')?.textContent).toBe('Раунд 1 из 5');
    expect(container.querySelector('[data-cb="rt-total"]')?.textContent).toBe('Всего осталось 19:00');
    const bar = container.querySelector('[data-cb="rt-progress"]') as HTMLElement;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(container.querySelectorAll('[data-cb="rt-preset"]')).toHaveLength(COMBAT_ROUND_TIMER_PRESETS.length);
    expect(container.querySelector('[data-cb="rt-preset"][aria-pressed="true"]')?.getAttribute('data-preset-id')).toBe(
      'sim-5x3',
    );
    expect((container.querySelector('[data-cb="rt-start"]') as HTMLButtonElement).disabled).toBe(false);
    expect((container.querySelector('[data-cb="rt-pause"]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-cb="rt-reset"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-cb="rt-close"]')).toBeNull();
    expect(container.querySelector('[data-cb="rt-note"]')?.textContent).toContain('не медицинский норматив');
    // Все кнопки — тапы ≥44px (в обычном режиме).
    const buttons = Array.from(container.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.length).toBeGreaterThanOrEqual(8);
    for (const b of buttons) {
      const label = b.getAttribute('data-cb') || b.textContent || 'button';
      expect(parseFloat(b.style.minHeight), label).toBeGreaterThanOrEqual(44);
      if (b.style.minWidth) expect(parseFloat(b.style.minWidth), label).toBeGreaterThanOrEqual(44);
    }
  });

  it('toggle звука/вибрации/перчаток: aria-pressed и класс режима перчаток', () => {
    const onClose = vi.fn();
    const { container } = render(<CbRoundTimer onClose={onClose} />);
    const sound = container.querySelector('[data-cb="rt-sound"]') as HTMLButtonElement;
    const vibrate = container.querySelector('[data-cb="rt-vibrate"]') as HTMLButtonElement;
    const glove = container.querySelector('[data-cb="rt-glove"]') as HTMLButtonElement;
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    expect(vibrate.getAttribute('aria-pressed')).toBe('false');
    expect(glove.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(sound);
    fireEvent.click(vibrate);
    expect(sound.getAttribute('aria-pressed')).toBe('false');
    expect(vibrate.getAttribute('aria-pressed')).toBe('true');

    const root = container.querySelector('[data-cb="round-timer"]') as HTMLElement;
    const startBefore = parseFloat(
      (container.querySelector('[data-cb="rt-start"]') as HTMLButtonElement).style.minHeight,
    );
    fireEvent.click(glove);
    expect(root.className).toContain('cb-rt--glove');
    expect(root.getAttribute('data-glove')).toBe('on');
    expect(glove.getAttribute('aria-pressed')).toBe('true');
    const startAfter = parseFloat(
      (container.querySelector('[data-cb="rt-start"]') as HTMLButtonElement).style.minHeight,
    );
    expect(startAfter).toBeGreaterThan(startBefore);
    expect(startAfter).toBeGreaterThanOrEqual(64);
    const tool = container.querySelector('[data-cb="rt-close"]') as HTMLButtonElement;
    expect(parseFloat(tool.style.minHeight)).toBeGreaterThanOrEqual(48);
    expect(parseFloat(tool.style.minWidth)).toBeGreaterThanOrEqual(48);
    fireEvent.click(tool);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('P1-6 UI: пресеты, EMOM и fightSim', () => {
  it('переключение на EMOM 30/30: 12 раундов, 00:30 работа, 11:30 всего', () => {
    const { container } = render(<CbRoundTimer />);
    const emom = container.querySelector('[data-cb="rt-preset"][data-preset-id="emom-30-30"]') as HTMLButtonElement;
    fireEvent.click(emom);
    expect(emom.getAttribute('aria-pressed')).toBe('true');
    expect(
      container.querySelector('[data-cb="rt-preset"][data-preset-id="sim-5x3"]')?.getAttribute('aria-pressed'),
    ).toBe('false');
    expect(container.querySelector('[data-cb="rt-time"]')?.textContent).toBe('00:30');
    expect(container.querySelector('[data-cb="rt-round"]')?.textContent).toBe('Раунд 1 из 12');
    expect(container.querySelector('[data-cb="rt-total"]')?.textContent).toBe('Всего осталось 11:30');
    expect(container.querySelector('[data-cb="rt-note"]')?.textContent).toContain('EMOM');
  });

  it('fightSim из плана: формат синхронизирован, пресеты скрыты, title/onClose работают', () => {
    const onClose = vi.fn();
    const { container } = render(
      <CbRoundTimer
        fightSim={{ mode: 'rounds', rounds: 3, workSec: 60, restSec: 30 }}
        title="Спарринг-раунды"
        onClose={onClose}
      />,
    );
    expect(container.querySelector('[data-cb="rt-presets"]')).toBeNull();
    expect(container.querySelector('[data-cb="rt-title"]')?.textContent).toBe('Спарринг-раунды');
    expect(container.querySelector('[data-cb="rt-time"]')?.textContent).toBe('01:00');
    expect(container.querySelector('[data-cb="rt-total"]')?.textContent).toBe('Всего осталось 04:00');
    expect(container.querySelector('[data-cb="rt-round"]')?.textContent).toBe('Раунд 1 из 3');
    expect(container.querySelector('[data-cb="rt-note"]')?.textContent).toContain('блока боя плана');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector('[data-cb="rt-close"]')!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('невалидный вход (0 минут): честная ошибка, кнопки заблокированы, без падения', () => {
    const { container } = render(<CbRoundTimer preset={{ minutes: 0 }} />);
    expect(container.querySelector('[data-cb="rt-invalid"]')?.textContent).toContain('0 минут');
    expect(container.querySelector('[data-cb="rt-time"]')).toBeNull();
    expect((container.querySelector('[data-cb="rt-start"]') as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector('[data-cb="rt-pause"]') as HTMLButtonElement).disabled).toBe(true);
    expect(container.querySelector('[data-cb="rt-presets"]')).toBeNull();
  });
});

describe('P1-6 UI: fake timers', () => {
  it('старт → тик → фаза отдыха → пауза → продолжение → раунд 2 → сброс', () => {
    vi.useFakeTimers();
    const { container } = render(<CbRoundTimer preset={{ rounds: 2, workSec: 10, restSec: 4, warningSec: [2] }} />);
    const root = container.querySelector('[data-cb="round-timer"]') as HTMLElement;
    const text = (hook: string) => container.querySelector(`[data-cb="${hook}"]`)?.textContent || '';
    expect(text('rt-time')).toBe('00:10');
    expect(text('rt-total')).toBe('Всего осталось 00:24');
    expect(container.querySelector('[data-cb="rt-presets"]')).toBeNull(); // свой вход залочен

    const start = () => container.querySelector('[data-cb="rt-start"]') as HTMLButtonElement;
    const pause = () => container.querySelector('[data-cb="rt-pause"]') as HTMLButtonElement;
    const reset = () => container.querySelector('[data-cb="rt-reset"]') as HTMLButtonElement;

    fireEvent.click(start());
    expect(root.getAttribute('data-status')).toBe('running');
    expect(start().disabled).toBe(true);
    expect(pause().disabled).toBe(false);
    expect(reset().disabled).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(text('rt-time')).toBe('00:09');
    expect(text('rt-total')).toBe('Всего осталось 00:23');
    expect(Number(container.querySelector('[data-cb="rt-progress"]')?.getAttribute('aria-valuenow'))).toBeGreaterThan(
      0,
    );

    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(text('rt-time')).toBe('00:02'); // warning за 2 с до конца раунда
    expect(text('rt-phase')).toBe('Работа');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(text('rt-phase')).toBe('Отдых');
    expect(text('rt-time')).toBe('00:04');
    expect(text('rt-round')).toBe('Отдых после раунда 1 из 2');
    expect(root.getAttribute('data-phase')).toBe('rest');
    expect(Number(container.querySelector('[data-cb="rt-progress"]')?.getAttribute('aria-valuenow'))).toBeGreaterThan(
      0,
    );

    fireEvent.click(pause());
    expect(root.getAttribute('data-status')).toBe('paused');
    expect(start().textContent).toContain('Продолжить');
    expect(pause().disabled).toBe(true);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(text('rt-time')).toBe('00:04'); // пауза заморозила время
    expect(root.getAttribute('data-status')).toBe('paused');

    fireEvent.click(start()); // продолжить
    expect(root.getAttribute('data-status')).toBe('running');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(text('rt-phase')).toBe('Работа');
    expect(text('rt-round')).toBe('Раунд 2 из 2');
    expect(text('rt-time')).toBe('00:10');
    expect(text('rt-total')).toBe('Всего осталось 00:10');

    fireEvent.click(reset());
    expect(root.getAttribute('data-status')).toBe('idle');
    expect(text('rt-time')).toBe('00:10');
    expect(text('rt-total')).toBe('Всего осталось 00:24');
    expect(text('rt-round')).toBe('Раунд 1 из 2');
    expect(container.querySelector('[data-cb="rt-progress"]')?.getAttribute('aria-valuenow')).toBe('0');
    expect(start().disabled).toBe(false);
    expect(pause().disabled).toBe(true);
  });

  it('завершение: done → 00:00, «↻ Заново», onDone один раз; звук и вибрация на порогах', () => {
    vi.useFakeTimers();
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true, writable: true });
    const oscFreqs: number[] = [];
    const audioInstances: Array<{ closed: boolean }> = [];
    class FakeOsc {
      type = 'sine';
      frequency = { value: 0 };
      connect() {}
      start() {
        oscFreqs.push(this.frequency.value);
      }
      stop() {}
    }
    class FakeGain {
      gain = { value: 0 };
      connect() {}
    }
    class FakeAudio {
      currentTime = 0;
      state = 'running';
      destination = {};
      closed = false;
      constructor() {
        audioInstances.push(this);
      }
      createOscillator() {
        return new FakeOsc();
      }
      createGain() {
        return new FakeGain();
      }
      close() {
        this.closed = true;
        return Promise.resolve();
      }
    }
    (window as any).AudioContext = FakeAudio;
    const onDone = vi.fn();
    const { container, unmount } = render(
      <CbRoundTimer preset={{ rounds: 1, workSec: 10, restSec: 0, warningSec: [3] }} defaultVibrate onDone={onDone} />,
    );
    const root = container.querySelector('[data-cb="round-timer"]') as HTMLElement;
    const time = () => container.querySelector('[data-cb="rt-time"]')?.textContent;
    const startBtn = () => container.querySelector('[data-cb="rt-start"]') as HTMLButtonElement;

    fireEvent.click(startBtn());
    act(() => {
      vi.advanceTimersByTime(7100);
    });
    expect(time()).toBe('00:03');
    expect(vibrate).toHaveBeenCalledWith(70);
    expect(oscFreqs).toContain(880); // warning-бип
    expect(onDone).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(2900);
    });
    expect(root.getAttribute('data-status')).toBe('done');
    expect(root.getAttribute('data-phase')).toBe('done');
    expect(time()).toBe('00:00');
    expect(container.querySelector('[data-cb="rt-phase"]')?.textContent).toBe('Готово');
    expect(container.querySelector('[data-cb="rt-round"]')?.textContent).toBe('Пройдено: 1 раунд');
    expect(startBtn().textContent).toContain('Заново');
    expect(container.querySelector('[data-cb="rt-progress"]')?.getAttribute('aria-valuenow')).toBe('100');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith([250, 120, 250]);
    expect(oscFreqs).toContain(1320); // done-бип
    const vibrateCalls = vibrate.mock.calls.length;

    // после done таймер молчит: новых сигналов/колбэков нет
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(vibrate.mock.calls.length).toBe(vibrateCalls);

    // «Заново» из done — с нуля, без повторного onDone на старте
    fireEvent.click(startBtn());
    expect(root.getAttribute('data-status')).toBe('running');
    expect(time()).toBe('00:10');
    expect(container.querySelector('[data-cb="rt-total"]')?.textContent).toBe('Всего осталось 00:10');
    expect(onDone).toHaveBeenCalledTimes(1);

    unmount();
    expect(audioInstances.length).toBeGreaterThan(0);
    expect(audioInstances[0].closed).toBe(true); // AudioContext закрыт на размонтировании
  });

  it('на ходу пресеты заблокированы; setInterval очищается при размонтировании', () => {
    vi.useFakeTimers();
    const clearSpy = vi.spyOn(window, 'clearInterval');
    const { container, unmount } = render(<CbRoundTimer />);
    fireEvent.click(container.querySelector('[data-cb="rt-start"]')!);
    const preset = container.querySelector('[data-cb="rt-preset"][data-preset-id="test-3x5"]') as HTMLButtonElement;
    expect(preset.disabled).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelector('[data-cb="rt-time"]')?.textContent).toBe('02:59');
    expect(clearSpy).not.toHaveBeenCalled();
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(clearSpy).toHaveBeenCalled();
  });
});

describe('P1-6 UI: исходники и CSS', () => {
  it('tsx без нативных контролов/опасных API; CSS на токенах, 44px и reduced-motion', () => {
    const tsx = read('src/ui/screens/combat/cb-round-timer.tsx');
    for (const banned of [
      '<select',
      'type="checkbox"',
      "type='checkbox'",
      'window.confirm',
      'window.open',
      'a.download',
      'navigator.clipboard',
    ]) {
      expect(tsx, banned).not.toContain(banned);
    }
    expect(tsx).toContain('data-cb="round-timer"');
    expect(tsx).toContain("import './combat-round-timer.css'");
    expect(tsx).toContain('navigator.vibrate');
    expect(tsx).toContain('AudioContext');

    const css = read('src/ui/screens/combat/combat-round-timer.css');
    expect(css).toContain('var(--surface-1');
    expect(css).toContain('var(--accent-purple');
    expect(css).toContain('.cb-rt--glove');
    expect(css).toContain('min-height: 44px');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain(':focus-visible');
    // без «голых» hex-цветов (только var(--token, fallback))
    const withoutVars = css.replace(/var\([^)]*\)/g, '');
    expect(withoutVars).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
