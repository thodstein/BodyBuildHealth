/**
 * ta-reminders-calendar-ui-2026-12.test.tsx — P2 UI: карточка напоминаний
 * (StrengthRemindersCard) и офлайн-календарь плана (StrengthCalendarCard).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import React from 'react';
import type { StrengthSportPlan } from '../../../../engines/strength-sport/strength-sport.types';
import { buildStrengthSportPlan } from '../../../../engines/strength-sport/strength-sport-builder.engine';
import {
  SS_REMINDER_IDS_KEY,
  buildSSReminderPlan,
  type SSSyncRemindersResult,
} from '../../../../engines/strength-sport/strength-sport-reminders.engine';
import { StrengthRemindersCard } from '../StrengthRemindersCard';
import { StrengthCalendarCard } from '../StrengthCalendarCard';
import { resetAppPlatformCache } from '../../../../core/app-platform';
import { setLocale } from '../../../../data/interactions-labels';

function makePlan(mode: 'weightlifting' | 'strongman' = 'weightlifting'): StrengthSportPlan {
  return buildStrengthSportPlan({
    mode,
    goal: 'strength',
    level: 'intermediate',
    weeks: 2,
    daysPerWeek: 3,
    startDate: '2027-01-04',
    competitionDate: '2027-01-20',
    workMax: { snatch: 80, cleanJerk: 100, backSquat: 140, deadlift: 180 },
  } as any);
}

function openCard(container: HTMLElement): HTMLButtonElement {
  const head = container.querySelector('button.ss-sec-head') as HTMLButtonElement | null;
  expect(head).toBeTruthy();
  if (head!.getAttribute('aria-expanded') !== 'true') fireEvent.click(head!);
  return head!;
}

beforeEach(() => {
  // Фиксируем только Date (таймеры/testing-library остаются настоящими).
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-01T00:00:00'));
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('StrengthRemindersCard', () => {
  it('открывается по клику и показывает ближайшие напоминания (дата/title/badge)', () => {
    const plan = makePlan('weightlifting');
    const planned = buildSSReminderPlan(plan);
    expect(planned.length).toBeGreaterThan(0);

    const { container } = render(<StrengthRemindersCard plan={plan} />);
    expect(container.querySelector('[data-ss="reminders-card"]')).toBeTruthy();
    expect(container.textContent).toContain(`${planned.length} напоминаний`);

    const head = openCard(container);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(container.textContent).toContain(planned[0].dateISO);
    expect(container.textContent).toContain(planned[0].title);
    expect(container.querySelectorAll('[data-reminder-id]').length).toBe(Math.min(8, planned.length));
    expect(container.textContent).toContain('APK');
    expect(container.textContent).toContain('условное');

    const enable = screen.getByRole('button', { name: 'Включить напоминания' }) as HTMLButtonElement;
    expect(enable.disabled).toBe(false);
    expect(enable.style.minHeight).toBe('44px');
    const disable = screen.getByRole('button', { name: 'Выключить' }) as HTMLButtonElement;
    expect(disable.style.minHeight).toBe('44px');
  });

  it('«Включить напоминания» вызывает syncImpl и показывает «Запланировано: 3»', async () => {
    const plan = makePlan('weightlifting');
    const reminders = buildSSReminderPlan(plan);
    const syncImpl = vi.fn(async (_plan: StrengthSportPlan): Promise<SSSyncRemindersResult> => ({
      status: 'scheduled',
      scheduled: 3,
      ids: [1, 2, 3],
      note: 'ok',
      reminders,
    }));

    const { container } = render(<StrengthRemindersCard plan={plan} syncImpl={syncImpl as any} />);
    openCard(container);
    const btn = screen.getByRole('button', { name: 'Включить напоминания' }) as HTMLButtonElement;
    await act(async () => {
      fireEvent.click(btn);
    });
    await waitFor(() => expect(container.querySelector('[data-reminders-status]')).toBeTruthy());

    expect(syncImpl).toHaveBeenCalledTimes(1);
    expect(syncImpl.mock.calls[0][0]).toBe(plan);
    const statusEl = container.querySelector('[data-reminders-status]') as HTMLElement;
    expect(statusEl.getAttribute('data-reminders-status')).toBe('scheduled');
    expect(statusEl.textContent).toContain('Запланировано: 3');
  });

  it('denied → текст про разрешение на уведомления', async () => {
    const plan = makePlan('weightlifting');
    const syncImpl = vi.fn(async (): Promise<SSSyncRemindersResult> => ({
      status: 'denied',
      scheduled: 0,
      ids: [],
      note: 'Разрешение на уведомления не выдано — включите в настройках',
      reminders: buildSSReminderPlan(plan),
    }));

    const { container } = render(<StrengthRemindersCard plan={plan} syncImpl={syncImpl as any} />);
    openCard(container);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Включить напоминания' }));
    });
    await waitFor(() => expect(container.querySelector('[data-reminders-status="denied"]')).toBeTruthy());
    const statusEl = container.querySelector('[data-reminders-status]') as HTMLElement;
    expect(statusEl.textContent).toMatch(/Разрешение/);
  });

  it('без plan — кнопка disabled и пустое сообщение', () => {
    const { container } = render(<StrengthRemindersCard plan={null} />);
    openCard(container);
    const btn = screen.getByRole('button', { name: 'Включить напоминания' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(container.querySelector('[data-reminders-empty]')).toBeTruthy();
    expect(container.textContent).toContain('Нет будущих напоминаний');
  });

  it('«Выключить» отменяет tracked ids и очищает ключ', async () => {
    const plan = makePlan('weightlifting');
    localStorage.setItem(SS_REMINDER_IDS_KEY, JSON.stringify([640_000, 640_001]));
    const { container } = render(<StrengthRemindersCard plan={plan} />);
    openCard(container);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Выключить' }));
    });
    await waitFor(() => expect(container.querySelector('[data-reminders-cancel]')).toBeTruthy());
    expect(container.querySelector('[data-reminders-cancel]')!.textContent).toContain('Отменено: 2');
    expect(localStorage.getItem(SS_REMINDER_IDS_KEY)).toBeNull();
  });
});

describe('StrengthRemindersCard на Windows desktop', () => {
  beforeEach(() => {
    (window as unknown as { heDesktop?: { isDesktop: boolean } }).heDesktop = { isDesktop: true };
    resetAppPlatformCache();
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as { heDesktop?: unknown }).heDesktop;
    resetAppPlatformCache();
    act(() => setLocale('ru'));
  });

  it('RU: Windows-копирайт про фоновые уведомления, без APK/превью', () => {
    const plan = makePlan('weightlifting');
    const { container } = render(<StrengthRemindersCard plan={plan} />);
    openCard(container);
    expect(container.textContent).toContain(
      'Локальные уведомления Windows (приходят в фоне, в т.ч. при закрытом приложении)',
    );
    expect(container.textContent).not.toContain('APK');
    expect(container.textContent).not.toContain('превью');
  });

  it('EN: On Windows — background notifications, без APK/schedule preview', () => {
    setLocale('en');
    const plan = makePlan('weightlifting');
    const { container } = render(<StrengthRemindersCard plan={plan} />);
    openCard(container);
    expect(container.textContent).toContain('On Windows — background notifications (also when the app is closed)');
    expect(container.textContent).not.toContain('APK');
    expect(container.textContent).not.toContain('schedule preview');
  });
});

describe('StrengthCalendarCard', () => {
  it('открывается, показывает недели, все сессии с датами ISO и Badge «Старт»', () => {
    const plan = makePlan('weightlifting');
    const total = plan.weeksData.reduce((a, wk) => a + wk.sessions.length, 0);
    expect(total).toBeGreaterThan(0);

    const { container } = render(<StrengthCalendarCard plan={plan} />);
    expect(container.querySelector('[data-ss="calendar-card"]')).toBeTruthy();
    expect(container.textContent).toContain(`${plan.weeksData.length} нед · ${total} сессий`);
    // lazyBody: свёрнутая карточка не монтирует тело (недели/кнопка .ics) до раскрытия.
    expect(container.querySelector('[data-calendar-week]')).toBeNull();
    expect(container.querySelector('[data-ss="calendar-ics"]')).toBeNull();

    openCard(container);
    expect(container.querySelector('[data-ss="calendar-ics"]')).toBeTruthy();
    expect(container.textContent).toContain('Неделя 1');
    expect(container.textContent).toContain('Неделя 2');

    const sessionEls = Array.from(container.querySelectorAll('[data-calendar-session]'));
    expect(sessionEls.length).toBe(total);
    const texts = sessionEls.map((el) => el.textContent || '');
    expect(texts.every((t) => /\d{4}-\d{2}-\d{2} · .+ · .+ · \d+ упр\./.test(t))).toBe(true);
    expect(texts[0]).toContain('2027-01-04');
    expect(texts[0].split(' · ').length).toBe(4);

    // competitionDate 2027-01-20 → Badge «Старт» виден в карточке
    expect(screen.getAllByText('Старт').length).toBeGreaterThanOrEqual(1);

    const icsBtn = container.querySelector('[data-ss="calendar-ics"]') as HTMLButtonElement;
    expect(icsBtn).toBeTruthy();
    expect(icsBtn.textContent).toContain('Скачать .ics');
    expect(icsBtn.style.minHeight).toBe('44px');
  });

  it('кнопка .ics вызывает onExportIcs и показывает статус', async () => {
    const plan = makePlan('weightlifting');
    const onExportIcs = vi.fn();
    const { container } = render(<StrengthCalendarCard plan={plan} onExportIcs={onExportIcs} />);
    openCard(container);
    const btn = container.querySelector('[data-ss="calendar-ics"]') as HTMLButtonElement;
    fireEvent.click(btn);
    expect(onExportIcs).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      const status = container.querySelector('[data-calendar-ics-status]') as HTMLElement | null;
      expect(status).toBeTruthy();
      expect(status!.textContent).toContain('.ics');
      expect(status!.textContent).not.toContain('⚠');
      expect(status!.getAttribute('role')).toBe('status');
      expect(status!.getAttribute('aria-live')).toBe('polite');
    });
  });

  it('без onExportIcs скачивает .ics через downloadStrengthIcs и не падает', async () => {
    const create = vi.fn().mockReturnValue('blob:ics');
    const revoke = vi.fn();
    const clickSpy = vi.fn();
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = create as any;
    URL.revokeObjectURL = revoke as any;
    HTMLAnchorElement.prototype.click = clickSpy as any;
    try {
      const plan = makePlan('weightlifting');
      const { container } = render(<StrengthCalendarCard plan={plan} />);
      openCard(container);
      fireEvent.click(container.querySelector('[data-ss="calendar-ics"]') as HTMLButtonElement);
      await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
      const blob = create.mock.calls[0][0] as Blob;
      expect(blob.type).toContain('text/calendar');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(container.querySelector('[data-calendar-ics-status]')!.textContent).not.toContain('⚠'),
      );
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });

  it('ошибка onExportIcs → сообщение «⚠ .ics не сформирован»', async () => {
    const plan = makePlan('weightlifting');
    const onExportIcs = vi.fn(() => {
      throw new Error('boom');
    });
    const { container } = render(<StrengthCalendarCard plan={plan} onExportIcs={onExportIcs} />);
    openCard(container);
    fireEvent.click(container.querySelector('[data-ss="calendar-ics"]') as HTMLButtonElement);
    await waitFor(() => {
      const status = container.querySelector('[data-calendar-ics-status]') as HTMLElement;
      expect(status.textContent).toContain('⚠ .ics не сформирован');
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
    });
  });

  it('без plan рендерит null', () => {
    const { container } = render(<StrengthCalendarCard plan={null} />);
    expect(container.innerHTML).toBe('');
    expect(container.querySelector('[data-ss="calendar-card"]')).toBeNull();
  });
});

describe('APK-контролы', () => {
  it('в обеих карточках нет <select> и checkbox', () => {
    const plan = makePlan('weightlifting');
    const { container } = render(
      <>
        <StrengthRemindersCard plan={plan} />
        <StrengthCalendarCard plan={plan} />
      </>,
    );
    openCard(container);
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });
});
