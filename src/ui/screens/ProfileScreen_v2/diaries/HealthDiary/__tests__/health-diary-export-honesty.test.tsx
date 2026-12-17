/**
 * health-diary-export-honesty.test.tsx — CSV/HTML-экспорт дневника здоровья:
 * нейтрализация формул/таба/переводов строк и CRLF, экранирование числовых
 * полей в HTML и честный тост при сбое/отказе saveTextFileApk.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  outcome: 'saved' as string,
  rejectNext: false,
  calls: [] as { name: string; text: string; mime?: string }[],
  printCalls: [] as { html: string; filename: string }[],
}));

vi.mock('../../../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../core/apk-share')>();
  return {
    ...actual,
    saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
      shareState.calls.push({ name, text, mime });
      if (shareState.rejectNext) {
        shareState.rejectNext = false;
        throw new Error('share failed');
      }
      return shareState.outcome as 'saved' | 'failed';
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
  UNIFIED_HEALTH_KEY,
  type UnifiedHealthEntry,
} from '../../../../../../engines/health-diary.engine';
import { toastStore, type Toast } from '../../../../../../core/toast';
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

const renderDiary = () =>
  render(<HealthDiary open onClose={noop} diaryKey="health" goals={defaultGoals()} onDataChange={noop} />);

let toasts: Toast[] = [];
let unsub: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetUnifiedHealthDiary();
  shareState.outcome = 'saved';
  shareState.rejectNext = false;
  shareState.calls = [];
  shareState.printCalls = [];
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

const openMenu = () => fireEvent.click(screen.getByRole('button', { name: /••• Ещё/ }));

describe('HealthDiary — CSV: единый слой, CRLF и нейтрализация', () => {
  it('нейтрализует заметки с табом/переводом строки и использует CRLF+BOM', async () => {
    const today = todayIso();
    localStorage.setItem(
      UNIFIED_HEALTH_KEY,
      JSON.stringify([
        entry(today, { notes: '\t=SUM(A1:A2)' }),
        entry('2024-05-01', { notes: '\n=cmd|calc' }),
        entry('2024-04-01', { notes: '=1+1' }),
      ]),
    );
    renderDiary();
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));

    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const csv = shareState.calls[0].text;
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain('\r\n');
    const rows = parseCsv(csv);
    const header = rows[0];
    const notesIdx = header.indexOf('Заметка');
    expect(notesIdx).toBeGreaterThanOrEqual(0);
    const byDate = (date: string) => rows.find((r) => r[0] === date)!;
    const tabNote = byDate(today)[notesIdx];
    const newlineNote = byDate('2024-05-01')[notesIdx];
    const formulaNote = byDate('2024-04-01')[notesIdx];
    expect(tabNote.startsWith("'")).toBe(true);
    expect(tabNote).toContain('=SUM(A1:A2)');
    expect(newlineNote.startsWith("'")).toBe(true);
    expect(newlineNote).toContain('=cmd|calc');
    expect(formulaNote).toBe("'=1+1");
  });
});

describe('HealthDiary — HTML-печать: экранирование числовых/строковых полей', () => {
  it('строковые score/severity/zones экранируются, сырой HTML не попадает в отчёт', async () => {
    const today = todayIso();
    localStorage.setItem(
      UNIFIED_HEALTH_KEY,
      JSON.stringify([
        entry(today, {
          pain: {
            zones: { shoulders: '<img src=x onerror=1>' as unknown as number },
            totalScore: '<script>alert(1)</script>' as unknown as number,
          },
          symptoms: [
            {
              id: 's1',
              name: '<b>sym</b>',
              severity: '<svg onload=1>' as unknown as 1,
            },
          ],
          neuro: { symptoms: {}, totalScore: '<i>n</i>' as unknown as number },
          acne: { areas: {}, totalScore: '<u>a</u>' as unknown as number },
          hemato: { symptoms: {}, totalScore: '<em>h</em>' as unknown as number },
          notes: '<script>notes</script>',
        }),
      ]),
    );
    renderDiary();
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /Печать/ }));

    await waitFor(() => expect(shareState.printCalls).toHaveLength(1));
    const html = shareState.printCalls[0].html;
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('<b>sym');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
    expect(html).toContain('&lt;svg onload=1&gt;/5');
    expect(html).toContain('&lt;b&gt;sym&lt;/b&gt;');
    expect(html).toContain('&lt;script&gt;notes&lt;/script&gt;');
  });
});

describe('HealthDiary — честный исход сохранения TXT/CSV/плана', () => {
  const seedOne = () => {
    localStorage.setItem(
      UNIFIED_HEALTH_KEY,
      JSON.stringify([entry(todayIso(), { pain: { zones: { shoulders: 5 }, totalScore: 5 } })]),
    );
    renderDiary();
  };

  it('saveTextFileApk=failed: CSV, отчёт и план показывают ошибку без успеха', async () => {
    shareState.outcome = 'failed';
    seedOne();

    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить CSV/.test(t.message))).toBe(true),
    );
    expect(toasts.some((t) => t.type === 'success' && /CSV экспортирован/.test(t.message))).toBe(false);

    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /Отчёт TXT/ }));
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить отчёт по здоровью/.test(t.message))).toBe(
        true,
      ),
    );
    expect(toasts.some((t) => t.type === 'success' && /Отчёт по здоровью сохранён/.test(t.message))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Экспорт плана/ }));
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить план улучшений/.test(t.message))).toBe(
        true,
      ),
    );
    expect(toasts.some((t) => t.type === 'success' && /План улучшений экспортирован/.test(t.message))).toBe(false);
  });

  it('reject saveTextFileApk: ошибка вместо успеха', async () => {
    shareState.rejectNext = true;
    seedOne();
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'error' && /Не удалось сохранить CSV/.test(t.message))).toBe(true),
    );
    expect(toasts.some((t) => t.type === 'success' && /CSV экспортирован/.test(t.message))).toBe(false);
  });
});
