import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './arm-design.css';
import './arm-design-v2.css';
import type { ArmBuilderInput, ArmPlan } from '../../../engines/arm/arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import {
  buildArmPlanAsync,
  isArmBuildWorkerSupported,
  prewarmArmBuildWorker,
} from '../../../engines/arm/arm-build-async';
import { finalizeArmPlan } from '../../../engines/arm/arm-finalize.engine';
import { armPlanSnapshotId, refreshArmPlanSnapshot } from '../../../engines/arm/arm-plan-snapshot.engine';
import { attachArmExplanations } from '../../../engines/arm/arm-rationale.engine';
import { ARM_GLOSSARY } from '../../../engines/arm/arm-glossary';
import { buildArmQuickStartInput } from '../../../engines/arm/arm-compat';
import { getArmFeatureFlags } from '../../../engines/arm/arm-feature-flags';
import { migrateArmStorage } from '../../../engines/arm/arm-storage-migrations';
import { ARM_CYCLE_LIBRARY } from '../../../engines/arm/arm-cycle-library.engine';
import { ARM_SPLIT_PATTERNS } from '../../../engines/arm/arm-split-patterns';
import { loadArmMeasurements } from '../../../engines/arm/arm-measurements.store';
import { measurementsToArmBench } from '../../../engines/arm/arm-measurements.engine';
import { localIsoDate } from '../../../core/local-date';
import { ARM_MUSCLE_EN } from '../../../data/arm-programs-en';
import { ARM_EXERCISES } from '../../../core/exercise-catalog-arm';
import { ARM_READY_PROGRAMS } from '../../../engines/arm/arm-ready-programs';
import { ARM_METHODOLOGY_PRINCIPLES } from '../../../engines/arm/arm-methodology';
import { armPlanProgress, armPlanStats, formatArmIsoDateRu } from '../../../engines/arm/arm-plan-progress';
import { ArmKnowledgeHub } from './arm-knowledge-hub';
import { ArmExerciseLibraryV2 } from './arm-exercise-library-v2';
import { ArmRuleZonesAndAdvisor } from './arm-technique-advisor-card';
import { armTechniqueAdvisorForceFromSummary } from '../../../engines/arm/arm-technique-advisor.engine';
import { loadArmForceProfile, summarizeArmForceProfile } from '../../../engines/arm/arm-force-profile.engine';
import { clearPlannerApply, getPlannerApply, subscribePlannerApply, type PlannerApply } from './planner-bridge';
import { loadTrainingProfile } from './training-profile';
import { ArmAnnualTimelineV2 } from './arm-annual-timeline-v2';
import { ArmPedCard, ArmPedConsole, type ArmPedUiPatch } from './arm-ped-ui';
import { ArmPlanViewerV2 } from './arm-plan-viewer-v2';
import { ArmProgramLibraryV2 } from './arm-program-library-v2';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from './arm-v3-tools';
import { ArmClubRosterCard } from './arm-club-roster-card';
import { ArmMeasurementsCard, ArmMevV2Card, ArmPlateauCard, ArmRecalibrateCard } from './arm-advanced-cards';
import { ArmCheckinCard } from './arm-checkin-card';
import { ArmForceProfileCard } from './arm-force-profile-card';
import { ArmWorkMaxEditor } from './arm-workmax-editor';
import {
  ARM_DISC_RU,
  ARM_EQUIP_RU,
  ARM_GOAL_RU,
  ARM_GYM_RU,
  ARM_LEVEL_RU,
  ARM_LOAD_STRATEGY_RU,
  ARM_PED_STATUS_RU,
  ARM_TECH_RU,
  ARM_PHASE_RU,
  ARM_VOLUME_RU,
  ARM_VOLUME_HINT_RU,
  ARM_VOLUME_HINT_EN,
  ARM_LOAD_STRATEGY_HINT_RU,
  ARM_LOAD_STRATEGY_HINT_EN,
  ARM_RAMP_RU,
  armLocale,
  armRu,
  armT,
  formatIsoMonday,
} from './arm-labels-ru';
import {
  ArmErrorBoundary,
  ArmErrorState,
  ArmLoading,
  ArmModeSwitch,
  ArmNotice,
  ArmOfflinePill,
  ArmSheet,
  armScrollTop,
} from './arm-ui-states';
import { armL, armLDeep, armLocalize, armPick, getArmLang, useArmLang } from '../../../data/arm-i18n';

type Mode = 'fast' | 'standard' | 'pro';
type Screen = 'home' | 'library' | 'fast' | 'standard' | 'pro' | 'plan' | 'year' | 'exercises';

const LAST_PLAN_KEY = 'he_arm_last_plan';
const SAVED_PLAN_KEY = 'he_arm_plan_saved';
const BUILT_AT_KEY = 'he_arm_plan_built_at';
const MODE_KEY = 'he_arm_mode_v2';

function readLastPlan(): ArmPlan | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LAST_PLAN_KEY) || localStorage.getItem(SAVED_PLAN_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && Array.isArray(p.weeks) ? (p as ArmPlan) : null;
  } catch {
    return null;
  }
}

function readMode(): Mode {
  try {
    const m = typeof localStorage !== 'undefined' ? localStorage.getItem(MODE_KEY) : null;
    return m === 'fast' || m === 'pro' ? m : 'standard';
  } catch {
    return 'standard';
  }
}

function persistPlan(plan: ArmPlan): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const json = JSON.stringify(plan);
      localStorage.setItem(LAST_PLAN_KEY, json);
      localStorage.setItem(SAVED_PLAN_KEY, json);
      // Якорь недели 1 — локальная дата YYYY-MM-DD (потребители: конструктор, диагностика, backup-merge).
      localStorage.setItem(BUILT_AT_KEY, localIsoDate());
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('he-arm-plan-saved'));
    }
    return true;
  } catch {
    return false;
  }
}

function clearLastPlan() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LAST_PLAN_KEY);
      localStorage.removeItem(SAVED_PLAN_KEY);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('he-arm-plan-saved'));
    }
  } catch {
    /* ignore */
  }
}

function parseNumber(v: string): number | undefined {
  if (v === '' || v == null) return undefined;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

function ChipRow<T extends string>(props: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string; labelEn?: string }>;
  onChange: (v: T) => void;
  hint?: string;
}) {
  const locale = useArmLang();
  return (
    <div className="av2-field" role="group" aria-label={props.label}>
      <span className="av2-label">{props.label}</span>
      <div className="av2-row">
        {props.options.map((o) => (
          <button
            key={o.id}
            type="button"
            className="av2-chip"
            aria-pressed={props.value === o.id}
            onClick={() => props.onChange(o.id)}
          >
            {armPick(locale, o.label, o.labelEn ?? o.label)}
          </button>
        ))}
      </div>
      {props.hint ? <span className="av2-hint">{props.hint}</span> : null}
    </div>
  );
}

const DISC_OPTS = [
  { id: 'armwrestling', label: 'Армрестлинг', labelEn: 'Armwrestling' },
  { id: 'armlifting', label: 'Армлифтинг', labelEn: 'Armlifting' },
  { id: 'hybrid', label: 'Гибрид', labelEn: 'Hybrid' },
] as const;
const GOAL_OPTS = [
  { id: 'strength', label: 'Сила', labelEn: 'Strength' },
  { id: 'peaking', label: 'Пик к старту', labelEn: 'Meet peaking' },
  { id: 'hypertrophy', label: 'Гипертрофия', labelEn: 'Hypertrophy' },
  { id: 'endurance', label: 'Выносливость', labelEn: 'Endurance' },
  { id: 'maintenance', label: 'Поддержание', labelEn: 'Maintenance' },
] as const;
const LEVEL_OPTS = [
  { id: 'beginner', label: 'Новичок', labelEn: 'Beginner' },
  { id: 'intermediate', label: 'Средний', labelEn: 'Intermediate' },
  { id: 'advanced', label: 'Продвинутый', labelEn: 'Advanced' },
  { id: 'enhanced', label: 'На курсе', labelEn: 'Enhanced' },
] as const;
const TECH_OPTS = [
  { id: 'balanced', label: 'Баланс', labelEn: 'Balanced' },
  { id: 'hook', label: 'Hook', labelEn: 'Hook' },
  { id: 'toproll', label: 'Toproll', labelEn: 'Toproll' },
  { id: 'press', label: 'Press', labelEn: 'Press' },
] as const;
const GYM_OPTS = [
  { id: 'full_gym', label: 'Полный зал', labelEn: 'Full gym' },
  { id: 'home_minimal', label: 'Дом', labelEn: 'Home' },
  { id: 'travel', label: 'Минимум/поездка', labelEn: 'Minimal / travel' },
] as const;
const VOLUME_OPTS = [
  { id: 'mev', label: 'MEV (минимум)', labelEn: 'MEV (minimum)' },
  { id: 'mav', label: 'MAV (база)', labelEn: 'MAV (base)' },
  { id: 'mrv', label: 'MRV (максимум)', labelEn: 'MRV (maximum)' },
] as const;
const LOAD_OPTS = [
  { id: 'auto', label: 'Авто', labelEn: 'Auto' },
  { id: 'linear', label: 'Линейная', labelEn: 'Linear' },
  { id: 'double_progression', label: 'Двойная', labelEn: 'Double progression' },
  { id: 'wave', label: 'Волна', labelEn: 'Wave' },
  { id: 'mixed_weekly', label: 'Микс качеств', labelEn: 'Mixed qualities' },
  { id: 'rpe_based', label: 'RIR/RPE', labelEn: 'RIR / RPE' },
] as const;

const INJURY_PRESETS: Array<{
  id: string;
  label: string;
  labelEn: string;
  muscle: string;
  volumePct: number;
}> = [
  { id: 'elbow_med', label: 'Локоть (медиальный)', labelEn: 'Elbow (medial)', muscle: 'side_pressure', volumePct: 40 },
  {
    id: 'elbow_lat',
    label: 'Локоть (латеральный)',
    labelEn: 'Elbow (lateral)',
    muscle: 'wrist_extensors',
    volumePct: 50,
  },
  { id: 'wrist', label: 'Запястье', labelEn: 'Wrist', muscle: 'wrist_flexors', volumePct: 50 },
  { id: 'shoulder', label: 'Плечо', labelEn: 'Shoulder', muscle: 'shoulder_stab', volumePct: 60 },
  { id: 'biceps', label: 'Бицепс / сухожилие', labelEn: 'Biceps / tendon', muscle: 'biceps_long', volumePct: 50 },
  { id: 'fingers', label: 'Пальцы / связки', labelEn: 'Fingers / ligaments', muscle: 'grip_pinch', volumePct: 50 },
];

const EQUIP_CHIPS = ['dumbbell', 'cable', 'band', 'barbell', 'grip_tool', 'kettlebell', 'bodyweight'] as const;

const SPECIALIZATION_PRESETS: Array<{
  id: string;
  label: string;
  labelEn: string;
  hint: string;
  hintEn: string;
  patch: Partial<ArmBuilderInput>;
}> = [
  {
    id: 'toproll',
    label: 'Топролл',
    labelEn: 'Toproll',
    hint: 'Верх/пронация: стиль toproll, цель «Сила», слабые зоны — пронаторы и rising.',
    hintEn: 'Toproll: toproll style, goal "Strength", weak points — pronators and rising.',
    patch: { discipline: 'armwrestling', technique: 'toproll', goal: 'strength', weakPoints: ['pronators', 'risers'] },
  },
  {
    id: 'hook',
    label: 'Крюк (hook)',
    labelEn: 'Hook',
    hint: 'Крюк: стиль hook, цель «Сила», акцент на супинацию и сгибатели кисти.',
    hintEn: 'Hook: hook style, goal "Strength", focus on supination and wrist flexors.',
    patch: {
      discipline: 'armwrestling',
      technique: 'hook',
      goal: 'strength',
      weakPoints: ['supinators', 'wrist_flexors'],
    },
  },
  {
    id: 'press',
    label: 'Пресс',
    labelEn: 'Press',
    hint: 'Пресс: стиль press, цель «Сила», акцент на боковое давление.',
    hintEn: 'Press: press style, goal "Strength", focus on side pressure.',
    patch: { discipline: 'armwrestling', technique: 'press', goal: 'strength', weakPoints: ['side_pressure'] },
  },
  {
    id: 'armlifting',
    label: 'Армлифтинг RT+Axle',
    labelEn: 'Armlifting RT+Axle',
    hint: 'Армлифтинг: хват и снаряды, цель «Сила», акцент на поддержку и щипок.',
    hintEn: 'Armlifting: grip and implements, goal "Strength", focus on support and pinch.',
    patch: {
      discipline: 'armlifting',
      technique: 'balanced',
      goal: 'strength',
      weakPoints: ['grip_support', 'grip_pinch'],
    },
  },
  {
    id: 'tendon',
    label: 'Защита локтей',
    labelEn: 'Elbow protection',
    hint: 'Щадящий режим: поддержание, объём MEV, авто-делоад, ограничение по локтю/боковому давлению.',
    hintEn: 'Gentle mode: maintenance, MEV volume, auto-deload, elbow/side-pressure restriction.',
    patch: {
      discipline: 'armwrestling',
      goal: 'maintenance',
      volumeGoal: 'mev',
      autoDeload: true,
      injuries: [{ muscle: 'side_pressure', volumePct: 40 }],
    },
  },
  {
    id: 'peak4',
    label: 'Пик за 4 недели',
    labelEn: 'Peak in 4 weeks',
    hint: 'Короткий подводящий цикл: цель «Пик к старту», 4 недели, объём MEV, волновая прогрессия.',
    hintEn: 'Short peaking cycle: goal "Meet peaking", 4 weeks, MEV volume, wave progression.',
    patch: { goal: 'peaking', weeks: 4, volumeGoal: 'mev', loadStrategy: 'wave' },
  },
  {
    id: 'novice',
    label: 'Новичок с нуля',
    labelEn: 'Beginner from scratch',
    hint: 'Мягкий старт: 3 дня в неделю, 8 недель, минимальный объём, автоматическая прогрессия.',
    hintEn: 'Gentle start: 3 days per week, 8 weeks, minimum volume, automatic progression.',
    patch: {
      discipline: 'armwrestling',
      level: 'beginner',
      goal: 'strength',
      technique: 'balanced',
      weeks: 8,
      daysPerWeek: 3,
      volumeGoal: 'mev',
      loadStrategy: 'auto',
    },
  },
  {
    id: 'peak6',
    label: 'Турнир через 6 недель',
    labelEn: 'Competition in 6 weeks',
    hint: 'Подготовка к старту: 6 недель, 4 дня в неделю, база MAV и волновая нагрузка.',
    hintEn: 'Meet preparation: 6 weeks, 4 days per week, MAV base and wave loading.',
    patch: {
      goal: 'peaking',
      weeks: 6,
      daysPerWeek: 4,
      volumeGoal: 'mav',
      loadStrategy: 'wave',
    },
  },
];

function defaultForm(): Partial<ArmBuilderInput> {
  const base: Partial<ArmBuilderInput> = {
    discipline: 'armwrestling',
    goal: 'strength',
    level: 'intermediate',
    technique: 'balanced',
    weeks: 8,
    daysPerWeek: 4,
    patternId: 'auto',
    autoSplit: true,
    gymProfileId: 'full_gym',
    volumeGoal: 'mav',
    loadStrategy: 'auto',
    planStartWeek: formatIsoMonday(localIsoDate()),
  };
  try {
    const prof = loadTrainingProfile();
    if (prof) {
      if (prof.bodyWeight > 0) base.bodyWeightKg = prof.bodyWeight;
      if (prof.trainingYears >= 0) base.trainingYears = prof.trainingYears;
      if (prof.daysPerWeek >= 1 && prof.daysPerWeek <= 7) base.daysPerWeek = prof.daysPerWeek;
      if (prof.sleepHours > 0) base.sleepHours = prof.sleepHours;
      if (prof.stressLevel >= 0) base.stressLevel = prof.stressLevel;
    }
  } catch {
    /* профиль опционален */
  }
  try {
    const bench = measurementsToArmBench(loadArmMeasurements());
    if (bench && Object.keys(bench).length > 0) base.bench = bench as any;
  } catch {
    /* замеры опциональны */
  }
  return base;
}

/** Асинхронная сборка: `buildArmPlan` уходит в Worker (с безопасным sync-fallback),
 *  финализация/объяснения/снимок — детерминированно на главном потоке. */
async function buildFinalPlanAsync(input: ArmBuilderInput, withExplanations = true): Promise<ArmPlan> {
  const built = await buildArmPlanAsync(input);
  const finalized = finalizeArmPlan(built, { level: String(input.level || 'intermediate') });
  const withExp = withExplanations ? attachArmExplanations(finalized, input) : finalized;
  return refreshArmPlanSnapshot(withExp, String(input.level || 'intermediate')) as ArmPlan;
}

export function ArmPlannerV2(props: { onExit?: () => void; onOpenLegacy?: () => void }) {
  const locale = useArmLang();
  const t = (ru: string, en: string) => armPick(locale, ru, en);
  const [flags] = useState(() => getArmFeatureFlags());
  const [mode, setModeState] = useState<Mode>(() => (flags.armModes ? readMode() : 'standard'));
  const [screen, setScreen] = useState<Screen>('home');
  const [planOrigin, setPlanOrigin] = useState<Screen>('home');
  const [form, setForm] = useState<Partial<ArmBuilderInput>>(() => defaultForm());
  const [weeksDraft, setWeeksDraft] = useState<string>(() => String(form.weeks ?? 8));
  const [daysDraft, setDaysDraft] = useState<string>(() => String(form.daysPerWeek ?? 4));
  const [plan, setPlan] = useState<ArmPlan | null>(() => readLastPlan());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [bridgeBanner, setBridgeBanner] = useState<string | null>(null);
  const [libraryMeta, setLibraryMeta] = useState<{ warnings: string[]; diff: any[] } | null>(null);
  const [step, setStep] = useState(0);
  const [proTab, setProTab] = useState<
    'data' | 'generation' | 'ped' | 'plan' | 'library' | 'year' | 'export' | 'coach' | 'import' | 'backup'
  >('data');
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [knowledgeTab, setKnowledgeTab] = useState<'principles' | 'glossary'>('principles');
  const [planOpenWeek, setPlanOpenWeek] = useState<number | undefined>(undefined);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [standaloneActive, setStandaloneActive] = useState(false);
  const [proPattern, setProPattern] = useState('auto');
  // Диагностированные «мёртвые точки» из хаба (payload.weakPoints) — вход подсказки техники.
  const [advisorDeadPoints, setAdvisorDeadPoints] = useState<string[]>([]);
  const inFlightSaveRef = useRef(false);
  const buildSeqRef = useRef(0);

  const safePersistPlan = useCallback((next: ArmPlan): boolean => {
    inFlightSaveRef.current = true;
    const ok = persistPlan(next);
    setTimeout(() => {
      inFlightSaveRef.current = false;
    }, 0);
    return ok;
  }, []);

  useEffect(() => {
    try {
      migrateArmStorage();
    } catch {
      /* миграция не должна блокировать экран */
    }
    // Прогреваем worker сборки заранее (если платформа поддерживает Worker).
    try {
      prewarmArmBuildWorker();
    } catch {
      /* worker опционален — fallback синхронный */
    }
  }, []);

  useEffect(() => {
    armScrollTop();
  }, [screen]);

  // Синхронизация плана при внешних инъекциях/откатах из диагностических хабов.
  useEffect(() => {
    const onExternalSave = () => {
      if (inFlightSaveRef.current) return;
      const latest = readLastPlan();
      setPlan(latest);
    };
    window.addEventListener('he-arm-plan-saved', onExternalSave);
    return () => window.removeEventListener('he-arm-plan-saved', onExternalSave);
  }, []);

  // Потребление planner-bridge (слабые точки, боли, цикл, готовность из хабов диагностики).
  useEffect(() => {
    const handleBridge = (payload: PlannerApply | null) => {
      if (!payload) return;
      const p: any = payload;
      const lang = getArmLang();
      const zoneFallback = armL('зона из диагностики', 'diagnostic zone');
      const notes: string[] = [];
      const nextPatch: Partial<ArmBuilderInput> = {};
      if (payload.kind === 'arm_cycle' && p.cycleId) {
        nextPatch.cycleId = String(p.cycleId);
        const cyc: any = (ARM_CYCLE_LIBRARY as any[]).find((c) => c && c.id === p.cycleId);
        notes.push(
          armL(
            `цикл ${cyc?.name || armL('ARM (выбран в диагностике)', 'ARM (selected in diagnostics)')}`,
            `cycle ${cyc?.name || 'ARM (selected in diagnostics)'}`,
          ),
        );
      } else if (payload.kind === 'weakpoints') {
        if (Array.isArray(p.groups) && p.groups.length) {
          const valid = p.groups.filter((g: string) => (ARM_MUSCLES as readonly string[]).includes(g));
          if (valid.length) {
            nextPatch.weakPoints = valid.slice(0, 2);
            notes.push(
              `${armL('слабые зоны', 'weak points')}: ${valid
                .slice(0, 2)
                .map((m: string) => armPick(lang, ARM_MUSCLE_RU[m] || m, ARM_MUSCLE_EN[m] || m))
                .join(', ')}`,
            );
          }
        }
        if (Array.isArray(p.currentPain) && p.currentPain.length) {
          nextPatch.injuries = p.currentPain.map((m: string) => ({ muscle: String(m), volumePct: 50 }));
          notes.push(
            `${armL('боли', 'pain')}: ${p.currentPain
              .map((m: string) => armPick(lang, ARM_MUSCLE_RU[m] || zoneFallback, ARM_MUSCLE_EN[m] || zoneFallback))
              .join(', ')}`,
          );
        }
        if (Array.isArray(p.weakPoints) && p.weakPoints.length) {
          // мёртвые точки (ArmWeakPoint) — валидируются движком подсказки техники
          setAdvisorDeadPoints(
            (p.weakPoints as unknown[])
              .map((x) => String(x || '').trim())
              .filter((x) => x.length > 0 && x.length <= 40)
              .slice(0, 12),
          );
        }
      } else if (payload.kind === 'pri' && Number.isFinite(Number(p.volumeMult))) {
        nextPatch.recoveryMultOverride = Math.max(0.6, Math.min(1.5, Number(p.volumeMult)));
        notes.push(
          armL(`восстановление ×${nextPatch.recoveryMultOverride}`, `recovery ×${nextPatch.recoveryMultOverride}`),
        );
      } else if (payload.kind === 'deload') {
        nextPatch.autoDeload = true;
        notes.push(armL('авто-делоад', 'auto-deload'));
      } else if (payload.kind === 'volume' && p.sets) {
        notes.push(armL('объёмные рекомендации', 'volume recommendations'));
      } else {
        return;
      }
      if (Object.keys(nextPatch).length)
        setForm((prev) => {
          const next = { ...prev, ...nextPatch };
          // слабая зона приоритетнее: пересекающиеся «сильные стороны» снимаем
          if (Array.isArray(nextPatch.weakPoints) && Array.isArray(next.strongPoints)) {
            const weakSet = new Set(nextPatch.weakPoints.map(String));
            next.strongPoints = (next.strongPoints as string[]).filter((m) => !weakSet.has(m));
          }
          return next;
        });
      if (notes.length) {
        setBridgeBanner(
          `${armL('Применены данные из диагностики', 'Applied diagnostics data')}: ${notes.join(' · ')}.`,
        );
      }
      clearPlannerApply();
    };
    handleBridge(getPlannerApply());
    return subscribePlannerApply(handleBridge);
  }, []);

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  const setMode = useCallback((m: Mode) => setModeState(flags.armModes ? m : 'standard'), [flags.armModes]);
  const patch = useCallback((p: Partial<ArmBuilderInput>) => {
    setForm((prev) => {
      const next = { ...prev, ...p };
      // Слабая зона приоритетнее: при выборе слабой зоны снимаем её из сильных и наоборот.
      if (Array.isArray(p.weakPoints) && Array.isArray(next.strongPoints)) {
        const weakSet = new Set(p.weakPoints.map(String));
        next.strongPoints = (next.strongPoints as string[]).filter((m) => !weakSet.has(m));
      }
      if (Array.isArray(p.strongPoints) && Array.isArray(next.weakPoints)) {
        const strongSet = new Set(p.strongPoints.map(String));
        next.weakPoints = (next.weakPoints as string[]).filter((m) => !strongSet.has(m));
      }
      return next;
    });
    if (p.weeks != null) setWeeksDraft(String(p.weeks));
    if (p.daysPerWeek != null) setDaysDraft(String(p.daysPerWeek));
  }, []);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    [],
  );
  const flash = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const validate = (input: Partial<ArmBuilderInput>): string[] => {
    const out: string[] = [];
    const w = Number(input.weeks);
    const d = Number(input.daysPerWeek);
    if (!Number.isFinite(w) || w < 1 || w > 52) out.push(t('Недели: 1–52.', 'Weeks: 1–52.'));
    if (!Number.isFinite(d) || d < 1 || d > 7) out.push(t('Дней в неделю: 1–7.', 'Days per week: 1–7.'));
    if (!input.discipline) out.push(t('Выберите дисциплину.', 'Choose a discipline.'));
    if (!input.goal) out.push(t('Выберите цель.', 'Choose a goal.'));
    return out;
  };

  const runBuild = useCallback(
    (inputOverride?: ArmBuilderInput) => {
      const baseInput: ArmBuilderInput = (inputOverride || {
        ...(buildArmQuickStartInput(
          {
            discipline: form.discipline as any,
            goal: form.goal as any,
            level: form.level as any,
            technique: form.technique as any,
            weeks: form.weeks,
            daysPerWeek: form.daysPerWeek,
            gymProfileId: form.gymProfileId,
          },
          { ...form, mode, path: form.path || 'data' },
        ) as any),
      }) as ArmBuilderInput;
      const errs = validate(baseInput);
      if (errs.length) {
        setError(errs.join(' '));
        return;
      }
      setBusy(true);
      setError(null);
      const mySeq = ++buildSeqRef.current;
      const background = isArmBuildWorkerSupported();
      void (async () => {
        try {
          const next = await buildFinalPlanAsync({ ...baseInput, mode, inputVersion: 2 }, flags.armExplanations);
          if (buildSeqRef.current !== mySeq) return; // устаревшая сборка не перетирает новую
          const persisted = safePersistPlan(next);
          setPlan(next);
          setStandaloneActive(false);
          setLibraryMeta(null);
          setPlanOrigin(screen === 'home' ? 'home' : mode === 'pro' ? 'pro' : mode === 'fast' ? 'fast' : 'standard');
          setPlanOpenWeek(undefined);
          setScreen('plan');
          const sessions = next.weeks.reduce((a, w) => a + w.sessions.length, 0);
          const bgNote = background ? armL(' в фоне (worker)', ' in background (worker)') : '';
          const saveWarn = persisted
            ? ''
            : armL(' Внимание: не удалось сохранить план в Storage.', ' Warning: could not save the plan to Storage.');
          flash(
            t(
              `План собран${bgNote}: ${next.weeks.length} нед, ${sessions} сессий.${saveWarn}`,
              `Plan built${background ? ' in background (worker)' : ''}: ${next.weeks.length} wk, ${sessions} sessions.${persisted ? '' : ' Warning: could not save the plan to Storage.'}`,
            ),
          );
        } catch (e: any) {
          if (buildSeqRef.current === mySeq) setError(String(e?.message || e));
        } finally {
          if (buildSeqRef.current === mySeq) setBusy(false);
        }
      })();
    },
    [form, mode, screen, flash, flags, safePersistPlan, locale],
  );

  const runQuickSingleSession = useCallback(() => {
    setBusy(true);
    setError(null);
    const mySeq = ++buildSeqRef.current;
    void (async () => {
      try {
        const input = buildArmQuickStartInput(
          {
            discipline: form.discipline as any,
            goal: form.goal as any,
            level: form.level as any,
            technique: form.technique as any,
            weeks: 1,
            daysPerWeek: 1,
            gymProfileId: form.gymProfileId,
          },
          { ...form, weeks: 1, daysPerWeek: 1, mode: 'fast', path: 'data' },
        ) as ArmBuilderInput;
        const next = await buildFinalPlanAsync({ ...input, mode: 'fast', inputVersion: 2 }, flags.armExplanations);
        if (buildSeqRef.current !== mySeq) return;
        // Разовая тренировка не перезаписывает сохранённый основной план (как в BB-авто).
        setPlan(next);
        setStandaloneActive(true);
        setPlanOrigin('home');
        setPlanOpenWeek(undefined);
        setLibraryMeta(null);
        setScreen('plan');
        flash(
          t(
            'Разовая тренировка собрана: 1 день. Основной сохранённый план не изменён.',
            'One-off workout built: 1 day. The main saved plan was not changed.',
          ),
        );
      } catch (e: any) {
        if (buildSeqRef.current === mySeq) setError(String(e?.message || e));
      } finally {
        if (buildSeqRef.current === mySeq) setBusy(false);
      }
    })();
  }, [form, flags, flash, locale]);

  const applyPlanCore = useCallback(
    (p: ArmPlan, message: string, origin: Screen = 'home') => {
      let next = p;
      let enriched = false;
      if (flags.armExplanations) {
        const hasExplanations = Array.isArray((next as any).explanations) && (next as any).explanations.length > 0;
        let firstExercise: any = null;
        for (const wk of next.weeks || []) {
          for (const sess of wk.sessions || []) {
            if (Array.isArray(sess.exercises) && sess.exercises.length) {
              firstExercise = sess.exercises[0];
              break;
            }
          }
          if (firstExercise) break;
        }
        const hasRationaleRefs =
          !firstExercise || (Array.isArray(firstExercise.rationaleRefs) && firstExercise.rationaleRefs.length > 0);
        if (!hasExplanations || !hasRationaleRefs) {
          try {
            next = attachArmExplanations(next, (next as any).inputSnapshot || undefined);
            enriched = true;
          } catch {
            /* объяснения не должны блокировать применение программы */
          }
        }
      }
      const needsRefresh =
        enriched ||
        !(next as any).validation ||
        !(next as any).planSnapshotId ||
        (next as any).planSnapshotId !== armPlanSnapshotId(next);
      if (needsRefresh) {
        try {
          const level = String((next as any).level || (next as any).inputSnapshot?.level || 'intermediate');
          next = refreshArmPlanSnapshot(next, level) as ArmPlan;
        } catch {
          /* валидация опциональна */
        }
      }
      const persisted = safePersistPlan(next);
      setPlan(next);
      setStandaloneActive(false);
      setPlanOrigin(origin);
      setPlanOpenWeek(undefined);
      setScreen('plan');
      flash(
        persisted
          ? message
          : t(
              `${message} Внимание: не удалось сохранить план в Storage.`,
              `${message} Warning: could not save the plan to Storage.`,
            ),
      );
    },
    [flash, flags, safePersistPlan, locale],
  );
  const applyProgramPlan = useCallback(
    (p: ArmPlan, _program?: any, meta?: { warnings?: string[]; diff?: any[] }) => {
      setLibraryMeta(
        meta && (meta.warnings?.length || meta.diff?.length)
          ? { warnings: meta.warnings || [], diff: meta.diff || [] }
          : null,
      );
      applyPlanCore(p, t('Готовая программа собрана.', 'Ready-made program compiled.'), 'library');
    },
    [applyPlanCore, locale],
  );

  const applyPedPatch = useCallback((p: ArmPedUiPatch) => {
    setForm((prev) => ({
      ...prev,
      pedContext: p.courseIntensity ? { ...(p.pedContext || {}), courseIntensity: p.courseIntensity } : p.pedContext,
      pedStatus: p.pedStatus,
      pharmaPhase: p.pharmaPhase,
      linkedSubstances: p.linkedSubstances,
    }));
  }, []);

  const activePlan = plan;
  // Подсказка техники: относительный профиль силы по хватам (если есть согласие и замеры).
  const armAdvisorForceProfile = useMemo(() => {
    try {
      return armTechniqueAdvisorForceFromSummary(summarizeArmForceProfile(loadArmForceProfile()));
    } catch {
      /* профиль силы недоступен — подсказка техники работает без него */
      return undefined;
    }
  }, []);
  const activePlanProgress = useMemo(() => armPlanProgress(activePlan, localIsoDate()), [activePlan]);
  const activePlanStats = useMemo(() => armPlanStats(activePlan), [activePlan]);
  const openPlanAtCurrent = useCallback(() => {
    setPlanOpenWeek(activePlanProgress.currentWeek ?? undefined);
    setPlanOrigin('home');
    setScreen('plan');
  }, [activePlanProgress.currentWeek]);
  const libraryProfile = {
    goal: form.goal ? String(form.goal) : undefined,
    level: form.level ? String(form.level) : undefined,
    technique: form.technique ? String(form.technique) : undefined,
    weeks: Number(form.weeks) || undefined,
    discipline: form.discipline ? String(form.discipline) : undefined,
    daysPerWeek: Number(form.daysPerWeek) || undefined,
    equipment: Array.isArray((form as any).equipment)
      ? ((form as any).equipment as unknown[]).map((x) => String(x)).filter(Boolean)
      : undefined,
    gymProfileId:
      form.gymProfileId === 'full_gym' || form.gymProfileId === 'home_minimal' || form.gymProfileId === 'travel'
        ? form.gymProfileId
        : undefined,
    injuries: Array.isArray(form.injuries)
      ? (form.injuries as unknown[])
          .map((x: any) => (typeof x === 'string' ? x : String(x?.muscle || x?.type || x?.id || '')))
          .filter(Boolean)
      : undefined,
    weakPoints: Array.isArray(form.weakPoints)
      ? (form.weakPoints as unknown[]).map((x) => String(x)).filter(Boolean)
      : undefined,
    sex: form.sex === 'female' ? ('female' as const) : form.sex === 'male' ? ('male' as const) : undefined,
    ageYears: Number(form.ageYears) || undefined,
    maxSessionMinutes: Number(form.maxSessionMinutes) || undefined,
    workMax:
      (form as any).workMax && typeof (form as any).workMax === 'object'
        ? ((form as any).workMax as Record<string, number>)
        : undefined,
    bench:
      (form as any).bench && typeof (form as any).bench === 'object'
        ? ((form as any).bench as Record<string, number>)
        : undefined,
  };
  const proInput = (): ArmBuilderInput => {
    const wm =
      (form as any).workMax && typeof (form as any).workMax === 'object'
        ? ((form as any).workMax as Record<string, number>)
        : {};
    const bench =
      (form as any).bench && typeof (form as any).bench === 'object'
        ? ((form as any).bench as Record<string, number>)
        : {};
    const peaks = Array.isArray(form.peaks) ? (form.peaks as any[]) : [];
    const input: any = {
      ...form,
      patternId: proPattern || form.patternId || 'auto',
      autoSplit: (proPattern || 'auto') === 'auto',
      ...(Object.keys(wm).length ? { workMax: wm } : {}),
      ...(Object.keys(bench).length ? { bench } : {}),
      ...(Array.isArray(peaks) && peaks.length ? { peaks } : {}),
      mode: 'pro',
      path: form.path || 'data',
      inputVersion: 2,
    };
    return input as ArmBuilderInput;
  };

  const renderHome = () => {
    const pr = activePlanProgress;
    const st = activePlanStats;
    const principledWithCitation = ARM_METHODOLOGY_PRINCIPLES.filter((p) => /PMID|DOI|doi/i.test(p.source)).length;
    const progressLine =
      pr.status === 'active'
        ? t(
            `Идёт неделя ${pr.currentWeek} из ${st.weeks}${
              pr.weekPhase ? ` · ${armL(armRu(ARM_PHASE_RU, pr.weekPhase))}` : ''
            }`,
            `Week ${pr.currentWeek} of ${st.weeks}${
              pr.weekPhase ? ` · ${armL(armRu(ARM_PHASE_RU, pr.weekPhase))}` : ''
            }`,
          )
        : pr.status === 'before' && pr.daysUntilStart != null
          ? t(
              `Старт ${formatArmIsoDateRu(pr.startIso)} · через ${pr.daysUntilStart} дн.`,
              `Starts ${formatArmIsoDateRu(pr.startIso)} · in ${pr.daysUntilStart} ${pr.daysUntilStart === 1 ? 'day' : 'days'}`,
            )
          : pr.status === 'completed'
            ? t('План завершён — можно собрать новый цикл', 'Plan completed — you can build a new cycle')
            : t('Дата старта не задана', 'Start date not set');
    const openBuilder = () => setScreen(mode === 'fast' ? 'fast' : mode === 'pro' ? 'pro' : 'standard');
    return (
      <div data-arm="v2-home">
        <section className="av2-hero" aria-label={t('Обзор ARM-планировщика', 'ARM planner overview')}>
          <div className="av2-hero-main">
            <span className="av2-kicker">
              {t('ARM-планировщик · армрестлинг и армлифтинг', 'ARM planner · armwrestling and armlifting')}
            </span>
            <h1 className="av2-title av2-hero-title">
              {t('План под твой стиль на столе', 'A plan for your table style')}
            </h1>
            <p className="av2-sub av2-hero-sub">
              {t(
                'Готовые программы или генерация по твоим данным: объём, прогрессия, восстановление, ПЭД-контекст, объяснения с источниками и запуск в календарь. Всё считается локально и работает офлайн.',
                'Ready-made programs or generation from your data: volume, progression, recovery, PED context, explanations with sources and calendar launch. Everything is computed locally and works offline.',
              )}
            </p>
            <div className="av2-hero-actions">
              <button type="button" className="av2-btn av2-btn-primary" onClick={openBuilder}>
                {t('Собрать план по данным', 'Build a plan from my data')}
              </button>
              {flags.armReadyPrograms ? (
                <button type="button" className="av2-btn" onClick={() => setScreen('library')}>
                  {t('Готовые программы', 'Ready-made programs')}
                </button>
              ) : null}
            </div>
            <div className="av2-row">
              <ArmOfflinePill />
              {flags.armModes ? <ArmModeSwitch value={mode} onChange={setMode} /> : null}
            </div>
            <p className="av2-hint">
              {mode === 'fast'
                ? t('Быстрый режим: 6–10 ответов и план сразу.', 'Fast mode: 6–10 answers and a plan right away.')
                : mode === 'pro'
                  ? t(
                      'Про-режим: все параметры, диагностика, ПЭД-контекст, год и экспорт.',
                      'Pro mode: all settings, diagnostics, PED context, year and export.',
                    )
                  : t(
                      'Обычный режим: 5 понятных шагов без лишних полей.',
                      'Standard mode: 5 clear steps with no extra fields.',
                    )}
            </p>
          </div>
          <div className="av2-hero-side" data-arm="v2-home-stats">
            <div className="av2-stat">
              <div className="av2-stat-val">{ARM_READY_PROGRAMS.length}</div>
              <div className="av2-cap">{t('готовых программ', 'ready-made programs')}</div>
            </div>
            <div className="av2-stat">
              <div className="av2-stat-val">{ARM_EXERCISES.length}</div>
              <div className="av2-cap">{t('упражнений с инструкциями', 'exercises with instructions')}</div>
            </div>
            <div className="av2-stat">
              <div className="av2-stat-val">{ARM_METHODOLOGY_PRINCIPLES.length}</div>
              <div className="av2-cap">
                {t(
                  `принципов методики · ${principledWithCitation} с PMID/DOI`,
                  `methodology principles · ${principledWithCitation} with PMID/DOI`,
                )}
              </div>
            </div>
            <div className="av2-stat">
              <div className="av2-stat-val">{ARM_GLOSSARY.length}</div>
              <div className="av2-cap">{t('терминов в глоссарии', 'glossary terms')}</div>
            </div>
          </div>
        </section>
        {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
        {bridgeBanner ? (
          <ArmNotice tone="info">
            <div className="av2-row av2-row-between">
              <span>{bridgeBanner}</span>
              <div className="av2-row">
                <button type="button" className="av2-btn av2-btn-primary" disabled={busy} onClick={() => runBuild()}>
                  {t('Пересобрать план', 'Rebuild plan')}
                </button>
                <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setBridgeBanner(null)}>
                  {t('Скрыть', 'Hide')}
                </button>
              </div>
            </div>
          </ArmNotice>
        ) : null}

        {activePlan ? (
          <div className="av2-card av2-plan-card" data-arm="v2-continue">
            <div className="av2-row av2-row-between av2-plan-head">
              <div style={{ minWidth: 0 }}>
                <span className="av2-badge av2-badge-ok">
                  {standaloneActive
                    ? t(
                        'Разовая тренировка · не перезаписывает основной план',
                        'One-off workout · does not overwrite the main plan',
                      )
                    : t('Мой план', 'My plan')}
                </span>
                <h2 className="av2-card-title" style={{ marginTop: 6 }}>
                  {t(`${st.weeks} нед`, `${st.weeks} wk`)} · {armL(armRu(ARM_GOAL_RU, activePlan.goal))} ·{' '}
                  {armL(armRu(ARM_TECH_RU, activePlan.technique))}
                </h2>
                <p className="av2-sub">
                  {armL(armRu(ARM_DISC_RU, activePlan.discipline))} · {progressLine}
                </p>
              </div>
              <div className="av2-actions">
                <button type="button" className="av2-btn av2-btn-primary" onClick={openPlanAtCurrent}>
                  {pr.status === 'active'
                    ? t(`Продолжить · неделя ${pr.currentWeek}`, `Continue · week ${pr.currentWeek}`)
                    : t('Открыть план', 'Open plan')}
                </button>
                <button
                  type="button"
                  className="av2-btn av2-btn-ghost"
                  onClick={() => {
                    setPlanOrigin('home');
                    setPlanOpenWeek(undefined);
                    setScreen('plan');
                  }}
                >
                  {t('Открыть план', 'Open plan')}
                </button>
                <button
                  type="button"
                  className="av2-btn av2-btn-ghost"
                  onClick={() => {
                    if (standaloneActive) {
                      setStandaloneActive(false);
                      setPlan(readLastPlan());
                    } else {
                      clearLastPlan();
                      setPlan(null);
                    }
                  }}
                >
                  {t('Скрыть', 'Hide')}
                </button>
              </div>
            </div>
            <div className="av2-stat-grid av2-stat-grid-4">
              <div className="av2-stat">
                <div className="av2-stat-val">{st.totalSessions}</div>
                <div className="av2-cap">{t('сессий', 'sessions')}</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">{st.totalSets}</div>
                <div className="av2-cap">{t('сетов всего', 'total sets')}</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">
                  {st.peakWeek != null ? `${t('Н', 'W')}${st.peakWeek}` : '—'} · {st.peakSets}
                </div>
                <div className="av2-cap">{t('пик объёма', 'peak volume')}</div>
              </div>
              <div className="av2-stat">
                <div className="av2-stat-val">{st.avgSessionMinutes != null ? `${st.avgSessionMinutes}′` : '—'}</div>
                <div className="av2-cap">{t('средняя сессия', 'average session')}</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="av2-card av2-start-card" data-arm="v2-start-empty">
            <h2 className="av2-card-title">{t('С чего начать', 'Where to start')}</h2>
            <ol className="av2-steps-list">
              <li>
                <strong>{t('Выбери путь:', 'Choose a path:')}</strong>{' '}
                {t(
                  'готовая программа из библиотеки или сборка по твоим данным.',
                  'a ready-made program from the library or a build from your data.',
                )}
              </li>
              <li>
                <strong>{t('Проверь параметры:', 'Check the parameters:')}</strong>{' '}
                {t(
                  'цель, стиль, дни, оборудование, ограничения по локтю/кисти.',
                  'goal, style, days, equipment, elbow/wrist restrictions.',
                )}
              </li>
              <li>
                <strong>{t('Получи план:', 'Get the plan:')}</strong>{' '}
                {t(
                  'недели, дни, сеты/повторы/RIR, объяснения и источники — можно отправить в календарь и экспортировать.',
                  'weeks, days, sets/reps/RIR, explanations and sources — you can send it to the calendar and export it.',
                )}
              </li>
            </ol>
            <div className="av2-row">
              <button type="button" className="av2-btn av2-btn-primary" onClick={() => setScreen('fast')}>
                {t('Быстрый старт · 6 вопросов', 'Quick start · 6 questions')}
              </button>
              <button type="button" className="av2-btn" onClick={() => setScreen('standard')}>
                {t('Пошаговый мастер', 'Step-by-step wizard')}
              </button>
            </div>
          </div>
        )}

        <div className="av2-section-head">
          <h2 className="av2-section-title">{t('Два пути к плану', 'Two paths to a plan')}</h2>
          <span className="av2-cap">
            {t(
              'Оба пути дают единый план с проверками безопасности',
              'Both paths produce a single plan with safety checks',
            )}
          </span>
        </div>
        <div className="av2-grid2">
          {flags.armReadyPrograms ? (
            <button
              type="button"
              className="av2-path-card"
              data-arm="v2-path-ready"
              onClick={() => setScreen('library')}
            >
              <span className="av2-path-title">{t('Готовые программы', 'Ready-made programs')}</span>
              <span className="av2-sub">
                {t(
                  `${ARM_READY_PROGRAMS.length} полные программы: армрестлинг, армлифтинг, гибрид и special. Фильтры, сравнение, «точно» или «адаптировать» под условия.`,
                  `${ARM_READY_PROGRAMS.length} full programs: armwrestling, armlifting, hybrid and special. Filters, comparison, "faithful" or "adapt" to your conditions.`,
                )}
              </span>
              <span className="av2-row" style={{ gap: 6 }}>
                <span className="av2-badge av2-badge-info">{t('Путь A · библиотека', 'Path A · library')}</span>
                <span className="av2-badge">{t('4–12 недель', '4–12 weeks')}</span>
                <span className="av2-badge">{t('2–6 дней/нед', '2–6 days/wk')}</span>
              </span>
            </button>
          ) : null}
          <button type="button" className="av2-path-card" data-arm="v2-path-data" onClick={openBuilder}>
            <span className="av2-path-title">{t('Собрать по моим данным', 'Build from my data')}</span>
            <span className="av2-sub">
              {mode === 'pro'
                ? t(
                    'Все параметры, диагностика, ПЭД-контекст и годовой план — в Про-режиме.',
                    'All settings, diagnostics, PED context and annual plan — in Pro mode.',
                  )
                : t(
                    'Цель, стиль, условия, объём и восстановление → персональный план с пояснениями.',
                    'Goal, style, conditions, volume and recovery → a personal plan with explanations.',
                  )}
            </span>
            <span className="av2-row" style={{ gap: 6 }}>
              <span className="av2-badge av2-badge-ok">{t('Путь B · генерация', 'Path B · generation')}</span>
              <span className="av2-badge">
                {st.weeks
                  ? t(`${st.weeks} нед в плане`, `${st.weeks} wk in plan`)
                  : t('8 недель по умолчанию', '8 weeks by default')}
              </span>
            </span>
          </button>
        </div>

        <div className="av2-card av2-card-tight" data-arm="v2-presets">
          <div className="av2-row av2-row-between" style={{ marginBottom: 8 }}>
            <div>
              <strong>{t('Быстрые пресеты', 'Quick presets')}</strong>
              <p className="av2-sub" style={{ margin: 0 }}>
                {t(
                  'Один клик — параметры подставились, дальше можно проверить и собрать.',
                  'One click fills in the parameters; then you can review and build.',
                )}
              </p>
            </div>
            <button type="button" className="av2-btn" onClick={runQuickSingleSession}>
              {t('⚡ Разовая тренировка', '⚡ One-off workout')}
            </button>
          </div>
          <div className="av2-preset-grid">
            {SPECIALIZATION_PRESETS.map((pr2) => {
              const presetLabel = armPick(locale, pr2.label, pr2.labelEn);
              const presetHint = armPick(locale, pr2.hint, pr2.hintEn);
              return (
                <button
                  key={pr2.id}
                  type="button"
                  className="av2-preset-card"
                  aria-pressed={activePreset === pr2.id}
                  data-arm="v2-preset"
                  onClick={() => {
                    patch(pr2.patch);
                    setActivePreset(pr2.id);
                    if (mode !== 'pro') setMode('standard');
                    setStep(0);
                    setScreen(mode === 'pro' ? 'pro' : 'standard');
                    flash(
                      t(
                        `Пресет «${presetLabel}» применён: ${presetHint}`,
                        `Preset "${presetLabel}" applied: ${presetHint}`,
                      ),
                    );
                  }}
                >
                  <span className="av2-preset-title">{presetLabel}</span>
                  <span className="av2-preset-hint">{presetHint}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="av2-card av2-card-tight">
          <div className="av2-row av2-row-between" style={{ marginBottom: 8 }}>
            <strong>{t('База знаний и инструменты', 'Knowledge base and tools')}</strong>
            <span className="av2-cap">{t('Офлайн · без телеметрии', 'Offline · no telemetry')}</span>
          </div>
          <div className="av2-tool-grid">
            <button
              type="button"
              className="av2-tool-card"
              data-arm="v2-open-exercises"
              onClick={() => setScreen('exercises')}
            >
              <span className="av2-tool-title">{t('Упражнения', 'Exercises')}</span>
              <span className="av2-tool-sub">
                {t(
                  `${ARM_EXERCISES.length} упражнений с техникой и безопасностью`,
                  `${ARM_EXERCISES.length} exercises with technique and safety`,
                )}
              </span>
            </button>
            <button
              type="button"
              className="av2-tool-card"
              data-arm="v2-open-knowledge"
              onClick={() => {
                setKnowledgeTab('principles');
                setKnowledgeOpen(true);
              }}
            >
              <span className="av2-tool-title">{t('Методика и источники', 'Methodology and sources')}</span>
              <span className="av2-tool-sub">
                {t(
                  `${ARM_METHODOLOGY_PRINCIPLES.length} принципов · ${principledWithCitation} с PMID/DOI`,
                  `${ARM_METHODOLOGY_PRINCIPLES.length} principles · ${principledWithCitation} with PMID/DOI`,
                )}
              </span>
            </button>
            <button type="button" className="av2-tool-card" onClick={() => setScreen('year')}>
              <span className="av2-tool-title">{t('Годовой план', 'Annual plan')}</span>
              <span className="av2-tool-sub">
                {t('Пики, блоки и календарь на сезон', 'Peaks, blocks and a season calendar')}
              </span>
            </button>
            <button
              type="button"
              className="av2-tool-card"
              onClick={() => setGlossaryOpen(true)}
              data-arm="v2-open-glossary"
            >
              <span className="av2-tool-title">{t('Словарь и термины', 'Glossary and terms')}</span>
              <span className="av2-tool-sub">
                {t(`${ARM_GLOSSARY.length} терминов простыми словами`, `${ARM_GLOSSARY.length} terms in plain words`)}
              </span>
            </button>
            {props.onOpenLegacy ? (
              <button type="button" className="av2-tool-card" onClick={props.onOpenLegacy}>
                <span className="av2-tool-title">{t('Классический конструктор', 'Classic constructor')}</span>
                <span className="av2-tool-sub">{t('Старый расширенный мастер ARM', 'Legacy extended ARM wizard')}</span>
              </button>
            ) : null}
            {props.onExit ? (
              <button type="button" className="av2-tool-card" onClick={props.onExit}>
                <span className="av2-tool-title">{t('Выйти', 'Exit')}</span>
                <span className="av2-tool-sub">{t('Вернуться к выбору трека', 'Return to track selection')}</span>
              </button>
            ) : null}
          </div>
        </div>
        <p className="av2-cap av2-footnote">
          {t(
            'Честно: план — тренировочная методика, а не медицинское назначение. Дозировки препаратов не назначаются; уровни доказательности указаны у принципов. При острой боли остановитесь и обратитесь к врачу.',
            'Honest note: the plan is a training methodology, not a medical prescription. Drug dosages are not prescribed; evidence levels are shown next to the principles. Stop and consult a doctor if you have acute pain.',
          )}
        </p>
      </div>
    );
  };

  const renderFast = () => {
    const weeksN = Number(form.weeks) || 8;
    const daysN = Number(form.daysPerWeek) || 4;
    return (
      <div data-arm="v2-fast">
        <div className="av2-header">
          <div>
            <h2 className="av2-title">{t('Быстрый старт', 'Quick start')}</h2>
            <p className="av2-sub">
              {t(
                '6–10 ответов — и план. Поля из профиля уже подставлены; остальное можно поправить ниже.',
                '6–10 answers and you get a plan. Profile fields are pre-filled; you can adjust the rest below.',
              )}
            </p>
          </div>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
            {t('← На главную', '← Home')}
          </button>
        </div>
        {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
        {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
        <div className="av2-card">
          <div className="av2-grid2">
            <ChipRow
              label={t('Дисциплина', 'Discipline')}
              value={String(form.discipline || 'armwrestling') as any}
              options={DISC_OPTS as any}
              onChange={(v) => patch({ discipline: v })}
              hint={t(
                'Армрестлинг — стол и тяга; армлифтинг — хват и снаряды; гибрид — оба качества.',
                'Armwrestling — table and pulling; armlifting — grip and implements; hybrid — both qualities.',
              )}
            />
            <ChipRow
              label={t('Стиль/техника', 'Style/technique')}
              value={String(form.technique || 'balanced') as any}
              options={TECH_OPTS as any}
              onChange={(v) => patch({ technique: v })}
              hint={t(
                'Под какой вектор на столе подбирать упражнения и акценты.',
                'Which table vector to pick exercises and emphasis for.',
              )}
            />
            <ChipRow
              label={t('Цель', 'Goal')}
              value={String(form.goal || 'strength') as any}
              options={GOAL_OPTS as any}
              onChange={(v) => patch({ goal: v })}
              hint={t(
                'Пик к старту добавляет подводящие недели и тейпер.',
                'Meet peaking adds lead-in weeks and a taper.',
              )}
            />
            <ChipRow
              label={t('Уровень', 'Level')}
              value={String(form.level || 'intermediate') as any}
              options={LEVEL_OPTS as any}
              onChange={(v) => patch({ level: v })}
              hint={t(
                'От уровня зависят объём, сложность упражнений и скорость прогрессии.',
                'Volume, exercise difficulty and progression speed depend on the level.',
              )}
            />
          </div>
          <div className="av2-grid3" style={{ marginTop: 12 }}>
            <label className="av2-field">
              <span className="av2-label">{t('Недель (1–52)', 'Weeks (1–52)')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={weeksDraft}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                  setWeeksDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && n >= 1 && n <= 52) setForm((prev) => ({ ...prev, weeks: n }));
                }}
                onBlur={() => {
                  const n = Math.max(1, Math.min(52, Math.round(Number(weeksDraft) || Number(form.weeks) || 8)));
                  setWeeksDraft(String(n));
                  setForm((prev) => ({ ...prev, weeks: n }));
                }}
                aria-label={t('Недель', 'Weeks')}
              />
              <span className="av2-row" style={{ gap: 6 }}>
                {[4, 6, 8, 12].map((w) => (
                  <button
                    key={w}
                    type="button"
                    className="av2-chip av2-chip-sm"
                    aria-pressed={weeksN === w}
                    onClick={() => patch({ weeks: w })}
                  >
                    {t(`${w} нед`, `${w} wk`)}
                  </button>
                ))}
              </span>
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Дней в неделю (1–7)', 'Days per week (1–7)')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={daysDraft}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 1);
                  setDaysDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && n >= 1 && n <= 7) setForm((prev) => ({ ...prev, daysPerWeek: n }));
                }}
                onBlur={() => {
                  const n = Math.max(1, Math.min(7, Math.round(Number(daysDraft) || Number(form.daysPerWeek) || 3)));
                  setDaysDraft(String(n));
                  setForm((prev) => ({ ...prev, daysPerWeek: n }));
                }}
                aria-label={t('Дней в неделю', 'Days per week')}
              />
              <span className="av2-row" style={{ gap: 6 }}>
                {[2, 3, 4, 5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="av2-chip av2-chip-sm"
                    aria-pressed={daysN === d}
                    onClick={() => patch({ daysPerWeek: d })}
                  >
                    {t(`${d} дн`, `${d} days`)}
                  </button>
                ))}
              </span>
            </label>
            <label className="av2-field">
              <span className="av2-label">
                {t('Лимит времени сессии, мин (0 = без лимита)', 'Session time limit, min (0 = no limit)')}
              </span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.maxSessionMinutes ?? 0)}
                onChange={(e) => {
                  const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                  patch({ maxSessionMinutes: n > 0 ? n : undefined });
                }}
                aria-label={t('Лимит времени сессии', 'Session time limit')}
              />
              <span className="av2-row" style={{ gap: 6 }}>
                {[45, 60, 75, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="av2-chip av2-chip-sm"
                    aria-pressed={Number(form.maxSessionMinutes || 0) === m}
                    onClick={() => patch({ maxSessionMinutes: m })}
                  >
                    {t(`${m} мин`, `${m} min`)}
                  </button>
                ))}
              </span>
            </label>
          </div>
          <div style={{ marginTop: 12 }}>
            <ChipRow
              label={t('Оборудование', 'Equipment')}
              value={String(form.gymProfileId || 'full_gym') as any}
              options={GYM_OPTS as any}
              onChange={(v) => patch({ gymProfileId: v })}
              hint={t(
                'Дом и поездка автоматически убирают упражнения, которым нужно больше инвентаря.',
                'Home and travel automatically remove exercises that need more equipment.',
              )}
            />
          </div>
          <div className="av2-summary-card" role="status" data-arm="v2-fast-summary">
            <div className="av2-summary-title">{t('Что будет собрано', 'What will be built')}</div>
            <div>
              {armL(armRu(ARM_DISC_RU, form.discipline || 'armwrestling'))} · {armL(armRu(ARM_TECH_RU, form.technique))}{' '}
              · {armL(armRu(ARM_GOAL_RU, form.goal))} · {armL(armRu(ARM_LEVEL_RU, form.level))}
            </div>
            <div>
              {t(
                `${weeksN} нед × ${daysN} дн = ${weeksN * daysN} сессий`,
                `${weeksN} wk × ${daysN} days = ${weeksN * daysN} sessions`,
              )}{' '}
              · {armL(armRu(ARM_GYM_RU, form.gymProfileId || 'full_gym'))}
              {form.maxSessionMinutes ? ` · ≤${form.maxSessionMinutes} ${t('мин', 'min')}` : ''}
            </div>
            <div className="av2-hint">
              {t(
                'Проверки безопасности, восстановление, объём и объяснения работают так же, как в «Обычном» и «Про».',
                'Safety checks, recovery, volume and explanations work the same as in "Standard" and "Pro".',
              )}
            </div>
          </div>
          {busy ? <ArmLoading text={t('Собираем быстрый план…', 'Building the quick plan…')} /> : null}
          <div className="av2-footer-cta">
            <button type="button" className="av2-btn av2-btn-primary" disabled={busy} onClick={() => runBuild()}>
              {t('Собрать план', 'Build plan')}
            </button>
            <button type="button" className="av2-btn" onClick={() => setScreen('standard')}>
              {t('Открыть Обычный', 'Open Standard')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderStandard = () => {
    const steps = [
      t('Цель и формат', 'Goal and format'),
      t('Атлет и условия', 'Athlete and conditions'),
      t('Объём и прогрессия', 'Volume and progression'),
      t('Фарма-контекст', 'Pharma context'),
      t('Сборка', 'Assembly'),
    ];
    const errs = validate(form);
    return (
      <div data-arm="v2-standard">
        <div className="av2-header">
          <div>
            <h2 className="av2-title">
              {t(`Обычный режим · шаг ${step + 1}/5`, `Standard mode · step ${step + 1}/5`)}
            </h2>
            <p className="av2-sub">{steps[step]}</p>
          </div>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
            {t('← На главную', '← Home')}
          </button>
        </div>
        <div className="av2-tabs av2-scroll-row" role="tablist" aria-label={t('Шаги мастера', 'Wizard steps')}>
          {steps.map((s, i) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={i === step}
              className="av2-tab"
              onClick={() => setStep(i)}
            >
              {i + 1}. {s}
            </button>
          ))}
        </div>
        <p className="av2-hint av2-wizard-note">
          {t(
            `Шаг ${step + 1} из ${steps.length}: ${steps[step]}. Параметры сохраняются при переходе между шагами; объём и прогрессия объясняются на шаге 3.`,
            `Step ${step + 1} of ${steps.length}: ${steps[step]}. Parameters are kept between steps; volume and progression are explained in step 3.`,
          )}
        </p>
        {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
        {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
        {errs.length ? <ArmNotice tone="warn">{errs.join(' ')}</ArmNotice> : null}

        {step === 0 ? (
          <div className="av2-card">
            <div className="av2-grid2">
              <ChipRow
                label={t('Дисциплина', 'Discipline')}
                value={String(form.discipline || 'armwrestling') as any}
                options={DISC_OPTS as any}
                onChange={(v) => patch({ discipline: v, path: 'data' })}
                hint={t(
                  'От дисциплины зависят упражнения, нормативы и акценты плана.',
                  'Exercises, standards and plan emphasis depend on the discipline.',
                )}
              />
              <ChipRow
                label={t('Стиль/техника', 'Style/technique')}
                value={String(form.technique || 'balanced') as any}
                options={TECH_OPTS as any}
                onChange={(v) => patch({ technique: v })}
                hint={t(
                  'Крюк, верх или пресс — под какой вектор готовим силу на столе.',
                  'Hook, toproll or press — which table vector to build strength for.',
                )}
              />
              <ChipRow
                label={t('Цель', 'Goal')}
                value={String(form.goal || 'strength') as any}
                options={GOAL_OPTS as any}
                onChange={(v) => patch({ goal: v })}
                hint={t(
                  'Пик к старту добавляет подводящие недели, тейпер и проверку веса.',
                  'Meet peaking adds lead-in weeks, a taper and a weight check.',
                )}
              />
              <ChipRow
                label={t('Уровень', 'Level')}
                value={String(form.level || 'intermediate') as any}
                options={LEVEL_OPTS as any}
                onChange={(v) => patch({ level: v })}
                hint={t(
                  'Новичок — меньше объёма и проще упражнения; продвинутый — выше требования.',
                  'Beginner — less volume and simpler exercises; advanced — higher demands.',
                )}
              />
            </div>
            <div className="av2-grid3" style={{ marginTop: 12 }}>
              <label className="av2-field">
                <span className="av2-label">{t('Недель (1–52)', 'Weeks (1–52)')}</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={weeksDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                    setWeeksDraft(raw);
                    const n = Number(raw);
                    if (raw !== '' && n >= 1 && n <= 52) setForm((prev) => ({ ...prev, weeks: n }));
                  }}
                  onBlur={() => {
                    const n = Math.max(1, Math.min(52, Math.round(Number(weeksDraft) || Number(form.weeks) || 8)));
                    setWeeksDraft(String(n));
                    setForm((prev) => ({ ...prev, weeks: n }));
                  }}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">{t('Дней в неделю (1–7)', 'Days per week (1–7)')}</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={daysDraft}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 1);
                    setDaysDraft(raw);
                    const n = Number(raw);
                    if (raw !== '' && n >= 1 && n <= 7) setForm((prev) => ({ ...prev, daysPerWeek: n }));
                  }}
                  onBlur={() => {
                    const n = Math.max(1, Math.min(7, Math.round(Number(daysDraft) || Number(form.daysPerWeek) || 4)));
                    setDaysDraft(String(n));
                    setForm((prev) => ({ ...prev, daysPerWeek: n }));
                  }}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">{t('Дата старта', 'Start date')}</span>
                <input
                  className="av2-input"
                  type="date"
                  value={String(form.planStartWeek || '')}
                  onChange={(e) => patch({ planStartWeek: e.target.value.trim() || undefined })}
                />
                <span className="av2-hint">
                  {t(
                    'От неё считаются недели, календарь и статус «идёт неделя N».',
                    'Weeks, the calendar and the "week N in progress" status are counted from it.',
                  )}
                </span>
              </label>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="av2-card">
            <p className="av2-hint" style={{ marginBottom: 10 }}>
              {t(
                'Возраст, сон, стресс и ограничения влияют на восстановление, объём и выбор безопасных альтернатив упражнений. Заполняйте только то, что знаете — поля необязательны.',
                'Age, sleep, stress and restrictions affect recovery, volume and the choice of safe exercise alternatives. Fill in only what you know — fields are optional.',
              )}
            </p>
            <div className="av2-grid3">
              <label className="av2-field">
                <span className="av2-label">{t('Возраст', 'Age')}</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.ageYears ?? '')}
                  onChange={(e) => patch({ ageYears: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">{t('Вес, кг', 'Weight, kg')}</span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={String(form.bodyWeightKg ?? '')}
                  onChange={(e) => patch({ bodyWeightKg: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">{t('Стаж, лет', 'Experience, years')}</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.trainingYears ?? '')}
                  onChange={(e) => patch({ trainingYears: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">{t('Лимит сессии, мин', 'Session limit, min')}</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.maxSessionMinutes ?? 0)}
                  onChange={(e) => {
                    const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                    patch({ maxSessionMinutes: n > 0 ? n : undefined });
                  }}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">{t('Сон, часов', 'Sleep, hours')}</span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={String(form.sleepHours ?? '')}
                  onChange={(e) => patch({ sleepHours: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">{t('Стресс 0–10', 'Stress 0–10')}</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.stressLevel ?? '')}
                  onChange={(e) => patch({ stressLevel: parseNumber(e.target.value) })}
                />
              </label>
            </div>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label={t('Оборудование', 'Equipment')}
                value={String(form.gymProfileId || 'full_gym') as any}
                options={GYM_OPTS as any}
                onChange={(v) => patch({ gymProfileId: v })}
              />
            </div>
            <div className="av2-field" style={{ marginTop: 12 }}>
              <span className="av2-label">{t('Точный инвентарь (необязательно)', 'Exact equipment (optional)')}</span>
              <div className="av2-row">
                {EQUIP_CHIPS.map((eq) => {
                  const list = Array.isArray((form as any).equipment) ? ((form as any).equipment as string[]) : [];
                  const active = list.includes(eq);
                  return (
                    <button
                      key={eq}
                      type="button"
                      className="av2-chip"
                      aria-pressed={active}
                      onClick={() => {
                        const next = active ? list.filter((x) => x !== eq) : [...list, eq];
                        patch({ equipment: next.length ? next : undefined } as any);
                      }}
                    >
                      {armL(armRu(ARM_EQUIP_RU, eq))}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="av2-field" style={{ marginTop: 12 }}>
              <span className="av2-label">{t('Защита суставов / ограничения', 'Joint protection / restrictions')}</span>
              <div className="av2-row">
                {INJURY_PRESETS.map((ip) => {
                  const cur = Array.isArray(form.injuries) ? form.injuries : [];
                  const active = cur.some((x: any) => x?.muscle === ip.muscle);
                  return (
                    <button
                      key={ip.id}
                      type="button"
                      className="av2-chip"
                      aria-pressed={active}
                      onClick={() => {
                        const next = active
                          ? cur.filter((x: any) => x?.muscle !== ip.muscle)
                          : [...cur, { muscle: ip.muscle, volumePct: ip.volumePct }];
                        patch({ injuries: next.length ? (next as any) : undefined });
                      }}
                    >
                      {armPick(locale, ip.label, ip.labelEn)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label={t('Пол', 'Sex')}
                value={String(form.sex || 'male') as any}
                options={
                  [
                    { id: 'male', label: t('Мужской', 'Male') },
                    { id: 'female', label: t('Женский', 'Female') },
                  ] as any
                }
                onChange={(v) => patch({ sex: v })}
              />
            </div>
            <div style={{ marginTop: 12 }}>
              <ArmRuleZonesAndAdvisor
                weakPoints={Array.isArray(form.weakPoints) ? (form.weakPoints as string[]) : []}
                strongPoints={Array.isArray(form.strongPoints) ? (form.strongPoints as string[]) : []}
                onChangeZones={(z) => patch(z)}
                currentTechnique={form.technique ? String(form.technique) : 'balanced'}
                injuries={form.injuries as any}
                forceProfile={armAdvisorForceProfile}
                deadPoints={advisorDeadPoints}
                onApplyTechnique={(tech) => patch({ technique: tech })}
              />
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="av2-card">
            <div className="av2-grid2">
              <ChipRow
                label={t('Целевой объём', 'Target volume')}
                value={String(form.volumeGoal || 'mav') as any}
                options={VOLUME_OPTS as any}
                onChange={(v) => patch({ volumeGoal: v })}
                hint={armPick(
                  locale,
                  ARM_VOLUME_HINT_RU[String(form.volumeGoal || 'mav')],
                  ARM_VOLUME_HINT_EN[String(form.volumeGoal || 'mav')],
                )}
              />
              <ChipRow
                label={t('Стратегия прогрессии', 'Progression strategy')}
                value={String(form.loadStrategy || 'auto') as any}
                options={LOAD_OPTS as any}
                onChange={(v) => patch({ loadStrategy: v as any })}
                hint={armPick(
                  locale,
                  ARM_LOAD_STRATEGY_HINT_RU[String(form.loadStrategy || 'auto')],
                  ARM_LOAD_STRATEGY_HINT_EN[String(form.loadStrategy || 'auto')],
                )}
              />
            </div>
            <div className="av2-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!!form.volumeWave}
                title={t(
                  'Чередование более объёмных и разгрузочных недель внутри фазы',
                  'Alternating higher-volume and deload weeks within a phase',
                )}
                onClick={() => patch({ volumeWave: !form.volumeWave })}
              >
                {t('Волна объёма внутри фазы', 'Volume wave within a phase')}
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!!form.autoDeload}
                title={t(
                  'Автоматически снижать нагрузку при высокой острой/хронической нагрузке или плохом восстановлении',
                  'Automatically reduce load under high acute/chronic load or poor recovery',
                )}
                onClick={() => patch({ autoDeload: !form.autoDeload })}
              >
                {t('Авто-делоад по ACWR/готовности', 'Auto-deload by ACWR/readiness')}
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={form.avoidAxialLoad === true}
                title={t(
                  'Убрать осевые упражнения (присед/становая) в пользу изолированных и блочных',
                  'Remove axial exercises (squat/deadlift) in favor of isolation and cable exercises',
                )}
                onClick={() => patch({ avoidAxialLoad: !form.avoidAxialLoad })}
              >
                {t('Ограничить осевую нагрузку', 'Limit axial load')}
              </button>
            </div>
            <p className="av2-hint" style={{ marginTop: 8 }}>
              {t(
                'Волна объёма и авто-делоад — практика/эвристика планировщика (не медицинская норма). ACWR — отношение острой нагрузки к хронической; при высоком значении движок предложит разгрузку.',
                'Volume wave and auto-deload are planner practice/heuristics (not a medical standard). ACWR is the ratio of acute to chronic load; at a high value the engine will suggest a deload.',
              )}
            </p>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label={t('Вход в мезоцикл', 'Mesocycle ramp-in')}
                value={String(form.volumeRamp || 'standard') as any}
                options={
                  [
                    { id: 'standard', label: t(ARM_RAMP_RU.standard, 'Standard ramp-in') },
                    { id: 'preloaded', label: t(ARM_RAMP_RU.preloaded, 'Preloaded') },
                    { id: 'flat', label: t(ARM_RAMP_RU.flat, 'Even start') },
                  ] as any
                }
                onChange={(v) => patch({ volumeRamp: v as any })}
                hint={t(
                  'Стандартный — плавный вход; с предзагрузкой — быстрее выходим на рабочий объём; ровный — сразу стабильный объём.',
                  'Standard — smooth ramp-in; preloaded — reach working volume faster; even — stable volume right away.',
                )}
              />
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          flags.armPedContext ? (
            <ArmPedCard
              ageYears={form.ageYears}
              sex={form.sex}
              initial={{
                pedContext: form.pedContext,
                pedStatus: form.pedStatus as any,
                pharmaPhase: form.pharmaPhase as any,
                courseIntensity: (form.pedContext as any)?.courseIntensity,
                linkedSubstances: form.linkedSubstances as any,
              }}
              onChange={applyPedPatch}
            />
          ) : (
            <ArmNotice tone="info">
              {t('ПЭД-контекст отключён в настройках.', 'PED context is disabled in settings.')}
            </ArmNotice>
          )
        ) : null}

        {step === 4 ? (
          <div className="av2-card">
            <h3 className="av2-card-title">
              {t('Проверьте настройки и соберите план', 'Review settings and build the plan')}
            </h3>
            <dl className="av2-kv">
              <dt>{t('Дисциплина / стиль', 'Discipline / style')}</dt>
              <dd>
                {armL(armRu(ARM_DISC_RU, form.discipline))} / {armL(armRu(ARM_TECH_RU, form.technique))}
              </dd>
              <dt>{t('Цель / уровень', 'Goal / level')}</dt>
              <dd>
                {armL(armRu(ARM_GOAL_RU, form.goal))} / {armL(armRu(ARM_LEVEL_RU, form.level))}
              </dd>
              <dt>{t('Горизонт', 'Horizon')}</dt>
              <dd>
                {t(`${form.weeks || 8} нед`, `${form.weeks || 8} wk`)} ·{' '}
                {t(`${form.daysPerWeek || 4} дн/нед`, `${form.daysPerWeek || 4} days/wk`)}{' '}
                {form.maxSessionMinutes ? `· ≤${form.maxSessionMinutes} ${t('мин', 'min')}` : ''}
              </dd>
              <dt>{t('Оборудование', 'Equipment')}</dt>
              <dd>{armL(armRu(ARM_GYM_RU, form.gymProfileId || 'full_gym'))}</dd>
              <dt>{t('Объём / прогрессия', 'Volume / progression')}</dt>
              <dd>
                {armL(armRu(ARM_VOLUME_RU, form.volumeGoal || 'mav'))} /{' '}
                {armL(armRu(ARM_LOAD_STRATEGY_RU, form.loadStrategy || 'auto'))}
              </dd>
              <dt>{t('ПЭД-статус', 'PED status')}</dt>
              <dd>
                {armL(armRu(ARM_PED_STATUS_RU, form.pedStatus || 'none'))}{' '}
                {t('(без доз и назначений)', '(no doses or prescriptions)')}
              </dd>
            </dl>
            <ArmNotice tone="info">
              {t(
                `Предпросмотр: ${form.weeks || 8} нед × ${form.daysPerWeek || 4} дн = ${(form.weeks || 8) * (form.daysPerWeek || 4)} сессий · объём ${armL(armRu(ARM_VOLUME_RU, form.volumeGoal || 'mav'))}`,
                `Preview: ${form.weeks || 8} wk × ${form.daysPerWeek || 4} d = ${(form.weeks || 8) * (form.daysPerWeek || 4)} sessions · volume ${armL(armRu(ARM_VOLUME_RU, form.volumeGoal || 'mav'))}`,
              )}
              {Array.isArray(form.injuries) && form.injuries.length
                ? t(` · защита зон: ${form.injuries.length}`, ` · protected zones: ${form.injuries.length}`)
                : ''}
            </ArmNotice>
            <div style={{ marginTop: 12 }}>
              <ArmWorkMaxEditor
                workMax={(form as any).workMax}
                bench={(form as any).bench}
                onChangeWorkMax={(next) => patch({ workMax: next } as any)}
                onChangeBench={(next) => patch({ bench: next } as any)}
              />
              <p className="av2-hint" style={{ marginTop: 6 }}>
                {t(
                  'Можно оставить пустым: веса будут рассчитаны по RIR и рабочему диапазону без выдуманных килограммов.',
                  'You can leave this empty: weights will be calculated by RIR and the working rep range, with no made-up kilograms.',
                )}
              </p>
            </div>
            {busy ? (
              <ArmLoading text={t('Собираем план с объяснениями…', 'Building the plan with explanations…')} />
            ) : null}
          </div>
        ) : null}

        <div className="av2-footer-cta">
          <button
            type="button"
            className="av2-btn"
            disabled={step === 0 || busy}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            {t('Назад', 'Back')}
          </button>
          {step < 4 ? (
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              onClick={() => setStep((s) => Math.min(4, s + 1))}
            >
              {t('Далее', 'Next')}
            </button>
          ) : (
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              disabled={busy}
              onClick={() => {
                runBuild({
                  ...(buildArmQuickStartInput({}, { ...form, mode: 'standard', path: 'data' } as any) as any),
                } as ArmBuilderInput);
              }}
            >
              {t('Собрать план', 'Build plan')}
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderPro = () => (
    <div data-arm="v2-pro">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">{t('Арм-планировщик · Про', 'ARM planner · Pro')}</h2>
          <p className="av2-sub">
            {t(
              'Все параметры, библиотека, ПЭД, годовой план, объяснения, экспорт.',
              'All settings, library, PED, annual plan, explanations, export.',
            )}
          </p>
        </div>
        <div className="av2-actions">
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
            {t('← На главную', '← Home')}
          </button>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            disabled={busy}
            onClick={() => runBuild(proInput())}
          >
            {t('Собрать план', 'Build plan')}
          </button>
        </div>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
      <div className="av2-tabs" role="tablist" aria-label={t('Разделы Про-режима', 'Pro mode sections')}>
        {(
          [
            ['data', t('Данные', 'Data')],
            ['generation', t('Генерация', 'Generation')],
            ['ped', t('ПЭД', 'PED')],
            ['library', t('Библиотека', 'Library')],
            ['year', t('Год', 'Year')],
            ['export', t('Экспорт', 'Export')],
            ['coach', t('Тренер', 'Coach')],
            ['import', t('Протокол', 'Protocol')],
            ['backup', t('Бэкап', 'Backup')],
          ] as const
        )
          .filter(([id]) => (id === 'ped' ? flags.armPedContext : id === 'library' ? flags.armReadyPrograms : true))
          .map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={proTab === id}
              className="av2-tab"
              onClick={() => setProTab(id)}
            >
              {label}
            </button>
          ))}
        <button
          type="button"
          role="tab"
          aria-selected={proTab === 'plan'}
          className="av2-tab"
          onClick={() => setProTab('plan')}
        >
          {t('План', 'Plan')}
        </button>
      </div>
      {proTab === 'data' ? (
        <div className="av2-card">
          <div className="av2-grid2">
            <ChipRow
              label={t('Дисциплина', 'Discipline')}
              value={String(form.discipline || 'armwrestling') as any}
              options={DISC_OPTS as any}
              onChange={(v) => patch({ discipline: v })}
            />
            <ChipRow
              label={t('Цель', 'Goal')}
              value={String(form.goal || 'strength') as any}
              options={GOAL_OPTS as any}
              onChange={(v) => patch({ goal: v })}
            />
            <ChipRow
              label={t('Уровень', 'Level')}
              value={String(form.level || 'intermediate') as any}
              options={LEVEL_OPTS as any}
              onChange={(v) => patch({ level: v })}
            />
            <ChipRow
              label={t('Стиль', 'Style')}
              value={String(form.technique || 'balanced') as any}
              options={TECH_OPTS as any}
              onChange={(v) => patch({ technique: v })}
            />
            <ChipRow
              label={t('Оборудование', 'Equipment')}
              value={String(form.gymProfileId || 'full_gym') as any}
              options={GYM_OPTS as any}
              onChange={(v) => patch({ gymProfileId: v })}
            />
            <ChipRow
              label={t('Пол', 'Sex')}
              value={String(form.sex || 'male') as any}
              options={
                [
                  { id: 'male', label: t('Мужской', 'Male') },
                  { id: 'female', label: t('Женский', 'Female') },
                ] as any
              }
              onChange={(v) => patch({ sex: v })}
            />
          </div>
          <div style={{ marginTop: 12 }}>
            <ArmRuleZonesAndAdvisor
              weakPoints={Array.isArray(form.weakPoints) ? (form.weakPoints as string[]) : []}
              strongPoints={Array.isArray(form.strongPoints) ? (form.strongPoints as string[]) : []}
              onChangeZones={(z) => patch(z)}
              currentTechnique={form.technique ? String(form.technique) : 'balanced'}
              injuries={form.injuries as any}
              forceProfile={armAdvisorForceProfile}
              deadPoints={advisorDeadPoints}
              onApplyTechnique={(tech) => patch({ technique: tech })}
            />
          </div>
          <div className="av2-grid3" style={{ marginTop: 12 }}>
            <label className="av2-field">
              <span className="av2-label">{t('Недель', 'Weeks')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={weeksDraft}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                  setWeeksDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && n >= 1 && n <= 52) setForm((prev) => ({ ...prev, weeks: n }));
                }}
                onBlur={() => {
                  const n = Math.max(1, Math.min(52, Math.round(Number(weeksDraft) || Number(form.weeks) || 8)));
                  setWeeksDraft(String(n));
                  setForm((prev) => ({ ...prev, weeks: n }));
                }}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Дней/нед', 'Days/wk')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={daysDraft}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 1);
                  setDaysDraft(raw);
                  const n = Number(raw);
                  if (raw !== '' && n >= 1 && n <= 7) setForm((prev) => ({ ...prev, daysPerWeek: n }));
                }}
                onBlur={() => {
                  const n = Math.max(1, Math.min(7, Math.round(Number(daysDraft) || Number(form.daysPerWeek) || 4)));
                  setDaysDraft(String(n));
                  setForm((prev) => ({ ...prev, daysPerWeek: n }));
                }}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Дата старта', 'Start date')}</span>
              <input
                className="av2-input"
                type="date"
                value={String(form.planStartWeek || '')}
                onChange={(e) => patch({ planStartWeek: e.target.value.trim() || undefined })}
              />
            </label>
            <div className="av2-field" style={{ gridColumn: '1 / -1' }}>
              <span className="av2-label">{t('Сплит (подбор)', 'Split (selection)')}</span>
              <div className="av2-row" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="av2-chip"
                  aria-pressed={proPattern === 'auto'}
                  onClick={() => setProPattern('auto')}
                >
                  {t('Авто-подбор', 'Auto-pick')}
                </button>
                {ARM_SPLIT_PATTERNS.slice(0, 10).map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className="av2-chip"
                    aria-pressed={proPattern === sp.id}
                    onClick={() => setProPattern(sp.id)}
                  >
                    {t(
                      `${armL(armLDeep(sp.name, locale))} (${sp.schedule?.length || 0}д)`,
                      `${sp.name} (${sp.schedule?.length || 0}d)`,
                    )}
                  </button>
                ))}
              </div>
            </div>
            <label className="av2-field">
              <span className="av2-label">{t('Возраст', 'Age')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.ageYears ?? '')}
                onChange={(e) => patch({ ageYears: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Вес, кг', 'Weight, kg')}</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.bodyWeightKg ?? '')}
                onChange={(e) => patch({ bodyWeightKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Стаж, лет', 'Experience, years')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.trainingYears ?? '')}
                onChange={(e) => patch({ trainingYears: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Целевой вес, кг', 'Target weight, kg')}</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.targetWeightKg ?? '')}
                onChange={(e) => patch({ targetWeightKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Дата соревнования (YYYY-MM-DD)', 'Competition date (YYYY-MM-DD)')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.competitionDateIso || '')}
                onChange={(e) => patch({ competitionDateIso: e.target.value.trim() || undefined })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Сон, ч', 'Sleep, h')}</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.sleepHours ?? '')}
                onChange={(e) => patch({ sleepHours: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Стресс 0–10', 'Stress 0–10')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.stressLevel ?? '')}
                onChange={(e) => patch({ stressLevel: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('HRV, мс', 'HRV, ms')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.hrvMs ?? '')}
                onChange={(e) => patch({ hrvMs: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('HRV baseline, мс', 'HRV baseline, ms')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.hrvBaselineMs ?? '')}
                onChange={(e) => patch({ hrvBaselineMs: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('HRV z-оценка', 'HRV z-score')}</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.hrvBaselineZ ?? '')}
                onChange={(e) => patch({ hrvBaselineZ: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Болезненность 0–10', 'Soreness 0–10')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.soreness010 ?? '')}
                onChange={(e) => patch({ soreness010: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Множитель восстановления 0.6–1.5', 'Recovery multiplier 0.6–1.5')}</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.recoveryMultOverride ?? '')}
                onChange={(e) => patch({ recoveryMultOverride: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Шаг нагрузки, кг', 'Load increment, kg')}</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.loadIncrementKg ?? '')}
                onChange={(e) => patch({ loadIncrementKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">{t('Лимит сессии, мин', 'Session limit, min')}</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.maxSessionMinutes ?? 0)}
                onChange={(e) => {
                  const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                  patch({ maxSessionMinutes: n > 0 ? n : undefined });
                }}
              />
            </label>
          </div>
          <div style={{ marginTop: 12 }}>
            <ArmWorkMaxEditor
              workMax={(form as any).workMax}
              bench={(form as any).bench}
              onChangeWorkMax={(next) => patch({ workMax: next } as any)}
              onChangeBench={(next) => patch({ bench: next } as any)}
            />
          </div>
          <p className="av2-hint" style={{ marginTop: 8 }}>
            {t(
              'Пики и мультипик планируются во вкладке «Год» — там же календарь и экспорт ICS.',
              'Peaks and multi-peaks are planned in the "Year" tab — the calendar and ICS export are there too.',
            )}
          </p>
          <div className="av2-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.autoDeload === true}
              onClick={() => patch({ autoDeload: !form.autoDeload })}
            >
              {t('Авто-делоад', 'Auto-deload')}
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.volumeWave === true}
              onClick={() => patch({ volumeWave: !form.volumeWave })}
            >
              {t('Волна объёма', 'Volume wave')}
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.avoidAxialLoad === true}
              onClick={() => patch({ avoidAxialLoad: !form.avoidAxialLoad })}
            >
              {t('Ограничить осевую нагрузку', 'Limit axial load')}
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.fewerCompound === true}
              onClick={() => patch({ fewerCompound: !form.fewerCompound })}
            >
              {t('Меньше многосуставных', 'Fewer compound exercises')}
            </button>
          </div>
          <div className="av2-field" style={{ marginTop: 12 }}>
            <span className="av2-label">{t('Точный инвентарь (необязательно)', 'Exact equipment (optional)')}</span>
            <div className="av2-row">
              {EQUIP_CHIPS.map((eq) => {
                const list = Array.isArray((form as any).equipment) ? ((form as any).equipment as string[]) : [];
                const active = list.includes(eq);
                return (
                  <button
                    key={eq}
                    type="button"
                    className="av2-chip"
                    aria-pressed={active}
                    onClick={() => {
                      const next = active ? list.filter((x) => x !== eq) : [...list, eq];
                      patch({ equipment: next.length ? next : undefined } as any);
                    }}
                  >
                    {armL(armRu(ARM_EQUIP_RU, eq))}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="av2-field" style={{ marginTop: 12 }}>
            <span className="av2-label">{t('Защита суставов / ограничения', 'Joint protection / restrictions')}</span>
            <div className="av2-row">
              {INJURY_PRESETS.map((ip) => {
                const cur = Array.isArray(form.injuries) ? form.injuries : [];
                const active = cur.some((x: any) => x?.muscle === ip.muscle);
                return (
                  <button
                    key={ip.id}
                    type="button"
                    className="av2-chip"
                    aria-pressed={active}
                    onClick={() => {
                      const next = active
                        ? cur.filter((x: any) => x?.muscle !== ip.muscle)
                        : [...cur, { muscle: ip.muscle, volumePct: ip.volumePct }];
                      patch({ injuries: next.length ? (next as any) : undefined });
                    }}
                  >
                    {armPick(locale, ip.label, ip.labelEn)}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <ArmCheckinCard week={activePlanProgress.currentWeek || 1} onToast={flash} />
          </div>
          <div style={{ marginTop: 12 }}>
            {flags.armUnifiedMeasurements ? (
              <ArmMeasurementsCard
                onApplyBench={(bench) => {
                  patch({ bench: bench as any });
                  flash(
                    t(
                      'Бенчмарки из единого профиля замеров применены.',
                      'Benchmarks from the unified measurements profile applied.',
                    ),
                  );
                }}
              />
            ) : (
              <ArmNotice tone="info">
                {t(
                  'Единый профиль замеров отключён флагом (armUnifiedMeasurements).',
                  'Unified measurements profile is disabled by the armUnifiedMeasurements flag.',
                )}
              </ArmNotice>
            )}
          </div>
          <div style={{ marginTop: 12 }}>
            <ArmForceProfileCard onToast={flash} />
          </div>
        </div>
      ) : null}
      {proTab === 'generation' ? (
        <div className="av2-card">
          <div className="av2-grid2">
            <ChipRow
              label={t('Целевой объём', 'Target volume')}
              value={String(form.volumeGoal || 'mav') as any}
              options={VOLUME_OPTS as any}
              onChange={(v) => patch({ volumeGoal: v })}
            />
            <ChipRow
              label={t('Стратегия прогрессии', 'Progression strategy')}
              value={String(form.loadStrategy || 'auto') as any}
              options={LOAD_OPTS as any}
              onChange={(v) => patch({ loadStrategy: v as any })}
            />
            <ChipRow
              label={t('Вход в мезоцикл', 'Mesocycle ramp-in')}
              value={String(form.volumeRamp || 'standard') as any}
              options={
                [
                  { id: 'standard', label: t('Стандартный', 'Standard') },
                  { id: 'preloaded', label: t('С предзагрузкой', 'Preloaded') },
                  { id: 'flat', label: t('Ровный', 'Even') },
                ] as any
              }
              onChange={(v) => patch({ volumeRamp: v as any })}
            />
            <ChipRow
              label={t('Тип делоада', 'Deload type')}
              value={String(form.deloadType || 'volume') as any}
              options={
                [
                  { id: 'volume', label: t('Объёмный', 'Volume') },
                  { id: 'neural', label: t('Нейральный', 'Neural') },
                  { id: 'mini', label: t('Мини', 'Mini') },
                  { id: 'full_rest', label: t('Полный отдых', 'Full rest') },
                ] as any
              }
              onChange={(v) => patch({ deloadType: v as any })}
            />
          </div>
          <p className="av2-sub" style={{ marginTop: 8 }}>
            {t(
              `В Про-режиме доступны все входы: объём (MEV/MAV/MRV), ramp/wave, стратегии, делоад, специализация, именной цикл, ограничения. Предпросмотр: ${form.weeks || 8} нед × ${form.daysPerWeek || 4} дн = ${(form.weeks || 8) * (form.daysPerWeek || 4)} сессий.`,
              `Pro mode exposes every input: volume (MEV/MAV/MRV), ramp/wave, strategies, deload, specialization, named cycle, restrictions. Preview: ${form.weeks || 8} wk × ${form.daysPerWeek || 4} d = ${(form.weeks || 8) * (form.daysPerWeek || 4)} sessions.`,
            )}
          </p>
          <div className="av2-field" style={{ marginTop: 10 }}>
            <span className="av2-label">
              {t('Именной цикл библиотеки (необязательно)', 'Named library cycle (optional)')}
            </span>
            <div className="av2-row" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!form.cycleId}
                onClick={() => patch({ cycleId: undefined })}
              >
                {t('Авто', 'Auto')}
              </button>
              {ARM_CYCLE_LIBRARY.filter(
                (c) => !form.discipline || form.discipline === 'hybrid' || c.discipline === form.discipline,
              )
                .slice(0, 12)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="av2-chip"
                    aria-pressed={form.cycleId === c.id}
                    onClick={() => patch({ cycleId: c.id })}
                  >
                    {t(`${armL(armLDeep(c.name, locale))} (${c.weeks}н)`, `${c.name} (${c.weeks}w)`)}
                  </button>
                ))}
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <ArmRecalibrateCard
              baseWorkMaxByExercise={form.workMaxByExercise}
              onApply={(wm, rationale) => {
                patch({ workMaxByExercise: wm });
                flash(rationale.join(' '));
              }}
              onApplyBench={(bench) => {
                patch({ bench: bench as any });
                flash(
                  t('Бенчмарки из профиля замеров применены.', 'Benchmarks from the measurements profile applied.'),
                );
              }}
            />
            <ArmMevV2Card
              level={String(form.level || 'intermediate')}
              onApply={(res) => patch({ mevCalibration: res as any })}
              onToast={flash}
            />
            <ArmPlateauCard
              onApplySwap={(fromId, toId, toName) => {
                const toNameL = armLocalize(locale, toName);
                if (!activePlan) {
                  flash(
                    t('Сначала соберите план, чтобы применить замену.', 'Build a plan first to apply the replacement.'),
                  );
                  return;
                }
                const cloned: ArmPlan = JSON.parse(JSON.stringify(activePlan));
                let changed = 0;
                for (const wk of cloned.weeks || []) {
                  for (const s of wk.sessions || []) {
                    for (const ex of s.exercises || []) {
                      if (ex.exerciseId === fromId) {
                        ex.exerciseId = toId;
                        ex.name = toName;
                        changed++;
                      }
                    }
                  }
                }
                if (changed > 0) {
                  setActivePlanAndPersist(cloned, setPlan, safePersistPlan);
                  flash(
                    t(
                      `Заменено в плане: ${changed} вхождений → ${toNameL}.`,
                      `Replaced in plan: ${changed} occurrences → ${toNameL}.`,
                    ),
                  );
                } else {
                  flash(t('Упражнение не найдено в текущем плане.', 'Exercise not found in the current plan.'));
                }
              }}
            />
          </div>
          <div className="av2-footer-cta">
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              disabled={busy}
              onClick={() => runBuild(proInput())}
            >
              {t('Собрать план (Про)', 'Build plan (Pro)')}
            </button>
          </div>
        </div>
      ) : null}
      {flags.armPedContext && proTab === 'ped' ? (
        <ArmPedConsole
          ageYears={form.ageYears}
          sex={form.sex}
          initial={{
            pedContext: form.pedContext,
            pedStatus: form.pedStatus as any,
            pharmaPhase: form.pharmaPhase as any,
            courseIntensity: (form.pedContext as any)?.courseIntensity,
            linkedSubstances: form.linkedSubstances as any,
          }}
          onChange={applyPedPatch}
        />
      ) : null}
      {proTab === 'coach' ? (
        <>
          <ArmCoachWorkspaceCard
            plan={activePlan}
            onToast={flash}
            onOpenPlan={(p) => {
              // Просмотр плана атлета не должен молча заменять активный сохранённый план.
              setPlan(p);
              setStandaloneActive(true);
              setPlanOrigin('pro');
              setPlanOpenWeek(undefined);
              setLibraryMeta(null);
              setScreen('plan');
              flash(
                t(
                  'План атлета открыт как предпросмотр. Основной сохранённый план не изменён.',
                  'Athlete plan opened as a preview. The main saved plan was not changed.',
                ),
              );
            }}
          />
          <ArmClubRosterCard onToast={flash} />
        </>
      ) : null}
      {proTab === 'import' ? <ArmProtocolImportCard onToast={flash} /> : null}
      {proTab === 'backup' ? <ArmBackupRestoreCard /> : null}
      {flags.armReadyPrograms && proTab === 'library' ? (
        <ArmProgramLibraryV2 profile={libraryProfile} onPickPlan={applyProgramPlan} onToast={flash} />
      ) : null}
      {proTab === 'year' ? (
        <ArmAnnualTimelineV2
          initialWeeks={Number(form.weeks) || 16}
          initialStartDate={String(form.planStartWeek || '')}
          initialPeaks={Array.isArray(form.peaks) ? (form.peaks as any) : undefined}
          onApplyPeaks={(peaks, weeks, startDate) => {
            patch({ peaks: peaks as any, weeks, ...(startDate ? { planStartWeek: startDate } : {}) });
            flash(
              t(
                `Пики применены: ${peaks.length}, недель: ${weeks}.`,
                `Peaks applied: ${peaks.length}, weeks: ${weeks}.`,
              ),
            );
          }}
        />
      ) : null}
      {proTab === 'plan' ? (
        activePlan ? (
          <ArmPlanViewerV2
            plan={activePlan}
            onBack={() => setProTab('data')}
            onUpdatePlan={(p) => setActivePlanAndPersist(p, setPlan, safePersistPlan)}
            onToast={flash}
            runtimeEnabled={flags.armRuntimeBridge}
          />
        ) : (
          <ArmNotice tone="info">
            {t(
              'План ещё не собран. Нажмите «Собрать план» или откройте библиотеку.',
              'Plan not built yet. Press "Build plan" or open the library.',
            )}
          </ArmNotice>
        )
      ) : null}
      {proTab === 'export' ? (
        activePlan ? (
          <ArmPlanViewerV2
            plan={activePlan}
            initialTab="export"
            onUpdatePlan={(p) => setActivePlanAndPersist(p, setPlan, safePersistPlan)}
            onToast={flash}
            runtimeEnabled={flags.armRuntimeBridge}
          />
        ) : (
          <ArmNotice tone="info">
            {t(
              'Сначала соберите план — затем доступен экспорт.',
              'Build a plan first — then export becomes available.',
            )}
          </ArmNotice>
        )
      ) : null}
    </div>
  );

  const renderYear = () => (
    <div>
      <div className="av2-header">
        <h2 className="av2-title">{t('Годовой план', 'Annual plan')}</h2>
        <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
          {t('← На главную', '← Home')}
        </button>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      <ArmAnnualTimelineV2
        initialWeeks={Number(form.weeks) || 16}
        initialStartDate={String(form.planStartWeek || '')}
        initialPeaks={Array.isArray(form.peaks) ? (form.peaks as any) : undefined}
        onApplyPeaks={(peaks, weeks, startDate) => {
          patch({ peaks: peaks as any, weeks, ...(startDate ? { planStartWeek: startDate } : {}) });
          flash(
            t(`Пики применены: ${peaks.length}, недель: ${weeks}.`, `Peaks applied: ${peaks.length}, weeks: ${weeks}.`),
          );
          setScreen('standard');
        }}
      />
    </div>
  );

  return (
    <ArmErrorBoundary>
      <div className="arm-v2 train-arm ath-scope" data-arm="v2-app">
        {screen === 'home' ? renderHome() : null}
        {screen === 'library' && flags.armReadyPrograms ? (
          <>
            {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
            <ArmProgramLibraryV2
              profile={libraryProfile}
              onBack={() => setScreen('home')}
              onPickPlan={applyProgramPlan}
              onToast={flash}
            />
          </>
        ) : null}
        {screen === 'fast' ? renderFast() : null}
        {screen === 'standard' ? renderStandard() : null}
        {screen === 'pro' ? renderPro() : null}
        {screen === 'year' ? renderYear() : null}
        {screen === 'exercises' ? <ArmExerciseLibraryV2 onBack={() => setScreen('home')} /> : null}
        {screen === 'plan' && activePlan ? (
          <>
            {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
            {libraryMeta && (libraryMeta.warnings.length || libraryMeta.diff.length) ? (
              <ArmNotice tone={libraryMeta.warnings.length ? 'warn' : 'info'}>
                <div className="av2-row av2-row-between">
                  <span>
                    {armPick(locale, 'Адаптация программы: ', 'Program adaptation: ')}
                    {locale === 'ru'
                      ? libraryMeta.warnings.slice(0, 2).join('; ')
                      : libraryMeta.warnings.length
                        ? armPick(
                            locale,
                            `предупреждений: ${libraryMeta.warnings.length} (технические детали показаны в русской локали)`,
                            `warnings: ${libraryMeta.warnings.length} (technical details are shown in the Russian locale)`,
                          )
                        : ''}
                    {libraryMeta.diff.length
                      ? armPick(
                          locale,
                          ` (изменений: ${libraryMeta.diff.length})`,
                          ` (changes: ${libraryMeta.diff.length})`,
                        )
                      : ''}
                  </span>
                  <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setLibraryMeta(null)}>
                    {armPick(locale, 'Скрыть', 'Hide')}
                  </button>
                </div>
              </ArmNotice>
            ) : null}
            <ArmPlanViewerV2
              plan={activePlan}
              initialWeek={planOpenWeek}
              onBack={() =>
                setScreen(
                  planOrigin === 'library'
                    ? 'library'
                    : planOrigin === 'home'
                      ? 'home'
                      : mode === 'pro'
                        ? 'pro'
                        : mode === 'fast'
                          ? 'fast'
                          : 'standard',
                )
              }
              onUpdatePlan={(p) =>
                standaloneActive ? setPlan(p) : setActivePlanAndPersist(p, setPlan, safePersistPlan)
              }
              onToast={flash}
              runtimeEnabled={flags.armRuntimeBridge}
            />
          </>
        ) : null}
        {screen === 'plan' && !activePlan ? (
          <ArmNotice tone="warn">
            <div className="av2-row av2-row-between">
              <span>
                {t(
                  'План не найден — вернитесь на главную и соберите его.',
                  'Plan not found — go back home and build it.',
                )}
              </span>
              <button type="button" className="av2-btn" onClick={() => setScreen('home')}>
                {t('← На главную', '← Home')}
              </button>
            </div>
          </ArmNotice>
        ) : null}
        <ArmSheet open={glossaryOpen} title={t('Словарь ARM', 'ARM glossary')} onClose={() => setGlossaryOpen(false)}>
          <p className="av2-sub">
            {t(`Термины и определения (${ARM_GLOSSARY.length}).`, `Terms and definitions (${ARM_GLOSSARY.length}).`)}
          </p>
          <div style={{ maxHeight: '50vh', overflow: 'auto' }}>
            {ARM_GLOSSARY.map((t) => (
              <div key={t.termId} style={{ padding: '8px 0', borderBottom: '1px solid var(--av2-line)' }}>
                <strong>{armLDeep(t.title, locale)}</strong>
                <p className="av2-sub" style={{ margin: '4px 0 0' }}>
                  {armLDeep(t.shortDef, locale)}
                </p>
              </div>
            ))}
          </div>
        </ArmSheet>
        <ArmKnowledgeHub open={knowledgeOpen} onClose={() => setKnowledgeOpen(false)} initialTab={knowledgeTab} />
      </div>
    </ArmErrorBoundary>
  );
}

export function setActivePlanAndPersist(plan: ArmPlan, setPlan: (p: ArmPlan) => void, persist: (p: ArmPlan) => void) {
  let next = plan;
  try {
    const level = String((plan as any)?.level || (plan as any)?.inputSnapshot?.level || 'intermediate');
    const hadExplanations = Array.isArray((plan as any)?.explanations) && (plan as any).explanations.length > 0;
    // Сначала explanations, затем snapshot: planSnapshotId хеширует explanations/refs.
    let prepared: ArmPlan = plan;
    if (hadExplanations) {
      try {
        prepared = attachArmExplanations(plan, (plan as any)?.inputSnapshot || undefined);
      } catch {
        prepared = plan;
      }
    }
    next = refreshArmPlanSnapshot(prepared, level) as ArmPlan;
  } catch {
    next = plan;
  }
  setPlan(next);
  persist(next);
}

export default ArmPlannerV2;
