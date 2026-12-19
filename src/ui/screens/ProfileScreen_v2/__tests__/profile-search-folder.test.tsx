/**
 * profile-search-folder.test.tsx — глобальный поиск профиля ищет заметки и по
 * имени папки (W24), показывает «Папка: …» и не дублирует выдачу, если текст
 * заметки тоже совпал с запросом.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { searchProfile } from '../profile-search-index';
import { addCoachNote, emptyCoachNotes, writeCoachNotes } from '../../../../engines/coach/coach-notes.engine';
import {
  addCoachNoteFolder,
  emptyCoachNoteFolders,
  writeCoachNoteFoldersChecked,
} from '../../../../engines/coach/coach-notes.engine';

function seedFolder(id: string, name: string) {
  const added = addCoachNoteFolder(emptyCoachNoteFolders(), { name }, { id, now: '2026-12-19T10:00:00.000Z' });
  expect(added.folder?.id).toBe(id);
  expect(writeCoachNoteFoldersChecked(localStorage, added.store)).toBe(true);
  return added.store;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('profile-search-index — поиск заметок по имени папки', () => {
  it('находит заметку по названию папки, показывает «Папка: …» и target note', async () => {
    seedFolder('f_card', 'Кардио');
    let notes = emptyCoachNotes();
    notes = addCoachNote(
      notes,
      { title: 'Утренний чек-лист', body: 'Пульс и самочувствие', folderId: 'f_card' },
      { id: 'n1', now: '2026-12-19T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, notes);

    const out = await searchProfile('кардио', localStorage);
    const group = out.groups.find((g) => g.id === 'notes');
    expect(group).toBeTruthy();
    expect(group!.total).toBe(1);
    expect(group!.items).toHaveLength(1);
    expect(group!.items[0].target).toEqual({ kind: 'note', id: 'n1' });
    expect(group!.items[0].title).toContain('Утренний чек-лист');
    expect(group!.items[0].subtitle).toContain('Папка: Кардио');
  });

  it('если совпали и текст заметки, и имя папки — заметка в выдаче один раз', async () => {
    seedFolder('f_card', 'Кардио');
    let notes = emptyCoachNotes();
    notes = addCoachNote(
      notes,
      { title: 'Кардио утром', body: '20 минут зона 2', folderId: 'f_card' },
      { id: 'n2', now: '2026-12-19T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, notes);

    const out = await searchProfile('кардио', localStorage);
    const group = out.groups.find((g) => g.id === 'notes');
    expect(group?.total).toBe(1);
    expect(group?.items.filter((it) => it.target.kind === 'note' && it.target.id === 'n2')).toHaveLength(1);
  });

  it('заметка без папки по имени папки не находится, а по своему тексту — находится', async () => {
    seedFolder('f_card', 'Кардио');
    let notes = emptyCoachNotes();
    notes = addCoachNote(
      notes,
      { title: 'Список покупок', body: 'Творог, овсянка', folderId: null },
      { id: 'n3', now: '2026-12-19T10:00:00.000Z' },
    ).store;
    writeCoachNotes(localStorage, notes);

    const byFolder = await searchProfile('кардио', localStorage);
    expect(
      byFolder.groups.find((g) => g.id === 'notes')?.items.find((it) => it.target.kind === 'note'),
    ).toBeUndefined();
    const byText = await searchProfile('творог', localStorage);
    const item = byText.groups.find((g) => g.id === 'notes')?.items.find((it) => it.target.kind === 'note');
    expect(item?.target).toEqual({ kind: 'note', id: 'n3' });
    expect(item?.subtitle).not.toContain('Папка:');
  });
});
