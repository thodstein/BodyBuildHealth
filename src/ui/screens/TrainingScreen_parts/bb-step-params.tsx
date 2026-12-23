/**
 * bb-step-params.tsx — шаг 1 ББ-авто («📋 Базовые параметры»).
 *
 * Рефактор дедупликации (аудит «дубли шаг 1-2», план
 * `docs/BB-AUTO-STEPS-DEDUP-PLAN.md`):
 *  - РОВНО ОДИН контрол на настройку: раньше общий хвост дублировал 7 настроек
 *    в режиме «Программы + Адаптировать» (интенсив-техника дублировалась ещё и
 *    в генерике двумя разными селектами);
 *  - единый стиль всех карточек — `BbCard`/`BbFoldCard` (иконка-тайл, подпись,
 *    бейдж, акцентная кромка);
 *  - честные гейты режима: «женский цикл»/«целевой % жира» живут в генерик-ветке
 *    (там их применяет движок), packing в режиме источника заблокирован с пояснением;
 *  - «Объёмный тренинг» прямо перечисляет эффекты (было непонятно «что даёт»),
 *    «Цель объёма» честно помечается перебитой, селект схемы показывает реальное
 *    состояние без display-подмены.
 */
import React from 'react';
import { PopupSelect, PopupNumber, PopupSelectSmart, PopupExerciseList } from '../SRCBBScreen_parts/TrainingPopups';
import { BbProgramLibraryPicker } from './BbProgramLibraryPicker';
import { InjurySelectCard, type InjurySelectEntry } from './InjurySelectCard';
import { BbRowSwitch, BbCard, BbFoldCard, WEAK_GROUPS, type PlanMode, type Step } from './bb-auto-constructor-shared';
import { BTN, BTN_GHOST, H, IN } from './training-ui';
import { PLATE_SET_PRESETS, type PlatePreset } from '../../../engines/bb/bb-plates.engine';
import { loadGymProfiles, type GymProfile } from '../../../engines/bb/bb-gym-profiles.engine';
import {
  DELOAD_PROTOCOLS,
  INTENSITY_TECHNIQUES,
  type LoadStrategy,
  type DeloadType,
  type IntensityTechnique,
} from '../../../engines/bb/bb-autocoach.engine';
import type { TempoProfile } from '../../../engines/bb/bb-tempo-rest';
import type { SessionMethodology } from '../../../engines/bb/bb-session-order.engine';
import { methodologyOptions, methodologySpecFor } from '../../../engines/bb/bb-methodology-spec';
import type { DUPMode } from '../../../engines/bb/bb-dup.engine';
import type { PED } from '../../../engines/bb/bb-ped-adaptation.engine';
import { computeAASEquivDose } from '../../../engines/bb/bb-ped-adaptation.engine';
import { jointGuardActive } from '../../../engines/bb/bb-joint-guard.engine';
import { getCycleById } from '../../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../../data/lms-cycles/lms-types';
import type { FullProgram } from '../../../engines/complete-program-library.engine';
import { BbWearableSyncBar } from './BbWearableSyncBar';
import { getBBSuggestions } from './bb-compat';
import { labTrainingAdjust } from './lab-training-adjust';
import { sessionLimitsFor } from '../../../engines/bb/bb-volume.engine';
import { loadSRPESessions } from '../../../engines/pro/srpe-store';
import { loadSessions as loadDiarySessions } from '../../../engines/workout-logger.engine';
import { acuteChronicRatio, toDailyLoads } from '../../../engines/pro/training-load.engine';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import {
  isMEVCalibrationComplete,
  mevCalibrationProgress,
  mevSignalDegradation,
  resolveMEVAfterCalibration,
  saveMEVCalibration,
  inferPersonalVolumeFromDiary,
  type MEVCalibration,
  type MEVSignal,
} from '../../../engines/bb/bb-mev-calibration.engine';
import type { TrainingProfile } from './training-profile';
import type { SavedBBPlan } from './bb-plans-store';
import { ruCount, RU_SETS } from '../../../engines/ru-plural';

const PARAMS_GOAL_RU: Record<string, string> = {
  mass: 'Масса',
  cut: 'Сушка',
  recomp: 'Рекомпозиция',
  maintenance: 'Поддержание',
  strength_mass: 'Сила + Масса',
  hypertrophy: 'Гипертрофия',
  strength: 'Сила',
  bodybuilding: 'Бодибилдинг',
  peaking: 'Пикинг',
  powerlifting: 'Пауэрлифтинг',
  athletic: 'Атлетизм',
  rehab: 'Реабилитация',
};
const PARAMS_LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Опытный',
  enhanced: 'На курсе (PED)',
};
const PARAMS_DIR_RU: Record<string, string> = {
  bodybuilding: 'Бодибилдинг',
  strength: 'Сила',
  both: 'Сила + ББ',
  powerbuilding: 'Пауэрбилдинг',
};
const PARAMS_CONF_RU: Record<string, string> = {
  high: 'высокая',
  medium: 'средняя',
  low: 'низкая',
};

const NullableNumInput: React.FC<{
  value: number | null | undefined;
  min: number;
  max: number;
  step?: number;
  placeholder?: string;
  style?: React.CSSProperties;
  onCommit: (v: number | null) => void;
}> = ({ value, min, max, step, placeholder, style, onCommit }) => {
  const [draft, setDraft] = React.useState(value == null ? '' : String(value));
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    if (!focused) setDraft(value == null ? '' : String(value));
  }, [value, focused]);
  const commit = () => {
    const raw = draft.trim().replace(',', '.');
    if (!raw) {
      setDraft('');
      if (value != null) onCommit(null);
      return;
    }
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(value == null ? '' : String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      value={focused ? draft : value == null ? '' : String(value)}
      placeholder={placeholder}
      aria-label={placeholder}
      data-min={min}
      data-max={max}
      data-step={step}
      onFocus={() => {
        setFocused(true);
        setDraft(value == null ? '' : String(value));
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(value == null ? '' : String(value));
          setFocused(false);
        }
      }}
      style={style}
    />
  );
};

export interface BbParamsStepProps {
  planMode: PlanMode;
  setPlanMode: React.Dispatch<React.SetStateAction<PlanMode>>;
  specializationSelection: React.ReactNode;
  mevCal: MEVCalibration | null;
  setMevCal: React.Dispatch<React.SetStateAction<MEVCalibration | null>>;
  mevDraft: MEVSignal;
  setMevDraft: React.Dispatch<React.SetStateAction<MEVSignal>>;
  startMEVCalibration: () => void;
  commitMEVWeek: () => void;
  resetMEVCalibration: () => void;
  bbSource: 'cycle' | 'program';
  setBbSource: React.Dispatch<React.SetStateAction<'cycle' | 'program'>>;
  selectedCycleId: string;
  setSelectedCycleId: React.Dispatch<React.SetStateAction<string>>;
  bbCyclesList: SRCycleTemplate[];
  setBbDays: React.Dispatch<React.SetStateAction<number>>;
  setBbWeeks: React.Dispatch<React.SetStateAction<number>>;
  selectedProgramId: string | null;
  bbLibraryPrograms: FullProgram[];
  applyProgramToBb: (program: FullProgram) => void;
  bbAdaptMode: 'faithful' | 'adapt';
  setBbAdaptMode: React.Dispatch<React.SetStateAction<'faithful' | 'adapt'>>;
  bbLevel: string;
  setBbLevel: React.Dispatch<React.SetStateAction<string>>;
  bbGoal: string;
  setBbGoal: React.Dispatch<React.SetStateAction<string>>;
  bbTrainingYears: number;
  setBbTrainingYears: React.Dispatch<React.SetStateAction<number>>;
  bbDays: number;
  bbWeeks: number;
  bbSuggest: ReturnType<typeof getBBSuggestions>;
  bbTrainingFocus: 'strength' | 'hypertrophy' | 'endurance';
  setBbTrainingFocus: React.Dispatch<React.SetStateAction<'strength' | 'hypertrophy' | 'endurance'>>;
  bbMethodology: SessionMethodology;
  setBbMethodology: React.Dispatch<React.SetStateAction<SessionMethodology>>;
  intensityTech: IntensityTechnique;
  setIntensityTech: React.Dispatch<React.SetStateAction<IntensityTechnique>>;
  dupMode: DUPMode;
  setDupMode: React.Dispatch<React.SetStateAction<DUPMode>>;
  dupRecommendChip: React.ReactNode;
  dupMuscles: string[];
  setDupMuscles: React.Dispatch<React.SetStateAction<string[]>>;
  supersetMode: 'none' | 'antagonist' | 'same_muscle' | 'giant';
  setSupersetMode: React.Dispatch<React.SetStateAction<'none' | 'antagonist' | 'same_muscle' | 'giant'>>;
  volumeScheme: 'standard' | 'gvt' | 'fst7' | 'gironda';
  setVolumeScheme: React.Dispatch<React.SetStateAction<'standard' | 'gvt' | 'fst7' | 'gironda'>>;
  pedDoses: Record<string, number>;
  peds: PED[];
  onCourse?: boolean;
  loadStrategy: LoadStrategy;
  setLoadStrategy: React.Dispatch<React.SetStateAction<LoadStrategy>>;
  onUserLoadStrategy: (v: string) => void;
  deloadType: DeloadType;
  setDeloadType: React.Dispatch<React.SetStateAction<DeloadType>>;
  onUserDeloadType: (v: string) => void;
  onUserIntensityTech: (v: string) => void;
  eccentricMult: number;
  setEccentricMult: React.Dispatch<React.SetStateAction<number>>;
  calorieSurplus: number;
  setCalorieSurplus: React.Dispatch<React.SetStateAction<number>>;
  rotationMode: 'forbid' | 'strict' | 'variety';
  setRotationMode: React.Dispatch<React.SetStateAction<'forbid' | 'strict' | 'variety'>>;
  intensityLevel: 'light' | 'moderate' | 'high';
  setIntensityLevel: React.Dispatch<React.SetStateAction<'light' | 'moderate' | 'high'>>;
  bbVolGoal: string;
  setBbVolGoal: React.Dispatch<React.SetStateAction<string>>;
  /** G1: сценарий входа в мезоцикл (standard/preloaded/flat). */
  bbVolumeRamp: 'standard' | 'preloaded' | 'flat';
  setBbVolumeRamp: React.Dispatch<React.SetStateAction<'standard' | 'preloaded' | 'flat'>>;
  /** G1: волновой вход внутри фазы (opt-in). */
  volumeWave?: boolean;
  setVolumeWave?: React.Dispatch<React.SetStateAction<boolean>>;
  onUserVolGoal: (v: string) => void;
  trainingVolumeMode: 'standard' | 'high';
  setTrainingVolumeMode: React.Dispatch<React.SetStateAction<'standard' | 'high'>>;
  avoidAxialLoadUi: boolean;
  setAvoidAxialLoadUi: React.Dispatch<React.SetStateAction<boolean>>;
  fewerCompound: boolean;
  setFewerCompound: React.Dispatch<React.SetStateAction<boolean>>;
  allowStrengthLifts: boolean;
  setAllowStrengthLifts: React.Dispatch<React.SetStateAction<boolean>>;
  abRotation: boolean;
  setAbRotation: React.Dispatch<React.SetStateAction<boolean>>;
  packingV2: boolean;
  setPackingV2: React.Dispatch<React.SetStateAction<boolean>>;
  autoRegOn: boolean;
  setAutoRegOn: React.Dispatch<React.SetStateAction<boolean>>;
  labAdjust: ReturnType<typeof labTrainingAdjust>;
  labMultOverride: number | null;
  setLabMultOverride: React.Dispatch<React.SetStateAction<number | null>>;
  recoveryOverride: number | null;
  setRecoveryOverride: React.Dispatch<React.SetStateAction<number | null>>;
  bbFavEx: string[];
  setBbFavEx: React.Dispatch<React.SetStateAction<string[]>>;
  bbExclEx: string[];
  setBbExclEx: React.Dispatch<React.SetStateAction<string[]>>;
  syncProf: (patch: Partial<TrainingProfile>) => void;
  bbEquipment: string[];
  setBbEquipment: React.Dispatch<React.SetStateAction<string[]>>;
  platePreset: string;
  setPlatePreset: React.Dispatch<React.SetStateAction<string>>;
  isFemaleProfile: boolean;
  cycleDay: number | undefined;
  setCycleDay: React.Dispatch<React.SetStateAction<number | undefined>>;
  /** M-07: осознанный opt-in лютеиновой модуляции объёма (по умолчанию выкл.). */
  cycleVolumeOptIn?: boolean;
  setCycleVolumeOptIn?: React.Dispatch<React.SetStateAction<boolean>>;
  /** M-09: профиль амплитуды (полная — дефолт). */
  romProfile?: 'full' | 'lengthened_partial' | 'stretch_emphasis';
  setRomProfile?: React.Dispatch<React.SetStateAction<'full' | 'lengthened_partial' | 'stretch_emphasis'>>;
  targetBodyFat: number | undefined;
  setTargetBodyFat: React.Dispatch<React.SetStateAction<number | undefined>>;
  wearableData: any;
  setWearableTick: React.Dispatch<React.SetStateAction<number>>;
  injuries: InjurySelectEntry[];
  setInjuries: React.Dispatch<React.SetStateAction<InjurySelectEntry[]>>;
  rehabMuscles: string[];
  setRehabMuscles: React.Dispatch<React.SetStateAction<string[]>>;
  mobilityRestrictions: string[];
  setMobilityRestrictions: React.Dispatch<React.SetStateAction<string[]>>;
  autoDeload: boolean;
  setAutoDeload: React.Dispatch<React.SetStateAction<boolean>>;
  savedPlans: SavedBBPlan[];
  usePreviousPlan: boolean;
  setUsePreviousPlan: React.Dispatch<React.SetStateAction<boolean>>;
  tempoProfile?: TempoProfile;
  setTempoProfile?: React.Dispatch<React.SetStateAction<TempoProfile>>;
  mesoTemplate?: 'classic' | 'resensitization' | 'metabolite';
  setMesoTemplate?: React.Dispatch<React.SetStateAction<'classic' | 'resensitization' | 'metabolite'>>;
  maxSessionMinutes?: number;
  setMaxSessionMinutes?: React.Dispatch<React.SetStateAction<number>>;
  rehabWeekStart?: number;
  setRehabWeekStart?: React.Dispatch<React.SetStateAction<number>>;
  vbtInput?: { lift: string; best: string; last: string };
  setVbtInput?: React.Dispatch<React.SetStateAction<{ lift: string; best: string; last: string }>>;
  flash: (m: string) => void;
  setStep: React.Dispatch<React.SetStateAction<Step>>;
  /** Wave 6: быстрый старт — собрать план в 1 клик по профилю. */
  onQuickBuild?: () => void;
}

const GRID2: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 };
const NOTE: React.CSSProperties = { fontSize: 10, color: 'var(--text, #fff)', lineHeight: 1.45 };

export const BbParamsStep: React.FC<BbParamsStepProps> = ({
  planMode,
  setPlanMode,
  specializationSelection,
  mevCal,
  setMevCal,
  mevDraft,
  setMevDraft,
  startMEVCalibration,
  commitMEVWeek,
  resetMEVCalibration,
  bbSource,
  setBbSource,
  selectedCycleId,
  setSelectedCycleId,
  bbCyclesList,
  setBbDays,
  setBbWeeks,
  selectedProgramId,
  bbLibraryPrograms,
  applyProgramToBb,
  bbAdaptMode,
  setBbAdaptMode,
  bbLevel,
  setBbLevel,
  bbGoal,
  setBbGoal,
  bbTrainingYears,
  setBbTrainingYears,
  bbDays,
  bbWeeks,
  bbSuggest,
  bbTrainingFocus,
  setBbTrainingFocus,
  bbMethodology,
  setBbMethodology,
  intensityTech,
  setIntensityTech,
  dupMode,
  setDupMode,
  dupRecommendChip,
  dupMuscles,
  setDupMuscles,
  supersetMode,
  setSupersetMode,
  volumeScheme,
  setVolumeScheme,
  pedDoses,
  peds,
  onCourse,
  loadStrategy,
  setLoadStrategy,
  onUserLoadStrategy,
  deloadType,
  setDeloadType,
  onUserDeloadType,
  onUserIntensityTech,
  eccentricMult,
  setEccentricMult,
  calorieSurplus,
  setCalorieSurplus,
  rotationMode,
  setRotationMode,
  intensityLevel,
  setIntensityLevel,
  bbVolGoal,
  setBbVolGoal,
  onUserVolGoal,
  bbVolumeRamp,
  setBbVolumeRamp,
  volumeWave,
  setVolumeWave,
  trainingVolumeMode,
  setTrainingVolumeMode,
  avoidAxialLoadUi,
  setAvoidAxialLoadUi,
  fewerCompound,
  setFewerCompound,
  allowStrengthLifts,
  setAllowStrengthLifts,
  abRotation,
  setAbRotation,
  packingV2,
  setPackingV2,
  autoRegOn,
  setAutoRegOn,
  labAdjust,
  labMultOverride,
  setLabMultOverride,
  recoveryOverride,
  setRecoveryOverride,
  bbFavEx,
  setBbFavEx,
  bbExclEx,
  setBbExclEx,
  syncProf,
  bbEquipment,
  setBbEquipment,
  platePreset,
  setPlatePreset,
  isFemaleProfile,
  cycleDay,
  setCycleDay,
  cycleVolumeOptIn = false,
  setCycleVolumeOptIn,
  romProfile = 'full',
  setRomProfile,
  targetBodyFat,
  setTargetBodyFat,
  wearableData,
  setWearableTick,
  injuries,
  setInjuries,
  rehabMuscles,
  setRehabMuscles,
  mobilityRestrictions,
  setMobilityRestrictions,
  autoDeload,
  setAutoDeload,
  savedPlans,
  usePreviousPlan,
  setUsePreviousPlan,
  tempoProfile = 'auto',
  setTempoProfile,
  mesoTemplate = 'classic',
  setMesoTemplate,
  maxSessionMinutes = 0,
  setMaxSessionMinutes,
  rehabWeekStart = 1,
  setRehabWeekStart,
  vbtInput,
  setVbtInput,
  flash,
  setStep,
  onQuickBuild,
}) => {
  const [paramsDepth, setParamsDepth] = React.useState<'basic' | 'pro'>(() => {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem('he_bb_params_depth') : null;
      if (v === 'pro' || v === 'basic') return v;
      return 'basic';
    } catch {
      return 'basic';
    }
  });
  const toggleParamsDepth = (mode: 'basic' | 'pro') => {
    setParamsDepth(mode);
    try {
      localStorage.setItem('he_bb_params_depth', mode);
    } catch {
      /* ignore */
    }
  };
  const isPrograms = planMode === 'programs';
  const isGeneric = planMode === 'generic_split';
  const limitText = (() => {
    try {
      const l = sessionLimitsFor({
        level: bbLevel,
        trainingYears: bbTrainingYears,
        peds,
        pedDoses,
        onCourse: onCourse ?? (peds.length > 0 || undefined),
        trainingVolumeMode,
      });
      return `${ruCount(l.maxWorkingSets, RU_SETS)} / ${l.maxExercises} упр.`;
    } catch {
      return '24/10';
    }
  })();
  const aasEquiv = computeAASEquivDose(pedDoses);
  // Joint-guard — из движка (canon bb-joint-guard): GH≥4 · GH≥2+AAS≥500 · lab<0.65.
  // UI-гейт FST-7 выровнен с движком: иначе выбор молча даунгрейдится до standard.
  const jgActive = jointGuardActive({
    hasGH: (pedDoses.GH || 0) > 0,
    ghDose: pedDoses.GH || 0,
    hasAAS: aasEquiv > 0,
    aasDose: aasEquiv,
    labMrvMultiplier: labMultOverride ?? labAdjust.mrvMultiplier,
  });
  const fst7Hint =
    (bbLevel !== 'enhanced' ? ' · FST-7 7-in-1: только enhanced.' : '') +
    ((pedDoses.insulin || 0) > 0 && !(aasEquiv > 0) && !((pedDoses.GH || 0) > 0)
      ? ' · Соло-инсулин: FST-7 запрещён.'
      : '') +
    (bbLevel === 'enhanced' && jgActive ? ' · Joint-guard активен (движок вернёт standard).' : '');
  const fst7Allowed =
    bbLevel === 'enhanced' &&
    !jgActive &&
    !((pedDoses.insulin || 0) > 0 && !(aasEquiv > 0) && !((pedDoses.GH || 0) > 0));

  return (
    <div>
      <div
        style={{
          ...H,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <span>📋 Шаг 1: Базовые параметры</span>
        <div
          role="group"
          aria-label="Режим настроек"
          style={{
            display: 'inline-flex',
            gap: 4,
            padding: 2,
            borderRadius: 10,
            background: 'var(--surface-subtle, rgba(255,255,255,0.05))',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          }}
        >
          <button
            type="button"
            data-bb="params-mode-basic"
            onClick={() => toggleParamsDepth('basic')}
            style={{
              minHeight: 44,
              padding: '4px 10px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              border: 'none',
              background: paramsDepth === 'basic' ? 'var(--accent, #00e68a)' : 'transparent',
              color: paramsDepth === 'basic' ? 'var(--accent-contrast, #06281c)' : 'var(--text, #fff)',
            }}
          >
            Базовый
          </button>
          <button
            type="button"
            data-bb="params-mode-pro"
            onClick={() => toggleParamsDepth('pro')}
            style={{
              minHeight: 44,
              padding: '4px 10px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              border: 'none',
              background: paramsDepth === 'pro' ? 'var(--accent, #00e68a)' : 'transparent',
              color: paramsDepth === 'pro' ? 'var(--accent-contrast, #06281c)' : 'var(--text, #fff)',
            }}
          >
            PRO
          </button>
        </div>
      </div>

      {onQuickBuild && (
        <div
          className="bb-auto-card"
          data-bb="quick-start-banner"
          style={{
            marginBottom: 10,
            padding: '10px 12px',
            borderRadius: 14,
            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
            border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 200px' }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--accent, #00e68a)' }}>
              ⚡ Быстрый старт по профилю
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--text-dim, rgba(255,255,255,0.82))', marginTop: 2 }}>
              {bbDays} дн/нед · {bbWeeks} нед · цель «{PARAMS_GOAL_RU[bbGoal] || bbGoal}» · уровень «
              {PARAMS_LEVEL_RU[bbLevel] || bbLevel}» — собрать оптимальный сплит сразу в 1 клик.
            </div>
          </div>
          <button
            type="button"
            data-bb="quick-start-btn"
            onClick={onQuickBuild}
            style={{ ...BTN, padding: '10px 14px', fontSize: 12, whiteSpace: 'nowrap' }}
          >
            ⚡ Собрать в 1 клик
          </button>
        </div>
      )}

      {/* M-03/D-05: честные ориентиры вместо «магии» — с уровнями и PMID. */}
      <details
        data-bb="science-defaults-card"
        style={{
          marginBottom: 10,
          padding: '8px 12px',
          borderRadius: 12,
          border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
          color: 'var(--text, #fff)',
        }}
      >
        <summary
          style={{
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 800,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          🔬 Что говорит наука: объём, RIR, отдых, частота, делод
        </summary>
        <div style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--text-dim, rgba(255,255,255,0.84))' }}>
          <div>
            • Объём: 12–20 сетов/мышцу/нед — защитимый стартовый диапазон (Tsartsapakis 2026, PMID 43081354); ≥10 сетов
            (Bernárdez-Vázquez 2022, PMID 35873210). MEV/MAV/MRV и капы — практическая эвристика, не доказанные пороги.
          </div>
          <div>
            • Усилие: RIR 1–3; отказ не обязателен при достаточном объёме (Refalo 2023, PMID 36334240; Robinson 2024,
            PMID 38970765).
          </div>
          <div>
            • Отдых: база 90–180 с; отдых &gt;60 с чуть лучше, при &gt;90 с явной разницы нет (Singer 2024, PMID
            39205815).
          </div>
          <div>• Частота: при равном объёме значимо не меняет гипертрофию (Schoenfeld 2019, PMID 30558493).</div>
          <div>
            • Периодизация: при равном объёме не меняет гипертрофию, но может помогать 1ПМ (Moesgaard 2022, PMID
            35044672).
          </div>
          <div>
            • Делод и ACWR: инструменты управления утомлением с низким уровнем доказательности (Pancar 2026, PMID
            41730991 — только новички) — эвристика, не медицинский порог.
          </div>
          <div>
            • Амплитуда: полная — дефолт; растянутые частичные — смешанные данные и опция (Pedrosa 2022, PMID 33977835;
            Wolf 2025, PMID 39959841; Havers 2025, PMID 41247250).
          </div>
          <div>
            • Профицит калорий: «оптимальные 250–500 ккал» не валидированы (Slater 2019, PMID 31482093); белок 1.6–2.4
            г/кг — ориентир (Morton 2018, PMID 28698222).
          </div>
        </div>
      </details>

      {/* M-09: амплитуда — полная по умолчанию; растянутые частичные — опция. */}
      {setRomProfile && (
        <div
          data-bb="rom-profile-card"
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 12,
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'var(--surface-subtle, rgba(255,255,255,0.03))',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 4 }}>📐 Амплитуда движения (ROM)</div>
          <div
            style={{
              fontSize: 10.5,
              color: 'var(--text-dim, rgba(255,255,255,0.76))',
              marginBottom: 6,
              lineHeight: 1.4,
            }}
          >
            Полная амплитуда — дефолт. Растянутые частичные — опция/акцент: данные смешанные (Pedrosa 2022, PMID
            33977835; Wolf 2025, PMID 39959841; Havers 2025, PMID 41247250), без обещания превосходства.
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                ['full', 'Полная'],
                ['stretch_emphasis', 'Акцент на растяжении'],
                ['lengthened_partial', 'Растянутые частичные (опция)'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-bb={`rom-profile-${id}`}
                aria-pressed={romProfile === id}
                onClick={() => setRomProfile(id)}
                style={{
                  minHeight: 44,
                  padding: '6px 10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  fontSize: 10.5,
                  fontWeight: 700,
                  background:
                    romProfile === id
                      ? 'var(--accent-soft, rgba(0,230,138,0.16))'
                      : 'var(--surface-subtle, rgba(255,255,255,0.04))',
                  border:
                    romProfile === id
                      ? '1px solid var(--accent, #00e68a)'
                      : '1px solid var(--border, rgba(255,255,255,0.12))',
                  color: romProfile === id ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 1. Источник программы: генерик-сплит или готовый цикл/программа */}
      <BbCard
        icon="📌"
        accent="var(--accent-purple, #a855f7)"
        title="Источник программы"
        desc="Генерик-сплит — полная авто-генерация по вашим параметрам. Программы — готовый цикл/программа из библиотеки: «точно» (дословно) или «адаптировать» под профиль."
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button"
            onClick={() => setPlanMode('generic_split')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: 10,
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 11,
              border: planMode === 'generic_split' ? '2px solid var(--accent-purple, #a855f7)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: planMode === 'generic_split' ? 'var(--surface-2, #181d26)' : 'var(--surface-2, #181d26)',
              color: planMode === 'generic_split' ? 'var(--accent-purple, #a855f7)' : 'var(--text, #fff)',
            }}
          >
            🧩 Генерик-сплит (авто-генерация)
          </button>
          <button type="button"
            onClick={() => setPlanMode('programs')}
            style={{
              flex: 1,
              padding: '8px 10px',
              borderRadius: 10,
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 11,
              border: planMode === 'programs' ? '2px solid var(--accent, #00e68a)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              background: planMode === 'programs' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
              color: planMode === 'programs' ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
            }}
          >
            📚 Программы (точно / адаптация)
          </button>
        </div>

        {isPrograms && (
          <>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button type="button"
                onClick={() => setBbSource('cycle')}
                style={{
                  flex: 1,
                  padding: '7px 8px',
                  borderRadius: 9,
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 11,
                  border: bbSource === 'cycle' ? '2px solid var(--accent, #00e68a)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: bbSource === 'cycle' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                  color: bbSource === 'cycle' ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
                }}
              >
                📋 ПРОФ-цикл
              </button>
              <button type="button"
                onClick={() => setBbSource('program')}
                style={{
                  flex: 1,
                  padding: '7px 8px',
                  borderRadius: 9,
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 11,
                  border: bbSource === 'program' ? '2px solid var(--info, #60a5fa)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: bbSource === 'program' ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--surface-2, #181d26)',
                  color: bbSource === 'program' ? 'var(--info, #60a5fa)' : 'var(--text, #fff)',
                }}
              >
                📚 Из библиотеки
              </button>
            </div>

            {bbSource === 'cycle' && (
              <div style={{ marginTop: 8 }}>
                <PopupSelect
                  label="BB-цикл"
                  value={selectedCycleId}
                  onChange={(v) => {
                    setSelectedCycleId(v);
                    const c = getCycleById(v);
                    if (c) {
                      setBbDays(c.meta.sessionsPerWeek);
                      setBbWeeks(c.meta.weeks);
                    }
                  }}
                  options={bbCyclesList.map((c) => ({
                    id: c.meta.id,
                    label: `${c.meta.title} (${c.meta.weeks} нед, ${c.meta.sessionsPerWeek}×/нед)`,
                    desc: c.meta.description?.slice(0, 120),
                  }))}
                />
                {selectedCycleId &&
                  (() => {
                    const c = getCycleById(selectedCycleId);
                    if (!c) return null;
                    return (
                      <div style={{ marginTop: 6, ...NOTE, lineHeight: 1.5 }}>
                        <div>
                          <b>Уровень:</b> {PARAMS_LEVEL_RU[c.meta.level] || c.meta.level}
                          {c.meta.targetFocus ? (
                            <>
                              {' '}
                              · <b>Фокус:</b>{' '}
                              {PARAMS_GOAL_RU[c.meta.targetFocus] ||
                                MUSCLE_LABEL_RU[c.meta.targetFocus] ||
                                c.meta.targetFocus}
                            </>
                          ) : null}
                        </div>
                        {c.meta.deloadWeeks && c.meta.deloadWeeks.length > 0 && (
                          <div>
                            <b>Разгрузка:</b> нед {c.meta.deloadWeeks.join(', ')}
                          </div>
                        )}
                        {c.meta.rirProgression && (
                          <div>
                            <b>RIR:</b> {c.meta.rirProgression.start}→{c.meta.rirProgression.end}
                          </div>
                        )}
                        {c.meta.phases && c.meta.phases.length > 0 && (
                          <div>
                            <b>Фазы:</b>{' '}
                            {c.meta.phases.map((ph) => ph.title || `нед ${ph.weekStart}-${ph.weekEnd}`).join(', ')}
                          </div>
                        )}
                        <div
                          style={{
                            marginTop: 4,
                            padding: '4px 8px',
                            borderRadius: 8,
                            background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                          }}
                        >
                          {c.meta.description?.slice(0, 200)}
                        </div>
                      </div>
                    );
                  })()}
              </div>
            )}

            {bbSource === 'program' && (
              <div style={{ marginTop: 8 }}>
                <BbProgramLibraryPicker
                  label="Программа"
                  value={selectedProgramId}
                  programs={bbLibraryPrograms}
                  onSelect={applyProgramToBb}
                />
                {selectedProgramId &&
                  (() => {
                    const p = bbLibraryPrograms.find((pr) => pr.id === selectedProgramId);
                    if (!p) return null;
                    return (
                      <div style={{ marginTop: 6, ...NOTE, lineHeight: 1.5 }}>
                        <div>
                          <b>Программа:</b> {p.name} · {p.author} · {PARAMS_LEVEL_RU[p.level] || p.level} ·{' '}
                          {p.daysPerWeek} дн/нед · {p.durationWeeks} нед · цель {PARAMS_GOAL_RU[p.goal] || p.goal}
                          {p.direction && p.direction !== p.goal
                            ? ` (${PARAMS_DIR_RU[p.direction] || p.direction})`
                            : ''}
                        </div>
                        {p.targetAudience && (
                          <div style={{ marginTop: 3 }}>
                            <b>Кому:</b> {p.targetAudience.slice(0, 160)}
                            {p.targetAudience.length > 160 ? '…' : ''}
                          </div>
                        )}
                        {p.warnings && p.warnings.length > 0 && (
                          <div
                            style={{
                              marginTop: 3,
                              padding: '4px 8px',
                              borderRadius: 8,
                              background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                              color: 'var(--warning, #fbbf24)',
                            }}
                          >
                            ⚠️ {p.warnings.slice(0, 2).join(' · ')}
                            {p.warnings.length > 2 ? '…' : ''}
                          </div>
                        )}
                        <div
                          style={{
                            marginTop: 4,
                            padding: '4px 8px',
                            borderRadius: 8,
                            background: 'var(--info-soft, rgba(56,189,248,0.14))',
                          }}
                        >
                          {p.description?.slice(0, 240)}
                        </div>
                      </div>
                    );
                  })()}
              </div>
            )}

            {/* Режим конвертации источника */}
            <div
              style={{
                marginTop: 10,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--info-soft, rgba(56,189,248,0.14))',
                border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--info, #60a5fa)', marginBottom: 6 }}>
                🔒 Режим конвертации программы
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button"
                  onClick={() => setBbAdaptMode('faithful')}
                  style={{
                    flex: 1,
                    padding: '7px 8px',
                    borderRadius: 9,
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: 10,
                    border: bbAdaptMode === 'faithful' ? '2px solid var(--info, #60a5fa)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: bbAdaptMode === 'faithful' ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--surface-2, #181d26)',
                    color: bbAdaptMode === 'faithful' ? 'var(--info, #60a5fa)' : 'var(--text, #fff)',
                  }}
                >
                  🎯 Точно по программе
                </button>
                <button type="button"
                  onClick={() => setBbAdaptMode('adapt')}
                  style={{
                    flex: 1,
                    padding: '7px 8px',
                    borderRadius: 9,
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: 10,
                    border: bbAdaptMode === 'adapt' ? '2px solid var(--accent, #00e68a)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: bbAdaptMode === 'adapt' ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                    color: bbAdaptMode === 'adapt' ? 'var(--accent, #00e68a)' : 'var(--text, #fff)',
                  }}
                >
                  🔧 Адаптировать
                </button>
              </div>
              <div style={{ marginTop: 6, ...NOTE, lineHeight: 1.4 }}>
                {bbAdaptMode === 'faithful'
                  ? 'Все недели, RIR/множители/фазы/warmup/rest/reps/notes берутся дословно из программы. Применяются только safety-фильтры (травмы/исключённые упражнения/оборудование).'
                  : 'Структура программы сохраняется, но применяются настройки секций ниже: слабые группы (+добивка), интенсив-техники, авто-делод, стратегия прогрессии, DUP/суперсеты, PED-фаза.'}
              </div>
            </div>

            {/* Честный гейт: что в режиме источника не действует */}
            <div
              style={{
                marginTop: 8,
                padding: '6px 8px',
                borderRadius: 8,
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                ...NOTE,
              }}
            >
              ⚠ В режиме источника не действует только packing-заливка (заливка до капов переписывала бы авторскую
              структуру программы) — контрол ниже заблокирован. Целевой % жира, женский цикл и оверрайды работают в
              обоих режимах.
            </div>
          </>
        )}
      </BbCard>

      {specializationSelection}

      {/* 2. Личный MEV — калибровка (необязательная) */}
      <BbFoldCard
        icon="🧪"
        accent="var(--info, #60a5fa)"
        title="Личный MEV (калибровка)"
        badge={
          mevCal
            ? isMEVCalibrationComplete(mevCal)
              ? '✅ калиброван'
              : `📈 нед ${mevCalibrationProgress(mevCal).weeksDone}`
            : 'не начата'
        }
        desc="Протокол RP: старт с MEV−2, +1 сет/нед, пока крепатура ≤2 и производительность не падает; 2 подряд недели деградации → фикс личного MEV. Применяется вместо таблицы (внутри капов)."
      >
        <button
          type="button"
          data-bb="mev-diary-calibrate"
          onClick={() => {
            try {
              const res = inferPersonalVolumeFromDiary(loadDiarySessions(), 8, bbLevel);
              saveMEVCalibration(res.suggestedCalibration);
              setMevCal(res.suggestedCalibration);
              flash(
                `📊 MEV по дневнику (достоверность: ${PARAMS_CONF_RU[res.confidence] || res.confidence}): ${res.notes[0] || 'готово'}`,
              );
            } catch {
              flash('⚠ Не удалось прочитать дневник тренировок');
            }
          }}
          style={{
            ...BTN_GHOST,
            width: '100%',
            marginBottom: 6,
            borderColor: 'var(--info-soft, rgba(56,189,248,0.14))',
            color: 'var(--bb-tint-93c5fd, #93c5fd)',
            fontSize: 11,
          }}
        >
          📊 Откалибровать MEV по дневнику (8 нед)
        </button>
        {!mevCal ? (
          <button type="button" style={{ ...BTN, width: '100%' }} onClick={startMEVCalibration}>
            🧪 Запустить калибровку MEV
          </button>
        ) : (
          <>
            {isMEVCalibrationComplete(mevCal) && mevCal.userMevByMuscle && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                {Object.entries(mevCal.userMevByMuscle).map(([m, v]) => (
                  <span
                    key={m}
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: 'var(--info-soft, rgba(56,189,248,0.14))',
                      color: 'var(--bb-tint-bfdbfe, #bfdbfe)',
                      border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                    }}
                  >
                    {MUSCLE_LABEL_RU[m] || m}: {v}
                  </span>
                ))}
              </div>
            )}
            {!isMEVCalibrationComplete(mevCal) && (
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--bb-tint-93c5fd, #93c5fd)', marginBottom: 4 }}>
                  Сигнал этой недели (после недели №{mevCal.weeks.length + 1}):
                </div>
                {(
                  [
                    ['pump', 'Накачка 0-5'],
                    ['soreness', 'Крепатура 0-5'],
                    ['performance', 'Производительность 0-5'],
                  ] as const
                ).map(([k, label]) => (
                  <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <span style={{ fontSize: 10, width: 120, opacity: 0.85 }}>{label}</span>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={1}
                      value={mevDraft[k]}
                      onChange={(e) => setMevDraft({ ...mevDraft, [k]: Number(e.target.value) })}
                      style={{ flex: 1, accentColor: 'var(--info, #60a5fa)' }}
                    />
                    <span style={{ fontSize: 10, fontWeight: 800, width: 16 }}>{mevDraft[k]}</span>
                  </div>
                ))}
                {mevSignalDegradation(mevDraft) && (
                  <div style={{ fontSize: 10, color: 'var(--warning, #fbbf24)', marginBottom: 4 }}>
                    ⚠ Сигнал деградации — MEV зафиксируется на прошлой неделе (если это 2-я подряд).
                  </div>
                )}
                <button type="button" style={{ ...BTN, width: '100%' }} onClick={commitMEVWeek}>
                  📈 Записать неделю
                </button>
              </div>
            )}
            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              {!isMEVCalibrationComplete(mevCal) && (
                <button type="button"
                  style={{ ...BTN_GHOST, flex: 1, fontSize: 10 }}
                  onClick={() => {
                    const r = resolveMEVAfterCalibration(mevCal);
                    saveMEVCalibration(r);
                    setMevCal(r);
                    flash('🧪 MEV зафиксирован вручную');
                  }}
                >
                  ✅ Завершить сейчас
                </button>
              )}
              <button type="button" style={{ ...BTN_GHOST, flex: 1, fontSize: 10 }} onClick={resetMEVCalibration}>
                🗑 Сбросить
              </button>
            </div>
          </>
        )}
      </BbFoldCard>

      {/* 3. Атлет — уровни/цель/объём (в режиме источника берутся из программы) */}
      {isGeneric && (
        <BbCard
          icon="🧬"
          accent="var(--warning, #f59e0b)"
          title="Атлет и горизонт"
          desc="Уровень, стаж и цель задают капы, фазы и фоновый подбор сплита. В режиме источника эти данные берутся из выбранной программы."
        >
          <div
            style={{
              marginBottom: 8,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'var(--warn-soft, rgba(255,165,2,0.14))',
              border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--warning, #f59e0b)', marginBottom: 4 }}>
              ★ Smart-подбор (цепочка)
            </div>
            <div style={{ ...NOTE, lineHeight: 1.5 }}>
              <div>
                <b style={{ color: 'var(--warning, #f59e0b)' }}>
                  Цель «
                  {bbGoal === 'mass'
                    ? 'Масса'
                    : bbGoal === 'cut'
                      ? 'Сушка'
                      : bbGoal === 'recomp'
                        ? 'Рекомпозиция'
                        : bbGoal === 'maintenance'
                          ? 'Поддержание'
                          : 'Сила+Масса'}
                  »:
                </b>{' '}
                {bbSuggest.goalDesc}
              </div>
              <div style={{ marginTop: 3 }}>
                <b style={{ color: 'var(--warning, #f59e0b)' }}>
                  Уровень «
                  {bbLevel === 'beginner'
                    ? 'Новичок'
                    : bbLevel === 'intermediate'
                      ? 'Средний'
                      : bbLevel === 'advanced'
                        ? 'Опытный'
                        : 'Enhanced'}
                  »:
                </b>{' '}
                {bbSuggest.levelDesc}
              </div>
            </div>
          </div>
          <div style={GRID2}>
            <PopupSelect
              label="Уровень"
              value={bbLevel}
              onChange={setBbLevel}
              options={[
                ['beginner', 'Новичок'],
                ['intermediate', 'Средний'],
                ['advanced', 'Опытный'],
                ['enhanced', 'Enhanced (PED)'],
              ].map(([id, label]) => ({ id, label }))}
            />
            <PopupNumber
              label="Стаж"
              value={bbTrainingYears}
              min={0}
              max={50}
              step={0.5}
              suffix=" лет"
              zeroIsValue={true}
              onChange={(v) => {
                setBbTrainingYears(v);
                syncProf({ trainingYears: v });
              }}
            />
            <PopupSelect
              label="Цель"
              value={bbGoal}
              onChange={setBbGoal}
              options={[
                ['mass', 'Мышечная масса'],
                ['cut', 'Сушка'],
                ['recomp', 'Рекомпозиция'],
                ['maintenance', 'Поддержание'],
                ['strength_mass', 'Сила + Масса'],
              ].map(([id, label]) => ({ id, label }))}
            />
            <PopupNumber label="Дней/нед" value={bbDays} min={2} max={7} onChange={(v) => setBbDays(v)} />
            <PopupNumber
              label="Недель мезо"
              value={bbWeeks}
              min={4}
              max={24}
              suffix=" нед"
              onChange={(v) => setBbWeeks(v)}
            />
          </div>
          {trainingVolumeMode === 'high' && (
            <div
              style={{
                marginTop: 6,
                padding: '5px 8px',
                borderRadius: 8,
                background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                ...NOTE,
              }}
            >
              ⤵ Цель объёма перебита режимом «Объёмный» (см. секцию «Объём»): сборка идёт на MRV.
            </div>
          )}
        </BbCard>
      )}

      {/* 4. Объём и 5. Методики (в базовом режиме скрыты за переключателем PRO) */}
      <div style={{ display: paramsDepth === 'basic' ? 'none' : undefined }}>
        {/* 4. Объём — один пульт: цель объёма + режим + схема памп-дней */}
        <BbCard
          icon="📦"
          accent="var(--bb-tint-3b82f6, #3b82f6)"
          title="Объём тренировки"
          desc="Три рычага: цель объёма (MEV/MAV/MRV), режим (обычный/объёмный) и схема памп-дней. Режим «Объёмный» перебивает цель на MRV и добавляет объём — см. разбор ниже."
        >
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              background: 'var(--info-soft, rgba(56,189,248,0.14))',
              border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
              marginBottom: 8,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--bb-tint-3b82f6, #3b82f6)', marginBottom: 6 }}>
              📦 Объёмный тренинг{' '}
              <span style={{ fontSize: 10, fontWeight: 400, color: 'var(--text, #fff)' }}>
                капы от уровня — новичок без фармы 60 сетов недоступно
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button"
                onClick={() => setTrainingVolumeMode('standard')}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 11,
                  border: trainingVolumeMode === 'standard' ? '2px solid var(--bb-tint-3b82f6, #3b82f6)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: trainingVolumeMode === 'standard' ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--surface-2, #181d26)',
                  color: trainingVolumeMode === 'standard' ? 'var(--bb-tint-3b82f6, #3b82f6)' : 'var(--text, #fff)',
                }}
              >
                Обычный
              </button>
              <button type="button"
                onClick={() => {
                  if (bbLevel === 'beginner' && peds.length === 0)
                    flash(
                      'Объёмный режим: капы сетов повышены (до 24/10), целевой объём у MRV. FST-7 и 8×8 открываются с уровня «Опытный»/«На курсе».',
                    );
                  setTrainingVolumeMode('high');
                }}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: 11,
                  border: trainingVolumeMode === 'high' ? '2px solid var(--warning, #f59e0b)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  background: trainingVolumeMode === 'high' ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-2, #181d26)',
                  color: trainingVolumeMode === 'high' ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)',
                }}
              >
                Объёмный
              </button>
            </div>
            <div style={{ marginTop: 6, ...NOTE, lineHeight: 1.5 }}>
              {trainingVolumeMode === 'standard' ? (
                <>Обычный: цель MAV (или выбранная), капы по уровню и фарме. Лимит: {limitText}.</>
              ) : (
                <>
                  Объёмный: ставит цель <b>MRV (+25–35%</b> по опыту/фарме), поднимает капы сессии ({limitText}) и
                  MRV-потолок. Схема «Стандартная» остаётся стандартной, а для GVT/FST-7/Gironda выберите нужный вариант
                  ниже (GVT/8×8 — с advanced+).
                </>
              )}
            </div>
          </div>

          <div style={GRID2}>
            {isGeneric ? (
              <PopupSelectSmart
                label="🎯 Цель объёма"
                value={bbVolGoal}
                onChange={onUserVolGoal}
                suggestedIds={bbSuggest.volumeGoal}
                suggestionReason="По цели и уровню"
                options={[
                  ['mev', 'Минимум (MEV)'],
                  ['mav', 'Оптимум (MAV)'],
                  ['mrv', 'Максимум (MRV)'],
                ].map(([id, label]) => ({ id, label }))}
              />
            ) : (
              <PopupSelect
                label="🎯 Цель объёма"
                value={bbVolGoal}
                onChange={(v) => setBbVolGoal(v)}
                options={[
                  ['mev', 'Минимум (MEV)'],
                  ['mav', 'Оптимум (MAV)'],
                  ['mrv', 'Максимум (MRV)'],
                ].map(([id, label]) => ({ id, label }))}
              />
            )}
            {isGeneric ? (
              <PopupSelect
                label="🚀 Вход в мезоцикл"
                value={bbVolumeRamp}
                onChange={(v) => setBbVolumeRamp(v as any)}
                options={[
                  { id: 'standard', label: 'Разгон — начать легко' },
                  { id: 'preloaded', label: 'Сразу разогнанный' },
                  { id: 'flat', label: 'Без разгона (ровно)' },
                ]}
              />
            ) : (
              <div style={{ ...NOTE, color: 'var(--warning, #f59e0b)' }}>
                🚀 Вход в мезоцикл: в режиме источника разгон задаёт сама программа — её понедельная раскладка % и есть
                кривая входа. Универсальный разгон применяется только к генерик-сплиту.
              </div>
            )}
            <div style={{ ...NOTE, color: 'var(--text, #fff)' }}>
              {isGeneric
                ? 'Разгон: первые недели легче цели — есть запас под рост веса и повторов. Сразу разогнанный — старт на цели (возврат после перерыва, короткий блок, повторный мезо). Мышцы на минимумах (руки в PPL, мелкие группы) выбор не двигает — они и так держат минимум.'
                : ''}
            </div>
            {isGeneric && setVolumeWave ? (
              <button type="button"
                onClick={() => setVolumeWave((v) => !v)}
                style={{
                  ...NOTE,
                  color: volumeWave ? 'var(--success, #22c55e)' : 'var(--text, #fff)',
                  border: `1px solid ${volumeWave ? 'var(--success, #22c55e)' : 'var(--border, rgba(255,255,255,0.12))'}`,
                  borderRadius: 10,
                  padding: '8px 10px',
                  background: volumeWave ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-subtle, rgba(255,255,255,0.02))',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                {volumeWave ? '✓ ' : ''}🌊 Волна внутри фазы: накопление → интенсификация (недельный объём волной)
              </button>
            ) : null}
            <PopupSelect
              label="📦 Схема объёма памп-дней"
              value={volumeScheme}
              onChange={(v) => setVolumeScheme(v as any)}
              hint={
                'Методики для памп-изоляций (кап 5 сетов/упр; FST-7 финишер — 7 одним движением). В коде: standard / gvt / fst7 / gironda.' +
                fst7Hint
              }
              options={[
                {
                  id: 'standard',
                  label: 'Стандартная (сбалансированный объём)',
                  desc: 'Авто-распределение: тяж — база, памп — изоляция. Баланс силы и объёма.',
                },
                {
                  id: 'gvt',
                  label: 'GVT 10×10 (только advanced/enhanced)',
                  desc: 'Немецкий объём 10×10, 60% 1ПМ, 60-90с пауза. Доступно с уровня advanced/enhanced.',
                },
                ...(fst7Allowed
                  ? [
                      {
                        id: 'fst7',
                        label: 'FST-7 (7×8-12 одним финишером)',
                        desc: 'Rambod: 7 сетов одной изоляцией в конце мышцы, 30-45с. Только enhanced без joint-guard.',
                      } as any,
                    ]
                  : []),
                {
                  id: 'gironda',
                  label: '8×8 Gironda (только advanced/enhanced)',
                  desc: '8×8, 45-60с пауза — плотный объём Жиронды. Доступно с уровня advanced/enhanced.',
                },
              ]}
            />
          </div>
        </BbCard>

        {/* 5. Методики — один контрол на настройку */}
        <BbCard
          icon="🧩"
          accent="var(--accent-purple, #a855f7)"
          title="Методики"
          desc="Как строится каждый день: порядок упражнений, интенсив-техники, волновая периодизация, суперсеты, темп, калорийный контекст, вариативность и плотность отдыха."
        >
          <div style={GRID2}>
            <PopupSelect
              label="🎯 Фокус тренировки"
              value={bbTrainingFocus}
              onChange={(v) => setBbTrainingFocus(v as 'strength' | 'hypertrophy' | 'endurance')}
              options={[
                {
                  id: 'strength',
                  label: 'Сила: RIR 1-2',
                  desc: 'Тяжёлые веса, низкая скорость, RIR 1-2 — максимальный механический натяг.',
                },
                {
                  id: 'hypertrophy',
                  label: 'Гипертрофия: RIR 2-3',
                  desc: 'Умеренные веса 8-12 повт, контроль темпа 3-1-1-0, объём для роста.',
                },
                {
                  id: 'endurance',
                  label: 'Выносливость: RIR 3-4',
                  desc: 'Лёгкие веса 15-20 повт, короткая пауза, метаболический стресс.',
                },
              ]}
            />
            <PopupSelect
              label="🧩 Методика порядка"
              value={bbMethodology}
              onChange={(v) => setBbMethodology(v as SessionMethodology)}
              hint={`Что методика реально меняет: порядок, отдых, схема объёма и финишер — подписи берутся из спека (${methodologySpecFor(bbMethodology).honestNote})`}
              options={methodologyOptions().map((o) => ({ id: o.id, label: o.label, desc: o.desc }))}
            />
            {isGeneric ? (
              <PopupSelectSmart
                label="🎯 Интенсив-техника"
                value={intensityTech}
                onChange={onUserIntensityTech}
                suggestedIds={bbSuggest.intensityTechnique}
                suggestionReason="По цели и уровню (цепочка)"
                options={[
                  {
                    id: 'auto' as any,
                    label: 'Авто по фазе',
                    desc: 'Accumulation → пауза-репс, intensification/peaking → rest-pause/dropset по профилю мышцы.',
                  },
                  {
                    id: 'none',
                    label: 'Выкл (без техник)',
                    desc: 'Отключить интенсив-техники — чистые рабочие подходы (рекомендуется новичкам и при восстановлении).',
                  },
                  {
                    id: 'rest_pause',
                    label: 'Рест-пауза',
                    desc: 'Финал 8 повт + 15с пауза → 3-4 + 15с → 3-4. Продлевает подход без сброса веса.',
                  },
                  { id: 'drop_set', label: 'Дроп-сет', desc: 'После отказа −20% веса → 6 повт, ещё −20% → 4 повт.' },
                  { id: 'myo_reps', label: 'Myo-reps', desc: 'Активация 12-15 повт, затем 4×4 с 5с паузой.' },
                  {
                    id: 'pause_rep',
                    label: 'Пауза-репс',
                    desc: 'Пауза 2-3с внизу каждого повтора — убирает читинг, усиливает растянутую.',
                  },
                  {
                    id: 'mechanical_drop',
                    label: 'Мех. дроп-сет',
                    desc: 'Смена угла/хвата без отдыха (жим гантелей → разводка).',
                  },
                  {
                    id: 'negative',
                    label: 'Негативы (3-4с)',
                    desc: 'Медленный негатив 3-4с, быстрый подъём — акцент на эксцентрике.',
                  },
                ]}
              />
            ) : (
              <PopupSelect
                label="🎯 Интенсив-техника"
                value={intensityTech}
                onChange={(v) => setIntensityTech(v as IntensityTechnique)}
                hint="Техника на последнем подходе. auto = авто по фазе, none = полностью выключено."
                options={[
                  {
                    id: 'auto' as any,
                    label: 'Авто по фазе',
                    desc: 'Accumulation → пауза-репс, intensification → rest-pause/dropset.',
                  },
                  { id: 'none', label: 'Выкл (без техник)', desc: 'Отключить интенсив-техники полностью.' },
                  { id: 'rest_pause', label: 'Рест-пауза', desc: 'Финал 8 + 15с → 3-4 + 15с → 3-4.' },
                  { id: 'drop_set', label: 'Дроп-сет', desc: '−20% веса → 6 повт, ещё −20% → 4 повт.' },
                  { id: 'myo_reps', label: 'Myo-reps', desc: '12-15 + 4×4 с 5с паузой.' },
                  { id: 'pause_rep', label: 'Пауза-репс', desc: 'Пауза 2-3с внизу.' },
                  { id: 'mechanical_drop', label: 'Мех. дроп-сет', desc: 'Смена угла/хвата без отдыха.' },
                  { id: 'negative', label: 'Негативы (3-4с)', desc: 'Медленный негатив 3-4с.' },
                ]}
              />
            )}
            <PopupSelect
              label="🌊 Волновая периодизация (DUP)"
              value={dupMode}
              onChange={(v) => setDupMode(v as DUPMode)}
              hint="Чередование стимулов внутри недели — в коде: none / heavy_light / strength_hypertrophy / full_dup (Schoenfeld 2017)"
              options={[
                {
                  id: 'none',
                  label: 'Выкл (стандартная периодизация)',
                  desc: 'Блочная периодизация: накопление → интенсификация → разгрузка.',
                },
                {
                  id: 'heavy_light',
                  label: 'Тяж/лёг (2 дня)',
                  desc: 'Чередование тяжёлых и лёгких дней — тяж сила, лёгк объём/техника.',
                },
                {
                  id: 'strength_hypertrophy',
                  label: 'Сила/гипертрофия (2 дня)',
                  desc: 'День силы 4-6 повт RIR 1-2 + день гипертрофии 10-15 RIR 2-3.',
                },
                {
                  id: 'full_dup',
                  label: 'Полный DUP (3 дня)',
                  desc: 'Сила / гипертрофия / выносливость. Максимум вариативности, нужен опыт ≥2 года.',
                },
              ]}
            />
            <PopupSelect
              label="🔗 Суперсеты"
              value={supersetMode}
              onChange={(v) => setSupersetMode(v as 'none' | 'antagonist' | 'same_muscle' | 'giant')}
              hint="В коде: none / antagonist / same_muscle / giant. Выполняются без отдыха между упражнениями пары."
              options={[
                { id: 'none', label: 'Выкл', desc: 'По очереди с полным отдыхом. Максимум силы в каждом движении.' },
                {
                  id: 'antagonist',
                  label: 'Антагонисты (пары)',
                  desc: 'Грудь ↔ спина, бицепс ↔ трицепс. Экономия 30% времени.',
                },
                {
                  id: 'same_muscle',
                  label: 'Одна группа (пробить)',
                  desc: 'Компаунд + изоляция одной мышцы без отдыха — сильный памп.',
                },
                {
                  id: 'giant',
                  label: 'Гигант-сет (3 упр. одной группы)',
                  desc: 'Три упражнения одной группы подряд без отдыха. Для продвинутых, RIR 3+.',
                },
              ]}
            />
            <PopupSelect
              label="⬇️ Эксцентрик"
              value={Number(eccentricMult || 1).toFixed(1)}
              onChange={(v) => setEccentricMult(parseFloat(v))}
              hint="Множитель эксцентрики — в коде eccentricMult: 1.0 / 1.1 / 1.2 (Schoenfeld 2021)."
              options={[
                { id: '1.0', label: '1.0 — Норма', desc: 'Концентрика = эксцентрика. Стандартный темп 2-1-1-0.' },
                { id: '1.1', label: '1.1 — +10%', desc: 'Медленнее опускание, умеренный рост стимула.' },
                {
                  id: '1.2',
                  label: '1.2 — +20%',
                  desc: 'Выраженный акцент на негативе, требует техники и восстановления.',
                },
              ]}
            />
            <PopupNumber
              label="🍽️ Профицит калорий (ккал/день)"
              value={calorieSurplus}
              zeroIsValue={true}
              onChange={(v) => setCalorieSurplus(Math.round(v))}
              step={50}
              min={-500}
              max={1000}
              hint="Профицит >100 → +5% MRV, >300 → +10% MRV. Дефицит <-200 → -20% MRV. 0 = нейтрально (Helms 2022)."
            />
            <PopupSelect
              label="🔄 Вариативность упражнений"
              value={rotationMode}
              onChange={(v) => setRotationMode(v as any)}
              hint="Как часто менять упражнения — в коде rotationMode: forbid / strict / variety."
              options={[
                {
                  id: 'forbid',
                  label: '🚫 Запрет — одни и те же',
                  desc: 'Стабильная прогрессия по весам весь мезоцикл.',
                },
                {
                  id: 'strict',
                  label: '📅 Строгий — смена раз в 4 недели',
                  desc: 'Смена на границе фаз — баланс стабильности и разнообразия.',
                },
                {
                  id: 'variety',
                  label: '🎨 Разнообразие — при 2×/мышцу',
                  desc: 'Чередование углов при 2+ тренировках мышцы — снижает привыкание.',
                },
              ]}
            />
            <PopupSelect
              label="⏱ Плотность (отдых)"
              value={intensityLevel}
              onChange={(v) => setIntensityLevel(v as any)}
              hint="Управляет паузой между подходами (не интенсивностью-техникой). В коде intensityLevel: light / moderate / high."
              options={[
                {
                  id: 'light',
                  label: '🌿 Лёгкая — отдых +20%',
                  desc: 'Тяж 3 мин, памп 75с. Подходит при плохом восстановлении.',
                },
                {
                  id: 'moderate',
                  label: '⚖️ Умеренная — стандарт',
                  desc: 'Тяж 2-3 мин, памп 60с. Оптимум для большинства.',
                },
                {
                  id: 'high',
                  label: '🔥 Высокая — отдых −20%',
                  desc: 'Тяж 1.5 мин, памп 45с. Высокая плотность, метаболический стресс.',
                },
              ]}
            />
            {setMesoTemplate && (
              <PopupSelect
                label="🧬 Шаблон мезоцикла"
                value={mesoTemplate}
                onChange={(v) => setMesoTemplate(v as any)}
                hint="classic: стандарт; resensitization: мягкая 1–2 нед (×0.65); metabolite: финишный памп 15–25 повт."
                options={[
                  {
                    id: 'classic',
                    label: 'Классический',
                    desc: 'Стандартная периодизация накопление → интенсификация → делод.',
                  },
                  {
                    id: 'resensitization',
                    label: 'Ресенситизация (1–2 нед)',
                    desc: 'Низкий объём ×0.65 и высокий RIR в начале блока для восстановления чувствительности к стимулу.',
                  },
                  {
                    id: 'metabolite',
                    label: 'Метаболитный финал',
                    desc: 'Последние 1–2 рабочие недели: 15–25 повторов, короткий отдых 40с, высокий памп.',
                  },
                ]}
              />
            )}
            {setMaxSessionMinutes && (
              <PopupSelect
                label="⏱ Лимит времени сессии"
                value={String(maxSessionMinutes)}
                onChange={(v) => setMaxSessionMinutes(Number(v) || 0)}
                hint="При превышении бюджета автоматически связывает антагонисты в суперсеты и бережно подрезает подсобку."
                options={[
                  { id: '0', label: 'Без лимита', desc: 'Полный расчётный объём без жёсткого ограничения минут.' },
                  {
                    id: '45',
                    label: 'до 45 мин (экспресс)',
                    desc: 'Принудительные суперсеты и сжатие второстепенных сетов.',
                  },
                  { id: '60', label: 'до 60 мин', desc: 'Оптимальный зал-бюджет с суперсетами при перегрузе.' },
                  { id: '75', label: 'до 75 мин', desc: 'Умеренный лимит для 4–5 групповых тренировок.' },
                  { id: '90', label: 'до 90 мин', desc: 'Просторный лимит для тяжёлых и объёмных сплитов.' },
                ]}
              />
            )}
            {setTempoProfile && (
              <PopupSelect
                label="🎼 Профиль темпа (TUT)"
                value={tempoProfile}
                onChange={(v) => setTempoProfile(v as TempoProfile)}
                hint="Схема эксцентрической/паузовой фазы для всех рабочих недель (в делоаде — 2-0-1-0)."
                options={[
                  {
                    id: 'auto',
                    label: 'Авто по упражнению/фазе',
                    desc: 'Умный выбор (база 2-0-1-0, растяжение 3-1-1-0, пик 3-0-1-2).',
                  },
                  {
                    id: 'hypertrophy_controlled',
                    label: 'Контроль гипертрофии (3-0-1-1)',
                    desc: 'Управляемый 3с спуск + 1с фиксация пика.',
                  },
                  {
                    id: 'lengthened_pause',
                    label: 'Пауза в растяжении (3-2-1-0)',
                    desc: '2с пауза в нижней растянутой позиции — акцент на растяжение.',
                  },
                  {
                    id: 'explosive_power',
                    label: 'Взрывной силовой (2-0-1-0)',
                    desc: 'Чёткий спуск 2с и мощный быстрый подъём.',
                  },
                  {
                    id: 'constant_tension',
                    label: 'Постоянное напряжение (2-0-2-1)',
                    desc: 'Непрерывная работа без расслабления в нижней/верхней точках.',
                  },
                  {
                    id: 'slow_eccentric',
                    label: 'Медленный негатив (4-1-1-0)',
                    desc: '4с опускание + 1с пауза — максимальный механический стимул.',
                  },
                ]}
              />
            )}
          </div>
          <div style={{ marginTop: 4, ...NOTE }}>
            {(intensityTech as string) === 'auto'
              ? 'Авто по фазе: накопление → пауза-репс, интенсификация/пик → рест-пауза или дроп-сет.'
              : INTENSITY_TECHNIQUES[intensityTech]?.description || 'Без техники'}
          </div>
          {dupRecommendChip}
          {dupMode !== 'none' && (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--bb-tint-22d3ee, #22d3ee)', marginBottom: 4 }}>
                🎯 Per-muscle DUP (пусто = ко всем primary):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {WEAK_GROUPS.map(([id, l]) => {
                  const on = dupMuscles.includes(id);
                  return (
                    <button type="button"
                      key={id}
                      onClick={() => setDupMuscles(on ? dupMuscles.filter((x) => x !== id) : [...dupMuscles, id])}
                      style={{
                        padding: '3px 7px',
                        borderRadius: 999,
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: 'pointer',
                        minHeight: 44,
                        background: on ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--surface-subtle, rgba(255,255,255,0.03))',
                        border: on
                          ? '1px solid var(--info-soft, rgba(56,189,248,0.14))'
                          : '1px solid var(--border, rgba(255,255,255,0.08))',
                        color: on ? 'var(--bb-tint-22d3ee, #22d3ee)' : 'var(--text, #fff)',
                      }}
                    >
                      {on ? '✓ ' : ''}
                      {l}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </BbCard>

        {/* 6. Прогрессия и разгрузка — общий блок для обоих режимов */}
        <BbCard
          icon="📈"
          accent="var(--accent, #00e68a)"
          title="Прогрессия и разгрузка"
          desc="Как растёт нагрузка по неделям и когда автоматически ставится разгрузка."
        >
          {isGeneric ? (
            <PopupSelectSmart
              label="Стратегия прогрессии"
              value={loadStrategy}
              onChange={onUserLoadStrategy}
              suggestedIds={bbSuggest.loadStrategy}
              suggestionReason={bbSuggest.goalDesc.split('.')[0]}
              options={[
                { id: 'double_progression', label: '🔄 Двойная прогрессия: сначала повторы → потом вес (рекоменд.)' },
                { id: 'linear', label: '📈 Линейная: +2.5 кг/нед для compounds, +1 кг для изоляции' },
                { id: 'wave', label: '🌊 Волновая: 3-нед микроциклы (тяж/ср/лёг)' },
                { id: 'rpe_based', label: '🎯 RPE-базированная: авто-подбор веса по ощущению (продвинутый)' },
                { id: 'top_set_backoff', label: '🏆 Топ-сет + бэк-офф (−12% веса на 2..N сеты)' },
                { id: 'dynamic_double', label: '⚡ Динамическая двойная (посетовая прогрессия)' },
                { id: 'rep_goal', label: '🎯 Суммарная цель повторов (Rep Goal)' },
                { id: 'step_loading', label: '📶 Ступенчатая (2–3 нед плато → шаг вверх)' },
              ]}
            />
          ) : (
            <PopupSelect
              label="📈 Стратегия прогрессии"
              value={loadStrategy}
              onChange={(v) => setLoadStrategy(v as LoadStrategy)}
              options={[
                {
                  id: 'double_progression',
                  label: 'Двойная прогрессия',
                  desc: 'Сначала добить повторы, затем +5% веса.',
                },
                { id: 'linear', label: 'Линейная', desc: '+2.5 кг/нед компаунд, +1 кг изоляция.' },
                { id: 'wave', label: 'Волновая', desc: '3-нед волны тяж/сред/лёг.' },
                { id: 'rpe_based', label: 'RPE-based', desc: 'Вес по ощущению RPE (авто-регуляция).' },
                {
                  id: 'top_set_backoff',
                  label: 'Топ-сет + бэк-офф',
                  desc: '1-й тяжёлый топ-сет, далее −12% и +2 повт.',
                },
                { id: 'dynamic_double', label: 'Динамическая двойная', desc: 'Каждый сет прогрессирует независимо.' },
                { id: 'rep_goal', label: 'Rep Goal', desc: 'Фиксированный суммарный порог повторов до шага.' },
                { id: 'step_loading', label: 'Step-loading', desc: 'Закрепление веса 2-3 недели, затем шаг.' },
              ]}
            />
          )}
          <div style={{ marginTop: 4, ...NOTE }}>
            {loadStrategy === 'double_progression' &&
              'Стратегия PRO-бодибилдеров: добейте повторы до верхней границы, затем повысьте вес на 1 шаг.'}
            {loadStrategy === 'linear' &&
              'Классическая силовая прогрессия: еженедельное прибавление веса. Эффективно для новичков и среднего уровня.'}
            {loadStrategy === 'wave' &&
              'Продвинутая периодизация: 3-нед циклы тяжёлая/средняя/лёгкая неделя. Управление утомлением.'}
            {loadStrategy === 'rpe_based' &&
              'Для опытных: вес подбирается по ощущению (RPE). Авто-регуляция под текущее состояние.'}
            {loadStrategy === 'top_set_backoff' &&
              'Первый рабочий сет тяжёлый на силу/натяжение, сеты 2..N со сбросом 12% для объёма гипертрофии.'}
            {loadStrategy === 'dynamic_double' &&
              'Независимая прогрессия в каждом подходе без ожидания отстающих сетов.'}
            {loadStrategy === 'rep_goal' &&
              'Накапливайте повторы до целевого суммарного порога подхода, затем повышайте вес.'}
            {loadStrategy === 'step_loading' &&
              'Удерживайте рабочий вес 2–3 недели для адаптации связок, затем уверенный шаг вверх.'}
          </div>
          <div style={{ marginTop: 8 }}>
            <BbRowSwitch
              checked={autoDeload}
              onChange={setAutoDeload}
              icon="🛡️"
              accent="var(--success, #22c55e)"
              title="Авто-разгрузка при ACWR > 1.3"
              desc="Автоматически вставить разгрузочную неделю при перегрузке (ACWR > 1.3)"
              ariaLabel="Авто-разгрузка"
            />
          </div>
          {autoDeload && (
            <div style={{ marginTop: 2 }}>
              {isGeneric ? (
                <PopupSelectSmart
                  label="Тип разгрузки"
                  value={deloadType}
                  onChange={onUserDeloadType}
                  suggestedIds={bbSuggest.deloadType}
                  suggestionReason="По цели"
                  options={[
                    { id: 'pump', label: '🩸 Pump-разгрузка: лёгкие веса, высокие повторы (рекоменд.)' },
                    { id: 'neural', label: '🧠 Нейральная: низкий объём, умеренный вес, долгий отдых' },
                    { id: 'full_rest', label: '😴 Полный отдых: минимальная активность, только при перетрене' },
                    { id: 'mini', label: '🪶 Мини-делоад: −1-2 сета, вес почти тот же, без смены схемы' },
                  ]}
                />
              ) : (
                <PopupSelect
                  label="📉 Тип разгрузки"
                  value={deloadType}
                  onChange={(v) => setDeloadType(v as DeloadType)}
                  hint="В коде: pump / neural / full_rest / mini"
                  options={[
                    { id: 'pump', label: 'Pump-разгрузка', desc: 'Лёгкие веса 15-20 повт.' },
                    { id: 'neural', label: 'Нейр-разгрузка', desc: 'Мало сетов, умеренный вес.' },
                    { id: 'full_rest', label: 'Полный отдых', desc: '20% объёма, 40% веса.' },
                    { id: 'mini', label: 'Мини-делоад', desc: '−1-2 сета, вес почти тот же.' },
                  ]}
                />
              )}
              <div
                style={{
                  marginTop: 4,
                  padding: '4px 8px',
                  borderRadius: 8,
                  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
                  ...NOTE,
                }}
              >
                {DELOAD_PROTOCOLS[deloadType]?.description}
              </div>
            </div>
          )}
        </BbCard>

        {/* 7. Оверрайды — работают в обоих режимах (generic + program/adapt) */}
        <BbCard
          icon="⚙️"
          accent="var(--info, #60a5fa)"
          title="Оверрайды (ручные)"
          desc="Ручные поправки к авто-множителям: лабораторная коррекция MRV и множитель восстановления (в режиме источника применяются в adapt-конвертации). PED-буст считается отдельно — из доз на шаге 2."
        >
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, ...NOTE }}>
              Лаб-множитель MRV (авто {labAdjust.mrvMultiplier.toFixed(2)}):
              <NullableNumInput
                value={labMultOverride}
                min={0.5}
                max={1.5}
                step={0.05}
                placeholder="авто"
                onCommit={setLabMultOverride}
                style={{ ...IN, width: 55, minHeight: 48 }}
              />
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, ...NOTE }}>
              Множитель восстановления (0.6–1.5, авто 1.0):
              <NullableNumInput
                value={recoveryOverride}
                min={0.6}
                max={1.5}
                step={0.05}
                placeholder="1.0"
                onCommit={setRecoveryOverride}
                style={{ ...IN, width: 55, minHeight: 48 }}
              />
            </label>
            <button type="button"
              onClick={() => {
                setLabMultOverride(null);
                setRecoveryOverride(null);
                flash('Оверрайды сброшены — авто');
              }}
              style={{
                padding: '3px 8px',
                borderRadius: 6,
                fontSize: 10,
                cursor: 'pointer',
                border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                background: 'transparent',
                color: 'var(--text, #fff)',
              }}
            >
              Сбросить
            </button>
          </div>
          <div
            style={{
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 10,
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
              ...NOTE,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {(() => {
              try {
                const srpe: any = (loadSRPESessions as any)();
                if (!srpe || srpe.length < 2)
                  return (
                    <>
                      <span>📊 ACWR: нет данных sRPE (нужно ≥2 сессии)</span>
                      <span>дефицит/восстановление — кнопкой Авто-делод</span>
                    </>
                  );
                const acwr = (acuteChronicRatio as any)((toDailyLoads as any)(srpe));
                const ratio = acwr?.ratio ?? 1;
                const zone =
                  ratio > 1.5
                    ? '🔴 опасно'
                    : ratio > 1.3
                      ? '🟡 осторожность'
                      : ratio < 0.8
                        ? '🔵 недогруз'
                        : '🟢 норма';
                return (
                  <>
                    <span>
                      📊 ACWR {ratio.toFixed(2)} — {zone}
                    </span>
                    <span style={{ fontSize: 10 }}>дефицит/восстановление — Авто-делод</span>
                  </>
                );
              } catch {
                return <span>📊 ACWR: —</span>;
              }
            })()}
          </div>
          {setVbtInput && (
            <div
              style={{
                marginTop: 8,
                padding: '8px 10px',
                borderRadius: 10,
                background: 'var(--surface-2, #181d26)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--bb-tint-c4b5fd, #c4b5fd)', marginBottom: 4 }}>
                ⚡ VBT (потеря скорости до сборки)
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ minWidth: 150, flex: '1 1 150px' }}>
                  <PopupSelect
                    label="Упражнение"
                    value={vbtInput?.lift ?? ''}
                    onChange={(v) => setVbtInput((p) => ({ ...p, lift: v }))}
                    options={[
                      { id: '', label: '— не выбрано —' },
                      { id: 'squat', label: 'Присед со штангой' },
                      { id: 'bench', label: 'Жим лёжа' },
                      { id: 'deadlift', label: 'Становая тяга' },
                      { id: 'incline_bench', label: 'Жим наклонный' },
                      { id: 'rdl', label: 'Румынская тяга' },
                      { id: 'ohp', label: 'Жим над головой' },
                      { id: 'row', label: 'Тяга в наклоне' },
                    ]}
                  />
                </div>
                <input
                  type="number"
                  step="0.02"
                  min={0}
                  max={2}
                  placeholder="лучш. м/с"
                  value={vbtInput?.best ?? ''}
                  onChange={(e2) => setVbtInput((p) => ({ ...p, best: e2.target.value }))}
                  style={{ ...IN, width: 85, minHeight: 48 }}
                />
                <input
                  type="number"
                  step="0.02"
                  min={0}
                  max={2}
                  placeholder="посл. м/с"
                  value={vbtInput?.last ?? ''}
                  onChange={(e2) => setVbtInput((p) => ({ ...p, last: e2.target.value }))}
                  style={{ ...IN, width: 85, minHeight: 48 }}
                />
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-dim, rgba(255,255,255,0.72))', marginTop: 4 }}>
                Если потеря скорости ≥25%, срез объёма и +1 RIR применяются только к Неделе 1.
              </div>
            </div>
          )}
        </BbCard>

        {/* 8. Подбор упражнений — единый список в обоих режимах */}
        <BbCard
          icon="🏋️"
          accent="var(--bb-tint-22d3ee, #22d3ee)"
          title="Подбор упражнений"
          desc="Фильтры пула, авто-регуляция и персональные предпочтения. Синхронизируется с профилем (🧬 Профиль тренированности)."
        >
          <BbRowSwitch
            checked={avoidAxialLoadUi}
            onChange={setAvoidAxialLoadUi}
            icon="🚫"
            accent="var(--danger, #ef4444)"
            title="Исключить осевую нагрузку"
            desc="Убрать упражнения с нагрузкой на позвоночник (приседы, тяги со штангой)"
          />
          <BbRowSwitch
            checked={fewerCompound}
            onChange={setFewerCompound}
            icon="🏗️"
            accent="var(--warning, #f59e0b)"
            title="Меньше многосуставных"
            desc="Больше замен на тренажёры и изолирующие упражнения"
          />
          <BbRowSwitch
            checked={allowStrengthLifts}
            onChange={setAllowStrengthLifts}
            icon="🏋️"
            accent="var(--bb-tint-3b82f6, #3b82f6)"
            disabled={bbGoal !== 'strength_mass'}
            title="Становая / жим стоя"
            desc={bbGoal === 'strength_mass' ? 'Включить становую и жим стоя в план' : 'Доступно в цели «Сила + Масса»'}
          />
          <BbRowSwitch
            checked={abRotation}
            onChange={setAbRotation}
            icon="🔀"
            accent="var(--bb-tint-22d3ee, #22d3ee)"
            title="A/B ротация паттернов"
            desc="Одинаковые дни недели — разные движения (generic + adapt; faithful дословно)"
          />
          <BbRowSwitch
            checked={autoRegOn}
            onChange={setAutoRegOn}
            icon="🤖"
            accent="var(--success, #22c55e)"
            title="Авто-регуляция по готовности"
            desc="Объём/вес/RIR корректируются по сну, HRV, стрессу и ACWR (работает в обоих режимах)"
          />
          <BbRowSwitch
            checked={packingV2}
            onChange={setPackingV2}
            icon="📦"
            accent="var(--accent-purple, #a78bfa)"
            disabled={isPrograms}
            title="Packing заливка"
            desc={
              isPrograms
                ? 'Только генерик-сплит — в режиме источника не действует'
                : 'Сеты льются в терпеливые движения до их капа (6/5/4) с пирамидой весов; сумма сетов неизменна'
            }
          />
          {isPrograms && packingV2 && (
            <div style={{ ...NOTE, marginTop: 4, color: 'var(--warning, #f59e0b)' }}>
              ⚠ Тогл включён, но в режиме источника не применяется (программа идёт дословно/адаптированно, без заливки).
            </div>
          )}
          <div style={{ ...GRID2, marginTop: 8 }}>
            <PopupExerciseList
              label="⭐ Любимые упражнения"
              ids={bbFavEx}
              onChange={(ids) => {
                setBbFavEx(ids);
                syncProf({ favoriteExercises: ids });
              }}
              accent="var(--accent, #00e68a)"
            />
            <PopupExerciseList
              label="✕ Не любимые"
              ids={bbExclEx}
              onChange={(ids) => {
                setBbExclEx(ids);
                syncProf({ excludedExercises: ids });
              }}
              accent="var(--danger, #ef4444)"
            />
          </div>
          <div style={{ marginTop: 4, ...NOTE }}>
            Любимые получают приоритет при отборе, не любимые исключаются из генерации. Синхронизируется с профилем.
          </div>
        </BbCard>

        {/* 9. Оборудование и загрузка */}
        <BbCard
          icon="🏗️"
          accent="var(--info, #60a5fa)"
          title="Оборудование и загрузка"
          desc="Ограничивает пул отбора и округляет веса к реально достижимым на вашем наборе пластин."
        >
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--bb-tint-93c5fd, #93c5fd)', marginBottom: 4 }}>
              🏛 Профиль зала (быстрый выбор)
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {loadGymProfiles().map((gp: GymProfile) => (
                <button
                  key={gp.id}
                  type="button"
                  data-bb={`gym-profile-${gp.id}`}
                  onClick={() => {
                    setBbEquipment([...gp.equipment]);
                    if (gp.platePreset) setPlatePreset(gp.platePreset as PlatePreset['id']);
                    if (setMaxSessionMinutes && typeof gp.maxSessionMinutes === 'number')
                      setMaxSessionMinutes(gp.maxSessionMinutes);
                    flash(`🏛 Профиль «${gp.name}» применён`);
                  }}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 10,
                    fontSize: 10.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
                    background: 'var(--info-soft, rgba(56,189,248,0.14))',
                    color: 'var(--text, #fff)',
                  }}
                >
                  {gp.icon ? `${gp.icon} ` : ''}
                  {gp.name}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {(
              [
                ['barbell', 'Штанга'],
                ['dumbbell', 'Гантели'],
                ['cable', 'Блок/кроссовер'],
                ['machine', 'Тренажёр'],
                ['kettlebell', 'Гири'],
                ['bodyweight', 'Свой вес'],
                ['bands', 'Резинки'],
              ] as const
            ).map(([id, label]) => {
              const on = bbEquipment.includes(id);
              return (
                <button type="button"
                  key={id}
                  onClick={() =>
                    setBbEquipment((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
                  }
                  style={{
                    padding: '5px 10px',
                    borderRadius: 14,
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    border: on ? '1px solid var(--info, #60a5fa)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: on ? 'var(--info-soft, rgba(56,189,248,0.14))' : 'var(--surface-2, #181d26)',
                    color: on ? 'var(--info, #60a5fa)' : 'var(--text, #fff)',
                  }}
                >
                  {label}
                  {on ? ' ✓' : ''}
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 4, ...NOTE }}>
            Если ничего не выбрано — используются все упражнения. Выбор ограничивает пул отбора.
          </div>
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--bb-tint-93c5fd, #93c5fd)', marginBottom: 4 }}>
              🏋️ Набор пластин (микрозагрузка)
            </div>
            <div style={{ ...NOTE, opacity: 0.9, marginBottom: 6 }}>
              Веса плана округляются к реально достижимым на вашем наборе (стандарт / микрозагрузка / домашний /
              машины-шаг 1).
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {PLATE_SET_PRESETS.map((p) => (
                <button type="button"
                  key={p.id}
                  onClick={() => setPlatePreset(p.id)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 999,
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                    minHeight: 44,
                    background: platePreset === p.id ? 'rgba(147,197,253,0.15)' : 'var(--surface-2, #181d26)',
                    border:
                      platePreset === p.id ? '1px solid rgba(147,197,253,0.4)' : '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    color: platePreset === p.id ? 'var(--bb-tint-93c5fd, #93c5fd)' : 'var(--text, #fff)',
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </BbCard>

        {/* 10. Здоровье и восстановление */}
        <BbCard
          icon="🩺"
          accent="var(--accent-pink, #f472b6)"
          title="Здоровье и восстановление"
          desc="Травмы защищают мышцу, мобильность — конкретные движения; сон/HRV перекрывают профиль. Женский цикл и целевой % жира применяются в обоих режимах (adapt-конвертация источника)."
        >
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              background: 'var(--info-soft, rgba(56,189,248,0.14))',
              border: '1px solid var(--info-soft, rgba(56,189,248,0.14))',
              marginBottom: 8,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--bb-tint-93c5fd, #93c5fd)', marginBottom: 4 }}>
              📱 Восстановление (носимое / ручной)
            </div>
            <div style={{ ...NOTE, opacity: 0.9, marginBottom: 6 }}>
              Утренний HRV и сон перекрывают профиль в recovery (сохраняется в локальный профиль носимого устройства).
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <NullableNumInput
                value={wearableData?.morningHRV ?? null}
                min={10}
                max={200}
                step={1}
                placeholder="утр. HRV (мс)"
                onCommit={(v) => {
                  try {
                    const next = { ...(wearableData || {}) } as Record<string, any>;
                    if (v == null) {
                      delete next.morningHRV;
                    } else next.morningHRV = v;
                    if (Object.keys(next).length === 0) localStorage.removeItem('he_wearable_daily');
                    else localStorage.setItem('he_wearable_daily', JSON.stringify(next));
                    setWearableTick((t) => t + 1);
                  } catch {
                    /* noop */
                  }
                }}
                style={{
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  borderRadius: 6,
                  color: 'var(--text, #fff)',
                  fontSize: 11,
                  padding: '6px 8px',
                  width: 115,
                  minHeight: 44,
                }}
              />
              <NullableNumInput
                value={wearableData?.sleepHours ?? null}
                min={1}
                max={14}
                step={0.5}
                placeholder="сон (ч)"
                onCommit={(v) => {
                  try {
                    const next = { ...(wearableData || {}) } as Record<string, any>;
                    if (v == null) {
                      delete next.sleepHours;
                    } else next.sleepHours = v;
                    if (Object.keys(next).length === 0) localStorage.removeItem('he_wearable_daily');
                    else localStorage.setItem('he_wearable_daily', JSON.stringify(next));
                    setWearableTick((t) => t + 1);
                  } catch {
                    /* noop */
                  }
                }}
                style={{
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                  borderRadius: 6,
                  color: 'var(--text, #fff)',
                  fontSize: 11,
                  padding: '6px 8px',
                  width: 95,
                  minHeight: 44,
                }}
              />
              {(wearableData?.morningHRV != null || wearableData?.sleepHours != null) && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('he_wearable_daily');
                      setWearableTick((t) => t + 1);
                    } catch {
                      /* noop */
                    }
                  }}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                    background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                    color: 'var(--danger, #f87171)',
                    fontSize: 11,
                    cursor: 'pointer',
                    minHeight: 44,
                  }}
                >
                  ✕ Сбросить
                </button>
              )}
            </div>
            {paramsDepth === 'pro' && (
              <BbWearableSyncBar wearableData={wearableData} onSynced={() => setWearableTick((t) => t + 1)} />
            )}
          </div>

          {(isFemaleProfile || bbGoal === 'cut' || bbGoal === 'recomp') && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              {isFemaleProfile && (
                <div
                  style={{
                    flex: '1 1 220px',
                    padding: 10,
                    borderRadius: 10,
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-pink, #f472b6)', marginBottom: 4 }}>
                    🌸 Женский цикл
                  </div>
                  <div style={{ ...NOTE, opacity: 0.9, marginBottom: 4 }}>
                    День цикла (1–28) — для контекста. Влияние фазы на результативность тривиально/индивидуально
                    (McNulty 2020, PMID 32661839), поэтому объём по умолчанию НЕ меняется.
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={cycleDay ?? ''}
                    placeholder="день цикла"
                    onChange={(e) => setCycleDay(e.target.value ? Number(e.target.value) : undefined)}
                    style={{
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 16,
                      padding: '8px 10px',
                      width: 90,
                      minHeight: 48,
                    }}
                  />
                  {setCycleVolumeOptIn && (
                    <button
                      type="button"
                      data-bb="cycle-optin"
                      aria-pressed={cycleVolumeOptIn}
                      onClick={() => setCycleVolumeOptIn((v) => !v)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        marginTop: 8,
                        minHeight: 44,
                        padding: '6px 10px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        fontSize: 10.5,
                        fontWeight: 700,
                        textAlign: 'left',
                        background: cycleVolumeOptIn
                          ? 'var(--accent-soft, rgba(0,230,138,0.14))'
                          : 'var(--surface-subtle, rgba(255,255,255,0.04))',
                        border: cycleVolumeOptIn
                          ? '1px solid var(--accent-soft, rgba(0,230,138,0.14))'
                          : '1px solid var(--border, rgba(255,255,255,0.12))',
                        color: 'var(--text, #fff)',
                      }}
                    >
                      <span>{cycleVolumeOptIn ? '✓' : '○'}</span>
                      <span>Учитывать лютеиновую фазу (−5% объёма, эвристика; opt-in)</span>
                    </button>
                  )}
                </div>
              )}
              {(bbGoal === 'cut' || bbGoal === 'recomp') && (
                <div
                  style={{
                    flex: '1 1 220px',
                    padding: 10,
                    borderRadius: 10,
                    background: 'var(--danger-soft, rgba(255,71,87,0.14))',
                    border: '1px solid var(--danger-soft, rgba(255,71,87,0.14))',
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--danger, #f87171)', marginBottom: 4 }}>
                    🎯 Целевой % жира
                  </div>
                  <div style={{ ...NOTE, opacity: 0.9, marginBottom: 4 }}>
                    Далеко от цели → объём ближе к MEV (сохранение мышц); близко → полный объём.
                  </div>
                  <input
                    type="number"
                    min={3}
                    max={50}
                    step={0.5}
                    value={targetBodyFat ?? ''}
                    placeholder="%"
                    onChange={(e) => setTargetBodyFat(e.target.value ? Number(e.target.value) : undefined)}
                    style={{
                      background: 'var(--surface-2, #181d26)',
                      border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 16,
                      padding: '8px 10px',
                      width: 80,
                      minHeight: 48,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {paramsDepth === 'pro' && <InjurySelectCard injuries={injuries} onChange={setInjuries} />}

          <div
            style={{
              marginTop: 8,
              padding: 10,
              borderRadius: 10,
              background: 'var(--accent-soft, rgba(0,230,138,0.14))',
              border: '1px solid var(--accent-soft, rgba(0,230,138,0.14))',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success, #34d399)', marginBottom: 4 }}>
              🩹 Реабилитация (возврат мышцы)
            </div>
            <div style={{ ...NOTE, opacity: 0.9, marginBottom: 6 }}>
              Прогрессивная рампа: нед 1-2 ×50% объёма / ×70% вес, далее ramp к полному (не пересекается со щадящими
              травмами).
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {WEAK_GROUPS.map(([id, l]) => {
                const on = rehabMuscles.includes(id);
                return (
                  <button type="button"
                    key={id}
                    onClick={() => setRehabMuscles(on ? rehabMuscles.filter((x) => x !== id) : [...rehabMuscles, id])}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      minHeight: 44,
                      background: on ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-2, #181d26)',
                      border: on ? '1px solid var(--accent-soft, rgba(0,230,138,0.14))' : '1px solid var(--border, rgba(255,255,255,0.08))',
                      color: on ? 'var(--success, #34d399)' : 'var(--text, #fff)',
                    }}
                  >
                    {on ? '✓ ' : ''}
                    {l}
                  </button>
                );
              })}
            </div>
            {rehabMuscles.length > 0 && setRehabWeekStart && (
              <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11, color: 'var(--text, #fff)' }}>Старт реабилитации (неделя):</span>
                <PopupNumber
                  label=""
                  value={rehabWeekStart}
                  min={1}
                  max={12}
                  suffix=" нед"
                  onChange={(v) => setRehabWeekStart(Math.max(1, Math.round(v)))}
                />
              </div>
            )}
          </div>

          <div
            style={{
              marginTop: 8,
              padding: 10,
              borderRadius: 10,
              background: 'var(--warn-soft, rgba(255,165,2,0.14))',
              border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--warning, #f59e0b)', marginBottom: 4 }}>
              🦴 Ограничения мобильности{' '}
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: 'var(--warn-soft, rgba(255,165,2,0.14))',
                  border: '1px solid var(--warn-soft, rgba(255,165,2,0.14))',
                }}
              >
                биомеханика
              </span>
            </div>
            <div style={{ ...NOTE, opacity: 0.9, marginBottom: 6 }}>
              Такие упражнения будут заменены на биомеханически безопасные альтернативы.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(
                [
                  { id: 'shoulder', icon: '🤸', label: 'Плечи', desc: 'жим над головой, за голову, тяга к подбородку' },
                  { id: 'hip', icon: '🦵', label: 'Таз', desc: 'глубокие приседы, sissy, гоблет' },
                  { id: 'ankle', icon: '🦶', label: 'Голеностоп', desc: 'приседания, выпады, болгарские' },
                  { id: 'lower_back', icon: '🔙', label: 'Поясница', desc: 'становая, тяга в наклоне, RDL' },
                  { id: 'wrist', icon: '✋', label: 'Запястья', desc: 'сгибания со штангой, франц. жим' },
                ] as const
              ).map((r) => {
                const active = mobilityRestrictions.includes(r.id);
                return (
                  <button type="button"
                    key={r.id}
                    onClick={() =>
                      setMobilityRestrictions((prev) => (active ? prev.filter((x) => x !== r.id) : [...prev, r.id]))
                    }
                    style={{
                      padding: '7px 10px',
                      borderRadius: 10,
                      fontSize: 11,
                      cursor: 'pointer',
                      textAlign: 'left',
                      minWidth: '110px',
                      flex: '1 1 auto',
                      border: active ? '1px solid var(--warning, #f59e0b)' : '1px solid var(--border, rgba(255,255,255,0.1))',
                      background: active ? 'var(--warn-soft, rgba(255,165,2,0.14))' : 'var(--surface-subtle, rgba(255,255,255,0.03))',
                      color: active ? 'var(--warning, #f59e0b)' : 'var(--text, #fff)',
                    }}
                  >
                    <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                      {r.icon} {r.label} {active && <span style={{ marginLeft: 'auto', fontSize: 10 }}>✕</span>}
                    </div>
                    <div style={{ fontSize: 10, opacity: 0.75, marginTop: 2, lineHeight: 1.3 }}>{r.desc}</div>
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text, #fff)', lineHeight: 1.45 }}>
              💡 <b>Чем отличается от «Травм»:</b> травмы защищают <b>мышцу</b> (исключение или щадящая нагрузка), а
              мобильность — конкретные <b>движения</b>. Работают вместе, не дублируя друг друга.
            </div>
          </div>
        </BbCard>
      </div>
      {/* Базовый режим: быстрый доступ к травмам и синхронизации телеметрии без PRO-настроек */}
      {paramsDepth === 'basic' && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <InjurySelectCard injuries={injuries} onChange={setInjuries} />
          <BbWearableSyncBar wearableData={wearableData} onSynced={() => setWearableTick((t) => t + 1)} />
        </div>
      )}

      {savedPlans.length > 0 && (
        <BbRowSwitch
          checked={usePreviousPlan}
          onChange={setUsePreviousPlan}
          icon="🔗"
          accent="var(--accent, #00e68a)"
          title="Cross-mesocycle: прогрессия из последнего плана"
          desc={savedPlans[0]?.name || ''}
          ariaLabel="Прогрессия из последнего плана"
        />
      )}
      {/* D-04: дубль CTA удалён — навигация шага в sticky-баре конструктора. */}
</div>
  );
};
