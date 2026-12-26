/**
 * weight-csv.test.tsx — CSV веса: unit-aware экспорт (kg/lbs), semi-colon импорт,
 * строгая дата, нейтрализация формул и честные тосты об исходе/пропущенных строках.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const shareState = vi.hoisted(() => ({
  calls: [] as { name: string; text: string }[],
  outcome: 'saved' as string,
}));

vi.mock('../../../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../core/apk-share')>();
  return {
    ...actual,
    saveCsvApk: vi.fn(async (name: string, text: string) => {
      shareState.calls.push({ name, text });
      return shareState.outcome;
    }),
    printHtmlApk: vi.fn(async () => 'saved'),
  };
});

import { WeightDiary } from '../WeightDiary';
import { parseCsv } from '../../../diary-csv';
import { toastStore, type Toast } from '../../../../../../core/toast';
import { activateHomeSpace, _resetDataSpaceCache } from '../../../../../../core/data-space';

const GOALS = { sleepHours: 8, weightKg: 80, systolicTarget: 120 };
const noop = () => {};
let toasts: Toast[] = [];
let stopToasts: (() => void) | null = null;

const renderDiary = () =>
  render(<WeightDiary open onClose={noop} goals={GOALS} onDataChange={noop} diaryKey="weight" />);

const importCsvText = (text: string) => {
  const input = document.querySelector('input[type="file"][accept=".csv,text/csv"]') as HTMLInputElement;
  expect(input).toBeTruthy();
  const file = new File([text], 'weight.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'text', { value: async () => text });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  _resetDataSpaceCache();
  activateHomeSpace();
  _resetDataSpaceCache();
  shareState.calls = [];
  shareState.outcome = 'saved';
  toasts = [];
  stopToasts = toastStore.subscribe((t) => toasts.push(t));
  vi.restoreAllMocks();
});

afterEach(() => {
  stopToasts?.();
  stopToasts = null;
  cleanup();
  vi.restoreAllMocks();
});

describe('WeightDiary — CSV экспорт', () => {
  it('kg: заголовок weight (kg), формула нейтрализуется, успех — тост', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80.5, notes: '=SUM(A1)' }]));
    renderDiary();
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const csv = shareState.calls[0].text;
    const rows = parseCsv(csv);
    expect(rows[0]).toContain('weight (kg)');
    expect(rows[1][0]).toBe('2026-09-01');
    expect(rows[1][1]).toBe('80.5');
    expect(rows[1][rows[0].length - 1]).toBe("'=SUM(A1)");
    expect(csv).not.toContain(',=SUM(A1)');
    await waitFor(() => expect(toasts.some((t) => t.type === 'success' && /CSV сохранён/.test(t.message))).toBe(true));
  });

  it('lbs: экспорт в фунтах с weight (lbs), ре-импорт возвращает канон кг', async () => {
    localStorage.setItem('he_wd_units_v1', 'lbs');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80.5 }]));
    renderDiary();
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const csv = shareState.calls[0].text;
    const rows = parseCsv(csv);
    expect(rows[0][1]).toBe('weight (lbs)');
    const lbs = Number(rows[1][1]);
    expect(lbs).toBeGreaterThan(170);
    expect(lbs * 0.45359237).toBeCloseTo(80.5, 1);

    // Круг «экспорт → импорт»: дата меняется, чтобы проверить именно конвертацию lbs→kg.
    const reimport = csv.replace('2026-09-01', '2026-09-03');
    importCsvText(reimport);
    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      const row = log.find((e: any) => e.date === '2026-09-03');
      expect(row).toBeTruthy();
      expect(row.weight).toBeCloseTo(80.5, 1);
    });
  });

  it('failed сохранения CSV показывает ошибку, а не успех', async () => {
    shareState.outcome = 'failed';
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    renderDiary();
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));
    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    await waitFor(() => expect(toasts.some((t) => t.type === 'error' && /CSV не сохранён/.test(t.message))).toBe(true));
    expect(toasts.some((t) => t.type === 'success')).toBe(false);
  });
});

describe('WeightDiary — CSV импорт: ;, lbs, строгая дата, честные пропуски', () => {
  it('semicolon + «вес (lbs)» конвертирует в кг, невалидная дата 2026-02-31 пропускается с предупреждением', async () => {
    renderDiary();
    await waitFor(() => expect(screen.getByText('Пока нет записей веса')).toBeTruthy());

    const csv = ['date;weight (lbs);notes', '2026-09-02;176.4;фунты', '2026-02-31;80;битая дата'].join('\n');
    importCsvText(csv);

    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ date: '2026-09-02', notes: 'фунты' });
      expect(log[0].weight).toBeCloseTo(80, 1);
    });
    await waitFor(() =>
      expect(toasts.some((t) => t.type === 'warning' && /Пропущено строк/.test(t.message))).toBe(true),
    );
    const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
    expect(log.some((e: any) => e.date === '2026-02-31')).toBe(false);
  });

  it('дубликаты дат в CSV и существующая запись не плодят строки; заметка с формулой разэкранируется', async () => {
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([{ date: '2026-09-01', weight: 80, bodyFat: 18, notes: 'старая' }]),
    );
    renderDiary();
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    const csv = ['date,weight,notes', '2026-09-01,79.5,', "2026-09-02,78,'=1+1", '2026-09-02,78.5,дубль'].join('\n');
    importCsvText(csv);

    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log).toHaveLength(2);
      const first = log.find((e: any) => e.date === '2026-09-01');
      expect(first).toMatchObject({ weight: 79.5, bodyFat: 18, notes: 'старая' });
      expect(log.find((e: any) => e.date === '2026-09-02')?.weight).toBe(78.5);
    });
    await waitFor(() => {
      const success = toasts.find((t) => t.type === 'success' && /Импортировано/.test(t.message));
      expect(success?.message).toMatch(/2/);
    });
  });
});
