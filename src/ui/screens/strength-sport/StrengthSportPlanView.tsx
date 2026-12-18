/**
 * StrengthSportPlanView.tsx — шаг «План» конструктора ТА/стронг (вынесен из StrengthSportConstructor для декомпозиции).
 * Презентационный слой: сводка, гант, попытки, контест, кондиция, heatmap, medley, недели, годовой, экспорты.
 * Логика (сборка, правки, годовые пересборки) — колбэки из конструктора; движки не тронуты.
 */
import React from 'react';
import type { StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import type { OutsideLoad } from '../../../engines/outside-load.engine';
import { buildStrengthSportReport } from '../../../engines/strength-sport/strength-sport-finalize.engine';
import { copyText } from './clipboard';
import {
  buildWLMeetPlan,
  wlAttemptRationale,
  WL_STRATEGY_PCT_LABEL,
} from '../../../engines/strength-sport/strength-sport-attempts.engine';
import { calcGAMX } from '../../../engines/strength-sport/strength-sport-gamx.engine';
import { attemptCardLine } from '../../../engines/strength-sport/strength-sport-ta-card.engine';
import {
  buildSMEventPlan,
  smEventRationale,
  SM_STRATEGY_PCT,
} from '../../../engines/strength-sport/strength-sport-strongman-attempts.engine';
import { EVENT_META } from '../../../engines/strength-sport/strength-sport-event-types';
import {
  TAPER_CESSATION_DAYS,
  cessationDaysFor,
  taperLengthDaysFor,
} from '../../../engines/strength-sport/strength-sport-taper.engine';
import { buildConditioningRationale } from '../../../engines/strength-sport/strength-sport-conditioning';
import {
  moveAnnualBlock,
  updateAnnualBlockWeeks,
  removeAnnualBlock,
  canRedoAnnualHistory,
  canUndoAnnualHistory,
  cloneAnnualSnapshot,
  createAnnualHistory,
  recordAnnualHistory,
  redoAnnualHistory,
  undoAnnualHistory,
  type AnnualSS,
  type AnnualSSHistory,
} from '../../../engines/strength-sport/strength-sport-annual';
import { basePmFor, basePmFallbackKey, SS_EX_META } from '../../../engines/strength-sport/strength-sport-pool.engine';
import { isBodyweightExerciseSS } from '../../../engines/strength-sport/strength-sport-load-model';
import {
  suggestExerciseAlternativesForPlan,
  replaceExerciseInPlan,
  type ExerciseAlternative,
} from '../../../engines/strength-sport/strength-sport-exercise-replace.engine';
import { validateStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-builder.engine';
import { replanRemainder } from '../../../engines/strength-sport/strength-sport-replan.engine';
import { activeSeasonBlockForDate } from '../../../engines/strength-sport/strength-sport-season-planner.engine';
import { exerciseWhy } from '../../../engines/strength-sport/strength-sport-exercise-why';
import { taMethodologyRows } from '../../../engines/strength-sport/strength-sport-ta-methodology';
import {
  buildWeekProgress,
  canRedoPlanHistory,
  canUndoPlanHistory,
  clonePlanSnapshot,
  comparePlanWeeks,
  comparePlanWeeksActual,
  createPlanHistory,
  planStartDateIso,
  recordPlanHistory,
  redoPlanHistory,
  shiftPlanDates,
  undoPlanHistory,
  type SSPlanHistory,
} from '../../../engines/strength-sport/strength-sport-plan-history.engine';
import {
  loadSessionLog,
  type SSessionSetLog,
} from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import {
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  INPUT,
  TEXT_2,
  TEXT_3,
  ACCENT,
  ACCENT_STRONG,
  ACCENT_SOFT,
  STRONG_SOFT,
  ACCENT_BORDER,
  STRONG_BORDER,
  SectionCard,
  StatTile,
  Badge,
  InfoBanner,
  GroupHeading,
  Highlight,
  HighlightStrong,
  ChipToggle,
  StrengthPopupSelect,
} from './StrengthUI';
import { StrengthGantt, StrengthHeatmap, EventCard } from './StrengthUI';
import { MODE_RU, LEVEL_RU, PHASE_RU, ruLabel } from './StrengthUI';
import { SmEventPlanCard } from './SmEventPlanCard';
import { StrengthSessionRunner } from './StrengthSessionRunner';
import { StrengthMeetDay } from './StrengthMeetDay';
import { StrengthExportActions } from './StrengthExportActions';
import { StrengthTrendsCard } from './StrengthTrendsCard';
import { StrengthLogProgressCard } from './StrengthLogProgressCard';
import { StrengthPlanIntensityCard } from './StrengthPlanIntensityCard';
import { StrengthCueLibraryCard } from './StrengthCueLibraryCard';
import { StrengthCalendarCard } from './StrengthCalendarCard';
import { StrengthRemindersCard } from './StrengthRemindersCard';
import { StrengthTechniqueCard } from './StrengthTechniqueCard';
import { ruCount, RU_SESSIONS, RU_SETS, RU_BLOCKS, RU_EVENTS, RU_EVENT_DAYS } from '../../../engines/ru-plural';
import { demoWorkMaxKeys, SS_SM_EVENT_KEYS, SS_WL_ALL_LIFTS } from './strength-sport-wizard-nav';

const SESSION_TAG_RU: Record<string, string> = {
  snatch_day: 'Рывок',
  clean_day: 'Толчок',
  strength_day: 'Сила',
  technique_day: 'Техника',
  pull_day: 'Тяги',
  overhead_day: 'Жим',
  squat_day: 'Присед',
  deadlift_day: 'Тяга',
  event_day: 'Ивенты',
  accessory_day: 'Подсобка',
  cond_day: 'Кондиция',
  oly_day: 'Классика',
  mock_meet: 'Mock-старт',
};
const sessionTagRu = (t: string) => SESSION_TAG_RU[t] || t;

/** Волна 6: подпись фазы/типа недели для таблицы сравнения. */
function weekComparePhaseLabel(row: { phase: string; deload: boolean; taper: boolean }): string {
  const base = ruLabel(PHASE_RU, row.phase) || '—';
  const extras: string[] = [];
  if (row.deload) extras.push('разгрузка');
  if (row.taper) extras.push('тапер');
  return extras.length ? `${base} · ${extras.join(' · ')}` : base;
}

function signedDelta(n: number): string {
  const v = Math.round((Number(n) || 0) * 10) / 10;
  return `${v > 0 ? '+' : ''}${v}`;
}

/** Волна 14 (ревью): сигнатура недель плана — отличить нашу пересборку остатка от внешней правки. */
function planWeeksSignature(p: StrengthSportPlan): string {
  return JSON.stringify([p.id, p.weeksData]);
}

const compareRowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1.3fr 1fr 1fr 0.9fr',
  gap: 6,
  alignItems: 'center',
  fontSize: 11.5,
  color: TEXT_2,
  background: 'rgba(255,255,255,0.04)',
  border: '0.5px solid rgba(255,255,255,0.08)',
  borderRadius: 8,
  padding: '8px 10px',
  fontVariantNumeric: 'tabular-nums',
};

/**
 * Фактический список placeholder-ПМ по упражнениям недель; без недель —
 * fallback на устаревшее поле плана. Поле плана не мутируется.
 */
function collectPlaceholderWorkMax(p: StrengthSportPlan | null | undefined): string[] {
  if (!p) return [];
  const out = new Set<string>();
  let sawWeek = false;
  for (const wk of p.weeksData || []) {
    sawWeek = true;
    for (const s of wk.sessions || []) {
      for (const ex of s.exercises || []) {
        if (isBodyweightExerciseSS(ex.id)) continue;
        if (!Object.prototype.hasOwnProperty.call(SS_EX_META, ex.id)) continue;
        const k = basePmFallbackKey(ex.id, p.workMax || {});
        if (k) out.add(k);
      }
    }
  }
  if (sawWeek) return [...out].sort();
  return Array.isArray((p as any).usedPlaceholderWorkMax)
    ? ((p as any).usedPlaceholderWorkMax as unknown[]).filter((x): x is string => typeof x === 'string')
    : [];
}

/** Режимная релевантность ключа ПМ — как в buildSSReadinessChecks (wizard-nav). */
function isModeWorkMaxKey(mode: 'weightlifting' | 'strongman' | 'hybrid', key: string): boolean {
  const wl = (SS_WL_ALL_LIFTS as readonly string[]).includes(key);
  const sm = (SS_SM_EVENT_KEYS as readonly string[]).includes(key) || key === 'backSquat' || key === 'deadlift';
  if (mode === 'strongman') return sm;
  if (mode === 'hybrid') return wl || sm;
  return wl;
}

type Props = {
  plan: StrengthSportPlan;
  mode: 'weightlifting' | 'strongman' | 'hybrid';
  modeColor: string;
  days: number;
  bodyweight: number;
  sex: 'male' | 'female';
  outside: OutsideLoad | null;
  outsideMetrics: { volumeMultiplier: number } | null;
  expandedWeek: number | null;
  onToggleWeek: (w: number | null) => void;
  onUpdateEx: (
    wkIdx: number,
    day: number,
    exId: string,
    patch: Partial<{ weight: number; reps: string; rir: number }>,
  ) => void;
  onUpdateSet: (
    wkIdx: number,
    day: number,
    exId: string,
    setIdx: number,
    patch: Partial<{ weight: number; reps: number; rir: number; distanceM: number; timeCapS: number }>,
  ) => void;
  onMoveEx: (wkIdx: number, day: number, exId: string, dir: -1 | 1) => void;
  /** P1-8: замена упражнения — новый план (вход не мутирован) сохраняется как правка. */
  onReplaceExercise?: (next: StrengthSportPlan) => boolean | void;
  /** Волна 6: применить целый план (undo/redo, сдвиг дат); иначе fallback на onReplaceExercise. */
  onUpdatePlan?: (next: StrengthSportPlan) => boolean | void;
  onMedleyChange: (id: string, patch: { distanceM?: number; timeCapS?: number }) => void;
  annual: any;
  /** Волна 9: false — родитель отказал (квота/хранилище), правка не применена. */
  onAnnualChange: (ann: any) => boolean | void;
  annualCycleSel: string[] | null;
  onAnnualCycleSel: React.Dispatch<React.SetStateAction<string[] | null>>;
  rankedCycles: { cycle: { meta: { id: string; title: string } }; blocked?: string }[];
  msg?: string;
  setMsg: (s: string) => void;
  /** Длина межсезонья (GPP) сезона 2 пиков — реальный вход buildAnnualMultiPeak (был readOnly-заглушка). */
  seasonGppWeeks: number;
  setSeasonGppWeeks: (n: number) => void;
  /** Длина перехода между пиками. */
  seasonTransWeeks: number;
  setSeasonTransWeeks: (n: number) => void;
  onExportProgram: () => void;
  onBuildSeason: () => void;
  onBuildAnnualFromCycles: () => void;
  /** Волна 13: раннер записал сет/обновлён журнал — конструктор обновляет коуч по плану. */
  onLogChange?: () => void;
};

/** Тон сообщения: явный ⚠/⛔ (в любом месте строки) или валидационная/ошибочная фраза в начале. */
export function isSSWarnMsg(msg: string): boolean {
  const s = String(msg || '');
  if (/[⚠⛔]/.test(s)) return true;
  return /^\s*(?:Вес\s|RIR\s|Повторы\s|Дистанция\s|Лимит\s|Ошибка|Не удалось|Упражнение|Не указан|Замена не удалась)/.test(
    s,
  );
}

export const StrengthSportPlanView: React.FC<Props> = ({
  plan,
  mode,
  modeColor,
  days,
  bodyweight,
  sex,
  outside,
  outsideMetrics,
  expandedWeek,
  onToggleWeek,
  onUpdateEx: onUpdateExProp,
  onUpdateSet: onUpdateSetProp,
  onMoveEx: onMoveExProp,
  onReplaceExercise,
  onUpdatePlan,
  onMedleyChange: onMedleyChangeProp,
  annual,
  onAnnualChange,
  annualCycleSel,
  onAnnualCycleSel,
  rankedCycles,
  msg,
  setMsg,
  seasonGppWeeks,
  setSeasonGppWeeks,
  seasonTransWeeks,
  setSeasonTransWeeks,
  onExportProgram,
  onBuildSeason,
  onBuildAnnualFromCycles,
  onLogChange,
}) => {
  // Тост-таймер: один активный, чистим при unmount (иначе колбэк после teardown
  // среды/закрытия экрана дёргает setMsg у размонтированного родителя).
  const msgTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    },
    [],
  );
  const doMsg = (m: string, ms = 1800) => {
    setMsg?.(m);
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => setMsg?.(''), ms);
  };
  /** Волна 6: история правок плана (undo/redo), сдвиг дат, прогресс недель, сравнение. */
  const [history, setHistoryState] = React.useState<SSPlanHistory>(() => createPlanHistory());
  const historyRef = React.useRef<SSPlanHistory>(history);
  const setHistory = (next: SSPlanHistory) => {
    historyRef.current = next;
    setHistoryState(next);
  };
  const [historyMsg, setHistoryMsg] = React.useState('');
  /** Волна 14: последний результат «Пересобрать остаток по журналу» (honest-статус под кнопкой). */
  const [replanInfo, setReplanInfo] = React.useState<{
    tone: 'ok' | 'warn' | 'info';
    text: string;
    warnings: string[];
  } | null>(null);
  const pendingBeforeRef = React.useRef<StrengthSportPlan | null>(null);
  const lastPlanRef = React.useRef<StrengthSportPlan>(plan);
  const lastPlanIdRef = React.useRef<string>(plan.id);
  /** Волна 14 (ревью): сигнатура недель плана, который вернула наша же пересборка остатка.
   *  Любое другое изменение plan с тем же id (undo/redo/замена/ручная правка) сбрасывает статус. */
  const replanAppliedSigRef = React.useRef<string | null>(null);
  const clearReplanInfo = () => {
    replanAppliedSigRef.current = null;
    setReplanInfo(null);
  };

  React.useEffect(() => {
    if (lastPlanIdRef.current !== plan.id) {
      lastPlanIdRef.current = plan.id;
      lastPlanRef.current = plan;
      pendingBeforeRef.current = null;
      const reset = createPlanHistory();
      historyRef.current = reset;
      setHistoryState(reset);
      setHistoryMsg('');
      clearReplanInfo();
      return;
    }
    const before = pendingBeforeRef.current;
    pendingBeforeRef.current = null;
    if (before && lastPlanRef.current !== plan && JSON.stringify(before) !== JSON.stringify(plan)) {
      const nextHist = recordPlanHistory(historyRef.current, before);
      historyRef.current = nextHist;
      setHistoryState(nextHist);
    }
    if (lastPlanRef.current !== plan) {
      const appliedSig = replanAppliedSigRef.current;
      const matchesReplan = appliedSig !== null && planWeeksSignature(plan) === appliedSig;
      if (matchesReplan) {
        // Это результат нашего же commitWholePlan(res.plan): статус «Остаток пересобран» остаётся.
        replanAppliedSigRef.current = null;
      } else if (JSON.stringify(lastPlanRef.current) !== JSON.stringify(plan)) {
        // План изменился вне пересборки (внешняя правка/загрузка) — старый статус устарел.
        replanAppliedSigRef.current = null;
        setReplanInfo(null);
      }
    }
    lastPlanRef.current = plan;
  }, [plan]);

  const rememberBeforeEdit = () => {
    pendingBeforeRef.current = clonePlanSnapshot(plan);
  };

  const commitWholePlan = (next: StrengthSportPlan): boolean => {
    let res: boolean | void = false;
    if (onUpdatePlan) res = onUpdatePlan(next);
    else if (onReplaceExercise) res = onReplaceExercise(next);
    else res = false;
    return res !== false;
  };

  const handleUndo = () => {
    const res = undoPlanHistory(historyRef.current, plan);
    if (!res.plan) return;
    pendingBeforeRef.current = null;
    clearReplanInfo();
    const ok = commitWholePlan(res.plan);
    if (!ok) {
      doMsg('⚠ Правка не сохранена', 2400);
      setHistoryMsg('⚠ Правка не сохранена');
      return;
    }
    setHistory(res.state);
    doMsg('↶ Правка отменена', 1800);
    setHistoryMsg('↶ Правка отменена');
  };

  const handleRedo = () => {
    const res = redoPlanHistory(historyRef.current, plan);
    if (!res.plan) return;
    pendingBeforeRef.current = null;
    clearReplanInfo();
    const ok = commitWholePlan(res.plan);
    if (!ok) {
      doMsg('⚠ Правка не сохранена', 2400);
      setHistoryMsg('⚠ Правка не сохранена');
      return;
    }
    setHistory(res.state);
    doMsg('↷ Правка повторена', 1800);
    setHistoryMsg('↷ Правка повторена');
  };

  /** Волна 9: история правок годового плана (undo/redo) — та же семантика, что у плана. */
  const [annualHistory, setAnnualHistoryState] = React.useState<AnnualSSHistory>(() => createAnnualHistory());
  const annualHistoryRef = React.useRef<AnnualSSHistory>(annualHistory);
  const setAnnualHistory = (next: AnnualSSHistory) => {
    annualHistoryRef.current = next;
    setAnnualHistoryState(next);
  };
  const [annualMsg, setAnnualMsg] = React.useState('');
  /** Очередь «до/после» коммитов годового редактора: history пишется только
   *  если пришедший annual совпал с ожидаемым «после» (отказ родителя/внешнее
   *  изменение → снимок отбрасывается, устаревшие снимки в историю не попадают). */
  const pendingAnnualQueueRef = React.useRef<Array<{ before: AnnualSS; after: AnnualSS }>>([]);
  const lastAnnualRef = React.useRef<any>(annual ?? null);
  const lastAnnualIdRef = React.useRef<string | null>(annual?.id ?? null);

  React.useEffect(() => {
    const cur = annual ?? null;
    const curId = cur?.id ?? null;
    if (lastAnnualIdRef.current !== curId) {
      lastAnnualIdRef.current = curId;
      lastAnnualRef.current = cur;
      pendingAnnualQueueRef.current = [];
      const reset = createAnnualHistory();
      annualHistoryRef.current = reset;
      setAnnualHistoryState(reset);
      setAnnualMsg('');
      return;
    }
    const queue = pendingAnnualQueueRef.current;
    pendingAnnualQueueRef.current = [];
    if (queue.length && lastAnnualRef.current !== cur) {
      const curJson = JSON.stringify(cur);
      let matched = -1;
      for (let i = 0; i < queue.length; i++) {
        if (JSON.stringify(queue[i].after) === curJson) matched = i;
      }
      if (matched >= 0) {
        let hist = annualHistoryRef.current;
        let prevAfter = '';
        for (let i = 0; i <= matched; i++) {
          const beforeJson = JSON.stringify(queue[i].before);
          if (i > 0 && beforeJson !== prevAfter) break;
          if (beforeJson !== JSON.stringify(queue[i].after)) hist = recordAnnualHistory(hist, queue[i].before);
          prevAfter = JSON.stringify(queue[i].after);
        }
        annualHistoryRef.current = hist;
        setAnnualHistoryState(hist);
      }
    }
    lastAnnualRef.current = cur;
  }, [annual]);

  const commitAnnualChange = (next: AnnualSS | null): boolean => {
    if (!next) return false;
    const before = annual && typeof annual === 'object' ? cloneAnnualSnapshot(annual as AnnualSS) : null;
    const entry = before ? { before, after: cloneAnnualSnapshot(next) } : null;
    if (entry) pendingAnnualQueueRef.current.push(entry);
    const res = onAnnualChange(next);
    if (res === false) {
      if (entry) {
        const q = pendingAnnualQueueRef.current;
        const i = q.lastIndexOf(entry);
        if (i >= 0) q.splice(i, 1);
      }
      setAnnualMsg('⚠ Правка не сохранена');
      return false;
    }
    return true;
  };
  const annualCanUndo = canUndoAnnualHistory(annualHistory);
  const annualCanRedo = canRedoAnnualHistory(annualHistory);
  const applyAnnualHistoryStep = (kind: 'undo' | 'redo') => {
    if (!annual) return;
    const res =
      kind === 'undo'
        ? undoAnnualHistory(annualHistoryRef.current, annual as AnnualSS)
        : redoAnnualHistory(annualHistoryRef.current, annual as AnnualSS);
    if (!res.annual) return;
    pendingAnnualQueueRef.current = [];
    const applied = onAnnualChange(res.annual);
    if (applied === false) {
      // Родитель отказал (квота/хранилище): историю не двигаем, success-тост не показываем.
      setAnnualMsg('⚠ Правка не сохранена');
      return;
    }
    setAnnualHistory(res.state);
    const msg = kind === 'undo' ? '↶ Годовая правка отменена' : '↷ Годовая правка повторена';
    setAnnualMsg(msg);
    doMsg(msg, 1800);
  };
  const handleAnnualUndo = () => applyAnnualHistoryStep('undo');
  const handleAnnualRedo = () => applyAnnualHistoryStep('redo');

  const handleShiftDates = (days: number) => {
    const next = shiftPlanDates(plan, days);
    if (!next) {
      doMsg('⚠ Дата старта не задана или некорректна', 2200);
      return;
    }
    rememberBeforeEdit();
    clearReplanInfo();
    const ok = commitWholePlan(next);
    if (!ok) {
      pendingBeforeRef.current = null;
      doMsg('⚠ Правка не сохранена', 2400);
      return;
    }
    doMsg(`Даты сдвинуты: старт ${planStartDateIso(next) || '—'}`, 2400);
  };

  const onUpdateEx: Props['onUpdateEx'] = (wkIdx, day, exId, patch) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onUpdateExProp(wkIdx, day, exId, patch);
  };
  const onUpdateSet: Props['onUpdateSet'] = (wkIdx, day, exId, setIdx, patch) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onUpdateSetProp(wkIdx, day, exId, setIdx, patch);
  };
  const onMoveEx: Props['onMoveEx'] = (wkIdx, day, exId, dir) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onMoveExProp(wkIdx, day, exId, dir);
  };
  const onMedleyChange: Props['onMedleyChange'] = (id, patch) => {
    rememberBeforeEdit();
    clearReplanInfo();
    onMedleyChangeProp(id, patch);
  };

  const canUndoHistory = canUndoPlanHistory(history);
  const canRedoHistory = canRedoPlanHistory(history);
  // Волна 6 (fix ревью): журнал сессий пишется раннером в localStorage — тик
  // перечитывает его после onLogChange, иначе полосы прогресса остаются старыми.
  const [logTick, setLogTick] = React.useState(0);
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
        label: `Неделя ${w.week}`,
        desc: `${ruLabel(PHASE_RU, w.phase)}${w.deload ? ' · разгрузка' : ''}${(w as any).taper ? ' · тапер' : ''}`,
      })),
    [plan.weeksData],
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
  /** Раскрытие дней/упражнений — как в ББ-плане: по умолчанию всё открыто. */
  const [collapsedDays, setCollapsedDays] = React.useState<Set<string>>(new Set());
  const [collapsedEx, setCollapsedEx] = React.useState<Set<string>>(new Set());
  const toggleDay = (key: string) =>
    setCollapsedDays((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const toggleEx = (key: string) =>
    setCollapsedEx((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  /** P1-1/P1-2: тренажёр тренировки и экран старта (открываются из экспортной карточки). */
  const [runnerOpen, setRunnerOpen] = React.useState(false);
  const [meetOpen, setMeetOpen] = React.useState(false);
  /** P1-8: ключ `${week}:${day}:${exerciseId}` упражнения, для которого открыт выбор замены. */
  const [replaceFor, setReplaceFor] = React.useState<string | null>(null);
  const applyExerciseReplace = (week: number, day: number, exId: string, alt: ExerciseAlternative) => {
    const res = replaceExerciseInPlan(plan, { week, day, exerciseId: exId }, alt);
    if (res.ok && res.plan) {
      rememberBeforeEdit();
      clearReplanInfo();
      const saved = commitWholePlan(res.plan);
      if (!saved) {
        pendingBeforeRef.current = null;
        doMsg('⚠ Замена не сохранена (квота)', 2400);
      } else {
        doMsg(`Заменено на «${alt.name}»${res.warnings.length ? ' · ' + res.warnings.join('; ') : ''}`, 2400);
      }
      setReplaceFor(null);
    } else {
      doMsg(res.error || 'Замена не удалась', 2400);
    }
  };
  /** Волна 14: пересборка остатка плана по журналу — прожитые недели не меняются. */
  const hasPlanLogs = sessionLogs.some((l) => l && l.planId === plan.id);
  const canReplanRemainder = Number(plan.weeks) >= 2 && hasPlanLogs;
  const handleReplanRemainder = () => {
    replanAppliedSigRef.current = null;
    const res = replanRemainder(plan, sessionLogs, {});
    if (!res.ok || !res.plan) {
      const text = res.error || 'Пересборка недоступна';
      setReplanInfo({ tone: 'warn', text, warnings: [] });
      doMsg('⚠ ' + text, 2600);
      return;
    }
    if (res.changedWeeks.length === 0) {
      const text = res.note || 'Изменений нет: факт совпадает с планом';
      setReplanInfo({ tone: 'info', text, warnings: res.warnings || [] });
      doMsg(text, 2400);
      return;
    }
    rememberBeforeEdit();
    const saved = commitWholePlan(res.plan);
    if (!saved) {
      pendingBeforeRef.current = null;
      setReplanInfo({ tone: 'warn', text: 'Пересборка не сохранена (квота)', warnings: [] });
      doMsg('⚠ Пересборка не сохранена (квота)', 2400);
      return;
    }
    // Ревью волны 14: эффект [plan] не должен принять этот же результат за внешнюю правку.
    replanAppliedSigRef.current = planWeeksSignature(res.plan);
    const text = `♻ Остаток пересобран: нед ${res.changedWeeks.join(', ')} (упр ${res.changedExercises.length})`;
    setReplanInfo({ tone: 'ok', text, warnings: res.warnings || [] });
    doMsg(text, 2800);
  };
  /** «Где я в сезоне»: активный блок по дате старта годового плана. */
  const seasonNow = React.useMemo(() => {
    try {
      return activeSeasonBlockForDate(annual);
    } catch {
      return null;
    }
  }, [annual]);
  const methodology = taMethodologyRows(plan.mode);
  const placeholderWorkMax: string[] = collectPlaceholderWorkMax(plan);
  const hasPlaceholderWorkMax = placeholderWorkMax.length > 0;
  // Волна 14: происхождение ПМ по ключам — seed-значения, не отмеченные пользовательскими
  // (включая план на засеянных демо-ПМ, который не ловит placeholder-баннер).
  const demoWorkMax: string[] = (() => {
    const snap = plan.inputSnapshot;
    const wm = snap?.workMax ?? plan.workMax;
    if (!wm) return [];
    const placeholderSet = new Set(placeholderWorkMax);
    return demoWorkMaxKeys(wm, snap?.userWorkMaxKeys)
      .filter((k) => {
        const v = Number((wm as any)[k]);
        return Number.isFinite(v) && v > 0;
      })
      .filter((k) => isModeWorkMaxKey(plan.mode, k))
      .filter((k) => !placeholderSet.has(k));
  })();
  const [demoAckForId, setDemoAckForId] = React.useState<string | null>(null);
  const demoBlocked = hasPlaceholderWorkMax && demoAckForId !== plan.id;
  // Волна 14: сводная проверка плана (errors/warnings движка) — компактный блок вверху.
  const planValidation = validateStrengthSportPlan(plan);
  const validationErrors: string[] = Array.isArray(planValidation?.errors) ? planValidation.errors : [];
  const validationWarnings: string[] = Array.isArray(planValidation?.warnings) ? planValidation.warnings : [];
  const validationItems = [
    ...validationErrors.map((text) => ({ kind: 'error' as const, text })),
    ...validationWarnings.map((text) => ({ kind: 'warn' as const, text })),
  ];
  const validationShown = validationItems.slice(0, 6);
  const validationHiddenCount = validationItems.length - validationShown.length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {seasonNow && (
        <div
          data-ss="season-now"
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            fontSize: 12.5,
            fontWeight: 700,
            color: '#fff',
            background: `${seasonNow.color}14`,
            border: `1px solid ${seasonNow.color}44`,
            borderRadius: 14,
            padding: '10px 12px',
            lineHeight: 1.45,
          }}
        >
          <span style={{ color: seasonNow.color, fontVariantNumeric: 'tabular-nums' }}>
            📅 Сезон: нед {seasonNow.week} из {seasonNow.totalWeeks}
          </span>
          <span>
            · блок {seasonNow.blockIndex + 1}/{annual.blocks.length}: {seasonNow.phaseLabel}
          </span>
          <span style={{ fontWeight: 600 }}>· {seasonNow.title}</span>
          {seasonNow.isDeloadWeek && <span>💤 делод</span>}
          {seasonNow.isTaperWeek && <span>📉 тейпер</span>}
          {seasonNow.isMockWeek && <span>🏁 mock</span>}
        </div>
      )}
      {hasPlaceholderWorkMax && (
        <div data-ss="demo-banner">
          <InfoBanner tone="warn">
            ⚠ Демо-веса: не введены ПМ: {placeholderWorkMax.join(', ')} — веса от placeholder-базы 60/80/100/120; план
            не персональный.
          </InfoBanner>
        </div>
      )}
      {demoWorkMax.length > 0 && (
        <div data-ss="demo-workmax-banner">
          <InfoBanner tone="warn">
            ⚠ ПМ совпадают с демо-набором ({demoWorkMax.join(', ')}): если вы ввели свои значения — обновите ПМ в
            конструкторе; иначе веса плана неперсональные.
          </InfoBanner>
        </div>
      )}
      {validationItems.length > 0 && (
        <div data-ss="plan-validation">
          <InfoBanner tone="warn">
            <div style={{ fontWeight: 700, marginBottom: 2 }}>
              Проверка плана (при сборке): ошибок {validationErrors.length} · предупреждений {validationWarnings.length}
            </div>
            <div
              data-ss="plan-validation-note"
              style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45, marginBottom: 4 }}
            >
              {
                'Список — с момента сборки плана; ручные правки, замена упражнений и пересборка остатка могут добавить новые замечания — пересоберите план для полной проверки.'
              }
            </div>
            {validationShown.map((item, i) => (
              <div
                key={`${item.kind}-${i}`}
                data-validation-kind={item.kind}
                style={{ fontSize: 12.5, lineHeight: 1.45, overflowWrap: 'anywhere' }}
              >
                {item.kind === 'error' ? '⛔' : '⚠'} {String(item.text)}
              </div>
            ))}
            {validationHiddenCount > 0 && (
              <div data-ss="plan-validation-more" style={{ fontSize: 12, color: TEXT_3, marginTop: 2 }}>
                ещё {validationHiddenCount}
              </div>
            )}
          </InfoBanner>
        </div>
      )}
      {/* Сводка — Apple glass + Highlights + StatTiles */}
      <SectionCard
        icon="📋"
        title="Сводка плана"
        subtitle={`${ruLabel(MODE_RU, plan.mode)} · ${ruLabel(PHASE_RU, plan.weeksData[0]?.phase || 'accumulation')} · ${plan.weeks} нед`}
        accent
      >
        <div data-ss="plan-history" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            data-ss="plan-undo"
            aria-label="Отменить правку"
            disabled={!canUndoHistory}
            onClick={handleUndo}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              opacity: canUndoHistory ? 1 : 0.45,
              cursor: canUndoHistory ? 'pointer' : 'not-allowed',
            }}
          >
            ↶ Отменить правку
          </button>
          <button
            type="button"
            data-ss="plan-redo"
            aria-label="Повторить правку"
            disabled={!canRedoHistory}
            onClick={handleRedo}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              opacity: canRedoHistory ? 1 : 0.45,
              cursor: canRedoHistory ? 'pointer' : 'not-allowed',
            }}
          >
            ↷ Повторить
          </button>
          {historyMsg && (
            <span data-ss="history-msg" role="status" style={{ fontSize: 11.5, color: TEXT_2 }}>
              {historyMsg}
            </span>
          )}
        </div>
        <div data-ss="replan-remainder" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              data-ss="replan-run"
              aria-label="Пересобрать остаток по журналу"
              disabled={!canReplanRemainder}
              title={
                canReplanRemainder
                  ? undefined
                  : Number(plan.weeks) < 2
                    ? 'Нужно минимум 2 недели'
                    : 'В журнале нет записей по этому плану'
              }
              onClick={handleReplanRemainder}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                opacity: canReplanRemainder ? 1 : 0.45,
                cursor: canReplanRemainder ? 'pointer' : 'not-allowed',
              }}
            >
              ♻ Пересобрать остаток по журналу
            </button>
          </div>
          {replanInfo && (
            <div
              data-ss="replan-status"
              role="status"
              aria-live="polite"
              style={{
                fontSize: 11.5,
                lineHeight: 1.45,
                color: replanInfo.tone === 'warn' ? '#ff9f0a' : replanInfo.tone === 'ok' ? '#30d158' : TEXT_2,
              }}
            >
              {replanInfo.text}
            </div>
          )}
          {replanInfo && replanInfo.warnings.length > 0 && (
            <div data-ss="replan-warnings" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.45 }}>
              {replanInfo.warnings.slice(0, 6).map((w, i) => (
                <div key={i}>· {w}</div>
              ))}
              {replanInfo.warnings.length > 6 && <div>ещё {replanInfo.warnings.length - 6}</div>}
            </div>
          )}
          <div data-ss="replan-hint" style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4 }}>
            Прожитые недели не меняются; веса будущих недель масштабируются по факту e1RM (эвристика приложения).
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 10 }}>
          <StatTile label="Недель" value={String(plan.weeks)} color={modeColor} sub={plan.patternId} icon="📅" />
          <StatTile
            label="Дней/нед"
            value={`${days}×`}
            color={modeColor}
            sub={ruLabel(LEVEL_RU, plan.level)}
            icon="🗓️"
          />
          <StatTile
            label="Сетов"
            value={String(plan.weeksData.reduce((a, w) => a + (w.totalSets || 0), 0))}
            color={modeColor}
            sub="за цикл"
            icon="📊"
          />
          <StatTile
            label="Тоннаж"
            value={`${Math.round(plan.weeksData.reduce((a, w) => a + (w.totalTonnage || 0), 0) / 1000)}т`}
            color={modeColor}
            sub="за цикл"
            icon="⚖️"
          />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`}>
            {ruLabel(MODE_RU, plan.mode)}
          </Badge>
          <Badge color={modeColor} bg={`${modeColor}12`} border={`${modeColor}22`}>
            {ruLabel(PHASE_RU, plan.weeksData[0]?.phase || '')}
          </Badge>
          <Badge>{plan.patternId}</Badge>
          {plan.inputSnapshot?.startDate && (
            <Badge>
              Старт <Highlight>{plan.inputSnapshot.startDate}</Highlight>
            </Badge>
          )}
          {plan.inputSnapshot?.focus && (
            <Badge
              color={mode === 'strongman' ? ACCENT_STRONG : ACCENT}
              bg={mode === 'strongman' ? STRONG_SOFT : ACCENT_SOFT}
              border={mode === 'strongman' ? STRONG_BORDER : ACCENT_BORDER}
            >
              Фокус {plan.inputSnapshot.focus}
            </Badge>
          )}
        </div>
        <div data-ss="date-shift" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span data-ss="date-shift-start" style={{ fontSize: 12, fontWeight: 700, color: TEXT_2 }}>
            Старт: {planStartDateIso(plan) ?? '—'}
          </span>
          {[
            { days: -1, key: 'shift-minus-day', label: '−1д', aria: 'Сдвинуть старт на −1 день' },
            { days: 1, key: 'shift-plus-day', label: '+1д', aria: 'Сдвинуть старт на +1 день' },
            { days: -7, key: 'shift-minus-week', label: '−1н', aria: 'Сдвинуть старт на −1 неделю' },
            { days: 7, key: 'shift-plus-week', label: '+1н', aria: 'Сдвинуть старт на +1 неделю' },
          ].map((b) => (
            <button
              key={b.key}
              type="button"
              data-ss={b.key}
              aria-label={b.aria}
              onClick={() => handleShiftDates(b.days)}
              style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, padding: '8px 10px' }}
            >
              {b.label}
            </button>
          ))}
          <span style={{ fontSize: 10.5, color: TEXT_3, lineHeight: 1.4, width: '100%' }}>
            Сдвиг календаря текущего плана; дата старта мастера — по понедельникам.
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto' as const,
            scrollbarWidth: 'none' as const,
            WebkitOverflowScrolling: 'touch' as const,
            paddingBottom: 2,
          }}
        >
          {plan.weeksData.map((w) => (
            <span
              key={w.week}
              style={{
                flexShrink: 0,
                padding: '6px 10px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.045)',
                border: '0.5px solid rgba(255,255,255,0.07)',
                fontSize: 12,
                fontWeight: 600,
                color: '#fff',
                fontFamily: '-apple-system, system-ui, sans-serif',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              Н{w.week} ·{' '}
              <Highlight color={w.deload ? '#f59e0b' : (w as any).taper ? '#60a5fa' : modeColor}>
                {w.totalSets}
              </Highlight>{' '}
              · <Highlight>{Math.round((w.totalTonnage || 0) / 1000)}т</Highlight>
            </span>
          ))}
        </div>
        {/* Sinclair / DOTS блок */}
        {(() => {
          const bw = (plan.inputSnapshot as any)?.bodyweight as number | undefined;
          if (!bw || !plan.workMax) return null;
          const wm: any = plan.workMax || {};
          let total = 0;
          if (plan.mode === 'weightlifting') total = (wm.snatch || 0) + (wm.cleanJerk || wm.clean || 0);
          else if (plan.mode === 'strongman')
            total = (wm.deadlift || 0) + (wm.logPress || wm.overheadPress || 0) + (wm.backSquat || 0);
          else total = (wm.snatch || 0) + (wm.cleanJerk || 0) + (wm.backSquat || 0);
          if (!total) return null;
          const reportLines = buildStrengthSportReport(plan).split('\n');
          const sinLine = reportLines.find((l) => l.includes('Sinclair') || l.includes('DOTS'));
          return sinLine ? (
            <div
              style={{
                fontSize: 13,
                color: '#fff',
                background: 'rgba(255,255,255,0.035)',
                padding: '12px 14px',
                borderRadius: 14,
                border: '0.5px solid rgba(255,255,255,0.07)',
                lineHeight: 1.5,
              }}
            >
              {sinLine.split('·').map((p, i) => (
                <span key={i} style={{ marginRight: 6 }}>
                  {p
                    .trim()
                    .split(' ')
                    .map((w, j) =>
                      /[0-9]/.test(w) ? (
                        <Highlight key={j} color={modeColor}>
                          {w}
                        </Highlight>
                      ) : (
                        w + ' '
                      ),
                    )
                    .reduce(
                      (a, c) =>
                        (
                          <>
                            {a} {c}
                          </>
                        ) as any,
                      null as any,
                    )}
                </span>
              ))}
            </div>
          ) : null;
        })()}
        {plan.outsideMetrics && (
          <InfoBanner tone={plan.outsideMetrics.interference === 'high' ? 'warn' : 'info'}>
            <Highlight color={plan.outsideMetrics.interference === 'high' ? '#ff9f0a' : '#30d158'}>
              {plan.outsideMetrics.weeklyLoad} load
            </Highlight>{' '}
            → объём <Highlight>×{plan.outsideMetrics.volumeMultiplier}</Highlight> · {plan.outsideMetrics.interference}
          </InfoBanner>
        )}
        {plan.rationale?.length ? (
          <div
            style={{
              fontSize: 13,
              color: '#fff',
              background: 'rgba(0,0,0,0.16)',
              padding: '12px 14px',
              borderRadius: 14,
              border: '0.5px solid rgba(255,255,255,0.07)',
              lineHeight: 1.55,
            }}
          >
            {plan.rationale.slice(0, 3).map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 8 }}>
                <span style={{ color: modeColor }}>•</span>
                <span>{r}</span>
              </div>
            ))}
          </div>
        ) : null}
      </SectionCard>

      <SectionCard
        icon="📚"
        title={
          plan.mode === 'strongman'
            ? 'Методика тренинга стронга'
            : plan.mode === 'hybrid'
              ? 'Методика тренинга ТА и стронга'
              : 'Методика тренинга тяжёлой атлетики'
        }
        subtitle="Что, зачем и почему в плане · источники"
        collapsible
        defaultOpen={false}
        summary={`${methodology.length} принципов · что/зачем/почему`}
      >
        <div data-ss="methodology" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {methodology.map((r) => (
            <div
              key={r.id}
              data-ss={`methodology-${r.id}`}
              style={{
                background: 'rgba(255,255,255,0.04)',
                border: '0.5px solid rgba(255,255,255,0.08)',
                borderRadius: 8,
                padding: '8px 10px',
              }}
            >
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: plan.mode === 'strongman' ? ACCENT_STRONG : ACCENT,
                }}
              >
                {r.title}
              </div>
              <div style={{ fontSize: 11.5, color: '#fff', lineHeight: 1.5 }}>{r.body}</div>
              <div style={{ fontSize: 10, color: TEXT_3, lineHeight: 1.4, marginTop: 2 }}>Источник: {r.source}</div>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        icon="🗓️"
        title="Gantt фаз"
        subtitle="Накопление · интенсификация · пик · taper 1-2нед перед стартом"
        collapsible
        defaultOpen={false}
        summary={`${plan.weeks} нед · ${ruCount(plan.weeksData.length, RU_BLOCKS)}`}
      >
        <StrengthGantt weeks={plan.weeksData} totalWeeks={plan.weeks} />
        <div
          style={{
            fontSize: 12,
            color: TEXT_3,
            background: 'rgba(255,255,255,0.035)',
            padding: '10px 12px',
            borderRadius: 12,
            border: '0.5px solid rgba(255,255,255,0.05)',
            lineHeight: 1.5,
          }}
        >
          Тапер (разгрузка объёма) 1–2 нед выносится отдельной фазой в Gantt.{' '}
          {plan.mode === 'weightlifting' ? (
            <>
              С датой старта — дат-тейпер ТА: cessation по таблице TAPER_CESSATION_DAYS — классика{' '}
              {cessationDaysFor('snatch', sex)}/{cessationDaysFor('clean_and_jerk', sex)} д, приседы{' '}
              {cessationDaysFor('front_squat', sex)}/{cessationDaysFor('back_squat', sex)} д
              {sex === 'male' ? ' (мужчинам +1 д к базе таблицы)' : ''}; W-1 объём <b>×0.60</b> вес <b>×0.90</b>, W-2{' '}
              <b>×0.70</b> / <b>×0.92</b> (WL_TAPER). Без даты — внешний тапер <b>×0.55 → ×0.45</b>.
            </>
          ) : (
            <>
              С датой старта работает <b>дат-тейпер</b>: per-event cessation (йок/камень/тяга 7-8 д, лог/фермер 5-6 д) +
              Winwood W-1 <b>×0.45 int ×0.50</b>, W-2 <b>×0.55 int ×0.75</b>; модель toro4 — мягче (<b>×0.65</b>). Без
              даты — внешний тапер <b>×0.55 → ×0.45</b>.
            </>
          )}
        </div>
      </SectionCard>

      {plan.mode === 'weightlifting' &&
        (plan.workMax.snatch || 0) > 0 &&
        (plan.workMax.cleanJerk || (plan.workMax as any).clean || 0) > 0 &&
        (() => {
          // Стратегия из сборки (раньше всегда 'balanced' — выбор пользователя игнорировался).
          const wlStrategy = ((plan.inputSnapshot as any)?.contestStrategy || 'balanced') as
            'conservative' | 'balanced' | 'aggressive';
          const pctLabel = WL_STRATEGY_PCT_LABEL[wlStrategy] || WL_STRATEGY_PCT_LABEL.balanced;
          const entryTotalKg =
            Number((plan.inputSnapshot as any)?.entryTotalKg) > 0
              ? Number((plan.inputSnapshot as any).entryTotalKg)
              : undefined;
          // Один канон: сначала план, который уже посчитал движок; иначе — тот же движок с теми же входами.
          const meet =
            (plan as any).wlMeetPlan ||
            buildWLMeetPlan(
              plan.workMax.snatch as number,
              (plan.workMax.cleanJerk || (plan.workMax as any).clean) as number,
              wlStrategy,
              {
                bodyweight,
                sex,
                entryTotalKg,
                weighInHours:
                  (plan.inputSnapshot as any)?.weightCutProtocolSS?.weighInType === 'same_day_2h' ? 2 : undefined,
              },
            );
          return meet ? (
            <div data-ss="attempts">
              <SectionCard
                icon="🏋️"
                title="Попытки ТА · IWF 1кг"
                subtitle={`Тотал ${meet.total}кг`}
                accent
                collapsible
                defaultOpen={false}
                summary={`Тотал ${meet.total}кг · ${pctLabel}`}
              >
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                    Тотал <Highlight color="#0a84ff">{meet.total}кг</Highlight>
                  </Badge>
                  {meet.sinclair && (
                    <Badge color="#30d158" bg="rgba(48,209,88,0.10)" border="rgba(48,209,88,0.18)">
                      Sinclair заявок <Highlight color="#30d158">{meet.sinclair}</Highlight>
                    </Badge>
                  )}
                  {(() => {
                    const g = calcGAMX(meet.total, bodyweight, sex);
                    return g != null ? (
                      <Badge color="#7dd3fc" bg="rgba(125,211,252,0.10)" border="rgba(125,211,252,0.20)">
                        GAMX заявок <Highlight color="#7dd3fc">{g}</Highlight>
                      </Badge>
                    ) : null;
                  })()}
                  <Badge>вес {bodyweight}кг</Badge>
                </div>
                <div style={{ fontSize: 12, color: TEXT_3, lineHeight: 1.5 }}>
                  ⏱ {attemptCardLine()} · 2:00 при двух подряд · уменьшение веса — только до старта таймера (TCRR
                  6.6.7-6.6.12)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div
                    style={{
                      background: 'rgba(255,255,255,0.035)',
                      padding: '14px 16px',
                      borderRadius: 16,
                      border: '0.5px solid rgba(255,255,255,0.07)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#fff',
                        marginBottom: 6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      ⚡️ Рывок{' '}
                      <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                        {meet.total ? Math.round((meet.snatch.opener / meet.total) * 100) + '%' : ''}
                      </Badge>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 15,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <Highlight color="#30d158">{meet.snatch.opener}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff9f0a">{meet.snatch.second}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff3b30">{meet.snatch.third}кг</Highlight>
                    </div>
                    <div style={{ fontSize: 12, color: TEXT_3, marginTop: 6, lineHeight: 1.5 }}>{pctLabel} от ПМ</div>
                  </div>
                  <div
                    style={{
                      background: 'rgba(255,255,255,0.035)',
                      padding: '14px 16px',
                      borderRadius: 16,
                      border: '0.5px solid rgba(255,255,255,0.07)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#fff',
                        marginBottom: 6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      🏋️ Толчок{' '}
                      <Badge color="#0a84ff" bg="rgba(10,132,255,0.12)" border="rgba(10,132,255,0.22)">
                        {meet.total ? Math.round((meet.cleanJerk.opener / meet.total) * 100) + '%' : ''}
                      </Badge>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 15,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <Highlight color="#30d158">{meet.cleanJerk.opener}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff9f0a">{meet.cleanJerk.second}кг</Highlight>
                      <span style={{ color: TEXT_3 }}>→</span>
                      <Highlight color="#ff3b30">{meet.cleanJerk.third}кг</Highlight>
                    </div>
                    <div style={{ fontSize: 12, color: TEXT_3, marginTop: 6, lineHeight: 1.5 }}>{pctLabel} от ПМ</div>
                  </div>
                </div>
                {meet.entryRuleWarning && (
                  <div
                    style={{
                      fontSize: 12,
                      color: '#ff9f0a',
                      background: 'rgba(255,159,10,0.08)',
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '0.5px solid rgba(255,159,10,0.22)',
                      marginBottom: 8,
                    }}
                  >
                    ⚠ {meet.entryRuleWarning}
                  </div>
                )}
                <div
                  style={{
                    fontSize: 13,
                    color: '#fff',
                    background: 'rgba(0,0,0,0.16)',
                    padding: '12px 14px',
                    borderRadius: 14,
                    border: '0.5px solid rgba(255,255,255,0.07)',
                    lineHeight: 1.5,
                  }}
                >
                  {wlAttemptRationale(meet)
                    .slice(0, 3)
                    .map((t, i) => (
                      <span key={i} style={{ marginRight: 8 }}>
                        {t.includes('кг')
                          ? t.split(' ').map((w, j) =>
                              /[0-9]/.test(w) ? (
                                <Highlight key={j} color="#0a84ff">
                                  {w}
                                </Highlight>
                              ) : (
                                w + ' '
                              ),
                            )
                          : t}
                      </span>
                    ))}
                </div>
              </SectionCard>
            </div>
          ) : null;
        })()}
      {(plan as any).mockMeet ? (
        <SectionCard
          icon="🏁"
          title="Mock-старт"
          subtitle="Симуляция 3+3, не реальный старт"
          collapsible
          defaultOpen={false}
          summary={`тотал ${(plan as any).mockMeet.total} кг`}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
            <Badge>
              Рывок <Highlight color="#30d158">{(plan as any).mockMeet.snatch.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              Толчок <Highlight color="#30d158">{(plan as any).mockMeet.cleanJerk.join(' / ')}</Highlight>
            </Badge>
            <Badge>
              Тотал <Highlight color="#f59e0b">{(plan as any).mockMeet.total}</Highlight>
            </Badge>
          </div>
          {(plan as any).mockMeet.snatchWarmup?.length || (plan as any).mockMeet.cleanJerkWarmup?.length ? (
            <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>
              Разминка: рывок{' '}
              {(plan as any).mockMeet.snatchWarmup
                ?.map((w: any) => `${Math.round(w.pct * 100)}%×${w.reps}`)
                .join(' → ') || '—'}
              {' · '}толчок{' '}
              {(plan as any).mockMeet.cleanJerkWarmup
                ?.map((w: any) => `${Math.round(w.pct * 100)}%×${w.reps}`)
                .join(' → ') || '—'}
            </div>
          ) : null}
          {((plan as any).mockMeet.warnings || []).slice(0, 3).map((w: string, i: number) => (
            <div key={i} style={{ fontSize: 11, color: '#ff9f0a', marginTop: 4 }}>
              ⚠ {w}
            </div>
          ))}
          <div style={{ fontSize: 10, color: TEXT_3, marginTop: 4 }}>{(plan as any).mockMeet.note}</div>
        </SectionCard>
      ) : null}
      {(plan.inputSnapshot as any)?.contest?.events?.length ? (
        <SectionCard
          icon="🏆"
          title="Контест-пакет"
          subtitle={`${ruCount((plan.inputSnapshot as any).contest.events.length, RU_EVENTS)} · ${(plan.inputSnapshot as any).contestStrategy || 'balanced'} · тапер ≈${taperLengthDaysFor(plan.mode, sex)}д`}
          strong
          collapsible
          defaultOpen={false}
          summary={`${ruCount((plan.inputSnapshot as any).contest.events.length, RU_EVENTS)} · ${(plan.inputSnapshot as any).contestStrategy || 'balanced'}`}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(plan.inputSnapshot as any).contest.events.map((e: any, i: number) => (
              <span
                key={i}
                style={{
                  padding: '7px 12px',
                  borderRadius: 12,
                  background: 'rgba(245,158,11,0.10)',
                  border: '0.5px solid rgba(245,158,11,0.20)',
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#fff',
                }}
              >
                <HighlightStrong>{(EVENT_META as any)[e.id]?.label || e.id}</HighlightStrong> {e.format}{' '}
                {e.weight ? `${e.weight}кг` : ''} {e.distanceM ? `${e.distanceM}м` : ''}{' '}
                {e.timeCapS ? `cap${e.timeCapS}с` : ''} {e.heightCm ? `${e.heightCm}см` : ''} {e.turn ? 'разв.' : ''}{' '}
                {TAPER_CESSATION_DAYS[e.id] ? `· cess ${cessationDaysFor(e.id, sex)}д` : ''}
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {(() => {
              const rows = (plan.inputSnapshot as any).contest.events.map((e: any) => {
                // P1-11: единый источник ПМ — тот же basePmFor, что у движка (без дублей цепочки).
                const label = (EVENT_META as any)[e.id]?.label || e.id;
                const weightKg = Number(e.weight);
                if (!(Number.isFinite(weightKg) && weightKg > 0)) {
                  return (
                    <span
                      key={e.id}
                      data-contest-event={e.id}
                      title="Вес ивента не задан — % ПМ не считается"
                      style={{
                        padding: '7px 12px',
                        borderRadius: 12,
                        background: 'rgba(255,159,10,0.10)',
                        border: '0.5px solid rgba(255,159,10,0.18)',
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#fff',
                      }}
                    >
                      {label} — нет данных
                    </span>
                  );
                }
                const pm = basePmFor(e.id, plan.workMax);
                const fallbackKey = basePmFallbackKey(e.id, plan.workMax);
                const ratio = Math.round((pm / weightKg) * 100);
                const place = ratio >= 100 ? 1 : ratio >= 95 ? 2 : ratio >= 90 ? 3 : 4;
                return (
                  <span
                    key={e.id}
                    data-contest-event={e.id}
                    data-ratio={ratio}
                    data-demo-pm={fallbackKey ? '1' : undefined}
                    title={fallbackKey ? `ПМ не задан (${fallbackKey}) — демо-ПМ basePmFor` : undefined}
                    style={{
                      padding: '7px 12px',
                      borderRadius: 12,
                      background: ratio >= 100 ? 'rgba(48,209,88,0.12)' : 'rgba(255,159,10,0.10)',
                      border: `0.5px solid ${ratio >= 100 ? 'rgba(48,209,88,0.22)' : 'rgba(255,159,10,0.18)'}`,
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#fff',
                    }}
                  >
                    {label} {ratio}% · P{place}
                  </span>
                );
              });
              return rows;
            })()}
          </div>
          <InfoBanner tone="strong">
            Прогрессия: 85%→100% к контесту · дистанции/высота/cap/разворот из пакета · medley по implements контеста ·
            стратегия {(plan.inputSnapshot as any).contestStrategy} →{' '}
            {(() => {
              const s = (plan.inputSnapshot as any).contestStrategy;
              const p = (SM_STRATEGY_PCT as any)[s] || SM_STRATEGY_PCT.balanced;
              return `${Math.round(p.opener * 100)}/${Math.round(p.second * 100)}/${Math.round(p.third * 100)}%`;
            })()}
          </InfoBanner>
        </SectionCard>
      ) : null}
      {(() => {
        const cond = buildConditioningRationale(1, plan.weeks, plan.mode);
        return cond.length && plan.mode === 'strongman' ? (
          <SectionCard
            icon="🏃"
            title="Кондиция"
            subtitle={cond.join(' · ')}
            collapsible
            defaultOpen={false}
            summary={buildConditioningRationale(1, plan.weeks, plan.mode).join(' · ')}
          >
            <InfoBanner tone="info">
              Фаза: alactic 8×10с/50с → lactic 5×60с/90с → aerobic Zone2 30′ · внезала high — пауза (Winwood 54% plyo)
            </InfoBanner>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {cond.map((c, i) => (
                <Badge key={i} color="#0a84ff" bg="rgba(10,132,255,0.08)" border="rgba(10,132,255,0.16)">
                  {c}
                </Badge>
              ))}
            </div>
          </SectionCard>
        ) : null;
      })()}
      {plan.mode !== 'weightlifting' && <SmEventPlanCard plan={plan} />}

      {/* Heatmap 4 rows (carry/stone/overhead / squat+deadlift) — P2 как CardioUI */}
      <SectionCard
        icon="🔥"
        title="Heatmap · 4 ряда"
        subtitle="Carry м / Stone подъёмы / Overhead+Жим / Присед+Тяга — как CardioUI 4 rows"
        collapsible
        defaultOpen={false}
        summary="Carry · Stone · Overhead · Присед+Тяга"
      >
        <StrengthHeatmap weeksData={plan.weeksData as any} level={plan.level} />
      </SectionCard>

      {/* Medley EventCard — глобальные слайдеры distance/timeCap как в ТЗ K UI */}
      {plan.mode === 'strongman' &&
        plan.weeksData.some((w) => w.sessions.some((s) => s.sessionTag === 'event_day')) && (
          <EventCard
            title="⛓️ Medley — цепь 2+1 в плане"
            subtitle={`${ruCount(plan.weeksData.filter((w) => w.sessions.some((s) => s.sessionTag === 'event_day')).length, RU_EVENT_DAYS)} · distance 10-50м / cap 30-180с · суммарный cap < 360с`}
            events={(() => {
              const ev = plan.weeksData[0].sessions.find((s) => s.sessionTag === 'event_day');
              if (!ev) return [];
              const carries = ev.exercises
                .filter((e) =>
                  [
                    'yoke_walk',
                    'farmers_walk_heavy',
                    'frame_carry',
                    'husafell_carry',
                    'sandbag_carry',
                    'zercher_carry',
                  ].includes(e.id),
                )
                .slice(0, 2);
              const stones = ev.exercises
                .filter((e) =>
                  ['atlas_stone_load', 'sandbag_load', 'stone_lift', 'sandbag_shoulder', 'keg_toss'].includes(e.id),
                )
                .slice(0, 1);
              return [...carries, ...stones].map((e) => ({
                id: e.id,
                label: e.name,
                distanceM: (e.workSets[0] as any)?.distanceM ?? (e.id.includes('yoke') ? 20 : 40),
                timeCapS: (e.workSets[0] as any)?.timeCapS ?? 60,
                weight: e.weight,
              }));
            })()}
            onChange={(id, patch) => onMedleyChange(id, patch)}
          />
        )}

      {/* Недели — collapsible Apple accordion */}
      {plan.weeksData.map((wk) => {
        const isOpen = expandedWeek === wk.week - 1;
        const tone = wk.deload ? '#f59e0b' : (wk as any).taper ? '#60a5fa' : '#30d158';
        const prog = progressByWeek.get(wk.week);
        const tonnage = Math.round(
          wk.sessions.reduce(
            (a, s) => a + s.exercises.reduce((x, e) => x + e.workSets.reduce((q, w) => q + w.weight * w.reps, 0), 0),
            0,
          ) / 1000,
        );
        return (
          <div
            key={wk.week}
            data-ss="week"
            style={{
              background: isOpen ? `linear-gradient(180deg, ${tone}10, rgba(20,22,28,0.55))` : 'rgba(20,22,28,0.55)',
              backdropFilter: 'blur(18px) saturate(160%)',
              WebkitBackdropFilter: 'blur(18px) saturate(160%)',
              borderRadius: 14,
              border: `1px solid ${tone}30`,
              borderLeft: `4px solid ${tone}`,
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => onToggleWeek(isOpen ? null : wk.week - 1)}
              aria-expanded={isOpen}
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '14px 16px',
                background: `linear-gradient(135deg, ${tone}18, rgba(255,255,255,0.02))`,
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
                minHeight: 64,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: tone,
                    color: '#000',
                    fontWeight: 900,
                    fontSize: 14,
                    flexShrink: 0,
                  }}
                >
                  {wk.week}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                    Неделя {wk.week} · {ruLabel(PHASE_RU, wk.phase)}
                    {wk.volumeTag && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 10,
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: 6,
                          background:
                            wk.volumeTag === 'high'
                              ? 'rgba(48,209,88,0.15)'
                              : wk.volumeTag === 'low'
                                ? 'rgba(255,159,10,0.15)'
                                : 'rgba(255,255,255,0.08)',
                          color: '#fff',
                          verticalAlign: 'middle',
                        }}
                      >
                        {wk.volumeTag === 'high' ? '▲ высокая' : wk.volumeTag === 'low' ? '▼ низкая' : '● база'}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: '#fff',
                      opacity: 0.85,
                      marginTop: 2,
                      display: 'flex',
                      gap: 6,
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 6,
                        background: `${tone}22`,
                        color: tone,
                        border: `1px solid ${tone}35`,
                        fontWeight: 700,
                      }}
                    >
                      {ruLabel(PHASE_RU, wk.phase)}
                    </span>
                    {wk.deload && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(245,158,11,0.15)',
                          color: '#f59e0b',
                          border: '1px solid rgba(245,158,11,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        разгрузка
                      </span>
                    )}
                    {(wk as any).taper && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'rgba(96,165,250,0.15)',
                          color: '#60a5fa',
                          border: '1px solid rgba(96,165,250,0.3)',
                          fontWeight: 700,
                        }}
                      >
                        тапер
                      </span>
                    )}
                    <span>
                      {ruCount(wk.sessions.length, RU_SESSIONS)} ·{' '}
                      {wk.sessions.reduce((a, s) => a + s.exercises.length, 0)} упр ·{' '}
                      {ruCount(wk.totalSets ?? 0, RU_SETS)} · {tonnage}т
                    </span>
                  </div>
                </div>
              </div>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: '#fff',
                  fontSize: 14,
                  flexShrink: 0,
                  transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                  transition: 'transform 0.2s',
                }}
              >
                ▼
              </span>
            </button>
            {prog && (
              <div
                data-ss="week-progress"
                data-week={wk.week}
                style={{ padding: '8px 16px 0', display: 'flex', flexDirection: 'column', gap: 4 }}
              >
                <div
                  role="progressbar"
                  aria-label={`Выполнение недели ${wk.week}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={prog.donePct}
                  style={{
                    height: 8,
                    background: 'rgba(255,255,255,0.08)',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      height: 8,
                      width: `${prog.donePct}%`,
                      background: tone,
                      borderRadius: 999,
                    }}
                  />
                </div>
                <div style={{ fontSize: 11, color: TEXT_3, fontVariantNumeric: 'tabular-nums' }}>
                  Выполнено {prog.doneSets}/{prog.plannedSets} сетов · {prog.donePct}%
                  {prog.doneSets > 0 ? ` · сделано ${prog.madeSets} (${prog.madePct}%)` : ''} · тоннаж{' '}
                  {prog.tonnageDoneKg}/{prog.tonnagePlannedKg} кг
                </div>
              </div>
            )}
            {!isOpen && (
              <div style={{ padding: '0 12px 12px', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {wk.sessions.map((s) => (
                  <span
                    key={s.day}
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'rgba(255,255,255,0.05)',
                      border: '0.5px solid rgba(255,255,255,0.07)',
                      color: '#fff',
                    }}
                  >
                    {sessionTagRu(s.sessionTag)} · {s.exercises.length}упр
                  </span>
                ))}
              </div>
            )}
            {isOpen && (
              <div
                style={{
                  padding: '8px 10px',
                  borderTop: `1px solid ${tone}15`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={async () => {
                      const txt = wk.sessions
                        .map(
                          (s) =>
                            `${sessionTagRu(s.sessionTag)} (${s.character}) д${s.day}:\n` +
                            s.exercises
                              .map((e) => `  ${e.name} ${e.sets}x${e.reps} ${e.weight}кг RIR${e.rir}`)
                              .join('\n'),
                        )
                        .join('\n\n');
                      const ok = await copyText(`Неделя ${wk.week} ${wk.phase}\n` + txt);
                      doMsg(ok ? `Неделя ${wk.week} скопирована` : '⚠ Не удалось скопировать', 2000);
                    }}
                    style={{
                      ...BTN_SMALL,
                      padding: '6px 10px',
                      fontSize: 11,
                      background: 'rgba(255,255,255,0.06)',
                      color: '#fff',
                      border: '0.5px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    ⎙ Копировать неделю
                  </button>
                </div>
                {wk.sessions.map((sess) => {
                  const dayKey = `${wk.week}-${sess.day}`;
                  const dayOpen = !collapsedDays.has(dayKey);
                  return (
                    <div
                      key={sess.day}
                      style={{
                        background: 'rgba(20,22,28,0.55)',
                        backdropFilter: 'blur(18px) saturate(160%)',
                        WebkitBackdropFilter: 'blur(18px) saturate(160%)',
                        borderRadius: 14,
                        border: `1px solid ${tone}30`,
                        borderLeft: `4px solid ${tone}`,
                        overflow: 'hidden',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleDay(dayKey)}
                        aria-expanded={dayOpen}
                        style={{
                          width: '100%',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '14px 16px',
                          cursor: 'pointer',
                          background: `linear-gradient(135deg, ${tone}18, rgba(255,255,255,0.02))`,
                          border: 'none',
                          textAlign: 'left',
                          gap: 12,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                          <span
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 10,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: tone,
                              color: '#000',
                              fontWeight: 900,
                              fontSize: 14,
                              flexShrink: 0,
                            }}
                          >
                            {sess.day}
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                              День {sess.day} · {sessionTagRu(sess.sessionTag)}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: '#fff',
                                opacity: 0.85,
                                marginTop: 2,
                                display: 'flex',
                                gap: 6,
                                flexWrap: 'wrap',
                                alignItems: 'center',
                              }}
                            >
                              <span
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: 6,
                                  background: `${tone}22`,
                                  color: tone,
                                  border: `1px solid ${tone}35`,
                                  fontWeight: 700,
                                }}
                              >
                                {sess.character}
                              </span>
                              <span>
                                {sess.durationMin}′ · {sess.exercises.length} упр
                              </span>
                              <span>
                                ⏱{' '}
                                {Math.round(
                                  sess.exercises.reduce((a, e) => a + e.workSets.length * (e.restSeconds || 90), 0) /
                                    60,
                                )}
                                ′ отдыха
                              </span>
                            </div>
                          </div>
                        </div>
                        <span
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 8,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'rgba(255,255,255,0.06)',
                            border: '1px solid rgba(255,255,255,0.1)',
                            color: '#fff',
                            fontSize: 14,
                            flexShrink: 0,
                            transform: dayOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                            transition: 'transform 0.2s',
                          }}
                        >
                          ▼
                        </span>
                      </button>
                      {dayOpen && (
                        <div
                          style={{
                            padding: '8px 10px',
                            borderTop: `1px solid ${tone}15`,
                            display: 'flex',
                            flexDirection: 'column',
                          }}
                        >
                          {sess.exercises.map((ex, exIdx) => {
                            const exKey = `${dayKey}-${exIdx}`;
                            const exOpen = !collapsedEx.has(exKey);
                            const replaceKey = `${wk.week}:${sess.day}:${ex.id}`;
                            const replaceOpen = replaceFor === replaceKey;
                            const why = exerciseWhy(ex.id);
                            const dist = (ex.workSets[0] as any)?.distanceM;
                            const cap = (ex.workSets[0] as any)?.timeCapS;
                            return (
                              <div
                                key={ex.id}
                                data-ss="exercise"
                                style={{
                                  padding: '10px 12px',
                                  marginBottom: 8,
                                  background: 'rgba(255,255,255,0.025)',
                                  borderRadius: 10,
                                  border: '0.5px solid rgba(255,255,255,0.04)',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleEx(exKey)}
                                  aria-expanded={exOpen}
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: 8,
                                    background: 'transparent',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                  }}
                                >
                                  <span
                                    style={{
                                      minWidth: 22,
                                      height: 22,
                                      borderRadius: '50%',
                                      background: 'rgba(0,230,138,0.15)',
                                      color: '#00e68a',
                                      fontSize: 12,
                                      fontWeight: 800,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                      marginTop: 1,
                                    }}
                                  >
                                    {exIdx + 1}
                                  </span>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div
                                      style={{
                                        fontSize: 14,
                                        fontWeight: 800,
                                        color: '#fff',
                                        lineHeight: 1.25,
                                        letterSpacing: '-0.2px',
                                      }}
                                    >
                                      {ex.name}
                                      {ex.isCompetitionLift ? ' ★' : ''}
                                    </div>
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(0,230,138,0.10)',
                                          color: '#86efac',
                                          border: '0.5px solid rgba(0,230,138,0.22)',
                                        }}
                                      >
                                        {ex.sets}×{ex.reps}
                                      </span>
                                      {(ex.workSets?.[0] as any)?.dupLabel && (
                                        <span
                                          style={{
                                            fontSize: 10,
                                            fontWeight: 800,
                                            padding: '2px 6px',
                                            borderRadius: 5,
                                            background: 'rgba(255,255,255,0.06)',
                                            color: '#fff',
                                            border: '0.5px solid rgba(255,255,255,0.12)',
                                          }}
                                        >
                                          DUP {(ex.workSets[0] as any).dupLabel}
                                        </span>
                                      )}
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(255,255,255,0.05)',
                                          color: '#fff',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                        }}
                                      >
                                        {ex.weight} кг
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background:
                                            ex.rir <= 1
                                              ? 'rgba(255,59,48,0.12)'
                                              : ex.rir <= 2
                                                ? 'rgba(255,159,10,0.12)'
                                                : 'rgba(48,209,88,0.12)',
                                          color: ex.rir <= 1 ? '#ff453a' : ex.rir <= 2 ? '#ff9f0a' : '#30d158',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                        }}
                                      >
                                        RIR {ex.rir}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 600,
                                          padding: '2px 7px',
                                          borderRadius: 5,
                                          background: 'rgba(255,255,255,0.04)',
                                          color: '#fff',
                                          opacity: 0.8,
                                          border: '0.5px solid rgba(255,255,255,0.06)',
                                        }}
                                      >
                                        {ex.tempo} · {ex.restSeconds}с
                                      </span>
                                      {dist ? (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            background: 'rgba(245,158,11,0.10)',
                                            color: '#f59e0b',
                                            border: '0.5px solid rgba(245,158,11,0.22)',
                                          }}
                                        >
                                          {dist} м
                                        </span>
                                      ) : null}
                                      {cap ? (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            padding: '2px 7px',
                                            borderRadius: 5,
                                            background: 'rgba(96,165,250,0.10)',
                                            color: '#60a5fa',
                                            border: '0.5px solid rgba(96,165,250,0.22)',
                                          }}
                                        >
                                          {cap} с
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                  <span
                                    style={{
                                      width: 24,
                                      height: 24,
                                      borderRadius: 6,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      background: 'rgba(255,255,255,0.06)',
                                      border: '0.5px solid rgba(255,255,255,0.08)',
                                      color: '#fff',
                                      fontSize: 11,
                                      flexShrink: 0,
                                      transform: exOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                                      transition: 'transform 0.2s',
                                    }}
                                  >
                                    ▼
                                  </span>
                                </button>
                                {why && (
                                  <div
                                    data-ss="ex-why-short"
                                    style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.4, marginTop: 6 }}
                                  >
                                    <span
                                      style={{ color: mode === 'strongman' ? ACCENT_STRONG : ACCENT, fontWeight: 700 }}
                                    >
                                      Что:{' '}
                                    </span>
                                    {why.what}
                                  </div>
                                )}
                                {exOpen && (
                                  <>
                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
                                        gap: 6,
                                        marginTop: 8,
                                      }}
                                    >
                                      <input
                                        type="number"
                                        value={ex.weight}
                                        onChange={(e) =>
                                          onUpdateEx(wk.week - 1, sess.day, ex.id, {
                                            weight: Number(e.target.value) || 0,
                                          })
                                        }
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          fontVariantNumeric: 'tabular-nums',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="кг"
                                        aria-label={`Вес: ${ex.name}`}
                                      />
                                      <input
                                        type="text"
                                        value={ex.reps}
                                        onChange={(e) =>
                                          onUpdateEx(wk.week - 1, sess.day, ex.id, { reps: e.target.value })
                                        }
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="повт"
                                        aria-label={`Повторы: ${ex.name}`}
                                      />
                                      <input
                                        type="number"
                                        value={ex.rir}
                                        onChange={(e) =>
                                          onUpdateEx(wk.week - 1, sess.day, ex.id, {
                                            rir: Number(e.target.value) || 0,
                                          })
                                        }
                                        style={{
                                          ...INPUT,
                                          padding: '8px 6px',
                                          fontSize: 12,
                                          fontWeight: 700,
                                          textAlign: 'center',
                                          fontVariantNumeric: 'tabular-nums',
                                          minHeight: 44,
                                          borderRadius: 8,
                                        }}
                                        placeholder="RIR"
                                        aria-label={`RIR: ${ex.name}`}
                                      />
                                      <div style={{ display: 'flex', gap: 6 }}>
                                        <button
                                          type="button"
                                          onClick={() => onMoveEx(wk.week - 1, sess.day, ex.id, -1)}
                                          aria-label={`Выше: ${ex.name}`}
                                          style={{
                                            width: 44,
                                            height: 44,
                                            borderRadius: 8,
                                            background: 'rgba(255,255,255,0.06)',
                                            border: '0.5px solid rgba(255,255,255,0.09)',
                                            color: '#fff',
                                            cursor: 'pointer',
                                            fontSize: 14,
                                          }}
                                        >
                                          ↑
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onMoveEx(wk.week - 1, sess.day, ex.id, 1)}
                                          aria-label={`Ниже: ${ex.name}`}
                                          style={{
                                            width: 44,
                                            height: 44,
                                            borderRadius: 8,
                                            background: 'rgba(255,255,255,0.06)',
                                            border: '0.5px solid rgba(255,255,255,0.09)',
                                            color: '#fff',
                                            cursor: 'pointer',
                                            fontSize: 14,
                                          }}
                                        >
                                          ↓
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setReplaceFor((prev) => (prev === replaceKey ? null : replaceKey))
                                        }
                                        aria-label={`Заменить: ${ex.name}`}
                                        aria-expanded={replaceOpen}
                                        style={{
                                          ...BTN_SMALL,
                                          minHeight: 44,
                                          padding: '8px 10px',
                                          fontSize: 11,
                                          background: 'rgba(255,255,255,0.06)',
                                          color: '#fff',
                                        }}
                                      >
                                        ⇄ Заменить
                                      </button>
                                    </div>
                                    {replaceOpen && (
                                      <div
                                        data-replace-for={replaceKey}
                                        style={{
                                          marginTop: 8,
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: 6,
                                          background: 'rgba(255,255,255,0.04)',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                        }}
                                      >
                                        <div style={{ fontSize: 10, color: TEXT_3 }}>Заменить «{ex.name}» на:</div>
                                        {(() => {
                                          const alts = suggestExerciseAlternativesForPlan(plan, ex);
                                          if (alts.length === 0) {
                                            return (
                                              <div
                                                data-ss="replace-empty"
                                                style={{ fontSize: 11.5, color: TEXT_2, lineHeight: 1.45 }}
                                              >
                                                Нет подходящих альтернатив под оборудование/ограничения
                                              </div>
                                            );
                                          }
                                          return (
                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                              {alts.map((alt) => {
                                                const oldPattern = String(ex.pattern ?? '');
                                                const nextPattern = String(alt.pattern ?? '');
                                                const patternChanged =
                                                  !!oldPattern && !!nextPattern && oldPattern !== nextPattern;
                                                const reasonText = alt.reason || alt.note || '';
                                                const patternText = patternChanged
                                                  ? `сменит паттерн: ${oldPattern} → ${nextPattern}`
                                                  : '';
                                                const caption = [reasonText, patternText].filter(Boolean).join(' · ');
                                                return (
                                                  <button
                                                    key={alt.id}
                                                    type="button"
                                                    data-replace-alt={alt.id}
                                                    data-replace-priority={
                                                      alt.priority != null ? String(alt.priority) : undefined
                                                    }
                                                    aria-label={`Заменить на ${alt.name}`}
                                                    title={alt.reason || alt.note}
                                                    onClick={() => applyExerciseReplace(wk.week, sess.day, ex.id, alt)}
                                                    style={{
                                                      ...BTN_SMALL,
                                                      minHeight: 44,
                                                      padding: '8px 12px',
                                                      fontSize: 12,
                                                      background: 'rgba(255,255,255,0.06)',
                                                      color: '#fff',
                                                      display: 'flex',
                                                      flexDirection: 'column',
                                                      alignItems: 'flex-start',
                                                      gap: 2,
                                                      textAlign: 'left',
                                                    }}
                                                  >
                                                    <span style={{ fontWeight: 700 }}>{alt.name}</span>
                                                    {caption && (
                                                      <span
                                                        data-replace-caption="1"
                                                        style={{
                                                          fontSize: 10,
                                                          fontWeight: 500,
                                                          color: TEXT_2,
                                                          lineHeight: 1.35,
                                                        }}
                                                      >
                                                        {caption}
                                                      </span>
                                                    )}
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    )}
                                    {ex.comment && (
                                      <div
                                        style={{
                                          fontSize: 11,
                                          color: '#fff',
                                          background:
                                            mode === 'strongman' ? 'rgba(245,158,11,0.08)' : 'rgba(48,209,88,0.08)',
                                          borderLeft: `2px solid ${mode === 'strongman' ? 'rgba(245,158,11,0.28)' : 'rgba(48,209,88,0.28)'}`,
                                          padding: '6px 8px',
                                          borderRadius: 6,
                                          lineHeight: 1.4,
                                          marginTop: 8,
                                        }}
                                      >
                                        {ex.comment}
                                      </div>
                                    )}
                                    {why && (
                                      <div
                                        data-ss="ex-why"
                                        style={{
                                          fontSize: 11,
                                          color: '#fff',
                                          background: 'rgba(255,255,255,0.04)',
                                          border: '0.5px solid rgba(255,255,255,0.08)',
                                          borderRadius: 8,
                                          padding: '8px 10px',
                                          lineHeight: 1.45,
                                          marginTop: 8,
                                        }}
                                      >
                                        <div>
                                          <b>Что развивает:</b> {why.what}
                                        </div>
                                        <div>
                                          <b>Зачем в плане:</b> {why.why}
                                        </div>
                                        <div>
                                          <b>Техника:</b> {why.technique}
                                        </div>
                                        <div style={{ color: '#fca5a5' }}>
                                          <b>Ошибка:</b> {why.mistakes}
                                        </div>
                                        <div>
                                          <b>Порядок в сессии:</b> {why.order} · <b>Прогрессия:</b> {why.progression}
                                        </div>
                                        <div style={{ fontSize: 10, color: TEXT_3, marginTop: 2 }}>
                                          Источник: {why.source}
                                        </div>
                                      </div>
                                    )}
                                    {ex.warmupSets && ex.warmupSets.length > 0 && (
                                      <div style={{ fontSize: 10.5, color: '#fff', opacity: 0.7, marginTop: 6 }}>
                                        Разминка: {ex.warmupSets.map((s) => `${s.reps}×${s.weight}кг`).join(' → ')} →
                                        рабочие
                                      </div>
                                    )}
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                                      {ex.workSets.map((s, si) => (
                                        <span
                                          key={si}
                                          data-ss="set-row"
                                          style={{
                                            display: 'flex',
                                            gap: 6,
                                            alignItems: 'center',
                                            background: 'rgba(255,255,255,0.04)',
                                            padding: '6px 8px',
                                            borderRadius: 8,
                                            fontSize: 11,
                                            fontWeight: 600,
                                            color: '#fff',
                                            border: '0.5px solid rgba(255,255,255,0.07)',
                                            fontVariantNumeric: 'tabular-nums',
                                            minHeight: 44,
                                          }}
                                        >
                                          <span style={{ color: '#86efac', fontWeight: 800 }}>#{si + 1}</span>
                                          <input
                                            type="number"
                                            value={s.weight}
                                            onChange={(e) =>
                                              onUpdateSet(wk.week - 1, sess.day, ex.id, si, {
                                                weight: Number(e.target.value) || 0,
                                              })
                                            }
                                            style={{
                                              width: 62,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'rgba(255,255,255,0.07)',
                                              color: '#fff',
                                              border: '0.5px solid rgba(255,255,255,0.12)',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            aria-label={`Подход ${si + 1} вес`}
                                          />
                                          кг
                                          <input
                                            type="number"
                                            value={s.reps}
                                            onChange={(e) =>
                                              onUpdateSet(wk.week - 1, sess.day, ex.id, si, {
                                                reps: Number(e.target.value) || 0,
                                              })
                                            }
                                            style={{
                                              width: 48,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'rgba(255,255,255,0.07)',
                                              color: '#fff',
                                              border: '0.5px solid rgba(255,255,255,0.12)',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            aria-label={`Подход ${si + 1} повторы`}
                                          />
                                          ×
                                          <input
                                            type="number"
                                            value={s.rir}
                                            onChange={(e) =>
                                              onUpdateSet(wk.week - 1, sess.day, ex.id, si, {
                                                rir: Number(e.target.value) || 0,
                                              })
                                            }
                                            style={{
                                              width: 46,
                                              minHeight: 44,
                                              padding: '6px 4px',
                                              fontSize: 12,
                                              fontWeight: 700,
                                              background: 'rgba(255,255,255,0.07)',
                                              color: '#fff',
                                              border: '0.5px solid rgba(255,255,255,0.12)',
                                              borderRadius: 6,
                                              textAlign: 'center',
                                              fontVariantNumeric: 'tabular-nums',
                                            }}
                                            aria-label={`Подход ${si + 1} RIR`}
                                          />
                                          RIR
                                          {(ex.id.includes('yoke') ||
                                            ex.id.includes('farmers') ||
                                            ex.id.includes('carry') ||
                                            ex.id.includes('husafell') ||
                                            ex.id.includes('frame') ||
                                            ex.id.includes('sled') ||
                                            ex.id.includes('tire') ||
                                            ex.id.includes('stone') ||
                                            ex.id.includes('sandbag')) && (
                                            <>
                                              <input
                                                type="number"
                                                placeholder="м"
                                                title="дистанция м"
                                                aria-label={`Подход ${si + 1} дистанция, м`}
                                                value={(s as any).distanceM ?? ''}
                                                onChange={(e) =>
                                                  onUpdateSet(wk.week - 1, sess.day, ex.id, si, {
                                                    distanceM: Number(e.target.value) || 0,
                                                  } as any)
                                                }
                                                style={{
                                                  width: 54,
                                                  minHeight: 44,
                                                  padding: '6px 4px',
                                                  fontSize: 11,
                                                  fontWeight: 700,
                                                  background: 'rgba(255,159,10,0.10)',
                                                  color: '#fff',
                                                  border: '0.5px solid rgba(255,159,10,0.20)',
                                                  borderRadius: 6,
                                                  textAlign: 'center',
                                                }}
                                              />
                                              <input
                                                type="number"
                                                placeholder="с"
                                                title="cap с"
                                                aria-label={`Подход ${si + 1} лимит, с`}
                                                value={(s as any).timeCapS ?? ''}
                                                onChange={(e) =>
                                                  onUpdateSet(wk.week - 1, sess.day, ex.id, si, {
                                                    timeCapS: Number(e.target.value) || 0,
                                                  } as any)
                                                }
                                                style={{
                                                  width: 54,
                                                  minHeight: 44,
                                                  padding: '6px 4px',
                                                  fontSize: 11,
                                                  fontWeight: 700,
                                                  background: 'rgba(59,130,246,0.10)',
                                                  color: '#fff',
                                                  border: '0.5px solid rgba(59,130,246,0.20)',
                                                  borderRadius: 6,
                                                  textAlign: 'center',
                                                }}
                                              />
                                            </>
                                          )}
                                        </span>
                                      ))}
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <div data-ss="weeks-compare">
        <SectionCard
          icon="⚖️"
          title="Сравнение недель"
          subtitle="Сеты · тоннаж · топ-вес по workSets + факт журнала"
          collapsible
          defaultOpen
          summary={
            plan.weeksData.length >= 2
              ? `Неделя ${compareA} vs ${compareB} · Δ сеты ${weekCompare.deltas ? signedDelta(weekCompare.deltas.sets) : '—'}`
              : 'Нужно минимум 2 недели'
          }
        >
          {plan.weeksData.length < 2 || !weekCompare.a || !weekCompare.b || !weekCompare.deltas ? (
            <div style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.5 }}>Нужно минимум 2 недели</div>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <StrengthPopupSelect
                  label="Неделя A"
                  value={compareA}
                  options={weekOptions}
                  onChange={(v) => setCmpWeekA(v)}
                />
                <StrengthPopupSelect
                  label="Неделя B"
                  value={compareB}
                  options={weekOptions}
                  onChange={(v) => setCmpWeekB(v)}
                />
              </div>
              <div
                data-ss="weeks-compare-result"
                style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.3fr 1fr 1fr 0.9fr',
                    gap: 6,
                    fontSize: 11,
                    fontWeight: 700,
                    color: TEXT_3,
                  }}
                >
                  <span>Метрика</span>
                  <span>Неделя A · {weekCompare.a.week}</span>
                  <span>Неделя B · {weekCompare.b.week}</span>
                  <span>Δ (B−A)</span>
                </div>
                <div data-ss="compare-row" data-metric="phase" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Фаза/тип</span>
                  <span>{weekComparePhaseLabel(weekCompare.a)}</span>
                  <span>{weekComparePhaseLabel(weekCompare.b)}</span>
                  <span>—</span>
                </div>
                <div data-ss="compare-row" data-metric="sets" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Сеты</span>
                  <span>{weekCompare.a.sets}</span>
                  <span>{weekCompare.b.sets}</span>
                  <span>{signedDelta(weekCompare.deltas.sets)}</span>
                </div>
                <div data-ss="compare-row" data-metric="tonnage" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Тоннаж, кг</span>
                  <span>{weekCompare.a.tonnageKg} кг</span>
                  <span>{weekCompare.b.tonnageKg} кг</span>
                  <span>{signedDelta(weekCompare.deltas.tonnageKg)} кг</span>
                </div>
                <div data-ss="compare-row" data-metric="topWeight" style={compareRowStyle}>
                  <span style={{ color: TEXT_3 }}>Топ вес, кг</span>
                  <span>{weekCompare.a.topWeightKg} кг</span>
                  <span>{weekCompare.b.topWeightKg} кг</span>
                  <span>{signedDelta(weekCompare.deltas.topWeightKg)} кг</span>
                </div>
                <div
                  data-ss="compare-actual"
                  style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: TEXT_3 }}>Факт по журналу</div>
                  {weekCompareActual.a &&
                  weekCompareActual.b &&
                  weekCompareActual.deltas &&
                  (weekCompareActual.a.doneSets > 0 || weekCompareActual.b.doneSets > 0) ? (
                    <>
                      <div data-ss="compare-row" data-metric="actualSets" style={compareRowStyle}>
                        <span style={{ color: TEXT_3 }}>Сеты факт / план</span>
                        <span>
                          {weekCompareActual.a.doneSets}/{weekCompareActual.a.plannedSets}
                        </span>
                        <span>
                          {weekCompareActual.b.doneSets}/{weekCompareActual.b.plannedSets}
                        </span>
                        <span>{signedDelta(weekCompareActual.deltas.doneSets)}</span>
                      </div>
                      <div data-ss="compare-row" data-metric="actualMade" style={compareRowStyle}>
                        <span style={{ color: TEXT_3 }}>Сделано (make)</span>
                        <span>
                          {weekCompareActual.a.madeSets} · {weekCompareActual.a.madePct}%
                        </span>
                        <span>
                          {weekCompareActual.b.madeSets} · {weekCompareActual.b.madePct}%
                        </span>
                        <span>{signedDelta(weekCompareActual.deltas.madeSets)}</span>
                      </div>
                      <div data-ss="compare-row" data-metric="actualTonnage" style={compareRowStyle}>
                        <span style={{ color: TEXT_3 }}>Тоннаж факт, кг</span>
                        <span>{weekCompareActual.a.tonnageDoneKg} кг</span>
                        <span>{weekCompareActual.b.tonnageDoneKg} кг</span>
                        <span>{signedDelta(weekCompareActual.deltas.tonnageDoneKg)} кг</span>
                      </div>
                    </>
                  ) : (
                    <div data-ss="compare-actual-empty" style={{ fontSize: 11.5, color: TEXT_3, lineHeight: 1.45 }}>
                      За эти недели записей в журнале нет — факт появится после отметки подходов в «Тренировке».
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </SectionCard>
      </div>

      <div data-ss="plan-intensity-host">
        <StrengthPlanIntensityCard plan={plan} logs={sessionLogs} defaultOpen={false} />
      </div>

      {annual && (
        <>
          <SectionCard
            icon="🗓️"
            title="Годовой план"
            subtitle={`${annual.totalWeeks} нед · ${ruCount(annual.blocks.length, RU_BLOCKS)} · текущий ${plan.weeks} нед`}
            collapsible
            defaultOpen={false}
            summary={`${annual.totalWeeks} нед · ${ruCount(annual.blocks.length, RU_BLOCKS)}`}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {annual.blocks.map((b: any) => {
                const col = b.mode === 'weightlifting' ? '#30d158' : b.mode === 'strongman' ? '#ff9f0a' : '#0a84ff';
                return (
                  <span
                    key={b.id}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 12,
                      background: `${col}14`,
                      border: `0.5px solid ${col}26`,
                      color: col,
                      fontSize: 12,
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <Highlight color={col}>
                      Нед {b.startWeek}-{b.startWeek + b.weeks - 1}
                    </Highlight>
                    : {ruLabel(MODE_RU, b.mode)} ×{b.weeks}
                    {((b as any).plan?.inputSnapshot as any)?.cycleId
                      ? ` · ${String(((b as any).plan.inputSnapshot as any).cycleId).replace(/^ss-/, '')}`
                      : ''}
                    {b.competitionDate ? ' 🏁' : ''}
                  </span>
                );
              })}
            </div>
            <div data-ss="annual-history" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                data-ss="annual-undo"
                aria-label="Отменить правку годового плана"
                disabled={!annualCanUndo}
                onClick={handleAnnualUndo}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  opacity: annualCanUndo ? 1 : 0.45,
                  cursor: annualCanUndo ? 'pointer' : 'not-allowed',
                }}
              >
                ↶ Отменить правку года
              </button>
              <button
                type="button"
                data-ss="annual-redo"
                aria-label="Повторить правку годового плана"
                disabled={!annualCanRedo}
                onClick={handleAnnualRedo}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  opacity: annualCanRedo ? 1 : 0.45,
                  cursor: annualCanRedo ? 'pointer' : 'not-allowed',
                }}
              >
                ↷ Повторить
              </button>
              {annualMsg && (
                <span data-ss="annual-history-msg" role="status" style={{ fontSize: 11.5, color: TEXT_2 }}>
                  {annualMsg}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {annual.blocks.map((b: any, idx: number) => {
                const planWeeksLen = b.plan && Array.isArray(b.plan.weeksData) ? b.plan.weeksData.length : null;
                const incDisabled = b.weeks >= 16 || (planWeeksLen != null && b.weeks >= planWeeksLen);
                const decDisabled = b.weeks <= 2;
                return (
                  <div
                    key={b.id}
                    style={{
                      display: 'flex',
                      gap: 6,
                      alignItems: 'center',
                      background: 'rgba(255,255,255,0.045)',
                      padding: '8px 10px',
                      borderRadius: 12,
                      border: '0.5px solid rgba(255,255,255,0.07)',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                      {idx + 1}. {b.weeks}нед
                    </span>
                    <button
                      type="button"
                      aria-label={`Переместить блок ${idx + 1} раньше`}
                      disabled={idx === 0}
                      onClick={() => {
                        const n = moveAnnualBlock(annual, idx, idx - 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`◀ блок ${idx + 1} → ${idx}`, 1500);
                        }
                      }}
                      style={{ ...BTN_SMALL, padding: '8px 12px', fontSize: 13, opacity: idx === 0 ? 0.4 : 1 }}
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      aria-label={`Переместить блок ${idx + 1} позже`}
                      disabled={idx === annual.blocks.length - 1}
                      onClick={() => {
                        const n = moveAnnualBlock(annual, idx, idx + 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`▶ блок ${idx + 1} → ${idx + 2}`, 1500);
                        }
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 12px',
                        fontSize: 13,
                        opacity: idx === annual.blocks.length - 1 ? 0.4 : 1,
                      }}
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      aria-label={`Уменьшить недели блока ${idx + 1}`}
                      data-annual-id={b.id}
                      data-annual-action="weeks-dec"
                      disabled={decDisabled}
                      onClick={() => {
                        const n = updateAnnualBlockWeeks(annual, b.id, b.weeks - 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`Блок ${idx + 1}: ${b.weeks} → ${b.weeks - 1} нед`, 1500);
                        } else doMsg('Блок не изменён (нельзя выйти за недели плана)', 2400);
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: decDisabled ? 0.4 : 1,
                      }}
                    >
                      −1 нед
                    </button>
                    <button
                      type="button"
                      aria-label={`Увеличить недели блока ${idx + 1}`}
                      data-annual-id={b.id}
                      data-annual-action="weeks-inc"
                      disabled={incDisabled}
                      onClick={() => {
                        const n = updateAnnualBlockWeeks(annual, b.id, b.weeks + 1);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`Блок ${idx + 1}: ${b.weeks} → ${b.weeks + 1} нед`, 1500);
                        } else doMsg('Блок не изменён (нельзя выйти за недели плана)', 2400);
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: incDisabled ? 0.4 : 1,
                      }}
                    >
                      +1 нед
                    </button>
                    <button
                      type="button"
                      aria-label={`Удалить блок ${idx + 1}`}
                      data-annual-id={b.id}
                      data-annual-action="remove"
                      disabled={annual.blocks.length <= 1}
                      onClick={() => {
                        const n = removeAnnualBlock(annual, b.id);
                        if (n) {
                          if (commitAnnualChange(n)) doMsg(`Блок ${idx + 1} удалён`, 1500);
                        } else doMsg('Блок не удалён', 1800);
                      }}
                      style={{
                        ...BTN_SMALL,
                        padding: '8px 10px',
                        fontSize: 12,
                        opacity: annual.blocks.length <= 1 ? 0.4 : 1,
                      }}
                    >
                      ✕ Удалить
                    </button>
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                height: 28,
                borderRadius: 14,
                overflow: 'hidden',
                border: '0.5px solid rgba(255,255,255,0.10)',
                background: 'rgba(0,0,0,0.20)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
              }}
            >
              {annual.blocks.map((b: any) => {
                const w = ((b.weeks / annual.totalWeeks) * 100).toFixed(1);
                const col = b.mode === 'weightlifting' ? '#30d158' : b.mode === 'strongman' ? '#ff9f0a' : '#0a84ff';
                const grad = b.competitionDate
                  ? `linear-gradient(90deg, ${col}, #fff)`
                  : `linear-gradient(180deg, ${col}, ${col}CC)`;
                return (
                  <div
                    key={b.id}
                    title={`${b.mode} ${b.weeks}нед${b.competitionDate ? ` · 🏁 ${b.competitionDate}` : ''}`}
                    style={{
                      width: `${w}%`,
                      background: grad,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      color: b.mode === 'weightlifting' ? '#06281c' : '#fff',
                      fontWeight: 800,
                      fontVariantNumeric: 'tabular-nums',
                      textShadow: '0 1px 4px rgba(0,0,0,0.4)',
                    }}
                  >
                    {b.weeks}
                  </div>
                );
              })}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                color: TEXT_3,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span>Нед 1</span>
              <span>Нед {annual.totalWeeks}</span>
            </div>
            <div
              style={{
                fontSize: 12,
                color: '#fff',
                background: 'rgba(255,255,255,0.035)',
                padding: '10px 12px',
                borderRadius: 12,
                border: '0.5px solid rgba(255,255,255,0.07)',
                lineHeight: 1.5,
              }}
            >
              Синхронизация: <Highlight>he_strength_annual_sync_v1</Highlight> · годовой доступен в дневнике и общем
              плане
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {rankedCycles
                .filter((r) => !r.blocked)
                .map((r) => {
                  const id = r.cycle.meta.id;
                  const sel = annualCycleSel
                    ? annualCycleSel.includes(id)
                    : rankedCycles
                        .filter((x) => !x.blocked)
                        .slice(0, 3)
                        .some((x) => x.cycle.meta.id === id);
                  return (
                    <ChipToggle
                      key={id}
                      active={sel}
                      onClick={() =>
                        onAnnualCycleSel((prev) => {
                          const base =
                            prev ??
                            rankedCycles
                              .filter((x) => !x.blocked)
                              .slice(0, 3)
                              .map((x) => x.cycle.meta.id);
                          return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
                        })
                      }
                    >
                      {r.cycle.meta.title}
                    </ChipToggle>
                  );
                })}
            </div>
            <button
              type="button"
              onClick={onBuildAnnualFromCycles}
              style={{
                ...BTN_SMALL,
                background: 'linear-gradient(135deg, #0A84FF, #30D158)',
                color: '#fff',
                border: 'none',
              }}
            >
              📚 Год из циклов ({annualCycleSel?.length || 3})
            </button>
          </SectionCard>
          {plan.mode === 'strongman' && (
            <SectionCard
              icon="🗓️"
              title="Сезон — Multi-peak (PRO)"
              subtitle={`GPP ${seasonGppWeeks}w + 2 пика + transition ${seasonTransWeeks}w`}
              collapsible
              defaultOpen={false}
              summary={`GPP ${seasonGppWeeks}w · 2 пика · transition ${seasonTransWeeks}w`}
            >
              <GroupHeading
                icon="🏁"
                text="Сезон 2 пика"
                desc="GPP + пик 1 + transition + пик 2 (6 нед) — длину межсезонья и перехода задаёте вы"
              />
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: TEXT_2 }}>GPP</span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  aria-label="GPP, недель"
                  value={seasonGppWeeks}
                  onChange={(e) => setSeasonGppWeeks(Math.max(2, Math.min(8, Number(e.target.value) || 4)))}
                  style={{
                    width: 72,
                    ...INPUT,
                    padding: '12px 8px',
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'center',
                    minHeight: 52,
                  }}
                />
                <span style={{ fontSize: 13, fontWeight: 700, color: TEXT_2 }}>Переход</span>
                <input
                  type="number"
                  min={1}
                  max={4}
                  aria-label="Переход, недель"
                  value={seasonTransWeeks}
                  onChange={(e) => setSeasonTransWeeks(Math.max(1, Math.min(4, Number(e.target.value) || 2)))}
                  style={{
                    width: 72,
                    ...INPUT,
                    padding: '12px 8px',
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'center',
                    minHeight: 52,
                  }}
                />
                <button
                  type="button"
                  onClick={onBuildSeason}
                  style={{
                    ...BTN_SMALL,
                    background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
                    color: '#fff',
                    border: 'none',
                  }}
                >
                  ✦ Собрать сезон 2 пика
                </button>
              </div>
              <InfoBanner tone="strong">
                Multi-peak: GPP {seasonGppWeeks}w + пик 1 ({plan.weeks}w) + переход {seasonTransWeeks}w + пик 2 (6w) —
                1-й старт: дата конкурса (или +60 дн), 2-й: «Дата 2-го старта» (или +150 дн от первого), оба стронг
              </InfoBanner>
            </SectionCard>
          )}
        </>
      )}

      {runnerOpen && plan && (
        <StrengthSessionRunner
          plan={plan}
          onClose={() => setRunnerOpen(false)}
          onLogChange={(action) => {
            setLogTick((t) => t + 1);
            onLogChange?.();
            doMsg(action === 'undone' ? '↩ Сет отменён' : 'Сет записан в дневник сессии');
          }}
        />
      )}
      {meetOpen && <StrengthMeetDay plan={plan} onClose={() => setMeetOpen(false)} />}

      <div data-ss="exports">
        <SectionCard
          icon="📤"
          title="Экспорт и шаринг"
          subtitle="Печать · CSV/XLSX · ICS · дайджест · в программу"
          collapsible
          defaultOpen={false}
          summary="CSV · XLSX · ICS · печать"
        >
          <GroupHeading icon="⎙" text="Копировать и печать" desc="Быстрый обмен и печать" />
          {hasPlaceholderWorkMax && (
            <div style={{ marginBottom: 10 }}>
              <ChipToggle
                active={demoAckForId === plan.id}
                onClick={() => setDemoAckForId((prev) => (prev === plan.id ? null : plan.id))}
                ariaLabel="Понимаю, что план на демо-весах"
              >
                Понимаю, что план на демо-весах
              </ChipToggle>
            </div>
          )}
          {/* Общие 7 действий (buildStrengthSportReport, buildStrengthPrintHtml/printHtmlApk,
              shareStrengthDigest, copyOrShareText, CSV/XLSX/ICS) — в StrengthExportActions. */}
          <StrengthExportActions
            plan={plan}
            msg={msg}
            setMsg={setMsg}
            demoBlocked={demoBlocked}
            onDemoBlocked={() => doMsg('⚠ Подтвердите демо-веса — план на placeholder-базе', 2400)}
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
              gap: 10,
              marginTop: 10,
            }}
          >
            <button type="button" disabled={!plan} onClick={() => setRunnerOpen((v) => !v)} style={BTN}>
              🏋 Тренировка
            </button>
            {(plan.mode === 'weightlifting' || !!plan.wlMeetPlan) && (
              <button type="button" onClick={() => setMeetOpen((v) => !v)} style={BTN}>
                🏁 Старт
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (demoBlocked) {
                  doMsg('⚠ Подтвердите демо-веса — план на placeholder-базе', 2400);
                  return;
                }
                onExportProgram();
              }}
              disabled={demoBlocked}
              title={demoBlocked ? 'Подтвердите демо-веса' : undefined}
              style={{
                ...BTN_PRIMARY,
                opacity: demoBlocked ? 0.45 : 1,
                cursor: demoBlocked ? 'not-allowed' : 'pointer',
              }}
            >
              ✦ В программу
            </button>
          </div>
          <div
            style={{
              fontSize: 12,
              color: TEXT_3,
              background: 'rgba(255,255,255,0.035)',
              padding: '10px 12px',
              borderRadius: 12,
              border: '0.5px solid rgba(255,255,255,0.07)',
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              lineHeight: 1.5,
            }}
          >
            <Highlight>Экспорт</Highlight> — библиотека программ · печать · Telegram-шаринг · ICS · CSV/XLSX
          </div>
        </SectionCard>
      </div>
      <StrengthTrendsCard plan={plan} />
      <StrengthLogProgressCard
        plan={plan}
        logs={sessionLogs}
        onRefresh={bumpLogs}
        onOpenRunner={() => setRunnerOpen(true)}
        defaultOpen={false}
      />
      <StrengthCueLibraryCard />
      <StrengthCalendarCard plan={plan} />
      <StrengthRemindersCard plan={plan} />
      <StrengthTechniqueCard plan={plan} />
      {msg && (
        <InfoBanner tone={isSSWarnMsg(msg) ? 'warn' : 'ok'}>
          <Highlight>{msg}</Highlight>
        </InfoBanner>
      )}
    </div>
  );
};
