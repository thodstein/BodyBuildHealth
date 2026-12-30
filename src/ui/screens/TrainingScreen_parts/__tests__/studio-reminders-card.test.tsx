import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../../../core/native-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/native-bridge')>();
  return {
    ...actual,
    scheduleLocalNotificationAt: vi.fn(),
    cancelLocalNotification: vi.fn(),
  };
});

import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../../core/native-bridge';
import { NOTIFY_PREFS_KEY } from '../../../../core/notifications';
import { localIsoDateOffset } from '../../../../core/local-date';
import { createBlank, saveUserProgram } from '../../../../engines/user-program/program-store';
import {
  STUDIO_REMINDER_IDS_KEY,
  STUDIO_REMINDERS_KEY,
  defaultStudioReminderPrefs,
} from '../../../../engines/studios/studio-reminders.engine';
import { StudioRemindersCard } from '../StudioRemindersCard';

const scheduleMock = vi.mocked(scheduleLocalNotificationAt);
const cancelMock = vi.mocked(cancelLocalNotification);

function seedQuiet(quietStart: string, quietEnd: string): void {
  localStorage.setItem(
    NOTIFY_PREFS_KEY,
    JSON.stringify({
      version: 1,
      notes: false,
      tasks: false,
      noteTime: '09:00',
      quietEnabled: true,
      quietStart,
      quietEnd,
    }),
  );
}

function savedPrefs(): Record<string, unknown> {
  return JSON.parse(localStorage.getItem(STUDIO_REMINDERS_KEY) || 'null') as Record<string, unknown>;
}

beforeEach(() => {
  localStorage.clear();
  scheduleMock.mockReset();
  cancelMock.mockReset();
  scheduleMock.mockResolvedValue(true);
  cancelMock.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('StudioRemindersCard — рендер и настройки', () => {
  it('Worksheet «Напоминания студий», тумблеры aria-pressed, дни недели, тихие часы выключены, без select/checkbox', () => {
    const { container } = render(<StudioRemindersCard />);
    expect(screen.getByText('Напоминания студий')).toBeInTheDocument();
    expect(container.textContent).toContain(
      'Недельный чек-ин, тренировка/отдых и пересдача анализов — с учётом тихих часов; локальные уведомления работают в APK/desktop',
    );
    for (const name of ['Недельный чек-ин', 'Тренировка', 'Отдых', 'Пересдача анализов']) {
      const btn = screen.getByRole('button', { name });
      expect(btn).toHaveAttribute('aria-pressed', 'false');
      expect(btn.textContent).toContain('Выкл');
    }
    const quietToggle = screen.getByRole('button', { name: 'Тихие часы' });
    expect(quietToggle).toHaveAttribute('aria-pressed', 'true');
    expect(quietToggle.textContent).toContain('Вкл');
    expect(container.textContent).toContain('Сейчас: выключены (Профиль → Настройки → Напоминания)');

    const wcDays = screen.getByRole('group', { name: 'День недели чек-ина' });
    expect(within(wcDays).getAllByRole('button')).toHaveLength(7);
    expect(within(wcDays).getByRole('button', { name: 'Вс' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(wcDays).getByRole('button', { name: 'Пн' })).toHaveAttribute('aria-pressed', 'false');

    const trainingDays = screen.getByRole('group', { name: 'Дни тренировок' });
    expect(within(trainingDays).getAllByRole('button')).toHaveLength(7);
    expect(
      within(trainingDays)
        .getAllByRole('button')
        .every((b) => b.getAttribute('aria-pressed') === 'false'),
    ).toBe(true);

    expect(screen.getByText('Напоминания в дни без тренировки')).toBeInTheDocument();
    expect(container.querySelector('select')).toBeNull();
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
    expect(container.textContent).not.toMatch(/NaN|undefined/);
  });

  it('строка тихих часов берётся из общих префов уведомлений (22:00–08:00)', () => {
    seedQuiet('22:00', '08:00');
    const { container } = render(<StudioRemindersCard />);
    expect(container.textContent).toContain('Сейчас: 22:00–08:00 (Профиль → Настройки → Напоминания)');
    cleanup();
    seedQuiet('23:30', '07:15');
    const second = render(<StudioRemindersCard />);
    expect(second.container.textContent).toContain('Сейчас: 23:30–07:15 (Профиль → Настройки → Напоминания)');
  });

  it('недельный чек-ин: тумблер, выбор дня, время → save + schedule, статус «Запланировано: 4»', async () => {
    render(<StudioRemindersCard />);
    const toggle = screen.getByRole('button', { name: 'Недельный чек-ин' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle.textContent).toContain('Вкл');

    const dayGroup = screen.getByRole('group', { name: 'День недели чек-ина' });
    fireEvent.click(within(dayGroup).getByRole('button', { name: 'Пт' }));
    expect(within(dayGroup).getByRole('button', { name: 'Пт' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dayGroup).getByRole('button', { name: 'Вс' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(screen.getByLabelText('Время чек-ина'), { target: { value: '07:30' } });

    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Запланировано: 4'));
    expect(screen.getByRole('status').textContent).toContain('сдвинуто из тихих часов: 0');
    expect(scheduleMock).toHaveBeenCalledTimes(4);
    expect(savedPrefs()).toMatchObject({
      version: 1,
      weeklyCheckin: { enabled: true, weekday: 4, time: '07:30' },
      quietAware: true,
    });
    expect(JSON.parse(localStorage.getItem(STUDIO_REMINDER_IDS_KEY) || '[]')).toHaveLength(4);
  });

  it('тренировка: «Взять дни из плана» + мультивыбор дней, применение ставит выбранные дни', async () => {
    saveUserProgram(createBlank('pl'));
    render(<StudioRemindersCard />);
    expect(screen.getByText('В программе: Пн, Ср, Пт')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Взять дни из плана' }));
    const daysGroup = screen.getByRole('group', { name: 'Дни тренировок' });
    for (const d of ['Пн', 'Ср', 'Пт']) {
      expect(within(daysGroup).getByRole('button', { name: d })).toHaveAttribute('aria-pressed', 'true');
    }
    // Ручная правка не перезаписывается: добавить Вт, убрать Пт
    fireEvent.click(within(daysGroup).getByRole('button', { name: 'Вт' }));
    fireEvent.click(within(daysGroup).getByRole('button', { name: 'Пт' }));
    expect(screen.queryByRole('button', { name: 'Взять дни из плана' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Тренировка' }));
    fireEvent.change(screen.getByLabelText('Время тренировки'), { target: { value: '19:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Запланировано:'));
    const saved = savedPrefs() as { training: { enabled: boolean; days: number[]; time: string } };
    expect(saved.training).toEqual({ enabled: true, days: [0, 1, 2], time: '19:00' });
    expect(scheduleMock.mock.calls.length).toBeGreaterThan(0);
    for (const call of scheduleMock.mock.calls) {
      expect(call[0]).toBeGreaterThanOrEqual(770100);
      expect(call[1]).toBe('Тренировка');
    }
  });

  it('отдых: 7 вхождений в дни без тренировки, id 770200..770206', async () => {
    render(<StudioRemindersCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Отдых' }));
    expect(screen.getByRole('button', { name: 'Отдых' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Запланировано: 7'));
    expect(JSON.parse(localStorage.getItem(STUDIO_REMINDER_IDS_KEY) || '[]')).toEqual([
      770200, 770201, 770202, 770203, 770204, 770205, 770206,
    ]);
  });

  it('пересдача анализов: валидация даты (пусто/прошлое), затем приём с подписью', async () => {
    render(<StudioRemindersCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Пересдача анализов' }));

    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Укажите дату пересдачи анализов'));
    expect(scheduleMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(STUDIO_REMINDERS_KEY)).toBeNull();

    fireEvent.change(screen.getByLabelText('Дата пересдачи анализов'), { target: { value: '2020-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Дата и время пересдачи уже прошли'));
    expect(scheduleMock).not.toHaveBeenCalled();

    const future = localIsoDateOffset(10);
    fireEvent.change(screen.getByLabelText('Дата пересдачи анализов'), { target: { value: future } });
    fireEvent.change(screen.getByLabelText('Время пересдачи анализов'), { target: { value: '08:15' } });
    fireEvent.change(screen.getByLabelText('Что пересдать'), { target: { value: 'Ферритин' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Запланировано: 1'));
    expect(scheduleMock).toHaveBeenCalledTimes(1);
    const call = scheduleMock.mock.calls[0];
    expect(call[0]).toBe(770300);
    expect(call[1]).toBe('Пересдача анализов');
    expect(call[2]).toBe('Повторить: Ферритин');
    expect((savedPrefs() as { labRetest: unknown }).labRetest).toEqual({
      enabled: true,
      date: future,
      time: '08:15',
      label: 'Ферритин',
    });
  });

  it('тренировка без дней — валидация, без save/schedule', async () => {
    render(<StudioRemindersCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Тренировка' }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Выберите хотя бы один день тренировки'),
    );
    expect(scheduleMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(STUDIO_REMINDERS_KEY)).toBeNull();
  });
});

describe('StudioRemindersCard — тихие часы, web и отключение', () => {
  it('тихие часы 22:00–08:00: чек-ин 23:30 сдвигается на 08:00, статус «сдвинуто из тихих часов: 4»', async () => {
    seedQuiet('22:00', '08:00');
    render(<StudioRemindersCard />);
    expect(screen.getByText(/Сейчас: 22:00–08:00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Недельный чек-ин' }));
    fireEvent.change(screen.getByLabelText('Время чек-ина'), { target: { value: '23:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Запланировано: 4'));
    expect(screen.getByRole('status').textContent).toContain('сдвинуто из тихих часов: 4');
    expect(scheduleMock).toHaveBeenCalledTimes(4);
    for (const call of scheduleMock.mock.calls) {
      const d = new Date(call[3]);
      expect(d.getHours()).toBe(8);
      expect(d.getMinutes()).toBe(0);
    }
  });

  it('тумблер «Тихие часы» выключен — 23:30 остаётся 23:30, сдвигов 0', async () => {
    seedQuiet('22:00', '08:00');
    render(<StudioRemindersCard />);
    const quietToggle = screen.getByRole('button', { name: 'Тихие часы' });
    fireEvent.click(quietToggle);
    expect(quietToggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Недельный чек-ин' }));
    fireEvent.change(screen.getByLabelText('Время чек-ина'), { target: { value: '23:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Запланировано: 4'));
    expect(screen.getByRole('status').textContent).toContain('сдвинуто из тихих часов: 0');
    expect(new Date(scheduleMock.mock.calls[0][3]).getHours()).toBe(23);
    expect((savedPrefs() as { quietAware: boolean }).quietAware).toBe(false);
  });

  it('web (schedule → false): честное сообщение про APK/desktop, id пустые', async () => {
    scheduleMock.mockResolvedValue(false);
    render(<StudioRemindersCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Недельный чек-ин' }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Локальные напоминания недоступны в браузере'),
    );
    expect(screen.getByRole('status').textContent).toContain('APK/desktop');
    expect(JSON.parse(localStorage.getItem(STUDIO_REMINDER_IDS_KEY) || 'null')).toEqual([]);
    expect((savedPrefs() as { weeklyCheckin: { enabled: boolean } }).weeklyCheckin.enabled).toBe(true);
  });

  it('«Отключить все»: cancel сохранённых id, prefs с enabled=false у всех групп, статус', async () => {
    localStorage.setItem(
      STUDIO_REMINDERS_KEY,
      JSON.stringify({
        ...defaultStudioReminderPrefs(),
        weeklyCheckin: { enabled: true, weekday: 6, time: '10:00' },
        training: { enabled: true, days: [0, 2], time: '18:00' },
      }),
    );
    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, JSON.stringify([770000, 770001]));
    render(<StudioRemindersCard />);
    expect(screen.getByRole('button', { name: 'Недельный чек-ин' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Тренировка' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Отключить все' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Все напоминания отключены'));
    expect(screen.getByRole('status').textContent).toContain('отменено: 2');
    expect(cancelMock).toHaveBeenCalledTimes(2);
    expect(cancelMock).toHaveBeenCalledWith(770000);
    expect(cancelMock).toHaveBeenCalledWith(770001);
    const saved = savedPrefs() as {
      weeklyCheckin: { enabled: boolean };
      training: { enabled: boolean };
      rest: { enabled: boolean };
      labRetest: { enabled: boolean };
    };
    expect(saved.weeklyCheckin.enabled).toBe(false);
    expect(saved.training.enabled).toBe(false);
    expect(saved.rest.enabled).toBe(false);
    expect(saved.labRetest.enabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Недельный чек-ин' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Тренировка' })).toHaveAttribute('aria-pressed', 'false');
    expect(localStorage.getItem(STUDIO_REMINDER_IDS_KEY)).toBeNull();
  });

  it('«Отключить все» при отказе хранилища: честная ошибка, тумблеры не врут, cancel не вызван', async () => {
    localStorage.setItem(
      STUDIO_REMINDERS_KEY,
      JSON.stringify({
        ...defaultStudioReminderPrefs(),
        weeklyCheckin: { enabled: true, weekday: 6, time: '10:00' },
        training: { enabled: true, days: [0, 2], time: '18:00' },
      }),
    );
    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, JSON.stringify([770000, 770001]));
    const beforePrefs = localStorage.getItem(STUDIO_REMINDERS_KEY);

    const original = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STUDIO_REMINDERS_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    try {
      render(<StudioRemindersCard />);
      expect(screen.getByRole('button', { name: 'Недельный чек-ин' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Тренировка' })).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(screen.getByRole('button', { name: 'Отключить все' }));
      await waitFor(() =>
        expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить настройки напоминаний'),
      );
      // UI не врёт: в хранилище и на тумблерах префы остались включёнными, будильники не сняты.
      expect(localStorage.getItem(STUDIO_REMINDERS_KEY)).toBe(beforePrefs);
      expect(cancelMock).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem(STUDIO_REMINDER_IDS_KEY) || '[]')).toEqual([770000, 770001]);
      expect(screen.getByRole('button', { name: 'Недельный чек-ин' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Тренировка' })).toHaveAttribute('aria-pressed', 'true');
    } finally {
      spy.mockRestore();
    }

    // Хранилище снова доступно — повторное «Отключить все» честно сохраняет и отменяет.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Отключить все' })).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Отключить все' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Все напоминания отключены'));
    expect(cancelMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Недельный чек-ин' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Тренировка' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('применить всё выключенным: старые id снимаются, статус «Напоминания выключены»', async () => {
    localStorage.setItem(STUDIO_REMINDER_IDS_KEY, JSON.stringify([770000]));
    render(<StudioRemindersCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Напоминания выключены'));
    expect(screen.getByRole('status').textContent).toContain('отменено: 1');
    expect(cancelMock).toHaveBeenCalledWith(770000);
    expect(scheduleMock).not.toHaveBeenCalled();
  });

  it('отказ хранилища: честная ошибка, уведомления не ставятся', async () => {
    const original = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STUDIO_REMINDERS_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });
    render(<StudioRemindersCard />);
    fireEvent.click(screen.getByRole('button', { name: 'Недельный чек-ин' }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить и запланировать' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Не удалось сохранить настройки напоминаний'),
    );
    spy.mockRestore();
    expect(scheduleMock).not.toHaveBeenCalled();
  });
});
