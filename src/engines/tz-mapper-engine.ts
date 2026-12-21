// ════════════════════════════════════════════════════════════════════════════
//  TZ-MAPPER-ENGINE — главный движок: лабы + фаза → план поддержки
//
//  Реализует 3 пресета + ручной режим:
//    resolveBasePlan(ctx)      — минимальный набор (6-12 веществ)
//    resolveMediumPlan(ctx)    — умеренное расширение (12-20)
//    resolveMaxPlan(ctx)       — максимальный стек (18-32)
//    resolveManualPlan(...)    — ручной режим (только guardrails)
//
//  Возвращает SupportRecommendation:
//    subs[]         — финальный список веществ смеханизмами
//    suppression[]  — подавленные/исключённые
//    coverage       — матрица покрытия { organId: { mechId: k } }
//    gaps           — непокрытые ТЗ-механизмы
//    conflicts      — попарные конфликты
//    guardrails     — сработавшие ограничения
//    phase          — определённая фаза
//    boosters       — активированные бустеры (если есть)
//    summary        — текстовое описание для UI
//
//  Архитектура:
//    1. Активировать механизмы по лабам (tz-bridge-marker)
//    2. Учесть фазу (mandatory/suppressed categories)
//    3. Отбор веществ для каждого механизма по k×breadth
//    4. Капы по категориям (CATEGORY_LIMITS)
//    5. Кап по total (TOTAL_LIMIT)
//    6. Guardrails (screen всех выбранных)
//    7. Покрытие матрицы + gaps
//    8. Бустеры поверх (если фаза разрешает)
// ════════════════════════════════════════════════════════════════════════════

import type { TzMechId, TzOrganId, ActivatedMech, LabValues, Severity } from './tz-bridge-marker';
import { getActivatedTzMechs, ALL_TZ_MECH_IDS, ALL_TZ_ORGANS } from './tz-bridge-marker';
import {
  TZ_MECH_TO_SUBS,
  CATEGORY_LIMITS,
  TOTAL_LIMIT,
  type TzMechSubstance,
  type TzCategory,
  type SupportLevel,
  type GuardrailContext,
  type GuardrailResult,
  type ConflictPair,
  screenGuardrails,
  screenPairConflicts,
  getSubsForMech,
  topBreadthSubs,
} from './tz-bridge-mechanism';
import {
  PHASE_PROTOCOL,
  detectPhase,
  getPhaseProtocol,
  getMandatoryCategories,
  isCategoryAllowed,
  getPhaseCoreMechs,
  areBoostersAllowed,
  type PhaseKey,
  type PhaseContext,
  type PhaseProtocol as PhaseProto,
} from './tz-bridge-phase';
import {
  applyBoosters,
  getBoosterSubs,
  getBoosterMechs,
  NEURO_BOOST,
  JOINTS_BOOST,
  HEMATO_BOOST,
  type BoosterTriggerCtx,
  type AppliedBooster,
} from './tz-bridge-boosters';
import { assessPedRisk, type PedRiskAssessment } from './ped-risk-matrix';
import { applyFemaleSupport } from './female-support-layer';
import { buildAssayWarningsFromDb } from '../data/assay-interference-db';
import { getSubstanceMonitoring } from '../data/substance-monitoring-db';
import { addonsFor, isInjectableCourse, isLongEsterHalfLife } from './support-phase-labs.engine';
import {
  HCT_THRESHOLDS, HGB_THRESHOLDS, LFT_STAGE_ULN, lftUlnText, FEMALE_HORMONE_BANDS,
  getLabNorm,
} from './lab-norms.engine';
import { TZ_MECH_LABELS, TZ_SYSTEM_LABELS } from '../data/support-db';
import { canonId, sameClassIds } from './support-plan/shared-constants';
import { resolvePedAlias } from '../data/ped-alias-map';
import { getPrioritySubstances, deriveSeverity, deriveSeverityOrNull, type SeverityLevel } from '../data/lab-priority-map';
import { computeTierAdjustments, type TierAdjustmentResult, type TierAddSub, type TierAlert, type TierTitration, type TierNutritionTip } from '../data/lab-tier-recommendations';
import { computeSynergy } from '../data/lab-synergy-engine';
import { checkContraindications, type ContraAlert } from '../data/substance-contraindications';
import { checkInteractions } from '../data/drug-interactions';
import { stripDosePhrases } from './support-plan/tier-reason';
import { bleedingStackHits, OMEGA3_BLEEDING_DOSE_MG } from './support-plan/bleeding-stack';

// ════════════════════════════════════════════════════════════════════════════
//  ТИПЫ РЕКОМЕНДАЦИИ
// ════════════════════════════════════════════════════════════════════════════
export interface RecommendedSub {
  substanceId: string;
  category: TzCategory;
  k: number;
  q: 'A' | 'B' | 'C';
  reason: string;                // почему выбрано
  mechsCovered: TzMechId[];     // какие мехи закрывает
  triggeredByMech?: TzMechId;   // основной механизм (для отладки)
  priority?: 1 | 2 | 3 | 4;    // приоритет выбора
}

export interface SuppressedSub {
  substanceId: string;
  reason: string;
  category: TzCategory;
}

export interface OrganMechCoverage {
  mechId: TzMechId;
  covered: boolean;
  bestK: number;
  bestSub: string;
}

export interface OrganCoverage {
  organId: TzOrganId;
  organLabel: string;
  mechs: OrganMechCoverage[];
  totalCovered: number;
  totalMechs: number;
  coveragePercent: number;
}

export interface PhaseAssignedDrug {
  substanceId: string;
  reason: string;
  trigger: string;
  category: TzCategory;
}

export interface MedicalProcedureRecommendation {
  id: 'erythrocytapheresis' | 'phlebotomy' | 'urgent_thrombosis_evaluation' | 'hematology_review';
  label: string;
  reason: string;
  trigger: string;
  doctorOnly: true;
  monitoring: string[];
}

export interface SupportRecommendation {
  level: SupportLevel;
  phase: PhaseKey;
  phaseLabel: string;
  subs: RecommendedSub[];
  suppression: SuppressedSub[];
  coverage: OrganCoverage[];
  gaps: { organId: TzOrganId; organLabel: string; mechId: TzMechId; mechLabel: string; suggestions: string[] }[];
  conflicts: ConflictPair[];
  guardrails: GuardrailResult[];
  boosters: AppliedBooster[];
  activatedMechs: ActivatedMech[];
  summary: string;
  rationale: string;
  phaseAssignedDrugs?: PhaseAssignedDrug[];
  // TIER-system
  tierAdjustments?: TierAdjustmentResult;
  alerts?: TierAlert[];
  stopCourse?: boolean;
  titrationFactors?: Map<string, number>;
  nutritionTips?: TierNutritionTip[];
  pedFlags?: PEDFlags;  // v5: warnings for UI (multi-oral, GH+ins, winny+oxy)
  contraindications?: import('../data/substance-contraindications').ContraAlert[];
  protocolWarnings?: string[];   // H3/H4: клинические предупреждения (гипотония, кровотечение)
  procedures?: MedicalProcedureRecommendation[];
  assayWarnings?: string[];
  monitoringPlan?: string;       // H5: структурированный график лаб-мониторинга (строка, legacy)
  monitoringSchedule?: MonitoringSection[]; // H6: структурированный мониторинг (до курса → экстренно).
  // Печатается ТОЛЬКО секция `daily` (Calc.mapper и ProtocolExport читают её одну):
  // фазовый график дублировал карточки K0–K10 и больше не выводится. Поле остаётся
  // источником для `daily` и для тестов — не удалять как «мёртвое», не проверив
  // `monitoring-single-list`.
  supportRisks?: SupportRisk[];  // H7: комбинаторные риски самого плана поддержки
  pedRisk?: PedRiskAssessment;   // v6: оценка PED-риска нейро/суставы (для UI-баннеров)
  /** Женский слой (только sex='female'): что добавлено усилением + флаги риска */
  femaleLayer?: { added: string[]; labels?: string[]; flags: string[]; removed?: string[] };
}

// ════════════════════════════════════════════════════════════════════════════
//  ВХОДНОЙ КОНТЕКСТ ДЛЯ ДВИЖКА
// ════════════════════════════════════════════════════════════════════════════
export interface MapperCtx {
  labs: LabValues;                 // маркёры → значения
  /** Доза омега-3 из плана (мг/сут) для порога bleeding-стека; задаёт buildMapperCtx. */
  omega3DoseMg?: number;
  phaseCtx: PhaseContext;         // контекст фазы
  boosterCtx?: BoosterTriggerCtx; // триггеры бустеров
  level: SupportLevel;             // base | medium | max | manual
  manualChoices?: {                 // ручной выбор веществ (для manual)
    addSubs?: string[];
    removeSubs?: string[];
    explicitCategories?: TzCategory[];
  };
  // clinical context for guardrails
  onCourse?: boolean;
  e2Level?: number;
  hemoglobin?: number;
  hematocrit?: number;
  hasHCG?: boolean;
  hasAI?: boolean;
  hasCabergoline?: boolean;
  libidoLow?: boolean;
  bpSystolic?: number;
  heartRate?: number;
  lipidLdl?: number;
  aasIds?: string[];   // legacy — список ID ААС (для обратной совместимости)
  pedDoses?: PEDDose[]; // v5 — PED с дозами + классами
  healthConditions?: string[];  // заболевания пользователя для проверки противопоказаний
  symptoms?: string[];         // симптомы: gynecomastia, edema_severe, joint_pain, insomnia, anxiety, low_libido, hair_loss, prostate_symptoms
  pedRisk?: PedRiskAssessment;  // v6: оценка PED-риска нейро/суставы
  /** Женский слой: 'female' включает женское усиление (mapper-ctx ставит из профиля). По умолчанию отсутствует = мужской путь. */
  sex?: 'male' | 'female';
}

// Импорт PED-типов и helpers
import type { PEDDose, PEDFlags } from '../data/ped-potency-table';
import { computeIntensityFactor, derivePEDFlags, doseByIntensity, classifyPed, type PEDClass } from '../data/ped-potency-table';

// ════════════════════════════════════════════════════════════════════════════
//  ВСПОМОГАТЕЛЬНЫЕ
// ════════════════════════════════════════════════════════════════════════════
function mechOrganLabel(mechId: TzMechId): { organId: TzOrganId; organLabel: string; mechLabel: string } {
  const organId = (mechId.startsWith('cv') ? 'cardio' :
                  mechId.startsWith('liv') ? 'hepatic' :
                  mechId.startsWith('ren') ? 'renal' :
                  mechId.startsWith('cns') ? 'cns' :
                  mechId.startsWith('rep') ? 'reproductive' : 'hematologic') as TzOrganId;
  return {
    organId,
    organLabel: TZ_SYSTEM_LABELS[organId] || organId,
    mechLabel: TZ_MECH_LABELS[mechId] || mechId,
  };
}

function buildGuardrailCtx(ctx: MapperCtx): GuardrailContext {
  const phase = detectPhase(ctx.phaseCtx);
  return {
    onCourse: ctx.onCourse ?? (phase === 'course' || phase === 'bridge' || phase === 'trt'),
    inPCT: phase === 'pct',
    sex: ctx.sex,
    e2Level: ctx.e2Level,
    hemoglobin: ctx.hemoglobin,
    hematocrit: ctx.hematocrit,
    ferritin: ctx.labs?.['FERRITIN'],
    hasHCG: ctx.hasHCG,
    hasAI: ctx.hasAI,
    hasTBooster: false, // будет определено после отбора
    bpSystolic: ctx.bpSystolic,
    libidoLow: ctx.libidoLow,
    lipidLdl: ctx.lipidLdl,
    glucose: ctx.labs?.['GLUCOSE'] ?? ctx.labs?.['GLU'],
    potassium: ctx.labs?.['POTASSIUM'] ?? ctx.labs?.['K'],
  };
}

function buildProcedureRecommendations(ctx: MapperCtx): MedicalProcedureRecommendation[] {
  const hct = ctx.labs['HEMATOCRIT'] ?? ctx.labs['HCT'];
  const hgb = ctx.labs['HEMOGLOBIN'] ?? ctx.labs['HGB'];
  const dDimer = ctx.labs['D_DIMER'];
  const out: MedicalProcedureRecommendation[] = [];
  const bloodMonitoring = ['HCT', 'HGB', 'RBC', 'PLT', 'fibrinogen', 'INR', 'APTT'];
  // Шкала одна на всё приложение (проход 74). До него здесь стояли 52/185 и
  // 48/175: 52 — женский «блок», 185 — мужской, а 175 нет ни в одной шкале.
  // Итог был хуже, чем неверная подпись: женщина с HCT 49–51% (её эритроцитоз
  // начинается с 48) вообще не получала оценки гематолога, а мужчина с
  // нормальным HCT 50 — получал.
  const sexKey = ctx.sex === 'female' ? 'female' : 'male';
  const blockHct = HCT_THRESHOLDS[sexKey].block;
  const blockHgb = HGB_THRESHOLDS[sexKey].block;
  const erythroHct = HCT_THRESHOLDS[sexKey].erythrocytosis;
  const upperHgb = HGB_THRESHOLDS[sexKey].upper;

  if ((hct != null && hct >= blockHct) || (hgb != null && hgb >= blockHgb)) {
    out.push({
      id: 'erythrocytapheresis',
      label: 'Эритроцитаферез',
      reason: `Выраженный эритроцитоз: ${hct != null ? `HCT ${hct}%` : `HGB ${hgb} г/л`}.`,
      trigger: `HCT ≥${blockHct}% или HGB ≥${blockHgb} г/л`,
      doctorOnly: true,
      monitoring: bloodMonitoring,
    });
    out.push({
      id: 'phlebotomy',
      label: 'Терапевтическая флеботомия',
      reason: 'Альтернативная процедурная коррекция эритроцитарной массы, если определена врачом.',
      trigger: 'Эритроцитоз подтверждён повторным ОАК',
      doctorOnly: true,
      monitoring: ['HCT', 'HGB', 'RBC', 'ferritin', 'iron'],
    });
  } else if ((hct != null && hct >= erythroHct) || (hgb != null && hgb >= upperHgb)) {
    out.push({
      id: 'hematology_review',
      label: 'Оценка гематолога',
      reason: 'Пограничное повышение эритроцитарных показателей требует повторного ОАК и оценки причин гемоконцентрации/эритропоэза.',
      trigger: `HCT ≥${erythroHct}% или HGB ≥${upperHgb} г/л`,
      doctorOnly: true,
      monitoring: ['HCT', 'HGB', 'RBC', 'PLT', 'ferritin'],
    });
  }

  if (dDimer != null && dDimer > 0.5) {
    out.push({
      id: 'urgent_thrombosis_evaluation',
      label: 'Срочная оценка тромботического риска',
      reason: `D-димер ${dDimer} выше референса. Самостоятельно добавлять антикоагулянт нельзя.`,
      trigger: 'D-димер >0.5',
      doctorOnly: true,
      monitoring: ['D_DIMER', 'fibrinogen', 'PLT', 'INR', 'APTT'],
    });
  }
  return out;
}

function buildAssayWarnings(substanceIds: string[], ctx: MapperCtx): string[] {
  const ids = new Set(substanceIds.map(id => id.toLowerCase()));
  const warnings: string[] = [];
  const hasAny = (...values: string[]) => values.some(value => ids.has(value));

  if (hasAny('biotin', 'vitamin_b7')) {
    warnings.push('Биотин может искажать иммунохимические тесты (ТТГ/FT4/FT3, тропонин). Сообщить лаборатории и соблюдать её протокол подготовки.');
  }
  if (hasAny('creatine', 'creatine_monohydrate')) {
    warnings.push('Креатин может повышать сывороточный креатинин без пропорционального падения функции почек. Интерпретировать вместе с eGFR, цистатином-C и UACR.');
  }
  if (hasAny('hydration', 'electrolyte_balance')) {
    warnings.push('Гидратация и электролиты меняют концентрационные показатели. Для сравнения HCT/HGB/мочевины/Na сдавать анализы в сопоставимом состоянии гидратации.');
  }
  if (ids.has('cardio_aerobic')) {
    warnings.push('Интенсивная тренировка может временно повышать CK, AST, CRP и иногда тропонин. Учитывать время последней нагрузки при интерпретации.');
  }
  if (hasAny('nattokinase', 'serrapeptase', 'bromelain', 'lumbrokinase', 'aspirin', 'warfarin', 'enoxaparin', 'apixaban', 'rivaroxaban', 'dabigatran', 'ginkgo', 'garlic')) {
    warnings.push('Фибринолитики/антиагреганты/антикоагулянты необходимо указывать врачу перед коагулограммой, инвазивными процедурами и операцией: меняется гемостатический риск.');
  }
  if (ctx.aasIds?.length || ctx.pedDoses?.length) {
    warnings.push('TT/FT/E2/LH/FSH/SHBG/PRL/HCT и липиды интерпретируются на фоне PED и не являются естественным baseline. В отчёте указывать все препараты и дозы.');
  }
  // DB-driven интерференции (ASSAY_INTERFERENCE_DB): биотин/креатин/фибринолитики/железо и т.д.
  for (const w of buildAssayWarningsFromDb(substanceIds)) warnings.push(w);
  // Преаналитические факторы (PREANALYTIC_EFFECTS_DB)
  warnings.push('Преаналитика: натощак 8-12 ч; утром в одно и то же время (кортизол/ТТ циркадны); без стресса и недосыпа накануне (кортизол/PRL/ТТ); после интенсивной тренировки CK/AST/CRP/тропонин ↑ — учитывать время последней нагрузки; гидратация — в сопоставимом состоянии (HCT/HGB/мочевина/Na).');
  return Array.from(new Set(warnings));
}

// ════════════════════════════════════════════════════════════════════════════
//  ОСНОВНОЙ АЛГОРИТМ — ОТБОР ВЕЩЕСТВ
// ════════════════════════════════════════════════════════════════════════════
const AUTO_RX_NO_BLIND = new Set([
  'telmisartan', 'telmi', 'losartan', 'valsartan', 'irbesartan', 'olmesartan', 'candesartan',
  'lisinopril', 'enalapril', 'ramipril', 'perindopril', 'captopril',
  'nebivolol', 'bisoprolol', 'metoprolol', 'carvedilol', 'atenolol', 'propranolol',
  'tadalafil', 'sildenafil',
  'anastrozole', 'letrozole', 'exemestane',
  'cabergoline', 'bromocriptine', 'hcg',
  'ezetimibe', 'atorvastatin', 'rosuvastatin', 'simvastatin', 'pravastatin', 'pitavastatin',
  'metformin',
  'spironolactone', 'eplerenone', 'furosemide', 'hydrochlorothiazide', 'chlorthalidone', 'indapamide',
  'warfarin', 'enoxaparin', 'rivaroxaban', 'apixaban', 'clopidogrel',
  'sulodexide', 'pentoxifylline', 'dipyridamole', 'lumbrokinase', 'aspirin',
  'red_yeast', 'vitamin_b3', 'niacin',
]);

function selectSubstances(
  activated: ActivatedMech[],
  phase: PhaseKey,
  level: SupportLevel,
  manualChoices?: { addSubs?: string[]; removeSubs?: string[]; explicitCategories?: TzCategory[] },
  initialSubs?: string[],  // протокол subs — блокируют дубли заранее
  isNatural = false,
): { subs: RecommendedSub[]; suppression: SuppressedSub[] } {
  const phaseProto = getPhaseProtocol(phase);
  const limits = CATEGORY_LIMITS[level];
  const totalLimit = TOTAL_LIMIT[level];

  const protocolSet = new Set((initialSubs || []).map(s => s.toLowerCase()));
  const shouldBlock = (id: string): boolean => {
    const key = id.toLowerCase();
    const cKey = canonId(key);
    // Омега-3 (очищенная EPA) не подбирается вслепую — только при TG > 1.7
    if (cKey === 'omega3') return true;
    // Рецептурные Rx, антикоагулянты/антиагреганты и гормоны (кроме SERM на ПКТ/фертильности) —
    // не добавляются вслепую через общие механизмы/broad-spectrum
    if (AUTO_RX_NO_BLIND.has(key) || AUTO_RX_NO_BLIND.has(cKey)) return true;
    if ((phase === 'pct' || phase === 'fertility') && ['anastrozole', 'letrozole', 'exemestane'].includes(cKey)) return true;
    if (JOINT_BLOCK_AUTO.has(key)) return true;
    if ((phase === 'course' || phase === 'bridge') && REPRO_COURSE_BLOCK_AUTO.has(key)) return true;
    if (RAAS_ALL.has(key) && (protocolSet.has(key) || subs.some(s => RAAS_ALL.has(s.substanceId.toLowerCase())))) return true;
    if (STATIN_ALL.has(key) && (protocolSet.has(key) || subs.some(s => STATIN_ALL.has(s.substanceId.toLowerCase())))) return true;
    if (protocolSet.has(key)) return true;
    const cls = sameClassIds(id);
    if (cls.length && cls.some(alt => protocolSet.has(alt.toLowerCase()))) return true;
    return false;
  };

  const usedSubs = new Set<string>();
  const usedCanon = new Set<string>();
  // Протокол уже "used" — не добавлять дубли
  for (const id of (initialSubs || [])) {
    usedSubs.add(id.toLowerCase());
    usedCanon.add(canonId(id));
  }
  const subs: RecommendedSub[] = [];
  const suppression: SuppressedSub[] = [];
  const categoryCount = new Map<TzCategory, number>();
  for (const cat of Object.keys(limits) as TzCategory[]) categoryCount.set(cat, 0);

  // Дедупликация: canonId + sameClassIds
  const isAlreadyUsed = (id: string): boolean => {
    const c = canonId(id);
    if (usedSubs.has(id.toLowerCase()) || usedCanon.has(c)) return true;
    const cls = sameClassIds(id);
    for (const alt of cls) {
      if (usedSubs.has(alt.toLowerCase()) || usedCanon.has(canonId(alt))) return true;
    }
    return false;
  };
  const markUsed = (id: string) => {
    usedSubs.add(id.toLowerCase());
    usedCanon.add(canonId(id));
    for (const alt of sameClassIds(id)) {
      usedSubs.add(alt.toLowerCase());
      usedCanon.add(canonId(alt));
    }
  };

  // ───────────────────────────────────────────────────────────────────
  // 0. Ручной режим — добавки из explicit list
  // ───────────────────────────────────────────────────────────────────
  if (level === 'manual' && manualChoices?.addSubs) {
    for (const sid of manualChoices.addSubs) {
      if (isAlreadyUsed(sid)) continue;
      // найти любое вхождение в TZ_MECH_TO_SUBS
      const mechsCovered: TzMechId[] = [];
      let bestK = 0;
      let bestQ: 'A'|'B'|'C' = 'C';
      let bestCat: TzCategory = 'other';
      let triggeredBy: TzMechId | undefined = undefined;
      for (const mechId of ALL_TZ_MECH_IDS) {
        const found = TZ_MECH_TO_SUBS[mechId].substances.find(s => s.substanceId.toLowerCase() === sid.toLowerCase());
        if (found) {
          mechsCovered.push(mechId);
          if (found.k > bestK) {
            bestK = found.k;
            bestQ = found.q;
            bestCat = found.category;
            triggeredBy = mechId;
          }
        }
      }
      subs.push({
        substanceId: sid,
        category: bestCat,
        k: bestK,
        q: bestQ,
        reason: 'Ручное добавление пользователем',
        mechsCovered,
        triggeredByMech: triggeredBy,
      });
      markUsed(sid);
    }
    // ───────────────────────────────────────────────────────────────────
    //  Ручной режим — БЕЗ авто-отбора
    // ───────────────────────────────────────────────────────────────────
    return { subs, suppression };
  }

  // ───────────────────────────────────────────────────────────────────
  // 1. Обязательные категории фазы (mandatory) — не для натурального режима
  // ───────────────────────────────────────────────────────────────────
  if (!isNatural) for (const cat of phaseProto.mandatory) {
    // топ-N субстанций из этой категории по breadth
    const cands = topSubsByCategory(cat, 6);
    for (const cand of cands) {
      if (categoryCount.get(cat)! >= limits[cat]) break;
      if (subs.length >= totalLimit) break;
      if (shouldBlock(cand.substanceId)) continue;
      if (isAlreadyUsed(cand.substanceId)) continue;
      const cov = getMechs(cand.substanceId, activated);
      subs.push({
        substanceId: cand.substanceId,
        category: cat,
        k: cand.k,
        q: cand.q,
        reason: `Обязательная категория "${cat}" фазы "${phaseProto.label}"`,
        mechsCovered: cov,
      });
      markUsed(cand.substanceId);
      categoryCount.set(cat, categoryCount.get(cat)! + 1);
    }
  }

  // ───────────────────────────────────────────────────────────────────
  // 1b. Обязательная нутриция фазы (mandatoryNutrition)
  //     Добавляется ВСЕГДА, независимо от покрытия механизмов
  //     (напр. PCT: эстроген-клиренс DIM/Ca-D-glucarate/fiber/sulforaphane)
  // ───────────────────────────────────────────────────────────────────
  if (!isNatural && phaseProto.mandatoryNutrition) {
    for (const sid of phaseProto.mandatoryNutrition) {
      if (subs.length >= totalLimit) break;
      if (shouldBlock(sid)) continue;
      if (isAlreadyUsed(sid)) continue;

      // Найти лучшее покрытие механизмов в TZ_MECH_TO_SUBS
      const mechsCovered: TzMechId[] = [];
      let bestK = 0;
      let bestQ: 'A'|'B'|'C' = 'C';
      let bestCat: TzCategory = 'other';
      let triggeredBy: TzMechId | undefined = undefined;
      for (const mechId of ALL_TZ_MECH_IDS) {
        const found = TZ_MECH_TO_SUBS[mechId].substances.find(s => s.substanceId.toLowerCase() === sid.toLowerCase());
        if (found) {
          mechsCovered.push(mechId);
          if (found.k > bestK) {
            bestK = found.k;
            bestQ = found.q;
            bestCat = found.category;
            triggeredBy = mechId;
          }
        }
      }

      subs.push({
        substanceId: sid,
        category: bestCat,
        k: bestK,
        q: bestQ,
        reason: 'Обязательная PCT-нутриция (эстроген-клиренс)',
        mechsCovered,
        triggeredByMech: triggeredBy,
      });
      markUsed(sid);
      if (categoryCount.has(bestCat)) categoryCount.set(bestCat, categoryCount.get(bestCat)! + 1);
    }
  }

  // ───────────────────────────────────────────────────────────────────
  // 2. Покрытие активированных механизмов по Labs
  // ───────────────────────────────────────────────────────────────────
  // Сортируем мехи по severity (severe > moderate > mild)
  const sevRank: Record<Severity, number> = { normal: 0, mild: 1, moderate: 2, severe: 3 };
  const sortedActivated = activated.slice().sort((a, b) => sevRank[b.severity] - sevRank[a.severity]);

  for (const act of sortedActivated) {
    // Топ-N веществ для этого мех-ма, не подавлено фазой
    const candidates = getSubsForMech(act.mechId, 8).filter(s => isCategoryAllowed(phase, s.category));
    for (const cand of candidates) {
      if (subs.length >= totalLimit) break;
      const cat = cand.category;
      if (categoryCount.get(cat)! >= limits[cat]) continue;
      if (shouldBlock(cand.substanceId)) continue;
      if (isAlreadyUsed(cand.substanceId)) continue;

      // Собираем все покрываемые мехи для этой субстанции
      const mechsCovered = getMechs(cand.substanceId, activated);

      subs.push({
        substanceId: cand.substanceId,
        category: cat,
        k: cand.k,
        q: cand.q,
        reason: `Механизм ${act.mechId}: ${act.markers.map(m => m.marker).join(', ')} (${act.severity})`,
        mechsCovered,
        triggeredByMech: act.mechId,
      });
      markUsed(cand.substanceId);
      categoryCount.set(cat, categoryCount.get(cat)! + 1);

      // Если мех-м покрыт ≥0.5 кумулятивно — break
      if (cand.k >= 0.3) break;
    }
  }

  // ───────────────────────────────────────────────────────────────────
  // 3.拓宽ение через broad-spectrum (только для пустых планов без протокола/натурального режима)
  // ───────────────────────────────────────────────────────────────────
  const hasProtocol = Boolean(initialSubs && initialSubs.length > 0);
  if (!isNatural && !hasProtocol && (level === 'medium' || level === 'max')) {
    const top = topBreadthSubs(15);
    for (const cand of top) {
      if (subs.length >= totalLimit) break;
      const cat = classifyBySubstanceId(cand.substanceId);
      if (!isCategoryAllowed(phase, cat)) continue;
      if (categoryCount.get(cat)! >= limits[cat]) continue;
      if (shouldBlock(cand.substanceId)) continue;
      if (isAlreadyUsed(cand.substanceId)) continue;

      const mechsCovered = getMechs(cand.substanceId, activated);
      subs.push({
        substanceId: cand.substanceId,
        category: cat,
        k: 0.3,
        q: 'C',
        reason: `Расширение broad-spectrum (покрывает ${cand.breadth} мехов)`,
        mechsCovered,
      });
      markUsed(cand.substanceId);
      categoryCount.set(cat, categoryCount.get(cat)! + 1);
    }
  }

  // ───────────────────────────────────────────────────────────────────
  // 4. Фаза coreMechs — приоритет (только если протокол ещё не задан и режим не натуральный)
  // ───────────────────────────────────────────────────────────────────
  if (!isNatural && !hasProtocol) for (const mechId of phaseProto.coreMechs) {
    if (subs.length >= totalLimit) break;
    // проверить, покрыт ли мех现状
    const alreadyCovered = subs.some(s => s.mechsCovered.includes(mechId) && s.k > 0);
    if (alreadyCovered) continue;

    const cands = getSubsForMech(mechId, 5).filter(s => isCategoryAllowed(phase, s.category));
    for (const cand of cands) {
      if (subs.length >= totalLimit) break;
      const cat = cand.category;
      if (categoryCount.get(cat)! >= limits[cat]) continue;
      if (shouldBlock(cand.substanceId)) continue;
      if (isAlreadyUsed(cand.substanceId)) continue;
      subs.push({
        substanceId: cand.substanceId,
        category: cat,
        k: cand.k,
        q: cand.q,
        reason: `Приоритет фазы: ${mechId}`,
        mechsCovered: [mechId, ...getMechs(cand.substanceId, activated)],
        triggeredByMech: mechId,
      });
      markUsed(cand.substanceId);
      categoryCount.set(cat, categoryCount.get(cat)! + 1);
      break;
    }
  }

  // ───────────────────────────────────────────────────────────────────
  // 5. Suppression — что не включено из-за фазы
  // ───────────────────────────────────────────────────────────────────
  for (const cat of phaseProto.suppressed) {
    // топ-N потенциальных субстанций из этой категории
    const cands = topSubsByCategory(cat, 3);
    for (const cand of cands) {
      if (shouldBlock(cand.substanceId)) continue;
      if (isAlreadyUsed(cand.substanceId)) continue;
      suppression.push({
        substanceId: cand.substanceId,
        category: cat,
        reason: `Подавлено фазой "${phaseProto.label}" — категория не нужна`,
      });
    }
  }

  // ───────────────────────────────────────────────────────────────────
  // 6. Ручной режим — исключения
  // ───────────────────────────────────────────────────────────────────
  if (manualChoices?.removeSubs) {
    const removeSet = new Set(manualChoices.removeSubs.map(s => s.toLowerCase()));
    const removed = subs.filter(s => removeSet.has(s.substanceId.toLowerCase()));
    for (const r of removed) {
      suppression.push({
        substanceId: r.substanceId,
        category: r.category,
        reason: 'Исключено пользователем (manual remove)',
      });
    }
    // удалить из subs
    return { subs: subs.filter(s => !removeSet.has(s.substanceId.toLowerCase())), suppression };
  }

  return { subs, suppression };
}

// Топ-N субстанций из конкретной категории по breadth
function topSubsByCategory(cat: TzCategory, n: number): { substanceId: string; k: number; q: 'A'|'B'|'C' }[] {
  const acc = new Map<string, { k: number; q: 'A'|'B'|'C'; breadth: number }>();
  for (const mechId of ALL_TZ_MECH_IDS) {
    for (const s of TZ_MECH_TO_SUBS[mechId].substances) {
      if (s.category !== cat) continue;
      const cur = acc.get(s.substanceId) || { k: 0, q: 'C' as const, breadth: 0 };
      cur.breadth += 1;
      if (s.k > cur.k) { cur.k = s.k; cur.q = s.q; }
      acc.set(s.substanceId, cur);
    }
  }
  return Array.from(acc.entries())
    .map(([substanceId, v]) => ({ substanceId, k: v.k, q: v.q }))
    .sort((a, b) => b.k - a.k)
    .slice(0, n);
}

function classifyBySubstanceId(sid: string): TzCategory {
  const s = sid.toLowerCase();
  const pharmaKeys = [
    'atorvastatin','rosuvastatin','simvastatin','pravastatin','lisinopril',
    'telmisartan','telmi','losartan','valsartan','nebivolol','carvedilol',
    'aspirin','anastrozole','tamoxifen','clomiphene','enclomiphene',
    'cabergoline','finasteride','metformin','hcg',
  ];
  if (pharmaKeys.some(p => s === p || s.startsWith(p))) return 'pharma';
  if (/vitamin_/.test(s)) return 'vitamin';
  if (/magnesium|zinc|selenium|boron|copper|iron|chromium/.test(s)) return 'mineral';
  if (/ashwagandha|rhodiola|ginseng|cordyceps|astragalus/.test(s)) return 'adaptogen';
  if (/nac|glutathione|alpha_lipoic|coq10|curcumin|egcg/.test(s)) return 'antioxidant';
  if (/boswellia|bromelain|nattokinase|msm|serrapeptase/.test(s)) return 'antiinflam';
  return 'other';
}

// Получить ТЗ-мехи, покрываемые субстанцией (полный список)
function getMechs(substanceId: string, activated: ActivatedMech[]): TzMechId[] {
  const result: TzMechId[] = [];
  for (const mechId of ALL_TZ_MECH_IDS) {
    if (TZ_MECH_TO_SUBS[mechId].substances.some(s => s.substanceId.toLowerCase() === substanceId.toLowerCase())) {
      result.push(mechId);
    }
  }
  return result;
}

// Получить k вещества для мех-ма из TZ_MECH_TO_SUBS (0 если не найден)
function getSubKForMech(substanceId: string, mechId: TzMechId): number {
  const found = TZ_MECH_TO_SUBS[mechId].substances.find(s => s.substanceId.toLowerCase() === substanceId.toLowerCase());
  return found ? found.k : 0;
}

// ════════════════════════════════════════════════════════════════════════════
//  ПОКРЫТИЕ МАТРИЦЫ (28 мех × 6 органов)
// ════════════════════════════════════════════════════════════════════════════
function buildCoverageMatrix(
  subs: RecommendedSub[],
  activated?: ActivatedMech[],
): { coverage: OrganCoverage[]; gaps: { organId: TzOrganId; organLabel: string; mechId: TzMechId; mechLabel: string; suggestions: string[] }[] } {
  const organCoverage: OrganCoverage[] = [];
  const gaps: { organId: TzOrganId; organLabel: string; mechId: TzMechId; mechLabel: string; suggestions: string[] }[] = [];
  const activatedSet = activated ? new Set(activated.map(m => m.mechId)) : null;

  for (const organId of ALL_TZ_ORGANS) {
    const mechs: OrganMechCoverage[] = [];
    let coveredN = 0;
    let totalN = 0;
    for (const mechId of ALL_TZ_MECH_IDS) {
      const { organId: o } = mechOrganLabel(mechId);
      if (o !== organId) continue;
      // Если передан activated — считаем только активированные мехи в totalN
      if (activatedSet && !activatedSet.has(mechId)) continue;
      totalN++;
      // найти лучшую субстанцию для этого мех-ма из списка subs
      let bestK = 0; let bestSub = ''; let covered = false;
      for (const rs of subs) {
        const inCovered = rs.mechsCovered.includes(mechId);
        const k = getSubKForMech(rs.substanceId, mechId);
        if (!inCovered && k <= 0) continue;
        const effectiveK = k > 0 ? k : (rs.k > 0 ? rs.k * 0.4 : 0);
        if (effectiveK > bestK) {
          bestK = effectiveK; bestSub = rs.substanceId; covered = true;
        }
      }
      mechs.push({ mechId, covered, bestK, bestSub });
      if (covered) coveredN++;

      if (!covered) {
        // suggestions — топ-3 для этого мех-ма
        const sug = getSubsForMech(mechId, 3).map(s => s.substanceId);
        const { organLabel, mechLabel } = mechOrganLabel(mechId);
        gaps.push({ organId, organLabel, mechId, mechLabel, suggestions: sug });
      }
    }
    const percent = totalN ? Math.round((coveredN / totalN) * 100) : 0;
    organCoverage.push({
      organId,
      organLabel: TZ_SYSTEM_LABELS[organId] || organId,
      mechs,
      totalCovered: coveredN, totalMechs: totalN, coveragePercent: percent,
    });
  }
  return { coverage: organCoverage, gaps };
}

// ════════════════════════════════════════════════════════════════════════════
//  ОСНОВНЫЕ API: 3 пресета + ручной режим
// ════════════════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════════════════
//  ФАЗОВЫЕ НАЗНАЧЕНИЯ — логика auto-assign (hCG, AI, cabergoline, hepatic/renal)
//  Зеркалит engine.ts:62-168 (calculateSupportTZ), но для tz-mapper-engine.
// ════════════════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════════════════
//  АВТО-НАЗНАЧЕНИЕ: чёрные списки
// ════════════════════════════════════════════════════════════════════════════
const JOINT_BLOCK_AUTO = new Set([
  'boswellia', 'chondroitin', 'chondroitin_sulfate', 'collagen',
  'collagen_uc2', 'glucosamine', 'hyaluronic', 'hyaluronic_acid', 'msm',
  'gonadorelin', 'kisspeptin',
]);
const REPRO_COURSE_BLOCK_AUTO = new Set([
  'ashwagandha', 'boron', 'clomi', 'clomiphene', 'enclomiphene',
  'dhea', 'fadogia', 'letrozole', 'maca', 'tamoxifen', 'tamox',
  'tongkat_ali', 'tribulus', 'turkesterone', 'forskolin',
  'pharma_clomiphene', 'pharma_enclomiphene', 'pharma_letrozole',
  'fenugreek', 'dim', 'indinol', 'i3c', 'indole_3_carbinol',
]);
const RAAS_ALL = new Set([
  'telmisartan', 'losartan', 'valsartan', 'irbesartan', 'olmesartan', 'candesartan',
  'lisinopril', 'enalapril', 'ramipril', 'perindopril', 'captopril',
]);
const STATIN_ALL = new Set([
  'atorvastatin', 'rosuvastatin', 'simvastatin', 'pravastatin', 'pitavastatin',
  'red_yeast', 'red_yeast_rice',
]);

// ════════════════════════════════════════════════════════════════════════════
//  ПРОТОКОЛ v4 — специалист-фармацевт
//  Уровни: 1=база(всегда) 2=тест-соло 3=тандем(трен/нандрон/болденон) 4=орал
// ════════════════════════════════════════════════════════════════════════════
function computeProtocol(ctx: MapperCtx): PhaseAssignedDrug[] {
  const phase = detectPhase(ctx.phaseCtx);
  // v5: pedDoses (если задан) → peds. Иначе legacy aasIds → имитируем PEDDose без дозы.
  let peds: PEDDose[] = ctx.pedDoses || [];
  if (peds.length === 0 && ctx.aasIds && ctx.aasIds.length > 0) {
    peds = ctx.aasIds.map(id => ({ id, pClass: classifyPed(id) }));
  }
  const flags = derivePEDFlags(peds);
  if (peds.length === 0 && phase !== 'pct') return [];

  const isFemale = ctx.sex === 'female';
  const intensity = computeIntensityFactor(peds);
  const totalAAS = peds.filter(p => p.pClass.startsWith('aas_')).reduce((s, p) => s + (p.mgPerWeek ?? 0), 0);
  const result: PhaseAssignedDrug[] = [];
  const addedMap = new Map<string, PhaseAssignedDrug>();
  // Merge-max вместо first-wins: критические дозовые усиления (таурин 5 г на клене,
  // небиволол на тахикардии, бергамот 1000 мг) обновляют причину вместо молчаливого пропуска.
  const add = (
    id: string,
    reason: string,
    trigger: string,
    category: TzCategory,
    opts?: { upgrade?: boolean },
  ) => {
    const key = canonId(id);
    if (ctx.hasHCG && key === 'hcg') return;
    if (ctx.hasAI && (key === 'anastrozole' || key === 'tamoxifen' || key === 'letrozole' || key === 'exemestane')) return;
    if (isFemale && ['hcg', 'anastrozole', 'letrozole', 'exemestane', 'saw_palmetto', 'tadalafil'].includes(key)) return;
    const existing = addedMap.get(key);
    if (existing) {
      if (opts?.upgrade) {
        existing.reason = `${reason} (усилено поверх: ${existing.trigger})`;
        existing.trigger = trigger;
      }
      return;
    }
    const entry: PhaseAssignedDrug = { substanceId: id, reason, trigger, category };
    addedMap.set(key, entry);
    result.push(entry);
  };

  const labs = ctx.labs || {};
  const altVal = labs['ALT'] ?? 0;
  const astVal = labs['AST'] ?? 0;
  const ggtVal = labs['GGT'] ?? 0;
  const bilVal = labs['BILIRUBIN'] ?? labs['BIL'] ?? 0;
  const tgVal = labs['TRIGLYCERIDES'] ?? labs['TG'] ?? 0;
  const gluVal = labs['GLUCOSE'] ?? labs['GLU'] ?? labs['GLUCOSE_FAST'];
  const kVal = labs['POTASSIUM'] ?? labs['K'];
  const uacrVal = labs['UACR'] ?? 0;
  const protUrineVal = labs['PROTEIN_URINE'] ?? 0;
  const hctVal = labs['HEMATOCRIT'] ?? labs['HCT'] ?? 0;
  const lftElevated = altVal > (isFemale ? 31 : 40) || astVal > (isFemale ? 31 : 40) || ggtVal > (isFemale ? 31 : 55) || bilVal > 21;
  const bpLow = ctx.bpSystolic != null && ctx.bpSystolic < 115;
  const bpElevated = ctx.bpSystolic != null && ctx.bpSystolic >= 135;
  const hrElevated = ctx.heartRate != null && ctx.heartRate > 80;
  const symptoms = ctx.symptoms || [];

  // ─── 🛑 WINSTROL + ANADROL — ОБЯЗАТЕЛЬНЫЙ ПРОТОКОЛ ───
  // Крайне гепатотоксичная и липидно-разрушительная комбинация (↓HDL до 50%+).
  // Ниацин 1500 мг УБРАН (усиливает гепатотоксичность оралов и ИР);
  // Омега-3 заменена на Бергамот + Псиллиум + Астаксантин (Омега-3 только при TG > 1.7).
  if (flags.isWinnyPlusOxy) {
    add('nac', 'NAC 1800 мг — ОБЯЗАТЕЛЬНО: глутатион (фаза II детокс) при Winny+Oxy', '🛑 Winny+Anadrol: обязательный протокол', 'hepatoprotector');
    add('tudca', 'TUDCA 500–1000 мг ИЛИ УДХК 500–750 мг (на выбор, не совмещать) — ОБЯЗАТЕЛЬНО: BSEP-желчеотток при Winny+Oxy', '🛑 Winny+Anadrol: обязательный протокол', 'hepatoprotector');
    add('milk_thistle', 'Силимарин (расторопша) 600 мг — ОБЯЗАТЕЛЬНО: стабилизация мембран гепатоцитов', '🛑 Winny+Anadrol: обязательный протокол', 'hepatoprotector');
    add('bergamot', 'Бергамот 1000 мг — ОБЯЗАТЕЛЬНО: липиды без нагрузки на печень (вместо ниацина)', '🛑 Winny+Anadrol: обязательный протокол', 'cardioprotector');
    add('fiber', 'Псиллиум (клетчатка) 10–15 г — связывание жёлчных кислот и ↓ ЛПНП/ApoB (обсудить с врачом Эзетимиб 10 мг)', '🛑 Winny+Anadrol: обязательный протокол', 'other');
    add('coq10', 'CoQ10 200 мг — митохондрии миокарда/гепатоцитов', '🛑 Winny+Anadrol: обязательный протокол', 'antioxidant');
  }

  // ─── УРОВЕНЬ 1: БАЗА (дифференцирована по нагрузке и показаниям; БЕЗ слепых Rx) ───
  if (flags.hasAAS || flags.hasSarm) {
    const isLowLoadCourse = !flags.hasOral17 && !flags.hasTren && !flags.hasNandrolone && !flags.hasBold && totalAAS <= 200 && intensity < 0.85;
    const telDose = Math.min(80, Math.round(doseByIntensity(20, 80, intensity) / 10) * 10);
    const tudcaDose = Math.min(1000, Math.round(doseByIntensity(250, 500, intensity) * (flags.hasOral17 ? 2 : 1)));
    const nacDose = Math.min(1800, Math.round(doseByIntensity(600, 1200, intensity) * (flags.hasOral17 ? 1.5 : 1)));

    add('hydration', 'Гидратация — базовая поддержка объёма плазмы и гемоконцентрации', 'Любой активный PED-курс', 'other');
    add('cardio_aerobic', 'Кардио — базовая эндотелиальная и реологическая поддержка', 'Любой активный PED-курс', 'other');
    add('electrolyte_balance', 'Электролиты Na/K/Mg — базовая поддержка водно-электролитного баланса; контроль K⁺/Na⁺/Mg²⁺ обязателен', 'Любой активный PED-курс', 'mineral');
    add('daily_steps', 'Бытовая активность 10 000+ шагов/день — NEAT: реология, эндотелий, липиды', 'Любой активный PED-курс', 'other');
    add('no_smoking', 'Отказ от курения — эндотелий, CO-Hb/гемоконцентрация, атерогенный риск', 'Любой активный PED-курс', 'other');
    add('no_alcohol', 'Отказ от алкоголя — печень (ГГТ/ЩФ/жир), липиды, АД, ЦНС', 'Любой активный PED-курс', 'other');

    // Rx Telmisartan (max 80 мг): строго по АД/почкам (протеинурия/UACR) (не при гипотонии, не вслепую)
    if (!bpLow && (bpElevated || protUrineVal > 0.15 || uacrVal >= 30)) {
      add('telmisartan', `Telmisartan ${telDose} мг (Rx — врач) — ARB + PPAR-γ: контроль АД/ЛЖ/нефропротекция`, bpElevated ? `АД ≥${ctx.bpSystolic} мм рт.ст.` : 'Протеинурия / риск почек', 'pharma');
    }
    // Rx Nebivolol: только по ЧСС > 80 или АГ ≥ 140 (не при гипотонии!)
    if (!bpLow && (hrElevated || (ctx.bpSystolic != null && ctx.bpSystolic >= 140))) {
      add('nebivolol', 'Nebivolol 2.5–5 мг (Rx — врач) — β1-селективный блокатор + NO при ЧСС >80 / АГ; контроль АД и ЧСС', hrElevated ? `ЧСС ${ctx.heartRate} уд/мин` : `АД ≥${ctx.bpSystolic}`, 'pharma');
    }
    // Rx Tadalafil: только при низком либидо / симптомах простаты / ЭД
    if (!isFemale && (ctx.libidoLow || symptoms.includes('low_libido') || symptoms.includes('prostate_symptoms'))) {
      add('tadalafil', 'Tadalafil 5 мг/сут (Rx — врач) — PDE5i при сниженном либидо / симптомах ДГПЖ', 'Симптом: либидо / ДГПЖ', 'pharma');
    }

    if (flags.hasNandrolone || !isLowLoadCourse) {
      add('agmatine', flags.hasNandrolone
        ? 'Agmatine 1 г 2р/день — обязательный компонент профиля нандролона: NMDA/NO-модуляция, поддержка дофаминергического и эндотелиального контуров'
        : 'Agmatine 1 г 2р/день — eNOS → NO, инсулин-сенситайзер',
        flags.hasNandrolone ? 'Нандролон/19-nor в курсе' : 'PED в курсе', 'amino');
    }

    // TUDCA / УДХК: при 17α-оралах, тренболоне или повышенных ЛФТ (не слепо на низкодозовом TRT/SARM)
    if (flags.hasOral17 || flags.hasTren || lftElevated) {
      add('tudca', `TUDCA ${tudcaDose} мг ИЛИ УДХК 500–750 мг (на выбор, не совмещать) — BSEP-желчеотток и антихолестаз`, flags.hasOral17 ? '17α-орал в курсе' : (lftElevated ? 'Повышены маркеры печени' : 'Тренболон в курсе'), 'hepatoprotector');
    }
    if (!isLowLoadCourse || flags.hasOral17 || lftElevated) {
      add('nac', `NAC ${nacDose} мг — глутатион (фаза II детокс)${flags.hasOral17 ? ' (×1.5 орал)' : ''}`, 'PED в курсе', 'hepatoprotector');
    }

    // Липидно-кардио защита: Бергамот + CoQ10 + Астаксантин вместо слепой Омега-3.
    // Омега-3 (очищенная ЭПК) добавляется ТОЛЬКО при TG > 1.7 ммоль/л.
    add('coq10', 'CoQ10 100–200 мг — митохондрии миокарда, кофактор', 'PED в курсе', 'antioxidant');
    if (!isLowLoadCourse) {
      add('bergamot', 'Бергамот 500–1000 мг — полифенолы для ЛПНП/АпоВ без нагрузки на печень', 'PED-курс (липиды)', 'cardioprotector');
      add('astaxanthin', 'Astaxanthin 4 мг — антиоксидант мембран', 'PED-курс', 'antioxidant');
      add('tmg', 'TMG 1000 мг — донатор CH₃ → ↓ гомоцистеин', 'PED в курсе', 'amino');
      add('taurine', 'Taurine 1000–2000 мг — осмолит, кардиопротектор', 'PED в курсе', 'amino');
    }
    if (tgVal > 1.7) {
      add('omega3', 'Очищенная ЭПК (Омакор / икосапент этил) 2–4 г — только по триглицеридам (TG > 1.7); избегать окисленного дешёвого рыбьего жира', `TG ${tgVal} ммоль/л`, 'cardioprotector');
    }

    // hCG: строго мужчинам, на подавляющих ААС (не SARMs соло!) и в фазах course/fertility
    if (!isFemale && flags.hasAAS && !ctx.hasHCG && (phase === 'course' || phase === 'fertility')) {
      const hcgDose = totalAAS <= 500 ? '500 МЕ 2р/нед' : totalAAS <= 1000 ? '750 МЕ 2р/нед' : '1000 МЕ 2-3р/нед';
      add('hcg', `hCG ${hcgDose} (Rx — врач) — клетки Лейдига (HPTA), профилактика атрофии на курсе ${totalAAS} мг/нед ААС`, 'ААС в курсе (мужчины)', 'hormonal');
    }
  }

  // ─── ЭСТРОГЕН / АРОМАТИЗАЦИЯ (строгий lab/symptom gate + учёт Болденона!) ───
  if (!isFemale) {
    const aromAAS = peds.filter(p =>
      p.pClass === 'aas_test' ||
      p.pClass === 'aas_nandrolone' ||
      p.pClass === 'aas_oral_dbol' ||
      resolvePedAlias(p.id).includes('trest')
    ).reduce((sum, p) => sum + (p.mgPerWeek || 0), 0);
    const hasAromatizing = aromAAS > 0 || flags.hasTest || flags.hasNandrolone || peds.some(p => p.pClass === 'aas_oral_dbol');
    const e2Val = ctx.e2Level;
    const e2Crash = e2Val != null && e2Val < 20;
    const e2High = e2Val != null && e2Val > (flags.hasBold ? 50 : 45);
    const hasGyno = symptoms.includes('gynecomastia');
    const hasOxy = peds.some(p => p.pClass === 'aas_oral_oxy');

    if (hasAromatizing && !e2Crash && (e2High || (hasGyno && !flags.hasBold))) {
      const aiDose = aromAAS <= 600 ? '0.25 мг 2р/нед' : '0.5 мг 2р/нед';
      const oxyNote = hasOxy ? ' ⚠ Anadrol: AI НЕ работает при гино от оксиметолона — нужен Tamoxifen' : '';
      add('anastrozole', `Anastrozole ${aiDose} (Rx — врач) — титровать по чувств. E2 к 20–40 пг/мл (ниже 15 не подавлять; онко-дозу 1 мг/сут НЕ применять)${oxyNote}`, e2High ? `E2 ${e2Val} пг/мл` : 'Симптом гинекомастии', 'pharma');
    }

    if (flags.hasTest && intensity >= 1.0) {
      add('pycnogenol', 'Pycnogenol 150 мг — eNOS + защита эндотелия', 'Тестостерон', 'antioxidant');
      add('citrulline', 'Citrulline 6 г — NO-предшественник', 'Тестостерон', 'amino');
      add('bergamot', 'Бергамот 500–1000 мг — липидный контроль', 'Тестостерон', 'cardioprotector');
    }
  }

  // ─── НАНДРОЛОН — особый профиль (прогестаген, объём, NO) ───
  if (flags.hasNandrolone) {
    add('hesperidin', 'Hesperidin 500 + Diosmin 450 — венотоник (объём, отёки)', 'Нандролон (отёки)', 'cardioprotector');
    add('astragalus', 'Astragalus 500 мг — защита клубочков', 'Нандролон', 'nephroprotector');
    add('cordyceps', 'Cordyceps 1000 мг — ↓ BUN/креатинин', 'Нандролон', 'nephroprotector');
  }

  // ─── ТРЕНБОЛОН — aggressive profile (нейро, липиды, почки; БЕЗ профилактического каберголина и БЕЗ одуванчика) ───
  if (flags.hasTren) {
    const tp = peds.find(p => p.pClass === 'aas_tren');
    const tMg = tp?.mgPerWeek ?? 200;
    const trenIntens = (tMg / 500) * 3.0;
    const tudcaTren = Math.min(1000, Math.round(500 * (1 + trenIntens * 0.25)));
    add('tudca', `TUDCA ${tudcaTren} мг ИЛИ УДХК 500–750 мг (на выбор, не совмещать) — защита печени/желчеоттока на тренболоне`, 'Тренболон (печень)', 'hepatoprotector', { upgrade: true });
    add('astragalus', `Astragalus ${Math.round(500 * (1 + trenIntens * 0.5))} мг — клубочки (трен-нефротокс)`, 'Тренболон', 'nephroprotector', { upgrade: true });
    add('cordyceps', `Cordyceps ${Math.round(1000 * (1 + trenIntens * 0.3))} мг — BUN/креатинин`, 'Тренболон', 'nephroprotector', { upgrade: true });
    add('alpha_lipoic', 'Alpha-lipoic 300 мг — Nrf2 (трен окислительный)', 'Тренболон', 'antioxidant');
    add('curcumin', 'Curcumin 500 мг — NF-κB (↓ CRP/IL-6)', 'Тренболон', 'antiinflam');
    add('berberine', 'Berberine 1000–1500 мг — AMPK (инсулинорезистентность)', 'Тренболон', 'other');
    add('hesperidin', 'Hesperidin 500 + Diosmin 450 — венотоник', 'Тренболон', 'cardioprotector');
    add('magnesium_l_threonate', 'Magnesium L-треонат 2000 мг (≈144 мг элементарного Mg) — нейронагрузка 19-nor, NMDA/GABA и сон', 'Тренболон (ЦНС)', 'mineral');
    add('phosphatidylserine', 'Фосфатидилсерин 300–400 мг — стресс/HPA-контур 19-nor', 'Тренболон (ЦНС)', 'neuroprotector');
    add('vitamin_b12', 'Витамин B12 1000 мкг — нейрометаболическая поддержка', 'Тренболон (ЦНС)', 'vitamin');
    add('theanine', 'L-Theanine 200 мг — нейропротекция (трен-нейротокс) + сон', 'Тренболон (ЦНС)', 'amino');
    add('glycine', 'Glycine 3 г — сон, нейропротекция', 'Тренболон (ЦНС)', 'amino');
  }

  // ─── БОЛДЕНОН — понижает E2 (обязательный контроль E2!) + гемато-контроль ───
  if (flags.hasBold) {
    const hctHigh = hctVal >= (isFemale ? 48 : 51);
    if (hctHigh || intensity > 1.3) {
      add('nattokinase', 'Nattokinase 100 мг — мягкий фибринолиз под контролем коагулограммы', hctHigh ? `Болденон + HCT ${hctVal}%` : 'Болденон (HCT-контроль)', 'cardioprotector');
    }
  }

  // ─── Фибринолиз на тяжёлых курсах (только 1–2 позиции при высокой нагрузке, без слепого трио на любой курс) ───
  if (!flags.hasBold && flags.hasAAS && (intensity > 1.5 || hctVal >= (isFemale ? 48 : 51))) {
    add('nattokinase', `Nattokinase 100 мг — реология/фибринолиз (интенсивность ${intensity.toFixed(1)})`, 'Жёсткий курс / HCT', 'cardioprotector');
  }

  // ─── ДГТ-inject (Masteron, Primo) — анти-эстро, липиды↓↓ (без ниацина!) ───
  if (flags.hasDhtInject) {
    add('bergamot', 'Бергамот 1000 мг — ↑ ЛПВП / ↓ ЛПНП на Masteron/Primo (безопасная замена ниацина)', 'ДГТ-inject (липиды)', 'cardioprotector', { upgrade: true });
    add('fiber', 'Псиллиум 10 г — связывание жёлчных кислот, ↓ ЛПНП/ApoB', 'ДГТ-inject (липиды)', 'other');
  }

  // ─── ОРАЛЫ 17α: общее + спец ───
  if (flags.hasOral17) {
    add('milk_thistle', 'Силимарин (расторопша) 600 мг — стабилизация мембран гепатоцитов', 'Орал 17α', 'hepatoprotector');
  }

  // ─── WINSTROL special: липиды + суставы (БЕЗ ниацина и БЕЗ омега-3 6 г!) ───
  if (peds.some(p => p.pClass === 'aas_oral_winny')) {
    add('bergamot', 'Бергамот 1000 мг — спасение липидов на Winstrol (вместо гепатотоксичного ниацина)', 'Winstrol (липиды)', 'cardioprotector', { upgrade: true });
    add('fiber', 'Псиллиум 10–15 г — связывание холестерина и ↓ ЛПНП/ApoB на Winstrol', 'Winstrol (липиды)', 'other');
    add('garlic', 'Экстракт чеснока 1200 мг — ↓ ЛПНП и агрегации (Winstrol)', 'Winstrol (липиды)', 'cardioprotector');
    add('collagen', 'Коллаген II/гидролизат 10 г + Вит. C — защита сухожилий на сухом станозололе', 'Winstrol (суставы)', 'amino');
  }

  // ─── OXYMETHOLONE (Anadrol) special ───
  if (peds.some(p => p.pClass === 'aas_oral_oxy')) {
    add('hesperidin', 'Hesperidin 500 + Diosmin 450 — венотоник', 'Anadrol (отеки)', 'cardioprotector');
    if (symptoms.includes('gynecomastia')) {
      add('tamoxifen', 'Tamoxifen 20 мг (Rx — врач) — ⚠ ТОЛЬКО ПРИ ГИНО (на Anadrol AI не работает, нужен SERM)', 'Anadrol + гино', 'pharma');
    }
    if (symptoms.includes('edema_severe') && !bpLow) {
      add('hydrochlorothiazide', 'Гидрохлоротиазид 12.5–25 мг/утро (Rx — врач) — отёки на Anadrol, мониторинг K⁺/Na⁺', 'Anadrol + отёки', 'pharma');
      if (kVal == null || kVal <= 4.5) {
        add('potassium', 'Калий 200 мг — восполнение при приёме тиазида (только если K⁺ ≤4.5)', 'Anadrol + отёки (K⁺)', 'mineral');
      }
    }
  }

  // ─── GH (somatropin) — ИР-контроль + BP/отёки ───
  if (flags.hasGH) {
    const ghP = peds.find(p => p.pClass === 'gh');
    const ghIU = ghP?.iuPerDay ?? 4;
    const gluLow = gluVal != null && gluVal < 4.2;
    if (!gluLow && (ghIU > 4 || (gluVal != null && gluVal >= 5.6))) {
      const berberineDose = ghIU > 6 ? '1500–2000 мг' : '1000 мг';
      add('berberine', `Berberine ${berberineDose} — AMPK (GH-индуцированная ИР)`, `GH ${ghIU} МЕ/день`, 'other');
      add('alpha_lipoic', 'Alpha-lipoic 300 мг — инсулин-чувствительность (GH)', 'GH', 'antioxidant');
    }
    add('taurine', `Taurine ${ghIU > 4 ? '2000' : '1000'} мг — осмолит (GH ↑ задержка воды)`, 'GH', 'amino', { upgrade: ghIU > 4 });
    add('hesperidin', 'Hesperidin 500 + Diosmin 450 — венотоник (GH отёки/АД)', 'GH', 'cardioprotector');
    add('astaxanthin', 'Astaxanthin 4 мг — антиоксидант (GH)', 'GH', 'antioxidant');
    if (ghIU > 6 && !gluLow && (gluVal == null || gluVal >= 5.6)) {
      add('metformin', 'Metformin 500 мг (Rx — врач) — при GH >6 МЕ и росте глюкозы/HOMA-IR', 'GH >6 МЕ', 'pharma');
    }
  }

  // ─── INSULIN — ⚠ ГИПОГЛИКЕМИЯ И ГИПОКАЛИЕМИЯ ───
  if (flags.hasInsulin) {
    const iP = peds.find(p => p.pClass === 'insulin');
    const iIU = iP?.iuPerDay ?? 10;
    const gluOkForSensitizer = gluVal == null ? false : gluVal >= 5.6;
    if (gluOkForSensitizer) {
      add('berberine', `Berberine ${iIU > 15 ? '1500' : '1000'} мг — только при гипергликемии/ИР на фоне инсулина`, `Insulin ${iIU} МЕ + глюкоза ${gluVal}`, 'other');
      add('alpha_lipoic', 'Alpha-lipoic 300 мг — инсулин-чувствительность (при глюкозе ≥5.6)', 'Insulin', 'antioxidant');
      if (iIU > 20) {
        add('metformin', 'Metformin 500 мг (Rx — врач) — только при подтверждённой ИР (не при риске гипо!)', 'Insulin >20 МЕ', 'pharma');
      }
    }
    add('magnesium', 'Magnesium 400–600 мг — внутриклеточный транспорт и ритм сердца', 'Insulin', 'mineral');
    add('taurine', 'Taurine 2000 мг — защита миокарда и осморегуляция при инсулине', 'Insulin', 'amino', { upgrade: true });
  }

  // ─── IGF-1 (LR3/DES) — ⚠ ГИПОГЛИКЕМИЯ (ЗАПРЕТ берберина и АЛК!) ───
  if (flags.hasIGF) {
    add('glycine', 'Glycine 3 г — mTOR и восстановление тканей (IGF-1)', 'IGF-1', 'amino');
    add('taurine', 'Taurine 2000 мг — осмолит и защита от гипогликемического стресса', 'IGF-1', 'amino', { upgrade: true });
  }

  // ─── MGF ───
  if (flags.hasMGF) {
    add('glycine', 'Glycine 3 г — satellite cell proliferation (mTOR)', 'MGF', 'amino');
    add('taurine', 'Taurine 2000 мг — cell volume', 'MGF', 'amino', { upgrade: true });
    add('vitamin_b_complex', 'B-Complex — метилирование (satellite proliferation)', 'MGF', 'vitamin');
  }

  // ─── CLENBUTEROL — истощает таурин и K⁺/Mg²⁺ (upgrade поверх базы!) ───
  if (flags.hasClenbut) {
    add('taurine', 'Taurine 3–5 г/сут, разделённо на 3 приёма — ⚠ Clen истощает таурин (судороги, тахикардия)', 'Clenbuterol', 'amino', { upgrade: true });
    add('magnesium', 'Magnesium 400–600 мг — судороги/аритмия (β2-агонист)', 'Clenbuterol', 'mineral', { upgrade: true });
    if (kVal == null || kVal <= 4.8) {
      add('potassium', 'Potassium 200–400 мг/сут — восполнение при отсутствии гиперкалиемии (Clen ↓K⁺, риск аритмии)', 'Clenbuterol', 'mineral');
    }
    add('coq10', 'CoQ10 200 мг — митохондрии миокарда (Clen тахикардия/нагрузка)', 'Clenbuterol', 'antioxidant');
  }

  // ─── T3/T4 (тиреоид) — кардиозащита (при ЧСС >80) + костная протекция ───
  if (flags.hasT3 || flags.hasT4) {
    if (!bpLow && (hrElevated || ctx.heartRate == null)) {
      add('nebivolol', 'Nebivolol 2.5–5 мг (Rx — врач) — при ЧСС >80 в покое (T3/T4 ↑HR, риск тахиаритмии); контроль ЧСС и АД ежедневно', 'Thyroid (тахикардия)', 'pharma', { upgrade: true });
    }
    add('calcium', 'Calcium 1000 мг + D3 2000 МЕ + K2 100 мкг — костная протекция (T3/T4 ↑ резорбцию кости)', 'Thyroid (кости)', 'mineral');
    add('magnesium', 'Magnesium 400 мг — костная протекция + антиаритмический', 'Thyroid (кости/сердце)', 'mineral');
    add('melatonin', 'Melatonin 0.3–1 мг — сон (T3 insomnia), строго вечером за 30–60 мин до сна', 'Thyroid (сон)', 'other');
    add('coq10', 'CoQ10 200 мг — митохондрии миокарда', 'Thyroid (сердце)', 'antioxidant');
  }

  return result;
}

// ── H3/H4: клинические предупреждения по комбинациям в протоколе ──
function computeProtocolWarnings(protocolIds: string[], flags?: ReturnType<typeof derivePEDFlags>, ctx?: MapperCtx): string[] {
  const ids = protocolIds.map(s => s.toLowerCase());
  const has = (x: string) => ids.includes(x);
  const w: string[] = [];
  if (flags?.hasNandrolone || flags?.hasTren) {
    w.push('⚠ КАБЕРГОЛИН НЕ НАЗНАЧЕН: при 19-nor (тренболон/нандролон) нужен анализ PRL, повторное подтверждение/макропролактин и обязательное назначение врача. Не принимать профилактически.');
  }
  if (flags?.hasBold) {
    w.push('⚠ БОЛДЕНОН СНИЖАЕТ ЭСТРАДИОЛ (E2): обязательный контроль чувств. E2 через 4–6 нед! Не принимать ИА профилактически — высокий риск краша эстрадиола (суставы, либидо, липиды, депрессия).');
  }
  if (has('tadalafil') && has('telmisartan') && has('nebivolol')) {
    w.push('⚠ ГИПОТОНИЯ: tadalafil + telmisartan + nebivolol одновременно — ежедневный контроль АД (цель систолическое >100 мм рт.ст.); при головокружении/слабости снизить дозу telmisartan или nebivolol');
  }
  if (has('tadalafil') && has('telmisartan') && !has('nebivolol')) {
    w.push('⚠ ГИПОТОНИЯ: tadalafil + telmisartan — контроль АД (оба снижают); при добавлении небиволола риск усиливается');
  }
  const hasFib = has('serrapeptase') || has('nattokinase') || has('bromelain');
  // При высокодозной омега-3 (>3 г/сут) кровотечение-стек считает единый
  // bleedingStackHits ниже — чтобы не дублировать предупреждение дважды.
  const omega3HighDose = typeof ctx?.omega3DoseMg === 'number' && Number.isFinite(ctx.omega3DoseMg) && ctx.omega3DoseMg > OMEGA3_BLEEDING_DOSE_MG;
  if (has('omega3') && hasFib && !omega3HighDose) {
    w.push('⚠ КРОВОТЕЧЕНИЕ: ЭПК/омега-3 + фибринолитики (серрапептаза/наттокиназа/бромелайн) — отменить ЗА 1-2 нед до операции, инъекций, травмопасных тренировок; контроль коагулограммы');
  }
  if (flags?.isWinnyPlusOxy) {
    w.push(`🛑 WINSTROL + ANADROL — КРИТИЧЕСКАЯ КОМБИНАЦИЯ: крайне гепатотоксична и разрушает липидный профиль (↓HDL до 50%+). ОБЯЗАТЕЛЬНЫЙ ПРОТОКОЛ: NAC 1800 мг + TUDCA 500–1000 мг ИЛИ УДХК 500–750 мг + Силимарин 600 мг + Бергамот 1000 мг + Псиллиум 10–15 г + CoQ10 200 мг (обсудить с врачом Эзетимиб 10 мг; ниацин исключён!). Контроль АЛТ/АСТ КАЖДЫЕ 2 НЕД — при АЛТ/АСТ >2×ВГН (♂ >${LFT_STAGE_ULN.reduce.male} / ♀ >${LFT_STAGE_ULN.reduce.female}) немедленная отмена. Анастрозол НЕ работает при гинекомастии на оксиметолоне — нужен тамоксифен. НЕ держать комбо >4 нед.`);
  }
  if (flags?.isMultiOral) {
    w.push('🛑 МУЛЬТИ-ОРАЛ (несколько 17α-алкилированных): кумулятивная гепатотоксичность. Не держать >6-8 нед, АЛТ/АСТ каждые 2 нед, обязателен TUDCA или УДХК + NAC + силимарин, при АЛТ>200 — СТОП');
  }
  if (flags?.hasNandrolone && !flags?.hasTest && ctx?.sex !== 'female') {
    w.push(`⚠ Нандролон без базового тестостерона: контроль пролактина и E2 по анализам; при подтверждённом росте E2 >45 пг/мл обсудить с врачом ИА (${AI_E2_TARGET}), без анализов не принимать.`);
  }
  if (flags?.isGHPlusInsulin) {
    w.push('⚠ GH + ИНСУЛИН: выраженная инсулинорезистентность + риск тяжёлой гипогликемии и гипокалиемии. Контроль глюкозы и K⁺; инсулин только под углеводы, глюкоза всегда под рукой; Берберин/Метформин — только при росте глюкозы/ИР.');
  }
  if (flags?.hasIGF) {
    w.push('⚠ IGF-1: острый риск гипогликемии! Берберин, АЛК и метформин исключены при нормальной/низкой глюкозе; контролировать глюкозу и иметь быстрые углеводы под рукой.');
  }
  return w;
}

// ── H5: структурированный график лабораторного мониторинга ──
function buildMonitoringPlan(ctx: MapperCtx, flags: ReturnType<typeof derivePEDFlags>, phase: PhaseKey): string {
  if (phase === 'pct') {
    const longEster = isLongEsterHalfLife(ctx.phaseCtx?.esterHalfLifeHours);
    return 'Мониторинг ПКТ:\n• Нед 2 после отмены: ЛГ, ФСГ, общ. тестостерон, эстрадиол, пролактин\n• Нед 6 после отмены: ЛГ, ФСГ, общ. тестостерон, эстрадиол\n'
      + (longEster
        ? '• Длинные эфиры → hCG-bridge 500–1000 МЕ 2×/нед × 2–3 нед → затем SERM (карточка K6)'
        : '• Короткие эфиры → SERM сразу (тамоксифен 20 мг ИЛИ энкломифен 12.5–25 мг ИЛИ кломифен 25–50 мг; карточка K6)')
      + '\n• Кортизол (утро) + липиды + HCT на выходе\n• При невосстановлении HPTA (>6 нед, ЛГ/ФСГ < 50% нормы) — эндокринолог';
  }
  const onPED = flags.hasAAS || flags.hasSarm || flags.hasGH || flags.hasInsulin || flags.hasIGF;
  if (!onPED) return '';
  const lines: string[] = [];
  if (Object.keys(ctx.labs || {}).length === 0) {
    lines.push('⚠ Анализы отсутствуют: базовая поддержка рассчитана по фармакологии и фазе, но фактический уровень рисков не подтверждён.');
  }
  lines.push('• 0 нед (исходно): ОАК+БХ (АЛТ/АСТ/ГГТ/билирубин/ЩФ), липидограмма, эстрадиол, пролактин, ТТГ, глюкоза/HbA1c, креатинин/eGFR, АД, ЧСС, PSA (мужчины >40л или при наличии ААС)');
  lines.push('• 0 нед (исходно, расширенно): гомоцистеин + B12/фолат, АпоВ, Лп(a) однократно, hs-CRP, ОАМ+UACR, ферритин/D3 (карточка K0)');
  const pedsForBbv = ctx.pedDoses || [];
  if (isInjectableCourse(pedsForBbv, flags)) {
    lines.push('• 0 нед (инъекционный курс): BBV — HIV + HBsAg/anti-HBs + anti-HCV + вакцинация HBV (карточка K10)');
  }
  if (flags.hasOral17) lines.push(`• каждые 2 нед: АЛТ/АСТ (орал 17α — гепатотоксичность). ${LFT_REDUCE_BOTH}`);
  else lines.push('• 4 нед: АД, ЧСС, HCT/гемоглобин, АЛТ/АСТ');
  lines.push('• 4 нед: HCT, ферритин (управление эритроцитозом), эстрадиол (титрация AI), пролактин (nandrolone/tren)');
  lines.push(`• 8 нед: ОАК+БХ+липидограмма, эстрадиол, пролактин, ТТГ, УЗИ печени и предстательной железы, D-димер (при HCT>${HCT_THRESHOLDS.male.block}%, ♀ >${HCT_THRESHOLDS.female.block}%)`);
  lines.push('• 8 нед (расширенно): гомоцистеин/B12/фолат + АпоВ + hs-CRP (карточка K3)');
  lines.push('• 12 нед: как на 8 нед');
  if (flags.hasGH) lines.push('• при GH: глюкоза натощак + HbA1c каждые 4 нед, IGF-1 каждые 6-8 нед (титрация дозы, цель — верхняя граница возрастной нормы)');
  if (flags.hasInsulin) lines.push('• при инсулине: глюкоза натощак + через 2 ч после еды каждые 4 нед, K+ каждые 4 нед');
  if (flags.hasIGF) lines.push('• при IGF-1: глюкоза 3р/сут в первую неделю (риск гипогликемии), далее натощак каждую нед');
  if (flags.hasClenbut) lines.push('• при кленбутероле: K+, Na+, магний, креатинин каждые 2 нед (электролитный дисбаланс), ЧСС/АД ежедневно');
  if (flags.hasT3 || flags.hasT4) lines.push('• при T3/T4: ТТГ, своб.T3, своб.T4 каждые 4 нед, кальций/PTH/вит.D (костная защита), ЧСС/АД');
  if (flags.hasTren) lines.push('• при тренболоне: ЧСС/АД ежедневно, сон/тревога/раздражительность ежедневно, креатинин/eGFR/UACR/K/Na/Mg каждые 2-4 нед, PRL/E2 каждые 4 нед; ЭКГ при тахикардии/боли/одышке');
  if (flags.hasNandrolone) lines.push('• при нандролоне: PRL с повторным подтверждением при отклонении, E2/TT/FT/LH/FSH/SHBG каждые 4 нед; либидо/эректильная функция и симптомы гинекомастии в дневнике');
  if (flags.hasBold) lines.push('• при болденоне/DHB: ОАК (HCT/HGB/RBC/PLT) каждые 2-4 нед, ferritin/iron/transferrin saturation; при HCT↑ — обсуждение эритроцитафереза/флеботомии только с врачом');
  if (phase === 'bridge') lines.push('• мост: повтор липидов, ОАК, АЛТ/АСТ, АД/ЧСС каждые 6 нед; сохранять контроль HCT и E2');
  if (phase === 'fertility') lines.push('• фертильность: спермограмма + LH/FSH/TT/E2/PRL каждые 6-8 нед; hCG/FSH-схема только под врачом');
  if (phase === 'trt') lines.push('• TRT: ОАК/HCT, PSA, E2, TT/FT/SHBG, липиды и АД каждые 8-12 нед после стабилизации, чаще при отклонениях');
  lines.push('• внепланово при симптомах: головная боль, желтуха, отёки, гинекомастия, боль в груди, одышка, тахикардия >100, АД >160/100');
  lines.push('• дельта-правила (нужен baseline K0): HCT Δ+5 п.п. → флеботомия; АЛТ >2× своего baseline; HDL −40%; E2 −30% от steady-state → AI избыточен');
  return lines.join('\n');
}

// ════════════════════════════════════════════════════════════════════════════
//  СТРУКТУРИРОВАННЫЙ МОНИТОРИНГ — единая графа «Мониторинг и анализы»
//  baseline (до курса) → daily → week2 → week4 → week8 → post → urgent.
//  Учитывает фазу, препараты (PED-флаги) и целевые диапазоны.
// ════════════════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════════════════
//  DOCTOR_CONTROLLED_IDS — рецептурные/врачебные препараты.
//  Доступны к выбору в попапах, но в плане помечаются
//  «под обязательным контролем врача».
// ════════════════════════════════════════════════════════════════════════════
export const DOCTOR_CONTROLLED_IDS = new Set<string>([
  // АД/сердце
  'tadalafil', 'telmisartan', 'nebivolol', 'metoprolol', 'bisoprolol',
  'atorvastatin', 'rosuvastatin', 'simvastatin', 'pravastatin',
  // Гормоны/ПКТ
  'anastrozole', 'letrozole', 'exemestane', 'tamoxifen', 'clomiphene',
  'enclomiphene', 'cabergoline', 'hcg', 'finasteride',
  // Метаболизм
  'metformin', 'pioglitazone',
  // Диуретики/электролиты Rx
  'spironolactone', 'hydrochlorothiazide', 'indapamide', 'eplerenone',
  // Антикоагулянты/антиагреганты Rx
  'warfarin', 'enoxaparin', 'sulodexide', 'lumbrokinase', 'dipyridamole',
  'pentoxifylline', 'apixaban', 'rivaroxaban', 'dabigatran',
  // Нейро Rx (LV3/LV4)
  'memantine', 'lamotrigine', 'amantadine', 'guanfacine', 'tizanidine',
  'fluvoxamine', 'naltrexone', 'dihexa', 'tropoflavin', 'phenylpiracetam',
  'fasoracetam', 'bromantane', 'pregnenolone', 'noopept',
  // Пептиды (исследовательские)
  'bpc157', 'tb500', 'ghk_cu', 'bpc_157', 'thymosin_beta4',
]);

export function isDoctorControlled(id: string): boolean {
  return DOCTOR_CONTROLLED_IDS.has(String(id || '').toLowerCase());
}

export interface SupportRisk {
  id: string;
  label: string;
  level: 'low' | 'medium' | 'high';
  detail: string;
}

// ════════════════════════════════════════════════════════════════════════════
//  РИСКИ ПОДДЕРЖКИ — комбинаторные риски самого плана поддержки
//  (не курса): гипотония, гиперкалиемия, кровотечение, гепато-, гипогликемия,
//  CYP3A4-нагрузка. Калькулируются по итоговому составу subs.
// ════════════════════════════════════════════════════════════════════════════
export function buildSupportRisks(subs: RecommendedSub[], pedFlags?: PEDFlags, labs?: Record<string, number>): SupportRisk[] {
  const ids = new Set(subs.map(s => canonId(s.substanceId)));
  const has = (x: string) => ids.has(x);
  const risks: SupportRisk[] = [];

  const hypoPairs: Array<[string, string]> = [
    ['tadalafil', 'Тадалафил'],
    ['telmisartan', 'Тельмисартан'],
    ['nebivolol', 'Небиволол'],
  ];
  const activeHypoLabels = hypoPairs.filter(([id]) => has(id)).map(([, label]) => label);
  if (activeHypoLabels.length >= 2) {
    risks.push({
      id: 'hypotension',
      label: 'Гипотония',
      level: activeHypoLabels.length >= 3 ? 'high' : 'medium',
      detail: `${activeHypoLabels.join(' + ')} — ежедневный контроль АД (сист. >100 мм рт.ст.); при головокружении/слабости снизить дозу.`,
    });
  }

  const kSparing = ['telmisartan', 'spironolactone', 'eplerenone', 'potassium'].filter(has);
  if (kSparing.length >= 2) {
    risks.push({
      id: 'hyperkalemia',
      label: 'Гиперкалиемия',
      level: kSparing.length >= 3 ? 'high' : 'medium',
      detail: `K⁺-сберегающая комбинация (${kSparing.join(' + ')}): контроль K⁺ каждые 4 нед, ЭКГ при K⁺ >5.5.`,
    });
  }

  const fibrinolytics = ['nattokinase', 'serrapeptase', 'bromelain', 'lumbrokinase', 'aspirin', 'dipyridamole', 'pentoxifylline', 'warfarin', 'enoxaparin', 'sulodexide', 'ginkgo', 'garlic'].filter(has);
  if (fibrinolytics.length >= 2) {
    risks.push({
      id: 'bleeding',
      label: 'Риск кровотечения',
      level: fibrinolytics.length >= 3 ? 'high' : 'medium',
      detail: `Фибринолитики/антиагреганты (${fibrinolytics.join(' + ')}): сообщить врачу перед операцией/инвазивными процедурами; антикоагулянты не добавлять самостоятельно.`,
    });
  }

  const cyp3a4 = ['tadalafil', 'anastrozole', 'simvastatin'].filter(has).length;
  const cypInhibitors = ['milk_thistle', 'berberine', 'grapefruit'].filter(has);
  if (cyp3a4 > 0 && cypInhibitors.length > 0) {
    risks.push({
      id: 'cyp3a4',
      label: 'CYP3A4-взаимодействие',
      level: 'medium',
      detail: `${cypInhibitors.join(' + ')} ингибируют CYP3A4 → ↑ концентрация tadalafil/anastrozole: разнести приём на 2+ ч, мониторинг побочек.`,
    });
  }

  const hypoglycemia = ['berberine', 'alpha_lipoic', 'chromium'].filter(has);
  const gluVal = labs?.['GLUCOSE'] ?? labs?.['GLU'];
  const lowGlucose = typeof gluVal === 'number' && gluVal < 3.9;
  const hasGlucoseLoweringPed = Boolean(
    has('insulin_rapid') || has('somatropin') || has('igf1_lr3') || has('metformin') ||
    pedFlags?.hasInsulin || pedFlags?.hasIGF || pedFlags?.hasGH
  );
  if ((hypoglycemia.length > 0 && hasGlucoseLoweringPed) || lowGlucose) {
    risks.push({
      id: 'hypoglycemia',
      label: 'Гипогликемия',
      level: 'high',
      detail: lowGlucose
        ? `Глюкоза ${gluVal} ммоль/л (<3.9): сахароснижающие средства противопоказаны, срочный контроль глюкозы и пересмотр инсулина/IGF-1/GH.`
        : `${hypoglycemia.join(' + ')} на фоне инсулина/IGF-1/GH/метформина: контроль глюкозы, не принимать натощак без показаний.`,
    });
  }

  const giIrritants = ['aspirin', 'nattokinase', 'potassium', 'iron_bisglycinate', 'berberine'].filter(has).length;
  if (giIrritants >= 2 && (has('telmisartan') || has('spironolactone'))) {
    risks.push({
      id: 'gi',
      label: 'ЖКТ-нагрузка',
      level: 'medium',
      detail: 'Антиагреганты/фибринолитики/минералы + препараты с ЖКТ-эффектом: принимать с едой, при боли/изжоге — гастропротектор.',
    });
  }

  return risks;
}

// ── Пороги-цели графика мониторинга (проход 59) ─────────────────────────────
// Расписание в движке — структурная копия карточек фаз K0–K10: в UI и в печати
// оно НЕ печатается (из него берётся только секция `daily`), но в нём были
// мужские литералы как общие цели: `АЛТ<40`, `HCT<50%`, `HGB<170`, `PRL<25`,
// `E2 20-40 пг/мл`. Женщина читала чужие пороги. Теперь — из резолвера норм,
// оба пола одной строкой, ступени печени — из `LFT_STAGE_ULN`.
const MON_HCT = `♂ <${HCT_THRESHOLDS.male.erythrocytosis}% / ♀ <${HCT_THRESHOLDS.female.erythrocytosis}%`;
const MON_HGB = `♂ <${HGB_THRESHOLDS.male.upper} / ♀ <${HGB_THRESHOLDS.female.upper} г/л`;
const MON_LFT = `АЛТ ${lftUlnText('ALT')}, АСТ ${lftUlnText('AST')}`;
const MON_E2 = `♂ 20–40 пг/мл / ♀ по фазе ${FEMALE_HORMONE_BANDS.E2.normal} пг/мл`;
const MON_PRL = `♂ <25 нг/мл / ♀ ${FEMALE_HORMONE_BANDS.PRL.green} мМЕ/л`;
const MON_LFT_STOP = `АЛТ/АСТ >3×ВГН (♂ >${LFT_STAGE_ULN.stopOral.male} / ♀ >${LFT_STAGE_ULN.stopOral.female}) — отмена оралов; >5×ВГН — отмена всего`;

/**
 * Таргет ингибитора ароматазы. Раньше во всех фарм-нотах стояло «титровать к
 * E2 20-40 pg/mL, НЕ подавлять <15» — как общая цель. У женщины это неверно:
 * её E2 фазовый (фолликулярная 40–200, лютеиновая 70–500 пг/мл), и ИА ей
 * назначают не «к 20–40», а по симптому/фазе. Теперь коридор подписан полом.
 */
const AI_E2_TARGET = `E2 20–40 пг/мл (♂; ♀ — не подавлять, норма по фазе ${FEMALE_HORMONE_BANDS.E2.normal})`;

/** Ступень 2×ВГН для оралов — та же подпись, что в карточках K0–K10. */
const LFT_REDUCE_BOTH = `АЛТ/АСТ >2×ВГН (♂ >${LFT_STAGE_ULN.reduce.male} / ♀ >${LFT_STAGE_ULN.reduce.female}) — снизить/пересмотреть орал`;

export interface MonitoringItemLine {
  marker: string;
  reason: string;
  target?: string;
  drug?: string;
  escalation?: string;
}

export interface MonitoringSection {
  id: 'baseline' | 'daily' | 'week2' | 'week4' | 'week8' | 'week12' | 'post' | 'urgent' | 'preanalytics';
  label: string;
  period: string;
  icon: string;
  items: MonitoringItemLine[];
}

export function buildMonitoringSchedule(
  ctx: MapperCtx,
  flags: ReturnType<typeof derivePEDFlags>,
  phase: PhaseKey,
  protocolIds: string[] = [],
): MonitoringSection[] {
  const planIdSet = new Set(protocolIds.map(s => s.toLowerCase()));
  const sections: MonitoringSection[] = [];
  const add = (id: MonitoringSection['id'], label: string, period: string, icon: string, items: MonitoringItemLine[]) => {
    if (items.length === 0) return;
    sections.push({ id, label, period, icon, items });
  };
  const onPED = flags.hasAAS || flags.hasSarm || flags.hasGH || flags.hasInsulin || flags.hasIGF;

  const baseline: MonitoringItemLine[] = [];
  baseline.push({
    marker: 'ОАК с СОЭ: HCT, HGB, RBC, WBC, PLT, эозинофилы, ретикулоциты, СОЭ/ESR',
    reason: 'База крови до курса; сравнение во время/после',
    target: `HCT ${MON_HCT}, HGB ${MON_HGB}, PLT 150-400, СОЭ<15`,
  });
  baseline.push({
    marker: 'БХ: АЛТ/АСТ/ГГТ/билирубин/ЩФ, альбумин, глюкоза/HbA1c, липидограмма (ЛПНП/ЛПВП/ТГ/АпоВ/Лп(а))',
    reason: 'Печень, сахар и липиды — исходная точка',
    target: `${MON_LFT}, глюкоза<5.6, HbA1c<5.7%, LDL<3.0`,
  });
  baseline.push({
    marker: 'Почечный блок + ОАМ: креатинин, eGFR, цистатин C, мочевина, мочевая кислота, UACR; общий анализ мочи (удельный вес, белок, глюкоза, эритроциты, лейкоциты)',
    reason: 'Полный ренальный baseline с ОАМ',
    target: 'eGFR>90, UACR<30, мочевая <420, белок мочи <0.15 г/л',
  });
  baseline.push({
    marker: 'Гормоны: E2, PRL, ТТГ, TT/FT, LH/FSH, SHBG, кортизол',
    reason: 'Гормональный baseline (ароматизация, пролактин, HPTA)',
    target: `E2 ${MON_E2}; PRL ${MON_PRL}; ТТГ 0.4-4.0`,
  });
  baseline.push({ marker: 'АД, ЧСС', reason: 'Базовое артериальное давление и пульс', target: 'АД<130/85, ЧСС 60-90' });
  baseline.push({ marker: 'Электролиты Na⁺/K⁺/Mg²⁺', reason: 'База для ARB/диуретиков/кленбутерола', target: 'K 3.5-5.0, Na 135-145, Mg 0.75-1.0' });
  baseline.push({ marker: 'Коагулограмма (МНО/АЧТВ/фибриноген/D-димер)', reason: 'База перед фибринолитиками/антиагрегантами', target: 'фибриноген 2-4 г/л, D-димер <0.5' });
  baseline.push({ marker: 'Ферритин, сыв. железо, витамин D (25-OH), B12, фолат', reason: 'База для управления эритроцитозом и дефицитами', target: 'ферритин 50-200, D3 50-80 нг/мл' });
  baseline.push({ marker: 'ИФР-1 (IGF-1) — при GH/IGF-1', reason: 'База для GH-курса', target: 'верхняя граница возрастной нормы' });
  baseline.push({ marker: 'Маркеры прогресса: TT/FT, E2, SHBG, IGF-1, кортизол, ТТГ, ферритин, D3 (25-OH), B12, цинк, PRL', reason: 'Анализы, которые объясняют ОТСУТСТВИЕ прогресса: низкий TT/FT, E2<15 (суставы/стагнация), SHBG↑, IGF-1↓, кортизол↑ (катаболизм), гипотиреоз (ТТГ↑), анемия/ферритин↓, D3↓, B12↓, цинк↓, PRL↑', target: `TT 15-30 нмоль/л, E2 ${MON_E2}, кортизол 140-690, D3 50-80 нг/мл, ферритин 50-200` });
  baseline.push({ marker: 'Системные панели до курса — 8 групп (строки ниже, сдаются целиком)', reason: 'Полный перечень маркеров по группам — чек-лист baseline' });
  baseline.push({ marker: 'Панель 1/8 печёночная: АЛТ, АСТ, ГГТ, ЩФ, билирубин общ/прям, альбумин, ПТИ', reason: 'Группа 1 из 8 системных панелей', target: MON_LFT });
  baseline.push({ marker: 'Панель 2/8 кардио-липидная: ЛПНП, ЛПВП, ТГ, АпоВ, Лп(а), hs-СРБ, Д-димер, тропонин I', reason: 'Группа 2 из 8 системных панелей', target: 'LDL<3.0, HDL>1.0, ТГ<1.7' });
  baseline.push({ marker: 'Панель 3/8 почечная: креатинин, рСКФ (CKD-EPI), цистатин C, мочевина, мочевая кислота, электролиты (Na⁺/K⁺/Cl⁻), белок мочи, микроальбуминурия, ОАМ', reason: 'Группа 3 из 8 системных панелей', target: 'eGFR>90, UACR<30' });
  baseline.push({ marker: 'Панель 4/8 кровь: HCT, Hgb, RBC, PLT, WBC, СОЭ/ESR, ретикулоциты, ферритин, сыв. железо, коагулограмма', reason: 'Группа 4 из 8 системных панелей', target: `HCT ${MON_HCT}, HGB ${MON_HGB}` });
  baseline.push({ marker: 'Панель 5/8 гормональная: тестостерон общ/своб, эстрадиол (чувств.), пролактин, ЛГ, ФСГ, SHBG, кортизол (утро), ДГТ, прогестерон', reason: 'Группа 5 из 8 системных панелей', target: `E2 ${MON_E2}; PRL ${MON_PRL}` });
  baseline.push({ marker: 'Панель 6/8 метаболическая: глюкоза натощак, HbA1c, инсулин, HOMA-IR, ИФР-1 (при GH), гомоцистеин, СРБ', reason: 'Группа 6 из 8 системных панелей', target: 'HOMA-IR<2.5, Hcy<10' });
  baseline.push({ marker: 'Панель 7/8 тиреоидная: ТТГ, Т3 своб., Т4 своб., АТ-ТПО', reason: 'Группа 7 из 8 системных панелей', target: 'ТТГ 0.4–4.0' });
  baseline.push({ marker: 'Панель 8/8 витамины/минералы: D3 (25-OH), B12, фолат, ферритин, Mg²⁺, Zn²⁺, Se, Ca²⁺ общ., фосфор', reason: 'Группа 8 из 8 системных панелей', target: 'D3 50–80 нг/мл' });
  baseline.push({ marker: 'ЭКГ', reason: 'Базовая ритмология (перед β-блокаторами/высокими дозами)', escalation: 'QTc>450 или аритмия — кардиолог до курса' });
  if (flags.hasOral17) {
    baseline.push({ marker: 'УЗИ печени', reason: 'База перед 17α-оралами', escalation: 'Стеатоз/фиброз — гепатолог' });
  }
  baseline.push({ marker: 'PSA', reason: 'Мужчины >40 лет или при наличии ААС в анамнезе', target: 'PSA<4 нг/мл', drug: 'aas' });
  if (phase === 'fertility') {
    baseline.push({ marker: 'Спермограмма + LH/FSH/TT/E2/PRL', reason: 'Исходный фертильный профиль', drug: 'fertility' });
  }
  if (phase === 'trt') {
    baseline.push({ marker: 'TT/FT/SHBG + ОАК/HCT', reason: 'Базовый гормональный профиль TRT', target: `TT 15-30 нмоль/л, HCT ${MON_HCT}` });
  }
  add('baseline', 'До курса (исходно)', '0 нед — перед началом', '📋', baseline);

  const daily: MonitoringItemLine[] = [];
  daily.push({ marker: 'Вес (утром)', reason: 'Задержка воды/отёки', target: '↑ <2 кг/нед', escalation: '↑>2 кг/нед + отёки — Na⁺, диуретики под врачом' });
  daily.push({ marker: 'Гидратация (мл/день, цвет мочи)', reason: 'Тёмная моча = дегидратация → гемоконцентрация', target: '40-45 мл/кг/сут, моча светло-жёлтая' });
  if (flags.hasTren || flags.hasNandrolone || flags.hasBold || (ctx.pedDoses || []).some(p => (p.mgPerWeek || 0) >= 500) || flags.hasClenbut) {
    daily.push({ marker: 'АД, ЧСС', reason: 'Высокая PED/кардио-нагрузка или кленбутерол', target: 'АД<130/85, ЧСС 60-90', escalation: 'ЧСС покоя >100 или АД>160/100 — STOP и врач' });
  }
  if (flags.hasTren) {
    daily.push({ marker: 'Сон, тревога, раздражительность', reason: 'Нейротоксичность 19-nor', escalation: 'ЭКГ при тахикардии/боли/одышке' });
  }
  if (flags.hasNandrolone) {
    daily.push({ marker: 'Либидо, эректильная функция, гинекомастия', reason: 'Профиль нандролона — вести дневник', escalation: 'PRL при отклонении — повторное подтверждение' });
  }
  if (flags.hasInsulin) {
    daily.push({ marker: 'Глюкоза 3р/сут (1-я неделя)', reason: 'Риск гипогликемии при инсулине', target: '3.9-7.8 ммоль/л', escalation: 'Гипогликемия — срочно пересмотреть дозу' });
  }
  add('daily', 'Ежедневно', 'каждый день', '🌡', daily);

  if (phase !== 'pct') {
  const week2: MonitoringItemLine[] = [];
  if (flags.hasOral17) {
    week2.push({ marker: 'АЛТ/АСТ', reason: 'Оралы 17α — гепатотоксичность', target: MON_LFT, drug: 'oral17', escalation: MON_LFT_STOP });
  }
  if (flags.hasClenbut) {
    week2.push({ marker: 'K⁺, Na⁺, Mg, креатинин', reason: 'Электролитный дисбаланс на кленбутероле', target: 'K 3.5-5.0, Na 135-145, Mg 0.75-1.0' });
  }
  if (flags.hasTren) {
    week2.push({ marker: 'Креатинин, eGFR, UACR, K/Na/Mg', reason: 'Трен-нефротоксичность', target: 'eGFR>60, UACR<30' });
  }
  add('week2', 'Через 2 недели', 'каждые 2 нед', '🧪', week2);

  const week4: MonitoringItemLine[] = [];
  week4.push({ marker: 'АД, ЧСС, HCT/HGB, АЛТ/АСТ', reason: 'Базовый контроль на курсе', target: `HCT ${MON_HCT}, HGB ${MON_HGB}, ${MON_LFT}` });
  week4.push({ marker: 'HCT, ферритин', reason: 'Управление эритроцитозом', target: `HCT ${MON_HCT}, ферритин 30-300` });
  week4.push({ marker: 'E2 (титрация AI), PRL', reason: 'Гормональный контроль', target: `E2 ${MON_E2}; PRL ${MON_PRL}` });
  week4.push({ marker: 'Маркеры прогресса: TT/FT, E2, SHBG, IGF-1, кортизол, ТТГ, PRL, ферритин', reason: 'Причины стагнации на курсе: E2 вне окна (♂ <15 или >60 пг/мл; ♀ — по фазе цикла), SHBG↑, IGF-1↓, кортизол↑ (перетренированность), ТТГ↑ (гипотиреоз), PRL↑ (19-нор), ферритин↓', target: `E2 ${MON_E2}; кортизол 140-690, ТТГ 0.4-4.0` });
  if ((ctx.pedDoses || []).some(p => (p.mgPerWeek || 0) >= 500)) {
    week4.push({ marker: 'Липидограмма (ЛПНП/ЛПВП/ТГ)', reason: 'Дозы >500 мг/нед — липидный контроль', target: 'LDL<3.0, HDL>1.0, ТГ<1.7' });
  }
  if (['nattokinase', 'serrapeptase', 'bromelain', 'aspirin'].some(id => planIdSet.has(id))) {
    week4.push({ marker: 'Коагулограмма (фибриноген, D-димер)', reason: 'Фибринолитики/антиагреганты в плане', target: 'D-димер <0.5', escalation: 'D-димер>0.5 — срочная оценка тромботического риска' });
  }
  if (flags.hasTren) {
    week4.push({ marker: 'PRL, E2', reason: '19-nor: пролактин и ароматизация', target: `PRL ${MON_PRL}; E2 ${MON_E2}` });
  }
  if (flags.hasNandrolone) {
    week4.push({ marker: 'E2/TT/FT/LH/FSH/SHBG', reason: 'HPTA и эстрогеновый профиль нандролона', target: 'LH/FSH в норме на фоне поддержки hCG' });
  }
  if (flags.hasBold) {
    week4.push({ marker: 'ОАК (HCT/HGB/RBC/PLT), ferritin/iron/TSAT', reason: 'Эритроцитоз болденона/DHB', target: `HCT ${MON_HCT}, TSAT 20-45%`, escalation: `HCT ↑ (♂ >${HCT_THRESHOLDS.male.block}%, ♀ >${HCT_THRESHOLDS.female.block}%) — эритроцитаферез/флеботомия ТОЛЬКО с врачом` });
  }
  if (flags.hasGH) {
    week4.push({ marker: 'Глюкоза натощак + HbA1c; IGF-1 каждые 6-8 нед', reason: 'Метаболический контроль GH', target: 'HbA1c<5.7%', drug: 'gh' });
  }
  if (flags.hasT3 || flags.hasT4) {
    week4.push({ marker: 'ТТГ, своб.T3/T4, кальций/PTH/вит.D', reason: 'Костная защита и щитовидная ось', drug: 't3' });
  }
  add('week4', 'Через 4 недели', 'каждые 4 нед', '🩸', week4);
  }

  if (phase !== 'pct') {
  const week8: MonitoringItemLine[] = [];
  week8.push({ marker: 'ОАК с СОЭ + БХ (АЛТ/АСТ/ГГТ/билирубин/ЩФ) + липидограмма + гормоны (E2, PRL, ТТГ, TT/FT, LH/FSH, SHBG) + глюкоза/HbA1c + креатинин/eGFR', reason: 'Полный пересмотр на курсе (неделя 8)', target: `LDL<3.0, HDL>1.0, ТГ<1.7; E2 ${MON_E2}; PRL ${MON_PRL}; глюкоза<5.6` });
  week8.push({ marker: 'Коагулограмма (МНО/АЧТВ/фибриноген/D-димер) + ферритин/железо', reason: 'Гемостаз и железо на курсе', target: 'D-димер<0.5, ферритин 50-200', escalation: 'D-димер>0.5 — срочная оценка тромботического риска' });
  week8.push({ marker: 'Маркеры прогресса: TT/FT, E2, SHBG, IGF-1, кортизол, ТТГ, PRL, ферритин', reason: 'Контроль причин стагнации на длинном курсе', target: `E2 ${MON_E2}; кортизол 140-690` });
  week8.push({ marker: 'ОАМ (удельный вес, белок, глюкоза, эритроциты, лейкоциты) + UACR', reason: 'Почечный контроль с ОАМ на курсе', target: 'белок мочи <0.15 г/л, UACR<30' });
  week8.push({ marker: 'УЗИ печени (при ААС), PSA (мужчины >40), ЭКГ', reason: 'Органный контроль', escalation: 'Отклонения — профильный врач' });
  week8.push({ marker: 'Повтор полного набора (ОАК+БХ+липиды+гормоны+коагулограмма+ОАМ)', reason: 'Длительные курсы — каждые 12 нед' });
  if (phase === 'bridge') {
    week8.push({ marker: 'Липиды, ОАК, АЛТ/АСТ, АД/ЧСС', reason: 'Контроль моста (каждые 6 нед)' });
  }
  if (phase === 'fertility') {
    week8.push({ marker: 'Спермограмма + LH/FSH/TT/E2/PRL', reason: 'Динамика фертильности (каждые 6-8 нед)' });
  }
  if (phase === 'trt') {
    week8.push({ marker: 'ОАК/HCT, PSA, E2, TT/FT/SHBG, липиды, АД', reason: 'Стабильный TRT-контроль (каждые 8-12 нед)' });
  }
  add('week8', 'Через 8 недель', 'каждые 8 нед', '🩺', week8);
  }

  if (phase !== 'pct') {
  const week12: MonitoringItemLine[] = [];
  week12.push({ marker: 'Полный набор: ОАК с СОЭ, БХ (АЛТ/АСТ/ГГТ/билирубин/ЩФ), липидограмма, E2/PRL/ТТГ/TT/FT/LH/FSH/SHBG, глюкоза/HbA1c, креатинин/eGFR/цистатин C, HCT/ферритин, коагулограмма, ОАМ', reason: 'Длительные курсы (>8 нед) — полный пересмотр каждые 12 нед', target: 'как на 8 нед' });
  week12.push({ marker: 'Маркеры прогресса: TT/FT, E2, SHBG, IGF-1, кортизол, ТТГ, PRL, ферритин, D3, B12, цинк', reason: 'Причины отсутствия прогресса на длинном курсе', target: `E2 ${MON_E2}, D3 50-80, ферритин 50-200` });
  week12.push({ marker: 'УЗИ печени и предстательной железы, ЭКГ, D-димер', reason: 'Органный контроль длительных курсов', escalation: 'Отклонения — профильный врач' });
  week12.push({ marker: 'Гормоны щитовидной оси (ТТГ, своб. T3/T4), кортизол', reason: 'Эндокринный контроль длительного курса', target: 'ТТГ 0.4-4.0' });
  if (phase === 'bridge') {
    week12.push({ marker: 'Липиды, ОАК, АЛТ/АСТ, АД/ЧСС', reason: 'Контроль моста (каждые 6 нед)' });
  }
  add('week12', 'Через 12 недель', 'длительные курсы >8 нед', '🗓', week12);
  }

  const post: MonitoringItemLine[] = [];
  if (phase === 'pct') {
    post.push({ marker: 'LH, FSH, TT, E2, PRL', reason: 'Нед 2 после отмены — старт восстановления HPTA', drug: 'pct' });
    post.push({ marker: 'LH, FSH, TT, E2', reason: 'Нед 6 после отмены — динамика', escalation: 'Не восстановление >6 нед (LH/FSH <50% нормы) — эндокринолог' });
    post.push({ marker: 'Липиды, ОАК, АЛТ/АСТ, HCT', reason: 'Контроль после курса' });
  } else {
    post.push({ marker: 'Липиды, ОАК, АЛТ/АСТ, HCT', reason: 'Контроль после курса', target: `HCT ${MON_HCT}, ${MON_LFT}` });
    post.push({ marker: 'LH/FSH/TT/E2/PRL — через 8-12 нед после отмены', reason: 'Проверка восстановления HPTA', escalation: 'Не восстановилось — эндокринолог' });
  }
  add('post', 'После курса (ПКТ/выход)', 'нед 2 и 6 после отмены', '🎯', post);

  const urgent: MonitoringItemLine[] = [];
  urgent.push({ marker: 'Боль в груди, одышка, тахикардия >100, АД >160/100', reason: 'Кардио-симптомы на фоне PED', escalation: 'STOP AAS + срочный врач' });
  urgent.push({ marker: 'Желтуха, отёки, гинекомастия, головная боль', reason: 'Симптомы печень/объём/гормоны', escalation: 'БХ + врач' });
  urgent.push({ marker: 'D-димер >0.5 или симптомы ТГВ/ТЭЛА (боль/отёк одной ноги)', reason: 'Тромботический риск', escalation: 'Срочная медицинская оценка; антикоагулянт ТОЛЬКО по назначению' });
  urgent.push({ marker: 'Температура >38.5°C, покраснение/абсцесс в месте инъекции', reason: 'Инфекция места инъекции', escalation: 'Срочно врач — абсцесс требует дренирования' });
  urgent.push({ marker: 'Судороги, потеря сознания, нарушение зрения', reason: 'Гипервязкость/неврология', escalation: 'Экстренная госпитализация' });
  if (flags.hasOral17) {
    urgent.push({ marker: `АЛТ >3×ВГН (♂ >${LFT_STAGE_ULN.stopOral.male} / ♀ >${LFT_STAGE_ULN.stopOral.female})`, reason: 'Гепатотоксичность оралов', escalation: 'Отмена оралов (17α), врач; >5×ВГН — отмена всего' });
  }
  add('urgent', 'Экстренно при симптомах', 'немедленно', '🚨', urgent);

  // ── Мониторинг ПО ПРЕПАРАТАМ ПОДДЕРЖКИ (SUBSTANCE_MONITORING_DB) ──
  // План сдачи на курсе расширяется вместе с назначенными препаратами:
  // фибринолитики → коагулограмма; ARB/диуретики → K/Na/eGFR; статины →
  // АЛТ/КФК; метформин/берберин → глюкоза; D3/железо → уровень/ферритин.
  for (const sm of getSubstanceMonitoring(protocolIds)) {
    const item: MonitoringItemLine = {
      marker: sm.marker,
      reason: sm.reason,
      target: sm.target,
      drug: sm.substanceId,
      escalation: sm.escalation,
    };
    const sec = sections.find(s => s.id === sm.freq);
    if (sec) sec.items.push(item);
  }

  // ── K-карточки фаз (support-phase-labs.engine, канон docs/SUPPORT-PHASE-LABS-PLAN.md) ──
  // Строго аддитивно: существующие строки выше не меняются (контракты тестов).
  try {
    const peds = ctx.pedDoses || [];
    const activeClasses: string[] = [];
    for (const p of peds) {
      const pid = (p as { id?: unknown })?.id;
      const pcl = (p as { pClass?: unknown })?.pClass;
      if (typeof pid === 'string' && pid) activeClasses.push(pid);
      if (typeof pcl === 'string' && pcl) activeClasses.push(pcl);
    }
    for (const pid of planIdSet) activeClasses.push(pid);
    const secById = (id: MonitoringSection['id']) => sections.find(s => s.id === id);
    const onPed = flags.hasAAS || flags.hasSarm || flags.hasGH || flags.hasInsulin || flags.hasIGF;
    // Аддоны классов → в секции их карточек (K1→week2, K2→week4, K3→week8/week12, K5/K4/K7→week8, K6→post)
    const cardToSection: Record<string, MonitoringSection['id'][]> = {
      K1: ['week2'], K2: ['week4'], K3: ['week8', 'week12'],
      K4: ['week8'], K5: ['week8'], K6: ['post'], K7: ['week8'],
    };
    for (const a of addonsFor(activeClasses)) {
      for (const cardId of a.attachTo) {
        const targets = cardToSection[cardId] || ['post'];
        const dst = targets.map(secById).find(Boolean) || secById('post') || secById('baseline');
        if (!dst) continue;
        for (const item of a.items) {
          const marker = `[${a.label}] ${item.marker}`;
          if (dst.items.some(i => i.marker === marker)) continue;
          dst.items.push({
            marker,
            reason: `${item.why || 'Аддон класса'} (карточка ${cardId})`,
            target: item.target,
            drug: a.key,
            escalation: item.red,
          });
        }
      }
    }
    // Hcy/АпоВ/hs-CRP/Лп(a) в baseline (K0) — главный гэп §7.1 плана
    const base = secById('baseline');
    if (base && onPed) {
      const pushBase = (marker: string, reason: string, target?: string, escalation?: string) => {
        if (base.items.some(i => i.marker === marker)) return;
        base.items.push({ marker, reason, target, escalation });
      };
      pushBase('Гомоцистеин + B12 + фолат', 'Метилирование: ААС ↑Hcy (Graham BJSM 2006)', 'Hcy<10 мкмоль/л', 'Hcy>15 — B-триада + TMG 1000; >30 — срочно врач');
      pushBase('АпоВ', 'Атерогенность точнее LDL (ESC/EAS, NLA)', 'АпоВ<80/<65', '≥130 — риск-энхансер');
      pushBase('Лп(a) — один раз в жизни', 'Генетический риск, стабилен', '<50 мг/дл', '≥50 — риск-энхансер, не повторять');
      pushBase('hs-CRP', 'Системное воспаление (JUPITER)', '<1 оптимум', '>3 — персистирующее воспаление');
      pushBase('Электролиты: добавить Cl⁻/CO₂', 'CMP-стандарт к Na/K/Mg/Ca', undefined, undefined);
      if (isInjectableCourse(peds, flags)) {
        pushBase('BBV: HIV + HBsAg/anti-HBs + anti-HCV + вакцинация HBV', 'Инъекционный курс (NICE PH52, WHO 2022)', 'Ежегодно; вакцина 0–1–6 мес', 'Позитив — инфекционист');
      }
    }
    // Mg при клене (нед 2), DHT при DHT-инъектах (нед 4)
    const w2 = secById('week2');
    if (w2 && flags.hasClenbut && !w2.items.some(i => i.marker.includes('Mg²⁺ (клен)'))) {
      w2.items.push({ marker: 'Mg²⁺ (кленбутерол)', reason: 'Клен вымывает Mg (судороги/аритмии)', target: 'Mg 0.75–1.0 ммоль/л' });
    }
    const w4 = secById('week4');
    if (w4 && flags.hasDhtInject && !w4.items.some(i => i.marker.includes('DHT'))) {
      w4.items.push({ marker: 'DHT-симптомы + PSA (DHT-производные)', reason: 'Андрогенная нагрузка мастерона/DHT', target: 'DHT — верх нормы, в ноль не давить', drug: 'dht' });
    }
    // Hcy/АпоВ/hs-CRP на длинном курсе (нед 8), кортизол + PCT-ветвление в post
    const w8 = secById('week8');
    if (w8 && onPed) {
      if (!w8.items.some(i => i.marker.includes('Гомоцистеин (контроль)'))) {
        w8.items.push({ marker: 'Гомоцистеин (контроль) + B12/фолат', reason: 'Динамика метилирования на длинном курсе', target: 'Hcy<10', escalation: 'Hcy>15 — B-триада + TMG' });
      }
      if (!w8.items.some(i => i.marker.includes('АпоВ (контроль)'))) {
        w8.items.push({ marker: 'АпоВ (контроль) + hs-CRP', reason: 'Динамика атерогенного риска', target: 'АпоВ<80/<65, hsCRP<3' });
      }
    }
    const post = secById('post');
    if (post && phase === 'pct' && (flags.hasAAS || ctx.phaseCtx?.onPCTDrug || ctx.phaseCtx?.weeksAfterCourse != null)) {
      if (!post.items.some(i => i.marker.includes('Кортизол (выход)'))) {
        post.items.push({ marker: 'Кортизол (выход, утро)', reason: 'Перетрен/восстановление HPA', target: '140–690 нмоль/л' });
      }
      const longEster = isLongEsterHalfLife(ctx.phaseCtx?.esterHalfLifeHours);
      const pctNote = longEster
        ? 'Длинные эфиры → hCG-bridge 500–1000 МЕ 2×/нед × 2–3 нед → затем SERM (карточка K6)'
        : 'Короткие эфиры → SERM сразу (тамоксифен 20 мг ИЛИ энкломифен 12.5–25 мг ИЛИ кломифен 25–50 мг; карточка K6)';
      if (!post.items.some(i => i.marker.includes('PCT-ветвление'))) {
        post.items.push({ marker: 'PCT-ветвление по эфирам', reason: pctNote, drug: 'pct' });
      }
    }
    // Преаналитика K9 — всегда (ошибки сдачи ломают любые анализы)
    add('preanalytics', 'Преаналитика и тайминг', 'перед каждой сдачей', '🧫', [
      { marker: '7 дней без тяжелых тренировок перед АЛТ/АСТ/КФК', reason: 'Мышцы дают трансаминазы (JFMPС 2023)' },
      { marker: 'Биотин-стоп: 8 ч при ≤10 мг/сут, ≥72 ч при мегадозах', reason: 'Иначе ложные ТТГ/PRL/тропонин (JAMA 2017, FDA)' },
      { marker: 'Утро натощак (T/LH/FSH/глюкоза); T — два замера; E2 — чувств. метод', reason: 'Циркадность и точность (Rosner 2013)' },
      { marker: 'T на курсе — в trough; креатинин у мышечных → цистатин C', reason: 'Сравнимость и NICE NG203' },
    ]);
  } catch {
    // мониторинг не должен ронять план
  }

  return sections;
}

// ──────────────────────────────────────────────────────────────────
//  СИМПТОМ-ЗАВИСИМЫЕ ПРЕПАРАТЫ (работают БЕЗ PED — отдельная функция)
//  Вызывается из buildRecommendation, а не из computeProtocol,
//  т.к. computeProtocol имеет early return при peds.length === 0.
// ──────────────────────────────────────────────────────────────────
function computeSymptomDrugs(ctx: MapperCtx): PhaseAssignedDrug[] {
  const symptoms = ctx.symptoms || [];
  if (symptoms.length === 0) return [];
  const isFemale = ctx.sex === 'female';
  const kVal = ctx.labs?.['POTASSIUM'] ?? ctx.labs?.['K'];
  const pedFlags = derivePEDFlags(ctx.pedDoses || (ctx.aasIds || []).map(id => ({ id, pClass: classifyPed(id) })));
  const result: PhaseAssignedDrug[] = [];
  const seen = new Set<string>();
  const add = (id: string, reason: string, trigger: string, category: TzCategory) => {
    const key = canonId(id);
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ substanceId: key, reason, trigger, category });
  };
  if (symptoms.includes('gynecomastia') && !isFemale) {
    add('tamoxifen', 'Tamoxifen 20 мг — ⚠ Rx, ТОЛЬКО ПРИ СИМПТОМАХ ГИНО и под контролем врача/E2', 'Симптом: гино', 'pharma');
  }
  if (symptoms.includes('prostate_symptoms') && !isFemale) {
    add('saw_palmetto', 'Saw Palmetto 320 мг — ⚠ ДГПЖ симптомы (частое мочеиспускание, слабая струя)', 'Симптом: простата', 'pharma');
  }
  if (symptoms.includes('insomnia')) {
    add('melatonin', 'Melatonin 0.3-1 мг — сон (симптом: бессонница)', 'Симптом: сон', 'other');
    add('glycine', 'Glycine 3 г — сон (симптом: бессонница)', 'Симптом: сон', 'amino');
  }
  if (symptoms.includes('anxiety')) {
    add('theanine', 'L-Theanine 200 мг — ↓ тревога (симптом: тревога/раздражительность)', 'Симптом: тревога', 'amino');
  }
  if (symptoms.includes('hair_loss') && !isFemale) {
    add('saw_palmetto', 'Saw Palmetto 320 мг — 5α-редуктаза (симптом: облысение)', 'Симптом: волосы', 'pharma');
  }
  if (symptoms.includes('low_libido') && !isFemale) {
    add('tadalafil', 'Tadalafil 5-10 мг — Rx (только по назначению врача; on-demand при ↓ либидо/ЭД)', 'Симптом: либидо', 'pharma');
  }
  // ── Отёки ──
  if (symptoms.includes('edema_severe')) {
    add('hydrochlorothiazide', 'Гидрохлоротиазид 12.5-25 мг/утро — ⚠ Rx (строго через врача: отёки, контроль K⁺/Na⁺/креатинина каждые 2 нед; не сочетать с обезвоживанием)', 'Симптом: отёки', 'pharma');
    if (kVal === undefined || kVal < 4.5) {
      add('potassium', 'Kалий 200 мг — восполнение при тиазиде (только при K⁺ <4.5 ммоль/л, контроль K⁺)', 'Симптом: отёки (K+)', 'mineral');
    }
    if (!pedFlags.hasTren && !pedFlags.hasNandrolone) {
      add('dandelion', 'Dandelion 500 мг 2р/день — мягкий диуретик (↓ задержка воды, ↑ Na⁺ экскреция)', 'Симптом: отёки (натур.)', 'other');
    }
    add('hesperidin', 'Hesperidin 500 + Diosmin 450 — венотоник (↓ капиллярная проницаемость, отёки ног)', 'Симптом: отёки (венотоник)', 'cardioprotector');
  }
  // ── Суставные боли ──
  if (symptoms.includes('joint_pain')) {
    add('glucosamine', 'Glucosamine 1500 мг + Chondroitin 800 мг — хондропротекция (симптом: боль в суставах)', 'Симптом: суставы', 'other');
    add('astaxanthin', 'Astaxanthin 12 мг — противовоспалительная защита суставов и мембран', 'Симптом: суставы', 'antioxidant');
    add('curcumin', 'Curcumin 1000 мг + Piperine 10 мг — ↓ воспаление (симптом: боль в суставах)', 'Симптом: суставы', 'antiinflam');
  }
  // ── Головная боль ──
  if (symptoms.includes('headache')) {
    add('magnesium', 'Magnesium 400-600 мг — ↓ головная боль (симптом: головная боль, спазм сосудов)', 'Симптом: головная боль', 'mineral');
    add('coq10', 'CoQ10 100 мг — ↓ мигрень (симптом: головная боль)', 'Симптом: головная боль', 'cardioprotector');
  }
  // ── Сердцебиение ──
  if (symptoms.includes('palpitations')) {
    add('magnesium', 'Magnesium 400-600 мг — ↓ аритмия (симптом: сердцебиение)', 'Симптом: сердцебиение', 'mineral');
    if (kVal === undefined || kVal < 4.5) {
      add('potassium', 'Kалий 200 мг — при подтверждённой гипо-/нормокалиемии <4.5 ммоль/л (симптом: сердцебиение)', 'Симптом: сердцебиение', 'mineral');
    }
    add('taurine', 'Taurine 3 г — стабилизация мембран кардиомиоцитов (симптом: сердцебиение)', 'Симптом: сердцебиение', 'amino');
  }
  // ── Акне ──
  if (symptoms.includes('acne')) {
    add('zinc', 'Zinc 25-30 мг — ↓ себорегуляция (симптом: акне)', 'Симптом: акне', 'mineral');
    if (!isFemale) {
      add('saw_palmetto', 'Saw Palmetto 320 мг — 5α-редуктаза (симптом: акне, DHT-зависимое)', 'Симптом: акне', 'pharma');
    }
  }
  // ── Перепады настроения ──
  if (symptoms.includes('mood_swings')) {
    add('theanine', 'L-Theanine 200 мг — ↓ тревожность (симптом: перепады настроения)', 'Симптом: настроение', 'amino');
    if (!ctx.onCourse && !pedFlags.hasAAS) {
      add('ashwagandha', 'Ashwagandha 300-600 мг — ↓ кортизол (симптом: перепады настроения, стресс)', 'Симптом: настроение', 'adaptogen');
    }
    add('magnesium', 'Magnesium 400 мг — нейропротекция и стресс-буфер', 'Симптом: настроение', 'mineral');
  }
  return result;
}

// ── Пороги серьёзности по анализам (проход 96) ──────────────────────────────
/**
 * Маркеры, у которых порог — ссылочная граница пола, а не «цель приложения».
 * Числа берутся из единого резолвера (`getLabNorm`): АЛТ/АСТ ♂ 40 / ♀ 31, ГГТ
 * ♂ 55 / ♀ 31, гематокрит ♂ 52 / ♀ 48, гемоглобин ♂ 170 / ♀ 150, креатинин
 * ♂ 110 / ♀ 97, мочевая кислота ♂ 420 / ♀ 350. До прохода 96 здесь стояли
 * литералы 40/40/55/50/165/105/420: женщина получала мужской порог, а половина
 * чисел ещё и расходилась с резолвером (50 вместо 52, 165 вместо 170, 105 вместо
 * 110) — то есть рекомендации по анализам жили на своей четвёртой копии норм.
 */
const LAB_REF_UPPER: Record<string, string> = {
  ALT: 'ALT', AST: 'AST', GGT: 'GGT',
  HCT: 'HCT', HEMATOCRIT: 'HCT',
  HGB: 'HGB', HEMOGLOBIN: 'HGB',
  CREATININE: 'CREATININE',
  URIC_ACID: 'UA',
};

/**
 * Порог «выше — хуже» для маркера: ВГН его пола. `null` — резолвер маркер не
 * знает, и вызывающий берёт функциональную цель из `LAB_TARGETS` (это не нормы,
 * у них нет пола). Без `sex` резолвер отдаёт мужской ряд — прежний путь.
 */
export function labSeverityCut(marker: string, sex?: 'male' | 'female'): number | null {
  const code = LAB_REF_UPPER[String(marker || '').toUpperCase()];
  if (!code) return null;
  const norm = getLabNorm(code, sex);
  return norm ? norm.uln : null;
}

function buildRecommendation(ctx: MapperCtx): SupportRecommendation {
  // ── 1. активировать мехи ─
  const activated = getActivatedTzMechs(ctx.labs, ctx.sex);
  // ── 2. фаза ─
  const phase = detectPhase(ctx.phaseCtx);
  const phaseProto = getPhaseProtocol(phase);
  // ── 2a. вычислить PED-флаги (для UI warnings) ─
  let peds = ctx.pedDoses || [];
  if (peds.length === 0 && ctx.aasIds && ctx.aasIds.length > 0) {
    peds = ctx.aasIds.map(id => ({ id, pClass: classifyPed(id) }));
  }
  const pedFlags = derivePEDFlags(peds);
  // ── 3. протокол специалиста-фармацевта (ПЕРВЫМ — обязательный стек) ─
  const protocolAll = computeProtocol(ctx);
  const protocolIds = protocolAll.map(pd => pd.substanceId);
  const protocolWarnings = computeProtocolWarnings(protocolIds, pedFlags, ctx);
  const monitoringPlan = buildMonitoringPlan(ctx, pedFlags, phase);
  const monitoringSchedule = buildMonitoringSchedule(ctx, pedFlags, phase, protocolIds);
  const subs: RecommendedSub[] = [];
  const phaseDrugs: PhaseAssignedDrug[] = [];
  for (const pd of protocolAll) {
    subs.push({ substanceId: pd.substanceId, category: pd.category, k: 0.5, q: 'A', reason: pd.reason, mechsCovered: [], priority: 1 });
    phaseDrugs.push(pd);
  }
  // ── 3a. симптом-зависимые препараты (работают БЕЗ PED) ─
  const symptomDrugs = computeSymptomDrugs(ctx);
  for (const sd of symptomDrugs) {
    if (subs.some(s => canonId(s.substanceId) === canonId(sd.substanceId))) continue;
    subs.push({ substanceId: sd.substanceId, category: sd.category, k: 0.5, q: 'A', reason: sd.reason, mechsCovered: [], priority: 1 });
    phaseDrugs.push(sd);
  }
  // ── 4. gap-filling по активированным лаб-механизмам (работает всегда, не только без AAS) ─
  const isNaturalUser = !ctx.onCourse && !pedFlags.hasAAS && !ctx.phaseCtx?.onPCTDrug && !ctx.phaseCtx?.inFertilityProgram && ctx.phaseCtx?.explicitPhase !== 'pct' && ctx.phaseCtx?.explicitPhase !== 'fertility' && ctx.phaseCtx?.explicitPhase !== 'trt';
  const { subs: mechSubs, suppression } = selectSubstances(activated, phase, ctx.level, ctx.manualChoices, protocolIds, isNaturalUser);
  for (const s of mechSubs) {
    const c = canonId(s.substanceId);
    if (subs.some(x => canonId(x.substanceId) === c)) continue;
    if (RAAS_ALL.has(c) && subs.some(x => RAAS_ALL.has(canonId(x.substanceId)))) continue;
    if (STATIN_ALL.has(c) && subs.some(x => STATIN_ALL.has(canonId(x.substanceId)))) continue;
    subs.push({ ...s, substanceId: c });
  }
  // ── 5. базовые витамины (D3+K2, Mg, B-complex, VitC, VitE) ─
  const BASE_VITS: Array<{ id: string; category: TzCategory; reason: string }> = [
    { id: 'vitamin_d3', category: 'vitamin', reason: 'D3 2000 МЕ — иммунитет, костный метаболизм' },
    { id: 'vitamin_k2', category: 'vitamin', reason: 'K2 MK-7 100 мкг — обязателен с D3' },
    { id: 'vitamin_b_complex', category: 'vitamin', reason: 'B-Complex (B6 P5P 5–10 мг + B12 метил 500 мкг + 5-MTHF 400 мкг) — метилирование, гомоцистеин (EFSA B6 UL 12 мг/сут)' },
    { id: 'magnesium', category: 'mineral', reason: 'Mg 200 мг элементарного — кофактор D3, сон, вазодилатация' },
    { id: 'vitamin_c', category: 'vitamin', reason: 'VitC 500 мг — антиоксидант, регенерация витамина E' },
    { id: 'vitamin_e', category: 'antioxidant', reason: 'VitE 200 МЕ — липофильный антиоксидант (с Astaxanthin + VitC), защита мембран' },
  ];
  for (const bv of BASE_VITS) {
    if (subs.some(s => canonId(s.substanceId) === canonId(bv.id))) continue;
    subs.push({ substanceId: bv.id, category: bv.category, k: 0.5, q: 'B', reason: bv.reason, mechsCovered: [], priority: 2 });
  }
  // ── 6. привязка к анализам (lab→substance priority map) ─
  // Функциональные цели приложения, а не нормы: пола у них нет, и верхней границы
  // из литературы тоже (ферритин 100, витамин D 30, ТТГ 2.5, тестостерон 20, СРБ 3).
  // Ссылочные границы (АЛТ/АСТ/ГГТ/HCT/HGB/креатинин/мочевая кислота) живут в
  // резолвере — см. `labSeverityCut` выше, проход 96.
  const LAB_TARGETS: Record<string, { default: number; higherIsWorse: boolean }> = {
    BILIRUBIN: { default: 21, higherIsWorse: true },
    BILIRUBIN_TOTAL: { default: 21, higherIsWorse: true },
    TOTAL_BILIRUBIN: { default: 21, higherIsWorse: true },
    LDL: { default: 3.0, higherIsWorse: true },
    CHOLESTEROL_LDL: { default: 3.0, higherIsWorse: true },
    HDL: { default: 1.0, higherIsWorse: false },
    TRIGLYCERIDES: { default: 1.7, higherIsWorse: true },
    EGFR: { default: 80, higherIsWorse: false },
    TSH: { default: 2.5, higherIsWorse: true },
    E2: { default: 42, higherIsWorse: true },
    ESTRADIOL: { default: 42, higherIsWorse: true },
    PRL: { default: 20, higherIsWorse: true },
    PROLACTIN: { default: 20, higherIsWorse: true },
    TESTOSTERONE: { default: 12, higherIsWorse: false },
    TOTAL_TESTOSTERONE: { default: 12, higherIsWorse: false },
    CRP: { default: 3, higherIsWorse: true },
    HSCRP: { default: 3, higherIsWorse: true },
    VITAMIN_D: { default: 30, higherIsWorse: false },
    B12: { default: 200, higherIsWorse: false },
    FERRITIN: { default: 30, higherIsWorse: false },
    GLUCOSE: { default: 5.5, higherIsWorse: true },
    HBA1C: { default: 5.7, higherIsWorse: true },
    CORTISOL: { default: 600, higherIsWorse: true },
    DHEA_S: { default: 200, higherIsWorse: false },
    HOMOCYSTEINE: { default: 12, higherIsWorse: true },
    POTASSIUM: { default: 5.1, higherIsWorse: true },
    CALCIUM: { default: 2.55, higherIsWorse: true },
    MAGNESIUM: { default: 0.75, higherIsWorse: false },
    ZINC: { default: 11, higherIsWorse: false },
    SELENIUM: { default: 70, higherIsWorse: false },
    CK: { default: 500, higherIsWorse: true },
    PROTEIN_URINE: { default: 0.15, higherIsWorse: true },
    UREA: { default: 8, higherIsWorse: true },
    PLT: { default: 400, higherIsWorse: true },
    D_DIMER: { default: 0.5, higherIsWorse: true },
    FIBRINOGEN: { default: 4, higherIsWorse: true },
    BIL: { default: 21, higherIsWorse: true },
    TG: { default: 1.7, higherIsWorse: true },
    INSULIN: { default: 12, higherIsWorse: true },
    PSA: { default: 4, higherIsWorse: true },
    PROGESTERONE: { default: 1.5, higherIsWorse: true },
    PROG: { default: 1.5, higherIsWorse: true },
    SHBG: { default: 50, higherIsWorse: true },
    DHT: { default: 2.5, higherIsWorse: true },
    CK_MB: { default: 24, higherIsWorse: true },
    TROPONIN: { default: 0.04, higherIsWorse: true },
    ESR: { default: 15, higherIsWorse: true },
  };
  const FEMALE_SKIP_LAB_TARGETS = new Set(['TESTOSTERONE', 'TOTAL_TESTOSTERONE', 'PSA', 'DHT']);
  const IRON_IDS = new Set(['iron', 'iron_bisglycinate', 'iron_lipofer', 'ferrum', 'heme_iron']);
  const rawHctLab = ctx.labs?.['HCT'] ?? ctx.labs?.['HEMATOCRIT'];
  const normHctLab = rawHctLab !== undefined ? (rawHctLab > 0 && rawHctLab < 1 ? rawHctLab * 100 : rawHctLab) : undefined;
  const hgbLab = ctx.labs?.['HGB'] ?? ctx.labs?.['HEMOGLOBIN'];
  const ferritinLab = ctx.labs?.['FERRITIN'];
  const ironContraindicated =
    (normHctLab !== undefined && normHctLab >= (ctx.sex === 'female' ? 48 : 51)) ||
    (hgbLab !== undefined && hgbLab >= (ctx.sex === 'female' ? 150 : 170)) ||
    (ferritinLab !== undefined && ferritinLab >= 30);

  if (ctx.labs && Object.keys(ctx.labs).length > 0) {
    const labSubs: Array<{ id: string; reason: string; marker: string; severity: SeverityLevel; value: number }> = [];
    for (const [marker, value] of Object.entries(ctx.labs)) {
      if (typeof value !== 'number' || isNaN(value)) continue;
      const label = String(marker).toUpperCase();
      if (ctx.sex === 'female' && FEMALE_SKIP_LAB_TARGETS.has(label)) continue;
      // Проход 96: ссылочная граница — из резолвера с полом (`labSeverityCut`),
      // функциональная цель — из `LAB_TARGETS`. Нормальное значение НЕ триггерит [ЛАБ:].
      const refCut = labSeverityCut(label, ctx.sex);
      const target = LAB_TARGETS[label];
      if (refCut === null && !target) continue;
      const sev = refCut !== null
        ? deriveSeverityOrNull(value, refCut, true)
        : deriveSeverityOrNull(value, target!.default, target!.higherIsWorse);
      if (!sev) continue;
      const entries = getPrioritySubstances(marker, sev);
      for (const e of entries) {
        labSubs.push({ id: e.substanceId, reason: e.reason, marker, severity: sev, value });
      }
    }
    // Дедупликация и отбор top-3 per marker
    const labMap = new Map<string, { id: string; reason: string; marker: string; severity: SeverityLevel; value: number }>();
    for (const ls of labSubs) {
      const key = `${ls.marker}|${ls.id}`;
      if (labMap.has(key)) continue;
      labMap.set(key, ls);
    }
    for (const ls of labMap.values()) {
      const canon = canonId(ls.id);
      const mUpper = ls.marker.toUpperCase();
      // Омега-3 (очищенная EPA) — ТОЛЬКО при триглицеридах > 1.7 ммоль/л
      if (canon === 'omega3' && !((mUpper === 'TG' || mUpper === 'TRIGLYCERIDES') && ls.value > 1.7)) continue;
      // Железо — строго только при дефиците без риска эритроцитоза
      if (IRON_IDS.has(canon) && ironContraindicated) continue;
      // Калий — не назначать при гипер-/верхненормальном K+
      if (canon === 'potassium' && mUpper === 'POTASSIUM' && ls.value >= 4.8) continue;
      if (JOINT_BLOCK_AUTO.has(canon.toLowerCase())) continue;
      if ((phase === 'course' || phase === 'bridge') && REPRO_COURSE_BLOCK_AUTO.has(canon.toLowerCase())) continue;
      if (RAAS_ALL.has(canon.toLowerCase()) && subs.some(s => RAAS_ALL.has(s.substanceId.toLowerCase()))) continue;
      if (STATIN_ALL.has(canon.toLowerCase()) && subs.some(s => STATIN_ALL.has(s.substanceId.toLowerCase()))) continue;
      // Если AI уже назначен — цинк для E2 не нужен (дублирование механизма)
      if (canon === 'zinc' && mUpper === 'E2' && subs.some(s => s.substanceId === 'anastrozole' || s.substanceId === 'letrozole')) continue;
      if (subs.some(s => s.substanceId.toLowerCase() === canon)) continue;
      if (subs.some(s => canonId(s.substanceId) === canon)) continue;
      // Дедупликация по классу
      const cls = sameClassIds(ls.id);
      if (cls.length > 0 && subs.some(s => cls.includes(s.substanceId.toLowerCase()))) continue;
      subs.push({
        substanceId: canon,
        category: 'pharma' as TzCategory,
        k: 0.6,
        q: 'A',
        reason: `[ЛАБ: ${ls.marker}] ${ls.reason}`,
        mechsCovered: [],
        priority: 1,
      });
    }
  }
  // ── 3d. TIER-ADJUSTMENTS: adaptive (addSubs), titration, nutrition, alerts + синергии ─
  const tierAdj = computeTierAdjustments(ctx.labs, ctx.sex);
  const tgLabVal = ctx.labs?.['TG'] ?? ctx.labs?.['TRIGLYCERIDES'];
  const kLabVal = ctx.labs?.['POTASSIUM'] ?? ctx.labs?.['K'];
  // Добавить tier-adaptive препараты
  for (const a of tierAdj.addSubs) {
    const canon = canonId(a.id);
    if (canon === 'omega3' && !(typeof tgLabVal === 'number' && tgLabVal > 1.7)) continue;
    if (IRON_IDS.has(canon) && ironContraindicated) continue;
    if (canon === 'potassium' && typeof kLabVal === 'number' && kLabVal >= 4.8) continue;
    if (subs.some(s => canonId(s.substanceId) === canon)) continue;
    if (JOINT_BLOCK_AUTO.has(canon.toLowerCase())) continue;
    if (RAAS_ALL.has(canon.toLowerCase()) && subs.some(s => RAAS_ALL.has(s.substanceId.toLowerCase()))) continue;
    if (STATIN_ALL.has(canon.toLowerCase()) && subs.some(s => STATIN_ALL.has(s.substanceId.toLowerCase()))) continue;
    subs.push({
      substanceId: canon,
      category: 'pharma' as TzCategory,
      k: 0.55,
      q: 'B',
      // Доза — только в карточке плана (этап E2): проза ступени объясняет «почему».
      reason: `[TIER-${a.tier} ${a.marker}] ${stripDosePhrases(a.reason)}`,
      mechsCovered: [],
      priority: 1,
    });
  }
  // Титрация (факторы — для UI; доза записывается в reason)
  for (const t of tierAdj.titrations) {
    const canon = canonId(t.id);
    const existing = subs.find(s => canonId(s.substanceId) === canon);
    if (existing) {
      existing.reason += ` [TITR↑${t.factor}× по ${t.marker}: ${t.reason}]`;
      existing.priority = 1;
    }
  }
  const titrationFactors = accumulateTitrationFactors(tierAdj.titrations);
  // ── 3e. Синергии (после всех препаратов) ─
  const synergyCtx = {
    hasOral: pedFlags.hasOral17,
    hct: normHctLab,
    plt: ctx.labs['PLT'] || ctx.labs['PLATELETS'],
    ldl: ctx.labs['LDL'] || ctx.labs['CHOLESTEROL_LDL'],
    hdl: ctx.labs['HDL'],
    tsh: ctx.labs['TSH'],
  };
  const synergyR = computeSynergy(subs.map(s => s.substanceId), synergyCtx);
  for (const sa of synergyR.addedSubs) {
    const sc = canonId(sa.id);
    if (sc === 'omega3' && !(typeof tgLabVal === 'number' && tgLabVal > 1.7)) continue;
    if (subs.some(s => canonId(s.substanceId) === sc)) continue;
    subs.push({
      substanceId: sc,
      category: classifyBySubstanceId(sa.id),
      k: 0.55,
      q: 'B',
      reason: `[СИНЕРГИЯ с ${sa.primary}: ${sa.reason}]`,
      mechsCovered: [],
      priority: 2,
    });
  }
  // ── 4. бустеры (ДО guardrails — чтобы guardrails/interactions покрывали booster subs) ─
  let boosters: AppliedBooster[] = [];
  if (areBoostersAllowed(phase) && ctx.boosterCtx) {
    boosters = applyBoosters(subs.map(s => s.substanceId), { ...ctx.boosterCtx, sex: ctx.sex }, subs.map(s => s.substanceId));
    // BUGFIX: merge booster subs into main subs list (раньше были только в boosters field, невидимы в UI)
    const onActiveCourse = Boolean(ctx.onCourse || pedFlags.hasAAS || phase === 'course' || phase === 'bridge');
    for (const ab of boosters) {
      for (const bs of ab.subs) {
        const bsCanon = canonId(bs.substanceId);
        // Не тратить слоты лимита на T-бустеры (ашваганда и др.) на курсе — их всё равно снимет guardrail
        if (onActiveCourse && phase !== 'pct' && isTBoosterById(bsCanon)) continue;
        if (subs.some(s => canonId(s.substanceId) === bsCanon)) continue;
        // Фибринолитики LV1 гемато-бустера (nattokinase/serrapeptase) критичны для профилактики тромбоза → priority 1
        const isCoreHematoFibrinolytic = ab.key === 'hemato' && (bsCanon === 'nattokinase' || bsCanon === 'serrapeptase');
        subs.push({
          substanceId: bsCanon,
          category: 'other' as TzCategory,
          k: 0.5,
          q: 'B',
          reason: `[БУСТЕР ${ab.label}${ab.tier ? ` LV${ab.tier}` : ''}] ${bs.reason}`,
          mechsCovered: [],
          priority: isCoreHematoFibrinolytic ? 1 : (ab.key === 'stack' ? 1 : ((ab.tier ?? 0) >= 2 ? 2 : 3)),
        });
      }
    }
  }
  // ── 4a. Пользовательские добавки/удаления (попап) — финальное применение ─
  // Применяем ПОСЛЕ всей сборки (протокол/симптомы/витамины/лабы/синергии/
  // бустеры), чтобы guardrails, конфликты, покрытие и риск пересчитывались
  // по итоговому составу — это полноценный пересчёт вместо локального merge.
  const manualAddIds = ctx.manualChoices?.addSubs || [];
  const manualRemoveSet = new Set((ctx.manualChoices?.removeSubs || []).map(s => s.toLowerCase()));
  if (manualAddIds.length > 0) {
    for (const sid of manualAddIds) {
      const canon = canonId(sid);
      if (manualRemoveSet.has(sid.toLowerCase()) || manualRemoveSet.has(canon)) continue;
      if (subs.some(s => canonId(s.substanceId) === canon)) continue;
      const mechsCovered: TzMechId[] = [];
      let bestK = 0;
      let bestQ: 'A'|'B'|'C' = 'C';
      let bestCat: TzCategory = 'other';
      let triggeredBy: TzMechId | undefined = undefined;
      for (const mechId of ALL_TZ_MECH_IDS) {
        const found = TZ_MECH_TO_SUBS[mechId].substances.find(s => s.substanceId.toLowerCase() === sid.toLowerCase());
        if (found) {
          mechsCovered.push(mechId);
          if (found.k > bestK) {
            bestK = found.k;
            bestQ = found.q;
            bestCat = found.category;
            triggeredBy = mechId;
          }
        }
      }
      subs.push({
        substanceId: canon,
        category: bestCat,
        k: bestK || 0.5,
        q: bestQ,
        reason: 'Добавлено пользователем (попап)',
        mechsCovered,
        triggeredByMech: triggeredBy,
        priority: 1,
      });
    }
  }
  if (manualRemoveSet.size > 0) {
    for (let i = subs.length - 1; i >= 0; i--) {
      const id = subs[i].substanceId;
      if (manualRemoveSet.has(id.toLowerCase()) || manualRemoveSet.has(canonId(id))) {
        suppression.push({ substanceId: id, category: subs[i].category, reason: 'Исключено пользователем (попап)' });
        subs.splice(i, 1);
      }
    }
  }
  // ── TOTAL_LIMIT: trim по priority для non-manual уровней ─
  // Протокол (priority 1) всегда остаётся; base vits (2), boosters (3), manual (4) — обрезаются
  if (ctx.level !== 'manual') {
    const limit = TOTAL_LIMIT[ctx.level];
    if (subs.length > limit) {
      subs.sort((a, b) => (a.priority ?? 3) - (b.priority ?? 3));
      subs.length = limit;
    }
  }

  // ── POST-TRIM SAFETY NET: на «Максимум» — обязательная нейро/суставная/гемато защита ─
  // Вызывается ДО guardrails / blockPairs / contraindications, чтобы safety-gate
  // проверял все вещества, включая страховку «Максимума».
  const hcSet = new Set((ctx.healthConditions || []).map(c => c.toLowerCase()));
  const pltLow = typeof ctx.labs?.['PLT'] === 'number' && ctx.labs['PLT'] < 150;
  const hasAnticoagOrBleed = hcSet.has('anticoagulants') || hcSet.has('bleeding_disorder') ||
    subs.some(s => ['warfarin', 'enoxaparin', 'rivaroxaban', 'apixaban', 'clopidogrel'].includes(canonId(s.substanceId)));
  if (ctx.level === 'max' && areBoostersAllowed(phase)) {
    const neuroIds = new Set(NEURO_BOOST.subs.map(s => canonId(s.substanceId)));
    const jointIds = new Set(JOINTS_BOOST.subs.map(s => canonId(s.substanceId)));
    const onAnyCourse = Boolean(ctx.onCourse || pedFlags.hasAAS || phase === 'course' || phase === 'bridge');
    // Нейрозащита (без ашваганды на курсе!)
    if (!subs.some(s => neuroIds.has(canonId(s.substanceId)))) {
      const neuroFallbacks = onAnyCourse
        ? ['magnesium', 'rhodiola', 'l_theanine']
        : ['magnesium', 'ashwagandha', 'l_theanine'];
      for (const id of neuroFallbacks) {
        const c = canonId(id);
        if (subs.some(s => canonId(s.substanceId) === c)) continue;
        subs.push({
          substanceId: c, category: 'neuroprotector' as TzCategory,
          k: 0.5, q: 'B' as const,
          reason: '[МАКС: обязательная нейрозащита]', mechsCovered: [],
          priority: 1,
        });
      }
    }
    // Суставы
    if (!subs.some(s => jointIds.has(canonId(s.substanceId)))) {
      for (const id of ['collagen', 'glucosamine', 'msm']) {
        const c = canonId(id);
        if (subs.some(s => canonId(s.substanceId) === c)) continue;
        subs.push({
          substanceId: c, category: 'amino' as TzCategory,
          k: 0.5, q: 'B' as const,
          reason: '[МАКС: обязательная защита суставов]', mechsCovered: [],
          priority: 1,
        });
      }
    }
    // Гемато (эритроцитоз/антиагрегант) — только при высоком HCT/риске и без антикоагулянтов/тромбоцитопении
    const hematoIds = new Set(HEMATO_BOOST.subs.map(s => canonId(s.substanceId)));
    const needHemato = !hasAnticoagOrBleed && !pltLow && (normHctLab === undefined || normHctLab >= (ctx.sex === 'female' ? 45 : 48) || pedFlags.hasAAS);
    if (needHemato && !subs.some(s => hematoIds.has(canonId(s.substanceId)))) {
      for (const id of ['nattokinase', 'serrapeptase', 'bromelain']) {
        const c = canonId(id);
        if (subs.some(s => canonId(s.substanceId) === c)) continue;
        subs.push({
          substanceId: c, category: 'enzyme' as TzCategory,
          k: 0.5, q: 'C' as const,
          reason: '[МАКС: обязательная фибринолитическая защита]', mechsCovered: [],
          priority: 1,
        });
      }
    }
  }

  // ── 5. guardrails (покрывают ВСЕ subs, включая booster, manual и POST-TRIM) ─
  const gCtx = buildGuardrailCtx(ctx);
  gCtx.hasTBooster = subs.some(s => isTBoosterById(s.substanceId));
  const guardrails = screenGuardrails(subs.map(s => s.substanceId), gCtx);
  // ── 6. pair conflicts ─
  const conflicts = screenPairConflicts(subs.map(s => s.substanceId));
  // ── 6a. Guardrail block: удалить subs с level='block' из плана ─
  const blockGuardrailIds = new Set(
    guardrails.filter(g => g.level === 'block' && g.substanceId).map(g => g.substanceId!.toLowerCase())
  );
  if (blockGuardrailIds.size > 0) {
    for (let i = subs.length - 1; i >= 0; i--) {
      if (blockGuardrailIds.has(subs[i].substanceId.toLowerCase()) || blockGuardrailIds.has(canonId(subs[i].substanceId))) {
        subs.splice(i, 1);
      }
    }
  }

  // Если каберголин фактически назначен (lab-gated по PRL), убираем
  // противоречащее предупреждение «НЕ НАЗНАЧЕН».
  const cabergolineAssigned = subs.some(s => canonId(s.substanceId) === 'cabergoline');
  const finalProtocolWarnings = cabergolineAssigned
    ? protocolWarnings.filter(w => !w.includes('КАБЕРГОЛИН НЕ НАЗНАЧЕН'))
    : [...protocolWarnings];

  // ── Отсеивание block-конфликтов ПЕРЕД расчётом coverage/bleeding/summary ──
  const blockPairs = checkInteractions(subs.map(s => s.substanceId)).filter(i => i.severity === 'block');
  if (blockPairs.length > 0) {
    for (const intr of blockPairs) {
      const aIdx = subs.findIndex(s => s.substanceId.toLowerCase() === intr.a.toLowerCase());
      const bIdx = subs.findIndex(s => s.substanceId.toLowerCase() === intr.b.toLowerCase());
      if (aIdx >= 0 && bIdx >= 0) {
        const aPrio = subs[aIdx].priority ?? 3;
        const bPrio = subs[bIdx].priority ?? 3;
        let victim: number;
        if (aPrio !== bPrio) {
          // Удаляем менее приоритетный элемент (большее число priority)
          victim = aPrio > bPrio ? aIdx : bIdx;
        } else {
          // При равном приоритете сохраняем явный выбор пользователя (попап)
          const aManual = subs[aIdx].reason.includes('Добавлено пользователем');
          const bManual = subs[bIdx].reason.includes('Добавлено пользователем');
          victim = aManual && !bManual ? bIdx : (!aManual && bManual ? aIdx : bIdx);
        }
        const survivor = victim === aIdx ? bIdx : aIdx;
        finalProtocolWarnings.push(
          `⛔ Блок-конфликт: ${subs[victim].substanceId} исключён из плана — несовместим с ${subs[survivor].substanceId}: ${intr.reason} (${intr.action})`
        );
        subs.splice(victim, 1);
      }
    }
  }

  // ── Bleeding-риск: по итоговому составу subs (единый детектор + омега-3 >3 г/сут) ──
  const bleedingSubs = bleedingStackHits(
    subs.map(s => s.substanceId),
    ctx.omega3DoseMg,
  );
  const bleedingRisk = bleedingSubs.length >= 2
    ? (bleedingSubs.length >= 3 ? 'high' : 'medium')
    : 'low';
  if (bleedingRisk !== 'low') {
    finalProtocolWarnings.push(
      `🩸 Фибринолитическая/антиагрегантная нагрузка (${bleedingSubs.join(' + ')}): суммарный риск кровотечения ${bleedingRisk === 'high' ? 'ВЫСОКИЙ' : 'повышен'}. Сообщить врачу перед операцией/инвазивными процедурами; не добавлять дополнительные антикоагулянты самостоятельно.`
    );
  }

  // ── 7. coverage (по финальному составу subs) ─
  const { coverage, gaps } = buildCoverageMatrix(subs, activated);
  // ── 8. summary ─
  let summary = buildSummary(subs, activated, phase, phaseProto, ctx.level, coverage, gaps, guardrails, boosters, suppression);
  if (ctx.boosterCtx?.pedRiskReasons?.length) {
    summary += ` ⚠ PED-риск: ${ctx.boosterCtx.pedRiskReasons.join('; ')}.`;
  }
  const rationale = phaseProto.algorithm;
  const procedures = buildProcedureRecommendations(ctx);
  const assayWarnings = buildAssayWarnings(subs.map(s => s.substanceId), ctx);

  return {
    level: ctx.level,
    phase,
    phaseLabel: phaseProto.label,
    subs, suppression,
    coverage, gaps, conflicts, guardrails,
    boosters, activatedMechs: activated,
    summary, rationale,
    phaseAssignedDrugs: phaseDrugs,
    tierAdjustments: tierAdj,
    alerts: tierAdj.alerts,
    stopCourse: tierAdj.stopCourse,
    titrationFactors,
    nutritionTips: tierAdj.nutrition,
    pedFlags,
    contraindications: checkContraindications(subs.map(s => s.substanceId), ctx.healthConditions),
    protocolWarnings: finalProtocolWarnings,
    procedures,
    assayWarnings,
    monitoringPlan,
    monitoringSchedule,
    supportRisks: buildSupportRisks(subs, pedFlags, ctx.labs),
    pedRisk: ctx.pedRisk,
  };
}

function isTBoosterById(id: string): boolean {
  const t = ['fadogia','tongkat','maca','fenugreek','tribulus','macuna','turkesterone','ashwagandha'];
  const s = id.toLowerCase();
  return t.some(x => s === x || s.startsWith(x));
}

function buildSummary(
  subs: RecommendedSub[],
  activated: ActivatedMech[],
  phase: PhaseKey,
  proto: PhaseProto,
  level: SupportLevel,
  coverage: OrganCoverage[],
  gaps: { mechId: TzMechId }[],
  guardrails: GuardrailResult[],
  boosters: AppliedBooster[],
  suppression: SuppressedSub[]
): string {
  const levelRu: Record<SupportLevel, string> = {
    base: 'Базовый',
    medium: 'Средний',
    max: 'Максимальный',
    manual: 'Ручной',
  };
  const lines: string[] = [];
  lines.push(`Пресет: ${levelRu[level]} (${phase} фаза) — ${subs.length} веществ.`);
  lines.push(`Активировано ${activated.length} ТЗ-механизмов по лабам; фаза «${proto.label}».`);
  const totalCovered = coverage.reduce((a, c) => a + c.totalCovered, 0);
  const totalMechs = coverage.reduce((a, c) => a + c.totalMechs, 0);
  const covPct = totalMechs > 0 ? Math.round((totalCovered / totalMechs) * 100) : 0;
  lines.push(`Покрытие: ${totalCovered}/${totalMechs} ТЗ-механизмов (${covPct}%).`);
  lines.push(`Gaps: ${gaps.length} непокрытых механизмов.`);
  if (guardrails.length) lines.push(`Guardrail-предупреждений: ${guardrails.length} (block: ${guardrails.filter(g=>g.level==='block').length}).`);
  if (boosters.length) lines.push(`Бустеры активированы: ${boosters.map(b => b.label).join(', ')}.`);
  if (suppression.length) lines.push(`Подавленные вещества (фаза): ${suppression.length}.`);
  return lines.join(' ');
}

// ──────────────────────────────────────────────────────────────────
//  КЭШ для пресетов (одинаковый ctx → один результат)
// ──────────────────────────────────────────────────────────────────
const cache = new Map<string, SupportRecommendation>();

function cacheKey(ctx: MapperCtx): string {
  const labsKey = JSON.stringify(ctx.labs);
  const phaseKey = JSON.stringify(ctx.phaseCtx);
  const boostKey = ctx.boosterCtx ? JSON.stringify(ctx.boosterCtx) : '';
  const pedKey = (ctx.pedDoses||[]).map(p=>`${p.id}:${p.pClass}:${p.mgPerWeek||p.iuPerDay||p.mcgPerDay||0}`).join(',');
  const symKey = (ctx.symptoms||[]).join(',');
  const bpKey = `${ctx.bpSystolic||''}:${ctx.heartRate||''}`;
  const hcKey = (ctx.healthConditions||[]).join(',');
  const sexKey = ctx.sex === 'female' ? '|f' : '';
  return `${ctx.level}|${labsKey}|${phaseKey}|${boostKey}|${JSON.stringify(ctx.manualChoices||{})}|${ctx.onCourse||''}|${ctx.e2Level||''}|${ctx.hasHCG||''}|${ctx.hasAI||''}|${ctx.hasCabergoline||''}|${(ctx.aasIds||[]).join(',')}|${pedKey}|${symKey}|${bpKey}|${hcKey}${sexKey}|o3:${ctx.omega3DoseMg ?? ''}`;
}

function getFromCache(ctx: MapperCtx): SupportRecommendation | null {
  const k = cacheKey(ctx);
  const v = cache.get(k);
  if (v) return v;
  return null;
}
function putInCache(ctx: MapperCtx, r: SupportRecommendation): void {
  const k = cacheKey(ctx);
  cache.set(k, r);
  // cache не растёт безмерно — почистим если > 100
  if (cache.size > 100) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
  }
}

// ════════════════════════════════════════════════════════════════════════════
//  ПУБЛИЧНЫЕ API
// ════════════════════════════════════════════════════════════════════════════
export function resolveBasePlan(ctx: MapperCtx): SupportRecommendation {
  const cached = getFromCache({ ...ctx, level: 'base' });
  if (cached) return cached;
  const r = buildRecommendation({ ...ctx, level: 'base' });
  putInCache({ ...ctx, level: 'base' }, r);
  return r;
}

export function resolveMediumPlan(ctx: MapperCtx): SupportRecommendation {
  const cached = getFromCache({ ...ctx, level: 'medium' });
  if (cached) return cached;
  const r = buildRecommendation({ ...ctx, level: 'medium' });
  putInCache({ ...ctx, level: 'medium' }, r);
  return r;
}

export function resolveMaxPlan(ctx: MapperCtx): SupportRecommendation {
  const cached = getFromCache({ ...ctx, level: 'max' });
  if (cached) return cached;
  const r = buildRecommendation({ ...ctx, level: 'max' });
  putInCache({ ...ctx, level: 'max' }, r);
  return r;
}

export function resolveManualPlan(ctx: MapperCtx): SupportRecommendation {
  // manual — без авто-отбора, только ручные добавки (но guardrails всё равно работают)
  const r = buildRecommendation({ ...ctx, level: 'manual' });
  return r;
}

// Универсальный ресолвер
/**
 * Множители лаб-ступеней: МАКСИМУМ по веществу, а не произведение.
 *
 * ALT/AST/GGT — разные маркеры одного органа; до прохода 211 произведение
 * жило только в тексте, а после E2 стало умножать дозу: три «×2» давали
 * TUDCA ×8 = 8 г. Клинически это не «три показания», а одна ступень,
 * поэтому берём верхнюю предложенную кратность.
 */
export function accumulateTitrationFactors(
  titrations: Array<{ id: string; factor: number }>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of titrations) {
    const canon = canonId(t.id);
    out.set(canon, Math.max(out.get(canon) ?? 1, t.factor));
  }
  return out;
}

export function resolvePlan(ctx: MapperCtx): SupportRecommendation {
  const r = (() => {
    switch (ctx.level) {
      case 'base': return resolveBasePlan(ctx);
      case 'medium': return resolveMediumPlan(ctx);
      case 'max': return resolveMaxPlan(ctx);
      case 'manual': return resolveManualPlan(ctx);
    }
    return resolveBasePlan(ctx);
  })();
  // Женский слой: аддитивное усиление поверх мужского набора.
  // Мужской путь (ctx.sex отсутствует) — тот же объект, байт-в-байт.
  return applyFemaleSupport(r, ctx);
}

// ════════════════════════════════════════════════════════════════════════════
//  Query API (для UI)
// ════════════════════════════════════════════════════════════════════════════
// Метки mechId/organId живут в support-db (mechLabel/organLabel, строки 571/575) —
// дублей getMechLabelTz/getOrganLabelTz здесь больше нет.

// Экспорты из зависимостей для удобного импорта в UI
export {
  getActivatedTzMechs,
  TZ_MECH_TO_SUBS,
  CATEGORY_LIMITS,
  TOTAL_LIMIT,
  PHASE_PROTOCOL,
  detectPhase,
  applyBoosters,
};
