/**
 * profile-diaries-health-archive.test.tsx — quick-add «Здоровье» сохраняет
 * переполнение >365 в архив через движок (атомарный откат обоих ключей),
 * экспорт/импорт/сброс учитывают архив здоровья.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  outcome: 'saved' as string,
  printOutcome: 'saved' as string,
  calls: [] as { name: string; text: string; mime?: string }[],
  printCalls: [] as { name: string; html: string }[],
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
      shareState.calls.push({ name, text, mime });
      return shareState.outcome;
    }),
    printHtmlApk: vi.fn(async (html: string, name: string) => {
      shareState.printCalls.push({ name, html });
      return shareState.printOutcome;
    }),
  };
});

import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { localIsoDate } from '../../../../core/local-date';
import { memoryStore } from '../../../../engines/weight-photo-store';
import {
  resetUnifiedHealthDiary,
  UNIFIED_HEALTH_ARCHIVE_KEY,
  UNIFIED_HEALTH_KEY,
  type UnifiedHealthEntry,
} from '../../../../engines/health-diary.engine';
import { toastStore, type Toast } from '../../../../core/toast';

const makeDate = (offset: number): string => new Date(Date.UTC(2024, 0, 1 + offset)).toISOString().slice(0, 10);

const healthEntry = (date: string, over: Partial<UnifiedHealthEntry> = {}): UnifiedHealthEntry => ({
  id: `id_${date}`,
  date,
  pain: null,
  symptoms: [],
  neuro: null,
  acne: null,
  hemato: null,
  notes: '',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
  ...over,
});

const seed365 = () =>
  Array.from({ length: 365 }, (_, i) => healthEntry(makeDate(i), { pain: { zones: { knees: 2 }, totalScore: 2 } }));

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  memoryStore.clear();
  resetUnifiedHealthDiary();
  shareState.outcome = 'saved';
  shareState.printOutcome = 'saved';
  shareState.calls = [];
  shareState.printCalls = [];
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
  toasts = [];
  unsub = toastStore.subscribe((t) => toasts.push(t));
});

afterEach(() => {
  cleanup();
  unsub?.();
  unsub = null;
  vi.restoreAllMocks();
});

const openHealthQuickAdd = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Быстро добавить' }));
  const menu = screen.getByRole('group', { name: 'Быстрое добавление записи' });
  fireEvent.click(within(menu).getByRole('button', { name: 'Здоровье' }));
  fireEvent.click(screen.getByRole('tab', { name: /Нейро/ }));
  fireEvent.click(screen.getByRole('button', { name: /Тревожность/ }));
};

describe('ProfileDiariesTab — quick-add «Здоровье» и архив >365', () => {
  it('366-я запись не теряется: live 365 новейших, старейшая уходит в архив с мержем существующего', async () => {
    const seeded = seed365();
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify(seeded));
    const oldArchive = [healthEntry('2019-01-01', { notes: 'старый архив' })];
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify(oldArchive));

    render(<ProfileDiariesTab />);
    openHealthQuickAdd();
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toHaveLength(365));
    const live = JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]') as UnifiedHealthEntry[];
    const archive = JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]') as UnifiedHealthEntry[];
    expect(live[0].date).toBe(localIsoDate());
    expect(live.some((e) => e.date === seeded[0].date)).toBe(false);
    expect(archive).toHaveLength(2);
    expect(archive.map((e) => e.date)).toEqual([seeded[0].date, '2019-01-01']);
    const allDates = new Set([...live, ...archive].map((e) => e.date));
    for (const e of seeded) expect(allDates.has(e.date)).toBe(true);
    expect(allDates.has(localIsoDate())).toBe(true);
    expect(allDates.has('2019-01-01')).toBe(true);
  });

  it('quota-сбой live после записи архива откатывает оба ключа и оставляет модалку открытой', async () => {
    const seeded = seed365();
    const seededRaw = JSON.stringify(seeded);
    localStorage.setItem(UNIFIED_HEALTH_KEY, seededRaw);

    render(<ProfileDiariesTab />);
    openHealthQuickAdd();
    const origSetItem = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === UNIFIED_HEALTH_KEY) throw new Error('QuotaExceededError');
      origSetItem(key, value);
    });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(toasts.some((t) => t.type === 'error')).toBe(true));
    expect(toasts.map((t) => t.message).join(' ')).toMatch(/Не удалось сохранить запись/);
    expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBe(seededRaw);
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Запись здоровья' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Отменить/ })).toBeNull();
    spy.mockRestore();
  });
});

describe('ProfileDiariesTab — архив здоровья в экспорте/импорте/сбросе', () => {
  it('экспорт JSON включает he_health_diary_archive', async () => {
    const archiveRows = [healthEntry('2019-01-01', { notes: 'архив' })];
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify(archiveRows));
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Экспорт всех дневников \(JSON\)/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const exported = JSON.parse(shareState.calls[0].text);
    expect(exported.diaries[UNIFIED_HEALTH_ARCHIVE_KEY]).toEqual(archiveRows);
  });

  it('импорт переносит he_health_diary_archive', async () => {
    const archiveRows = [healthEntry('2019-01-01', { notes: 'импорт-архив' })];
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    const input = document.querySelector('input[aria-label="Импорт файла"]') as HTMLInputElement;
    const file = new File(
      [
        JSON.stringify({
          diaries: {
            [UNIFIED_HEALTH_ARCHIVE_KEY]: archiveRows,
            [UNIFIED_HEALTH_KEY]: [healthEntry('2026-09-01')],
          },
        }),
      ],
      'diaries.json',
      { type: 'application/json' },
    );
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    fireEvent.click(await screen.findByRole('button', { name: 'Импортировать' }));

    await waitFor(() => expect(toasts.some((t) => /Дневники импортированы/.test(t.message))).toBe(true));
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]')).toEqual(archiveRows);
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toHaveLength(1);
  });

  it('сброс удаляет архив здоровья, undo его восстанавливает', async () => {
    const liveRows = [healthEntry('2026-09-01')];
    const archiveRows = [healthEntry('2019-01-01', { notes: 'архив' })];
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify(liveRows));
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify(archiveRows));

    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Сбросить всё/ }));
    fireEvent.click(screen.getByRole('button', { name: /Подтвердить сброс/ }));

    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBeNull());
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toEqual([]);

    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    fireEvent.click(undoBtn);
    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).not.toBeNull());
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]')).toEqual(archiveRows);
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toHaveLength(1);
  });

  it('«Печать / HTML» включает архивы сна/веса/инъекций/здоровья с пометкой «Архив»', async () => {
    localStorage.setItem(
      'he_sleep_diary_archive',
      JSON.stringify([{ date: '2019-02-01', hours: 5, quality: 2, notes: 'сон-архив' }]),
    );
    localStorage.setItem(
      'he_weight_log_archive',
      JSON.stringify([{ date: '2019-01-01', weight: 70, notes: 'вес-архив' }]),
    );
    localStorage.setItem(
      'he_injection_diary_archive',
      JSON.stringify([
        { date: '2019-03-01', substance: 'Инж-архив', dose: '1 мл', zone: 'glute_dorsal', notes: 'инж-архив' },
      ]),
    );
    localStorage.setItem(
      UNIFIED_HEALTH_ARCHIVE_KEY,
      JSON.stringify([healthEntry('2019-04-01', { notes: 'здоровье-архив' })]),
    );
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Печать \/ HTML/ }));

    await waitFor(() => expect(shareState.printCalls).toHaveLength(1));
    const html = shareState.printCalls[0].html;
    expect(html).toContain('<th>Архив</th>');
    expect(html).toContain('2019-02-01');
    expect(html).toContain('сон-архив');
    expect(html).toContain('2019-01-01');
    expect(html).toContain('вес-архив');
    expect(html).toContain('2019-03-01');
    expect(html).toContain('Инж-архив');
    expect(html).toContain('инж-архив');
    expect(html).toContain('2019-04-01');
    expect(html).toContain('здоровье-архив');
    expect(html).toContain('<td>да</td>');
  });

  it('сбой печати HTML показывает error-тост, а не успех', async () => {
    shareState.printOutcome = 'failed';
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([healthEntry('2026-09-01')]));
    render(<ProfileDiariesTab />);
    fireEvent.click(screen.getByText('Данные'));
    fireEvent.click(screen.getByRole('button', { name: /Печать \/ HTML/ }));

    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Не удалось открыть печать всех дневников/.test(t.message))).toBe(
        true,
      ),
    );
    expect(toasts.some((t) => t.type === 'success' && /HTML готов/.test(t.message))).toBe(false);
  });
});
