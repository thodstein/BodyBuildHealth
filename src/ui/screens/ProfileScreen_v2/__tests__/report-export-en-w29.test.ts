/**
 * report-export-en-w29.test.ts — волна 29: EN/RU для XLSX и резервного HTML-XLS
 * комплексного отчёта и подписей периода report-export.
 *
 * Обещания:
 *  • RU — дефолт: без locale и с locale:'ru' XLSX/HTML байт-в-байт равны,
 *    русские листы/подписи/статусы прежние;
 *  • EN: английские листы Summary/Metrics/Recommendations/Safety, шапка, метрики,
 *    статусы, рекомендации, безопасность, даты en-US, единицы kg/cm/t/lb/in;
 *  • период EN: Week 7d / Month 30d / Period 90d / Custom period с MM/DD/YYYY;
 *  • EN + imperial: значения lb/in/т→lb по конверсии волн 26/27, канон не мутируется.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import * as XLSXNS from 'xlsx';
import { buildReportXlsHtml, buildReportXlsxBuffer, reportPeriodLabel, reportPeriodSummary } from '../report-export';
import { applyReportTemplate } from '../report-templates';

/**
 * Legacy-форма (dateFrom, dateTo, type) поддержана report-export в рантайме,
 * но публичный тип сужен до meta/periodMode — типизируем её локально.
 */
type LegacyPeriodFn = (from: string, to: string, type: 'weekly' | 'monthly', locale?: 'ru' | 'en') => string;
const reportPeriodLabelLegacy = reportPeriodLabel as unknown as LegacyPeriodFn;
const reportPeriodSummaryLegacy = reportPeriodSummary as unknown as LegacyPeriodFn;

const XLSX: any = (XLSXNS as any).default || XLSXNS;

function rowsOf(wb: any, name: string): any[][] {
  return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' }) as any[][];
}

function summaryMapOf(wb: any, name: string): Map<string, unknown> {
  return new Map(
    rowsOf(wb, name)
      .slice(1)
      .map((r) => [String(r[0]), r[1]]),
  );
}

function makeEnReport() {
  return {
    meta: {
      type: 'weekly' as const,
      dateFrom: '2026-07-31',
      dateTo: '2026-08-07',
      generatedAt: '2026-08-07T08:00:00.000Z',
      userName: 'Test',
      age: 30,
      sex: 'male' as const,
      period: 'maintenance' as const,
      courseWeek: 3,
      coursePhase: 'maintenance',
      cyclePhase: { label: 'Follicular', cycleDay: 5, cycleLength: 28 },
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
            current: 79,
            delta: -1,
            deltaPct: -1.25,
            status: 'normal' as const,
            note: 'morning',
          },
          { label: 'Waist', unit: 'см', prev: 82, current: 81, delta: -1, status: 'warning' as const },
        ],
      },
      {
        id: 'training',
        title: 'Training',
        icon: '🏋️',
        metrics: [
          { label: 'Volume', unit: 'т', prev: 10, current: 12, delta: 2, deltaPct: 20, status: 'info' as const },
          { label: 'Risk', unit: '', prev: 1, current: 2, delta: 1, status: 'critical' as const },
          {
            label: 'Bound',
            unit: 'mmol/L',
            prev: 3.2,
            current: 2.8,
            delta: -0.4,
            deltaPct: -12.5,
            status: 'normal' as const,
            unproven: 'bound' as const,
          },
          { label: 'No norm', unit: '', current: 5, unproven: 'no_norm' as const },
        ],
      },
    ],
    support: {
      course: {
        isActive: true,
        startDate: '2026-07-01',
        weekCurrent: 6,
        weekTotal: 12,
        phase: 'build',
        substances: [
          {
            id: 'test',
            name: 'Testosterone',
            className: 'AAS',
            doseDisplay: '250 mg/wk',
            route: 'inject' as const,
            frequency: '2x/wk',
            startWeek: 1,
            endWeek: 12,
            isAAS: true,
          },
        ],
      },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [{ id: 'mg', name: 'Magnesium', doseMg: 400, unit: 'mg', source: 'profile' as const }],
      medications: [],
      monitoring: [{ marker: 'LDL', when: 'every 3 mo', targetRange: '< 3.0' }],
      pillBurden: { totalSubstances: 2, pillsPerDay: 2, morning: 1, afternoon: 1, evening: 0, feasibility: 'Moderate' },
      depletionWarnings: [{ depleter: 'Testosterone', depleted: 'Magnesium', recommendation: 'Add magnesium' }],
      conflicts: [{ a: 'Zinc', b: 'Copper', effect: 'Competition', severity: 'moderate', advice: 'Separate doses' }],
    },
    recommendations: [
      { section: 'Weight', priority: 'info' as const, text: 'Keep course' },
      { section: 'Liver', priority: 'warning' as const, text: 'Monitor ALT' },
      { section: 'PED', priority: 'critical' as const, text: 'Reduce risk' },
    ],
    userNotes: 'Control ferritin in 4 weeks',
    pedRisk: {
      riskBefore: 900,
      riskAfter: 500,
      supportScore: 50,
      riskStatus: 'no_data',
      unmodeledDrugs: ['Peptide X'],
      supportDerived: ['Magnesium'],
      systemBreakdown: {},
      mechanismDetail: [],
      subs: ['Magnesium'],
      timestamp: 1,
    },
    photos: [],
  };
}

function makeRuReport() {
  return {
    meta: {
      type: 'weekly' as const,
      dateFrom: '2026-07-31',
      dateTo: '2026-08-07',
      generatedAt: '2026-08-07T08:00:00.000Z',
      userName: 'Тест',
      age: 30,
      sex: 'male' as const,
      period: 'maintenance' as const,
    },
    sections: [
      {
        id: 'training',
        title: 'Тренировки',
        icon: '🏋️',
        metrics: [
          { label: 'Объём', unit: 'т', prev: 10, current: 12, delta: 2, deltaPct: 20, status: 'info' as const },
          { label: 'Вес', unit: 'кг', prev: 80, current: 79, delta: -1, status: 'normal' as const },
        ],
      },
    ],
    support: {
      course: { isActive: false, startDate: '', weekCurrent: 0, weekTotal: 0, phase: '', substances: [] },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [],
      medications: [],
      monitoring: [],
      pillBurden: { totalSubstances: 0, pillsPerDay: 0, morning: 0, afternoon: 0, evening: 0, feasibility: 'Низкая' },
      depletionWarnings: [],
      conflicts: [],
    },
    recommendations: [{ section: 'Вес', priority: 'warning' as const, text: 'Контроль АЛТ' }],
    userNotes: 'Заметка врачу',
    photos: [],
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('report-export — подписи периода EN (волна 29)', () => {
  it('EN: пресеты и произвольный период с датами MM/DD/YYYY (4-й аргумент и короткая форма)', () => {
    expect(reportPeriodLabelLegacy('2026-07-31', '2026-08-07', 'weekly', 'en')).toBe('Week 7d');
    expect(reportPeriodLabelLegacy('2026-07-08', '2026-08-07', 'monthly', 'en')).toBe('Month 30d');
    expect(reportPeriodLabelLegacy('2026-01-01', '2026-04-01', 'monthly', 'en')).toBe('Period 90d');
    expect(reportPeriodLabelLegacy('2026-06-01', '2026-07-15', 'monthly', 'en')).toBe(
      'Custom period · 06/01/2026 — 07/15/2026',
    );
    expect(reportPeriodLabel('7d', undefined, undefined, 'en')).toBe('Week 7d');
    expect(reportPeriodLabel('custom', undefined, undefined, 'en')).toBe('Custom period');
    expect(
      reportPeriodLabel(
        { type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-08', periodMode: '7d' },
        undefined,
        undefined,
        'en',
      ),
    ).toBe('Week 7d');
    expect(reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-08' }, 'en')).toBe(
      'Custom period · 08/01/2026 — 08/08/2026',
    );

    expect(reportPeriodSummaryLegacy('2026-07-31', '2026-08-07', 'weekly', 'en')).toBe(
      'Week 7d · 07/31/2026 — 08/07/2026',
    );
    expect(reportPeriodSummaryLegacy('2026-06-01', '2026-07-15', 'monthly', 'en')).toBe(
      'Custom period · 06/01/2026 — 07/15/2026',
    );
    expect(
      reportPeriodSummary(
        { type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-31', periodMode: '30d' },
        undefined,
        undefined,
        'en',
      ),
    ).toBe('Month 30d · 08/01/2026 — 08/31/2026');
    expect(
      reportPeriodSummary({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-31', periodMode: '30d' }, 'en'),
    ).toBe('Month 30d · 08/01/2026 — 08/31/2026');
  });

  it('RU-дефолт остаётся прежним: без locale = locale:ru, даты DD.MM.YYYY/ISO', () => {
    expect(reportPeriodLabelLegacy('2026-07-31', '2026-08-07', 'weekly')).toBe('Неделя 7д');
    expect(reportPeriodLabelLegacy('2026-07-31', '2026-08-07', 'weekly')).toBe(
      reportPeriodLabelLegacy('2026-07-31', '2026-08-07', 'weekly', 'ru'),
    );
    expect(reportPeriodLabelLegacy('2026-06-01', '2026-07-15', 'monthly')).toBe(
      'Произвольный период · 01.06.2026 — 15.07.2026',
    );
    expect(reportPeriodSummaryLegacy('2026-07-31', '2026-08-07', 'weekly')).toBe('Неделя 7д · 2026-07-31 — 2026-08-07');
    expect(reportPeriodSummaryLegacy('2026-07-31', '2026-08-07', 'weekly')).toBe(
      reportPeriodSummaryLegacy('2026-07-31', '2026-08-07', 'weekly', 'ru'),
    );
    expect(reportPeriodSummaryLegacy('2026-06-01', '2026-07-15', 'monthly')).toBe(
      'Произвольный период · 01.06.2026 — 15.07.2026',
    );
  });
});

describe('report-export — XLSX EN (волна 29)', () => {
  it('EN: английские листы, сводка, метрики, рекомендации и безопасность без кириллицы', () => {
    const report = applyReportTemplate(makeEnReport() as never, 'full');
    const wb = XLSX.read(buildReportXlsxBuffer(report, { template: 'full', locale: 'en' }), { type: 'array' });
    expect(wb.SheetNames).toEqual(['Summary', 'Metrics', 'Recommendations', 'Safety']);

    const summary = rowsOf(wb, 'Summary');
    expect(summary[0]).toEqual(['Metric', 'Value']);
    const byKey = summaryMapOf(wb, 'Summary');
    expect(byKey.get('Report')).toBe('Comprehensive report');
    expect(byKey.get('Template')).toBe('Full');
    expect(byKey.get('Period')).toBe('Week 7d · 07/31/2026 — 08/07/2026');
    expect(byKey.get('Start date')).toBe('07/31/2026');
    expect(byKey.get('End date')).toBe('08/07/2026');
    expect(byKey.get('Generated')).toBe('2026-08-07T08:00:00.000Z');
    expect(byKey.get('User')).toBe('Test');
    expect(byKey.get('Age')).toBe(30);
    expect(byKey.get('Sex')).toBe('male');
    expect(byKey.get('Goal')).toBe('Maintenance');
    expect(byKey.get('Cycle: week')).toBe(3);
    expect(byKey.get('Cycle: phase')).toBe('maintenance');
    expect(String(byKey.get('Cycle'))).toContain('Follicular, day 5 (of 28)');
    expect(String(byKey.get('AAS cycle'))).toContain('active, start 2026-07-01, week 6 of 12, phase build');
    expect(String(byKey.get('Course substances'))).toContain(
      'Testosterone — AAS, 250 mg/wk, Injection, 2x/wk, wk 1-12',
    );
    expect(String(byKey.get('Supplements'))).toContain('Magnesium — 400 mg');
    expect(String(byKey.get('Lab monitoring'))).toContain('LDL — every 3 mo (target: < 3.0)');
    expect(String(byKey.get('Pill burden'))).toContain('2 substances, ~2 pills/day, tolerability: Moderate');
    expect(byKey.get('Additional information')).toBe('Control ferritin in 4 weeks');

    const metrics = rowsOf(wb, 'Metrics');
    expect(metrics[0]).toEqual(['Section', 'Metric', 'Unit', 'Start', 'Current', 'Δ', 'Δ%', 'Status', 'Note']);
    const weight = metrics.find((r) => r[1] === 'Weight')!;
    expect(weight[0]).toBe('Anthropometry');
    expect(weight[2]).toBe('kg');
    expect(weight[3]).toBe(80);
    expect(weight[4]).toBe(79);
    expect(weight[5]).toBe('-1');
    expect(weight[6]).toBe('-1.3%');
    expect(weight[7]).toBe('NORMAL');
    expect(weight[8]).toBe('morning');
    const waist = metrics.find((r) => r[1] === 'Waist')!;
    expect(waist[2]).toBe('cm');
    expect(waist[7]).toBe('WARNING');
    const volume = metrics.find((r) => r[1] === 'Volume')!;
    expect(volume[2]).toBe('t');
    expect(volume[7]).toBe('INFO');
    expect(metrics.find((r) => r[1] === 'Risk')![7]).toBe('CRITICAL');
    const bound = metrics.find((r) => r[1] === 'Bound')!;
    expect(bound[2]).toBe('mmol/L');
    expect(bound[7]).toBe('NO VERDICT');
    expect(metrics.find((r) => r[1] === 'No norm')![7]).toBe('NO NORM');

    const recs = rowsOf(wb, 'Recommendations');
    expect(recs[0]).toEqual(['Priority', 'Section', 'Text']);
    const recsText = JSON.stringify(recs);
    expect(recsText).toContain('Keep course');
    expect(recsText).toContain('Monitor ALT');
    expect(recsText).toContain('Reduce risk');

    const safety = rowsOf(wb, 'Safety');
    expect(safety[0]).toEqual(['Block', 'Metric', 'Value', 'Severity', 'Advice']);
    const safetyText = JSON.stringify(safety);
    for (const s of [
      'Depletion warnings',
      'Testosterone → Magnesium',
      'Add magnesium',
      'Support conflicts',
      'Zinc + Copper',
      'Competition',
      'Separate doses',
      'PED risk',
      'Risk before support',
      'Risk after support',
      'Risk reduction',
      '44%',
      'Support score',
      'Active supplements',
      'Risk calculation completeness',
      'not calculated',
      'Not modeled',
      'Estimated coverage',
    ]) {
      expect(safetyText, s).toContain(s);
    }

    const allText = wb.SheetNames.map((name: string) => JSON.stringify(rowsOf(wb, name))).join('\n');
    expect(allText).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('EN: произвольный период и шаблон coach в книге', () => {
    const base = makeEnReport();
    const custom = {
      ...base,
      meta: {
        ...base.meta,
        type: 'monthly' as const,
        dateFrom: '2026-06-01',
        dateTo: '2026-07-15',
        periodMode: 'custom',
      },
    };
    const report = applyReportTemplate(custom as never, 'coach');
    const wb = XLSX.read(buildReportXlsxBuffer(report, { template: 'coach', locale: 'en' }), { type: 'array' });
    expect(wb.SheetNames).toEqual(['Summary', 'Metrics', 'Recommendations', 'Safety']);
    const byKey = summaryMapOf(wb, 'Summary');
    expect(byKey.get('Template')).toBe('For coach');
    expect(byKey.get('Period')).toBe('Custom period · 06/01/2026 — 07/15/2026');
    expect(byKey.get('Start date')).toBe('06/01/2026');
    expect(byKey.get('End date')).toBe('07/15/2026');
    const recsText = JSON.stringify(rowsOf(wb, 'Recommendations'));
    expect(recsText).toContain('Reduce risk');
    expect(recsText).toContain('Monitor ALT');
    expect(recsText).not.toContain('Keep course');
  });

  it('RU-дефолт: XLSX без locale байт-в-байт равен locale:ru, прежние русские листы и подписи', () => {
    const report = applyReportTemplate(makeRuReport() as never, 'full');
    const defaultBuffer = buildReportXlsxBuffer(report, { template: 'full' });
    const ruBuffer = buildReportXlsxBuffer(report, { template: 'full', locale: 'ru' });
    expect(Buffer.from(defaultBuffer).equals(Buffer.from(ruBuffer))).toBe(true);

    const wb = XLSX.read(defaultBuffer, { type: 'array' });
    expect(wb.SheetNames).toEqual(['Сводка', 'Метрики', 'Рекомендации', 'Безопасность']);
    expect(rowsOf(wb, 'Сводка')[0]).toEqual(['Показатель', 'Значение']);
    const byKey = summaryMapOf(wb, 'Сводка');
    expect(byKey.get('Отчёт')).toBe('Комплексный отчёт');
    expect(byKey.get('Шаблон')).toBe('Полный');
    expect(byKey.get('Период')).toBe('Неделя 7д · 2026-07-31 — 2026-08-07');
    expect(byKey.get('Пол')).toBe('мужской');
    expect(byKey.get('Цель')).toBe('Поддержание');
    expect(byKey.get('Дополнительные сведения')).toBe('Заметка врачу');
    expect(rowsOf(wb, 'Метрики')[0]).toEqual([
      'Секция',
      'Метрика',
      'Ед.',
      'Начало',
      'Текущее',
      'Δ',
      'Δ%',
      'Статус',
      'Примечание',
    ]);
    const weight = rowsOf(wb, 'Метрики').find((r) => r[1] === 'Вес')!;
    expect(weight[2]).toBe('кг');
    expect(weight[7]).toBe('НОРМА');
    expect(rowsOf(wb, 'Рекомендации')[0]).toEqual(['Приоритет', 'Раздел', 'Текст']);
    expect(rowsOf(wb, 'Безопасность')[0]).toEqual(['Блок', 'Показатель', 'Значение', 'Тяжесть', 'Совет']);
  });

  it('EN + imperial: lb/in и т→lb по конверсии волн 26/27, статусы EN, канон не мутируется', () => {
    const report = makeEnReport();
    const before = JSON.stringify(report);
    const wb = XLSX.read(
      buildReportXlsxBuffer(report as never, { template: 'full', locale: 'en', units: 'imperial' }),
      { type: 'array' },
    );
    const metrics = rowsOf(wb, 'Metrics');
    expect(metrics[0][2]).toBe('Unit');
    const weight = metrics.find((r) => r[1] === 'Weight')!;
    expect(weight[2]).toBe('lb');
    expect(weight[3]).toBe(176.4);
    expect(weight[4]).toBe(174.2);
    expect(weight[5]).toBe('-2.2');
    expect(weight[7]).toBe('NORMAL');
    const waist = metrics.find((r) => r[1] === 'Waist')!;
    expect(waist[2]).toBe('in');
    expect(waist[3]).toBe(32.3);
    expect(waist[4]).toBe(31.9);
    expect(waist[5]).toBe('-0.4');
    const volume = metrics.find((r) => r[1] === 'Volume')!;
    expect(volume[2]).toBe('lb');
    expect(volume[3]).toBe(22046.2);
    expect(volume[4]).toBe(26455.5);
    expect(volume[5]).toBe('+4409.2');
    expect(JSON.stringify(report)).toBe(before);
  });
});

describe('report-export — резервный HTML-XLS EN (волна 29)', () => {
  it('EN: английский title, заголовки листов, шапки/подписи и формульная защита', () => {
    const report = makeEnReport();
    report.userNotes = '=HYPERLINK("http://evil.example")';
    const html = buildReportXlsHtml(report as never, { template: 'full', locale: 'en' });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<title>Comprehensive report</title>');
    expect(html).toContain('<h3>Summary</h3>');
    expect(html).toContain('<h3>Metrics</h3>');
    expect(html).toContain('<h3>Recommendations</h3>');
    expect(html).toContain('<h3>Safety</h3>');
    for (const s of [
      '<td>Metric</td><td>Value</td>',
      'Comprehensive report',
      'Week 7d · 07/31/2026 — 08/07/2026',
      'Start date',
      'End date',
      'Additional information',
      '<td>Section</td><td>Metric</td><td>Unit</td>',
      '<td>Priority</td><td>Section</td><td>Text</td>',
      '<td>Block</td><td>Metric</td><td>Value</td><td>Severity</td><td>Advice</td>',
      'Depletion warnings',
      'Support conflicts',
      'PED risk',
      'Risk before support',
      'Risk reduction',
      'NORMAL',
    ]) {
      expect(html, s).toContain(s);
    }
    expect(html).toContain('&#39;=HYPERLINK');
    expect(html).not.toMatch(/[А-Яа-яЁё]/);
  });

  it('RU-дефолт: HTML-XLS без locale совпадает с locale:ru и остаётся русским', () => {
    const report = applyReportTemplate(makeRuReport() as never, 'full');
    const defaultHtml = buildReportXlsHtml(report, { template: 'full' });
    const ruHtml = buildReportXlsHtml(report, { template: 'full', locale: 'ru' });
    expect(defaultHtml).toBe(ruHtml);
    expect(defaultHtml).toContain('<title>Комплексный отчёт</title>');
    expect(defaultHtml).toContain('<h3>Сводка</h3>');
    expect(defaultHtml).toContain('<h3>Метрики</h3>');
    expect(defaultHtml).toContain('<h3>Рекомендации</h3>');
    expect(defaultHtml).toContain('<h3>Безопасность</h3>');
    expect(defaultHtml).toContain('Неделя 7д · 2026-07-31 — 2026-08-07');
    expect(defaultHtml).toContain('Комплексный отчёт');
  });
});
