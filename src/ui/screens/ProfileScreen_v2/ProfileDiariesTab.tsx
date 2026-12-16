/**
 * ProfileDiariesTab — вкладка "Дневники".
 * Встроенные дневники (в Профиле) с кнопками добавления записей + быстрый доступ
 * к дневникам в других блоках (открывает конкретный дневник/отчёт).
 */
import React, { useState, useEffect } from 'react';
import { getWeightLog, saveWeightLog, WEIGHT_LOG_KEY } from '../../../engines/profile-store';
import type { WeightPhotoRecord } from '../../../engines/weight-photo-store';
import { readDiaryEntries, saveDiaryEntries } from '../../../engines/diary-storage';
import { useProfileRefresh } from '../../../core/profile-manager';
import { AccordionSection, colors } from './ui';
import {
  dailyCompletion,
  computePace,
  currentStreak,
  todayIso,
  buildWeeklyHistogram,
  crossCorrelation,
  computeAllCorrelations,
  CORRELATION_PAIRS,
  type DiaryKey,
  type WeeklyHistogramGoal,
} from './diary-helpers';
import { calculateTrend } from './diaries/BPDiary/bp-trend-prediction';
import { buildDiariesExportHtml } from './diary-pdf-export';
import { saveTextFileApk, printHtmlApk, shareOutcomeLabel } from '../../../core/apk-share';
import { useAndroidBackHandler } from '../../../core/use-android-back';
import { localIsoDate } from '../../../core/local-date';
import { DiaryCard } from './diary-ui';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import { SleepDiary } from './diaries/SleepDiary/SleepDiary';
import { BPDiary } from './diaries/BPDiary/BPDiary';
import { WeightDiary } from './diaries/WeightDiary/WeightDiary';
import { InjectionDiary } from './diaries/InjectionDiary/InjectionDiary';
import { HealthDiary } from './diaries/HealthDiary/HealthDiary';
import { CardioDiary } from './diaries/CardioDiary/CardioDiary';
import {
  AddSleepModal,
  AddBPModal,
  AddBodyMeasurementsModal,
  AddInjectionModal,
  AddHealthModal,
  AddCardioModal,
  PAIN_ZONES,
  NEURO_SYMPTOMS,
  ACNE_AREAS,
  HEMATO_SYMPTOMS,
  DIARY_META,
  pushUndoAction,
  topUndo,
  dismissTopUndo,
  ROUTINE_STEPS,
  routineNextStep,
  routineStepIndex,
  ROUTINE_STEP_LABELS,
  ROUTINE_KIND_LABELS,
  migrateLegacyRoutine,
  type ActiveRoutine,
  type UndoAction,
  AddWeightModal,
} from './diary-modals';
import {
  getUnifiedHealthEntries,
  saveUnifiedHealthEntries,
  type UnifiedHealthEntry,
} from '../../../engines/health-diary.engine';
import { commitBpEntries, getBpEntries, generateEntryId, type BPEntry as CoreBPEntry } from '../../../core/bp-hr-data';
import { loadCardioLog, replaceCardioLog, type CardioLogEntry } from '../../../engines/lms/cardio-diary.engine';
import { type WeightEntry } from '../../../engines/profile-store';

/** Карта deep-link `initialView` → открытый дневник. Неизвестное значение → список. */
const INITIAL_DIARY_VIEWS: Record<string, DiaryKey> = {
  sleep: 'sleep',
  bp: 'bp',
  weight: 'weight',
  measurements: 'measurements',
  injection: 'injection',
  health: 'health',
  cardio: 'cardio',
};

function resolveInitialDiaryView(view?: string): DiaryKey | null {
  if (!view || view === 'diary') return null;
  return INITIAL_DIARY_VIEWS[view] ?? null;
}

/* ── Типы для встроенных дневников ── */

const SLEEP_DIARY_KEY = 'he_sleep_diary';
interface SleepEntry {
  date: string;
  hours: number;
  quality: number;
  awakenings: number;
  bedtime: string;
  wakeTime: string;
  notes?: string;
}
const BP_DIARY_KEY = 'he_bp_diary';
interface BPEntry {
  id?: string;
  date: string;
  timestamp?: number;
  systolic: number;
  diastolic: number;
  hr?: number;
  pulse?: number;
  timeOfDay?: string;
  arm?: 'left' | 'right' | string;
  position?: 'sitting' | 'lying' | 'standing' | string;
  symptoms?: string[];
  medicationTaken?: boolean;
  notes?: string;
}
const INJECTION_DIARY_KEY = 'he_injection_diary';
interface InjectionEntry {
  date: string;
  substance: string;
  dose: string;
  zone: string;
  side: 'left' | 'right';
  volumeMl: number;
  needleGauge: string;
  technique: string;
  painLevel: number;
  pipLevel: number;
  swelling: number;
  redness: boolean;
  lump: boolean;
  bruise: boolean;
  fever?: boolean;
  notes?: string;
}
const SYMPTOMS_DIARY_KEY = 'he_symptoms_diary';
export interface SymptomEntry {
  date: string;
  name: string;
  severity: 1 | 2 | 3 | 4 | 5;
  duration?: string;
  notes?: string;
}
const PAIN_DIARY_KEY = 'he_pain_diary';
export interface PainEntry {
  date: string;
  zones: Record<string, number>;
  totalScore: number;
  notes?: string;
}
const NEURO_DIARY_KEY = 'he_neuro_diary';
export interface NeuroEntry {
  date: string;
  symptoms: Record<string, boolean>;
  totalScore: number;
  notes?: string;
}
const ACNE_DIARY_KEY = 'he_acne_diary';
export interface AcneEntry {
  date: string;
  areas: Record<string, number>;
  totalScore: number;
  notes?: string;
}
const HEMATO_DIARY_KEY = 'he_hemato_diary';
export interface HematoEntry {
  date: string;
  symptoms: Record<string, boolean>;
  totalScore: number;
  notes?: string;
}
const HEALTH_DIARY_KEY = 'he_health_diary';

interface BuiltInDiaryRow {
  key: DiaryKey;
  count: number;
  last: string;
}

/* ── Хелперы localStorage (единый слой — diary-storage.ts) ── */

function loadDiary<T>(key: string): T[] {
  return readDiaryEntries<T>(key);
}
function saveDiary<T>(key: string, data: T[], silent = false): boolean {
  let ok: unknown = false;
  try {
    ok = saveDiaryEntries<T>(key, data);
  } catch {
    ok = false;
  }
  if (ok === false) {
    if (!silent) {
      try {
        (window as any).showToast?.('⚠ Не удалось сохранить запись: недостаточно места на устройстве');
      } catch {
        /* ignore */
      }
    }
    return false;
  }
  return true;
}

function toastWeightSaveError(): void {
  try {
    (window as any).showToast?.('⚠ Не удалось сохранить вес: недостаточно места на устройстве');
  } catch {
    /* ignore */
  }
}

function latestDiaryDate(arr: { date: string; timestamp?: number }[]): string {
  return (
    [...arr].sort(
      (a, b) => (b.timestamp ?? new Date(b.date).getTime()) - (a.timestamp ?? new Date(a.date).getTime()),
    )[0]?.date || ''
  );
}

let undoTimer: ReturnType<typeof setTimeout> | null = null;

interface QuickLink {
  icon: string;
  label: string;
  target: string;
  color: string;
  desc?: string;
}

const Snackbar: React.FC<{ action: UndoAction | null; onUndo: () => void; onDismiss: () => void }> = ({
  action,
  onUndo,
  onDismiss,
}) => {
  useEffect(() => {
    if (!action) return;
    if (undoTimer) clearTimeout(undoTimer);
    const remaining = Math.max(0, action.expiresAt - Date.now());
    undoTimer = setTimeout(onDismiss, remaining);
    return () => {
      if (undoTimer) {
        clearTimeout(undoTimer);
        undoTimer = null;
      }
    };
  }, [action, onDismiss]);
  if (!action) return null;
  const remaining = Math.max(0, action.expiresAt - Date.now());
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 80,
        zIndex: 1100,
        maxWidth: 480,
        margin: '0 auto',
        background: 'rgba(22,22,28,0.92)',
        backdropFilter: 'blur(14px)',
        border: '1px solid rgba(255,255,255,0.14)',
        borderRadius: 16,
        padding: '10px 14px 8px',
        boxShadow: '0 14px 44px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06)',
        animation: 'snackbar-in 0.28s cubic-bezier(0.32, 0.72, 0.28, 1)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ flex: 1, color: '#fff', fontSize: 13, fontWeight: 600 }}>{action.label}</span>
        <button
          onClick={onUndo}
          style={{
            background: 'linear-gradient(135deg, #34d399, #22c55e)',
            border: 'none',
            color: '#04120c',
            padding: '10px 14px',
            borderRadius: 10,
            fontSize: 12,
            fontWeight: 800,
            cursor: 'pointer',
            minHeight: 44,
            boxShadow: '0 3px 12px rgba(52,211,153,0.3)',
            flexShrink: 0,
          }}
        >
          ↩ Отменить
        </button>
        <button
          onClick={onDismiss}
          aria-label="Закрыть уведомление"
          style={{
            background: 'transparent',
            border: 'none',
            color: '#ffffff',
            fontSize: 18,
            cursor: 'pointer',
            minWidth: 44,
            minHeight: 44,
            flexShrink: 0,
          }}
        >
          ✕
        </button>
      </div>
      <div
        style={{
          height: 3,
          borderRadius: 999,
          background: 'rgba(255,255,255,0.07)',
          marginTop: 8,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            borderRadius: 999,
            background: 'linear-gradient(90deg, #34d399, #3b82f6)',
            animation: `snackbar-shrink ${Math.max(200, remaining)}ms linear forwards`,
          }}
        />
      </div>
    </div>
  );
};

// Экспортированы для теста диплинков: каждая цель обязана быть в NAV_TARGETS (App).
export const QUICK_DIARY_LINKS: QuickLink[] = [
  {
    icon: '🍽',
    label: 'Дневник питания',
    target: 'nutrition-diary',
    color: colors.green,
    desc: 'Питание: КБЖУ, приёмы, анализ рациона',
  },
  {
    icon: '🏋️',
    label: 'Журнал тренировок',
    target: 'workout-log',
    color: colors.blue,
    desc: 'Тренировочный дневник со снарядами',
  },
  {
    icon: '💊',
    label: 'Мой курс',
    target: 'pharma-course',
    color: colors.warning,
    desc: 'Текущий курс, фазы, дозировки',
  },
  {
    icon: '🛡',
    label: 'Дневник поддержки',
    target: 'support-diary',
    color: colors.purple,
    desc: 'Приём БАДов, протоколы, побочки',
  },
  {
    icon: '🧪',
    label: 'Анализы',
    target: 'labs-diary',
    color: colors.teal,
    desc: 'Результаты лабораторных исследований',
  },
];

// Экспортированы для теста диплинков: каждая цель обязана быть в NAV_TARGETS (App).
export const QUICK_REPORT_LINKS: QuickLink[] = [
  {
    icon: '🏋️',
    label: 'Тренер-отчёт',
    target: 'training-analytics',
    color: colors.blue,
    desc: 'Анализ тренировок, прогрессии',
  },
  {
    icon: '💊',
    label: 'Фарма-отчёт',
    target: 'pharma-reports',
    color: colors.warning,
    desc: 'Курс, фазы, перекрёстные риски',
  },
  {
    icon: '🩺',
    label: 'Врач-отчёт',
    target: 'labs-reports',
    color: colors.danger,
    desc: 'Анализы: отклонения, динамика',
  },
  {
    icon: '🍽',
    label: 'Отчёт по питанию',
    target: 'nutrition-reports',
    color: colors.green,
    desc: 'КБЖУ за день/неделю/месяц',
  },
  {
    icon: '🛡',
    label: 'Отчёт поддержки',
    target: 'support-reports',
    color: colors.purple,
    desc: 'Совместимость, побочки',
  },
  { icon: '⚠️', label: 'Отчёт по рискам', target: 'risk-reports', color: '#f97316', desc: 'Риск по системам органов' },
  {
    icon: '📊',
    label: 'Кастомный отчёт',
    target: 'custom-report',
    color: colors.orange,
    desc: 'Сводный отчёт по разделам',
  },
];

/* ── QuickLinkRow (вынесен из тела компонента для предотвращения ре-маунта) ── */

const QuickLinkRow: React.FC<{ links: QuickLink[]; ariaLabel: string; onNavigate?: (s: string) => void }> = ({
  links,
  ariaLabel,
  onNavigate,
}) => (
  <div
    role="navigation"
    aria-label={ariaLabel}
    className="pf-quicklinks"
    style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}
  >
    {links.map((link) => (
      <button
        key={link.target}
        onClick={() => onNavigate?.(link.target)}
        aria-label={`Открыть ${link.label}: ${link.desc || ''}`}
        className="pf-quicklink"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '13px 14px',
          borderRadius: 16,
          cursor: 'pointer',
          textAlign: 'left',
          minHeight: 64,
          background: `linear-gradient(135deg, ${link.color}1c, ${link.color}08)`,
          border: `1px solid ${link.color}45`,
          color: colors.text,
          boxShadow: '0 6px 18px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.06)',
          transition: 'transform 0.15s, box-shadow 0.15s, background 0.15s',
          position: 'relative',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = `${link.color}26`;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = `linear-gradient(135deg, ${link.color}1c, ${link.color}08)`;
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 40,
            height: 40,
            borderRadius: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: `linear-gradient(135deg, ${link.color}35, ${link.color}12)`,
            border: `1px solid ${link.color}45`,
            boxShadow: `0 4px 12px ${link.color}26, inset 0 1px 0 rgba(255,255,255,0.12)`,
            fontSize: 19,
            flexShrink: 0,
            color: '#fff',
          }}
        >
          {link.icon}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff', letterSpacing: '-0.1px' }}>{link.label}</div>
          {link.desc && (
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 3, lineHeight: 1.4 }}>
              {link.desc}
            </div>
          )}
        </div>
        <span
          aria-hidden="true"
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: `${link.color}16`,
            border: `1px solid ${link.color}30`,
            color: '#fff',
            fontSize: 14,
            fontWeight: 800,
          }}
        >
          →
        </span>
      </button>
    ))}
  </div>
);

/* ── Главный компонент ── */

export const ProfileDiariesTab: React.FC<{
  onNavigate?: (screen: string) => void;
  initialView?: string;
}> = ({ onNavigate, initialView }) => {
  useProfileRefresh();
  const [activeDiary, setActiveDiary] = useState<DiaryKey | null>(() => resolveInitialDiaryView(initialView));

  useEffect(() => {
    setActiveDiary(resolveInitialDiaryView(initialView));
  }, [initialView]);

  const [sleepEntries, setSleepEntries] = useState<SleepEntry[]>([]);
  const [bpEntries, setBpEntries] = useState<BPEntry[]>([]);
  const [injectionEntries, setInjectionEntries] = useState<InjectionEntry[]>([]);
  const [symptomEntries, setSymptomEntries] = useState<SymptomEntry[]>([]);
  const [painEntries, setPainEntries] = useState<PainEntry[]>([]);
  const [neuroEntries, setNeuroEntries] = useState<NeuroEntry[]>([]);
  const [acneEntries, setAcneEntries] = useState<AcneEntry[]>([]);
  const [hematoEntries, setHematoEntries] = useState<HematoEntry[]>([]);
  const [healthEntries, setHealthEntries] = useState<UnifiedHealthEntry[]>([]);
  const [weights, setWeights] = useState<ReturnType<typeof getWeightLog>>([]);
  const [cardioLog, setCardioLog] = useState<ReturnType<typeof loadCardioLog>>([]);

  const [addSleepOpen, setAddSleepOpen] = useState(false);
  const [addBPOpen, setAddBPOpen] = useState(false);
  const [addInjectionOpen, setAddInjectionOpen] = useState(false);
  const [addHealthOpen, setAddHealthOpen] = useState(false);
  const [addBodyMeasurementsOpen, setAddBodyMeasurementsOpen] = useState(false);
  const [addWeightOpen, setAddWeightOpen] = useState(false);
  const [addCardioOpen, setAddCardioOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [undoQueue, setUndoQueue] = useState<UndoAction[]>([]);
  /** Поколение операций с фото/дневниками: undo-восстановление фото
   *  прерывается, если после него начался новый сброс или новое undo. */
  const resetPhotoGeneration = React.useRef(0);
  /** Очередь операций с фото (сброс/undo), чтобы они не перемешивались. */
  const photoOpChain = React.useRef<Promise<void>>(Promise.resolve());
  const enqueuePhotoOp = (op: () => Promise<void>): Promise<void> => {
    const next = photoOpChain.current.then(op, op);
    photoOpChain.current = next.catch(() => {});
    return next;
  };

  useEffect(() => {
    if (!activeDiary && !quickAddOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (quickAddOpen) setQuickAddOpen(false);
      else if (activeDiary) setActiveDiary(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDiary, quickAddOpen]);

  const anyQuickAddModalOpen =
    addSleepOpen ||
    addBPOpen ||
    addInjectionOpen ||
    addHealthOpen ||
    addBodyMeasurementsOpen ||
    addWeightOpen ||
    addCardioOpen;

  useAndroidBackHandler(!!activeDiary || anyQuickAddModalOpen || quickAddOpen, () => {
    if (quickAddOpen) {
      setQuickAddOpen(false);
      return;
    }
    if (anyQuickAddModalOpen) {
      setAddSleepOpen(false);
      setAddBPOpen(false);
      setAddInjectionOpen(false);
      setAddHealthOpen(false);
      setAddBodyMeasurementsOpen(false);
      setAddWeightOpen(false);
      setAddCardioOpen(false);
      return;
    }
    if (activeDiary) setActiveDiary(null);
  });

  const ROUTINE_KEY = 'he_routine_active';
  const [routine, setRoutine] = useState<ActiveRoutine | null>(() => {
    try {
      return migrateLegacyRoutine(sessionStorage.getItem(ROUTINE_KEY));
    } catch {
      return null;
    }
  });
  /** Рутинг персистентен: переживает переключение вкладок и перезагрузку. */
  const setRoutinePersist = (r: ActiveRoutine | null) => {
    setRoutine(r);
    try {
      if (r) sessionStorage.setItem(ROUTINE_KEY, JSON.stringify(r));
      else sessionStorage.removeItem(ROUTINE_KEY);
    } catch {}
  };
  const routineTotal = routine ? ROUTINE_STEPS[routine.kind].length : 0;
  const routineIdx = routine ? Math.max(0, routineStepIndex(routine.kind, routine.step)) : 0;

  /** Завершить текущий шаг рутинга: сохранить, перейти к следующему (открыв его) или закрыть. */
  const advanceRoutine = () => {
    if (!routine) return;
    const next = routineNextStep(routine.kind, routine.step);
    const r = next ? { kind: routine.kind, step: next } : null;
    setRoutinePersist(r);
    if (r) openRoutineStepModal(r);
  };
  /** Открыть модалку текущего шага рутинга. */
  const openRoutineStepModal = (r: ActiveRoutine) => {
    if (r.step === 'sleep') setAddSleepOpen(true);
    else if (r.step === 'bp') setAddBPOpen(true);
    else if (r.step === 'weight') setAddBodyMeasurementsOpen(true);
    else if (r.step === 'health') setAddHealthOpen(true);
  };
  const routineUndoLabel = (action: string) =>
    routine ? `${ROUTINE_KIND_LABELS[routine.kind]} · ${ROUTINE_STEP_LABELS[routine.step]}: ${action}` : action;

  const pushUndo = (label: string, undo: () => void) => {
    setUndoQueue((q) => pushUndoAction(q, label, undo));
  };
  const dismissTopUndoAction = () => {
    setUndoQueue((q) => dismissTopUndo(q));
  };
  const applyTopUndo = () => {
    const top = topUndo(undoQueue);
    if (!top) return;
    top.undo();
    dismissTopUndoAction();
  };

  /**
   * Честное сохранение веса: состояние, undo и шаг рутинга меняются только
   * после успешной записи. При ошибке — тост и прежнее состояние без undo.
   */
  const commitWeightSave = async (entry: any): Promise<boolean> => {
    const prev = getWeightLog() || [];
    const replaced = prev.some((x) => x.date === entry.date);
    const updated = [...prev.filter((x) => x.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date));
    const routineAtWeight = routine?.step === 'weight';
    const label = routineAtWeight
      ? routineUndoLabel('вес записан')
      : replaced
        ? 'Запись веса обновлена'
        : 'Запись веса добавлена';
    try {
      await saveWeightLog(updated);
    } catch {
      toastWeightSaveError();
      return false;
    }
    setWeights(updated);
    pushUndo(label, () => {
      setWeights(prev);
      void saveWeightLog(prev).catch(() => toastWeightSaveError());
    });
    if (routineAtWeight) advanceRoutine();
    return true;
  };

  const setAddXxxOpenForKey = (key: DiaryKey) => {
    if (key === 'sleep') setAddSleepOpen(true);
    else if (key === 'bp') setAddBPOpen(true);
    else if (key === 'weight' || key === 'measurements') setAddBodyMeasurementsOpen(true);
    else if (key === 'injection') setAddInjectionOpen(true);
    else if (key === 'cardio') setActiveDiary('cardio');
    else if (
      key === 'health' ||
      key === 'symptoms' ||
      key === 'pain' ||
      key === 'neuro' ||
      key === 'acne' ||
      key === 'hemato'
    )
      setAddHealthOpen(true);
  };

  interface DiaryGoals {
    sleepHours: number;
    weightKg: number;
    systolicTarget: number;
  }
  const GOALS_KEY = 'he_diary_goals';
  const [goals, setGoals] = useState<DiaryGoals>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(GOALS_KEY) || '{}');
      return {
        sleepHours: Number(raw.sleepHours) || 0,
        weightKg: Number(raw.weightKg) || 0,
        systolicTarget: Number(raw.systolicTarget) || 0,
      };
    } catch {
      return { sleepHours: 0, weightKg: 0, systolicTarget: 0 };
    }
  });
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const saveGoals = (next: DiaryGoals) => {
    setGoals(next);
    try {
      localStorage.setItem(GOALS_KEY, JSON.stringify(next));
    } catch {}
    // Двусторонняя синхронизация sleepHours ↔ he_sleep_goals.targetHours
    try {
      const sleepRaw = JSON.parse(localStorage.getItem('he_sleep_goals') || '{}');
      if (Number.isFinite(next.sleepHours) && next.sleepHours > 0 && sleepRaw.targetHours !== next.sleepHours) {
        localStorage.setItem('he_sleep_goals', JSON.stringify({ ...sleepRaw, targetHours: next.sleepHours }));
      }
    } catch {}
  };

  const refresh = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(GOALS_KEY) || '{}');
      setGoals({
        sleepHours: Number(raw.sleepHours) || 0,
        weightKg: Number(raw.weightKg) || 0,
        systolicTarget: Number(raw.systolicTarget) || 0,
      });
    } catch {}
    try {
      setSleepEntries(loadDiary<SleepEntry>(SLEEP_DIARY_KEY));
    } catch {}
    try {
      setBpEntries(
        getBpEntries().map((entry): BPEntry => ({
          id: entry.id,
          date: entry.date,
          timestamp: entry.timestamp,
          systolic: entry.systolic,
          diastolic: entry.diastolic,
          hr: entry.hr,
          pulse: entry.hr,
          timeOfDay: entry.timeOfDay,
          arm: entry.arm,
          position: entry.position,
          symptoms: entry.symptoms,
          medicationTaken: entry.medicationTaken,
          notes: entry.notes,
        })),
      );
    } catch {}
    try {
      setInjectionEntries(loadDiary<InjectionEntry>(INJECTION_DIARY_KEY));
    } catch {}
    try {
      setSymptomEntries(loadDiary<SymptomEntry>(SYMPTOMS_DIARY_KEY));
    } catch {}
    try {
      setPainEntries(loadDiary<PainEntry>(PAIN_DIARY_KEY));
    } catch {}
    try {
      setNeuroEntries(loadDiary<NeuroEntry>(NEURO_DIARY_KEY));
    } catch {}
    try {
      setAcneEntries(loadDiary<AcneEntry>(ACNE_DIARY_KEY));
    } catch {}
    try {
      setHematoEntries(loadDiary<HematoEntry>(HEMATO_DIARY_KEY));
    } catch {}
    try {
      setWeights(getWeightLog());
    } catch {}
    setHealthEntries(getUnifiedHealthEntries());
    setCardioLog(loadCardioLog());
  };

  useEffect(() => {
    refresh();
  }, []);

  const lastDate = (arr: { date: string }[]): string => {
    if (arr.length === 0) return '';
    return latestDiaryDate(arr);
  };

  const getEntryArray = (key: DiaryKey): { date: string }[] => {
    if (key === 'sleep') return sleepEntries;
    if (key === 'bp') return bpEntries;
    if (key === 'weight' || key === 'measurements') return weights;
    if (key === 'cardio') return cardioLog;
    if (key === 'injection') return injectionEntries;
    if (
      key === 'health' ||
      key === 'symptoms' ||
      key === 'pain' ||
      key === 'neuro' ||
      key === 'acne' ||
      key === 'hemato'
    )
      return healthEntries;
    return [];
  };

  const daysSinceLast = (arr: { date: string }[]): number | null => {
    if (arr.length === 0) return null;
    const last = new Date(latestDiaryDate(arr));
    if (isNaN(last.getTime())) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    last.setHours(0, 0, 0, 0);
    return Math.floor((today.getTime() - last.getTime()) / 86400000);
  };

  const todayEntry = (arr: { date: string }[]): boolean => {
    if (arr.length === 0) return false;
    return latestDiaryDate(arr) === todayIso();
  };

  const builtInDiaries: BuiltInDiaryRow[] = [
    { key: 'sleep', count: sleepEntries.length, last: lastDate(sleepEntries) },
    {
      key: 'bp',
      count: bpEntries.length,
      last: (() => {
        if (!bpEntries.length) return '';
        const latest = [...bpEntries].sort(
          (a, b) => (b.timestamp ?? new Date(b.date).getTime()) - (a.timestamp ?? new Date(a.date).getTime()),
        )[0];
        return `${latest.systolic}/${latest.diastolic}`;
      })(),
    },
    { key: 'weight', count: weights.length, last: lastDate(weights) },
    { key: 'injection', count: injectionEntries.length, last: lastDate(injectionEntries) },
    { key: 'health', count: healthEntries.length, last: healthEntries.length ? healthEntries[0].date : '' },
    { key: 'cardio', count: cardioLog.length, last: lastDate(cardioLog) },
  ];

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredDiaries = builtInDiaries.filter(
    (d) =>
      !normalizedSearch ||
      DIARY_META[d.key].title.toLowerCase().includes(normalizedSearch) ||
      d.last.toLowerCase().includes(normalizedSearch),
  );

  const exportAllDiaries = async () => {
    let sleepGoals: Record<string, unknown> = {};
    try {
      const raw = localStorage.getItem('he_sleep_goals');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) sleepGoals = parsed;
      }
    } catch {}
    if (Object.keys(sleepGoals).length === 0 && goals.sleepHours > 0) {
      sleepGoals = { targetHours: goals.sleepHours };
    }
    const payload: Record<string, any> = {
      version: 1,
      exportedAt: new Date().toISOString(),
      goals,
      diaries: {
        [SLEEP_DIARY_KEY]: sleepEntries,
        [BP_DIARY_KEY]: bpEntries,
        [INJECTION_DIARY_KEY]: injectionEntries,
        [HEALTH_DIARY_KEY]: healthEntries,
        [SYMPTOMS_DIARY_KEY]: symptomEntries,
        [PAIN_DIARY_KEY]: painEntries,
        [NEURO_DIARY_KEY]: neuroEntries,
        [ACNE_DIARY_KEY]: acneEntries,
        [HEMATO_DIARY_KEY]: hematoEntries,
        [WEIGHT_LOG_KEY]: weights,
        he_cardio_sessions: cardioLog,
        he_injection_schedule: loadDiary<any>('he_injection_schedule'),
        he_sleep_goals: sleepGoals,
      },
    };
    const json = JSON.stringify(payload, null, 2);
    // АПК: <a download> в WebView не сохраняет — Documents + Share.
    const outcome = await saveTextFileApk(`diaries-${localIsoDate()}.json`, json, 'application/json;charset=utf-8');
    const showToast = (window as any).showToast;
    if (typeof showToast !== 'function') return;
    if (outcome === 'failed') showToast('⚠ Не удалось экспортировать дневники в JSON');
    else showToast(`${shareOutcomeLabel(outcome)} · 📦 Все дневники экспортированы в JSON`);
  };

  const exportAllDiariesPdf = () => {
    const html = buildDiariesExportHtml({
      sleepEntries,
      bpEntries,
      weights,
      injectionEntries,
      healthEntries,
      cardioLog,
    });
    // АПК: window.open().print() заблокирован в WebView — html в файл + Share.
    void printHtmlApk(html, `diaries-${localIsoDate()}.html`);
  };

  /** Валидация структуры импортируемых дневников — защита от битых данных. */
  const validateDiaryImport = (
    data: unknown,
  ): { valid: boolean; diaries: Record<string, unknown[]>; goals?: Record<string, unknown>; error?: string } => {
    if (!data || typeof data !== 'object') return { valid: false, diaries: {}, error: 'Корень не объект' };
    const d = data as Record<string, unknown>;
    if (!d.diaries || typeof d.diaries !== 'object')
      return { valid: false, diaries: {}, error: 'Отсутствует поле diaries' };
    const diaries = d.diaries as Record<string, unknown>;
    const validated: Record<string, unknown[]> = {};
    const arrayKeys = [
      SLEEP_DIARY_KEY,
      BP_DIARY_KEY,
      INJECTION_DIARY_KEY,
      HEALTH_DIARY_KEY,
      SYMPTOMS_DIARY_KEY,
      PAIN_DIARY_KEY,
      NEURO_DIARY_KEY,
      ACNE_DIARY_KEY,
      HEMATO_DIARY_KEY,
      WEIGHT_LOG_KEY,
      'he_cardio_sessions',
      'he_injection_schedule',
    ];
    for (const key of arrayKeys) {
      const val = diaries[key];
      if (val !== undefined && val !== null) {
        if (!Array.isArray(val)) return { valid: false, diaries: {}, error: `Поле ${key} должно быть массивом` };
        validated[key] = val;
      }
    }
    if (diaries['he_sleep_goals'] !== undefined && diaries['he_sleep_goals'] !== null) {
      if (typeof diaries['he_sleep_goals'] !== 'object')
        return { valid: false, diaries: {}, error: 'he_sleep_goals должен быть объектом' };
      validated['he_sleep_goals'] = [diaries['he_sleep_goals'] as unknown] as unknown as unknown[];
    }
    let goals: Record<string, unknown> | undefined;
    if (d.goals !== undefined && d.goals !== null) {
      if (typeof d.goals !== 'object') return { valid: false, diaries: {}, error: 'goals должен быть объектом' };
      goals = d.goals as Record<string, unknown>;
    }
    return { valid: true, diaries: validated, goals };
  };

  const importAllDiaries = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = JSON.parse(String(reader.result || ''));
        const validation = validateDiaryImport(raw);
        if (!validation.valid) throw new Error(validation.error || 'Неверная структура');
        const diaries = validation.diaries;
        const importedGoals = validation.goals;
        if (diaries[SLEEP_DIARY_KEY] && Array.isArray(diaries[SLEEP_DIARY_KEY])) {
          saveDiary(SLEEP_DIARY_KEY, diaries[SLEEP_DIARY_KEY]);
          setSleepEntries(diaries[SLEEP_DIARY_KEY] as SleepEntry[]);
        }
        if (diaries[BP_DIARY_KEY] && Array.isArray(diaries[BP_DIARY_KEY])) {
          saveDiary(BP_DIARY_KEY, diaries[BP_DIARY_KEY]);
          setBpEntries(diaries[BP_DIARY_KEY] as BPEntry[]);
        }
        if (diaries[INJECTION_DIARY_KEY] && Array.isArray(diaries[INJECTION_DIARY_KEY])) {
          saveDiary(INJECTION_DIARY_KEY, diaries[INJECTION_DIARY_KEY]);
          setInjectionEntries(diaries[INJECTION_DIARY_KEY] as InjectionEntry[]);
        }
        if (diaries[HEALTH_DIARY_KEY] && Array.isArray(diaries[HEALTH_DIARY_KEY])) {
          saveUnifiedHealthEntries(diaries[HEALTH_DIARY_KEY] as UnifiedHealthEntry[]);
          setHealthEntries(
            [...(diaries[HEALTH_DIARY_KEY] as UnifiedHealthEntry[])].sort((a, b) =>
              String(b.date).localeCompare(String(a.date)),
            ),
          );
        }
        if (diaries[SYMPTOMS_DIARY_KEY] && Array.isArray(diaries[SYMPTOMS_DIARY_KEY])) {
          saveDiary(SYMPTOMS_DIARY_KEY, diaries[SYMPTOMS_DIARY_KEY]);
          setSymptomEntries(diaries[SYMPTOMS_DIARY_KEY] as SymptomEntry[]);
        }
        if (diaries[PAIN_DIARY_KEY] && Array.isArray(diaries[PAIN_DIARY_KEY])) {
          saveDiary(PAIN_DIARY_KEY, diaries[PAIN_DIARY_KEY]);
          setPainEntries(diaries[PAIN_DIARY_KEY] as PainEntry[]);
        }
        if (diaries[NEURO_DIARY_KEY] && Array.isArray(diaries[NEURO_DIARY_KEY])) {
          saveDiary(NEURO_DIARY_KEY, diaries[NEURO_DIARY_KEY]);
          setNeuroEntries(diaries[NEURO_DIARY_KEY] as NeuroEntry[]);
        }
        if (diaries[ACNE_DIARY_KEY] && Array.isArray(diaries[ACNE_DIARY_KEY])) {
          saveDiary(ACNE_DIARY_KEY, diaries[ACNE_DIARY_KEY]);
          setAcneEntries(diaries[ACNE_DIARY_KEY] as AcneEntry[]);
        }
        if (diaries[HEMATO_DIARY_KEY] && Array.isArray(diaries[HEMATO_DIARY_KEY])) {
          saveDiary(HEMATO_DIARY_KEY, diaries[HEMATO_DIARY_KEY]);
          setHematoEntries(diaries[HEMATO_DIARY_KEY] as HematoEntry[]);
        }
        let weightImportFailed = false;
        if (diaries[WEIGHT_LOG_KEY] && Array.isArray(diaries[WEIGHT_LOG_KEY])) {
          const importedWeights = diaries[WEIGHT_LOG_KEY] as WeightEntry[];
          try {
            await saveWeightLog(importedWeights);
            setWeights(importedWeights);
          } catch {
            weightImportFailed = true;
            toastWeightSaveError();
          }
        }
        if (diaries['he_cardio_sessions'] && Array.isArray(diaries['he_cardio_sessions'])) {
          try {
            localStorage.setItem('he_cardio_sessions', JSON.stringify(diaries['he_cardio_sessions'].slice(0, 500)));
          } catch {}
          setCardioLog(diaries['he_cardio_sessions'] as CardioLogEntry[]);
        }
        if (diaries['he_injection_schedule'] && Array.isArray(diaries['he_injection_schedule'])) {
          try {
            localStorage.setItem('he_injection_schedule', JSON.stringify(diaries['he_injection_schedule']));
          } catch {}
        }
        if (
          diaries['he_sleep_goals'] &&
          Array.isArray(diaries['he_sleep_goals']) &&
          diaries['he_sleep_goals'].length > 0
        ) {
          try {
            localStorage.setItem('he_sleep_goals', JSON.stringify(diaries['he_sleep_goals'][0]));
          } catch {}
        }
        if (importedGoals && typeof importedGoals === 'object') {
          const merge = window.confirm(
            'Объединить цели с импортированными?\n• OK = объединить (сохранить свои, добавить недостающие)\n• Отмена = полностью заменить на импортированные',
          );
          const pickGoal = (v: unknown): number | undefined =>
            typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
          const newGoals = merge
            ? {
                sleepHours: pickGoal(goals.sleepHours) ?? pickGoal(importedGoals.sleepHours) ?? 0,
                weightKg: pickGoal(goals.weightKg) ?? pickGoal(importedGoals.weightKg) ?? 0,
                systolicTarget: pickGoal(goals.systolicTarget) ?? pickGoal(importedGoals.systolicTarget) ?? 0,
              }
            : {
                sleepHours: pickGoal(importedGoals.sleepHours) ?? 0,
                weightKg: pickGoal(importedGoals.weightKg) ?? 0,
                systolicTarget: pickGoal(importedGoals.systolicTarget) ?? 0,
              };
          saveGoals(newGoals);
        }
        if (!weightImportFailed && (window as any).showToast) (window as any).showToast('📥 Дневники импортированы');
      } catch (e) {
        if ((window as any).showToast)
          (window as any).showToast('❌ Ошибка импорта: ' + (e instanceof Error ? e.message : 'неверный формат'));
      }
    };
    reader.readAsText(file);
  };

  const quickAddChoices: { label: string; icon: NativeIconName; color: string; onPick: () => void }[] = [
    { label: 'Сон', icon: 'moon', color: '#a78bfa', onPick: () => setAddSleepOpen(true) },
    { label: 'Давление', icon: 'heart', color: '#ef4444', onPick: () => setAddBPOpen(true) },
    { label: 'Вес', icon: 'kettlebell', color: '#22c55e', onPick: () => setAddWeightOpen(true) },
    { label: 'Инъекция', icon: 'syringe', color: '#f59e0b', onPick: () => setAddInjectionOpen(true) },
    { label: 'Здоровье', icon: 'cross', color: '#ec4899', onPick: () => setAddHealthOpen(true) },
    { label: 'Кардио', icon: 'activity', color: '#4ade80', onPick: () => setAddCardioOpen(true) },
  ];

  return (
    <div className="profile-diaries" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {activeDiary === 'sleep' ? (
        <SleepDiary open onClose={() => setActiveDiary(null)} diaryKey="sleep" goals={goals} onDataChange={refresh} />
      ) : activeDiary === 'bp' ? (
        <BPDiary open onClose={() => setActiveDiary(null)} diaryKey="bp" goals={goals} onDataChange={refresh} />
      ) : activeDiary === 'weight' || activeDiary === 'measurements' ? (
        <WeightDiary open onClose={() => setActiveDiary(null)} goals={goals} onDataChange={refresh} diaryKey="weight" />
      ) : activeDiary === 'injection' ? (
        <InjectionDiary
          open
          onClose={() => setActiveDiary(null)}
          diaryKey="injection"
          goals={goals}
          onDataChange={refresh}
        />
      ) : activeDiary === 'health' ? (
        <HealthDiary
          open
          onClose={() => setActiveDiary(null)}
          goals={goals}
          diaryKey="health"
          onDataChange={refresh}
          onNavigate={onNavigate}
        />
      ) : activeDiary === 'cardio' ? (
        <CardioDiary
          open
          onClose={() => setActiveDiary(null)}
          goals={goals}
          diaryKey="cardio"
          onDataChange={refresh}
          onNavigate={onNavigate}
        />
      ) : (
        <>
          {/* Виджет «Сегодня заполнено» */}
          {(() => {
            const completionKeys = builtInDiaries.map((d) => {
              const arr = getEntryArray(d.key);
              return {
                key: d.key,
                hasEntry: arr.length > 0,
                lastDate: arr.length > 0 ? latestDiaryDate(arr) : undefined,
              };
            });
            const completion = dailyCompletion(completionKeys);
            const todayStr = new Date().toLocaleDateString('ru-RU', {
              day: 'numeric',
              month: 'long',
              weekday: 'short',
            });
            const ringColor =
              completion.pct >= 80
                ? '#22c55e'
                : completion.pct >= 50
                  ? '#f59e0b'
                  : completion.pct > 0
                    ? '#f97316'
                    : '#ef4444';
            return (
              <div
                style={{
                  padding: 12,
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, rgba(0,230,138,0.06), rgba(96,165,250,0.06))',
                  border: `1px solid ${ringColor}33`,
                  marginBottom: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
                    <svg
                      viewBox="0 0 64 64"
                      width="64"
                      height="64"
                      style={{ filter: `drop-shadow(0 0 6px ${ringColor}55)` }}
                    >
                      <circle cx="32" cy="32" r="28" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="6" />
                      <circle
                        cx="32"
                        cy="32"
                        r="28"
                        fill="none"
                        stroke={ringColor}
                        strokeWidth="6"
                        strokeDasharray={`${(completion.pct / 100) * 175.93} 175.93`}
                        strokeLinecap="round"
                        transform="rotate(-90 32 32)"
                      />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 16,
                        fontWeight: 900,
                        color: ringColor,
                      }}
                    >
                      {completion.pct}%
                    </div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 11,
                        color: colors.textMuted,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5,
                      }}
                    >
                      📅 Сегодня · {todayStr}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: colors.text, marginTop: 2 }}>
                      Заполнено {completion.filled} из {completion.total} дневников
                    </div>
                    {/* Enhanced Today metrics */}
                    <div style={{ display: 'flex', gap: 12, marginTop: 8, flexWrap: 'wrap', fontSize: 12 }}>
                      {(() => {
                        const bp = bpEntries.find((e) => e.date === todayIso());
                        if (bp)
                          return (
                            <span
                              style={{
                                color: bp.systolic >= 140 || bp.diastolic >= 90 ? '#ef4444' : '#22c55e',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <NativeIcon name="heart" size={12} /> {bp.systolic}/{bp.diastolic} · {bp.hr} уд/мин
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="heart" size={12} /> АД: —
                          </span>
                        );
                      })()}
                      {(() => {
                        const w = weights.find((e) => e.date === todayIso());
                        if (w)
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <NativeIcon name="kettlebell" size={13} /> {w.weight} кг
                              {w.bodyFat ? ` · ${w.bodyFat}%` : ''}
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="kettlebell" size={13} /> Вес: —
                          </span>
                        );
                      })()}
                      {(() => {
                        const s = sleepEntries.find((e) => e.date === todayIso());
                        if (s)
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <NativeIcon name="moon" size={12} /> {s.hours}ч · {s.quality}/5
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="moon" size={12} /> Сон: —
                          </span>
                        );
                      })()}
                      {(() => {
                        const c = cardioLog.filter((e) => e.date === todayIso() && e.completed);
                        if (c.length)
                          return (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <NativeIcon name="activity" size={12} /> Кардио: {c.length} (
                              {c.reduce((a, b) => a + b.durationMin, 0)} мин)
                            </span>
                          );
                        return (
                          <span
                            style={{ color: colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <NativeIcon name="activity" size={12} /> Кардио: —
                          </span>
                        );
                      })()}
                    </div>
                    {completion.missing.length > 0 && (
                      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 5, lineHeight: 1.45 }}>
                        Не заполнено: {completion.missing.map((k) => DIARY_META[k as DiaryKey].title).join(', ')}
                      </div>
                    )}
                    {completion.pct === 100 && (
                      <div style={{ fontSize: 12, color: '#4ade80', fontWeight: 800, marginTop: 5 }}>
                        🎉 Все дневники заполнены на сегодня!
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 7, marginTop: 12, flexWrap: 'wrap' }}>
                  {completionKeys.map((k) => {
                    const filled = k.hasEntry && k.lastDate === todayIso();
                    return (
                      <div
                        key={k.key}
                        onClick={() => setAddXxxOpenForKey(k.key)}
                        title={`${DIARY_META[k.key].title}${filled ? ' ✓' : ' — нажмите, чтобы заполнить'}`}
                        role="button"
                        tabIndex={0}
                        aria-label={DIARY_META[k.key].title}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setAddXxxOpenForKey(k.key);
                          }
                        }}
                        style={{
                          width: 44,
                          height: 44,
                          minWidth: 44,
                          minHeight: 44,
                          borderRadius: 13,
                          cursor: 'pointer',
                          background: filled
                            ? `linear-gradient(135deg, ${DIARY_META[k.key].color}40, ${DIARY_META[k.key].color}14)`
                            : 'rgba(255,255,255,0.04)',
                          border: `1px solid ${filled ? DIARY_META[k.key].color : 'rgba(255,255,255,0.1)'}`,
                          boxShadow: filled
                            ? `0 4px 14px ${DIARY_META[k.key].color}30, inset 0 1px 0 rgba(255,255,255,0.1)`
                            : 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 14,
                          lineHeight: 1,
                          color: filled ? '#fff' : 'rgba(255,255,255,0.7)',
                        }}
                      >
                        <span>
                          <NativeIcon name={DIARY_META[k.key].icon} size={16} />
                        </span>
                      </div>
                    );
                  })}
                </div>
                {routine ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      marginTop: 12,
                      padding: '11px 13px',
                      borderRadius: 15,
                      background: 'linear-gradient(135deg, rgba(245,158,11,0.18), rgba(245,158,11,0.06))',
                      border: '1px solid rgba(245,158,11,0.42)',
                      boxShadow: '0 6px 18px rgba(245,158,11,0.14), inset 0 1px 0 rgba(255,255,255,0.07)',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap' }}>
                      {routine.kind === 'morning' ? '🌅' : '🌆'} {ROUTINE_KIND_LABELS[routine.kind]} ·{' '}
                      {ROUTINE_STEP_LABELS[routine.step]} ({routineIdx + 1}/{routineTotal})
                    </span>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 99,
                        background: 'rgba(255,255,255,0.1)',
                        overflow: 'hidden',
                        boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.3)',
                      }}
                    >
                      <div
                        style={{
                          width: `${((routineIdx + 1) / routineTotal) * 100}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, #fbbf24, #f59e0b)',
                          borderRadius: 99,
                          transition: 'width 0.35s ease',
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openRoutineStepModal(routine)}
                      aria-label={`Заполнить: ${ROUTINE_STEP_LABELS[routine.step]}`}
                      style={{
                        background: 'linear-gradient(135deg, rgba(245,158,11,0.3), rgba(245,158,11,0.12))',
                        border: '1px solid rgba(245,158,11,0.5)',
                        color: '#fff',
                        cursor: 'pointer',
                        fontSize: 12,
                        fontWeight: 800,
                        padding: '10px 14px',
                        borderRadius: 12,
                        flexShrink: 0,
                        minHeight: 44,
                        boxShadow: '0 4px 14px rgba(245,158,11,0.22)',
                      }}
                    >
                      ✍ Заполнить
                    </button>
                    <button
                      type="button"
                      onClick={advanceRoutine}
                      aria-label="Пропустить шаг"
                      style={{
                        background: 'rgba(255,255,255,0.07)',
                        border: '1px solid rgba(255,255,255,0.18)',
                        color: '#ffffff',
                        cursor: 'pointer',
                        fontSize: 11,
                        fontWeight: 800,
                        padding: '6px 12px',
                        borderRadius: 9,
                        flexShrink: 0,
                        minHeight: 44,
                      }}
                      className="pf-routine-skip"
                    >
                      ⏭ Пропустить
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoutinePersist(null)}
                      aria-label="Отменить лог"
                      className="pf-routine-x"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#fbbf24',
                        cursor: 'pointer',
                        fontSize: 14,
                        width: 44,
                        height: 44,
                        minWidth: 44,
                        minHeight: 44,
                        borderRadius: 10,
                        flexShrink: 0,
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setRoutinePersist({ kind: 'morning', step: 'sleep' });
                        openRoutineStepModal({ kind: 'morning', step: 'sleep' });
                      }}
                      className="pf-routine-go"
                      style={{
                        flex: 1,
                        minWidth: 180,
                        minHeight: 48,
                        padding: '12px 14px',
                        borderRadius: 16,
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 800,
                        textAlign: 'center',
                        background: 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(245,158,11,0.07))',
                        border: '1px solid rgba(245,158,11,0.45)',
                        color: '#fff',
                        boxShadow: '0 6px 20px rgba(245,158,11,0.18), inset 0 1px 0 rgba(255,255,255,0.1)',
                        transition: 'all 0.2s',
                      }}
                    >
                      🌅 Утренний лог: сон → АД (с ЧСС) → вес → здоровье
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRoutinePersist({ kind: 'evening', step: 'bp' });
                        openRoutineStepModal({ kind: 'evening', step: 'bp' });
                      }}
                      className="pf-routine-go"
                      style={{
                        flex: 1,
                        minWidth: 150,
                        minHeight: 48,
                        padding: '12px 14px',
                        borderRadius: 16,
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 800,
                        textAlign: 'center',
                        background: 'linear-gradient(135deg, rgba(99,102,241,0.22), rgba(99,102,241,0.07))',
                        border: '1px solid rgba(99,102,241,0.45)',
                        color: '#fff',
                        boxShadow: '0 6px 20px rgba(99,102,241,0.18), inset 0 1px 0 rgba(255,255,255,0.1)',
                        transition: 'all 0.2s',
                      }}
                    >
                      🌆 Вечерний лог: АД (с ЧСС)
                    </button>
                  </div>
                )}
                {/* Темп-цели и streak-карта */}
                <div
                  className="pf-streaks"
                  style={{
                    marginTop: 12,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                    gap: 8,
                  }}
                >
                  {(() => {
                    const items: {
                      key: DiaryKey;
                      label: string;
                      icon: string;
                      color: string;
                      streak: number;
                      pace: { achieved: number; needed: number; pct: number; ok: boolean } | null;
                    }[] = [];
                    for (const k of completionKeys) {
                      if (k.key === 'injection' || k.key === 'symptoms') continue;
                      const arr = getEntryArray(k.key);
                      const streak = currentStreak(arr);
                      const pace = computePace(k.key, arr);
                      if (pace || streak > 0) {
                        items.push({
                          key: k.key,
                          label: DIARY_META[k.key].title,
                          icon: DIARY_META[k.key].icon,
                          color: DIARY_META[k.key].color,
                          streak,
                          pace: pace
                            ? { achieved: pace.achieved, needed: pace.needed, pct: pace.pct, ok: pace.ok }
                            : null,
                        });
                      }
                    }
                    return items.map((it) => (
                      <div
                        key={it.key}
                        style={{
                          padding: '10px 11px',
                          borderRadius: 14,
                          background: `linear-gradient(180deg, ${it.color}12, rgba(255,255,255,0.02))`,
                          border: `1px solid ${it.color}30`,
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ display: 'inline-flex', lineHeight: 1, color: it.color }}>
                            <NativeIcon name={it.icon} size={13} />
                          </span>
                          <span
                            style={{
                              fontSize: 9.5,
                              color: 'rgba(255,255,255,0.65)',
                              fontWeight: 800,
                              textTransform: 'uppercase',
                              letterSpacing: 0.6,
                            }}
                          >
                            {it.label}
                          </span>
                        </div>
                        {it.streak > 0 && (
                          <div
                            style={{
                              fontSize: 12.5,
                              color: '#fff',
                              fontWeight: 800,
                              marginTop: 5,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            🔥 {it.streak} дн.
                          </div>
                        )}
                        {it.pace && (
                          <div style={{ marginTop: 6 }}>
                            <div
                              style={{
                                fontSize: 10.5,
                                color: 'rgba(255,255,255,0.6)',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              Темп: {it.pace.achieved}/{it.pace.needed} дн.
                            </div>
                            <div
                              style={{
                                height: 6,
                                borderRadius: 99,
                                background: 'rgba(255,255,255,0.08)',
                                overflow: 'hidden',
                                marginTop: 4,
                                boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.3)',
                              }}
                            >
                              <div
                                style={{
                                  height: '100%',
                                  width: `${Math.min(100, it.pace.pct)}%`,
                                  borderRadius: 99,
                                  background: it.pace.ok
                                    ? 'linear-gradient(90deg,#22c55e,#4ade80)'
                                    : `linear-gradient(90deg, ${it.color}88, ${it.color})`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ));
                  })()}
                </div>
              </div>
            );
          })()}
          {/* 🔗 Кросс-дневниковая сводка — недельный объём + корреляции r≥0.4 + тренд-прогноз */}
          {(() => {
            const sleepPoints = sleepEntries
              .map((e) => ({ date: e.date, value: Number(e.hours) }))
              .filter((p) => Number.isFinite(p.value));
            const bpPoints = bpEntries
              .map((e) => ({ date: e.date, value: Number(e.systolic) }))
              .filter((p) => Number.isFinite(p.value));
            const weightPoints = weights
              .map((e) => ({ date: e.date, value: Number(e.weight) }))
              .filter((p) => Number.isFinite(p.value));
            const cardioPoints = (() => {
              try {
                const v = JSON.parse(localStorage.getItem('he_cardio_sessions') || '[]');
                return Array.isArray(v)
                  ? v
                      .map((e: any) => ({ date: String(e.date), value: Number(e.durationMin) }))
                      .filter((p: any) => Number.isFinite(p.value))
                  : [];
              } catch {
                return [];
              }
            })();
            // Полная карта для CORRELATION_PAIRS (sleep/bp/weight/pain/cardio)
            const diariesMap: Record<string, { date: string; value: number }[]> = {
              sleep: sleepPoints,
              bp: bpPoints,
              weight: weightPoints,
              pain: healthEntries
                .filter((e) => e.pain)
                .map((e) => ({ date: e.date, value: Number(e.pain?.totalScore ?? 0) }))
                .filter((p) => p.value > 0),
              cardio: cardioPoints,
              neuro: healthEntries
                .filter((e) => e.neuro)
                .map((e) => ({ date: e.date, value: Number(e.neuro?.totalScore ?? 0) }))
                .filter((p) => Number.isFinite(p.value)),
              hemato: healthEntries
                .filter((e) => e.hemato)
                .map((e) => ({ date: e.date, value: Number(e.hemato?.totalScore ?? 0) }))
                .filter((p) => Number.isFinite(p.value)),
            } as any;
            const allCorrs = computeAllCorrelations(diariesMap as any);
            const strongCorrs = allCorrs.filter((c) => Math.abs(c.r) >= 0.4).slice(0, 6);
            const weakCorrs = allCorrs.filter((c) => Math.abs(c.r) < 0.4).slice(0, 2);
            const sleepTarget = goals.sleepHours > 0 ? goals.sleepHours : 8;
            const sleepGoal: WeeklyHistogramGoal = {
              key: 'sleep',
              target: sleepTarget,
              label: `Сон ≥ ${sleepTarget}ч`,
              color: '#a78bfa',
            };
            const hist = buildWeeklyHistogram(sleepPoints, [sleepGoal]);
            // Тренд-прогноз АД (систола) и веса (7д)
            const bpTrend = (() => {
              try {
                return bpEntries.length >= 4 ? calculateTrend(bpEntries as any, 'systolic') : null;
              } catch {
                return null;
              }
            })();
            const weightTrend = (() => {
              try {
                if (weightPoints.length < 2) return null;
                const sorted = [...weightPoints].sort((a, b) => a.date.localeCompare(b.date));
                const cutoff = localIsoDate(new Date(Date.now() - 7 * 86400000));
                const recent = sorted.filter((p) => p.date >= cutoff);
                if (recent.length < 2) return null;
                const last = recent[recent.length - 1].value,
                  first = recent[0].value;
                const days = (Date.parse(recent[recent.length - 1].date) - Date.parse(recent[0].date)) / 86400000;
                if (!(days > 0)) return null;
                const slope = (last - first) / days;
                return { slopePerDay: slope, last, first };
              } catch {
                return null;
              }
            })();
            const hasData = sleepPoints.length + bpPoints.length + weightPoints.length > 0;
            if (!hasData) return null;
            return (
              <div
                style={{
                  marginTop: 12,
                  padding: 15,
                  borderRadius: 18,
                  background: 'linear-gradient(180deg, rgba(30,30,36,0.9), rgba(18,18,22,0.9))',
                  border: '1px solid rgba(255,255,255,0.09)',
                  boxShadow: '0 10px 28px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)',
                }}
              >
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#fff',
                    textTransform: 'uppercase',
                    letterSpacing: 0.8,
                    marginBottom: 10,
                  }}
                >
                  🔗 Кросс-аналитика + тренд (r≥0.4)
                </div>
                {hist.length > 0 &&
                  (() => {
                    const maxMean = Math.max(...hist.map((x) => x.mean), 1);
                    return (
                      <div
                        style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 10, alignItems: 'flex-end' }}
                      >
                        {hist.slice(-6).map((h) => (
                          <div
                            key={h.weekStart}
                            title={`${h.weekStart}: ${h.mean.toFixed(1)} ч, ${h.count}д${h.goal ? ` (цель ${h.goal.target}ч)` : ''}`}
                            style={{
                              flex: '1 1 64px',
                              textAlign: 'center',
                              padding: 7,
                              borderRadius: 12,
                              background: 'linear-gradient(180deg, rgba(167,139,250,0.12), rgba(167,139,250,0.03))',
                              border: '1px solid rgba(167,139,250,0.2)',
                              fontSize: 11,
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'flex-end',
                              minHeight: 62,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            <div
                              style={{
                                height: `${Math.max(8, (h.mean / maxMean) * 30)}px`,
                                background:
                                  h.goalStatus === 'met'
                                    ? 'linear-gradient(180deg, #22c55e, #16a34a)'
                                    : h.goalStatus === 'exceeded'
                                      ? 'linear-gradient(180deg, #4ade80, #22c55e)'
                                      : h.goalStatus === 'below'
                                        ? 'linear-gradient(180deg, #f59e0b, #d97706)'
                                        : 'linear-gradient(180deg, #a78bfa, #7c3aed)',
                                borderRadius: 5,
                                marginBottom: 5,
                                opacity: 0.92,
                                transition: 'height 0.3s',
                              }}
                            />
                            {h.goal && (
                              <div
                                style={{
                                  fontSize: 9,
                                  color: h.goalStatus === 'met' || h.goalStatus === 'exceeded' ? '#4ade80' : '#fbbf24',
                                  marginBottom: 3,
                                  fontWeight: 800,
                                }}
                              >
                                🎯 {h.goal.target}ч
                              </div>
                            )}
                            <div style={{ color: 'rgba(255,255,255,0.55)' }}>{h.weekStart.slice(5)}</div>
                            <div style={{ fontWeight: 800, color: '#fff', fontSize: 12 }}>{h.mean.toFixed(1)}</div>
                            <div style={{ color: 'rgba(255,255,255,0.55)' }}>{h.count}д</div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                {strongCorrs.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                    {strongCorrs.map((c) => (
                      <span
                        key={c.label}
                        title={c.interpretation}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 800,
                          background:
                            c.strength === 'strong'
                              ? 'linear-gradient(135deg, rgba(245,158,11,0.24), rgba(245,158,11,0.08))'
                              : 'linear-gradient(135deg, rgba(96,165,250,0.2), rgba(96,165,250,0.06))',
                          border: `1px solid ${c.strength === 'strong' ? 'rgba(245,158,11,0.4)' : 'rgba(96,165,250,0.3)'}`,
                          color: '#fff',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {c.label}: r={c.r.toFixed(2)} · n={c.n} {c.positive ? '↗' : '↘'}{' '}
                        {c.strength === 'strong' ? 'сильная' : 'умеренная'}
                      </span>
                    ))}
                  </div>
                ) : weakCorrs.length > 0 ? (
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginBottom: 8, lineHeight: 1.5 }}>
                    Слабые связи: {weakCorrs.map((c) => `${c.label} r=${c.r.toFixed(2)}`).join(' · ')} — нужно больше
                    парных дней.
                  </div>
                ) : (
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', marginBottom: 8, lineHeight: 1.5 }}>
                    Недостаточно парных дат для корреляций (нужно ≥3 общих дня).
                  </div>
                )}
                {(bpTrend || weightTrend) && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 8,
                      flexWrap: 'wrap',
                      fontSize: 11.5,
                      color: 'rgba(255,255,255,0.65)',
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                      paddingTop: 8,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {bpTrend && typeof bpTrend === 'object' && 'slope' in (bpTrend as any) && (
                      <span>
                        АД тренд:{' '}
                        <b style={{ color: '#fff' }}>
                          {(bpTrend as any).slope > 0 ? '↗' : (bpTrend as any).slope < 0 ? '↘' : '→'}{' '}
                          {(bpTrend as any).slope?.toFixed?.(2) ?? ''}
                        </b>
                      </span>
                    )}
                    {weightTrend && (
                      <span>
                        Вес Δ {(weightTrend.slopePerDay * 7).toFixed(2)} кг/нед{' '}
                        {weightTrend.slopePerDay > 0.05 ? '↗' : weightTrend.slopePerDay < -0.05 ? '↘' : '→'}
                      </span>
                    )}
                    <span style={{ marginLeft: 'auto', fontSize: 10.5, opacity: 0.7 }}>
                      r≥0.4 — порог умеренной связи
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          <AccordionSection
            title="Встроенные дневники"
            subtitle="6 дневников: сон, давление, вес и замеры, инъекции, здоровье, кардио"
            icon={<NativeIcon name="notebook" size={20} />}
            color={colors.purple}
            defaultOpen
          >
            {/* Sticky quick-jump navigation */}
            <div
              className="pf-djump"
              style={{
                position: 'sticky',
                top: -8,
                zIndex: 10,
                display: 'flex',
                gap: 7,
                flexWrap: 'nowrap',
                overflowX: 'auto',
                scrollbarWidth: 'none',
                padding: '10px 2px 8px',
                margin: '-12px -16px 10px',
                background: 'linear-gradient(180deg, rgba(16,16,20,0.96), rgba(16,16,20,0.75) 80%, transparent)',
                borderBottom: '1px solid rgba(255,255,255,0.07)',
                borderRadius: '0 0 14px 14px',
                backdropFilter: 'blur(14px)',
                WebkitBackdropFilter: 'blur(14px)',
              }}
              role="navigation"
              aria-label="Быстрая навигация по дневникам"
            >
              {builtInDiaries.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => {
                    try {
                      const target = document.querySelector(`[data-diary-key="${d.key}"]`);
                      if (target && typeof (target as HTMLElement).scrollIntoView === 'function') {
                        (target as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }
                    } catch {}
                  }}
                  aria-label={`Перейти к дневнику ${DIARY_META[d.key].title}`}
                  className="pf-dfilter"
                  style={{
                    flex: '0 0 auto',
                    minHeight: 44,
                    padding: '8px 15px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#fff',
                    background: `linear-gradient(135deg, ${DIARY_META[d.key].color}20, ${DIARY_META[d.key].color}08)`,
                    border: `1px solid ${DIARY_META[d.key].color}40`,
                    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.07)`,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  <span style={{ display: 'inline-flex', lineHeight: 1, color: DIARY_META[d.key].color }}>
                    <NativeIcon name={DIARY_META[d.key].icon} size={14} />
                  </span>
                  <span>{DIARY_META[d.key].title}</span>
                </button>
              ))}
            </div>
            <div style={{ marginBottom: 10 }}>
              <button
                type="button"
                onClick={() => setQuickAddOpen((v) => !v)}
                aria-label="Быстро добавить"
                aria-expanded={quickAddOpen}
                aria-controls="pf-quick-add-grid"
                className="pf-quick-add-toggle"
                style={{
                  width: '100%',
                  minHeight: 48,
                  padding: '11px 14px',
                  borderRadius: 14,
                  border: '1px solid rgba(52,211,153,0.45)',
                  background: 'linear-gradient(135deg, rgba(52,211,153,0.2), rgba(52,211,153,0.06))',
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(52,211,153,0.14)',
                }}
              >
                <span aria-hidden="true">{quickAddOpen ? '✕' : '＋'}</span>
                <span>{quickAddOpen ? 'Скрыть быстрое добавление' : 'Быстро добавить'}</span>
              </button>
              {quickAddOpen && (
                <div
                  id="pf-quick-add-grid"
                  role="group"
                  aria-label="Быстрое добавление записи"
                  style={{
                    marginTop: 8,
                    padding: 10,
                    borderRadius: 16,
                    background: 'rgba(20,20,25,0.97)',
                    border: '1px solid rgba(255,255,255,0.13)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
                    gap: 8,
                  }}
                >
                  {quickAddChoices.map(({ icon, label, color, onPick }) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setQuickAddOpen(false);
                        onPick();
                      }}
                      title={label}
                      aria-label={label}
                      style={{
                        textAlign: 'left',
                        padding: '10px 13px',
                        borderRadius: 13,
                        background: `linear-gradient(180deg, ${color}22, ${color}08)`,
                        border: `1px solid ${color}40`,
                        color: '#fff',
                        cursor: 'pointer',
                        fontSize: 12.5,
                        fontWeight: 700,
                        minHeight: 44,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                      }}
                    >
                      <NativeIcon name={icon} size={16} />
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div style={{ position: 'relative', marginBottom: 8 }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск дневника…"
                className="pf-dsearch"
                style={{
                  width: '100%',
                  background: 'rgba(0,0,0,0.32)',
                  border: `1px solid ${colors.border}`,
                  borderRadius: 14,
                  padding: '12px 52px 12px 14px',
                  color: colors.text,
                  fontSize: 16,
                  outline: 'none',
                  boxSizing: 'border-box',
                  minHeight: 48,
                }}
                aria-label="Поиск дневника"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  aria-label="Очистить поиск"
                  className="pf-dclear"
                  style={{
                    position: 'absolute',
                    right: 6,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 6,
                    color: colors.textMuted,
                    cursor: 'pointer',
                    width: 44,
                    height: 44,
                    minWidth: 44,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              )}
            </div>
            <div
              role="list"
              aria-label="Встроенные дневники"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 8 }}
            >
              {filteredDiaries.map((d) => (
                <DiaryCard
                  key={d.key}
                  diaryKey={d.key}
                  count={d.count}
                  last={d.last}
                  daysSinceLast={daysSinceLast(getEntryArray(d.key))}
                  loggedToday={todayEntry(getEntryArray(d.key))}
                  history={getEntryArray(d.key)}
                  largeIcon={d.key === 'weight' || d.key === 'measurements'}
                  extra={
                    d.key === 'health' && healthEntries[0]
                      ? (() => {
                          const e = healthEntries[0];
                          const parts: string[] = [];
                          if (e.pain && e.pain.totalScore > 0) parts.push(`${e.pain.totalScore}/70 · боль`);
                          if (Array.isArray(e.symptoms) && e.symptoms.length)
                            parts.push(`${e.symptoms.length} · симпт.`);
                          if (e.neuro && e.neuro.totalScore > 0) parts.push(`${e.neuro.totalScore}/10 · нейро`);
                          if (e.acne && e.acne.totalScore > 0) parts.push(`${e.acne.totalScore}/12 · акне`);
                          if (e.hemato && e.hemato.totalScore > 0) parts.push(`${e.hemato.totalScore}/8 · кровь`);
                          return parts.length ? parts.join(' · ') : undefined;
                        })()
                      : undefined
                  }
                  onAdd={() => {
                    if (d.key === 'sleep') setAddSleepOpen(true);
                    else if (d.key === 'bp') setAddBPOpen(true);
                    else if (d.key === 'weight' || d.key === 'measurements') setAddBodyMeasurementsOpen(true);
                    else if (d.key === 'injection') setAddInjectionOpen(true);
                    else if (d.key === 'cardio') setActiveDiary('cardio');
                    else if (
                      d.key === 'symptoms' ||
                      d.key === 'pain' ||
                      d.key === 'neuro' ||
                      d.key === 'acne' ||
                      d.key === 'hemato' ||
                      d.key === 'health'
                    )
                      setAddHealthOpen(true);
                  }}
                  onOpen={() => setActiveDiary(d.key)}
                />
              ))}
            </div>
            {normalizedSearch && filteredDiaries.length === 0 && (
              <div
                style={{
                  marginTop: 12,
                  padding: 24,
                  borderRadius: 18,
                  background: 'linear-gradient(180deg, rgba(30,30,36,0.9), rgba(18,18,22,0.9))',
                  border: '1px dashed rgba(255,255,255,0.14)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    marginBottom: 8,
                    color: 'rgba(255,255,255,0.5)',
                    display: 'flex',
                    justifyContent: 'center',
                  }}
                >
                  <NativeIcon name="search" size={30} />
                </div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>Ничего не найдено</div>
                <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.6)', marginTop: 5 }}>
                  По запросу «{searchQuery}» дневников нет
                </div>
                <button
                  onClick={() => setSearchQuery('')}
                  style={{
                    marginTop: 12,
                    padding: '9px 18px',
                    borderRadius: 999,
                    background: 'rgba(255,255,255,0.07)',
                    border: '1px solid rgba(255,255,255,0.13)',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 800,
                    minHeight: 44,
                  }}
                >
                  Сбросить поиск
                </button>
              </div>
            )}
          </AccordionSection>

          <AccordionSection
            title="Данные"
            subtitle="Импорт, экспорт и сброс всех дневников"
            icon={<NativeIcon name="inbox" size={20} />}
            color={colors.blue}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                onClick={exportAllDiaries}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  background: 'linear-gradient(135deg, rgba(96,165,250,0.22), rgba(96,165,250,0.07))',
                  border: '1px solid rgba(96,165,250,0.4)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(96,165,250,0.16)',
                }}
              >
                📤 Экспорт всех дневников (JSON)
              </button>
              <button
                onClick={exportAllDiariesPdf}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  background: 'linear-gradient(135deg, rgba(239,68,68,0.2), rgba(239,68,68,0.06))',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(239,68,68,0.14)',
                }}
              >
                <NativeIcon name="file" size={14} /> Экспорт всех дневников (PDF)
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importAllDiaries(f);
                  e.target.value = '';
                }}
                style={{ display: 'none' }}
                aria-label="Импорт файла"
              />
              <button
                onClick={() => importInputRef.current?.click()}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  background: 'linear-gradient(135deg, rgba(34,197,94,0.22), rgba(34,197,94,0.07))',
                  border: '1px solid rgba(34,197,94,0.4)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(34,197,94,0.14)',
                }}
              >
                📥 Импорт
              </button>
              <button
                onClick={async () => {
                  if (!confirm('Удалить ВСЕ записи ВСЕХ встроенных дневников?')) return;
                  const generation = ++resetPhotoGeneration.current;
                  let archiveRaw: string | null = null;
                  try {
                    archiveRaw = localStorage.getItem('he_weight_log_archive');
                  } catch {
                    archiveRaw = null;
                  }
                  const archiveEntries = loadDiary<any>('he_weight_log_archive');
                  const snap = {
                    [SLEEP_DIARY_KEY]: [...sleepEntries] as any[],
                    [BP_DIARY_KEY]: [...bpEntries] as any[],
                    [INJECTION_DIARY_KEY]: [...injectionEntries] as any[],
                    [SYMPTOMS_DIARY_KEY]: [...symptomEntries] as any[],
                    [PAIN_DIARY_KEY]: [...painEntries] as any[],
                    [NEURO_DIARY_KEY]: [...neuroEntries] as any[],
                    [ACNE_DIARY_KEY]: [...acneEntries] as any[],
                    [HEMATO_DIARY_KEY]: [...hematoEntries] as any[],
                    [HEALTH_DIARY_KEY]: [...healthEntries] as any[],
                    [WEIGHT_LOG_KEY]: [...weights] as any[],
                    he_cardio_sessions: [...cardioLog] as any[],
                    he_injection_schedule: [...loadDiary<any>('he_injection_schedule')],
                  };
                  const total = Object.values(snap).reduce((s, a) => s + a.length, 0) + archiveEntries.length;
                  const resetKeys = [
                    SLEEP_DIARY_KEY,
                    BP_DIARY_KEY,
                    INJECTION_DIARY_KEY,
                    SYMPTOMS_DIARY_KEY,
                    PAIN_DIARY_KEY,
                    NEURO_DIARY_KEY,
                    ACNE_DIARY_KEY,
                    HEMATO_DIARY_KEY,
                    HEALTH_DIARY_KEY,
                    WEIGHT_LOG_KEY,
                    'he_cardio_sessions',
                    'he_injection_schedule',
                  ];
                  const rawSnap: Record<string, string | null> = {};
                  for (const k of [...resetKeys, 'he_weight_log_archive']) {
                    try {
                      rawSnap[k] = localStorage.getItem(k);
                    } catch {
                      rawSnap[k] = null;
                    }
                  }
                  const restoreRaw = () => {
                    for (const [k, v] of Object.entries(rawSnap)) {
                      try {
                        if (v === null) localStorage.removeItem(k);
                        else localStorage.setItem(k, v);
                      } catch {
                        /* ignore */
                      }
                    }
                  };
                  const toastResetFailed = () => {
                    try {
                      (window as any).showToast?.(
                        '⚠ Не удалось сбросить дневники: недостаточно места на устройстве — данные не тронуты',
                      );
                    } catch {
                      /* ignore */
                    }
                  };
                  // Незавершённое восстановление undo должно завершиться/отмениться
                  // до снимка и очистки (поколение выше уже отменило его).
                  await photoOpChain.current.catch(() => {});
                  if (resetPhotoGeneration.current !== generation) return;
                  // Фото веса — в IndexedDB; снимок читаем до записей, чистим после них.
                  let loadedPhotoStore: typeof import('../../../engines/weight-photo-store') | null = null;
                  let photosSnap: WeightPhotoRecord[] = [];
                  try {
                    const mod = await import('../../../engines/weight-photo-store');
                    loadedPhotoStore = mod;
                    const snapshot = await mod.getAllWeightPhotosSnapshot();
                    if (snapshot === null) throw new Error('weight photos unavailable');
                    photosSnap = snapshot;
                  } catch {
                    try {
                      (window as any).showToast?.('⚠ Не удалось очистить фото веса — дневники не тронуты');
                    } catch {
                      /* ignore */
                    }
                    return;
                  }
                  if (!loadedPhotoStore) return;
                  const storeModule = loadedPhotoStore;
                  if (resetPhotoGeneration.current !== generation) return;
                  let failed = false;
                  for (const k of resetKeys) {
                    if (!saveDiary(k, [], true)) {
                      failed = true;
                      break;
                    }
                  }
                  if (!failed) {
                    try {
                      localStorage.removeItem('he_weight_log_archive');
                      if (localStorage.getItem('he_weight_log_archive') !== null) failed = true;
                    } catch {
                      failed = true;
                    }
                  }
                  if (failed) {
                    restoreRaw();
                    toastResetFailed();
                    return;
                  }
                  // Фото удаляем только после успешных записей дневников.
                  let photoClearFailed = false;
                  try {
                    await enqueuePhotoOp(async () => {
                      if (resetPhotoGeneration.current !== generation) return;
                      await storeModule.clearAllWeightPhotos();
                    });
                  } catch {
                    photoClearFailed = true;
                  }
                  if (photoClearFailed) {
                    restoreRaw();
                    if (resetPhotoGeneration.current === generation) {
                      try {
                        await enqueuePhotoOp(() => storeModule.restoreWeightPhotos(photosSnap));
                      } catch {
                        /* ignore */
                      }
                    }
                    try {
                      (window as any).showToast?.('⚠ Не удалось очистить фото веса — дневники не тронуты');
                    } catch {
                      /* ignore */
                    }
                    return;
                  }
                  if (resetPhotoGeneration.current !== generation) return;
                  setSleepEntries([]);
                  setBpEntries([]);
                  setInjectionEntries([]);
                  setSymptomEntries([]);
                  setPainEntries([]);
                  setNeuroEntries([]);
                  setAcneEntries([]);
                  setHematoEntries([]);
                  setHealthEntries([]);
                  setWeights([]);
                  setCardioLog([]);
                  pushUndo(`🧹 Очищены все встроенные дневники (${total})`, () => {
                    void (async () => {
                      const undoGeneration = ++resetPhotoGeneration.current;
                      setSleepEntries(snap[SLEEP_DIARY_KEY] as SleepEntry[]);
                      setBpEntries(snap[BP_DIARY_KEY] as BPEntry[]);
                      setInjectionEntries(snap[INJECTION_DIARY_KEY] as InjectionEntry[]);
                      setSymptomEntries(snap[SYMPTOMS_DIARY_KEY] as SymptomEntry[]);
                      setPainEntries(snap[PAIN_DIARY_KEY] as PainEntry[]);
                      setNeuroEntries(snap[NEURO_DIARY_KEY] as NeuroEntry[]);
                      setAcneEntries(snap[ACNE_DIARY_KEY] as AcneEntry[]);
                      setHematoEntries(snap[HEMATO_DIARY_KEY] as HematoEntry[]);
                      setHealthEntries(snap[HEALTH_DIARY_KEY] as UnifiedHealthEntry[]);
                      setWeights(snap[WEIGHT_LOG_KEY] as ReturnType<typeof getWeightLog>);
                      setCardioLog(snap['he_cardio_sessions'] as ReturnType<typeof loadCardioLog>);
                      Object.entries(snap).forEach(([k, v]) => saveDiary(k, v as any[]));
                      try {
                        if (archiveRaw !== null) localStorage.setItem('he_weight_log_archive', archiveRaw);
                      } catch {}
                      setCardioLog(loadCardioLog());
                      try {
                        await enqueuePhotoOp(async () => {
                          if (resetPhotoGeneration.current !== undoGeneration) return;
                          await storeModule.restoreWeightPhotos(photosSnap);
                        });
                      } catch {
                        if (resetPhotoGeneration.current === undoGeneration) {
                          try {
                            (window as any).showToast?.('⚠ Не удалось восстановить фото веса');
                          } catch {
                            /* ignore */
                          }
                        }
                      }
                    })();
                  });
                }}
                className="pf-data-btn"
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 800,
                  minHeight: 48,
                  background: 'linear-gradient(135deg, rgba(239,68,68,0.2), rgba(239,68,68,0.06))',
                  border: '1px solid rgba(239,68,68,0.4)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  boxShadow: '0 4px 16px rgba(239,68,68,0.14)',
                }}
              >
                <NativeIcon name="trash" size={14} /> Сбросить всё
              </button>
            </div>
          </AccordionSection>

          <AccordionSection
            title="Дневники в других блоках"
            subtitle="Быстрый переход к дневнику нужного блока (с подтверждением)"
            icon={<NativeIcon name="share" size={20} />}
            color={colors.blue}
          >
            <QuickLinkRow links={QUICK_DIARY_LINKS} ariaLabel="Дневники в других блоках" onNavigate={onNavigate} />
          </AccordionSection>

          {/* ── Модальные окна для быстрого добавления из карточек дневников ── */}
          {/* Закрытые модалки не монтируются вовсе: раньше все семь всегда
              рендерились (даже скрытые) и пересобирали разметку на каждый рендер
              вкладки. Открывается — монтируется, закрылась — снимается. */}
          {addSleepOpen && (
            <AddSleepModal
              open={addSleepOpen}
              onClose={() => setAddSleepOpen(false)}
              onSave={(e) => {
                const prev = sleepEntries;
                const replaced = prev.some((x) => x.date === e.date);
                const updated = [...sleepEntries.filter((x) => x.date !== e.date), e].sort((a, b) =>
                  a.date.localeCompare(b.date),
                );
                saveDiary(SLEEP_DIARY_KEY, updated);
                setSleepEntries(updated);
                pushUndo(routineUndoLabel(replaced ? 'запись обновлена' : 'запись добавлена'), () => {
                  saveDiary(SLEEP_DIARY_KEY, prev);
                  setSleepEntries(prev);
                });
                if (routine?.step === 'sleep') advanceRoutine();
              }}
            />
          )}
          {addBPOpen && (
            <AddBPModal
              open={addBPOpen}
              presetTimeOfDay={
                routine?.step === 'bp' ? (routine.kind === 'evening' ? 'evening' : 'morning') : undefined
              }
              onClose={() => setAddBPOpen(false)}
              onSave={(e) => {
                const entry: CoreBPEntry = {
                  id: e.id || generateEntryId(),
                  date: e.date,
                  timestamp: e.timestamp || Date.now(),
                  systolic: Number(e.systolic),
                  diastolic: Number(e.diastolic),
                  hr: Number(e.hr ?? e.pulse),
                  timeOfDay: e.timeOfDay,
                  arm: e.arm,
                  position: e.position,
                  symptoms: Array.isArray(e.symptoms) ? e.symptoms : undefined,
                  medicationTaken: !!e.medicationTaken,
                  notes: e.notes,
                };
                const prev = getBpEntries();
                const existing = prev.filter((x) => x.id !== entry.id);
                const updated = commitBpEntries([...existing, entry]);
                setBpEntries(updated.map((x) => ({ ...x, pulse: x.hr })));
                pushUndo(routineUndoLabel('давление записано'), () => {
                  const restored = commitBpEntries(prev);
                  setBpEntries(restored.map((x) => ({ ...x, pulse: x.hr })));
                });
                if (routine?.step === 'bp') advanceRoutine();
              }}
            />
          )}
          {addBodyMeasurementsOpen && (
            <AddBodyMeasurementsModal
              open={addBodyMeasurementsOpen}
              onClose={() => setAddBodyMeasurementsOpen(false)}
              onSave={(e) => {
                void commitWeightSave(e).catch(() => toastWeightSaveError());
              }}
            />
          )}
          {addWeightOpen && (
            <AddWeightModal
              open={addWeightOpen}
              onClose={() => setAddWeightOpen(false)}
              onSave={(e) => {
                void commitWeightSave(e).catch(() => toastWeightSaveError());
              }}
            />
          )}
          {addInjectionOpen && (
            <AddInjectionModal
              open={addInjectionOpen}
              onClose={() => setAddInjectionOpen(false)}
              onSave={(e) => {
                const prev = injectionEntries;
                const sub = (x: { substance?: unknown }) =>
                  String(x.substance ?? '')
                    .trim()
                    .toLowerCase();
                const replaced = prev.some((x) => x.date === e.date && sub(x) === sub(e));
                const updated = [...injectionEntries.filter((x) => !(x.date === e.date && sub(x) === sub(e))), e].sort(
                  (a, b) => a.date.localeCompare(b.date),
                );
                saveDiary(INJECTION_DIARY_KEY, updated);
                setInjectionEntries(updated);
                pushUndo(replaced ? 'Запись инъекции обновлена' : 'Запись инъекции добавлена', () => {
                  saveDiary(INJECTION_DIARY_KEY, prev);
                  setInjectionEntries(prev);
                });
              }}
            />
          )}
          {addHealthOpen && (
            <AddHealthModal
              open={addHealthOpen}
              onClose={() => setAddHealthOpen(false)}
              onSave={(e) => {
                const prevUnified = healthEntries;
                const prevPain = painEntries;
                const prevNeuro = neuroEntries;
                const prevAcne = acneEntries;
                const prevHemato = hematoEntries;
                const prevSymptoms = symptomEntries;
                const existingForDate = healthEntries.find((x) => x.date === e.date);
                // AddHealthModal уже сливает запись с существующей за дату
                // (mergeHealthEntry внутри модалки) — второй merge здесь дублировал
                // заметки и разделы («A · A · B»). Берём запись как есть.
                const mergedEntry = e;
                const replacedHealth = !!existingForDate;
                const updated = [...healthEntries.filter((x) => x.date !== e.date), mergedEntry].sort((a, b) =>
                  b.date.localeCompare(a.date),
                );
                saveUnifiedHealthEntries(updated);
                setHealthEntries(updated);
                if (e.pain) {
                  const p = [...painEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.pain }].sort(
                    (a, b) => a.date.localeCompare(b.date),
                  );
                  saveDiary(PAIN_DIARY_KEY, p);
                  setPainEntries(p);
                }
                if (e.neuro) {
                  const n = [...neuroEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.neuro }].sort(
                    (a, b) => a.date.localeCompare(b.date),
                  );
                  saveDiary(NEURO_DIARY_KEY, n);
                  setNeuroEntries(n);
                }
                if (e.acne) {
                  const a = [...acneEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.acne }].sort(
                    (a, b) => a.date.localeCompare(b.date),
                  );
                  saveDiary(ACNE_DIARY_KEY, a);
                  setAcneEntries(a);
                }
                if (e.hemato) {
                  const h = [...hematoEntries.filter((x) => x.date !== e.date), { date: e.date, ...e.hemato }].sort(
                    (a, b) => a.date.localeCompare(b.date),
                  );
                  saveDiary(HEMATO_DIARY_KEY, h);
                  setHematoEntries(h);
                }
                if (e.symptoms && e.symptoms.length > 0) {
                  const s = [
                    ...symptomEntries.filter((x) => x.date !== e.date),
                    ...e.symptoms.map((s: any) => ({ date: e.date, ...s })),
                  ].sort((a, b) => a.date.localeCompare(b.date));
                  saveDiary(SYMPTOMS_DIARY_KEY, s);
                  setSymptomEntries(s);
                }
                pushUndo(routineUndoLabel(replacedHealth ? 'запись обновлена' : 'запись добавлена'), () => {
                  saveUnifiedHealthEntries(prevUnified);
                  setHealthEntries(prevUnified);
                  if (e.pain) {
                    saveDiary(PAIN_DIARY_KEY, prevPain);
                    setPainEntries(prevPain);
                  }
                  if (e.neuro) {
                    saveDiary(NEURO_DIARY_KEY, prevNeuro);
                    setNeuroEntries(prevNeuro);
                  }
                  if (e.acne) {
                    saveDiary(ACNE_DIARY_KEY, prevAcne);
                    setAcneEntries(prevAcne);
                  }
                  if (e.hemato) {
                    saveDiary(HEMATO_DIARY_KEY, prevHemato);
                    setHematoEntries(prevHemato);
                  }
                  if (e.symptoms && e.symptoms.length > 0) {
                    saveDiary(SYMPTOMS_DIARY_KEY, prevSymptoms);
                    setSymptomEntries(prevSymptoms);
                  }
                });
                if (routine?.step === 'health') advanceRoutine();
              }}
            />
          )}
          {addCardioOpen && (
            <AddCardioModal
              open={addCardioOpen}
              onClose={() => setAddCardioOpen(false)}
              onSave={(e: any) => {
                const prev = loadCardioLog() || [];
                const updated = [...prev.filter((x: any) => x.date !== e.date), e].sort((a: any, b: any) =>
                  a.date.localeCompare(b.date),
                );
                // Заменяем запись за ту же дату в хранилище (не только в UI):
                // saveCardioLogEntry дедуплицирует по id и оставлял старую
                // сессию за эту дату, которая всплывала после перезагрузки.
                replaceCardioLog(updated);
                setCardioLog(updated);
                pushUndo('Кардио-сессия добавлена', () => {
                  localStorage.setItem('he_cardio_sessions', JSON.stringify(prev));
                  setCardioLog(prev);
                });
              }}
            />
          )}
        </>
      )}

      <style>{`
        @keyframes snackbar-in {
          from { transform: translateY(20px) scale(0.97); opacity: 0; }
          to { transform: translateY(0) scale(1); opacity: 1; }
        }
        @keyframes snackbar-shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
        @keyframes diary-row-in {
          from { transform: translateX(-8px); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        @keyframes diary-pulse {
          0% { box-shadow: 0 0 0 0 rgba(239,68,68,0.4); }
          70% { box-shadow: 0 0 0 6px rgba(239,68,68,0); }
          100% { box-shadow: 0 0 0 0 rgba(239,68,68,0); }
        }
      `}</style>
      <Snackbar action={topUndo(undoQueue)} onUndo={applyTopUndo} onDismiss={dismissTopUndoAction} />
    </div>
  );
};
