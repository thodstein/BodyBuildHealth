/**
 * profile-notes-media-noteid.test.tsx — привязка вложений к итоговому id заметки:
 * если между записью файла и сохранением заметки внешняя правка заняла id и
 * движок выдал заметке новый id (rebase), файлы пересохраняются под финальный
 * noteId, чтобы deleteNoteMediaForNote находил и удалял их.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ProfileNotesTab } from '../ProfileNotesTab';
import {
  addCoachNote,
  emptyCoachNotes,
  readCoachNotes,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import {
  __resetNoteMediaForTests,
  deleteNoteMediaForNote,
  listNoteMedia,
  type NoteMediaRecord,
} from '../../../../engines/note-media-store';

const mediaMock = vi.hoisted(() => ({
  calls: [] as NoteMediaRecord[][],
  firstHandled: false,
}));

vi.mock('../../../../engines/note-media-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/note-media-store')>();
  return {
    ...actual,
    saveNoteMediaMany: async (records: NoteMediaRecord[]) => {
      mediaMock.calls.push(records);
      if (!mediaMock.firstHandled && records.length > 0) {
        mediaMock.firstHandled = true;
        // Внешняя правка занимает id, который UI уже записал в файл.
        const occupiedId = records[0].noteId;
        const external = addCoachNote(
          emptyCoachNotes(),
          { title: 'Внешняя заметка' },
          { id: occupiedId, now: '2026-12-18T10:00:00.000Z' },
        );
        writeCoachNotes(localStorage, external.store);
      }
      return actual.saveNoteMediaMany(records);
    },
  };
});

const ensureObjectUrl = () => {
  const u = URL as unknown as {
    createObjectURL?: (b: Blob) => string;
    revokeObjectURL?: (url: string) => void;
  };
  if (typeof u.createObjectURL !== 'function') u.createObjectURL = () => 'blob:test-media';
  if (typeof u.revokeObjectURL !== 'function') u.revokeObjectURL = () => {};
};

beforeEach(() => {
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
  ensureObjectUrl();
  __resetNoteMediaForTests();
  mediaMock.calls.length = 0;
  mediaMock.firstHandled = false;
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ProfileNotesTab — media noteId после внешней коллизии id', () => {
  it('файл пересохраняется под финальным id заметки и удаляется вместе с ней', async () => {
    const { container } = render(<ProfileNotesTab />);
    fireEvent.click(container.querySelector('[data-notes="new"]') as HTMLElement);
    fireEvent.change(container.querySelector('[data-notes="title"]') as HTMLInputElement, {
      target: { value: 'Моя заметка' },
    });
    const file = new File([new Uint8Array([1, 2, 3])], 'voice.webm', { type: 'audio/webm' });
    fireEvent.change(container.querySelector('[data-notes="audio-input"]') as HTMLInputElement, {
      target: { files: [file] },
    });
    await waitFor(() =>
      expect(container.querySelector('[data-notes="attach-item"][data-kind="audio"]')).not.toBeNull(),
    );

    fireEvent.click(container.querySelector('[data-notes="save"]') as HTMLElement);

    await waitFor(() => {
      const items = readCoachNotes(localStorage).items;
      expect(items.some((n) => n.title === 'Моя заметка')).toBe(true);
      expect(items.some((n) => n.title === 'Внешняя заметка')).toBe(true);
    });
    const saved = readCoachNotes(localStorage).items.find((n) => n.title === 'Моя заметка')!;
    const external = readCoachNotes(localStorage).items.find((n) => n.title === 'Внешняя заметка')!;
    expect(saved.id).not.toBe(external.id);

    await waitFor(async () => {
      const media = await listNoteMedia();
      expect(media).toHaveLength(1);
      expect(media?.[0].noteId).toBe(saved.id);
    });
    expect(mediaMock.calls.length).toBeGreaterThanOrEqual(2);
    expect(mediaMock.calls[mediaMock.calls.length - 1][0].noteId).toBe(saved.id);

    await deleteNoteMediaForNote(saved.id);
    expect(await listNoteMedia()).toHaveLength(0);
  });
});
