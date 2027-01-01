/**
 * sup-reminders.test.ts — напоминания дневника БАД:
 * чистое вычисление следующего срабатывания + персист настроек.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import React from 'react';
import { nextSupReminderDate, supReminderCountdown, SupportDiaryView } from '../SupportDiaryView';

describe('sup reminders math', () => {
  it('время впереди сегодня — срабатывание сегодня', () => {
    const now = new Date(2026, 8, 7, 10, 0, 0);
    const next = nextSupReminderDate('21:30', now);
    expect(next).not.toBeNull();
    expect(next!.getDate()).toBe(7);
    expect(next!.getHours()).toBe(21);
    expect(next!.getMinutes()).toBe(30);
  });

  it('время позади — срабатывание завтра', () => {
    const now = new Date(2026, 8, 7, 10, 0, 0);
    const next = nextSupReminderDate('08:00', now);
    expect(next).not.toBeNull();
    expect(next!.getDate()).toBe(8);
    expect(next!.getHours()).toBe(8);
  });

  it('ровно сейчас — тоже завтра (не в прошлом)', () => {
    const now = new Date(2026, 8, 7, 8, 0, 0);
    const next = nextSupReminderDate('08:00', now);
    expect(next!.getDate()).toBe(8);
  });

  it('мусор — null, а не NaN-дата', () => {
    expect(nextSupReminderDate('', new Date())).toBeNull();
    expect(nextSupReminderDate('99:99', new Date())).toBeNull();
    expect(nextSupReminderDate('8:00', new Date())).toBeNull();
  });

  it('обратный отсчёт: минуты / часы / завтра', () => {
    const now = new Date(2026, 8, 7, 10, 0, 0);
    expect(supReminderCountdown(new Date(2026, 8, 7, 10, 0, 10), now)).toBe('меньше чем через минуту');
    expect(supReminderCountdown(new Date(2026, 8, 7, 10, 25, 0), now)).toBe('через 25 мин');
    expect(supReminderCountdown(new Date(2026, 8, 7, 12, 15, 0), now)).toBe('через 2 ч 15 мин (сегодня в 12:15)');
    expect(supReminderCountdown(new Date(2026, 8, 8, 8, 0, 0), now)).toBe('через 22 ч (завтра в 08:00)');
  });
});

describe('sup reminders persist', () => {
  // Напоминания рендерятся только при активном плане — сидируем минимальный
  const seedPlan = () => {
    localStorage.setItem('he_support_plan_result', JSON.stringify(['test_mag']));
  };
  beforeEach(() => {
    try {
      localStorage.clear();
    } catch {}
    seedPlan();
  });
  afterEach(() => {
    cleanup();
    try {
      localStorage.clear();
    } catch {}
  });

  it('настройки восстанавливаются из стора', () => {
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '21:30', smartEnabled: false, smartTime: '08:00' }),
    );
    const { container } = render(<SupportDiaryView s={{}} />);
    const box = container.querySelector('[data-sup-reminder-toggle]') as HTMLButtonElement;
    expect(box.getAttribute('aria-checked'), 'restored enabled').toBe('true');
    expect(container.querySelector('input[type="checkbox"]'), 'native-hostile checkbox removed').toBeNull();
    const time = container.querySelector('input[type="time"]') as HTMLInputElement;
    expect(time.value, 'restored time').toBe('21:30');
  });

  it('смена времени пишется в стор', () => {
    const { container } = render(<SupportDiaryView s={{}} />);
    const box = container.querySelector('[data-sup-reminder-toggle]') as HTMLButtonElement;
    fireEvent.click(box);
    expect(box.getAttribute('aria-checked')).toBe('true');
    const time = container.querySelector('input[type="time"]') as HTMLInputElement;
    expect(time, 'time input after enable').not.toBeNull();
    fireEvent.change(time, { target: { value: '07:15' } });
    const stored = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(stored.time, 'persisted time').toBe('07:15');
    expect(stored.enabled, 'persisted enabled').toBe(true);
  });

  it('второе напоминание включается и выключается, настройка сохраняется', () => {
    const { container } = render(<SupportDiaryView s={{}} />);
    const smart = () => container.querySelector('[data-sup-smart-toggle]') as HTMLButtonElement;
    expect(smart().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(smart());
    expect(smart().getAttribute('aria-checked')).toBe('true');
    const times = container.querySelectorAll('input[type="time"]');
    expect(times.length).toBe(1);
    fireEvent.change(times[0], { target: { value: '14:20' } });
    let stored = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(stored.smartEnabled).toBe(true);
    expect(stored.smartTime).toBe('14:20');
    fireEvent.click(smart());
    expect(smart().getAttribute('aria-checked')).toBe('false');
    stored = JSON.parse(localStorage.getItem('he_sup_reminder_v1') || '{}');
    expect(stored.smartEnabled).toBe(false);
  });

  it('битый стор — дефолты, без падения', () => {
    localStorage.setItem('he_sup_reminder_v1', '{oops');
    const { container } = render(<SupportDiaryView s={{}} />);
    const box = container.querySelector('[data-sup-reminder-toggle]') as HTMLButtonElement;
    expect(box.getAttribute('aria-checked')).toBe('false');
  });

  it('без разрешения — честный статус вместо alert', () => {
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '21:30', smartEnabled: false, smartTime: '08:00' }),
    );
    const { container } = render(<SupportDiaryView s={{}} />);
    expect(container.textContent).toContain('Разрешите уведомления');
  });
});

describe('D-27: дневник БАД на Windows desktop — один канал (Планировщик)', () => {
  let desktopRecurring: ReturnType<typeof vi.fn>;
  let desktopCancel: ReturnType<typeof vi.fn>;
  let desktopNotify: ReturnType<typeof vi.fn>;
  const origNotification = (window as unknown as { Notification?: unknown }).Notification;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('he_support_plan_result', JSON.stringify(['test_mag']));
    desktopRecurring = vi.fn(async () => true);
    desktopCancel = vi.fn(async () => true);
    desktopNotify = vi.fn(async () => true);
    (window as unknown as { heDesktop?: unknown }).heDesktop = {
      isDesktop: true,
      scheduleRecurringNotification: desktopRecurring,
      cancelNotifications: desktopCancel,
      notify: desktopNotify,
    };
    const { resetAppPlatformCache } = await import('../../../../core/app-platform');
    resetAppPlatformCache();
  });

  afterEach(async () => {
    cleanup();
    delete (window as unknown as { heDesktop?: unknown }).heDesktop;
    if (origNotification === undefined) delete (window as unknown as { Notification?: unknown }).Notification;
    else (window as unknown as { Notification?: unknown }).Notification = origNotification;
    const { resetAppPlatformCache } = await import('../../../../core/app-platform');
    resetAppPlatformCache();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('desktop: ставит системные через планировщик; web-таймеры и разрешение браузера не включаются', async () => {
    const notifyCtor = vi.fn();
    const requestPermission = vi.fn(async () => 'granted');
    (window as unknown as { Notification?: unknown }).Notification = Object.assign(notifyCtor, {
      permission: 'granted',
      requestPermission,
    });
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '08:00', smartEnabled: false, smartTime: '08:00' }),
    );
    const { container } = render(<SupportDiaryView s={{}} />);

    await waitFor(() => expect(desktopRecurring).toHaveBeenCalled());
    expect(desktopCancel).toHaveBeenCalledWith([43000, 43001, 43002, 43003, 43004, 43005]);
    expect(desktopRecurring).toHaveBeenCalledWith(
      expect.objectContaining({ id: 43000, repeat: 'daily', hour: 8, minute: 0 }),
    );

    // Тексты — про Windows-планировщик, без web-обещаний «пока приложение открыто».
    await waitFor(() => expect(container.textContent).toContain('Windows'));
    expect(container.textContent).toContain('работают в фоне');
    expect(container.textContent).not.toContain('пока приложение открыто');
    expect(container.textContent).not.toContain('Разрешите уведомления');

    // Web-канал (new Notification / запрос разрешения браузера) выключен.
    expect(notifyCtor).not.toHaveBeenCalled();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('desktop: «Тест» шлёт системное уведомление через desktop-мост, а не new Notification', async () => {
    const notifyCtor = vi.fn();
    (window as unknown as { Notification?: unknown }).Notification = Object.assign(notifyCtor, {
      permission: 'granted',
      requestPermission: vi.fn(async () => 'granted'),
    });
    localStorage.setItem(
      'he_sup_reminder_v1',
      JSON.stringify({ enabled: true, time: '08:00', smartEnabled: false, smartTime: '08:00' }),
    );
    const { getByText } = render(<SupportDiaryView s={{}} />);
    fireEvent.click(getByText('Тест'));
    await waitFor(() => expect(desktopNotify).toHaveBeenCalledWith('BodyBuildHealth', 'Пора принять БАДы!'));
    expect(notifyCtor).not.toHaveBeenCalled();
  });
});
