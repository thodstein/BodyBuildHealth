/**
 * StrengthSportConstructor.tsx — премиальный конструктор Стронгмен / ТА.
 * Стекло + градиенты, современный мобильный стиль. Полностью изолирован.
 */
import React from 'react';
import { ruCount, RU_EVENTS } from '../../../engines/ru-plural';
import { useStrengthSportWizard } from './useStrengthSportWizard';
import { StrengthSportPlanView } from './StrengthSportPlanView';
import { StrengthSportLocaleToggle } from './StrengthSportLocaleToggle';
import { useSsT } from './strength-sport-i18n';
import { StrengthTaRulesCard } from './StrengthTaRulesCard';
import { StrengthSmEventPlaybookCard } from './StrengthSmEventPlaybookCard';
import { StrengthSmCuePackCard } from './StrengthSmCuePackCard';
import { buildStrengthPlanAsync } from '../../../engines/strength-sport/strength-sport-build-async';
import { finalizeStrengthSportPlan } from '../../../engines/strength-sport/strength-sport-finalize.engine';
import { refreshStrengthSportDerived } from '../../../engines/strength-sport/strength-sport-derived.engine';
import {
  STRENGTH_SPORT_PATTERNS,
  recommendStrengthSportPattern,
  getStrengthSportPattern,
  isRollingPattern,
  weeklySessionEquivalent,
} from '../../../engines/strength-sport/strength-sport-split-patterns';
import { copyText } from './clipboard';
import { hasSpecialtyEquipment } from '../../../engines/strength-sport/strength-sport-pool.engine';
import { defaultOutsideLoadFor } from '../../../engines/outside-load.engine';
import { CONTEST_PRESETS, type StrongmanContest } from '../../../engines/strength-sport/strength-sport-contest.types';
import { EVENT_META } from '../../../engines/strength-sport/strength-sport-event-types';
import { syncStrengthAnnualToGeneral } from '../../../engines/strength-sport/strength-sport-annual-bridge';
import { loadTAAnnualOverlay } from '../../../engines/strength-sport/strength-sport-ta-annual-bridge.engine';
import { loadSMAnnualOverlay } from '../../../engines/strength-sport/strength-sport-sm-annual-bridge.engine';
import {
  estimate1RMFromVelocitySS,
  velocityTypeForLift,
} from '../../../engines/strength-sport/strength-sport-vbt.engine';
import {
  calibrateLVP,
  saveLVPProfile,
  loadLVPProfiles,
  velocityForLVP,
} from '../../../engines/strength-sport/strength-sport-lvp-calibration.engine';
import {
  injectTAWeakPoints,
  snapshotTAPlanForInject,
  rollbackTAPlanInject,
  hasTAPlanPrev,
  TA_PLAN_KEY,
} from '../../../engines/strength-sport/strength-sport-ta-injection.engine';
import { buildDiaryTrendSS, loadDiaryLogsSS } from '../../../engines/strength-sport/strength-sport-diary.engine';
import { buildSpecProtocols, buildSMSpecProtocols } from './sm-bridge-intake';
import type { WLWeakPoint } from '../../../engines/strength-sport/strength-sport-weakpoint';
import {
  injectSMWeakPoints,
  snapshotSMPlanForInject,
  rollbackSMPlanInject,
  hasSMPlanPrev,
  SM_INJECT_PREV_KEY,
} from '../../../engines/strength-sport/strength-sport-sm-injection.engine';
import {
  saveStrengthSportPlan,
  loadStrengthSportPlan,
  loadStrengthSportPlans,
} from '../../../engines/strength-sport/strength-sport-storage';
import {
  loadGymProfiles,
  gymProfilesForDisplay,
  normalizeRestoredEquipment,
  type SSGymProfile,
} from '../../../engines/strength-sport/strength-sport-gym-profiles.engine';
import { applyMesocycleProgression } from '../../../engines/strength-sport/strength-sport-mesocycle';
import {
  validateWeightCutProtocolSS,
  getWeighInTypeForDisciplineSS,
} from '../../../engines/strength-sport/strength-sport-weight-cut.engine';
import {
  buildAnnualFromSS,
  buildAnnualWithTaper,
  saveAnnualSS,
} from '../../../engines/strength-sport/strength-sport-annual';
import { trySaveUserProgram } from '../../../engines/user-program/program-store';
import { buildUserProgramFromStrengthPlan } from '../../../engines/strength-sport/strength-sport-user-program.engine';
import { getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import { buildSSCyclePlan } from '../../../engines/strength-sport/strength-sport-ss-cycle-to-plan.engine';
import {
  pctForEditedWeight,
  pctAnchorOf,
  editedSetPct,
} from '../../../engines/strength-sport/strength-sport-load-edit.engine';
import { recomputeWeekTotals } from '../../../engines/strength-sport/strength-sport-aggregates';
import { isIsoDate, localIsoDate, mondayOfIso } from '../../../core/local-date';
import {
  seasonExtendTarget,
  clearSeasonPlan,
} from '../../../engines/strength-sport/strength-sport-season-planner.engine';
import type { StrengthSportInput, StrengthSportPlan } from '../../../engines/strength-sport/strength-sport.types';
import { isNativeApp } from '../../../core/app-platform';
import {
  weightClassFor,
  weightClassLine,
  weightClassForInput,
  smWeightClassesFor,
  RPE_CAP_OPTIONS,
  SS_BLOCK_MODELS,
  DELOAD_VS_TAPER_NOTE,
  scoreCheckin,
  loadCheckins,
  progHashOf,
  type SsCheckin,
} from '../../../engines/strength-sport/strength-sport-planner-pro.engine';
import {
  ROW,
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  BTN_STRONG,
  INPUT,
  TEXT_2,
  ACCENT,
  ACCENT_STRONG,
  ACCENT_HYBRID,
  ACCENT_GRAD,
  STRONG_GRAD,
  SectionCard,
  Badge,
  InfoBanner,
  GroupHeading,
  ChipToggle,
  Field,
  Divider,
  Highlight,
  StrengthPopupSelect,
  StrengthPopupNumber,
  EventCard,
  CHIP,
  CHIP_ACTIVE,
  LEVEL_RU,
  ZONE_RU,
  EQUIP_RU,
  MOBILITY_RU,
  MODE_RU,
  GOAL_RU,
  ruLabel,
} from './StrengthUI';
import { TaAuditCards } from './TaAuditCards';
import { StrengthPlanCoachCard } from './StrengthPlanCoachCard';
import { TaReferencePanel } from './TaReferencePanel';
import { StrengthPelvicFloorCard } from './StrengthPelvicFloorCard';
import { StrengthPlansLibraryCard } from './StrengthPlansLibraryCard';
import { StrengthTwoPathsHome } from './StrengthTwoPathsHome';
import { StrengthExerciseLibraryScreen } from './StrengthExerciseLibraryScreen';
import { StrengthProgramCatalogScreen } from './StrengthProgramCatalogScreen';
import { StrengthPedContextCard } from './StrengthPedContextCard';
import { mergeSourceAdaptations } from '../../../engines/strength-sport/strength-sport-plan-source.engine';
import type { StrengthSportGateProfile } from '../../../engines/strength-sport/strength-sport-program-gates.engine';
import type { StrengthSportProgramCatalogItem } from '../../../engines/strength-sport/strength-sport-program-catalog.engine';
import type { StrengthSportPedPhase } from '../../../engines/strength-sport/strength-sport-ped-context.engine';
import {
  SS_WIZARD_DRAFT_KEY,
  parseSsWizardDraft,
  serializeSsWizardDraft,
  resolveSsOpenStep,
  buildSSReadinessChecks,
  applySSReadinessFix,
  normalizeTaperWeeks,
  normalizeSsWorkMode,
  isValidSsWorkMode,
  visibleStepsForWorkMode,
  stepGroupsForWorkMode,
  quickStepLabel,
  SS_WORK_MODES,
  SS_WORK_MODE_LABELS_RU,
  SS_WORK_MODE_NOTE_RU,
  SS_WORK_MODE_ONBOARDING,
  userWorkMaxKeysOf,
  SS_QUICK_STARTS,
  buildSSQuickStartPatch,
  quickStartNote,
  isSSFocusCompatible,
  type StrengthSportWorkMode,
  type SSSReadinessFixId,
  type SSQuickStartId,
} from './strength-sport-wizard-nav';
import { buildStrengthSportInputSummary, buildPmHintFromJournal } from './strength-sport-input-summary';
import { paramsForWorkMode, validateStrengthSportParams } from './strength-sport-params-schema';
import { loadSessionLog, SESSION_LOG_KEY } from '../../../engines/strength-sport/strength-sport-session-runner.engine';
import { mastersInfo } from '../../../engines/strength-sport/strength-sport-ta-masters.engine';
import {
  BTN as T_BTN,
  BTN_GHOST as T_BTN_GHOST,
  BbRowSwitch,
  BbToggleChip,
  PlannerStepNav,
  usePlannerStepScroll,
  PLANNER_HEAD_BAR,
  PLANNER_HEAD_TITLE,
  PLANNER_STEP_NAV_WRAP,
  PLANNER_FLASH,
} from '../TrainingScreen_parts/training-ui';
import { loadTrainingProfile } from '../TrainingScreen_parts/training-profile';

import {
  WM_LABEL_RU,
  type Step,
  buzzStep,
  startDateLabel,
  safeWorkMaxPatch,
  safeStringList,
  safeBodyweightCapability,
  bodyweightCapabilityForInput,
  sessionDurationCapForInput,
  SS_SCHEMA_DEFAULTS,
  safeIsoDate,
  SS_DEMO_ACK_KEY,
  readDemoAckKey,
  draftNumberInRange,
  draftIsoDate,
  draftStringOrNumber,
  draftOneOf,
  readProfilePedSubstances,
  collectPlaceholderWorkMax,
  recomputePlaceholderField,
  applyMedleyPreviewLabel,
  recomputeMedleyComment,
  contestMedleyImplementIds,
  patternFrequencyLabel,
  buildReadinessSafetySS,
  MEDLEY_CARRY_IDS,
} from './strength-sport-constructor-helpers';
import { createStrengthSportGymProfileHandlers } from './strength-sport-gym-profiles-handlers';
import { StrengthSportOutsideStep } from './StrengthSportOutsideStep';
import { StrengthSportToolsStep } from './StrengthSportToolsStep';
import { StrengthSportQualityStep } from './StrengthSportQualityStep';
import { StrengthSportExportStep } from './StrengthSportExportStep';
import { useStrengthSportSeasonController } from './strength-sport-season-controller';

export { WM_LABEL_RU, seasonExtendTarget, applyMedleyPreviewLabel, recomputeMedleyComment };

/** EN-подписи для тех же карт, что приходят из StrengthUI/helpers (RU остаётся дефолтом через L). */
const SS_MODE_EN: Record<string, string> = {
  weightlifting: 'Olympic Weightlifting',
  strongman: 'Strongman',
  hybrid: 'Hybrid',
};
const SS_GOAL_EN: Record<string, string> = {
  strength: 'Strength',
  hypertrophy: 'Muscle',
  peaking: 'Peak',
  technique: 'Technique',
  maintenance: 'Maintenance',
};
const SS_LEVEL_EN: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  enhanced: 'Enhanced',
};
const SS_MOBILITY_EN: Record<string, string> = {
  shoulder: 'Shoulder',
  hip: 'Hip',
  knee: 'Knee',
  ankle: 'Ankle',
  wrist: 'Wrist',
  lower_back: 'Lower back',
  neck: 'Neck',
};
const SS_WM_LABEL_EN: Record<string, string> = {
  backSquat: 'Back squat',
  frontSquat: 'Front squat',
  deadlift: 'Deadlift',
  snatch: 'Snatch',
  cleanJerk: 'Clean & jerk',
  overheadPress: 'Overhead press',
  yokeWalk: 'Yoke walk',
  farmersWalk: 'Farmers walk',
  frameCarry: 'Frame carry',
  husafellCarry: 'Husafell carry',
  sandbagLoad: 'Sandbag load',
  kegToss: 'Keg toss',
  carDeadlift: 'Car deadlift',
  axlePress: 'Axle press',
  atlasStone: 'Atlas stone',
  axleDeadlift: 'Axle deadlift',
  logPress: 'Log press',
  tire: 'Tire (implement)',
  sled: 'Sled (implement)',
};

/** Overlay читает UI (движок детерминирован: одинаковый вход → одинаковый год). */
function loadSeasonAnnualOverlays() {
  let annualOverlay = null as ReturnType<typeof loadTAAnnualOverlay> | null;
  let annualOverlaySM = null as ReturnType<typeof loadSMAnnualOverlay> | null;
  try {
    annualOverlay = loadTAAnnualOverlay();
    annualOverlaySM = loadSMAnnualOverlay();
  } catch {
    /* storage недоступен — год без overlay */
  }
  return { annualOverlay, annualOverlaySM };
}

export const StrengthSportConstructor: React.FC = () => {
  // Волна 5 (fix ревью): хаб мог передать режим ключом `he_strength_sport_mode` (хук
  // удаляет его при первом рендере) и/или слабые точки через `he_planner_apply` —
  // черновик мастера не должен перетирать этот выбор. Читаем до вызова хука.
  const [hubModeAtMount] = React.useState<'weightlifting' | 'strongman' | null>(() => {
    try {
      const m = localStorage.getItem('he_strength_sport_mode');
      return m === 'weightlifting' || m === 'strongman' ? m : null;
    } catch {
      return null;
    }
  });
  const [hubWeakAtMount] = React.useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('he_planner_apply');
      if (!raw) return false;
      const p = JSON.parse(raw);
      return !!(p && p.kind === 'weakpoints' && p.data);
    } catch {
      return false;
    }
  });
  const {
    step,
    setStep,
    workMode,
    setWorkMode,
    workModeChosen,
    mode,
    setMode,
    goal,
    setGoal,
    level,
    setLevel,
    weeks,
    setWeeks,
    days,
    setDays,
    focus,
    setFocus,
    methodology,
    setMethodology,
    dupMode,
    setDupMode,
    intensityTech,
    setIntensityTech,
    volumeWavePct,
    setVolumeWavePct,
    workMax,
    setWorkMax,
    userWorkMaxKeys,
    setUserWorkMaxKeys,
    excludedExercises,
    excludedExercisesText,
    setExcludedExercisesText,
    setExcludedExercisesList,
    favoriteExercises,
    favoriteExercisesText,
    setFavoriteExercisesText,
    setFavoriteExercisesList,
    allowExotic,
    setAllowExotic,
    avoidAxialLoad,
    setAvoidAxialLoad,
    tireFixedMass,
    setTireFixedMass,
    bodyweightCapability,
    setBodyweightCapability,
    sessionDurationCapMin,
    setSessionDurationCapMin,
    equipment,
    setEquipment,
    mobility,
    setMobility,
    injuries,
    setInjuries,
    injInput,
    setInjInput,
    outside,
    setOutside,
    outsideEnabled,
    setOutsideEnabled,
    sex,
    setSex,
    bodyweight,
    setBodyweight,
    age,
    setAge,
    startDate,
    setStartDate,
    sessionTime,
    setSessionTime,
    competitionDate,
    setCompetitionDate,
    patternId,
    setPatternId,
    cycleId,
    setCycleId,
    cycleMode,
    setCycleMode,
    cycleConsent,
    setCycleConsent,
    beginnerReadiness,
    setBeginnerReadiness,
    femaleScreen,
    setFemaleScreen,
    entryTotalKg,
    setEntryTotalKg,
    attemptsFromForecast,
    setAttemptsFromForecast,
    annualCycleSel,
    setAnnualCycleSel,
    acwr,
    setAcwr,
    hrv,
    setHrv,
    lvpLift,
    setLvpLift,
    lvpPoints,
    setLvpPoints,
    lvpResult,
    setLvpResult,
    taperWeeks,
    setTaperWeeks,
    contest,
    setContest,
    contestStrategy,
    setContestStrategy,
    weightClass,
    setWeightClass,
    rpeCap,
    setRpeCap,
    deadliftGrip,
    setDeadliftGrip,
    blockModel,
    setBlockModel,
    autoDeload,
    setAutoDeload,
    conditioningDay,
    setConditioningDay,
    medleyPreview,
    setMedleyPreview,
    medleyTouched,
    setMedleyTouched,
    weakPoints,
    setWeakPoints,
    diagnosticLevel,
    setDiagnosticLevel,
    swayCmBridge,
    setSwayCmBridge,
    verificationNoteBridge,
    orthoNote,
    taBridge,
    setTaBridge,
    plan,
    setPlan,
    annual,
    setAnnual,
    diaryLoad,
    setDiaryLoad,
    expandedWeek,
    setExpandedWeek,
    msg,
    setMsg,
    building,
    setBuilding,
    buildStage,
    setBuildStage,
    tick,
    outsideMetrics,
    contestSim,
    rankedCycles,
  } = useStrengthSportWizard();
  usePlannerStepScroll('ss', [step]);
  const { L } = useSsT();
  // Тост-таймер: один активный (как doMsg в PlanView), новый msg сбрасывает старый;
  // при unmount чистим, иначе колбэк после teardown дёргает setMsg размонтированного.
  const msgTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
      msgTimerRef.current = null;
    },
    [],
  );
  const clearMsgLater = (ms: number) => {
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => {
      setMsg('');
    }, ms);
  };
  // Волна 13: коуч по плану перечитывает журнал/чек-ины после записи сета в раннере.
  const [coachRefreshTick, setCoachRefreshTick] = React.useState(0);
  const medleyPreviewRef = React.useRef(medleyPreview);
  medleyPreviewRef.current = medleyPreview;
  // ROUND-11: сохранённый план должен быть виден при повторном входе. Раньше
  // конструктор читал `he_strength_sport_plan_v1` только при новой сборке, а шаг
  // «План» на свежем маунте оставался пустым, хотя план лежал в хранилище.
  // Гидратируем план и вход, из которого он собран (без плана ничего не трогаем:
  // введённые пользователем значения не перетираются).
  // Волна 5: вынесено в колбэк — тем же путём параметры восстанавливаются при
  // загрузке плана из библиотеки (`StrengthPlansLibraryCard onLoad`).
  const applyPlanSnapshot = React.useCallback((input: any, fallback?: { weeks?: number; days?: number }) => {
    // Принимаем и план целиком (res.plan / блок сезона), и его inputSnapshot:
    // частичный/пустой snapshot не должен оставлять поля прошлого плана.
    const isPlan =
      !!input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      ('weeksData' in input || 'inputSnapshot' in input);
    const planObj: any = isPlan ? input : null;
    const rawSnap = isPlan ? input.inputSnapshot : input;
    const s: any = rawSnap && typeof rawSnap === 'object' && !Array.isArray(rawSnap) ? rawSnap : {};

    const modeCandidate = s.mode ?? planObj?.mode;
    const nextMode: 'weightlifting' | 'strongman' | 'hybrid' =
      modeCandidate === 'weightlifting' || modeCandidate === 'strongman' || modeCandidate === 'hybrid'
        ? modeCandidate
        : 'weightlifting';
    setMode(nextMode);

    const goalCandidate = s.goal ?? planObj?.goal;
    setGoal(
      goalCandidate === 'strength' ||
        goalCandidate === 'hypertrophy' ||
        goalCandidate === 'peaking' ||
        goalCandidate === 'technique' ||
        goalCandidate === 'maintenance'
        ? goalCandidate
        : 'strength',
    );
    const levelCandidate = s.level ?? planObj?.level;
    setLevel(
      levelCandidate === 'beginner' ||
        levelCandidate === 'intermediate' ||
        levelCandidate === 'advanced' ||
        levelCandidate === 'enhanced'
        ? levelCandidate
        : 'intermediate',
    );

    const savedPatternId =
      typeof (s.patternId ?? planObj?.patternId) === 'string' ? String(s.patternId ?? planObj?.patternId) : '';
    setPatternId(savedPatternId);
    const savedPattern = getStrengthSportPattern(savedPatternId);
    // Длина сохранённого плана важнее снимка мастера: после duplicateWeekInPlan
    // план может быть длиннее устаревшего inputSnapshot.weeks — иначе reload/библиотека
    // откатывали слайдер и следующая сборка теряла дубль недели.
    const planWeeksRaw = planObj?.weeks;
    const planWeeksNum = planObj ? Number(planWeeksRaw) : NaN;
    const planWeeks =
      planObj &&
      planWeeksRaw !== undefined &&
      planWeeksRaw !== null &&
      Number.isFinite(planWeeksNum) &&
      planWeeksNum >= 2
        ? planWeeksNum
        : null;
    const savedWeeksRaw = planWeeks !== null ? planWeeks : Number(s.weeks ?? planObj?.weeks ?? fallback?.weeks);
    setWeeks(
      Number.isFinite(savedWeeksRaw) && savedWeeksRaw > 0 ? Math.max(2, Math.min(16, Math.round(savedWeeksRaw))) : 8,
    );
    const fallbackDays =
      Number(fallback?.days) ||
      (Array.isArray(planObj?.weeksData)
        ? planObj.weeksData.reduce(
            (mx: number, w: any) => Math.max(mx, Array.isArray(w?.sessions) ? w.sessions.length : 0),
            0,
          )
        : undefined);
    // Старые rolling-планы хранили в daysPerWeek фактический максимум 6;
    // слайдер должен восстановить длину цикла (3), иначе rolling теряется.
    const savedDays =
      savedPattern && savedPattern.rotationDays < 7
        ? savedPattern.sessionsPerRotation
        : Number(s.daysPerWeek ?? fallbackDays);
    setDays(Number.isFinite(savedDays) && savedDays >= 2 && savedDays <= 6 ? Math.round(savedDays) : 3);

    // workMax заменяем целиком (не мержим с прошлым планом): отсутствующие ключи сбрасываются.
    const wmRaw = s.workMax !== undefined && s.workMax !== null ? s.workMax : planObj?.workMax;
    const wmPatch = safeWorkMaxPatch(wmRaw);
    setWorkMax(wmPatch as any);
    // Происхождение ПМ: явный userWorkMaxKeys из снапшота (пересечение с ключами wm);
    // для старых/импортированных планов без поля — только ключи, отличающиеся от
    // seed-демо (иначе после reload демо-значения становились «пользовательскими»).
    setUserWorkMaxKeys(userWorkMaxKeysOf(wmPatch, s.userWorkMaxKeys));
    setEquipment(normalizeRestoredEquipment(s.equipment));
    setInjuries(Array.isArray(s.injuries) ? s.injuries.slice(0, 50) : []);
    setMobility(safeStringList(s.mobilityRestrictions) || []);

    setSex(s.sex === 'female' ? 'female' : 'male');
    const bw = Number(s.bodyweight);
    setBodyweight(Number.isFinite(bw) && bw >= 20 && bw <= 300 ? bw : 80);
    const ageNum = Number(s.age);
    setAge(Number.isFinite(ageNum) && ageNum >= 10 && ageNum <= 100 ? Math.round(ageNum) : 30);

    setCompetitionDate(safeIsoDate(s.competitionDate) || '');
    setMeet2Date(safeIsoDate(s.meet2Date) || '');
    setMeet3Date(safeIsoDate(s.meet3Date) || '');
    setWeightCutKg(s.weightCutKg != null && Number.isFinite(Number(s.weightCutKg)) ? String(s.weightCutKg) : '');
    setFemalePhaseMode(
      s.femalePhaseMode === 'calendar' || s.femalePhaseMode === 'symptoms' ? s.femalePhaseMode : 'off',
    );
    setFemaleCycleStart(safeIsoDate(s.femaleCycleStartDate) || safeIsoDate(s.femaleCycleStart) || '');
    const cycLen = Math.trunc(Number(s.femaleCycleLengthDays));
    setFemaleCycleLen(cycLen >= 21 && cycLen <= 35 ? cycLen : 28);
    setFemaleLutealPct(
      Number.isFinite(Number(s.femaleLutealVolumePct)) ? Math.max(0, Math.min(20, Number(s.femaleLutealVolumePct))) : 0,
    );
    setFemaleSymptomPct(
      Number.isFinite(Number(s.femaleSymptomVolumePct))
        ? Math.max(0, Math.min(20, Number(s.femaleSymptomVolumePct)))
        : 0,
    );
    setMastersVolPct(
      Number.isFinite(Number(s.mastersVolumePct)) ? Math.max(0, Math.min(20, Number(s.mastersVolumePct))) : 0,
    );
    setWlCategoryKg(Number.isFinite(Number(s.wlCategoryKg)) && Number(s.wlCategoryKg) > 0 ? Number(s.wlCategoryKg) : 0);

    setFocus(
      s.focus === 'snatch' ||
        s.focus === 'clean' ||
        s.focus === 'squat' ||
        s.focus === 'overhead' ||
        s.focus === 'carry' ||
        s.focus === 'stone'
        ? s.focus
        : null,
    );
    setMethodology(
      s.methodology === 'pre_exhaust' || s.methodology === 'post_exhaust' ? s.methodology : 'compound_first',
    );
    setDupMode(s.dupMode === 'heavy_light' || s.dupMode === 'wave' ? s.dupMode : 'off');
    setIntensityTech(s.intensityTech === 'cluster' ? 'cluster' : 'none');
    // Волна объёма — параметр плана: без восстановления селектор показывал «Выкл»
    // при плане, собранном с волной. Значение приводим к шагу селектора (0/5/…/20).
    const clampWave = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0, Math.min(20, Math.round(n))) : 0;
    };
    setVolumeWavePct(Math.round(clampWave(s.volumeWavePct) / 5) * 5);
    setVolumeWaveScope(
      s.volumeWaveScope === 'classics' || s.volumeWaveScope === 'accessories' ? s.volumeWaveScope : 'all',
    );
    setWaveMode(s.waveMode === 'byLift' ? 'byLift' : 'all');
    const savedWaveByLift =
      s.volumeWaveByLift && typeof s.volumeWaveByLift === 'object' && !Array.isArray(s.volumeWaveByLift)
        ? s.volumeWaveByLift
        : {};
    setWaveByLift({
      snatch: clampWave(savedWaveByLift.snatch),
      cleanJerk: clampWave(savedWaveByLift.cleanJerk),
      squat: clampWave(savedWaveByLift.squat),
      pull: clampWave(savedWaveByLift.pull),
    });

    const planStart = (() => {
      const fromSnap = safeIsoDate(s.startDate);
      if (fromSnap) return fromSnap;
      // Старые/импортированные планы без inputSnapshot.startDate — дата первой сессии.
      const ws = Array.isArray(planObj?.weeksData) ? planObj.weeksData : [];
      for (const w of ws) {
        const sessions = Array.isArray(w?.sessions) ? w.sessions : [];
        for (const sess of sessions) {
          if (typeof sess?.date === 'string' && isIsoDate(sess.date)) return sess.date;
        }
      }
      return null;
    })();
    // Не нормализуем к понедельнику: сдвиг дат ±день из PlanView/импорт должен сохраняться.
    setStartDate(planStart || mondayOfIso(localIsoDate()) || localIsoDate());
    setSessionTime(s.sessionTime === 'evening' ? 'evening' : 'morning');
    setCycleId(typeof s.cycleId === 'string' ? s.cycleId : '');
    setCycleMode(s.cycleMode === 'adapt' ? 'adapt' : 'faithful');
    setCycleConsent(typeof s.cycleConsent === 'boolean' ? s.cycleConsent : false);
    const tw = Number(s.taperWeeks);
    setTaperWeeks(s.taperWeeks != null && s.taperWeeks !== '' && Number.isFinite(tw) ? normalizeTaperWeeks(tw, 1) : 1);
    setWeightClass(typeof s.weightClass === 'string' ? s.weightClass : '');
    const rpeRaw = s.rpeCap;
    const rpeNum = rpeRaw === null || rpeRaw === undefined || rpeRaw === '' ? NaN : Number(rpeRaw);
    setRpeCap(RPE_CAP_OPTIONS.includes(rpeNum) ? rpeNum : 9.5);
    setDeadliftGrip(
      s.deadliftGrip === 'overhand' || s.deadliftGrip === 'straps' || s.deadliftGrip === 'mixed'
        ? s.deadliftGrip
        : 'overhand',
    );
    setBlockModel(s.blockModel === 'toro4' || s.blockModel === 'wave' ? s.blockModel : 'strong5');
    setAutoDeload(typeof s.autoDeload === 'boolean' ? s.autoDeload : true);
    setConditioningDay(typeof s.conditioningDay === 'boolean' ? s.conditioningDay : true);
    setExcludedExercisesList(safeStringList(s.excludedExercises) || []);
    setFavoriteExercisesList(safeStringList(s.favoriteExercises) || []);
    setAllowExotic(s.allowExotic === true);
    setAvoidAxialLoad(s.avoidAxialLoad === true);
    setTireFixedMass(s.tireFixedMass === true);
    setBodyweightCapability(safeBodyweightCapability(s.bodyweightCapability) || {});
    {
      const capSnap = Number(s.sessionDurationCapMin);
      setSessionDurationCapMin(Number.isFinite(capSnap) && capSnap > 0 ? Math.round(capSnap) : null);
    }
    setWeakPoints(Array.isArray(s.weakPoints) ? s.weakPoints.filter((x: any) => typeof x === 'string') : []);
    setEntryTotalKg(Number(s.entryTotalKg) > 0 ? String(s.entryTotalKg) : '');
    setAttemptsFromForecast(typeof s.attemptsFromForecast === 'boolean' ? s.attemptsFromForecast : null);
    setBeginnerReadiness(
      s.beginnerReadiness && typeof s.beginnerReadiness === 'object' && !Array.isArray(s.beginnerReadiness)
        ? s.beginnerReadiness
        : {},
    );
    setFemaleScreen(
      s.femaleScreen && typeof s.femaleScreen === 'object' && !Array.isArray(s.femaleScreen) ? s.femaleScreen : {},
    );
    setContest(s.contest && typeof s.contest === 'object' && !Array.isArray(s.contest) ? s.contest : null);
    setContestStrategy(
      s.contestStrategy === 'conservative' || s.contestStrategy === 'balanced' || s.contestStrategy === 'aggressive'
        ? s.contestStrategy
        : 'balanced',
    );
    if (s.outsideLoad && typeof s.outsideLoad === 'object' && !Array.isArray(s.outsideLoad)) {
      setOutside(s.outsideLoad);
      setOutsideEnabled(true);
    } else {
      setOutside(defaultOutsideLoadFor(nextMode as any));
      setOutsideEnabled(false);
    }
    // Medley-превью из снапшота плана: повторная сборка/правки видят сохранённые значения.
    // База строк — фактические event_day упражнения плана (актуальные workSets, включая
    // контест-дистанции/кап), а не дефолты хука.
    let planMedleyRows: { id: string; label: string; distanceM: number; timeCapS: number }[] = [];
    try {
      const weeks = Array.isArray(planObj?.weeksData) ? planObj.weeksData : [];
      const eventDay = weeks[0]?.sessions?.find((sess: any) => sess?.sessionTag === 'event_day');
      if (eventDay && Array.isArray(eventDay.exercises)) {
        const stoneIds = ['atlas_stone_load', 'sandbag_load', 'stone_lift', 'sandbag_shoulder', 'keg_toss'];
        const carries = (eventDay.exercises as any[]).filter((e) => e && MEDLEY_CARRY_IDS.includes(e.id)).slice(0, 2);
        const stones = (eventDay.exercises as any[]).filter((e) => e && stoneIds.includes(e.id)).slice(0, 1);
        planMedleyRows = [...carries, ...stones].map((e: any) => {
          const ws0 = e.workSets?.[0] || {};
          const dm = Number(ws0.distanceM ?? (String(e.id).includes('yoke') ? 20 : 40));
          const tc = Number(ws0.timeCapS ?? 60);
          return {
            id: String(e.id),
            label: e.name || String(e.id),
            distanceM: Number.isFinite(dm) && dm >= 0 ? dm : 0,
            timeCapS: Number.isFinite(tc) && tc > 0 ? tc : 60,
          };
        });
      }
    } catch {
      planMedleyRows = [];
    }
    const prevMedleyRows = medleyPreviewRef.current || [];
    const labelById = new Map(prevMedleyRows.map((e) => [e.id, e.label]));
    const baseMedleyRows = (planMedleyRows.length ? planMedleyRows : prevMedleyRows).map((e) => ({ ...e }));
    const snapMedleyEvents = Array.isArray(s.medleyEvents) ? s.medleyEvents : null;
    const snapOverrides: { id: string; distanceM?: number; timeCapS?: number }[] = [];
    const snapTouched: Record<string, { distanceM?: boolean; timeCapS?: boolean }> = {};
    if (snapMedleyEvents && snapMedleyEvents.length) {
      const seen = new Set<string>();
      for (const rawEv of snapMedleyEvents) {
        const ev = rawEv && typeof rawEv === 'object' ? (rawEv as any) : null;
        const evId = typeof ev?.id === 'string' ? ev.id : '';
        if (!evId || seen.has(evId)) continue;
        seen.add(evId);
        const rawDist = ev.distanceM;
        const rawCap = ev.timeCapS;
        const dm = Number(rawDist);
        const tc = Number(rawCap);
        const hasDist = rawDist !== undefined && rawDist !== null && Number.isFinite(dm) && dm >= 0;
        const hasCap = rawCap !== undefined && rawCap !== null && Number.isFinite(tc) && tc > 0;
        if (!hasDist && !hasCap) continue;
        snapOverrides.push({
          id: evId,
          ...(hasDist ? { distanceM: dm } : {}),
          ...(hasCap ? { timeCapS: tc } : {}),
        });
        snapTouched[evId] = {
          ...(hasDist ? { distanceM: true } : {}),
          ...(hasCap ? { timeCapS: true } : {}),
        };
        if (snapOverrides.length >= 12) break;
      }
    }
    if (snapOverrides.length) {
      const byId = new Map(baseMedleyRows.map((e) => [e.id, e]));
      const order = baseMedleyRows.map((e) => e.id);
      for (const ov of snapOverrides) {
        const cur = byId.get(ov.id);
        if (cur) {
          if (ov.distanceM != null) cur.distanceM = ov.distanceM;
          if (ov.timeCapS != null) cur.timeCapS = ov.timeCapS;
        } else {
          byId.set(ov.id, {
            id: ov.id,
            label: labelById.get(ov.id) || ov.id,
            distanceM: ov.distanceM ?? 0,
            timeCapS: ov.timeCapS ?? 60,
          });
          order.push(ov.id);
        }
      }
      setMedleyPreview(order.map((id) => byId.get(id)!).slice(0, 12));
      setMedleyTouched(snapTouched);
    } else if (
      s.medleyPreview &&
      typeof s.medleyPreview === 'object' &&
      !Array.isArray(s.medleyPreview) &&
      (Number(s.medleyPreview.distanceM) > 0 || Number(s.medleyPreview.timeCapS) > 0)
    ) {
      // Legacy-снапшот: только medleyPreview без medleyEvents — как раньше, это правка
      // первых двух carry, поэтому помечаем touched у первого carry (distance/cap).
      const legacyDm = Number(s.medleyPreview.distanceM);
      const legacyTc = Number(s.medleyPreview.timeCapS);
      const hasDist = Number.isFinite(legacyDm) && legacyDm > 0;
      const hasCap = Number.isFinite(legacyTc) && legacyTc > 0;
      const rows = baseMedleyRows.map((e) => ({ ...e }));
      if (rows.length) {
        rows[0] = {
          ...rows[0],
          ...(hasDist ? { distanceM: legacyDm } : {}),
          ...(hasCap ? { timeCapS: legacyTc } : {}),
        };
        setMedleyPreview(rows);
        setMedleyTouched({
          [rows[0].id]: {
            ...(hasDist ? { distanceM: true } : {}),
            ...(hasCap ? { timeCapS: true } : {}),
          },
        });
      } else {
        setMedleyTouched({});
      }
    } else {
      if (planMedleyRows.length) setMedleyPreview(planMedleyRows);
      setMedleyTouched({});
    }
  }, []);
  // Волна 17: legacy-алиасы оборудования из старого персиста хука (`he_ss_wizard_state_v1`)
  // → канонические чипы. Объявлено до эффекта загрузки плана: если сохранённый план есть,
  // ниже он применит свой нормализованный снапшот и перекроет boot-значение.
  React.useEffect(() => {
    setEquipment((prev) => {
      const normalized = normalizeRestoredEquipment(prev);
      return normalized.length === prev.length && normalized.every((v, i) => v === prev[i]) ? prev : normalized;
    });
  }, []);
  React.useEffect(() => {
    let saved: StrengthSportPlan | null = null;
    try {
      saved = loadStrengthSportPlan();
    } catch {
      saved = null;
    }
    if (!saved) return;
    setPlan(saved);
    applyPlanSnapshot(saved, {
      weeks: Number(saved.weeks),
      days: Number(saved.weeksData?.[0]?.sessions?.length),
    });
  }, [applyPlanSnapshot]);
  // W3A-int: стартовый выбор пути («Что делаем?» → каталог / мастер / мои планы).
  const [entryPath, setEntryPath] = React.useState<'home' | 'builder' | 'catalog' | 'saved' | 'library'>('home');
  const savedReturnRef = React.useRef<'home' | 'builder' | 'catalog' | 'library'>('home');
  const libraryReturnRef = React.useRef<'home' | 'builder' | 'catalog' | 'saved'>('home');
  // W7B (TP-B-10): возврат из каталога туда, откуда открыли (home / мастер «Сплит»).
  const catalogReturnRef = React.useRef<'home' | 'builder'>('home');
  // W7B (TP-B-01-UI/09): ошибки валидации схемы (последняя попытка сборки) и скрытие PM-подсказки.
  const [paramsValidation, setParamsValidation] = React.useState<{
    errors: Array<{ key: string; message: string }>;
    warnings: string[];
  } | null>(null);
  const [pmHintDismissed, setPmHintDismissed] = React.useState(false);
  const [ssLogRevision, setSsLogRevision] = React.useState(0);
  const [catalogBasis, setCatalogBasis] = React.useState<{ cycleId: string; title: string } | null>(null);
  // W6B: ПЭД-контекст — самооценка фазы и антидопинговый статус; persist в черновике, без доз.
  const [pedPhase, setPedPhase] = React.useState<StrengthSportPedPhase>('unknown');
  const [pedContested, setPedContested] = React.useState(false);
  const [pedSubstances] = React.useState<string[]>(() => readProfilePedSubstances());
  // Черновик мастера (Волна 5, паритет с BB-Auto): шаг и параметры переживают reload.
  // Если сохранённый план есть — приоритет у его снапшота (выше), из черновика берём
  // только шаг; если плана нет — применяем валидированные поля черновика.
  // `step` без плана для plan/quality/export откатывается на split (resolveSsOpenStep).
  React.useEffect(() => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(SS_WIZARD_DRAFT_KEY);
    } catch {
      raw = null;
    }
    const draft = parseSsWizardDraft(raw);
    let hasPlan = false;
    try {
      hasPlan = !!loadStrengthSportPlan();
    } catch {
      hasPlan = false;
    }
    let hasAnnual = false;
    try {
      hasAnnual = !!localStorage.getItem('he_strength_annual_v1');
    } catch {
      hasAnnual = false;
    }
    if (!draft) return;
    const d = draft.data || {};
    // W4A: режим мастера из черновика — валидируем до раннего `if (hasPlan) return`,
    // чтобы сохранённый план не отменял выбранный режим UI. Legacy-черновик без поля
    // режим не задаёт (остаётся выбор из состояния/дефолт normal).
    const draftWmRaw = d.workMode;
    const draftWmFlag = d.workModeChosen;
    const draftWmValid = isValidSsWorkMode(draftWmRaw);
    const draftWmChosen = draftWmFlag === true || (draftWmFlag !== false && draftWmValid);
    const effectiveWorkMode: StrengthSportWorkMode = draftWmChosen ? normalizeSsWorkMode(draftWmRaw) : workMode;
    if (draftWmChosen && (effectiveWorkMode !== workMode || !workModeChosen)) {
      setWorkMode(effectiveWorkMode);
    }
    if (draft.step) setStep(resolveSsOpenStep(draft.step, hasPlan || hasAnnual, effectiveWorkMode));
    // W6B: фаза/антидопинг ПЭД-контекста — самостоятельная самооценка, не часть входа плана.
    const pedPhaseD = draftOneOf(d.pedPhase, ['none', 'on_cycle', 'pct', 'trt', 'unknown'] as const);
    if (pedPhaseD) setPedPhase(pedPhaseD);
    if (typeof d.pedContested === 'boolean') setPedContested(d.pedContested);
    if (hasPlan) return;
    const modeD = draftOneOf(d.mode, ['weightlifting', 'strongman', 'hybrid'] as const);
    // Хаб (he_strength_sport_mode / planner-apply weakpoints) приоритетнее черновика.
    if (modeD && !hubModeAtMount && !hubWeakAtMount) setMode(modeD);
    const goalD = draftOneOf(d.goal, ['strength', 'hypertrophy', 'peaking', 'technique', 'maintenance'] as const);
    if (goalD) setGoal(goalD);
    const levelD = draftOneOf(d.level, ['beginner', 'intermediate', 'advanced', 'enhanced'] as const);
    if (levelD) setLevel(levelD);
    const weeksD = draftNumberInRange(d.weeks, 2, 16, true);
    if (weeksD != null) setWeeks(weeksD);
    const daysD = draftNumberInRange(d.days, 2, 6, true);
    if (daysD != null) setDays(daysD);
    if (d.focus === null) setFocus(null);
    else {
      const focusD = draftOneOf(d.focus, ['snatch', 'clean', 'squat', 'overhead', 'carry', 'stone'] as const);
      if (focusD) setFocus(focusD);
    }
    const methD = draftOneOf(d.methodology, ['compound_first', 'pre_exhaust', 'post_exhaust'] as const);
    if (methD) setMethodology(methD);
    const dupD = draftOneOf(d.dupMode, ['off', 'heavy_light', 'wave'] as const);
    if (dupD) setDupMode(dupD);
    const techD = draftOneOf(d.intensityTech, ['none', 'cluster'] as const);
    if (techD) setIntensityTech(techD);
    if (typeof d.outsideEnabled === 'boolean') setOutsideEnabled(d.outsideEnabled);
    const compD = draftIsoDate(d.competitionDate);
    if (compD) setCompetitionDate(compD);
    const wpD = safeStringList(d.weakPoints);
    if (wpD && !hubWeakAtMount) setWeakPoints(wpD);
    const wlCatD = draftNumberInRange(d.wlCategoryKg, 0, 1000);
    if (wlCatD != null) setWlCategoryKg(wlCatD);
    const wcD = draftStringOrNumber(d.weightCutKg);
    if (wcD != null) setWeightCutKg(wcD);
    const m2D = draftIsoDate(d.meet2Date);
    if (m2D) setMeet2Date(m2D);
    const m3D = draftIsoDate(d.meet3Date);
    if (m3D) setMeet3Date(m3D);
    const fpmD = draftOneOf(d.femalePhaseMode, ['off', 'calendar', 'symptoms'] as const);
    if (fpmD) setFemalePhaseMode(fpmD);
    const fcsD = draftIsoDate(d.femaleCycleStart);
    if (fcsD) setFemaleCycleStart(fcsD);
    const fclD = draftNumberInRange(d.femaleCycleLen, 21, 35, true);
    if (fclD != null) setFemaleCycleLen(fclD);
    const flpD = draftNumberInRange(d.femaleLutealPct, 0, 20);
    if (flpD != null) setFemaleLutealPct(flpD);
    const fspD = draftNumberInRange(d.femaleSymptomPct, 0, 20);
    if (fspD != null) setFemaleSymptomPct(fspD);
    const mvpD = draftNumberInRange(d.mastersVolPct, 0, 20);
    if (mvpD != null) setMastersVolPct(mvpD);
    const vwsD = draftOneOf(d.volumeWaveScope, ['all', 'classics', 'accessories'] as const);
    if (vwsD) setVolumeWaveScope(vwsD);
    const wmD = draftOneOf(d.waveMode, ['all', 'byLift'] as const);
    if (wmD) setWaveMode(wmD);
    if (typeof d.patternId === 'string') setPatternId(d.patternId.slice(0, 80));
    if (d.taperWeeks !== undefined && d.taperWeeks !== null && d.taperWeeks !== '') {
      const twNum = typeof d.taperWeeks === 'number' ? d.taperWeeks : Number(d.taperWeeks);
      if (Number.isFinite(twNum)) setTaperWeeks(normalizeTaperWeeks(twNum, 1));
    }
    if (typeof d.weightClass === 'string') setWeightClass(d.weightClass.slice(0, 32));
    const rpeD = draftNumberInRange(d.rpeCap, 1, 10);
    if (rpeD != null && RPE_CAP_OPTIONS.includes(rpeD)) setRpeCap(rpeD);
    const gripD = draftOneOf(d.deadliftGrip, ['overhand', 'straps', 'mixed'] as const);
    if (gripD) setDeadliftGrip(gripD);
    const bmD = draftOneOf(d.blockModel, ['strong5', 'toro4', 'wave'] as const);
    if (bmD) setBlockModel(bmD);
    if (typeof d.autoDeload === 'boolean') setAutoDeload(d.autoDeload);
    if (typeof d.conditioningDay === 'boolean') setConditioningDay(d.conditioningDay);
    const exD = safeStringList(d.excludedExercises);
    if (exD) setExcludedExercisesList(exD);
    const favD = safeStringList(d.favoriteExercises);
    if (favD) setFavoriteExercisesList(favD);
    if (typeof d.allowExotic === 'boolean') setAllowExotic(d.allowExotic);
    if (typeof d.avoidAxialLoad === 'boolean') setAvoidAxialLoad(d.avoidAxialLoad);
    if (typeof d.tireFixedMass === 'boolean') setTireFixedMass(d.tireFixedMass);
    const bwcD = safeBodyweightCapability(d.bodyweightCapability);
    if (bwcD) setBodyweightCapability(bwcD);
    if (d.sessionDurationCapMin !== undefined && d.sessionDurationCapMin !== null && d.sessionDurationCapMin !== '') {
      const capD = draftNumberInRange(d.sessionDurationCapMin, 1, 1000);
      if (capD != null) setSessionDurationCapMin(Math.round(capD));
    }
    const etD = draftStringOrNumber(d.entryTotalKg);
    if (etD != null) setEntryTotalKg(etD);
    if (typeof d.attemptsFromForecast === 'boolean') setAttemptsFromForecast(d.attemptsFromForecast);
  }, []);
  // W4A: переключение режима не сбрасывает введённое/план, но если текущий шаг скрыт
  // в новом режиме (напр. «Качество» → «Быстрый») — переводим на ближайший видимый.
  React.useEffect(() => {
    if (!visibleStepsForWorkMode(workMode).includes(step)) {
      setStep(resolveSsOpenStep(step, !!(plan || annual), workMode));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workMode, step, plan, annual]);
  // Цикл задаёт собственные недели/дни. Держим state в согласии с шаблоном и
  // блокируем слайдеры (ниже) — иначе UI молча показывал 8×3, а план строился 12×5.
  const cycleTpl = React.useMemo(() => {
    if (!cycleId) return null;
    const tpl = getSSCycleById(cycleId);
    // Цикл другого режима не считаем выбранным (хук также сбрасывает cycleId эффектом).
    return tpl && tpl.meta.mode === mode ? tpl : null;
  }, [cycleId, mode]);
  React.useEffect(() => {
    if (!cycleTpl) return;
    if (weeks !== cycleTpl.meta.weeks) setWeeks(cycleTpl.meta.weeks);
    if (days !== cycleTpl.meta.sessionsPerWeek) setDays(cycleTpl.meta.sessionsPerWeek);
  }, [cycleId]);
  /** saveAnnualSS сейчас void (WS3 переводит на boolean): false = запись не удалась. */
  const annualSavedNow = (ann: any): boolean => {
    try {
      return (saveAnnualSS(ann) as unknown as boolean | void) !== false;
    } catch {
      return false;
    }
  };
  // Откат спец-блока: снапшот тот же, что в хабе (TA_PLAN_KEY) — кнопки в обоих местах взаимозаменяемы.
  const [hasSpecPrev, setHasSpecPrev] = React.useState<boolean>(() => {
    try {
      return hasTAPlanPrev();
    } catch {
      return false;
    }
  });

  // Правки сета/упражнения/порядка: сохранение вынесено ИЗ updater-функции setPlan.
  // Updater обязан быть чистым (React в StrictMode зовёт его дважды) — запись в
  // localStorage и событие внутри него давали двойное сохранение и двойное
  // событие, а отказ хранилища (квота) проглатывался молча. Теперь флаг → эффект.
  const planEditDirty = React.useRef(false);
  React.useEffect(() => {
    if (!plan || !planEditDirty.current) return;
    planEditDirty.current = false;
    const ok = saveStrengthSportPlan(plan);
    if (!ok) {
      setMsg(
        L(
          '⚠ Правка не сохранена — в хранилище нет места (пропадёт при перезагрузке)',
          '⚠ Edit not saved — no storage space (it will be lost on reload)',
        ),
      );
      clearMsgLater(3000);
    }
  }, [plan]);
  // SM-C5: откат волны СМ-коррекции (свой снапшот SM_INJECT_PREV_KEY).
  const [hasSMSpecPrev, setHasSMSpecPrev] = React.useState<boolean>(() => {
    try {
      return hasSMPlanPrev();
    } catch {
      return false;
    }
  });
  // Planner PRO P4: чек-ин недели (дефолт 3 = норма, персист he_ss_checkin_v1 кап 12)
  const [checkin, setCheckin] = React.useState<SsCheckin>(() => {
    try {
      const l = loadCheckins();
      if (l.length) {
        const { eventFatigue, grip, back, sleep, appetite } = l[l.length - 1];
        return { eventFatigue, grip, back, sleep, appetite };
      }
    } catch {}
    return { eventFatigue: 3, grip: 3, back: 3, sleep: 3, appetite: 3 };
  });
  // Весь стейт/эффекты/мемоизация — в useStrengthSportWizard; здесь только хендлеры и рендер шагов.
  // Фазовый режим и masters-объём — параметры пользователя (выкл/0 по умолчанию).
  const [femalePhaseMode, setFemalePhaseMode] = React.useState<'off' | 'calendar' | 'symptoms'>('off');
  const [femaleCycleStart, setFemaleCycleStart] = React.useState('');
  const [femaleCycleLen, setFemaleCycleLen] = React.useState(28);
  const [femaleLutealPct, setFemaleLutealPct] = React.useState(0);
  const [mastersVolPct, setMastersVolPct] = React.useState(0);
  const [volumeWaveScope, setVolumeWaveScope] = React.useState<'all' | 'classics' | 'accessories'>('all');
  const [waveMode, setWaveMode] = React.useState<'all' | 'byLift'>('all');
  const [waveByLift, setWaveByLift] = React.useState<Record<'snatch' | 'cleanJerk' | 'squat' | 'pull', number>>({
    snatch: 0,
    cleanJerk: 0,
    squat: 0,
    pull: 0,
  });
  const [femaleSymptomPct, setFemaleSymptomPct] = React.useState(0);
  // Заявленная категория IWF (предел в кг; 999 = «+»): приоритетнее массы тела
  // для групповой таблицы попыток (атлет 97 кг в категории 95 — это MW).
  const [wlCategoryKg, setWlCategoryKg] = React.useState(0);
  // P0-4: весогонка (целевая потеря, кг) — уходит в input.weightCutKg и snapshot плана.
  const [weightCutKg, setWeightCutKg] = React.useState('');
  // P1-3: мультистарт 2–3 стартов (даты 2-го и 3-го стартов; первый — competitionDate).
  const [meet2Date, setMeet2Date] = React.useState('');
  const [meet3Date, setMeet3Date] = React.useState('');
  // P1-9: скрытый input импорта плана JSON/CSV.
  const importPlanInputRef = React.useRef<HTMLInputElement | null>(null);
  // P0-3: подтверждение демо-весов (план на placeholder-ПМ) — привязано к id плана.
  // Волна 15: общий ключ he_ss_demo_ack_v1 с PlanView — подтверждение в одном месте
  // разблокирует экспорт в другом; при монтировании/смене плана синхронизируем из ключа.
  const [demoAckId, setDemoAckId] = React.useState<string | null>(() => readDemoAckKey());
  // Волна 5 (BB-паритет): inline-подтверждение «Начать заново» (без window.confirm).
  const [resetAsk, setResetAsk] = React.useState(false);
  // W4A: мини-скрин «Быстрого» — 3 явных подтверждения (оборудование / травмы / даты).
  // Без них кнопка «Собрать план» в «Быстром» disabled с видимой причиной; сбрасываются
  // при изменении соответствующего поля (эффект ниже сравнивает подписи значений).
  const [quickAcks, setQuickAcks] = React.useState<{ equip: boolean; injuries: boolean; dates: boolean }>({
    equip: false,
    injuries: false,
    dates: false,
  });
  const quickAcksAll = quickAcks.equip && quickAcks.injuries && quickAcks.dates;
  const quickBuildBlocked = workMode === 'quick' && !quickAcksAll;
  // W4A: заготовки quick-base/quick-pro применяются только после inline-подтверждения.
  const [quickPresetAsk, setQuickPresetAsk] = React.useState<SSQuickStartId | null>(null);
  // W4A: баннер «скрыто, но действует» при понижении режима (pro→normal/quick, normal→quick).
  const [hiddenNotice, setHiddenNotice] = React.useState<{ mode: StrengthSportWorkMode; fields: string[] } | null>(
    null,
  );
  // W4A: снимок сохранённой отметки боли/флагов для PainCard (forceOpen) и баннера «Быстрого».
  const painSafety = React.useMemo(() => buildReadinessSafetySS(), [step, plan]);
  const painNeedsAttention = !!(painSafety.stop || painSafety.caution);
  const quickAckSig = JSON.stringify({
    e: equipment,
    i: injuries,
    m: mobility,
    s: startDate,
    c: competitionDate,
  });
  const quickAckSigRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (quickAckSigRef.current === null) {
      quickAckSigRef.current = quickAckSig;
      return;
    }
    if (quickAckSigRef.current === quickAckSig) return;
    try {
      const prev = JSON.parse(quickAckSigRef.current);
      const next = JSON.parse(quickAckSig);
      setQuickAcks((a) => {
        let out = a;
        if (JSON.stringify(prev.e) !== JSON.stringify(next.e)) out = { ...out, equip: false };
        if (JSON.stringify(prev.i) !== JSON.stringify(next.i) || JSON.stringify(prev.m) !== JSON.stringify(next.m)) {
          out = { ...out, injuries: false };
        }
        if (prev.s !== next.s || prev.c !== next.c) out = { ...out, dates: false };
        return out;
      });
    } catch {
      /* noop */
    }
    quickAckSigRef.current = quickAckSig;
  }, [quickAckSig]);
  // Волна 16: профили зала/поездки — именованные наборы оборудования (применение/сохранение/удаление).
  const [gymProfiles, setGymProfiles] = React.useState<SSGymProfile[]>(() => {
    try {
      return loadGymProfiles();
    } catch {
      return [];
    }
  });
  const [gymProfileName, setGymProfileName] = React.useState('');
  const [gymDeleteConfirmId, setGymDeleteConfirmId] = React.useState<string | null>(null);
  const gymProfileList = React.useMemo(() => gymProfilesForDisplay(gymProfiles), [gymProfiles]);
  // Черновик мастера: один эффект пишет шаг + параметры в отдельный ключ
  // `he_ss_wizard_draft_v1` (he_ss_wizard_state_v1 остаётся у хука). Объявлен
  // ПОСЛЕ restore-эффекта: на монтировании restore успевает прочитать исходный
  // черновик до первой записи, затем состояние восстанавливается и эффект пишет его же.
  React.useEffect(() => {
    try {
      localStorage.setItem(
        SS_WIZARD_DRAFT_KEY,
        serializeSsWizardDraft({
          step,
          mode,
          goal,
          level,
          weeks,
          days,
          focus,
          methodology,
          dupMode,
          intensityTech,
          outsideEnabled,
          competitionDate,
          weakPoints,
          wlCategoryKg,
          weightCutKg,
          meet2Date,
          meet3Date,
          femalePhaseMode,
          femaleCycleStart,
          femaleCycleLen,
          femaleLutealPct,
          femaleSymptomPct,
          mastersVolPct,
          volumeWaveScope,
          waveMode,
          patternId,
          taperWeeks,
          weightClass,
          rpeCap,
          deadliftGrip,
          blockModel,
          autoDeload,
          conditioningDay,
          entryTotalKg,
          attemptsFromForecast,
          workMode,
          workModeChosen,
          pedPhase,
          pedContested,
          excludedExercises,
          favoriteExercises,
          allowExotic,
          avoidAxialLoad,
          tireFixedMass,
          bodyweightCapability,
          sessionDurationCapMin,
        }),
      );
    } catch {}
  }, [
    step,
    mode,
    goal,
    level,
    weeks,
    days,
    focus,
    methodology,
    dupMode,
    intensityTech,
    outsideEnabled,
    competitionDate,
    weakPoints,
    wlCategoryKg,
    weightCutKg,
    meet2Date,
    meet3Date,
    femalePhaseMode,
    femaleCycleStart,
    femaleCycleLen,
    femaleLutealPct,
    femaleSymptomPct,
    mastersVolPct,
    volumeWaveScope,
    waveMode,
    patternId,
    taperWeeks,
    weightClass,
    rpeCap,
    deadliftGrip,
    blockModel,
    autoDeload,
    conditioningDay,
    entryTotalKg,
    attemptsFromForecast,
    workMode,
    workModeChosen,
    pedPhase,
    pedContested,
    excludedExercises,
    favoriteExercises,
    allowExotic,
    avoidAxialLoad,
    tireFixedMass,
    bodyweightCapability,
    sessionDurationCapMin,
  ]);
  const placeholderWorkMax: string[] = collectPlaceholderWorkMax(plan);
  const hasPlaceholderWorkMax = placeholderWorkMax.length > 0;
  React.useEffect(() => {
    if (!plan?.id) return;
    const stored = readDemoAckKey();
    setDemoAckId(stored === plan.id ? stored : null);
  }, [plan?.id]);
  const demoAckStored = !!plan?.id && readDemoAckKey() === plan.id;
  const demoBlocked = !!plan && hasPlaceholderWorkMax && demoAckId !== plan.id && !demoAckStored;
  const weightCutProto: any =
    (plan?.inputSnapshot as any)?.weightCutProtocolSS || (plan as any)?.weightCutProtocol || null;
  const weightCutWarnings = weightCutProto
    ? validateWeightCutProtocolSS(weightCutProto, {
        bodyweightKg: bodyweight || undefined,
        sex: sex as 'male' | 'female',
      })
    : [];
  const weightCutTargetKg =
    Number(bodyweight) > 0 && Number(weightCutKg) > 0
      ? Math.round((Number(bodyweight) - Number(weightCutKg)) * 10) / 10
      : null;
  const weightCutWeighInType = weightCutProto?.weighInType || getWeighInTypeForDisciplineSS(mode);
  // W7B (TP-B-05-UI): журнал сессий (he_ss_session_log_v1) → advisory-подсказка ПМ из журнала.
  // Слушаем события раннера/лога и storage, чтобы карточка появлялась без перезагрузки.
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setSsLogRevision((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === SESSION_LOG_KEY) bump();
    };
    window.addEventListener('he-ss-session-log-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('he-ss-session-log-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const sessionLogsForHint = React.useMemo(() => {
    try {
      return loadSessionLog();
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ssLogRevision, step, plan?.id]);
  const pmHint = React.useMemo(
    () => buildPmHintFromJournal(workMax, sessionLogsForHint),
    [workMax, sessionLogsForHint],
  );
  const applyPmHintFromLog = () => {
    if (!pmHint || !pmHint.suggestions.length) return;
    const suggestions = pmHint.suggestions;
    setWorkMax((prev) => {
      const next: any = { ...(prev || {}) };
      for (const sg of suggestions) {
        const v = Number(sg?.suggestedMaxKg);
        if (sg && typeof sg.key === 'string' && sg.key && Number.isFinite(v) && v > 0) next[sg.key] = v;
      }
      return next;
    });
    setUserWorkMaxKeys((prev) => {
      const out = Array.isArray(prev) ? [...prev] : [];
      for (const sg of suggestions) {
        if (sg && typeof sg.key === 'string' && sg.key && !out.includes(sg.key)) out.push(sg.key);
      }
      return out;
    });
    setPmHintDismissed(true);
    const labels = suggestions.map((sg) =>
      L(
        `${WM_LABEL_RU[sg.key] || sg.key} → ${sg.suggestedMaxKg} кг`,
        `${SS_WM_LABEL_EN[sg.key] || sg.key} → ${sg.suggestedMaxKg} kg`,
      ),
    );
    setMsg(
      L(
        `✦ ПМ обновлены по журналу: ${labels.join(', ')} (веса недель не пересчитаны — replan/правка)`,
        `✦ 1RMs updated from the log: ${labels.join(', ')} (week weights not recalculated — replan/edit)`,
      ),
    );
    clearMsgLater(3600);
  };
  // W7B (TP-B-01-UI/09): единый снимок формы входа для live-валидации схемы и сводки.
  const ssFullFormInput = React.useMemo<Partial<StrengthSportInput>>(() => {
    const capRaw =
      sessionDurationCapMin != null &&
      Number.isFinite(Number(sessionDurationCapMin)) &&
      Number(sessionDurationCapMin) > 0
        ? Math.round(Number(sessionDurationCapMin))
        : undefined;
    return {
      mode,
      workMode,
      goal,
      level,
      weeks,
      daysPerWeek: days,
      workMax: workMax as any,
      userWorkMaxKeys: Array.isArray(userWorkMaxKeys) ? [...userWorkMaxKeys] : [],
      focus,
      methodology,
      dupMode,
      intensityTech,
      volumeWavePct,
      outsideLoad: outsideEnabled ? outside : null,
      equipment,
      injuries,
      mobilityRestrictions: mobility as any,
      sex,
      bodyweight,
      age,
      excludedExercises: excludedExercises.length ? [...excludedExercises] : undefined,
      favoriteExercises: favoriteExercises.length ? [...favoriteExercises] : undefined,
      allowExotic: allowExotic || undefined,
      avoidAxialLoad: avoidAxialLoad || undefined,
      tireFixedMass: tireFixedMass || undefined,
      bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability),
      sessionDurationCapMin: capRaw,
      beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
      femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
      femalePhaseMode,
      femaleCycleStartDate: femaleCycleStart || undefined,
      femaleCycleLengthDays: femaleCycleLen,
      femaleLutealVolumePct: femaleLutealPct,
      mastersVolumePct: mastersVolPct || undefined,
      volumeWaveScope,
      volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
      femaleSymptomVolumePct: femaleSymptomPct || undefined,
      wlCategoryKg: wlCategoryKg || undefined,
      entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
      attemptsFromForecast: attemptsFromForecast || undefined,
      competitionDate: competitionDate || undefined,
      startDate: startDate || undefined,
      weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
      sessionTime,
      acwr: acwr as any,
      patternId: patternId || undefined,
      taperWeeks: goal === 'peaking' || competitionDate ? taperWeeks : undefined,
      weakPoints: weakPoints.length ? [...weakPoints] : undefined,
      weightClass: weightClass || undefined,
      rpeCap,
      deadliftGrip,
      blockModel,
      autoDeload: autoDeload as boolean,
      conditioningDay,
      contest: mode === 'strongman' ? contest : undefined,
      contestStrategy: contestStrategy || undefined,
      diagnosticLevel: (diagnosticLevel as any) || undefined,
      cycleId: cycleId || undefined,
      cycleMode: cycleId ? cycleMode : undefined,
      cycleConsent: cycleId ? cycleConsent : undefined,
    } as Partial<StrengthSportInput>;
  }, [
    mode,
    workMode,
    goal,
    level,
    weeks,
    days,
    workMax,
    userWorkMaxKeys,
    focus,
    methodology,
    dupMode,
    intensityTech,
    volumeWavePct,
    outsideEnabled,
    outside,
    equipment,
    injuries,
    mobility,
    sex,
    bodyweight,
    age,
    excludedExercises,
    favoriteExercises,
    allowExotic,
    avoidAxialLoad,
    tireFixedMass,
    bodyweightCapability,
    sessionDurationCapMin,
    beginnerReadiness,
    femaleScreen,
    femalePhaseMode,
    femaleCycleStart,
    femaleCycleLen,
    femaleLutealPct,
    mastersVolPct,
    volumeWaveScope,
    waveMode,
    waveByLift,
    femaleSymptomPct,
    wlCategoryKg,
    entryTotalKg,
    attemptsFromForecast,
    competitionDate,
    startDate,
    weightCutKg,
    sessionTime,
    acwr,
    patternId,
    taperWeeks,
    weakPoints,
    weightClass,
    rpeCap,
    deadliftGrip,
    blockModel,
    autoDeload,
    conditioningDay,
    contest,
    contestStrategy,
    diagnosticLevel,
    cycleId,
    cycleMode,
    cycleConsent,
  ]);
  // Live-валидация: в режиме проверяем видимые поля + не-дефолтные скрытые (они продолжают действовать);
  // скрытые дефолты (blockModel/rpeCap/… в Обычном) не дают ложных warnings.
  const ssValidationInput = React.useMemo<Partial<StrengthSportInput>>(() => {
    const visible = new Set(paramsForWorkMode(workMode).map((s) => s.key));
    const raw = ssFullFormInput as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (v === undefined) continue;
      if (visible.has(k)) {
        out[k] = v;
        continue;
      }
      if (v === null) continue;
      const def = SS_SCHEMA_DEFAULTS[k];
      if (def !== undefined) {
        let same = false;
        try {
          same = JSON.stringify(v) === JSON.stringify(def);
        } catch {
          same = false;
        }
        if (!same) out[k] = v;
        continue;
      }
      if (Array.isArray(v)) {
        if (v.length) out[k] = v;
        continue;
      }
      if (typeof v === 'object') {
        if (Object.keys(v as any).length) out[k] = v;
        continue;
      }
      if (v === false || v === 0 || v === '') continue;
      out[k] = v;
    }
    return out as unknown as Partial<StrengthSportInput>;
  }, [ssFullFormInput, workMode]);
  const ssValidation = React.useMemo(
    () => validateStrengthSportParams(ssValidationInput, { mode: workMode }),
    [ssValidationInput, workMode],
  );
  // Ошибки последней попытки сборки снимаются, как только live-проверка снова ok.
  React.useEffect(() => {
    if (paramsValidation && ssValidation.ok) setParamsValidation(null);
  }, [paramsValidation, ssValidation]);
  const savedCheckinScore = React.useMemo<number | null>(() => {
    try {
      const list = loadCheckins();
      if (!list.length) return null;
      const last = list[list.length - 1];
      return scoreCheckin({
        eventFatigue: last.eventFatigue,
        grip: last.grip,
        back: last.back,
        sleep: last.sleep,
        appetite: last.appetite,
      }).score;
    } catch {
      return null;
    }
  }, [checkin, step, plan]);
  const season = useStrengthSportSeasonController({
    plan,
    setPlan,
    applyPlanSnapshot,
    annual,
    setAnnual,
    setStep,
    setMsg,
    clearMsgLater,
    demoBlocked,
    annualSavedNow,
    loadAnnualOverlays: loadSeasonAnnualOverlays,
    mode,
    goal,
    level,
    weeks,
    days,
    focus,
    methodology,
    dupMode,
    intensityTech,
    volumeWavePct,
    workMax,
    equipment,
    injuries,
    mobility,
    sex,
    bodyweight,
    age,
    startDate,
    competitionDate,
    meet2Date,
    meet3Date,
    sessionTime,
    outsideEnabled,
    outside,
    acwr,
    hrv,
    cycleMode,
    cycleConsent,
    taperWeeks,
    contest,
    contestStrategy,
    weakPoints,
    rankedCycles,
    annualCycleSel,
    femalePhaseMode,
    femaleCycleStart,
    femaleCycleLen,
    femaleLutealPct,
    femaleSymptomPct,
    mastersVolPct,
    volumeWaveScope,
    waveMode,
    waveByLift,
    wlCategoryKg,
    entryTotalKg,
    attemptsFromForecast,
    weightCutKg,
    beginnerReadiness,
    femaleScreen,
    savedCheckinScore,
    excludedExercises,
    favoriteExercises,
    allowExotic,
    avoidAxialLoad,
    tireFixedMass,
    bodyweightCapability,
    sessionDurationCapMin,
    pedPhase,
    pedContested,
    pedSubstances,
  });
  const {
    seasonPlan,
    setSeasonPlan,
    seasonGppWeeks,
    setSeasonGppWeeks,
    seasonTransWeeks,
    setSeasonTransWeeks,
    handleBuildSeason,
    handleBuildAnnualFromCycles,
    handleExportJson,
    handleImportPlanFile,
    handleCoachPackage,
  } = season;
  const ssSummary = React.useMemo(() => {
    const seasonAny: any = seasonPlan;
    const annualAny: any = annual;
    return buildStrengthSportInputSummary(ssFullFormInput, {
      hasUserWorkMax: userWorkMaxKeys.length > 0,
      readinessSafety: painSafety,
      workMode,
      profileSubstancesCount: pedSubstances.length,
      hasSessionLog: sessionLogsForHint.length > 0,
      checkinScore: savedCheckinScore,
      hasLabMultiplier: false,
      seasonBlocks: seasonAny && Array.isArray(seasonAny.blocks) ? seasonAny.blocks.length : undefined,
      seasonWeeks:
        seasonAny && Number.isFinite(Number(seasonAny.totalWeeks)) ? Number(seasonAny.totalWeeks) : undefined,
      annualBlocks: annualAny && Array.isArray(annualAny.blocks) ? annualAny.blocks.length : undefined,
      annualWeeks:
        annualAny && Number.isFinite(Number(annualAny.totalWeeks)) ? Number(annualAny.totalWeeks) : undefined,
    });
  }, [
    ssFullFormInput,
    userWorkMaxKeys,
    painSafety,
    workMode,
    pedSubstances,
    sessionLogsForHint,
    savedCheckinScore,
    seasonPlan,
    annual,
  ]);
  // Ручной ввод ПМ: ключ становится пользовательским (даже если число совпало с seed).
  // Допустимо 0..1000 кг: отрицательные/нечисловые отклоняем, >1000 — клампим с сообщением,
  // чтобы после reload значение не «исчезало» (персист хранит только 0..1000).
  const updateWorkMaxField = (key: string, raw: string) => {
    const label = L(WM_LABEL_RU[key] || key, SS_WM_LABEL_EN[key] || key);
    const s = String(raw ?? '').trim();
    if (s === '') {
      setWorkMax((st) => ({ ...st, [key]: 0 }));
      setUserWorkMaxKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      return;
    }
    const n = Number(s);
    if (!Number.isFinite(n)) {
      setMsg(L(`⚠ ПМ «${label}»: введите число 0–1000 кг`, `⚠ 1RM “${label}”: enter a number 0–1000 kg`));
      clearMsgLater(2600);
      return;
    }
    let v = n;
    let clamped = false;
    if (v < 0) {
      v = 0;
      clamped = true;
    } else if (v > 1000) {
      v = 1000;
      clamped = true;
    }
    if (clamped) {
      setMsg(
        L(
          `⚠ ПМ «${label}»: допустимо 0–1000 кг — значение ограничено`,
          `⚠ 1RM “${label}”: valid range 0–1000 kg — value clamped`,
        ),
      );
      clearMsgLater(2800);
    }
    setWorkMax((st) => ({ ...st, [key]: v }));
    setUserWorkMaxKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
  };
  const pullFromProfile = () => {
    const missingMsg = L(
      '⚠ Профиль не найден или некорректен — заполните ПМ вручную',
      '⚠ Profile not found or invalid — enter 1RMs manually',
    );
    let raw: string | null = null;
    let legacyRaw: string | null = null;
    try {
      raw = localStorage.getItem('he_profile_v2');
    } catch {
      raw = null;
    }
    try {
      legacyRaw = localStorage.getItem('he_training_profile');
    } catch {
      legacyRaw = null;
    }
    if (!raw && !legacyRaw) {
      setMsg(missingMsg);
      clearMsgLater(2800);
      return;
    }
    let parsed: any = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setMsg(missingMsg);
        clearMsgLater(2800);
        return;
      }
    }
    let legacy: any = null;
    if (legacyRaw) {
      try {
        legacy = JSON.parse(legacyRaw);
      } catch {
        legacy = null;
      }
      if (legacyRaw && (!legacy || typeof legacy !== 'object' || Array.isArray(legacy))) legacy = null;
    }
    // loadTrainingProfile() — единый ридер профиля тренированности (UnifiedSettings + legacy).
    let prof: ReturnType<typeof loadTrainingProfile> | null = null;
    try {
      prof = loadTrainingProfile();
    } catch {
      prof = null;
    }
    const settings = parsed && parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    const legacyObj = legacy && typeof legacy === 'object' ? legacy : {};
    const personal = {
      ...(legacyObj || {}),
      ...(settings.personal || {}),
      ...(parsed?.personal || {}),
    } as any;
    const training = { ...(settings.training || {}), ...(parsed?.training || {}) } as any;
    const health = { ...(settings.health || {}), ...(parsed?.health || {}) } as any;
    const hasAnyProfileData =
      Object.keys(personal).length > 0 ||
      Object.keys(training).length > 0 ||
      Object.keys(health).length > 0 ||
      !!parsed?.goals ||
      (!!legacy && Object.keys(legacy).length > 0);
    if (!hasAnyProfileData) {
      setMsg(missingMsg);
      clearMsgLater(2800);
      return;
    }
    // ПМ: явные SS-ключи из сырого профиля/legacy + производный workMax из loadTrainingProfile().
    const wmRaw = {
      ...(prof?.workMax || {}),
      ...(legacyObj?.workMax || {}),
      ...(training.workMax || {}),
      ...(personal.workMax || {}),
    };
    const wmPatch: Record<string, number> = {};
    for (const [k, v] of Object.entries(safeWorkMaxPatch(wmRaw))) {
      if (Object.prototype.hasOwnProperty.call(WM_LABEL_RU, k) && v > 0) wmPatch[k] = v;
    }
    if (Object.keys(wmPatch).length) {
      setWorkMax((s) => ({ ...s, ...wmPatch }));
      // Реально подтянутые из профиля ключи — пользовательские (остальные seed-значения остаются демо).
      setUserWorkMaxKeys((prev) => Array.from(new Set([...prev, ...Object.keys(wmPatch)])));
    }
    const levelCandidate = training.level ?? personal.level;
    if (
      levelCandidate === 'beginner' ||
      levelCandidate === 'intermediate' ||
      levelCandidate === 'advanced' ||
      levelCandidate === 'enhanced'
    ) {
      setLevel(levelCandidate);
    }
    if (personal.sex === 'male' || personal.sex === 'female') setSex(personal.sex);
    const bw = Number(personal.weight ?? personal.bodyweight ?? legacyObj.bodyWeight);
    if (Number.isFinite(bw) && bw >= 20 && bw <= 300) setBodyweight(bw);
    const ageNum = Number(personal.age ?? legacyObj.age);
    if (Number.isFinite(ageNum) && ageNum >= 10 && ageNum <= 100) setAge(Math.round(ageNum));
    const injuriesRaw = Array.isArray(health.injuries)
      ? health.injuries
      : Array.isArray(training.injuries)
        ? training.injuries
        : Array.isArray(legacyObj.injuries)
          ? legacyObj.injuries
          : null;
    if (injuriesRaw) setInjuries(injuriesRaw.slice(0, 50));
    const eqRaw =
      safeStringList(training.equipment) || safeStringList(personal.equipment) || safeStringList(legacyObj.equipment);
    const eq = eqRaw ? normalizeRestoredEquipment(eqRaw) : null;
    if (eq) setEquipment(eq);
    const mob =
      safeStringList(health.mobilityRestrictions) ||
      safeStringList(training.mobilityRestrictions) ||
      safeStringList(legacyObj.mobilityRestrictions) ||
      safeStringList(prof?.mobilityRestrictions);
    if (mob) setMobility(mob);
    const sport = String(training.sportType || parsed?.goals?.primaryGoal || legacyObj.goal || '').toLowerCase();
    if (sport.includes('weightlifting') || sport.includes('та')) setOutside(defaultOutsideLoadFor('weightlifting'));
    else if (sport.includes('strongman') || sport.includes('стронг')) setOutside(defaultOutsideLoadFor('strongman'));
    if (Object.keys(wmPatch).length) {
      const labels = Object.keys(wmPatch).map((k) => L(WM_LABEL_RU[k] || k, SS_WM_LABEL_EN[k] || k));
      setMsg(
        L(`✦ ПМ подтянуты из профиля: ${labels.join(', ')}`, `✦ 1RMs pulled from the profile: ${labels.join(', ')}`),
      );
      clearMsgLater(2600);
    } else {
      setMsg(
        L(
          '⚠ В профиле нет ПМ для ТА/стронга — заполните ПМ вручную',
          '⚠ No 1RMs for weightlifting/strongman in the profile — enter 1RMs manually',
        ),
      );
      clearMsgLater(2800);
    }
  };

  const build = async () => {
    if (building) return;
    // W4A: «Быстрый» — без 3 подтверждений мини-скрина сборка недоступна (и кнопка disabled).
    if (workMode === 'quick' && !(quickAcks.equip && quickAcks.injuries && quickAcks.dates)) {
      setMsg(
        L(
          '⛔ Быстрый режим: отметьте все 3 подтверждения мини-скрина на шаге «Старт»',
          '⛔ Quick mode: tick all 3 mini-screen confirmations on the “Start” step',
        ),
      );
      clearMsgLater(3600);
      return;
    }
    // Защита от плана старого режима: цикл из другого режима не строим — сбрасываем и честно говорим.
    const cycleCheck = cycleId ? getSSCycleById(cycleId) : undefined;
    if (cycleCheck && cycleCheck.meta.mode !== mode) {
      setCycleId('');
      setMsg(
        L(
          `⛔ Цикл «${cycleCheck.meta.title}» относится к другому режиму и сброшен — выберите цикл под «${ruLabel(MODE_RU, mode)}» или соберите без цикла`,
          `⛔ Cycle “${cycleCheck.meta.title}” belongs to another mode and was reset — pick a cycle for “${SS_MODE_EN[mode] ?? mode}” or build without a cycle`,
        ),
      );
      clearMsgLater(4200);
      return;
    }
    setBuilding(true);
    setMsg(L('⏳ Собираем план…', '⏳ Building the plan…'));
    try {
      // Даём UI отрисовать busy-строку до тяжёлого синхронного расчёта.
      await new Promise<void>((r) => setTimeout(r, 30));
      // Волна 13 (fix): дефолтные слайдеры медли НЕ перетирают контест-дистанции/кап.
      // В input уходят только строки и поля, которые пользователь реально правил
      // (medleyPreview не шлём вовсе: движок сам применяет contest → medleyPreview → medleyEvents).
      const touchedMedleyEvents = medleyPreview
        .map((e) => {
          const t = medleyTouched?.[e.id];
          if (!t || (!t.distanceM && !t.timeCapS)) return null;
          const row: { id: string; distanceM?: number; timeCapS?: number } = { id: e.id };
          if (t.distanceM) row.distanceM = e.distanceM;
          if (t.timeCapS) row.timeCapS = e.timeCapS;
          return row;
        })
        .filter((r): r is { id: string; distanceM?: number; timeCapS?: number } => !!r);
      // Стаж из профиля тренированности: без него лимиты сессии считались как для 0 лет.
      let trainingYears = 0;
      try {
        const prof = loadTrainingProfile();
        if (typeof prof.trainingYears === 'number' && Number.isFinite(prof.trainingYears) && prof.trainingYears >= 0) {
          trainingYears = prof.trainingYears;
        }
      } catch {
        /* профиль недоступен (тесты/APK) — консервативно 0 лет */
      }
      let extra: any = {};
      try {
        const raw = localStorage.getItem('he_profile_v2');
        if (raw) {
          const p = JSON.parse(raw);
          const settings = p?.settings && typeof p.settings === 'object' ? p.settings : {};
          const personal = settings.personal || p.personal || {};
          const lifestyle = settings.lifestyle || p.lifestyle || {};
          const nutrition = settings.nutrition || p.nutrition || {};
          extra.bodyFat = typeof personal.bodyFat === 'number' ? personal.bodyFat : undefined;
          extra.leanMass =
            typeof personal.bodyFat === 'number' && typeof personal.weight === 'number'
              ? Math.round(personal.weight * (1 - personal.bodyFat / 100))
              : undefined;
          extra.hrvMs =
            typeof lifestyle.morningHRV === 'number'
              ? lifestyle.morningHRV
              : typeof lifestyle.hrvMs === 'number'
                ? lifestyle.hrvMs
                : undefined;
          extra.sleepHours = typeof lifestyle.sleepHours === 'number' ? lifestyle.sleepHours : undefined;
          extra.stressLevel = typeof lifestyle.stressLevel === 'number' ? lifestyle.stressLevel : undefined;
          extra.calorieSurplus = typeof nutrition.calorieSurplus === 'number' ? nutrition.calorieSurplus : undefined;
          extra.proteinPerKg = typeof nutrition.proteinPerKg === 'number' ? nutrition.proteinPerKg : undefined;
          const pedNames = readProfilePedSubstances();
          if (pedNames.length) extra.peds = pedNames;
        }
      } catch {}
      let diaryTrend: any[] | null = null;
      try {
        // Единый адаптер дневника: живой `he_workout_log_v2` (loadHubDiaryFlatEntries) + фолбэк sRPE.
        const logs = loadDiaryLogsSS();
        // Единый движок: oly — Brzycki с cap 3 (и LVP при velocity), силовые — Epley.
        // Раньше конструктор читал легаси-ключи и считал Epley вручную, теряя v2/Brzycki/VBT.
        const trend = buildDiaryTrendSS(Array.isArray(logs) ? logs : []);
        diaryTrend =
          trend && trend.length
            ? trend.map((t: any) => ({
                lift: t.lift,
                changePct: t.changePct,
                recentMax: t.recentMax,
                prevMax: t.prevMax,
                plateau: t.plateau,
              }))
            : null;
      } catch {}
      // Planner PRO P4-live / TP-B-03: сохранённый чек-ин уходит в движок;
      // эффективный делод (чек-ин ≤2) теперь считает сам движок, без UI-обхода autoDeload.
      let checkinScore: number | null = null;
      try {
        const l = loadCheckins();
        if (l.length) {
          const last = l[l.length - 1];
          const sc = scoreCheckin({
            eventFatigue: last.eventFatigue,
            grip: last.grip,
            back: last.back,
            sleep: last.sleep,
            appetite: last.appetite,
          });
          checkinScore = sc.score;
        }
      } catch {}
      // Волна 2A (TP-B-12): HRV-история уходит снимком входа (builder не читает localStorage).
      let hrvHistory: number[] | undefined;
      try {
        const rawHrv = localStorage.getItem('he_hrv_log');
        if (rawHrv) {
          const arr = JSON.parse(rawHrv);
          const vals = Array.isArray(arr)
            ? arr
                .map((s: any) => (typeof s === 'number' ? s : (s?.hrvMs ?? s?.hrv ?? s?.value)))
                .filter((v: any) => typeof v === 'number' && Number.isFinite(v) && v > 0)
            : [];
          if (vals.length >= 7) hrvHistory = vals;
        }
      } catch {}
      const readinessSafety = buildReadinessSafetySS();
      setBuildStage(L('Строим недели и сеты…', 'Building weeks and sets…'));
      await tick();
      // Сетка сессий считается от понедельника: пользователь мог выбрать любой
      // день в date-input, но план всегда стартует с начала календарной недели.
      const startMonday = mondayOfIso(startDate) || startDate;
      if (startMonday !== startDate) setStartDate(startMonday);
      let input: StrengthSportInput = {
        mode,
        workMode,
        ...(pedPhase !== 'unknown' || pedContested ? { pedContext: { phase: pedPhase, contested: pedContested } } : {}),
        goal,
        level,
        weeks,
        daysPerWeek: days,
        workMax,
        // Происхождение ПМ уходит в inputSnapshot: после reload демо-сиды не становятся «своими».
        userWorkMaxKeys: Array.isArray(userWorkMaxKeys) ? [...userWorkMaxKeys] : [],
        focus,
        methodology,
        dupMode,
        intensityTech,
        // Волна объёма рабочих недель: 0 = выкл (дефолт движка).
        volumeWavePct,
        outsideLoad: outsideEnabled ? outside : null,
        equipment,
        injuries,
        mobilityRestrictions: mobility as any,
        excludedExercises: excludedExercises.length ? [...excludedExercises] : undefined,
        favoriteExercises: favoriteExercises.length ? [...favoriteExercises] : undefined,
        allowExotic: allowExotic || undefined,
        avoidAxialLoad: avoidAxialLoad || undefined,
        tireFixedMass: tireFixedMass || undefined,
        bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability),
        ...(sessionDurationCapMin != null &&
        Number.isFinite(Number(sessionDurationCapMin)) &&
        Number(sessionDurationCapMin) > 0
          ? { sessionDurationCapMin: Math.round(Number(sessionDurationCapMin)) }
          : {}),
        sex,
        bodyweight,
        age,
        trainingYears,
        beginnerReadiness: beginnerReadiness && Object.keys(beginnerReadiness).length ? beginnerReadiness : undefined,
        femaleScreen: femaleScreen && Object.keys(femaleScreen).length ? femaleScreen : undefined,
        femalePhaseMode,
        femaleCycleStartDate: femaleCycleStart || undefined,
        femaleCycleLengthDays: femaleCycleLen,
        femaleLutealVolumePct: femaleLutealPct,
        mastersVolumePct: mastersVolPct || undefined,
        volumeWaveScope,
        volumeWaveByLift: waveMode === 'byLift' ? waveByLift : undefined,
        femaleSymptomVolumePct: femaleSymptomPct || undefined,
        checkinScore: checkinScore ?? undefined,
        readinessSafety,
        wlCategoryKg: wlCategoryKg || undefined,
        entryTotalKg: Number(entryTotalKg) > 0 ? Number(entryTotalKg) : undefined,
        attemptsFromForecast: attemptsFromForecast || undefined,
        hrvZone: (hrv as any)?.zone || undefined,
        ...(hrvHistory ? { hrvHistory } : {}),
        competitionDate: competitionDate || undefined,
        startDate: startMonday,
        weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
        sessionTime,
        acwr: acwr as any,
        // VBT из UI и из снимка плана убран (решение 2026-09-27): новые планы
        // больше не несут velocityLossPct/velocityHistory. Движки и старые
        // планы их по-прежнему читают — обратная совместимость не сломана.
        patternId: patternId || undefined,
        diaryTrend: diaryTrend || undefined,
        // Тапер: goal=peaking ИЛИ задана дата старта. Раньше селектор жил только
        // под goal=peaking — спортсмен сборного цикла (goal='strength') с датой
        // старта получал план без внешнего тейпера, хотя датированный cessation
        // уже считался. Профессионально: дата старта = тейпер, независимо от цели.
        taperWeeks: goal === 'peaking' || competitionDate ? taperWeeks : undefined,
        weakPoints: weakPoints.length ? weakPoints : undefined,
        // Planner PRO P1–P7 (дефолты движка = старое поведение)
        weightClass: weightClassForInput(mode, weightClass, bodyweight, sex as any),
        rpeCap,
        deadliftGrip,
        blockModel,
        autoDeload: autoDeload as boolean,
        conditioningDay,
        openerSingles: true,
        contest: mode === 'strongman' ? contest : undefined,
        // Стратегия попыток действует и на ТА-раскладку (раньше WL всегда считал 'balanced')
        contestStrategy: contestStrategy || undefined,
        diagnosticLevel: (diagnosticLevel as any) || undefined,
        cycleId: cycleId || undefined,
        cycleMode: cycleId ? cycleMode : undefined,
        cycleConsent: cycleId ? cycleConsent : undefined,
        // medleyPreview намеренно не передаём (дефолт перетирал бы контест);
        // per-row overrides — только реально тронутые пользователем поля.
        ...(touchedMedleyEvents.length ? { medleyEvents: touchedMedleyEvents } : {}),
        ...extra,
      } as any;
      // W7B (TP-B-01-UI): проверка входа по схеме параметров до сборки. Ошибки не теряются:
      // баннер params-validation + сборка не запускается (warnings не блокируют).
      const buildValidation = validateStrengthSportParams(input, { mode: workMode });
      if (!buildValidation.ok) {
        setParamsValidation({ errors: buildValidation.errors, warnings: buildValidation.warnings });
        const reason = buildValidation.errors
          .slice(0, 3)
          .map((e) => e.message)
          .join('; ');
        setMsg(L(`⛔ Параметры не прошли проверку: ${reason}`, `⛔ Parameters failed validation: ${reason}`));
        clearMsgLater(5200);
        return;
      }
      setParamsValidation(null);
      if (input.sessionDurationCapMin != null) {
        input.sessionDurationCapMin = Math.max(20, Math.min(300, Math.round(input.sessionDurationCapMin)));
      }
      try {
        const prev = loadStrengthSportPlans()[0];
        // Идемпотентность пересборки: повторный клик с теми же параметрами
        // НЕ должен снова накручивать ПМ (+2% за клик, кумулятивно). Хэш входа
        // до прогрессии стабилен между одинаковыми сборками; смена любого
        // параметра — новый мезоцикл, прогрессия применяется один раз.
        // ВАЖНО: volumeWavePct в хэш НЕ входит — волна меняет форму объёма
        // внутри мезо, а не сам мезо; иначе каждое движение селектора запускало
        // бы кросс-мезо прогрессию +2% и «съедало» вес.
        const progHash = progHashOf({
          mode,
          goal,
          level,
          weeks,
          days,
          workMax,
          focus,
          methodology,
          dupMode,
          intensityTech,
          equipment,
          injuries,
          mobility,
          sex,
          bodyweight,
          age,
          competitionDate,
          patternId,
          cycleId,
          cycleMode,
          weakPoints,
          contestStrategy,
          contestId: (contest as any)?.id || (contest as any)?.events?.map((e: any) => e.id).join('+') || '',
          diagnosticLevel,
          weightClass,
          rpeCap,
          deadliftGrip,
          blockModel,
          autoDeload,
          conditioningDay,
          ...(excludedExercises.length ? { excludedExercises } : {}),
          ...(favoriteExercises.length ? { favoriteExercises } : {}),
          ...(allowExotic ? { allowExotic } : {}),
          ...(avoidAxialLoad ? { avoidAxialLoad } : {}),
          ...(tireFixedMass ? { tireFixedMass } : {}),
          ...(bodyweightCapabilityForInput(bodyweightCapability)
            ? { bodyweightCapability: bodyweightCapabilityForInput(bodyweightCapability) }
            : {}),
          ...(sessionDurationCapMin != null &&
          Number.isFinite(Number(sessionDurationCapMin)) &&
          Number(sessionDurationCapMin) > 0
            ? { sessionDurationCapMin: sessionDurationCapForInput(sessionDurationCapMin) }
            : {}),
        });
        const lastHash = (() => {
          try {
            return localStorage.getItem('he_ss_prog_hash_v1');
          } catch {
            return null;
          }
        })();
        if (prev && lastHash !== progHash) {
          input = applyMesocycleProgression(prev, input) as any;
        } else if (prev) {
          (input as any).previousPlanId = prev.id;
        }
        // Хэш пишем при КАЖДОЙ сборке (а не только с прогрессией): иначе первая
        // сборка без prev ничего не запоминала и вторая идентичная снова прогрессировала.
        try {
          localStorage.setItem('he_ss_prog_hash_v1', progHash);
        } catch {}
      } catch {}
      // Интернет-цикл (ss-cycles): дословный faithful по умолчанию, иначе параметрический билдер
      let p: StrengthSportPlan;
      let isFaithfulCycle = false;
      // W3A-int: UI-коррекции (weakPoints/diagnosticLevel) в режиме adapt попадают в plan.source.adaptations.
      const uiAdaptations: Array<{ kind: 'ui_weakpoint' | 'diagnostic_gate'; reason?: string }> = [];
      {
        const tpl = cycleId ? getSSCycleById(cycleId) : undefined;
        if (tpl && tpl.meta.mode === mode) {
          isFaithfulCycle = cycleMode === 'faithful';
          // Цикл задаёт свои недели/дни — синхронизируем слайдеры под шаблон
          if (weeks !== tpl.meta.weeks) setWeeks(tpl.meta.weeks);
          const needDays = Math.min(tpl.meta.sessionsPerWeekMax ?? tpl.meta.sessionsPerWeek, 6);
          if (days !== tpl.meta.sessionsPerWeek && days !== needDays) setDays(tpl.meta.sessionsPerWeek);
          const effectiveDays = days >= tpl.meta.sessionsPerWeek && days <= needDays ? days : needDays;
          p = buildSSCyclePlan(tpl, { ...input, weeks: tpl.meta.weeks, daysPerWeek: effectiveDays } as any, {
            cycleMode,
            bodyweight,
            sex,
          });
        } else {
          p = (await buildStrengthPlanAsync(input)).plan;
        }
      }
      setBuildStage(L('Финализируем объёмы…', 'Finalizing volumes…'));
      await tick();
      p = finalizeStrengthSportPlan(p, { outsideLoad: outsideEnabled ? outside : null });
      // Диагностика: инъекция коррекций с MRV-бюджетом (TA vs SM)
      setBuildStage(L('Внедряем диагностику…', 'Applying diagnostics…'));
      await tick();
      // TP-A-05 (W1B): в faithful-цикле UI-инъекции weakPoints/diagnosticLevel молча не применяем.
      const skippedFaithfulCorrections = isFaithfulCycle && (weakPoints.length > 0 || diagnosticLevel === 'critical');
      let uiWeakInjected = 0;
      if (weakPoints.length && !isFaithfulCycle) {
        const isSM = weakPoints.some((wp: string) =>
          /^(log_|yoke_|farmers_|stone_|grip_|core_|conditioning)/.test(String(wp)),
        );
        if (isSM || mode === 'strongman') {
          // SM-C3: ⭐ хаба + дозы карточек — в инъекцию (без ⭐ — legacy-путь 1-в-1)
          // SM-C5: + слабая сторона grip-фаз.
          // O2: фильтры зала хаба (smCorrEquipment) приоритетнее своих — показано = вставится.
          const smTb = taBridge as any;
          const smHubEquip =
            Array.isArray(smTb?.smCorrEquipment) && smTb.smCorrEquipment.length ? smTb.smCorrEquipment : null;
          const smProtos = buildSMSpecProtocols(
            weakPoints,
            smTb?.smPrefCorr ?? null,
            smTb?.smWeakCauses ?? null,
            smHubEquip ?? equipment,
            mobility,
          );
          const inj = injectSMWeakPoints(
            p,
            weakPoints as any,
            {
              workMax: p.workMax,
              preferredCorr: smTb?.smPrefCorr ?? {},
              protocols: smProtos,
              unilateralBoost: smTb?.smUnilateral ?? {},
            } as any,
          );
          if (inj.injected > 0) p.rationale = inj.plan.rationale;
          p = inj.plan;
          uiWeakInjected = inj.injected;
          if (inj.notes.length) {
            try {
              console.info('[SM injection]', inj.notes.join(' | '));
            } catch {}
          }
          // fallback TA if SM injected 0 and weakPoints look like WL
          if (
            inj.injected === 0 &&
            weakPoints.some((w: string) => /snatch|clean|jerk|squat|pull|press/.test(String(w).toLowerCase()))
          ) {
            const inj2 = injectTAWeakPoints(p, weakPoints as any, { workMax: p.workMax } as any);
            if (inj2.injected > 0) p.rationale = inj2.plan.rationale;
            p = inj2.plan;
            uiWeakInjected += inj2.injected;
          }
        } else {
          const inj = injectTAWeakPoints(p, weakPoints as any, { workMax: p.workMax } as any);
          if (inj.injected > 0) p.rationale = inj.plan.rationale;
          p = inj.plan;
          uiWeakInjected = inj.injected;
          if (inj.notes.length) {
            try {
              console.info('[TA injection]', inj.notes.join(' | '));
            } catch {}
          }
        }
      }
      if (uiWeakInjected > 0) {
        uiAdaptations.push({ kind: 'ui_weakpoint', reason: `weakPoints: ${weakPoints.join(', ')}` });
      }
      // Builder уже применил critical-гейт внутри buildStrengthSportPlan; не удваиваем.
      const isBuilderPlan = (p as any)?.source?.path === 'builder';
      if (diagnosticLevel === 'critical' && !isFaithfulCycle && !isBuilderPlan) {
        p.weeksData.forEach((w) => {
          if (!w.deload)
            w.sessions.forEach((s) =>
              s.exercises.forEach((e) => {
                const orig = e.workSets.length;
                const keep = Math.max(2, Math.round(orig * 0.85));
                if (keep < orig) {
                  e.workSets = e.workSets.slice(0, keep);
                  e.sets = keep;
                  e.workSets.forEach((ws) => (ws.rir = Math.min(4, (ws.rir ?? 2) + 1)));
                }
              }),
            );
          // P2 (ревью): после правки workSets пересчитываем итоги недели и производные,
          // иначе totalSets/тоннаж/аудиты остаются от версии до critical-гейта.
          recomputeWeekTotals(w);
        });
        p = refreshStrengthSportDerived(p) as StrengthSportPlan;
        p.rationale.push('CRITICAL gate: объём ×0.85 RIR+1 (score≤49)');
        uiAdaptations.push({
          kind: 'diagnostic_gate',
          reason: 'critical: объём ×0.85, RIR+1',
        });
      }
      if (skippedFaithfulCorrections) {
        p.rationale.push('faithful: диагностические коррекции не применялись (выберите adapt)');
      }
      // W3A-int: UI-коррекции отражаются в провенансе (source.adaptations; template → adapted).
      if (uiAdaptations.length > 0 && p.source) {
        const mergedSource = mergeSourceAdaptations(p.source, uiAdaptations);
        if (mergedSource) {
          p = {
            ...p,
            source: mergedSource.origin === 'template' ? { ...mergedSource, origin: 'adapted' as const } : mergedSource,
          };
        }
      }
      // Sway carry из хаба: у билдера нет sway-входа — честно фиксируем в rationale,
      // чтобы замер не терялся молча (коридор 3/5см). Значение приходит из РУЧНОГО
      // поля «Качание (Sway)» хаба (Kinovea-импорт убран 2026-09-27).
      if (swayCmBridge != null && swayCmBridge > 0) {
        p.rationale.push(
          `Sway ${swayCmBridge}см из диагностики (ручной замер): коридор ±3см, при >5см — стоп carries и проверка техники`,
        );
      }
      // J7 орто-скрининг: сводка в rationale (паттерн sway-блока — замер не теряется молча).
      if (orthoNote) {
        p.rationale.push(`🦴 Орто-скрининг: ${orthoNote}`);
      }
      // Э0.6: полнота доказательной базы диагноза видна в плане и в печати (печать
      // печатает весь rationale, а UI плана — только ПЕРВЫЕ 3 строки, поэтому
      // честную оговорку кладём в начало: иначе она молча не отрисовалась бы).
      if (verificationNoteBridge && !p.rationale.includes(verificationNoteBridge)) {
        p.rationale.unshift(verificationNoteBridge);
      }
      // Planner PRO P4-live / TP-B-03: причину чек-ин-делода теперь пишет движок (builder/cycle).
      // V4-добой (G8): заявки/Sinclair/спец-блок ТА-хаба — в rationale (у билдера нет входов — не теряем молча).
      try {
        const tb = taBridge as any;
        if (
          tb?.attempts &&
          ((tb.attempts.snatch && tb.attempts.snatch.length) || (tb.attempts.cj && tb.attempts.cj.length))
        ) {
          const parts: string[] = [];
          if (tb.attempts.snatch && tb.attempts.snatch.length) {
            parts.push(`рывок ${tb.attempts.snatch.join('/')}`);
          }
          if (tb.attempts.cj && tb.attempts.cj.length) {
            parts.push(`толчок ${tb.attempts.cj.join('/')}`);
          }
          p.rationale.push(`Заявки из ТА-диагностики: ${parts.join(' · ')}`);
        }
        if (tb?.sinclair && tb.sinclair.value > 0) {
          p.rationale.push(
            `Прогресс из ТА-диагностики: сумма ${tb.sinclair.total}кг · Sinclair ${tb.sinclair.value}${tb.sinclair.cycle ? ` (${tb.sinclair.cycle})` : ''}${tb.sinclair.q != null ? ` · Q-points ${tb.sinclair.q}` : ''}${tb.sinclair.qm != null ? ` · Q-masters ${tb.sinclair.qm}` : ''}`,
          );
        }
        if (tb?.specWeeks != null && tb.specWeeks > 0) {
          p.rationale.push(`Спец-блок ТА-диагностики: ${tb.specWeeks} нед коррекций слабых фаз`);
        }
        // V4-добой-2 (П1): остаток payload моста — в rationale, не в механику (механики у билдера нет — не выдумываем).
        try {
          if (tb?.causes && Object.keys(tb.causes).length) {
            const cs = Object.entries(tb.causes)
              .slice(0, 3)
              .map(([k, v]) => `${k} — ${v}`)
              .join('; ');
            p.rationale.push(`Причины слабых фаз из ТА-диагностики: ${cs}`);
          }
          if (tb?.prefCorr && Object.keys(tb.prefCorr).length) {
            p.rationale.push(
              `Предпочитаемые коррекции ТА-хаба (${Object.keys(tb.prefCorr).length}): в план не вшиты — вставь кнопкой «💉 Вставить коррекции в план» в хабе`,
            );
          }
          // C9: детальные строки коррекции хаба (имя + доза + кью) — информационно, механики у билдера нет.
          if (tb?.correctiveDetail && tb.correctiveDetail.length) {
            const lines = tb.correctiveDetail.slice(0, 3).join(' · ');
            p.rationale.push(
              `Коррекция ТА-хаба: ${lines}${tb.correctiveDetail.length > 3 ? ` (+${tb.correctiveDetail.length - 3})` : ''}`,
            );
          }
          // SM-C3: детальные строки СМ-коррекции + счётчик ⭐ (сама вставка — выше, через injectSMWeakPoints).
          if (tb?.smCorrectiveDetail && tb.smCorrectiveDetail.length) {
            const lines = tb.smCorrectiveDetail.slice(0, 3).join(' · ');
            p.rationale.push(
              `Коррекция СМ-хаба: ${lines}${tb.smCorrectiveDetail.length > 3 ? ` (+${tb.smCorrectiveDetail.length - 3})` : ''}`,
            );
          }
          if (tb?.smPrefCorr && Object.keys(tb.smPrefCorr).length) {
            p.rationale.push(`⭐ СМ-хаба (${Object.keys(tb.smPrefCorr).length}): вшиты дозой карточки`);
          }
          if (tb?.fvr && tb.fvr.snatchTh > 0) {
            p.rationale.push(
              `FvR-оценка ТА-хаба: рывок ≈${tb.fvr.snatchTh}кг${tb.fvr.pmax > 0 ? ` · Pmax ${tb.fvr.pmax}Вт` : ''} — ориентир заявок`,
            );
          }
          if (tb?.asymPct != null && tb.asymPct >= 7) {
            p.rationale.push(
              `Асимметрия L/R ${tb.asymPct}% из ТА-диагностики (≥7%): унилатеральная добивка слабой стороны`,
            );
          }
          if (tb?.ohsFailed != null && tb.ohsFailed > 0) {
            p.rationale.push(`OHS-провалы ${tb.ohsFailed}/6 из ТА-диагностики: мобильность голеностоп/таз в разминку`);
          }
        } catch {
          /* noop */
        }
      } catch {
        /* noop */
      }
      // P0-3: инъекции коррекций могли добавить упражнения с placeholder-весами —
      // пересчитываем фактический список до сохранения (печать/XLSX/гейт берут поле).
      p = recomputePlaceholderField(p) as typeof p;
      setPlan(p);
      const saved = saveStrengthSportPlan(p);
      try {
        const bw = (input as any).bodyweight || 80;
        const wcSnap: any = (p as any).inputSnapshot?.weightCutProtocolSS || (p as any).weightCutProtocol || null;
        const nut = {
          proteinG: Math.round(bw * ((input as any).weightCutKg ? 2.3 : 2.0)),
          carbsG: Math.round(bw * ((input as any).weightCutKg ? 3 : 5)),
          note: `TA/стронг ${input.mode} ${input.weeks}нед`,
          bodyweight: bw,
          mode: input.mode,
          ...((input as any).weightCutKg ? { weightCutKg: (input as any).weightCutKg } : {}),
          ...(wcSnap?.weighInType ? { weighInType: wcSnap.weighInType } : {}),
        };
        localStorage.setItem('he_strength_nutrition_payload', JSON.stringify({ planId: p.id, ...nut }));
        window.dispatchEvent(new CustomEvent('he-strength-updated', { detail: { planId: p.id, nutrition: nut } }));
      } catch {}
      let annualFailed = false;
      // WS3: saveAnnualSS возвращает boolean (false = квота/хранилище). До смены
      // сигнатуры void трактуем как «нет сигнала об ошибке», а не как успех.
      let annualSaveFailed = false;
      // P1: статус моста SS-год → общий годовой план (отказ/пересечение недель).
      let annualSyncNote = '';
      try {
        setBuildStage(L('Собираем год…', 'Building the year…'));
        await tick();
        const hist = loadStrengthSportPlans().slice(0, 6);
        // История пуста (или битая и не прочиталась) → год НЕ собираем. Иначе
        // buildAnnualFromSS([]) даёт «год» из 0 блоков, он сохраняется, рассылается
        // событием, и UI показывает «Год: 0нед · 0 блоков» как будто год собран.
        if (!hist.length) {
          annualFailed = true;
        } else {
          const ann = competitionDate
            ? buildAnnualWithTaper(hist, { competitionDate, taperWeeks })
            : buildAnnualFromSS(hist);
          if (!annualSavedNow(ann)) {
            annualSaveFailed = true;
          } else {
            setAnnual(ann);
            // P1: мост возвращает статус — отказ/пересечение больше не молчаливый
            let sync: { ok: boolean; note?: string };
            try {
              sync = syncStrengthAnnualToGeneral(ann);
            } catch (syncErr) {
              sync = { ok: false, note: syncErr instanceof Error ? syncErr.message : String(syncErr) };
            }
            if (!sync.ok) {
              annualSyncNote = L(
                ` · ⚠ год: ${sync.note || 'не синхронизирован'}`,
                ` · ⚠ year: ${sync.note || 'not synced'}`,
              );
            } else if (sync.note) annualSyncNote = ` · ${sync.note}`;
            try {
              localStorage.setItem(
                'he_strength_annual_sync_v1',
                JSON.stringify({
                  updatedAt: new Date().toISOString(),
                  totalWeeks: ann.totalWeeks,
                  blocks: ann.blocks.map((b) => ({ startWeek: b.startWeek, weeks: b.weeks, mode: b.mode })),
                }),
              );
              window.dispatchEvent(new CustomEvent('he-strength-annual-updated', { detail: ann }));
            } catch {}
          }
        }
      } catch {
        annualSaveFailed = true;
      }
      // Итоговое сообщение — по факту записи. Раньше тут стояло безусловное «✦ План собран»,
      // и честное предупреждение (ставилось выше) затиралось этим же кадром.
      // Тот же принцип — с годом: его провал не должен исчезнуть под «собрано».
      const annualNote = annualFailed
        ? L(' · ⚠ год не собран (пустая история планов)', ' · ⚠ year not built (empty plan history)')
        : annualSaveFailed
          ? L(' · ⚠ год не сохранён (нет места в хранилище)', ' · ⚠ year not saved (no storage space)')
          : annualSyncNote;
      if (saved) {
        setMsg(L(`✦ План собран${annualNote}`, `✦ Plan built${annualNote}`));
        clearMsgLater(annualFailed || annualSaveFailed || annualSyncNote.startsWith(' · ⚠') ? 4500 : 2200);
      } else {
        setMsg(
          L(
            `⚠ План собран, но НЕ сохранён (нет места в хранилище) — после перезагрузки пропадёт${annualNote}`,
            `⚠ Plan built, but NOT saved (no storage space) — it will be lost after reload${annualNote}`,
          ),
        );
        clearMsgLater(4500);
      }
      setStep('plan');
      setHasSpecPrev(false); // новый id плана — старый снапшот stale, откат его честно отклонит
      setHasSMSpecPrev(false); // то же для волны СМ-коррекции
      try {
        sessionStorage.removeItem(SM_INJECT_PREV_KEY);
      } catch {}
    } catch (e) {
      // P0: движок вправе отказать (гейт daily-max, неизвестный цикл) — раньше
      // ошибка уходила в unhandled rejection: пользователь видел лишь «⏳» и тишину.
      const msg = e instanceof Error ? e.message : String(e);
      try {
        console.warn('[SS build]', msg);
      } catch {}
      setMsg(`⛔ ${msg}`);
      clearMsgLater(4600);
    } finally {
      setBuilding(false);
    }
  };

  // Spec-блок хаба opt-in: встраивает коррекции слабых фаз в СОБРАННЫЙ план
  // (волна сетов из taSpecTargets + предпочитаемые ⭐). Только по клику —
  // авто-инъекция при сборке была бы деструктивна. Снапшот до вставки.
  const handleApplySpecBlock = () => {
    if (!plan || !weakPoints.length || !taBridge.specTargets?.length) {
      setMsg(
        L(
          '⚠ Спец-блок не из чего строить — нужен план + слабые фазы + недели хаба',
          '⚠ Nothing to build the special block from — a plan + weak phases + hub weeks are required',
        ),
      );
      clearMsgLater(2500);
      return;
    }
    try {
      snapshotTAPlanForInject();
    } catch {
      /* noop */
    }
    let r;
    try {
      const protocols = buildSpecProtocols(weakPoints, taBridge.prefCorr, taBridge.causes, equipment, mobility);
      const targetSetsByWeek = taBridge.specTargets!.map((t) => Object.fromEntries(weakPoints.map((wp) => [wp, t])));
      const weekIdxs = (plan.weeksData || []).map((_: any, i: number) => i);
      r = injectTAWeakPoints(plan, weakPoints as WLWeakPoint[], {
        weekIdxs,
        preferredCorr: taBridge.prefCorr ?? {},
        protocols,
        targetSetsByWeek,
        workMax,
      });
    } catch {
      setMsg(
        L('⚠ Ошибка вставки спец-блока — план не тронут', '⚠ Special block insertion error — the plan is untouched'),
      );
      clearMsgLater(2500);
      return;
    }
    if (!r.injected) {
      setMsg(
        L(
          `⊘ Спец-блок не вставлен (бюджет-скип: ${r.skippedBudget}, дубли: ${r.skippedDup})`,
          `⊘ Special block not inserted (budget skip: ${r.skippedBudget}, duplicates: ${r.skippedDup})`,
        ),
      );
      clearMsgLater(3000);
      return;
    }
    let ok = false;
    try {
      const p2 = recomputePlaceholderField({ ...r.plan, rationale: [...(r.plan.rationale || []), ...r.notes] });
      setPlan(p2);
      ok = saveStrengthSportPlan(p2);
      setHasSpecPrev(true);
    } catch {
      /* noop */
    }
    setMsg(
      ok
        ? L(
            `✓ Спец-блок встроен: коррекций ${r.injected} (нед: ${r.plan.weeksData.length})`,
            `✓ Special block embedded: ${r.injected} corrections (wks: ${r.plan.weeksData.length})`,
          )
        : L(
            '⚠ Спец-блок встроен, но НЕ сохранён (нет места в хранилище) — пропадёт при перезагрузке',
            '⚠ Special block embedded, but NOT saved (no storage space) — it will be lost on reload',
          ),
    );
    clearMsgLater(3000);
  };

  // SM-C5: волна СМ-коррекции во все недели (opt-in, по клику — авто-сборка шьёт только нед 1).
  // Снапшот до вставки, бюджет/дедуп/делод честно по каждой неделе.
  const handleApplySMCorrective = () => {
    const smTb = taBridge as any;
    if (!plan || !weakPoints.length) {
      setMsg(
        L(
          '⚠ Волну не из чего строить — нужен план + слабые фазы из СМ-хаба',
          '⚠ Nothing to build the wave from — a plan + weak phases from the strongman hub are required',
        ),
      );
      clearMsgLater(2500);
      return;
    }
    try {
      const snap = snapshotSMPlanForInject(plan);
      sessionStorage.setItem(SM_INJECT_PREV_KEY, JSON.stringify({ id: (plan as any).id ?? null, plan: snap }));
    } catch {
      /* noop */
    }
    let r;
    try {
      const weekIdxs = (plan.weeksData || [])
        .map((_: any, i: number) => i)
        .filter((i: number) => !(plan.weeksData[i] as any)?.deload);
      // O2: фильтры зала хаба приоритетнее своих (см. авто-путь выше).
      const hubEquip =
        Array.isArray(smTb?.smCorrEquipment) && smTb.smCorrEquipment.length ? smTb.smCorrEquipment : null;
      const protocols = buildSMSpecProtocols(
        weakPoints,
        smTb?.smPrefCorr ?? null,
        smTb?.smWeakCauses ?? null,
        hubEquip ?? equipment,
        mobility,
      );
      // SM-C6: понедельные сеты волны хаба (позиция среди рабочих недель → сеты 3-3-4-4…).
      const waveArr: number[] | null = smTb?.smWaveSets ?? null;
      const targetSetsByWeek: Record<number, Record<string, number>> = {};
      if (waveArr && waveArr.length) {
        weekIdxs.forEach((wi: number, k: number) => {
          const s = waveArr[Math.min(k, waveArr.length - 1)];
          targetSetsByWeek[wi] = Object.fromEntries(weakPoints.map((wp: string) => [wp, s]));
        });
      }
      r = injectSMWeakPoints(
        plan,
        weakPoints as any,
        {
          weekIdxs,
          preferredCorr: smTb?.smPrefCorr ?? {},
          protocols,
          unilateralBoost: smTb?.smUnilateral ?? {},
          targetSetsByWeek,
          workMax,
        } as any,
      );
    } catch {
      setMsg(L('⚠ Ошибка вставки волны — план не тронут', '⚠ Wave insertion error — the plan is untouched'));
      clearMsgLater(2500);
      return;
    }
    if (!r.injected) {
      setMsg(
        L(
          `⊘ Волна не вставлена (бюджет-скип: ${r.skippedBudget}, дубли: ${r.skippedDup})`,
          `⊘ Wave not inserted (budget skip: ${r.skippedBudget}, duplicates: ${r.skippedDup})`,
        ),
      );
      clearMsgLater(3000);
      return;
    }
    let ok = false;
    try {
      const p2 = recomputePlaceholderField({ ...r.plan, rationale: [...(r.plan.rationale || []), ...r.notes] });
      setPlan(p2);
      ok = saveStrengthSportPlan(p2);
      setHasSMSpecPrev(true);
    } catch {
      /* noop */
    }
    setMsg(
      ok
        ? L(
            `✓ Волна коррекции встроена: ${r.injected} (нед: ${r.plan.weeksData.length})`,
            `✓ Correction wave embedded: ${r.injected} (wks: ${r.plan.weeksData.length})`,
          )
        : L(
            '⚠ Волна коррекции встроена, но НЕ сохранена (нет места в хранилище) — пропадёт при перезагрузке',
            '⚠ Correction wave embedded, but NOT saved (no storage space) — it will be lost on reload',
          ),
    );
    clearMsgLater(3000);
  };

  // Откат волны СМ-коррекции (тот же снапшот; id сверяется — пересборка инвалидирует).
  const handleRollbackSMCorrective = () => {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(SM_INJECT_PREV_KEY);
    } catch {
      /* noop */
    }
    if (!raw) {
      setHasSMSpecPrev(false);
      setMsg(L('⚠ Откатывать нечего — волны не было', '⚠ Nothing to roll back — there was no wave'));
      clearMsgLater(2500);
      return;
    }
    let ok = false;
    try {
      const snap = JSON.parse(raw);
      const curId = (plan as any)?.id ?? null;
      if (snap?.id !== curId) {
        try {
          sessionStorage.removeItem(SM_INJECT_PREV_KEY);
        } catch {}
        setHasSMSpecPrev(false);
        setMsg(
          L(
            '⚠ План пересобран после вставки — откат отклонён',
            '⚠ Plan was rebuilt after insertion — rollback rejected',
          ),
        );
        clearMsgLater(2500);
        return;
      }
      const p2 = recomputePlaceholderField(rollbackSMPlanInject(snap.plan));
      setPlan(p2);
      ok = saveStrengthSportPlan(p2);
      try {
        sessionStorage.removeItem(SM_INJECT_PREV_KEY);
      } catch {}
    } catch {
      setMsg(L('⚠ Ошибка отката — план не тронут', '⚠ Rollback error — the plan is untouched'));
      clearMsgLater(2500);
      return;
    }
    setHasSMSpecPrev(false);
    setMsg(
      ok
        ? L('↩ Волна коррекции откачена', '↩ Correction wave rolled back')
        : L(
            '⚠ Откат применён, но НЕ сохранён (нет места в хранилище)',
            '⚠ Rollback applied, but NOT saved (no storage space)',
          ),
    );
    clearMsgLater(2500);
  };

  // Откат вставки спец-блока (тот же снапшот, что снимает handleApplySpecBlock и хаб).
  const handleRollbackSpec = () => {
    let ok = false;
    try {
      ok = rollbackTAPlanInject();
    } catch {
      /* noop */
    }
    if (!ok) {
      setHasSpecPrev(false);
      setMsg(
        L(
          '⚠ Откатывать нечего или план пересобран после вставки',
          '⚠ Nothing to roll back or the plan was rebuilt after insertion',
        ),
      );
      clearMsgLater(2500);
      return;
    }
    try {
      const raw = localStorage.getItem(TA_PLAN_KEY);
      if (raw) setPlan(JSON.parse(raw));
    } catch {
      /* noop */
    }
    setHasSpecPrev(false);
    setMsg(L('↩ Спец-блок откачен', '↩ Special block rolled back'));
    clearMsgLater(2500);
  };

  const updateEx = (
    wkIdx: number,
    day: number,
    exId: string,
    patch: Partial<{ weight: number; reps: string; rir: number }>,
    occurrence?: number,
  ) => {
    // Валидация — ДО setPlan: updater-функция должна оставаться чистой
    // (никаких setState/сообщений внутри неё).
    if (patch.weight != null && (patch.weight < 0 || patch.weight > 500)) {
      setMsg(L('⚠ Вес 0–500', '⚠ Weight 0–500'));
      clearMsgLater(1800);
      return;
    }
    if (patch.rir != null && (patch.rir < 0 || patch.rir > 5)) {
      setMsg('⚠ RIR 0–5');
      clearMsgLater(1800);
      return;
    }
    planEditDirty.current = true;
    setPlan((prev) => {
      if (!prev) return prev;
      const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
      const wk = copy.weeksData[wkIdx];
      if (!wk) return prev;
      const sess = wk.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      // Волна 18: occurrence — 0-based вхождение id в сессии; без него — первое (как раньше).
      const matches = sess.exercises.filter((e) => e.id === exId);
      const ex =
        occurrence == null
          ? matches[0]
          : Number.isInteger(Number(occurrence)) && Number(occurrence) >= 0
            ? matches[Number(occurrence)]
            : undefined;
      if (!ex) return prev;
      if (patch.weight != null) {
        ex.weight = patch.weight;
        // % ПМ — ОТНОСИТЕЛЬНО собственной строки (её вес / её %), а не по цепочке
        // догадок «id упражнения → чей максимум взять базой»: жим лога больше не
        // считает базой жим лёжа, махи/икры/предплечья не считают базой 100 кг.
        // Нет осмысленной пары (вес,%) — pct остаётся как был: честное «не оценивается».
        const rowPct = pctForEditedWeight(pctAnchorOf(ex.workSets), patch.weight);
        ex.workSets = ex.workSets.map((s) => ({ ...s, weight: patch.weight!, pct: rowPct ?? s.pct }));
        if (rowPct != null) (ex as any).pct = rowPct;
      }
      if (patch.reps != null) {
        ex.reps = patch.reps;
        const [a, b] = patch.reps.split('-').map((n) => parseInt(n, 10));
        const avg = Math.round(((a || 5) + (b || a || 5)) / 2);
        ex.workSets = ex.workSets.map((s) => ({ ...s, reps: avg }));
      }
      if (patch.rir != null) {
        ex.rir = patch.rir;
        ex.workSets = ex.workSets.map((s) => ({ ...s, rir: patch.rir! }));
      }
      // Сводка упражнения/недели — из фактических workSets: правка одного
      // поля не должна оставлять старые totalSets/totalTonnage.
      if (Array.isArray(ex.workSets)) ex.sets = ex.workSets.length;
      const weights = (ex.workSets || []).map((s) => Number(s.weight)).filter((v) => Number.isFinite(v));
      if (weights.length) ex.weight = Math.max(...weights);
      recomputeWeekTotals(wk);
      // Карточки mock/заявок читают производные поля плана — пересобрать их
      // после правки сета, иначе показывают старые веса.
      const next = refreshStrengthSportDerived(copy);
      // Волна 21 (B-8): ручная правка делает снимок buildWarnings устаревшим.
      next.buildWarningsStale = true;
      return next;
    });
  };

  const updateSet = (
    wkIdx: number,
    day: number,
    exId: string,
    setIdx: number,
    patch: Partial<{ weight: number; reps: number; rir: number; distanceM: number; timeCapS: number }>,
    occurrence?: number,
  ) => {
    // Валидация диапазонов ДО setPlan (updater чистый; как updateEx): при отбрасывании/
    // клампе показываем понятное сообщение, а не молча меняем значение.
    if (patch.weight != null && (patch.weight < 0 || patch.weight > 600)) {
      setMsg(L('⚠ Вес 0–600', '⚠ Weight 0–600'));
      clearMsgLater(1800);
      return;
    }
    if (patch.reps != null && (patch.reps < 1 || patch.reps > 20)) {
      setMsg(L('⚠ Повторы 1–20', '⚠ Reps 1–20'));
      clearMsgLater(1800);
      return;
    }
    if (patch.rir != null && (patch.rir < 0 || patch.rir > 5)) {
      setMsg('⚠ RIR 0–5');
      clearMsgLater(1800);
      return;
    }
    if ((patch as any).distanceM != null && ((patch as any).distanceM < 5 || (patch as any).distanceM > 100)) {
      setMsg(L('⚠ Дистанция 5–100 м', '⚠ Distance 5–100 m'));
      clearMsgLater(1800);
      return;
    }
    if ((patch as any).timeCapS != null && ((patch as any).timeCapS < 10 || (patch as any).timeCapS > 300)) {
      setMsg(L('⚠ Лимит 10–300 с', '⚠ Time limit 10–300 s'));
      clearMsgLater(1800);
      return;
    }
    planEditDirty.current = true;
    setPlan((prev) => {
      if (!prev) return prev;
      const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
      const wk = copy.weeksData[wkIdx];
      const sess = wk?.sessions.find((s) => s.day === day);
      const matches = sess ? sess.exercises.filter((e) => e.id === exId) : [];
      const ex =
        occurrence == null
          ? matches[0]
          : Number.isInteger(Number(occurrence)) && Number(occurrence) >= 0
            ? matches[Number(occurrence)]
            : undefined;
      if (!ex || !ex.workSets[setIdx]) return prev;
      if (patch.weight != null) {
        if (patch.weight < 0 || patch.weight > 600) return prev;
        // База % ПМ — первый осмысленный сет (вес+%) ДО правки. Пересчитываем
        // проценты ВСЕХ подходов от неё, а не только правленого: иначе строка
        // показывает новый вес при старых % и ломает экспорт/валидацию.
        const anchor = pctAnchorOf(ex.workSets);
        const singlePct = editedSetPct(ex.workSets[setIdx], patch.weight);
        (ex.workSets[setIdx] as any).weight = patch.weight;
        if (anchor) {
          for (const ws of ex.workSets) {
            const pct = pctForEditedWeight(anchor, Number(ws.weight));
            if (pct != null) (ws as any).pct = pct;
          }
        } else if (singlePct != null) {
          (ex.workSets[setIdx] as any).pct = singlePct;
        }
        // ex.weight — максимум рабочих подходов, а не среднее: строка плана
        // заявляет верхнюю нагрузку упражнения (как её понимает спортсмен).
        const weights = ex.workSets.map((s) => Number(s.weight)).filter((v) => Number.isFinite(v));
        if (weights.length) ex.weight = Math.max(...weights);
      }
      if (patch.reps != null) (ex.workSets[setIdx] as any).reps = Math.max(1, Math.min(20, patch.reps));
      if (patch.rir != null) (ex.workSets[setIdx] as any).rir = Math.max(0, Math.min(5, patch.rir));
      if ((patch as any).distanceM != null)
        (ex.workSets[setIdx] as any).distanceM = Math.max(5, Math.min(100, (patch as any).distanceM));
      if ((patch as any).timeCapS != null)
        (ex.workSets[setIdx] as any).timeCapS = Math.max(10, Math.min(300, (patch as any).timeCapS));
      ex.sets = ex.workSets.length;
      recomputeWeekTotals(wk);
      // Карточки mock/заявок читают производные поля плана — пересобрать их
      // после правки сета, иначе показывают старые веса.
      const next = refreshStrengthSportDerived(copy);
      // Волна 21 (B-8): ручная правка делает снимок buildWarnings устаревшим.
      next.buildWarningsStale = true;
      return next;
    });
  };
  const moveEx = (wkIdx: number, day: number, exId: string, dir: -1 | 1, occurrence?: number) => {
    planEditDirty.current = true;
    setPlan((prev) => {
      if (!prev) return prev;
      const copy: StrengthSportPlan = JSON.parse(JSON.stringify(prev));
      const sess = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      // Волна 18: occurrence — 0-based вхождение id в сессии; без него — первое (как раньше).
      const hitIdx: number[] = [];
      sess.exercises.forEach((e, i) => {
        if (e.id === exId) hitIdx.push(i);
      });
      const idx =
        occurrence == null
          ? (hitIdx[0] ?? -1)
          : Number.isInteger(Number(occurrence)) && Number(occurrence) >= 0
            ? (hitIdx[Number(occurrence)] ?? -1)
            : -1;
      if (idx < 0) return prev;
      const nIdx = idx + dir;
      if (nIdx < 0 || nIdx >= sess.exercises.length) return prev;
      const tmp = sess.exercises[idx];
      sess.exercises[idx] = sess.exercises[nIdx];
      sess.exercises[nIdx] = tmp;
      // Волна 21 (B-8): ручная перестановка делает снимок buildWarnings устаревшим.
      copy.buildWarningsStale = true;
      return copy;
    });
  };
  const exportToUserProgram = () => {
    if (!plan) return;
    if (demoBlocked) {
      setMsg(
        L(
          '⚠ Подтвердите демо-веса — план на placeholder-базе',
          '⚠ Confirm the demo weights — the plan is on a placeholder base',
        ),
      );
      clearMsgLater(2400);
      return;
    }
    // Каноническая модель UserProgram собирается в движке (юнит-тест без React):
    // раньше объект был «своей» формы, `isUserProgramShape` его отвергал, запись в
    // библиотеку не происходила вообще, а UI рапортовал успех.
    const prog = buildUserProgramFromStrengthPlan(plan);
    if (!prog) {
      setMsg(
        L('⚠ В плане нет тренировочных дней — сохранять нечего', '⚠ The plan has no training days — nothing to save'),
      );
      clearMsgLater(2600);
      return;
    }
    const saved = trySaveUserProgram(prog);
    if (!saved.ok) {
      setMsg(
        saved.reason === 'invalid'
          ? L('⚠ Не сохранено: программа в неверном формате', '⚠ Not saved: the program has an invalid format')
          : L('⚠ Не сохранено: нет места в хранилище', '⚠ Not saved: no storage space'),
      );
      clearMsgLater(2500);
    } else {
      setMsg(L('✦ Экспортировано в библиотеку', '✦ Exported to the library'));
      clearMsgLater(2200);
    }
    try {
      localStorage.setItem('he_last_strength_program', JSON.stringify(prog));
    } catch {}
    void copyText(JSON.stringify(prog, null, 2)).then((copied) => {
      if (!copied && saved.ok) {
        setMsg(
          L(
            '✦ Экспортировано в библиотеку · ⚠ JSON не скопирован в буфер',
            '✦ Exported to the library · ⚠ JSON not copied to the clipboard',
          ),
        );
        clearMsgLater(2600);
      }
    });
  };

  const handleMedleyChange = (id: string, patch: { distanceM?: number; timeCapS?: number }) => {
    if (!plan) return;
    // Считаем обновлённый план вне updater (StrictMode зовёт updater дважды) и
    // сохраняем до setPlan: при отказе хранилища UI не показывает несохранённое.
    let refreshed: StrengthSportPlan | null = null;
    let nextPreview: { id: string; label: string; distanceM: number; timeCapS: number }[] | null = null;
    let nextTouchedOut: Record<string, { distanceM?: boolean; timeCapS?: boolean }> | null = null;
    try {
      const copy: any = JSON.parse(JSON.stringify(plan));
      const contestIds = contestMedleyImplementIds(copy.inputSnapshot);
      let matchedEx: any = null;
      for (const wk of copy.weeksData || []) {
        for (const sess of (wk.sessions || []).filter((s: any) => s?.sessionTag === 'event_day')) {
          for (const ex of (sess.exercises || []).filter((e: any) => e?.id === id)) {
            applyMedleyPreviewLabel(ex, patch.distanceM, patch.timeCapS);
            if (!matchedEx) matchedEx = ex;
          }
          // Комментарий медли пересчитываем по ФАКТИЧЕСКИМ workSets всей группы сессии
          // (сумма дистанций, max cap, имена через →), а не regex-заменой одного поля.
          recomputeMedleyComment(sess.exercises || [], contestIds);
        }
      }
      // Per-row состояние хука: правка после сборки должна попасть в повторную сборку.
      let foundRow = false;
      let rows = medleyPreview.map((e) => {
        if (e.id !== id) return e;
        foundRow = true;
        return {
          ...e,
          ...(patch.distanceM != null ? { distanceM: patch.distanceM } : {}),
          ...(patch.timeCapS != null ? { timeCapS: patch.timeCapS } : {}),
        };
      });
      if (!foundRow) {
        const ws0 = matchedEx?.workSets?.[0] || {};
        const dist = patch.distanceM ?? (Number(ws0.distanceM) || 0);
        const cap = patch.timeCapS ?? (Number(ws0.timeCapS) || 60);
        rows.push({ id, label: matchedEx?.name || id, distanceM: dist, timeCapS: cap });
      }
      // Порядок строк — как в PlanView (event_day: carries 0..2, stone 0..1): первый
      // carry/medleyPreview соответствует первому слайдеру плана, а не дефолтному порядку.
      try {
        const eventDay = copy.weeksData?.[0]?.sessions?.find((s: any) => s?.sessionTag === 'event_day');
        if (eventDay && Array.isArray(eventDay.exercises)) {
          const stoneIds = ['atlas_stone_load', 'sandbag_load', 'stone_lift', 'sandbag_shoulder', 'keg_toss'];
          const planOrderIds = [
            ...eventDay.exercises
              .filter((e: any) => e && MEDLEY_CARRY_IDS.includes(e.id))
              .slice(0, 2)
              .map((e: any) => String(e.id)),
            ...eventDay.exercises
              .filter((e: any) => e && stoneIds.includes(e.id))
              .slice(0, 1)
              .map((e: any) => String(e.id)),
          ];
          if (planOrderIds.length) {
            const byId = new Map(rows.map((e) => [e.id, e]));
            const ordered: typeof rows = [];
            for (const pid of planOrderIds) {
              const row = byId.get(pid);
              if (row) {
                ordered.push(row);
                byId.delete(pid);
              }
            }
            for (const r of rows) {
              if (byId.has(r.id)) {
                ordered.push(r);
                byId.delete(r.id);
              }
            }
            rows = ordered;
          }
        }
      } catch {
        /* порядок не критичен — оставляем строки как есть */
      }
      nextPreview = rows;
      const nextTouched: Record<string, { distanceM?: boolean; timeCapS?: boolean }> = {
        ...(medleyTouched || {}),
        [id]: {
          ...(medleyTouched?.[id] || {}),
          ...(patch.distanceM != null ? { distanceM: true } : {}),
          ...(patch.timeCapS != null ? { timeCapS: true } : {}),
        },
      };
      nextTouchedOut = nextTouched;
      // В снапшот пишем только реально переопределённые строки/поля (без дефолтов
      // и без legacy medleyPreview — иначе reload превращал бы дефолты в «правки»).
      const medleyEvents = rows
        .map((row) => {
          const t = nextTouched[row.id];
          if (!t || (!t.distanceM && !t.timeCapS)) return null;
          return {
            id: row.id,
            ...(t.distanceM ? { distanceM: row.distanceM } : {}),
            ...(t.timeCapS ? { timeCapS: row.timeCapS } : {}),
          };
        })
        .filter((r): r is { id: string; distanceM?: number; timeCapS?: number } => !!r);
      const snapPrev: any =
        copy.inputSnapshot && typeof copy.inputSnapshot === 'object' && !Array.isArray(copy.inputSnapshot)
          ? { ...copy.inputSnapshot }
          : {};
      delete snapPrev.medleyPreview;
      if (medleyEvents.length) snapPrev.medleyEvents = medleyEvents;
      else delete snapPrev.medleyEvents;
      copy.inputSnapshot = snapPrev;
      refreshed = refreshStrengthSportDerived(copy) as StrengthSportPlan;
    } catch {
      setMsg(L('⚠ Правка не сохранена', '⚠ Edit not saved'));
      clearMsgLater(2400);
      return;
    }
    if (!refreshed) return;
    // Волна 21 (B-8): ручная правка медли делает снимок buildWarnings устаревшим.
    refreshed.buildWarningsStale = true;
    const ok = saveStrengthSportPlan(refreshed);
    if (!ok) {
      setMsg(L('⚠ Правка не сохранена (квота)', '⚠ Edit not saved (quota)'));
      clearMsgLater(2400);
      return;
    }
    planEditDirty.current = true;
    setPlan(refreshed);
    if (nextPreview) {
      medleyPreviewRef.current = nextPreview;
      setMedleyPreview(nextPreview);
    }
    if (nextTouchedOut) setMedleyTouched(nextTouchedOut);
  };

  // W4A: лента шагов строится по видимым шагам режима (quick 3 / normal 7 / pro 8),
  // а не фиксированным списком из 7. Подписи в «Быстром» — Старт/Сборка/План.
  const stepList: Step[] = visibleStepsForWorkMode(workMode);
  const stepIndex = Math.max(1, stepList.indexOf(step) + 1);
  const stepLabel = (s: Step): string => L(quickStepLabel(s, workMode));
  const nextVisibleStep = (s: Step): Step | null => {
    const i = stepList.indexOf(s);
    return i >= 0 && i + 1 < stepList.length ? stepList[i + 1] : null;
  };
  const prevVisibleStep = (s: Step): Step | null => {
    const i = stepList.indexOf(s);
    return i > 0 ? stepList[i - 1] : null;
  };
  const modeColor =
    mode === 'weightlifting'
      ? 'var(--ss-wl, var(--accent, #00e68a))'
      : mode === 'strongman'
        ? ACCENT_STRONG
        : ACCENT_HYBRID;
  const modeSoft =
    mode === 'weightlifting'
      ? 'var(--ss-wl-soft, rgba(0,230,138,0.12))'
      : mode === 'strongman'
        ? 'var(--ss-strong-soft, rgba(245,158,11,0.12))'
        : 'var(--ss-hybrid-soft, rgba(59,130,246,0.12))';
  const modeBorder =
    mode === 'weightlifting'
      ? 'var(--ss-wl-border, rgba(0,230,138,0.35))'
      : mode === 'strongman'
        ? 'var(--ss-strong-border, rgba(245,158,11,0.35))'
        : 'var(--ss-hybrid-border, rgba(59,130,246,0.35))';
  const modeGrad = mode === 'weightlifting' ? ACCENT_GRAD : mode === 'strongman' ? STRONG_GRAD : ACCENT_GRAD;
  // План без плана показывает CTA-пустышку со сборкой — лочим только качество.
  const needsPlan = (s: Step) => s === 'quality' && !plan;
  const exportLocked = !plan && !annual;

  const go = (s: Step) => {
    buzzStep();
    setStep(s);
  };
  const goStep = (s: string) => go(s as Step);
  // W3A-int: профиль для гейтов каталога из текущего состояния мастера (без выдуманных полей).
  const catalogGateProfile: StrengthSportGateProfile = React.useMemo(
    () => ({
      injuries,
      excludedExercises: excludedExercises.length ? excludedExercises : undefined,
      mobilityRestrictions: mobility,
      equipment,
      level,
      age,
      sex,
      cycleConsent,
      acwrZone: acwr?.zone ?? null,
      weightCutKg: Number(weightCutKg) > 0 ? Number(weightCutKg) : undefined,
      allowExotic: allowExotic || undefined,
      avoidAxialLoad: avoidAxialLoad || undefined,
    }),
    [
      injuries,
      excludedExercises,
      mobility,
      equipment,
      level,
      age,
      sex,
      cycleConsent,
      acwr,
      weightCutKg,
      allowExotic,
      avoidAxialLoad,
    ],
  );
  /** W3A-int: «Мои планы» — отдельный вид; «Назад» возвращает туда, откуда открыли. */
  const openSavedView = () => {
    if (entryPath !== 'saved') savedReturnRef.current = entryPath;
    setEntryPath('saved');
  };
  const closeSavedView = () => {
    setEntryPath(savedReturnRef.current || 'home');
  };
  /** Библиотека упражнений — верхнеуровневый экран; возврат туда, откуда открыли. */
  const openLibraryView = () => {
    if (entryPath !== 'library') libraryReturnRef.current = entryPath;
    setEntryPath('library');
  };
  const closeLibraryView = () => {
    setEntryPath(libraryReturnRef.current || 'home');
  };
  /** W7B (TP-B-10): открыть каталог с запоминанием, куда вернуться (home / мастер). */
  const openCatalogFrom = (source: 'home' | 'builder') => {
    catalogReturnRef.current = source;
    setEntryPath('catalog');
  };
  const backToPaths = () => {
    setEntryPath('home');
    if (!plan) setStep('params');
  };
  /** W3A-int: «Адаптировать под себя» из каталога → мастер на шаге «Сплит» с выбранным циклом. */
  const handleCatalogAdapt = (item: StrengthSportProgramCatalogItem) => {
    if (item.runner !== 'ss-cycle' || !item.canBuild || !item.canAdapt) return;
    const nextCycleId = item.cycleId ?? item.id.replace(/^ss:/, '');
    const tpl = nextCycleId ? getSSCycleById(nextCycleId) : undefined;
    if (!tpl) return;
    setCycleId(nextCycleId);
    if (tpl.meta.mode !== mode) setMode(tpl.meta.mode as any);
    // P2 (ревью): кнопка «Адаптировать под себя» включает adapt (иначе кнопка молча
    // строила faithful); пользователь может переключить режим на шаге «Сплит».
    setCycleMode('adapt');
    if (Number.isFinite(item.weeks) && item.weeks > 0) setWeeks(item.weeks);
    if (Number.isFinite(item.sessionsPerWeek) && item.sessionsPerWeek > 0) setDays(item.sessionsPerWeek);
    setCatalogBasis({ cycleId: nextCycleId, title: item.title });
    setEntryPath('builder');
    setStep('split');
    setMsg(
      L(
        `Основа: «${item.title}» — режим adapt (можно переключить на шаге Сплит)`,
        `Based on: “${item.title}” — adapt mode (can be switched on the Split step)`,
      ),
    );
    clearMsgLater(4200);
  };
  const handleOpenPharma = () => {
    setMsg(
      L(
        '💊 Раздел «Фарма» — вкладка «Фарма» на главной',
        '💊 The “Pharma” section is the “Pharma” tab on the home screen',
      ),
    );
    clearMsgLater(2600);
  };
  /** W3A-int: загрузка плана из библиотеки (export-шаг и вид «Мои планы»). */
  const handleLibraryLoad = (loaded: StrengthSportPlan): boolean => {
    setPlan(loaded);
    const ok = saveStrengthSportPlan(loaded);
    try {
      applyPlanSnapshot(loaded, {
        weeks: Number(loaded.weeks),
        days: Number((loaded as any).weeksData?.[0]?.sessions?.length),
      });
    } catch {}
    setStep('plan');
    setEntryPath('builder');
    setMsg(
      ok
        ? L('План загружен из библиотеки', 'Plan loaded from the library')
        : L('⚠ Загружен, но не сохранён (квота)', '⚠ Loaded, but not saved (quota)'),
    );
    clearMsgLater(2400);
    return ok;
  };
  const handleLibraryDeleted = (id: string) => {
    // Удалён текущий план: убираем его из состояния, чтобы правки/эффект сохранения не «воскресили» его.
    if (!plan || plan.id !== id) return;
    planEditDirty.current = false;
    setPlan(null);
    setDemoAckId(null);
    try {
      if (readDemoAckKey() === id) localStorage.removeItem(SS_DEMO_ACK_KEY);
    } catch {}
    setHasSpecPrev(false);
    setHasSMSpecPrev(false);
    setExpandedWeek(0);
    try {
      sessionStorage.removeItem(SM_INJECT_PREV_KEY);
    } catch {}
  };
  /** Причина блокировки шага — показывается в шапке пилюли и во флеше,
   *  чтобы «не нажимается» не выглядело поломкой. */
  const stepLockReason = (s: string): string | null => {
    const st = s as Step;
    if (st === 'export' && exportLocked) {
      return L('Сначала собери план или год', 'Build a plan or year first');
    }
    if (needsPlan(st)) return L('Сначала собери план', 'Build a plan first');
    return null;
  };
  const stepDefs = stepList.map((id) => ({ id, label: stepLabel(id) }));
  const renderStepNav = () => (
    <div style={PLANNER_STEP_NAV_WRAP}>
      <PlannerStepNav
        dataNav="ss"
        steps={stepDefs}
        groups={stepGroupsForWorkMode(workMode)}
        active={step}
        onSelect={(id) => go(id as Step)}
        lockReason={stepLockReason}
        flash={setMsg}
      />
    </div>
  );
  const renderNavRow = (prev: Step | null, next: Step | null, nextLabel?: string) => (
    <div data-ss="wizard-nav" style={{ display: 'flex', gap: 8 }}>
      {prev && (
        <button type="button" onClick={() => go(prev)} style={{ ...T_BTN_GHOST, flex: 1 }}>
          {L('← Назад', '← Back')}
        </button>
      )}
      {next && (
        <button type="button" onClick={() => go(next)} style={{ ...T_BTN, flex: 1.4 }}>
          {nextLabel || `${L('Далее →', 'Next →')} ${stepLabel(next)}`}
        </button>
      )}
    </div>
  );

  /** Волна 5: «Начать заново» — сброс текущего плана/года/сезона (параметры и библиотека остаются). */
  const handleResetAll = () => {
    setPlan(null);
    setAnnual(null);
    setSeasonPlan(null);
    try {
      localStorage.removeItem('he_strength_sport_plan_v1');
    } catch {}
    try {
      localStorage.removeItem('he_strength_annual_v1');
    } catch {}
    try {
      clearSeasonPlan();
    } catch {}
    try {
      localStorage.removeItem('he_ss_prog_hash_v1');
    } catch {}
    try {
      localStorage.removeItem('he_strength_annual_sync_v1');
    } catch {}
    setResetAsk(false);
    setStep('params');
    setMsg(L('План и сезон сброшены — параметры сохранены', 'Plan and season reset — parameters kept'));
    clearMsgLater(2400);
  };
  /**
   * Волна 6: quick-start пресеты параметров («заготовка, не рекомендация»).
   * Меняют только параметры плана (режим/цель/уровень/объём/методика/волна/цикл);
   * ПМ, даты, пол/возраст, травмы, оборудование, контест и время сессий не трогаются.
   */
  const applyQuickStart = (id: SSQuickStartId) => {
    const preset = SS_QUICK_STARTS.find((p) => p.id === id);
    if (!preset) return;
    const patch = buildSSQuickStartPatch(id);
    if (patch.mode) setMode(patch.mode);
    if (patch.goal) setGoal(patch.goal);
    if (patch.level) setLevel(patch.level);
    if (typeof patch.weeks === 'number') setWeeks(patch.weeks);
    if (typeof patch.days === 'number') setDays(patch.days);
    if (patch.methodology) setMethodology(patch.methodology);
    if (patch.dupMode) setDupMode(patch.dupMode);
    if (patch.intensityTech) setIntensityTech(patch.intensityTech);
    if (patch.volumeWaveScope) setVolumeWaveScope(patch.volumeWaveScope);
    if (patch.waveMode) setWaveMode(patch.waveMode);
    if (typeof patch.volumeWavePct === 'number') setVolumeWavePct(patch.volumeWavePct);
    if (patch.waveByLift) setWaveByLift({ ...patch.waveByLift });
    if (typeof patch.autoDeload === 'boolean') setAutoDeload(patch.autoDeload);
    if (typeof patch.conditioningDay === 'boolean') setConditioningDay(patch.conditioningDay);
    if (typeof patch.cycleId === 'string') setCycleId(patch.cycleId);
    setMsg(
      L(
        `⚡ Пресет «${preset.label}» применён — проверьте ПМ и дату`,
        `⚡ Preset “${preset.label}” applied — check 1RMs and the date`,
      ),
    );
    clearMsgLater(2800);
  };
  /**
   * W4A: какие скрытые в целевом режиме поля отличаются от дефолтов — для баннера
   * «скрыто, но продолжает действовать» при понижении режима. Не сбрасывает значения:
   * они остаются в state и применяются при следующей сборке.
   */
  const hiddenNonDefaultFor = (target: StrengthSportWorkMode): string[] => {
    const out: string[] = [];
    const waveByLiftAny = Object.values(waveByLift || {}).some((v) => Number(v) > 0);
    if (target === 'quick' || target === 'normal') {
      if (methodology !== 'compound_first') {
        out.push(
          L(
            `порядок: ${methodology === 'pre_exhaust' ? 'предутомление' : 'постутомление'}`,
            `order: ${methodology === 'pre_exhaust' ? 'pre-exhaustion' : 'post-exhaustion'}`,
          ),
        );
      }
      if (dupMode !== 'off') {
        out.push(
          L(
            `DUP: ${dupMode === 'heavy_light' ? 'тяж/лёгк' : 'волна'}`,
            `DUP: ${dupMode === 'heavy_light' ? 'heavy/light' : 'wave'}`,
          ),
        );
      }
      if (intensityTech !== 'none') out.push(L('кластеры', 'clusters'));
      if (volumeWavePct > 0) out.push(L(`волна ±${volumeWavePct}%`, `wave ±${volumeWavePct}%`));
      if (waveMode !== 'all' || waveByLiftAny) out.push(L('волна по лифтам', 'per-lift wave'));
      if (volumeWaveScope !== 'all') out.push(L('область волны', 'wave scope'));
      if (blockModel !== 'strong5') out.push(L(`блочная модель: ${blockModel}`, `block model: ${blockModel}`));
      if (rpeCap !== 9.5) out.push(L(`RPE-кап ${rpeCap}`, `RPE cap ${rpeCap}`));
      if (deadliftGrip !== 'overhand') out.push(L(`хват: ${deadliftGrip}`, `grip: ${deadliftGrip}`));
      if (weightClass) out.push(L(`весовая категория: ${weightClass}`, `weight class: ${weightClass}`));
      if (taperWeeks !== 1) out.push(L(`тейпер: ${taperWeeks} нед`, `taper: ${taperWeeks} wks`));
      if (cycleId && cycleMode !== 'faithful') out.push(L('цикл: adapt', 'cycle: adapt'));
      if (outsideEnabled) out.push(L('вне зала учтено', 'outside-gym load counted'));
      if (femalePhaseMode !== 'off') out.push(L('женский фазовый режим', 'female phase mode'));
      if (mastersVolPct > 0) {
        out.push(L(`мастерс-объём −${mastersVolPct}%`, `masters volume −${mastersVolPct}%`));
      }
      if (weightCutKg && Number(weightCutKg) > 0) {
        out.push(L(`весогонка −${weightCutKg} кг`, `weight cut −${weightCutKg} kg`));
      }
      if (Number(entryTotalKg) > 0) {
        out.push(L(`entry total ${entryTotalKg} кг`, `entry total ${entryTotalKg} kg`));
      }
    }
    if (target === 'quick') {
      if (conditioningDay === false) out.push(L('день ОФП выкл', 'GPP day off'));
      if (autoDeload === false) out.push(L('авто-делод выкл', 'auto-deload off'));
      if (weakPoints.length > 0)
        out.push(L(`слабые точки (${weakPoints.length})`, `weak points (${weakPoints.length})`));
      if (excludedExercises.length > 0) {
        out.push(L(`исключения (${excludedExercises.length})`, `exclusions (${excludedExercises.length})`));
      }
      if (favoriteExercises.length > 0) {
        out.push(L(`предпочтения (${favoriteExercises.length})`, `preferences (${favoriteExercises.length})`));
      }
      if (sessionDurationCapMin != null) {
        out.push(L(`лимит сессии ${sessionDurationCapMin} мин`, `session limit ${sessionDurationCapMin} min`));
      }
      if (allowExotic) out.push(L('экзотические упражнения', 'exotic exercises'));
      if (avoidAxialLoad) out.push(L('избегать осевой нагрузки', 'avoid axial load'));
      if (tireFixedMass) out.push(L('покрышка: фиксированная масса', 'tire: fixed mass'));
      if (bodyweightCapability.pullUpsStrict || bodyweightCapability.dipsStrict) {
        out.push(L('своё тело: подтягивания/брусья', 'bodyweight: pull-ups/dips'));
      }
    }
    return out.filter(Boolean);
  };
  /** W4A: переключение режима — не сбрасывает шаг/черновик/план и не запускает сборку. */
  const handleSelectWorkMode = (raw: StrengthSportWorkMode) => {
    const next = normalizeSsWorkMode(raw);
    const prev = workMode;
    setQuickPresetAsk(null);
    const rank: Record<StrengthSportWorkMode, number> = { quick: 0, normal: 1, pro: 2 };
    if (next === 'pro') {
      setHiddenNotice(null);
    } else if (next !== prev && rank[next] < rank[prev]) {
      setHiddenNotice({ mode: next, fields: hiddenNonDefaultFor(next) });
    } else if (next !== prev) {
      setHiddenNotice(null);
    }
    setWorkMode(next);
    if (next !== prev) {
      setMsg(
        L(
          `Режим мастера: ${SS_WORK_MODE_LABELS_RU[next]} — введённые значения сохранены`,
          `Work mode: ${next === 'quick' ? 'Quick' : next === 'normal' ? 'Normal' : 'Pro'} — entered values are kept`,
        ),
      );
      clearMsgLater(2200);
    }
  };
  /** Волна 5: deep-link в хабы тренировки (`training-open-tab` слушает TrainingScreen). */
  const openTrainingTab = (detail: string) => {
    try {
      window.dispatchEvent(new CustomEvent('training-open-tab', { detail }));
    } catch {}
  };
  // Волна 5: «Готовность к сборке» — чек-лист до сборки (не блокирует кнопку сборки).
  const readinessCycleRanked = cycleId ? rankedCycles.find((r) => r.cycle.meta.id === cycleId) : undefined;
  const readinessChecks =
    step === 'split'
      ? buildSSReadinessChecks({
          mode,
          workMax: workMax as any,
          userWorkMaxKeys,
          cycleId: cycleId || null,
          cycleBlocked: readinessCycleRanked?.blocked || null,
          cycleTitle:
            readinessCycleRanked?.cycle.meta.title || (cycleId ? getSSCycleById(cycleId)?.meta.title || null : null),
          startDate,
          competitionDate,
          hasContest: !!(contest && Array.isArray((contest as any).events) && (contest as any).events.length > 0),
          safety: painSafety,
          pedSubstancesCount: pedSubstances.length,
          hasLabMultiplier: false,
        })
      : [];
  /** Волна 6: autofix готовности — сброс цикла или даты пика (честные действия без выдуманных значений). */
  const handleReadinessFix = (fix: { id: SSSReadinessFixId; label: string }) => {
    const res = applySSReadinessFix(
      {
        mode,
        workMax: workMax as any,
        userWorkMaxKeys,
        cycleId: cycleId || null,
        cycleBlocked: readinessCycleRanked?.blocked || null,
        cycleTitle:
          readinessCycleRanked?.cycle.meta.title || (cycleId ? getSSCycleById(cycleId)?.meta.title || null : null),
        startDate,
        competitionDate,
        hasContest: !!(contest && Array.isArray((contest as any).events) && (contest as any).events.length > 0),
      },
      fix.id,
    );
    if (res.ok) {
      if (res.patch.cycleId !== undefined) setCycleId(res.patch.cycleId);
      if (res.patch.competitionDate !== undefined) setCompetitionDate(res.patch.competitionDate);
      setMsg('✓ ' + res.text);
    } else {
      setMsg('⚠ ' + res.text);
    }
    clearMsgLater(2400);
  };
  /** Волна 16: применить профиль зала (набор оборудования) к текущему инвентарю. */
  const { applyGymProfile, saveCurrentGymProfile, confirmDeleteGymProfile } = createStrengthSportGymProfileHandlers({
    equipment,
    setEquipment,
    gymProfiles,
    setGymProfiles,
    gymProfileName,
    setGymProfileName,
    setGymDeleteConfirmId,
    setMsg,
    clearMsgLater,
  });
  const athleteSummary = L(
    `${sex === 'male' ? 'М' : 'Ж'} · ${bodyweight}кг · ${age} лет${acwr ? ` · ACWR ${acwr.ratio}` : ''}`,
    `${sex === 'male' ? 'M' : 'F'} · ${bodyweight}kg · ${age} yrs${acwr ? ` · ACWR ${acwr.ratio}` : ''}`,
  );
  const methodologySummary = L(
    `${methodology === 'compound_first' ? 'База первой' : methodology === 'pre_exhaust' ? 'Предутомление' : 'Постутомление'} · ${dupMode === 'off' ? 'DUP выкл' : dupMode === 'heavy_light' ? 'Тяж/лёг' : 'Волна'} · ${intensityTech === 'none' ? 'чисто' : 'кластер'} · ${cycleId && cycleMode !== 'adapt' ? 'цикл faithful: волна выкл' : waveMode === 'byLift' ? 'волна по лифтам' : volumeWavePct > 0 ? `волна ±${volumeWavePct}%` : 'объём ровный'}`,
    `${methodology === 'compound_first' ? 'Compound first' : methodology === 'pre_exhaust' ? 'Pre-exhaustion' : 'Post-exhaustion'} · ${dupMode === 'off' ? 'DUP off' : dupMode === 'heavy_light' ? 'Heavy/light' : 'Wave'} · ${intensityTech === 'none' ? 'pure' : 'cluster'} · ${cycleId && cycleMode !== 'adapt' ? 'faithful cycle: wave off' : waveMode === 'byLift' ? 'per-lift wave' : volumeWavePct > 0 ? `wave ±${volumeWavePct}%` : 'even volume'}`,
  );
  const renderDemoBanner = () =>
    hasPlaceholderWorkMax ? (
      <div data-ss="demo-banner">
        <InfoBanner tone="warn">
          {L('⚠ Демо-веса: не введены ПМ:', '⚠ Demo weights: 1RMs not entered:')} {placeholderWorkMax.join(', ')}{' '}
          {L(
            '— веса от placeholder-базы 60/80/100/120; план не персональный.',
            '— weights from the 60/80/100/120 placeholder base; the plan is not personal.',
          )}
        </InfoBanner>
      </div>
    ) : null;
  const toggleDemoAck = (planId: string) => {
    const acked = demoAckId === planId || readDemoAckKey() === planId;
    const next = acked ? null : planId;
    setDemoAckId(next);
    try {
      if (next) localStorage.setItem(SS_DEMO_ACK_KEY, next);
      else localStorage.removeItem(SS_DEMO_ACK_KEY);
    } catch {}
  };
  const renderDemoAck = () =>
    plan && hasPlaceholderWorkMax ? (
      <div style={{ marginTop: 8 }}>
        <ChipToggle
          active={demoAckId === plan.id || demoAckStored}
          onClick={() => toggleDemoAck(plan.id)}
          ariaLabel={L('Понимаю, что план на демо-весах', 'I understand the plan uses demo weights')}
        >
          {L('Понимаю, что план на демо-весах', 'I understand the plan uses demo weights')}
        </ChipToggle>
      </div>
    ) : null;
  const renderWeightCutProtocol = () =>
    weightCutProto ? (
      <div
        data-ss="weight-cut-protocol"
        style={{
          fontSize: 12,
          color: 'var(--text, #f8fafc)',
          background: 'var(--surface-2, #181d26)',
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          borderRadius: 12,
          padding: '10px 12px',
          lineHeight: 1.5,
        }}
      >
        <div style={{ fontWeight: 800, marginBottom: 4 }}>
          {L('⚖️ Весогонка: −', '⚖️ Weight cut: −')}
          {String(weightCutProto.targetLossKg ?? '')}
          {L(' кг ·', ' kg ·')}{' '}
          {weightCutWeighInType === 'same_day_2h'
            ? L('взвешивание за 2 ч до старта (IWF TCRR 2025)', 'weigh-in 2 h before the start (IWF TCRR 2025)')
            : L('взвешивание накануне', 'weigh-in the day before')}
        </div>
        {weightCutWarnings.length ? (
          <ul data-ss="weight-cut-warnings" style={{ margin: '4px 0 4px 16px', padding: 0 }}>
            {weightCutWarnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        ) : (
          <div>{L('В пределах базовых порогов.', 'Within basic thresholds.')}</div>
        )}
        <div style={{ opacity: 0.85, marginTop: 4 }}>
          {L(
            'Образовательная информация, не медицинская рекомендация; согласуйте с тренером/врачом.',
            'Educational information, not medical advice; consult a coach/doctor.',
          )}
        </div>
      </div>
    ) : null;

  // W3A-int: два пути — каталог готовых программ и «Мои планы» показываются отдельными
  // видами (без ленты шагов мастера); состояние мастера/черновик сохраняются.
  if (entryPath === 'catalog') {
    return (
      <div
        className={isNativeApp() ? 'train-strong ss-apk ath-scope' : 'train-strong ath-scope'}
        data-ss="root"
        data-entry-path="catalog"
        style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
      >
        <div style={PLANNER_HEAD_BAR}>
          <span style={PLANNER_HEAD_TITLE}>
            {mode === 'weightlifting'
              ? L('🏋️ Тяжёлая атлетика — PRO', '🏋️ Olympic Weightlifting — PRO')
              : mode === 'strongman'
                ? L('🪨 Силовой экстрим — PRO', '🪨 Strongman — PRO')
                : L('🔀 Гибрид — PRO', '🔀 Hybrid — PRO')}
          </span>
          <StrengthSportLocaleToggle />
        </div>
        <StrengthProgramCatalogScreen
          profile={catalogGateProfile}
          onBack={() => setEntryPath(catalogReturnRef.current === 'builder' ? 'builder' : 'home')}
          onOpenSaved={openSavedView}
          onPickForAdapt={handleCatalogAdapt}
        />
      </div>
    );
  }
  if (entryPath === 'library') {
    return (
      <div
        className={isNativeApp() ? 'train-strong ss-apk ath-scope' : 'train-strong ath-scope'}
        data-ss="root"
        data-entry-path="library"
        style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
      >
        <div style={PLANNER_HEAD_BAR}>
          <span style={PLANNER_HEAD_TITLE}>
            {mode === 'weightlifting'
              ? L('🏋️ Тяжёлая атлетика — PRO', '🏋️ Olympic Weightlifting — PRO')
              : mode === 'strongman'
                ? L('🪨 Силовой экстрим — PRO', '🪨 Strongman — PRO')
                : L('🔀 Гибрид — PRO', '🔀 Hybrid — PRO')}
          </span>
          <StrengthSportLocaleToggle />
        </div>
        <StrengthExerciseLibraryScreen onBack={closeLibraryView} />
      </div>
    );
  }
  if (entryPath === 'saved') {
    return (
      <div
        className={isNativeApp() ? 'train-strong ss-apk ath-scope' : 'train-strong ath-scope'}
        data-ss="root"
        data-entry-path="saved"
        style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
      >
        <div style={PLANNER_HEAD_BAR}>
          <span style={PLANNER_HEAD_TITLE}>{L('📋 Мои планы', '📋 My plans')}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <StrengthSportLocaleToggle />
            <button
              type="button"
              data-ss="saved-back"
              aria-label={L('Назад', 'Back')}
              onClick={closeSavedView}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('← Назад', '← Back')}
            </button>
          </div>
        </div>
        <StrengthPlansLibraryCard defaultOpen onLoad={handleLibraryLoad} onDeleted={handleLibraryDeleted} />
      </div>
    );
  }

  return (
    /* Корень — 1-в-1 с ББ-авто: без своих отступов и maxWidth, их даёт
       хост окна конструктора (.tp-cbody). Иначе лента на телефоне уже ББ. */
    <div
      className={isNativeApp() ? 'train-strong ss-apk ath-scope' : 'train-strong ath-scope'}
      data-ss="root"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
    >
      <style>{`input[type="range"]{ -webkit-appearance:none; appearance:none; height:8px; border-radius:999px; background:var(--surface-2, #181d26); border:1px solid var(--border-subtle, rgba(255,255,255,0.08)); }
        input[type="range"]::-webkit-slider-thumb{ -webkit-appearance:none; width:26px; height:26px; border-radius:50%; background:${modeColor}; border:3px solid var(--text, #f8fafc); box-shadow:0 1px 3px rgba(0,0,0,0.3); cursor:pointer; }
        input[type="range"]::-moz-range-thumb{ width:22px; height:22px; border-radius:50%; background:${modeColor}; border:3px solid var(--text, #f8fafc); cursor:pointer; }
        input[type="date"]{ color-scheme: dark; }`}</style>

      {/* Шапка и лента шагов — те же токены, что в ББ-авто. */}
      <div style={PLANNER_HEAD_BAR}>
        <span style={PLANNER_HEAD_TITLE}>
          {mode === 'weightlifting'
            ? L('🏋️ Тяжёлая атлетика — PRO', '🏋️ Olympic Weightlifting — PRO')
            : mode === 'strongman'
              ? L('🪨 Силовой экстрим — PRO', '🪨 Strongman — PRO')
              : L('🔀 Гибрид — PRO', '🔀 Hybrid — PRO')}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Badge color={modeColor} bg={modeSoft} border={modeBorder}>
            {stepIndex}/{stepList.length} · {stepLabel(step)}
          </Badge>
          <StrengthSportLocaleToggle />
          {workMode !== 'quick' &&
            SS_QUICK_STARTS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-ss={`quick-${p.id}`}
                aria-label={L(
                  `Пресет «${p.label}» — заготовка параметров, не рекомендация`,
                  `Preset “${p.label}” — a parameter template, not a recommendation`,
                )}
                title={p.note}
                onClick={() => setQuickPresetAsk(p.id)}
                style={{
                  ...BTN_SMALL,
                  minHeight: 44,
                  padding: '8px 10px',
                  fontSize: 12,
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
                }}
              >
                ⚡ {p.label}
              </button>
            ))}
          <button
            type="button"
            data-ss="open-saved"
            aria-label={L('Открыть мои планы', 'Open my plans')}
            onClick={openSavedView}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              padding: '8px 12px',
              fontSize: 12,
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
            }}
          >
            {L('📋 Мои планы', '📋 My plans')}
          </button>
          <button
            type="button"
            data-ss="open-library"
            aria-label={L('Открыть библиотеку упражнений', 'Open the exercise library')}
            onClick={openLibraryView}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              padding: '8px 12px',
              fontSize: 12,
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
            }}
          >
            {L('📚 Библиотека', '📚 Library')}
          </button>
          <button
            type="button"
            data-ss="reset-all"
            aria-label={L(
              'Начать заново — сбросить текущий план, год и сезон',
              'Start over — reset the current plan, year and season',
            )}
            onClick={() => setResetAsk(true)}
            style={{
              ...BTN_SMALL,
              minHeight: 44,
              padding: '8px 12px',
              fontSize: 12,
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
            }}
          >
            {L('🔄 Начать заново', '🔄 Start over')}
          </button>
        </div>
      </div>
      {/* W4A: режимы «Быстрый / Обычный / Про» — ось глубины UI; план и введённые значения не сбрасываются. */}
      <div
        data-ss="work-mode"
        role="group"
        aria-label={L('Режим работы', 'Work mode')}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
      >
        {SS_WORK_MODES.map((id) => {
          const active = workMode === id;
          return (
            <button
              key={id}
              type="button"
              data-ss={`work-mode-${id}`}
              aria-pressed={active}
              aria-label={L(
                `Режим работы: ${SS_WORK_MODE_LABELS_RU[id]}`,
                `Work mode: ${id === 'quick' ? 'Quick' : id === 'normal' ? 'Normal' : 'Pro'}`,
              )}
              onClick={() => handleSelectWorkMode(id)}
              style={{
                ...BTN_SMALL,
                minHeight: 44,
                padding: '8px 6px',
                fontSize: 12,
                fontWeight: 800,
                width: '100%',
                minWidth: 0,
                ...(active
                  ? {
                      background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                      border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                      color: 'var(--text, #f8fafc)',
                    }
                  : {
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text-secondary, rgba(248,250,252,0.82))',
                    }),
              }}
            >
              {L(SS_WORK_MODE_LABELS_RU[id], id === 'quick' ? 'Quick' : id === 'normal' ? 'Normal' : 'Pro')}
            </button>
          );
        })}
      </div>
      <div
        data-ss="work-mode-note"
        role="status"
        aria-live="polite"
        style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}
      >
        {L(SS_WORK_MODE_NOTE_RU[workMode])}
      </div>
      {workMode !== 'quick' && (
        <div data-ss="quick-starts-note" style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>
          {SS_QUICK_STARTS.map((p) => quickStartNote(p.id))
            .filter(Boolean)
            .join(' ')}
        </div>
      )}
      {resetAsk && (
        <div
          data-ss="reset-confirm"
          role="group"
          aria-label={L('Подтверждение сброса плана, года и сезона', 'Confirm reset of the plan, year and season')}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--surface-2, #181d26)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
            {L(
              'Сбросить текущий план, год и сезон? Параметры мастера сохранятся.',
              'Reset the current plan, year and season? Wizard parameters will be kept.',
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-ss="reset-yes"
              aria-label={L('Да, сбросить план, год и сезон', 'Yes, reset the plan, year and season')}
              onClick={handleResetAll}
              style={{ ...BTN_SMALL, minHeight: 44, background: 'rgba(255,59,48,0.16)', color: '#ff6b60' }}
            >
              {L('Да, сбросить', 'Yes, reset')}
            </button>
            <button
              type="button"
              data-ss="reset-no"
              aria-label={L('Отмена — оставить план и сезон', 'Cancel — keep the plan and season')}
              onClick={() => setResetAsk(false)}
              style={{ ...BTN_SMALL, minHeight: 44 }}
            >
              {L('Отмена', 'Cancel')}
            </button>
          </div>
        </div>
      )}
      {workMode !== 'quick' &&
        quickPresetAsk &&
        (() => {
          const preset = SS_QUICK_STARTS.find((p) => p.id === quickPresetAsk);
          if (!preset) return null;
          return (
            <div
              data-ss="quick-preset-confirm"
              role="group"
              aria-label={L('Подтверждение заготовки параметров', 'Confirm the parameter template')}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                {L(`Применить заготовку «${preset.label}»?`, `Apply the “${preset.label}” template?`)}{' '}
                {L('Перезапишет выбранные недели/дни/цикл', 'It will overwrite the selected weeks/days/cycle')}
                {cycleId ? L(' (текущий цикл будет снят)', ' (the current cycle will be removed)') : ''}.
                {L(
                  ' ПМ, даты, травмы и оборудование не меняются.',
                  ' 1RMs, dates, injuries and equipment are unchanged.',
                )}
              </div>
              <div style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>{preset.note}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-ss="quick-preset-apply"
                  aria-label={L(`Применить заготовку «${preset.label}»`, `Apply the “${preset.label}” template`)}
                  onClick={() => {
                    applyQuickStart(preset.id);
                    setQuickPresetAsk(null);
                  }}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                >
                  {L('Применить', 'Apply')}
                </button>
                <button
                  type="button"
                  data-ss="quick-preset-cancel"
                  aria-label={L('Отмена — не менять параметры', 'Cancel — do not change parameters')}
                  onClick={() => setQuickPresetAsk(null)}
                  style={{ ...BTN_SMALL, minHeight: 44 }}
                >
                  {L('Отмена', 'Cancel')}
                </button>
              </div>
            </div>
          );
        })()}
      {hiddenNotice && workMode !== 'pro' && (
        <div data-ss="hidden-settings-notice" role="status" aria-live="polite">
          <InfoBanner tone="info" live={false}>
            <div style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
              {L('Скрыто, но продолжает действовать:', 'Hidden, but still active:')}{' '}
              {hiddenNotice.fields.length
                ? hiddenNotice.fields.join(' · ')
                : L(
                    'не-дефолтных скрытых значений нет — действуют значения по умолчанию.',
                    'no non-default hidden values — the defaults are active.',
                  )}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
              <button
                type="button"
                data-ss="work-mode-show-all"
                aria-label={L('Показать все настройки — включить режим Про', 'Show all settings — enable Pro mode')}
                onClick={() => {
                  setHiddenNotice(null);
                  handleSelectWorkMode('pro');
                }}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('Показать все настройки', 'Show all settings')}
              </button>
              <button
                type="button"
                data-ss="hidden-settings-dismiss"
                aria-label={L('Понятно — скрыть уведомление', 'Got it — hide the notice')}
                onClick={() => setHiddenNotice(null)}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                {L('Понятно', 'Got it')}
              </button>
            </div>
          </InfoBanner>
        </div>
      )}
      {step === 'params' && plan && entryPath === 'home' && (
        <div
          data-ss="plan-continue-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 12px',
            borderRadius: 14,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'var(--surface-2, #181d26)',
          }}
        >
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)', lineHeight: 1.35 }}>
              {L(
                `Продолжить сохранённый план: ${plan.weeks} нед · ${plan.patternId}`,
                `Continue saved plan: ${plan.weeks} wks · ${plan.patternId}`,
              )}
            </div>
            <div style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.45 }}>
              {L(
                'План уже собран и сохранён на устройстве — откройте недели или начните тренировку.',
                'The plan is already built and saved on this device — open weeks or start a workout.',
              )}
            </div>
          </div>
          <button
            type="button"
            data-ss="continue-plan"
            aria-label={L('Открыть сохранённый план', 'Open the saved plan')}
            onClick={() => setStep('plan')}
            style={{ ...BTN_SMALL, minHeight: 44 }}
          >
            {L('▶ Продолжить план', '▶ Continue plan')}
          </button>
        </div>
      )}
      {step === 'params' && !plan && entryPath === 'home' && (
        <StrengthTwoPathsHome
          onPickCatalog={() => openCatalogFrom('home')}
          onPickBuilder={() => setEntryPath('builder')}
          onOpenSaved={openSavedView}
          onOpenLibrary={openLibraryView}
        />
      )}
      {entryPath === 'builder' && !plan && step !== 'plan' && (
        <div style={{ display: 'flex' }}>
          <button
            type="button"
            data-ss="back-to-paths"
            aria-label={L('Выбрать другой путь', 'Choose another path')}
            onClick={backToPaths}
            style={{ ...BTN_SMALL, minHeight: 44 }}
          >
            {L('← Выбрать другой путь', '← Choose another path')}
          </button>
        </div>
      )}
      <div data-ss="steps">{renderStepNav()}</div>

      {/* Статусная строка режима — без отдельной карточки: карточки начинаются
          с шагов, как в ББ-авто (единый плотный каркас планировщиков). */}
      <div data-ss="hero" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ ...ROW, justifyContent: 'space-between', gap: 8 }}>
          <div style={{ ...ROW, gap: 6 }}>
            {plan && (
              <Badge color={modeColor} bg={modeSoft} border={modeBorder} icon="📋">
                {L(`План ${plan.weeks}нед`, `Plan ${plan.weeks}wks`)} · {plan.patternId}
              </Badge>
            )}
            {(taBridge.attempts ||
              taBridge.sinclair ||
              taBridge.specWeeks != null ||
              taBridge.causes ||
              taBridge.fvr ||
              (taBridge.correctiveDetail?.length ?? 0) > 0) && (
              <Badge color="#7dd3fc" bg="rgba(56,189,248,0.10)" border="rgba(56,189,248,0.18)">
                📥 {L('ТА-хаб', 'WL hub')}
                {taBridge.attempts?.snatch?.length || taBridge.attempts?.cj?.length
                  ? L(' · заявки', ' · attempts')
                  : ''}
                {taBridge.sinclair ? ` · Sinclair ${taBridge.sinclair.value}` : ''}
                {taBridge.sinclair?.qm != null ? ` · QM ${taBridge.sinclair.qm}` : ''}
                {taBridge.specWeeks != null
                  ? L(` · спец ${taBridge.specWeeks}нед`, ` · special ${taBridge.specWeeks}wks`)
                  : ''}
                {taBridge.causes
                  ? L(
                      ` · причины ${Object.keys(taBridge.causes).length}`,
                      ` · causes ${Object.keys(taBridge.causes).length}`,
                    )
                  : ''}
                {taBridge.fvr ? ` · FvR ${taBridge.fvr.snatchTh}` : ''}
                {taBridge.correctiveDetail?.length
                  ? L(
                      ` · коррекция ${taBridge.correctiveDetail.length}`,
                      ` · correction ${taBridge.correctiveDetail.length}`,
                    )
                  : ''}
              </Badge>
            )}
            {((taBridge as any).smPrefCorr || (taBridge as any).smCorrectiveDetail?.length) && (
              <Badge color="#f5b04c" bg="rgba(245,158,11,0.10)" border="rgba(245,158,11,0.18)">
                📥 {L('СМ-хаб', 'Strongman hub')}
                {(taBridge as any).smPrefCorr ? ` · ⭐ ${Object.keys((taBridge as any).smPrefCorr).length}` : ''}
                {(taBridge as any).smCorrectiveDetail?.length
                  ? L(
                      ` · коррекция ${(taBridge as any).smCorrectiveDetail.length}`,
                      ` · correction ${(taBridge as any).smCorrectiveDetail.length}`,
                    )
                  : ''}
              </Badge>
            )}
            {plan && weakPoints.length > 0 && (taBridge.specTargets?.length ?? 0) > 0 && (
              <button
                type="button"
                data-ss="apply-spec"
                onClick={handleApplySpecBlock}
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 999,
                  border: '1px solid rgba(56,189,248,0.35)',
                  background: 'rgba(56,189,248,0.14)',
                  color: '#7dd3fc',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                📥{' '}
                {L(
                  `Спец-блок (${taBridge.specTargets!.length} нед)`,
                  `Special block (${taBridge.specTargets!.length} wks)`,
                )}
              </button>
            )}
            {plan && hasSpecPrev && (
              <button
                type="button"
                data-ss="rollback-spec"
                onClick={handleRollbackSpec}
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 999,
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {L('↩ Откат спец-блока', '↩ Roll back special block')}
              </button>
            )}
            {plan &&
              weakPoints.length > 0 &&
              ((taBridge as any).smPrefCorr || (taBridge as any).smCorrectiveDetail?.length) && (
                <button
                  type="button"
                  data-ss="apply-sm-corrective"
                  onClick={handleApplySMCorrective}
                  style={{
                    minHeight: 44,
                    padding: '10px 14px',
                    borderRadius: 999,
                    border: '1px solid rgba(245,158,11,0.35)',
                    background: 'rgba(245,158,11,0.14)',
                    color: '#f5b04c',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  🌊 {L(`Волна коррекции (${weakPoints.length} фазы)`, `Correction wave (${weakPoints.length} phases)`)}
                </button>
              )}
            {plan && hasSMSpecPrev && (
              <button
                type="button"
                data-ss="rollback-sm-corrective"
                onClick={handleRollbackSMCorrective}
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 999,
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  background: 'var(--surface-2, #181d26)',
                  color: 'var(--text, #f8fafc)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {L('↩ Откат волны', '↩ Roll back wave')}
              </button>
            )}
            {outsideMetrics && (
              <Badge color="#c4b5fd" bg="rgba(168,85,247,0.10)" border="rgba(168,85,247,0.18)">
                {L(`Вне зала ×${outsideMetrics.volumeMultiplier}`, `Outside gym ×${outsideMetrics.volumeMultiplier}`)}
              </Badge>
            )}
            {acwr && (
              <Badge
                color={
                  acwr.zone === 'dangerous'
                    ? '#fecaca'
                    : acwr.zone === 'caution'
                      ? '#fde68a'
                      : acwr.zone === 'caution'
                        ? '#fde68a'
                        : '#86efac'
                }
                bg={
                  acwr.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.12)'
                    : acwr.zone === 'caution'
                      ? 'rgba(245,158,11,0.12)'
                      : 'rgba(0,230,138,0.08)'
                }
                border={
                  acwr.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.22)'
                    : acwr.zone === 'caution'
                      ? 'rgba(245,158,11,0.22)'
                      : 'rgba(0,230,138,0.16)'
                }
              >
                ACWR {acwr.ratio} · {L(ruLabel(ZONE_RU, acwr.zone))}
              </Badge>
            )}
            {hrv && (
              <Badge
                color={hrv.zone === 'dangerous' ? '#fecaca' : hrv.zone === 'caution' ? '#fde68a' : '#86efac'}
                bg={
                  hrv.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.12)'
                    : hrv.zone === 'caution'
                      ? 'rgba(245,158,11,0.12)'
                      : 'rgba(0,230,138,0.08)'
                }
                border={
                  hrv.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.22)'
                    : hrv.zone === 'caution'
                      ? 'rgba(245,158,11,0.22)'
                      : 'rgba(0,230,138,0.16)'
                }
              >
                HRV {hrv.ewma ?? hrv.last} {L('мс', 'ms')} · {hrv.zone}
              </Badge>
            )}
          </div>
          {msg && (
            <span
              data-ss="msg"
              role={step === 'plan' ? undefined : 'status'}
              aria-live={step === 'plan' ? undefined : 'polite'}
              style={{
                ...PLANNER_FLASH,
                marginBottom: 0,
                fontSize: 11,
                color: modeColor,
                background: modeSoft,
                border: `1px solid ${modeBorder}`,
              }}
            >
              {msg}
            </span>
          )}
        </div>
      </div>

      {/* Mobile lazy: только активный шаг монтируется (step==='params' &&) — 1/4 DOM, 60% меньше памяти на мобильном, как CardioUI */}
      {step === 'params' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!workModeChosen && (
            <div
              data-ss="work-mode-onboarding"
              role="group"
              aria-label={L('Выберите режим работы мастера', 'Choose the wizard work mode')}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                padding: '12px',
                borderRadius: 14,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                {L('Выберите режим работы', 'Choose the work mode')}
              </div>
              <div style={{ fontSize: 12.5, color: TEXT_2, opacity: 0.9, lineHeight: 1.45 }}>
                {L(
                  'Меняется только глубина мастера — введённые значения и план не сбрасываются. Переключить можно в любой момент в шапке.',
                  'Only the wizard depth changes — entered values and the plan are not reset. You can switch at any time in the header.',
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {SS_WORK_MODE_ONBOARDING.map((card) => {
                  const cardTitle = L(
                    card.title,
                    card.id === 'quick' ? 'Quick' : card.id === 'normal' ? 'Normal' : 'Pro',
                  );
                  const cardDesc = L(
                    card.desc,
                    card.id === 'quick'
                      ? '3 steps + mini safety screen; the rest are sensible defaults.'
                      : card.id === 'normal'
                        ? 'Full wizard with hints and recommended values.'
                        : 'All parameters, tools, sources and evidence.',
                  );
                  return (
                    <button
                      key={card.id}
                      type="button"
                      data-ss={`work-mode-onboarding-${card.id}`}
                      aria-label={L(`Режим «${card.title}»: ${card.desc}`, `Mode “${cardTitle}”: ${cardDesc}`)}
                      onClick={() => handleSelectWorkMode(card.id)}
                      style={{
                        ...BTN_SMALL,
                        minHeight: 44,
                        width: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: 2,
                        padding: '10px 12px',
                        textAlign: 'left',
                        background: 'var(--surface-2, #181d26)',
                        color: 'var(--text, #f8fafc)',
                      }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 800 }}>{cardTitle}</span>
                      <span style={{ fontSize: 12, fontWeight: 500, color: TEXT_2, lineHeight: 1.45 }}>{cardDesc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <SectionCard
            icon="🎯"
            title={L('Режим и цель', 'Mode and goal')}
            subtitle={L('Подбирает сплит, тоннаж и % зоны', 'Picks the split, tonnage and % zones')}
            summary={`${L(ruLabel(MODE_RU, mode), SS_MODE_EN[mode] ?? mode)} · ${L(ruLabel(GOAL_RU, goal), SS_GOAL_EN[goal] ?? goal)} · ${L(ruLabel(LEVEL_RU, level), SS_LEVEL_EN[level] ?? level)} · ${cycleTpl ? cycleTpl.meta.weeks : weeks}${L('н', 'wk')} × ${cycleTpl ? cycleTpl.meta.sessionsPerWeek : days}${L('дн', 'd')}`}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label={L('Режим', 'Mode')}
                value={mode}
                onChange={(v) => setMode(v as any)}
                strong={mode === 'strongman'}
                hint={L(
                  'Режим задаёт пул упражнений и сплит: ТА, стронг или гибрид.',
                  'The mode sets the exercise pool and split: WL, strongman or hybrid.',
                )}
                options={[
                  {
                    id: 'weightlifting',
                    label: L('🏋️ ТА', '🏋️ WL'),
                    desc: L('рывок/толчок/присед', 'snatch/clean & jerk/squat'),
                  },
                  {
                    id: 'strongman',
                    label: L('🪨 Стронг', '🪨 Strongman'),
                    desc: L('йок/фермер/камни', 'yoke/farmers/stones'),
                  },
                  { id: 'hybrid', label: L('🔀 Гибрид', '🔀 Hybrid'), desc: L('микс', 'mix') },
                ]}
              />
              <StrengthPopupSelect
                label={L('Цель блока', 'Block goal')}
                value={goal}
                onChange={(v) => setGoal(v as any)}
                strong={mode === 'strongman'}
                hint={L(
                  'Сила — низкие повторы/высокая интенсивность; пик — тейпер к дате старта; техника — умеренный объём классики.',
                  'Strength — low reps/high intensity; peak — taper to the meet date; technique — moderate classic volume.',
                )}
                options={[
                  { id: 'strength', label: L('🏆 Сила', '🏆 Strength'), desc: 'RIR 2-3, % 75-90' },
                  { id: 'hypertrophy', label: L('💪 Масса', '💪 Mass'), desc: L('RIR 3-4, объём', 'RIR 3-4, volume') },
                  { id: 'technique', label: L('🎯 Техника', '🎯 Technique'), desc: L('RIR 4, лёгкие', 'RIR 4, light') },
                  { id: 'peaking', label: L('🏁 Пик', '🏁 Peak'), desc: 'taper, 92-97-102%' },
                  { id: 'maintenance', label: L('🛡️ Поддержание', '🛡️ Maintenance'), desc: L('минимум', 'minimum') },
                ]}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label={L('Уровень', 'Level')}
                value={level}
                onChange={(v) => setLevel(v as any)}
                options={[
                  { id: 'beginner', label: L('Новичок', 'Beginner'), desc: 'RIR 3-4' },
                  { id: 'intermediate', label: L('Средний', 'Intermediate'), desc: 'RIR 2-3' },
                  { id: 'advanced', label: L('Продвинутый', 'Advanced'), desc: 'RIR 1-2' },
                  {
                    id: 'enhanced',
                    label: L('💊 На курсе', '💊 On cycle'),
                    desc: L('объём как advanced', 'volume like advanced'),
                  },
                ]}
              />
              <StrengthPopupSelect
                label={L('Фокус зала', 'Gym focus')}
                value={focus || ''}
                onChange={(v) => setFocus((v || null) as any)}
                options={[
                  { id: '', label: L('Без фокуса — баланс', 'No focus — balanced') },
                  { id: 'snatch', label: L('⚡️ Рывок', '⚡️ Snatch') },
                  { id: 'clean', label: L('🏋️ Толчок / взятие', '🏋️ Clean & jerk') },
                  { id: 'squat', label: L('🦵 Присед', '🦵 Squat') },
                  { id: 'overhead', label: L('🪵 Жим / лог', '🪵 Press / log') },
                  { id: 'carry', label: L('🚜 Переноски', '🚜 Carries') },
                  { id: 'stone', label: L('🪨 Камни', '🪨 Stones') },
                ].filter((o) => !o.id || isSSFocusCompatible(o.id, mode))}
              />
            </div>
            <Divider />
            <GroupHeading
              icon="📅"
              text={L('Объём цикла', 'Cycle volume')}
              desc={L('Недели и частота — тоннаж и восстановление', 'Weeks and frequency — tonnage and recovery')}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Field
                label={L('Недель', 'Weeks')}
                hint={
                  cycleTpl
                    ? L(`Цикл задаёт ${cycleTpl.meta.weeks} нед`, `The cycle sets ${cycleTpl.meta.weeks} wks`)
                    : L(`${weeks} нед — мезоцикл`, `${weeks} wks — mesocycle`)
                }
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    data-ss="weeks-slider"
                    aria-label={L('Недель', 'Weeks')}
                    min={2}
                    max={16}
                    value={cycleTpl ? cycleTpl.meta.weeks : weeks}
                    disabled={!!cycleTpl}
                    onChange={(e) => setWeeks(Number(e.target.value))}
                    style={{ flex: 1, opacity: cycleTpl ? 0.55 : 1 }}
                  />
                  <Highlight color={mode === 'strongman' ? ACCENT_STRONG : ACCENT}>
                    {cycleTpl ? cycleTpl.meta.weeks : weeks}
                  </Highlight>
                </div>
              </Field>
              <Field
                label={L('Дней / нед', 'Days / wk')}
                hint={
                  cycleTpl
                    ? L(
                        `Цикл задаёт ${cycleTpl.meta.sessionsPerWeek}${cycleTpl.meta.sessionsPerWeekMax ? `–${cycleTpl.meta.sessionsPerWeekMax}` : ''} дн`,
                        `The cycle sets ${cycleTpl.meta.sessionsPerWeek}${cycleTpl.meta.sessionsPerWeekMax ? `–${cycleTpl.meta.sessionsPerWeekMax}` : ''} days`,
                      )
                    : L(`${days}× — сплит и тоннаж`, `${days}× — split and tonnage`)
                }
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="range"
                    data-ss="days-slider"
                    aria-label={L('Дней / нед', 'Days / wk')}
                    min={2}
                    max={6}
                    value={cycleTpl ? cycleTpl.meta.sessionsPerWeek : days}
                    disabled={!!cycleTpl}
                    onChange={(e) => setDays(Number(e.target.value))}
                    style={{ flex: 1, opacity: cycleTpl ? 0.55 : 1 }}
                  />
                  <Highlight color={mode === 'strongman' ? ACCENT_STRONG : ACCENT}>
                    {cycleTpl ? cycleTpl.meta.sessionsPerWeek : days}×
                  </Highlight>
                </div>
              </Field>
            </div>
            {cycleTpl && (
              <InfoBanner tone="info">
                📚 {L(`Цикл «${cycleTpl.meta.title}» задаёт`, `Cycle “${cycleTpl.meta.title}” sets`)}{' '}
                {cycleTpl.meta.weeks} {L('нед /', 'wks /')} {cycleTpl.meta.sessionsPerWeek}
                {cycleTpl.meta.sessionsPerWeekMax ? `–${cycleTpl.meta.sessionsPerWeekMax}` : ''} {L('дн', 'days')} —{' '}
                {L(
                  'слайдеры объёма заблокированы, чтобы план не разошёлся с шаблоном.',
                  'the volume sliders are locked so the plan stays consistent with the template.',
                )}
              </InfoBanner>
            )}
            <Field
              label={L('Дата старта', 'Start date')}
              hint={L(
                `${startDateLabel(startDate)} — начало недели (понедельник)`,
                `${startDateLabel(startDate)} — start of the week (Monday)`,
              )}
            >
              <input
                type="date"
                data-ss="start-date"
                aria-label={L('Дата старта', 'Start date')}
                value={startDate}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  setStartDate(mondayOfIso(v) || startDate);
                }}
                style={INPUT}
              />
            </Field>
            <div data-ss="start-date-fact" style={{ fontSize: 11, color: TEXT_2, lineHeight: 1.5 }}>
              {L('Старт:', 'Start:')} <b style={{ color: 'var(--text, #f8fafc)' }}>{startDateLabel(startDate)}</b>{' '}
              {L('· дни сессий считаются от этого понедельника', '· session days are counted from this Monday')}
            </div>
            <StrengthPopupSelect
              label="Время сессий"
              value={sessionTime}
              onChange={(v) => setSessionTime(v === 'evening' ? 'evening' : 'morning')}
              options={[
                { id: 'morning', label: L('Утро (09:00)', 'Morning (09:00)'), desc: '' },
                { id: 'evening', label: L('Вечер (18:00)', 'Evening (18:00)'), desc: '' },
              ]}
            />
          </SectionCard>

          {workMode === 'quick' && (
            <SectionCard
              icon="🛡️"
              title={L('Мини-скрин безопасности', 'Mini safety screen')}
              subtitle={L(
                '3 подтверждения до сборки · без них «Собрать план» недоступна',
                '3 confirmations before building · without them “Build plan” is unavailable',
              )}
              status={quickAcksAll ? 'ok' : 'warn'}
              summary={
                quickAcksAll
                  ? L('мини-скрин пройден', 'mini-screen passed')
                  : L(
                      `подтверждено ${(quickAcks.equip ? 1 : 0) + (quickAcks.injuries ? 1 : 0) + (quickAcks.dates ? 1 : 0)}/3`,
                      `confirmed ${(quickAcks.equip ? 1 : 0) + (quickAcks.injuries ? 1 : 0) + (quickAcks.dates ? 1 : 0)}/3`,
                    )
              }
            >
              <div data-ss="quick-safety-screen" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  data-ss="quick-ack-equip"
                  aria-pressed={quickAcks.equip}
                  aria-label={L('Оборудование: что реально доступно', 'Equipment: what is actually available')}
                  onClick={() => setQuickAcks((a) => ({ ...a, equip: !a.equip }))}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    textAlign: 'left',
                    padding: '10px 12px',
                    ...(quickAcks.equip
                      ? {
                          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                          border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                        }
                      : {}),
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                    {quickAcks.equip ? '✓' : '○'}{' '}
                    {L('Оборудование: что реально доступно', 'Equipment: what is actually available')}
                  </span>
                  <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 500, lineHeight: 1.45 }}>
                    {equipment.length
                      ? equipment.map((eq) => (EQUIP_RU as any)[eq] || eq).join(', ')
                      : L(
                          'не выбрано — доступно всё (изменить можно в «Качестве» в Обычном/Про)',
                          'none selected — everything is available (change it in “Quality” in Normal/Pro)',
                        )}
                  </span>
                </button>
                <button
                  type="button"
                  data-ss="quick-ack-injuries"
                  aria-pressed={quickAcks.injuries}
                  aria-label={L(
                    'Травмы и ограничения: что исключить или заменить',
                    'Injuries and restrictions: what to exclude or replace',
                  )}
                  onClick={() => setQuickAcks((a) => ({ ...a, injuries: !a.injuries }))}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    textAlign: 'left',
                    padding: '10px 12px',
                    ...(quickAcks.injuries
                      ? {
                          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                          border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                        }
                      : {}),
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                    {quickAcks.injuries ? '✓' : '○'}{' '}
                    {L(
                      'Травмы и ограничения: что исключить/заменить',
                      'Injuries and restrictions: what to exclude/replace',
                    )}
                  </span>
                  <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 500, lineHeight: 1.45 }}>
                    {L('Травмы:', 'Injuries:')}{' '}
                    {injuries.length
                      ? injuries
                          .map((j: any) =>
                            j && typeof j === 'object' ? j.location || j.type || L('травма', 'injury') : String(j),
                          )
                          .join(', ')
                      : L('нет', 'none')}
                    {mobility.length
                      ? L(
                          ` · мобильность: ${mobility.map((m) => (MOBILITY_RU as any)[m] || m).join(', ')}`,
                          ` · mobility: ${mobility.map((m) => SS_MOBILITY_EN[m] || m).join(', ')}`,
                        )
                      : ''}
                  </span>
                </button>
                <button
                  type="button"
                  data-ss="quick-ack-dates"
                  aria-pressed={quickAcks.dates}
                  aria-label={L('Даты: старт и пик', 'Dates: start and peak')}
                  onClick={() => setQuickAcks((a) => ({ ...a, dates: !a.dates }))}
                  style={{
                    ...BTN_SMALL,
                    minHeight: 44,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 2,
                    textAlign: 'left',
                    padding: '10px 12px',
                    ...(quickAcks.dates
                      ? {
                          background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                          border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
                        }
                      : {}),
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                    {quickAcks.dates ? '✓' : '○'} {L('Даты: старт и пик', 'Dates: start and peak')}
                  </span>
                  <span style={{ fontSize: 12, color: TEXT_2, fontWeight: 500, lineHeight: 1.45 }}>
                    {L('Старт:', 'Start:')} {startDateLabel(startDate)}
                    {competitionDate
                      ? L(` · пик: ${competitionDate}`, ` · peak: ${competitionDate}`)
                      : L(' · дата пика не задана', ' · peak date not set')}
                  </span>
                </button>
                <div
                  data-ss="quick-ack-hint"
                  role="status"
                  aria-live="polite"
                  style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
                >
                  {quickAcksAll
                    ? L('Мини-скрин пройден — можно собирать.', 'Mini-screen passed — ready to build.')
                    : L(
                        'Отметьте все 3 подтверждения — без них сборка недоступна.',
                        'Tick all 3 confirmations — building is unavailable without them.',
                      )}
                </div>
                <button
                  type="button"
                  data-ss="quick-show-all"
                  aria-label={L('Показать все настройки — включить режим Про', 'Show all settings — enable Pro mode')}
                  onClick={() => handleSelectWorkMode('pro')}
                  style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
                >
                  {L('Показать все настройки (Про)', 'Show all settings (Pro)')}
                </button>
              </div>
            </SectionCard>
          )}

          {workMode !== 'quick' && (
            <SectionCard
              icon="🧠"
              title={L('Методика и волны', 'Methodology and waves')}
              subtitle={L('Подсветка зон RIR/веса', 'RIR/weight zone highlighting')}
              collapsible
              defaultOpen={false}
              summary={methodologySummary}
              status={dupMode !== 'off' || intensityTech !== 'none' || volumeWavePct > 0 ? 'ok' : undefined}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 10 }}>
                <StrengthPopupSelect
                  label={L('Порядок', 'Order')}
                  value={methodology}
                  onChange={(v) => setMethodology(v as any)}
                  hint={L(
                    'Порядок упражнений: база первой / предутомление / постутомление — методический выбор, не доказанное превосходство.',
                    'Exercise order: compound first / pre-exhaustion / post-exhaustion — a methodological choice, not proven superiority.',
                  )}
                  options={[
                    {
                      id: 'compound_first',
                      label: L('База первой', 'Compound first'),
                      desc: L('классика', 'classics'),
                    },
                    {
                      id: 'pre_exhaust',
                      label: L('Предутомление', 'Pre-exhaustion'),
                      desc: L('изоляция → база', 'isolation → compound'),
                    },
                    {
                      id: 'post_exhaust',
                      label: L('Постутомление', 'Post-exhaustion'),
                      desc: L('база → изоляция', 'compound → isolation'),
                    },
                  ]}
                />
                <StrengthPopupSelect
                  label="DUP"
                  value={dupMode}
                  onChange={(v) => setDupMode(v as any)}
                  hint={L(
                    'DUP чередует тяжёлые/средние/лёгкие дни — вариант распределения объёма, не доказанное превосходство; см. методику.',
                    'DUP alternates heavy/medium/light days — a volume distribution option, not proven superiority; see methodology.',
                  )}
                  options={[
                    { id: 'off', label: L('Выкл', 'Off'), desc: L('одна зона', 'one zone') },
                    { id: 'heavy_light', label: L('Тяж/лёг', 'Heavy/light'), desc: L('волна', 'wave') },
                    { id: 'wave', label: L('Волна', 'Wave'), desc: L('3-волны', '3 waves') },
                  ]}
                />
                <StrengthPopupSelect
                  label={L('Техника', 'Technique')}
                  value={intensityTech}
                  onChange={(v) => setIntensityTech(v as any)}
                  hint={L(
                    'Кластер 3×1 — внутрисетовые паузы; параметр методики, эвристика приложения.',
                    'Cluster 3×1 — intra-set pauses; a methodology parameter, an app heuristic.',
                  )}
                  options={[
                    { id: 'none', label: L('Нет', 'None'), desc: L('чистые сеты', 'pure sets') },
                    { id: 'cluster', label: L('Кластер 3×1', 'Cluster 3×1'), desc: L('база', 'compound') },
                  ]}
                />
                {(!cycleId || cycleMode === 'adapt') && (
                  <>
                    <Field label={L('Волна объёма, %', 'Volume wave, %')}>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step={1}
                        aria-label={L('Волна объёма, %', 'Volume wave, %')}
                        value={volumeWavePct}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setVolumeWavePct(Number.isFinite(v) ? Math.max(0, Math.min(20, Math.round(v))) : 0);
                        }}
                        style={INPUT}
                      />
                      <div
                        data-ss-hint="1"
                        style={{
                          fontSize: 10.5,
                          color: 'var(--text, #f8fafc)',
                          opacity: 0.72,
                          lineHeight: 1.45,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {L(
                          'Волна снижает/повышает объём по неделям — параметр настройки, эвристика приложения.',
                          'The wave lowers/raises volume week by week — a setting parameter, an app heuristic.',
                        )}
                      </div>
                    </Field>
                    <StrengthPopupSelect
                      label={L('Область волны', 'Wave scope')}
                      value={volumeWaveScope}
                      onChange={(v) => setVolumeWaveScope(v as any)}
                      hint={L(
                        'Какие упражнения затронет волна объёма — параметр настройки, эвристика приложения.',
                        'Which exercises the volume wave affects — a setting parameter, an app heuristic.',
                      )}
                      options={[
                        {
                          id: 'all',
                          label: L('Вся неделя', 'Whole week'),
                          desc: L('классика + аксессуары', 'classics + accessories'),
                        },
                        {
                          id: 'classics',
                          label: L('Только классика', 'Classics only'),
                          desc: L('рывок/толчок и варианты', 'snatch/clean & jerk and variants'),
                        },
                        {
                          id: 'accessories',
                          label: L('Только аксессуары', 'Accessories only'),
                          desc: L('не трогая классику', 'without touching the classics'),
                        },
                      ]}
                    />
                    <StrengthPopupSelect
                      label="Режим волны"
                      value={waveMode}
                      onChange={(v) => setWaveMode(v === 'byLift' ? 'byLift' : 'all')}
                      hint={L(
                        'Общая амплитуда на неделю или своя по семействам лифтов — эвристика приложения.',
                        'A shared weekly amplitude or a per-lift-family one — an app heuristic.',
                      )}
                      options={[
                        {
                          id: 'all',
                          label: L('Общая', 'Shared'),
                          desc: L('одна амплитуда на неделю', 'one amplitude per week'),
                        },
                        {
                          id: 'byLift',
                          label: L('По лифтам', 'Per lift'),
                          desc: L('своя амплитуда на семейство', 'per-family amplitude'),
                        },
                      ]}
                    />
                    {waveMode === 'byLift' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        {(
                          [
                            ['snatch', L('Рывок', 'Snatch')],
                            ['cleanJerk', L('Толчок', 'Clean & jerk')],
                            ['squat', L('Присед', 'Squat')],
                            ['pull', L('Тяги', 'Pulls')],
                          ] as const
                        ).map(([k, label]) => (
                          <Field key={k} label={`${label}, %`}>
                            <input
                              type="number"
                              min={0}
                              max={20}
                              step={1}
                              aria-label={L(`Волна ${label}, %`, `Wave ${label}, %`)}
                              value={waveByLift[k]}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                setWaveByLift((st) => ({
                                  ...st,
                                  [k]: Number.isFinite(v) ? Math.max(0, Math.min(20, Math.round(v))) : 0,
                                }));
                              }}
                              style={INPUT}
                            />
                          </Field>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
              {!(cycleId && cycleMode !== 'adapt') ? (
                <div
                  style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', opacity: 0.7, lineHeight: 1.4, marginTop: 8 }}
                >
                  {L(
                    'волна: высокая / базовая / низкая неделя (+A / 0 / −A) · амплитуда — ваш параметр, не норма из литературы',
                    'wave: high / base / low week (+A / 0 / −A) · the amplitude is your setting, not a literature norm',
                  )}
                </div>
              ) : (
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    background: 'var(--surface-2, #181d26)',
                    padding: '7px 10px',
                    borderRadius: 9,
                  }}
                >
                  {L(
                    'В дословном режиме (faithful) объём держится по источнику — волна не применяется. Переключите цикл на adapt.',
                    'In faithful mode volume follows the source — the wave is not applied. Switch the cycle to adapt.',
                  )}
                </div>
              )}
            </SectionCard>
          )}

          {(ssValidation.errors.length > 0 || (paramsValidation?.errors?.length ?? 0) > 0) &&
            (() => {
              const errs = ssValidation.errors.length > 0 ? ssValidation.errors : paramsValidation!.errors;
              return (
                <div data-ss="params-validation" role="alert" aria-live="assertive">
                  <InfoBanner tone="warn" live={false}>
                    <div style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                      {L(
                        'Параметры не прошли проверку схемы — сборка не запущена:',
                        'Parameters failed schema validation — build not started:',
                      )}
                      <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                        {errs.slice(0, 3).map((e, i) => (
                          <li key={i}>{e.message}</li>
                        ))}
                      </ul>
                    </div>
                  </InfoBanner>
                </div>
              );
            })()}
          {ssValidation.warnings.length > 0 && (
            <div
              data-ss="params-validation-warnings"
              role="status"
              aria-live="polite"
              style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45, overflowWrap: 'anywhere' }}
            >
              {ssValidation.warnings.slice(0, 4).join(' · ')}
            </div>
          )}
          {renderNavRow(null, nextVisibleStep('params'))}
        </div>
      )}

      {step === 'athlete' && workMode !== 'quick' && (
        <div className="ss-pane" data-pane="athlete" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionCard
            icon="👤"
            title={L('Атлет', 'Athlete')}
            subtitle={L('Вес и возраст — % от ПМ и SINCLAIR', 'Weight and age — % of 1RM and SINCLAIR')}
            summary={athleteSummary}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label={L('Пол', 'Sex')}
                value={sex}
                onChange={(v) => setSex(v as any)}
                options={[
                  { id: 'male', label: L('Мужской', 'Male') },
                  { id: 'female', label: L('Женский', 'Female') },
                ]}
              />
              <StrengthPopupNumber
                label={L('Вес', 'Weight')}
                value={bodyweight}
                min={20}
                max={300}
                suffix={L('кг', 'kg')}
                onChange={(v) => setBodyweight(v)}
                strong={mode === 'strongman'}
              />
              <StrengthPopupNumber
                label={L('Возраст', 'Age')}
                value={age}
                min={10}
                max={100}
                onChange={(v) => setAge(v)}
                strong={mode === 'strongman'}
              />
              <Field label={L('Дата пика', 'Peak date')}>
                <input
                  type="date"
                  aria-label="Дата пика"
                  value={competitionDate}
                  onChange={(e) => setCompetitionDate(e.target.value)}
                  style={INPUT}
                />
              </Field>
            </div>
            {(mode === 'weightlifting' || mode === 'strongman') && (
              <div data-ss="weight-cut-input" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <Field label={L('Весогонка: целевая потеря, кг', 'Weight cut: target loss, kg')}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={12}
                    step={0.5}
                    value={weightCutKg}
                    onChange={(e) => setWeightCutKg(e.target.value)}
                    aria-label={L('Весогонка: целевая потеря, кг', 'Weight cut: target loss, kg')}
                    placeholder={L('0 — без весогонки', '0 — no weight cut')}
                    style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
                  />
                  <div
                    data-ss-hint="1"
                    style={{
                      fontSize: 10.5,
                      color: 'var(--text, #f8fafc)',
                      opacity: 0.72,
                      lineHeight: 1.45,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {L(
                      'Образовательно/предупреждения, не мед. рекомендация; ТА — взвешивание за 2 ч (IWF TCRR 2025).',
                      'Educational/warnings, not medical advice; WL — weigh-in 2 h before (IWF TCRR 2025).',
                    )}
                  </div>
                </Field>
                <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.85, lineHeight: 1.5 }}>
                  {weightCutWeighInType === 'same_day_2h'
                    ? L('Взвешивание за 2 ч до старта (IWF TCRR 2025)', 'Weigh-in 2 h before the start (IWF TCRR 2025)')
                    : L('Взвешивание накануне', 'Weigh-in the day before')}
                  {weightCutTargetKg != null
                    ? L(` · Цель: ~${weightCutTargetKg} кг`, ` · Target: ~${weightCutTargetKg} kg`)
                    : ''}
                  {' · '}
                  {L(
                    'образовательная информация, не медицинская рекомендация',
                    'educational information, not medical advice',
                  )}
                </div>
              </div>
            )}
            {(goal === 'peaking' || competitionDate) && (
              <StrengthPopupSelect
                label={L('Тапер', 'Taper')}
                value={String(taperWeeks)}
                onChange={(v) => setTaperWeeks(Number(v))}
                hint={L(
                  'Длина тейпера (движок клампит 0..2); диапазоны практики ТА (низкий уровень доказательности, РКИ в ТА нет).',
                  'Taper length (the engine clamps 0..2); ranges from WL practice (low evidence level, no RCTs in WL).',
                )}
                options={[
                  {
                    id: '0',
                    label: L('Без тейпера', 'No taper'),
                    desc: L('без разгрузочной недели', 'no unloading week'),
                  },
                  { id: '1', label: L('1 неделя', '1 week'), desc: L('объём −45%', 'volume −45%') },
                  { id: '2', label: L('2 недели', '2 weeks'), desc: '−35% → −55%' },
                ]}
              />
            )}
            {mode === 'weightlifting' && (
              <StrengthPopupSelect
                label={L('Стратегия попыток', 'Attempt strategy')}
                value={contestStrategy}
                onChange={(v) => setContestStrategy(v as any)}
                options={[
                  { id: 'conservative', label: L('🛡️ Консерва', '🛡️ Conservative'), desc: '90/95/100%' },
                  { id: 'balanced', label: L('⚖️ Баланс', '⚖️ Balanced'), desc: '92/97/102%' },
                  { id: 'aggressive', label: L('🔥 Агрессив', '🔥 Aggressive'), desc: '93/98/102%' },
                ]}
              />
            )}
            {mode === 'weightlifting' && (
              <Field label="Entry total (кг)">
                <input
                  type="number"
                  aria-label="Entry total (кг)"
                  value={entryTotalKg}
                  onChange={(e) => setEntryTotalKg(e.target.value)}
                  style={INPUT}
                  placeholder={L('пусто = сумма ПМ', 'empty = sum of 1RMs')}
                />
              </Field>
            )}
            {mode === 'weightlifting' && (
              <BbRowSwitch
                checked={attemptsFromForecast}
                onChange={setAttemptsFromForecast}
                icon="🎯"
                accent="#30d158"
                ariaLabel={L('Заявки от прогноза пика', 'Attempts from the peak forecast')}
                title={L('Заявки от прогноза пика', 'Attempts from the peak forecast')}
                desc={L('Иначе — от текущего ПМ', 'Otherwise — from the current 1RM')}
              />
            )}
            {mode === 'weightlifting' && level === 'beginner' && (
              <SectionCard
                icon="🎓"
                title={L('Готовность новичка (IWF L1)', 'Beginner readiness (IWF L1)')}
                subtitle={L(
                  'Полные рывок/толчок — после power-элементов',
                  'Full snatch/clean & jerk — after power elements',
                )}
                collapsible
                defaultOpen={false}
                summary={
                  plan?.readiness
                    ? plan.readiness.stage === 'full'
                      ? L('классика разблокирована', 'classics unlocked')
                      : L('power/hang-блок', 'power/hang block')
                    : L('не оценено', 'not assessed')
                }
              >
                <BbRowSwitch
                  checked={!!beginnerReadiness?.powerClean}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), powerClean: v }))}
                  icon="🏋️"
                  accent="#30d158"
                  ariaLabel="Power clean"
                  title={L('Силовое взятие (power clean)', 'Power clean')}
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.powerSnatch}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), powerSnatch: v }))}
                  icon="🏋️"
                  accent="#30d158"
                  ariaLabel="Power snatch"
                  title={L('Силовой рывок (power snatch)', 'Power snatch')}
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.powerJerk}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), powerJerk: v }))}
                  icon="🏋️"
                  accent="#30d158"
                  ariaLabel="Power jerk"
                  title={L('Силовой толчок (power jerk)', 'Power jerk')}
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.snatchBalance}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), snatchBalance: v }))}
                  icon="⚖️"
                  accent="#30d158"
                  ariaLabel="Snatch balance"
                  title={L('Рывковый баланс (snatch balance)', 'Snatch balance')}
                />
                <BbRowSwitch
                  checked={!!beginnerReadiness?.overheadSquat}
                  onChange={(v) => setBeginnerReadiness((st) => ({ ...(st || {}), overheadSquat: v }))}
                  icon="🙆"
                  accent="#30d158"
                  ariaLabel="Overhead squat"
                  title={L('Присед над головой (рекомендательно)', 'Overhead squat (recommended)')}
                />
                {plan?.readiness?.note && (
                  <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.85 }}>
                    {plan.readiness.note}
                  </div>
                )}
              </SectionCard>
            )}
            {sex === 'female' && (
              <>
                <SectionCard
                  icon="♀"
                  title={L('Женский скрининг', 'Female screening')}
                  subtitle={L('Подсказки, не диагноз', 'Hints, not a diagnosis')}
                  collapsible
                  defaultOpen={false}
                  summary={
                    plan?.female?.flags?.length
                      ? L(`${plan.female.flags.length} флаг(ов)`, `${plan.female.flags.length} flag(s)`)
                      : L('без флагов', 'no flags')
                  }
                >
                  <BbRowSwitch
                    checked={!!femaleScreen?.pelvicFloor}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), pelvicFloor: v }))}
                    icon="🩺"
                    accent="#30d158"
                    ariaLabel={L('Тазовое дно', 'Pelvic floor')}
                    title={L('Тазовое дно (скрининг)', 'Pelvic floor (screening)')}
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.kneePain}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), kneePain: v }))}
                    icon="🦵"
                    accent="#30d158"
                    ariaLabel={L('Колено', 'Knee')}
                    title={L('Боль в колене', 'Knee pain')}
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.shoulderPain}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), shoulderPain: v }))}
                    icon="🦾"
                    accent="#30d158"
                    ariaLabel={L('Плечо', 'Shoulder')}
                    title={L('Боль в плече', 'Shoulder pain')}
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.wristPain}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), wristPain: v }))}
                    icon="✋"
                    accent="#30d158"
                    ariaLabel={L('Кисть', 'Wrist')}
                    title={L('Боль в кисти', 'Wrist pain')}
                  />
                  <BbRowSwitch
                    checked={!!femaleScreen?.menopause}
                    onChange={(v) => setFemaleScreen((st) => ({ ...(st || {}), menopause: v }))}
                    icon="🌡️"
                    accent="#30d158"
                    ariaLabel={L('Менопауза', 'Menopause')}
                    title={L('Менопауза', 'Menopause')}
                  />
                  <StrengthPopupSelect
                    label="Фаза цикла"
                    value={femalePhaseMode}
                    onChange={(v) =>
                      setFemalePhaseMode(v === 'calendar' ? 'calendar' : v === 'symptoms' ? 'symptoms' : 'off')
                    }
                    hint={L(
                      'По самочувствию — чек-ин ≤2.5/5 снижает объём на ваш %; календарные фазовые нормы не доказаны.',
                      'By how you feel — a check-in ≤2.5/5 reduces volume by your %; calendar phase norms are not proven.',
                    )}
                    options={[
                      {
                        id: 'off',
                        label: L('Не учитывать', 'Do not account'),
                        desc: L('доказательств обязательных коррекций нет', 'no evidence for mandatory corrections'),
                      },
                      {
                        id: 'calendar',
                        label: L('Календарь', 'Calendar'),
                        desc: L('ваш старт цикла и ваш % снижения', 'your cycle start and your % reduction'),
                      },
                      {
                        id: 'symptoms',
                        label: L('По самочувствию', 'By how you feel'),
                        desc: L('чек-ин ≤2.5/5 → ваш %', 'check-in ≤2.5/5 → your %'),
                      },
                    ]}
                  />
                  {femalePhaseMode === 'symptoms' && (
                    <StrengthPopupSelect
                      label={L('Снижение по самочувствию', 'Reduction by how you feel')}
                      value={String(femaleSymptomPct)}
                      onChange={(v) => setFemaleSymptomPct(Number(v) || 0)}
                      hint={L(
                        'Ваш % снижения объёма при чек-ине ≤2.5/5 — параметр настройки, не норма из литературы.',
                        'Your volume reduction % at a check-in ≤2.5/5 — a setting parameter, not a literature norm.',
                      )}
                      options={[0, 5, 10, 15, 20].map((n) => ({
                        id: String(n),
                        label: n ? `−${n}%` : L('Выкл', 'Off'),
                        desc: L('при чек-ине ≤2.5', 'at check-in ≤2.5'),
                      }))}
                    />
                  )}
                  {femalePhaseMode === 'calendar' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                      <Field label={L('Первый день цикла', 'First day of the cycle')}>
                        <input
                          type="date"
                          aria-label={L('Первый день цикла', 'First day of the cycle')}
                          value={femaleCycleStart}
                          onChange={(e) => setFemaleCycleStart(e.target.value)}
                          style={INPUT}
                        />
                      </Field>
                      <StrengthPopupSelect
                        label={L('Длина цикла', 'Cycle length')}
                        value={String(femaleCycleLen)}
                        onChange={(v) => setFemaleCycleLen(Number(v) || 28)}
                        options={[21, 24, 26, 28, 30, 32, 35].map((n) => ({
                          id: String(n),
                          label: L(`${n} дн`, `${n} days`),
                          desc: '',
                        }))}
                      />
                      <StrengthPopupSelect
                        label={L('Снижение в лютеиновой', 'Luteal reduction')}
                        value={String(femaleLutealPct)}
                        onChange={(v) => setFemaleLutealPct(Number(v) || 0)}
                        options={[0, 5, 10, 15, 20].map((n) => ({
                          id: String(n),
                          label: n ? `−${n}%` : L('Выкл', 'Off'),
                          desc: L('ваш параметр', 'your parameter'),
                        }))}
                      />
                    </div>
                  )}
                  {(plan?.female?.prompts || []).slice(0, 3).map((pr, i) => (
                    <div key={i} style={{ fontSize: 11, color: 'var(--text, #f8fafc)', opacity: 0.85 }}>
                      ♀ {pr}
                    </div>
                  ))}
                </SectionCard>
                <StrengthPelvicFloorCard />
              </>
            )}
            {(() => {
              const m = mastersInfo(age, sex);
              return m ? (
                <>
                  <InfoBanner tone="info">
                    {L(
                      `Masters ${m.ageGroup} · частота ≤${m.frequencyCap}/нед`,
                      `Masters ${m.ageGroup} · frequency ≤${m.frequencyCap}/wk`,
                    )}
                  </InfoBanner>
                  <StrengthPopupSelect
                    label="Объём masters"
                    value={String(mastersVolPct)}
                    onChange={(v) => setMastersVolPct(Number(v) || 0)}
                    options={[0, 5, 10, 15, 20].map((n) => ({
                      id: String(n),
                      label: n ? `−${n}%` : L('Без снижения', 'No reduction'),
                      desc: n
                        ? L('ваш параметр', 'your parameter')
                        : L('норм «% от молодых» в источниках нет', 'no “% of young lifters” norms in the sources'),
                    }))}
                  />
                </>
              ) : null;
            })()}
            {acwr && (
              <InfoBanner tone={acwr.zone === 'dangerous' ? 'warn' : acwr.zone === 'caution' ? 'warn' : 'info'}>
                <Highlight
                  color={acwr.zone === 'dangerous' ? '#ff3b30' : acwr.zone === 'caution' ? '#ff9f0a' : '#30d158'}
                >
                  ACWR {acwr.ratio}
                </Highlight>{' '}
                · {L(ruLabel(ZONE_RU, acwr.zone))}{' '}
                {acwr.zone === 'dangerous'
                  ? L('— объём ×0.60, RIR+2', '— volume ×0.60, RIR+2')
                  : acwr.zone === 'caution'
                    ? L('— объём ×0.85, RIR+1', '— volume ×0.85, RIR+1')
                    : L('— оптимум', '— optimal')}
              </InfoBanner>
            )}
            {hrv && (
              <InfoBanner tone={hrv.zone === 'dangerous' ? 'warn' : hrv.zone === 'caution' ? 'warn' : 'info'}>
                <Highlight
                  color={hrv.zone === 'dangerous' ? '#ff3b30' : hrv.zone === 'caution' ? '#ff9f0a' : '#30d158'}
                >
                  HRV {hrv.ewma ?? hrv.last} {L('мс', 'ms')}
                </Highlight>{' '}
                · {hrv.zone} · mean {hrv.mean}±{hrv.sd}
              </InfoBanner>
            )}
            {(() => {
              const sn = workMax.snatch || 0,
                cj = workMax.cleanJerk || workMax.clean || 0,
                sq = workMax.backSquat || 0,
                dl = workMax.deadlift || 0;
              const warns: string[] = [];
              if (sn && cj && sn > cj)
                warns.push(L('Рывок > толчка — проверьте ПМ', 'Snatch > clean & jerk — check 1RMs'));
              if (cj && sq && cj > sq) warns.push(L('Толчок > приседа — редко', 'Clean & jerk > squat — rare'));
              if (sq && dl && sq > dl) warns.push(L('Присед > тяги — проверьте', 'Squat > deadlift — check'));
              return warns.length ? <InfoBanner tone="warn">{warns.join(' · ')}</InfoBanner> : null;
            })()}
            <button type="button" onClick={pullFromProfile} style={{ ...BTN, flex: 1 }}>
              {L('⟡ Из профиля', '⟡ From profile')}
            </button>
          </SectionCard>

          <SectionCard
            icon="🏆"
            title={L('Стронг-PRO', 'Strongman-PRO')}
            subtitle={L('Класс · хват · RPE-cap · модель', 'Class · grip · RPE-cap · model')}
            collapsible
            defaultOpen={false}
            summary={
              cycleId
                ? L('не применяется к циклу', 'not applied to the cycle')
                : `${mode === 'strongman' ? (weightClass || weightClassFor(bodyweight, sex as any)) + ' · ' : ''}RPE≤${rpeCap} · ${blockModel}`
            }
          >
            {!cycleId ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {mode === 'strongman' && (
                    <StrengthPopupSelect
                      label={L('Весовая', 'Weight class')}
                      value={weightClass || weightClassFor(bodyweight, sex as any)}
                      onChange={(v) => setWeightClass(v)}
                      options={[
                        {
                          id: '',
                          label: L(
                            `Авто (${weightClassFor(bodyweight, sex as any)})`,
                            `Auto (${weightClassFor(bodyweight, sex as any)})`,
                          ),
                        },
                        ...smWeightClassesFor(sex as any)
                          .filter((c) => c.id !== 'open')
                          .map((c) => ({ id: c.id, label: c.label })),
                        { id: 'open', label: 'Open' },
                      ]}
                    />
                  )}
                  <StrengthPopupSelect
                    label={L('Хват становой', 'Deadlift grip')}
                    value={deadliftGrip}
                    onChange={(v) => setDeadliftGrip(v as any)}
                    options={[
                      { id: 'overhand', label: L('Верхний', 'Overhand') },
                      { id: 'straps', label: L('Лямки', 'Straps') },
                      { id: 'mixed', label: L('Разнохват', 'Mixed') },
                    ]}
                  />
                  <StrengthPopupSelect
                    label={L('RPE-cap топа', 'Top-set RPE cap')}
                    value={String(rpeCap)}
                    onChange={(v) => setRpeCap(Number(v))}
                    hint={L(
                      'Порог RPE для автоснижения веса сета на −2.5% — эвристика приложения, не автоправка задним числом.',
                      'RPE threshold for automatically lowering set weight by −2.5% — an app heuristic, not a retroactive auto-fix.',
                    )}
                    options={RPE_CAP_OPTIONS.map((r) => ({
                      id: String(r),
                      label: `RPE ${r}`,
                      desc: r === 9.5 ? L('дефолт', 'default') : '',
                    }))}
                  />
                  <StrengthPopupSelect
                    label={L('Модель', 'Model')}
                    value={blockModel}
                    onChange={(v) => setBlockModel(v as any)}
                    hint={L(
                      'strong5/toro4/wave — варианты структуры мезоцикла; выбор влияет на делоды/волну.',
                      'strong5/toro4/wave — mesocycle structure options; the choice affects deloads/waves.',
                    )}
                    options={SS_BLOCK_MODELS.map((m) => ({ id: m.id, label: m.label, desc: m.desc }))}
                  />
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    background: 'var(--surface-2, #181d26)',
                    padding: '7px 10px',
                    borderRadius: 9,
                  }}
                >
                  {mode === 'strongman'
                    ? weightClassLine(bodyweight, weightClass || weightClassFor(bodyweight, sex as any), sex as any)
                    : L(
                        'Весовая категория — только для стронга (у ТА — IWF-категории)',
                        'Weight classes are only for strongman (WL uses IWF categories)',
                      )}
                </div>
                {mode === 'weightlifting' && (
                  <StrengthPopupSelect
                    label="Категория IWF"
                    value={String(wlCategoryKg)}
                    onChange={(v) => setWlCategoryKg(Number(v) || 0)}
                    options={[
                      {
                        id: '0',
                        label: L('Авто (по весу)', 'Auto (by weight)'),
                        desc: L('как считает приложение', 'as the app calculates'),
                      },
                      ...(sex === 'female'
                        ? [49, 53, 57, 61, 69, 77, 86, 999]
                        : [60, 65, 70, 75, 85, 95, 110, 999]
                      ).map((n) => ({
                        id: String(n),
                        label: n === 999 ? `+${sex === 'female' ? 86 : 110}` : String(n),
                        desc: '',
                      })),
                    ]}
                  />
                )}
                {deadliftGrip === 'mixed' && (
                  <InfoBanner tone="warn">
                    {L(
                      'Разнохват: на ≥85% — 100% разрывов бицепса на супинированной руке (PMC8237209) → hook/лямки. Камень: руки-канаты, локти прямые.',
                      'Mixed grip: at ≥85% — 100% biceps ruptures on the supinated arm (PMC8237209) → hook/straps. Stone: arms like ropes, elbows straight.',
                    )}
                  </InfoBanner>
                )}
                <BbRowSwitch
                  checked={autoDeload}
                  onChange={setAutoDeload}
                  icon="🔄"
                  accent="#30d158"
                  ariaLabel={L('Делоды 4/7/11 (≥8 нед)', 'Deloads 4/7/11 (≥8 wks)')}
                  title={L('Делоды 4/7/11 (≥8 нед)', 'Deloads 4/7/11 (≥8 wks)')}
                />
                <BbRowSwitch
                  checked={conditioningDay}
                  onChange={setConditioningDay}
                  icon="🏃"
                  accent="#30d158"
                  ariaLabel={L('Отдельный cond_day (стронг GPP)', 'Dedicated cond_day (strongman GPP)')}
                  title={L('Отдельный cond_day', 'Dedicated cond_day')}
                  desc={L('стронг GPP', 'strongman GPP')}
                />
                <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', opacity: 0.85 }}>{DELOAD_VS_TAPER_NOTE}</div>
              </>
            ) : (
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text, #f8fafc)',
                  background: 'var(--surface-2, #181d26)',
                  padding: '7px 10px',
                  borderRadius: 9,
                }}
              >
                {L(
                  'Эти настройки не применяются к выбранному циклу — они для параметрической сборки.',
                  'These settings do not apply to the selected cycle — they are for parametric building.',
                )}
              </div>
            )}
          </SectionCard>

          <SectionCard
            icon="🏋️"
            title={L('Рабочие максимумы', 'Working maximums')}
            subtitle={L('Олимпийка + сила · стронг — ниже', 'Olympic lifts + strength · strongman — below')}
            collapsible
            defaultOpen={false}
            summary={`${(['backSquat', 'frontSquat', 'deadlift', 'snatch', 'cleanJerk', 'overheadPress'] as const).filter((k) => ((workMax as any)[k] || 0) > 0 || (k === 'frontSquat' && ((workMax as any).backSquat || 0) > 0)).length}/6 ${L('ПМ', '1RMs')}`}
            status={
              (['backSquat', 'frontSquat', 'deadlift', 'snatch', 'cleanJerk', 'overheadPress'] as const).some(
                (k) => ((workMax as any)[k] || 0) > 0,
              )
                ? 'ok'
                : undefined
            }
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 8 }}>
              {(['backSquat', 'frontSquat', 'deadlift', 'snatch', 'cleanJerk', 'overheadPress'] as const).map((k) => (
                <Field key={k} label={L(WM_LABEL_RU[k] || k, SS_WM_LABEL_EN[k] || k)}>
                  <input
                    type="number"
                    aria-label={L(`${WM_LABEL_RU[k] || k}, кг`, `${SS_WM_LABEL_EN[k] || k}, kg`)}
                    value={(workMax as any)[k] || ''}
                    min={0}
                    max={1000}
                    onChange={(e) => updateWorkMaxField(k, e.target.value)}
                    style={{ ...INPUT, fontVariantNumeric: 'tabular-nums' }}
                    placeholder={L('кг', 'kg')}
                  />
                </Field>
              ))}
            </div>
            {mode !== 'weightlifting' && (
              <>
                <Divider />
                <GroupHeading
                  icon="🪨"
                  text={L('Стронг-ивенты', 'Strongman events')}
                  desc={L(
                    'Йок / фермер / рама / хус / камень / лог · отдельные ПМ',
                    'Yoke / farmers / frame / Husafell / stone / log · separate 1RMs',
                  )}
                  strong
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 8 }}>
                  {(
                    [
                      'yokeWalk',
                      'farmersWalk',
                      'frameCarry',
                      'husafellCarry',
                      'atlasStone',
                      'sandbagLoad',
                      'kegToss',
                      'carDeadlift',
                      'axlePress',
                      'logPress',
                      'tire',
                      'sled',
                    ] as const
                  ).map((k) => (
                    <Field key={k} label={L(WM_LABEL_RU[k] || k, SS_WM_LABEL_EN[k] || k)}>
                      <input
                        type="number"
                        aria-label={L(`${WM_LABEL_RU[k] || k}, кг`, `${SS_WM_LABEL_EN[k] || k}, kg`)}
                        value={(workMax as any)[k] || ''}
                        min={0}
                        max={1000}
                        onChange={(e) => updateWorkMaxField(k, e.target.value)}
                        style={{ ...INPUT, fontVariantNumeric: 'tabular-nums', borderColor: 'rgba(255,159,10,0.22)' }}
                        placeholder={L('кг', 'kg')}
                      />
                    </Field>
                  ))}
                </div>
              </>
            )}
          </SectionCard>

          <SectionCard
            icon="🎛️"
            title={L('Упражнения и лимит времени', 'Exercises and time limit')}
            subtitle={L(
              'Исключения/предпочтения (TP-B-02) и потолок длительности сессии (TP-B-08)',
              'Exclusions/preferences (TP-B-02) and session duration cap (TP-B-08)',
            )}
            summary={`${L('Исключено:', 'Excluded:')} ${excludedExercises.length || '—'} · ${L('предпочтительно:', 'preferred:')} ${favoriteExercises.length || '—'}${sessionDurationCapMin != null ? L(` · лимит ${sessionDurationCapMin} мин`, ` · limit ${sessionDurationCapMin} min`) : ''}`}
          >
            <div data-ss="exercise-preferences" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Field label={L('Исключённые упражнения (id через запятую)', 'Excluded exercises (comma-separated ids)')}>
                <input
                  type="text"
                  data-ss="excluded-exercises"
                  aria-label={L(
                    'Исключённые упражнения — id через запятую',
                    'Excluded exercises — comma-separated ids',
                  )}
                  placeholder={L(
                    'id через запятую, напр. back_squat, deadlift',
                    'comma-separated ids, e.g. back_squat, deadlift',
                  )}
                  value={excludedExercisesText}
                  onChange={(e) => setExcludedExercisesText(e.target.value)}
                  style={{ ...INPUT, minHeight: 44 }}
                />
              </Field>
              <div
                data-ss="excluded-exercises-hint"
                style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}
              >
                {L(
                  'id из каталога SS (121 id); исключённые не попадут в план',
                  'ids from the SS catalog (121 ids); excluded exercises will not enter the plan',
                )}
              </div>
              <Field
                label={L('Предпочтительные упражнения (id через запятую)', 'Preferred exercises (comma-separated ids)')}
              >
                <input
                  type="text"
                  data-ss="favorite-exercises"
                  aria-label={L(
                    'Предпочтительные упражнения — id через запятую',
                    'Preferred exercises — comma-separated ids',
                  )}
                  placeholder={L(
                    'предпочтительные упражнения — id через запятую',
                    'preferred exercises — comma-separated ids',
                  )}
                  value={favoriteExercisesText}
                  onChange={(e) => setFavoriteExercisesText(e.target.value)}
                  style={{ ...INPUT, minHeight: 44 }}
                />
              </Field>
              <div
                data-ss="favorite-exercises-hint"
                style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}
              >
                {L(
                  'id из каталога SS (121 id); предпочтительные получают приоритет в выборе, если доступны',
                  'ids from the SS catalog (121 ids); preferred exercises get priority in selection when available',
                )}
              </div>
              {(excludedExercises.length > 0 || favoriteExercises.length > 0) && (
                <div
                  data-ss="exercise-preferences-parsed"
                  style={{
                    fontSize: 12,
                    color: 'var(--text, #f8fafc)',
                    opacity: 0.86,
                    lineHeight: 1.45,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {L('Распознано: исключено', 'Parsed: excluded')}{' '}
                  {excludedExercises.length ? excludedExercises.join(', ') : '—'} · {L('предпочтительно', 'preferred')}{' '}
                  {favoriteExercises.length ? favoriteExercises.join(', ') : '—'}
                </div>
              )}
              <Divider />
              <Field
                label={L('Лимит длительности сессии, мин (20–300)', 'Session duration limit, min (20–300)')}
                hint={L(
                  'пусто = без лимита; 20–300 мин; сокращает аксессуары/сеты, primary сохраняются',
                  'empty = no limit; 20–300 min; trims accessories/sets, primary lifts are kept',
                )}
              >
                <input
                  type="number"
                  data-ss="session-duration-cap"
                  aria-label={L('Лимит длительности сессии, минут', 'Session duration limit, minutes')}
                  min={20}
                  max={300}
                  step={5}
                  value={sessionDurationCapMin ?? ''}
                  placeholder={L('пусто = без лимита', 'empty = no limit')}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (String(raw).trim() === '') {
                      setSessionDurationCapMin(null);
                      return;
                    }
                    const n = Number(raw);
                    setSessionDurationCapMin(Number.isFinite(n) ? n : null);
                  }}
                  style={{ ...INPUT, minHeight: 44, fontVariantNumeric: 'tabular-nums' }}
                />
              </Field>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[45, 60, 90].map((n) => (
                  <button
                    key={n}
                    type="button"
                    data-ss={`session-cap-${n}`}
                    aria-pressed={sessionDurationCapMin === n}
                    aria-label={L(`Лимит сессии ${n} минут`, `Session limit ${n} minutes`)}
                    onClick={() => setSessionDurationCapMin(n)}
                    style={{ ...(sessionDurationCapMin === n ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                  >
                    {L(`${n} мин`, `${n} min`)}
                  </button>
                ))}
                <button
                  type="button"
                  data-ss="session-cap-none"
                  aria-pressed={sessionDurationCapMin == null}
                  aria-label={L('Без лимита длительности сессии', 'No session duration limit')}
                  onClick={() => setSessionDurationCapMin(null)}
                  style={{ ...(sessionDurationCapMin == null ? CHIP_ACTIVE : CHIP), minHeight: 44 }}
                >
                  {L('Без лимита', 'No limit')}
                </button>
              </div>
              {sessionDurationCapMin != null && (sessionDurationCapMin < 20 || sessionDurationCapMin > 300) && (
                <InfoBanner tone="warn" live={false}>
                  {L(
                    `Лимит сессии: допустимо 20–300 мин (сейчас ${sessionDurationCapMin}) — сборка будет остановлена до исправления.`,
                    `Session limit: 20–300 min allowed (now ${sessionDurationCapMin}) — building will stop until fixed.`,
                  )}
                </InfoBanner>
              )}
            </div>
          </SectionCard>

          <SectionCard
            icon="📈"
            title={L('LVP калибровка', 'LVP calibration')}
            subtitle={L(
              'Скорость — нагрузка (Wood 2026 peak) 50/65/75/90%',
              'Velocity — load (Wood 2026 peak) 50/65/75/90%',
            )}
            accent
            collapsible
            defaultOpen={false}
            summary={lvpResult ? `${lvpLift} · r² ${lvpResult.r2}` : L('не калиброван', 'not calibrated')}
            status={lvpResult ? 'ok' : undefined}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StrengthPopupSelect
                label={L('Лифт', 'Lift')}
                value={lvpLift}
                onChange={(v) => setLvpLift(v)}
                options={[
                  { id: 'snatch', label: L('🏋️ Рывок', '🏋️ Snatch') },
                  { id: 'clean', label: L('🏋️ Толчок', '🏋️ Clean & jerk') },
                  { id: 'squat', label: L('🦵 Присед', '🦵 Squat') },
                  { id: 'deadlift', label: L('🏋️ Тяга', '🏋️ Deadlift') },
                  { id: 'yoke_walk', label: L('🚜 Йок', '🚜 Yoke') },
                  { id: 'farmers_walk', label: L('🚜 Фермер', '🚜 Farmers') },
                ]}
              />
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    const res = calibrateLVP(lvpLift, lvpPoints as any);
                    if (res) {
                      saveLVPProfile(res);
                      setLvpResult(res);
                      setMsg(`✦ LVP ${lvpLift} r² ${res.r2} ${res.valid ? '✅' : '⚠️'}`);
                      clearMsgLater(2000);
                    } else {
                      setMsg(L('⚠ Need ≥3 точки с покрытием 20%', '⚠ Need ≥3 points with 20% coverage'));
                      clearMsgLater(2000);
                    }
                  }}
                  style={{ ...BTN_PRIMARY, flex: 1 }}
                >
                  {L('Калибровать', 'Calibrate')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const all = loadLVPProfiles();
                    setMsg(
                      L(
                        `LVP профилей: ${Object.keys(all).join(', ') || '—'}`,
                        `LVP profiles: ${Object.keys(all).join(', ') || '—'}`,
                      ),
                    );
                    clearMsgLater(2000);
                  }}
                  style={BTN}
                >
                  {L('Показать', 'Show')}
                </button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              {lvpPoints.map((pt, idx) => (
                <div
                  key={idx}
                  style={{
                    background: 'var(--surface-2, #181d26)',
                    padding: '10px',
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)', marginBottom: 4 }}>
                    {L(`${Math.round(pt.pct * 100)}% → м/с`, `${Math.round(pt.pct * 100)}% → m/s`)}
                  </div>
                  <input
                    type="number"
                    step={0.05}
                    aria-label={L(
                      `Скорость ${Math.round(pt.pct * 100)}%, м/с`,
                      `Velocity ${Math.round(pt.pct * 100)}%, m/s`,
                    )}
                    value={pt.velocity || ''}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setLvpPoints((s) => s.map((p, i) => (i === idx ? { ...p, velocity: v } : p)));
                    }}
                    style={{ ...INPUT, fontSize: 14, fontWeight: 700, padding: '10px 8px', minHeight: 48 }}
                    placeholder="1.80"
                  />
                  <div style={{ fontSize: 10, color: velocityTypeForLift(lvpLift) === 'peak' ? '#22c55e' : '#f59e0b' }}>
                    {velocityTypeForLift(lvpLift) === 'peak' ? 'peak' : 'mpv'}
                  </div>
                </div>
              ))}
            </div>
            {lvpResult && (
              <div
                style={{
                  fontSize: 10,
                  color: lvpResult.valid ? '#22c55e' : '#f59e0b',
                  background: lvpResult.valid ? 'rgba(34,197,94,0.08)' : 'rgba(245,158,11,0.08)',
                  padding: '6px 8px',
                  borderRadius: 8,
                  border: `1px solid ${lvpResult.valid ? 'rgba(34,197,94,0.18)' : 'rgba(245,158,11,0.18)'}`,
                }}
              >
                r² {lvpResult.r2} slope {lvpResult.slope} intercept {lvpResult.intercept}{' '}
                {lvpResult.valid ? L('✅ валиден ≥0.85', '✅ valid ≥0.85') : L('⚠ проверьте', '⚠ check')} ·{' '}
                {L('e1RM пример', 'e1RM example')}{' '}
                {estimate1RMFromVelocitySS(80, lvpResult.valid ? (velocityForLVP(lvpResult, 0.8) ?? 0) : 0, lvpLift) ||
                  '—'}{' '}
                {L('кг', 'kg')}
              </div>
            )}
          </SectionCard>

          {renderNavRow(prevVisibleStep('athlete'), nextVisibleStep('athlete'))}
        </div>
      )}

      {step === 'outside' && workMode !== 'quick' && (
        <StrengthSportOutsideStep
          outsideEnabled={outsideEnabled}
          setOutsideEnabled={setOutsideEnabled}
          outside={outside}
          setOutside={setOutside}
          outsideMetrics={outsideMetrics}
          diaryLoad={diaryLoad}
          acwr={acwr}
          navRow={renderNavRow(prevVisibleStep('outside'), nextVisibleStep('outside'))}
        />
      )}

      {step === 'split' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {workMode === 'quick' && (
            <div data-ss="quick-safety-banner">
              {(() => {
                const flagged = !!(painSafety.stop || painSafety.caution);
                return (
                  <InfoBanner tone={flagged ? 'warn' : 'info'} live={false}>
                    <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                      {flagged
                        ? L(
                            `Боль/красные флаги отмечены: повышения ограничены. Откройте проверку боли/флагов.${painSafety.note ? ` Причина: ${painSafety.note}.` : ''}`,
                            `Pain/red flags marked: increases are limited. Open the pain/flag check.${painSafety.note ? ` Reason: ${painSafety.note}.` : ''}`,
                          )
                        : painSafety.checked
                          ? L(
                              'Проверка боли/флагов: отметка сохранена, красных флагов и стопа нет.',
                              'Pain/flag check: the mark is saved, no red flags or stop.',
                            )
                          : L(
                              'Проверка боли/флагов не проводилась — это не значит „всё хорошо“.',
                              'The pain/flag check was not performed — that does not mean “all good”.',
                            )}
                    </div>
                    {flagged && (
                      <button
                        type="button"
                        data-ss="quick-open-pain"
                        aria-label={L('Открыть проверку боли и флагов', 'Open the pain and flags check')}
                        onClick={() => {
                          handleSelectWorkMode('pro');
                          if (plan) go('quality');
                          else {
                            setMsg(
                              L(
                                'Режим Про: проверка боли/флагов на шаге «Качество» после сборки',
                                'Pro mode: the pain/flag check is on the “Quality” step after building',
                              ),
                            );
                            clearMsgLater(2600);
                          }
                        }}
                        style={{ ...BTN_SMALL, minHeight: 44, marginTop: 6 }}
                      >
                        {L('Открыть проверку боли/флагов', 'Open the pain/flag check')}
                      </button>
                    )}
                  </InfoBanner>
                );
              })()}
            </div>
          )}
          {workMode === 'quick' && (
            <StrengthPedContextCard
              substances={pedSubstances}
              phase={pedPhase}
              contested={pedContested}
              workMode="quick"
              onPhaseChange={setPedPhase}
              onContestedChange={setPedContested}
              onOpenPharma={handleOpenPharma}
              defaultOpen={false}
              compact
            />
          )}
          <SectionCard
            icon="✨"
            title={L('Рекомендация', 'Recommendation')}
            subtitle={L('Подбор сплита по режиму · дням · уровню', 'Split selection by mode · days · level')}
            accent
            collapsible
            defaultOpen={false}
            summary={
              patternId
                ? L(
                    `Выбран: ${STRENGTH_SPORT_PATTERNS.find((p) => p.id === patternId)?.name}`,
                    `Selected: ${STRENGTH_SPORT_PATTERNS.find((p) => p.id === patternId)?.name}`,
                  )
                : recommendStrengthSportPattern(mode, days, level, goal, equipment).name
            }
            status="ok"
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>{L('Рекомендуем:', 'Recommended:')}</span>
              <Highlight color={modeColor}>
                {recommendStrengthSportPattern(mode, days, level, goal, equipment).name}
              </Highlight>
              <Badge color={modeColor} bg={modeSoft} border={modeBorder}>
                {patternFrequencyLabel(recommendStrengthSportPattern(mode, days, level, goal, equipment))}
              </Badge>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              {L('Дней', 'Days')} {days}× · {L('Режим', 'Mode')}{' '}
              {mode === 'weightlifting'
                ? L('ТА', 'WL')
                : mode === 'strongman'
                  ? L('Стронг', 'Strongman')
                  : L('Гибрид', 'Hybrid')}{' '}
              · {L('Уровень', 'Level')} {L(ruLabel(LEVEL_RU, level), SS_LEVEL_EN[level] ?? level)} ·{' '}
              {patternId
                ? L('выбран вручную', 'selected manually')
                : L('авто — тапните карточку ниже', 'auto — tap a card below')}
            </div>
          </SectionCard>
          {blockModel === 'wave' && !cycleId && (
            <SectionCard
              icon="🌊"
              title={L('Превью волны', 'Wave preview')}
              subtitle={L('heavy/medium/light по неделям (DUP)', 'heavy/medium/light by week (DUP)')}
            >
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {Array.from({ length: weeks }, (_, i) => i + 1).map((wn) => (
                  <span
                    key={wn}
                    style={{
                      fontSize: 10,
                      padding: '3px 7px',
                      borderRadius: 8,
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      color: 'var(--text, #f8fafc)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {L(
                      `Н${wn}·${wn % 3 === 1 ? 'тяж' : wn % 3 === 2 ? 'средн' : 'лёгк'}`,
                      `W${wn}·${wn % 3 === 1 ? 'heavy' : wn % 3 === 2 ? 'med' : 'light'}`,
                    )}
                  </span>
                ))}
              </div>
            </SectionCard>
          )}
          <SectionCard
            icon="📚"
            title={L('Интернет-цикл', 'Online cycle')}
            subtitle={L(
              'Дословные программы ТА/стронга · перекрывает сплит ниже',
              'Verbatim WL/strongman programs · overrides the split below',
            )}
            accent={!!cycleId}
          >
            {!cycleId && rankedCycles.filter((r) => !r.blocked).length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                💡 {L('Рекомендуем цикл:', 'Recommended cycle:')}{' '}
                <Highlight color={modeColor}>{rankedCycles.filter((r) => !r.blocked)[0].cycle.meta.title}</Highlight>
              </div>
            )}
            <StrengthPopupSelect
              label={L('Цикл', 'Cycle')}
              value={cycleId}
              onChange={(v) => {
                const tpl = v ? getSSCycleById(v) : null;
                if (tpl && tpl.meta.mode !== mode) {
                  setMsg(
                    L(
                      `⚠ Цикл «${tpl.meta.title}» относится к другому режиму (${ruLabel(MODE_RU, mode)})`,
                      `⚠ Cycle “${tpl.meta.title}” belongs to another mode (${SS_MODE_EN[mode] ?? mode})`,
                    ),
                  );
                  clearMsgLater(2600);
                  return;
                }
                setCycleId(v);
                if (tpl) {
                  setWeeks(tpl.meta.weeks);
                  setDays(tpl.meta.sessionsPerWeek);
                }
              }}
              strong={mode === 'strongman'}
              options={[
                {
                  id: '',
                  label: L('Без цикла — параметрический план', 'No cycle — parametric plan'),
                  desc: L('сплит ниже', 'split below'),
                },
                ...rankedCycles
                  .filter((r) => !r.blocked)
                  .map((r) => ({
                    id: r.cycle.meta.id,
                    label: `${r.fit === 'exact' ? '✅ ' : r.fit === 'close' ? '🔹 ' : '▫️ '}${r.cycle.meta.title}`,
                    desc: L(
                      `${r.cycle.meta.weeks}нед · ${r.cycle.meta.sessionsPerWeek}${r.cycle.meta.sessionsPerWeekMax ? `→${r.cycle.meta.sessionsPerWeekMax}` : ''}× · ${r.reasons.slice(0, 2).join(' · ')}`,
                      `${r.cycle.meta.weeks}wks · ${r.cycle.meta.sessionsPerWeek}${r.cycle.meta.sessionsPerWeekMax ? `→${r.cycle.meta.sessionsPerWeekMax}` : ''}× · ${r.reasons.slice(0, 2).join(' · ')}`,
                    ),
                  })),
              ]}
            />
            {cycleTpl && (
              <div
                data-ss="cycle-current"
                data-cycle-id={cycleTpl.meta.id}
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--text, #f8fafc)',
                  lineHeight: 1.45,
                  overflowWrap: 'anywhere',
                }}
              >
                {L('Выбранный цикл:', 'Selected cycle:')} {cycleTpl.meta.title} ({cycleTpl.meta.id})
              </div>
            )}
            {rankedCycles.some((r) => r.blocked) && (
              <InfoBanner tone="warn">
                {rankedCycles
                  .filter((r) => r.blocked)
                  .map((r) => `${r.cycle.meta.title}: ${r.blocked}`)
                  .join(' · ')}
              </InfoBanner>
            )}
            {cycleId && (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <ChipToggle active={cycleMode === 'faithful'} onClick={() => setCycleMode('faithful')}>
                    📜 {L('Дословно (дефолт)', 'Faithful (default)')}
                  </ChipToggle>
                  <ChipToggle active={cycleMode === 'adapt'} onClick={() => setCycleMode('adapt')}>
                    🛡️ {L('Адаптировать (ACWR)', 'Adapt (ACWR)')}
                  </ChipToggle>
                </div>
                <div
                  data-ss-hint="1"
                  style={{
                    fontSize: 10.5,
                    color: 'var(--text, #f8fafc)',
                    opacity: 0.72,
                    lineHeight: 1.45,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {L(
                    'faithful — дословно из шаблона; adapt — с гардами ACWR/VBT билдера.',
                    'faithful — verbatim from the template; adapt — with the builder’s ACWR/VBT guards.',
                  )}
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: 'var(--text, #f8fafc)',
                    background: 'var(--surface-2, #181d26)',
                    padding: '6px 8px',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  {cycleMode === 'faithful'
                    ? L(
                        'Дословно: сеты/повторы/% 1-в-1 из источника, без авто-срезок объёма. Травмы и фолбэк снарядов действуют всегда.',
                        'Faithful: sets/reps/% 1-to-1 from the source, without automatic volume cuts. Injuries and equipment fallbacks always apply.',
                      )
                    : L(
                        'Адаптировать: поверх дословного — срезки ACWR/outside и дрейф ПМ по лифту.',
                        'Adapt: on top of faithful — ACWR/outside cuts and per-lift 1RM drift.',
                      )}
                </div>
                {catalogBasis && catalogBasis.cycleId === cycleId && (
                  <div data-ss="catalog-basis-banner">
                    <InfoBanner tone="info" live={false}>
                      {L('Основа:', 'Based on:')} «{catalogBasis.title}» — {L('режим', 'mode')}{' '}
                      {cycleMode === 'faithful' ? 'faithful' : 'adapt'} (
                      {L('переключите на шаге Сплит', 'switch it on the Split step')}).
                    </InfoBanner>
                  </div>
                )}
                {(() => {
                  const tpl = getSSCycleById(cycleId);
                  if (!tpl) return null;
                  const phaseShort: Record<string, string> = {
                    base: L('Б', 'B'),
                    build: L('Н', 'N'),
                    peak: L('П', 'P'),
                    deload: L('Р', 'D'),
                    taper: L('Т', 'T'),
                    test: L('Тст', 'Tst'),
                  };
                  const phaseOf = (wn: number) =>
                    tpl.meta.phases?.find((p) => wn >= p.weekStart && wn <= p.weekEnd)?.phase;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {tpl.weeks.map((wkDays, wi) => {
                          const wn = wi + 1;
                          const ph = phaseOf(wn);
                          const marks = `${(tpl.meta.mockWeeks || []).includes(wn) ? ' 🏁' : ''}${(tpl.meta.taperWeeks || []).includes(wn) ? ' 📉' : ''}${(tpl.meta.deloadWeeks || []).includes(wn) ? ' 💤' : ''}`;
                          return (
                            <span
                              key={wn}
                              style={{
                                fontSize: 10,
                                padding: '3px 7px',
                                borderRadius: 8,
                                background: 'var(--surface-2, #181d26)',
                                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                                color: 'var(--text, #f8fafc)',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {L(`Н${wn}·${wkDays.length}д·`, `W${wn}·${wkDays.length}d·`)}
                              {phaseShort[ph || ''] || '·'}
                              {marks}
                            </span>
                          );
                        })}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                        {tpl.meta.description}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>{tpl.meta.howItWorks}</div>
                      {tpl.meta.needsSpecialty && !hasSpecialtyEquipment(equipment) && (
                        <InfoBanner tone="warn">
                          {L(
                            'Нет спец-снарядов — ивенты заменятся (йок→фермер ×0.73, камень→мешок ×0.66) с бейджем в плане',
                            'No specialty equipment — events will be replaced (yoke→farmers ×0.73, stone→sandbag ×0.66) with a badge in the plan',
                          )}
                        </InfoBanner>
                      )}
                      {competitionDate && (tpl.meta.mockWeeks?.length || tpl.meta.taperWeeks?.length) && (
                        <InfoBanner tone="info">
                          ⚓ {L('Якорь к старту', 'Anchored to the meet')} {competitionDate}: mock {L('нед', 'wks')}{' '}
                          {tpl.meta.mockWeeks?.join(',') || '—'} · {L('тейпер', 'taper')} {L('нед', 'wks')}{' '}
                          {tpl.meta.taperWeeks?.join(',') || '—'} (
                          {L('порядок недель не меняем', 'week order unchanged')})
                        </InfoBanner>
                      )}
                    </div>
                  );
                })()}
              </>
            )}
            {(() => {
              const bg = rankedCycles.find((r) => r.cycle.meta.bulgarian);
              if (!bg || !bg.blocked || !/согласие/.test(bg.blocked)) return null;
              return (
                <BbRowSwitch
                  checked={cycleConsent}
                  onChange={setCycleConsent}
                  icon="⚠️"
                  accent="#ef4444"
                  ariaLabel={L(
                    'Разблокировать болгарский цикл — понимаю риск daily-max',
                    'Unlock the Bulgarian cycle — I understand the daily-max risk',
                  )}
                  title={L(
                    'Понимаю риск daily-max (максимумы каждый день, только advanced+, сон 8ч). Разблокировать болгарский цикл.',
                    'I understand the daily-max risk (maxes every day, advanced+ only, 8 h sleep). Unlock the Bulgarian cycle.',
                  )}
                />
              );
            })()}
          </SectionCard>
          {mode === 'strongman' && (
            <SectionCard
              icon="🏆"
              title={L('Контест — пакет ивентов', 'Contest — event package')}
              subtitle={L('Йок/лог/камни → план строит под них', 'Yoke/log/stones → the plan is built around them')}
              collapsible
              defaultOpen={false}
              summary={
                contest
                  ? L(
                      `${contest.name || 'Кастом'} · ${ruCount(contest.events.length, RU_EVENTS)}`,
                      `${contest.name || 'Custom'} · ${contest.events.length} events`,
                    )
                  : L('без пакета — generic 5-фаз', 'no package — generic 5-phase')
              }
              status={contest ? 'ok' : undefined}
            >
              <Field label={L('Пресет контеста', 'Contest preset')}>
                <div data-ss="presets" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {Object.entries(CONTEST_PRESETS).map(([pid, pc]) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setContest(pc as StrongmanContest)}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 12,
                        border:
                          contest?.name === pc.name
                            ? '1.5px solid #f59e0b'
                            : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        background:
                          contest?.name === pc.name
                            ? 'var(--ss-strong-soft, rgba(245,158,11,0.12))'
                            : 'var(--surface-2, #181d26)',
                        color: 'var(--text, #f8fafc)',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        minHeight: 44,
                      }}
                    >
                      {pc.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setContest(null)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      background: 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 12,
                      fontWeight: 600,
                      minHeight: 44,
                    }}
                  >
                    ✕
                  </button>
                </div>
              </Field>
              {contest && (
                <div
                  data-ss="contest"
                  style={{
                    background: 'rgba(245,158,11,0.08)',
                    border: '1px solid rgba(245,158,11,0.18)',
                    borderRadius: 10,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                      {contest.name || L('Кастом', 'Custom')} · {contest.events.length}
                    </span>
                    <StrengthPopupSelect
                      label={L('Стратегия', 'Strategy')}
                      value={contestStrategy}
                      onChange={(v) => setContestStrategy(v as any)}
                      strong
                      options={[
                        { id: 'conservative', label: L('🛡️ Консерва', '🛡️ Conservative') },
                        { id: 'balanced', label: L('⚖️ Баланс', '⚖️ Balanced') },
                        { id: 'aggressive', label: L('🔥 Агрессив', '🔥 Aggressive') },
                      ]}
                    />
                  </div>
                  {contest.events.map((ev, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        gap: 6,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        background: 'var(--surface-2, #181d26)',
                        padding: '8px 10px',
                        borderRadius: 12,
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #f8fafc)', flex: '1 1 100px' }}>
                        {(EVENT_META as any)[ev.id]?.label || ev.id}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#f5b04c',
                          background: 'rgba(245,158,11,0.12)',
                          padding: '3px 8px',
                          borderRadius: 22,
                          border: '1px solid rgba(245,158,11,0.22)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ev.format}
                      </span>
                      <input
                        type="number"
                        aria-label={L(
                          `${(EVENT_META as any)[ev.id]?.label || ev.id}: вес, кг`,
                          `${(EVENT_META as any)[ev.id]?.label || ev.id}: weight, kg`,
                        )}
                        value={ev.weight || ''}
                        placeholder={L('кг', 'kg')}
                        onChange={(e) =>
                          setContest((c) =>
                            c
                              ? {
                                  ...c,
                                  events: c.events.map((x, i) =>
                                    i === idx ? { ...x, weight: Number(e.target.value) || 0 } : x,
                                  ),
                                }
                              : c,
                          )
                        }
                        style={{
                          width: 72,
                          minHeight: 44,
                          padding: '8px 6px',
                          fontSize: 14,
                          fontWeight: 700,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          borderRadius: 10,
                          color: 'var(--text, #f8fafc)',
                          textAlign: 'center',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      />
                      {(ev.id.includes('yoke') ||
                        ev.id.includes('farmers') ||
                        ev.id.includes('conan') ||
                        ev.id.includes('truck') ||
                        ev.id.includes('carry') ||
                        ev.id.includes('shield') ||
                        ev.id.includes('duck')) && (
                        <input
                          type="number"
                          aria-label={L(
                            `${(EVENT_META as any)[ev.id]?.label || ev.id}: дистанция, м`,
                            `${(EVENT_META as any)[ev.id]?.label || ev.id}: distance, m`,
                          )}
                          value={ev.distanceM || ''}
                          placeholder={L('м', 'm')}
                          onChange={(e) =>
                            setContest((c) =>
                              c
                                ? {
                                    ...c,
                                    events: c.events.map((x, i) =>
                                      i === idx ? { ...x, distanceM: Number(e.target.value) || 0 } : x,
                                    ),
                                  }
                                : c,
                            )
                          }
                          style={{
                            width: 60,
                            minHeight: 44,
                            padding: '8px 6px',
                            fontSize: 14,
                            fontWeight: 700,
                            background: 'rgba(255,159,10,0.08)',
                            border: '1px solid rgba(255,159,10,0.20)',
                            borderRadius: 10,
                            color: 'var(--text, #f8fafc)',
                            textAlign: 'center',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        />
                      )}
                      <input
                        type="number"
                        aria-label={L(
                          `${(EVENT_META as any)[ev.id]?.label || ev.id}: лимит, с`,
                          `${(EVENT_META as any)[ev.id]?.label || ev.id}: limit, s`,
                        )}
                        value={ev.timeCapS || ''}
                        placeholder={L('capс', 'caps')}
                        onChange={(e) =>
                          setContest((c) =>
                            c
                              ? {
                                  ...c,
                                  events: c.events.map((x, i) =>
                                    i === idx ? { ...x, timeCapS: Number(e.target.value) || 0 } : x,
                                  ),
                                }
                              : c,
                          )
                        }
                        style={{
                          width: 64,
                          minHeight: 44,
                          padding: '8px 6px',
                          fontSize: 14,
                          fontWeight: 700,
                          background: 'rgba(59,130,246,0.08)',
                          border: '1px solid rgba(59,130,246,0.20)',
                          borderRadius: 10,
                          color: 'var(--text, #f8fafc)',
                          textAlign: 'center',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      />
                      <BbToggleChip
                        checked={!!ev.turn}
                        accent="#f59e0b"
                        label={L('разв.', 'rev.')}
                        ariaLabel={L('Разворот', 'Turn')}
                        onChange={(v) =>
                          setContest((c) =>
                            c ? { ...c, events: c.events.map((x, i) => (i === idx ? { ...x, turn: v } : x)) } : c,
                          )
                        }
                      />
                      <input
                        type="number"
                        aria-label={L(
                          `${(EVENT_META as any)[ev.id]?.label || ev.id}: высота, см`,
                          `${(EVENT_META as any)[ev.id]?.label || ev.id}: height, cm`,
                        )}
                        value={ev.heightCm || ''}
                        placeholder={L('высота', 'height')}
                        onChange={(e) =>
                          setContest((c) =>
                            c
                              ? {
                                  ...c,
                                  events: c.events.map((x, i) =>
                                    i === idx ? { ...x, heightCm: Number(e.target.value) || 0 } : x,
                                  ),
                                }
                              : c,
                          )
                        }
                        style={{
                          width: 76,
                          minHeight: 44,
                          padding: '8px 6px',
                          fontSize: 12,
                          background: 'var(--surface-2, #181d26)',
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          borderRadius: 10,
                          color: 'var(--text, #f8fafc)',
                        }}
                      />
                      {(ev.format === 'ladder' || ev.id.includes('stone') || ev.id.includes('sandbag')) && (
                        <input
                          type="text"
                          aria-label={L(
                            `${(EVENT_META as any)[ev.id]?.label || ev.id}: веса лестницы, кг`,
                            `${(EVENT_META as any)[ev.id]?.label || ev.id}: ladder weights, kg`,
                          )}
                          value={(ev.ladderWeights || []).join(',')}
                          placeholder="100,110,120"
                          onChange={(e) =>
                            setContest((c) =>
                              c
                                ? {
                                    ...c,
                                    events: c.events.map((x, i) =>
                                      i === idx
                                        ? {
                                            ...x,
                                            ladderWeights: e.target.value
                                              .split(',')
                                              .map((v) => Number(v.trim()))
                                              .filter((v) => v > 0),
                                          }
                                        : x,
                                    ),
                                  }
                                : c,
                            )
                          }
                          style={{
                            flex: 1,
                            minWidth: 120,
                            minHeight: 44,
                            padding: '8px',
                            fontSize: 12,
                            background: 'var(--surface-2, #181d26)',
                            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                            borderRadius: 10,
                            color: 'var(--text, #f8fafc)',
                          }}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setContest((c) => (c ? { ...c, events: c.events.filter((_, i) => i !== idx) } : c))
                        }
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          background: 'rgba(239,68,68,0.14)',
                          border: '1px solid rgba(239,68,68,0.24)',
                          color: '#fecaca',
                          cursor: 'pointer',
                          fontSize: 15,
                          fontWeight: 700,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <StrengthPopupSelect
                      label={L('Добавить ивент', 'Add event')}
                      value=""
                      strong
                      onChange={(id) => {
                        if (!id) return;
                        setContest((c) =>
                          c
                            ? {
                                ...c,
                                events: [
                                  ...c.events,
                                  {
                                    id,
                                    format:
                                      (EVENT_META as any)[id]?.class === 'loading_race'
                                        ? 'loading_race'
                                        : (EVENT_META as any)[id]?.class === 'reps_60s'
                                          ? 'reps_60s'
                                          : 'max',
                                    weight: 100,
                                  } as any,
                                ],
                              }
                            : { name: L('Кастом', 'Custom'), events: [{ id, format: 'max', weight: 100 } as any] },
                        );
                      }}
                      options={[
                        {
                          id: '',
                          label: L('— выбрать ивент —', '— choose an event —'),
                          desc: L('добавит в пакет с весом 100 кг', 'adds to the package at 100 kg'),
                        },
                        ...Object.keys(EVENT_META).map((id) => ({
                          id,
                          label: (EVENT_META as any)[id]?.label || id,
                          desc: (EVENT_META as any)[id]?.class,
                        })),
                      ]}
                    />
                  </div>
                  {contestSim && (
                    <div
                      style={{
                        background: 'rgba(245,158,11,0.10)',
                        border: '1px solid rgba(245,158,11,0.22)',
                        borderRadius: 10,
                        padding: '8px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {contestSim.hasEstimate ? (
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                          🏆 {L('Симулятор:', 'Simulator:')} {contestSim.totalPoints} pts → {contestSim.predictedPlace}{' '}
                          {L('место из 10', 'of 10')}
                        </div>
                      ) : (
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#f59e0b' }}>
                          🏆{' '}
                          {L(
                            'Симулятор: прогноза нет — не хватает данных по ивентам',
                            'Simulator: no forecast — not enough event data',
                          )}
                        </div>
                      )}
                      {contestSim.weakEvents.length > 0 && (
                        <div style={{ fontSize: 10, color: '#f59e0b' }}>
                          {L('Слабые:', 'Weak:')} {contestSim.weakEvents.join(', ')} —{' '}
                          {L('объём ×1.15 на них', 'volume ×1.15 for them')}
                        </div>
                      )}
                      {!contestSim.hasEstimate && contestSim.noDataNote && (
                        <div style={{ fontSize: 10, color: '#f59e0b' }}>{contestSim.noDataNote}</div>
                      )}
                      {contestSim.noData.length > 0 && (
                        <div style={{ fontSize: 10, color: '#f59e0b' }}>
                          ⚠ {L('Без честной базы (очки не начислены):', 'No honest base (points not awarded):')}{' '}
                          {contestSim.noData.join(', ')} —{' '}
                          {L('задайте свой ПМ по этим ивентам', 'set your 1RM for these events')}
                        </div>
                      )}
                      <div style={{ fontSize: 10, color: '#f59e0b' }}>
                        {L('Оценено ивентов:', 'Events assessed:')} {contestSim.events.filter((e) => e.hasData).length}{' '}
                        {L('из', 'of')} {contestSim.events.length}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {!contest && (
                <InfoBanner tone="info">
                  {L(
                    'Без пакета — план generic. Выбери пресет для PRO-контеста.',
                    'No package — the plan is generic. Pick a preset for a PRO contest.',
                  )}
                </InfoBanner>
              )}
            </SectionCard>
          )}
          <div
            data-ss="split-list"
            style={{ display: 'flex', flexDirection: 'column', gap: 8, opacity: cycleId ? 0.45 : 1 }}
          >
            <div style={{ fontSize: 10, color: 'var(--text, #f8fafc)' }}>
              {cycleId
                ? L(
                    'Сплит перекрыт интернет-циклом (дни/недели из шаблона)',
                    'Split overridden by the online cycle (days/weeks from the template)',
                  )
                : L('Сплит для параметрического плана', 'Split for the parametric plan')}
            </div>
            {STRENGTH_SPORT_PATTERNS.filter((p) => p.mode === mode || p.mode === 'any').map((p) => {
              const active = patternId
                ? patternId === p.id
                : p.id === recommendStrengthSportPattern(mode, days, level, goal, equipment).id;
              // Rolling-цикл не выравнивается по календарной неделе: показываем 7 дней
              // (4-дневный цикл + его продолжение), чтобы сдвиг сессий был виден.
              const previewDays = isRollingPattern(p) ? [...p.schedule, ...p.schedule].slice(0, 7) : p.schedule;
              const preview = previewDays
                .map((s) => (s.kind === 'тренировка' ? (s.sessionTag || 'тренировка').slice(0, 4) : L('отд', 'rest')))
                .join(' · ');
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPatternId(p.id)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 14,
                    cursor: 'pointer',
                    transition: 'all 0.18s ease',
                    minHeight: 72,
                    background: 'var(--surface-2, #181d26)',
                    border: `1px solid ${active ? modeBorder : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    borderLeft: `4px solid ${active ? modeColor : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                    color: 'var(--text, #f8fafc)',
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <b style={{ fontSize: 15, color: 'var(--text, #f8fafc)' }}>{p.name}</b>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: active ? modeColor : 'var(--text-secondary, rgba(248,250,252,0.82))',
                        background: active ? modeSoft : 'var(--surface-3, #202733)',
                        padding: '5px 12px',
                        borderRadius: 22,
                        border: `1px solid ${active ? modeBorder : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                      }}
                    >
                      {patternFrequencyLabel(p)}
                    </span>
                  </div>
                  {active && (
                    <>
                      <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.45 }}>
                        {p.description}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: 'var(--text, #f8fafc)',
                          marginTop: 6,
                          fontFamily: 'ui-monospace, monospace',
                          background: 'var(--surface-2, #181d26)',
                          padding: '6px 8px',
                          borderRadius: 10,
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        {preview}
                      </div>
                      {isRollingPattern(p) && (
                        <div
                          data-ss="rolling-hint"
                          style={{
                            fontSize: 11,
                            lineHeight: 1.45,
                            marginTop: 6,
                            padding: '8px 10px',
                            borderRadius: 10,
                            background: 'rgba(245,158,11,0.10)',
                            border: '1px solid rgba(245,158,11,0.28)',
                          }}
                        >
                          <div style={{ color: '#f59e0b', fontWeight: 700 }}>
                            {L(
                              `Rolling 3/1: ${p.sessionsPerRotation} тренировки → ${p.rotationDays - p.sessionsPerRotation} отдых, цикл ${p.rotationDays} дня. Неделя не выравнивается: ≈${weeklySessionEquivalent(p)} сессий/нед, в некоторых неделях 6 сессий — это не ошибка слайдера.`,
                              `Rolling 3/1: ${p.sessionsPerRotation} sessions → ${p.rotationDays - p.sessionsPerRotation} rest, ${p.rotationDays}-day cycle. The week does not align: ≈${weeklySessionEquivalent(p)} sessions/wk, some weeks have 6 sessions — this is not a slider error.`,
                            )}
                          </div>
                          <div style={{ color: 'var(--text, #f8fafc)', marginTop: 4 }}>
                            {L(
                              'Даты сессий сдвигаются через неделю; восстановление — 1 отдых после 3 тяжёлых.',
                              'Session dates shift week to week; recovery — 1 rest after 3 heavy sessions.',
                            )}
                          </div>
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: 12,
                          color: modeColor,
                          fontWeight: 800,
                          marginTop: 6,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: modeColor,
                          }}
                        />{' '}
                        {L('Выбран —', 'Selected —')}{' '}
                        {p.schedule
                          .filter((s) => s.kind === 'тренировка')
                          .map((s) => s.sessionTag)
                          .join(', ')}
                      </div>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {mode === 'strongman' && (
            <EventCard
              title={L('Medley превью — до сборки', 'Medley preview — before building')}
              subtitle={L(
                'Настрой дистанции/cap до генерации — 90с переход, cap 180с в плане',
                'Set distances/caps before generation — 90 s transitions, 180 s cap in the plan',
              )}
              events={medleyPreview.map((e) => ({
                id: e.id,
                label: e.label,
                distanceM: e.distanceM,
                timeCapS: e.timeCapS,
              }))}
              onChange={(id, patch) => {
                setMedleyPreview((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
                setMedleyTouched((prev) => ({
                  ...prev,
                  [id]: {
                    ...(prev[id] || {}),
                    ...(patch.distanceM != null ? { distanceM: true } : {}),
                    ...(patch.timeCapS != null ? { timeCapS: true } : {}),
                  },
                }));
              }}
              preview
            />
          )}
          {pmHint && !pmHintDismissed && pmHint.suggestions.length > 0 && (
            <div data-ss="pm-hint-from-log" role="status" aria-live="polite">
              <SectionCard
                icon="🧾"
                title={L('Подсказка ПМ из журнала', '1RM hint from the log')}
                subtitle={L(
                  'Advisory: только предложение по валидным подходам (made=true); вес недель не пересчитывается; применение — вручную',
                  'Advisory: only a suggestion from valid sets (made=true); week weights are not recalculated; apply manually',
                )}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {pmHint.suggestions.map((sg) => {
                    const basis = Array.isArray(sg.basis) ? sg.basis : [];
                    const best = basis[0];
                    return (
                      <div
                        key={sg.key}
                        data-ss="pm-hint-item"
                        data-lift={sg.key}
                        style={{
                          fontSize: 12.5,
                          color: 'var(--text, #f8fafc)',
                          lineHeight: 1.45,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        <b>{L(WM_LABEL_RU[sg.key] || sg.key, SS_WM_LABEL_EN[sg.key] || sg.key)}</b>
                        {L(': из журнала ', ': from the log ')}
                        {sg.currentMaxKg} → {sg.suggestedMaxKg} {L('кг', 'kg')}
                        {best
                          ? L(
                              ` (e1RM ${best.e1rmKg} кг; факт ${best.weightKg}×${best.reps}, нед ${best.week})`,
                              ` (e1RM ${best.e1rmKg} kg; actual ${best.weightKg}×${best.reps}, wk ${best.week})`,
                            )
                          : ''}
                        {sg.clamped ? L(' · кламп ×0.85..×1.15', ' · clamp ×0.85..×1.15') : ''}
                      </div>
                    );
                  })}
                  {pmHint.note && (
                    <div style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45 }}>{pmHint.note}</div>
                  )}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      data-ss="pm-hint-apply"
                      aria-label={L('Применить подсказку ПМ из журнала', 'Apply the 1RM hint from the log')}
                      onClick={applyPmHintFromLog}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      {L('Применить подсказку', 'Apply hint')}
                    </button>
                    <button
                      type="button"
                      data-ss="pm-hint-dismiss"
                      aria-label={L('Скрыть подсказку ПМ из журнала', 'Hide the 1RM hint from the log')}
                      onClick={() => setPmHintDismissed(true)}
                      style={{ ...BTN_SMALL, minHeight: 44 }}
                    >
                      {L('Скрыть', 'Hide')}
                    </button>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}
          <div data-ss="readiness-card">
            <SectionCard
              icon="✅"
              title={L('Готовность к сборке', 'Build readiness')}
              subtitle={L(
                'Чек-лист перед сборкой · предупреждения не блокируют',
                'Pre-build checklist · warnings do not block',
              )}
            >
              {readinessChecks.map((c) => (
                <div
                  key={c.id}
                  data-ss={`readiness-${c.id}`}
                  data-status={c.status}
                  style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                >
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                    <span aria-hidden>{c.status === 'ok' ? '🟢' : c.status === 'info' ? 'ℹ️' : '🟠'}</span> {c.text}
                  </div>
                  {(c.action || c.fix) && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {c.action && (
                        <button
                          type="button"
                          data-ss={c.action === 'params' ? 'readiness-go-params' : 'readiness-go-athlete'}
                          aria-label={c.actionLabel || L('Перейти', 'Go')}
                          onClick={() => go(c.action as Step)}
                          style={{ ...BTN_SMALL, minHeight: 44, alignSelf: 'flex-start' }}
                        >
                          {c.actionLabel ||
                            (c.action === 'params' ? L('К параметрам', 'To parameters') : L('К атлету', 'To athlete'))}
                        </button>
                      )}
                      {c.fix && (
                        <button
                          type="button"
                          data-ss={`readiness-fix-${c.fix.id}`}
                          aria-label={c.fix.label}
                          onClick={() => handleReadinessFix(c.fix!)}
                          style={{
                            ...BTN_SMALL,
                            minHeight: 44,
                            alignSelf: 'flex-start',
                            background: 'var(--surface-2, #181d26)',
                          }}
                        >
                          {c.fix.label}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </SectionCard>
          </div>
          {(ssValidation.errors.length > 0 || (paramsValidation?.errors?.length ?? 0) > 0) &&
            (() => {
              const errs = ssValidation.errors.length > 0 ? ssValidation.errors : paramsValidation!.errors;
              return (
                <div data-ss="params-validation" role="alert" aria-live="assertive">
                  <InfoBanner tone="warn" live={false}>
                    <div style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.5 }}>
                      {L(
                        'Параметры не прошли проверку схемы — сборка не запущена:',
                        'Parameters failed schema validation — build not started:',
                      )}
                      <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                        {errs.slice(0, 3).map((e, i) => (
                          <li key={i}>{e.message}</li>
                        ))}
                      </ul>
                    </div>
                  </InfoBanner>
                </div>
              );
            })()}
          {ssValidation.warnings.length > 0 && (
            <div
              data-ss="params-validation-warnings"
              role="status"
              aria-live="polite"
              style={{ fontSize: 12, color: TEXT_2, opacity: 0.86, lineHeight: 1.45, overflowWrap: 'anywhere' }}
            >
              {ssValidation.warnings.slice(0, 4).join(' · ')}
            </div>
          )}
          {(() => {
            const compact = workMode === 'quick';
            const summ = ssSummary;
            const warnStatus =
              summ.warningNotes.some((w) => /Красный|делод|осторожност|демо-весах/i.test(w)) ||
              summ.missing.some((m) => !/инфо/i.test(m));
            return (
              <div data-ss="input-summary">
                <SectionCard
                  icon="🧾"
                  title={L('Что учтено и чего не хватает', 'What is accounted for and what is missing')}
                  subtitle={L(
                    'Сводка входа перед сборкой · совпадает с проверкой параметров и предупреждениями плана',
                    'Pre-build input summary · matches parameter validation and plan warnings',
                  )}
                  summary={
                    compact
                      ? L(
                          `учтено: ${summ.accounted.length} · не хватает: ${summ.missing.length}`,
                          `accounted: ${summ.accounted.length} · missing: ${summ.missing.length}`,
                        )
                      : L(
                          `${summ.accounted.length} учтено · ${summ.missing.length} не хватает`,
                          `${summ.accounted.length} accounted · ${summ.missing.length} missing`,
                        )
                  }
                  status={warnStatus ? 'warn' : 'ok'}
                >
                  {compact ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div
                        data-ss="summary-accounted"
                        style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
                      >
                        {L('Что учтено:', 'Accounted for:')} {summ.accounted.length} —{' '}
                        {summ.accounted.slice(0, 3).join(' · ')}
                      </div>
                      <div
                        data-ss="summary-missing"
                        style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
                      >
                        <b>{L('Чего не хватает:', 'Missing:')}</b>{' '}
                        {summ.missing.length ? summ.missing.join(' · ') : '—'}
                      </div>
                      <div
                        data-ss="summary-warnings"
                        style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
                      >
                        <b>{L('Что будет с предупреждением:', 'What happens to the warning:')}</b>{' '}
                        {summ.warningNotes.join(' ')}
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                          gap: 8,
                        }}
                      >
                        <div
                          data-ss="summary-accounted"
                          style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45, minWidth: 0 }}
                        >
                          <div style={{ fontWeight: 800, marginBottom: 4 }}>{L('Что учтено', 'Accounted for')}</div>
                          <ul style={{ margin: 0, paddingLeft: 16 }}>
                            {summ.accounted.map((x, i) => (
                              <li key={i}>{x}</li>
                            ))}
                          </ul>
                        </div>
                        <div
                          data-ss="summary-missing"
                          style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45, minWidth: 0 }}
                        >
                          <div style={{ fontWeight: 800, marginBottom: 4 }}>{L('Чего не хватает', 'Missing')}</div>
                          {summ.missing.length ? (
                            <ul style={{ margin: 0, paddingLeft: 16 }}>
                              {summ.missing.map((x, i) => (
                                <li key={i}>{x}</li>
                              ))}
                            </ul>
                          ) : (
                            <div>—</div>
                          )}
                        </div>
                      </div>
                      <div
                        data-ss="summary-warnings"
                        role="status"
                        aria-live="polite"
                        style={{
                          fontSize: 12.5,
                          color: 'var(--text, #f8fafc)',
                          lineHeight: 1.45,
                          background: 'rgba(255,159,10,0.08)',
                          border: '1px solid rgba(255,159,10,0.22)',
                          borderRadius: 10,
                          padding: '8px 10px',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        <div style={{ fontWeight: 800, marginBottom: 2 }}>
                          {L('Что будет с предупреждением', 'What happens to the warning')}
                        </div>
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                          {summ.warningNotes.map((x, i) => (
                            <li key={i}>{x}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </SectionCard>
              </div>
            );
          })()}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              data-ss="pick-program-instead"
              aria-label={L(
                'Подобрать готовую программу вместо генерации',
                'Pick a ready program instead of generating',
              )}
              onClick={() => openCatalogFrom('builder')}
              style={{ ...BTN_SMALL, minHeight: 44, flex: '1 1 220px' }}
            >
              📚 {L('Подобрать готовую программу вместо генерации', 'Pick a ready program instead of generating')}
            </button>
          </div>
          {workMode === 'quick' &&
            (quickAcksAll ? (
              <div
                data-ss="quick-ack-hint"
                role="status"
                aria-live="polite"
                style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
              >
                {L('Мини-скрин пройден — можно собирать.', 'Mini-screen passed — ready to build.')}
              </div>
            ) : (
              <div
                id="quick-safety-missing"
                data-ss="quick-safety-missing"
                role="status"
                aria-live="polite"
                style={{ fontSize: 12.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}
              >
                <span data-ss="quick-ack-hint">
                  {L(
                    'Отметьте все 3 подтверждения — без них сборка недоступна.',
                    'Tick all 3 confirmations — building is unavailable without them.',
                  )}
                </span>{' '}
                {L('Подтверждения — на шаге «Старт».', 'Confirmations are on the “Start” step.')}
              </div>
            ))}
          <button
            type="button"
            data-ss="build"
            onClick={build}
            disabled={building || quickBuildBlocked}
            aria-describedby={quickBuildBlocked ? 'quick-safety-missing' : undefined}
            title={
              quickBuildBlocked
                ? L(
                    'Отметьте все 3 подтверждения мини-скрина на шаге «Старт»',
                    'Tick all 3 mini-screen confirmations on the “Start” step',
                  )
                : undefined
            }
            style={{
              ...(mode === 'strongman' ? BTN_STRONG : BTN_PRIMARY),
              width: '100%',
              padding: '18px 22px',
              fontSize: 17,
              borderRadius: 18,
              opacity: building || quickBuildBlocked ? 0.6 : 1,
            }}
          >
            {L('✦ Собрать план', '✦ Build plan')}{' '}
            {cycleId
              ? L(
                  `· 📚 ${cycleId} (${cycleMode === 'faithful' ? 'дословно' : 'adapt'})`,
                  `· 📚 ${cycleId} (${cycleMode === 'faithful' ? 'faithful' : 'adapt'})`,
                )
              : patternId
                ? `· ${patternId}`
                : ''}
          </button>
          {building && (
            <div
              role="status"
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: TEXT_2,
                textAlign: 'center',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                padding: '10px 12px',
                borderRadius: 12,
              }}
            >
              ⏳ {buildStage}
            </div>
          )}
          <div data-ss="wizard-nav" style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                const p = prevVisibleStep('split');
                if (p) go(p);
              }}
              style={{ ...BTN, flex: 1 }}
            >
              {L('← Назад', '← Back')}
            </button>
          </div>
        </div>
      )}

      {step === 'quality' && workMode !== 'quick' && (
        <StrengthSportQualityStep
          plan={plan}
          mode={mode}
          workMode={workMode}
          weakPoints={weakPoints}
          setWeakPoints={setWeakPoints}
          diagnosticLevel={diagnosticLevel}
          acwr={acwr}
          contestSim={contestSim}
          pedSubstances={pedSubstances}
          pedPhase={pedPhase}
          setPedPhase={setPedPhase}
          pedContested={pedContested}
          setPedContested={setPedContested}
          handleOpenPharma={handleOpenPharma}
          checkin={checkin}
          setCheckin={setCheckin}
          setAutoDeload={setAutoDeload}
          setMsg={setMsg}
          clearMsgLater={clearMsgLater}
          equipment={equipment}
          setEquipment={setEquipment}
          gymProfileList={gymProfileList}
          gymDeleteConfirmId={gymDeleteConfirmId}
          setGymDeleteConfirmId={setGymDeleteConfirmId}
          gymProfileName={gymProfileName}
          setGymProfileName={setGymProfileName}
          applyGymProfile={applyGymProfile}
          saveCurrentGymProfile={saveCurrentGymProfile}
          confirmDeleteGymProfile={confirmDeleteGymProfile}
          injuries={injuries}
          setInjuries={setInjuries}
          mobility={mobility}
          setMobility={setMobility}
          injInput={injInput}
          setInjInput={setInjInput}
          allowExotic={allowExotic}
          setAllowExotic={setAllowExotic}
          avoidAxialLoad={avoidAxialLoad}
          setAvoidAxialLoad={setAvoidAxialLoad}
          tireFixedMass={tireFixedMass}
          setTireFixedMass={setTireFixedMass}
          bodyweightCapability={bodyweightCapability}
          setBodyweightCapability={setBodyweightCapability}
          painNeedsAttention={painNeedsAttention}
          openTrainingTab={openTrainingTab}
          navRow={renderNavRow(prevVisibleStep('quality'), nextVisibleStep('quality'))}
        />
      )}

      {step === 'export' && (
        <StrengthSportExportStep
          plan={plan}
          annual={annual}
          msg={msg}
          setMsg={setMsg}
          clearMsgLater={clearMsgLater}
          demoBanner={renderDemoBanner()}
          weightCutProtocol={renderWeightCutProtocol()}
          demoAck={renderDemoAck()}
          demoBlocked={demoBlocked}
          exportToUserProgram={exportToUserProgram}
          handleExportJson={handleExportJson}
          handleCoachPackage={handleCoachPackage}
          handleImportPlanFile={handleImportPlanFile}
          importPlanInputRef={importPlanInputRef}
          handleLibraryLoad={handleLibraryLoad}
          handleLibraryDeleted={handleLibraryDeleted}
          mode={mode}
          weeks={weeks}
          annualCycleSel={annualCycleSel}
          meet2Date={meet2Date}
          setMeet2Date={setMeet2Date}
          meet3Date={meet3Date}
          setMeet3Date={setMeet3Date}
          season={season}
          navEmpty={renderNavRow(prevVisibleStep('export'), null)}
          navFooter={renderNavRow('quality', 'plan', L('К плану →', 'To plan →'))}
        />
      )}

      {step === 'tools' && workMode === 'pro' && (
        <StrengthSportToolsStep
          workMode={workMode}
          cycleId={cycleId}
          weeks={weeks}
          days={days}
          workMax={workMax}
          userWorkMaxKeys={userWorkMaxKeys}
          plan={plan}
          go={go}
          exportLocked={exportLocked}
          navRow={renderNavRow(prevVisibleStep('tools'), null)}
        />
      )}

      {step === 'plan' && plan && (
        <>
          <SectionCard
            icon="📊"
            title={L('Аналитика плана (PRO)', 'Plan analytics (PRO)')}
            subtitle={L(
              'Соотношения лифтов · объём/INOL · прогноз · попытки · GAMX',
              'Lift ratios · volume/INOL · forecast · attempts · GAMX',
            )}
            collapsible
            defaultOpen={false}
            summary={L('PRO-отчёты свёрнуты — раскрыть', 'PRO reports are collapsed — open')}
          >
            <div data-ss="plan-analytics">
              <TaAuditCards plan={plan} />
            </div>
            <div data-ss="plan-coach-host">
              <StrengthPlanCoachCard
                plan={plan}
                refreshTick={coachRefreshTick}
                onOpenStep={goStep}
                defaultOpen={false}
              />
            </div>
          </SectionCard>
          {renderWeightCutProtocol()}
          <StrengthSportPlanView
            plan={plan}
            mode={mode}
            workMode={workMode}
            modeColor={modeColor}
            days={days}
            bodyweight={bodyweight}
            sex={sex}
            outside={outside}
            outsideMetrics={outsideMetrics}
            expandedWeek={expandedWeek}
            onToggleWeek={(w) => setExpandedWeek(w)}
            onUpdateEx={updateEx}
            onUpdateSet={updateSet}
            onMoveEx={moveEx}
            onMedleyChange={handleMedleyChange}
            annual={annual}
            onAnnualChange={(ann) => {
              // Контракт false: при отказе хранилища состояние/история PlanView не двигаются,
              // success-тост не перетирает предупреждение о квоте.
              if (!annualSavedNow(ann)) {
                setMsg(
                  L(
                    '⚠ Год не сохранён — нет места в хранилище (изменение пропадёт при перезагрузке)',
                    '⚠ Year not saved — no storage space (the change will be lost on reload)',
                  ),
                );
                clearMsgLater(3600);
                return false;
              }
              // Правки года (недели/удаление блока) синкаем в общий год, а не только метаданные.
              let sync: { ok: boolean; note?: string };
              try {
                sync = syncStrengthAnnualToGeneral(ann);
              } catch (e) {
                sync = { ok: false, note: e instanceof Error ? e.message : String(e) };
              }
              if (!sync.ok) {
                setMsg(
                  L(
                    `⚠ Год сохранён, но не синхронизирован с общим планом: ${sync.note || 'неизвестно'}`,
                    `⚠ Year saved, but not synced with the general plan: ${sync.note || 'unknown'}`,
                  ),
                );
                clearMsgLater(4200);
              }
              setAnnual(ann);
              return true;
            }}
            annualCycleSel={annualCycleSel}
            onAnnualCycleSel={setAnnualCycleSel}
            rankedCycles={rankedCycles}
            msg={msg}
            setMsg={setMsg}
            seasonGppWeeks={seasonGppWeeks}
            setSeasonGppWeeks={setSeasonGppWeeks}
            seasonTransWeeks={seasonTransWeeks}
            setSeasonTransWeeks={setSeasonTransWeeks}
            onExportProgram={exportToUserProgram}
            onBuildSeason={handleBuildSeason}
            onBuildAnnualFromCycles={handleBuildAnnualFromCycles}
            onLogChange={() => setCoachRefreshTick((t) => t + 1)}
            onReplaceExercise={(next) => {
              // Контракт false: при отказе хранилища состояние плана не меняем,
              // иначе история PlanView разойдётся с фактическим планом.
              const refreshed = refreshStrengthSportDerived(next as any) as StrengthSportPlan;
              const ok = saveStrengthSportPlan(refreshed);
              if (!ok) {
                setMsg(L('⚠ Замена не сохранена (квота)', '⚠ Replacement not saved (quota)'));
                clearMsgLater(2400);
                return false;
              }
              setPlan(refreshed);
              setMsg(L('План обновлён: замена упражнения', 'Plan updated: exercise replaced'));
              clearMsgLater(2400);
              return true;
            }}
            onUpdatePlan={(next) => {
              // Волна 6: undo/redo и сдвиг дат из PlanView. Успешный статус показывает
              // сам PlanView (doMsg), здесь — только ошибка сохранения.
              const refreshed = refreshStrengthSportDerived(next as any) as StrengthSportPlan;
              const ok = saveStrengthSportPlan(refreshed);
              if (!ok) {
                setMsg(L('⚠ Правка не сохранена (квота)', '⚠ Edit not saved (quota)'));
                clearMsgLater(2400);
                return false;
              }
              setPlan(refreshed);
              // Волна 18: дублирование недели меняет длину плана — синкаем weeks мастера,
              // не трогая остальные (возможно несохранённые) поля мастера. Слайдер ограничен 16.
              try {
                const prevWeeks = Number((plan as any)?.weeks);
                const nextWeeks = Number((refreshed as any)?.weeks);
                if (Number.isFinite(nextWeeks) && nextWeeks !== prevWeeks) {
                  if (nextWeeks >= 2 && nextWeeks <= 16) {
                    if (nextWeeks !== weeks) setWeeks(nextWeeks);
                  } else if (nextWeeks > 16) {
                    if (weeks !== 16) setWeeks(16);
                    setMsg(
                      L(
                        '⚠ План длиннее 16 недель — мастер ограничен 16',
                        '⚠ Plan is longer than 16 weeks — the wizard is capped at 16',
                      ),
                    );
                    clearMsgLater(3200);
                  }
                }
              } catch {}
              // Волна 15: калибровка ПМ в PlanView меняет plan.workMax — синкаем ПМ мастера.
              // Волна 16 (P2-1): только ДЕЛЬТА относительно предыдущего плана (plan.workMax),
              // а не сравнение с мастером. Обычные правки/undo/сдвиг дат workMax плана не
              // меняют → мастер не трогаем (не затираем несохранённые ПМ пользователя и не
              // переписываем мастер прогрессированным ПМ после кросс-мезо: progHash остаётся
              // согласован, следующая сборка не даёт двойную прогрессию).
              // Синкаем только ключи, изменившиеся между plan.workMax и refreshed.workMax
              // (калибровка ПМ / пересборка / replan).
              try {
                const prevWm =
                  plan && (plan as any).workMax && typeof (plan as any).workMax === 'object'
                    ? safeWorkMaxPatch((plan as any).workMax)
                    : null;
                const nextWm = safeWorkMaxPatch((refreshed as any).workMax);
                if (prevWm) {
                  const changedKeys = Object.keys(nextWm).filter((k) => {
                    const before = prevWm[k];
                    return before === undefined || before !== nextWm[k];
                  });
                  if (changedKeys.length) {
                    const curWm: Record<string, any> =
                      workMax && typeof workMax === 'object' ? (workMax as Record<string, any>) : {};
                    const merged: Record<string, any> = { ...curWm };
                    for (const k of changedKeys) merged[k] = nextWm[k];
                    setWorkMax(merged as any);
                    const snapKeys = (refreshed as any)?.inputSnapshot?.userWorkMaxKeys;
                    setUserWorkMaxKeys((prevKeys) => {
                      const prev = Array.isArray(prevKeys) ? prevKeys : [];
                      // Волна 16 (P3, ревью): объединяем provenance мастера, снапшота и
                      // изменённых ключей, а не заменяем список снапшотом — иначе
                      // несохранённые ПМ мастера (вне inputSnapshot.userWorkMaxKeys) теряли метку.
                      const union = [...prev, ...(Array.isArray(snapKeys) ? snapKeys : []), ...changedKeys];
                      return userWorkMaxKeysOf(merged, union);
                    });
                  }
                }
              } catch {}
              // Сдвиг дат в PlanView синкаем с мастером безусловно: дата пика — как в плане;
              // дата старта — снапшот/первая сессия как есть (в т.ч. ±день, не только понедельник).
              try {
                const snap: any = (refreshed as any).inputSnapshot || {};
                if (typeof snap.competitionDate === 'string' && snap.competitionDate !== competitionDate) {
                  setCompetitionDate(snap.competitionDate);
                }
                let nextStart: string | null =
                  typeof snap.startDate === 'string' && isIsoDate(snap.startDate) ? snap.startDate : null;
                if (!nextStart) {
                  const ws = Array.isArray((refreshed as any).weeksData) ? (refreshed as any).weeksData : [];
                  for (const w of ws) {
                    const sessions = Array.isArray(w?.sessions) ? w.sessions : [];
                    for (const sess of sessions) {
                      if (typeof sess?.date === 'string' && isIsoDate(sess.date)) {
                        nextStart = sess.date;
                        break;
                      }
                    }
                    if (nextStart) break;
                  }
                }
                if (nextStart && nextStart !== startDate) setStartDate(nextStart);
              } catch {}
              return true;
            }}
          />
          <TaReferencePanel />
          <div data-ss="ta-rules-pro-host">
            <StrengthTaRulesCard defaultOpen={false} />
          </div>
          {(plan?.mode ?? mode) !== 'weightlifting' && (
            <>
              <div data-ss="sm-event-book-host">
                <StrengthSmEventPlaybookCard defaultOpen={false} />
              </div>
              <div data-ss="sm-cue-pack-host">
                <StrengthSmCuePackCard defaultOpen={false} />
              </div>
            </>
          )}
        </>
      )}
      {step === 'plan' && plan && renderNavRow('split', nextVisibleStep('plan'))}
      {step === 'plan' && !plan && (
        <SectionCard
          icon="📋"
          title={L('Плана пока нет', 'No plan yet')}
          subtitle={L(
            'Здесь появятся сводка, гант, попытки и недели',
            'The summary, Gantt chart, attempts and weeks will appear here',
          )}
        >
          <div style={{ textAlign: 'center', fontSize: 44, lineHeight: 1, padding: '8px 0 4px' }} aria-hidden="true">
            📋
          </div>
          <div style={{ fontSize: 14, color: TEXT_2, textAlign: 'center', lineHeight: 1.55 }}>
            {L(
              'Выбери сплит и нажми «Собрать план» — выдача строится под режим, цель и слабые зоны.',
              'Choose a split and press “Build plan” — the output is built around the mode, goal and weak zones.',
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setStep('split')} style={{ ...BTN, flex: 1 }}>
              {L('← К сплиту', '← To split')}
            </button>
            <button
              type="button"
              data-ss="build"
              onClick={build}
              disabled={building || quickBuildBlocked}
              title={
                quickBuildBlocked
                  ? L(
                      'Отметьте все 3 подтверждения мини-скрина на шаге «Старт»',
                      'Tick all 3 mini-screen confirmations on the “Start” step',
                    )
                  : undefined
              }
              style={{
                ...(mode === 'strongman' ? BTN_STRONG : BTN_PRIMARY),
                flex: 1.4,
                opacity: building || quickBuildBlocked ? 0.6 : 1,
              }}
            >
              {L('✦ Собрать план', '✦ Build plan')}
            </button>
          </div>
          {building && (
            <div
              role="status"
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: TEXT_2,
                textAlign: 'center',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                padding: '10px 12px',
                borderRadius: 12,
              }}
            >
              ⏳ {buildStage}
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
};
