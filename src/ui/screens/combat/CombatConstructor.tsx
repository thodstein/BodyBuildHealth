/**
 * CombatConstructor.tsx — изолированный PRO-конструктор для единоборств.
 * Структура в стиле ББ-авто (модерн): 7 шагов params → athlete → outside →
 * split → plan → quality → export с группами ПАРАМЕТРЫ/ПЛАН/ВЫДАЧА,
 * «Далее/Назад», аккордеонами с саммари. Движки/строки/aria 1-в-1,
 * DOM-хуки .cb-* для APK-слоя (§92/§93) сохранены.
 */
import React from 'react';
import {
  buildCombatPlan,
  combatTestPersistenceFromSnapshot,
  mergeCombatTestWorkMax,
  cbExerciseName,
  cbTechniqueFor,
  resolveCombatSwapMeta,
  validateCombatPlan,
  weightForCombatExercise,
} from '../../../engines/combat/combat-builder.engine';
import {
  COMBAT_MESO_MAP_KEY,
  recordMesoPlan,
  rescaleWarmup,
  resolveMesocycleBase,
  validateExPatch,
} from './combat-edit-guard';
import { ruCount, RU_CYCLES } from '../../../engines/ru-plural';
import {
  finalizeCombatPlan,
  buildCombatReport,
  isCombatPlanBlocked,
  recomputeImpactLoad,
} from '../../../engines/combat/combat-finalize.engine';
import { COMBAT_PATTERNS, recommendCombatPattern } from '../../../engines/combat/combat-split-patterns';
import { COMBAT_CYCLE_LIBRARY, getCombatCycle } from '../../../engines/combat/combat-cycle-library';
import type { OutsideLoad } from '../../../engines/outside-load.engine';
import {
  saveCombatPlan,
  loadCombatPlans,
  removeCombatPlan,
  migrateAllCombatStorage,
  buildCombatPlanJson,
  importCombatPlanJson,
} from '../../../engines/combat/combat-storage';
import { replanCombatRemainder } from '../../../engines/combat/combat-replan';
import { styleVariantsForDiscipline, getCombatStyleVariant } from '../../../engines/combat/combat-discipline-variants';
import { loadCombatVariants, type CombatVariant } from '../../../engines/combat/combat-variants';
import {
  clearCombatMevCalibration,
  sanitizeCombatMevCalibration,
} from '../../../engines/combat/combat-mev-calibration';
import {
  applyCombatMesocycle,
  combatMesocycleHash,
  shouldApplyCombatMesocycle,
} from '../../../engines/combat/combat-mesocycle';
import {
  buildAnnualATR,
  saveAnnualCB,
  loadAnnualCB,
  removeAnnualCB,
  buildAnnualPrintHtml,
  buildAnnualIcs,
  addCompetitionToAnnual,
  removeCompetitionFromAnnual,
  autoAnnualWithFightTaper,
  mergeAnnualPreservingManual,
  buildAnnualPlans,
  taperCreatedFor,
} from '../../../engines/combat/combat-annual';
import { autoCombatCyclePhase } from '../../../engines/combat/combat-female-cycle';
import { parseHoldSeconds } from '../../../engines/combat/combat-core.engine';
import { AnnualCard } from './combat-annual-card';
import { CbCampIntelCard } from './cb-camp-intel';
import { CbGymInventory, loadCombatInventory } from './cb-gym-inventory';
import {
  normalizeCombatInventory,
  saveCombatInventory,
  type CombatInventory,
} from '../../../engines/combat/combat-inventory';
import {
  clearCombatImpactBudget,
  readCombatImpactBudget,
  saveCombatImpactBudget,
} from '../../../engines/combat/combat-impact-budget';
import {
  buildCombatPrintHtml,
  downloadCombatCsv,
  downloadCombatIcs,
  printCombatPlan,
} from '../../../engines/combat/combat-print.engine';
import { downloadCombatXlsx } from '../../../engines/combat/combat-xlsx.engine';
import { buildCombatWarmup } from '../../../engines/combat/combat-warmup.engine';
import { copyOrShareText, printHtmlApk, saveTextFileApk, shareOutcomeLabel } from '../../../core/apk-share';
import { getUserProgram, trySaveUserProgram } from '../../../engines/user-program/program-store';
import type { CombatInput, CombatPlan } from '../../../engines/combat/combat.types';
import { getCombat } from '../../../engines/combat/combat-volume';
import { buildWeightCutProtocol } from '../../../engines/combat/combat-weight-cut.engine';
import { readCombatReadiness } from '../../../engines/combat/combat-readiness.engine';
import { CombatReadinessCard } from './combat-readiness-card';
import {
  weightClassesFor,
  weightClassLine,
  weightClassLimitValid,
  weightClassRulesetNote,
} from '../../../engines/combat/combat-weight-class.engine';
import { weightForCombatExerciseResolved, snapCombatWeightToEquipment } from '../../../engines/combat/combat-workmax';
import { tempoForCB, restForCB } from '../../../engines/combat/combat-loading';
import {
  validateSparringLoad,
  sparringWeeklyLoad,
  normalizeSparringLoad,
} from '../../../engines/combat/combat-sparring.engine';
import { screenCombatRedFlags } from '../../../engines/combat/combat-safety.engine';
import {
  combatToNutritionPayload,
  combatToCardioPayload,
  combatPlanToUserProgram,
} from '../../../engines/combat/combat-integration.engine';
import type { CombatNutritionPayload, CombatCardioPayload } from '../../../engines/combat/combat-integration.engine';
import { combatTestWeekSuggestion } from '../../../engines/combat/combat-test-week';
import { evaluateCombatDeloadTriggers } from '../../../engines/combat/combat-deload-trigger';
import { buildCombatPlanFact } from '../../../engines/combat/combat-plan-fact.engine';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { addCombat1Rm, loadCombat1Rm } from '../../../engines/combat/combat-1rm-journal';
import { getProfile, updateSection } from '../../../core/profile-manager';
import { exerciseWorkMaxToMuscle } from '../../../engines/workmax-exercises';
import { getPlannerApply, subscribePlannerApply, clearPlannerApply } from '../TrainingScreen_parts/planner-bridge';
import { CB_STRICT_GROUPS, cbStrictGroupFor, admitCombatExercise } from '../../../engines/combat/combat-selection';
import { getDiaryTrendCB, getDiaryTrendCBAsync, combatFactProgress } from '../../../engines/combat/combat-diary.engine';
import {
  loadHrvHistory,
  hrvEwma,
  hrvGrade,
  hrvFromHistory,
  combatACWRHonest,
} from '../../../engines/combat/combat-monitoring.engine';
import {
  loadRtp,
  recordCombatCut,
  rtpIncomplete,
  loadSparring,
  sparringJournalToLoad,
} from '../../../engines/combat/combat-measurements.engine';
import { localIsoDate } from '../../../core/local-date';
import { useCombatWizard, type WizardStep } from './useCombatWizard';
import {
  CARD_ACCENT,
  ROW,
  COL,
  LABEL,
  HINT,
  HINT_SM,
  BTN,
  BTN_PRIMARY,
  BTN_SMALL,
  BTN_GHOST,
  INPUT,
  SELECT,
  CHIP,
  CHIP_ACTIVE,
  PHASE_COLOR,
  DISCIPLINE_COLOR,
  ACCENT,
  ACCENT_GRAD,
  TEXT_3,
  SectionCard,
  StatTile,
  Badge,
  InfoBanner,
  GroupHeading,
  ChipToggle,
  Field,
  Divider,
  Highlight,
  AccentText,
  CombatPopupSelect,
  CombatPopupNumber,
  EQUIP_RU,
  MOBILITY_RU,
  LEVEL_RU,
  PHASE_RU,
  ZONE_RU,
  PERIODIZATION_RU,
  SESSION_TAG_RU,
  ruLabel,
  CbSwitch,
} from './CombatUI';
import {
  BTN as T_BTN,
  BTN_GHOST as T_BTN_GHOST,
  H as T_H,
  IN as T_IN,
  PlannerStepNav,
  usePlannerStepScroll,
  PLANNER_HEAD_BAR,
  PLANNER_HEAD_TITLE,
  PLANNER_STEP_NAV_WRAP,
  PLANNER_FLASH,
  bbCardChrome,
  bbIconTile,
  bbCardTitle,
  bbCardBadge,
  PlannerNestedCardContext,
  plannerTitleText,
} from '../TrainingScreen_parts/training-ui';
import { CombatPlanView, CbQualityMap, CbMesoCard, CbDiaryCard } from './CombatPlanView';
import {
  publishCombatSession,
  readCombatSessionOrigin,
  clearCombatSessionOrigin,
  type CombatSessionRequest,
} from './combat-start-session';
import { CbReadyLibrary, type CbReadyLibraryContext, type ReadyProgramPatch } from './cb-ready-library';
import { CbPedContextCard } from './cb-ped-context';
import { CbPedPicker } from './cb-ped-picker';
import { CbTravelWeeks, CbVolumeAdvancedCard } from './cb-advanced-controls';
import { CbPresetsCard } from './cb-presets';
import { CbTopHome } from './cb-top-home';
import { COMBAT_CONTENT_COUNTS } from '../../../engines/combat/combat-content-counts';
// P0-5: тяжёлые экраны-словари (86 упражнений / принципы+глоссарий) — отдельные чанки.
const CbExerciseLibrary = React.lazy(() =>
  import('./cb-exercise-library').then((m) => ({ default: m.CbExerciseLibrary })),
);
const CbCombatKnowledgeHub = React.lazy(() =>
  import('./cb-knowledge-hub').then((m) => ({ default: m.CbCombatKnowledgeHub })),
);
const CbProgressHub = React.lazy(() => import('./cb-progress-hub').then((m) => ({ default: m.CbProgressHub })));
import { combatPlanProgress, combatTodayIso } from '../../../engines/combat/combat-plan-progress';
import { combatStepLabel, setLocale, useCombatI18n } from './combat-i18n';
import type { CombatStartPreset } from '../../../engines/combat/combat-start-presets';

type Step = WizardStep;
/** Подписи шагов — в формате ББ-авто: номер + текст, эмодзи у шага выдачи. */
const STEP_LABEL_RU: Record<Step, string> = {
  params: '1 Параметры',
  athlete: '2 Атлет',
  outside: '3 Вне зала',
  split: '4 Сплит',
  plan: '5 План',
  quality: '6 Качество',
  export: '📤 Экспорт',
};
/** Группы задают ТОЛЬКО разделители, как в ББ-авто (названия не рисуются). */
const STEP_GROUPS: Step[][] = [['params', 'athlete', 'outside', 'split'], ['plan', 'quality'], ['export']];
const WM_LABEL_RU: Record<string, string> = {
  bench: 'Жим лёжа',
  squat: 'Присед',
  deadlift: 'Тяга',
  chest: 'Грудь',
  back: 'Спина',
  quads: 'Квадрицепс',
  hamstrings: 'Бицепс бедра',
  shoulders: 'Плечи',
};
/* RU-подписи для саммари/кнопок — те же строки, что в шитах выбора */
const DISC_RU: Record<string, string> = {
  boxing: 'Бокс',
  mma: 'ММА',
  wrestling: 'Борьба',
  kickboxing: 'Кикбоксинг',
  general: 'Общая',
};
const GOAL_RU: Record<string, string> = {
  power: 'Взрывная сила',
  endurance: 'Выносливость',
  maintenance: 'Поддержание',
  camp: 'Кэмп к бою',
  weight_cut: 'Весогонка',
};
const METHOD_RU: Record<string, string> = {
  compound_first: 'База первой',
  pre_exhaust: 'Предутомление',
  post_exhaust: 'Постутомление',
};
const DUP_RU: Record<string, string> = {
  off: 'DUP выкл',
  power_endurance: 'Сила/выносливость',
  heavy_light: 'Тяж/лёгк',
  conjugate: 'Сопряжённая',
};
const STYLE_RU: Record<string, string> = { striker: 'Ударник', grappler: 'Борец', hybrid: 'Гибрид' };
const TECH_RU: Record<string, string> = {
  none: 'Нет',
  rest_pause: 'Rest-pause',
  myo_reps: 'Myo-reps',
  cluster: 'Cluster 3×3 / 20с',
  contrast: 'Contrast тяж+плио',
};
const COND_RU: Record<string, string> = {
  auto: 'Авто',
  off: 'Выкл',
  aerobic: 'Aerobic Zone2',
  alactic: 'Алактатная',
  lactic: 'Лактатная',
};
const COURSE_RU: Record<string, string> = {
  auto: 'Авто',
  mild: 'Лёгкая',
  moderate: 'Средняя',
  heavy: 'Тяжёлая',
};
const VOLUME_GOAL_RU: Record<string, string> = { mev: 'MEV', mav: 'MAV', mrv: 'MRV' };
const VOLUME_RAMP_RU: Record<string, string> = { off: 'выкл', linear: 'линейная', step: 'ступенчатая' };
const VOLUME_WAVE_RU: Record<string, string> = { off: 'выкл', weekly: 'недельная', biweekly: '2-нед' };
const PROGRESSION_RU: Record<string, string> = {
  standard: 'Стандарт',
  double: 'Двойная',
  wave: 'Волновая',
  block: 'Блочная',
};
const DELOAD_RU: Record<string, string> = {
  standard: 'Стандарт',
  pump: 'Пампинг',
  neural: 'Нервная',
  full_rest: 'Полный отдых',
  mini: 'Мини',
};
const PED_PHASE_RU: Record<string, string> = { on: 'На курсе', cruise: 'Круиз', pct: 'ПКТ', off: 'Вне курса' };
const OUTSIDE_INT_RU: Record<string, string> = { high: 'высокая', medium: 'умеренная', low: 'низкая' };

const rangeStyle: React.CSSProperties = {
  width: '100%',
  height: 6,
  borderRadius: 999,
  appearance: 'none' as any,
  WebkitAppearance: 'none' as any,
  background: 'var(--surface-3, #202733)',
  outline: 'none',
  cursor: 'pointer',
};

/* Лёгкий haptic на навигации (guard — тишина вне устройства) */
function buzzStep(): void {
  try {
    (navigator as any)?.vibrate?.(8);
  } catch {
    /* no-op */
  }
}

/* №1: заблокированный план (errors) нельзя выгружать ни в каком виде — канон isCombatPlanBlocked из finalize */

/* ── BB-аккордеон: шапка-кнопка + саммари, контент — те же SectionCard 1-в-1 ── */
/** «🎯 Дисциплина» → эмодзи в тайл кита, текст — в заголовок. */
const splitLeadEmoji = (title: string): { icon: string; text: string } => {
  const m = /^([\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{20E3}\u{200D}]{1,6})\s+(.*)$/u.exec(title);
  return m ? { icon: m[1]!, text: m[2]! } : { icon: '', text: title };
};
const CbSec: React.FC<{
  title: string;
  defaultOpen?: boolean;
  summary?: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ title, defaultOpen = false, summary, subtitle, children }) => {
  const [open, setOpen] = React.useState(defaultOpen);
  const { icon, text } = splitLeadEmoji(title);
  const ownTitle = plannerTitleText(title);
  return (
    <section
      className="kit-section"
      style={{
        ...bbCardChrome(ACCENT),
        background: 'var(--surface-1, #12161d)',
        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        borderTop: '2px solid var(--accent-purple, #a78bfa)',
        borderRadius: 'var(--ath-radius, 14px)',
        boxShadow: 'var(--ath-shadow-card, 0 8px 24px rgba(0,0,0,0.28))',
        marginBottom: 0,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          buzzStep();
        }}
        aria-expanded={open}
        className="cb-sec-head"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: 0,
          margin: 0,
          minHeight: 44,
          cursor: 'pointer',
          background: 'none',
          border: 'none',
          textAlign: 'left',
          fontFamily: 'inherit',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        {icon && (
          <span
            aria-hidden
            style={{
              ...bbIconTile(ACCENT),
              background: 'rgba(167,139,250,0.14)',
              border: '1px solid var(--accent-purple, #a78bfa)',
              color: 'var(--accent-purple, #a78bfa)',
            }}
          >
            {icon}
          </span>
        )}
        <span style={{ ...bbCardTitle, flex: '1 1 auto', minWidth: 0 }}>{text}</span>
        {!open && summary && (
          <span
            className="cb-sec-sum"
            style={{
              ...bbCardBadge(ACCENT),
              background: 'rgba(167,139,250,0.14)',
              border: '1px solid var(--accent-purple, #a78bfa)',
              color: 'var(--accent-purple, #a78bfa)',
            }}
          >
            {summary}
          </span>
        )}
        <span
          aria-hidden
          style={{
            marginLeft: !open && summary ? 0 : 'auto',
            fontSize: 11,
            color: 'var(--text, #f8fafc)',
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s',
            display: 'inline-block',
          }}
        >
          ▾
        </span>
      </button>
      {open && subtitle ? (
        <div style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)', lineHeight: 1.45, marginTop: 6 }}>{subtitle}</div>
      ) : null}
      <div
        data-collapsed={!open}
        style={
          open
            ? { marginTop: 8 }
            : {
                display: 'grid',
                gridTemplateRows: '0fr',
                opacity: 0,
                transition: 'grid-template-rows 0.28s ease, opacity 0.2s ease',
                pointerEvents: 'none',
                marginTop: 8,
              }
        }
      >
        <div style={open ? undefined : { minHeight: 0, overflow: 'hidden' }}>
          <PlannerNestedCardContext.Provider value={ownTitle}>{children}</PlannerNestedCardContext.Provider>
        </div>
      </div>
    </section>
  );
};

/** PRO-4 review: карта hash→planId (кап 10) — «та же конфигурация», а не «последний план». */
function loadMesoMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(COMBAT_MESO_MAP_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
function saveMesoMap(map: Record<string, string>) {
  try {
    localStorage.setItem(COMBAT_MESO_MAP_KEY, JSON.stringify(map));
  } catch {}
}

/** PRO-7: id боя детерминирован (date+name+priority), а не Date.now() —
 *  годовой дифф не «пляшет» от каждого добавления, повторный клик не плодит дубль. */
function combatCompId(name: string, date: string, priority: string): string {
  const src = `${name}|${date}|${priority}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `comp_${date.replace(/-/g, '')}_${h.toString(36)}`;
}

/** G10: AU сессии — тот же канон sRPE×мин, что у визарда/ACWR. */
function combatSessionAU(s: any): number {
  const load = Number(s?.load);
  if (Number.isFinite(load) && load > 0) return load;
  const rpe = Number(s?.sRPE ?? s?.rpe);
  const dur = Number(s?.durationMin);
  return Number.isFinite(rpe) && Number.isFinite(dur) && rpe > 0 && dur > 0 ? rpe * dur : 0;
}

/**
 * G10: две последние оценки ACWR. Текущая зона — из визарда (`acwr.zone`),
 * предыдущая — из того же дневника sRPE×мин. Одна текущая зона не выдаётся за
 * «две подряд»: без ≥14 дней истории массив пуст — триггер честно молчит.
 */
function combatAcwrZoneHistory(currentZone?: string | null): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem('he_srpe_sessions') || localStorage.getItem('he_training_log') || '[]';
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const daily: Record<string, number> = {};
    for (const s of arr) {
      const d = (s?.date || '').slice(0, 10);
      if (d) daily[d] = (daily[d] || 0) + combatSessionAU(s);
    }
    const dates = Object.keys(daily).sort();
    if (dates.length < 14) return [];
    const series = dates.map((d) => daily[d]);
    const prev = combatACWRHonest(series.slice(0, -7)).report?.zone;
    const now = currentZone || combatACWRHonest(series).report?.zone;
    return now && prev ? [prev, now] : [];
  } catch {
    return [];
  }
}

/** G10: последний HRV-грейд канона monitoring; без 7+ замеров — пусто. */
function combatHrvGrades(): string[] {
  try {
    const h = hrvFromHistory(loadHrvHistory());
    if (!h) return [];
    return [hrvGrade(h.last, h.mean, h.sd).grade];
  } catch {
    return [];
  }
}
export const CombatConstructor: React.FC = () => {
  const { L, locale } = useCombatI18n();
  const {
    step,
    setStep,
    workMode,
    setWorkMode,
    planPath,
    setPlanPath,
    discipline,
    setDiscipline,
    goal,
    setGoal,
    level,
    setLevel,
    weeks,
    setWeeks,
    days,
    setDays,
    weightCut,
    setWeightCut,
    waterMode,
    setWaterMode,
    sodiumMode,
    setSodiumMode,
    carbMode,
    setCarbMode,
    heatSessions,
    setHeatSessions,
    weighInType,
    setWeighInType,
    confirmedManipulation,
    setConfirmedManipulation,
    orsSodium,
    setOrsSodium,
    weightCutFiber,
    setWeightCutFiber,
    weightCutSteps,
    setWeightCutSteps,
    methodology,
    setMethodology,
    dupMode,
    setDupMode,
    intensityTech,
    setIntensityTech,
    periodizationModel,
    setPeriodizationModel,
    conditioningMode,
    setConditioningMode,
    outside,
    setOutside,
    outsideEnabled,
    setOutsideEnabled,
    sparringHard,
    setSparringHard,
    sparringTech,
    setSparringTech,
    sparringWrest,
    setSparringWrest,
    sparringEnabled,
    setSparringEnabled,
    sparringAvgDur,
    setSparringAvgDur,
    fightStyle,
    setFightStyle,
    avoidAxialLoad,
    setAvoidAxialLoad,
    equipment,
    setEquipment,
    mobility,
    setMobility,
    injuries,
    setInjuries,
    injInput,
    setInjInput,
    injExclude,
    setInjExclude,
    bodyweight,
    setBodyweight,
    sex,
    setSex,
    age,
    setAge,
    fightDate,
    setFightDate,
    taperWeeks,
    setTaperWeeks,
    startDate,
    setStartDate,
    fightMinutes,
    setFightMinutes,
    acwr,
    setAcwr,
    hrvLine,
    setHrvLine,
    patternId,
    setPatternId,
    workMax,
    setWorkMax,
    workMaxByExercise,
    setWorkMaxByExercise,
    showExactWM,
    setShowExactWM,
    testWeekEvery,
    setTestWeekEvery,
    plan,
    setPlan,
    history,
    setHistory,
    annual,
    setAnnual,
    diaryLoad,
    setDiaryLoad,
    msg,
    setMsg,
    annualWeeks,
    setAnnualWeeks,
    annualCycles,
    setAnnualCycles,
    competitionName,
    setCompetitionName,
    competitionDate,
    setCompetitionDate,
    competitionWeight,
    setCompetitionWeight,
    competitionPriority,
    setCompetitionPriority,
    concussionHistory,
    setConcussionHistory,
    neckExtensionKg,
    setNeckExtensionKg,
    neckFlexExtRatio,
    setNeckFlexExtRatio,
    neckLevelOverride,
    setNeckLevelOverride,
    weakSide,
    setWeakSide,
    weightClass,
    setWeightClass,
    weightClassLimitKg,
    setWeightClassLimitKg,
    weightClassRuleset,
    setWeightClassRuleset,
    travelMode,
    setTravelMode,
    lutealPhase,
    setLutealPhase,
    courseIntensity,
    setCourseIntensity,
    styleVariant,
    setStyleVariant,
    volumeGoal,
    setVolumeGoal,
    volumeRamp,
    setVolumeRamp,
    volumeWave,
    setVolumeWave,
    maxSessionMinutes,
    setMaxSessionMinutes,
    progressionStrategy,
    setProgressionStrategy,
    deloadType,
    setDeloadType,
    pedClasses,
    setPedClasses,
    pedDoses,
    setPedDoses,
    pedPhase,
    setPedPhase,
    mevCalibration,
    setMevCalibration,
    travelWeeks,
    setTravelWeeks,
    sourceTemplate,
    setSourceTemplate,
    outsideMetrics,
  } = useCombatWizard();
  usePlannerStepScroll('combat', [step]);
  /** PRO-6: пользовательский режим «меньше ударной нагрузки» (без прыжков).
   *  Локальный стейт: в план попадает только при включении (иначе undefined —
   *  прежнее поведение и id). */
  const [lowImpactMode, setLowImpactMode] = React.useState(false);
  /** G8: инвентарь зала (гриф/блины/гантели/гири) — только шаг веса, не норма.
   *  Пусто — легаси-снап по снаряду; в план пишется только при задании. */
  const [gymInventory, setGymInventory] = React.useState(() => loadCombatInventory());
  /** G17: личный потолок ударной нагрузки; не входит в план/id (только отображение). */
  const [impactBudget, setImpactBudget] = React.useState<number | null>(() => readCombatImpactBudget().plyoPerWeek);
  const [impactBudgetInput, setImpactBudgetInput] = React.useState<string>(() =>
    String(readCombatImpactBudget().plyoPerWeek ?? ''),
  );
  /** G11: режим «в сезоне» — 1–2 силовые сессии, объём ≤40% бюджета. */
  const [seasonMode, setSeasonMode] = React.useState<'off' | 'in_season'>('off');
  const [inSeasonSessions, setInSeasonSessions] = React.useState<1 | 2>(2);
  /** G14: структурный блок раундов/EMOM в кондиции. */
  const [fightSim, setFightSim] = React.useState(false);
  /** G2: введённые веса тестовой недели (id → кг). Живут между пересборками,
   *  иначе «🧪 Взять из теста» терял факт и снова просил вписать. */
  const [testWeekResults, setTestWeekResults] = React.useState<Record<string, number>>({});
  /** G1: защита от двойного тапа «Выполнить» — одна публикация и одно событие. */
  const startBusyRef = React.useRef(false);
  const [cycFilter, setCycFilter] = React.useState<string>('all');
  /** Э4.1: менеджер сохранённых планов (тик — перечитать список после удаления). */
  const [plansTick, setPlansTick] = React.useState(0);
  /** C-P2-4: текст JSON-плана для импорта (вставляется вручную). */
  const [jsonImportText, setJsonImportText] = React.useState('');
  /** 25.12: UI-экраны планировщика (не входят в CombatInput/id плана). */
  const [combatView, setCombatView] = React.useState<'planner' | 'exercises' | 'knowledge' | 'progress'>('planner');
  const [presetBusyId, setPresetBusyId] = React.useState<string | null>(null);
  /** P0-2: неделя, на которую открыть план (из origin/«Сегодня»). */
  const [focusWeek, setFocusWeek] = React.useState<number | null>(null);
  /** P1-4: упражнение из карточки плана, которое раскрыть в библиотеке. */
  const [libraryFocusId, setLibraryFocusId] = React.useState<string | null>(null);
  // Смена экрана/пути/режима — наверх, иначе заголовок библиотеки/методики
  // остаётся под шапкой после прокрутки прошлого экрана (найдено визуальным QA).
  React.useEffect(() => {
    try {
      const root = document.querySelector('.combat-constructor');
      root?.scrollIntoView({ block: 'start' });
      let p: HTMLElement | null = root?.parentElement ?? null;
      while (p) {
        if (p.scrollTop > 0) p.scrollTop = 0;
        p = p.parentElement;
      }
      const se: any = document.scrollingElement;
      if (se && se.scrollTop > 0) se.scrollTop = 0;
    } catch {
      /* no-op */
    }
  }, [combatView, planPath, workMode]);
  const savedPlansList = React.useMemo(() => {
    try {
      return loadCombatPlans();
    } catch {
      return [];
    }
  }, [plansTick, plan]);

  const go = (s: Step) => {
    buzzStep();
    setStep(s);
  };

  /* P2: приём моста combat_cycle (каталог/библиотека → конструктор) + weakpoints-combat (диагностика/орто).
   * Mount — pending из каталога; live — событие planner-apply. Невалидный id — честная ошибка, стейт не трогаем. */
  React.useEffect(() => {
    const applyCombatCycle = (cycleId: string): boolean => {
      const tpl = getCombatCycle(cycleId);
      if (!tpl) {
        setMsg(`⚠ Цикл «${cycleId}» не найден в библиотеке единоборств`);
        setTimeout(() => setMsg(''), 2600);
        return false;
      }
      setDiscipline(tpl.discipline);
      setGoal(tpl.goal);
      setLevel(tpl.level);
      setWeeks(tpl.weeks);
      setDays(tpl.daysPerWeek);
      setPatternId(tpl.patternId);
      setPeriodizationModel(tpl.periodizationModel);
      // Каталожный цикл — не готовая программа и не «точно по шаблону»:
      // чужой провенанс снимаем; несовместимый вариант стиля тоже.
      setSourceTemplate(null);
      if (!styleVariantsForDiscipline(tpl.discipline).some((x) => x.id === styleVariant)) setStyleVariant(undefined);
      // G11: библиотечный цикл не задаёт сезонный режим — тумблер сбрасываем,
      // иначе «кемп» молча собирается как 1-2 сессии × 40%.
      setSeasonMode('off');
      setInSeasonSessions(2);
      setStep('split');
      setMsg(`✦ Цикл «${tpl.name}» применён — проверьте сплит`);
      setTimeout(() => setMsg(''), 2600);
      return true;
    };
    const applyWeakpointsCombat = (data: any): void => {
      if (!data || typeof data !== 'object') return;
      const touched: string[] = [];
      if (typeof data.combatConcussion === 'number' && Number.isFinite(data.combatConcussion)) {
        setConcussionHistory(Math.max(0, Math.min(9, Math.round(data.combatConcussion))));
        touched.push('сотрясения');
      }
      if (typeof data.combatNeckLevel === 'number' && Number.isFinite(data.combatNeckLevel)) {
        // №4: уровень шеи реально переопределяет планирование (движок neckLevelOverride), а не только флеш
        setNeckLevelOverride(Math.max(1, Math.min(4, Math.round(data.combatNeckLevel))));
        touched.push('уровень шеи');
      }
      if (data.combatAsymmetry === 'left' || data.combatAsymmetry === 'right') {
        // №4: слабая сторона — состояние + след (движок пишет rationale + warning, приёмник хранит)
        setWeakSide(data.combatAsymmetry);
        touched.push(`слабая сторона ${data.combatAsymmetry === 'left' ? 'левая' : 'правая'}`);
      }
      if (
        typeof data.combatSparringCap === 'number' &&
        Number.isFinite(data.combatSparringCap) &&
        data.combatSparringCap >= 0
      ) {
        const cap = Math.round(data.combatSparringCap);
        setSparringHard((h) => Math.min(h, cap));
        touched.push('лимит спарринга');
      }
      if (Array.isArray(data.orthoFlags) && data.orthoFlags.length) {
        const mobAdd = data.orthoFlags.map((f: any) => f?.action).filter((a: any) => typeof a === 'string' && a);
        if (mobAdd.length) {
          setMobility((m) => [...new Set([...m, ...mobAdd])]);
          touched.push('орто');
        }
      }
      if (touched.length) {
        setMsg(`📥 Из диагностики: ${touched.join(', ')}`);
        setTimeout(() => setMsg(''), 2600);
      }
    };
    const route = (payload: any): void => {
      if (!payload) return;
      if (payload.kind === 'combat_cycle' && payload?.data?.cycleId) applyCombatCycle(String(payload.data.cycleId));
      else if (payload.kind === 'weakpoints' && payload?.data) applyWeakpointsCombat(payload.data);
      else if (payload.kind === 'combat_plan' && payload?.data?.planId) {
        // G1: возврат из зоны выполнения. Мост одноразовый: снимаем payload даже
        // при ненайденном плане, иначе тост повторялся бы на каждом монтировании.
        applyCombatPlan(String(payload.data.planId));
        clearPlannerApply();
      }
    };
    try {
      route(getPlannerApply());
    } catch {
      /* no-op */
    }
    const unsub = subscribePlannerApply(route);
    // P7: мёртвый migrateAllCombatStorage оживлён — прогон миграций персиста при входе
    try {
      migrateAllCombatStorage();
    } catch {
      /* no-op */
    }
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* P4-добивка: смена дисциплины/пола/свода сбрасывает чужой лимит категории (бокс 80кг ≠ MMA-лимит) */
  // PRO-3: эффект висел только на [discipline, sex, weightClassRuleset], поэтому
  // лимит, восстановленный из `he_combat_session` и невалидный для текущего
  // свода, выживал при МОНТИРОВАНИИ (и уезжал в weightToClassBoundary в билдере),
  // пока пользователь не поменял одну из трёх зависимостей. Добавлен флаг
  // «первый прогон сделан» — на маунте проверка тоже выполняется.
  const weightClassCheckedRef = React.useRef(false);
  React.useEffect(() => {
    const key = weightClassRuleset || discipline;
    if (!weightClassCheckedRef.current || discipline || sex || weightClassRuleset) {
      weightClassCheckedRef.current = true;
      if (weightClassLimitKg && !weightClassLimitValid(key, sex, weightClassLimitKg)) {
        setWeightClass('');
        setWeightClassLimitKg(0);
        setMsg('Категория сброшена под дисциплину — выберите заново');
        setTimeout(() => setMsg(''), 2600);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discipline, sex, weightClassRuleset]);

  /* Смена уровня/дней сбрасывает вручную выбранный сплит под новые условия —
   * иначе UI показывал бы combat_4, а движок молча строил бы на другом. */
  const changeLevel = (v: CombatInput['level']) => {
    setLevel(v);
    if (patternId) {
      const p = COMBAT_PATTERNS.find((p) => p.id === patternId);
      if (p && !p.level.includes(v as string)) {
        setPatternId('');
        setMsg('Сплит сброшен под уровень — выберите заново');
        setTimeout(() => setMsg(''), 2600);
      }
    }
  };
  const changeDays = (n: number) => {
    setDays(n);
    if (patternId) {
      const p = COMBAT_PATTERNS.find((p) => p.id === patternId);
      if (p && p.sessionsPerRotation !== n) {
        setPatternId('');
        setMsg(`Сплит сброшен под ${n}×/нед — выберите заново`);
        setTimeout(() => setMsg(''), 2600);
      }
    }
  };

  const pullFromProfile = () => {
    try {
      const raw = localStorage.getItem('he_profile_v2');
      if (!raw) return;
      const p = JSON.parse(raw);
      const settings = p.settings || {};
      const personal = { ...(p.personal || {}), ...(settings.personal || {}) };
      const training = { ...(p.training || p), ...(settings.training || {}) };
      const lifestyle = { ...(p.lifestyle || {}), ...(settings.lifestyle || {}) };
      const health = { ...(p.health || {}), ...(settings.health || {}) };
      if (training.level) setLevel(training.level);
      else if (personal.level) setLevel(personal.level);
      if (personal.sex) setSex(personal.sex === 'female' ? 'female' : 'male');
      if (typeof personal.weight === 'number') setBodyweight(personal.weight);
      else if (typeof personal.bodyweight === 'number') setBodyweight(personal.bodyweight);
      if (typeof personal.age === 'number') setAge(personal.age);
      const wm: Record<string, number> = {};
      if (training.workMax) Object.assign(wm, training.workMax);
      if (personal.workMax) Object.assign(wm, personal.workMax);
      if (Object.keys(wm).length) setWorkMax((s) => ({ ...s, ...wm }));
      if (training.workMaxByExercise || personal.workMaxByExercise) {
        const exBy = training.workMaxByExercise || personal.workMaxByExercise;
        if (exBy && typeof exBy === 'object') {
          const direct: Record<string, number> = {};
          for (const [k, v] of Object.entries(exBy as Record<string, number>))
            if (typeof v === 'number' && v > 0) direct[k] = v;
          if (Object.keys(direct).length) setWorkMaxByExercise(direct);
        }
        const map: Record<string, string> = {
          bench_bar: 'bench',
          squat: 'squat',
          front_squat: 'squat',
          row_bar: 'back',
          ohp: 'shoulders',
        };
        for (const [k, v] of Object.entries(
          (training.workMaxByExercise || personal.workMaxByExercise) as Record<string, number>,
        )) {
          const g = map[k];
          if (g && typeof v === 'number' && v > 0) wm[g] = v;
        }
        if (Object.keys(wm).length) setWorkMax((s) => ({ ...s, ...wm }));
      }
      if (Array.isArray(health.injuries)) setInjuries(health.injuries);
      else if (Array.isArray(training.injuries)) setInjuries(training.injuries);
      if (Array.isArray(training.equipment)) setEquipment(training.equipment);
      else if (Array.isArray(personal.equipment)) setEquipment(personal.equipment);
      if (Array.isArray(health.mobilityRestrictions)) setMobility(health.mobilityRestrictions);
      else if (Array.isArray(training.mobilityRestrictions)) setMobility(training.mobilityRestrictions);
      else if (Array.isArray(p.health?.mobilityRestrictions)) setMobility(p.health.mobilityRestrictions);
      setMsg('✦ Профиль подтянут');
      setTimeout(() => setMsg(''), 2600);
    } catch {}
  };

  /** G2/G13: загрузка плана/пересборка после remount — подтверждённые тестовые
   *  веса, шаг тест-недели и точные максимумы берём из снимка плана, иначе
   *  состояние визарда снова просило бы «впишите вес». */
  const hydrateTestPersistenceFromPlan = (p: CombatPlan | null) => {
    const h = combatTestPersistenceFromSnapshot((p as any)?.inputSnapshot);
    setTestWeekEvery(h.testWeekEvery);
    setTestWeekResults(h.testWeekResults);
    setWorkMaxByExercise(h.workMaxByExercise);
  };

  /** C-P1/P2: восстановление новых опций плана в состояние визарда — один путь
   *  для загрузки/undo/годового блока; старые планы очищают stale-состояние. */
  const hydrateP1P2FromPlan = (p: CombatPlan | null | undefined) => {
    const snap: any = p?.inputSnapshot || {};
    // Базовые параметры плана — чтобы «Загрузить/Импорт JSON → Собрать» не
    // подхватывал stale-состояние визарда (раньше гидратировались только новые поля).
    const snapDisc = ['boxing', 'mma', 'wrestling', 'kickboxing', 'general'].includes(String(snap.discipline))
      ? (snap.discipline as any)
      : discipline;
    setDiscipline(snapDisc);
    if (['power', 'endurance', 'maintenance', 'camp', 'weight_cut'].includes(String(snap.goal))) setGoal(snap.goal);
    if (['beginner', 'intermediate', 'advanced', 'enhanced'].includes(String(snap.level))) setLevel(snap.level);
    setWeeks(Math.max(2, Math.min(12, Math.round(Number(snap.weeks) || weeks || 6))));
    setDays(Math.max(2, Math.min(4, Math.round(Number(snap.daysPerWeek) || days || 3))));
    setPatternId(typeof snap.patternId === 'string' ? snap.patternId : '');
    if (['atr_10', 'linear_12', 'conjugate', 'camp_8', 'linear'].includes(String(snap.periodizationModel)))
      setPeriodizationModel(snap.periodizationModel);
    if (['compound_first', 'pre_exhaust', 'post_exhaust'].includes(String(snap.methodology)))
      setMethodology(snap.methodology);
    if (['off', 'power_endurance', 'heavy_light', 'conjugate'].includes(String(snap.dupMode))) setDupMode(snap.dupMode);
    if (['none', 'rest_pause', 'myo_reps', 'cluster', 'contrast'].includes(String(snap.intensityTech)))
      setIntensityTech(snap.intensityTech);
    if (['auto', 'off', 'alactic', 'lactic', 'aerobic'].includes(String(snap.conditioningMode)))
      setConditioningMode(snap.conditioningMode);
    if (['striker', 'grappler', 'hybrid'].includes(String(snap.fightStyle))) setFightStyle(snap.fightStyle);
    setBodyweight(
      Number.isFinite(Number(snap.bodyweight)) && Number(snap.bodyweight) > 30 ? Number(snap.bodyweight) : 0,
    );
    if (snap.sex === 'male' || snap.sex === 'female') setSex(snap.sex);
    if (Number.isFinite(Number(snap.age)) && Number(snap.age) > 0) setAge(Math.round(Number(snap.age)));
    setTravelMode(snap.travelMode === 'hotel' ? 'hotel' : 'off');
    setCourseIntensity(
      snap.courseIntensity === 'mild' || snap.courseIntensity === 'moderate' || snap.courseIntensity === 'heavy'
        ? snap.courseIntensity
        : 'auto',
    );
    if (Array.isArray(snap.equipment)) setEquipment(snap.equipment.filter((x: any) => typeof x === 'string'));
    if (Array.isArray(snap.injuries)) setInjuries(snap.injuries);
    if (Array.isArray(snap.mobilityRestrictions))
      setMobility(snap.mobilityRestrictions.filter((x: any) => typeof x === 'string'));
    const snapStyle = snap.styleVariant;
    setStyleVariant(
      snapStyle && getCombatStyleVariant(snapStyle)?.parent === snapDisc ? (snapStyle as any) : undefined,
    );
    setVolumeGoal((snap.volumeGoal ?? undefined) as any);
    setVolumeRamp((snap.volumeRamp ?? 'off') as any);
    setVolumeWave((snap.volumeWave ?? 'off') as any);
    const maxMin = Number(snap.maxSessionMinutes);
    setMaxSessionMinutes(Number.isFinite(maxMin) && maxMin > 0 ? maxMin : null);
    setProgressionStrategy((snap.progressionStrategy ?? 'standard') as any);
    setDeloadType((snap.deloadType ?? 'standard') as any);
    setPedPhase((snap.pedPhase ?? 'on') as any);
    const pickerClasses = ['aas', 'gh', 'insulin', 'mgf', 'igf1'];
    const snapPeds = Array.isArray(snap.peds) ? snap.peds : [];
    const nextPedClasses = pickerClasses.filter((c) => snapPeds.some((x: any) => String(x).toLowerCase() === c));
    const snapDoses = snap.pedDoses && typeof snap.pedDoses === 'object' ? snap.pedDoses : {};
    const nextPedDoses: Record<string, number> = {};
    for (const c of nextPedClasses) {
      const d = Number(snapDoses[c]);
      if (Number.isFinite(d) && d > 0) nextPedDoses[c] = d;
    }
    setPedClasses(nextPedClasses);
    setPedDoses(nextPedDoses);
    const calRaw = snap.mevCalibration;
    let nextCal: any = null;
    if (calRaw && typeof calRaw === 'object' && !Array.isArray(calRaw)) {
      try {
        const clean = sanitizeCombatMevCalibration(calRaw);
        nextCal = Object.keys(clean).length ? clean : null;
      } catch {
        nextCal = null;
      }
    }
    setMevCalibration(nextCal);
    const totalWeeks = Math.max(2, Math.min(12, Math.round(Number(snap.weeks) || weeks || 6)));
    const twRaw = Array.isArray(snap.travelWeeks) ? snap.travelWeeks : [];
    const twSet = new Set<number>();
    for (const v of twRaw) {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n <= totalWeeks) twSet.add(n);
    }
    setTravelWeeks([...twSet].sort((a, b) => a - b));
    const tpl = snap.sourceTemplate;
    setSourceTemplate(tpl && typeof tpl === 'object' && tpl.id ? (tpl as any) : null);
  };

  /** Э4.1 + G1: загрузка сохранённого плана в редактор — один путь для кнопки
   *  «📂 Загрузить» и возврата из зоны выполнения (`combat_plan`). */
  const loadCombatPlanIntoEditor = (p: CombatPlan, note = '📂 План загружен — правьте и сохраняйте', week?: number) => {
    setPlan(p);
    // P0-2: контекст последней сессии (origin) возвращает в план на нужной неделе.
    let focus: number | null = week ?? null;
    if (focus == null) {
      const origin = readCombatSessionOrigin();
      if (origin && origin.planId === p.id && origin.week >= 1 && origin.week <= Math.max(1, p.weeks || 0)) {
        focus = origin.week;
      }
    }
    setFocusWeek(focus);
    hydrateTestPersistenceFromPlan(p);
    hydrateP1P2FromPlan(p);
    // PRO-7: режим «без прыжков» — часть входа плана.
    setLowImpactMode((p as any)?.inputSnapshot?.lowImpactMode === true);
    // G14: структурный бой — часть входа; иначе пересборка молча снимет режим.
    setFightSim((p as any)?.inputSnapshot?.fightSim === true);
    // G8: инвентарь зала жил в снимке, но терялся при загрузке — редактор
    // показывал другой зал и пересобирал веса с чужим шагом.
    const snap: any = (p as any)?.inputSnapshot;
    if (snap && snap.equipmentInventory != null) setGymInventory(normalizeCombatInventory(snap.equipmentInventory));
    // G11: сезонный режим — часть входов плана; без восстановления пересборка
    // молча вернула бы полный объём и новый id.
    setSeasonMode((p as any)?.inputSnapshot?.seasonMode === 'in_season' ? 'in_season' : 'off');
    setInSeasonSessions((p as any)?.inputSnapshot?.inSeasonSessions === 1 ? 1 : 2);
    go('plan');
    doMsg(note);
  };

  /** G1: возврат «← В план» после сессии — план ищем сначала среди сохранённых,
   *  затем среди A/B-вариантов (id варианта живёт в программе и в origin). */
  const applyCombatPlan = (planId: string): boolean => {
    let found: CombatPlan | null = null;
    try {
      found = (loadCombatPlans().find((p) => p?.id === planId) as CombatPlan | undefined) ?? null;
    } catch {
      found = null;
    }
    if (!found) {
      try {
        found = loadCombatVariants().find((v) => v.id === planId)?.plan ?? null;
      } catch {
        found = null;
      }
    }
    if (!found) {
      // Программа боя, опубликованная из «Моих программ», не является планом
      // конструктора: честно говорим, где её открыть, а не «соберите заново».
      try {
        if (getUserProgram(planId)) {
          setMsg(`Программа «${planId}» — из библиотеки: откройте «Мои программы» в тренировке`);
          setTimeout(() => setMsg(''), 3200);
          return false;
        }
      } catch {
        /* ниже общий текст */
      }
      setMsg(`⚠ План «${planId}» не найден — соберите его заново`);
      setTimeout(() => setMsg(''), 2600);
      return false;
    }
    loadCombatPlanIntoEditor(found, '↩ Возврат к плану единоборств');
    return true;
  };

  /** P0-7/P1-29: профильные поля входа (жир/HRV/сон/фарма/предпочтения) —
   *  один источник для сборки плана и сборки блоков года. */
  const readProfileExtra = (): any => {
    const extra: any = {};
    try {
      const raw = localStorage.getItem('he_profile_v2');
      if (raw) {
        const p = JSON.parse(raw);
        const personal = p.personal || {};
        const lifestyle = p.lifestyle || {};
        const ph = p.pharma || {};
        extra.bodyFat = typeof personal.bodyFat === 'number' ? personal.bodyFat : undefined;
        extra.leanMass =
          typeof personal.bodyFat === 'number' && typeof personal.weight === 'number'
            ? Math.round(personal.weight * (1 - personal.bodyFat / 100))
            : undefined;
        // HRV EWMA + grade — как cardio-diary: EWMA устойчивее выбросов, grade даёт 0.85/0.95/1.05 в recovery
        try {
          const hist = loadHrvHistory();
          if (hist.length >= 7) {
            const ew = hrvEwma(hist);
            if (ew) extra.hrvMs = ew;
            else
              extra.hrvMs =
                typeof lifestyle.morningHRV === 'number'
                  ? lifestyle.morningHRV
                  : typeof lifestyle.hrvMs === 'number'
                    ? lifestyle.hrvMs
                    : undefined;
            const h = hrvFromHistory(hist);
            if (h) {
              const g = hrvGrade(h.last, h.mean, h.sd);
              extra.hrvGrade = g.grade;
            }
          } else {
            extra.hrvMs =
              typeof lifestyle.morningHRV === 'number'
                ? lifestyle.morningHRV
                : typeof lifestyle.hrvMs === 'number'
                  ? lifestyle.hrvMs
                  : undefined;
          }
        } catch {
          extra.hrvMs =
            typeof lifestyle.morningHRV === 'number'
              ? lifestyle.morningHRV
              : typeof lifestyle.hrvMs === 'number'
                ? lifestyle.hrvMs
                : undefined;
        }
        extra.sleepHours = typeof lifestyle.sleepHours === 'number' ? lifestyle.sleepHours : undefined;
        extra.stressLevel = typeof lifestyle.stressLevel === 'number' ? lifestyle.stressLevel : undefined;
        extra.calorieSurplus = typeof p.nutrition?.calorieSurplus === 'number' ? p.nutrition.calorieSurplus : undefined;
        extra.proteinPerKg = typeof p.nutrition?.proteinPerKg === 'number' ? p.nutrition.proteinPerKg : undefined;
        // P0-7: currentSubstances — объекты PharmaSubstanceEntry[] (доза в doseMg),
        // а движок ждёт id[] + {id: доза}; раньше летели объекты → PED-адаптация
        // молча отключалась (всегда natural ×1.0)
        if (Array.isArray(ph.currentSubstances) && ph.currentSubstances.length) {
          const peds: string[] = [];
          const doses: Record<string, number> = {};
          for (const s of ph.currentSubstances) {
            const id = String(s?.id || s?.name || '').trim();
            if (!id) continue;
            peds.push(id);
            const d = Number(s?.doseMg);
            if (Number.isFinite(d) && d > 0) doses[id] = d;
          }
          if (peds.length) extra.peds = peds;
          if (Object.keys(doses).length) extra.pedDoses = doses;
        }
        if (!extra.pedDoses && p.pharma?.doses && typeof p.pharma.doses === 'object') extra.pedDoses = p.pharma.doses;
        // P1-29: предпочтения/исключения из профиля доезжают до отбора упражнений
        if (Array.isArray(p.training?.favoriteExercises) && p.training.favoriteExercises.length)
          extra.favoriteExercises = p.training.favoriteExercises;
        if (Array.isArray(p.training?.excludedExercises) && p.training.excludedExercises.length)
          extra.excludedExercises = p.training.excludedExercises;
        extra.labMrvMultiplier = typeof p.labs?.mrvMultiplier === 'number' ? p.labs.mrvMultiplier : undefined;
      }
    } catch {}
    return extra;
  };

  /** PRO-5: протокол весогонки — тот же для плана и для блоков года.
   *  PRO-7: без массы (≤30 кг) не подставляем фиктивный вес — движок сам
   *  отдаёт null для КБЖУ/LEA. */
  const buildWcProtocol = () =>
    weightCut > 0
      ? buildWeightCutProtocol(weightCut, {
          startWeightKg: bodyweight > 30 ? bodyweight : undefined,
          waterMode,
          sodiumMode,
          carbMode,
          heatSessions,
          weighInType: weighInType as any,
          confirmedManipulation,
          orsSodiumMmolPerDl: orsSodium,
          discipline,
          fiberGPerDay: weightCutFiber,
          dailyStepsTarget: weightCutSteps,
        } as any)
      : null;

  /** C-P1-6: текущее состояние визарда как патч входа для пересборки остатка
   *  (те же поля, что у сборки, кроме weeks/старта плана). Профильные extra —
   *  база, поверх них текущие значения визарда; активный ПЕД-пикер (классы с
   *  положительной дозой) перекрывает профильные peds/pedDoses. */
  const buildCurrentWizardPatch = (): Partial<CombatInput> => {
    const extra: any = readProfileExtra();
    try {
      if (rtpIncomplete(loadRtp())) extra.rtpIncomplete = true;
    } catch {}
    let cyclePhase: CombatInput['cyclePhase'] = null;
    if (sex === 'female') {
      try {
        const auto = autoCombatCyclePhase();
        if (auto.phase !== 'none') cyclePhase = auto.phase;
      } catch {
        /* no-op */
      }
    }
    const activePedClasses = pedClasses.filter((c) => Number(pedDoses[c]) > 0);
    const activePedDoses: Record<string, number> = {};
    for (const c of activePedClasses) activePedDoses[c] = Number(pedDoses[c]);
    const effectivePeds = pedClasses.length ? activePedClasses : extra.peds;
    const effectivePedDoses = pedClasses.length ? activePedDoses : extra.pedDoses;
    const persistedTest = combatTestPersistenceFromSnapshot((plan as any)?.inputSnapshot);
    const effectiveTestWeekEvery = testWeekEvery > 0 ? testWeekEvery : persistedTest.testWeekEvery;
    const effectiveTestResults = Object.keys(testWeekResults).length ? testWeekResults : persistedTest.testWeekResults;
    const effectiveWorkMaxByExercise = Object.keys(workMaxByExercise).length
      ? workMaxByExercise
      : persistedTest.workMaxByExercise;
    const sparringLoad =
      sparringEnabled && outsideEnabled
        ? ({
            hardSparSessions: sparringHard,
            techSparSessions: sparringTech,
            wrestlingSessions: sparringWrest,
            ...(sparringAvgDur ? { avgDurationMin: sparringAvgDur } : {}),
          } as any)
        : null;
    return {
      discipline,
      goal,
      level,
      daysPerWeek: days,
      weightCutKg: weightCut,
      weightCutProtocol: buildWcProtocol() as any,
      methodology,
      dupMode,
      intensityTech,
      periodizationModel: periodizationModel as any,
      conditioningMode: conditioningMode as any,
      fightDate: fightDate || null,
      taperWeeks: fightDate ? taperWeeks : undefined,
      seasonMode: seasonMode === 'in_season' ? 'in_season' : undefined,
      inSeasonSessions: seasonMode === 'in_season' ? inSeasonSessions : undefined,
      fightMinutes: fightMinutes > 0 ? fightMinutes : undefined,
      fightSim: fightSim === true ? true : undefined,
      bodyweight: bodyweight > 30 ? bodyweight : undefined,
      sex,
      age,
      workMax: workMax as any,
      workMaxByExercise: Object.keys(effectiveWorkMaxByExercise).length
        ? (effectiveWorkMaxByExercise as any)
        : undefined,
      testWeekEvery: effectiveTestWeekEvery > 0 ? effectiveTestWeekEvery : undefined,
      testWeekResults: Object.keys(effectiveTestResults).length ? effectiveTestResults : undefined,
      acwr: acwr as any,
      readiness: readCombatReadiness() ?? undefined,
      outsideLoad: outsideEnabled && !sparringEnabled ? outside : null,
      sparringLoad,
      fightStyle: fightStyle as any,
      avoidAxialLoad: avoidAxialLoad as any,
      lowImpactMode: lowImpactMode || undefined,
      equipment,
      equipmentInventory: gymInventory || undefined,
      injuries,
      mobilityRestrictions: mobility as any,
      patternId: patternId || undefined,
      concussionHistory: concussionHistory || undefined,
      neckExtensionKg: neckExtensionKg || undefined,
      neckFlexExtRatio: neckFlexExtRatio || undefined,
      neckLevelOverride: neckLevelOverride || undefined,
      weakSide: weakSide || undefined,
      weightClass: weightClass || undefined,
      weightClassLimitKg: weightClassLimitKg || undefined,
      weightClassRuleset: weightClassRuleset || undefined,
      travelMode: travelMode !== 'off' ? travelMode : undefined,
      lutealPhase: lutealPhase || undefined,
      cyclePhase: cyclePhase || undefined,
      courseIntensity: courseIntensity !== 'auto' ? courseIntensity : undefined,
      ...extra,
      sourceTemplate: sourceTemplate ?? undefined,
      styleVariant: styleVariant ?? undefined,
      volumeGoal,
      volumeRamp: volumeRamp !== 'off' ? volumeRamp : undefined,
      volumeWave: volumeWave !== 'off' ? volumeWave : undefined,
      maxSessionMinutes: maxSessionMinutes && maxSessionMinutes > 0 ? maxSessionMinutes : undefined,
      progressionStrategy: progressionStrategy !== 'standard' ? progressionStrategy : undefined,
      deloadType: deloadType !== 'standard' ? deloadType : undefined,
      pedPhase: pedPhase !== 'on' ? pedPhase : undefined,
      peds: effectivePeds,
      pedDoses: effectivePedDoses,
      mevCalibration: mevCalibration && Object.keys(mevCalibration).length ? mevCalibration : undefined,
      travelWeeks: travelWeeks.length ? travelWeeks : undefined,
    } as Partial<CombatInput>;
  };

  const build = async (overrides?: {
    workMaxByExercise?: Record<string, number>;
    testWeekEvery?: number;
    testWeekResults?: Record<string, number>;
    /** Патч входа (например, готовой программы) — перекрывает state после `...extra`. */
    inputs?: Partial<CombatInput>;
  }) => {
    const extra: any = readProfileExtra();
    // P1-27: RTP-гейт — если протокол возврата начат и не завершён, сборка ограничивает интенсивность
    try {
      const rtpFlag = rtpIncomplete(loadRtp());
      if (rtpFlag) extra.rtpIncomplete = true;
    } catch {}
    // Э5.7: фаза цикла из he_cycle_log — только для female; нет лога → без модуляции
    let cyclePhase: CombatInput['cyclePhase'] = null;
    if (sex === 'female') {
      try {
        const auto = autoCombatCyclePhase();
        if (auto.phase !== 'none') cyclePhase = auto.phase;
      } catch {
        /* no-op */
      }
    }
    const wcProtocol = buildWcProtocol();
    // Переопределение входа (готовая программа) может сбросить весогонку —
    // для записи журнала/тоста берём эффективный протокол, а не старый state.
    const effectiveWcProtocol =
      overrides?.inputs && 'weightCutProtocol' in (overrides.inputs as any)
        ? (overrides.inputs as any).weightCutProtocol
        : wcProtocol;
    // P1-12: спарринг учитывается только при включённом мастере «нагрузка вне зала»
    // Э1.1: avgDurationMin из журнала (кнопка «Из журнала») масштабирует нагрузку
    const sparringLoad =
      sparringEnabled && outsideEnabled
        ? ({
            hardSparSessions: sparringHard,
            techSparSessions: sparringTech,
            wrestlingSessions: sparringWrest,
            ...(sparringAvgDur ? { avgDurationMin: sparringAvgDur } : {}),
          } as any)
        : null;
    // VBT из UI и из снимка плана убран (решение 2026-09-27): новые планы больше
    // не несут velocityLossPct/vbtHistory/velocityLossPerLift. Движки и старые
    // планы их по-прежнему читают — обратная совместимость не сломана.
    // G2/G13: при remount/загрузке плана состояние могло сброситься — подтверждённые
    // тестовые веса берём из снимка плана, но не затираем непустые правки пользователя.
    const persistedTest = combatTestPersistenceFromSnapshot((plan as any)?.inputSnapshot);
    if (testWeekEvery <= 0 && persistedTest.testWeekEvery > 0) setTestWeekEvery(persistedTest.testWeekEvery);
    if (!Object.keys(testWeekResults).length && Object.keys(persistedTest.testWeekResults).length)
      setTestWeekResults(persistedTest.testWeekResults);
    if (!Object.keys(workMaxByExercise).length && Object.keys(persistedTest.workMaxByExercise).length)
      setWorkMaxByExercise(persistedTest.workMaxByExercise);
    const inputOverrides = (overrides?.inputs || {}) as Partial<CombatInput>;
    const hasInputTestEvery = Object.prototype.hasOwnProperty.call(inputOverrides, 'testWeekEvery');
    const hasInputTestResults = Object.prototype.hasOwnProperty.call(inputOverrides, 'testWeekResults');
    const effectiveTestWeekEvery = hasInputTestEvery
      ? Number(inputOverrides.testWeekEvery) > 0
        ? Number(inputOverrides.testWeekEvery)
        : 0
      : (overrides?.testWeekEvery ?? (testWeekEvery > 0 ? testWeekEvery : persistedTest.testWeekEvery));
    const effectiveTestResults = hasInputTestResults
      ? inputOverrides.testWeekResults && typeof inputOverrides.testWeekResults === 'object'
        ? inputOverrides.testWeekResults
        : {}
      : (overrides?.testWeekResults ??
        (Object.keys(testWeekResults).length ? testWeekResults : persistedTest.testWeekResults));
    const effectiveWorkMaxByExercise =
      overrides?.workMaxByExercise ??
      (Object.keys(workMaxByExercise).length ? workMaxByExercise : persistedTest.workMaxByExercise);
    // C-P1-2: в движок идут только классы с реальной дозой; без дозы класс не влияет.
    const activePedClasses = pedClasses.filter((c) => Number(pedDoses[c]) > 0);
    const activePedDoses: Record<string, number> = {};
    for (const c of activePedClasses) activePedDoses[c] = Number(pedDoses[c]);
    let input: CombatInput = {
      discipline,
      goal,
      level,
      weeks,
      daysPerWeek: days,
      weightCutKg: weightCut,
      weightCutProtocol: wcProtocol as any,
      methodology,
      dupMode,
      intensityTech,
      periodizationModel: periodizationModel as any,
      conditioningMode: conditioningMode as any,
      fightDate: fightDate || null,
      taperWeeks: fightDate ? taperWeeks : undefined,
      seasonMode: seasonMode === 'in_season' ? 'in_season' : undefined,
      inSeasonSessions: seasonMode === 'in_season' ? inSeasonSessions : undefined,
      startDate,
      fightMinutes: fightMinutes > 0 ? fightMinutes : undefined,
      fightSim: fightSim === true ? true : undefined,
      bodyweight: bodyweight > 30 ? bodyweight : undefined,
      sex,
      age,
      workMax: workMax as any,
      workMaxByExercise: Object.keys(effectiveWorkMaxByExercise).length
        ? (effectiveWorkMaxByExercise as any)
        : undefined,
      testWeekEvery: effectiveTestWeekEvery > 0 ? effectiveTestWeekEvery : undefined,
      testWeekResults: Object.keys(effectiveTestResults).length ? effectiveTestResults : undefined,
      acwr: acwr as any,
      // G3: чек-ин читается в момент клика «Собрать»; вчерашний вернёт null.
      readiness: readCombatReadiness() ?? undefined,
      outsideLoad: outsideEnabled && !sparringEnabled ? outside : null,
      sparringLoad,
      fightStyle: fightStyle as any,
      avoidAxialLoad: avoidAxialLoad as any,
      lowImpactMode: lowImpactMode || undefined,
      equipment,
      // G8: инвентарь зала пишется в снимок/снап только когда задан; без него —
      // прежние веса, снимок и id плана байт-в-байт.
      ...(gymInventory ? { equipmentInventory: gymInventory } : {}),
      injuries,
      mobilityRestrictions: mobility as any,
      patternId: patternId || undefined,
      // P2/P3 приёмник диагностики + безопасность (опционально, без значений — как раньше)
      concussionHistory: concussionHistory || undefined,
      neckExtensionKg: neckExtensionKg || undefined,
      neckFlexExtRatio: neckFlexExtRatio || undefined,
      // №4: override шеи + слабая сторона (опционально)
      neckLevelOverride: neckLevelOverride || undefined,
      weakSide: weakSide || undefined,
      // P4/P5 весовая категория + travel + лютеиновая (опционально)
      weightClass: weightClass || undefined,
      weightClassLimitKg: weightClassLimitKg || undefined,
      weightClassRuleset: weightClassRuleset || undefined,
      travelMode: travelMode !== 'off' ? travelMode : undefined,
      lutealPhase: lutealPhase || undefined,
      cyclePhase: cyclePhase || undefined,
      courseIntensity: courseIntensity !== 'auto' ? courseIntensity : undefined,
      ...extra,
      ...(sourceTemplate ? { sourceTemplate } : {}),
      ...(styleVariant ? { styleVariant } : {}),
      ...(volumeGoal !== undefined ? { volumeGoal } : {}),
      ...(volumeRamp !== 'off' ? { volumeRamp } : {}),
      ...(volumeWave !== 'off' ? { volumeWave } : {}),
      ...(maxSessionMinutes && maxSessionMinutes > 0 ? { maxSessionMinutes } : {}),
      ...(progressionStrategy !== 'standard' ? { progressionStrategy } : {}),
      ...(deloadType !== 'standard' ? { deloadType } : {}),
      ...(pedPhase !== 'on' ? { pedPhase } : {}),
      // C-P1-2: активный пикер ПЕД перекрывает профильные peds/pedDoses (extra):
      // только классы с дозой; без классов — профиль как раньше.
      ...(pedClasses.length ? { peds: activePedClasses, pedDoses: activePedDoses } : {}),
      ...(mevCalibration && Object.keys(mevCalibration).length ? { mevCalibration } : {}),
      ...(travelWeeks.length ? { travelWeeks } : {}),
      ...(overrides?.inputs || {}),
    } as any;
    try {
      let trend: any = null;
      try {
        trend = await getDiaryTrendCBAsync();
      } catch {
        trend = getDiaryTrendCB();
      }
      if (!trend)
        try {
          trend = getDiaryTrendCB();
        } catch {}
      if (trend && trend.length) (input as any).diaryTrendCB = trend;
    } catch {}
    // P6: per-exercise индекс (лучший e1RM 28д) — мезоцикл читает покрытие, веса не меняет.
    // G13: сам факт (верх диапазона при RIR<=2) считается ПОСЛЕ мезо-резолюции по
    // пробному плану — двухпроходная сборка ниже; здесь только сырые логи.
    let diaryLogs: any[] = [];
    try {
      const { combatLastResultIndex, loadDiaryLogsCBAsync } =
        await import('../../../engines/combat/combat-diary.engine');
      diaryLogs = (await loadDiaryLogsCBAsync()) || [];
      const idx = combatLastResultIndex(diaryLogs);
      if (idx && Object.keys(idx).length) (input as any).diaryLastResultIndex = idx;
    } catch {}
    // G10: авто-делод — только по факту истории (две оценки ACWR, последний HRV,
    // пропуски этого плана). Нет истории → триггера нет, поле не пишется.
    try {
      let fact: ReturnType<typeof buildCombatPlanFact> | null = null;
      if (plan) {
        try {
          fact = buildCombatPlanFact({
            plan,
            sessions: loadSessions(),
            startDate: plan.inputSnapshot?.startDate ?? undefined,
            today: localIsoDate(),
          });
        } catch {
          fact = null;
        }
      }
      const trig = evaluateCombatDeloadTriggers({
        acwrZones: combatAcwrZoneHistory(acwr?.zone),
        hrvGrades: combatHrvGrades(),
        missedSessions: fact?.missed.length ?? 0,
      });
      if (plan && trig.trigger) {
        const currentWeek =
          fact?.weeks.find((w) => w.status === 'in-progress')?.week ??
          fact?.weeks.find((w) => w.status === 'upcoming')?.week ??
          fact?.weeks[fact.weeks.length - 1]?.week ??
          null;
        const nextWeek = currentWeek != null ? Math.min(plan.weeks, currentWeek + 1) : null;
        const prevAutoRaw = Number((plan.inputSnapshot as any)?.autoDeloadWeek);
        const prevAuto =
          Number.isInteger(prevAutoRaw) && prevAutoRaw >= 1 && prevAutoRaw <= plan.weeks ? prevAutoRaw : null;
        if (prevAuto != null && nextWeek != null && nextWeek <= prevAuto + 3) {
          // G10: не назначаем второй делод в пределах 3 недель. Если пересборка
          // идёт на той же/более ранней неделе — сохраняем уже применённый как есть
          // (иначе два одинаковых клика дали бы другой план).
          if (nextWeek <= prevAuto) {
            input.autoDeloadWeek = prevAuto;
            input.autoDeloadAppliedWeek = prevAuto;
            input.autoDeloadReasons = trig.reasons;
          }
        } else if (nextWeek != null && nextWeek > 0) {
          input.autoDeloadWeek = nextWeek;
          input.autoDeloadReasons = trig.reasons;
        }
      }
    } catch {}
    // G13: база ДО мезо-бампа — кап +6% факта меряется от неё, не от уже
    // прогрессированного мезоциклом веса.
    const preMesoInput: CombatInput = { ...input } as CombatInput;
    // P0-6: кросс-мезо только для «нового» мезоцикла — повторная сборка с теми же
    // входами не бампает веса заново (было: 10 пересборов = +25 кг) и не смешивает дисциплины
    let mesoHash: string | null = null;
    try {
      mesoHash = combatMesocycleHash(input);
    } catch {}
    try {
      const plans = loadCombatPlans();
      const prev = plans[0];
      let lastHash: string | null = null;
      try {
        lastHash = localStorage.getItem('he_combat_meso_hash_v1');
      } catch {}
      // PRO-4 review: база — план СВОЕЙ конфигурации из карты hash→planId.
      // Одиночный lastHash подставлял веса последнего плана (B) в пересбор A.
      const base = resolveMesocycleBase(plans, mesoHash, input, lastHash, loadMesoMap());
      if (base?.inputSnapshot) {
        const snap: any = base.inputSnapshot;
        input.workMax = snap.workMax ?? input.workMax;
        input.workMaxByExercise = snap.workMaxByExercise ?? input.workMaxByExercise;
      } else if (prev && shouldApplyCombatMesocycle(prev, input, lastHash)) {
        input = applyCombatMesocycle(prev, input) as any;
      }
    } catch {}
    // G2: подтверждённые из теста веса/включение тест-недели — поверх мезо-базы,
    // иначе снапшот старого плана вернул бы прежние максимумы.
    if (overrides?.workMaxByExercise) input.workMaxByExercise = overrides.workMaxByExercise;
    if (overrides?.testWeekEvery !== undefined)
      input.testWeekEvery = overrides.testWeekEvery > 0 ? overrides.testWeekEvery : undefined;
    if (overrides?.testWeekResults) input.testWeekResults = overrides.testWeekResults;
    // G2: хэш успешной сборки считаем по фактическим входам (после подтверждения
    // теста/включения тест-недели), иначе следующий билд примет их за «другой план».
    if (overrides) {
      try {
        mesoHash = combatMesocycleHash(input);
      } catch {}
    }
    // G13: два прохода — пробный план по текущей конфигурации → дневниковый факт
    // (верх диапазона при RIR<=2) → пересборка с фактом. Мезоцикл уже применён
    // выше и второй раз не вызывается; без факта план тот же (id/байты прежние).
    let p = buildCombatPlan(input);
    try {
      const fact = combatFactProgress(p, diaryLogs);
      if (Object.keys(fact).length) {
        // База весов pre-meso — для капа факта. Пробный план до мезо уже честно
        // знает вес каждого id (включая групповые workMax), поэтому берём его.
        let factBase: Record<string, number> | undefined;
        try {
          const baseProbe = buildCombatPlan(preMesoInput);
          const weights: Record<string, number> = {};
          for (const wk of baseProbe.weeksData)
            for (const sess of wk.sessions)
              for (const ex of sess.exercises) {
                if (!(ex.id in weights) && Number(ex.weight) > 0) weights[ex.id] = Number(ex.weight);
              }
          factBase = {};
          for (const id of Object.keys(fact)) if (weights[id] > 0) factBase[id] = weights[id];
        } catch {
          factBase = undefined;
        }
        p = buildCombatPlan({
          ...input,
          diaryFactProgress: fact,
          ...(factBase && Object.keys(factBase).length ? { diaryFactBase: factBase } : {}),
        });
      }
    } catch {}
    p = finalizeCombatPlan(p);
    setPlan(p);
    // №1 hard-block: при errors план показываем (красный блок), но не сохраняем,
    // не рассылаем в питание/кардио и не трогаем годовой — сначала исправления/врач
    if ((p.validation?.errors?.length || 0) > 0) {
      // PRO-4: заблокированная сборка не должна оставлять в питании/кардио
      // payload ПРЕДЫДУЩЕГО плана — иначе экран плана и соседние вкладки врут.
      try {
        localStorage.removeItem('he_combat_nutrition_payload');
        localStorage.removeItem('he_combat_cardio_payload');
      } catch {}
      try {
        window.dispatchEvent(
          new CustomEvent('he-combat-updated', {
            detail: { planId: p.id, nutrition: null, cardio: null, blocked: true },
          }),
        );
      } catch {}
      setMsg(`⛔ Сборка заблокирована: ошибок ${p.validation!.errors.length} — исправьте и соберите заново`);
      setTimeout(() => setMsg(''), 4000);
      setStep('plan');
      return false;
    }
    saveCombatPlan(p);
    // PRO-5: старт весогонки фиксируем в журнале замеров — успешная сборка, не ошибка
    try {
      recordCombatCut(effectiveWcProtocol as any, localIsoDate());
    } catch {}
    // P0-6: фиксируем хэш успешной сборки — повторный клик с теми же входами идемпотентен
    try {
      if (mesoHash) {
        localStorage.setItem('he_combat_meso_hash_v1', mesoHash);
        // PRO-4 review: hash→planId — пересбор A не подставит веса B.
        saveMesoMap(recordMesoPlan(loadMesoMap(), mesoHash, p.id));
      }
    } catch {}
    try {
      const nut: CombatNutritionPayload = {
        planId: p.id,
        ...combatToNutritionPayload(p),
        bodyweight,
        discipline,
        goal,
      };
      // PRO-7: без массы тела мост отдаёт kcal=null — не пишем «пустой» payload,
      // иначе кнопка «Применить» в питании включала ручной режим без целей.
      if (nut.kcal == null) {
        try {
          localStorage.removeItem('he_combat_nutrition_payload');
        } catch {}
      } else {
        localStorage.setItem('he_combat_nutrition_payload', JSON.stringify(nut));
      }
      const cardio: CombatCardioPayload | null = (() => {
        const c = combatToCardioPayload(p);
        return c ? { planId: p.id, ...c } : null;
      })();
      // PRO-3: при пересборке без кондиции/низкой внезальной payload обязан
      // ПРОПАДАТЬ. Раньше ключ оставался от прошлого плана, и CardioConstructor
      // (обработчик события перечитывает тот же ключ) продолжал советовать
      // Zone2/HIIT уже удалённого цикла.
      if (cardio) localStorage.setItem('he_combat_cardio_payload', JSON.stringify(cardio));
      else {
        try {
          localStorage.removeItem('he_combat_cardio_payload');
        } catch {}
      }
      const nutForEvent = nut.kcal == null ? null : nut;
      window.dispatchEvent(
        new CustomEvent('he-combat-updated', { detail: { planId: p.id, nutrition: nutForEvent, cardio } }),
      );
    } catch {}
    try {
      const hist = loadCombatPlans().slice(0, 6);
      // PRO-4 review: без startDate `addCompetitionToAnnual` якорится на Date.now() —
      // один план в разные дни давал разные недели боя. Сначала планы со стартом.
      const histSafe = hist.filter((h) => !!(h.inputSnapshot as any)?.startDate);
      // PRO-4: ручные бои (и приоритеты) переживают перегенерацию года.
      const merged = mergeAnnualPreservingManual(
        loadAnnualCB(),
        autoAnnualWithFightTaper(histSafe.length ? histSafe : hist),
      );
      saveAnnualCB(merged);
      setAnnual(merged);
    } catch {}
    setMsg(
      '✦ План собран · ' +
        (periodizationModel || 'atr_10') +
        (fightDate ? ' · тапер к бою' : '') +
        (effectiveWcProtocol ? ' · весогонка ' + effectiveWcProtocol.targetLossKg + 'кг' : ''),
    );
    setTimeout(() => setMsg(''), 3000);
    setStep('plan');
    return true;
  };

  const pushHistory = (p: CombatPlan) => setHistory((h) => [...h.slice(-9), JSON.parse(JSON.stringify(p))]);
  /** P1-11: агрегаты недели после правок — сводка/печать не врут (паритет с финализатором). */
  const recomputeWeekAgg = (w: any) => {
    if (!w) return;
    w.totalSets = (w.sessions || []).reduce(
      (s: number, ss: any) => s + ss.exercises.reduce((a: number, e: any) => a + e.sets, 0),
      0,
    );
    w.totalTonnage = (w.sessions || []).reduce(
      (s: number, ss: any) =>
        s +
        ss.exercises.reduce(
          (a: number, e: any) => a + (e.workSets || []).reduce((x: number, ws: any) => x + ws.weight * ws.reps, 0),
          0,
        ),
      0,
    );
  };
  const undo = () => {
    setHistory((h) => {
      if (h.length === 0) {
        setMsg('История пуста');
        setTimeout(() => setMsg(''), 1800);
        return h;
      }
      const prev = h[h.length - 1];
      const rest = h.slice(0, -1);
      setPlan(prev);
      hydrateTestPersistenceFromPlan(prev);
      hydrateP1P2FromPlan(prev);
      try {
        saveCombatPlan(prev, { archive: false });
      } catch {}
      setMsg('↩ Отменено');
      setTimeout(() => setMsg(''), 1800);
      return rest;
    });
  };
  const updateEx = (
    wkIdx: number,
    day: number,
    exId: string,
    patch: Partial<{ weight: number; reps: string; rir: number }>,
  ) => {
    setPlan((prev) => {
      if (!prev) return prev;
      // PRO-4: сначала гейт патча — отклонённая правка не должна попадать в историю.
      const bad = validateExPatch(patch);
      if (bad) {
        setMsg(bad);
        setTimeout(() => setMsg(''), 1800);
        return prev;
      }
      const copy: CombatPlan = JSON.parse(JSON.stringify(prev));
      const wk = copy.weeksData[wkIdx];
      if (!wk) return prev;
      const sess = wk.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      const ex = sess.exercises.find((e) => e.id === exId);
      if (!ex) return prev;
      // PRO-4: история пишется только когда правка реально применяется.
      pushHistory(prev);
      if (patch.weight != null) {
        const oldWeight = ex.weight;
        ex.weight = patch.weight;
        // G2: pct привязан к весу — после ручной правки он устарел; бейдж
        // «% 1ПМ» обязан исчезнуть, а не врать старым процентом.
        ex.pct = undefined;
        ex.workSets = ex.workSets.map(({ pct: _pct, targetVelocity: _vel, ...s }) => ({ ...s, weight: patch.weight! }));
        // PRO-4 review: разминка строилась под старый вес — пересчитываем лестницу.
        const warmup = rescaleWarmup(oldWeight, patch.weight, ex.warmupSets);
        if (warmup) ex.warmupSets = warmup;
      }
      if (patch.reps != null) {
        const raw = patch.reps.trim();
        ex.reps = raw;
        // PRO-3: холд резолвится КАНОНОМ parseHoldSeconds — только цифра перед
        // «с». Прежняя проверка была пустой веткой по регекспу, который ловил ещё
        // и латинскую «c»: правка повторов такой строкой молча не доезжала до
        // workSets, а заменить «20с» на «30с» было нельзя — holdSeconds оставался
        // от сборки и расходился с подписью.
        const hold = parseHoldSeconds(raw);
        if (hold != null) {
          ex.holdSeconds = hold;
          ex.workSets = ex.workSets.map((s) => ({ ...s, reps: 1, holdSeconds: hold }));
        } else {
          const parts = raw.split('-').map((n) => parseInt(n, 10));
          const a = parts[0];
          const b = parts[1];
          const avg = Number.isFinite(a) && Number.isFinite(b) ? Math.round((a + b) / 2) : Number.isFinite(a) ? a : 5;
          if (ex.holdSeconds != null) ex.holdSeconds = undefined;
          ex.workSets = ex.workSets.map((s) => {
            const { holdSeconds: _drop, ...rest } = s;
            return { ...rest, reps: avg };
          });
        }
      }
      if (patch.rir != null) {
        ex.rir = patch.rir;
        ex.workSets = ex.workSets.map((s) => ({ ...s, rir: patch.rir! }));
      }
      recomputeWeekAgg(wk);
      // PRO-6: сводка ударной нагрузки — по факту после правки, иначе она stale.
      recomputeImpactLoad(copy);
      // PRO-4: validation — по факту плана, иначе экспортные гейты остаются от сборки.
      copy.validation = validateCombatPlan(copy);
      saveCombatPlan(copy, { archive: false });
      return copy;
    });
  };
  const moveEx = (wkIdx: number, day: number, exId: string, dir: -1 | 1) => {
    setPlan((prev) => {
      if (!prev) return prev;
      const copy: CombatPlan = JSON.parse(JSON.stringify(prev));
      const sess = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      const idx = sess.exercises.findIndex((e) => e.id === exId);
      if (idx < 0) return prev;
      const nIdx = idx + dir;
      if (nIdx < 0 || nIdx >= sess.exercises.length) return prev;
      // PRO-4: история — только когда обмен реально произойдёт.
      pushHistory(prev);
      const tmp = sess.exercises[idx];
      sess.exercises[idx] = sess.exercises[nIdx];
      sess.exercises[nIdx] = tmp;
      recomputeWeekAgg(copy.weeksData[wkIdx]);
      recomputeImpactLoad(copy);
      copy.validation = validateCombatPlan(copy);
      saveCombatPlan(copy, { archive: false });
      return copy;
    });
  };
  /** P1-5: drag&drop-перестановка упражнения внутри сессии (одна запись истории). */
  const reorderEx = (wkIdx: number, day: number, fromId: string, toId: string) => {
    setPlan((prev) => {
      if (!prev || fromId === toId) return prev;
      const copy: CombatPlan = JSON.parse(JSON.stringify(prev));
      const sess = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      const fromIdx = sess.exercises.findIndex((e) => e.id === fromId);
      const toIdx = sess.exercises.findIndex((e) => e.id === toId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      pushHistory(prev);
      const [moved] = sess.exercises.splice(fromIdx, 1);
      // Бросаем на целевое упражнение: при движении вниз вставляем ПОСЛЕ него
      // (toIdx — исходный индекс), при движении вверх — ПЕРЕД ним; иначе 1→2 было no-op.
      const insertAt = Math.max(0, Math.min(sess.exercises.length, toIdx));
      sess.exercises.splice(insertAt, 0, moved);
      recomputeWeekAgg(copy.weeksData[wkIdx]);
      recomputeImpactLoad(copy);
      copy.validation = validateCombatPlan(copy);
      saveCombatPlan(copy, { archive: false });
      return copy;
    });
  };
  const swapEx = (wkIdx: number, day: number, exId: string, newId: string) => {
    setPlan((prev) => {
      if (!prev) return prev;
      const curSess = prev.weeksData[wkIdx]?.sessions.find((s) => s.day === day);
      const curEx = curSess?.exercises.find((e) => e.id === exId);
      if (!curSess || !curEx) return prev;
      const copy: CombatPlan = JSON.parse(JSON.stringify(prev));
      // PRO-6 (BLOCKER): лист замены обязан проходить тот же admit-гейт, что и
      // сборка, — иначе lowImpactMode обходится одним тапом и impactLoad врёт.
      const snap: any = copy.inputSnapshot || {};
      const allowed = admitCombatExercise(newId, {
        excludedExercises: snap.excludedExercises,
        age: snap.age,
        injuries: snap.injuries,
        mobilityRestrictions: snap.mobilityRestrictions,
        avoidAxialLoad: snap.avoidAxialLoad,
        equipment: snap.equipment,
        lowImpactMode: snap.lowImpactMode,
      });
      if (!allowed) {
        setMsg('⚠️ Упражнение недоступно при текущих ограничениях');
        setTimeout(() => setMsg(''), 1800);
        return prev;
      }
      // PRO-4: метаданные — только канон движка (локальная копия каталога в UI
      // разошлась с CB_EX_META: hang_clean был back/hinge вместо legs/oly).
      const meta = resolveCombatSwapMeta(newId, { name: curEx.name, group: curEx.group, pattern: curEx.pattern });
      pushHistory(prev);
      const sess = copy.weeksData[wkIdx]?.sessions.find((s) => s.day === day);
      if (!sess) return prev;
      const ex = sess.exercises.find((e) => e.id === exId);
      if (!ex) return prev;
      ex.id = newId;
      // G6: техника — под новое упражнение (иначе остаётся подсказка прежнего);
      // след замены остаётся статусом в comment.
      ex.technique = cbTechniqueFor(newId);
      ex.name = meta.name;
      ex.group = meta.group;
      ex.pattern = meta.pattern;
      // P1-10: пересчёт веса/темпа/отдыха/комментария под НОВОЕ упражнение
      // (раньше оставался вес и комментарий прежнего — «показано ≠ факт»)
      try {
        const oldWeight = ex.weight;
        // P1: вес по ПОЛНОЙ цепочке билдера (female / outside / equipment /
        // округление <20 кг), а не по урезанному goalMult: снимок плана — тот же
        // вход, что у сборки. Старый план без снимка — прежний fallback.
        const snapAny: any = copy.inputSnapshot;
        const w = snapAny
          ? // bodyweightKg — алиас снимка: старые планы могли нести только его
            weightForCombatExercise(
              newId,
              { ...snapAny, bodyweight: snapAny.bodyweight ?? snapAny.bodyweightKg } as CombatInput,
              copy.goal,
            )
          : weightForCombatExerciseResolved(newId, {
              workMaxByExercise: null,
              workMax: null,
              bodyweight: null,
              goalMult: copy.goal === 'weight_cut' ? 0.92 : copy.goal === 'maintenance' ? 0.95 : 1,
            });
        ex.weight = snapCombatWeightToEquipment(newId, w, snapAny?.equipment as any, gymInventory);
        // PRO-4 review: новое упражнение — новая лестница разминки.
        // P2-review: свой вес/0 кг — кг-лестница прежнего снаряда не остаётся;
        // иначе в карточке «Отжимания» висели бы 40/60/75 кг от жима лёжа.
        if (!(w > 0)) {
          ex.warmupSets = [];
        } else {
          const warmup = rescaleWarmup(oldWeight, w, ex.warmupSets);
          if (warmup) {
            // шаг снаряда: гантели 2 кг, гиря 8/16/24/32, штанга 2.5 (P2-review)
            const eq = snapAny?.equipment as string[] | undefined;
            ex.warmupSets = warmup.map((st) => ({
              ...st,
              weight: snapCombatWeightToEquipment(newId, st.weight, eq, gymInventory),
            }));
          }
        }
        ex.tempo = tempoForCB(newId, ex.role === 'primary', ex.character as any);
        ex.restSeconds = restForCB(ex.role === 'primary', ex.character as any, newId);
        // P1: плеер читает per-set rest (program-runtime) — синхронизируем сеты
        // после смены веса/темпа/отдыха, иначе новый отдых остаётся только на карточке.
        // G2/G15: старые %1RM/скорость относятся к другому движению — снимаем.
        ex.pct = undefined;
        ex.workSets = ex.workSets.map(({ pct: _pct, targetVelocity: _vel, ...st }) => ({
          ...st,
          weight: ex.weight,
          restSeconds: ex.restSeconds,
        }));
        ex.comment = `↻ Замена: ${meta.name} — проверьте вес`;
      } catch {}
      // G5: разминка — уровень СЕССИИ: после смены упражнения блок обязан
      // соответствовать новому движению (id/группа старого больше не входят),
      // поэтому пересобираем его из той же сессии и снимка входа.
      sess.warmup = buildCombatWarmup(sess, copy.inputSnapshot);
      recomputeWeekAgg(copy.weeksData[wkIdx]);
      recomputeImpactLoad(copy);
      copy.validation = validateCombatPlan(copy);
      saveCombatPlan(copy, { archive: false });
      setMsg(`↻ Заменено: ${newId}`);
      setTimeout(() => setMsg(''), 1800);
      return copy;
    });
  };

  /** PRO-7: PlanView может прислать показанный вариант — экспортируем его,
   *  а не скрытый live-план. Без аргумента — текущая сборка. G1: для варианта
   *  программа сохраняется под его id/именем, plan.id не мутируется. */
  const exportToUserProgram = (p?: CombatPlan, variant?: CombatVariant) => {
    const src = p || plan;
    if (!src) return;
    // Гейт внутри функции (оборона в глубину: кнопки disabled, но прямой вызов тоже блочится)
    if (isCombatPlanBlocked(src)) {
      setMsg('⛔ Экспорт заблокирован — сначала исправьте ошибки');
      setTimeout(() => setMsg(''), 2600);
      return;
    }
    // P0-5: полноценный UserProgram (direction:'combat' + недельная форма) —
    // раньше объект отбраковывался saveUserProgram, а тост врал
    const prog = combatPlanToUserProgram(src, { id: variant?.id, title: variant?.name });
    // trySaveUserProgram честно сообщает об отказе localStorage (квота/приватный режим):
    // раньше saveUserProgram глотал исключение, и тост «Экспортировано» врал.
    const saved = trySaveUserProgram(prog);
    if (saved.ok) {
      setMsg('✦ Экспортировано в библиотеку (Мои программы)');
    } else if (saved.reason === 'invalid') {
      setMsg('⚠ Не сохранено: программа в неверном формате');
    } else {
      setMsg('⚠ Не сохранено: нет места в хранилище');
    }
    setTimeout(() => setMsg(''), 2400);
    try {
      localStorage.setItem('he_last_combat_program', JSON.stringify(prog));
    } catch {}
    // PRO-5: выдача JSON через единый АПК-слой (Share на native, clipboard на web)
    void copyOrShareText(JSON.stringify(prog, null, 2), 'Программа единоборств').catch(() => {});
  };

  /** G1: «▶ Выполнить» — публикация ровно этой недели и переход в плеер на этом дне.
   *  Гейт канона — в обороне в глубину: кнопка disabled, но прямой вызов тоже блочится.
   *  Для показанного A/B-варианта программа публикуется под id варианта. */
  const startSession = ({ week, day, plan: shownPlan, programId, title }: CombatSessionRequest) => {
    if (startBusyRef.current) return;
    const src = shownPlan || plan;
    if (!src) return;
    if (isCombatPlanBlocked(src)) {
      setMsg('⛔ Запуск заблокирован — сначала исправьте ошибки');
      setTimeout(() => setMsg(''), 2600);
      return;
    }
    startBusyRef.current = true;
    try {
      const res = publishCombatSession(src, week, day, { programId, title });
      if (!res.ok) {
        setMsg(res.reason);
        setTimeout(() => setMsg(''), 2600);
        return;
      }
      const warn = [!res.daySelected ? 'день не закреплён' : '', !res.sidecar ? 'авто-переход недель недоступен' : '']
        .filter(Boolean)
        .join(' · ');
      setMsg(`▶ Неделя ${res.week} · день ${day} — в выполнении${warn ? ` (${warn})` : ''}`);
      setTimeout(() => setMsg(''), 2400);
      try {
        window.dispatchEvent(
          new CustomEvent('training-exit-constructor', { detail: { tab: 'runtime', openSession: true } }),
        );
      } catch {
        /* среда без window — событие некому слушать */
      }
    } finally {
      startBusyRef.current = false;
    }
  };

  const handleBuildATR = () => {
    const effCycles = Math.max(1, Math.min(4, Math.floor(annualWeeks / 8)));
    const ann = buildAnnualATR(discipline as any, annualWeeks, startDate || null, {
      cycles: annualCycles,
      competitions: annual?.competitions ?? [],
    });
    saveAnnualCB(ann);
    setAnnual(ann);
    setMsg(
      `✦ Годовой ATR ${annualWeeks} нед ×${ruCount(Math.min(annualCycles, effCycles), RU_CYCLES)} построен${annualCycles > effCycles ? ` (лимит ${effCycles}: цикл ≥8 нед)` : ''}`,
    );
    setTimeout(() => setMsg(''), 2600);
  };
  const handleAddCompetition = () => {
    if (!competitionName || !competitionDate) {
      setMsg('Укажите название и дату боя');
      setTimeout(() => setMsg(''), 1800);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(competitionDate) || !Number.isFinite(new Date(competitionDate).getTime())) {
      setMsg('⚠ Некорректная дата боя — формат ГГГГ-ММ-ДД');
      setTimeout(() => setMsg(''), 2200);
      return;
    }
    // PRO-4 review: без валидного старта addCompetitionToAnnual якорится на
    // Date.now() — бой вставал в разные недели года при сборках в разные дни.
    if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isFinite(new Date(startDate).getTime())) {
      setMsg('Сначала укажите дату старта плана');
      setTimeout(() => setMsg(''), 2200);
      return;
    }
    const ann = loadAnnualCB();
    if (!ann) {
      setMsg('⚠ Годовой план не построен — сначала соберите год');
      setTimeout(() => setMsg(''), 2200);
      return;
    }
    const compId = combatCompId(competitionName, competitionDate, competitionPriority);
    const next = addCompetitionToAnnual(
      ann,
      {
        id: compId,
        name: competitionName,
        date: competitionDate,
        weightClass: competitionWeight || undefined,
        priority: competitionPriority,
      } as any,
      startDate || null,
    );
    if (next === ann) {
      setMsg('⚠ Бой не добавлен — проверьте дату');
      setTimeout(() => setMsg(''), 2200);
      return;
    }
    saveAnnualCB(next);
    setAnnual(next);
    // PRO-7: не обещаем тапер, если недели заняты другим боем.
    setMsg(
      taperCreatedFor(next, compId)
        ? `✦ Бой добавлен (${competitionPriority === 'secondary' ? 'мини-тапер 1нед' : 'тапер 2нед'})`
        : '✦ Бой добавлен без тапера — недели заняты другим боем',
    );
    setTimeout(() => setMsg(''), 1800);
    setCompetitionName('');
    setCompetitionDate('');
    setCompetitionWeight('');
  };
  const handleRemoveCompetition = (id: string) => {
    if (!annual) return;
    const hadTaper = taperCreatedFor(annual, id);
    const next = removeCompetitionFromAnnual(annual, id);
    saveAnnualCB(next);
    setAnnual(next);
    setMsg(hadTaper ? '✕ Бой удалён — тапер-блок снят, год пересобран' : '✕ Бой удалён — тапера у него не было');
    setTimeout(() => setMsg(''), 1800);
  };
  const handleRemoveAnnual = () => {
    if (!annual) return;
    removeAnnualCB();
    setAnnual(null);
    setMsg('🗑 Годовой ATR удалён');
    setTimeout(() => setMsg(''), 1800);
  };
  const handlePrintAnnual = async () => {
    if (!annual) return;
    try {
      const outcome = await printHtmlApk(buildAnnualPrintHtml(annual), `combat-annual-${annual.totalWeeks}w.html`);
      if (outcome === 'failed') {
        setMsg('⚠ Не удалось напечатать год — данные повреждены, пересоберите год');
        setTimeout(() => setMsg(''), 2600);
      }
    } catch (e) {
      setMsg('⚠ Не удалось напечатать год — данные повреждены, пересоберите год');
      setTimeout(() => setMsg(''), 2600);
    }
  };
  const handleDownloadIcs = async () => {
    if (!annual) return;
    try {
      const outcome = await saveTextFileApk(
        `combat-annual-${annual.totalWeeks}w.ics`,
        buildAnnualIcs(annual, startDate || null),
        'text/calendar',
      );
      if (outcome === 'failed') {
        setMsg('⚠ Не удалось выгрузить календарь — проверьте даты боя');
        setTimeout(() => setMsg(''), 2600);
      }
    } catch (e) {
      setMsg('⚠ Не удалось выгрузить календарь — проверьте даты боя');
      setTimeout(() => setMsg(''), 2600);
    }
  };
  /** Э5.2: собрать CombatPlan на каждый блок года (ошибки блоков изолированы). */
  const handleBuildAnnualPlans = () => {
    if (!annual) {
      doMsg('⚠ Сначала постройте год');
      return;
    }
    let phase: CombatInput['cyclePhase'] = null;
    if (sex === 'female') {
      try {
        const a = autoCombatCyclePhase();
        if (a.phase !== 'none') phase = a.phase;
      } catch {
        /* no-op */
      }
    }
    try {
      const extra = readProfileExtra();
      // C-P1-2: активный ПЕД-пикер (классы с положительной дозой) перекрывает
      // профильные peds/pedDoses — тот же канон, что у одиночного плана.
      const activePedClasses = pedClasses.filter((c) => Number(pedDoses[c]) > 0);
      const activePedDoses: Record<string, number> = {};
      for (const c of activePedClasses) activePedDoses[c] = Number(pedDoses[c]);
      const effectivePeds = pedClasses.length ? activePedClasses : extra.peds;
      const effectivePedDoses = pedClasses.length ? activePedDoses : extra.pedDoses;
      // P1: блоки года получают ТОТ ЖЕ sparring-вход, что и одиночный план
      // (`build()` ниже) — иначе срез объёма/даунгрейд сплита/гейты спарринга
      // на году терялись. При выключенном спарринге объект null.
      const yearSparringLoad =
        sparringEnabled && outsideEnabled
          ? ({
              hardSparSessions: sparringHard,
              techSparSessions: sparringTech,
              wrestlingSessions: sparringWrest,
              ...(sparringAvgDur ? { avgDurationMin: sparringAvgDur } : {}),
            } as any)
          : null;
      const next = buildAnnualPlans(annual, {
        level: level as any,
        daysPerWeek: days,
        patternId: patternId || null,
        weightCutKg: weightCut > 0 ? weightCut : undefined,
        bodyweight: bodyweight > 30 ? bodyweight : undefined,
        sex,
        cyclePhase: phase,
        equipment,
        mobilityRestrictions: mobility,
        injuries,
        startDate: startDate || null,
        // PRO-5: методика/режимы/фарма/нагрузка доезжают до блоков года
        conditioningMode: conditioningMode as any,
        avoidAxialLoad: avoidAxialLoad as any,
        lowImpactMode: lowImpactMode || undefined,
        favoriteExercises: extra.favoriteExercises,
        excludedExercises: extra.excludedExercises,
        methodology,
        dupMode,
        intensityTech,
        fightStyle: fightStyle as any,
        workMax: workMax as any,
        workMaxByExercise: Object.keys(workMaxByExercise).length ? (workMaxByExercise as any) : undefined,
        outsideLoad: outsideEnabled && !sparringEnabled ? outside : null,
        sparringLoad: yearSparringLoad,
        equipmentInventory: gymInventory || undefined,
        testWeekEvery: testWeekEvery > 0 ? testWeekEvery : undefined,
        fightSim: fightSim === true ? true : undefined,
        acwr: acwr as any,
        // C-P1/P2: объём/стиль/прогрессия/ПЕД/калибровка/поездки доезжают до блоков года.
        styleVariant: styleVariant ?? undefined,
        volumeGoal: volumeGoal,
        volumeRamp: volumeRamp !== 'off' ? volumeRamp : undefined,
        volumeWave: volumeWave !== 'off' ? volumeWave : undefined,
        maxSessionMinutes: maxSessionMinutes && maxSessionMinutes > 0 ? maxSessionMinutes : undefined,
        progressionStrategy: progressionStrategy !== 'standard' ? progressionStrategy : undefined,
        deloadType: deloadType !== 'standard' ? deloadType : undefined,
        pedPhase: pedPhase !== 'on' ? pedPhase : undefined,
        courseIntensity: courseIntensity !== 'auto' ? courseIntensity : undefined,
        mevCalibration: mevCalibration && Object.keys(mevCalibration).length ? mevCalibration : undefined,
        travelWeeks: travelWeeks.length ? travelWeeks : undefined,
        peds: effectivePeds,
        pedDoses: effectivePedDoses,
        weightCutProtocol: buildWcProtocol() as any,
        labMrvMultiplier: extra.labMrvMultiplier,
        sleepHours: extra.sleepHours,
        stressLevel: extra.stressLevel,
        hrvMs: extra.hrvMs,
        calorieSurplus: extra.calorieSurplus,
        proteinPerKg: extra.proteinPerKg,
      });
      saveAnnualCB(next);
      setAnnual(next);
      const built = next.blocks.filter((b) => b.status === 'built').length;
      const errs = next.blocks.filter((b) => b.status === 'error').length;
      doMsg(`📦 Планы блоков: собрано ${built}${errs ? ` · ошибок ${errs}` : ''}`);
    } catch {
      doMsg('⚠ Не удалось собрать планы блоков');
    }
  };
  const handlePrintAnnualBlock = async (b: any) => {
    if (!b?.plan) {
      doMsg('⚠ У блока нет собранного плана');
      return;
    }
    try {
      const outcome = await printHtmlApk(
        buildCombatPrintHtml(b.plan),
        `combat-block-${b.startWeek ?? 1}-${b.weeks ?? 1}w.html`,
        buildCombatReport(b.plan),
      );
      doMsg(outcome === 'failed' ? '⚠ Не удалось напечатать блок' : `🖨 ${shareOutcomeLabel(outcome)}`);
    } catch {
      doMsg('⚠ Не удалось напечатать блок');
    }
  };
  const handleLoadAnnualBlock = (b: any) => {
    if (!b?.plan) {
      doMsg('⚠ У блока нет собранного плана');
      return;
    }
    try {
      const p = JSON.parse(JSON.stringify(b.plan)) as CombatPlan;
      loadCombatPlanIntoEditor(
        p,
        `📂 План блока (нед ${b.startWeek}-${b.startWeek + b.weeks - 1}) загружен в конструктор`,
      );
    } catch {
      doMsg('⚠ Не удалось загрузить план блока');
    }
  };
  const doMsg = (m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(''), 2200);
  };
  /** C-P1-2: доза класса ПЕД-контекста — пользовательские данные для объёма (0/пусто удаляет ключ). */
  const handlePedDose = (id: string, value: number) => {
    setPedDoses((prev) => {
      const next = { ...prev };
      if (Number.isFinite(value) && value > 0) next[id] = value;
      else delete next[id];
      return next;
    });
  };
  /** C-P1-2: смена классов чистит «висящие» дозы снятых классов. */
  const handlePedClasses = (classes: string[]) => {
    setPedClasses(classes);
    setPedDoses((prev) => {
      const next: Record<string, number> = {};
      for (const c of classes) if (prev[c] != null) next[c] = prev[c];
      return next;
    });
  };
  /** C-P1-2: «Очистить ПЕД-контекст» — классы, дозы и фаза в дефолт (доступно и <18). */
  const handlePedClear = () => {
    setPedClasses([]);
    setPedDoses({});
    setPedPhase('on');
  };
  /** C-P2-5: пресеты оборудования/плит/методик → существующие сеттеры визарда. */
  const applyEquipmentPreset = (eq: string[]) => {
    setEquipment(eq);
    doMsg('⚡ Пресет оборудования применён');
  };
  const applyPlatePreset = (inv: CombatInventory) => {
    const saved = saveCombatInventory(inv);
    setGymInventory(saved ?? inv);
    doMsg('⚡ Пресет плит/инвентаря применён');
  };
  const applyMethodPresetPatch = (patch: Partial<CombatInput>) => {
    if (patch.methodology !== undefined) setMethodology(patch.methodology as any);
    if (patch.dupMode !== undefined) setDupMode(patch.dupMode as any);
    if (patch.intensityTech !== undefined) setIntensityTech(patch.intensityTech as any);
    if (patch.periodizationModel !== undefined) setPeriodizationModel(patch.periodizationModel as any);
    if (patch.conditioningMode !== undefined) setConditioningMode(patch.conditioningMode as any);
    if (patch.volumeGoal !== undefined) setVolumeGoal(patch.volumeGoal);
    if (patch.volumeRamp !== undefined) setVolumeRamp(patch.volumeRamp);
    if (patch.volumeWave !== undefined) setVolumeWave(patch.volumeWave);
    if ('maxSessionMinutes' in patch) setMaxSessionMinutes(patch.maxSessionMinutes ?? null);
    if (patch.progressionStrategy !== undefined) setProgressionStrategy(patch.progressionStrategy);
    if (patch.deloadType !== undefined) setDeloadType(patch.deloadType);
    setSourceTemplate(null);
    doMsg('⚡ Пресет методики применён');
  };
  /** 25.12: стартовый пресет главной — синхронизирует визард и сразу собирает план. */
  const applyStartPreset = async (preset: CombatStartPreset) => {
    if (presetBusyId) return;
    setPresetBusyId(preset.id);
    const inp = preset.input || {};
    if (inp.discipline) setDiscipline(inp.discipline);
    if (inp.goal) setGoal(inp.goal);
    if (inp.level) setLevel(inp.level);
    if (inp.weeks) setWeeks(inp.weeks);
    if (inp.daysPerWeek) setDays(inp.daysPerWeek);
    if (inp.periodizationModel) setPeriodizationModel(inp.periodizationModel as any);
    if (inp.conditioningMode) setConditioningMode(inp.conditioningMode as any);
    if (inp.fightStyle) setFightStyle(inp.fightStyle as any);
    setStyleVariant(inp.styleVariant ?? undefined);
    setMaxSessionMinutes(inp.maxSessionMinutes ?? null);
    if (inp.travelMode) setTravelMode(inp.travelMode as any);
    else setTravelMode('off');
    // Чистый старт: не тащим чужие весогонку/ПЕД/сезон/прошлые настройки в пресет.
    setWeightCut(0);
    setWaterMode('stable');
    setSodiumMode('stable');
    setCarbMode('stable');
    setHeatSessions(false);
    setConfirmedManipulation(false);
    setWeighInType('day_before_24h');
    setOrsSodium(65);
    setWeightCutFiber(10);
    setWeightCutSteps(12000);
    setFightDate('');
    setTaperWeeks(2);
    setSeasonMode('off');
    setInSeasonSessions(2);
    setFightSim(false);
    setTestWeekEvery(0);
    setTestWeekResults({});
    // Пресет — чистый старт «только зал»: внезаловую нагрузку пользователь
    // включит сам в шаге «Вне зала», а не получит скрытые ×0.55.
    setOutsideEnabled(false);
    setSparringEnabled(false);
    setSparringHard(1);
    setSparringTech(2);
    setSparringWrest(1);
    setPedClasses([]);
    setPedDoses({});
    setPedPhase('on');
    setCourseIntensity('auto');
    setMevCalibration(null);
    setTravelWeeks([]);
    setAvoidAxialLoad(false);
    setLowImpactMode(false);
    setSourceTemplate(null);
    setPlanPath('data');
    setWorkMode('normal');
    setStep('params');
    try {
      await build({
        inputs: {
          ...inp,
          weightCutKg: 0,
          weightCutProtocol: null,
          fightDate: null,
          taperWeeks: undefined,
          outsideLoad: null,
          sparringLoad: null,
          seasonMode: undefined,
          inSeasonSessions: undefined,
          fightSim: undefined,
          testWeekEvery: undefined,
          testWeekResults: undefined,
          pedPhase: undefined,
          peds: undefined,
          pedDoses: undefined,
          courseIntensity: undefined,
          mevCalibration: undefined,
          travelWeeks: undefined,
          avoidAxialLoad: undefined,
          lowImpactMode: undefined,
          sourceTemplate: undefined,
        } as Partial<CombatInput>,
      });
    } finally {
      setPresetBusyId(null);
    }
  };
  /** C-P1-6: пересборка остатка цикла с текущей недели (прожитые недели не трогаем). */
  const handleReplanRemainder = () => {
    if (!plan) return;
    if (plan.weeks < 2) {
      doMsg('⚠ В плане меньше 2 недель — пересобирать остаток нечего');
      return;
    }
    const startRaw = plan.inputSnapshot?.startDate || undefined;
    const todayIso = localIsoDate();
    let fromWeek = 2;
    if (startRaw) {
      // UTC-дни из ISO (без DST-сдвига локального времени).
      const isoUtc = (s: string): number | null => {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
        if (!m) return null;
        const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        return Number.isFinite(t) ? t : null;
      };
      const startMs = isoUtc(startRaw);
      const todayMs = isoUtc(todayIso);
      if (startMs != null && todayMs != null) {
        const days = Math.floor((todayMs - startMs) / 86400000);
        if (days < 0) {
          // План ещё не начался — пересобираем целиком, замороженного префикса нет.
          fromWeek = 1;
        } else if (days >= plan.weeks * 7) {
          doMsg('⚠ План уже завершён — пересобирать остаток нечего');
          return;
        } else {
          const currentWeek = Math.floor(days / 7) + 1;
          if (currentWeek >= plan.weeks) {
            doMsg('⚠ План уже на последней неделе — пересобирать остаток нечего');
            return;
          }
          fromWeek = currentWeek + 1;
        }
      }
    }
    const res = replanCombatRemainder(plan, {
      fromWeek,
      patch: buildCurrentWizardPatch(),
      startDate: plan.inputSnapshot?.startDate || undefined,
      today: todayIso,
    });
    if (!res.ok) {
      doMsg('⚠ ' + res.error);
      return;
    }
    setPlan(res.plan);
    saveCombatPlan(res.plan);
    setStep('plan');
    doMsg(
      fromWeek > 1
        ? `♻ Остаток пересобран с недели ${fromWeek} (текущая неделя сохранена)`
        : '♻ План пересобран с недели 1 (сохранённых недель нет)',
    );
  };
  /** Синхронизация визарда патчем готовой программы — тот же набор сеттеров, что у цикла. */
  const syncReadyPatch = (patch: ReadyProgramPatch) => {
    setDiscipline(patch.discipline);
    if (!styleVariantsForDiscipline(patch.discipline).some((x) => x.id === styleVariant)) setStyleVariant(undefined);
    setGoal(patch.goal);
    setLevel(patch.level);
    setWeeks(patch.weeks);
    setDays(patch.daysPerWeek);
    setPeriodizationModel(patch.periodizationModel as any);
    setPatternId(patch.patternId);
    // «Применить» не должно тащить старую весогонку/манипуляции в шаблон:
    // иначе non-weight_cut падал на гейтах, а weight_cut тянул чужой кг.
    setWeightCut(0);
    setWaterMode('stable');
    setSodiumMode('stable');
    setCarbMode('stable');
    setHeatSessions(false);
    setConfirmedManipulation(false);
    setWeighInType('day_before_24h');
    setOrsSodium(65);
    setWeightCutFiber(10);
    setWeightCutSteps(12000);
    setSeasonMode('off');
    setInSeasonSessions(2);
    // Шаблон не наследует чужие методики/новые опции: состояние сбрасываем, чтобы
    // следующая ручная сборка и proRows совпадали с faithful-сборкой.
    setStyleVariant(undefined);
    setVolumeGoal(undefined);
    setVolumeRamp('off');
    setVolumeWave('off');
    setMaxSessionMinutes(null);
    setProgressionStrategy('standard');
    setDeloadType('standard');
    setPedPhase('on');
    setPedClasses([]);
    setPedDoses({});
    setMevCalibration(null);
    setTravelWeeks([]);
    setTravelMode('off');
    setCourseIntensity('auto');
    setMethodology('compound_first');
    setDupMode('off');
    setIntensityTech('none');
    setConditioningMode('auto');
    setFightStyle('hybrid');
    setTestWeekEvery(0);
    setTestWeekResults({});
    // Шаблон faithful не наследует скрытую внезаловую нагрузку из прошлого
    // состояния (иначе «бокс-база» получала ×0.55 от mma-дефолта 5×/нед).
    setOutsideEnabled(false);
    setSparringEnabled(false);
    setSourceTemplate(patch.sourceTemplate ?? null);
  };
  const applyReadyProgram = (patch: ReadyProgramPatch, notes: string[], programName: string) => {
    syncReadyPatch(patch);
    buzzStep();
    const noteText = notes.join(' · ');
    doMsg(`✦ «${programName}» применена${noteText ? `: ${noteText}` : ''}`);
  };
  /** One-click сборка по готовой программе: патч передаётся через build({ inputs }),
   *  а не через асинхронные сеттеры состояния. Ready-путь скрывает панели шагов,
   *  поэтому после сборки переключаем planPath на 'data' и остаёмся на шаге 'plan' —
   *  рендерится обычный CombatPlanView. */
  const buildReadyProgram = async (patch: ReadyProgramPatch, notes: string[], programName: string) => {
    syncReadyPatch(patch);
    buzzStep();
    // Сбрасываем сезон/весогонку и stale-поля визарда (шаблон faithful без чужих веществ).
    const ok = await build({
      inputs: {
        ...patch,
        seasonMode: undefined,
        inSeasonSessions: undefined,
        outsideLoad: null,
        sparringLoad: null,
        styleVariant: undefined,
        travelWeeks: undefined,
        travelMode: undefined,
        volumeGoal: undefined,
        volumeRamp: undefined,
        volumeWave: undefined,
        maxSessionMinutes: undefined,
        progressionStrategy: undefined,
        deloadType: undefined,
        mevCalibration: undefined,
        pedPhase: undefined,
        peds: undefined,
        pedDoses: undefined,
        courseIntensity: undefined,
        methodology: undefined,
        dupMode: undefined,
        intensityTech: undefined,
        conditioningMode: undefined,
        fightStyle: undefined,
        testWeekEvery: undefined,
        testWeekResults: undefined,
        ...(patch.goal !== 'weight_cut' ? { weightCutKg: 0, weightCutProtocol: null } : {}),
        ...(patch.goal === 'weight_cut' ? { weightCutKg: 0, weightCutProtocol: null } : {}),
      } as Partial<CombatInput>,
    });
    // Переключаем всегда: при ошибке валидации build() уже положил план с
    // красным блоком ошибок в state — его нужно показать, а не прятать за библиотекой.
    setPlanPath('data');
    if (!ok) return;
    const noteText = notes.join(' · ');
    setMsg(`🚀 «${programName}»${noteText ? `: ${noteText}` : ' — план собран'}`);
    setTimeout(() => setMsg(''), 4500);
  };
  const mesoPrev = React.useMemo(() => {
    try {
      const h = loadCombatPlans();
      return h.length > 1 ? h[1] : null;
    } catch {
      return null;
    }
  }, [plan]);
  // G2: предложение workMax по тестовой неделе — pending значит «вес не вписан»,
  // UI обязан показать это, а не молчаливые 0 кг.
  const testSuggestion = React.useMemo(
    () => (plan ? combatTestWeekSuggestion(plan) : { patch: {}, pending: [], notes: [] }),
    [plan],
  );
  const hasTestWeek = React.useMemo(
    () => !!plan?.weeksData?.some((w) => w.testWeek || w.sessions.some((s) => s.sessionTag === 'test')),
    [plan],
  );
  // G2/G7: датированный журнал 1ПМ — читаемая история последних замеров.
  const journal1rm = React.useMemo(() => loadCombat1Rm().slice(-5).reverse(), [plan, plansTick]);
  const applyTestSuggestion = () => {
    const patch = testSuggestion.patch;
    if (!Object.keys(patch).length) return;
    // G2/G7: подтверждённый тест — в датированный журнал 1ПМ (история замеров),
    // а точные максимумы — в профиль (settings.training), не только в этот план.
    let profileTraining: any = {};
    try {
      profileTraining = (getProfile()?.settings as any)?.training || {};
    } catch {}
    const merged = mergeCombatTestWorkMax(profileTraining.workMaxByExercise, patch, workMaxByExercise);
    // G2/G7: дата журнала — день тестовой сессии из плана (а не день нажатия).
    let testDate = localIsoDate();
    try {
      const snap: any = plan?.inputSnapshot || {};
      const testWk = plan?.weeksData?.find((w) => w.sessions?.some((s) => s.sessionTag === 'test'));
      const testSess = testWk?.sessions.find((s) => s.sessionTag === 'test');
      if (snap.startDate && testWk && testSess) {
        const start = new Date(`${snap.startDate}T00:00:00`);
        if (!Number.isNaN(start.getTime())) {
          const monday = new Date(start);
          monday.setDate(start.getDate() - ((start.getDay() + 6) % 7));
          const dt = new Date(monday);
          dt.setDate(monday.getDate() + (Number(testWk.week || 1) - 1) * 7 + (Number(testSess.day || 1) - 1));
          if (dt < start) dt.setDate(dt.getDate() + 7);
          const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) testDate = iso;
        }
      }
    } catch {
      /* fallback — сегодня */
    }
    let journalFailed = 0;
    for (const [id, v] of Object.entries(patch)) {
      const weightKg = Number(v);
      if (!(weightKg > 0)) continue;
      try {
        if (!addCombat1Rm({ date: testDate, exerciseId: id, weightKg, reps: 1, source: 'test_week' }))
          journalFailed += 1;
      } catch {
        journalFailed += 1;
      }
    }
    let profileFailed = false;
    try {
      updateSection('training', {
        workMaxByExercise: merged,
        workMax: exerciseWorkMaxToMuscle(merged, profileTraining.workMax || {}),
      });
    } catch {
      profileFailed = true;
    }
    // Факт теста живёт в снимке входа: пересборка не должна снова просить
    // «впишите вес» для уже подтверждённого упражнения.
    const results = { ...testWeekResults, ...patch };
    setWorkMaxByExercise(merged);
    setTestWeekResults(results);
    const persistWarning =
      journalFailed || profileFailed
        ? `⚠ Тест взят, но ${[journalFailed ? 'журнал 1ПМ не сохранён' : '', profileFailed ? 'профиль не обновлён' : '']
            .filter(Boolean)
            .join(' · ')}`
        : null;
    if (!persistWarning) doMsg(`🧪 Взято из теста: ${Object.keys(patch).length} упр. — пересобираю план`);
    // Ошибку сохранения показываем ПОСЛЕ сборки — иначе её перекрыл бы тост «План собран».
    void build({ workMaxByExercise: merged, testWeekResults: results })
      .then(() => {
        if (persistWarning) doMsg(persistWarning);
      })
      .catch(() => {
        if (persistWarning) doMsg(persistWarning);
      });
  };
  const diaryTrends = React.useMemo(() => {
    try {
      return getDiaryTrendCB();
    } catch {
      return null;
    }
  }, [plan]);
  const sparringLoad = normalizeSparringLoad({
    hardSparSessions: sparringHard,
    techSparSessions: sparringTech,
    wrestlingSessions: sparringWrest,
  });
  const sparringErrs = sparringEnabled && sparringLoad ? validateSparringLoad(sparringLoad) : [];
  const sparringLoadWeekly = sparringLoad ? sparringWeeklyLoad(sparringLoad) : 0;

  const stepList: Step[] = ['params', 'athlete', 'outside', 'split', 'plan', 'quality', 'export'];
  const stepIndex = stepList.indexOf(step) + 1;
  const needsPlan = (s: Step) => (s === 'plan' || s === 'quality') && !plan;
  const exportLocked = !plan && !annual;
  /** Причина блокировки шага — в шапке пилюли и во флеше, чтобы
   *  «не нажимается» не выглядело поломкой. */
  const stepLockReason = (s: string): string | null => {
    const st = s as Step;
    if (st === 'export' && exportLocked) return 'Сначала собери план или год';
    if (needsPlan(st)) return 'Сначала собери план';
    return null;
  };
  const stepDefs = stepList.map((id) => ({ id, label: combatStepLabel(id, locale) }));

  /* Лента шагов — общий компонент training-ui (тот же, что в ББ-авто и в
     арм/стронг-конструкторах). Класс .cb-steps и хук data-cb="step" перенесены
     в него через navAttrs/pillAttrs: APK-слой и a11y-контракт сохранены. */
  const renderStepNav = () => (
    <div style={PLANNER_STEP_NAV_WRAP}>
      <PlannerStepNav
        dataNav="combat"
        steps={stepDefs}
        groups={STEP_GROUPS}
        active={step}
        onSelect={(id) => go(id as Step)}
        lockReason={stepLockReason}
        flash={setMsg}
        navAttrs={{ className: 'cb-steps' }}
        pillAttrs={() => ({ 'data-cb': 'step' })}
      />
    </div>
  );

  const renderNavRow = (prev: Step | null, next: Step | null, nextLabel?: string) => (
    <div style={{ display: 'flex', gap: 8 }}>
      {prev && (
        <button onClick={() => go(prev)} className="cb-next" style={{ ...T_BTN_GHOST, flex: 1 }}>
          ← Назад
        </button>
      )}
      {next && (
        <button onClick={() => go(next)} className="cb-next" style={{ ...T_BTN, flex: 1.4 }}>
          {nextLabel || `Далее → ${STEP_LABEL_RU[next]}`}
        </button>
      )}
    </div>
  );

  // modern select wrapper with chevron
  const SelectWrap: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div style={{ position: 'relative' }}>
      {children}
      <span
        style={{
          position: 'absolute',
          right: 12,
          top: '50%',
          transform: 'translateY(-50%)',
          pointerEvents: 'none',
          color: 'var(--text, #f8fafc)',
          fontSize: 12,
        }}
      >
        ▾
      </span>
    </div>
  );
  void SelectWrap;

  const athleteSummary = `${sex === 'male' ? 'М' : 'Ж'} · ${bodyweight > 30 ? `${bodyweight}кг` : 'вес —'} · ${age} лет`;
  const outsideSummary =
    sparringEnabled && outsideEnabled
      ? `спарринг ${sparringHard + sparringTech + sparringWrest}×`
      : outsideEnabled
        ? `вне зала ${outside?.sessionsPerWeek ?? 0}×`
        : 'выкл';
  const paramsSummary = `${ruLabel(PERIODIZATION_RU, periodizationModel ?? 'atr_10')} · ${weeks}нед · ${days}×`;
  const isReadyPath = planPath === 'ready';
  const isFastPath = planPath === 'data' && workMode === 'fast';
  const showStepNav = planPath === 'data' && workMode !== 'fast';
  const proRows: { label: string; value: string; effect: string }[] = [
    {
      label: 'Методика',
      value: METHOD_RU[methodology ?? ''] || String(methodology),
      effect: 'порядок упражнений: база / пред- / постутомление',
    },
    {
      label: 'DUP-волны',
      value: DUP_RU[dupMode ?? ''] || String(dupMode),
      effect: 'волны интенсивности внутри недели',
    },
    {
      label: 'Техника интенсивности',
      value: TECH_RU[String(intensityTech)] || String(intensityTech),
      effect: 'приёмы интенсивности в базе и аксессуарах',
    },
    {
      label: 'Кондиция',
      value: COND_RU[String(conditioningMode)] || String(conditioningMode),
      effect: 'модальность кондиции в плане',
    },
    {
      label: 'Периодизация',
      value: ruLabel(PERIODIZATION_RU, periodizationModel ?? 'atr_10'),
      effect: 'раскладка фаз цикла',
    },
    {
      label: 'Вне зала',
      value: `×${outsideMetrics?.volumeMultiplier ?? 1}`,
      effect: `множитель объёма (${outsideEnabled ? (sparringEnabled ? 'спарринг' : 'вне зала') : 'выкл'})`,
    },
    ...(acwr
      ? [
          {
            label: 'ACWR',
            value: `${acwr.ratio} · ${ruLabel(ZONE_RU, acwr.zone)}`,
            effect: 'зона нагрузки: корректирует объём и RIR',
          },
        ]
      : []),
    {
      label: 'Тестовая неделя',
      value: testWeekEvery > 0 ? `${testWeekEvery} нед` : 'Выкл',
      effect: 'короткая сессия синглов раз в N недель',
    },
    {
      label: 'Сезон',
      value: seasonMode === 'in_season' ? `В сезоне · ${inSeasonSessions} сесс./нед` : 'Обычный',
      effect: '1–2 силовые сессии, объём ≤40%',
    },
    { label: 'Структурный бой', value: fightSim ? 'Вкл' : 'Выкл', effect: 'раунды/EMOM в кондиции' },
    { label: 'Меньше ударной нагрузки', value: lowImpactMode ? 'Вкл' : 'Выкл', effect: 'без прыжкового плио' },
    {
      label: 'Интенсивность курса (PED)',
      value: COURSE_RU[courseIntensity] || String(courseIntensity),
      effect: 'PED-надбавка объёма: ±3% (лёгкая/тяжёлая)',
    },
    ...(styleVariant
      ? [
          {
            label: 'Вариант стиля',
            value: getCombatStyleVariant(styleVariant)?.label || String(styleVariant),
            effect: 'планировочный акцент правил дисциплины',
          },
        ]
      : []),
    ...(volumeGoal !== undefined || volumeRamp !== 'off' || volumeWave !== 'off'
      ? [
          {
            label: 'Объём',
            value: [
              volumeGoal ? VOLUME_GOAL_RU[volumeGoal] || volumeGoal : 'Авто',
              volumeRamp !== 'off' ? `рампа: ${VOLUME_RAMP_RU[volumeRamp] || volumeRamp}` : '',
              volumeWave !== 'off' ? `волна: ${VOLUME_WAVE_RU[volumeWave] || volumeWave}` : '',
            ]
              .filter(Boolean)
              .join(' · '),
            effect: 'планировочные пресеты объёма (не медицинская норма)',
          },
        ]
      : []),
    ...(maxSessionMinutes && maxSessionMinutes > 0
      ? [{ label: 'Лимит сессии', value: `${maxSessionMinutes} мин`, effect: 'потолок длительности сессии' }]
      : []),
    ...(progressionStrategy !== 'standard'
      ? [
          {
            label: 'Прогрессия',
            value: PROGRESSION_RU[progressionStrategy] || progressionStrategy,
            effect: 'планировочный пресет прогрессии веса',
          },
        ]
      : []),
    ...(deloadType !== 'standard'
      ? [
          {
            label: 'Разгрузка',
            value: DELOAD_RU[deloadType] || deloadType,
            effect: 'планировочный пресет разгрузочной недели',
          },
        ]
      : []),
    ...(pedPhase !== 'on'
      ? [
          {
            label: 'Фаза ПЕД-контекста',
            value: PED_PHASE_RU[pedPhase] || pedPhase,
            effect: 'контекст объёма (без схем/доз)',
          },
        ]
      : []),
    ...(mevCalibration && Object.keys(mevCalibration).length
      ? [
          {
            label: 'Калибровка MEV/MAV/MRV',
            value: `${Object.keys(mevCalibration).length} групп`,
            effect: 'личная калибровка по прошлым планам, не норма',
          },
        ]
      : []),
    ...(travelWeeks.length
      ? [
          {
            label: 'Недели поездки/отеля',
            value: [...travelWeeks].sort((a, b) => a - b).join(', '),
            effect: 'пул отеля и объём ×0.9 в выбранные недели',
          },
        ]
      : []),
  ];
  const readyContext: CbReadyLibraryContext = {
    goal,
    level,
    weeks,
    daysPerWeek: days,
    sex,
    age,
    fightDate,
    travelMode,
    injuries,
    equipmentInventory: gymInventory ?? undefined,
  };

  /* 25.12: инструменты «Упражнения» и «Методика и источники» — отдельные
     UI-экраны внутри планировщика; в CombatInput/id плана не входят. */
  if (combatView === 'exercises' || combatView === 'knowledge' || combatView === 'progress') {
    return (
      <div
        className="combat-constructor ath-scope"
        data-step={step}
        data-cb-view={combatView}
        style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
      >
        <div style={PLANNER_HEAD_BAR}>
          <span style={PLANNER_HEAD_TITLE}>{L('🥊 Планировщик единоборств', '🥊 Combat sports planner')}</span>
          <span className="cb-hero-step" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <Badge color="var(--text, #f8fafc)" bg="rgba(167,139,250,0.18)" border="rgba(167,139,250,0.38)">
              {combatView === 'exercises'
                ? L('🏋 Упражнения', '🏋 Exercises')
                : combatView === 'progress'
                  ? L('📈 Прогресс', '📈 Progress')
                  : L('📘 Методика', '📘 Methodology')}
            </Badge>
            <button
              type="button"
              data-cb="locale-toggle"
              aria-label={L('Переключить язык: RU/EN', 'Switch language: RU/EN')}
              onClick={() => setLocale(locale === 'ru' ? 'en' : 'ru')}
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: '6px 10px',
                borderRadius: 10,
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: 'var(--surface-2, #181d26)',
                color: 'var(--text, #f8fafc)',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {locale === 'ru' ? 'EN' : 'RU'}
            </button>
          </span>
        </div>
        <React.Suspense
          fallback={
            <div
              data-cb="view-loading"
              aria-busy="true"
              style={{
                fontSize: 12,
                color: 'var(--text-dim, rgba(248,250,252,0.68))',
                padding: '12px 4px',
                textAlign: 'center',
              }}
            >
              Загрузка…
            </div>
          }
        >
          {combatView === 'exercises' ? (
            <CbExerciseLibrary
              onBack={() => {
                setLibraryFocusId(null);
                setCombatView('planner');
              }}
              plan={plan ?? (savedPlansList[0] as CombatPlan | undefined) ?? null}
              focusId={libraryFocusId}
            />
          ) : combatView === 'progress' ? (
            <CbProgressHub
              plan={plan ?? (savedPlansList[0] as CombatPlan | undefined) ?? null}
              onBack={() => setCombatView('planner')}
            />
          ) : (
            <CbCombatKnowledgeHub onBack={() => setCombatView('planner')} />
          )}
        </React.Suspense>
      </div>
    );
  }

  return (
    /* Корень — 1-в-1 с ББ-авто: без своих отступов и maxWidth, их даёт
       хост окна конструктора (.tp-cbody). */
    <div
      className="combat-constructor ath-scope"
      data-step={step}
      style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', minWidth: 0, maxWidth: '100%' }}
    >
      <style>{`input[type="range"]{ -webkit-appearance:none; appearance:none; height:6px; border-radius:999px; background:var(--surface-3, #202733); }
        input[type="range"]::-webkit-slider-thumb{ -webkit-appearance:none; width:18px; height:18px; border-radius:50%; background:var(--accent-purple, #a78bfa); border:2px solid var(--surface-1, #12161d); cursor:pointer; }
        input[type="range"]::-moz-range-thumb{ width:18px; height:18px; border-radius:50%; background:var(--accent-purple, #a78bfa); border:2px solid var(--surface-1, #12161d); cursor:pointer; }
        input[type="date"]{ color-scheme: dark; }
      `}</style>

      {/* Шапка и лента шагов — те же токены, что в ББ-авто. */}
      <div style={PLANNER_HEAD_BAR}>
        <span style={PLANNER_HEAD_TITLE}>{L('🥊 Планировщик единоборств', '🥊 Combat sports planner')}</span>
        <span className="cb-hero-step" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Badge color="var(--text, #f8fafc)" bg="rgba(167,139,250,0.18)" border="rgba(167,139,250,0.38)">
            {isReadyPath
              ? L('📚 Готовые программы', '📚 Ready programs')
              : isFastPath
                ? step === 'plan'
                  ? L('План', 'Plan')
                  : L('⚡ Быстрый старт', '⚡ Quick start')
                : `${stepIndex}/7 · ${combatStepLabel(step, locale)}`}
          </Badge>
          <button
            type="button"
            data-cb="locale-toggle"
            aria-label={L('Переключить язык: RU/EN', 'Switch language: RU/EN')}
            onClick={() => setLocale(locale === 'ru' ? 'en' : 'ru')}
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '6px 10px',
              borderRadius: 10,
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: 'var(--surface-2, #181d26)',
              color: 'var(--text, #f8fafc)',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {locale === 'ru' ? 'EN' : 'RU'}
          </button>
        </span>
      </div>

      {/* 25.12: верхний обзор (hero, «Мой план», пресеты, инструменты) на старте. */}
      {step === 'params' && !isFastPath && !isReadyPath && (
        <CbTopHome
          plan={plan ?? (savedPlansList[0] as CombatPlan | undefined) ?? null}
          todayIso={combatTodayIso()}
          loggedDates={(() => {
            try {
              return loadSessions()
                .filter(
                  (s: any) =>
                    Array.isArray(s?.exercises) &&
                    s.exercises.some((ex: any) => Array.isArray(ex?.sets) && ex.sets.length),
                )
                .map((s: any) => String(s?.date || '').slice(0, 10));
            } catch {
              return [];
            }
          })()}
          readinessSummary={(() => {
            try {
              const c = readCombatReadiness();
              return c ? `сон ${c.sleepHours}ч · энергия ${c.energy010}/10` : null;
            } catch {
              return null;
            }
          })()}
          originWeek={(() => {
            const hp = plan ?? (savedPlansList[0] as CombatPlan | undefined) ?? null;
            const o = readCombatSessionOrigin();
            return hp && o && o.planId === hp.id ? o.week : null;
          })()}
          originLabel={(() => {
            const hp = plan ?? (savedPlansList[0] as CombatPlan | undefined) ?? null;
            const o = readCombatSessionOrigin();
            return hp && o && o.planId === hp.id ? o.dayLabel || null : null;
          })()}
          onStartSession={(week, day) => {
            const hp = plan ?? (savedPlansList[0] as CombatPlan | undefined) ?? null;
            if (hp) startSession({ week, day, plan: hp });
          }}
          onCheckin={() => {
            buzzStep();
            setPlanPath('data');
            setWorkMode('normal');
            setCombatView('planner');
            setStep('athlete');
          }}
          onOpenWeek={(week) => {
            buzzStep();
            const hp = plan ?? (savedPlansList[0] as CombatPlan | undefined) ?? null;
            clearCombatSessionOrigin();
            if (!plan && hp) loadCombatPlanIntoEditor(hp, '📂 План открыт', week);
            else {
              setPlanPath('data');
              setWorkMode('normal');
              setFocusWeek(week);
              setStep('plan');
            }
          }}
          programCount={COMBAT_CONTENT_COUNTS.programs}
          exerciseCount={COMBAT_CONTENT_COUNTS.exercises}
          principleCount={COMBAT_CONTENT_COUNTS.principles}
          glossaryCount={COMBAT_CONTENT_COUNTS.glossary}
          onReady={() => {
            buzzStep();
            setPlanPath('ready');
          }}
          onFast={() => {
            buzzStep();
            setPlanPath('data');
            setWorkMode('fast');
            setStep('params');
          }}
          onWizard={() => {
            buzzStep();
            setPlanPath('data');
            setWorkMode('normal');
            setStep('params');
          }}
          onExercises={() => {
            buzzStep();
            setLibraryFocusId(null);
            setCombatView('exercises');
          }}
          onKnowledge={() => {
            buzzStep();
            setCombatView('knowledge');
          }}
          onProgress={() => {
            buzzStep();
            setCombatView('progress');
          }}
          onOpenPlan={() => {
            buzzStep();
            setPlanPath('data');
            setWorkMode('normal');
            if (plan) {
              const prog = combatPlanProgress(plan, localIsoDate());
              setFocusWeek(prog.status === 'active' ? prog.currentWeek : null);
              setStep('plan');
            } else if (savedPlansList[0]) loadCombatPlanIntoEditor(savedPlansList[0] as CombatPlan);
            else setStep('plan');
          }}
          onApplyPreset={(p) => void applyStartPreset(p)}
          busyPresetId={presetBusyId}
        />
      )}

      {/* Быстрый доступ к библиотеке/методике на остальных шагах (кроме Быстрого). */}
      {!isFastPath && (isReadyPath || step !== 'params') && (
        <div className="cb-top-tools" data-cb="top-tools" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            data-cb="top-exercises"
            onClick={() => {
              buzzStep();
              setLibraryFocusId(null);
              setCombatView('exercises');
            }}
            style={{ ...BTN_GHOST, flex: '1 1 140px', minHeight: 44, padding: '9px 12px', fontSize: 12 }}
          >
            🏋 Упражнения · {COMBAT_CONTENT_COUNTS.exercises}
          </button>
          <button
            type="button"
            data-cb="top-knowledge"
            onClick={() => {
              buzzStep();
              setCombatView('knowledge');
            }}
            style={{ ...BTN_GHOST, flex: '1 1 140px', minHeight: 44, padding: '9px 12px', fontSize: 12 }}
          >
            📘 Методика и источники
          </button>
          <button
            type="button"
            data-cb="top-progress"
            onClick={() => {
              buzzStep();
              setCombatView('progress');
            }}
            style={{ ...BTN_GHOST, flex: '1 1 140px', minHeight: 44, padding: '9px 12px', fontSize: 12 }}
          >
            📈 {L('Прогресс', 'Progress')}
          </button>
        </div>
      )}

      {/* Два пути планировщика + режим мастера: только UI-состояние (не CombatInput). */}
      <div className="cb-path-mode" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          className="cb-path-switch"
          role="group"
          aria-label="Путь планирования"
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
        >
          <button
            type="button"
            data-cb="path-ready"
            aria-pressed={planPath === 'ready'}
            onClick={() => {
              buzzStep();
              setPlanPath('ready');
            }}
            className="cb-path-btn cb-path-ready"
            style={{
              ...(planPath === 'ready' ? BTN_PRIMARY : BTN),
              minHeight: 44,
              minWidth: 44,
              flex: '1 1 150px',
              padding: '12px 14px',
              fontSize: 13,
              borderRadius: 'var(--ath-radius-sm, 10px)',
            }}
          >
            {L('📚 Готовые программы', '📚 Ready programs')}
          </button>
          <button
            type="button"
            data-cb="path-data"
            aria-pressed={planPath === 'data'}
            onClick={() => {
              buzzStep();
              setPlanPath('data');
            }}
            className="cb-path-btn cb-path-data"
            style={{
              ...(planPath === 'data' ? BTN_PRIMARY : BTN),
              minHeight: 44,
              minWidth: 44,
              flex: '1 1 150px',
              padding: '12px 14px',
              fontSize: 13,
              borderRadius: 'var(--ath-radius-sm, 10px)',
            }}
          >
            {L('⚙ Генерация по данным', '⚙ Data-driven')}
          </button>
        </div>
        <div
          className="cb-mode-switch"
          role="group"
          aria-label="Режим мастера"
          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
        >
          <ChipToggle
            active={workMode === 'fast'}
            onClick={() => {
              buzzStep();
              setWorkMode('fast');
            }}
          >
            {L('⚡ Быстрый', '⚡ Quick')}
          </ChipToggle>
          <ChipToggle
            active={workMode === 'normal'}
            onClick={() => {
              buzzStep();
              setWorkMode('normal');
            }}
          >
            {L('Обычный', 'Normal')}
          </ChipToggle>
          <ChipToggle
            active={workMode === 'pro'}
            onClick={() => {
              buzzStep();
              setWorkMode('pro');
            }}
          >
            {L('Про', 'Pro')}
          </ChipToggle>
        </div>
      </div>
      {showStepNav && renderStepNav()}

      {/* Статусная строка режима — без отдельной карточки: карточки начинаются
          с шагов, как в ББ-авто (единый плотный каркас планировщиков). */}
      <div className="cb-hero" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="cb-status" style={{ ...ROW, justifyContent: 'space-between', gap: 8 }}>
          <div style={ROW}>
            {plan && (
              <Badge color="var(--text, #f8fafc)" bg="rgba(167,139,250,0.16)" border="rgba(167,139,250,0.30)" icon="📋">
                План {plan.weeks} нед · {COMBAT_PATTERNS.find((pt) => pt.id === plan.patternId)?.name || plan.patternId}
              </Badge>
            )}
            {outsideMetrics && (
              <Badge
                color="var(--accent-purple, #a78bfa)"
                bg="rgba(167,139,250,0.10)"
                border="rgba(167,139,250,0.18)"
                icon="🥋"
              >
                Вне зала ×{outsideMetrics.volumeMultiplier}
              </Badge>
            )}
            {acwr && (
              <Badge
                color={
                  acwr.zone === 'dangerous'
                    ? 'var(--danger, #ff4757)'
                    : acwr.zone === 'caution'
                      ? 'var(--warning, #ffa502)'
                      : 'var(--accent-purple, #a78bfa)'
                }
                bg={
                  acwr.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.14)'
                    : acwr.zone === 'caution'
                      ? 'rgba(245,158,11,0.12)'
                      : 'rgba(167,139,250,0.12)'
                }
                border={
                  acwr.zone === 'dangerous'
                    ? 'rgba(239,68,68,0.28)'
                    : acwr.zone === 'caution'
                      ? 'rgba(245,158,11,0.24)'
                      : 'rgba(167,139,250,0.22)'
                }
              >
                ACWR {acwr.ratio} · {ruLabel(ZONE_RU, acwr.zone)}
              </Badge>
            )}
            {mevCalibration && Object.keys(mevCalibration).length > 0 && (
              <span
                data-cb="mev-active"
                style={{ ...ROW, gap: 6, fontSize: 11, color: 'var(--accent-purple, #a78bfa)', fontWeight: 700 }}
              >
                📐 MEV-калибровка: {Object.keys(mevCalibration).length} групп
                <button
                  type="button"
                  onClick={() => {
                    try {
                      clearCombatMevCalibration();
                    } catch {}
                    setMevCalibration(null);
                    doMsg('📐 MEV-калибровка сброшена');
                  }}
                  style={{ ...BTN_SMALL, minHeight: 44, minWidth: 44, padding: '6px 10px', fontSize: 11 }}
                >
                  Сбросить
                </button>
              </span>
            )}
          </div>
          {msg && (
            <span
              className="cb-msg"
              role="status"
              aria-live="polite"
              style={{
                ...PLANNER_FLASH,
                marginBottom: 0,
                color: ACCENT,
                background: 'rgba(167,139,250,0.10)',
                border: '1px solid rgba(167,139,250,0.24)',
              }}
            >
              {msg}
            </span>
          )}
        </div>
      </div>

      {isReadyPath && (
        <CbReadyLibrary
          context={readyContext}
          onApply={applyReadyProgram}
          onBuildPlan={buildReadyProgram}
          onToast={doMsg}
        />
      )}

      {isFastPath && step !== 'plan' && (
        <div
          className="cb-pane cb-fast-start"
          data-cb="fast-start"
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <SectionCard
            icon="⚡"
            title="Быстрый старт"
            subtitle="Только ключевые параметры — план собирается одним нажатием. Остальные настройки — в режимах «Обычный» и «Про»."
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
              <CombatPopupSelect
                label="Дисциплина"
                value={discipline}
                onChange={(v) => {
                  const d = v as any;
                  setDiscipline(d);
                  if (!styleVariantsForDiscipline(d).some((x) => x.id === styleVariant)) setStyleVariant(undefined);
                }}
                options={[
                  { id: 'boxing', label: '🥊 Бокс', desc: 'шея / кор / ротация' },
                  { id: 'mma', label: '🥋 ММА', desc: 'шея / хват / тяга' },
                  { id: 'wrestling', label: '🤼 Борьба', desc: 'шея / хват ×1.3' },
                  { id: 'kickboxing', label: '🦵 Кикбоксинг', desc: 'ноги / ротация' },
                  { id: 'general', label: '🏋️ Общая', desc: 'баланс' },
                ]}
              />
              <CombatPopupSelect
                label="Цель зала"
                value={goal}
                onChange={(v) => setGoal(v as any)}
                options={[
                  { id: 'power', label: '⚡ Взрывная сила', desc: 'пик мощности, RIR 2-3' },
                  { id: 'endurance', label: '🔥 Выносливость', desc: 'RIR 3-4, объём' },
                  { id: 'maintenance', label: '🛡️ Поддержание', desc: 'RIR 4, минимум' },
                  { id: 'camp', label: '🏕️ Кэмп к бою', desc: 'спец. подготовка' },
                  { id: 'weight_cut', label: '⚖️ Весогонка', desc: 'ISSN, дефицит' },
                ]}
              />
              <CombatPopupSelect
                label="Уровень"
                value={level}
                onChange={(v) => changeLevel(v as any)}
                options={[
                  { id: 'beginner', label: 'Новичок', desc: 'RIR 3-4, техника' },
                  { id: 'intermediate', label: 'Средний', desc: 'RIR 2-3' },
                  { id: 'advanced', label: 'Продвинутый', desc: 'RIR 1-2, taper' },
                  { id: 'enhanced', label: '💊 На курсе', desc: '+объём, PED' },
                ]}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
              <Field label="Дней/нед" hint={`${days}× — зал`}>
                <div role="group" aria-label="Дней в неделю" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {[2, 3, 4].map((n) => (
                    <ChipToggle key={n} active={days === n} onClick={() => changeDays(n)}>
                      {n}×
                    </ChipToggle>
                  ))}
                </div>
              </Field>
              <div style={{ maxWidth: 220 }}>
                <CombatPopupNumber
                  label="Недель"
                  value={weeks}
                  min={2}
                  max={12}
                  suffix="нед"
                  onChange={(v) => setWeeks(Math.max(2, Math.min(12, Math.round(v))))}
                />
              </div>
            </div>
            <button
              type="button"
              className="cb-build cb-fast-build"
              onClick={() => void build()}
              style={{
                ...BTN_PRIMARY,
                width: '100%',
                minHeight: 44,
                minWidth: 44,
                padding: '14px 16px',
                fontSize: 13,
                borderRadius: 'var(--ath-radius, 14px)',
              }}
            >
              ⚡ Собрать план за 1 клик
            </button>
            <button
              type="button"
              className="cb-fast-allsteps"
              onClick={() => setWorkMode('normal')}
              style={{ ...BTN_GHOST, width: '100%', minHeight: 44, minWidth: 44 }}
            >
              Все шаги
            </button>
          </SectionCard>
        </div>
      )}

      {isFastPath && step === 'plan' && (
        <div className="cb-fast-planbar" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => go('params')}
            style={{ ...T_BTN_GHOST, flex: 1, minHeight: 44, minWidth: 44 }}
          >
            ← Параметры
          </button>
          <button
            type="button"
            onClick={() => setWorkMode('normal')}
            style={{ ...T_BTN_GHOST, flex: 1, minHeight: 44, minWidth: 44 }}
          >
            Все шаги
          </button>
        </div>
      )}

      {step === 'params' && !isReadyPath && !isFastPath && (
        <div className="cb-pane" data-pane="params" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {workMode === 'pro' && (
            <div
              className="cb-pro-details"
              data-cb="pro-details"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '12px 14px',
                borderRadius: 'var(--ath-radius, 14px)',
                background: 'var(--surface-2, #181d26)',
                border: '1px solid rgba(167,139,250,0.26)',
                fontSize: 11,
                color: 'var(--text, #f8fafc)',
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                ⚙ PRO-детали параметров
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                {proRows.map((r) => (
                  <div
                    key={r.label}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                      padding: '4px 0',
                      borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    <span style={{ fontWeight: 700, color: 'var(--accent-purple, #a78bfa)' }}>{r.label}</span>
                    <span style={{ fontWeight: 700, color: 'var(--text, #f8fafc)' }}>{r.value}</span>
                    <span style={{ flex: '1 1 100%', color: 'var(--text, #f8fafc)', opacity: 0.86 }}>{r.effect}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 10.5, lineHeight: 1.45, color: 'var(--text, #f8fafc)', opacity: 0.9 }}>
                Доступны все 7 шагов и сырые входы — блок «Про» лишь показывает сводку продвинутых параметров и их
                эффект; сами параметры редактируются в шагах 1–3.
              </div>
            </div>
          )}
          {workMode === 'pro' && (
            <CbSec title="⚙ Объём, прогрессия и разгрузка" defaultOpen summary="Планировочные пресеты">
              <CbVolumeAdvancedCard
                volumeGoal={volumeGoal}
                setVolumeGoal={setVolumeGoal}
                volumeRamp={volumeRamp}
                setVolumeRamp={setVolumeRamp}
                volumeWave={volumeWave}
                setVolumeWave={setVolumeWave}
                maxSessionMinutes={maxSessionMinutes}
                setMaxSessionMinutes={setMaxSessionMinutes}
                progressionStrategy={progressionStrategy}
                setProgressionStrategy={setProgressionStrategy}
                deloadType={deloadType}
                setDeloadType={setDeloadType}
                level={level}
                calibration={mevCalibration}
                onChangeCalibration={setMevCalibration}
              />
            </CbSec>
          )}
          <CbSec
            title="🎯 Дисциплина и цель"
            defaultOpen
            summary={`${DISC_RU[discipline] || discipline} · ${GOAL_RU[goal] || goal} · ${weeks}нед`}
          >
            <SectionCard icon="🎯" title="Дисциплина и цель" subtitle="Подбирает акценты: шея/хват/ротация">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <CombatPopupSelect
                  label="Дисциплина"
                  value={discipline}
                  onChange={(v) => {
                    const d = v as any;
                    setDiscipline(d);
                    if (!styleVariantsForDiscipline(d).some((x) => x.id === styleVariant)) setStyleVariant(undefined);
                  }}
                  options={[
                    { id: 'boxing', label: '🥊 Бокс', desc: 'шея / кор / ротация' },
                    { id: 'mma', label: '🥋 ММА', desc: 'шея / хват / тяга' },
                    { id: 'wrestling', label: '🤼 Борьба', desc: 'шея / хват ×1.3' },
                    { id: 'kickboxing', label: '🦵 Кикбоксинг', desc: 'ноги / ротация' },
                    { id: 'general', label: '🏋️ Общая', desc: 'баланс' },
                  ]}
                />
                <CombatPopupSelect
                  label="Цель зала"
                  value={goal}
                  onChange={(v) => setGoal(v as any)}
                  options={[
                    { id: 'power', label: '⚡ Взрывная сила', desc: 'пик мощности, RIR 2-3' },
                    { id: 'endurance', label: '🔥 Выносливость', desc: 'RIR 3-4, объём' },
                    { id: 'maintenance', label: '🛡️ Поддержание', desc: 'RIR 4, минимум' },
                    { id: 'camp', label: '🏕️ Кэмп к бою', desc: 'спец. подготовка' },
                    { id: 'weight_cut', label: '⚖️ Весогонка', desc: 'ISSN, дефицит' },
                  ]}
                />
              </div>
              {styleVariantsForDiscipline(discipline).length > 0 && (
                <Field label="Вариант стиля" hint="Планировочный акцент правил дисциплины; не медицинская норма">
                  <div role="group" aria-label="Вариант стиля" style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                    {styleVariantsForDiscipline(discipline).map((v) => (
                      <ChipToggle
                        key={v.id}
                        active={styleVariant === v.id}
                        onClick={() => setStyleVariant(styleVariant === v.id ? undefined : v.id)}
                      >
                        {v.short}
                      </ChipToggle>
                    ))}
                  </div>
                </Field>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <CombatPopupSelect
                  label="Уровень"
                  value={level}
                  onChange={(v) => changeLevel(v as any)}
                  options={[
                    { id: 'beginner', label: 'Новичок', desc: 'RIR 3-4, техника' },
                    { id: 'intermediate', label: 'Средний', desc: 'RIR 2-3' },
                    { id: 'advanced', label: 'Продвинутый', desc: 'RIR 1-2, taper' },
                    { id: 'enhanced', label: '💊 На курсе', desc: '+объём, PED' },
                  ]}
                />
                <Field label={`Недель`} hint={`${weeks} нед — ATR блок`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <input
                      type="range"
                      min={2}
                      max={12}
                      value={weeks}
                      onChange={(e) => setWeeks(Number(e.target.value))}
                      style={{ flex: 1, minWidth: 0, width: '100%' }}
                    />
                    <Highlight color="var(--accent-purple, #a78bfa)">{weeks}</Highlight>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10,
                      color: 'var(--text, #f8fafc)',
                      marginTop: 2,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span>2</span>
                    <span>12</span>
                  </div>
                </Field>
                <Field label={`Дней/нед`} hint={`${days}× — зал`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <input
                      type="range"
                      min={2}
                      max={4}
                      value={days}
                      onChange={(e) => changeDays(Number(e.target.value))}
                      style={{ flex: 1, minWidth: 0, width: '100%' }}
                    />
                    <Highlight color="var(--accent-purple, #a78bfa)">{days}×</Highlight>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10,
                      color: 'var(--text, #f8fafc)',
                      marginTop: 2,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span>2</span>
                    <span>4</span>
                  </div>
                </Field>
                <div
                  style={{
                    gridColumn: '1 / -1',
                    height: 0.5,
                    background: 'var(--border-subtle, rgba(255,255,255,0.08))',
                    margin: '4px 0',
                  }}
                />
                <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
                    Акценты: <Highlight>шея</Highlight> · <Highlight>хват</Highlight> · <Highlight>ротация</Highlight> ·{' '}
                    <Highlight>кор</Highlight>
                  </span>
                </div>
              </div>
            </SectionCard>
          </CbSec>

          <CbSec title="📊 Периодизация и кондиция" summary={paramsSummary}>
            <SectionCard icon="📊" title="Периодизация и кондиция" accent>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <CombatPopupSelect
                  label="Модель"
                  value={periodizationModel}
                  onChange={(v) => setPeriodizationModel(v as any)}
                  options={[
                    {
                      id: 'atr_10',
                      label: 'ATR 5/3/2 — 10 нед',
                      desc: 'Issurin: 50% Accum 6-10/RIR2-3 → 30% Trans → 20% Real',
                    },
                    { id: 'linear_12', label: 'Linear 12', desc: 'линейный прогресс объёма' },
                    { id: 'conjugate', label: 'Conjugate', desc: 'short-notice, волна' },
                  ]}
                />
                <CombatPopupSelect
                  label="Кондиция"
                  value={conditioningMode}
                  onChange={(v) => setConditioningMode(v as any)}
                  options={[
                    { id: 'auto', label: 'Авто', desc: 'alactic+lactic+aerobic' },
                    { id: 'off', label: 'Выкл', desc: 'только зал' },
                    { id: 'aerobic', label: 'Aerobic Zone2', desc: '40′ low' },
                    { id: 'alactic', label: 'Алактатная 8×10с', desc: 'фосфаген: спринты/броски, полный отдых' },
                    { id: 'lactic', label: 'Лактатная 5×3′', desc: 'гликолиз: интервалы 3 мин, отдых 1:1' },
                  ]}
                />
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    background: 'rgba(167,139,250,0.08)',
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid rgba(167,139,250,0.14)',
                  }}
                >
                  <Highlight color="var(--accent-purple, #a78bfa)">50% Accum</Highlight> 6-10/RIR2-3 →{' '}
                  <Highlight>30% Trans</Highlight> 3-6/RIR1-2 → <Highlight>20% Real</Highlight> RIR4
                </span>
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    background: 'rgba(59,130,246,0.06)',
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid rgba(59,130,246,0.14)',
                  }}
                >
                  <Highlight color="var(--info, #1e90ff)">Alactic 8×10с</Highlight> ·{' '}
                  <Highlight color="var(--info, #1e90ff)">Lactic 5×3мин</Highlight> ·{' '}
                  <Highlight color="var(--info, #1e90ff)">Aerobic 40′</Highlight>
                </span>
              </div>
            </SectionCard>
          </CbSec>

          <CbSec
            title="🧠 Методика и интенсивность"
            summary={`${METHOD_RU[methodology ?? ''] || methodology} · ${DUP_RU[dupMode ?? ''] || dupMode}`}
          >
            <SectionCard icon="🧠" title="Методика и интенсивность" subtitle="Подсвечены зоны RIR/веса">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <CombatPopupSelect
                  label="Порядок"
                  value={methodology}
                  onChange={(v) => setMethodology(v as any)}
                  options={[
                    { id: 'compound_first', label: 'База первой', desc: 'классика RIR 2-3' },
                    { id: 'pre_exhaust', label: 'Предутомление', desc: 'изоляция → база' },
                    { id: 'post_exhaust', label: 'Постутомление', desc: 'база → изоляция' },
                  ]}
                />
                <CombatPopupSelect
                  label="DUP-волны"
                  value={dupMode}
                  onChange={(v) => setDupMode(v as any)}
                  options={[
                    { id: 'off', label: 'Выкл', desc: 'одна зона' },
                    { id: 'power_endurance', label: 'Сила / выносливость', desc: 'контраст' },
                    { id: 'heavy_light', label: 'Тяж / лёг', desc: 'волна объёма' },
                    { id: 'conjugate', label: 'Сопряжённая', desc: 'макс/динам/повтор' },
                  ]}
                />
              </div>
              <CombatPopupSelect
                label="Техника"
                value={intensityTech}
                onChange={(v) => setIntensityTech(v as any)}
                options={[
                  { id: 'none', label: 'Нет', desc: 'чистые сеты' },
                  { id: 'rest_pause', label: 'Rest-pause', desc: 'аксессуары' },
                  { id: 'myo_reps', label: 'Myo-reps', desc: 'хват' },
                  { id: 'cluster', label: 'Cluster 3×3 / 20с', desc: 'база' },
                  { id: 'contrast', label: 'Contrast тяж+плио', desc: 'power' },
                ]}
              />
            </SectionCard>
          </CbSec>

          <CbSec title="⚡ Пресеты" summary="Оборудование · плиты · методики">
            <CbPresetsCard
              onApplyEquipment={applyEquipmentPreset}
              onApplyPlate={applyPlatePreset}
              onApplyMethod={applyMethodPresetPatch}
            />
          </CbSec>

          {renderNavRow(null, 'athlete')}
        </div>
      )}

      {step === 'athlete' && !isReadyPath && !isFastPath && (
        <div className="cb-pane" data-pane="athlete" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <CbSec title="👤 Антропометрия" defaultOpen summary={athleteSummary}>
            <SectionCard icon="👤" title="Антропометрия" subtitle="Вес и возраст — КБЖУ и фолбэк рабочего веса">
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap',
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  fontSize: 11,
                  color: 'var(--text, #f8fafc)',
                }}
              >
                Профиль:{' '}
                <Highlight color="var(--accent-purple, #a78bfa)">{sex === 'male' ? 'Мужской' : 'Женский'}</Highlight> ·{' '}
                <Highlight>{bodyweight > 30 ? `${bodyweight}кг` : 'кг'}</Highlight> · <Highlight>{age} лет</Highlight>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px,1fr))', gap: 10 }}>
                <CombatPopupSelect
                  label="Пол"
                  value={sex}
                  onChange={(v) => setSex(v as any)}
                  options={[
                    { id: 'male', label: 'Мужской' },
                    { id: 'female', label: 'Женский' },
                  ]}
                />
                <CombatPopupNumber
                  label="Вес тела"
                  value={bodyweight}
                  placeholder="кг"
                  min={40}
                  max={140}
                  suffix="кг"
                  onChange={(v) => setBodyweight(v)}
                />
                <CombatPopupNumber label="Возраст" value={age} min={14} max={65} onChange={(v) => setAge(v)} />
                <CombatPopupNumber
                  label="Сотрясения за 12 мес"
                  value={concussionHistory}
                  min={0}
                  max={9}
                  onChange={(v) => setConcussionHistory(v)}
                />
              </div>
              {bodyweight <= 30 && (
                <div data-cb="bodyweight-hint">
                  <InfoBanner tone="warn">Укажите вес — без него КБЖУ/LEA не считаются</InfoBanner>
                </div>
              )}
              {age <= 15 && (
                <InfoBanner tone="warn">
                  Подросток 14–15: только изометрия шеи (мост/динамика/плио/сани убраны), hard spar запрещён,
                  весогонка-манипуляции запрещены — только gradual под врачом
                </InfoBanner>
              )}
              {concussionHistory >= 2 && (
                <InfoBanner tone="warn">
                  ⛔ Сотрясения ×{concussionHistory} за 12 мес — сборка заблокирована до врача (return-протокол: покой →
                  аэробка → тех-работа → спарринг)
                </InfoBanner>
              )}
              {concussionHistory === 1 && (
                <InfoBanner tone="warn">
                  1 сотрясение за 12 мес — лимиты: hard spar ≤1×, шея ≥L2, flex/ext ≤0.74
                </InfoBanner>
              )}
              {(() => {
                // №1: живой скринер red-flags (мёртвый в проде — только тесты). Консолидирует teen/concussion/сгонку.
                try {
                  const scr = screenCombatRedFlags({
                    age,
                    concussionHistory,
                    weightCutKg: weightCut,
                    bodyweightKg: bodyweight,
                    manipulation:
                      waterMode === 'load_cut' ||
                      sodiumMode === 'moderate_cut' ||
                      carbMode === 'deplete_reload' ||
                      heatSessions,
                  });
                  if (!scr.flags.length) return null;
                  return (
                    <div
                      className="cb-redflags"
                      style={{
                        fontSize: 11,
                        color: 'var(--text, #f8fafc)',
                        background: scr.blocked ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.08)',
                        padding: '8px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: scr.blocked ? '0.5px solid rgba(239,68,68,0.24)' : '0.5px solid rgba(245,158,11,0.18)',
                      }}
                    >
                      {scr.text}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
              <Field
                label="Интенсивность курса (PED)"
                hint={
                  pedPhase === 'pct' || pedPhase === 'off'
                    ? 'фаза ПКТ/вне курса — интенсивность курса не применяется'
                    : 'учитывается в PED-надбавке объёма; авто — без надбавки интенсивности'
                }
              >
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['auto', 'Авто'],
                      ['mild', 'Лёгкая'],
                      ['moderate', 'Средняя'],
                      ['heavy', 'Тяжёлая'],
                    ] as const
                  ).map(([id, label]) => (
                    <ChipToggle
                      key={id}
                      active={courseIntensity === id}
                      disabled={pedPhase === 'pct' || pedPhase === 'off'}
                      onClick={() => setCourseIntensity(id as any)}
                    >
                      {label}
                    </ChipToggle>
                  ))}
                </div>
              </Field>
              <CbPedContextCard />
              <CbPedPicker
                classes={pedClasses}
                doses={pedDoses}
                phase={pedPhase}
                age={age}
                sex={sex}
                onChangeClasses={handlePedClasses}
                onChangeDose={handlePedDose}
                onChangePhase={setPedPhase}
                onClear={handlePedClear}
              />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <CombatPopupNumber
                  label="Экстензия шеи"
                  value={neckExtensionKg}
                  min={0}
                  max={120}
                  suffix="кг"
                  onChange={(v) => setNeckExtensionKg(v)}
                />
                <CombatPopupNumber
                  label="Шея flex/ext"
                  value={neckFlexExtRatio}
                  min={0}
                  max={2}
                  step={0.01}
                  onChange={(v) => setNeckFlexExtRatio(v)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <CombatPopupSelect
                  label="Уровень шеи (диагностика)"
                  value={neckLevelOverride ? String(neckLevelOverride) : ''}
                  onChange={(v) => setNeckLevelOverride(v ? Number(v) : 0)}
                  options={[
                    { id: '', label: 'Авто по уровню', desc: 'как раньше' },
                    { id: '1', label: 'L1 изометрия', desc: 'база 4 плоскости' },
                    { id: '2', label: 'L2 динамика', desc: '12–20 повт' },
                    { id: '3', label: 'L3 Iron Neck', desc: 'эксцентрика 3с' },
                    { id: '4', label: 'L4 мост', desc: 'только продвинутые' },
                  ]}
                />
                <CombatPopupSelect
                  label="Слабая сторона"
                  value={weakSide || ''}
                  onChange={(v) => setWeakSide((v as any) || '')}
                  options={[
                    { id: '', label: 'Нет', desc: 'симметрия' },
                    { id: 'left', label: 'Левая слабее', desc: 'добивка слева' },
                    { id: 'right', label: 'Правая слабее', desc: 'добивка справа' },
                  ]}
                />
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text, #f8fafc)' }}>
                Cutoff экстензии 3.71 N/кг
                {bodyweight > 30
                  ? ` (≈${(bodyweight * 0.378).toFixed(1)}кг при ${bodyweight}кг)`
                  : ' (укажите вес для пересчёта в кг)'}{' '}
                · flex/ext &gt;0.74 — риск ×3 (подростки регби 2024) · шея — модифицируемый фактор, не гарантия (JOSPT)
              </div>
              <CbSwitch
                checked={travelMode === 'hotel'}
                onChange={(v) => setTravelMode(v ? 'hotel' : 'off')}
                label="✈️ Отель / дорога"
                desc="только свой вес, объём ×0.9, верх ограничен"
              />
              <CbTravelWeeks weeks={weeks} value={travelWeeks} onChange={setTravelWeeks} />
              {sex === 'female' && (
                <CbSwitch
                  checked={lutealPhase}
                  onChange={setLutealPhase}
                  label="🌙 Лютеиновая фаза"
                  desc="задержка воды +0.5–1кг — анализ по среднему 7д"
                />
              )}
              {acwr && (
                <InfoBanner tone={acwr.zone === 'dangerous' ? 'warn' : acwr.zone === 'caution' ? 'warn' : 'ok'}>
                  ACWR {acwr.ratio} · {ruLabel(ZONE_RU, acwr.zone)}{' '}
                  {acwr.zone === 'dangerous'
                    ? '— объём ×0.60, RIR+2'
                    : acwr.zone === 'caution'
                      ? '— ×0.85, RIR+1'
                      : acwr.zone === 'undertrained'
                        ? '— добавить объём'
                        : '— оптимум'}{' '}
                  · {(acwr as any).method === 'ewma_uncoupled' ? 'EWMA-uncoupled' : 'RA (мало данных)'} · дневник sRPE
                  28д
                </InfoBanner>
              )}
              {hrvLine && (
                <InfoBanner tone={hrvLine.includes('dangerous') ? 'warn' : hrvLine.includes('caution') ? 'warn' : 'ok'}>
                  {hrvLine}
                </InfoBanner>
              )}
            </SectionCard>
          </CbSec>

          <CombatReadinessCard />

          <CbSec title="🏋️ Рабочие максимумы" summary={`${Object.values(workMax).filter((v) => v > 0).length} групп`}>
            <SectionCard icon="🏋️" title="Рабочие максимумы" subtitle="Группы → BW×коэфф. если пусто. Точные — ниже">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                {(['bench', 'squat', 'deadlift', 'chest', 'back', 'shoulders', 'quads'] as const).map((k) => (
                  <Field key={k} label={WM_LABEL_RU[k] || k}>
                    <input
                      type="number"
                      value={(workMax as any)[k] || ''}
                      onChange={(e) => setWorkMax((s) => ({ ...s, [k]: Number(e.target.value) || 0 }))}
                      style={INPUT}
                      placeholder="кг"
                    />
                  </Field>
                ))}
              </div>
              <button
                onClick={() => setShowExactWM((v) => !v)}
                style={{
                  ...BTN,
                  background: showExactWM ? 'rgba(167,139,250,0.14)' : 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  border: `1px solid ${showExactWM ? 'rgba(167,139,250,0.28)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                  color: showExactWM ? 'var(--accent-purple, #a78bfa)' : 'var(--text, #f8fafc)',
                  fontSize: 11,
                }}
              >
                {showExactWM ? '▲ Скрыть точные веса' : '▼ Точные веса по упражнениям'}
              </button>
              {showExactWM &&
                (() => {
                  const WM_GROUPS: Record<string, { label: string; ids: string[] }> = {
                    push: { label: 'Жим / плечи', ids: ['bench_bar', 'ohp', 'push_press', 'landmine_press'] },
                    pull: {
                      label: 'Тяги',
                      ids: [
                        'row_bar',
                        'pullup',
                        'fat_bar_row',
                        'single_arm_row',
                        'high_pull',
                        'towel_pullup',
                        'rope_climb',
                      ],
                    },
                    legs: {
                      label: 'Ноги',
                      ids: [
                        'squat',
                        'front_squat',
                        'rdl',
                        'trap_bar_dead',
                        'zercher_squat',
                        'bulgarian_split_heavy',
                        'single_leg_rdl_combat',
                        'cossack_squat',
                        'step_up',
                        'hip_thrust',
                      ],
                    },
                    neck: {
                      label: 'Шея',
                      ids: ['neck_harness_ext', 'neck_flexion', 'neck_lateral_flex', 'neck_rotation'],
                    },
                    grip: { label: 'Хват', ids: ['plate_pinch', 'farmer_carry', 'wrist_roller', 'wrist_flexion'] },
                    core: {
                      label: 'Кор / ротация',
                      ids: [
                        'deadbug',
                        'ab_wheel',
                        'copenhagen_plank',
                        'landmine_rotation',
                        'pallof_rotation_press',
                        'sled_push',
                        'sled_pull',
                        'band_external_rotation',
                      ],
                    },
                  };
                  return (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        padding: 12,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        maxHeight: 340,
                        overflowY: 'auto',
                      }}
                    >
                      {Object.entries(WM_GROUPS).map(([key, grp]) => (
                        <div key={key}>
                          <div
                            style={{
                              fontSize: 11,
                              color: 'var(--accent-purple, #a78bfa)',
                              fontWeight: 800,
                              marginBottom: 6,
                              letterSpacing: 0.5,
                              textTransform: 'uppercase',
                            }}
                          >
                            {grp.label} · {grp.ids.length}
                          </div>
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
                              gap: 6,
                            }}
                          >
                            {grp.ids.map((id) => (
                              <label
                                key={id}
                                style={{
                                  color: 'var(--text, #f8fafc)',
                                  fontSize: 11,
                                  fontWeight: 700,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 4,
                                }}
                              >
                                {cbExerciseName(id)}
                                <input
                                  type="number"
                                  value={workMaxByExercise[id] || ''}
                                  onChange={(e) => {
                                    const v = Number(e.target.value) || 0;
                                    setWorkMaxByExercise((s) => {
                                      const n = { ...s };
                                      if (v > 0) n[id] = v;
                                      else delete n[id];
                                      return n;
                                    });
                                  }}
                                  style={{ ...INPUT, padding: '10px 8px', fontSize: 13 }}
                                  placeholder="кг"
                                  aria-label={cbExerciseName(id)}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              <Divider />
              <Field
                label="🧪 Тестовая неделя"
                hint="Раз в N недель — короткая сессия синглов RIR1; вес вписывает атлет, движок не выдумывает"
              >
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {[0, 4, 6, 8, 12].map((n) => (
                    <ChipToggle
                      key={n}
                      active={testWeekEvery === n}
                      onClick={() => {
                        setTestWeekEvery(n);
                        void build({ testWeekEvery: n }).catch(() => {});
                      }}
                    >
                      {n === 0 ? 'Выкл' : `${n} нед`}
                    </ChipToggle>
                  ))}
                </div>
              </Field>
              {hasTestWeek ? (
                <div
                  style={{
                    ...HINT_SM,
                    padding: '10px 12px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'rgba(167,139,250,0.08)',
                    border: '1px solid rgba(167,139,250,0.22)',
                  }}
                >
                  {testSuggestion.pending.length ? (
                    <div>
                      Впишите фактический вес в тестовой сессии:{' '}
                      <b>{testSuggestion.pending.map((id) => cbExerciseName(id)).join(', ')}</b>
                    </div>
                  ) : null}
                  {journal1rm.length ? (
                    <div style={{ marginTop: 6, opacity: 0.9 }}>
                      <b>Журнал 1ПМ:</b>{' '}
                      {journal1rm
                        .map((e) => `${cbExerciseName(e.exerciseId)} ${e.weightKg}кг×${e.reps} (${e.date})`)
                        .join(' · ')}
                    </div>
                  ) : null}
                  {Object.keys(testSuggestion.patch).length ? (
                    <button
                      onClick={applyTestSuggestion}
                      style={{ ...BTN_SMALL, minHeight: 44, marginTop: 8, width: '100%' }}
                    >
                      🧪 Взять из теста: {Object.keys(testSuggestion.patch).length} упр. → рабочие максимумы
                    </button>
                  ) : null}
                </div>
              ) : null}
            </SectionCard>
          </CbSec>

          <CbSec
            title="🛡️ Оборудование и ограничения"
            summary={`${equipment.length ? equipment.length + ' снар.' : 'всё'}${injuries.length ? ` · ${injuries.length} тр.` : ''}`}
          >
            <SectionCard icon="🛡️" title="Оборудование и ограничения">
              <Field label="Доступное оборудование">
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {(['barbell', 'dumbbell', 'machine', 'cable', 'sled', 'kettlebell', 'band', 'other'] as const).map(
                    (eq) => (
                      <ChipToggle
                        key={eq}
                        active={equipment.includes(eq)}
                        onClick={() => setEquipment((s) => (s.includes(eq) ? s.filter((x) => x !== eq) : [...s, eq]))}
                      >
                        {(EQUIP_RU as any)[eq] || eq}
                      </ChipToggle>
                    ),
                  )}
                </div>
                <div style={HINT_SM}>Пусто — доступно всё. Выбор фильтрует пул упражнений.</div>
              </Field>
              <CbGymInventory value={gymInventory} onChange={setGymInventory} />
              <Divider />
              <Field label="Травмы — щадящий режим" hint="Снижает вес ×0.6 и повышает RIR, фильтрует опасные движения">
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    value={injInput}
                    onChange={(e) => setInjInput(e.target.value)}
                    placeholder="напр.: шея, колено, плечо, кисть"
                    style={{ ...INPUT, flex: 1, minWidth: 180 }}
                  />
                  <button
                    onClick={() => {
                      const parts = injInput
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      setInjuries(
                        parts.map(
                          (p) =>
                            ({
                              location: p,
                              type: injExclude ? 'exclude' : 'joint',
                              exclude: injExclude,
                              mode: injExclude ? 'exclude' : 'graded',
                              severity: injExclude ? 'high' : 'medium',
                            }) as any,
                        ),
                      );
                      setMsg(
                        parts.length
                          ? (injExclude ? '⛔ Исключены: ' : '⚡ Щадящий: ') + parts.join(', ')
                          : 'Список очищен',
                      );
                      setTimeout(() => setMsg(''), 2000);
                    }}
                    style={BTN_SMALL}
                  >
                    Применить
                  </button>
                </div>
                <CbSwitch
                  checked={injExclude}
                  onChange={setInjExclude}
                  label="⛔ Исключить"
                  desc="Выкл — щадящий режим: вес ×0.6–0.7, RIR+1"
                  tone="red"
                />
                {injuries.length > 0 && (
                  <InfoBanner tone={injExclude ? 'warn' : 'info'}>
                    {injExclude ? '⛔ Исключены: ' : '⚡ Щадящий: '}
                    {injuries.map((j: any) => j.location).join(', ')} —{' '}
                    {injExclude ? 'убраны из пула' : 'вес ×0.6–0.7, RIR+1'}
                  </InfoBanner>
                )}
              </Field>
              <Field label="Ограничения мобильности">
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {(['shoulder', 'hip', 'knee', 'ankle', 'wrist', 'neck', 'lower_back'] as const).map((m) => (
                    <ChipToggle
                      key={m}
                      active={mobility.includes(m)}
                      onClick={() => setMobility((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}
                    >
                      {MOBILITY_RU[m]}
                    </ChipToggle>
                  ))}
                </div>
              </Field>
              <Divider />
              <CbSwitch
                checked={lowImpactMode}
                onChange={setLowImpactMode}
                label="🦶 Меньше ударной нагрузки (без прыжков)"
                desc="Плио заменяется на безударные броски/ротацию"
                tone="red"
              />
            </SectionCard>
          </CbSec>

          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={pullFromProfile} className="cb-profile" style={{ ...T_BTN_GHOST, flex: 1 }}>
              ⟡ Подтянуть из профиля
            </button>
          </div>
          {renderNavRow('params', 'outside')}
        </div>
      )}

      {step === 'outside' && !isReadyPath && !isFastPath && (
        <div className="cb-pane" data-pane="outside" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <CbSec title="🏁 Дата боя и тапер" defaultOpen summary={fightDate || 'без даты'}>
            <SectionCard icon="🏁" title="Дата боя и тапер" subtitle="Дата боя включает авто-тапер + сауну">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px,1fr))', gap: 10 }}>
                <Field label="Дата боя">
                  <input type="date" value={fightDate} onChange={(e) => setFightDate(e.target.value)} style={INPUT} />
                </Field>
                {fightDate ? (
                  <CombatPopupSelect
                    label="Тапер"
                    value={String(taperWeeks)}
                    onChange={(v) => setTaperWeeks(Number(v))}
                    options={[
                      { id: '1', label: '1 нед', desc: 'объём −45%' },
                      { id: '2', label: '2 нед', desc: '−35% → −55%' },
                    ]}
                  />
                ) : (
                  <Field label="Тапер" hint="сначала дата боя">
                    <div style={{ ...INPUT, opacity: 0.55, display: 'flex', alignItems: 'center', fontSize: 12 }}>
                      недоступно без даты
                    </div>
                  </Field>
                )}
                <Field label="Старт плана">
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} style={INPUT} />
                </Field>
              </div>
              <Field label="Длительность поединка" hint="энергопрофиль боя в отчёте (1-12 мин)">
                <CombatPopupNumber
                  label="Длительность поединка"
                  value={fightMinutes}
                  min={0}
                  max={15}
                  suffix="мин"
                  onChange={(v) => setFightMinutes(v)}
                />
              </Field>
              <CbSwitch
                checked={fightSim}
                onChange={setFightSim}
                label="🥊 Структурный бой (раунды/EMOM)"
                desc="Раунды из длительности кондиции; канон 3/1, индивидуальный норматив не заявляется"
              />
              <Field
                label="Режим сезона"
                hint="В сезоне: 1-2 силовые сессии, объём ≤40% бюджета, вес рабочих недель, RIR по цели (обычно 1-2)"
              >
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  <ChipToggle active={seasonMode === 'off'} onClick={() => setSeasonMode('off')}>
                    Обычный
                  </ChipToggle>
                  <ChipToggle active={seasonMode === 'in_season'} onClick={() => setSeasonMode('in_season')}>
                    В сезоне
                  </ChipToggle>
                </div>
              </Field>
              {seasonMode === 'in_season' ? (
                <Field label="Силовых сессий в неделю" hint="1-2; тапер по дате боя сохраняется">
                  <div style={{ display: 'flex', gap: 7 }}>
                    {([1, 2] as const).map((n) => (
                      <ChipToggle key={n} active={inSeasonSessions === n} onClick={() => setInSeasonSessions(n)}>
                        {n}
                      </ChipToggle>
                    ))}
                  </div>
                </Field>
              ) : null}
              <InfoBanner tone="info">
                Тапер по Bosquet: объём 0.65 → 0.45, интенсивность 90-95%, спарринг ↓
                {age > 15 ? ', сауна 15-20′×3/нед' : ' (сауна исключена: teen-гейт)'}
              </InfoBanner>
            </SectionCard>
          </CbSec>

          <CbSec title="⚖️ Весогонка ISSN 2025" summary={weightCut > 0 ? `${weightCut} кг` : 'выкл'}>
            <SectionCard
              icon="⚖️"
              title="Весогонка ISSN 2025"
              subtitle={
                weightCut > 0
                  ? `Сгонка ${weightCut} кг — плавная, без экстремальных протоколов`
                  : 'Выключена — стабильный режим'
              }
            >
              {bodyweight <= 30 && (
                <div data-cb="wc-weight-hint">
                  <InfoBanner tone="warn">Укажите вес — без него КБЖУ/LEA не считаются</InfoBanner>
                </div>
              )}
              <Field label={`Сгонка · ${weightCut} кг`}>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={weightCut}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setWeightCut(v);
                    // PRO-4: режимы — функция от значения на КАЖДОМ шаге. Раньше
                    // понижение ползунка (кроме 0) оставляло load_cut/deplete_reload
                    // от прошлой позиции, и план получал манипуляции при 1–2 кг.
                    setHeatSessions(v >= 3);
                    setWaterMode(v >= 4 ? 'load_cut' : 'stable');
                    setSodiumMode(v >= 3 ? 'moderate_cut' : 'stable');
                    setCarbMode(v >= 5 ? 'deplete_reload' : 'stable');
                  }}
                />
              </Field>
              {weightCut > 0 && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
                    <CombatPopupSelect
                      label="Взвешивание"
                      value={weighInType}
                      onChange={(v) => setWeighInType(v as any)}
                      options={[
                        { id: 'day_before_24h', label: 'За 24ч (MMA/бокс)', desc: '8-12г/кг рефид' },
                        { id: 'same_day_2h', label: 'В день (борьба)', desc: '≤3кг, без острой' },
                      ]}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
                    <CombatPopupSelect
                      label="Весовая категория"
                      value={weightClassLimitKg ? String(weightClassLimitKg) : ''}
                      onChange={(v) => {
                        if (!v) {
                          setWeightClass('');
                          setWeightClassLimitKg(0);
                          return;
                        }
                        const row = weightClassesFor(weightClassRuleset || discipline, sex).find(
                          (r) => String(r.limitKg) === v,
                        );
                        setWeightClassLimitKg(Number(v));
                        setWeightClass(row ? row.label : v);
                      }}
                      options={[
                        { id: '', label: 'Без категории', desc: 'кг в вакууме' },
                        ...weightClassesFor(weightClassRuleset || discipline, sex).map((r) => ({
                          id: String(r.limitKg),
                          label: r.label,
                          desc:
                            (weightClassRuleset || discipline) === 'kickboxing'
                              ? 'типовые'
                              : (weightClassRuleset || discipline) === 'bjj'
                                ? 'IBJJF gi'
                                : 'офиц. лимит',
                        })),
                      ]}
                    />
                  </div>
                  {(discipline === 'wrestling' || discipline === 'general') && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
                      <CombatPopupSelect
                        label="Свод правил"
                        value={weightClassRuleset}
                        onChange={(v) => {
                          setWeightClassRuleset(v);
                          setWeightClass('');
                          setWeightClassLimitKg(0);
                        }}
                        options={[
                          {
                            id: '',
                            label: discipline === 'wrestling' ? 'Авто — борьба UWW' : 'Авто — без таблиц',
                            desc: 'по дисциплине',
                          },
                          { id: 'judo', label: 'Дзюдо — IJF', desc: 'М 60–100+ · Ж 48–78+' },
                          { id: 'sambo', label: 'Самбо — FIAS', desc: 'М 58–98+ · Ж 50–80+' },
                          { id: 'bjj', label: 'BJJ — IBJJF gi', desc: 'лимиты с кимоно' },
                        ]}
                      />
                    </div>
                  )}
                  {weightClassLimitKg > 30 &&
                    bodyweight > 30 &&
                    weightClassLine(bodyweight, weightCut, weightClassLimitKg, weightClass) && (
                      <InfoBanner tone={bodyweight - weightCut <= weightClassLimitKg ? 'ok' : 'warn'}>
                        {weightClassLine(bodyweight, weightCut, weightClassLimitKg, weightClass)}
                      </InfoBanner>
                    )}
                  {weightClassRulesetNote(weightClassRuleset || discipline) && (
                    <InfoBanner tone="info">{weightClassRulesetNote(weightClassRuleset || discipline)}</InfoBanner>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                    <CombatPopupSelect
                      label="Вода"
                      value={waterMode}
                      onChange={(v) => setWaterMode(v as any)}
                      options={[
                        { id: 'stable', label: 'Стабильно 35мл/кг' },
                        { id: 'load_cut', label: 'Load 8л → 2л', desc: 'пиковая неделя' },
                      ]}
                    />
                    <CombatPopupSelect
                      label="Натрий"
                      value={sodiumMode}
                      onChange={(v) => setSodiumMode(v as any)}
                      options={[
                        { id: 'stable', label: 'Стабильно 5г' },
                        { id: 'moderate_cut', label: '5 → 3 → 1.5г', desc: 'плавный срез' },
                      ]}
                    />
                    <CombatPopupSelect
                      label="Углеводы"
                      value={carbMode}
                      onChange={(v) => setCarbMode(v as any)}
                      options={[
                        { id: 'stable', label: 'Стабильно 4-5г/кг' },
                        { id: 'deplete_reload', label: '1г → 8г рефид', desc: 'загрузка' },
                      ]}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                    <Field label={`ORS Na ${orsSodium} ммоль/дл`} hint="ISSN 50-90">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="range"
                          min={30}
                          max={90}
                          step={5}
                          value={orsSodium}
                          onChange={(e) => setOrsSodium(Number(e.target.value))}
                          style={{ flex: 1 }}
                        />
                        <Highlight color="var(--accent-purple, #a78bfa)">{orsSodium}</Highlight>
                      </div>
                    </Field>
                    <Field
                      label={`Клетчатка · ${weightCutFiber} г/день`}
                      hint="ISSN <10 г ×4 дн = 1-2% BM; >15 г при сгоне >4 кг — ошибка"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="range"
                          min={5}
                          max={30}
                          step={1}
                          value={weightCutFiber}
                          onChange={(e) => setWeightCutFiber(Number(e.target.value))}
                          style={{ flex: 1 }}
                        />
                        <Highlight color="var(--accent-purple, #a78bfa)">{weightCutFiber} г</Highlight>
                      </div>
                    </Field>
                    <Field
                      label={`Шаги · ${(weightCutSteps / 1000).toFixed(0)}к/день`}
                      hint=" ISSN: ходьба в неделю боя поднимает окислительный расход"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="range"
                          min={4000}
                          max={20000}
                          step={1000}
                          value={weightCutSteps}
                          onChange={(e) => setWeightCutSteps(Number(e.target.value))}
                          style={{ flex: 1 }}
                        />
                        <Highlight color="var(--accent-cyan, #38bdf8)">{(weightCutSteps / 1000).toFixed(0)}к</Highlight>
                      </div>
                    </Field>
                  </div>
                  <CbSwitch
                    checked={heatSessions}
                    onChange={setHeatSessions}
                    label="Сауна 15-20′ ×3/нед"
                    desc="heat acclimation (≤4% BM/24ч)"
                  />
                  <CbSwitch
                    checked={confirmedManipulation}
                    onChange={setConfirmedManipulation}
                    label="Подтверждаю экстремальные манипуляции (load_cut/deplete)"
                    desc="требуется при >5кг"
                    tone="red"
                  />
                  {weighInType === 'same_day_2h' ? (
                    <InfoBanner tone="warn">
                      Same-day 1-2ч: окно восстановления короткое — сгонка ≤3кг, упор на жир/lean mass, не на воду.
                      После: 0.5-1л ORS + 30-40г углей, без тяжёлой еды.
                    </InfoBanner>
                  ) : (
                    <InfoBanner tone="warn">
                      Регидратация 24-36ч: ORS {orsSodium} mmol/дл 1-1.5л/ч первые 1-2ч → ≤60г/ч углей → 8-12г/кг за
                      24ч, волокно &lt;10г, жиры исключить 6ч. Цель +10% BM, моча светло-жёлтая. (
                      {(weightCut * 1.25).toFixed(1)}–{(weightCut * 1.5).toFixed(1)} л)
                    </InfoBanner>
                  )}
                  {sex === 'female' && weightCut > 2 && (
                    <InfoBanner tone="info">
                      Женщины: консервативно ≤5% BM, учёт цикла — лютеиновая задержка +0.5-1кг. RED-S floor 1400ккал.
                    </InfoBanner>
                  )}
                </>
              )}
            </SectionCard>
          </CbSec>

          <CbSec title="🥋 Вне зала — спарринг" summary={outsideSummary}>
            <SectionCard
              icon="🥋"
              title="Вне зала — спарринг"
              subtitle="Декомпозиция: Hard RPE 8.5 · tech 5.5 · борьба 7.5. При ≥5× зал сохраняет 1× Zone2 30′ (77% aerobic — Boxing Science)"
              accent
            >
              <CbSwitch
                checked={outsideEnabled}
                onChange={setOutsideEnabled}
                label="Учитывать нагрузку вне зала (ринг / татами)"
              />

              {outsideEnabled && (
                <>
                  <Field label="Режим учёта">
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        onClick={() => setSparringEnabled(false)}
                        style={
                          sparringEnabled
                            ? BTN
                            : ({
                                ...BTN,
                                background: ACCENT_GRAD,
                                color: 'var(--accent-contrast, #06281c)',
                                border: 'none',
                              } as any)
                        }
                      >
                        Общий учёт
                      </button>
                      <button
                        onClick={() => setSparringEnabled(true)}
                        style={
                          !sparringEnabled
                            ? BTN
                            : ({
                                ...BTN,
                                background: ACCENT_GRAD,
                                color: 'var(--accent-contrast, #06281c)',
                                border: 'none',
                              } as any)
                        }
                      >
                        Декомпозиция спарринга
                      </button>
                    </div>
                  </Field>

                  {!sparringEnabled && outside && (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        padding: 12,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      <Field label="Сессий вне зала" hint={`${outside.sessionsPerWeek}×/нед`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="range"
                            min={0}
                            max={6}
                            value={outside.sessionsPerWeek}
                            onChange={(e) =>
                              setOutside((o) => (o ? { ...o, sessionsPerWeek: Number(e.target.value) } : o))
                            }
                            style={{ flex: 1 }}
                          />
                          <Highlight color="var(--accent-purple, #a78bfa)">{outside.sessionsPerWeek}×</Highlight>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 10,
                            color: TEXT_3,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          <span>0</span>
                          <span>6</span>
                        </div>
                      </Field>
                      <Field label="Длительность" hint={`${outside.avgDurationMin} мин`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="range"
                            min={30}
                            max={180}
                            step={10}
                            value={outside.avgDurationMin}
                            onChange={(e) =>
                              setOutside((o) => (o ? { ...o, avgDurationMin: Number(e.target.value) } : o))
                            }
                            style={{ flex: 1 }}
                          />
                          <Highlight>{outside.avgDurationMin}′</Highlight>
                        </div>
                      </Field>
                      <Field label="RPE" hint={`RPE ${outside.avgSRPE}`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="range"
                            min={1}
                            max={10}
                            value={outside.avgSRPE}
                            onChange={(e) => setOutside((o) => (o ? { ...o, avgSRPE: Number(e.target.value) } : o))}
                            style={{ flex: 1 }}
                          />
                          <Highlight
                            color={
                              outside.avgSRPE >= 8
                                ? 'var(--danger, #ff4757)'
                                : outside.avgSRPE >= 6
                                  ? 'var(--warning, #ffa502)'
                                  : 'var(--accent-purple, #a78bfa)'
                            }
                          >
                            RPE {outside.avgSRPE}
                          </Highlight>
                        </div>
                      </Field>
                      <Field label="Высокие дни" hint="Тяжёлые ноги не ставим за день до высокого дня">
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                            const active = (outside.highIntensityDays || []).includes(d);
                            const label = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][d];
                            return (
                              <ChipToggle
                                key={d}
                                active={active}
                                onClick={() =>
                                  setOutside((o) =>
                                    o
                                      ? {
                                          ...o,
                                          highIntensityDays: active
                                            ? (o.highIntensityDays || []).filter((x) => x !== d)
                                            : [...(o.highIntensityDays || []), d].sort((a, b) => a - b),
                                        }
                                      : o,
                                  )
                                }
                              >
                                {label}
                              </ChipToggle>
                            );
                          })}
                        </div>
                      </Field>
                    </div>
                  )}

                  {sparringEnabled && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(140px,1fr))',
                        gap: 10,
                        background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                        padding: 12,
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      }}
                    >
                      {/* Э1.1: факт из журнала спарринга (7 дней) → счётчики и длительность */}
                      <div style={{ gridColumn: '1 / -1' }}>
                        <button
                          data-cb="spar-journal"
                          style={{
                            ...BTN,
                            background: 'rgba(244,114,182,0.16)',
                            color: 'var(--text, #f8fafc)',
                            border: '1px solid rgba(244,114,182,0.3)',
                          }}
                          onClick={() => {
                            try {
                              const jl = sparringJournalToLoad(loadSparring(), localIsoDate());
                              if (!jl) {
                                doMsg('В журнале нет сессий за 7 дней');
                                return;
                              }
                              setSparringHard(jl.hardSparSessions);
                              setSparringTech(jl.techSparSessions);
                              setSparringWrest(jl.wrestlingSessions);
                              setSparringAvgDur(jl.avgDurationMin ?? null);
                              doMsg(
                                `Журнал: hard ${jl.hardSparSessions} · tech ${jl.techSparSessions} · борьба ${jl.wrestlingSessions}${jl.avgDurationMin ? ` · ${jl.avgDurationMin} мин` : ''}`,
                              );
                            } catch {
                              doMsg('Журнал недоступен');
                            }
                          }}
                        >
                          ⟡ Из журнала (7 дней)
                        </button>
                      </div>
                      <Field label="Жёсткий спарринг" hint={`RPE 8.5 · 90мин`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="range"
                            min={0}
                            max={4}
                            value={sparringHard}
                            onChange={(e) => setSparringHard(Number(e.target.value))}
                            style={{ flex: 1 }}
                          />
                          <Highlight color="var(--danger, #ff4757)">{sparringHard}×</Highlight>
                        </div>
                      </Field>
                      <Field label="Технический спарринг" hint={`RPE 5.5 · 60мин`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="range"
                            min={0}
                            max={4}
                            value={sparringTech}
                            onChange={(e) => setSparringTech(Number(e.target.value))}
                            style={{ flex: 1 }}
                          />
                          <Highlight color="var(--accent-cyan, #38bdf8)">{sparringTech}×</Highlight>
                        </div>
                      </Field>
                      <Field label="Борьба" hint={`RPE 7.5 · 75мин`}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="range"
                            min={0}
                            max={4}
                            value={sparringWrest}
                            onChange={(e) => setSparringWrest(Number(e.target.value))}
                            style={{ flex: 1 }}
                          />
                          <Highlight color="var(--accent-purple, #a78bfa)">{sparringWrest}×</Highlight>
                        </div>
                      </Field>
                      <div style={{ gridColumn: '1 / -1' }}>
                        <InfoBanner tone="accent">
                          <Highlight>{sparringLoadWeekly} load</Highlight> →{' '}
                          <Highlight>{sparringHard + sparringTech + sparringWrest}×/нед</Highlight> · декомпозиция
                        </InfoBanner>
                      </div>
                      {sparringErrs.map((e, i) => (
                        <div key={i} style={{ gridColumn: '1 / -1' }}>
                          <InfoBanner tone="warn">{e}</InfoBanner>
                        </div>
                      ))}
                    </div>
                  )}

                  <InfoBanner
                    tone={
                      outsideMetrics?.interference === 'high'
                        ? 'warn'
                        : outsideMetrics?.interference === 'medium'
                          ? 'info'
                          : 'accent'
                    }
                  >
                    {outsideMetrics ? (
                      <span>
                        <Highlight
                          color={
                            outsideMetrics.interference === 'high'
                              ? 'var(--warning, #ffa502)'
                              : 'var(--accent-purple, #a78bfa)'
                          }
                        >
                          {outsideMetrics.weeklyLoad} load
                        </Highlight>{' '}
                        → объём зала <Highlight>×{outsideMetrics.volumeMultiplier}</Highlight> (
                        {outsideMetrics.interference === 'high'
                          ? 'высокая'
                          : outsideMetrics.interference === 'medium'
                            ? 'средняя'
                            : outsideMetrics.interference === 'low'
                              ? 'низкая'
                              : outsideMetrics.interference}{' '}
                        интерференция)
                      </span>
                    ) : (
                      'Вне зала: нет данных — объём 100%'
                    )}
                  </InfoBanner>
                </>
              )}
            </SectionCard>
          </CbSec>

          <CbSec title="🥊 Стиль боя и осевая нагрузка" summary={STYLE_RU[fightStyle] || fightStyle}>
            <SectionCard
              icon="🥊"
              title="Стиль боя и осевая нагрузка"
              subtitle="Стиль меняет объём: ударник +ротация, борец +шея/хват"
            >
              <Field label="Стиль боя">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <ChipToggle active={fightStyle === 'striker'} onClick={() => setFightStyle('striker')} icon="👊">
                    Ударник
                  </ChipToggle>
                  <ChipToggle active={fightStyle === 'grappler'} onClick={() => setFightStyle('grappler')} icon="🤼">
                    Борец
                  </ChipToggle>
                  <ChipToggle active={fightStyle === 'hybrid'} onClick={() => setFightStyle('hybrid')} icon="🥋">
                    Гибрид
                  </ChipToggle>
                </div>
              </Field>
              <CbSwitch
                checked={avoidAxialLoad}
                onChange={setAvoidAxialLoad}
                label="Избегать осевой нагрузки"
                desc="грыжа / перегруз позвоночника"
                tone="red"
              />
            </SectionCard>
          </CbSec>

          {renderNavRow('athlete', 'split')}
        </div>
      )}

      {step === 'split' && !isReadyPath && !isFastPath && (
        <div className="cb-pane" data-pane="split" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionCard icon="✨" title="Рекомендация" subtitle="Подбор сплита по дням, вне зала и уровню" accent>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)' }}>Рекомендуем:</span>
              <Highlight color="var(--accent-purple, #a78bfa)">
                {recommendCombatPattern(days, outside?.sessionsPerWeek || 0, level).name}
              </Highlight>
              <Badge color="var(--accent-purple, #a78bfa)" bg="rgba(167,139,250,0.12)" border="rgba(167,139,250,0.22)">
                {recommendCombatPattern(days, outside?.sessionsPerWeek || 0, level).sessionsPerRotation}×/нед
              </Badge>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text, #f8fafc)' }}>
              {patternId
                ? `Выбран: ${COMBAT_PATTERNS.find((p) => p.id === patternId)?.name}`
                : 'Авто-подбор по дням и нагрузке'}{' '}
              · модель{' '}
              <b style={{ color: 'var(--text, #f8fafc)' }}>
                {ruLabel(PERIODIZATION_RU, periodizationModel ?? 'atr_10')}
              </b>
            </div>
          </SectionCard>

          <SectionCard
            icon="📚"
            title="Готовые циклы"
            subtitle={`${COMBAT_CYCLE_LIBRARY.length} программ · одна кнопка — дисциплина, цель, недели, дни, модель и сплит`}
          >
            <div
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
              role="group"
              aria-label="Фильтр циклов по виду спорта"
            >
              {(
                [
                  ['all', 'Все'],
                  ['boxing', '🥊 Бокс'],
                  ['wrestling', '🤼 Борьба'],
                  ['mma', '🥋 ММА'],
                  ['kickboxing', '🦵 Кик'],
                  ['general', '🏋️ Общая'],
                ] as const
              ).map(([id, label]) => (
                <ChipToggle
                  key={id}
                  active={cycFilter === id}
                  onClick={() => {
                    setCycFilter(id);
                    buzzStep();
                  }}
                >
                  {label}
                </ChipToggle>
              ))}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {COMBAT_CYCLE_LIBRARY.filter((c) => cycFilter === 'all' || c.discipline === cycFilter).map((c) => {
                const edge = DISCIPLINE_COLOR[c.discipline] || '#a78bfa';
                return (
                  <div
                    key={c.id}
                    className="cb-cycle-card"
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: 'var(--ath-radius, 14px)',
                      fontSize: 12,
                      background: 'var(--surface-1, #12161d)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderLeft: `4px solid ${edge}`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{c.name}</span>
                      <span
                        className="cb-cycle-meta"
                        style={{
                          fontSize: 12,
                          fontWeight: 800,
                          color: 'var(--accent-purple, #a78bfa)',
                          background: 'rgba(167,139,250,0.18)',
                          padding: '5px 12px',
                          borderRadius: 22,
                          border: '1px solid rgba(167,139,250,0.33)',
                          whiteSpace: 'nowrap',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {c.weeks}нед · {c.daysPerWeek}×
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      <span
                        className="cb-cycle-author"
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: edge,
                          background: `${edge}1f`,
                          padding: '4px 10px',
                          borderRadius: 22,
                          border: `1px solid ${edge}55`,
                        }}
                      >
                        ✒ {c.author}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: 'var(--text, #f8fafc)',
                          background: 'var(--surface-3, #202733)',
                          padding: '4px 10px',
                          borderRadius: 22,
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        {ruLabel(LEVEL_RU, c.level)}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: 'var(--text, #f8fafc)',
                          background: 'var(--surface-3, #202733)',
                          padding: '4px 10px',
                          borderRadius: 22,
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        }}
                      >
                        {GOAL_RU[c.goal] || c.goal}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: 'var(--text, #f8fafc)',
                          background: 'var(--surface-3, #202733)',
                          padding: '4px 10px',
                          borderRadius: 22,
                          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {ruLabel(PERIODIZATION_RU, c.periodizationModel ?? 'atr_10')}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.45 }}>
                      {c.blurb}
                    </div>
                    <button
                      onClick={() => {
                        setDiscipline(c.discipline);
                        setGoal(c.goal);
                        setLevel(c.level);
                        setWeeks(c.weeks);
                        setDays(c.daysPerWeek);
                        setPeriodizationModel(c.periodizationModel);
                        setPatternId(c.patternId);
                        setSourceTemplate(null);
                        if (!styleVariantsForDiscipline(c.discipline).some((x) => x.id === styleVariant))
                          setStyleVariant(undefined);
                        // G11: цикл не умеет задавать сезонный режим — иначе кемп
                        // молча превращался в 1-2 сессии × 40% от прошлого тумблера.
                        setSeasonMode('off');
                        setInSeasonSessions(2);
                        buzzStep();
                        setMsg(`✦ Цикл «${c.name}» применён — жмите «Собрать PRO-план»`);
                        setTimeout(() => setMsg(''), 2600);
                      }}
                      className="cb-cycle-apply"
                      style={{
                        ...BTN_PRIMARY,
                        width: '100%',
                        marginTop: 8,
                        padding: '12px 14px',
                        fontSize: 13,
                        borderRadius: 'var(--ath-radius, 14px)',
                      }}
                    >
                      ✦ Применить «{c.name}»
                    </button>
                  </div>
                );
              })}
            </div>
          </SectionCard>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {COMBAT_PATTERNS.map((p) => {
              const active = patternId
                ? patternId === p.id
                : p.id === recommendCombatPattern(days, outside?.sessionsPerWeek || 0, level).id;
              const preview = p.schedule
                .map((s) => (s.kind === 'тренировка' ? (s.sessionTag || 'тренировка').slice(0, 4) : 'отд'))
                .join(' · ');
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    setPatternId(p.id);
                    buzzStep();
                  }}
                  className="cb-split-card"
                  data-active={active ? 'true' : 'false'}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 'var(--ath-radius, 14px)',
                    fontSize: 12,
                    cursor: 'pointer',
                    transition: 'all 0.18s ease',
                    minHeight: 72,
                    background: active ? 'var(--surface-2, #181d26)' : 'var(--surface-1, #12161d)',
                    border: active
                      ? '1px solid rgba(167,139,250,0.55)'
                      : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    borderLeft: `4px solid ${active ? 'var(--accent-purple, #a78bfa)' : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text, #f8fafc)', minWidth: 0 }}>
                      {p.name}
                    </span>
                    <span
                      className="cb-split-freq"
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: active ? 'var(--accent-purple, #a78bfa)' : 'var(--text, #f8fafc)',
                        background: active ? 'rgba(167,139,250,0.18)' : 'var(--surface-3, #202733)',
                        padding: '5px 12px',
                        borderRadius: 22,
                        border: `1px solid ${active ? 'rgba(167,139,250,0.33)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.sessionsPerRotation}×/нед
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text, #f8fafc)', marginTop: 6, lineHeight: 1.45 }}>
                    {p.description}
                  </div>
                  <div
                    className="cb-split-preview"
                    style={{
                      fontSize: 12,
                      color: 'var(--text, #f8fafc)',
                      marginTop: 6,
                      fontFamily: 'ui-monospace, monospace',
                      background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                      padding: '6px 8px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    }}
                  >
                    {preview}
                  </div>
                  {active && (
                    <div
                      className="cb-split-active"
                      style={{
                        fontSize: 12,
                        color: 'var(--accent-purple, #a78bfa)',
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
                          background: 'var(--accent-purple, #a78bfa)',
                          boxShadow: 'none',
                          flexShrink: 0,
                        }}
                      />{' '}
                      Выбран — предпросмотр:{' '}
                      {p.schedule
                        .filter((s) => s.kind === 'тренировка')
                        .map((s) => SESSION_TAG_RU[s.sessionTag || ''] || s.sessionTag)
                        .join(', ')}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <InfoBanner>
            ATR 5/3/2: 10 нед → 5 накопление 6-10/RIR2-3 → 3 трансформация 3-6/RIR1-2 → 2 реализация тапер. Conjugate —
            ротация макс/динам/повтор. Linear — ОФП/сила/тапер.
          </InfoBanner>

          <button
            onClick={() => void build()}
            className="cb-build"
            style={{
              ...BTN_PRIMARY,
              width: '100%',
              padding: '14px 16px',
              fontSize: 13,
              borderRadius: 'var(--ath-radius, 14px)',
            }}
          >
            ✦ Собрать PRO-план {patternId ? `· ${patternId}` : ''} ·{' '}
            {ruLabel(PERIODIZATION_RU, periodizationModel ?? 'atr_10')}
          </button>
          {renderNavRow('outside', plan ? 'plan' : null, plan ? 'Далее → План' : undefined)}
        </div>
      )}

      {step === 'plan' && plan && !isReadyPath && (
        <CombatPlanView
          plan={plan}
          initialWeek={focusWeek}
          onOpenExerciseLibrary={(id) => {
            buzzStep();
            setLibraryFocusId(id);
            setCombatView('exercises');
          }}
          onReorderEx={reorderEx}
          historyLen={history.length}
          onUndo={undo}
          onUpdateEx={updateEx}
          onMoveEx={moveEx}
          onSwapEx={swapEx}
          onBuildATR={handleBuildATR}
          onAddCompetition={handleAddCompetition}
          onRemoveCompetition={handleRemoveCompetition}
          onRemoveAnnual={handleRemoveAnnual}
          annualCyclesHint={annualCycles}
          onPrintAnnual={handlePrintAnnual}
          onDownloadIcs={handleDownloadIcs}
          onExportProgram={exportToUserProgram}
          onStartSession={startSession}
          onBuildPlans={handleBuildAnnualPlans}
          onPrintBlock={handlePrintAnnualBlock}
          onLoadBlock={handleLoadAnnualBlock}
          onReplanRemainder={handleReplanRemainder}
          onAnnualRefresh={() => {
            try {
              setAnnual(loadAnnualCB());
            } catch {}
          }}
          annual={annual}
          annualWeeks={annualWeeks}
          setAnnualWeeks={setAnnualWeeks}
          annualCycles={annualCycles}
          setAnnualCycles={setAnnualCycles}
          competitionName={competitionName}
          setCompetitionName={setCompetitionName}
          competitionDate={competitionDate}
          setCompetitionDate={setCompetitionDate}
          competitionWeight={competitionWeight}
          setCompetitionWeight={setCompetitionWeight}
          competitionPriority={competitionPriority}
          setCompetitionPriority={setCompetitionPriority}
          startDate={startDate}
          outside={outside}
          outsideMetrics={outsideMetrics}
          diaryLoad={diaryLoad}
          acwr={acwr}
          msg={msg}
          setMsg={setMsg}
        />
      )}
      {step === 'plan' && !plan && !isReadyPath && (
        <SectionCard
          icon="📋"
          title="План ещё не собран"
          subtitle="Вернитесь к параметрам, выберите сплит и нажмите «Собрать PRO-план»"
        >
          <div
            className="cb-empty"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              padding: '8px 0 4px',
              textAlign: 'center',
            }}
          >
            <span aria-hidden style={{ fontSize: 40, lineHeight: 1 }}>
              📋
            </span>
            <div style={{ fontSize: 12, color: TEXT_3, maxWidth: 320 }}>
              Годовой ATR можно построить и без плана — шаг «Экспорт».
            </div>
            <button onClick={() => go('split')} style={{ ...BTN_GHOST, width: '100%' }}>
              ← К сплиту
            </button>
          </div>
        </SectionCard>
      )}
      {step === 'plan' && plan && !isReadyPath && !isFastPath && renderNavRow('split', 'quality')}

      {step === 'quality' && plan && !isReadyPath && !isFastPath && (
        <div className="cb-pane" data-pane="quality" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionCard
            icon="📋"
            title="Сводка плана"
            subtitle={`${DISC_RU[plan.discipline] || plan.discipline} · ${GOAL_RU[plan.goal] || plan.goal} · ${ruLabel(LEVEL_RU, plan.level)} · ${plan.weeks} нед`}
            accent
          >
            <div
              className="cb-plan-stats"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px,1fr))', gap: 8 }}
            >
              <StatTile
                label="Недель"
                value={String(plan.weeks)}
                color="var(--accent-purple, #a78bfa)"
                sub={COMBAT_PATTERNS.find((pt) => pt.id === plan.patternId)?.name || plan.patternId}
                icon="📅"
              />
              <StatTile
                label="Сессий"
                value={String(plan.weeksData.reduce((a, w) => a + w.sessions.length, 0))}
                color="var(--accent-purple, #a78bfa)"
                sub="за цикл"
                icon="🗓️"
              />
              <StatTile
                label="Сетов"
                value={String(plan.weeksData.reduce((a, w) => a + (w.totalSets || 0), 0))}
                color="var(--accent-purple, #a78bfa)"
                sub="за цикл"
                icon="📊"
              />
              <StatTile
                label="Тоннаж"
                value={`${Math.round(plan.weeksData.reduce((a, w) => a + ((w as any).totalTonnage || 0), 0) / 1000)}т`}
                color="var(--accent-purple, #a78bfa)"
                sub="за цикл"
                icon="⚖️"
              />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <Badge color="var(--accent-purple, #a78bfa)" bg="rgba(167,139,250,0.12)" border="rgba(167,139,250,0.22)">
                {DISC_RU[plan.discipline] || plan.discipline}
              </Badge>
              <Badge color="var(--accent-purple, #a78bfa)" bg="rgba(167,139,250,0.12)" border="rgba(167,139,250,0.22)">
                {GOAL_RU[plan.goal] || plan.goal}
              </Badge>
              <Badge>{COMBAT_PATTERNS.find((pt) => pt.id === plan.patternId)?.name || plan.patternId}</Badge>
              {(plan.inputSnapshot as any)?.fightDate && (
                <Badge color="var(--danger, #ff4757)" bg="rgba(239,68,68,0.10)" border="rgba(239,68,68,0.18)">
                  🏁 бой {(plan.inputSnapshot as any).fightDate}
                </Badge>
              )}
            </div>
            <div className="cb-plan-weeks" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {plan.weeksData.map((w) => (
                <span
                  key={w.week}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  Н{w.week} ·{' '}
                  <Highlight
                    color={
                      w.deload
                        ? 'var(--warning, #ffa502)'
                        : (w as any).taper
                          ? 'var(--info, #1e90ff)'
                          : 'var(--accent-purple, #a78bfa)'
                    }
                  >
                    {w.totalSets}
                  </Highlight>{' '}
                  сетов
                </span>
              ))}
            </div>
            {plan.outsideMetrics && (
              <InfoBanner tone={plan.outsideMetrics.interference === 'high' ? 'warn' : 'info'}>
                <Highlight
                  color={
                    plan.outsideMetrics.interference === 'high'
                      ? 'var(--warning, #ffa502)'
                      : 'var(--accent-purple, #a78bfa)'
                  }
                >
                  {plan.outsideMetrics.weeklyLoad} load
                </Highlight>{' '}
                → объём <Highlight>×{plan.outsideMetrics.volumeMultiplier}</Highlight> ·{' '}
                {OUTSIDE_INT_RU[plan.outsideMetrics.interference] || plan.outsideMetrics.interference}
              </InfoBanner>
            )}
            {diaryLoad != null && (
              <InfoBanner tone={diaryLoad > 30 ? 'warn' : 'info'}>
                Дневник: нагрузка 7д ≈ {diaryLoad} {diaryLoad > 30 ? '— высоко, рассмотрите лёгкую неделю' : '— норма'}{' '}
                {acwr ? `· ACWR ${acwr.ratio} · ${acwr.zone}` : ''}
              </InfoBanner>
            )}
          </SectionCard>
          {plan.validation?.errors?.length ? (
            <div
              className="cb-errors"
              style={{
                background: 'rgba(239,68,68,0.08)',
                border: '0.5px solid rgba(239,68,68,0.24)',
                borderRadius: 'var(--ath-radius, 14px)',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
                ⛔ Сборка заблокирована ({plan.validation.errors.length}) — до врача/исправления
              </div>
              {plan.validation.errors.map((e, i) => (
                <div key={i} style={{ fontSize: 12, color: 'var(--text, #f8fafc)', lineHeight: 1.45 }}>
                  • {e}
                </div>
              ))}
            </div>
          ) : null}
          {plan.validation?.warnings.map((w, i) => (
            <InfoBanner key={i} tone="warn">
              {w}
            </InfoBanner>
          ))}
          <CbMesoCard prev={mesoPrev} nextInput={(plan.inputSnapshot as any) || {}} />
          <Field
            label="Личный impact-бюджет, плио-сетов/нед"
            hint="Задаёте вы; это не медицинская норма и не порог движка"
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="number"
                min={1}
                max={200}
                inputMode="numeric"
                aria-label="Личный impact-бюджет, плио-сетов в неделю"
                value={impactBudgetInput}
                onChange={(e) => setImpactBudgetInput(e.target.value)}
                style={{ ...INPUT, maxWidth: 140 }}
                placeholder="не задан"
              />
              <button
                type="button"
                onClick={() => {
                  const v = Number(impactBudgetInput);
                  const saved = saveCombatImpactBudget({
                    plyoPerWeek: Number.isFinite(v) && v > 0 ? v : null,
                  });
                  setImpactBudget(saved?.plyoPerWeek ?? null);
                  setMsg(saved?.plyoPerWeek ? 'Личный impact-бюджет сохранён' : 'Личный impact-бюджет очищен');
                  setTimeout(() => setMsg(''), 2200);
                }}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                Сохранить
              </button>
              <button
                type="button"
                onClick={() => {
                  clearCombatImpactBudget();
                  setImpactBudget(null);
                  setImpactBudgetInput('');
                  setMsg('Личный impact-бюджет очищен');
                  setTimeout(() => setMsg(''), 2200);
                }}
                style={{ ...BTN_SMALL, minHeight: 44 }}
              >
                Очистить
              </button>
            </div>
          </Field>
          <CbCampIntelCard
            plan={plan}
            impactBudget={{ plyoPerWeek: impactBudget }}
            acwr={acwr as any}
            outsideSessions={(() => {
              const snap: any = plan.inputSnapshot || {};
              if (snap.sparringLoad)
                return (
                  (snap.sparringLoad.hardSparSessions || 0) +
                  (snap.sparringLoad.techSparSessions || 0) +
                  (snap.sparringLoad.wrestlingSessions || 0)
                );
              return snap.outsideLoad?.sessionsPerWeek ?? 0;
            })()}
            fightMinutes={fightMinutes > 0 ? fightMinutes : ((plan.inputSnapshot as any)?.fightMinutes ?? null)}
          />
          <CbDiaryCard trends={diaryTrends} />
          <CbQualityMap plan={plan} />
          {plan.rationale?.length ? (
            <CbSec title="📄 Подробный отчёт (текст)" summary={`${plan.rationale.length} строк`}>
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text, #f8fafc)',
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.5,
                  padding: '10px 12px',
                }}
              >
                {buildCombatReport(plan)}
              </div>
            </CbSec>
          ) : null}
          {renderNavRow('plan', 'export')}
        </div>
      )}
      {step === 'quality' && !plan && !isReadyPath && !isFastPath && (
        <SectionCard
          icon="✦"
          title="Сначала соберите план"
          subtitle="Качество считается по собранному плану: сеты/нед, MEV/MRV, ACWR, дневник"
        >
          <div
            className="cb-empty"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              padding: '8px 0 4px',
              textAlign: 'center',
            }}
          >
            <span aria-hidden style={{ fontSize: 40, lineHeight: 1 }}>
              ✦
            </span>
            <button onClick={() => go('split')} style={{ ...BTN_GHOST, width: '100%' }}>
              ← К сплиту
            </button>
          </div>
        </SectionCard>
      )}

      {step === 'export' && !isReadyPath && !isFastPath && (
        <div className="cb-pane" data-pane="export" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* Э4.1: сохранённые планы — загрузка/удаление (раньше список жил только в истории мезоцикла) */}
          <SectionCard
            icon="📂"
            title="Сохранённые планы"
            subtitle={`${savedPlansList.length} из 20 · загрузка и удаление`}
          >
            {savedPlansList.length === 0 ? (
              <InfoBanner tone="info">Пока нет сохранённых планов — соберите первый на шаге «План».</InfoBanner>
            ) : (
              savedPlansList.slice(0, 8).map((sp: any) => (
                <div
                  key={sp.id}
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    padding: '6px 0',
                    borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <span style={{ fontSize: 12, color: 'var(--text, #f8fafc)', flex: 1, minWidth: 140 }}>
                    {sp.discipline} · {sp.weeks} нед · {sp.patternId} · {sp.validation?.ok ? '✅' : '⚠'}
                  </span>
                  <button data-cb="plan-load" style={BTN} onClick={() => loadCombatPlanIntoEditor(sp as CombatPlan)}>
                    📂 Загрузить
                  </button>
                  <button
                    data-cb="plan-del"
                    style={BTN_GHOST}
                    aria-label="Удалить план"
                    onClick={() => {
                      try {
                        removeCombatPlan(sp.id);
                        setPlansTick((t) => t + 1);
                        setPlan((prev: CombatPlan | null) => (prev?.id === sp.id ? null : prev));
                        doMsg('🗑 План удалён');
                      } catch {
                        doMsg('Не удалось удалить план');
                      }
                    }}
                  >
                    🗑
                  </button>
                </div>
              ))
            )}
          </SectionCard>
          {annual ? (
            <AnnualCard
              annual={annual}
              onBuildATR={handleBuildATR}
              annualWeeks={annualWeeks}
              setAnnualWeeks={setAnnualWeeks}
              annualCycles={annualCycles}
              setAnnualCycles={setAnnualCycles}
              startDate={startDate}
              competitionName={competitionName}
              setCompetitionName={setCompetitionName}
              competitionDate={competitionDate}
              setCompetitionDate={setCompetitionDate}
              competitionWeight={competitionWeight}
              setCompetitionWeight={setCompetitionWeight}
              competitionPriority={competitionPriority}
              setCompetitionPriority={setCompetitionPriority}
              onAddCompetition={handleAddCompetition}
              onRemoveCompetition={handleRemoveCompetition}
              onRemoveAnnual={handleRemoveAnnual}
              annualCyclesHint={annualCycles}
              onPrintAnnual={handlePrintAnnual}
              onDownloadIcs={handleDownloadIcs}
              onBuildPlans={handleBuildAnnualPlans}
              onPrintBlock={handlePrintAnnualBlock}
              onLoadBlock={handleLoadAnnualBlock}
            />
          ) : (
            <SectionCard
              icon="🗓️"
              title="Годовой ATR ещё не построен"
              subtitle="Соберите план — годовой ATR построится автоматически; можно построить и без плана"
            >
              <div
                className="cb-empty"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 0 4px',
                  textAlign: 'center',
                }}
              >
                <span aria-hidden style={{ fontSize: 40, lineHeight: 1 }}>
                  🗓️
                </span>
                <button onClick={handleBuildATR} style={{ ...BTN_GHOST, width: '100%' }}>
                  ↻ Построить {annualWeeks} нед ×{annualCycles ?? 1} ц
                </button>
              </div>
            </SectionCard>
          )}
          {plan && (
            <SectionCard icon="📤" title="Экспорт и шаринг" subtitle="Печать · CSV · ICS · в программу">
              {isCombatPlanBlocked(plan) && (
                <div
                  className="cb-export-blocked"
                  style={{
                    fontSize: 11,
                    color: 'var(--text, #f8fafc)',
                    background: 'rgba(239,68,68,0.08)',
                    padding: '8px 10px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    border: '0.5px solid rgba(239,68,68,0.24)',
                  }}
                >
                  ⛔ Экспорт заблокирован — сначала исправьте ошибки на шаге «План»
                </div>
              )}
              <GroupHeading icon="⎙" text="Копировать и печать" desc="Быстрый обмен" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px,1fr))', gap: 8 }}>
                <button
                  onClick={async () => {
                    const outcome = await copyOrShareText(buildCombatReport(plan), 'План единоборств');
                    doMsg(shareOutcomeLabel(outcome));
                  }}
                  style={{ ...BTN, ...(isCombatPlanBlocked(plan) ? { opacity: 0.4 } : {}) }}
                  disabled={isCombatPlanBlocked(plan)}
                  title={isCombatPlanBlocked(plan) ? 'Сначала исправьте ошибки' : undefined}
                >
                  ⎙ Копировать
                </button>
                <button
                  onClick={async () => {
                    const ok = await printCombatPlan(plan);
                    doMsg(ok ? 'Печать открыта' : 'Не удалось открыть печать');
                  }}
                  style={{ ...BTN, ...(isCombatPlanBlocked(plan) ? { opacity: 0.4 } : {}) }}
                  disabled={isCombatPlanBlocked(plan)}
                  title={isCombatPlanBlocked(plan) ? 'Сначала исправьте ошибки' : undefined}
                >
                  🖨 Печать
                </button>
                <button
                  onClick={() => exportToUserProgram()}
                  style={{ ...BTN_PRIMARY, ...(isCombatPlanBlocked(plan) ? { opacity: 0.4 } : {}) }}
                  disabled={isCombatPlanBlocked(plan)}
                  title={isCombatPlanBlocked(plan) ? 'Сначала исправьте ошибки' : undefined}
                >
                  ✦ В программу
                </button>
              </div>
              <Divider />
              <GroupHeading icon="📊" text="Файлы" desc="CSV для Excel · ICS для календаря" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px,1fr))', gap: 8 }}>
                <button
                  onClick={async () => {
                    const ok = await downloadCombatCsv(plan);
                    doMsg(ok ? '📊 CSV сохранён' : '⚠️ Не удалось сохранить CSV');
                  }}
                  style={{ ...BTN, ...(isCombatPlanBlocked(plan) ? { opacity: 0.4 } : {}) }}
                  disabled={isCombatPlanBlocked(plan)}
                  title={isCombatPlanBlocked(plan) ? 'Сначала исправьте ошибки' : undefined}
                >
                  📊 CSV
                </button>
                <button
                  onClick={async () => {
                    const ok = await downloadCombatXlsx(plan);
                    doMsg(ok ? '📗 XLSX сохранён' : '⚠️ Не удалось сохранить XLSX');
                  }}
                  style={{ ...BTN, ...(isCombatPlanBlocked(plan) ? { opacity: 0.4 } : {}) }}
                  disabled={isCombatPlanBlocked(plan)}
                  title={isCombatPlanBlocked(plan) ? 'Сначала исправьте ошибки' : undefined}
                >
                  📗 XLSX
                </button>
                <button
                  onClick={async () => {
                    const ok = await downloadCombatIcs(plan, startDate || null);
                    doMsg(ok ? '📅 ICS сохранён' : '⚠️ Не удалось сохранить ICS');
                  }}
                  style={{ ...BTN, ...(isCombatPlanBlocked(plan) ? { opacity: 0.4 } : {}) }}
                  disabled={isCombatPlanBlocked(plan)}
                  title={isCombatPlanBlocked(plan) ? 'Сначала исправьте ошибки' : undefined}
                >
                  📅 План .ics
                </button>
                <button
                  type="button"
                  data-cb="plan-json"
                  onClick={async () => {
                    if (!plan) return;
                    const json = buildCombatPlanJson(plan);
                    try {
                      const outcome = await saveTextFileApk('combat-plan.json', json, 'application/json');
                      if (outcome !== 'failed') {
                        doMsg(shareOutcomeLabel(outcome));
                        return;
                      }
                    } catch {
                      /* fallback ниже */
                    }
                    try {
                      const outcome = await copyOrShareText(json, 'JSON плана');
                      doMsg(shareOutcomeLabel(outcome));
                    } catch {
                      doMsg('⚠ Не удалось сохранить JSON');
                    }
                  }}
                  style={{ ...BTN, minHeight: 44, ...(isCombatPlanBlocked(plan) ? { opacity: 0.4 } : {}) }}
                  disabled={isCombatPlanBlocked(plan)}
                  title={isCombatPlanBlocked(plan) ? 'Сначала исправьте ошибки' : undefined}
                >
                  🧾 JSON плана
                </button>
              </div>
              <Divider />
              <GroupHeading icon="📥" text="Импорт JSON плана" desc="Вставьте JSON плана — он загрузится в редактор" />
              <textarea
                data-cb="plan-json-input"
                aria-label="JSON плана для импорта"
                placeholder="Вставьте JSON плана…"
                value={jsonImportText}
                onChange={(e) => setJsonImportText(e.target.value)}
                style={{ ...INPUT, minHeight: 80, fontSize: 16, padding: '10px 12px', resize: 'vertical' }}
              />
              <button
                type="button"
                data-cb="plan-json-import"
                onClick={() => {
                  const text = jsonImportText;
                  const res = importCombatPlanJson(text);
                  if (!res.ok) {
                    doMsg('⚠ ' + res.error);
                    return;
                  }
                  loadCombatPlanIntoEditor(res.plan, '📥 План из JSON загружен');
                  setPlansTick((t) => t + 1);
                  setJsonImportText('');
                }}
                style={{ ...BTN_PRIMARY, minHeight: 44, width: '100%', marginTop: 8 }}
              >
                📥 Импортировать JSON
              </button>
              <div
                style={{
                  fontSize: 11,
                  color: TEXT_3,
                  background: 'var(--surface-subtle, rgba(255,255,255,0.045))',
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                <Highlight>Экспорт</Highlight> — библиотека программ · печать · ICS · CSV
              </div>
            </SectionCard>
          )}
          {renderNavRow(plan ? 'quality' : 'split', null)}
        </div>
      )}
    </div>
  );
};
