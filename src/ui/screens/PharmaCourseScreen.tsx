import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PHARMA_DB, SUBSTANCES_BY_CLASS, getPharmaDetail } from '../../core/pharma-database';
import { validateCourse } from '../../engines/pharmacology.engine';
import { checkDrugInteractions } from '../../engines/interactions-calculator';
import { db } from '../../core/db';
import { notifyDataChange } from '../../core/data-link';
import type { CourseEntry, PharmaSubstance } from '../../core/types';
import { isDesktopApp, isNativeApp } from '../../core/app-platform';
import { NativeIcon, type NativeIconName } from '../native/NativeIcons';
import { NativeEmptyArt } from '../native/NativeEmpty';
import { scheduleWeeklyReminders, cancelScheduledReminders } from '../../core/native-bridge';
import { isMasterNotificationsEnabled } from '../../core/notifications';
import { loadQuietHoursPrefs } from '../../core/quiet-hours';
import { copyOrShareText, saveTextFileApk, shareOutcomeLabel } from '../../core/apk-share';
import { localIsoDate } from '../../core/local-date';
import {
  loadRemindPrefs,
  saveRemindPrefs,
  buildReminderItems,
  effectivePharmaTime,
  allReminderIds,
  REMINDER_DAYS_RU,
  type RemindPrefs,
} from './PharmaScreen_parts/pharma-reminders';

const CLASS_LABELS: Record<string, string> = {
  testosterone: 'Тестостерон',
  trenbolone: 'Тренболон',
  nandrolone: 'Нандролон',
  boldenone: 'Болденон',
  primobolan: 'Примоболан',
  oral_17aa: 'Оральные 17-α',
  sarm: 'SARM',
  peptide_ghrh: 'GHRH',
  peptide_ghrp: 'GHRP',
  igf1: 'IGF-1',
  mgf: 'МГФ',
  insulin: 'Инсулин',
  drostanolone: 'Дростанолон',
  dht_inject: 'DHT-инъекционные',
  dht_derivative: 'DHT-производные',
  peptide_gnrh: 'GnRH',
  peptide_fat_loss: 'Жиросжигающие',
  peptide_other: 'Прочие',
};

const CLASS_COLORS: Record<string, string> = {
  testosterone: '#00e68a',
  trenbolone: '#ef4444',
  nandrolone: '#3b82f6',
  boldenone: '#a855f7',
  primobolan: '#06b6d4',
  oral_17aa: '#f97316',
  sarm: '#8b5cf6',
  peptide_ghrh: '#14b8a6',
  peptide_ghrp: '#14b8a6',
  igf1: '#ec4899',
  mgf: '#ec4899',
  insulin: '#f59e0b',
  drostanolone: '#f97316',
  dht_inject: '#ec4899',
  dht_derivative: '#6366f1',
  peptide_gnrh: '#14b8a6',
  peptide_fat_loss: '#f97316',
  peptide_other: '#6b7280',
};

const CLASS_ICONS: Record<string, NativeIconName> = {
  testosterone: 'syringe',
  trenbolone: 'syringe',
  nandrolone: 'syringe',
  boldenone: 'syringe',
  primobolan: 'syringe',
  drostanolone: 'syringe',
  dht_inject: 'syringe',
  dht_derivative: 'pill',
  oral_17aa: 'pill',
  sarm: 'target',
  peptide_ghrh: 'flask',
  peptide_ghrp: 'flask',
  peptide_gnrh: 'flask',
  peptide_fat_loss: 'flask',
  peptide_other: 'flask',
  igf1: 'zap',
  mgf: 'zap',
  insulin: 'droplet',
};

const FREQ_OPTIONS = [
  { value: '1x/wk', label: '1×/нед' },
  { value: '2x/wk', label: '2×/нед' },
  { value: '3x/wk', label: '3×/нед' },
  { value: 'eod', label: 'Ч/день' },
  { value: 'daily', label: 'Ежедн.' },
];

const FREQ_SHORT: Record<string, string> = {
  '1x/wk': '1р/нед',
  '2x/wk': '2р/нед',
  '3x/wk': '3р/нед',
  eod: 'ч/д',
  daily: 'ежедн',
};

const UNIT_OPTIONS = ['mg/wk', 'mg', 'mcg', 'IU', 'ml'];

const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/** '2-3x/week' → '2–3×/нед', '1x/d' → '1×/день'. */
const freqRangeLabel = (raw?: string | number): string => {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) return '';
  if (s.includes('/d') || s === 'daily') {
    const m = s.match(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*x/);
    if (!m) return 'ежедневно';
    return `${m[1]}${m[2] ? `–${m[2]}` : ''}×/день`;
  }
  const m = s.match(/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*x\s*\/\s*w/);
  if (m) return `${m[1]}${m[2] ? `–${m[2]}` : ''}×/нед`;
  return s;
};

/** Единица дозировки препарата → опция из UNIT_OPTIONS (mg/d → mg, IU/day → IU). */
const unitFromRange = (raw?: string): string => {
  const s = String(raw || '').toLowerCase();
  if (!s) return 'mg';
  if (s.includes('/wk') || s.includes('/week')) return 'mg/wk';
  if (s.startsWith('iu')) return 'IU';
  if (s.startsWith('mcg')) return 'mcg';
  if (s.startsWith('ml')) return 'ml';
  return 'mg';
};

/** Дни недели (0=Пн) по рекомендованной частоте препарата: '2-3x/week', '1x/d', 'eod'. */
const daysFromRangeFreq = (raw?: string | number): number[] => {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!s) return [1, 4];
  if (s === 'eod') return [0, 2, 4, 6];
  if (s.includes('/d') || s === 'daily') return [0, 1, 2, 3, 4, 5, 6];
  const m = s.match(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*x\s*\/\s*w/);
  if (m) {
    const first = parseFloat(m[1]);
    const last = m[2] ? parseFloat(m[2]) : first;
    const n = Math.round((first + last) / 2);
    if (n >= 7) return [0, 1, 2, 3, 4, 5, 6];
    if (n <= 1) return [3];
    if (n === 2) return [1, 4];
    if (n === 3) return [0, 2, 4];
    if (n === 4) return [0, 2, 4, 6];
    if (n === 5) return [0, 1, 2, 4, 5];
    if (n === 6) return [0, 1, 2, 3, 4, 5];
  }
  return [1, 4];
};

/** Единица/частота по классу там, где у препарата и класса нет dosageRange (пептиды, инсулин). */
const CLASS_DOSE_FALLBACK: Record<string, { unit: string; frequency: string }> = {
  peptide_ghrh: { unit: 'mcg', frequency: '1x/d' },
  peptide_ghrp: { unit: 'mcg', frequency: '2x/d' },
  peptide_gnrh: { unit: 'mcg', frequency: '1x/d' },
  peptide_fat_loss: { unit: 'mcg', frequency: '1x/d' },
  peptide_other: { unit: 'mcg', frequency: '1x/d' },
  igf1: { unit: 'mcg', frequency: '1x/d' },
  mgf: { unit: 'mcg', frequency: '3x/wk' },
  insulin: { unit: 'IU', frequency: '1x/d' },
};

/** Черновик препарата: попап настройки дозы/частоты/недель перед добавлением в курс. */
export type CourseDraft = {
  substanceId: string;
  dose: string;
  unit: string;
  days: number[];
  startWeek: number;
  endWeek: number;
};

const subClassOf = (id: string) => PHARMA_DB[id]?.class ?? '';
const classColorOf = (cls: string) => CLASS_COLORS[cls] || '#8b5cf6';

/**
 * Напоминания о днях инъекций — APK (LocalNotifications) и Windows desktop
 * (планировщик main-процесса); оба канала — еженедельные повторы через
 * native-bridge (`scheduleWeeklyReminders` → `desktopScheduleRecurringNotification`).
 */
export const RemindCard: React.FC = () => {
  const [prefs, setPrefs] = useState<RemindPrefs>(() => loadRemindPrefs());
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = async (next: RemindPrefs) => {
    if (next.enabled) {
      // Мастер-переключатель уведомлений в профиле — общий для всех напоминаний.
      // Проверка синхронная: включение отражается в UI сразу, без await до setPrefs.
      if (!isMasterNotificationsEnabled()) {
        setStatus('Уведомления выключены в настройках профиля — включите мастер-переключатель.');
        return;
      }
    }
    setPrefs(next);
    saveRemindPrefs(next);
    setBusy(true);
    try {
      await cancelScheduledReminders(allReminderIds());
      if (!next.enabled || next.days.length === 0) {
        setStatus(null);
        return;
      }
      const quiet = loadQuietHoursPrefs();
      const n = await scheduleWeeklyReminders(
        buildReminderItems(next, 'Инъекции по курсу', 'День приёма — отметься в дневнике курса', quiet),
      );
      setStatus(
        n > 0 ? `Поставлено: ${n} дн. в ${effectivePharmaTime(next, quiet)}` : 'Пуши недоступны на этом устройстве',
      );
    } catch {
      setStatus('Не удалось поставить напоминания');
    } finally {
      setBusy(false);
    }
  };

  const toggleDay = (d: number) => {
    const days = prefs.days.includes(d) ? prefs.days.filter((x) => x !== d) : [...prefs.days, d].sort((a, b) => a - b);
    void apply({ ...prefs, days });
  };

  return (
    <div
      style={{
        marginBottom: 10,
        padding: '10px 12px',
        borderRadius: 12,
        background: 'rgba(139,92,246,0.07)',
        border: '1px solid rgba(139,92,246,0.16)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ display: 'inline-flex', color: '#c4b5fd' }}>
          <NativeIcon name="clock" size={14} />
        </span>
        <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', flex: 1 }}>Напоминания о днях инъекций</span>
        <button
          onClick={() => void apply({ ...prefs, enabled: !prefs.enabled })}
          disabled={busy}
          role="switch"
          aria-checked={prefs.enabled}
          aria-label="Напоминания о днях инъекций"
          style={{
            width: 44,
            height: 24,
            borderRadius: 999,
            cursor: 'pointer',
            border: 'none',
            flexShrink: 0,
            background: prefs.enabled ? 'var(--pharma-accent, #8b5cf6)' : 'rgba(255,255,255,0.12)',
            position: 'relative',
            transition: 'background 0.2s',
            opacity: busy ? 0.6 : 1,
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: 2,
              left: prefs.enabled ? 22 : 2,
              width: 20,
              height: 20,
              borderRadius: '50%',
              background: '#fff',
              transition: 'left 0.2s',
            }}
          />
        </button>
      </div>
      {prefs.enabled && (
        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {REMINDER_DAYS_RU.map((d, i) => {
            const on = prefs.days.includes(i);
            return (
              <button
                key={d}
                onClick={() => toggleDay(i)}
                aria-pressed={on}
                aria-label={`День ${d}`}
                style={{
                  minWidth: 32,
                  height: 28,
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 10,
                  fontWeight: 800,
                  background: on ? 'rgba(139,92,246,0.22)' : 'rgba(255,255,255,0.04)',
                  border: on ? '1px solid rgba(139,92,246,0.45)' : '1px solid rgba(255,255,255,0.08)',
                  color: on ? '#fff' : '#fff',
                }}
              >
                {d}
              </button>
            );
          })}
          <input
            type="time"
            value={prefs.time}
            onChange={(e) => void apply({ ...prefs, time: e.target.value || '09:00' })}
            aria-label="Время напоминания"
            style={{
              background: 'rgba(0,0,0,0.28)',
              border: '1px solid rgba(255,255,255,0.10)',
              borderRadius: 8,
              padding: '5px 8px',
              color: '#fff',
              fontSize: 12,
              fontWeight: 700,
            }}
          />
        </div>
      )}
      {status && (
        <div role="status" style={{ marginTop: 6, fontSize: 10, color: '#fff' }}>
          {status}
        </div>
      )}
    </div>
  );
};

const pillStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '3px 8px',
  borderRadius: 10,
  fontSize: 10,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

export const PharmaCourseScreen: React.FC = () => {
  const [course, setCourse] = useState<CourseEntry[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerClass, setPickerClass] = useState('testosterone');
  const [draft, setDraft] = useState<CourseDraft | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<CourseEntry | null>(null);
  const [interactions, setInteractions] = useState<ReturnType<typeof checkDrugInteractions>>([]);
  const [validation, setValidation] = useState<{ valid: boolean; warnings: string[] }>({ valid: true, warnings: [] });
  const [loading, setLoading] = useState(true);
  const [viewTab, setViewTab] = useState<'current' | 'schedule' | 'graph' | 'history'>('current');
  const [courseStartDate, setCourseStartDate] = useState(() => {
    const saved = localStorage.getItem('he_course_start_date');
    // Проход 173: старт курса по умолчанию — календарный день пользователя.
    // От него считается неделя курса, поэтому UTC-дата местным утром сдвигала
    // весь график на неделю назад.
    return saved || localIsoDate();
  });
  const [historyCourses, setHistoryCourses] = useState<{ name: string; date: string; entries: CourseEntry[] }[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_course_history') || '[]');
    } catch {
      return [];
    }
  });
  const [ioStatus, setIoStatus] = useState<string | null>(null);
  const courseFileRef = useRef<HTMLInputElement>(null);
  const flashIo = (msg: string) => {
    setIoStatus(msg);
    try {
      setTimeout(() => setIoStatus(null), 2500);
    } catch {}
  };

  // Экспорт курса в JSON: АПК — Documents + Share, web — скачивание.
  const exportCourse = async () => {
    if (course.length === 0) {
      flashIo('Курс пуст — нечего выгружать');
      return;
    }
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), entries: course }, null, 2);
    const o = await saveTextFileApk(`course-${localIsoDate()}.json`, payload, 'application/json;charset=utf-8');
    flashIo(shareOutcomeLabel(o));
  };

  // Импорт курса из JSON-файла (структура exportCourse или голый массив entries).
  const importCourseFile = async (file: File) => {
    try {
      const txt = await file.text();
      const parsed: any = JSON.parse(txt);
      const arr: any[] = Array.isArray(parsed) ? parsed : parsed.entries;
      if (!Array.isArray(arr) || arr.length === 0) {
        flashIo('⚠ В файле нет записей курса');
        return;
      }
      const valid = arr.filter((e) => e && typeof e.substanceId === 'string');
      if (valid.length === 0) {
        flashIo('⚠ Нет записей с substanceId');
        return;
      }
      const entries: CourseEntry[] = valid.map(
        (e, i) =>
          ({
            id: typeof e.id === 'string' ? e.id : `imported-${Date.now()}-${i}`,
            substanceId: e.substanceId,
            doseValue: Number(e.doseValue) || 0,
            doseUnit: e.doseUnit || 'мг',
            frequency: e.frequency ?? '2x/wk',
            injectionDays: Array.isArray(e.injectionDays) ? e.injectionDays : undefined,
            startWeek: Number(e.startWeek) || 0,
            endWeek: Number(e.endWeek) || 12,
          }) as CourseEntry,
      );
      await db.init();
      for (const e of entries) {
        try {
          await db.put('course_log', e);
        } catch {}
      }
      setCourse((prev) => [...prev, ...entries]);
      notifyDataChange();
      flashIo(`✓ Импортировано: ${entries.length}`);
    } catch {
      flashIo('⚠ Не удалось прочитать файл');
    }
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        await db.init();
        const entries = await db.getAll<CourseEntry>('course_log');
        // Отдельный импорт PEPTIDE_DB — healing-пептиды (bpc157/tb500 и т.д.) не в PHARMA_DB, не должны попадать в фарма-курс
        let peptideIds: Set<string> = new Set();
        try {
          const { PEPTIDE_DB } = await import('../../engines/peptide-calculator.engine');
          peptideIds = new Set(Object.keys(PEPTIDE_DB));
        } catch {}
        const pharmaEntries = entries.filter((e) => {
          // healing-пептиды из PEPTIDE_DB, отсутствующие в PHARMA_DB — не фарма
          if (peptideIds.has(e.substanceId)) {
            const subById = PHARMA_DB[e.substanceId];
            // GH-пептиды есть и в PHARMA_DB (peptide_ghrh/ghrp) — они фарма, оставляем
            if (!subById) return false;
          }
          const subById = PHARMA_DB[e.substanceId];
          if (subById) return subById.class !== 'support';
          const subByName = Object.values(PHARMA_DB).find(
            (s) =>
              s.id === e.substanceId ||
              s.name === e.substanceId ||
              (e.substanceId || '').toLowerCase().includes((s.id || '').toLowerCase()),
          );
          if (subByName) return subByName.class !== 'support';
          return true;
        });
        setCourse(pharmaEntries);
      } catch (e) {
        console.error(e);
      }
      setLoading(false);
    };
    loadData();
  }, []);

  useEffect(() => {
    if (course.length) {
      setValidation(validateCourse(course));
      setInteractions(checkDrugInteractions(course));
    } else {
      setValidation({ valid: true, warnings: [] });
      setInteractions([]);
    }
  }, [course]);

  /** Открыть попап настройки препарата: доза, частота уколов, недели курса. */
  const openDraft = (sub: PharmaSubstance) => {
    // getPharmaDetail доклеивает дефолты класса (дозировка/частота), если у препарата их нет
    const detail = getPharmaDetail(sub.id) ?? sub;
    const range = detail.dosageRange;
    const fallback = CLASS_DOSE_FALLBACK[detail.class] ?? { unit: 'mg', frequency: '2x/wk' };
    const min = Number(range?.min) || 0;
    const max = Number(range?.max) || 0;
    const defDose = min > 0 && max > 0 ? String(Math.round((min + max) / 2)) : '';
    setDraft({
      substanceId: sub.id,
      dose: defDose,
      unit: unitFromRange(range?.unit || fallback.unit),
      days: daysFromRangeFreq(range?.frequency || fallback.frequency),
      startWeek: 0,
      endWeek: 12,
    });
  };

  const openPicker = () => {
    setDraft(null);
    setShowPicker(true);
  };

  const closePicker = () => {
    setShowPicker(false);
    setDraft(null);
  };

  const confirmDraft = async () => {
    if (!draft) return;
    const d = parseFloat(draft.dose);
    if (!draft.substanceId || isNaN(d) || d <= 0) return;
    const days = [...draft.days].sort((a, b) => a - b);
    if (days.length === 0) return;
    const start = Math.max(0, Math.floor(Number(draft.startWeek) || 0));
    const end = Math.max(start, Math.floor(Number(draft.endWeek) || 0));
    const entry: CourseEntry = {
      id: crypto.randomUUID(),
      substanceId: draft.substanceId,
      doseValue: d,
      doseUnit: draft.unit,
      frequency: freqFromDays(days),
      injectionDays: days,
      startWeek: start,
      endWeek: end,
    };
    try {
      await db.put('course_log', entry);
      setCourse((prev) => [...prev, entry]);
      closePicker();
      notifyDataChange();
    } catch (e) {
      console.error(e);
    }
  };

  const removeEntry = async (id: string) => {
    try {
      await db.delete('course_log', id);
      setCourse((prev) => prev.filter((e) => e.id !== id));
      notifyDataChange();
    } catch (e) {
      console.error(e);
    }
  };

  const updateEntry = async (id: string, changes: Partial<CourseEntry>) => {
    try {
      const entry = course.find((e) => e.id === id);
      if (!entry) return;
      const updated = { ...entry, ...changes };
      await db.put('course_log', updated);
      setCourse((prev) => prev.map((e) => (e.id === id ? updated : e)));
      notifyDataChange();
    } catch (e) {
      console.error(e);
    }
  };

  const subName = (id: string) => PHARMA_DB[id]?.name ?? id;
  const subClass = subClassOf;

  const startEdit = (e: CourseEntry) => {
    setEditId(e.id);
    setEditDraft({ ...e });
  };

  const saveEdit = async () => {
    if (!editId || !editDraft) return;
    const d = Number(editDraft.doseValue);
    if (isNaN(d) || d <= 0) return;
    await updateEntry(editId, {
      doseValue: d,
      doseUnit: editDraft.doseUnit,
      frequency: editDraft.frequency,
      startWeek: editDraft.startWeek,
      endWeek: editDraft.endWeek,
    });
    setEditId(null);
    setEditDraft(null);
  };

  const freqDisplay = (entry: CourseEntry) => {
    if (typeof entry.frequency === 'number') return `${entry.frequency}×/нед`;
    return FREQ_SHORT[entry.frequency] || entry.frequency;
  };

  const classColor = classColorOf;

  const totalWeeks = course.reduce((max, e) => Math.max(max, e.endWeek || 0), 0);

  const currentWeek = useMemo(() => {
    if (!courseStartDate) return 0;
    const start = new Date(courseStartDate);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - start.getTime()) / 86400000);
    return Math.max(0, Math.floor(diffDays / 7));
  }, [courseStartDate]);

  const saveCourseHistory = async () => {
    if (course.length === 0) return;
    const name = prompt('Название курса (например "Массонабор 16 недель"):');
    if (!name) return;
    // Проход 173: снимок курса — ключ дня. UTC-дата склеивала два снимка,
    // сделанных местным утром и вечером прошлого UTC-дня, в один день истории.
    const entry = { name, date: localIsoDate(), entries: [...course] };
    const newHistory = [...historyCourses, entry];
    setHistoryCourses(newHistory);
    localStorage.setItem('he_course_history', JSON.stringify(newHistory));
    for (const e of course) {
      try {
        await db.delete('course_log', e.id);
      } catch {}
    }
    setCourse([]);
    notifyDataChange();
    if ((window as any).showToast) (window as any).showToast('📦 Курс сохранён в историю');
  };

  const weekBar = (entry: CourseEntry) => {
    const w = totalWeeks || 16;
    // inclusive: неделя end входит → длительность +1, горизонт +1 (0..w включительно = w+1 недель)
    const s = ((entry.startWeek || 0) / (w + 1)) * 100;
    const dur = (entry.endWeek ?? w) - (entry.startWeek || 0) + 1;
    const e = (dur / (w + 1)) * 100;
    return { left: `${s}%`, width: `${Math.max(2, e)}%` };
  };

  const getDaysFromFreq = (freq: string): number[] => {
    const s = String(freq || '').trim();
    if (s === 'daily') return [0, 1, 2, 3, 4, 5, 6];
    if (s === 'eod') return [0, 2, 4, 6];
    if (s === '3x/wk') return [0, 2, 4];
    if (s === '2x/wk') return [1, 4];
    if (s === '1x/wk') return [3];
    if (s.includes(','))
      return s
        .split(',')
        .map((v) => parseInt(v.trim(), 10))
        .filter((n) => !isNaN(n) && n >= 0 && n < 7);
    const m = s.match(/(\d+)/);
    if (m) {
      const n = Math.min(7, parseInt(m[1], 10));
      if (n <= 0) return [];
      if (n >= 7) return [0, 1, 2, 3, 4, 5, 6];
      return Array.from({ length: n }, (_, i) => (i * 2) % 7)
        .slice(0, n)
        .sort((a, b) => a - b);
    }
    return [];
  };
  const freqFromDays = (days: number[]): string => {
    if (days.length === 7) return 'daily';
    if (days.length === 4 && days.join(',') === '0,2,4,6') return 'eod';
    if (days.length === 3 && days.join(',') === '0,2,4') return '3x/wk';
    if (days.length === 2 && days.join(',') === '1,4') return '2x/wk';
    if (days.length === 1 && days[0] === 3) return '1x/wk';
    if (days.length === 0) return '1x/wk';
    return days
      .slice()
      .sort((a, b) => a - b)
      .join(',');
  };
  const scheduleData = useMemo(() => {
    const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const grid: { day: string; entries: { entry: CourseEntry; color: string }[] }[] = days.map((day) => ({
      day,
      entries: [],
    }));
    for (const entry of course) {
      const cls = subClass(entry.substanceId);
      const color = classColor(cls);
      const dayIndices =
        Array.isArray((entry as any).injectionDays) && (entry as any).injectionDays.length
          ? ((entry as any).injectionDays as number[])
          : getDaysFromFreq(typeof entry.frequency === 'string' ? entry.frequency : `${entry.frequency}x/wk`);
      for (const idx of dayIndices) {
        if (grid[idx]) grid[idx].entries.push({ entry, color });
      }
    }
    return grid;
  }, [course, subClass, classColor]);

  const graphData = useMemo(() => {
    if (course.length === 0 || totalWeeks === 0) return null;
    const weeks: { week: number; entries: { entry: CourseEntry; color: string }[] }[] = [];
    for (let w = 0; w <= totalWeeks; w++) {
      const active = course.filter((e) => w >= (e.startWeek || 0) && w <= (e.endWeek ?? totalWeeks));
      weeks.push({ week: w, entries: active.map((e) => ({ entry: e, color: classColor(subClass(e.substanceId)) })) });
    }
    return weeks;
  }, [course, totalWeeks, subClass, classColor]);

  if (loading)
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 20px',
          gap: 12,
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            border: '3px solid rgba(255,255,255,0.08)',
            borderTopColor: '#8b5cf6',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }}
        />
        <span style={{ fontSize: 12, color: '#fff', fontWeight: 600 }}>Загрузка курса...</span>
      </div>
    );

  const subsForClass = SUBSTANCES_BY_CLASS[pickerClass] ?? [];

  // Производные значения попапа настройки препарата (шаг 2 после выбора).
  const draftSub = draft ? (getPharmaDetail(draft.substanceId) ?? PHARMA_DB[draft.substanceId]) : null;
  const draftRange = draftSub?.dosageRange;
  const draftColor = draftSub ? classColorOf(draftSub.class) : '#8b5cf6';
  const draftDose = draft ? parseFloat(draft.dose) : NaN;
  const draftWeeks = draft ? Math.max(1, Math.abs(Math.floor(draft.endWeek) - Math.floor(draft.startWeek)) + 1) : 0;
  const draftReady = !!draft && draftDose > 0 && draft.days.length > 0;

  /** Дата (дд.мм.гг) для недели курса относительно даты старта курса. */
  const draftDateOfWeek = (week: number): string => {
    const base = new Date(courseStartDate || localIsoDate());
    if (isNaN(base.getTime())) return '';
    const d = new Date(base.getTime() + Math.max(0, Math.floor(week)) * 7 * 86400000);
    try {
      return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
    } catch {
      return '';
    }
  };

  return (
    <div className="pharma-course ath-scope" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        .pc-glass { background: var(--surface-1, #12161d); border: 1px solid var(--border-subtle, rgba(255,255,255,0.08)); border-radius: var(--ath-radius, 14px); box-shadow: var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28)); }
        .pc-card2 { background: var(--surface-1, #12161d); border: 1px solid var(--border-subtle, rgba(255,255,255,0.08)); border-radius: var(--ath-radius, 14px); transition: all 0.2s ease; }
        .pc-card2:hover { border-color: var(--border-strong, rgba(255,255,255,0.16)); transform: translateY(-1px); box-shadow: var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28)); }
        .pc-btn2 { cursor: pointer; transition: all 0.18s ease; user-select: none; }
        .pc-btn2:active { transform: scale(0.97); }
        .pc-sub-btn2 { cursor: pointer; transition: all 0.18s ease; }
        .pc-sub-btn2:hover { transform: translateY(-2px); border-color: rgba(139,92,246,0.35) !important; box-shadow: 0 8px 20px rgba(0,0,0,0.22); }
        .pc-sub-btn2:active { transform: scale(0.98); }
        .pc-input2 { transition: border-color 0.15s, box-shadow 0.15s; }
        .pc-input2:focus { border-color: var(--accent-line, rgba(0,230,138,0.45)) !important; box-shadow: 0 0 0 3px var(--accent-soft, rgba(0,230,138,0.14)); outline: none; }
      `}</style>

      {/* Header — фикс наложения: перенос, белый текст, не перекрывает инфу */}
      <div
        className="pc-glass"
        style={{
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          background: 'var(--surface-1, #12161d)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '1 1 200px' }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--accent-purple-solid, #7c3aed)',
              color: '#fff',
              boxShadow: '0 4px 14px rgba(139,92,246,0.35)',
              flexShrink: 0,
            }}
          >
            <NativeIcon name="pill" size={16} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 800, fontSize: 14, color: '#fff', letterSpacing: -0.3 }}>Мой курс</span>
              <span
                style={{
                  background: 'rgba(139,92,246,0.16)',
                  color: '#fff',
                  border: '1px solid rgba(139,92,246,0.22)',
                  borderRadius: 10,
                  padding: '1px 7px',
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                {course.length}
              </span>
              {course.length > 0 && (
                <span style={{ fontSize: 10, color: '#fff' }}>
                  · {totalWeeks} нед · {[...new Set(course.map((e) => subClass(e.substanceId)).filter(Boolean))].length}{' '}
                  классов
                </span>
              )}
            </div>
            <div
              style={{
                fontSize: 10,
                color: '#fff',
                marginTop: 1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {course.length === 0
                ? 'Добавь препараты и настрой недели • PK/PD учтётся автоматически'
                : `Неделя ${currentWeek} • ${course.length} преп. • длительность 0–${totalWeeks}`}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 7, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <input
            ref={courseFileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            aria-label="Импорт курса из JSON"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.currentTarget.value = '';
              if (f) void importCourseFile(f);
            }}
          />
          <button
            onClick={() => courseFileRef.current?.click()}
            className="pc-btn2"
            aria-label="Импорт курса"
            style={{
              background: 'rgba(255,255,255,0.06)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.10)',
              borderRadius: 12,
              padding: '8px 11px',
              fontWeight: 700,
              fontSize: 11,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            📥 Импорт
          </button>
          {course.length > 0 && (
            <button
              onClick={() => void exportCourse()}
              className="pc-btn2"
              aria-label="Экспорт курса"
              style={{
                background: 'rgba(59,130,246,0.12)',
                color: '#fff',
                border: '1px solid rgba(59,130,246,0.28)',
                borderRadius: 12,
                padding: '8px 11px',
                fontWeight: 700,
                fontSize: 11,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              📤 Экспорт
            </button>
          )}
          {course.length > 0 && (
            <button
              onClick={() => {
                const txt = course
                  .map(
                    (e) =>
                      `${subName(e.substanceId)} ${e.doseValue}${e.doseUnit} · нед ${e.startWeek || 0}–${e.endWeek}`,
                  )
                  .join('\n');
                void copyOrShareText(`Курс (${course.length} преп.)\n${txt}`, 'Курс').then((o) =>
                  flashIo(shareOutcomeLabel(o)),
                );
              }}
              className="pc-btn2"
              aria-label="Скопировать курс"
              style={{
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.10)',
                borderRadius: 12,
                padding: '8px 11px',
                fontWeight: 700,
                fontSize: 11,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              📋 Копия
            </button>
          )}
          {course.length > 0 && (
            <button
              onClick={saveCourseHistory}
              className="pc-btn2"
              style={{
                background: 'rgba(245,158,11,0.12)',
                color: '#fff',
                border: '1px solid rgba(245,158,11,0.22)',
                borderRadius: 12,
                padding: '8px 11px',
                fontWeight: 700,
                fontSize: 11,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <NativeIcon name="inbox" size={12} /> Завершить
            </button>
          )}
          <button
            onClick={openPicker}
            className="pc-btn2"
            style={{
              background: 'var(--accent-purple-solid, #7c3aed)',
              color: '#fff',
              border: '1px solid rgba(139,92,246,0.35)',
              borderRadius: 12,
              padding: '9px 14px',
              fontWeight: 800,
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0 6px 18px rgba(139,92,246,0.28)',
            }}
          >
            <span
              style={{
                fontSize: 14,
                lineHeight: 1,
                background: 'rgba(255,255,255,0.16)',
                width: 18,
                height: 18,
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              +
            </span>{' '}
            Добавить
          </button>
        </div>
      </div>
      {ioStatus && (
        <div
          role="status"
          style={{
            fontSize: 11,
            color: '#fff',
            textAlign: 'center',
            padding: '6px 10px',
            background: 'rgba(59,130,246,0.10)',
            border: '1px solid rgba(59,130,246,0.22)',
            borderRadius: 10,
          }}
        >
          {ioStatus}
        </div>
      )}

      {/* Course start date */}
      <div
        className="pc-glass"
        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', flexWrap: 'wrap' }}
      >
        <span
          style={{
            fontSize: 11,
            color: '#fff',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            whiteSpace: 'nowrap',
          }}
        >
          <NativeIcon name="clock" size={11} /> Старт курса
        </span>
        <input
          type="date"
          value={courseStartDate}
          onChange={(e) => {
            setCourseStartDate(e.target.value);
            localStorage.setItem('he_course_start_date', e.target.value);
          }}
          style={{
            background: 'rgba(0,0,0,0.28)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 10,
            padding: '7px 10px',
            color: '#fff',
            fontSize: 12,
            fontWeight: 600,
            outline: 'none',
          }}
        />
        {currentWeek > 0 && (
          <span
            style={{
              fontSize: 11,
              color: '#fff',
              fontWeight: 800,
              background: 'rgba(139,92,246,0.12)',
              border: '1px solid rgba(139,92,246,0.18)',
              padding: '5px 9px',
              borderRadius: 20,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <NativeIcon name="chevronRight" size={10} /> Неделя {currentWeek}
          </span>
        )}
        <span style={{ marginLeft: 'auto', fontSize: 10, color: '#fff' }}>
          {course.length > 0 ? 'Прогресс бара = окно приёма' : 'Выбери дату — подсветим активные препараты'}
        </span>
      </div>

      {/* View tabs */}
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 2 }}>
        {(
          [
            ['current', 'notebook', 'Текущий'],
            ['schedule', 'clock', 'Расписание'],
            ['graph', 'chart', 'График'],
            ['history', 'bookOpen', 'История'],
          ] as const
        ).map(([key, icon, label]) => (
          <button
            key={key}
            onClick={() => setViewTab(key)}
            style={{
              padding: '7px 13px',
              borderRadius: 20,
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              border: `1px solid ${viewTab === key ? 'rgba(139,92,246,0.38)' : 'rgba(255,255,255,0.07)'}`,
              background:
                viewTab === key
                  ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                  : 'rgba(255,255,255,0.05)',
              color: viewTab === key ? '#fff' : '#fff',
              boxShadow: viewTab === key ? '0 4px 14px rgba(139,92,246,0.18)' : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <NativeIcon name={icon} size={11} />
            {label}
          </button>
        ))}
      </div>

      {/* ---- CURRENT TAB ---- */}
      {viewTab === 'current' && (
        <>
          {course.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {course.map((entry) => {
                const cls = subClass(entry.substanceId);
                const color = classColor(cls);
                const sub = PHARMA_DB[entry.substanceId];
                const bar = weekBar(entry);
                const isActive = (entry.startWeek || 0) <= currentWeek && currentWeek < entry.endWeek;
                return (
                  <div
                    key={entry.id}
                    className="pc-card2"
                    style={{
                      overflow: 'hidden',
                      position: 'relative',
                      borderLeft: `3px solid ${color}`,
                      background: isActive ? `var(--surface-2, #181d26)` : undefined,
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        height: 3,
                        background: 'rgba(255,255,255,0.05)',
                      }}
                    >
                      <div
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: bar.left,
                          width: bar.width,
                          height: '100%',
                          background: `linear-gradient(90deg, ${color}55, ${color})`,
                          borderRadius: '0 2px 2px 0',
                        }}
                      />
                    </div>
                    <div style={{ padding: '11px 12px', display: 'flex', alignItems: 'flex-start', gap: 11 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 11,
                          background: `${color}22`,
                          border: `1px solid ${color}2a`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color,
                          flexShrink: 0,
                          boxShadow: `0 4px 12px ${color}18`,
                        }}
                      >
                        <NativeIcon name={CLASS_ICONS[cls] || 'pill'} size={16} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3 }}
                        >
                          <span style={{ fontWeight: 800, fontSize: 13, color: '#fff', letterSpacing: -0.2 }}>
                            {subName(entry.substanceId)}
                          </span>
                          <span
                            style={{
                              ...pillStyle,
                              background: `${color}18`,
                              color,
                              border: `1px solid ${color}30`,
                              borderRadius: 20,
                              padding: '2px 8px',
                            }}
                          >
                            {CLASS_LABELS[cls] || cls}
                          </span>
                          {isActive && (
                            <span
                              style={{
                                ...pillStyle,
                                fontSize: 11,
                                color: 'var(--pharma-accent, #00e68a)',
                                background: 'rgba(var(--pharma-accent-rgb, 0,230,138),0.12)',
                                border: '1px solid rgba(var(--pharma-accent-rgb, 0,230,138),0.18)',
                                borderRadius: 20,
                              }}
                            >
                              ● Активен
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                            fontSize: 11,
                            color: '#fff',
                          }}
                        >
                          {editId === entry.id && editDraft ? (
                            <>
                              <input
                                type="number"
                                value={editDraft.doseValue || ''}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, doseValue: parseFloat(e.target.value) || 0 })
                                }
                                className="pc-input2"
                                style={{
                                  width: 72,
                                  padding: '6px 8px',
                                  background: 'rgba(0,0,0,0.32)',
                                  border: '1px solid rgba(139,92,246,0.35)',
                                  borderRadius: 9,
                                  color: '#fff',
                                  fontSize: 12,
                                  fontWeight: 700,
                                  boxSizing: 'border-box',
                                }}
                              />
                              <select
                                value={editDraft.doseUnit}
                                onChange={(e) => setEditDraft({ ...editDraft, doseUnit: e.target.value })}
                                className="pc-input2"
                                style={{
                                  padding: '6px 6px',
                                  background: 'rgba(0,0,0,0.32)',
                                  border: '1px solid rgba(139,92,246,0.35)',
                                  borderRadius: 9,
                                  color: '#fff',
                                  fontSize: 11,
                                  boxSizing: 'border-box',
                                }}
                              >
                                {UNIT_OPTIONS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={typeof editDraft.frequency === 'string' ? editDraft.frequency : '2x/wk'}
                                onChange={(e) => setEditDraft({ ...editDraft, frequency: e.target.value })}
                                className="pc-input2"
                                style={{
                                  padding: '6px 6px',
                                  background: 'rgba(0,0,0,0.32)',
                                  border: '1px solid rgba(139,92,246,0.35)',
                                  borderRadius: 9,
                                  color: '#fff',
                                  fontSize: 11,
                                }}
                              >
                                {FREQ_OPTIONS.map((f) => (
                                  <option key={f.value} value={f.value}>
                                    {f.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                value={editDraft.startWeek}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, startWeek: parseFloat(e.target.value) || 0 })
                                }
                                className="pc-input2"
                                style={{
                                  width: 52,
                                  padding: '6px 6px',
                                  background: 'rgba(0,0,0,0.32)',
                                  border: '1px solid rgba(139,92,246,0.35)',
                                  borderRadius: 9,
                                  color: '#fff',
                                  fontSize: 11,
                                  boxSizing: 'border-box',
                                }}
                              />
                              <span style={{ color: '#fff' }}>–</span>
                              <input
                                type="number"
                                value={editDraft.endWeek}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, endWeek: parseFloat(e.target.value) || 0 })
                                }
                                className="pc-input2"
                                style={{
                                  width: 52,
                                  padding: '6px 6px',
                                  background: 'rgba(0,0,0,0.32)',
                                  border: '1px solid rgba(139,92,246,0.35)',
                                  borderRadius: 9,
                                  color: '#fff',
                                  fontSize: 11,
                                }}
                              />
                              <button
                                onClick={saveEdit}
                                className="pc-btn2"
                                style={{
                                  background:
                                    'var(--accent, #00e68a)',
                                  color: 'var(--accent-contrast, #000)',
                                  border: 'none',
                                  borderRadius: 9,
                                  padding: '6px 10px',
                                  fontSize: 11,
                                  fontWeight: 800,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                }}
                              >
                                <NativeIcon name="check" size={11} /> Сохранить
                              </button>
                              <button
                                onClick={() => {
                                  setEditId(null);
                                  setEditDraft(null);
                                }}
                                className="pc-btn2"
                                style={{
                                  background: 'rgba(255,255,255,0.06)',
                                  border: '1px solid rgba(255,255,255,0.08)',
                                  color: '#fff',
                                  borderRadius: 9,
                                  padding: '6px 10px',
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                ✕
                              </button>
                            </>
                          ) : (
                            <>
                              <span style={{ color: '#fff', fontWeight: 800, fontSize: 12 }}>{entry.doseValue}</span>
                              <span style={{ color: '#fff', fontWeight: 600 }}>{entry.doseUnit}</span>
                              <span
                                style={{
                                  width: 3,
                                  height: 3,
                                  borderRadius: '50%',
                                  background: 'rgba(255,255,255,0.22)',
                                }}
                              />
                              <span
                                style={{
                                  background: 'rgba(255,255,255,0.06)',
                                  border: '1px solid rgba(255,255,255,0.06)',
                                  padding: '2px 7px',
                                  borderRadius: 20,
                                  fontSize: 10,
                                  fontWeight: 700,
                                }}
                              >
                                {freqDisplay(entry)}
                              </span>
                              <span style={{ color: '#fff' }}>
                                нед {entry.startWeek}–{entry.endWeek}
                              </span>
                              {sub?.pk?.halfLifeHours && (
                                <>
                                  <span
                                    style={{
                                      width: 3,
                                      height: 3,
                                      borderRadius: '50%',
                                      background: 'rgba(255,255,255,0.22)',
                                    }}
                                  />
                                  <span style={{ fontSize: 10, color: '#fff' }}>
                                    T½{' '}
                                    {sub.pk.halfLifeHours >= 168
                                      ? `${(sub.pk.halfLifeHours / 168).toFixed(1)} нед`
                                      : `${(sub.pk.halfLifeHours / 24).toFixed(1)} дн`}
                                  </span>
                                </>
                              )}
                            </>
                          )}
                        </div>
                        <div
                          style={{
                            marginTop: 7,
                            height: 4,
                            background: 'rgba(255,255,255,0.07)',
                            borderRadius: 20,
                            position: 'relative',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              position: 'absolute',
                              top: 0,
                              left: bar.left,
                              width: bar.width,
                              height: '100%',
                              background: `linear-gradient(90deg, ${color}55, ${color})`,
                              borderRadius: 20,
                              boxShadow: `0 0 8px ${color}55`,
                            }}
                          />
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          onClick={() => startEdit(entry)}
                          className="pc-btn2"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 10,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'rgba(139,92,246,0.12)',
                            border: '1px solid rgba(139,92,246,0.22)',
                            color: '#a78bfa',
                            fontSize: 12,
                            fontWeight: 800,
                          }}
                          title="Изменить"
                        >
                          ✎
                        </button>
                        <button
                          onClick={() => removeEntry(entry.id)}
                          className="pc-btn2"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 10,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'rgba(239,68,68,0.10)',
                            border: '1px solid rgba(239,68,68,0.18)',
                            color: '#f87171',
                            fontSize: 13,
                          }}
                          title="Удалить"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className="pc-glass"
              style={{
                textAlign: 'center',
                padding: '30px 18px',
                borderStyle: 'dashed',
                background: 'rgba(20,20,24,0.42)',
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 10px',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid rgba(139,92,246,0.18)',
                  color: '#c4b5fd',
                }}
              >
                <NativeIcon name="pill" size={24} />
              </div>
              <div style={{ fontSize: 13, color: '#fff', fontWeight: 800, marginBottom: 4 }}>Курс пуст</div>
              <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.45, maxWidth: 320, margin: '0 auto 10px' }}>
                Нажми «Добавить» — выбери препарат, затем укажи дозу, частоту уколов и недели курса
              </div>
              <button
                onClick={openPicker}
                className="pc-btn2"
                style={{
                  background: 'var(--accent-purple-solid, #7c3aed)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 12,
                  padding: '9px 16px',
                  fontWeight: 800,
                  fontSize: 12,
                }}
              >
                + Добавить первый препарат
              </button>
            </div>
          )}
          {validation.warnings.length > 0 && (
            <div
              className="pc-glass"
              style={{
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                borderColor: 'rgba(245,158,11,0.20)',
                padding: '10px 12px',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#fbbf24',
                  marginBottom: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                ⚠️ Предупреждения{' '}
                <span
                  style={{
                    marginLeft: 'auto',
                    background: 'rgba(245,158,11,0.16)',
                    padding: '2px 7px',
                    borderRadius: 20,
                    fontSize: 10,
                  }}
                >
                  {validation.warnings.length}
                </span>
              </div>
              {validation.warnings.map((w, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 11,
                    color: '#fff',
                    padding: '4px 0 4px 14px',
                    position: 'relative',
                    lineHeight: 1.4,
                  }}
                >
                  <span style={{ position: 'absolute', left: 0, color: '#f59e0b' }}>•</span>
                  {w}
                </div>
              ))}
            </div>
          )}
          {interactions.length > 0 && (
            <div className="pc-glass" style={{ padding: 0, overflow: 'hidden' }}>
              <div
                style={{
                  padding: '10px 12px',
                  borderBottom: '1px solid rgba(255,255,255,0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                }}
              >
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 7,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(239,68,68,0.14)',
                    fontSize: 11,
                  }}
                >
                  ⚡
                </span>
                <span style={{ fontWeight: 800, fontSize: 12, color: '#fff' }}>Взаимодействия</span>
                <span
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    borderRadius: 20,
                    padding: '2px 8px',
                    fontSize: 10,
                    color: '#fff',
                    fontWeight: 700,
                  }}
                >
                  {interactions.length}
                </span>
                <span style={{ marginLeft: 'auto', fontSize: 10, color: '#fff' }}>проверь перед стартом</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {interactions.map((alert: any, i: number) => {
                  const isCrit = alert.type === 'critical';
                  return (
                    <div
                      key={i}
                      style={{
                        padding: '10px 12px',
                        borderBottom: i < interactions.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none',
                        borderLeft: `3px solid ${isCrit ? '#ef4444' : '#f59e0b'}`,
                        background: isCrit ? 'rgba(239,68,68,0.06)' : 'rgba(245,158,11,0.05)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '3px 7px',
                            borderRadius: 20,
                            letterSpacing: 0.4,
                            background: isCrit ? 'rgba(239,68,68,0.16)' : 'rgba(245,158,11,0.16)',
                            color: isCrit ? '#f87171' : '#fbbf24',
                            border: `1px solid ${isCrit ? 'rgba(239,68,68,0.22)' : 'rgba(245,158,11,0.22)'}`,
                          }}
                        >
                          {isCrit ? 'КРИТИЧНО' : 'ВНИМАНИЕ'}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#fff' }}>{alert.drugs?.join(' + ')}</span>
                      </div>
                      <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.45 }}>{alert.mechanism}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {course.length > 1 && (
            <div
              className="pc-glass"
              style={{
                padding: '10px 12px',
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
                background: 'rgba(0,0,0,0.18)',
              }}
            >
              <div style={{ fontSize: 11, color: '#fff' }}>
                Всего <b style={{ color: '#fff' }}>{course.length}</b>
              </div>
              <div style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.08)', alignSelf: 'center' }} />
              <div style={{ fontSize: 11, color: '#fff' }}>
                Длительность <b style={{ color: '#fff' }}>0–{totalWeeks} нед</b>
              </div>
              <div style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.08)', alignSelf: 'center' }} />
              <div style={{ fontSize: 11, color: '#fff' }}>
                Классов{' '}
                <b style={{ color: '#fff' }}>
                  {[...new Set(course.map((e) => subClass(e.substanceId)).filter(Boolean))].length}
                </b>
              </div>
            </div>
          )}
          {/* Постоянный CTA внизу списка: кнопка «+ Добавить» живёт только в шапке
              (на телефоне уезжает вверх за экран), а empty-state кнопка исчезает
              после первого препарата — пользователь видел «кнопки нет». */}
          {course.length > 0 && (
            <button
              onClick={openPicker}
              className="pc-btn2"
              aria-label="Добавить ещё препарат"
              style={{
                background: 'rgba(139,92,246,0.10)',
                color: '#fff',
                border: '1px dashed rgba(139,92,246,0.40)',
                borderRadius: 14,
                padding: '12px 16px',
                fontWeight: 800,
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                width: '100%',
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  fontSize: 14,
                  lineHeight: 1,
                  background: 'rgba(139,92,246,0.25)',
                  width: 20,
                  height: 20,
                  borderRadius: 7,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                +
              </span>
              Добавить ещё препарат
            </button>
          )}
        </>
      )}

      {viewTab === 'schedule' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {course.length === 0 ? (
            <div className="pc-glass" style={{ textAlign: 'center', padding: '30px 16px', borderStyle: 'dashed' }}>
              {isNativeApp() ? (
                <NativeEmptyArt kind="clipboard" size={52} />
              ) : (
                <div style={{ fontSize: 28, marginBottom: 8, opacity: 0.7 }}>📅</div>
              )}
              <div style={{ fontSize: 13, color: '#fff', fontWeight: 700, marginBottom: 4 }}>Нет препаратов</div>
              <div style={{ fontSize: 11, color: '#fff' }}>Добавь препараты на вкладке «Текущий»</div>
            </div>
          ) : (
            <>
              <div className="pc-glass" style={{ padding: '12px' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#fff',
                    marginBottom: 10,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                  }}
                >
                  📅 Недельное расписание{' '}
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: '#fff', fontWeight: 600 }}>
                    по дням частоты
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(42px, 1fr))', gap: 6 }}>
                  {scheduleData.map((day) => (
                    <div
                      key={day.day}
                      style={{
                        background: day.entries.length > 0 ? 'rgba(139,92,246,0.08)' : 'rgba(255,255,255,0.03)',
                        borderRadius: 12,
                        padding: '7px 5px',
                        textAlign: 'center',
                        border:
                          day.entries.length > 0
                            ? '1px solid rgba(139,92,246,0.18)'
                            : '1px solid rgba(255,255,255,0.06)',
                        minHeight: 84,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: day.entries.length > 0 ? '#a78bfa' : 'rgba(255,255,255,0.32)',
                          marginBottom: 6,
                          letterSpacing: 0.3,
                        }}
                      >
                        {day.day}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        {day.entries.length === 0 && <span style={{ fontSize: 11, color: '#fff' }}>—</span>}
                        {day.entries.map((item, i) => (
                          <div
                            key={i}
                            style={{
                              fontSize: 8,
                              color: '#fff',
                              background: `${item.color}18`,
                              borderRadius: 7,
                              padding: '3px 4px',
                              lineHeight: 1.25,
                              fontWeight: 700,
                              borderLeft: `2px solid ${item.color}`,
                              textAlign: 'left',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {PHARMA_DB[item.entry.substanceId]?.name || item.entry.substanceId}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="pc-glass" style={{ padding: '12px' }}>
                {(isNativeApp() || isDesktopApp()) && <RemindCard />}
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#fff',
                    marginBottom: 9,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                  }}
                >
                  <span style={{ display: 'inline-flex', color: '#c4b5fd' }}>
                    <NativeIcon name="pill" size={13} />
                  </span>{' '}
                  Дозировки по препаратам — редактируй дни{' '}
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: '#fff', opacity: 0.7 }}>
                    {course.length} позиций · тапни день
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {course.map((entry) => {
                    const cls = subClass(entry.substanceId);
                    const color = classColor(cls);
                    const isAct = (entry.startWeek || 0) <= currentWeek && currentWeek < entry.endWeek;
                    const selected =
                      Array.isArray((entry as any).injectionDays) && (entry as any).injectionDays.length
                        ? ((entry as any).injectionDays as number[])
                        : getDaysFromFreq(String(entry.frequency || ''));
                    return (
                      <div
                        key={entry.id}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          padding: '8px 9px',
                          background: isAct ? `${color}10` : 'rgba(255,255,255,0.03)',
                          borderRadius: 12,
                          border: `1px solid ${isAct ? color + '22' : 'rgba(255,255,255,0.06)'}`,
                          borderLeft: `3px solid ${color}`,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                          <div
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 8,
                              background: `${color}16`,
                              border: `1px solid ${color}22`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color,
                              flexShrink: 0,
                            }}
                          >
                            <NativeIcon name={CLASS_ICONS[cls] || 'pill'} size={13} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: 11,
                                fontWeight: 800,
                                color: '#fff',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {subName(entry.substanceId)}
                            </div>
                            <div style={{ fontSize: 10, color: '#fff' }}>{CLASS_LABELS[cls] || cls}</div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 800, color: isAct ? '#a78bfa' : '#fff' }}>
                              {entry.doseValue}{' '}
                              <span style={{ fontSize: 10, color: '#fff', fontWeight: 600 }}>{entry.doseUnit}</span>
                            </div>
                            <div style={{ fontSize: 10, color: '#fff' }}>
                              {freqDisplay(entry)} · нед {entry.startWeek || 0}–{entry.endWeek}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d, i) => {
                            const days =
                              Array.isArray((entry as any).injectionDays) && (entry as any).injectionDays.length
                                ? ((entry as any).injectionDays as number[])
                                : getDaysFromFreq(String(entry.frequency || ''));
                            const active = days.includes(i);
                            return (
                              <button
                                key={i}
                                onClick={() => {
                                  const cur =
                                    Array.isArray((entry as any).injectionDays) && (entry as any).injectionDays.length
                                      ? ((entry as any).injectionDays as number[])
                                      : getDaysFromFreq(String(entry.frequency || ''));
                                  const next = cur.includes(i)
                                    ? cur.filter((x) => x !== i)
                                    : [...cur, i].sort((a, b) => a - b);
                                  const nf = freqFromDays(next.length ? next : [i]);
                                  updateEntry(entry.id, {
                                    frequency: nf,
                                    injectionDays: next.length ? next : [i],
                                  } as any);
                                }}
                                style={{
                                  flex: 1,
                                  minWidth: 30,
                                  height: 26,
                                  borderRadius: 7,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  border: `1px solid ${active ? '#8b5cf6' : 'rgba(255,255,255,0.08)'}`,
                                  background: active ? 'rgba(139,92,246,0.18)' : 'rgba(255,255,255,0.04)',
                                  color: '#fff',
                                }}
                              >
                                {d}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {viewTab === 'graph' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {course.length === 0 || !graphData ? (
            <div className="pc-glass" style={{ textAlign: 'center', padding: '30px 16px', borderStyle: 'dashed' }}>
              <div
                style={{
                  fontSize: 28,
                  marginBottom: 8,
                  opacity: 0.6,
                  display: 'flex',
                  justifyContent: 'center',
                  color: '#fff',
                }}
              >
                <NativeIcon name="chart" size={28} />
              </div>
              <div style={{ fontSize: 13, color: '#fff', fontWeight: 700, marginBottom: 4 }}>
                Нет данных для графика
              </div>
              <div style={{ fontSize: 11, color: '#fff' }}>Добавь хотя бы один препарат</div>
            </div>
          ) : (
            <>
              <div className="pc-glass" style={{ padding: '12px' }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#fff',
                    marginBottom: 10,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                  }}
                >
                  <span style={{ display: 'inline-flex', color: '#c4b5fd' }}>
                    <NativeIcon name="chart" size={13} />
                  </span>{' '}
                  График курса{' '}
                  <span
                    style={{
                      marginLeft: 'auto',
                      fontSize: 11,
                      background: 'rgba(139,92,246,0.14)',
                      border: '1px solid rgba(139,92,246,0.18)',
                      color: '#a78bfa',
                      padding: '3px 8px',
                      borderRadius: 20,
                      fontWeight: 800,
                    }}
                  >
                    {totalWeeks} нед
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 0, marginBottom: 6, paddingLeft: 84 }}>
                  {graphData.map((w) => (
                    <div
                      key={w.week}
                      style={{
                        flex: 1,
                        textAlign: 'center',
                        fontSize: 8,
                        fontWeight: 700,
                        color: w.week === currentWeek ? '#a78bfa' : 'rgba(255,255,255,0.32)',
                        background: w.week === currentWeek ? 'rgba(139,92,246,0.12)' : 'transparent',
                        padding: '3px 0',
                        borderRadius: 6,
                      }}
                    >
                      {w.week}
                    </div>
                  ))}
                </div>
                {course.map((entry) => {
                  const cls = subClass(entry.substanceId);
                  const color = classColor(cls);
                  const sw = entry.startWeek || 0;
                  const ew = entry.endWeek || totalWeeks;
                  return (
                    <div key={entry.id} style={{ display: 'flex', alignItems: 'center', marginBottom: 6, gap: 6 }}>
                      <div
                        style={{
                          width: 78,
                          fontSize: 11,
                          color: '#fff',
                          textAlign: 'right',
                          paddingRight: 6,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontWeight: 700,
                        }}
                      >
                        {subName(entry.substanceId)}
                      </div>
                      <div
                        style={{
                          flex: 1,
                          display: 'flex',
                          position: 'relative',
                          height: 18,
                          background: 'rgba(255,255,255,0.04)',
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: '1px solid rgba(255,255,255,0.04)',
                        }}
                      >
                        <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
                          {graphData.map((w) => (
                            <div
                              key={w.week}
                              style={{
                                flex: 1,
                                height: '100%',
                                borderRight: '1px solid rgba(255,255,255,0.03)',
                                background: w.week === currentWeek ? 'rgba(139,92,246,0.08)' : 'transparent',
                              }}
                            />
                          ))}
                        </div>
                        <div
                          style={{
                            position: 'absolute',
                            top: 3,
                            bottom: 3,
                            left: `${(sw / totalWeeks) * 100}%`,
                            width: `${((ew - sw) / totalWeeks) * 100}%`,
                            borderRadius: 7,
                            background: `linear-gradient(90deg, ${color}66, ${color})`,
                            border: `1px solid ${color}66`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: `0 2px 8px ${color}33`,
                          }}
                        >
                          <span
                            style={{
                              fontSize: 7,
                              fontWeight: 800,
                              color: '#fff',
                              textShadow: '0 1px 4px rgba(0,0,0,0.45)',
                            }}
                          >
                            {entry.doseValue}
                            {entry.doseUnit}
                          </span>
                        </div>
                        {currentWeek >= sw && currentWeek < ew && (
                          <div
                            style={{
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              left: `${(currentWeek / totalWeeks) * 100}%`,
                              width: 2,
                              background: '#a78bfa',
                              borderRadius: 1,
                              boxShadow: '0 0 8px rgba(139,92,246,0.7)',
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
                {currentWeek >= 0 && (
                  <div style={{ fontSize: 10, color: '#fff', marginTop: 4, textAlign: 'center' }}>
                    ● Текущая неделя подсвечена фиолетовым
                  </div>
                )}
              </div>
              <div
                className="pc-glass"
                style={{ padding: '9px 12px', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}
              >
                <span style={{ fontSize: 10, fontWeight: 800, color: '#fff' }}>Легенда:</span>
                {[...new Set(course.map((e) => subClass(e.substanceId)))].map((cls) => {
                  const color = classColor(cls);
                  return (
                    <div key={cls} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <div
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 3,
                          background: `${color}66`,
                          border: `1px solid ${color}55`,
                        }}
                      />
                      <span style={{ fontSize: 10, color: '#fff', fontWeight: 600 }}>{CLASS_LABELS[cls] || cls}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {viewTab === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {historyCourses.length === 0 ? (
            <div className="pc-glass" style={{ textAlign: 'center', padding: '30px 16px', borderStyle: 'dashed' }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 8px',
                  background: 'rgba(245,158,11,0.10)',
                  border: '1px solid rgba(245,158,11,0.14)',
                  color: '#fbbf24',
                }}
              >
                <NativeIcon name="bookOpen" size={22} />
              </div>
              <div style={{ fontSize: 13, color: '#fff', fontWeight: 800, marginBottom: 4 }}>
                Нет сохранённых курсов
              </div>
              <div style={{ fontSize: 11, color: '#fff', lineHeight: 1.5 }}>
                Нажми «Завершить курс» на вкладке «Текущий»
                <br />
                чтобы сохранить курс в историю
              </div>
            </div>
          ) : (
            historyCourses.map((cr, i) => (
              <div key={i} className="pc-card2" style={{ padding: '12px', borderLeft: '3px solid #f59e0b' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 8,
                    gap: 8,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 800,
                        color: '#fff',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {cr.name}
                    </div>
                    <div style={{ fontSize: 10, color: '#fff' }}>
                      {cr.date} • {cr.entries.length} преп.
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                    <span
                      style={{
                        ...pillStyle,
                        fontSize: 10,
                        color: '#fbbf24',
                        background: 'rgba(245,158,11,0.12)',
                        border: '1px solid rgba(245,158,11,0.18)',
                        borderRadius: 20,
                      }}
                    >
                      {cr.entries.length} пр.
                    </span>
                    <button
                      onClick={async () => {
                        if (!confirm(`Восстановить курс "${cr.name}"?`)) return;
                        try {
                          await Promise.all(cr.entries.map((e) => db.put('course_log', e)));
                        } catch {}
                        setCourse(cr.entries);
                        const newHistory = historyCourses.filter((_, j) => j !== i);
                        setHistoryCourses(newHistory);
                        localStorage.setItem('he_course_history', JSON.stringify(newHistory));
                        notifyDataChange();
                        setViewTab('current');
                      }}
                      className="pc-btn2"
                      style={{
                        background: 'rgba(var(--pharma-accent-rgb, 0,230,138),0.12)',
                        border: '1px solid rgba(var(--pharma-accent-rgb, 0,230,138),0.22)',
                        color: 'var(--pharma-accent, #00e68a)',
                        borderRadius: 9,
                        padding: '6px 10px',
                        fontSize: 11,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <NativeIcon name="check" size={11} /> Восстановить
                    </button>
                    <button
                      onClick={() => {
                        if (!confirm(`Удалить "${cr.name}" из истории?`)) return;
                        const newHistory = historyCourses.filter((_, j) => j !== i);
                        setHistoryCourses(newHistory);
                        localStorage.setItem('he_course_history', JSON.stringify(newHistory));
                      }}
                      className="pc-btn2"
                      style={{
                        background: 'rgba(239,68,68,0.10)',
                        border: '1px solid rgba(239,68,68,0.18)',
                        color: '#f87171',
                        borderRadius: 9,
                        padding: '6px 9px',
                        fontSize: 11,
                        fontWeight: 800,
                      }}
                    >
                      ✕
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {cr.entries.map((entry: CourseEntry, j: number) => {
                    const cls = subClass(entry.substanceId);
                    const color = classColor(cls);
                    return (
                      <div
                        key={j}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 7,
                          padding: '6px 8px',
                          background: 'rgba(0,0,0,0.22)',
                          borderRadius: 10,
                          border: '1px solid rgba(255,255,255,0.05)',
                          borderLeft: `2px solid ${color}`,
                        }}
                      >
                        <span style={{ display: 'inline-flex', color, flexShrink: 0 }}>
                          <NativeIcon name={CLASS_ICONS[cls] || 'pill'} size={11} />
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#fff',
                            flex: 1,
                            minWidth: 0,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {subName(entry.substanceId)}
                        </span>
                        <span style={{ fontSize: 11, color: '#a78bfa', fontWeight: 800 }}>
                          {entry.doseValue}
                          {entry.doseUnit}
                        </span>
                        <span style={{ fontSize: 10, color: '#fff' }}>{freqDisplay(entry)}</span>
                        <span style={{ fontSize: 11, color: '#fff', whiteSpace: 'nowrap' }}>
                          {entry.startWeek || 0}–{entry.endWeek} нед
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {showPicker && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(6,8,12,0.82)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '12px',
          }}
          onClick={closePicker}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 440,
              maxHeight: '90vh',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 20,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '14px 16px 12px',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'var(--surface-2, #181d26)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                {draft ? (
                  <button
                    onClick={() => setDraft(null)}
                    className="pc-btn2"
                    aria-label="Назад к списку препаратов"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      color: '#fff',
                      padding: 0,
                    }}
                  >
                    ←
                  </button>
                ) : (
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(139,92,246,0.18)',
                      color: '#c4b5fd',
                    }}
                  >
                    <NativeIcon name="pill" size={14} />
                  </span>
                )}
                <span
                  style={{
                    fontWeight: 800,
                    fontSize: 14,
                    color: '#fff',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {draftSub ? draftSub.name : 'Добавить препарат'}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.08)',
                    padding: '2px 7px',
                    borderRadius: 20,
                    background: 'rgba(255,255,255,0.04)',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {draftSub ? CLASS_LABELS[draftSub.class] || draftSub.class : `${subsForClass.length} в классе`}
                </span>
              </div>
              <button
                onClick={closePicker}
                className="pc-btn2"
                aria-label="Закрыть выбор препарата"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  color: '#fff',
                  borderRadius: 10,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>

            {!draft && (
              <div
                style={{
                  padding: '8px 10px 6px',
                  display: 'flex',
                  gap: 5,
                  flexWrap: 'wrap',
                  borderBottom: '1px solid rgba(255,255,255,0.06)',
                  maxHeight: 120,
                  overflowY: 'auto',
                  background: 'rgba(0,0,0,0.14)',
                }}
              >
                {Object.entries(CLASS_LABELS).map(([cls, label]) => {
                  const hasSubs = SUBSTANCES_BY_CLASS[cls]?.length > 0;
                  if (!hasSubs) return null;
                  const isActive = pickerClass === cls;
                  const color = CLASS_COLORS[cls] || '#8b5cf6';
                  return (
                    <button
                      key={cls}
                      onClick={() => setPickerClass(cls)}
                      className="pc-btn2"
                      style={{
                        background: isActive ? `${color}22` : 'rgba(255,255,255,0.04)',
                        border: `1px solid ${isActive ? color + '55' : 'rgba(255,255,255,0.07)'}`,
                        color: isActive ? '#fff' : '#fff',
                        borderRadius: 20,
                        padding: '6px 11px',
                        fontSize: 11,
                        fontWeight: isActive ? 800 : 600,
                        whiteSpace: 'nowrap',
                        boxShadow: isActive ? `0 4px 12px ${color}22` : 'none',
                      }}
                    >
                      {label}
                      <span
                        style={{
                          marginLeft: 5,
                          fontSize: 11,
                          opacity: 0.6,
                          background: isActive ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)',
                          padding: '1px 5px',
                          borderRadius: 10,
                        }}
                      >
                        {SUBSTANCES_BY_CLASS[cls]?.length || 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div style={{ flex: 1, overflowY: 'auto', padding: '10px 10px 12px' }}>
              {draft && draftSub ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {/* Рекомендации базы: диапазон дозы, частота, T½ */}
                  <div
                    style={{
                      background: `${draftColor}12`,
                      border: `1px solid ${draftColor}2a`,
                      borderRadius: 14,
                      padding: '10px 12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: '#fff', opacity: 0.75 }}>
                        Рекомендуемый диапазон
                      </span>
                      <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 800, color: '#fff' }}>
                        {draftRange ? `${draftRange.min}–${draftRange.max} ${draftRange.unit}` : 'нет в базе'}
                      </span>
                    </div>
                    <div
                      style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 5, fontSize: 10, color: '#fff' }}
                    >
                      {freqRangeLabel(draftRange?.frequency) ? (
                        <span>
                          частота: <b>{freqRangeLabel(draftRange?.frequency)}</b>
                        </span>
                      ) : null}
                      {draftSub.pk?.halfLifeHours ? (
                        <span>
                          T½:{' '}
                          <b>
                            {draftSub.pk.halfLifeHours >= 168
                              ? `${(draftSub.pk.halfLifeHours / 168).toFixed(1)} нед`
                              : `${(draftSub.pk.halfLifeHours / 24).toFixed(1)} дн`}
                          </b>
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Дозировка */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 6 }}>Дозировка</div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="number"
                        inputMode="decimal"
                        value={draft.dose}
                        aria-label="Дозировка препарата"
                        placeholder="доза"
                        onChange={(e) => setDraft({ ...draft, dose: e.target.value })}
                        className="pc-input2"
                        style={{
                          flex: 2,
                          padding: '9px 10px',
                          background: 'rgba(0,0,0,0.32)',
                          border: `1px solid ${draftDose > 0 ? draftColor + '88' : 'rgba(239,68,68,0.5)'}`,
                          borderRadius: 10,
                          color: '#fff',
                          fontSize: 13,
                          fontWeight: 800,
                          boxSizing: 'border-box',
                          minWidth: 0,
                        }}
                      />
                      <select
                        value={draft.unit}
                        aria-label="Единица дозировки"
                        onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
                        style={{
                          flex: 1,
                          padding: '9px 6px',
                          background: 'rgba(0,0,0,0.32)',
                          border: '1px solid rgba(255,255,255,0.10)',
                          borderRadius: 10,
                          color: '#fff',
                          fontSize: 11,
                          fontWeight: 700,
                          boxSizing: 'border-box',
                          minWidth: 64,
                        }}
                      >
                        {UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u} style={{ background: '#1a1a1f' }}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    {draftRange && draftRange.min > 0 && draftRange.max > 0 ? (
                      <div style={{ fontSize: 10, color: '#fff', opacity: 0.6, marginTop: 4 }}>
                        в базе: {draftRange.min}–{draftRange.max} {draftRange.unit}
                      </div>
                    ) : (
                      <div style={{ fontSize: 10, color: '#fff', opacity: 0.6, marginTop: 4 }}>
                        диапазон в базе не задан — укажи дозу и единицу сам
                      </div>
                    )}
                  </div>

                  {/* Частота уколов */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 6 }}>
                      <span style={{ fontSize: 11, fontWeight: 800, color: '#fff' }}>Частота уколов</span>
                      <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: '#c4b5fd' }}>
                        {draft.days.length > 0
                          ? `${draft.days.length}×/нед · ${[...draft.days]
                              .sort((a, b) => a - b)
                              .map((d) => WEEKDAYS_RU[d])
                              .join(', ')}`
                          : 'выбери дни'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 5 }}>
                      {WEEKDAYS_RU.map((day, idx) => {
                        const on = draft.days.includes(idx);
                        return (
                          <button
                            key={idx}
                            aria-pressed={on}
                            aria-label={`День ${day} приёма`}
                            onClick={() =>
                              setDraft({
                                ...draft,
                                days: on
                                  ? draft.days.filter((d) => d !== idx)
                                  : [...draft.days, idx].sort((a, b) => a - b),
                              })
                            }
                            className="pc-btn2"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              height: 34,
                              borderRadius: 9,
                              fontSize: 10,
                              fontWeight: 800,
                              cursor: 'pointer',
                              padding: 0,
                              border: `1px solid ${on ? draftColor : 'rgba(255,255,255,0.08)'}`,
                              background: on ? `${draftColor}2e` : 'rgba(255,255,255,0.04)',
                              color: '#fff',
                            }}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Начало и конец курса */}
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#fff', marginBottom: 6 }}>
                      Начало и конец курса
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          background: 'rgba(0,0,0,0.2)',
                          padding: '7px 9px',
                          borderRadius: 10,
                          border: '1px solid rgba(255,255,255,0.07)',
                        }}
                      >
                        <span style={{ fontSize: 10, color: '#fff', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          с нед
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={draft.startWeek}
                          aria-label="Начало курса, неделя"
                          onChange={(e) =>
                            setDraft({ ...draft, startWeek: Math.max(0, parseInt(e.target.value, 10) || 0) })
                          }
                          className="pc-input2"
                          style={{
                            flex: 1,
                            width: '100%',
                            minWidth: 0,
                            padding: '5px 6px',
                            background: 'rgba(255,255,255,0.06)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 8,
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 800,
                            boxSizing: 'border-box',
                          }}
                        />
                      </label>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          background: 'rgba(0,0,0,0.2)',
                          padding: '7px 9px',
                          borderRadius: 10,
                          border: '1px solid rgba(255,255,255,0.07)',
                        }}
                      >
                        <span style={{ fontSize: 10, color: '#fff', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          по нед
                        </span>
                        <input
                          type="number"
                          min={0}
                          value={draft.endWeek}
                          aria-label="Конец курса, неделя"
                          onChange={(e) =>
                            setDraft({ ...draft, endWeek: Math.max(0, parseInt(e.target.value, 10) || 0) })
                          }
                          className="pc-input2"
                          style={{
                            flex: 1,
                            width: '100%',
                            minWidth: 0,
                            padding: '5px 6px',
                            background: 'rgba(255,255,255,0.06)',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 8,
                            color: '#fff',
                            fontSize: 12,
                            fontWeight: 800,
                            boxSizing: 'border-box',
                          }}
                        />
                      </label>
                    </div>
                    <div style={{ fontSize: 10, color: '#fff', opacity: 0.6, marginTop: 4 }}>
                      {draftWeeks} нед · недели {draft.startWeek}–{Math.max(draft.startWeek, draft.endWeek)}
                      {draftDateOfWeek(draft.startWeek) && draftDateOfWeek(draft.endWeek)
                        ? ` · ${draftDateOfWeek(draft.startWeek)} → ${draftDateOfWeek(Math.max(draft.startWeek, draft.endWeek))}`
                        : ''}
                      {draft.endWeek < draft.startWeek ? ' · конец раньше начала, поправь' : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => setDraft(null)}
                      className="pc-btn2"
                      style={{
                        flex: 1,
                        padding: '11px 10px',
                        borderRadius: 12,
                        fontWeight: 800,
                        fontSize: 12,
                        cursor: 'pointer',
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.09)',
                        color: '#fff',
                      }}
                    >
                      ← Назад
                    </button>
                    <button
                      onClick={() => void confirmDraft()}
                      disabled={!draftReady}
                      className="pc-btn2"
                      style={{
                        flex: 2,
                        padding: '11px 10px',
                        borderRadius: 12,
                        fontWeight: 800,
                        fontSize: 12,
                        cursor: draftReady ? 'pointer' : 'not-allowed',
                        background: draftReady ? 'var(--accent-purple-solid, #7c3aed)' : 'rgba(255,255,255,0.07)',
                        border: draftReady ? '1px solid rgba(139,92,246,0.4)' : '1px solid rgba(255,255,255,0.07)',
                        color: draftReady ? '#fff' : 'rgba(255,255,255,0.45)',
                        boxShadow: draftReady ? '0 6px 18px rgba(139,92,246,0.28)' : 'none',
                      }}
                    >
                      Добавить в курс
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginBottom: 12 }}>
                  {subsForClass.map((sub) => {
                    const color = CLASS_COLORS[sub.class] || '#8b5cf6';
                    const detail = getPharmaDetail(sub.id) ?? sub;
                    const hl = detail.pk?.halfLifeHours;
                    return (
                      <div
                        key={sub.id}
                        onClick={() => openDraft(sub)}
                        title={`Настроить ${sub.name}`}
                        className="pc-sub-btn2"
                        style={{
                          background: 'rgba(255,255,255,0.04)',
                          border: '1px solid rgba(255,255,255,0.07)',
                          borderRadius: 14,
                          padding: '11px 9px',
                          cursor: 'pointer',
                          textAlign: 'center',
                          position: 'relative',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            height: 3,
                            background: color,
                            opacity: 0.85,
                          }}
                        />
                        <div style={{ fontWeight: 800, fontSize: 11, color: '#fff', marginBottom: 3, lineHeight: 1.3 }}>
                          {sub.name}
                        </div>
                        <div style={{ fontSize: 11, color: '#fff', marginBottom: 6, lineHeight: 1.3 }}>
                          {hl ? (hl >= 168 ? `T½ ${(hl / 168).toFixed(1)} нед` : `T½ ${(hl / 24).toFixed(1)} дн`) : ''}
                          {detail.dosageRange
                            ? ` · ${detail.dosageRange.min}–${detail.dosageRange.max} ${detail.dosageRange.unit}`
                            : ''}
                        </div>
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            background: 'rgba(255,255,255,0.06)',
                            color: '#fff',
                            border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 20,
                            padding: '4px 10px',
                            fontSize: 10,
                            fontWeight: 800,
                          }}
                        >
                          Настроить →
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
