/**
 * injection-diary-archive-ui.test.tsx — доступ к архиву инъекций из меню:
 * панель со счётчиком/списком и честным пустым состоянием, закрытие кнопкой,
 * Escape и Android Back; архив попадает в CSV (колонка «Архив») и HTML-печать;
 * очистка чистит архив, undo возвращает его.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  files: [] as { name: string; text: string }[],
  html: [] as { name: string; html: string }[],
}));

vi.mock('../../../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: vi.fn(async (name: string, text: string) => {
      shareState.files.push({ name, text });
      return 'saved' as const;
    }),
    printHtmlApk: vi.fn(async (html: string, name: string) => {
      shareState.html.push({ name, html });
      return 'saved' as const;
    }),
  };
});

import { InjectionDiary } from '../InjectionDiary';
import { INJECTION_DIARY_ARCHIVE_KEY, type InjectionEntry } from '../../../../../../engines/injection-diary.engine';
import { parseCsv } from '../../../diary-csv';
import { runBackInterceptors } from '../../../../../../core/native-bridge';

const STORAGE_KEY = 'he_injection_diary';
const noop = () => {};
const goals = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };

const entry = (over: Partial<InjectionEntry> = {}): InjectionEntry => ({
  id: 'live-1',
  date: '2026-12-10',
  substance: 'Тестостерон энантат',
  dose: '250 мг',
  zone: 'glute_dorsal',
  side: 'left',
  volumeMl: 1,
  needleGauge: '23G',
  technique: 'im',
  painLevel: 2,
  pipLevel: 1,
  swelling: 0,
  redness: false,
  lump: false,
  bruise: false,
  notes: 'живая запись',
  ...over,
});

const archiveRow = (over: Partial<InjectionEntry> = {}): InjectionEntry =>
  entry({
    id: 'arch-1',
    date: '2019-01-01',
    substance: 'Архивный препарат',
    dose: '100 мг',
    zone: 'deltoid_l',
    notes: 'старая заметка',
    ...over,
  });

const renderDiary = (onClose: () => void = noop) =>
  render(<InjectionDiary open onClose={onClose} diaryKey="injection" goals={goals} onDataChange={noop} />);

const openArchive = () => {
  fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
  fireEvent.click(screen.getByRole('menuitem', { name: /Архив/ }));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  shareState.files = [];
  shareState.html = [];
  vi.restoreAllMocks();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('InjectionDiary — панель архива', () => {
  it('меню «Архив» открывает панель со счётчиком и списком (дата, препарат, доза, зона, заметки)', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();

    expect(screen.queryByRole('region', { name: 'Архив инъекций' })).toBeNull();
    openArchive();

    const panel = screen.getByRole('region', { name: 'Архив инъекций' });
    expect(panel.getAttribute('data-injection-archive-count')).toBe('1');
    const table = within(panel).getByRole('table', { name: 'Записи архива инъекций' });
    expect(within(table).getByText('2019-01-01')).toBeTruthy();
    expect(within(table).getByText('Архивный препарат')).toBeTruthy();
    expect(within(table).getByText('100 мг')).toBeTruthy();
    expect(within(table).getByText('Дельтовидная левая')).toBeTruthy();
    expect(within(table).getByText('старая заметка')).toBeTruthy();
    expect(panel.querySelectorAll('select')).toHaveLength(0);
    expect(panel.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    const close = within(panel).getByRole('button', { name: 'Закрыть архив инъекций' });
    expect(close.style.minHeight).toBe('44px');
    expect(close.style.minWidth).toBe('44px');
    fireEvent.click(close);
    expect(screen.queryByRole('region', { name: 'Архив инъекций' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник инъекций' })).toBeTruthy();
  });

  it('пустой архив показывает честное пустое состояние, а не ложные записи', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
    renderDiary();
    openArchive();
    const panel = screen.getByRole('region', { name: 'Архив инъекций' });
    expect(panel.getAttribute('data-injection-archive-count')).toBe('0');
    expect(within(panel).getByText(/Архив пуст/)).toBeTruthy();
    expect(within(panel).queryByRole('table')).toBeNull();
  });

  it('Escape и Android Back закрывают архив, не закрывая дневник', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    const onClose = vi.fn();
    renderDiary(onClose);

    openArchive();
    expect(screen.getByRole('region', { name: 'Архив инъекций' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Архив инъекций' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник инъекций' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    openArchive();
    expect(screen.getByRole('region', { name: 'Архив инъекций' })).toBeTruthy();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    expect(screen.queryByRole('region', { name: 'Архив инъекций' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Дневник инъекций' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('InjectionDiary — архив в CSV и HTML', () => {
  it('CSV включает колонку «Архив» и архивную запись с пометкой «да», live — «нет»', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.files).toHaveLength(1));
    const rows = parseCsv(shareState.files[0].text);
    expect(rows[0][rows[0].length - 1]).toBe('Архив');
    const liveRow = rows.find((r) => r.includes('2026-12-10'))!;
    const archivedRow = rows.find((r) => r.includes('2019-01-01'))!;
    expect(liveRow).toBeTruthy();
    expect(archivedRow).toBeTruthy();
    expect(liveRow[liveRow.length - 1]).toBe('нет');
    expect(archivedRow[archivedRow.length - 1]).toBe('да');
    expect(archivedRow).toContain('Архивный препарат');
    expect(archivedRow).toContain('Дельтовидная левая');
    expect(archivedRow).toContain('старая заметка');
  });

  it('CSV: формулы нейтрализуются, запятые/кавычки экранируются без HTML-сущностей', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([entry({ substance: '=CMD("x")', notes: '=1+1, "кавычки" & <b>' })]),
    );
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.files).toHaveLength(1));
    const csv = shareState.files[0].text;
    expect(csv).not.toContain('&quot;');
    expect(csv).not.toContain('&amp;');
    expect(csv).toContain('""x""');
    const rows = parseCsv(csv);
    const liveRow = rows.find((r) => r.includes('2026-12-10'))!;
    expect(liveRow[1]).toBe(`'=CMD("x")`);
    expect(liveRow[liveRow.length - 2]).toBe(`'=1+1, "кавычки" & <b>`);
  });

  it('HTML-печать включает архивные записи и поясняющую строку', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Печать/ }));
    await waitFor(() => expect(shareState.html).toHaveLength(1));
    const html = shareState.html[0].html;
    expect(html).toContain('<th>Архив</th>');
    expect(html).toContain('2019-01-01');
    expect(html).toContain('Архивный препарат');
    expect(html).toContain('В таблицу включены записи архива инъекций: 1');
    expect(html).toContain('Живых (live): 1; в архиве: 1; всего: 2');
    expect(html).toContain('2026-12-10');
  });
});

describe('InjectionDiary — undo после переполнения архива и фокус панели', () => {
  const makeSeeded = (count: number): InjectionEntry[] =>
    Array.from({ length: count }, (_, i) => {
      const date = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
      return entry({ id: `seed-${i}`, date, substance: `Препарат ${i}`, dose: '100 мг', notes: '' });
    });

  it('overflow-add на 365: undo возвращает live+архив без дублей; удаление live не оставляет архивной копии', async () => {
    const seeded = makeSeeded(365);
    const liveRaw = JSON.stringify(seeded);
    const archiveRaw = JSON.stringify([archiveRow()]);
    localStorage.setItem(STORAGE_KEY, liveRaw);
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, archiveRaw);
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));
    fireEvent.change(screen.getByLabelText('Препарат'), { target: { value: 'Новый препарат' } });
    fireEvent.change(screen.getByLabelText('Доза'), { target: { value: '250 мг' } });
    fireEvent.click(screen.getByRole('button', { name: /^Сохранить$/ }));

    await waitFor(() => {
      const archive = JSON.parse(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY) || '[]') as InjectionEntry[];
      expect(archive.some((e) => e.date === '2024-01-01')).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: /↩ Отменить/ }));
    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY)).toBe(liveRaw));
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBe(archiveRaw);

    const afterUndoLive = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as InjectionEntry[];
    const afterUndoArchive = JSON.parse(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY) || '[]') as InjectionEntry[];
    const liveIds = new Set(afterUndoLive.map((e) => e.id));
    expect(afterUndoArchive.some((e) => liveIds.has(e.id))).toBe(false);

    fireEvent.change(screen.getByLabelText('Поиск по журналу инъекций'), { target: { value: '2024-01-01' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить запись от 2024-01-01' }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить запись инъекции/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toHaveLength(364));
    const archiveAfterDelete = JSON.parse(
      localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY) || '[]',
    ) as InjectionEntry[];
    expect(archiveAfterDelete.map((e) => e.date)).toEqual(['2019-01-01']);
    expect(archiveAfterDelete.some((e) => e.date === '2024-01-01')).toBe(false);
  });

  it('панель архива: фокус и scrollIntoView при открытии, возврат фокуса на «••• Ещё», aria-expanded у пункта меню', async () => {
    const scrollSpy = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollSpy,
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
      localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
      renderDiary();
      const trigger = screen.getByRole('button', { name: '••• Ещё' });

      fireEvent.click(trigger);
      const menuItem = screen.getByRole('menuitem', { name: /Архив/ });
      await waitFor(() => expect(menuItem.getAttribute('aria-expanded')).toBe('false'));
      fireEvent.click(menuItem);

      let panel = screen.getByRole('region', { name: 'Архив инъекций' });
      await waitFor(() => expect(document.activeElement).toBe(panel));
      expect(scrollSpy).toHaveBeenCalled();

      fireEvent.click(trigger);
      const openedItem = await screen.findByRole('menuitem', { name: /Архив/ });
      await waitFor(() => expect(openedItem.getAttribute('aria-expanded')).toBe('true'));
      fireEvent.click(openedItem);
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив инъекций' })).toBeNull());
      expect(document.activeElement).toBe(trigger);

      openArchive();
      panel = screen.getByRole('region', { name: 'Архив инъекций' });
      await waitFor(() => expect(document.activeElement).toBe(panel));
      fireEvent.click(within(panel).getByRole('button', { name: 'Закрыть архив инъекций' }));
      await waitFor(() => expect(document.activeElement).toBe(trigger));

      openArchive();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Архив инъекций' })));
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив инъекций' })).toBeNull());
      expect(document.activeElement).toBe(trigger);

      openArchive();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Архив инъекций' })));
      act(() => {
        expect(runBackInterceptors()).toBe(true);
      });
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Архив инъекций' })).toBeNull());
      expect(document.activeElement).toBe(trigger);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});

describe('InjectionDiary — очистка и undo архива', () => {
  it('очистка стирает live и архив, undo возвращает оба', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, JSON.stringify([archiveRow()]));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить весь журнал инъекций/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBeNull());
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: /↩ Отменить/ }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toHaveLength(1));
    const archive = JSON.parse(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY) || '[]') as InjectionEntry[];
    expect(archive).toHaveLength(1);
    expect(archive[0].date).toBe('2019-01-01');
  });

  it('quota при очистке: live и архив целы, undo не появляется', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([entry()]));
    const archiveRaw = JSON.stringify([archiveRow()]);
    localStorage.setItem(INJECTION_DIARY_ARCHIVE_KEY, archiveRaw);
    renderDiary();
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === STORAGE_KEY) throw new DOMException('QuotaExceededError');
      origSetItem(key, value);
    });

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Удалить весь журнал инъекций/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')).toHaveLength(1));
    expect(localStorage.getItem(INJECTION_DIARY_ARCHIVE_KEY)).toBe(archiveRaw);
    expect(screen.queryByRole('button', { name: /↩ Отменить/ })).toBeNull();
    spy.mockRestore();
  });
});
