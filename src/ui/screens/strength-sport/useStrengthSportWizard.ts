/**
 * useStrengthSportWizard.ts — хук состояния визарда ТА/стронг (вынесен из StrengthSportConstructor для декомпозиции).
 * Инкапсулирует: режим/цель/уровень/недели/дни, фокус, методика, DUP, workMax, оборудование, травмы, мобильность,
 * вне зала, атлет, интернет-цикл (ss-cycles), годовой выбор, ACWR/HRV, VBT per-lift + история, LVP, тапер, контест,
 * стратегию, medley-превью, слабые точки, bridge-приём (хаб/библиотека), план/год/дневник/msg, busy-сборку.
 * StrengthSportConstructor остаётся тонким оркестратором шагов; шаг плана — в StrengthSportPlanView.
 */
import React, { useState, useMemo, useEffect } from 'react';
import type {
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportWorkMax,
} from '../../../engines/strength-sport/strength-sport.types';
import { isIsoDate, localIsoDate, mondayOfIso } from '../../../core/local-date';
import { defaultOutsideLoadFor, computeOutsideMetrics, type OutsideLoad } from '../../../engines/outside-load.engine';
import { acwrEwmaSS, loadDiaryLogsSS } from '../../../engines/strength-sport/strength-sport-diary.engine';
import { RPE_CAP_OPTIONS } from '../../../engines/strength-sport/strength-sport-planner-pro.engine';
import { hrvReport } from '../../../engines/strength-sport/strength-sport-hrv.engine';
import { loadAnnualSS } from '../../../engines/strength-sport/strength-sport-annual';
import { rankSSCycle } from '../../../engines/strength-sport/strength-sport-ss-selector.engine';
import { simulateContest } from '../../../engines/strength-sport/strength-sport-contest-simulator.engine';
import { getSSCycleById } from '../../../data/ss-cycles/ss-cycle-index';
import { normalizeRestoredEquipment } from '../../../engines/strength-sport/strength-sport-gym-profiles.engine';
import { subscribePlannerApply, getPlannerApply } from '../TrainingScreen_parts/planner-bridge';
import { parseSmBridgePayload } from './sm-bridge-intake';
import { useSsT } from './strength-sport-i18n';
import type { StrongmanContest } from '../../../engines/strength-sport/strength-sport-contest.types';
import { ensureStrongmanApkStyles } from './strongman-apk-loader';
import {
  normalizeTaperWeeks,
  normalizeSsWorkMode,
  isValidSsWorkMode,
  parseSSExerciseIdList,
  SS_DEMO_WORKMAX_SEEDS,
  userWorkMaxKeysOf,
  isSSFocusCompatible,
  ssDiaryDailyLoads,
  ssDiaryCalendarWindow,
  type StrengthSportWorkMode,
} from './strength-sport-wizard-nav';

export type StrengthSportStep = 'params' | 'athlete' | 'outside' | 'split' | 'plan' | 'quality' | 'export' | 'tools';

/** Пометки пользовательской правки полей медли (id строки → какие поля трогали). */
export type MedleyFieldTouch = { distanceM?: boolean; timeCapS?: boolean };

/**
 * Персист пользовательских входов визарда (ПМ/атлет/ограничения/старт).
 * Раньше эти поля жили только в useState: после reload конструктор снова
 * показывал 70/90/120, male, 80 кг, 30 лет — введённые ПМ и ограничения
 * приходилось набирать заново. Ключ отдельный от плана/цикла и читается
 * максимально осторожно: битый JSON или чужие типы = дефолты, без throw.
 */
const WIZARD_STATE_KEY = 'he_ss_wizard_state_v1';

type WizardPersisted = {
  workMax?: Partial<StrengthSportWorkMax>;
  /** Ключи ПМ, реально введённые/подтянутые пользователем (отличает демо-сиды от своих). */
  userWorkMaxKeys?: string[];
  sex?: 'male' | 'female';
  bodyweight?: number;
  age?: number;
  equipment?: string[];
  injuries?: any[];
  mobility?: string[];
  startDate?: string;
  sessionTime?: 'morning' | 'evening';
  volumeWavePct?: number;
  taperWeeks?: number;
  /** W4A: выбранный режим мастера (quick|normal|pro) и флаг явного выбора (онбординг). */
  workMode?: string;
  workModeChosen?: boolean;
  /** W7B (TP-B-02/08): исключения/предпочтения упражнений, ограничения и лимит времени. */
  excludedExercises?: string[];
  favoriteExercises?: string[];
  allowExotic?: boolean;
  avoidAxialLoad?: boolean;
  tireFixedMass?: boolean;
  bodyweightCapability?: { pullUpsStrict?: number; dipsStrict?: number };
  sessionDurationCapMin?: number;
};

function readWizardPersisted(): WizardPersisted {
  try {
    const raw = localStorage.getItem(WIZARD_STATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as WizardPersisted) : {};
  } catch {
    return {};
  }
}

function stringList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter((x): x is string => typeof x === 'string').slice(0, 40);
}

function finiteInRange(raw: unknown, min: number, max: number): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= min && raw <= max ? raw : null;
}

function persistedWorkMax(raw: unknown): Partial<StrengthSportWorkMax> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000) out[k] = v;
  }
  return Object.keys(out).length ? (out as Partial<StrengthSportWorkMax>) : null;
}

function persistedWorkMaxKeys(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (typeof v === 'string' && v && !seen.has(v)) {
      seen.add(v);
      out.push(v);
      if (out.length >= 64) break;
    }
  }
  return out;
}

function persistedNumberInRange(raw: unknown, min: number, max: number): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : null;
}

function persistedBodyweightCapability(raw: unknown): { pullUpsStrict?: number; dipsStrict?: number } | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: { pullUpsStrict?: number; dipsStrict?: number } = {};
  for (const k of ['pullUpsStrict', 'dipsStrict'] as const) {
    const n = Number((raw as any)[k]);
    if (Number.isFinite(n) && n > 0) out[k] = Math.max(0, Math.min(50, Math.trunc(n)));
  }
  return out.pullUpsStrict || out.dipsStrict ? out : null;
}

/**
 * Происхождение ПМ на boot: сохранённые user-keys, а для старого персиста без них —
 * ключи, значения которых отличаются от засеянных демо-дефолтов (или не-сид ключи с >0).
 * Автоперсист засеянных дефолтов без user-keys так и остаётся демо.
 */
function bootWorkMaxKeys(bootWorkMax: Partial<StrengthSportWorkMax> | null, persistedKeys: string[] | null): string[] {
  if (persistedKeys) return persistedKeys;
  return userWorkMaxKeysOf(bootWorkMax, null);
}

export function useStrengthSportWizard() {
  const { L } = useSsT();
  const boot = useMemo(readWizardPersisted, []);
  const defaultStartDate = useMemo(() => mondayOfIso(localIsoDate()) || localIsoDate(), []);
  const [step, setStep] = useState<StrengthSportStep>('params');
  // W4A: режим «Быстрый / Обычный / Про» — ось глубины UI; legacy без поля = normal, мусор = normal.
  // Онбординг показывается только если выбор ещё не сделан (нет валидного workMode/флага в персисте).
  const bootWorkMode = useMemo<{ mode: StrengthSportWorkMode; chosen: boolean }>(() => {
    const raw = (boot as WizardPersisted).workMode;
    const flag = (boot as WizardPersisted).workModeChosen;
    const valid = isValidSsWorkMode(raw);
    if (flag === false) return { mode: 'normal', chosen: false };
    if (flag === true) return { mode: normalizeSsWorkMode(raw), chosen: true };
    if (valid) return { mode: normalizeSsWorkMode(raw), chosen: true };
    return { mode: 'normal', chosen: false };
  }, [boot]);
  const [workMode, setWorkModeState] = useState<StrengthSportWorkMode>(() => bootWorkMode.mode);
  const [workModeChosen, setWorkModeChosen] = useState<boolean>(() => bootWorkMode.chosen);
  const setWorkMode = (raw: StrengthSportWorkMode | string) => {
    setWorkModeState(normalizeSsWorkMode(raw));
    setWorkModeChosen(true);
  };
  // ROUND-10: хаб ТА/стронга передаёт режим ключом `he_strength_sport_mode` (раньше ключ был write-only
  // и конструктор всегда открывался в ТА). Читаем один раз при монтировании и ключ убираем.
  const [mode, setMode] = useState<StrengthSportInput['mode']>(() => {
    try {
      const m = localStorage.getItem('he_strength_sport_mode');
      if (m === 'weightlifting' || m === 'strongman') {
        localStorage.removeItem('he_strength_sport_mode');
        return m;
      }
    } catch {
      /* noop */
    }
    return 'weightlifting';
  });
  const [goal, setGoal] = useState<StrengthSportInput['goal']>('strength');
  const [level, setLevel] = useState<StrengthSportInput['level']>('intermediate');
  const [weeks, setWeeks] = useState(8);
  const [days, setDays] = useState(3);
  const [focus, setFocus] = useState<StrengthSportInput['focus']>(null);
  const [methodology, setMethodology] = useState<StrengthSportInput['methodology']>('compound_first');
  const [dupMode, setDupMode] = useState<StrengthSportInput['dupMode']>('off');
  const [intensityTech, setIntensityTech] = useState<StrengthSportInput['intensityTech']>('none');
  // Волна объёма рабочих недель (0 = выкл). Амплитуда — параметр пользователя, не норма из литературы.
  const [volumeWavePct, setVolumeWavePct] = useState<number>(() => {
    const v = Number(boot.volumeWavePct);
    return Number.isFinite(v) ? Math.max(0, Math.min(20, v)) : 0;
  });
  const bootWorkMax = useMemo(() => persistedWorkMax(boot.workMax), [boot]);
  // Происхождение ПМ по ключам: автоперсист пишет в boot.workMax засеянные дефолты,
  // поэтому «своим» считается только отмеченный ключ (ввод/профиль/снапшот плана).
  const bootUserWorkMaxKeys = useMemo(
    () => bootWorkMaxKeys(bootWorkMax, persistedWorkMaxKeys(boot.userWorkMaxKeys)),
    [boot, bootWorkMax],
  );
  const [userWorkMaxKeys, setUserWorkMaxKeys] = useState<string[]>(() => bootUserWorkMaxKeys);
  // legacy-флаг для совместимости: есть ли хоть один пользовательский ПМ.
  const hasUserWorkMax = userWorkMaxKeys.length > 0;
  const [workMax, setWorkMax] = useState<StrengthSportInput['workMax']>(
    () => ({ ...SS_DEMO_WORKMAX_SEEDS, ...(bootWorkMax || {}) }) as any,
  );
  // W7B (TP-B-02/08): excluded/favorite (id списками, парсинг по запятой/пробелам),
  // ограничения выбора и лимит длительности сессии; персист в he_ss_wizard_state_v1 + draft.
  const bootExcludedList = useMemo(
    () => parseSSExerciseIdList((boot as WizardPersisted).excludedExercises || []),
    [boot],
  );
  const bootFavoriteList = useMemo(
    () => parseSSExerciseIdList((boot as WizardPersisted).favoriteExercises || []),
    [boot],
  );
  const [excludedExercises, setExcludedExercisesState] = useState<string[]>(() => bootExcludedList);
  const [excludedExercisesText, setExcludedExercisesTextState] = useState<string>(() => bootExcludedList.join(', '));
  const [favoriteExercises, setFavoriteExercisesState] = useState<string[]>(() => bootFavoriteList);
  const [favoriteExercisesText, setFavoriteExercisesTextState] = useState<string>(() => bootFavoriteList.join(', '));
  const setExcludedExercisesText = (raw: string) => {
    const text = String(raw ?? '');
    setExcludedExercisesTextState(text);
    setExcludedExercisesState(parseSSExerciseIdList(text));
  };
  const setExcludedExercisesList = (list: string[] | null | undefined) => {
    const norm = parseSSExerciseIdList(Array.isArray(list) ? list : []);
    setExcludedExercisesState(norm);
    setExcludedExercisesTextState(norm.join(', '));
  };
  const setFavoriteExercisesText = (raw: string) => {
    const text = String(raw ?? '');
    setFavoriteExercisesTextState(text);
    setFavoriteExercisesState(parseSSExerciseIdList(text));
  };
  const setFavoriteExercisesList = (list: string[] | null | undefined) => {
    const norm = parseSSExerciseIdList(Array.isArray(list) ? list : []);
    setFavoriteExercisesState(norm);
    setFavoriteExercisesTextState(norm.join(', '));
  };
  const [allowExotic, setAllowExotic] = useState<boolean>(() => (boot as WizardPersisted).allowExotic === true);
  const [avoidAxialLoad, setAvoidAxialLoad] = useState<boolean>(
    () => (boot as WizardPersisted).avoidAxialLoad === true,
  );
  const [tireFixedMass, setTireFixedMass] = useState<boolean>(() => (boot as WizardPersisted).tireFixedMass === true);
  const [bodyweightCapability, setBodyweightCapability] = useState<{ pullUpsStrict?: number; dipsStrict?: number }>(
    () => persistedBodyweightCapability((boot as WizardPersisted).bodyweightCapability) || {},
  );
  const [sessionDurationCapMin, setSessionDurationCapMin] = useState<number | null>(() =>
    persistedNumberInRange((boot as WizardPersisted).sessionDurationCapMin, 1, 1000),
  );
  // Волна 21 (B-2): boot-оборудование нормализуется сразу в инициализаторе состояния
  // (legacy-алиасы → канон; ['bodyweight']/неизвестные токены сохраняются как есть),
  // чтобы первый же рендер rankedCycles/recommendStrengthSportPattern видел канон.
  const [equipment, setEquipment] = useState<string[]>(() => normalizeRestoredEquipment(boot.equipment));
  const [mobility, setMobility] = useState<string[]>(() => stringList(boot.mobility) || []);
  const [injuries, setInjuries] = useState<any[]>(() =>
    Array.isArray(boot.injuries) ? boot.injuries.slice(0, 50) : [],
  );
  const [injInput, setInjInput] = useState('');
  // Внешняя нагрузка следует за режимом (в т.ч. за режимом, переданным хабом через he_strength_sport_mode).
  const [outside, setOutside] = useState<OutsideLoad | null>(() => defaultOutsideLoadFor(mode));
  const [outsideEnabled, setOutsideEnabled] = useState(false);
  const [sex, setSex] = useState<'male' | 'female'>(() => (boot.sex === 'female' ? 'female' : 'male'));
  const [bodyweight, setBodyweight] = useState<number>(() => finiteInRange(boot.bodyweight, 20, 300) ?? 80);
  const [age, setAge] = useState<number>(() => finiteInRange(boot.age, 10, 100) ?? 30);
  const [competitionDate, setCompetitionDate] = useState<string>('');
  // Дата старта: по умолчанию — понедельник текущей недели. Дни сессий
  // считаются от неё, поэтому «сегодня» (среда/суббота) больше не сдвигает
  // всю сетку на средину недели. Храним ISO-дату как есть (сдвиг ±день из
  // PlanView/импорта сохраняется); нормализация к понедельнику — в build()
  // для свежей сборки.
  const [startDate, setStartDate] = useState<string>(() => {
    // Валидная ISO-дата сохраняется как есть (в т.ч. сдвинутая в PlanView на ±день);
    // нормализация к понедельнику — только в build() для свежей сборки.
    if (typeof boot.startDate === 'string' && isIsoDate(boot.startDate)) {
      return boot.startDate;
    }
    return defaultStartDate;
  });
  const [patternId, setPatternId] = useState<string>('');
  // Интернет-цикл ТА/стронга (ss-cycles): дословный режим по умолчанию
  const [cycleId, setCycleId] = useState<string>(() => {
    try {
      return localStorage.getItem('he_ss_cycle_v1') || '';
    } catch {
      return '';
    }
  });
  const [cycleMode, setCycleMode] = useState<'faithful' | 'adapt'>(() => {
    try {
      return (localStorage.getItem('he_ss_cycle_mode_v1') as any) || 'faithful';
    } catch {
      return 'faithful';
    }
  });
  // P1: согласие на daily-max теперь персистится. Раньше утекало при перезагрузке —
  // пользователь снова упирался в гейт болгарского цикла, хотя уже соглашался.
  const [cycleConsent, setCycleConsent] = useState<boolean>(() => {
    try {
      return localStorage.getItem('he_ss_cycle_consent_v1') === '1';
    } catch {
      return false;
    }
  });
  // PRO-аудит Nov 2026: готовность новичка, женский скрининг, entry total (20-кг правило).
  const [beginnerReadiness, setBeginnerReadiness] = useState<StrengthSportInput['beginnerReadiness']>(() => {
    try {
      const raw = localStorage.getItem('he_ss_beginner_ready_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [femaleScreen, setFemaleScreen] = useState<StrengthSportInput['femaleScreen']>(() => {
    try {
      const raw = localStorage.getItem('he_ss_female_screen_v1');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [entryTotalKg, setEntryTotalKg] = useState<string>(() => {
    try {
      return localStorage.getItem('he_ss_entry_total_v1') || '';
    } catch {
      return '';
    }
  });
  // null = auto: projected включается при наличии даты старта; явный клик
  // пользователя фиксирует true/false и переживает reload.
  const [attemptsFromForecast, setAttemptsFromForecast] = useState<boolean | null>(() => {
    try {
      const v = localStorage.getItem('he_ss_attempts_forecast_v1');
      return v === '1' ? true : v === '0' ? false : null;
    } catch {
      return null;
    }
  });

  const attemptsFromForecastEffective = attemptsFromForecast ?? !!competitionDate;
  const [sessionTime, setSessionTime] = useState<'morning' | 'evening'>(() =>
    boot.sessionTime === 'evening' ? 'evening' : 'morning',
  );
  // Ручной выбор циклов для годовой сборки (null = авто топ-3), персист
  const [annualCycleSel, setAnnualCycleSel] = useState<string[] | null>(() => {
    try {
      const raw = localStorage.getItem('he_ss_annual_cycles_v1');
      const arr = raw ? JSON.parse(raw) : null;
      return Array.isArray(arr) && arr.length ? arr.map(String) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (annualCycleSel && annualCycleSel.length)
        localStorage.setItem('he_ss_annual_cycles_v1', JSON.stringify(annualCycleSel));
      else localStorage.removeItem('he_ss_annual_cycles_v1');
    } catch {}
  }, [annualCycleSel]);
  const [acwr, setAcwr] = useState<{ ratio: number; zone: string } | null>(null);
  const [hrv, setHrv] = useState<any>(null);
  // VBT из визарда убран (решение 2026-09-27): velocityLoss/vbtPerLift/vbtMap
  // больше не пишутся в план. LVP-калибровка (скорость→нагрузка) остаётся.
  const [lvpLift, setLvpLift] = useState<string>('snatch');
  const [lvpPoints, setLvpPoints] = useState<Array<{ pct: number; velocity: number }>>([
    { pct: 0.5, velocity: 2.7 },
    { pct: 0.65, velocity: 2.15 },
    { pct: 0.8, velocity: 1.8 },
    { pct: 0.9, velocity: 1.55 },
  ]);
  const [lvpResult, setLvpResult] = useState<any>(null);
  const [taperWeeks, setTaperWeeks] = useState<number>(() => normalizeTaperWeeks(boot.taperWeeks, 1));
  // Planner PRO P1–P7 (персист he_ss_pro_*; дефолты = старое поведение)
  const [weightClass, setWeightClass] = useState<string>(() => {
    try {
      return localStorage.getItem('he_ss_pro_weightclass') || '';
    } catch {
      return '';
    }
  });
  const [rpeCap, setRpeCap] = useState<number>(() => {
    try {
      const stored = Number(localStorage.getItem('he_ss_pro_rpecap'));
      return RPE_CAP_OPTIONS.includes(stored) ? stored : 9.5;
    } catch {
      return 9.5;
    }
  });
  const [deadliftGrip, setDeadliftGrip] = useState<'overhand' | 'straps' | 'mixed'>(() => {
    try {
      return (localStorage.getItem('he_ss_pro_grip') as any) || 'overhand';
    } catch {
      return 'overhand';
    }
  });
  const [blockModel, setBlockModel] = useState<'strong5' | 'toro4' | 'wave'>(() => {
    try {
      return (localStorage.getItem('he_ss_pro_block') as any) || 'strong5';
    } catch {
      return 'strong5';
    }
  });
  const [autoDeload, setAutoDeload] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('he_ss_pro_autodeload');
      return v == null ? true : v === '1';
    } catch {
      return true;
    }
  });
  const [conditioningDay, setConditioningDay] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('he_ss_pro_condday');
      return v == null ? true : v === '1';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      if (weightClass) localStorage.setItem('he_ss_pro_weightclass', weightClass);
      else localStorage.removeItem('he_ss_pro_weightclass');
    } catch {}
  }, [weightClass]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_pro_rpecap', String(rpeCap));
    } catch {}
  }, [rpeCap]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_pro_grip', deadliftGrip);
    } catch {}
  }, [deadliftGrip]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_pro_block', blockModel);
    } catch {}
  }, [blockModel]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_pro_autodeload', autoDeload ? '1' : '0');
    } catch {}
  }, [autoDeload]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_pro_condday', conditioningDay ? '1' : '0');
    } catch {}
  }, [conditioningDay]);
  const [contest, setContest] = useState<StrongmanContest | null>(null);
  const [contestStrategy, setContestStrategy] = useState<'conservative' | 'balanced' | 'aggressive'>('balanced');
  const [medleyPreview, setMedleyPreview] = useState<
    { id: string; label: string; distanceM: number; timeCapS: number }[]
  >([
    { id: 'yoke_walk', label: L('Йок', 'Yoke'), distanceM: 20, timeCapS: 60 },
    { id: 'farmers_walk_heavy', label: L('Фермер', 'Farmers'), distanceM: 40, timeCapS: 60 },
    { id: 'atlas_stone_load', label: L('Камень', 'Stone'), distanceM: 0, timeCapS: 60 },
  ]);
  // Какие поля строк медли пользователь реально трогал: дефолты не должны
  // перетирать контест-дистанции/кап при сборке (движок применяет их поверх contest).
  const [medleyTouched, setMedleyTouched] = useState<Record<string, MedleyFieldTouch>>({});
  const [weakPoints, setWeakPoints] = useState<string[]>([]);
  const [diagnosticLevel, setDiagnosticLevel] = useState<string>('');
  // Sway из хаба (bridge) — уходит в rationale плана.
  const [swayCmBridge, setSwayCmBridge] = useState<number | null>(null);
  // Э0.6: честная полнота доказательной базы диагноза (строка уходит в rationale плана,
  // а печать SS-плана печатает rationale — т.е. видна и в плане, и на бумаге).
  const [verificationNoteBridge, setVerificationNoteBridge] = useState<string | null>(null);
  // J7 орто-скрининг: сводка в rationale плана (паттерн swayCmBridge).
  const [orthoNote, setOrthoNote] = useState<string | null>(null);
  // V4-добой (G8): заявки/Sinclair/спец-блок ТА-хаба — в rationale плана + бейдж.
  // V4-добой-2 (П1): + причины/коррекции/FvR/асимметрия/OHS.
  // C9: + детальные строки коррекции (имя + доза + кью) — в rationale.
  // SM-C3: + предпочитаемые СМ-коррекции ⭐ и детальные строки СМ-хаба.
  const [taBridge, setTaBridge] = useState<{
    attempts: { snatch: number[]; cj: number[] } | null;
    sinclair: { total: number; value: number; cycle?: string | null; q?: number | null; qm?: number | null } | null;
    specWeeks: number | null;
    prefCorr: Record<string, string> | null;
    causes: Record<string, string> | null;
    fvr: { snatchTh: number; pmax: number } | null;
    asymPct: number | null;
    ohsFailed: number | null;
    specTargets: number[] | null;
    correctiveDetail: string[] | null;
    smPrefCorr: Record<string, string> | null;
    smWeakCauses: Record<string, string> | null;
    smCorrectiveDetail: string[] | null;
    smUnilateral: Record<string, string> | null;
    smWaveSets: number[] | null;
    /** Фильтры зала из стронг-хаба: приоритетнее локального equipment. */
    smCorrEquipment: string[] | null;
  }>({
    attempts: null,
    sinclair: null,
    specWeeks: null,
    prefCorr: null,
    causes: null,
    fvr: null,
    asymPct: null,
    ohsFailed: null,
    specTargets: null,
    correctiveDetail: null,
    smPrefCorr: null,
    smWeakCauses: null,
    smCorrectiveDetail: null,
    smUnilateral: null,
    smWaveSets: null,
    smCorrEquipment: null,
  });
  // Приём из хабов ТА/стронг (planner-bridge weakpoints → weightlifting/strongman)
  // через чистый parseSmBridgePayload (см. sm-bridge-intake.ts + его тест).
  // + мост из Библиотеки (каталог циклов → kind 'ss_cycle': ставит цикл+режим+сроки).
  useEffect(() => {
    const apply = (payload: any) => {
      if (!payload) return;
      if (payload.kind === 'ss_cycle') {
        try {
          const id = String(payload.data?.cycleId || '');
          const tpl = id ? getSSCycleById(id) : undefined;
          if (!tpl) {
            flashMsg(
              L(`⚠ Цикл ${id || '—'} не найден в библиотеке`, `⚠ Cycle ${id || '—'} not found in the library`),
              2200,
            );
            return;
          }
          setCycleId(id);
          setMode(tpl.meta.mode as any);
          setWeeks(tpl.meta.weeks);
          setDays(tpl.meta.sessionsPerWeek);
          setStep('split');
          flashMsg(L(`↩ Цикл из библиотеки: ${tpl.meta.title}`, `↩ Cycle from the library: ${tpl.meta.title}`), 2600);
        } catch {}
        return;
      }
      if (payload.kind !== 'weakpoints' || !payload.data) return;
      const p = parseSmBridgePayload(payload.data);
      // Contest packet from SM hub
      if (p.contest) {
        setContest(p.contest as any);
        setMode('strongman' as any);
      }
      // Turn/platform synthetic via hub fields
      if (payload.data?.turnNeeded || payload.data?.platformHeightCm != null) {
        // will be handled via contest merge on next build; ensure mode strongman
        setMode('strongman' as any);
      }
      // Стратегия попыток из хаба (раньше молча терялась — всегда был 'balanced')
      if (p.strategy) setContestStrategy(p.strategy);
      // Уровень диагноза живёт вне гейта слабых: иначе пакеты без слабых молча умирали.
      if (p.diagnosticLevel) setDiagnosticLevel(p.diagnosticLevel);
      // Sway carry из хаба — в rationale плана (у билдера нет sway-входа)
      if (p.swayCm != null) setSwayCmBridge(p.swayCm);
      // Э0.6: verification хаба (доля 0-1 + каналы) → честная строка в rationale.
      if (p.verificationNote) setVerificationNoteBridge(p.verificationNote);
      // J7 орто-скрининг: гарды ПРИМЕНЯЮТСЯ.
      // mobility-merge — живой фильтр пула; yoke/teen — смягчение стратегии + rationale.
      if (Array.isArray(p.orthoMobility) && p.orthoMobility.length > 0) {
        try {
          setMobility((prev: string[]) => Array.from(new Set([...(prev || []), ...p.orthoMobility])));
        } catch {}
      }
      if (p.orthoYokeGate) {
        try {
          setContestStrategy((prev) => (prev === 'aggressive' ? 'balanced' : prev));
        } catch {}
        flashMsg(
          L(
            '🦴 Орто-гейт: йок/фермер — стратегия смягчена, трекинг/лента',
            '🦴 Ortho gate: yoke/farmers — strategy softened, tracking/tape',
          ),
          2600,
        );
      }
      if (p.orthoTeen) {
        try {
          setContestStrategy('conservative');
        } catch {}
        flashMsg(
          L(
            '🧒 Teen 14–15: консервативный режим (без максимумов, RIR≥2)',
            '🧒 Teen 14–15: conservative mode (no maxes, RIR≥2)',
          ),
          2600,
        );
      }
      // П1/П2: Beighton closedChainOnly — тоже консервативный режим (щадящий, без максимумов).
      if (p.orthoClosedChain) {
        try {
          setContestStrategy('conservative');
        } catch {}
        flashMsg(
          L(
            '🦴 Beighton+: консервативный режим (закрытая цепь, без end-range)',
            '🦴 Beighton+: conservative mode (closed chain, no end-range)',
          ),
          2600,
        );
      }
      if (p.orthoSummary || p.orthoYokeGate || p.orthoTeen || p.orthoClosedChain) {
        try {
          const parts: string[] = [];
          if (p.orthoSummary) parts.push(p.orthoSummary);
          if (p.orthoYokeGate) parts.push(L('йок/фермер-гейт', 'yoke/farmers gate'));
          if (p.orthoTeen) parts.push('teen 14–15');
          if (p.orthoClosedChain) {
            parts.push(L('Beighton+: закрытая цепь, без end-range', 'Beighton+: closed chain, no end-range'));
          }
          if (p.orthoBlocked.length) {
            parts.push(L(`блок: ${p.orthoBlocked.join(', ')}`, `block: ${p.orthoBlocked.join(', ')}`));
          }
          setOrthoNote(parts.join(' · ').slice(0, 300));
        } catch {}
      }
      if (p.orthoMobility.length) {
        try {
          localStorage.setItem('he_ss_ortho_mobility', JSON.stringify(p.orthoMobility));
        } catch {}
      }
      // Э3: мост без орто-полей снимает ранее отслеженное (только свои id).
      const hasOrtho =
        p.orthoMobility.length > 0 ||
        p.orthoYokeGate ||
        p.orthoTeen ||
        p.orthoClosedChain ||
        p.orthoSummary != null ||
        p.orthoBlocked.length > 0;
      if (!hasOrtho) {
        try {
          const raw = localStorage.getItem('he_ss_ortho_mobility');
          const tm: unknown = raw ? JSON.parse(raw) : [];
          if (Array.isArray(tm) && tm.length) {
            setMobility((prev: string[]) => (prev || []).filter((x) => !tm.includes(x)));
            flashMsg(L('🦴 Орто-гарды сняты', '🦴 Ortho guards removed'), 2600);
          }
          localStorage.removeItem('he_ss_ortho_mobility');
          setOrthoNote(null);
        } catch {}
      }
      // V4-добой (G8): заявки/Sinclair/спец-блок ТА — вне гейта слабых.
      // V4-добой-2 (П1): + причины/коррекции/FvR/асимметрия/OHS.
      if (
        p.taAttempts ||
        p.taSinclair ||
        p.taSpecWeeks != null ||
        p.taPreferredCorr ||
        p.taWeakCauses ||
        p.taFvr ||
        p.taAsymPct != null ||
        p.taOhsFailed != null ||
        p.taSpecTargets ||
        p.taCorrectiveDetail ||
        p.smPreferredCorr ||
        p.smWeakCauses ||
        p.smCorrectiveDetail ||
        p.smUnilateral ||
        p.smWaveSets ||
        p.smCorrEquipment
      ) {
        try {
          setTaBridge({
            attempts: p.taAttempts,
            sinclair: p.taSinclair,
            specWeeks: p.taSpecWeeks,
            prefCorr: p.taPreferredCorr,
            causes: p.taWeakCauses,
            fvr: p.taFvr,
            asymPct: p.taAsymPct,
            ohsFailed: p.taOhsFailed,
            specTargets: p.taSpecTargets,
            correctiveDetail: p.taCorrectiveDetail,
            smPrefCorr: p.smPreferredCorr,
            smWeakCauses: p.smWeakCauses,
            smCorrectiveDetail: p.smCorrectiveDetail,
            smUnilateral: p.smUnilateral,
            smWaveSets: p.smWaveSets,
            smCorrEquipment: p.smCorrEquipment ?? null,
          });
        } catch {}
      }
      if (Array.isArray(p.weakPoints) && p.weakPoints.length > 0) {
        setWeakPoints(p.weakPoints);
        if (p.mode) setMode(p.mode as any);
      }
    };
    try {
      const cur = getPlannerApply() as any;
      if (cur) apply(cur);
    } catch {}
    const unsub = subscribePlannerApply((p) => {
      try {
        apply(p as any);
      } catch {}
    });
    return () => {
      try {
        unsub();
      } catch {}
    };
    // L стабилен через useCallback([locale]); переподписка нужна только при смене locale.
  }, [L]);
  // APK-слой: подгрузка styles-native-strongman.css только в native (в TG/web no-op).
  useEffect(() => {
    ensureStrongmanApkStyles();
  }, []);
  const [plan, setPlan] = useState<StrengthSportPlan | null>(null);
  const [annual, setAnnual] = useState(() => loadAnnualSS());
  const [diaryLoad, setDiaryLoad] = useState<number | null>(null);
  // Счётчик обновлений дневника/HRV (события тренировки/storage) — триггер пересчёта ACWR/diaryLoad.
  const [diaryRevision, setDiaryRevision] = useState(0);
  const [expandedWeek, setExpandedWeek] = useState<number | null>(0);
  const [msg, setMsg] = useState('');
  // Один активный таймер тоста (как doMsg в PlanView): новый msg сбрасывает старый,
  // при unmount таймер чистится — иначе колбэк дёргал setMsg после teardown.
  const msgTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
      msgTimerRef.current = null;
    },
    [],
  );
  const flashMsg = (m: string, ms = 2600) => {
    setMsg(m);
    if (msgTimerRef.current) clearTimeout(msgTimerRef.current);
    msgTimerRef.current = setTimeout(() => {
      setMsg('');
    }, ms);
  };
  // Смена режима: несовместимый цикл/фокус сбрасываются, внешняя нагрузка
  // синхронизируется с дефолтом режима (если пользователь её не менял).
  // Цикл/фокус валидируем по текущему режиму при любом источнике изменения (UI/снапшот/драфт).
  React.useEffect(() => {
    if (!cycleId) return;
    const tpl = getSSCycleById(cycleId);
    if (tpl && tpl.meta.mode !== mode) {
      setCycleId('');
      flashMsg(
        L(
          `⚠ Цикл «${tpl.meta.title}» не подходит для режима — сброшен`,
          `⚠ Cycle “${tpl.meta.title}” does not match the mode — reset`,
        ),
        2800,
      );
    }
    // flashMsg стабилен по замыслу (setState + ref-таймер).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycleId, mode, L]);
  React.useEffect(() => {
    if (focus && !isSSFocusCompatible(focus, mode)) setFocus(null);
  }, [focus, mode]);
  const prevModeRef = React.useRef(mode);
  React.useEffect(() => {
    const prev = prevModeRef.current;
    if (prev === mode) return;
    prevModeRef.current = mode;
    const prevDef = defaultOutsideLoadFor(prev as any);
    setOutside((cur) => {
      if (outsideEnabled) return cur;
      if (cur == null) return defaultOutsideLoadFor(mode as any);
      if (prevDef && JSON.stringify(cur) === JSON.stringify(prevDef)) return defaultOutsideLoadFor(mode as any);
      return cur;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  // Сборка тяжёлая (до 16 нед) — флаг busy + yield, чтобы UI не фризил без отклика.
  const [building, setBuilding] = useState(false);
  const [buildStage, setBuildStage] = useState(() => L('Собираем план…', 'Building the plan…'));
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));

  const outsideMetrics = useMemo(
    () => computeOutsideMetrics(outsideEnabled ? outside : null),
    [outside, outsideEnabled],
  );
  const contestSim = useMemo(() => {
    if (!contest || mode !== 'strongman') return null;
    try {
      return simulateContest(contest as any, workMax as any, contestStrategy as any);
    } catch {
      return null;
    }
  }, [contest, workMax, contestStrategy, mode]);
  useEffect(() => {
    try {
      if (cycleId) localStorage.setItem('he_ss_cycle_v1', cycleId);
      else localStorage.removeItem('he_ss_cycle_v1');
    } catch {}
  }, [cycleId]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_cycle_mode_v1', cycleMode);
    } catch {}
  }, [cycleMode]);
  useEffect(() => {
    try {
      if (cycleConsent) localStorage.setItem('he_ss_cycle_consent_v1', '1');
      else localStorage.removeItem('he_ss_cycle_consent_v1');
    } catch {}
  }, [cycleConsent]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_beginner_ready_v1', JSON.stringify(beginnerReadiness || {}));
    } catch {}
  }, [beginnerReadiness]);
  useEffect(() => {
    try {
      localStorage.setItem('he_ss_female_screen_v1', JSON.stringify(femaleScreen || {}));
    } catch {}
  }, [femaleScreen]);
  useEffect(() => {
    try {
      if (entryTotalKg) localStorage.setItem('he_ss_entry_total_v1', entryTotalKg);
      else localStorage.removeItem('he_ss_entry_total_v1');
    } catch {}
  }, [entryTotalKg]);
  useEffect(() => {
    try {
      if (attemptsFromForecast == null) localStorage.removeItem('he_ss_attempts_forecast_v1');
      else localStorage.setItem('he_ss_attempts_forecast_v1', attemptsFromForecast ? '1' : '0');
    } catch {}
  }, [attemptsFromForecast]);
  // Пользовательские входы визарда (ПМ/пол/вес/возраст/снаряды/травмы/
  // мобильность/дата старта) переживают reload. Отдельный ключ, чтобы не
  // ломать существующие he_ss_* и не смешивать вход с собранным планом.
  useEffect(() => {
    try {
      const persisted: WizardPersisted = {
        workMax,
        userWorkMaxKeys,
        sex,
        bodyweight,
        age,
        equipment,
        injuries,
        mobility,
        startDate,
        sessionTime,
        volumeWavePct,
        taperWeeks,
        workMode,
        workModeChosen,
        excludedExercises,
        favoriteExercises,
        allowExotic,
        avoidAxialLoad,
        tireFixedMass,
        bodyweightCapability,
        sessionDurationCapMin: sessionDurationCapMin ?? undefined,
      };
      localStorage.setItem(WIZARD_STATE_KEY, JSON.stringify(persisted));
    } catch {}
  }, [
    workMax,
    userWorkMaxKeys,
    sex,
    bodyweight,
    age,
    equipment,
    injuries,
    mobility,
    startDate,
    sessionTime,
    volumeWavePct,
    taperWeeks,
    workMode,
    workModeChosen,
    excludedExercises,
    favoriteExercises,
    allowExotic,
    avoidAxialLoad,
    tireFixedMass,
    bodyweightCapability,
    sessionDurationCapMin,
  ]);
  // Ранжирование интернет-циклов под текущие параметры (селектор ss-cycles)
  const rankedCycles = useMemo(() => {
    try {
      let contestEvents: string[] | undefined;
      try {
        const evs = (contest as any)?.events;
        if (Array.isArray(evs)) contestEvents = evs.map((e: any) => String(e.id)).filter(Boolean);
      } catch {
        contestEvents = undefined;
      }
      return rankSSCycle({
        mode,
        level,
        daysPerWeek: days,
        weeks,
        equipment,
        goal,
        acwrZone: (acwr as any)?.zone || null,
        cycleConsent,
        weakPoints: weakPoints.length ? weakPoints : undefined,
        contestEvents,
        age,
      });
    } catch {
      return [];
    }
  }, [mode, level, days, weeks, equipment, goal, acwr, cycleConsent, weakPoints, contest, age]);

  // Дневник/HRV лежат в localStorage вне React: пересчитываем ACWR/diaryLoad при
  // завершении тренировки и изменениях из другой вкладки. Эффект зависит от plan и
  // счётчика событий (не от собственных setState) — без бесконечных циклов.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setDiaryRevision((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key === 'he_workout_log_v2' ||
        e.key === 'he_srpe_sessions' ||
        e.key === 'he_training_log' ||
        e.key === 'he_hrv_log'
      ) {
        bump();
      }
    };
    window.addEventListener('he-workout-finished', bump);
    window.addEventListener('he-workout-log-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('he-workout-finished', bump);
      window.removeEventListener('he-workout-log-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    let nextDiaryLoad: number | null = null;
    let nextAcwr: { ratio: number; zone: string } | null = null;
    try {
      // Единый читатель дневника: живой `he_workout_log_v2` (через loadHubDiaryFlatEntries)
      // с фолбэком на sRPE; легаси `he_training_log` — только если единый источник пуст.
      let arr: any[] = [];
      try {
        const src = loadDiaryLogsSS();
        if (Array.isArray(src) && src.length) arr = src;
      } catch {
        arr = [];
      }
      if (!arr.length) {
        try {
          const raw = localStorage.getItem('he_training_log');
          const legacy = raw ? JSON.parse(raw) : [];
          if (Array.isArray(legacy) && legacy.length) arr = legacy;
        } catch {
          /* noop */
        }
      }
      if (arr.length) {
        const daily = ssDiaryDailyLoads(arr);
        if (daily.length) {
          // Волна 15: 28-дневное КАЛЕНДАРНОЕ окно от последней даты (пропуски = 0),
          // а не «последние 28 тренировочных дней». 7д-сумма и дневной ряд для ACWR
          // считаются по календарным дням (как в strength-sport-trends.engine).
          const win = ssDiaryCalendarWindow(daily, 28);
          if (win) {
            nextDiaryLoad = win.weekLoad;
            try {
              // Как в trends: <7 дней с нагрузкой в окне — данных для ACWR недостаточно.
              if (win.activeDays >= 7) {
                const ew = acwrEwmaSS(win.dailyLoads);
                nextAcwr = ew ? { ratio: ew.ratio, zone: ew.zone } : null;
              }
            } catch {
              nextAcwr = null;
            }
          }
        }
      }
    } catch {
      nextDiaryLoad = null;
      nextAcwr = null;
    }
    // Пустой/очищенный дневник честно сбрасывает старые значения (не stale).
    setDiaryLoad(nextDiaryLoad);
    setAcwr(nextAcwr);
    // HRV EWMA
    try {
      const hrvRaw = localStorage.getItem('he_hrv_log');
      if (hrvRaw) {
        const hArr = JSON.parse(hrvRaw);
        const vals = Array.isArray(hArr)
          ? (hArr.map((s: any) => s.hrvMs ?? s.hrv ?? s.value).filter((v: any) => Number.isFinite(v)) as number[])
          : [];
        if (vals.length >= 7) {
          const rep = hrvReport(vals);
          setHrv(rep ?? null);
        } else {
          setHrv(null);
        }
      } else {
        setHrv(null);
      }
    } catch {
      setHrv(null);
    }
  }, [plan, diaryRevision]);

  return {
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
    hasUserWorkMax,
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
    attemptsFromForecast: attemptsFromForecastEffective,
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
    setOrthoNote,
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
  };
}

export type StrengthSportWizard = ReturnType<typeof useStrengthSportWizard>;
