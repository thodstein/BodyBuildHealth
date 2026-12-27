import React, { useState, useMemo, useEffect, useCallback, useRef, Suspense } from 'react';
import { HeroImg } from '../HeroImg';
import { localIsoDate } from '../../core/local-date';
import { onPlRuntimeSaved } from '../../core/pl-runtime-events';
import { syncPlanWeek } from '../../engines/user-program/plan-auto-advance';
import {
  EXERCISE_CATALOG,
  getExercisesByGroup,
  getSubstitutes,
  canReplace,
  getExerciseById,
} from '../../core/exercise-catalog';
import {
  calcTraining,
  calcExercisePrescription,
  EXERCISE_DB,
  TRAINING_SPLITS,
  TRAINING_LEVEL_CONFIGS,
  LEVEL_VOLUMES,
} from '../../engines/training.engine';
import {
  generateMacrocycle,
  generateBlockPlan,
  getCurrentWeekPlan,
  BLOCK_SEQUENCES,
  type MacrocyclePlan,
  type Microcycle,
  type MacrocycleInput,
} from '../../engines/training-periodization.engine';
import { selectSplit, getSplitOptions, type SplitCandidate } from '../../engines/split-selector.engine';
import { selectProgressionRule } from '../../engines/progression.engine';
import { RIR_MATRIX, generateWeeklyPlan } from '../../engines/rir-matrix.engine';
import {
  StrengthDiary,
  type StrengthStats,
  type WeeklyProgress,
  type ProgressionAlert,
} from '../../engines/strength-diary.engine';
import type { WorkoutLog } from '../../core/types';
import { generateWarmup } from '../../engines/warmup.engine';
import { generateCooldown } from '../../engines/cooldown.engine';
import { selectSetScheme } from '../../engines/set-scheme.engine';
import { selectTempo, formatTempo } from '../../engines/tempo.engine';
import { generateRepTempo } from '../../engines/rep-tempo-engine';
import { useDataLink } from '../../core/data-link';
import type { TrainingInput, TrainingOutput, Exercise, MovementPattern } from '../../core/types';
import { computeAnalytics, type AnalyticsSnapshot, type WeeklyBreakdown } from '../../engines/analytics-engine';
import { computeConstraints } from '../../engines/training-constraints.engine';
import { generatePeriodization, getPhaseParams, type GoalType } from '../../engines/cycle-periodization.engine';
import {
  getTrainingMethods,
  getMethodsByCategory,
  getVolumeReferences,
  getVolumeByMuscle,
  getSplitVisuals,
  type TrainingMethod,
} from '../../engines/training-methodology.engine';
import {
  buildVisualDashboard,
  computeWeeklyChart,
  computeMuscleVolume,
  computeProgression,
  type VizSessionData,
} from '../../engines/training-visualization.engine';
import {
  getProgramById,
  getProgramsByGoal,
  FULL_PROGRAM_LIBRARY,
  type FullProgram,
  type ProgramDay,
} from '../../engines/complete-program-library.engine';
import {
  generateWeeklyReport,
  analyzeMeasurements,
  loadMeasurements,
  saveMeasurement,
  type BodyMeasurement,
} from '../../engines/log-analytics-progression.engine';
import { getExerciseBio } from '../../data/exercise-biomechanics-db';
import { getStrengthLevel, getNextLevelTarget } from '../../engines/performance-analytics.engine';
import { computeStructuredAnalytics } from '../../engines/structured-analytics.engine';
/* lazy */ const loadPlannerPl = () => import('./TrainingScreen_parts/PlannerPlAuto');
/* lazy */ const loadPlannerBb = () => import('./TrainingScreen_parts/PlannerBbAuto');
/* lazy */ const PlannerPlAuto = React.lazy(() => loadPlannerPl().then((m) => ({ default: m.PlannerPlAuto })));
/* lazy */ const PlannerBbAuto = React.lazy(() => loadPlannerBb().then((m) => ({ default: m.PlannerBbAuto })));
/* lazy */ const CardioConstructor = React.lazy(() =>
  import('./TrainingScreen_parts/CardioConstructor').then((m) => ({ default: m.CardioConstructor })),
);
/* lazy */ const StrengthSportConstructor = React.lazy(() =>
  import('./strength-sport/StrengthSportConstructor').then((m) => ({ default: m.StrengthSportConstructor })),
);
/* lazy */ const CombatConstructor = React.lazy(() =>
  import('./combat/CombatConstructor').then((m) => ({ default: m.CombatConstructor })),
);
/* lazy */ const ArmAutoConstructor = React.lazy(() =>
  import('./TrainingScreen_parts/arm-planner-entry').then((m) => ({ default: m.ArmPlannerEntry })),
);
/* lazy */ const ProgramManagerPanel = React.lazy(() =>
  import('./TrainingScreen_parts/ProgramManagerPanel').then((m) => ({ default: m.ProgramManagerPanelWithProvider })),
);
/* lazy */ const DiaryAnalyticsZone = React.lazy(() =>
  import('./TrainingScreen_parts/DiaryAnalyticsZone').then((m) => ({ default: m.DiaryAnalyticsZone })),
);
/* lazy */ const LibraryZone = React.lazy(() =>
  import('./TrainingScreen_parts/LibraryZone').then((m) => ({ default: m.LibraryZone })),
);
/* lazy */ const QualityHub = React.lazy(() =>
  import('./TrainingScreen_parts/QualityHub').then((m) => ({ default: m.QualityHub })),
);
/* lazy */ const VolumeHub = React.lazy(() =>
  import('./TrainingScreen_parts/VolumeHub').then((m) => ({ default: m.VolumeHub })),
);
/* lazy */ const JointMasterCard = React.lazy(() =>
  import('./TrainingScreen_parts/JointMasterCard').then((m) => ({ default: m.JointMasterCard })),
);
import { PlannerToolsPanel } from './TrainingScreen_parts/PlannerToolsPanel';
/* lazy */ const StrengthAnalysisHub = React.lazy(() =>
  import('./TrainingScreen_parts/StrengthAnalysisHub').then((m) => ({ default: m.StrengthAnalysisHub })),
);
import TrainingIntelligenceDashboard from './TrainingScreen_parts/TrainingIntelligenceDashboard';
/* lazy */ const DiagnosticsHub = React.lazy(() =>
  import('./TrainingScreen_parts/DiagnosticsHub').then((m) => ({ default: m.DiagnosticsHub })),
);
/* lazy */ const ArmDiagnosticsHub = React.lazy(() =>
  import('./TrainingScreen_parts/ArmDiagnosticsHub').then((m) => ({ default: m.ArmDiagnosticsHub })),
);
/* lazy */ const ArmliftingDiagnosticsHub = React.lazy(() =>
  import('./TrainingScreen_parts/ArmliftingDiagnosticsHub').then((m) => ({ default: m.ArmliftingDiagnosticsHub })),
);
/* lazy */ const WLDiagnosticsHub = React.lazy(() =>
  import('./TrainingScreen_parts/WLDiagnosticsHub').then((m) => ({ default: m.WLDiagnosticsHub })),
);
/* lazy */ const StrongmanDiagnosticsHub = React.lazy(() =>
  import('./TrainingScreen_parts/StrongmanDiagnosticsHub').then((m) => ({ default: m.StrongmanDiagnosticsHub })),
);
/* lazy */ const BBDiagnosticsHub = React.lazy(() =>
  import('./TrainingScreen_parts/BBDiagnosticsHub').then((m) => ({ default: m.BBDiagnosticsHub })),
);
/* lazy */ const BiomechanicsLabHub = React.lazy(() =>
  import('./TrainingScreen_parts/BiomechanicsLabHub').then((m) => ({ default: m.BiomechanicsLabHub })),
);
/* lazy */ const PeriodizationHub = React.lazy(() =>
  import('./TrainingScreen_parts/PeriodizationHub').then((m) => ({ default: m.PeriodizationHub })),
);
import { TaperPlannerTab } from './TrainingScreen_parts/TaperPlannerTab';
/* lazy */ const ExecutionZone = React.lazy(() =>
  import('./TrainingScreen_parts/ExecutionZone').then((m) => ({ default: m.ExecutionZone })),
);
import { TrainingDiaryHub } from './TrainingScreen_parts/TrainingDiaryHub';
/* lazy */ const UnifiedIntelligenceHub = React.lazy(() =>
  import('./TrainingScreen_parts/UnifiedIntelligenceHub').then((m) => ({ default: m.UnifiedIntelligenceHub })),
);
/* lazy */ const MetabolicHub = React.lazy(() =>
  import('./Shared/MetabolicHub').then((m) => ({ default: m.MetabolicHub })),
);
import {
  GOALS,
  LEVELS,
  MUSCLE_GROUPS,
  GROUP_LABELS,
  EQUIP_LABELS,
  JOINT_LABELS,
  PHASE_LABELS,
  PHASE_HINTS,
  TAB_LABELS,
  type TrainingTab,
  type TrainingPage,
  type PlanningTrack,
  getPlanningTrack,
  setPlanningTrack,
} from './TrainingScreen_parts/shared';
import {
  ZONES,
  ZONE_ORDER,
  zoneForTab,
  PLANNER_MODES,
  trainAlpha,
  TRAIN_ACCENT_VAR,
  type PlannerMode,
  type TrainingZone,
} from './TrainingScreen_parts/nav';
import { NativeIcon } from '../native/NativeIcons';
import { hapticImpact } from '../../core/telegram';
import { isNativeApp } from '../../core/app-platform';
import { getWorkoutStats, getLastSession, getSessionsInWeek } from '../../engines/workout-logger.engine';
import { InfoErrorBoundary } from '../components/InfoErrorBoundary';
import { subscribePlannerApply, setPlannerSource } from './TrainingScreen_parts/planner-bridge';
import { requestConstructorExit } from './TrainingScreen_parts/constructor-exit-guard';
import { shouldNavigateOnStorageEvent } from './TrainingScreen_parts/bb-auto-nav';
import { getCycleById, normalizeCycleDirection } from '../../data/lms-cycles/lms-cycle-index';
import { saveTrainingProfile, loadTrainingProfile } from './TrainingScreen_parts/training-profile';
import { readRuntimeDay, writeRuntimeDay } from './TrainingScreen_parts/runtime-day';
import { loadSRPESessions } from '../../engines/pro/srpe-store';
import { computeHubDiagnostics } from './TrainingScreen_parts/hub-diagnostics';
import { acuteChronicRatio, toDailyLoads } from '../../engines/pro/training-load.engine';
// BB-G-02/08: белый список целей deep-link'а из ББ-диагностики (один источник с движком советов).
import { BB_DIAG_DEEP_LINKS } from '../../engines/bb/bb-diag-next-actions.engine';
import { parseTrainingOpenTabDetail, type TrainingOpenTabDivision } from './TrainingScreen_parts/training-open-tab';

/** TrainingHeroStats — полоска статистики hero, ТОЛЬКО APK (isNativeApp гейт в hero).
 *  Telegram её не рендерит вообще. Все источники в try/catch. */
const TrainingHeroStats: React.FC = () => {
  let week = 0;
  let streak = 0;
  let total = 0;
  let last: { date: string; focus: string } | null = null;
  try {
    const d = new Date();
    const iso = `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;
    // По датам Пн-Вс, как в виджете: weekNumber у сессий плеера — номер недели
    // ПЛАНА (1..N), и фильтр по ISO-номеру давал «0 за неделю».
    week = getSessionsInWeek(iso).length;
    const stats = getWorkoutStats();
    streak = stats.streak || 0;
    total = stats.totalSessions || 0;
    const l = getLastSession();
    if (l) last = { date: l.date, focus: l.focus };
  } catch {
    /* пустой дневник — показываем нули */
  }
  const lastLabel = last ? `${last.focus || 'Тренировка'}` : '—';
  return (
    <div className="training-hero-stats" aria-label="Статистика тренировок">
      <div className="training-hero-stat">
        <span className="training-hero-stat-v">{week}</span>
        <span className="training-hero-stat-l">на неделе</span>
      </div>
      <div className="training-hero-stat">
        <span className="training-hero-stat-v">{streak}</span>
        <span className="training-hero-stat-l">стрик, дн</span>
      </div>
      <div className="training-hero-stat training-hero-stat--wide">
        <span className="training-hero-stat-v">{total}</span>
        <span className="training-hero-stat-l">всего · {lastLabel}</span>
      </div>
    </div>
  );
};

/**
 * BB-G-02 + BB-G-08: цели deep-link из ББ-диагностики (`training-open-tab`).
 * Только белый список — иначе любое событие из консоли/расширения открывало бы
 * произвольную вкладку тренировочного блока.
 *
 * Сам список живёт в `bb-diag-next-actions.engine` рядом с правилами «что делать
 * дальше»: иначе движок молча советовал бы экран, которого шелл не знает (два
 * списка разъехались бы при первой же правке). Здесь — только импорт.
 */

/**
 * Экран «Тренинг». Внутри — единая Suspense-граница (см. return): тяжёлые
 * разделы (ББ-авто, ПЛ, кардио, арм, бой, стронг, диагностики и редакторы
 * программ) грузятся отдельными чанками по требованию, а не все сразу при
 * первом открытии вкладки.
 */
export const TrainingScreen: React.FC<{
  initialSubTab?: string;
  /**
   * Сообщает родителю, что глобальный FAB «＋» здесь лишний: на хабе проведения
   * и в конструкторах он перекрывал кнопки карточек (замерено на APK 412 dp).
   */
  onFabHiddenChange?: (hidden: boolean) => void;
}> = ({ initialSubTab, onFabHiddenChange }) => {
  const linked = useDataLink();
  const readiness = linked.readiness;
  const labAnalysis = linked.labAnalysis;
  const diary = useMemo(() => new StrengthDiary(), []);
  // 5-зонная навигация. Зона 'planner' использует сегментированный переключатель
  // (ПЛ-авто / ББ-авто / Ручной сбор) вместо отдельных вкладок-дублей.
  const [planningTrack, setPlanningTrackState] = useState<PlanningTrack>(getPlanningTrack());
  const [tab, setTab] = useState<TrainingTab>('runtime');
  // Контекст Объём-хаба: 'bb' только при deep-link из ББ-хаба (личная MEV-калибровка).
  // Обычный вход/уход с вкладки сбрасывает его — глобальный хаб остаётся популяционным.
  const [volumeHubDivision, setVolumeHubDivision] = useState<TrainingOpenTabDivision | undefined>(undefined);
  // «Готовность» на вкладке проведения свёрнута: карточка на пол-экрана
  // отодвигала большую кнопку старта ниже первого экрана.
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [page, setPage] = useState<TrainingPage>('hero');
  // Свежая страница для обработчиков с пустыми зависимостями (storage-события
  // из других окон): им нужно знать, открыто ли сейчас окно конструктора.
  const pageRef = useRef<TrainingPage>('hero');
  pageRef.current = page;
  /**
   * Прячем глобальный FAB «＋» вне hero: внутри модуля тренировок он висел над
   * контентом и на APK закрывал кнопки карточек (импорт/бэкап, строки упражнений).
   * Возвращаем при уходе с экрана — в том числе при размонтировании.
   */
  useEffect(() => {
    const hidden = page !== 'hero';
    onFabHiddenChange?.(hidden);
    return () => onFabHiddenChange?.(false);
  }, [page, onFabHiddenChange]);
  const [zone, setZone] = useState<TrainingZone | null>(null);
  const switchPlanningTrack = (t: PlanningTrack | PlannerMode) => {
    setPlanningTrack(t as PlanningTrack);
    setPlanningTrackState(t as PlanningTrack);
    setZone('planner');
    setPage('constructor');
  };
  // 3-уровневая иерархия: hero → planning → constructor (каждый в новом окне)
  const openPlanning = useCallback(() => {
    setZone('planner');
    setPage('planning');
  }, []);
  const openConstructor = useCallback((t: PlanningTrack | PlannerMode) => {
    setPlanningTrack(t as PlanningTrack);
    setPlanningTrackState(t as PlanningTrack);
    setZone('planner');
    setPage('constructor');
  }, []);
  /** Вход в конструктор единоборств из карточки хаба (стабильная ссылка для memo). */
  const openCombatPlanner = useCallback(() => openConstructor('combat'), [openConstructor]);
  /** Вход в кардио-цикл из карточки хаба. */
  const openCardioPlanner = useCallback(() => openConstructor('cardio'), [openConstructor]);
  // Пока пользователь выбирает трек (ПЛ/ББ/…), прогреваем чанки авто-конструкторов:
  // они по 0.6 МБ и раньше грузились уже по нажатию «ББ-авто» (≈0.9 с на 4× CPU).
  useEffect(() => {
    if (page !== 'planning') return;
    const t = setTimeout(() => {
      void loadPlannerPl();
      void loadPlannerBb();
    }, 120);
    return () => clearTimeout(t);
  }, [page]);
  // Переход в зону «Планировщик» → режим «Ручной сбор» (внешние ссылки setTab('constructor'))
  const goPlannerManual = useCallback(() => {
    openConstructor('manual');
  }, [openConstructor]);
  // Внешнее переключение режима планировщика (напр., из CardioLinkCard «Открыть кардио-конструктор»)
  useEffect(() => {
    const h = (e: Event) => {
      const track = (e as CustomEvent).detail as PlanningTrack | string | undefined;
      if (
        (track as string) === 'pl' ||
        (track as string) === 'bb' ||
        (track as string) === 'manual' ||
        (track as string) === 'cardio' ||
        (track as string) === 'strength' ||
        (track as string) === 'combat' ||
        (track as string) === 'arm'
      )
        switchPlanningTrack(track as any);
    };
    window.addEventListener('planning-track-open', h);
    return () => window.removeEventListener('planning-track-open', h);
  }, []);
  // Универсальный переход на вкладку с автоматическим выбором её зоны
  const goTab = useCallback((t: TrainingTab, opts?: { division?: TrainingOpenTabDivision }) => {
    setVolumeHubDivision(t === 'volume_hub' ? opts?.division : undefined);
    setZone(zoneForTab(t));
    setTab(t);
    setPage('tabs');
  }, []);
  /**
   * Переход в таймеры по кнопке внутри `ExecutionZone`. Стабильная ссылка
   * нужна, чтобы `React.memo` зоны выполнения не сбрасывался на каждый рендер
   * TrainingScreen (иначе зона перерисовывается вместе с плеером).
   */
  const goToTimers = useCallback(() => {
    setTab('timers');
  }, []);
  // Двусторонняя связка с ББ-авто: кнопка «🎯 ББ-диагностика» в BbAutoConstructor
  // открывает таб диагностики (обратный путь к planning-track-open из хаба).
  useEffect(() => {
    const h = (e: Event) => {
      const parsed = parseTrainingOpenTabDetail((e as CustomEvent).detail);
      const t = parsed.tab;
      if (!t) return;
      // BB-хаб → Объём-хаб: объектный detail `{ tab: 'volume_hub', division: 'bb' }`
      // открывает хаб с контекстом BB (личная MEV-калибровка); строка `'volume_hub'`
      // по-прежнему открывает глобальный популяционный хаб.
      if (t === 'volume_hub') {
        goTab(t as TrainingTab, parsed.division ? { division: parsed.division } : undefined);
        return;
      }
      // Deep-link из homescreen-виджета «Тренировка»: сразу вкладка проведения.
      if (t === 'runtime' || t === 'timers') goTab(t as TrainingTab);
      else if (t === 'programs' || t === 'library') goTab(t as TrainingTab);
      else if (t === 'bb_diagnostics_hub' || t === 'bb_diagnostics') goTab('bb_diagnostics_hub' as TrainingTab);
      // BB-G-02: deep-links из ББ-диагностики в профильные экраны (объём, орто,
      // VBT/анализ силы, дневник). Только белый список — иначе событие из
      // localStorage-мусора могло открыть любую «вкладку».
      else if (BB_DIAG_DEEP_LINKS.has(String(t))) goTab(t as TrainingTab);
      // TA/Strong planner: переходы из конструктора ТА/стронга в профильные хабы (белый список).
      else if (t === 'wl_diagnostics_hub' || t === 'wl_diagnostics') goTab('wl_diagnostics_hub' as TrainingTab);
      else if (t === 'strongman_diagnostics_hub') goTab('strongman_diagnostics_hub' as TrainingTab);
      else if (t === 'video_lab_hub' || t === 'video_lab') goTab('video_lab_hub' as TrainingTab);
      else if (t === 'biomechanics_lab' || t === 'biomechanics') goTab('biomechanics_lab' as TrainingTab);
      else if (t === 'exercise_lab') goTab('exercise_lab' as TrainingTab);
    };
    window.addEventListener('training-open-tab', h);
    return () => window.removeEventListener('training-open-tab', h);
  }, [goTab]);
  // Контекст дивизиона Объём-хаба не «залипает»: уход с вкладки любым путём
  // (в т.ч. прямым setTab) возвращает глобальный популяционный режим.
  useEffect(() => {
    if (tab !== 'volume_hub') setVolumeHubDivision(undefined);
  }, [tab]);
  // Выход из окна конструктора в плеер (ББ-авто → «Отправить в выполнение»).
  // Конструктор живёт в fixed-окне page='constructor', поэтому переключить одну
  // вкладку мало — нужен и page='tabs'. Раньше это делалось подделкой
  // storage-события he_training_tab: окно «само» закрывалось задним числом.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail as { tab?: string; openSession?: boolean } | undefined;
      const t = (d?.tab || 'runtime') as TrainingTab;
      if (!(TAB_LABELS as Record<string, string>)[t]) return;
      setVolumeHubDivision(undefined);
      setZone(zoneForTab(t));
      setTab(t);
      setPage('tabs');
      // Новый план с новым якорем `startDate`: перечитываем рантайм сразу,
      // иначе при уже открытой вкладке плеер остаётся на старом плане.
      // Брошенное хранилище (приватный режим/сбой) не должно отменять переход:
      // вкладка/плеер уже переключены, runtime просто остаётся прежним.
      try {
        setPlRuntime(safeParsePlRuntime(localStorage.getItem('he_pl_runtime')));
      } catch {
        setPlRuntime(null);
      }
      // G1: «Выполнить» из плана единоборств открывает плеер сразу на выбранном
      // дне. Без флага (остальные выходы конструктора) экран остаётся списком.
      if (d?.openSession === true) setPlRunOpen(true);
    };
    window.addEventListener('training-exit-constructor', h);
    return () => window.removeEventListener('training-exit-constructor', h);
  }, []);
  // маршрутизация «Применить» для интеллектуальных тренировок (source = intellectual)
  useEffect(() => {
    if (zone === 'calculators') {
      try {
        const sel =
          JSON.parse(localStorage.getItem('he_pl_session') || '{}')?.selectedCycleId ||
          JSON.parse(localStorage.getItem('he_bb_session') || '{}')?.selectedCycleId ||
          '';
        setPlannerSource('intellectual', sel || undefined);
      } catch {
        setPlannerSource('intellectual');
      }
    } else if (zone === 'planner') {
      const tr = planningTrack as string;
      if (tr === 'pl') setPlannerSource('pl-auto');
      else if (tr === 'bb') setPlannerSource('bb-auto');
      else if (tr === 'manual') setPlannerSource('manual');
      else if (tr === 'arm') setPlannerSource('arm-auto');
    }
  }, [zone, planningTrack]);
  // приём «Применить» из интеллектуальных — к действующему выбранному циклу
  useEffect(() => {
    const unsub = subscribePlannerApply((payload) => {
      if (!payload || (payload as any).source !== 'intellectual') return;
      const targetId = (payload as any).targetCycleId as string | undefined;
      if (!targetId) return;
      const c = getCycleById(targetId);
      if (!c) return;
      const isBB = normalizeCycleDirection(c.meta.direction) === 'bodybuilding';
      // для ПЛ — обновляем weakPoints/тренировочный профиль, для ББ — аналогично
      if (payload.kind === 'weakpoints' && Array.isArray((payload.data as any).groups)) {
        const groups = (payload.data as any).groups as string[];
        try {
          const prof = loadTrainingProfile();
          saveTrainingProfile({ ...prof, weakPoints: groups });
          // также обновляем he_pl_session для ПЛ-авто, чтобы при следующем построении подхватилось
          if (!isBB) {
            const raw = JSON.parse(localStorage.getItem('he_pl_session') || '{}');
            localStorage.setItem('he_pl_session', JSON.stringify({ ...raw, plWeakPoints: payload.data }));
          }
        } catch {}
      } else if (payload.kind === 'pm' && payload.data) {
        const d: any = payload.data;
        try {
          const prof = loadTrainingProfile();
          const patch: any = {};
          if (d.lift === 'squat' && typeof d.value === 'number') patch.pmSquat = d.value;
          else if (d.lift === 'bench' && typeof d.value === 'number') patch.pmBench = d.value;
          else if (d.lift === 'dead' && typeof d.value === 'number') patch.pmDead = d.value;
          if (typeof d.squat === 'number') patch.pmSquat = d.squat;
          if (typeof d.bench === 'number') patch.pmBench = d.bench;
          if (typeof d.dead === 'number') patch.pmDead = d.dead;
          if (Object.keys(patch).length) saveTrainingProfile({ ...prof, ...patch });
        } catch {}
      }
    });
    return () => unsub();
  }, []);

  // Plan state — pre-fill from readiness and labAnalysis
  const [goal, setGoal] = useState('bulk');
  const [level, setLevel] = useState('intermediate');
  const [daysPerWeek, setDaysPerWeek] = useState(4);
  const [splitType, setSplitType] = useState('auto');
  const [splitCandidates, setSplitCandidates] = useState<SplitCandidate[]>([]);
  const [showSplitPicker, setShowSplitPicker] = useState(false);
  const [cycleType, setCycleType] = useState('auto');
  const [periodizationType, setPeriodizationType] = useState<'auto' | 'linear' | 'undulating' | 'block' | 'conjugate'>(
    'auto',
  );
  const [mesoLength, setMesoLength] = useState(12);
  const [recovery, setRecovery] = useState(Math.round((readiness?.recovery ?? 70) / 10));
  const [fatigue, setFatigue] = useState(Math.round((readiness?.fatigue ?? 30) / 10));
  const [weakPoints, setWeakPoints] = useState<string[]>([]);
  const [myCycleMsg, setMyCycleMsg] = useState('');
  const [cyclesError, setCyclesError] = useState<string | null>(null);
  const [bodyWeight, setBodyWeight] = useState(80);
  const [sleepHours, setSleepHours] = useState(linked.profile?.settings?.baselineSleepHours ?? 7);
  const [stressLevel, setStressLevel] = useState(linked.profile?.settings?.baselineStressLevel ?? 5);
  const [tprofile, updateTProfile] = useTrainingProfile();
  // Синхронизируем локальные состояния из единого профиля (профиль — мастер для конструктора)
  useEffect(() => {
    setGoal(tprofile.goal);
    setLevel(tprofile.level);
    setDaysPerWeek(tprofile.daysPerWeek);
    setRecovery(tprofile.recovery);
    setFatigue(tprofile.fatigue);
    setWeakPoints(tprofile.weakPoints);
    setBodyWeight(tprofile.bodyWeight);
    setSleepHours(tprofile.sleepHours);
    setStressLevel(tprofile.stressLevel);
  }, [tprofile]);
  const [customExercises, setCustomExercises] = useState<{ name: string; sets: number; reps: number; rir: number }[]>(
    () => {
      try {
        const raw = JSON.parse(localStorage.getItem('myTrainingExercises') || '[]');
        if (!Array.isArray(raw)) return [];
        return raw
          .filter((x) => x && typeof x === 'object')
          .map((x: any) => ({
            name: typeof x.name === 'string' ? x.name.trim() : '',
            sets: Number(x.sets),
            reps: Number(x.reps),
            rir: x.rir === undefined || x.rir === null ? 2 : Number(x.rir),
          }))
          .filter(
            (x) =>
              x.name &&
              Number.isInteger(x.sets) &&
              x.sets >= 1 &&
              x.sets <= 20 &&
              Number.isInteger(x.reps) &&
              x.reps >= 1 &&
              x.reps <= 100 &&
              Number.isFinite(x.rir) &&
              x.rir >= 0 &&
              x.rir <= 10,
          );
      } catch {
        return [];
      }
    },
  );
  const [trainingOutput, setTrainingOutput] = useState<TrainingOutput | null>(null);
  const [macrocycle, setMacrocycle] = useState<MacrocyclePlan | null>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_macro_session') || 'null');
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('he_macro_session', JSON.stringify(macrocycle));
    } catch {}
  }, [macrocycle]);
  const [trainingReportGenerated, setTrainingReportGenerated] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('he_training_report_current')) setTrainingReportGenerated(true);
    } catch {}
  }, []);
  const [trainingArchive, setTrainingArchive] = useState<any[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('he_training_reports') || '[]');
    } catch {
      return [];
    }
  });
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [currentMicrocycle, setCurrentMicrocycle] = useState<Microcycle | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<string | null>(null);
  const [expandedMeso, setExpandedMeso] = useState<number | null>(null);
  // Этап U: методики — по одной из каждой категории (было: одна строка total)
  const [appliedMethods, setAppliedMethods] = useState<Record<string, string>>({});
  const appliedMethod = Object.values(appliedMethods)[0] || null; // бэкворд-совместимость

  // Exercise DB state

  // Calculator state — legacy 1RM/PL removed (канон в StrengthAnalysisHub), metabolic сеты ниже сохранены
  // calcWeight/calcReps/calcRPE/calc1RM/calcPercent и plSquat/plBench/plDeadlift/plWeight/plSex удалены (P1-8)
  const [bmiWeight, setBmiWeight] = useState(70);
  const [bmiHeight, setBmiHeight] = useState(175);
  const [bmiResult, setBmiResult] = useState<number | null>(null);
  const [bmrWeight, setBmrWeight] = useState(70);
  const [bmrHeight, setBmrHeight] = useState(175);
  const [bmrAge, setBmrAge] = useState(25);
  const [bmrSex, setBmrSex] = useState<'male' | 'female'>('male');
  const [bmrResult, setBmrResult] = useState<number | null>(null);
  const [bmrKmWeight, setBmrKmWeight] = useState(70);
  const [bmrKmBodyFat, setBmrKmBodyFat] = useState(15);
  const [bmrKmResult, setBmrKmResult] = useState<number | null>(null);
  const [tdeeBmr, setTdeeBmr] = useState(1700);
  const [tdeePal, setTdeePal] = useState(1.55);
  const [tdeeResult, setTdeeResult] = useState<number | null>(null);
  const [gripKg, setGripKg] = useState(45);
  const [gripSex, setGripSex] = useState<'male' | 'female'>('male');
  const [gripAge, setGripAge] = useState(30);
  const [gripResult, setGripResult] = useState<{ percentile: number; level: string } | null>(null);
  const [hrvValue, setHrvValue] = useState(50);
  const [stressResult, setStressResult] = useState<{ stress: number; level: string } | null>(null);

  // Exercise Calculator state
  const [exCalcGroup, setExCalcGroup] = useState('');
  const [exCalcType, setExCalcType] = useState('');
  const [exCalcEquip, setExCalcEquip] = useState('');

  // (manualResult state removed — now uses ProgramManagerPanel + CalcQualityTab reads UserProgram from localStorage)

  // Diary state
  const [diaryStats, setDiaryStats] = useState<StrengthStats[]>([]);
  const [diaryProgress, setDiaryProgress] = useState<WeeklyProgress[]>([]);
  const [logExercise, setLogExercise] = useState('');
  const [logWeight, setLogWeight] = useState(80);
  const [logReps, setLogReps] = useState(8);
  const [logRIR, setLogRIR] = useState(2);
  const [historyWorkouts, setHistoryWorkouts] = useState<WorkoutLog[]>([]);
  const [historyExpanded, setHistoryExpanded] = useState<string | null>(null);

  /** Живые входы «Мастера движений» (вкладка Диагностика → коррекция мезоцикла).
   *  Раньше в хаб уходили константы (missedSessions=0, currentVolume=18, currentRir=2),
   *  а ACWR/монотонность не передавались вовсе — коррекция считалась «из воздуха».
   *  Сам расчёт — computeHubDiagnostics (чистая функция, покрыта тестом). */
  const hubDiagnostics = useMemo(
    () => computeHubDiagnostics(historyWorkouts, Number(tprofile?.daysPerWeek ?? 0) || 0),
    [historyWorkouts, tprofile?.daysPerWeek],
  );

  // Runtime (live workout) state
  // Индекс дня в списке ТРЕНИРОВОЧНЫХ дней микроцикла (не день недели): дефолт 1
  // молча открывал второй тренировочный день, хотя первый тоже тренировочный.
  // Унаследованный дефолт `he_runtime_day = 1` (прежняя версия писала 1 при
  // первом рендере) снимается один раз в `readRuntimeDay`: иначе новый дефолт
  // 0 не менял существующие установки и человек видел второй день плана.
  const [runtimeDay, setRuntimeDay] = useState<number>(() => readRuntimeDay());
  useEffect(() => {
    writeRuntimeDay(runtimeDay);
  }, [runtimeDay]);
  const [runtimeExIdx, setRuntimeExIdx] = useState(0);
  const [runtimeStarted, setRuntimeStarted] = useState(false);
  const safeParsePlRuntime = (
    raw: string | null,
  ): { days: PlayerDay[]; focus: string; week: number; track: string; startDate?: string } | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        Array.isArray(parsed.days) &&
        parsed.days.length > 0
      ) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  };
  const [plRuntime, setPlRuntime] = useState<{
    days: PlayerDay[];
    focus: string;
    week: number;
    track: string;
    startDate?: string;
  } | null>(() => safeParsePlRuntime(localStorage.getItem('he_pl_runtime')));
  const [plRunOpen, setPlRunOpen] = useState(false);
  useEffect(() => {
    if (tab === 'runtime') {
      setPlRuntime(safeParsePlRuntime(localStorage.getItem('he_pl_runtime')));
    }
  }, [tab]);
  // План перезаписали: событие своего окна (продюсеры плана зовут
  // notifyPlRuntimeSaved) или `storage` из другой вкладки. Без этого плеер
  // держал старый план до перемонтирования экрана.
  useEffect(() => onPlRuntimeSaved(() => setPlRuntime(safeParsePlRuntime(localStorage.getItem('he_pl_runtime')))), []);
  /* Авто-переход недель опубликованного ручного плана: при входе на экран,
     при возврате в приложение и раз в час. `he_pl_runtime` хранит одну неделю,
     поэтому вторая неделя сама не появлялась (plan-auto-advance.ts). */
  useEffect(() => {
    const sync = () => {
      try {
        syncPlanWeek();
      } catch {
        /* авто-переход — удобство; сбой не должен ломать экран */
      }
    };
    sync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(sync, 60 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, []);
  /* Виджеты проведения (пульт/карточка дня/BIG) и дневник стартуют через
     событие he-workout-open. ExecutionZone ловит его только когда смонтирован,
     поэтому экран тренировок тоже слушает: кнопка старта работает из любого места. */
  useEffect(() => {
    const onOpen = () => {
      setZone('training');
      setPage('tabs');
      setTab('runtime');
      // ExecutionZone в этот момент ещё не смонтирован (мы только переключаем
      // зону), поэтому его собственный слушатель событие уже не увидит.
      // Открываем проведение здесь: если есть план ПЛ/ББ — его карточку,
      // иначе выбор дня. Раньше виджет приводил на свёрнутую карточку.
      let hasPl = false;
      try {
        const raw = localStorage.getItem('he_pl_runtime');
        const parsed = raw ? JSON.parse(raw) : null;
        hasPl = !!parsed && Array.isArray(parsed.days) && parsed.days.length > 0;
      } catch {
        hasPl = false;
      }
      if (hasPl) setPlRunOpen(true);
      else setRuntimeStarted(true);
    };
    window.addEventListener('he-workout-open', onOpen);
    // Плеер завершил сессию («Готово» в «Итоге») — возвращаемся к списку зоны.
    const onClose = () => {
      setRuntimeStarted(false);
      setPlRunOpen(false);
    };
    window.addEventListener('he-workout-close', onClose);
    return () => {
      window.removeEventListener('he-workout-open', onOpen);
      window.removeEventListener('he-workout-close', onClose);
    };
  }, []);
  // Запись готовности — дросселировано, не дёргаем localStorage на каждый микро-ререндер (без урезания данных)
  const lastReadinessRef = React.useRef<{ r: number; f: number } | null>(null);
  useEffect(() => {
    if (!linked.readiness) return;
    const r = Math.round(linked.readiness.recovery ?? 70);
    const f = Math.round(linked.readiness.fatigue ?? 30);
    const prev = lastReadinessRef.current;
    if (prev && prev.r === r && prev.f === f) return;
    lastReadinessRef.current = { r, f };
    // Откладываем на idle чтобы не блочить переключение вкладок
    const cb = () => appendReadinessToday(r, f);
    if (typeof (window as any).requestIdleCallback === 'function')
      (window as any).requestIdleCallback(cb, { timeout: 2000 });
    else setTimeout(cb, 0);
  }, [linked.readiness]);
  // Open diary tab directly when navigated from Profile → diaries → Тренировки
  useEffect(() => {
    try {
      if (localStorage.getItem('he_nav_training_diary') === '1') {
        localStorage.removeItem('he_nav_training_diary');
        setZone('diary');
        setPage('tabs');
        setTab('diary');
      }
    } catch {}
  }, []);
  useEffect(() => {
    const diaryTabs = new Set<TrainingTab>([
      'diary',
      'history',
      'analytics',
      'progress',
      'calendar',
      'checkin',
      'mmc_tracking',
      'mindset',
      'mobility',
      'warmup',
      'cooldown',
      'reports',
    ]);
    if (initialSubTab === 'results') {
      // Deep-link из виджетов W2/W3/W4: «Итоги» дневника (DiarySummaryHub).
      setZone('diary');
      setPage('tabs');
      setTab('reports');
    } else if (initialSubTab === 'reports') {
      setZone('diary');
      setPage('tabs');
      setTab('reports');
    } else if (initialSubTab === 'analytics') {
      setZone('diary');
      setPage('tabs');
      setTab('analytics');
    } else if (initialSubTab && initialSubTab.startsWith('pl-plan:')) {
      // Deep-link из «Поделиться в ТГ»: открыть ПЛ-авто (маркер цикла читает SRCBBScreen).
      switchPlanningTrack('pl');
    } else if (initialSubTab && diaryTabs.has(initialSubTab as TrainingTab)) {
      setZone('diary');
      setPage('tabs');
      setTab(initialSubTab as TrainingTab);
    } else if (initialSubTab === 'mytraining') {
      // «Мои тренировки» — раздел зоны «Библиотека» (не дневника).
      setZone('library');
      setPage('tabs');
      setTab('mytraining');
    } else if (initialSubTab === 'volume_hub') {
      // Deep-link на Объём-хаб без контекста — глобальный популяционный режим.
      setVolumeHubDivision(undefined);
      setZone('calculators');
      setPage('tabs');
      setTab('volume_hub');
    } else if (initialSubTab === 'runtime' || initialSubTab === 'timers') {
      setZone('training');
      setPage('tabs');
      setTab(initialSubTab);
      // Виджет/живое уведомление: one-shot флаг открывает проведение сразу,
      // не теряясь между remount'ом и событием training-open-tab.
      if (initialSubTab === 'runtime') {
        let openOnce = false;
        try {
          openOnce = sessionStorage.getItem('he:open-workout-once') === '1';
          if (openOnce) sessionStorage.removeItem('he:open-workout-once');
        } catch {
          /* приватный режим */
        }
        if (openOnce) {
          let hasPl = false;
          try {
            const raw = localStorage.getItem('he_pl_runtime');
            const parsed = raw ? JSON.parse(raw) : null;
            hasPl = !!parsed && Array.isArray(parsed.days) && parsed.days.length > 0;
          } catch {
            hasPl = false;
          }
          if (hasPl) setPlRunOpen(true);
          else setRuntimeStarted(true);
        }
      }
    }
  }, [initialSubTab]);

  const generatePlan = useCallback(
    (overrideSplitType?: string) => {
      try {
        // U6: детерминированная генерация — без Math.random-jitter (циклы воспроизводимы при тех же параметрах).
        // recovery/fatigue берём как есть; nutrition — стабильное значение (8/10, питание учитывается отдельно).
        const input: TrainingInput = {
          goal,
          level,
          daysPerWeek,
          recovery: Math.max(0, Math.min(100, recovery)),
          fatigue: Math.max(0, Math.min(100, fatigue)),
          nutrition: 8,
          weakPoints,
          sessionDuration: 60,
          exercises: [],
          splitType: overrideSplitType || splitType,
          periodizationType,
          cycleType,
        };
        const output = calcTraining(input);
        setTrainingOutput(output);

        const macroInput: MacrocycleInput = {
          goal: goal as MacrocycleInput['goal'],
          level: level as MacrocycleInput['level'],
          daysPerWeek,
          readinessScore: recovery / 10,
          isOnCourse: level === 'enhanced',
          weakPoints,
          injuries: [],
          experience: level as MacrocycleInput['experience'],
          currentWeek: 1,
          periodizationType,
          cycleType,
        };
        const macro = periodizationType === 'block' ? generateBlockPlan(macroInput) : generateMacrocycle(macroInput);
        setMacrocycle(macro);
        setSelectedWeek(1);
        setCurrentMicrocycle(getCurrentWeekPlan(macro, 1));
        setCyclesError(null);
      } catch (e) {
        setCyclesError('Ошибка генерации: ' + String(e));
      }
    },
    [goal, level, daysPerWeek, recovery, fatigue, weakPoints, splitType, periodizationType, cycleType],
  );
  // Мост макроцикл -> выполнение (единый поток через SessionPlayer)

  // Auto-regenerate when days/sparse
  /**
   * Стабильная ссылка: `SessionPlayer` обёрнут в `React.memo`, а `onSaved`
   * приходит из этого колбэка. Пока функция создавалась на каждый рендер,
   * мемо плеера не работало и переключение дня перерисовывало всё его дерево.
   */
  const loadDiaryStats = useCallback(async () => {
    try {
      const progress = await diary.getWeeklyProgress();
      setDiaryProgress(progress);
      const compoundIds = EXERCISE_CATALOG.filter((e) => e.type === 'compound')
        .slice(0, 10)
        .map((e) => e.id);
      const stats: StrengthStats[] = [];
      for (const id of compoundIds) {
        const s = await diary.getExerciseStats(id);
        if (s) stats.push(s);
      }
      setDiaryStats(stats);
      const wLogs = await diary.getWorkoutLogs();
      setHistoryWorkouts([...wLogs].reverse());
    } catch {}
  }, [diary]);

  // Применение композиции методик к плану (одна из каждой категории)
  const applyMethodComposition = () => {
    const pm = appliedMethods['periodization'];
    if (pm) {
      const n = pm.toLowerCase();
      const pt = n.includes('linear')
        ? 'linear'
        : n.includes('undulating') || n.includes('dup')
          ? 'undulating'
          : n.includes('block')
            ? 'block'
            : n.includes('conjugate') || n.includes('westside')
              ? 'conjugate'
              : null;
      if (pt) setPeriodizationType(pt);
    }
    setTimeout(() => generatePlan(), 120);
  };
  useEffect(() => {
    if (Object.keys(appliedMethods).length > 0) {
      const tm = setTimeout(() => generatePlan(), 150);
      return () => clearTimeout(tm);
    }
  }, [appliedMethods]);

  const prevDays = useRef(daysPerWeek);
  useEffect(() => {
    loadDiaryStats();
  }, []);
  useEffect(() => {
    if (prevDays.current !== daysPerWeek) {
      prevDays.current = daysPerWeek;
      generatePlan();
    }
  }, [daysPerWeek]);
  useEffect(() => {
    try {
      localStorage.setItem('myTrainingExercises', JSON.stringify(customExercises));
    } catch {
      /* квота/приватный режим: список остаётся в памяти */
    }
  }, [customExercises]);

  // Sync tab/planningTrack with 'storage' events (cross-tab + child-tab navigation via localStorage).
  // Аудит навигации 2026-11 (P2): событие может прийти из ДРУГОГО окна/вкладки.
  // Синтетические события этого документа (`new StorageEvent(...)` + dispatchEvent)
  // имеют isTrusted === false — это осознанная навигация по клику, их отрабатываем
  // как раньше. Настоящее кросс-оконное событие — чужое действие: оно не должно
  // выдёргивать пользователя из открытого конструктора (окно «само перескакивало»).
  // Выбранный трек/вкладка всё равно остаются в localStorage и применятся при
  // следующем монтировании экрана (getPlanningTrack).
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (!shouldNavigateOnStorageEvent({ isTrusted: e.isTrusted, page: pageRef.current })) return;
      if (e.key === 'he_training_planning_track') {
        const val = localStorage.getItem('he_training_planning_track');
        const allowed: PlanningTrack[] = ['pl', 'bb', 'manual', 'cardio', 'strength', 'combat', 'arm'];
        const parsed = (allowed as string[]).includes(val || '') ? (val as PlanningTrack) : 'pl';
        setPlanningTrack(parsed);
        setPlanningTrackState(parsed);
        setZone('planner');
        setPage('constructor');
      }
      if (e.key === 'he_training_tab') {
        const val = localStorage.getItem('he_training_tab') as TrainingTab | null;
        if (val) {
          const z = zoneForTab(val);
          setVolumeHubDivision(undefined);
          setZone(z);
          if (z !== 'planner') setTab(val);
          setPage('tabs');
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Глобальный хендлер внешней навигации (SRCBB → «Качество программы» и др.)
  useEffect(() => {
    const handler = (t: string) => {
      if (t === 'programcalc') {
        setZone('calculators');
        setTab('calc_quality');
        setPage('tabs');
        return;
      }
      const tabId = t as TrainingTab;
      if (TAB_LABELS[tabId] && zoneForTab(tabId) !== 'planner') {
        setVolumeHubDivision(undefined);
        setZone(zoneForTab(tabId));
        setTab(tabId);
        setPage('tabs');
      }
    };
    (window as any).__navigateToTrainingTab = handler;
    return () => {
      delete (window as any).__navigateToTrainingTab;
    };
  }, []);

  // Держим активную вкладку валидной для текущей зоны
  useEffect(() => {
    if (!zone) return;
    if (zone === 'planner') {
      setTab('constructor');
      return;
    }
    if (zone === 'calculators') return; // Не переключаем — дашборд рендерится при tab вне CALC_TABS
    const visible = ZONES[zone].tabs;
    if (!visible.includes(tab)) setTab(visible[0]);
  }, [zone]);

  useEffect(() => {
    if (macrocycle && selectedWeek > 0) {
      setCurrentMicrocycle(getCurrentWeekPlan(macrocycle, selectedWeek));
    }
  }, [macrocycle, selectedWeek]);

  // calcResults legacy removed — теперь канон в StrengthAnalysisHub/estimate1rm.engine (см. P1-8). Оставлено для backward-compat, но не используется.

  const handleLogWorkout = async () => {
    if (!logExercise) return;
    const ex = EXERCISE_CATALOG.find((e) => e.id === logExercise);
    await diary.saveStrengthLog({
      id: `log_${Date.now()}`,
      date: localIsoDate(),
      exerciseId: logExercise,
      exerciseName: ex?.name || logExercise,
      sets: [{ weight: logWeight, reps: logReps, rir: logRIR }],
      totalVolume: logWeight * logReps,
      estimated1RM: logWeight * (1 + logReps / 30),
      isCompound: ex?.type === 'compound',
      weekNumber: selectedWeek,
    });
    // Reload stats
    const compoundIds = EXERCISE_CATALOG.filter((e) => e.type === 'compound')
      .slice(0, 10)
      .map((e) => e.id);
    const stats: StrengthStats[] = [];
    for (const id of compoundIds) {
      const s = await diary.getExerciseStats(id);
      if (s) stats.push(s);
    }
    setDiaryStats(stats);
    // Also save workout log and reload history
    await diary.saveWorkoutLog({
      id: `workout_${Date.now()}`,
      date: localIsoDate(),
      duration: 60,
      exercises: [
        {
          id: `log_${Date.now()}`,
          date: localIsoDate(),
          exerciseId: logExercise,
          exerciseName: ex?.name || logExercise,
          sets: [{ weight: logWeight, reps: logReps, rir: logRIR }],
          totalVolume: logWeight * logReps,
          estimated1RM: Math.round(logWeight * (1 + logReps / 30)),
          isCompound: ex?.type === 'compound',
          weekNumber: selectedWeek,
        },
      ],
      overallRPE: 7,
      recoveryBefore: recovery,
      split: trainingOutput?.splitName || 'custom',
      weekNumber: selectedWeek,
    });
    const wLogs = await diary.getWorkoutLogs();
    setHistoryWorkouts([...wLogs].reverse());
    setLogExercise('');
    setLogWeight(80);
    setLogReps(8);
    setLogRIR(2);
  };

  const getRIRstr = (g: string, l: string, deload: boolean): string => {
    if (deload) return '3-5';
    try {
      const rir = RIR_MATRIX[g]?.[l]?.base ?? 2;
      return `${rir}-${rir + 2}`;
    } catch {
      return '2-3';
    }
  };

  const formatSplitGroups = (output: TrainingOutput) => {
    if (!output.volumePerGroup) return '';
    return Object.entries(output.volumePerGroup)
      .filter(([_, v]) => v > 0)
      .map(([g, v]) => `${GROUP_LABELS[g] || g}: ${v} подх`)
      .join(' • ');
  };

  const calcBMI = () => {
    const hm = bmiHeight / 100;
    setBmiResult(bmiWeight / (hm * hm));
  };

  const calcBMR = () => {
    if (bmrSex === 'male') setBmrResult(10 * bmrWeight + 6.25 * bmrHeight - 5 * bmrAge + 5);
    else setBmrResult(10 * bmrWeight + 6.25 * bmrHeight - 5 * bmrAge - 161);
  };

  const calcBMR_KM = () => {
    const lbm = (bmrKmWeight * (100 - bmrKmBodyFat)) / 100;
    setBmrKmResult(370 + 21.6 * lbm);
  };

  const calcTDEE = () => setTdeeResult(tdeeBmr * tdeePal);

  const calcGrip = () => {
    let ref: number;
    if (gripSex === 'male') ref = 50 - (gripAge - 30) * 0.3;
    else ref = 30 - (gripAge - 30) * 0.2;
    const pct = Math.min(100, Math.max(0, (gripKg / ref) * 100));
    setGripResult({
      percentile: Math.round(pct),
      level: pct >= 80 ? 'Отлично' : pct >= 60 ? 'Хорошо' : pct >= 40 ? 'Средне' : 'Низкий',
    });
  };

  const calcStress = () => {
    const stress = Math.max(0, Math.min(100, 100 - (hrvValue - 20) * 2));
    setStressResult({
      stress: Math.round(stress),
      level: stress >= 70 ? 'Высокий' : stress >= 30 ? 'Средний' : 'Низкий',
    });
  };

  const PAL_OPTIONS = [
    { value: 1.2, label: 'Сидячий (1.2)' },
    { value: 1.375, label: 'Легкий (1.375)' },
    { value: 1.55, label: 'Умеренный (1.55)' },
    { value: 1.725, label: 'Высокий (1.725)' },
    { value: 1.9, label: 'Экстремальный (1.9)' },
  ];

  const bmiCategory = (v: number) =>
    v < 18.5 ? 'Недостаток веса' : v < 25 ? 'Норма' : v < 30 ? 'Избыток' : 'Ожирение';

  return (
    // Граница Suspense — ВНУТРИ экрана, чтобы при подгрузке чанка раздела
    // (React.lazy) не терялось состояние экрана: страница/зона/вкладка живут
    // в самом TrainingScreen, а подменяется только отрисованное дерево.
    <Suspense fallback={<TrainingLazyFallback />}>
      <div
        className="screen training-screen"
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'auto',
          padding: '0 0 calc(var(--nav-height) + env(safe-area-inset-bottom) + 16px) 0',
          WebkitOverflowScrolling: 'touch',
          // Полноэкранные окна (hero/constructor) — position: fixed внутри этого
          // stacking-context (.screen z-index:1). Глобальный баннер «Облако
          // недоступно» (KvErrorBanner) — сосед с z-index:6, поэтому без подъёма
          // контекста он накрывал шапку конструктора (аудит 2026-12: «← К выбору»,
          // «✕» и счётчик шага). 7 > 6 — окно выше баннера; на обычных вкладках
          // (tabs/planning) остаётся CSS-значение 1, регресса нет.
          zIndex: page === 'constructor' || page === 'hero' ? 7 : undefined,
        }}
      >
        {/* ─── HERO PAGE ─── */}
        {page === 'hero' && (
          <div
            className="training-hero"
            style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', flexDirection: 'column' }}
          >
            <HeroImg
              webp="/training-hero.webp"
              src="/training-hero.jpg"
              alt=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center top',
                opacity: 0.5,
              }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(180deg, rgba(9,11,15,0.45) 0%, rgba(9,11,15,0.78) 45%, var(--surface-canvas, #090b0f) 100%)',
              }}
            />
            <div
              className="tp-herobody"
              style={{
                position: 'relative',
                zIndex: 2,
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                padding: '16px 16px calc(var(--nav-height) + env(safe-area-inset-bottom) + 16px)',
              }}
            >
              <h1
                className="training-hero-title tp-herotitle"
                style={{
                  fontSize: 26,
                  fontWeight: 800,
                  color: 'var(--text, #f8fafc)',
                  margin: '0 0 4px',
                  letterSpacing: '-0.02em',
                }}
              >
                Тренировки
              </h1>
              <p
                className="training-hero-sub tp-herosub"
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-dim, rgba(248,250,252,0.68))',
                  margin: '0 0 16px',
                  lineHeight: 1.45,
                }}
              >
                План, дневник, упражнения, калькуляторы и аналитика
              </p>
              {isNativeApp() && <TrainingHeroStats />}
              <div
                className="training-hero-zones native-fade-up"
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                {ZONE_ORDER.map((z, zi) => {
                  const group = ZONES[z];
                  return (
                    <button
                      key={z}
                      onClick={() => {
                        hapticImpact('light');
                        if (z === 'planner') {
                          setZone('planner');
                          setPage('planning');
                        } else {
                          setPage('tabs');
                          setZone(z);
                          if (z === 'calculators') setTab('runtime');
                          else setTab(group.tabs[0]);
                        }
                      }}
                      className="training-hero-zone native-fade-up"
                      data-zone={z}
                      style={{
                        animationDelay: `${zi * 55}ms`,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 12px',
                        minHeight: 68,
                        borderRadius: 14,
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                        background: 'var(--surface-1, #12161d)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        borderLeft: `3px solid ${group.color}`,
                        color: 'var(--text, #f8fafc)',
                        boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
                        transition: 'background-color 0.14s ease, border-color 0.14s ease',
                      }}
                    >
                      <div
                        className="tp-hicon"
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 10,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          background: trainAlpha(group.color, '18'),
                          border: `1px solid ${trainAlpha(group.color, '33')}`,
                          color: group.color,
                        }}
                      >
                        <NativeIcon name={group.icon} size={22} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          className="tp-htitle"
                          style={{
                            fontSize: 14,
                            fontWeight: 800,
                            marginBottom: 2,
                            color: 'var(--text, #f8fafc)',
                            lineHeight: 1.2,
                          }}
                        >
                          {group.title}
                        </div>
                        <div className="tp-hsub" style={{ fontSize: 11.5, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.45 }}>
                          {group.subtitle}
                        </div>
                      </div>
                      <span
                        className="tp-hchev"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 10,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          color: group.color,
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
          </div>
        )}

        {/* ─── PLANNING WINDOW — уровень 2: выбор конструктора — современно, стеклянные карточки ─── */}
        {page === 'planning' && (
          <div
            className="training-planning"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 101,
              display: 'flex',
              flexDirection: 'column',
              background: 'var(--surface-canvas, #090b0f)',
              overflow: 'auto',
            }}
          >
            <div
              className="tp-head"
              style={{
                position: 'relative',
                zIndex: 1,
                flexShrink: 0,
                padding: '10px 96px 10px 12px',
                minHeight: 56,
                background: 'transparent',
                borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <button
                className="tp-back"
                onClick={() => {
                  hapticImpact('light');
                  setPage('hero');
                  setZone(null);
                }}
                style={{
                  padding: '10px 14px',
                  minHeight: 44,
                  borderRadius: 12,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid rgba(255,255,255,0.10)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#fff',
                  whiteSpace: 'nowrap',
                }}
              >
                ← На главную
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  className="tp-title"
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    letterSpacing: -0.2,
                    lineHeight: 1.2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                  }}
                >
                  <span className="tp-title-icon" style={{ display: 'inline-flex', color: TRAIN_ACCENT_VAR }}>
                    <NativeIcon name="layers" size={14} />
                  </span>{' '}
                  Планирование
                </div>
                <div
                  className="tp-sub"
                  style={{
                    fontSize: 11,
                    color: 'var(--text-dim, rgba(248,250,252,0.68))',
                    marginTop: 2,
                    lineHeight: 1.3,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {PLANNER_MODES.length} конструкторов · один клик
                </div>
              </div>
              <span
                className="tp-step"
                data-step="2/3"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--accent, #00e68a)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  borderRadius: 999,
                  padding: '6px 11px',
                  minHeight: 32,
                  display: 'inline-flex',
                  alignItems: 'center',
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                Шаг 2/3
              </span>
            </div>
            <div
              className="tp-body"
              style={{
                padding: '16px 14px calc(var(--nav-height) + env(safe-area-inset-bottom) + 28px)',
                maxWidth: 760,
                width: '100%',
                margin: '0 auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div
                className="tp-hint"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  minHeight: 48,
                  borderRadius: 14,
                  background: 'var(--surface-1, #12161d)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <span
                  className="tp-hint-icon"
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                    border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                    color: 'var(--accent, #00e68a)',
                  }}
                >
                  <NativeIcon name="zap" size={16} />
                </span>
                <div
                  className="tp-hint-text"
                  style={{ fontSize: 12, color: 'var(--text-dim, rgba(248,250,252,0.68))', lineHeight: 1.5, flex: 1 }}
                >
                  Тренировки → <b style={{ color: TRAIN_ACCENT_VAR }}>Планирование</b> → Конструктор ·{' '}
                  {PLANNER_MODES.length} направлений · один клик до сборки
                </div>
                <span
                  className="tp-hint-count"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--text-muted, rgba(248,250,252,0.58))',
                    whiteSpace: 'nowrap',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {PLANNER_MODES.length} шт
                </span>
              </div>
              <div
                className="tp-grid"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}
              >
                {PLANNER_MODES.map((m) => {
                  const ACC: Record<string, string> = {
                    pl: '#a78bfa',
                    bb: TRAIN_ACCENT_VAR,
                    manual: '#3b82f6',
                    cardio: '#ef4444',
                    strength: '#f59e0b',
                    combat: '#ec4899',
                    arm: TRAIN_ACCENT_VAR,
                  };
                  const accent = ACC[m.id] ?? TRAIN_ACCENT_VAR;
                  const active = (planningTrack as string) === (m.id as string);
                  return (
                    <button
                      key={m.id}
                      data-track={m.id}
                      data-active={active ? 'true' : 'false'}
                      onClick={() => {
                        hapticImpact('medium');
                        openConstructor(m.id as any);
                      }}
                      className="tp-card"
                      style={{
                        position: 'relative',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        padding: '16px 14px 14px',
                        minHeight: 120,
                        borderRadius: 14,
                        cursor: 'pointer',
                        textAlign: 'left',
                        overflow: 'hidden',
                        background: active ? 'var(--surface-2, #181d26)' : 'var(--surface-1, #12161d)',
                        border: active
                          ? '1px solid var(--border-strong, rgba(255,255,255,0.16))'
                          : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        borderLeft: `3px solid ${accent}`,
                        boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
                        transition: 'background-color 0.14s ease, border-color 0.14s ease',
                      }}
                    >
                      <div
                        className="tp-topglow"
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          right: 0,
                          height: 2,
                          background: active ? accent : 'transparent',
                        }}
                      />
                      <div
                        className="tp-glow"
                        style={{
                          position: 'absolute',
                          top: -18,
                          right: -18,
                          width: 86,
                          height: 86,
                          borderRadius: 86,
                          background: 'transparent',
                          pointerEvents: 'none',
                        }}
                      />
                      <div
                        className="tp-row"
                        style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative' }}
                      >
                        <div
                          className="tp-icon"
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 14,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            background: trainAlpha(accent, '18'),
                            color: accent,
                            fontWeight: 800,
                            border: `1px solid ${trainAlpha(accent, '33')}`,
                          }}
                        >
                          <NativeIcon name={m.icon} size={22} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            className="tp-ttitle"
                            style={{
                              fontSize: 14,
                              fontWeight: 800,
                              color: 'var(--text, #f8fafc)',
                              lineHeight: 1.2,
                              letterSpacing: -0.15,
                            }}
                          >
                            {m.label}
                          </div>
                          <div
                            className="tp-meta"
                            style={{
                              fontSize: 10,
                              fontWeight: 700,
                              color: 'var(--text-muted, rgba(248,250,252,0.56))',
                              marginTop: 3,
                              letterSpacing: 0.2,
                              textTransform: 'uppercase',
                            }}
                          >
                            {m.id === 'pl'
                              ? 'LMS • ПМ • пик'
                              : m.id === 'bb'
                                ? 'Сплиты • MEV/MRV • PED'
                                : m.id === 'manual'
                                  ? 'Ручной • с нуля • 29 шаблонов'
                                  : m.id === 'cardio'
                                    ? 'Zone2 • HIIT • фазы'
                                    : m.id === 'strength'
                                      ? 'ТА • стронг • лог'
                                      : m.id === 'combat'
                                        ? 'ММА • бокс • хват'
                                        : 'Стол • хваты • сухожильный лимит'}
                          </div>
                        </div>
                        {active && (
                          <span
                            className="tp-badge"
                            style={{
                              fontSize: 10,
                              fontWeight: 900,
                              color: accent,
                              background: trainAlpha(accent, '14'),
                              border: `1px solid ${trainAlpha(accent, '33')}`,
                              borderRadius: 20,
                              padding: '6px 10px',
                              minHeight: 28,
                              display: 'inline-flex',
                              alignItems: 'center',
                              letterSpacing: 0.3,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            выбран
                          </span>
                        )}
                      </div>
                      <div
                        className="tp-desc"
                        style={{
                          fontSize: 12,
                          color: 'var(--text-dim, rgba(248,250,252,0.68))',
                          lineHeight: 1.55,
                          minHeight: 36,
                          position: 'relative',
                        }}
                      >
                        {m.hint}
                      </div>
                      <div
                        className="tp-openrow"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginTop: 2,
                          position: 'relative',
                        }}
                      >
                        <span
                          className="tp-openlabel"
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            color: accent,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          Открыть <span style={{ fontSize: 12 }}>→</span>
                        </span>
                        <span
                          className="tp-chev"
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 12,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: active ? accent : 'var(--surface-2, #181d26)',
                            color: active ? 'var(--accent-contrast, #06281c)' : 'var(--text-dim, rgba(248,250,252,0.68))',
                            border: active ? `1px solid ${accent}` : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            fontSize: 14,
                            fontWeight: 800,
                          }}
                        >
                          →
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div
                className="tp-foot"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  justifyContent: 'center',
                  fontSize: 11,
                  color: 'var(--text-muted, rgba(248,250,252,0.56))',
                  textAlign: 'center',
                  padding: '8px 4px',
                  lineHeight: 1.5,
                }}
              >
                <span
                  className="tp-dot"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 6,
                    background: 'var(--accent, #00e68a)',
                    flexShrink: 0,
                  }}
                />
                Выбранный конструктор запомнится · Назад — «← На главную», вперёд — клик по карточке
                <span
                  className="tp-dot"
                  style={{ width: 6, height: 6, borderRadius: 6, background: 'var(--border-strong, rgba(255,255,255,0.16))', flexShrink: 0 }}
                />
              </div>
            </div>
          </div>
        )}

        {/* ─── CONSTRUCTOR WINDOW — уровень 3: сам конструктор (новое окно, 100% контента) ─── */}
        {page === 'constructor' && (
          <div
            className="training-constructor"
            data-track={planningTrack as string}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 102,
              display: 'flex',
              flexDirection: 'column',
              background: '#0a0a0a',
              overflow: 'hidden',
            }}
          >
            <div
              className="tp-cbar"
              style={{
                flexShrink: 0,
                padding: '8px 10px',
                minHeight: 56,
                background: trainAlpha(TRAIN_ACCENT_VAR, '08'),
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <button
                className="tp-cback"
                onClick={() => {
                  hapticImpact('light');
                  void requestConstructorExit().then((ok) => {
                    if (ok) setPage('planning');
                  });
                }}
                style={{
                  padding: '10px 14px',
                  minHeight: 44,
                  borderRadius: 12,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#fff',
                  whiteSpace: 'nowrap',
                }}
              >
                ← К выбору
              </button>
              <div
                className="tp-ctrack"
                style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}
              >
                <span
                  className="tp-cicon"
                  data-track={planningTrack as string}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    background: trainAlpha(TRAIN_ACCENT_VAR, '12'),
                    border: `1px solid ${trainAlpha(TRAIN_ACCENT_VAR, '22')}`,
                    color: '#fff',
                  }}
                >
                  <NativeIcon name={PLANNER_MODES.find((x) => x.id === planningTrack)?.icon ?? 'layers'} size={18} />
                </span>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span
                    className="tp-ctitle"
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: '#fff',
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {PLANNER_MODES.find((x) => x.id === planningTrack)?.label ?? 'Конструктор'}
                  </span>
                  <span
                    className="tp-csub"
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      color: 'rgba(255,255,255,0.55)',
                      lineHeight: 1.3,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {PLANNER_MODES.find((x) => x.id === planningTrack)?.hint ?? 'Сборка плана'}
                  </span>
                </span>
              </div>
              <span
                className="tp-cstep"
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--accent, #00e68a)',
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                  borderRadius: 999,
                  padding: '6px 11px',
                  minHeight: 32,
                  display: 'inline-flex',
                  alignItems: 'center',
                  flexShrink: 0,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                3/3
              </span>
              <button
                className="tp-cclose"
                onClick={() => {
                  hapticImpact('light');
                  void requestConstructorExit().then((ok) => {
                    if (ok) {
                      setPage('hero');
                      setZone(null);
                    }
                  });
                }}
                style={{
                  padding: '10px 12px',
                  minHeight: 44,
                  minWidth: 44,
                  borderRadius: 12,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid rgba(255,255,255,0.10)',
                  background: 'transparent',
                  color: 'rgba(255,255,255,0.7)',
                }}
              >
                ✕
              </button>
            </div>
            <div
              className="tp-cbody"
              style={{
                flex: 1,
                overflow: 'auto',
                padding: '12px',
                paddingBottom: 'calc(var(--nav-height) + env(safe-area-inset-bottom) + 16px)',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {(planningTrack as string) === 'pl' && <PlannerPlAuto />}
              {(planningTrack as string) === 'bb' && <PlannerBbAuto />}
              {(planningTrack as string) === 'manual' && <ProgramManagerPanel />}
              {(planningTrack as string) === 'cardio' && <CardioConstructor />}
              {(planningTrack as string) === 'strength' && <StrengthSportConstructor />}
              {(planningTrack as string) === 'combat' && <CombatConstructor />}
              {(planningTrack as string) === 'arm' && <ArmAutoConstructor />}
            </div>
          </div>
        )}

        {/* ─── TAB VIEW HEADER — ультракомпактный ─── */}
        {page === 'tabs' && (
          <div
            className="training-tabs-head tp-tabs-head"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 10px',
              flexShrink: 0,
              borderBottom: '1px solid rgba(255,255,255,0.06)',
              minHeight: 56,
            }}
          >
            <button
              className="tp-tabs-back"
              onClick={() => {
                setPage('hero');
                setZone(null);
              }}
              style={{
                padding: '10px 14px',
                minHeight: 44,
                borderRadius: 12,
                cursor: 'pointer',
                fontSize: 12,
                color: '#fff',
                border: '1px solid rgba(255,255,255,0.10)',
                background: 'rgba(255,255,255,0.06)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              ← На главную
            </button>
            {zone && (
              <span
                className="tp-tabs-zone"
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: ZONES[zone].color,
                  marginLeft: 2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {ZONES[zone].title}
              </span>
            )}
          </div>
        )}

        {page === 'tabs' && (
          <div className="tp-tabs-body" style={{ padding: '0 4px' }}>
            {zone && (
              <h2
                className="tp-tabs-title"
                style={{ margin: '0 0 6px', fontSize: 14, color: ZONES[zone].color, wordBreak: 'break-word' }}
              >
                {ZONES[zone].title}
              </h2>
            )}

            {zone &&
              zone !== 'planner' &&
              zone !== 'diary' &&
              (() => {
                const cats = ZONES[zone].categories;
                if (cats) {
                  return (
                    <div
                      className="tp-tabs-cats"
                      style={{ marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
                    >
                      {cats.map((cat) => (
                        <div
                          key={cat.label}
                          className="training-subnav-card tp-tabs-cat"
                          style={{
                            background: 'rgba(24,24,27,0.42)',
                            border: '1px solid rgba(255,255,255,0.07)',
                            backdropFilter: 'blur(12px)' as any,
                            borderRadius: 14,
                            padding: '10px 12px',
                          }}
                        >
                          <div
                            className="tp-tabs-catlabel"
                            style={{
                              fontSize: 11,
                              fontWeight: 800,
                              color: '#fff',
                              marginBottom: 8,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              letterSpacing: 0.3,
                              textTransform: 'uppercase' as any,
                            }}
                          >
                            <span
                              className="tp-tabs-caticon"
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 9,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,255,255,0.08)',
                                color: '#fff',
                              }}
                            >
                              <NativeIcon name={cat.icon} size={13} />
                            </span>{' '}
                            {cat.label}
                          </div>
                          <div className="training-subnav" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {cat.tabs.map((k) => (
                              <button
                                key={k}
                                onClick={() => {
                                  hapticImpact('light');
                                  goTab(k);
                                }}
                                data-active={tab === k ? 'true' : 'false'}
                                className="tp-tabs-pill"
                                style={{
                                  padding: '10px 14px',
                                  minHeight: 44,
                                  borderRadius: 13,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  background:
                                    tab === k
                                      ? 'linear-gradient(135deg, var(--accent), #00c853)'
                                      : 'rgba(255,255,255,0.04)',
                                  color: tab === k ? '#000' : '#fff',
                                  border: tab === k ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.08)',
                                  cursor: 'pointer',
                                  transition: 'all 0.2s',
                                  whiteSpace: 'normal',
                                  wordBreak: 'break-word',
                                  boxShadow: tab === k ? `0 2px 8px ${trainAlpha(TRAIN_ACCENT_VAR, '25')}` : 'none',
                                }}
                              >
                                {TAB_LABELS[k]}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                }
                return (
                  <div
                    className="training-subnav training-subnav-card tp-tabs-flat"
                    style={{
                      display: 'flex',
                      gap: 8,
                      marginBottom: 10,
                      flexWrap: 'wrap',
                      background: 'rgba(24,24,27,0.42)',
                      border: '1px solid rgba(255,255,255,0.07)',
                      backdropFilter: 'blur(12px)' as any,
                      borderRadius: 14,
                      padding: '10px 12px',
                    }}
                  >
                    {ZONES[zone].tabs.map((k) => (
                      <button
                        key={k}
                        onClick={() => {
                          hapticImpact('light');
                          goTab(k);
                        }}
                        data-active={tab === k ? 'true' : 'false'}
                        className="tp-tabs-pill"
                        style={{
                          padding: '10px 14px',
                          minHeight: 44,
                          borderRadius: 13,
                          fontSize: 12,
                          fontWeight: 700,
                          background:
                            tab === k ? 'linear-gradient(135deg, var(--accent), #00c853)' : 'rgba(255,255,255,0.04)',
                          color: tab === k ? '#000' : '#fff',
                          border: tab === k ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.08)',
                          cursor: 'pointer',
                          transition: 'all 0.2s',
                          whiteSpace: 'normal',
                          wordBreak: 'break-word',
                          boxShadow: tab === k ? `0 2px 8px ${trainAlpha(TRAIN_ACCENT_VAR, '25')}` : 'none',
                        }}
                      >
                        {TAB_LABELS[k]}
                      </button>
                    ))}
                  </div>
                );
              })()}

            {/* Readiness card — only on training tabs, compact for mobile */}
            {readiness && zone === 'training' && (
              <div className="card tp-readiness" style={{ marginBottom: 6, padding: '12px 14px', borderRadius: 16 }}>
                <div
                  className="tp-readiness-head"
                  role="button"
                  tabIndex={0}
                  data-act="readiness-toggle"
                  aria-expanded={readinessOpen}
                  aria-label="Готовность к тренировке: подробности"
                  onClick={() => setReadinessOpen((v) => !v)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setReadinessOpen((v) => !v);
                    }
                  }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: readinessOpen ? 8 : 0,
                    cursor: 'pointer',
                  }}
                >
                  <h4 style={{ margin: 0, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <NativeIcon name="chart" size={13} /> Готовность к тренировке
                  </h4>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className="tp-readiness-val"
                      style={{
                        fontSize: 13,
                        color: readiness.recovery >= 70 ? '#22c55e' : readiness.recovery >= 40 ? '#eab308' : '#ef4444',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {Math.round(readiness.recovery)}%
                    </span>
                    <span style={{ fontSize: 10, opacity: 0.7 }}>{readinessOpen ? '▲' : '▼'}</span>
                  </span>
                </div>
                <div data-pl="readiness-body" style={{ display: readinessOpen ? 'block' : 'none' }}>
                  <div
                    className="tp-readiness-grid"
                    style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
                  >
                    {[
                      {
                        label: 'Восст.',
                        value: readiness.recovery,
                        color: readiness.recovery >= 70 ? '#22c55e' : '#eab308',
                      },
                      {
                        label: 'Питание',
                        value: readiness.nutrition ?? 50,
                        color: (readiness.nutrition ?? 50) >= 70 ? '#22c55e' : '#eab308',
                      },
                      {
                        label: 'Сон',
                        value: readiness.sleep ?? 50,
                        color: (readiness.sleep ?? 50) >= 70 ? '#22c55e' : '#eab308',
                      },
                      {
                        label: 'Поддержка',
                        value: readiness.support ?? 50,
                        color: (readiness.support ?? 50) >= 70 ? '#22c55e' : '#eab308',
                      },
                      {
                        label: 'Усталость',
                        value: 100 - (readiness.fatigue ?? 50),
                        color: (readiness.fatigue ?? 50) < 40 ? '#22c55e' : '#ef4444',
                      },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="tp-readiness-row"
                        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                      >
                        <span style={{ fontSize: 12, color: '#fff', minWidth: 52, whiteSpace: 'normal' }}>
                          {item.label}
                        </span>
                        <div
                          style={{
                            flex: 1,
                            background: 'rgba(255,255,255,0.04)',
                            borderRadius: 4,
                            height: 6,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${Math.min(100, Math.max(0, item.value))}%`,
                              height: '100%',
                              background: item.color,
                              borderRadius: 4,
                            }}
                          />
                        </div>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: item.color,
                            minWidth: 40,
                            textAlign: 'right',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {Math.round(item.value)}%
                        </span>
                      </div>
                    ))}
                  </div>
                  {(() => {
                    const srpe = loadSRPESessions();
                    if (srpe.length < 2) return null;
                    const acwr = acuteChronicRatio(toDailyLoads(srpe));
                    const zoneColor =
                      acwr.ratio > 1.5
                        ? '#ef4444'
                        : acwr.ratio > 1.3
                          ? '#eab308'
                          : acwr.ratio < 0.8
                            ? '#3b82f6'
                            : '#22c55e';
                    const zoneLabel =
                      acwr.ratio > 1.5
                        ? 'опасно'
                        : acwr.ratio > 1.3
                          ? 'осторожно'
                          : acwr.ratio < 0.8
                            ? 'недотрен'
                            : 'оптимум';
                    return (
                      <div
                        className="tp-readiness-acwr"
                        style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}
                      >
                        <span style={{ color: '#fff', minWidth: 52 }}>Нагрузка</span>
                        <div
                          style={{
                            flex: 1,
                            background: 'rgba(255,255,255,0.04)',
                            borderRadius: 4,
                            height: 6,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: Math.min(100, acwr.ratio * 50) + '%',
                              height: '100%',
                              background: zoneColor,
                              borderRadius: 4,
                            }}
                          />
                        </div>
                        <span
                          style={{
                            fontWeight: 800,
                            color: zoneColor,
                            minWidth: 50,
                            textAlign: 'right',
                            fontSize: 12,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          ACWR {acwr.ratio.toFixed(2)} · {zoneLabel}
                        </span>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Training Score Card перенесён в подвкладку Восстановление тренировочного блока */}

            {/* ═══════════ PLAN TAB ═══════════ */}

            {/* ═══════════ ПЛАНИРОВЩИК (зона) — fallback для старых ссылок tabs: ведёт в новые окна ── */}
            {zone === 'planner' && (
              <InfoErrorBoundary label="Планировщик">
                <div
                  className="tp-fallback"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                    padding: '16px',
                    borderRadius: 18,
                    background: trainAlpha(TRAIN_ACCENT_VAR, '06'),
                    border: `1px solid ${trainAlpha(TRAIN_ACCENT_VAR, '18')}`,
                  }}
                >
                  <div
                    className="tp-fallback-title"
                    style={{
                      fontSize: 14,
                      fontWeight: 800,
                      color: TRAIN_ACCENT_VAR,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <NativeIcon name="layers" size={16} /> Планировщик теперь в отдельных окнах
                  </div>
                  <div
                    className="tp-fallback-text"
                    style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', lineHeight: 1.55 }}
                  >
                    Структура: <b style={{ color: '#fff' }}>Тренировки</b> →{' '}
                    <b style={{ color: TRAIN_ACCENT_VAR }}>Планирование</b> (выбор конструктора) →{' '}
                    <b style={{ color: '#fff' }}>Конструктор</b> (контент). Каждый шаг открывается в новом окне, весь
                    контент сохранён без упрощений.
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="tp-fallback-go"
                      onClick={() => {
                        hapticImpact('medium');
                        setPage('planning');
                      }}
                      style={{
                        padding: '10px 14px',
                        minHeight: 48,
                        borderRadius: 14,
                        fontSize: 13,
                        fontWeight: 800,
                        cursor: 'pointer',
                        background: `linear-gradient(135deg, ${TRAIN_ACCENT_VAR}, var(--accent-2, #00c853))`,
                        color: 'var(--accent-contrast, #06281c)',
                        border: 'none',
                      }}
                    >
                      К выбору конструктора →
                    </button>
                    <button
                      className="tp-fallback-open"
                      onClick={() => {
                        hapticImpact('medium');
                        openConstructor(planningTrack);
                      }}
                      style={{
                        padding: '10px 14px',
                        minHeight: 48,
                        borderRadius: 14,
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#fff',
                        border: '1px solid rgba(255,255,255,0.12)',
                      }}
                    >
                      Открыть {PLANNER_MODES.find((m) => m.id === planningTrack)?.label ?? 'конструктор'} →
                    </button>
                  </div>
                </div>
              </InfoErrorBoundary>
            )}

            {/* ═══════════ Тренировка / выполнение (зона) ═══════════ */}
            {zone === 'training' && (tab === 'runtime' || tab === 'timers') && (
              <ExecutionZone
                tab={tab}
                goal={goal}
                level={level}
                recovery={recovery}
                trainingOutput={trainingOutput}
                macrocycle={macrocycle}
                selectedWeek={selectedWeek}
                currentMicrocycle={currentMicrocycle}
                runtimeDay={runtimeDay}
                setRuntimeDay={setRuntimeDay}
                runtimeExIdx={runtimeExIdx}
                setRuntimeExIdx={setRuntimeExIdx}
                runtimeStarted={runtimeStarted}
                setRuntimeStarted={setRuntimeStarted}
                plRuntime={plRuntime}
                plRunOpen={plRunOpen}
                setPlRunOpen={setPlRunOpen}
                diary={diary}
                onRefresh={loadDiaryStats}
                onGoToTimers={goToTimers}
                onOpenPlanner={openCombatPlanner}
                onOpenCardio={openCardioPlanner}
              />
            )}

            {/* ═══════════ Библиотека (зона) ═══════════ */}
            {zone === 'library' &&
              (tab === 'library' ||
                tab === 'programs' ||
                tab === 'mytraining' ||
                tab === 'methods' ||
                tab === 'peaking' ||
                tab === 'calc_taper' ||
                tab === 'exercises') && (
                <LibraryZone
                  tab={tab}
                  linked={linked}
                  trainingOutput={trainingOutput}
                  diaryStats={diaryStats}
                  historyWorkouts={historyWorkouts}
                  goal={goal}
                  level={level}
                  daysPerWeek={daysPerWeek}
                  recovery={recovery}
                  fatigue={fatigue}
                  appliedMethods={appliedMethods}
                  setAppliedMethods={setAppliedMethods}
                  applyMethodComposition={applyMethodComposition}
                  goPlannerManual={goPlannerManual}
                  selectedProgram={selectedProgram}
                  setSelectedProgram={setSelectedProgram}
                  customExercises={customExercises}
                  setCustomExercises={setCustomExercises}
                  mesoLength={mesoLength}
                  onLoadToConstructor={() => goPlannerManual()}
                />
              )}

            {/* ═══════════ CALCULATORS TAB (also serves programcalc) ═══════════ */}

            {/* ═══════════ DIARY AND ANALYTICS TAB (объединённый дневник+аналитика+прогресс+визуализация+отчёты) ═══════════ */}
            {/* ═══════════ Дневник и аналитика (зона) ═══════════ */}
            {zone === 'diary' &&
              (tab === 'diary' ||
                tab === 'history' ||
                tab === 'analytics' ||
                tab === 'analytics_lite' ||
                tab === 'progress' ||
                tab === 'calendar' ||
                tab === 'checkin' ||
                tab === 'mmc_tracking' ||
                tab === 'mindset' ||
                tab === 'mobility' ||
                tab === 'warmup' ||
                tab === 'cooldown' ||
                tab === 'reports' ||
                tab === 'rituals' ||
                tab === 'tools') && (
                <DiaryAnalyticsZone
                  tab={tab}
                  initialDiaryMode={
                    initialSubTab === 'diary' ? 'diary' : initialSubTab === 'results' ? 'results' : undefined
                  }
                  diary={diary}
                  diaryStats={diaryStats}
                  diaryProgress={diaryProgress}
                  historyWorkouts={historyWorkouts}
                  macrocycle={macrocycle}
                  selectedWeek={selectedWeek}
                  level={level}
                  onRefresh={loadDiaryStats}
                  trainingOutput={trainingOutput}
                  goal={goal}
                  daysPerWeek={daysPerWeek}
                  splitType={splitType}
                  periodizationType={periodizationType}
                  mesoLength={mesoLength}
                  tprofile={tprofile}
                  linked={linked}
                  onTabChange={setTab}
                  onGoWorkout={() => {
                    // Старт из дневника — тем же событием, что виджеты: обработчик выше сам
                    // решит, открыть карточку плана ПЛ/ББ или выбор дня. Раньше здесь ставился
                    // только runtimeStarted, и при наличии he_pl_runtime человек попадал на
                    // свёрнутую карточку — «кнопка не работает».
                    try {
                      window.dispatchEvent(new Event('he-workout-open'));
                    } catch {
                      /* ignore */
                    }
                  }}
                />
              )}

            {/* ═══════════ ⚡ ИНТЕЛЛЕКТ ТРЕНИРОВКИ (дашборд вместо пилюль) ═══════════ */}
            {zone === 'calculators' &&
              (() => {
                const CALC_TABS = new Set([
                  'intelligence_hub',
                  'biomechanics_lab',
                  'strength_analysis',
                  'video_lab_hub',
                  'joints_ortho',
                  'quality_hub',
                  'diagnostics_hub',
                  'arm_diagnostics_hub',
                  'arm_lifting_diagnostics',
                  'wl_diagnostics_hub',
                  'strongman_diagnostics_hub',
                  'bb_diagnostics_hub',
                  'periodization_taper_hub',
                  'exercise_lab',
                  'volume_hub',
                  'tempo_hub',
                  'mix_hub',
                  'metabolic_hub',
                ]);
                // Качество и диагностика — РАЗДЕЛЬНО (бывший quality_joint_hub 2-в-1)
                // ВАЖНО (Wave-0 Э0.3): 'load_safety'/'rir_forecast_hub' — НЕ вкладки этой зоны. Это
                // легаси-хабы, поглощённые UnifiedIntelligenceHub (его load/recovery/autoreg/forecast
                // секции считают те же ACWR/readiness/PRI/what-if, но по ЖИВЫМ данным, а не от констант).
                // Раньше их рендер висел тут мёртвым: effectiveTab нормализовался в intelligence_hub,
                // поэтому условия ниже никогда не были истинны, а CALC_TABS объявлял их «доступными».
                // Deep-link алиасы (load_management/rir_calibration/readiness_forecast) → intelligence_hub
                // остаются: это и есть цель консолидации.
                const effectiveTab =
                  tab === 'load_management'
                    ? ('intelligence_hub' as const)
                    : tab === 'rir_calibration' || tab === 'readiness_forecast'
                      ? ('intelligence_hub' as const)
                      : tab === 'tempo'
                        ? ('tempo_hub' as const)
                        : tab === 'tempo_hub'
                          ? ('tempo_hub' as const)
                          : tab === 'intelligence_hub'
                            ? ('intelligence_hub' as const)
                            : tab === 'diagnostics' || tab === 'diagnostics_hub'
                              ? ('diagnostics_hub' as const)
                              : (tab as string) === 'arm_diagnostics' || (tab as string) === 'arm_diagnostics_hub'
                                ? ('arm_diagnostics_hub' as const)
                                : (tab as string) === 'arm_lifting_diagnostics'
                                  ? ('arm_lifting_diagnostics' as const)
                                  : (tab as string) === 'wl_diagnostics' || (tab as string) === 'wl_diagnostics_hub'
                                    ? ('wl_diagnostics_hub' as const)
                                    : (tab as string) === 'strongman_diagnostics' ||
                                        (tab as string) === 'strongman_diagnostics_hub'
                                      ? ('strongman_diagnostics_hub' as const)
                                      : (tab as string) === 'bb_diagnostics' || (tab as string) === 'bb_diagnostics_hub'
                                        ? ('bb_diagnostics_hub' as const)
                                        : (tab as string) === 'video_lab' || (tab as string) === 'video_lab_hub'
                                          ? ('video_lab_hub' as const)
                                          : (tab as string) === 'biomechanics' || (tab as string) === 'biomechanics_lab'
                                            ? ('biomechanics_lab' as const)
                                        : tab === 'calc_quality' || (tab as any) === 'quality_hub'
                                          ? ('quality_hub' as const)
                                          : tab === 'quality_diagnostics' || tab === 'quality_joint_hub'
                                            ? ('quality_hub' as const)
                                            : tab === 'joint_health'
                                              ? ('joints_ortho' as const)
                                              : tab === 'volume' ||
                                                  tab === 'tonnage' ||
                                                  tab === 'calc_plates' ||
                                                  tab === 'calc_mrv'
                                                ? ('volume_hub' as const)
                                                : tab === 'periodization_hub' ||
                                                    tab === 'taper_planner' ||
                                                    tab === 'calc_taper' ||
                                                    tab === 'peaking' ||
                                                    tab === 'split_gen'
                                                  ? ('periodization_taper_hub' as const)
                                                  : tab === 'training_mix_hub' || tab === 'mix_presets'
                                                    ? ('mix_hub' as const)
                                                    : tab === 'calc_1rm' ||
                                                        tab === 'calc_vbt' ||
                                                        tab === 'rel_strength' ||
                                                        tab === 'pl_norms' ||
                                                        tab === 'strength' ||
                                                        tab === 'calc_fatigue'
                                                      ? ('strength_analysis' as const)
                                                      : tab;
                const isCalcTab = CALC_TABS.has(effectiveTab as string);
                if (isCalcTab) {
                  // Показываем конкретный инструмент с кнопкой назад
                  const backBtnStyle: React.CSSProperties = {
                    padding: '8px 14px',
                    minHeight: 44,
                    borderRadius: 10,
                    fontSize: 12,
                    fontWeight: 700,
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: 'rgba(255,255,255,0.04)',
                    color: '#fff',
                    cursor: 'pointer',
                    marginBottom: 8,
                  };
                  return (
                    <>
                      <button
                        type="button"
                        style={backBtnStyle}
                        onClick={() => {
                          hapticImpact('light');
                          setTab('runtime');
                        }}
                      >
                        ← К дашборду
                      </button>
                      {effectiveTab === 'intelligence_hub' && (
                        <InfoErrorBoundary label="Интеллект — единый пульт">
                          <UnifiedIntelligenceHub />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'strength_analysis' && (
                        <InfoErrorBoundary label="Анализ силы">
                          <StrengthAnalysisHub
                            initialMode={
                              tab === 'calc_vbt'
                                ? 'vbt'
                                : tab === 'rel_strength'
                                  ? 'relstrength'
                                  : tab === 'pl_norms'
                                    ? 'norms'
                                    : tab === 'strength'
                                      ? 'analytics'
                                      : '1rm'
                            }
                          />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'joints_ortho' && (
                        <InfoErrorBoundary label="Суставы и ортопедия — единый инструмент">
                          <JointMasterCard />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'quality_hub' && (
                        <InfoErrorBoundary label="Качество программы">
                          <QualityHub onBuildPlan={() => goPlannerManual()} />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'diagnostics_hub' && (
                        <InfoErrorBoundary label="Диагностика движения">
                          <DiagnosticsHub
                            sessions={historyWorkouts}
                            tprofile={tprofile}
                            readinessRecovery={readiness?.recovery ?? 70}
                            readinessFatigue={readiness?.fatigue ?? 30}
                            mesoWeeks={mesoLength}
                            missedSessions={hubDiagnostics.missedSessions}
                            currentVolume={hubDiagnostics.currentVolume}
                            currentRir={hubDiagnostics.currentRir}
                            acwr={hubDiagnostics.acwr}
                            monotony={hubDiagnostics.monotony}
                            exercises={hubDiagnostics.exercises}
                          />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'arm_diagnostics_hub' && (
                        <InfoErrorBoundary label="Арм-диагностика">
                          <ArmDiagnosticsHub />
                        </InfoErrorBoundary>
                      )}
                      {(effectiveTab as string) === 'arm_lifting_diagnostics' && (
                        <InfoErrorBoundary label="Армлифтинг-диагностика">
                          <ArmliftingDiagnosticsHub />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'wl_diagnostics_hub' && (
                        <InfoErrorBoundary label="ТА-диагностика">
                          <WLDiagnosticsHub />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'strongman_diagnostics_hub' && (
                        <InfoErrorBoundary label="Стронг-диагностика">
                          <StrongmanDiagnosticsHub />
                        </InfoErrorBoundary>
                      )}
                      {(effectiveTab as any) === 'bb_diagnostics_hub' && (
                        <InfoErrorBoundary label="ББ-диагностика">
                          <BBDiagnosticsHub />
                        </InfoErrorBoundary>
                      )}
                      {(effectiveTab as any) === 'video_lab_hub' && (
                        <InfoErrorBoundary label="Видео-лаборатория PRO · Биомеханика">
                          {/* Единый хаб: старая вкладка video_lab_hub открывает «Биомеханику» сразу в секции «Моё видео» → «Видео-лаборатория PRO». */}
                          <BiomechanicsLabHub initialSection="video" initialVideoMode="lab" />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'biomechanics_lab' && (
                        <InfoErrorBoundary label="Биомеханика · пучки · CV">
                          <BiomechanicsLabHub />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'periodization_taper_hub' && (
                        <InfoErrorBoundary label="Периодизация и тапер">
                          <PeriodizationHub
                            initialMode={
                              tab === 'taper_planner' || tab === 'calc_taper' || tab === 'peaking'
                                ? 'taper'
                                : tab === 'split_gen'
                                  ? 'splits'
                                  : 'designer'
                            }
                          />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'exercise_lab' && (
                        <InfoErrorBoundary label="Лаборатория упражнений">
                          <ExerciseLabMerged />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'volume_hub' && (
                        <InfoErrorBoundary label="Объём-хаб">
                          <VolumeHub
                            initialMode={tab === 'tonnage' ? 'tonnage' : tab === 'calc_plates' ? 'plates' : 'volume'}
                            division={volumeHubDivision}
                          />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'tempo_hub' && (
                        <InfoErrorBoundary label="Темп повторений">
                          <TempoTab />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'mix_hub' && (
                        <InfoErrorBoundary label="Миксы">
                          <MixHub initialMode={tab === 'mix_presets' ? 'health' : 'training'} />
                        </InfoErrorBoundary>
                      )}
                      {effectiveTab === 'metabolic_hub' && (
                        <InfoErrorBoundary label="Метаболика">
                          <MetabolicHub />
                        </InfoErrorBoundary>
                      )}
                    </>
                  );
                }
                return (
                  <TrainingIntelligenceDashboard
                    manualResult={null}
                    level={level}
                    historyWorkouts={historyWorkouts}
                    tprofile={tprofile}
                    readinessRecovery={readiness?.recovery ?? 70}
                    readinessFatigue={readiness?.fatigue ?? 30}
                    mesoLength={mesoLength}
                    onBuildPlan={() => goPlannerManual()}
                    onOpenTool={goTab as (tab: string) => void}
                  />
                );
              })()}
            {/* ═══════════ MY TRAINING TAB ═══════════ */}

            {/* reports tab moved to TrainingDiaryHub (diary tab sub-mode) */}
          </div>
        )}
      </div>
    </Suspense>
  );
};

import { MyTrainingTab } from './TrainingScreen_parts/MyTrainingTab';
import ExerciseLabCatalog from './TrainingScreen_parts/ExerciseLabCatalog';
import { CalcQualityTab } from './TrainingScreen_parts/CalcQualityTab';
import { MuscleProgressCard } from './TrainingScreen_parts/MuscleProgressCard';
import { MicrocyclePlannerCard } from './TrainingScreen_parts/MicrocyclePlannerCard';
import { TrainingRecommendationsCard } from './TrainingScreen_parts/TrainingRecommendationsCard';
import { LiftHistoryCard } from './TrainingScreen_parts/LiftHistoryCard';
import { VolumeTrendCard } from './TrainingScreen_parts/VolumeTrendCard';
import AllExercisesTrendCard from './TrainingScreen_parts/AllExercisesTrendCard';
import StandardForecastCard from './TrainingScreen_parts/StandardForecastCard';
import VolumeRecoveryCorrelationCard from './TrainingScreen_parts/VolumeRecoveryCorrelationCard';
import StickingPointAnalysisCard from './TrainingScreen_parts/StickingPointAnalysisCard';
import { LoadRadarCard } from './TrainingScreen_parts/LoadRadarCard';
import { WeekCompareCard } from './TrainingScreen_parts/WeekCompareCard';
import { CsvImportTab } from './TrainingScreen_parts/CsvImportTab';
import { MethodsTab } from './TrainingScreen_parts/MethodsTab';
import { ProgramsTab } from './TrainingScreen_parts/ProgramsTab';
import { VolumeOptimizerTab } from './TrainingScreen_parts/VolumeOptimizerTab';
/* lazy */ const ExerciseLabMerged = React.lazy(() => import('./TrainingScreen_parts/ExerciseLabMerged'));
import { appendReadinessToday } from './TrainingScreen_parts/readiness-history';
import { useTrainingProfile } from './TrainingScreen_parts/training-profile';
import { SessionPlayer, type PlayerDay } from './SRCBBScreen_parts/SessionPlayer';
import { TimersTab } from './TrainingScreen_parts/TimersTab';
import { ProgressTab } from './TrainingScreen_parts/ProgressTab';
import { StrengthLevelCard } from './TrainingScreen_parts/StrengthLevelCard';
import { StructuredAnalyticsCard } from './TrainingScreen_parts/StructuredAnalyticsCard';
import { TrainingCalendarTab } from './TrainingScreen_parts/TrainingCalendarTab';
import { PlateCalcTab } from './TrainingScreen_parts/PlateCalcTab';
import { TonnageCalcTab } from './TrainingScreen_parts/TonnageCalcTab';
/* lazy */ const TempoTab = React.lazy(() =>
  import('./TrainingScreen_parts/TempoTab').then((m) => ({ default: m.TempoTab })),
);
/* lazy */ const MixHub = React.lazy(() =>
  import('./TrainingScreen_parts/MixHub').then((m) => ({ default: m.MixHub })),
);
import MesoCorrectionCard from './TrainingScreen_parts/MesoCorrectionCard';
import MMCTrackingCard from './TrainingScreen_parts/MMCTrackingCard';

/** Скелет на время подгрузки чанка раздела: виден только при первом открытии вкладки. */
const TrainingLazyFallback = () => (
  <div
    className="screen training-screen"
    style={{
      flex: 1,
      minHeight: 0,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: '#9aa4b2',
      fontSize: 12,
    }}
  >
    Загрузка…
  </div>
);
