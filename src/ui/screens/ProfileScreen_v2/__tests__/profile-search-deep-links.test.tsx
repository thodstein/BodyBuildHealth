/**
 * profile-search-deep-links.test.tsx — W23-E: deep-link из глобального поиска
 * профиля к конкретной заметке/задаче.
 *
 * Проверяем:
 *  • парсеры subtab в ToolScreenShell (note:/task:/athlete:), включая id со
 *    спецсимволами `:` `/` пробел `?` `#` `%` и безопасный откат на битом вводе;
 *  • NotesScreen/CalendarScreen передают декодированные initialNoteId/initialTask
 *    и перемонтируют вкладку при смене subtab (subtab в key);
 *  • клик по результату поиска отдаёт `note:<encodedId>` / `task:<date>:<encodedId>`,
 *    который round-trip'ится парсерами;
 *  • регрессия athlete:<id> и безопасный откат missing/invalid subtab.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const captured = vi.hoisted(() => ({
  notesMounts: 0,
  plannerMounts: 0,
}));

vi.mock('../ProfileNotesTab', async () => {
  const mod = await import('react');
  const R = ((mod as unknown as { default?: typeof import('react') }).default ?? mod) as typeof import('react');
  return {
    ProfileNotesTab: (props: { initialAthleteId?: string; initialNoteId?: string }) => {
      const mountRef = R.useRef(0);
      if (mountRef.current === 0) mountRef.current = ++captured.notesMounts;
      return R.createElement('div', {
        'data-testid': 'mock-notes-tab',
        'data-mount': String(mountRef.current),
        'data-initial-athlete': props.initialAthleteId ?? '',
        'data-initial-note': props.initialNoteId ?? '',
      });
    },
  };
});

vi.mock('../ProfilePlannerTab', async () => {
  const mod = await import('react');
  const R = ((mod as unknown as { default?: typeof import('react') }).default ?? mod) as typeof import('react');
  return {
    ProfilePlannerTab: (props: { initialAthleteId?: string; initialTask?: { date: string; id: string } | null }) => {
      const mountRef = R.useRef(0);
      if (mountRef.current === 0) mountRef.current = ++captured.plannerMounts;
      return R.createElement('div', {
        'data-testid': 'mock-planner-tab',
        'data-mount': String(mountRef.current),
        'data-initial-athlete': props.initialAthleteId ?? '',
        'data-initial-task': JSON.stringify(props.initialTask ?? null),
      });
    },
  };
});

import { NotesScreen } from '../../NotesScreen';
import { CalendarScreen } from '../../CalendarScreen';
import { athleteIdFromSubTab, noteIdFromSubTab, taskFromSubTab } from '../ToolScreenShell';
import { ProfileScreen_v2 } from '../ProfileScreen_v2';
import { ProfileSearchOverlay } from '../ProfileSearchOverlay';
import { PROFILE_SEARCH_EVENT, searchProfile } from '../profile-search-index';
import { addCoachNote, emptyCoachNotes, writeCoachNotes } from '../../../../engines/coach/coach-notes.engine';
import { addCoachTask, emptyCoachPlanner, writeCoachPlanner } from '../../../../engines/coach/coach-planner.engine';

const SPECIAL_NOTE_ID = 'n:1/a b?c#d%';
const SPECIAL_TASK_ID = 't:1/a b?c#d%';

const overlayEl = () => document.body.querySelector('[data-profile-search-overlay="1"]') as HTMLElement | null;
const inputEl = () => screen.getByRole('combobox') as HTMLInputElement;

function openSearchEvent() {
  fireEvent(window, new CustomEvent(PROFILE_SEARCH_EVENT));
}

async function waitForResult(group: string): Promise<HTMLElement> {
  return await waitFor(() => {
    const el = document.body.querySelector(`[data-search-result="${group}"]`) as HTMLElement | null;
    expect(el, `результат группы ${group}`).not.toBeNull();
    return el as HTMLElement;
  });
}

function seedSpecialFixtures() {
  let notes = emptyCoachNotes();
  notes = addCoachNote(
    notes,
    { title: 'Уникум-заметка поиска', body: 'Тело заметки для deep-link' },
    { id: SPECIAL_NOTE_ID },
  ).store;
  writeCoachNotes(localStorage, notes);

  let planner = emptyCoachPlanner();
  planner = addCoachTask(
    planner,
    { title: 'Уникум-задача поиска', date: '2026-12-10', note: 'Описание задачи' },
    { id: SPECIAL_TASK_ID },
  ).store;
  writeCoachPlanner(localStorage, planner);
}

beforeEach(() => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
  captured.notesMounts = 0;
  captured.plannerMounts = 0;
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
  document.body.style.overflow = '';
});

describe('ToolScreenShell — парсеры subtab note/task/athlete', () => {
  it('note:<encodeURIComponent(id)> декодируется и round-trip’ится для спецсимволов', () => {
    expect(noteIdFromSubTab('note:n1')).toBe('n1');
    expect(noteIdFromSubTab(`note:${encodeURIComponent(SPECIAL_NOTE_ID)}`)).toBe(SPECIAL_NOTE_ID);
    expect(noteIdFromSubTab('note:n%3A1%2Fa%20b%3Fc%23d%25')).toBe(SPECIAL_NOTE_ID);
    expect(noteIdFromSubTab('athlete:a1')).toBeUndefined();
    expect(noteIdFromSubTab('note:')).toBeUndefined();
    expect(noteIdFromSubTab('note:%20')).toBeUndefined();
    expect(noteIdFromSubTab('note:%E0%A4%A')).toBeUndefined();
    expect(noteIdFromSubTab(undefined)).toBeUndefined();
  });

  it('task:<YYYY-MM-DD>:<encodeURIComponent(id)> разбирается, невалидный ввод → undefined', () => {
    expect(taskFromSubTab('task:2026-12-10:t1')).toEqual({ date: '2026-12-10', id: 't1' });
    expect(taskFromSubTab(`task:2026-12-10:${encodeURIComponent(SPECIAL_TASK_ID)}`)).toEqual({
      date: '2026-12-10',
      id: SPECIAL_TASK_ID,
    });
    expect(taskFromSubTab('task:2026-12-10:t%3A1%2Fa%20b%3Fc%23d%25')).toEqual({
      date: '2026-12-10',
      id: SPECIAL_TASK_ID,
    });
    // Невалидные дата/формат/id/кодирование — безопасный откат.
    expect(taskFromSubTab('task:2026-02-31:t1')).toBeUndefined();
    expect(taskFromSubTab('task:2026-13-01:t1')).toBeUndefined();
    expect(taskFromSubTab('task:2026-12-10:')).toBeUndefined();
    expect(taskFromSubTab('task:2026-12-10')).toBeUndefined();
    expect(taskFromSubTab('task:bad:t1')).toBeUndefined();
    expect(taskFromSubTab('task:2026-12-10:%E0%A4%A')).toBeUndefined();
    expect(taskFromSubTab('athlete:a1')).toBeUndefined();
    expect(taskFromSubTab(undefined)).toBeUndefined();
  });

  it('athleteIdFromSubTab сохраняет прежнее поведение', () => {
    expect(athleteIdFromSubTab('athlete:a1')).toBe('a1');
    expect(athleteIdFromSubTab('athlete:a:1')).toBe('a:1');
    expect(athleteIdFromSubTab('athlete:')).toBeUndefined();
    expect(athleteIdFromSubTab('note:n1')).toBeUndefined();
  });
});

describe('NotesScreen — initialNoteId и remount по subtab', () => {
  it('передаёт декодированный initialNoteId и перемонтирует вкладку при смене цели', () => {
    const specialSubTab = `note:${encodeURIComponent(SPECIAL_NOTE_ID)}`;
    const { container, rerender } = render(<NotesScreen initialSubTab={specialSubTab} />);
    const tab = () => container.querySelector('[data-testid="mock-notes-tab"]') as HTMLElement;
    expect(tab().getAttribute('data-initial-note')).toBe(SPECIAL_NOTE_ID);
    expect(tab().getAttribute('data-initial-athlete')).toBe('');
    const firstMount = tab().getAttribute('data-mount');

    rerender(<NotesScreen initialSubTab="note:n2" />);
    expect(tab().getAttribute('data-initial-note')).toBe('n2');
    expect(tab().getAttribute('data-mount')).not.toBe(firstMount);
  });

  it('athlete:<id> regression: фильтр атлета сохранён, initialNoteId пуст', () => {
    const { container } = render(<NotesScreen initialSubTab="athlete:a2" />);
    const tab = container.querySelector('[data-testid="mock-notes-tab"]') as HTMLElement;
    expect(tab.getAttribute('data-initial-athlete')).toBe('a2');
    expect(tab.getAttribute('data-initial-note')).toBe('');
  });

  it('missing/invalid subtab безопасно открывает все заметки без падения', () => {
    const { container, rerender } = render(<NotesScreen />);
    const tab = () => container.querySelector('[data-testid="mock-notes-tab"]') as HTMLElement;
    expect(tab().getAttribute('data-initial-note')).toBe('');
    for (const sub of ['note:', 'note:%E0%A4%A', 'note:%20', 'athlete:', 'unknown-target']) {
      rerender(<NotesScreen initialSubTab={sub} />);
      expect(tab().getAttribute('data-initial-note'), sub).toBe('');
      expect(tab().getAttribute('data-initial-athlete'), sub).toBe('');
    }
  });
});

describe('CalendarScreen — initialTask и remount по subtab', () => {
  it('передаёт декодированный initialTask={date,id} и перемонтирует вкладку при смене цели', () => {
    const specialSubTab = `task:2026-12-10:${encodeURIComponent(SPECIAL_TASK_ID)}`;
    const { container, rerender } = render(<CalendarScreen initialSubTab={specialSubTab} />);
    const tab = () => container.querySelector('[data-testid="mock-planner-tab"]') as HTMLElement;
    expect(JSON.parse(tab().getAttribute('data-initial-task') || 'null')).toEqual({
      date: '2026-12-10',
      id: SPECIAL_TASK_ID,
    });
    expect(tab().getAttribute('data-initial-athlete')).toBe('');
    const firstMount = tab().getAttribute('data-mount');

    rerender(<CalendarScreen initialSubTab="task:2026-12-11:t2" />);
    expect(JSON.parse(tab().getAttribute('data-initial-task') || 'null')).toEqual({
      date: '2026-12-11',
      id: 't2',
    });
    expect(tab().getAttribute('data-mount')).not.toBe(firstMount);
  });

  it('athlete:<id> regression: фильтр атлета сохранён, initialTask null', () => {
    const { container } = render(<CalendarScreen initialSubTab="athlete:a2" />);
    const tab = container.querySelector('[data-testid="mock-planner-tab"]') as HTMLElement;
    expect(tab.getAttribute('data-initial-athlete')).toBe('a2');
    expect(JSON.parse(tab.getAttribute('data-initial-task') || 'null')).toBeNull();
  });

  it('missing/invalid subtab безопасно открывает календарь без выбранной задачи', () => {
    const { container, rerender } = render(<CalendarScreen />);
    const tab = () => container.querySelector('[data-testid="mock-planner-tab"]') as HTMLElement;
    expect(JSON.parse(tab().getAttribute('data-initial-task') || 'null')).toBeNull();
    for (const sub of [
      'task:',
      'task:bad:t1',
      'task:2026-02-31:t1',
      'task:2026-12-10:',
      'task:2026-12-10:%E0%A4%A',
      'note:n1',
    ]) {
      rerender(<CalendarScreen initialSubTab={sub} />);
      expect(JSON.parse(tab().getAttribute('data-initial-task') || 'null'), sub).toBeNull();
      expect(tab().getAttribute('data-initial-athlete'), sub).toBe('');
    }
  });
});

describe('ProfileSearchOverlay — deep-link к заметке/задаче', () => {
  it('searchProfile отдаёт target note/task с id и датой, сохраняя поля результата', async () => {
    seedSpecialFixtures();

    const notesOut = await searchProfile('уникум-заметка', localStorage);
    const noteGroup = notesOut.groups.find((g) => g.id === 'notes');
    expect(noteGroup).toBeTruthy();
    expect(noteGroup!.items[0].id).toBe(`note-${SPECIAL_NOTE_ID}`);
    expect(noteGroup!.items[0].title).toContain('Уникум-заметка');
    expect(noteGroup!.items[0].target).toEqual({ kind: 'note', id: SPECIAL_NOTE_ID });

    const tasksOut = await searchProfile('уникум-задача', localStorage);
    const taskGroup = tasksOut.groups.find((g) => g.id === 'tasks');
    expect(taskGroup).toBeTruthy();
    expect(taskGroup!.items[0].id).toBe(`task-${SPECIAL_TASK_ID}`);
    expect(taskGroup!.items[0].title).toContain('Уникум-задача');
    expect(taskGroup!.items[0].target).toEqual({ kind: 'task', id: SPECIAL_TASK_ID, date: '2026-12-10' });
  });

  it('клик по заметке/задаче шлёт кодированный subtab, который round-trip’ится в initialNoteId/initialTask', async () => {
    seedSpecialFixtures();
    const onNavigate = vi.fn();
    render(<ProfileSearchOverlay onNavigate={onNavigate} />);

    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'уникум-заметка' } });
    fireEvent.click(await waitForResult('notes'));
    const noteSubTab = onNavigate.mock.calls.at(-1)![0] as string;
    expect(noteSubTab).toBe(`note:${encodeURIComponent(SPECIAL_NOTE_ID)}`);
    expect(noteSubTab).toContain('note:n%3A1%2Fa%20b%3Fc%23d%25');
    expect(noteIdFromSubTab(noteSubTab)).toBe(SPECIAL_NOTE_ID);
    await waitFor(() => expect(overlayEl()).toBeNull());

    openSearchEvent();
    await waitFor(() => expect(overlayEl()).not.toBeNull());
    fireEvent.change(inputEl(), { target: { value: 'уникум-задача' } });
    fireEvent.click(await waitForResult('tasks'));
    const taskSubTab = onNavigate.mock.calls.at(-1)![0] as string;
    expect(taskSubTab).toBe(`task:2026-12-10:${encodeURIComponent(SPECIAL_TASK_ID)}`);
    expect(taskSubTab).toContain('task:2026-12-10:t%3A1%2Fa%20b%3Fc%23d%25');
    expect(taskFromSubTab(taskSubTab)).toEqual({ date: '2026-12-10', id: SPECIAL_TASK_ID });
    await waitFor(() => expect(overlayEl()).toBeNull());

    // Переданный из поиска subtab доходит до дочерних вкладок без потерь.
    cleanup();
    const notesView = render(<NotesScreen initialSubTab={noteSubTab} />);
    expect(notesView.container.querySelector('[data-testid="mock-notes-tab"]')?.getAttribute('data-initial-note')).toBe(
      SPECIAL_NOTE_ID,
    );
    cleanup();
    const calendarView = render(<CalendarScreen initialSubTab={taskSubTab} />);
    expect(
      JSON.parse(
        calendarView.container.querySelector('[data-testid="mock-planner-tab"]')?.getAttribute('data-initial-task') ||
          'null',
      ),
    ).toEqual({ date: '2026-12-10', id: SPECIAL_TASK_ID });
  });
});

describe('ProfileScreen_v2 — legacy initialSubTab динамических заметок/задач', () => {
  it('note:<id> перенаправляет onNavigate в «Заметки» с тем же subtab', async () => {
    const onNavigate = vi.fn();
    render(<ProfileScreen_v2 onNavigate={onNavigate} initialSubTab="note:n1" />);
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('note:n1'));
  });

  it('task:<date>:<id> перенаправляет onNavigate в «Календарь» с тем же subtab', async () => {
    const onNavigate = vi.fn();
    render(<ProfileScreen_v2 onNavigate={onNavigate} initialSubTab="task:2026-12-10:t1" />);
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('task:2026-12-10:t1'));
  });
});
