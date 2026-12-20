import type { ComprehensiveReport, ReportMetric, SupportScheduleSection } from './comprehensive-report.engine';
import { labValueLabelHtml } from '../core/lab-value-label';
import type { LabBound } from '../core/lab-bound';
import { isIsoDate } from '../core/local-date';

/** Режим периода отчёта: пресеты UI (7/30/90 дней) или произвольный диапазон дат. */
export type ReportPeriodMode = '7d' | '30d' | '90d' | 'custom';

export interface ReportPeriodMetaLike {
  type?: string;
  dateFrom?: string;
  dateTo?: string;
  periodMode?: unknown;
}

export function isReportPeriodMode(value: unknown): value is ReportPeriodMode {
  return value === '7d' || value === '30d' || value === '90d' || value === 'custom';
}

/** Язык печатных экспортов отчёта; по умолчанию 'ru' (RU-вывод не меняется). */
export type ReportLocale = 'ru' | 'en';

/** Единицы отображения отчёта: метрика (по умолчанию) или имперская (lb/in). */
export type ReportUnits = 'metric' | 'imperial';

/** ISO-дата YYYY-MM-DD → DD.MM.YYYY (невалидную строку возвращает как есть). */
export function formatIsoDateRu(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso || '');
}

/** ISO-дата YYYY-MM-DD → MM/DD/YYYY для EN-вывода (невалидную строку возвращает как есть). */
function formatIsoDateEn(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[2]}/${m[3]}/${m[1]}` : String(iso || '');
}

/** Разница в календарных днях между ISO-датами; null, если даты невалидны. */
export function reportDaySpan(dateFrom: string, dateTo: string): number | null {
  if (!isIsoDate(dateFrom) || !isIsoDate(dateTo)) return null;
  const from = Date.parse(`${dateFrom}T00:00:00Z`);
  const to = Date.parse(`${dateTo}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round((to - from) / 86_400_000);
}

/**
 * Режим периода: явный periodMode из метаданных/записи важнее догадок по датам.
 * Для старых записей без periodMode weekly → 7д, 90 дней → 90д, 30 дней → 30д,
 * иначе произвольный (в т.ч. 7/14 дней у monthly — не «Месяц»).
 */
export function resolveReportPeriodMode(metaOrMode?: ReportPeriodMetaLike | ReportPeriodMode | null): ReportPeriodMode {
  if (isReportPeriodMode(metaOrMode)) return metaOrMode;
  const meta = metaOrMode && typeof metaOrMode === 'object' ? metaOrMode : {};
  if (isReportPeriodMode(meta.periodMode)) return meta.periodMode;
  const type = typeof meta.type === 'string' ? meta.type : '';
  if (type === 'weekly') return '7d';
  const span = reportDaySpan(meta.dateFrom || '', meta.dateTo || '');
  if (span === 90) return '90d';
  if (span === 30) return '30d';
  if (span === null) return '30d';
  return 'custom';
}

/**
 * Единая подпись периода для шапки HTML, снимка архива, XLSX и поиска:
 * пресеты — «Неделя 7д» / «Месяц 30д» / «Период 90д»; произвольный диапазон —
 * «Произвольный период · DD.MM.YYYY — DD.MM.YYYY» (даже если он 7/14/30 дней).
 */
export function reportPeriodLabel(
  metaOrMode?: ReportPeriodMetaLike | ReportPeriodMode | null,
  locale: ReportLocale = 'ru',
): string {
  const en = locale === 'en';
  const preset = (mode: ReportPeriodMode): string => {
    if (mode === '7d') return en ? 'Week 7d' : 'Неделя 7д';
    if (mode === '30d') return en ? 'Month 30d' : 'Месяц 30д';
    if (mode === '90d') return en ? 'Period 90d' : 'Период 90д';
    return en ? 'Custom period' : 'Произвольный период';
  };
  if (isReportPeriodMode(metaOrMode)) return preset(metaOrMode);
  const meta = metaOrMode && typeof metaOrMode === 'object' ? metaOrMode : {};
  const mode = resolveReportPeriodMode(meta);
  if (mode !== 'custom') return preset(mode);
  const fmt = en ? formatIsoDateEn : formatIsoDateRu;
  const from = fmt(meta.dateFrom || '');
  const to = fmt(meta.dateTo || '');
  return from || to
    ? `${en ? 'Custom period' : 'Произвольный период'} · ${from || '—'} — ${to || '—'}`
    : en
      ? 'Custom period'
      : 'Произвольный период';
}

/** Единые русские подписи целей (зеркало UserGoalsSection). */
export const REPORT_GOAL_LABELS: Record<string, string> = {
  bulk: 'Набор массы',
  mass: 'Набор массы',
  cut: 'Сушка',
  maintenance: 'Поддержание',
  strength: 'Сила',
  hypertrophy: 'Гипертрофия',
  rehab: 'Реабилитация',
  recomposition: 'Рекомпозиция',
  recomp: 'Рекомпозиция',
  health: 'Здоровье',
};

/** EN-подписи целей (те же ключи, что у REPORT_GOAL_LABELS). */
export const REPORT_GOAL_LABELS_EN: Record<string, string> = {
  bulk: 'Mass gain',
  mass: 'Mass gain',
  cut: 'Cutting',
  maintenance: 'Maintenance',
  strength: 'Strength',
  hypertrophy: 'Hypertrophy',
  rehab: 'Rehabilitation',
  recomposition: 'Recomposition',
  recomp: 'Recomposition',
  health: 'Health',
};

/** Подпись цели: известная — из общего словаря, неизвестная — как есть (HTML экранирует вызывающий). */
export function reportGoalLabel(goal: unknown, locale: ReportLocale = 'ru'): string {
  const map = locale === 'en' ? REPORT_GOAL_LABELS_EN : REPORT_GOAL_LABELS;
  const raw = goal === null || goal === undefined ? '' : String(goal).trim();
  if (!raw) return map.maintenance;
  return Object.prototype.hasOwnProperty.call(map, raw) ? map[raw] : raw;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/**
 * В src печатного отчёта допускаем только встроенные data:image base64 (png/jpeg/webp/gif):
 * внешние URL, javascript: и data:text/html отклоняем. Остаток значения всё равно
 * экранируется escapeHtml при вставке в атрибут.
 */
function safeReportImageSrc(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!/^data:image\/(?:png|jpe?g|webp|gif);base64,\S/i.test(raw)) return '';
  return raw;
}

export interface ComprehensiveReportHtmlOptions {
  /** Язык заголовков/шапок/подписей; по умолчанию 'ru'. */
  locale?: ReportLocale;
  /** Единицы веса/длины; по умолчанию 'metric' (RU-метрика байт-в-байт как раньше). */
  units?: ReportUnits;
}

const KG_PER_LB = 0.45359237;
const CM_PER_INCH = 2.54;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const roundUnit1 = (n: number): number => Math.round(n * 10) / 10;

export function generateComprehensiveReportHTML(
  report: ComprehensiveReport,
  periodMode?: ReportPeriodMode,
  opts?: ComprehensiveReportHtmlOptions,
): string {
  const locale: ReportLocale = opts?.locale === 'en' ? 'en' : 'ru';
  const en = locale === 'en';
  const imperial = opts?.units === 'imperial';
  const t = (ru: string, eng: string): string => (en ? eng : ru);
  const reportDate = (iso: string): string => (en ? formatIsoDateEn(iso) : String(iso ?? ''));
  const { meta, sections, support, userNotes, recommendations, photos, trends } = report;
  const metaExt = meta as typeof meta & { periodMode?: unknown };
  const periodMeta: ReportPeriodMetaLike = {
    type: meta.type,
    dateFrom: meta.dateFrom,
    dateTo: meta.dateTo,
    periodMode: periodMode ?? metaExt.periodMode,
  };
  const resolvedPeriodMode = resolveReportPeriodMode(periodMeta);
  const periodLabel = reportPeriodLabel(periodMeta, locale);
  const periodRangeSuffix =
    resolvedPeriodMode === 'custom'
      ? ''
      : ` | ${escapeHtml(reportDate(meta.dateFrom))} — ${escapeHtml(reportDate(meta.dateTo))}`;

  const statusBadge = (status?: string, unproven?: 'bound' | 'no_norm') => {
    // Проход 154: запись без вердикта называется, а не тонет в сером «—».
    if (unproven) {
      const text = unproven === 'bound' ? t('БЕЗ ВЫВОДА', 'NO VERDICT') : t('НЕТ НОРМЫ', 'NO NORM');
      return `<span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;background:#64748b1a;color:#64748b;border:1px solid #64748b44;">${text}</span>`;
    }
    if (!status || status === 'info') return '<span style="color:#94a3b8;font-size:10px;">—</span>';
    const map: Record<string, string> = {
      normal: t('НОРМА', 'NORMAL'),
      warning: t('ВНИМАНИЕ', 'WARNING'),
      critical: t('КРИТИЧНО', 'CRITICAL'),
      info: t('ИНФО', 'INFO'),
    };
    const colorMap: Record<string, string> = {
      normal: '#22c55e',
      warning: '#f59e0b',
      critical: '#ef4444',
      info: '#94a3b8',
    };
    if (!Object.prototype.hasOwnProperty.call(map, status) || !Object.prototype.hasOwnProperty.call(colorMap, status)) {
      return '<span style="color:#94a3b8;font-size:10px;">—</span>';
    }
    return `<span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;background:${colorMap[status]}22;color:${colorMap[status]};border:1px solid ${colorMap[status]}44;">${escapeHtml(map[status])}</span>`;
  };

  const formatVal = (v: number | string | null | undefined): string => {
    if (v === undefined || v === null) return '—';
    if (typeof v === 'number') return v % 1 === 0 ? String(v) : v.toFixed(1);
    return String(v);
  };

  // Имперские единицы: конвертируем только числовые кг/см (строковые значения —
  // уже готовый текст вроде «Грудь 12.3т» — не трогаем).
  type MetricKind = 'kg' | 'cm' | 't' | null;
  const metricKindOf = (m: ReportMetric): MetricKind => {
    const numeric = isFiniteNumber(m.prev) || isFiniteNumber(m.current) || isFiniteNumber(m.delta);
    if (!numeric) return null;
    if (m.unit === 'кг') return 'kg';
    if (m.unit === 'см') return 'cm';
    if (m.unit === 'т') return 't';
    return null;
  };
  const convertMetricValue = (
    v: number | string | null | undefined,
    kind: MetricKind,
  ): number | string | null | undefined => {
    if (!imperial || !kind || !isFiniteNumber(v)) return v;
    if (kind === 'kg') return roundUnit1(v / KG_PER_LB);
    if (kind === 't') return roundUnit1((v * 1000) / KG_PER_LB);
    return roundUnit1(v / CM_PER_INCH);
  };
  const metricUnitLabel = (kind: Exclude<MetricKind, null>): string => {
    if (kind === 'kg' || kind === 't') return imperial ? 'lb' : kind === 'kg' ? t('кг', 'kg') : t('т', 't');
    return imperial ? t('дюйм', 'in') : t('см', 'cm');
  };

  // Проход 143: лабораторное значение печатается вместе со знаком границы, а
  // знак «<» в HTML — сущность, иначе браузер видит начало тега.
  const formatLabVal = (v: number | string | null | undefined, bound?: LabBound): string => {
    const text = formatVal(v);
    if (text === '—') return text;
    return labValueLabelHtml(escapeHtml(text), bound);
  };

  const deltaStr = (m: ReportMetric, kind: MetricKind = null) => {
    // Проход 143: у обрезанного числа разность не доказана («>1000 → 800» — это
    // «упало на 200 или меньше»), поэтому в ячейке «—», а не пусто: пустая
    // ячейка читается как «без изменений».
    if (m.bound || m.prevBound) return '—';
    if (m.delta === undefined || m.delta === null) return '';
    const sign = m.delta > 0 ? '+' : '';
    const pct =
      m.deltaPct !== undefined && m.deltaPct !== null ? ` (${m.deltaPct > 0 ? '+' : ''}${m.deltaPct.toFixed(1)}%)` : '';
    const unit = kind ? metricUnitLabel(kind) : m.unit || '';
    return escapeHtml(`${sign}${formatVal(convertMetricValue(m.delta, kind))}${unit ? ` ${unit}` : ''}${pct}`);
  };

  const deltaArrow = (m: ReportMetric) => {
    if (m.trend === 'up') return ' ↑';
    if (m.trend === 'down') return ' ↓';
    if (m.trend === 'stable') return ' →';
    return '';
  };

  const sectionsHTML = sections
    .map((section) => {
      const unprovenBound = section.metrics.filter((m) => m.unproven === 'bound').length;
      const unprovenNorm = section.metrics.filter((m) => m.unproven === 'no_norm').length;
      const unprovenTotal = unprovenBound + unprovenNorm;
      // Проход 154: «запись без вывода» не исчезает из отчёта — под таблицей
      // печатается счётчик с причиной, иначе «—» в статусе читается как «норма».
      const unprovenNote =
        unprovenTotal > 0
          ? `<div data-lab-unproven="${escapeHtml(unprovenTotal)}" style="font-size:9pt;color:#64748b;margin-top:4pt;">${t('Без вывода:', 'Without verdict:')} ${[
              unprovenBound > 0
                ? `${escapeHtml(unprovenBound)} ${t('— граница бланка не доказывает сторону', '— lab form bound does not prove the side')}`
                : '',
              unprovenNorm > 0
                ? `${escapeHtml(unprovenNorm)} ${t('— норма для маркера не найдена', '— no norm found for the marker')}`
                : '',
            ]
              .filter(Boolean)
              .join('; ')}</div>`
          : '';
      const metricsHTML = section.metrics
        .map((m) => {
          const kind = metricKindOf(m);
          const prevVal = convertMetricValue(m.prev, kind);
          const curVal = convertMetricValue(m.current, kind);
          return `
      <tr>
        <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;">${escapeHtml(m.label)}</td>
        <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${formatLabVal(prevVal, m.prevBound)}</td>
        <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;font-weight:600;">${formatLabVal(curVal, m.bound)}${deltaArrow(m)}</td>
        <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${deltaStr(m, kind)}</td>
        <td style="padding:4px 8px;border:1px solid #ddd;text-align:center;">${statusBadge(m.status, m.unproven)}</td>
      </tr>
    `;
        })
        .join('');

      return `
      <div style="margin-bottom:16pt;page-break-inside:avoid;">
        <h2 style="font-size:13pt;border-left:3px solid #00e68a;padding-left:8px;margin:12pt 0 6pt;">${escapeHtml(section.icon)} ${escapeHtml(section.title)}</h2>
        <table style="width:100%;border-collapse:collapse;">
          <thead>
            <tr style="background:#f0f0f0;">
              <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:left;">${t('Метрика', 'Metric')}</th>
              <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">${t('Начало периода', 'Period start')}</th>
              <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">${t('Текущее', 'Current')}</th>
              <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">Δ</th>
              <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">${t('Статус', 'Status')}</th>
            </tr>
          </thead>
          <tbody>${metricsHTML}</tbody>
        </table>
        ${unprovenNote}
      </div>
    `;
    })
    .join('');

  const courseTable = support.course.substances
    .map(
      (s) => `
    <tr>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;">${escapeHtml(s.name)}</td>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(s.className || '—')}</td>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(s.doseDisplay)}</td>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${s.route === 'inject' ? t('Инъекция', 'Injection') : t('Орально', 'Oral')}</td>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(s.frequency)}</td>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(s.startWeek)}-${escapeHtml(s.endWeek)}</td>
    </tr>
  `,
    )
    .join('');

  const supplementsTable =
    support.supplements.length > 0
      ? `
    <h3 style="font-size:11pt;color:#666;margin:8pt 0 4pt;">💊 ${t('БАДы', 'Supplements')} (${support.supplements.length})</h3>
    <table style="width:100%;border-collapse:collapse;">
      <thead><tr style="background:#fafafa;">
        <th style="border:1px solid #ddd;padding:3px 6px;font-size:9pt;">ID</th>
        <th style="border:1px solid #ddd;padding:3px 6px;font-size:9pt;">${t('Название', 'Name')}</th>
        <th style="border:1px solid #ddd;padding:3px 6px;font-size:9pt;">${t('Доза', 'Dose')}</th>
        <th style="border:1px solid #ddd;padding:3px 6px;font-size:9pt;">${t('Источник', 'Source')}</th>
      </tr></thead>
      <tbody>${support.supplements
        .map(
          (s) => `
        <tr>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;">${escapeHtml(s.id)}</td>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;">${escapeHtml(s.name)}</td>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(s.doseMg > 0 ? `${s.doseMg} ${s.unit}` : '—')}</td>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(s.source)}</td>
        </tr>
      `,
        )
        .join('')}</tbody>
    </table>
  `
      : '';

  const monitoringHTML = support.monitoring
    .map(
      (m) => `
    <tr>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;">${escapeHtml(m.marker)}</td>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;">${escapeHtml(m.when)}</td>
      <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;">${escapeHtml(m.targetRange || '—')}</td>
    </tr>
  `,
    )
    .join('');

  const recommendationsHTML = recommendations
    .map((r) => {
      const color = r.priority === 'critical' ? '#ef4444' : r.priority === 'warning' ? '#f59e0b' : '#3b82f6';
      const priority = escapeHtml(String(r.priority ?? '').toUpperCase());
      return `<div style="margin:4pt 0;padding:4pt 8pt;border-left:3px solid ${color};background:${color}11;font-size:10pt;">[${priority}] <b>${escapeHtml(r.section)}:</b> ${escapeHtml(r.text)}</div>`;
    })
    .join('');

  // Блоки безопасности печатаются во всех шаблонах и не зависят от набора
  // разделов: дефициты и конфликты поддержки важнее порядка/фильтра отчёта.
  const depletionWarnings = Array.isArray(support?.depletionWarnings) ? support.depletionWarnings : [];
  const conflicts = Array.isArray(support?.conflicts) ? support.conflicts : [];
  const depletionHTML =
    depletionWarnings.length > 0
      ? `
    <div data-report-safety="depletion" style="margin-bottom:16pt;page-break-inside:avoid;padding:8pt 10pt;border-left:4px solid #f59e0b;background:#fffbeb;border-radius:4px;">
      <h2 style="font-size:13pt;color:#92400e;margin:0 0 6pt;">⚠ ${t('Предупреждения по дефицитам', 'Depletion warnings')}</h2>
      ${depletionWarnings
        .map(
          (w) =>
            `<div style="margin:4pt 0;font-size:10pt;"><b>${escapeHtml(`${w.depleter} → ${w.depleted}`)}</b>: ${escapeHtml(w.recommendation)}</div>`,
        )
        .join('')}
    </div>
  `
      : '';
  const conflictsHTML =
    conflicts.length > 0
      ? `
    <div data-report-safety="conflicts" style="margin-bottom:16pt;page-break-inside:avoid;padding:8pt 10pt;border-left:4px solid #ef4444;background:#fef2f2;border-radius:4px;">
      <h2 style="font-size:13pt;color:#991b1b;margin:0 0 6pt;">⚠ ${t('Конфликты поддержки', 'Support conflicts')}</h2>
      ${conflicts
        .map(
          (c) =>
            `<div style="margin:4pt 0;font-size:10pt;"><b>${escapeHtml(`${c.a} + ${c.b}`)}</b>: ${escapeHtml(c.effect)}${c.severity ? ` [${escapeHtml(c.severity)}]` : ''}${c.advice ? ` — ${escapeHtml(c.advice)}` : ''}</div>`,
        )
        .join('')}
    </div>
  `
      : '';
  const safetyHTML = `${depletionHTML}${conflictsHTML}`;

  const photosHTML =
    photos && photos.length > 0
      ? `
    <div style="margin-bottom:16pt;page-break-inside:avoid;">
      <h2 style="font-size:13pt;border-left:3px solid #ec4899;padding-left:8px;margin:12pt 0 6pt;">📸 ${t('Фото прогресса', 'Progress photos')}</h2>
      <div style="display:flex;flex-wrap:wrap;gap:8pt;">
        ${photos
          .map((p) => {
            // В отчёт печатаем только реальные data:image base64 — внешние URL,
            // javascript: и data:text/html в src не допускаем даже экранированными.
            const src = safeReportImageSrc(p.dataUrl);
            if (!src) return '';
            return `
          <div style="width:45%;">
            <img src="${escapeHtml(src)}" style="width:100%;border-radius:6px;border:1px solid #ccc;" />
            <div style="font-size:9pt;color:#666;margin-top:2px;">${escapeHtml(reportDate(p.date))} ${escapeHtml(p.label || '')}</div>
          </div>
        `;
          })
          .join('')}
      </div>
    </div>
  `
      : '';

  const trendsHTML = trends
    ? `
    <div style="margin-bottom:16pt;page-break-inside:avoid;">
      <h2 style="font-size:13pt;border-left:3px solid #06b6d4;padding-left:8px;margin:12pt 0 6pt;">📈 ${t('Тренды по неделям', 'Weekly trends')}</h2>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="background:#f0f0f0;">
          <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;">${t('Неделя', 'Week')}</th>
          <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">${t(imperial ? 'Вес (lb)' : 'Вес (кг)', imperial ? 'Weight (lb)' : 'Weight (kg)')}</th>
          <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">${t('HRV (мс)', 'HRV (ms)')}</th>
          <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">${t(imperial ? 'Объём (lb)' : 'Объём (т)', imperial ? 'Volume (lb)' : 'Volume (t)')}</th>
          <th style="border:1px solid #ddd;padding:4px 8px;font-size:9pt;text-align:center;">${t('Риск', 'Risk')}</th>
        </tr></thead>
        <tbody>
          ${trends.weightWeekly
            .map(
              (w, i) => `
            <tr>
              <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;font-weight:600;">${escapeHtml(w.week)}</td>
              <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(
                w.kg ? (imperial ? roundUnit1(w.kg / KG_PER_LB).toFixed(1) : w.kg.toFixed(1)) : '—',
              )}</td>
              <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(trends.hrvWeekly[i]?.avg ? Math.round(trends.hrvWeekly[i].avg) : '—')}</td>
              <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(
                (() => {
                  const tonnes = trends.volumeWeekly[i]?.tonnes;
                  if (!tonnes) return '—';
                  if (!imperial) return tonnes.toFixed(1);
                  const lb = roundUnit1((tonnes * 1000) / KG_PER_LB);
                  return Number.isInteger(lb) ? String(lb) : lb.toFixed(1);
                })(),
              )}</td>
              <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(trends.riskWeekly[i]?.score ? Math.round(trends.riskWeekly[i].score) : '—')}</td>
            </tr>
          `,
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `
    : '';

  const pedRiskHTML = report.pedRisk
    ? `
    <div style="margin-bottom:16pt;page-break-inside:avoid;">
      <h2 style="font-size:13pt;border-left:3px solid #f97316;padding-left:8px;margin:12pt 0 6pt;">🛡️ ${t('Риск-оценка PED', 'PED risk assessment')}</h2>
      <div style="font-size:10pt;margin-bottom:6pt;font-weight:600;">${escapeHtml(
        `${t('PED риск', 'PED risk')}: ${t('до', 'up to')} ${report.pedRisk.riskBefore} → ${t('после', 'after')} ${report.pedRisk.riskAfter} ${t('баллов', 'points')}${Array.isArray(report.pedRisk.subs) && report.pedRisk.subs.length > 0 ? `; ${t('активные БАД', 'active supplements')}: ${report.pedRisk.subs.join(', ')}` : ''}`,
      )}</div>
      <table style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;"><b>${t('Риск до поддержки', 'Risk before support')}</b></td>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(report.pedRisk.riskBefore)} ${t('баллов', 'points')}</td>
        </tr>
        <tr>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;"><b>${t('Риск после поддержки', 'Risk after support')}</b></td>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(report.pedRisk.riskAfter)} ${t('баллов', 'points')}</td>
        </tr>
        <tr>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;"><b>${t('Снижение риска', 'Risk reduction')}</b></td>
          <td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(report.pedRisk.riskBefore > 0 ? Math.round((1 - report.pedRisk.riskAfter / report.pedRisk.riskBefore) * 100) : 0)}%</td>
        </tr>
        ${
          typeof report.pedRisk.supportScore === 'number'
            ? `<tr><td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;"><b>${t('Оценка поддержки', 'Support score')}</b></td><td style="padding:4px 8px;border:1px solid #ddd;font-size:10pt;text-align:center;">${escapeHtml(report.pedRisk.supportScore)}</td></tr>`
            : ''
        }
      </table>
      ${report.pedRisk.subs && report.pedRisk.subs.length > 0 ? `<div style="margin-top:6pt;font-size:10pt;color:#666;"><b>${t('Активные БАД:', 'Active supplements:')}</b> ${escapeHtml(report.pedRisk.subs.join(', '))}</div>` : ''}
      ${
        report.pedRisk.riskStatus && report.pedRisk.riskStatus !== 'ok'
          ? `<div style="margin-top:6pt;font-size:10pt;color:#b91c1c;"><b>${t('Полнота расчёта риска:', 'Risk calculation completeness:')}</b> ${report.pedRisk.riskStatus === 'no_data' ? t('не рассчитан', 'not calculated') : t('неполный', 'incomplete')}${report.pedRisk.unmodeledDrugs && report.pedRisk.unmodeledDrugs.length > 0 ? ` — ${t('не смоделированы', 'not modeled')}: ${escapeHtml(report.pedRisk.unmodeledDrugs.join(', '))}, ${t('их вклад принят за 0, риск занижен', 'contribution assumed 0, risk underestimated')}` : ''}</div>`
          : ''
      }
      ${report.pedRisk.supportDerived && report.pedRisk.supportDerived.length > 0 ? `<div style="margin-top:4pt;font-size:9pt;color:#666;">${t('Оценочное покрытие (q=C, механизмы выведены из каталога):', 'Estimated coverage (q=C, mechanisms derived from catalog):')} ${escapeHtml(report.pedRisk.supportDerived.join(', '))} ${t('— вклад правдоподобен, но не доказан.', '— contribution plausible but not proven.')}</div>` : ''}
    </div>
  `
    : '';

  return `<!DOCTYPE html>
<html lang="${en ? 'en' : 'ru'}">
<head>
  <meta charset="UTF-8">
  <title>Health Report — ${escapeHtml(meta.userName)}</title>
  <style>
    @page { size: A4; margin: 15mm; }
    body { font-family: Georgia, 'Times New Roman', serif; font-size: 11pt; line-height: 1.4; color: #111; max-width: 850px; margin: 0 auto; padding: 20px; }
    h1 { font-size: 18pt; border-bottom: 2px solid #007aff; padding-bottom: 8px; margin-bottom: 12px; }
    h2 { font-size: 13pt; margin-top: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #ddd; padding: 4px 8px; font-size: 10pt; }
    th { background: #f0f0f0; font-weight: 600; }
    .footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid #ccc; font-size: 9pt; color: #666; text-align: center; }
    .notes-box { border: 1px dashed #999; padding: 10px; min-height: 60px; margin-top: 8px; font-size: 10pt; }
    .no-print { display: none; }
    @media print { body { margin: 0; } .no-print { display: none !important; } }
  </style>
</head>
<body>
  <h1>📊 ${t('Комплексный отчёт', 'Comprehensive report')} | ${escapeHtml(periodLabel)}${periodRangeSuffix}</h1>
  <div style="margin-bottom:12px;font-size:10pt;color:#666;">
    <b>${t('Пациент:', 'Patient:')}</b> ${escapeHtml(meta.userName)} | <b>${t('Возраст:', 'Age:')}</b> ${escapeHtml(meta.age || '—')} | <b>${t('Пол:', 'Sex:')}</b> ${meta.sex === 'male' ? '♂' : meta.sex === 'female' ? '♀' : '—'} |
    <b>${t('Период:', 'Goal:')}</b> ${escapeHtml(reportGoalLabel(meta.period, locale))} |
    ${meta.courseWeek ? `<b>${t('Курс:', 'Cycle:')}</b> ${t('Неделя', 'Week')} ${escapeHtml(meta.courseWeek)}${meta.coursePhase ? ` (${escapeHtml(meta.coursePhase)})` : ''}` : ''}
  </div>

  ${safetyHTML}

  ${sectionsHTML}

  <div style="margin-bottom:16pt;page-break-inside:avoid;">
    <h2 style="font-size:13pt;border-left:3px solid #f59e0b;padding-left:8px;margin:12pt 0 6pt;">💉 ${t('Курс ААС', 'AAS cycle')}</h2>
    ${
      support.course.isActive
        ? `
      <div style="font-size:10pt;margin-bottom:6pt;"><b>${t('Старт:', 'Start:')}</b> ${escapeHtml(reportDate(support.course.startDate))} | <b>${t('Неделя:', 'Week:')}</b> ${escapeHtml(support.course.weekCurrent)} ${t('из', 'of')} ${escapeHtml(support.course.weekTotal)} | <b>${t('Фаза:', 'Phase:')}</b> ${escapeHtml(support.course.phase)}</div>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="background:#f0f0f0;"><th style="border:1px solid #ddd;padding:4px 8px;">${t('Вещество', 'Substance')}</th><th style="border:1px solid #ddd;padding:4px 8px;">${t('Класс', 'Class')}</th><th style="border:1px solid #ddd;padding:4px 8px;">${t('Доза', 'Dose')}</th><th style="border:1px solid #ddd;padding:4px 8px;">${t('Путь', 'Route')}</th><th style="border:1px solid #ddd;padding:4px 8px;">${t('Кратность', 'Frequency')}</th><th style="border:1px solid #ddd;padding:4px 8px;">${t('Недели', 'Weeks')}</th></tr></thead>
        <tbody>${courseTable}</tbody>
      </table>
    `
        : `<div style="font-size:10pt;color:#666;">${t('Курс не активен', 'Cycle is not active')}</div>`
    }
  </div>

  <div style="margin-bottom:16pt;page-break-inside:avoid;">
    <h2 style="font-size:13pt;border-left:3px solid #00e68a;padding-left:8px;margin:12pt 0 6pt;">💊 ${t('Поддержка', 'Support')}</h2>
    ${supplementsTable}
    <div style="margin-top:8pt;font-size:10pt;">
      <b>${t('Лекарства:', 'Medications:')}</b> ${support.medications.map((m) => escapeHtml(`${m.name} ${m.doseMg}${m.unit} ${m.frequency}`)).join('; ') || t('Нет', 'None')}
    </div>
    <div style="margin-top:8pt;font-size:10pt;">
      <b>${t('Нагрузка:', 'Pill burden:')}</b> ${escapeHtml(support.pillBurden.totalSubstances)} ${t('веществ', 'substances')}, ~${escapeHtml(support.pillBurden.pillsPerDay)} ${t('таб/день', 'pills/day')} (${escapeHtml(support.pillBurden.morning)}+${escapeHtml(support.pillBurden.afternoon)}+${escapeHtml(support.pillBurden.evening)}) | ${escapeHtml(support.pillBurden.feasibility)}
    </div>
  </div>

  <div style="margin-bottom:16pt;page-break-inside:avoid;">
    <h2 style="font-size:13pt;border-left:3px solid #3b82f6;padding-left:8px;margin:12pt 0 6pt;">🔬 ${t('Мониторинг анализов', 'Lab monitoring')}</h2>
    <table style="width:100%;border-collapse:collapse;">
      <thead><tr style="background:#f0f0f0;"><th style="border:1px solid #ddd;padding:4px 8px;">${t('Маркер', 'Marker')}</th><th style="border:1px solid #ddd;padding:4px 8px;">${t('Когда', 'When')}</th><th style="border:1px solid #ddd;padding:4px 8px;">${t('Цель', 'Target')}</th></tr></thead>
      <tbody>${monitoringHTML}</tbody>
    </table>
  </div>

  ${trendsHTML}
  ${pedRiskHTML}
  ${photosHTML}

  <div style="margin-bottom:16pt;page-break-inside:avoid;">
    <h2 style="font-size:13pt;border-left:3px solid #ef4444;padding-left:8px;margin:12pt 0 6pt;">📋 ${t('Рекомендации для врача', 'Recommendations for the doctor')}</h2>
    ${recommendationsHTML || `<div style="font-size:10pt;color:#666;">${t('Нет рекомендаций', 'No recommendations')}</div>`}
  </div>

  <div style="margin-bottom:16pt;page-break-inside:avoid;">
    <h2 style="font-size:13pt;border-left:3px solid #8b5cf6;padding-left:8px;margin:12pt 0 6pt;">📝 ${t('Дополнительные сведения', 'Additional information')}</h2>
    <div class="notes-box">${userNotes ? escapeHtml(userNotes) : t('Запишите всё, что считаете важным для врача: стресс, изменения сна, диеты, побочные эффекты, вопросы...', 'Write down anything important for the doctor: stress, sleep changes, diets, side effects, questions...')}</div>
  </div>

  <div class="footer">
    ${t('Сформировано автоматически', 'Generated automatically')} | ${escapeHtml(new Date().toLocaleString(en ? 'en-US' : 'ru-RU'))} | Health Engine TZ v2 | ${t('Для передачи курирующему врачу', 'For sharing with the supervising doctor')}
  </div>

  <div class="no-print" style="margin-top:12pt;padding:8pt;background:#f5f5f5;border-radius:8px;font-size:9pt;color:#666;">
    <b>${t('Печать:', 'Print:')}</b> ${t('Ctrl+P (или ⌘+P) → Сохранить как PDF. Поля с рамкой можно редактировать перед печатью.', 'Ctrl+P (or ⌘+P) → Save as PDF. Bordered fields can be edited before printing.')}
  </div>
</body>
</html>`;
}
