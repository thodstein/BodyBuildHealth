/**
 * profile-en-w27-planner.test.tsx — EN-локализация вкладки планировщика (волна 27):
 * (a) RU по умолчанию байт-в-байт, setLocale('en') переводит тулбар/виды/пустые
 *     состояния/быстрый ввод на лету, возврат на ru — обратно;
 * (b) карточка задачи, повтор, приоритет, длительность и snooze-меню — на EN;
 * (c) даты шапки области — через locale (en-US) под en.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { ProfilePlannerTab } from '../ProfilePlannerTab';
import { localIsoDate } from '../../../../core/local-date';
import { toastStore } from '../../../../core/toast';
import { addCoachTask, emptyCoachPlanner, writeCoachPlanner } from '../../../../engines/coach/coach-planner.engine';
import { setLocale } from '../../../../data/interactions-labels';

const shareMock = vi.hoisted(() => ({
  calls: [] as { name: string; text: string; mime: string }[],
  outcome: 'saved' as 'saved' | 'failed' | 'shared' | 'copied',
}));
vi.mock('../../../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    shareMock.calls.push({ name, text, mime: mime ?? '' });
    return shareMock.outcome;
  }),
  shareOutcomeLabel: (o: string, locale?: string) =>
    locale === 'en'
      ? o === 'failed'
        ? '⚠ Failed'
        : o === 'shared'
          ? '📤 Shared'
          : o === 'copied'
            ? '📋 Copied'
            : '💾 Saved'
      : o === 'failed'
        ? '⚠ Не удалось'
        : '💾 Сохранено',
  copyOrShareText: vi.fn(async () => 'copied'),
}));

const today = localIsoDate();

beforeEach(() => {
  localStorage.clear();
  shareMock.calls = [];
  shareMock.outcome = 'saved';
  setLocale('ru');
});

afterEach(() => {
  cleanup();
  try {
    setLocale('ru');
    localStorage.clear();
  } catch {
    /* ignore */
  }
});

const q = (c: HTMLElement, sel: string): HTMLElement => c.querySelector(sel) as HTMLElement;

describe('ProfilePlannerTab — живой EN/RU', () => {
  it('RU по умолчанию → EN на лету → обратно RU: тулбар, виды, пустое состояние, быстрый ввод', () => {
    const { container } = render(<ProfilePlannerTab />);

    // RU-дефолт не изменился.
    expect(q(container, '[data-planner="smart-chip"][data-smart="today"]').textContent).toContain('Сегодня');
    expect(q(container, '[data-planner="view"][data-view="list"]').textContent).toBe('Список');
    expect(q(container, '[data-planner="empty-hint"]').textContent).toContain('На этот день задач нет');
    expect(q(container, '[data-planner="title"]').getAttribute('placeholder')).toMatch(/^Задача на /);
    expect(q(container, '[data-planner="add"]').textContent).toContain('+ Задача');
    expect(q(container, '[data-planner="show-done"]').textContent).toBe('Скрыть сделанные');

    act(() => {
      setLocale('en');
    });

    expect(q(container, '[data-planner="smart-chip"][data-smart="today"]').textContent).toContain('Today');
    expect(q(container, '[data-planner="smart-chip"][data-smart="tomorrow"]').textContent).toContain('Tomorrow');
    expect(q(container, '[data-planner="smart-chip"][data-smart="overdue"]').textContent).toContain('Overdue');
    expect(q(container, '[data-planner="smart-chip"][data-smart="all"]').textContent).toContain('Day');
    expect(q(container, '[data-planner="view"][data-view="list"]').textContent).toBe('List');
    expect(q(container, '[data-planner="view"][data-view="week"]').textContent).toBe('Week');
    expect(q(container, '[data-planner="view"][data-view="kanban"]').textContent).toBe('Kanban');
    expect(q(container, '[data-planner="view"][data-view="matrix"]').textContent).toBe('Matrix');
    expect(q(container, '[data-planner="show-done"]').textContent).toBe('Hide completed');
    expect(q(container, '[data-planner="empty-hint"]').textContent).toContain('No tasks for this day');
    expect(q(container, '[data-planner="title"]').getAttribute('placeholder')).toMatch(/^Task for /);
    expect(q(container, '[data-planner="add"]').textContent).toContain('+ Task');
    expect(q(container, '[data-planner="export-json"]').textContent).toBe('Export JSON');
    expect(q(container, '[data-planner="export-ics"]').textContent).toBe('Export ICS');
    expect(q(container, '[data-planner="import-trigger"]').textContent).toBe('Import from file (JSON/ICS)');
    expect(q(container, '[data-planner="lists-toggle"]').textContent).toContain('+ Lists (0)');
    expect(q(container, '[data-planner="filters"]').textContent).toContain('Smart lists');
    expect(q(container, '[data-planner="sources"]').textContent).toContain('Pull into planner');
    expect(q(container, '[data-planner="source-chip"][data-source="training"]').textContent).toContain('Training');
    expect(q(container, '[data-planner="stats"]').textContent).toContain('Statistics');
    expect(q(container, '[data-planner="stat"][data-stat="today"]').textContent).toContain('Today');
    expect(q(container, '[data-planner="stat"][data-stat="open"]').textContent).toContain('Open');
    expect(q(container, '[data-planner="stats"]').textContent).not.toContain('Статистика');

    // Заголовок области и дата в en-US.
    const expectedDay = new Date(`${today}T00:00:00`).toLocaleDateString('en-US', {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
    });
    expect(q(container, '[data-planner="scope-label"]').textContent).toBe(expectedDay);
    expect(q(container, '[data-planner="day"]').textContent).toContain('0/0 done');

    act(() => {
      setLocale('ru');
    });

    expect(q(container, '[data-planner="smart-chip"][data-smart="today"]').textContent).toContain('Сегодня');
    expect(q(container, '[data-planner="view"][data-view="list"]').textContent).toBe('Список');
    expect(q(container, '[data-planner="empty-hint"]').textContent).toContain('На этот день задач нет');
    expect(q(container, '[data-planner="title"]').getAttribute('placeholder')).toMatch(/^Задача на /);
    expect(q(container, '[data-planner="add"]').textContent).toContain('+ Задача');
    expect(q(container, '[data-planner="show-done"]').textContent).toBe('Скрыть сделанные');
  });

  it('неделя: заголовки «Today/Tomorrow» и дата через формат локали', () => {
    const { container } = render(<ProfilePlannerTab />);
    act(() => {
      setLocale('en');
    });
    fireEvent.click(q(container, '[data-planner="view"][data-view="week"]'));
    expect(q(container, '[data-planner="scope-label"]').textContent).toMatch(/^Week · /);
    const heads = Array.from(container.querySelectorAll('[data-planner="week-day-head"]'));
    expect(heads.length).toBe(7);
    expect(heads[0].textContent).toContain('Today · ');
    expect(heads[1].textContent).toContain('Tomorrow · ');
    expect(heads[0].textContent).toContain('no tasks');
    fireEvent.click(q(container, '[data-planner="view"][data-view="list"]'));
  });

  it('задача с временем: snooze-меню и карточка задачи на EN, переключение обратно на RU', () => {
    writeCoachPlanner(
      localStorage,
      addCoachTask(
        emptyCoachPlanner(),
        {
          title: 'Созвон',
          date: today,
          time: '10:00',
          durationMin: 45,
          note: 'обсудить план',
          reminder: '09:30',
          priority: 'high',
          list: 'work',
          repeat: 'daily',
          tags: ['зал'],
        },
        { id: 't1' },
      ).store,
    );
    const { container } = render(<ProfilePlannerTab />);
    act(() => {
      setLocale('en');
    });

    // Строка задачи и бейджи.
    const row = q(container, '[data-task-id="t1"]');
    expect(row.textContent).toContain('↻ Every day');
    expect(q(container, '[data-task-id="t1"] [data-planner="open"]').getAttribute('aria-label')).toBe('Open task');
    expect(q(container, '[data-task-id="t1"] [data-planner="toggle"]').getAttribute('aria-label')).toBe('Mark as done');
    expect(q(container, '[data-task-id="t1"] [data-planner="pin"]').getAttribute('aria-label')).toBe('Pin task');
    expect(q(container, '[data-task-id="t1"] [data-planner="delete"]').getAttribute('aria-label')).toBe('Delete task');
    expect(q(container, '[data-task-id="t1"] [data-planner="move"]').getAttribute('aria-label')).toBe(
      'Move to next day',
    );

    // Snooze-меню.
    fireEvent.click(q(container, '[data-task-id="t1"] [data-planner="snooze"]'));
    const menu = q(container, '[data-planner="snooze-menu"]');
    expect(menu.getAttribute('aria-label')).toBe('Snooze reminder');
    const labels = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((el) => el.textContent);
    expect(labels).toEqual(
      expect.arrayContaining(['+1 hour', '+3 hours', '+1 day', '+3 days', 'Until morning (09:00)']),
    );
    fireEvent.keyDown(window, { key: 'Escape' });

    // Карточка задачи.
    fireEvent.click(q(container, '[data-task-id="t1"] [data-planner="open"]'));
    const dialog = q(container, '[data-planner="detail"]');
    expect(dialog.getAttribute('aria-label')).toBe('Task: Созвон');
    expect(dialog.textContent).toContain('Task · details');
    expect(q(container, '[data-planner="detail-close"]').textContent).toBe('Close');
    expect(q(container, '[data-planner="detail-title"]').getAttribute('placeholder')).toBe('Title');
    expect(q(container, '[data-planner="detail-note"]').getAttribute('placeholder')).toBe('Note');
    expect(q(container, '[data-planner="detail-priority"]').textContent).toContain('High');
    expect(q(container, '[data-planner="detail-list"]').textContent).toContain('Work');
    expect(q(container, '[data-planner="detail-repeat"]').textContent).toContain('Every day');
    expect(dialog.textContent).toContain('Duration');
    expect(dialog.textContent).toContain('10:00–10:45');
    expect(q(container, '[data-planner="detail-save"]').textContent).toBe('Save');
    expect(q(container, '[data-planner="detail-cancel"]').textContent).toBe('Cancel');
    expect(q(container, '[data-planner="detail-pin"]').textContent).toBe('Pin');
    expect(q(container, '[data-planner="detail-duplicate"]').textContent).toBe('Duplicate');
    expect(q(container, '[data-planner="detail-duration-chip"][data-min="30"]').textContent).toBe('30 min');
    expect(q(container, '[data-planner="detail-duration-chip"][data-min="none"]').textContent).toBe('None');

    act(() => {
      setLocale('ru');
    });
    expect(q(container, '[data-planner="detail"]').textContent).toContain('Задача · подробно');
    expect(q(container, '[data-planner="detail-save"]').textContent).toBe('Сохранить');
    expect(q(container, '[data-planner="detail-priority"]').textContent).toContain('Высокий');
    expect(q(container, '[data-planner="detail-duration-chip"][data-min="30"]').textContent).toBe('30 мин');
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });

  it('EN: импорт JSON с неподдерживаемой версией и экспорт дают английские тосты', async () => {
    const toasts: { type?: string; message: string }[] = [];
    const unsub = toastStore.subscribe((t) => toasts.push({ type: t.type, message: t.message }));
    try {
      const { container } = render(<ProfilePlannerTab />);
      act(() => {
        setLocale('en');
      });

      const input = container.querySelector('[data-planner="import-file"]') as HTMLInputElement;
      const badVersion = new File([JSON.stringify({ version: 99, items: [] })], 'bad.json', {
        type: 'application/json',
      });
      fireEvent.change(input, { target: { files: [badVersion] } });
      await waitFor(() =>
        expect(
          toasts.some((t) => t.type === 'error' && t.message === 'Unsupported planner tasks file version: 99.'),
        ).toBe(true),
      );
      expect(container.querySelector('[data-planner="import-preview"]')).toBeNull();
      expect(toasts.every((t) => !/[А-Яа-яЁё]/.test(t.message))).toBe(true);

      fireEvent.click(q(container, '[data-planner="export-json"]'));
      await waitFor(() => expect(shareMock.calls).toHaveLength(1));
      await waitFor(() =>
        expect(
          toasts.some((t) => t.type === 'success' && t.message.includes('Tasks exported (JSON, 0): 💾 Saved')),
        ).toBe(true),
      );
      expect(shareMock.calls[0].name).toBe(`planner-tasks-${today}.json`);
    } finally {
      unsub();
    }
  });
});
