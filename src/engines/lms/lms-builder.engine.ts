/**
 * lms-builder.engine.ts — генерация полного плана СРЦ из шаблона недели 1 + PM + прогрессии.
 * Этап A3/B. Связывает: lms-types (шаблон) + lms-progression (PM по неделям) + lms-metrics (веса/метрики).
 *
 * СРЦ = саморасчитывающийся: неделя 1 — раскладка (% от PM), недели 2..N = та же раскладка
 * с PM, растущим на correctionPct каждую неделю. Вес подхода = PM_нед × pct × mnosz.
 */

import type { SRCycleTemplate, SRDaySpec, SRExerciseSpec, SRSetSpec } from '../../data/lms-cycles/lms-types';
import {
  pmProgression,
  pmForWeek,
  workWeight,
  progressionRationale,
  levelPmFloor,
  type ProgressionMode,
  type PMProgressionInput,
} from './lms-progression.engine';
import { autoWeeklyPercent, type PMAutoRegMode } from './pm-autoreg.engine';
import {
  calcSessionMetrics,
  calcCycleMetrics,
  type SRExercise,
  type SRSessionMetrics,
  type SRCycleMetrics,
} from './lms-metrics.engine';
import { EXERCISE_CATALOG, getExercisesByGroup } from '../../core/exercise-catalog';
import { type Exercise } from '../../core/types';
import { selectExercisesSmart } from '../exercise-selector.engine';
import { mesocyclePhaseForWeek, RIR_MATRIX, MesoPhaseConfigs, type MesocyclePhase } from '../rir-matrix.engine';
import { diagnoseWeakPoint, type Lift, type WeakPoint } from './weakpoint-pl';
import { diagnoseLift } from '../pro/lift-diagnostics.engine';
import type { LimiterProtocol } from '../pro/limiter-calculator.engine';
import { LMS_EXERCISES } from '../../data/lms-cycles/lms-exercises';

import {
  computeVolumeLandmarks,
  getVolumeLandmarks,
  getAllVolumeLandmarks,
  normMuscle,
  checkVolumeStatus,
  MUSCLE_LABEL_RU,
} from '../volume-landmarks.engine';
import { adaptForPEDs, type PED } from '../bb/bb-ped-adaptation.engine';
import { derivePattern, trueMuscleOf } from '../movement-pattern';
import { norm } from '../norm';
import { hrvRecoveryMult, hrvSignalFromStore, type HrvRecoverySignal } from '../pro/hrv-baseline.engine';
import { resolveCatalogId, stripCycleNotation } from '../../data/lms-cycles/exercise-alias-map';
import { summarizeSourceCycleWeeks } from './source-phase.engine';
import { cloneCycleTemplate } from '../../data/lms-cycles/lms-cycle-clone';
import {
  meetAttemptsFor,
  MEET_STRATEGY_PCT_LABEL,
  MEET_WARMUP_STEPS,
  warmupToOpener,
  resolveCompetitionLifts,
  type MeetAttemptsInfo,
  type MeetStrategy,
} from './competition-attempts';
import {
  buildPLTaperCurve,
  summarizeTaperCurve,
  type PeakWeekLayout,
  type TaperCurvePoint,
  type TaperMode,
  type TaperWeightGoal,
} from './lms-taper.engine';
import { buildPLPeakBlockLayout, dateWeeksBackward, type PLPeakBlockLayout } from './lms-peak-block.engine';
import { ruCount, RU_WEEKS } from '../ru-plural';

export interface LMSBuildInput {
  template: SRCycleTemplate;
  pmMap: Record<string, number>;
  fallbackPm?: number;
  mode?: ProgressionMode;
  weeklyPercent?: number;
  courseIntensity?: 'mild' | 'moderate' | 'heavy';
  weeksOverride?: number;
  sourceChangeConsent?: boolean;
  requireSourceChangeConsent?: boolean;
  /** Явное согласие пользователя на модификацию исходного цикла (прогрессия ПМ поверх weeks[],
   *  авто-инъекции слабых звеньев/лимитеров, ACWR/делод-модификации). По умолчанию false. */
  allowCycleModification?: boolean;
  /** Включить прогрессию ПМ по неделям (как в оригинале циклов). */
  progressionEnabled?: boolean;
  /** ПРОФ-параметры */
  volumeGoal?: 'mev' | 'mav' | 'mrv';
  focusLift?: 'squat' | 'bench' | 'deadlift';
  currentReadiness?: number; // 0-100
  equipment?: string[];
  weakPoints?: string[];
  /** Слабые точки СРЦ-движений (профи-диагностика): какой лифт + какой участок амплитуды. */
  plWeakPoints?: { lift: Lift; weakPoint: WeakPoint }[];
  /** Пользовательский выбор дней для слабых групп мышц: {muscleId: [1-based dayIdx,...]}.
   *  Если не задано — авто-распределение: малые группы → 2 дня (heavy+pump), крупные → 1 день. */
  weakGroupDayMap?: Record<string, number[]>;
  /** Пользовательский выбор дней для слабых точек СРЦ-движений.
   *  Ключ формата `${lift}|${weakPointId}` → [1-based dayIdx,...]. Если не задано — авто. */
  plWeakPointDayMap?: Record<string, number[]>;
  /** Выбранные пользователем упражнения для слабых групп: {muscleId: [name,...]}. */
  weakGroupExerciseMap?: Record<string, string[]>;
  /** Выбранные пользователем упражнения из диагностики слабых точек. */
  plWeakPointExerciseMap?: Record<string, string[]>;
  /** Выбранные ассистенты из биомеханической диагностики и bar-path. */
  diagnosticExerciseMap?: Record<string, string[]>;
  diagnosticDayMap?: Record<string, number[]>;
  /** P2: слабая сторона (асимметрия ≥10%) — +1 сет унилатеральным в пределах MRV. */
  diagnosticWeakSide?: 'left' | 'right' | null;
  /** Калькулятор «Лимитирующие факторы движения»: выбранные упражнения per option key
   *  (key = `${lift}|${category}|${optionId}`). */
  limiterExerciseMap?: Record<string, string[]>;
  /** Категорийные протоколы опций лимитирующих факторов (не из раскладки цикла —
   *  скорость/дожимы/эксцентрика/изометрия имеют собственные протоколы). */
  limiterProtocolMap?: Record<string, { protocol: LimiterProtocol; category: string }>;
  limiterDayMap?: Record<string, number[]>;
  /** Ортопедические паттерны, запрещённые только для добавляемых ассистентов. */
  orthopedicBlockedPatterns?: string[];
  /** ACWR-зона для авто-делода (если передана — применяется к объёму/RIR). */
  acwr?: { ratio: number; zone: 'undertrained' | 'optimal' | 'caution' | 'dangerous' };
  /** Авторегуляция: topSetPctMultiplier/volumeMultiplier/rirShift (если передана — применяется к весам). */
  autoReg?: { topSetPctMultiplier: number; volumeMultiplier: number; rirShift: number; deload: boolean };
  /** Режим периодизации: linear (по умолчанию) или dup (Daily Undulating). */
  periodization?: 'linear' | 'dup';
  /** Авторегуляция ПРОГРЕССИИ ПМ (только ПМ, без объёма). off — фикс. % цикла; auto — % по авторасчётам
   *  (PED/курс/уровень); diary — множитель ПМ по e1RM из дневника (diaryMultiplier: name → ×1.05/×1/×0.95). */
  pmAutoReg?: { mode: PMAutoRegMode; diaryMultiplier?: Record<string, number> };
  /** PED-адаптация (dose-aware): если передана — заменяет хардкод pedMrvMult. */
  peds?: PED[];
  pedDoses?: Record<string, number>;
  /** Recovery-метрики для recovery multiplier (Helms 2022, Plews 2022). */
  bodyFat?: number; // % жира
  leanMass?: number; // кг сухой массы
  hrvMs?: number; // RMSSD в мс
  /** Личная HRV-база (среднее RMSSD, мс). Нет — база читается из `he_hrv_log` (P0-Б). */
  hrvBaseline?: number;
  /** Отклонение lnRMSSD от базы в единицах SWC — предпочтительный способ (P0-Б). */
  hrvBaselineZ?: number;
  sleepHours?: number; // часов сна/ночь
  stressLevel?: number; // 1-10
  /** Питание (Helms 2022): профицит калорий и белок г/кг → MRV soft-cap
   *  (как в ББ-авто computeBBNutritionMultiplier). */
  nutrition?: { calorieSurplus?: number; proteinPerKg?: number };
  /** Exact source mode: preserve source sets, reps, order and frequency. */
  faithful?: boolean;
  /** Режим авто-тапера при сборке (канон lms-taper.engine). По умолчанию 'classic'.
   *  ВАЖНО: действует только для auto-прогрессирующих циклов. При `faithful` или
   *  явной раскладке всех недель параметр — тихий no-op (раскладка источника
   *  сохраняется дословно); тапер навешивается отдельно через `appendPLTaperWeeks`. */
  peakMode?: TaperMode;
  /** Число авто-тапер-недель при сборке (по умолчанию 2). См. peakMode (no-op при faithful). */
  taperWeeks?: number;
  /** Пиковый цикл ПЛ для тапера (если задан — кривая из цикла). См. peakMode (no-op при faithful). */
  peakCycleId?: string;
}

export interface LMSWorkSet {
  pct: number;
  reps: number;
  sets: number;
  weight: number; // расчётный вес (кг)
  rir: number; // repetitions in reserve для подхода (фаза мезоцикла)
}

export interface LMSPlanExercise {
  name: string;
  group: string;
  coef: number;
  mnosz: number;
  load?: string;
  pm: number;
  rir: number; // базовый RIR упражнения (по фазе)
  workSets: LMSWorkSet[];
}

export interface LMSPlanDay {
  exercises: LMSPlanExercise[];
  metrics: SRSessionMetrics;
}

export interface LMSPlanWeek {
  week: number;
  pmRow: Record<string, number>; // PM по упражнениям на эту неделю
  days: LMSPlanDay[];
  /** Фаза, выведенная из оригинальной недельной раскладки PL-цикла. */
  sourcePhase?: MesocyclePhase;
  sourcePhaseOrigin?: 'original' | 'inferred';
  /** Фаза годового макроцикла, если план собран из Macrocycle. */
  macroPhase?: string;
  /** Добавленная тапер-неделя (appendPLTaperWeeks/applyPLTaper) — не часть исходного цикла. */
  taperWeek?: boolean;
  /** Неделя имитации соревнований (mock meet) — прикиды как тренировочные синглы за 10-14 дней до старта. */
  mockMeet?: boolean;
  /** Ф1.2: делод-неделя из meta.deloadWeeks (объём ×0.5, RIR+2; faithful — только метка). */
  deload?: boolean;
  /** Неделя соревнований в конце тапера — прикиды (опенер/вторая/третья) как подходы дня старта. */
  meetWeek?: boolean;
  /** Восстановительная неделя ПОСЛЕ соревнований (post-meet): объём ×0.5, RIR +3. */
  postMeet?: boolean;
  /** Прикиды соревновательного дня (выход на пик до 105%) — вешается на финальную тапер-неделю. */
  meetAttempts?: MeetAttemptsInfo;
  /** ПМ-строка, ОТ КОТОРОЙ посчитаны прикиды (planned federation PM при задании,
   *  иначе pmRow недели). Держим на неделе, чтобы «🔄 Обновить прикиды» пересчитывало
   *  от того же основания (иначе плановый ПМ федерации молча терялся). */
  attemptPmRow?: Record<string, number>;
  /** Множитель авторегуляции, уже применённый к `meetAttempts` (вес).
   *  Нужен, чтобы «🔄 Обновить прикиды» не терял коррекцию режима «Авто»:
   *  попытки пересчитываются от `attemptPmRow` (немасштабированной базы) и
   *  домножаются на это значение. 1/undefined — авторегуляция не применялась. */
  attemptAutoRegMult?: number;
  /** Пометка недели тапера/прикидов (напр. «план федерации выше факта — прикиды от потолка»). */
  taperNote?: string;
  /** Дата начала недели (ISO) — календарная разметка (реверс от даты старта). */
  weekStart?: string;
  /** Дата конца недели (ISO). */
  weekEnd?: string;
  /** Неделя «входа в пик» (ramp) — плавное снижение объёма ПЕРЕД mock/тапером
   *  (часть пик-блока по окну, но НЕ глубокий тапер). */
  rampWeek?: boolean;
  /** Неделя БЕЗ тренировочного блока: календарь сохраняет позицию, но тренировать
   *  нечего (цикл не подобран / окно не позволяет). Честная метка вместо пустой
   *  недели, выглядящей как готовый план (аудит 2026-11, P2-6). */
  emptyBlock?: boolean;
  /** Причина, почему у недели нет тренировочного блока (показывается в UI). */
  blockNote?: string;
}

export interface LMSSeasonProvenance {
  cycleId: string;
  sourceCycleId: string;
  title: string;
  originalWeeks: number;
  plannedWeeks: number;
  fitMode: 'exact' | 'proposed_extend' | 'proposed_shrink' | 'strict_skip';
  consentApplied: boolean;
  sourceChanged: boolean;
}

export interface LMSBuildOutput {
  template: SRCycleTemplate;
  progressionRationale: string;
  weeks: LMSPlanWeek[];
  cycleMetrics: SRCycleMetrics;
  /** Валидация объёма по группам мышц против MEV/MAV/MRV (volume-landmarks). */
  plVolumeLandmarks?: PLVolumeLandmark[];
  /** Источник и способ подгонки каждого сегмента сезона. */
  seasonProvenance?: LMSSeasonProvenance[];
  /** Провенанс второго пути (синтез из реальных блоков/дней), если план собран им. */
  synthProvenance?: import('./pl-synth-types').PLSynthProvenance;
  /**
   * Честный флаг «план НЕ собран» (аудит P2): сборка сезона заблокирована
   * согласием/пустым сезоном — weeks пуст, template НЕ подставной чужой цикл.
   */
  blocked?: boolean;
  /**
   * Авторегуляция, уже применённая к весам/объёму/RIR этого плана (аудит 2026-11, P0-4).
   * Единая точка применения — билдер/тапер; слой правок (`applyPLEffectiveOverlay`)
   * обязан НЕ применять её повторно, иначе −10 % превратятся в −19 %.
   */
  autoRegApplied?: {
    topSetPctMultiplier: number;
    volumeMultiplier: number;
    rirShift: number;
    deload: boolean;
  };
}

/**
 * Реальная длина исходного СРЦ-цикла.
 *
 * Для циклов с явной раскладкой weeks[] именно её длина является источником
 * истины. Нельзя подменять её произвольным UI-длительностью мезоцикла: тогда
 * календарь и карточка программы показывают не оригинальный цикл.
 */
export function originalCycleWeeks(template: SRCycleTemplate): number {
  return template.weeks && template.weeks.length > 0
    ? template.weeks.length
    : Math.max(1, Math.round(template.meta.weeks));
}

export interface PLVolumeLandmark {
  group: string; // английская группа (chest/back/legs/...)
  muscle: string; // русское имя мышцы (из VOLUME_REFERENCES)
  peakWeek: number; // неделя с пиковым объёмом
  sets: number; // сетов/нед в пиковую неделю
  mev: number;
  mav: number;
  mrv: number;
  status: 'under' | 'optimal' | 'high' | 'over';
}

/** Уровень → ключ VolumeReference (enhanced → advanced). */
function vrLevelKey(level: string): 'beginner' | 'intermediate' | 'advanced' {
  switch (level) {
    case 'novice':
      return 'beginner';
    case 'intermediate':
    case 'II-KMS':
      return 'intermediate';
    case 'KMS-MS':
    case 'II-MS':
    case 'KMS-MSMK':
    case 'MS-MSMK':
    case 'enhanced':
      return 'advanced';
    default:
      return 'intermediate';
  }
}

const RU_TO_EN: Record<string, string> = {
  Грудь: 'chest',
  Спина: 'back',
  Ноги: 'legs',
  Плечи: 'shoulders',
  Руки: 'arms',
  Кор: 'core',
};
const SENT_TO_RU: Record<string, string> = {
  ПР: 'Ноги',
  ЖМ: 'Грудь',
  ТГ: 'Спина',
  ЖИМ: 'Грудь',
  ТЯГА: 'Спина',
  ОФП: 'Кор',
  СФП: 'Кор',
};
const EN_GROUPS = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];
/**
 * Проверяет, является ли упражнение вариантом приоритетного лифта.
 * Простого `includes('жим'/'тяга')` недостаточно: оно ошибочно включает
 * жим ногами, жим стоя и тяги для спины в фокус bench/deadlift.
 */
function matchesFocusLift(name: string, focusLift?: 'squat' | 'bench' | 'deadlift'): boolean {
  if (!focusLift) return false;
  const n = norm(name);
  switch (focusLift) {
    case 'squat':
      return /присед|сквот/.test(n);
    case 'bench':
      return /жим/.test(n) && !/ногами|стоя|армейск|над голов/.test(n);
    case 'deadlift':
      // P0-fix: "из ям" alone matched "приседания из ямы" (a squat variant).
      // Now requires deadlift context (станов/румын/плинт/тяга) AND optionally "из ям",
      // or the explicit "становая ... из ямы" compound. Bare "из ямы" no longer matches.
      return /станов|румын|прямых ног|плинт/.test(n) || (/из ям/.test(n) && /станов|тяга/.test(n));
  }
}

/** Нормализовать группу упражнения (рус/сентимент) → английский ключ для volume-landmarks. */
function exEnGroup(g: string | undefined): string | undefined {
  if (!g) return undefined;
  if ((EN_GROUPS as readonly string[]).includes(g)) return g;
  const ru = SENT_TO_RU[g] || g;
  return RU_TO_EN[ru];
}

/** Группа (английский ключ) основного лифта — для MRV soft-cap внедряемого аксессуара.
 *  deadlift → 'hamstrings' (задняя цепь), не 'back' (становая не растит широчайшие).
 *  Иначе MRV-кап accessory считался по back, а не по hamstrings. */
function liftToEnGroup(lift: Lift): string {
  const m: Record<string, string> = {
    bench: 'chest',
    squat: 'legs',
    deadlift: 'hamstrings',
    ohp: 'shoulders',
    row: 'back',
    pulldown: 'back',
    incline_press: 'chest',
    sumo: 'hamstrings',
    biceps: 'arms',
  };
  return m[lift] || 'back';
}

/** Извлечь уникальные имена упражнений из шаблона (все недели, если заданы явно). */
export function extractExercises(tpl: SRCycleTemplate): string[] {
  const set = new Set<string>();
  const source = tpl.weeks && tpl.weeks.length ? tpl.weeks.flat() : tpl.week1;
  for (const day of source) for (const ex of day.exercises) set.add(ex.name);
  return [...set];
}

function pmFor(exName: string, pmMap: Record<string, number>, fallback: number): number {
  if (pmMap[exName] != null && Number.isFinite(pmMap[exName]) && pmMap[exName] > 0) return pmMap[exName];
  // эвристика: жимовые/присед/тяга — попытка сопоставления по ключам (с нормализацией ё→е)
  const n = norm(exName);
  const keys = Object.keys(pmMap)
    .filter((k) => Number.isFinite(pmMap[k]) && pmMap[k] > 0)
    .sort((a, b) => norm(b).length - norm(a).length);
  for (const k of keys) {
    const nk = norm(k);
    if (n.includes(nk) || nk.includes(n)) {
      return pmMap[k];
    }
  }
  return fallback;
}

/** Эвристический коэффициент рабочего ПМ для инъецированного аксессуара относительно базового лифта. */
function injectedAccessoryRatio(exName: string, mainName: string): number {
  const t = norm(exName).replace(/ё/g, 'е');
  const m = norm(mainName).replace(/ё/g, 'е');
  if (!t || t === m) return 1.0;
  // Изоляция / односуставные и мелкие группы (никогда не 100% от соревновательного 1RM)
  if (/француз|разгибан|разведен|сгибан|бицепс|трицепс|предплеч|икр|пресс|махи|подъем ног|тяга к лицу/.test(t)) return 0.35;
  // Унилатеральные / выпады / сплит-приседания
  if (/болгар|выпад|сплит|одной ног|пистолет|зашагиван/.test(t)) return 0.4;
  // Изоляция/допы спины и плеч (гантели, тяги к груди)
  if (/гантел/.test(t)) return 0.35;
  // Средне-тяжёлые подсобки (шраги, мост, гудморнинг, гиперэкстензия, тяга в наклоне)
  if (/шраг|мост|ягодич|гуд ?морнинг|наклон|гиперэкстенз|румын/.test(t)) return 0.65;
  // Близкие соревновательные вариации (пауза, дожим, с бруска, узкий хват, дефицит, с плинтов, темп)
  if (/пауз|дожим|бруск|узк|широк|дефицит|плинт|темп|цеп|резин|ящи|фронт|без ног|ларсен/.test(t)) return 0.85;
  return 0.7;
}

/** Определение базового соревновательного движения (работает и для 60/83 циклов без поля load). */
export function isCompetitionMainLift(e: { name?: string; load?: string; group?: string }): boolean {
  if (e.load === 'Легкая') return false;
  if (e.load === 'Тяжелая' || e.load === 'main') return true;
  const n = norm(e.name || '').replace(/ё/g, 'е');
  if (!n) return false;
  // Исключаем изоляцию и не-базовые вариации с похожими словами
  if (/француз|жим ногами|разгибан|сгибан|разведен|выпад|болгар|сплит|икр|пресс|бицепс|трицепс|шраг|тяга верхнего|тяга нижнего|тяга блока|тяга к лицу|тяга к подбородку|тяга т-?грифа|тяга гантел|тяга в наклоне|жим гантел|жим стоя|жим сидя|армейск|швунг|присед на груди|фронтальн|в широкой постановке/.test(n)) {
    return false;
  }
  return (
    /присед|squat/.test(n) ||
    /жим\s+(?:штанги\s+)?(?:лежа|на\s+горизонталь|без\s+ног|узк|с\s+пауз|с\s+бруск|с\s+цеп|с\s+резин|ларсен)|^жим$|bench/.test(n) ||
    /станов|deadlift|сумо|тяга\s+(?:классич|сумо|до\s+колен|с\s+плинт|из\s+ямы|с\s+дефицит|с\s+пауз)/.test(n)
  );
}

/** Нормализация ключей оборудования для проверки доступности аксессуаров. */
const BUILDER_EQUIPMENT_ALIASES: Record<string, string[]> = {
  barbell: ['barbell', 'штанга', 'гриф', 'штанга/гриф'],
  dumbbell: ['dumbbell', 'гантель', 'гантели', 'гантел'],
  machine: ['machine', 'тренажер', 'тренажёр'],
  cable: ['cable', 'блок', 'кроссовер'],
  bodyweight: ['bodyweight', 'собственный вес', 'вес тела', 'свое тело', 'своё тело'],
  kettlebell: ['kettlebell', 'гиря'],
  bands: ['bands', 'резина', 'резинка', 'эспандер'],
};

function isBuilderEquipmentAllowed(rawEq: string, equipmentSet: Set<string> | null): boolean {
  if (!equipmentSet) return true;
  const eq = String(rawEq || '').toLowerCase().trim();
  if (!eq || eq === 'bodyweight' || eq === 'none' || eq === 'other') return true;
  if (
    equipmentSet.has('all') ||
    equipmentSet.has('full_gym') ||
    equipmentSet.has('полный зал') ||
    equipmentSet.has('gym') ||
    equipmentSet.has('зал')
  ) {
    return true;
  }
  if (equipmentSet.has(eq)) return true;
  return (BUILDER_EQUIPMENT_ALIASES[eq] ?? []).some((alias) => equipmentSet.has(norm(alias).replace(/ё/g, 'е')));
}

/** Разрешить PM для инъецированного упражнения без назначения 100% соревновательного 1RM изоляции. */
function pmForInjected(exName: string, mainName: string, pmRow: Record<string, number>, fallback: number): number {
  const target = norm(exName).replace(/ё/g, 'е');
  const main = norm(mainName).replace(/ё/g, 'е');
  // 1) Точное совпадение (с нормализацией ё→е)
  if (pmRow[exName] != null && pmRow[exName] > 0) return pmRow[exName];
  for (const [k, v] of Object.entries(pmRow)) {
    if (v > 0 && norm(k).replace(/ё/g, 'е') === target) return v;
  }
  // 2) Основной лифт × безопасный коэффициент для данного типа подсобки
  const ratio = injectedAccessoryRatio(exName, mainName);
  const directMain = pmRow[mainName];
  if (directMain != null && directMain > 0) return Math.round(directMain * ratio * 10) / 10;
  for (const [k, v] of Object.entries(pmRow)) {
    const nk = norm(k).replace(/ё/g, 'е');
    if (v > 0 && main && (nk === main || nk.includes(main) || main.includes(nk))) {
      return Math.round(v * ratio * 10) / 10;
    }
  }
  return fallback;
}

/** PM для упражнения-лимитера: лимитер привязан к соревновательному лифту, а его протокол
 *  задан в % от ПМ этого лифта. Вариации базового движения (бокс-присед, дожим, дефицит,
 *  пауза и т.п.) наследуют 100% ПМ лифта; изоляция/подсобки — через pmForInjected (доля). */
function pmForLimiterExercise(exName: string, mainName: string, pmRow: Record<string, number>, fallback: number): number {
  const t = norm(exName).replace(/ё/g, 'е');
  const mn = norm(mainName).replace(/ё/g, 'е');
  const isMainFamilies = /присед|squat|станов|deadlift|сумо|bench/.test(t) || /^жим\b|жим\s+(штанги\s+)?(лежа|лёжа|узк|с\s|без ног|ларсен)|дожим|тяга\s+(классич|сумо|с\s|до\s+колен|из\s+ямы)/.test(t);
  const isAccessory = /француз|разгибан|гантел|сведен|разведен|бицепс|икр|пресс|махи|шраг|жим\s+ноги|жим\s+ногами|болгар|сплит|выпад|пистолет/.test(t);
  if (isMainFamilies && !isAccessory) {
    const directMain = pmRow[mainName];
    if (directMain != null && directMain > 0) return directMain;
    if (mn) {
      for (const [k, v] of Object.entries(pmRow)) {
        if (v > 0 && norm(k).replace(/ё/g, 'е') === mn) return v;
      }
    }
  }
  return pmForInjected(exName, mainName, pmRow, fallback);
}

// Нормализация load (Тяжелая/Средняя/Легкая): в шаблонах поле load иногда содержало
// мусор (имя упражнения из-за бага парсера). Берём валидный тег дня, иначе 'Средняя'.
const VALID_LOAD = /^(Тяжелая|Средняя|Легкая)$/;
function dayLoadTag(exercises: { load?: string }[]): string {
  const valid = exercises.find((e) => e.load && VALID_LOAD.test(e.load));
  return valid?.load || 'Средняя';
}
function cleanLoad(load: string | undefined, dayTag: string): string {
  return load && VALID_LOAD.test(load) ? load : dayTag;
}

/** Маппинг period цикла → ключ RIR_MATRIX. */
function rirGoalKey(period: string): keyof typeof RIR_MATRIX {
  switch (period) {
    case 'strength':
    case 'peak':
      return 'strength';
    case 'mass':
      return 'hypertrophy';
    case 'endurance':
      return 'maintenance';
    case 'mixed':
      return 'hypertrophy';
    default:
      return 'strength';
  }
}

/** Маппинг level цикла → ключ RIR_MATRIX. */
function rirLevelKey(level: string): keyof (typeof RIR_MATRIX)['strength'] {
  switch (level) {
    case 'novice':
      return 'beginner';
    case 'intermediate':
    case 'II-KMS':
      return 'intermediate';
    case 'KMS-MS':
    case 'II-MS':
      return 'advanced';
    case 'KMS-MSMK':
    case 'MS-MSMK':
      return 'enhanced';
    default:
      return 'intermediate';
  }
}

/** Найти упражнение в каталоге по метке коррекции/имени цикла (метка может быть
 *  более специфичной, чем имя в каталоге).
 *  P0-fix: сначала проверяем EXERCISE_ALIAS_MAP для точного маппинга шаблонных имён → catalog ID.
 *  P2-fix (Sep 22 2026): нотация источника (@RPE8 / T1-T4) срезается до резолва.
 *  P2: memoized — same label returns same result without repeated linear scans.
 *  Экспорт — для lock-тестов данных циклов (pl-p2-data-hygiene). */
const _catalogLabelCache = new Map<string, Exercise | null>();
export function findCatalogExerciseByLabel(label: string): Exercise | null {
  const cached = _catalogLabelCache.get(label);
  if (cached !== undefined) return cached;
  const result = _findCatalogExerciseByLabelUncached(label);
  _catalogLabelCache.set(label, result);
  return result;
}
function _findCatalogExerciseByLabelUncached(label: string): Exercise | null {
  // Аудит P2 (Sep 22 2026): имена циклов несут нотацию источника («Присед @RPE8»,
  // «Жим лежа T2», «Тяга в наклоне T3») — до этого резолва ничего не находилось.
  // Срезаем нотуцию ДО поиска (идемпотентно, глубина рекурсии 1) и пробуем снова.
  const stripped = stripCycleNotation(label);
  if (stripped && stripped !== label) {
    const viaStripped = _findCatalogExerciseByLabelUncached(stripped);
    if (viaStripped) return viaStripped;
  }
  // P0-1: точный маппинг из alias map (шаблонные имена → catalog ID)
  const aliasId = resolveCatalogId(label);
  if (aliasId) {
    const byId = EXERCISE_CATALOG.find((e) => e.id === aliasId);
    if (byId) return byId;
  }
  const n = norm(label);
  let ex = EXERCISE_CATALOG.find((e) => norm(e.name) === n);
  if (ex) return ex;
  // P2-fix: bidirectional includes was too greedy — a 3-char label "жим" matched "жим ногами".
  // Now require the SHORTER string to be at least 4 chars for substring matching.
  ex = EXERCISE_CATALOG.find((e) => {
    const en = norm(e.name);
    if (en.length <= 2 || n.length <= 2) return false;
    const shorter = en.length <= n.length ? en : n;
    const longer = en.length <= n.length ? n : en;
    return shorter.length >= 4 && longer.includes(shorter);
  });
  if (ex) return ex;
  // Fallback: извлечь ядро имени (до скобок, слэша, тире), убрать обёртки типа «(акцент ...)»
  const core = label.split(/[\(\/—–\:\;]/)[0]?.trim();
  if (core && core.length > 2 && core !== label) {
    const coreAliasId = resolveCatalogId(core);
    if (coreAliasId) {
      const byId = EXERCISE_CATALOG.find((e) => e.id === coreAliasId);
      if (byId) return byId;
    }
    const cn = norm(core);
    ex = EXERCISE_CATALOG.find((e) => {
      const en = norm(e.name);
      if (en.length <= 2 || cn.length <= 2) return false;
      const shorter = en.length <= cn.length ? en : cn;
      const longer = en.length <= cn.length ? cn : en;
      return shorter.length >= 4 && longer.includes(shorter);
    });
  }
  return ex || null;
}

/** Группа (английский ключ) упражнения по каталогу + фолбэк на тег шаблона.
 *  P0-fix: trueMuscleOf как канон — catalog .group содержит ошибки (close-grip=chest,
 *  face_pull=back, deadlift=back). Без trueMuscleOf MRV-подсчёт уходит не туда. */
function groupOfExercise(name: string, fallback: string): string {
  // P0-1: сначала проверяем alias map для catalog lookup
  const aliasId = resolveCatalogId(name);
  if (aliasId) {
    const byId = EXERCISE_CATALOG.find((e) => e.id === aliasId);
    if (byId) return trueMuscleOf(byId) ?? (byId.group as string) ?? fallback;
  }
  const ex = EXERCISE_CATALOG.find((e) => norm(e.name) === norm(name));
  if (ex) return trueMuscleOf(ex) ?? (ex.group as string) ?? fallback;
  // fuzzy match
  const n = norm(name);
  const fx = EXERCISE_CATALOG.find((e) => {
    const en = norm(e.name);
    return en.length > 2 && (en.includes(n) || n.includes(en));
  });
  if (fx) return trueMuscleOf(fx) ?? (fx.group as string) ?? fallback;
  return fallback;
}

/** Мышца (trueMuscleOf) → ключ PL-группы (для MRV-подсчёта слабых групп/диагностики).
 *  trueMuscleOf возвращает granular-ключи (quads/hamstrings/biceps/abs...), а слабые
 *  группы и диагностика оперируют ключами legs/arms/core — иначе MRV-бюджет для них
 *  никогда не считался (weeklySets всегда 0 → кап не срабатывал). */
function plGroupOfMuscle(muscle: string): string {
  if (['legs', 'quads', 'hamstrings', 'glutes', 'calves', 'lower_back'].includes(muscle)) return 'legs';
  if (['arms', 'biceps', 'triceps', 'forearms'].includes(muscle)) return 'arms';
  if (['core', 'abs'].includes(muscle)) return 'core';
  return muscle; // chest/back/shoulders уже совпадают
}

/** Мышцы, чьи MRV суммируются в бюджет составной PL-группы (legs/arms).
 *  Для legs отдельный MRV quads был бы слишком жёстким (PL-цикл сам по себе
 *  ног-тяжёлый ~30 сетов > quads 20) — бюджет = сумма мышц группы. */
const MRV_BUDGET_MUSCLES: Record<string, string[]> = {
  legs: ['quads', 'hamstrings', 'glutes', 'calves'],
  arms: ['biceps', 'triceps', 'forearms'],
  core: ['abs'],
};

/**
 * ACWR — КОНТЕКСТНЫЙ ИНДИКАТОР, а не самостоятельный предиктор (P0-А, 26.09.2026).
 *
 * Источник: Ding L. et al. *Acute:chronic workload ratio and load management for team sports:
 * a multilevel meta-analysis.* Front Public Health 2026;14:1896651 · PMID 42662491 ·
 * DOI 10.3389/fpubh.2026.1896651 (PROSPERO CRD420245127618; 41 исследование в обзоре,
 * 16 / n=797 в мета-анализе). Факт: повышенный ACWR — связь с риском травмы
 * Hedges' g = 0.35 (95% CI 0.16–0.54), I² = 95.8%. Вывод авторов дословно:
 * «current evidence does not support its use as a stand-alone causal or predictive model.
 * ACWR should be interpreted as a contextual monitoring indicator within individualized,
 * multi-marker load-management systems».
 *
 * Следствие для кода: зона ACWR НЕ режет объём и не ставит делод сама по себе.
 * Она действует только когда подтверждена независимым маркером восстановления
 * (autoReg / HRV / сон / стресс / готовность) — то есть ровно «внутри
 * мультимаркерной системы». Без подтверждения зона остаётся видимой
 * (и попадает в rationale), но план не трогает.
 *
 * Метод НЕ выбрасывается: как мониторинговую полосу его используют, например,
 * в программе возврата в метание — Reinold M.M. et al., Int J Sports Phys Ther
 * 2026;21(4):428-439 (PMID 42181776) (коридор 0.7–1.3).
 */
export const ACWR_ADVISORY_NOTE =
  'ACWR — индикатор нагрузки, не предиктор травмы: связь g=0.35 [0.16–0.54] при I²=95.8 % ' +
  '(мета-анализ Ding 2026, Front Public Health 14:1896651, PMID 42662491). Зона меняет ' +
  'объём/RIR только при подтверждении другим маркером восстановления.';

/** Есть ли независимый маркер восстановления, подтверждающий зону ACWR (мультимаркерное правило, см. ACWR_ADVISORY_NOTE). */
export function acwrCorroboratedByRecovery(input: {
  autoReg?: unknown;
  hrvMs?: number;
  sleepHours?: number;
  stressLevel?: number;
  currentReadiness?: number;
}): boolean {
  return !!(
    input.autoReg ||
    input.hrvMs != null ||
    input.sleepHours != null ||
    input.stressLevel != null ||
    input.currentReadiness != null
  );
}

/** MRV-бюджет группы: сумма MRV входящих мышц × (PED/recovery × ACWR × авторег). */
function groupMrvBudgetFor(
  vrLevel: 'beginner' | 'intermediate' | 'advanced',
  combinedMrvMult: number,
  acwrVolMod: number,
  arVolMult: number,
  group: string,
): number | null {
  try {
    const muscles = MRV_BUDGET_MUSCLES[group] ?? [group];
    const sum = muscles.reduce((acc, m) => acc + (getVolumeLandmarks(vrLevel, m)?.mrv ?? 0), 0);
    if (sum <= 0) return null;
    const mult = Math.max(1, combinedMrvMult) * acwrVolMod * arVolMult;
    return Math.round(sum * mult);
  } catch {
    return null;
  }
}

/**
 * PL-specific assistance patterns for weak MUSCLE GROUPS.
 *
 * Competition lifts are deliberately absent here. A weak chest does not get
 * another flat bench, a weak back does not get another deadlift, and weak legs
 * do not get another squat. Those lifts are already workload in the PL cycle.
 */
export const PL_WEAK_GROUP_ALLOWED_PATTERNS: Record<string, readonly string[]> = {
  chest: ['incline_push', 'dip_push', 'decline_push', 'isolation_chest'],
  back: ['horizontal_pull', 'vertical_pull', 'isolation_back', 'isolation_shoulders'],
  legs: ['lunge', 'isolation_legs_quad', 'isolation_legs_ham', 'glute_squat', 'isolation_calves'],
  shoulders: ['isolation_shoulders'],
  arms: ['isolation_arms'],
  core: ['core', 'anti_rotation', 'rotation'],
};

const PL_WEAK_GROUP_PATTERN_PRIORITY: Record<string, readonly string[]> = {
  chest: ['incline_push', 'dip_push', 'decline_push', 'isolation_chest'],
  back: ['horizontal_pull', 'vertical_pull', 'isolation_back', 'isolation_shoulders'],
  legs: ['lunge', 'glute_squat', 'isolation_legs_quad', 'isolation_legs_ham', 'isolation_calves'],
  shoulders: ['isolation_shoulders'],
  arms: ['isolation_arms'],
  core: ['anti_rotation', 'core', 'rotation'],
};

const PL_WEAK_GROUP_TARGET_RE: Record<string, RegExp> = {
  chest: /груд|chest|pectoral|жим|развод|сведен|брусь/i,
  back: /спин|широч|ромбовид|трапец|lat|back|тяга|pull/i,
  legs: /квадриц|ягод|бедр|икронож|голен|quad|ham|glute|calf|выпад|lunge/i,
  shoulders: /дельт|плеч|трапец|shoulder|delt/i,
  arms: /бицепс|трицепс|рук|curl|tricep|brach|молот|француз/i,
  core: /кор|пресс|abs|анти.?рот|ротац|планк|скруч/i,
};

function isPLWeakGroupTarget(exercise: Exercise, group: string): boolean {
  const hay = `${exercise.name} ${exercise.targetMuscle || ''}`;
  if (group === 'shoulders' && /размин|мобил|ротац|дислокац|растяж/i.test(hay)) return false;
  if (group === 'arms' && (/кист|запяст|предплеч/i.test(hay) || /жим леж|bench|дожим|пауза/i.test(hay))) return false;
  if (group === 'core' && /мобил|растяж|размин/i.test(hay)) return false;
  return PL_WEAK_GROUP_TARGET_RE[group]?.test(hay) ?? true;
}

function catalogPattern(exercise: Exercise): string {
  return exercise.movementPattern || derivePattern(exercise);
}

function plCatalogUses(name: string): number {
  const normalized = norm(name);
  const row = LMS_EXERCISES.find((item) => {
    const itemName = norm(item.name);
    return itemName === normalized || itemName.includes(normalized) || normalized.includes(itemName);
  });
  return row?.uses ?? 0;
}

function sourcePattern(spec: SRExerciseSpec): string {
  const catalog = findCatalogExerciseByLabel(spec.name);
  return catalog ? catalogPattern(catalog) : derivePattern({ name: spec.name, group: spec.group });
}

/**
 * Return only PL-appropriate assistance for a weak muscle group, ranked by the
 * selected cycle's own exercise families. This is shared by the builder and
 * the UI so the displayed choices cannot diverge from generated choices.
 */
export function getPLWeakGroupExerciseCandidates(template: SRCycleTemplate, group: string): Exercise[] {
  const allowed = new Set(PL_WEAK_GROUP_ALLOWED_PATTERNS[group] ?? []);
  if (allowed.size === 0) return [];

  const layouts = template.weeks && template.weeks.length > 0 ? template.weeks : [template.week1];
  const cycleNames = new Set(
    layouts.flatMap((days) => days.flatMap((day) => day.exercises.map((spec) => norm(spec.name)))),
  );
  const cyclePatterns = new Set(layouts.flatMap((days) => days.flatMap((day) => day.exercises.map(sourcePattern))));
  const cycleSubstitutionGroups = new Set(
    layouts.flatMap((days) =>
      days.flatMap((day) =>
        day.exercises
          .map((spec) => findCatalogExerciseByLabel(spec.name)?.substitutionGroup)
          .filter((group): group is string => Boolean(group)),
      ),
    ),
  );
  const cyclePrimaryPatterns = new Set(
    layouts.flatMap((days) =>
      days.flatMap((day) =>
        day.exercises.filter((spec) => spec.load === 'Тяжелая' || (spec.coef ?? 0) >= 1).map(sourcePattern),
      ),
    ),
  );

  const base = getExercisesByGroup(group)
    .filter((exercise) => allowed.has(catalogPattern(exercise)))
    .filter((exercise) => isPLWeakGroupTarget(exercise, group));
  // Фильтр дублей (primary-паттерны цикла + substitution-группы) — ТОЛЬКО если
  // после него у паттерна остаются варианты; вырезанные целиком паттерны
  // возвращаются в конец (лучше предложить ассистентов, чем пустую подгруппу).
  const filtered = base.filter(
    (exercise) =>
      !cyclePrimaryPatterns.has(catalogPattern(exercise)) &&
      (!exercise.substitutionGroup || !cycleSubstitutionGroups.has(exercise.substitutionGroup)),
  );
  const filteredPatterns = new Set(filtered.map((exercise) => catalogPattern(exercise)));
  const fallbackExtra = base.filter((exercise) => !filteredPatterns.has(catalogPattern(exercise)));
  const candidates = [...filtered, ...fallbackExtra];

  return candidates.sort((a, b) => {
    const aName = norm(a.name),
      bName = norm(b.name);
    const aInCycle = cycleNames.has(aName),
      bInCycle = cycleNames.has(bName);
    if (aInCycle !== bInCycle) return aInCycle ? -1 : 1;

    const aPatternInCycle = cyclePatterns.has(catalogPattern(a));
    const bPatternInCycle = cyclePatterns.has(catalogPattern(b));
    if (aPatternInCycle !== bPatternInCycle) return aPatternInCycle ? -1 : 1;

    const aUses = plCatalogUses(a.name),
      bUses = plCatalogUses(b.name);
    if (aUses !== bUses) return bUses - aUses;

    const priority = PL_WEAK_GROUP_PATTERN_PRIORITY[group] ?? [];
    const aPriority = priority.indexOf(catalogPattern(a));
    const bPriority = priority.indexOf(catalogPattern(b));
    if (aPriority !== bPriority) return (aPriority < 0 ? 99 : aPriority) - (bPriority < 0 ? 99 : bPriority);
    // Для груди/спины/ног сначала реальное силовое вспомогательное движение,
    // затем резина/предреабилитация. Для плеч/рук/кора разрешённый isolation
    // остаётся приоритетным по самой карте паттернов.
    const preferCompound = group === 'chest' || group === 'back' || group === 'legs';
    if (preferCompound) {
      const aCompound = a.type === 'compound' || a.movementType === 'compound';
      const bCompound = b.type === 'compound' || b.movementType === 'compound';
      if (aCompound !== bCompound) return aCompound ? -1 : 1;
    }
    const equipmentRank = (exercise: Exercise): number => {
      const equipment = String(exercise.equipment || '').toLowerCase();
      if (/band|резин|other/.test(equipment)) return 2;
      if (/bodyweight|suspension/.test(equipment)) return 1;
      return 0;
    };
    const aEquipment = equipmentRank(a),
      bEquipment = equipmentRank(b);
    if (aEquipment !== bEquipment) return aEquipment - bEquipment;
    return (a.fatigueCost || 0) - (b.fatigueCost || 0);
  });
}

function weeklyMuscleSets(days: LMSPlanDay[], group: string): number {
  return days.reduce(
    (total, day) =>
      total +
      day.exercises
        .filter((ex) => groupOfExercise(ex.name, ex.group) === group)
        .reduce((dayTotal, ex) => dayTotal + ex.workSets.reduce((sets, workSet) => sets + workSet.sets, 0), 0),
    0,
  );
}

/** Fatigue budget per session, scaled by readiness (0-100%).
 *  Base 60 = typical intermediate session capacity (S-MRV heuristic:
 *  ~60 fatigue-cost units = 4-5 compound exercises at ~12 fatigue each).
 *  At readiness=100 → 60, at readiness=50 → 30, at readiness=0 → 0. */
function fatigueBudget(readiness?: number): number {
  return 60 * (Math.max(0, Math.min(100, readiness ?? 80)) / 100);
}

/**
 * Собрать список корректирующих упражнений для слабой точки.
 * Упражнения ВСЕГДА из diagnoseWeakPoint (проверенный каталог weakpoint-pl).
 * diagnoseLift используется только для intensityPct классических лифтов (bench/squat/deadlift).
 */
function collectPLCorrections(lift: Lift, weakPoint: WeakPoint): { name: string; pct: number }[] {
  const base = diagnoseWeakPoint(lift, weakPoint);
  if (!base.assistance.length) return [];
  const diag = diagnoseLift(lift, weakPoint);
  const pct = diag ? diag.assistanceIntensityPct : base.intensityPct;
  return base.assistance.map((a: string) => ({ name: a, pct }));
}

export interface PLWeakPointRecommendation {
  corrections: string[];
  rationale: string;
  group: string;
  pct: number;
}

/** Рекомендация для UI: упражнения из проверенного каталога weakpoint-pl, rationale из lift-diagnostics (где доступно). */
export function getPLWeakPointRecommendations(lift: Lift, weakPoint: WeakPoint): PLWeakPointRecommendation {
  const group = liftToEnGroup(lift);
  const base = diagnoseWeakPoint(lift, weakPoint);
  const diag = diagnoseLift(lift, weakPoint);
  const pct = diag ? diag.assistanceIntensityPct : base.intensityPct;
  const rationale = diag ? diag.biomechanicalReason : base.rationale;
  return { corrections: base.assistance, rationale, group, pct };
}

/**
 * Инъекция ассистентных упражнений по диагностике слабой точки СРЦ-движения.
 * Для каждого {lift, weakPoint} подбираем до MAX_CORRECTIONS упражнений из diagnoseWeakPoint
 * (проверенный каталог weakpoint-pl), которые ещё не присутствуют в дне,
 * и добавляем их (3 подхода на %ПМ) в день, содержащий основной лифт.
 * Не дублирует уже назначенные упражнения.
 * ОСОЗНАННО без MRV-капа (P5): пользователь явно выбрал эти слабые точки —
 * максимум 2 коррекции на точку, перебор виден в валидаторе (mrv_overflow),
 * в отличие от injectDiagnosticExercises где пропуск молча терял выбор.
 */
function injectPLWeakPoints(
  days: LMSPlanDay[],
  weakPoints: { lift: Lift; weakPoint: WeakPoint }[],
  pmRow: Record<string, number>,
  rirBase: number,
  phaseVolMod: number,
  vrLevel: 'beginner' | 'intermediate' | 'advanced',
  mrvMult: number,
  plWeakPointDayMap?: Record<string, number[]>,
  plWeakPointExerciseMap?: Record<string, string[]>,
  orthopedicBlockedPatterns: string[] = [],
  fallbackPm: number = 80,
): void {
  const mainNameMap: Record<string, string> = {
    bench: 'Жим лёжа',
    squat: 'Присед',
    deadlift: 'Становая тяга',
    ohp: 'Жим стоя',
    row: 'Тяга',
    pulldown: 'Тяга',
    incline_press: 'Жим гантелей',
    sumo: 'Становая тяга (сумо)',
    biceps: 'Подъём на бицепс',
  };
  const MAX_CORRECTIONS = 2;
  for (const wp of weakPoints) {
    const mainName = mainNameMap[wp.lift] || 'Жим';
    // Найти дни с лифтом (rank по объёму: max-heavy + min-light)
    const dayRankByMain: { idx: number; mainSets: number }[] = [];
    for (let i = 0; i < days.length; i++) {
      const mainSets = days[i].exercises
        .filter((e) => {
          const en = norm(e.name),
            mn = norm(mainName);
          return en === mn || en.includes(mn) || mn.includes(en);
        })
        .reduce((a, e) => a + e.workSets.reduce((x, ws) => x + ws.sets, 0), 0);
      if (mainSets > 0) dayRankByMain.push({ idx: i, mainSets });
    }
    // Авто-распределение: heavy = max объём лифта, light = min объём среди остальных
    let heavyDayIdx = -1,
      lightDayIdx = -1;
    if (dayRankByMain.length > 0) {
      const sortedDesc = [...dayRankByMain].sort((a, b) => b.mainSets - a.mainSets);
      heavyDayIdx = sortedDesc[0].idx;
      if (sortedDesc.length > 1) {
        const rest = sortedDesc.slice(1).sort((a, b) => a.mainSets - b.mainSets);
        lightDayIdx = rest[0].idx;
      }
    } else {
      heavyDayIdx = 0;
    }
    // Override через пользовательский выбор
    const mapKey = `${wp.lift}|${wp.weakPoint}`;
    const userDays = plWeakPointDayMap?.[mapKey];
    if (userDays && userDays.length > 0) {
      heavyDayIdx = userDays[0] - 1;
      if (heavyDayIdx < 0 || heavyDayIdx >= days.length) heavyDayIdx = 0;
      if (userDays.length > 1) {
        lightDayIdx = userDays[1] - 1;
        if (lightDayIdx < 0 || lightDayIdx >= days.length) lightDayIdx = -1;
      } else {
        // Пользователь выбрал только 1 день — 2-я коррекция идёт в тот же день
        // (heavy+pump в одной сессии, как drop-set пару)
        lightDayIdx = heavyDayIdx;
      }
    }

    const liftGroup = liftToEnGroup(wp.lift);
    const diagnosisCorrections = collectPLCorrections(wp.lift, wp.weakPoint);
    const selectedNames = plWeakPointExerciseMap?.[mapKey];
    const corrections =
      selectedNames && selectedNames.length > 0
        ? diagnosisCorrections.filter((c) => selectedNames.includes(c.name))
        : diagnosisCorrections;
    const selectedCorrections = (
      selectedNames && selectedNames.length > 0 ? corrections : corrections.slice(0, MAX_CORRECTIONS)
    ).filter((c) => {
      const exercise = findCatalogExerciseByLabel(c.name);
      return !exercise?.movementPattern || !orthopedicBlockedPatterns.includes(exercise.movementPattern);
    });
    if (selectedCorrections.length === 0) continue;

    // 1-й кандидат — в heavy-day (3×8 @ RIR 2, "Тяжёлая" добивка)
    // 2-й кандидат — в light-day (3×12 @ RIR 3, памп-вариант)
    const heavyDay = days[heavyDayIdx];
    if (heavyDay) {
      const c = selectedCorrections[0];
      const ex = findCatalogExerciseByLabel(c.name);
      // Диагностика является источником названия. Не заменяем "Дожим с 3 см"
      // на похожий базовый "Жим штанги лёжа" из-за fuzzy-match каталога.
      const resolvedName = c.name;
      const existing = new Set(heavyDay.exercises.map((e) => norm(e.name)));
      if (!existing.has(norm(resolvedName))) {
        const exGroup = ex ? (trueMuscleOf(ex) ?? (ex.group as string)) : liftGroup;
        const sets = Math.max(2, Math.round(3 * phaseVolMod));
        const pm = pmForInjected(resolvedName, mainName, pmRow, fallbackPm);
        // User explicitly selected these weak points — always add, no MRV cap.
        // P2: coef not in Exercise catalog — use heuristic by movementType (compound vs isolation).
        const injCoef = ex?.type === 'compound' ? 1.0 : ex?.type === 'isolation' ? 0.3 : 0.7;
        heavyDay.exercises.push({
          name: resolvedName,
          group: exGroup,
          coef: injCoef,
          mnosz: 1,
          load: 'Тяжелая',
          pm,
          rir: rirBase,
          workSets: [{ pct: c.pct, reps: 8, sets: Math.max(1, sets), weight: workWeight(pm, c.pct), rir: rirBase }],
        });
        existing.add(norm(resolvedName));
      }
    }

    // 2-й кандидат — в light-day (если есть второй candidate в heavyDayIdx)
    if (lightDayIdx >= 0 && selectedCorrections.length > 1) {
      const lightDay = days[lightDayIdx];
      if (lightDay) {
        const c = selectedCorrections[1];
        const ex = findCatalogExerciseByLabel(c.name);
        const resolvedName = c.name;
        const existing = new Set(lightDay.exercises.map((e) => norm(e.name)));
        if (!existing.has(norm(resolvedName))) {
          const exGroup = ex ? (trueMuscleOf(ex) ?? (ex.group as string)) : liftGroup;
          const sets = Math.max(2, Math.round(3 * phaseVolMod));
          const pm = pmForInjected(resolvedName, mainName, pmRow, fallbackPm);
          // User explicitly selected these weak points — always add, no MRV cap.
          // Памп-протокол: 3×12 @ 60% 1PM, RIR 3
          const pumpPct = 0.6;
          // P2: coef by catalog type — compound ~1.0, isolation ~0.3, fallback 0.65
          const pumpCoef = ex?.type === 'compound' ? 0.8 : ex?.type === 'isolation' ? 0.3 : 0.65;
          lightDay.exercises.push({
            name: resolvedName,
            group: exGroup,
            coef: pumpCoef,
            mnosz: 1,
            load: 'Средняя',
            pm,
            rir: Math.max(3, rirBase + 1),
            workSets: [
              {
                pct: pumpPct,
                reps: 12,
                sets: Math.max(1, sets),
                weight: workWeight(pm, pumpPct),
                rir: Math.max(3, rirBase + 1),
              },
            ],
          });
          existing.add(norm(resolvedName));
        }
      }
    }

    // При явном выборе пользователь может назначить все упражнения диагностики,
    // а не только стандартную пару heavy/pump. Дни используются циклически.
    if (selectedNames && selectedNames.length > 0 && selectedCorrections.length > 2) {
      const targetDays =
        userDays && userDays.length > 0
          ? userDays.map((day) => day - 1).filter((day) => day >= 0 && day < days.length)
          : [heavyDayIdx];
      for (let correctionIndex = 2; correctionIndex < selectedCorrections.length; correctionIndex++) {
        const targetDay = days[targetDays[(correctionIndex - 2) % targetDays.length]];
        if (!targetDay) continue;
        const correction = selectedCorrections[correctionIndex];
        const existing = new Set(targetDay.exercises.map((e) => norm(e.name)));
        if (existing.has(norm(correction.name))) continue;
        const catalogExercise = findCatalogExerciseByLabel(correction.name);
        const group = catalogExercise ? (trueMuscleOf(catalogExercise) ?? catalogExercise.group) : liftGroup;
        const pm = pmForInjected(correction.name, mainName, pmRow, fallbackPm);
        targetDay.exercises.push({
          name: correction.name,
          group,
          coef: catalogExercise?.type === 'compound' ? 0.8 : 0.3,
          mnosz: 1,
          load: 'Средняя',
          pm,
          rir: Math.max(3, rirBase + 1),
          workSets: [
            {
              pct: correction.pct,
              reps: 10,
              sets: Math.max(2, Math.round(3 * phaseVolMod)),
              weight: workWeight(pm, correction.pct),
              rir: Math.max(3, rirBase + 1),
            },
          ],
        });
      }
    }
  }
}

/** Группа ПЛ-пула, в которую входит упражнение (для подбора протокола аксессуара).
 *  Резолв ИДЕНТИЧЕН карточке диагностики (lift-assistance): каталог-группы ПЛ-пула
 *  (точное имя) → СРЦ-пул LMS_EXERCISES (группы «Жим»/«Тяга»/«Присед» → общая группа).
 *  Общий каталог намеренно НЕ участвует — у карточки такой ветки нет, иначе протоколы разойдутся.
 */
function diagnosticGroupForExercise(name: string): string | null {
  const n = norm(name);
  for (const group of Object.keys(PL_WEAK_GROUP_ALLOWED_PATTERNS)) {
    if (getExercisesByGroup(group).some((e) => norm(e.name) === n)) return group;
  }
  const lms = LMS_EXERCISES.find((l) => norm(l.name) === n);
  if (lms) {
    const g = (lms.groups ?? []).join(' ').toLowerCase();
    if (/тяга|становая|гипер|наклон|шраги/.test(g)) return 'back';
    if (/жим стоя|стоя|плеч|махи|дельт/.test(g)) return 'shoulders';
    if (/жим/.test(g)) return 'chest';
    if (/присед|выпад|разгибание ног|жим ногами/.test(g)) return 'legs';
    if (/бицепс|сгибан|разгибание|подъем|подъём/.test(g)) return 'arms';
    if (/пресс|скруч|кор/.test(g)) return 'core';
    return 'accessory';
  }
  return null;
}

/**
 * Протокол для впрыскиваемого диагностического упражнения — вычисляется из
 * раскладки цикла ТЕМ ЖЕ алгоритмом, что protocolFromCycle в карточке
 * диагностики (lift-assistance.engine): set-блоки аксессуара цикла на целевую
 * группу. Показанный в UI протокол и вписанный в план совпадают по построению.
 * Экспортирован для parity-теста (diagnostic-protocol-parity.test.ts).
 */
export function diagnosticProtocolFromCycle(
  template: SRCycleTemplate | undefined,
  exerciseName: string,
): { pct: number; reps: number; sets: number; rir: number } {
  const fallback = { pct: 0.6, reps: 10, sets: 3, rir: 2 };
  if (!template) return fallback;
  const layouts = template.weeks && template.weeks.length > 0 ? template.weeks : [template.week1];
  const accSpecs: SRExerciseSpec[] = layouts.flatMap((days) =>
    days.flatMap((day) => day.exercises.filter((spec) => spec.load !== 'Тяжелая' && spec.sets && spec.sets.length > 0)),
  );
  if (accSpecs.length === 0) return fallback;
  const group = diagnosticGroupForExercise(exerciseName);
  const allowed = group ? (PL_WEAK_GROUP_ALLOWED_PATTERNS[group] ?? []) : [];
  // Паттерн spec резолвится ТЕМ ЖЕ способом, что в карточке (protocolFromCycle):
  // точное имя в ПЛ-группах каталога → movementPattern/derivePattern; иначе ''.
  const pool = (Object.keys(PL_WEAK_GROUP_ALLOWED_PATTERNS) as string[]).flatMap((g) => getExercisesByGroup(g));
  const pattern = (spec: SRExerciseSpec): string => {
    const ex = pool.find((e) => norm(e.name) === norm(spec.name));
    return ex ? catalogPattern(ex) : '';
  };
  const match = accSpecs.find((spec) => allowed.includes(pattern(spec)));
  const spec = match ?? accSpecs[0];
  const first = spec?.sets?.[0];
  if (!first) return fallback;
  return { pct: first.pct, reps: Math.max(2, first.reps), sets: Math.max(1, first.sets), rir: first.rir ?? 2 };
}

/** Параметры MRV-бюджета для диагностических ассистентов (паритет со слабыми группами). */
interface DiagnosticMrvParams {
  vrLevel: 'beginner' | 'intermediate' | 'advanced';
  combinedMrvMult: number;
  acwrVolMod: number;
  arVolMult: number;
}

/**
 * Инъекция диагностических упражнений карточки «Слабые мышцы → Слабые точки →
 * Мёртвые точки → Движение штанги» (diagnosticExerciseMap).
 *
 * Полный набор правил:
 *  - протокол из раскладки цикла (diagnosticProtocolFromCycle — parity с карточкой);
 *  - per-day dedup: упражнение не дублируется в ОДНОМ дне (повтор ассистента в
 *    разных днях — тяжёлый + памп — намеренная фича, как у слабых точек);
 *  - day cap ≤ 10 (паритет со слабыми группами);
 *  - MRV-бюджет группы (паритет со слабыми группами): суммарные сеты группы за
 *    неделю не превышают MRV мышцы × (PED/recovery × ACWR × авторегуляция);
 *    при превышении — skip с предупреждением в notes.
 */
function injectDiagnosticExercises(
  days: LMSPlanDay[],
  exerciseMap: Record<string, string[]> | undefined,
  dayMap: Record<string, number[]> | undefined,
  pmRow: Record<string, number>,
  fallbackPm: number,
  template?: SRCycleTemplate,
  mrvParams?: DiagnosticMrvParams,
  notes?: string[],
  weakSide?: 'left' | 'right' | null,
): void {
  if (!exerciseMap) return;

  const mainNameMap: Record<string, string> = {
    bench: 'Жим лёжа',
    squat: 'Присед',
    deadlift: 'Становая тяга',
    ohp: 'Жим стоя',
    row: 'Тяга',
    pulldown: 'Тяга',
    incline_press: 'Жим гантелей',
  };

  const autoDaysFor = (key: string): number[] => {
    const lift = key.split('|')[0];
    const mainName = mainNameMap[lift];
    if (!mainName) return [0];

    const ranked = days
      .map((day, index) => ({
        index,
        mainSets: day.exercises
          .filter((exercise) => {
            const exerciseName = norm(exercise.name);
            const targetName = norm(mainName);
            return (
              exerciseName === targetName || exerciseName.includes(targetName) || targetName.includes(exerciseName)
            );
          })
          .reduce((total, exercise) => total + exercise.workSets.reduce((sets, workSet) => sets + workSet.sets, 0), 0),
      }))
      .filter((day) => day.mainSets > 0);

    if (ranked.length === 0) return [0];
    const heavy = [...ranked].sort((a, b) => b.mainSets - a.mainSets)[0].index;
    const light = [...ranked].filter((day) => day.index !== heavy).sort((a, b) => a.mainSets - b.mainSets)[0]?.index;
    return light == null ? [heavy] : [heavy, light];
  };

  // MRV-бюджет группы (та же схема, что у слабых групп: сумма MRV мышц составной группы).
  const groupMrvBudget = (group: string): number | null => {
    if (!mrvParams) return null;
    return groupMrvBudgetFor(
      mrvParams.vrLevel,
      mrvParams.combinedMrvMult,
      mrvParams.acwrVolMod,
      mrvParams.arVolMult,
      group,
    );
  };
  const weeklyGroupSets = (group: string): number =>
    days.reduce(
      (sum, d) =>
        sum +
        d.exercises
          .filter((e) => plGroupOfMuscle(groupOfExercise(e.name, exEnGroup(e.group) || '')) === group)
          .reduce((s, e) => s + e.workSets.reduce((n, ws) => n + ws.sets, 0), 0),
      0,
    );

  for (const [key, names] of Object.entries(exerciseMap)) {
    if (!names?.length) continue;
    const configuredDays = dayMap?.[key];
    const selectedDays =
      Array.isArray(configuredDays) && configuredDays.length > 0
        ? configuredDays.map((day) => day - 1).filter((day) => day >= 0 && day < days.length)
        : autoDaysFor(key);
    const targetDays = selectedDays.length > 0 ? selectedDays : autoDaysFor(key);

    // Один выбранный ассистент повторяется в выбранных днях; несколько
    // распределяются по дням, чтобы не перегружать одну сессию.
    const placements =
      targetDays.length > names.length
        ? targetDays.map((dayIndex, index) => ({ dayIndex, name: names[index % names.length] }))
        : names.map((name, index) => ({ dayIndex: targetDays[index % targetDays.length], name }));

    for (const { dayIndex, name } of placements) {
      const day = days[dayIndex];
      if (!day) continue;
      // Per-day dedup: упражнение уже есть в этом дне (слабые точки/группы/другой ключ).
      // Повтор одного ассистента в РАЗНЫХ днях (тяжёлый + памп) — намеренная фича.
      if (day.exercises.some((ex) => norm(ex.name) === norm(name))) continue;
      // Day cap (паритет со слабыми группами): упражнений ≤ 10 на сессию.
      if (day.exercises.length >= 10) continue;
      // ПМ диагностического упражнения: точное имя → fuzzy (в т.ч. основной лифт)
      // → ПМ основного лифта, если упражнение из его же семьи → общий fallback.
      // Раньше «Жим узким хватом» получал 80 кг при жиме 140 только потому, что
      // имени не было в pmRow (аудит 2026-11, P2-4).
      const liftKey = key.split('|')[0] as 'squat' | 'bench' | 'deadlift';
      const mainName = mainNameMap[liftKey] ?? '';
      const pmFuzzy = pmForInjected(name, mainName, pmRow, 0);
      const mainPm = mainName ? (pmRow[mainName] ?? 0) : 0;
      const pm = pmFuzzy > 0 ? pmFuzzy : matchesFocusLift(name, liftKey) && mainPm > 0 ? mainPm : fallbackPm;
      const protocol = diagnosticProtocolFromCycle(template, name);
      const group = diagnosticGroupForExercise(name);
      // P2: слабая сторона получает +1 сет на унилатеральных (в пределах MRV).
      const uniBonus =
        weakSide && /гантел|одной рук|выпад|болгарск|одной ног|одна ног|single|unilateral|сплит/i.test(name) ? 1 : 0;
      const effSets = protocol.sets + uniBonus;
      // MRV-бюджет группы: не добавляем, если недельный объём группы выйдет за MRV.
      if (group) {
        const budget = groupMrvBudget(group);
        const addedSets = Math.max(1, effSets);
        if (budget != null && weeklyGroupSets(group) + addedSets > budget) {
          notes?.push(
            `⚠ Диагностика: ${name} не добавлен — объём группы ${group} ${weeklyGroupSets(group) + addedSets} сетов > MRV ${budget} (уровень ×${Math.max(1, mrvParams!.combinedMrvMult).toFixed(2)} PED/восст ×${mrvParams!.acwrVolMod} ACWR ×${mrvParams!.arVolMult} авторег).`,
          );
          continue;
        }
      }
      day.exercises.push({
        name: uniBonus ? `${name} (слабая: ${weakSide === 'left' ? 'левая' : 'правая'})` : name,
        group: group ?? 'accessory',
        coef: 0.3,
        mnosz: 1,
        load: 'Средняя',
        pm,
        rir: protocol.rir,
        workSets: [
          {
            pct: protocol.pct,
            reps: protocol.reps,
            sets: effSets,
            weight: workWeight(pm, protocol.pct),
            rir: protocol.rir,
          },
        ],
      });
      notes?.push(
        `🔥 Диагностика: ${name} → день ${dayIndex + 1} (${effSets}×${protocol.reps} @${Math.round(protocol.pct * 100)}% RIR ${protocol.rir}${uniBonus ? `, +1 слабой стороне` : ''}) · группа ${group ?? '—'}${group ? ` ≤ MRV ${groupMrvBudget(group) ?? '—'}` : ''}.`,
      );
    }
  }
}

/**
 * Инъекция упражнений калькулятора «Лимитирующие факторы движения»
 * (limiterExerciseMap/limiterProtocolMap/limiterDayMap).
 *
 * В отличие от диагностики (протокол из раскладки цикла) здесь протокол берётся
 * ИЗ ОПЦИИ (limiterProtocolMap[key]): скорость 8×2 @55%, дожимы 4×3 @80%, эксцентрика
 * 3×4 @65% темп 6-0-1-0, изометрия 4×1 удержание 3-5с — категорийная специфика.
 *
 * Правила (паритет с диагностикой):
 *  - per-day dedup (ассистент не дублируется в ОДНОМ дне; в разных днях — можно);
 *  - day cap ≤ 10 упражнений;
 *  - MRV-бюджет группы применяется ТОЛЬКО для категории «гипертрофия лимитирующих
 *    групп» (limiter_hypertrophy) — специальные методы (скорость/дожимы/эксцентрика/
 *    изометрия/хват/координация) имеют низкую системную усталость при своих %
 *    и не считаются в гипетрофийный бюджет (методика динамических усилий).
 *  - темп/удержания/особые условия — в notes (workSets несут сеты/повторы/%/RIR).
 */
function injectLimiterExercises(
  days: LMSPlanDay[],
  limiterMap: Record<string, string[]> | undefined,
  protocolMap: Record<string, { protocol: LimiterProtocol; category: string }> | undefined,
  dayMap: Record<string, number[]> | undefined,
  pmRow: Record<string, number>,
  fallbackPm: number,
  template?: SRCycleTemplate,
  mrvParams?: DiagnosticMrvParams,
  notes?: string[],
): void {
  if (!limiterMap) return;

  const mainNameMap: Record<string, string> = {
    bench: 'Жим лёжа',
    squat: 'Присед',
    deadlift: 'Становая тяга',
    ohp: 'Жим стоя',
    row: 'Тяга',
    pulldown: 'Тяга',
    incline_press: 'Жим гантелей',
    sumo: 'Становая тяга (сумо)',
    biceps: 'Подъём на бицепс',
  };

  const autoDaysFor = (key: string): number[] => {
    const lift = key.split('|')[0];
    const mainName = mainNameMap[lift];
    if (!mainName) return [0];
    const ranked = days
      .map((day, index) => ({
        index,
        mainSets: day.exercises
          .filter((exercise) => {
            const exerciseName = norm(exercise.name);
            const targetName = norm(mainName);
            return (
              exerciseName === targetName || exerciseName.includes(targetName) || targetName.includes(exerciseName)
            );
          })
          .reduce((total, exercise) => total + exercise.workSets.reduce((sets, workSet) => sets + workSet.sets, 0), 0),
      }))
      .filter((day) => day.mainSets > 0);
    if (ranked.length === 0) return [0];
    const heavy = [...ranked].sort((a, b) => b.mainSets - a.mainSets)[0].index;
    const light = [...ranked].filter((day) => day.index !== heavy).sort((a, b) => a.mainSets - b.mainSets)[0]?.index;
    return light == null ? [heavy] : [heavy, light];
  };

  const groupMrvBudget = (group: string): number | null => {
    if (!mrvParams) return null;
    return groupMrvBudgetFor(
      mrvParams.vrLevel,
      mrvParams.combinedMrvMult,
      mrvParams.acwrVolMod,
      mrvParams.arVolMult,
      group,
    );
  };
  const weeklyGroupSets = (group: string): number =>
    days.reduce(
      (sum, d) =>
        sum +
        d.exercises
          .filter((e) => plGroupOfMuscle(groupOfExercise(e.name, exEnGroup(e.group) || '')) === group)
          .reduce((s, e) => s + e.workSets.reduce((n, ws) => n + ws.sets, 0), 0),
      0,
    );

  // Группа лимитирующего упражнения — по ИМЕНИ (поле groups СРЦ-пула — коды движений,
  // а не мышцы: «Бицепс стоя» с кодами ЖМ/ЖИМ давал chest, «Присед» с ТГ — back).
  const limiterInjGroup = (name: string): string | null => {
    const n = norm(name);
    if (/пресс|скруч|планк|анти.?рот|ротац|(?:^|[^а-яё])кор(?:$|[^а-яё])|core/.test(n)) return 'core';
    if (/жим стоя|армейск|махи|дельт|плеч/.test(n)) return 'shoulders';
    if (/присед|выпад|жим ногами|разгибани.*ног|сгибани.*ног|икр|гудморнинг|good.?morning|бицепс бедра|бедра/.test(n))
      return 'legs';
    if (/жим узким|француз|трицепс|разгибан.*рук|разгибани.*блок|кист|запяст|wrist/.test(n)) return 'arms';
    if (/бицепс(?! бедра)|сгибан.*рук|молот|скотт|брахи|curl/.test(n)) return 'arms';
    if (/жим/.test(n)) return 'chest';
    if (/тяга|становая|гипер|наклон|шраги|подтяг|пул/.test(n)) return 'back';
    return null;
  };

  for (const [key, names] of Object.entries(limiterMap)) {
    if (!names?.length) continue;
    const spec = protocolMap?.[key];
    if (!spec) continue; // опция без протокола не впрыскивается (не было в UI)
    const { protocol, category } = spec;
    const countsTowardMrv = category === 'limiter_hypertrophy';
    const lift = key.split('|')[0];
    const mainName = mainNameMap[lift] || 'Жим';
    const configuredDays = dayMap?.[key];
    const selectedDays =
      Array.isArray(configuredDays) && configuredDays.length > 0
        ? configuredDays.map((day) => day - 1).filter((day) => day >= 0 && day < days.length)
        : autoDaysFor(key);
    const targetDays = selectedDays.length > 0 ? selectedDays : autoDaysFor(key);

    const placements =
      targetDays.length > names.length
        ? targetDays.map((dayIndex, index) => ({ dayIndex, name: names[index % names.length] }))
        : names.map((name, index) => ({ dayIndex: targetDays[index % targetDays.length], name }));

    for (const { dayIndex, name } of placements) {
      const day = days[dayIndex];
      if (!day) continue;
      // Метод-оверлей: упражнение уже в этом дне (напр. «Присед» для эксцентрики/ёмкости) —
      // отдельное не добавляется, но ПРОЗРАЧНО помечаем (метод применяется к движению).
      if (day.exercises.some((ex) => norm(ex.name) === norm(name))) {
        notes?.push(
          `💡 Лимит.фактор: «${name}» уже в плане (день ${dayIndex + 1}) — метод применяется к этому движению, отдельное упражнение не добавлено.`,
        );
        continue;
      }
      if (day.exercises.length >= 10) continue;
      const pm = pmForLimiterExercise(name, mainName, pmRow, fallbackPm);
      const group = limiterInjGroup(name) ?? diagnosticGroupForExercise(name);
      const sets = Math.max(1, protocol.sets);
      if (countsTowardMrv && group) {
        const budget = groupMrvBudget(group);
        if (budget != null && weeklyGroupSets(group) + sets > budget) {
          notes?.push(
            `⚠ Лимит.фактор: ${name} не добавлен — объём группы ${group} ${weeklyGroupSets(group) + sets} сетов > MRV ${budget} (гипертрофия лимитирующей группы).`,
          );
          continue;
        }
      }
      const reps = protocol.holdSec ? 1 : Math.max(1, protocol.reps);
      const load = (protocol.pct ?? 0) >= 0.8 ? 'Тяжелая' : 'Средняя';
      day.exercises.push({
        name,
        group: group ?? 'accessory',
        coef: 0.3,
        mnosz: 1,
        load,
        pm,
        rir: protocol.rir,
        workSets: [{ pct: protocol.pct, reps, sets, weight: workWeight(pm, protocol.pct), rir: protocol.rir }],
      });
      const extras = [
        protocol.tempo ? `темп ${protocol.tempo}` : '',
        protocol.rest ? `отдых ${protocol.rest}` : '',
        protocol.holdSec ? `удержание ${protocol.holdSec}с` : '',
        protocol.note ? `(${protocol.note})` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      notes?.push(
        `🔥 Лимит.фактор: ${name} → день ${dayIndex + 1} (${sets}×${reps} @${Math.round(protocol.pct * 100)}% RIR ${protocol.rir}${extras ? ' · ' + extras : ''}) · группа ${group ?? '—'}.`,
      );
    }
  }
}

/**
 * Гард % от ПМ в источниках (аудит P2, Sep 22 2026): 100%+ — это проходки
 * (15 наборов в 7 циклах, макс 129.25% в src2-sistemy-1i2). Их НЕЛЬЗЯ молча
 * клампить — это тестовые максимумы, ради которых цикл и написан; но и мусор
 * (pct > 1.3) не пропускаем. Один контракт на оба валидатора ниже.
 */
const MAX_SOURCE_SET_PCT = 1.3;

export function buildLMSPlan(input: LMSBuildInput): LMSBuildOutput {
  const { template, pmMap, fallbackPm = 80 } = input;
  if (!Number.isFinite(fallbackPm) || fallbackPm <= 0) throw new Error('buildLMSPlan: fallbackPm must be > 0');

  // Валидация шаблона
  if (!template.meta.weeks || template.meta.weeks <= 0)
    throw new Error('buildLMSPlan: template.meta.weeks must be > 0');
  if (!template.week1 || !Array.isArray(template.week1) || template.week1.length === 0)
    throw new Error('buildLMSPlan: template.week1 must be a non-empty array of days');
  if (typeof template.meta.correctionPct !== 'number' || isNaN(template.meta.correctionPct))
    throw new Error('buildLMSPlan: template.meta.correctionPct must be a number');
  for (const day of template.week1) {
    if (!day || !Array.isArray(day.exercises)) throw new Error('buildLMSPlan: week1 contains an invalid day');
    for (const ex of day.exercises) {
      if (!ex || typeof ex.name !== 'string' || !ex.name.trim())
        throw new Error('buildLMSPlan: exercise name must be non-empty');
      if (!ex.sets || !Array.isArray(ex.sets))
        throw new Error(`buildLMSPlan: exercise "${ex.name}" has missing or invalid sets`);
      for (const s of ex.sets) {
        if (typeof s.pct !== 'number' || s.pct <= 0 || s.pct > MAX_SOURCE_SET_PCT)
          throw new Error(
            `buildLMSPlan: exercise "${ex.name}" has invalid pct (${s.pct}), expected 0..${MAX_SOURCE_SET_PCT}`,
          );
        if (typeof s.sets !== 'number' || s.sets <= 0)
          throw new Error(`buildLMSPlan: exercise "${ex.name}" has invalid sets count (${s.sets})`);
        if (typeof s.reps !== 'number' || s.reps <= 0)
          throw new Error(`buildLMSPlan: exercise "${ex.name}" has invalid reps (${s.reps})`);
      }
    }
  }
  if (template.weeks && !Array.isArray(template.weeks))
    throw new Error('buildLMSPlan: template.weeks must be an array if provided');
  if (template.weeks) {
    for (let wi = 0; wi < template.weeks.length; wi++) {
      const w = template.weeks[wi];
      if (!Array.isArray(w) || w.length === 0)
        throw new Error(`buildLMSPlan: template.weeks[${wi}] must be a non-empty array of days`);
      for (const day of w) {
        if (!day || !Array.isArray(day.exercises))
          throw new Error(`buildLMSPlan: template.weeks[${wi}] contains an invalid day`);
        for (const ex of day.exercises) {
          if (!ex || typeof ex.name !== 'string' || !ex.name.trim())
            throw new Error(`buildLMSPlan: explicit week ${wi + 1} exercise name must be non-empty`);
          if (!ex.sets || !Array.isArray(ex.sets))
            throw new Error(`buildLMSPlan: explicit week ${wi + 1} exercise "${ex.name}" has invalid sets`);
          for (const s of ex.sets) {
            if (typeof s.pct !== 'number' || !Number.isFinite(s.pct) || s.pct <= 0 || s.pct > MAX_SOURCE_SET_PCT)
              throw new Error(`buildLMSPlan: explicit week ${wi + 1} exercise "${ex.name}" has invalid pct (${s.pct})`);
            if (typeof s.sets !== 'number' || !Number.isFinite(s.sets) || s.sets <= 0)
              throw new Error(
                `buildLMSPlan: explicit week ${wi + 1} exercise "${ex.name}" has invalid sets count (${s.sets})`,
              );
            if (typeof s.reps !== 'number' || !Number.isFinite(s.reps) || s.reps <= 0)
              throw new Error(
                `buildLMSPlan: explicit week ${wi + 1} exercise "${ex.name}" has invalid reps (${s.reps})`,
              );
          }
        }
      }
    }
  }

  const mode = input.mode ?? 'natural';
  const faithful = input.faithful === true;
  if (input.weeksOverride != null && (!Number.isFinite(input.weeksOverride) || input.weeksOverride < 1)) {
    throw new Error('buildLMSPlan: weeksOverride must be a finite number >= 1');
  }
  if (input.weeklyPercent != null && (!Number.isFinite(input.weeklyPercent) || input.weeklyPercent <= -1)) {
    throw new Error('buildLMSPlan: weeklyPercent must be finite and greater than -100%');
  }
  if (template.meta.correctionPct <= -1) throw new Error('buildLMSPlan: correctionPct must be greater than -100%');
  if (input.currentReadiness != null && !Number.isFinite(input.currentReadiness)) {
    throw new Error('buildLMSPlan: currentReadiness must be finite');
  }
  const exercises = extractExercises(template);

  // Faithful multi-week: если задана явная раскладка ВСЕХ недель — используем её
  // дословно, БЕЗ авто-прогрессии (pct каждой недели уже отражает реальную нагрузку).
  const hasExplicitWeeks =
    !!(template.weeks && template.weeks.length) && (faithful || template.meta.sourceWeeks !== true);
  const origWeeks = originalCycleWeeks(template);
  const requestedWeeks = input.weeksOverride != null ? Math.max(1, Math.round(input.weeksOverride)) : origWeeks;
  if (
    input.requireSourceChangeConsent &&
    input.weeksOverride != null &&
    requestedWeeks !== origWeeks &&
    input.sourceChangeConsent !== true
  ) {
    throw new Error(
      `Нужно согласие на изменение длины исходного цикла «${template.meta.title}» (${origWeeks}→${requestedWeeks} нед). Оригинал не изменён.`,
    );
  }
  const totalWeeks = hasExplicitWeeks
    ? input.sourceChangeConsent === true && input.weeksOverride != null
      ? requestedWeeks
      : template.weeks!.length
    : requestedWeeks;

  const pm0Map: Record<string, number> = {};
  for (const name of exercises) {
    const pm = pmFor(name, pmMap, fallbackPm);
    if (!Number.isFinite(pm) || pm <= 0) throw new Error(`buildLMSPlan: PM for exercise "${name}" must be > 0`);
    pm0Map[name] = pm;
  }

  // прогрессия PM для каждого упражнения
  const rationalePm0 =
    Object.values(pm0Map).reduce((sum, pm) => sum + pm, 0) / Math.max(1, Object.values(pm0Map).length);
  const progInput: PMProgressionInput = {
    pm0: rationalePm0,
    weeks: totalWeeks,
    mode,
    weeklyPercent: input.weeklyPercent,
    courseIntensity: input.courseIntensity,
  };
  const rationale =
    hasExplicitWeeks && input.progressionEnabled === false
      ? 'Программа задана дословно по источнику (явная раскладка всех недель, без авто-прогрессии PM).'
      : progressionRationale(progInput);
  const weakNotes: string[] = [];

  const goalKey = rirGoalKey(template.meta.period);
  const levelKey = rirLevelKey(template.meta.level);
  const vrLevel = vrLevelKey(template.meta.level);
  // Уровень спортсмена в темпе прогрессии ПМ (натурал/custom): k ≥ levelK (Rhea 2003).
  const levelPmNote =
    !hasExplicitWeeks && (mode === 'natural' || mode === 'custom') && levelPmFloor(vrLevel) != null
      ? ` 🎓 Уровень ${vrLevel}: темп ПМ ≥ +${(levelPmFloor(vrLevel)! * 100).toFixed(1)}%/нед.`
      : '';
  // PED-адаптация: dose-aware через adaptForPEDs (если переданы PEDs), иначе fallback на хардкод.
  let pedMrvMult = 1;
  let pedRecMult = 1;
  if (input.peds && input.peds.length > 0) {
    const allLandmarks = getAllVolumeLandmarks(vrLevel);
    const baseMrv = Object.fromEntries(Object.entries(allLandmarks).map(([m, v]) => [m, v.mrv]));
    const pedAdapt = adaptForPEDs(input.peds, baseMrv, input.pedDoses, input.courseIntensity);
    pedMrvMult = pedAdapt.combinedMrvMultiplier || 1;
    pedRecMult = pedAdapt.combinedRecoveryMultiplier || 1;
  } else if (input.mode === 'on_course') {
    pedMrvMult = input.courseIntensity === 'heavy' ? 1.35 : input.courseIntensity === 'moderate' ? 1.25 : 1.15;
  }

  // Recovery multiplier из композиции тела + recovery-метрик (Helms 2022, Plews 2022, Watson 2022).
  // Модулирует MRV soft-cap (pedMrvMult × recoveryMult) — выше восстановление → больше объём.
  // HRV — ТОЛЬКО от личной базы (P0-Б, hrv-baseline.engine): абсолютный порог >70/<50 мс
  // запрещён шапкой того модуля (Plews 2013 PMID 23535808; Buchheit 2014 PMID 24282094).
  // Явные hrvBaseline/hrvBaselineZ приоритетнее; иначе база берётся из `he_hrv_log`.
  const hrvSig: HrvRecoverySignal =
    input.hrvBaseline != null || input.hrvBaselineZ != null
      ? { hrvMs: input.hrvMs, hrvBaseline: input.hrvBaseline, hrvBaselineZ: input.hrvBaselineZ }
      : hrvSignalFromStore(input.hrvMs);
  const hrvVerdict = hrvRecoveryMult(hrvSig);
  const recoveryMult = Math.max(
    0.6,
    Math.min(
      1.5,
      (() => {
        let r = 1.0;
        if (input.bodyFat != null) r *= input.bodyFat > 25 ? 0.9 : input.bodyFat > 20 ? 0.95 : 1.0;
        if (input.leanMass != null)
          r *= input.leanMass >= 90 ? 1.15 : input.leanMass >= 75 ? 1.05 : input.leanMass >= 60 ? 1.0 : 0.9;
        r *= hrvVerdict.mult;
        if (input.sleepHours != null) r *= input.sleepHours >= 7 ? 1.05 : input.sleepHours >= 6 ? 1.0 : 0.85;
        if (input.stressLevel != null) r *= input.stressLevel < 3 ? 1.05 : input.stressLevel < 6 ? 1.0 : 0.85;
        return r;
      })(),
    ),
  );
  // Питание (Helms 2022): профицит калорий и белок → MRV soft-cap (паритет с ББ-авто).
  const nutritionMult = Math.max(
    0.6,
    Math.min(
      1.5,
      (() => {
        let n = 1;
        const cal = input.nutrition?.calorieSurplus;
        const pro = input.nutrition?.proteinPerKg;
        if (cal != null) n *= cal > 300 ? 1.1 : cal > 100 ? 1.05 : cal < -200 ? 0.8 : 1.0;
        if (pro != null) n *= pro >= 2.0 ? 1.1 : pro >= 1.6 ? 1.05 : pro < 1.0 ? 0.85 : 1.0;
        return n;
      })(),
    ),
  );
  const nutritionNote =
    nutritionMult !== 1
      ? ` 🥗 Питание: MRV ${nutritionMult > 1 ? '+' : ''}${Math.round((nutritionMult - 1) * 100)}% (калории ${input.nutrition?.calorieSurplus ?? 0} ккал, белок ${input.nutrition?.proteinPerKg ?? 0} г/кг; Helms 2022).`
      : '';
  // Итоговый MRV-множитель: PED × recovery × питание (комбинированный soft-cap)
  const combinedMrvMult = pedMrvMult * recoveryMult * nutritionMult;

  // ACWR-зона: контекстный индикатор (не самостоятельный предиктор — см. ACWR_ADVISORY_NOTE).
  // Меняет объём/RIR только при подтверждении другим маркером восстановления;
  // без подтверждения зона остаётся видимой в rationale, но план не трогает.
  const acwrZone = input.acwr?.zone;
  const acwrCorroborated = acwrCorroboratedByRecovery(input);
  let acwrVolMod = 1,
    acwrRirShift = 0,
    acwrDeload = false;
  if (acwrZone && acwrCorroborated) {
    if (acwrZone === 'dangerous') {
      acwrVolMod = 0.65;
      acwrRirShift = 2;
      acwrDeload = true;
    } else if (acwrZone === 'caution') {
      acwrVolMod = 0.85;
      acwrRirShift = 1;
    } else if (acwrZone === 'undertrained') {
      acwrVolMod = 1.1;
    } // Растренированность: стимул +10% объёма без RIR-shift (восстановление через объём, не интенсивность).
  }

  // Авторегуляция: если передана — применяется к весам (topSetPctMultiplier) и объёму/RIR.
  const ar = input.autoReg;
  const arTopMult = ar?.topSetPctMultiplier ?? 1;
  // The deload flag is authoritative even when a caller did not precompute a
  // reduced volume multiplier. Do not double-cut an already smaller value.
  const arVolMult = Math.min(ar?.volumeMultiplier ?? 1, ar?.deload ? 0.6 : 1);
  const arRirShift = ar?.rirShift ?? 0;

  // Авторегуляция ПРОГРЕССИИ ПМ (только ПМ). pmK — недельный % роста ПМ (loop-invariant).
  const pmAuto = input.pmAutoReg;
  let pmK: number;
  if (pmAuto?.mode === 'auto') {
    // АВТО: % по авторасчётам (PED/курс/уров), а не из фикс. correctionPct цикла.
    pmK = autoWeeklyPercent({
      mode,
      courseIntensity: input.courseIntensity,
      level: vrLevel,
      weeklyPercent: input.weeklyPercent,
    });
  } else {
    // off / diary: фикс. % из цикла (с levelK-флором для натурала).
    const rawK =
      input.weeklyPercent != null
        ? input.weeklyPercent
        : mode === 'on_course'
          ? input.courseIntensity === 'mild'
            ? 0.015
            : input.courseIntensity === 'heavy'
              ? 0.025
              : 0.02
          : mode === 'pct'
            ? -0.005
            : template.meta.correctionPct;
    const levelK = mode === 'natural' || mode === 'custom' ? levelPmFloor(vrLevel) : null;
    pmK = levelK != null && rawK < levelK ? levelK : rawK;
  }
  const pmAutoNote =
    pmAuto?.mode === 'auto'
      ? ` ⚡ Авторегуляция ПМ: темп ${(pmK * 100).toFixed(1)}%/нед рассчитан автоматически (PED/курс/уровень).`
      : pmAuto?.mode === 'diary'
        ? ` 📒 Авторегуляция ПМ: по дневнику (e1RM vs плановый ПМ, множитель ×1.05/×1/×0.95).`
        : '';

  const weeks: LMSPlanWeek[] = [];
  const deloadNotes: string[] = [];
  const sourceLayouts =
    template.weeks && template.weeks.length > 0
      ? Array.from({ length: totalWeeks }, (_, idx) => template.weeks![idx % template.weeks!.length])
      : Array.from({ length: totalWeeks }, () => template.week1);
  const sourceSnapshots = summarizeSourceCycleWeeks(
    sourceLayouts,
    template.meta.period,
    template.meta.sourcePhases,
    template.meta.sourcePhaseSource ?? 'original',
  );
  for (let w = 0; w < totalWeeks; w++) {
    const weekNumber = w + 1;
    const phase: MesocyclePhase = mesocyclePhaseForWeek(weekNumber, totalWeeks);
    const rirBase = RIR_MATRIX[goalKey]?.[levelKey]?.[phase] ?? MesoPhaseConfigs[phase].rirBase;
    // Для auto-прогрессирующих циклов применяем объёмную модуляцию фазы (реальный пик/разгрузка).
    // Для faithful (явная раскладка всех недель) уважаем источник — модуляции нет.
    const phaseVolMod = faithful || hasExplicitWeeks ? 1.0 : MesoPhaseConfigs[phase].volumeMod;
    // Ф1.2: делод-недели из meta.deloadWeeks — билдер раньше полностью их
    // игнорировал (делод доходил только через ACWR/autoReg). 17 циклов
    // объявляют делоды, но планы собирались без единой разгрузки.
    const metaDeload = !!((template.meta as any).deloadWeeks as number[] | undefined)?.includes(weekNumber);
    if (metaDeload)
      deloadNotes.push(
        `🔋 Делод нед ${weekNumber} (meta): объём ×0.5, RIR+2${faithful ? ' — faithful: только метка' : ''}.`,
      );

    const allowMod = input.allowCycleModification === true;
    // Consent-guard: дословное сохранение исходных weeks[] (без прогрессии ПМ) — только когда
    // вызывающий явно требует согласие на изменение авторского цикла. Прямой вызов движка
    // (без requireSourceChangeConsent) сохраняет прежнее поведение: ПМ прогрессирует по умолчанию.
    const explicitKeepVerbatim =
      input.requireSourceChangeConsent === true &&
      hasExplicitWeeks &&
      !allowMod &&
      pmAuto?.mode !== 'auto' &&
      pmAuto?.mode !== 'diary';
    const pmRow: Record<string, number> = {};
    for (const name of exercises) {
      if (input.progressionEnabled === false || explicitKeepVerbatim) {
        pmRow[name] = pm0Map[name];
      } else {
        // Уровень спортсмена влияет на темп прогрессии ПМ для натурала:
        // k = max(коррекция цикла, levelK) — новичок растёт быстрее (Rhea 2003).
        // На курсе — курсовая кривая, на ПКТ — нисходящая (levelK не применяется).
        // k уже рассчитан выше (pmK): off/diary — фикс. % цикла, auto — по авторасчётам.
        const progInput: PMProgressionInput = {
          pm0: pm0Map[name],
          weeks: totalWeeks,
          mode,
          weeklyPercent: pmK,
          courseIntensity: input.courseIntensity,
        };
        let progressedPm = pmForWeek(progInput, weekNumber);
        // ДНЕВНИК: множитель ПМ по e1RM из дневника (обгон → ×1.05, отставание → ×0.95).
        if (pmAuto?.mode === 'diary') {
          const mult = pmAuto.diaryMultiplier?.[name] ?? 1;
          progressedPm = progressedPm * mult;
        }
        pmRow[name] = progressedPm * (faithful ? 1 : arTopMult);
      }
    }
    const weekLayout: SRDaySpec[] = hasExplicitWeeks ? template.weeks![w % template.weeks!.length] : template.week1;
    const days: LMSPlanDay[] = weekLayout.map((day: SRDaySpec, dayIdx: number) => {
      const dayTag = dayLoadTag(day.exercises as { load?: string }[]);
      // DUP: варьирование зон по дням недели (мягкий DUP поверх шаблона цикла)
      const dupWtMult = input.periodization === 'dup' && !faithful ? ([1.0, 0.97, 0.94][dayIdx % 3] ?? 1) : 1;
      const dupRirShift = input.periodization === 'dup' && !faithful ? dayIdx % 3 : 0;

      // S-MRV: Бюджет утомления на сессию
      let dayFatigueBudget = fatigueBudget(input.currentReadiness);

      const planEx: LMSPlanExercise[] = day.exercises.map((spec: SRExerciseSpec) => {
        const pm = pmRow[spec.name];
        const isMain = spec.load === 'Тяжелая';
        const workSets: LMSWorkSet[] = spec.sets.map((s) => {
          let sets = s.sets;

          // Коррекция объёма по VolumeGoal + фазе мезоцикла (только для аксессуаров)
          if (!faithful && !isMain) {
            const vMult = input.volumeGoal === 'mev' ? 0.8 : input.volumeGoal === 'mrv' ? 1.2 : 1.0;
            const focusMult = matchesFocusLift(spec.name, input.focusLift) ? 1.2 : 1.0;
            const weakEn = exEnGroup(spec.group);
            const weakMult = input.weakPoints && weakEn && input.weakPoints.includes(weakEn) ? 1.2 : 1.0;
            const pedMult = Math.min(1.5, pedMrvMult);
            const totalMult = Math.min(1.5, vMult * phaseVolMod * focusMult * weakMult * pedMult);
            sets = Math.round(sets * totalMult);
          }

          // S-MRV floor: аксессуары не ниже 2 подходов (только для non-faithful — preserve source sets)
          if (!faithful) sets = Math.max(isMain ? 1 : 2, sets);

          // ACWR / авторегуляция / meta-делод: в режиме requireSourceChangeConsent без согласия
          // не трогаем исходные подходы цикла.
          const allowSourceMut = !input.requireSourceChangeConsent || input.allowCycleModification === true || input.sourceChangeConsent === true;
          if (allowSourceMut) {
            sets = Math.round(sets * acwrVolMod);
            if (!faithful) sets = Math.max(isMain ? 1 : 2, sets);
            sets = Math.round(sets * arVolMult);
            if (!faithful) sets = Math.max(isMain ? 1 : 2, sets);
            if (metaDeload && !faithful) sets = Math.max(1, Math.round(sets * 0.5));
          }

          // Расчётный вес с авторегуляцией (topSetPctMultiplier).
          // P3: в режиме !faithful `pmRow[name]` уже умножен на arTopMult выше —
          // второй раз не умножаем, иначе m=0.9 даёт −19 % вместо −10 %.
          const baseWeight = workWeight(pm, s.pct);
          const effTopMult = allowSourceMut ? (faithful ? arTopMult : 1) : 1;
          const adjWeight = Math.round(baseWeight * effTopMult * dupWtMult * 10) / 10;

          // RIR с ACWR + авторегуляцией + DUP
          const baseRir = faithful ? (s.rir ?? rirBase) : rirBase;
          const adjRir = Math.max(
            0,
            Math.min(
              6,
              baseRir + (allowSourceMut ? acwrRirShift + arRirShift : 0) + dupRirShift + (metaDeload && !faithful && allowSourceMut ? 2 : 0),
            ),
          );

          return {
            pct: s.pct,
            reps: s.reps,
            sets: Math.max(1, sets),
            weight: adjWeight,
            rir: adjRir,
          };
        });

        // Проверка S-MRV: срезаем аксессуары, чтобы влезть в бюджет утомления
        let totalWorkSets = workSets.reduce((sum, ws) => sum + ws.sets, 0);
        const aliasId = resolveCatalogId(spec.name);
        const fatigueCost =
          (aliasId
            ? EXERCISE_CATALOG.find((e) => e.id === aliasId)
            : EXERCISE_CATALOG.find((e) => e.name === spec.name)
          )?.fatigueCost ?? 5;
        const exCost = fatigueCost * totalWorkSets;
        if (!faithful && dayFatigueBudget < exCost && !isMain) {
          const fit = Math.max(2, Math.floor(Math.max(0, dayFatigueBudget) / fatigueCost));
          workSets.forEach((ws) => {
            ws.sets = Math.min(ws.sets, fit);
          });
          totalWorkSets = workSets.reduce((sum, ws) => sum + ws.sets, 0);
        }
        dayFatigueBudget -= fatigueCost * totalWorkSets;

        return {
          name: spec.name,
          group: spec.group,
          coef: spec.coef,
          mnosz: spec.mnosz,
          load: cleanLoad(spec.load, dayTag),
          pm,
          rir: workSets[0]?.rir ?? rirBase,
          workSets,
        };
      });

      const metricsEx: SRExercise[] = planEx.map((pe) => ({
        name: pe.name,
        group: pe.group,
        coef: pe.coef,
        mnosz: pe.mnosz,
        pm: pe.pm,
        sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
      }));
      return { exercises: planEx, metrics: calcSessionMetrics(metricsEx) };
    });
    // Инъекции выполняются по согласию (если включён requireSourceChangeConsent),
    // либо при прямом вызове движка. Инъецированные аксессуары уважают ACWR/делод.
    const allowInjections = !input.requireSourceChangeConsent || input.allowCycleModification === true;
    const preInjectCounts = days.map((d) => d.exercises.length);
    if (allowInjections && input.plWeakPoints && input.plWeakPoints.length) {
      injectPLWeakPoints(
        days,
        input.plWeakPoints,
        pmRow,
        rirBase,
        phaseVolMod,
        vrLevel,
        combinedMrvMult,
        input.plWeakPointDayMap,
        input.plWeakPointExerciseMap,
        input.orthopedicBlockedPatterns ?? [],
        input.fallbackPm ?? 80,
      );
    }
    if (allowInjections) {
      injectDiagnosticExercises(
        days,
        input.diagnosticExerciseMap,
        input.diagnosticDayMap,
        pmRow,
        input.fallbackPm ?? 80,
        template,
        { vrLevel, combinedMrvMult, acwrVolMod, arVolMult },
        weakNotes,
        input.diagnosticWeakSide ?? null,
      );
      injectLimiterExercises(
        days,
        input.limiterExerciseMap,
        input.limiterProtocolMap,
        input.limiterDayMap,
        pmRow,
        input.fallbackPm ?? 80,
        template,
        { vrLevel, combinedMrvMult, acwrVolMod, arVolMult },
        weakNotes,
      );
    }

    // Инъекция accessory-упражнений для слабых групп мышц — авто-распределение по 1-2 дням.
    // PL-логика:
    //  - число дней остаётся 1×/2× по размеру группы и weakGroupDayMap;
    //  - каждый добавленный ассистент получает set-блоки конкретного аксессуара
    //    выбранного дня/недели цикла, а не универсальную BB-схему;
    //  - основные паттерны цикла (жим/присед/становая и primary-варианты) исключены;
    //  - пользовательский override: weakGroupDayMap[muscle] = [dayIdx,...] — 1-based.
    if (allowInjections && input.weakPoints && input.weakPoints.length) {
      const SMALL_GROUPS_2X = new Set([
        'biceps',
        'triceps',
        'forearms',
        'calves',
        'abs',
        'delt_rear',
        'delt_mid',
        'arms',
      ]);
      const userDayMap = input.weakGroupDayMap;
      const allWeekNames = new Set(days.flatMap((d) => d.exercises.map((e) => norm(e.name))));
      const allWeekSubstitutionGroups = new Set(
        days.flatMap((d) =>
          d.exercises
            .map((e) => findCatalogExerciseByLabel(e.name)?.substitutionGroup)
            .filter((group): group is string => Boolean(group)),
        ),
      );
      const fallbackPm = input.fallbackPm ?? 80;

      for (const wg of input.weakPoints) {
        const selectedExercises = input.weakGroupExerciseMap?.[wg];
        // Оборудование профиля: если задано — разрешаем только доступные снаряды.
        const equipmentSet =
          input.equipment && input.equipment.length > 0 ? new Set(input.equipment.map((eq) => eq.toLowerCase())) : null;
        const candidates = getPLWeakGroupExerciseCandidates(template, wg)
          .filter((ex) => !selectedExercises || selectedExercises.length === 0 || selectedExercises.includes(ex.name))
          .filter((ex) => !input.orthopedicBlockedPatterns?.includes(ex.movementPattern || derivePattern(ex)))
          .filter((ex: Exercise) => !allWeekNames.has(norm(ex.name)))
          .filter((ex: Exercise) => !ex.substitutionGroup || !allWeekSubstitutionGroups.has(ex.substitutionGroup))
          .filter((ex: Exercise) => isBuilderEquipmentAllowed(String(ex.equipment || ''), equipmentSet));
        if (candidates.length === 0) continue;

        // Тренерский MRV-бюджет слабой группы: суммарные сеты группы за неделю
        // не должны превышать MRV мышцы, скорректированный PED/recovery и
        // ACWR/авторегуляцией. Пользовательский ручной выбор не ограничивается.
        const weakMrv = groupMrvBudgetFor(vrLevel, combinedMrvMult, acwrVolMod, arVolMult, wg);
        const weakSetsThisWeek = (): number =>
          days.reduce(
            (sum, d) =>
              sum +
              d.exercises
                .filter((e) => plGroupOfMuscle(groupOfExercise(e.name, exEnGroup(e.group) || '')) === wg)
                .reduce((s, e) => s + e.workSets.reduce((n, ws) => n + ws.sets, 0), 0),
            0,
          );
        const noMrvCap = Boolean(selectedExercises && selectedExercises.length > 0);

        // Определить число дней для добивки
        const isSmall = SMALL_GROUPS_2X.has(wg);
        let targetDayCount = isSmall ? 2 : 1;
        // Пользовательский override выбора дней
        let targetDays: number[] = [];
        if (userDayMap && userDayMap[wg]) {
          targetDays = userDayMap[wg].slice(0, days.length).filter((d) => d >= 1 && d <= days.length);
          targetDayCount = targetDays.length;
        }
        if (targetDays.length === 0) {
          // Авто-распределение: найти дни с минимальным объёмом целевой мышцы (для spread)
          const dayStats: { idx: number; cnt: number; isLegsDay: boolean; isUpperDay: boolean }[] = [];
          for (let di = 0; di < days.length; di++) {
            const cnt = days[di].exercises
              .filter((e) => groupOfExercise(e.name, exEnGroup(e.group) || '') === wg)
              .reduce((a, e) => a + e.workSets.reduce((x, ws) => x + ws.sets, 0), 0);
            const dayMuscleGroups = new Set(days[di].exercises.map((e) => exEnGroup(e.group) || ''));
            const isLegsDay =
              dayMuscleGroups.has('quads') || dayMuscleGroups.has('hamstrings') || dayMuscleGroups.has('glutes');
            const isUpperDay =
              dayMuscleGroups.has('chest') || dayMuscleGroups.has('back') || dayMuscleGroups.has('shoulders');
            dayStats.push({ idx: di, cnt, isLegsDay, isUpperDay });
          }
          // Сортировать по возрастанию объёма мышцы (min volume = best для spread)
          // Затем для ног → предпочесть не-ноги день; для upper → предпочесть upper.
          // Используем единую сортировку с несколькими критериями, чтобы сохранить volume-order.
          const isWpLegs = ['quads', 'hamstrings', 'glutes', 'calves'].includes(wg);
          const isWpUpper = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms'].includes(wg);
          dayStats.sort((a, b) => {
            // Primary: объём целевой мышцы (меньше = лучше для spread)
            if (a.cnt !== b.cnt) return a.cnt - b.cnt;
            // Secondary: предпочтение типа дня (для spread между днями с равным объёмом)
            if (isWpLegs) {
              // Ноги-weak → предпочесть не-ноги день (чтобы не перегружать ноги)
              if (a.isLegsDay !== b.isLegsDay) return a.isLegsDay ? 1 : -1;
            } else if (isWpUpper) {
              // Upper-weak → предпочесть upper день
              if (a.isUpperDay !== b.isUpperDay) return a.isUpperDay ? -1 : 1;
            }
            return 0;
          });
          // Взять top targetDayCount дней — обновляем после каждой группы чтобы spread
          targetDays = dayStats.slice(0, targetDayCount).map((s) => s.idx + 1);
        }

        // ПРОТОКОЛ СЛАБОЙ ГРУППЫ — ИЗ РАСКЛАДКИ ЦИКЛА (не выдуманный):
        // берём ВСЕ set-блоки реального аксессуара этого дня недели цикла.
        // Так сохраняются волны %ПМ, повторов и подходов конкретной недели.
        // RIR берётся из самого set-блока, если источник его задаёт, иначе из RIR_MATRIX.
        const accSpecsOfDay = (dayIdx: number): SRExerciseSpec[] => {
          const day = weekLayout[dayIdx];
          if (!day) return [];
          return day.exercises.filter((s: SRExerciseSpec) => s.load !== 'Тяжелая' && s.sets && s.sets.length > 0);
        };
        const dayProtocol = (dayIdx: number, wg: string): { sets: SRSetSpec[]; load: string } => {
          const daySpecs = accSpecsOfDay(dayIdx);
          const weekSpecs = weekLayout
            .flatMap((d: SRDaySpec) => d.exercises)
            .filter((s: SRExerciseSpec) => s.load !== 'Тяжелая' && s.sets && s.sets.length > 0);
          // Сначала берём аксессуар на ту же мышечную группу, затем самый лёгкий
          // неосновной протокол недели. Если в выбранном дне нет такой группы,
          // ищем её аксессуар в другой тренировке этого же микроцикла, а не
          // подменяем его случайным жимом/основным движением.
          const sourceGroup = (s: SRExerciseSpec): string => groupOfExercise(s.name, exEnGroup(s.group) || '');
          const sameDay = daySpecs.filter((s) => sourceGroup(s) === wg);
          const sameWeek = weekSpecs.filter((s) => sourceGroup(s) === wg);
          const pool =
            sameDay.length > 0 ? sameDay : sameWeek.length > 0 ? sameWeek : daySpecs.length > 0 ? daySpecs : weekSpecs;
          const rankedPool = [...pool].sort((a, b) => {
            const aGroup = sourceGroup(a) === wg ? 0 : 1;
            const bGroup = sourceGroup(b) === wg ? 0 : 1;
            if (aGroup !== bGroup) return aGroup - bGroup;
            const aLight = a.load === 'Легкая' ? 0 : 1;
            const bLight = b.load === 'Легкая' ? 0 : 1;
            if (aLight !== bLight) return aLight - bLight;
            return (a.coef || 0) - (b.coef || 0);
          });
          const spec = rankedPool[0] as SRExerciseSpec | undefined;
          const sets = spec?.sets?.length ? spec.sets.map((s) => ({ ...s })) : [{ pct: 0.6, reps: 8, sets: 3 }];
          return {
            sets,
            load: spec?.load === 'Легкая' ? 'Легкая' : 'Средняя',
          };
        };

        // Для каждого выбранного дня — добавить accessory упражнение с протоколом ЭТОГО дня цикла.
        for (let ti = 0; ti < targetDays.length; ti++) {
          const dayIdx = targetDays[ti] - 1;
          if (dayIdx < 0 || dayIdx >= days.length) continue;
          const targetDay = days[dayIdx];
          const proto = dayProtocol(dayIdx, wg);
          // Кандидаты уже отфильтрованы и отсортированы общим PL-пулом.
          const poolFiltered = candidates.filter(
            (ex) =>
              !allWeekNames.has(norm(ex.name)) &&
              (!ex.substitutionGroup || !allWeekSubstitutionGroups.has(ex.substitutionGroup)) &&
              !targetDay.exercises.some((e) => norm(e.name) === norm(ex.name)),
          );
          if (poolFiltered.length === 0) continue;
          const pick = poolFiltered[0] as Exercise;

          // RIR: источник цикла имеет приоритет; если RIR не задан — база фазы
          // с запасом для аксессуара (легкий протокол +2, средний +1).
          const wPm = pmFor(pick.name, pmRow, fallbackPm);
          const workSets = proto.sets.map((set) => {
            const setRir = Number.isFinite(set.rir)
              ? Math.max(0, set.rir as number)
              : Math.max(0, rirBase + (proto.load === 'Легкая' ? 2 : 1));
            return {
              pct: set.pct,
              reps: Math.max(1, set.reps),
              sets: Math.max(1, set.sets),
              weight: workWeight(wPm, set.pct),
              rir: setRir,
            };
          });
          const rir = workSets[0]?.rir ?? Math.max(0, rirBase + 1);
          // User explicitly selected these weak groups — always add, no MRV cap.
          // Day cap: упражнений ≤ 10 (raised from 8 to allow user-selected additions)
          if (targetDay.exercises.length >= 10) continue;

          // Тренерский MRV-бюджет слабой группы: суммарные сеты группы за неделю
          // (уровень атлета × PED/recovery × ACWR/авторегуляция) не должны превышать
          // скорректированный MRV мышцы. Ручной выбор пользователя — вне бюджета.
          const addedSets = workSets.reduce((sum, ws) => sum + ws.sets, 0);
          if (!noMrvCap && weakMrv != null && weakSetsThisWeek() + addedSets > weakMrv) {
            weakNotes.push(
              `⚠ Слабая группа ${wg} (${vrLevel}): ${pick.name} не добавлен — объём ${weakSetsThisWeek() + addedSets} сетов > MRV ${weakMrv} (уровень ×${Math.max(1, combinedMrvMult).toFixed(2)} PED/восст ×${acwrVolMod} ACWR ×${arVolMult} авторег).`,
            );
            continue;
          }

          // P2: coef by catalog type — compound ~0.7, isolation ~0.3, fallback 0.5
          const accCoef = pick?.type === 'compound' ? 0.7 : pick?.type === 'isolation' ? 0.3 : 0.5;
          targetDay.exercises.push({
            name: pick.name,
            group: wg,
            coef: accCoef,
            mnosz: 1,
            load: proto.load,
            pm: wPm,
            rir,
            workSets,
          });
          allWeekNames.add(norm(pick.name));
          if (pick.substitutionGroup) allWeekSubstitutionGroups.add(pick.substitutionGroup);
          weakNotes.push(
            `🔥 Слабая группа ${wg} (${vrLevel}) — PL-ассистент в день ${dayIdx + 1} (${proto.load}): ${pick.name} ${workSets.map((set) => `${set.sets}×${set.reps} @${Math.round(set.pct * 100)}%`).join(' + ')} (${Math.round(workSets[0]?.weight || 0)}кг) RIR ${rir} · объём группы ${weakSetsThisWeek()} сетов ≤ MRV ${weakMrv ?? '—'}.`,
          );
        }
      }
    }
    // Инъецированные аксессуары обязаны уважать ACWR, авторегуляцию и meta-делод.
    const allowInjectedDeload =
      !input.requireSourceChangeConsent || input.allowCycleModification === true || input.sourceChangeConsent === true;
    if (allowInjectedDeload && (acwrVolMod !== 1 || arVolMult !== 1 || (metaDeload && !faithful) || acwrRirShift !== 0 || arRirShift !== 0)) {
      const volScale = acwrVolMod * arVolMult * (metaDeload && !faithful ? 0.5 : 1);
      const rirDelta = acwrRirShift + arRirShift + (metaDeload && !faithful ? 2 : 0);
      days.forEach((d, di) => {
        const startIdx = preInjectCounts[di] ?? d.exercises.length;
        for (let ei = startIdx; ei < d.exercises.length; ei++) {
          const ex = d.exercises[ei];
          ex.workSets = ex.workSets.map((ws) => ({
            ...ws,
            sets: Math.max(1, Math.round(ws.sets * volScale)),
            rir: Math.max(0, Math.min(6, ws.rir + rirDelta)),
          }));
          ex.rir = ex.workSets[0]?.rir ?? ex.rir;
        }
      });
    }
    // Пересчёт метрик сессий (после возможной инъекции слабых точек)
    for (const d of days) {
      const metricsEx: SRExercise[] = d.exercises.map((pe) => ({
        name: pe.name,
        group: pe.group,
        coef: pe.coef,
        mnosz: pe.mnosz,
        pm: pe.pm,
        sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
      }));
      d.metrics = calcSessionMetrics(metricsEx);
    }

    weeks.push({
      week: weekNumber,
      pmRow,
      days,
      sourcePhase: sourceSnapshots[w % sourceSnapshots.length]?.phase,
      sourcePhaseOrigin: sourceSnapshots[w % sourceSnapshots.length]?.phaseOrigin,
      deload: metaDeload ? true : undefined,
    });
  }

  const allSessions = weeks.flatMap((wk) =>
    wk.days.map((d) =>
      d.exercises.map(
        (pe) =>
          ({
            name: pe.name,
            group: pe.group,
            coef: pe.coef,
            mnosz: pe.mnosz,
            pm: pe.pm,
            sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
          }) as SRExercise,
      ),
    ),
  );
  const cycleMetrics = calcCycleMetrics(allSessions);

  const proRationale = [
    rationale,
    levelPmNote,
    nutritionNote,
    // Честность текста (Фаза 1): в faithful множители объёма аксессуаров НЕ применяются —
    // не обещаем «+20%», если раскладка источника сохраняется дословно.
    input.volumeGoal
      ? `Объём аксессуаров: ${input.volumeGoal === 'mev' ? 'минимальный (MEV)' : input.volumeGoal === 'mrv' ? 'максимальный (MRV)' : 'оптимальный (MAV)'}${faithful ? ' — в дословном режиме не применяется (объём источника сохранён).' : '.'}`
      : '',
    input.focusLift
      ? `Приоритет: акцент на ${input.focusLift === 'squat' ? 'присед' : input.focusLift === 'bench' ? 'жим' : 'тягу'}${faithful ? ' — в дословном режиме не применяется.' : ' (+20% объёма).'}`
      : '',
    input.weakPoints?.length
      ? `Слабые группы: ${input.weakPoints.join(', ')}${faithful ? ' — ассистенты добавлены сверху, объём источника не изменён.' : ' (+20% объёма для упражнений на эти группы).'}`
      : '',
    `S-MRV: объём сессий автоматически ограничен бюджетом утомления (Ready: ${input.currentReadiness ?? 80}%).`,
    input.peds?.length
      ? `💉 PED-адаптация (dose-aware): MRV ×${pedMrvMult.toFixed(2)}, восст ×${pedRecMult.toFixed(2)}.`
      : '',
    input.bodyFat != null || input.hrvMs != null || input.sleepHours != null
      ? `🔄 Recovery multiplier: ×${recoveryMult.toFixed(2)} (bodyFat/HRV/sleep/stress). Итог MRV ×${combinedMrvMult.toFixed(2)}.`
      : '',
    input.hrvMs != null ? `💓 HRV: ${hrvVerdict.note}` : '',
    input.acwr
      ? acwrCorroborated
        ? `📊 ACWR ${input.acwr.ratio.toFixed(1)} (${acwrZone}): объём×${acwrVolMod}, RIR+${acwrRirShift}${acwrDeload ? ', deload' : ''}.`
        : `📊 ACWR ${input.acwr.ratio.toFixed(1)} (${acwrZone}): индикатор, план не изменён — нет подтверждающего маркера восстановления. ${ACWR_ADVISORY_NOTE}`
      : '',
    ...deloadNotes,
    input.autoReg
      ? `🧠 Авторегуляция: топ-сет×${arTopMult}, объём×${arVolMult}, RIR+${arRirShift}${input.autoReg.deload ? ', deload' : ''}.`
      : '',
    input.periodization === 'dup' && !faithful
      ? '🔄 DUP: ежедневное варьирование зон (гипертрофия/сила/пик) вместо линейной прогрессии.'
      : input.periodization === 'dup' && faithful
        ? 'ℹ DUP не применяется к дословной раскладке источника (faithful): веса/подходы/RIR сохранены.'
        : '',
    pmAutoNote,
    ...weakNotes,
  ]
    .filter(Boolean)
    .join(' ');

  // P1: Авто-taper к финальным 2 неделям (peaking phase) — снижение объёма, интенсивность сохранена.
  // Применяется только для auto-прогрессирующих циклов (не faithful).
  // Ф1.2: ACWR-deload больше НЕ отменяет тапер — двойная разгрузка гвардится
  // внутри applyPLTaper (недели уже <60% предыдущей — скипаются), а состав
  // (×0.65 ACWR × тапер-кривая) корректен для опасной зоны: финал должен
  // приближаться к старту, а не держать полный рабочий объём.
  // B1: уважает выбранную модель (peakMode) и число недель (taperWeeks) вместо хардкода classic/2.
  const taperedWeeks =
    !faithful && !hasExplicitWeeks && totalWeeks >= 4
      ? applyPLTaper(weeks, totalWeeks, {
          taperWeeks: input.taperWeeks,
          mode: input.peakMode,
          peakCycleId: input.peakCycleId,
        })
      : weeks;

  const taperNote =
    taperedWeeks !== weeks ? ' 📉 Taper: финальные недели — объём ↓, интенсивность сохранена (Bosquet 2005).' : '';

  return {
    // Выход не должен давать потребителю ссылку на замороженный реестр:
    // клон сохраняет оригинал неприкосновенным (и позволяет легальную
    // локальную правку плана без TypeError).
    template: cloneCycleTemplate(template),
    progressionRationale: proRationale + taperNote,
    weeks: taperedWeeks,
    cycleMetrics,
    plVolumeLandmarks: getPLVolumeLandmarks(taperedWeeks, template.meta.level, combinedMrvMult),
    // Метка единого применения авторегуляции (P0-4): оверлей правок её не повторяет.
    autoRegApplied: input.autoReg ? { ...input.autoReg } : undefined,
  };
}

/**
 * Прикиды соревновательного дня из ПМ-строки финальной тапер-недели.
 * Основные движения ищутся по имени (присед / жим лёжа / становая) — как в UI.
 * Если соревновательных движений нет (армрестлинг и т.п.) — возвращает null.
 */
export function computeMeetAttemptsFromPmRow(
  pmRow: Record<string, number>,
  strategy: MeetStrategy = 'balanced',
): MeetAttemptsInfo | null {
  const liftKeys = resolveCompetitionLifts(pmRow);
  if (liftKeys.length === 0) return null;
  return {
    strategy,
    lifts: liftKeys.map(({ key: name, pm }) => {
      const att = meetAttemptsFor(pm, strategy);
      return { name, ...att, warmup: warmupToOpener(att.opener) };
    }),
  };
}

/**
 * PL Taper: снижение объёма (сетов) к финальным неделям цикла (peaking phase).
 * Интенсивность (вес) сохраняется — снижается только объём (Bosquet 2005, Bosquet et al.).
 * Кривая — канон buildPLTaperCurve (классика ×0.65/×0.45, или выбранная модель).
 * B1: уважает taperWeeks/mode вместо хардкода classic/2.
 */
function applyPLTaper(
  weeks: LMSPlanWeek[],
  totalWeeks: number,
  opts?: { taperWeeks?: number; mode?: TaperMode; peakCycleId?: string },
): LMSPlanWeek[] {
  if (weeks.length < 4) return weeks;
  const lastIdx = weeks.length - 1;
  // Канон (lms-taper.engine): классика Bosquet — объём ×0.65/×0.45, RIR +1/+2
  // (или выбранная модель — pl/pro/wf, число недель из opts).
  const curve = buildPLTaperCurve({
    taperWeeks: opts?.taperWeeks ?? 2,
    mode: opts?.mode ?? 'classic',
    peakCycleId: opts?.peakCycleId,
  });
  // Сколько финальных недель режем: последние N точек кривой (финал — самый глубокий).
  const n = Math.min(curve.length, Math.max(1, weeks.length - 1));
  const startIdx = weeks.length - n;

  const weekVolume = (wk: LMSPlanWeek): number => {
    let v = 0;
    for (const d of wk.days) for (const e of d.exercises) for (const ws of e.workSets) v += ws.sets;
    return v;
  };
  const refVolume = (() => {
    for (let i = startIdx - 1; i >= 0; i--) {
      const phase = mesocyclePhaseForWeek(weeks[i].week, totalWeeks);
      if (phase === 'deload') continue;
      const vol = weekVolume(weeks[i]);
      if (vol > 0) return vol;
    }
    return 0;
  })();

  return weeks.map((wk, idx) => {
    if (idx < startIdx) return wk;
    // Guard: если неделя уже low-volume (< 60% от предыдущей) — не применять taper.
    // PL-3 FIX: also skip deload weeks
    const phase = mesocyclePhaseForWeek(wk.week, totalWeeks);
    if (phase === 'deload') return wk;
    if (refVolume > 0 && weekVolume(wk) < refVolume * 0.6) return wk;
    const pt = curve[idx - startIdx];
    const volumeMult = pt.volumePct;
    const rirAdd = pt.rirShift;
    const targetSets = Math.max(1, Math.round(refVolume * volumeMult));
    const currentSets = Math.max(1, weekVolume(wk));
    const setScale = targetSets / currentSets;
    const newDays = wk.days.map((d) => ({
      ...d,
      exercises: d.exercises.map((e) => ({
        ...e,
        workSets: e.workSets.map((ws) => ({
          ...ws,
          sets: Math.max(1, Math.round(ws.sets * setScale)),
          rir: ws.rir + rirAdd,
        })),
      })),
    }));
    for (const d of newDays) {
      const metricsEx: SRExercise[] = d.exercises.map((pe) => ({
        name: pe.name,
        group: pe.group,
        coef: pe.coef,
        mnosz: pe.mnosz,
        pm: pe.pm,
        sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
      }));
      d.metrics = calcSessionMetrics(metricsEx);
    }
    const week: LMSPlanWeek = { ...wk, days: newDays, taperWeek: true };
    // Выход на пик: прикиды соревновательного дня (по умолчанию сбалансированная 92/96/102%).
    if (idx === lastIdx) {
      const attempts = computeMeetAttemptsFromPmRow(week.pmRow, 'balanced');
      if (attempts) week.meetAttempts = attempts;
    }
    return week;
  });
}

/**
 * Реальное применение тапера к ДЕЙСТВУЮЩЕМУ циклу: добавляет N тапер-недель
 * в конец готового плана (LMSBuildOutput). В отличие от applyPLTaper (который
 * только модифицирует последние 2 недели при сборке), эта функция именно
 * РАСШИРЯЕТ план: новая неделя N-1 → объём ×0.65 + RIR+1, неделя N → ×0.45 + RIR+2
 * (Bosquet 2005). Добавленные недели помечаются sourcePhase='peak' +
 * macroPhase='competition' для корректного отображения.
 *
 * PED-адаптация — ТА ЖЕ, что в buildLMSPlan (не выдумана заново):
 *  - mode='on_course' → прогрессия ПМ k = 1.5/2.0/2.5% в неделю по courseIntensity,
 *    mode='pct' → −0.5% (ПМ падает), natural → correctionPct шаблона;
 *  - ПМ продолжает расти/падать в taper-неделях: pmRow[name] × (1+k) за неделю;
 *  - веса пересчитываются workWeight(pm, pct) — как в buildLMSPlan:800;
 *  - adaptForPEDs (dose-aware) → pedMrvMult/pedRecMult для аннотации и
 *    объёмной адаптации (как buildLMSPlan:703-708).
 */
export function appendPLTaperWeeks(
  plan: LMSBuildOutput,
  taperWeeks: number,
  opts?: {
    peds?: PED[];
    pedDoses?: Record<string, number>;
    courseIntensity?: 'mild' | 'moderate' | 'heavy';
    mode?: ProgressionMode;
    weeklyPercent?: number;
    /** Выход на пик: прикиды соревновательного дня на финальной тапер-неделе
     *  (консервативная 90/95.5/100, сбалансированная 92/96/102, агрессивная 93/97/105%).
     *  Прикиды — план дня соревнований, а не тренировочная нагрузка. */
    peakExit?: { strategy?: MeetStrategy };
    /** Имитация соревнований (mock meet) за 10-14 дней до старта: неделя ПЕРЕД
     *  тапер-неделями, в которой основные движения выполняются как прикиды-синглы
     *  (опенер RIR2 → вторая RIR1 → третья RIR0), аксессуары — 50% объёма. */
    mockMeet?: { strategy?: MeetStrategy };
    /** Неделя соревнований В КОНЦЕ (после тапер-недель): прикиды как подходы дня
     *  старта (опенер/вторая/третья ×1), аксессуары — 50% объёма. */
    meetWeek?: { strategy?: MeetStrategy };
    /** Авторегуляция (режим «АВТО»): масштабирование весов/объёма/RIR
     *  применяется и к тапер-неделям, mock-неделе и неделе соревнований —
     *  выбранный режим (нет/дневник/авто) работает для ВСЕХ недель плана. */
    autoReg?: { topSetPctMultiplier: number; volumeMultiplier: number; rirShift: number };
    /** Питание (как в buildLMSPlan): профицит калорий и белок г/кг →
     *  MRV soft-cap в тапер-неделях (Helms 2022). */
    nutrition?: { calorieSurplus?: number; proteinPerKg?: number };
    /** Данные к соревнованиям: фактический ПМ после цикла (реально поднятый)
     *  и планируемый ПМ в федерации. Тапер строится под РАЗНИЦУ ПМ:
     *  тренировочные веса тапера — от фактического ПМ, прикиды/попытки — от
     *  планируемого (целевые веса соревнования). Ключи — имена упражнений. */
    meetData?: {
      actualPm?: Record<string, number>;
      plannedPm?: Record<string, number>;
    };
    /** Режим пика (канон lms-taper.engine): 'classic' — разгрузка Bosquet (интенсивность
     *  сохранена, RIR вверх); 'pl' — 3-нед ПЛ-пик-протокол Библиотеки (объём 85/75/60%,
     *  интенсивность 90/95/100%, RIR 1-2/0-1/0, синглы на интенсивной неделе);
     *  'pro' — усталость-зависимая кривая (объём ~0.65/0.45/0.40, инт. ~92%, прайминг). */
    peakMode?: TaperMode;
    /** Весовая цель тапера: 'lose' — сгонка (объём ×0.9, MRV ниже на дефиците, Helms 2022),
     *  'gain' — набор к категории, 'maintain'/'auto' — вес стабилен. */
    weightGoal?: TaperWeightGoal;
    /** Восстановительная неделя ПОСЛЕ недели соревнований (post-meet): лёгкий объём,
     *  высокий RIR — возврат к тренировкам без перегруза. */
    postMeet?: { volumeMult?: number };
    /** Раскладка финальной (пиковой) недели: 'attempts' — прикиды соревновательного
     *  дня на финальной тапер-неделе; 'light' — только разминка 50/70/90% без прикидов
     *  (контрольные старты; mock meet/неделя соревнований всегда с прикидами). */
    peakLayout?: PeakWeekLayout;
    /** Прайминг-синглы 60/70% в неделе соревнований (за 1-2 дня до старта):
     *  активация ЦНС без утомления. По умолчанию вкл. */
    priming?: boolean;
    /** ОКНО до старта (weeksToMeet) — пик-блок строится на всё окно:
     *  ramp (вход в пик) → mock → taper → meet (+ post после окна). Если задано,
     *  `taperWeeks` = число недель ГЛУБОКОГО тапера внутри окна, остальное окно
     *  заполняется входом в пик (lms-peak-block.engine). Иначе — legacy: только
     *  taperWeeks глубокого тапера. */
    windowWeeks?: number;
    /** Дата старта (ISO) — календарная разметка недель блока (реверс от неё). */
    reference?: string;
    /** Весь окно = непрерывный тапер (без отдельного «входа в пик»). */
    wholeWindowAsTaper?: boolean;
    /** Пиковый цикл ПЛ — если задан, кривая тапера берётся из него (интеграция). */
    peakCycleId?: string;
  },
): LMSBuildOutput {
  if (!plan || taperWeeks < 1 || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return plan;

  // ── B2: Защита от двойного тапера. ──
  // Если хвост плана уже размечен тапером (авто-тапер сборки или предыдущее
  // применение appendPLTaperWeeks), срезаем его и строим свежий блок от последней
  // НЕ-тапер недели. Иначе дописывание поверх давало бы ДВА тапер-блока подряд.
  const trimmed = (() => {
    const arr = plan.weeks;
    let end = arr.length;
    for (let i = arr.length - 1; i >= 0; i--) {
      const w = arr[i];
      if (w.taperWeek || w.meetWeek || w.mockMeet || w.postMeet) end = i;
      else break;
    }
    // Aудит P1: авто-тапер сборки (applyPLTaper) режет последние недели цикла, а
    // meta-deload может висеть на той же финальной неделе. Без этого шага пик-блок
    // вставал ПОСЛЕ чужого тапера: получалось 3 «тапер-недели» при запрошенных 2 и
    // объём скакал вверх перед стартом. Хвост [autoTaper…, deload] заменяем целиком.
    if (end === arr.length && arr.length >= 2 && arr[arr.length - 1].deload && arr[arr.length - 2].taperWeek) {
      end = arr.length - 2;
    }
    return { weeks: arr.slice(0, end), removed: arr.length - end };
  })();
  const basePlanWeeks = trimmed.weeks;
  const replacedTail = trimmed.removed > 0;
  if (basePlanWeeks.length === 0) return plan;

  const last = basePlanWeeks[basePlanWeeks.length - 1];
  const nextWeekNum = last.week + 1;
  const lastPhase = mesocyclePhaseForWeek(last.week, basePlanWeeks.length);
  // База тапер-недель: последняя НЕ-deload неделя (иначе делод станет основой
  // тапера — разгрузка поверх разгрузки, объём некуда снижать).
  const baseWeek = (() => {
    if (lastPhase !== 'deload') return last;
    for (let i = basePlanWeeks.length - 2; i >= 0; i--) {
      const wk = basePlanWeeks[i];
      if (mesocyclePhaseForWeek(wk.week, basePlanWeeks.length) !== 'deload') return wk;
    }
    return last;
  })();

  // ── A1: Окно до старта → раскладка пик-блока (lms-peak-block.engine). ──
  // Если задан windowWeeks — блок = ramp (вход в пик) + mock + taper + meet (+ post).
  // taperWeeks (параметр) тогда = недели ГЛУБОКОГО тапера внутри окна.
  const layout: PLPeakBlockLayout | null =
    opts?.windowWeeks != null
      ? buildPLPeakBlockLayout({
          windowWeeks: opts.windowWeeks,
          taperWeeks,
          mode: opts?.peakMode,
          weightGoal: opts?.weightGoal,
          mockMeet: !!opts?.mockMeet,
          meetWeek: !!opts?.meetWeek,
          postMeet: !!opts?.postMeet,
          wholeWindowAsTaper: opts?.wholeWindowAsTaper,
          peakCycleId: opts?.peakCycleId,
        })
      : null;
  const taperCurvePoints = layout
    ? layout.curve
    : buildPLTaperCurve({
        taperWeeks,
        mode: opts?.peakMode ?? 'classic',
        weightGoal: opts?.weightGoal,
        peakCycleId: opts?.peakCycleId,
      });
  const taperWeeksEff = layout ? layout.taperWeeks : taperWeeks;
  const rampWeeksEff = layout ? layout.rampWeeks : 0;
  const blockWarnings = layout ? layout.warnings : [];
  const replacedTailNote = replacedTail ? ` (заменён предыдущий тапер-блок: ${trimmed.removed} нед)` : '';

  // ── PED-адаптация по аналогии с buildLMSPlan (строки 697-762) ──
  const activePeds = (opts?.peds ?? []).filter((ped) => {
    const dose = opts?.pedDoses?.[ped];
    return dose != null && Number.isFinite(Number(dose)) && Number(dose) > 0;
  });
  // Режим прогрессии: явный mode, иначе on_course при активном курсе (как UI buildSrc).
  const mode: ProgressionMode = opts?.mode ?? (activePeds.length > 0 ? 'on_course' : 'natural');
  const rawK =
    opts?.weeklyPercent != null
      ? opts.weeklyPercent
      : mode === 'on_course'
        ? opts?.courseIntensity === 'mild'
          ? 0.015
          : opts?.courseIntensity === 'heavy'
            ? 0.025
            : 0.02
        : mode === 'pct'
          ? -0.005
          : (plan.template?.meta?.correctionPct ?? 0.005);
  // Уровень спортсмена (как в buildLMSPlan): натурал/custom — k ≥ levelK.
  const taperLevel = vrLevelKey((plan.template?.meta?.level as string | undefined) ?? 'intermediate');
  const levelK = mode === 'natural' || mode === 'custom' ? levelPmFloor(taperLevel) : null;
  const k = levelK != null && rawK < levelK ? levelK : rawK;
  let pedMrvMult = 1;
  let pedRecMult = 1;
  if (activePeds.length > 0) {
    try {
      const level = plan.template?.meta?.level as string | undefined;
      const baseMrv = level
        ? Object.fromEntries(Object.entries(getAllVolumeLandmarks(level)).map(([kv, v]) => [kv, v.mrv]))
        : {};
      const adapt = adaptForPEDs(activePeds, baseMrv, opts?.pedDoses, opts?.courseIntensity ?? 'moderate');
      pedMrvMult = adapt.combinedMrvMultiplier || 1;
      pedRecMult = adapt.combinedRecoveryMultiplier || 1;
    } catch {
      /* leave 1.0 */
    }
  }
  // На курсе объём аксессуаров в taper-неделях не режем ниже PED-адаптированного
  // уровня (как buildLMSPlan:784 применяет Math.min(1.5, pedMrvMult) к аксессуарам).
  // Питание (как в buildLMSPlan nutritionMult) участвует в том же soft-cap.
  const nutritionMult = Math.max(
    0.6,
    Math.min(
      1.5,
      (() => {
        let n = 1;
        const cal = opts?.nutrition?.calorieSurplus;
        const pro = opts?.nutrition?.proteinPerKg;
        if (cal != null) n *= cal > 300 ? 1.1 : cal > 100 ? 1.05 : cal < -200 ? 0.8 : 1.0;
        if (pro != null) n *= pro >= 2.0 ? 1.1 : pro >= 1.6 ? 1.05 : pro < 1.0 ? 0.85 : 1.0;
        return n;
      })(),
    ),
  );
  const nutritionTaperNote =
    nutritionMult !== 1
      ? ` 🥗 Питание в taper-неделях: MRV ${nutritionMult > 1 ? '+' : ''}${Math.round((nutritionMult - 1) * 100)}% (калории ${opts?.nutrition?.calorieSurplus ?? 0} ккал, белок ${opts?.nutrition?.proteinPerKg ?? 0} г/кг; Helms 2022).`
      : '';
  const pedVolFloor = Math.min(1.5, pedMrvMult * nutritionMult);

  const refVolume = (() => {
    // Эталон объёма: последняя НЕ-deload неделя (иначе делод станет базой тапера).
    for (let i = basePlanWeeks.length - 1; i >= 0; i--) {
      const wk = basePlanWeeks[i];
      if (mesocyclePhaseForWeek(wk.week, basePlanWeeks.length) === 'deload') continue;
      let v = 0;
      for (const d of wk.days) for (const e of d.exercises) for (const ws of e.workSets) v += ws.sets;
      if (v > 0) return v;
    }
    return 0;
  })();

  // ── Прикиды под РАЗНИЦУ ПМ (проф. правило): ──
  // 1) Если задан планируемый ПМ федерации — от него (цель), НО не выше
  //    фактического ПМ × 1.02 (реалистичный потолок: нельзя планировать попытки,
  //    которых физически нет — опенер обязан «садиться»).
  // 2) Если плана нет — от фактического ПМ после цикла.
  // 3) Если ничего не задано — от прогноза недели (pmRow).
  const resolveAttemptRow = (pmRow: Record<string, number>): { row: Record<string, number>; capped: string[] } => {
    const capped: string[] = [];
    const actual = opts?.meetData?.actualPm ?? {};
    const planned = opts?.meetData?.plannedPm ?? {};
    const normLift = (s: string) => norm(s).replace(/ё/g, 'е');
    const findLiftVal = (map: Record<string, number>, name: string): number | undefined => {
      if (map[name] != null && map[name] > 0) return map[name];
      const tn = normLift(name);
      for (const [k, v] of Object.entries(map)) {
        if (v > 0 && normLift(k) === tn) return v;
      }
      return undefined;
    };
    const sameLiftFamily = (a: string, b: string): boolean => {
      const na = normLift(a);
      const nb = normLift(b);
      if (na === nb) return true;
      if (/присед/.test(na) && /присед/.test(nb)) return true;
      if (/жим\s+(?:штанги\s+)?лежа|^жим$/.test(na) && /жим\s+(?:штанги\s+)?лежа|^жим$/.test(nb)) return true;
      if (/станов|сумо|тяга\s+классич/.test(na) && /станов|сумо|тяга\s+классич/.test(nb)) return true;
      return false;
    };
    const hasActual = Object.values(actual).some((v) => v > 0);
    const hasPlanned = Object.values(planned).some((v) => v > 0);
    let row = { ...pmRow };
    if (hasPlanned) {
      for (const [name, plan] of Object.entries(planned)) {
        if (!(plan > 0)) continue;
        const fact = findLiftVal(actual, name);
        const resolved =
          hasActual && fact != null && fact > 0 && plan > fact * 1.02
            ? (() => {
                capped.push(name);
                return Math.round(fact * 1.02 * 10) / 10;
              })()
            : plan;
        // Обновляем все синонимы этого же движения в row, чтобы max-PM сортировка
        // resolveCompetitionLifts не перезаписала меньший plannedPm более высоким baseWeek.pmRow.
        for (const existingKey of Object.keys(row)) {
          if (sameLiftFamily(existingKey, name)) row[existingKey] = resolved;
        }
        row[name] = resolved;
      }
    } else if (hasActual) {
      for (const [name, fact] of Object.entries(actual)) {
        if (!(fact > 0)) continue;
        const rounded = Math.round(fact * 10) / 10;
        for (const existingKey of Object.keys(row)) {
          if (sameLiftFamily(existingKey, name)) row[existingKey] = rounded;
        }
        row[name] = rounded;
      }
    }
    return { row, capped };
  };

  const buildTaperWeek = (idx: number, pt: TaperCurvePoint, isFinalTaper: boolean): LMSPlanWeek => {
    // Прогрессия ПМ продолжается по курсу (как buildLMSPlan:757-762): +k за неделю,
    // НО если реально задан ФАКТИЧЕСКИЙ ПМ (не пустой объект {}) — тапер строится от него.
    const actualEntries = Object.entries(opts?.meetData?.actualPm ?? {}).filter(([, v]) => Number.isFinite(v) && v > 0);
    const hasActualPm = actualEntries.length > 0;
    const findActualPm = (liftName: string): number | undefined => {
      const target = norm(liftName).replace(/ё/g, 'е');
      for (const [ak, av] of actualEntries) {
        if (ak === liftName) return av;
        const na = norm(ak).replace(/ё/g, 'е');
        if (na === target) return av;
      }
      // Совпадение по базовому имени (Присед ↔ Приседания со штангой)
      const isSquat = /присед/.test(target);
      const isBench = /жим\s+(?:штанги\s+)?лежа|^жим$/.test(target);
      const isDead = /станов|тяга\s+классич|сумо/.test(target);
      if (isSquat || isBench || isDead) {
        for (const [ak, av] of actualEntries) {
          const na = norm(ak).replace(/ё/g, 'е');
          if (isSquat && /присед/.test(na)) return av;
          if (isBench && /жим\s+(?:штанги\s+)?лежа|^жим$/.test(na)) return av;
          if (isDead && /станов|тяга\s+классич|сумо/.test(na)) return av;
        }
      }
      return undefined;
    };
    const pmGrowth = hasActualPm ? 1 : Math.pow(1 + k, idx + 1);
    const pmRow: Record<string, number> = {};
    for (const [name, pm] of Object.entries(baseWeek.pmRow)) {
      const actual = findActualPm(name);
      pmRow[name] = actual != null && actual > 0 ? Math.round(actual * 10) / 10 : Math.round(pm * pmGrowth * 10) / 10;
    }
    const isFinal = isFinalTaper;
    // Соревновательная неделя ПЛ-протокола (100% ПМ): основные движения — только разминка
    // 50/70/90% × 3/2/1 + прикиды (meetAttempts) отдельно: «разминка → открытие → 2-3 прохода».
    const protocolFinal = isFinal && pt.warmupOnly === true;
    const days = baseWeek.days.map((d) => {
      const exercises = d.exercises.map((e) => {
        // Подготовительные прикиды на тапер-неделях (кроме финальной):
        // пробный сингл ~80% от ПМ недели для основных движений (работает и без load!).
        const isMain = isCompetitionMainLift(e);
        // Подготовительные прикиды — только в разгрузочных режимах (классика/pro):
        // пробный сингл ~80% от ПМ недели «прощупать траекторию» перед соревнованием.
        // В ПЛ-протоколе (set_pct) интенсивность диктует сам протокол — prepSets не нужны.
        const hasHeavySetAlready = e.workSets.some((ws) => ws.pct >= 0.78);
        const hasModerateWork = e.workSets.some((ws) => ws.pct >= 0.6);
        const prepSets =
          !isFinal && isMain && pt.intensityMode === 'preserve' && hasModerateWork && !hasHeavySetAlready
            ? [
                {
                  sets: 1,
                  reps: 1,
                  weight: Math.round(workWeight(pmRow[e.name] ?? e.pm, 0.8) * 10) / 10,
                  rir: 2,
                  pct: 0.8,
                },
              ]
            : [];
        if (protocolFinal && isMain) {
          const warmup = [
            {
              sets: 1,
              reps: 3,
              weight: Math.round(workWeight(pmRow[e.name] ?? e.pm, 0.5) * 10) / 10,
              rir: 3,
              pct: 0.5,
            },
            {
              sets: 1,
              reps: 2,
              weight: Math.round(workWeight(pmRow[e.name] ?? e.pm, 0.7) * 10) / 10,
              rir: 2,
              pct: 0.7,
            },
            {
              sets: 1,
              reps: 1,
              weight: Math.round(workWeight(pmRow[e.name] ?? e.pm, 0.9) * 10) / 10,
              rir: 1,
              pct: 0.9,
            },
          ];
          return { ...e, rir: pt.rirTarget ?? 0, workSets: warmup };
        }
        return {
          ...e,
          rir: pt.rirTarget != null ? pt.rirTarget : e.rir + pt.rirShift,
          workSets: [
            ...prepSets,
            ...e.workSets.map((ws) => {
              const pm = pmRow[e.name] ?? e.pm;
              // Сохраняем явные разминочные пирамиды (≤ 60% при нескольких блоках) только при замене % (set_pct),
              // чтобы в классическом объёмном тапере не раздувать число сетов.
              const hasTopWorkSet = e.workSets.length > 1 && e.workSets.some((s) => s.pct >= 0.75);
              const isWarmupSet = pt.intensityMode === 'set_pct' && hasTopWorkSet && ws.pct <= 0.6;
              const pct = isMain && !isWarmupSet && pt.intensityMode === 'set_pct' && pt.intensityPct > 0 ? pt.intensityPct : ws.pct;
              const reps = isMain && !isWarmupSet && pt.singles ? 1 : ws.reps;
              const weight = Math.round(workWeight(pm, pct) * 10) / 10;
              return {
                ...ws,
                sets: isWarmupSet ? ws.sets : Math.max(1, Math.round(ws.sets * pt.volumePct * (isMain ? 1 : pedVolFloor))),
                reps,
                pct,
                weight,
                rir: pt.rirTarget != null && !isWarmupSet ? pt.rirTarget : ws.rir + (isWarmupSet ? 0 : pt.rirShift),
              };
            }),
          ],
        };
      });
      const metricsEx: SRExercise[] = exercises.map((pe) => ({
        name: pe.name,
        group: pe.group,
        coef: pe.coef,
        mnosz: pe.mnosz,
        pm: pe.pm,
        sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
      }));
      return { ...d, exercises, metrics: calcSessionMetrics(metricsEx) };
    });
    const week: LMSPlanWeek = {
      week: nextWeekNum + idx,
      pmRow,
      days,
      sourcePhase: 'peak' as MesocyclePhase,
      sourcePhaseOrigin: 'inferred' as const,
      macroPhase: 'competition' as const,
      taperWeek: true,
      ...(pt.label ? { taperNote: pt.label + (pt.focus ? `: ${pt.focus}` : '') } : {}),
    };
    // Выход на пик 105% (или выбранной стратегии): прикиды дня соревнований
    // от ПМ финальной тапер-недели (или планируемого ПМ федерации — если задан).
    // Тренировочная нагрузка остаётся разгрузочной (×0.45, RIR+2); прикиды — план соревнований.
    // peakLayout='light' — только разминка без прикидов (контрольный старт).
    if (isFinalTaper && opts?.peakLayout !== 'light') {
      const { row, capped } = resolveAttemptRow(week.pmRow);
      const attempts = computeMeetAttemptsFromPmRow(row, peakStrategy);
      if (attempts) {
        week.meetAttempts = attempts;
        // Основание прикидов сохраняем: «🔄 Обновить прикиды» пересчитывает от
        // него же (иначе плановый ПМ федерации терялся при смене стратегии).
        week.attemptPmRow = row;
        if (capped.length > 0)
          week.taperNote = `План федерации выше факта для: ${capped.join(', ')} — прикиды от реалистичного потолка (факт ×1.02).`;
      }
    }
    return week;
  };

  // ── Неделя прикидов (mock meet ИЛИ соревнования): прикиды как подходы ──
  const buildAttemptsWeek = (idx: number, kind: 'mock' | 'meet'): LMSPlanWeek | null => {
    const strategy = kind === 'mock' ? mockStrategy : meetStrategy;
    // Прогрессия ПМ продолжается по курсу (как тапер-недели): +k за неделю.
    // Если задан ФАКТИЧЕСКИЙ ПМ после цикла — используем его (разница ПМ).
    const pmGrowth = opts?.meetData?.actualPm ? 1 : Math.pow(1 + k, idx + 1);
    const pmRow: Record<string, number> = {};
    for (const [name, pm] of Object.entries(baseWeek.pmRow)) {
      const actual = opts?.meetData?.actualPm?.[name];
      pmRow[name] = actual != null && actual > 0 ? Math.round(actual * 10) / 10 : Math.round(pm * pmGrowth * 10) / 10;
    }
    // Прикиды считаются от ПЛАНИРУЕМОГО ПМ в федерации (если задан) — целевые
    // веса соревнования; иначе от фактического ПМ; иначе от ПМ своей недели.
    const { row: attemptRow, capped } = resolveAttemptRow(pmRow);
    const attempts = computeMeetAttemptsFromPmRow(attemptRow, strategy);
    if (!attempts) return null;
    const liftByName = new Map(attempts.lifts.map((l) => [norm(l.name), l]));
    // Соответствие упражнения → прикиды: точное совпадение имени, иначе fuzzy
    // по regex соревновательных движений (как computeMeetAttemptsFromPmRow) —
    // чтобы прикиды попадали в правильные упражнения ЛЮБОГО цикла
    // (например, «Приседания со штангой», «Жим штанги лёжа узким хватом»).
    const matchLift = (name: string) => {
      const exact = liftByName.get(norm(name));
      if (exact) return exact;
      const n = norm(name);
      if (/присед|сквот/.test(n)) return attempts.lifts.find((l) => /присед|сквот/.test(norm(l.name)));
      if (/жим.*леж|леж.*жим/.test(n)) return attempts.lifts.find((l) => /жим.*леж|леж.*жим/.test(norm(l.name)));
      if (/станов/.test(n)) return attempts.lifts.find((l) => /станов/.test(norm(l.name)));
      return undefined;
    };
    const days = baseWeek.days.map((d) => {
      const exercises = d.exercises.map((e) => {
        const lift = matchLift(e.name);
        if (lift) {
          // Прикиды-синглы: опенер RIR2 → вторая RIR1 → третья RIR0 (как день соревнований).
          // pct — процент прикидки от ПМ недели (93/97/105% по стратегии).
          const mk = (weight: number, rir: number) => ({
            pct: Math.round((weight / Math.max(1, pmRow[e.name] ?? e.pm)) * 1000) / 1000,
            reps: 1,
            sets: 1,
            weight,
            rir,
          });
          // 🔥 Прайминг за 1-2 дня до старта (только в неделе соревнований):
          // синглы 60/70% — активация ЦНС без утомления.
          const priming =
            kind === 'meet' && opts?.priming !== false
              ? [
                  {
                    sets: 1,
                    reps: 1,
                    weight: Math.round(workWeight(pmRow[e.name] ?? e.pm, 0.6) * 10) / 10,
                    rir: 3,
                    pct: 0.6,
                  },
                  {
                    sets: 1,
                    reps: 1,
                    weight: Math.round(workWeight(pmRow[e.name] ?? e.pm, 0.7) * 10) / 10,
                    rir: 3,
                    pct: 0.7,
                  },
                ]
              : [];
          return { ...e, rir: 1, workSets: [...priming, mk(lift.opener, 2), mk(lift.second, 1), mk(lift.third, 0)] };
        }
        return {
          ...e,
          rir: e.rir + 1,
          workSets: e.workSets.map((ws) => ({ ...ws, sets: Math.max(1, Math.round(ws.sets * 0.5)) })),
        };
      });
      const metricsEx: SRExercise[] = exercises.map((pe) => ({
        name: pe.name,
        group: pe.group,
        coef: pe.coef,
        mnosz: pe.mnosz,
        pm: pe.pm,
        sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
      }));
      return { ...d, exercises, metrics: calcSessionMetrics(metricsEx) };
    });
    return {
      week: nextWeekNum + idx,
      pmRow,
      days,
      sourcePhase: 'peak' as MesocyclePhase,
      sourcePhaseOrigin: 'inferred' as const,
      macroPhase: 'competition' as const,
      [kind === 'mock' ? 'mockMeet' : 'meetWeek']: true,
      meetAttempts: attempts,
      attemptPmRow: attemptRow,
      taperNote:
        kind === 'meet' && opts?.priming !== false
          ? '🔥 прайминг за 1-2 дня до старта: синглы 60/70% на основных лифтах (активация ЦНС), затем прикиды.' +
            (capped.length > 0
              ? ` План федерации выше факта для: ${capped.join(', ')} — прикиды от реалистичного потолка (факт ×1.02).`
              : '')
          : capped.length > 0
            ? `План федерации выше факта для: ${capped.join(', ')} — прикиды от реалистичного потолка (факт ×1.02).`
            : undefined,
    };
  };

  const mockMeetOn = !!opts?.mockMeet;
  const meetWeekOn = !!opts?.meetWeek;
  const mockStrategy = opts?.mockMeet?.strategy ?? opts?.peakExit?.strategy ?? 'balanced';
  const meetStrategy = opts?.meetWeek?.strategy ?? opts?.peakExit?.strategy ?? 'balanced';
  const peakStrategy = opts?.peakExit?.strategy ?? 'balanced';
  const extra: LMSPlanWeek[] = [];
  let cur = 0;
  // Порядок блока: ramp (вход в пик) → mock (за 10-14 дней до старта) → taper →
  // meet (день старта) → post (после окна). Legacy (без окна): mock → taper → meet → post.
  const rampLen = layout ? rampWeeksEff : 0;
  const pushMock = () => {
    const wk = buildAttemptsWeek(cur, 'mock');
    if (wk) {
      extra.push(wk);
      cur++;
    }
  };
  // Раскладка решает, ВЛЕЗАЕТ ли mock в окно: при `mockWeeks = 0` (окно
  // 1–2 нед под mock+старт) она его исключила и предупредила. Раньше билдер всё
  // равно вставлял mock → недель в блоке больше, чем в окне, и даты уезжали.
  const mockAllowed = layout ? (layout.mockWeeks ?? 0) > 0 : true;
  const pushMockIfAllowed = () => {
    if (mockMeetOn && mockAllowed) pushMock();
  };
  if (!layout) pushMockIfAllowed();
  // Раскладка пика — канон (lms-taper.engine): 'classic' — разгрузка Bosquet;
  // 'pl' — 3-нед протокол Библиотеки (при taperWeeks < 3 — последние N недель
  // протокола, финал всегда соревновательный 100% с прикидами);
  // 'pro' — усталость-зависимая кривая с праймингом.
  // При окне (windowWeeks) кривая = ramp (вход в пик) + глубокий тапер; mock
  // вставляется между ними (за 10-14 дней до старта), а не в начало блока.
  // Aудит P1: окно ровно = mock + meet → кривая пуста, и mock молча терялся
  // (pushMock жил внутри цикла). Превью и заметка обещают mock — публикуем его.
  if (layout && taperCurvePoints.length === 0) pushMockIfAllowed();
  const taperMode: TaperMode = opts?.peakMode ?? 'classic';
  for (let i = 0; i < taperCurvePoints.length; i++) {
    if (layout && i === rampLen) pushMockIfAllowed();
    const isRamp = layout && i < rampLen;
    const week = buildTaperWeek(cur, taperCurvePoints[i], i === taperCurvePoints.length - 1);
    if (isRamp) week.rampWeek = true;
    extra.push(week);
    cur++;
  }
  if (meetWeekOn) {
    const wk = buildAttemptsWeek(cur, 'meet');
    if (wk) {
      extra.push(wk);
      cur++;
    }
  }
  // Пост-соревновательная неделя (post-meet): лёгкий объём, высокий RIR —
  // возврат к тренировкам после прикидок без перегруза.
  if (opts?.postMeet) {
    // База пост-старта — последняя РАБОЧАЯ неделя блока (baseWeek, уже без deload).
    // Копировать `extra[extra.length - 1]` нельзя: это неделя прикидов, и её синглы
    // 102 % ПМ уезжали в «восстановительную» неделю (травмоопасно и бессмысленно).
    const postPmRow: Record<string, number> = { ...baseWeek.pmRow };
    const volMult = Math.max(0.3, Math.min(1, opts.postMeet.volumeMult ?? 0.5));
    const postPct = 0.65;
    // P2-13: один источник — «+3 к базовому RIR» (как в lms-macro-taper.toPostMeetWeek),
    // а не жёсткая 4 при базовом RIR 2 (текст обещал 5, в таблице стояло 4).
    const POST_MEET_RIR_SHIFT = 3;
    const postRir = (base: number) =>
      Math.max(0, Math.min(10, Math.round((Number.isFinite(base) ? base : 2) + POST_MEET_RIR_SHIFT)));
    const rirSeen = new Set<number>();
    const days = baseWeek.days.map((d) => {
      const exercises = d.exercises.map((e) => {
        const pm = Math.max(1, postPmRow[e.name] ?? e.pm ?? 1);
        // 60–70 % ПМ (берём середину), объём × volMult, RIR +3: старт восстановления
        // без соревновательных весов и без синглов. Подходы урезаем «вниз» —
        // упражнение, у которого не остаётся подходов, уходит из недели целиком
        // (иначе минимум 1 подход на каждое упражнение съедал всю разгрузку).
        const scaled = e.workSets
          .map((ws) => ({ ...ws, sets: Math.floor((ws.sets ?? 0) * volMult) }))
          .filter((ws) => ws.sets >= 1);
        const chosen = scaled.length > 0 ? scaled : e.workSets[0] ? [{ ...e.workSets[0], sets: 1 }] : [];
        const exRir = postRir(e.rir ?? 2);
        rirSeen.add(exRir);
        const workSets = chosen.map((ws) => ({
          ...ws,
          weight: Math.round(workWeight(pm, postPct) * 10) / 10,
          pct: postPct,
          rir: exRir,
        }));
        return { ...e, rir: exRir, workSets };
      });
      const metricsEx: SRExercise[] = exercises.map((pe) => ({
        name: pe.name,
        group: pe.group,
        coef: pe.coef,
        mnosz: pe.mnosz,
        pm: pe.pm,
        sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
      }));
      return { ...d, exercises, metrics: calcSessionMetrics(metricsEx) };
    });
    const rirValues = [...rirSeen].sort((a, b) => a - b);
    // Заметка — из фактических значений недели (одно число или диапазон).
    const rirLabel =
      rirValues.length === 0
        ? '4'
        : rirValues.length === 1
          ? String(rirValues[0])
          : `${rirValues[0]}–${rirValues[rirValues.length - 1]}`;
    extra.push({
      week: nextWeekNum + cur,
      pmRow: postPmRow,
      days,
      sourcePhase: 'deload' as MesocyclePhase,
      sourcePhaseOrigin: 'inferred' as const,
      macroPhase: 'transition' as const,
      postMeet: true,
      taperNote: `Восстановление после соревнований: объём ×${volMult}, вес ${Math.round(postPct * 100)} % ПМ, RIR ${rirLabel} — плавный старт без соревновательных весов.`,
    });
    cur++;
  }

  // ── C1: Календарная разметка недель блока (реверс от даты старта). ──
  if (opts?.reference && extra.length > 0) {
    const dated = dateWeeksBackward(extra, opts.reference, !!opts?.postMeet);
    for (let i = 0; i < extra.length; i++) {
      if (dated[i] && (dated[i].weekStart || dated[i].weekEnd))
        extra[i] = { ...extra[i], weekStart: dated[i].weekStart, weekEnd: dated[i].weekEnd };
    }
  }

  // ── Авторегуляция («АВТО»): масштабирование применяется ко ВСЕМ добавленным
  // неделям (тапер/mock/соревнования) — выбранный режим работает везде. ──
  const autoRegNote = opts?.autoReg
    ? ` 📡 Авторегуляция применена к таперу/прикидкам: вес ×${opts.autoReg.topSetPctMultiplier.toFixed(2)}, объём ×${opts.autoReg.volumeMultiplier.toFixed(2)}, RIR +${opts.autoReg.rirShift}.`
    : '';
  if (opts?.autoReg) {
    const ar = opts.autoReg;
    for (const wk of extra) {
      for (const d of wk.days) {
        for (const e of d.exercises) {
          e.workSets = e.workSets.map((ws) => ({
            ...ws,
            weight: Math.round(ws.weight * ar.topSetPctMultiplier * 10) / 10,
            sets: Math.max(1, Math.round(ws.sets * ar.volumeMultiplier)),
            rir: Math.max(0, (ws.rir ?? 2) + ar.rirShift),
          }));
        }
      }
      if (wk.meetAttempts) {
        // Прикиды масштабируются авторегуляцией ЗДЕСЬ (единая точка в движке) —
        // веса прикидов соответствуют скорректированным тренировочным весам недели.
        wk.meetAttempts = {
          ...wk.meetAttempts,
          lifts: wk.meetAttempts.lifts.map((l) => ({
            ...l,
            opener: Math.round(l.opener * ar.topSetPctMultiplier * 10) / 10,
            second: Math.round(l.second * ar.topSetPctMultiplier * 10) / 10,
            third: Math.round(l.third * ar.topSetPctMultiplier * 10) / 10,
            target: Math.round(l.target * ar.topSetPctMultiplier * 10) / 10,
          })),
        };
        // Фиксируем множитель: «🔄 Обновить прикиды» пересчитывает попытки от
        // attemptPmRow (немасштабированная база) и обязан вернуть те же веса.
        wk.attemptAutoRegMult = Math.round((wk.attemptAutoRegMult ?? 1) * ar.topSetPctMultiplier * 1000) / 1000;
      }
    }
  }

  const weeks = [...basePlanWeeks, ...extra];
  const allSessions = weeks.flatMap((wk) =>
    wk.days.map((d) =>
      d.exercises.map(
        (pe) =>
          ({
            name: pe.name,
            group: pe.group,
            coef: pe.coef,
            mnosz: pe.mnosz,
            pm: pe.pm,
            sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
          }) as SRExercise,
      ),
    ),
  );
  const cycleMetrics = calcCycleMetrics(allSessions);

  const pedNote =
    activePeds.length > 0
      ? ` 💉 PED-адаптация (dose-aware): MRV ×${pedMrvMult.toFixed(2)}, восст ×${pedRecMult.toFixed(2)}; прогрессия ПМ ${k >= 0 ? '+' : ''}${(k * 100).toFixed(1)}%/нед продолжена в taper-неделях.`
      : '';

  // Выход на пик: описание стратегии прикидов финальной недели (как в тапер-калькуляторе).
  const peakPct = MEET_STRATEGY_PCT_LABEL[peakStrategy] ?? MEET_STRATEGY_PCT_LABEL.balanced;
  const peakLabel =
    peakStrategy === 'aggressive'
      ? 'агрессивная'
      : peakStrategy === 'conservative'
        ? 'консервативная'
        : 'сбалансированная';
  const weightGoalNote =
    opts?.weightGoal === 'lose'
      ? ' ⬇ Сгонка к категории: объём тапера ×0.9 (дефицит → MRV ниже, Helms 2022).'
      : opts?.weightGoal === 'gain'
        ? ' ⬆ Набор к категории: объём тапера полный (профицит — полное восстановление).'
        : '';
  const peakNote =
    opts?.peakMode === 'pl'
      ? ` 🏁 ПЛ-пик-протокол (3 нед): объём 85/75/60%, интенсивность 90/95/100% ПМ, RIR 1-2/0-1/0; прикиды соревновательного дня ${peakPct} (${peakLabel}).`
      : opts?.peakMode === 'pro'
        ? ` 🎯 Про-тапер (усталость-зависимый): объём ~0.65/0.45/0.40, интенсивность ~92% ПМ, прайминг; прикиды соревновательного дня ${peakPct} (${peakLabel}).`
        : opts?.peakMode === 'wf'
          ? ` 🎢 Classic WF (Библиотека): 2 нед перегрузка (объём ×1.15/×1.20, инт. 70/75%) → суперкомпенсация (×0.60/×0.40, инт. 90/100%); прикиды соревновательного дня ${peakPct} (${peakLabel}).`
          : ` 🏁 Выход на пик: прикиды соревновательного дня ${peakPct} от ПМ финальной недели (${peakLabel} стратегия).`;
  const peakLayoutNote =
    opts?.peakLayout === 'light'
      ? ' 🎭 Раскладка финальной недели: light — только разминка 50/70/90% без прикидов (контрольный старт).'
      : '';
  const mockWk = weeks.find((w) => w.mockMeet);
  const meetWk = weeks.find((w) => w.meetWeek);
  const postMeetWk = weeks.find((w) => w.postMeet);
  const mockNote = mockWk
    ? ` 🎯 Имитация соревнований (mock meet): неделя ${mockWk.week} — прикиды-синглы ${MEET_STRATEGY_PCT_LABEL[mockStrategy] ?? MEET_STRATEGY_PCT_LABEL.balanced} от ПМ, аксессуары ×0.5.`
    : '';
  const meetNote = meetWk
    ? ` 🏁 Неделя соревнований: ${meetWk.week} — прикиды (${MEET_STRATEGY_PCT_LABEL[meetStrategy] ?? MEET_STRATEGY_PCT_LABEL.balanced}) как подходы дня старта (опенер/вторая/третья ×1)${opts?.priming !== false ? ' + 🔥 прайминг-синглы 60/70% за 1-2 дня' : ''}.`
    : '';
  const postMeetNote = postMeetWk
    ? ` 🔄 Пост-соревновательная неделя: ${postMeetWk.week} — объём ×${opts?.postMeet?.volumeMult ?? 0.5}, RIR +3 (восстановление после старта).`
    : '';
  const taperCurveSummary = summarizeTaperCurve(taperCurvePoints);
  const blockTotal = extra.length;
  const windowNote = layout
    ? ` 🗓 Пик-блок по окну до старта (${layout.windowWeeks} нед): ${layout.summary}.${rampWeeksEff > 0 ? ` Вход в пик ${rampWeeksEff} нед — объём плавно ↓, интенсивность сохранена.` : ''}`
    : '';
  const cycleNote = opts?.peakCycleId
    ? ` 🏆 Пиковый цикл «${opts.peakCycleId}» — кривая тапера из цикла (соответствует ПЛ-авто).`
    : '';

  // Отчёт качества (Объём vs MRV) пересчитывается с учётом taper-недель
  // и PED-множителя — иначе peakWeek/статусы остаются от исходного плана.
  const level = plan.template?.meta?.level as string | undefined;
  const plVolumeLandmarks = level
    ? getPLVolumeLandmarks(weeks, level, Math.max(1, pedMrvMult))
    : plan.plVolumeLandmarks;

  return {
    ...plan,
    weeks,
    cycleMetrics,
    plVolumeLandmarks,
    // Метка единого применения: тапер-недели промасштабированы тем же конфигом, что и
    // база (или она уже помечена) — оверлей правок/сезон не применяют её повторно.
    autoRegApplied: opts?.autoReg
      ? {
          topSetPctMultiplier: opts.autoReg.topSetPctMultiplier,
          volumeMultiplier: opts.autoReg.volumeMultiplier,
          rirShift: opts.autoReg.rirShift,
          deload: plan.autoRegApplied?.deload ?? false,
        }
      : plan.autoRegApplied,
    progressionRationale:
      plan.progressionRationale +
      ` 📉 Тапер к действующему циклу: +${ruCount(blockTotal, RU_WEEKS)} — ${taperCurveSummary} (${taperMode === 'pl' ? 'ПЛ-пик-протокол' : taperMode === 'pro' ? 'про-тапер по усталости' : 'Bosquet 2005'}).` +
      windowNote +
      (blockWarnings.length > 0 ? ' ⚠ ' + blockWarnings.join(' ⚠ ') : '') +
      replacedTailNote +
      weightGoalNote +
      peakLayoutNote +
      mockNote +
      meetNote +
      postMeetNote +
      peakNote +
      cycleNote +
      pedNote +
      nutritionTaperNote +
      autoRegNote +
      (lastPhase === 'deload'
        ? ' ⚠ Последняя неделя была разгрузкой — тапер построен от последней НЕ-deload недели (разгрузка поверх разгрузки не нужна).'
        : ''),
  };
}

/**
 * Пересчёт прикидов соревновательного дня на лету: обновляет meetAttempts на всех
 * неделях плана, где они есть (mock meet + финальная тапер-неделя), под выбранную
 * стратегию — без повторного добавления тапера. Не мутирует исходный план.
 * Основание прикидов — `attemptPmRow` недели (плановый ПМ федерации, если задан),
 * иначе pmRow недели: иначе «Обновить прикиды» молча сбрасывало план федерации.
 */
export function refreshMeetAttempts(plan: LMSBuildOutput, strategy: MeetStrategy = 'balanced'): LMSBuildOutput {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return plan;
  let changed = false;
  const weeks = plan.weeks.map((wk) => {
    if (!wk.meetAttempts || wk.meetAttempts.strategy === strategy) return wk;
    const base = computeMeetAttemptsFromPmRow(wk.attemptPmRow ?? wk.pmRow, strategy);
    if (!base) return wk;
    // Авторегуляция применяется к прикидам вместе с тренировочными весами недели.
    // Пересчёт стратегии идёт от немасштабированной базы (attemptPmRow), поэтому
    // множитель, зафиксированный билдером, надо вернуть — иначе «Обновить прикиды»
    // молча откатывало коррекцию режима «Авто» (вес прикидов «прыгал» вверх).
    const mult = wk.attemptAutoRegMult ?? 1;
    const scale1 = (v: number) => Math.round(v * mult * 10) / 10;
    const attempts =
      mult === 1
        ? base
        : {
            ...base,
            lifts: base.lifts.map((l) => ({
              ...l,
              opener: scale1(l.opener),
              second: scale1(l.second),
              third: scale1(l.third),
              target: scale1(l.target),
            })),
          };
    changed = true;
    return { ...wk, meetAttempts: attempts };
  });
  if (!changed) return plan;
  const label =
    strategy === 'aggressive' ? 'агрессивная' : strategy === 'conservative' ? 'консервативная' : 'сбалансированная';
  return {
    ...plan,
    weeks,
    progressionRationale:
      plan.progressionRationale +
      ` 🔄 Прикиды пересчитаны: ${MEET_STRATEGY_PCT_LABEL[strategy] ?? MEET_STRATEGY_PCT_LABEL.balanced} (${label}).`,
  };
}

/**
 * Снимок ПИКОВОЙ по суммарному объёму недели: объём по группам И по упражнениям
 * внутри группы. Общий расчёт для `getPLVolumeLandmarks` и `getPLVolumeBreakdown`,
 * чтобы «сет в группе» и «вклад упражнений» всегда сходились.
 */
function volumeWeekSnapshot(weeks: LMSPlanWeek[]): {
  idx: number;
  groups: Record<string, number>;
  byExercise: Record<string, Record<string, number>>;
} {
  let peakTotal = -1;
  let best: { idx: number; groups: Record<string, number>; byExercise: Record<string, Record<string, number>> } = {
    idx: 0,
    groups: {},
    byExercise: {},
  };
  weeks.forEach((wk, i) => {
    const g: Record<string, number> = {};
    const per: Record<string, Record<string, number>> = {};
    for (const day of wk.days)
      for (const ex of day.exercises) {
        const rawGroup = exEnGroup(ex.group);
        if (!rawGroup) continue;
        // Канонический ключ — тот же, что вернёт computeVolumeLandmarks ('core' → 'abs',
        // 'ПР' → 'legs'): иначе группа пика и разбивка по упражнениям разъезжаются.
        const eg = normMuscle(rawGroup);
        const sets = ex.workSets.reduce((s, ws) => s + ws.sets, 0);
        if (sets <= 0) continue;
        g[eg] = (g[eg] || 0) + sets;
        per[eg] = per[eg] || {};
        per[eg][ex.name] = (per[eg][ex.name] || 0) + sets;
      }
    const total = Object.values(g).reduce((a, b) => a + b, 0);
    if (total > peakTotal) {
      peakTotal = total;
      best = { idx: i, groups: g, byExercise: per };
    }
  });
  return best;
}

/**
 * Агрегация объёма PL-плана по группам мышц и сравнение с volume-landmarks (MEV/MAV/MRV).
 * Берётся пиковая по суммарному объёму неделя (наиболее нагруженная) — «худший случай».
 */
export function getPLVolumeLandmarks(weeks: LMSPlanWeek[], level: string, pedMrvMult = 1): PLVolumeLandmark[] {
  const snap = volumeWeekSnapshot(weeks);
  const peakIdx = snap.idx;
  const peak = snap.groups;
  // Делегируем в канонический движок (единый источник MEV/MAV/MRV по EN-мышцам).
  const rows = computeVolumeLandmarks(peak, level, { labMult: pedMrvMult, peakWeek: peakIdx + 1 });
  return rows.map((r) => {
    const status: PLVolumeLandmark['status'] =
      r.status === 'below_mev'
        ? 'under'
        : r.status === 'optimal'
          ? 'optimal'
          : r.status === 'approaching_mrv'
            ? 'high'
            : 'over';
    return {
      group: r.group,
      muscle: r.label,
      peakWeek: r.peakWeek ?? peakIdx + 1,
      sets: r.sets,
      mev: r.mev,
      mav: r.mav,
      mrv: r.mrv,
      status,
    };
  });
}

export interface PLVolumeExerciseRow {
  group: string; // EN-группа (совпадает с `PLVolumeLandmark.group`)
  exercise: string;
  sets: number; // подходов на пиковой неделе
  sharePct: number; // доля внутри группы, %
}

/**
 * P2-2: разбивка объёма группы ПО УПРАЖНЕНИЯМ на пиковой неделе.
 * Отвечает на вопрос «из-за чего перебор в группе» без введения мелких мышечных
 * групп и новых порогов: сумма строк группы = `sets` строки из `getPLVolumeLandmarks`.
 */
export function getPLVolumeBreakdown(weeks: LMSPlanWeek[]): { peakWeek: number; rows: PLVolumeExerciseRow[] } {
  const snap = volumeWeekSnapshot(weeks);
  const rows: PLVolumeExerciseRow[] = [];
  for (const [group, perExercise] of Object.entries(snap.byExercise)) {
    const total = snap.groups[group] || 0;
    Object.entries(perExercise)
      .sort((a, b) => b[1] - a[1])
      .forEach(([exercise, sets]) => {
        rows.push({
          group,
          exercise,
          sets,
          sharePct: total > 0 ? Math.round((sets / total) * 100) : 0,
        });
      });
  }
  return { peakWeek: snap.idx + 1, rows };
}
/**
 * P2-2 (вариант «а», согласован с пользователем): распределение объёма КОМПОЗИТНЫХ
 * движений по мышцам. Доли — эвристика распределения стимула (не измерение и не
 * методический норматив): соглашение «присед → 60 % квадрицепс / 40 % бицепс бедра»
 * и аналогичные разбивки для жимов/тяг. Сумма долей паттерна всегда = 1, поэтому
 * суммарный объём плана НЕ меняется — меняется только нарезка по мышцам.
 */
const MUSCLE_SPLIT_BY_PATTERN: Record<string, Record<string, number>> = {
  // Присед-семейство: согласованная разбивка 60/40 (квадрицепс / бицепс бедра).
  squat: { quads: 0.6, hamstrings: 0.4 },
  lunge: { quads: 0.6, hamstrings: 0.4 },
  isolation_legs_quad: { quads: 1 },
  isolation_legs_ham: { hamstrings: 1 },
  glute_squat: { glutes: 1 },
  isolation_glutes: { glutes: 1 },
  isolation_calves: { calves: 1 },
  // Тяговое (hinge): становая/РДЛ/гудморнинг/гиперэкстензия — задняя цепь.
  hinge: { hamstrings: 0.45, glutes: 0.3, back: 0.25 },
  // Жимы.
  horizontal_push: { chest: 0.65, triceps: 0.25, delt_front: 0.1 },
  incline_push: { chest: 0.55, delt_front: 0.2, triceps: 0.25 },
  dip_push: { chest: 0.6, triceps: 0.3, delt_front: 0.1 },
  decline_push: { chest: 0.75, triceps: 0.2, delt_front: 0.05 },
  vertical_push: { delt_front: 0.55, triceps: 0.3, delt_mid: 0.15 },
  isolation_chest: { chest: 1 },
  // Тяги.
  horizontal_pull: { back: 0.65, biceps: 0.2, delt_rear: 0.15 },
  vertical_pull: { back: 0.7, biceps: 0.3 },
  isolation_back: { back: 0.7, traps: 0.3 },
  isolation_shoulders: { delt_mid: 0.5, delt_rear: 0.5 },
  isolation_arms: { biceps: 0.5, triceps: 0.5 },
  core: { abs: 1 },
  anti_rotation: { abs: 1 },
  rotation: { abs: 1 },
  carry: { traps: 0.4, forearms: 0.3, back: 0.3 },
};

/** Коарс-фолбэк по группе плана (когда паттерн/мышца не определены). */
const MUSCLE_SPLIT_BY_GROUP: Record<string, Record<string, number>> = {
  chest: { chest: 0.65, triceps: 0.25, delt_front: 0.1 },
  back: { back: 0.7, biceps: 0.3 },
  legs: { quads: 0.6, hamstrings: 0.4 },
  shoulders: { delt_front: 0.4, delt_mid: 0.35, delt_rear: 0.25 },
  arms: { biceps: 0.5, triceps: 0.5 },
  core: { abs: 1 },
};

/**
 * Доли стимула упражнения по МЫШЦАМ (сумма = 1).
 * Порядок: паттерн (пропорции композитов) → точная мышца (`trueMuscleOf`) → коарс-группа.
 */
function muscleSharesFor(ex: {
  name: string;
  group?: string;
  movementPattern?: string;
  targetMuscle?: string;
  type?: string;
}): Record<string, number> {
  const pattern = ex.movementPattern || derivePattern(ex);
  const byPattern = MUSCLE_SPLIT_BY_PATTERN[pattern];
  if (byPattern) return byPattern;
  const m = trueMuscleOf(ex);
  if (m) return { [m]: 1 };
  const coarse = exEnGroup(ex.group);
  if (coarse) {
    const fb = MUSCLE_SPLIT_BY_GROUP[coarse];
    if (fb) return fb;
  }
  return {};
}

const VOL_STATUS_ORDER: Record<PLVolumeLandmark['status'], number> = {
  over: 0,
  high: 1,
  optimal: 2,
  under: 3,
};

/**
 * P2-2: объём пиковой недели в разрезе МЫШЦ (quads/hamstrings/glutes/calves/triceps/
 * delt_front/mid/rear/biceps/back/chest/traps/forearms/abs) с MEV/MAV/MRV по мышце.
 *
 * Композиты раскладываются пропорционально (`MUSCLE_SPLIT_BY_PATTERN`), поэтому
 * Σ по мышцам ≈ объём плана: локальный перебор (например, бицепс бедра) виден,
 * а общая нагрузка не «размножается». Дроби округляются до 0.1 сета.
 */
export function getPLVolumeLandmarksByMuscle(weeks: LMSPlanWeek[], level: string, pedMrvMult = 1): PLVolumeLandmark[] {
  const snap = volumeWeekSnapshot(weeks);
  const peak = weeks[snap.idx];
  const byMuscle: Record<string, number> = {};
  if (peak) {
    for (const day of peak.days)
      for (const ex of day.exercises) {
        const sets = ex.workSets.reduce((s, ws) => s + ws.sets, 0);
        if (sets <= 0) continue;
        for (const [muscle, share] of Object.entries(muscleSharesFor(ex))) {
          byMuscle[muscle] = (byMuscle[muscle] || 0) + sets * share;
        }
      }
  }
  const rows: PLVolumeLandmark[] = [];
  for (const [muscle, raw] of Object.entries(byMuscle)) {
    const sets = Math.round(raw * 10) / 10;
    if (sets <= 0) continue;
    const lm = getVolumeLandmarks(level, muscle);
    if (!lm) continue; // мышца без порогов в базе — не выдумываем
    const mrv = pedMrvMult ? Math.round(lm.mrv * pedMrvMult) : lm.mrv;
    const st = checkVolumeStatus(sets, { ...lm, mrv });
    const status: PLVolumeLandmark['status'] =
      st === 'below_mev' ? 'under' : st === 'optimal' ? 'optimal' : st === 'approaching_mrv' ? 'high' : 'over';
    rows.push({
      group: muscle,
      muscle: MUSCLE_LABEL_RU[muscle] || muscle,
      peakWeek: snap.idx + 1,
      sets,
      mev: lm.mev,
      mav: lm.mav,
      mrv,
      status,
    });
  }
  rows.sort((a, b) => VOL_STATUS_ORDER[a.status] - VOL_STATUS_ORDER[b.status] || b.sets - a.sets);
  return rows;
}
