/**
 * SessionPlayer.tsx — экран выполнения плана ПЛ/ББ.
 * REUSE workout-logger.engine: startSession → addExerciseToSession → logSet → finishSession.
 * Mobile-first, dark theme. Принимает нормализованный план (дни → упражнения → целевые сеты).
 */
import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { SessionSfrFeedbackRow } from './SessionSfrFeedbackRow';
import { FocusOverlay } from './session-player/FocusOverlay';
import {
  startSession,
  addExerciseToSession,
  logSet,
  finishSessionWithSave,
  getLastSession,
  getRecentPRs,
  type WorkoutSession,
  type CachedProgress,
  getExerciseProgress,
  cacheExerciseProgress,
  cacheSessionStats,
  getWorkoutStats,
  compareWithPrevious,
  getCachedProgressForExercise,
  localIsoDate,
  saveActiveSession,
  loadActiveSession,
  MAX_SESSION_DURATION_MIN,
  clearActiveSession,
  archiveActiveSession,
  summarizeActiveSession,
  loadSessions,
  recomputeExerciseTotals,
  recomputeSessionTotals,
  updateSetFields,
  normalizeWorkoutSetType,
  normalizeWorkoutSetSide,
  type ActiveSession,
  type ActiveSessionSummary,
  type WorkoutSetType,
  type WorkoutSetSide,
  type LiveExtraSetTarget,
  type LiveSessionEdits,
} from '../../../engines/workout-logger.engine';
import { normalizeBBMuscle } from '../../../engines/bb/bb-volume.engine';
import {
  generateWarmup,
  upsertWarmupLog,
  warmupLabel,
  warmupSpecificLabel,
  WARMUP_SKIP_REASONS,
  type WarmupInput,
  type WarmupMode,
} from '../../../engines/warmup.engine';
import {
  generateCooldown,
  upsertCooldownLog,
  cooldownLabel,
  COOLDOWN_SKIP_REASONS,
  type CooldownInput,
} from '../../../engines/cooldown.engine';
import { type WarmupBlock, type CooldownBlock, type WorkoutLog } from '../../../core/types';
import { computeSessionMetrics } from './sessionMetrics';
import { hapticImpact, hapticNotify } from '../../../core/telegram';
import { useNativeWakeLock } from '../../native/useWakeLock';
import { velocityLoss, velocityLossZone, type VBTIntent } from '../../../engines/pro/vbt.engine';
import { isBodyweightExercise } from '../../../engines/movement-pattern';
import { widgetTimerCommand } from '../../../core/widget-bridge';
import { saveSRPESession } from '../../../engines/pro/srpe-store';
import { StrengthDiary } from '../../../engines/strength-diary.engine';
import { useTrainingProfile } from '../TrainingScreen_parts/training-profile';
import {
  collectExerciseBests,
  setIntensity,
  normalizeExerciseName,
  type ExerciseBest,
} from '../../../engines/set-intensity.engine';
import { recommendTempo, formatTempo, TEMPO_PRESETS, type TempoPhase } from '../../../engines/rep-tempo.engine';
import { recordSessionRIR, getSessionRIRFeedback } from '../../../engines/rir-calibration.engine';
import { recordMMC } from '../../../engines/mmc-tracking.engine';
import { MindsetPreSessionCard, MindsetApproachHint, MindsetCheckinCard } from './MindsetSessionPanels';
import { MobilitySessionPanel, MobilityPostPanel } from './MobilitySessionPanel';
import { PlateCalcTab } from '../TrainingScreen_parts/PlateCalcTab';
import { techniqueLabel, techniqueChainParts } from '../TrainingScreen_parts/bb-technique-display';
import { EXERCISE_CATALOG } from '../../../core/exercise-catalog';
import { isNativeApp, isCapacitorNative } from '../../../core/app-platform';
import {
  CARD as TRAIN_CARD,
  SMALL as TRAIN_SMALL,
  BTN as TRAIN_BTN,
  BTN_GHOST as TRAIN_BTN_GHOST,
  IN as TRAIN_IN,
} from '../TrainingScreen_parts/training-ui';
import { readPLCheckin, applyReadinessToDay, PL_CHECKIN_EVENT } from '../../../engines/lms/pl-readiness-adjust.engine';
import { adviseVBTNextSet, type VBTSetSample, type VbtVlQuality } from '../../../engines/lms/pl-vbt-loop.engine';
import { PLSetVideoButton } from './PLSetVideoButton';
import {
  WorkoutSummaryReport,
  PLAYER_REPORT_BLOCKS,
  readReportBlocks,
} from '../TrainingScreen_parts/WorkoutSummaryReport';
import {
  sessionToWorkoutLog,
  buildWorkoutSummary,
  buildWorkoutReportText,
  buildSetDetails,
  buildNextSessionPlan,
  compareWorkoutSummaries,
  comparePlanVsActual,
  MUSCLE_LABELS,
  VOLUME_STATUS_COLOR,
  VOLUME_STATUS_LABEL,
  type PlannedExerciseInput,
  type ReportBlockId,
} from '../../../engines/workout-summary.engine';
import { getVolumeLandmarks, checkVolumeStatus, MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import { ruCount, RU_APPROACHES, RU_EXERCISES, RU_SETS } from '../../../engines/ru-plural';
import { writePlanDaySelection, todayPlanDate } from '../../../core/plan-day-selection';
import { consumePendingQuickSet } from '../../../core/widget-quick-set';
import { applyPendingPlanReplaceIfIdle, requestPlanExerciseReplace } from '../../../core/plan-exercise-replace';
import { getProfileUnits, weightUnitLabel } from '../../../core/profile-units';
import {
  inputWeightCanonical,
  inputWeightDisplay,
  localizeKgText,
  localizeSetCode,
  roundedWeightNumber,
  unitLessWeight,
  volumeLabel,
  volumeNumber,
  weightDeltaNumber,
  weightRangeNumber,
  withUnit,
} from './session-player/player-units';
import { writeActivePlanDay, clearActivePlanDay, readActivePlanDay } from '../../../core/active-plan-day';
import {
  clearRestClock,
  clearSessionClock,
  elapsedFromSessionClock,
  readRestClock,
  readSessionClock,
  restRemainingFromClock,
  writeRestClock,
  writeSessionClock,
} from '../../../core/session-clock-store';
import { SetNumberField } from './session-player/SetNumberField';
import { SetOptionalNumberField } from './session-player/SetOptionalNumberField';
import { applyLiveEditsToDay, addExtraSetTarget, appendExtraExerciseMeta } from './session-player/live-edits';
import { FocusSessionView, type FocusLoggedSet, type FocusLivePr } from './session-player/FocusSessionView';
import { useLiveHeartRate } from './session-player/useLiveHeartRate';
import type { FocusAddExerciseInput } from './session-player/FocusAddExerciseSheet';
import { UndoSnackbar } from './session-player/UndoSnackbar';
import { GymProfileSheet } from './session-player/GymProfileSheet';
import {
  activeGymProfile,
  setActiveGymProfile,
  saveGymProfile,
  deleteGymProfile,
  loadGymProfiles,
  weightStepForExercise,
  type GymProfile,
} from '../../../engines/gym-profile.engine';
import { ItemCountdownTimer, type ItemTimer } from './session-player/ItemCountdownTimer';
import {
  ExerciseRestCard,
  FloatingRestBar,
  InterExTimerCard,
  RestTimerEngine,
  RestTimerStrip,
} from './session-player/RestTimerViews';
import { SessionMinutesField, SessionTimerButton } from './session-player/SessionClockViews';
import {
  formatClock,
  restRemainingSec,
  sessionElapsedSec,
  type RestClock,
  type SessionClock,
} from './session-player/clock';
import { pushWorkoutAndTrainingWidgets } from './session-player/widget-push';
import { SetNoteField } from './session-player/SetNoteField';
import { ExerciseSwapSheet, type ExerciseSwapPick } from './session-player/ExerciseSwapSheet';
import { swapSessionExercise, revertSessionExercise, swapTargetFor } from '../../../core/session-exercise-swap';
import {
  cancelLocalNotification,
  openRestAlarmSettings,
  restAlarmStatus,
  scheduleLocalNotificationAt,
  shareText,
} from '../../../core/native-bridge';
import { toastStore } from '../../../core/toast';
import { RestAlarmBanner, type RestAlarmIssue } from './session-player/RestAlarmBanner';
import { ArmLiveLogCard } from '../TrainingScreen_parts/arm-live-log-card';
import { finishArmSessionWithLiveLog } from '../../../engines/arm/arm-live-log.engine';
import {
  ARCHIVE_FAIL_MESSAGE,
  AUTOSAVE_FAIL_MESSAGE,
  PLAYER_SURFACE,
  REST_NOTIFICATION_BODY,
  REST_NOTIFICATION_ID,
  REST_NOTIFICATION_TITLE,
  timerAnimationStyle,
} from './session-player/player-constants';
import { formatPlates, tempoText } from './session-player/player-format';
import { planIsBodyweight, resolveRestSeconds } from './session-player/plan-guards';
import { clearRestTimerKeyFor, loadResumeDraft } from './session-player/resume-draft';
import { withoutSetNumber } from './session-player/session-totals';

// Публичный реэкспорт: чистый пересчёт живёт в session-player/session-totals.ts,
// имя сохранено ради внешних импортов (`pl-session-logging-2026-11.test.ts`).
export { withoutSetNumber };

// Фаза 3: карточки/кнопки/поля — из единого кита training-ui.
const CARD = TRAIN_CARD;
const ACCENT = 'var(--accent, #00e68a)';

const BTN = TRAIN_BTN;
const BTN_GHOST = TRAIN_BTN_GHOST;

/** ⏭ Пропустить разминку/заминку с указанием причины (пишется в дневник). */
const SkipBar: React.FC<{ reasons: string[]; onSkip: (reason: string) => void; label: string }> = ({
  reasons,
  onSkip,
  label,
}) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(reasons[0] || 'другое');
  return (
    <div style={{ marginTop: 8 }} data-session="skip-bar">
      <button
        type="button"
        style={{
          minHeight: 44,
          ...BTN_GHOST,
          width: '100%',
          color: 'var(--text, #f8fafc)',
          borderColor: 'var(--border-subtle, rgba(255,255,255,0.08))',
        }}
        onClick={() => setOpen((v) => !v)}
        data-session="skip-trigger"
        aria-expanded={open}
      >
        ⏭ Пропустить {label} {open ? '▲' : '▼'}
      </button>
      {open && (
        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} data-session="skip-reasons">
            {reasons.map((r) => (
              <button
                type="button"
                key={r}
                onClick={() => setReason(r)}
                data-session="skip-reason"
                aria-pressed={reason === r}
                style={{
                  ...BTN_GHOST,
                  flex: '1 1 120px',
                  minHeight: 44,
                  fontSize: 11,
                  background: reason === r ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  borderColor: reason === r ? 'var(--accent, #00e68a)' : 'var(--border-subtle, rgba(255,255,255,0.08))',
                  color: reason === r ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                }}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            type="button"
            style={{ ...BTN, width: '100%', minHeight: 44 }}
            data-session="skip-confirm"
            onClick={() => {
              onSkip(reason);
              setOpen(false);
            }}
          >
            Пропустить: {reason}
          </button>
        </div>
      )}
    </div>
  );
};
const IN = TRAIN_IN;
const LABEL: React.CSSProperties = { color: 'var(--text, #f8fafc)', fontSize: 11, margin: '4px 0 2px' };
const H: React.CSSProperties = { color: 'var(--text, #f8fafc)', fontSize: 14, fontWeight: 600, margin: '4px 0 6px' };
const SMALL = TRAIN_SMALL;
const ROW: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '6px 0',
  borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
};

/** Отдых из плана: явный 0 — «без отдыха», отсутствующее/битое значение — дефолт (90 с). */
export function planRestSec(value: unknown, fallback = 90): number {
  return validPlanRestSec(value) ?? fallback;
}

function validPlanRestSec(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** AMRAP-цель подхода: reps — нижняя граница/0, фактические повторы вводит пользователь. */
export function isAmrapTarget(
  target: { reps?: number; setKind?: string; amrap?: boolean } | null | undefined,
): boolean {
  if (!target) return false;
  return target.amrap === true || target.setKind === 'amrap';
}

/** Подпись цели повторов: для AMRAP не показываем обманный «0». */
export function targetRepsLabel(
  target: { reps?: number; setKind?: string; amrap?: boolean } | null | undefined,
): string {
  return isAmrapTarget(target) ? 'AMRAP' : String(target?.reps ?? 0);
}

export interface PlayerSet {
  weight: number;
  reps: number;
  rir: number;
  tempo?: string | TempoPhase;
  technique?: string;
  /** Тип подхода (amrap/emom/…) из runtime; не теряем при показе и логировании. */
  setKind?: string;
  /** AMRAP-цель: reps — нижняя граница/0; фактические повторы вводит пользователь. */
  amrap?: boolean;
  /** Плановый отдых конкретного подхода (сек) из he_pl_runtime v2. */
  restSeconds?: number;
  /** G9: секунды удержания изометрии (1..600) — поле «секунды удержания» в плеере. */
  holdSec?: number;
  /** G15: целевая скорость штанги (м/с) — бейдж у цели, факт вводится отдельно. */
  targetVelocity?: number;
  /** G2: цель в % от 1RM (целое) — бейдж у цели, кг не пересчитываем. */
  pct?: number;
  /** Тип подхода (warmup/work/drop/failure), сторона L/R и признак внепланового. */
  setType?: WorkoutSetType;
  side?: WorkoutSetSide;
  extra?: boolean;
}
export interface PlayerExercise {
  name: string;
  muscleGroup: string;
  /** Канонический EN-ключ мышцы (P0-18) — чтобы дневник/диагностика/темп не ломались на русских лейблах. */
  muscle?: string;
  targetSets: PlayerSet[];
  restSec?: number; // целевой отдых между подходами (сек), из presc
  /** Тренерская заметка / комментарий к упражнению (P1-22). */
  notes?: string;
  /** G6: техника выполнения из плана — своей строкой, отдельно от заметки. */
  technique?: string;
  /** ROM (PROF modifyROM): пауза в растянутой фазе, сек (`RuntimeExercise.pauseSeconds` из `he_pl_runtime`). */
  pauseSeconds?: number;
  /** ROM (PROF modifyROM): растянутая фаза с паузой (`RuntimeExercise.stretchPhase` из `he_pl_runtime`). */
  stretchPhase?: boolean;
  /** Разминочный активатор — не считается в рабочие подходы/дневник (P1-22). */
  warmupActivator?: boolean;
  /** Плановые разминочные подходы. */
  warmupSets?: { load: number; reps: number }[];
  /** Правило прогрессии упражнения. */
  progressionRule?: string;
  /** Сторона для унилатеральной добивки (слабая сторона первой). */
  side?: 'left' | 'right' | 'both';
  unilateral?: boolean;
  // Поля метрик (передаются из плана; иначе — эвристика).
  pm?: number; // предельный максимум упражнения (кг)
  coef?: number; // Коэф. тяжести (1.2 / 1.0 / 0.3)
  mnosz?: number; // Множ (множитель нагрузки)
  group?: string; // группа (ЖМ/ПР/ТГ/Ср)
  /** D-3 (итерация E): номер суперсет-группы из плана — бейдж A1/B1 в плеере.
   *  Не передано (микроцикл PL) — бейдж не показывается. */
  supersetGroup?: number;
  /** Позиция в паре: 0 = A, 1 = B. */
  supersetSlot?: 0 | 1;
  /** Упражнение без отягощения (турник/брусья/отжимания) — из каталога, не из планового веса. */
  isBodyweight?: boolean;
  /** Упражнение добавлено в живую сессию сверх плана (гибкий зал). */
  isExtra?: boolean;
}
export interface PlayerDay {
  label: string;
  /** Реальный номер недели из плана (P1-22: вместо захардкоженного week: 1). */
  weekNumber?: number;
  /** G5: разминка сессии одной строкой (не подходы) — показывается до старта. */
  warmup?: string;
  /** Заметка к тренировке из плана. */
  note?: string;
  /** G14: формат боя (канон раундов/EMOM) — кондиция недели. */
  fightSim?: { line: string };
  exercises: PlayerExercise[];
}

/** Значения подхода в редакторе плеера: вес/повторы/RPE/RIR/темп.
 *  `rirMissing` — RIR не вводили (пришёл с виджета нулём): печатаем «RIR —», не «RIR 0». */
export type SessionSetValue = {
  weight: number;
  reps: number;
  rpe: number;
  rir?: number;
  tempo?: string;
  rirMissing?: boolean;
  /** Оценка техники 3..5 (undefined — не оценено или снято). */
  techniqueScore?: number;
  /** Заметка к подходу (до 200 символов). */
  notes?: string;
  /** G9: фактические секунды удержания изометрии (1..600); `null` — поле очищено. */
  holdSec?: number | null;
  /** Тип подхода из чипа (разминка/рабочий/дроп/отказ) и сторона L/R. */
  setType?: WorkoutSetType;
  side?: WorkoutSetSide;
};

/**
 * G9: секунды удержания — целые 1..600. Пусто/0/мусор значит «холда нет»:
 * ноль как «удержание 0 секунд» в дневник не пишется.
 */
const normalizeHoldSec = (value: unknown): number | undefined => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return undefined;
  return Math.round(Math.min(600, n));
};

/** Видимое значение холда: явная очистка (`null`) главнее прескрипции плана. */
const resolveSetHold = (value: { holdSec?: number | null } | null | undefined, fallback?: number): number | null => {
  if (value && Object.prototype.hasOwnProperty.call(value, 'holdSec')) return normalizeHoldSec(value.holdSec) ?? null;
  return normalizeHoldSec(fallback) ?? null;
};

export interface SessionPlayerProps {
  days: PlayerDay[];
  weekNumber: number;
  focus: string;
  /** Вызывается после успешного сохранения сессии в дневник (обновление внешних данных). */
  onSaved?: () => void;
  /**
   * День плана (0-based), на котором открыть плеер. Считает вызывающий по якорю
   * плана (`he_pl_runtime.startDate` + график профиля), поэтому на 48-дневном
   * BB-цикле плеер открывается на «сегодня», а не всегда на первом дне.
   */
  initialDayIndex?: number;
  /** Трек runtime (`he_pl_runtime.track`): 'arm' включает ARM live-лог (подходы + боль). */
  track?: string;
}

/**
 * Плеер мемоизирован: без этого любой рендер родителя (ExecutionZone
 * перерисовывается на каждое событие дневника/живой сессии) заново собирал
 * дерево на ~400 строк JSX в фазе `ready` и ~2400 в `main` — именно это и
 * ощущалось как «переключение дня тормозит». Пропсы стабильны: `days`
 * мемоизируется вызывающим, `onSaved` — `useCallback` в TrainingScreen.
 */
/** Диалог поверх «Зал-фокуса»: в фокусе портал в body, иначе остаётся в дереве плеера. */
function ConditionalBodyPortal({ active, children }: { active: boolean; children: React.ReactNode }) {
  if (!active || typeof document === 'undefined') return <>{children}</>;
  return createPortal(children, document.body);
}

const SessionPlayerInner: React.FC<SessionPlayerProps> = ({
  days,
  weekNumber,
  focus,
  onSaved,
  initialDayIndex = 0,
  track,
}) => {
  const units = getProfileUnits();
  const [profile] = useTrainingProfile();
  /** Индекс дня в границах массива: план мог укоротиться, чужой индекс не роняем. */
  const clampDayIndex = (index: number): number => {
    if (days.length === 0) return 0;
    const n = Math.trunc(Number(index));
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(n, days.length - 1));
  };
  const [dayIdx, setDayIdx] = useState(() => clampDayIndex(initialDayIndex));
  const [dayDetailsOpen, setDayDetailsOpen] = useState(true);
  // Аналитика объёма в основной части свёрнута: в зале она отодвигала подходы.
  const [volOpen, setVolOpen] = useState(false);
  // Записанные подходы свёрнуты; тут — какие пользователь раскрыл для правки.
  const [editSet, setEditSet] = useState<Record<string, boolean>>({});
  const [warmupOpen, setWarmupOpen] = useState<Record<number, boolean>>({});
  const [coolOpen, setCoolOpen] = useState<Record<number, boolean>>({});
  const [openSet, setOpenSet] = useState<Record<string, boolean>>({});
  const [exOpen, setExOpen] = useState<Record<number, boolean>>({});
  const [doneMoreOpen, setDoneMoreOpen] = useState(false);
  const [phase, setPhase] = useState<'ready' | 'warmup' | 'main' | 'cooldown' | 'done'>('ready');
  // Экран не гаснет mid-set. Внутри хука — гейт на APK; в TG/web no-op.
  useNativeWakeLock(phase === 'warmup' || phase === 'main' || phase === 'cooldown');
  const [session, setSession] = useState<WorkoutSession | null>(null);
  // План пересобрали (другой якорь) — открываем сегодняшний день, а не день,
  // выбранный в прошлом плане. Переключаем только на «готов» без активной
  // сессии: план, пришедший из другого окна, иначе менял день под уже начатой
  // тренировкой (подходы записаны в день 3, а селектор показывал день 1).
  const initialDayRef = useRef(initialDayIndex);
  useEffect(() => {
    if (initialDayRef.current === initialDayIndex) return;
    if (phase !== 'ready' || session) return;
    initialDayRef.current = initialDayIndex;
    setDayIdx(clampDayIndex(initialDayIndex));
  }, [initialDayIndex, days.length, phase, session]);
  // «Сегодня» на чипе дня — снимок дня на момент монтирования. Живой dayIdx
  // двигается при ручном выборе, а метка «сегодня» должна остаться на месте.
  const todayDayIdxRef = useRef(clampDayIndex(initialDayIndex));
  /**
   * Выбор дня явный и переживает перезапуск: пишем в `he_plan_day_selected`
   * (его читает ExecutionZone/виджет) и сразу обновляем homescreen-виджеты.
   * Импорт виджетов ленивый и не блокирует UI: web/TG его просто не имеют.
   */
  const selectDay = useCallback(
    (index: number) => {
      const next = clampDayIndex(index);
      hapticImpact('light');
      setDayIdx(next);
      try {
        writePlanDaySelection(todayPlanDate(), next);
      } catch {
        /* хранилище недоступно — день всё равно выбран в этом сеансе */
      }
      pushWorkoutAndTrainingWidgets();
    },
    [days.length],
  );
  // Последняя ошибка логирования подхода (вес 0 / сверх лимита) — показываем,
  // когда движок отказал: раньше отказ проглатывался и подход «терялся» тихо.
  const [logError, setLogError] = useState<{ key: string; msg: string } | null>(null);
  // Провал записи в дневник (квота/приватный режим): без баннера плеер выглядел бы
  // сохранённым, хотя живая сессия — единственная копия тренировки.
  const [saveError, setSaveError] = useState<string | null>(null);
  // Отказ автосейва подхода: отдельное сообщение, потому что saveError занят
  // завершением/архивом, а теряющийся подход тоже нужно показать честно.
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const saveErrorRef = useRef<string | null>(null);
  saveErrorRef.current = saveError;
  const [done, setDone] = useState<WorkoutSession | null>(null);
  // Фидбек кнопки «Копировать сводку» — на 1.8 с меняется на «✓ Скопировано».
  const [copyDone, setCopyDone] = useState(false);
  // План завершённой тренировки — снимок на момент финиша. День в плеере
  // можно переключить, а «Итог» должен сравнивать с тем планом, что выполняли.
  const [donePlan, setDonePlan] = useState<PlannedExerciseInput[] | null>(null);
  // Выбор блоков «Итога» держит сам экран: так строки, которые уже вошли в
  // выбранные блоки отчёта, не дублируются под ним.
  const [doneBlocks, setDoneBlocks] = useState<ReportBlockId[]>(() =>
    readReportBlocks('he_workout_done_blocks', PLAYER_REPORT_BLOCKS),
  );
  // История до текущей сессии: нужна для сравнения «с прошлой» и честных
  // рекордов в «Итоге» — сама сессия из базы исключается.
  const doneHistory = useMemo<WorkoutLog[]>(() => {
    if (!done) return [];
    try {
      return loadSessions()
        .filter((s) => s.sessionId !== done.sessionId)
        .map(sessionToWorkoutLog);
    } catch {
      return [];
    }
  }, [done]);
  // Незавершённая сессия из автосейва — живёт между закрытиями приложения.
  const [resumeFrom, setResumeFrom] = useState<ActiveSession | null>(() => loadResumeDraft());
  // Защита от двойного сохранения (finish вызывается из «Завершить» и из exitSession)
  const savedRef = useRef(false);
  // Хоткеи Space/Enter объявлены выше logOne и подписаны один раз: держим
  // актуальную функцию в ref, иначе обработчик логирует вес из прошлого рендера.
  const logOneRef = useRef<(ei: number, si: number) => boolean>(() => false);
  // «+ Сет» из виджета, пришедший до старта сессии: undefined — ожидания нет.
  const pendingQuickRef = useRef<Event | null | undefined>(undefined);
  // Авто-продолжение живой сессии (he:auto-resume-live) уже запланировано:
  // отложенный «+ Сет» не должен стартовать основную часть вторым вызовом.
  const autoResumePendingRef = useRef(false);
  // Завершение из виджета, пока плеер открыт: завершить сессию целиком умеет только плеер
  // (длительность, sRPE, RIR-калибровка, заминка), поэтому виджет только просит его.
  const finishRef = useRef<() => boolean>(() => false);
  // Сессия синхронно, без ожидания рендера: подход из виджета и завершение могут прийти
  // в одном дренаже очереди — finish обязан видеть уже записанный подход.
  const liveSessionRef = useRef<ActiveSession | null>(null);
  // sRPE пишем только измеренной: запись создаётся лишь после явного выбора
  // пользователем (кнопка/виджет), а не из стартового значения 7.
  const srpeEditedRef = useRef(false);
  // Троттлинг пушей снапшота на homescreen-виджет (АПК).
  const widgetPushRef = useRef(0);
  const [warmupBlocks, setWarmupBlocks] = useState<WarmupBlock[]>([]);
  const [cooldownBlocks, setCooldownBlocks] = useState<CooldownBlock[]>([]);
  const [warmupDone, setWarmupDone] = useState<Record<string, boolean>>({});
  const [cooldownDone, setCooldownDone] = useState<Record<string, boolean>>({});
  const [warmupMode, setWarmupMode] = useState<WarmupMode>(() => {
    try {
      const v = localStorage.getItem('he_warmup_mode') as WarmupMode | null;
      return v === 'quick' || v === 'full' ? v : 'standard';
    } catch {
      return 'standard';
    }
  });
  // Таймеры пунктов разминки/заминки хранят только стабильный конец отсчёта:
  // секунды тикают в листовых ItemCountdownTimer, а не state'ом родителя.
  const [warmupTimer, setWarmupTimer] = useState<ItemTimer | null>(null);
  const [coolTimer, setCoolTimer] = useState<ItemTimer | null>(null);
  // фактический ввод текущего подхода: [exerciseIndex][setIndex] -> {weight,reps}
  // «actual» — то, что пользователь ввёл/подтвердил сам.
  // «prefill» — ПОДСКАЗКА из прошлой сессии (вес/повторы), а не запись подхода (P0-2).
  const [actual, setActual] = useState<Record<string, SessionSetValue>>({});
  const [prefill, setPrefill] = useState<Record<string, SessionSetValue>>({});
  // Черновики полей подхода (вес/повторы/RPE/RIR/скорость) — обновляются на каждый
  // символ БЕЗ setState родителя. Нужны путям записи до blur: хоткей Space/Enter и «OK».
  // `null` у необязательных полей — явная очистка (RIR «нет данных», RPE не оценён).
  const setDraftsRef = useRef<
    Record<
      string,
      {
        weight?: number;
        reps?: number;
        rpe?: number | null;
        rir?: number | null;
        velocity?: number | null;
        /** G9: секунды удержания — набраны, но blur ещё не случился. */
        holdSec?: number | null;
        /** Заметка к подходу: набрана, но blur ещё не случился. */
        notes?: string;
      }
    >
  >({});

  // «Подход записан» = он реально лежит в живой сессии с этим setNumber.
  // Раньше признаком было наличие ключа в actual, а туда же складывалось
  // предзаполнение весов из прошлой тренировки → весь день выглядел выполненным,
  // ни один подход не открывался, а «Все подходы записаны» закрывал сессию
  // без сохранения (P0-2). Теперь подсказка живёт в отдельном prefill.
  // Ключ — упражнение ДНЯ: активатор разминки в сессию не попадает, и индекс
  // сессии разъезжается с днём. Маппинг — по имени (ниже, после `day`).

  // Что показывать в редакторе подхода: введённое/подтверждённое поверх подсказки.
  const vals = useMemo(() => (Object.keys(prefill).length ? { ...prefill, ...actual } : actual), [prefill, actual]);
  const [exDone, setExDone] = useState<Record<string, boolean>>({});
  // Переход между упражнениями: цифры тикают в листовом InterExTimerCard,
  // родитель хранит только конец/длительность — иначе 2 минуты каждого перехода
  // перерисовывали всё дерево плеера раз в секунду.
  const [interExEndAt, setInterExEndAt] = useState<number>(0);
  // Сколько длится текущий переход между упражнениями — для прогресс-бара.
  const [interExTotalSec, setInterExTotalSec] = useState<number>(120);
  const [interExTimerRunning, setInterExTimerRunning] = useState<boolean>(false);
  // Остаток перехода между упражнениями на паузе: возобновляем с него, а не с нуля.
  const [interExPausedSec, setInterExPausedSec] = useState<number>(0);
  const interExTimerRef = useRef<number | null>(null);
  // Причина пропуска разминки/заминки (устанавливается кнопкой «⏭ Пропустить»)
  const skipWarmupReasonRef = useRef<string | null>(null);
  const skipCooldownReasonRef = useRef<string | null>(null);
  const [supersetMode, setSupersetMode] = useState<boolean>(false);
  const [circuitMode, setCircuitMode] = useState<boolean>(false);
  const [supersetExercises, setSupersetExercises] = useState<number[]>([]);
  // §8.1 (полностью): какие группы суперсетов уже применены к текущему дню.
  // План размечает пары (`supersetGroup/supersetSlot`), плеер должен их
  // исполнять сам, а не ждать ручного выбора упражнений.
  const autoSupersetKeyRef = useRef<string>('');
  // Подкладка «Калькулятор блинов»: доступный вес применяется к упражнению текущей сессии
  const [plateOpen, setPlateOpen] = useState<boolean>(false);
  // Разворачиваемая техника упражнения (по имени упражнения)
  const [techOpen, setTechOpen] = useState<Record<string, boolean>>({});
  // Замена упражнения в живой тренировке: индекс упражнения ДНЯ, у которого открыт лист.
  // План (`he_pl_runtime`) не меняется — замена живёт в сессии и переживает перезапуск.
  const [swapSheet, setSwapSheet] = useState<{ ei: number } | null>(null);
  // P2-1: настройки таймера отдыха ЧИТАЮТСЯ из he_timer_settings (раньше писались
  // и никогда не читались: после перезапуска снова 90 с и авто-старт). Одна
  // валидирующая точка-парсер — битые/чужие значения не ломают плеер.
  // useMemo: JSON.parse localStorage на каждый рендер (а он бывает на каждый
  // символ/тик) — лишняя синхронная работа; настройки не меняются без перезапуска
  // состояния таймера (свои setState ниже).
  const timerSettingsSaved = React.useMemo<{
    preset: 'plan' | 'compound' | 'isolation' | 'pump' | 'custom';
    presetPicked: boolean;
    customRest: number;
    autoStart: boolean;
    mode: 'timer' | 'stopwatch';
  }>(() => {
    try {
      const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem('he_timer_settings');
      const parsed = raw ? JSON.parse(raw) : null;
      const storedPreset = parsed?.preset;
      const validPreset =
        storedPreset === 'plan' ||
        storedPreset === 'compound' ||
        storedPreset === 'isolation' ||
        storedPreset === 'pump' ||
        storedPreset === 'custom';
      const storedPicked = parsed?.presetPicked === true;
      // Миграция старого дефолта: `compound` без явного выбора (presetPicked !== true)
      // — это прежний дефолт, а не выбор пользователя → трактуем как `plan`.
      // Остальные явные пресеты (isolation/pump/custom) без флага оставляем как есть.
      const preset: 'plan' | 'compound' | 'isolation' | 'pump' | 'custom' = !validPreset
        ? 'plan'
        : storedPreset === 'compound' && !storedPicked
          ? 'plan'
          : storedPreset;
      const presetPicked = validPreset && (storedPicked || (storedPreset !== 'compound' && storedPreset !== 'plan'));
      const n = Number(parsed?.customRest);
      const customRest = Number.isFinite(n) ? Math.max(30, Math.min(300, Math.round(n))) : 90;
      const autoStart = typeof parsed?.autoStart === 'boolean' ? parsed.autoStart : true;
      const mode: 'timer' | 'stopwatch' = parsed?.mode === 'stopwatch' ? 'stopwatch' : 'timer';
      return { preset, presetPicked, customRest, autoStart, mode };
    } catch {
      return { preset: 'plan' as const, presetPicked: false, customRest: 90, autoStart: true, mode: 'timer' as const };
    }
  }, []);
  const [autoStartRest, setAutoStartRest] = useState<boolean>(timerSettingsSaved.autoStart);
  const [restCountMode, setRestCountMode] = useState<'timer' | 'stopwatch'>(timerSettingsSaved.mode);
  const [restCountUpStartedAt, setRestCountUpStartedAt] = useState<number>(0);
  // Настройки уведомлений таймера (P2-1): звук/вибрация/голос. Хранятся в localStorage.
  const [timerSoundSettings, setTimerSoundSettings] = useState<{ sound: boolean; vibrate: boolean; voice: boolean }>(
    () => {
      try {
        const raw = localStorage.getItem('he_timer_sound_settings');
        if (raw) {
          const p = JSON.parse(raw);
          return { sound: p?.sound !== false, vibrate: p?.vibrate !== false, voice: p?.voice !== false };
        }
      } catch {
        /* ignore */
      }
      return { sound: true, vibrate: true, voice: true };
    },
  );
  useEffect(() => {
    try {
      localStorage.setItem('he_timer_sound_settings', JSON.stringify(timerSoundSettings));
    } catch {
      /* ignore */
    }
  }, [timerSoundSettings]);
  const [exerciseProgress, setExerciseProgress] = useState<Record<string, { completed: number; total: number }>>({});
  const [restHistory, setRestHistory] = useState<{ exercise: string; duration: number; timestamp: string }[]>([]);
  // P11: VBT-ввод скорости штанги (м/с) на сет + авторегуляция по потере скорости
  const [vel, setVel] = useState<Record<string, number>>({});
  /**
   * V-04: качество Velocity Loss для скоростей из видео-разбора подхода (ключ `${ei}_${si}`).
   * Ручной ввод скорости сюда не попадает — для него действует обратная совместимость (ok).
   */
  const [velVideoQuality, setVelVideoQuality] = useState<
    Record<string, { vlQuality: VbtVlQuality; detectionRate?: number }>
  >({});
  /** Фаза 6, п.10: сообщение по видео подхода (показывается только у своего сета). */
  const [videoNote, setVideoNote] = useState<{ key: string; msg: string } | null>(null);
  const [mmco, setMMCOpen] = useState<string>('');
  const [mmcVals, setMMCVals] = useState<Record<string, number>>({});
  const [vbtIntent, setVbtIntent] = useState<VBTIntent>('strength');
  /** Фаза 6, п.7: вес, который VBT-пересчёт применил к сету (ключ `${ei}_${si}`).
   *  Хранится ОТДЕЛЬНО от `actual`: иначе сет выглядел бы уже записанным. */
  const [vbtOverride, setVbtOverride] = useState<Record<string, number>>({});
  const [sessionRPE, setSessionRPE] = useState<number>(7);
  // Подтверждение завершения — в стиле приложения: window.confirm блокирует WebView
  // и выпадает из тёмной темы.
  const [exitConfirm, setExitConfirm] = useState(false);
  // Подтверждение «Начать заново» своим диалогом (window.confirm не работает в WebView
  // без поддержки и блокирует поток).
  const [restartConfirm, setRestartConfirm] = useState(false);
  const [sessionDur, setSessionDur] = useState<number>(60);
  // Пользователь ввёл минуты сам — не перетираем их таймером сессии.
  const durEditedRef = useRef(false);
  // «Зал-фокус»: в APK включён по умолчанию, в web/TG — по кнопке.
  // Старые тесты (jsdom) остаются на прежнем полном экране и не ломаются.
  const [focusMode, setFocusMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('he_focus_mode_v1');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      /* ignore */
    }
    return isCapacitorNative();
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_focus_mode_v1', focusMode ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [focusMode]);
  // Живой пульс из Health Connect / HealthKit только во время основной части
  // тренировки в «Зал-фокусе» (его UI живёт только там): в полном режиме не
  // опрашиваем датчик и не перерисовываем плеер каждые 10 с впустую.
  // Без плагина/доступа/данных хук честно отдаёт idle/unsupported/no_data.
  const focusLiveHr = useLiveHeartRate(phase === 'main' && !!session && focusMode);
  const [gymProfile, setGymProfile] = useState<GymProfile>(() => activeGymProfile());
  const [gymProfileOpen, setGymProfileOpen] = useState(false);
  const [livePr, setLivePr] = useState<{
    exerciseName: string;
    weight: number;
    reps: number;
    e1rm: number;
    prevE1rm: number;
  } | null>(null);
  useEffect(() => {
    if (!livePr) return;
    const id = window.setTimeout(() => setLivePr(null), 6500);
    return () => window.clearTimeout(id);
  }, [livePr]);
  type UndoInfo = {
    prevSession: WorkoutSession;
    prevActual: Record<string, SessionSetValue>;
    label: string;
  };
  const [undoInfo, setUndoInfo] = useState<UndoInfo | null>(null);
  const undoTimeoutRef = useRef<number | null>(null);
  const clearUndo = useCallback(() => {
    if (undoTimeoutRef.current !== null) {
      window.clearTimeout(undoTimeoutRef.current);
      undoTimeoutRef.current = null;
    }
    setUndoInfo(null);
  }, []);
  const showUndo = useCallback((info: UndoInfo) => {
    if (undoTimeoutRef.current !== null) window.clearTimeout(undoTimeoutRef.current);
    setUndoInfo(info);
    undoTimeoutRef.current = window.setTimeout(() => {
      undoTimeoutRef.current = null;
      setUndoInfo(null);
    }, 6500);
  }, []);
  useEffect(
    () => () => {
      if (undoTimeoutRef.current !== null) window.clearTimeout(undoTimeoutRef.current);
    },
    [],
  );
  const [sessionNote, setSessionNote] = useState('');
  // авто-таймер отдыха.
  // ВАЖНО: секунды остатка больше НЕ живут state'ом родителя — иначе каждый тик
  // перерисовывал всё дерево и писал localStorage. Храним только стабильные входы:
  // момент конца/паузу и полную длительность; цифры тикают в листовых компонентах.
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [timerExIdx, setTimerExIdx] = useState<number>(-1);
  const [timerPreset, setTimerPreset] = useState<'plan' | 'compound' | 'isolation' | 'pump' | 'custom'>(
    timerSettingsSaved.preset,
  );
  // Признак явного выбора пресета: отличает миграцию старого дефолта `compound`
  // от осознанно выбранного «Силового» (сохраняется в he_timer_settings).
  const [timerPresetPicked, setTimerPresetPicked] = useState<boolean>(timerSettingsSaved.presetPicked);
  const pickTimerPreset = (preset: 'plan' | 'compound' | 'isolation' | 'pump' | 'custom') => {
    hapticImpact('light');
    setTimerPreset(preset);
    setTimerPresetPicked(true);
  };
  const [customRestSec, setCustomRestSec] = useState<number>(timerSettingsSaved.customRest);
  // Ручная добавка к отдыху («+15с» в зале) — план-цель не переписываем.
  const [restAddSec, setRestAddSec] = useState<number>(0);
  const [restEndAt, setRestEndAt] = useState<number>(0);
  const [restPausedSec, setRestPausedSec] = useState<number>(0);
  const [restTotalSec, setRestTotalSec] = useState<number>(0);
  /** Отдых для конкретного упражнения (сек): перекрывает план/пресет, 0 — без отдыха. */
  const [exerciseRestOverrides, setExerciseRestOverrides] = useState<Record<string, number>>(() => {
    try {
      const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem('he_timer_exercise_rest_v1');
      const parsed = raw ? JSON.parse(raw) : null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const out: Record<string, number> = {};
      Object.entries(parsed as Record<string, unknown>).forEach(([k, v]) => {
        const n = Number(v);
        if (k && Number.isFinite(n) && n >= 0 && n <= 900)
          out[String(k).toLowerCase().replace(/\s+/g, ' ').trim()] = Math.round(n);
      });
      return out;
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_timer_exercise_rest_v1', JSON.stringify(exerciseRestOverrides));
    } catch {
      /* ignore */
    }
  }, [exerciseRestOverrides]);
  // Индекс подхода, к которому относится текущий/последний отдых: горячая клавиша «r»
  // и восстановление после kill не должны откатываться на restSeconds первого подхода.
  const timerSetIdxRef = useRef<number>(-1);
  // Баннер «сигнал отдыха не сработает»: проверяется на входе в основную часть.
  // dismiss скрывает его до конца сессии (ref, а не state — чтобы эффект проверки
  // не показывал его заново после каждого ре-рендера).
  const [restAlarmIssue, setRestAlarmIssue] = useState<RestAlarmIssue | null>(null);
  const restAlarmDismissedRef = useRef(false);
  // Последнее показанное значение: проверка разрешений не должна будить рендер
  // (и act-предупреждения в тестах) там, где баннера и так нет.
  const restAlarmIssueRef = useRef<RestAlarmIssue | null>(null);
  restAlarmIssueRef.current = restAlarmIssue;
  const restSourceKind = timerPreset === 'plan' ? 'plan' : timerPreset === 'custom' ? 'custom' : 'preset';
  const restSourceLabel =
    restCountMode === 'stopwatch' && (timerRunning || restPausedSec > 0 || timerExIdx >= 0)
      ? 'Секундомер'
      : restTotalSec > 0
        ? `${restSourceKind === 'plan' ? 'План' : restSourceKind === 'custom' ? 'Свой' : 'Пресет'} · ${restTotalSec} с`
        : restSourceKind === 'plan'
          ? 'План'
          : restSourceKind === 'custom'
            ? `Свой · ${customRestSec} с`
            : 'Пресет';
  const restClock: RestClock = useMemo(
    () => ({
      running: timerRunning,
      endAt: restEndAt,
      pausedRemaining: restPausedSec,
      total: restTotalSec,
      exIdx: timerExIdx,
      ...(restCountMode === 'stopwatch' ? { countUp: true, startedAt: restCountUpStartedAt } : {}),
    }),
    [timerRunning, restEndAt, restPausedSec, restTotalSec, timerExIdx, restCountMode, restCountUpStartedAt],
  );
  // Часы сессии: база (прошедшее) + момент старта текущего отрезка. Цифры тикают
  // в SessionTimerButton/SessionMinutesField; родитель перерисовывается только
  // на pause/resume/старт/финиш.
  const [sessionClock, setSessionClock] = useState<SessionClock>({ baseSec: 0, runningSince: null });
  const sessionTimerRunning = sessionClock.runningSince !== null;
  const sessionTimerRef = useRef<number | null>(null);
  // Явная пауза всей тренировки: часы сессии, отдых и переход между
  // упражнениями стоят до «Продолжить». Время паузы не входит в длительность.
  const [sessionPaused, setSessionPaused] = useState<boolean>(false);
  /** Пуск/пауза часов сессии — единственные переходы, меняющие state. */
  const setSessionTimerRunning = (running: boolean) => {
    setSessionClock((c) => {
      if (running) {
        if (c.runningSince !== null) return c;
        return { baseSec: c.baseSec, runningSince: Date.now() };
      }
      if (c.runningSince === null) return c;
      return { baseSec: sessionElapsedSec(c), runningSince: null };
    });
  };

  /** Пауза тренировки: останавливаем все часы, сохраняя остатки отдыха/перехода. */
  const pauseSession = () => {
    if (phase !== 'main' || sessionPaused || !session) return;
    hapticImpact('medium');
    // Часы сессии фиксируют накопленное время: пауза не идёт в длительность.
    setSessionTimerRunning(false);
    // Отдых: остаток сохраняем, отсчёт останавливаем (endAt=0 + running=false).
    if (timerRunning || restPausedSec > 0) {
      const remaining = restRemainingSec(restClock);
      setRestPausedSec(remaining);
      setRestEndAt(0);
      setTimerRunning(false);
    }
    // Переход между упражнениями: тот же принцип, остаток — в state паузы.
    if (interExTimerRunning) {
      setInterExPausedSec(Math.max(0, Math.ceil((interExEndAt - Date.now()) / 1000)));
      setInterExTimerRunning(false);
      setInterExEndAt(0);
    }
    // Уведомление об отдыхе на паузе не должно сработать.
    void cancelLocalNotification(REST_NOTIFICATION_ID);
    void widgetTimerCommand('pause', 0);
    setSessionPaused(true);
  };

  /** Продолжить тренировку: часы и сохранённые остатки отдыха/перехода снова идут. */
  const resumeSession = () => {
    if (phase !== 'main' || !sessionPaused) return;
    hapticImpact('light');
    setSessionPaused(false);
    setSessionTimerRunning(true);
    // Секундомер на паузе в первую секунду имеет restPausedSec=0 — это всё ещё
    // активный отдых, который resume обязан продолжить с того же места.
    const pausedStopwatchRest = restCountMode === 'stopwatch' && timerExIdx >= 0 && !timerRunning;
    if (timerExIdx >= 0 && (restPausedSec > 0 || pausedStopwatchRest)) {
      if (restCountMode === 'stopwatch') {
        setRestEndAt(0);
        setRestCountUpStartedAt(Date.now() - restPausedSec * 1000);
        setRestPausedSec(0);
        setTimerRunning(true);
      } else {
        const endAt = Date.now() + restPausedSec * 1000;
        setRestEndAt(endAt);
        setTimerRunning(true);
        void widgetTimerCommand('start', 0);
        scheduleRestNotification(endAt);
      }
    }
    if (interExPausedSec > 0) {
      setInterExEndAt(Date.now() + interExPausedSec * 1000);
      setInterExTimerRunning(true);
      setInterExPausedSec(0);
    }
  };
  const toggleSessionPause = () => (sessionPaused ? resumeSession() : pauseSession());
  // Часы/пауза переживают перезапуск: иначе Android, убивший WebView на паузе,
  // при «Продолжить» считал время паузы тренировкой. Пишем только на переходах.
  React.useEffect(() => {
    if (phase !== 'main' || !session?.sessionId) return;
    writeSessionClock({
      sessionId: session.sessionId,
      baseSec: sessionClock.baseSec,
      runningSince: sessionClock.runningSince,
      paused: sessionPaused,
      date: session.date,
    });
  }, [phase, session?.sessionId, sessionClock, sessionPaused]);
  // Heartbeat: раз в минуту обновляем `savedAt` тех же часов. Без него после kill
  // `elapsedFromSessionClock` не знает, когда сессия реально остановилась, и могла
  // начислить 12 часов простоя (кламп 360). Сам отсчёт не меняется.
  React.useEffect(() => {
    if (phase !== 'main' || !session?.sessionId) return;
    const beat = window.setInterval(() => {
      writeSessionClock({
        sessionId: session.sessionId,
        baseSec: sessionClock.baseSec,
        runningSince: sessionClock.runningSince,
        paused: sessionPaused,
        date: session.date,
      });
    }, 60_000);
    return () => window.clearInterval(beat);
  }, [phase, session?.sessionId, session?.date, sessionClock, sessionPaused]);
  // Длительность для sRPE: пока не введена вручную — реальный таймер сессии.
  // Раньше всегда уходило 60 минут, и ACWR/нагрузка считались по выдуманной
  // длительности даже для 25-минутной тренировки. Значение фиксируется на
  // финише из sessionClock (см. finish), в рендере его показывает SessionMinutesField.

  // Сохранение настроек таймера при изменении
  useEffect(() => {
    try {
      localStorage.setItem(
        'he_timer_settings',
        JSON.stringify({
          preset: timerPreset,
          presetPicked: timerPresetPicked,
          customRest: customRestSec,
          autoStart: autoStartRest,
          mode: restCountMode,
        }),
      );
    } catch {}
  }, [timerPreset, timerPresetPicked, customRestSec, autoStartRest, restCountMode]);

  const plannedDay = days[dayIdx] || days[0];
  // 🌅 Фаза 6, п.6: утренний чек-ин меняет ТОЛЬКО сегодняшнюю сессию
  // (объём/RIR, в красной зоне — вес). Нет чек-ина на сегодня → план как есть.
  // Плеер не размонтируется между «свернул/развернул», поэтому чек-ин
  // перечитываем на событие сохранения (P1-6): иначе снимок остаётся от момента
  // монтирования и «скорректировано на сегодня» — неправда до перезагрузки.
  const readCheckin = () => {
    try {
      return typeof localStorage === 'undefined' ? null : readPLCheckin(localStorage);
    } catch {
      return null;
    }
  };
  const [readinessToday, setReadinessToday] = useState(() => readCheckin());
  useEffect(() => {
    const onUpdated = () => setReadinessToday(readCheckin());
    window.addEventListener(PL_CHECKIN_EVENT, onUpdated);
    return () => window.removeEventListener(PL_CHECKIN_EVENT, onUpdated);
  }, []);
  const baseDay = useMemo(() => {
    if (!plannedDay) return plannedDay;
    if (!readinessToday || readinessToday.verdict.level === 'green') return plannedDay;
    return { ...plannedDay, exercises: applyReadinessToDay(plannedDay.exercises ?? [], readinessToday.verdict) };
  }, [plannedDay, readinessToday]);
  // Гибкий зал: внеплановые подходы/упражнения/порядок из живой сессии накладываются
  // на план дня только для UI/исполнения; сам he_pl_runtime не переписывается.
  const day = useMemo(
    () => applyLiveEditsToDay(baseDay, session),
    [baseDay, session?.liveEdits, session?.exercises, session?.swaps],
  );

  /** Индекс упражнения в ЖИВОЙ сессии по фактическому имени; -1 — не найдено. */
  const sessionIdxForName = (cur: WorkoutSession | null, name: string): number => {
    const key = normalizeExerciseName(name);
    if (!cur || !key) return -1;
    return cur.exercises.findIndex((e) => normalizeExerciseName(e.exerciseName) === key);
  };

  /**
   * Имя упражнения для показа и записи: в живой сессии оно могло быть заменено
   * (план не меняется). Ищем по записи `swaps`, а не по индексу: активаторы
   * разминки в сессию не попадают, и индексы день/сессия могут разъезжаться.
   */
  const shownNameIn = (cur: WorkoutSession | null, ex: PlayerExercise | undefined): string =>
    (ex && swapTargetFor(cur, ex.name)?.to) || ex?.name || '';
  const shownExerciseName = (ex: PlayerExercise | undefined, _ei?: number): string => shownNameIn(session, ex);

  /**
   * День → живая сессия. `warmupActivator` и строки вне сессии дают -1:
   * в сессию активатор не добавляется (startMain/resume его пропускают).
   */
  const sessionIdxForDay = (dayIdx: number, cur: WorkoutSession | null = session): number => {
    const ex = day?.exercises?.[dayIdx];
    if (!ex || ex.warmupActivator) return -1;
    return sessionIdxForName(cur, shownNameIn(cur, ex));
  };

  /**
   * Живая сессия → день (обратный маппинг для `loggedSet`/сводок).
   * -1 — упражнение вне плана дня (замена с отдельной записью/виджет).
   */
  const dayIdxForSessionIdx = (sIdx: number, cur: WorkoutSession | null = session): number => {
    const ex = cur?.exercises?.[sIdx];
    if (!ex || !day || !Array.isArray(day.exercises)) return -1;
    const key = normalizeExerciseName(ex.exerciseName);
    if (!key) return -1;
    return day.exercises.findIndex(
      (dex) => !dex.warmupActivator && normalizeExerciseName(shownNameIn(cur, dex)) === key,
    );
  };

  // «Подход записан» = он реально лежит в живой сессии с этим setNumber.
  // Раньше признаком было наличие ключа в actual, а туда же складывалось
  // предзаполнение весов из прошлой тренировки → весь день выглядел выполненным,
  // ни один подход не открывался, а «Все подходы записаны» закрывал сессию
  // без сохранения (P0-2). Теперь подсказка живёт в отдельном prefill.
  // Ключ — упражнение ДНЯ (а не индекс сессии): активатор разминки в сессию
  // не попадает, и без обратного маппинга подход «Жима» показывался у активатора.
  const loggedSet = useMemo(() => {
    const map: Record<string, true> = {};
    if (!session || !day || !Array.isArray(day.exercises)) return map;
    session.exercises.forEach((_ex, sIdx) => {
      const ei = dayIdxForSessionIdx(sIdx, session);
      // Внеплановое упражнение в прогресс дня не входит.
      if (ei < 0) return;
      (session.exercises[sIdx].sets || []).forEach((st, i) => {
        const sn = Number(st.setNumber);
        const setNumber = Number.isFinite(sn) && sn > 0 ? sn : i + 1;
        map[ei + '_' + (setNumber - 1)] = true;
      });
    });
    return map;
  }, [session, day]);

  /** Плановые РАБОЧИЕ подходы дня: разминочные активаторы в объём не входят. */
  const dayPlannedSets = (): number =>
    (day?.exercises ?? []).reduce(
      (n, ex) => n + (ex.warmupActivator ? 0 : Array.isArray(ex.targetSets) ? ex.targetSets.length : 0),
      0,
    );
  const [last, setLast] = useState<WorkoutSession | null>(() => getLastSession());
  const prs = useMemo(() => getRecentPRs(3), [done]);
  // Лучший e1RM по каждому упражнению из истории — база для «% от лучшего»
  // прямо в подходе. Историю читаем один раз, а не на каждый подход в рендере.
  const exerciseBests = useMemo(() => {
    try {
      return collectExerciseBests(loadSessions());
    } catch {
      return new Map<string, ExerciseBest>();
    }
  }, [done]);

  useEffect(() => {
    let active = true;
    new StrengthDiary()
      .getLastSession()
      .then((value) => {
        if (active) setLast(value);
      })
      .catch(() => {
        if (active) setLast(getLastSession());
      });
    return () => {
      active = false;
    };
  }, [done]);

  const speakRestComplete = (exIdx: number) => {
    if (!('speechSynthesis' in window)) return;
    const planEx = day?.exercises[exIdx];
    // Заменённое упражнение озвучиваем фактическим именем, иначе голос зовёт
    // к движению, которого в зале уже нет.
    const exName = (planEx && swapTargetFor(session, planEx.name)?.to) || planEx?.name || 'упражнение';
    const utterance = new SpeechSynthesisUtterance(`Отдых завершён. Можно приступать к следующему подходу: ${exName}`);
    utterance.lang = 'ru-RU';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 0.8;
    window.speechSynthesis.speak(utterance);
  };

  const speakWarning = (secondsLeft: number) => {
    if (!('speechSynthesis' in window)) return;
    const utterance = new SpeechSynthesisUtterance(`${secondsLeft} секунд до конца отдыха`);
    utterance.lang = 'ru-RU';
    utterance.rate = 1.2;
    utterance.pitch = 1.0;
    utterance.volume = 0.6;
    window.speechSynthesis.speak(utterance);
  };

  /**
   * Завершение отдыха: side-effects (вибро/звук/голос/история) — один раз,
   * state родителя меняется только здесь (а не каждую секунду).
   */
  const completeRest = () => {
    const restDuration = restTotalSec;
    // Явный 0/отсутствующий отдых: не звучим, не вибрируем и не пишем историю.
    if (!(restDuration > 0)) {
      setTimerRunning(false);
      setRestEndAt(0);
      setRestPausedSec(0);
      void cancelLocalNotification(REST_NOTIFICATION_ID);
      return;
    }
    setTimerRunning(false);
    setRestEndAt(0);
    setRestPausedSec(0);
    // Отдых завершён в приложении — запланированное уведомление больше не нужно.
    void cancelLocalNotification(REST_NOTIFICATION_ID);
    if (timerSoundSettings.vibrate) hapticNotify('success');
    // Вибрация: паттерн зависит от типа таймера
    if (timerSoundSettings.vibrate && navigator.vibrate) {
      if (timerExIdx >= 0) {
        navigator.vibrate([200, 100, 200]); // двойная вибрация для отдыха между подходами
      } else {
        navigator.vibrate([500, 200, 500]); // длинная вибрация для отдыха между упражнениями
      }
    }
    // Звук
    if (timerSoundSettings.sound)
      try {
        const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (Ctx) {
          const ctx = new Ctx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 880;
          gain.gain.value = 0.18;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.18);
          osc.onended = () => {
            try {
              ctx.close();
            } catch {}
          };
        }
      } catch {
        /* browser block */
      }
    // Голосовое уведомление
    if (timerSoundSettings.voice) speakRestComplete(timerExIdx);
    // Запись в историю отдыха: фактическая длительность этого отдыха (restTotalSec),
    // а не restSec упражнения/текущего пресета — у подхода свой restSeconds.
    if (timerExIdx >= 0 && day?.exercises[timerExIdx]) {
      const ex = day.exercises[timerExIdx];
      setRestHistory((prev) => [
        ...prev,
        {
          exercise: ex.name,
          duration: restDuration,
          timestamp: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }
  };

  /** Предупреждение за 5 секунд (зовёт листовой тикер, не рендер родителя). */
  const warnRest = (secondsLeft: number) => {
    // Те же переключатели, что у completeRest: «голос off»/«вибрация off»
    // не должны звучать/дрожать каждую секунду на 5…1.
    if (timerSoundSettings.vibrate) hapticImpact('light');
    if (timerSoundSettings.voice) speakWarning(secondsLeft);
  };

  // таймер между упражнениями — без тика в родителе (см. InterExTimerCard).

  // Wake Lock для зала — экран не гаснет во время основной фазы тренировки
  useEffect(() => {
    let lock: any = null;
    const req = async () => {
      try {
        if (phase === 'main' && 'wakeLock' in navigator) {
          // @ts-ignore
          lock = await (navigator as any).wakeLock.request('screen');
        }
      } catch {}
    };
    if (phase === 'main') req();
    const onVis = () => {
      if (document.visibilityState === 'visible' && phase === 'main' && !lock) req();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      try {
        lock?.release?.();
      } catch {}
    };
  }, [phase]);

  const getRestTime = useCallback(
    (ei: number, si?: number): number => {
      const ex = day?.exercises[ei];
      if (!ex) return 90;
      // Явный отдых для упражнения (настраивается в «Зал-фокусе») перекрывает
      // план/пресет, кроме глобального «Свой» таймер из настроек.
      if (timerPreset !== 'custom') {
        const cur = liveSessionRef.current ?? session;
        const shown = swapTargetFor(cur, ex.name)?.to || ex.name;
        const nk = (s: string) =>
          String(s || '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
        const ov = exerciseRestOverrides[nk(shown)] ?? exerciseRestOverrides[nk(ex.name)];
        if (typeof ov === 'number' && Number.isFinite(ov) && ov >= 0) return Math.max(0, Math.round(ov));
      }
      const canonMuscle = normalizeBBMuscle(ex.muscle || ex.muscleGroup || '');
      const isCompound = ['chest', 'back', 'quads', 'hamstrings', 'shoulders', 'legs', 'glutes'].includes(canonMuscle);
      // Режим по умолчанию `plan` берёт restSeconds подхода / restSec упражнения,
      // а без планового отдыха падает в фолбэк 180/90. Явный выбор «Силовой/
      // Изоляция/Пампинг» перекрывает план, `custom` перекрывает всё (см. resolveRestSeconds).
      return resolveRestSeconds({
        preset: timerPreset,
        customRestSec,
        setRestSeconds: si != null ? ex.targetSets?.[si]?.restSeconds : ex.targetSets?.[0]?.restSeconds,
        exerciseRestSec: ex.restSec,
        isCompound,
      });
    },
    [day, timerPreset, customRestSec, exerciseRestOverrides, session],
  );

  const getExerciseRestOverride = useCallback(
    (ei: number): number | undefined => {
      const ex = day?.exercises?.[ei];
      if (!ex) return undefined;
      const cur = liveSessionRef.current ?? session;
      const shown = swapTargetFor(cur, ex.name)?.to || ex.name;
      const nk = (s: string) =>
        String(s || '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();
      const ov = exerciseRestOverrides[nk(shown)] ?? exerciseRestOverrides[nk(ex.name)];
      return typeof ov === 'number' && Number.isFinite(ov) && ov >= 0 ? Math.round(ov) : undefined;
    },
    [day, exerciseRestOverrides, session],
  );

  const setExerciseRestFor = useCallback(
    (ei: number, seconds: number | null) => {
      const ex = day?.exercises?.[ei];
      if (!ex) return;
      const cur = liveSessionRef.current ?? session;
      const shown = swapTargetFor(cur, ex.name)?.to || ex.name;
      const nk = (s: string) =>
        String(s || '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();
      setExerciseRestOverrides((prev) => {
        const next = { ...prev };
        delete next[nk(ex.name)];
        delete next[nk(shown)];
        if (seconds != null && Number.isFinite(Number(seconds)) && Number(seconds) >= 0) {
          next[nk(shown)] = Math.max(0, Math.min(900, Math.round(Number(seconds))));
        }
        return next;
      });
      hapticImpact('light');
      // Следующий старт отдыха (и подпись источника) пересчитается по новому значению.
    },
    [day, session],
  );

  const getSupersetRestTime = useCallback((): number => {
    if (circuitMode) return 0; // no rest between exercises in circuit
    // Практика: внутри пары A1→B1 отдыха нет — только переход к снаряду.
    // 30 с «мини-отдыха» делали суперсет обычным упражнением.
    return 15;
  }, [circuitMode]);

  /**
   * Разрешения → баннер: «уведомления выключены» важнее «сигнал может опоздать».
   * Всё в порядке (или платформа не умеет) — баннера нет.
   */
  const applyRestAlarmStatus = useCallback((st: { permission: string; exact: string }) => {
    // Пользователь скрыл баннер до конца сессии — поздняя проверка его не вернёт.
    if (restAlarmDismissedRef.current) return;
    const next: RestAlarmIssue | null =
      st.permission === 'denied' ? 'denied' : st.permission === 'granted' && st.exact === 'denied' ? 'inexact' : null;
    if (restAlarmIssueRef.current === next) return;
    restAlarmIssueRef.current = next;
    setRestAlarmIssue(next);
  }, []);

  /**
   * Постановка уведомления об отдыхе. `false` от планировщика = разрешение
   * отозвано/не выдано: сигнала не будет, объясняем это баннером.
   */
  const scheduleRestNotification = useCallback((endAt: number) => {
    void scheduleLocalNotificationAt(REST_NOTIFICATION_ID, REST_NOTIFICATION_TITLE, REST_NOTIFICATION_BODY, endAt).then(
      (ok) => {
        // Отказ планировщика = разрешение не выдано/отозвано: сигнала не будет.
        // Вне APK планировщик всегда false — это не «denied», баннер там не нужен.
        // Dismiss пользователя уважаем до конца сессии.
        if (
          ok === false &&
          isCapacitorNative() &&
          !restAlarmDismissedRef.current &&
          restAlarmIssueRef.current !== 'denied'
        ) {
          restAlarmIssueRef.current = 'denied';
          setRestAlarmIssue('denied');
        }
      },
    );
  }, []);

  /** Остановить отдых (пропуск/явный ноль): гасим таймер, уведомление и виджет. */
  const skipRestTimer = useCallback(() => {
    setTimerRunning(false);
    setRestEndAt(0);
    setRestPausedSec(0);
    setRestCountUpStartedAt(0);
    setTimerExIdx(-1);
    timerSetIdxRef.current = -1;
    // Пропущенный отдых не должен «догонять» уведомлением в фоне.
    void cancelLocalNotification(REST_NOTIFICATION_ID);
    // И не должен продолжать тикать на homescreen-таймере.
    void widgetTimerCommand('reset', 0);
  }, []);

  const startRestTimer = useCallback(
    (ei: number, si?: number) => {
      // Режим «Секундомер»: считаем вверх без автозавершения и фонового будильника;
      // отдых завершает сам пользователь кнопкой «Пропустить».
      if (restCountMode === 'stopwatch') {
        const baseRest = getRestTime(ei, si);
        if (!(baseRest > 0)) {
          setRestAddSec(0);
          setRestTotalSec(0);
          skipRestTimer();
          return;
        }
        timerSetIdxRef.current = si ?? -1;
        setTimerExIdx(ei);
        setRestAddSec(0);
        setRestTotalSec(0);
        setRestPausedSec(0);
        setRestEndAt(0);
        setRestCountUpStartedAt(Date.now());
        setTimerRunning(true);
        void cancelLocalNotification(REST_NOTIFICATION_ID);
        return;
      }
      // В режиме суперсета или круга проверяем границы КОНКРЕТНОЙ суперсет-группы (P1-22:
      // 2 пары A1/B1 + A2/B2 не сливаются в один 4-упражненческий гигант-сет).
      if (supersetMode || circuitMode) {
        const isInSuperset = supersetExercises.includes(ei);
        if (isInSuperset && supersetExercises.length > 1) {
          const exs = day?.exercises || [];
          const grp = exs[ei]?.supersetGroup;
          const groupIndices =
            grp != null ? supersetExercises.filter((idx) => exs[idx]?.supersetGroup === grp) : supersetExercises;
          const currentIdx = groupIndices.indexOf(ei);
          const isLastInSuperset = currentIdx < 0 || currentIdx === groupIndices.length - 1;
          if (!isLastInSuperset) {
            setRestAddSec(0);
            const rest = circuitMode ? 0 : getSupersetRestTime();
            if (rest > 0) {
              const endAt = Date.now() + rest * 1000;
              timerSetIdxRef.current = si ?? -1;
              setTimerExIdx(ei);
              setRestTotalSec(rest);
              setRestPausedSec(rest);
              setRestEndAt(endAt);
              setTimerRunning(true);
              // Уведомление об окончании отдыха — в фоне (APK); web/TG — no-op.
              scheduleRestNotification(endAt);
              void widgetTimerCommand('preset', rest);
            } else {
              // Круг без отдыха: явный 0 не должен оставлять прошлый таймер/сигнал.
              setRestTotalSec(0);
              skipRestTimer();
            }
            return;
          }
        }
      }
      const rest = getRestTime(ei, si);
      if (!(rest > 0)) {
        // Явный отдых 0 (restSeconds подхода / restSec упражнения / custom=0):
        // таймер не стартует, уведомление не ставится, история не пишется.
        setRestAddSec(0);
        setRestTotalSec(0);
        skipRestTimer();
        return;
      }
      const endAt = Date.now() + rest * 1000;
      timerSetIdxRef.current = si ?? -1;
      setTimerExIdx(ei);
      setRestAddSec(0);
      setRestTotalSec(rest);
      setRestPausedSec(rest);
      setRestEndAt(endAt);
      setTimerRunning(true);
      // Уведомление об окончании отдыха — в фоне (APK); web/TG — no-op.
      scheduleRestNotification(endAt);
      // Синхронизация виджета таймера на домашнем экране (APK) с отдыхом сессии.
      try {
        void widgetTimerCommand('preset', rest);
      } catch {
        /* web/TG no-op */
      }
    },
    [
      day,
      getRestTime,
      supersetMode,
      circuitMode,
      supersetExercises,
      getSupersetRestTime,
      scheduleRestNotification,
      skipRestTimer,
      restCountMode,
    ],
  );

  /** «±15с» из нижней панели/фокуса/виджета: меняем конец и длительность без тика. */
  const adjustRestBy = useCallback(
    (deltaSec: number) => {
      if (restCountMode === 'stopwatch') return;
      const delta = Math.max(-600, Math.min(600, Math.round(Number(deltaSec) || 0)));
      if (!delta) return;
      hapticImpact('light');
      setRestAddSec((v) => v + delta);
      setRestTotalSec((v) => Math.max(1, v + delta));
      if (timerRunning) {
        const baseEnd = restEndAt > 0 ? restEndAt : Date.now();
        const endAt = Math.max(Date.now(), baseEnd + delta * 1000);
        setRestEndAt(endAt);
        // Продлённый/укороченный отдых должен закончиться тогда же, когда и таймер в приложении.
        scheduleRestNotification(endAt);
        void widgetTimerCommand('preset', Math.max(1, Math.ceil((endAt - Date.now()) / 1000)));
      } else {
        setRestPausedSec((v) => Math.max(0, v + delta));
      }
    },
    [timerRunning, restEndAt, scheduleRestNotification, restCountMode],
  );
  const addRest15 = useCallback(() => adjustRestBy(15), [adjustRestBy]);
  const subRest15 = useCallback(() => adjustRestBy(-15), [adjustRestBy]);

  const startInterExTimer = useCallback((restSec: number = 120) => {
    const total = Math.max(1, Math.round(restSec));
    setInterExTotalSec(total);
    setInterExEndAt(Date.now() + total * 1000);
    setInterExTimerRunning(true);
    // Новый переход отменяет сохранённый остаток старого (иначе resume после
    // паузы вернул бы чужой отсчёт).
    setInterExPausedSec(0);
  }, []);

  const skipInterExTimer = useCallback(() => {
    setInterExTimerRunning(false);
    setInterExEndAt(0);
    setInterExPausedSec(0);
    if (interExTimerRef.current !== null) {
      window.clearTimeout(interExTimerRef.current);
      interExTimerRef.current = null;
    }
  }, []);

  // Superset/circuit mode handlers
  const toggleSupersetMode = useCallback(() => {
    setSupersetMode((prev) => !prev);
    if (circuitMode) setCircuitMode(false);
    if (!supersetMode) setSupersetExercises([]);
  }, [supersetMode, circuitMode]);

  const toggleCircuitMode = useCallback(() => {
    setCircuitMode((prev) => !prev);
    if (supersetMode) setSupersetMode(false);
    if (!circuitMode) setSupersetExercises([]);
  }, [circuitMode, supersetMode]);

  const toggleExerciseInSuperset = useCallback((ei: number) => {
    setSupersetExercises((prev) => {
      if (prev.includes(ei)) return prev.filter((x) => x !== ei);
      return [...prev, ei].sort((a, b) => a - b);
    });
  }, []);

  /**
   * §8.1: план уже знает пары суперсетов. На старте дня включаем режим и
   * отмечаем ВСЕ размеченные упражнения — иначе A1→B1 выполняются как два
   * отдельных упражнения с полным отдыхом, и суперсет остаётся картинкой.
   * Ручной выбор пользователя не перетираем: применяем только при смене дня
   * или явном старте сессии.
   */
  const applyPlanSupersets = useCallback(() => {
    const exs = day?.exercises || [];
    const idx = exs.map((e, i) => (e.supersetGroup != null ? i : -1)).filter((i) => i >= 0);
    if (idx.length >= 2) {
      setSupersetExercises(idx);
      setSupersetMode(true);
      setCircuitMode(false);
    } else {
      // P1-22: при переключении на день без суперсетов сбрасываем прошлый режим суперсета
      setSupersetExercises([]);
      setSupersetMode(false);
    }
  }, [day]);

  useEffect(() => {
    if (!day?.exercises?.length) return;
    const key = `plan-superset:${String((day as any).label || '')}:${day.exercises.length}`;
    if (autoSupersetKeyRef.current === key) return;
    autoSupersetKeyRef.current = key;
    applyPlanSupersets();
  }, [day, applyPlanSupersets]);

  const begin = () => {
    if (!day || !Array.isArray(day.exercises)) return;
    clearUndo();
    setLivePr(null);
    // Старт — последний момент перечитать чек-ин (могли заполнить до входа в плеер).
    setReadinessToday(readCheckin());
    // Новая тренировка начинается с чистого листа: скорость, VBT-пересчёт, MMC,
    // прогресс прошлой сессии и таймеры не переезжают в неё (иначе VBT-панель
    // сразу показывала совет по вчерашним подходам).
    setVel({});
    setVelVideoQuality({});
    setVbtOverride({});
    setMMCVals({});
    setExerciseProgress({});
    setExDone({});
    setRestHistory([]);
    setVideoNote(null);
    setLogError(null);
    setSessionRPE(7);
    setSessionDur(60);
    setSessionNote('');
    durEditedRef.current = false;
    srpeEditedRef.current = false;
    setRestAddSec(0);
    setTimerRunning(false);
    setRestEndAt(0);
    setRestPausedSec(0);
    setRestTotalSec(0);
    setTimerExIdx(-1);
    timerSetIdxRef.current = -1;
    setSessionPaused(false);
    setInterExPausedSec(0);
    void cancelLocalNotification(REST_NOTIFICATION_ID);
    // Лист замены и баннер разрешений не переезжают в новую тренировку.
    setSwapSheet(null);
    restAlarmDismissedRef.current = false;
    restAlarmIssueRef.current = null;
    setRestAlarmIssue(null);
    // Часы здесь НЕ снимаем: `begin()` не архивирует живой черновик, и «Разминка»
    // до старта не должна стирать паузу черновика, который потом продолжится.
    // Новая сессия получит новый sessionId, и эффект перезапишет ключ.
    setWarmupDone({});
    setWarmupTimer(null);
    setCooldownDone({});
    setCoolTimer(null);
    savedRef.current = false;
    // Новый старт сессии — заново применяем разметку суперсетов из плана
    // (пользователь мог выключить режим в прошлый раз).
    autoSupersetKeyRef.current = '';
    applyPlanSupersets();
    // Новая сессия — прошлые раскрытия/свёрнутости не переносим.
    setOpenSet({});
    setEditSet({});
    setDoneMoreOpen(false);
    setWarmupOpen({});
    setCoolOpen({});
    setExOpen({});

    const riskFlags: Record<string, string> = {};
    if (profile.injuries?.length) {
      profile.injuries.forEach((inj) => {
        const m = inj.muscle?.toLowerCase() || '';
        if (m.includes('колен') || m.includes('knee')) riskFlags['knee'] = 'high';
        if (m.includes('плеч') || m.includes('shoulder')) riskFlags['shoulder'] = 'high';
        if (m.includes('спин') || m.includes('поясн') || m.includes('back') || m.includes('lumbar'))
          riskFlags['back'] = 'high';
      });
    }
    const techniqueIssues: string[] = profile.weakPoints?.length
      ? profile.weakPoints
          .map((w) => {
            const wp = String(w).toLowerCase();
            if (wp.includes('back') || wp.includes('поясн') || wp === 'core') return 'rounding_back';
            if (wp.includes('knee') || wp.includes('колен')) return 'knee_valgus';
            if (wp.includes('shoulder') || wp.includes('плеч')) return 'tight_shoulders';
            if (wp.includes('hip') || wp.includes('бёдр') || wp.includes('таз')) return 'tight_hips';
            if (wp.includes('ankle') || wp.includes('голеност')) return 'tight_ankles';
            if (wp.includes('chest') || wp.includes('груд')) return 'tight_chest';
            return '';
          })
          .filter(Boolean)
      : [];
    const warmupInput: WarmupInput = {
      sessionFocus: focus,
      primaryExercises: day.exercises.map((ex) => ex.name),
      primaryWeights: day.exercises.map(
        (ex) =>
          (Array.isArray(ex.targetSets) && ex.targetSets[0]?.weight ? Number(ex.targetSets[0].weight) : null) as any,
      ),
      riskFlags,
      techniqueIssues,
      fatigueLevel: profile.fatigue / 10,
      equipmentAvailable: profile.equipment,
      targetGroups: Array.from(new Set(day.exercises.map((ex) => ex.muscleGroup || '').filter(Boolean))),
      mode: warmupMode,
    };
    setWarmupBlocks(generateWarmup(warmupInput));
    setPhase('warmup');
    setWarmupDone({});
    try {
      localStorage.setItem('he_warmup_mode', warmupMode);
    } catch {}
  };

  const startMain = (): boolean => {
    if (!day || !Array.isArray(day.exercises)) return false;
    setSaveError(null);
    // Фиксируем факт разминки в дневник (he_warmup_diary, одна запись на дату)
    try {
      const total = warmupBlocks.reduce((s, b) => s + b.exercises.length, 0);
      const doneCnt = Object.values(warmupDone).filter(Boolean).length;
      const pct = total > 0 ? doneCnt / total : 0;
      const skipped = skipWarmupReasonRef.current;
      upsertWarmupLog({
        date: localIsoDate(),
        done: skipped ? false : doneCnt > 0,
        quality: skipped ? null : doneCnt > 0 ? (pct >= 0.8 ? 4 : pct >= 0.5 ? 3 : 2) : null,
        totalItems: total,
        doneItems: doneCnt,
        skippedReason: skipped || (doneCnt === 0 ? 'не отметил ни одного пункта' : undefined),
      });
      skipWarmupReasonRef.current = null;
    } catch {
      /* дневник разминки недоступен — не блокируем переход */
    }
    // Новая сессия — чистый ввод; веса прошлой тренировки придут подсказкой (prefill).
    // Виджет мог записать подходы до старта (queued set_add при возврате в приложение), и может
    // быть незавершённая тренировка за сегодня. Подхватываем её: старт «с чистого листа»
    // затёр бы эти подходы автосейвом пустой сессии.
    try {
      const activeSession = loadActiveSession();
      // Только своя сессия: тот же день и тот же состав упражнений. Иначе подходы чужого дня
      // «приклеятся» к индексам текущей программы и попадут не в те упражнения.
      const sameDay = !!activeSession && activeSession.date === localIsoDate();
      // Сверяем по ИМЕНИ (нормализованному), а не по индексу: подход, дописанный виджетом
      // в разминке, лежит в живой копии в порядке/подмножестве плана, и вход в основную часть
      // не должен архивировать его отдельной тренировкой и стартовать с нуля. Регистр и
      // лишние пробелы в имени не делают сессию чужой.
      const dayNames = new Set(day.exercises.map((ex) => normalizeExerciseName(ex.name)).filter((n) => !!n));
      const sessionNames = (activeSession!.exercises || [])
        .map((ex) => normalizeExerciseName(ex.exerciseName))
        .filter((n) => !!n);
      const matched = sessionNames.filter((n) => dayNames.has(n)).length;
      // Хоть одно общее упражнение — это та же тренировка дня: подход, дописанный виджетом
      // по упражнению, которого в плане уже нет (план пересобрался), не должен превращать
      // сессию в «чужую» и рождать вторую запись за день. Упражнения вне плана
      // resumeSavedSession дописывает в конец. Ноль общих — другой день плана: его подходы
      // «приклеились» бы к чужим упражнениям, такую сессию архивируем.
      const samePlan = sameDay && matched > 0;
      if (samePlan && (activeSession!.exercises || []).some((ex) => (ex.sets || []).length > 0)) {
        resumeSavedSession(activeSession!);
        return true;
      }
    } catch {
      /* ignore */
    }
    // Живая сессия, которую не продолжаем: не затираем её автосейвом пустой новой, а
    // сохраняем в историю. Иначе подходы прошлого дня (или другого дня сегодня) исчезали
    // без следа в дневнике.
    // Продолжать старт при провале архива нельзя: автосейв первого подхода новой сессии
    // перезапишет `he_workout_active_v1`, и записанные подходы прошлой тренировки
    // исчезнут и из истории, и из автосейва — без возможности восстановить.
    const stale = loadActiveSession();
    const hadSets = !!stale && (stale.exercises || []).some((ex) => (ex.sets || []).length > 0);
    let archived: WorkoutSession | null = null;
    try {
      archived = archiveActiveSession();
    } catch {
      /* архив бросил — трактуем как провал; ниже решаем по hadSets */
    }
    if (hadSets && !archived) {
      setSaveError(
        'Не удалось сохранить прошлую тренировку в дневник. Новая не начата, чтобы не потерять записанные подходы.',
      );
      return false;
    }
    // Архивированная сессия больше не живая: её день не должен достаться новой.
    if (archived) {
      clearActivePlanDay(archived.sessionId);
      clearSessionClock(archived.sessionId);
    }
    setActual({});
    setDraftsRef.current = {};
    setPrefill({});
    const effectiveWeekNum =
      Number.isFinite(day.weekNumber) && (day.weekNumber as number) > 0 ? (day.weekNumber as number) : weekNumber;
    let s = startSession(focus || day.label, effectiveWeekNum);
    // Точный день плана живой сессии: виджеты читают его по sessionId, а не
    // угадывают по совпадению имён упражнений.
    writeActivePlanDay(s.sessionId, dayIdx, s.date);
    day.exercises.forEach((ex) => {
      // P1-22: разминочные активаторы не логируются в дневник как рабочие подходы
      if (ex.warmupActivator) return;
      const canonMuscle = normalizeBBMuscle(ex.muscle || ex.muscleGroup || '');
      s = addExerciseToSession(s, {
        id: ex.name,
        name: ex.name,
        pattern: canonMuscle || ex.muscleGroup,
        muscleGroup: canonMuscle || ex.muscleGroup,
      });
    });
    setSession(s);
    setPhase('main');
    // Явный старт — живая копия сразу: автосейв без allowEmpty пустой черновик не пишет,
    // и после убийства WebView «Продолжить» не появилось бы (метки startedWithoutSets нет).
    try {
      const planned = day.exercises
        .filter((ex) => !ex.warmupActivator)
        .reduce((n, ex) => n + (Array.isArray(ex.targetSets) ? ex.targetSets.length : 0), 0);
      saveActiveSession(s, planned, { allowEmpty: true });
    } catch {
      /* хранилище недоступно — сессия остаётся в памяти */
    }
    // P1-22: авто-подтягивание весов по последним N сессиям дневника (на PPL/Upper-Lower
    // одно упражнение повторяется раз в 3-7 дней, а не в единственной вчерашней сессии).
    const hydratePrevious = async () => {
      const recentSessions: WorkoutSession[] = [];
      try {
        const localAll = loadSessions();
        if (Array.isArray(localAll) && localAll.length > 0) {
          recentSessions.push(...localAll.slice(-14).reverse());
        }
      } catch {
        /* ignore */
      }
      if (recentSessions.length === 0) {
        try {
          const prevSession = await new StrengthDiary().getLastSession();
          if (prevSession) recentSessions.push(prevSession);
        } catch {
          const fallback = getLastSession();
          if (fallback) recentSessions.push(fallback);
        }
      }
      if (recentSessions.length === 0) {
        setPrefill({});
        return;
      }
      const prevMap: Record<string, { weightKg: number; reps: number; rir: number; tempo?: string }[]> = {};
      for (const prevSession of recentSessions) {
        for (const ex of prevSession.exercises || []) {
          const key = (ex.exerciseName || '').toLowerCase();
          if (!key || prevMap[key] || !Array.isArray(ex.sets) || ex.sets.length === 0) continue;
          prevMap[key] = ex.sets.map((st) => ({
            weightKg: st.weightKg,
            reps: st.reps,
            rir: st.rir,
            tempo: st.actualTempo || st.plannedTempo,
          }));
        }
      }
      const prefilled: Record<string, SessionSetValue> = {};
      day.exercises.forEach((ex, ei) => {
        const prevSets = prevMap[ex.name.toLowerCase()];
        if (prevSets && prevSets.length > 0) {
          ex.targetSets.forEach((t, si) => {
            const prev = prevSets[si] || prevSets[prevSets.length - 1];
            if (prev && prev.weightKg > 0) {
              prefilled[`${ei}_${si}`] = {
                weight: prev.weightKg,
                reps: prev.reps,
                rpe: 0,
                rir: prev.rir,
                tempo: prev.tempo,
              };
            }
          });
        }
      });
      setPrefill(prefilled);
    };
    void hydratePrevious();
    setExDone({});
    setRestHistory([]);
    savedRef.current = false;
    restAlarmDismissedRef.current = false;
    restAlarmIssueRef.current = null;
    setRestAlarmIssue(null);
    // старт таймера сессии
    setSessionClock({ baseSec: 0, runningSince: Date.now() });
    return true;
  };
  // Подписка на событие виджета живёт с узкими deps и иначе звала бы старт из
  // прошлого рендера (старый day/план). Ref всегда указывает на текущую версию.
  const startMainRef = useRef(startMain);
  startMainRef.current = startMain;

  // Тап по живому уведомлению/виджету «Продолжить»: один раз автоматически
  // продолжаем активную сессию (startMain сам подхватит её из localStorage),
  // без промежуточного экрана «Продолжить тренировку».
  React.useEffect(() => {
    let auto = false;
    try {
      auto = sessionStorage.getItem('he:auto-resume-live') === '1';
      if (auto) sessionStorage.removeItem('he:auto-resume-live');
    } catch {
      /* приватный режим */
    }
    if (!auto) return;
    let hasActive = false;
    try {
      hasActive = !!loadActiveSession();
    } catch {
      hasActive = false;
    }
    if (!hasActive) return;
    autoResumePendingRef.current = true;
    const t = window.setTimeout(() => {
      autoResumePendingRef.current = false;
      startMainRef.current();
    }, 0);
    return () => {
      window.clearTimeout(t);
      autoResumePendingRef.current = false;
    };
  }, []);

  const finish = (): boolean => {
    clearUndo();
    setLivePr(null);
    // Длительность фиксируем ДО остановки часов: sRPE/заминка должны получить
    // реальное время сессии, а не зашитые 60 минут.
    const elapsedSecAtFinish = sessionElapsedSec(sessionClock);
    const timerMinutes = Math.max(1, Math.round(elapsedSecAtFinish / 60));
    // Тот же потолок, что у дневника: иначе sRPE получал неограниченные минуты,
    // а запись — 360, и ACWR считался по «нагрузке» из будущего.
    const effectiveSessionDur = Math.max(
      1,
      Math.min(durEditedRef.current ? sessionDur : timerMinutes, MAX_SESSION_DURATION_MIN),
    );
    // Завершение гасит таймеры: иначе отдых/сессия тикают под «Итогом» и время
    // тренировки растёт уже после сохранения.
    // Запоминаем идущий секундомер до остановки: при отказе записи (квота) его
    // нельзя превращать в «паузу 00:00» (restEndAt у секундомера всегда 0).
    const stopwatchRestWasRunning = restCountMode === 'stopwatch' && timerRunning && timerExIdx >= 0;
    // Пауза тренировки, ручная остановка часов и остановленный переход тоже должны пережить
    // отказ записи: finish() снимает паузу и гасит таймеры, а откат обязан вернуть исходное состояние.
    const finishSessionWasPaused = sessionPaused;
    const sessionClockWasRunning = sessionClock.runningSince !== null;
    const interExWasRunning = interExTimerRunning;
    const interExEndAtBeforeFinish = interExEndAt;
    const interExPausedSecBeforeFinish = interExPausedSec;
    try {
      setTimerRunning(false);
      setInterExTimerRunning(false);
      setSessionTimerRunning(false);
      // Завершение снимает паузу: следующий экран не должен показывать баннер/ждать resume.
      setSessionPaused(false);
      setInterExPausedSec(0);
      void cancelLocalNotification(REST_NOTIFICATION_ID);
      void widgetTimerCommand('reset', 0);
      if (interExTimerRef.current !== null) {
        window.clearTimeout(interExTimerRef.current);
        interExTimerRef.current = null;
      }
      if (sessionTimerRef.current !== null) {
        window.clearTimeout(sessionTimerRef.current);
        sessionTimerRef.current = null;
      }
    } catch {
      /* таймеры не критичны для сохранения */
    }
    const sess = liveSessionRef.current ?? session;
    if (!sess || !day || !Array.isArray(day.exercises)) return false;
    // Пустую сессию в дневник не пишем: «Завершить» без единого подхода создавало
    // тренировку на 0 сетов и пустой «Итог» без объяснения.
    if (!sess.exercises.some((ex) => (ex.sets || []).length > 0)) {
      // Только свою запись: в ключ мог лечь черновик другой сессии (вкладка/виджет).
      clearActiveSession(sess.sessionId);
      clearActivePlanDay(sess.sessionId);
      clearSessionClock(sess.sessionId);
      clearRestClock(sess.sessionId);
      clearRestTimerKeyFor(sess.sessionId);
      // Живой сессии больше нет — виджеты не должны висеть «● Идёт».
      pushWorkoutAndTrainingWidgets();
      setDone(null);
      setDonePlan(null);
      savedRef.current = false;
      setPhase('done');
      return false;
    }
    // Длительность берём из часов сессии в любом случае: «стенные» часы включают
    // время паузы ⏸ и завышают нагрузку. Для вчерашней сессии это время с момента
    // продолжения (часы плеера стартовали с 0), а не часы сна.
    const noteText = `${focus} — ${day?.label}${sessionNote.trim() ? ` · ${sessionNote.trim()}` : ''}`;
    // ARM: если live-лог уже сохранил подходы за этот день/план — вливаем их в сессию плеера,
    // чтобы дневник не получил две тренировки; поглощённые live-записи удаляются после сохранения.
    const {
      session: finished,
      saved,
      empty,
    } = track === 'arm'
      ? finishArmSessionWithLiveLog(sess, noteText, effectiveSessionDur, day?.label || '')
      : finishSessionWithSave(sess, noteText, effectiveSessionDur);
    if (empty) {
      // Гонка: подходы исчезли между проверкой и записью. Завершать нечего —
      // это не отказ хранилища: снимаем только свою живую копию, без «ошибки записи».
      clearActiveSession(sess.sessionId);
      clearActivePlanDay(sess.sessionId);
      clearSessionClock(sess.sessionId);
      clearRestClock(sess.sessionId);
      clearRestTimerKeyFor(sess.sessionId);
      try {
        window.dispatchEvent(new Event('he-workout-finished'));
      } catch {
        /* noop */
      }
      try {
        window.setTimeout(() => applyPendingPlanReplaceIfIdle(), 0);
      } catch {
        applyPendingPlanReplaceIfIdle();
      }
      // Живой сессии больше нет — виджеты не должны висеть «● Идёт».
      pushWorkoutAndTrainingWidgets();
      setDone(null);
      setDonePlan(null);
      savedRef.current = false;
      setPhase('done');
      return false;
    }
    if (!saved) {
      // Запись не легла (квота/приватный режим): живая сессия остаётся единственной
      // копией тренировки. Не выдаём «сохранено», не чистим автосейв и не уходим в
      // «Итог» — иначе записанные подходы исчезнут без следа.
      savedRef.current = false;
      // Часы/отдых уже остановлены перед попыткой записи — возвращаем их, иначе
      // после неудачи длительность и sRPE навсегда обрежутся на моменте ошибки.
      if (finishSessionWasPaused) {
        // Тренировка была на паузе: возвращаем паузу и оставляем часы сессии стоять.
        setSessionPaused(true);
      } else if (sessionClockWasRunning) {
        // Часы шли до finish(): возвращаем ход. Если пользователь сам их остановил
        // (runningSince=null при sessionPaused=false) — оставляем стоять.
        setSessionTimerRunning(true);
      }
      if (stopwatchRestWasRunning) {
        setTimerRunning(true);
      } else if (timerExIdx >= 0 && restEndAt > Date.now()) {
        setTimerRunning(true);
        scheduleRestNotification(restEndAt);
        // finish() сбросил homescreen-таймер — возвращаем пресет, иначе виджет
        // показывает ноль, пока отдых в приложении снова тикает.
        try {
          void widgetTimerCommand('preset', Math.max(1, Math.ceil((restEndAt - Date.now()) / 1000)));
        } catch {
          /* web/TG no-op */
        }
      } else if (finishSessionWasPaused && timerExIdx >= 0 && restCountMode !== 'stopwatch' && restPausedSec > 0) {
        // Таймер отдыха стоял на паузе: finish() сбросил homescreen-таймер в reset —
        // возвращаем остаток и снова ставим его на паузу.
        try {
          const pausedSec = Math.max(1, Math.round(restPausedSec));
          void widgetTimerCommand('preset', pausedSec)
            .then(() => widgetTimerCommand('pause', 0))
            .catch(() => {
              /* web/TG no-op */
            });
        } catch {
          /* web/TG no-op */
        }
      }
      if (interExWasRunning && interExEndAtBeforeFinish > Date.now()) {
        setInterExTimerRunning(true);
      } else if (interExPausedSecBeforeFinish > 0) {
        setInterExPausedSec(interExPausedSecBeforeFinish);
      }
      setSaveError('Не удалось сохранить тренировку в дневник. Освободите место на устройстве и попробуйте ещё раз.');
      return false;
    }
    setSaveError(null);
    // Сессия в дневнике — предупреждение автосейва больше не актуально.
    setAutosaveError(null);
    if (timerSoundSettings.vibrate) hapticNotify('success');
    savedRef.current = true;
    try {
      onSaved?.();
    } catch {
      /* ignore */
    }

    const finishRiskFlags: Record<string, string> = {};
    if (profile.injuries?.length) {
      profile.injuries.forEach((inj) => {
        const m = inj.muscle?.toLowerCase() || '';
        if (m.includes('колен') || m.includes('knee')) finishRiskFlags['knee'] = 'high';
        if (m.includes('плеч') || m.includes('shoulder')) finishRiskFlags['shoulder'] = 'high';
      });
    }
    const cooldownInput: CooldownInput = {
      muscleGroupsUsed: Array.from(new Set(day.exercises.map((ex) => ex.muscleGroup))),
      fatigueScore: profile.fatigue / 10,
      riskFlags: finishRiskFlags,
      sessionDuration: Math.max(finished.durationMin || 0, effectiveSessionDur) * 60,
      targetGroups: Array.from(new Set(day.exercises.map((ex) => ex.muscleGroup || '').filter(Boolean))),
    };
    setCooldownBlocks(generateCooldown(cooldownInput));
    setPhase('cooldown');
    setCooldownDone({});
    // Свою живую копию: чужой черновик, легший в ключ за время записи, не трогаем.
    clearActiveSession(sess.sessionId);
    clearActivePlanDay(sess.sessionId);
    clearSessionClock(sess.sessionId);
    clearRestClock(sess.sessionId);
    clearRestTimerKeyFor(sess.sessionId);
    // Отложенный план (смена недели/трека во время сессии) применяем только
    // после снятия живой копии: иначе flush ещё видит сессию с подходами.
    try {
      window.dispatchEvent(new Event('he-workout-finished'));
    } catch {
      /* noop */
    }
    // «Заменить в плане» применяем после возможного flush отложенного плана
    // (SRCBBScreen на he-workout-finished), чтобы замена не была затёрта старым pending.
    try {
      window.setTimeout(() => applyPendingPlanReplaceIfIdle(), 0);
    } catch {
      applyPendingPlanReplaceIfIdle();
    }
    // Тренировка сохранена, живой сессии нет: пушим сразу, иначе виджет
    // «● Идёт»/старые подходы висят до фона или монтирования Dashboard.
    // Fire-and-forget: запись в дневник уже состоялась, UI не блокируем.
    pushWorkoutAndTrainingWidgets();
    // sRPE — измеренная нагрузка: пишем только после явного выбора пользователя.
    // Раньше без тапа уезжало стартовое 7/10, и в ACWR попадала выдуманная нагрузка.
    if (srpeEditedRef.current) {
      try {
        saveSRPESession({
          date: finished.date,
          sRPE: sessionRPE,
          durationMin: Math.max(finished.durationMin || 0, effectiveSessionDur),
        });
      } catch {
        /* ignore */
      }
    }
    // RIR-калибровка: записываем фактические RIR по подходам.
    // Активаторы в план не передаём: их нет в сохранённой сессии.
    try {
      recordSessionRIR(finished, {
        exercises: (baseDay?.exercises || day.exercises)
          .filter((ex) => !ex.warmupActivator)
          .map((ex) => ({ name: ex.name, targetSets: ex.targetSets })),
      });
    } catch {
      /* ignore */
    }
    // MMC-трекинг
    try {
      const mmcEntries = Object.entries(mmcVals).filter(([, v]) => v > 0);
      if (mmcEntries.length > 0) {
        mmcEntries.forEach(([key, val]) => {
          const parts = key.split('_');
          const ei = parseInt(parts[0] || '0');
          const si = parseInt(parts[1] || '0');
          const field = parts[2] || '';
          const exName = day.exercises[ei]?.name || '';
          if (field === 'mmc' || field === 'pump' || field === 'joint' || field === 'energy') {
            recordMMC({
              date: finished.date,
              exerciseId: exName,
              exerciseName: exName,
              setNumber: si,
              mmc: field === 'mmc' ? val : 5,
              pump: field === 'pump' ? val : 5,
              jointDiscomfort: field === 'joint' ? val : 0,
              energy: field === 'energy' ? val : 5,
            });
          }
        });
      }
    } catch {
      /* ignore */
    }
    // План vs факт: сравнение идёт с ПЛАНОМ дня (baseDay), внеплановые подходы/
    // упражнения остаются в факте и не переписывают план.
    setDonePlan(
      (baseDay?.exercises || day.exercises)
        .filter((ex) => !ex.warmupActivator)
        .map((ex) => ({
          name: ex.name,
          sets: (Array.isArray(ex.targetSets) ? ex.targetSets : []).map((t) => ({ weight: t.weight, reps: t.reps })),
        })),
    );
    setDone(finished);
    liveSessionRef.current = null;
    setSession(null);

    // Автообновление кэша прогресса после завершённой сессии
    try {
      const stats = getWorkoutStats();
      cacheSessionStats({
        totalSessions: stats.totalSessions,
        totalVolume: stats.totalVolume,
        totalSets: stats.totalSets,
        totalReps: stats.totalReps,
        prCount: stats.prCount,
        streak: stats.streak,
      });
      const progressItems = finished.exercises
        .map((ex) => {
          const prog = getExerciseProgress(ex.exerciseName, 20);
          if (!prog) return null;
          return {
            exerciseName: prog.exerciseName,
            bestWeight: prog.bestWeight,
            bestReps: prog.bestReps,
            bestE1RM: prog.bestE1RM,
            totalVolume: prog.totalVolume,
            totalSets: prog.totalSets,
            sessions: prog.sessions,
            lastDate: prog.lastDate,
            trend: prog.trend,
            weightDelta: prog.weightDelta,
            e1RMDelta: prog.e1RMDelta,
            cachedAt: Date.now(),
          };
        })
        .filter(Boolean) as CachedProgress[];
      cacheExerciseProgress(progressItems);
    } catch {}
    return true;
  };

  // Подход из виджета пишется в ref синхронно (onWidgetSet), остальные пути — этим эффектом.
  React.useEffect(() => {
    liveSessionRef.current = session;
  }, [session]);
  // Событие из виджета читает finish текущего рендера (session/day не из прошлого).
  finishRef.current = finish;

  const exitSession = (confirmFirst = true) => {
    // Подтверждение, чтобы не потерять незаписанные подходы при случайном тапе.
    // Диалог рисуем сами: window.confirm блокирует WebView и не попадает в тему.
    // «✓ Все подходы записаны» — явное намерение: подтверждения не требует, но
    // сохраняет подходы так же, как подтверждённый выход.
    // Подход из виджета пишется в ref синхронно; state обновится ре-рендером. Тап
    // «Завершить» между ними не должен принять живую копию за пустой черновик и стереть её.
    const liveSess = liveSessionRef.current ?? session;
    const hasLiveSets = !!liveSess && liveSess.exercises.some((e) => (e.sets || []).length > 0);
    if (hasLiveSets && !savedRef.current) {
      if (confirmFirst) setExitConfirm(true);
      else finish();
      return;
    }
    // Выход без сохранения сессии: пауза/уведомление не должны переехать на следующий экран.
    setSessionPaused(false);
    setInterExPausedSec(0);
    void cancelLocalNotification(REST_NOTIFICATION_ID);
    clearSessionClock(liveSess?.sessionId);
    // Фиксируем факт заминки в дневник (he_cooldown_diary, одна запись на дату)
    if (cooldownBlocks.length > 0) {
      try {
        const total = cooldownBlocks.reduce((s, b) => s + b.exercises.length, 0);
        const doneCnt = Object.values(cooldownDone).filter(Boolean).length;
        const pct = total > 0 ? doneCnt / total : 0;
        const skipped = skipCooldownReasonRef.current;
        upsertCooldownLog({
          date: localIsoDate(),
          done: skipped ? false : doneCnt > 0,
          quality: skipped ? null : doneCnt > 0 ? (pct >= 0.8 ? 4 : pct >= 0.5 ? 3 : 2) : null,
          totalItems: total,
          doneItems: doneCnt,
          skippedReason: skipped || (doneCnt === 0 ? 'не отметил ни одного пункта' : undefined),
        });
        skipCooldownReasonRef.current = null;
      } catch {
        /* дневник заминки недоступен — не блокируем выход */
      }
    }
    // Явный старт без подходов пишет живой черновик: если уйти отсюда, не сняв его,
    // виджет навсегда покажет «идёт тренировка», а `startTime` переедет в следующую
    // сессию и превратит её длительность в кламп 360 минут.
    if (liveSess && !hasLiveSets) {
      clearActiveSession(liveSess.sessionId);
      clearActivePlanDay(liveSess.sessionId);
      clearSessionClock(liveSess.sessionId);
      try {
        window.dispatchEvent(new Event('he-workout-finished'));
      } catch {
        /* noop */
      }
      try {
        window.setTimeout(() => applyPendingPlanReplaceIfIdle(), 0);
      } catch {
        applyPendingPlanReplaceIfIdle();
      }
      void import('../../native/widget-sync')
        .then((m) => m.pushWorkoutWidget())
        .catch(() => {
          /* web/TG — виджетов нет */
        });
    }
    clearRestTimerKeyFor(liveSess?.sessionId);
    clearRestClock(liveSess?.sessionId);
    setPhase('done');
  };

  /** Подтверждение в собственном диалоге: сохранить подходы и завершить. */
  const confirmExitAndSave = () => {
    setExitConfirm(false);
    finish();
  };

  /**
   * Убрать карточку «Незавершённая тренировка»: с подходами — в дневник, пустую — снять.
   *
   * Решение принимается по хранилищу, а не по снимку `resumeFrom`: виджет в фазе ready и
   * вторая вкладка пишут подходы в тот же ключ уже после рендера карточки, и снимок
   * «пусто» не должен стирать эти подходы. `false` — запись в дневник не легла.
   */
  /**
   * Копия для отображения карточки: живая из хранилища, если это та же сессия.
   *
   * Виджет в фазе ready и вторая вкладка пишут подходы в ключ, не обновляя наш state:
   * снимок показывал «0 подх.», хотя в дневник уйдёт больше.
   */
  const shownResume = (): ActiveSession | null => {
    if (!resumeFrom) return null;
    const stored = loadActiveSession();
    return stored && stored.sessionId === resumeFrom.sessionId ? stored : resumeFrom;
  };

  const dropResumeDraft = (): boolean => {
    const stored = loadActiveSession();
    // В ключе уже другая сессия (старт из виджета/второй вкладки, пока карточка висела
    // со снимком): архивировать её нельзя — это идущая тренировка, а не та, что на
    // карточке. Показываем карточку по живой копии, ничего не закрывая.
    if (resumeFrom && stored && stored.sessionId !== resumeFrom.sessionId) {
      setResumeFrom(stored);
      return true;
    }
    const hasSets = !!stored && stored.exercises.some((e) => (e.sets || []).length > 0);
    if (!hasSets) {
      // Пустой явный старт архивировать нечего (archiveActiveSession вернул бы null и
      // карточка застряла бы с ложной ошибкой хранилища).
      if (stored) {
        clearActiveSession(stored.sessionId);
        clearActivePlanDay(stored.sessionId);
        clearSessionClock(stored.sessionId);
      }
      setResumeFrom(null);
      return true;
    }
    // Заметка честная: этот путь не стартует новую тренировку (в отличие от автосейва).
    const archived = archiveActiveSession('Незавершённая тренировка: перенесена в дневник');
    if (archived) {
      clearActivePlanDay(archived.sessionId);
      clearSessionClock(archived.sessionId);
      setResumeFrom(null);
      return true;
    }
    // Пока шла запись, копию мог снять виджет/вторая вкладка: это не отказ хранилища.
    if (!loadActiveSession()) {
      setResumeFrom(null);
      return true;
    }
    return false;
  };

  // горячие клавиши для быстрого логирования
  useEffect(() => {
    if (phase !== 'main') return;
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        // Space/Enter записывает подход ОТКРЫТОГО упражнения (если там ещё есть
        // неподтверждённые подходы), иначе первый по дню. Функцию берём из ref:
        // эффект подписан один раз и не должен держать прошлый ввод.
        if (!day || !Array.isArray(day.exercises)) return;
        const order: number[] = [];
        if (currentExIdx >= 0 && currentExIdx < day.exercises.length) order.push(currentExIdx);
        for (let i = 0; i < day.exercises.length; i++) if (i !== currentExIdx) order.push(i);
        for (const ei of order) {
          // Активатор разминки не логируется: хоткей не должен падать в ошибку.
          if (day.exercises[ei]?.warmupActivator) continue;
          const sets = day.exercises[ei]?.targetSets || [];
          for (let si = 0; si < sets.length; si++) {
            if (!loggedSet[keyFor(ei, si)]) {
              logOneRef.current(ei, si);
              return;
            }
          }
        }
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        if (timerRunning) skipRestTimer();
        else if (timerExIdx >= 0)
          startRestTimer(timerExIdx, timerSetIdxRef.current >= 0 ? timerSetIdxRef.current : undefined);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [phase, day, loggedSet, timerRunning, timerExIdx]);

  // Живая сессия: автосейв каждого подхода (переживает закрытие приложения).
  React.useEffect(() => {
    if (phase !== 'main' || !session) return;
    const plannedSets = dayPlannedSets();
    // Пустой черновик автосейв не пишет (движок вернёт false) — это не отказ
    // хранилища, поэтому баннер показываем только когда подходы уже есть.
    const hasSets = session.exercises.some((ex) => (ex.sets || []).length > 0);
    const saved = saveActiveSession(session, plannedSets, { plannedTotalMax: true });
    if (hasSets) {
      if (saved) setAutosaveError(null);
      else if (!saveErrorRef.current) setAutosaveError(AUTOSAVE_FAIL_MESSAGE);
    }
    // Виджеты/пульт в этом же экране перечитывают живое состояние.
    try {
      window.dispatchEvent(new Event('he-workout-live-update'));
    } catch {
      /* noop */
    }
    // Живой прогресс на homescreen-виджет (АПК), троттлинг 5с.
    const now = Date.now();
    if (now - widgetPushRef.current > 5000) {
      widgetPushRef.current = now;
      void import('../../native/widget-sync')
        .then((m) => {
          void m.pushTrainingWidget();
          void m.pushWorkoutWidget();
        })
        .catch(() => {
          /* web/TG — виджетов нет */
        });
    }
  }, [phase, session]);

  // Автосейв таймера отдыха живой сессии (восстановление после сворачивания).
  // Пишем только на ПЕРЕХОДАХ (старт/пауза/завершение/+15/restore), не каждый тик:
  // секунды считаются из restEndAt в момент записи.
  // Резервная копия (`he_workout_rest_clock_v1`) привязана к sessionId: если
  // основной ключ потеряется, «Продолжить» не начнёт отдых с нуля.
  React.useEffect(() => {
    if (phase !== 'main') return;
    const remainingSec = timerRunning
      ? Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000))
      : Math.max(0, restPausedSec);
    try {
      localStorage.setItem(
        'he_workout_rest_timer_v1',
        JSON.stringify({
          // sessionId: старый ключ не должен восстановить отдых ЧУЖОЙ сессии
          // (виджет завершил тренировку, пока плеер был размонтирован).
          sessionId: session?.sessionId || '',
          remainingSec,
          running: timerRunning,
          timerExIdx,
          timerSetIdx: timerSetIdxRef.current,
          totalSec: restTotalSec,
          restAddSec,
          timerMode: restCountMode,
          countUpStartedAt: restCountUpStartedAt,
          savedAt: Date.now(),
        }),
      );
    } catch {
      /* ignore */
    }
    writeRestClock({
      sessionId: session?.sessionId || '',
      endAt: timerRunning ? restEndAt : 0,
      totalSec: restTotalSec,
      pausedSec: timerRunning ? remainingSec : restPausedSec,
      timerExIdx,
      restAddSec,
      running: timerRunning,
      date: session?.date,
      sourceKind: timerPreset === 'plan' ? 'plan' : timerPreset === 'custom' ? 'custom' : 'preset',
      sourceLabel: restSourceLabel,
      timerMode: restCountMode,
      countUpStartedAt: restCountUpStartedAt,
    });
  }, [
    phase,
    session?.sessionId,
    session?.date,
    timerRunning,
    restEndAt,
    restPausedSec,
    restTotalSec,
    timerExIdx,
    restAddSec,
    restSourceLabel,
    restCountMode,
    restCountUpStartedAt,
  ]);

  // Живой снапшот виджета/уведомления: сразу на каждый подход, старт/паузу отдыха,
  // ±15, пропуск и паузу тренировки (нативный Chronometer тикает сам, без пуша раз в секунду).
  React.useEffect(() => {
    if (phase !== 'main' || !session) return;
    try {
      window.dispatchEvent(new Event('he-workout-live-update'));
    } catch {
      /* noop */
    }
    void import('../../native/widget-sync')
      .then((m) => {
        void m.pushWorkoutWidget();
        void m.pushTrainingWidget();
      })
      .catch(() => {
        /* web/TG — виджетов нет */
      });
  }, [phase, session, timerRunning, restEndAt, restPausedSec, restTotalSec, timerExIdx, sessionPaused]);

  // Разрешения на уведомление об отдыхе проверяем на входе в основную часть:
  // отказ = сигнал не придёт в фоне, неточные будильники = сигнал может опоздать.
  // Dismiss пользователя уважаем до конца сессии.
  React.useEffect(() => {
    if (phase !== 'main' || !session || restAlarmDismissedRef.current) return;
    let alive = true;
    void restAlarmStatus()
      .then((st) => {
        if (alive && !restAlarmDismissedRef.current) applyRestAlarmStatus(st);
      })
      .catch(() => {
        /* статус недоступен — молчим, это не ошибка тренировки */
      });
    return () => {
      alive = false;
    };
  }, [phase, session?.sessionId, applyRestAlarmStatus]);

  // Завершение/сброс — живой сессии нет, пульт показывает последнюю тренировку.
  React.useEffect(() => {
    try {
      window.dispatchEvent(new Event('he-workout-live-update'));
    } catch {
      /* noop */
    }
  }, [phase]);

  const toggleWarmup = (blockIdx: number, exIdx: number) => {
    const id = `w_${blockIdx}_${exIdx}`;
    const next = !warmupDone[id];
    setWarmupDone((prev) => ({ ...prev, [id]: next }));
    // Отметили пункт вручную — его таймер больше не нужен: иначе после снятия
    // галочки просроченный ItemCountdownTimer сразу снова поставит «выполнено».
    if (next) setWarmupTimer((prev) => (prev && prev.i === blockIdx && prev.j === exIdx ? null : prev));
  };

  const toggleCooldown = (blockIdx: number, exIdx: number) => {
    const id = `c_${blockIdx}_${exIdx}`;
    const next = !cooldownDone[id];
    setCooldownDone((prev) => ({ ...prev, [id]: next }));
    if (next) setCoolTimer((prev) => (prev && prev.i === blockIdx && prev.j === exIdx ? null : prev));
  };

  const keyFor = (ei: number, si: number) => `${ei}_${si}`;

  // Какое упражнение идёт сейчас: первое, где остались незаписанные подходы.
  // Активатор разминки не рабочая строка: он не открывает редактор и не ловит
  // автоскролл (его подходы в сессию не пишутся).
  const currentExIdx = useMemo(() => {
    if (!day || !Array.isArray(day.exercises)) return -1;
    return day.exercises.findIndex(
      (ex, ei) => !ex.warmupActivator && (ex.targetSets || []).some((_, si) => !loggedSet[`${ei}_${si}`]),
    );
  }, [day, loggedSet]);

  // Записанные подходы для фокус-режима: ключ «индекс упражнения дня + номер подхода».
  const focusLoggedSets = useMemo(() => {
    const out: Record<string, FocusLoggedSet> = {};
    if (!session || !day || !Array.isArray(day.exercises)) return out;
    session.exercises.forEach((sex, sIdx) => {
      const ei = dayIdxForSessionIdx(sIdx, session);
      if (ei < 0) return;
      (sex.sets || []).forEach((st, i) => {
        const rawNum = Number(st.setNumber);
        const num = Number.isFinite(rawNum) && rawNum > 0 ? rawNum : i + 1;
        out[`${ei}_${num - 1}`] = {
          weight: st.weightKg,
          reps: st.reps,
          rir: st.rir,
          rpe: st.rpe,
          rirMissing: st.rirMissing === true,
          ...(st.setType ? { setType: st.setType } : {}),
          ...(st.side ? { side: st.side } : {}),
          ...(st.techniqueScore != null ? { techniqueScore: st.techniqueScore } : {}),
          ...(st.notes ? { notes: st.notes } : {}),
          ...(st.holdSec != null ? { holdSec: st.holdSec } : {}),
          ...(st.velocityMs != null ? { velocityMs: st.velocityMs } : {}),
        };
      });
    });
    return out;
  }, [session, day]);

  // В зале, закрыв последний подход упражнения, экран сам едет к следующему:
  // иначе оно остаётся ниже сгиба и его приходится искать прокруткой.
  const exHeadRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const prevExIdxRef = useRef<number>(-1);
  useEffect(() => {
    if (phase !== 'main' || currentExIdx < 0) {
      prevExIdxRef.current = currentExIdx;
      return;
    }
    const from = prevExIdxRef.current;
    prevExIdxRef.current = currentExIdx;
    // Вход в «Основную» и ручное раскрытие — не повод дёргать экран.
    if (from < 0 || from === currentExIdx) return;
    try {
      exHeadRefs.current[currentExIdx]?.scrollIntoView?.({ block: 'start', behavior: 'smooth' as ScrollBehavior });
    } catch {
      /* jsdom/SSR */
    }
  }, [currentExIdx, phase]);

  // Поздний фокус: если строка виджета пришла, когда плеер уже в основной части,
  // App/Dashboard шлют `he-workout-focus-exercise` — повторяем чтение ключа.
  const [focusTick, setFocusTick] = React.useState(0);
  React.useEffect(() => {
    const onFocus = () => setFocusTick((v) => v + 1);
    window.addEventListener('he-workout-focus-exercise', onFocus);
    return () => window.removeEventListener('he-workout-focus-exercise', onFocus);
  }, []);
  // Нативный виджет перед открытием плеера кладёт в sessionStorage имя упражнения,
  // по строке которого тапнули. В основной части раскрываем его редактор и едем
  // к шапке: иначе тап по второй строке открывал тренировку на первом упражнении.
  useEffect(() => {
    if (phase !== 'main') return;
    let focusName: string | null = null;
    try {
      focusName = sessionStorage.getItem('he:focus-exercise');
    } catch {
      return; // приватный режим/нет sessionStorage
    }
    if (!focusName) return;
    // Ключ одноразовый: даже если упражнения в плане уже нет, он не должен
    // открывать чужой редактор при следующем входе в основную часть.
    try {
      sessionStorage.removeItem('he:focus-exercise');
    } catch {
      /* ключ всё равно недоступен */
    }
    const want = normalizeExerciseName(focusName);
    const exs = day?.exercises;
    if (!want || !Array.isArray(exs)) return;
    // Строка виджета после замены несёт имя замены — находим её и по `swaps.to`,
    // иначе тап по строке не раскрывал упражнение.
    const idx = exs.findIndex((ex) => {
      if (normalizeExerciseName(ex.name) === want) return true;
      const to = swapTargetFor(session, ex.name)?.to;
      return !!to && normalizeExerciseName(to) === want;
    });
    if (idx < 0) return;
    setExOpen((prev) => ({ ...prev, [idx]: true }));
    requestAnimationFrame(() => {
      try {
        exHeadRefs.current[idx]?.scrollIntoView?.({ block: 'start', behavior: 'smooth' as ScrollBehavior });
      } catch {
        /* jsdom/SSR */
      }
    });
  }, [phase, day, focusTick]);

  // Сколько подходов дня уже записано — для явного «всё закрыто, к заминке».
  // Активаторы разминки в total не входят: это не рабочие подходы.
  const mainProgress = useMemo(() => {
    if (!day || !Array.isArray(day.exercises)) return { totalSets: 0, doneSets: 0 };
    let totalSets = 0;
    day.exercises.forEach((ex) => {
      if (ex.warmupActivator) return;
      totalSets += (ex.targetSets || []).length;
    });
    // Считаем ВСЕ записанные подходы сессии, включая подходы под плановым именем
    // после split-замены: иначе шапка показывала 0/3, пока виджет и дневник — 2.
    const doneSets = Math.max(0, Math.min(totalSets, Number(session?.totalSets) || 0));
    return { totalSets, doneSets };
  }, [day, session]);

  /**
   * Сколько подходов уже записано у строки (по фактическому имени замены).
   * Внеплановое упражнение в прогресс дня не входит — 0.
   */
  const rowLoggedSets = (ex: PlayerExercise): number => {
    const i = sessionIdxForName(session, shownExerciseName(ex));
    return i >= 0 ? (session!.exercises[i].sets || []).length : 0;
  };

  /**
   * «Свой вес» для строки: у замены флаг плана недействителен — иначе
   * подтягивания→тяга блока разрешали бы 0 кг, а жим→брусья запрещали.
   */
  const effectiveBodyweight = (ex: PlayerExercise, plannedWeight: number): boolean => {
    const shown = shownExerciseName(ex);
    if (shown !== ex.name) return isBodyweightExercise({ name: shown });
    return planIsBodyweight(ex, plannedWeight);
  };

  /**
   * Записать подход. `ov` — значения, которые ещё не успели попасть в state
   * (быстрый ввод, пульт): без него чтение `vals` вернёт прошлый рендер.
   */
  const logOne = (
    ei: number,
    si: number,
    ov?: {
      weight: number;
      reps: number;
      rpe?: number;
      rir?: number;
      tempo?: string;
      techniqueScore?: number;
      notes?: string;
      setType?: WorkoutSetType;
      side?: WorkoutSetSide;
    },
  ): boolean => {
    if (!session || !day || !Array.isArray(day.exercises)) return false;
    hapticImpact('light');
    const ex = day.exercises[ei];
    if (!ex) return false;
    const prevSessionBefore = liveSessionRef.current ?? session;
    const prevActualBefore = actual;
    // Упражнение дня → упражнение живой сессии. Активатор разминки (-1) не
    // логируется: его подходы не входят в рабочий объём.
    const sIdx = sessionIdxForDay(ei);
    if (sIdx < 0) {
      setLogError({ key: keyFor(ei, si), msg: 'Разминка не входит в рабочие подходы' });
      return false;
    }
    // Замена упражнения в живой сессии: подсказка/«свой вес» — по фактическому имени,
    // иначе на гантельный жим подтягивалась история штанги (и наоборот).
    const shownName = shownExerciseName(ex, ei);
    const ts = Array.isArray(ex.targetSets) ? ex.targetSets[si] : null;
    const t = ts || {
      weight: weightFor(ex) || 60,
      reps: repsFor(ex) || 10,
      rir: rirFor(ex) ?? 2,
      tempo: undefined as string | undefined,
      // План может задавать холд (G9): в fallback его нет — читаем как «не задан».
      holdSec: undefined as number | undefined,
    };
    const plannedTempo = tempoText(t.tempo);
    const drafts = setDraftsRef.current[keyFor(ei, si)];
    const draft = ov ? undefined : drafts;
    const draftRpe = !!drafts && Object.prototype.hasOwnProperty.call(drafts, 'rpe');
    const draftRir = !!drafts && Object.prototype.hasOwnProperty.call(drafts, 'rir');
    const draftVelocity = !!drafts && Object.prototype.hasOwnProperty.call(drafts, 'velocity');
    const a0Raw = ov
      ? { weight: ov.weight, reps: ov.reps, rpe: ov.rpe ?? 0, rir: ov.rir, tempo: ov.tempo }
      : vals[keyFor(ei, si)] || { weight: vbtOverride[keyFor(ei, si)] ?? t.weight, reps: t.reps, rpe: 0 };
    // Черновик числового поля (набран, но blur ещё не случился) — не теряем ввод:
    // хоткей Space/Enter и тап «OK» пишут ровно то, что видно в поле.
    const a0 =
      draft && (draft.weight != null || draft.reps != null)
        ? {
            ...a0Raw,
            ...(draft.weight != null ? { weight: draft.weight } : {}),
            ...(draft.reps != null ? { reps: draft.reps } : {}),
          }
        : a0Raw;
    // Цель AMRAP не имеет численного плана: 0 — не «ноль повторов», а маркер
    // «сделай максимум». Лог без фактических повторов не пишем (без выдуманных чисел).
    if (isAmrapTarget(t) && !(Number(a0.reps) > 0)) {
      setLogError({ key: keyFor(ei, si), msg: 'AMRAP: укажите фактические повторы подхода' });
      return false;
    }
    // RPE пишем только измеренный: явно введённый или пересчитанный из ВВЕДЁННОГО RIR.
    // За ввод считаем `actual` (или явный override), а не `vals`: там лежит ещё и
    // подсказка из прошлой тренировки, и плановый RIR — прескрипция, а не факт.
    const enteredRaw = ov ? { rpe: ov.rpe ?? 0, rir: ov.rir } : actual[keyFor(ei, si)];
    // RIR/RPE, набранные до blur, живут в черновике: «OK»/Space обязан записать
    // ровно видимое значение. Явная очистка (`null`) — это «нет данных», не ноль.
    const entered =
      !ov && drafts && (draftRpe || draftRir)
        ? {
            rpe: draftRpe ? (drafts.rpe ?? 0) : Number(enteredRaw?.rpe) || 0,
            rir: draftRir ? (drafts.rir ?? undefined) : enteredRaw?.rir,
            rirMissing: draftRir
              ? drafts.rir == null
              : (enteredRaw as SessionSetValue | undefined)?.rirMissing === true,
          }
        : enteredRaw;
    const enteredRpe = Number(entered?.rpe) || 0;
    const enteredRir = typeof entered?.rir === 'number' ? entered.rir : undefined;
    // 0 без метки значит «до отказа», поэтому «не вводили» — отдельный флаг; при
    // введённом только RPE RIR выводится из него (10 − RPE), а не пишется нулём.
    const enteredRirKnown =
      enteredRir != null &&
      enteredRir >= 0 &&
      enteredRir <= 10 &&
      (entered as SessionSetValue | undefined)?.rirMissing !== true;
    const measuredRir =
      enteredRirKnown && enteredRir != null ? enteredRir : enteredRpe > 0 ? Math.max(0, 10 - enteredRpe) : 0;
    const rirMissing = !enteredRirKnown && enteredRpe <= 0;
    const measuredRpe =
      enteredRpe > 0 ? enteredRpe : enteredRirKnown && enteredRir != null ? Math.max(0, 10 - enteredRir) : 0;
    // Техника: правка веса/повторов не должна стирать оценку, поставленную
    // виджетом/в предыдущей записи. Явный выбор в редакторе (3..5; undefined — снято)
    // главнее; иначе переносим оценку из уже записанного подхода с тем же номером.
    const enteredVal = ov ? undefined : actual[keyFor(ei, si)];
    const techTouched = enteredVal != null && Object.prototype.hasOwnProperty.call(enteredVal, 'techniqueScore');
    const enteredTech = Number(enteredVal?.techniqueScore);
    const existingSet = (session.exercises[sIdx]?.sets || []).find((st) => Number(st.setNumber) === si + 1);
    const existingTech = Number(existingSet?.techniqueScore);
    // Тип подхода/сторона: явный override (виджет/голос) → actual (чипы фокуса) →
    // уже записанный подход → план; неизвестное = обычный рабочий.
    const ovHasSetType = !!ov && Object.prototype.hasOwnProperty.call(ov, 'setType');
    const chosenSetType: WorkoutSetType =
      normalizeWorkoutSetType(
        ovHasSetType ? ov?.setType : (enteredVal?.setType ?? (existingSet as any)?.setType ?? (ts as any)?.setType),
      ) || 'work';
    const chosenSide: WorkoutSetSide | undefined =
      normalizeWorkoutSetSide(
        ov && Object.prototype.hasOwnProperty.call(ov, 'side')
          ? ov?.side
          : (enteredVal?.side ?? (existingSet as any)?.side ?? (ts as any)?.side),
      ) || undefined;
    // Явный techniqueScore в override: 3..5 — поставить, 0 — снять. Иначе тап
    // «снять оценку» на уже записанном сете не смог бы стереть старую оценку.
    const ovTechProvided = !!ov && Object.prototype.hasOwnProperty.call(ov, 'techniqueScore');
    const ovTechValue = Number(ov?.techniqueScore);
    const techniqueScore = ovTechProvided
      ? Number.isFinite(ovTechValue) && ovTechValue >= 3 && ovTechValue <= 5
        ? ovTechValue
        : undefined
      : ov?.techniqueScore != null
        ? ov.techniqueScore
        : techTouched
          ? Number.isFinite(enteredTech) && enteredTech >= 3 && enteredTech <= 5
            ? enteredTech
            : undefined
          : Number.isFinite(existingTech) && existingTech >= 3 && existingTech <= 5
            ? existingTech
            : undefined;
    // В `actual` не наследуем плановый/прошлый RIR: иначе повторное «✓» прочитало бы
    // прескрипцию как измерение и записало RPE, которого пользователь не вводил.
    // Заметка: набранное в поле (черновик) главнее; затем `actual`; последний
    // фолбэк — заметка уже записанного сета с тем же номером (правка веса не
    // должна стирать заметку, пришедшую с виджета).
    const draftNote =
      drafts && Object.prototype.hasOwnProperty.call(drafts, 'notes') ? (drafts.notes ?? '') : undefined;
    const ovNote = ov && Object.prototype.hasOwnProperty.call(ov, 'notes') ? (ov.notes ?? '') : undefined;
    const actualNote = typeof enteredVal?.notes === 'string' ? enteredVal.notes : undefined;
    const notes = String(ovNote ?? draftNote ?? actualNote ?? existingSet?.notes ?? '').slice(0, 200);
    // G9: секунды удержания. Приоритет — набранное в поле (черновик), затем уже
    // записанный подход, затем прескрипция плана: правка веса не теряет холд,
    // а «⚡ Быстро» пишет плановый.
    const draftHold = !!drafts && Object.prototype.hasOwnProperty.call(drafts, 'holdSec');
    const actualHasHold = !!enteredVal && Object.prototype.hasOwnProperty.call(enteredVal, 'holdSec');
    const holdSec = draftHold
      ? normalizeHoldSec(drafts!.holdSec)
      : actualHasHold
        ? normalizeHoldSec(enteredVal!.holdSec)
        : normalizeHoldSec(existingSet?.holdSec ?? t.holdSec);
    const a = {
      weight: a0.weight,
      reps: a0.reps,
      rpe: measuredRpe,
      rir: enteredRir,
      tempo: a0.tempo,
      techniqueScore,
      notes,
      // Явное `null` = «холда не было»: очистка поля не должна возвращать прескрипцию плана.
      holdSec: holdSec ?? null,
      setType: chosenSetType,
      side: chosenSide,
    };
    const previousBestWeight = getCachedProgressForExercise(shownName)?.bestWeight || undefined;
    // Повторное «✓» по тому же сету = ПРАВКА подхода, а не второй подход:
    // сначала убираем прежнюю запись с этим setNumber, потом пишем новую.
    // (logSet всегда append — без этого двойной тап удваивал подход и объём.)
    const alreadyLogged = !!loggedSet[keyFor(ei, si)];
    const base = alreadyLogged ? withoutSetNumber(session, sIdx, si + 1) : session;
    const res = logSet(
      base,
      sIdx,
      {
        setNumber: si + 1,
        // Правка подхода с виджета не должна терять queueId: иначе kill до
        // applied-ids/ack задвоил бы уже исправленный подход при повторном drain.
        queueId: existingSet?.queueId,
        sourceTs: existingSet?.sourceTs,
        weightKg: a.weight,
        bodyweight: effectiveBodyweight(ex, t.weight) && !(Number(a.weight) > 0),
        reps: a.reps,
        rpe: measuredRpe,
        rir: measuredRir,
        rirMissing,
        // VBT-факт: скорость штанги этого подхода (м/с) — пишется в дневник,
        // чтобы отчёты «план vs факт» считали потерю скорости ПО ФАКТУ. Набранное
        // до blur значение берём из черновика (иначе OK писал прошлый замер).
        velocityMs: draftVelocity ? (drafts!.velocity ?? undefined) : vel[keyFor(ei, si)],
        // G9: изометрия — секунды удержания пишутся в дневник вместе с подходом.
        holdSec,
        notes,
        techniqueScore,
        plannedWeight: t.weight,
        plannedReps: t.reps,
        plannedRir: t.rir,
        plannedTempo,
        actualTempo: a.tempo?.trim() || undefined,
        setType: chosenSetType,
        side: chosenSide,
      },
      previousBestWeight,
    );
    // Валидация движка (вес 0, вес/повторы сверх лимитов) больше не глотается:
    // иначе подход выглядел записанным, а в сессию не попадал.
    if (!res.success) {
      setLogError({ key: keyFor(ei, si), msg: res.reason || 'Подход не записан' });
      return false;
    }
    delete setDraftsRef.current[keyFor(ei, si)];
    setLogError(null);
    // Undo последнего записанного подхода (снекбар на 6.5 с): снимок состояния
    // до записи, чтобы «Отменить» вернул и сессию, и введённые поля.
    try {
      showUndo({
        prevSession: prevSessionBefore,
        prevActual: prevActualBefore,
        label: `Записано: ${withUnit(a.weight, units)} × ${a.reps}${plannedTempo ? '' : ''}`,
      });
    } catch {
      /* undo не критичен */
    }
    // Live-PR: сравниваем с лучшим e1RM из истории и текущей сессии (без разминки).
    try {
      const prevCached = getCachedProgressForExercise(shownName)?.bestE1RM || 0;
      const prevSessBest = (prevSessionBefore.exercises?.[sIdx]?.sets || [])
        .filter((st) => normalizeWorkoutSetType((st as any).setType) !== 'warmup')
        .reduce(
          (mx, st) => Math.max(mx, Math.round((Number(st.weightKg) || 0) * (1 + (Number(st.reps) || 0) / 30))),
          0,
        );
      const baseline = Math.max(prevCached, prevSessBest);
      const newE1 = Math.round((Number(a.weight) || 0) * (1 + (Number(a.reps) || 0) / 30));
      if (
        chosenSetType !== 'warmup' &&
        Number(a.weight) > 0 &&
        Number(a.reps) > 0 &&
        baseline > 0 &&
        newE1 > baseline
      ) {
        setLivePr({
          exerciseName: shownName,
          weight: Number(a.weight),
          reps: Number(a.reps),
          e1rm: newE1,
          prevE1rm: baseline,
        });
      }
    } catch {
      /* PR-баннер не критичен */
    }
    // Подход записали — тренировка продолжается: пауза не должна оставлять
    // часы стоящими, пока в зале реально идёт работа.
    if (sessionPaused) {
      setSessionPaused(false);
      setSessionTimerRunning(true);
    }
    setSession(res.session);
    setActual((prev) => ({ ...prev, [keyFor(ei, si)]: a }));
    // Правка сохранена — подход снова сворачивается в одну строку.
    setEditSet((p) => {
      if (!p[keyFor(ei, si)]) return p;
      const n = { ...p };
      delete n[keyFor(ei, si)];
      return n;
    });
    // обновляем прогресс упражнения (только для ПЕРВОЙ записи сета)
    if (!alreadyLogged) {
      setExerciseProgress((prev) => {
        const total = ex.targetSets.length;
        const completed = Object.keys(prev).filter((k) => k.startsWith(`${ei}_`) && prev[k]).length;
        return { ...prev, [String(ei)]: { completed: Math.min(completed + 1, total), total } };
      });
    }
    // авто-старт таймера отдыха после подхода (отдых берём у ЭТОГО подхода)
    if (autoStartRest) {
      startRestTimer(ei, si);
    }
    return true;
  };

  // logOne объявлен ниже обработчика хоткеев — держим актуальную версию в ref.
  logOneRef.current = logOne;

  /** Черновик необязательного поля (RIR/RPE/скорость/холд) — только ref, без setState. */
  const setOptionalDraft = (k: string, field: 'rpe' | 'rir' | 'velocity' | 'holdSec', value: number | null) => {
    const d = setDraftsRef.current[k] || {};
    d[field] = value;
    setDraftsRef.current[k] = d;
  };

  /** Черновик заметки к подходу — только ref, без setState родителя. */
  const setNoteDraft = (k: string, value: string) => {
    const d = setDraftsRef.current[k] || {};
    d.notes = String(value ?? '').slice(0, 200);
    setDraftsRef.current[k] = d;
  };

  /**
   * Удалить записанный подход из живой сессии.
   *
   * `logSet` append-only, поэтому удаление — это сборка сессии без сета с этим
   * setNumber (`withoutSetNumber`) и немедленная запись: иначе следующий автосейв
   * вернул бы удалённый подход из state. Знаменатель плана не уменьшаем —
   * `plannedSetsTotal` остаётся планом дня, а не «сколько осталось».
   */
  const deleteSet = (ei: number, si: number) => {
    const cur = liveSessionRef.current ?? session;
    if (!cur || !day || !Array.isArray(day.exercises)) return;
    const sIdx = sessionIdxForDay(ei, cur);
    // Активатор/внеплановое — удалять нечего: в сессии этой строки нет.
    if (sIdx < 0) return;
    const k = keyFor(ei, si);
    hapticImpact('medium');
    const next = withoutSetNumber(cur, sIdx, si + 1);
    const dayPlanned = dayPlannedSets();
    let persisted = true;
    try {
      // allowEmpty: удалили последний подход — живая копия обязана остаться без него,
      // а не хранить удалённый сет до ближайшего автосейва.
      persisted = saveActiveSession(next, dayPlanned, { plannedTotalMax: true, allowEmpty: true });
    } catch {
      persisted = false;
    }
    liveSessionRef.current = next;
    // Удаление не должно ждать 5-секундного троттлинга: виджет не имеет права
    // показывать удалённый подход/объём до следующего синка.
    widgetPushRef.current = 0;
    setSession(next);
    setActual((prev) => {
      if (!(k in prev)) return prev;
      const n = { ...prev };
      delete n[k];
      return n;
    });
    delete setDraftsRef.current[k];
    setEditSet((prev) => {
      if (!prev[k]) return prev;
      const n = { ...prev };
      delete n[k];
      return n;
    });
    setOpenSet((prev) => {
      if (!prev[k]) return prev;
      const n = { ...prev };
      delete n[k];
      return n;
    });
    // Отказ прошлой записи этого сета больше не актуален.
    setLogError((prev) => (prev?.key === k ? null : prev));
    // Упражнение снова не «закрыто»: удалённый подход можно записать заново.
    setExDone((prev) => {
      if (!(String(ei) in prev)) return prev;
      const n = { ...prev };
      delete n[String(ei)];
      return n;
    });
    const hasSets = next.exercises.some((ex) => (ex.sets || []).length > 0);
    if (hasSets) {
      if (persisted) setAutosaveError(null);
      else if (!saveErrorRef.current) setAutosaveError(AUTOSAVE_FAIL_MESSAGE);
    }
  };

  /**
   * Плановое (исходное) упражнение дня: `name` — ключ `from` в `session.swaps`,
   * группа/паттерн — из плана (по ним «Вернуть исходное» восстанавливает запись).
   */
  const planSwapOriginal = (ex: PlayerExercise) => ({
    name: ex.name,
    muscleGroup: ex.muscleGroup,
    pattern: ex.muscle || ex.muscleGroup,
    id: ex.name,
  });

  /** Записать изменённую живую сессию тем же путём, что «Отменить подход». */
  const commitLiveSession = (next: WorkoutSession) => {
    const dayPlanned = dayPlannedSets();
    let persisted = true;
    try {
      // allowEmpty: замену можно сделать до первого подхода — живая копия обязана остаться.
      persisted = saveActiveSession(next, dayPlanned, { plannedTotalMax: true, allowEmpty: true });
    } catch {
      persisted = false;
    }
    liveSessionRef.current = next;
    // Не ждём 5-секундного троттлинга: виджет не должен показывать старое имя упражнения.
    widgetPushRef.current = 0;
    setSession(next);
    if (persisted) setAutosaveError(null);
    else if (!saveErrorRef.current) setAutosaveError(AUTOSAVE_FAIL_MESSAGE);
  };

  /**
   * Взять замену в любой момент. Если подходы уже записаны, старые остаются
   * отдельной записью под плановым именем, а замена добавляется с нулём подходов
   * (см. `swapSessionExercise`): e1RM/PR/объём не переатрибутируются.
   */
  // ── Гибкий зал / фокус: обработчики для FocusSessionView ─────────────────
  const patchFocusSet = (ei: number, si: number, patch: Partial<SessionSetValue>) => {
    const k = keyFor(ei, si);
    const t = day?.exercises?.[ei]?.targetSets?.[si];
    setActual((prev) => {
      const prevVal = prev[k];
      const pre = prefill[k];
      // logOne читает `vals[k]` как полный объект, если он есть; поэтому при первом
      // касании поля материализуем вес/повторы из плана/подсказки, но НЕ тащим
      // прошлый RIR/RPE в фактическое измерение (иначе прошлый RIR станет «фактом»).
      const base: SessionSetValue = {
        ...(prevVal ?? {}),
        weight: Number(prevVal?.weight ?? pre?.weight ?? t?.weight ?? 0),
        reps: Math.max(1, Number(prevVal?.reps ?? pre?.reps ?? t?.reps ?? 1)),
        rpe: Number(prevVal?.rpe ?? 0) || 0,
        tempo: prevVal?.tempo ?? pre?.tempo,
        techniqueScore: prevVal?.techniqueScore,
        notes: prevVal?.notes ?? pre?.notes ?? '',
        holdSec: prevVal?.holdSec,
      };
      const nextVal: SessionSetValue = { ...base, ...patch };
      if (
        patch &&
        Object.prototype.hasOwnProperty.call(patch, 'rpe') &&
        !Object.prototype.hasOwnProperty.call(patch, 'rir')
      ) {
        nextVal.rir = undefined;
        nextVal.rirMissing = true;
      }
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'rir')) {
        if (patch.rir == null) {
          nextVal.rir = undefined;
          nextVal.rirMissing = true;
        } else {
          nextVal.rirMissing = false;
        }
      }
      return { ...prev, [k]: nextVal };
    });
  };

  const updateLoggedSetMeta = (ei: number, si: number, patch: { setType?: WorkoutSetType; side?: WorkoutSetSide }) => {
    const cur = liveSessionRef.current ?? session;
    if (!cur || !day || !Array.isArray(day.exercises)) return;
    const sIdx = sessionIdxForDay(ei, cur);
    if (sIdx < 0) return;
    const next = updateSetFields(cur, sIdx, si + 1, patch);
    hapticImpact('light');
    commitLiveSession(next);
  };

  const addExtraSet = (ei: number, duplicateLast = false) => {
    const cur = liveSessionRef.current ?? session;
    const ex = day?.exercises?.[ei];
    if (!cur || !ex || ex.warmupActivator) return;
    const sIdx = sessionIdxForDay(ei, cur);
    if (sIdx < 0) return;
    const sets = [...(cur.exercises[sIdx]?.sets || [])].sort((a, b) => Number(a.setNumber) - Number(b.setNumber));
    const lastSet = sets.length ? sets[sets.length - 1] : null;
    const targets = ex.targetSets || [];
    const lastTarget = targets.length ? targets[targets.length - 1] : null;
    const weight = Math.max(
      0,
      Math.round(
        (duplicateLast && lastSet
          ? Number(lastSet.weightKg) || 0
          : Number(lastTarget?.weight ?? lastSet?.weightKg ?? 0) || 0) * 10,
      ) / 10,
    );
    const reps = Math.max(
      1,
      Math.round(
        duplicateLast && lastSet ? Number(lastSet.reps) || 1 : Number(lastTarget?.reps ?? lastSet?.reps ?? 10) || 10,
      ),
    );
    const rir = lastSet
      ? lastSet.rirMissing
        ? 2
        : Math.max(0, Math.min(10, Math.round(Number(lastSet.rir) || 0)))
      : lastTarget?.rir != null
        ? Math.max(0, Math.min(10, Math.round(Number(lastTarget.rir))))
        : 2;
    const shownName = shownNameIn(cur, ex);
    const extraTargets = cur.liveEdits?.extraSets?.[shownName] || cur.liveEdits?.extraSets?.[ex.name] || [];
    const totalPlanned = targets.length + extraTargets.length;
    // Если у упражнения ещё есть незаписанные плановые/добавленные подходы — просто
    // ведём к ним; «＋ Подход» добавляет именно НОВЫЙ подход сверх текущего списка.
    const newTarget: LiveExtraSetTarget = {
      weight,
      reps,
      rir,
      restSeconds: lastTarget?.restSeconds ?? ex.restSec,
      setType: duplicateLast && lastSet?.setType ? (lastSet.setType as WorkoutSetType) : 'work',
      ...(duplicateLast && lastSet?.side ? { side: lastSet.side as WorkoutSetSide } : {}),
    };
    const nextEdits = addExtraSetTarget(cur.liveEdits, shownName, newTarget);
    hapticImpact('light');
    // Виджет/уведомление должны увидеть новый подход сразу.
    commitLiveSession({ ...cur, liveEdits: nextEdits });
    // Если у упражнения уже были все подходы записаны, фокус-вью покажет новый
    // незаписанный подход (applyLiveEditsToDay добавит цель).
    void totalPlanned;
  };

  const addExtraExercise = (input: FocusAddExerciseInput): boolean => {
    const cur = liveSessionRef.current ?? session;
    if (!cur || !input?.name) return false;
    const name = String(input.name).trim().slice(0, 60);
    if (!name) return false;
    const exists =
      (day?.exercises || []).some((e) => normalizeExerciseName(e.name) === normalizeExerciseName(name)) ||
      (cur.exercises || []).some((e) => normalizeExerciseName(e.exerciseName) === normalizeExerciseName(name));
    if (exists) return false;
    let next = addExerciseToSession(cur, {
      id: name,
      name,
      pattern: input.pattern || input.muscleGroup || '',
      muscleGroup: input.muscleGroup || '',
    });
    let edits = appendExtraExerciseMeta(cur.liveEdits, {
      name,
      muscleGroup: input.muscleGroup || '',
      pattern: input.pattern || input.muscleGroup || '',
    });
    const setsCount = Math.max(1, Math.min(20, Math.round(Number(input.sets) || 1)));
    const targets: LiveExtraSetTarget[] = Array.from({ length: setsCount }, () => ({
      weight: Math.max(0, Number(input.weight) || 0),
      reps: Math.max(1, Math.round(Number(input.reps) || 1)),
      rir: Math.max(0, Math.min(10, Math.round(Number(input.rir) || 0))),
      setType: 'work',
    }));
    edits = { ...edits, extraSets: { ...(edits.extraSets || {}), [name]: targets } };
    next = { ...next, liveEdits: edits };
    hapticImpact('medium');
    commitLiveSession(next);
    return true;
  };

  const reorderExercise = (ei: number, dir: -1 | 1) => {
    const cur = liveSessionRef.current ?? session;
    if (!cur || !day || !Array.isArray(day.exercises)) return;
    const ex = day.exercises[ei];
    if (!ex || ex.warmupActivator) return;
    const nonActPositions = day.exercises.map((e, i) => (!e.warmupActivator ? i : -1)).filter((i) => i >= 0);
    const pos = nonActPositions.indexOf(ei);
    const targetPos = pos + dir;
    if (pos < 0 || targetPos < 0 || targetPos >= nonActPositions.length) return;
    const swapWith = nonActPositions[targetPos];
    const orderNames = day.exercises.map((e) => shownNameIn(cur, e));
    [orderNames[ei], orderNames[swapWith]] = [orderNames[swapWith], orderNames[ei]];
    hapticImpact('light');
    commitLiveSession({ ...cur, liveEdits: { ...(cur.liveEdits || {}), order: orderNames } });
  };

  const undoLastAction = () => {
    if (!undoInfo) return;
    const { prevSession, prevActual } = undoInfo;
    commitLiveSession(prevSession);
    setActual(prevActual);
    setEditSet({});
    setOpenSet({});
    setLogError(null);
    if (timerSoundSettings.vibrate) hapticImpact('light');
    clearUndo();
  };

  /**
   * Взять замену в любой момент. Если подходы уже записаны, старые остаются
   * отдельной записью под плановым именем, а замена добавляется с нулём подходов
   * (см. `swapSessionExercise`): e1RM/PR/объём не переатрибутируются.
   */
  const applyExerciseSwap = (ei: number, pick: ExerciseSwapPick) => {
    const ex = day?.exercises?.[ei];
    const cur = liveSessionRef.current ?? session;
    if (!ex || !cur) return;
    const currentName = swapTargetFor(cur, ex.name)?.to || ex.name;
    const sIdx = sessionIdxForName(cur, currentName);
    if (sIdx < 0) return;
    // Уже есть ДРУГОЕ упражнение с таким именем: два плановых ряда на одно
    // движение ломают восстановление (подходы «приклеятся» к первому).
    const dupIdx = sessionIdxForName(cur, pick.name);
    if (dupIdx >= 0 && dupIdx !== sIdx) return;
    hapticImpact('medium');
    commitLiveSession(
      swapSessionExercise(cur, sIdx, planSwapOriginal(ex), {
        id: pick.id,
        name: pick.name,
        muscleGroup: pick.muscleGroup,
        pattern: pick.muscleGroup,
      }),
    );
    setSwapSheet(null);
  };

  /** Вернуть исходное ДО первого подхода: записанные подходы не переименовываем. */
  const revertExerciseSwap = (ei: number) => {
    const ex = day?.exercises?.[ei];
    const cur = liveSessionRef.current ?? session;
    if (!ex || !cur) return;
    const currentName = swapTargetFor(cur, ex.name)?.to || ex.name;
    const sIdx = sessionIdxForName(cur, currentName);
    if (sIdx < 0) return;
    if ((cur.exercises[sIdx].sets || []).length > 0) return;
    hapticImpact('medium');
    commitLiveSession(revertSessionExercise(cur, sIdx, planSwapOriginal(ex)));
    setSwapSheet(null);
  };

  /** Продолжить автосохранённую тренировку: восстанавливаем подходы и таймер. */
  const resumeSavedSession = (providedSaved: WorkoutSession) => {
    if (!Array.isArray(days) || days.length === 0) return; // Минуты/RPE — про завершение ЭТОЙ сессии: иначе после «Новой тренировки»
    // в Итоге следующее продолжение записывало вчерашние 60 мин и чужую оценку.
    setSessionRPE(7);
    setSessionDur(60);
    durEditedRef.current = false;
    srpeEditedRef.current = false;
    // Реле he-workout-widget-set принимается только в phase === 'main': в фазе ready
    // виджет пишет подход в localStorage сам. Снимок resumeFrom поэтому может быть
    // старее живой копии — перечитываем ключ, иначе пересборка ниже затрёт подход.
    let saved = providedSaved;
    try {
      const live = loadActiveSession();
      if (live && live.sessionId === saved.sessionId) {
        saved = live;
        // Карточка «Продолжить» могла показывать старый счёт подходов.
        setResumeFrom((prev) => (prev && prev.sessionId === live.sessionId ? live : prev));
      }
    } catch {
      /* ключ недоступен — работаем с переданным снимком */
    }
    // День продолжения — из записи САМОЙ сессии, а не из текущего выбора/расчёта:
    // сессию могли начать с виджета на другом дне, и открытие вкладки «Тренировки»
    // не должно переписывать её день и собирать против чужого плана.
    const storedDay = (() => {
      try {
        return readActivePlanDay(saved.sessionId);
      } catch {
        return null;
      }
    })();
    const resumeDayIdx =
      storedDay && storedDay.date === saved.date && storedDay.dayIndex >= 0 && storedDay.dayIndex < days.length
        ? storedDay.dayIndex
        : dayIdx;
    const planDay = days[resumeDayIdx] ?? day;
    if (!planDay || !Array.isArray(planDay.exercises)) return;
    if (resumeDayIdx !== dayIdx) setDayIdx(resumeDayIdx);
    restAlarmDismissedRef.current = false;
    restAlarmIssueRef.current = null;
    setRestAlarmIssue(null);
    // Подходы привязываем ПО ИМЕНИ упражнения, а не по индексу: автосейв мог быть сделан
    // в другой день или в другую версию плана, и тогда подход «приклеивался» к чужому
    // упражнению по совпадению номера.
    const byName = new Map<string, WorkoutSession['exercises'][number]>();
    (saved.exercises || []).forEach((ex) => {
      const key = normalizeExerciseName(ex.exerciseName || '');
      if (key && !byName.has(key)) byName.set(key, ex);
    });
    // Сессию пересобираем в порядке текущего дня: движок пишет подход по индексу
    // упражнения СЕССИИ (не дня). Активаторы разминки пропускаем — startMain их
    // тоже не добавляет, поэтому порядок «продолжить» и «начать» всегда совпадает.
    // Замена упражнения живёт в сессии (`saved.swaps`), а не в плане: день собираем
    // сразу по имени замены, иначе подходы заменённого движения «приклеились» бы
    // к плановому упражнению с нулём подходов и потеряли свой индекс.
    const dayExerciseName = (dex: PlayerExercise) => swapTargetFor(saved, dex.name)?.to || dex.name;
    let rebuiltSession = startSession(saved.focus || focus || planDay.label, saved.weekNumber ?? weekNumber);
    /** Индекс упражнения в пересобранной сессии по фактическому имени; -1 — нет. */
    const rebuiltIdxForName = (name: string): number => {
      const key = normalizeExerciseName(name);
      if (!key) return -1;
      return rebuiltSession.exercises.findIndex((e) => normalizeExerciseName(e.exerciseName) === key);
    };
    planDay.exercises.forEach((ex) => {
      if (ex.warmupActivator) return;
      const name = dayExerciseName(ex);
      const savedEx = byName.get(normalizeExerciseName(name));
      rebuiltSession = addExerciseToSession(rebuiltSession, {
        id: savedEx?.exerciseId || name,
        name,
        pattern: savedEx?.pattern || ex.muscleGroup,
        muscleGroup: savedEx?.muscleGroup || ex.muscleGroup,
      });
    });
    const rebuilt: Record<string, SessionSetValue> = {};
    const progress: Record<string, { completed: number; total: number }> = {};
    /**
     * Подход из автосейва → пересобранная сессия: `sIdx` — упражнение СЕССИИ
     * (движок пишет по нему), `keyIdx` — упражнение дня (ключи `actual`).
     */
    const applySavedSet = (
      sIdx: number,
      keyIdx: number,
      st: WorkoutSession['exercises'][number]['sets'][number],
      i: number,
    ) => {
      const sn = Number(st.setNumber);
      const si = Number.isFinite(sn) && sn > 0 ? sn - 1 : i;
      // Ключ — по setNumber, а не по индексу массива: иначе после правки сета
      // (withoutSetNumber → порядок меняется) значения попадают к чужому подходу.
      const res = logSet(rebuiltSession, sIdx, {
        setNumber: si + 1,
        queueId: st.queueId,
        sourceTs: st.sourceTs,
        weightKg: st.weightKg,
        reps: st.reps,
        rpe: st.rpe,
        rir: st.rir,
        rirMissing: st.rirMissing === true,
        notes: st.notes || '',
        techniqueScore: st.techniqueScore,
        plannedWeight: st.plannedWeight,
        plannedReps: st.plannedReps,
        plannedRir: st.plannedRir,
        plannedTempo: st.plannedTempo,
        actualTempo: st.actualTempo,
        velocityMs: st.velocityMs,
        holdSec: st.holdSec,
        pause: st.pause,
        bodyweight: st.bodyweight,
        setType: st.setType,
        side: st.side,
        parentSetNumber: st.parentSetNumber,
      });
      if (!res.success) return;
      rebuiltSession = res.session;
      rebuilt[keyFor(keyIdx, si)] = {
        weight: st.weightKg,
        reps: st.reps,
        rpe: st.rpe,
        rir: st.rir,
        tempo: st.actualTempo || st.plannedTempo,
        rirMissing: st.rirMissing === true,
        techniqueScore: st.techniqueScore,
        notes: st.notes || '',
        ...(normalizeHoldSec(st.holdSec) != null ? { holdSec: normalizeHoldSec(st.holdSec) } : {}),
        ...(st.setType ? { setType: st.setType } : {}),
        ...(st.side ? { side: st.side } : {}),
      };
    };
    planDay.exercises.forEach((dex, ei) => {
      // Активатор в сессию не входит: ни подходов, ни прогресса у него нет.
      if (dex.warmupActivator) return;
      const name = dayExerciseName(dex);
      const sIdx = rebuiltIdxForName(name);
      if (sIdx < 0) return;
      const source = byName.get(normalizeExerciseName(name));
      const sets = (source?.sets || []).slice().sort((a, b) => Number(a.setNumber) - Number(b.setNumber));
      sets.forEach((st, i) => applySavedSet(sIdx, ei, st, i));
      const planned = dex.targetSets?.length ?? sets.length;
      progress[String(ei)] = { completed: Math.min(sets.length, planned), total: planned };
    });
    // Упражнений, которых в плане дня больше нет, не теряем: их подходы уже записаны,
    // а автосейв ниже перезапишет живую сессию. Дописываем их в конец сессии — в интерфейсе
    // текущего дня их нет, но в дневник они попадут. Активатор старой сессии не воскрешаем.
    const dayNames = new Set(
      planDay.exercises
        .filter((dex) => !dex.warmupActivator)
        .map((dex) => normalizeExerciseName(dayExerciseName(dex)))
        .filter((n) => !!n),
    );
    // Внеплановые упражнения (гибкий зал) могли быть добавлены без подходов:
    // восстанавливаем их из liveEdits до применения сохранённых подходов.
    (saved.liveEdits?.extraExercises || []).forEach((meta) => {
      const name = String(meta?.name || '').trim();
      if (!name || rebuiltIdxForName(name) >= 0) return;
      rebuiltSession = addExerciseToSession(rebuiltSession, {
        id: name,
        name,
        pattern: meta.pattern || meta.muscleGroup || '',
        muscleGroup: meta.muscleGroup || '',
      });
    });
    (saved.exercises || []).forEach((ex) => {
      const key = normalizeExerciseName(ex.exerciseName || '');
      const sets = (ex.sets || []).slice().sort((a, b) => Number(a.setNumber) - Number(b.setNumber));
      if (!key || dayNames.has(key)) return;
      let ei = rebuiltIdxForName(ex.exerciseName);
      if (ei < 0) {
        if (sets.length === 0) return;
        ei = rebuiltSession.exercises.length;
        rebuiltSession = addExerciseToSession(rebuiltSession, {
          id: ex.exerciseId || ex.exerciseName,
          name: ex.exerciseName,
          pattern: ex.pattern,
          muscleGroup: ex.muscleGroup,
        });
      }
      if (sets.length > 0) sets.forEach((st, i) => applySavedSet(ei, ei, st, i));
    });
    // Идентичность сессии — из автосейва: иначе продолжение вчерашней тренировки
    // получало новый sessionId и дублировало запись в дневнике.
    rebuiltSession = {
      ...rebuiltSession,
      sessionId: saved.sessionId,
      date: saved.date,
      startTime: saved.startTime,
      focus: saved.focus || rebuiltSession.focus,
      // Замены — часть живой сессии: без них после перезапуска чип и «Вернуть исходное»
      // исчезли бы, а виджет снова показал бы плановую строку.
      ...(Array.isArray(saved.swaps) && saved.swaps.length > 0 ? { swaps: saved.swaps } : {}),
      ...(saved.liveEdits ? { liveEdits: saved.liveEdits } : {}),
    };
    setActual(rebuilt);
    setDraftsRef.current = {};
    setExerciseProgress(progress);
    setExDone({});
    setRestHistory([]);
    setWarmupDone({});
    savedRef.current = false;
    // Честное продолжение: таймер сессии на входе — время, прошедшее с startTime,
    // но только для СЕГОДНЯШНЕЙ сессии. Вчерашняя иначе «начисляла» часы сна
    // (14 часов в дневнике и в sRPE-нагрузке): её таймер стартует с 0.
    let resumeBaseSec = 0;
    try {
      const sameDayStart = String(saved.date || '') === localIsoDate();
      const parts = String(saved.startTime || '')
        .split(':')
        .map(Number);
      if (sameDayStart && parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), parts[0], parts[1], 0, 0).getTime();
        const elapsed = Math.max(0, Math.min(86400, Math.round((now.getTime() - start) / 1000)));
        if (elapsed > 0) resumeBaseSec = elapsed;
      }
    } catch {
      /* startTime — сырая строка, не фатально */
    }
    // Сохранённые часы важнее wall-clock: пауза не должна стать тренировкой.
    // Ключ уже привязан к sessionId, а ночной простой отсекает сам
    // `elapsedFromSessionClock` (отрезок с прошлого дня не начисляется), поэтому
    // вчерашний черновик восстанавливает накопленный `baseSec`, а не 0.
    const storedClock = readSessionClock(rebuiltSession.sessionId);
    if (storedClock) {
      setSessionPaused(storedClock.paused);
      if (storedClock.paused) {
        setSessionClock({ baseSec: storedClock.baseSec, runningSince: null });
      } else if (storedClock.runningSince != null) {
        setSessionClock({
          baseSec: elapsedFromSessionClock(storedClock),
          runningSince: Date.now(),
        });
      } else {
        // `runningSince:null, paused:false` — пользователь сам остановил часы.
        // При перезапуске они остаются стоять, а не начинают тикать заново.
        setSessionClock({ baseSec: storedClock.baseSec, runningSince: null });
      }
    } else {
      setSessionPaused(false);
      setSessionClock({ baseSec: resumeBaseSec, runningSince: Date.now() });
    }
    // Продолжение фиксирует день, на котором плеер реально работает: виджет
    // сопоставит его с этой же сессией по sessionId.
    writeActivePlanDay(rebuiltSession.sessionId, resumeDayIdx, rebuiltSession.date);
    setSession(rebuiltSession);
    setResumeFrom(null);
    // Отдых переживает kill WebView. Основной ключ важнее резервного: старый
    // `he_workout_rest_timer_v1` мог потеряться при очистке storage — тогда
    // остаток берём из `he_workout_rest_clock_v1` (привязан к sessionId).
    let restRestored = false;
    try {
      // Обратная совместимость: старый формат {remainingSec,running,timerExIdx,restAddSec,savedAt}.
      // sessionId обязателен для новых записей; старую запись без него принимаем только
      // если она записана ПОСЛЕ старта этой сессии (иначе это отдых завершённой/чужой).
      const raw = localStorage.getItem('he_workout_rest_timer_v1');
      if (raw) {
        const t = JSON.parse(raw);
        const legacyOk = (() => {
          if (!t || typeof t.remainingSec !== 'number') return false;
          if (t.sessionId) return t.sessionId === saved.sessionId;
          const savedAt = Number(t.savedAt) || 0;
          if (!savedAt || Date.now() - savedAt > 6 * 60 * 60_000) return false;
          const startMs = (() => {
            const [y, m, d] = String(saved.date || '')
              .split('-')
              .map(Number);
            const [hh, mm] = String(saved.startTime || '')
              .split(':')
              .map(Number);
            if (![y, m, d, hh, mm].every((n) => Number.isFinite(n))) return 0;
            return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
          })();
          // Ключ, записанный до старта сессии, принадлежит прошлой тренировке.
          return startMs > 0 && savedAt >= startMs - 60_000;
        })();
        if (legacyOk) {
          // Остаток честный: пока приложение было убито, отдых шёл. Без savedAt
          // (старый формат) считаем, что время не прошло.
          const storedRemaining = Math.max(0, t.remainingSec);
          const savedAt = Number(t.savedAt) || 0;
          const elapsedSec = t.running && savedAt > 0 ? Math.max(0, (Date.now() - savedAt) / 1000) : 0;
          const remaining = t.running ? Math.max(0, storedRemaining - elapsedSec) : storedRemaining;
          // Полная длительность — для прогресс-бара и истории отдыха; в старом
          // формате её нет, поэтому берём остаток (бар начнётся с 0, но цифры честные).
          const storedTotal = Number(t.totalSec);
          setRestTotalSec(
            Number.isFinite(storedTotal) && storedTotal > 0 ? storedTotal : Math.max(1, Math.round(storedRemaining)),
          );
          setRestPausedSec(Math.round(remaining));
          setRestAddSec(typeof t.restAddSec === 'number' ? t.restAddSec : 0);
          setTimerExIdx(typeof t.timerExIdx === 'number' ? t.timerExIdx : -1);
          timerSetIdxRef.current = typeof t.timerSetIdx === 'number' ? t.timerSetIdx : -1;
          const legacyStopwatch = t.timerMode === 'stopwatch';
          if (legacyStopwatch) setRestCountMode('stopwatch');
          else if (t.timerMode === 'timer') setRestCountMode('timer');
          if (legacyStopwatch) {
            // Секундомер: total всегда 0 (прогресс-бара нет), на паузе остаток —
            // прошедшие секунды, в т.ч. валидный 0 в первую секунду.
            setRestTotalSec(0);
            setRestEndAt(0);
            setRestCountUpStartedAt(Number(t.countUpStartedAt) > 0 ? Number(t.countUpStartedAt) : Date.now());
            if (t.running) {
              setRestPausedSec(0);
              setTimerRunning(true);
              void cancelLocalNotification(REST_NOTIFICATION_ID);
            } else {
              setRestPausedSec(Math.max(0, Math.round(remaining)));
              setTimerRunning(false);
            }
          } else if (t.running && remaining > 0) {
            const endAt = Date.now() + remaining * 1000;
            setRestEndAt(endAt);
            setTimerRunning(true);
            // Приложение убили посреди отдыха: 8801 сняли на finish/pause и не
            // вернули. Без перестановки отдых закончится молча.
            void scheduleLocalNotificationAt(
              REST_NOTIFICATION_ID,
              'Отдых закончен',
              'Пора к следующему подходу',
              endAt,
            );
          } else {
            setRestEndAt(0);
            setTimerRunning(false);
          }
          restRestored = true;
        }
      }
    } catch {
      /* битый основной ключ — берём резервный */
    }
    if (!restRestored) {
      const rc = readRestClock(rebuiltSession.sessionId);
      const rcStopwatch = !!rc && rc.timerMode === 'stopwatch' && rc.timerExIdx >= 0;
      if (rc && rcStopwatch) {
        const started =
          Number(rc.countUpStartedAt) > 0 ? Number(rc.countUpStartedAt) : rc.savedAt > 0 ? rc.savedAt : Date.now();
        const elapsed = rc.running
          ? Math.max(0, Math.floor((Date.now() - started) / 1000))
          : Math.max(0, Math.round(rc.pausedSec));
        setRestCountMode('stopwatch');
        setRestTotalSec(0);
        setRestEndAt(0);
        setRestPausedSec(rc.running ? 0 : elapsed);
        setRestCountUpStartedAt(started);
        setTimerExIdx(rc.timerExIdx);
        timerSetIdxRef.current = -1;
        setRestAddSec(0);
        setTimerRunning(rc.running);
        if (rc.running) void cancelLocalNotification(REST_NOTIFICATION_ID);
      } else if (rc?.running && rc.endAt > 0) {
        const remaining = restRemainingFromClock(rc);
        if (remaining > 0) {
          const endAt = Date.now() + remaining * 1000;
          setRestPausedSec(remaining);
          setRestEndAt(endAt);
          setRestTotalSec(rc.totalSec || remaining);
          setTimerExIdx(rc.timerExIdx);
          timerSetIdxRef.current = -1;
          setRestAddSec(rc.restAddSec);
          setTimerRunning(true);
          // Сигнал 8801 сняли на pause/finish до kill — ставим заново.
          void scheduleLocalNotificationAt(
            REST_NOTIFICATION_ID,
            REST_NOTIFICATION_TITLE,
            REST_NOTIFICATION_BODY,
            endAt,
          );
        }
      } else if (rc && (rc.pausedSec > 0 || rc.totalSec > 0)) {
        // Отдых стоял на паузе: возвращаем остаток, а не запускаем отсчёт.
        setRestPausedSec(rc.pausedSec);
        setRestTotalSec(rc.totalSec || rc.pausedSec);
        setTimerExIdx(rc.timerExIdx);
        timerSetIdxRef.current = -1;
        setRestAddSec(rc.restAddSec);
        setRestEndAt(0);
        setTimerRunning(false);
      }
    }
    // План дня мог измениться: знаменатель прогресса берём от ТЕКУЩЕГО дня, иначе
    // 12/12 показывалось как 12/20 по старому плану. Право на max остаётся у автосейвов
    // виджета — здесь его нет осознанно.
    try {
      saveActiveSession(rebuiltSession, dayPlannedSets());
    } catch {
      /* автосейв не критичен */
    }
    setPhase('main');
  };

  // ── Быстрый сет из дока/виджета («+ Сет» без прокрутки к подходу) ──
  // Записать первый незаписанный рабочий подход; false — свободных нет или
  // движок отказал (лимит веса/нулевой вес).
  const logNextUnlogged = React.useCallback((): boolean => {
    if (!day || !Array.isArray(day.exercises)) return false;
    for (let ei = 0; ei < day.exercises.length; ei++) {
      // Активатор разминки в рабочие подходы не пишется — «+ Сет» идёт дальше.
      if (day.exercises[ei].warmupActivator) continue;
      for (let si = 0; si < day.exercises[ei].targetSets.length; si++) {
        if (!loggedSet[keyFor(ei, si)]) {
          return logOne(ei, si);
        }
      }
    }
    return false;
  }, [day, loggedSet, logOne]);

  React.useEffect(() => {
    const onQuickSet = (ev?: Event) => {
      // Тап «+ Сет» с виджета кладёт намерение в sessionStorage (см.
      // widget-quick-set): событие-будильник забирает его, чтобы отложенный
      // эффект ниже не записал второй подход. Внутренний пульт флаг не ставит.
      consumePendingQuickSet();
      if (!day || !Array.isArray(day.exercises)) return;
      if (phase !== 'main') {
        // «＋ Сет» с нативного виджета может прийти в фазу ready (сессия ещё не
        // начата) — раньше запрос молча терялся. Стартуем основную часть и
        // доводим подход, когда сессия появится.
        if (phase === 'ready' && pendingQuickRef.current === undefined) {
          pendingQuickRef.current = ev ?? null;
          // Старт не удался (архив/квота): не логируем этот подход в следующую сессию.
          if (startMain() === false) pendingQuickRef.current = undefined;
        }
        return;
      }
      // Пульту отвечаем только при реальной записи: отказ движка (лимит веса,
      // нулевой вес) раньше считался успехом и виджет показывал фантомный сет.
      const ok = logNextUnlogged();
      (ev as CustomEvent | undefined)?.detail?.handled?.(ok);
    };
    window.addEventListener('he-workout-quick-set', onQuickSet as EventListener);
    return () => window.removeEventListener('he-workout-quick-set', onQuickSet as EventListener);
  }, [phase, day, loggedSet, logNextUnlogged]);

  // «Готово»/закрытие карточки: плеер не размонтируется (прячется display:none),
  // поэтому итог прошлой тренировки надо сбросить самим — иначе следующее
  // открытие показывало старый отчёт вместо кнопки старта.
  React.useEffect(() => {
    const onClose = () => {
      clearUndo();
      setLivePr(null);
      setPhase('ready');
      setDone(null);
      setDonePlan(null);
      setSession(null);
      pendingQuickRef.current = undefined;
      setActual({});
      setDraftsRef.current = {};
      setPrefill({});
      setVel({});
      setVelVideoQuality({});
      setVbtOverride({});
      setMMCVals({});
      setExerciseProgress({});
      setExDone({});
      setRestHistory([]);
      setVideoNote(null);
      setLogError(null);
      setWarmupDone({});
      setCooldownDone({});
      setWarmupTimer(null);
      setCoolTimer(null);
      setSessionRPE(7);
      setSessionDur(60);
      setSessionNote('');
      durEditedRef.current = false;
      srpeEditedRef.current = false;
      setTimerRunning(false);
      setRestEndAt(0);
      setRestPausedSec(0);
      setRestTotalSec(0);
      setTimerExIdx(-1);
      timerSetIdxRef.current = -1;
      setRestAddSec(0);
      setSessionTimerRunning(false);
      setSessionClock({ baseSec: 0, runningSince: null });
      setSessionPaused(false);
      setInterExPausedSec(0);
      void cancelLocalNotification(REST_NOTIFICATION_ID);
      // Только часы своей сессии: виджет мог завершить её и уже снял их, а чужие
      // (вторая вкладка) трогать нельзя.
      clearSessionClock(liveSessionRef.current?.sessionId);
      clearRestClock(liveSessionRef.current?.sessionId);
      setRestAlarmIssue(null);
      restAlarmDismissedRef.current = false;
      restAlarmIssueRef.current = null;
      setSwapSheet(null);
      savedRef.current = false;
      try {
        setResumeFrom(loadResumeDraft());
      } catch {
        setResumeFrom(null);
      }
    };
    window.addEventListener('he-workout-close', onClose);
    return () => window.removeEventListener('he-workout-close', onClose);
  }, []);

  // Живая копия меняется мимо нашего state (виджет в фазе ready, вторая вкладка):
  // карточка «Незавершённая» обновляется сразу, а не после следующего тапа.
  React.useEffect(() => {
    if (phase !== 'ready') return;
    const sync = () => {
      try {
        setResumeFrom(loadResumeDraft());
      } catch {
        /* хранилище недоступно — оставляем снимок */
      }
    };
    window.addEventListener('he-active-session-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('he-active-session-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, [phase]);

  // Отложенный «+ Сет» (пришёл до старта сессии): записываем первый
  // незаписанный подход, как только сессия реально появилась, и только тогда
  // подтверждаем пульту, что запрос обработан.
  React.useEffect(() => {
    if (phase !== 'main' || !session || pendingQuickRef.current === undefined) return;
    const ev = pendingQuickRef.current;
    pendingQuickRef.current = undefined;
    if (!day || !Array.isArray(day.exercises)) return;
    const ok = logNextUnlogged();
    (ev as CustomEvent | undefined)?.detail?.handled?.(ok);
  }, [phase, session, day, loggedSet, logNextUnlogged]);

  // «+ Сет» с виджета «Тренировка» на холодном старте: событие-будильник через
  // 700 мс прилетает до подписки и теряется, поэтому намерение лежит в
  // sessionStorage (widget-quick-set) и потребляется здесь, когда плеер реально
  // смонтирован и фаза известна. В ready — стартуем основную часть и доводим
  // подход через pendingQuickRef; в main — пишем сразу.
  React.useEffect(() => {
    if (phase !== 'ready' && phase !== 'main') return;
    if (!day || !Array.isArray(day.exercises)) return;
    if (!consumePendingQuickSet()) return;
    if (phase === 'ready') {
      if (pendingQuickRef.current === undefined) {
        pendingQuickRef.current = null;
        // Живую сессию уже подхватит авто-продолжение (he:auto-resume-live):
        // второй startMain() архивировал бы только что стартовавшую сессию.
        if (!autoResumePendingRef.current && startMainRef.current() === false) {
          pendingQuickRef.current = undefined;
        }
      }
      return;
    }
    logNextUnlogged();
  }, [phase, day, loggedSet, logNextUnlogged]);

  // Подход из нативного виджета, пока плеер открыт: виджет не пишет в хранилище сам,
  // а просит плеер записать подход — иначе следующий автосейв плеера сотрёт его.
  React.useEffect(() => {
    const onWidgetSet = (ev: Event) => {
      const d = (ev as CustomEvent | undefined)?.detail as any;
      if (!d || !d.exerciseName) return;
      if (savedRef.current) return; // сессия уже сохранена — поздний set не воскрешает её
      if (phase !== 'main' || !session || !day || !Array.isArray(day.exercises)) return;
      // Очередь виджета разбирается синхронно: два подхода в одном дренаже пришли бы
      // с одной и той же сессией из замыкания, и второй затёр бы первый. Живую версию
      // держит ref (обновляется прямо в обработчике).
      let live = liveSessionRef.current ?? session;
      const rawName = String(d.exerciseName).slice(0, 60);
      // Идемпотентность реле: тот же queueId, что у нативного элемента, — kill до
      // applied-ids/ack не задвоит подход при повторном drain.
      const relayQueueId = typeof d.queueId === 'string' ? d.queueId.trim().slice(0, 64) : '';
      const relaySourceTs = Number(d.sourceTs) > 0 ? Math.round(Number(d.sourceTs)) : 0;
      const want = normalizeExerciseName(rawName);
      // Строку ищем по имени, которое видит пользователь/виджет (с учётом замены):
      // индекс дня и индекс сессии разъезжаются на разминочном активаторе.
      const matchDayIdx = day.exercises.findIndex((ex, i) => normalizeExerciseName(shownNameIn(live, ex)) === want);
      // Строка активатора: его подходы в рабочий объём не пишутся и внеплановым
      // упражнением не становятся.
      if (matchDayIdx >= 0 && day.exercises[matchDayIdx].warmupActivator) return;
      const planned = matchDayIdx >= 0;
      // Для плановой строки — её индекс в СЕССИИ (sessionIdxForDay), для внеплановой —
      // живой индекс: движок пишет подход по индексу упражнения сессии.
      let sIdx: number;
      let ei: number;
      if (planned) {
        ei = matchDayIdx;
        sIdx = sessionIdxForDay(ei, live);
        if (sIdx < 0) return;
      } else {
        sIdx = live.exercises.findIndex((e) => normalizeExerciseName(e.exerciseName) === want);
        if (sIdx < 0) {
          live = addExerciseToSession(live, { id: rawName, name: rawName, pattern: '', muscleGroup: '' });
          sIdx = live.exercises.length - 1;
        }
        ei = sIdx;
      }
      const ex = planned ? day.exercises[ei] : undefined;
      const prevSets = live.exercises[sIdx]?.sets || [];
      const nextNum = prevSets.reduce((m, s) => Math.max(m, Number(s.setNumber) || 0), 0) + 1;
      const weight = Math.max(0, Number(d.weight) || 0);
      const reps = Math.max(0, Math.round(Number(d.reps) || 0));
      const rirRaw = Number(d.rir);
      const rpeRaw = Number(d.rpe);
      // Виджет шлёт rir: 0 и когда оценку не вводили; метка rirMissing отличает это
      // от «до отказа». Введённый RPE — тоже измерение: RIR выводим из него, метка
      // не действует (Android присылает rpe, когда RIR-поле не трогали).
      const rpeEntered = Number.isFinite(rpeRaw) && rpeRaw > 0;
      const rirMissing = (d as { rirMissing?: boolean }).rirMissing === true && !rpeEntered;
      const rir = rpeEntered
        ? Math.max(0, 10 - Math.min(10, rpeRaw))
        : rirMissing
          ? 0
          : Number.isFinite(rirRaw) && rirRaw > 0
            ? Math.min(10, rirRaw)
            : 0;
      const rpe = rpeEntered ? Math.min(10, rpeRaw) : rirMissing ? 0 : Math.max(0, 10 - rir);
      const techRaw = Number(d.technique);
      const techniqueScore = Number.isFinite(techRaw) && techRaw >= 3 && techRaw <= 5 ? Math.round(techRaw) : undefined;
      const planSet =
        planned && ex
          ? (ex.targetSets?.[Math.min(nextNum - 1, Math.max(0, (ex.targetSets?.length || 1) - 1))] ??
            ex.targetSets?.[0])
          : undefined;
      // G9: виджет может прислать фактические секунды удержания; иначе — прескрипция плана.
      const relayHoldSec = normalizeHoldSec((d as { holdSec?: number }).holdSec ?? planSet?.holdSec);
      const planWeight = planSet ? Number(planSet.weight) || 0 : 0;
      // Нативная строка знает bodyweight по снапшоту, даже если упражнения нет в
      // плане дня (off-plan строка): флаг авторитетен, иначе logSet отклонит 0 кг,
      // виджет-путь запишет подход сам, а следующий автосейв плеера его сотрёт.
      const relayBodyweight = (d as { bodyweight?: boolean }).bodyweight === true;
      const res = logSet(live, sIdx, {
        setNumber: nextNum,
        queueId: relayQueueId || undefined,
        ...(relaySourceTs ? { sourceTs: relaySourceTs } : {}),
        weightKg: weight,
        bodyweight: weight <= 0 && (relayBodyweight || (planned && ex ? planIsBodyweight(ex, planWeight) : false)),
        reps,
        rpe,
        rir,
        rirMissing,
        notes: String(d.notes ?? '').slice(0, 200),
        techniqueScore,
        holdSec: relayHoldSec,
        pause: d.pause === true,
        plannedWeight: planWeight || undefined,
        plannedReps: planSet && planSet.reps > 0 ? planSet.reps : undefined,
        plannedRir: planSet && typeof planSet.rir === 'number' ? planSet.rir : undefined,
        setType: normalizeWorkoutSetType((d as { setType?: unknown }).setType),
        side: normalizeWorkoutSetSide((d as { side?: unknown }).side),
      });
      if (!res.success) return;
      liveSessionRef.current = res.session;
      // Пишем сразу: если приложение убьют до автосейва, подход не потеряется.
      const dayPlanned = dayPlannedSets();
      let persisted = true;
      try {
        // План ДНЯ, а не подходы одного упражнения (раньше знаменатель прогресса
        // живой сессии был чужим), и без уменьшения уже записанного плана.
        persisted = saveActiveSession(res.session, dayPlanned, { plannedTotalMax: true });
      } catch {
        persisted = false;
      }
      if (!persisted) {
        // Квота/приватный режим: подход остался только в памяти. Молча рапортовать
        // виджету успех нельзя — при закрытии приложения он исчезнет без следа.
        setLogError({
          key: keyFor(ei, nextNum - 1),
          msg: 'Не хватило места в хранилище: подход только в памяти — завершите тренировку, чтобы сохранить',
        });
      }
      if (planned && ex) {
        // Подход с пульта должен появиться в полях редактора: иначе повторный тап
        // отправил бы план вместо фактически записанного сета. У упражнения вне
        // плана дня полей редактора нет — ему нужен только сам подход.
        delete setDraftsRef.current[keyFor(ei, nextNum - 1)];
        setActual((prev) => ({
          ...prev,
          [keyFor(ei, nextNum - 1)]: {
            weight,
            reps,
            rpe,
            rir,
            tempo: undefined,
            rirMissing,
            techniqueScore,
            ...(relayHoldSec != null ? { holdSec: relayHoldSec } : {}),
            // Заметка с виджета должна сразу показываться в строке подхода.
            notes: String(d.notes ?? '').slice(0, 200),
            setType: normalizeWorkoutSetType((d as { setType?: unknown }).setType),
            side: normalizeWorkoutSetSide((d as { side?: unknown }).side),
          },
        }));
        setExerciseProgress((prev) => {
          const total = ex?.targetSets?.length || prevSets.length + 1;
          const completed = Math.min(prevSets.length + 1, total);
          return { ...prev, [String(ei)]: { completed, total } };
        });
      }
      setSession(res.session);
      d.handled = persisted;
    };
    window.addEventListener('he-workout-widget-set', onWidgetSet as EventListener);
    return () => window.removeEventListener('he-workout-widget-set', onWidgetSet as EventListener);
  }, [phase, session, day]);

  // Старт тренировки из виджета, пока плеер открыт: реле с detail.handled — ведём
  // сессию как «К основной части» (startMain подхватит незавершённую тренировку).
  React.useEffect(() => {
    const onWidgetStart = (ev: Event) => {
      const d = (ev as CustomEvent | undefined)?.detail as any;
      if (!d) return;
      // Плеер не размонтируется и после завершения (итог/заминка). Если принять старт
      // только в ready, виджет не получит handled и попробует сохранить сессию без
      // подходов — saveActiveSession вернёт false, и тап «Начать» пропадёт.
      if (phase === 'cooldown' || phase === 'done') {
        try {
          window.dispatchEvent(new Event('he-workout-close'));
        } catch {
          /* ignore */
        }
      }
      if (phase === 'main') {
        // Сессия уже идёт: подтверждаем, иначе виджет откатится на кнопку «Начать».
        d.handled = !!liveSessionRef.current || !!session;
        return;
      }
      // Отвечаем «обработано» только если плеер реально стартовал: иначе виджет
      // обязан поднять сессию сам, чтобы тап «Начать тренировку» не пропал.
      const started = startMainRef.current() === true;
      // Сброс выше шёл событием he-workout-close, а его слушают TrainingScreen и
      // ExecutionZone и сворачивают карточку плеера. Возвращаем карточку на экран,
      // иначе стартовавшая сессия идёт невидимой, а виджет при этом рапортует успех.
      if (started && (phase === 'cooldown' || phase === 'done')) {
        try {
          window.dispatchEvent(new Event('he-workout-open'));
        } catch {
          /* ignore */
        }
      }
      d.handled = started;
    };
    window.addEventListener('he-workout-widget-start', onWidgetStart as EventListener);
    return () => window.removeEventListener('he-workout-widget-start', onWidgetStart as EventListener);
  }, [phase, session]);

  // Завершение из виджета, пока плеер открыт: виджет не завершает сессию сам, иначе теряется
  // всё, что умеет только плеер — длительность, sRPE, RIR-калибровка, заминка.
  React.useEffect(() => {
    const onFinishRequest = (ev: Event) => {
      const d = (ev as CustomEvent | undefined)?.detail as any;
      if (!d) return;
      const live = liveSessionRef.current ?? session;
      if (!live || !live.exercises.some((ex) => (ex.sets || []).length > 0)) return;
      // handled — только по факту: finish() возвращает false, если завершить не смог,
      // и тогда виджет завершит сессию сам, а не останется в подвешенном состоянии.
      d.handled = finishRef.current?.() === true;
    };
    window.addEventListener('he-workout-finish-request', onFinishRequest as EventListener);
    return () => window.removeEventListener('he-workout-finish-request', onFinishRequest as EventListener);
  }, [session]);

  // Команды из live-уведомления/виджета (отдых ±15/пропуск, пауза, undo подхода):
  // нативные кнопки шлют события, плеер применяет их теми же путями, что и UI.
  const nativeCmdRef = React.useRef<{
    rest: (d: any) => boolean;
    pause: (d: any) => boolean;
    undo: (d: any) => boolean;
  }>({ rest: () => false, pause: () => false, undo: () => false });
  nativeCmdRef.current = {
    rest: (d) => {
      if (phase !== 'main' || !session) return false;
      if (d?.action === 'skip') {
        skipRestTimer();
        return true;
      }
      const delta = Number(d?.deltaSec);
      if (Number.isFinite(delta) && delta !== 0) {
        adjustRestBy(delta);
        return true;
      }
      return false;
    },
    pause: (d) => {
      if (phase !== 'main' || !session) return false;
      const wanted = d?.paused === true;
      if (wanted !== sessionPaused) {
        if (wanted) pauseSession();
        else resumeSession();
      }
      return true;
    },
    undo: (d) => {
      if (phase !== 'main' || !session) return false;
      const cur = liveSessionRef.current ?? session;
      const queueId = String(d?.queueId || '').trim();
      const wantedName = normalizeExerciseName(String(d?.exerciseName || ''));
      const wantedNumber = Number(d?.setNumber);
      let best: { sIdx: number; setNumber: number; order: number; name: string } | null = null;
      cur.exercises.forEach((ex, sIdx) => {
        const nameMatch = !wantedName || normalizeExerciseName(ex.exerciseName) === wantedName;
        (ex.sets || []).forEach((st, i) => {
          if (queueId && st.queueId === queueId) {
            best = { sIdx, setNumber: Number(st.setNumber) || i + 1, order: 1e9, name: ex.exerciseName };
            return;
          }
          if (!nameMatch || queueId) return;
          const sn = Number(st.setNumber) || i + 1;
          if (Number.isFinite(wantedNumber) && wantedNumber > 0 && sn !== wantedNumber) return;
          const order = sIdx * 10_000 + sn;
          if (!best || order >= (best as any).order) {
            best = { sIdx, setNumber: sn, order, name: ex.exerciseName };
          }
        });
      });
      if (!best) return true;
      const picked = best as { sIdx: number; setNumber: number; order: number; name: string };
      const exercises = cur.exercises.map((ex2, sIdx) => {
        if (sIdx !== picked.sIdx) return ex2;
        const sets = (ex2.sets || []).filter((st, i) => (Number(st.setNumber) || i + 1) !== picked.setNumber);
        return recomputeExerciseTotals({ ...ex2, sets });
      });
      const next = recomputeSessionTotals(cur, exercises);
      commitLiveSession(next);
      const ei = dayIdxForSessionIdx(picked.sIdx, cur);
      if (ei >= 0) {
        const k2 = keyFor(ei, picked.setNumber - 1);
        setActual((prev) => {
          if (!(k2 in prev)) return prev;
          const n = { ...prev };
          delete n[k2];
          return n;
        });
        setEditSet((prev) => {
          if (!prev[k2]) return prev;
          const n = { ...prev };
          delete n[k2];
          return n;
        });
      }
      return true;
    },
  };
  React.useEffect(() => {
    const onRestCmd = (ev: Event) => {
      const d = (ev as CustomEvent | undefined)?.detail as any;
      if (!d) return;
      const ok = nativeCmdRef.current.rest(d);
      if (typeof d.handled === 'boolean') d.handled = ok;
    };
    const onPauseReq = (ev: Event) => {
      const d = (ev as CustomEvent | undefined)?.detail as any;
      if (!d) return;
      const ok = nativeCmdRef.current.pause(d);
      if ('handled' in d) d.handled = ok;
    };
    const onSetUndo = (ev: Event) => {
      const d = (ev as CustomEvent | undefined)?.detail as any;
      if (!d) return;
      const ok = nativeCmdRef.current.undo(d);
      if ('handled' in d) d.handled = ok;
    };
    window.addEventListener('he-workout-rest-command', onRestCmd as EventListener);
    window.addEventListener('he-workout-pause-request', onPauseReq as EventListener);
    window.addEventListener('he-workout-set-undo', onSetUndo as EventListener);
    return () => {
      window.removeEventListener('he-workout-rest-command', onRestCmd as EventListener);
      window.removeEventListener('he-workout-pause-request', onPauseReq as EventListener);
      window.removeEventListener('he-workout-set-undo', onSetUndo as EventListener);
    };
  }, []);

  // Пока плеер смонтирован, он единственный писатель активной сессии (см. widget-sync).
  React.useEffect(() => {
    let mod: any = null;
    let alive = true;
    void import('../../native/widget-sync')
      .then((m) => {
        mod = m;
        if (alive) m.setWorkoutPlayerActive?.(true);
      })
      .catch(() => {
        /* web: моста нет */
      });
    return () => {
      alive = false;
      try {
        mod?.setWorkoutPlayerActive?.(false);
      } catch {
        /* ignore */
      }
    };
  }, []);

  // batch skip: залогировать планом ОСТАВШИЕСЯ подходы упражнения.
  // Раньше через logSet прогонялись ВСЕ targetSets, а logSet append-only →
  // уже записанные подходы дублировались (1,2,3,1,2) и завышали подходы,
  // тоннаж и 1ПМ (P0-3). Теперь записанный подход не трогаем, введённые
  // вес/повторы сохраняем, планом добиваем только пустые.
  const skipExercise = useCallback(
    (ei: number) => {
      if (!session || !day || !Array.isArray(day.exercises)) return;
      const ex = day.exercises[ei];
      if (!ex || !Array.isArray(ex.targetSets)) return;
      // Активатор разминки и внеплановое упражнение не пропускаем: писать
      // «планом» нечего — строки нет в живой сессии.
      const sIdx = sessionIdxForDay(ei);
      if (sIdx < 0) return;
      hapticImpact('light');
      let s = session;
      const newActual: Record<string, SessionSetValue> = {};
      ex.targetSets.forEach((t, si) => {
        const k = keyFor(ei, si);
        if (loggedSet[k]) return;
        const plannedTempo = tempoText(t.tempo);
        const entered = actual[k];
        const draft = setDraftsRef.current[k];
        const draftRpe = !!draft && Object.prototype.hasOwnProperty.call(draft, 'rpe');
        const draftRir = !!draft && Object.prototype.hasOwnProperty.call(draft, 'rir');
        // Пропуск упражнения RPE не измеряет: план (RIR) за факт не выдаём. Но и
        // `rir: 0` без метки не пишем — иначе пропущенные подходы уезжают в дневник
        // как «до отказа» и портят средний RIR и коррекцию мезоцикла. Набранное
        // до blur значение берём из черновика, чтобы «Пропустить» его не терял.
        const enteredRpe = draftRpe ? (draft!.rpe ?? 0) : Number(entered?.rpe) || 0;
        const enteredRir = draftRir
          ? (draft!.rir ?? undefined)
          : typeof entered?.rir === 'number'
            ? entered.rir
            : undefined;
        const enteredRirKnown =
          enteredRir != null && enteredRir <= 10 && (draftRir ? draft!.rir != null : entered?.rirMissing !== true);
        const measuredRir =
          enteredRirKnown && enteredRir != null ? enteredRir : enteredRpe > 0 ? Math.max(0, 10 - enteredRpe) : 0;
        const measuredRpe =
          enteredRpe > 0 ? enteredRpe : enteredRirKnown && enteredRir != null ? Math.max(0, 10 - enteredRir) : 0;
        const a = {
          weight: draft?.weight ?? entered?.weight ?? t.weight,
          reps: draft?.reps ?? entered?.reps ?? t.reps,
          rpe: measuredRpe,
          rir: enteredRir,
          rirMissing: !enteredRirKnown && enteredRpe <= 0,
          tempo: entered?.tempo ?? plannedTempo,
          notes: String(draft?.notes ?? entered?.notes ?? '').slice(0, 200),
          techniqueScore:
            typeof entered?.techniqueScore === 'number' && entered.techniqueScore >= 3 && entered.techniqueScore <= 5
              ? entered.techniqueScore
              : undefined,
          // G9: массовый пропуск пишет плановый холд (введённый — приоритетнее).
          holdSec: normalizeHoldSec(draft?.holdSec ?? entered?.holdSec ?? t.holdSec),
        };
        // Массовый пропуск тоже уважает валидацию движка: сет, который он отверг
        // (вес 0 / сверх лимита), не помечается выполненным.
        const r = logSet(s, sIdx, {
          setNumber: si + 1,
          weightKg: a.weight,
          bodyweight: effectiveBodyweight(ex, t.weight) && !(Number(a.weight) > 0),
          reps: a.reps,
          rpe: measuredRpe,
          rir: measuredRir,
          rirMissing: a.rirMissing,
          notes: a.notes,
          techniqueScore: a.techniqueScore,
          holdSec: a.holdSec,
          plannedWeight: t.weight,
          plannedReps: t.reps,
          plannedRir: t.rir,
          plannedTempo,
          actualTempo: a.tempo,
        });
        if (!r.success) return;
        s = r.session;
        newActual[k] = a;
        delete setDraftsRef.current[k];
      });
      setSession(s);
      setActual((prev) => ({ ...prev, ...newActual }));
    },
    [session, day, loggedSet, actual],
  );

  // Fallback helpers when targetSets is missing (legacy cache)
  const weightFor = (ex: any) => ex?.targetSets?.[0]?.weight ?? ex?.weight ?? 60;
  const repsFor = (ex: any) => ex?.targetSets?.[0]?.reps ?? ex?.reps ?? 10;
  const rirFor = (ex: any) => ex?.targetSets?.[0]?.rir ?? ex?.rir ?? 2;

  // «Калькулятор блинов» → применить доступный вес к выбранному упражнению
  // (вес подставляется только в НЕзалогированные сеты; выполненные не трогаются)
  const applyPlateWeight = useCallback(
    (w: number, exId?: string) => {
      if (!day || !Array.isArray(day.exercises)) return;
      const ei = exId != null && exId !== '' ? Number(exId) : NaN;
      if (!Number.isFinite(ei) || !day.exercises[ei]) return;
      const ex = day.exercises[ei];
      setActual((prev) => {
        const next = { ...prev };
        (Array.isArray(ex.targetSets) ? ex.targetSets : []).forEach((t, si) => {
          const k = keyFor(ei, si);
          if (loggedSet[k]) return; // подход уже записан
          const draft = setDraftsRef.current[k];
          if (draft) delete draft.weight;
          const existing = next[k] ?? prefill[k];
          next[k] = { weight: w, reps: existing?.reps ?? t.reps, rpe: 0, techniqueScore: existing?.techniqueScore };
        });
        return next;
      });
    },
    [day, loggedSet, prefill],
  );

  // Плановые метрики дня (активаторы разминки в рабочий объём не входят)
  const planned = useMemo(() => {
    if (!day) return { sets: 0, volume: 0 };
    let sets = 0,
      vol = 0;
    day.exercises.forEach((ex) => {
      if (ex.warmupActivator) return;
      ex.targetSets.forEach((t) => {
        sets++;
        vol += t.weight * t.reps;
      });
    });
    return { sets, volume: Math.round(vol) };
  }, [day]);

  // Фактические метрики сессии
  const factVol = useMemo(() => {
    const src = session || done;
    if (!src) return { volume: 0, sets: 0 };
    let v = 0,
      n = 0;
    src.exercises.forEach((ex) =>
      ex.sets.forEach((s) => {
        v += s.weightKg * s.reps;
        n++;
      }),
    );
    return { volume: Math.round(v), sets: n };
  }, [session, done]);

  // 1.4: оценка e1RM (Epley) по лучшему сету сессии
  const topE1RM = useMemo(() => {
    const src = done || session;
    if (!src) return { e1rm: 0, exercise: '', weight: 0, reps: 0 };
    let best = { e1rm: 0, exercise: '', weight: 0, reps: 0 };
    src.exercises.forEach((ex) =>
      ex.sets.forEach((s) => {
        if (s.weightKg > 0 && s.reps > 0) {
          const e = Math.round(s.weightKg * (1 + s.reps / 30));
          if (e > best.e1rm) best = { e1rm: e, exercise: ex.exerciseName, weight: s.weightKg, reps: s.reps };
        }
      }),
    );
    return best;
  }, [done, session]);

  // 1.5: сравнение с предыдущей сессией
  const sessionComparison = useMemo(() => {
    if (!done) return null;
    try {
      return compareWithPrevious(done);
    } catch {
      return null;
    }
  }, [done]);

  // 1.6: per-exercise delta vs best (из кэша). Пара «план ↔ done» — по имени:
  // после финиша `session` уже null, замену берём из `done.swaps`, активаторы пропускаем.
  const exerciseBestDeltas = useMemo(() => {
    if (!done || !day) return [];
    const doneByName = new Map<string, WorkoutSession['exercises'][number]>();
    (done.exercises || []).forEach((ex) => {
      const key = normalizeExerciseName(ex.exerciseName);
      if (key && !doneByName.has(key)) doneByName.set(key, ex);
    });
    return day.exercises
      .filter((ex) => !ex.warmupActivator)
      .map((ex) => {
        const shown = shownNameIn(done, ex);
        const cached = getCachedProgressForExercise(shown);
        const sesEx = doneByName.get(normalizeExerciseName(shown));
        if (!sesEx || !sesEx.sets.length || !cached) return null;
        const bestE1RM = Math.max(...sesEx.sets.map((s) => Math.round(s.weightKg * (1 + s.reps / 30))));
        const delta = bestE1RM - cached.bestE1RM;
        return {
          name: shown,
          currentBest: bestE1RM,
          prevBest: cached.bestE1RM,
          delta,
          sessions: cached.sessions,
          trend: cached.trend,
        };
      })
      .filter(Boolean) as {
      name: string;
      currentBest: number;
      prevBest: number;
      delta: number;
      sessions: number;
      trend: string;
    }[];
  }, [done, day]);

  // «Следующая сессия» считается движком отчёта, как в дневнике: совет строится
  // от фактического лучшего подхода, а не от targetSets плана — иначе «Итог»
  // и дневник советовали по одной тренировке разное.
  const nextPlan = useMemo(
    () => (done ? buildNextSessionPlan(buildWorkoutSummary([sessionToWorkoutLog(done)]), 8) : []),
    [done],
  );

  const anyDeload = nextPlan.some((s) => s.kind === 'deload');

  // RIR-калибровка: фидбек по сессии. День без активаторов: индексы сессии
  // и плана совпадают только в этом случае.
  const rirFeedback = useMemo(() => {
    if (!done || !day) return null;
    try {
      return getSessionRIRFeedback(done, {
        exercises: day.exercises
          .filter((ex) => !ex.warmupActivator)
          .map((ex) => ({ name: ex.name, targetSets: ex.targetSets })),
      });
    } catch {
      return null;
    }
  }, [done, day]);

  // Метрики фактической сессии (Тоннаж/КПШ/Инт.отн/УОИ/Инт.Ф+Б) — считаются для done-состояния.
  // День без активаторов: движок сопоставляет упражнения сессии с планом по индексу.
  const lms = useMemo(
    () => (day ? computeSessionMetrics(done, { exercises: day.exercises.filter((ex) => !ex.warmupActivator) }) : null),
    [done, day],
  );
  // «Итог»: подробности (RIR, метрики, PR, отдых, сравнение) — под одним тогглом,
  // и только если им действительно есть что показать.
  const hasDoneDetails =
    (rirFeedback?.exerciseFeedbacks.length ?? 0) > 0 ||
    !!lms ||
    prs.length > 0 ||
    restHistory.length > 0 ||
    !!sessionComparison?.older ||
    exerciseBestDeltas.length > 0;

  if (days.length === 0) return <div style={SMALL}>Нет дней в плане.</div>;

  // ── Степпер фаз: безопасные переходы между этапами сессии ──
  const PHASES: { id: typeof phase; icon: string; label: string }[] = [
    { id: 'ready', icon: '▶️', label: 'Готов' },
    { id: 'warmup', icon: '🤸', label: 'Разминка' },
    { id: 'main', icon: '🏋️', label: 'Основная' },
    { id: 'cooldown', icon: '🧘', label: 'Заминка' },
    { id: 'done', icon: '✅', label: 'Итог' },
  ];
  const goPhase = (p: typeof phase) => {
    if (p === phase) return;
    if (p === 'ready') {
      if (!session) setPhase('ready');
      return;
    }
    // Назад в разминку при живой сессии нельзя: «К основной части» тогда
    // стартовало бы сессию заново и стёрло записанные подходы.
    if (p === 'warmup') {
      if (session) return;
      if (warmupBlocks.length === 0) begin();
      else setPhase('warmup');
      return;
    }
    if (p === 'main') {
      if (phase === 'warmup') startMain();
      else if (phase === 'main') {
        /* уже там */
      }
      return;
    }
    // Пустую сессию (ни одного подхода) в дневник не пишем: раньше заминка из
    // «Итога» без данных сохраняла тренировку на 0 сетов.
    if (p === 'cooldown') {
      const hasSets = !!session && session.exercises.some((ex) => (ex.sets || []).length > 0);
      if (hasSets) finish();
      else if (phase === 'ready') return;
      else setPhase('cooldown');
      return;
    }
    if (p === 'done') {
      if (!session && !done) return;
      exitSession();
      return;
    }
  };

  // ── Данные для фокус-режима (без новых хуков: вычисляется в рендере) ──
  const focusOverlayActive = phase === 'main' && !!session && focusMode && !!day;
  const focusBestsRecord: Record<string, { bestE1RM: number; weight: number; reps: number; date?: string }> = {};
  exerciseBests.forEach((v, keyName) => {
    focusBestsRecord[keyName] = {
      bestE1RM: Number((v as any)?.bestE1RM) || 0,
      weight: Number((v as any)?.weight) || 0,
      reps: Number((v as any)?.reps) || 0,
      ...(typeof (v as any)?.date === 'string' ? { date: (v as any).date } : {}),
    };
  });
  const focusSwapInfoFor = (ei: number) => {
    const ex = day?.exercises?.[ei];
    const cur = session;
    const swappedTo = cur && ex ? swapTargetFor(cur, ex.name)?.to : undefined;
    let revertLocked = false;
    if (cur && swappedTo) {
      const sIdx = sessionIdxForName(cur, swappedTo);
      const exSets = sIdx >= 0 ? cur.exercises?.[sIdx]?.sets || [] : [];
      revertLocked =
        exSets.length > 0 ||
        (cur.exercises || []).some((e) => e.exerciseName === swappedTo && (e.sets || []).length > 0);
    }
    const takenNames = (day?.exercises || [])
      .filter((e) => !e.warmupActivator)
      .map((e) => shownNameIn(cur, e))
      .filter(Boolean) as string[];
    return { ...(swappedTo ? { swappedTo } : {}), revertLocked, takenNames };
  };

  return (
    <div className="session-player">
      <style>{timerAnimationStyle}</style>
      {/* Провал записи/архива в дневник: единственная копия тренировки — живая сессия,
          поэтому ошибка видна над шапкой, а не проглатывается тостом. */}
      {saveError && (
        <div
          data-session="save-error"
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 8,
            padding: 8,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--danger-soft, rgba(255,71,87,0.14))',
            border: '1px solid var(--danger, #ff4757)',
            color: 'var(--text, #f8fafc)',
            fontSize: 11,
          }}
        >
          <span style={{ flex: 1, lineHeight: 1.4 }}>{saveError}</span>
          <button
            type="button"
            data-act="save-error-dismiss"
            onClick={() => setSaveError(null)}
            style={{
              flexShrink: 0,
              minHeight: 44,
              minWidth: 44,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              background: 'transparent',
              color: 'var(--text, #f8fafc)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Понятно
          </button>
        </div>
      )}
      {/* Отказ автосейва подхода: та же правда, что у save-error, но отдельным событием. */}
      {autosaveError && (
        <div
          data-session="autosave-error"
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 8,
            padding: 8,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--danger-soft, rgba(255,71,87,0.14))',
            border: '1px solid var(--danger, #ff4757)',
            color: 'var(--text, #f8fafc)',
            fontSize: 11,
          }}
        >
          <span style={{ flex: 1, lineHeight: 1.4 }}>{autosaveError}</span>
          <button
            type="button"
            data-act="autosave-error-dismiss"
            onClick={() => setAutosaveError(null)}
            style={{
              flexShrink: 0,
              minHeight: 44,
              minWidth: 44,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
              background: 'transparent',
              color: 'var(--text, #f8fafc)',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Понятно
          </button>
        </div>
      )}
      {/* Явная пауза тренировки: баннер над всем экраном, чтобы остановленные
          часы не выглядели «зависшим» приложением. */}
      {phase === 'main' && session && sessionPaused && (
        <div
          data-session="session-paused"
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 8,
            padding: '10px 12px',
            borderRadius: 'var(--ath-radius-sm, 10px)',
            background: 'var(--warn-soft, rgba(255,165,2,0.14))',
            border: '1px solid var(--warning, #ffa502)',
            color: 'var(--text, #f8fafc)',
            fontSize: 12,
            fontWeight: 700,
          }}
        >
          <span style={{ fontSize: 16 }}>⏸</span>
          <span style={{ flex: 1, lineHeight: 1.35 }}>
            Тренировка на паузе
            <span style={{ display: 'block', fontSize: 10, fontWeight: 500, opacity: 0.75 }}>
              Часы остановлены, время паузы не входит в длительность
              {(restPausedSec > 0 || (restCountMode === 'stopwatch' && timerExIdx >= 0)) && timerExIdx >= 0
                ? ` · отдых ${formatClock(restPausedSec)}`
                : ''}
              {interExPausedSec > 0 ? ` · переход ${formatClock(interExPausedSec)}` : ''}
            </span>
          </span>
          <button
            type="button"
            data-act="session-resume"
            onClick={resumeSession}
            style={{
              flexShrink: 0,
              minHeight: 44,
              minWidth: 44,
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid var(--warning, #ffa502)',
              background: 'transparent',
              color: 'var(--warning, #ffa502)',
              fontSize: 11,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ▶ Продолжить
          </button>
        </div>
      )}
      {/* Сигнал отдыха не сработает/опоздает (разрешения Android): не блокирует
          тренировку, но честно объясняет, почему в фоне не разбудит. */}
      {phase === 'main' && session && restAlarmIssue && (
        <RestAlarmBanner
          issue={restAlarmIssue}
          onOpen={() => {
            void openRestAlarmSettings().finally(() => {
              // Настройки могли включить уведомления — баннер не должен врать.
              void restAlarmStatus()
                .then((st) => applyRestAlarmStatus(st))
                .catch(() => {
                  /* статус недоступен — оставляем как есть */
                });
            });
          }}
          onDismiss={() => {
            restAlarmDismissedRef.current = true;
            restAlarmIssueRef.current = null;
            setRestAlarmIssue(null);
          }}
        />
      )}
      {/* Шапка недели — одной строкой. Сетка 7 дней была декором (никуда не
          ведёт) и съедала ~80px перед кнопкой старта; при одном дне в плане
          строка «выбор дня» ниже тоже не нужна. */}
      {(() => {
        // Активаторы разминки в рабочий объём недели не входят.
        const workOf = (d: any) => (d?.exercises || []).filter((e: any) => e && !e.warmupActivator);
        const totalWeeklySets = days.reduce(
          (s: number, d: any) => s + workOf(d).reduce((ss: number, e: any) => ss + (e.targetSets?.length || 0), 0),
          0,
        );
        const totalWeeklyVol = days.reduce(
          (s: number, d: any) =>
            s +
            workOf(d).reduce(
              (ss: number, e: any) =>
                ss + e.targetSets.reduce((sss: number, t: any) => sss + (t.weight || 0) * (t.reps || 0), 0),
              0,
            ),
          0,
        );
        // В «Зал-фокусе» шапка недели дублирует компактную шапку фокуса и съедает
        // высоту над первым подходом — прячем её до полного режима.
        if (phase === 'main' && focusMode) return null;
        return (
          <div
            data-session="week"
            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                color: 'var(--accent, #00e68a)',
                padding: '2px 7px',
                borderRadius: 999,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              }}
            >
              Неделя {weekNumber}
              {focus ? ` · ${focus}` : ''}
            </span>
            <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
              {ruCount(totalWeeklySets, RU_SETS)} · {volumeLabel(totalWeeklyVol, units)} · {days[dayIdx]?.label || ''}
            </span>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 999,
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                whiteSpace: 'nowrap',
              }}
            >
              {phase === 'ready' || phase === 'done'
                ? 'выбор дня'
                : phase === 'warmup'
                  ? 'разминка'
                  : phase === 'main'
                    ? 'тренировка'
                    : 'заминка'}
            </span>
            {phase === 'main' && (
              <button
                type="button"
                data-act="focus-mode-toggle"
                aria-pressed={focusMode}
                onClick={() => {
                  hapticImpact('light');
                  setFocusMode((v) => !v);
                }}
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 999,
                  border: focusMode
                    ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                    : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  background: focusMode ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  color: focusMode ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                  fontSize: 10,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {focusMode ? 'Полный режим' : '🎯 Зал-фокус'}
              </button>
            )}
          </div>
        );
      })()}
      {track === 'arm' ? (
        <ArmLiveLogCard days={days as any} dayIdx={dayIdx} weekNumber={weekNumber} focus={focus} onSaved={onSaved} />
      ) : null}
      {/* Выбор дня — только когда есть из чего выбирать. */}
      {days.length > 1 && (
        <div
          style={{
            display: phase === 'main' && focusMode ? 'none' : 'flex',
            gap: 8,
            overflowX: 'auto',
            paddingBottom: 4,
            WebkitOverflowScrolling: 'touch',
            scrollSnapType: 'x mandatory',
            scrollbarWidth: 'none',
            marginBottom: 10,
          }}
        >
          {days.map((d, i) => {
            const active = i === dayIdx;
            const locked = phase !== 'ready' && phase !== 'done';
            const work = (d.exercises || []).filter((e: any) => e.warmupActivator !== true);
            const exCnt = work.length;
            const totalSets = work.reduce((s: number, e: any) => s + (e.targetSets?.length || 0), 0);
            return (
              <button
                key={i}
                disabled={locked && !active}
                title={locked && !active ? 'Завершите текущую тренировку, чтобы сменить день' : `Выбрать ${d.label}`}
                aria-pressed={active}
                aria-label={`Выбрать ${d.label}`}
                onClick={() => selectDay(i)}
                style={{
                  minHeight: 44,
                  minWidth: 122,
                  flex: '0 0 auto',
                  scrollSnapAlign: 'start',
                  textAlign: 'left',
                  position: 'relative',
                  overflow: 'hidden',
                  padding: '10px 12px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  cursor: locked && !active ? 'not-allowed' : 'pointer',
                  background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  border: active
                    ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                    : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  borderLeft: `3px solid ${active ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                  boxShadow: active
                    ? 'none'
                    : 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                  opacity: locked && !active ? 0.42 : 1,
                  transition: 'all 0.22s ease',
                  // Без backdrop-filter: плотный фон той же палитры (blur — дорогой композитинг при скролле).
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 2,
                    background: active
                      ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                      : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    opacity: active ? 1 : 0.5,
                  }}
                />
                <div
                  style={{
                    fontSize: 8,
                    fontWeight: 800,
                    letterSpacing: 0.5,
                    textTransform: 'uppercase',
                    color: active ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                    marginBottom: 4,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 6,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: active ? 'var(--accent, #00e68a)' : 'var(--surface-3, #202733)',
                      color: active ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                      fontSize: 9,
                      fontWeight: 800,
                    }}
                  >
                    {i + 1}
                  </span>
                  День {i + 1}
                  {active ? ' • выбран' : ''}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    lineHeight: 1.15,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {d.label}
                </div>
                <div style={{ display: 'flex', gap: 5, marginTop: 7, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: active ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                      border: `1px solid ${active ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    }}
                  >
                    {exCnt} упр.
                  </span>
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 600,
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    {ruCount(totalSets, RU_SETS)}
                  </span>
                  {i === todayDayIdxRef.current && (
                    <span
                      data-pl="day-today"
                      style={{
                        fontSize: 9,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: 'var(--info-soft, rgba(56,189,248,0.14))',
                        color: 'var(--info, #1e90ff)',
                        border: '1px solid var(--info, #1e90ff)',
                      }}
                    >
                      Сегодня
                    </span>
                  )}
                </div>
                {active && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      width: 18,
                      height: 18,
                      borderRadius: 'var(--ath-radius, 14px)',
                      background: 'var(--accent, #00e68a)',
                      color: 'var(--accent-contrast, #06281c)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 10,
                      fontWeight: 800,
                      boxShadow: 'none',
                    }}
                  >
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Степпер фаз сессии (в «Зал-фокусе» его заменяет компактная шапка) */}
      <div
        style={{ display: phase === 'main' && focusMode ? 'none' : 'flex', gap: 3, marginBottom: 8, flexWrap: 'wrap' }}
        role="tablist"
        aria-label="Фазы сессии"
      >
        {PHASES.map((p, i) => {
          const cur = PHASES.findIndex((x) => x.id === phase);
          const active = p.id === phase;
          const doneStep = i < cur;
          // «Готов» во время сессии и «Итог» до старта — кнопки-пустышки:
          // переход молча игнорируется, поэтому честно гасим их.
          const disabled = (p.id === 'ready' && !!session) || (p.id === 'done' && !session && !done);
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={p.label}
              onClick={() => goPhase(p.id)}
              disabled={disabled}
              style={{
                minHeight: 44,
                flex: 1,
                minWidth: 56,
                padding: '6px 8px',
                borderRadius: 8,
                cursor: disabled ? 'default' : 'pointer',
                fontSize: 9,
                fontWeight: 700,
                opacity: disabled ? 0.45 : 1,
                border: active
                  ? '1px solid var(--accent, #00e68a)'
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: active
                  ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                  : doneStep
                    ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                    : 'var(--surface-2, #181d26)',
                color: active ? 'var(--accent, #00e68a)' : doneStep ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 2,
              }}
            >
              <span style={{ fontSize: 13 }}>{doneStep && !active ? '✓' : p.icon}</span>
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>

      {phase === 'ready' && (
        <div style={{ marginTop: 8 }}>
          {/* 🌅 Фаза 6, п.6: видимый след утреннего чек-ина — веса/объёмы ниже скорректированы */}
          {readinessToday && readinessToday.verdict.level !== 'green' && (
            <div
              data-session="readiness"
              style={{
                marginBottom: 8,
                padding: 10,
                borderRadius: 'var(--ath-radius, 14px)',
                background:
                  readinessToday.verdict.level === 'red'
                    ? 'var(--danger-soft, rgba(255,71,87,0.14))'
                    : 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: `1px solid ${readinessToday.verdict.level === 'red' ? 'var(--danger, #ff4757)' : 'var(--warning, #ffa502)'}`,
              }}
            >
              <div
                style={{
                  color: readinessToday.verdict.level === 'red' ? 'var(--danger, #ff4757)' : 'var(--warning, #ffa502)',
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                🌅 Чек-ин: готовность {readinessToday.verdict.score}/100
              </div>
              <div style={{ color: 'var(--text, #f8fafc)', fontSize: 10, marginTop: 2, lineHeight: 1.45 }}>
                {readinessToday.verdict.summary} Изменения касаются только этой тренировки; план недели не изменён.
                {readinessToday.verdict.noFailure ? ' Работаем без отказа (RIR ≥ 1).' : ''}
              </div>
            </div>
          )}
          <button
            onClick={() => {
              hapticImpact('medium');
              // Виджет в фазе ready пишет подход сам (реле не принимается вне main):
              // продолжаем живую копию, а не снимок, снятый при открытии плеера.
              const live = resumeFrom ? loadActiveSession() : null;
              const source = resumeFrom && live && live.sessionId === resumeFrom.sessionId ? live : resumeFrom;
              if (source) resumeSavedSession(source);
              else begin();
            }}
            style={{
              minHeight: 44,
              width: '100%',
              padding: '14px 16px',
              borderRadius: 'var(--ath-radius, 14px)',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
              color: 'var(--accent-contrast, #06281c)',
              fontWeight: 800,
              fontSize: 14,
              boxShadow: 'none',
              transition: 'transform 0.15s, boxShadow 0.15s',
            }}
          >
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--surface-2, #181d26)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 16,
              }}
            >
              ▶
            </span>
            <span style={{ flex: 1, textAlign: 'left', lineHeight: 1.2 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>
                {resumeFrom ? 'Продолжить тренировку' : 'Начать тренировку'}
              </span>
              <span style={{ display: 'block', fontSize: 10, fontWeight: 600, opacity: 0.75 }}>
                {(() => {
                  const src = shownResume();
                  return src
                    ? `${src.focus || 'Тренировка'} · ${(src.exercises || []).reduce((sum, e) => sum + (e.sets || []).length, 0)} подх. уже записано`
                    : `${day.label}${days.length > 1 ? ` · день ${dayIdx + 1}/${days.length}` : ''} · нед ${weekNumber} · ${day.exercises?.length ?? 0} упр.`;
                })()}
              </span>
            </span>
            <span style={{ fontSize: 18, opacity: 0.7 }}>→</span>
          </button>
          {/* G5/G14: что несёт день плана — разминка, формат боя, заметка тренера.
              Компактно и только когда план это реально передал. */}
          {(() => {
            const warmup = typeof day?.warmup === 'string' ? day.warmup.trim() : '';
            const fightSim = typeof day?.fightSim?.line === 'string' ? day.fightSim.line.trim() : '';
            const dayNote = typeof day?.note === 'string' ? day.note.trim() : '';
            if (!warmup && !fightSim && !dayNote) return null;
            return (
              <div
                data-session="day-brief"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius, 14px)',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  fontSize: 10,
                  color: 'var(--text, #f8fafc)',
                  lineHeight: 1.4,
                }}
              >
                {warmup && (
                  <div data-pl="day-warmup">
                    <span style={{ color: 'var(--warning, #ffa502)', fontWeight: 800 }}>🔥 Разминка:</span>{' '}
                    {localizeKgText(warmup, units).slice(0, 240)}
                  </div>
                )}
                {fightSim && (
                  <div data-pl="day-fightsim">
                    <span style={{ color: 'var(--danger, #ff4757)', fontWeight: 800 }}>🥊 Формат боя недели:</span>{' '}
                    {localizeKgText(fightSim, units)}
                  </div>
                )}
                {dayNote && (
                  <div data-pl="day-note" style={{ color: 'var(--text-dim, rgba(248,250,252,0.68))' }}>
                    📝 {localizeKgText(dayNote, units).slice(0, 240)}
                  </div>
                )}
              </div>
            );
          })()}
          {/* ── Продолжение автосохранённой тренировки (после закрытия приложения) ── */}
          {resumeFrom &&
            (() => {
              const src = shownResume() ?? resumeFrom;
              const sum = summarizeActiveSession(src, dayPlannedSets());
              if (!sum) return null;
              // Сравниваем РАБОЧИЕ имена дня (активаторы не в счёт, замена — по
              // фактическому имени): лишние записи split-замены — не «план изменился».
              const dayNames = new Set(
                (day?.exercises ?? [])
                  .filter((ex) => !ex.warmupActivator)
                  .map((ex) => normalizeExerciseName(shownExerciseName(ex)))
                  .filter(Boolean),
              );
              const srcNames = new Set((src.exercises || []).map((ex) => normalizeExerciseName(ex.exerciseName)));
              const sameDay = dayNames.size > 0 && [...dayNames].every((name) => srcNames.has(name));
              return (
                <div
                  data-session="resume"
                  style={{
                    marginTop: 8,
                    padding: 12,
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                    border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ color: 'var(--text, #f8fafc)', fontSize: 13, fontWeight: 800 }}>
                      ⏯ Незавершённая тренировка
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: 'var(--accent, #00e68a)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {sum.progressPct}%
                    </span>
                  </div>
                  <div style={{ color: 'var(--text, #f8fafc)', fontSize: 11, marginTop: 4 }}>
                    {sum.focus} · {sum.date} · {ruCount(sum.setsDone, RU_APPROACHES)} ·{' '}
                    {volumeLabel(sum.volumeKg, units)}
                  </div>
                  {sum.currentExercise && (
                    <div style={{ color: 'var(--text, #f8fafc)', fontSize: 10, marginTop: 2, opacity: 0.85 }}>
                      Последнее: {sum.currentExercise}
                    </div>
                  )}
                  {!sameDay && (
                    <div style={{ color: 'var(--warning, #ffa502)', fontSize: 10, marginTop: 4 }}>
                      ⚠ План дня изменился — продолжить можно, но цель подходов будет от текущего дня.
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      data-act="resume-go"
                      onClick={() => resumeSavedSession(resumeFrom)}
                      style={{ ...BTN, flex: 2, minHeight: 48 }}
                    >
                      ▶ Продолжить
                    </button>
                    <button
                      type="button"
                      data-act="resume-drop"
                      onClick={() => {
                        // Не выбрасываем записанные подходы: переносим их в дневник.
                        // Если запись не легла (квота), карточку не убираем — иначе
                        // создаётся впечатление, что подходы сохранены, и объясняем отказ.
                        if (!dropResumeDraft()) setSaveError(ARCHIVE_FAIL_MESSAGE);
                      }}
                      style={{ ...BTN_GHOST, flex: 1, minHeight: 48 }}
                    >
                      ⤓ В дневник
                    </button>
                  </div>
                  <button
                    type="button"
                    data-act="resume-restart"
                    onClick={() => setRestartConfirm(true)}
                    style={{ ...BTN_GHOST, width: '100%', marginTop: 6, minHeight: 44, fontSize: 10 }}
                  >
                    🔄 Начать заново
                  </button>
                  {/* Подтверждение своим диалогом: window.confirm блокирует WebView и в
                      вебвью без поддержки молча гасит кнопку. */}
                  {restartConfirm && (
                    <div
                      data-session="restart-confirm"
                      style={{
                        marginTop: 6,
                        padding: 8,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <div style={{ color: 'var(--text, #f8fafc)', fontSize: 10, lineHeight: 1.4, marginBottom: 6 }}>
                        Начать новую тренировку? Незавершённая сохранится в дневник.
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          data-act="restart-confirm-go"
                          onClick={() => {
                            hapticImpact('medium');
                            // Явный старт новой тренировки: незавершённую не выбрасываем, а
                            // сохраняем в дневник (прежний clearActiveSession молча терял подходы).
                            // Отказ архива панель не закрывает и новую не начинает: иначе
                            // записанные подходы остались бы без единой копии.
                            if (!dropResumeDraft()) {
                              setSaveError(ARCHIVE_FAIL_MESSAGE);
                              return;
                            }
                            setRestartConfirm(false);
                            begin();
                          }}
                          style={{ ...BTN, flex: 1, minHeight: 44 }}
                        >
                          Начать заново
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestartConfirm(false)}
                          style={{ ...BTN_GHOST, flex: 1, minHeight: 44 }}
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          {/* оценка длительности */}
          {day &&
            Array.isArray(day.exercises) &&
            day.exercises.length > 0 &&
            (() => {
              const work = day.exercises.filter((ex) => !ex.warmupActivator);
              const totalSets = work.reduce((s, ex) => s + ex.targetSets.length, 0);
              // Оценка времени, а не факт: отдых без restSec — тот же дефолт 90 с, что и у
              // таймера отдыха, иначе подпись «~N мин» обещала бы не то, что покажет таймер.
              const avgRest = work.length
                ? work.reduce((s, ex) => s + planRestSec(ex.restSec, 90), 0) / work.length
                : 90;
              const estMin = Math.round((totalSets * (45 + avgRest) + 300) / 60); // 45с на подход + отдых + 5 мин разминка
              return (
                <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                    📋 {work.length} упр. · {ruCount(totalSets, RU_SETS)} · ~{estMin} мин
                  </span>
                  {last && last.durationMin > 0 && (
                    <span
                      style={{
                        fontSize: 10,
                        color: estMin > last.durationMin ? 'var(--warning, #ffa502)' : 'var(--accent, #00e68a)',
                      }}
                    >
                      (прошлая: {last.durationMin} мин)
                    </span>
                  )}
                </div>
              );
            })()}
          {last && (
            <div style={{ ...CARD, marginTop: 8 }}>
              <div style={LABEL}>⏱ Последняя сессия</div>
              <div style={SMALL}>
                {last.date} {last.startTime}–{last.endTime} · {last.focus} · {last.exercises.length} упр.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4, marginTop: 6 }}>
                <div style={{ padding: 4, borderRadius: 4, background: 'var(--surface-2, #181d26)' }}>
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Тоннаж</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text, #f8fafc)' }}>
                    {volumeLabel(last.totalVolume, units)}
                  </div>
                </div>
                <div style={{ padding: 4, borderRadius: 4, background: 'var(--surface-2, #181d26)' }}>
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Подходы</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text, #f8fafc)' }}>{last.totalSets}</div>
                </div>
                <div style={{ padding: 4, borderRadius: 4, background: 'var(--surface-2, #181d26)' }}>
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>Длительность</div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text, #f8fafc)' }}>
                    {last.durationMin} мин
                  </div>
                </div>
              </div>
              {planned.volume > 0 && last.totalVolume > 0 && (
                <div style={{ marginTop: 6, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                  План сегодня: {volumeLabel(planned.volume, units)} · {ruCount(planned.sets, RU_SETS)}
                  {last.totalVolume > 0 && (
                    <span
                      style={{
                        color: planned.volume > last.totalVolume ? 'var(--warning, #ffa502)' : 'var(--accent, #00e68a)',
                        marginLeft: 4,
                      }}
                    >
                      ({planned.volume > last.totalVolume ? '+' : ''}
                      {Math.round(((planned.volume - last.totalVolume) / last.totalVolume) * 100)}% к прошлой)
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Детали дня: полный список упражнений (сеты/вес/RIR/отдых) ── */}
          {day &&
            Array.isArray(day.exercises) &&
            day.exercises.length > 0 &&
            (() => {
              const work = day.exercises.filter((ex) => !ex.warmupActivator);
              const totalSets = work.reduce((s, ex) => s + ex.targetSets.length, 0);
              const tonnage = work.reduce(
                (s, ex) => s + ex.targetSets.reduce((ss, st) => ss + (st.weight || 0) * (st.reps || 0), 0),
                0,
              );
              const knownRest = work
                .map((ex) => validPlanRestSec(ex.restSec))
                .filter((n): n is number => n !== undefined);
              // План без restSec не получает «~90с»: незаданный отдых не выдумываем.
              const avgRest =
                knownRest.length > 0 ? Math.round(knownRest.reduce((a, b) => a + b, 0) / knownRest.length) : null;
              return (
                <div style={{ ...CARD, marginTop: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                    onClick={() => setDayDetailsOpen((v) => !v)}
                    role="button"
                    aria-expanded={dayDetailsOpen}
                    aria-label={`Детали дня ${day.label}`}
                  >
                    <div style={LABEL}>
                      📋 Детали дня — {work.length} упр. · {ruCount(totalSets, RU_SETS)} · {volumeLabel(tonnage, units)}{' '}
                      · {avgRest != null ? `~${avgRest}с отдых` : 'отдых не задан'}
                    </div>
                    <span style={{ color: 'var(--text, #f8fafc)', fontSize: 11 }}>{dayDetailsOpen ? '▲' : '▼'}</span>
                  </div>
                  {dayDetailsOpen && (
                    <div style={{ marginTop: 2 }}>
                      {day.exercises.map((ex, ei) => {
                        const setsStr = ex.targetSets
                          .map(
                            (s, si) =>
                              (si === 0 ? '' : si === ex.targetSets.length - 1 ? ' × ' : ' · ') + targetRepsLabel(s),
                          )
                          .join('');
                        const firstW = ex.targetSets[0]?.weight;
                        const rirStr = ex.targetSets[0]?.rir;
                        const plates = firstW ? formatPlates(firstW, ex.name, units) : '';
                        return (
                          <div key={ei} style={{ ...ROW, gap: 8, alignItems: 'flex-start' }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', fontWeight: 600 }}>
                                {ex.name}
                                {ex.supersetGroup != null && (
                                  <span
                                    style={{
                                      fontSize: 9,
                                      marginLeft: 6,
                                      padding: '1px 5px',
                                      borderRadius: 4,
                                      background: 'var(--surface-2, #181d26)',
                                      color: 'var(--accent-purple, #a78bfa)',
                                      fontWeight: 800,
                                    }}
                                    title="Суперсет: упражнения пары выполняются без отдыха между ними"
                                  >
                                    🔗 {ex.supersetSlot === 1 ? 'B' : 'A'}
                                    {ex.supersetGroup}
                                  </span>
                                )}
                                {(() => {
                                  const t = ex.targetSets[ex.targetSets.length - 1]?.technique;
                                  const lbl = techniqueLabel(t);
                                  return lbl ? (
                                    <span
                                      style={{
                                        fontSize: 9,
                                        marginLeft: 6,
                                        color: 'var(--danger, #ff4757)',
                                        fontWeight: 700,
                                      }}
                                      title={
                                        techniqueChainParts(
                                          {
                                            workSets: ex.targetSets.map((s) => ({
                                              reps: s.reps,
                                              weight: s.weight,
                                              rir: s.rir,
                                              technique: s.technique,
                                            })),
                                          },
                                          undefined,
                                          units,
                                        )?.parts.join(' → ') || lbl
                                      }
                                    >
                                      💥 {lbl}
                                    </span>
                                  ) : null;
                                })()}
                              </div>
                              <div style={{ fontSize: 9, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>
                                {ex.muscleGroup || ex.group || ''}
                                {plates ? ` · ${plates}` : ''}
                              </div>
                            </div>
                            <div style={{ fontSize: 10, color: ACCENT, fontWeight: 700, whiteSpace: 'nowrap' }}>
                              {ex.targetSets.length}×{setsStr}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>
                              {firstW ? withUnit(firstW, units) : 'вес тела'}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>
                              RIR {rirStr ?? '—'}
                            </div>
                            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', whiteSpace: 'nowrap' }}>
                              {validPlanRestSec(ex.restSec) !== undefined ? `~${ex.restSec}с` : 'отдых —'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

          {/* Психология: протокол дня (до начала тренировки) */}
          <MindsetPreSessionCard focus={focus} dayLabel={day.label} />

          {/* Мобильность: ежедневная рутина + подготовка зон (до разминки) */}
          <MobilitySessionPanel />
        </div>
      )}

      {phase === 'warmup' && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* ── Красивая шапка разминки ── */}
          {(() => {
            const total = warmupBlocks.reduce((s, b) => s + b.exercises.length, 0);
            const done = Object.values(warmupDone).filter(Boolean).length;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            const totalSec = warmupBlocks.reduce((s, b) => s + (b.durationSec || 0), 0);
            const mins = totalSec > 0 ? Math.round((totalSec / 60) * 10) / 10 : 0;
            const isDone = pct === 100;
            return (
              <div
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  borderRadius: 'var(--ath-radius, 14px)',
                  padding: '14px 14px 12px',
                  background: isDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--warning, #ffa502)'}`,
                  boxShadow: isDone ? 'none' : 'none',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: -18,
                    right: -18,
                    width: 96,
                    height: 96,
                    borderRadius: 96,
                    background: `radial-gradient(circle, ${isDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--warn-soft, rgba(255,165,2,0.14))'}, transparent 70%)`,
                    pointerEvents: 'none',
                  }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                    position: 'relative',
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: isDone
                            ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                            : 'var(--warning, #ffa502)',
                          color: 'var(--text, #f8fafc)',
                          fontSize: 16,
                          fontWeight: 800,
                          boxShadow:
                            'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                          flexShrink: 0,
                        }}
                      >
                        {isDone ? '✓' : '🔥'}
                      </span>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1 }}>
                          Разминка · {day.label}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 1, lineHeight: 1.2 }}>
                          {warmupBlocks.length} блока · {total} пунктов · {mins} мин · группы дня учтены
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: 999,
                          background: isDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                          color: isDone ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                          border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                        }}
                      >
                        {done}/{total} пунктов
                      </span>
                    </div>
                  </div>
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: 28,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      position: 'relative',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        inset: 4,
                        borderRadius: 24,
                        background: `conic-gradient(${isDone ? 'var(--accent, #00e68a)' : 'var(--warning, #ffa502)'} ${pct * 3.6}deg, var(--surface-3, #202733) 0deg)`,
                        mask: 'radial-gradient(circle 18px at center, transparent 18px, black 19px)',
                        WebkitMask: 'radial-gradient(circle 18px at center, transparent 18px, black 19px)',
                      }}
                    />
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 800,
                        color: isDone ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                      }}
                    >
                      {pct}%
                    </span>
                  </div>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 3,
                    background: 'var(--surface-3, #202733)',
                    overflow: 'hidden',
                    marginTop: 10,
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      borderRadius: 3,
                      background: isDone
                        ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                        : 'var(--warning, #ffa502)',
                      transition: 'width 0.4s ease',
                      boxShadow: isDone ? 'none' : 'none',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
                  {(['quick', 'standard', 'full'] as WarmupMode[]).map((modeOpt) => {
                    const active = warmupMode === modeOpt;
                    const cfg =
                      modeOpt === 'quick'
                        ? {
                            label: '⚡ Быстро',
                            sub: '5 мин',
                            color: 'var(--warning, #ffa502)',
                            bg: 'var(--warn-soft, rgba(255,165,2,0.14))',
                            border: 'var(--warning, #ffa502)',
                          }
                        : modeOpt === 'standard'
                          ? {
                              label: '⚖️ Стандарт',
                              sub: '9 мин',
                              color: 'var(--accent, #00e68a)',
                              bg: 'var(--accent-soft, rgba(0,230,138,0.14))',
                              border: 'var(--accent-line, rgba(0,230,138,0.45))',
                            }
                          : {
                              label: '🎯 Полная',
                              sub: '14 мин',
                              color: 'var(--accent-purple, #a78bfa)',
                              bg: 'var(--surface-2, #181d26)',
                              border: 'var(--accent-purple, #a78bfa)',
                            };
                    return (
                      <button
                        key={modeOpt}
                        onClick={() => {
                          setWarmupMode(modeOpt);
                          try {
                            localStorage.setItem('he_warmup_mode', modeOpt);
                          } catch {}
                          if (phase !== 'warmup' || !day || !Array.isArray(day.exercises)) return;
                          const riskFlags2: Record<string, string> = {};
                          if (profile.injuries?.length) {
                            profile.injuries.forEach((inj) => {
                              const mm = inj.muscle?.toLowerCase() || '';
                              if (mm.includes('колен') || mm.includes('knee')) riskFlags2['knee'] = 'high';
                              if (mm.includes('плеч') || mm.includes('shoulder')) riskFlags2['shoulder'] = 'high';
                              if (
                                mm.includes('спин') ||
                                mm.includes('поясн') ||
                                mm.includes('back') ||
                                mm.includes('lumbar')
                              )
                                riskFlags2['back'] = 'high';
                            });
                          }
                          const techniqueIssues2: string[] = profile.weakPoints?.length
                            ? profile.weakPoints
                                .map((w) => {
                                  const wp = String(w).toLowerCase();
                                  if (wp.includes('back') || wp.includes('поясн') || wp === 'core')
                                    return 'rounding_back';
                                  if (wp.includes('knee') || wp.includes('колен')) return 'knee_valgus';
                                  if (wp.includes('shoulder') || wp.includes('плеч')) return 'tight_shoulders';
                                  if (wp.includes('hip') || wp.includes('бёдр') || wp.includes('таз'))
                                    return 'tight_hips';
                                  if (wp.includes('ankle') || wp.includes('голеност')) return 'tight_ankles';
                                  if (wp.includes('chest') || wp.includes('груд')) return 'tight_chest';
                                  return '';
                                })
                                .filter(Boolean)
                            : [];
                          const inp: WarmupInput = {
                            sessionFocus: focus,
                            primaryExercises: day.exercises.map((ex) => ex.name),
                            primaryWeights: day.exercises.map(
                              (ex) =>
                                (Array.isArray(ex.targetSets) && ex.targetSets[0]?.weight
                                  ? Number(ex.targetSets[0].weight)
                                  : null) as any,
                            ),
                            riskFlags: riskFlags2,
                            techniqueIssues: techniqueIssues2,
                            fatigueLevel: profile.fatigue / 10,
                            equipmentAvailable: profile.equipment,
                            targetGroups: Array.from(
                              new Set(day.exercises.map((ex) => ex.muscleGroup || '').filter(Boolean)),
                            ),
                            mode: modeOpt,
                          };
                          setWarmupBlocks(generateWarmup(inp));
                          setWarmupDone({});
                          setWarmupTimer(null);
                        }}
                        style={{
                          minHeight: 44,
                          flex: 1,
                          minWidth: 72,
                          padding: '5px 6px',
                          borderRadius: 9,
                          cursor: 'pointer',
                          fontSize: 9,
                          fontWeight: 700,
                          background: active ? cfg.bg : 'var(--surface-2, #181d26)',
                          color: active ? cfg.color : 'var(--text-dim, rgba(248,250,252,0.68))',
                          border: `1px solid ${active ? cfg.border : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 1,
                        }}
                      >
                        <span>{cfg.label}</span>
                        <span style={{ fontSize: 8, opacity: 0.85 }}>{cfg.sub}</span>
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.3 }}>
                  Отмечайте пункты по ходу · разминка пишется в дневник при переходе к основной части ·{' '}
                  {isDone ? 'отлично — все пункты отмечены!' : 'минимум: 50% для хорошей готовности'}
                </div>
              </div>
            );
          })()}

          {/* ── Блоки разминки — красивые карточки ── */}
          {/* Разминка — по желанию: главный шаг — основная часть. Кнопка стояла
              в самом низу списка блоков, и до неё надо было листать всю разминку. */}
          <div data-pl="warmup-cta" style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              data-act="warmup-to-main"
              onClick={startMain}
              style={{
                minHeight: 44,
                ...BTN,
                flex: 1,
                background: 'var(--warning, #ffa502)',
                color: 'var(--text, #f8fafc)',
                boxShadow: 'none',
              }}
            >
              🚀 К основной части
            </button>
            <button
              type="button"
              data-act="warmup-all-done"
              onClick={() => {
                const next: Record<string, boolean> = {};
                warmupBlocks.forEach((b, i) =>
                  b.exercises.forEach((_, j) => {
                    next[`w_${i}_${j}`] = true;
                  }),
                );
                setWarmupDone(next);
              }}
              style={{
                minHeight: 44,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                color: 'var(--accent, #00e68a)',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
              }}
            >
              ✓ Всё готово
            </button>
          </div>
          {warmupBlocks.map((b, i) => {
            const meta =
              b.type === 'general'
                ? {
                    icon: '🏃',
                    title: 'Общая разминка',
                    color: 'var(--accent-cyan, #38bdf8)',
                    bg: 'var(--info-soft, rgba(56,189,248,0.14))',
                    border: 'var(--accent-cyan, #38bdf8)',
                    desc: 'Пульс + кровоток',
                  }
                : b.type === 'mobility'
                  ? {
                      icon: '🤸',
                      title: 'Суставы + зоны',
                      color: 'var(--warning, #ffa502)',
                      bg: 'var(--warn-soft, rgba(255,165,2,0.14))',
                      border: 'var(--warning, #ffa502)',
                      desc: 'Подвижность целевых суставов и мышц',
                    }
                  : b.type === 'activation'
                    ? {
                        icon: '⚡',
                        title: 'Активация',
                        color: 'var(--accent, #00e68a)',
                        bg: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        border: 'var(--accent-line, rgba(0,230,138,0.45))',
                        desc: 'Включение каждой рабочей группы',
                      }
                    : {
                        icon: '🏋️',
                        title: 'Подводящие подходы',
                        color: 'var(--accent-purple, #a78bfa)',
                        bg: 'var(--surface-2, #181d26)',
                        border: 'var(--accent-purple, #a78bfa)',
                        desc: 'К рабочим весам · техника',
                      };
            const total = b.exercises.length;
            const done = b.exercises.filter((_, j) => warmupDone[`w_${i}_${j}`]).length;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            const allDone = done === total && total > 0;
            const collapsed = allDone && !warmupOpen[i];
            return (
              <div
                key={i}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  borderRadius: 'var(--ath-radius, 14px)',
                  padding: '10px 10px 8px',
                  background: allDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : PLAYER_SURFACE,
                  border: `1px solid ${allDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : meta.border}`,
                  borderLeft: `3px solid ${allDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : meta.color}`,
                  boxShadow: allDone
                    ? 'none'
                    : 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 2,
                    background: `var(--surface-subtle, rgba(255,255,255,0.045))`,
                    opacity: allDone ? 0.9 : 0.65,
                  }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 8,
                    marginBottom: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: allDone
                          ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                          : `var(--surface-2, #181d26)`,
                        color: 'var(--text, #f8fafc)',
                        fontSize: 14,
                        flexShrink: 0,
                        boxShadow: 'none',
                      }}
                    >
                      {allDone ? '✓' : meta.icon}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          color: allDone ? 'var(--accent, #00e68a)' : meta.color,
                          lineHeight: 1,
                        }}
                      >
                        {meta.title}
                      </div>
                      <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', lineHeight: 1.2 }}>{meta.desc}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: 8,
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: allDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : meta.bg,
                        color: allDone ? 'var(--accent, #00e68a)' : meta.color,
                        border: `1px solid ${allDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : meta.border}`,
                      }}
                    >
                      ⏱ {b.durationSec}с
                    </span>
                    <span
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        padding: '3px 7px',
                        borderRadius: 999,
                        background: allDone ? 'var(--accent, #00e68a)' : 'var(--surface-2, #181d26)',
                        color: allDone ? 'var(--accent-contrast, #06281c)' : 'var(--text, #f8fafc)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      {done}/{total}
                    </span>
                    {allDone && (
                      <button
                        type="button"
                        data-act="warmup-toggle"
                        aria-expanded={!collapsed}
                        onClick={() => setWarmupOpen((o) => ({ ...o, [i]: !o[i] }))}
                        style={{
                          minHeight: 44,
                          fontSize: 9,
                          fontWeight: 700,
                          padding: '3px 7px',
                          borderRadius: 999,
                          cursor: 'pointer',
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        {collapsed ? 'Развернуть' : 'Свернуть'}
                      </button>
                    )}
                  </div>
                </div>
                {!collapsed && (
                  <>
                    {b.notes && (
                      <div
                        style={{
                          fontSize: 9,
                          color: 'var(--text, #f8fafc)',
                          lineHeight: 1.35,
                          marginBottom: 7,
                          padding: '5px 8px',
                          borderRadius: 8,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        <span style={{ color: meta.color, fontWeight: 700 }}>ℹ </span>
                        {localizeKgText(b.notes, units)}
                      </div>
                    )}
                    <div
                      style={{
                        height: 3,
                        borderRadius: 2,
                        background: 'var(--surface-2, #181d26)',
                        overflow: 'hidden',
                        marginBottom: 7,
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${pct}%`,
                          borderRadius: 2,
                          background: allDone ? 'var(--accent, #00e68a)' : meta.color,
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                    <ul
                      style={{
                        padding: 0,
                        margin: 0,
                        listStyle: 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {b.exercises.map((ex, j) => {
                        const isDone = warmupDone[`w_${i}_${j}`];
                        const isSpecific = 'intensityPct' in ex && (ex as any).intensityPct;
                        const label = isSpecific ? warmupSpecificLabel(ex.exerciseId) : warmupLabel(ex.exerciseId);
                        const dose = isSpecific
                          ? `${(ex as any).intensityPct}% · ${ex.sets}×${ex.reps}`
                          : `${ex.sets}×${ex.reps}`;
                        return (
                          <li key={j} style={{ listStyle: 'none' }}>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
                              <button
                                type="button"
                                data-warmup-item={`${i}_${j}`}
                                aria-pressed={isDone}
                                aria-label={`${label} — ${isDone ? 'выполнено, нажать чтобы отменить' : 'отметить выполнение'}`}
                                onClick={() => {
                                  hapticImpact(isDone ? 'light' : 'medium');
                                  toggleWarmup(i, j);
                                }}
                                style={{
                                  minHeight: 44,
                                  flex: 1,
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 10,
                                  padding: '9px 10px',
                                  borderRadius: 'var(--ath-radius, 14px)',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                  minWidth: 0,
                                  background: isDone
                                    ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                    : 'var(--surface-2, #181d26)',
                                  border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                                  borderLeft: `3px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : meta.color}`,
                                  boxShadow: isDone
                                    ? 'none'
                                    : 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                                  opacity: isDone ? 0.92 : 1,
                                  transition: 'all 0.22s ease',
                                  position: 'relative',
                                  overflow: 'hidden',
                                }}
                              >
                                <span
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 9,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    marginTop: 1,
                                    background: isDone
                                      ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                                      : `var(--surface-2, #181d26)`,
                                    color: 'var(--text, #f8fafc)',
                                    fontSize: 12,
                                    fontWeight: 800,
                                    boxShadow: 'none',
                                  }}
                                >
                                  {isDone ? '✓' : j + 1}
                                </span>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                  <span
                                    style={{
                                      fontSize: 11.5,
                                      fontWeight: isDone ? 600 : 700,
                                      color: isDone
                                        ? 'var(--text-secondary, rgba(248,250,252,0.82))'
                                        : 'var(--text, #f8fafc)',
                                      textDecoration: isDone ? 'line-through' : 'none',
                                      lineHeight: 1.35,
                                      display: 'block',
                                      wordBreak: 'break-word',
                                    }}
                                  >
                                    {label}
                                  </span>
                                  <span
                                    style={{
                                      display: 'flex',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                      alignItems: 'center',
                                      marginTop: 4,
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: 9,
                                        fontWeight: 800,
                                        padding: '2px 7px',
                                        borderRadius: 999,
                                        background: isDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : meta.bg,
                                        color: isDone ? 'var(--accent, #00e68a)' : meta.color,
                                        border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : meta.border}`,
                                      }}
                                    >
                                      {dose}
                                    </span>
                                    {'note' in ex && (ex as any).note && (
                                      <span
                                        style={{
                                          fontSize: 9,
                                          color: isDone
                                            ? 'var(--text-muted, rgba(248,250,252,0.58))'
                                            : 'var(--text-dim, rgba(248,250,252,0.68))',
                                          wordBreak: 'break-word',
                                          lineHeight: 1.3,
                                        }}
                                      >
                                        {localizeKgText(String((ex as any).note), units)}
                                      </span>
                                    )}
                                  </span>
                                </span>
                                <span
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 28,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    marginTop: 1,
                                    background: isDone ? 'var(--accent, #00e68a)' : 'var(--surface-2, #181d26)',
                                    color: isDone
                                      ? 'var(--accent-contrast, #06281c)'
                                      : 'var(--text-faint, rgba(248,250,252,0.48))',
                                    border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                                    fontSize: 11,
                                    fontWeight: 800,
                                    boxShadow: isDone ? 'none' : 'none',
                                    transition: 'all 0.2s',
                                  }}
                                >
                                  {isDone ? '✓' : '○'}
                                </span>
                              </button>
                              {(() => {
                                if (isDone) return null;
                                const isActive = warmupTimer && warmupTimer.i === i && warmupTimer.j === j;
                                if (isActive) {
                                  return (
                                    <ItemCountdownTimer
                                      timer={warmupTimer!}
                                      variant="warmup"
                                      onComplete={() => {
                                        setWarmupDone((prev) => ({ ...prev, [`w_${i}_${j}`]: true }));
                                        setWarmupTimer(null);
                                      }}
                                    />
                                  );
                                }
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      hapticImpact('light');
                                      setWarmupTimer({ i, j, endsAt: Date.now() + 30_000, total: 30 });
                                    }}
                                    style={{
                                      minHeight: 44,
                                      alignSelf: 'center',
                                      padding: '7px 9px',
                                      borderRadius: 'var(--ath-radius-sm, 10px)',
                                      fontSize: 10,
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      background: 'var(--surface-3, #202733)',
                                      color: 'var(--text, #f8fafc)',
                                      flexShrink: 0,
                                    }}
                                    aria-label={`Таймер 30с для ${label}`}
                                  >
                                    ⏱ 30с
                                  </button>
                                );
                              })()}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
                {total > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const all = b.exercises.every((_, j) => warmupDone[`w_${i}_${j}`]);
                      const next: Record<string, boolean> = { ...warmupDone };
                      b.exercises.forEach((_, j) => {
                        next[`w_${i}_${j}`] = !all;
                      });
                      setWarmupDone(next);
                    }}
                    style={{
                      minHeight: 44,
                      marginTop: 7,
                      width: '100%',
                      padding: '6px 10px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      fontSize: 9,
                      fontWeight: 700,
                      background:
                        done === total ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      color: done === total ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                      border: `1px solid ${done === total ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    }}
                  >
                    {done === total ? '↩ Сбросить блок' : `✓ Отметить весь блок (${total})`}
                  </button>
                )}
              </div>
            );
          })}

          <SkipBar
            reasons={WARMUP_SKIP_REASONS}
            label="разминку"
            onSkip={(reason) => {
              skipWarmupReasonRef.current = reason;
              startMain();
            }}
          />
          <div
            style={{ fontSize: 9, color: 'var(--text, #f8fafc)', textAlign: 'center', lineHeight: 1.3, marginTop: 2 }}
          >
            Активация подбирается под группы дня — каждая рабочая мышца получает мобильность и «включение» · без ленты —
            bodyweight-замены уже включены · подводящие — с весом в подсказке (~{weightUnitLabel(units)})
          </div>
        </div>
      )}

      {phase === 'main' && session && focusMode && day && (
        <FocusOverlay>
          <FocusSessionView
            day={day}
            loggedSets={focusLoggedSets}
            currentExIdx={currentExIdx}
            setValues={vals}
            prefill={prefill}
            vel={vel}
            mmcVals={mmcVals}
            exerciseBests={focusBestsRecord}
            clock={sessionClock}
            sessionPaused={sessionPaused}
            restClock={restClock}
            restSourceLabel={restSourceLabel}
            restCountMode={restCountMode}
            onSetRestCountMode={(mode) => {
              if (mode === restCountMode) return;
              setRestCountMode(mode);
              // Смена режима не должна переинтерпретировать уже идущий отсчёт
              // (endAt как startedAt) — текущий отдых аккуратно сбрасываем,
              // включая секундомер на паузе в первую секунду (0 с).
              if (timerRunning || restPausedSec > 0 || (restCountMode === 'stopwatch' && timerExIdx >= 0)) {
                skipRestTimer();
              }
            }}
            gymProfile={gymProfile}
            weightStepFor={(name) => weightStepForExercise(name, gymProfile)}
            supersetExercises={supersetExercises}
            vbtIntent={vbtIntent}
            readinessLevel={(readinessToday?.verdict?.level as 'green' | 'yellow' | 'red' | undefined) || 'green'}
            swapInfoFor={focusSwapInfoFor}
            livePr={livePr}
            onDismissLivePr={() => setLivePr(null)}
            liveHr={focusLiveHr.state}
            onHrRequestAccess={focusLiveHr.requestAccess}
            onPatchSet={patchFocusSet}
            onUpdateLoggedSetMeta={updateLoggedSetMeta}
            onLogSet={(ei, si, ov) => logOne(ei, si, ov)}
            onDeleteSet={(ei, si) => deleteSet(ei, si)}
            onSkipExercise={(ei) => skipExercise(ei)}
            onAddSet={(ei) => addExtraSet(ei, false)}
            onDuplicateLastSet={(ei) => addExtraSet(ei, true)}
            onReorder={(ei, dir) => reorderExercise(ei, dir)}
            onAddExercise={(input) => addExtraExercise(input)}
            onSwapPick={(ei, pick) => applyExerciseSwap(ei, pick)}
            onSwapPickInPlan={(ei, pick) => {
              const ex = day?.exercises?.[ei];
              if (ex && !ex.isExtra) requestPlanExerciseReplace(ex.name, pick);
            }}
            onSwapRevert={(ei) => revertExerciseSwap(ei)}
            onRestDelta={(delta) => adjustRestBy(delta)}
            getExerciseRestOverride={(ei) => getExerciseRestOverride(ei)}
            onSetExerciseRest={(ei, seconds) => setExerciseRestFor(ei, seconds)}
            onSkipRest={skipRestTimer}
            onTogglePause={toggleSessionPause}
            onOpenFullMode={() => setFocusMode(false)}
            onFinish={() => exitSession(true)}
            onGymProfileChanged={(profile) => {
              setGymProfile(profile);
              widgetPushRef.current = 0;
              pushWorkoutAndTrainingWidgets();
            }}
            onPatchVelocity={(keyName, value) => {
              setVel((prev) => {
                const next = { ...prev };
                if (Number.isFinite(value) && value > 0) next[keyName] = value;
                else delete next[keyName];
                return next;
              });
              // Ручная правка скорости снимает метку «из видео»: значение снова считается ручным (VL ok).
              setVelVideoQuality((prev) => {
                if (!(keyName in prev)) return prev;
                const next = { ...prev };
                delete next[keyName];
                return next;
              });
            }}
            onPatchMmc={(keyName, value) => setMMCVals((prev) => ({ ...prev, [keyName]: value }))}
            onChangeVbtIntent={(v) => setVbtIntent(v)}
          />
        </FocusOverlay>
      )}

      {phase === 'main' && session && !focusMode && (
        <div style={CARD}>
          <div
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
          >
            <div style={H}>🏃 {day.label}</div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                type="button"
                data-act="gym-profile-open"
                onClick={() => setGymProfileOpen(true)}
                style={{ ...BTN_GHOST, minHeight: 44, padding: '6px 10px', fontSize: 10, fontWeight: 700 }}
              >
                🏋️ {gymProfile.name}
              </button>
              <button style={{ ...BTN, minHeight: 44 }} onClick={() => exitSession(true)} title="Завершить тренировку">
                ⏹ Завершить
              </button>
            </div>
          </div>

          {/* общий прогресс сессии — «цифра дня» */}
          {(() => {
            if (!day || !Array.isArray(day.exercises)) return null;
            // Тот же счёт, что mainProgress: активаторы разминки в total не входят.
            const totalSets = mainProgress.totalSets;
            const doneSets = mainProgress.doneSets;
            const pct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
            const doneVol = day.exercises.reduce(
              (s, ex, ei) =>
                ex.warmupActivator
                  ? s
                  : s +
                    ex.targetSets.reduce((ss, t, si) => ss + (loggedSet[keyFor(ei, si)] ? t.weight * t.reps : 0), 0),
              0,
            );
            return (
              <div
                style={{
                  marginBottom: 8,
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                    <span
                      style={{
                        fontSize: 26,
                        fontWeight: 800,
                        color: pct === 100 ? 'var(--accent, #00e68a)' : ACCENT,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {pct}%
                    </span>
                    <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                      {doneSets}/{totalSets} подходов
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 10, fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                    <span>
                      ⚡ {volumeNumber(doneVol, units)} / {volumeLabel(planned.volume, units)}
                    </span>
                    <SessionTimerButton
                      clock={sessionClock}
                      onToggle={() => (sessionPaused ? resumeSession() : setSessionTimerRunning(!sessionTimerRunning))}
                    />
                    <button
                      type="button"
                      data-act="session-pause"
                      aria-pressed={sessionPaused}
                      aria-label={sessionPaused ? 'Продолжить тренировку' : 'Поставить тренировку на паузу'}
                      onClick={toggleSessionPause}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        minHeight: 44,
                        minWidth: 44,
                        padding: '6px 10px',
                        borderRadius: 999,
                        cursor: 'pointer',
                        background: sessionPaused ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'transparent',
                        color: sessionPaused ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)',
                        fontSize: 10,
                        fontWeight: 700,
                        border: sessionPaused
                          ? '1px solid var(--warning, #ffa502)'
                          : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                      }}
                    >
                      {sessionPaused ? '▶ Продолжить' : '⏸ Пауза'}
                    </button>
                  </div>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 3,
                    background: 'var(--surface-3, #202733)',
                    overflow: 'hidden',
                    marginTop: 6,
                  }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      borderRadius: 3,
                      background: pct === 100 ? 'var(--accent, #00e68a)' : 'var(--accent, #00e68a)',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })()}
          {/* Таймер отдыха уехал вместе с прошлым упражнением (мы прокрутили экран
                к следующему) — держим счётчик видимым строкой сверху. */}
          {timerRunning && timerExIdx >= 0 && timerExIdx !== currentExIdx && (
            <RestTimerStrip clock={restClock} onSkip={skipRestTimer} />
          )}
          {/* Всё закрыто — следующий шаг виден сразу, искать «Завершить» не нужно. */}
          {mainProgress.totalSets > 0 && mainProgress.doneSets === mainProgress.totalSets && (
            <button
              type="button"
              data-act="all-sets-done"
              onClick={() => {
                hapticImpact('medium');
                exitSession(false);
              }}
              style={{
                ...BTN,
                width: '100%',
                minHeight: 50,
                marginBottom: 8,
                fontSize: 13,
                background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                color: 'var(--accent-contrast, #06281c)',
                boxShadow: 'none',
              }}
            >
              ✓ Все подходы записаны — к заминке
            </button>
          )}
          {/* Объём: план/факт за сессию + недельный ориентир из канонического движка.
                Свёрнут: в зале важнее первый подход, аналитика не должна отодвигать его. */}
          <button
            type="button"
            data-act="volume-toggle"
            aria-expanded={volOpen}
            onClick={() => setVolOpen((v) => !v)}
            style={{
              minHeight: 44,
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 10,
              padding: '7px 10px',
              borderRadius: 'var(--ath-radius-sm, 10px)',
              cursor: 'pointer',
              background: 'var(--surface-2, #181d26)',
              border: '1px solid var(--accent-purple, #a78bfa)',
              color: 'var(--accent-purple, #a78bfa)',
              fontSize: 10,
              fontWeight: 800,
            }}
          >
            <span>📊 Объём: сессия и ориентир недели</span>
            <span style={{ opacity: 0.7 }}>{volOpen ? '▲' : '▼'}</span>
          </button>
          {volOpen &&
            (() => {
              const muscleSets: Record<string, { plan: number; done: number }> = {};
              day?.exercises?.forEach((ex, ei) => {
                // Активатор разминки — не рабочий объём мышцы дня.
                if (ex.warmupActivator) return;
                const g = String(ex.muscleGroup || '').trim();
                if (!g) return;
                const acc = muscleSets[g] || { plan: 0, done: 0 };
                ex.targetSets.forEach((_, si) => {
                  acc.plan += 1;
                  if (loggedSet[keyFor(ei, si)]) acc.done += 1;
                });
                muscleSets[g] = acc;
              });
              const muscles = Object.keys(muscleSets);
              if (muscles.length === 0) {
                return (
                  <div
                    style={{
                      marginBottom: 10,
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      fontSize: 10,
                      color: 'var(--text, #f8fafc)',
                      opacity: 0.6,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    У упражнений дня не указаны группы мышц — считать объём не по чему.
                  </div>
                );
              }
              // Сколько тренировочных дней в неделю — чтобы честно оценить недельный объём.
              const trainingDays = Math.max(
                1,
                (Array.isArray(days) ? days : []).filter((d) => Array.isArray(d?.exercises) && d.exercises.length > 0)
                  .length,
              );
              return (
                <div
                  style={{
                    marginBottom: 8,
                    padding: '8px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--accent-purple, #a78bfa)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                    <span
                      style={{
                        fontSize: 9,
                        fontWeight: 800,
                        color: 'var(--accent-purple, #a78bfa)',
                        letterSpacing: 0.3,
                        textTransform: 'uppercase',
                      }}
                    >
                      Объём: сессия и ориентир недели
                    </span>
                    <span style={{ fontSize: 8.5, color: 'var(--text, #f8fafc)', opacity: 0.6 }}>
                      ≈{trainingDays} трен./нед · прогноз по плану сессии ·{' '}
                      {(
                        {
                          beginner: 'новичок',
                          intermediate: 'средний',
                          advanced: 'опытный',
                          enhanced: 'усиленный',
                        } as Record<string, string>
                      )[profile.level] || 'средний'}{' '}
                      уровень
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {muscles.map((m) => {
                      const { plan, done } = muscleSets[m];
                      const lm = getVolumeLandmarks(profile.level || 'intermediate', m);
                      const weekly = plan * trainingDays;
                      const status = lm ? checkVolumeStatus(weekly, lm) : null;
                      const color = status ? VOLUME_STATUS_COLOR[status] : '#60a5fa';
                      const label = MUSCLE_LABELS[m as keyof typeof MUSCLE_LABELS] || MUSCLE_LABEL_RU[m] || m;
                      return (
                        <span
                          key={m}
                          title={`Недельный объём — прогноз: ${plan} подх. за сессию × ${trainingDays} трен./нед. Факт за сессию: ${done}/${plan}.`}
                          style={{
                            fontSize: 9,
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: `${color}18`,
                            color,
                            border: `1px solid ${color}40`,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <span style={{ fontWeight: 800 }}>{label}</span>
                          <span style={{ fontWeight: 700 }}>
                            {done}/{plan} подх.
                          </span>
                          {lm && status && (
                            <>
                              <span style={{ fontSize: 8, opacity: 0.8 }}>
                                ≈{weekly}/нед · {VOLUME_STATUS_LABEL[status]}
                              </span>
                              <span style={{ fontSize: 8, opacity: 0.6 }}>
                                MEV {lm.mev}·MAV {lm.mav}·MRV {lm.mrv}
                              </span>
                            </>
                          )}
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 6,
                              background: color,
                              boxShadow: 'none',
                            }}
                          />
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          {/* режимы суперсета и круга — современные карточки-кнопки */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span
              style={{
                fontSize: 9,
                fontWeight: 700,
                color: 'var(--text, #f8fafc)',
                letterSpacing: 0.3,
                textTransform: 'uppercase',
              }}
            >
              Режим
            </span>
            <button
              type="button"
              aria-pressed={supersetMode}
              onClick={() => {
                hapticImpact('light');
                toggleSupersetMode();
              }}
              style={{
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 11px',
                borderRadius: 999,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                border: supersetMode
                  ? '1px solid var(--warning, #ffa502)'
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: supersetMode ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                color: supersetMode ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)',
                boxShadow: supersetMode ? 'none' : 'none',
                transition: 'all 0.2s',
              }}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 7,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: supersetMode ? 'var(--warning, #ffa502)' : 'var(--surface-3, #202733)',
                  color: supersetMode ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                  fontSize: 10,
                }}
              >
                🔄
              </span>
              Суперсет {supersetMode ? '✓' : ''}
            </button>
            <button
              type="button"
              aria-pressed={circuitMode}
              onClick={() => {
                hapticImpact('light');
                toggleCircuitMode();
              }}
              style={{
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 11px',
                borderRadius: 999,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                border: circuitMode
                  ? '1px solid var(--accent-purple, #a78bfa)'
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: circuitMode ? 'var(--surface-2, #181d26)' : 'var(--surface-2, #181d26)',
                color: circuitMode ? 'var(--accent-purple, #a78bfa)' : 'var(--text, #f8fafc)',
                boxShadow: circuitMode ? 'none' : 'none',
                transition: 'all 0.2s',
              }}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 7,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: circuitMode ? 'var(--accent-purple, #a78bfa)' : 'var(--surface-3, #202733)',
                  color: circuitMode ? 'var(--text, #f8fafc)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                  fontSize: 10,
                }}
              >
                ⭕
              </span>
              Круг {circuitMode ? '✓' : ''}
            </button>
            <button
              type="button"
              aria-pressed={plateOpen}
              onClick={() => {
                hapticImpact('light');
                setPlateOpen((v) => !v);
              }}
              style={{
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 11px',
                borderRadius: 999,
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                border: plateOpen
                  ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                  : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: plateOpen ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                color: plateOpen ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                boxShadow: plateOpen ? 'none' : 'none',
                transition: 'all 0.2s',
              }}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 7,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: plateOpen ? 'var(--accent, #00e68a)' : 'var(--surface-3, #202733)',
                  color: plateOpen ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                  fontSize: 10,
                }}
              >
                🧮
              </span>
              Блины {plateOpen ? '✓' : ''}
            </button>
            {(supersetMode || circuitMode) && (
              <span
                style={{
                  fontSize: 9,
                  color: supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)',
                  fontWeight: 600,
                  background: supersetMode ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                  padding: '3px 8px',
                  borderRadius: 999,
                  border: `1px solid ${supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)'}`,
                }}
              >
                {supersetMode ? 'Выберите 2+ упражнения • короткий отдых' : 'Минимальный отдых между упражнениями'}
              </span>
            )}
          </div>

          {/* подсказки горячих клавиш */}
          {!isNativeApp() && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
              {[
                { key: 'Space', label: 'залогировать подход' },
                { key: 'R', label: 'таймер отдыха' },
              ].map((h) => (
                <span key={h.key} style={{ fontSize: 8, color: 'var(--text-faint, rgba(248,250,252,0.48))' }}>
                  <kbd
                    style={{
                      padding: '1px 4px',
                      borderRadius: 3,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      fontSize: 8,
                      fontFamily: 'monospace',
                    }}
                  >
                    {h.key}
                  </kbd>{' '}
                  {h.label}
                </span>
              ))}
            </div>
          )}

          {/* sRPE — под подходами: перед первым подходом он только мешал */}
          {/* 🧮 Калькулятор блинов: подкладка с выбором упражнения текущей сессии */}
          {plateOpen && (
            <div style={{ ...CARD, marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: ACCENT }}>🧮 Калькулятор блинов</div>
                <button
                  onClick={() => setPlateOpen(false)}
                  style={{
                    padding: '2px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: 'transparent',
                    color: 'var(--text, #f8fafc)',
                    cursor: 'pointer',
                    fontSize: 11,
                    minHeight: 44,
                  }}
                  aria-label="Закрыть калькулятор блинов"
                >
                  ✕
                </button>
              </div>
              <PlateCalcTab
                exerciseOptions={day.exercises.map((ex, ei) => ({
                  id: String(ei),
                  label: ex.name,
                  weight: ex.targetSets[0]?.weight || 0,
                }))}
                onApply={applyPlateWeight}
                applyLabel="✅ Применить к упражнению"
              />
            </div>
          )}
          {day.exercises.map((ex, ei) => {
            if (ex.warmupActivator) {
              // Разминочный активатор: в живую сессию не пишется (startMain его
              // пропускает), поэтому у строки нет редактора подходов, OK, техники
              // и удаления — только компактная подпись.
              return (
                <div
                  key={ei}
                  data-pl="warmup-activator"
                  style={{
                    marginTop: 8,
                    padding: '6px 10px',
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 8,
                    flexWrap: 'wrap',
                    borderTop: '1px solid var(--accent-cyan, #38bdf8)',
                  }}
                >
                  <span style={{ color: 'var(--accent-cyan, #38bdf8)', fontSize: 13, fontWeight: 700 }}>
                    🔥 {shownExerciseName(ex, ei)}
                  </span>
                  <span style={{ color: 'var(--text, #f8fafc)', fontSize: 11, opacity: 0.65 }}>({ex.muscleGroup})</span>
                  <span style={{ color: 'var(--accent-cyan, #38bdf8)', fontSize: 10, fontWeight: 700 }}>
                    Разминка · не входит в рабочий объём
                  </span>
                </div>
              );
            }
            // Есть ли у упражнения/сета плановый отдых — для подсказки, что явный
            // пресет перекрывает план (в режиме `plan` он бы взялся из плана).
            const hasPlanRest =
              typeof ex.restSec === 'number' || (ex.targetSets ?? []).some((s) => typeof s.restSeconds === 'number');
            return (
              <div
                key={ei}
                data-pl="ex-block"
                ref={(el) => {
                  exHeadRefs.current[ei] = el;
                }}
                style={{
                  marginTop: 8,
                  padding: '8px 0',
                  borderTop: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: supersetExercises.includes(ei)
                    ? supersetMode
                      ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                      : 'var(--surface-2, #181d26)'
                    : 'transparent',
                  borderRadius: supersetExercises.includes(ei) ? 8 : 0,
                  paddingLeft: supersetExercises.includes(ei) ? 8 : 0,
                  paddingRight: supersetExercises.includes(ei) ? 8 : 0,
                  // Автоскролл к следующему упражнению ставит шапку под липкую полосу фаз.
                  scrollMarginTop: 56,
                  // Слабые APK: браузер не рисует свёрнутые блоки вне вьюпорта, пока
                  // до них не доскроллят. Высота-заглушка не даёт layout jump.
                  contentVisibility: 'auto',
                  containIntrinsicSize: '220px',
                }}
              >
                {supersetMode || circuitMode ? (
                  <button
                    type="button"
                    aria-pressed={supersetExercises.includes(ei)}
                    aria-label={`${ex.name} — ${supersetExercises.includes(ei) ? 'убрать из' : 'добавить в'} ${supersetMode ? 'суперсет' : 'круг'}`}
                    onClick={() => {
                      hapticImpact('light');
                      toggleExerciseInSuperset(ei);
                    }}
                    style={{
                      minHeight: 44,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius, 14px)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      background: supersetExercises.includes(ei)
                        ? supersetMode
                          ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                          : 'var(--surface-2, #181d26)'
                        : 'var(--surface-2, #181d26)',
                      border: `1px solid ${supersetExercises.includes(ei) ? (supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                      borderLeft: `3px solid ${supersetExercises.includes(ei) ? (supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                      boxShadow: supersetExercises.includes(ei) ? (supersetMode ? 'none' : 'none') : 'none',
                      transition: 'all 0.2s',
                    }}
                  >
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        background: supersetExercises.includes(ei)
                          ? supersetMode
                            ? 'var(--warning, #ffa502)'
                            : 'var(--accent-purple, #a78bfa)'
                          : 'var(--surface-3, #202733)',
                        color: supersetExercises.includes(ei)
                          ? 'var(--text, #f8fafc)'
                          : 'var(--text-muted, rgba(248,250,252,0.58))',
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      {supersetExercises.includes(ei) ? '✓' : ei + 1}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span
                        style={{
                          color: 'var(--text, #f8fafc)',
                          fontSize: 13,
                          fontWeight: 700,
                          lineHeight: 1.2,
                          display: 'block',
                        }}
                      >
                        {shownExerciseName(ex, ei)}{' '}
                        <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 400, fontSize: 11 }}>
                          ({ex.muscleGroup})
                        </span>
                      </span>
                      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
                        {(() => {
                          const t = ex.targetSets[ex.targetSets.length - 1]?.technique;
                          const lbl = techniqueLabel(t);
                          return lbl ? (
                            <span style={{ fontSize: 9, color: 'var(--danger, #ff4757)', fontWeight: 700 }}>
                              💥 {lbl}
                            </span>
                          ) : null;
                        })()}
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: supersetExercises.includes(ei)
                              ? supersetMode
                                ? 'var(--warn-soft, rgba(255,165,2,0.14))'
                                : 'var(--surface-2, #181d26)'
                              : 'var(--text-faint, rgba(248,250,252,0.48))',
                            color: supersetExercises.includes(ei)
                              ? supersetMode
                                ? 'var(--warning, #ffa502)'
                                : 'var(--accent-purple, #a78bfa)'
                              : 'var(--text-muted, rgba(248,250,252,0.58))',
                            border: `1px solid ${supersetExercises.includes(ei) ? (supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                          }}
                        >
                          {supersetExercises.includes(ei)
                            ? supersetMode
                              ? '🔄 в суперсете'
                              : '⭕ в круге'
                            : supersetMode
                              ? 'нажать чтобы добавить в суперсет'
                              : 'нажать чтобы добавить в круг'}
                        </span>
                      </span>
                    </span>
                    <span
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        padding: '4px 8px',
                        borderRadius: 999,
                        background: supersetExercises.includes(ei)
                          ? supersetMode
                            ? 'var(--warning, #ffa502)'
                            : 'var(--accent-purple, #a78bfa)'
                          : 'var(--surface-2, #181d26)',
                        color: supersetExercises.includes(ei)
                          ? 'var(--text, #f8fafc)'
                          : 'var(--text-dim, rgba(248,250,252,0.68))',
                        border: `1px solid ${supersetExercises.includes(ei) ? (supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                      }}
                    >
                      {supersetExercises.includes(ei) ? '✓ выбрано' : '+'}
                    </span>
                  </button>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ color: 'var(--text, #f8fafc)', fontSize: 13, fontWeight: 600, flex: 1 }}>
                      {shownExerciseName(ex, ei)}{' '}
                      <span style={{ color: 'var(--text, #f8fafc)', fontWeight: 400 }}>({ex.muscleGroup})</span>
                      {shownExerciseName(ex, ei) !== ex.name && (
                        <span
                          data-pl="ex-swapped"
                          title={`План: ${ex.name}`}
                          style={{ fontSize: 9, marginLeft: 6, color: 'var(--accent, #00e68a)', fontWeight: 700 }}
                        >
                          ⇄ заменено: {ex.name}
                        </span>
                      )}
                      {(() => {
                        const t = ex.targetSets[ex.targetSets.length - 1]?.technique;
                        const lbl = techniqueLabel(t);
                        return lbl ? (
                          <span
                            style={{ fontSize: 9, marginLeft: 6, color: 'var(--danger, #ff4757)', fontWeight: 700 }}
                            title="Техника на последнем подходе"
                          >
                            💥 {lbl}
                          </span>
                        ) : null;
                      })()}
                      {(() => {
                        const plannedTempo = tempoText(ex.targetSets?.[0]?.tempo);
                        if (plannedTempo) {
                          return (
                            <span
                              style={{
                                fontSize: 10,
                                color: 'var(--text-faint, rgba(248,250,252,0.48))',
                                marginLeft: 6,
                              }}
                              title="Плановый темп упражнения"
                            >
                              ⏱ {plannedTempo}
                            </span>
                          );
                        }
                        const canonMuscle = normalizeBBMuscle(ex.muscle || ex.muscleGroup || '');
                        const isCompound = [
                          'chest',
                          'back',
                          'quads',
                          'hamstrings',
                          'shoulders',
                          'legs',
                          'glutes',
                        ].includes(canonMuscle);
                        const t = TEMPO_PRESETS[recommendTempo('hypertrophy', isCompound ? 'compound' : 'isolation')];
                        return (
                          <span
                            style={{ fontSize: 10, color: 'var(--text-faint, rgba(248,250,252,0.48))', marginLeft: 6 }}
                            title={t?.nameRu}
                          >
                            ⏱ {formatTempo(t?.tempo)}
                          </span>
                        );
                      })()}
                      {ex.warmupActivator && (
                        <span
                          style={{ fontSize: 10, marginLeft: 6, color: 'var(--accent-cyan, #38bdf8)', fontWeight: 700 }}
                        >
                          🔥 Активация (не в раб. объём)
                        </span>
                      )}
                      {ex.side && ex.side !== 'both' && (
                        <span
                          style={{ fontSize: 10, marginLeft: 6, color: 'var(--warning, #ffa502)', fontWeight: 700 }}
                        >
                          ↔ Слабая: {ex.side === 'left' ? 'левая' : 'правая'} первой
                        </span>
                      )}
                      {/* G6: техника плана — своей строкой, отдельно от заметки/статуса. */}
                      {ex.technique && (
                        <div
                          data-pl="ex-technique"
                          style={{
                            fontSize: 10,
                            color: 'var(--accent-cyan, #38bdf8)',
                            fontWeight: 600,
                            marginTop: 2,
                            lineHeight: 1.35,
                          }}
                        >
                          🎯 {localizeKgText(ex.technique, units).slice(0, 200)}
                        </div>
                      )}
                      {/* ROM (PROF modifyROM): структурные флаги RuntimeExercise — только валидные значения, без выдумок. */}
                      {(() => {
                        const romPause = Number(ex.pauseSeconds);
                        const hasPause = Number.isFinite(romPause) && romPause > 0;
                        if (!hasPause && ex.stretchPhase !== true) return null;
                        const romText =
                          ex.stretchPhase === true
                            ? hasPause
                              ? `пауза ${romPause} с в растянутой фазе`
                              : 'растянутая фаза с паузой'
                            : `пауза ${romPause} с`;
                        return (
                          <div
                            data-pl="ex-rom"
                            style={{
                              fontSize: 10,
                              color: 'var(--warning, #ffa502)',
                              fontWeight: 600,
                              marginTop: 2,
                              lineHeight: 1.35,
                            }}
                          >
                            🧬 ROM: {romText}
                          </div>
                        );
                      })()}
                      {(ex.progressionRule || ex.notes) && (
                        <div
                          style={{
                            fontSize: 10,
                            color: 'var(--text, #f8fafc)',
                            fontWeight: 400,
                            marginTop: 2,
                            lineHeight: 1.35,
                          }}
                        >
                          {ex.progressionRule ? <span>📈 {localizeKgText(ex.progressionRule, units)}</span> : null}
                          {ex.progressionRule && ex.notes ? ' · ' : null}
                          {ex.notes ? (
                            <span>
                              {localizeKgText(
                                ex.technique && ex.notes.startsWith(ex.technique)
                                  ? ex.notes.slice(ex.technique.length).replace(/^\s*[·|]\s*/, '')
                                  : ex.notes,
                                units,
                              ).slice(0, 180)}
                            </span>
                          ) : null}
                        </div>
                      )}
                      <button
                        type="button"
                        aria-expanded={!!techOpen[ex.name]}
                        onClick={() => {
                          hapticImpact('light');
                          setTechOpen((p) => ({ ...p, [ex.name]: !p[ex.name] }));
                        }}
                        style={{
                          minHeight: 44,
                          marginLeft: 6,
                          padding: '3px 8px',
                          borderRadius: 8,
                          fontSize: 9,
                          cursor: 'pointer',
                          border: techOpen[ex.name]
                            ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: techOpen[ex.name]
                            ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                            : 'var(--surface-2, #181d26)',
                          color: techOpen[ex.name] ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                          fontWeight: 600,
                        }}
                      >
                        📖 {techOpen[ex.name] ? 'Скрыть' : 'Техника'}
                      </button>
                      {!ex.warmupActivator && (
                        <button
                          type="button"
                          data-act="swap-exercise"
                          aria-label="Заменить упражнение"
                          aria-expanded={swapSheet?.ei === ei}
                          title="Заменить упражнение (план не меняется)"
                          onClick={() => {
                            hapticImpact('light');
                            setSwapSheet((prev) => (prev?.ei === ei ? null : { ei }));
                          }}
                          style={{
                            marginLeft: 6,
                            minWidth: 44,
                            minHeight: 44,
                            padding: '3px 8px',
                            borderRadius: 8,
                            fontSize: 14,
                            cursor: 'pointer',
                            border:
                              swapSheet?.ei === ei
                                ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                                : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            background:
                              swapSheet?.ei === ei
                                ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                : 'var(--surface-2, #181d26)',
                            color: swapSheet?.ei === ei ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                            fontWeight: 700,
                          }}
                        >
                          ⇄
                        </button>
                      )}
                      {techOpen[ex.name] &&
                        (() => {
                          const cat = EXERCISE_CATALOG.find(
                            (c) => (c.name || '').toLowerCase() === (ex.name || '').toLowerCase(),
                          );
                          const tech = cat?.technique;
                          if (!tech)
                            return (
                              <div
                                style={{
                                  marginTop: 6,
                                  padding: '6px 8px',
                                  borderRadius: 8,
                                  background: 'var(--surface-2, #181d26)',
                                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  fontSize: 10,
                                  color: 'var(--text, #f8fafc)',
                                }}
                              >
                                Нет данных по технике для «{ex.name}»
                              </div>
                            );
                          return (
                            <div
                              style={{
                                marginTop: 6,
                                padding: '8px 10px',
                                borderRadius: 8,
                                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                                fontSize: 10,
                                color: 'var(--text, #f8fafc)',
                                lineHeight: 1.5,
                              }}
                            >
                              <span style={{ color: 'var(--accent, #00e68a)', fontWeight: 700 }}>🎯 Техника:</span>{' '}
                              {tech}
                            </div>
                          );
                        })()}
                    </div>
                    {!(ei === currentExIdx || !!exOpen[ei]) && (
                      <button
                        type="button"
                        data-act="open-exercise"
                        onClick={() => {
                          hapticImpact('light');
                          setExOpen((p) => ({ ...p, [ei]: true }));
                        }}
                        style={{
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          fontSize: 10,
                          fontWeight: 700,
                          cursor: 'pointer',
                          flexShrink: 0,
                          minHeight: 44,
                        }}
                      >
                        ▶ Развернуть
                      </button>
                    )}
                  </div>
                )}

                {/* Замена упражнения: лист живёт внутри блока — план не переписывается. */}
                {swapSheet?.ei === ei && (
                  <ExerciseSwapSheet
                    original={ex.name}
                    group={normalizeBBMuscle(ex.muscle || ex.muscleGroup || '')}
                    taken={[
                      ...(day?.exercises || []).map((e, i) => (i === ei ? '' : shownExerciseName(e, i))),
                      ...(session?.exercises || []).map((e) => e.exerciseName),
                    ].filter(Boolean)}
                    swappedTo={swapTargetFor(session, ex.name)?.to}
                    revertLocked={rowLoggedSets(ex) > 0}
                    onPick={(pick) => applyExerciseSwap(ei, pick)}
                    onRevert={() => revertExerciseSwap(ei)}
                    onCancel={() => setSwapSheet(null)}
                  />
                )}

                {/* Замена после записанных подходов: старая работа остаётся под
                    плановым именем отдельной записью — показываем, что она цела. */}
                {(() => {
                  const to = swapTargetFor(session, ex.name)?.to;
                  if (!to) return null;
                  const kept = (session?.exercises || []).find((e) => e.exerciseName === ex.name)?.sets.length || 0;
                  if (kept <= 0) return null;
                  return (
                    <div
                      data-pl="ex-swap-kept"
                      style={{
                        marginTop: 4,
                        fontSize: 10,
                        color: 'var(--text-faint, rgba(248,250,252,0.48))',
                        lineHeight: 1.35,
                      }}
                    >
                      Ранее записано: {kept} подх. · {ex.name} (остаются в дневнике отдельно)
                    </div>
                  );
                })()}

                {/* индикатор прогресса упражнения */}
                <div style={{ display: 'flex', gap: 4, marginTop: 4, alignItems: 'center' }}>
                  {ex.targetSets.map((_, si) => (
                    <div
                      key={si}
                      style={{
                        width: 24,
                        height: 8,
                        borderRadius: 4,
                        background: loggedSet[keyFor(ei, si)] ? 'var(--accent, #00e68a)' : 'var(--surface-3, #202733)',
                        transition: 'background 0.3s ease',
                      }}
                    />
                  ))}
                  <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginLeft: 4 }}>
                    {ex.targetSets.filter((_, si) => loggedSet[keyFor(ei, si)]).length}/{ex.targetSets.length}
                  </span>
                </div>
                {(ei === currentExIdx || !!exOpen[ei]) && (
                  <MindsetApproachHint
                    focus={focus}
                    exerciseStarted={ex.targetSets.some((_, si) => !!loggedSet[keyFor(ei, si)])}
                  />
                )}
                {/* Свёрнутое упражнение: вместо редакторов — цель одной строкой. */}
                {!(ei === currentExIdx || !!exOpen[ei]) &&
                  (() => {
                    const t0 = ex.targetSets[0];
                    if (!t0) return null;
                    const tLast = ex.targetSets[ex.targetSets.length - 1];
                    const w = weightRangeNumber(t0.weight, tLast.weight, units);
                    return (
                      <div
                        data-pl="ex-summary"
                        style={{ fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.72, marginTop: 3 }}
                      >
                        цель {ex.targetSets.length}×{targetRepsLabel(t0)} · {w} {weightUnitLabel(units)}
                      </div>
                    );
                  })()}
                {/* Суперсет/круг — визуальная последовательность и отдых */}
                {(supersetMode || circuitMode) && supersetExercises.length > 1 && (
                  <div
                    style={{
                      marginTop: 6,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: supersetMode ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                      border: `1px solid ${supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)'}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)',
                        marginBottom: 4,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span>{supersetMode ? '🔄 Суперсет:' : '⭕ Круг:'}</span>
                      <span style={{ fontSize: 9, color: 'var(--text, #f8fafc)', opacity: 0.7 }}>
                        отдых {getSupersetRestTime()}с между упр.
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {supersetExercises.map((exIdx, order) => (
                        <span
                          key={exIdx}
                          style={{
                            fontSize: 9,
                            padding: '2px 8px',
                            borderRadius: 'var(--ath-radius, 14px)',
                            background:
                              exIdx === ei
                                ? supersetMode
                                  ? 'var(--warning, #ffa502)'
                                  : 'var(--accent-purple, #a78bfa)'
                                : 'var(--surface-3, #202733)',
                            color: exIdx === ei ? 'var(--accent-contrast, #06281c)' : 'var(--text, #f8fafc)',
                            fontWeight: exIdx === ei ? 800 : 600,
                            border:
                              exIdx === ei
                                ? `1px solid ${supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)'}`
                                : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                            boxShadow: exIdx === ei ? (supersetMode ? 'none' : 'none') : 'none',
                          }}
                        >
                          {order + 1}. {shownExerciseName(day?.exercises[exIdx], exIdx) || `Упр ${exIdx + 1}`}
                          {exIdx === ei && (
                            <span
                              style={{
                                marginLeft: 4,
                                color: supersetMode ? 'var(--warning, #ffa502)' : 'var(--text, #f8fafc)',
                              }}
                            >
                              ← ТЫ
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {ex.targetSets.map((t, si) => {
                  const k = keyFor(ei, si);
                  const a = vals[k] || {
                    weight: vbtOverride[k] ?? t.weight,
                    reps: t.reps,
                    rpe: 0,
                    rir: undefined,
                    tempo: undefined,
                  };
                  const plannedTempo = tempoText(t.tempo);
                  const logged = !!loggedSet[k];
                  // Заметка из уже записанного подхода: `actual` мог быть восстановлен
                  // без неё (виджет/продолжение), а показывать нужно то, что в дневнике.
                  const storedSet = (() => {
                    if (!logged) return undefined;
                    // Индекс сессии, а не дня: на активаторе/после split-замены они
                    // расходятся, и заметка бралась бы у другого упражнения.
                    const sIdx = sessionIdxForDay(ei);
                    const source = sIdx >= 0 ? session?.exercises?.[sIdx] : undefined;
                    return (source?.sets || []).find((st) => Number(st.setNumber) === si + 1);
                  })();
                  const setNote = String(a.notes ?? storedSet?.notes ?? '').trim();
                  // RIR, пришедший с виджета нулём без метки, — не «до отказа»: печатаем «нет данных».
                  const rirText = a.rirMissing === true ? ' · RIR —' : a.rir != null ? ` · RIR ${a.rir}` : '';
                  // Текущий подход — первый незаписанный (или раскрытый пользователем);
                  // остальные ждут строкой в очереди, а не полным редактором на весь экран.
                  const firstUnlogged = ex.targetSets.findIndex((_, si2) => !loggedSet[keyFor(ei, si2)]);
                  const isCurrent = (ei === currentExIdx || !!exOpen[ei]) && (si === firstUnlogged || !!openSet[k]);
                  const targetRPE = 10 - t.rir;
                  const dW = a.weight - t.weight;
                  const dR = a.reps - t.reps;
                  const rpeDelta = a.rpe > 0 ? a.rpe - targetRPE : 0;
                  const nextW =
                    a.rpe > 0
                      ? rpeDelta > 0
                        ? Math.max(0, a.weight - 2.5)
                        : rpeDelta < -1
                          ? a.weight + 2.5
                          : a.weight
                      : a.weight;
                  const nextR = a.rpe > 0 ? (rpeDelta > 1 ? Math.max(1, a.reps - 1) : a.reps) : a.reps;
                  const bestForEx = exerciseBests.get(normalizeExerciseName(shownExerciseName(ex, ei)));
                  const intensity = setIntensity(a.weight, a.reps, bestForEx);
                  // Записанный подход — одной строкой: степперы уже сделанных подходов
                  // в зале только удлиняют прокрутку до текущего сета.
                  if (logged && !editSet[k]) {
                    return (
                      <div key={si} style={{ ...ROW, flexWrap: 'nowrap', gap: 8, alignItems: 'center' }}>
                        <span style={{ color: 'var(--accent, #00e68a)', fontSize: 11, fontWeight: 800, width: 52 }}>
                          ✓ {si + 1}
                        </span>
                        <span style={{ color: 'var(--text, #f8fafc)', fontSize: 11, flex: 1, minWidth: 0 }}>
                          {withUnit(a.weight, units)} × {a.reps}
                          {rirText}
                          {a.rpe ? ` · RPE ${a.rpe}` : ''}
                          {(() => {
                            const hold = resolveSetHold(a, storedSet?.holdSec ?? t.holdSec);
                            return hold != null ? (
                              <span
                                data-pl="set-hold-logged"
                                title="Секунды удержания изометрии"
                                style={{ marginLeft: 4, color: 'var(--accent-cyan, #38bdf8)', fontWeight: 700 }}
                              >
                                ⏱ {hold}с
                              </span>
                            ) : null;
                          })()}
                          {setNote && (
                            <span
                              data-pl="set-note"
                              style={{
                                display: 'block',
                                color: 'var(--warning, #ffa502)',
                                fontSize: 10,
                                lineHeight: 1.35,
                              }}
                            >
                              📝 {setNote}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          data-act="delete-set"
                          aria-label={`Удалить подход ${si + 1}`}
                          title={`Удалить подход ${si + 1}`}
                          onClick={() => deleteSet(ei, si)}
                          style={{
                            minHeight: 44,
                            width: 44,
                            height: 44,
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderRadius: 8,
                            border: '1px solid var(--danger, #ff4757)',
                            background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                            color: 'var(--danger, #ff4757)',
                            fontSize: 15,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          🗑
                        </button>
                        <button
                          type="button"
                          data-act="edit-set"
                          onClick={() => setEditSet((p) => ({ ...p, [k]: true }))}
                          style={{
                            minHeight: 44,
                            padding: '4px 10px',
                            borderRadius: 8,
                            border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                            background: 'var(--surface-2, #181d26)',
                            color: 'var(--text, #f8fafc)',
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          ✎ Изменить
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={si}
                      style={{ ...ROW, flexWrap: 'wrap', gap: 6, ...(isCurrent ? {} : { display: 'none' }) }}
                    >
                      <span style={{ color: 'var(--text, #f8fafc)', fontSize: 11, width: 52 }}>Сет {si + 1}</span>
                      <span style={{ color: 'var(--text, #f8fafc)', fontSize: 11, width: 90 }}>
                        цель {unitLessWeight(t.weight, units)}
                        {weightUnitLabel(units)}×{targetRepsLabel(t)}@RIR{t.rir}
                      </span>
                      {/* G2: %1RM — цель плана, кг не пересчитываем; G15: целевая скорость (не факт). */}
                      {t.pct != null && (
                        <span
                          data-pl="set-pct"
                          title="Цель плана в % от 1RM"
                          style={{ fontSize: 10, color: 'var(--info, #1e90ff)', fontWeight: 700 }}
                        >
                          🎯 {t.pct}% 1RM
                        </span>
                      )}
                      {t.targetVelocity != null && (
                        <span
                          data-pl="set-target-velocity"
                          title="Целевая скорость штанги (VBT) — ориентир, не измерение"
                          style={{ fontSize: 10, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}
                        >
                          ≈ {t.targetVelocity} м/с
                        </span>
                      )}
                      {t.technique && (
                        <span
                          style={{ fontSize: 10, color: 'var(--danger, #ff4757)', fontWeight: 700 }}
                          title={
                            techniqueChainParts(
                              {
                                workSets: [
                                  {
                                    reps: t.reps,
                                    weight: t.weight,
                                    rir: t.rir,
                                    technique: t.technique,
                                  },
                                ],
                              },
                              undefined,
                              units,
                            )?.parts.join(' → ') || ''
                          }
                        >
                          💥 {techniqueLabel(t.technique)}
                        </span>
                      )}
                      {t.weight > 0 && (
                        <span
                          style={{
                            fontSize: 9,
                            color: 'var(--text-faint, rgba(248,250,252,0.48))',
                            width: '100%',
                            paddingLeft: 52,
                          }}
                        >
                          🏋️ {formatPlates(t.weight, ex.name, units)}
                        </span>
                      )}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
                        {/* Предыдущая сессия — инлайн сравнение */}
                        {(() => {
                          const prev = last;
                          if (!prev) return null;
                          const prevEx = prev.exercises.find(
                            (e) => e.exerciseName.toLowerCase() === ex.name.toLowerCase(),
                          );
                          if (!prevEx || !prevEx.sets.length) return null;
                          const lastSet = prevEx.sets[prevEx.sets.length - 1];
                          const prev1RM = Math.round(lastSet.weightKg * (1 + lastSet.reps / 30));
                          const target1RM = Math.round(t.weight * (1 + t.reps / 30));
                          const wDiff = lastSet.weightKg - t.weight;
                          const rDiff = lastSet.reps - t.reps;
                          return (
                            <div
                              style={{
                                padding: '6px 8px',
                                borderRadius: 8,
                                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                                border: '1px solid var(--info, #1e90ff)',
                                fontSize: 10,
                              }}
                            >
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                <span style={{ color: 'var(--info, #1e90ff)', fontWeight: 700 }}>
                                  📅 {prev.date} · {prevEx.sets.length} подх.
                                </span>
                                <span
                                  style={{
                                    color:
                                      wDiff === 0
                                        ? 'var(--text, #f8fafc)'
                                        : wDiff > 0
                                          ? 'var(--accent, #00e68a)'
                                          : 'var(--warning, #ffa502)',
                                  }}
                                >
                                  вес {wDiff > 0 ? '+' : ''}
                                  {unitLessWeight(wDiff, units)}
                                  {weightUnitLabel(units)}
                                </span>
                                <span
                                  style={{
                                    color:
                                      rDiff === 0
                                        ? 'var(--text, #f8fafc)'
                                        : rDiff > 0
                                          ? 'var(--accent, #00e68a)'
                                          : 'var(--warning, #ffa502)',
                                  }}
                                >
                                  повт {rDiff > 0 ? '+' : ''}
                                  {rDiff}
                                </span>
                                <span style={{ color: 'var(--text, #f8fafc)' }}>RPE {lastSet.rpe}</span>
                                <span style={{ color: 'var(--info, #1e90ff)', fontWeight: 600 }}>
                                  1RM {unitLessWeight(prev1RM, units)}
                                  {weightUnitLabel(units)}
                                </span>
                                <span style={{ color: 'var(--text, #f8fafc)', opacity: 0.6 }}>
                                  цель {unitLessWeight(target1RM, units)}
                                  {weightUnitLabel(units)}
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                        {/* Вес + повторы — крупные степперы для зала */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <div
                            style={{
                              background: 'var(--surface-2, #181d26)',
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              padding: 6,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                hapticImpact('light');
                                const d = setDraftsRef.current[k];
                                if (d) delete d.weight;
                                setActual((p) => ({
                                  ...p,
                                  [k]: { ...(p[k] ?? a), weight: Math.max(0, Math.round((a.weight - 2.5) * 10) / 10) },
                                }));
                              }}
                              style={{
                                minHeight: 44,
                                width: 44,
                                height: 44,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                background: 'var(--surface-2, #181d26)',
                                color: 'var(--text, #f8fafc)',
                                fontSize: 18,
                                fontWeight: 800,
                                flexShrink: 0,
                                cursor: 'pointer',
                              }}
                            >
                              −
                            </button>
                            <SetNumberField
                              style={{
                                ...IN,
                                flex: 1,
                                minWidth: 0,
                                textAlign: 'center',
                                fontSize: 16,
                                fontWeight: 700,
                                padding: '6px 2px',
                              }}
                              type="text"
                              inputMode="decimal"
                              min={0}
                              value={inputWeightDisplay(a.weight, units)}
                              ariaLabel="вес"
                              onDraft={(n) => {
                                const d = setDraftsRef.current[k] || {};
                                if (n == null) delete d.weight;
                                else d.weight = inputWeightCanonical(n, units);
                                setDraftsRef.current[k] = d;
                              }}
                              onCommit={(n) =>
                                setActual((p) => ({
                                  ...p,
                                  [k]: { ...(p[k] ?? a), weight: inputWeightCanonical(n, units) },
                                }))
                              }
                            />
                            <button
                              type="button"
                              onClick={() => {
                                hapticImpact('light');
                                const d = setDraftsRef.current[k];
                                if (d) delete d.weight;
                                setActual((p) => ({
                                  ...p,
                                  [k]: { ...(p[k] ?? a), weight: Math.round((a.weight + 2.5) * 10) / 10 },
                                }));
                              }}
                              style={{
                                minHeight: 44,
                                width: 44,
                                height: 44,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                color: 'var(--accent, #00e68a)',
                                fontSize: 18,
                                fontWeight: 800,
                                flexShrink: 0,
                                cursor: 'pointer',
                              }}
                            >
                              +
                            </button>
                          </div>
                          <div
                            style={{
                              background: 'var(--surface-2, #181d26)',
                              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              padding: 6,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                hapticImpact('light');
                                const d = setDraftsRef.current[k];
                                if (d) delete d.reps;
                                setActual((p) => ({
                                  ...p,
                                  [k]: { ...(p[k] ?? a), reps: Math.max(1, a.reps - 1) },
                                }));
                              }}
                              style={{
                                minHeight: 44,
                                width: 44,
                                height: 44,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                background: 'var(--surface-2, #181d26)',
                                color: 'var(--text, #f8fafc)',
                                fontSize: 18,
                                fontWeight: 800,
                                flexShrink: 0,
                                cursor: 'pointer',
                              }}
                            >
                              −
                            </button>
                            <SetNumberField
                              style={{
                                ...IN,
                                flex: 1,
                                minWidth: 0,
                                textAlign: 'center',
                                fontSize: 16,
                                fontWeight: 700,
                                padding: '6px 2px',
                              }}
                              type="number"
                              inputMode="numeric"
                              min={1}
                              value={a.reps}
                              ariaLabel="повт"
                              onDraft={(n) => {
                                const d = setDraftsRef.current[k] || {};
                                if (n == null) delete d.reps;
                                else d.reps = n;
                                setDraftsRef.current[k] = d;
                              }}
                              onCommit={(n) => setActual((p) => ({ ...p, [k]: { ...(p[k] ?? a), reps: n } }))}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                hapticImpact('light');
                                const d = setDraftsRef.current[k];
                                if (d) delete d.reps;
                                setActual((p) => ({ ...p, [k]: { ...(p[k] ?? a), reps: a.reps + 1 } }));
                              }}
                              style={{
                                minHeight: 44,
                                width: 44,
                                height: 44,
                                borderRadius: 'var(--ath-radius-sm, 10px)',
                                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                                color: 'var(--accent, #00e68a)',
                                fontSize: 18,
                                fontWeight: 800,
                                flexShrink: 0,
                                cursor: 'pointer',
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>
                        {!loggedSet[k] && prefill[k] && prefill[k].weight !== t.weight && (
                          <div
                            data-pl="set-prefill"
                            style={{ fontSize: 10, color: 'var(--info, #1e90ff)', paddingLeft: 2 }}
                          >
                            ↺ из прошлой тренировки: {withUnit(prefill[k].weight, units)} × {prefill[k].reps} —
                            подтвердите «OK»
                          </div>
                        )}
                        {/* Сколько это от личного лучшего: абсолютный вес без базы не читается */}
                        {intensity.pct !== null && (
                          <div
                            style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 10 }}
                          >
                            <span
                              data-pl-set-intensity={intensity.zone}
                              title={`e1RM подхода ${unitLessWeight(intensity.e1rm, units)} ${weightUnitLabel(units)} · лучший ${unitLessWeight(intensity.bestE1RM ?? 0, units)} ${weightUnitLabel(units)} (${bestForEx ? `${unitLessWeight(bestForEx.weight, units)}×${bestForEx.reps}` : ''}, ${bestForEx?.date})`}
                              style={{
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontWeight: 800,
                                color: intensity.color,
                                background: `${intensity.color}18`,
                                border: `1px solid ${intensity.color}3a`,
                              }}
                            >
                              {intensity.isRecord ? '🏆' : '🎯'} {intensity.pct}% от лучшего
                            </span>
                            <span style={{ color: 'var(--text, #f8fafc)', opacity: 0.6 }}>
                              {intensity.label} · лучший {unitLessWeight(intensity.bestE1RM ?? 0, units)}{' '}
                              {weightUnitLabel(units)}
                            </span>
                            {intensity.isRecord && !logged && (
                              <span style={{ color: 'var(--accent, #00e68a)', fontWeight: 700 }}>
                                рекорд, если запишете
                              </span>
                            )}
                          </div>
                        )}
                        {/* RPE пилюли + VBT + кнопки */}
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center', flex: 1 }}>
                            {[6, 7, 8, 9, 10].map((v) => (
                              <button
                                key={v}
                                type="button"
                                aria-pressed={a.rpe === v}
                                onClick={() => {
                                  hapticImpact('light');
                                  setActual((p) => ({ ...p, [k]: { ...a, rpe: v } }));
                                }}
                                style={{
                                  minHeight: 44,
                                  minWidth: 32,
                                  height: 32,
                                  borderRadius: 8,
                                  border:
                                    a.rpe === v
                                      ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                  background:
                                    a.rpe === v
                                      ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                      : 'var(--surface-2, #181d26)',
                                  color:
                                    a.rpe === v ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                {v}
                              </button>
                            ))}
                            <SetOptionalNumberField
                              style={{ ...IN, width: 44, textAlign: 'center', padding: '6px 2px', fontSize: 11 }}
                              type="text"
                              inputMode="numeric"
                              min={0}
                              max={10}
                              placeholder="RPE"
                              value={a.rpe > 0 ? a.rpe : null}
                              ariaLabel="RPE"
                              onDraft={(v) => setOptionalDraft(k, 'rpe', v)}
                              onCommit={(v) =>
                                setActual((p) => ({
                                  ...p,
                                  [k]: {
                                    ...a,
                                    rpe: v == null ? 0 : Math.max(0, Math.min(10, v)),
                                    // 0-RIR виджета — заполнитель: с введённым RPE он не факт.
                                    rir: a.rirMissing ? undefined : a.rir,
                                    rirMissing: false,
                                  },
                                }))
                              }
                            />
                            <SetOptionalNumberField
                              style={{ ...IN, width: 48, textAlign: 'center', padding: '6px 2px', fontSize: 11 }}
                              type="text"
                              inputMode="numeric"
                              min={0}
                              max={10}
                              placeholder="RIR"
                              // RIR, пришедший с виджета нулём без метки, — не «до отказа»:
                              // поле пустое, а не показывает выдуманный ноль.
                              value={a.rirMissing === true ? null : typeof a.rir === 'number' ? a.rir : null}
                              ariaLabel="RIR факт"
                              onDraft={(v) => setOptionalDraft(k, 'rir', v)}
                              onCommit={(v) =>
                                // Ручной ввод — измерение: метка «с виджета без оценки» больше не действует.
                                // Стёртое поле — не ноль: пустое значит «нет данных», а 0 — «до отказа».
                                setActual((p) => ({
                                  ...p,
                                  [k]: {
                                    ...a,
                                    rir: v == null ? undefined : Math.max(0, Math.min(10, v)),
                                    rirMissing: v == null,
                                  },
                                }))
                              }
                            />
                            <input
                              style={{
                                minHeight: 48,
                                ...IN,
                                width: 74,
                                textAlign: 'center',
                                padding: '6px 4px',
                                fontSize: 11,
                              }}
                              type="text"
                              placeholder={plannedTempo ? `темп ${plannedTempo}` : 'темп факт'}
                              value={a.tempo ?? ''}
                              onChange={(e) => setActual((p) => ({ ...p, [k]: { ...a, tempo: e.target.value } }))}
                              aria-label="темп факт"
                            />
                          </div>
                          <SetOptionalNumberField
                            style={{ ...IN, width: 56, textAlign: 'center', padding: '6px 4px', fontSize: 11 }}
                            type="text"
                            inputMode="decimal"
                            placeholder="v м/с"
                            value={typeof vel[k] === 'number' && vel[k] > 0 ? vel[k] : null}
                            ariaLabel="скорость м/с"
                            onDraft={(v) => setOptionalDraft(k, 'velocity', v)}
                            onCommit={(v) => {
                              setVel((p) => {
                                const next = { ...p };
                                if (v == null) delete next[k];
                                else next[k] = v;
                                return next;
                              });
                              // Ручная правка скорости снимает метку «из видео» (VL считается ручным = ok).
                              setVelVideoQuality((prev) => {
                                if (!(k in prev)) return prev;
                                const next = { ...prev };
                                delete next[k];
                                return next;
                              });
                            }}
                          />
                          {/* G9: изометрия — секунды удержания. Поле есть только у сета с
                            плановым холдом; очистка = «холда не было», а не 0 с. */}
                          {t.holdSec != null && t.holdSec > 0 && (
                            <div
                              data-pl="set-hold"
                              style={{ display: 'flex', alignItems: 'center', gap: 4 }}
                              title="Секунды удержания изометрии"
                            >
                              <span style={{ fontSize: 10, color: 'var(--accent-cyan, #38bdf8)', fontWeight: 700 }}>
                                ⏱
                              </span>
                              <SetOptionalNumberField
                                style={{ ...IN, width: 64, textAlign: 'center', padding: '6px 4px', fontSize: 11 }}
                                type="text"
                                inputMode="numeric"
                                min={1}
                                max={600}
                                placeholder="секунды удержания"
                                value={resolveSetHold(a, t.holdSec)}
                                ariaLabel="секунды удержания"
                                onDraft={(v) => setOptionalDraft(k, 'holdSec', v)}
                                onCommit={(v) =>
                                  setActual((p) => ({
                                    ...p,
                                    [k]: { ...a, holdSec: v == null ? null : (normalizeHoldSec(v) ?? null) },
                                  }))
                                }
                              />
                            </div>
                          )}
                          <PLSetVideoButton
                            date={localIsoDate()}
                            exercise={ex.name}
                            setNumber={si + 1}
                            onNote={(msg) => setVideoNote({ key: k, msg })}
                            onAnalyzedSet={(a) => {
                              if (a.velocity == null) return;
                              const velocity = a.velocity;
                              setVel((p) => ({ ...p, [k]: velocity }));
                              setVelVideoQuality((p) => ({
                                ...p,
                                [k]:
                                  a.detectionRate != null
                                    ? { vlQuality: a.vlQuality, detectionRate: a.detectionRate }
                                    : { vlQuality: a.vlQuality },
                              }));
                              const qLabel =
                                a.vlQuality === 'ok'
                                  ? 'трекинг ок — VL учитывается'
                                  : a.vlQuality === 'low'
                                    ? 'низкое качество трекинга — VL не учитывается'
                                    : 'качество трекинга неизвестно — VL не учитывается';
                              setVideoNote({
                                key: k,
                                msg: `📐 Скорость из видео ${velocity.toFixed(2)} м/с (${qLabel})`,
                              });
                            }}
                          />
                          <button
                            type="button"
                            data-act="log-set"
                            style={{
                              ...(logged
                                ? BTN_GHOST
                                : {
                                    ...BTN,
                                    background: 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))',
                                    boxShadow: 'none',
                                    minHeight: 44,
                                    padding: '10px 14px',
                                    borderRadius: 'var(--ath-radius, 14px)',
                                    fontSize: 14,
                                  }),
                              flexShrink: 0,
                              minWidth: 68,
                            }}
                            onClick={() => logOne(ei, si)}
                          >
                            {logged ? '✓' : 'OK'}
                          </button>
                          {!logged && !isAmrapTarget(t) && (
                            <button
                              style={{
                                ...BTN_GHOST,
                                fontSize: 11,
                                padding: '10px 10px',
                                borderRadius: 'var(--ath-radius, 14px)',
                                minHeight: 44,
                              }}
                              onClick={() => {
                                hapticImpact('light');
                                // «Быстро» = сделал по плану, самооценки нет: RPE плана не
                                // выдаём за измеренный (иначе sRPE врёт). Вес — план, при
                                // нулевом плане — подсказка прошлой тренировки.
                                const quickWeight = t.weight > 0 ? t.weight : weightFor(ex);
                                setActual((p) => ({
                                  ...p,
                                  [k]: {
                                    weight: quickWeight,
                                    reps: t.reps,
                                    rpe: 0,
                                    // Плановый RIR не выдаём за введённый: иначе правка
                                    // сета посчитала бы из него измеренный RPE.
                                    rir: undefined,
                                    tempo: plannedTempo,
                                  },
                                }));
                                // Явные значения: `setTimeout(logOne)` читал старый `vals`
                                // и записывал план предыдущего рендера.
                                logOne(ei, si, {
                                  weight: quickWeight,
                                  reps: t.reps,
                                  rpe: 0,
                                  rir: undefined,
                                  tempo: plannedTempo,
                                });
                              }}
                            >
                              ⚡ Быстро
                            </button>
                          )}
                          {logError?.key === k && (
                            <div
                              role="alert"
                              data-pl="log-error"
                              style={{
                                width: '100%',
                                fontSize: 10,
                                fontWeight: 700,
                                color: 'var(--danger, #ff4757)',
                                background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                                border: '1px solid var(--danger, #ff4757)',
                                borderRadius: 8,
                                padding: '5px 8px',
                              }}
                            >
                              ⚠ {localizeKgText(logError.msg, units)}
                            </div>
                          )}
                          {videoNote?.key === k && (
                            <div
                              data-pl="set-video-note"
                              style={{
                                width: '100%',
                                fontSize: 10,
                                fontWeight: 700,
                                color: 'var(--info, #1e90ff)',
                                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                                border: '1px solid var(--info, #1e90ff)',
                                borderRadius: 8,
                                padding: '5px 8px',
                              }}
                            >
                              {videoNote.msg}
                            </div>
                          )}
                        </div>
                        {/* Оценка техники (3..5) — раньше её мог поставить только нативный виджет.
                          Это НЕ `technique` (дроп-сет/отдых-пауза), а оценка качества выполнения. */}
                        {(isCurrent || logged) && (
                          <>
                            <div
                              data-pl="set-technique"
                              style={{
                                display: 'flex',
                                gap: 6,
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                width: '100%',
                                marginTop: 2,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 9,
                                  fontWeight: 800,
                                  color: 'var(--text, #f8fafc)',
                                  letterSpacing: 0.3,
                                }}
                              >
                                Техника
                              </span>
                              {([3, 4, 5] as const).map((v) => {
                                const active = a.techniqueScore === v;
                                const short = v === 5 ? 'чисто' : v === 4 ? 'мелкие' : 'заметные';
                                return (
                                  <button
                                    key={v}
                                    type="button"
                                    data-act={`set-technique-${v}`}
                                    aria-pressed={active}
                                    aria-label={`Оценка техники ${v} — ${v === 5 ? 'чисто' : v === 4 ? 'мелкие ошибки' : 'заметные ошибки'}`}
                                    onClick={() => {
                                      hapticImpact('light');
                                      // Повторный тап снимает оценку: в сессию уйдёт undefined,
                                      // а не «0 ошибок»/выдуманная четвёрка.
                                      if (!logged) {
                                        setActual((p) => ({
                                          ...p,
                                          [k]: {
                                            ...(p[k] ?? a),
                                            techniqueScore: active ? undefined : v,
                                          },
                                        }));
                                        return;
                                      }
                                      // Сет уже записан (режим правки): тап по технике — это
                                      // правка подхода, её нужно сохранить сразу, а не держать
                                      // только в actual до следующего «✓». 0 — снять оценку.
                                      // Берём видимые значения полей, включая ещё не сброшенные
                                      // в state черновики RIR/RPE/веса.
                                      const d = setDraftsRef.current[k];
                                      const hasDraftRpe = !!d && Object.prototype.hasOwnProperty.call(d, 'rpe');
                                      const hasDraftRir = !!d && Object.prototype.hasOwnProperty.call(d, 'rir');
                                      logOne(ei, si, {
                                        weight: d?.weight ?? a.weight,
                                        reps: d?.reps ?? a.reps,
                                        rpe: hasDraftRpe ? (d?.rpe ?? 0) : a.rpe,
                                        rir: hasDraftRir
                                          ? (d?.rir ?? undefined)
                                          : a.rirMissing === true
                                            ? undefined
                                            : a.rir,
                                        tempo: a.tempo,
                                        techniqueScore: active ? 0 : v,
                                      });
                                    }}
                                    style={{
                                      minHeight: 44,
                                      padding: '6px 10px',
                                      borderRadius: 'var(--ath-radius-sm, 10px)',
                                      border: active
                                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                      background: active
                                        ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                        : 'var(--surface-2, #181d26)',
                                      color: active
                                        ? 'var(--accent, #00e68a)'
                                        : 'var(--text-secondary, rgba(248,250,252,0.82))',
                                      fontSize: 10,
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {v} — {short}
                                  </button>
                                );
                              })}
                              <span
                                data-pl="set-technique-current"
                                style={{ fontSize: 9, color: 'var(--text, #f8fafc)', opacity: 0.7 }}
                              >
                                {typeof a.techniqueScore === 'number' && a.techniqueScore >= 3
                                  ? `· ${a.techniqueScore}/5`
                                  : '· не оценена'}
                              </span>
                            </div>
                            <div
                              data-pl="set-technique-legend"
                              style={{ width: '100%', fontSize: 9, color: 'var(--text, #f8fafc)', opacity: 0.6 }}
                            >
                              Оценка техники: 5 — чисто · 4 — мелкие ошибки · 3 — заметные ошибки
                            </div>
                          </>
                        )}
                        {/* Заметка к подходу: пишется в дневник вместе с сетом; при
                          правке веса не стирается (фолбэк на заметку записи). */}
                        <div data-pl="set-note-field" style={{ width: '100%', marginTop: 2 }}>
                          <SetNoteField
                            value={a.notes ?? storedSet?.notes ?? ''}
                            onDraft={(v) => setNoteDraft(k, v)}
                            onCommit={(v) => setActual((p) => ({ ...p, [k]: { ...a, notes: v } }))}
                            ariaLabel="заметка к подходу"
                            placeholder="Заметка к подходу (до 200 символов)"
                            style={{ ...IN, width: '100%', fontSize: 11, padding: '8px 10px', minHeight: 44 }}
                          />
                        </div>
                      </div>

                      {(() => {
                        const allLogged = ex.targetSets.every((_, si) => !!loggedSet[keyFor(ei, si)]);
                        if (allLogged || ex.targetSets.length === 0) return null;
                        return (
                          <button
                            style={{
                              width: '100%',
                              marginTop: 4,
                              minHeight: 44,
                              padding: '10px 0',
                              borderRadius: 'var(--ath-radius-sm, 10px)',
                              border: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                              background: 'transparent',
                              color: 'var(--text-faint, rgba(248,250,252,0.48))',
                              fontSize: 11,
                              cursor: 'pointer',
                            }}
                            onClick={() => skipExercise(ei)}
                          >
                            ⏭ Пропустить упражнение (залогировать планом)
                          </button>
                        );
                      })()}
                      {logged && (
                        <div
                          style={{
                            width: '100%',
                            fontSize: 10,
                            color: 'var(--text, #f8fafc)',
                            paddingLeft: 56,
                            display: 'flex',
                            gap: 10,
                            flexWrap: 'wrap',
                            alignItems: 'center',
                          }}
                        >
                          <span style={{ color: 'var(--text, #f8fafc)' }}>
                            🏋️ {formatPlates(a.weight, ex.name, units)}
                          </span>
                          <span>
                            факт{' '}
                            <b style={{ color: 'var(--text, #f8fafc)' }}>
                              {unitLessWeight(a.weight, units)}
                              {weightUnitLabel(units)}×{a.reps}
                            </b>
                            {a.rpe > 0 ? `@RPE${a.rpe}` : ''}
                          </span>
                          <span
                            style={{
                              color:
                                dW === 0
                                  ? 'var(--text, #f8fafc)'
                                  : dW > 0
                                    ? 'var(--accent, #00e68a)'
                                    : 'var(--warning, #ffa502)',
                            }}
                          >
                            Δвес {dW > 0 ? '+' : ''}
                            {weightDeltaNumber(dW, units)}
                            {units === 'imperial' ? ` ${weightUnitLabel(units)}` : ''}
                          </span>
                          <span
                            style={{
                              color:
                                dR === 0
                                  ? 'var(--text, #f8fafc)'
                                  : dR > 0
                                    ? 'var(--accent, #00e68a)'
                                    : 'var(--warning, #ffa502)',
                            }}
                          >
                            Δповт {dR > 0 ? '+' : ''}
                            {dR}
                          </span>
                          {a.rpe > 0 && (
                            <span
                              style={{
                                color:
                                  rpeDelta > 0
                                    ? 'var(--danger, #ff4757)'
                                    : rpeDelta < -1
                                      ? 'var(--accent, #00e68a)'
                                      : 'var(--text, #f8fafc)',
                              }}
                            >
                              RPE vs цели({targetRPE}): {rpeDelta > 0 ? '+' : ''}
                              {rpeDelta}
                            </span>
                          )}
                          {a.rpe > 0 && (rpeDelta > 0 || rpeDelta < -1) && (
                            <span style={{ color: ACCENT, fontWeight: 700 }}>
                              → след. сет: {unitLessWeight(nextW, units)}
                              {weightUnitLabel(units)}×{nextR}
                              {rpeDelta > 0 ? ' (легче)' : ' (тяжелее)'}
                            </span>
                          )}
                        </div>
                      )}
                      {/* Авто-предложение прогрессии после залогированного сета */}
                      {logged && a.rpe > 0 && si === ex.targetSets.length - 1 && (
                        <div
                          style={{
                            width: '100%',
                            paddingLeft: 56,
                            marginTop: 4,
                            padding: '6px 8px',
                            borderRadius: 8,
                            background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                            border: '1px solid var(--warning, #ffa502)',
                            fontSize: 10,
                          }}
                        >
                          <span style={{ color: 'var(--warning, #ffa502)', fontWeight: 700 }}>📈 Прогрессия: </span>
                          {(() => {
                            const inc = a.weight >= 40 ? 2.5 : 1;
                            if (a.rpe <= 7 && a.reps >= t.reps) {
                              return (
                                <span style={{ color: 'var(--accent, #00e68a)' }}>
                                  ✅ цель достигнута легко → след. сет {unitLessWeight(a.weight + inc, units)}
                                  {weightUnitLabel(units)}×{targetRepsLabel(t)} (или +1-2 повт)
                                </span>
                              );
                            }
                            if (a.rpe >= 9) {
                              return (
                                <span style={{ color: 'var(--danger, #ff4757)' }}>
                                  ⚠ слишком тяжело → держи {unitLessWeight(a.weight, units)}
                                  {weightUnitLabel(units)}, добери повторы до {targetRepsLabel(t)}
                                </span>
                              );
                            }
                            if (a.reps < t.reps) {
                              return (
                                <span style={{ color: 'var(--warning, #ffa502)' }}>
                                  🔄 недобор повт → повтори {unitLessWeight(a.weight, units)}
                                  {weightUnitLabel(units)}, цель {targetRepsLabel(t)}
                                </span>
                              );
                            }
                            return (
                              <span style={{ color: 'var(--text, #f8fafc)' }}>
                                ➡ держи {unitLessWeight(a.weight, units)}
                                {weightUnitLabel(units)}×{targetRepsLabel(t)}, следующая неделя +
                                {unitLessWeight(a.weight >= 40 ? 2.5 : 1, units)}
                                {weightUnitLabel(units)}
                              </span>
                            );
                          })()}
                        </div>
                      )}
                      {/* MMC-трекинг */}
                      <span
                        style={{
                          fontSize: 8,
                          color: 'var(--text, #f8fafc)',
                          cursor: 'pointer',
                          userSelect: 'none',
                          borderBottom: '1px dashed var(--border-strong, rgba(255,255,255,0.16))',
                        }}
                        onClick={() => setMMCOpen(mmco === k ? '' : k)}
                      >
                        {mmco === k ? '🔼 скрыть MMC' : '🔽 MMC/Пампинг/Суставы'}
                      </span>
                      {mmco === k && (
                        <div style={{ width: '100%', display: 'flex', gap: 8, padding: '4px 0' }}>
                          {(
                            [
                              ['mmc', '🧠 MMC', 7],
                              ['pump', '💪 Пампинг', 6],
                              ['joint', '🦵 Суставы', 0],
                              ['energy', '⚡ Энергия', 7],
                            ] as any[]
                          ).map((item: any[]) => {
                            const f = item[0];
                            const label = item[1];
                            const def = item[2];
                            const valKey = k + '_' + f;
                            return (
                              <label
                                key={f}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  fontSize: 9,
                                  color: 'var(--text, #f8fafc)',
                                }}
                              >
                                <span style={{ minWidth: 42 }}>{label}</span>
                                <input
                                  style={{
                                    minHeight: 48,
                                    width: 32,
                                    padding: '2px 4px',
                                    borderRadius: 4,
                                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                    background: 'var(--surface-2, #181d26)',
                                    color: 'var(--text, #f8fafc)',
                                    fontSize: 9,
                                    textAlign: 'center',
                                  }}
                                  type="number"
                                  min={0}
                                  max={10}
                                  value={mmcVals[valKey] ?? def}
                                  onChange={(e) => setMMCVals((p) => ({ ...p, [valKey]: +e.target.value }))}
                                />
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
                {/* Подходы, до которых ещё не дошли: строка вместо полного редактора. */}
                {(() => {
                  // У свёрнутого упражнения очередь не нужна — оно живёт одной шапкой.
                  if (!(ei === currentExIdx || !!exOpen[ei])) return null;
                  const firstUnlogged = ex.targetSets.findIndex((_, si) => !loggedSet[keyFor(ei, si)]);
                  const queued = ex.targetSets
                    .map((t, si) => ({ t, si, k: keyFor(ei, si) }))
                    .filter(({ si, k }) => !loggedSet[k] && si !== firstUnlogged && !openSet[k]);
                  if (queued.length === 0) return null;
                  return (
                    <div data-pl="set-queue" style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 6 }}>
                      {queued.map(({ t, si, k }) => (
                        <div key={k} style={{ ...ROW, gap: 8, alignItems: 'center', opacity: 0.82 }}>
                          <span style={{ color: 'var(--text-faint, rgba(248,250,252,0.48))', fontSize: 11, width: 52 }}>
                            Сет {si + 1}
                          </span>
                          <span style={{ color: 'var(--text, #f8fafc)', fontSize: 11, flex: 1, minWidth: 0 }}>
                            {unitLessWeight(t.weight, units)} {weightUnitLabel(units)} × {targetRepsLabel(t)} · RIR{' '}
                            {t.rir}
                          </span>
                          <button
                            type="button"
                            data-act="open-set"
                            onClick={() => {
                              hapticImpact('light');
                              setOpenSet((p) => ({ ...p, [k]: true }));
                            }}
                            style={{
                              padding: '6px 12px',
                              borderRadius: 8,
                              border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                              background: 'var(--surface-2, #181d26)',
                              color: 'var(--text, #f8fafc)',
                              fontSize: 10,
                              fontWeight: 700,
                              cursor: 'pointer',
                              flexShrink: 0,
                              minHeight: 44,
                            }}
                          >
                            ▶ Открыть
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })()}
                {/* P11 + Фаза 6, п.7: VBT-замкнутый контур — скорость уже сделанных подходов
                  пересчитывает СЛЕДУЮЩИЙ подход. Рекомендация не применяется молча:
                  пользователь видит причину и нажимает «Применить». */}
                {(() => {
                  const samples: VBTSetSample[] = [];
                  ex.targetSets.forEach((t, si) => {
                    const setNameKey = keyFor(ei, si);
                    const v = vel[setNameKey];
                    if (!v || v <= 0) return;
                    const av = vals[setNameKey];
                    const q = velVideoQuality[setNameKey];
                    samples.push({
                      weight: av?.weight ?? t.weight,
                      reps: av?.reps ?? t.reps,
                      velocity: v,
                      ...(q
                        ? {
                            vlQuality: q.vlQuality,
                            ...(q.detectionRate != null ? { detectionRate: q.detectionRate } : {}),
                          }
                        : {}),
                    });
                  });
                  if (samples.length === 0) return null;
                  const nextIdx = ex.targetSets.findIndex(
                    (_, si) => !loggedSet[keyFor(ei, si)] && !(vel[keyFor(ei, si)] > 0),
                  );
                  const plannedNext = nextIdx >= 0 ? ex.targetSets[nextIdx].weight : 0;
                  const advice = adviseVBTNextSet({ samples, plannedNextWeight: plannedNext, intent: vbtIntent });
                  const thr = advice.thresholdPct;
                  const vl = velocityLoss(
                    samples.map((v2) => v2.velocity),
                    thr,
                  );
                  // V-04: при low/unknown качестве трекинга VL справочный — не красим карточку в «СТОП».
                  const over = !!vl?.exceeded && !advice.vlIgnored;
                  const k2 = nextIdx >= 0 ? keyFor(ei, nextIdx) : '';
                  const applied = k2 ? vbtOverride[k2] : undefined;
                  const canApply =
                    nextIdx >= 0 && advice.nextWeight != null && advice.deltaKg !== 0 && applied === undefined;
                  return (
                    <div
                      data-pl="vbt-loop"
                      style={{
                        marginTop: 6,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: over
                          ? 'var(--danger-soft, rgba(255,71,87,0.14))'
                          : 'var(--accent-soft, rgba(0,230,138,0.14))',
                        border:
                          '1px solid ' + (over ? 'var(--danger, #ff4757)' : 'var(--accent-line, rgba(0,230,138,0.45))'),
                      }}
                    >
                      {vl && (
                        <div style={{ fontSize: 10, fontWeight: 700, color: over ? 'var(--danger, #ff4757)' : ACCENT }}>
                          ⚡ VBT: потеря скорости {vl.lossPct}% ({vl.bestVelocity}→{vl.lastVelocity} м/с, порог {thr}%)
                        </div>
                      )}
                      {vl && !advice.vlIgnored && (
                        <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
                          {over
                            ? '🔴 СТОП — порог превышен, заканчивайте подход'
                            : '🟢 ещё ~' + vl.remainingReps + ' повторов до порога'}{' '}
                          · {velocityLossZone(vl.lossPct)}
                        </div>
                      )}
                      {advice.vlQuality !== 'ok' && advice.vlQualityNote && (
                        <div
                          data-pl="vbt-vl-note"
                          role="status"
                          style={{ fontSize: 10, color: 'var(--warning, #f59e0b)', marginTop: 2, lineHeight: 1.35 }}
                        >
                          {advice.vlQualityNote}
                        </div>
                      )}
                      <div
                        data-pl="vbt-advice"
                        style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 3, fontWeight: 700 }}
                      >
                        {advice.action === 'decrease'
                          ? '⬇ '
                          : advice.action === 'increase'
                            ? '⬆ '
                            : advice.action === 'hold'
                              ? '➡ '
                              : '⚪ '}
                        {localizeKgText(advice.reason, units)}
                      </div>
                      {applied !== undefined && (
                        <div data-pl="vbt-applied" style={{ fontSize: 10, color: ACCENT, marginTop: 2 }}>
                          ✓ применено к сету {nextIdx + 1}: {unitLessWeight(applied, units)} {weightUnitLabel(units)}{' '}
                          (план {unitLessWeight(plannedNext, units)} {weightUnitLabel(units)})
                        </div>
                      )}
                      {canApply && (
                        <button
                          type="button"
                          data-pl="vbt-apply"
                          onClick={() => {
                            hapticImpact('light');
                            const w = advice.nextWeight as number;
                            setVbtOverride((p) => ({ ...p, [k2]: w }));
                          }}
                          style={{
                            marginTop: 4,
                            minHeight: 44,
                            padding: '6px 10px',
                            borderRadius: 8,
                            border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                            color: ACCENT,
                            fontSize: 10,
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          Применить к сету {nextIdx + 1}: {unitLessWeight(advice.nextWeight as number, units)}{' '}
                          {weightUnitLabel(units)} (план {unitLessWeight(plannedNext, units)})
                        </button>
                      )}
                      <div
                        style={{
                          fontSize: 9,
                          color: 'var(--text, #f8fafc)',
                          opacity: 0.6,
                          marginTop: 3,
                          lineHeight: 1.4,
                        }}
                      >
                        {advice.notes[0]}
                      </div>
                    </div>
                  );
                })()}
                <div
                  style={{
                    display: 'flex',
                    gap: 5,
                    marginTop: 8,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    padding: '6px 8px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <span
                    style={{
                      fontSize: 8,
                      fontWeight: 800,
                      color: 'var(--text, #f8fafc)',
                      letterSpacing: 0.3,
                      textTransform: 'uppercase',
                    }}
                  >
                    VBT
                  </span>
                  {(['strength', 'hypertrophy', 'power_heavy', 'speed'] as VBTIntent[]).map((it) => {
                    const active = vbtIntent === it;
                    const label =
                      it === 'strength'
                        ? '💪 Сила'
                        : it === 'hypertrophy'
                          ? '🏋️ Гипер'
                          : it === 'power_heavy'
                            ? '⚡ Мощь'
                            : '🚀 Скорость';
                    return (
                      <button
                        key={it}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          hapticImpact('light');
                          setVbtIntent(it);
                        }}
                        style={{
                          minHeight: 44,
                          padding: '4px 9px',
                          borderRadius: 999,
                          fontSize: 10,
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: active
                            ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                          color: active ? 'var(--accent, #00e68a)' : 'var(--text-secondary, rgba(248,250,252,0.82))',
                          boxShadow: active ? 'none' : 'none',
                          transition: 'all 0.2s',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {/* таймер отдыха для этого упражнения */}
                {timerRunning && timerExIdx === ei && <ExerciseRestCard clock={restClock} onSkip={skipRestTimer} />}

                {/* пресеты таймера отдыха — современные пилюли */}
                <div
                  style={{
                    display: 'flex',
                    gap: 5,
                    marginTop: 8,
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    padding: '6px 8px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <span
                    style={{
                      fontSize: 8,
                      fontWeight: 800,
                      color: 'var(--text, #f8fafc)',
                      letterSpacing: 0.3,
                      textTransform: 'uppercase',
                    }}
                  >
                    Таймер
                  </span>
                  {(['plan', 'compound', 'isolation', 'pump'] as const).map((p) => {
                    const active = timerPreset === p;
                    const label =
                      p === 'plan'
                        ? '📋 План'
                        : p === 'compound'
                          ? '🏋️ Силовой'
                          : p === 'isolation'
                            ? '🎯 Изоляция'
                            : '⚡ Пампинг';
                    const aria =
                      p === 'plan'
                        ? 'Таймер отдыха: по плану'
                        : p === 'compound'
                          ? 'Таймер отдыха: силовой пресет'
                          : p === 'isolation'
                            ? 'Таймер отдыха: изоляция'
                            : 'Таймер отдыха: пампинг';
                    return (
                      <button
                        key={p}
                        type="button"
                        data-session="timer-preset"
                        data-preset={p}
                        aria-pressed={active}
                        aria-label={aria}
                        title={p !== 'plan' && hasPlanRest ? 'Пресет перекрывает отдых из плана' : undefined}
                        onClick={() => pickTimerPreset(p)}
                        style={{
                          padding: '4px 10px',
                          minHeight: 44,
                          borderRadius: 999,
                          fontSize: 10,
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: active
                            ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                          color: active ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                          boxShadow: active ? 'none' : 'none',
                          transition: 'all 0.2s',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    data-session="timer-preset"
                    data-preset="custom"
                    aria-pressed={timerPreset === 'custom'}
                    aria-label="Таймер отдыха: свой"
                    title={hasPlanRest ? 'Свой таймер перекрывает отдых из плана' : undefined}
                    onClick={() => pickTimerPreset('custom')}
                    style={{
                      padding: '4px 10px',
                      minHeight: 44,
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border:
                        timerPreset === 'custom'
                          ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                          : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background:
                        timerPreset === 'custom'
                          ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                          : 'var(--surface-2, #181d26)',
                      color: timerPreset === 'custom' ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                      transition: 'all 0.2s',
                    }}
                  >
                    ⏱ {customRestSec}с
                  </button>
                  {timerPreset !== 'plan' && hasPlanRest && (
                    <span
                      data-session="rest-preset-note"
                      style={{ fontSize: 8, color: 'var(--text, #f8fafc)', opacity: 0.55, letterSpacing: 0.2 }}
                    >
                      перекрывает план
                    </span>
                  )}
                  {timerPreset === 'custom' && (
                    <input
                      style={{ minHeight: 48, ...IN, width: 52, fontSize: 10, padding: '4px 6px', borderRadius: 8 }}
                      type="number"
                      min={30}
                      max={300}
                      value={customRestSec}
                      onChange={(e) => setCustomRestSec(Math.max(30, Math.min(300, +e.target.value)))}
                      aria-label="свой таймер"
                    />
                  )}
                  <button
                    type="button"
                    aria-pressed={autoStartRest}
                    onClick={() => {
                      hapticImpact('light');
                      setAutoStartRest(!autoStartRest);
                    }}
                    style={{
                      minHeight: 44,
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: autoStartRest
                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: autoStartRest
                        ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                        : 'var(--surface-2, #181d26)',
                      color: autoStartRest ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                      boxShadow: autoStartRest ? 'none' : 'none',
                      transition: 'all 0.2s',
                    }}
                  >
                    {autoStartRest ? '▶ Авто' : '⏸ Ручной'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={timerSoundSettings.sound}
                    onClick={() => {
                      hapticImpact('light');
                      setTimerSoundSettings((v) => ({ ...v, sound: !v.sound }));
                    }}
                    style={{
                      minHeight: 44,
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: timerSoundSettings.sound
                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: timerSoundSettings.sound
                        ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                        : 'var(--surface-2, #181d26)',
                      color: timerSoundSettings.sound
                        ? 'var(--accent, #00e68a)'
                        : 'var(--text-dim, rgba(248,250,252,0.68))',
                      transition: 'all 0.2s',
                    }}
                  >
                    {timerSoundSettings.sound ? 'Звук on' : 'Звук off'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={timerSoundSettings.vibrate}
                    onClick={() => {
                      hapticImpact('light');
                      setTimerSoundSettings((v) => ({ ...v, vibrate: !v.vibrate }));
                    }}
                    style={{
                      minHeight: 44,
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: timerSoundSettings.vibrate
                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: timerSoundSettings.vibrate
                        ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                        : 'var(--surface-2, #181d26)',
                      color: timerSoundSettings.vibrate
                        ? 'var(--accent, #00e68a)'
                        : 'var(--text-dim, rgba(248,250,252,0.68))',
                      transition: 'all 0.2s',
                    }}
                  >
                    {timerSoundSettings.vibrate ? 'Вибро on' : 'Вибро off'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={timerSoundSettings.voice}
                    onClick={() => {
                      hapticImpact('light');
                      setTimerSoundSettings((v) => ({ ...v, voice: !v.voice }));
                    }}
                    style={{
                      minHeight: 44,
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: timerSoundSettings.voice
                        ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                        : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: timerSoundSettings.voice
                        ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                        : 'var(--surface-2, #181d26)',
                      color: timerSoundSettings.voice
                        ? 'var(--accent, #00e68a)'
                        : 'var(--text-dim, rgba(248,250,252,0.68))',
                      transition: 'all 0.2s',
                    }}
                  >
                    {timerSoundSettings.voice ? 'Голос on' : 'Голос off'}
                  </button>
                </div>

                {/* кнопка отдыха между упражнениями */}
                <div style={{ marginTop: 6 }}>
                  <button
                    onClick={() => startInterExTimer(120)}
                    style={{ minHeight: 44, ...BTN_GHOST, fontSize: 10, padding: '4px 10px' }}
                  >
                    ⏱ Отдых между упражнениями (2 мин)
                  </button>
                </div>

                {/* Быстрая 3-шаговая оценка личного SFR по упражнению (Волна H) */}
                <SessionSfrFeedbackRow
                  exerciseId={ex.name}
                  exerciseName={shownExerciseName(ex, ei) || ex.name}
                  muscle={ex.muscle}
                />

                {/* индикация суперсета/круга */}
                {(supersetMode || circuitMode) && supersetExercises.length > 0 && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '8px 12px',
                      borderRadius: 8,
                      background: supersetMode ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                      border: `1px solid ${supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)'}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: supersetMode ? 'var(--warning, #ffa502)' : 'var(--accent-purple, #a78bfa)',
                        marginBottom: 6,
                      }}
                    >
                      {supersetMode ? '🔄 Суперсет:' : '⭕ Круг:'} {ruCount(supersetExercises.length, RU_EXERCISES)}
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {supersetExercises.map((exIdx, order) => (
                        <span
                          key={exIdx}
                          style={{
                            fontSize: 10,
                            padding: '2px 8px',
                            borderRadius: 4,
                            background: 'var(--surface-3, #202733)',
                            color: 'var(--text, #f8fafc)',
                          }}
                        >
                          {order + 1}. {shownExerciseName(day?.exercises[exIdx], exIdx) || `Упр ${exIdx + 1}`}
                        </span>
                      ))}
                    </div>
                    <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
                      {supersetMode
                        ? `Короткий отдых (${getSupersetRestTime()}с) между упражнениями, полный отдых после всех`
                        : 'Минимальный отдых между упражнениями, отдых после завершения круга'}
                    </div>
                  </div>
                )}

                {/* таймер между упражнениями — цифры тикают в листе, не в родителе */}
                {interExTimerRunning && (
                  <InterExTimerCard
                    endAt={interExEndAt}
                    total={interExTotalSec}
                    onSkip={skipInterExTimer}
                    onComplete={() => {
                      setInterExTimerRunning(false);
                      setInterExEndAt(0);
                      if (timerSoundSettings.vibrate) hapticNotify('success');
                    }}
                  />
                )}
              </div>
            );
          })}
          {/* P12: sRPE для мониторинга нагрузки (сохранится при завершении) */}
          <div
            style={{
              display: 'flex',
              gap: 6,
              alignItems: 'center',
              marginBottom: 8,
              flexWrap: 'wrap',
              padding: '6px 8px',
              borderRadius: 'var(--ath-radius, 14px)',
              background: 'var(--surface-2, #181d26)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            }}
          >
            <span
              style={{
                fontSize: 9,
                fontWeight: 800,
                color: 'var(--text, #f8fafc)',
                letterSpacing: 0.3,
                textTransform: 'uppercase',
              }}
            >
              sRPE
            </span>
            {[6, 7, 8, 9, 10].map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={sessionRPE === r}
                onClick={() => {
                  hapticImpact('light');
                  srpeEditedRef.current = true;
                  setSessionRPE(r);
                }}
                style={{
                  minHeight: 44,
                  minWidth: 30,
                  padding: '5px 9px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border:
                    sessionRPE === r
                      ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background:
                    sessionRPE === r ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  color: sessionRPE === r ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                  boxShadow: sessionRPE === r ? 'none' : 'none',
                  transition: 'all 0.2s',
                }}
              >
                {r}
              </button>
            ))}
            <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--text, #f8fafc)', marginLeft: 2 }}>·</span>
            <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>мин</span>
            <SessionMinutesField
              clock={sessionClock}
              value={sessionDur}
              edited={durEditedRef.current}
              onChange={(minutes) => {
                durEditedRef.current = true;
                setSessionDur(minutes);
              }}
            />
          </div>

          {/* Явная кнопка завершения. Спрашивает подтверждение, если есть записанные
              и ещё не сохранённые подходы: случайный тап не должен отнимать
              возможность дописать сет. */}
          <button
            type="button"
            data-act="finish-session"
            onClick={() => exitSession(true)}
            style={{ ...BTN_GHOST, width: '100%', minHeight: 48, marginTop: 12, fontSize: 12, fontWeight: 800 }}
          >
            ✓ Завершить тренировку
          </button>
        </div>
      )}

      {phase === 'cooldown' && (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={H}>🧘 Заминка: {day.label}</div>
            {(() => {
              const total = cooldownBlocks.reduce((s, b) => s + b.exercises.length, 0);
              const done = Object.values(cooldownDone).filter(Boolean).length;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              const totalSec = cooldownBlocks.reduce((s, b) => s + (b.durationSec || 0), 0);
              return (
                <span style={{ fontSize: 10, fontWeight: 600, color: pct === 100 ? 'var(--accent, #00e68a)' : ACCENT }}>
                  {done}/{total} · {pct}%{totalSec > 0 ? ` · ~${Math.round((totalSec / 60) * 10) / 10} мин` : ''}
                </span>
              );
            })()}
          </div>
          {(() => {
            const total = cooldownBlocks.reduce((s, b) => s + b.exercises.length, 0);
            const done = Object.values(cooldownDone).filter(Boolean).length;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            return (
              <div
                style={{
                  height: 4,
                  borderRadius: 2,
                  background: 'var(--surface-3, #202733)',
                  overflow: 'hidden',
                  marginBottom: 8,
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    borderRadius: 2,
                    background: pct === 100 ? 'var(--accent, #00e68a)' : ACCENT,
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            );
          })()}
          {/* Заминка необязательна: раньше кнопка «Завершить и выйти» была
              в самом низу списка блоков — до неё надо было прокрутить всю заминку. */}
          <button
            type="button"
            data-act="cooldown-to-done"
            onClick={() => exitSession()}
            style={{
              ...BTN_GHOST,
              width: '100%',
              minHeight: 44,
              marginBottom: 10,
              fontSize: 12,
              fontWeight: 800,
              color: 'var(--accent, #00e68a)',
              borderColor: 'var(--accent-line, rgba(0,230,138,0.45))',
            }}
          >
            ✓ К итогам тренировки
          </button>
          {cooldownBlocks.map((b, i) => {
            const cMeta =
              b.type === 'cardio'
                ? {
                    icon: '🏃',
                    title: 'Лёгкое кардио',
                    color: 'var(--accent-cyan, #38bdf8)',
                    bg: 'var(--info-soft, rgba(56,189,248,0.14))',
                    border: 'var(--accent-cyan, #38bdf8)',
                  }
                : b.type === 'stretch'
                  ? {
                      icon: '🧘',
                      title: 'Стретчинг',
                      color: 'var(--accent-purple, #a78bfa)',
                      bg: 'var(--surface-2, #181d26)',
                      border: 'var(--accent-purple, #a78bfa)',
                    }
                  : b.type === 'breathing'
                    ? {
                        icon: '🌬️',
                        title: 'Дыхание',
                        color: 'var(--accent-cyan, #38bdf8)',
                        bg: 'var(--info-soft, rgba(56,189,248,0.14))',
                        border: 'var(--accent-cyan, #38bdf8)',
                      }
                    : {
                        icon: '💆',
                        title: 'Восстановление',
                        color: 'var(--accent, #00e68a)',
                        bg: 'var(--accent-soft, rgba(0,230,138,0.14))',
                        border: 'var(--accent-line, rgba(0,230,138,0.45))',
                      };
            const cTotal = b.exercises.length;
            const cDone = b.exercises.filter((_, j) => cooldownDone[`c_${i}_${j}`]).length;
            const cPct = cTotal > 0 ? Math.round((cDone / cTotal) * 100) : 0;
            const cAllDone = cDone === cTotal && cTotal > 0;
            const cCollapsed = cAllDone && !coolOpen[i];
            return (
              <div
                key={i}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  borderRadius: 'var(--ath-radius, 14px)',
                  padding: '10px 10px 8px',
                  marginBottom: 8,
                  background: cAllDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : PLAYER_SURFACE,
                  border: `1px solid ${cAllDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : cMeta.border}`,
                  borderLeft: `3px solid ${cAllDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : cMeta.color}`,
                  boxShadow: cAllDone
                    ? 'none'
                    : 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 2,
                    background: `var(--surface-subtle, rgba(255,255,255,0.045))`,
                    opacity: cAllDone ? 0.9 : 0.65,
                  }}
                />
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: cAllDone
                          ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                          : `var(--surface-2, #181d26)`,
                        color: 'var(--text, #f8fafc)',
                        fontSize: 14,
                        boxShadow: 'none',
                      }}
                    >
                      {cAllDone ? '✓' : cMeta.icon}
                    </span>
                    <div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          color: cAllDone ? 'var(--accent, #00e68a)' : cMeta.color,
                          lineHeight: 1,
                        }}
                      >
                        {cMeta.title}
                      </div>
                      <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', lineHeight: 1.2 }}>
                        ⏱ {b.durationSec}с
                      </div>
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      padding: '3px 7px',
                      borderRadius: 999,
                      background: cAllDone ? 'var(--accent, #00e68a)' : cMeta.bg,
                      color: cAllDone ? 'var(--accent-contrast, #06281c)' : cMeta.color,
                      border: `1px solid ${cAllDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : cMeta.border}`,
                    }}
                  >
                    {cDone}/{cTotal}
                  </span>
                  {cAllDone && (
                    <button
                      type="button"
                      data-act="cool-toggle"
                      aria-expanded={!cCollapsed}
                      onClick={() => setCoolOpen((o) => ({ ...o, [i]: !o[i] }))}
                      style={{
                        minHeight: 44,
                        fontSize: 9,
                        fontWeight: 700,
                        padding: '3px 7px',
                        borderRadius: 999,
                        cursor: 'pointer',
                        background: 'var(--surface-2, #181d26)',
                        color: 'var(--text, #f8fafc)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      {cCollapsed ? 'Развернуть' : 'Свернуть'}
                    </button>
                  )}
                </div>
                {!cCollapsed && (
                  <>
                    {b.notes && (
                      <div
                        style={{
                          fontSize: 9,
                          color: 'var(--text, #f8fafc)',
                          lineHeight: 1.35,
                          marginBottom: 7,
                          padding: '5px 8px',
                          borderRadius: 8,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        <span style={{ color: cMeta.color, fontWeight: 700 }}>ℹ </span>
                        {localizeKgText(b.notes, units)}
                      </div>
                    )}
                    <div
                      style={{
                        height: 3,
                        borderRadius: 2,
                        background: 'var(--surface-2, #181d26)',
                        overflow: 'hidden',
                        marginBottom: 7,
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${cPct}%`,
                          borderRadius: 2,
                          background: cAllDone ? 'var(--accent, #00e68a)' : cMeta.color,
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                    <ul
                      style={{
                        padding: 0,
                        margin: 0,
                        listStyle: 'none',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {b.exercises.map((ex, j) => {
                        const isDone = cooldownDone[`c_${i}_${j}`];
                        const isTimer = coolTimer && coolTimer.i === i && coolTimer.j === j;
                        const clabel = cooldownLabel(ex.exerciseId);
                        return (
                          <li key={j} style={{ listStyle: 'none' }}>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
                              <button
                                type="button"
                                data-cool-item={`${i}_${j}`}
                                aria-pressed={isDone}
                                aria-label={`${clabel} — ${isDone ? 'выполнено' : 'отметить'}`}
                                onClick={() => {
                                  hapticImpact(isDone ? 'light' : 'medium');
                                  toggleCooldown(i, j);
                                }}
                                style={{
                                  minHeight: 44,
                                  flex: 1,
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 10,
                                  padding: '9px 10px',
                                  borderRadius: 'var(--ath-radius, 14px)',
                                  cursor: 'pointer',
                                  textAlign: 'left',
                                  minWidth: 0,
                                  background: isDone
                                    ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                    : 'var(--surface-2, #181d26)',
                                  border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                                  borderLeft: `3px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : cMeta.color}`,
                                  boxShadow: isDone
                                    ? 'none'
                                    : 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
                                  opacity: isDone ? 0.92 : 1,
                                  transition: 'all 0.2s',
                                }}
                              >
                                <span
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 9,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    marginTop: 1,
                                    background: isDone
                                      ? 'var(--accent-gradient, linear-gradient(135deg, #00e68a, #00b864))'
                                      : `var(--surface-2, #181d26)`,
                                    color: 'var(--text, #f8fafc)',
                                    fontSize: 12,
                                    fontWeight: 800,
                                    boxShadow: 'none',
                                  }}
                                >
                                  {isDone ? '✓' : j + 1}
                                </span>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                  <span
                                    style={{
                                      fontSize: 11.5,
                                      fontWeight: isDone ? 600 : 700,
                                      color: isDone
                                        ? 'var(--text-secondary, rgba(248,250,252,0.82))'
                                        : 'var(--text, #f8fafc)',
                                      textDecoration: isDone ? 'line-through' : 'none',
                                      lineHeight: 1.35,
                                      display: 'block',
                                      wordBreak: 'break-word',
                                    }}
                                  >
                                    {clabel}
                                  </span>
                                  <span
                                    style={{
                                      display: 'flex',
                                      gap: 6,
                                      flexWrap: 'wrap',
                                      alignItems: 'center',
                                      marginTop: 3,
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: 9,
                                        fontWeight: 800,
                                        padding: '2px 7px',
                                        borderRadius: 999,
                                        background: isDone ? 'var(--accent-soft, rgba(0,230,138,0.14))' : cMeta.bg,
                                        color: isDone ? 'var(--accent, #00e68a)' : cMeta.color,
                                        border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : cMeta.border}`,
                                      }}
                                    >
                                      ⏱ {ex.durationSec}с
                                    </span>
                                    {'note' in ex && (ex as any).note && (
                                      <span
                                        style={{
                                          fontSize: 9,
                                          color: isDone
                                            ? 'var(--text-muted, rgba(248,250,252,0.58))'
                                            : 'var(--text-dim, rgba(248,250,252,0.68))',
                                          lineHeight: 1.3,
                                        }}
                                      >
                                        {localizeKgText(String((ex as any).note), units)}
                                      </span>
                                    )}
                                  </span>
                                </span>
                                <span
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: 28,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    marginTop: 1,
                                    background: isDone ? 'var(--accent, #00e68a)' : 'var(--surface-2, #181d26)',
                                    color: isDone
                                      ? 'var(--accent-contrast, #06281c)'
                                      : 'var(--text-faint, rgba(248,250,252,0.48))',
                                    border: `1px solid ${isDone ? 'var(--accent-line, rgba(0,230,138,0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                                    fontSize: 11,
                                    fontWeight: 800,
                                  }}
                                >
                                  {isDone ? '✓' : '○'}
                                </span>
                              </button>
                              {isTimer ? (
                                <ItemCountdownTimer
                                  timer={coolTimer!}
                                  variant="cooldown"
                                  onComplete={() => {
                                    setCooldownDone((prev) => ({ ...prev, [`c_${i}_${j}`]: true }));
                                    setCoolTimer(null);
                                  }}
                                />
                              ) : (
                                <button
                                  type="button"
                                  disabled={isDone}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!isDone) {
                                      hapticImpact('light');
                                      setCoolTimer({
                                        i,
                                        j,
                                        endsAt: Date.now() + ex.durationSec * 1000,
                                        total: ex.durationSec,
                                      });
                                    }
                                  }}
                                  style={{
                                    minHeight: 44,
                                    alignSelf: 'center',
                                    padding: '7px 9px',
                                    borderRadius: 'var(--ath-radius-sm, 10px)',
                                    fontSize: 10,
                                    fontWeight: 700,
                                    cursor: isDone ? 'not-allowed' : 'pointer',
                                    border: '1px solid var(--accent-cyan, #38bdf8)',
                                    background: isDone
                                      ? 'var(--surface-2, #181d26)'
                                      : 'var(--info-soft, rgba(56,189,248,0.14))',
                                    color: isDone
                                      ? 'var(--text-faint, rgba(248,250,252,0.48))'
                                      : 'var(--accent-cyan, #38bdf8)',
                                    flexShrink: 0,
                                    opacity: isDone ? 0.55 : 1,
                                  }}
                                  aria-label={`Таймер ${clabel}`}
                                >
                                  {isDone ? '✓' : '⏱'}
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            );
          })}
          <button style={{ minHeight: 44, ...BTN, width: '100%', marginTop: 12 }} onClick={() => exitSession()}>
            ✓ Завершить и выйти
          </button>
          <SkipBar
            reasons={COOLDOWN_SKIP_REASONS}
            label="заминку"
            onSkip={(reason) => {
              skipCooldownReasonRef.current = reason;
              exitSession();
            }}
          />
        </div>
      )}

      {phase === 'done' && (
        <div style={CARD}>
          {/* Визуальная шапка итога: кто/сколько/когда — сразу читается */}
          <div
            style={{
              margin: '-12px -12px 10px',
              padding: '12px 12px 10px',
              borderRadius: '14px 14px 0 0',
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 11,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                fontSize: 17,
                flexShrink: 0,
              }}
            >
              🏁
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {done ? '✅ Тренировка завершена' : 'Тренировка закрыта'}
              </div>
              {/* Пустое завершение (done === null) не печатает «undefined» в дате. */}
              <div
                style={{
                  fontSize: 10,
                  color: 'var(--text, #f8fafc)',
                  opacity: 0.9,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {done ? `${done.date} · ${done.startTime}–${done.endTime} · фокус: ${done.focus}` : null}
              </div>
            </div>
            {done && done.durationMin > 0 && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  padding: '4px 9px',
                  borderRadius: 999,
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
                  whiteSpace: 'nowrap',
                }}
              >
                {done.durationMin} мин
              </span>
            )}
          </div>

          {!done && (
            <div
              data-pl="done-empty"
              style={{
                marginBottom: 10,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                Подходы не записаны
              </div>
              <div
                style={{ fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.85, lineHeight: 1.4, marginBottom: 8 }}
              >
                Тренировка закрыта без единого подхода — в дневник ничего не попало.
              </div>
              <button
                type="button"
                data-act="done-back-to-start"
                onClick={() => {
                  setPhase('ready');
                  setDone(null);
                }}
                style={{
                  minHeight: 44,
                  ...BTN,
                  width: '100%',
                  background: 'transparent',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                }}
              >
                ← Вернуться к старту
              </button>
            </div>
          )}

          {done && (
            <button
              type="button"
              data-act="session-share"
              onClick={() => {
                const text = [
                  `🏋️ ${done.focus} · ${done.date}`,
                  `${done.totalSets} подходов · ${volumeLabel(done.totalVolume, units, { roundMetric: true })} · ${done.durationMin} мин`,
                  done.prCount > 0 ? `🏆 Новых рекордов: ${done.prCount}` : '',
                  'BodyBuildHealth',
                ]
                  .filter(Boolean)
                  .join('\n');
                // Windows desktop: shareText копирует текст в буфер — честно
                // сообщаем результат тостом (APK — системный Share-диалог).
                void shareText({ title: 'Тренировка BodyBuildHealth', text }).then(
                  (ok) => {
                    if (ok) toastStore.success('Скопировано в буфер обмена');
                    else toastStore.error('Не удалось скопировать тренировку');
                  },
                  () => {
                    toastStore.error('Не удалось скопировать тренировку');
                  },
                );
              }}
              style={{ ...BTN_GHOST, width: '100%', minHeight: 48, marginBottom: 8 }}
            >
              ↗ Поделиться тренировкой
            </button>
          )}
          {/* Отчёт длинный, а сессия уже сохранена: выход — сразу под шапкой итога. */}
          <button
            type="button"
            data-act="session-done-close"
            onClick={() => {
              try {
                window.dispatchEvent(new Event('he-workout-close'));
              } catch {
                /* ignore */
              }
            }}
            style={{ minHeight: 44, ...BTN, width: '100%', marginBottom: 10 }}
          >
            ✓ Готово — к тренировкам
          </button>

          {/* Сводный отчёт по проведённой тренировке: общий + по упражнениям и мышцам.
              Блоки включаются чекбоксами, выбор запоминается. */}
          {done && (
            <div style={{ marginTop: 8 }}>
              <WorkoutSummaryReport
                workouts={[sessionToWorkoutLog(done)]}
                title="Сводка тренировки"
                subtitle={`${done.focus || 'Тренировка'}${done.durationMin ? ` · ${done.durationMin} мин` : ''}`}
                storageKey="he_workout_done_blocks"
                blocks={doneBlocks}
                onBlocksChange={setDoneBlocks}
                previousWorkouts={doneHistory.slice(0, 1)}
                previousLabel="прошлой тренировкой"
                baselineWorkouts={doneHistory}
                level={profile.level}
                plan={donePlan}
                hide={['next']}
              />
            </div>
          )}

          {/* Психология: чек-ин сессии (уверенность/активация/фокус) */}
          <MindsetCheckinCard sessionId={done?.sessionId} />

          {/* Мобильность: растяжка после тренировки + чек-ин ROM */}
          <MobilityPostPanel sessionId={done?.sessionId} />

          {/* План/факт и метрики дублировали блоки отчёта. Показываем их только
              если соответствующий блок в «Итоге» выключен — экран короче, а
              информация не теряется. */}
          {!doneBlocks.includes('plan') && (
            <>
              <div style={ROW}>
                <span>Объём факт vs план:</span>
                <span style={{ color: ACCENT }}>
                  {unitLessWeight(factVol.volume, units)} / {unitLessWeight(planned.volume, units)}{' '}
                  {weightUnitLabel(units)}·пов
                </span>
              </div>
              <div style={ROW}>
                <span>Сеты факт vs план:</span>
                <span style={{ color: ACCENT }}>
                  {factVol.sets} / {planned.sets}
                </span>
              </div>
              <div style={{ ...SMALL, marginTop: 8 }}>
                Реализация объёма: {planned.volume > 0 ? Math.round((factVol.volume / planned.volume) * 100) : 0}%
              </div>
            </>
          )}
          {topE1RM.e1rm > 0 && (
            <div
              style={{
                marginTop: 8,
                padding: 10,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                border: '1px solid var(--info, #1e90ff)',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info, #1e90ff)' }}>
                🎯 Оценка 1RM (Epley) по лучшему сету
              </div>
              <div style={{ ...SMALL, marginTop: 4 }}>
                <b style={{ color: 'var(--text, #f8fafc)' }}>{topE1RM.exercise}</b>:{' '}
                {unitLessWeight(topE1RM.weight, units)}
                {weightUnitLabel(units)}×{topE1RM.reps} → e1RM ≈{' '}
                <b style={{ color: 'var(--info, #1e90ff)' }}>
                  {unitLessWeight(topE1RM.e1rm, units)} {weightUnitLabel(units)}
                </b>
              </div>
              <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                Обновите workMax для этой группы в профиле, если e1RM выше текущего — веса в плане пересчитаются.
              </div>
            </div>
          )}
          {nextPlan.length > 0 && (
            <div
              style={{
                marginTop: 10,
                padding: 10,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                background: anyDeload
                  ? 'var(--danger-soft, rgba(255,71,87,0.14))'
                  : 'var(--accent-soft, rgba(0,230,138,0.14))',
                border:
                  '1px solid ' + (anyDeload ? 'var(--danger, #ff4757)' : 'var(--accent-line, rgba(0,230,138,0.45))'),
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: anyDeload ? 'var(--danger, #ff4757)' : ACCENT,
                  marginBottom: 6,
                }}
              >
                {anyDeload ? '⚠ Прогрессия + сигнал делода' : '📈 Прогрессия к следующей сессии (double progression)'}
              </div>
              {anyDeload && (
                <div style={{ fontSize: 10, color: 'var(--danger, #ff4757)', marginBottom: 6 }}>
                  Высокий RPE на нескольких сетах или плато — сделайте разгрузку: объём −15–20%, интенсивность
                  сохраните. Цель ниже уже с учётом 90%.
                </div>
              )}
              {nextPlan.map((s, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 10,
                    color: 'var(--text, #f8fafc)',
                    lineHeight: 1.5,
                    marginBottom: 4,
                    paddingLeft: 4,
                    borderLeft:
                      '2px solid ' +
                      (s.kind === 'deload' ? 'var(--danger, #ff4757)' : 'var(--accent-line, rgba(0,230,138,0.45))'),
                  }}
                >
                  <b style={{ color: 'var(--text, #f8fafc)' }}>{s.name}</b> {localizeSetCode(s.from, units)} →{' '}
                  <b style={{ color: 'var(--text, #f8fafc)' }}>{localizeSetCode(s.to, units)}</b>.{' '}
                  <span style={{ color: 'var(--text, #f8fafc)' }}>{localizeKgText(s.note, units)}</span>
                </div>
              ))}
            </div>
          )}
          {/* Подробности сессии: RIR-калибровка, метрики, PR, отдых, сравнение.
              В зале они не нужны сразу — по умолчанию свёрнуты в одну строку. */}
          {hasDoneDetails && (
            <button
              type="button"
              data-act="done-more"
              aria-expanded={doneMoreOpen}
              onClick={() => {
                hapticImpact('light');
                setDoneMoreOpen((v) => !v);
              }}
              style={{
                minHeight: 44,
                marginTop: 10,
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                color: 'var(--text, #f8fafc)',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              <span>📋 Подробности: RIR-калибровка, метрики, отдых, сравнение</span>
              <span style={{ opacity: 0.7 }}>{doneMoreOpen ? '▲' : '▼'}</span>
            </button>
          )}
          {doneMoreOpen && hasDoneDetails && (
            <>
              {/* RIR-калибровка: фидбек по каждому упражнению */}
              {rirFeedback && rirFeedback.exerciseFeedbacks.length > 0 && (
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background:
                      rirFeedback.sessionQuality === 'отлично'
                        ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                        : rirFeedback.sessionQuality === 'плохо'
                          ? 'var(--danger-soft, rgba(255,71,87,0.14))'
                          : 'var(--warning, #ffa502)',
                    border:
                      '1px solid ' +
                      (rirFeedback.sessionQuality === 'отлично'
                        ? 'var(--accent-line, rgba(0,230,138,0.45))'
                        : rirFeedback.sessionQuality === 'плохо'
                          ? 'var(--danger, #ff4757)'
                          : 'var(--warning, #ffa502)'),
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color:
                        rirFeedback.sessionQuality === 'отлично'
                          ? 'var(--accent, #00e68a)'
                          : rirFeedback.sessionQuality === 'плохо'
                            ? 'var(--danger, #ff4757)'
                            : 'var(--warning, #ffa502)',
                      marginBottom: 6,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>🎯 RIR-калибровка: {rirFeedback.sessionQuality}</span>
                    <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text, #f8fafc)' }}>
                      bias {rirFeedback.overallBias > 0 ? '+' : ''}
                      {rirFeedback.overallBias} RIR
                    </span>
                  </div>
                  {rirFeedback.exerciseFeedbacks.map((f, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: 10,
                        color: 'var(--text, #f8fafc)',
                        lineHeight: 1.5,
                        marginBottom: 4,
                        paddingLeft: 4,
                        borderLeft:
                          '2px solid ' +
                          (Math.abs(f.bias) > 1
                            ? 'var(--danger, #ff4757)'
                            : Math.abs(f.bias) > 0.3
                              ? 'var(--warning, #ffa502)'
                              : 'var(--accent, #00e68a)'),
                      }}
                    >
                      <b style={{ color: 'var(--text, #f8fafc)' }}>{f.name}</b>
                      <span style={{ color: 'var(--text, #f8fafc)' }}>
                        {' '}
                        bias {f.bias > 0 ? '+' : ''}
                        {f.bias} · согласованность {f.consistency}% — {f.recommendation}
                      </span>
                    </div>
                  ))}
                  <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)', marginTop: 6 }}>
                    RIR-калибровка накапливается: чем больше подходов с RPE, тем точнее рекомендации.
                  </div>
                </div>
              )}
              {lms && (
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                    border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  }}
                >
                  <div style={{ ...LABEL, color: ACCENT }}>
                    {doneBlocks.includes('totals') ? '📊 Интенсивность сессии' : '📊 Метрики сессии'} (
                    {lms.exerciseCount} упр.)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, marginTop: 6 }}>
                    {!doneBlocks.includes('totals') && (
                      <>
                        <div style={SMALL}>
                          Тоннаж:{' '}
                          <b style={{ color: 'var(--text, #f8fafc)' }}>
                            {roundedWeightNumber(lms.metrics.tonnage, units)}
                          </b>{' '}
                          {weightUnitLabel(units)}
                        </div>
                        <div style={SMALL}>
                          КПШ: <b style={{ color: 'var(--text, #f8fafc)' }}>{lms.metrics.kpsh}</b>
                        </div>
                      </>
                    )}
                    <div style={SMALL}>
                      Инт.отн: <b style={{ color: 'var(--text, #f8fafc)' }}>{lms.metrics.relIntensity.toFixed(3)}</b>
                    </div>
                    <div style={SMALL}>
                      УОИ: <b style={{ color: 'var(--text, #f8fafc)' }}>{lms.metrics.uoi.toFixed(3)}</b>
                    </div>
                    <div style={SMALL}>
                      Инт.Ф+Б: <b style={{ color: 'var(--text, #f8fafc)' }}>{Math.round(lms.metrics.intFB)}</b>
                    </div>
                    <div style={SMALL}>
                      Ср.вес:{' '}
                      <b style={{ color: 'var(--text, #f8fafc)' }}>
                        {roundedWeightNumber(lms.metrics.avgWeight, units)}
                      </b>{' '}
                      {weightUnitLabel(units)} · {lms.minutes} мин
                    </div>
                  </div>
                </div>
              )}
              {!doneBlocks.includes('prs') && prs.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div style={LABEL}>🏆 Последние PR:</div>
                  {prs.map((p, i) => (
                    <div key={i} style={SMALL}>
                      • {p.exercise}: {unitLessWeight(p.weight, units)}
                      {weightUnitLabel(units)}×{p.reps} ({p.date})
                    </div>
                  ))}
                </div>
              )}

              {/* история отдыха */}
              {restHistory.length > 0 && (
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                    border: '1px solid var(--warning, #ffa502)',
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: 'var(--warning, #ffa502)',
                      marginBottom: 6,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>⏱ История отдыха</span>
                    <button
                      onClick={() => setRestHistory([])}
                      style={{
                        minHeight: 44,
                        fontSize: 9,
                        padding: '2px 8px',
                        borderRadius: 4,
                        border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                        background: 'transparent',
                        color: 'var(--text, #f8fafc)',
                        cursor: 'pointer',
                      }}
                    >
                      Очистить
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4, marginBottom: 6 }}>
                    <div style={SMALL}>
                      Всего отдыха:{' '}
                      <b style={{ color: 'var(--text, #f8fafc)' }}>
                        {Math.floor(restHistory.reduce((s, r) => s + r.duration, 0) / 60)}
                      </b>{' '}
                      мин
                    </div>
                    <div style={SMALL}>
                      Периодов: <b style={{ color: 'var(--text, #f8fafc)' }}>{restHistory.length}</b>
                    </div>
                    <div style={SMALL}>
                      Средний:{' '}
                      <b style={{ color: 'var(--text, #f8fafc)' }}>
                        {Math.round(restHistory.reduce((s, r) => s + r.duration, 0) / restHistory.length)}
                      </b>{' '}
                      сек
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 120, overflowY: 'auto' }}>
                    {restHistory.map((r, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 9,
                          color: 'var(--text, #f8fafc)',
                          padding: '2px 4px',
                          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        <span style={{ flex: 1 }}>{r.exercise}</span>
                        <span style={{ color: ACCENT, fontVariantNumeric: 'tabular-nums' }}>
                          {Math.floor(r.duration / 60)}:{String(r.duration % 60).padStart(2, '0')}
                        </span>
                        <span style={{ color: 'var(--text, #f8fafc)', marginLeft: 8 }}>{r.timestamp}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* сравнение с предыдущей сессией */}
              {sessionComparison && sessionComparison.older && (
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--info-soft, rgba(56,189,248,0.14))',
                    border: '1px solid var(--info, #1e90ff)',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--info, #1e90ff)', marginBottom: 6 }}>
                    📊 Сравнение с предыдущей сессией ({sessionComparison.older.date})
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 4 }}>
                    {[
                      {
                        label: 'Тоннаж',
                        cur: done?.totalVolume || 0,
                        prev: sessionComparison.older.totalVolume,
                        unit: 'кг',
                        isKg: true,
                      },
                      {
                        label: 'Подходы',
                        cur: done?.totalSets || 0,
                        prev: sessionComparison.older.totalSets,
                        unit: '',
                      },
                      {
                        label: 'Повторы',
                        cur: done?.totalReps || 0,
                        prev: sessionComparison.older.totalReps,
                        unit: '',
                      },
                      {
                        label: 'Интенсив.',
                        cur: done?.avgIntensity || 0,
                        prev: sessionComparison.older.avgIntensity,
                        unit: '',
                      },
                    ].map((item) => {
                      const delta = item.cur - item.prev;
                      const pct = item.prev > 0 ? Math.round((delta / item.prev) * 100) : 0;
                      const positive = delta > 0;
                      return (
                        <div
                          key={item.label}
                          style={{ padding: 6, borderRadius: 6, background: 'var(--surface-2, #181d26)' }}
                        >
                          <div style={{ fontSize: 9, color: 'var(--text, #f8fafc)' }}>{item.label}</div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #f8fafc)' }}>
                            {item.isKg ? roundedWeightNumber(item.cur, units) : Math.round(item.cur)}
                            {item.isKg ? weightUnitLabel(units) : item.unit}
                          </div>
                          <div
                            style={{
                              fontSize: 9,
                              color: positive
                                ? 'var(--accent, #00e68a)'
                                : delta < 0
                                  ? 'var(--danger, #ff4757)'
                                  : 'var(--text, #f8fafc)',
                            }}
                          >
                            {delta > 0 ? '+' : ''}
                            {item.isKg ? roundedWeightNumber(delta, units) : delta} ({pct > 0 ? '+' : ''}
                            {pct}%)
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* delta по упражнениям vs лучший результат */}
              {exerciseBestDeltas.length > 0 && (
                <div
                  style={{
                    marginTop: 10,
                    padding: 10,
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                    border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: ACCENT, marginBottom: 6 }}>
                    🏋️ Упражнения: текущий лучший vs предыдущий
                  </div>
                  {exerciseBestDeltas.map((d, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '4px 0',
                        borderBottom:
                          i < exerciseBestDeltas.length - 1
                            ? '1px solid var(--border-subtle, rgba(255,255,255,0.08))'
                            : 'none',
                      }}
                    >
                      <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', flex: 1 }}>{d.name}</span>
                      <span style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginRight: 6 }}>
                        {unitLessWeight(d.prevBest, units)} → {unitLessWeight(d.currentBest, units)}
                        {weightUnitLabel(units)}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color:
                            d.delta > 0
                              ? 'var(--accent, #00e68a)'
                              : d.delta < 0
                                ? 'var(--danger, #ff4757)'
                                : 'var(--text, #f8fafc)',
                          minWidth: 50,
                          textAlign: 'right',
                        }}
                      >
                        {d.delta > 0 ? '+' : ''}
                        {unitLessWeight(d.delta, units)}
                        {weightUnitLabel(units)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <button
            style={{ minHeight: 44, ...BTN_GHOST, width: '100%', marginTop: 8 }}
            onClick={() => {
              if (!done) return;
              // Текст собирает движок: тот же отчёт, что в дневнике и на экране.
              const log = sessionToWorkoutLog(done);
              const summary = buildWorkoutSummary([log], doneHistory);
              const cmp =
                doneHistory.length > 0
                  ? compareWorkoutSummaries(summary, buildWorkoutSummary(doneHistory.slice(0, 1)))
                  : null;
              const planVs = donePlan && donePlan.length > 0 ? comparePlanVsActual(donePlan, summary) : null;
              const footer: string[] = [];
              if (nextPlan.length > 0) {
                footer.push('📈 Следующая сессия:');
                nextPlan.forEach((s) => footer.push(`  ${s.name}: ${s.from} → ${s.to} (${s.note})`));
              }
              const text = buildWorkoutReportText(
                summary,
                {
                  level: profile.level,
                  comparison: cmp,
                  comparisonLabel: 'прошлой тренировкой',
                  plan: planVs,
                  details: buildSetDetails([log]),
                  header: `🏋️ Тренировка: ${done.focus} — ${done.date}\n⏱ ${done.startTime}–${done.endTime} (${done.durationMin} мин)`,
                  footer,
                },
                getProfileUnits(),
              );
              navigator.clipboard
                ?.writeText(text)
                .then(() => {
                  setCopyDone(true);
                  setTimeout(() => setCopyDone(false), 1800);
                  if (timerSoundSettings.vibrate) hapticNotify('success');
                })
                .catch(() => {});
            }}
          >
            {copyDone ? '✓ Скопировано' : '📋 Копировать сводку'}
          </button>
          <button
            type="button"
            data-act="session-done-close"
            style={{ minHeight: 44, ...BTN, width: '100%', marginTop: 8 }}
            onClick={() => {
              // Итог — конечный экран плеера: явный выход обратно в зону проведения.
              try {
                window.dispatchEvent(new Event('he-workout-close'));
              } catch {
                /* ignore */
              }
            }}
          >
            ✓ Готово — к тренировкам
          </button>
          <button
            style={{ minHeight: 44, ...BTN_GHOST, width: '100%', marginTop: 8 }}
            onClick={() => {
              // Только свою запись: иначе кнопка стирала бы уже начатую тренировку
              // (вторая вкладка/виджет), легшую в ключ после завершения.
              const finishedId = done?.sessionId;
              setDone(null);
              setDoneMoreOpen(false);
              setOpenSet({});
              setExOpen({});
              setWarmupBlocks([]);
              setCooldownBlocks([]);
              setSession(null);
              savedRef.current = false;
              if (finishedId) {
                clearActiveSession(finishedId);
                clearActivePlanDay(finishedId);
                clearSessionClock(finishedId);
              }
              setPhase('ready');
            }}
          >
            ← Новая тренировка
          </button>
          {days.length > 1 && dayIdx < days.length - 1 && (
            <button
              style={{ minHeight: 44, ...BTN, width: '100%', marginTop: 8 }}
              onClick={() => {
                setDone(null);
                setDoneMoreOpen(false);
                setOpenSet({});
                setExOpen({});
                setWarmupBlocks([]);
                setCooldownBlocks([]);
                setSession(null);
                savedRef.current = false;
                setPhase('ready');
                selectDay(dayIdx + 1);
              }}
            >
              ➡ Следующий день: {days[dayIdx + 1]?.label} ({dayIdx + 2}/{days.length})
            </button>
          )}
        </div>
      )}

      {/* Липкий нижний таймер для зала (в «Зал-фокусе» отдых живёт в верхней карточке) */}
      {phase === 'main' && timerRunning && !(focusMode && !!session) && (
        <FloatingRestBar
          clock={restClock}
          onSkip={skipRestTimer}
          onAdd15={addRest15}
          onSub15={subRest15}
          sourceLabel={restSourceLabel}
          countUp={restCountMode === 'stopwatch'}
        />
      )}
      {/* Undo последнего подхода (снекбар 6.5 с, поверх контента) */}
      {undoInfo && <UndoSnackbar label={undoInfo.label} onUndo={undoLastAction} onDismiss={clearUndo} />}
      <GymProfileSheet
        open={gymProfileOpen}
        onClose={() => setGymProfileOpen(false)}
        onProfileChanged={(profile) => {
          setGymProfile(profile);
          widgetPushRef.current = 0;
          pushWorkoutAndTrainingWidgets();
        }}
      />
      {/* Невидимый тикер: завершает отдых/предупреждает за 5с без рендера родителя */}
      <RestTimerEngine clock={restClock} onComplete={completeRest} onWarning={warnRest} />
      {exitConfirm && (
        <ConditionalBodyPortal active={focusOverlayActive}>
          <div
            data-session="exit-confirm"
            role="dialog"
            aria-modal="true"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9600,
              background: 'rgba(6, 8, 12, 0.82)',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              // Нижний inset — чтобы системная навигация/жест-бар не перекрывали
              // кнопку «Остаться в тренировке».
              padding: '12px 12px calc(12px + env(safe-area-inset-bottom))',
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: 420,
                background: 'var(--surface-1, #12161d)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                borderRadius: 'var(--ath-radius, 14px)',
                padding: 14,
                boxShadow: 'var(--ath-shadow-card, 0 1px 0 rgba(255,255,255,0.04) inset, 0 8px 24px rgba(0,0,0,0.28))',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
                Завершить тренировку?
              </div>
              {(() => {
                const liveExit = liveSessionRef.current ?? session;
                const setsDoneCount = (liveExit?.exercises || []).reduce((s, e) => s + (e.sets || []).length, 0);
                const vol = Math.round((liveExit?.exercises || []).reduce((s, e) => s + (e.totalVolume || 0), 0));
                const prCnt = (liveExit?.exercises || []).reduce(
                  (s, e) => s + (e.sets || []).filter((st) => st.isPR).length,
                  0,
                );
                const elapsed = sessionElapsedSec(sessionClock);
                return (
                  <>
                    <div
                      data-session="finish-summary"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: 6,
                        marginBottom: 10,
                      }}
                    >
                      {[
                        ['Подходы', String(setsDoneCount)],
                        ['Объём', volumeLabel(vol, units)],
                        ['Время', formatClock(elapsed)],
                      ].map(([label, value]) => (
                        <div
                          key={label}
                          style={{
                            padding: '7px 8px',
                            borderRadius: 'var(--ath-radius-sm, 10px)',
                            background: 'var(--surface-2, #181d26)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          }}
                        >
                          <div
                            style={{ fontSize: 9, color: 'var(--text-dim, rgba(255,255,255,0.6))', fontWeight: 700 }}
                          >
                            {label}
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              color: 'var(--text, #f8fafc)',
                              fontWeight: 900,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {value}
                          </div>
                        </div>
                      ))}
                    </div>
                    {prCnt > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--warning, #ffa502)', fontWeight: 800, marginBottom: 8 }}>
                        🏆 Новых рекордов в подходе: {prCnt}
                      </div>
                    )}
                    <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.45, marginBottom: 8 }}>
                      Записанные подходы сохранятся в дневник, незаполненные останутся в плане.
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: 'var(--text-dim, rgba(255,255,255,0.7))',
                        marginBottom: 4,
                      }}
                    >
                      Оценка тяжести тренировки (sRPE)
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
                      {[6, 7, 8, 9, 10].map((v) => {
                        const active = srpeEditedRef.current && sessionRPE === v;
                        return (
                          <button
                            key={v}
                            type="button"
                            data-act={`finish-srpe-${v}`}
                            aria-pressed={active}
                            onClick={() => {
                              srpeEditedRef.current = true;
                              setSessionRPE(v);
                            }}
                            style={{
                              minHeight: 44,
                              minWidth: 44,
                              borderRadius: 'var(--ath-radius, 14px)',
                              border: active
                                ? '1px solid var(--accent, #00e68a)'
                                : '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                              background: active
                                ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                                : 'var(--surface-2, #181d26)',
                              color: active ? 'var(--accent, #00e68a)' : 'var(--text, #f8fafc)',
                              fontSize: 12,
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            {v}
                          </button>
                        );
                      })}
                    </div>
                    <label
                      style={{
                        display: 'block',
                        fontSize: 10,
                        fontWeight: 800,
                        color: 'var(--text-dim, rgba(255,255,255,0.7))',
                        marginBottom: 4,
                      }}
                    >
                      Заметка к тренировке (необязательно)
                      <input
                        data-session="finish-note"
                        type="text"
                        value={sessionNote}
                        maxLength={160}
                        placeholder="Самочувствие, техника, что улучшить…"
                        onChange={(e) => setSessionNote(e.target.value)}
                        style={{
                          width: '100%',
                          boxSizing: 'border-box',
                          minHeight: 44,
                          marginTop: 4,
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                          background: 'var(--surface-2, #181d26)',
                          color: 'var(--text, #f8fafc)',
                          padding: '8px 10px',
                          fontSize: 12,
                        }}
                      />
                    </label>
                  </>
                );
              })()}
              <button
                type="button"
                data-act="exit-save"
                onClick={() => {
                  hapticImpact('medium');
                  confirmExitAndSave();
                }}
                style={{ ...BTN, width: '100%', minHeight: 48 }}
              >
                Сохранить и завершить
              </button>
              <button
                type="button"
                onClick={() => setExitConfirm(false)}
                style={{ ...BTN_GHOST, width: '100%', minHeight: 48, marginTop: 8 }}
              >
                Остаться в тренировке
              </button>
            </div>
          </div>
        </ConditionalBodyPortal>
      )}
    </div>
  );
};

export const SessionPlayer = React.memo(SessionPlayerInner);
SessionPlayer.displayName = 'SessionPlayer';

export default SessionPlayer;
