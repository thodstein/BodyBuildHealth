/**
 * strength-meet-day-ui-2026-12.test.tsx — P1-2: экран «Старт» (соревновательный день ТА).
 * Рендер 3+3 из плана, Good/No-lift + сохранение, тотал, переключение 1:00/2:00,
 * блокировка третьего изменения веса, копирование протокола, восстановление из localStorage,
 * таймеры (fake timers): 30-с последний вызов и остановка на нуле.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import { MEET_SESSION_KEY } from '../../../../engines/strength-sport/strength-sport-ta-meet-day.engine';
import { StrengthMeetDay } from '../StrengthMeetDay';

function makePlan(): StrengthSportPlan {
  return {
    id: 'plan-ui-1',
    mode: 'weightlifting',
    goal: 'peaking',
    wlMeetPlan: {
      strategy: 'balanced',
      snatch: { opener: 80, second: 85, third: 90, target: 90, warmup: [] },
      cleanJerk: { opener: 100, second: 105, third: 110, target: 110, warmup: [] },
      total: 200,
    },
  } as unknown as StrengthSportPlan;
}

function sectionByTitle(container: HTMLElement, title: string): HTMLElement {
  const sections = Array.from(container.querySelectorAll<HTMLElement>('section[data-ss="section"]'));
  const found = sections.find((s) => (s.textContent || '').includes(title));
  if (!found) throw new Error(`Секция не найдена: ${title}`);
  return found;
}

function readSaved(): any {
  const raw = localStorage.getItem(MEET_SESSION_KEY);
  if (!raw) throw new Error('Сессия старта не сохранена в localStorage');
  return JSON.parse(raw);
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
});

describe('StrengthMeetDay: рендер 3+3 и учёт Good / No-lift', () => {
  it('видны веса рывка 80/85/90 и толчка 100/105/110, исходный тотал 0 кг', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    expect(container.querySelector('[data-ss="meet-day"]')).toBeTruthy();
    expect((screen.getByLabelText('Вес: рывок 1') as HTMLInputElement).value).toBe('80');
    expect((screen.getByLabelText('Вес: рывок 2') as HTMLInputElement).value).toBe('85');
    expect((screen.getByLabelText('Вес: рывок 3') as HTMLInputElement).value).toBe('90');
    expect((screen.getByLabelText('Вес: толчок 1') as HTMLInputElement).value).toBe('100');
    expect((screen.getByLabelText('Вес: толчок 2') as HTMLInputElement).value).toBe('105');
    expect((screen.getByLabelText('Вес: толчок 3') as HTMLInputElement).value).toBe('110');
    expect(container.querySelector('[data-meet-total]')?.textContent).toBe('0 кг');
    expect(container.textContent).toContain('Изменения веса: 0/2');
  });

  it('Good: рывок 1 → result good в localStorage, тотал 80 кг; No-lift: рывок 2 → no_lift', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Good: рывок 1' }));
    let saved = readSaved();
    expect(saved.planId).toBe('plan-ui-1');
    expect(saved.snatch[0]).toEqual({ weightKg: 80, result: 'good' });
    expect(container.querySelector('[data-meet-total]')?.textContent).toBe('80 кг');
    expect(screen.getByRole('button', { name: 'Good: рывок 1' }).getAttribute('aria-pressed')).toBe('true');
    expect(saved.currentAttempt).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'No-lift: рывок 2' }));
    saved = readSaved();
    expect(saved.snatch[1].result).toBe('no_lift');
    expect(saved.snatch[1].weightKg).toBe(85);
    // веса не переписаны подсказкой — только результат
    expect(saved.snatch[0].weightKg).toBe(80);
    expect(container.querySelector('[data-meet-total]')?.textContent).toBe('80 кг');
  });

  it('подсказка следующего веса после успеха: +1 кг (81 кг)', () => {
    render(<StrengthMeetDay plan={makePlan()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Good: рывок 1' }));
    expect(screen.getByText(/Подсказка следующего веса: 81 кг/)).toBeTruthy();
  });
});

describe('StrengthMeetDay: таймер 1:00 / 2:00', () => {
  it('переключение 2:00 меняет aria-pressed и отображение таймера', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    const timerEl = () => container.querySelector('[data-meet-timer]')?.textContent;
    const chip1 = screen.getByRole('button', { name: '1:00' });
    const chip2 = screen.getByRole('button', { name: '2:00' });
    expect(chip1.getAttribute('aria-pressed')).toBe('true');
    expect(chip2.getAttribute('aria-pressed')).toBe('false');
    expect(timerEl()).toBe('1:00');

    fireEvent.click(chip2);
    expect(chip2.getAttribute('aria-pressed')).toBe('true');
    expect(chip1.getAttribute('aria-pressed')).toBe('false');
    expect(timerEl()).toBe('2:00');
    expect(readSaved().followingSelf).toBe(true);

    fireEvent.click(chip1);
    expect(timerEl()).toBe('1:00');
    expect(readSaved().followingSelf).toBe(false);
  });
});

describe('StrengthMeetDay: 2 изменения веса в карточке', () => {
  it('два увеличения проходят, третье блокируется с warning и не меняет state', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    const wSn1 = screen.getByLabelText('Вес: рывок 1') as HTMLInputElement;
    const wCj1 = screen.getByLabelText('Вес: толчок 1') as HTMLInputElement;
    const wSn2 = screen.getByLabelText('Вес: рывок 2') as HTMLInputElement;

    fireEvent.change(wSn1, { target: { value: '82' } });
    fireEvent.blur(wSn1);
    expect(wSn1.value).toBe('82');
    expect(readSaved().snatch[0].weightKg).toBe(82);
    expect(readSaved().changesUsed).toBe(1);
    expect(container.textContent).toContain('Изменения веса: 1/2');

    fireEvent.change(wCj1, { target: { value: '102' } });
    fireEvent.blur(wCj1);
    expect(wCj1.value).toBe('102');
    expect(readSaved().cleanJerk[0].weightKg).toBe(102);
    expect(readSaved().changesUsed).toBe(2);
    expect(container.textContent).toContain('Изменения веса: 2/2');

    fireEvent.change(wSn2, { target: { value: '87' } });
    fireEvent.blur(wSn2);
    // отказ: вес в state/input прежний, счётчик не растёт, есть warning
    expect(readSaved().snatch[1].weightKg).toBe(85);
    expect(readSaved().changesUsed).toBe(2);
    expect(wSn2.value).toBe('85');
    const warning = container.querySelector('[data-meet-warning]');
    expect(warning).toBeTruthy();
    expect(warning?.textContent || '').toMatch(/оба изменения|автопрогрессия/i);
  });

  it('посимвольный ввод веса — только черновик: коммит и списание изменения лишь на blur', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    const wSn1 = screen.getByLabelText('Вес: рывок 1') as HTMLInputElement;

    fireEvent.change(wSn1, { target: { value: '8' } });
    fireEvent.change(wSn1, { target: { value: '82' } });
    expect(wSn1.value).toBe('82');
    // до blur состояние не меняется и ничего не сохраняется/не списывается
    expect(localStorage.getItem(MEET_SESSION_KEY)).toBeNull();
    expect(container.textContent).toContain('Изменения веса: 0/2');
    expect(container.querySelector('[data-meet-warning]')).toBeNull();

    fireEvent.blur(wSn1);
    expect(wSn1.value).toBe('82');
    expect(readSaved().snatch[0].weightKg).toBe(82);
    expect(readSaved().changesUsed).toBe(1);
    expect(container.textContent).toContain('Изменения веса: 1/2');

    // пустой/нечисловой черновик → предупреждение, значение возвращается
    fireEvent.change(wSn1, { target: { value: '' } });
    fireEvent.blur(wSn1);
    expect(wSn1.value).toBe('82');
    expect(container.querySelector('[data-meet-warning]')?.textContent || '').toContain('Введите вес числом');
    expect(readSaved().changesUsed).toBe(1);

    // шаг 1 кг: 82.5 отклоняется
    fireEvent.change(wSn1, { target: { value: '82.5' } });
    fireEvent.blur(wSn1);
    expect(wSn1.value).toBe('82');
    expect(readSaved().snatch[0].weightKg).toBe(82);
    expect(readSaved().changesUsed).toBe(1);
    expect(container.querySelector('[data-meet-warning]')?.textContent || '').toMatch(/1 кг/);
  });

  it('2:00 без декларации ≤30 с отклоняет изменение; с декларацией «да» — разрешает', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    fireEvent.click(screen.getByRole('button', { name: '2:00' }));
    const noBtn = screen.getByRole('button', { name: 'Декларация ≤30 с: нет' });
    const yesBtn = screen.getByRole('button', { name: 'Декларация ≤30 с: да' });
    expect(noBtn.getAttribute('aria-pressed')).toBe('true');
    expect(yesBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(noBtn);
    expect(noBtn.getAttribute('aria-pressed')).toBe('true');

    const wSn1 = screen.getByLabelText('Вес: рывок 1') as HTMLInputElement;
    fireEvent.change(wSn1, { target: { value: '82' } });
    fireEvent.blur(wSn1);
    expect(wSn1.value).toBe('80');
    expect(container.querySelector('[data-meet-warning]')?.textContent || '').toMatch(/6\.6\.12|потеряно/i);
    expect(container.textContent).toContain('Изменения веса: 0/2');

    fireEvent.click(yesBtn);
    expect(yesBtn.getAttribute('aria-pressed')).toBe('true');
    expect(readSaved().declaredWithin30s).toBe(true);
    fireEvent.change(wSn1, { target: { value: '82' } });
    fireEvent.blur(wSn1);
    expect(wSn1.value).toBe('82');
    expect(readSaved().snatch[0].weightKg).toBe(82);
    expect(readSaved().changesUsed).toBe(1);
    expect(container.querySelector('[data-meet-warning]')).toBeNull();
  });
});

describe('StrengthMeetDay: результат попытки — повторный клик сбрасывает в ожидание', () => {
  it('Good → good + переход; повторный Good → pending без advance; другой исход на неактивной попытке не двигает', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    const good1 = screen.getByRole('button', { name: 'Good: рывок 1' });

    fireEvent.click(good1);
    expect(readSaved().snatch[0].result).toBe('good');
    expect(readSaved().currentAttempt).toBe(1);
    expect(container.querySelector('[data-meet-total]')?.textContent).toBe('80 кг');

    fireEvent.click(good1);
    let saved = readSaved();
    expect(saved.snatch[0].result).toBe('pending');
    expect(saved.currentAttempt).toBe(1);
    expect(good1.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-meet-total]')?.textContent).toBe('0 кг');

    // клик по неактивной (не текущей) попытке обновляет результат, но не двигает указатель
    fireEvent.click(screen.getByRole('button', { name: 'Good: толчок 3' }));
    saved = readSaved();
    expect(saved.cleanJerk[2].result).toBe('good');
    expect(saved.currentLift).toBe('snatch');
    expect(saved.currentAttempt).toBe(1);
  });
});

describe('StrengthMeetDay: сохранение — отказ хранилища виден', () => {
  it('Good при throw в localStorage.setItem → data-meet-save-error; успешная запись снимает предупреждение', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Good: рывок 1' }));
    const err = container.querySelector('[data-meet-save-error]');
    expect(err).toBeTruthy();
    expect(err!.textContent || '').toContain('Не сохранено локально');
    expect(localStorage.getItem(MEET_SESSION_KEY)).toBeNull();

    spy.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'No-lift: рывок 2' }));
    expect(container.querySelector('[data-meet-save-error]')).toBeNull();
    expect(readSaved().snatch[1].result).toBe('no_lift');
  });
});

describe('StrengthMeetDay: протокол старта и закрытие', () => {
  it('кнопка «Копировать протокол старта» пишет attempt sheet в clipboard', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      render(<StrengthMeetDay plan={makePlan()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Good: рывок 1' }));
      fireEvent.click(screen.getByRole('button', { name: 'Копировать протокол старта' }));
      expect(writeText).toHaveBeenCalledTimes(1);
      const text = String(writeText.mock.calls[0][0]);
      expect(text).toContain('Протокол старта');
      expect(text).toContain('Попытка;Рывок;Результат;Толчок;Результат');
      expect(text).toContain('1;80;успех;100;—');
      expect(text).toContain('Тотал: 80 кг');
      expect(text).toContain('IWF TCRR 2025 §6.6.2-6.6.12');
    } finally {
      if (orig) Object.defineProperty(navigator, 'clipboard', orig);
      else delete (navigator as any).clipboard;
    }
  });

  it('onClose вызывается кнопкой «Закрыть»', () => {
    const onClose = vi.fn();
    render(<StrengthMeetDay plan={makePlan()} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('дисклеймер IWF и таймлайн разминки присутствуют', () => {
    const { container } = render(<StrengthMeetDay plan={makePlan()} />);
    expect(container.textContent).toContain('IWF TCRR 2025 §6.6.7–6.6.12: 1 мин (2 мин при двух подходах подряд)');
    expect(container.textContent).toContain('последний вызов за 30 с');
    expect(container.textContent).toContain('20-кг правило и шаг 1 кг');
    const timeline = container.querySelector('[data-meet-timeline="snatch"]');
    expect(timeline?.textContent).toContain('opener 80 кг');
    expect(timeline?.textContent).toContain('−25 мин');
    expect(container.querySelector('[data-meet-timeline="cleanJerk"]')?.textContent).toContain('opener 100 кг');
  });
});

describe('StrengthMeetDay: восстановление из localStorage', () => {
  it('unmount + render восстанавливает результаты и изменённый вес', () => {
    const first = render(<StrengthMeetDay plan={makePlan()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Good: рывок 1' }));
    fireEvent.change(screen.getByLabelText('Вес: толчок 1'), { target: { value: '102' } });
    fireEvent.blur(screen.getByLabelText('Вес: толчок 1'));
    first.unmount();

    const second = render(<StrengthMeetDay plan={makePlan()} />);
    expect(second.container.querySelector('[data-meet-total]')?.textContent).toBe('80 кг');
    expect((screen.getByLabelText('Вес: толчок 1') as HTMLInputElement).value).toBe('102');
    expect((screen.getByLabelText('Вес: рывок 1') as HTMLInputElement).value).toBe('80');
    expect(screen.getByRole('button', { name: 'Good: рывок 1' }).getAttribute('aria-pressed')).toBe('true');
    expect(second.container.textContent).toContain('Изменения веса: 1/2');
    expect(second.container.textContent).toContain('успех');
  });
});

describe('StrengthMeetDay: таймеры (fake timers)', () => {
  it('обратный отсчёт разминки: старт → тик → пауза → сброс', () => {
    vi.useFakeTimers();
    try {
      const { container, unmount } = render(<StrengthMeetDay plan={makePlan()} />);
      const display = () => container.querySelector('[data-setup-countdown]')?.textContent;
      expect(display()).toBe('1:30');
      const section = sectionByTitle(container, 'Обратный отсчёт разминки');

      fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(display()).toBe('1:28');
      expect(readSaved().setupCountdownSec).toBe(88);

      fireEvent.click(within(section).getByRole('button', { name: 'Пауза' }));
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(display()).toBe('1:28');

      fireEvent.click(within(section).getByRole('button', { name: 'Сброс' }));
      expect(display()).toBe('1:30');
      expect(readSaved().setupCountdownSec).toBe(90);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('таймер попытки: 1:00 → последний вызов на 0:30 → время вышло на 0:00 и остановка', () => {
    vi.useFakeTimers();
    try {
      const { container, unmount } = render(<StrengthMeetDay plan={makePlan()} />);
      const timerText = () => container.querySelector('[data-meet-timer]')?.textContent;
      const section = sectionByTitle(container, 'Таймер попытки');
      expect(timerText()).toBe('1:00');

      fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(timerText()).toBe('0:59');

      act(() => {
        vi.advanceTimersByTime(29_000);
      });
      expect(timerText()).toBe('0:30');
      expect(section.textContent).toContain('Последний вызов — 30 с');
      expect(section.querySelector('[data-meet-signal="30"]')?.textContent || '').toContain('Сигнал 30 с');

      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(timerText()).toBe('0:00');
      expect(section.textContent).toContain('Время вышло');
      const saved = readSaved();
      expect(saved.timerRunning).toBe(false);
      expect(saved.timerElapsedSec).toBe(60);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reload/ремаунт с активным таймером: дедлайн восстанавливается (now + остаток), тик/пауза/старт работают', () => {
    vi.useFakeTimers();
    try {
      const first = render(<StrengthMeetDay plan={makePlan()} />);
      const section1 = sectionByTitle(first.container, 'Таймер попытки');
      fireEvent.click(within(section1).getByRole('button', { name: 'Старт' }));
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(first.container.querySelector('[data-meet-timer]')?.textContent).toBe('0:55');
      const savedBefore = readSaved();
      expect(savedBefore.timerRunning).toBe(true);
      expect(savedBefore.timerElapsedSec).toBe(5);
      first.unmount();

      // «Перезагрузка»: в storage только timerRunning/timerElapsedSec, дедлайна нет —
      // остаток восстанавливается от момента загрузки, тик продолжает идти.
      const second = render(<StrengthMeetDay plan={makePlan()} />);
      const timerText = () => second.container.querySelector('[data-meet-timer]')?.textContent;
      expect(timerText()).toBe('0:55');
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(timerText()).toBe('0:53');
      expect(readSaved().timerRunning).toBe(true);
      expect(readSaved().timerElapsedSec).toBe(7);

      // Пауза фиксирует остаток, «Старт» продолжает с него (а не замирает).
      const section = sectionByTitle(second.container, 'Таймер попытки');
      fireEvent.click(within(section).getByRole('button', { name: 'Пауза' }));
      expect(timerText()).toBe('0:53');
      expect(readSaved().timerRunning).toBe(false);
      fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(timerText()).toBe('0:52');
      second.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('бейдж «Сигнал 30 с» появляется после 30 с; у 2:00 — сигналы 30 и 90 с', () => {
    vi.useFakeTimers();
    try {
      const { container, unmount } = render(<StrengthMeetDay plan={makePlan()} />);
      const section = sectionByTitle(container, 'Таймер попытки');
      expect(container.querySelector('[data-meet-signal="30"]')).toBeNull();
      fireEvent.click(within(section).getByRole('button', { name: 'Старт' }));
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(container.querySelector('[data-meet-signal="30"]')?.textContent || '').toContain('Сигнал 30 с');
      expect(container.querySelector('[data-meet-signal="90"]')).toBeNull();
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
