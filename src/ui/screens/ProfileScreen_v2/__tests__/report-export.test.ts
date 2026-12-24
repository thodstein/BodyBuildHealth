/**
 * report-export.test.ts — чистый помощник экспорта комплексного отчёта:
 * подписи периода для 7д/30д/90д/произвольных дат и настоящий XLSX (SheetJS)
 * с листами Сводка/Метрики/Рекомендации/Безопасность и формульной защитой.
 */
import { describe, it, expect } from 'vitest';
import * as XLSXNS from 'xlsx';
import {
  buildReportXlsHtml,
  buildReportXlsxBuffer,
  reportDaySpan,
  reportPeriodLabel,
  reportPeriodSummary,
} from '../report-export';
import { applyReportTemplate } from '../report-templates';

/**
 * Legacy-форма (dateFrom, dateTo, type) поддержана report-export в рантайме,
 * но публичный тип сужен до meta/periodMode — типизируем её локально.
 */
type LegacyPeriodFn = (from: string, to: string, type: 'weekly' | 'monthly', locale?: 'ru' | 'en') => string;
const reportPeriodLabelLegacy = reportPeriodLabel as unknown as LegacyPeriodFn;
const reportPeriodSummaryLegacy = reportPeriodSummary as unknown as LegacyPeriodFn;

const XLSX: any = (XLSXNS as any).default || XLSXNS;

function makeReport() {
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
      courseWeek: 3,
      coursePhase: 'maintenance',
    },
    sections: [
      {
        id: 'training',
        title: 'Тренировки',
        icon: '🏋️',
        metrics: [
          { label: 'Объём', unit: 'т', prev: 10, current: 12, delta: 2, deltaPct: 20, status: 'info' as const },
        ],
      },
      {
        id: 'labs',
        title: 'Лаборатории',
        icon: '🧪',
        metrics: [
          {
            label: 'ЛПНП',
            unit: 'ммоль/л',
            prev: 3.2,
            current: 2.8,
            delta: -0.4,
            deltaPct: -12.5,
            status: 'normal' as const,
          },
        ],
      },
    ],
    support: {
      course: {
        isActive: true,
        startDate: '2026-07-01',
        weekCurrent: 6,
        weekTotal: 12,
        phase: 'maintenance',
        substances: [
          {
            id: 'test',
            name: 'Тестостерон',
            doseDisplay: '250 мг/нед',
            route: 'inject' as const,
            frequency: '2 раза в неделю',
            startWeek: 1,
            endWeek: 12,
            isAAS: true,
            className: 'AAS',
          },
        ],
      },
      schedule: { morning: [], afternoon: [], evening: [] },
      supplements: [{ id: 'mg', name: 'Магний', doseMg: 400, unit: 'мг', source: 'profile' as const }],
      medications: [],
      monitoring: [{ marker: 'ЛПНП', when: 'раз в 3 мес', targetRange: '< 3.0' }],
      pillBurden: { totalSubstances: 2, pillsPerDay: 2, morning: 1, afternoon: 1, evening: 0, feasibility: 'Средняя' },
      depletionWarnings: [{ depleter: 'Тестостерон', depleted: 'Магний', recommendation: 'Добавить магний' }],
      conflicts: [{ a: 'Цинк', b: 'Медь', effect: 'Конкуренция', severity: 'средний', advice: 'Разнести приём' }],
    },
    recommendations: [
      { section: 'Вес', priority: 'info' as const, text: 'Инфо-совет для тренера' },
      { section: 'Печень', priority: 'warning' as const, text: 'Контроль АЛТ' },
      { section: 'PED', priority: 'critical' as const, text: 'Срочно снизить риск' },
    ],
    userNotes: 'Заметка врачу',
    pedRisk: {
      riskBefore: 900,
      riskAfter: 500,
      supportScore: 50,
      systemBreakdown: {},
      mechanismDetail: [],
      subs: ['Магний'],
      timestamp: 1,
    },
    photos: [],
  };
}

function rowsOf(wb: any, name: string): any[][] {
  return XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' }) as any[][];
}

describe('report-export — подписи периода', () => {
  it('7д/30д/90д — стандартные подписи, иначе «Произвольный период · даты»', () => {
    expect(reportDaySpan('2026-07-31', '2026-08-07')).toBe(7);
    expect(reportDaySpan('2026-07-08', '2026-08-07')).toBe(30);
    expect(reportDaySpan('2026-01-01', '2026-04-01')).toBe(90);
    expect(reportDaySpan('2026-02-31', '2026-03-01')).toBeNull();
    expect(reportPeriodLabelLegacy('2026-07-31', '2026-08-07', 'weekly')).toBe('Неделя 7д');
    expect(reportPeriodLabelLegacy('2026-07-08', '2026-08-07', 'monthly')).toBe('Месяц 30д');
    expect(reportPeriodLabelLegacy('2026-01-01', '2026-04-01', 'monthly')).toBe('Период 90д');
    expect(reportPeriodLabelLegacy('2026-06-01', '2026-07-15', 'monthly')).toBe(
      'Произвольный период · 01.06.2026 — 15.07.2026',
    );
    expect(reportPeriodLabelLegacy('', '', 'weekly')).toBe('Неделя 7д');
    expect(reportPeriodLabelLegacy('', '', 'monthly')).toBe('Месяц 30д');
    expect(reportPeriodSummaryLegacy('2026-07-31', '2026-08-07', 'weekly')).toBe('Неделя 7д · 2026-07-31 — 2026-08-07');
    expect(reportPeriodSummaryLegacy('2026-06-01', '2026-07-15', 'monthly')).toBe(
      'Произвольный период · 01.06.2026 — 15.07.2026',
    );
    expect(reportPeriodSummaryLegacy('', '', 'monthly')).toBe('Месяц 30д');
  });

  it('явный periodMode отличает произвольные 7/14/30/90 дней от пресетов', () => {
    const customRanges: Array<[string, string, string]> = [
      ['2026-08-01', '2026-08-08', '01.08.2026 — 08.08.2026'],
      ['2026-08-01', '2026-08-15', '01.08.2026 — 15.08.2026'],
      ['2026-08-01', '2026-08-31', '01.08.2026 — 31.08.2026'],
      ['2026-05-01', '2026-07-30', '01.05.2026 — 30.07.2026'],
    ];
    for (const [dateFrom, dateTo, range] of customRanges) {
      const meta = { type: 'monthly', dateFrom, dateTo, periodMode: 'custom' as const };
      const label = reportPeriodLabel(meta);
      expect(label).toBe(`Произвольный период · ${range}`);
      expect(label).not.toContain('Месяц');
      expect(label).not.toContain('Период 90д');
      expect(reportPeriodSummary(meta)).toBe(`Произвольный период · ${range}`);
      // Второй аргумент-режим тоже поддерживается.
      expect(reportPeriodLabel({ type: 'monthly', dateFrom, dateTo }, 'custom')).toBe(label);
    }
    expect(reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-08', periodMode: '7d' })).toBe(
      'Неделя 7д',
    );
    expect(
      reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-31', periodMode: '30d' }),
    ).toBe('Месяц 30д');
    expect(
      reportPeriodLabel({ type: 'monthly', dateFrom: '2026-05-01', dateTo: '2026-07-30', periodMode: '90d' }),
    ).toBe('Период 90д');
    expect(
      reportPeriodSummary({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-31', periodMode: '30d' }),
    ).toBe('Месяц 30д · 2026-08-01 — 2026-08-31');
    expect(reportPeriodLabel('custom')).toBe('Произвольный период');
  });

  it('старые monthly-записи на 7/14 дней без periodMode не называются «Месяц»', () => {
    expect(reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-08' })).toBe(
      'Произвольный период · 01.08.2026 — 08.08.2026',
    );
    expect(reportPeriodLabel({ type: 'monthly', dateFrom: '2026-08-01', dateTo: '2026-08-15' })).toBe(
      'Произвольный период · 01.08.2026 — 15.08.2026',
    );
  });
});

describe('report-export — XLSX (SheetJS)', () => {
  it('строит 4 листа: Сводка/Метрики/Рекомендации/Безопасность с данными отчёта', () => {
    const report = applyReportTemplate(makeReport() as never, 'full');
    const wb = XLSX.read(buildReportXlsxBuffer(report, { template: 'full' }), { type: 'array' });
    expect(wb.SheetNames).toEqual(['Сводка', 'Метрики', 'Рекомендации', 'Безопасность']);

    const summary = rowsOf(wb, 'Сводка');
    const summaryByKey = new Map(summary.slice(1).map((r) => [String(r[0]), r[1]]));
    expect(summaryByKey.get('Отчёт')).toBe('Комплексный отчёт');
    expect(summaryByKey.get('Шаблон')).toBe('Полный');
    expect(String(summaryByKey.get('Период'))).toContain('Неделя 7д');
    expect(summaryByKey.get('Дата начала')).toBe('2026-07-31');
    expect(summaryByKey.get('Дата окончания')).toBe('2026-08-07');
    expect(summaryByKey.get('Пользователь')).toBe('Тест');
    expect(summaryByKey.get('Пол')).toBe('мужской');
    expect(summaryByKey.get('Цель')).toBe('Поддержание');
    expect(String(summaryByKey.get('Дополнительные сведения'))).toContain('Заметка врачу');

    const metrics = rowsOf(wb, 'Метрики');
    expect(metrics[0]).toEqual(['Секция', 'Метрика', 'Ед.', 'Начало', 'Текущее', 'Δ', 'Δ%', 'Статус', 'Примечание']);
    const ldl = metrics.find((r) => r[1] === 'ЛПНП');
    expect(ldl).toBeTruthy();
    expect(ldl![0]).toBe('Лаборатории');
    expect(ldl![2]).toBe('ммоль/л');
    expect(ldl![3]).toBe(3.2);
    expect(ldl![4]).toBe(2.8);
    expect(ldl![5]).toBe('-0.4');
    expect(ldl![6]).toBe('-12.5%');
    expect(ldl![7]).toBe('НОРМА');

    const recs = rowsOf(wb, 'Рекомендации');
    expect(recs[0]).toEqual(['Приоритет', 'Раздел', 'Текст']);
    expect(JSON.stringify(recs)).toContain('Срочно снизить риск');
    expect(JSON.stringify(recs)).toContain('Инфо-совет для тренера');

    const safety = rowsOf(wb, 'Безопасность');
    const safetyText = JSON.stringify(safety);
    expect(safetyText).toContain('Тестостерон → Магний');
    expect(safetyText).toContain('Добавить магний');
    expect(safetyText).toContain('Цинк + Медь');
    expect(safetyText).toContain('Конкуренция');
    expect(safetyText).toContain('Разнести приём');
    expect(safetyText).toContain('PED риск');
    expect(safetyText).toContain('900');
    expect(safetyText).toContain('500');
    expect(safetyText).toContain('44%');
  });

  it('произвольный период пишется в Сводку честными датами', () => {
    const base = makeReport();
    const custom = {
      ...base,
      meta: { ...base.meta, type: 'monthly' as const, dateFrom: '2026-06-01', dateTo: '2026-07-15' },
    };
    const wb = XLSX.read(buildReportXlsxBuffer(custom as never, { template: 'full' }), { type: 'array' });
    const summaryByKey = new Map(
      rowsOf(wb, 'Сводка')
        .slice(1)
        .map((r) => [String(r[0]), r[1]]),
    );
    expect(summaryByKey.get('Период')).toBe('Произвольный период · 01.06.2026 — 15.07.2026');
  });

  it('periodMode отличает произвольные 30 дней от пресета 30д в Сводке XLSX', () => {
    const base = makeReport();
    const summaryOf = (periodMode: string) => {
      const rep = {
        ...base,
        meta: {
          ...base.meta,
          type: 'monthly' as const,
          dateFrom: '2026-08-01',
          dateTo: '2026-08-31',
          periodMode,
        },
      };
      const wb = XLSX.read(buildReportXlsxBuffer(rep as never, { template: 'full' }), { type: 'array' });
      return new Map(
        rowsOf(wb, 'Сводка')
          .slice(1)
          .map((r) => [String(r[0]), r[1]]),
      );
    };
    expect(summaryOf('custom').get('Период')).toBe('Произвольный период · 01.08.2026 — 31.08.2026');
    expect(summaryOf('30d').get('Период')).toBe('Месяц 30д · 2026-08-01 — 2026-08-31');
  });

  it('цель в Сводке: единые подписи UserGoalsSection, неизвестная — как есть', () => {
    const cases: Array<[unknown, string]> = [
      ['hypertrophy', 'Гипертрофия'],
      ['bulk', 'Набор массы'],
      ['mass', 'Набор массы'],
      ['cut', 'Сушка'],
      ['maintenance', 'Поддержание'],
      ['recomp', 'Рекомпозиция'],
      ['recomposition', 'Рекомпозиция'],
      ['health', 'Здоровье'],
      ['weird-goal', 'weird-goal'],
      ['', 'Поддержание'],
    ];
    for (const [period, expected] of cases) {
      const base = makeReport();
      const report = { ...base, meta: { ...base.meta, period } };
      const wb = XLSX.read(buildReportXlsxBuffer(report as never, { template: 'full' }), { type: 'array' });
      const summaryByKey = new Map(
        rowsOf(wb, 'Сводка')
          .slice(1)
          .map((r) => [String(r[0]), r[1]]),
      );
      expect(summaryByKey.get('Цель'), String(period)).toBe(expected);
    }
  });

  it('формульные строки остаются строковыми ячейками без формул (инъекции безопасны)', () => {
    const report = makeReport();
    report.sections[0].title = '=1+1';
    report.sections[0].metrics[0].label = '+cmd';
    report.sections[0].metrics[0].unit = '@SUM';
    report.recommendations[0].section = '-2+3';
    report.recommendations[0].text = '=HYPERLINK("http://evil.example")';
    report.userNotes = '=1+1';
    report.support.conflicts[0].effect = '-2+3';
    report.support.conflicts[0].advice = '+SUM(A1)';
    const wb = XLSX.read(buildReportXlsxBuffer(report as never, { template: 'full' }), { type: 'array' });

    const numericLike = /^[+-]?\d+(?:[.,]\d+)?(?:\s*%|\s+[a-zA-Zа-яА-ЯёЁ/]+)?$/u;
    for (const name of wb.SheetNames) {
      const ws = wb.Sheets[name];
      for (const key of Object.keys(ws)) {
        if (key.startsWith('!')) continue;
        const cell = ws[key];
        expect(cell.f, `${name}!${key}: формула запрещена`).toBeUndefined();
        if (typeof cell.v === 'string' && /^[=+\-@\t\r\n]/.test(cell.v) && !numericLike.test(cell.v)) {
          expect(cell.t, `${name}!${key}: тип строки`).toBe('s');
          expect(cell.v.startsWith("'"), `${name}!${key}: апостроф`).toBe(true);
        }
      }
    }
    const all = wb.SheetNames.map((name: string) => JSON.stringify(rowsOf(wb, name))).join('\n');
    expect(all).toContain("'=1+1");
    expect(all).toContain("'+cmd");
    expect(all).toContain("'@SUM");
    expect(all).toContain("'-2+3");
    expect(all).toContain("'=HYPERLINK");
    expect(all).toContain("'+SUM(A1)");
    // Числа и числоподобные строки не искажаются.
    const metrics = rowsOf(wb, 'Метрики');
    const ldl = metrics.find((r) => r[1] === 'ЛПНП');
    expect(ldl![3]).toBe(3.2);
    expect(ldl![4]).toBe(2.8);
    expect(ldl![6]).toBe('-12.5%');
  });

  it('шаблон coach применяется до экспорта (без info-рекомендаций, безопасность на месте)', () => {
    const report = applyReportTemplate(makeReport() as never, 'coach');
    const wb = XLSX.read(buildReportXlsxBuffer(report, { template: 'coach' }), { type: 'array' });
    const recsText = JSON.stringify(rowsOf(wb, 'Рекомендации'));
    expect(recsText).toContain('Срочно снизить риск');
    expect(recsText).toContain('Контроль АЛТ');
    expect(recsText).not.toContain('Инфо-совет для тренера');
    const safetyText = JSON.stringify(rowsOf(wb, 'Безопасность'));
    expect(safetyText).toContain('Тестостерон → Магний');
    expect(safetyText).toContain('PED риск');
    expect(JSON.stringify(rowsOf(wb, 'Сводка'))).toContain('Для тренера');
  });
});

describe('report-export — резервный HTML-XLS', () => {
  it('строит экранированную HTML-таблицу с листами и без сырых тегов/формул', () => {
    const report = makeReport();
    report.sections[0].title = '=1+1';
    report.sections[0].metrics[0].label = '<img src=x onerror=alert(1)>';
    report.userNotes = '=HYPERLINK("http://evil.example")';
    const html = buildReportXlsHtml(report as never, { template: 'full' });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html');
    expect(html).toContain('<meta charset="UTF-8"');
    expect(html).toContain('<table');
    expect(html).toContain('Сводка');
    expect(html).toContain('Метрики');
    expect(html).toContain('Рекомендации');
    expect(html).toContain('Безопасность');
    expect(html).toContain('Комплексный отчёт');
    expect(html).toContain('Поддержание');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&#39;=1+1');
    expect(html).toContain('&#39;=HYPERLINK');
  });
});
