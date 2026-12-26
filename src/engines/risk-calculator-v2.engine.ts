import { ucumInfo } from '../core/constants';
import type { LabPoint, RiskResult } from '../core/types';
import { RISK_SYSTEMS, ALL_RISK_SYSTEMS } from '../core/constants';
import { getLabNorm } from './lab-norms.engine';
import { normalizeLabMeasurement } from '../core/labs-mapping';
import { boundProvesSide, type LabBound } from '../core/lab-bound';

interface RiskSystemContribution {
  [key: string]: number;
}

interface RiskCalculationResult {
  systemContributions: RiskSystemContribution;
  totalRisk: number;
  /**
   * Записи с границей, которая не доказывает сторону (проход 152): «HDL >0.5»
   * при нижней границе 0.9 не говорит, низкий он или нормальный. Такие записи не
   * дают вклада в риск и не исчезают молча — их называет этот список.
   */
  boundUnproven?: { code: string; value: number; bound: LabBound }[];
}

/**
 * Calculate risk contributions from lab analyses
 * Maps each lab marker to one or more risk systems based on deviation from normal range
 * 
 * OVERLOAD 1: When called with labs only, return RiskCalculationResult
 * OVERLOAD 2: When called with RiskResult and labs, return RiskResult
 */
export function calculateRiskFromAnalyses(labs: LabPoint[], sex?: 'male' | 'female'): RiskCalculationResult;
export function calculateRiskFromAnalyses(riskResult: RiskResult, labs: LabPoint[], sex?: 'male' | 'female'): RiskResult;
export function calculateRiskFromAnalyses(arg1: RiskResult | LabPoint[], labsOrSex?: LabPoint[] | 'male' | 'female', sexArg?: 'male' | 'female'): RiskResult | RiskCalculationResult {
  let labsArray: LabPoint[];
  let riskResult: RiskResult | null = null;
  let sex: 'male' | 'female' | undefined;

  if (Array.isArray(arg1)) {
    labsArray = arg1;
    sex = labsOrSex as 'male' | 'female' | undefined;
  } else {
    riskResult = arg1;
    labsArray = (labsOrSex as LabPoint[]) || [];
    sex = sexArg;
  }

  // Initialize contributions for all risk systems
  const systemContributions: RiskSystemContribution = {};
  ALL_RISK_SYSTEMS.forEach(system => {
    systemContributions[system] = 0;
  });
  /** Записи, у которых граница бланка не доказывает сторону (проход 152). */
  const boundUnproven: { code: string; value: number; bound: LabBound }[] = [];

  // Map each lab code to its contribution to risk systems
  // Format: [labCode]: { [system]: weight }
  // inverse: when true, LOW value → positive risk, HIGH value → 0
  const CODE_TO_SYSTEM_MAP: { [key: string]: { [system: string]: any; inverse?: boolean } } = {
    // Cardiovascular system
    'LDL': { 'cardio': 1.0 },
    'HDL': { 'cardio': 1.0, inverse: true }, // low HDL = bad
    'TG': { 'cardio': 1.0 },
    'CHOL': { 'cardio': 1.0 }, // канон склада (старое имя TC — в risk-engine-tz-spec)
    'APOB': { 'cardio': 1.0 },
    'APO_B': { 'cardio': 1.0 },
    'LP(a)': { 'cardio': 1.0 },
    'hsCRP': { 'cardio': 1.0, 'hematologic': 1.0 },

    // Hepatic system (+ short-code aliases)
    'ALT': { 'hepatic': 1.0 },
    'AST': { 'hepatic': 1.0 },
    'GGT': { 'hepatic': 1.0 },
    'ALP': { 'hepatic': 1.0 },
    'BILIRUBIN_TOTAL': { 'hepatic': 1.0 },
    'BIL': { 'hepatic': 1.0 },
    'BILIRUBIN_DIRECT': { 'hepatic': 1.0 },
    'ALBUMIN': { 'hepatic': 1.0, inverse: true },
    'ALB': { 'hepatic': 1.0, inverse: true },
    'PT': { 'hepatic': 1.0 },
    'INR': { 'hepatic': 1.0 },

    // Renal system
    'CREATININE': { 'renal': 1.0 },
    'CYSTATIN_C': { 'renal': 1.0 }, // канон склада (раньше была опечатка CYSATIN_C)
    'CYSATIN_C': { 'renal': 1.0 },
    'BUN': { 'renal': 1.0 },
    'UREA': { 'renal': 1.0 }, // канон склада (BUN)
    'GFR': { 'renal': 1.0, inverse: true },
    'EGFR': { 'renal': 1.0, inverse: true }, // канон склада (eGFR/GFR)
    'UACR': { 'renal': 1.0 },
    'PROTEIN_URINE': { 'renal': 1.0 }, // белок мочи г/л (канон TZ-модели)

    // Neurological system (+ short-code aliases)
    'HOMOCYSTEINE': { 'cardio': 1.0, 'neuro': 1.0 },
    'VITAMIN_B12': { 'neuro': 1.0, inverse: true },
    'B12': { 'neuro': 1.0, inverse: true },
    'VITAMIN_D': { 'neuro': 1.0, inverse: true },
    'VITD': { 'neuro': 1.0, inverse: true },
    'FOLATE': { 'neuro': 1.0, inverse: true },
    'FOL': { 'neuro': 1.0, inverse: true }, // канон склада (фолат)
    'BDNF': { 'neuro': 1.0, inverse: true },

    // Endocrine system (+ short-code aliases)
    'TSH': { 'endocrine': 1.0 },
    'FREE_T3': { 'endocrine': 1.0, inverse: true },
    'FT3': { 'endocrine': 1.0, inverse: true },
    'FREE_T4': { 'endocrine': 1.0, inverse: true },
    'FT4': { 'endocrine': 1.0, inverse: true },
    'CORTISOL': { 'endocrine': 1.0 },
    'PROLACTIN': { 'endocrine': 1.0 },
    'PRL': { 'endocrine': 1.0 },

    // Hematological system
    'HGB': { 'hematologic': 1.0 },
    'HCT': { 'hematologic': 1.0 },
    'RBC': { 'hematologic': 1.0 },
    'WBC': { 'hematologic': 1.0 },
    'PLT': { 'hematologic': 1.0 },
    'MCV': { 'hematologic': 1.0 },
    'MCH': { 'hematologic': 1.0 },
    'MCHC': { 'hematologic': 1.0 },
    'RDW': { 'hematologic': 1.0 },

    // Reproductive system (+ short-code aliases)
    'PROGESTERONE': { 'reproductive': 1.0 },
    'PROG': { 'reproductive': 1.0 },
    'DHEA_S': { 'reproductive': 1.0, inverse: true },
    'AMH': { 'reproductive': 1.0, inverse: true },
    'INHIBIN_B': { 'reproductive': 1.0, inverse: true },
    'INHB': { 'reproductive': 1.0, inverse: true },
    'PSA': { 'reproductive': 1.0 },

    // Multi-system hormones (+ short-code aliases for manual entry)
    'TESTOSTERONE': { 'endocrine': 1.0, 'reproductive': 1.0 },
    'TT': { 'endocrine': 1.0, 'reproductive': 1.0 },
    'ESTRADIOL': { 'endocrine': 1.0, 'reproductive': 1.0 },
    'E2': { 'endocrine': 1.0, 'reproductive': 1.0 },
    'LH': { 'endocrine': 1.0, 'reproductive': 1.0 },
    'FSH': { 'endocrine': 1.0, 'reproductive': 1.0 },
    'SHBG': { 'endocrine': 1.0, 'reproductive': 1.0 },
    'IGF1': { 'endocrine': 1.0 },

    // Glucose / metabolic
    'GLUCOSE': { 'metabolic': 1.0, 'endocrine': 1.0 },
    'GLU': { 'metabolic': 1.0, 'endocrine': 1.0 },
    'HBA1C': { 'metabolic': 1.0, 'endocrine': 1.0 },
    'HbA1c': { 'metabolic': 1.0, 'endocrine': 1.0 },
    'INSULIN': { 'metabolic': 1.0, 'endocrine': 1.0 },
    'INS': { 'metabolic': 1.0, 'endocrine': 1.0 },
    'HOMA_IR': { 'metabolic': 1.0, 'endocrine': 1.0 },
    'HOMAIR': { 'metabolic': 1.0, 'endocrine': 1.0 }, // канон склада (HOMA-IR)
    'HOMA': { 'metabolic': 1.0, 'endocrine': 1.0 },

    // Inflammation
    'CRP': { 'cardio': 1.0, 'hematologic': 1.0 },
    'FERRITIN': { 'hepatic': 0.5, 'hematologic': 1.0 },

    // Lipid / cardiac extended
    'APOA1': { 'cardio': 1.0, inverse: true },
    'APO_A1': { 'cardio': 1.0, inverse: true },
    'NON_HDL': { 'cardio': 1.0 },

    // Thyroid extended
    'TOTAL_T3': { 'endocrine': 1.0 },
    'T3': { 'endocrine': 1.0 }, // канон склада (общий T3)
    'TOTAL_T4': { 'endocrine': 1.0 },
    'T4': { 'endocrine': 1.0 }, // канон склада (общий T4)
    'TG_AB': { 'endocrine': 1.0 },
    'TPO_AB': { 'endocrine': 1.0 },
    'THYROGLOBULIN': { 'endocrine': 1.0 },

    // Iron panel
    'IRON': { 'hematologic': 1.0, 'hepatic': 0.5 },
    'TRANSFERRIN': { 'hematologic': 1.0 },
    'TIBC': { 'hematologic': 1.0 },
    'IRON_SAT': { 'hematologic': 1.0 },
    'TRANSFERRIN_SAT': { 'hematologic': 1.0 }, // проход 132: канон того же анализа

    // Coagulation
    'FIBRINOGEN': { 'cardio': 1.0, 'hepatic': 1.0 },
    'D_DIMER': { 'cardio': 1.0, 'hematologic': 1.0 },

    // Renal extended
    'PROTEIN_TOTAL': { 'renal': 1.0, 'hepatic': 1.0 },
    'TP': { 'renal': 1.0, 'hepatic': 1.0 },
    'UA': { 'renal': 1.0, 'metabolic': 1.0 },
    'URIC_ACID': { 'renal': 1.0, 'metabolic': 1.0 }, // канон склада (мочевая кислота)
    'K': { 'renal': 1.0, 'cardio': 1.0 },
    'NA': { 'renal': 1.0, 'neuro': 1.0 },
    'CA': { 'renal': 1.0, 'endocrine': 1.0 },
    'P': { 'renal': 1.0 },
    'MG': { 'renal': 1.0, 'neuro': 1.0 },

    // Liver extended
    'LDH': { 'hepatic': 1.0, 'cardio': 1.0 },
    'BILIRUBIN_INDIRECT': { 'hepatic': 1.0 },

    // Kidney / cardiovascular
    'BNP': { 'cardio': 1.0, 'renal': 1.0 },
    'NT_PROBNP': { 'cardio': 1.0, 'renal': 1.0 },

    // Neuro extended
    'SEROTONIN': { 'neuro': 1.0 },
    'DOPAMINE': { 'neuro': 1.0 },
    'GABA': { 'neuro': 1.0, inverse: true },
  };

  // Process each lab result
  labsArray.forEach(lab => {
    const code = lab.code;
    const value = lab.value;
    const unit = lab.unit;

    // Get reference ranges from the catalog (one lookup rule: `ucumInfo`)
    const reference = ucumInfo(code);
    if (!reference) {
      // Skip if we don't have reference data for this marker
      return;
    }

    // ВГН пола из единого резолвера (`getLabNorm`): у женщины гематокрит держится
    // 36–48, АЛТ/АСТ/ГГТ 31, креатинин 97, ферритин 200, мочевая кислота 350.
    // Раньше здесь читался только мужской ряд `UCUM_MAP`, хотя отклонение ниже
    // считалось «в долях ВГН своего пола» — комментарий обещал больше, чем было.
    // Без sex резолвер возвращает ровно пару `UCUM_MAP` (мужской путь байт-в-байт).
    const normPair = getLabNorm(code, sex);
    const uln = normPair ? normPair.uln : reference.uln; // Upper limit of normal (in prefUnit)
    const lln = normPair ? normPair.lln : reference.lln; // Lower limit of normal (in prefUnit)
    const coeff = reference.coeff || 1; // Unit conversion coefficient

    // Проход 93: единица бланка главнее коэффициента. `coeff` в UCUM описан как
    // «гемоглобин в г/дл» (×10), поэтому HGB 150 г/л превращался в 1500 и давал
    // 782% отклонения при норме. Пересчёт — тем же `normalizeLabMeasurement`, что
    // и в остальных потребителях (г/л, мг/дл, мккат/л, пмоль/л). Единицы нет —
    // остаётся прежний `coeff`: старые записи читаются байт-в-байт.
    const hasUnit = !!String(unit || '').trim();
    const norm = hasUnit
      ? normalizeLabMeasurement(code, value, String(unit)).value
      : value * coeff;

    // Get the system mappings for this lab code
    const systemMapEntry = CODE_TO_SYSTEM_MAP[code];
    if (!systemMapEntry) {
      // If no specific mapping, skip
      return;
    }
    const isInverse = systemMapEntry.inverse === true;

    // Calculate deviation from normal range
    // For normal markers: high → risk, low → risk
    // For inverse markers: low → risk, high → risk (but ULN-side ignored if protective)
    //
    // Проход 152: сторону отклонения доказывает либо точное число, либо граница
    // (`boundProvesSide` — то же правило, что у дневника, трендов и отчёта).
    // «HDL >0.5» при нижней 0.9 не говорит, низкий он или нормальный: раньше
    // запись давала полный кардио-риск, будто HDL измерен как 0.5. Хуже —
    // «СРБ <5» при верхней 3 в обратную сторону было безопасно только случайно.
    const side = boundProvesSide(lab.bound, norm, lln, uln);
    if (lab.bound && !side) {
      boundUnproven.push({ code, value: norm, bound: lab.bound });
      return;
    }
    let deviation = 0;
    if (!isInverse) {
      // Normal direction: above ULN = risk
      if (side === 'high' && norm > uln) {
        deviation = (norm - uln) / uln;
      }
    } else {
      // Inverse direction: below LLN = risk (above ULN = protective → 0)
      if (side === 'low' && norm < lln) {
        deviation = (lln - norm) / lln;
      }
    }
    // If within normal range (or protective side for inverse), deviation = 0

    // If no deviation, skip contribution
    if (deviation === 0) {
      return;
    }

    // Apply deviation to each mapped system (skip 'inverse' meta-key)
    Object.entries(systemMapEntry).forEach(([system, weight]) => {
      if (system === 'inverse') return;
      if (ALL_RISK_SYSTEMS.includes(system as any)) {
        const w = Number(weight) || 0;
        // Contribution is deviation * weight * 25
        // Отклонение приходит в долях ВГН (своего пола): 2×ВГН → 25%, 3×ВГН → 50%, 5×ВГН → 100%
        const contribution = Math.min(100, Math.max(0, deviation * w * 25));
        systemContributions[system] += contribution;
      }
    });
  });

  // Cap each system's contribution at 100
  ALL_RISK_SYSTEMS.forEach(system => {
    systemContributions[system] = Math.min(100, systemContributions[system]);
  });

  // Среднее только по системам, которые реально получают вклады: деление на все
  // 18 систем (10 из них никогда не мапятся) давало жёсткий потолок 44.4%.
  const mappedSystems = new Set<string>();
  for (const entryMap of Object.values(CODE_TO_SYSTEM_MAP)) {
    for (const sys of Object.keys(entryMap)) {
      if (sys !== 'inverse') mappedSystems.add(sys);
    }
  }
  const totalRisk =
    Object.values(systemContributions).reduce((sum, val) => sum + val, 0) /
    Math.max(1, mappedSystems.size);

  // If riskResult is provided, return RiskResult format
  if (riskResult) {
    // Convert systemContributions to systemBreakdown format
    const systemBreakdown: Record<string, { raw: number; net: number }> = {};
    const baseBreakdown = riskResult.systemBreakdown ?? {};
    // Только системы базы или получившие вклад: нули для никогда не мапящихся
    // систем обнуляли геометрическое среднее (0.0001 вместо базового риска).
    const presentSystems = new Set<string>([
      ...Object.keys(baseBreakdown),
      ...ALL_RISK_SYSTEMS.filter(sys => (systemContributions[sys] || 0) > 0),
    ]);
    let anyLabContribution = false;
    for (const sys of ALL_RISK_SYSTEMS) {
      const contribution = systemContributions[sys] || 0;
      if (contribution > 0) anyLabContribution = true;
      const baseRaw = baseBreakdown[sys]?.raw;
      const baseNet = baseBreakdown[sys]?.net;
      if (baseRaw === undefined && baseNet === undefined) {
        systemBreakdown[sys] = { raw: Math.min(100, contribution), net: Math.min(100, contribution) };
        continue;
      }
      const br = baseRaw ?? 0;
      const bn = baseNet ?? br;
      systemBreakdown[sys] = {
        raw: Math.min(100, br + contribution),
        net: Math.min(100, Math.max(0, bn + contribution - (bn * contribution / 100)))
      };
    }

    const geom = (arr: number[]) => {
      if (!arr.length) return 0;
      const l = arr.reduce((a, v) => a + Math.log(Math.max(0.0001, v)), 0);
      return Math.exp(l / arr.length);
    };
    // Геометрическое среднее — только по системам базы/со вкладом (не по нулям).
    const presentList = [...presentSystems];
    const rawValues = presentList.map(sys => systemBreakdown[sys]?.raw ?? 0);
    const netValues = presentList.map(sys => systemBreakdown[sys]?.net ?? 0);
    // Без лабораторных вкладов возвращаем базу без искажения геометрическим средним.
    // Слабый вклад в новую систему (например, АЛТ 50 при базе cardio 20) не должен
    // снижать общий риск: геометрическое среднее только повышает базу.
    const baseOverallRaw = Number(riskResult.overallRaw) || 0;
    const baseOverallNet = Number(riskResult.overallNet) || 0;
    const overallRaw = anyLabContribution ? Math.max(baseOverallRaw, geom(rawValues)) : baseOverallRaw;
    const overallNet = anyLabContribution ? Math.max(baseOverallNet, geom(netValues)) : baseOverallNet;

    return {
      overallRaw: Math.min(100, Math.max(0, overallRaw)),
      overallNet: Math.min(100, Math.max(0, overallNet)),
      systemBreakdown,
      mechanismBreakdown: riskResult.mechanismBreakdown,
      mechanismDetail: riskResult.mechanismDetail
    };
  }

  // Otherwise return RiskCalculationResult format
  return {
    systemContributions,
    totalRisk: Math.min(100, Math.max(0, totalRisk)),
    boundUnproven,
  };
}
