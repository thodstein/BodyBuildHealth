/**
 * reports-screen-archive.test.tsx — комплексный отчёт (ReportsScreen):
 *  - сохраняет сгенерированный отчёт в he_profile_reports (виден в «Архиве» профиля);
 *  - 7д/30д пишут разные записи, повторная генерация не плодит дубли;
 *  - Excel/PDF идут через core/apk-share (copyOrShareText / printHtmlApk),
 *    показывают честный статус и не используют native-hostile API.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import { ReportsScreen } from '../../ReportsScreen';
import { ProfileReportsTab } from '../ProfileReportsTab';
import { localIsoDate } from '../../../../core/local-date';

const { generateMock, copyMock, printMock } = vi.hoisted(() => ({
  generateMock: vi.fn(),
  copyMock: vi.fn(),
  printMock: vi.fn(),
}));

vi.mock('../../../../engines/comprehensive-report.engine', () => ({
  generateComprehensiveReport: generateMock,
}));

vi.mock('../../../../core/apk-share', () => ({
  copyOrShareText: copyMock,
  printHtmlApk: printMock,
  shareOutcomeLabel: (o: string) =>
    o === 'shared'
      ? '📤 Отправлено'
      : o === 'saved'
        ? '💾 Сохранено'
        : o === 'copied'
          ? '📋 Скопировано'
          : '⚠ Не удалось',
}));

function makeReport(type: 'weekly' | 'monthly' = 'weekly') {
  return {
    meta: {
      type,
      dateFrom: type === 'weekly' ? '2026-07-31' : '2026-07-08',
      dateTo: '2026-08-07',
      generatedAt: type === 'weekly' ? '2026-08-07T08:00:00.000Z' : '2026-08-07T08:05:00.000Z',
      userName: 'Тест',
      age: 30,
      sex: 'male' as const,
      period: 'maintenance' as const,
    },
    sections: [
      {
        id: 'weight',
        title: 'Вес',
        icon: '⚖️',
        metrics: [
          {
            label: 'Вес',
            unit: 'кг',
            prev: 80,
            current: 79,
            delta: -1,
            deltaPct: -1.25,
            status: 'normal' as const,
          },
        ],
      },
    ],
    support: {
      course: { isActive: false, startDate: '', weekCurrent: 0, weekTotal: 0, phase: '', substances: [] },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [],
      medications: [],
      monitoring: [{ marker: 'ЛПНП', when: 'раз в 3 мес', targetRange: '< 3.0' }],
      pillBurden: { totalSubstances: 0, pillsPerDay: 0, morning: 0, afternoon: 0, evening: 0, feasibility: 'Низкая' },
      depletionWarnings: [],
      conflicts: [],
    },
    recommendations: [{ section: 'Вес', priority: 'info' as const, text: 'Держать курс' }],
    userNotes: '',
    photos: [],
  };
}

function readArchive(): any[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('he_profile_reports') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

beforeEach(() => {
  localStorage.clear();
  generateMock.mockReset();
  copyMock.mockReset();
  printMock.mockReset();
  generateMock.mockImplementation(async (input: { type: 'weekly' | 'monthly' }) => makeReport(input.type));
  copyMock.mockResolvedValue('copied');
  printMock.mockResolvedValue('saved');
});

afterEach(() => {
  cleanup();
});

describe('ReportsScreen — архив he_profile_reports', () => {
  it('после генерации сохраняет отчёт и он виден в «Архиве» профиля', async () => {
    render(<ReportsScreen />);
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(1);
      expect(arch[0]).toMatchObject({
        id: 'comprehensive-weekly-2026-07-31-2026-08-07',
        type: 'weekly',
        date: '2026-08-07',
        dateFrom: '2026-07-31',
        dateTo: '2026-08-07',
        generatedAt: '2026-08-07T08:00:00.000Z',
      });
    });
    cleanup();

    render(<ProfileReportsTab initialView="archive" />);
    const row = screen.getByRole('listitem', { name: /Открыть архив: Комплексный отчёт/ });
    expect(row.textContent).toContain('07.08.2026');
  });

  it('7д/30д сохраняют разные отчёты, повторная генерация не плодит дубли', async () => {
    localStorage.setItem(
      'he_profile_reports',
      JSON.stringify([
        { id: 'other', date: '2026-01-01' },
        { id: 'comprehensive-weekly-2026-07-31-2026-08-07', date: '2026-07-01' },
      ]),
    );
    render(<ReportsScreen />);
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(2);
      expect(arch[0].id).toBe('comprehensive-weekly-2026-07-31-2026-08-07');
      expect(arch[0].date).toBe('2026-08-07');
    });

    fireEvent.click(screen.getByRole('button', { name: '30д' }));
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(3);
      expect(arch[0].id).toBe('comprehensive-monthly-2026-07-08-2026-08-07');
      expect(arch[1].id).toBe('comprehensive-weekly-2026-07-31-2026-08-07');
    });

    fireEvent.click(screen.getByRole('button', { name: '7д' }));
    await waitFor(() => {
      const arch = readArchive();
      expect(arch).toHaveLength(3);
      expect(arch[0].id).toBe('comprehensive-weekly-2026-07-31-2026-08-07');
    });
  });
});

describe('ReportsScreen — APK-safe выдача', () => {
  it('Excel/PDF идут через apk-share, показывают статус; кнопки 44px', async () => {
    render(<ReportsScreen />);
    const excelBtn = await screen.findByRole('button', { name: /Excel/ });
    const pdfBtn = screen.getByRole('button', { name: /PDF/ });
    expect(excelBtn.style.minHeight).toBe('44px');
    expect(pdfBtn.style.minHeight).toBe('44px');
    expect(screen.getByRole('button', { name: '7д' }).style.minHeight).toBe('44px');
    expect(screen.getByRole('button', { name: '30д' }).style.minHeight).toBe('44px');

    fireEvent.click(excelBtn);
    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(1));
    const [tsv, title] = copyMock.mock.calls[0];
    expect(tsv).toContain('Секция\tМетрика');
    expect(tsv).toContain('Вес');
    expect(title).toBe('Комплексный отчёт');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Скопировано'));
    expect(screen.getByRole('button', { name: /Скопировано/ })).toBeTruthy();

    fireEvent.click(pdfBtn);
    await waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
    const [html, filename, fallback] = printMock.mock.calls[0];
    expect(html).toContain('<!DOCTYPE html>');
    expect(filename).toBe(`health-report-weekly-${localIsoDate()}.html`);
    expect(String(fallback)).toContain('Вес');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Сохранено'));
  });

  it('исходник не использует iframe-печать и navigator.clipboard', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/ui/screens/ReportsScreen.tsx'), 'utf-8');
    expect(src).not.toContain('navigator.clipboard');
    expect(src).not.toContain("createElement('iframe')");
    expect(src).toContain('copyOrShareText');
    expect(src).toContain('printHtmlApk');
  });
});
