/**
 * sleep-diary-archive-sort.test.tsx — панель архива сна, архивы в CSV/HTML
 * и клавиатурно-доступная сортировка таблицы (кнопки + aria-sort, ключ «Заметка»).
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  csv: [] as { name: string; text: string }[],
  html: [] as { name: string; html: string }[],
}));

vi.mock('../../../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../core/apk-share')>();
  return {
    ...actual,
    saveCsvApk: vi.fn(async (name: string, text: string) => {
      shareState.csv.push({ name, text });
      return 'saved' as const;
    }),
    printHtmlApk: vi.fn(async (html: string, name: string) => {
      shareState.html.push({ name, html });
      return 'saved' as const;
    }),
  };
});

import { SleepDiary, SLEEP_DIARY_ARCHIVE_KEY } from '../SleepDiary';
import { defaultGoals } from '../../../diary-helpers';

const KEY = 'he_sleep_diary';
const noop = () => {};

const sleepRow = (date: string, over: Record<string, unknown> = {}) => ({
  date,
  hours: 7.5,
  quality: 4,
  awakenings: 1,
  bedtime: '23:00',
  wakeTime: '07:00',
  notes: '',
  latency: 20,
  caffeineCutoff: '14:00',
  alcohol: false,
  screenTime: 30,
  stressLevel: 5,
  exerciseTiming: '',
  ...over,
});

const renderDiary = () =>
  render(<SleepDiary open onClose={noop} diaryKey="sleep" goals={defaultGoals()} onDataChange={noop} />);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  shareState.csv = [];
  shareState.html = [];
  vi.restoreAllMocks();
});
afterEach(() => cleanup());

describe('SleepDiary — архив сна', () => {
  it('панель «Архив сна» раскрывается кнопкой и показывает дату/часы/качество', () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow('2026-12-10')]));
    localStorage.setItem(
      SLEEP_DIARY_ARCHIVE_KEY,
      JSON.stringify([
        sleepRow('2019-01-01', { hours: 5.5, quality: 2 }),
        sleepRow('2019-01-02', { hours: 6, quality: 3 }),
      ]),
    );
    renderDiary();

    const panel = screen.getByRole('region', { name: 'Архив сна' });
    expect(panel.getAttribute('data-sleep-archive-count')).toBe('2');
    expect(screen.queryByText('2019-01-02')).toBeNull();

    const toggle = screen.getByRole('button', { name: 'Показать архив сна' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const table = within(panel).getByRole('table', { name: 'Записи архива сна' });
    expect(within(table).getByText('2019-01-02')).toBeTruthy();
    expect(within(table).getByText('6 ч')).toBeTruthy();
    expect(within(table).getByText('3/5')).toBeTruthy();
    expect(within(table).getByText('2019-01-01')).toBeTruthy();
    expect(within(table).getByText('5.5 ч')).toBeTruthy();
    expect(within(table).getByText('2/5')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть архив сна' }));
    expect(screen.queryByText('2019-01-02')).toBeNull();
  });

  it('CSV: BOM и нейтрализация формул/таба в заметках', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        sleepRow('2026-12-10', { notes: '=1+1' }),
        sleepRow('2026-12-09', { notes: '\t=SUM(A1:A2)' }),
        sleepRow('2026-12-08', { notes: '+cmd' }),
        sleepRow('2026-12-07', { notes: '-2+3' }),
        sleepRow('2026-12-06', { notes: '@SUM(1,2)' }),
      ]),
    );
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.csv).toHaveLength(1));
    const csv = shareState.csv[0].text;
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain(`"'=1+1"`);
    expect(csv).toContain(`"'\t=SUM(A1:A2)"`);
    expect(csv).toContain(`"'+cmd"`);
    expect(csv).toContain(`"'-2+3"`);
    expect(csv).toContain(`"'@SUM(1,2)"`);
  });

  it('CSV и HTML-печать включают архивные записи с честной пометкой «Архив»', async () => {
    localStorage.setItem(KEY, JSON.stringify([sleepRow('2026-12-10')]));
    localStorage.setItem(SLEEP_DIARY_ARCHIVE_KEY, JSON.stringify([sleepRow('2019-01-01', { hours: 6, quality: 3 })]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.csv).toHaveLength(1));
    const csv = shareState.csv[0].text;
    expect(csv).toContain('"Архив"');
    expect(csv).toContain('"2026-12-10"');
    const archivedLine = csv.split('\n').find((line) => line.includes('"2019-01-01"'));
    expect(archivedLine).toBeTruthy();
    expect(archivedLine!).toContain('"да"');
    const liveLine = csv.split('\n').find((line) => line.includes('"2026-12-10"'));
    expect(liveLine!).toContain('"нет"');

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Печать/ }));
    await waitFor(() => expect(shareState.html).toHaveLength(1));
    const html = shareState.html[0].html;
    expect(html).toContain('2019-01-01');
    expect(html).toContain('В таблицу включены записи архива сна: 1');
    expect(html).toContain('2026-12-10');
  });
});

describe('SleepDiary — сортировка таблицы', () => {
  it('заголовки — кнопки с aria-sort, «Заметки» сортируют по полю «Заметка»', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([sleepRow('2026-12-01', { notes: 'Яблоко' }), sleepRow('2026-12-02', { notes: 'Апельсин' })]),
    );
    const { container } = renderDiary();

    const notesTh = screen.getByRole('columnheader', { name: 'Заметки' });
    expect(notesTh.getAttribute('aria-sort')).toBe('none');
    const notesBtn = within(notesTh).getByRole('button', { name: /Заметки/ });
    expect(notesBtn.tagName).toBe('BUTTON');
    expect(container.querySelector('style')?.textContent || '').toMatch(/\.sleep-sort-btn[^}]*min-height:\s*44px/);

    const rows = () => Array.from(container.querySelectorAll('tbody tr')).slice(0, 2);
    expect(rows()[0].textContent).toContain('2026-12-02');

    fireEvent.click(notesBtn);
    expect(notesTh.getAttribute('aria-sort')).toBe('ascending');
    expect(screen.getByRole('columnheader', { name: 'Дата' }).getAttribute('aria-sort')).toBe('none');
    expect(rows()[0].textContent).toContain('2026-12-02');
    expect(rows()[0].textContent).toContain('Апельсин');
    expect(rows()[1].textContent).toContain('Яблоко');

    fireEvent.click(notesBtn);
    expect(notesTh.getAttribute('aria-sort')).toBe('descending');
    expect(rows()[0].textContent).toContain('Яблоко');
    expect(rows()[1].textContent).toContain('Апельсин');
  });
});
