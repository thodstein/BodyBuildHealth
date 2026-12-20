/**
 * diary-tools-apk-share.test.tsx — E4: экспорт/печать DiaryToolsView идут через
 * core/apk-share (APK Documents+Share, web download), без a.download/window.open;
 * статус выдачи показывается честно; полный бэкап — схема v2.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkoutLog, StrengthLogEntry } from '../../../../core/types';

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    saveCsvApk: vi.fn(async () => 'saved'),
    saveTextFileApk: vi.fn(async () => 'saved'),
    printHtmlApk: vi.fn(async () => 'saved'),
  };
});

import { DiaryToolsView } from '../DiaryToolsView';
import { saveCsvApk, saveTextFileApk, printHtmlApk } from '../../../../core/apk-share';

const workout = (date: string): WorkoutLog => ({
  id: `w_${date}`,
  date,
  duration: 60,
  overallRPE: 7,
  recoveryBefore: 5,
  split: 'PPL',
  notes: '',
  exercises: [
    {
      id: `${date}_bench`,
      date,
      exerciseId: 'bench_press',
      exerciseName: 'Жим штанги лёжа',
      isCompound: true,
      weekNumber: 1,
      sets: [{ weight: 80, reps: 8, rir: 2, rpe: 7 }],
      totalVolume: 640,
      estimated1RM: 100,
    },
  ] as StrengthLogEntry[],
});

const hubДляЭкспорта = (historyWorkouts: WorkoutLog[]) =>
  ({
    diary: {},
    historyWorkouts,
    macrocycle: null,
    trainingOutput: null,
    goal: 'bulk',
    level: 'intermediate',
    daysPerWeek: 4,
    splitType: 'auto',
    periodizationType: 'auto',
    mesoLength: 12,
    trainingArchive: [],
    setTrainingArchive: () => {},
    trainingReportGenerated: false,
    setTrainingReportGenerated: () => {},
    measurements: [],
    setMeasurements: () => {},
    dupes: [],
    setDupes: () => {},
    dupesBusy: false,
    setDupesBusy: () => {},
    onRefresh: () => {},
  }) as any;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('DiaryToolsView: APK-share вместо Blob/a.download/window.open', () => {
  it('source-guard: в DiaryToolsView нет a.download/window.open/Blob-ссылок, используется core/apk-share', () => {
    const src = readFileSync(join(process.cwd(), 'src/ui/screens/TrainingScreen_parts/DiaryToolsView.tsx'), 'utf8');
    expect(src).not.toMatch(/a\.download\s*=/);
    expect(src).not.toMatch(/window\.open\s*\(/);
    expect(src).not.toMatch(/URL\.createObjectURL/);
    expect(src).not.toMatch(/new Blob\s*\(/);
    expect(src).not.toMatch(/\balert\s*\(/);
    expect(src).toContain("from '../../../core/apk-share'");
    expect(src).toContain('saveCsvApk(');
    expect(src).toContain('saveTextFileApk(');
    expect(src).toContain('printHtmlApk(');
    expect(src).toContain('shareOutcomeLabel(');
  });

  it('CSV тренировок: saveCsvApk с локальной датой в имени + честный статус', async () => {
    render(<DiaryToolsView hub={hubДляЭкспорта([workout('2026-12-01')])} />);
    fireEvent.click(screen.getByText(/Скачать CSV/));
    await waitFor(() => expect(saveCsvApk).toHaveBeenCalledTimes(1));
    const [name, csv] = vi.mocked(saveCsvApk).mock.calls[0];
    expect(name).toMatch(/^diary_export_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(String(csv)).toContain('date,exercise,set,weight,reps,rpe,rir,notes');
    expect(String(csv)).toContain('Жим штанги лёжа');
    const status = await screen.findByTestId('diary-tools-status');
    expect(status.textContent).toContain('Сохранено');
  });

  it('психо/мобильность/разминка/заминка и вес CSV идут через saveCsvApk', async () => {
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-12-01', weight: 80, bodyFat: 15 }]));
    render(<DiaryToolsView hub={hubДляЭкспорта([workout('2026-12-01')])} />);
    fireEvent.click(screen.getByText('🧠 Скачать психо-чек-ины CSV'));
    fireEvent.click(screen.getByText('🧘 Скачать чек-ины мобильности CSV'));
    fireEvent.click(screen.getByText('🔥 Скачать дневник разминки CSV'));
    fireEvent.click(screen.getByText('❄️ Скачать дневник заминки CSV'));
    fireEvent.click(screen.getByText('📤 Экспорт веса CSV (Google Fit)'));
    await waitFor(() => expect(saveCsvApk).toHaveBeenCalledTimes(5));
    const names = vi.mocked(saveCsvApk).mock.calls.map((c) => c[0]);
    expect(names[0]).toMatch(/^mindset_checks_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(names[1]).toMatch(/^mobility_checks_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(names[2]).toMatch(/^warmup_checks_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(names[3]).toMatch(/^cooldown_checks_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(names[4]).toMatch(/^weight_export_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(String(vi.mocked(saveCsvApk).mock.calls[4][1])).toContain('2026-12-01,80,15');
  });

  it('печатный отчёт 30 дней: printHtmlApk(html, .html, fallbackText), без window.open', async () => {
    render(<DiaryToolsView hub={hubДляЭкспорта([workout('2026-12-01')])} />);
    fireEvent.click(screen.getByText('🖨 Отчёт месяца'));
    await waitFor(() => expect(printHtmlApk).toHaveBeenCalledTimes(1));
    const [html, file, fallback] = vi.mocked(printHtmlApk).mock.calls[0];
    expect(file).toMatch(/^diary_report_30d_\d{4}-\d{2}-\d{2}\.html$/);
    expect(String(html)).toContain('Тренировочный дневник — 30 дней');
    expect(String(html)).not.toContain('window.print');
    expect(String(fallback)).toContain('Тренировок:');
    const status = await screen.findByTestId('diary-tools-status');
    expect(status.textContent).toContain('Сохранено');
  });

  it('полный бэкап: saveTextFileApk с JSON схемой he.diary.backup v2', async () => {
    render(<DiaryToolsView hub={hubДляЭкспорта([workout('2026-12-01')])} />);
    fireEvent.click(screen.getByText('📥 Экспорт'));
    await waitFor(() => expect(saveTextFileApk).toHaveBeenCalledTimes(1));
    const [name, text, mime] = vi.mocked(saveTextFileApk).mock.calls[0];
    expect(name).toMatch(/^diary_backup_\d{4}-\d{2}-\d{2}\.json$/);
    expect(String(mime)).toContain('application/json');
    const parsed = JSON.parse(String(text));
    expect(parsed.schema).toBe('he.diary.backup');
    expect(parsed.version).toBe(2);
    expect(parsed.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(parsed.data.workouts).toHaveLength(1);
    expect(parsed.data.workouts[0].split).toBe('PPL');
    const status = await screen.findByTestId('diary-tools-status');
    expect(status.textContent).toContain('Бэкап v2');
  });
});
