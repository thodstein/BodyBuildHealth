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
import { parseCsv } from '../../../diary-csv';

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
    const rows = parseCsv(shareState.calls[0].text);
    const header = rows[0];
    expect(header).toContain('Архив');
    const archiveCol = header.indexOf('Архив');
    const archivedRow = rows.find((r) => r[0] === '2020-05-01');
    const liveRow = rows.find((r) => r[0] === todayIso());
    expect(archivedRow).toBeTruthy();
    expect(liveRow).toBeTruthy();
    expect(archivedRow!.join('|')).toContain('архивная');
    expect(archivedRow![archiveCol]).toBe('да');
    expect(liveRow![archiveCol]).toBe('нет');
  });

  it('TXT-отчёт и план включают секцию архива с датой, показателями и заметкой', async () => {
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([entry(todayIso(), { notes: 'свежая' })]));
    localStorage.setItem(
      UNIFIED_HEALTH_ARCHIVE_KEY,
      JSON.stringify([
        entry('2020-05-01', {
          pain: { zones: { knees: 7 }, totalScore: 7 },
          notes: 'архивная заметка',
        }),
      ]),
    );
    renderDiary();
    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Отчёт TXT/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const report = shareState.calls[0].text;
    const disclaimer = '— Сгенерировано приложением, не заменяет консультацию врача. —';
    expect(report).toContain('Архив (записи старше лимита 365): 1');
    expect(report).toContain('в расчёт и план не входят');
    expect(report).toContain('2020-05-01');
    expect(report).toContain('Боль 7/90');
    expect(report).toContain('архивная заметка');
    expect(report.trimEnd().endsWith(disclaimer)).toBe(true);
    expect(report.indexOf('— Архив (')).toBeLessThan(report.lastIndexOf(disclaimer));

    fireEvent.click(screen.getByRole('button', { name: /Экспорт плана/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(2));
    const planText = shareState.calls[1].text;
    expect(planText).toContain('Архив (записи старше лимита 365): 1');
    expect(planText).toContain('в расчёт и план не входят');
    expect(planText).toContain('2020-05-01');
    expect(planText).toContain('архивная заметка');
    expect(planText.trimEnd().endsWith(disclaimer)).toBe(true);
    expect(planText.indexOf('— Архив (')).toBeLessThan(planText.lastIndexOf(disclaimer));
  });

  it('изменение архива без изменения live-записей попадает в экспорт и панель архива', async () => {
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify([entry(todayIso(), { notes: 'свежая' })]));
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify([entry('2020-05-01', { notes: 'старый архив' })]));
    renderDiary();

    localStorage.setItem(
      UNIFIED_HEALTH_ARCHIVE_KEY,
      JSON.stringify([
        entry('2021-06-01', { notes: 'новый архив 1' }),
        entry('2021-07-02', { notes: 'новый архив 2' }),
      ]),
    );

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Отчёт TXT/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const report = shareState.calls[0].text;
    expect(report).toContain('Архив (записи старше лимита 365): 2');
    expect(report).toContain('2021-06-01');
    expect(report).toContain('2021-07-02');
    expect(report).not.toContain('2020-05-01');

    const dialog = openArchive();
    expect(within(dialog).getByText('2021-06-01')).toBeTruthy();
    expect(within(dialog).getByText('2021-07-02')).toBeTruthy();
    expect(within(dialog).queryByText('2020-05-01')).toBeNull();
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

  it('очистка удаляет live, архив, legacy/flags и черновики; undo восстанавливает всё', async () => {
    const liveRows = [entry(todayIso(), { notes: 'live' })];
    const archiveRows = [entry('2020-05-01', { notes: 'archive' })];
    const legacyRaw = JSON.stringify([{ date: '2020-05-01', entries: [] }]);
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify(liveRows));
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify(archiveRows));
    localStorage.setItem('he_symptom_diary', legacyRaw);
    localStorage.setItem('he_health_diary_migrated_v1', '1');
    localStorage.setItem('he_health_diary_symptoms_merged_v1', '1');
    localStorage.setItem('he_draft_health_edit:2020-05-01', '{"notes":"draft"}');
    sessionStorage.setItem('he_draft_health', '{"notes":"session"}');
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Очистить дневник/ }));
    const dialog = await screen.findByRole('dialog', { name: /Очистить единый дневник здоровья/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Очистить' }));

    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBeNull());
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toEqual([]);
    expect(localStorage.getItem('he_symptom_diary')).toBeNull();
    expect(localStorage.getItem('he_health_diary_migrated_v1')).toBeNull();
    expect(localStorage.getItem('he_health_diary_symptoms_merged_v1')).toBeNull();
    expect(localStorage.getItem('he_draft_health_edit:2020-05-01')).toBeNull();
    expect(sessionStorage.getItem('he_draft_health')).toBeNull();
    expect(toasts.some((t) => /Дневник очищен/.test(t.message))).toBe(true);

    const undoBtn = await screen.findByRole('button', { name: /Отменить/ });
    fireEvent.click(undoBtn);
    await waitFor(() => expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]')).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]')).toEqual(archiveRows);
    expect(localStorage.getItem('he_symptom_diary')).toBe(legacyRaw);
    expect(localStorage.getItem('he_health_diary_migrated_v1')).toBe('1');
    expect(localStorage.getItem('he_health_diary_symptoms_merged_v1')).toBe('1');
    expect(localStorage.getItem('he_draft_health_edit:2020-05-01')).toBe('{"notes":"draft"}');
    expect(sessionStorage.getItem('he_draft_health')).toBe('{"notes":"session"}');
  });
});

describe('HealthDiary — undo после переполнения архива (365)', () => {
  const makeDate = (offset: number): string => new Date(Date.UTC(2024, 0, 1 + offset)).toISOString().slice(0, 10);
  const seed365 = () =>
    Array.from({ length: 365 }, (_, i) => entry(makeDate(364 - i), { pain: { zones: { knees: 2 }, totalScore: 2 } }));

  const noDuplicateDates = () => {
    const live = JSON.parse(localStorage.getItem(UNIFIED_HEALTH_KEY) || '[]') as UnifiedHealthEntry[];
    const archive = JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]') as UnifiedHealthEntry[];
    const dates = [...live, ...archive].map((e) => e.date);
    expect(new Set(dates).size).toBe(dates.length);
  };

  it('добавление 366-й записи + undo: live и архив идентичны снимку, дублей нет', async () => {
    const seeded = seed365();
    localStorage.setItem(UNIFIED_HEALTH_KEY, JSON.stringify(seeded));
    const archiveRows = [entry('2019-01-01', { notes: 'old archive' })];
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, JSON.stringify(archiveRows));
    renderDiary();
    const beforeLiveRaw = localStorage.getItem(UNIFIED_HEALTH_KEY);
    const beforeArchiveRaw = localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY);

    fireEvent.click(screen.getByRole('button', { name: '+ Добавить' }));
    fireEvent.click(screen.getByRole('tab', { name: /Нейро/ }));
    fireEvent.click(screen.getByRole('button', { name: /Тревожность/ }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => {
      const archive = JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]') as UnifiedHealthEntry[];
      expect(archive.some((e) => e.date === makeDate(0))).toBe(true);
    });
    fireEvent.click(screen.getByRole('button', { name: /Отменить/ }));
    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBe(beforeLiveRaw));
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBe(beforeArchiveRaw);
    noDuplicateDates();
  });

  it('редактирование записи + undo: live и архив идентичны снимку, дублей нет', async () => {
    const seeded = seed365();
    const liveRaw = JSON.stringify(seeded);
    const archiveRaw = JSON.stringify([entry('2019-01-01', { notes: 'old archive' })]);
    localStorage.setItem(UNIFIED_HEALTH_KEY, liveRaw);
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, archiveRaw);
    renderDiary();

    fireEvent.click(screen.getAllByRole('button', { name: 'Редактировать запись' })[0]);
    fireEvent.change(screen.getByPlaceholderText('Триггеры, лечение, наблюдения'), {
      target: { value: 'правка заметки' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).not.toBe(liveRaw));

    fireEvent.click(screen.getByRole('button', { name: /Отменить/ }));
    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBe(liveRaw));
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBe(archiveRaw);
    noDuplicateDates();
  });

  it('сохранение зон боли за сегодня (366-я запись) + undo: live и архив идентичны снимку', async () => {
    const seeded = seed365();
    const liveRaw = JSON.stringify(seeded);
    const archiveRaw = JSON.stringify([entry('2019-01-01', { notes: 'old archive' })]);
    localStorage.setItem(UNIFIED_HEALTH_KEY, liveRaw);
    localStorage.setItem(UNIFIED_HEALTH_ARCHIVE_KEY, archiveRaw);
    renderDiary();

    fireEvent.click(screen.getByRole('button', { name: /Карта зон боли/ }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить в запись за сегодня/ }));

    await waitFor(() => {
      const archive = JSON.parse(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY) || '[]') as UnifiedHealthEntry[];
      expect(archive.some((e) => e.date === makeDate(0))).toBe(true);
    });
    fireEvent.click(screen.getByRole('button', { name: /Отменить/ }));
    await waitFor(() => expect(localStorage.getItem(UNIFIED_HEALTH_KEY)).toBe(liveRaw));
    expect(localStorage.getItem(UNIFIED_HEALTH_ARCHIVE_KEY)).toBe(archiveRaw);
    noDuplicateDates();
  });
});
