/**
 * health-diary-archive.test.tsx — UI архива дневника здоровья:
 * меню «Архив» + панель со списком/пустым состоянием, Escape/back закрывают
 * только архив, CSV/HTML-печать включают архив, очистка честно чистит и
 * восстанавливает архив при undo.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  calls: [] as { name: string; text: string; mime?: string }[],
  printCalls: [] as { html: string; filename: string }[],
}));

vi.mock('../../../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
      shareState.calls.push({ name, text, mime });
      return 'saved';
    }),
    printHtmlApk: vi.fn(async (html: string, filename: string) => {
      shareState.printCalls.push({ html, filename });
      return 'saved';
    }),
  };
});

vi.mock('../PainZone3D', () => ({
  PainZone3D: ({ zones }: { zones: Record<string, number> }) => <div data-testid="pz3d">{JSON.stringify(zones)}</div>,
}));

import { HealthDiary } from '../HealthDiary';
import { defaultGoals, todayIso } from '../../../diary-helpers';
import {
  resetUnifiedHealthDiary,
  UNIFIED_HEALTH_ARCHIVE_KEY,
  UNIFIED_HEALTH_KEY,
  type UnifiedHealthEntry,
} from '../../../../../../engines/health-diary.engine';
import { toastStore, type Toast } from '../../../../../../core/toast';
import { runBackInterceptors } from '../../../../../../core/native-bridge';

const noop = () => {};

const entry = (date: string, over: Partial<UnifiedHealthEntry> = {}): UnifiedHealthEntry => ({
  id: `id_${date}`,
  date,
  pain: null,
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  notes: '',
  createdAt: '',
  updatedAt: '',
  ...over,
});

const renderDiary = (onClose: () => void = noop) =>
  render(<HealthDiary open onClose={onClose} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);

const openArchive = () => {
  fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
  fireEvent.click(screen.getByRole('menuitem', { name: /Архив/ }));
  return screen.getByRole('dialog', { name: 'Архив дневника здоровья' });
};

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetUnifiedHealthDiary();
  vi.restoreAllMocks();
  shareState.calls = [];
  shareState.printCalls = [];
  toasts = [];
  unsub = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsub?.();
  unsub = null;
  vi.restoreAllMocks();
});

describe('HealthDiary — архив записей старше 365', () => {
  it('открывает панель из меню «Архив» и показывает дату, сводку и заметку', () => {
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([entry(todayIso())]));
    localStorage.setItem(
      UNIFIED_HEALTH_ARCHIVE_KEY,
      JSON.stringify([
        entry('2020-05-01', {
          pain: { zones: { knees: 7 }, totalScore: 7 },
          symptoms: [{ id: 's1', name: 'Боль в суставах', severity: 3 }],
          notes: 'старая заметка',
        }),
      ]),
    );
    renderDiary();
    expect(
      screen.getByRole('region', { name: 'Архив дневника здоровья' }).getAttribute('data-health-archive-count'),
    ).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    expect(screen.getByRole('menuitem', { name: /Архив \(1\)/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: /Архив \(1\)/ }));
    const dialog = screen.getByRole('dialog', { name: 'Архив дневника здоровья' });
    expect(within(dialog).getByText('2020-05-01')).toBeTruthy();
    expect(within(dialog).getByText(/Боль 7\/90/)).toBeTruthy();
    expect(within(dialog).getByText(/Заметка: старая заметка/)).toBeTruthy();
  });

  it('пустой архив показывает честное сообщение', () => {
    renderDiary();
    const dialog = openArchive();
    expect(within(dialog).getByText(/Архив пуст/)).toBeTruthy();
    expect(within(dialog).getByText(/Записей в архиве: 0/)).toBeTruthy();
  });

  it('Escape, кнопка закрытия и Android Back закрывают только архив, не дневник', async () => {
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify([entry('2020-05-01')]));
    const onClose = vi.fn();
    renderDiary(onClose);

    let dialog = openArchive();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Архив дневника здоровья' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Дневник здоровья' })).toBeTruthy();

    dialog = openArchive();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Закрыть архив' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Архив дневника здоровья' })).toBeNull());

    dialog = openArchive();
    let handled = false;
    act(() => {
      handled = runBackInterceptors();
    });
    expect(handled).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Архив дневника здоровья' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('CSV включает архивные записи с колонкой «Архив»', async () => {
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([entry(todayIso(), { notes: 'свежая' })]));
    localStorage.setItem(
      UNIFIED_HEALTH_ARCHIVE_KEY,
      JSON.stringify([entry('2020-05-01', { notes: 'архивная', updatedAt: '2020-05-01T00:00:00Z' })]),
    );
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));

    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const csv = shareState.calls[0].text;
    expect(csv).toContain('"Архив"');
    expect(csv).toContain('"2020-05-01"');
    expect(csv).toContain('"архивная"');
    expect(csv).toContain('"да"');
    expect(csv).toContain(`"${todayIso()}"`);
    expect(csv).toContain('"нет"');
  });

  it('HTML-печать включает архив и пометку о лимите', async () => {
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([entry(todayIso())]));
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify([entry('2020-05-01', { notes: 'архивная' })]));
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Печать/ }));

    await waitFor(() => expect(shareState.printCalls).toHaveLength(1));
    const html = shareState.printCalls[0].html;
    expect(html).toContain('<th>Архив</th>');
    expect(html).toContain('2020-05-01');
    expect(html).toContain('архивная');
    expect(html).toContain('старше лимита 365');
  });

  it('очистка удаляет live и архив, undo восстанавливает оба', async () => {
    const liveRows = [entry(todayIso(), { notes: 'live' })];
    const archiveRows = [entry('2020-05-01', { notes: 'archive' })];
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify(liveRows));
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify(archiveRows));
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить единый дневник здоровья/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBeNull());
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toEqual([]);
    expect(toasts.some((t) => /Дневник очищен/.test(t.message))).toBe(true);

    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    fireEvent.click(undoBtn);
    await waitFor(() => expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]')).toEqual(archiveRows);
  });
});
