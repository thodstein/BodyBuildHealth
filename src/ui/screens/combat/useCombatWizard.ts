/**
 * useCombatWizard.ts — хук состояния визарда единоборств (вынесен из CombatConstructor для декомпозиции).
 * Инкапсулирует: дисциплина/цель/уровень/недели/дни, весогонка, методика, DUP, периодизация, вне зала/спарринг, стиль, оборудование, травмы, мобильность, workMax, VBT, ACWR/HRV, pattern, history.
 * CombatConstructor остаётся тонким оркестратором шагов.
 */
import { useState, useMemo, useEffect } from 'react';
import type {
  CombatInput,
  CombatPlan,
  CombatMevCalibration,
  CombatSourceTemplate,
} from '../../../engines/combat/combat.types';
import type { OutsideLoad } from '../../../engines/outside-load.engine';
import { defaultOutsideLoadFor, computeOutsideMetrics } from '../../../engines/outside-load.engine';
import { loadCombatMevCalibration } from '../../../engines/combat/combat-mev-calibration';
import { localIsoDate } from '../../../core/local-date';
import {
  combatACWR,
  combatACWRHonest,
  combatHrvReport,
  combatHrvReportWithSource,
} from '../../../engines/combat/combat-monitoring.engine';
import { sparringToOutsideLoad, normalizeSparringLoad } from '../../../engines/combat/combat-sparring.engine';
import { loadAnnualCB } from '../../../engines/combat/combat-annual';
import type { AnnualCB } from '../../../engines/combat/combat-annual';

export type WizardStep = 'params' | 'athlete' | 'outside' | 'split' | 'plan' | 'quality' | 'export';

/** UI-режим мастера (только интерфейс, не вход движка/CombatInput). */
export type CombatWorkMode = 'fast' | 'normal' | 'pro';
/** Путь конструктора: библиотека готовых программ или генерация по данным. */
export type CombatPlanPath = 'ready' | 'data';

const COMBAT_UI_MODE_KEY = 'he_combat_ui_mode_v1';
const COMBAT_UI_PATH_KEY = 'he_combat_ui_path_v1';
const COMBAT_WORK_MODES: readonly CombatWorkMode[] = ['fast', 'normal', 'pro'];
const COMBAT_PLAN_PATHS: readonly CombatPlanPath[] = ['ready', 'data'];

function readCombatUiChoice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    return raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  } catch {
    return fallback;
  }
}

function persistCombatUiChoice(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* квота/приватный режим — UI-выбор просто не переживёт перезагрузку */
  }
}

export function useCombatWizard() {
  const [step, setStep] = useState<WizardStep>('params');
  const [workMode, setWorkModeState] = useState<CombatWorkMode>(() =>
    readCombatUiChoice(COMBAT_UI_MODE_KEY, COMBAT_WORK_MODES, 'normal'),
  );
  const [planPath, setPlanPathState] = useState<CombatPlanPath>(() =>
    readCombatUiChoice(COMBAT_UI_PATH_KEY, COMBAT_PLAN_PATHS, 'data'),
  );
  const setWorkMode = (mode: CombatWorkMode) => {
    const safe = COMBAT_WORK_MODES.includes(mode) ? mode : 'normal';
    setWorkModeState(safe);
    persistCombatUiChoice(COMBAT_UI_MODE_KEY, safe);
  };
  const setPlanPath = (path: CombatPlanPath) => {
    const safe = COMBAT_PLAN_PATHS.includes(path) ? path : 'data';
    setPlanPathState(safe);
    persistCombatUiChoice(COMBAT_UI_PATH_KEY, safe);
  };
  const [discipline, setDisciplineRaw] = useState<CombatInput['discipline']>('mma');
  const [goal, setGoalRaw] = useState<CombatInput['goal']>('power');
  const [level, setLevelRaw] = useState<CombatInput['level']>('intermediate');
  const [weeks, setWeeksRaw] = useState(6);
  const [days, setDaysRaw] = useState(3);
  const [weightCut, setWeightCut] = useState(0);
  const [waterMode, setWaterMode] = useState<'stable' | 'load_cut'>('stable');
  const [sodiumMode, setSodiumMode] = useState<'stable' | 'moderate_cut'>('stable');
  const [carbMode, setCarbMode] = useState<'stable' | 'deplete_reload'>('stable');
  const [heatSessions, setHeatSessions] = useState(false);
  const [weighInType, setWeighInType] = useState<'day_before_24h' | 'same_day_2h'>('day_before_24h');
  const [confirmedManipulation, setConfirmedManipulation] = useState(false);
  const [orsSodium, setOrsSodium] = useState(65);
  const [weightCutFiber, setWeightCutFiber] = useState(10);
  const [weightCutSteps, setWeightCutSteps] = useState(12000);
  const [methodology, setMethodologyRaw] = useState<CombatInput['methodology']>('compound_first');
  const [dupMode, setDupModeRaw] = useState<CombatInput['dupMode']>('off');
  const [intensityTech, setIntensityTechRaw] = useState<CombatInput['intensityTech']>('none');
  const [periodizationModel, setPeriodizationModelRaw] = useState<CombatInput['periodizationModel']>('atr_10');
  const [conditioningMode, setConditioningModeRaw] = useState<CombatInput['conditioningMode']>('auto');
  const [outside, setOutside] = useState<OutsideLoad | null>(defaultOutsideLoadFor('mma'));
  const [outsideEnabled, setOutsideEnabled] = useState(true);
  const [sparringHard, setSparringHard] = useState(1);
  const [sparringTech, setSparringTech] = useState(2);
  const [sparringWrest, setSparringWrest] = useState(1);
  const [sparringEnabled, setSparringEnabled] = useState(false);
  /** Э1.1: средняя длительность из журнала спарринга (кнопка «Из журнала»). */
  const [sparringAvgDur, setSparringAvgDur] = useState<number | null>(null);
  const [fightStyle, setFightStyle] = useState<'striker' | 'grappler' | 'hybrid'>('hybrid');
  const [avoidAxialLoad, setAvoidAxialLoad] = useState(false);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [mobility, setMobility] = useState<string[]>([]);
  const [injuries, setInjuries] = useState<any[]>([]);
  const [injInput, setInjInput] = useState('');
  const [injExclude, setInjExclude] = useState(false);
  /** PRO-7: 0 = вес не указан. Раньше 80 кг уходило в движок как «настоящая»
   *  масса, и каждый план с UI получал КБЖУ/LEA фиктивного атлета. */
  const [bodyweight, setBodyweight] = useState(0);
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [age, setAge] = useState(28);
  const [fightDate, setFightDate] = useState('');
  /** Э5.4: длительность поединка (мин) — энергопрофиль в rationale/интелидже. */
  const [fightMinutes, setFightMinutes] = useState(0);
  const [taperWeeks, setTaperWeeks] = useState(2);
  const [startDate, setStartDate] = useState(() => localIsoDate());
  const [acwr, setAcwr] = useState<{
    ratio: number;
    zone: string;
    method?: 'ewma_uncoupled' | 'ra_coupled';
    shortHistory?: boolean;
  } | null>(null);
  // VBT из визарда убран (решение 2026-09-27): velocityLoss/vbtBest/vbtLast/
  // vbtPerLift/vbtHistory больше не пишутся в план. Движки и старые планы
  // эти поля по-прежнему читают — обратная совместимость не сломана.
  const [hrvLine, setHrvLine] = useState<string | null>(null);
  const [patternId, setPatternIdRaw] = useState('');
  const [workMax, setWorkMax] = useState<Record<string, number>>({
    bench: 80,
    squat: 90,
    deadlift: 100,
    chest: 80,
    back: 70,
    quads: 90,
    hamstrings: 80,
    shoulders: 50,
  });
  const [workMaxByExercise, setWorkMaxByExercise] = useState<Record<string, number>>({});
  const [showExactWM, setShowExactWM] = useState(false);
  // G2: тестовая неделя каждые N недель (0 — выключено; старые планы байт-в-байт).
  const [testWeekEvery, setTestWeekEvery] = useState(0);
  const [plan, setPlan] = useState<CombatPlan | null>(null);
  const [history, setHistory] = useState<CombatPlan[]>([]);
  const [annual, setAnnual] = useState<AnnualCB | null>(() => loadAnnualCB());
  const [diaryLoad, setDiaryLoad] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [annualWeeks, setAnnualWeeks] = useState(52);
  const [annualCycles, setAnnualCycles] = useState(1);
  const [competitionName, setCompetitionName] = useState('');
  const [competitionDate, setCompetitionDate] = useState('');
  const [competitionWeight, setCompetitionWeight] = useState('');
  // №5: приоритет ручного боя (main — полный тапер 2нед, secondary — мини 1нед)
  const [competitionPriority, setCompetitionPriority] = useState<'main' | 'secondary'>('main');
  // P2/P3 приёмник диагностики + безопасность: сотрясения/измеренная шея (опционально, дефолт = старое)
  const [concussionHistory, setConcussionHistory] = useState(0);
  const [neckExtensionKg, setNeckExtensionKg] = useState(0);
  const [neckFlexExtRatio, setNeckFlexExtRatio] = useState(0);
  // №4: уровень шеи из диагностики (override 1–4) + слабая сторона (дефолт = нет)
  const [neckLevelOverride, setNeckLevelOverride] = useState(0);
  const [weakSide, setWeakSide] = useState<'left' | 'right' | ''>('');
  // P4/P5: весовая категория + travel + лютеиновая пометка (опционально)
  const [weightClass, setWeightClass] = useState('');
  const [weightClassLimitKg, setWeightClassLimitKg] = useState(0);
  // №3: свод правил для борьбы/общей (UWW по умолчанию; дзюдо/самбо/BJJ — опция)
  const [weightClassRuleset, setWeightClassRuleset] = useState('');
  const [travelMode, setTravelMode] = useState<'off' | 'hotel'>('off');
  const [lutealPhase, setLutealPhase] = useState(false);
  /** P1-29: интенсивность курса для PED-адаптации (auto = без надбавки интенсивности). */
  const [courseIntensity, setCourseIntensity] = useState<'auto' | 'mild' | 'moderate' | 'heavy'>('auto');
  /** C-P1-5: вариант стиля/правил дисциплины (undefined — базовые правила). */
  const [styleVariant, setStyleVariantRaw] = useState<CombatInput['styleVariant']>(undefined);
  /** C-P1-4: объёмная цель; undefined — авто/MAV-база движка. */
  const [volumeGoal, setVolumeGoalRaw] = useState<CombatInput['volumeGoal'] | undefined>(undefined);
  const [volumeRamp, setVolumeRampRaw] = useState<'off' | 'linear' | 'step'>('off');
  const [volumeWave, setVolumeWaveRaw] = useState<'off' | 'weekly' | 'biweekly'>('off');
  /** C-P1-4: лимит длительности сессии (мин); null — без лимита. */
  const [maxSessionMinutes, setMaxSessionMinutesRaw] = useState<number | null>(null);
  /** C-P2-1: стратегия прогрессии и тип разгрузки — планировочные пресеты. */
  const [progressionStrategy, setProgressionStrategyRaw] = useState<'standard' | 'double' | 'wave' | 'block'>(
    'standard',
  );
  const [deloadType, setDeloadTypeRaw] = useState<'standard' | 'pump' | 'neural' | 'full_rest' | 'mini'>('standard');
  /** C-P1-2: ПЕД-контекст — классы/дозы (пользовательские данные для объёма) и фаза. */
  const [pedClasses, setPedClasses] = useState<string[]>([]);
  const [pedDoses, setPedDoses] = useState<Record<string, number>>({});
  const [pedPhase, setPedPhase] = useState<'on' | 'cruise' | 'pct' | 'off'>('on');
  /** C-P1-6: личная калибровка MEV/MAV/MRV по прошлым планам (не норма). */
  const [mevCalibration, setMevCalibration] = useState<CombatMevCalibration | null>(() => {
    try {
      return loadCombatMevCalibration();
    } catch {
      return null;
    }
  });
  /** C-P1-6: недели поездки/отеля (1-based); пусто — правило travelMode на весь план. */
  const [travelWeeks, setTravelWeeks] = useState<number[]>([]);
  /** C-P1-1: происхождение из готовой программы (id/режим/заметки) — входит в input/id. */
  const [sourceTemplate, setSourceTemplate] = useState<CombatSourceTemplate | null>(null);

  // C-P1-1: ручная правка программирования/методики снимает провенанс шаблона
  // (шаблон больше не «точно по шаблону»). Готовые/загруженные пути ставят
  // sourceTemplate ПОСЛЕ вызовов этих сеттеров, поэтому провенанс шаблона побеждает.
  const setDiscipline: typeof setDisciplineRaw = (v) => {
    setDisciplineRaw(v);
    setSourceTemplate(null);
  };
  const setGoal: typeof setGoalRaw = (v) => {
    setGoalRaw(v);
    setSourceTemplate(null);
  };
  const setLevel: typeof setLevelRaw = (v) => {
    setLevelRaw(v);
    setSourceTemplate(null);
  };
  const setWeeks: typeof setWeeksRaw = (v) => {
    setWeeksRaw(v);
    setSourceTemplate(null);
  };
  const setDays: typeof setDaysRaw = (v) => {
    setDaysRaw(v);
    setSourceTemplate(null);
  };
  const setPatternId: typeof setPatternIdRaw = (v) => {
    setPatternIdRaw(v);
    setSourceTemplate(null);
  };
  const setPeriodizationModel: typeof setPeriodizationModelRaw = (v) => {
    setPeriodizationModelRaw(v);
    setSourceTemplate(null);
  };
  const setMethodology: typeof setMethodologyRaw = (v) => {
    setMethodologyRaw(v);
    setSourceTemplate(null);
  };
  const setDupMode: typeof setDupModeRaw = (v) => {
    setDupModeRaw(v);
    setSourceTemplate(null);
  };
  const setIntensityTech: typeof setIntensityTechRaw = (v) => {
    setIntensityTechRaw(v);
    setSourceTemplate(null);
  };
  const setConditioningMode: typeof setConditioningModeRaw = (v) => {
    setConditioningModeRaw(v);
    setSourceTemplate(null);
  };
  const setStyleVariant: typeof setStyleVariantRaw = (v) => {
    setStyleVariantRaw(v);
    setSourceTemplate(null);
  };
  const setVolumeGoal: typeof setVolumeGoalRaw = (v) => {
    setVolumeGoalRaw(v);
    setSourceTemplate(null);
  };
  const setVolumeRamp: typeof setVolumeRampRaw = (v) => {
    setVolumeRampRaw(v);
    setSourceTemplate(null);
  };
  const setVolumeWave: typeof setVolumeWaveRaw = (v) => {
    setVolumeWaveRaw(v);
    setSourceTemplate(null);
  };
  const setMaxSessionMinutes: typeof setMaxSessionMinutesRaw = (v) => {
    setMaxSessionMinutesRaw(v);
    setSourceTemplate(null);
  };
  const setProgressionStrategy: typeof setProgressionStrategyRaw = (v) => {
    setProgressionStrategyRaw(v);
    setSourceTemplate(null);
  };
  const setDeloadType: typeof setDeloadTypeRaw = (v) => {
    setDeloadTypeRaw(v);
    setSourceTemplate(null);
  };

  // P1-13: в режиме спарринга метрики считаются от спарринга (раньше показывали
  // outside, а план строился от sparringLoad — «показано ≠ план»)
  const outsideMetrics = useMemo(() => {
    if (!outsideEnabled) return computeOutsideMetrics(null);
    if (sparringEnabled) {
      const sl = normalizeSparringLoad({
        hardSparSessions: sparringHard,
        techSparSessions: sparringTech,
        wrestlingSessions: sparringWrest,
      });
      return computeOutsideMetrics(sparringToOutsideLoad(sl, discipline));
    }
    return computeOutsideMetrics(outside);
  }, [outside, outsideEnabled, sparringEnabled, sparringHard, sparringTech, sparringWrest, discipline]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('he_srpe_sessions') || localStorage.getItem('he_training_log') || '[]';
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) {
        // P1-14: канон AU = sRPE × минуты (s.load уже AU); раньше суммировались
        // голые RPE-баллы — ACWR и «нагрузка 7д» были на неверной шкале
        const sessionAU = (s: any) => {
          const load = Number(s?.load);
          if (Number.isFinite(load) && load > 0) return load;
          const rpe = Number(s?.sRPE ?? s?.rpe);
          const dur = Number(s?.durationMin);
          return Number.isFinite(rpe) && Number.isFinite(dur) && rpe > 0 && dur > 0 ? rpe * dur : 0;
        };
        const week = arr.slice(-7).reduce((a: any, s: any) => a + sessionAU(s), 0);
        setDiaryLoad(week);
        try {
          // P6: честный ACWR — EWMA-uncoupled при ≥14д, иначе RA-coupled с пометкой (одна шкала sRPE×мин)
          const daily: Record<string, number> = {};
          for (const s of arr) {
            const d = (s.date || '').slice(0, 10);
            if (d) daily[d] = (daily[d] || 0) + sessionAU(s);
          }
          const vals = Object.values(daily).slice(-28);
          if (vals.length >= 7) {
            const h = combatACWRHonest(vals);
            if (h.report)
              setAcwr({ ratio: h.report.ratio, zone: h.report.zone, method: h.method, shortHistory: h.shortHistory });
            else {
              const acute = vals.slice(-7).reduce((a, c) => a + c, 0) / 7;
              const chronic = vals.reduce((a, c) => a + c, 0) / vals.length;
              const r = combatACWR(acute * 7, chronic * 7);
              setAcwr({ ratio: r.ratio, zone: r.zone, method: 'ra_coupled', shortHistory: true });
            }
          }
        } catch {}
      }
      try {
        // P6: HRV с источником — один замер честно помечен, а не молчаливый null
        const h = combatHrvReportWithSource() || combatHrvReport();
        if (h)
          setHrvLine(
            `HRV ${h.last}мс (ср ${h.mean}±${h.sd}) — ${h.grade}: ${h.note}${(h as any).source === 'single' ? ' (1 замер)' : ''}`,
          );
        else setHrvLine(null);
      } catch {
        setHrvLine(null);
      }
    } catch {}
  }, [plan]);

  return {
    // step
    step,
    setStep,
    // UI-only: путь и режим мастера (не входят в CombatInput)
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
  };
}
