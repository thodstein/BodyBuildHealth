/**
 * cardio-diary-archive.test.tsx — UI архива кардио-дневника:
 * меню «Архив» + inline-панель (фокус/скролл, возврат фокуса, Escape/Back
 * закрывают только панель, честное пустое состояние), архив в CSV/HTML,
 * очистка live+архива и undo по raw-снимкам обоих ключей.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';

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

import { CardioDiary } from '../CardioDiary';
import {
  CARDIO_LOG_KEY,
  CARDIO_LOG_ARCHIVE_KEY,
  CARDIO_LOG_CAP,
  getCardioLogArchived,
  loadCardioLog,
  type CardioLogEntry,
} from '../../../../../../engines/lms/cardio-diary.engine';
import { parseCsv } from '../../../diary-csv';
import { runBackInterceptors } from '../../../../../../core/native-bridge';
import type { DiaryGoals } from '../../../diary-helpers';

const noop = () => {};
const GOALS: DiaryGoals = { sleepHours: 0, weightKg: 0, systolicTarget: 0 };

const entry = (date: string, over: Partial<CardioLogEntry> = {}): CardioLogEntry => ({
  id: `live-${date}`,
  date,
  type: 'zone2',
  durationMin: 30,
  completed: true,
  ...over,
});

const archiveEntry = (over: Partial<CardioLogEntry> = {}): CardioLogEntry =>
  entry('2019-01-01', {
    id: 'arch-1',
    type: 'hiit',
    durationMin: 20,
    distanceKm: 4.2,
    notes: 'старая заметка',
    ...over,
  });

const renderDiary = (onClose: () => void = noop) =>
  render(<CardioDiary open onClose={onClose} diaryKey="cardio" goals={GOALS} onDataChange={noop} />);

const openArchive = () => {
  fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
  fireEvent.click(screen.getByRole('menuitem', { name: /Архив/ }));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  shareState.csv = [];
  shareState.html = [];
  vi.restoreAllMocks();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CardioDiary — панель архива', () => {
  it('меню «Архив» открывает панель со счётчиком и списком (дата, тип, минуты, км, заметки)', () => {
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify([entry('2026-12-10')]));
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify([archiveEntry()]));
    renderDiary();

    expect(screen.queryByRole('region', { name: 'Архив кардио' })).toBeNull();
    openArchive();

    const panel = screen.getByRole('region', { name: 'Архив кардио' });
    expect(panel.getAttribute('data-cardio-archive-count')).toBe('1');
    const table = within(panel).getByRole('table', { name: 'Записи архива кардио' });
    expect(within(table).getByText('2019-01-01')).toBeTruthy();
    expect(within(table).getByText('HIIT')).toBeTruthy();
    expect(within(table).getByText('20 мин')).toBeTruthy();
    expect(within(table).getByText('4.2 км')).toBeTruthy();
    expect(within(table).getByText('старая заметка')).toBeTruthy();
    expect(panel.querySelectorAll('select')).toHaveLength(0);
    expect(panel.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    const close = within(panel).getByRole('button', { name: 'Закрыть архив кардио' });
    expect(close.style.minHeight).toBe('44px');
    expect(close.style.minWidth).toBe('44px');
    fireEvent.click(close);
    expect(screen.queryByRole('region', { name: 'Архив кардио' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Кардио-дневник' })).toBeTruthy();
  });

  it('пустой архив показывает честное пустое состояние, а не ложные записи', () => {
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify([entry('2026-12-10')]));
    renderDiary();
    openArchive();
    const panel = screen.getByRole('region', { name: 'Архив кардио' });
    expect(panel.getAttribute('data-cardio-archive-count')).toBe('0');
    const empty = within(panel).getByRole('status');
    expect(empty.textContent).toContain('Архив пуст');
    expect(empty.textContent).toContain(`старше лимита ${CARDIO_LOG_CAP}`);
    expect(within(panel).queryByRole('table')).toBeNull();
  });

  it('Escape и Android Back закрывают архив, не закрывая дневник', () => {
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify([entry('2026-12-10')]));
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify([archiveEntry()]));
    const onClose = vi.fn();
    renderDiary(onClose);

    openArchive();
    expect(screen.getByRole('region', { name: 'Архив кардио' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Архив кардио' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Кардио-дневник' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    openArchive();
    expect(screen.getByRole('region', { name: 'Архив кардио' })).toBeTruthy();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(screen.queryByRole('region', { name: 'Архив кардио' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Кардио-дневник' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('фокус и scrollIntoView при открытии, возврат фокуса на «••• Ещё», aria-expanded у пункта меню', async () => {
    const scrollSpy = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollSpy,
    });
    try {
      localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify([entry('2026-12-10')]));
      localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify([archiveEntry()]));
      renderDiary();
      const trigger = screen.getByRole('button', { name: '••• Ещё' });

      fireEvent.click(trigger);
      const menuItem = screen.getByRole('menuitem', { name: /Архив/ });
      expect(menuItem.getAttribute('aria-expanded')).toBe('false');
      fireEvent.click(menuItem);

      let panel = screen.getByRole('region', { name: 'Архив кардио' });
      await waitFor(() => expect(document.activeElement).toBe(panel));
      expect(scrollSpy).toHaveBeenCalled();

      fireEvent.click(trigger);
      const openedItem = await screen.findByRole('menuitem', { name: /Архив/ });
      expect(openedItem.getAttribute('aria-expanded')).toBe('true');
      fireEvent.click(openedItem);
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив кардио' })).toBeNull());
      expect(document.activeElement).toBe(trigger);

      openArchive();
      panel = screen.getByRole('region', { name: 'Архив кардио' });
      await waitFor(() => expect(document.activeElement).toBe(panel));
      fireEvent.click(within(panel).getByRole('button', { name: 'Закрыть архив кардио' }));
      await waitFor(() => expect(document.activeElement).toBe(trigger));

      openArchive();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Архив кардио' })));
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив кардио' })).toBeNull());
      expect(document.activeElement).toBe(trigger);

      openArchive();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Архив кардио' })));
      act(() => {
        expect(runBackInterceptors()).toBe(true);
      });
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив кардио' })).toBeNull());
      expect(document.activeElement).toBe(trigger);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});

describe('CardioDiary — архив в CSV и HTML', () => {
  it('CSV включает колонку «Архив», архивную запись с «да» и live с «нет»', async () => {
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify([entry('2026-12-10', { notes: 'свежая' })]));
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify([archiveEntry({ notes: '=1+1 архивная' })]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.csv).toHaveLength(1));
    const rows = parseCsv(shareState.csv[0].text);
    const header = rows[0];
    expect(header).toContain('Дисциплина');
    expect(header[header.length - 1]).toBe('Архив');
    const archiveCol = header.indexOf('Архив');
    const liveRow = rows.find((r) => r[0] === '2026-12-10')!;
    const archivedRow = rows.find((r) => r[0] === '2019-01-01')!;
    expect(liveRow).toBeTruthy();
    expect(archivedRow).toBeTruthy();
    expect(liveRow[archiveCol]).toBe('нет');
    expect(archivedRow[archiveCol]).toBe('да');
    expect(archivedRow).toContain('HIIT');
    expect(archivedRow).toContain('20');
    expect(archivedRow).toContain('4.2');
    expect(archivedRow[header.indexOf('Заметка')]).toBe("'=1+1 архивная");
  });

  it('HTML-печать включает архив, колонку «Архив» и экранирует все поля', async () => {
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify([entry('2026-12-10', { notes: 'свежая <b>заметка</b>' })]));
    localStorage.setItem(
      CARDIO_LOG_ARCHIVE_KEY,
      JSON.stringify([archiveEntry({ notes: '<script>alert("x")</script>' })]),
    );
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Печать/ }));
    await waitFor(() => expect(shareState.html).toHaveLength(1));
    const html = shareState.html[0].html;
    expect(html).toContain('<th>Архив</th>');
    expect(html).toContain('2019-01-01');
    expect(html).toContain('HIIT');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;b&gt;заметка&lt;/b&gt;');
    expect(html).toContain(`В таблицу включены записи архива кардио: 1 (старше лимита ${CARDIO_LOG_CAP})`);
  });
});

describe('CardioDiary — очистка и undo архива', () => {
  it('очистка стирает live и архив, undo возвращает оба raw-снимка', async () => {
    const liveRaw = JSON.stringify([entry('2026-12-10')]);
    const archiveRaw = JSON.stringify([archiveEntry()]);
    localStorage.setItem(CARDIO_LOG_KEY, liveRaw);
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, archiveRaw);
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить кардио-дневник/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(localStorage.getItem(CARDIO_LOG_KEY)).toBeNull());
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBeNull();
    expect(getCardioLogArchived()).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: /Отменить запись/ }));
    await waitFor(() => expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(liveRaw));
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(archiveRaw);
    expect(loadCardioLog()).toHaveLength(1);
    expect(getCardioLogArchived()).toHaveLength(1);
  });

  it('переполнение при добавлении + undo: live и архив возвращаются к исходным raw-снимкам', async () => {
    const seeded = Array.from({ length: CARDIO_LOG_CAP }, (_, i) => {
      const date = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
      return entry(date, { id: `seed-${i}` });
    });
    localStorage.setItem(CARDIO_LOG_KEY, JSON.stringify(seeded));
    localStorage.setItem(CARDIO_LOG_ARCHIVE_KEY, JSON.stringify([archiveEntry()]));
    renderDiary();
    const beforeLiveRaw = localStorage.getItem(CARDIO_LOG_KEY);
    const beforeArchiveRaw = localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY);

    fireEvent.change(screen.getByLabelText('Дата сессии'), { target: { value: '2030-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Записать сессию/ }));
    await waitFor(() => {
      const archive = getCardioLogArchived();
      expect(archive.some((e) => e.id === 'seed-0')).toBe(true);
    });
    expect(loadCardioLog()).toHaveLength(CARDIO_LOG_CAP);

    fireEvent.click(screen.getByRole('button', { name: /Отменить запись/ }));
    await waitFor(() => expect(localStorage.getItem(CARDIO_LOG_KEY)).toBe(beforeLiveRaw));
    expect(localStorage.getItem(CARDIO_LOG_ARCHIVE_KEY)).toBe(beforeArchiveRaw);
    expect(getCardioLogArchived()).toHaveLength(1);
  });
});
