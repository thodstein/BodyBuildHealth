/**
 * exports-en-w27.test.ts — волна 27: английский вариант экспортов
 * (комплексный HTML-отчёт, PDF-экспорт дневников, лист отчёта тренеру)
 * и неизменность RU-дефолта / метрики.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createElement } from 'react';
import { render, cleanup, fireEvent, waitFor, act } from '@testing-library/react';

const dbMock = vi.hoisted(() => ({
  readSpaceStores: vi.fn(async (_spaceId: string) => ({}) as Record<string, unknown[]>),
}));
vi.mock('../../core/db', () => ({
  readSpaceStores: (spaceId: string) => dbMock.readSpaceStores(spaceId),
  writeSpaceStores: vi.fn(async () => undefined),
  spaceDbRecordCount: vi.fn(async () => 0),
  listSpaceDatabaseIds: vi.fn(async () => null),
}));

const shareMock = vi.hoisted(() => ({
  saved: [] as { name: string; text: string; mime?: string }[],
  printed: [] as string[],
}));
vi.mock('../../core/apk-share', () => ({
  saveTextFileApk: vi.fn(async (name: string, text: string, mime?: string) => {
    shareMock.saved.push({ name, text, mime });
    return 'saved';
  }),
  saveBlobApk: vi.fn(async () => 'saved'),
  printHtmlApk: vi.fn(async (html: string, name: string) => {
    shareMock.printed.push(`${name}\n${html}`);
    return 'saved';
  }),
  copyOrShareText: vi.fn(async () => 'copied'),
  shareOutcomeLabel: (o: string) => `[${o}]`,
}));

import { generateComprehensiveReportHTML, reportGoalLabel, reportPeriodLabel } from '../comprehensive-report-html';
import type { ComprehensiveReport } from '../comprehensive-report.engine';
import { buildDiariesExportHtml } from '../../ui/screens/ProfileScreen_v2/diary-pdf-export';
import { CoachReportSheet } from '../../ui/screens/ProfileScreen_v2/CoachReportSheet';
import { addCoachAthlete, emptyCoachState } from '../coach/coach-mode.engine';
import { setLocale } from '../../data/interactions-labels';

const PHOTO_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeReport(): ComprehensiveReport {
  return {
    meta: {
      type: 'weekly',
      dateFrom: '2026-07-26',
      dateTo: '2026-08-02',
      generatedAt: '2026-08-02T10:00:00.000Z',
      userName: 'Ivan',
      age: 30,
      sex: 'male',
      period: 'cut',
      courseWeek: 3,
      coursePhase: 'Bulk',
    },
    sections: [
      {
        id: 'anthropometry',
        title: 'Anthropometry',
        icon: '📐',
        metrics: [
          {
            label: 'Weight',
            unit: 'кг',
            prev: 80,
            current: 78.5,
            delta: -1.5,
            deltaPct: -1.9,
            trend: 'down',
            status: 'normal',
          },
          {
            label: 'Waist',
            unit: 'см',
            prev: 82,
            current: 81,
            delta: -1,
            deltaPct: -1.2,
            trend: 'down',
            status: 'normal',
          },
          {
            label: 'Muscle volume',
            unit: 'кг',
            current: 'Chest 12.3t',
          },
        ],
      },
      {
        id: 'labs',
        title: 'Labs',
        icon: '🧪',
        metrics: [
          {
            label: 'LDL',
            unit: 'U/L',
            prev: 20,
            current: 35,
            delta: 15,
            deltaPct: 75,
            trend: 'up',
            status: 'warning',
          },
          {
            label: 'CRP',
            unit: 'mg/L',
            prev: 10,
            current: 0.5,
            bound: '<',
            delta: null,
            trend: 'new',
            unproven: 'bound',
          },
        ],
      },
    ],
    support: {
      course: {
        isActive: true,
        startDate: '2026-01-01',
        weekCurrent: 3,
        weekTotal: 16,
        phase: 'Bulk',
        substances: [
          {
            id: 'testosterone',
            name: 'Testosterone',
            doseDisplay: '250 mg/week',
            route: 'inject',
            frequency: '1x/week',
            startWeek: 1,
            endWeek: 12,
            isAAS: true,
            className: 'AAS',
          },
        ],
      },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [{ id: 'vit-d', name: 'Vitamin D', doseMg: 5000, unit: 'IU', source: 'profile' }],
      medications: [{ id: 'med-1', name: 'Medicine', doseMg: 10, unit: 'mg', frequency: '2x/day', source: 'profile' }],
      monitoring: [{ marker: 'Lipids', when: 'Every 4 weeks', targetRange: 'LDL < 3.0' }],
      pillBurden: { totalSubstances: 3, pillsPerDay: 4, morning: 2, afternoon: 1, evening: 1, feasibility: 'Low' },
      depletionWarnings: [{ depleter: 'Testosterone', depleted: 'Magnesium', recommendation: 'Add magnesium' }],
      conflicts: [{ a: 'Zinc', b: 'Copper', effect: 'Competition', severity: 'moderate', advice: 'Space doses' }],
    },
    userNotes: 'Note for the doctor',
    recommendations: [
      { section: 'Liver', priority: 'warning', text: 'Take care' },
      { section: 'General', priority: 'info', text: 'All good' },
    ],
    pedRisk: {
      riskBefore: 500,
      riskAfter: 300,
      supportScore: 40,
      systemBreakdown: {},
      mechanismDetail: [],
      subs: ['Omega-3'],
      timestamp: 0,
    },
    trends: {
      weightWeekly: [{ week: 'W1', kg: 82.4 }],
      hrvWeekly: [{ week: 'W1', avg: 62.4 }],
      volumeWeekly: [{ week: 'W1', tonnes: 12.5 }],
      riskWeekly: [{ week: 'W1', score: 410 }],
    },
    photos: [{ date: '2026-08-01', dataUrl: PHOTO_DATA_URL, angle: 'front', label: 'Front' }],
  };
}

describe('comprehensive-report-html: EN-вывод и imperial (волна 27)', () => {
  it('reportPeriodLabel/reportGoalLabel: RU-дефолт и EN-подписи', () => {
    expect(reportPeriodLabel('7d')).toBe('Неделя 7д');
    expect(reportPeriodLabel('30d')).toBe('Месяц 30д');
    expect(reportPeriodLabel('90d')).toBe('Период 90д');
    expect(reportPeriodLabel('custom')).toBe('Произвольный период');
    expect(reportPeriodLabel('7d', 'en')).toBe('Week 7d');
    expect(reportPeriodLabel('30d', 'en')).toBe('Month 30d');
    expect(reportPeriodLabel('90d', 'en')).toBe('Period 90d');
    expect(reportPeriodLabel('custom', 'en')).toBe('Custom period');
    expect(reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-08' }, 'en')).toBe(
      'Custom period · 08/01/2026 — 08/08/2026',
    );
    expect(
      reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-08', periodMode: '7d' }, 'en'),
    ).toBe('Week 7d');
    expect(reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-08' })).toBe(
      'Произвольный период · 01.08.2026 — 08.08.2026',
    );

    expect(reportGoalLabel('cut')).toBe('Сушка');
    expect(reportGoalLabel('cut', 'en')).toBe('Cutting');
    expect(reportGoalLabel('bulk', 'en')).toBe('Mass gain');
    expect(reportGoalLabel('', 'en')).toBe('Maintenance');
    expect(reportGoalLabel('unknown-goal', 'en')).toBe('unknown-goal');
  });

  it('RU-дефолт = явная RU-метрика (байт-в-байт) и остаётся русским', () => {
    const report = makeReport();
    const ru = generateComprehensiveReportHTML(report);
    expect(ru).toBe(generateComprehensiveReportHTML(report, undefined, { locale: 'ru', units: 'metric' }));
    expect(ru).toBe(generateComprehensiveReportHTML(report, '7d', { locale: 'ru' }));
    expect(ru).toContain('<html lang="ru">');
    expect(ru).toContain('📊 Комплексный отчёт | Неделя 7д | 2026-07-26 — 2026-08-02');
    for (const s of [
      '<b>Пациент:</b>',
      '<b>Возраст:</b>',
      '<b>Пол:</b>',
      '<b>Период:</b> Сушка',
      '<b>Курс:</b> Неделя 3',
      'Вес (кг)',
      'Начало периода',
      'Текущее',
      'Статус',
      'НОРМА',
      'ВНИМАНИЕ',
      'БЕЗ ВЫВОДА',
      'Без вывода:',
      'Курс ААС',
      'Поддержка',
      'Мониторинг анализов',
      'Тренды по неделям',
      'Риск-оценка PED',
      'Рекомендации для врача',
      'Дополнительные сведения',
      'Предупреждения по дефицитам',
      'Конфликты поддержки',
      'Фото прогресса',
      'Сформировано автоматически',
      '<b>Печать:</b>',
      '-1.5 кг (-1.9%)',
    ]) {
      expect(ru, s).toContain(s);
    }
    expect(ru).not.toContain('Comprehensive report');
  });

  it('EN (metric): английские заголовки/шапки/даты и ни одной русской подписи', () => {
    const html = generateComprehensiveReportHTML(makeReport(), '7d', { locale: 'en' });
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('📊 Comprehensive report | Week 7d | 07/26/2026 — 08/02/2026');
    for (const s of [
      '<b>Patient:</b>',
      '<b>Age:</b>',
      '<b>Sex:</b>',
      '<b>Goal:</b> Cutting',
      '<b>Cycle:</b> Week 3',
      '>Metric<',
      '>Period start<',
      '>Current<',
      '>Status<',
      'NORMAL',
      'WARNING',
      'NO VERDICT',
      'Without verdict:',
      '— lab form bound does not prove the side',
      'AAS cycle',
      '<b>Start:</b> 01/01/2026',
      '<b>Week:</b> 3 of 16',
      '>Substance<',
      '>Class<',
      '>Dose<',
      '>Route<',
      '>Frequency<',
      '>Weeks<',
      'Injection',
      'Supplements',
      '<b>Medications:</b>',
      '<b>Pill burden:</b>',
      'Lab monitoring',
      '>Marker<',
      '>When<',
      '>Target<',
      'Weekly trends',
      'Weight (kg)',
      'HRV (ms)',
      'Volume (t)',
      'PED risk assessment',
      'Risk before support',
      '500 points',
      'Active supplements:',
      'Recommendations for the doctor',
      'Additional information',
      'Progress photos',
      'Depletion warnings',
      'Support conflicts',
      'Generated automatically',
      '<b>Print:</b>',
    ]) {
      expect(html, s).toContain(s);
    }
    expect(html).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN + imperial: вес/длина в lb/in (числовые кг/см), строковые значения не трогаем', () => {
    const html = generateComprehensiveReportHTML(makeReport(), undefined, { locale: 'en', units: 'imperial' });
    expect(html).toContain('Weight (lb)');
    expect(html).not.toContain('Weight (kg)');
    expect(html).toContain('176.4');
    expect(html).toContain('173.1');
    expect(html).toContain('-3.3 lb (-1.9%)');
    expect(html).toContain('32.3');
    expect(html).toContain('31.9');
    expect(html).toContain('-0.4 in (-1.2%)');
    expect(html).toContain('181.7');
    // Не вес/длина — без конвертации и с исходной единицей.
    expect(html).toContain('+15 U/L (+75.0%)');
    // Предформатированная строка с unit='кг' не конвертируется «на глаз».
    expect(html).toContain('Chest 12.3t');
    expect(html).not.toMatch(/[А-Яа-яЁё]/);

    // RU + imperial: русские подписи, но единицы lb/дюйм и те же числа.
    const ruImperial = generateComprehensiveReportHTML(makeReport(), undefined, { units: 'imperial' });
    expect(ruImperial).toContain('<html lang="ru">');
    expect(ruImperial).toContain('Вес (lb)');
    expect(ruImperial).toContain('-3.3 lb (-1.9%)');
    expect(ruImperial).toContain('-0.4 дюйм (-1.2%)');
    expect(ruImperial).toContain('📊 Комплексный отчёт');
  });
});

const diaryPayload = {
  sleepEntries: [
    { date: '2026-02-02', hours: 7, quality: 4, awakenings: 1, bedtime: '23:00', wakeTime: '06:00', notes: 'ok' },
  ],
  bpEntries: [
    {
      date: '2026-02-03',
      systolic: 120,
      diastolic: 80,
      hr: 62,
      timeOfDay: 'morning',
      medicationTaken: true,
      notes: 'bp',
    },
  ],
  weights: [{ date: '2026-09-01', weight: 80, muscleMass: 36.3, waistCm: 82, bodyFat: 15, notes: 'w' }],
  injectionEntries: [
    {
      date: '2026-02-04',
      substance: 'Test',
      dose: '100 mg',
      zone: 'deltoid_l',
      side: 'left',
      painLevel: 1,
      pipLevel: 2,
      notes: 'i',
    },
  ],
  healthEntries: [
    {
      date: '2026-02-05',
      pain: { totalScore: 3 },
      symptoms: [1, 2],
      neuro: { totalScore: 2 },
      acne: { totalScore: 1 },
      hemato: { totalScore: 1 },
      notes: 'h',
    },
  ],
  cardioLog: [
    { date: '2026-02-06', type: 'run', durationMin: 30, avgHr: 140, rpe: 6, completed: true, notes: 'c' },
    { date: '2026-02-07', type: 'bike', durationMin: 20, avgHr: 130, rpe: 5, completed: false },
  ],
  sleepArchive: [{ date: '2019-05-05', hours: 6, quality: 3, awakenings: 1, bedtime: '23:00', wakeTime: '05:00' }],
  weightArchive: [],
  injectionArchive: [],
  healthArchive: [],
  bpArchive: [],
  cardioArchive: [],
};

describe('diary-pdf-export: EN-вывод и imperial (волна 27)', () => {
  it('RU-дефолт = явный ru (байт-в-байт), русские заголовки и даты на месте', () => {
    const ru = buildDiariesExportHtml({ ...diaryPayload, units: 'metric' });
    expect(ru).toBe(buildDiariesExportHtml({ ...diaryPayload, units: 'metric', locale: 'ru' }));
    expect(ru).toContain('<title>Все дневники — PDF экспорт</title>');
    expect(ru).toContain('Всего записей');
    expect(ru).toContain('Сгенерировано: ');
    expect(ru).toContain('<th>Дата</th>');
    expect(ru).toContain('<th>Архив</th>');
    expect(ru).toContain('<td>да</td>');
    expect(ru).toContain('05.05.2019 — ');
    expect(ru).toContain('выполнена');
    expect(ru).toContain('пропущена');
    expect(ru).not.toContain('All diaries');
    // wave 26: imperial-заголовки RU не сломаны.
    const ruImperial = buildDiariesExportHtml({ ...diaryPayload, units: 'imperial' });
    expect(ruImperial).toContain('Вес (lb)');
    expect(ruImperial).toContain('Талия (дюйм)');
    expect(ruImperial).toContain('176.4');
  });

  it('EN + imperial: английские заголовки/подписи/даты, вес/мышцы/талия в lb/in', () => {
    const en = buildDiariesExportHtml({ ...diaryPayload, units: 'imperial', locale: 'en' });
    expect(en).toContain('<title>All diaries — PDF export</title>');
    expect(en).toContain('📓 All diaries — Export');
    expect(en).toContain('Full report of the built-in Profile diaries');
    expect(en).toContain('Total entries');
    expect(en).toContain('Generated: ');
    expect(en).toContain('📓 All diaries — Details');
    expect(en).toContain('Export: ');
    expect(en).toContain(' · Entries: ');
    expect(en).toContain('5/5/2019 — ');
    for (const s of [
      '💤 Sleep',
      '❤️ Blood pressure (with HR)',
      '⚖️ Weight',
      '💉 Injections',
      '🩺 Health',
      '🏃 Cardio',
      '<th>Date</th>',
      '<th>Hours</th>',
      '<th>Quality</th>',
      '<th>Awakenings</th>',
      '<th>Bedtime</th>',
      '<th>Wake time</th>',
      '<th>Notes</th>',
      '<th>Archive</th>',
      '<th>Systolic</th>',
      '<th>Diastolic</th>',
      '<th>Pulse</th>',
      '<th>Time</th>',
      '<th>Medication</th>',
      '<th>Fat %</th>',
      '<th>Weight (lb)</th>',
      '<th>Muscle (lb)</th>',
      '<th>Waist (in)</th>',
      '<th>Substance</th>',
      '<th>Dose</th>',
      '<th>Site</th>',
      '<th>Side</th>',
      '<th>Pain</th>',
      '<th>PIP</th>',
      '<th>Symptoms</th>',
      '<th>Neuro</th>',
      '<th>Acne</th>',
      '<th>Hemato</th>',
      '<th>Type</th>',
      '<th>Minutes</th>',
      '<th>HR</th>',
      '<th>RPE</th>',
      '<th>Status</th>',
      '<td>176.4</td>',
      '<td>32.3</td>',
      '<td>yes</td>',
      '<td>no</td>',
      '<td>completed</td>',
      '<td>skipped</td>',
    ]) {
      expect(en, s).toContain(s);
    }
    expect(en).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN (metric): заголовки без lb/in; locale можно передать и опцией', () => {
    const en = buildDiariesExportHtml({ ...diaryPayload, units: 'metric' }, { locale: 'en' });
    expect(en).toContain('All diaries — Export');
    expect(en).toContain('<th>Weight</th>');
    expect(en).not.toContain('Weight (lb)');
    expect(en).toContain('<td>80</td>');
    expect(en).not.toMatch(/[А-Яа-яЁё]/);
  });
});

describe('CoachReportSheet: текст/HTML/CSV следуют локали (волна 27)', () => {
  beforeEach(() => {
    dbMock.readSpaceStores.mockReset();
    dbMock.readSpaceStores.mockResolvedValue({});
    shareMock.saved.length = 0;
    shareMock.printed.length = 0;
    setLocale('ru');
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });
  afterEach(() => {
    cleanup();
    setLocale('ru');
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  it('переключение ru→en обновляет экран, CSV и печатный HTML', async () => {
    const athlete = addCoachAthlete(emptyCoachState(), { name: 'Ivan' }, { id: 'a1' }).athlete!;
    const { container } = render(
      createElement(CoachReportSheet, {
        athlete,
        spaceId: 'asp_a1',
        notes: [],
        coachLog: [],
        onClose: () => {},
      }),
    );
    await waitFor(() => expect(container.querySelector('[data-coach="report-text"]')).not.toBeNull());
    expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain('Отчёт: Ivan');
    expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toMatch(/^неделя /);

    act(() => setLocale('en'));
    await waitFor(() =>
      expect(container.querySelector('[data-coach="report-text"]')?.textContent).toContain('Report: Ivan'),
    );
    const enText = container.querySelector('[data-coach="report-text"]')?.textContent ?? '';
    expect(enText).not.toContain('Отчёт:');
    expect(enText).toContain('No workouts in the diary for this period.');
    expect(container.querySelector('[data-coach="report-period-label"]')?.textContent).toMatch(/^week /);

    fireEvent.click(container.querySelector('[data-coach="report-csv"]') as HTMLElement);
    await waitFor(() => expect(shareMock.saved).toHaveLength(1));
    expect(shareMock.saved[0].text.split('\n')[0]).toBe('"Section","Metric","Value","Date","Note"');

    fireEvent.click(container.querySelector('[data-coach="report-print"]') as HTMLElement);
    await waitFor(() => expect(shareMock.printed).toHaveLength(1));
    expect(shareMock.printed[0]).toContain('<html lang="en">');
    expect(shareMock.printed[0]).toContain('Report: Ivan');
  });
});
