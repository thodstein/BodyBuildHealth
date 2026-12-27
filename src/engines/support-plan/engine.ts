import {
  type CalculatorState, type CalculatorResult, type RiskSystemId,
  type SynergyId, type TimelineWeekData, type LabFlagOverride,
  SYNERGY_ID_SUBSTANCES,
} from './types';
import {
  getBlacklist, canonId, sameClassIds, calcAllRisks, buildTzInput, tzToScores,
  synergyScoreWithPlan, conflictScoreWithPlan, applyTitration, calcLabDeltas,
  generateSchedule, checkDepletionCascade, checkPlanUpperLimits, aggregateDailyLoad, ckdStagesFromEgfr,
  blockFlagsForPlan, contraindicationFlagsForPlan,
  toSystemRisksFromTz, toSystemRisks, getContraindicationAlerts,
  generateSynergyRecommendations,
  SYS_META, TZ_AUTO_BLACKLIST,
  PHASE_BLOCKLIST,
} from './engine-helpers';
import { evaluateRecommendations } from '../recommendation-engine';
import { calculateTzSpecRisk, calculateTzSpecRiskTimeline, mechanismCoverageOf, getCategoryLabel, type TzSpecInput, type TzSpecResult } from '../risk-engine-tz-spec';
import { courseProfileModifiers, profileGeneticsToTz } from '../risk-course-drug';
import { SUPPLEMENTS_DB } from '../../data/support-db/supplements';
import { PHARMACY_DB } from '../../data/support-db/pharmacy-db';
import { getSupportMechIndex } from '../../data/support-db/mech-map';
import { getPrioritySubstances, getSubstancePriority, type SeverityLevel } from '../../data/lab-priority-map';
import { checkContraindications } from '../../data/substance-contraindications';
import { checkInteractions } from '../../data/drug-interactions';
import { resolveInteractionId } from '../../data/support-interactions-db';
import { resolvePlanDose } from './substances';
import { getSupportMedicalMeta } from '../../data/support-medical-meta';
import { findSupportDbPairs } from './support-pairs';
import { resolvePlan } from '../tz-mapper-engine';
import type { SupportLevel } from '../tz-bridge-mechanism';
import { buildMapperCtx, labSliceToValues, labValuesForEngine } from './mapper-ctx';
import { currentLabSlice } from './lab-slice';
import { labFieldNumber } from './lab-field-number';
import { CARDIO_EMPTY, cardioStateFromCard } from './cardio-vitals';
import {
  LFT_ULN, LFT_STAGE_ULN, GGT_ULN, GGT_STAGE_ULN, CREATININE_ULN, HCT_STEPS,
  CREATININE_FLAG_STEP,
  LDL_FLAG_STEPS, TG_FLAG_STEPS, BILIRUBIN_FLAG_STEPS, HDL_LOW,
  getLabNorm, FEMALE_HORMONE_ULN_READ,
} from '../lab-norms.engine';
import { localIsoDate } from '../../core/local-date';
import { readFlatLabs, flatLabUnit } from '../lab-flat';
import { labStorageCode } from '../../core/lab-storage-code';

const AUTO_DOCTOR_ONLY = new Set([
  'warfarin', 'enoxaparin', 'sulodexide', 'lumbrokinase',
  'dipyridamole', 'pentoxifylline',
]);
const AUTO_PLAN_LIMIT: Record<string, number> = { basic: 28, mid: 40, max: 48, boost: 56 };
const COURSE_FOUNDATION = ['hydration', 'cardio_aerobic', 'electrolyte_balance', 'daily_steps', 'no_smoking', 'no_alcohol'];

function isAutoDoctorOnly(id: string): boolean {
  return AUTO_DOCTOR_ONLY.has(canonId(id));
}

// ═══════════════════════════════════════════════════════════════
//  ЕДИНСТВЕННЫЙ движок поддержки — calculateSupportTZ
//  Все вещества (mandatory + recommendations + TZ selection + boost +
//  joint + neuro + repro) попадают в ЕДИНЫЙ массив `substances`.
//  boostAdded / jointSubs / neuroSubs — ТОЛЬКО теги для UI-бейджей.
// ═══════════════════════════════════════════════════════════════

export function calculateSupportTZ(state: CalculatorState): CalculatorResult {
  try {
    const blacklist = getBlacklist(state);
    const synergyIds: SynergyId[] = [];
    const substances: string[] = [];
    const used = new Set<string>();
    const usedCanon = new Set<string>();

    const markUsed = (id: string) => {
      used.add(id);
      usedCanon.add(canonId(id));
      for (const alt of sameClassIds(id)) {
        used.add(alt);
        usedCanon.add(canonId(alt));
      }
    };
    const isUsed = (id: string): boolean => used.has(id) || usedCanon.has(canonId(id));
    for (const b of blacklist) { used.add(b); usedCanon.add(canonId(b)); }
    // Каберголин — только lab-gated. Не позволяем breadth/targeted подбору
    // автоматически протащить его в план при отсутствии подтверждённого PRL.
    // Проход 141: пролактин читается тем же путём, что и весь план (текущий бланк,
    // единица бланка, правило чтения числа). Раньше брался только `fullPanel` и
    // `parseFloat`: пролактин, сданный в середине курса, «не подтверждал» каберголин,
    // а 300 мМЕ/л (14 нг/мл) читались как 300 нг/мл — то есть как «подтверждён».
    const isFem = state.profile?.sex === 'female';
    const prlValue = labValuesForEngine(currentLabSlice(state.labs), state.profile?.sex, state.profile?.age)['PROLACTIN'];
    // Женский ВГН пролактина — канон резолвера норм (`FEMALE_HORMONE_ULN_READ.PRL.high`,
    // 37.7 нг/мл), а не литерал 30: 33 нг/мл у женщины — норма, не гиперпролактинемия.
    const prlGateUln = isFem
      ? (getLabNorm('PRL', 'female')?.uln ?? FEMALE_HORMONE_ULN_READ.PRL.high)
      : 25;
    const hasConfirmedPrl = prlValue !== undefined && prlValue > prlGateUln;
    if (!hasConfirmedPrl && !state.pharma.hasCaber) {
      used.add('cabergoline');
      usedCanon.add(canonId('cabergoline'));
    }
    // Phase-блэклист: Т-бустеры на курсе, AI на ПКТ и т.д.
    const phaseKey = state.pharma?.phase || 'course';
    const phaseBlocked = PHASE_BLOCKLIST[phaseKey];
    if (phaseBlocked) for (const b of phaseBlocked) { used.add(b); usedCanon.add(canonId(b)); }

    // Массив фазовых назначений (обоснования для UI).
    // Заполняется параллельно с markUsed, чтобы зафиксировать потерянную ранее логику.
    type PhaseDrug = {
      id: string;
      reason: string;
      trigger: string;
      category: string;
      rx?: boolean;
      prescriptionOnly?: boolean;
    };
    const phaseAssignedDrugs: PhaseDrug[] = [];
    const protocolWarnings: string[] = [];

    // ── 1. ЕДИНЫЙ ИСТОЧНИК ПРАВДЫ: resolvePlan (тот же путь, что у CalcMapper) ──
    // Фармакологический протокол, фаза, база курса, PED-бустеры и lab-назначения
    // строятся ОДИН раз в tz-mapper-engine; calculateSupportTZ использует его же.
    let unifiedRec: ReturnType<typeof resolvePlan> | null = null;
    try {
      const unifiedLevel: SupportLevel = state.powerLevel === 'boost' ? 'max'
        : state.powerLevel === 'basic' ? 'base'
        : state.powerLevel === 'max' ? 'max' : 'medium';
      unifiedRec = resolvePlan(buildMapperCtx(state, unifiedLevel));
    } catch { unifiedRec = null; }
    const useLegacyMandatory = !unifiedRec || unifiedRec.subs.length === 0;
    if (unifiedRec) {
      for (const s of unifiedRec.subs) {
        if (!isUsed(s.substanceId)) { substances.push(s.substanceId); markUsed(s.substanceId); }
      }
      for (const pd of unifiedRec.phaseAssignedDrugs || []) {
        if (!phaseAssignedDrugs.some(x => x.id === pd.substanceId)) {
          phaseAssignedDrugs.push({ id: pd.substanceId, reason: pd.reason, trigger: pd.trigger, category: pd.category });
        }
      }
      if (unifiedRec.protocolWarnings?.length) protocolWarnings.push(...unifiedRec.protocolWarnings);
    }

    // ── 1a. Обязательные препараты на курсе ААС (legacy fallback) ──
    if (useLegacyMandatory && state.pharma.aas.length > 0) {
      const aasIds = state.pharma.aas.map((a: any) => (a.id||'').toLowerCase());
      const hasTest = aasIds.some(id => id.includes('test'));
      const hasTren = aasIds.some(id => id.includes('tren'));
      const hasNandrolone = aasIds.some(id => ['nandrolone','deca','npp'].some(x => id.includes(x)));
      const hasBoldenone = aasIds.some(id => id.includes('bold') || id.includes('equipoise'));
      const totalAasDose = state.pharma.aas.reduce((sum: number, a: any) => sum + (Number(a.doseMgWeek) || 0), 0);
      const highHematologicLoad = totalAasDose >= 500 || hasTren || hasNandrolone || hasBoldenone;
      const hasOral = state.pharma.aas.some((a: any) =>
        a.form === 'oral' ||
        ['oxandrolone','anavar','stanozolol','winstrol','methandienone','dianabol',
         'fluoxymesterone','halotestin','oxymetholone','anadrol','turinabol',
         'oral_turinabol','methyltestosterone','cheque_drops']
           .some(x => (a.id||'').toLowerCase().includes(x)));
      if ((hasTren || hasNandrolone) && (prlValue === undefined || prlValue <= prlGateUln)) {
        protocolWarnings.push('⚠ КАБЕРГОЛИН НЕ НАЗНАЧЕН: для 19-nor нужен подтверждённый высокий PRL (исключить макропролактин) и обязательное назначение врача. Не принимать профилактически.');
      }
      if (hasBoldenone) {
        protocolWarnings.push('⚠ БОЛДЕНОН: снижает эстрадиол (E2) через метаболиты — НЕ применять ИА без подтверждённого ↑E2 и контролировать E2 каждые 3–4 нед.');
      }

      // База активного курса: всегда присутствует в расчёте риска.
      // Это не препараты и не должна учитываться как pill burden.
      for (const foundationId of COURSE_FOUNDATION) {
        if (!isUsed(foundationId)) { substances.push(foundationId); markUsed(foundationId); }
      }

      // hCG при любом AAS (только мужчинам)
      if (!isFem && !state.pharma.hasHCG && !isUsed('hcg')) {
        substances.push('hcg'); markUsed('hcg');
        phaseAssignedDrugs.push({
          id: 'hcg',
          reason: 'ХГЧ 500 МЕ 2р/нед (Rx — врач). Имитирует ЛГ → поддержание клеток Лейдига, профилактика атрофии яичек.',
          trigger: 'AAS в курсе + отсутствует в плане (hasHCG=false)',
          category: 'hcg',
        });
      }

      // Кардио-контур высокой PED-нагрузки: Rx только по показаниям АД/ЧСС/липидов, без слепого автоназначения
      const hasElevatedBpStage = state.cardio?.bpStage === 'hypertension1' || state.cardio?.bpStage === 'hypertension2' || state.cardio?.bpStage === 'prehypertension';
      const hasHighHrStage = (state.cardio?.heartRate ?? 0) >= 85;
      if (hasElevatedBpStage && !isUsed('telmisartan')) { substances.push('telmisartan'); markUsed('telmisartan'); }
      if (hasHighHrStage && hasElevatedBpStage && !isUsed('nebivolol')) { substances.push('nebivolol'); markUsed('nebivolol'); }

      if (highHematologicLoad) {
        for (const id of ['nattokinase', 'serrapeptase', 'bromelain']) {
          if (!isUsed(id)) { substances.push(id); markUsed(id); }
        }
        for (const id of ['hesperidin', 'pycnogenol', 'citrulline']) {
          if (!isUsed(id)) { substances.push(id); markUsed(id); }
        }
      }
      if (hasTest && !isUsed('bergamot')) { substances.push('bergamot'); markUsed('bergamot'); }
      for (const id of ['tmg', 'astaxanthin']) {
        if (!isUsed(id)) { substances.push(id); markUsed(id); }
      }

      // Антиароматаза только при подтверждённом высоком E2 (не на Болденоне вслепую и не женщинам)
      const e2LegacyVal = labValuesForEngine(currentLabSlice(state.labs), state.profile?.sex, state.profile?.age)['ESTRADIOL'];
      if (!isFem && hasTest && !hasBoldenone && e2LegacyVal !== undefined && e2LegacyVal > 45 && !state.pharma.hasAI && !isUsed('anastrozole') && !isUsed('tamoxifen')) {
        substances.push('anastrozole'); markUsed('anastrozole');
        phaseAssignedDrugs.push({
          id: 'anastrozole',
          reason: 'Анастрозол 0.25-0.5 мг 2р/нед (Rx — врач, строго по E2). Контроль E2 20-40 pg/mL (ниже 15 не давить).',
          trigger: `Подтверждённый E2 ${e2LegacyVal} pg/mL`,
          category: 'ai',
        });
      }

      // Нандролон: обязательный нейро/NO-модулятор профиля 19-nor.
      if (hasNandrolone && !isUsed('agmatine')) {
        substances.push('agmatine'); markUsed('agmatine');
        phaseAssignedDrugs.push({
          id: 'agmatine',
          reason: 'Агматин 1 г 2р/день — обязательный компонент поддержки нандролона: NMDA/NO-модуляция и дофаминергический/эндотелиальный контур.',
          trigger: 'Нандролон/NPP/Deca в курсе',
          category: 'neuro_protection',
        });
      }

      // Тренболон → NAC + астрагал + кордицепс (нефропротекция)
      if (hasTren) {
        if (!isUsed('nac')) {
          substances.push('nac'); markUsed('nac');
          phaseAssignedDrugs.push({
            id: 'nac',
            reason: 'NAC 1200 мг/день. Донатор глутатиона → защита проксимальных канальцев почек от окислительного стресса, который индуцируется тренболоном (метаболиты 17β-OH-Tren).',
            trigger: 'Тренболон в курсе (нефропротекция)',
            category: 'renal_protection',
          });
        }
        if (!isUsed('astragalus')) {
          substances.push('astragalus'); markUsed('astragalus');
          phaseAssignedDrugs.push({
            id: 'astragalus',
            reason: 'Астрагал 500 мг/день. Сапонины ↓ протеинурии, анти-AP-1 → защита клубочков от гипертензии/воспаления на тренболоне.',
            trigger: 'Тренболон в курсе (нефропротекция)',
            category: 'renal_protection',
          });
        }
        if (!isUsed('cordyceps')) {
          substances.push('cordyceps'); markUsed('cordyceps');
          phaseAssignedDrugs.push({
            id: 'cordyceps',
            reason: 'Кордицепс 1 г/день. ↓ гиперфильтрации клубочков, противовоспалительный эффект на почки на тренболоне.',
            trigger: 'Тренболон в курсе (нефропротекция)',
            category: 'renal_protection',
          });
        }
        for (const id of ['magnesium_l_threonate', 'phosphatidylserine', 'vitamin_b12', 'theanine', 'glycine']) {
          if (!isUsed(id)) { substances.push(id); markUsed(id); }
        }
        for (const id of ['alpha_lipoic', 'curcumin', 'berberine', 'dandelion', 'hesperidin']) {
          if (!isUsed(id)) { substances.push(id); markUsed(id); }
        }
      }

      // Оральные 17α-алкилированные → TUDCA + NAC (гепатопротекция)
      if (hasOral) {
        if (!isUsed('tudca')) {
          substances.push('tudca'); markUsed('tudca');
          phaseAssignedDrugs.push({
            id: 'tudca',
            reason: 'TUDCA 500 мг/день. Гидрофильная жёлчная кислота → снижение ER-стресса гепатоцитов, ↑ BSEP-зависимый жёлчеотток. 17α-алкилированные оралы индуцируют холестаз.',
            trigger: 'Оральный 17α-алкил AAS в курсе (гепатопротекция)',
            category: 'hepatic_protection',
          });
        }
        if (!isUsed('nac')) {
          substances.push('nac'); markUsed('nac');
          phaseAssignedDrugs.push({
            id: 'nac',
            reason: 'NAC 1200 мг/день. ↑ Глутатион → связывание токсичных метаболитов 17α-алкилов (фаза II конъюгация). Защита гепатоцитов от цитолиза.',
            trigger: 'Оральный 17α-алкил AAS в курсе (гепатопротекция)',
            category: 'hepatic_protection',
          });
        }
        if (!isUsed('milk_thistle')) {
          substances.push('milk_thistle'); markUsed('milk_thistle');
          phaseAssignedDrugs.push({
            id: 'milk_thistle',
            reason: 'Силимарин 280 мг/день. Стабилизация мембран гепатоцитов, ↓ перекисного окисления, ↑ РНК-полимеразы I для синтеза белка.',
            trigger: 'Оральный 17α-алкил AAS в курсе (гепатопротекция)',
            category: 'hepatic_protection',
          });
        }
      }
    }

    // ── 2. Рекомендации по анализам (фильтрация по severity → level) ──
    // basic: только critical/high; mid: +medium; max: +low; boost: все
    const recSeverityByLevel: Record<string, Set<string>> = {
      basic: new Set(['critical', 'high']),
      mid:   new Set(['critical', 'high', 'medium']),
      max:   new Set(['critical', 'high', 'medium', 'low']),
      boost: new Set(['critical', 'high', 'medium', 'low', 'info']),
    };
    const allowedSeverity = recSeverityByLevel[state.powerLevel] ?? recSeverityByLevel.mid;
    const resultPre: any = { selectedSubstances: substances, schedule: [], synergyIdsUsed: synergyIds, overallRiskBefore: 0, overallRiskAfter: 0 };
    const recommendations = evaluateRecommendations(state, resultPre);
    // При наличии единого плана (resolvePlan) старые рекомендации не дублируются:
    // resolvePlan уже покрывает lab-driven назначения через tier/lab-подбор.
    const filteredRecs = useLegacyMandatory ? recommendations.filter(r => allowedSeverity.has(r.severity)) : [];
    for (const rec of filteredRecs)
      for (const sub of rec.substances)
        if (!isAutoDoctorOnly(sub.id) && !isUsed(sub.id)) { substances.push(sub.id); markUsed(sub.id); }

    // 2a. Отмечаем какие системы уже покрыты рекомендациями
    const recCoveredSystems = new Set<string>();
    for (const rec of filteredRecs) {
      if (rec.system) recCoveredSystems.add(rec.system);
      if (rec.id === 'estradiol' || rec.id === 'prolactin' || rec.id === 'hcg' || rec.id === 'always_hcg') recCoveredSystems.add('reproductive');
      if (rec.id === 'hepatic') recCoveredSystems.add('hepatic');
      if (rec.id === 'hct') recCoveredSystems.add('hematologic');
      if (rec.id === 'lipid' || rec.id === 'bp') recCoveredSystems.add('cardio');
      if (rec.id === 'neuro') recCoveredSystems.add('neuro');
    }

    // ── 3. TZ-подбор: breadth + targeted ──
    interface DBEntry { organId: string; mechId: string; k: number; q: string; }
    // ЕДИНЫЙ индекс: кураторские таблицы + доработки + производные записи каталога.
    // Раньше брались только SUPPLEMENTS_DB/PHARMACY_DB по точному ключу → 67 веществ
    // каталога (включая zinc_sup/selenium_sup/curcumin_sup) не участвовали в подборе.
    const allDb: Record<string, DBEntry[]> = {};
    for (const [id, entries] of Object.entries(getSupportMechIndex())) {
      if (!entries || entries.length === 0) continue;
      if (TZ_AUTO_BLACKLIST.has(id)) continue;
      allDb[id] = entries as DBEntry[];
    }

    const sysCoverageCount: Record<string, number> = {};
    for (const subId of substances) {
      const entries = allDb[subId];
      if (entries) {
        for (const e of entries) {
          sysCoverageCount[e.organId] = (sysCoverageCount[e.organId] || 0) + 1;
        }
      }
    }

    const riskSystems: RiskSystemId[] = ['cardio','hepatic','renal','neuro','endocrine','hematologic','reproductive','musculoskeletal'];
    const levelTargets: Record<string, [number, number]> = {
      basic: [55, 65], mid: [45, 55], max: [30, 45], boost: [15, 30],
    };
    const maxPerSystem: Record<string, number> = { basic: 2, mid: 3, max: 4, boost: 5 };
    const boostAdded: string[] = [];

    // ── TZ Risk: рассчитываем риск БЕЗ поддержки для отбора веществ ──
    const oldScores = calcAllRisks(state);
    const tzInputPre = buildTzInput(state, []);
    const tzResultPre = tzInputPre ? calculateTzSpecRisk(tzInputPre) : null;
    const scoresPre = tzResultPre ? tzToScores(tzResultPre, oldScores) : oldScores;

    if (useLegacyMandatory && Object.keys(allDb).length > 0) {
      const baseRange = levelTargets[state.powerLevel] ?? [40, 50];
      const targetMax = Math.max(5, baseRange[1] - (state.boostEnabled ? 5 : 0));
      const targetMin = Math.max(5, baseRange[0] - (state.boostEnabled ? 5 : 0));
      const target = targetMin;
      const maxPerSys = (maxPerSystem[state.powerLevel] ?? 2) + (state.boostEnabled ? 1 : 0);

      // ── Priority bonus from lab-priority-map ──
      // Substances that are 1st/2nd choice for active lab markers get a scoring bonus
      const priorityBonus = new Map<string, number>();
      const fp = state.labs?.fullPanel;
      if (fp) {
        const labChecks: Array<{ panel: keyof typeof fp; key: string; marker: string; higherIsWorse: boolean; threshold: number }> = [
          { panel: 'panelBiochem', key: 'ALT', marker: 'ALT', higherIsWorse: true, threshold: 40 },
          { panel: 'panelBiochem', key: 'AST', marker: 'AST', higherIsWorse: true, threshold: 40 },
          { panel: 'panelBiochem', key: 'GGT', marker: 'GGT', higherIsWorse: true, threshold: 55 },
          { panel: 'panelBiochem', key: 'Bilirubin', marker: 'Bilirubin', higherIsWorse: true, threshold: 21 },
          { panel: 'panelBiochem', key: 'Glucose', marker: 'GLU', higherIsWorse: true, threshold: 5.6 },
          { panel: 'panelBiochem', key: 'Homocysteine', marker: 'HOMOCYSTEINE', higherIsWorse: true, threshold: 15 },
          { panel: 'panelBiochem', key: 'CRP', marker: 'CRP', higherIsWorse: true, threshold: 5 },
          { panel: 'panelBiochem', key: 'Creatinine', marker: 'Creatinine', higherIsWorse: true, threshold: 105 },
          { panel: 'panelLipid', key: 'LDL', marker: 'LDL', higherIsWorse: true, threshold: 3 },
          { panel: 'panelLipid', key: 'Triglycerides', marker: 'Triglycerides', higherIsWorse: true, threshold: 1.7 },
          { panel: 'panelHematology', key: 'HCT', marker: 'HCT', higherIsWorse: true, threshold: 48 },
          { panel: 'panelCoagulation', key: 'D-dimer', marker: 'D-dimer', higherIsWorse: true, threshold: 0.5 },
          { panel: 'panelSex', key: 'E2', marker: 'E2', higherIsWorse: true, threshold: 40 },
          { panel: 'panelSex', key: 'Prolactin', marker: 'PRL', higherIsWorse: true, threshold: 25 },
          { panel: 'panelSex', key: 'Cortisol', marker: 'CORTISOL', higherIsWorse: true, threshold: 550 },
          { panel: 'panelThyroid', key: 'TSH', marker: 'TSH', higherIsWorse: true, threshold: 4.5 },
          { panel: 'panelVitamin', key: 'Vitamin D (25-OH)', marker: 'VITD', higherIsWorse: false, threshold: 30 },
          { panel: 'panelVitamin', key: 'B12', marker: 'B12', higherIsWorse: false, threshold: 210 },
          { panel: 'panelIron', key: 'Ferritin', marker: 'FERRITIN', higherIsWorse: true, threshold: 300 },
        ];
        for (const lc of labChecks) {
          const pv = fp[lc.panel] as Record<string, string> | undefined;
          if (!pv) continue;
          // Проход 141: поле читается тем же правилом, что и в остальном расчёте.
          const raw = labFieldNumber(pv[lc.key]);
          if (raw === undefined) continue;
          const triggered = lc.higherIsWorse ? raw > lc.threshold : raw < lc.threshold;
          if (!triggered) continue;
          const sev: SeverityLevel = lc.higherIsWorse
            ? (raw > lc.threshold * 3 ? 'severe' : raw > lc.threshold * 2 ? 'moderate' : 'mild')
            : (lc.threshold / Math.max(raw, 0.01) > 3 ? 'severe' : lc.threshold / Math.max(raw, 0.01) > 2 ? 'moderate' : 'mild');
          const entries = getPrioritySubstances(lc.marker, sev);
          for (const e of entries) {
            const bonus = e.priority === 1 ? 8 : e.priority === 2 ? 4 : e.priority === 3 ? 2 : 1;
            priorityBonus.set(e.substanceId, Math.max(priorityBonus.get(e.substanceId) || 0, bonus));
          }
        }
      }

      const phase = state.pharma?.phase || 'course';
      const skipReproductive = phase === 'course' || phase === 'bridge';
      const skipMusculoskeletal = !state.jointMode;
      const skipNeuro = !state.neuroMode;
      const activeSystems = riskSystems.filter(sys => {
        if (skipReproductive && sys === 'reproductive') return false;
        if (skipMusculoskeletal && sys === 'musculoskeletal') return false;
        if (skipNeuro && sys === 'neuro') return false;
        const score = scoresPre[sys] || 0;
        if (score <= targetMax) return false;
        const tzSys = sys === 'neuro' ? 'cns' : sys;
        const covered = sysCoverageCount[tzSys] || sysCoverageCount[sys] || 0;
        return covered < maxPerSys;
      });

      const tBoosterBlacklist = (phase === 'course' || phase === 'bridge')
        ? new Set<string>(['tribulus','tribulus_terrestris'])
        : new Set<string>();

      // Breadth: broad-spectrum для систем без покрытия
      const systemsNeedingCoverage = activeSystems.filter(sys => {
        const tzSys = sys === 'neuro' ? 'cns' : sys;
        return (sysCoverageCount[tzSys] || sysCoverageCount[sys] || 0) === 0;
      });

      if (systemsNeedingCoverage.length > 0) {
        const scored: [string, number, number, number][] = [];
        for (const [id, entries] of Object.entries(allDb)) {
           if (isAutoDoctorOnly(id) || isUsed(id) || !entries.length) continue;
          if (tBoosterBlacklist.has(id)) continue;
          if (TZ_AUTO_BLACKLIST.has(id)) continue;
          let matchCount = 0; let totalK = 0;
          for (const e of entries) {
            if (systemsNeedingCoverage.includes(e.organId as RiskSystemId)) { matchCount++; totalK += e.k; }
          }
          if (matchCount > 0) {
            const synBonus = synergyScoreWithPlan(id, substances);
            const pBonus = priorityBonus.get(id) || 0;
            scored.push([id, matchCount, totalK, synBonus + pBonus]);
          }
        }
        scored.sort((a, b) => (b[1] * 20 + b[2] + b[3] * 3) - (a[1] * 20 + a[2] + a[3] * 3));
        for (const [id] of scored.slice(0, 3)) {
          if (isUsed(id)) continue;
          substances.push(id); markUsed(id);
        }
      }

      // Targeted + итеративный gap-filling
      for (const sys of activeSystems) {
        const tzSys = sys === 'neuro' ? 'cns' : sys;
        let currentCount = sysCoverageCount[tzSys] || sysCoverageCount[sys] || 0;

        while (currentCount < maxPerSys) {
          let best: [string, number, number] | null = null;
          for (const [id, entries] of Object.entries(allDb)) {
            if (isAutoDoctorOnly(id) || isUsed(id)) continue;
            if (tBoosterBlacklist.has(id)) continue;
            if (TZ_AUTO_BLACKLIST.has(id)) continue;
            if (conflictScoreWithPlan(id, substances) > 0) continue;
            for (const e of entries) {
              if ((e.organId === tzSys || e.organId === sys) && e.k > 0) {
                const synBonus = synergyScoreWithPlan(id, substances);
                const pBonus = priorityBonus.get(id) || 0;
                const compositeScore = e.k + (synBonus + pBonus) * 0.3;
                if (!best || compositeScore > (best[1] + best[2] * 0.3)) {
                  best = [id, e.k, synBonus + pBonus];
                }
              }
            }
          }
          if (!best) break;
          substances.push(best[0]); markUsed(best[0]);
          currentCount++;
          sysCoverageCount[tzSys] = currentCount;
          const score = scoresPre[sys] || 0;
          const estimatedRisk = score * Math.pow(1 - best[1], currentCount);
          if (estimatedRisk <= target) break;
        }
      }

      // ── УСИЛЕНИЕ (boost): вещество с максимальной синергией ──
      if (state.boostEnabled) {
        const sortedByRisk = riskSystems
          .filter(sys => {
            if (skipReproductive && sys === 'reproductive') return false;
            if (skipMusculoskeletal && sys === 'musculoskeletal') return false;
            return true;
          })
          .map(sys => ({ sys, risk: scoresPre[sys] || 0 }))
          .sort((a, b) => b.risk - a.risk);

        for (const { sys, risk } of sortedByRisk) {
          if (risk <= target) continue;
          if (boostAdded.length >= 2) break;
          const tzSys = sys === 'neuro' ? 'cns' : sys;
          const currentCount = sysCoverageCount[tzSys] || sysCoverageCount[sys] || 0;
          if (currentCount >= maxPerSys + 1) continue;
          let bestBoost: [string, number, number] | null = null;
          for (const [id, entries] of Object.entries(allDb)) {
            if (isAutoDoctorOnly(id) || isUsed(id)) continue;
            if (tBoosterBlacklist.has(id)) continue;
            if (TZ_AUTO_BLACKLIST.has(id)) continue;
            if (conflictScoreWithPlan(id, substances) > 0) continue;
            const hasSys = entries.some(e => e.organId === tzSys || e.organId === sys);
            if (!hasSys) continue;
            const synScore = synergyScoreWithPlan(id, substances);
            const pBonus = priorityBonus.get(id) || 0;
            if (synScore + pBonus < 4) continue;
            const bestK = Math.max(...entries.filter(e => e.organId === tzSys || e.organId === sys).map(e => e.k));
            if (!bestBoost || (synScore + pBonus) > bestBoost[1] || ((synScore + pBonus) === bestBoost[1] && bestK > bestBoost[2])) {
              bestBoost = [id, synScore + pBonus, bestK];
            }
          }
          if (bestBoost) {
            substances.push(bestBoost[0]); markUsed(bestBoost[0]);
            boostAdded.push(bestBoost[0]); // TAG for UI badge only
            sysCoverageCount[tzSys] = (sysCoverageCount[tzSys] || 0) + 1;
          }
        }
      }
    }

    // ── Level caps для mode-блоков: basic=3, mid=5, max=8, boost=all ──
    const modeCap: Record<string, number> = { basic: 3, mid: 5, max: 8, boost: 99 };
    const modeLimit = modeCap[state.powerLevel] ?? 5;

    // ── 4. Суставы: добавляем prioritized subset, тег в jointSubs ──
    const jointSubs: string[] = [];
    if (state.jointMode) {
      const jointPriority = ['collagen','glucosamine','omega3','curcumin','msm','boswellia','chondroitin_sulfate','hyaluronic_acid','vitamin_c','bpc157','tb500'];
      let added = 0;
      for (const jid of jointPriority) {
        if (added >= modeLimit) break;
        if (!isUsed(jid)) { substances.push(jid); markUsed(jid); jointSubs.push(jid); added++; }
      }
    }

    // ── 5. Репродуктивная система: prioritized subset ──
    if (state.reproMode) {
      const reproPriority = ['hcg','zinc','vitamin_d3','coq10','ashwagandha','saw_palmetto'];
      let added = 0;
      for (const rid of reproPriority) {
        if (added >= modeLimit) break;
        if (!isUsed(rid)) { substances.push(rid); markUsed(rid); added++; }
      }
    }

    // ── 6. Нейропротекция: prioritized subset, тег в neuroSubs ──
    const neuroSubs: string[] = [];
    if (state.neuroMode) {
      const neuroPriority = ['nac','omega3','magnesium','alpha_lipoic','coq10','lions_mane','theanine','tyrosine','vitamin_b6','vitamin_b12','folate','ashwagandha','bromantan','fasoracetam','huperzine','semax','cerebrolysin'];
      let added = 0;
      for (const nid of neuroPriority) {
        if (added >= modeLimit) break;
        if (!isUsed(nid)) { substances.push(nid); markUsed(nid); neuroSubs.push(nid); added++; }
      }
    }

    // Финальный budget после всех автоматических веток. Раньше broad/lab/
    // symptom-рекомендации добавлялись без общего cap и раздували mid-план
    // десятками веществ. Mandatory course profile сохраняется, optional tail
    // обрезается до уровня пользователя.
    const mandatoryIds = new Set<string>(COURSE_FOUNDATION);
      if (state.pharma.aas.length > 0) {
      const hasTestForBudget = state.pharma.aas.some((a: any) => String(a.id || '').toLowerCase().includes('test'));
      ['hcg', 'tadalafil', 'telmisartan', 'nebivolol', 'anastrozole', 'agmatine', 'nac', 'omega3', 'coq10', 'tmg', 'taurine', 'hesperidin', 'pycnogenol', 'citrulline', 'astaxanthin'].forEach(id => mandatoryIds.add(canonId(id)));
      const hasTren = state.pharma.aas.some((a: any) => String(a.id || '').toLowerCase().includes('tren'));
      const hasNand = state.pharma.aas.some((a: any) => ['nandrolone', 'deca', 'npp'].some(x => String(a.id || '').toLowerCase().includes(x)));
      const hasOral = state.pharma.aas.some((a: any) => a.form === 'oral' || /oxandrolone|anavar|stanozolol|winstrol|methandienone|dianabol|oxymetholone|anadrol|turinabol|halotestin|superdrol/i.test(String(a.id || '')));
      if (hasTren) ['astragalus', 'cordyceps', 'magnesium_l_threonate', 'phosphatidylserine', 'vitamin_b12', 'theanine', 'glycine', 'alpha_lipoic', 'curcumin', 'berberine', 'dandelion'].forEach(id => mandatoryIds.add(canonId(id)));
      if (hasNand) mandatoryIds.add(canonId('agmatine'));
      if (hasOral) ['tudca', 'milk_thistle'].forEach(id => mandatoryIds.add(canonId(id)));
      if (hasTren || hasNand || state.pharma.aas.some((a: any) => /bold|equipoise|dhb/i.test(String(a.id || '')))) ['nattokinase', 'serrapeptase', 'bromelain'].forEach(id => mandatoryIds.add(canonId(id)));
      if (hasTestForBudget) mandatoryIds.add(canonId('bergamot'));
    }
    const planLimit = Math.max(AUTO_PLAN_LIMIT[state.powerLevel] ?? AUTO_PLAN_LIMIT.mid, mandatoryIds.size);
    // Сколько кандидатов было ДО обрезки: без этого «28 позиций» выглядели как
    // весь план, а отброшенный хвост исчезал бесследно (E6).
    const candidateIds = new Set(substances.map((id) => canonId(id)));
    const prioritized = substances.filter(id => mandatoryIds.has(canonId(id)));
    const optional = substances.filter(id => !mandatoryIds.has(canonId(id)) && !isAutoDoctorOnly(id));
    const finalSubstances = [...new Set([...prioritized, ...optional])].slice(0, planLimit);
    substances.splice(0, substances.length, ...finalSubstances);

    // ── 6a. Синергетические пары (комплексный выбор) ──
    // Если выбран один из пары — добавить партнёра автоматически
    const SYNERGY_PAIRS: Record<string, string[]> = {
      serrapeptase: ['nattokinase'],
      nattokinase: ['serrapeptase'],
    };
    for (const [id, partners] of Object.entries(SYNERGY_PAIRS)) {
      if (isUsed(id)) {
        for (const partner of partners) {
          if (!isUsed(partner)) {
            substances.push(partner);
            markUsed(partner);
            const pEntries = allDb[partner];
            if (pEntries) {
              for (const e of pEntries) {
                sysCoverageCount[e.organId] = (sysCoverageCount[e.organId] || 0) + 1;
              }
            }
          }
        }
      }
    }

    const finalAfterSynergy = [...new Set([
      ...substances.filter(id => mandatoryIds.has(canonId(id))),
      ...substances.filter(id => !mandatoryIds.has(canonId(id)) && !isAutoDoctorOnly(id)),
    ])].slice(0, planLimit);
    substances.splice(0, substances.length, ...finalAfterSynergy);
    const planTrim = {
      limit: planLimit,
      // Кандидаты до обрезки + добавленные синергией: иначе «показано» могло
      // оказаться больше «кандидатов», и обрезка выглядела бы отрицательной.
      candidates: new Set([...candidateIds, ...finalAfterSynergy.map((id) => canonId(id))]).size,
      shown: finalAfterSynergy.length,
    };

    // ── 7. Финальный расчёт риска С поддержкой (включая ВСЕ вещества) ──
    // Лаб-титрация из моста: множители ступеней (ALT → TUDCA ×2 и т. п.).
    // Без них «×2» оставалось текстом, а доза — базовой.
    const labTitration = unifiedRec?.titrationFactors;
    const rawDoses: Record<string, number> = {};
    const titration = applyTitration(substances, state, rawDoses, labTitration);
    // Дозы плана считаем ДО расписания: все читатели (расписание, UL-контур)
    // должны видеть одну и ту же дозу, иначе карточка плана говорит «200 мг»,
    // а строка приёма — «100 мг» (или «по инструкции»).
    const planDoses: Record<string, number> = {};
    {
      const weight = state.profile?.weight || 80;
      for (const id of substances) {
        if (planDoses[id] !== undefined) continue;
        const dose = resolvePlanDose(id, weight, labTitration);
        if (dose > 0) planDoses[id] = dose;
      }
    }
    const labDeltas = calcLabDeltas(state);
    const schedule = generateSchedule(substances, synergyIds, titration, state, planDoses);

    const depletionWarnings = checkDepletionCascade(substances, titration);
    // UL — по ФАКТИЧЕСКИМ дозам плана, а не только по карте титрации.
    // В титрации есть Mg/Zn/D3/Se/VitC/NAC/…, но нет B6, витамина A, K2,
    // фолата, бора, меди, железа: их превышения раньше не проверялись вовсе,
    // хотя блок плана назывался «UL по фактическим дозам».
    const ulWarnings = checkPlanUpperLimits(substances, planDoses, titration);
    // Нагрузка — по тем же дозам плана, что и UL-проверка (иначе блоки расходятся):
    // B6/A/K2/фолат раньше не попадали в сводку вовсе, а D3 считался в МЕ.
    const dailyLoad = aggregateDailyLoad(substances, planDoses, titration);

    let overallRaw: number;
    let overallAfterSupport: number;
    let finalScores: Record<RiskSystemId, number>;
    let tzResultFinal: TzSpecResult | null = null;
    let peakWeek = 0;
    let riskStatus: 'ok' | 'partial' | 'no_data' = 'no_data';
    let unmodeledDrugs: string[] = [];
    let unmappedSupport: string[] = [];

    // Процедуры (эритроцитаферез/флеботомия) — реальные вмешательства,
    // снижающие hem1 (прямое удаление RBC-массы); включаются в расчёт
    // «с поддержкой» как k-записи (PROCEDURE_DB), не как вещества.
    const procedureIds = (unifiedRec?.procedures || [])
      .filter(p => p.id === 'erythrocytapheresis' || p.id === 'phlebotomy')
      .map(p => p.id);
    const tzInputFinal = buildTzInput(state, [...substances, ...procedureIds]);
    if (tzInputFinal) {
      // Честный расчёт: если ни один препарат не смоделирован — не выдаём
      // «риск 0% / покрытие 100%». Раньше здесь подставлялся `drugName:'none'`,
      // который молча проходил по всем 28 механизмам с нулевым вкладом.
      tzResultFinal = calculateTzSpecRisk(tzInputFinal);
      riskStatus = tzResultFinal.riskStatus;
      unmodeledDrugs = tzResultFinal.unmodeledDrugs;
      unmappedSupport = tzResultFinal.unmappedSupport;
      finalScores = tzToScores(tzResultFinal, oldScores);
      overallRaw = tzResultFinal.overallRaw;
      overallAfterSupport = tzResultFinal.overallAfter;
    } else {
      // Нет данных о препаратах: цифры не выдумываем, показываем «не рассчитано».
      finalScores = { ...oldScores };
      overallRaw = 0;
      overallAfterSupport = 0;
      riskStatus = 'no_data';
    }

    // ── 8. Понедельная динамика риска (timeline) ──
    let timelineData: TimelineWeekData[] | undefined;
    if (tzInputFinal) {
      try {
        const timelineInput: TzSpecInput = {
          ...tzInputFinal,
          supportSubstances: [...substances, ...procedureIds],
        };
        const tlRaw = calculateTzSpecRiskTimeline(timelineInput);
        timelineData = tlRaw.map(t => ({
          week: t.week,
          activeDrugs: t.activeDrugs,
          drugConcentrations: t.drugConcentrations,
          organPercents: t.organPercents,
          organAfterPercents: t.organAfterPercents,
          overallRaw: t.overallRaw,
          overallAfter: t.overallAfter,
        }));

        if (timelineData.length > 0) {
          let peak = timelineData[0];
          for (const t of timelineData) {
            if (t.overallRaw > peak.overallRaw) peak = t;
          }
          peakWeek = peak.week;
          overallRaw = peak.overallRaw;
          overallAfterSupport = peak.overallAfter;
          for (const sys of Object.keys(finalScores)) {
            const tzSys = sys === 'neuro' ? 'cns' : sys;
            const peakVal = peak.organPercents[tzSys];
            if (peakVal !== undefined) finalScores[sys as RiskSystemId] = peakVal;
          }
          // Timeline peak is the authoritative display point. Previously the
          // overall values were replaced with peak values while tzResultFinal
          // still contained the current-week organ percentages, producing
          // inconsistent overall-vs-system cards.
          if (tzResultFinal) {
            // Согласованность P0 (аудит Д10): overall-поля тоже переводим на пик курса —
            // tzSpecResult должен быть внутренне однородным (органы уже пиковые),
            // чтобы карточка риска и её данные показывали один и тот же срез.
            tzResultFinal.overallRaw = peak.overallRaw;
            tzResultFinal.overallAfter = peak.overallAfter;
            for (const organ of tzResultFinal.organs) {
              const peakRaw = peak.organPercents[organ.id];
              const peakAfter = peak.organAfterPercents[organ.id];
              const prevRaw = organ.rawPercent;
              const prevAfter = organ.afterPercent;
              const prevRawScore = organ.rawScore;
              const prevAfterScore = organ.afterScore;
              if (peakRaw !== undefined) {
                organ.rawPercent = Math.max(0, Math.min(100, peakRaw));
                organ.rawScore = organ.maxRaw * organ.rawPercent / 100;
              }
              if (peakAfter !== undefined) {
                organ.afterPercent = Math.max(0, Math.min(100, peakAfter));
                organ.afterScore = organ.maxRaw * organ.afterPercent / 100;
                organ.k_protect = organ.rawPercent > 0
                  ? Math.round((1 - organ.afterPercent / organ.rawPercent) * 100)
                  : 0;
              }
              // Пик курса меняет проценты органа — приводим категорию и механизмы
              // к тому же срезу, иначе карточка и раскрытые механизмы расходятся.
              organ.category = organ.afterPercent < 25 ? 'low'
                : organ.afterPercent < 50 ? 'moderate'
                  : organ.afterPercent < 75 ? 'high' : 'very_high';
              for (const m of organ.mechanisms) {
                if (prevRaw > 0 && peakRaw !== undefined) {
                  m.rawPercent = Math.round((m.rawPercent * organ.rawPercent / prevRaw) * 10) / 10;
                }
                if (prevAfter > 0 && peakAfter !== undefined) {
                  m.afterPercent = Math.round((m.afterPercent * organ.afterPercent / prevAfter) * 10) / 10;
                }
                if (prevRawScore > 0 && peakRaw !== undefined) {
                  m.raw = Math.round((m.raw * organ.rawScore / prevRawScore) * 10) / 10;
                }
                if (prevAfterScore > 0 && peakAfter !== undefined) {
                  m.afterSupport = Math.round((m.afterSupport * organ.afterScore / prevAfterScore) * 10) / 10;
                }
              }
            }
            tzResultFinal.k_protect_overall = tzResultFinal.overallRaw > 0
              ? Math.round(((tzResultFinal.overallRaw - tzResultFinal.overallAfter) / tzResultFinal.overallRaw) * 100)
              : 0;
            tzResultFinal.overallCategory = getCategoryLabel(
              tzResultFinal.overallAfter < 25 ? 'low'
                : tzResultFinal.overallAfter < 50 ? 'moderate'
                  : tzResultFinal.overallAfter < 75 ? 'high' : 'very_high'
            );
          }
        }
      } catch {}
    }

    // ── 9. Риск выбранной недели ──
    const cw = state.courseWeek ?? 1;
    let selectedWeekRaw: number | undefined;
    let selectedWeekAfter: number | undefined;
    if (timelineData && timelineData.length > 0) {
      const sw = timelineData.find(t => t.week === cw);
      if (sw) {
        selectedWeekRaw = sw.overallRaw;
        selectedWeekAfter = sw.overallAfter;
      }
    }

    // ── 10. Synergy recommendations (what-if карточка) ──
    // Строим coverage из ВСЕХ веществ (включая joint/neuro)
    const planSystemCoverage = new Set<string>();
    for (const subId of substances) {
      const entries = allDb[subId];
      if (entries) for (const e of entries) planSystemCoverage.add(e.organId === 'cns' ? 'neuro' : e.organId);
    }
    const _phase = state.pharma?.phase || 'course';
    const _skipRepro = _phase === 'course' || _phase === 'bridge';
    const _skipMusculo = !state.jointMode;
    const _skipNeuro = !state.neuroMode;
    const _range = levelTargets[state.powerLevel] ?? [40, 50];
    const _targetMax = Math.max(5, _range[1] - (state.boostEnabled ? 5 : 0));
    const activeSystemsList = riskSystems.filter(sys => {
      if (_skipRepro && sys === 'reproductive') return false;
      if (_skipMusculo && sys === 'musculoskeletal') return false;
      if (_skipNeuro && sys === 'neuro') return false;
      return (scoresPre[sys] || 0) > _targetMax;
    });
    // generateSynergyRecommendations уже фильтрует used substances внутри
    const synergyRecs = generateSynergyRecommendations(substances.slice(), activeSystemsList, allDb, planSystemCoverage);

    // ── DDI (Drug-Drug Interactions) из drug-interactions.ts ──
    // Препараты профиля — в том же DDI-контуре: class-правила должны видеть
    // варфарин/SSRI/НПВС пользователя, а не только вещества плана.
    const rawDdiAlerts = checkInteractions([...substances, ...profileMedicationIds()]);
    // Одна пара — одна строка: правила `x5htp` и `5htp` описывают одно вещество,
    // и при SSRI в профиле давали два одинаковых ⛔. Ключ — severity + причина.
    const seenDdi = new Set<string>();
    const ddiAlerts = rawDdiAlerts.filter((i) => {
      const key = `${i.severity}|${i.reason}`;
      if (seenDdi.has(key)) return false;
      seenDdi.add(key);
      return true;
    });
    const ddiAlertStrings = ddiAlerts.map(i =>
      i.severity === 'block'
        ? `⛔ DDI: ${i.a} + ${i.b}: ${i.reason} — ${i.action}`
        : `⚠ DDI: ${i.a} + ${i.b}: ${i.reason} — ${i.action}`
    );

    // ── Замечания безопасности по конкретным веществам плана ──
    // `block` из `drug-interactions` раньше оставался только строкой в общем
    // списке: карточка вещества о нём не знала. Здесь тот же блок попадает в
    // `safetyFlags` — карточка показывает «⛔ несовместимо», состав плана не
    // меняется (снять препарат может пользователь/врач).
    const safetyFlags: Record<string, string[]> = blockFlagsForPlan(ddiAlerts, substances);
    // ── Второй реестр (`INTERACTIONS_DB`, 265 записей): пары, которых нет в
    // `drug-interactions`. Оба конца — в плане, иначе это не конфликт стека.
    // Класс-псевдонимы не разворачиваем (см. `support-pairs.ts`).
    // Пары, уже названные `drug-interactions`, не дублируем вторым реестром.
    const ddiPairKeys = new Set(ddiAlerts.map(i =>
      [canonId(i.a.replace(/^@/, '')), canonId(i.b.replace(/^@/, ''))].sort().join('|')));
    const supportPairs = findSupportDbPairs(substances)
      .filter(p => !ddiPairKeys.has([p.aId, p.bId].sort().join('|')));
    const supportPairAlerts = supportPairs
      .filter(p => p.type === 'conflict' || p.type === 'caution')
      .map(p => `${pairMark(p)} Стек: ${p.a} + ${p.b} — ${p.description}`);
    for (const p of supportPairs) {
      if (p.type === 'synergy') continue;
      const msg = `${pairMark(p)} ${p.a} + ${p.b}: ${p.description}`;
      for (const id of [p.aId, p.bId]) (safetyFlags[id] ||= []).push(msg);
    }

    // ── Маппинг state.contraindications → healthConditions для checkContraindications ──
    // state.contraindications (hasCVD, hasDiabetes, ...) → condition IDs (ihd, diabetes, ...)
    // которые проверяются в substance-contraindications.ts absoluteConditions/relativeConditions
    const healthConditionsMapped: string[] = [...(state.healthConditions || [])];
    const ci = state.contraindications;
    if (ci.hasCVD || state.cardio.previousCVD) { healthConditionsMapped.push('ihd'); healthConditionsMapped.push('recent_mi'); }
    if (ci.hasDiabetes || state.urinary.diabetes) healthConditionsMapped.push('diabetes');
    if (ci.hasThrombophilia) healthConditionsMapped.push('thrombophilia');
    if (ci.hasGI) healthConditionsMapped.push('peptic_ulcer');
    if (ci.hasProstateIssues) healthConditionsMapped.push('bph');
    if (ci.hasEpilepsy) healthConditionsMapped.push('epilepsy');
    if (ci.hasMentalIllness) healthConditionsMapped.push('bipolar');
    if (ci.hasLiverDisease) healthConditionsMapped.push('severe_hepatic');
    if (ci.hasKidneyDisease) { healthConditionsMapped.push('ckd_stage4_5'); healthConditionsMapped.push('ckd_stage3'); }
    if (state.cardio.hctElevation === 'severe') healthConditionsMapped.push('severe_polycythemia');
    if (state.cardio.bpStage === 'hypertension2') healthConditionsMapped.push('severe_hypertension');
    if (state.cardio.bpStage === 'hypertension1') healthConditionsMapped.push('hypertension');
    if (state.cardio.previousCVD) healthConditionsMapped.push('recent_cabg');
    // Демография
    if ((state.profile.age || 30) > 65) healthConditionsMapped.push('elderly');
    if ((state.profile.age || 30) > 50) healthConditionsMapped.push('age_over_50');
    // СКФ из бланка/расчёта — категория ХБП, а не анкета: человек может не отметить
    // болезнь почек, но СКФ 28 обязана включить противопоказания почек.
    // Границы категорий — определение KDIGO (G3 30–59, G4 15–29 мл/мин/1.73 м²),
    // а не новый порог лечения; явная СКФ бланка главнее расчёта.
    {
      const labValues = labValuesForEngine(
        currentLabSlice(state.labs),
        state.profile?.sex === 'female' ? 'female' : 'male',
        state.profile?.age,
      );
      const egfr = labValues['EGFR'];
      for (const stage of ckdStagesFromEgfr(egfr)) {
        if (!healthConditionsMapped.includes(stage)) healthConditionsMapped.push(stage);
      }
    }

    const contraAlerts = checkContraindications(substances, healthConditionsMapped);
    const contraFlags = contraindicationFlagsForPlan(contraAlerts, substances);
    for (const [id, list] of Object.entries(contraFlags)) (safetyFlags[id] ||= []).push(...list);

    const result: CalculatorResult = {
      risk: { systems: [], overallRaw, overallAfterSupport, timestamp: new Date().toISOString() },
      schedule, selectedSubstances: substances,
      procedures: procedureIds.length > 0 ? procedureIds : undefined,
      jointSubs: jointSubs.length > 0 ? jointSubs : undefined,
      neuroSubs: neuroSubs.length > 0 ? neuroSubs : undefined,
      synergyIdsUsed: synergyIds,
      titrationApplied: titration,
      labDeltas, overallRiskBefore: overallRaw, overallRiskAfter: overallAfterSupport,
      contraindicationAlerts: [
        ...getContraindicationAlerts(state),
        ...contraAlerts.map(a => a.severity === 'absolute'
          ? `⛔ ${a.substanceId}: ${a.message} — ${a.action}`
          : `⚠ ${a.substanceId}: ${a.message} — ${a.action}`),
        ...ddiAlertStrings,
        ...supportPairAlerts,
      ],
      negativeBlocks: blacklist,
      comparisonBeforeAfter: (Object.keys(SYS_META) as RiskSystemId[]).map(id => {
        const before = finalScores[id] || 0;
        if (!tzResultFinal) return { system: id, before, after: before };
        const organ = tzResultFinal.organs.find(o => o.id === (id === 'neuro' ? 'cns' : id));
        // Для систем вне TZ-органов (endocrine, musculoskeletal) не показываем 0%
        // как «полную защиту»: та же оценка, что в toSystemRisksFromTz.
        const after = organ
          ? organ.afterPercent
          : Math.max(0, before - Math.round(before * Math.min(0.7, 0.3 + synergyIds.length * 0.02)));
        return { system: id, before, after };
      }),
      timeline: timelineData,
      peakWeek,
      selectedWeekRaw,
      selectedWeekAfter,
      synergyRecommendations: synergyRecs.length > 0 ? synergyRecs : undefined,
      boostAdded: boostAdded.length > 0 ? boostAdded : undefined,
      timestamp: new Date().toISOString(),
      depletionWarnings: depletionWarnings.length > 0 ? depletionWarnings : undefined,
      ulWarnings: ulWarnings.length > 0 ? ulWarnings : undefined,
      // Лаб-титрация — тем же картам, что у доз: карточка плана и расписание
      // обязаны видеть один множитель (support-plan/index.ts передаёт его в buildSubstances).
      titrationFactors: labTitration,
      safetyFlags: Object.keys(safetyFlags).length > 0 ? safetyFlags : undefined,
      planTrim,
      dailyLoad: Object.keys(dailyLoad).length > 0 ? dailyLoad : undefined,
      phaseAssignedDrugs: phaseAssignedDrugs.length > 0
        ? phaseAssignedDrugs.map((p) => {
            try {
              const meta = getSupportMedicalMeta(p.id);
              return { ...p, rx: meta.rx, prescriptionOnly: meta.rx };
            } catch {
              return p;
            }
          })
        : undefined,
      protocolWarnings: protocolWarnings.length > 0 ? protocolWarnings : undefined,
      tzSpecResult: tzResultFinal,
      riskStatus,
      unmodeledDrugs: unmodeledDrugs.length > 0 ? unmodeledDrugs : undefined,
      unmappedSupport: unmappedSupport.length > 0 ? unmappedSupport : undefined,
      derivedSupport: tzResultFinal?.derivedSupport?.length ? tzResultFinal.derivedSupport : undefined,
      mechanismCoverage: tzResultFinal ? mechanismCoverageOf(tzResultFinal) : undefined,
    };
    result.risk.systems = tzResultFinal
      ? toSystemRisksFromTz(tzResultFinal, finalScores, synergyIds.length)
      : toSystemRisks(finalScores, result);
    return result;
  } catch (err: any) {
    console.error('calculateSupportTZ error:', err);
    // Честность: при сбое движка не показываем выдуманные 50% → 35% —
    // риск не рассчитан (riskStatus='no_data'), причина в contraindicationAlerts/error.
    const fallback: CalculatorResult = {
      risk: { systems: [], overallRaw: 0, overallAfterSupport: 0, timestamp: new Date().toISOString() },
      schedule: [], selectedSubstances: [],
      synergyIdsUsed: [], titrationApplied: {}, labDeltas: [],
      overallRiskBefore: 0, overallRiskAfter: 0,
      riskStatus: 'no_data',
      contraindicationAlerts: [`Ошибка движка: ${err?.message || 'Неизвестная'}`],
      negativeBlocks: [],
      comparisonBeforeAfter: [],
      timestamp: new Date().toISOString(),
    };
    return fallback;
  }
}

/**
 * Нормализация одного значения микронутриента из дневника: строку с запятой
 * («12,5») приводит к числу, отсутствующее/нечисловое — к `null`. Локальная
 * копия логики `aggregateDiaryMicros` из UI-хранилища: движок не импортирует
 * UI-модули (иначе тесты движка тянут React-экран дневника).
 */
function diaryMicroValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const numeric = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.'));
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Препараты пользователя из профиля (`he_profile_v2` → `nutrition.currentMedications`).
 * Движок не импортирует UI-модуль профиля (он тянет React), поэтому читает тот же
 * ключ хранилища, что `profile-manager` (`STORAGE_KEY`), и берёт только id/имя.
 * Без них DDI-контур слеп к класс-правилам: `@anticoagulant`, `@ssri`, `@nsaid`.
 */
/** Иконка по строгости: ⛔ только conflict HIGH, остальное — ⚠. */
function pairMark(p: { type: string; severity: string }): string {
  return p.type === 'conflict' && p.severity === 'HIGH' ? '⛔' : '⚠';
}

function profileMedicationIds(): string[] {
  try {
    const raw = localStorage.getItem('he_profile_v2');
    if (!raw) return [];
    const profile = JSON.parse(raw);
    const meds = profile?.nutrition?.currentMedications;
    if (!Array.isArray(meds)) return [];
    return meds
      .map((m: any) => (typeof m === 'string' ? m : m?.id || m?.name || ''))
      .map((s: string) => String(s).trim())
      .filter(Boolean)
      // Русские названия («Варфарин») реестр знает через ALIAS_MAP: без этого
      // `checkInteractions` сравнивал их с латинскими id и молчал.
      .map((s: string) => resolveInteractionId(s));
  } catch {
    return [];
  }
}

/** Микронутриенты дневника, которые считаем для покрытия рационом. */
const DIET_COVERAGE_MICRO_KEYS = ['potassium_mg', 'magnesium_mg', 'calcium_mg', 'iron_mg', 'vitamin_d_mcg'] as const;

/**
 * Агрегат питания из дневника за сегодня (`nutrition_diary_v2`) — единственный
 * существующий источник фактического рациона. Возвращает `undefined`, если
 * записей за сегодня нет. Дневник гарантированно хранит ккал/БЖУ/клетчатку/воду;
 * микронутриенты попадают в `micros` только если значение есть у КАЖДОЙ записи
 * за сегодня (иначе ключа нет — вызывающий оставит `undefined`, а не ноль).
 * EPA+DHA дневник не хранит вовсе.
 *
 * Используется и `hydrateState` (профиль), и фильтром «рацион покрывает
 * вещество» (опция `dietCoverage`), чтобы не заводить второй источник данных.
 */
export function nutritionDiaryTotalsToday(): {
  calories: number; proteinG: number; fatG: number; carbsG: number; fiberG: number; waterL: number;
  micros: Record<string, number>;
} | undefined {
  try {
    const raw = localStorage.getItem('nutrition_diary_v2');
    if (!raw) return undefined;
    const diary = JSON.parse(raw);
    const today = localIsoDate();
    const todayEntries = Object.values(diary?.[today]?.meals || {}).flatMap((items: any) => Array.isArray(items) ? items : []);
    if (todayEntries.length === 0) return undefined;
    // «Всё или неизвестно»: ключ попадает в micros только если он есть у КАЖДОЙ
    // записи за сегодня — иначе вызывающий получит undefined → `unknown`, а не
    // ложный ноль. Округление до 1 знака.
    const micros: Record<string, number> = {};
    for (const key of DIET_COVERAGE_MICRO_KEYS) {
      let sum = 0;
      let complete = true;
      for (const entry of todayEntries) {
        const value = diaryMicroValue((entry as any)?.micros?.[key]);
        if (value === null) { complete = false; break; }
        sum += value;
      }
      if (complete) micros[key] = Math.round(sum * 10) / 10;
    }
    const totals = todayEntries.reduce((acc: any, e: any) => ({
      calories: (acc.calories || 0) + (e.kcal || 0),
      proteinG: (acc.proteinG || 0) + (e.p || 0),
      fatG: (acc.fatG || 0) + (e.f || 0),
      carbsG: (acc.carbsG || 0) + (e.c || 0),
      // Дневник хранит клетчатку в каноне `micros.fiber_g` (так пишут все пути
      // добавления), верхнеуровневый `fiber` — у старых записей и позиций плана.
      fiberG: (acc.fiberG || 0) + (Number(e.fiber ?? e.micros?.fiber_g ?? e.micros?.Fiber) || 0),
      waterL: (acc.waterL || 0) + (e.water || 0),
    }), {});
    return {
      calories: Math.round(totals.calories || 0),
      proteinG: Math.round(totals.proteinG || 0),
      fatG: Math.round(totals.fatG || 0),
      carbsG: Math.round(totals.carbsG || 0),
      fiberG: Math.round(totals.fiberG || 0),
      waterL: Math.round((totals.waterL || 0) * 10) / 10,
      micros,
    };
  } catch {
    return undefined;
  }
}

function finiteNumber(v: unknown): number | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v === 'string' && v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

const CANONICAL_NUTRITION_KEYS = ['proteinPerKg', 'fiberG', 'omega3G', 'sodiumG', 'potassiumG', 'waterL', 'calories'] as const;
const NUTRITION_CANON_ONLY_KEYS = ['proteinPerKg', 'omega3G', 'sodiumG', 'potassiumG'] as const;

/** Легаси-поле питания → каноническое значение (для старых сохранений). */
function legacyNutritionValue(n: any, key: typeof CANONICAL_NUTRITION_KEYS[number], weight?: number): number | undefined {
  if (!n || typeof n !== 'object') return undefined;
  const direct = finiteNumber(n[key]);
  if (direct !== undefined) return direct;
  if (key === 'proteinPerKg') {
    const perKg = finiteNumber(n.proteinGPerKg);
    if (perKg !== undefined) return perKg;
    const grams = finiteNumber(n.proteinG);
    return grams !== undefined && weight && weight > 0 ? grams / weight : undefined;
  }
  if (key === 'omega3G') return n.omega3 === false ? 0.5 : n.omega3 === true ? 1.5 : undefined;
  if (key === 'sodiumG') {
    const mg = finiteNumber(n.sodiumMg);
    return mg !== undefined && mg > 0 ? mg / 1000 : undefined;
  }
  if (key === 'potassiumG') {
    const mg = finiteNumber(n.potassiumMg);
    return mg !== undefined && mg > 0 ? mg / 1000 : undefined;
  }
  return undefined;
}

/**
 * Генотипы профиля/сохранения → канон калькулятора и TZ.
 * Сырые генотипы (`MTHFR:'TT'`, `COMT:'Met/Met'`, `AGTR1:'CC'`, `NOS3:'TT'`,
 * `ESR1:'PvuII+'`) раньше копировались как есть, а `geneticBoost` TZ ждёт
 * `mthfr:'c677t'`/`comt:'slow'`/`agtr1:'high'`/`nos3:'low'`/`esr1:'high'`.
 * Верхнюю ступень берём из `profileGeneticsToTz` (единый канон с «Рисками»/
 * «Анализами»); гетерозиготы/норма не завышаются до верхней ступени.
 */
function mapProfileGenetics(src: any, saved?: any): any {
  const s = src && typeof src === 'object' ? src : {};
  const prev = saved && typeof saved === 'object' ? saved : {};
  const tz = profileGeneticsToTz({ health: { genetics: s } }) || {};
  const rawMthfr = s.MTHFR ?? s.mthfr;
  const rawCyp = s.CYP19A1 ?? s.cyp19a1;
  const rawSrd = s.SRD5A2 ?? s.srd5a2;
  const rawAr = s.AR ?? s.ar ?? s.arSensitivity;
  const prevMthfr = prev.MTHFR ?? prev.mthfr;
  const prevCyp = prev.CYP19A1 ?? prev.cyp19a1;
  const prevSrd = prev.SRD5A2 ?? prev.srd5a2;
  const prevAr = prev.AR ?? prev.ar ?? prev.arSensitivity;

  const mapMthfr = (raw: unknown): 'c677t' | 'normal' | 'unknown' => {
    if (typeof raw !== 'string' || !raw) return 'unknown';
    if (raw === 'TT' || raw === 'c677t') return 'c677t';
    if (raw === 'CC' || raw === 'CT' || raw === 'normal') return 'normal';
    return 'unknown';
  };
  const mapCyp = (raw: unknown): 'high' | 'normal' | 'unknown' => {
    if (typeof raw !== 'string' || !raw) return 'unknown';
    if (raw === 'high') return 'high';
    if (raw === 'normal' || raw === 'low') return 'normal';
    return 'unknown';
  };
  const mapSrd = (raw: unknown): 'hypersensitive' | 'normal' | 'unknown' => {
    if (typeof raw !== 'string' || !raw) return 'unknown';
    if (raw === 'hypersensitive') return 'hypersensitive';
    if (raw === 'normal') return 'normal';
    return 'unknown';
  };
  const mapAr = (raw: unknown): 'high' | 'normal' | 'low' | 'unknown' => {
    if (typeof raw !== 'string' || !raw) return 'unknown';
    if (raw === 'high' || raw === 'normal' || raw === 'low') return raw;
    return 'unknown';
  };

  const out: any = {
    cyp19a1: mapCyp(rawCyp ?? (prevCyp !== 'unknown' ? prevCyp : undefined)),
    srd5a2: mapSrd(rawSrd ?? (prevSrd !== 'unknown' ? prevSrd : undefined)),
    arSensitivity: mapAr(rawAr ?? (prevAr !== 'unknown' ? prevAr : undefined)),
    mthfr: mapMthfr(rawMthfr ?? (prevMthfr !== 'unknown' ? prevMthfr : undefined)),
    // HFE (гемохроматоз) — из профиля health.genetics (свободная карта маркеров)
    hfe: (typeof (s.HFE ?? s.hfe) === 'string' && (s.HFE ?? s.hfe)) || (typeof (prev.hfe) === 'string' && prev.hfe) || 'unknown',
  };
  if (tz.cyp19a1 === 'high') out.cyp19a1 = 'high';
  if (tz.srd5a2 === 'hypersensitive') out.srd5a2 = 'hypersensitive';
  if (tz.mthfr === 'c677t') out.mthfr = 'c677t';
  if (tz.ar === 'high') out.arSensitivity = 'high';
  if (tz.comt) out.comt = tz.comt;
  if (tz.agtr1) out.agtr1 = tz.agtr1;
  if (tz.nos3) out.nos3 = tz.nos3;
  if (tz.esr1) out.esr1 = tz.esr1;
  return out;
}

const LAB_SLICE_KEYS = ['preCourse', 'midCourse', 'postPCT', 'fullPanel'] as const;

/** Есть ли в срезе анализов хотя бы одно непустое значение. */
function labSliceHasValues(slice: any): boolean {
  if (!slice || typeof slice !== 'object') return false;
  for (const [key, panel] of Object.entries(slice)) {
    if (key === 'date' || key === 'units' || !panel || typeof panel !== 'object') continue;
    for (const v of Object.values(panel as Record<string, unknown>)) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      return true;
    }
  }
  return false;
}

function labsHaveValues(labs: any): boolean {
  if (!labs || typeof labs !== 'object') return false;
  return LAB_SLICE_KEYS.some((k) => labSliceHasValues(labs[k]));
}

/**
 * Сохранённые значения калькулятора главнее (это явные правки пользователя),
 * но пустые панели/маркеры дополняем сводкой профиля (канонические единицы уже
 * применены адаптером). Маркер, уже присутствующий в сохранённом бланке под
 * другим написанием (`Total T` vs `TT`), не дублируем.
 */
function mergeMissingProfileLabs(
  savedLabs: any,
  profileFullPanel: any,
  sex: 'male' | 'female',
  age?: number,
): any {
  const savedSlices = LAB_SLICE_KEYS.map((k) => savedLabs?.[k]).filter((sl) => labSliceHasValues(sl));
  if (savedSlices.length === 0) return savedLabs;
  const savedKeys = new Set<string>();
  const savedRawKeys = new Set<string>();
  for (const sl of savedSlices) {
    for (const k of Object.keys(labValuesForEngine(sl, sex, age))) savedKeys.add(k);
    for (const [pk, panel] of Object.entries(sl as Record<string, any>)) {
      if (pk === 'date' || pk === 'units' || !panel || typeof panel !== 'object') continue;
      for (const m of Object.keys(panel)) savedRawKeys.add(m.toUpperCase());
    }
  }
  const targetKey: (typeof LAB_SLICE_KEYS)[number] =
    labSliceHasValues(savedLabs?.fullPanel) ? 'fullPanel'
      : labSliceHasValues(savedLabs?.midCourse) ? 'midCourse'
        : labSliceHasValues(savedLabs?.preCourse) ? 'preCourse'
          : 'postPCT';
  const target = { ...(savedLabs?.[targetKey] || {}) } as Record<string, any>;
  const source = (profileFullPanel?.panelBiochem || {}) as Record<string, string>;
  const sourceUnits = (profileFullPanel?.units?.panelBiochem || {}) as Record<string, string>;
  const biochem = target.panelBiochem && typeof target.panelBiochem === 'object'
    ? { ...target.panelBiochem } as Record<string, string>
    : {} as Record<string, string>;
  let changed = false;
  for (const [code, value] of Object.entries(source)) {
    if (value === null || value === undefined || value === '') continue;
    if (savedRawKeys.has(code.toUpperCase())) continue;
    const probe: any = { panelBiochem: { [code]: String(value) } };
    if (sourceUnits[code]) probe.units = { panelBiochem: { [code]: sourceUnits[code] } };
    const probeKeys = Object.keys(labValuesForEngine(probe, sex, age));
    if (probeKeys.some((k) => savedKeys.has(k))) continue;
    biochem[code] = String(value);
    changed = true;
    if (sourceUnits[code]) {
      const units = { ...(target.units || {}) };
      units.panelBiochem = { ...(units.panelBiochem || {}), [code]: sourceUnits[code] };
      target.units = units;
    }
  }
  if (changed) target.panelBiochem = biochem;
  return changed ? { ...savedLabs, [targetKey]: target } : savedLabs;
}

export function hydrateState(): Partial<CalculatorState> {
  const result: Partial<CalculatorState> = {};
  try {
    const saved = localStorage.getItem('he_autocalc_state');
    if (saved) {
      const s = JSON.parse(saved);
      if (s.neuro) result.neuro = s.neuro;
      if (s.psych) result.psych = s.psych;
      if (s.genetics) result.genetics = s.genetics;
      if (s.hepatobiliary) result.hepatobiliary = s.hepatobiliary;
      if (s.cardio) result.cardio = s.cardio;
      if (s.urinary) result.urinary = s.urinary;
      if (s.goals) result.goals = s.goals;
      if (s.nutrition) result.nutrition = s.nutrition;
      if (s.contraindications) result.contraindications = s.contraindications;
      if (s.oda) result.oda = s.oda;
      if (s.dental) result.dental = s.dental;
      if (s.gi) result.gi = s.gi;
      if (s.toxicLoad) result.toxicLoad = s.toxicLoad;
      if (s.epicrisis) result.epicrisis = s.epicrisis;
      if (s.injection) result.injection = s.injection;
      if (s.journal) result.journal = s.journal;
      // Автосейв калькулятора пишет объект `labs` с пустыми панелями — такой
      // «сохранённый» бланк не должен перекрывать сводку профиля (`settings.labs.summary`).
      // Пустые срезы обнуляем, иначе `currentLabSlice` выбирает пустой fullPanel.
      if (s.labs && labsHaveValues(s.labs)) {
        const cleaned: any = { preCourse: null, midCourse: null, postPCT: null, fullPanel: null };
        for (const k of LAB_SLICE_KEYS) {
          if (labSliceHasValues(s.labs[k])) cleaned[k] = s.labs[k];
        }
        result.labs = cleaned;
      }
      // Опции подбора (opt-in): без восстановления опции умирали при каждом перемонте
      if (s.options) result.options = s.options;
    }
  } catch {}
  try {
    const raw = localStorage.getItem('he_profile_v2');
    if (raw) {
      const p = JSON.parse(raw);
      const s = p.settings || {};
      // ── ЭТАП 2: nested чтение из UnifiedSettings (исправление flat-ключей) ──
      // Profile: personal + lifestyle
      const personal = s.personal || {};
      const lifestyle = s.lifestyle || {};
      const training = s.training || {};
      const health = s.health || {};
      const pharma = s.pharma || {};
      result.profile = {
        weight: personal.weight || s.weight || 80,
        age: personal.age || s.age || 30,
        sex: (personal.sex || s.sex || 'male') as 'male' | 'female',
        height: personal.height ?? s.height,
        bodyfat: personal.bodyFat ?? s.bodyFat ?? personal.bodyfat,
        // Тренировки живут в settings.training.* (UnifiedSettings), а не в personal.
        // Раньше читалось personal.workoutsPerWeek — поля нет → всегда 3/60.
        workoutsPerWeek: training.daysPerWeek ?? s.daysPerWeek ?? personal.workoutsPerWeek ?? s.workoutsPerWeek ?? 3,
        avgWorkoutMinutes: training.minutesPerSession ?? s.minutesPerSession ?? personal.avgWorkoutMinutes ?? s.avgWorkoutMinutes ?? 60,
        sleepHours: lifestyle.sleepHours ?? s.sleepHours ?? 7,
        stressLevel: lifestyle.stressLevel ?? s.stressLevel ?? 4,
        smoker: lifestyle.smoke ?? s.smoker ?? false,
        alcohol: lifestyle.alcohol || s.alcohol || 'rare',
        caffeineMg: lifestyle.caffeineMg ?? s.caffeineMg ?? 100,
      };
      // ── Neuro: из health.* с нормализацией шкалы 1-5 → 0-10 ──
      if (!result.neuro) {
        result.neuro = {
          dopamineScore: health.dopamineScore ?? 3,
          serotoninScore: health.serotoninScore ?? 3,
          gabaBalance: health.gabaBalance || 'balance',
          memoryIssues: health.memoryIssues ?? false,
          focusIssues: health.focusIssues ?? false,
          slowThinking: health.slowThinking ?? false,
          coordinationIssues: health.coordinationIssues ?? false,
          // aggressionScore в профиле 1-5, в калькуляторе 0-10 → ×2
          aggressionScore: (health.aggressionScore ?? 3) * 2,
          headaches: health.headaches ?? false,
          weatherDependent: health.weatherDependent ?? false,
          sleepQuality: health.sleepQuality || lifestyle.sleepQuality || 'good',
        } as any;
      }
      // ── ODA: из health.* с конвертацией jointPainSeverity ──
      if (!result.oda) {
        const jps = health.jointPainSeverity;
        result.oda = {
          jointPain: jps ?? (health.jointPain ? 'moderate' : 'none'),
          ligamentIssues: health.ligamentIssues ?? false,
          backPain: health.backPain ?? false,
          injuries: Array.isArray(health.injuries) ? health.injuries.map((i: any) => typeof i === 'string' ? i : (i?.description || i?.name || '')).filter(Boolean) : [],
        } as any;
      }
      // ── Cardio: из health.* (проход 204) ──
      // Карточка «Здоровье» — единственное место, где человек отвечает про АД, пульс
      // и липиды: своей карточки АД у калькулятора нет. Раньше отсюда читались только
      // нейро, ОДА, фарма и противопоказания, поэтому `state.cardio` оставался
      // дефолтом («норма, 70»), и ответ «прегипертония» не влиял ни на риск, ни на
      // домены. Ключи, которых в карточке нет, не подставляются. Бланк главнее:
      // числа из анализов перезаписывают слова ниже (блок разбора лаборатории).
      const cardioCard = cardioStateFromCard(health as Record<string, unknown>);
      if (Object.keys(cardioCard).length > 0) {
        result.cardio = { ...CARDIO_EMPTY, ...(result.cardio as any || {}), ...cardioCard } as any;
      }
      // ── Pharma: из pharma.* с маппингом ──
      if (!result.pharma) {
        // fertility → 'fertility' (было: 'base' — фертильность получала TRT-протокол
        // вместо фазового протокола фертильности движка)
        const phaseMap: Record<string, string> = { baseline: 'base', course: 'course', bridge: 'bridge', pct: 'pct', post_pct: 'pct', fertility: 'fertility' };
        // Маппинг currentSubstances → aas с поддержкой разных имён полей (doseMgWeek/weeklyDose/doseMg)
        const csAas = Array.isArray(pharma.currentSubstances) ? pharma.currentSubstances.map((s: any) => ({
          id: s.id || s.substanceId || '',
          doseMgWeek: s.doseMgWeek || s.weeklyDose || s.doseMg || 0,
          weeks: s.weeks || (s.endWeek && s.startWeek != null ? Math.max(1, s.endWeek - s.startWeek) : 0),
          form: s.form || (s.route === 'oral' ? 'oral' : 'inject'),
        })) : [];
        // Вывод PED-флагов и доз из currentSubstances (зеркало course_log)
        const csIds = new Set((pharma.currentSubstances || []).map((s: any) => s.id));
        const csHasAI = ['anastrozole','anastro','letrozole','exemestane'].some(id => csIds.has(id));
        const csHasSERM = ['tamoxifen','clomiphene','enclomiphene'].some(id => csIds.has(id));
        const csHasCaber = csIds.has('caberg') || csIds.has('cabergoline');
        const csHasGH = csIds.has('somatropin') || csIds.has('hgh') || csIds.has('gh');
        const csHasIGF = csIds.has('igf1_lr3') || csIds.has('igf1_des');
        const csHasInsulin = ['ins_short','ins_long','ins_aspart','ins_detemir'].some(id => csIds.has(id));
        const csHasSARMs = ['ostarine','lgd','rad140','s23','andarine'].some(id => csIds.has(id));
        const csHasMGF = csIds.has('mgf');
        let csGhIU = 0, csInsulinIU = 0, csIgfMcg = 0, csClenMcg = 0, csT3Mcg = 0;
        for (const s of (pharma.currentSubstances || [])) {
          const dose = Number((s as any).doseMg || (s as any).doseValue || 0);
          const id = (s as any).id;
          if (id === 'somatropin' || id === 'hgh' || id === 'gh') csGhIU += dose;
          if (['ins_short','ins_long','ins_aspart','ins_detemir'].includes(id)) csInsulinIU += dose;
          if (id === 'igf1_lr3' || id === 'igf1_des') csIgfMcg += dose;
          if (id === 'clenbuterol' || id === 'clen') csClenMcg += dose;
          if (id === 't3' || id === 'liothyronine') csT3Mcg += dose;
        }
        result.pharma = {
          phase: (phaseMap[pharma.phase] || pharma.phase || 'course') as any,
          aas: csAas,
          hasGH: pharma.hasGH ?? csHasGH ?? false,
          hasIGF: pharma.hasIGF ?? csHasIGF ?? false,
          hasInsulin: pharma.hasInsulin ?? csHasInsulin ?? false,
          hasHCG: pharma.hcgEnabled ?? false,
          hasAI: pharma.aiEnabled ?? csHasAI ?? false,
          hasCaber: pharma.hasCaber ?? csHasCaber ?? false,
          hasSERM: pharma.hasSERM ?? csHasSERM ?? false,
          hasSARMs: pharma.hasSARMs ?? csHasSARMs ?? false,
          hasMGF: pharma.hasMGF ?? csHasMGF ?? false,
          hasGLP1: pharma.hasGLP1 ?? false,
          ghIU: pharma.ghIU ?? csGhIU ?? 0,
          insulinIU: pharma.insulinIU ?? csInsulinIU ?? 0,
          igfMcg: pharma.igfMcg ?? csIgfMcg ?? 0,
          clenMcg: pharma.clenMcg ?? csClenMcg ?? 0,
          t3Mcg: pharma.t3Mcg ?? csT3Mcg ?? 0,
        } as any;
      }
      // ── Symptoms: из symptoms.recent → string[] ──
      if (!result.symptoms) {
        const sym = s.symptoms || {};
        const recent = sym.recent || {};
        const activeSymptoms = Object.entries(recent)
          .filter(([_, v]: [string, any]) => v && typeof v === 'object' && v.score > 0)
          .map(([k]) => k);
        if (activeSymptoms.length > 0) {
          result.symptoms = activeSymptoms;
          (result as any).symptomsList = activeSymptoms;
        }
      }
      // ── Health conditions: из health.chronicConditions ──
      if (!(result as any).healthConditions) {
        (result as any).healthConditions = Array.isArray(health.chronicConditions) ? health.chronicConditions : [];
      }
      // ── Genetics ──
      // Генетика хранится в settings.health.genetics (FLAT_TO_NESTED: genetics →
      // health.genetics). Сырые генотипы приводим к канону TZ (`profileGeneticsToTz`),
      // а не копируем строками: иначе MTHFR 'TT' не срабатывал как 'c677t'.
      // Сохранённый дефолт калькулятора не должен глушить генетику профиля.
      const geneticsSrc = health.genetics || s.genetics;
      if (geneticsSrc && typeof geneticsSrc === 'object') {
        result.genetics = mapProfileGenetics(geneticsSrc, result.genetics);
      }
      // ── Nutrition: канон UnifiedSettings (settings.nutrition/lifestyle) ──
      // Автосейв калькулятора хранит легаси-поля (proteinGPerKg, omega3:boolean,
      // sodiumMg, potassiumMg) и их дефолты перекрывали профиль: калькулятор и план
      // поддержки считали питание не по тем числам, что «Риски»/«Анализы»
      // (`courseProfileModifiers`). Канонические поля кладём из профиля; явные
      // не-легаси значения сохранённого состояния не перетираем.
      {
        const weight = finiteNumber(result.profile?.weight);
        const profileMods = courseProfileModifiers(s);
        const profileNutrition = profileMods.nutrition ?? {
          proteinPerKg: 1.8,
          fiberG: 25,
          omega3G: 1.5,
          sodiumG: 3.5,
          potassiumG: 3.0,
          waterL: finiteNumber(lifestyle.dailyWaterLiters) ?? 2,
          calories: 2500,
        };
        const savedNut = result.nutrition && typeof result.nutrition === 'object'
          ? result.nutrition as any
          : null;
        if (!savedNut) {
          result.nutrition = { ...profileNutrition } as any;
        } else {
          const savedIsCanonical = NUTRITION_CANON_ONLY_KEYS.some((k) => finiteNumber(savedNut[k]) !== undefined);
          const merged = { ...savedNut };
          for (const key of CANONICAL_NUTRITION_KEYS) {
            // Явные канонические правки калькулятора сохраняем; легаси-форму
            // (proteinGPerKg/omega3:boolean/sodiumMg/…) заполняем каноном профиля.
            merged[key] = savedIsCanonical
              ? (finiteNumber(merged[key]) ?? legacyNutritionValue(savedNut, key, weight) ?? profileNutrition[key])
              : profileNutrition[key];
          }
          result.nutrition = merged as any;
        }
      }
      // ── Принятые добавки (опция «учёт рациона») ──
      const profileSupps = Array.isArray(s.nutrition?.currentSupplements) ? s.nutrition.currentSupplements : [];
      if (profileSupps.length > 0) {
        const taken = profileSupps
          .map((x: any) => ({ id: String(x?.id || x?.substanceId || ''), doseMg: Number(x?.doseMg) || 0 }))
          .filter((x: any) => x.id);
        if (taken.length > 0) {
          result.nutrition = { ...(result.nutrition as any || {}), takenSupplements: taken } as any;
        }
      }
      // ── Contraindications ──
      if (!result.contraindications) {
        const ci = health.chronicConditions || s.chronicConditions || [];
        result.contraindications = {
          allergies: (s.foodAllergies || (s.nutrition && s.nutrition.foodAllergies) || []).join(', '),
          hasCVD: ci.includes('heart') || ci.includes('hypertension') || ci.includes('cvd'),
          hasThrombophilia: ci.includes('thrombophilia'),
          hasGI: ci.includes('gi') || ci.includes('giDisease'),
          hasProstateIssues: ci.includes('prostate'),
          hasDiabetes: ci.includes('diabetes'),
          hasEpilepsy: ci.includes('epilepsy'),
          hasMentalIllness: ci.includes('mental') || ci.includes('mentalIllness'),
          hasLiverDisease: ci.includes('liver'),
          hasKidneyDisease: ci.includes('kidney'),
        };
      }
      // ── Labs: из labs.summary → плоский record (адаптер) ──
      // Сводка профиля хранит код склада и единицу (`{ value, unit, date }`), а
      // движок читает коды в единицах расчёта (`flatLabUnit`): TT — нмоль/л, GLU —
      // ммоль/л, HGB — г/л. Раньше единица отбрасывалась, и TT 600 нг/дл читался как
      // 600 нмоль/л. Приводим записи тем же читателем плоского списка (`readFlatLabs`)
      // и передаём каноническую единицу в `fullPanel.units`, чтобы `labSliceToValues`
      // не угадывал её по величине (E2 500 пг/мл не превращался в 136).
      if (s.labs && s.labs.summary) {
        const summary = s.labs.summary || {};
        const entries: Array<{ code: string; value: number; unit?: string }> = [];
        for (const [k, v] of Object.entries(summary)) {
          if (!v || typeof v !== 'object' || (v as any).value == null) continue;
          const value = Number((v as any).value);
          if (!Number.isFinite(value)) continue;
          const rawUnit = (v as any).unit != null ? String((v as any).unit).trim() : '';
          const code = labStorageCode(k) || k;
          entries.push({ code, value, unit: rawUnit || undefined });
        }
        const flat = readFlatLabs(entries);
        const flatPanel: Record<string, string> = {};
        const panelUnits: Record<string, string> = {};
        for (const [code, value] of Object.entries(flat.values)) {
          flatPanel[code] = String(value);
          const unit = flatLabUnit(code);
          if (unit) panelUnits[code] = unit;
        }
        if (Object.keys(flatPanel).length > 0) {
          const profileFullPanel: any = {
            panelBiochem: flatPanel,
            ...(Object.keys(panelUnits).length > 0 ? { units: { panelBiochem: panelUnits } } : {}),
          };
          if (result.labs) {
            // Сохранённые значения калькулятора главнее; пустые панели/маркеры
            // дополняем свежей сводкой профиля (единицы уже канонические).
            result.labs = mergeMissingProfileLabs(
              result.labs,
              profileFullPanel,
              result.profile?.sex === 'female' ? 'female' : 'male',
              result.profile?.age,
            ) as any;
          } else {
            result.labs = {
              preCourse: null, midCourse: null, postPCT: null,
              fullPanel: profileFullPanel,
            } as any;
          }
        }
      }
    }
  } catch {}
  try {
    const raw = localStorage.getItem('he_course_data');
    if (raw) {
      const c = JSON.parse(raw);
      const aas = Array.isArray(c.substances) ? c.substances.filter((s: any) => s.isAAS).map((s: any) => ({ id: s.id || s.substanceId || '', doseMgWeek: s.doseMgWeek || s.dose || 0, weeks: s.weeks || s.durationWeeks || 0 })) : [];
      result.pharma = {
        ...(result.pharma || {}),
        phase: c.phase || result.pharma?.phase || 'course',
        aas: aas.length > 0 ? aas : (result.pharma?.aas || []),
        hasGH: !!c.ghPeptides || !!result.pharma?.hasGH,
        hasIGF: !!c.igf1 || !!result.pharma?.hasIGF,
        hasInsulin: !!c.insulin || !!result.pharma?.hasInsulin,
        hasHCG: !!c.hcg || !!result.pharma?.hasHCG,
        hasAI: !!c.ai || !!result.pharma?.hasAI,
        hasCaber: !!c.caber || !!result.pharma?.hasCaber,
        hasSERM: !!c.serm || !!result.pharma?.hasSERM,
        hasSARMs: !!c.sarm || !!result.pharma?.hasSARMs,
        hasMGF: result.pharma?.hasMGF ?? false,
        hasGLP1: result.pharma?.hasGLP1 ?? false,
      } as any;
    }
  } catch {}
  if (!result.labs) {
    try {
      const raw = localStorage.getItem('he_labs_history');
      if (raw) {
        const arr = JSON.parse(raw); const l = Array.isArray(arr) ? arr : [];
        const toSlice = (d: any): any => ({ date: d.date || '', panelSex: d.panelSex || d.values || {}, panelBiochem: d.panelBiochem || {}, panelHematology: d.panelHematology || {}, panelThyroid: d.panelThyroid || {}, panelLipid: d.panelLipid || {}, panelIron: d.panelIron || {}, panelVitamin: d.panelVitamin || {}, panelCardiac: d.panelCardiac || {}, panelCoagulation: d.panelCoagulation || {}, panelInflammatory: d.panelInflammatory || {}, panelAdrenal: d.panelAdrenal || {}, panelMineral: d.panelMineral || {}, panelTumor: d.panelTumor || {}, panelUrinalysis: d.panelUrinalysis || {}, ...(d.units ? { units: d.units } : {}) });
        result.labs = { preCourse: l[0] ? toSlice(l[0]) : null, midCourse: l[1] ? toSlice(l[1]) : null, postPCT: l[2] ? toSlice(l[2]) : null, fullPanel: null };
      }
    } catch {}
  }

  // ── Авто-вывод state-полей из анализов (если карточки убраны из UI) ──
  // Проход 141: бланк выбирает одно правило на всё приложение (проход 136 —
  // `currentLabSlice`). Здесь стоял свой порядок (midCourse → preCourse → fullPanel),
  // то есть второй ответ на вопрос «какой бланк главный».
  const labSlice = currentLabSlice(result.labs) as any;
  if (labSlice) {
    try {
      const getV = (panel: string, key: string): number | null => {
        const pv = (labSlice as any)[panel] as Record<string, string> | undefined;
        if (!pv) return null;
        // Проход 141: третья копия `parseFloat` вместо общего правила чтения поля.
        const v = labFieldNumber(pv[key]);
        return v === undefined ? null : v;
      };
      const sexKey: 'male' | 'female' = result.profile?.sex === 'female' ? 'female' : 'male';
      const normLabs = labValuesForEngine(labSlice, sexKey, result.profile?.age);
      const getStd = (panel: string, key: string, ...canonKeys: string[]): number | null => {
        for (const ck of canonKeys) {
          if (typeof normLabs[ck] === 'number' && !isNaN(normLabs[ck])) return normLabs[ck];
        }
        return getV(panel, key);
      };
      const alt = getStd('panelBiochem', 'ALT', 'ALT');
      const ast = getStd('panelBiochem', 'AST', 'AST');
      const ggt = getStd('panelBiochem', 'GGT', 'GGT');
      const bilirubin = getStd('panelBiochem', 'Bilirubin', 'BIL', 'BILIRUBIN');
      const creatinine = getStd('panelBiochem', 'Creatinine', 'CREATININE');
      const ldl = getStd('panelLipid', 'LDL', 'LDL');
      const hdl = getStd('panelLipid', 'HDL', 'HDL');
      const tg = getStd('panelLipid', 'Triglycerides', 'TRIGLYCERIDES', 'TG');
      const rawHct = getStd('panelHematology', 'HCT', 'HCT', 'HEMATOCRIT');
      const hct = rawHct !== null && rawHct > 0 && rawHct < 1 ? rawHct * 100 : rawHct;
      const lftUln = LFT_ULN.ALT[sexKey];
      const lftReduce = LFT_STAGE_ULN.reduce[sexKey];
      const lftStopOral = LFT_STAGE_ULN.stopOral[sexKey];
      const ggtUln = GGT_ULN[sexKey];
      const ggtDouble = GGT_STAGE_ULN.double[sexKey];
      const ggtTriple = GGT_STAGE_ULN.triple[sexKey];
      const crUln = CREATININE_ULN[sexKey];
      const [hctErythrocytosis, hctBlock, hctHyperviscosity] = HCT_STEPS[sexKey];

      // Проход 105: анализы главнее анкеты, но перекрытие не должно быть молчаливым.
      // Запоминаем ответ до перезаписи: `undefined` значит «пользователь не отвечал» —
      // тогда перекрывать нечего и записи нет. Если ответил «норма», а бланк говорит
      // иначе, оба значения попадут в `labFlagOverrides`. Копия, а не ссылка: ниже
      // те же объекты мутируются под значение из бланка.
      const prevHep = result.hepatobiliary ? { ...result.hepatobiliary } : undefined;
      const prevUrin = result.urinary ? { ...result.urinary } : undefined;
      const prevCard = result.cardio ? { ...result.cardio } : undefined;
      // Базовая линия для пересчёта перекрытий при смене бланка: только то, что реально
      // было сохранено в анкете (иначе «в анкете было «норма»» — это дефолт, а не ответ).
      const baseline: Partial<CalculatorState> = {};
      if (prevHep) baseline.hepatobiliary = prevHep;
      if (prevUrin) baseline.urinary = prevUrin;
      if (prevCard) baseline.cardio = prevCard;
      if (Object.keys(baseline).length > 0) result.labFlagBaseline = baseline;
      const overrides: LabFlagOverride[] = [];
      const noteOverride = (
        field: string, title: string, manual: string | undefined, lab: string | undefined,
        marker: string, value: number | null, limit: string,
      ) => {
        if (!manual || !lab || manual === lab || value === null) return;
        overrides.push({ field, title, manual, lab, marker, value, limit });
      };

      if (!result.hepatobiliary) result.hepatobiliary = { altAstElevation: 'none', ggtElevation: 'none', bilirubinElevation: 'none', fattyLiver: false, cholecystitis: false, alcoholHistory: 'none' } as any;
      const hep = result.hepatobiliary!;
      if (alt !== null || ast !== null) {
        const maxTransam = Math.max(alt ?? 0, ast ?? 0);
        hep.altAstElevation = maxTransam < lftUln ? 'none' : maxTransam < lftReduce ? 'mild' : maxTransam < lftStopOral ? 'moderate' : 'severe';
        noteOverride('hepatobiliary.altAstElevation', 'АЛТ/АСТ', prevHep?.altAstElevation, hep.altAstElevation,
          (alt ?? 0) >= (ast ?? 0) ? 'ALT' : 'AST', maxTransam, `<${lftUln}`);
      }
      if (ggt !== null) {
        hep.ggtElevation = ggt < ggtUln ? 'none' : ggt < ggtDouble ? 'mild' : ggt < ggtTriple ? 'moderate' : 'severe';
        noteOverride('hepatobiliary.ggtElevation', 'ГГТ', prevHep?.ggtElevation, hep.ggtElevation, 'GGT', ggt, `<${ggtUln}`);
      }
      if (bilirubin !== null) {
        hep.bilirubinElevation = bilirubin < BILIRUBIN_FLAG_STEPS.mild ? 'none' : bilirubin < BILIRUBIN_FLAG_STEPS.moderate ? 'mild' : bilirubin < BILIRUBIN_FLAG_STEPS.severe ? 'moderate' : 'severe';
        noteOverride('hepatobiliary.bilirubinElevation', 'Билирубин', prevHep?.bilirubinElevation, hep.bilirubinElevation,
          'Bilirubin', bilirubin, `<${BILIRUBIN_FLAG_STEPS.mild}`);
      }

      if (!result.urinary) result.urinary = { creatinineElevation: 'none', ureaElevation: 'none', proteinuria: false, nephrotoxicDrugs: false, hypertension: false, diabetes: false, urinationPattern: 'normal' } as any;
      if (creatinine !== null) {
        result.urinary!.creatinineElevation = creatinine < crUln ? 'none' : creatinine < crUln + CREATININE_FLAG_STEP ? 'mild' : creatinine < crUln + 2 * CREATININE_FLAG_STEP ? 'moderate' : 'severe';
        noteOverride('urinary.creatinineElevation', 'Креатинин', prevUrin?.creatinineElevation, result.urinary!.creatinineElevation,
          'Creatinine', creatinine, `<${crUln}`);
      }

      if (!result.cardio) result.cardio = { ...CARDIO_EMPTY } as any;
      const card = result.cardio!;
      if (ldl !== null) {
        card.ldlElevation = ldl < LDL_FLAG_STEPS.mild ? 'none' : ldl < LDL_FLAG_STEPS.moderate ? 'mild' : ldl < LDL_FLAG_STEPS.severe ? 'moderate' : 'severe';
        noteOverride('cardio.ldlElevation', 'ЛПНП', prevCard?.ldlElevation, card.ldlElevation, 'LDL', ldl, `<${LDL_FLAG_STEPS.mild}`);
      }
      if (hdl !== null) {
        card.hdlLow = hdl < HDL_LOW[sexKey];
        // У ЛПВП шкала булева: «норма»/«низко» — это и есть оба значения.
        noteOverride('cardio.hdlLow', 'ЛПВП',
          prevCard === undefined ? undefined : (prevCard.hdlLow ? 'низко' : 'норма'),
          card.hdlLow ? 'низко' : 'норма', 'HDL', hdl, `≥${HDL_LOW[sexKey]}`);
      }
      if (tg !== null) {
        card.triglycerides = tg < TG_FLAG_STEPS.elevated ? 'normal' : tg < TG_FLAG_STEPS.high ? 'elevated' : 'high';
        noteOverride('cardio.triglycerides', 'Триглицериды', prevCard?.triglycerides, card.triglycerides,
          'Triglycerides', tg, `<${TG_FLAG_STEPS.elevated}`);
      }
      if (hct !== null) {
        card.hctElevation = hct < hctErythrocytosis ? 'none' : hct < hctBlock ? 'mild' : hct < hctHyperviscosity ? 'moderate' : 'severe';
        noteOverride('cardio.hctElevation', 'Гематокрит', prevCard?.hctElevation, card.hctElevation, 'HCT', hct, `<${hctErythrocytosis}`);
      }
      if (overrides.length > 0) result.labFlagOverrides = overrides;
    } catch {}
  }

  // ── Авто-вывод питания из единого дневника питания ──
  if (!result.nutrition) {
    const totals = nutritionDiaryTotalsToday();
    if (totals) {
      result.nutrition = {
        ...totals,
        omega3: false, sodiumMg: 3500, potassiumMg: 4500, saltIntake: 'normal',
      } as any;
    }
  }

  // Сохранённая/профильная генетика могла прийти сырыми генотипами (MTHFR:'TT',
  // SRD5A2:'LL' из старых сохранений) — приводим к канону TZ в одном месте.
  if (result.genetics && typeof result.genetics === 'object') {
    result.genetics = mapProfileGenetics(result.genetics, result.genetics) as any;
  }

  return result;
}
