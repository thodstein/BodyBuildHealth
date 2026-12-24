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
import { formatProfileDate } from './profile-i18n';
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
  metaOrFrom?: ReportPeriodMetaLike | ReportPeriodMode | string | null,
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

type ExportLocale = 'ru' | 'en';

function normalizeExportLocale(locale?: ExportLocale): ExportLocale {
  return locale === 'en' ? 'en' : 'ru';
}

/**
 * Разобрать аргументы периода: legacy (dateFrom, dateTo, type), мета-объект/periodMode
 * и необязательный locale (4-й аргумент; короткая форма `(meta, 'en')` тоже поддержана).
 */
function resolvePeriodArgs(
  metaOrFrom: ReportPeriodMetaLike | ReportPeriodMode | string | null | undefined,
  maybeToOrMode: string | undefined,
  maybeType: 'weekly' | 'monthly' | undefined,
  locale: ExportLocale,
): { meta: ReportPeriodMetaLike; locale: ExportLocale } {
  let resolvedLocale = normalizeExportLocale(locale);
  let toOrMode = maybeToOrMode;
  if (
    (toOrMode === 'ru' || toOrMode === 'en') &&
    maybeType === undefined &&
    locale === 'ru' &&
    (metaOrFrom === null ||
      metaOrFrom === undefined ||
      typeof metaOrFrom === 'object' ||
      isReportPeriodMode(metaOrFrom))
  ) {
    resolvedLocale = toOrMode;
    toOrMode = undefined;
  }
  return {
    meta: normalizePeriodMeta(metaOrFrom, toOrMode, maybeType),
    locale: resolvedLocale,
  };
}

/**
 * Ярлык периода (единый помощник из comprehensive-report-html):
 * 7/30/90д — пресеты; произвольный диапазон — «Произвольный период · DD.MM.YYYY — DD.MM.YYYY».
 * Принимает мета-объект ({ periodMode, dateFrom, dateTo, type }), строковый periodMode
 * или legacy-аргументы (dateFrom, dateTo, type); locale по умолчанию 'ru'.
 */
export function reportPeriodLabel(
  metaOrFrom?: ReportPeriodMetaLike | ReportPeriodMode | string | null,
  maybeToOrMode?: string,
  maybeType?: 'weekly' | 'monthly',
  locale: ExportLocale = 'ru',
): string {
  const { meta, locale: loc } = resolvePeriodArgs(metaOrFrom, maybeToOrMode, maybeType, locale);
  return reportPeriodLabelCore(meta, loc);
}

/**
 * Период для снимка/таблиц: пресет — «Неделя 7д · ISO — ISO» (EN — «Week 7d · MM/DD/YYYY — MM/DD/YYYY»),
 * произвольный — «Произвольный период · DD.MM.YYYY — DD.MM.YYYY» (без дубля ISO).
 */
export function reportPeriodSummary(
  metaOrFrom?: ReportPeriodMetaLike | ReportPeriodMode | string | null,
  maybeToOrMode?: string,
  maybeType?: 'weekly' | 'monthly',
  locale: ExportLocale = 'ru',
): string {
  const { meta, locale: loc } = resolvePeriodArgs(metaOrFrom, maybeToOrMode, maybeType, locale);
  const label = reportPeriodLabelCore(meta, loc);
  if (resolveReportPeriodMode(meta) === 'custom') return label;
  if (meta.dateFrom || meta.dateTo) {
    if (loc === 'en') {
      const from = meta.dateFrom ? formatProfileDate(meta.dateFrom, 'en') || meta.dateFrom : '';
      const to = meta.dateTo ? formatProfileDate(meta.dateTo, 'en') || meta.dateTo : '';
      return `${label} · ${from} — ${to}`;
    }
    return `${label} · ${meta.dateFrom || ''} — ${meta.dateTo || ''}`;
  }
  return label;
}

const EXPORT_TEXT = {
  sheetSummary: { ru: 'Сводка', en: 'Summary' },
  sheetMetrics: { ru: 'Метрики', en: 'Metrics' },
  sheetRecommendations: { ru: 'Рекомендации', en: 'Recommendations' },
  sheetSafety: { ru: 'Безопасность', en: 'Safety' },
  reportTitle: { ru: 'Комплексный отчёт', en: 'Comprehensive report' },

  colIndicator: { ru: 'Показатель', en: 'Metric' },
  colValue: { ru: 'Значение', en: 'Value' },
  rowReport: { ru: 'Отчёт', en: 'Report' },
  rowTemplate: { ru: 'Шаблон', en: 'Template' },
  rowPeriod: { ru: 'Период', en: 'Period' },
  rowStartDate: { ru: 'Дата начала', en: 'Start date' },
  rowEndDate: { ru: 'Дата окончания', en: 'End date' },
  rowGenerated: { ru: 'Сформирован', en: 'Generated' },
  rowUser: { ru: 'Пользователь', en: 'User' },
  rowAge: { ru: 'Возраст', en: 'Age' },
  rowSex: { ru: 'Пол', en: 'Sex' },
  rowGoal: { ru: 'Цель', en: 'Goal' },
  rowCycleWeek: { ru: 'Курс: неделя', en: 'Cycle: week' },
  rowCyclePhase: { ru: 'Курс: фаза', en: 'Cycle: phase' },
  rowCycle: { ru: 'Цикл', en: 'Cycle' },
  rowAasCycle: { ru: 'Курс ААС', en: 'AAS cycle' },
  rowCourseSubstances: { ru: 'Вещества курса', en: 'Course substances' },
  rowSupplements: { ru: 'БАДы', en: 'Supplements' },
  rowMonitoring: { ru: 'Мониторинг анализов', en: 'Lab monitoring' },
  rowPillBurden: { ru: 'Нагрузка', en: 'Pill burden' },
  rowNotes: { ru: 'Дополнительные сведения', en: 'Additional information' },

  colSection: { ru: 'Секция', en: 'Section' },
  colMetric: { ru: 'Метрика', en: 'Metric' },
  colUnit: { ru: 'Ед.', en: 'Unit' },
  colStart: { ru: 'Начало', en: 'Start' },
  colCurrent: { ru: 'Текущее', en: 'Current' },
  colDelta: { ru: 'Δ', en: 'Δ' },
  colDeltaPct: { ru: 'Δ%', en: 'Δ%' },
  colStatus: { ru: 'Статус', en: 'Status' },
  colNote: { ru: 'Примечание', en: 'Note' },

  colPriority: { ru: 'Приоритет', en: 'Priority' },
  colSectionTitle: { ru: 'Раздел', en: 'Section' },
  colText: { ru: 'Текст', en: 'Text' },

  colBlock: { ru: 'Блок', en: 'Block' },
  colSafetyMetric: { ru: 'Показатель', en: 'Metric' },
  colSafetyValue: { ru: 'Значение', en: 'Value' },
  colSeverity: { ru: 'Тяжесть', en: 'Severity' },
  colAdvice: { ru: 'Совет', en: 'Advice' },
  safetyDepletion: { ru: 'Предупреждения по дефицитам', en: 'Depletion warnings' },
  safetyConflicts: { ru: 'Конфликты поддержки', en: 'Support conflicts' },
  safetyPed: { ru: 'PED риск', en: 'PED risk' },
  pedRiskBefore: { ru: 'Риск до поддержки', en: 'Risk before support' },
  pedRiskAfter: { ru: 'Риск после поддержки', en: 'Risk after support' },
  pedRiskReduction: { ru: 'Снижение риска', en: 'Risk reduction' },
  pedSupportScore: { ru: 'Оценка поддержки', en: 'Support score' },
  pedActiveSupps: { ru: 'Активные БАД', en: 'Active supplements' },
  pedCompleteness: { ru: 'Полнота расчёта риска', en: 'Risk calculation completeness' },
  pedNotCalculated: { ru: 'не рассчитан', en: 'not calculated' },
  pedIncomplete: { ru: 'неполный', en: 'incomplete' },
  pedNotModeled: { ru: 'Не смоделированы', en: 'Not modeled' },
  pedCoverage: { ru: 'Оценочное покрытие', en: 'Estimated coverage' },
} as const;

type ExportTextKey = keyof typeof EXPORT_TEXT;

function exportText(locale: ExportLocale, key: ExportTextKey): string {
  return EXPORT_TEXT[key][locale];
}

const TEMPLATE_LABEL_EN: Record<ReportTemplate, string> = {
  full: 'Full',
  doctor: 'For doctor',
  coach: 'For coach',
};

function localizedTemplateLabel(template: ReportTemplate | undefined, locale: ExportLocale): string {
  if (!template) return '—';
  if (locale === 'en') return TEMPLATE_LABEL_EN[template] ?? 'Full';
  return reportTemplateLabel(template);
}

const METRIC_UNIT_LABELS_EN: Record<string, string> = {
  кг: 'kg',
  см: 'cm',
  т: 't',
  дюйм: 'in',
};

function localizedExportUnit(unit: string, locale: ExportLocale): string {
  return locale === 'en' ? (METRIC_UNIT_LABELS_EN[unit] ?? unit) : unit;
}

function localizedExportDate(iso: string | undefined, locale: ExportLocale): string {
  if (!iso) return '—';
  if (locale !== 'en') return iso;
  return formatProfileDate(iso, 'en') || iso;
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

const METRIC_STATUS_LABELS: Record<ExportLocale, Record<string, string>> = {
  ru: {
    bound: 'БЕЗ ВЫВОДА',
    no_norm: 'НЕТ НОРМЫ',
    normal: 'НОРМА',
    warning: 'ВНИМАНИЕ',
    critical: 'КРИТИЧНО',
    info: 'ИНФО',
  },
  en: {
    bound: 'NO VERDICT',
    no_norm: 'NO NORM',
    normal: 'NORMAL',
    warning: 'WARNING',
    critical: 'CRITICAL',
    info: 'INFO',
  },
};

function metricStatusLabel(m: ReportMetric, locale: ExportLocale = 'ru'): string {
  const labels = METRIC_STATUS_LABELS[normalizeExportLocale(locale)];
  if (m.unproven === 'bound') return labels.bound;
  if (m.unproven === 'no_norm') return labels.no_norm;
  switch (m.status) {
    case 'normal':
      return labels.normal;
    case 'warning':
      return labels.warning;
    case 'critical':
      return labels.critical;
    case 'info':
      return labels.info;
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

const SEX_LABEL: Record<ExportLocale, Record<string, string>> = {
  ru: { male: 'мужской', female: 'женский' },
  en: { male: 'male', female: 'female' },
};

function buildSummaryRows(
  report: ComprehensiveReport,
  template?: ReportTemplate,
  units: ProfileUnits = 'metric',
  locale: ExportLocale = 'ru',
): unknown[][] {
  const l = normalizeExportLocale(locale);
  const meta = report.meta || ({} as ComprehensiveReport['meta']);
  const rows: unknown[][] = [
    [exportText(l, 'colIndicator'), exportText(l, 'colValue')],
    [exportText(l, 'rowReport'), exportText(l, 'reportTitle')],
    [exportText(l, 'rowTemplate'), localizedTemplateLabel(template, l)],
    [exportText(l, 'rowPeriod'), reportPeriodSummary(meta, undefined, undefined, l)],
    [exportText(l, 'rowStartDate'), localizedExportDate(meta.dateFrom, l)],
    [exportText(l, 'rowEndDate'), localizedExportDate(meta.dateTo, l)],
    [exportText(l, 'rowGenerated'), meta.generatedAt || '—'],
    [exportText(l, 'rowUser'), meta.userName || '—'],
    [exportText(l, 'rowAge'), meta.age ?? '—'],
    [exportText(l, 'rowSex'), SEX_LABEL[l][String(meta.sex || '')] || '—'],
    [exportText(l, 'rowGoal'), reportGoalLabel(meta.period, l)],
  ];
  if (meta.courseWeek) rows.push([exportText(l, 'rowCycleWeek'), meta.courseWeek]);
  if (meta.coursePhase) rows.push([exportText(l, 'rowCyclePhase'), meta.coursePhase]);
  if (meta.cyclePhase) {
    rows.push([
      exportText(l, 'rowCycle'),
      l === 'en'
        ? `${meta.cyclePhase.label}, day ${meta.cyclePhase.cycleDay} (of ${meta.cyclePhase.cycleLength})`
        : `${meta.cyclePhase.label}, ${meta.cyclePhase.cycleDay}-й день (из ${meta.cyclePhase.cycleLength})`,
    ]);
  }

  const support = report.support;
  const course = support?.course;
  rows.push([
    exportText(l, 'rowAasCycle'),
    course?.isActive
      ? l === 'en'
        ? `active, start ${course.startDate || '—'}, week ${course.weekCurrent} of ${course.weekTotal}, phase ${course.phase || '—'}`
        : `активен, старт ${course.startDate || '—'}, неделя ${course.weekCurrent} из ${course.weekTotal}, фаза ${course.phase || '—'}`
      : l === 'en'
        ? 'inactive'
        : 'не активен',
  ]);
  const substances = Array.isArray(course?.substances) ? course.substances : [];
  if (substances.length) {
    rows.push([
      exportText(l, 'rowCourseSubstances'),
      substances
        .map((s) =>
          l === 'en'
            ? `${s.name} — ${s.className || '—'}, ${s.doseDisplay}, ${s.route === 'inject' ? 'Injection' : 'Oral'}, ${s.frequency}, wk ${s.startWeek}-${s.endWeek}`
            : `${s.name} — ${s.className || '—'}, ${s.doseDisplay}, ${s.route === 'inject' ? 'инъекция' : 'орально'}, ${s.frequency}, нед. ${s.startWeek}-${s.endWeek}`,
        )
        .join('\n'),
    ]);
  }
  const supplements = Array.isArray(support?.supplements) ? support.supplements : [];
  if (supplements.length) {
    rows.push([
      exportText(l, 'rowSupplements'),
      supplements.map((s) => `${s.name} — ${s.doseMg > 0 ? `${s.doseMg} ${s.unit}` : '—'}`).join('\n'),
    ]);
  }
  const monitoring = Array.isArray(support?.monitoring) ? support.monitoring : [];
  if (monitoring.length) {
    rows.push([
      exportText(l, 'rowMonitoring'),
      monitoring
        .map((m) =>
          l === 'en'
            ? `${m.marker} — ${m.when}${m.targetRange ? ` (target: ${m.targetRange})` : ''}`
            : `${m.marker} — ${m.when}${m.targetRange ? ` (цель: ${m.targetRange})` : ''}`,
        )
        .join('\n'),
    ]);
  }
  if (support?.pillBurden) {
    const pb = support.pillBurden;
    rows.push([
      exportText(l, 'rowPillBurden'),
      l === 'en'
        ? `${pb.totalSubstances} substances, ~${pb.pillsPerDay} pills/day, tolerability: ${pb.feasibility || '—'}`
        : `${pb.totalSubstances} веществ, ~${pb.pillsPerDay} таб/день, переносимость: ${pb.feasibility || '—'}`,
    ]);
  }
  const notes = typeof report.userNotes === 'string' ? report.userNotes.trim() : '';
  rows.push([exportText(l, 'rowNotes'), notes ? convertKgText(notes, units) : '—']);
  return rows;
}

function buildMetricRows(
  report: ComprehensiveReport,
  units: ProfileUnits = 'metric',
  locale: ExportLocale = 'ru',
): unknown[][] {
  const l = normalizeExportLocale(locale);
  const rows: unknown[][] = [
    [
      exportText(l, 'colSection'),
      exportText(l, 'colMetric'),
      exportText(l, 'colUnit'),
      exportText(l, 'colStart'),
      exportText(l, 'colCurrent'),
      exportText(l, 'colDelta'),
      exportText(l, 'colDeltaPct'),
      exportText(l, 'colStatus'),
      exportText(l, 'colNote'),
    ],
  ];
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
      const rawUnit = tonnageMetric
        ? units === 'imperial'
          ? weightUnitLabel(units)
          : m.unit || ''
        : weightMetric
          ? weightUnitLabel(units)
          : lengthMetric
            ? heightInputUnitLabel(units)
            : m.unit || '';
      const unit = localizedExportUnit(rawUnit, l);
      rows.push([
        section.title || '',
        m.label || '',
        unit,
        metricValue(convertValue(m.prev)),
        metricValue(convertValue(m.current)),
        formatMetricDelta(convertDelta(m.delta)),
        formatMetricDeltaPct(m.deltaPct),
        metricStatusLabel(m, l),
        convertKgText(m.note || '', units),
      ]);
    }
  }
  return rows;
}

function buildRecommendationRows(
  report: ComprehensiveReport,
  units: ProfileUnits = 'metric',
  locale: ExportLocale = 'ru',
): unknown[][] {
  const l = normalizeExportLocale(locale);
  const rows: unknown[][] = [
    [exportText(l, 'colPriority'), exportText(l, 'colSectionTitle'), exportText(l, 'colText')],
  ];
  const recommendations = Array.isArray(report.recommendations) ? report.recommendations : [];
  for (const r of recommendations) {
    rows.push([r.priority || '', r.section || '', convertKgText(r.text || '', units)]);
  }
  return rows;
}

function buildSafetyRows(report: ComprehensiveReport, locale: ExportLocale = 'ru'): unknown[][] {
  const l = normalizeExportLocale(locale);
  const rows: unknown[][] = [
    [
      exportText(l, 'colBlock'),
      exportText(l, 'colSafetyMetric'),
      exportText(l, 'colSafetyValue'),
      exportText(l, 'colSeverity'),
      exportText(l, 'colAdvice'),
    ],
  ];
  const support = report.support;
  const depletionWarnings = Array.isArray(support?.depletionWarnings) ? support.depletionWarnings : [];
  for (const w of depletionWarnings) {
    rows.push([exportText(l, 'safetyDepletion'), `${w.depleter} → ${w.depleted}`, w.recommendation || '', '', '']);
  }
  const conflicts = Array.isArray(support?.conflicts) ? support.conflicts : [];
  for (const c of conflicts) {
    rows.push([exportText(l, 'safetyConflicts'), `${c.a} + ${c.b}`, c.effect || '', c.severity || '', c.advice || '']);
  }
  const pr = report.pedRisk;
  if (pr) {
    rows.push([exportText(l, 'safetyPed'), exportText(l, 'pedRiskBefore'), pr.riskBefore, '', '']);
    rows.push([exportText(l, 'safetyPed'), exportText(l, 'pedRiskAfter'), pr.riskAfter, '', '']);
    rows.push([
      exportText(l, 'safetyPed'),
      exportText(l, 'pedRiskReduction'),
      `${pr.riskBefore > 0 ? Math.round((1 - pr.riskAfter / pr.riskBefore) * 100) : 0}%`,
      '',
      '',
    ]);
    if (typeof pr.supportScore === 'number') {
      rows.push([exportText(l, 'safetyPed'), exportText(l, 'pedSupportScore'), pr.supportScore, '', '']);
    }
    if (Array.isArray(pr.subs) && pr.subs.length > 0) {
      rows.push([exportText(l, 'safetyPed'), exportText(l, 'pedActiveSupps'), pr.subs.join(', '), '', '']);
    }
    if (pr.riskStatus && pr.riskStatus !== 'ok') {
      rows.push([
        exportText(l, 'safetyPed'),
        exportText(l, 'pedCompleteness'),
        pr.riskStatus === 'no_data' ? exportText(l, 'pedNotCalculated') : exportText(l, 'pedIncomplete'),
        '',
        '',
      ]);
    }
    if (Array.isArray(pr.unmodeledDrugs) && pr.unmodeledDrugs.length > 0) {
      rows.push([exportText(l, 'safetyPed'), exportText(l, 'pedNotModeled'), pr.unmodeledDrugs.join(', '), '', '']);
    }
    if (Array.isArray(pr.supportDerived) && pr.supportDerived.length > 0) {
      rows.push([exportText(l, 'safetyPed'), exportText(l, 'pedCoverage'), pr.supportDerived.join(', '), '', '']);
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
  options: { template?: ReportTemplate; units?: ProfileUnits; locale?: 'ru' | 'en' } = {},
): Uint8Array {
  try {
    const locale = normalizeExportLocale(options.locale);
    const wb = XLSX.utils.book_new();
    const units = options.units ?? getProfileUnits();

    const wsSummary = makeSheet(buildSummaryRows(report, options.template, units, locale), [28, 90]);
    XLSX.utils.book_append_sheet(wb, wsSummary, exportText(locale, 'sheetSummary'));

    const wsMetrics = makeSheet(buildMetricRows(report, units, locale), [24, 28, 12, 12, 12, 10, 10, 14, 40]);
    XLSX.utils.book_append_sheet(wb, wsMetrics, exportText(locale, 'sheetMetrics'));

    const wsRecommendations = makeSheet(buildRecommendationRows(report, units, locale), [12, 24, 90]);
    XLSX.utils.book_append_sheet(wb, wsRecommendations, exportText(locale, 'sheetRecommendations'));

    const wsSafety = makeSheet(buildSafetyRows(report, locale), [28, 34, 44, 14, 44]);
    XLSX.utils.book_append_sheet(wb, wsSafety, exportText(locale, 'sheetSafety'));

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
  options: { template?: ReportTemplate; units?: ProfileUnits; locale?: 'ru' | 'en' } = {},
): string {
  const locale = normalizeExportLocale(options.locale);
  const units = options.units ?? getProfileUnits();
  const sheets: Array<{ name: string; rows: unknown[][] }> = [
    { name: exportText(locale, 'sheetSummary'), rows: buildSummaryRows(report, options.template, units, locale) },
    { name: exportText(locale, 'sheetMetrics'), rows: buildMetricRows(report, units, locale) },
    {
      name: exportText(locale, 'sheetRecommendations'),
      rows: buildRecommendationRows(report, units, locale),
    },
    { name: exportText(locale, 'sheetSafety'), rows: buildSafetyRows(report, locale) },
  ];
  const tables = sheets
    .map(
      ({ name, rows }) =>
        `<h3>${escapeHtmlCell(name)}</h3><table border="1" cellspacing="0" cellpadding="4">${rows
          .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtmlCell(safeCell(cell))}</td>`).join('')}</tr>`)
          .join('')}</table>`,
    )
    .join('\n');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtmlCell(exportText(locale, 'reportTitle'))}</title></head><body>${tables}</body></html>`;
}
