/**
 * profile-notes-review-fixes.test.tsx — правки ревью волны 23 (workstream B).
 *
 * Обещания:
 *  • сохранение без локальных правок не перезаписывает внешние изменения
 *    (title/body/folder/due) и закрывает редактор; локальная правка патчится
 *    частично и чужие поля сохраняются;
 *  • тихие часы: прошедший today-raw, который переносится на конец тихих часов,
 *    не считается прошедшим (ни подсказка, ни база snooze); реально прошедшее
 *    время и будущее считаются как у планировщика;
 *  • сбой очистки/отката snooze не глотается: сохранение/список/фокус/импорт
 *    показывают честное предупреждение, импорт откатывается, legacy-ключ
 *    откатывает новую time-keyed запись;
 *  • осиротевшие note-snooze ключи (старое время после смены глобального
 *    noteTime, чужие/удалённые) снимаются на mount/focus/apply; валидные
 *    time-keyed и legacy-ключи остаются, меню «Сбросить» смотрит на актуальный
 *    эффективный ключ.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';

const notifications = vi.hoisted(() => ({
  queue: vi.fn(),
  failClearFor: null as null | ((key: string) => boolean),
}));

vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return {
    ...actual,
    queueDueNotificationSync: notifications.queue,
    clearNotifySnooze: (key: string, storage?: Storage | null, nowMs?: number) => {
      if (notifications.failClearFor?.(key)) return false;
      return actual.clearNotifySnooze(key, storage, nowMs);
    },
  };
});

import { ProfileNotesTab } from '../ProfileNotesTab';
import {
  addCoachNote,
  addCoachNoteFolder,
  buildNotesExportJson,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  readCoachNotesResult,
  updateCoachNote,
  writeCoachNoteFolders,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import {
  noteSnoozeKey,
  readNotifySnoozeRaw,
  saveFeatureNotifyPrefs,
  setNotifySnooze,
} from '../../../../core/notifications';
import { getDefaultSettings } from '../../../../core/types';
import { toastStore } from '../../../../core/toast';

const localDay = (offset = 0): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const setMasterNotifications = (on: boolean): void => {
  const settings = getDefaultSettings();
  settings.system.notificationsEnabled = on;
  localStorage.setItem('he_profile_v2', JSON.stringify({ name: 'Тест', id: 't1', role: 'user', settings }));
};

const enableNotesNotifications = (
  extra: Partial<{ noteTime: string; quietEnabled: boolean; quietStart: string; quietEnd: string }> = {},
): void => {
  setMasterNotifications(true);
  saveFeatureNotifyPrefs({ version: 1, notes: true, tasks: false, ...extra });
};

interface SeedNote {
  id?: string;
  title?: string;
  body?: string;
  dueAt?: string | null;
  remindTime?: string | null;
  folderId?: string | null;
}

const seedNotes = (notes: SeedNote[]): void => {
  let s = emptyCoachNotes();
  for (const n of notes) {
    s = addCoachNote(
      s,
      {
        title: n.title ?? 'Заметка',
        body: n.body ?? '',
        dueAt: n.dueAt ?? null,
        remindTime: n.remindTime ?? null,
        folderId: n.folderId ?? null,
      },
      { id: n.id ?? 'n1', now: '2026-12-01T10:00:00.000Z' },
    ).store;
  }
  writeCoachNotes(localStorage, s);
};

const seedFolder = (id: string, name: string): void => {
  const folders = addCoachNoteFolder(emptyCoachNoteFolders(), { name }, { id, now: '2026-12-01T10:00:00.000Z' }).store;
  writeCoachNoteFolders(localStorage, folders);
};

const readNote = (id: string) => readCoachNotesResult(localStorage).store.items.find((n) => n.id === id);

const openSnooze = (container: HTMLElement, id = 'n1'): HTMLButtonElement => {
  const trigger = container.querySelector(`[data-note-id="${id}"] [data-notes="snooze"]`) as HTMLButtonElement;
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
};

const captureToasts = () => {
  const toasts: { type?: string; message: string }[] = [];
  const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
  return { toasts, unsub };
};

const importFile = (container: HTMLElement, content: string): void => {
  const file = new File([content], 'notes.json', { type: 'application/json' });
  fireEvent.change(container.querySelector('[data-notes="import-file"]') as HTMLElement, {
    target: { files: [file] },
  });
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  notifications.queue.mockClear();
  notifications.failClearFor = null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  notifications.failClearFor = null;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('сохранение без локальных правок и частичный патч', () => {
  it('внешние title/body/folder/due сохраняются, редактор закрывается', () => {
    enableNotesNotifications();
    seedFolder('f1', 'Здоровье');
    seedNotes([{ id: 'n1', title: 'Исходный', body: 'Старый текст' }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-notes="editor"]')).not.toBeNull();

    const extDue = localDay(2);
    const external = updateCoachNote(readCoachNotesResult(localStorage).store, 'n1', {
      title: 'Внешний заголовок',
      body: 'Внешний текст',
      folderId: 'f1',
      dueAt: extDue,
      remindTime: '14:30',
    });
    writeCoachNotes(localStorage, external);

    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    const stored = readNote('n1');
    expect(stored?.title).toBe('Внешний заголовок');
    expect(stored?.body).toBe('Внешний текст');
    expect(stored?.folderId).toBe('f1');
    expect(stored?.dueAt).toBe(extDue);
    expect(stored?.remindTime).toBe('14:30');
  });

  it('локальная правка заголовка патчит только title и не затирает внешние body/folder/due', () => {
    enableNotesNotifications();
    seedFolder('f1', 'Здоровье');
    seedNotes([{ id: 'n1', title: 'Старое название', body: 'Старый текст' }]);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);

    const extDue = localDay(3);
    const external = updateCoachNote(readCoachNotesResult(localStorage).store, 'n1', {
      body: 'Внешний текст',
      folderId: 'f1',
      dueAt: extDue,
      remindTime: '16:45',
    });
    writeCoachNotes(localStorage, external);

    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'Новое название' },
    });
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    expect(container.querySelector('[data-notes="editor"]')).toBeNull();
    const stored = readNote('n1');
    expect(stored?.title).toBe('Новое название');
    expect(stored?.body).toBe('Внешний текст');
    expect(stored?.folderId).toBe('f1');
    expect(stored?.dueAt).toBe(extDue);
    expect(stored?.remindTime).toBe('16:45');
  });
});

describe('тихие часы: подсказка и база snooze как у планировщика', () => {
  it('07:00 при 07:50 в тихих 22:00–08:00: подсказки нет, база 08:00, «+1 час» → 09:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 7, 50, 0));
    enableNotesNotifications({
      noteTime: '07:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const { container } = render(<ProfileNotesTab />);

    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-notes="remind-time-past"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-notes="cancel"]') as HTMLElement);

    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);
    expect(readNotifySnoozeRaw(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '07:00')]: new Date(2026, 11, 15, 9, 0, 0, 0).getTime(),
    });
    expect(container.querySelector('[data-notes="notice"]')?.textContent).toContain('до 09:00');
    expect(notifications.queue).toHaveBeenCalled();
  });

  it('реально прошедшее вне тихих часов: подсказка есть, база «сейчас» (15:00 → 16:00)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 15, 0, 0));
    enableNotesNotifications({
      noteTime: '14:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const { container } = render(<ProfileNotesTab />);

    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    const hint = container.querySelector('[data-notes="remind-time-past"]')?.textContent ?? '';
    expect(hint).toContain('14:00');
    expect(hint).toContain('уже прошло');
    fireEvent.click(container.querySelector('[data-notes="cancel"]') as HTMLElement);

    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);
    expect(readNotifySnoozeRaw(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '14:00')]: new Date(2026, 11, 15, 16, 0, 0, 0).getTime(),
    });
  });

  it('будущее сырое время вне тихих часов не сдвигается: 18:00 → «+1 час» 19:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications({
      noteTime: '18:00',
      quietEnabled: true,
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const { container } = render(<ProfileNotesTab />);

    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="edit"]') as HTMLElement);
    expect(container.querySelector('[data-notes="remind-time-past"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-notes="cancel"]') as HTMLElement);

    openSnooze(container);
    fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);
    expect(readNotifySnoozeRaw(localStorage)).toEqual({
      [noteSnoozeKey('n1', due, '18:00')]: new Date(2026, 11, 15, 19, 0, 0, 0).getTime(),
    });
  });
});

describe('сбои очистки/отката snooze не глотаются', () => {
  it('смена срока из списка: сбой очистки не затирается успешным notice, есть error-тост', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    const weekDue = localDay(7);
    seedNotes([{ id: 'n1', title: 'Заметка', dueAt: due, remindTime: null }]);
    const oldKey = noteSnoozeKey('n1', due, '09:00');
    const oldUntil = new Date(2026, 11, 15, 13, 0, 0, 0).getTime();
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      setNotifySnooze(oldKey, oldUntil, localStorage);
      notifications.failClearFor = (key) => key === oldKey;

      fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="due-quick"]') as HTMLElement);
      fireEvent.click(container.querySelector('[data-notes="due-quick-week"]') as HTMLElement);

      expect(readNote('n1')?.dueAt).toBe(weekDue);
      const notice = container.querySelector('[data-notes="notice"]')?.textContent ?? '';
      expect(notice).toContain('Не удалось снять устаревшее отложенное напоминание');
      expect(notice).not.toContain('Срок:');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('Не удалось снять устаревшее'))).toBe(true);
      expect(readNotifySnoozeRaw(localStorage)[oldKey]).toBe(oldUntil);
    } finally {
      unsub();
    }
  });

  it('фокус/refresh: сбой чистки сирот показывает notice, error и тост; после восстановления — чистит', () => {
    enableNotesNotifications({ noteTime: '10:00' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due }]);
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      const orphan = 'note:ghost:' + due + ':09:00';
      const until = Date.now() + 3_600_000;
      setNotifySnooze(orphan, until, localStorage);
      notifications.failClearFor = (key) => key === orphan;

      fireEvent(window, new Event('focus'));
      const notice = container.querySelector('[data-notes="notice"]')?.textContent ?? '';
      expect(notice).toContain('Не удалось снять устаревшее отложенное напоминание');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('Не удалось снять устаревшее'))).toBe(true);
      expect(readNotifySnoozeRaw(localStorage)[orphan]).toBe(until);

      notifications.failClearFor = null;
      fireEvent(window, new Event('focus'));
      expect(readNotifySnoozeRaw(localStorage)).toEqual({});
    } finally {
      unsub();
    }
  });

  it('импорт при сбое очистки: заметки откатываются, превью остаётся, успешного тоста нет', async () => {
    enableNotesNotifications();
    seedNotes([{ id: 'n1', title: 'Своя заметка' }]);
    const payload = buildNotesExportJson(
      addCoachNote(emptyCoachNotes(), { title: 'Из файла', body: 'текст' }, { id: 'imp', now: '2026-12-01T10:00:00Z' })
        .store,
    );
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      const orphan = 'note:ghost:' + localDay(0) + ':09:00';
      const until = Date.now() + 3_600_000;
      setNotifySnooze(orphan, until, localStorage);
      notifications.failClearFor = (key) => key === orphan;

      importFile(container, payload);
      await waitFor(() => expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull());
      fireEvent.click(container.querySelector('[data-notes="import-confirm"]') as HTMLElement);

      expect(readCoachNotesResult(localStorage).store.items.map((n) => n.id)).toEqual(['n1']);
      expect(container.querySelector('[data-notes="import-preview"]')).not.toBeNull();
      const notice = container.querySelector('[data-notes="notice"]')?.textContent ?? '';
      expect(notice).toContain('Не удалось снять устаревшее отложенное напоминание');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('Импорт заметок не сохранён'))).toBe(true);
      expect(toasts.some((t) => t.type === 'success' && t.message.includes('Импорт заметок:'))).toBe(false);
      expect(readNotifySnoozeRaw(localStorage)[orphan]).toBe(until);
    } finally {
      unsub();
    }
  });

  it('legacy-ключ не снялся при snooze: новая time-keyed запись откатывается, ошибка честная', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const legacyKey = noteSnoozeKey('n1', due);
    const oldUntil = new Date(2026, 11, 15, 12, 0, 0, 0).getTime();
    setNotifySnooze(legacyKey, oldUntil, localStorage);
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      notifications.failClearFor = (key) => key === legacyKey;
      openSnooze(container);
      fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

      const notice = container.querySelector('[data-notes="notice"]')?.textContent ?? '';
      expect(notice).toContain('Не удалось обновить отложенное напоминание');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('Не удалось обновить отложенное'))).toBe(true);
      expect(readNotifySnoozeRaw(localStorage)).toEqual({ [legacyKey]: oldUntil });
      expect(notifications.queue).not.toHaveBeenCalled();
    } finally {
      unsub();
    }
  });

  it('legacy-ключ и откат не удались: предупреждение говорит о неоткаченной записи, не «всё сохранено»', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications();
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const legacyKey = noteSnoozeKey('n1', due);
    const timeKey = noteSnoozeKey('n1', due, '09:00');
    setNotifySnooze(legacyKey, new Date(2026, 11, 15, 12, 0, 0, 0).getTime(), localStorage);
    const { toasts, unsub } = captureToasts();
    try {
      const { container } = render(<ProfileNotesTab />);
      notifications.failClearFor = (key) => key === legacyKey || key === timeKey;
      openSnooze(container);
      fireEvent.click(container.querySelector('[data-notes="snooze-1h"]') as HTMLElement);

      const notice = container.querySelector('[data-notes="notice"]')?.textContent ?? '';
      expect(notice).toContain('Не удалось обновить отложенное напоминание');
      expect(notice).toContain('не откатилась');
      expect(toasts.some((t) => t.type === 'error' && t.message.includes('Не удалось обновить отложенное'))).toBe(true);
      expect(notifications.queue).not.toHaveBeenCalled();
    } finally {
      unsub();
    }
  });
});

describe('осиротевшие snooze-ключи после смены noteTime', () => {
  const orphan = 'note:ghost:2026-12-15:09:00';

  it('mount: старый 09:00 и чужие/старые legacy удаляются, валидные 10:00 и legacy остаются', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications({ noteTime: '10:00' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', title: 'Заметка', dueAt: due, remindTime: null }]);
    const staleTime = noteSnoozeKey('n1', due, '09:00');
    const validTime = noteSnoozeKey('n1', due, '10:00');
    const validLegacy = noteSnoozeKey('n1', due);
    const staleLegacy = noteSnoozeKey('n1', localDay(-1));
    const until = new Date(2026, 11, 15, 12, 0, 0, 0).getTime();
    for (const key of [staleTime, validTime, validLegacy, staleLegacy, orphan]) {
      setNotifySnooze(key, until, localStorage);
    }

    const { container } = render(<ProfileNotesTab />);
    expect(readNotifySnoozeRaw(localStorage)).toEqual({
      [validTime]: until,
      [validLegacy]: until,
    });
    expect(notifications.queue).toHaveBeenCalled();
    openSnooze(container);
    expect(container.querySelector('[data-notes="snooze-clear"]')).not.toBeNull();
  });

  it('focus: после смены noteTime старый 09:00 снимается, 10:00 и legacy остаются', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications({ noteTime: '09:00' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const oldTime = noteSnoozeKey('n1', due, '09:00');
    const newTime = noteSnoozeKey('n1', due, '10:00');
    const legacy = noteSnoozeKey('n1', due);
    const until = new Date(2026, 11, 15, 12, 0, 0, 0).getTime();
    setNotifySnooze(oldTime, until, localStorage);
    setNotifySnooze(legacy, until, localStorage);
    const { container } = render(<ProfileNotesTab />);
    expect(readNotifySnoozeRaw(localStorage)).toEqual({ [oldTime]: until, [legacy]: until });

    saveFeatureNotifyPrefs({
      version: 1,
      notes: true,
      tasks: false,
      noteTime: '10:00',
      quietEnabled: false,
    });
    setNotifySnooze(newTime, until, localStorage);
    fireEvent(window, new Event('focus'));
    expect(readNotifySnoozeRaw(localStorage)).toEqual({ [newTime]: until, [legacy]: until });
    openSnooze(container);
    expect(container.querySelector('[data-notes="snooze-clear"]')).not.toBeNull();
  });

  it('apply (закрепление): сирота 09:00 снимается, валидный 10:00 и legacy остаются', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications({ noteTime: '10:00' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const staleTime = noteSnoozeKey('n1', due, '09:00');
    const validTime = noteSnoozeKey('n1', due, '10:00');
    const legacy = noteSnoozeKey('n1', due);
    const until = new Date(2026, 11, 15, 12, 0, 0, 0).getTime();
    const { container } = render(<ProfileNotesTab />);
    for (const key of [staleTime, validTime, legacy, orphan]) {
      setNotifySnooze(key, until, localStorage);
    }

    fireEvent.click(container.querySelector('[data-note-id="n1"] [data-notes="pin"]') as HTMLElement);
    expect(readNote('n1')?.pinned).toBe(true);
    expect(readNotifySnoozeRaw(localStorage)).toEqual({
      [validTime]: until,
      [legacy]: until,
    });
  });

  it('меню «Сбросить» не считает активным устаревший time-keyed ключ', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 10, 0, 0));
    enableNotesNotifications({ noteTime: '10:00' });
    const due = localDay(0);
    seedNotes([{ id: 'n1', dueAt: due, remindTime: null }]);
    const staleTime = noteSnoozeKey('n1', due, '09:00');
    setNotifySnooze(staleTime, new Date(2026, 11, 15, 12, 0, 0, 0).getTime(), localStorage);

    const { container } = render(<ProfileNotesTab />);
    expect(readNotifySnoozeRaw(localStorage)).toEqual({});
    openSnooze(container);
    expect(container.querySelector('[data-notes="snooze-clear"]')).toBeNull();
  });
});
