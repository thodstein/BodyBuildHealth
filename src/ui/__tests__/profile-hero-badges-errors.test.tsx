/**
 * profile-hero-badges-errors.test.tsx — сбой чтения движков не оставляет на
 * плитках hero старые счётчики: бейджи и доступные имена очищаются.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ProfileHero } from '../screens/ProfileScreen_v2/ProfileHero';
import { localIsoDate } from '../../core/local-date';
import { addCoachTask, emptyCoachPlanner, writeCoachPlanner } from '../../engines/coach/coach-planner.engine';
import { addCoachNote, emptyCoachNotes, writeCoachNotes } from '../../engines/coach/coach-notes.engine';

const failReads = vi.hoisted(() => ({ planner: false, notes: false }));

vi.mock('../../engines/coach/coach-planner.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../engines/coach/coach-planner.engine')>();
  return {
    ...actual,
    readCoachPlanner: (storage: Storage | null | undefined) => {
      if (failReads.planner) throw new Error('planner read failed');
      return actual.readCoachPlanner(storage);
    },
  };
});

vi.mock('../../engines/coach/coach-notes.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../engines/coach/coach-notes.engine')>();
  return {
    ...actual,
    readCoachNotes: (storage: Storage | null | undefined) => {
      if (failReads.notes) throw new Error('notes read failed');
      return actual.readCoachNotes(storage);
    },
  };
});

beforeEach(() => {
  failReads.planner = false;
  failReads.notes = false;
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

afterEach(() => {
  cleanup();
  try {
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

describe('ProfileHero — сбой чтения счётчиков', () => {
  it('ошибка чтения скрывает устаревшие бейджи и убирает счётчик из aria-label', async () => {
    const today = localIsoDate();
    writeCoachPlanner(
      localStorage,
      addCoachTask(emptyCoachPlanner(), { title: 'Задача', date: today }, { id: 't1' }).store,
    );
    writeCoachNotes(
      localStorage,
      addCoachNote(emptyCoachNotes(), { title: 'Заметка', dueAt: today }, { id: 'n1' }).store,
    );

    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    await waitFor(() => expect(container.querySelector('[data-quick-badge="calendar"]')?.textContent).toBe('1'));
    await waitFor(() => expect(container.querySelector('[data-quick-badge="notes"]')?.textContent).toBe('1'));

    failReads.planner = true;
    failReads.notes = true;
    fireEvent(window, new Event('focus'));

    await waitFor(() => expect(container.querySelectorAll('[data-quick-badge]')).toHaveLength(0));
    const calendarTile = container.querySelector('.pf-quick-link[data-quick="calendar"]') as HTMLElement;
    const notesTile = container.querySelector('.pf-quick-link[data-quick="notes"]') as HTMLElement;
    expect(calendarTile.getAttribute('aria-label')).not.toContain('Задач на сегодня');
    expect(notesTile.getAttribute('aria-label')).not.toContain('Заметок к сроку');

    // Следующее успешное чтение возвращает счётчики.
    failReads.planner = false;
    failReads.notes = false;
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(container.querySelector('[data-quick-badge="calendar"]')?.textContent).toBe('1'));
    await waitFor(() => expect(container.querySelector('[data-quick-badge="notes"]')?.textContent).toBe('1'));
  });
});
