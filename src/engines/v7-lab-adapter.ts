/**
 * v7-lab-adapter.ts — приводит лабораторные коды склада (UCUM_MAP: HCT, GLU,
 * EGFR, CREATININE, TT…) к именам и единицам, которые ждёт V7-модель
 * (Hct в долях, Hb, Glucose, eGFR, Creatinine, Testosterone в нмоль/л…).
 * Без этого V7 искал `Hct`/`Glucose`/`eGFR` и молча игнорировал реальные
 * анализы пользователя. Внутренние имена V7 пропускаются без изменений.
 *
 * Модуль намеренно не импортирует labs-mapping/lab-norms: те тянут обратно
 * LAB_REFERENCES_FEMALE из risk-engine-v7-matrix (циклическая инициализация).
 */
import { TT_NMOL_TO_NG_DL } from '../core/constants';
import type { LabPoint } from '../core/types';

/** Внутренние имена LAB_REFERENCES, которые нельзя повторно канонизировать. */
const V7_INTERNAL_CODES = new Set([
  'ALT',
  'AST',
  'GGT',
  'ALP',
  'Bilirubin',
  'SBP',
  'DBP',
  'Hct',
  'Hb',
  'RBC',
  'WBC',
  'PLT',
  'LDL',
  'HDL',
  'TG',
  'NonHDL',
  'Glucose',
  'HbA1c',
  'eGFR',
  'Creatinine',
  'Proteinuria',
  'Fibrinogen',
  'D_dimer',
  'CRP',
  'IL6',
  'TNF',
  'Homocysteine',
  'Prolactin',
  'PSA',
  'Na',
  'K',
  'Mg',
  'Testosterone',
  'Estradiol',
  'LH',
  'FSH',
  'TSH',
  'Cortisol',
  'IGF1',
  'Insulin',
  'HOMA_IR',
  'Waist',
  'LVmass',
  'Weight_acute',
  'OxidativeMarkers',
  'Ferritin',
  'Transferrin',
  'LDH',
  'Haptoglobin',
]);

interface CanonTarget {
  target: string;
  /** пересчёт после приведения к единице-канону UCUM */
  transform?: (v: number) => number;
}

const CANON_TARGETS: Record<string, CanonTarget> = {
  HCT: { target: 'Hct', transform: (v) => v / 100 }, // % → доля
  HGB: { target: 'Hb' },
  RBC: { target: 'RBC' },
  WBC: { target: 'WBC' },
  PLT: { target: 'PLT' },
  ALT: { target: 'ALT' },
  AST: { target: 'AST' },
  GGT: { target: 'GGT' },
  ALP: { target: 'ALP' },
  BIL: { target: 'Bilirubin' },
  CREATININE: { target: 'Creatinine' },
  EGFR: { target: 'eGFR' },
  UACR: { target: 'Proteinuria' },
  GLU: { target: 'Glucose' },
  HBA1C: { target: 'HbA1c' },
  LDL: { target: 'LDL' },
  HDL: { target: 'HDL' },
  TG: { target: 'TG' },
  CRP: { target: 'CRP' },
  HOMOCYSTEINE: { target: 'Homocysteine' },
  FIBRINOGEN: { target: 'Fibrinogen' },
  D_DIMER: { target: 'D_dimer' },
  TNF_ALPHA: { target: 'TNF' },
  IL6: { target: 'IL6' },
  PRL: { target: 'Prolactin' },
  // TT в складе — нг/дл, V7-референс Testosterone — нмоль/л (×0.03467).
  TT: { target: 'Testosterone', transform: (v) => v / TT_NMOL_TO_NG_DL },
  E2: { target: 'Estradiol' },
  LH: { target: 'LH' },
  FSH: { target: 'FSH' },
  TSH: { target: 'TSH' },
  FERRITIN: { target: 'Ferritin' },
  LDH: { target: 'LDH' },
  HAPTOGLOBIN: { target: 'Haptoglobin' },
  IGF1: { target: 'IGF1' },
  INS: { target: 'Insulin' },
  HOMA: { target: 'HOMA_IR' },
  HOMAIR: { target: 'HOMA_IR' },
  K: { target: 'K' },
  NA: { target: 'Na' },
  MG: { target: 'Mg' },
  BP_SYSTOLIC: { target: 'SBP' },
  BP_DIASTOLIC: { target: 'DBP' },
};

/**
 * Приводит значение к преф-единице UCUM_MAP для канонического кода.
 * Без единицы значение считается уже каноническим. Неизвестные единицы
 * не конвертируются (честно оставляем как есть).
 */
/** Приводит единицу (включая кириллицу из бланков/OCR) к латинским токенам. */
function canonUnit(unit?: string): string {
  let u = String(unit || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[μµ]/g, 'u');
  if (!u) return '';
  u = u
    .replace(/мкме/g, 'uiu')
    .replace(/мме/g, 'miu')
    .replace(/мед/g, 'miu')
    .replace(/мкг/g, 'ug')
    .replace(/мг/g, 'mg')
    .replace(/нг/g, 'ng')
    .replace(/пг/g, 'pg')
    .replace(/мл/g, 'ml')
    .replace(/мкмоль/g, 'umol')
    .replace(/ммоль/g, 'mmol')
    .replace(/нмоль/g, 'nmol')
    .replace(/пмоль/g, 'pmol')
    .replace(/моль/g, 'mol')
    .replace(/дл/g, 'dl')
    .replace(/л/g, 'l')
    .replace(/г/g, 'g')
    .replace(/ед/g, 'u')
    .replace(/ме/g, 'iu');
  return u;
}

function prefValue(key: string, value: number, unit?: string): number {
  const u = canonUnit(unit);
  if (!u) return value;
  switch (key) {
    case 'HCT':
      if (u.includes('%') || u.includes('percent')) return value;
      return value >= 0 && value <= 1 ? value * 100 : value; // доля → %
    case 'HGB':
      return u.includes('g/dl') && !u.includes('mg/dl') ? value * 10 : value;
    case 'TT':
      if (u.includes('nmol')) return value * TT_NMOL_TO_NG_DL;
      if (u.includes('ng/ml')) return value * 100;
      return value; // ng/dL
    case 'E2':
      return u.includes('pmol') ? value / 3.671 : value; // pmol/L → pg/mL (1 pg/mL = 3.671 pmol/L)
    case 'PRL':
      if (u.includes('miu/ml')) return (value * 1000) / 21.2;
      if (u.includes('miu') || u.includes('uiu')) return value / 21.2;
      return value; // ng/mL
    case 'GLU':
      return u.includes('mg/dl') ? value / 18.018 : value;
    case 'CREATININE':
      return u.includes('mg/dl') ? value * 88.42 : value;
    case 'BIL':
      return u.includes('mg/dl') ? value * 17.104 : value;
    case 'TG':
      return u.includes('mg/dl') ? value / 88.57 : value;
    case 'CHOL':
    case 'HDL':
    case 'LDL':
      return u.includes('mg/dl') ? value / 38.67 : value;
    case 'UACR':
      return u.includes('mmol') ? value * 8.84 : value;
    case 'CRP':
      return u.includes('mg/dl') ? value * 10 : value;
    case 'FIBRINOGEN':
      return u.includes('mg/dl') ? value / 100 : value;
    default:
      return value;
  }
}

/**
 * Нормализует массив анализов для V7: канонические коды склада переводятся
 * во внутренние имена V7 и единицы-каноны; уже внутренние имена не трогаются.
 */
export function normalizeV7Labs<T extends Partial<LabPoint> & { value: number }>(labs: readonly T[]): LabPoint[] {
  const out: LabPoint[] = [];
  for (const lab of labs) {
    if (!lab || !Number.isFinite(Number(lab.value))) continue;
    const rawCode = String(lab.code || lab.name || '').trim();
    if (!rawCode) continue;
    if (V7_INTERNAL_CODES.has(rawCode)) {
      out.push({ ...(lab as LabPoint), code: rawCode });
      continue;
    }
    const key = rawCode.toUpperCase().replace(/-/g, '_');
    const spec = CANON_TARGETS[key];
    if (!spec) continue;
    const pref = prefValue(key, Number(lab.value), lab.unit);
    const value = spec.transform ? spec.transform(pref) : pref;
    if (!Number.isFinite(value)) continue;
    out.push({ ...(lab as LabPoint), code: spec.target, value });
  }
  return out;
}
