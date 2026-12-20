/**
 * report-export.ts — экспорт комплексного отчёта в настоящий XLSX (SheetJS)
 * и честные подписи периода для 7д/30д/90д/произвольного диапазона дат.
 *
 * Листы: «Сводка», «Метрики», «Рекомендации», «Безопасность».
 * Строковые ячейки проходят защиту от формульных инъекций Excel/Sheets
 * (`=`, `+`, `-`, `@`, таб, CR/LF → ведущий `'`), тип строковой ячейки
 * принудительно `s` и формула `f` удаляется; числа остаются числами.
 * Запись файла — через core/apk-share.saveBlobApk (APK-safe Documents+Share).
 */
import * as XLSXNS from 'xlsx';
import type { ComprehensiveReport, ReportMetric } from '../../../engines/comprehensive-report.engine';
import {
  formatIsoDateRu,
  isReportPeriodMode,
  reportDaySpan,
  reportGoalLabel,
  reportPeriodLabel as reportPeriodLabelCore,
  resolveReportPeriodMode,
  type ReportPeriodMetaLike,
  type ReportPeriodMode,
} from '../../../engines/comprehensive-report-html';
import { reportTemplateLabel, type ReportTemplate } from './report-templates';
import {
  convertKgText,
  getProfileUnits,
  heightInputUnitLabel,
  lengthToDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from './diary-units';

const XLSX: any = (XLSXNS as any).default || XLSXNS;

export const REPORT_XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export { formatIsoDateRu, isReportPeriodMode, reportDaySpan, reportGoalLabel, resolveReportPeriodMode };
export type { ReportPeriodMetaLike, ReportPeriodMode };

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r\n]/;
const NUMERIC_LIKE_RE = /^[+-]?\d+(?:[.,]\d+)?(?:\s*%|\s+[a-zA-Zа-яА-ЯёЁ/]+)?$/u;

/** Нормализовать старый вызов (dateFrom, dateTo, type) и новый (meta / periodMode) к мета-объекту. */
function normalizePeriodMeta(
  metaOrFrom?: ReportPeriodMetaLike | ReportPeriodMode | null,
  maybeToOrMode?: string,
  maybeType?: 'weekly' | 'monthly',
): ReportPeriodMetaLike {
  if (metaOrFrom && typeof metaOrFrom === 'object') {
    const meta: ReportPeriodMetaLike = { ...metaOrFrom };
    if (isReportPeriodMode(maybeToOrMode)) meta.periodMode = maybeToOrMode;
    return meta;
  }
  if (isReportPeriodMode(metaOrFrom)) {
    return { periodMode: metaOrFrom };
  }
  return {
    dateFrom: typeof metaOrFrom === 'string' ? metaOrFrom : '',
    dateTo: typeof maybeToOrMode === 'string' && !isReportPeriodMode(maybeToOrMode) ? maybeToOrMode : '',
    type: maybeType,
  };
}

/**
 * Ярлык периода (единый помощник из comprehensive-report-html):
 * 7/30/90д — пресеты; произвольный диапазон — «Произвольный период · DD.MM.YYYY — DD.MM.YYYY».
 * Принимает мета-объект ({ periodMode, dateFrom, dateTo, type }), строковый periodMode
 * или legacy-аргументы (dateFrom, dateTo, type).
 */
export function reportPeriodLabel(
  metaOrFrom?: ReportPeriodMetaLike | ReportPeriodMode | null,
  maybeToOrMode?: string,
  maybeType?: 'weekly' | 'monthly',
): string {
  return reportPeriodLabelCore(normalizePeriodMeta(metaOrFrom, maybeToOrMode, maybeType));
}

/**
 * Период для снимка/таблиц: пресет — «Неделя 7д · ISO — ISO»,
 * произвольный — «Произвольный период · DD.MM.YYYY — DD.MM.YYYY» (без дубля ISO).
 */
export function reportPeriodSummary(
  metaOrFrom?: ReportPeriodMetaLike | ReportPeriodMode | null,
  maybeToOrMode?: string,
  maybeType?: 'weekly' | 'monthly',
): string {
  const meta = normalizePeriodMeta(metaOrFrom, maybeToOrMode, maybeType);
  const label = reportPeriodLabelCore(meta);
  if (resolveReportPeriodMode(meta) === 'custom') return label;
  if (meta.dateFrom || meta.dateTo) return `${label} · ${meta.dateFrom || ''} — ${meta.dateTo || ''}`;
  return label;
}

type XlsxCellValue = string | number;

/** Строковая ячейка XLSX: формульный префикс гасится апострофом, числа не трогаем. */
function safeCell(value: unknown): XlsxCellValue {
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (FORMULA_TRIGGER_RE.test(s) && !NUMERIC_LIKE_RE.test(s)) return `'${s}`;
  return s;
}

function makeSheet(rows: unknown[][], widths?: number[]): any {
  const safeRows: XlsxCellValue[][] = rows.map((row) => row.map(safeCell));
  const ws = XLSX.utils.aoa_to_sheet(safeRows);
  // Строковые ячейки — только данные: никаких формул (t='s', f отсутствует).
  for (const key of Object.keys(ws)) {
    if (key.startsWith('!')) continue;
    const cell = ws[key];
    if (!cell || typeof cell !== 'object') continue;
    if (typeof cell.v === 'string') {
      cell.t = 's';
      delete cell.f;
    }
  }
  if (widths && widths.length) ws['!cols'] = widths.map((wch) => ({ wch }));
  return ws;
}

function metricStatusLabel(m: ReportMetric): string {
  if (m.unproven === 'bound') return 'БЕЗ ВЫВОДА';
  if (m.unproven === 'no_norm') return 'НЕТ НОРМЫ';
  switch (m.status) {
    case 'normal':
      return 'НОРМА';
    case 'warning':
      return 'ВНИМАНИЕ';
    case 'critical':
      return 'КРИТИЧНО';
    case 'info':
      return 'ИНФО';
    default:
      return '';
  }
}

function metricValue(v: number | string | null | undefined): XlsxCellValue {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v === undefined || v === null) return '—';
  return String(v);
}

function formatMetricDelta(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  return `${v > 0 ? '+' : ''}${v % 1 === 0 ? String(v) : v.toFixed(1)}`;
}

function formatMetricDeltaPct(v: number | null | undefined): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

const SEX_LABEL: Record<string, string> = { male: 'мужской', female: 'женский' };

function buildSummaryRows(
  report: ComprehensiveReport,
  template?: ReportTemplate,
  units: ProfileUnits = 'metric',
): unknown[][] {
  const meta = report.meta || ({} as ComprehensiveReport['meta']);
  const rows: unknown[][] = [
    ['Показатель', 'Значение'],
    ['Отчёт', 'Комплексный отчёт'],
    ['Шаблон', template ? reportTemplateLabel(template) : '—'],
    ['Период', reportPeriodSummary(meta)],
    ['Дата начала', meta.dateFrom || '—'],
    ['Дата окончания', meta.dateTo || '—'],
    ['Сформирован', meta.generatedAt || '—'],
    ['Пользователь', meta.userName || '—'],
    ['Возраст', meta.age ?? '—'],
    ['Пол', SEX_LABEL[String(meta.sex || '')] || '—'],
    ['Цель', reportGoalLabel(meta.period)],
  ];
  if (meta.courseWeek) rows.push(['Курс: неделя', meta.courseWeek]);
  if (meta.coursePhase) rows.push(['Курс: фаза', meta.coursePhase]);
  if (meta.cyclePhase) {
    rows.push([
      'Цикл',
      `${meta.cyclePhase.label}, ${meta.cyclePhase.cycleDay}-й день (из ${meta.cyclePhase.cycleLength})`,
    ]);
  }

  const support = report.support;
  const course = support?.course;
  rows.push([
    'Курс ААС',
    course?.isActive
      ? `активен, старт ${course.startDate || '—'}, неделя ${course.weekCurrent} из ${course.weekTotal}, фаза ${course.phase || '—'}`
      : 'не активен',
  ]);
  const substances = Array.isArray(course?.substances) ? course.substances : [];
  if (substances.length) {
    rows.push([
      'Вещества курса',
      substances
        .map(
          (s) =>
            `${s.name} — ${s.className || '—'}, ${s.doseDisplay}, ${s.route === 'inject' ? 'инъекция' : 'орально'}, ${s.frequency}, нед. ${s.startWeek}-${s.endWeek}`,
        )
        .join('\n'),
    ]);
  }
  const supplements = Array.isArray(support?.supplements) ? support.supplements : [];
  if (supplements.length) {
    rows.push([
      'БАДы',
      supplements.map((s) => `${s.name} — ${s.doseMg > 0 ? `${s.doseMg} ${s.unit}` : '—'}`).join('\n'),
    ]);
  }
  const monitoring = Array.isArray(support?.monitoring) ? support.monitoring : [];
  if (monitoring.length) {
    rows.push([
      'Мониторинг анализов',
      monitoring.map((m) => `${m.marker} — ${m.when}${m.targetRange ? ` (цель: ${m.targetRange})` : ''}`).join('\n'),
    ]);
  }
  if (support?.pillBurden) {
    const pb = support.pillBurden;
    rows.push([
      'Нагрузка',
      `${pb.totalSubstances} веществ, ~${pb.pillsPerDay} таб/день, переносимость: ${pb.feasibility || '—'}`,
    ]);
  }
  const notes = typeof report.userNotes === 'string' ? report.userNotes.trim() : '';
  rows.push(['Дополнительные сведения', notes ? convertKgText(notes, units) : '—']);
  return rows;
}

function buildMetricRows(report: ComprehensiveReport, units: ProfileUnits = 'metric'): unknown[][] {
  const rows: unknown[][] = [['Секция', 'Метрика', 'Ед.', 'Начало', 'Текущее', 'Δ', 'Δ%', 'Статус', 'Примечание']];
  const sections = Array.isArray(report.sections) ? report.sections : [];
  for (const section of sections) {
    const metrics = Array.isArray(section?.metrics) ? section.metrics : [];
    for (const m of metrics) {
      const hasNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
      const numericValues = hasNumber(m.prev) || hasNumber(m.current) || hasNumber(m.delta);
      const weightMetric = m.unit === 'кг' && numericValues;
      const lengthMetric = m.unit === 'см' && numericValues;
      const tonnageMetric = m.unit === 'т' && numericValues;
      const convertValue = (v: number | string | null | undefined): number | string | null | undefined => {
        if (typeof v !== 'number' || !Number.isFinite(v) || units === 'metric') return v;
        if (weightMetric) return weightToDisplay(v, units);
        if (lengthMetric) return lengthToDisplay(v, units);
        if (tonnageMetric) return weightToDisplay(v * 1000, units);
        return v;
      };
      const convertDelta = (v: number | null | undefined): number | null | undefined => {
        const out = convertValue(v);
        return typeof out === 'number' || out === null || out === undefined ? out : v;
      };
      const unit = tonnageMetric
        ? units === 'imperial'
          ? weightUnitLabel(units)
          : m.unit || ''
        : weightMetric
          ? weightUnitLabel(units)
          : lengthMetric
            ? heightInputUnitLabel(units)
            : m.unit || '';
      rows.push([
        section.title || '',
        m.label || '',
        unit,
        metricValue(convertValue(m.prev)),
        metricValue(convertValue(m.current)),
        formatMetricDelta(convertDelta(m.delta)),
        formatMetricDeltaPct(m.deltaPct),
        metricStatusLabel(m),
        convertKgText(m.note || '', units),
      ]);
    }
  }
  return rows;
}

function buildRecommendationRows(report: ComprehensiveReport, units: ProfileUnits = 'metric'): unknown[][] {
  const rows: unknown[][] = [['Приоритет', 'Раздел', 'Текст']];
  const recommendations = Array.isArray(report.recommendations) ? report.recommendations : [];
  for (const r of recommendations) {
    rows.push([r.priority || '', r.section || '', convertKgText(r.text || '', units)]);
  }
  return rows;
}

function buildSafetyRows(report: ComprehensiveReport): unknown[][] {
  const rows: unknown[][] = [['Блок', 'Показатель', 'Значение', 'Тяжесть', 'Совет']];
  const support = report.support;
  const depletionWarnings = Array.isArray(support?.depletionWarnings) ? support.depletionWarnings : [];
  for (const w of depletionWarnings) {
    rows.push(['Предупреждения по дефицитам', `${w.depleter} → ${w.depleted}`, w.recommendation || '', '', '']);
  }
  const conflicts = Array.isArray(support?.conflicts) ? support.conflicts : [];
  for (const c of conflicts) {
    rows.push(['Конфликты поддержки', `${c.a} + ${c.b}`, c.effect || '', c.severity || '', c.advice || '']);
  }
  const pr = report.pedRisk;
  if (pr) {
    rows.push(['PED риск', 'Риск до поддержки', pr.riskBefore, '', '']);
    rows.push(['PED риск', 'Риск после поддержки', pr.riskAfter, '', '']);
    rows.push([
      'PED риск',
      'Снижение риска',
      `${pr.riskBefore > 0 ? Math.round((1 - pr.riskAfter / pr.riskBefore) * 100) : 0}%`,
      '',
      '',
    ]);
    if (typeof pr.supportScore === 'number') rows.push(['PED риск', 'Оценка поддержки', pr.supportScore, '', '']);
    if (Array.isArray(pr.subs) && pr.subs.length > 0) {
      rows.push(['PED риск', 'Активные БАД', pr.subs.join(', '), '', '']);
    }
    if (pr.riskStatus && pr.riskStatus !== 'ok') {
      rows.push([
        'PED риск',
        'Полнота расчёта риска',
        pr.riskStatus === 'no_data' ? 'не рассчитан' : 'неполный',
        '',
        '',
      ]);
    }
    if (Array.isArray(pr.unmodeledDrugs) && pr.unmodeledDrugs.length > 0) {
      rows.push(['PED риск', 'Не смоделированы', pr.unmodeledDrugs.join(', '), '', '']);
    }
    if (Array.isArray(pr.supportDerived) && pr.supportDerived.length > 0) {
      rows.push(['PED риск', 'Оценочное покрытие', pr.supportDerived.join(', '), '', '']);
    }
  }
  return rows;
}

/**
 * Бинарный XLSX (SheetJS): «Сводка», «Метрики», «Рекомендации», «Безопасность».
 * Строковые ячейки — с формульной защитой (тип `s`, без `f`); числа остаются числами.
 */
export function buildReportXlsxBuffer(
  report: ComprehensiveReport,
  options: { template?: ReportTemplate; units?: ProfileUnits } = {},
): Uint8Array {
  try {
    const wb = XLSX.utils.book_new();
    const units = options.units ?? getProfileUnits();

    const wsSummary = makeSheet(buildSummaryRows(report, options.template, units), [28, 90]);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Сводка');

    const wsMetrics = makeSheet(buildMetricRows(report, units), [24, 28, 12, 12, 12, 10, 10, 14, 40]);
    XLSX.utils.book_append_sheet(wb, wsMetrics, 'Метрики');

    const wsRecommendations = makeSheet(buildRecommendationRows(report, units), [12, 24, 90]);
    XLSX.utils.book_append_sheet(wb, wsRecommendations, 'Рекомендации');

    const wsSafety = makeSheet(buildSafetyRows(report), [28, 34, 44, 14, 44]);
    XLSX.utils.book_append_sheet(wb, wsSafety, 'Безопасность');

    const out: any = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    if (out instanceof ArrayBuffer) return new Uint8Array(out);
    if (out instanceof Uint8Array) return out;
    if (Array.isArray(out)) return new Uint8Array(out as number[]);
    if (out && typeof out.byteLength === 'number') return new Uint8Array(out as ArrayBuffer);
    if (out && typeof out.length === 'number') return new Uint8Array(out);
    throw new Error('xlsx write returned unexpected');
  } catch (e) {
    throw e instanceof Error ? e : new Error('xlsx write failed');
  }
}

function escapeHtmlCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Резервный .xls для APK, если SheetJS или бинарная запись не сработали:
 * минимальная HTML-таблица (Excel открывает её как книгу), все ячейки
 * экранированы, формульные строки гасятся safeCell.
 */
export function buildReportXlsHtml(
  report: ComprehensiveReport,
  options: { template?: ReportTemplate; units?: ProfileUnits } = {},
): string {
  const units = options.units ?? getProfileUnits();
  const sheets: Array<{ name: string; rows: unknown[][] }> = [
    { name: 'Сводка', rows: buildSummaryRows(report, options.template, units) },
    { name: 'Метрики', rows: buildMetricRows(report, units) },
    { name: 'Рекомендации', rows: buildRecommendationRows(report, units) },
    { name: 'Безопасность', rows: buildSafetyRows(report) },
  ];
  const tables = sheets
    .map(
      ({ name, rows }) =>
        `<h3>${escapeHtmlCell(name)}</h3><table border="1" cellspacing="0" cellpadding="4">${rows
          .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtmlCell(safeCell(cell))}</td>`).join('')}</tr>`)
          .join('')}</table>`,
    )
    .join('\n');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Комплексный отчёт</title></head><body>${tables}</body></html>`;
}
