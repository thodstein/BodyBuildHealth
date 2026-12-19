/**
 * profile-hero-counters.test.tsx — W22-D: счётчики быстрых переходов hero
 * не показывают фейковый «0», пока динамические импорты движков не разрешились,
 * и честно показывают недоступность при ошибке чтения.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { ProfileHero } from '../ProfileHero';

const ctl = vi.hoisted(() => {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    gate,
    open: () => open(),
    fail: { planner: false, notes: false },
  };
});

vi.mock('../../../../engines/coach/coach-planner.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/coach/coach-planner.engine')>();
  await ctl.gate;
  return {
    ...actual,
    readCoachPlanner: (storage: Storage | null | undefined) => {
      if (ctl.fail.planner) throw new Error('planner read failed');
      return actual.readCoachPlanner(storage);
    },
  };
});

vi.mock('../../../../engines/coach/coach-notes.engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../engines/coach/coach-notes.engine')>();
  await ctl.gate;
  return {
    ...actual,
    readCoachNotes: (storage: Storage | null | undefined) => {
      if (ctl.fail.notes) throw new Error('notes read failed');
      return actual.readCoachNotes(storage);
    },
  };
});

beforeEach(() => {
  ctl.fail.planner = false;
  ctl.fail.notes = false;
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

describe('ProfileHero — счётчики быстрых переходов: загрузка и ошибка', () => {
  it('до разрешения импортов — нейтральный скелет-плейсхолдер, не «0»; после — пусто при нуле', async () => {
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    const loading = Array.from(container.querySelectorAll('[data-quick-badge-state="loading"]'));
    expect(loading).toHaveLength(2);
    expect(loading.map((el) => el.getAttribute('data-quick-counter'))).toEqual(['calendar', 'notes']);
    expect(container.querySelectorAll('[data-quick-badge]')).toHaveLength(0);
    const calendarTile = container.querySelector('.pf-quick-link[data-quick="calendar"]') as HTMLElement;
    const notesTile = container.querySelector('.pf-quick-link[data-quick="notes"]') as HTMLElement;
    expect(calendarTile.getAttribute('aria-label')).not.toContain('Задач на сегодня');
    expect(notesTile.getAttribute('aria-label')).not.toContain('Заметок к сроку');
    expect(calendarTile.getAttribute('aria-label')).not.toContain('счётчик недоступен');

    ctl.open();
    await waitFor(() => expect(container.querySelectorAll('[data-quick-badge-state="loading"]')).toHaveLength(0));
    expect(container.querySelectorAll('[data-quick-badge]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-quick-badge-state="error"]')).toHaveLength(0);
  });

  it('ошибка чтения движков — честный маркер недоступности и aria, без фейкового нуля и бейджей', async () => {
    ctl.fail.planner = true;
    ctl.fail.notes = true;
    const { container } = render(<ProfileHero onSelectTab={() => {}} onNavigate={() => {}} />);
    await waitFor(() => expect(container.querySelectorAll('[data-quick-badge-state="error"]')).toHaveLength(2));
    expect(container.querySelectorAll('[data-quick-badge]')).toHaveLength(0);
    const calendarTile = container.querySelector('.pf-quick-link[data-quick="calendar"]') as HTMLElement;
    const notesTile = container.querySelector('.pf-quick-link[data-quick="notes"]') as HTMLElement;
    expect(calendarTile.getAttribute('aria-label')).toContain('счётчик недоступен');
    expect(notesTile.getAttribute('aria-label')).toContain('счётчик недоступен');
    const marker = calendarTile.querySelector('[data-quick-badge-state="error"]') as HTMLElement | null;
    expect(marker?.textContent).toBe('!');
  });
});
