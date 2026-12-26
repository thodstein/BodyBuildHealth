/**
 * bp-diary-archive-ui.test.tsx — доступ к архиву АД из меню:
 * панель со счётчиком/списком и честным пустым состоянием, закрытие кнопкой,
 * Escape и Android Back; архив попадает в CSV (колонка «Архив») и HTML-печать;
 * очистка чистит архив, undo возвращает live+архив атомарно.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  files: [] as { name: string; text: string }[],
  html: [] as { name: string; html: string }[],
  printOutcome: 'saved' as 'saved' | 'failed' | 'shared' | 'copied',
}));

vi.mock('../../../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../core/apk-share')>();
  return {
    ...actual,
    saveCsvApk: vi.fn(async (name: string, csv: string) => {
      shareState.files.push({ name, text: csv });
      return 'saved' as const;
    }),
    printHtmlApk: vi.fn(async (html: string, name: string) => {
      shareState.html.push({ name, html });
      return shareState.printOutcome;
    }),
  };
});

import { BPDiary } from '../BPDiary';
import { BP_DIARY_ARCHIVE_KEY, type BPEntry } from '../../../../../../core/bp-hr-data';
import { parseCsv } from '../../../diary-csv';
import { runBackInterceptors } from '../../../../../../core/native-bridge';
import { todayIso } from '../../../diary-helpers';
import { toastStore, type Toast } from '../../../../../../core/toast';

const STORAGE_KEY = 'he_bp_diary';
const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};

const liveEntry = (over: Partial<BPEntry> = {}): BPEntry => ({
  id: 'live-1',
  date: todayIso(),
  timestamp: Date.now(),
  systolic: 120,
  diastolic: 80,
  hr: 70,
  timeOfDay: 'morning',
  notes: 'живая запись',
  ...over,
});

const archiveRow = (over: Partial<BPEntry> = {}): BPEntry => ({
  id: 'arch-1',
  date: '2019-01-01',
  timestamp: 1546300800000,
  systolic: 150,
  diastolic: 95,
  hr: 88,
  timeOfDay: 'evening',
  notes: 'старая заметка',
  ...over,
});

const renderDiary = (onClose: () => void = noop) =>
  render(<BPDiary open onClose={onClose} diaryKey="bp" goals={GOALS} onDataChange={noop} />);

const openArchive = () => {
  fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
  fireEvent.click(screen.getByRole('menuitem', { name: /Архив/ }));
};

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  shareState.files = [];
  shareState.html = [];
  shareState.printOutcome = 'saved';
  vi.restoreAllMocks();
  toasts = [];
  unsub = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsub?.();
  unsub = null;
  vi.restoreAllMocks();
});

describe('BPDiary — панель архива', () => {
  it('меню «Архив» открывает панель со счётчиком и списком (дата, время, АД, пульс, заметки)', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();

    expect(screen.queryByRole('region', { name: 'Архив АД' })).toBeNull();
    openArchive();

    const panel = screen.getByRole('region', { name: 'Архив АД' });
    expect(panel.getAttribute('data-bp-archive-count')).toBe('1');
    expect(within(panel).getByText(/В архиве: 1 запись/)).toBeTruthy();
    const table = within(panel).getByRole('table', { name: 'Записи архива АД' });
    expect(within(table).getByText('2019-01-01')).toBeTruthy();
    expect(within(table).getByText('Вечер')).toBeTruthy();
    expect(within(table).getByText('150/95')).toBeTruthy();
    expect(within(table).getByText('88')).toBeTruthy();
    expect(within(table).getByText('старая заметка')).toBeTruthy();
    expect(panel.querySelectorAll('select')).toHaveLength(0);
    expect(panel.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    const close = within(panel).getByRole('button', { name: 'Закрыть архив АД' });
    expect(close.style.minHeight).toBe('44px');
    expect(close.style.minWidth).toBe('44px');
    fireEvent.click(close);
    expect(screen.queryByRole('region', { name: 'Архив АД' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник давления' })).toBeTruthy();
  });

  it('пустой архив показывает честное пустое состояние, а не ложные записи', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    renderDiary();
    openArchive();
    const panel = screen.getByRole('region', { name: 'Архив АД' });
    expect(panel.getAttribute('data-bp-archive-count')).toBe('0');
    expect(within(panel).getByText(/Архив пуст/)).toBeTruthy();
    expect(within(panel).queryByRole('table')).toBeNull();
  });

  it('Escape и Android Back закрывают архив, не закрывая дневник', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    const onClose = vi.fn();
    renderDiary(onClose);

    openArchive();
    expect(screen.getByRole('region', { name: 'Архив АД' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Архив АД' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник давления' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    openArchive();
    expect(screen.getByRole('region', { name: 'Архив АД' })).toBeTruthy();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(screen.queryByRole('region', { name: 'Архив АД' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник давления' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('BPDiary — архив в CSV и HTML', () => {
  it('CSV включает колонку «Архив» и архивную запись с пометкой «да», live — «нет»', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.files).toHaveLength(1));
    const rows = parseCsv(shareState.files[0].text);
    expect(rows[0][rows[0].length - 1]).toBe('Архив');
    const liveRow = rows.find((r) => r.includes(todayIso()))!;
    const archivedRow = rows.find((r) => r.includes('2019-01-01'))!;
    expect(liveRow).toBeTruthy();
    expect(archivedRow).toBeTruthy();
    expect(liveRow[liveRow.length - 1]).toBe('нет');
    expect(archivedRow[archivedRow.length - 1]).toBe('да');
    expect(archivedRow).toContain('150');
    expect(archivedRow).toContain('95');
    expect(archivedRow).toContain('88');
    expect(archivedRow).toContain('старая заметка');
    expect(liveRow).toContain('живая запись');
  });

  it('HTML-печать включает архивные записи, поясняющую строку и экранирует поля', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    localStorage.setItem(
      BP_DIARY_ARCHIVE_KEY,
      JSON.stringify([archiveRow({ notes: 'старая <b>заметка</b> & "кавычки"' })]),
    );
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Печать/ }));
    await waitFor(() => expect(shareState.html).toHaveLength(1));
    const html = shareState.html[0].html;
    expect(html).toContain('<th>Архив</th>');
    expect(html).toContain('2019-01-01');
    expect(html).toContain('150/95');
    expect(html).toContain('Живых (live): 1; в архиве: 1');
    expect(html).toContain('В таблицу включены записи архива АД: 1');
    expect(html).toContain(todayIso());
    expect(html).toContain('120/80');
    expect(html).toContain('&lt;b&gt;заметка&lt;/b&gt; &amp; &quot;кавычки&quot;');
    expect(html).not.toContain('<b>заметка</b>');
  });

  it('неудачная печать показывает честный тост-ошибку, а не молчит', async () => {
    shareState.printOutcome = 'failed';
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Печать/ }));
    await waitFor(() => expect(shareState.html).toHaveLength(1));
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Печать недоступна/.test(t.message))).toBe(true),
    );
  });
});

describe('BPDiary — CSV: запятые/кавычки/формулы', () => {
  it('экранирует значения по RFC 4180, не превращает их в HTML-сущности и нейтрализует формулы', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry({ notes: '=1+1, "цитата" & <b>' })]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.files).toHaveLength(1));
    const raw = shareState.files[0].text;
    expect(raw).not.toContain('&quot;');
    expect(raw).not.toContain('&amp;');
    expect(raw).toContain('""цитата""');
    expect(raw).toContain(`"'=1+1`);
    const rows = parseCsv(raw);
    const liveRow = rows.find((r) => r.includes(todayIso()))!;
    expect(liveRow[liveRow.length - 2]).toBe(`'=1+1, "цитата" & <b>`);
  });
});

describe('BPDiary — undo после архива и фокус панели', () => {
  it('панель архива: фокус и scrollIntoView при открытии, возврат фокуса на «••• Ещё», aria-expanded у пункта меню', async () => {
    const scrollSpy = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollSpy,
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
      localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
      renderDiary();
      const trigger = screen.getByRole('button', { name: '••• Ещё' });

      fireEvent.click(trigger);
      const menuItem = screen.getByRole('menuitem', { name: /Архив/ });
      await waitFor(() => expect(menuItem.getAttribute('aria-expanded')).toBe('false'));
      fireEvent.click(menuItem);

      let panel = screen.getByRole('region', { name: 'Архив АД' });
      await waitFor(() => expect(document.activeElement).toBe(panel));
      expect(scrollSpy).toHaveBeenCalled();

      fireEvent.click(trigger);
      const openedItem = await screen.findByRole('menuitem', { name: /Архив/ });
      await waitFor(() => expect(openedItem.getAttribute('aria-expanded')).toBe('true'));
      fireEvent.click(openedItem);
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив АД' })).toBeNull());
      expect(document.activeElement).toBe(trigger);

      openArchive();
      panel = screen.getByRole('region', { name: 'Архив АД' });
      await waitFor(() => expect(document.activeElement).toBe(panel));
      fireEvent.click(within(panel).getByRole('button', { name: 'Закрыть архив АД' }));
      await waitFor(() => expect(document.activeElement).toBe(trigger));

      openArchive();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Архив АД' })));
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив АД' })).toBeNull());
      expect(document.activeElement).toBe(trigger);

      openArchive();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Архив АД' })));
      act(() => {
        expect(runBackInterceptors()).toBe(true);
      });
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив АД' })).toBeNull());
      expect(document.activeElement).toBe(trigger);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});

describe('BPDiary — очистка и undo архива', () => {
  it('очистка стирает live и архив, undo возвращает оба', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();

    await waitFor(() => expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить дневник давления/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBeNull());
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toEqual([]);

    fireEvent.click(await screen.findByRole('button', { name: /Отменить/ }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toHaveLength(1));
    const archive = JSON.parse(localStorage.getItem(BP_DIARY_ARCHIVE_KEY) || '[]') as BPEntry[];
    expect(archive).toHaveLength(1);
    expect(archive[0].date).toBe('2019-01-01');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')[0].date).toBe(todayIso());
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
  });

  it('quota при очистке: live и архив целы, undo не появляется', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    const archiveRaw = JSON.stringify([archiveRow()]);
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, archiveRaw);
    renderDiary();
    const liveRaw = localStorage.getItem(STORAGE_KEY);
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить дневник давления/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(localStorage.getItem(STORAGE_KEY)).toBe(liveRaw);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBe(archiveRaw);
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });

  it('undo при quota на архиве откатывает live и архив к очищенному состоянию, undo остаётся', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([liveEntry()]));
    localStorage.setItem(BP_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();
    await waitFor(() => expect(screen.getAllByText(/120\/80/).length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить дневник давления/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));
    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    await waitFor(() => expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBeNull());

    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === BP_DIARY_ARCHIVE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });
    fireEvent.click(undoBtn);

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toEqual([]);
    expect(localStorage.getItem(BP_DIARY_ARCHIVE_KEY)).toBeNull();
    expect(screen.queryByText(/150\/95/)).toBeNull();
    // Undo не сбрасывается при ошибке записи — можно повторить попытку.
    expect(screen.getByRole('button', { name: /Отменить/ })).toBeTruthy();
    spy.mockRestore();
  });
});
