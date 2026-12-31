import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { generateComprehensiveReport } from '../../engines/comprehensive-report.engine';
import { generateComprehensiveReportHTML } from '../../engines/comprehensive-report-html';
import { loadReportPhotosWithMigration, saveReportPhotos } from '../../engines/report-photo-store';
import { ReportSparkline } from '../../ui/components/ReportSparkline';
import { MetricCard } from '../../ui/components/MetricCard';
import type { ComprehensiveReport, ProgressPhoto, ReportMetric } from '../../engines/comprehensive-report.engine';
import { NativeIcon, type NativeIconName } from '../native/NativeIcons';
import { colors, inputStyle } from '../screens/ProfileScreen_v2/ui';

/** Иконки секций комплексного отчёта (kit v2) по id секции из comprehensive-report.engine. */
const REPORT_SECTION_ICONS: Record<string, NativeIconName> = {
  anthropometry: 'ruler',
  labs: 'flask',
  risks: 'alertTriangle',
  training: 'dumbbell',
  nutrition: 'utensils',
  recovery: 'moon',
  blood_pressure: 'heart',
  course: 'syringe',
  symptoms: 'list',
  ped_risk: 'shield',
};
const REPORT_EMOJI_RE = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;
const REPORT_HEADING_EMOJI_RE = /(<h[1-3]\b[^>]*>)\s*(?:[\p{Extended_Pictographic}\uFE0F\u200D]+\s*)+/gu;

/** Убирает эмодзи-префиксы заголовков печатного HTML-отчёта (контент пользователя не трогаем). */
function stripReportHeadingEmoji(html: string): string {
  return html.replace(REPORT_HEADING_EMOJI_RE, '$1');
}

/** Текст статуса без эмодзи (RU-лейблы apk-share приходят с эмодзи-префиксами). */
function stripReportEmoji(text: string): string {
  return text
    .replace(REPORT_EMOJI_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const ATH_CARD: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
};
import { isIsoDate, localIsoDate, localIsoDateOffset } from '../../core/local-date';
import { getLocale } from '../../data/interactions-labels';
import { formatProfileDate, localeTag, pick, useLocale, type Locale } from './ProfileScreen_v2/profile-i18n';
import { useProfileRefresh } from '../../core/profile-manager';
import {
  convertKgText,
  formatWeight,
  getProfileUnits,
  heightInputUnitLabel,
  lengthToDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from './ProfileScreen_v2/diary-units';
import {
  copyOrShareText,
  printHtmlApk,
  saveBlobApk,
  saveTextFileApk,
  shareOutcomeLabel,
  type ApkShareOutcome,
} from '../../core/apk-share';
import {
  applyReportTemplate,
  isReportTemplate,
  reportTemplateDescription,
  reportTemplateLabel,
  REPORT_TEMPLATES,
  type ReportTemplate,
} from './ProfileScreen_v2/report-templates';
import {
  buildReportXlsxBuffer,
  buildReportXlsHtml,
  formatIsoDateRu,
  REPORT_XLSX_MIME,
  reportDaySpan,
  reportPeriodLabel,
  reportPeriodSummary,
  resolveReportPeriodMode,
  type ReportPeriodMetaLike,
  type ReportPeriodMode,
} from './ProfileScreen_v2/report-export';

const STORAGE_KEY = 'he_comprehensive_report_notes';
const PROFILE_REPORTS_KEY = 'he_profile_reports';
const PROFILE_REPORTS_MAX = 20;
const REPORT_SNAPSHOT_MAX_CHARS = 60_000;
const REPORT_CUSTOM_MAX_SPAN_DAYS = 366;
const PROGRESS_PHOTOS_MAX = 4;
const PROGRESS_PHOTO_MAX_FILE_BYTES = 12 * 1024 * 1024;
const PROGRESS_PHOTO_MAX_DATA_URL_CHARS = 1_500_000;
const PROGRESS_PHOTOS_TOTAL_DATA_URL_CHARS = 2_500_000;
const PROGRESS_PHOTO_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i;
type LocalizedText = { ru: string; en: string };
const PROGRESS_PHOTO_STORE_ERROR: LocalizedText = {
  ru: 'Не удалось сохранить фото: недостаточно места в хранилище',
  en: 'Could not save photos: not enough storage space',
};
const PROGRESS_PHOTO_BUDGET_ERROR: LocalizedText = {
  ru: 'Фото не загружены: файлы слишком большие (превышен суммарный лимит размера фото)',
  en: 'Photos not uploaded: files are too large (total photo size limit exceeded)',
};

const REPORT_TEMPLATE_LABELS_EN: Record<ReportTemplate, string> = {
  full: 'Full',
  doctor: 'For doctor',
  coach: 'For coach',
};

const REPORT_TEMPLATE_DESCRIPTIONS_EN: Record<ReportTemplate, string> = {
  full: 'All sections, photos, trends and recommendations in original order.',
  doctor: 'Labs, risks, blood pressure, symptoms and recommendations with notes; no photos or trends.',
  coach: 'Training, weight, recovery, support, photos and trends; recommendations — safety only.',
};

function localizedTemplateLabel(template: ReportTemplate, locale: Locale = 'ru'): string {
  if (locale !== 'en') return reportTemplateLabel(template);
  const t = isReportTemplate(template) ? template : 'full';
  return REPORT_TEMPLATE_LABELS_EN[t];
}

function localizedTemplateDescription(template: ReportTemplate, locale: Locale = 'ru'): string {
  if (locale !== 'en') return reportTemplateDescription(template);
  const t = isReportTemplate(template) ? template : 'full';
  return REPORT_TEMPLATE_DESCRIPTIONS_EN[t];
}

function localizedPeriodLabel(meta: ReportPeriodMetaLike, locale: Locale): string {
  return reportPeriodLabel(meta, undefined, undefined, locale);
}

function localizedPeriodSummary(meta: ReportPeriodMetaLike, locale: Locale): string {
  return reportPeriodSummary(meta, undefined, undefined, locale);
}

function formatReportDateLocalized(iso: string | undefined, locale: Locale): string {
  if (locale !== 'en') return formatIsoDateRu(iso || '');
  return iso ? formatProfileDate(iso, 'en') || iso : '';
}

/** Честная единица в EN-выводе: кг→kg, см→cm, т→t, дюйм→in; RU — как есть. */
function localizedMetricUnitLabel(unit: string | undefined, locale: Locale): string | undefined {
  if (!unit || locale !== 'en') return unit;
  switch (unit) {
    case 'кг':
      return 'kg';
    case 'см':
      return 'cm';
    case 'т':
      return 't';
    case 'дюйм':
      return 'in';
    default:
      return unit;
  }
}

/** Компактный текстовый снимок отчёта для просмотра из «Архива отчётов» профиля. */
export interface ReportArchiveSnapshot {
  title?: string;
  period?: string;
  /** Режим периода (7д/30д/90д/произвольный) — отличает пресет от того же по длине диапазона. */
  periodMode?: ReportPeriodMode;
  /** Шаблон, которым собран снимок (Отчёты 2.0); у старых записей отсутствует. */
  template?: ReportTemplate;
  text: string;
  truncated?: boolean;
}

/** Изображение прогресса: только встроенный base64 png/jpeg/webp. */
function isValidProgressPhotoDataUrl(value: unknown): value is string {
  return typeof value === 'string' && PROGRESS_PHOTO_DATA_URL_RE.test(value);
}

/** Записать значение и проверить чтением: WebView может молча отбросить запись при квоте. */
function safeSetItemWithReadBack(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return localStorage.getItem(key) === value;
  } catch {
    return false;
  }
}

/** Режим периода из расширенных метаданных отчёта (ReportMeta не знает о нём статически). */
function metaPeriodModeOf(meta: unknown): unknown {
  return meta && typeof meta === 'object' ? (meta as Record<string, unknown>).periodMode : undefined;
}

function snapshotStatusLabel(m: ReportMetric, locale: Locale = 'ru'): string {
  if (m.unproven === 'bound') return pick(locale, 'БЕЗ ВЫВОДА', 'NO VERDICT');
  if (m.unproven === 'no_norm') return pick(locale, 'НЕТ НОРМЫ', 'NO NORM');
  switch (m.status) {
    case 'normal':
      return pick(locale, 'НОРМА', 'NORMAL');
    case 'warning':
      return pick(locale, 'ВНИМАНИЕ', 'WARNING');
    case 'critical':
      return pick(locale, 'КРИТИЧНО', 'CRITICAL');
    case 'info':
      return pick(locale, 'ИНФО', 'INFO');
    default:
      return '';
  }
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Метрика отчёта в единицах отображения профиля (кг → lb, см → дюйм, т → lb)
 * без мутации канонического отчёта. В метрике возвращается исходный объект
 * как есть — тексты и числа остаются байт-в-байт прежними.
 */
function displayReportMetric(m: ReportMetric, units: ProfileUnits): ReportMetric {
  if (units === 'metric') return m;
  const numeric = isFiniteNumber(m.prev) || isFiniteNumber(m.current) || isFiniteNumber(m.delta);
  const weightMetric = m.unit === 'кг' && numeric;
  const lengthMetric = m.unit === 'см' && numeric;
  const tonnageMetric = m.unit === 'т' && numeric;
  const note = m.note ? convertKgText(m.note, units) : m.note;
  if (!weightMetric && !lengthMetric && !tonnageMetric) {
    return note === m.note ? m : { ...m, note };
  }
  const convertNumber = (v: number): number => {
    if (weightMetric) return weightToDisplay(v, units);
    if (lengthMetric) return lengthToDisplay(v, units);
    if (tonnageMetric) return weightToDisplay(v * 1000, units);
    return v;
  };
  const unit = weightMetric || tonnageMetric ? weightUnitLabel(units) : heightInputUnitLabel(units);
  return {
    ...m,
    unit,
    prev: isFiniteNumber(m.prev) ? convertNumber(m.prev) : m.prev,
    current: isFiniteNumber(m.current) ? convertNumber(m.current) : m.current,
    delta: isFiniteNumber(m.delta) ? convertNumber(m.delta) : m.delta,
    note,
  };
}

/** Копия отчёта только для отображения в UI: секции/рекомендации в единицах профиля. */
function applyReportUnitsForDisplay(report: ComprehensiveReport, units: ProfileUnits): ComprehensiveReport {
  if (units === 'metric') return report;
  const sections = Array.isArray(report.sections)
    ? report.sections.map((s) => ({
        ...s,
        metrics: Array.isArray(s.metrics) ? s.metrics.map((m) => displayReportMetric(m, units)) : [],
      }))
    : report.sections;
  const recommendations = Array.isArray(report.recommendations)
    ? report.recommendations.map((r) => ({ ...r, text: convertKgText(r.text || '', units) }))
    : report.recommendations;
  return { ...report, sections, recommendations };
}

/** Собрать текстовый снимок отчёта (без base64-фото) с ограничением размера для localStorage. */
export function buildReportArchiveSnapshot(
  report: ComprehensiveReport,
  fallbackType: 'weekly' | 'monthly',
  template: ReportTemplate = 'full',
  periodMode?: ReportPeriodMode,
  opts?: { locale?: Locale },
): ReportArchiveSnapshot {
  const locale: Locale = opts?.locale === 'en' ? 'en' : 'ru';
  const units = getProfileUnits();
  const t = isReportTemplate(template) ? template : 'full';
  const templated = applyReportTemplate(report, t);
  const meta = templated.meta;
  const type = meta?.type || fallbackType;
  const dateFrom = meta?.dateFrom || '';
  const dateTo = meta?.dateTo || '';
  const metaPeriodMode = metaPeriodModeOf(meta);
  const resolvedPeriodMode = resolveReportPeriodMode({
    type,
    dateFrom,
    dateTo,
    periodMode: periodMode ?? metaPeriodMode,
  });
  const period = localizedPeriodSummary({ type, dateFrom, dateTo, periodMode: resolvedPeriodMode }, locale);
  const title = pick(locale, 'Комплексный отчёт', 'Comprehensive report');
  const lines: string[] = [
    title,
    period,
    pick(locale, `Шаблон: ${reportTemplateLabel(t)}`, `Template: ${localizedTemplateLabel(t, locale)}`),
  ];

  const profileBits: string[] = [];
  if (meta?.userName) profileBits.push(meta.userName);
  if (meta?.age) profileBits.push(`${meta.age} ${pick(locale, 'лет', 'years')}`);
  if (meta?.sex === 'male') profileBits.push(pick(locale, 'мужской', 'male'));
  else if (meta?.sex === 'female') profileBits.push(pick(locale, 'женский', 'female'));
  if (profileBits.length) lines.push(`${pick(locale, 'Профиль', 'Profile')}: ${profileBits.join(' | ')}`);
  if (meta?.generatedAt) lines.push(`${pick(locale, 'Сформирован', 'Generated')}: ${meta.generatedAt}`);
  if (meta?.courseWeek) {
    lines.push(
      pick(
        locale,
        `Курс: неделя ${meta.courseWeek}${meta.coursePhase ? ` (${meta.coursePhase})` : ''}`,
        `Cycle: week ${meta.courseWeek}${meta.coursePhase ? ` (${meta.coursePhase})` : ''}`,
      ),
    );
  }
  if (meta?.cyclePhase) {
    lines.push(
      pick(
        locale,
        `Цикл: ${meta.cyclePhase.label}, ${meta.cyclePhase.cycleDay}-й день (из ${meta.cyclePhase.cycleLength})`,
        `Cycle: ${meta.cyclePhase.label}, day ${meta.cyclePhase.cycleDay} (of ${meta.cyclePhase.cycleLength})`,
      ),
    );
  }

  const sections = Array.isArray(templated.sections) ? templated.sections : [];
  for (const section of sections) {
    lines.push('', section.title || '');
    const metrics = Array.isArray(section.metrics) ? section.metrics : [];
    for (const rawMetric of metrics) {
      const m = displayReportMetric(rawMetric, units);
      const localizedUnit = localizedMetricUnitLabel(m.unit, locale);
      const unit = localizedUnit ? ` ${localizedUnit}` : '';
      const parts = [`• ${m.label}: ${formatVal(m.prev)} → ${formatVal(m.current)}${unit}`];
      if (m.delta !== undefined && m.delta !== null) {
        const pct =
          m.deltaPct !== undefined && m.deltaPct !== null
            ? ` (${m.deltaPct > 0 ? '+' : ''}${m.deltaPct.toFixed(1)}%)`
            : '';
        parts.push(`Δ ${m.delta > 0 ? '+' : ''}${formatVal(m.delta)}${unit}${pct}`);
      }
      const status = snapshotStatusLabel(m, locale);
      if (status) parts.push(status);
      if (m.note) parts.push(`${pick(locale, 'примечание', 'note')}: ${m.note}`);
      lines.push(parts.join(' | '));
    }
  }

  const support = templated.support;
  lines.push('', pick(locale, 'Курс ААС + Поддержка', 'AAS cycle + Support'));
  const course = support?.course;
  if (course?.isActive) {
    lines.push(
      pick(
        locale,
        `Курс: старт ${course.startDate || '—'} | неделя ${course.weekCurrent} из ${course.weekTotal} | фаза: ${course.phase || '—'}`,
        `Cycle: start ${course.startDate || '—'} | week ${course.weekCurrent} of ${course.weekTotal} | phase: ${course.phase || '—'}`,
      ),
    );
  }
  const substances = Array.isArray(course?.substances) ? course.substances : [];
  if (substances.length) {
    lines.push(pick(locale, 'Вещества:', 'Substances:'));
    for (const s of substances) {
      lines.push(
        `• ${s.name} | ${s.className || '—'} | ${s.doseDisplay} | ${pick(locale, s.route === 'inject' ? 'Инъекция' : 'Орально', s.route === 'inject' ? 'Injection' : 'Oral')} | ${s.frequency} | ${pick(locale, `нед. ${s.startWeek}-${s.endWeek}`, `wk ${s.startWeek}-${s.endWeek}`)}`,
      );
    }
  }
  const supplements = Array.isArray(support?.supplements) ? support.supplements : [];
  if (supplements.length) {
    lines.push(pick(locale, `БАДы (${supplements.length}):`, `Supplements (${supplements.length}):`));
    for (const s of supplements) {
      lines.push(`• ${s.name} — ${s.doseMg > 0 ? `${s.doseMg} ${s.unit}` : '—'}`);
    }
  }
  const monitoring = Array.isArray(support?.monitoring) ? support.monitoring : [];
  if (monitoring.length) {
    lines.push(pick(locale, 'Мониторинг анализов:', 'Lab monitoring:'));
    for (const m of monitoring) {
      lines.push(
        `• ${m.marker} — ${m.when}${m.targetRange ? ` (${pick(locale, 'цель', 'target')}: ${m.targetRange})` : ''}`,
      );
    }
  }
  if (support?.pillBurden) {
    const pb = support.pillBurden;
    lines.push(
      pick(
        locale,
        `Нагрузка: ${pb.totalSubstances} веществ, ~${pb.pillsPerDay} таб/день${pb.feasibility ? `, переносимость: ${pb.feasibility}` : ''}`,
        `Pill burden: ${pb.totalSubstances} substances, ~${pb.pillsPerDay} pills/day${pb.feasibility ? `, tolerability: ${pb.feasibility}` : ''}`,
      ),
    );
  }

  // Блоки безопасности печатаются в снимке ВСЕХ шаблонов.
  const depletionWarnings = Array.isArray(support?.depletionWarnings) ? support.depletionWarnings : [];
  if (depletionWarnings.length) {
    lines.push('', pick(locale, 'Предупреждения по дефицитам', 'Depletion warnings'));
    for (const w of depletionWarnings) {
      lines.push(`• ${w.depleter} → ${w.depleted}: ${w.recommendation}`);
    }
  }
  const conflicts = Array.isArray(support?.conflicts) ? support.conflicts : [];
  if (conflicts.length) {
    lines.push('', pick(locale, 'Конфликты поддержки', 'Support conflicts'));
    for (const c of conflicts) {
      lines.push(
        `• ${c.a} + ${c.b}: ${c.effect}${c.severity ? ` [${c.severity}]` : ''}${c.advice ? ` — ${c.advice}` : ''}`,
      );
    }
  }
  if (templated.pedRisk) {
    const pr = templated.pedRisk;
    const subs =
      Array.isArray(pr.subs) && pr.subs.length
        ? `; ${pick(locale, 'активные БАД', 'active supplements')}: ${pr.subs.join(', ')}`
        : '';
    lines.push(
      '',
      pick(
        locale,
        `PED риск: до ${formatVal(pr.riskBefore)} → после ${formatVal(pr.riskAfter)} баллов${subs}`,
        `PED risk: up to ${formatVal(pr.riskBefore)} → after ${formatVal(pr.riskAfter)} points${subs}`,
      ),
    );
  }

  const trends = templated.trends;
  if (trends && Array.isArray(trends.weightWeekly) && trends.weightWeekly.length) {
    lines.push('', pick(locale, 'Тренды по неделям', 'Weekly trends'));
    trends.weightWeekly.forEach((w, i) => {
      const weightText =
        units === 'metric' ? `${formatVal(w.kg)} ${pick(locale, 'кг', 'kg')}` : formatWeight(w.kg, units);
      const bits = [`${w.week}: ${pick(locale, 'вес', 'weight')} ${weightText}`];
      const hrv = trends.hrvWeekly?.[i]?.avg;
      const volume = trends.volumeWeekly?.[i]?.tonnes;
      const risk = trends.riskWeekly?.[i]?.score;
      if (hrv !== undefined && hrv !== null) bits.push(`HRV ${Math.round(hrv)} ${pick(locale, 'мс', 'ms')}`);
      if (volume !== undefined && volume !== null) {
        const volumeText =
          units === 'metric' ? `${volume.toFixed(1)} ${pick(locale, 'т', 't')}` : formatWeight(volume * 1000, units);
        bits.push(`${pick(locale, 'объём', 'volume')} ${volumeText}`);
      }
      if (risk !== undefined && risk !== null) bits.push(`${pick(locale, 'риск', 'risk')} ${Math.round(risk)}`);
      lines.push(`• ${bits.join(' | ')}`);
    });
  }

  const recommendations = Array.isArray(templated.recommendations) ? templated.recommendations : [];
  if (recommendations.length) {
    const heading =
      t === 'coach'
        ? pick(
            locale,
            `Рекомендации по безопасности (${recommendations.length})`,
            `Safety recommendations (${recommendations.length})`,
          )
        : pick(
            locale,
            `Рекомендации для врача (${recommendations.length})`,
            `Recommendations for the doctor (${recommendations.length})`,
          );
    lines.push('', heading);
    for (const r of recommendations) {
      const text = r.text ? convertKgText(r.text, units) : '';
      lines.push(`[${String(r.priority || '').toUpperCase()}] (${r.section || '—'}) ${text}`.trim());
    }
  }

  const notesRaw = typeof templated.userNotes === 'string' ? templated.userNotes.trim() : '';
  const notes = notesRaw ? convertKgText(notesRaw, units) : '';
  lines.push('', pick(locale, 'Дополнительные сведения', 'Additional information'), notes || '—');

  let text = lines.join('\n');
  let truncated = false;
  if (text.length > REPORT_SNAPSHOT_MAX_CHARS) {
    const suffix = pick(locale, '\n… (сокращено)', '\n… (truncated)');
    text = text.slice(0, REPORT_SNAPSHOT_MAX_CHARS - suffix.length) + suffix;
    truncated = true;
  }
  const base: ReportArchiveSnapshot = { title, period, template: t, periodMode: resolvedPeriodMode, text };
  return truncated ? { ...base, truncated: true } : base;
}

export type ArchiveSaveOutcome = 'saved' | 'saved_without_snapshot' | 'failed';

function archiveSaveStatusLabel(outcome: ArchiveSaveOutcome, template: ReportTemplate = 'full'): LocalizedText {
  const t = isReportTemplate(template) ? template : 'full';
  const ruTpl = ` · шаблон: ${reportTemplateLabel(t)}`;
  const enTpl = ` · template: ${localizedTemplateLabel(t, 'en')}`;
  if (outcome === 'saved') {
    return { ru: `Отчёт сохранён в архив${ruTpl}`, en: `Report saved to archive${enTpl}` };
  }
  if (outcome === 'saved_without_snapshot') {
    return {
      ru: `Отчёт сохранён в архив${ruTpl} (без снимка — не хватило места)`,
      en: `Report saved to archive${enTpl} (no snapshot — not enough space)`,
    };
  }
  return { ru: 'Не удалось сохранить отчёт в архив', en: 'Could not save report to archive' };
}

function readProfileReportEntries(): Array<Record<string, unknown>> {
  try {
    const raw = localStorage.getItem(PROFILE_REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      : [];
  } catch {
    return [];
  }
}

/** Детерминированно сохранить сгенерированный комплексный отчёт в архив профиля. */
export function saveComprehensiveReportToArchive(
  report: ComprehensiveReport,
  fallbackType: 'weekly' | 'monthly',
  template: ReportTemplate = 'full',
  periodMode?: ReportPeriodMode,
  opts?: { locale?: Locale },
): ArchiveSaveOutcome {
  try {
    const t = isReportTemplate(template) ? template : 'full';
    const templated = applyReportTemplate(report, t);
    const meta = report.meta;
    const reportType = meta?.type || fallbackType;
    const todayIso = localIsoDate();
    const date = meta?.dateTo || todayIso;
    // Будущие даты в архив не пишем и не подменяем сегодняшними.
    if (isIsoDate(date) && date > todayIso) return 'failed';
    if (isIsoDate(meta?.dateFrom) && String(meta?.dateFrom) > todayIso) return 'failed';
    const generatedAt = meta?.generatedAt || new Date().toISOString();
    const parsedTs = Date.parse(generatedAt);
    const id = `comprehensive-${reportType}-${meta?.dateFrom || ''}-${date}`;
    const metaPeriodMode = metaPeriodModeOf(meta);
    const resolvedPeriodMode = resolveReportPeriodMode({
      type: reportType,
      dateFrom: meta?.dateFrom || '',
      dateTo: date,
      periodMode: periodMode ?? metaPeriodMode,
    });
    const prev = readProfileReportEntries();
    const baseEntry: Record<string, unknown> = {
      id,
      date,
      generatedAt,
      timestamp: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
      type: reportType,
      template: t,
      periodMode: resolvedPeriodMode,
      dateFrom: meta?.dateFrom,
      dateTo: meta?.dateTo,
      sections: Array.isArray(templated.sections) ? templated.sections.length : 0,
      recommendations: Array.isArray(templated.recommendations) ? templated.recommendations.length : 0,
    };
    const persist = (entry: Record<string, unknown>): boolean => {
      const next = [entry, ...prev.filter((x) => x.id !== id)].slice(0, PROFILE_REPORTS_MAX);
      return safeSetItemWithReadBack(PROFILE_REPORTS_KEY, JSON.stringify(next));
    };
    const existing = prev.find((x) => x.id === id);
    const existingHasSnapshot = !!existing && !!existing.snapshot;
    let snapshotEntry: Record<string, unknown> | null = null;
    try {
      const snapshot = buildReportArchiveSnapshot(report, fallbackType, t, resolvedPeriodMode, opts);
      snapshotEntry = { ...baseEntry, title: snapshot.title, period: snapshot.period, snapshot };
    } catch {
      // Снимок мог не собраться/не влезть в квоту — решаем ниже, можно ли писать метаданные.
      snapshotEntry = null;
    }
    if (snapshotEntry && persist(snapshotEntry)) return 'saved';
    // Квота не дала записать снимок при обновлении существующей записи: старый
    // снимок не затираем метаданными-only записью, честно сообщаем о неудаче.
    if (existingHasSnapshot) return 'failed';
    if (persist(baseEntry)) return 'saved_without_snapshot';
    return 'failed';
  } catch {
    return 'failed';
  }
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
}

/** Сжать фото перед записью в IndexedDB; при недоступности canvas/ошибке — честный фолбэк на оригинал. */
async function compressProgressPhoto(dataUrl: string): Promise<string> {
  try {
    const mod = await import('../../engines/note-media.engine');
    const compressed = await mod.compressPhotoDataUrl(dataUrl);
    return compressed || dataUrl;
  } catch {
    return dataUrl;
  }
}

function copyTsvStatusLabel(outcome: ApkShareOutcome, filename: string): LocalizedText {
  if (outcome === 'copied') {
    return { ru: `Скопировано: TSV для Excel (${filename})`, en: `Copied: TSV for Excel (${filename})` };
  }
  if (outcome === 'shared') {
    return { ru: `Отправлено: TSV для Excel (${filename})`, en: `Sent: TSV for Excel (${filename})` };
  }
  if (outcome === 'saved') {
    return { ru: `Сохранено: TSV для Excel (${filename})`, en: `Saved: TSV for Excel (${filename})` };
  }
  return {
    ru: 'Не удалось скопировать TSV (буфер обмена недоступен)',
    en: 'Could not copy TSV (clipboard unavailable)',
  };
}

function csvStatusLabel(outcome: ApkShareOutcome, filename: string): LocalizedText {
  if (outcome === 'saved') {
    return { ru: `Сохранено: CSV для Excel (${filename})`, en: `Saved: CSV for Excel (${filename})` };
  }
  if (outcome === 'shared') {
    return { ru: `Отправлено: CSV для Excel (${filename})`, en: `Sent: CSV for Excel (${filename})` };
  }
  if (outcome === 'copied') {
    return { ru: `Скопировано: CSV для Excel (${filename})`, en: `Copied: CSV for Excel (${filename})` };
  }
  return { ru: `Не удалось сохранить CSV (${filename})`, en: `Could not save CSV (${filename})` };
}

function printStatusLabel(outcome: ApkShareOutcome): LocalizedText {
  if (outcome === 'saved') {
    return {
      ru: 'HTML готов к печати: PDF сохраните через диалог печати',
      en: 'HTML ready to print: save the PDF via the print dialog',
    };
  }
  if (outcome === 'shared') return { ru: 'HTML отправлен', en: 'HTML sent' };
  if (outcome === 'copied') return { ru: 'HTML/текст скопирован', en: 'HTML/text copied' };
  return {
    ru: 'Не удалось открыть печать или сохранить HTML',
    en: 'Could not open print or save HTML',
  };
}

function xlsxStatusLabel(outcome: ApkShareOutcome, filename: string): LocalizedText {
  if (outcome === 'saved') {
    return { ru: `Сохранено: XLSX для Excel (${filename})`, en: `Saved: XLSX for Excel (${filename})` };
  }
  if (outcome === 'shared') {
    return { ru: `Отправлено: XLSX для Excel (${filename})`, en: `Sent: XLSX for Excel (${filename})` };
  }
  if (outcome === 'copied') {
    return { ru: `Скопировано: XLSX для Excel (${filename})`, en: `Copied: XLSX for Excel (${filename})` };
  }
  return { ru: `Не удалось сохранить XLSX (${filename})`, en: `Could not save XLSX (${filename})` };
}

function xlsxFallbackStatusLabel(outcome: ApkShareOutcome, filename: string): LocalizedText {
  if (outcome === 'saved') {
    return {
      ru: `Сохранено: XLS для Excel (${filename}) — резервная HTML-таблица`,
      en: `Saved: XLS for Excel (${filename}) — fallback HTML table`,
    };
  }
  if (outcome === 'shared') {
    return {
      ru: `Отправлено: XLS для Excel (${filename}) — резервная HTML-таблица`,
      en: `Sent: XLS for Excel (${filename}) — fallback HTML table`,
    };
  }
  if (outcome === 'copied') {
    return { ru: `Скопировано: XLS для Excel (${filename})`, en: `Copied: XLS for Excel (${filename})` };
  }
  return {
    ru: `Не удалось сохранить XLSX и резервный XLS (${filename})`,
    en: `Could not save XLSX or fallback XLS (${filename})`,
  };
}

const SHARE_OUTCOME_LABELS_EN: Record<ApkShareOutcome, string> = {
  saved: 'Saved',
  shared: 'Sent',
  copied: 'Copied',
  failed: 'Failed',
};

function shareOutcomeLabelLocalized(outcome: ApkShareOutcome, locale: Locale): string {
  if (locale === 'en') return SHARE_OUTCOME_LABELS_EN[outcome] ?? 'Failed';
  return stripReportEmoji(shareOutcomeLabel(outcome));
}

type PeriodPreset = ReportPeriodMode;

const PERIOD_PRESETS: Array<{ id: PeriodPreset; label: string; labelEn: string }> = [
  { id: '7d', label: '7д', labelEn: '7d' },
  { id: '30d', label: '30д', labelEn: '30d' },
  { id: '90d', label: '90д', labelEn: '90d' },
  { id: 'custom', label: 'Произвольный', labelEn: 'Custom' },
];

export const ReportsScreen: React.FC = () => {
  useProfileRefresh();
  const locale = useLocale();
  const units = getProfileUnits();
  const [type, setType] = useState<'weekly' | 'monthly'>('weekly');
  const [range, setRange] = useState<{ dateFrom?: string; dateTo?: string }>({});
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('7d');
  const [customFrom, setCustomFrom] = useState(() => localIsoDateOffset(-14));
  const [customTo, setCustomTo] = useState(() => localIsoDate());
  const [customError, setCustomError] = useState<LocalizedText | null>(null);
  const [template, setTemplate] = useState<ReportTemplate>('full');
  const templateRef = useRef<ReportTemplate>(template);
  templateRef.current = template;
  const [report, setReport] = useState<ComprehensiveReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generationError, setGenerationError] = useState<LocalizedText | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Заметки читаем синхронно при инициализации состояния: генерация отчёта
  // стартует сразу после mount и не должна затирать сохранённые заметки пустым
  // значением из движка (generateComprehensiveReport возвращает userNotes: '').
  const [userNotes, setUserNotes] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const userNotesRef = useRef(userNotes);
  userNotesRef.current = userNotes;
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const photosRef = useRef<ProgressPhoto[]>([]);
  const reportRef = useRef<ComprehensiveReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copyOutcome, setCopyOutcome] = useState<ApkShareOutcome | null>(null);
  const [csvOutcome, setCsvOutcome] = useState<ApkShareOutcome | null>(null);
  const [xlsxOutcome, setXlsxOutcome] = useState<ApkShareOutcome | null>(null);
  const [xlsxFallback, setXlsxFallback] = useState(false);
  const [xlsxLoading, setXlsxLoading] = useState(false);
  const [ioStatus, setIoStatus] = useState<LocalizedText | null>(null);
  const prevTemplateRef = useRef<ReportTemplate>(template);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  // Фото прогресса живут в IndexedDB (не в localStorage): читаем асинхронно,
  // легаси-ключ `he_progress_photos` мигрируется один раз внутри загрузчика.
  useEffect(() => {
    let alive = true;
    void loadReportPhotosWithMigration()
      .then((list) => {
        if (!alive) return;
        // Пока читали IDB, пользователь мог успеть загрузить новые фото —
        // не затираем их пустым/старым ответом.
        if (photosRef.current.length > 0 && list.length === 0) return;
        photosRef.current = list;
        setPhotos(list);
      })
      .catch(() => {
        /* IDB недоступна — фото просто пусты, отчёт строится без них */
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    reportRef.current = report;
  }, [report]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setGenerationError(null);
    setCopyOutcome(null);
    setCsvOutcome(null);
    setXlsxOutcome(null);
    setXlsxFallback(false);
    setXlsxLoading(false);
    setIoStatus(null);
    const timer = setTimeout(async () => {
      try {
        const input: { type: 'weekly' | 'monthly'; dateFrom?: string; dateTo?: string } = { type };
        if (range.dateFrom || range.dateTo) {
          input.dateFrom = range.dateFrom;
          input.dateTo = range.dateTo;
        }
        // periodPreset намеренно не в deps эффекта: клик по «Произвольный» без
        // «Сформировать» не должен перегенерировать отчёт, но при запуске
        // генерации режим периода фиксируется в метаданных результата.
        const periodAtRequest = periodPreset;
        const r = await generateComprehensiveReport(input);
        if (cancelled) return;
        // Заметки пользователя не затираем: берём введённые/сохранённые, а из
        // движка — только если у нас ничего нет. Снимок архива пишем уже с ними.
        const notesNow = (userNotesRef.current || '').trim() ? userNotesRef.current : r.userNotes || '';
        const reportWithNotes = {
          ...r,
          meta: { ...r.meta, periodMode: periodAtRequest },
          userNotes: notesNow,
        };
        const saveOutcome = saveComprehensiveReportToArchive(
          reportWithNotes,
          type,
          templateRef.current,
          periodAtRequest,
          { locale: getLocale() },
        );
        setReport(reportWithNotes);
        if (notesNow !== userNotesRef.current) {
          userNotesRef.current = notesNow;
          setUserNotes(notesNow);
        }
        // Сохранённые фото прогресса не затираем пустым ответом движка.
        if (Array.isArray(r.photos) && r.photos.length > 0) setPhotos(r.photos);
        setIoStatus(archiveSaveStatusLabel(saveOutcome, templateRef.current));
      } catch (err) {
        if (cancelled) return;
        setReport(null);
        const message = err instanceof Error && err.message ? err.message : '';
        setGenerationError(
          message
            ? { ru: message, en: message }
            : { ru: 'Не удалось сформировать отчёт', en: 'Could not generate the report' },
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [type, range.dateFrom, range.dateTo, attempt]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, userNotes);
    } catch {}
    const cur = reportRef.current;
    if (!cur) return;
    if (cur.userNotes !== userNotes) {
      setReport((prev) => (prev ? { ...prev, userNotes } : prev));
    }
    // Правка заметок после генерации должна попасть и в снимок архива
    // (перезапись отчёта по тому же id, с дебаунсом на каждый ввод).
    if (cur.userNotes === userNotes) return;
    const timer = setTimeout(() => {
      const base = reportRef.current;
      if (!base) return;
      try {
        saveComprehensiveReportToArchive({ ...base, userNotes }, type, templateRef.current, undefined, {
          locale: getLocale(),
        });
      } catch {
        /* архив — необязательный слой */
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [userNotes, type]);

  // Смена шаблона обновляет снимок того же отчёта в архиве (id не зависит от
  // шаблона — дублей не появляется) и честно сообщает статус.
  useEffect(() => {
    if (prevTemplateRef.current === template) return;
    prevTemplateRef.current = template;
    const base = reportRef.current;
    if (!base) return;
    const outcome = saveComprehensiveReportToArchive(
      { ...base, userNotes: userNotesRef.current },
      type,
      template,
      undefined,
      { locale: getLocale() },
    );
    setIoStatus(archiveSaveStatusLabel(outcome, template));
  }, [template, type]);

  // Шаблон применяется к копии отчёта: печать HTML, TSV/CSV, снимок архива и UI.
  const templateReport = useMemo(() => {
    if (!report) return null;
    return applyReportTemplate({ ...report, userNotes, photos }, template);
  }, [report, userNotes, photos, template]);

  const handlePrint = useCallback(() => {
    if (!templateReport) return;
    // Печатаем с актуальными заметками, загруженными фото и выбранным шаблоном.
    // Экспорт печати/HTML: язык интерфейса и единицы профиля (RU/metric — дефолт).
    const html = stripReportHeadingEmoji(
      generateComprehensiveReportHTML(templateReport, undefined, {
        locale: getLocale(),
        units: getProfileUnits(),
      }),
    );
    const filename = `health-report-${type}-${localIsoDate()}.html`;
    void printHtmlApk(html, filename, buildReportTSV(templateReport, { locale: getLocale() }))
      .then((outcome) => setIoStatus(printStatusLabel(outcome)))
      .catch(() => setIoStatus(printStatusLabel('failed')));
  }, [templateReport, type]);

  const handleCopyTSV = useCallback(() => {
    if (!templateReport) return;
    const tsv = buildReportTSV(templateReport, { locale });
    const filename = `health-report-${type}-${localIsoDate()}.tsv`;
    void copyOrShareText(tsv, pick(locale, 'Комплексный отчёт', 'Comprehensive report'))
      .then((outcome) => {
        setCopyOutcome(outcome);
        setIoStatus(copyTsvStatusLabel(outcome, filename));
      })
      .catch(() => {
        setCopyOutcome('failed');
        setIoStatus(copyTsvStatusLabel('failed', filename));
      });
  }, [templateReport, type, locale]);

  const handleDownloadCSV = useCallback(() => {
    if (!templateReport) return;
    const csv = buildReportCSV(templateReport, { locale });
    const filename = `health-report-${type}-${template}-${localIsoDate()}.csv`;
    void saveTextFileApk(filename, csv, 'text/csv;charset=utf-8')
      .then((outcome) => {
        setCsvOutcome(outcome);
        setIoStatus(csvStatusLabel(outcome, filename));
      })
      .catch(() => {
        setCsvOutcome('failed');
        setIoStatus(csvStatusLabel('failed', filename));
      });
  }, [templateReport, type, template, locale]);

  const handleDownloadXLSX = useCallback(async () => {
    if (!templateReport || xlsxLoading || typeof Blob === 'undefined') return;
    setXlsxLoading(true);
    const baseName = `health-report-${type}-${template}-${localIsoDate()}`;
    const filename = `${baseName}.xlsx`;
    try {
      let outcome: ApkShareOutcome = 'failed';
      try {
        const buffer = buildReportXlsxBuffer(templateReport, { template, locale });
        const blob = new Blob([buffer as any], { type: REPORT_XLSX_MIME });
        outcome = await saveBlobApk(filename, blob);
      } catch {
        outcome = 'failed';
      }
      if (outcome !== 'failed') {
        setXlsxFallback(false);
        setXlsxOutcome(outcome);
        setIoStatus(xlsxStatusLabel(outcome, filename));
        return;
      }
      // Резерв для APK/WebView: SheetJS или бинарная запись не сработали —
      // сохраняем минимальную HTML-таблицу с расширением .xls (Excel её открывает).
      const fallbackFilename = `${baseName}.xls`;
      const htmlXls = buildReportXlsHtml(templateReport, { template, locale });
      const fallbackOutcome = await saveTextFileApk(
        fallbackFilename,
        htmlXls,
        'application/vnd.ms-excel;charset=utf-8',
      );
      setXlsxFallback(fallbackOutcome === 'saved' || fallbackOutcome === 'shared');
      setXlsxOutcome(fallbackOutcome);
      setIoStatus(xlsxFallbackStatusLabel(fallbackOutcome, fallbackFilename));
    } catch {
      setXlsxFallback(false);
      setXlsxOutcome('failed');
      setIoStatus(xlsxStatusLabel('failed', filename));
    } finally {
      setXlsxLoading(false);
    }
  }, [templateReport, type, template, xlsxLoading, locale]);

  const selectPeriodPreset = useCallback((preset: PeriodPreset) => {
    setPeriodPreset(preset);
    setCustomError(null);
    if (preset === 'custom') return;
    if (preset === '7d') {
      setType('weekly');
      setRange({});
      return;
    }
    if (preset === '30d') {
      setType('monthly');
      setRange({});
      return;
    }
    setType('monthly');
    setRange({ dateFrom: localIsoDateOffset(-90), dateTo: localIsoDate() });
  }, []);

  const applyCustomPeriod = useCallback(() => {
    const from = customFrom.trim();
    const to = customTo.trim();
    if (!from || !to) {
      setCustomError({
        ru: 'Укажите даты начала и окончания периода',
        en: 'Enter the period start and end dates',
      });
      return;
    }
    if (!isIsoDate(from) || !isIsoDate(to)) {
      setCustomError({ ru: 'Некорректная дата', en: 'Invalid date' });
      return;
    }
    if (from > to) {
      setCustomError({
        ru: 'Дата начала должна быть не позже даты окончания',
        en: 'Start date must not be later than end date',
      });
      return;
    }
    const todayIso = localIsoDate();
    if (from > todayIso || to > todayIso) {
      setCustomError({
        ru: 'Дата не может быть позже сегодняшней',
        en: 'The date cannot be later than today',
      });
      return;
    }
    const span = reportDaySpan(from, to);
    if (span !== null && span > REPORT_CUSTOM_MAX_SPAN_DAYS) {
      setCustomError({
        ru: `Период не может превышать ${REPORT_CUSTOM_MAX_SPAN_DAYS} дней`,
        en: `The period cannot exceed ${REPORT_CUSTOM_MAX_SPAN_DAYS} days`,
      });
      return;
    }
    setCustomError(null);
    setPeriodPreset('custom');
    setType('monthly');
    setRange({ dateFrom: from, dateTo: to });
    setAttempt((n) => n + 1);
  }, [customFrom, customTo]);

  const persistPhotos = useCallback(async (next: ProgressPhoto[]): Promise<boolean> => {
    const totalChars = next.reduce((sum, p) => sum + (typeof p.dataUrl === 'string' ? p.dataUrl.length : 0), 0);
    if (totalChars > PROGRESS_PHOTOS_TOTAL_DATA_URL_CHARS) {
      setIoStatus(PROGRESS_PHOTO_BUDGET_ERROR);
      return false;
    }
    try {
      // saveReportPhotos проверяет свободное место и делает read-back:
      // молчаливая потеря записи/квота → исключение → честная ошибка ниже.
      await saveReportPhotos(next);
    } catch {
      setIoStatus(PROGRESS_PHOTO_STORE_ERROR);
      return false;
    }
    photosRef.current = next;
    setPhotos(next);
    return true;
  }, []);

  const handlePhotoUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const input = e.target;
      const selected = input.files ? Array.from(input.files) : [];
      const files = selected.slice(0, PROGRESS_PHOTOS_MAX);
      const overflowCount = Math.max(0, selected.length - files.length);
      if (files.length === 0) return;
      try {
        const date = localIsoDate();
        const newPhotos: ProgressPhoto[] = [];
        let tooLarge = 0;
        let unreadable = 0;
        let invalidType = 0;
        for (const file of files) {
          if (file.size > PROGRESS_PHOTO_MAX_FILE_BYTES) {
            tooLarge++;
            continue;
          }
          try {
            const raw = await readFileAsDataURL(file);
            if (!raw) {
              unreadable++;
              continue;
            }
            if (!isValidProgressPhotoDataUrl(raw)) {
              invalidType++;
              continue;
            }
            const dataUrl = await compressProgressPhoto(raw);
            if (!isValidProgressPhotoDataUrl(dataUrl)) {
              invalidType++;
              continue;
            }
            if (dataUrl.length > PROGRESS_PHOTO_MAX_DATA_URL_CHARS) {
              tooLarge++;
              continue;
            }
            newPhotos.push({ date, dataUrl, angle: 'other' });
          } catch {
            // Нечитаемый файл пропускаем, остальные фото из выбора сохраняем.
            unreadable++;
          }
        }
        if (newPhotos.length === 0) {
          const reason: LocalizedText =
            tooLarge > 0 && unreadable === 0 && invalidType === 0
              ? { ru: 'файл слишком большой', en: 'file is too large' }
              : unreadable > 0 && tooLarge === 0 && invalidType === 0
                ? { ru: 'файл не читается', en: 'file cannot be read' }
                : invalidType > 0 && tooLarge === 0 && unreadable === 0
                  ? { ru: 'неподдерживаемый формат изображения', en: 'unsupported image format' }
                  : {
                      ru: 'файлы слишком большие, не читаются или неподдерживаемый формат',
                      en: 'files are too large, unreadable, or in an unsupported format',
                    };
          setIoStatus({
            ru: `Фото не загружены: ${reason.ru}`,
            en: `Photos not uploaded: ${reason.en}`,
          });
          return;
        }
        // Функциональное обновление от актуального списка: onload-и больше не
        // перетирают друг друга замыканием на устаревший `photos`.
        const droppedOld = Math.max(0, photosRef.current.length + newPhotos.length - PROGRESS_PHOTOS_MAX);
        const updated = [...photosRef.current, ...newPhotos].slice(-PROGRESS_PHOTOS_MAX);
        const totalChars = updated.reduce((sum, p) => sum + (typeof p.dataUrl === 'string' ? p.dataUrl.length : 0), 0);
        if (totalChars > PROGRESS_PHOTOS_TOTAL_DATA_URL_CHARS) {
          setIoStatus(PROGRESS_PHOTO_BUDGET_ERROR);
          return;
        }
        const saved = await persistPhotos(updated);
        if (saved) {
          const notesRu: string[] = [];
          const notesEn: string[] = [];
          if (overflowCount > 0) {
            notesRu.push(`выбрано больше ${PROGRESS_PHOTOS_MAX} фото — взяты первые ${PROGRESS_PHOTOS_MAX}`);
            notesEn.push(`more than ${PROGRESS_PHOTOS_MAX} photos selected — first ${PROGRESS_PHOTOS_MAX} used`);
          }
          if (droppedOld > 0) {
            notesRu.push(`вытеснено старых фото: ${droppedOld}`);
            notesEn.push(`old photos replaced: ${droppedOld}`);
          }
          if (tooLarge > 0) {
            notesRu.push(`пропущено слишком больших: ${tooLarge}`);
            notesEn.push(`too large skipped: ${tooLarge}`);
          }
          if (unreadable > 0) {
            notesRu.push(`не прочитано: ${unreadable}`);
            notesEn.push(`unreadable: ${unreadable}`);
          }
          if (invalidType > 0) {
            notesRu.push(`неподдерживаемый формат: ${invalidType}`);
            notesEn.push(`unsupported format: ${invalidType}`);
          }
          setIoStatus({
            ru: `Фото сохранены: ${newPhotos.length}${notesRu.length ? ` (${notesRu.join('; ')})` : ''}`,
            en: `Photos saved: ${newPhotos.length}${notesEn.length ? ` (${notesEn.join('; ')})` : ''}`,
          });
        }
      } finally {
        try {
          input.value = '';
        } catch {}
      }
    },
    [persistPhotos],
  );

  const handleDeletePhoto = useCallback(
    (idx: number) => {
      const updated = photosRef.current.filter((_, i) => i !== idx);
      void persistPhotos(updated);
    },
    [persistPhotos],
  );

  const handleRetry = useCallback(() => {
    setGenerationError(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  if (loading) {
    return (
      <div className="rep-screen" style={{ padding: 20, textAlign: 'center', color: colors.textMuted }}>
        {pick(locale, 'Формирование отчёта...', 'Generating report...')}
      </div>
    );
  }

  if (!report || generationError) {
    return (
      <div className="rep-screen" style={{ padding: 20, textAlign: 'center', color: colors.textMuted }}>
        <div role="alert" style={{ fontSize: 13, color: colors.danger, marginBottom: 10, lineHeight: 1.5 }}>
          {' '}
          {generationError
            ? generationError[locale]
            : pick(locale, 'Не удалось сформировать отчёт', 'Could not generate the report')}
        </div>
        <div style={{ fontSize: 11, marginBottom: 14 }}>
          {pick(
            locale,
            'Проверьте данные и попробуйте сформировать отчёт ещё раз.',
            'Check the data and try generating the report again.',
          )}
        </div>
        <button
          type="button"
          onClick={handleRetry}
          style={{
            minHeight: 44,
            padding: '8px 18px',
            borderRadius: 10,
            border: 'none',
            background: colors.primary,
            color: 'var(--accent-contrast, #000)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {pick(locale, 'Повторить', 'Retry')}
        </button>
      </div>
    );
  }

  const activeReport = applyReportUnitsForDisplay(templateReport ?? report, units);
  const todayIso = localIsoDate();
  const activeMeta = activeReport.meta;
  const metaType: 'weekly' | 'monthly' = (activeMeta?.type || type) === 'weekly' ? 'weekly' : 'monthly';
  const metaPeriodMode = metaPeriodModeOf(activeMeta);
  const resolvedPeriodMode = resolveReportPeriodMode({
    type: metaType,
    dateFrom: activeMeta?.dateFrom || '',
    dateTo: activeMeta?.dateTo || '',
    periodMode: metaPeriodMode,
  });
  const periodLabel = localizedPeriodLabel(
    {
      type: metaType,
      dateFrom: activeMeta?.dateFrom || '',
      dateTo: activeMeta?.dateTo || '',
      periodMode: resolvedPeriodMode,
    },
    locale,
  );
  const periodHasCustomDates = resolvedPeriodMode === 'custom';
  const copyLabel =
    copyOutcome === null
      ? pick(locale, 'Копировать TSV (Excel)', 'Copy TSV (Excel)')
      : copyOutcome === 'copied'
        ? pick(locale, '✓ Скопировано', '✓ Copied')
        : copyOutcome === 'shared'
          ? pick(locale, '✓ Отправлено', '✓ Sent')
          : shareOutcomeLabelLocalized(copyOutcome, locale);
  const csvLabel =
    csvOutcome === null
      ? pick(locale, 'Скачать CSV (Excel)', 'Download CSV (Excel)')
      : csvOutcome === 'saved'
        ? pick(locale, '✓ CSV сохранён', '✓ CSV saved')
        : csvOutcome === 'shared'
          ? pick(locale, '✓ CSV отправлен', '✓ CSV sent')
          : csvOutcome === 'copied'
            ? pick(locale, '✓ CSV скопирован', '✓ CSV copied')
            : shareOutcomeLabelLocalized(csvOutcome, locale);
  const xlsxLabel = xlsxLoading
    ? pick(locale, 'Формирование XLSX…', 'Building XLSX…')
    : xlsxOutcome === null
      ? pick(locale, 'Скачать XLSX', 'Download XLSX')
      : xlsxFallback && xlsxOutcome === 'saved'
        ? pick(locale, '✓ XLS сохранён (резерв)', '✓ XLS saved (fallback)')
        : xlsxFallback && xlsxOutcome === 'shared'
          ? pick(locale, '✓ XLS отправлен (резерв)', '✓ XLS sent (fallback)')
          : xlsxOutcome === 'saved'
            ? pick(locale, '✓ XLSX сохранён', '✓ XLSX saved')
            : xlsxOutcome === 'shared'
              ? pick(locale, '✓ XLSX отправлен', '✓ XLSX sent')
              : shareOutcomeLabelLocalized(xlsxOutcome, locale);
  const xlsxDisabled = xlsxLoading || typeof Blob === 'undefined';
  const recommendationsHeading =
    template === 'coach'
      ? pick(locale, 'Рекомендации по безопасности', 'Safety recommendations')
      : pick(locale, 'Рекомендации для врача', 'Recommendations for the doctor');

  return (
    <div className="rep-screen ath-scope" style={{ padding: '0 0 80px', maxWidth: 900, margin: '0 auto' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          padding: '12px 0',
          flexShrink: 0,
          position: 'static',
          top: 0,
          zIndex: 20,
          background: 'var(--surface-1, #12161d)',
          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
          {pick(locale, 'Комплексный отчёт', 'Comprehensive report')}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <div
            role="group"
            aria-label={pick(locale, 'Период отчёта', 'Report period')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {PERIOD_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={periodPreset === p.id}
                onClick={() => selectPeriodPreset(p.id)}
                style={{
                  padding: '6px 12px',
                  minHeight: 44,
                  borderRadius: 8,
                  fontSize: 11,
                  fontWeight: 600,
                  background: periodPreset === p.id ? colors.primary : 'rgba(255,255,255,0.08)',
                  color: periodPreset === p.id ? 'var(--accent-contrast, #000)' : '#fff',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {pick(locale, p.label, p.labelEn)}
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label={pick(locale, 'Шаблон отчёта', 'Report template')}
            style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
          >
            {REPORT_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={template === t.id}
                onClick={() => setTemplate(t.id)}
                style={{
                  padding: '6px 12px',
                  minHeight: 44,
                  borderRadius: 8,
                  fontSize: 11,
                  fontWeight: 600,
                  background: template === t.id ? colors.primary : 'rgba(255,255,255,0.08)',
                  color: template === t.id ? 'var(--accent-contrast, #000)' : '#fff',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {localizedTemplateLabel(t.id, locale)}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleCopyTSV}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background:
                copyOutcome === 'copied' || copyOutcome === 'shared'
                  ? colors.green
                  : copyOutcome === 'failed'
                    ? colors.danger
                    : 'rgba(255,255,255,0.08)',
              color: copyOutcome === 'copied' || copyOutcome === 'shared' ? '#000' : '#fff',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {copyLabel}
          </button>
          <button
            type="button"
            onClick={handleDownloadCSV}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background:
                csvOutcome === 'saved' || csvOutcome === 'shared'
                  ? colors.green
                  : csvOutcome === 'failed'
                    ? colors.danger
                    : colors.blue,
              color: csvOutcome === 'failed' ? '#fff' : '#000',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {csvLabel}
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadXLSX()}
            disabled={xlsxDisabled}
            aria-busy={xlsxLoading}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background:
                xlsxOutcome === 'saved' || xlsxOutcome === 'shared'
                  ? colors.green
                  : xlsxOutcome === 'failed'
                    ? colors.danger
                    : colors.purple,
              color: xlsxOutcome === 'saved' || xlsxOutcome === 'shared' ? '#000' : '#fff',
              border: 'none',
              cursor: xlsxDisabled ? 'not-allowed' : 'pointer',
              opacity: xlsxDisabled ? 0.7 : 1,
            }}
          >
            {xlsxLabel}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background: colors.blue,
              color: 'var(--text, #f8fafc)',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {pick(locale, 'Печать / HTML (PDF через печать)', 'Print / HTML (PDF via print)')}
          </button>
        </div>
      </div>

      {periodPreset === 'custom' && (
        <div
          role="group"
          aria-label={pick(locale, 'Произвольный период', 'Custom period')}
          style={{
            ...ATH_CARD,
            marginTop: 12,
            marginBottom: 0,
            padding: 12,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'flex-end',
          }}
        >
          <label
            htmlFor="report-custom-from"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
              color: colors.textMuted,
              flex: '1 1 150px',
            }}
          >
            {pick(locale, 'Дата начала', 'Start date')}
            <input
              id="report-custom-from"
              type="date"
              value={customFrom}
              max={todayIso}
              onChange={(e) => {
                setCustomFrom(e.target.value);
                if (customError) setCustomError(null);
              }}
              style={{ ...inputStyle, fontSize: 16, minHeight: 44, padding: '8px 10px', width: '100%' }}
            />
          </label>
          <label
            htmlFor="report-custom-to"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontSize: 11,
              fontWeight: 600,
              color: colors.textMuted,
              flex: '1 1 150px',
            }}
          >
            {pick(locale, 'Дата окончания', 'End date')}
            <input
              id="report-custom-to"
              type="date"
              value={customTo}
              max={todayIso}
              onChange={(e) => {
                setCustomTo(e.target.value);
                if (customError) setCustomError(null);
              }}
              style={{ ...inputStyle, fontSize: 16, minHeight: 44, padding: '8px 10px', width: '100%' }}
            />
          </label>
          <button
            type="button"
            onClick={applyCustomPeriod}
            style={{
              minHeight: 44,
              padding: '8px 16px',
              borderRadius: 10,
              border: 'none',
              background: colors.primary,
              color: 'var(--accent-contrast, #000)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {pick(locale, 'Сформировать', 'Generate')}
          </button>
          {customError && (
            <div role="alert" style={{ flexBasis: '100%', fontSize: 11, fontWeight: 600, color: colors.danger }}>
              {customError[locale]}
            </div>
          )}
        </div>
      )}

      {ioStatus && (
        <div role="status" style={{ fontSize: 11, fontWeight: 600, color: colors.textMuted, padding: '6px 2px 0' }}>
          {ioStatus[locale]}
        </div>
      )}
      <div
        data-report-template={template}
        style={{ fontSize: 10.5, color: colors.textMuted, padding: '6px 2px 0', lineHeight: 1.45 }}
      >
        {pick(locale, 'Шаблон:', 'Template:')}{' '}
        <b style={{ color: colors.text }}>{localizedTemplateLabel(template, locale)}</b> —{' '}
        {localizedTemplateDescription(template, locale)}
      </div>

      <div style={{ padding: '12px 0' }}>
        <div style={{ ...ATH_CARD, marginBottom: 12, fontSize: 11, color: colors.textMuted }}>
          <b style={{ color: colors.text }}>{report.meta.userName}</b> | {report.meta.age || '—'}{' '}
          {pick(locale, 'лет', 'years')} | {report.meta.sex === 'male' ? '♂' : report.meta.sex === 'female' ? '♀' : '—'}{' '}
          |<b> {periodLabel}</b>
          {!periodHasCustomDates && (
            <>
              {' '}
              | {formatReportDateLocalized(report.meta.dateFrom, locale)} —{' '}
              {formatReportDateLocalized(report.meta.dateTo, locale)}
            </>
          )}
          {report.meta.courseWeek && (
            <span>
              {' '}
              | {pick(locale, 'Курс: нед.', 'Cycle: wk')} {report.meta.courseWeek} (
              {report.meta.coursePhase || 'course'})
            </span>
          )}
          {report.meta.cyclePhase && (
            <span>
              {' '}
              | {pick(locale, 'Цикл:', 'Cycle:')} {report.meta.cyclePhase.label.toLowerCase()},{' '}
              {pick(locale, `${report.meta.cyclePhase.cycleDay}-й день`, `day ${report.meta.cyclePhase.cycleDay}`)} (
              {pick(locale, 'из', 'of')} {report.meta.cyclePhase.cycleLength})
            </span>
          )}
        </div>

        {template !== 'doctor' ? (
          <div style={{ ...ATH_CARD, marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: colors.text }}>
              {pick(locale, 'Фото прогресса', 'Progress photos')}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              {photos.map((p, i) => (
                <div key={i} style={{ width: '45%', minWidth: 140, position: 'relative' }}>
                  <img
                    src={p.dataUrl}
                    loading="lazy"
                    decoding="async"
                    style={{ width: '100%', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)' }}
                  />
                  <button
                    type="button"
                    aria-label={pick(locale, `Удалить фото ${i + 1}`, `Delete photo ${i + 1}`)}
                    onClick={() => handleDeletePhoto(i)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      right: 0,
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: 'rgba(239,68,68,0.8)',
                      color: 'var(--text, #f8fafc)',
                      border: 'none',
                      fontSize: 18,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                  <div style={{ fontSize: 10, color: colors.textMuted, marginTop: 2 }}>
                    {locale === 'en' ? formatProfileDate(p.date, 'en') || p.date : p.date} {p.label || ''}
                  </div>
                </div>
              ))}
              {photos.length === 0 && (
                <div style={{ fontSize: 11, color: colors.textMuted }}>
                  {pick(locale, 'Нет фото. Загрузите до 4 фото.', 'No photos. Upload up to 4 photos.')}
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoUpload}
              aria-hidden="true"
              tabIndex={-1}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label={pick(locale, 'Загрузить фото прогресса', 'Upload progress photos')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 44,
                padding: '8px 14px',
                borderRadius: 8,
                background: 'rgba(255,255,255,0.06)',
                border: '1px dashed rgba(255,255,255,0.2)',
                color: colors.text,
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              {pick(locale, 'Загрузить фото', 'Upload photo')}
            </button>
            <div style={{ fontSize: 10, color: colors.textMuted, marginTop: 6 }}>
              {pick(
                locale,
                'До 4 фото; перед сохранением сжимаются (длинная сторона до 1600px) и хранятся в IndexedDB устройства — localStorage больше не раздувается base64.',
                'Up to 4 photos; compressed before saving (long side up to 1600px) and stored in device IndexedDB — localStorage is no longer bloated with base64.',
              )}
            </div>
          </div>
        ) : (
          <div style={{ ...ATH_CARD, marginBottom: 12, fontSize: 11, color: colors.textMuted }}>
            {pick(
              locale,
              'Фото прогресса не включаются в шаблон «Для врача».',
              'Progress photos are not included in the “For doctor” template.',
            )}
          </div>
        )}

        {activeReport.sections.map((section) => (
          <div key={section.id} style={{ ...ATH_CARD, marginBottom: 12 }}>
            <div
              style={{
                fontSize: 14,
                fontWeight: 700,
                marginBottom: 10,
                color: colors.text,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <NativeIcon name={REPORT_SECTION_ICONS[section.id] ?? 'file'} size={16} />
              {section.title}
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {section.metrics.map((m, i) => (
                <MetricCard key={i} {...m} unit={localizedMetricUnitLabel(m.unit, locale)} compact />
              ))}
            </div>
          </div>
        ))}

        <div style={{ ...ATH_CARD, marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: colors.text }}>
            {pick(locale, 'Курс ААС + Поддержка', 'AAS cycle + Support')}
          </div>
          {activeReport.support.course.isActive && (
            <div style={{ fontSize: 11, color: colors.textMuted, marginBottom: 8 }}>
              {pick(
                locale,
                `Старт: ${activeReport.support.course.startDate} | Неделя ${activeReport.support.course.weekCurrent} из ${activeReport.support.course.weekTotal} | Фаза: ${activeReport.support.course.phase}`,
                `Start: ${activeReport.support.course.startDate} | Week ${activeReport.support.course.weekCurrent} of ${activeReport.support.course.weekTotal} | Phase: ${activeReport.support.course.phase}`,
              )}
            </div>
          )}
          {activeReport.support.course.substances.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)' }}>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'left' }}>
                      {pick(locale, 'Вещество', 'Substance')}
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      {pick(locale, 'Класс', 'Class')}
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      {pick(locale, 'Доза', 'Dose')}
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      {pick(locale, 'Путь', 'Route')}
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      {pick(locale, 'Кратность', 'Frequency')}
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      {pick(locale, 'Недели', 'Weeks')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeReport.support.course.substances.map((s, i) => (
                    <tr key={i}>
                      <td style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)' }}>{s.name}</td>
                      <td
                        style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}
                      >
                        {s.className || '—'}
                      </td>
                      <td
                        style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}
                      >
                        {s.doseDisplay}
                      </td>
                      <td
                        style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}
                      >
                        {s.route === 'inject' ? pick(locale, 'Инъекция', 'Injection') : pick(locale, 'Орально', 'Oral')}
                      </td>
                      <td
                        style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}
                      >
                        {s.frequency}
                      </td>
                      <td
                        style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}
                      >
                        {s.startWeek}-{s.endWeek}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeReport.support.supplements.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: colors.text }}>
                {pick(
                  locale,
                  `БАДы (${activeReport.support.supplements.length})`,
                  `Supplements (${activeReport.support.supplements.length})`,
                )}
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {activeReport.support.supplements.slice(0, 10).map((s, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 11,
                      padding: '4px 8px',
                      background: 'rgba(255,255,255,0.02)',
                      borderRadius: 6,
                    }}
                  >
                    <span style={{ color: colors.text }}>{s.name}</span>
                    <span style={{ color: colors.textMuted }}>{s.doseMg > 0 ? `${s.doseMg} ${s.unit}` : '-'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: colors.text }}>
              {pick(locale, 'Мониторинг анализов', 'Lab monitoring')}
            </div>
            <div style={{ display: 'grid', gap: 4 }}>
              {activeReport.support.monitoring.map((m, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 11,
                    padding: '4px 8px',
                    background: 'rgba(255,255,255,0.02)',
                    borderRadius: 6,
                  }}
                >
                  <span style={{ color: colors.text }}>{m.marker}</span>
                  <span style={{ color: colors.textMuted }}>{m.when}</span>
                  <span style={{ color: colors.textMuted }}>{m.targetRange || '—'}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ marginTop: 10, fontSize: 11, color: colors.textMuted }}>
            <b>{pick(locale, 'Нагрузка:', 'Pill burden:')}</b> {activeReport.support.pillBurden.totalSubstances}{' '}
            {pick(locale, 'веществ', 'substances')}, ~{activeReport.support.pillBurden.pillsPerDay}{' '}
            {pick(locale, 'таб/день', 'pills/day')}
            {activeReport.support.pillBurden.feasibility !== 'Низкая' && (
              <span>
                {' '}
                | <b>{activeReport.support.pillBurden.feasibility}</b>
              </span>
            )}
          </div>

          {activeReport.support.depletionWarnings.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: colors.warning }}>
                {pick(locale, 'Дефициты на поддержке', 'Depletion warnings')}
              </div>
              {activeReport.support.depletionWarnings.map((w, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 11,
                    padding: '6px 8px',
                    marginBottom: 4,
                    borderRadius: 6,
                    background: 'rgba(245,158,11,0.08)',
                    borderLeft: `3px solid ${colors.warning}`,
                    color: colors.text,
                  }}
                >
                  <b>{w.depleter}</b> → {w.depleted}: {w.recommendation}
                </div>
              ))}
            </div>
          )}

          {activeReport.support.conflicts.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: colors.danger }}>
                {pick(locale, 'Конфликты поддержки', 'Support conflicts')}
              </div>
              {activeReport.support.conflicts.map((c, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 11,
                    padding: '6px 8px',
                    marginBottom: 4,
                    borderRadius: 6,
                    background: 'rgba(239,68,68,0.08)',
                    borderLeft: `3px solid ${colors.danger}`,
                    color: colors.text,
                  }}
                >
                  <b>
                    {c.a} + {c.b}
                  </b>
                  : {c.effect}
                  {c.severity ? ` [${c.severity}]` : ''}
                  {c.advice ? ` — ${c.advice}` : ''}
                </div>
              ))}
            </div>
          )}

          {activeReport.pedRisk && (
            <div style={{ marginTop: 10, fontSize: 11, color: colors.textMuted }}>
              <b>{pick(locale, 'PED риск:', 'PED risk:')}</b> {pick(locale, 'до', 'up to')}{' '}
              {formatVal(activeReport.pedRisk.riskBefore)} → {pick(locale, 'после', 'after')}{' '}
              {formatVal(activeReport.pedRisk.riskAfter)} {pick(locale, 'баллов', 'points')}
            </div>
          )}
        </div>

        {activeReport.recommendations.length > 0 && (
          <div style={{ ...ATH_CARD, marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: colors.text }}>
              {recommendationsHeading} ({activeReport.recommendations.length})
            </div>
            {activeReport.recommendations.map((r, i) => (
              <div
                key={i}
                style={{
                  fontSize: 11,
                  padding: '6px 8px',
                  marginBottom: 4,
                  borderRadius: 6,
                  background: `${r.priority === 'critical' ? colors.danger : r.priority === 'warning' ? colors.warning : colors.blue}11`,
                  borderLeft: `3px solid ${r.priority === 'critical' ? colors.danger : r.priority === 'warning' ? colors.warning : colors.blue}`,
                }}
              >
                <b>[{r.priority.toUpperCase()}]</b> <span style={{ color: colors.textMuted }}>({r.section})</span>{' '}
                {r.text}
              </div>
            ))}
          </div>
        )}

        <div style={{ ...ATH_CARD, marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, color: colors.text }}>
            {pick(locale, 'Дополнительные сведения', 'Additional information')}
          </div>
          <textarea
            value={userNotes}
            onChange={(e) => setUserNotes(e.target.value)}
            placeholder={pick(
              locale,
              'Запишите всё, что считаете важным для врача: стрессовые факторы, изменения сна, диеты, побочные эффекты, вопросы...',
              'Write down anything important for the doctor: stress, sleep changes, diets, side effects, questions...',
            )}
            rows={4}
            style={{ ...inputStyle, resize: 'vertical', minHeight: 80 }}
          />
        </div>

        <div
          style={{
            textAlign: 'center',
            fontSize: 10,
            color: colors.textMuted,
            marginTop: 16,
            paddingTop: 12,
            borderTop: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          {pick(locale, 'Сформировано автоматически', 'Generated automatically')} |{' '}
          {new Date().toLocaleString(localeTag(locale))} | Health Engine TZ v2 | {pick(locale, 'Шаблон:', 'Template:')}{' '}
          {localizedTemplateLabel(template, locale)}
        </div>
      </div>
    </div>
  );
};

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r\n]/;
const NUMERIC_LIKE_RE = /^[+-]?\d+(?:[.,]\d+)?(?:\s*%|\s+[a-zA-Zа-яА-ЯёЁ/]+)?$/u;

/**
 * Нейтрализация CSV/TSV formula injection (OWASP): строка с ведущим `=`, `+`,
 * `-`, `@`, табом или переводом строки получает апостроф до экранирования.
 * Числа, переданные как number, и сгенерированные кодом числовые строки
 * (дельты `+2`/`-1.5`, проценты `-12.5%`, значения с единицей) не меняются.
 */
function neutralizeFormulaValue(value: string | number | null | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') return String(value);
  if (FORMULA_TRIGGER_RE.test(value) && !NUMERIC_LIKE_RE.test(value)) return `'${value}`;
  return value;
}

/** Экранирование поля TSV: табы/переводы строк/кавычки оборачиваются в кавычки, `"` удваивается. */
function escapeTsvField(value: string | number | null | undefined): string {
  const s = neutralizeFormulaValue(value);
  if (/[\t\r\n"]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function tsvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeTsvField).join('\t');
}

interface ReportTableBlock {
  title: string;
  header?: string[];
  rows: Array<Array<string | number | null | undefined>>;
}

/**
 * Блоки безопасности для табличных экспортов (TSV/CSV): дефициты, конфликты
 * поддержки и сводка PED-риска печатаются во всех шаблонах отчёта.
 */
function collectSafetyBlocks(report: ComprehensiveReport, locale: Locale = 'ru'): ReportTableBlock[] {
  const blocks: ReportTableBlock[] = [];
  const support = report.support;
  const depletionWarnings = Array.isArray(support?.depletionWarnings) ? support.depletionWarnings : [];
  if (depletionWarnings.length > 0) {
    blocks.push({
      title: pick(locale, 'Предупреждения по дефицитам', 'Depletion warnings'),
      header: [pick(locale, 'Дефицит', 'Depletion'), pick(locale, 'Рекомендация', 'Recommendation')],
      rows: depletionWarnings.map((w) => [`${w.depleter} → ${w.depleted}`, w.recommendation || '']),
    });
  }
  const conflicts = Array.isArray(support?.conflicts) ? support.conflicts : [];
  if (conflicts.length > 0) {
    blocks.push({
      title: pick(locale, 'Конфликты поддержки', 'Support conflicts'),
      header: [
        pick(locale, 'Конфликт', 'Conflict'),
        pick(locale, 'Эффект', 'Effect'),
        pick(locale, 'Тяжесть', 'Severity'),
        pick(locale, 'Совет', 'Advice'),
      ],
      rows: conflicts.map((c) => [`${c.a} + ${c.b}`, c.effect || '', c.severity || '', c.advice || '']),
    });
  }
  const pr = report.pedRisk;
  if (pr) {
    const rows: Array<Array<string | number>> = [
      [pick(locale, 'Риск до поддержки', 'Risk before support'), pr.riskBefore],
      [pick(locale, 'Риск после поддержки', 'Risk after support'), pr.riskAfter],
      [
        pick(locale, 'Снижение риска', 'Risk reduction'),
        `${pr.riskBefore > 0 ? Math.round((1 - pr.riskAfter / pr.riskBefore) * 100) : 0}%`,
      ],
    ];
    if (typeof pr.supportScore === 'number') {
      rows.push([pick(locale, 'Оценка поддержки', 'Support score'), pr.supportScore]);
    }
    if (Array.isArray(pr.subs) && pr.subs.length > 0) {
      rows.push([pick(locale, 'Активные БАД', 'Active supplements'), pr.subs.join(', ')]);
    }
    if (pr.riskStatus && pr.riskStatus !== 'ok') {
      rows.push([
        pick(locale, 'Полнота расчёта риска', 'Risk calculation completeness'),
        pr.riskStatus === 'no_data'
          ? pick(locale, 'не рассчитан', 'not calculated')
          : pick(locale, 'неполный', 'incomplete'),
      ]);
    }
    if (Array.isArray(pr.unmodeledDrugs) && pr.unmodeledDrugs.length > 0) {
      rows.push([pick(locale, 'Не смоделированы', 'Not modeled'), pr.unmodeledDrugs.join(', ')]);
    }
    if (Array.isArray(pr.supportDerived) && pr.supportDerived.length > 0) {
      rows.push([pick(locale, 'Оценочное покрытие', 'Estimated coverage'), pr.supportDerived.join(', ')]);
    }
    blocks.push({
      title: pick(locale, 'PED риск', 'PED risk'),
      header: [pick(locale, 'Показатель', 'Metric'), pick(locale, 'Значение', 'Value')],
      rows,
    });
  }
  return blocks;
}

export function buildReportTSV(report: ComprehensiveReport, opts?: { locale?: Locale }): string {
  const locale: Locale = opts?.locale === 'en' ? 'en' : 'ru';
  const units = getProfileUnits();
  const rows: string[] = [
    tsvRow([
      pick(locale, 'Секция', 'Section'),
      pick(locale, 'Метрика', 'Metric'),
      pick(locale, 'Ед.', 'Unit'),
      pick(locale, 'Начало', 'Start'),
      pick(locale, 'Текущее', 'Current'),
      'Δ',
      'Δ%',
      pick(locale, 'Статус', 'Status'),
    ]),
  ];
  report.sections.forEach((s) => {
    s.metrics.forEach((rawMetric) => {
      const m = displayReportMetric(rawMetric, units);
      rows.push(
        tsvRow([
          s.title,
          m.label,
          localizedMetricUnitLabel(m.unit, locale) || '',
          formatVal(m.prev),
          formatVal(m.current),
          m.delta !== undefined && m.delta !== null ? `${m.delta > 0 ? '+' : ''}${formatVal(m.delta)}` : '',
          m.deltaPct !== undefined && m.deltaPct !== null
            ? `${m.deltaPct > 0 ? '+' : ''}${m.deltaPct.toFixed(1)}%`
            : '',
          m.status || '',
        ]),
      );
    });
  });
  if (report.support.course.substances.length > 0) {
    rows.push('');
    rows.push(escapeTsvField(pick(locale, 'Курс ААС', 'AAS cycle')));
    rows.push(
      tsvRow([
        pick(locale, 'Вещество', 'Substance'),
        pick(locale, 'Класс', 'Class'),
        pick(locale, 'Доза', 'Dose'),
        pick(locale, 'Путь', 'Route'),
        pick(locale, 'Кратность', 'Frequency'),
        pick(locale, 'Недели', 'Weeks'),
      ]),
    );
    report.support.course.substances.forEach((s) => {
      rows.push(
        tsvRow([
          s.name,
          s.className || '',
          s.doseDisplay,
          s.route === 'inject' ? pick(locale, 'Инъекция', 'Injection') : pick(locale, 'Орально', 'Oral'),
          s.frequency,
          `${s.startWeek}-${s.endWeek}`,
        ]),
      );
    });
  }
  if (report.support.supplements.length > 0) {
    rows.push('');
    rows.push(escapeTsvField(pick(locale, 'БАДы', 'Supplements')));
    rows.push(
      tsvRow([
        'ID',
        pick(locale, 'Название', 'Name'),
        pick(locale, 'Доза', 'Dose'),
        pick(locale, 'Ед.', 'Unit'),
        pick(locale, 'Источник', 'Source'),
      ]),
    );
    report.support.supplements.forEach((s) => {
      rows.push(tsvRow([s.id, s.name, s.doseMg, s.unit, s.source]));
    });
  }
  if (report.support.monitoring.length > 0) {
    rows.push('');
    rows.push(escapeTsvField(pick(locale, 'Мониторинг', 'Monitoring')));
    rows.push(
      tsvRow([pick(locale, 'Маркер', 'Marker'), pick(locale, 'Когда', 'When'), pick(locale, 'Цель', 'Target')]),
    );
    report.support.monitoring.forEach((m) => {
      rows.push(tsvRow([m.marker, m.when, m.targetRange || '']));
    });
  }
  if (report.recommendations.length > 0) {
    rows.push('');
    rows.push(escapeTsvField(pick(locale, 'Рекомендации', 'Recommendations')));
    rows.push(
      tsvRow([pick(locale, 'Приоритет', 'Priority'), pick(locale, 'Секция', 'Section'), pick(locale, 'Текст', 'Text')]),
    );
    report.recommendations.forEach((r) => {
      rows.push(tsvRow([r.priority, r.section, r.text ? convertKgText(r.text, units) : r.text]));
    });
  }
  for (const block of collectSafetyBlocks(report, locale)) {
    rows.push('');
    rows.push(escapeTsvField(block.title));
    if (block.header) rows.push(tsvRow(block.header));
    for (const row of block.rows) rows.push(tsvRow(row));
  }
  const notesRaw = typeof report.userNotes === 'string' ? report.userNotes : '';
  const notes = notesRaw ? convertKgText(notesRaw, units) : '';
  if (notesRaw.trim()) {
    rows.push('');
    rows.push(escapeTsvField(pick(locale, 'Дополнительные сведения', 'Additional information')));
    rows.push(tsvRow([pick(locale, 'Заметки', 'Notes')]));
    rows.push(tsvRow([notes]));
  }
  return rows.join('\n');
}

/** Экранирование поля CSV (RFC 4180): запятые/кавычки/переводы строк — в кавычки, `"` удваивается. */
function escapeCsvField(value: string | number | null | undefined): string {
  const s = neutralizeFormulaValue(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvField).join(',');
}

/**
 * Настоящий CSV-файл (RFC 4180, UTF-8, CRLF, BOM для Excel) из метрик,
 * поддержки, рекомендаций и заметок. Вызывать для отчёта, уже прошедшего
 * applyReportTemplate; BOM идемпотентен с saveTextFileApk.
 */
export function buildReportCSV(report: ComprehensiveReport, opts?: { locale?: Locale }): string {
  const locale: Locale = opts?.locale === 'en' ? 'en' : 'ru';
  const units = getProfileUnits();
  const rows: string[] = [
    csvRow([
      pick(locale, 'Секция', 'Section'),
      pick(locale, 'Метрика', 'Metric'),
      pick(locale, 'Ед.', 'Unit'),
      pick(locale, 'Начало', 'Start'),
      pick(locale, 'Текущее', 'Current'),
      'Δ',
      'Δ%',
      pick(locale, 'Статус', 'Status'),
    ]),
  ];
  report.sections.forEach((s) => {
    s.metrics.forEach((rawMetric) => {
      const m = displayReportMetric(rawMetric, units);
      rows.push(
        csvRow([
          s.title,
          m.label,
          localizedMetricUnitLabel(m.unit, locale) || '',
          formatVal(m.prev),
          formatVal(m.current),
          m.delta !== undefined && m.delta !== null ? `${m.delta > 0 ? '+' : ''}${formatVal(m.delta)}` : '',
          m.deltaPct !== undefined && m.deltaPct !== null
            ? `${m.deltaPct > 0 ? '+' : ''}${m.deltaPct.toFixed(1)}%`
            : '',
          m.status || '',
        ]),
      );
    });
  });
  const courseSubstances = Array.isArray(report.support?.course?.substances) ? report.support.course.substances : [];
  if (courseSubstances.length > 0) {
    rows.push('');
    rows.push(csvRow([pick(locale, 'Курс ААС', 'AAS cycle')]));
    rows.push(
      csvRow([
        pick(locale, 'Вещество', 'Substance'),
        pick(locale, 'Класс', 'Class'),
        pick(locale, 'Доза', 'Dose'),
        pick(locale, 'Путь', 'Route'),
        pick(locale, 'Кратность', 'Frequency'),
        pick(locale, 'Недели', 'Weeks'),
      ]),
    );
    courseSubstances.forEach((s) => {
      rows.push(
        csvRow([
          s.name,
          s.className || '',
          s.doseDisplay,
          s.route === 'inject' ? pick(locale, 'Инъекция', 'Injection') : pick(locale, 'Орально', 'Oral'),
          s.frequency,
          `${s.startWeek}-${s.endWeek}`,
        ]),
      );
    });
  }
  const supplements = Array.isArray(report.support?.supplements) ? report.support.supplements : [];
  if (supplements.length > 0) {
    rows.push('');
    rows.push(csvRow([pick(locale, 'БАДы', 'Supplements')]));
    rows.push(
      csvRow([
        'ID',
        pick(locale, 'Название', 'Name'),
        pick(locale, 'Доза', 'Dose'),
        pick(locale, 'Ед.', 'Unit'),
        pick(locale, 'Источник', 'Source'),
      ]),
    );
    supplements.forEach((s) => {
      rows.push(csvRow([s.id, s.name, s.doseMg, s.unit, s.source]));
    });
  }
  const monitoring = Array.isArray(report.support?.monitoring) ? report.support.monitoring : [];
  if (monitoring.length > 0) {
    rows.push('');
    rows.push(csvRow([pick(locale, 'Мониторинг', 'Monitoring')]));
    rows.push(
      csvRow([pick(locale, 'Маркер', 'Marker'), pick(locale, 'Когда', 'When'), pick(locale, 'Цель', 'Target')]),
    );
    monitoring.forEach((m) => {
      rows.push(csvRow([m.marker, m.when, m.targetRange || '']));
    });
  }
  if (Array.isArray(report.recommendations) && report.recommendations.length > 0) {
    rows.push('');
    rows.push(csvRow([pick(locale, 'Рекомендации', 'Recommendations')]));
    rows.push(
      csvRow([pick(locale, 'Приоритет', 'Priority'), pick(locale, 'Секция', 'Section'), pick(locale, 'Текст', 'Text')]),
    );
    report.recommendations.forEach((r) => {
      rows.push(csvRow([r.priority, r.section, r.text ? convertKgText(r.text, units) : r.text]));
    });
  }
  for (const block of collectSafetyBlocks(report, locale)) {
    rows.push('');
    rows.push(csvRow([block.title]));
    if (block.header) rows.push(csvRow(block.header));
    for (const row of block.rows) rows.push(csvRow(row));
  }
  const notesRaw = typeof report.userNotes === 'string' ? report.userNotes : '';
  const notes = notesRaw ? convertKgText(notesRaw, units) : '';
  if (notesRaw.trim()) {
    rows.push('');
    rows.push(csvRow([pick(locale, 'Дополнительные сведения', 'Additional information')]));
    rows.push(csvRow([pick(locale, 'Заметки', 'Notes')]));
    rows.push(csvRow([notes]));
  }
  return '\uFEFF' + rows.join('\r\n');
}

function formatVal(v: number | string | null | undefined): string {
  if (v === undefined || v === null) return '—';
  if (typeof v === 'number') return v % 1 === 0 ? String(v) : v.toFixed(1);
  return String(v);
}
