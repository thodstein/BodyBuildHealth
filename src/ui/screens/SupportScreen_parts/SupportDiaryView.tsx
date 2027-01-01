import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import './support-diary-theme.css';
import { L, LF, getLocale, pick, useLocale } from './support-diary-i18n';
import { SUPPORT_CATALOG_DATA } from '../../../data/support-catalog-data';
import { formatDoseFromMg } from '../../../data/dose-units';
import '../../../data/support-catalog-init';
import { ComplaintsTab } from './ComplaintsTab';
import { SupplementComplianceCard, SupMedTimerBadges } from './SupplementComplianceCard';
import { readDiaryMixes } from '../../../engines/training-plan-save.engine';
import { localIsoDate } from '../../../core/local-date';
import { printHtmlApk } from '../../../core/apk-share';
import { isDesktopApp, isNativeApp } from '../../../core/app-platform';
import { notifyLocal } from '../../../core/native-bridge';
import { intakeDoseUnits } from '../../../core/support-diary-units';
import { loadQuietHoursPrefs } from '../../../core/quiet-hours';
import {
  buildSupportWebPushJobs,
  clampSnoozeMinutes,
  clampWindowHours,
  dismissSupportRemindersToday,
  loadSupReminderSettings,
  loadSupReminderState,
  markSupReminderFired,
  missedSupportReminders,
  nextSupportReminderFire,
  normalizeOptionalSupReminderTime,
  normalizeSupReminderTime,
  saveSupReminderSettingsChecked,
  saveSupReminderState,
  snoozeUntil,
  supportReminderSlotItems,
  syncSupportDiaryNativeReminders,
  windowedSlots,
  type MissedSupportReminder,
  type NativeSupportScheduleResult,
  type SupportReminderChannel,
  type SupReminderSettings,
  type SupReminderState,
} from '../../../core/support-reminders';
import { registerWebPushJobProvider } from '../../../core/web-push';
import {
  analyzeDiaryInsights,
  analyzeWeekdayMisses,
  buildDiaryCsv,
  buildDiaryPrintHtml,
  calcStreak,
  calcWeekCompliance,
  computeDayProgress,
  csvCell,
  lastNDays,
  loadDiaryEntries,
  mergeDiaryImports,
  nextSupReminderDate,
  parseDiaryCsv,
  resolveNegativeId,
  supReminderCountdown,
  validateDiaryImport,
  weeklyGoal,
  type DiaryNegativeJournalLike,
  type MoodLevel,
  type SubstanceIntake,
  type TimeSlot,
} from './support-diary-logic';

export { csvCell, validateDiaryImport, nextSupReminderDate, supReminderCountdown };

const DIARY_KEY = 'he_support_diary';
const HISTORY_PAGE = 20;

// ── XSS-safe скачивание/шаринг файла: в АПК anchor-download молча не работает,
// поэтому сначала системный шит (Web Share), затем обычное скачивание.
async function shareOrDownload(blob: Blob, filename: string): Promise<boolean> {
  try {
    const nav = navigator as Navigator & {
      canShare?: (d?: { files?: File[] }) => boolean;
      share?: (d: { files: File[]; title?: string }) => Promise<void>;
    };
    const file = new File([blob], filename, { type: blob.type });
    if (nav.canShare && nav.share && nav.canShare({ files: [file] })) {
      await nav.share({ files: [file], title: filename });
      return true;
    }
  } catch {
    /* ниже обычный даунлоад */
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

// ── Локальная дата (timezone-safe) ──
function todayLocalStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ── Журнал негативного опыта: he_autocalc_state.journal.negative ──
interface NegEntry {
  substanceId: string;
  symptom: string;
  comment: string;
  /** Локальная дата YYYY-MM-DD (необязательна — старые записи её не имеют). */
  date?: string;
}

function loadNegJournal(): NegEntry[] {
  try {
    const raw = localStorage.getItem('he_autocalc_state');
    if (!raw) return [];
    const s = JSON.parse(raw);
    return Array.isArray(s?.journal?.negative) ? s.journal.negative : [];
  } catch {
    return [];
  }
}

function saveNegJournal(list: NegEntry[]) {
  try {
    const raw = localStorage.getItem('he_autocalc_state');
    const parsed = raw ? JSON.parse(raw) : {};
    const s = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    s.journal = { ...(s.journal || {}), negative: list };
    localStorage.setItem('he_autocalc_state', JSON.stringify(s));
  } catch {
    /* quota/private */
  }
}

const NEG_SYMPTOMS = [
  'Аллергия / сыпь',
  'Тошнота',
  'Головная боль',
  'Бессонница',
  'Повышение давления',
  'Расстройство ЖКТ',
  'Боль в суставах',
  'Аритмия',
  'Усталость / упадок сил',
  'Приливы / потливость',
  'Другое',
];

const TIME_SLOTS: { id: TimeSlot; label: string; icon: string }[] = [
  { id: 'morning', label: 'Утро', icon: '🌅' },
  { id: 'afternoon', label: 'День', icon: '☀️' },
  { id: 'evening', label: 'Вечер', icon: '🌆' },
  { id: 'night', label: 'Ночь', icon: '🌙' },
];

/** Дни недели выходного режима (id = Date.getDay(): 0 = Вс … 6 = Сб). */
const WEEK_DAYS: { id: number; label: string }[] = [
  { id: 1, label: 'Пн' },
  { id: 2, label: 'Вт' },
  { id: 3, label: 'Ср' },
  { id: 4, label: 'Чт' },
  { id: 5, label: 'Пт' },
  { id: 6, label: 'Сб' },
  { id: 0, label: 'Вс' },
];

const medFieldLabel: React.CSSProperties = {
  display: 'block',
  fontSize: 10,
  color: 'var(--sd-text-dim)',
  marginBottom: 3,
};

const MOOD_OPTIONS: { level: MoodLevel; icon: string; label: string }[] = [
  { level: 1, icon: '😫', label: 'Ужасно' },
  { level: 2, icon: '😔', label: 'Плохо' },
  { level: 3, icon: '😐', label: 'Нормально' },
  { level: 4, icon: '🙂', label: 'Хорошо' },
  { level: 5, icon: '😊', label: 'Отлично' },
];

const SIDE_EFFECTS = [
  'Тошнота',
  'Головная боль',
  'Головокружение',
  'Сонливость',
  'Бессонница',
  'Сухость во рту',
  'Диарея',
  'Запор',
  'Изжога',
  'Вздутие',
  'Сыпь',
  'Усталость',
];

function loadDiary(): ReturnType<typeof loadDiaryEntries> {
  try {
    return loadDiaryEntries(localStorage.getItem(DIARY_KEY));
  } catch {
    return [];
  }
}

/** Честная запись: true только если хранилище реально приняло ровно записанное. */
function saveDiary(entries: ReturnType<typeof loadDiaryEntries>): boolean {
  try {
    const raw = JSON.stringify(entries);
    localStorage.setItem(DIARY_KEY, raw);
    if (typeof localStorage.getItem === 'function') {
      const back = localStorage.getItem(DIARY_KEY);
      if (back !== null && back !== raw) throw new Error('diary write mismatch');
    }
    return true;
  } catch {
    const notify = () => {
      try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('he-support-diary-save-failed'));
        }
      } catch {
        /* ignore */
      }
    };
    // Событие отправляем после текущего рендера: saveDiary вызывается из
    // updater'ов setEntries, и синхронный setState в обработчике был бы
    // проигнорирован React как обновление во время рендера.
    try {
      if (typeof queueMicrotask === 'function') queueMicrotask(notify);
      else setTimeout(notify, 0);
    } catch {
      notify();
    }
    return false;
  }
}

function formatDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(getLocale() === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'short' });
}

function dayOfWeek(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(getLocale() === 'en' ? 'en-US' : 'ru-RU', { weekday: 'short' });
}

function dayName(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(getLocale() === 'en' ? 'en-US' : 'ru-RU', { weekday: 'long' });
}

/** SVG круглый прогресс-бар */
function CircularGauge({ pct, size = 84, stroke = 7 }: { pct: number; size?: number; stroke?: number }) {
  const safePct = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (safePct / 100) * circ;
  const color = safePct >= 80 ? 'var(--sd-accent)' : safePct >= 50 ? 'var(--sd-warn)' : 'var(--sd-danger)';
  return (
    <svg width={size} height={size} style={{ display: 'block', flexShrink: 0 }} role="img" aria-label={`${safePct}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sd-track)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeDasharray={circ}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 0.4s' }}
      />
      <text
        x="50%"
        y="50%"
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--sd-text)"
        fontSize={size * 0.23}
        fontWeight={800}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {safePct}%
      </text>
    </svg>
  );
}

// ─── Общие стили (токены --sd-* из support-design.css; dark/light/amoled) ───
const sx = {
  card: {
    background: 'var(--sd-card)',
    borderRadius: 16,
    padding: '14px 16px',
    border: '1px solid var(--sd-border-soft)',
    boxShadow: 'var(--sd-shadow)',
  } as React.CSSProperties,
  sectionTitle: {
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: 'var(--sd-text)',
    marginBottom: 10,
  } as React.CSSProperties,
  pill: (active: boolean): React.CSSProperties => ({
    padding: '10px 14px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    flexShrink: 0,
    fontFamily: 'inherit',
    minHeight: 44,
    background: active ? 'var(--sd-accent-soft)' : 'var(--sd-card)',
    color: 'var(--sd-text)',
    border: active ? '1px solid var(--sd-accent-border)' : '1px solid var(--sd-border)',
    boxShadow: active ? '0 6px 18px rgba(0, 0, 0, 0.28)' : 'none',
  }),
  input: {
    width: '100%',
    padding: '12px 14px',
    borderRadius: 12,
    border: '1px solid var(--sd-border)',
    background: 'var(--sd-input-bg)',
    color: 'var(--sd-text-strong)',
    fontSize: 13,
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    minHeight: 44,
  } as React.CSSProperties,
  accentBtn: {
    padding: '13px 16px',
    borderRadius: 12,
    border: 'none',
    cursor: 'pointer',
    background: 'var(--sd-accent-grad)',
    color: 'var(--sd-on-accent)',
    fontWeight: 800,
    fontSize: 13,
    fontFamily: 'inherit',
    width: '100%',
    minHeight: 48,
    boxShadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
  } as React.CSSProperties,
  textarea: {
    width: '100%',
    minHeight: 78,
    padding: '12px 14px',
    borderRadius: 12,
    border: '1px solid var(--sd-border)',
    background: 'var(--sd-input-bg)',
    color: 'var(--sd-text-strong)',
    fontSize: 12,
    lineHeight: 1.45,
    resize: 'vertical',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
  } as React.CSSProperties,
  smallBtn: {
    padding: '8px 14px',
    borderRadius: 12,
    border: '1px solid var(--sd-border)',
    background: 'var(--sd-card-soft)',
    color: 'var(--sd-text-soft)',
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: 12,
    fontWeight: 600,
    minHeight: 44,
  } as React.CSSProperties,
};

const overlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 300,
  display: 'flex',
  alignItems: 'flex-end',
  justifyContent: 'center',
  background: 'var(--sd-overlay)',
};
const sheetStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: 480,
  maxHeight: '88vh',
  overflowY: 'auto',
  borderRadius: '20px 20px 0 0',
  background: 'var(--sd-sheet)',
  border: '1px solid var(--sd-border-strong)',
  borderBottom: 'none',
  boxShadow: 'var(--sd-shadow)',
};
const sheetPad = { padding: '16px 16px 28px' } as React.CSSProperties;
const sheetTitle = {
  fontSize: 16,
  fontWeight: 800,
  color: 'var(--sd-text)',
  marginBottom: 12,
} as React.CSSProperties;

// ── Модалка выбора вещества из каталога ──
function AddSubstanceModal({ onPick, onClose }: { onPick: (id: string, name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [custom, setCustom] = useState('');
  const options = useMemo(
    () =>
      Object.entries(SUPPORT_CATALOG_DATA)
        .map(([id, e]) => ({
          id,
          name: (e.nameRu || e.name || id) as string,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [],
  );
  const filtered = q
    ? options.filter(
        (o) => o.name.toLowerCase().includes(q.toLowerCase()) || o.id.toLowerCase().includes(q.toLowerCase()),
      )
    : options;
  return (
    <div style={overlay} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={sheetStyle} role="dialog" aria-label={L('Добавить вещество')}>
        <div
          style={{
            height: 4,
            width: 40,
            background: 'var(--sd-border-strong)',
            borderRadius: 4,
            margin: '12px auto 0',
          }}
        />
        <div style={sheetPad}>
          <div style={sheetTitle}>{L('➕ Добавить вещество')}</div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={L('🔍 Поиск по каталогу БАД…')}
            style={{ ...sx.input, marginBottom: 8 }}
            autoFocus
          />
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={L('Своё название…')}
              style={{ ...sx.input, flex: 1 }}
            />
            <button
              type="button"
              disabled={!custom.trim()}
              onClick={() => custom.trim() && onPick(`custom_${custom.trim()}`, custom.trim())}
              style={{
                padding: '10px 16px',
                borderRadius: 12,
                border: 'none',
                cursor: custom.trim() ? 'pointer' : 'not-allowed',
                background: custom.trim() ? 'var(--sd-accent-solid)' : 'var(--sd-card-hover)',
                color: custom.trim() ? 'var(--sd-on-accent)' : 'var(--sd-text-dim)',
                fontWeight: 700,
                fontSize: 13,
                fontFamily: 'inherit',
                whiteSpace: 'nowrap',
                minWidth: 44,
                minHeight: 44,
                opacity: custom.trim() ? 1 : 0.7,
              }}
            >
              ＋
            </button>
          </div>
          <div style={{ fontSize: 10, color: 'var(--sd-text-faint)', marginBottom: 6 }}>
            {L('Или выберите из каталога (')}
            {filtered.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {filtered.slice(0, 200).map((o) => (
              <button
                type="button"
                key={o.id}
                onClick={() => onPick(o.id, o.name)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  width: '100%',
                  padding: '11px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: 'inherit',
                  background: 'var(--sd-card-soft)',
                  border: '1px solid var(--sd-border-soft)',
                  color: 'var(--sd-text-soft)',
                  fontSize: 12,
                  minHeight: 44,
                }}
              >
                <span>{o.name}</span>
                <span style={{ fontSize: 8, color: 'var(--sd-text-ghost)' }}>{o.id}</span>
              </button>
            ))}
            {filtered.length === 0 && (
              <div style={{ fontSize: 11, color: 'var(--sd-text-dim)', textAlign: 'center', padding: 16 }}>
                {L('Ничего не найдено')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Журнал негативного опыта ──
function NegativeJournalCard() {
  const [list, setList] = useState<NegEntry[]>(loadNegJournal);
  const [open, setOpen] = useState(false);
  const [subQ, setSubQ] = useState('');
  const [pickedId, setPickedId] = useState('');
  const [manualName, setManualName] = useState('');
  const [symptom, setSymptom] = useState(NEG_SYMPTOMS[0]);
  const [comment, setComment] = useState('');
  const [filter, setFilter] = useState('');

  const catalog = useMemo(
    () =>
      Object.entries(SUPPORT_CATALOG_DATA)
        .map(([id, e]) => ({
          id,
          name: (e.nameRu || e.name || id) as string,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [],
  );
  const suggestions = subQ
    ? catalog
        .filter(
          (o) => o.name.toLowerCase().includes(subQ.toLowerCase()) || o.id.toLowerCase().includes(subQ.toLowerCase()),
        )
        .slice(0, 12)
    : [];

  const resolveName = (id: string) => {
    if (id.startsWith('custom_')) return id.slice('custom_'.length);
    const c = catalog.find((o) => o.id === id);
    return c ? c.name : id;
  };

  const reset = () => {
    setPickedId('');
    setManualName('');
    setSubQ('');
    setSymptom(NEG_SYMPTOMS[0]);
    setComment('');
  };
  const canSave = !!pickedId || manualName.trim().length > 0;
  const saveEntry = () => {
    if (!canSave) return;
    const rawInput = pickedId || manualName.trim();
    const id = pickedId ? pickedId : resolveNegativeId(rawInput, SUPPORT_CATALOG_DATA);
    const next: NegEntry[] = [...list, { substanceId: id, symptom, comment: comment.trim(), date: todayLocalStr() }];
    setList(next);
    saveNegJournal(next);
    reset();
    setOpen(false);
  };
  const remove = (i: number) => {
    const next = list.filter((_, j) => j !== i);
    setList(next);
    saveNegJournal(next);
  };

  const fNorm = filter.trim().toLowerCase().replace(/ё/g, L('е'));
  const visible = list.filter((n) => {
    if (!fNorm) return true;
    const hay = `${resolveName(n.substanceId)} ${n.symptom} ${n.comment || ''} ${n.date || ''}`
      .toLowerCase()
      .replace(/ё/g, L('е'));
    return hay.includes(fNorm);
  });

  return (
    <div
      className="sd-journal"
      style={{
        ...sx.card,
        border: '1px solid var(--sd-border-soft)',
        borderLeft: '3px solid var(--sd-danger)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 800 }}>{L('📕 Журнал негативного опыта')}</div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: '3px 9px',
            borderRadius: 999,
            background: 'var(--sd-danger-soft)',
            border: '1px solid var(--sd-danger-border)',
            whiteSpace: 'nowrap',
          }}
        >
          {list.length}
          {fNorm ? LF(' · найдено {n}', { n: visible.length }) : ''}
        </span>
      </div>
      <div style={{ fontSize: 11, lineHeight: 1.45, marginBottom: list.length > 0 || open ? 10 : 8, marginTop: 4 }}>
        {L('Вещества с негативной реакцией. Автоматически исключаются из подбора поддержки.')}
      </div>

      {list.length > 0 && (
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={L('🔍 Поиск по журналу…')}
          aria-label={L('Поиск по журналу негативного опыта')}
          style={{ ...sx.input, marginBottom: 10 }}
        />
      )}

      {list.length === 0 && !open && (
        <div style={{ fontSize: 11, textAlign: 'center', padding: '4px 0 10px' }}>{L('Записей нет')}</div>
      )}
      {list.length > 0 && visible.length === 0 && (
        <div style={{ fontSize: 11, textAlign: 'center', padding: '6px 0 10px' }}>
          {L('Ничего не найдено по фильтру')}
        </div>
      )}

      {visible.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
          {visible.map((n) => {
            const idx = list.indexOf(n);
            return (
              <div
                key={`${n.substanceId}-${n.date || ''}-${idx}`}
                style={{
                  background: 'var(--sd-danger-soft)',
                  border: '1px solid var(--sd-danger-border)',
                  borderRadius: 12,
                  padding: '10px 12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>🚫 {resolveName(n.substanceId)}</div>
                    <div style={{ fontSize: 10, marginTop: 2 }}>
                      {n.symptom}
                      {n.date ? ` · ${n.date}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={LF('Удалить запись {name}', { name: resolveName(n.substanceId) })}
                    onClick={() => remove(idx)}
                    style={{
                      background: 'var(--sd-card-soft)',
                      border: '1px solid var(--sd-danger-border)',
                      borderRadius: 10,
                      color: 'var(--sd-text)',
                      cursor: 'pointer',
                      fontSize: 14,
                      padding: 4,
                      minWidth: 44,
                      minHeight: 44,
                    }}
                  >
                    ✕
                  </button>
                </div>
                {n.comment && (
                  <div style={{ fontSize: 10, marginTop: 4, fontStyle: 'italic', lineHeight: 1.4 }}>{n.comment}</div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          style={{
            width: '100%',
            padding: '11px 14px',
            borderRadius: 12,
            cursor: 'pointer',
            fontFamily: 'inherit',
            border: '1px dashed var(--sd-danger-border)',
            background: 'var(--sd-danger-soft)',
            color: 'var(--sd-text)',
            fontWeight: 700,
            fontSize: 12,
            minHeight: 48,
          }}
        >
          {L('+ Добавить негативный опыт')}
        </button>
      )}

      {open && (
        <div
          className="sd-journal-form"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: 12,
            borderRadius: 12,
            background: 'var(--sd-card-soft)',
            border: '1px solid var(--sd-border-soft)',
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600 }}>{L('Вещество')}</div>
          <input
            value={subQ}
            onChange={(e) => {
              setSubQ(e.target.value);
              setPickedId('');
            }}
            placeholder={L('🔍 Поиск в каталоге…')}
            style={{ ...sx.input }}
            autoFocus
          />
          {suggestions.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 108, overflowY: 'auto' }}>
              {suggestions.map((o) => (
                <button
                  type="button"
                  key={o.id}
                  onClick={() => {
                    setPickedId(o.id);
                    setSubQ(o.name);
                    setManualName('');
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 12,
                    fontSize: 11,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    border: '1px solid ' + (pickedId === o.id ? 'var(--sd-danger-border)' : 'var(--sd-border-soft)'),
                    background: pickedId === o.id ? 'var(--sd-danger-border)' : 'var(--sd-card-soft)',
                    color: 'var(--sd-text)',
                    fontWeight: pickedId === o.id ? 700 : 500,
                    minHeight: 44,
                  }}
                >
                  {o.name}
                </button>
              ))}
            </div>
          )}
          <input
            value={pickedId ? resolveName(pickedId) : manualName}
            onChange={(e) => {
              setPickedId('');
              setManualName(e.target.value);
            }}
            placeholder={L('или введите название вручную')}
            aria-label={L('Название вещества вручную')}
            style={{ ...sx.input, flex: 1 }}
          />

          <div style={{ fontSize: 11, fontWeight: 600 }}>{L('Симптом реакции')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {NEG_SYMPTOMS.map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setSymptom(s)}
                style={{
                  padding: '8px 12px',
                  borderRadius: 12,
                  fontSize: 11,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  border: '1px solid ' + (symptom === s ? 'var(--sd-danger-border)' : 'var(--sd-border-soft)'),
                  background: symptom === s ? 'var(--sd-danger-border)' : 'var(--sd-card-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: symptom === s ? 700 : 500,
                  minHeight: 44,
                }}
              >
                {L(s)}
              </button>
            ))}
          </div>

          <div style={{ fontSize: 11, fontWeight: 600 }}>{L('Комментарий (необязательно)')}</div>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={L('Опишите реакцию, дозировку, длительность…')}
            style={sx.textarea}
          />

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={!canSave}
              onClick={saveEntry}
              style={{
                flex: '1 1 160px',
                padding: '10px 14px',
                borderRadius: 12,
                border: '1px solid var(--sd-danger-border)',
                cursor: canSave ? 'pointer' : 'not-allowed',
                background: canSave ? 'var(--sd-danger)' : 'var(--sd-card-hover)',
                color: 'var(--sd-on-chart)',
                fontWeight: 700,
                fontSize: 12,
                fontFamily: 'inherit',
                minHeight: 48,
                opacity: canSave ? 1 : 0.7,
              }}
            >
              {L('🚫 Сохранить')}
            </button>
            <button
              type="button"
              onClick={() => {
                reset();
                setOpen(false);
              }}
              style={{ ...sx.smallBtn, minHeight: 48 }}
            >
              {L('Отмена')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div
      style={{
        background: 'var(--sd-card-soft)',
        borderRadius: 14,
        padding: '12px 8px',
        textAlign: 'center',
        minWidth: 0,
        border: '1px solid var(--sd-border-soft)',
        borderLeft: `3px solid ${color}`,
      }}
    >
      <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--sd-text)', lineHeight: 1.15 }}>{value}</div>
      <div style={{ fontSize: 10, fontWeight: 600, marginTop: 4 }}>{label}</div>
    </div>
  );
}

function PastDayEditor({
  entry,
  dateStr,
  planSubs,
  getName,
  onSave,
  onCancel,
}: {
  entry: ReturnType<typeof loadDiaryEntries>[number];
  dateStr: string;
  planSubs?: string[];
  getName: (id: string) => string;
  onSave: (
    notes: string,
    mood: MoodLevel | undefined,
    subs: Record<string, SubstanceIntake>,
    complianceNotes: string,
  ) => void;
  onCancel: () => void;
}) {
  const [notes, setNotes] = useState(entry?.notes || '');
  const [complianceNotes, setComplianceNotes] = useState(entry?.complianceNotes || '');
  const [mood, setMood] = useState<MoodLevel | undefined>(entry?.mood);
  const [subs, setSubs] = useState<Record<string, SubstanceIntake>>(() => {
    const base: Record<string, SubstanceIntake> = { ...(entry?.substances || {}) };
    for (const id of planSubs || []) {
      if (!base[id]) base[id] = { taken: false };
    }
    return base;
  });

  const toggleSub = (id: string) => {
    setSubs((prev) => {
      const cur = prev[id] || { taken: false };
      const nextTaken = !(cur.taken || false);
      if (cur.doses && cur.doses.length > 0) {
        return {
          ...prev,
          [id]: { ...cur, taken: nextTaken, doses: cur.doses.map((d) => ({ ...d, taken: nextTaken })) },
        };
      }
      return { ...prev, [id]: { ...cur, taken: nextTaken } };
    });
  };

  return (
    <div
      style={{ padding: 14, borderRadius: 12, background: 'var(--sd-card)', border: '1px solid var(--sd-border-soft)' }}
    >
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--sd-text-strong)', marginBottom: 8 }}>
        {L('✎ Редактирование:')} {dateStr}
      </div>
      <div style={{ fontSize: 10, color: 'var(--sd-text-dim)', marginBottom: 3 }}>{L('Настроение')}</div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
        {MOOD_OPTIONS.map((m) => (
          <button
            type="button"
            key={m.level}
            aria-label={L(m.label)}
            aria-pressed={mood === m.level}
            onClick={() => setMood((cur) => (cur === m.level ? undefined : m.level))}
            style={{
              flex: 1,
              padding: '6px 0',
              borderRadius: 8,
              cursor: 'pointer',
              fontFamily: 'inherit',
              border: mood === m.level ? '1px solid var(--sd-accent)' : '1px solid var(--sd-border-soft)',
              background: mood === m.level ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
              textAlign: 'center',
              fontSize: 16,
              minHeight: 44,
            }}
          >
            {m.icon}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10 }}>
        {Object.entries(subs).map(([id, v]) => {
          const displayName = id.startsWith('custom_') ? id.replace('custom_', '') : getName(id);
          return (
            <button
              type="button"
              key={id}
              aria-pressed={!!v.taken}
              onClick={() => toggleSub(id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                padding: '10px 12px',
                borderRadius: 12,
                cursor: 'pointer',
                fontFamily: 'inherit',
                textAlign: 'left',
                minHeight: 48,
                background: v.taken ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
                border: '1px solid ' + (v.taken ? 'var(--sd-accent-border)' : 'var(--sd-border-soft)'),
              }}
            >
              <div
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 7,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 800,
                  background: v.taken ? 'var(--sd-accent-solid)' : 'var(--sd-card-hover)',
                  color: v.taken ? 'var(--sd-on-accent)' : 'var(--sd-text-faint)',
                }}
              >
                {v.taken ? '✓' : ''}
              </div>
              <span
                style={{
                  fontSize: 12,
                  color: v.taken ? 'var(--sd-accent)' : 'var(--sd-text-soft)',
                  fontWeight: 600,
                }}
              >
                {displayName}
              </span>
              {v.doses && v.doses.length > 0 && (
                <span style={{ fontSize: 9, color: 'var(--sd-text-dim)' }}>
                  {v.doses.filter((d) => d.taken).length}/{v.doses.length}
                </span>
              )}
              {v.dose && (
                <span style={{ fontSize: 9, color: 'var(--sd-text-faint)', marginLeft: 'auto' }}>{v.dose}</span>
              )}
            </button>
          );
        })}
      </div>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={L('Заметки…')}
        style={{ ...sx.textarea, marginBottom: 8 }}
      />
      <textarea
        value={complianceNotes}
        onChange={(e) => setComplianceNotes(e.target.value)}
        placeholder={L('Заметки комплаенса…')}
        style={{ ...sx.textarea, marginBottom: 8 }}
      />
      <div style={{ display: 'flex', gap: 6 }}>
        <button
          type="button"
          data-sup-io="diary-save"
          onClick={() => onSave(notes, mood, subs, complianceNotes)}
          style={{
            flex: 1,
            padding: '12px 14px',
            borderRadius: 12,
            border: 'none',
            cursor: 'pointer',
            background: 'var(--sd-accent-solid)',
            color: 'var(--sd-on-accent)',
            fontWeight: 800,
            fontSize: 13,
            minHeight: 52,
            fontFamily: 'inherit',
          }}
        >
          {L('💾 Сохранить')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          style={{
            padding: '12px 16px',
            borderRadius: 12,
            cursor: 'pointer',
            fontFamily: 'inherit',
            border: '1px solid var(--sd-border)',
            background: 'var(--sd-card-soft)',
            color: 'var(--sd-text-soft)',
            fontSize: 12,
            fontWeight: 600,
            minHeight: 52,
          }}
        >
          {L('Отмена')}
        </button>
      </div>
    </div>
  );
}

export const SupportDiaryView: React.FC<{ s: Record<string, any>; onOpenSolver?: () => void }> = ({
  s,
  onOpenSolver,
}) => {
  const locale = useLocale();
  const { SUPPORT_LEVELS, supportLevel } = s;
  const [entries, setEntries] = useState<ReturnType<typeof loadDiary>>(loadDiary);
  const [notes, setNotes] = useState('');
  const [complianceNotes, setComplianceNotes] = useState('');
  const [mood, setMood] = useState<MoodLevel | null>(null);
  const [tab, setTab] = useState<'today' | 'week' | 'history' | 'stats' | 'complaints' | 'compliance'>('today');
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');
  const [showSideEffects, setShowSideEffects] = useState<Record<string, boolean>>({});
  const [expandedSubs, setExpandedSubs] = useState<Record<string, boolean>>({});
  const [addModal, setAddModal] = useState(false);
  const [importMsg, setImportMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [useReplaceImport, setUseReplaceImport] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [notesSaveState, setNotesSaveState] = useState<'idle' | 'dirty' | 'saved'>('idle');
  const [undoStack, setUndoStack] = useState<ReturnType<typeof loadDiary>>([]);
  const [filterSub, setFilterSub] = useState('');
  const [historyFilterDate, setHistoryFilterDate] = useState('');
  const [historyLimit, setHistoryLimit] = useState(HISTORY_PAGE);
  const [reportRange, setReportRange] = useState<'7' | '30' | '90' | 'all'>('all');

  const today = todayLocalStr();
  const todayEntry = entries.find((e) => e.date === today);

  const notesDirtyRef = useRef(false);
  const complianceDirtyRef = useRef(false);
  const draftRef = useRef({ notes: '', complianceNotes: '' });
  const notesTimerRef = useRef<number | null>(null);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  // Активный план: legacy-уровень → результат калькулятора поддержки → общий план
  const readActivePlanSubs = (): string[] => {
    const uniq = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? Array.from(new Set(arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)))
        : [];
    const legacy = uniq(SUPPORT_LEVELS?.[supportLevel]?.subs);
    if (legacy.length > 0) return legacy;
    try {
      const calc = uniq(JSON.parse(localStorage.getItem('he_support_plan_result') || '[]'));
      if (calc.length > 0) return calc;
      const general = uniq(JSON.parse(localStorage.getItem('he_general_plan') || '[]'));
      if (general.length > 0) return general;
    } catch {
      /* ignore */
    }
    return [];
  };
  const planSubs: string[] = readActivePlanSubs();
  const planKey = planSubs.join('|');

  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const checkMobile = () => setMobile(window.innerWidth <= 480);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // ── Напоминания: настройки, системные (APK), web-таймеры, пропущенный баннер ──
  const [reminderSettings, setReminderSettings] = useState<SupReminderSettings>(() => loadSupReminderSettings());
  const [reminderPermission, setReminderPermission] = useState<'granted' | 'denied' | 'default'>('default');
  const [nativeSchedule, setNativeSchedule] = useState<NativeSupportScheduleResult | null>(null);
  const [reminderState, setReminderState] = useState<SupReminderState>(() => loadSupReminderState());
  const [slotEditorOpen, setSlotEditorOpen] = useState(() => {
    const slots = loadSupReminderSettings().slotReminders;
    return !!slots && Object.keys(slots).length > 0;
  });
  const slotKey = JSON.stringify(reminderSettings.slotReminders || {});
  const activeSlotTimesCount = Object.keys(reminderSettings.slotReminders || {}).length;
  // medTimer-поля (остаток/срок/выходные/окно/snooze) в зависимостях эффектов:
  // смена любого поля пересохраняет настройки и пересобирает расписание.
  const advancedReminderKey = JSON.stringify([
    reminderSettings.refill ?? null,
    reminderSettings.expiresAt ?? '',
    reminderSettings.weekendDays ?? [],
    reminderSettings.weekendStart ?? '',
    reminderSettings.weekendEnd ?? '',
    reminderSettings.windowStart ?? '',
    reminderSettings.windowEnd ?? '',
    reminderSettings.windowEveryHours ?? null,
    reminderSettings.snoozeMinutes ?? null,
  ]);
  const snoozeTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (snoozeTimerRef.current !== null) {
        window.clearTimeout(snoozeTimerRef.current);
        snoozeTimerRef.current = null;
      }
    },
    [],
  );
  // Windows desktop: системные ежедневные напоминания ставит desktop-планировщик
  // (тот же канал native-bridge, что и APK), поэтому web-таймеры и запрос
  // разрешения браузера на desktop не нужны.
  const desktopPlatform = useMemo(() => {
    try {
      return isDesktopApp();
    } catch {
      return false;
    }
  }, []);
  const nativePlatform = useMemo(() => {
    try {
      return isNativeApp() || isDesktopApp();
    } catch {
      return false;
    }
  }, []);
  const [missedList, setMissedList] = useState<MissedSupportReminder[]>(() => {
    const settings = loadSupReminderSettings();
    const state = loadSupReminderState();
    const list = missedSupportReminders(settings, state, new Date(), loadQuietHoursPrefs());
    if (list.length === 0) return [];
    const progress = computeDayProgress(
      loadDiary().find((e) => e.date === todayLocalStr()),
      readActivePlanSubs(),
    );
    if (progress.total > 0 && progress.taken >= progress.total) return [];
    return list;
  });

  useEffect(() => {
    if ('Notification' in window) {
      setReminderPermission(Notification.permission);
    }
  }, []);

  // Персист настроек и честная проверка записи
  useEffect(() => {
    saveSupReminderSettingsChecked(reminderSettings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reminderSettings.enabled,
    reminderSettings.time,
    reminderSettings.smartEnabled,
    reminderSettings.smartTime,
    slotKey,
    advancedReminderKey,
  ]);

  // APK/Windows: системные ежедневные уведомления (работают в фоне)
  useEffect(() => {
    let alive = true;
    void syncSupportDiaryNativeReminders(reminderSettings, loadQuietHoursPrefs())
      .then((res) => {
        if (alive && res.native) setNativeSchedule(res);
      })
      .catch(() => {
        if (alive && nativePlatform) setNativeSchedule({ native: true, scheduled: 0, error: 'failed' });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reminderSettings.enabled,
    reminderSettings.time,
    reminderSettings.smartEnabled,
    reminderSettings.smartTime,
    slotKey,
    advancedReminderKey,
  ]);

  // Web push: регистрируем провайдер задач дневника (если push включён/доступен)
  const settingsRef = useRef(reminderSettings);
  settingsRef.current = reminderSettings;
  useEffect(() => {
    const unregister = registerWebPushJobProvider(() =>
      buildSupportWebPushJobs(settingsRef.current, Date.now(), 7, loadQuietHoursPrefs()),
    );
    return () => {
      if (typeof unregister === 'function') unregister();
    };
  }, []);

  // При смене расписания напоминаний и включённом web push — обновить задачи на сервере
  useEffect(() => {
    let cancelled = false;
    void import('../../../core/web-push')
      .then(async (wp) => {
        if (cancelled) return;
        if (!wp.isWebPushEnabled() || !wp.getWebPushCapability().supported) return;
        const notifications = await import('../../../core/notifications');
        if (!cancelled) notifications.queueDueNotificationSync(450);
      })
      .catch(() => {
        /* web push недоступен — работают таймеры/системные уведомления */
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reminderSettings.enabled,
    reminderSettings.time,
    reminderSettings.smartEnabled,
    reminderSettings.smartTime,
    slotKey,
    advancedReminderKey,
  ]);

  // Web/TG: таймеры, пока приложение открыто (в APK/Windows не дублируем системные)
  useEffect(() => {
    if (nativePlatform) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (reminderPermission !== 'granted') return;
    const quietPrefsForTimers = loadQuietHoursPrefs();
    const activeJobs = supportReminderSlotItems(reminderSettings, quietPrefsForTimers).filter((j) =>
      nextSupportReminderFire(reminderSettings, j.time),
    );
    if (activeJobs.length === 0) return;
    const timers: number[] = [];
    const arm = (job: { channel: SupportReminderChannel; time: string; body: string }) => {
      const next = nextSupportReminderFire(reminderSettings, job.time);
      if (!next) return;
      const delay = Math.max(0, next.getTime() - Date.now());
      timers.push(
        window.setTimeout(() => {
          try {
            new Notification('BodyBuildHealth', { body: L(job.body) });
          } catch {
            /* заблокировано на уровне ОС */
          }
          setReminderState((prev) => {
            const nextState = markSupReminderFired(prev, job.channel);
            saveSupReminderState(nextState);
            return nextState;
          });
          arm(job);
        }, delay),
      );
    };
    activeJobs.forEach(arm);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [
    nativePlatform,
    reminderSettings.enabled,
    reminderSettings.time,
    reminderSettings.smartEnabled,
    reminderSettings.smartTime,
    reminderPermission,
    slotKey,
    advancedReminderKey,
  ]);

  // Ошибка записи стора (quota/private) — честный баннер вместо тихой потери
  useEffect(() => {
    const onFail = () => setStorageError(L('Не удалось сохранить дневник: хранилище недоступно или переполнено.'));
    window.addEventListener('he-support-diary-save-failed', onFail);
    return () => window.removeEventListener('he-support-diary-save-failed', onFail);
  }, []);

  const editingEntry = editingDate ? entries.find((e) => e.date === editingDate) : null;

  const getCat = useCallback((subId: string) => SUPPORT_CATALOG_DATA[subId], []);
  const getName = useCallback(
    (subId: string) => {
      if (subId.startsWith('custom_')) return subId.replace('custom_', '');
      const cat = getCat(subId);
      return cat?.nameRu || cat?.name || subId;
    },
    [getCat],
  );

  const daysPlural = (n: number) => (n === 1 ? L('день') : n < 5 ? L('дня') : L('дней'));

  const updateTodayEntry = useCallback(
    (mutate: (entry: ReturnType<typeof loadDiary>[number]) => ReturnType<typeof loadDiary>[number]) => {
      setEntries((prev) => {
        const updated = [...prev];
        let idx = updated.findIndex((e) => e.date === today);
        if (idx < 0) {
          updated.unshift({ date: today, substances: {} });
          idx = 0;
        }
        updated[idx] = mutate({ ...updated[idx], substances: { ...updated[idx].substances } });
        saveDiary(updated);
        return updated;
      });
    },
    [today],
  );

  const setSubState = useCallback((dateStr: string, subId: string, updates: Partial<SubstanceIntake>) => {
    setEntries((prev) => {
      const updated = [...prev];
      let idx = updated.findIndex((e) => e.date === dateStr);
      if (idx < 0) {
        updated.unshift({ date: dateStr, substances: {} });
        idx = 0;
      }
      const prevSub = updated[idx].substances[subId] || { taken: false };
      updated[idx] = {
        ...updated[idx],
        substances: {
          ...updated[idx].substances,
          [subId]: { ...prevSub, ...updates },
        },
      };
      saveDiary(updated);
      return updated;
    });
  }, []);

  const toggleTaken = (subId: string) => {
    updateTodayEntry((entry) => {
      const curr = entry.substances[subId];
      const subs = { ...entry.substances };
      if (curr?.doses && curr.doses.length > 0) {
        const nextTaken = curr.doses.some((d) => !d.taken);
        subs[subId] = {
          ...curr,
          taken: nextTaken,
          doses: curr.doses.map((d) => ({ ...d, taken: nextTaken })),
        };
      } else {
        subs[subId] = { ...(curr || { taken: false }), taken: !(curr?.taken || false) };
      }
      return { ...entry, substances: subs };
    });
  };

  const setDoseSlot = (subId: string, slot: TimeSlot, action: 'add' | 'remove' | 'toggle') => {
    updateTodayEntry((entry) => {
      const cur = entry.substances[subId] || { taken: false };
      let slots = [...(cur.doses || [])];
      if (action === 'add') {
        if (!slots.some((d) => d.slot === slot)) {
          // Первый слот у уже принятого вещества наследует «принято»,
          // последующие добавляются непринятыми (пользователь отмечает их сам).
          const first = !(cur.doses && cur.doses.length > 0);
          slots.push({ slot, taken: first && cur.taken === true });
        }
      } else if (action === 'remove') {
        slots = slots.filter((d) => d.slot !== slot);
      } else {
        slots = slots.map((d) => (d.slot === slot ? { ...d, taken: !d.taken } : d));
      }
      const subs = { ...entry.substances };
      if (slots.length === 0) {
        const next: SubstanceIntake = { ...cur };
        delete next.doses;
        subs[subId] = next;
      } else {
        subs[subId] = { ...cur, doses: slots, taken: slots.some((d) => d.taken) };
      }
      return { ...entry, substances: subs };
    });
  };

  // ── Заметки: автосохранение (F-02), черновик не затирается сменой настроения/приёма ──
  const flushDraftToStore = () => {
    if (!notesDirtyRef.current && !complianceDirtyRef.current) return;
    const n = draftRef.current.notes;
    const cn = draftRef.current.complianceNotes;
    notesDirtyRef.current = false;
    complianceDirtyRef.current = false;
    setEntries((prev) => {
      const updated = [...prev];
      const idx = updated.findIndex((e) => e.date === today);
      if (idx < 0) updated.unshift({ date: today, substances: {}, notes: n, complianceNotes: cn });
      else updated[idx] = { ...updated[idx], notes: n, complianceNotes: cn };
      saveDiary(updated);
      return updated;
    });
    setNotesSaveState('saved');
  };
  const flushDraftRef = useRef(flushDraftToStore);
  flushDraftRef.current = flushDraftToStore;

  useEffect(() => {
    if (!notesDirtyRef.current) {
      setNotes(todayEntry?.notes || '');
      draftRef.current.notes = todayEntry?.notes || '';
    }
    if (!complianceDirtyRef.current) {
      setComplianceNotes(todayEntry?.complianceNotes || '');
      draftRef.current.complianceNotes = todayEntry?.complianceNotes || '';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayEntry?.notes, todayEntry?.complianceNotes]);
  useEffect(() => {
    setMood(todayEntry?.mood ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayEntry?.date, todayEntry?.mood]);

  // Досохранить черновик при скрытии/уходе со страницы (вкладка/APK WebView)
  useEffect(() => {
    const persistDraftDirect = () => {
      if (!notesDirtyRef.current && !complianceDirtyRef.current) return;
      const n = draftRef.current.notes;
      const cn = draftRef.current.complianceNotes;
      notesDirtyRef.current = false;
      complianceDirtyRef.current = false;
      try {
        const base = loadDiaryEntries(localStorage.getItem(DIARY_KEY));
        const idx = base.findIndex((e) => e.date === todayLocalStr());
        if (idx < 0) base.unshift({ date: todayLocalStr(), substances: {}, notes: n, complianceNotes: cn });
        else base[idx] = { ...base[idx], notes: n, complianceNotes: cn };
        saveDiary(base);
      } catch {
        /* ignore */
      }
    };
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        if (notesTimerRef.current) {
          window.clearTimeout(notesTimerRef.current);
          notesTimerRef.current = null;
        }
        flushDraftRef.current();
        persistDraftDirect();
      }
    };
    const onPageHide = () => {
      if (notesTimerRef.current) {
        window.clearTimeout(notesTimerRef.current);
        notesTimerRef.current = null;
      }
      persistDraftDirect();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      if (notesTimerRef.current) {
        window.clearTimeout(notesTimerRef.current);
        notesTimerRef.current = null;
      }
      persistDraftDirect();
    };
  }, []);

  const scheduleDraftAutosave = () => {
    setNotesSaveState('dirty');
    if (typeof window === 'undefined') return;
    if (notesTimerRef.current) window.clearTimeout(notesTimerRef.current);
    notesTimerRef.current = window.setTimeout(() => {
      notesTimerRef.current = null;
      flushDraftRef.current();
    }, 700);
  };

  const saveNotes = () => {
    if (notesTimerRef.current) {
      window.clearTimeout(notesTimerRef.current);
      notesTimerRef.current = null;
    }
    flushDraftToStore();
    setNotesSaveState('saved');
  };

  const clearToday = () => {
    const existing = entries.find((e) => e.date === today);
    if (existing) setUndoStack((u) => [existing, ...u].slice(0, 10));
    notesDirtyRef.current = false;
    complianceDirtyRef.current = false;
    setNotesSaveState('idle');
    setEntries((prev) => {
      const updated = prev.filter((e) => e.date !== today);
      saveDiary(updated);
      return updated;
    });
    setNotes('');
    setComplianceNotes('');
    draftRef.current = { notes: '', complianceNotes: '' };
    setMood(null);
  };

  const undoClearToday = () => {
    if (undoStack.length === 0) return;
    const [restored, ...rest] = undoStack;
    setUndoStack(rest);
    setEntries((prev) => {
      const updated = prev.filter((e) => e.date !== restored.date);
      updated.unshift(restored);
      saveDiary(updated);
      return updated;
    });
    notesDirtyRef.current = false;
    complianceDirtyRef.current = false;
    setNotes(restored.notes || '');
    setComplianceNotes(restored.complianceNotes || '');
    draftRef.current = { notes: restored.notes || '', complianceNotes: restored.complianceNotes || '' };
    setMood(restored.mood ?? null);
  };

  const saveEditedEntry = (
    dateStr: string,
    newNotes: string,
    newMood: MoodLevel | undefined,
    newSubs: Record<string, SubstanceIntake>,
    newComplianceNotes?: string,
  ) => {
    setEntries((prev) => {
      const updated = prev.map((e) => {
        if (e.date !== dateStr) return e;
        const next: (typeof prev)[number] = { ...e, notes: newNotes, substances: newSubs };
        if (newMood !== undefined) next.mood = newMood;
        else delete next.mood;
        if (newComplianceNotes !== undefined) next.complianceNotes = newComplianceNotes;
        return next;
      });
      saveDiary(updated);
      return updated;
    });
    setEditingDate(null);
  };

  const removeSubFromToday = (subId: string) => {
    updateTodayEntry((entry) => {
      const nextSubs = { ...entry.substances };
      delete nextSubs[subId];
      return { ...entry, substances: nextSubs };
    });
  };

  const toggleMixPhase = (mixId: string, phase: string) => {
    updateTodayEntry((entry) => {
      const cur = entry.mixIntake || {};
      const phases = { ...(cur[mixId] || {}) };
      phases[phase] = !phases[phase];
      return { ...entry, mixIntake: { ...cur, [mixId]: phases } };
    });
  };

  const mixPhasesOf = (mix: { substances: { timing?: string }[] }): string[] => {
    const set = new Set<string>();
    for (const sub of mix.substances || []) if (sub.timing) set.add(sub.timing);
    return ['pre', 'intra', 'post'].filter((p) => set.has(p));
  };

  const mixComplianceWeek = useMemo(() => {
    const days = lastNDays(7);
    let withIntake = 0;
    for (const d of days) {
      const e = entries.find((x) => x.date === d);
      if (e?.mixIntake && Object.values(e.mixIntake).some((m) => Object.values(m || {}).some((v) => v))) withIntake++;
    }
    return Math.round((withIntake / Math.max(1, days.length)) * 100);
  }, [entries]);

  const setMoodForToday = (m: MoodLevel) => {
    setMood(m);
    updateTodayEntry((entry) => ({ ...entry, mood: m }));
  };

  const markAllTaken = () => {
    updateTodayEntry((entry) => {
      const subs = { ...entry.substances };
      for (const subId of planSubs) {
        const cur = subs[subId] || { taken: false };
        if (cur.doses && cur.doses.length > 0) {
          subs[subId] = { ...cur, taken: true, doses: cur.doses.map((d) => ({ ...d, taken: true })) };
        } else {
          subs[subId] = { ...cur, taken: true };
        }
      }
      return { ...entry, substances: subs };
    });
  };

  const markAllNotTaken = () => {
    // Сбрасываем приём, но бережём метаданные (дозы, слоты, побочки) и ручные вещества.
    updateTodayEntry((entry) => {
      const subs: Record<string, SubstanceIntake> = {};
      for (const [id, v] of Object.entries(entry.substances || {})) {
        const cur = v || { taken: false };
        subs[id] =
          cur.doses && cur.doses.length > 0
            ? { ...cur, taken: false, doses: cur.doses.map((d) => ({ ...d, taken: false })) }
            : { ...cur, taken: false };
      }
      for (const subId of planSubs) {
        if (!subs[subId]) subs[subId] = { taken: false };
      }
      return { ...entry, substances: subs };
    });
  };

  const addSubstance = (id: string, name: string) => {
    const cat = getCat(id);
    const dose = cat?.dosage?.mg ? formatDoseFromMg(id, cat.dosage.mg) : undefined;
    setSubState(today, id, { taken: true, dose });
    setAddModal(false);
  };

  const toggleSideEffect = (subId: string, effect: string) => {
    const curr = todayEntry?.substances[subId]?.sideEffects || [];
    const next = curr.includes(effect) ? curr.filter((e) => e !== effect) : [...curr, effect];
    setSubState(today, subId, { sideEffects: next });
  };

  const streak = useMemo(() => calcStreak(entries, today), [entries, today]);
  const weekCompliance = useMemo(() => calcWeekCompliance(entries, planSubs), [entries, planKey]);
  const todayProgress = useMemo(() => computeDayProgress(todayEntry, planSubs), [todayEntry, planKey]);
  const todaySideEffects = useMemo(() => {
    const effects = new Set<string>();
    if (!todayEntry) return [];
    for (const [, v] of Object.entries(todayEntry.substances)) {
      if (v.sideEffects) v.sideEffects.forEach((e) => effects.add(e));
    }
    return Array.from(effects);
  }, [todayEntry]);

  const last7Days = useMemo(() => lastNDays(7), []);
  const historyDays = useMemo(
    () =>
      last7Days.map((dateStr) => {
        const entry = entries.find((e) => e.date === dateStr);
        return { date: dateStr, ...computeDayProgress(entry, planSubs) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, last7Days, planKey],
  );

  const extraSubIds = useMemo(() => {
    const subs = todayEntry?.substances || {};
    return Object.keys(subs).filter((id) => !planSubs.includes(id));
  }, [todayEntry, planKey]);
  const visibleSubs = useMemo(() => [...planSubs, ...extraSubIds], [planKey, extraSubIds]);

  const insights = useMemo(
    () => analyzeDiaryInsights(entries, planSubs, new Date(), 30),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, planKey],
  );
  const goal = useMemo(
    () => weeklyGoal(entries, planSubs, new Date(), 80),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, planKey],
  );

  const sortedHistory = useMemo(() => {
    let list = entries
      .filter((e) => e.date !== today)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));
    if (filterText) {
      const f = filterText.toLowerCase();
      list = list.filter((e) => {
        for (const subId of Object.keys(e.substances)) {
          if (getName(subId).toLowerCase().includes(f)) return true;
        }
        return false;
      });
    }
    if (historyFilterDate) list = list.filter((e) => e.date === historyFilterDate);
    return list;
  }, [entries, filterText, historyFilterDate, getName, today]);
  const filteredEntries = useMemo(() => sortedHistory.slice(0, historyLimit), [sortedHistory, historyLimit]);
  const remainingHistory = Math.max(0, sortedHistory.length - filteredEntries.length);

  const weekViewData = useMemo(
    () => last7Days.map((dateStr) => ({ date: dateStr, entry: entries.find((e) => e.date === dateStr) })),
    [entries, last7Days],
  );

  const smartReminderAnalysis = useMemo(
    () => (entries.length > 0 ? analyzeWeekdayMisses(entries, planSubs, new Date(), 14, locale) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, planKey],
  );

  const handlePrintDiary = () => {
    const rangeEntries =
      reportRange === 'all'
        ? entries
        : (() => {
            const allowed = new Set(lastNDays(Number(reportRange)));
            return entries.filter((e) => allowed.has(e.date));
          })();
    const negativeJournal: DiaryNegativeJournalLike[] = loadNegJournal();
    const html = buildDiaryPrintHtml({
      entries: rangeEntries,
      getName,
      streak,
      weekCompliance,
      periodLabel: reportRange === 'all' ? undefined : LF('последние {days} дн.', { days: reportRange }),
      planSubs,
      negativeJournal,
      locale,
    });
    const fallbackText = LF('Дневник приёма БАД · записей: {n} · комплаентность 7д: {p}%', {
      n: rangeEntries.length,
      p: weekCompliance,
    });
    void printHtmlApk(html, `support-diary-${localIsoDate()}.html`, fallbackText);
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      const trimmed = text.replace(/^\uFEFF/, '').trim();
      const looksCsv =
        /\.csv$/i.test(file.name) || (!/\.json$/i.test(file.name) && trimmed.length > 0 && !/^[[{]/.test(trimmed));
      try {
        let valid: ReturnType<typeof validateDiaryImport>;
        let csvErrors: string[] = [];
        if (looksCsv) {
          const parsed = parseDiaryCsv(text);
          valid = parsed.entries;
          csvErrors = parsed.errors;
        } else {
          const parsed = JSON.parse(trimmed);
          valid = validateDiaryImport(parsed);
        }
        if (valid.length === 0) {
          setImportMsg({
            text:
              csvErrors.length > 0
                ? LF('Файл не содержит корректных записей дневника. {errors}', {
                    errors: csvErrors.slice(0, 2).join('; '),
                  })
                : L('Файл не содержит корректных записей дневника'),
            ok: false,
          });
          return;
        }
        const merged = mergeDiaryImports(entries, valid, useReplaceImport);
        const saved = saveDiary(merged.entries);
        if (!saved) {
          setImportMsg({ text: L('Не удалось сохранить дневник: хранилище недоступно или переполнено'), ok: false });
          return;
        }
        setEntries(merged.entries);
        const prefix = looksCsv ? L('Импорт CSV завершён') : L('Импорт завершён');
        const detail = useReplaceImport
          ? LF('заменено {n}', { n: merged.added })
          : LF('добавлено {added}, обновлено {updated}', { added: merged.added, updated: merged.updated });
        const skipped = csvErrors.length > 0 ? LF(', пропущено строк: {n}', { n: csvErrors.length }) : '';
        setImportMsg({ text: `${prefix}: ${detail}${skipped}`, ok: true });
      } catch {
        setImportMsg({
          text: L('Ошибка чтения файла. Убедитесь, что это валидный JSON-экспорт дневника.'),
          ok: false,
        });
      }
    };
    reader.readAsText(file);
  };

  const dismissMissedBanner = () => {
    setMissedList([]);
    setReminderState((prev) => {
      const next = dismissSupportRemindersToday(prev);
      saveSupReminderState(next);
      return next;
    });
  };

  const enablePrimaryReminders = () => {
    if (reminderSettings.enabled) {
      setReminderSettings((cur) => ({ ...cur, enabled: false }));
      return;
    }
    if (nativePlatform) {
      setReminderSettings((cur) => ({ ...cur, enabled: true }));
      return;
    }
    if (reminderPermission !== 'granted' && 'Notification' in window) {
      try {
        Promise.resolve(Notification.requestPermission())
          .then((perm) => {
            setReminderPermission(perm);
            if (perm === 'granted') setReminderSettings((cur) => ({ ...cur, enabled: true }));
          })
          .catch(() => {});
      } catch {
        /* запрос недоступен — остаёмся выключены */
      }
    } else {
      setReminderSettings((cur) => ({ ...cur, enabled: true }));
    }
  };

  const testNotification = (body: string) => {
    if (desktopPlatform) {
      // Windows: системное уведомление Electron (desktopNotify), без браузерного Notification.
      void notifyLocal('BodyBuildHealth', body).catch(() => {});
      return;
    }
    if (!nativePlatform && reminderPermission === 'granted' && 'Notification' in window) {
      try {
        new Notification('BodyBuildHealth', { body });
      } catch {
        /* заблокировано на уровне ОС */
      }
    }
  };

  const setSlotReminderTime = (slot: TimeSlot, raw: string) => {
    const value = normalizeOptionalSupReminderTime(raw);
    setReminderSettings((cur) => {
      const next: Record<string, string> = { ...(cur.slotReminders || {}) };
      if (value) next[slot] = value;
      else delete next[slot];
      const out: SupReminderSettings = { ...cur };
      if (Object.keys(next).length > 0) out.slotReminders = next;
      else delete out.slotReminders;
      return out;
    });
  };

  // ── medTimer-настройки: остаток/порог/единица, срок, выходные, окно, snooze ──
  const setRefillAmount = (raw: string) => {
    setReminderSettings((cur) => {
      if (raw.trim() === '') {
        const out: SupReminderSettings = { ...cur };
        delete out.refill;
        return out;
      }
      const n = Number(raw.replace(',', '.'));
      if (!Number.isFinite(n)) return cur;
      return {
        ...cur,
        refill: {
          amount: Math.max(0, n),
          threshold: cur.refill?.threshold ?? 0,
          ...(cur.refill?.unit ? { unit: cur.refill.unit } : {}),
        },
      };
    });
  };
  const setRefillThreshold = (raw: string) => {
    setReminderSettings((cur) => {
      if (!cur.refill) return cur;
      if (raw.trim() === '') return { ...cur, refill: { ...cur.refill, threshold: 0 } };
      const n = Number(raw.replace(',', '.'));
      if (!Number.isFinite(n)) return cur;
      return { ...cur, refill: { ...cur.refill, threshold: Math.max(0, n) } };
    });
  };
  const setRefillUnit = (raw: string) => {
    setReminderSettings((cur) => {
      if (!cur.refill) return cur;
      const unit = raw.trim().slice(0, 16);
      const refill = { ...cur.refill };
      if (unit) refill.unit = unit;
      else delete refill.unit;
      return { ...cur, refill };
    });
  };
  const setExpiryDate = (raw: string) => {
    setReminderSettings((cur) => {
      const out: SupReminderSettings = { ...cur };
      const value = raw.trim();
      if (value) out.expiresAt = value;
      else delete out.expiresAt;
      return out;
    });
  };
  const toggleWeekendDay = (day: number) => {
    setReminderSettings((cur) => {
      const days = new Set(cur.weekendDays ?? []);
      if (days.has(day)) days.delete(day);
      else days.add(day);
      const out: SupReminderSettings = { ...cur };
      if (days.size > 0) out.weekendDays = Array.from(days).sort((a, b) => a - b);
      else delete out.weekendDays;
      return out;
    });
  };
  const setWeekendTime = (field: 'weekendStart' | 'weekendEnd', raw: string) => {
    const value = normalizeOptionalSupReminderTime(raw);
    setReminderSettings((cur) =>
      field === 'weekendStart' ? { ...cur, weekendStart: value } : { ...cur, weekendEnd: value },
    );
  };
  const setWindowTime = (field: 'windowStart' | 'windowEnd', raw: string) => {
    const value = normalizeOptionalSupReminderTime(raw);
    setReminderSettings((cur) =>
      field === 'windowStart' ? { ...cur, windowStart: value } : { ...cur, windowEnd: value },
    );
  };
  const setWindowEveryHours = (raw: string) => {
    setReminderSettings((cur) => {
      if (raw.trim() === '') {
        const out: SupReminderSettings = { ...cur };
        delete out.windowEveryHours;
        return out;
      }
      const clamped = clampWindowHours(Number(raw));
      if (clamped === undefined) return cur;
      return { ...cur, windowEveryHours: clamped };
    });
  };
  const setSnoozeMinutes = (raw: string) => {
    setReminderSettings((cur) => {
      if (raw.trim() === '') {
        const out: SupReminderSettings = { ...cur };
        delete out.snoozeMinutes;
        return out;
      }
      const clamped = clampSnoozeMinutes(Number(raw));
      if (clamped === undefined) return cur;
      return { ...cur, snoozeMinutes: clamped };
    });
  };
  const snoozeMissedReminders = () => {
    const minutes = reminderSettings.snoozeMinutes;
    if (!minutes || missedList.length === 0) return;
    const until = snoozeUntil(new Date(), minutes);
    const delay = Math.max(0, until.getTime() - Date.now());
    const channels = missedList.map((m) => m.channel);
    if (snoozeTimerRef.current !== null) window.clearTimeout(snoozeTimerRef.current);
    setMissedList([]);
    setReminderState((prev) => {
      const next = dismissSupportRemindersToday(prev);
      saveSupReminderState(next);
      return next;
    });
    snoozeTimerRef.current = window.setTimeout(() => {
      snoozeTimerRef.current = null;
      testNotification(L('Пора принять БАДы!'));
      setReminderState((prev) => {
        let next = prev;
        for (const channel of channels) next = markSupReminderFired(next, channel);
        saveSupReminderState(next);
        return next;
      });
    }, delay);
  };

  // Фактическое время основного напоминания с учётом тихих часов (для web-превью).
  const quietPrefs = loadQuietHoursPrefs();
  const primaryReminderTime = (() => {
    if (!reminderSettings.enabled) return reminderSettings.time;
    const primary = supportReminderSlotItems(reminderSettings, quietPrefs).find((s) => s.channel === 'primary');
    return primary ? primary.time : reminderSettings.time;
  })();

  return (
    <div
      className="sup-diary"
      data-theme="dark"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        paddingBottom: 24,
      }}
    >
      {storageError && (
        <div
          role="alert"
          data-sup="storage-error"
          style={{
            ...sx.card,
            border: '1px solid var(--sd-danger-border)',
            background: 'var(--sd-danger-soft)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 600 }}>⚠ {storageError}</span>
          <button
            type="button"
            onClick={() => {
              if (saveDiary(entries)) setStorageError(null);
            }}
            style={sx.smallBtn}
          >
            {L('Повторить')}
          </button>
        </div>
      )}

      {/* HEADER: Streak + Gauge */}
      <div
        data-sup="diary-hero"
        style={{
          ...sx.card,
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: '16px',
          background: 'var(--sd-hero-grad)',
          border: '1px solid var(--sd-accent-border)',
        }}
      >
        <CircularGauge pct={weekCompliance} size={88} stroke={8} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{L('Комплаентность за 7 дней')}</div>
          <div
            style={{
              fontSize: 28,
              fontWeight: 800,
              lineHeight: 1.1,
              letterSpacing: -0.3,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {streak} {daysPlural(streak)} 🔥
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '2px 4px',
              fontSize: 11,
              lineHeight: 1.4,
              marginTop: 4,
            }}
          >
            <span style={{ whiteSpace: 'nowrap' }}>{L('непрерывного приёма ·')}</span>
            <span style={{ whiteSpace: 'nowrap' }}>
              {planSubs.length} {L('веществ в плане')}
            </span>
          </div>
          {todayProgress.total > 0 && (
            <div style={{ marginTop: 8, height: 4, borderRadius: 999, background: 'var(--sd-track)' }}>
              <div
                style={{
                  width: `${Math.max(0, Math.min(100, todayProgress.pct))}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: todayProgress.pct >= 80 ? 'var(--sd-accent)' : 'var(--sd-warn)',
                  transition: 'width 0.3s',
                }}
              />
            </div>
          )}
          {todayProgress.total > 0 && todayProgress.taken < todayProgress.total && (
            <div
              data-sup="today-hint"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                marginTop: 8,
                padding: '5px 10px',
                borderRadius: 999,
                background: 'var(--sd-warn-soft)',
                border: '1px solid var(--sd-warn-border)',
                fontSize: 11,
                fontWeight: 600,
                lineHeight: 1.3,
              }}
            >
              {L('Сегодня:')} {todayProgress.taken} {L('из')} {todayProgress.total} {L('— день ещё не закрыт')}
            </div>
          )}
        </div>
      </div>

      {missedList.length > 0 && (
        <div
          data-sup="missed-reminder-banner"
          style={{
            ...sx.card,
            border: '1px solid var(--sd-warn-border)',
            background: 'var(--sd-warn-soft)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700 }}>
            {L('⏰ Напоминание прошло, пока приложение было закрыто')}
          </div>
          <div style={{ fontSize: 11, lineHeight: 1.4 }}>
            {missedList.map((m) => `${m.time}`).join(', ')} {L('— пора принять БАДы по плану.')}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {planSubs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  markAllTaken();
                  dismissMissedBanner();
                }}
                style={sx.smallBtn}
              >
                {L('✅ Отметить все принятые')}
              </button>
            )}
            {reminderSettings.snoozeMinutes ? (
              <button type="button" data-sup="snooze-missed" onClick={snoozeMissedReminders} style={sx.smallBtn}>
                {LF('Отложить на {n} мин', { n: reminderSettings.snoozeMinutes })}
              </button>
            ) : null}
            <button type="button" onClick={dismissMissedBanner} style={sx.smallBtn}>
              {L('Скрыть')}
            </button>
          </div>
        </div>
      )}

      {/* Tab pills */}
      <div className="sd-tabs" role="group" aria-label={L('Разделы дневника поддержки')}>
        {(
          [
            ['today', L('📋 Сегодня')],
            ['week', L('📅 Неделя')],
            ['history', L('📊 История')],
            ['stats', L('📈 Статистика')],
            ['complaints', L('🩺 Жалобы')],
            ['compliance', L('✅ Комплаенс')],
          ] as const
        ).map(([id, label]) => (
          <button
            type="button"
            key={id}
            className="support-pill sd-tab"
            data-active={tab === id}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            style={sx.pill(tab === id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ═══════════════ TODAY TAB ═══════════════ */}
      {tab === 'today' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Date + Mood */}
          <div style={{ ...sx.card, padding: '16px' }}>
            <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: -0.2, marginBottom: 10 }}>
              {dayName(today)}, {formatDate(today)}
            </div>
            <div style={sx.sectionTitle}>{L('Самочувствие')}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {MOOD_OPTIONS.map((m) => (
                <button
                  type="button"
                  key={m.level}
                  aria-label={L(m.label)}
                  aria-pressed={mood === m.level}
                  onClick={() => setMoodForToday(m.level)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '10px 0 8px',
                    borderRadius: 14,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    minHeight: 64,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    border: mood === m.level ? '1px solid var(--sd-accent)' : '1px solid var(--sd-border-soft)',
                    background: mood === m.level ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
                    textAlign: 'center',
                    transition: 'background-color 0.15s, border-color 0.15s',
                  }}
                >
                  <span style={{ fontSize: 20, lineHeight: 1 }}>{m.icon}</span>
                  <span
                    style={{
                      fontSize: 9.5,
                      color: 'var(--sd-text)',
                      fontWeight: 600,
                      lineHeight: 1.15,
                      textAlign: 'center',
                    }}
                  >
                    {L(m.label)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Batch buttons */}
          {planSubs.length > 0 && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={markAllTaken}
                style={{
                  flex: 1,
                  padding: '11px 8px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  minHeight: 48,
                  border: '1px solid var(--sd-accent-border)',
                  background: 'var(--sd-accent-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                {L('✅ Все приняты')}
              </button>
              <button
                type="button"
                onClick={markAllNotTaken}
                style={{
                  flex: 1,
                  padding: '11px 8px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  minHeight: 48,
                  border: '1px solid var(--sd-danger-border)',
                  background: 'var(--sd-danger-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                {L('✕ Сбросить все')}
              </button>
            </div>
          )}

          {/* Substance list: план + ручные вещества */}
          {planSubs.length === 0 && extraSubIds.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', ...sx.card }}>
              <div style={{ fontSize: 30, marginBottom: 8 }}>📋</div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{L('Нет активного плана поддержки')}</div>
              <div style={{ fontSize: 11, marginTop: 6, lineHeight: 1.45 }}>
                {L('Перейдите в 🧮 Калькулятор и выполните расчёт')}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {planSubs.length === 0 && (
                <div style={{ ...sx.card, fontSize: 11, lineHeight: 1.45 }}>
                  {L('Активный план не выбран — ниже вещества, добавленные вручную.')}
                </div>
              )}
              {planSubs.length > 0 && (
                <input
                  type="text"
                  value={filterSub}
                  onChange={(e) => setFilterSub(e.target.value)}
                  placeholder={L('🔍 Поиск вещества…')}
                  style={sx.input}
                />
              )}
              {(filterSub && planSubs.length > 0
                ? visibleSubs.filter((id) => getName(id).toLowerCase().includes(filterSub.toLowerCase()))
                : visibleSubs
              ).map((subId: string) => {
                const cat = getCat(subId);
                const name = getName(subId);
                const isExtra = !planSubs.includes(subId);
                const dose = cat?.dosage?.mg ? formatDoseFromMg(subId, cat.dosage.mg) : '';
                const timing = cat?.dosage?.timing || '';
                const si = todayEntry?.substances[subId] || { taken: false };
                const taken = !!si.taken;
                const units = intakeDoseUnits(si);
                const hasDoses = !!(si.doses && si.doses.length > 0);
                const showSE = showSideEffects[subId] || false;
                const expanded = taken || !!expandedSubs[subId];
                const slotIcon = (ts?: TimeSlot) => {
                  const slot = TIME_SLOTS.find((t) => t.id === (ts || (timing ? timing.toLowerCase() : '')));
                  return slot ? slot.icon : '';
                };
                const usedSlots = new Set((si.doses || []).map((d) => d.slot));

                return (
                  <div
                    key={subId}
                    className="sd-subcard"
                    style={{
                      borderRadius: 14,
                      overflow: 'hidden',
                      transition: 'border-color 0.15s, background-color 0.15s',
                      background: taken ? 'var(--sd-card-taken)' : 'var(--sd-card)',
                      border: '1px solid ' + (taken ? 'var(--sd-accent-border)' : 'var(--sd-border-soft)'),
                      boxShadow: taken ? 'inset 3px 0 0 var(--sd-accent)' : 'var(--sd-shadow)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'stretch' }}>
                      <button
                        type="button"
                        aria-pressed={taken}
                        onClick={() => toggleTaken(subId)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '12px 14px',
                          cursor: 'pointer',
                          border: 'none',
                          background: 'transparent',
                          textAlign: 'left',
                          fontFamily: 'inherit',
                          minHeight: 52,
                        }}
                      >
                        <div
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 9,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 13,
                            fontWeight: 800,
                            flexShrink: 0,
                            transition: 'background-color 0.15s',
                            background: taken ? 'var(--sd-accent-solid)' : 'var(--sd-card-hover)',
                            color: taken ? 'var(--sd-on-accent)' : 'var(--sd-text)',
                            border: '1px solid ' + (taken ? 'var(--sd-accent)' : 'var(--sd-border)'),
                          }}
                        >
                          {taken ? '✓' : '○'}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: 'var(--sd-text)',
                              lineHeight: 1.3,
                            }}
                          >
                            {name}
                            {isExtra && (
                              <span
                                style={{
                                  fontSize: 9,
                                  fontWeight: 700,
                                  padding: '2px 6px',
                                  borderRadius: 999,
                                  background: 'var(--sd-purple-soft)',
                                  border: '1px solid var(--sd-purple-border)',
                                  color: 'var(--sd-text)',
                                  marginLeft: 6,
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {L('· вручную')}
                              </span>
                            )}
                          </div>
                          {(dose || timing) && (
                            <div style={{ fontSize: 11, color: 'var(--sd-text)', marginTop: 3, lineHeight: 1.35 }}>
                              {dose}
                              {dose && timing ? ' · ' : ''}
                              {slotIcon()} {timing}
                            </div>
                          )}
                        </div>
                        {taken && (
                          <span
                            style={{
                              fontSize: 10,
                              color: 'var(--sd-text)',
                              fontWeight: 800,
                              whiteSpace: 'nowrap',
                              padding: '4px 8px',
                              borderRadius: 999,
                              background: 'var(--sd-card-soft)',
                              border: '1px solid var(--sd-accent-border)',
                            }}
                          >
                            {hasDoses ? `${units.taken}/${units.total}` : L('принято')}
                          </span>
                        )}
                      </button>
                      {!taken && (
                        <button
                          type="button"
                          aria-label={LF('Дозы и побочные эффекты: {name}', { name })}
                          aria-expanded={expanded}
                          onClick={() => setExpandedSubs((prev) => ({ ...prev, [subId]: !prev[subId] }))}
                          style={{
                            minWidth: 44,
                            minHeight: 52,
                            border: 'none',
                            borderLeft: '1px solid var(--sd-border-soft)',
                            background: 'transparent',
                            color: 'var(--sd-text)',
                            cursor: 'pointer',
                            fontSize: 15,
                            fontFamily: 'inherit',
                          }}
                        >
                          ⚙
                        </button>
                      )}
                    </div>

                    {expanded && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          padding: '12px 14px 14px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          borderTop: '1px solid var(--sd-border-soft)',
                        }}
                      >
                        {/* F-03: слоты доз (например, утро/вечер) */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ fontSize: 11, fontWeight: 600 }}>
                              {L('Приёмы по слотам')}
                              {hasDoses ? ` (${units.taken}/${units.total})` : ''}
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {(si.doses || []).map((d) => {
                                const meta = TIME_SLOTS.find((t) => t.id === d.slot);
                                return (
                                  <span key={d.slot} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                                    <button
                                      type="button"
                                      aria-pressed={d.taken}
                                      onClick={() => setDoseSlot(subId, d.slot, 'toggle')}
                                      style={{
                                        padding: '8px 12px',
                                        borderRadius: 12,
                                        fontSize: 11,
                                        cursor: 'pointer',
                                        fontFamily: 'inherit',
                                        border:
                                          '1px solid ' +
                                          (d.taken ? 'var(--sd-accent-border)' : 'var(--sd-border-soft)'),
                                        background: d.taken ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
                                        color: 'var(--sd-text)',
                                        fontWeight: d.taken ? 700 : 500,
                                        minHeight: 44,
                                      }}
                                    >
                                      {d.taken ? '✓ ' : '○ '}
                                      {meta ? `${meta.icon} ${L(meta.label)}` : d.slot}
                                      {d.dose ? ` · ${d.dose}` : ''}
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={LF('Убрать слот {slot}', { slot: meta ? L(meta.label) : d.slot })}
                                      onClick={() => setDoseSlot(subId, d.slot, 'remove')}
                                      style={{
                                        minWidth: 44,
                                        minHeight: 44,
                                        border: '1px solid var(--sd-border-soft)',
                                        borderRadius: 12,
                                        background: 'var(--sd-card-soft)',
                                        color: 'var(--sd-text)',
                                        cursor: 'pointer',
                                        fontFamily: 'inherit',
                                        fontSize: 13,
                                      }}
                                    >
                                      ✕
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {TIME_SLOTS.filter((t) => !usedSlots.has(t.id)).map((t) => (
                                <button
                                  type="button"
                                  key={t.id}
                                  onClick={() => setDoseSlot(subId, t.id, 'add')}
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 12,
                                    fontSize: 11,
                                    cursor: 'pointer',
                                    fontFamily: 'inherit',
                                    border: '1px dashed var(--sd-border)',
                                    background: 'var(--sd-card-soft)',
                                    color: 'var(--sd-text)',
                                    minHeight: 44,
                                  }}
                                >
                                  ＋ {t.icon} {L(t.label)}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div style={{ height: 1, background: 'var(--sd-border-soft)' }} />

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ fontSize: 11, fontWeight: 600 }}>{L('Время приёма')}</div>
                            <div style={{ display: 'flex', gap: mobile ? 6 : 4, flexWrap: 'wrap' }}>
                              {TIME_SLOTS.map((ts) => (
                                <button
                                  type="button"
                                  key={ts.id}
                                  aria-pressed={si.timeSlot === ts.id}
                                  onClick={() =>
                                    setSubState(today, subId, {
                                      timeSlot: si.timeSlot === ts.id ? undefined : ts.id,
                                    })
                                  }
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 12,
                                    fontSize: 11,
                                    cursor: 'pointer',
                                    fontFamily: 'inherit',
                                    border:
                                      '1px solid ' +
                                      (si.timeSlot === ts.id ? 'var(--sd-accent-border)' : 'var(--sd-border-soft)'),
                                    background: si.timeSlot === ts.id ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
                                    color: 'var(--sd-text)',
                                    fontWeight: si.timeSlot === ts.id ? 700 : 500,
                                    minHeight: 44,
                                  }}
                                >
                                  {ts.icon} {L(ts.label)}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {L('Факт. доза:')}
                          </span>
                          <input
                            type="text"
                            value={si.dose !== undefined ? si.dose : dose || ''}
                            onChange={(e) => setSubState(today, subId, { dose: e.target.value })}
                            placeholder={L('напр. 600 мг')}
                            style={{ ...sx.input, flex: 1, minHeight: 44 }}
                          />
                        </div>

                        <button
                          type="button"
                          aria-expanded={showSE}
                          onClick={() => setShowSideEffects({ ...showSideEffects, [subId]: !showSE })}
                          style={{
                            alignSelf: 'flex-start',
                            padding: '8px 12px',
                            borderRadius: 12,
                            fontSize: 11,
                            fontWeight: 600,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            border: '1px solid ' + (showSE ? 'var(--sd-danger-border)' : 'var(--sd-border-soft)'),
                            background: showSE ? 'var(--sd-danger-soft)' : 'var(--sd-card-soft)',
                            color: 'var(--sd-text)',
                            minHeight: 44,
                          }}
                        >
                          {showSE ? L('✕ Скрыть побочки') : L('⚠ Побочные эффекты')}
                        </button>
                        {showSE && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {SIDE_EFFECTS.map((eff) => {
                              const active = si.sideEffects?.includes(eff) || false;
                              return (
                                <button
                                  type="button"
                                  key={eff}
                                  aria-pressed={active}
                                  onClick={() => toggleSideEffect(subId, eff)}
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 12,
                                    fontSize: 11,
                                    cursor: 'pointer',
                                    fontFamily: 'inherit',
                                    border:
                                      '1px solid ' + (active ? 'var(--sd-danger-border)' : 'var(--sd-border-soft)'),
                                    background: active ? 'var(--sd-danger-border)' : 'var(--sd-card-soft)',
                                    color: 'var(--sd-text)',
                                    fontWeight: active ? 700 : 500,
                                    minHeight: 44,
                                  }}
                                >
                                  {active ? '✓ ' : ''}
                                  {L(eff)}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {isExtra && (
                          <button
                            type="button"
                            onClick={() => removeSubFromToday(subId)}
                            style={{
                              alignSelf: 'flex-start',
                              padding: '8px 12px',
                              borderRadius: 12,
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: 'pointer',
                              fontFamily: 'inherit',
                              border: '1px solid var(--sd-purple-border)',
                              background: 'var(--sd-purple-soft)',
                              color: 'var(--sd-text)',
                              minHeight: 44,
                            }}
                          >
                            {L('🗑 Убрать из дня')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* PDF (F-06: диапазон берётся из «Статистики», по умолчанию — весь дневник) */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-sup-io="print-diary"
                  onClick={handlePrintDiary}
                  style={{
                    flex: 1,
                    padding: '11px 14px',
                    borderRadius: 12,
                    border: '1px solid var(--sd-info-border)',
                    background: 'var(--sd-info-soft)',
                    color: 'var(--sd-text)',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    minHeight: 48,
                  }}
                >
                  📄 PDF
                </button>
              </div>

              {/* 🏋️ Комплаенс тренировочных миксов и пресетов */}
              {(() => {
                const mixes = readDiaryMixes().slice(0, 5);
                if (mixes.length === 0) return null;
                const todayMix = todayEntry?.mixIntake || {};
                const PHASE_META: Record<string, { label: string; icon: string }> = {
                  pre: { label: L('До тренировки'), icon: '🔥' },
                  intra: { label: L('Во время'), icon: '💧' },
                  post: { label: L('После тренировки'), icon: '🍗' },
                };
                return (
                  <div style={sx.card}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 6,
                        gap: 8,
                      }}
                    >
                      <div style={sx.sectionTitle}>{L('🏋️ Миксы и пресеты — приём к тренировке')}</div>
                      <span style={{ fontSize: 10, color: 'var(--sd-purple)', fontWeight: 600 }}>
                        {L('неделя:')} {mixComplianceWeek}%
                      </span>
                    </div>
                    <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginBottom: 6 }}>
                      {L('Отмечайте приём фаз микса, как указано в составе: до/во время/после тренировки.')}
                    </div>
                    {mixes.map((mix) => {
                      const phases = mixPhasesOf(mix);
                      const takenPhases = todayMix[mix.id] || {};
                      const anyTaken = phases.some((p) => takenPhases[p]);
                      return (
                        <div
                          key={mix.id}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 10,
                            marginBottom: 4,
                            background: anyTaken ? 'var(--sd-purple-soft)' : 'var(--sd-card-soft)',
                            border: '1px solid ' + (anyTaken ? 'var(--sd-purple-border)' : 'var(--sd-border-soft)'),
                          }}
                        >
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: 'var(--sd-text-strong)',
                              marginBottom: 4,
                            }}
                          >
                            {mix.kind === 'preset' ? '🧪' : '💪'} {mix.title}
                            <span style={{ fontSize: 9, color: 'var(--sd-text-dim)', fontWeight: 400 }}>
                              {' '}
                              · {mix.date}
                            </span>
                          </div>
                          {phases.length === 0 ? (
                            <div style={{ fontSize: 9, color: 'var(--sd-text-dim)' }}>
                              {L('Фазы приёма не указаны в составе')}
                            </div>
                          ) : (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                              {phases.map((p) => {
                                const meta = PHASE_META[p];
                                const active = !!takenPhases[p];
                                return (
                                  <button
                                    type="button"
                                    key={p}
                                    aria-pressed={active}
                                    onClick={() => toggleMixPhase(mix.id, p)}
                                    style={{
                                      padding: '8px 12px',
                                      borderRadius: 10,
                                      cursor: 'pointer',
                                      fontFamily: 'inherit',
                                      border: 'none',
                                      fontSize: 11,
                                      background: active ? 'var(--sd-purple-border)' : 'var(--sd-card-soft)',
                                      color: active ? 'var(--sd-purple)' : 'var(--sd-text-mid)',
                                      fontWeight: active ? 700 : 400,
                                      minHeight: 44,
                                    }}
                                  >
                                    {active ? '✓ ' : ''}
                                    {meta.icon} {L(meta.label)}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Напоминания + умный анализ слабых дней недели */}
              <div style={sx.card}>
                <div style={sx.sectionTitle}>{L('⏰ Напоминания')}</div>
                {reminderPermission === 'denied' && !nativePlatform && (
                  <div
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: 'var(--sd-danger-soft)',
                      border: '1px solid var(--sd-danger-border)',
                      marginBottom: 8,
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--sd-danger)' }}>
                      {L('⚠ Уведомления заблокированы в браузере')}
                    </div>
                    <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 2 }}>
                      {L('Разрешите уведомления в настройках сайта')}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  role="switch"
                  aria-checked={reminderSettings.enabled}
                  data-sup-reminder-toggle=""
                  aria-label={L('Включить напоминания о приёме')}
                  onClick={enablePrimaryReminders}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    width: '100%',
                    marginBottom: 8,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: reminderSettings.enabled
                      ? '1px solid var(--sd-accent-border)'
                      : '1px solid var(--sd-border)',
                    background: reminderSettings.enabled ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    minHeight: 44,
                  }}
                >
                  <span style={{ fontSize: 12, color: 'var(--sd-text-soft)' }}>
                    {L('Включить напоминания о приёме')}
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: reminderSettings.enabled ? 'var(--sd-accent)' : 'var(--sd-text-dim)',
                    }}
                  >
                    {reminderSettings.enabled ? L('Вкл') : L('Выкл')}
                  </span>
                </button>

                {reminderSettings.enabled && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <label style={{ fontSize: 12, color: 'var(--sd-text-dim)' }} htmlFor="sup-rem-time">
                      {L('Время:')}
                    </label>
                    <input
                      id="sup-rem-time"
                      type="time"
                      value={reminderSettings.time}
                      onChange={(e) =>
                        setReminderSettings((cur) => ({
                          ...cur,
                          time: normalizeSupReminderTime(e.target.value, cur.time),
                        }))
                      }
                      style={{ ...sx.input, width: 'auto', minHeight: 44 }}
                    />
                    <button type="button" onClick={() => testNotification(L('Пора принять БАДы!'))} style={sx.smallBtn}>
                      {L('Тест')}
                    </button>
                  </div>
                )}

                {reminderSettings.enabled && (
                  <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 6 }}>
                    {desktopPlatform
                      ? nativeSchedule === null
                        ? pick(
                            locale,
                            '⏳ Планируем напоминания в Планировщике Windows…',
                            '⏳ Scheduling reminders in Windows Task Scheduler…',
                          )
                        : nativeSchedule.scheduled > 0
                          ? pick(
                              locale,
                              `✅ Системные напоминания Windows запланированы (${nativeSchedule.scheduled}) — работают в фоне`,
                              `✅ Windows system reminders scheduled (${nativeSchedule.scheduled}) — they work in the background`,
                            )
                          : pick(
                              locale,
                              '⏳ Не удалось поставить напоминания в Планировщике Windows — проверьте задачи приложения',
                              '⏳ Could not schedule reminders in Windows Task Scheduler — check the app tasks',
                            )
                      : nativePlatform
                        ? nativeSchedule && nativeSchedule.scheduled > 0
                          ? LF('✅ Системные напоминания APK запланированы ({n}) — работают в фоне', {
                              n: nativeSchedule.scheduled,
                            })
                          : L('⏳ Разрешите уведомления в настройках приложения — иначе напоминание не сработает')
                        : reminderPermission === 'granted'
                          ? LF('✅ Установлено на {time} · {countdown}', {
                              time: primaryReminderTime,
                              countdown: supReminderCountdown(
                                nextSupportReminderFire(reminderSettings, primaryReminderTime, new Date()) ||
                                  new Date(),
                                new Date(),
                                locale,
                              ),
                            })
                          : L('⏳ Разрешите уведомления — иначе напоминание не сработает')}
                  </div>
                )}

                {reminderSettings.enabled && (
                  <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 6 }}>
                    {desktopPlatform
                      ? pick(
                          locale,
                          '💡 Windows: системные напоминания планирует Планировщик задач — в установленной версии они работают и при закрытом приложении.',
                          '💡 Windows: system reminders are scheduled by Task Scheduler — in the installed version they work even when the app is closed.',
                        )
                      : nativePlatform
                        ? L('💡 APK: системные ежедневные уведомления не зависят от открытого приложения.')
                        : L(
                            '💡 Работает, пока приложение открыто; при следующем открытии покажем пропущенное напоминание.',
                          )}
                  </div>
                )}

                {/* medTimer: остаток/срок годности, выходной режим, окно-интервал, snooze */}
                {reminderSettings.enabled && (
                  <div
                    data-sup="medtimer-settings"
                    style={{
                      ...sx.card,
                      marginTop: 10,
                      background: 'var(--sd-card-soft)',
                      border: '1px solid var(--sd-border-soft)',
                      boxShadow: 'none',
                    }}
                  >
                    <div style={sx.sectionTitle}>{L('Остаток, срок годности и окна')}</div>
                    <SupMedTimerBadges settings={reminderSettings} />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <div style={{ flex: '1 1 88px', minWidth: 0 }}>
                        <label htmlFor="sup-refill-amount" style={medFieldLabel}>
                          {L('Остаток')}
                        </label>
                        <input
                          id="sup-refill-amount"
                          data-sup="refill-amount"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={reminderSettings.refill ? String(reminderSettings.refill.amount) : ''}
                          onChange={(e) => setRefillAmount(e.target.value)}
                          placeholder="—"
                          style={sx.input}
                        />
                      </div>
                      <div style={{ flex: '1 1 88px', minWidth: 0 }}>
                        <label htmlFor="sup-refill-threshold" style={medFieldLabel}>
                          {L('Порог')}
                        </label>
                        <input
                          id="sup-refill-threshold"
                          data-sup="refill-threshold"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          disabled={!reminderSettings.refill}
                          value={reminderSettings.refill ? String(reminderSettings.refill.threshold) : ''}
                          onChange={(e) => setRefillThreshold(e.target.value)}
                          placeholder="0"
                          style={{ ...sx.input, opacity: reminderSettings.refill ? 1 : 0.6 }}
                        />
                      </div>
                      <div style={{ flex: '1 1 88px', minWidth: 0 }}>
                        <label htmlFor="sup-refill-unit" style={medFieldLabel}>
                          {L('Единица')}
                        </label>
                        <input
                          id="sup-refill-unit"
                          data-sup="refill-unit"
                          type="text"
                          maxLength={16}
                          disabled={!reminderSettings.refill}
                          value={reminderSettings.refill?.unit ?? ''}
                          onChange={(e) => setRefillUnit(e.target.value)}
                          placeholder={L('таб.')}
                          style={{ ...sx.input, opacity: reminderSettings.refill ? 1 : 0.6 }}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                        <label htmlFor="sup-expiry-date" style={medFieldLabel}>
                          {L('Срок годности')}
                        </label>
                        <input
                          id="sup-expiry-date"
                          data-sup="expiry-date"
                          type="date"
                          value={reminderSettings.expiresAt ?? ''}
                          onChange={(e) => setExpiryDate(e.target.value)}
                          style={sx.input}
                        />
                      </div>
                      <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                        <label htmlFor="sup-snooze-minutes" style={medFieldLabel}>
                          {L('Отложить (snooze), мин')}
                        </label>
                        <input
                          id="sup-snooze-minutes"
                          data-sup="snooze-minutes"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={240}
                          value={reminderSettings.snoozeMinutes ?? ''}
                          onChange={(e) => setSnoozeMinutes(e.target.value)}
                          placeholder="—"
                          style={sx.input}
                        />
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--sd-text-soft)', marginTop: 10, fontWeight: 600 }}>
                      {L('Выходные дни')}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--sd-text-dim)', marginTop: 2 }}>
                      {L('В выбранные дни напоминание внутри окна переносится на его конец.')}
                    </div>
                    <div
                      role="group"
                      aria-label={L('Дни выходного режима')}
                      style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}
                    >
                      {WEEK_DAYS.map((d) => {
                        const active = (reminderSettings.weekendDays ?? []).includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            data-sup-weekend-day={d.id}
                            aria-pressed={active}
                            onClick={() => toggleWeekendDay(d.id)}
                            style={{
                              flex: '1 1 36px',
                              minWidth: 44,
                              minHeight: 44,
                              borderRadius: 10,
                              cursor: 'pointer',
                              fontFamily: 'inherit',
                              fontSize: 11,
                              fontWeight: 700,
                              background: active ? 'var(--sd-accent-soft)' : 'var(--sd-card)',
                              border: active ? '1px solid var(--sd-accent-border)' : '1px solid var(--sd-border)',
                              color: active ? 'var(--sd-accent)' : 'var(--sd-text-soft)',
                            }}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <div style={{ flex: '1 1 110px', minWidth: 0 }}>
                        <label htmlFor="sup-weekend-start" style={medFieldLabel}>
                          {L('Окно с')}
                        </label>
                        <input
                          id="sup-weekend-start"
                          data-sup="weekend-start"
                          type="time"
                          value={reminderSettings.weekendStart ?? ''}
                          onChange={(e) => setWeekendTime('weekendStart', e.target.value)}
                          style={sx.input}
                        />
                      </div>
                      <div style={{ flex: '1 1 110px', minWidth: 0 }}>
                        <label htmlFor="sup-weekend-end" style={medFieldLabel}>
                          {L('Окно до')}
                        </label>
                        <input
                          id="sup-weekend-end"
                          data-sup="weekend-end"
                          type="time"
                          value={reminderSettings.weekendEnd ?? ''}
                          onChange={(e) => setWeekendTime('weekendEnd', e.target.value)}
                          style={sx.input}
                        />
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--sd-text-soft)', marginTop: 10, fontWeight: 600 }}>
                      {L('Окно-интервал')}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--sd-text-dim)', marginTop: 2 }}>
                      {L('Каждые N часов внутри окна (шаг 1–24 ч); пусто — выкл.')}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                      <div style={{ flex: '1 1 96px', minWidth: 0 }}>
                        <label htmlFor="sup-window-start" style={medFieldLabel}>
                          {L('С')}
                        </label>
                        <input
                          id="sup-window-start"
                          data-sup="window-start"
                          type="time"
                          value={reminderSettings.windowStart ?? ''}
                          onChange={(e) => setWindowTime('windowStart', e.target.value)}
                          style={sx.input}
                        />
                      </div>
                      <div style={{ flex: '1 1 96px', minWidth: 0 }}>
                        <label htmlFor="sup-window-end" style={medFieldLabel}>
                          {L('До')}
                        </label>
                        <input
                          id="sup-window-end"
                          data-sup="window-end"
                          type="time"
                          value={reminderSettings.windowEnd ?? ''}
                          onChange={(e) => setWindowTime('windowEnd', e.target.value)}
                          style={sx.input}
                        />
                      </div>
                      <div style={{ flex: '1 1 96px', minWidth: 0 }}>
                        <label htmlFor="sup-window-every" style={medFieldLabel}>
                          {L('Каждые, ч')}
                        </label>
                        <input
                          id="sup-window-every"
                          data-sup="window-every-hours"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={24}
                          value={reminderSettings.windowEveryHours ?? ''}
                          onChange={(e) => setWindowEveryHours(e.target.value)}
                          placeholder="—"
                          style={sx.input}
                        />
                      </div>
                    </div>
                    {(() => {
                      const slotDates = windowedSlots(reminderSettings, new Date());
                      if (slotDates.length === 0) return null;
                      const times = slotDates.map(
                        (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
                      );
                      return (
                        <div
                          data-sup="window-slots-preview"
                          style={{ fontSize: 10, color: 'var(--sd-text-dim)', marginTop: 6 }}
                        >
                          {LF('Слоты окна: {list}', { list: times.join(', ') })}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div
                  style={{
                    ...sx.card,
                    marginTop: 10,
                    background: 'var(--sd-card-soft)',
                    border: '1px solid var(--sd-border-soft)',
                    boxShadow: 'none',
                  }}
                >
                  <div style={sx.sectionTitle}>{L('🧠 Умные напоминания')}</div>
                  <div style={{ fontSize: 11, color: 'var(--sd-text-dim)', marginBottom: 8 }}>
                    {L('Анализ пропусков за 14 дней по дням недели:')}
                  </div>
                  {smartReminderAnalysis.length > 0 ? (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                      {smartReminderAnalysis.map((p) => (
                        <div
                          key={p.weekday}
                          style={{
                            padding: '6px 12px',
                            borderRadius: 8,
                            background: 'var(--sd-info-soft)',
                            border: '1px solid var(--sd-info-border)',
                            color: 'var(--sd-info)',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        >
                          {p.label}
                          {L(': пропуск')} {Math.round(p.missRate * 100)}% ({p.missed} {L('из')} {p.total})
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 10, color: 'var(--sd-text-dim)', marginBottom: 8 }}>
                      {L('Явных слабых дней недели не найдено — пропусков мало или пока нет данных.')}
                    </div>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={reminderSettings.smartEnabled}
                    data-sup-smart-toggle=""
                    onClick={() => setReminderSettings((cur) => ({ ...cur, smartEnabled: !cur.smartEnabled }))}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: reminderSettings.smartEnabled
                        ? '1px solid var(--sd-info-border)'
                        : '1px solid var(--sd-border)',
                      background: reminderSettings.smartEnabled ? 'var(--sd-info-soft)' : 'var(--sd-card-soft)',
                      color: 'var(--sd-text-soft)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      minHeight: 44,
                    }}
                  >
                    <span>{L('Второе напоминание')}</span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: reminderSettings.smartEnabled ? 'var(--sd-info)' : 'var(--sd-text-dim)',
                      }}
                    >
                      {reminderSettings.smartEnabled ? L('Вкл') : L('Выкл')}
                    </span>
                  </button>
                  {reminderSettings.smartEnabled && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <label style={{ fontSize: 12, color: 'var(--sd-text-dim)' }} htmlFor="sup-smart-time">
                        {L('Время второго напоминания:')}
                      </label>
                      <input
                        id="sup-smart-time"
                        type="time"
                        value={reminderSettings.smartTime}
                        onChange={(e) =>
                          setReminderSettings((cur) => ({
                            ...cur,
                            smartTime: normalizeSupReminderTime(e.target.value, cur.smartTime),
                          }))
                        }
                        style={{ ...sx.input, width: 'auto', minHeight: 44 }}
                      />
                      <button
                        type="button"
                        onClick={() => testNotification(L('Напоминание: пора принять БАДы!'))}
                        style={sx.smallBtn}
                      >
                        {L('Тест')}
                      </button>
                    </div>
                  )}
                  {reminderSettings.smartEnabled &&
                    (desktopPlatform
                      ? nativeSchedule &&
                        nativeSchedule.scheduled === 0 && (
                          <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 6 }}>
                            {pick(
                              locale,
                              '⏳ Не удалось поставить напоминание в Планировщике Windows — проверьте задачи приложения',
                              '⏳ Could not schedule the reminder in Windows Task Scheduler — check the app tasks',
                            )}
                          </div>
                        )
                      : nativePlatform
                        ? nativeSchedule?.scheduled === 0 && (
                            <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 6 }}>
                              {L('⏳ Разрешите уведомления в настройках приложения — иначе напоминание не сработает')}
                            </div>
                          )
                        : reminderPermission !== 'granted' && (
                            <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 6 }}>
                              {L('⏳ Разрешите уведомления — иначе напоминание не сработает')}
                            </div>
                          ))}
                  <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 6 }}>
                    {L(
                      'Даты дневника без времени, поэтому час пропуска не определяется — выберите удобное время сами.',
                    )}
                  </div>
                </div>

                {/* F-17: напоминания по слотам приёма — только пользовательские времена */}
                <div
                  data-sup="slot-reminders"
                  style={{
                    ...sx.card,
                    marginTop: 10,
                    background: 'var(--sd-card-soft)',
                    border: '1px solid var(--sd-border-soft)',
                    boxShadow: 'none',
                  }}
                >
                  <div style={sx.sectionTitle}>{L('⏱ Напоминания по слотам приёма')}</div>
                  <div style={{ fontSize: 10, color: 'var(--sd-text-dim)', marginBottom: 6 }}>
                    {L('Время задаёте вы; интервалы из каталога не додумываются.')}
                  </div>
                  <button
                    type="button"
                    data-sup-slot-reminders-toggle=""
                    aria-expanded={slotEditorOpen}
                    onClick={() => setSlotEditorOpen((v) => !v)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: slotEditorOpen ? '1px solid var(--sd-accent-border)' : '1px solid var(--sd-border)',
                      background: slotEditorOpen ? 'var(--sd-accent-soft)' : 'var(--sd-card-soft)',
                      color: 'var(--sd-text-soft)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      minHeight: 44,
                    }}
                  >
                    <span>{slotEditorOpen ? L('Скрыть настройку') : L('Настроить время слотов')}</span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: activeSlotTimesCount > 0 ? 'var(--sd-accent)' : 'var(--sd-text-dim)',
                      }}
                    >
                      {activeSlotTimesCount > 0 ? LF('вкл: {n}', { n: activeSlotTimesCount }) : L('выкл')}
                    </span>
                  </button>
                  {slotEditorOpen && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                      {TIME_SLOTS.map((slot) => {
                        const value = reminderSettings.slotReminders?.[slot.id] || '';
                        return (
                          <div
                            key={slot.id}
                            style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
                          >
                            <label
                              htmlFor={`sup-slot-time-${slot.id}`}
                              style={{ fontSize: 11, color: 'var(--sd-text-soft)', minWidth: 64 }}
                            >
                              {slot.icon} {L(slot.label)}
                            </label>
                            <input
                              id={`sup-slot-time-${slot.id}`}
                              type="time"
                              data-sup-slot-time={slot.id}
                              aria-label={LF('Время напоминания: {slot}', { slot: L(slot.label) })}
                              value={value}
                              onChange={(e) => setSlotReminderTime(slot.id, e.target.value)}
                              style={{ ...sx.input, width: 'auto', minHeight: 44 }}
                            />
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                color: value ? 'var(--sd-accent)' : 'var(--sd-text-faint)',
                              }}
                            >
                              {value ? L('вкл') : L('выкл')}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {activeSlotTimesCount > 0 && (
                    <div style={{ fontSize: 9, color: 'var(--sd-text-dim)', marginTop: 6 }}>
                      {desktopPlatform
                        ? nativeSchedule && nativeSchedule.scheduled > 0
                          ? L('✅ Системные напоминания запланированы')
                          : pick(
                              locale,
                              '⏳ Напоминания по слотам не поставлены в Планировщике Windows',
                              '⏳ Slot reminders were not scheduled in Windows Task Scheduler',
                            )
                        : nativePlatform
                          ? nativeSchedule && nativeSchedule.scheduled > 0
                            ? L('✅ Системные напоминания запланированы')
                            : L('⏳ Разрешите уведомления в настройках приложения — иначе напоминание не сработает')
                          : reminderPermission === 'granted'
                            ? L('Напоминания по слотам активны.')
                            : L('⏳ Разрешите уведомления — иначе напоминание не сработает')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {todaySideEffects.length > 0 && (
            <div
              style={{
                ...sx.card,
                padding: '12px 14px',
                border: '1px solid var(--sd-danger-border)',
                background: 'var(--sd-danger-soft)',
                boxShadow: 'none',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 6 }}>
                {L('⚠ Побочные эффекты (')}
                {todaySideEffects.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {todaySideEffects.map((eff) => (
                  <span
                    key={eff}
                    style={{
                      padding: '4px 9px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 600,
                      background: 'var(--sd-card-soft)',
                      border: '1px solid var(--sd-danger-border)',
                    }}
                  >
                    {L(eff)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Add substance (popup card) */}
          <button
            type="button"
            onClick={() => setAddModal(true)}
            style={{
              width: '100%',
              padding: '14px',
              borderRadius: 12,
              cursor: 'pointer',
              fontFamily: 'inherit',
              minHeight: 48,
              border: '1px dashed var(--sd-accent-border)',
              background: 'var(--sd-accent-soft)',
              color: 'var(--sd-text)',
              fontWeight: 700,
              fontSize: 13,
            }}
          >
            {L('+ Добавить вещество (не из плана)')}
          </button>

          {/* Compliance notes */}
          <div style={sx.card}>
            <div style={sx.sectionTitle}>{L('📝 Заметки комплаенса')}</div>
            <textarea
              value={complianceNotes}
              onChange={(e) => {
                complianceDirtyRef.current = true;
                draftRef.current.complianceNotes = e.target.value;
                setComplianceNotes(e.target.value);
                scheduleDraftAutosave();
              }}
              placeholder={L('Причины пропусков, сложности с режимом приёма, на что обратить внимание…')}
              style={sx.textarea}
            />
          </div>

          {/* General notes */}
          <div style={sx.card}>
            <div style={sx.sectionTitle}>{L('📔 Заметки дня')}</div>
            <textarea
              value={notes}
              onChange={(e) => {
                notesDirtyRef.current = true;
                draftRef.current.notes = e.target.value;
                setNotes(e.target.value);
                scheduleDraftAutosave();
              }}
              placeholder={L('Самочувствие, особенности приёма, наблюдения…')}
              style={sx.textarea}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={saveNotes} style={{ ...sx.accentBtn, flex: '1 1 190px', width: 'auto' }}>
              {L('💾 Сохранить заметки')}
            </button>
            <button
              type="button"
              onClick={clearToday}
              style={{
                padding: '10px 14px',
                borderRadius: 12,
                border: '1px solid var(--sd-danger-border)',
                cursor: 'pointer',
                background: 'var(--sd-danger-soft)',
                color: 'var(--sd-text)',
                fontWeight: 700,
                fontSize: 11,
                whiteSpace: 'nowrap',
                fontFamily: 'inherit',
                minHeight: 48,
              }}
            >
              {L('✕ Очистить день')}
            </button>
            {undoStack.length > 0 && (
              <button
                type="button"
                onClick={undoClearToday}
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--sd-accent-border)',
                  cursor: 'pointer',
                  background: 'var(--sd-accent-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: 700,
                  fontSize: 11,
                  whiteSpace: 'nowrap',
                  fontFamily: 'inherit',
                  minHeight: 48,
                }}
              >
                {L('↩ Отменить очистку')}
              </button>
            )}
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, minHeight: 16 }} aria-live="polite">
            {notesSaveState === 'dirty'
              ? L('Есть несохранённые изменения — сохраним автоматически…')
              : notesSaveState === 'saved'
                ? L('✅ Сохранено')
                : ''}
          </div>
        </div>
      )}

      {/* ═══════════════ WEEK TAB ═══════════════ */}
      {tab === 'week' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={sx.card}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{L('📅 Последние 7 дней')}</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', minHeight: 72, padding: '8px 0' }}>
              {historyDays.map((day) => (
                <div
                  key={day.date}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      borderRadius: '6px 6px 0 0',
                      height: Math.max(6, (day.pct / 100) * 52),
                      background:
                        day.pct >= 80 ? 'var(--sd-accent)' : day.pct >= 50 ? 'var(--sd-warn)' : 'var(--sd-danger)',
                      opacity: day.date === today ? 1 : 0.72,
                      transition: 'height 0.2s',
                    }}
                  />
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      color: 'var(--sd-text)',
                    }}
                  >
                    {day.pct}%
                  </div>
                  <div style={{ fontSize: 10, lineHeight: 1.3, textAlign: 'center' }}>
                    {dayOfWeek(day.date)}
                    <br />
                    {formatDate(day.date)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {planSubs.length > 0 && (
            <div style={sx.card}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{L('🧬 Приём по веществам')}</div>
              <div style={{ fontSize: 10, marginBottom: 6 }}>{L('Прокрутите таблицу вправо →')}</div>
              <div className="sd-week-table">
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: mobile ? 10 : 11 }}>
                  <thead>
                    <tr>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '8px 8px',
                          color: 'var(--sd-text)',
                          borderBottom: '1px solid var(--sd-border)',
                          fontSize: 10,
                          fontWeight: 700,
                        }}
                      >
                        {L('Вещество')}
                      </th>
                      {weekViewData.map((d) => (
                        <th
                          key={d.date}
                          style={{
                            textAlign: 'center',
                            padding: '8px 6px',
                            color: 'var(--sd-text)',
                            borderBottom: '1px solid var(--sd-border)',
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        >
                          {dayOfWeek(d.date)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {planSubs.map((subId) => (
                      <tr key={subId}>
                        <td
                          style={{
                            padding: '8px 8px',
                            color: 'var(--sd-text)',
                            fontWeight: 600,
                            borderBottom: '1px solid var(--sd-border-soft)',
                            fontSize: mobile ? 10 : 11,
                          }}
                        >
                          {getName(subId)}
                        </td>
                        {weekViewData.map((d) => {
                          const intake = d.entry?.substances[subId];
                          const taken = !!intake?.taken;
                          const units = intakeDoseUnits(intake);
                          const ts = intake?.timeSlot;
                          return (
                            <td
                              key={d.date}
                              style={{
                                textAlign: 'center',
                                padding: '8px 6px',
                                borderBottom: '1px solid var(--sd-border-soft)',
                                color: 'var(--sd-text)',
                                fontWeight: taken ? 700 : 400,
                                fontSize: 11,
                              }}
                            >
                              {taken
                                ? intake?.doses && intake.doses.length > 0
                                  ? `${units.taken}/${units.total}`
                                  : ts
                                    ? TIME_SLOTS.find((t) => t.id === ts)?.icon || '✓'
                                    : '✓'
                                : '·'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════ HISTORY TAB ═══════════════ */}
      {tab === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={sx.card}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: mobile ? 'minmax(0, 1fr) auto' : 'minmax(0, 1fr) auto auto',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder={L('🔍 Фильтр по веществу…')}
                style={{ ...sx.input, gridColumn: mobile ? '1 / -1' : undefined, minWidth: 0 }}
              />
              <input
                type="date"
                value={historyFilterDate}
                onChange={(e) => setHistoryFilterDate(e.target.value)}
                aria-label={L('Фильтр по дате')}
                style={{ ...sx.input, width: 'auto', minWidth: 0, minHeight: 44 }}
              />
              <button type="button" onClick={() => setHistoryFilterDate('')} style={sx.smallBtn}>
                {L('Сброс')}
              </button>
            </div>
            <div className="sup-io-row" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-sup-io="export-json"
                onClick={() => {
                  const data = JSON.stringify(entries, null, 2);
                  const blob = new Blob([data], { type: 'application/json' });
                  void shareOrDownload(blob, `support-diary-${localIsoDate()}.json`);
                }}
                style={{
                  flex: '1 1 100px',
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid var(--sd-info-border)',
                  background: 'var(--sd-info-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  minHeight: 48,
                }}
              >
                📥 JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  // BOM — иначе Excel открывает кириллицу кракозябрами
                  const blob = new Blob(['\uFEFF' + buildDiaryCsv(entries)], { type: 'text/csv' });
                  void shareOrDownload(blob, `support-diary-${localIsoDate()}.csv`);
                }}
                style={{
                  flex: '1 1 100px',
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid var(--sd-accent-border)',
                  background: 'var(--sd-accent-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  minHeight: 48,
                }}
              >
                📥 CSV
              </button>
              <label
                data-sup-io="import-json"
                style={{
                  flex: '1 1 100px',
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid var(--sd-purple-border)',
                  background: 'var(--sd-purple-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  minHeight: 48,
                  textAlign: 'center',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {L('📤 Импорт JSON')}
                <input
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    handleImportFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <label
                data-sup-io="import-csv"
                style={{
                  flex: '1 1 100px',
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid var(--sd-purple-border)',
                  background: 'var(--sd-purple-soft)',
                  color: 'var(--sd-text)',
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  minHeight: 48,
                  textAlign: 'center',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {L('📤 Импорт CSV')}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    handleImportFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={useReplaceImport}
              data-sup-import-replace=""
              onClick={() => setUseReplaceImport((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                width: '100%',
                marginTop: 8,
                padding: '8px 12px',
                borderRadius: 12,
                border: useReplaceImport ? '1px solid var(--sd-danger-border)' : '1px solid var(--sd-border)',
                background: useReplaceImport ? 'var(--sd-danger-soft)' : 'var(--sd-card-soft)',
                color: 'var(--sd-text)',
                fontSize: 11,
                cursor: 'pointer',
                fontFamily: 'inherit',
                minHeight: 48,
              }}
            >
              <span>{L('Заменить дневник целиком (иначе — объединить по датам)')}</span>
              <span style={{ fontWeight: 700, color: useReplaceImport ? 'var(--sd-danger)' : 'var(--sd-text-dim)' }}>
                {useReplaceImport ? L('Вкл') : L('Выкл')}
              </span>
            </button>
            {useReplaceImport && (
              <div style={{ fontSize: 10, color: 'var(--sd-danger)', marginTop: 6 }}>
                {L('Все текущие записи дневника будут заменены содержимым файла.')}
              </div>
            )}
            {importMsg && (
              <div
                role="status"
                style={{
                  marginTop: 8,
                  padding: '9px 12px',
                  borderRadius: 10,
                  fontSize: 11,
                  fontWeight: 600,
                  background: importMsg.ok ? 'var(--sd-accent-soft)' : 'var(--sd-danger-soft)',
                  border: importMsg.ok ? '1px solid var(--sd-accent-border)' : '1px solid var(--sd-danger-border)',
                  color: importMsg.ok ? 'var(--sd-accent)' : 'var(--sd-danger)',
                }}
              >
                {importMsg.ok ? '✅ ' : '⚠ '}
                {importMsg.text}
              </div>
            )}
          </div>

          {editingDate ? (
            editingEntry ? (
              <PastDayEditor
                entry={editingEntry}
                dateStr={editingDate}
                planSubs={planSubs}
                getName={getName}
                onSave={(n, m, subs, cn) => saveEditedEntry(editingDate, n, m, subs, cn)}
                onCancel={() => setEditingDate(null)}
              />
            ) : (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--sd-danger-soft)',
                  border: '1px solid var(--sd-danger-border)',
                }}
              >
                <div style={{ fontSize: 11, color: 'var(--sd-danger)' }}>
                  {L('Запись за')} {editingDate} {L('не найдена')}
                </div>
                <button type="button" onClick={() => setEditingDate(null)} style={{ ...sx.smallBtn, marginTop: 6 }}>
                  {L('Закрыть')}
                </button>
              </div>
            )
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {filteredEntries.map((entry) => {
                const takenSubs = Object.entries(entry.substances).filter(([, v]) => v.taken);
                const dayProgress = computeDayProgress(entry, planSubs);
                const moodIcon = entry.mood ? MOOD_OPTIONS.find((m) => m.level === entry.mood)?.icon || '' : '';
                const entryYear = entry.date.slice(0, 4) !== today.slice(0, 4) ? ` ${entry.date.slice(0, 4)}` : '';
                const entrySideEffects = new Set<string>();
                for (const [, v] of Object.entries(entry.substances)) {
                  if (v.sideEffects) v.sideEffects.forEach((e) => entrySideEffects.add(e));
                }
                return (
                  <div
                    key={entry.date}
                    style={{
                      padding: '14px',
                      borderRadius: 14,
                      background: 'var(--sd-card)',
                      border: '1px solid var(--sd-border-soft)',
                      boxShadow: 'none',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>
                          {formatDate(entry.date)}
                          {entryYear} · {dayOfWeek(entry.date)} {moodIcon}
                        </div>
                        <div style={{ fontSize: 10, marginTop: 3 }}>
                          {L('принято')} {dayProgress.taken}/{dayProgress.total} · {dayProgress.pct}%
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          aria-label={LF('Редактировать день {date}', { date: entry.date })}
                          onClick={() => setEditingDate(entry.date)}
                          style={{
                            padding: '5px 8px',
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            fontSize: 13,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            background: 'var(--sd-info-soft)',
                            border: '1px solid var(--sd-info-border)',
                            color: 'var(--sd-text)',
                          }}
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          aria-label={LF('Удалить день {date}', { date: entry.date })}
                          onClick={() =>
                            setEntries((prev) => {
                              const u = prev.filter((e) => e.date !== entry.date);
                              saveDiary(u);
                              return u;
                            })
                          }
                          style={{
                            padding: '5px 8px',
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 10,
                            fontSize: 13,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            background: 'var(--sd-danger-soft)',
                            border: '1px solid var(--sd-danger-border)',
                            color: 'var(--sd-text)',
                          }}
                        >
                          🗑
                        </button>
                      </div>
                    </div>
                    {takenSubs.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
                        {takenSubs.map(([subId, v]) => {
                          const units = intakeDoseUnits(v);
                          return (
                            <span
                              key={subId}
                              style={{
                                padding: '4px 8px',
                                borderRadius: 999,
                                fontSize: 10,
                                fontWeight: 600,
                                background: 'var(--sd-accent-soft)',
                                color: 'var(--sd-text)',
                                border: '1px solid var(--sd-accent-border)',
                              }}
                            >
                              {getName(subId)}
                              {v.doses && v.doses.length > 0 ? ` ${units.taken}/${units.total}` : ''}
                              {v.dose ? ` ${v.dose}` : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {entrySideEffects.size > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                        {Array.from(entrySideEffects).map((eff) => (
                          <span
                            key={eff}
                            style={{
                              padding: '3px 8px',
                              borderRadius: 999,
                              fontSize: 10,
                              fontWeight: 600,
                              background: 'var(--sd-danger-soft)',
                              color: 'var(--sd-text)',
                              border: '1px solid var(--sd-danger-border)',
                            }}
                          >
                            ⚠ {L(eff)}
                          </span>
                        ))}
                      </div>
                    )}
                    {entry.complianceNotes && (
                      <div
                        style={{
                          fontSize: 10,
                          lineHeight: 1.45,
                          marginTop: 8,
                          padding: '6px 9px',
                          borderRadius: 8,
                          background: 'var(--sd-warn-soft)',
                          border: '1px solid var(--sd-warn-border)',
                        }}
                      >
                        📝 {entry.complianceNotes}
                      </div>
                    )}
                    {entry.notes && (
                      <div style={{ fontSize: 10, lineHeight: 1.5, marginTop: 6, fontStyle: 'italic' }}>
                        {entry.notes}
                      </div>
                    )}
                  </div>
                );
              })}
              {filteredEntries.length === 0 && (
                <div style={{ padding: 24, textAlign: 'center', ...sx.card }}>
                  <div style={{ fontSize: 11, lineHeight: 1.45 }}>
                    {filterText
                      ? L('Нет записей по фильтру')
                      : L('Нет записей за прошлые дни. Отмечайте приём каждый день.')}
                  </div>
                </div>
              )}
              {remainingHistory > 0 && (
                <button
                  type="button"
                  onClick={() => setHistoryLimit((l) => l + HISTORY_PAGE)}
                  style={{
                    width: '100%',
                    padding: '11px',
                    borderRadius: 12,
                    border: '1px dashed var(--sd-border-strong)',
                    background: 'var(--sd-card-soft)',
                    color: 'var(--sd-text)',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 600,
                    fontFamily: 'inherit',
                    minHeight: 44,
                  }}
                >
                  {L('Показать ещё (осталось')} {remainingHistory})
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════ STATS TAB ═══════════════ */}
      {tab === 'stats' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div
            className="sd-stats-grid"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}
          >
            <MiniStat
              label="🔥 Streak"
              value={LF('{n}д', { n: streak })}
              color={streak >= 3 ? 'var(--sd-accent)' : 'var(--sd-border-strong)'}
            />
            <MiniStat
              label={L('📊 7д компл.')}
              value={`${weekCompliance}%`}
              color={
                weekCompliance >= 80 ? 'var(--sd-accent)' : weekCompliance >= 50 ? 'var(--sd-warn)' : 'var(--sd-danger)'
              }
            />
            <MiniStat label={L('🧪 Веществ')} value={`${planSubs.length}`} color="var(--sd-info)" />
          </div>

          <div style={sx.card}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{L('📊 Комплаентность по дням')}</div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'flex-end', minHeight: 64, padding: '6px 0' }}>
              {historyDays.map((day) => (
                <div
                  key={day.date}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      borderRadius: '4px 4px 0 0',
                      height: Math.max(4, (day.pct / 100) * 46),
                      background:
                        day.pct >= 80 ? 'var(--sd-accent)' : day.pct >= 50 ? 'var(--sd-warn)' : 'var(--sd-danger)',
                      opacity: day.date === today ? 1 : 0.78,
                    }}
                  />
                  <div style={{ fontSize: 10, textAlign: 'center' }}>{dayOfWeek(day.date)}</div>
                </div>
              ))}
            </div>
          </div>

          {/* F-18: недельная цель */}
          <div style={sx.card} data-sup="weekly-goal">
            <div style={sx.sectionTitle}>{L('🎯 Недельная цель')}</div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                fontSize: 12,
                lineHeight: 1.45,
                color: 'var(--sd-text-soft)',
                marginBottom: 8,
              }}
            >
              <span>
                {goal.achieved ? '✅' : '⏳'} {L('Недельная цель:')} {goal.adherencePct}
                {L('% из')} {goal.targetPct}
                {L('% · сильных дней')} {goal.strongDays}/{goal.trackedDays}
              </span>
            </div>
            <div style={{ height: 10, borderRadius: 999, background: 'var(--sd-track)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.min(100, goal.adherencePct)}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: goal.achieved ? 'var(--sd-accent)' : 'var(--sd-warn)',
                  transition: 'width 0.3s',
                }}
              />
            </div>
          </div>

          {/* F-09: 30-дневная динамика и вещества с пропусками */}
          <div style={sx.card} data-sup="insights-30d">
            <div style={sx.sectionTitle}>{L('📈 Динамика за 30 дней')}</div>
            {!insights.trackingStart ? (
              <div style={{ fontSize: 10, color: 'var(--sd-text-dim)' }}>
                {L('Нет данных за 30 дней: отметьте приём или добавьте вещества, чтобы увидеть динамику.')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 10, color: 'var(--sd-text-dim)' }}>
                  {L('Старт отслеживания:')} {insights.trackingStart} {L('· дней с назначениями:')}{' '}
                  {insights.trackedDays} {L('· дней с приёмом:')} {insights.daysWithIntake} {L('· комплаенс:')}{' '}
                  <strong style={{ color: 'var(--sd-text-strong)' }}>{insights.adherencePct}%</strong>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                    <thead>
                      <tr>
                        {[L('Неделя'), L('Комплаенс'), L('Побочки'), L('Настроение')].map((h) => (
                          <th
                            key={h}
                            style={{
                              textAlign: 'left',
                              padding: '4px 6px',
                              color: 'var(--sd-text-dim)',
                              borderBottom: '1px solid var(--sd-border-soft)',
                              fontWeight: 600,
                            }}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {insights.weeks.map((w) => (
                        <tr key={w.startDate}>
                          <td
                            style={{
                              padding: '4px 6px',
                              color: 'var(--sd-text-soft)',
                              borderBottom: '1px solid var(--sd-border-soft)',
                            }}
                          >
                            {w.startDate.slice(5)}–{w.endDate.slice(5)}
                          </td>
                          <td
                            style={{
                              padding: '4px 6px',
                              color: 'var(--sd-text-soft)',
                              borderBottom: '1px solid var(--sd-border-soft)',
                            }}
                          >
                            {w.total > 0 ? `${w.adherencePct}% (${w.taken}/${w.total})` : '—'}
                          </td>
                          <td
                            style={{
                              padding: '4px 6px',
                              color: 'var(--sd-text-soft)',
                              borderBottom: '1px solid var(--sd-border-soft)',
                            }}
                          >
                            {w.sideEffects}
                          </td>
                          <td
                            style={{
                              padding: '4px 6px',
                              color: 'var(--sd-text-soft)',
                              borderBottom: '1px solid var(--sd-border-soft)',
                            }}
                          >
                            {w.avgMood !== null ? `${w.avgMood}/5` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {insights.topMisses.length > 0 && (
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--sd-text-dim)', marginBottom: 4 }}>
                      {L('Пропуски по веществам:')}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {insights.topMisses.map((m) => (
                        <div
                          key={m.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 11,
                            padding: '4px 6px',
                            borderRadius: 8,
                            background: 'var(--sd-card-soft)',
                          }}
                        >
                          <span style={{ color: 'var(--sd-text-soft)' }}>{getName(m.id)}</span>
                          <span style={{ color: 'var(--sd-warn)', fontWeight: 700 }}>
                            {m.missed} {L('из')} {m.total} · {Math.round(m.missRate * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div style={sx.card}>
            <div style={sx.sectionTitle}>{L('⚠ Побочные эффекты (за 7 дней)')}</div>
            {(() => {
              const last7Set = new Set(last7Days);
              const effectCount = new Map<string, number>();
              for (const entry of entries) {
                if (!last7Set.has(entry.date)) continue;
                for (const [, v] of Object.entries(entry.substances))
                  if (v.sideEffects) v.sideEffects.forEach((e) => effectCount.set(e, (effectCount.get(e) || 0) + 1));
              }
              const sorted = Array.from(effectCount.entries()).sort((a, b) => b[1] - a[1]);
              if (sorted.length === 0)
                return (
                  <div style={{ fontSize: 10, color: 'var(--sd-text-faint)' }}>
                    {L('Нет зафиксированных побочных эффектов за 7 дней')}
                  </div>
                );
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {sorted.slice(0, 8).map(([eff, count]) => (
                    <div
                      key={eff}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 10,
                        padding: '3px 0',
                      }}
                    >
                      <span style={{ color: 'var(--sd-text-soft)' }}>{L(eff)}</span>
                      <span style={{ color: count > 3 ? 'var(--sd-danger)' : 'var(--sd-warn)', fontWeight: 700 }}>
                        {count}×
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          <div style={sx.card}>
            <div style={sx.sectionTitle}>{L('😊 Настроение (за 7 дней)')}</div>
            {(() => {
              const moodEntries = entries
                .filter((e) => e.mood && last7Days.includes(e.date))
                .sort((a, b) => a.date.localeCompare(b.date));
              if (moodEntries.length === 0)
                return (
                  <div style={{ fontSize: 10, color: 'var(--sd-text-faint)' }}>{L('Нет данных о настроении')}</div>
                );
              return (
                <div style={{ display: 'flex', gap: 5, alignItems: 'flex-end', minHeight: 40, padding: '6px 0' }}>
                  {moodEntries.map((e) => {
                    const h = ((e.mood || 3) / 5) * 34;
                    return (
                      <div
                        key={e.date}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 2,
                        }}
                      >
                        <div
                          style={{
                            width: '100%',
                            borderRadius: '3px 3px 0 0',
                            height: Math.max(3, h),
                            background:
                              (e.mood || 3) >= 4
                                ? 'var(--sd-green)'
                                : (e.mood || 3) >= 3
                                  ? 'var(--sd-warn)'
                                  : 'var(--sd-danger)',
                          }}
                        />
                        <div style={{ fontSize: 11 }}>{MOOD_OPTIONS.find((m) => m.level === e.mood)?.icon || '😐'}</div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          <div style={sx.card}>
            <div style={sx.sectionTitle}>{L('📈 Дополнительно')}</div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 6,
                fontSize: 10,
                color: 'var(--sd-text-dim)',
              }}
            >
              <span>
                {L('Всего записей:')} <strong style={{ color: 'var(--sd-text-strong)' }}>{entries.length}</strong>
              </span>
              <span>
                {L('Дней с приёмом:')}{' '}
                <strong style={{ color: 'var(--sd-text-strong)' }}>
                  {entries.filter((e) => entryTakenAny(e)).length}
                </strong>
              </span>
              <span>
                {L('Побочных эффектов:')}{' '}
                <strong style={{ color: 'var(--sd-text-strong)' }}>
                  {
                    new Set(entries.flatMap((e) => Object.values(e.substances).flatMap((s) => s.sideEffects || [])))
                      .size
                  }
                </strong>
              </span>
              <span>
                {L('Кастомных веществ:')}{' '}
                <strong style={{ color: 'var(--sd-text-strong)' }}>
                  {entries.filter((e) => Object.keys(e.substances).some((k) => k.startsWith('custom_'))).length}{' '}
                  {L('дн.')}
                </strong>
              </span>
            </div>
          </div>

          {/* F-06: диапазон отчёта + печать */}
          <div style={sx.card}>
            <div style={sx.sectionTitle}>{L('🖨 Отчёт / PDF')}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {(
                [
                  ['7', L('7 дней')],
                  ['30', L('30 дней')],
                  ['90', L('90 дней')],
                  ['all', L('Всё время')],
                ] as const
              ).map(([id, label]) => (
                <button
                  type="button"
                  key={id}
                  data-sup-report-range={id}
                  aria-pressed={reportRange === id}
                  onClick={() => setReportRange(id)}
                  style={sx.pill(reportRange === id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-sup-io="print-diary-stats"
              onClick={handlePrintDiary}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: 12,
                border: '1px solid var(--sd-border-strong)',
                background: 'var(--sd-card-soft)',
                color: 'var(--sd-text)',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
                fontFamily: 'inherit',
                minHeight: 48,
              }}
            >
              {L('🖨 Экспорт дневника (PDF / печать)')}
            </button>
          </div>
        </div>
      )}

      {/* ═══════════════ COMPLAINTS / COMPLIANCE TABS ═══════════════ */}
      {tab === 'complaints' && <ComplaintsTab onOpenSolver={onOpenSolver} />}
      {tab === 'compliance' && <SupplementComplianceCard planSubs={planSubs} reminderSettings={reminderSettings} />}

      <NegativeJournalCard />

      {addModal && <AddSubstanceModal onPick={addSubstance} onClose={() => setAddModal(false)} />}
    </div>
  );
};

function entryTakenAny(entry: ReturnType<typeof loadDiary>[number]): boolean {
  return Object.values(entry.substances).some((v) => intakeDoseUnits(v).taken > 0);
}
