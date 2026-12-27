/**
 * support-plan/types.ts — ЕДИНСТВЕННЫЙ файл типов для движка поддержки.
 * Содержит все типы CalculatorState, CalculatorResult, PlanResult и утилиты.
 * Заменяет support-calculator.types.ts и типы из support-plan-engine.ts.
 */

import { SUPPORT_CATALOG_DATA, DEFAULT_DOSAGES } from '../../data/support-database';
import type { SupportCatalogEntry } from '../../data/support-catalog-data';
import type { SupportStack } from '../../data/support-stacks-types';
import type { TzSpecResult } from '../risk-engine-tz-spec';
import type { NutrientCoverage } from '../support-diet-coverage.engine';
import { canonId } from './shared-constants';
// 26 сен 2026 (E0.1/E0.2): лимиты нутриентов — единственный источник `support-limits`.
import { NUTRIENT_LIMITS_V2, resolveNutrient } from '../support-limits';

// ═══════════════════════════════════════════════════════════════
//  БАЗОВЫЕ ТИПЫ
// ═══════════════════════════════════════════════════════════════

export type Sex = 'male' | 'female';
// 'trt'/'fertility' — значения, которые пишет UI-селектор фаз (AutoCalculator);
// 'base' — легаси-псевдоним TRT из hydrateState (профиль 'baseline' → 'base').
export type CoursePhase = 'course' | 'bridge' | 'pct' | 'base' | 'trt' | 'fertility';
export type PowerLevel = 'basic' | 'mid' | 'max' | 'boost';

// ─── Block 1: User Profile ───
export interface UserProfileData {
  name?: string;
  weight: number;
  age: number;
  sex: Sex;
  height?: number;
  bodyfat?: number;
  workoutsPerWeek: number;
  avgWorkoutMinutes: number;
  sleepHours: number;
  stressLevel: number;
  smoker: boolean;
  alcohol: 'never' | 'rare' | 'sometimes' | 'regular';
  caffeineMg: number;
}

// ─── Block 2: Neuro Status ───
export interface NeuroStatusData {
  dopamineScore: number;
  serotoninScore: number;
  gabaBalance: 'balance' | 'overexcited' | 'inhibited';
  memoryIssues: boolean;
  focusIssues: boolean;
  slowThinking: boolean;
  coordinationIssues: boolean;
  aggressionScore: number;
  headaches: boolean;
  weatherDependent: boolean;
  sleepQuality: 'good' | 'fair' | 'poor';
}

// ─── Block 3: Course Phase & Pharma Stack ───
export interface AASEntry {
  id: string;
  doseMgWeek: number;
  weeks: number;
  startWeek?: number;
  endWeek?: number;
}
export interface PharmaStackData {
  phase: CoursePhase;
  aas: AASEntry[];
  hasGH: boolean;
  hasIGF: boolean;
  hasInsulin: boolean;
  hasHCG: boolean;
  hasAI: boolean;
  hasCaber: boolean;
  hasSERM: boolean;
  hasSARMs: boolean;
  hasMGF: boolean;
  hasGLP1: boolean;
  // Дозировки PED (вводятся в AutoCalculator)
  ghIU?: number; // ГР в МЕ/день
  insulinIU?: number; // Инсулин в МЕ/день
  igfMcg?: number; // IGF-1 LR3 в мкг/день
  clenMcg?: number; // Кленбутерол в мкг/день
  t3Mcg?: number; // Т3 (лиотиронин) в мкг/день
}

// ─── Block 4: Goals & Cycle ───
export interface GoalsData {
  healthMaintenance: boolean;
  competitionPrep: boolean;
  sleepRecovery: boolean;
  lipidCorrection: boolean;
  bloodThinning: boolean;
  liverDetox: boolean;
  bpControl: boolean;
  trainingCycle: 'mass' | 'cut' | 'maintenance' | 'endurance';
  cycleWeeks: number;
  previousCycles: number;
  timeSinceLastCycle: string;
}

// ─── Block 5: Hepatobiliary ───
export interface HepatobiliaryData {
  altAstElevation: string;
  ggtElevation: string;
  bilirubinElevation: string;
  fattyLiver: boolean;
  cholecystitis: boolean;
  alcoholHistory: string;
}

// ─── Block 6: Urinary ───
export interface UrinaryData {
  creatinineElevation: string;
  ureaElevation: string;
  proteinuria: boolean;
  nephrotoxicDrugs: boolean;
  hypertension: boolean;
  diabetes: boolean;
  urinationPattern: string;
}

// ─── Block 7: Cardiovascular ───
export interface CardiovascularData {
  bpStage: string;
  heartRate: number;
  ldlElevation: string;
  hdlLow: boolean;
  triglycerides: string;
  hctElevation: string;
  previousCVD: boolean;
  familyCVD: boolean;
}

// ─── Block 8: ODA ───
export interface ODAData {
  jointPain: string;
  ligamentIssues: boolean;
  backPain: boolean;
  injuries: string[];
}

// ─── Block 9: Lab Monitoring (3 slices, 4 panels) ───
export interface LabSlice {
  date: string;
  panelSex: Record<string, string>;
  panelBiochem: Record<string, string>;
  panelHematology: Record<string, string>;
  panelThyroid: Record<string, string>;
  panelLipid: Record<string, string>;
  panelIron: Record<string, string>;
  panelVitamin: Record<string, string>;
  panelCardiac: Record<string, string>;
  panelCoagulation: Record<string, string>;
  panelInflammatory: Record<string, string>;
  panelAdrenal: Record<string, string>;
  panelMineral: Record<string, string>;
  panelTumor: Record<string, string>;
  panelUrinalysis: Record<string, string>;
  /**
   * Единицы бланка (проход 106): панель → маркер → единица («пмоль/л», «pg/mL»).
   * Необязательно: у старых записей единицы нет, и читаются они прежней догадкой
   * (с пометкой «единица не указана»).
   */
  units?: Record<string, Record<string, string>>;
}

export interface LabPanelData {
  preCourse: LabSlice | null;
  midCourse: LabSlice | null;
  postPCT: LabSlice | null;
  fullPanel: LabSlice | null;
}

// ─── Block 10: Integrated Risk ───
export type RiskSystemId =
  'cardio' | 'hepatic' | 'renal' | 'neuro' | 'endocrine' | 'hematologic' | 'reproductive' | 'musculoskeletal';
export interface MechanismDetail {
  id: number;
  name: string;
  contribution: number;
  active: boolean;
  triggers: string[];
  mechId?: string;
  weight?: number;
  m_i?: number;
  E_i?: number;
  k_used?: number;
  q_label?: string;
}
export interface SystemRisk {
  id: RiskSystemId;
  label: string;
  icon: string;
  rawScore: number;
  afterSupport: number;
  mechanisms: MechanismDetail[];
}

// ─── Block 11: Nutrition ───
export interface NutritionData {
  calories: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  waterL: number;
  saltIntake: string;
  omega3: boolean;
  fiberG: number;
  proteinGPerKg: number;
  sodiumMg: number;
  potassiumMg: number;
  /** Опция «учёт принятых добавок»: что пользователь уже принимает (из профиля nutrition.currentSupplements) */
  takenSupplements?: Array<{ id: string; doseMg: number }>;
  /**
   * Препараты из профиля (`he_profile_v2` → `nutrition.currentMedications`):
   * id или название. Нужны DDI-контуру: без них class-правила
   * (`@anticoagulant`, `@ssri`, `@nsaid`) в плане не срабатывают.
   */
  currentMedications?: Array<{ id?: string; name?: string } | string>;
}

// ─── Block 12: Medical Contraindications ───
export interface ContraindicationsData {
  allergies: string;
  hasCVD: boolean;
  hasThrombophilia: boolean;
  hasGI: boolean;
  hasProstateIssues: boolean;
  hasDiabetes: boolean;
  hasEpilepsy: boolean;
  hasMentalIllness: boolean;
  hasLiverDisease: boolean;
  hasKidneyDisease: boolean;
}

// ─── Block 13: Negative Experience Journal ───
export interface NegativeExperience {
  substanceId: string;
  symptom: string;
  comment: string;
}
export interface ExperienceJournal {
  positive: Array<{ substanceId: string; marker: string; comment: string }>;
  negative: NegativeExperience[];
}

// ─── Epicrisis / Pharmacological History ───
export interface EpicrisisData {
  pastGyno: boolean;
  pastLibidoDrop: boolean;
  pastHctSpike: boolean;
  pastLiverIssues: boolean;
  pastKidneyIssues: boolean;
}

// ─── Toxic Load & Detox ───
export interface ToxicLoadData {
  hazardousWork: boolean;
  regularNSAIDs: boolean;
  otherHeavyDrugs: boolean;
  bowelFrequency: 'regular' | 'constipation';
}

// ─── Dental / Mineral ───
export interface DentalData {
  bleedingGums: boolean;
  looseTeeth: boolean;
  nightGrinding: boolean;
  boneFractures: boolean;
  cramps: boolean;
}

// ─── Genetic Polymorphisms ───
export interface GeneticData {
  cyp19a1: 'high' | 'normal' | 'unknown';
  srd5a2: 'hypersensitive' | 'normal' | 'unknown';
  arSensitivity: 'high' | 'normal' | 'low' | 'unknown';
  mthfr: 'c677t' | 'normal' | 'unknown';
  /** HFE (гемохроматоз) — из профиля health.genetics; влияние: железо противопоказано */
  hfe?: 'c282y' | 'h63d' | 'normal' | 'unknown';
}

// ─── GI Tract / Microbiome ───
export interface GIData {
  bloating: boolean;
  heartburn: boolean;
  diarrhea: boolean;
  constipation: boolean;
  diagnosedIBS: boolean;
  enzymeSupport: boolean;
  probioticUse: boolean;
}

// ─── Psychological Dependence ───
export interface PsychData {
  fearOfLoss: number;
  mirrorObsession: number;
  apathyOffCycle: number;
}

// ─── Injection Zone Monitoring ───
export interface InjectionData {
  glutes: string;
  quads: string;
  delts: string;
  localAreas: string;
}

/**
 * Перекрытие флага ответом из анализов (проход 105). Анализы главнее анкеты: флаг
 * берётся из значения, но само перекрытие запоминается, чтобы интерфейс показал оба
 * числа — «по анализам «умеренно» (АЛТ 85, предел <40), в анкете было «норма»». Без
 * этой записи ответ пользователя исчезал без следа.
 */
export interface LabFlagOverride {
  /** Путь поля состояния: `hepatobiliary.altAstElevation`, `cardio.hdlLow`, … */
  field: string;
  /** Человеческое имя: «АЛТ/АСТ», «ЛПВП», … */
  title: string;
  /** Как ответил пользователь (текстом: покрывает и enum-флаги, и булевы). */
  manual: string;
  /** Что вышло по анализам. */
  lab: string;
  /** Маркер, по которому посчитано. */
  marker: string;
  /** Значение из бланка. */
  value: number;
  /** Предел, с которым сравнивали: «<40», «≥1» и т. п. */
  limit: string;
}

// ─── Complete Calculator State ───
export interface CalculatorState {
  profile: UserProfileData;
  neuro: NeuroStatusData;
  pharma: PharmaStackData;
  goals: GoalsData;
  hepatobiliary: HepatobiliaryData;
  urinary: UrinaryData;
  cardio: CardiovascularData;
  oda: ODAData;
  labs: LabPanelData;
  nutrition: NutritionData;
  contraindications: ContraindicationsData;
  journal: ExperienceJournal;
  epicrisis: EpicrisisData;
  toxicLoad: ToxicLoadData;
  dental: DentalData;
  genetics: GeneticData;
  gi: GIData;
  psych: PsychData;
  injection: InjectionData;
  powerLevel: PowerLevel;
  courseWeek?: number;
  /** Что авто-вывод из анализов перекрыл в анкете (проход 105) — для показа обоих значений. */
  labFlagOverrides?: LabFlagOverride[];
  /**
   * Ответы анкеты до авто-вывода (проход 105): только те блоки, что реально были
   * сохранены. Нужны, чтобы при смене бланка перекрытие считалось от ответа
   * пользователя, а не от предыдущего значения из анализов.
   */
  labFlagBaseline?: Partial<CalculatorState>;
  boostEnabled?: boolean;
  jointMode?: boolean;
  reproMode?: boolean;
  neuroMode?: boolean;
  /**
   * Опции подбора (opt-in, UI — карточка «⚙️ Опции подбора» в AutoCalculator):
   *  - diaryLabs: авто-подстановка свежих анализов из дневника лаборатории;
   *  - dietAware: учёт уже принимаемых добавок (перекрытие доз);
   *  - geneticsOn: корректировка плана по генетическим маркерам (MTHFR/HFE);
   *  - dietCoverage: пометки «покрыто питанием» по дневнику (позиции не удаляются).
   */
  options?: { diaryLabs?: boolean; dietAware?: boolean; geneticsOn?: boolean; dietCoverage?: boolean };
  symptoms?: string[];
  healthConditions?: string[];
}

// ═══════════════════════════════════════════════════════════════
//  OUTPUT: CalculatorResult (результат движка)
// ═══════════════════════════════════════════════════════════════

export interface SynergyRecommendation {
  candidateId: string;
  candidateName: string;
  synergiesWith: string[];
  synergyScore: number;
  newSystemCoverage: number;
  totalSystemCoverage: number;
  reason: string;
  effect: string;
  severity: string;
}

/**
 * Предупреждение о превышении предела по веществу плана.
 *
 * Один контракт движок → `PlanResult` → UI/сохранённые планы. `limitKind`
 * обязателен для честной вёрстки: `SafeLevel` (железо) — это НЕ UL, и
 * подписывать его «превышение UL» нельзя (см. `support-limits.ts`).
 */
export interface UlWarning {
  substanceId: string;
  /** Доза, по которой сработало предупреждение (единица реестра: мг/мкг). */
  currentDoseMg: number;
  /** Предел реестра в той же единице. */
  ulMg: number;
  percentUL: number;
  risk: string;
  recommendation: string;
  /** Доза после UL-капа (единица реестра); нет, если дозу не капали. */
  appliedDoseMg?: number;
  limitKind?: 'UL' | 'SafeLevel' | 'ClinicalGuidance' | 'NotEstablished';
}

export interface CalculatorResult {
  risk: { systems: SystemRisk[]; overallRaw: number; overallAfterSupport: number; timestamp: string };
  schedule: ScheduleItem[];
  selectedSubstances: string[];
  /**
   * Процедуры, включённые в расчёт «с поддержкой» (id из PROCEDURE_DB:
   * `erythrocytapheresis` / `phlebotomy`). UI пишет их в `he_support_risk.procedures`,
   * чтобы вкладка «Риски» и карточка анализов считали тот же состав поддержки.
   */
  procedures?: string[];
  jointSubs?: string[];
  neuroSubs?: string[];
  synergyIdsUsed: SynergyId[];
  titrationApplied: Record<string, number>;
  /**
   * Множители лаб-ступеней (id → factor) из моста ТЗ (`computeTierAdjustments`).
   * Одна карта на все поверхности: карточка, расписание и дозы приёма.
   */
  titrationFactors?: Map<string, number>;
  /**
   * Замечания безопасности по конкретному веществу (block-DDI, противопоказание).
   * Вещество НЕ удаляется из плана (это решение пользователя/врача), но карточка
   * и строка расписания обязаны его показать.
   */
  safetyFlags?: Record<string, string[]>;
  /**
   * Что отбросила обрезка плана: лимит уровня, сколько кандидатов было, сколько
   * осталось. Без этого «28 позиций» выглядели как весь план.
   */
  planTrim?: { limit: number; candidates: number; shown: number };

  labDeltas: LabDelta[];
  overallRiskBefore: number;
  overallRiskAfter: number;
  contraindicationAlerts: string[];
  negativeBlocks: string[];
  comparisonBeforeAfter: { system: string; before: number; after: number }[];
  timeline?: TimelineWeekData[];
  peakWeek?: number;
  selectedWeekRaw?: number;
  selectedWeekAfter?: number;
  synergyRecommendations?: SynergyRecommendation[];
  boostAdded?: string[];
  /** Сырой результат механизм-ориентированной модели (TzSpecResult) для отображения в UI */
  tzSpecResult?: TzSpecResult | null;
  timestamp: string;
  /** Нутрициологические предупреждения */
  depletionWarnings?: Array<{
    depleter: string;
    depleted: string;
    mechanism: string;
    severity: string;
    recommendation: string;
  }>;
  ulWarnings?: UlWarning[];
  dailyLoad?: Record<string, { totalMg: number; contributors: string[]; hasUL: boolean; ulMg?: number }>;
  /**
   * Фазовые назначения — вещества, автоматически добавленные движком
   * calculateSupportTZ на основе контекста курса/препаратов по чётким
   * клиническим правилам (ХГЧ при ААС, AI при тестостероне → ароматизация,
   * каберголин при прогестагенных ААС, нефро/гепатопротекция при tren/oral 17α).
   * Это «потерянная» логика, которая раньше не отображалась в UI калькулятора.
   */
  phaseAssignedDrugs?: Array<{
    id: string;
    reason: string;
    trigger: string;
    category: string;
    /** Rx-статус вещества (медицинское обрамление; логика/дозы не меняются). */
    rx?: boolean;
    prescriptionOnly?: boolean;
  }>;
  protocolWarnings?: string[];
  /**
   * Честность расчёта риска (аудит 2026-11, P0):
   *  'ok' | 'partial' | 'no_data'. 'no_data' = препараты курса не смоделированы,
   *  цифры риска НЕ валидны (раньше в этом случае подставлялся `drugName:'none'`
   *  и получался риск 0 / «покрытие 100%»).
   */
  riskStatus?: 'ok' | 'partial' | 'no_data';
  /** Препараты курса без механизм-профиля — их вклад в риск = 0. */
  unmodeledDrugs?: string[];
  /** Вещества поддержки без механизмов ТЗ — в покрытии не участвуют. */
  unmappedSupport?: string[];
  /**
   * Вещества поддержки, чьи механизмы выведены из каталога (`mech-map`
   * deriveFromCatalog, q='C', k ≤ 0.12): покрытие есть, но оно оценочное —
   * UI обязан подписать это, а не выдавать за доказательную базу.
   */
  derivedSupport?: string[];
  /**
   * Реальное покрытие механизмов: доля механизмов риска (raw > 0), закрытых
   * поддержкой (k_used > 0). НЕ путать с `overallRiskAfter` /
   * `100 − overallRiskAfter` (см. `coveragePercent` в PlanResult).
   */
  mechanismCoverage?: { covered: number; total: number; percent: number };
}

export interface TimelineWeekData {
  week: number;
  activeDrugs: string[];
  drugConcentrations: Record<string, number>;
  organPercents: Record<string, number>;
  organAfterPercents: Record<string, number>;
  overallRaw: number;
  overallAfter: number;
}

// ─── Schedule ───
export type TimeBlock = 'morning' | 'afternoon' | 'evening';
export interface ScheduleItem {
  substanceId: string;
  name: string;
  dose: string;
  timeBlock: TimeBlock;
  instructions: string;
  synergyGroup?: SynergyId;
}

// ─── Lab Deltas ───
// Проход 139: `panel` — из какой панели бланка строка. Без него «Glucose» крови и
// мочи были бы одной строкой и одним React-ключом в карточке.
export interface LabDelta {
  marker: string;
  panel?: string;
  /** Значения по бланкам в каноне, со знаком границы бланка («>1000») — проход 156. */
  sliceValues: (string | undefined)[];
  /**
   * Динамика, которую доказывают записи.
   *
   * `stable` — сравнение не показало изменения (или сравнивать нечего: одна точка).
   * `improving` / `worsening` — сторона доказана; `critical` — ещё и величина (нужны
   * два точных числа). `changed` — записи доказывают изменение, но шкалы, которая
   * говорит «хуже или лучше», нет. `unproven` — в бланке граница, и ни сторона, ни
   * величина не доказаны: «>1000 → 2000» (проход 156).
   */
  trend: 'stable' | 'improving' | 'worsening' | 'critical' | 'changed' | 'unproven';
  unit?: string;
}

// ─── Synergy_ID Groups ───
export type SynergyId =
  | 'HEPATIC_GSH'
  | 'HEPATIC_BILE'
  | 'CARDIO_LIPID'
  | 'CARDIO_BP'
  | 'CARDIO_ANTIAGG'
  | 'RENAL_PROTECT'
  | 'NEURO_DOPAMINE'
  | 'NEURO_GABA'
  | 'NEURO_SEROTONIN'
  | 'IMMUNE'
  | 'ANTIOXIDANT'
  | 'METHYLATION'
  | 'BONE_JOINT'
  | 'ENDOCRINE'
  | 'LIVER_DETOX'
  | 'MAGNESIUM'
  | 'ZINC'
  | 'OMEGA3'
  | 'VITAMIN_D'
  | 'VITAMIN_B';

export const SYNERGY_ID_LABELS: Record<SynergyId, string> = {
  HEPATIC_GSH: 'Глутатион',
  HEPATIC_BILE: 'Желчеотток',
  CARDIO_LIPID: 'Липиды',
  CARDIO_BP: 'Давление',
  CARDIO_ANTIAGG: 'Антиагреганты',
  RENAL_PROTECT: 'Нефро',
  NEURO_DOPAMINE: 'Дофамин',
  NEURO_GABA: 'ГАМК',
  NEURO_SEROTONIN: 'Серотонин',
  IMMUNE: 'Иммунитет',
  ANTIOXIDANT: 'Антиоксиданты',
  METHYLATION: 'Метилирование',
  BONE_JOINT: 'Кости/суставы',
  ENDOCRINE: 'Эндокринная',
  LIVER_DETOX: 'Детокс печени',
  MAGNESIUM: 'Магний',
  ZINC: 'Цинк',
  OMEGA3: 'Омега-3',
  VITAMIN_D: 'D3',
  VITAMIN_B: 'B-комплекс',
};

export const SYNERGY_ID_SUBSTANCES: Record<SynergyId, string[]> = {
  HEPATIC_GSH: ['nac', 'alpha_lipoic', 'tudca'],
  HEPATIC_BILE: ['tudca', 'artichoke', 'bile_acids'],
  CARDIO_LIPID: ['omega3', 'coq10', 'bergamot', 'red_yeast'],
  CARDIO_BP: ['telmisartan', 'nebivolol', 'magnesium'],
  CARDIO_ANTIAGG: ['aspirin', 'nattokinase', 'bromelain'],
  RENAL_PROTECT: ['astragalus', 'celery_extract', 'potassium'],
  NEURO_DOPAMINE: ['tyrosine', 'l_dopa', 'vitamin_b6', 'magnesium'],
  NEURO_GABA: ['glycine', 'theanine', 'magnesium', 'gaba'],
  NEURO_SEROTONIN: ['x5htp', 'vitamin_b6', 'magnesium', 'omega3'],
  IMMUNE: ['vitamin_c', 'zinc', 'vitamin_d3', 'probiotics'],
  ANTIOXIDANT: ['alpha_lipoic', 'vitamin_c', 'vitamin_e', 'glutathione'],
  METHYLATION: ['betaine', 'folate', 'vitamin_b12', 'vitamin_b6'],
  BONE_JOINT: ['vitamin_d3', 'vitamin_k2', 'calcium', 'magnesium', 'boron'],
  ENDOCRINE: ['zinc', 'magnesium', 'vitamin_d3', 'boron', 'ashwagandha'],
  LIVER_DETOX: ['nac', 'milk_thistle', 'alpha_lipoic', 'selenium'],
  MAGNESIUM: ['magnesium'],
  ZINC: ['zinc'],
  OMEGA3: ['omega3'],
  VITAMIN_D: ['vitamin_d3'],
  VITAMIN_B: ['vitamin_b12', 'vitamin_b6', 'folate'],
};

export const TITRATION_RULES: Record<string, { doses: number[]; conditions: string[] }> = {
  telmisartan: { doses: [40, 80], conditions: ['BP>130/80 (Rx — врач)', 'BP>140/90 (Rx — врач, макс. 80 мг/сут)'] },
  nebivolol: {
    doses: [2.5, 5, 7.5],
    conditions: ['ЧСС>80 + АД (Rx — врач)', 'ЧСС>90 (Rx — врач)', 'ЧСС>100 (Rx — врач)'],
  },
  anastrozole: {
    doses: [0.25, 0.5, 1.0],
    conditions: [
      'E2>45 пг/мл при высокой ароматизации (Rx — врач)',
      'E2>60 пг/мл (0.5 мг/нед, Rx)',
      'E2>80 пг/мл (0.5 мг 2р/нед, Rx)',
    ],
  },
  cabergoline: {
    doses: [0.25, 0.5],
    conditions: ['Пролактин>25 нг/мл подтверждённый (0.25 мг/нед, Rx)', 'Пролактин>40 нг/мл (0.25 мг 2р/нед, Rx)'],
  },
};

/**
 * Нутриенты, дозу которых `applyTitration` капает по UL реестра.
 * Список общий: карточка/расписание (`buildSubstances`) обязаны показать
 * ровно ту дозу, которая уйдёт в приём, иначе цинк 60 мг при UL 40 стоит на
 * экране, а в плане уже 40. B6/P5P сюда НЕ входят: их превышение остаётся
 * предупреждением, а не молчаливым капом (решение прохода 13).
 */
export const PLAN_DOSED_NUTRIENTS = [
  'magnesium',
  'zinc',
  'vitamin_d3',
  'selenium',
  'vitamin_c',
  'omega3',
  'alpha_lipoic',
  'coq10',
  'glycine',
  'potassium',
] as const;

// ═══════════════════════════════════════════════════════════════
//  PLAN TYPES (из support-plan-engine.ts)
// ═══════════════════════════════════════════════════════════════

export interface PlanSubstance {
  id: string;
  name: string;
  doseMg: number;
  doseDisplay: string;
  timing: string;
  category: string[];
  tier: string;
  targetSystems: string[];
  comment: string;
  mechanismReason: string;
  fromJoint: boolean;
  fromBoost: boolean;
  fromNeuro: boolean;
  kind?: 'lifestyle' | 'mineral' | 'supplement' | 'medicine' | 'doctor_only';
  priority?: number;
  brandName?: string;
  /**
   * Пометка позиции (например «🍽 покрыто питанием» из опции `dietCoverage`).
   * Позиция при этом остаётся в плане — решение за пользователем.
   */
  note?: string;
  /**
   * Замечание безопасности (block-DDI или противопоказание). Не удаляет позицию:
   * снять препарат может только пользователь/врач, но карточка обязана сказать
   * «⛔ несовместимо» рядом с дозой.
   */
  safetyNote?: string;
  /**
   * Доказательная база дозы, если она есть в реестрах: уровень (`support-dosing`)
   * и ссылки (`EVIDENCE_DOSAGES.references`). Нет записи — поля нет, а не «A».
   */
  evidence?: { level?: string; refs?: string[] };
  /**
   * Доза — формула приложения, а не назначение врача (кардио/ИИ/каберголин).
   * Показывается рядом с числом, чтобы «40 мг» не читалось как рецепт.
   */
  doseDisclaimer?: string;
  /** Rx — только по назначению врача (из `getSupportMedicalMeta`). */
  prescriptionOnly?: boolean;
  /** Медицинское обрамление вещества (показание/противопоказания/мониторинг/источник). */
  medicalFields?: {
    indication?: string;
    contraindications?: string;
    monitoring?: string;
    evidence?: string;
    source?: string;
    disclaimer?: string;
  };
  /** Полный медицинский текстовый блок (доза/схема + обрамление). */
  medicalSummary?: string;
}

export interface PlanMechanism {
  mechKey: string;
  mechLabel: string;
  systemLabel: string;
  substances: string[];
  riskBefore: number;
  riskAfter: number;
  /**
   * Механизм закрыт поддержкой (k > 0, как в `mechanismCoverageOf`).
   * Не покрытые механизмы попадают в `uncoveredMechanisms` и подписываются в UI.
   */
  covered?: boolean;
  /** Лучший уровень доказательности среди веществ, покрывающих механизм (A/B/C). */
  confidence?: string;
}

export interface PlanResult {
  substances: PlanSubstance[];
  dosages: Record<string, { mg: number; timing: string }>;
  schedule: Array<{
    timeBlock: string;
    substances: Array<{ id: string; name: string; dose: string; instructions: string }>;
  }>;
  systems: Record<string, { raw: number; net: number; mechanisms: string[] }>;
  mechanisms: PlanMechanism[];
  /**
   * `100 − остаточный риск`. Историческое имя: это НЕ покрытие механизмов.
   * Не подписывать как «покрытие» (см. `mechanismCoverage`).
   */
  coveragePercent: number;
  /**
   * Реальное покрытие: доля механизмов, которые дают риск в этом курсе
   * (`raw > 0`), закрытых поддержкой (`k_used > 0`). Именно эту величину
   * можно называть «покрытием механизмов».
   */
  mechanismCoverage?: { covered: number; total: number; percent: number };
  synergyComment: string;
  monitoring: string[];
  specialInstructions: string[];
  riskDynamics: Array<{ system: string; before: number; after: number; mechanisms: PlanMechanism[] }>;
  overallRiskBefore: number;
  overallRiskAfter: number;
  labFindings: LabFinding[];
  /** Флаги, которые авто-вывод перекрыл в анкете (проход 105): показываем оба значения. */
  labFlagOverrides: LabFlagOverride[];
  uncoveredMechanisms: Array<{ mechKey: string; mechLabel: string; systemLabel: string; risk: number }>;
  coverageGaps: Array<{ system: string; label: string; raw: number; net: number; gapPercent: number }>;
  weekScale: number;
  stackRecommendations: StackRecommendation[];
  conflicts: Array<{
    a: string;
    b: string;
    aName: string;
    bName: string;
    effect: string;
    severity: string;
    mechanism: string;
    separationAdvice: string;
  }>;
  riskBreakdown: Record<string, string[]>;
  /**
   * Честность расчёта риска (прокидывается из `CalculatorResult`):
   * `partial`/`no_data` — часть препаратов курса не смоделирована (вклад 0),
   * `derivedSupport` — вещества поддержки с ОЦЕНОЧНЫМИ механизмами каталога.
   * Без этих полей «Риск X% → Y%» в шеринге/отчётах читается как доказанный.
   */
  riskStatus?: 'ok' | 'partial' | 'no_data';
  unmodeledDrugs?: string[];
  derivedSupport?: string[];
  /** Нутрициологические данные */
  depletionWarnings?: Array<{
    depleter: string;
    depleterName: string;
    depleted: string;
    depletedName: string;
    mechanism: string;
    severity: string;
    recommendation: string;
  }>;
  /**
   * Превышения UL по ФАКТИЧЕСКИМ дозам плана (не по типовой дозе каталога).
   * `currentDoseMg` — расчётная доза до капа, `appliedDoseMg` — что попало в план
   * после UL-капа. Раньше движок их считал, но экран плана не показывал.
   */
  ulWarnings?: UlWarning[];
  cumulativeLoad?: Array<{
    nutrientId: string;
    nutrientName: string;
    totalMg: number;
    ulMg?: number;
    percentUL?: number;
    isOverUL: boolean;
    contributors: string[];
  }>;
  pillBurden?: {
    totalSubstances: number;
    estimatedPillsPerDay: number;
    morningPills: number;
    afternoonPills: number;
    eveningPills: number;
    feasibility: string;
    message: string;
  };
  /** Mandatory-назначения (hCG, AI, caber, TUDCA, NAC и т.д.) */
  phaseAssignedDrugs?: Array<{
    id: string;
    reason: string;
    trigger: string;
    category: string;
    rx?: boolean;
    prescriptionOnly?: boolean;
  }>;
  protocolWarnings?: string[];
  /** D1 (audit): ошибка расчёта — честный сигнал для UI (тост/баннер), не только console.error. */
  error?: string;
  /** Опции подбора: заметки генетики/учёта рациона (пусто — опции выключены). */
  optionNotes?: string[];
  /**
   * 🍽 «Рацион покрывает вещество» (опция `dietCoverage`): что дневник уже
   * закрывает. `runSupportUnified` ВСЕГДА возвращает массив; пустой — опция
   * выключена (план прежний, байт-в-байт). Необязательность в типе — только
   * ради старых литералов `PlanResult` в UI-фолбэках (`SupportScreen.tsx`).
   */
  dietCoverageNotes?: string[];
  /**
   * Покрытие нутриентов рационом по нормам EFSA DRV (для показа процентов в UI).
   * `runSupportUnified` всегда возвращает массив; пустой — опция выключена.
   */
  dietCoverage?: NutrientCoverage[];
  /**
   * Что отбросила обрезка плана (E6): лимит уровня, число кандидатов, сколько
   * показано. `undefined` — обрезки не было или движок старый.
   */
  planTrim?: { limit: number; candidates: number; shown: number };
}

export interface LabFindingSub {
  id: string;
  name: string;
  dose: string;
  reasoning: string;
  tier: 'base' | 'first' | 'second' | 'third';
  priority?: number;
  brandName?: string;
}

export interface LabFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  system: string;
  systemLabel: string;
  title: string;
  status: 'active' | 'escalated' | 'blocked' | 'covered';
  substances: LabFindingSub[];
  escalation: string;
  monitoring: string;
  conflicts: string[];
}

export interface StackRecommendation {
  stack: SupportStack;
  score: number;
  coveragePercent: number;
  coveredSystems: string[];
  coveredMechanisms: string[];
  synergyBonus: number;
  wasteSubstances: string[];
  reason: string;
}

// ═══════════════════════════════════════════════════════════════
//  МЕТАДАННЫЕ СИСТЕМ (RU)
// ═══════════════════════════════════════════════════════════════

export const SYSTEM_LABELS_RU: Record<string, { name: string; emoji: string }> = {
  cardio: { name: 'Сердечно-сосудистая', emoji: '❤️' },
  hepatic: { name: 'Печень', emoji: '🫁' },
  renal: { name: 'Почки', emoji: '💧' },
  neuro: { name: 'Нервная система', emoji: '🧠' },
  endocrine: { name: 'Эндокринная', emoji: '⚖️' },
  hematologic: { name: 'Кроветворная', emoji: '🩸' },
  reproductive: { name: 'Репродуктивная', emoji: '💪' },
  musculoskeletal: { name: 'ОДА / Мышцы', emoji: '🦴' },
  cns: { name: 'Нервная система', emoji: '🧠' },
};

export const SYS_ORDER: RiskSystemId[] = [
  'cardio',
  'hepatic',
  'renal',
  'neuro',
  'endocrine',
  'hematologic',
  'reproductive',
  'musculoskeletal',
];

// ═══════════════════════════════════════════════════════════════
//  УТИЛИТЫ
// ═══════════════════════════════════════════════════════════════

export function clamp(v: number, lo = 0, hi = 100): number {
  return Math.min(hi, Math.max(lo, v));
}

export function sysName(sys: string): string {
  return SYSTEM_LABELS_RU[sys]?.name || SYSTEM_LABELS_RU[sys === 'cns' ? 'neuro' : sys]?.name || sys;
}

export function sysEmoji(sys: string): string {
  return SYSTEM_LABELS_RU[sys]?.emoji || SYSTEM_LABELS_RU[sys === 'cns' ? 'neuro' : sys]?.emoji || '📌';
}

export function catalogEntry(id: string): SupportCatalogEntry | null {
  return (
    SUPPORT_CATALOG_DATA[id] || SUPPORT_CATALOG_DATA[id.toUpperCase()] || SUPPORT_CATALOG_DATA[id.toLowerCase()] || null
  );
}

export function defaultDosage(id: string): { mg: number; timing: string } | undefined {
  // Канонизация id: алиасы (telmi→telmisartan, udca→tudca, l_theanine→theanine…)
  // хранят дозу под каноническим id — без канонизации доза терялась.
  const cid = canonId(id);
  return DEFAULT_DOSAGES[cid] || DEFAULT_DOSAGES[id];
}

// ═══════════════════════════════════════════════════════════════
//  НУТРИЦИОЛОГИЧЕСКИЕ КОНСТАНТЫ (UL, depletion, t½, meal-context)
// ═══════════════════════════════════════════════════════════════

/**
 * Ключи `NUTRIENT_UL` — пространство ИДЕНТИФИКАТОРОВ ВЕЩЕСТВ, а не нутриентов.
 *
 * 26 сен 2026 (E0.2): важное различие. Потребитель — `checkUpperLimits`
 * (`engine-helpers.ts:79`) — ищет предел по `subId`, то есть по id ВЕЩЕСТВА
 * (`vitamin_d3`, `vitamin_k2`), а реестр оперирует каноническими НУТРИЕНТАМИ
 * (`vitamin_d`, `vitamin_k`). Первый вариант производной таблицы использовал
 * ключи реестра → `NUTRIENT_UL['vitamin_d3']` стал `undefined` → UL-кап перестал
 * работать (поймано тестом `support-calc-audit` «Vitamin D3 dose within UL»).
 * Поэтому ключи объявлены явно (это КОНТРАКТ поиска), а значения берутся из
 * реестра через `resolveNutrient` — дубль числа снова невозможен.
 */
const NUTRIENT_UL_SUBSTANCE_KEYS = [
  'zinc',
  'magnesium',
  'calcium',
  'iron',
  'selenium',
  'vitamin_a',
  'vitamin_b6',
  'vitamin_c',
  'vitamin_d3',
  'vitamin_e',
  'vitamin_k2',
  'vitamin_b12',
  'folate',
  'boron',
  'potassium',
  'copper',
  'iodine',
  'manganese',
  'molybdenum',
  'chromium',
  'nac',
  'alpha_lipoic',
  'coq10',
  'betaine',
  'glycine',
  'taurine',
  'inositol',
  'curcumin',
] as const;

/**
 * Активные формы, которые дозируются как другой нутриент.
 *
 * `p5p` (пиридоксаль-5-фосфат) — это B6, поэтому UL B6 (EFSA 2023, 12 мг)
 * относится и к нему. Без этого алиаса план с P5P 25 мг проходил UL-контур
 * молча, хотя комментарий в `DEFAULT_DOSAGES.p5p` обещал «консервативно — как B6».
 */
export const NUTRIENT_UL_ALIAS: Record<string, string> = {
  p5p: 'vitamin_b6',
  pyridoxal_5_phosphate: 'vitamin_b6',
};

/**
 * Верхний допустимый уровень потребления — значение берётся из реестра
 * `NUTRIENT_LIMITS_V2`, ключ — id вещества (см. список выше).
 *
 * 26 сен 2026 (E0.2): БЫЛА третья копия лимитов, набранная вручную, и она была
 * устаревшей: B6 100 мг (IOM 1998) вместо EFSA 2023 = 12 мг, селен 400 мкг вместо
 * 255, железо 45 «как UL» вместо SafeLevel, калий 3700 вместо 3500. Плюс тип
 * `Record<string, number>` прятал единицы: рядом стояли мг (цинк 40) и мкг
 * (селен 400), и вызывающий код не мог это узнать.
 *
 * ⚠️ ЕДИНИЦЫ — САМОЕ ОПАСНОЕ МЕСТО ЗДЕСЬ, поэтому явно, а не молча.
 * Реестр хранит предел в СВОЕЙ единице (`unit`): витамин D там = 4000 **МЕ**,
 * тогда как потребитель (`checkUpperLimits` / UL-кап в `applyTitration`) работает
 * в мг/мкг. Наивное копирование числа дало бы предел 4000 вместо 100 мкг — то есть
 * UL-кап ослаб бы в 40 раз (поймано тестом «200 кг ограничена UL»: 110 мкг вместо
 * ≤100). Поэтому для МИКРОграммовых нутриентов берётся `altValue` реестра —
 * это ТОТ ЖЕ предел, выраженный в мкг (для D: altValue 100 мкг = 4000 МЕ).
 * Проверено тестом: `NUTRIENT_UL['vitamin_d3'] === 100`.
 */
const NUTRIENT_UL_MCG_KEYS = new Set<string>([
  'selenium',
  'vitamin_d3',
  'vitamin_k2',
  'vitamin_b12',
  'folate',
  'vitamin_a',
  'iodine',
  'manganese',
  'molybdenum',
  'chromium',
]);
export const NUTRIENT_UL: Record<string, number> = Object.fromEntries(
  NUTRIENT_UL_SUBSTANCE_KEYS.map((k) => {
    const canon = resolveNutrient(k);
    const lim = canon ? NUTRIENT_LIMITS_V2[canon] : undefined;
    if (!lim || lim.kind === 'NotEstablished' || lim.value <= 0) return [k, 0] as const;
    // Реестр в МЕ, потребитель ждёт мкг → берём микрограммовое выражение.
    const wantMcg = NUTRIENT_UL_MCG_KEYS.has(k);
    const value = wantMcg && lim.unit !== 'mcg' ? (lim.altValue ?? lim.value) : lim.value;
    return [k, value] as const;
  }).filter(([, v]) => v > 0),
);

/**
 * Полная информация о пределе для UI: значение + единица + ТИП + юрисдикция/год +
 * альтернативное значение (нужно для блока «EFSA строже IOM»: B6 12 против 100).
 *
 * 26 сен 2026 (E0.2, критерий приёмки: «блок "EFSA 8× строже IOM" видим»).
 */
export const NUTRIENT_LIMIT_INFO: Record<
  string,
  {
    value: number;
    unit: 'mg' | 'mcg' | 'iu';
    kind: 'UL' | 'SafeLevel' | 'ClinicalGuidance' | 'NotEstablished';
    jurisdiction: 'EFSA' | 'IOM' | 'Clinical';
    year: number;
    /** Альтернативное значение другого регулятора (IOM 100 мг для B6 и т.п.). */
    altValue?: number;
    altJurisdiction?: 'EFSA' | 'IOM' | 'Clinical';
    altYear?: number;
    criticalEffect: string;
    verified: boolean;
  }
> = Object.fromEntries(
  Object.values(NUTRIENT_LIMITS_V2).map((l) => [
    l.nutrient,
    {
      value: l.value,
      unit: l.unit,
      kind: l.kind,
      jurisdiction: l.jurisdiction,
      year: l.year,
      altValue: l.altValue,
      altJurisdiction: l.altJurisdiction,
      altYear: l.altYear,
      criticalEffect: l.criticalEffect,
      verified: l.verified,
    },
  ]),
);

/** Каскады истощения: вещество X в высокой дозе → истощает Y.
 *  Каждая запись: [истощающее, истощаемое, порог в ТОЙ ЖЕ единице, что и доза
 *  в `applyTitration` (мг для макроэлементов, мкг для D3/селена), механизм]
 *  ⚠️ Единица порога = внутренняя единица вещества, иначе сравнение бессмысленно. */
export const DEPLETION_CASCADES: Array<{
  depleter: string;
  depleted: string;
  threshold: number;
  mechanism: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
}> = [
  {
    depleter: 'zinc',
    depleted: 'copper',
    threshold: 30,
    mechanism: 'Индукция металлотионеина в энтероцитах → связывание Cu → ↓ всасывания Cu на 50-70%',
    severity: 'HIGH',
  },
  {
    depleter: 'zinc',
    depleted: 'iron',
    threshold: 50,
    mechanism: 'Конкуренция за DMT1-транспортёр в дуоденальных энтероцитах',
    severity: 'MEDIUM',
  },
  {
    depleter: 'calcium',
    depleted: 'magnesium',
    threshold: 1000,
    mechanism: 'Конкуренция за парацеллюлярный транспорт в толстом кишечнике; Ca >1000 мг ↓ Mg на 30%',
    severity: 'MEDIUM',
  },
  // D3: 25 мкг = 1000 МЕ — с этого уровня клинически значимо ↑ потребность в Mg.
  {
    depleter: 'vitamin_d3',
    depleted: 'magnesium',
    threshold: 25,
    mechanism:
      'D3 активирует кальбиндин → ↑ потребность в Mg как кофакторе CYP2R1/CYP27B1; Mg расходуется на гидроксилирование',
    severity: 'MEDIUM',
  },
  {
    depleter: 'calcium',
    depleted: 'iron',
    threshold: 500,
    mechanism: 'Ca ингибирует гемовое и негемовое всасывание Fe на 40-60% при совместном приёме',
    severity: 'HIGH',
  },
  {
    depleter: 'iron',
    depleted: 'zinc',
    threshold: 25,
    mechanism: 'Конкуренция за DMT1; Fe >25 мг ↓ Zn всасывание на 30%',
    severity: 'MEDIUM',
  },
  {
    depleter: 'vitamin_c',
    depleted: 'copper',
    threshold: 1500,
    mechanism: 'Аскорбат восстанавливает Cu²⁺→Cu⁺, снижая доступность для церулоплазмина',
    severity: 'LOW',
  },
  {
    depleter: 'omega3',
    depleted: 'vitamin_e',
    threshold: 3000,
    mechanism: 'ПНЖК ↑ перекисное окисление → ↑ расход вит.E как антиоксиданта; соотношение 0.4-0.6 мг вит.E/г ПНЖК',
    severity: 'MEDIUM',
  },
  // Селен: 200/300 мкг (внутренняя единица — мкг, НЕ мг).
  {
    depleter: 'selenium',
    depleted: 'zinc',
    threshold: 200,
    mechanism: 'Селенометионин конкурирует с метионином → ↓ синтез MT → изменённый Zn-гомеостаз',
    severity: 'LOW',
  },
  {
    depleter: 'selenium',
    depleted: 'copper',
    threshold: 300,
    mechanism: 'Высокие дозы Se ↑ синтез металлотионеина → связывание Cu',
    severity: 'MEDIUM',
  },
];

/** Категории периодов полувыведения для планирования кратности приёма. */
export type HalfLifeCategory = 'ultra_short' | 'short' | 'medium' | 'long' | 'ultra_long';
export const SUBSTANCE_HALF_LIFE: Record<string, HalfLifeCategory> = {
  nac: 'short', // t½ ≈ 2h → 2-3×/день
  alpha_lipoic: 'short', // t½ ≈ 30min → 2-3×/день
  vitamin_c: 'short', // t½ ≈ 30-60min → 2×/день
  theanine: 'short', // t½ ≈ 1-3h → 2×/день
  tyrosine: 'short', // t½ ≈ 1.5h → 2-3×/день
  x5htp: 'short', // t½ ≈ 2h → 2×/день
  glycine: 'short', // t½ ≈ 1-2h → 2×/день
  magnesium: 'short', // t½ ≈ 4h → 2×/день
  zinc: 'medium', // t½ ≈ 12h → 1-2×/день
  coq10: 'medium', // t½ ≈ 33h → 1×/день (лучше 2× для ↑биодоступности)
  vitamin_b6: 'medium', // t½ ≈ 3-4h → 2×/день
  vitamin_b12: 'long', // t½ ≈ 6 дней → 1×/день
  vitamin_d3: 'long', // t½ ≈ 25 дней → 1×/день
  vitamin_k2: 'short', // t½ ≈ 1-2h → 2×/день
  omega3: 'long', // t½ ≈ 37h → 1×/день
  ashwagandha: 'medium', // t½ ≈ 2-4h → 2×/день
  curcumin: 'short', // t½ ≈ 2h → 2×/день
  berberine: 'short', // t½ ≈ 0.5-1.5h → 3×/день
  milk_thistle: 'medium', // t½ ≈ 2-3h → 2-3×/день
  tudca: 'medium', // t½ ≈ 4-8h → 2×/день
  melatonin: 'short', // t½ ≈ 30-50min → 1×/день (на ночь)
  gaba: 'short', // t½ ≈ 1h → 2×/день
  potassium: 'short', // t½ ≈ 4h → 2×/день
  taurine: 'medium', // t½ ≈ 1.5-3h → 2×/день
  inositol: 'short', // t½ ≈ 3h → 2×/день
  folate: 'medium', // t½ ≈ 3-4h → 2×/день
  selenium: 'long', // t½ ≈ 20 дней → 1×/день
  betaine: 'short', // t½ ≈ 0.5h → 2-3×/день
};

/** Кратность приёма по периоду полувыведения.
 *  ultra_short → 3×/день, short → 2×/день, medium/long/ultra_long → 1×/день */
export function halfLifeMultiplicity(id: string): number {
  const cat = SUBSTANCE_HALF_LIFE[id];
  if (!cat) return 1;
  switch (cat) {
    case 'ultra_short':
      return 3;
    case 'short':
      return 2;
    case 'medium':
      return 1;
    case 'long':
      return 1;
    case 'ultra_long':
      return 1;
  }
}

/** Множители биодоступности по форме (из SupportBioavailability). */
export const FORM_BIOAVAIL_MULT: Record<string, number> = {
  mg_oxide: 0.04,
  mg_citrate: 0.25,
  mg_glycinate: 0.45,
  mg_malate: 0.3,
  mg_threonate: 0.35,
  mg_taurate: 0.3,
  mg_chloride: 0.35,
  mg_sulfate: 0.1,
  zn_oxide: 0.2,
  zn_citrate: 0.45,
  zn_glycinate: 0.55,
  zn_picolinate: 0.5,
  zn_monomethionine: 0.5,
  zn_sulfate: 0.35,
  zn_gluconate: 0.4,
  ca_carbonate: 0.25,
  ca_citrate: 0.35,
  ca_malate: 0.3,
  fe_sulfate: 0.2,
  fe_bisglycinate: 0.45,
  fe_fumarate: 0.25,
  se_selenomethionine: 0.85,
  se_selenite: 0.5,
  se_selenate: 0.7,
  vitE_natural: 1.0,
  vitE_synthetic: 0.5,
  vitK2_mk4: 0.2,
  vitK2_mk7: 0.95,
  vitD3_oil: 0.8,
  vitD3_powder: 0.5,
  curcumin_standard: 0.02,
  curcumin_phytosome: 0.3,
  curcumin_liposomal: 0.5,
  coq10_ubiquinone: 0.05,
  coq10_ubiquinol: 0.25,
  coq10_liposomal: 0.5,
  omega3_ee: 0.7,
  omega3_tg: 0.85,
  omega3_pl: 0.95,
};

/** Рекомендуемый интервал между конкурентными минералами (часы). */
export const MINERAL_SEPARATION_HOURS: Record<string, number> = {
  'zinc||calcium': 2,
  'zinc||iron': 2,
  'zinc||magnesium': 1,
  'calcium||iron': 4,
  'calcium||magnesium': 2,
  'iron||magnesium': 2,
  'calcium||zinc': 2,
  'iron||zinc': 2,
  'magnesium||zinc': 1,
  'iron||calcium': 4,
  'magnesium||calcium': 2,
  'magnesium||iron': 2,
  'zinc||copper': 6,
};

/** Правила контекста приёма пищи для веществ. */
export interface MealContextRule {
  substanceId: string;
  requireWithFood: boolean; // нужно с едой
  requireFat: boolean; // нужно с жирной пищей
  emptyStomach: boolean; // натощак
  avoidCa: boolean; // не с кальцием/молочкой
  avoidFiber: boolean; // не с клетчаткой
  avoidCaffeine: boolean; // не с кофеином
}
export const MEAL_CONTEXT_RULES: MealContextRule[] = [
  {
    substanceId: 'vitamin_d3',
    requireWithFood: true,
    requireFat: true,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'vitamin_k2',
    requireWithFood: true,
    requireFat: true,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'coq10',
    requireWithFood: true,
    requireFat: true,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'omega3',
    requireWithFood: true,
    requireFat: true,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'curcumin',
    requireWithFood: true,
    requireFat: true,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'zinc',
    requireWithFood: true,
    requireFat: false,
    emptyStomach: false,
    avoidCa: true,
    avoidFiber: true,
    avoidCaffeine: false,
  },
  {
    substanceId: 'iron',
    requireWithFood: false,
    requireFat: false,
    emptyStomach: true,
    avoidCa: true,
    avoidFiber: true,
    avoidCaffeine: true,
  },
  {
    substanceId: 'calcium',
    requireWithFood: false,
    requireFat: false,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: true,
    avoidCaffeine: false,
  },
  {
    substanceId: 'magnesium',
    requireWithFood: false,
    requireFat: false,
    emptyStomach: false,
    avoidCa: true,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'nac',
    requireWithFood: true,
    requireFat: false,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'tudca',
    requireWithFood: true,
    requireFat: false,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'berberine',
    requireWithFood: true,
    requireFat: false,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'vitamin_e',
    requireWithFood: true,
    requireFat: true,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'selenium',
    requireWithFood: true,
    requireFat: false,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
  {
    substanceId: 'potassium',
    requireWithFood: true,
    requireFat: false,
    emptyStomach: false,
    avoidCa: false,
    avoidFiber: false,
    avoidCaffeine: false,
  },
];
