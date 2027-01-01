/**
 * labs-report.test.ts — L9 «Отчёт по анализам» студии «Здоровье» (волна 23 / HS-2).
 * Структура (панели/диапазоны/флаги), автономный HTML для печати (экранирование,
 * светлая/тёмная/печать), CSV (RFC-экранирование), текст, пустой отчёт.
 */
import { describe, it, expect } from 'vitest';
import {
  LABS_REPORT_DISCLAIMER,
  LABS_REPORT_FLAG_LABELS,
  LABS_REPORT_SCHEMA,
  LABS_REPORT_SOURCES_NOTE,
  buildLabsReport,
  labsReportToCsv,
  labsReportToText,
  renderLabsReportHtml,
} from '../labs-report.engine';
import type { LabPoint } from '../../../core/types';

const NOW = new Date('2026-12-20T10:00:00.000Z');

function lab(date: string, code: string, value: number, extra: Partial<LabPoint> = {}): LabPoint {
  return { id: `${code}-${date}`, code, name: code, value, unit: 'U/L', date, phase: 'baseline', ...extra };
}

describe('labs-report — структура отчёта', () => {
  it('группирует по панелям, берёт последнее значение, диапазоны из бланка/норм, считает вне нормы', () => {
    const labs: LabPoint[] = [
      lab('2026-11-01', 'ALT', 30, { refLow: 7, refHigh: 40 }),
      lab('2026-12-01', 'ALT', 55, { refLow: 7, refHigh: 40 }),
      lab('2026-12-01', 'AST', 30, { refLow: 10, refHigh: 40 }),
      lab('2026-12-01', 'GGT', 65, { refLow: 0, refHigh: 55 }),
      lab('2026-12-01', 'LDL', 2.1, { unit: 'mmol/L' }),
      lab('2026-12-01', 'HGB', 120, { unit: 'g/L' }),
      lab('2026-12-01', 'CRP', 12, { refLow: 0, refHigh: 5, unit: 'mg/L' }),
      lab('2026-12-01', 'CREATININE', 90, { unit: 'umol/L' }),
      lab('2026-12-01', 'X_WEIRD', 5, { unit: 'u', name: 'Неизвестный маркер' }),
      lab('2026-12-01', 'ALT', 999, { refLow: 7, refHigh: 40, archived: true }),
      lab('2026-12-01', 'ALT', Number.NaN),
    ];
    const report = buildLabsReport(labs, { age: 34, sex: 'male' }, NOW);

    expect(report.generatedAt).toBe(NOW.toISOString());
    expect(report.patient).toEqual({ sex: 'male', age: 34 });
    expect(report.sourcesNote).toBe(LABS_REPORT_SOURCES_NOTE);
    expect(report.sourcesNote).toContain('UCUM_MAP');
    expect(report.sourcesNote).toContain('getLabNorm');
    expect(report.totalMarkers).toBe(8);
    expect(report.outOfRange).toBe(4);

    const panel = (id: string) => report.panels.find((p) => p.id === id)!;
    expect(report.panels.map((p) => p.id)).toEqual(['cbc', 'lipids', 'liver', 'renal', 'inflammation', 'other']);

    // Печень: вне нормы идут первыми (ALT↑, GGT↑), затем норма (AST).
    const liver = panel('liver');
    expect(liver.label).toBe('Печень');
    expect(liver.markers.map((m) => m.code)).toEqual(['ALT', 'GGT', 'AST']);
    const alt = liver.markers[0];
    expect(alt).toMatchObject({
      code: 'ALT',
      name: 'АЛТ',
      value: 55,
      unit: 'U/L',
      date: '2026-12-01',
      flag: 'high',
      range: '7–40',
    });
    expect(liver.markers.find((m) => m.code === 'GGT')?.flag).toBe('high');
    expect(liver.markers.find((m) => m.code === 'AST')?.flag).toBe('normal');

    // ОАК: HGB ниже нормы, диапазон — из нормы приложения (130–170).
    const hgb = panel('cbc').markers[0];
    expect(hgb.code).toBe('HGB');
    expect(hgb.flag).toBe('low');
    expect(hgb.range).toBe('130–170');

    // Липиды: LDL в норме, диапазон приложения (1–3).
    const ldl = panel('lipids').markers[0];
    expect(ldl.flag).toBe('normal');
    expect(ldl.range).toBe('1–3');

    // Воспаление: CRP критически высоко (порог каталога 10), диапазон — бланк.
    const crp = panel('inflammation').markers[0];
    expect(crp.flag).toBe('critical_high');
    expect(crp.range).toBe('0–5');

    // Почки: креатинин в норме.
    expect(panel('renal').markers[0].code).toBe('CREATININE');
    expect(panel('renal').markers[0].flag).toBe('normal');

    // Маркеры вне панелей — в «Прочие маркеры» в конце.
    const other = report.panels[report.panels.length - 1];
    expect(other.id).toBe('other');
    expect(other.label).toBe('Прочие маркеры');
    expect(other.markers[0].code).toBe('X_WEIRD');
    expect(other.markers[0].flag).toBe('unknown');
    expect(other.markers[0].range).toBeUndefined();
  });

  it('пустой отчёт и неполный профиль: без выдуманных значений', () => {
    const empty = buildLabsReport([], { age: 0, sex: 'other' as never }, NOW);
    expect(empty.totalMarkers).toBe(0);
    expect(empty.panels).toEqual([]);
    expect(empty.outOfRange).toBe(0);
    expect(empty.patient).toEqual({});
    expect(empty.sourcesNote).toBe(LABS_REPORT_SOURCES_NOTE);

    expect(buildLabsReport(null, null, NOW).totalMarkers).toBe(0);
    const female = buildLabsReport([lab('2026-12-01', 'HGB', 135, { unit: 'g/L' })], { age: 28, sex: 'female' }, NOW);
    expect(female.patient).toEqual({ sex: 'female', age: 28 });
    // Женская граница HGB 120–150 → 135 в норме (мужская тоже, но диапазон женский).
    expect(female.panels[0].markers[0].flag).toBe('normal');
    expect(female.panels[0].markers[0].range).toBe('120–150');
  });
});

describe('labs-report — HTML, CSV, текст', () => {
  const labs: LabPoint[] = [
    lab('2026-12-01', 'ALT', 55, { refLow: 7, refHigh: 40 }),
    lab('2026-12-01', 'CUSTOM', 5, { unit: 'u', name: '<script>alert("x")</script>' }),
    lab('2026-12-01', 'QUOTED', 3, { unit: 'u', name: 'Маркер, "кавычки"\nстрока' }),
  ];
  const report = buildLabsReport(labs, { age: 34, sex: 'male' }, NOW);

  it('renderLabsReportHtml: автономный документ, экранирование, печать/тёмная тема, дисклеймер', () => {
    const html = renderLabsReportHtml(report);
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain(`data-labs-report="${LABS_REPORT_SCHEMA}"`);
    expect(html).toContain('@media print');
    expect(html).toContain('@media (prefers-color-scheme:dark)');
    expect(html).toContain(':root{color-scheme:light dark}');
    expect(html).toContain('Отчёт по анализам');
    expect(html).toContain('<th>Маркер</th>');
    expect(html).toContain('Печень');
    expect(html).toContain('55');
    expect(html).toContain('7–40');
    expect(html).toContain('выше нормы');
    expect(html).toContain(LABS_REPORT_DISCLAIMER);
    expect(html).toContain('не является диагнозом');
    expect(html).toContain(LABS_REPORT_SOURCES_NOTE);
    expect(html).toContain('пол: мужской · возраст: 34 года');
    expect(html).toContain('data-flag="high"');
    // Экранирование пользовательских строк: сырого <script> нет.
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    // Никаких внешних ресурсов (сеть/шрифты/скрипты).
    expect(html).not.toContain('http://');
    expect(html).not.toContain('https://');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<link');
  });

  it('пустой отчёт в HTML/CSV/тексте', () => {
    const empty = buildLabsReport([], undefined, NOW);
    const html = renderLabsReportHtml(empty);
    expect(html).toContain('Анализов нет — отчёт пуст.');
    expect(html).toContain(LABS_REPORT_DISCLAIMER);
    expect(html).toContain('пол: не указан · возраст: не указан');

    const csv = labsReportToCsv(empty);
    expect(csv).toBe('Панель,Код,Маркер,Значение,Единица,Дата,Норма,Статус');
    expect(csv).not.toContain('\r\n');

    const text = labsReportToText(empty);
    expect(text).toContain('ОТЧЁТ ПО АНАЛИЗАМ — 2026-12-20');
    expect(text).toContain('— анализов нет');
    expect(text).toContain(LABS_REPORT_DISCLAIMER);
  });

  it('labsReportToCsv: заголовок, CRLF, RFC-экранирование кавычек/запятых/переносов', () => {
    const csv = labsReportToCsv(report);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Панель,Код,Маркер,Значение,Единица,Дата,Норма,Статус');
    expect(lines[1]).toBe('Печень,ALT,АЛТ,55,U/L,2026-12-01,7–40,выше нормы');
    expect(csv).toContain('"<script>alert(""x"")</script>"');
    expect(csv).toContain('"Маркер, ""кавычки""\nстрока"');
    expect(csv).toContain(',норма не определена');
    // Колонок в каждой строке-без-переносов столько же, сколько в заголовке.
    expect(lines[1].split(',').length).toBe(8);
  });

  it('labsReportToText: читаемый текст для копирования и фолбэка печати', () => {
    const text = labsReportToText(report);
    expect(text).toContain('ОТЧЁТ ПО АНАЛИЗАМ — 2026-12-20');
    expect(text).toContain('пол: мужской · возраст: 34 года');
    expect(text).toContain('Маркеров: 3 · вне нормы: 1 · панелей: 2');
    expect(text).toContain('## Печень');
    expect(text).toContain('- АЛТ (ALT): 55 U/L · 2026-12-01 · норма 7–40 · выше нормы');
    expect(text).toContain(LABS_REPORT_SOURCES_NOTE);
    expect(text).toContain(LABS_REPORT_DISCLAIMER);
    expect(text).not.toContain('<table');
  });

  it('подписи флагов покрывают все состояния', () => {
    expect(Object.keys(LABS_REPORT_FLAG_LABELS).sort()).toEqual(
      ['critical_high', 'high', 'low', 'normal', 'unknown'].sort(),
    );
  });
});
