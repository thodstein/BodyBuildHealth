import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { localIsoDate } from '../../../../core/local-date';
import { POSTURE_REMINDER_KEY } from '../../../../engines/studios/posture-reminder';
import { PostureReminderCard, ProtocolLibrarySection, RehabPlanBlock } from '../StudioJointsExtras';

function storedPosture(): Record<string, unknown> {
  return JSON.parse(localStorage.getItem(POSTURE_REMINDER_KEY) || '{}');
}

describe('PostureReminderCard — карточка «сядь ровно» (D-15)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
  });

  it('переключатель, интервал и тихие часы пишутся в he_joints_posture_reminder_v1', () => {
    render(<PostureReminderCard />);
    const root = document.querySelector('[data-joints-posture]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.textContent).toContain('Осанка: напоминание «сядь ровно»');
    expect(root.querySelectorAll('select, input[type="checkbox"]').length).toBe(0);
    // дефолты
    const toggle = root.querySelector('[data-posture-toggle]') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect((root.querySelector('[data-posture-every="45"]') as HTMLButtonElement).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect((root.querySelector('[data-posture-quiet="start"]') as HTMLInputElement).value).toBe('22:00');
    expect((root.querySelector('[data-posture-quiet="end"]') as HTMLInputElement).value).toBe('08:00');

    // вкл/выкл
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(storedPosture()).toMatchObject({ enabled: true, everyMin: 45, quietStart: '22:00', quietEnd: '08:00' });

    // интервал
    fireEvent.click(root.querySelector('[data-posture-every="60"]') as HTMLButtonElement);
    expect((root.querySelector('[data-posture-every="60"]') as HTMLButtonElement).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect((root.querySelector('[data-posture-every="45"]') as HTMLButtonElement).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(storedPosture().everyMin).toBe(60);

    // тихие часы: валидные меняются, пустое значение игнорируется
    const start = root.querySelector('[data-posture-quiet="start"]') as HTMLInputElement;
    const end = root.querySelector('[data-posture-quiet="end"]') as HTMLInputElement;
    fireEvent.change(start, { target: { value: '21:30' } });
    fireEvent.change(end, { target: { value: '07:00' } });
    expect(storedPosture()).toMatchObject({ quietStart: '21:30', quietEnd: '07:00' });
    fireEvent.change(start, { target: { value: '' } });
    expect(storedPosture().quietStart).toBe('21:30');

    // выключение
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(storedPosture().enabled).toBe(false);
  });

  it('«Проверить сейчас» показывает баннер с микро-паузой; «Отложить» и «Понятно» работают', () => {
    render(<PostureReminderCard />);
    const root = document.querySelector('[data-joints-posture]') as HTMLElement;
    expect(root.querySelector('[data-posture-banner]')).toBeNull();

    fireEvent.click(root.querySelector('[data-posture-check]') as HTMLButtonElement);
    const banner = root.querySelector('[data-posture-banner]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('сведи лопатки');
    expect(banner.textContent).toContain('10 медленных повторов');
    expect(within(banner).getByRole('button', { name: 'Понятно' })).toBeTruthy();
    const snoozeBtn = within(banner).getByRole('button', { name: 'Отложить на 10 мин' });
    const afterCheck = storedPosture();
    expect(typeof afterCheck.lastShownAt).toBe('number');
    expect(afterCheck.snoozedUntil).toBeUndefined();

    // «Отложить на 10 мин»
    fireEvent.click(snoozeBtn);
    expect(root.querySelector('[data-posture-banner]')).toBeNull();
    const afterSnooze = storedPosture();
    const snoozeDelay = (afterSnooze.snoozedUntil as number) - (afterSnooze.lastShownAt as number);
    expect(snoozeDelay).toBeGreaterThanOrEqual(10 * 60_000);
    expect(snoozeDelay).toBeLessThan(10 * 60_000 + 5_000);
    expect(root.textContent).toContain('Отложено на 10 мин');

    // повторная проверка и «Понятно» — отсрочка снимается
    fireEvent.click(root.querySelector('[data-posture-check]') as HTMLButtonElement);
    const banner2 = root.querySelector('[data-posture-banner]') as HTMLElement;
    expect(banner2).not.toBeNull();
    expect(banner2.querySelector('[data-posture-banner]')).toBeNull();
    expect(within(banner2).getByRole('button', { name: 'Понятно' })).toBeTruthy();
    fireEvent.click(within(banner2).getByRole('button', { name: 'Понятно' }));
    expect(root.querySelector('[data-posture-banner]')).toBeNull();
    expect(storedPosture().snoozedUntil).toBeUndefined();
    expect(root.textContent).toContain('Принято');
  });

  it('битое хранилище не ломает карточку — открывается с дефолтами', () => {
    localStorage.setItem(POSTURE_REMINDER_KEY, '{{{');
    render(<PostureReminderCard />);
    const root = document.querySelector('[data-joints-posture]') as HTMLElement;
    expect((root.querySelector('[data-posture-toggle]') as HTMLButtonElement).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect((root.querySelector('[data-posture-every="45"]') as HTMLButtonElement).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });
});

describe('PostureReminderCard — таймер и тихие часы (jsdom, fake timers)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 10, 12, 0, 0));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  function enable(over: Record<string, unknown> = {}): void {
    localStorage.setItem(
      POSTURE_REMINDER_KEY,
      JSON.stringify({ enabled: true, everyMin: 45, quietStart: '22:00', quietEnd: '08:00', ...over }),
    );
  }

  it('setInterval раз в 30 с проверяет shouldShowPostureReminder; интервал everyMin соблюдается', () => {
    enable();
    render(<PostureReminderCard />);
    expect(document.querySelector('[data-posture-banner]')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(document.querySelector('[data-posture-banner]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Понятно' }));
    expect(document.querySelector('[data-posture-banner]')).toBeNull();
    // через 44 минуты интервал ещё не прошёл
    act(() => {
      vi.advanceTimersByTime(44 * 60_000);
    });
    expect(document.querySelector('[data-posture-banner]')).toBeNull();
    // через 45 минут — снова пора
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(document.querySelector('[data-posture-banner]')).not.toBeNull();
  });

  it('тихие часы блокируют автопоказ, после их окончания баннер появляется', () => {
    vi.setSystemTime(new Date(2027, 0, 10, 12, 0, 0));
    enable({ quietStart: '12:00', quietEnd: '13:00' });
    render(<PostureReminderCard />);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(document.querySelector('[data-posture-banner]')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(60 * 60_000);
    });
    expect(document.querySelector('[data-posture-banner]')).not.toBeNull();
  });

  it('свёрнутая вкладка (visibilityState hidden) не показывает баннер', () => {
    enable();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    render(<PostureReminderCard />);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(document.querySelector('[data-posture-banner]')).toBeNull();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(document.querySelector('[data-posture-banner]')).not.toBeNull();
  });

  it('отсрочка на 10 минут срабатывает ровно через 10 минут', () => {
    enable();
    render(<PostureReminderCard />);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отложить на 10 мин' }));
    expect(document.querySelector('[data-posture-banner]')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(9 * 60_000);
    });
    expect(document.querySelector('[data-posture-banner]')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(document.querySelector('[data-posture-banner]')).not.toBeNull();
  });

  it('выключенное напоминание не запускает таймер; unmount очищает интервал', () => {
    const { unmount } = render(<PostureReminderCard />);
    expect(vi.getTimerCount()).toBe(0);
    unmount();
    enable();
    const second = render(<PostureReminderCard />);
    expect(vi.getTimerCount()).toBe(1);
    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('RehabPlanBlock — 4-недельный шаблон ЛФК (D-15)', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('конструктор: уровень/область/дата → 4 недели, прогрессия, отдых, дисклеймер', () => {
    render(<RehabPlanBlock />);
    const root = document.querySelector('[data-rehab-plan]') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.textContent).toContain('ЛФК: 4 недели');
    expect(root.querySelectorAll('select, input[type="checkbox"]').length).toBe(0);
    const dateInput = root.querySelector('[data-rehab-start]') as HTMLInputElement;
    expect(dateInput.value).toBe(localIsoDate());
    expect(root.querySelector('[data-rehab-week-btn]')).toBeNull();

    fireEvent.click(root.querySelector('[data-rehab-level="standard"]') as HTMLButtonElement);
    fireEvent.click(root.querySelector('[data-rehab-region="knee"]') as HTMLButtonElement);
    expect(
      (root.querySelector('[data-rehab-level="standard"]') as HTMLButtonElement).getAttribute('aria-pressed'),
    ).toBe('true');
    expect((root.querySelector('[data-rehab-region="knee"]') as HTMLButtonElement).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.change(dateInput, { target: { value: '2027-01-04' } });
    fireEvent.click(root.querySelector('[data-rehab-build]') as HTMLButtonElement);

    // 4 недели
    const weekBtns = Array.from(root.querySelectorAll('[data-rehab-week-btn]')) as HTMLButtonElement[];
    expect(weekBtns.map((b) => b.textContent)).toEqual(['Неделя 1', 'Неделя 2', 'Неделя 3', 'Неделя 4']);
    const period = root.querySelector('.tstudio-joints-rehab-period')?.textContent || '';
    expect(period).toContain('04.01.2027');
    expect(period).toContain('31.01.2027');
    expect(root.textContent).toContain('ЛФК на 4 недели · Колено · Стандартный');

    // неделя 1: 7 дней, 3 тренировки и 4 дня отдыха, прогрессия week1
    const panel1 = root.querySelector('[data-rehab-week="1"]') as HTMLElement;
    expect(panel1).not.toBeNull();
    expect(panel1.textContent).toContain('Освоение техники');
    expect(panel1.textContent).toContain('Изометрия разгибания колена');
    expect(panel1.textContent).toContain('2 × 10');
    expect(panel1.textContent).toContain('2 × 15 с');
    expect(panel1.querySelectorAll('.tstudio-joints-rehab-day')).toHaveLength(7);
    expect(panel1.querySelectorAll('.tstudio-joints-rehab-day[data-rest="true"]')).toHaveLength(4);
    expect(panel1.querySelectorAll('.tstudio-joints-rehab-day[data-rest="false"]')).toHaveLength(3);
    expect(panel1.textContent).toContain('05.01.2027');

    // неделя 4: объём выше, панель переключается
    const week4Btn = root.querySelector('[data-rehab-week-btn="4"]') as HTMLButtonElement;
    fireEvent.click(week4Btn);
    expect(week4Btn.getAttribute('aria-expanded')).toBe('true');
    expect((root.querySelector('[data-rehab-week-btn="1"]') as HTMLButtonElement).getAttribute('aria-expanded')).toBe(
      'false',
    );
    expect(root.querySelector('[data-rehab-week="1"]')).toBeNull();
    const panel4 = root.querySelector('[data-rehab-week="4"]') as HTMLElement;
    expect(panel4).not.toBeNull();
    expect(panel4.textContent).toContain('Закрепление привычки');
    expect(panel4.textContent).toContain('4 × 16');
    expect(panel4.textContent).toContain('4 × 21 с');
    expect(panel4.textContent).toContain('31.01.2027');

    // меры предосторожности и дисклеймер
    expect(root.textContent).toContain('При усилении боли прекратить и обратиться к врачу');
    expect(root.textContent).toContain('не диагноз');
  });

  it('«Скопировать текст» отдаёт текст плана в буфер обмена', async () => {
    const writes: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string) => {
          writes.push(text);
          return Promise.resolve();
        },
      },
      configurable: true,
    });
    render(<RehabPlanBlock />);
    const root = document.querySelector('[data-rehab-plan]') as HTMLElement;
    fireEvent.click(root.querySelector('[data-rehab-region="knee"]') as HTMLButtonElement);
    fireEvent.change(root.querySelector('[data-rehab-start]') as HTMLInputElement, {
      target: { value: '2027-01-04' },
    });
    fireEvent.click(root.querySelector('[data-rehab-build]') as HTMLButtonElement);
    fireEvent.click(root.querySelector('[data-rehab-copy]') as HTMLButtonElement);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toContain('ЛФК на 4 недели · Колено · Щадящий');
    expect(writes[0]).toContain('Период: 04.01.2027 — 31.01.2027');
    expect(writes[0]).toContain('Неделя 1 из 4');
    expect(writes[0]).toContain('Изометрия разгибания колена');
    expect(writes[0]).toContain('При усилении боли прекратить и обратиться к врачу.');
    await waitFor(() => expect(root.textContent).toContain('Текст плана скопирован'));
  });

  it('некорректная дата старта → ошибка, план не строится', () => {
    render(<RehabPlanBlock />);
    const root = document.querySelector('[data-rehab-plan]') as HTMLElement;
    fireEvent.click(root.querySelector('[data-rehab-build]') as HTMLButtonElement);
    expect(root.querySelector('[data-rehab-week-btn]')).not.toBeNull();
    fireEvent.change(root.querySelector('[data-rehab-start]') as HTMLInputElement, { target: { value: '' } });
    fireEvent.click(root.querySelector('[data-rehab-build]') as HTMLButtonElement);
    expect(screen.getByRole('alert').textContent).toContain('Укажите корректную дату старта');
    expect(root.querySelector('[data-rehab-week-btn]')).toBeNull();
  });
});

describe('ProtocolLibrarySection — монтирование новых блоков', () => {
  afterEach(() => {
    cleanup();
  });

  it('осанка, ЛФК и существующий плеер рутины смонтированы вместе', () => {
    localStorage.clear();
    render(<ProtocolLibrarySection joint="knee" />);
    expect(document.querySelector('[data-joints-posture]')).not.toBeNull();
    expect(document.querySelector('[data-rehab-plan]')).not.toBeNull();
    expect(document.querySelector('[data-joints-routine]')).not.toBeNull();
    expect(document.querySelector('[data-widget="routine-player"]')).not.toBeNull();
  });
});
