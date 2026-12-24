import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './arm-design.css';
import './arm-design-v2.css';
import type { ArmBuilderInput, ArmPlan } from '../../../engines/arm/arm-types';
import { ARM_MUSCLES, ARM_MUSCLE_RU } from '../../../engines/arm/arm-types';
import { buildArmPlan } from '../../../engines/arm/arm-builder.engine';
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
import { clearPlannerApply, getPlannerApply, subscribePlannerApply, type PlannerApply } from './planner-bridge';
import { loadTrainingProfile } from './training-profile';
import { ArmAnnualTimelineV2 } from './arm-annual-timeline-v2';
import { ArmPedCard, ArmPedConsole, type ArmPedUiPatch } from './arm-ped-ui';
import { ArmPlanViewerV2 } from './arm-plan-viewer-v2';
import { ArmProgramLibraryV2 } from './arm-program-library-v2';
import { ArmBackupRestoreCard, ArmCoachWorkspaceCard, ArmProtocolImportCard } from './arm-v3-tools';
import { ArmMeasurementsCard, ArmMevV2Card, ArmPlateauCard, ArmRecalibrateCard } from './arm-advanced-cards';
import { ArmCheckinCard } from './arm-checkin-card';
import {
  ARM_DISC_RU,
  ARM_EQUIP_RU,
  ARM_GOAL_RU,
  ARM_GYM_RU,
  ARM_LEVEL_RU,
  ARM_LOAD_STRATEGY_RU,
  ARM_PED_STATUS_RU,
  ARM_TECH_RU,
  ARM_VOLUME_RU,
  armRu,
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
} from './arm-ui-states';

type Mode = 'fast' | 'standard' | 'pro';
type Screen = 'home' | 'library' | 'fast' | 'standard' | 'pro' | 'plan' | 'year';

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
      localStorage.setItem(BUILT_AT_KEY, String(Date.now()));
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

function parseJsonSafe<T>(v: string, fallback: T): T {
  try {
    const t = v.trim();
    if (!t) return fallback;
    return JSON.parse(t) as T;
  } catch {
    return fallback;
  }
}

function ChipRow<T extends string>(props: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
}) {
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
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const DISC_OPTS = [
  { id: 'armwrestling', label: 'Армрестлинг' },
  { id: 'armlifting', label: 'Армлифтинг' },
  { id: 'hybrid', label: 'Гибрид' },
] as const;
const GOAL_OPTS = [
  { id: 'strength', label: 'Сила' },
  { id: 'peaking', label: 'Пик к старту' },
  { id: 'hypertrophy', label: 'Гипертрофия' },
  { id: 'endurance', label: 'Выносливость' },
  { id: 'maintenance', label: 'Поддержание' },
] as const;
const LEVEL_OPTS = [
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'advanced', label: 'Продвинутый' },
  { id: 'enhanced', label: 'На курсе' },
] as const;
const TECH_OPTS = [
  { id: 'balanced', label: 'Баланс' },
  { id: 'hook', label: 'Hook' },
  { id: 'toproll', label: 'Toproll' },
  { id: 'press', label: 'Press' },
] as const;
const GYM_OPTS = [
  { id: 'full_gym', label: 'Полный зал' },
  { id: 'home_minimal', label: 'Дом' },
  { id: 'travel', label: 'Минимум/поездка' },
] as const;
const VOLUME_OPTS = [
  { id: 'mev', label: 'MEV (минимум)' },
  { id: 'mav', label: 'MAV (база)' },
  { id: 'mrv', label: 'MRV (максимум)' },
] as const;
const LOAD_OPTS = [
  { id: 'auto', label: 'Авто' },
  { id: 'linear', label: 'Линейная' },
  { id: 'double_progression', label: 'Двойная' },
  { id: 'wave', label: 'Волна' },
  { id: 'mixed_weekly', label: 'Микс качеств' },
  { id: 'rpe_based', label: 'RIR/RPE' },
] as const;

const INJURY_PRESETS: Array<{ id: string; label: string; muscle: string; volumePct: number }> = [
  { id: 'elbow_med', label: 'Локоть (медиальный)', muscle: 'side_pressure', volumePct: 40 },
  { id: 'elbow_lat', label: 'Локоть (латеральный)', muscle: 'wrist_extensors', volumePct: 50 },
  { id: 'wrist', label: 'Запястье', muscle: 'wrist_flexors', volumePct: 50 },
  { id: 'shoulder', label: 'Плечо', muscle: 'shoulder_stab', volumePct: 60 },
  { id: 'biceps', label: 'Бицепс / сухожилие', muscle: 'biceps_long', volumePct: 50 },
  { id: 'fingers', label: 'Пальцы / связки', muscle: 'grip_pinch', volumePct: 50 },
];

const EQUIP_CHIPS = ['dumbbell', 'cable', 'band', 'barbell', 'grip_tool', 'kettlebell', 'bodyweight'] as const;

const SPECIALIZATION_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<ArmBuilderInput>;
}> = [
  {
    id: 'toproll',
    label: 'Топролл',
    patch: { discipline: 'armwrestling', technique: 'toproll', goal: 'strength', weakPoints: ['pronators', 'risers'] },
  },
  {
    id: 'hook',
    label: 'Хук (крюк)',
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
    patch: { discipline: 'armwrestling', technique: 'press', goal: 'strength', weakPoints: ['side_pressure'] },
  },
  {
    id: 'armlifting',
    label: 'Армлифтинг RT+Axle',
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
    label: 'Пик 4 нед',
    patch: { goal: 'peaking', weeks: 4, volumeGoal: 'mev', loadStrategy: 'wave' },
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

function buildFinalPlan(input: ArmBuilderInput, withExplanations = true): ArmPlan {
  const built = buildArmPlan(input);
  const finalized = finalizeArmPlan(built, { level: String(input.level || 'intermediate') });
  const withExp = withExplanations ? attachArmExplanations(finalized, input) : finalized;
  // Снимок считаем ПОСЛЕ attach объяснений: planSnapshotId должен совпадать с финальным планом.
  return refreshArmPlanSnapshot(withExp, String(input.level || 'intermediate')) as ArmPlan;
}

export function ArmPlannerV2(props: { onExit?: () => void; onOpenLegacy?: () => void }) {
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
  const [proWorkMaxText, setProWorkMaxText] = useState('{}');
  const [proBenchText, setProBenchText] = useState(() => {
    try {
      const bench = measurementsToArmBench(loadArmMeasurements());
      return Object.keys(bench).length ? JSON.stringify(bench) : '{}';
    } catch {
      return '{}';
    }
  });
  const [proPeaksText, setProPeaksText] = useState('[]');
  const [proPattern, setProPattern] = useState('auto');
  const inFlightSaveRef = useRef(false);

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
  }, []);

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
      const notes: string[] = [];
      const nextPatch: Partial<ArmBuilderInput> = {};
      if (payload.kind === 'arm_cycle' && p.cycleId) {
        nextPatch.cycleId = String(p.cycleId);
        notes.push(`цикл ${p.cycleId}`);
      } else if (payload.kind === 'weakpoints') {
        if (Array.isArray(p.groups) && p.groups.length) {
          const valid = p.groups.filter((g: string) => (ARM_MUSCLES as readonly string[]).includes(g));
          if (valid.length) {
            nextPatch.weakPoints = valid.slice(0, 2);
            notes.push(`слабые зоны: ${valid.slice(0, 2).map((m: string) => ARM_MUSCLE_RU[m] || m).join(', ')}`);
          }
        }
        if (Array.isArray(p.currentPain) && p.currentPain.length) {
          nextPatch.injuries = p.currentPain.map((m: string) => ({ muscle: String(m), volumePct: 50 }));
          notes.push(`боли: ${p.currentPain.join(', ')}`);
        }
      } else if (payload.kind === 'pri' && Number.isFinite(Number(p.volumeMult))) {
        nextPatch.recoveryMultOverride = Math.max(0.6, Math.min(1.5, Number(p.volumeMult)));
        notes.push(`восстановление ×${nextPatch.recoveryMultOverride}`);
      } else if (payload.kind === 'deload') {
        nextPatch.autoDeload = true;
        notes.push('авто-делоад');
      } else if (payload.kind === 'volume' && p.sets) {
        notes.push('объёмные рекомендации');
      } else {
        return;
      }
      if (Object.keys(nextPatch).length) setForm((prev) => ({ ...prev, ...nextPatch }));
      if (notes.length) setBridgeBanner(`Применены данные из диагностики: ${notes.join(' · ')}.`);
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
    setForm((prev) => ({ ...prev, ...p }));
    if (p.weeks != null) setWeeksDraft(String(p.weeks));
    if (p.daysPerWeek != null) setDaysDraft(String(p.daysPerWeek));
  }, []);
  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const validate = (input: Partial<ArmBuilderInput>): string[] => {
    const out: string[] = [];
    const w = Number(input.weeks);
    const d = Number(input.daysPerWeek);
    if (!Number.isFinite(w) || w < 1 || w > 52) out.push('Недели: 1–52.');
    if (!Number.isFinite(d) || d < 1 || d > 7) out.push('Дней в неделю: 1–7.');
    if (!input.discipline) out.push('Выберите дисциплину.');
    if (!input.goal) out.push('Выберите цель.');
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
      setTimeout(() => {
        try {
          const next = buildFinalPlan({ ...baseInput, mode, inputVersion: 2 }, flags.armExplanations);
          const persisted = safePersistPlan(next);
          setPlan(next);
          setLibraryMeta(null);
          setPlanOrigin(screen === 'home' ? 'home' : mode === 'pro' ? 'pro' : mode === 'fast' ? 'fast' : 'standard');
          setScreen('plan');
          flash(
            `План собран: ${next.weeks.length} нед, ${next.weeks.reduce((a, w) => a + w.sessions.length, 0)} сессий.${
              persisted ? '' : ' Внимание: не удалось сохранить план в Storage.'
            }`,
          );
        } catch (e: any) {
          setError(String(e?.message || e));
        } finally {
          setBusy(false);
        }
      }, 0);
    },
    [form, mode, screen, flash, flags, safePersistPlan],
  );

  const runQuickSingleSession = useCallback(() => {
    runBuild({
      ...(buildArmQuickStartInput(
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
      ) as any),
    } as ArmBuilderInput);
  }, [form, runBuild]);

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
      setPlanOrigin(origin);
      setScreen('plan');
      flash(persisted ? message : `${message} Внимание: не удалось сохранить план в Storage.`);
    },
    [flash, flags, safePersistPlan],
  );
  const applyProgramPlan = useCallback(
    (p: ArmPlan, _program?: any, meta?: { warnings?: string[]; diff?: any[] }) => {
      setLibraryMeta(
        meta && (meta.warnings?.length || meta.diff?.length)
          ? { warnings: meta.warnings || [], diff: meta.diff || [] }
          : null,
      );
      applyPlanCore(p, 'Готовая программа собрана.', 'library');
    },
    [applyPlanCore],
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
  };
  const proInput = (): ArmBuilderInput => {
    const wm = parseJsonSafe<Record<string, number>>(proWorkMaxText, {});
    const bench = parseJsonSafe<Record<string, number>>(proBenchText, {});
    const peaks = parseJsonSafe<any[]>(proPeaksText, []);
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

  const renderHome = () => (
    <div data-arm="v2-home">
      <div className="av2-card" style={{ padding: 0, background: 'transparent', border: 'none', boxShadow: 'none' }}>
        <div className="av2-header">
          <div>
            <h1 className="av2-title">АРМ-планировщик</h1>
            <p className="av2-sub">Армрестлинг и армлифтинг: готовые программы или генерация по твоим данным.</p>
          </div>
          <div className="av2-actions">
            <ArmOfflinePill />
            {flags.armModes ? <ArmModeSwitch value={mode} onChange={setMode} /> : null}
          </div>
        </div>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      {bridgeBanner ? (
        <ArmNotice tone="info">
          <div className="av2-row av2-row-between">
            <span>{bridgeBanner}</span>
            <div className="av2-row">
              <button type="button" className="av2-btn av2-btn-primary" onClick={() => runBuild()}>
                Пересобрать план
              </button>
              <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setBridgeBanner(null)}>
                Скрыть
              </button>
            </div>
          </div>
        </ArmNotice>
      ) : null}
      <div className="av2-card av2-card-tight" data-arm="v2-presets">
        <div className="av2-row" style={{ flexWrap: 'wrap', gap: 6 }}>
          <span className="av2-label" style={{ marginRight: 4 }}>
            Быстрые пресеты:
          </span>
          {SPECIALIZATION_PRESETS.map((pr) => (
            <button
              key={pr.id}
              type="button"
              className="av2-chip"
              onClick={() => {
                patch(pr.patch);
                flash(`Пресет «${pr.label}» применён.`);
              }}
            >
              {pr.label}
            </button>
          ))}
          <button type="button" className="av2-btn" onClick={runQuickSingleSession}>
            ⚡ Разовая тренировка
          </button>
        </div>
      </div>
      <div className="av2-grid2">
        {flags.armReadyPrograms ? (
          <button type="button" className="av2-path-card" data-arm="v2-path-ready" onClick={() => setScreen('library')}>
            <span className="av2-path-title">📚 Готовые программы</span>
            <span className="av2-sub">
              64 полные программы: армрестлинг, армлифтинг, гибрид, special. Фильтры, сравнение, «точно» или
              «адаптировать».
            </span>
            <span className="av2-badge av2-badge-info">Путь A · библиотека</span>
          </button>
        ) : null}
        <button
          type="button"
          className="av2-path-card"
          data-arm="v2-path-data"
          onClick={() => setScreen(mode === 'fast' ? 'fast' : mode === 'pro' ? 'pro' : 'standard')}
        >
          <span className="av2-path-title">⚙ Собрать по моим данным</span>
          <span className="av2-sub">
            {mode === 'pro'
              ? 'Все параметры, диагностика, ПЭД, год — в Про-режиме.'
              : 'Цель, стиль, условия, объём, восстановление → план с пояснениями.'}
          </span>
          <span className="av2-badge av2-badge-ok">Путь B · генерация</span>
        </button>
      </div>
      {activePlan ? (
        <div className="av2-card av2-card-tight" data-arm="v2-continue">
          <div className="av2-row av2-row-between">
            <div>
              <strong>Мой план</strong>
              <p className="av2-sub">
                {activePlan.weeks?.length || 0} нед · {armRu(ARM_GOAL_RU, activePlan.goal)} ·{' '}
                {armRu(ARM_TECH_RU, activePlan.technique)} · {armRu(ARM_DISC_RU, activePlan.discipline)}
              </p>
            </div>
            <div className="av2-actions">
              <button
                type="button"
                className="av2-btn"
                onClick={() => {
                  setPlanOrigin('home');
                  setScreen('plan');
                }}
              >
                Открыть план
              </button>
              <button
                type="button"
                className="av2-btn av2-btn-ghost"
                onClick={() => {
                  clearLastPlan();
                  setPlan(null);
                }}
              >
                Скрыть
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="av2-card av2-card-tight">
        <div className="av2-row">
          <button
            type="button"
            className="av2-btn"
            onClick={() => setScreen(mode === 'fast' ? 'fast' : mode === 'pro' ? 'pro' : 'standard')}
          >
            Собрать план
          </button>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('year')}>
            Годовой план
          </button>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setGlossaryOpen(true)}>
            Словарь и термины
          </button>
          {props.onOpenLegacy ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onOpenLegacy}>
              Классический конструктор
            </button>
          ) : null}
          {props.onExit ? (
            <button type="button" className="av2-btn av2-btn-ghost" onClick={props.onExit}>
              Выйти
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  const renderFast = () => (
    <div data-arm="v2-fast">
      <div className="av2-header">
        <div>
          <h2 className="av2-title">Быстрый старт</h2>
          <p className="av2-sub">6–10 ответов — и план. Поля из профиля уже подставлены.</p>
        </div>
        <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
          ← На главную
        </button>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
      <div className="av2-card">
        <div className="av2-grid2">
          <ChipRow
            label="Дисциплина"
            value={String(form.discipline || 'armwrestling') as any}
            options={DISC_OPTS as any}
            onChange={(v) => patch({ discipline: v })}
          />
          <ChipRow
            label="Стиль/техника"
            value={String(form.technique || 'balanced') as any}
            options={TECH_OPTS as any}
            onChange={(v) => patch({ technique: v })}
          />
          <ChipRow
            label="Цель"
            value={String(form.goal || 'strength') as any}
            options={GOAL_OPTS as any}
            onChange={(v) => patch({ goal: v })}
          />
          <ChipRow
            label="Уровень"
            value={String(form.level || 'intermediate') as any}
            options={LEVEL_OPTS as any}
            onChange={(v) => patch({ level: v })}
          />
        </div>
        <div className="av2-grid3" style={{ marginTop: 12 }}>
          <label className="av2-field">
            <span className="av2-label">Недель (1–52)</span>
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
              aria-label="Недель"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Дней в неделю (1–7)</span>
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
              aria-label="Дней в неделю"
            />
          </label>
          <label className="av2-field">
            <span className="av2-label">Лимит времени сессии, мин (0 = без лимита)</span>
            <input
              className="av2-input"
              inputMode="numeric"
              value={String(form.maxSessionMinutes ?? 0)}
              onChange={(e) => {
                const n = Math.max(0, Math.round(Number(e.target.value) || 0));
                patch({ maxSessionMinutes: n > 0 ? n : undefined });
              }}
              aria-label="Лимит времени сессии"
            />
          </label>
        </div>
        <div style={{ marginTop: 12 }}>
          <ChipRow
            label="Оборудование"
            value={String(form.gymProfileId || 'full_gym') as any}
            options={GYM_OPTS as any}
            onChange={(v) => patch({ gymProfileId: v })}
          />
        </div>
        {busy ? <ArmLoading text="Собираем быстрый план…" /> : null}
        <div className="av2-footer-cta">
          <button type="button" className="av2-btn av2-btn-primary" disabled={busy} onClick={() => runBuild()}>
            Собрать план
          </button>
          <button type="button" className="av2-btn" onClick={() => setScreen('standard')}>
            Открыть Обычный
          </button>
        </div>
      </div>
    </div>
  );

  const renderStandard = () => {
    const steps = ['Цель и формат', 'Атлет и условия', 'Объём и прогрессия', 'Фарма-контекст', 'Сборка'];
    const errs = validate(form);
    return (
      <div data-arm="v2-standard">
        <div className="av2-header">
          <div>
            <h2 className="av2-title">Обычный режим · шаг {step + 1}/5</h2>
            <p className="av2-sub">{steps[step]}</p>
          </div>
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
            ← На главную
          </button>
        </div>
        <div className="av2-tabs" role="tablist" aria-label="Шаги мастера">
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
        {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
        {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
        {errs.length ? <ArmNotice tone="warn">{errs.join(' ')}</ArmNotice> : null}

        {step === 0 ? (
          <div className="av2-card">
            <div className="av2-grid2">
              <ChipRow
                label="Дисциплина"
                value={String(form.discipline || 'armwrestling') as any}
                options={DISC_OPTS as any}
                onChange={(v) => patch({ discipline: v, path: 'data' })}
              />
              <ChipRow
                label="Стиль/техника"
                value={String(form.technique || 'balanced') as any}
                options={TECH_OPTS as any}
                onChange={(v) => patch({ technique: v })}
              />
              <ChipRow
                label="Цель"
                value={String(form.goal || 'strength') as any}
                options={GOAL_OPTS as any}
                onChange={(v) => patch({ goal: v })}
              />
              <ChipRow
                label="Уровень"
                value={String(form.level || 'intermediate') as any}
                options={LEVEL_OPTS as any}
                onChange={(v) => patch({ level: v })}
              />
            </div>
            <div className="av2-grid3" style={{ marginTop: 12 }}>
              <label className="av2-field">
                <span className="av2-label">Недель (1–52)</span>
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
                <span className="av2-label">Дней в неделю (1–7)</span>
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
                <span className="av2-label">Дата старта (YYYY-MM-DD)</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  placeholder="2027-01-04"
                  value={String(form.planStartWeek || '')}
                  onChange={(e) => patch({ planStartWeek: e.target.value.trim() || undefined })}
                />
              </label>
            </div>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="av2-card">
            <div className="av2-grid3">
              <label className="av2-field">
                <span className="av2-label">Возраст</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.ageYears ?? '')}
                  onChange={(e) => patch({ ageYears: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Вес, кг</span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={String(form.bodyWeightKg ?? '')}
                  onChange={(e) => patch({ bodyWeightKg: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Стаж, лет</span>
                <input
                  className="av2-input"
                  inputMode="numeric"
                  value={String(form.trainingYears ?? '')}
                  onChange={(e) => patch({ trainingYears: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Лимит сессии, мин</span>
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
                <span className="av2-label">Сон, часов</span>
                <input
                  className="av2-input"
                  inputMode="decimal"
                  value={String(form.sleepHours ?? '')}
                  onChange={(e) => patch({ sleepHours: parseNumber(e.target.value) })}
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Стресс 0–10</span>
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
                label="Оборудование"
                value={String(form.gymProfileId || 'full_gym') as any}
                options={GYM_OPTS as any}
                onChange={(v) => patch({ gymProfileId: v })}
              />
            </div>
            <div className="av2-field" style={{ marginTop: 12 }}>
              <span className="av2-label">Точный инвентарь (необязательно)</span>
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
                      {armRu(ARM_EQUIP_RU, eq)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="av2-field" style={{ marginTop: 12 }}>
              <span className="av2-label">Защита суставов / ограничения</span>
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
                      {ip.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label="Пол"
                value={String(form.sex || 'male') as any}
                options={
                  [
                    { id: 'male', label: 'Мужской' },
                    { id: 'female', label: 'Женский' },
                  ] as any
                }
                onChange={(v) => patch({ sex: v })}
              />
            </div>
            <label className="av2-field" style={{ marginTop: 12 }}>
              <span className="av2-label">Слабые зоны (нажмите, чтобы выбрать)</span>
              <div className="av2-row">
                {ARM_MUSCLES.map((m) => {
                  const active = (form.weakPoints || []).includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      className="av2-chip"
                      aria-pressed={active}
                      onClick={() =>
                        patch({
                          weakPoints: active
                            ? (form.weakPoints || []).filter((x) => x !== m)
                            : [...(form.weakPoints || []), m].slice(0, 2),
                        })
                      }
                    >
                      {ARM_MUSCLE_RU[m] || m}
                    </button>
                  );
                })}
              </div>
            </label>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="av2-card">
            <div className="av2-grid2">
              <ChipRow
                label="Целевой объём"
                value={String(form.volumeGoal || 'mav') as any}
                options={VOLUME_OPTS as any}
                onChange={(v) => patch({ volumeGoal: v })}
              />
              <ChipRow
                label="Стратегия прогрессии"
                value={String(form.loadStrategy || 'auto') as any}
                options={LOAD_OPTS as any}
                onChange={(v) => patch({ loadStrategy: v as any })}
              />
            </div>
            <div className="av2-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!!form.volumeWave}
                onClick={() => patch({ volumeWave: !form.volumeWave })}
              >
                Волна объёма внутри фазы
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!!form.autoDeload}
                onClick={() => patch({ autoDeload: !form.autoDeload })}
              >
                Авто-делоад по ACWR/готовности
              </button>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={form.avoidAxialLoad === true}
                onClick={() => patch({ avoidAxialLoad: !form.avoidAxialLoad })}
              >
                Ограничить осевую нагрузку
              </button>
            </div>
            <div style={{ marginTop: 12 }}>
              <ChipRow
                label="Вход в мезоцикл"
                value={String(form.volumeRamp || 'standard') as any}
                options={
                  [
                    { id: 'standard', label: 'Стандартный' },
                    { id: 'preloaded', label: 'С предзагрузкой' },
                    { id: 'flat', label: 'Ровный' },
                  ] as any
                }
                onChange={(v) => patch({ volumeRamp: v as any })}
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
            <ArmNotice tone="info">ПЭД-контекст отключён в настройках.</ArmNotice>
          )
        ) : null}

        {step === 4 ? (
          <div className="av2-card">
            <h3 className="av2-card-title">Проверьте настройки и соберите план</h3>
            <dl className="av2-kv">
              <dt>Дисциплина / стиль</dt>
              <dd>
                {armRu(ARM_DISC_RU, form.discipline)} / {armRu(ARM_TECH_RU, form.technique)}
              </dd>
              <dt>Цель / уровень</dt>
              <dd>
                {armRu(ARM_GOAL_RU, form.goal)} / {armRu(ARM_LEVEL_RU, form.level)}
              </dd>
              <dt>Горизонт</dt>
              <dd>
                {form.weeks || 8} нед · {form.daysPerWeek || 4} дн/нед{' '}
                {form.maxSessionMinutes ? `· ≤${form.maxSessionMinutes} мин` : ''}
              </dd>
              <dt>Оборудование</dt>
              <dd>{armRu(ARM_GYM_RU, form.gymProfileId || 'full_gym')}</dd>
              <dt>Объём / прогрессия</dt>
              <dd>
                {armRu(ARM_VOLUME_RU, form.volumeGoal || 'mav')} / {armRu(ARM_LOAD_STRATEGY_RU, form.loadStrategy || 'auto')}
              </dd>
              <dt>ПЭД-статус</dt>
              <dd>{armRu(ARM_PED_STATUS_RU, form.pedStatus || 'none')} (без доз и назначений)</dd>
            </dl>
            <ArmNotice tone="info">
              Предпросмотр: {form.weeks || 8} нед × {form.daysPerWeek || 4} дн = {(form.weeks || 8) * (form.daysPerWeek || 4)}{' '}
              сессий · объём {armRu(ARM_VOLUME_RU, form.volumeGoal || 'mav')}
              {Array.isArray(form.injuries) && form.injuries.length ? ` · защита зон: ${form.injuries.length}` : ''}
            </ArmNotice>
            <div className="av2-grid2" style={{ marginTop: 12 }}>
              <label className="av2-field">
                <span className="av2-label">WorkMax по мышцам (кг, JSON — необязательно)</span>
                <textarea
                  className="av2-textarea"
                  value={proWorkMaxText}
                  onChange={(e) => setProWorkMaxText(e.target.value)}
                  placeholder='{"wrist_flexors":30,"pronators":22}'
                  aria-label="WorkMax JSON"
                />
              </label>
              <label className="av2-field">
                <span className="av2-label">Бенчмарки (JSON — необязательно)</span>
                <textarea
                  className="av2-textarea"
                  value={proBenchText}
                  onChange={(e) => setProBenchText(e.target.value)}
                  placeholder='{"rtKg":60,"pinchKg":20,"axleKg":150}'
                  aria-label="Бенчмарки JSON"
                />
              </label>
            </div>
            {busy ? <ArmLoading text="Собираем план с объяснениями…" /> : null}
          </div>
        ) : null}

        <div className="av2-footer-cta">
          <button
            type="button"
            className="av2-btn"
            disabled={step === 0 || busy}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            Назад
          </button>
          {step < 4 ? (
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              onClick={() => setStep((s) => Math.min(4, s + 1))}
            >
              Далее
            </button>
          ) : (
            <button
              type="button"
              className="av2-btn av2-btn-primary"
              disabled={busy}
              onClick={() => {
                const wm = parseJsonSafe<Record<string, number>>(proWorkMaxText, {});
                const bench = parseJsonSafe<Record<string, number>>(proBenchText, {});
                runBuild({
                  ...(buildArmQuickStartInput({}, { ...form, mode: 'standard', path: 'data' } as any) as any),
                  ...(Object.keys(wm).length ? { workMax: wm } : {}),
                  ...(Object.keys(bench).length ? { bench } : {}),
                } as ArmBuilderInput);
              }}
            >
              Собрать план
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
          <h2 className="av2-title">Арм-планировщик · Про</h2>
          <p className="av2-sub">Все параметры, библиотека, ПЭД, годовой план, объяснения, экспорт.</p>
        </div>
        <div className="av2-actions">
          <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
            ← На главную
          </button>
          <button
            type="button"
            className="av2-btn av2-btn-primary"
            disabled={busy}
            onClick={() => runBuild(proInput())}
          >
            Собрать план
          </button>
        </div>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      {error ? <ArmErrorState message={error} onRetry={() => setError(null)} /> : null}
      <div className="av2-tabs" role="tablist" aria-label="Разделы Про-режима">
        {(
          [
            ['data', 'Данные'],
            ['generation', 'Генерация'],
            ['ped', 'ПЭД'],
            ['library', 'Библиотека'],
            ['year', 'Год'],
            ['export', 'Экспорт'],
            ['coach', 'Тренер'],
            ['import', 'Протокол'],
            ['backup', 'Бэкап'],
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
          План
        </button>
      </div>
      {proTab === 'data' ? (
        <div className="av2-card">
          <div className="av2-grid2">
            <ChipRow
              label="Дисциплина"
              value={String(form.discipline || 'armwrestling') as any}
              options={DISC_OPTS as any}
              onChange={(v) => patch({ discipline: v })}
            />
            <ChipRow
              label="Цель"
              value={String(form.goal || 'strength') as any}
              options={GOAL_OPTS as any}
              onChange={(v) => patch({ goal: v })}
            />
            <ChipRow
              label="Уровень"
              value={String(form.level || 'intermediate') as any}
              options={LEVEL_OPTS as any}
              onChange={(v) => patch({ level: v })}
            />
            <ChipRow
              label="Стиль"
              value={String(form.technique || 'balanced') as any}
              options={TECH_OPTS as any}
              onChange={(v) => patch({ technique: v })}
            />
            <ChipRow
              label="Оборудование"
              value={String(form.gymProfileId || 'full_gym') as any}
              options={GYM_OPTS as any}
              onChange={(v) => patch({ gymProfileId: v })}
            />
            <ChipRow
              label="Пол"
              value={String(form.sex || 'male') as any}
              options={
                [
                  { id: 'male', label: 'Мужской' },
                  { id: 'female', label: 'Женский' },
                ] as any
              }
              onChange={(v) => patch({ sex: v })}
            />
          </div>
          <div className="av2-grid3" style={{ marginTop: 12 }}>
            <label className="av2-field">
              <span className="av2-label">Недель</span>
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
              <span className="av2-label">Дней/нед</span>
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
              <span className="av2-label">Дата старта</span>
              <input
                className="av2-input"
                inputMode="numeric"
                placeholder="2027-01-04"
                value={String(form.planStartWeek || '')}
                onChange={(e) => patch({ planStartWeek: e.target.value.trim() || undefined })}
              />
            </label>
            <div className="av2-field" style={{ gridColumn: '1 / -1' }}>
              <span className="av2-label">Сплит (подбор)</span>
              <div className="av2-row" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="av2-chip"
                  aria-pressed={proPattern === 'auto'}
                  onClick={() => setProPattern('auto')}
                >
                  Авто-подбор
                </button>
                {ARM_SPLIT_PATTERNS.slice(0, 10).map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className="av2-chip"
                    aria-pressed={proPattern === sp.id}
                    onClick={() => setProPattern(sp.id)}
                  >
                    {sp.name} ({sp.schedule?.length || 0}д)
                  </button>
                ))}
              </div>
            </div>
            <label className="av2-field">
              <span className="av2-label">Возраст</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.ageYears ?? '')}
                onChange={(e) => patch({ ageYears: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Вес, кг</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.bodyWeightKg ?? '')}
                onChange={(e) => patch({ bodyWeightKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Стаж, лет</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.trainingYears ?? '')}
                onChange={(e) => patch({ trainingYears: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Целевой вес, кг</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.targetWeightKg ?? '')}
                onChange={(e) => patch({ targetWeightKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Дата соревнования (YYYY-MM-DD)</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.competitionDateIso || '')}
                onChange={(e) => patch({ competitionDateIso: e.target.value.trim() || undefined })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Сон, ч</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.sleepHours ?? '')}
                onChange={(e) => patch({ sleepHours: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Стресс 0–10</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.stressLevel ?? '')}
                onChange={(e) => patch({ stressLevel: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">HRV, мс</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.hrvMs ?? '')}
                onChange={(e) => patch({ hrvMs: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">HRV baseline, мс</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.hrvBaselineMs ?? '')}
                onChange={(e) => patch({ hrvBaselineMs: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">HRV z-оценка</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.hrvBaselineZ ?? '')}
                onChange={(e) => patch({ hrvBaselineZ: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Болезненность 0–10</span>
              <input
                className="av2-input"
                inputMode="numeric"
                value={String(form.soreness010 ?? '')}
                onChange={(e) => patch({ soreness010: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Множитель восстановления 0.6–1.5</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.recoveryMultOverride ?? '')}
                onChange={(e) => patch({ recoveryMultOverride: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Шаг нагрузки, кг</span>
              <input
                className="av2-input"
                inputMode="decimal"
                value={String(form.loadIncrementKg ?? '')}
                onChange={(e) => patch({ loadIncrementKg: parseNumber(e.target.value) })}
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Лимит сессии, мин</span>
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
          <div className="av2-grid2" style={{ marginTop: 12 }}>
            <label className="av2-field">
              <span className="av2-label">WorkMax (JSON)</span>
              <textarea
                className="av2-textarea"
                value={proWorkMaxText}
                onChange={(e) => setProWorkMaxText(e.target.value)}
                placeholder='{"wrist_flexors":30}'
              />
            </label>
            <label className="av2-field">
              <span className="av2-label">Бенчмарки (JSON)</span>
              <textarea
                className="av2-textarea"
                value={proBenchText}
                onChange={(e) => setProBenchText(e.target.value)}
                placeholder='{"rtKg":60,"axleKg":150}'
              />
            </label>
          </div>
          <label className="av2-field" style={{ marginTop: 12 }}>
            <span className="av2-label">Пики (JSON-массив: week, priority A/B/C, name)</span>
            <textarea className="av2-textarea" value={proPeaksText} onChange={(e) => setProPeaksText(e.target.value)} />
          </label>
          <div className="av2-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.autoDeload === true}
              onClick={() => patch({ autoDeload: !form.autoDeload })}
            >
              Авто-делоад
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.volumeWave === true}
              onClick={() => patch({ volumeWave: !form.volumeWave })}
            >
              Волна объёма
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.avoidAxialLoad === true}
              onClick={() => patch({ avoidAxialLoad: !form.avoidAxialLoad })}
            >
              Ограничить осевую нагрузку
            </button>
            <button
              type="button"
              className="av2-chip"
              aria-pressed={form.fewerCompound === true}
              onClick={() => patch({ fewerCompound: !form.fewerCompound })}
            >
              Меньше многосуставных
            </button>
          </div>
          <div className="av2-field" style={{ marginTop: 12 }}>
            <span className="av2-label">Точный инвентарь (необязательно)</span>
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
                    {armRu(ARM_EQUIP_RU, eq)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="av2-field" style={{ marginTop: 12 }}>
            <span className="av2-label">Защита суставов / ограничения</span>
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
                    {ip.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <ArmCheckinCard week={1} onToast={flash} />
          </div>
          <div style={{ marginTop: 12 }}>
            {flags.armUnifiedMeasurements ? (
              <ArmMeasurementsCard
                onApplyBench={(bench) => {
                  setProBenchText(JSON.stringify(bench));
                  patch({ bench: bench as any });
                  flash('Бенчмарки из единого профиля замеров применены.');
                }}
              />
            ) : (
              <ArmNotice tone="info">Единый профиль замеров отключён флагом (armUnifiedMeasurements).</ArmNotice>
            )}
          </div>
        </div>
      ) : null}
      {proTab === 'generation' ? (
        <div className="av2-card">
          <div className="av2-grid2">
            <ChipRow
              label="Целевой объём"
              value={String(form.volumeGoal || 'mav') as any}
              options={VOLUME_OPTS as any}
              onChange={(v) => patch({ volumeGoal: v })}
            />
            <ChipRow
              label="Стратегия прогрессии"
              value={String(form.loadStrategy || 'auto') as any}
              options={LOAD_OPTS as any}
              onChange={(v) => patch({ loadStrategy: v as any })}
            />
            <ChipRow
              label="Вход в мезоцикл"
              value={String(form.volumeRamp || 'standard') as any}
              options={
                [
                  { id: 'standard', label: 'Стандартный' },
                  { id: 'preloaded', label: 'С предзагрузкой' },
                  { id: 'flat', label: 'Ровный' },
                ] as any
              }
              onChange={(v) => patch({ volumeRamp: v as any })}
            />
            <ChipRow
              label="Тип делоада"
              value={String(form.deloadType || 'volume') as any}
              options={
                [
                  { id: 'volume', label: 'Объёмный' },
                  { id: 'neural', label: 'Нейральный' },
                  { id: 'mini', label: 'Мини' },
                  { id: 'full_rest', label: 'Полный отдых' },
                ] as any
              }
              onChange={(v) => patch({ deloadType: v as any })}
            />
          </div>
          <p className="av2-sub" style={{ marginTop: 8 }}>
            В Про-режиме доступны все входы: объём (MEV/MAV/MRV), ramp/wave, стратегии, делоад, специализация,
            именной цикл, ограничения. Предпросмотр: {form.weeks || 8} нед × {form.daysPerWeek || 4} дн ={' '}
            {(form.weeks || 8) * (form.daysPerWeek || 4)} сессий.
          </p>
          <div className="av2-field" style={{ marginTop: 10 }}>
            <span className="av2-label">Именной цикл библиотеки (необязательно)</span>
            <div className="av2-row" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="av2-chip"
                aria-pressed={!form.cycleId}
                onClick={() => patch({ cycleId: undefined })}
              >
                Авто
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
                    {c.name} ({c.weeks}н)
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
                setProBenchText(JSON.stringify(bench));
                patch({ bench: bench as any });
                flash('Бенчмарки из профиля замеров применены.');
              }}
            />
            <ArmMevV2Card
              level={String(form.level || 'intermediate')}
              onApply={(res) => patch({ mevCalibration: res as any })}
              onToast={flash}
            />
            <ArmPlateauCard
              onApplySwap={(fromId, toId, toName) => {
                if (!activePlan) {
                  flash('Сначала соберите план, чтобы применить замену.');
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
                  flash(`Заменено в плане: ${changed} вхождений → ${toName}.`);
                } else {
                  flash('Упражнение не найдено в текущем плане.');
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
              Собрать план (Про)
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
        <ArmCoachWorkspaceCard
          plan={activePlan}
          onToast={flash}
          onOpenPlan={(p) => applyPlanCore(p, 'План атлета открыт.')}
        />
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
            setProPeaksText(JSON.stringify(peaks));
            flash(`Пики применены: ${peaks.length}, недель: ${weeks}.`);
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
          <ArmNotice tone="info">План ещё не собран. Нажмите «Собрать план» или откройте библиотеку.</ArmNotice>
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
          <ArmNotice tone="info">Сначала соберите план — затем доступен экспорт.</ArmNotice>
        )
      ) : null}
    </div>
  );

  const renderYear = () => (
    <div>
      <div className="av2-header">
        <h2 className="av2-title">Годовой план</h2>
        <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setScreen('home')}>
          ← На главную
        </button>
      </div>
      {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
      <ArmAnnualTimelineV2
        initialWeeks={Number(form.weeks) || 16}
        initialStartDate={String(form.planStartWeek || '')}
        initialPeaks={Array.isArray(form.peaks) ? (form.peaks as any) : undefined}
        onApplyPeaks={(peaks, weeks, startDate) => {
          patch({ peaks: peaks as any, weeks, ...(startDate ? { planStartWeek: startDate } : {}) });
          setProPeaksText(JSON.stringify(peaks));
          flash(`Пики применены: ${peaks.length}, недель: ${weeks}.`);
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
        {screen === 'plan' && activePlan ? (
          <>
            {toast ? <ArmNotice tone="ok">{toast}</ArmNotice> : null}
            {libraryMeta && (libraryMeta.warnings.length || libraryMeta.diff.length) ? (
              <ArmNotice tone={libraryMeta.warnings.length ? 'warn' : 'info'}>
                <div className="av2-row av2-row-between">
                  <span>
                    Адаптация программы: {libraryMeta.warnings.slice(0, 2).join('; ')}
                    {libraryMeta.diff.length ? ` (изменений: ${libraryMeta.diff.length})` : ''}
                  </span>
                  <button type="button" className="av2-btn av2-btn-ghost" onClick={() => setLibraryMeta(null)}>
                    Скрыть
                  </button>
                </div>
              </ArmNotice>
            ) : null}
            <ArmPlanViewerV2
              plan={activePlan}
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
              onUpdatePlan={(p) => setActivePlanAndPersist(p, setPlan, safePersistPlan)}
              onToast={flash}
              runtimeEnabled={flags.armRuntimeBridge}
            />
          </>
        ) : null}
        {screen === 'plan' && !activePlan ? (
          <ArmNotice tone="warn">
            <div className="av2-row av2-row-between">
              <span>План не найден — вернитесь на главную и соберите его.</span>
              <button type="button" className="av2-btn" onClick={() => setScreen('home')}>
                ← На главную
              </button>
            </div>
          </ArmNotice>
        ) : null}
        <ArmSheet open={glossaryOpen} title="Словарь ARM" onClose={() => setGlossaryOpen(false)}>
          <p className="av2-sub">Термины и определения ({ARM_GLOSSARY.length}).</p>
          <div style={{ maxHeight: '50vh', overflow: 'auto' }}>
            {ARM_GLOSSARY.map((t) => (
              <div key={t.termId} style={{ padding: '8px 0', borderBottom: '1px solid var(--av2-line)' }}>
                <strong>{t.title}</strong>
                <p className="av2-sub" style={{ margin: '4px 0 0' }}>
                  {t.shortDef}
                </p>
              </div>
            ))}
          </div>
        </ArmSheet>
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
