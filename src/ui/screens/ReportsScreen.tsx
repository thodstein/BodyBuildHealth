import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { generateComprehensiveReport } from '../../engines/comprehensive-report.engine';
import { generateComprehensiveReportHTML } from '../../engines/comprehensive-report-html';
import { ReportSparkline } from '../../ui/components/ReportSparkline';
import { MetricCard } from '../../ui/components/MetricCard';
import type { ComprehensiveReport, ProgressPhoto, ReportMetric } from '../../engines/comprehensive-report.engine';
import { colors, glassCard, inputStyle } from '../screens/ProfileScreen_v2/ui';
import { localIsoDate } from '../../core/local-date';
import {
  copyOrShareText,
  printHtmlApk,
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

const STORAGE_KEY = 'he_comprehensive_report_notes';
const PHOTOS_KEY = 'he_progress_photos';
const PROFILE_REPORTS_KEY = 'he_profile_reports';
const PROFILE_REPORTS_MAX = 20;
const REPORT_SNAPSHOT_MAX_CHARS = 60_000;
const PROGRESS_PHOTOS_MAX = 4;
const PROGRESS_PHOTO_MAX_FILE_BYTES = 12 * 1024 * 1024;
const PROGRESS_PHOTO_MAX_DATA_URL_CHARS = 3_500_000;
const PROGRESS_PHOTO_STORE_ERROR = '⚠ Не удалось сохранить фото: недостаточно места в хранилище';

/** Компактный текстовый снимок отчёта для просмотра из «Архива отчётов» профиля. */
export interface ReportArchiveSnapshot {
  title?: string;
  period?: string;
  /** Шаблон, которым собран снимок (Отчёты 2.0); у старых записей отсутствует. */
  template?: ReportTemplate;
  text: string;
  truncated?: boolean;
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

/** Собрать текстовый снимок отчёта (без base64-фото) с ограничением размера для localStorage. */
export function buildReportArchiveSnapshot(
  report: ComprehensiveReport,
  fallbackType: 'weekly' | 'monthly',
  template: ReportTemplate = 'full',
): ReportArchiveSnapshot {
  const t = isReportTemplate(template) ? template : 'full';
  const templated = applyReportTemplate(report, t);
  const meta = templated.meta;
  const type = meta?.type || fallbackType;
  const periodLabel = type === 'weekly' ? 'Неделя 7д' : 'Месяц 30д';
  const dateFrom = meta?.dateFrom || '';
  const dateTo = meta?.dateTo || '';
  const period = dateFrom || dateTo ? `${periodLabel} · ${dateFrom} — ${dateTo}` : periodLabel;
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
    for (const m of metrics) {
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
      const bits = [`${w.week}: вес ${formatVal(w.kg)} кг`];
      const hrv = trends.hrvWeekly?.[i]?.avg;
      const volume = trends.volumeWeekly?.[i]?.tonnes;
      const risk = trends.riskWeekly?.[i]?.score;
      if (hrv !== undefined && hrv !== null) bits.push(`HRV ${Math.round(hrv)} мс`);
      if (volume !== undefined && volume !== null) bits.push(`объём ${volume.toFixed(1)} т`);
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
      lines.push(`[${String(r.priority || '').toUpperCase()}] (${r.section || '—'}) ${r.text || ''}`.trim());
    }
  }

  const notes = typeof templated.userNotes === 'string' ? templated.userNotes.trim() : '';
  lines.push('', '📝 Дополнительные сведения', notes || '—');

  let text = lines.join('\n');
  let truncated = false;
  if (text.length > REPORT_SNAPSHOT_MAX_CHARS) {
    const suffix = '\n… (сокращено)';
    text = text.slice(0, REPORT_SNAPSHOT_MAX_CHARS - suffix.length) + suffix;
    truncated = true;
  }
  return truncated ? { title, period, template: t, text, truncated: true } : { title, period, template: t, text };
}

type ArchiveSaveOutcome = 'saved' | 'saved_without_snapshot' | 'failed';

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
function saveComprehensiveReportToArchive(
  report: ComprehensiveReport,
  fallbackType: 'weekly' | 'monthly',
  template: ReportTemplate = 'full',
): ArchiveSaveOutcome {
  try {
    const t = isReportTemplate(template) ? template : 'full';
    const templated = applyReportTemplate(report, t);
    const meta = report.meta;
    const reportType = meta?.type || fallbackType;
    const date = meta?.dateTo || localIsoDate();
    const generatedAt = meta?.generatedAt || new Date().toISOString();
    const parsedTs = Date.parse(generatedAt);
    const id = `comprehensive-${reportType}-${meta?.dateFrom || ''}-${date}`;
    const prev = readProfileReportEntries();
    const baseEntry: Record<string, unknown> = {
      id,
      date,
      generatedAt,
      timestamp: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
      type: reportType,
      template: t,
      dateFrom: meta?.dateFrom,
      dateTo: meta?.dateTo,
      sections: Array.isArray(templated.sections) ? templated.sections.length : 0,
      recommendations: Array.isArray(templated.recommendations) ? templated.recommendations.length : 0,
    };
    const persist = (entry: Record<string, unknown>): void => {
      const next = [entry, ...prev.filter((x) => x.id !== id)].slice(0, PROFILE_REPORTS_MAX);
      localStorage.setItem(PROFILE_REPORTS_KEY, JSON.stringify(next));
    };
    try {
      const snapshot = buildReportArchiveSnapshot(report, fallbackType, t);
      persist({ ...baseEntry, title: snapshot.title, period: snapshot.period, snapshot });
      return 'saved';
    } catch {
      // Снимок мог не влезть в квоту localStorage — сохраняем хотя бы метаданные.
    }
    try {
      persist(baseEntry);
      return 'saved_without_snapshot';
    } catch {
      return 'failed';
    }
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

function readStoredProgressPhotos(): ProgressPhoto[] {
  try {
    const raw = localStorage.getItem(PHOTOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ProgressPhoto =>
          !!item && typeof item === 'object' && typeof (item as ProgressPhoto).dataUrl === 'string',
      )
      .slice(-PROGRESS_PHOTOS_MAX);
  } catch {
    return [];
  }
}

/** Сжать фото перед записью в localStorage; при недоступности canvas/ошибке — честный фолбэк на оригинал. */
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

export const ReportsScreen: React.FC = () => {
  const [type, setType] = useState<'weekly' | 'monthly'>('weekly');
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
  const [photos, setPhotos] = useState<ProgressPhoto[]>(() => readStoredProgressPhotos());
  const photosRef = useRef<ProgressPhoto[]>(photos);
  const reportRef = useRef<ComprehensiveReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copyOutcome, setCopyOutcome] = useState<ApkShareOutcome | null>(null);
  const [csvOutcome, setCsvOutcome] = useState<ApkShareOutcome | null>(null);
  const [ioStatus, setIoStatus] = useState<string | null>(null);
  const prevTemplateRef = useRef<ReportTemplate>(template);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => {
    reportRef.current = report;
  }, [report]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setGenerationError(null);
    setCopyOutcome(null);
    setCsvOutcome(null);
    setIoStatus(null);
    const timer = setTimeout(async () => {
      try {
        const r = await generateComprehensiveReport({ type });
        if (cancelled) return;
        // Заметки пользователя не затираем: берём введённые/сохранённые, а из
        // движка — только если у нас ничего нет. Снимок архива пишем уже с ними.
        const notesNow = (userNotesRef.current || '').trim() ? userNotesRef.current : r.userNotes || '';
        const reportWithNotes = { ...r, userNotes: notesNow };
        const saveOutcome = saveComprehensiveReportToArchive(reportWithNotes, type, templateRef.current);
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
  }, [type, attempt]);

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
    const html = generateComprehensiveReportHTML(templateReport);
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

  const persistPhotos = useCallback((next: ProgressPhoto[]): boolean => {
    try {
      localStorage.setItem(PHOTOS_KEY, JSON.stringify(next));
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
            const dataUrl = await compressProgressPhoto(raw);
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
            tooLarge > 0 && unreadable === 0
              ? 'файл слишком большой'
              : unreadable > 0 && tooLarge === 0
                ? 'файл не читается'
                : 'файлы слишком большие или не читаются';
          setIoStatus(`⚠ Фото не загружены: ${reason}`);
          return;
        }
        // Функциональное обновление от актуального списка: onload-и больше не
        // перетирают друг друга замыканием на устаревший `photos`.
        const droppedOld = Math.max(0, photosRef.current.length + newPhotos.length - PROGRESS_PHOTOS_MAX);
        const updated = [...photosRef.current, ...newPhotos].slice(-PROGRESS_PHOTOS_MAX);
        const saved = persistPhotos(updated);
        if (saved) {
          const notes: string[] = [];
          if (overflowCount > 0) {
            notes.push(`выбрано больше ${PROGRESS_PHOTOS_MAX} фото — взяты первые ${PROGRESS_PHOTOS_MAX}`);
          }
          if (droppedOld > 0) notes.push(`вытеснено старых фото: ${droppedOld}`);
          if (tooLarge > 0) notes.push(`пропущено слишком больших: ${tooLarge}`);
          if (unreadable > 0) notes.push(`не прочитано: ${unreadable}`);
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
      persistPhotos(updated);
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
            color: '#000',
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

  const activeReport = templateReport ?? report;
  const periodLabel = type === 'weekly' ? 'Неделя 7д' : 'Месяц 30д';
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
          <button
            type="button"
            aria-pressed={type === 'weekly'}
            onClick={() => setType('weekly')}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background: type === 'weekly' ? colors.primary : 'rgba(255,255,255,0.08)',
              color: type === 'weekly' ? '#000' : '#fff',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            7д
          </button>
          <button
            type="button"
            aria-pressed={type === 'monthly'}
            onClick={() => setType('monthly')}
            style={{
              padding: '6px 12px',
              minHeight: 44,
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              background: type === 'monthly' ? colors.primary : 'rgba(255,255,255,0.08)',
              color: type === 'monthly' ? '#000' : '#fff',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            30д
          </button>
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
                  color: template === t.id ? '#000' : '#fff',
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
              color: copyOutcome === 'failed' ? '#fff' : '#000',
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
          {report.meta.sex === 'male' ? '♂' : report.meta.sex === 'female' ? '♀' : '—'} |<b> {periodLabel}</b> |{' '}
          {report.meta.dateFrom} — {report.meta.dateTo}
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
                  <div style={{ fontSize: 9, color: colors.textMuted, marginTop: 2 }}>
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
              До 4 фото; перед сохранением сжимаются (длинная сторона до 1600px), чтобы не переполнить память
              устройства.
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
  const rows: string[] = [tsvRow(['Секция', 'Метрика', 'Ед.', 'Начало', 'Текущее', 'Δ', 'Δ%', 'Статус'])];
  report.sections.forEach((s) => {
    s.metrics.forEach((m) => {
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
      rows.push(tsvRow([r.priority, r.section, r.text]));
    });
  }
  for (const block of collectSafetyBlocks(report)) {
    rows.push('');
    rows.push(escapeTsvField(block.title));
    if (block.header) rows.push(tsvRow(block.header));
    for (const row of block.rows) rows.push(tsvRow(row));
  }
  const notes = typeof report.userNotes === 'string' ? report.userNotes : '';
  if (notes.trim()) {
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
  const rows: string[] = [csvRow(['Секция', 'Метрика', 'Ед.', 'Начало', 'Текущее', 'Δ', 'Δ%', 'Статус'])];
  report.sections.forEach((s) => {
    s.metrics.forEach((m) => {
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
      rows.push(csvRow([r.priority, r.section, r.text]));
    });
  }
  for (const block of collectSafetyBlocks(report)) {
    rows.push('');
    rows.push(csvRow([block.title]));
    if (block.header) rows.push(csvRow(block.header));
    for (const row of block.rows) rows.push(csvRow(row));
  }
  const notes = typeof report.userNotes === 'string' ? report.userNotes : '';
  if (notes.trim()) {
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
