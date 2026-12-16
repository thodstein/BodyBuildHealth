/**
 * ProfileReportsTab — вкладка «📊 Отчёты» Профиля (открывается из hero-карточки «Отчёты»).
 * Подвкладки:
 *  - «Комплексный отчёт» — сводный отчёт для врача/тренера (ReportsScreen).
 *  - «Отчёты по блокам» — быстрые переходы к страницам отчётов модулей приложения
 *    (открывают ИМЕННО страницы отчётов с кнопками генерации, а не главные страницы блоков).
 *  - «Архив отчётов» — сохранённые отчёты всех блоков из localStorage.
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { colors } from './ui';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import { ReportsScreen, type ReportArchiveSnapshot } from '../ReportsScreen';
import { useAndroidBackHandler } from '../../../core/use-android-back';

/* ── Источники отчётов блоков (единый список для подвкладок) ── */

export interface ReportSource {
  current: string;
  label: string;
  icon: NativeIconName;
  target: string;
  archiveKeys: string[];
  color: string;
  desc: string;
}

export const REPORT_SOURCES: ReportSource[] = [
  {
    current: 'he_training_report_current',
    label: 'Тренер-отчёт',
    icon: 'dumbbell',
    target: 'training-analytics',
    archiveKeys: ['he_training_reports'],
    color: colors.blue,
    desc: 'Анализ силы, прогрессии, объёма, восстановления',
  },
  {
    current: 'he_nutrition_report_current_ui',
    label: 'Отчёт по питанию',
    icon: 'leaf',
    target: 'nutrition-reports',
    archiveKeys: ['he_nutrition_report_archive', 'he_nutrition_report_current'],
    color: colors.green,
    desc: 'КБЖУ за день/неделю/месяц, микронутриенты',
  },
  {
    current: 'he_labs_report_current',
    label: 'Врач-отчёт',
    icon: 'cross',
    target: 'labs-reports',
    archiveKeys: ['he_lab_reports'],
    color: colors.danger,
    desc: 'Анализы: отклонения, динамика по фазам',
  },
  {
    current: 'he_support_reports',
    label: 'Отчёт поддержки',
    icon: 'shield',
    target: 'support-reports',
    archiveKeys: ['he_support_reports_archive', 'he_support_reports'],
    color: colors.purple,
    desc: 'Стек, фазы, перекрёстные риски, совместимость',
  },
  {
    current: 'he_pharma_report_current',
    label: 'Фарма-отчёт',
    icon: 'pill',
    target: 'pharma-reports',
    archiveKeys: ['he_pharma_reports'],
    color: colors.warning,
    desc: 'Оценка курса: баланс, безопасность, длительность',
  },
  {
    current: 'he_risk_report_current',
    label: 'Отчёт по рискам',
    icon: 'alertTriangle',
    target: 'risk-reports',
    archiveKeys: ['he_risk_reports'],
    color: '#f97316',
    desc: 'Риск по системам органов, динамика',
  },
  {
    current: 'he_profile_reports',
    label: 'Комплексный отчёт',
    icon: 'chart',
    target: 'custom-report',
    archiveKeys: ['he_profile_reports'],
    color: colors.orange,
    desc: 'Сводный отчёт по разделам профиля',
  },
];

export interface StoredReport {
  date?: string;
  generatedAt?: string;
  timestamp?: number;
  [key: string]: unknown;
}

/** Достать компактный снимок отчёта из записи архива (опционально, старые записи без него). */
export function readReportSnapshot(rep: StoredReport): ReportArchiveSnapshot | null {
  const raw = rep.snapshot;
  if (!raw) return null;
  if (typeof raw === 'string') {
    const text = raw.trim();
    return text ? { text: raw } : null;
  }
  if (typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const text = typeof obj.text === 'string' ? obj.text : typeof obj.content === 'string' ? obj.content : '';
  if (!text.trim()) return null;
  return {
    title: typeof obj.title === 'string' ? obj.title : undefined,
    period: typeof obj.period === 'string' ? obj.period : undefined,
    text,
    truncated: obj.truncated === true,
  };
}

/**
 * Календарная дата записи отчёта (YYYY-MM-DD): date → generatedAt → timestamp.
 * Архивы разных модулей хранят дату в разных полях; без fallback строка
 * «Архивный отчёт» показывалась даже у свежих записей.
 */
export function reportDateIso(rep: StoredReport): string {
  const candidates: unknown[] = [rep.date, rep.generatedAt, rep.timestamp];
  for (const raw of candidates) {
    if (raw === undefined || raw === null) continue;
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) continue;
      const d = new Date(raw);
      if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
      continue;
    }
    if (typeof raw !== 'string') continue;
    const s = raw.trim();
    if (!s) continue;
    const iso = /^(\d{4}-\d{2}-\d{2})/.exec(s);
    if (iso) return iso[1];
    const d = /^\d{10,}$/.test(s) ? new Date(Number(s)) : new Date(s);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return '';
}

function formatReportDate(rep: StoredReport): string {
  const iso = reportDateIso(rep);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  return '';
}

/** Идентичность записи для дедупликации одного и того же отчёта из разных ключей. */
function reportEntryIdentity(rep: StoredReport): string {
  const id = rep.id;
  if ((typeof id === 'string' && id) || (typeof id === 'number' && Number.isFinite(id))) return `id:${id}`;
  const ts = rep.timestamp;
  if (typeof ts === 'number' && Number.isFinite(ts)) return `ts:${ts}`;
  if (typeof ts === 'string' && ts) return `ts:${ts}`;
  const gen = rep.generatedAt;
  if (typeof gen === 'string' && gen) return `gen:${gen}`;
  try {
    return `json:${JSON.stringify(rep)}`;
  } catch {
    return '';
  }
}

/** Собрать ВСЕ сохранённые отчёты источника (текущий + архив), новые сверху. */
export function readReportEntries(src: ReportSource): StoredReport[] {
  const list: StoredReport[] = [];
  const seenKeys = new Set<string>();
  const seenEntries = new Set<string>();
  const push = (raw: string | null) => {
    try {
      const parsed = raw ? JSON.parse(raw) : null;
      const arr = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as StoredReport;
        const identity = reportEntryIdentity(entry);
        if (identity) {
          if (seenEntries.has(identity)) continue;
          seenEntries.add(identity);
        }
        list.push(entry);
      }
    } catch {}
  };
  for (const key of [src.current, ...src.archiveKeys]) {
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    push(localStorage.getItem(key));
  }
  list.sort((a, b) => reportDateIso(b).localeCompare(reportDateIso(a)));
  return list;
}

function removeEntryFromRaw(raw: string | null, identity: string): { changed: boolean; next: string | null } {
  if (!raw) return { changed: false, next: null };
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const filtered = parsed.filter((item) => {
        if (!item || typeof item !== 'object') return true;
        return reportEntryIdentity(item as StoredReport) !== identity;
      });
      if (filtered.length === parsed.length) return { changed: false, next: raw };
      return { changed: true, next: filtered.length ? JSON.stringify(filtered) : null };
    }
    if (parsed && typeof parsed === 'object' && reportEntryIdentity(parsed as StoredReport) === identity) {
      return { changed: true, next: null };
    }
    return { changed: false, next: raw };
  } catch {
    return { changed: false, next: raw };
  }
}

/** Удалить конкретную запись отчёта из всех ключей её источника. */
export function deleteReportEntry(src: ReportSource, rep: StoredReport): boolean {
  const identity = reportEntryIdentity(rep);
  if (!identity) return false;
  const keys = Array.from(new Set([src.current, ...src.archiveKeys].filter(Boolean)));
  let removed = false;
  let failed = false;
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      const result = removeEntryFromRaw(raw, identity);
      if (!result.changed) continue;
      if (result.next === null) localStorage.removeItem(key);
      else localStorage.setItem(key, result.next);
      // Успех фиксируем только после фактической записи и проверки чтением:
      // если второй ключ (архив) не записался, отчёт остался — возвращаем false.
      if (removeEntryFromRaw(localStorage.getItem(key), identity).changed) {
        failed = true;
        continue;
      }
      removed = true;
    } catch {
      // Повреждённый/недоступный ключ: считаем удаление неполным, но чистим остальные.
      failed = true;
    }
  }
  return removed && !failed;
}

/**
 * Очистить архив отчётов всех блоков (все ключи источников REPORT_SOURCES).
 * Возвращает true, только если не осталось ни одного ключа с данными.
 */
export function clearReportArchive(): boolean {
  const keys = new Set<string>();
  for (const src of REPORT_SOURCES) {
    if (src.current) keys.add(src.current);
    for (const key of src.archiveKeys) {
      if (key) keys.add(key);
    }
  }
  let ok = true;
  for (const key of keys) {
    try {
      localStorage.removeItem(key);
      if (localStorage.getItem(key) !== null) ok = false;
    } catch {
      ok = false;
    }
  }
  return ok;
}

export type ReportsView = 'comprehensive' | 'blocks' | 'archive';

const VIEW_TABS: { id: ReportsView; label: string; icon: NativeIconName; color: string }[] = [
  { id: 'comprehensive', label: 'Комплексный отчёт', icon: 'chart', color: colors.blue },
  { id: 'blocks', label: 'Отчёты по блокам', icon: 'grid', color: colors.teal },
  { id: 'archive', label: 'Архив отчётов', icon: 'inbox', color: colors.orange },
];

export const ProfileReportsTab: React.FC<{
  onNavigate?: (screen: string) => void;
  initialView?: ReportsView;
}> = ({ onNavigate, initialView }) => {
  const [view, setView] = useState<ReportsView>(initialView || 'comprehensive');
  const [archiveVersion, setArchiveVersion] = useState(0);
  const [preview, setPreview] = useState<{
    src: ReportSource;
    rep: StoredReport;
    key: string;
    snapshot: ReportArchiveSnapshot;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [archiveMessage, setArchiveMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialView) setView(initialView);
  }, [initialView]);

  useEffect(() => {
    setConfirmClear(false);
  }, [view]);

  const closePreview = useCallback(() => {
    setPreview(null);
    setConfirmDelete(false);
  }, []);

  useAndroidBackHandler(!!preview, closePreview);

  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePreview();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview, closePreview]);

  const archiveEntries = useMemo(
    () =>
      view === 'archive'
        ? REPORT_SOURCES.flatMap((src) =>
            readReportEntries(src).map((rep, i) => ({ src, rep, key: `${src.target}-${i}` })),
          ).sort((a, b) => reportDateIso(b.rep).localeCompare(reportDateIso(a.rep)))
        : [],
    [view, archiveVersion],
  );

  const openArchiveEntry = useCallback(
    (entry: { src: ReportSource; rep: StoredReport; key: string }) => {
      const snapshot = readReportSnapshot(entry.rep);
      if (!snapshot) {
        onNavigate?.(entry.src.target);
        return;
      }
      setArchiveMessage(null);
      setConfirmDelete(false);
      setPreview({ ...entry, snapshot });
    },
    [onNavigate],
  );

  const handleDeletePreview = useCallback(() => {
    if (!preview) return;
    const removed = deleteReportEntry(preview.src, preview.rep);
    closePreview();
    setArchiveVersion((v) => v + 1);
    setArchiveMessage(removed ? 'Отчёт удалён из архива' : 'Не удалось удалить отчёт из архива');
  }, [preview, closePreview]);

  const handleClearArchive = useCallback(() => {
    const ok = clearReportArchive();
    setConfirmClear(false);
    setArchiveVersion((v) => v + 1);
    setArchiveMessage(ok ? 'Архив отчётов очищен' : 'Не удалось очистить архив отчётов');
  }, []);

  return (
    <div className="profile-reports pf-reports" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        className="profile-reports-tabs pf-rep-tabs"
        style={{
          display: 'flex',
          gap: 8,
          flexWrap: 'nowrap',
          overflowX: 'auto',
          scrollbarWidth: 'none',
          padding: 4,
          margin: -4,
          borderRadius: 16,
        }}
        role="tablist"
        aria-label="Разделы отчётов"
      >
        {VIEW_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setView(t.id)}
            role="tab"
            aria-selected={view === t.id}
            className="profile-reports-tab pf-rep-tab"
            data-active={view === t.id}
            style={{
              padding: '9px 16px',
              borderRadius: 999,
              cursor: 'pointer',
              fontSize: 12.5,
              fontWeight: 800,
              minHeight: 44,
              flexShrink: 0,
              whiteSpace: 'nowrap',
              border: `1px solid ${view === t.id ? colors.primary : 'rgba(255,255,255,0.10)'}`,
              background:
                view === t.id
                  ? 'linear-gradient(135deg, rgba(52,211,153,0.28), rgba(52,211,153,0.10))'
                  : 'rgba(255,255,255,0.04)',
              color: view === t.id ? '#fff' : 'rgba(255,255,255,0.65)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              boxShadow:
                view === t.id ? '0 4px 16px rgba(52,211,153,0.25), inset 0 1px 0 rgba(255,255,255,0.12)' : 'none',
            }}
          >
            <span
              aria-hidden="true"
              style={{ display: 'inline-flex', color: view === t.id ? colors.primary : 'rgba(255,255,255,0.5)' }}
            >
              <NativeIcon name={t.icon} size={13} />
            </span>
            {t.label}
          </button>
        ))}
      </div>

      {view === 'comprehensive' && (
        <div style={{ padding: '0 0 12px' }}>
          <ReportsScreen />
        </div>
      )}

      {view === 'blocks' && (
        <div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 800,
              color: '#fff',
              marginBottom: 3,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              letterSpacing: '-0.2px',
            }}
          >
            <span style={{ display: 'inline-flex', color: colors.teal }}>
              <NativeIcon name="grid" size={15} />
            </span>{' '}
            Отчёты по блокам
          </div>
          <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginBottom: 12, lineHeight: 1.5 }}>
            Переход к страницам отчётов модулей: откроется именно отчёт с кнопкой генерации, а не главная страница
            блока.
          </div>
          <div
            role="list"
            className="profile-reports-list"
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            {REPORT_SOURCES.map((src) => {
              const list = readReportEntries(src);
              const last = list[0];
              const lastDate = last ? formatReportDate(last) : '';
              return (
                <button
                  key={src.target}
                  onClick={() => onNavigate?.(src.target)}
                  className="profile-reports-item"
                  role="listitem"
                  aria-label={`Открыть ${src.label}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 13,
                    padding: '13px 14px',
                    borderRadius: 18,
                    cursor: 'pointer',
                    textAlign: 'left',
                    minHeight: 68,
                    background: `linear-gradient(135deg, ${src.color}1f, ${src.color}08)`,
                    border: `1px solid ${src.color}40`,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)',
                    color: colors.text,
                    transition: 'transform 0.15s, box-shadow 0.15s',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-1px)';
                    e.currentTarget.style.boxShadow = '0 12px 28px rgba(0,0,0,0.4)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow =
                      '0 8px 24px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)';
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      background: `linear-gradient(135deg, ${src.color}30, ${src.color}10)`,
                      border: `1px solid ${src.color}45`,
                      boxShadow: `0 4px 14px ${src.color}28, inset 0 1px 0 rgba(255,255,255,0.12)`,
                      color: '#fff',
                    }}
                  >
                    <NativeIcon name={src.icon} size={21} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff', letterSpacing: '-0.1px' }}>
                      {src.label}
                    </div>
                    <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 3, lineHeight: 1.4 }}>
                      {src.desc}
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: 'rgba(255,255,255,0.45)',
                        marginTop: 4,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {list.length === 0
                        ? 'Нет отчётов'
                        : `${list.length} ${list.length === 1 ? 'отчёт' : list.length < 5 ? 'отчёта' : 'отчётов'}${lastDate ? ` · последний ${lastDate}` : ''}`}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 11,
                      flexShrink: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: `${src.color}1a`,
                      border: `1px solid ${src.color}35`,
                      color: '#fff',
                      fontSize: 14,
                      fontWeight: 800,
                    }}
                  >
                    →
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {view === 'archive' && (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 3,
            }}
          >
            <div
              style={{
                fontSize: 14,
                fontWeight: 800,
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                letterSpacing: '-0.2px',
              }}
            >
              <span style={{ display: 'inline-flex', color: colors.orange }}>
                <NativeIcon name="inbox" size={15} />
              </span>{' '}
              Архив отчётов
            </div>
            {archiveEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setArchiveMessage(null);
                  setConfirmClear(true);
                }}
                style={{
                  minHeight: 44,
                  padding: '6px 12px',
                  borderRadius: 10,
                  background: 'rgba(239,68,68,0.12)',
                  border: '1px solid rgba(239,68,68,0.35)',
                  color: '#fca5a5',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                Очистить архив
              </button>
            )}
          </div>
          <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginBottom: 12, lineHeight: 1.5 }}>
            Сохранённые отчёты всех блоков. Отчёты со снимком открываются для просмотра; остальные ведут к странице
            отчёта своего модуля.
          </div>
          {confirmClear && (
            <div
              role="group"
              aria-label="Подтверждение очистки архива"
              style={{
                marginBottom: 12,
                padding: 12,
                borderRadius: 14,
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.25)',
              }}
            >
              <div style={{ fontSize: 12, color: '#fff', marginBottom: 10, lineHeight: 1.45 }}>
                Удалить все сохранённые отчёты из архива? Это действие нельзя отменить.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.14)',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleClearArchive}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: colors.danger,
                    border: 'none',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Очистить
                </button>
              </div>
            </div>
          )}
          {archiveMessage && (
            <div role="status" style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', marginBottom: 10 }}>
              {archiveMessage}
            </div>
          )}
          {archiveEntries.length === 0 ? (
            <div
              style={{
                color: 'rgba(255,255,255,0.6)',
                fontSize: 12.5,
                padding: 16,
                textAlign: 'center',
                borderRadius: 16,
                background: 'rgba(255,255,255,0.03)',
                border: '1px dashed rgba(255,255,255,0.14)',
              }}
            >
              📭 Архив отчётов пуст.
            </div>
          ) : (
            <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {archiveEntries.map((entry) => {
                const { src, rep, key } = entry;
                const dateLabel = formatReportDate(rep);
                const hasSnapshot = !!readReportSnapshot(rep);
                return (
                  <button
                    key={key}
                    type="button"
                    role="listitem"
                    onClick={() => openArchiveEntry(entry)}
                    aria-label={`Открыть архив: ${src.label}${dateLabel ? ` — ${dateLabel}` : ''}`}
                    className="profile-reports-item"
                    style={{
                      padding: '12px 14px',
                      borderRadius: 15,
                      textAlign: 'left',
                      cursor: 'pointer',
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.09)',
                      color: colors.text,
                      minHeight: 56,
                    }}
                  >
                    <div style={{ color: '#fff', fontWeight: 800, fontSize: 12.5 }}>{src.label}</div>
                    <div
                      style={{
                        color: 'rgba(255,255,255,0.55)',
                        fontSize: 11,
                        marginTop: 3,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {dateLabel || 'Архивный отчёт'}
                      {hasSnapshot ? ' · 📄 снимок' : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {preview && (
        <div
          className="profile-report-preview-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePreview();
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={preview.snapshot.title || preview.src.label}
            style={{
              width: '100%',
              maxWidth: 720,
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              background: '#18181b',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 18,
              boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
              padding: 16,
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: '#fff', fontWeight: 800, fontSize: 14 }}>
                  {preview.snapshot.title || preview.src.label}
                </div>
                <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 11.5, marginTop: 4 }}>
                  {[preview.snapshot.period, formatReportDate(preview.rep)].filter(Boolean).join(' · ') ||
                    preview.src.label}
                </div>
              </div>
            </div>
            <div
              style={{
                marginTop: 12,
                overflowY: 'auto',
                flex: 1,
                minHeight: 0,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 12,
                padding: 12,
              }}
            >
              <pre
                style={{
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  fontFamily: 'inherit',
                  fontSize: 11.5,
                  lineHeight: 1.55,
                  color: 'rgba(255,255,255,0.85)',
                }}
              >
                {preview.snapshot.text}
              </pre>
              {preview.snapshot.truncated && (
                <div style={{ marginTop: 8, fontSize: 10.5, color: 'rgba(255,255,255,0.5)' }}>
                  Снимок сокращён для экономии памяти устройства.
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {confirmDelete ? (
                <>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 160,
                      color: '#fca5a5',
                      fontSize: 11.5,
                      alignSelf: 'center',
                    }}
                  >
                    Удалить отчёт из архива?
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    style={{
                      minHeight: 44,
                      padding: '8px 16px',
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.14)',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={handleDeletePreview}
                    style={{
                      minHeight: 44,
                      padding: '8px 16px',
                      borderRadius: 10,
                      background: colors.danger,
                      border: 'none',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Удалить навсегда
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    style={{
                      minHeight: 44,
                      padding: '8px 16px',
                      borderRadius: 10,
                      background: 'rgba(239,68,68,0.16)',
                      border: '1px solid rgba(239,68,68,0.4)',
                      color: '#fca5a5',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Удалить
                  </button>
                  <button
                    type="button"
                    onClick={closePreview}
                    style={{
                      minHeight: 44,
                      padding: '8px 16px',
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.08)',
                      border: '1px solid rgba(255,255,255,0.14)',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Закрыть
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
