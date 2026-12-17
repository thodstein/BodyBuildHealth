/**
 * profile-notes-reminders.test.tsx — после сохранения/изменения заметок
 * расписание напоминаний пересобирается (syncDueNotifications).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';

const syncDueNotifications = vi.hoisted(() =>
  vi.fn(async () => ({ scheduled: 0, platform: 'web' as const, permission: 'unsupported' as const })),
);
const queueDueNotificationSync = vi.hoisted(() => vi.fn());
vi.mock('../../../../core/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/notifications')>();
  return { ...actual, syncDueNotifications, queueDueNotificationSync };
});

import { ProfileNotesTab } from '../ProfileNotesTab';
import { addCoachNote, emptyCoachNotes, writeCoachNotes } from '../../../../engines/coach/coach-notes.engine';

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  syncDueNotifications.mockClear();
  queueDueNotificationSync.mockClear();
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('напоминания заметок', () => {
  it('после сохранения заметки пересобирает расписание', async () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'Сдать анализы' },
    });
    fireEvent.change(container.querySelector('[data-notes="due"]') as HTMLInputElement, {
      target: { value: '2026-12-20' },
    });
    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);
    await waitFor(() => expect(queueDueNotificationSync).toHaveBeenCalledTimes(1));
  });

  it('перенос в корзину и восстановление тоже пересобирают расписание', async () => {
    const s = addCoachNote(
      emptyCoachNotes(),
      { title: 'Со сроком', dueAt: '2026-12-20' },
      { id: 'n1', now: '2026-12-01T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, s);
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="delete"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="delete"]') as HTMLElement);
    await waitFor(() => expect(queueDueNotificationSync).toHaveBeenCalledTimes(1));

    fireEvent.click(container.querySelector('[data-notes="view"][data-view="trash"]') as HTMLElement);
    fireEvent.click(container.querySelector('[data-notes="restore"]') as HTMLElement);
    await waitFor(() => expect(queueDueNotificationSync).toHaveBeenCalledTimes(2));
  });
});
