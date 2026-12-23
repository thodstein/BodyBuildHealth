/**
 * useStrengthSportPlanLive.ts — журнал сессий, замкнутый цикл, safety override,
 * калибровка ПМ и производные прогресса/сравнения недель (вынесено из StrengthSportPlanView.tsx).
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import {
  buildWeekProgress,
  canRedoPlanHistory,
  canUndoPlanHistory,
  comparePlanWeeks,
  comparePlanWeeksActual,
  type SSPlanHistory,
} from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import { calibrateWorkMaxFromLogs } from '../../../engines/strength-sport/strength-sport-pm-calibration.engine';
import { buildClosedLoopAdvice } from '../../../engines/strength-sport/strength-sport-closed-loop.engine';
import { SS_PAIN_LOG_KEY } from '../../../engines/strength-sport/strength-sport-safety-advisory.engine';
import {
  loadSessionLog,
  SESSION_LOG_KEY,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import { planLogsFactSig, savedPainSafetySS } from './strength-sport-planview-helpers';
import { PHASE_RU, ruLabel } from './StrengthUI';
import { useSsT } from './strength-sport-i18n';
import type { SsReplanInfo } from './useStrengthSportPlanHistory';

const PHASE_EN: Record<string, string> = {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  peaking: 'Peak',
  deload: 'Deload',
  transition: 'Transition',
  taper: 'Taper',
  integration: 'Integration',
};

export type SsUpdateExProp = (
  wkIdx: number,
  day: number,
  exId: string,
  patch: Partial<{ weight: number; reps: string; rir: number }>,
  occurrence?: number,
) => void;
export type SsUpdateSetProp = (
  wkIdx: number,
  day: number,
  exId: string,
  setIdx: number,
  patch: Partial<{ weight: number; reps: number; rir: number; distanceM: number; timeCapS: number }>,
  occurrence?: number,
) => void;
export type SsMoveExProp = (wkIdx: number, day: number, exId: string, dir: -1 | 1, occurrence?: number) => void;
export type SsMedleyChangeProp = (id: string, patch: { distanceM?: number; timeCapS?: number }) => void;

type UseStrengthSportPlanLiveArgs = {
  plan: StrengthSportPlan;
  history: SSPlanHistory;
  replanInfo: SsReplanInfo | null;
  onLogChange?: () => void;
  onUpdateExProp: SsUpdateExProp;
  onUpdateSetProp: SsUpdateSetProp;
  onMoveExProp: SsMoveExProp;
  onMedleyChangeProp: SsMedleyChangeProp;
  rememberBeforeEdit: () => void;
  clearReplanInfo: () => void;
};

export function useStrengthSportPlanLive({
  plan,
  history,
  replanInfo,
  onLogChange,
  onUpdateExProp,
  onUpdateSetProp,
  onMoveExProp,
  onMedleyChangeProp,
  rememberBeforeEdit,
  clearReplanInfo,
}: UseStrengthSportPlanLiveArgs) {
  const { L } = useSsT();
  const onUpdateEx: SsUpdateExProp = (wkIdx, day, exId, patch, occurrence) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onUpdateExProp(wkIdx, day, exId, patch, occurrence);
  };
  const onUpdateSet: SsUpdateSetProp = (wkIdx, day, exId, setIdx, patch, occurrence) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onUpdateSetProp(wkIdx, day, exId, setIdx, patch, occurrence);
  };
  const onMoveEx: SsMoveExProp = (wkIdx, day, exId, dir, occurrence) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onMoveExProp(wkIdx, day, exId, dir, occurrence);
  };
  const onMedleyChange: SsMedleyChangeProp = (id, patch) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onMedleyChangeProp(id, patch);
  };

  const canUndoHistory = canUndoPlanHistory(history);
  const canRedoHistory = canRedoPlanHistory(history);
  // Волна 6 (fix ревью): журнал сессий пишется раннером в localStorage — тик
  // перечитывает его после onLogChange, иначе полосы прогресса остаются старыми.
  const [logTick, setLogTick] = React.useState(0);
  const onLogChangeRef = React.useRef(onLogChange);
  onLogChangeRef.current = onLogChange;
  const bumpLogs = () => {
    setLogTick((t) => t + 1);
    onLogChange?.();
  };

  const sessionLogs = React.useMemo<SSessionSetLog[]>(() => {
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
  }, [plan, logTick]);
  /**
   * Волна 20 (B-25 + контракт импорта журнала): журнал пишут раннер, импорт в карточке
   * прогресса (событие he-ss-session-log-updated) и другой таб (storage). Перечитываем
   * localStorage по событию/хранилищу/фокусу — от нового факта пересчитываются replan-статус,
   * closed-loop, прогресс по журналу, интенсивность и кнопки раннера. Cleanup снимает слушатели.
   */
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const reloadLogs = () => {
      setLogTick((t) => t + 1);
      onLogChangeRef.current?.();
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev && ev.key === SESSION_LOG_KEY) reloadLogs();
    };
    // Волна 21: фокус тоже перечитывает журнал и уведомляет родителя (onLogChange),
    // как события updated/storage — иначе коуч/родитель не узнают о новом факте.
    const onFocus = () => reloadLogs();
    window.addEventListener('he-ss-session-log-updated', reloadLogs);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('he-ss-session-log-updated', reloadLogs);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  /** Волна 20 (B-25): отпечаток факта журнала этого плана — база честного статуса пересборки. */
  const planFactSig = React.useMemo(() => planLogsFactSig(plan, sessionLogs), [plan, sessionLogs]);
  /** Волна 20 (B-25): факт журнала изменился после применённой пересборки — статус «применено» устарел. */
  const replanFactStale = replanInfo !== null && replanInfo.factSig != null && replanInfo.factSig !== planFactSig;
  /** Волна 15: калибровка ПМ по журналу (advisory, применяется только явно) и замкнутый цикл. */
  const pmCalibration = React.useMemo(
    () => calibrateWorkMaxFromLogs(plan || ({} as StrengthSportPlan), sessionLogs),
    [plan, sessionLogs],
  );
  /** Волна 17 (P2-5): тик перечитывания отметки боли после сохранения в карточке боли/другом табе. */
  const [painTick, setPainTick] = React.useState(0);
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPainUpdated = () => setPainTick((t) => t + 1);
    const onStorage = (ev: StorageEvent) => {
      if (ev && ev.key === SS_PAIN_LOG_KEY) setPainTick((t) => t + 1);
    };
    const onFocus = () => setPainTick((t) => t + 1);
    window.addEventListener('he-ss-pain-updated', onPainUpdated);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('he-ss-pain-updated', onPainUpdated);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
  const closedLoop = React.useMemo(
    () =>
      buildClosedLoopAdvice(plan || ({} as StrengthSportPlan), sessionLogs, {
        checkinScore: plan?.inputSnapshot?.checkinScore ?? null,
        // Волна 16 (P2-3): сохранённая отметка боли/красные флаги → stop/caution.
        safety: savedPainSafetySS(),
      }),
    // painTick: перечитать сохранённую отметку боли без ремаунта (событие/фокус/другой таб).
    [plan, sessionLogs, painTick],
  );
  /** Волна 17 (P2-5): safety-блокеры (стоп/осторожно) гейтят действия повышения; override — только явный.
   *  Волна 18: ключ включает id и текст сигнала — смена причины внутри того же id
   *  (красная боль → hard red flag; жёлтая боль → мягкий флаг) сбрасывает override. */
  const safetyItems = closedLoop.items.filter((b) => b.id === 'safety_stop' || b.id === 'safety_caution');
  const safetyBlockers = safetyItems.map((b) => b.id);
  const safetyBlockerKey = safetyItems.map((b) => `${b.id}:${b.text}`).join('|');
  const safetyBlockedLive = safetyBlockers.length > 0;
  const [safetyOverride, setSafetyOverride] = React.useState<{ planId: string; key: string } | null>(null);
  const [safetyOverrideConfirm, setSafetyOverrideConfirm] = React.useState(false);
  React.useEffect(() => {
    setSafetyOverride(null);
    setSafetyOverrideConfirm(false);
  }, [plan.id, safetyBlockerKey]);
  const safetyOverrideActive =
    safetyBlockedLive &&
    safetyOverride != null &&
    safetyOverride.planId === plan.id &&
    safetyOverride.key === safetyBlockerKey;
  const safetyGated = safetyBlockedLive && !safetyOverrideActive;
  /** Снятые пользователем ключи калибровки (дефолт — все предложения выбраны). */
  const [pmDeselected, setPmDeselected] = React.useState<Set<string>>(new Set());
  const togglePmKey = (key: string) =>
    setPmDeselected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const selectedPmSuggestions = pmCalibration.suggestions.filter((s) => !pmDeselected.has(s.key));
  const weekProgress = React.useMemo(() => buildWeekProgress(plan, sessionLogs), [plan, sessionLogs]);
  const progressByWeek = React.useMemo(() => {
    const map = new Map<number, ReturnType<typeof buildWeekProgress>[number]>();
    for (const p of weekProgress) map.set(p.week, p);
    return map;
  }, [weekProgress]);

  const weekOptions = React.useMemo(
    () =>
      plan.weeksData.map((w) => ({
        id: String(w.week),
        label: L(`Неделя ${w.week}`, `Week ${w.week}`),
        desc: `${L(ruLabel(PHASE_RU, w.phase), PHASE_EN[w.phase] ?? w.phase ?? '')}${w.deload ? L(' · разгрузка', ' · deload') : ''}${(w as any).taper ? L(' · тапер', ' · taper') : ''}`,
      })),
    [plan.weeksData, L],
  );
  const [cmpWeekA, setCmpWeekA] = React.useState<string | null>(null);
  const [cmpWeekB, setCmpWeekB] = React.useState<string | null>(null);
  React.useEffect(() => {
    setCmpWeekA(null);
    setCmpWeekB(null);
  }, [plan.id]);
  const weekIds = plan.weeksData.map((w) => String(w.week));
  const compareA = cmpWeekA && weekIds.includes(cmpWeekA) ? cmpWeekA : (weekIds[0] ?? '');
  const compareB = cmpWeekB && weekIds.includes(cmpWeekB) ? cmpWeekB : (weekIds[weekIds.length - 1] ?? '');
  const weekCompare = React.useMemo(
    () => comparePlanWeeks(plan, Number(compareA), Number(compareB)),
    [plan, compareA, compareB],
  );
  const weekCompareActual = React.useMemo(
    () => comparePlanWeeksActual(plan, Number(compareA), Number(compareB), sessionLogs),
    [plan, compareA, compareB, sessionLogs],
  );

  return {
    onUpdateEx,
    onUpdateSet,
    onMoveEx,
    onMedleyChange,
    canUndoHistory,
    canRedoHistory,
    logTick,
    setLogTick,
    bumpLogs,
    sessionLogs,
    planFactSig,
    replanFactStale,
    pmCalibration,
    closedLoop,
    safetyItems,
    safetyBlockers,
    safetyBlockerKey,
    safetyBlockedLive,
    safetyOverride,
    setSafetyOverride,
    safetyOverrideConfirm,
    setSafetyOverrideConfirm,
    safetyOverrideActive,
    safetyGated,
    pmDeselected,
    setPmDeselected,
    togglePmKey,
    selectedPmSuggestions,
    weekProgress,
    progressByWeek,
    weekOptions,
    cmpWeekA,
    setCmpWeekA,
    cmpWeekB,
    setCmpWeekB,
    weekIds,
    compareA,
    compareB,
    weekCompare,
    weekCompareActual,
    painTick,
  };
}
