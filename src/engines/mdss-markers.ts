/**
 * mdss-markers.ts — единый маппер лабораторных кодов склада в маркеры MDSS
 * (CLINICAL_DB.linkedMarkers). Раньше LAB_MAP жил внутри RiskScreen и содержал
 * ошибочные соответствия: TT → DHT, TSH → Cortisol_night, HDL → oxLDL, из-за
 * чего значение тестостерона/ТТГ/ЛПВП попадало в чужой орган.
 */
import { ucumInfo } from '../core/constants';
import { mapToUcumCode, normalizeLabMeasurement } from '../core/labs-mapping';
import type { BiomarkerInput } from './mdss-engine';

interface MdssMarkerSpec {
  /** имя из CLINICAL_DB.linkedMarkers */
  name: string;
  /** порог EC50 в единице-каноне (если не задан — берётся ULN/LLN из UCUM_MAP) */
  ec50?: number;
  /** true — риск при низком значении (Hill inverted) */
  inverted?: boolean;
  /** канонический код UCUM_MAP для алиаса (BILIRUBIN → BIL) */
  ucumCode?: string;
}

const MDSS_MARKER_SPECS: Record<string, MdssMarkerSpec> = {
  ALT: { name: 'ALT', ec50: 50 },
  AST: { name: 'AST', ec50: 45 },
  GGT: { name: 'GGT', ec50: 60 },
  ALP: { name: 'ALP' },
  BIL: { name: 'Bilirubin_Total' },
  BILIRUBIN: { name: 'Bilirubin_Total', ucumCode: 'BIL' },
  DBIL: { name: 'Bilirubin_Direct' },
  BILE_ACIDS: { name: 'Bile_Acids' },
  CK_18: { name: 'CK-18' },
  GLDH: { name: 'GLDH' },
  CREATININE: { name: 'Creatinine', ec50: 120 },
  CYSTATIN_C: { name: 'Cystatin_C', ec50: 1.2 },
  UACR: { name: 'UACR', ec50: 30 },
  EGFR: { name: 'eGFR', inverted: true },
  KIM1: { name: 'KIM-1', ec50: 2 },
  HCT: { name: 'Hematocrit' },
  HGB: { name: 'Hemoglobin' },
  FERRITIN: { name: 'Ferritin' },
  RBC: { name: 'RBC' },
  PLT: { name: 'Platelets' },
  LDL: { name: 'LDL' },
  HDL: { name: 'HDL', inverted: true },
  TG: { name: 'Triglycerides' },
  CHOL: { name: 'Cholesterol_Total' },
  APO_B: { name: 'ApoB' },
  TT: { name: 'Testosterone_Total', ec50: 600 },
  FT: { name: 'Testosterone_Free' },
  LH: { name: 'LH', ec50: 5 },
  FSH: { name: 'FSH', ec50: 5 },
  PRL: { name: 'Prolactin', ec50: 20 },
  SHBG: { name: 'SHBG', ec50: 30, inverted: true },
  PSA: { name: 'PSA', ec50: 3 },
  PSA_FREE: { name: 'PSA_Free' },
  INHB: { name: 'Inhibin_B' },
  DHEA_S: { name: 'DHEA_S' },
  DHT: { name: 'DHT' },
  TSH: { name: 'TSH', ec50: 4 },
  FT3: { name: 'T3_Free', inverted: true },
  FT4: { name: 'T4_Free', inverted: true },
  CORTISOL: { name: 'Cortisol' },
  CORTISOL_NIGHT: { name: 'Cortisol_night' },
  GLU: { name: 'Glucose' },
  HOMA: { name: 'HOMA-IR' },
  HOMAIR: { name: 'HOMA-IR' },
  HOMA_IR: { name: 'HOMA-IR' },
  HBA1C: { name: 'HbA1c' },
  INS: { name: 'Insulin' },
  CRP: { name: 'CRP' },
  HSCRP: { name: 'hs-CRP', ec50: 3 },
  HS_CRP: { name: 'hs-CRP', ec50: 3 },
  HOMOCYSTEINE: { name: 'Homocysteine' },
  WBC: { name: 'WBC' },
  FIBRINOGEN: { name: 'Fibrinogen' },
  ESR: { name: 'ESR' },
  NT_PROBNP: { name: 'NT-proBNP', ec50: 125 },
  TROPONIN_I: { name: 'Troponin_I' },
  CK_MB: { name: 'CK_MB' },
  IGF1: { name: 'IGF-1' },
  CA: { name: 'Calcium' },
  VITD: { name: 'Vitamin_D' },
  PARATHYROID: { name: 'PTH' },
  ZINC: { name: 'Zinc' },
};

export interface MdssMarkerLab {
  code?: string;
  name?: string;
  value: number;
  unit?: string;
}

/** Канонический код склада: верхний регистр, дефисы → подчёркивания. */
function codeKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/-/g, '_');
}

/**
 * Собирает вход MDSS из анализов пользователя: канонические коды склада
 * (CREATININE, CYSTATIN_C, NT_PROBNP, TT, TSH, HDL…), значения приводятся к
 * единице-канону UCUM_MAP. Возвращает [] если ни один маркер не распознан.
 */
export function buildMdssMarkers(labs: MdssMarkerLab[]): BiomarkerInput[] {
  const out: BiomarkerInput[] = [];
  for (const lab of labs) {
    const raw = String(lab.code || lab.name || '').trim();
    if (!raw) continue;
    let key = codeKey(raw);
    let spec = MDSS_MARKER_SPECS[key];
    if (!spec) {
      // Склад/реестр могут прислать длинное имя (Bilirubin_Total, CK-18) —
      // сводим его к канону UCUM_MAP тем же мостом, что и парсеры.
      const mapped = codeKey(mapToUcumCode(raw));
      if (mapped !== key && MDSS_MARKER_SPECS[mapped]) {
        key = mapped;
        spec = MDSS_MARKER_SPECS[mapped];
      }
    }
    if (!spec) continue;
    const ucumCode = spec.ucumCode ?? (key === 'HBA1C' ? 'HbA1c' : key);
    const info = ucumInfo(ucumCode) as { prefUnit?: string; uln?: number; lln?: number; coeff?: number } | undefined;
    let value = Number(lab.value);
    if (!Number.isFinite(value)) continue;
    const unit = String(lab.unit || '').trim();
    if (unit && info?.prefUnit) {
      try {
        const norm = normalizeLabMeasurement(ucumCode, value, unit);
        if (Number.isFinite(norm.value)) value = norm.value;
      } catch {
        /* оставляем как есть */
      }
    } else if (info?.coeff) {
      value = value * info.coeff;
    }
    let ec50 = spec.ec50;
    if (!ec50) {
      const fallback = spec.inverted ? info?.lln || info?.uln : info?.uln;
      ec50 = Number.isFinite(fallback) && (fallback as number) > 0 ? (fallback as number) : 1;
    }
    out.push({ name: spec.name, value, ec50, isInverted: spec.inverted });
  }
  return out;
}

export const MDSS_MARKER_NAMES: readonly string[] = Array.from(
  new Set(Object.values(MDSS_MARKER_SPECS).map((s) => s.name)),
);
