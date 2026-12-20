/**
 * profile-units-weight-w26.test.tsx — единицы профиля (metric/imperial) вне
 * форм редактирования профиля: дневник веса, чек-ин дня, вкладка дневников,
 * PDF/HTML/XLSX-экспорты и чистые хелперы. Канон хранения остаётся кг/см.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSXNS from 'xlsx';
import { WeightDiary } from '../diaries/WeightDiary/WeightDiary';
import { TodayCheckinCard } from '../TodayCheckinCard';
import { ProfileDiariesTab } from '../ProfileDiariesTab';
import { buildDiariesExportHtml } from '../diary-pdf-export';
import { buildReportXlsxBuffer } from '../report-export';
import { computeSummary, detectAnomalies, targetHit, todayIso } from '../diary-helpers';
import { updateSection, _resetProfileModuleStateForTests } from '../../../../core/profile-manager';
import { activateHomeSpace, _resetDataSpaceCache } from '../../../../core/data-space';
import { memoryStore } from '../../../../engines/weight-photo-store';
import { shiftIsoDate } from '../../../../core/local-date';

const shareState = vi.hoisted(() => ({
  calls: [] as { fn: string; name: string; text: string }[],
}));

vi.mock('../../../../core/apk-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/apk-share')>();
  return {
    ...actual,
    saveCsvApk: vi.fn(async (name: string, text: string) => {
      shareState.calls.push({ fn: 'csv', name, text });
      return 'saved';
    }),
    saveTextFileApk: vi.fn(async (name: string, text: string) => {
      shareState.calls.push({ fn: 'text', name, text });
      return 'saved';
    }),
    printHtmlApk: vi.fn(async () => 'saved'),
  };
});

const XLSX: any = (XLSXNS as any).default || XLSXNS;
const noop = () => {};

function seedProfile(preferredUnits: 'metric' | 'imperial') {
  localStorage.setItem(
    'he_profile_v2',
    JSON.stringify({
      name: 'Тест',
      id: 't1',
      role: 'user',
      settings: {
        personal: { age: 30, sex: 'male', height: 180, weight: 80, bodyFat: 15 },
        training: {},
        pharma: {},
        health: {},
        nutrition: {},
        lifestyle: {},
        system: { preferredUnits },
        goals: {},
        labs: { summary: [] },
        symptoms: { recent: [] },
      },
    }),
  );
  _resetProfileModuleStateForTests();
}

const metricFor = (date: string, over: Record<string, unknown> = {}) => ({
  date,
  sleepHours: 0,
  sleepQuality: 0,
  restingHR: 0,
  hrvMs: 0,
  weightKg: 0,
  waterLiters: 0,
  steps: 0,
  subjectiveEnergy: 0,
  subjectiveSoreness: 0,
  subjectiveStress: 0,
  notes: '',
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  memoryStore.clear();
  shareState.calls = [];
  _resetDataSpaceCache();
  activateHomeSpace();
  _resetDataSpaceCache();
  _resetProfileModuleStateForTests();
  vi.restoreAllMocks();
  window.confirm = vi.fn(() => true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  activateHomeSpace();
  _resetDataSpaceCache();
  _resetProfileModuleStateForTests();
});

const renderWeightDiary = () =>
  render(
    <WeightDiary
      open
      onClose={noop}
      goals={{ sleepHours: 8, weightKg: 75, systolicTarget: 120 }}
      onDataChange={noop}
      diaryKey="weight"
    />,
  );

const weightCellText = () => document.querySelector('td[data-label="Вес"]')?.textContent || '';

describe('WeightDiary — единицы профиля и локальный override', () => {
  it('imperial профиль без he_wd_units_v1: таблица, цель и подсказки в lb', async () => {
    seedProfile('imperial');
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 8, systolicTarget: 120 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80, muscleMass: 36.3 }]));
    renderWeightDiary();

    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));
    expect(weightCellText()).toContain('176.4');
    const goalInput = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    await waitFor(() => expect(goalInput.value).toBe('165.3'));
    expect((screen.getByLabelText('Быстрый ввод веса') as HTMLInputElement).placeholder).toBe('Вес, lb');
    expect(screen.getByRole('radio', { name: 'lb' }).getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).not.toContain('кг/нед');
    // Отсутствие явного выбора не создаёт override при монтировании.
    expect(localStorage.getItem('he_wd_units_v1')).toBeNull();
  });

  it('явный he_wd_units_v1=kg перебивает imperial профиль; переключатель пишет lbs', async () => {
    seedProfile('imperial');
    localStorage.setItem('he_wd_units_v1', 'kg');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    renderWeightDiary();

    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));
    expect(weightCellText()).toContain('80.0');

    const lbRadio = screen.getByRole('radio', { name: 'lb' });
    expect(lbRadio.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(lbRadio);
    expect(localStorage.getItem('he_wd_units_v1')).toBe('lbs');
    await waitFor(() => expect(weightCellText()).toContain('176.4'));
  });

  it('смена preferredUnits в профиле переключает дневник без override', async () => {
    seedProfile('metric');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    renderWeightDiary();

    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));
    expect(weightCellText()).toContain('80.0');

    act(() => {
      updateSection('system', { preferredUnits: 'imperial' });
    });
    await waitFor(() => expect(weightCellText()).toContain('176.4'));
    expect(localStorage.getItem('he_wd_units_v1')).toBeNull();
  });

  it('быстрый ввод и цель в imperial валидируются в lb и пишутся в канон кг', async () => {
    seedProfile('imperial');
    renderWeightDiary();
    await waitFor(() => expect(screen.getByText('Пока нет записей веса')).toBeTruthy());

    const quick = screen.getByLabelText('Быстрый ввод веса') as HTMLInputElement;
    const addBtn = screen.getByRole('button', { name: '+ Записать' }) as HTMLButtonElement;
    fireEvent.change(quick, { target: { value: '30' } });
    expect(addBtn.disabled).toBe(true);
    fireEvent.change(quick, { target: { value: '176.4' } });
    expect(addBtn.disabled).toBe(false);
    fireEvent.click(addBtn);

    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log).toHaveLength(1);
      expect(log[0].weight).toBe(80);
    });
    expect(quick.value).toBe('');

    const goalInput = screen.getByLabelText('Целевой вес') as HTMLInputElement;
    fireEvent.focus(goalInput);
    fireEvent.change(goalInput, { target: { value: '165.3' } });
    fireEvent.blur(goalInput);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('he_diary_goals') || '{}').weightKg).toBe(75);
    });
  });
});

describe('WeightDiary — CSV в imperial: экспорт lb, импорт в канон кг', () => {
  it('CSV-файл помечает weight (lbs) и конвертирует значения; импорт lbs возвращает кг', async () => {
    seedProfile('imperial');
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80 }]));
    renderWeightDiary();
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));

    fireEvent.click(screen.getByRole('button', { name: '••• Ещё' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /CSV-файл/ }));
    await waitFor(() => expect(shareState.calls).toHaveLength(1));
    const csvOut = shareState.calls[0].text;
    expect(csvOut.split('\n')[0]).toContain('weight (lbs)');
    expect(csvOut).toContain('2026-09-01,176.4');

    const input = document.querySelector('input[type="file"][accept=".csv,text/csv"]') as HTMLInputElement;
    const csvIn = 'date,weight (lbs),notes\n2026-09-02,176.4,фунты\n';
    const file = new File([csvIn], 'w.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: async () => csvIn });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);

    await waitFor(() => {
      const log = JSON.parse(localStorage.getItem('he_weight_log') || '[]');
      expect(log.find((e: any) => e.date === '2026-09-02')).toMatchObject({ weight: 80, notes: 'фунты' });
    });
  });
});

describe('Metric-регресс: RU-строки и канон кг не изменились', () => {
  it('TodayCheckinCard/ProfileDiariesTab в metric показывают кг и кг/нед', async () => {
    seedProfile('metric');
    const today = todayIso();
    const weights = [82, 81, 80, 79.5, 79, 78.5, 78];
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify(weights.map((weightKg, i) => metricFor(shiftIsoDate(today, i - 6), { weightKg }))),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: today, weight: 78, bodyFat: 15.5 }]));

    const { unmount } = render(<ProfileDiariesTab />);
    await waitFor(() => expect(document.body.textContent).toContain('78 кг · 15.5%'));
    const card = document.querySelector('.pf-today-checkin') as HTMLElement;
    expect(card.querySelector('[data-stat="lowest-weight"]')?.textContent).toContain('78 кг');
    expect(card.querySelector('.pf-checkin-goal')?.textContent).toContain('Цель: 75 кг · сейчас 78 кг');
    expect(card.querySelector('.pf-checkin-goal')?.textContent).toMatch(/кг\/нед/);
    expect(within(card).getByLabelText('Вес, кг')).toBeTruthy();
    unmount();
  });

  it('WeightDiary в metric сохраняет «кг» в подсказках и цели', async () => {
    seedProfile('metric');
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75 }));
    localStorage.setItem('he_weight_log', JSON.stringify([{ date: '2026-09-01', weight: 80.5 }]));
    renderWeightDiary();
    await waitFor(() => expect(document.querySelector('td[data-label="Дата"]')?.textContent).toContain('2026-09-01'));
    expect(weightCellText()).toContain('80.5');
    expect((screen.getByLabelText('Целевой вес') as HTMLInputElement).value).toBe('75.0');
    expect((screen.getByLabelText('Быстрый ввод веса') as HTMLInputElement).placeholder).toBe('Вес, кг');
    expect(screen.getByRole('radio', { name: 'кг' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('TodayCheckinCard — imperial и pending-форма', () => {
  it('вес/цель/тренд в lb, ввод конвертируется один раз в канон кг', () => {
    seedProfile('imperial');
    const today = todayIso();
    const weights = [82, 81, 80, 79.5, 79, 78.5, 78];
    localStorage.setItem(
      'he_daily_metrics',
      JSON.stringify(
        weights.map((weightKg, i) =>
          metricFor(shiftIsoDate(today, i - 6), { weightKg, sleepHours: 7.5, subjectiveEnergy: 4 }),
        ),
      ),
    );
    localStorage.setItem('he_diary_goals', JSON.stringify({ weightKg: 75, sleepHours: 0, systolicTarget: 0 }));

    const { container } = render(<TodayCheckinCard />);
    const card = container.querySelector('.pf-today-checkin') as HTMLElement;

    expect(card.querySelector('[data-stat="lowest-weight"]')?.textContent).toContain('172 lb');
    const goalText = card.querySelector('.pf-checkin-goal')?.textContent || '';
    expect(goalText).toContain('Цель: 165.3 lb · сейчас 172 lb');
    expect(goalText).toMatch(/lb\/нед/);
    expect(goalText).not.toMatch(/кг/);

    const input = within(card).getByLabelText('Вес, lb') as HTMLInputElement;
    expect(input.value).toBe('172');
    fireEvent.change(input, { target: { value: '176.4' } });
    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));

    const saved = JSON.parse(localStorage.getItem('he_daily_metrics') || '[]').find((m: any) => m.date === today);
    expect(saved.weightKg).toBe(80);
  });

  it('ошибка диапазона веса — в единицах отображения (lb)', () => {
    seedProfile('imperial');
    const { container } = render(<TodayCheckinCard />);
    const card = container.querySelector('.pf-today-checkin') as HTMLElement;
    const input = within(card).getByLabelText('Вес, lb') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '10' } });
    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));

    expect(card.querySelector('.pf-checkin-error')?.textContent).toContain('Вес: укажите от 44.1 до 881.8 lb');
    expect(localStorage.getItem('he_daily_metrics')).toBeNull();
  });

  it('смена единиц профиля пересчитывает pending-форму; сохранение не двоит конверсию', async () => {
    seedProfile('metric');
    const today = todayIso();
    localStorage.setItem('he_daily_metrics', JSON.stringify([metricFor(today, { weightKg: 80, sleepHours: 7 })]));

    const { container } = render(<TodayCheckinCard />);
    const card = container.querySelector('.pf-today-checkin') as HTMLElement;
    const weightInput = () => within(card).getByLabelText(/^Вес, /) as HTMLInputElement;
    expect(weightInput().value).toBe('80');
    expect(weightInput().getAttribute('aria-label')).toBe('Вес, кг');

    act(() => {
      updateSection('system', { preferredUnits: 'imperial' });
    });
    await waitFor(() => expect(weightInput().value).toBe('176.4'));
    expect(weightInput().getAttribute('aria-label')).toBe('Вес, lb');
    expect(card.textContent).toContain('176.4 lb');

    fireEvent.click(within(card).getByRole('button', { name: /Записать чек-ин/ }));
    await waitFor(() => {
      const stored = JSON.parse(localStorage.getItem('he_daily_metrics') || '[]');
      expect(stored[0].weightKg).toBe(80);
    });
  });
});

describe('ProfileDiariesTab — imperial', () => {
  it('вес за сегодня и тренд веса показываются в lb', async () => {
    seedProfile('imperial');
    const today = todayIso();
    localStorage.setItem(
      'he_weight_log',
      JSON.stringify([
        { date: shiftIsoDate(today, -3), weight: 82, bodyFat: 16 },
        { date: today, weight: 80, bodyFat: 15.5 },
      ]),
    );

    render(<ProfileDiariesTab />);
    await waitFor(() => {
      expect(document.body.textContent || '').toContain('176.4 lb · 15.5%');
    });
    await waitFor(() => {
      expect(document.body.textContent || '').toMatch(/Вес Δ -?\d+\.\d+ lb\/нед/);
    });
    expect(document.body.textContent).not.toContain('80 кг · 15.5%');
  });
});

describe('Экспорты и чистые хелперы — единицы профиля', () => {
  it('diary-pdf-export: imperial конвертирует вес/мышцы/талию, metric не меняет заголовки', () => {
    const payload = {
      sleepEntries: [],
      bpEntries: [],
      weights: [{ date: '2026-09-01', weight: 80, muscleMass: 36.3, waistCm: 82 }],
      injectionEntries: [],
      healthEntries: [],
      cardioLog: [],
    };
    seedProfile('imperial');
    const htmlImperial = buildDiariesExportHtml(payload);
    expect(htmlImperial).toContain('Вес (lb)');
    expect(htmlImperial).toContain('Талия (дюйм)');
    expect(htmlImperial).toContain('176.4');
    expect(htmlImperial).toContain('32.3');

    seedProfile('metric');
    const htmlMetric = buildDiariesExportHtml(payload);
    expect(htmlMetric).toContain('<th>Вес</th>');
    expect(htmlMetric).not.toContain('Вес (lb)');
    expect(htmlMetric).toContain('<td>80</td>');
    expect(htmlMetric).toContain('<td>82</td>');
  });

  it('report-export: вес/длина и кг-текст в XLSX следуют units (профиль или параметр)', () => {
    const report = {
      meta: {
        type: 'weekly',
        dateFrom: '2026-07-31',
        dateTo: '2026-08-07',
        generatedAt: '2026-08-07T08:00:00.000Z',
        userName: 'Тест',
        age: 30,
        sex: 'male',
        period: 'maintenance',
      },
      sections: [
        {
          id: 'anthropometry',
          title: 'Антропометрия',
          icon: '📐',
          metrics: [
            {
              label: 'Вес',
              unit: 'кг',
              prev: 80,
              current: 79,
              delta: -1,
              deltaPct: -1.25,
              status: 'normal',
              note: 'Δ: -1.0 кг',
            },
            { label: 'Талия', unit: 'см', prev: 82, current: 81, delta: -1, status: 'normal' },
          ],
        },
      ],
      support: {},
      recommendations: [{ section: 'Вес', priority: 'info', text: 'Сбросить 4.5 кг' }],
      userNotes: '',
    };
    const metricRows = (buffer: Uint8Array) => {
      const wb = XLSX.read(buffer, { type: 'array' });
      return XLSX.utils.sheet_to_json(wb.Sheets['Метрики'], { header: 1, defval: '' }) as any[][];
    };

    seedProfile('imperial');
    const imperial = metricRows(buildReportXlsxBuffer(report as never, { template: 'full' }));
    const wRow = imperial.find((r) => r[1] === 'Вес')!;
    expect(wRow[2]).toBe('lb');
    expect(wRow[3]).toBe(176.4);
    expect(wRow[4]).toBe(174.2);
    expect(wRow[5]).toBe('-2.2');
    expect(String(wRow[8])).toContain('-2.2 lb');
    const waistRow = imperial.find((r) => r[1] === 'Талия')!;
    expect(waistRow[2]).toBe('дюйм');
    expect(waistRow[3]).toBe(32.3);

    seedProfile('metric');
    const metric = metricRows(buildReportXlsxBuffer(report as never, { template: 'full' }));
    const mRow = metric.find((r) => r[1] === 'Вес')!;
    expect(mRow[2]).toBe('кг');
    expect(mRow[3]).toBe(80);
    expect(mRow[4]).toBe(79);
    expect(mRow[5]).toBe('-1');
    expect(String(mRow[8])).toContain('-1.0 кг');
  });

  it('computeSummary / detectAnomalies / targetHit принимают units (metric по умолчанию)', () => {
    const entries = [
      {
        date: '2026-01-08',
        fields: [
          { label: 'Вес', value: '78', unit: 'кг' },
          { label: 'Талия', value: '82', unit: 'см' },
          { label: 'Мышечная масса', value: '36.3', unit: 'кг' },
        ],
      },
      {
        date: '2026-01-01',
        fields: [
          { label: 'Вес', value: '80', unit: 'кг' },
          { label: 'Талия', value: '84', unit: 'см' },
          { label: 'Мышечная масса', value: '36', unit: 'кг' },
        ],
      },
    ];
    const impSummary = computeSummary('weight', entries, 'imperial')!;
    expect(impSummary.find((x) => x.label === 'Текущий')?.value).toBe('172.0 lb');
    expect(impSummary.find((x) => x.label === 'Темп/нед')?.value).toMatch(/lb\/нед$/);
    expect(impSummary.find((x) => x.label === 'Талия')?.value).toContain('дюйм');
    const metricSummary = computeSummary('weight', entries)!;
    expect(metricSummary.find((x) => x.label === 'Текущий')?.value).toBe('78.0 кг');
    expect(metricSummary.find((x) => x.label === 'Темп/нед')?.value).toMatch(/кг\/нед$/);

    const w = (date: string, weight: number) => ({
      date,
      fields: [{ label: 'Вес', value: String(weight), unit: 'кг' }],
    });
    const impIssues = detectAnomalies('weight', [w('2026-01-01', 80), w('2026-01-02', 83)], 'imperial');
    expect(impIssues[0].message).toContain('+6.6 lb');
    expect(detectAnomalies('weight', [w('2026-01-01', 80), w('2026-01-02', 83)])[0].message).toContain('+3.0 кг');

    const hit = targetHit(
      'weight',
      [w(todayIso(), 80.3)],
      { sleepHours: 0, weightKg: 80, systolicTarget: 0 },
      'imperial',
    );
    expect(hit?.details).toContain('lb');
    expect(hit?.details).toContain('177');
  });
});
