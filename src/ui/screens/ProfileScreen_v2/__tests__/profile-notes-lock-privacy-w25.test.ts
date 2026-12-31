/**
 * profile-notes-lock-privacy-w25.test.ts — приватность заметок под PIN (п.20):
 * заблокированная заметка не попадает в поиск (включая совпадение по папке/сроку),
 * не раскрывает заголовок/текст в уведомлении и в виджете.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { planDueNotifications } from '../../../../core/notifications';
import { notesForWidget } from '../../../native/widget-sync';
import {
  addCoachNote,
  addCoachNoteFolder,
  collectCoachNoteTags,
  emptyCoachNoteFolders,
  emptyCoachNotes,
  weekNoteFor,
  writeCoachNoteFoldersChecked,
  writeCoachNotes,
} from '../../../../engines/coach/coach-notes.engine';
import { searchProfile } from '../profile-search-index';

const NOW = '2026-12-20T10:00:00.000Z';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
});

describe('заметки под PIN — без утечек', () => {
  it('поиск не находит заблокированную заметку по тексту, заголовку, папке и сроку', async () => {
    const folder = addCoachNoteFolder(emptyCoachNoteFolders(), { name: 'ПапкаТайна' }, { id: 'f_secret', now: NOW });
    expect(writeCoachNoteFoldersChecked(localStorage, folder.store)).toBe(true);
    const notes = addCoachNote(
      emptyCoachNotes(),
      {
        title: 'Секретный заголовок',
        body: 'секретное тело заметки',
        folderId: 'f_secret',
        dueAt: '2099-01-01',
        locked: true,
      },
      { id: 'n1', now: NOW },
    ).store;
    writeCoachNotes(localStorage, notes);

    for (const q of ['секрет', 'Секретный', 'ПапкаТайна', '2099-01-01']) {
      const out = await searchProfile(q, localStorage);
      const group = out.groups.find((g) => g.id === 'notes');
      expect(group?.items ?? [], `запрос «${q}» не должен находить locked-заметку`).toHaveLength(0);
    }
  });

  it('уведомление по сроку locked-заметки не раскрывает заголовок/тело', () => {
    const items = planDueNotifications({
      now: Date.UTC(2026, 0, 1, 0, 0, 0),
      notesEnabled: true,
      tasksEnabled: false,
      notes: [{ id: 'n1', title: 'Секретный заголовок', body: 'секретное тело', dueAt: '2099-01-01', locked: true }],
    });
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Заметка: Заблокировано');
    expect(items[0].title).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(items[0].title).not.toContain('Секретный');
    expect(items[0].body).not.toContain('секрет');
  });

  it('теги locked-заметок не попадают в чипы, недельный комментарий тренера не отдаёт locked-заметку', () => {
    const store = addCoachNote(
      emptyCoachNotes(),
      { title: 'Секрет', body: 'тело', tags: ['болезнь'], athleteId: 'a1', week: '2026-12-14', locked: true },
      { id: 'n1', now: NOW },
    ).store;
    expect(collectCoachNoteTags(store)).toEqual([]);
    expect(weekNoteFor(store, 'a1', '2026-12-14')).toBeNull();
  });

  it('виджет заметок показывает заглушку вместо содержимого locked-заметки', () => {
    const store = addCoachNote(
      emptyCoachNotes(),
      { title: 'Секретный заголовок', body: 'секретное тело', locked: true },
      { id: 'n1', now: NOW },
    ).store;
    const snap = notesForWidget(store);
    expect(snap.notes[0].title).toBe('Заблокировано');
    expect(snap.notes[0].title).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(snap.notes[0].title).not.toContain('Секретный');
    expect(snap.notes[0].files).toBe(0);
    expect(snap.notes[0].total).toBe(0);
  });
});
