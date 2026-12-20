import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { generateComprehensiveReport } from '../../engines/comprehensive-report.engine';
import { generateComprehensiveReportHTML } from '../../engines/comprehensive-report-html';
import { loadReportPhotosWithMigration, saveReportPhotos } from '../../engines/report-photo-store';
import { ReportSparkline } from '../../ui/components/ReportSparkline';
import { MetricCard } from '../../ui/components/MetricCard';
import type { ComprehensiveReport, ProgressPhoto, ReportMetric } from '../../engines/comprehensive-report.engine';
import { colors, glassCard, inputStyle } from '../screens/ProfileScreen_v2/ui';
import { isIsoDate, localIsoDate, localIsoDateOffset } from '../../core/local-date';
import { getLocale } from '../../data/interactions-labels';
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
const PROGRESS_PHOTO_STORE_ERROR = '⚠ Не удалось сохранить фото: недостаточно места в хранилище';
const PROGRESS_PHOTO_BUDGET_ERROR =
  '⚠ Фото не загружены: файлы слишком большие (превышен суммарный лимит размера фото)';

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

function snapshotStatusLabel(m: ReportMetric): string {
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
): ReportArchiveSnapshot {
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
  const period = reportPeriodSummary({ type, dateFrom, dateTo, periodMode: resolvedPeriodMode });
  const title = 'Комплексный отчёт';
  const lines: string[] = [title, period, `Шаблон: ${reportTemplateLabel(t)}`];

  const profileBits: string[] = [];
  if (meta?.userName) profileBits.push(meta.userName);
  if (meta?.age) profileBits.push(`${meta.age} лет`);
  if (meta?.sex === 'male') profileBits.push('мужской');
  else if (meta?.sex === 'female') profileBits.push('женский');
  if (profileBits.length) lines.push(`Профиль: ${profileBits.join(' | ')}`);
  if (meta?.generatedAt) lines.push(`Сформирован: ${meta.generatedAt}`);
  if (meta?.courseWeek) {
    lines.push(`Курс: неделя ${meta.courseWeek}${meta.coursePhase ? ` (${meta.coursePhase})` : ''}`);
  }
  if (meta?.cyclePhase) {
    lines.push(
      `Цикл: ${meta.cyclePhase.label}, ${meta.cyclePhase.cycleDay}-й день (из ${meta.cyclePhase.cycleLength})`,
    );
  }

  const sections = Array.isArray(templated.sections) ? templated.sections : [];
  for (const section of sections) {
    lines.push('', `${section.icon || ''} ${section.title || ''}`.trim());
    const metrics = Array.isArray(section.metrics) ? section.metrics : [];
    for (const rawMetric of metrics) {
      const m = displayReportMetric(rawMetric, units);
      const unit = m.unit ? ` ${m.unit}` : '';
      const parts = [`• ${m.label}: ${formatVal(m.prev)} → ${formatVal(m.current)}${unit}`];
      if (m.delta !== undefined && m.delta !== null) {
        const pct =
          m.deltaPct !== undefined && m.deltaPct !== null
            ? ` (${m.deltaPct > 0 ? '+' : ''}${m.deltaPct.toFixed(1)}%)`
            : '';
        parts.push(`Δ ${m.delta > 0 ? '+' : ''}${formatVal(m.delta)}${unit}${pct}`);
      }
      const status = snapshotStatusLabel(m);
      if (status) parts.push(status);
      if (m.note) parts.push(`примечание: ${m.note}`);
      lines.push(parts.join(' | '));
    }
  }

  const support = templated.support;
  lines.push('', '💉 Курс ААС + Поддержка');
  const course = support?.course;
  if (course?.isActive) {
    lines.push(
      `Курс: старт ${course.startDate || '—'} | неделя ${course.weekCurrent} из ${course.weekTotal} | фаза: ${course.phase || '—'}`,
    );
  }
  const substances = Array.isArray(course?.substances) ? course.substances : [];
  if (substances.length) {
    lines.push('Вещества:');
    for (const s of substances) {
      lines.push(
        `• ${s.name} | ${s.className || '—'} | ${s.doseDisplay} | ${s.route === 'inject' ? 'Инъекция' : 'Орально'} | ${s.frequency} | нед. ${s.startWeek}-${s.endWeek}`,
      );
    }
  }
  const supplements = Array.isArray(support?.supplements) ? support.supplements : [];
  if (supplements.length) {
    lines.push(`БАДы (${supplements.length}):`);
    for (const s of supplements) {
      lines.push(`• ${s.name} — ${s.doseMg > 0 ? `${s.doseMg} ${s.unit}` : '—'}`);
    }
  }
  const monitoring = Array.isArray(support?.monitoring) ? support.monitoring : [];
  if (monitoring.length) {
    lines.push('Мониторинг анализов:');
    for (const m of monitoring) {
      lines.push(`• ${m.marker} — ${m.when}${m.targetRange ? ` (цель: ${m.targetRange})` : ''}`);
    }
  }
  if (support?.pillBurden) {
    const pb = support.pillBurden;
    lines.push(
      `Нагрузка: ${pb.totalSubstances} веществ, ~${pb.pillsPerDay} таб/день${pb.feasibility ? `, переносимость: ${pb.feasibility}` : ''}`,
    );
  }

  // Блоки безопасности печатаются в снимке ВСЕХ шаблонов.
  const depletionWarnings = Array.isArray(support?.depletionWarnings) ? support.depletionWarnings : [];
  if (depletionWarnings.length) {
    lines.push('', '⚠ Предупреждения по дефицитам');
    for (const w of depletionWarnings) {
      lines.push(`• ${w.depleter} → ${w.depleted}: ${w.recommendation}`);
    }
  }
  const conflicts = Array.isArray(support?.conflicts) ? support.conflicts : [];
  if (conflicts.length) {
    lines.push('', '⚠ Конфликты поддержки');
    for (const c of conflicts) {
      lines.push(
        `• ${c.a} + ${c.b}: ${c.effect}${c.severity ? ` [${c.severity}]` : ''}${c.advice ? ` — ${c.advice}` : ''}`,
      );
    }
  }
  if (templated.pedRisk) {
    const pr = templated.pedRisk;
    const subs = Array.isArray(pr.subs) && pr.subs.length ? `; активные БАД: ${pr.subs.join(', ')}` : '';
    lines.push('', `🛡 PED риск: до ${formatVal(pr.riskBefore)} → после ${formatVal(pr.riskAfter)} баллов${subs}`);
  }

  const trends = templated.trends;
  if (trends && Array.isArray(trends.weightWeekly) && trends.weightWeekly.length) {
    lines.push('', '📈 Тренды по неделям');
    trends.weightWeekly.forEach((w, i) => {
      const weightText = units === 'metric' ? `${formatVal(w.kg)} кг` : formatWeight(w.kg, units);
      const bits = [`${w.week}: вес ${weightText}`];
      const hrv = trends.hrvWeekly?.[i]?.avg;
      const volume = trends.volumeWeekly?.[i]?.tonnes;
      const risk = trends.riskWeekly?.[i]?.score;
      if (hrv !== undefined && hrv !== null) bits.push(`HRV ${Math.round(hrv)} мс`);
      if (volume !== undefined && volume !== null) {
        const volumeText = units === 'metric' ? `${volume.toFixed(1)} т` : formatWeight(volume * 1000, units);
        bits.push(`объём ${volumeText}`);
      }
      if (risk !== undefined && risk !== null) bits.push(`риск ${Math.round(risk)}`);
      lines.push(`• ${bits.join(' | ')}`);
    });
  }

  const recommendations = Array.isArray(templated.recommendations) ? templated.recommendations : [];
  if (recommendations.length) {
    const heading =
      t === 'coach'
        ? `📋 Рекомендации по безопасности (${recommendations.length})`
        : `📋 Рекомендации для врача (${recommendations.length})`;
    lines.push('', heading);
    for (const r of recommendations) {
      const text = r.text ? convertKgText(r.text, units) : '';
      lines.push(`[${String(r.priority || '').toUpperCase()}] (${r.section || '—'}) ${text}`.trim());
    }
  }

  const notesRaw = typeof templated.userNotes === 'string' ? templated.userNotes.trim() : '';
  const notes = notesRaw ? convertKgText(notesRaw, units) : '';
  lines.push('', '📝 Дополнительные сведения', notes || '—');

  let text = lines.join('\n');
  let truncated = false;
  if (text.length > REPORT_SNAPSHOT_MAX_CHARS) {
    const suffix = '\n… (сокращено)';
    text = text.slice(0, REPORT_SNAPSHOT_MAX_CHARS - suffix.length) + suffix;
    truncated = true;
  }
  const base: ReportArchiveSnapshot = { title, period, template: t, periodMode: resolvedPeriodMode, text };
  return truncated ? { ...base, truncated: true } : base;
}

export type ArchiveSaveOutcome = 'saved' | 'saved_without_snapshot' | 'failed';

function archiveSaveStatusLabel(outcome: ArchiveSaveOutcome, template: ReportTemplate = 'full'): string {
  const tpl = ` · шаблон: ${reportTemplateLabel(template)}`;
  if (outcome === 'saved') return `💾 Отчёт сохранён в архив${tpl}`;
  if (outcome === 'saved_without_snapshot') return `💾 Отчёт сохранён в архив${tpl} (без снимка — не хватило места)`;
  return '⚠ Не удалось сохранить отчёт в архив';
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
      const snapshot = buildReportArchiveSnapshot(report, fallbackType, t, resolvedPeriodMode);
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

function copyTsvStatusLabel(outcome: ApkShareOutcome, filename: string): string {
  if (outcome === 'copied') return `📋 Скопировано: TSV для Excel (${filename})`;
  if (outcome === 'shared') return `📤 Отправлено: TSV для Excel (${filename})`;
  if (outcome === 'saved') return `💾 Сохранено: TSV для Excel (${filename})`;
  return '⚠ Не удалось скопировать TSV (буфер обмена недоступен)';
}

function csvStatusLabel(outcome: ApkShareOutcome, filename: string): string {
  if (outcome === 'saved') return `💾 Сохранено: CSV для Excel (${filename})`;
  if (outcome === 'shared') return `📤 Отправлено: CSV для Excel (${filename})`;
  if (outcome === 'copied') return `📋 Скопировано: CSV для Excel (${filename})`;
  return `⚠ Не удалось сохранить CSV (${filename})`;
}

function printStatusLabel(outcome: ApkShareOutcome): string {
  if (outcome === 'saved') return '🖨 HTML готов к печати: PDF сохраните через диалог печати';
  if (outcome === 'shared') return '📤 HTML отправлен';
  if (outcome === 'copied') return '📋 HTML/текст скопирован';
  return '⚠ Не удалось открыть печать или сохранить HTML';
}

function xlsxStatusLabel(outcome: ApkShareOutcome, filename: string): string {
  if (outcome === 'saved') return `💾 Сохранено: XLSX для Excel (${filename})`;
  if (outcome === 'shared') return `📤 Отправлено: XLSX для Excel (${filename})`;
  if (outcome === 'copied') return `📋 Скопировано: XLSX для Excel (${filename})`;
  return `⚠ Не удалось сохранить XLSX (${filename})`;
}

function xlsxFallbackStatusLabel(outcome: ApkShareOutcome, filename: string): string {
  if (outcome === 'saved') return `💾 Сохранено: XLS для Excel (${filename}) — резервная HTML-таблица`;
  if (outcome === 'shared') return `📤 Отправлено: XLS для Excel (${filename}) — резервная HTML-таблица`;
  if (outcome === 'copied') return `📋 Скопировано: XLS для Excel (${filename})`;
  return `⚠ Не удалось сохранить XLSX и резервный XLS (${filename})`;
}

type PeriodPreset = ReportPeriodMode;

const PERIOD_PRESETS: Array<{ id: PeriodPreset; label: string }> = [
  { id: '7d', label: '7д' },
  { id: '30d', label: '30д' },
  { id: '90d', label: '90д' },
  { id: 'custom', label: 'Произвольный' },
];

export const ReportsScreen: React.FC = () => {
  useProfileRefresh();
  const units = getProfileUnits();
  const [type, setType] = useState<'weekly' | 'monthly'>('weekly');
  const [range, setRange] = useState<{ dateFrom?: string; dateTo?: string }>({});
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('7d');
  const [customFrom, setCustomFrom] = useState(() => localIsoDateOffset(-14));
  const [customTo, setCustomTo] = useState(() => localIsoDate());
  const [customError, setCustomError] = useState<string | null>(null);
  const [template, setTemplate] = useState<ReportTemplate>('full');
  const templateRef = useRef<ReportTemplate>(template);
  templateRef.current = template;
  const [report, setReport] = useState<ComprehensiveReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generationError, setGenerationError] = useState<string | null>(null);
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
  const [ioStatus, setIoStatus] = useState<string | null>(null);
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
        setGenerationError(err instanceof Error && err.message ? err.message : 'Не удалось сформировать отчёт');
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
        saveComprehensiveReportToArchive({ ...base, userNotes }, type, templateRef.current);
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
    const outcome = saveComprehensiveReportToArchive({ ...base, userNotes: userNotesRef.current }, type, template);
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
    const html = generateComprehensiveReportHTML(templateReport, undefined, {
      locale: getLocale(),
      units: getProfileUnits(),
    });
    const filename = `health-report-${type}-${localIsoDate()}.html`;
    void printHtmlApk(html, filename, buildReportTSV(templateReport))
      .then((outcome) => setIoStatus(printStatusLabel(outcome)))
      .catch(() => setIoStatus(printStatusLabel('failed')));
  }, [templateReport, type]);

  const handleCopyTSV = useCallback(() => {
    if (!templateReport) return;
    const tsv = buildReportTSV(templateReport);
    const filename = `health-report-${type}-${localIsoDate()}.tsv`;
    void copyOrShareText(tsv, 'Комплексный отчёт')
      .then((outcome) => {
        setCopyOutcome(outcome);
        setIoStatus(copyTsvStatusLabel(outcome, filename));
      })
      .catch(() => {
        setCopyOutcome('failed');
        setIoStatus(copyTsvStatusLabel('failed', filename));
      });
  }, [templateReport, type]);

  const handleDownloadCSV = useCallback(() => {
    if (!templateReport) return;
    const csv = buildReportCSV(templateReport);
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
  }, [templateReport, type, template]);

  const handleDownloadXLSX = useCallback(async () => {
    if (!templateReport || xlsxLoading || typeof Blob === 'undefined') return;
    setXlsxLoading(true);
    const baseName = `health-report-${type}-${template}-${localIsoDate()}`;
    const filename = `${baseName}.xlsx`;
    try {
      let outcome: ApkShareOutcome = 'failed';
      try {
        const buffer = buildReportXlsxBuffer(templateReport, { template });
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
      const htmlXls = buildReportXlsHtml(templateReport, { template });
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
  }, [templateReport, type, template, xlsxLoading]);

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
      setCustomError('Укажите даты начала и окончания периода');
      return;
    }
    if (!isIsoDate(from) || !isIsoDate(to)) {
      setCustomError('Некорректная дата');
      return;
    }
    if (from > to) {
      setCustomError('Дата начала должна быть не позже даты окончания');
      return;
    }
    const todayIso = localIsoDate();
    if (from > todayIso || to > todayIso) {
      setCustomError('Дата не может быть позже сегодняшней');
      return;
    }
    const span = reportDaySpan(from, to);
    if (span !== null && span > REPORT_CUSTOM_MAX_SPAN_DAYS) {
      setCustomError(`Период не может превышать ${REPORT_CUSTOM_MAX_SPAN_DAYS} дней`);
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
          const reason =
            tooLarge > 0 && unreadable === 0 && invalidType === 0
              ? 'файл слишком большой'
              : unreadable > 0 && tooLarge === 0 && invalidType === 0
                ? 'файл не читается'
                : invalidType > 0 && tooLarge === 0 && unreadable === 0
                  ? 'неподдерживаемый формат изображения'
                  : 'файлы слишком большие, не читаются или неподдерживаемый формат';
          setIoStatus(`⚠ Фото не загружены: ${reason}`);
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
          const notes: string[] = [];
          if (overflowCount > 0) {
            notes.push(`выбрано больше ${PROGRESS_PHOTOS_MAX} фото — взяты первые ${PROGRESS_PHOTOS_MAX}`);
          }
          if (droppedOld > 0) notes.push(`вытеснено старых фото: ${droppedOld}`);
          if (tooLarge > 0) notes.push(`пропущено слишком больших: ${tooLarge}`);
          if (unreadable > 0) notes.push(`не прочитано: ${unreadable}`);
          if (invalidType > 0) notes.push(`неподдерживаемый формат: ${invalidType}`);
          setIoStatus(`📸 Фото сохранены: ${newPhotos.length}${notes.length ? ` (${notes.join('; ')})` : ''}`);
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
        Формирование отчёта...
      </div>
    );
  }

  if (!report || generationError) {
    return (
      <div className="rep-screen" style={{ padding: 20, textAlign: 'center', color: colors.textMuted }}>
        <div role="alert" style={{ fontSize: 13, color: colors.danger, marginBottom: 10, lineHeight: 1.5 }}>
          ⚠ {generationError || 'Не удалось сформировать отчёт'}
        </div>
        <div style={{ fontSize: 11, marginBottom: 14 }}>Проверьте данные и попробуйте сформировать отчёт ещё раз.</div>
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
          Повторить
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
  const periodLabel = reportPeriodLabel({
    type: metaType,
    dateFrom: activeMeta?.dateFrom || '',
    dateTo: activeMeta?.dateTo || '',
    periodMode: resolvedPeriodMode,
  });
  const periodHasCustomDates = resolvedPeriodMode === 'custom';
  const copyLabel =
    copyOutcome === null
      ? '📋 Копировать TSV (Excel)'
      : copyOutcome === 'copied'
        ? '✓ Скопировано'
        : copyOutcome === 'shared'
          ? '✓ Отправлено'
          : shareOutcomeLabel(copyOutcome);
  const csvLabel =
    csvOutcome === null
      ? '💾 Скачать CSV (Excel)'
      : csvOutcome === 'saved'
        ? '✓ CSV сохранён'
        : csvOutcome === 'shared'
          ? '✓ CSV отправлен'
          : csvOutcome === 'copied'
            ? '✓ CSV скопирован'
            : shareOutcomeLabel(csvOutcome);
  const xlsxLabel = xlsxLoading
    ? '⏳ Формирование XLSX…'
    : xlsxOutcome === null
      ? '💾 Скачать XLSX'
      : xlsxFallback && xlsxOutcome === 'saved'
        ? '✓ XLS сохранён (резерв)'
        : xlsxFallback && xlsxOutcome === 'shared'
          ? '✓ XLS отправлен (резерв)'
          : xlsxOutcome === 'saved'
            ? '✓ XLSX сохранён'
            : xlsxOutcome === 'shared'
              ? '✓ XLSX отправлен'
              : shareOutcomeLabel(xlsxOutcome);
  const xlsxDisabled = xlsxLoading || typeof Blob === 'undefined';
  const recommendationsHeading = template === 'coach' ? '📋 Рекомендации по безопасности' : '📋 Рекомендации для врача';

  return (
    <div className="rep-screen" style={{ padding: '0 0 80px', maxWidth: 900, margin: '0 auto' }}>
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
          background: '#18181b',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 700, color: '#fff' }}>📊 Комплексный отчёт</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <div role="group" aria-label="Период отчёта" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
                {p.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Шаблон отчёта" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
                {t.label}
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
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            🖨 Печать / HTML (PDF через печать)
          </button>
        </div>
      </div>

      {periodPreset === 'custom' && (
        <div
          role="group"
          aria-label="Произвольный период"
          style={{
            ...glassCard,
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
            Дата начала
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
            Дата окончания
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
            Сформировать
          </button>
          {customError && (
            <div role="alert" style={{ flexBasis: '100%', fontSize: 11, fontWeight: 600, color: colors.danger }}>
              {customError}
            </div>
          )}
        </div>
      )}

      {ioStatus && (
        <div role="status" style={{ fontSize: 11, fontWeight: 600, color: colors.textMuted, padding: '6px 2px 0' }}>
          {ioStatus}
        </div>
      )}
      <div
        data-report-template={template}
        style={{ fontSize: 10.5, color: colors.textMuted, padding: '6px 2px 0', lineHeight: 1.45 }}
      >
        Шаблон: <b style={{ color: colors.text }}>{reportTemplateLabel(template)}</b> —{' '}
        {reportTemplateDescription(template)}
      </div>

      <div style={{ padding: '12px 0' }}>
        <div style={{ ...glassCard, marginBottom: 12, fontSize: 11, color: colors.textMuted }}>
          <b style={{ color: colors.text }}>{report.meta.userName}</b> | {report.meta.age || '—'} лет |{' '}
          {report.meta.sex === 'male' ? '♂' : report.meta.sex === 'female' ? '♀' : '—'} |<b> {periodLabel}</b>
          {!periodHasCustomDates && (
            <>
              {' '}
              | {formatIsoDateRu(report.meta.dateFrom)} — {formatIsoDateRu(report.meta.dateTo)}
            </>
          )}
          {report.meta.courseWeek && (
            <span>
              {' '}
              | Курс: нед. {report.meta.courseWeek} ({report.meta.coursePhase || 'course'})
            </span>
          )}
          {report.meta.cyclePhase && (
            <span>
              {' '}
              | Цикл: {report.meta.cyclePhase.label.toLowerCase()}, {report.meta.cyclePhase.cycleDay}-й день (из{' '}
              {report.meta.cyclePhase.cycleLength})
            </span>
          )}
        </div>

        {template !== 'doctor' ? (
          <div style={{ ...glassCard, marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: colors.text }}>📸 Фото прогресса</div>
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
                    aria-label={`Удалить фото ${i + 1}`}
                    onClick={() => handleDeletePhoto(i)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      right: 0,
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: 'rgba(239,68,68,0.8)',
                      color: '#fff',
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
                    {p.date} {p.label || ''}
                  </div>
                </div>
              ))}
              {photos.length === 0 && (
                <div style={{ fontSize: 11, color: colors.textMuted }}>Нет фото. Загрузите до 4 фото.</div>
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
              aria-label="Загрузить фото прогресса"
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
              📷 Загрузить фото
            </button>
            <div style={{ fontSize: 10, color: colors.textMuted, marginTop: 6 }}>
              До 4 фото; перед сохранением сжимаются (длинная сторона до 1600px) и хранятся в IndexedDB устройства —
              localStorage больше не раздувается base64.
            </div>
          </div>
        ) : (
          <div style={{ ...glassCard, marginBottom: 12, fontSize: 11, color: colors.textMuted }}>
            📸 Фото прогресса не включаются в шаблон «Для врача».
          </div>
        )}

        {activeReport.sections.map((section) => (
          <div key={section.id} style={{ ...glassCard, marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: colors.text }}>
              {section.icon} {section.title}
            </div>
            <div style={{ display: 'grid', gap: 8 }}>
              {section.metrics.map((m, i) => (
                <MetricCard key={i} {...m} compact />
              ))}
            </div>
          </div>
        ))}

        <div style={{ ...glassCard, marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: colors.text }}>
            💉 Курс ААС + Поддержка
          </div>
          {activeReport.support.course.isActive && (
            <div style={{ fontSize: 11, color: colors.textMuted, marginBottom: 8 }}>
              Старт: {activeReport.support.course.startDate} | Неделя {activeReport.support.course.weekCurrent} из{' '}
              {activeReport.support.course.weekTotal} | Фаза: {activeReport.support.course.phase}
            </div>
          )}
          {activeReport.support.course.substances.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.04)' }}>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'left' }}>
                      Вещество
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      Класс
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      Доза
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      Путь
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      Кратность
                    </th>
                    <th style={{ padding: '6px 8px', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center' }}>
                      Недели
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
                        {s.route === 'inject' ? 'Инъекция' : 'Орально'}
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
                💊 БАДы ({activeReport.support.supplements.length})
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
              🔬 Мониторинг анализов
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
            <b>Нагрузка:</b> {activeReport.support.pillBurden.totalSubstances} веществ, ~
            {activeReport.support.pillBurden.pillsPerDay} таб/день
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
                ⚠ Дефициты на поддержке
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
                ⚠ Конфликты поддержки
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
              <b>🛡 PED риск:</b> до {formatVal(activeReport.pedRisk.riskBefore)} → после{' '}
              {formatVal(activeReport.pedRisk.riskAfter)} баллов
            </div>
          )}
        </div>

        {activeReport.recommendations.length > 0 && (
          <div style={{ ...glassCard, marginBottom: 12 }}>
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

        <div style={{ ...glassCard, marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, color: colors.text }}>
            📝 Дополнительные сведения
          </div>
          <textarea
            value={userNotes}
            onChange={(e) => setUserNotes(e.target.value)}
            placeholder="Запишите всё, что считаете важным для врача: стрессовые факторы, изменения сна, диеты, побочные эффекты, вопросы..."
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
          Сформировано автоматически | {new Date().toLocaleString('ru-RU')} | Health Engine TZ v2 | Шаблон:{' '}
          {reportTemplateLabel(template)}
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
function collectSafetyBlocks(report: ComprehensiveReport): ReportTableBlock[] {
  const blocks: ReportTableBlock[] = [];
  const support = report.support;
  const depletionWarnings = Array.isArray(support?.depletionWarnings) ? support.depletionWarnings : [];
  if (depletionWarnings.length > 0) {
    blocks.push({
      title: '⚠ Предупреждения по дефицитам',
      header: ['Дефицит', 'Рекомендация'],
      rows: depletionWarnings.map((w) => [`${w.depleter} → ${w.depleted}`, w.recommendation || '']),
    });
  }
  const conflicts = Array.isArray(support?.conflicts) ? support.conflicts : [];
  if (conflicts.length > 0) {
    blocks.push({
      title: '⚠ Конфликты поддержки',
      header: ['Конфликт', 'Эффект', 'Тяжесть', 'Совет'],
      rows: conflicts.map((c) => [`${c.a} + ${c.b}`, c.effect || '', c.severity || '', c.advice || '']),
    });
  }
  const pr = report.pedRisk;
  if (pr) {
    const rows: Array<Array<string | number>> = [
      ['Риск до поддержки', pr.riskBefore],
      ['Риск после поддержки', pr.riskAfter],
      ['Снижение риска', `${pr.riskBefore > 0 ? Math.round((1 - pr.riskAfter / pr.riskBefore) * 100) : 0}%`],
    ];
    if (typeof pr.supportScore === 'number') rows.push(['Оценка поддержки', pr.supportScore]);
    if (Array.isArray(pr.subs) && pr.subs.length > 0) rows.push(['Активные БАД', pr.subs.join(', ')]);
    if (pr.riskStatus && pr.riskStatus !== 'ok') {
      rows.push(['Полнота расчёта риска', pr.riskStatus === 'no_data' ? 'не рассчитан' : 'неполный']);
    }
    if (Array.isArray(pr.unmodeledDrugs) && pr.unmodeledDrugs.length > 0) {
      rows.push(['Не смоделированы', pr.unmodeledDrugs.join(', ')]);
    }
    if (Array.isArray(pr.supportDerived) && pr.supportDerived.length > 0) {
      rows.push(['Оценочное покрытие', pr.supportDerived.join(', ')]);
    }
    blocks.push({ title: '🛡 PED риск', header: ['Показатель', 'Значение'], rows });
  }
  return blocks;
}

export function buildReportTSV(report: ComprehensiveReport): string {
  const units = getProfileUnits();
  const rows: string[] = [tsvRow(['Секция', 'Метрика', 'Ед.', 'Начало', 'Текущее', 'Δ', 'Δ%', 'Статус'])];
  report.sections.forEach((s) => {
    s.metrics.forEach((rawMetric) => {
      const m = displayReportMetric(rawMetric, units);
      rows.push(
        tsvRow([
          s.title,
          m.label,
          m.unit || '',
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
    rows.push(escapeTsvField('Курс ААС'));
    rows.push(tsvRow(['Вещество', 'Класс', 'Доза', 'Путь', 'Кратность', 'Недели']));
    report.support.course.substances.forEach((s) => {
      rows.push(
        tsvRow([
          s.name,
          s.className || '',
          s.doseDisplay,
          s.route === 'inject' ? 'Инъекция' : 'Орально',
          s.frequency,
          `${s.startWeek}-${s.endWeek}`,
        ]),
      );
    });
  }
  if (report.support.supplements.length > 0) {
    rows.push('');
    rows.push(escapeTsvField('БАДы'));
    rows.push(tsvRow(['ID', 'Название', 'Доза', 'Ед.', 'Источник']));
    report.support.supplements.forEach((s) => {
      rows.push(tsvRow([s.id, s.name, s.doseMg, s.unit, s.source]));
    });
  }
  if (report.support.monitoring.length > 0) {
    rows.push('');
    rows.push(escapeTsvField('Мониторинг'));
    rows.push(tsvRow(['Маркер', 'Когда', 'Цель']));
    report.support.monitoring.forEach((m) => {
      rows.push(tsvRow([m.marker, m.when, m.targetRange || '']));
    });
  }
  if (report.recommendations.length > 0) {
    rows.push('');
    rows.push(escapeTsvField('Рекомендации'));
    rows.push(tsvRow(['Приоритет', 'Секция', 'Текст']));
    report.recommendations.forEach((r) => {
      rows.push(tsvRow([r.priority, r.section, r.text ? convertKgText(r.text, units) : r.text]));
    });
  }
  for (const block of collectSafetyBlocks(report)) {
    rows.push('');
    rows.push(escapeTsvField(block.title));
    if (block.header) rows.push(tsvRow(block.header));
    for (const row of block.rows) rows.push(tsvRow(row));
  }
  const notesRaw = typeof report.userNotes === 'string' ? report.userNotes : '';
  const notes = notesRaw ? convertKgText(notesRaw, units) : '';
  if (notesRaw.trim()) {
    rows.push('');
    rows.push(escapeTsvField('Дополнительные сведения'));
    rows.push(tsvRow(['Заметки']));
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
export function buildReportCSV(report: ComprehensiveReport): string {
  const units = getProfileUnits();
  const rows: string[] = [csvRow(['Секция', 'Метрика', 'Ед.', 'Начало', 'Текущее', 'Δ', 'Δ%', 'Статус'])];
  report.sections.forEach((s) => {
    s.metrics.forEach((rawMetric) => {
      const m = displayReportMetric(rawMetric, units);
      rows.push(
        csvRow([
          s.title,
          m.label,
          m.unit || '',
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
    rows.push(csvRow(['Курс ААС']));
    rows.push(csvRow(['Вещество', 'Класс', 'Доза', 'Путь', 'Кратность', 'Недели']));
    courseSubstances.forEach((s) => {
      rows.push(
        csvRow([
          s.name,
          s.className || '',
          s.doseDisplay,
          s.route === 'inject' ? 'Инъекция' : 'Орально',
          s.frequency,
          `${s.startWeek}-${s.endWeek}`,
        ]),
      );
    });
  }
  const supplements = Array.isArray(report.support?.supplements) ? report.support.supplements : [];
  if (supplements.length > 0) {
    rows.push('');
    rows.push(csvRow(['БАДы']));
    rows.push(csvRow(['ID', 'Название', 'Доза', 'Ед.', 'Источник']));
    supplements.forEach((s) => {
      rows.push(csvRow([s.id, s.name, s.doseMg, s.unit, s.source]));
    });
  }
  const monitoring = Array.isArray(report.support?.monitoring) ? report.support.monitoring : [];
  if (monitoring.length > 0) {
    rows.push('');
    rows.push(csvRow(['Мониторинг']));
    rows.push(csvRow(['Маркер', 'Когда', 'Цель']));
    monitoring.forEach((m) => {
      rows.push(csvRow([m.marker, m.when, m.targetRange || '']));
    });
  }
  if (Array.isArray(report.recommendations) && report.recommendations.length > 0) {
    rows.push('');
    rows.push(csvRow(['Рекомендации']));
    rows.push(csvRow(['Приоритет', 'Секция', 'Текст']));
    report.recommendations.forEach((r) => {
      rows.push(csvRow([r.priority, r.section, r.text ? convertKgText(r.text, units) : r.text]));
    });
  }
  for (const block of collectSafetyBlocks(report)) {
    rows.push('');
    rows.push(csvRow([block.title]));
    if (block.header) rows.push(csvRow(block.header));
    for (const row of block.rows) rows.push(csvRow(row));
  }
  const notesRaw = typeof report.userNotes === 'string' ? report.userNotes : '';
  const notes = notesRaw ? convertKgText(notesRaw, units) : '';
  if (notesRaw.trim()) {
    rows.push('');
    rows.push(csvRow(['Дополнительные сведения']));
    rows.push(csvRow(['Заметки']));
    rows.push(csvRow([notes]));
  }
  return '\uFEFF' + rows.join('\r\n');
}

function formatVal(v: number | string | null | undefined): string {
  if (v === undefined || v === null) return '—';
  if (typeof v === 'number') return v % 1 === 0 ? String(v) : v.toFixed(1);
  return String(v);
}
