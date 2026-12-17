import React, { useState, useEffect, useCallback, useRef } from 'react';
import { generateComprehensiveReport } from '../../engines/comprehensive-report.engine';
import { generateComprehensiveReportHTML } from '../../engines/comprehensive-report-html';
import { ReportSparkline } from '../../ui/components/ReportSparkline';
import { MetricCard } from '../../ui/components/MetricCard';
import type { ComprehensiveReport, ProgressPhoto, ReportMetric } from '../../engines/comprehensive-report.engine';
import { colors, glassCard, inputStyle } from '../screens/ProfileScreen_v2/ui';
import { localIsoDate } from '../../core/local-date';
import { copyOrShareText, printHtmlApk, shareOutcomeLabel, type ApkShareOutcome } from '../../core/apk-share';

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
function buildReportArchiveSnapshot(
  report: ComprehensiveReport,
  fallbackType: 'weekly' | 'monthly',
): ReportArchiveSnapshot {
  const meta = report.meta;
  const type = meta?.type || fallbackType;
  const periodLabel = type === 'weekly' ? 'Неделя 7д' : 'Месяц 30д';
  const dateFrom = meta?.dateFrom || '';
  const dateTo = meta?.dateTo || '';
  const period = dateFrom || dateTo ? `${periodLabel} · ${dateFrom} — ${dateTo}` : periodLabel;
  const title = 'Комплексный отчёт';
  const lines: string[] = [title, period];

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

  const sections = Array.isArray(report.sections) ? report.sections : [];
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

  const support = report.support;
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

  const recommendations = Array.isArray(report.recommendations) ? report.recommendations : [];
  if (recommendations.length) {
    lines.push('', `📋 Рекомендации для врача (${recommendations.length})`);
    for (const r of recommendations) {
      lines.push(`[${String(r.priority || '').toUpperCase()}] (${r.section || '—'}) ${r.text || ''}`.trim());
    }
  }

  const notes = typeof report.userNotes === 'string' ? report.userNotes.trim() : '';
  lines.push('', '📝 Дополнительные сведения', notes || '—');

  let text = lines.join('\n');
  let truncated = false;
  if (text.length > REPORT_SNAPSHOT_MAX_CHARS) {
    const suffix = '\n… (сокращено)';
    text = text.slice(0, REPORT_SNAPSHOT_MAX_CHARS - suffix.length) + suffix;
    truncated = true;
  }
  return truncated ? { title, period, text, truncated: true } : { title, period, text };
}

type ArchiveSaveOutcome = 'saved' | 'saved_without_snapshot' | 'failed';

function archiveSaveStatusLabel(outcome: ArchiveSaveOutcome): string {
  if (outcome === 'saved') return '💾 Отчёт сохранён в архив';
  if (outcome === 'saved_without_snapshot') return '💾 Отчёт сохранён в архив (без снимка — не хватило места)';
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
): ArchiveSaveOutcome {
  try {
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
      dateFrom: meta?.dateFrom,
      dateTo: meta?.dateTo,
      sections: Array.isArray(report.sections) ? report.sections.length : 0,
      recommendations: Array.isArray(report.recommendations) ? report.recommendations.length : 0,
    };
    const persist = (entry: Record<string, unknown>): void => {
      const next = [entry, ...prev.filter((x) => x.id !== id)].slice(0, PROFILE_REPORTS_MAX);
      localStorage.setItem(PROFILE_REPORTS_KEY, JSON.stringify(next));
    };
    try {
      const snapshot = buildReportArchiveSnapshot(report, fallbackType);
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

function printStatusLabel(outcome: ApkShareOutcome): string {
  if (outcome === 'saved') return '🖨 HTML готов к печати: PDF сохраните через диалог печати';
  if (outcome === 'shared') return '📤 HTML отправлен';
  if (outcome === 'copied') return '📋 HTML/текст скопирован';
  return '⚠ Не удалось открыть печать или сохранить HTML';
}

export const ReportsScreen: React.FC = () => {
  const [type, setType] = useState<'weekly' | 'monthly'>('weekly');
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
  const [ioStatus, setIoStatus] = useState<string | null>(null);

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
    setIoStatus(null);
    const timer = setTimeout(async () => {
      try {
        const r = await generateComprehensiveReport({ type });
        if (cancelled) return;
        // Заметки пользователя не затираем: берём введённые/сохранённые, а из
        // движка — только если у нас ничего нет. Снимок архива пишем уже с ними.
        const notesNow = (userNotesRef.current || '').trim() ? userNotesRef.current : r.userNotes || '';
        const reportWithNotes = { ...r, userNotes: notesNow };
        const saveOutcome = saveComprehensiveReportToArchive(reportWithNotes, type);
        setReport(reportWithNotes);
        if (notesNow !== userNotesRef.current) {
          userNotesRef.current = notesNow;
          setUserNotes(notesNow);
        }
        // Сохранённые фото прогресса не затираем пустым ответом движка.
        if (Array.isArray(r.photos) && r.photos.length > 0) setPhotos(r.photos);
        setIoStatus(archiveSaveStatusLabel(saveOutcome));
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
        saveComprehensiveReportToArchive({ ...base, userNotes }, type);
      } catch {
        /* архив — необязательный слой */
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [userNotes, type]);

  const handlePrint = useCallback(() => {
    if (!report) return;
    // Печатаем с актуальными заметками и загруженными фото текущей сессии,
    // а не только с тем, что движок вернул при генерации.
    const html = generateComprehensiveReportHTML({ ...report, userNotes, photos });
    const filename = `health-report-${type}-${localIsoDate()}.html`;
    void printHtmlApk(html, filename, buildReportTSV(report))
      .then((outcome) => setIoStatus(printStatusLabel(outcome)))
      .catch(() => setIoStatus(printStatusLabel('failed')));
  }, [report, userNotes, photos, type]);

  const handleCopyTSV = useCallback(() => {
    if (!report) return;
    const tsv = buildReportTSV(report);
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
  }, [report, type]);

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

  const periodLabel = type === 'weekly' ? 'Неделя 7д' : 'Месяц 30д';
  const copyLabel =
    copyOutcome === null
      ? '📋 Копировать TSV (Excel)'
      : copyOutcome === 'copied'
        ? '✓ Скопировано'
        : copyOutcome === 'shared'
          ? '✓ Отправлено'
          : shareOutcomeLabel(copyOutcome);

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
            До 4 фото; перед сохранением сжимаются (длинная сторона до 1600px), чтобы не переполнить память устройства.
          </div>
        </div>

        {report.sections.map((section) => (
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
          {report.support.course.isActive && (
            <div style={{ fontSize: 11, color: colors.textMuted, marginBottom: 8 }}>
              Старт: {report.support.course.startDate} | Неделя {report.support.course.weekCurrent} из{' '}
              {report.support.course.weekTotal} | Фаза: {report.support.course.phase}
            </div>
          )}
          {report.support.course.substances.length > 0 && (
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
                  {report.support.course.substances.map((s, i) => (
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

          {report.support.supplements.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: colors.text }}>
                💊 БАДы ({report.support.supplements.length})
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {report.support.supplements.slice(0, 10).map((s, i) => (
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
              {report.support.monitoring.map((m, i) => (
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
            <b>Нагрузка:</b> {report.support.pillBurden.totalSubstances} веществ, ~
            {report.support.pillBurden.pillsPerDay} таб/день
            {report.support.pillBurden.feasibility !== 'Низкая' && (
              <span>
                {' '}
                | <b>{report.support.pillBurden.feasibility}</b>
              </span>
            )}
          </div>
        </div>

        {report.recommendations.length > 0 && (
          <div style={{ ...glassCard, marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: colors.text }}>
              📋 Рекомендации для врача ({report.recommendations.length})
            </div>
            {report.recommendations.map((r, i) => (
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
          Сформировано автоматически | {new Date().toLocaleString('ru-RU')} | Health Engine TZ v2 | Для передачи
          курирующему врачу
        </div>
      </div>
    </div>
  );
};

/** Экранирование поля TSV: табы/переводы строк/кавычки оборачиваются в кавычки, `"` удваивается. */
function escapeTsvField(value: string | number | null | undefined): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[\t\r\n"]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function tsvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeTsvField).join('\t');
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
  return rows.join('\n');
}

function formatVal(v: number | string | null | undefined): string {
  if (v === undefined || v === null) return '—';
  if (typeof v === 'number') return v % 1 === 0 ? String(v) : v.toFixed(1);
  return String(v);
}
