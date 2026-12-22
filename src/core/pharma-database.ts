import { PharmaSubstance } from './types';
import { TESTOSTERONE_SUBS } from './pharma-db/testosterone';
import { TRENBOLONE_SUBS } from './pharma-db/trenbolone';
import { NANDROLONE_SUBS } from './pharma-db/nandrolone';
import { BOLDENONE_SUBS } from './pharma-db/boldenone';
import { PRIMOBOLAN_SUBS } from './pharma-db/primobolan';
import { ORAL_17AA_SUBS } from './pharma-db/oral-17aa';
import { SARM_SUBS } from './pharma-db/sarm';
import { PEPTIDES_GH_SUBS } from './pharma-db/peptides-gh';
import { IGF_MGF_SUBS } from './pharma-db/igf-mgf';
import { INSULIN_SUBS } from './pharma-db/insulin';
import { DROSTANOLONE_SUBS } from './pharma-db/drostanolone';
import { AUX_SUBS } from './pharma-db/glp1-aux';
import { CLASS_DEFAULTS } from './pharma-db/class-defaults';

// PED-12 (2026-12-22): значения pk.halfLifeHours и эфиров — внутренние справочные ориентиры,
// не верифицированы для дозирования и не используются планировщиком; ПКТ/ААС не дозируются.
export const PHARMA_DB: Record<string, PharmaSubstance> = {
  ...TESTOSTERONE_SUBS,
  ...TRENBOLONE_SUBS,
  ...NANDROLONE_SUBS,
  ...BOLDENONE_SUBS,
  ...PRIMOBOLAN_SUBS,
  ...ORAL_17AA_SUBS,
  ...SARM_SUBS,
  ...PEPTIDES_GH_SUBS,
  ...IGF_MGF_SUBS,
  ...INSULIN_SUBS,
  ...DROSTANOLONE_SUBS,
  ...AUX_SUBS,
};

export function getPharmaDetail(id: string): PharmaSubstance | null {
  const raw = PHARMA_DB[id];
  if (!raw) return null;
  const defaults = CLASS_DEFAULTS[raw.class];
  if (!defaults) return raw;
  const rawRange: any = raw.dosageRange;
  const defRange: any = defaults.dosageRange;
  const mergedRange = rawRange || defRange;
  // Нормализуем частоту к строке "Nx/wk" для консистентности (ранее number 2 → heterogeneous)
  let normalizedRange: any = mergedRange;
  if (mergedRange && typeof mergedRange.frequency !== 'undefined') {
    const f = mergedRange.frequency;
    const freqStr = typeof f === 'number' ? `${f}x/wk` : String(f);
    normalizedRange = { ...mergedRange, frequency: freqStr };
  }
  return {
    ...defaults,
    ...raw,
    mechanisms: Array.isArray(raw.mechanisms) && raw.mechanisms.length > 0 ? raw.mechanisms : defaults.mechanisms,
    sideEffects: Array.isArray(raw.sideEffects) && raw.sideEffects.length > 0 ? raw.sideEffects : defaults.sideEffects,
    contraindications:
      Array.isArray(raw.contraindications) && raw.contraindications.length > 0
        ? raw.contraindications
        : defaults.contraindications,
    description: raw.description || defaults.description,
    dosageRange: normalizedRange,
  };
}

export const SUBSTANCE_LIST = Object.values(PHARMA_DB);
export const SUBSTANCES_BY_CLASS: Record<string, PharmaSubstance[]> = {};
SUBSTANCE_LIST.forEach((s) => {
  if (!SUBSTANCES_BY_CLASS[s.class]) SUBSTANCES_BY_CLASS[s.class] = [];
  SUBSTANCES_BY_CLASS[s.class].push(s);
});

export const PHARMA_CLASSES = [
  'testosterone',
  'trenbolone',
  'nandrolone',
  'boldenone',
  'primobolan',
  'oral_17aa',
  'sarm',
  'peptide_ghrh',
  'peptide_ghrp',
  'igf1',
  'mgf',
  'glp1',
  'insulin',
  'gh',
  'clenbuterol',
  'thyroid',
  'drostanolone',
  'dht_inject',
  'dht_derivative',
  'peptide_gnrh',
  'peptide_fat_loss',
  'peptide_other',
] as const;

type PharmaClass = (typeof PHARMA_CLASSES)[number];
