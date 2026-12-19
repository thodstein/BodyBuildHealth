/**
 * profile-notes-remind-time.test.tsx — своё время напоминания заметки (W23-C).
 *
 * Обещания:
 *  • в редакторе поле «Время напоминания» (type=time, 16px/44px) видно только
 *    при заданном сроке; пустое — подсказка про общее время из настроек;
 *    битое время игнорируется; очистка срока очищает и время; прошедшее
 *    сегодня время честно предупреждает;
 *  • строка срока показывает эффективное/своё время, aria-label его включает;
 *  • snooze считается от своего времени заметки (effective hm) и пишет
 *    time-keyed ключ; без своего времени — от глобального noteTime; тихие
 *    часы сдвигают базу; смена времени/срока/удаление снимают устаревшие
 *    time-keyed и legacy-ключи; legacy-ключ совместимо виден и снимается.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

const notify = vi.hoisted(() => ({ queue: vi.fn(), clearFails: false }));
vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    queueDueNotificationSync: notify.queue,
    clearNotifySnooze: (...args: Parameters<typeof actual.clearNotifySnooze>) =>
      notify.clearFails ? false : actual.clearNotifySnooze(...args),
  };
});

import { ProfileNotesTab } from '../ProfileNotesTab';
import {
  addCoachNote,
  emptyCoachNotes,
  readCoachNotesResult,
  updateCoachNote,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import {
  NOTIFY_SNOOZE_KEY,
  noteEffectiveReminderHm,
  noteSnoozeKey,
  readNotifySnooze,
  readNotifySnoozeRaw,
  saveFeatureNotifyPrefs,
  setNotifySnooze,
} from '../../../../core/notifications';
import { getDefaultSettings } from '../../../../core/types';

const localDay = (offset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

function setMasterNotifications(on: boolean): void {
  const settings = getDefaultSettings();
  settings.system.notificationsEnabled = on;
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings }));
}

function enableNotesNotifications(
  extra: Partial<{
    noteTime: string;
    quietEnabled: boolean;
    quietStart: string;
    quietEnd: string;
  }> = {},
): void {
  setMasterNotifications(true);
  saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, ...extra });
}

interface SeedNote {
  id: string;
  title?: string;
  dueAt?: string | null;
  remindTime?: string | null;
}

const seedNotes = (notes: SeedNote[]): void => {
  let s = emptyCoachNotes();
  for (const n of notes) {
    s = addCoachNote(
      s,
      {
        title: n.title ?? 'Заметка',
        dueAt: n.dueAt ?? null,
        remindTime: n.remindTime ?? null,
      },
      { id: n.id, now: '2026-12-01T10:00:00.000Z' },
    ).store;
  }
  writeCoachNotes(localStorage, s);
};

const readNote = (id: string) => readCoachNotesResult(localStorage).store.items.find((n) => n.id === id);
const readNotes = () => readCoachNotesResult(localStorage).store.items;

const openSnooze = (container: HTMLElement, id = 'n1'): HTMLButtonElement => {
  const trigger = container.querySelector(`[data-note-id="${id}"] [data-notes="snooze"]`) as HTMLButtonElement;
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  notify.queue.mockClear();
  notify.clearFails = false;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('редактор: время напоминания', () => {
  it('поле видно только при сроке; подсказка про общее время; сохранение, сброс и очистка срока', () => {
    saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, noteTime: '08:45' });
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    expect(container.querySelector('[data-notes="remind-time"]')).toBeNull();

    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'Сдать анализы' },
    });
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: localDay(2) },
    });

    const timeInput = () => container.querySelector('[data-notes="remind-time"]') as HTMLInputElement;
    expect(timeInput()).not.toBeNull();
    expect(timeInput().type).toBe('time');
    expect(parseFloat(timeInput().style.fontSize)).toBeGreaterThanOrEqual(16);
    expect(parseInt(timeInput().style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(container.textContent).toContain('Время напоминания');
    const hint = () => container.querySelector('[data-notes="remind-time-hint"]')?.textContent ?? '';
    expect(hint()).toContain('общее время');
    expect(hint()).toContain('08:45');
    expect(container.querySelector('[data-notes="remind-time-past"]')).toBeNull();

    fireEvent.change(timeInput(), { target: { value: '14:30' } });
    expect(hint()).toContain('14:30');
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    const saved = readNotes();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ dueAt: localDay(2), remindTime: '14:30' });

    // Правка: сброс времени кнопкой возвращает подсказку про общее время.
    fireEvent.click(container.querySelector('[data-note-id="' + saved[0].id + '"] [data-notes="edit"]') as HTMLElement);
    expect(timeInput().value).toBe('14:30');
    fireEvent.click(container.querySelector('[data-notes="remind-time-clear"]') as HTMLElement);
    expect(timeInput().value).toBe('');
    expect(hint()).toContain('общее время');
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(readNote(saved[0].id)?.remindTime).toBeNull();
    expect(readNote(saved[0].id)?.dueAt).toBe(localDay(2));

    // Очистка срока убирает и поле времени, и сохранённое время.
    fireEvent.click(container.querySelector(`[data-note-id="${saved[0].id}"] [data-notes="edit"]`) as HTMLElement);
    fireEvent.change(timeInput(), { target: { value: '09:15' } });
    expect(hint()).toContain('09:15');
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: '' },
    });
    expect(container.querySelector('[data-notes="remind-time"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(readNote(saved[0].id)?.dueAt).toBeNull();
    expect(readNote(saved[0].id)?.remindTime).toBeNull();
  });

  it('битое время игнорируется, прежнее значение остаётся', () => {
    const future = localDay(2);
    seedNotes([{ id: 'n1', dueAt: future, remindTime: '10:00' }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="edit"]') as HTMLElement);
    const input = container.querySelector('[data-notes="remind-time"]') as HTMLInputElement;
    expect(input.value).toBe('10:00');

    // jsdom санитизирует value у input[type=time], поэтому подменяем значение
    // поля ровно на время события change, как это сделал бы битый ввод.
    let fakeValue = '25:99';
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => fakeValue,
      set: (value: string) => {
        fakeValue = value;
      },
    });
    fireEvent.change(input);
    delete (input as unknown as { value?: unknown }).value;

    expect(input.value).toBe('10:00');
    expect(container.querySelector('[data-notes="remind-time-hint"]')?.textContent).toContain('10:00');
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(readNote('n1')?.remindTime).toBe('10:00');
  });

  it('подсказка о прошедшем сегодня времени честная и не показывается на другую дату', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: localDay(0) },
    });
    const pastHint = () => container.querySelector('[data-notes="remind-time-past"]')?.textContent ?? '';
    const timeInput = () => container.querySelector('[data-notes="remind-time"]') as HTMLInputElement;

    // Своё время не задано → эффективное 09:00 уже прошло.
    expect(pastHint()).toContain('уже прошло');
    expect(pastHint()).toContain('09:00');

    fireEvent.change(timeInput(), { target: { value: '18:00' } });
    expect(container.querySelector('[data-notes="remind-time-past"]')).toBeNull();
    expect(container.querySelector('[data-notes="remind-time-hint"]')?.textContent).toContain('18:00');

    fireEvent.change(timeInput(), { target: { value: '11:00' } });
    expect(pastHint()).toContain('11:00');

    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: localDay(1) },
    });
    expect(container.querySelector('[data-notes="remind-time-past"]')).toBeNull();
  });
});

describe('строка и snooze: своё время', () => {
  it('бейдж срока показывает своё/эффективное время, aria-label его включает', () => {
    enableNotesNotifications({ noteTime: '08:15' });
    seedNotes([
      { id: 'n1', dueAt: localDay(1), remindTime: '14:30' },
      { id: 'n2', dueAt: localDay(0), remindTime: null },
    ]);
    const { container } = render(<ProfileNotesTab />);
    const due1 = container.querySelector('[data-note-id="n1"] [data-notes="due"]') as HTMLElement;
    expect(due1.textContent).toContain('14:30');
    expect(due1.getAttribute('data-remind-time')).toBe('14:30');
    expect(due1.getAttribute('data-own-remind-time')).toBe('true');
    expect(due1.getAttribute('aria-label')).toContain('14:30');

    const due2 = container.querySelector('[data-note-id="n2"] [data-notes="due"]') as HTMLElement;
    expect(due2.textContent).toContain('08:15');
    expect(due2.getAttribute('data-remind-time')).toBe('08:15');
    expect(due2.getAttribute('data-own-remind-time')).toBeNull();
    expect(due2.getAttribute('aria-label')).toContain('08:15');
    const snoozeBtn = container.querySelector('[data-note-id="n2"] [data-notes="snooze"]') as HTMLElement;
    expect(snoozeBtn.getAttribute('aria-label')).toContain('08:15');
  });

  it('«+1 час» считается от своего времени заметки и пишет time-keyed ключ', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications({ noteTime: '09:00' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: '14:00' }]);
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '14:00')]: new Date(2026, 11, 15, 15, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('до 15:00');
    expect(readNote('n1')?.dueAt).toBe(due);
    expect(notify.queue).toHaveBeenCalled();
  });

  it('своё время уже прошло сегодня — база «сейчас», а не прошлый час', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 15, 0, 0));
    enableNotesNotifications({ noteTime: '09:00' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: '14:00' }]);
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '14:00')]: new Date(2026, 11, 15, 16, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('до 16:00');
  });

  it('без своего времени snooze берёт глобальное noteTime и пишет его в ключ', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 7, 0, 0));
    enableNotesNotifications({ noteTime: '08:20' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '08:20')]: new Date(2026, 11, 15, 9, 20, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('до 09:20');
  });

  it('тихие часы сдвигают базу от своего времени: 07:00 в 22–08 → 08:00, «+1 час» → 09:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 6, 0, 0));
    enableNotesNotifications({
      noteTime: '12:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: '07:00' }]);
    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '07:00')]: new Date(2026, 11, 15, 9, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('до 09:00');
  });

  it('смена времени заметки снимает старый time-keyed и legacy-ключи snooze', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: '09:00' }]);
    const oldTimeKey = noteSnoozeKey('n1', due, '09:00');
    const legacyKey = noteSnoozeKey('n1', due);
    const until = new Date(2026, 11, 15, 11, 0, 0, 0).getTime();
    setNotifySnooze(oldTimeKey, until, localStorage);
    setNotifySnooze(legacyKey, until, localStorage);
    expect(Object.keys(readNotifySnoozeRaw(localStorage)).sort()).toEqual([legacyKey, oldTimeKey].sort());

    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="remind-time"]') as HTMLInputElement, {
      target: { value: '10:00' },
    });
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    expect(readNote('n1')?.remindTime).toBe('10:00');
    expect(readNotifySnooze(localStorage)).toEqual({});
    const raw = JSON.parse(localStorage.getItem(NOTIFY_SNOOZE_KEY) || '{}') as Record<string, unknown>;
    expect(raw).not.toHaveProperty(oldTimeKey);
    expect(raw).not.toHaveProperty(legacyKey);
  });

  it('перенос в корзину и смена срока снимают time-keyed snooze своего времени', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    seedNotes([
      { id: 'n1', dueAt: due, remindTime: '14:00' },
      { id: 'n2', dueAt: due, remindTime: '14:00' },
    ]);
    const until = new Date(2026, 11, 15, 15, 0, 0, 0).getTime();
    setNotifySnooze(noteSnoozeKey('n1', due, '14:00'), until, localStorage);
    setNotifySnooze(noteSnoozeKey('n2', due, '14:00'), until, localStorage);
    const { container } = render(<ProfileNotesTab />);

    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="delete"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n2', due, '14:00')]: until,
    });

    fireEvent.click(container.querySelector('[data-note-id="n2"] [data-notes="edit"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: localDay(1) },
    });
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(readNote('n2')?.dueAt).toBe(localDay(1));
    expect(readNotifySnooze(localStorage)).toEqual({});
  });

  it('legacy-ключ без времени виден в меню и снимается «Сбросить отложенное»', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    setNotifySnooze(noteSnoozeKey('n1', due), new Date(2026, 11, 15, 11, 0, 0, 0).getTime(), localStorage);
    expect(noteEffectiveReminderHm(null, '09:00')).toBe('09:00');

    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    const reset = container.querySelector('[data-notes="snooze-clear"]') as HTMLElement;
    expect(reset).not.toBeNull();
    fireEvent.click(reset);
    expect(readNotifySnooze(localStorage)).toEqual({});
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('Отложенное напоминание снято');
  });

  it('при выборе snooze legacy-ключ заменяется time-keyed записью', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const legacyKey = noteSnoozeKey('n1', due);
    setNotifySnooze(legacyKey, new Date(2026, 11, 15, 12, 0, 0, 0).getTime(), localStorage);

    const { container } = render(<ProfileNotesTab />);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '09:00')]: new Date(2026, 11, 15, 11, 0, 0, 0).getTime(),
    });
    expect(readNotifySnoozeRaw(localStorage)).not.toHaveProperty(legacyKey);
  });

  it('тихие часы: прошедшее сегодня 07:00 при 07:50 переносится на 08:00, «+1 час» → 09:00, подсказки «не сработает» нет', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 7, 50, 0));
    enableNotesNotifications({
      noteTime: '12:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: '07:00' }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-notes="remind-time-past"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-notes="cancel"]') as HTMLElement);
    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);
    expect(readNotifySnooze(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '07:00')]: new Date(2026, 11, 15, 9, 0, 0, 0).getTime(),
    });
  });

  it('сохранение без локальных правок не перезаписывает внешние изменения заметки', () => {
    enableNotesNotifications();
    seedNotes([{ id: 'n1', title: 'Исходный', dueAt: null }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    const external = updateCoachNote(readCoachNotesResult(localStorage).store, 'n1', {
      title: 'Внешний заголовок',
      body: 'Внешний текст',
    });
    writeCoachNotes(localStorage, external);
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(readNote('n1')?.title).toBe('Внешний заголовок');
    expect(readNote('n1')?.body).toBe('Внешний текст');
  });

  it('сбой очистки устаревшего snooze при смене срока: заметка сохранена, ошибка показана, ключ не удалён молча', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    const nextDue = localDay(1);
    seedNotes([{ id: 'n1', title: 'Заметка', dueAt: due, remindTime: null }]);
    const oldKey = noteSnoozeKey('n1', due, '09:00');
    setNotifySnooze(oldKey, new Date(2026, 11, 15, 13, 0, 0, 0).getTime(), localStorage);
    notify.clearFails = true;

    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: nextDue },
    });
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    expect(readNote('n1')?.dueAt).toBe(nextDue);
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain(
      'Не удалось снять устаревшее отложенное напоминание',
    );
    expect(readNotifySnoozeRaw(localStorage)[oldKey]).toBe(new Date(2026, 11, 15, 13, 0, 0, 0).getTime());
  });
});
