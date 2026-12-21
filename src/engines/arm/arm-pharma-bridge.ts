/**
 * arm-pharma-bridge.ts — read-only мост ARM ↔ фарма-база (PHARMA_DB / поддержка-ПКТ).
 *
 * Инварианты:
 *  - только чтение: ничего не пишет в фарма-модуль/storage и не меняет PHARMA_DB;
 *  - не назначает и не рассчитывает дозы: числовые дозы лишь переносятся как есть
 *    (из ручного ввода/снимка курса/legacy pedDoses);
 *  - классификация — по реальным полям PHARMA_DB (`class`) и проверенной базе
 *    поддержки (`SUPPORT_DOSING`), без угадывания класса по подстроке при отсутствии
 *    совпадения; неизвестное имя → `matched:false, class:'unknown'`;
 *  - детерминированно: без системного времени и случайности; `updatedAt` приходит входом.
 */
import { PHARMA_DB } from '../../core/pharma-database';
import { SUPPORT_DOSING } from '../../data/support-dosing';
import { resolvePedAlias } from '../../data/ped-alias-map';

export type ArmPedStatus = 'none' | 'declared' | 'declined';
export type ArmPharmaPhase = 'off' | 'on_course' | 'cruise' | 'trt' | 'pct' | 'unknown';
export type ArmPedSubstanceClass = 'AAS' | 'insulin' | 'MGF' | 'IGF1' | 'GH' | 'PCT' | 'support' | 'unknown';
export type ArmPedSource = 'pharma_db' | 'course_sync' | 'manual_legacy' | 'unknown';
export type ArmCourseIntensity = 'mild' | 'moderate' | 'heavy';

export interface ArmSourceRef {
  id: string;
  title: string;
  url?: string;
  pmid?: string;
  doi?: string;
  checkedAt?: string;
  level?: string;
}

export interface ArmPedSubstance {
  id?: string;
  rawName?: string;
  displayName: string;
  class?: ArmPedSubstanceClass;
  dose?: number;
  unit?: string;
  frequency?: string;
  source: ArmPedSource;
  matched: boolean;
}

export interface ArmSupportStackItem {
  id?: string;
  name: string;
  class: 'support' | 'unknown';
  matched: boolean;
}

export interface ArmLabContext {
  labMrvMultiplier?: number;
  warnings?: string[];
  redFlags?: string[];
}

export interface ArmFemaleSafety {
  applicable: boolean;
  flags: string[];
  note?: string;
  redFlags?: string[];
  virilizationRisk?: 'none' | 'moderate' | 'high';
}

export type ArmMedicalFlag =
  'cardio_warning' | 'female_risk' | 'age_gate' | 'pct_recovery' | 'unknown_substance' | 'interaction';

export interface ArmPedContext {
  status: ArmPedStatus;
  ageGatePassed: boolean;
  phase: ArmPharmaPhase;
  phaseSource: 'user' | 'course_sync' | 'default';
  substances: ArmPedSubstance[];
  courseIntensity?: ArmCourseIntensity;
  supportStack?: ArmSupportStackItem[];
  labContext?: ArmLabContext;
  femaleSafety?: ArmFemaleSafety;
  medicalFlags: ArmMedicalFlag[];
  sources: ArmSourceRef[];
  updatedAt: string;
}

export interface ArmPharmaMatch {
  id?: string;
  displayName: string;
  class: ArmPedSubstanceClass;
  matched: boolean;
}

export interface ArmPedInputSubstance {
  id?: string | number;
  substanceId?: string;
  substance_id?: string;
  drugId?: string;
  name?: string;
  displayName?: string;
  substance?: string;
  substanceName?: string;
  rawName?: string;
  drug?: string;
  title?: string;
  class?: string;
  dose?: number | string;
  doseValue?: number | string;
  doseMg?: number | string;
  weeklyDose?: number | string;
  mgPerWeek?: number | string;
  amount?: number | string;
  unit?: string;
  doseUnit?: string;
  frequency?: string | number;
  freq?: string | number;
  source?: string;
}

export interface ArmPedRawInput {
  status?: string;
  phase?: string;
  substances?: Array<ArmPedInputSubstance | string> | null;
  courseIntensity?: string | null;
  supportStack?: Array<string | { id?: string; name?: string; class?: string; matched?: boolean }> | null;
  labContext?: ArmLabContext | null;
  female?: boolean | string | null;
  sex?: string | null;
  gender?: string | null;
  ageYears?: number | string | null;
  age?: number | string | null;
  updatedAt?: string | null;
  pedDoses?: Record<string, number> | null;
  courseSnapshot?: unknown;
  pharmaCourse?: unknown;
  pharmaSnapshot?: unknown;
  course?: unknown;
}

export interface ArmPedContextOptions {
  courseSnapshot?: unknown;
  snapshot?: unknown;
  pharmaCourse?: unknown;
  ageYears?: number | string;
  age?: number | string;
  updatedAt?: string;
  [key: string]: unknown;
}

export interface ArmLinkedCourseSnapshot {
  phase?: ArmPharmaPhase;
  phaseSource: 'course_sync' | 'default';
  substances: ArmPedSubstance[];
  supportStack?: ArmSupportStackItem[];
  courseIntensity?: ArmCourseIntensity;
  labContext?: ArmLabContext;
  updatedAt?: string;
}

export interface ArmPedDraft {
  status: ArmPedStatus;
  phase: ArmPharmaPhase;
  phaseSource: 'user' | 'course_sync' | 'default';
  substances: ArmPedSubstance[];
  courseIntensity?: ArmCourseIntensity;
  supportStack?: ArmSupportStackItem[];
  labContext?: ArmLabContext;
  updatedAt: string;
  ageYears?: number;
  female: boolean;
}

export interface ArmLegacyMigrationResult {
  substances: ArmPedSubstance[];
  courseIntensity?: ArmCourseIntensity;
  warnings: string[];
}

export interface ArmPharmaRecord {
  id: string;
  displayName: string;
  class: ArmPedSubstanceClass;
  rawClass: string;
  esters: string[];
  origin: 'pharma_db' | 'support';
}

/* ─────────────────────────── нормализация и индексы ─────────────────────────── */

/** Канонизация названия/алиаса: lower, ё→е, пробелы/пунктуация → `_`. */
export function normalizePedSubstanceName(name: string): string {
  const raw = String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
  const collapsed = raw
    .replace(/[\s\-–—_/\\.,;:()[\]{}«»"'`]+/g, '_')
    .replace(/[^a-zа-я0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return collapsed;
}

const AAS_PHARMA_CLASSES: Record<string, ArmPedSubstanceClass> = {
  testosterone: 'AAS',
  trenbolone: 'AAS',
  nandrolone: 'AAS',
  boldenone: 'AAS',
  primobolan: 'AAS',
  oral_17aa: 'AAS',
  drostanolone: 'AAS',
  dht_inject: 'AAS',
  dht_derivative: 'AAS',
  sarm: 'AAS',
  insulin: 'insulin',
  mgf: 'MGF',
  igf1: 'IGF1',
  gh: 'GH',
  peptide_ghrh: 'GH',
  peptide_ghrp: 'GH',
};

function armClassFromPharmaClass(rawClass: unknown): ArmPedSubstanceClass {
  const c = String(rawClass ?? '')
    .trim()
    .toLowerCase();
  return AAS_PHARMA_CLASSES[c] ?? 'support';
}

const PCT_SUPPORT_IDS = new Set(['tamoxifen', 'clomiphene', 'clomifene', 'enclomiphene', 'clomid', 'hcg']);

/** Локальные англоязычные/legacy-алиасы (дополняют resolvePedAlias). */
const PHARMA_LOCAL_ALIASES: Record<string, string> = {
  test: 'test_enan',
  testosterone: 'test_enan',
  test_e: 'test_enan',
  test_enan: 'test_enan',
  test_enanthate: 'test_enan',
  testosterone_enan: 'test_enan',
  testosterone_enanthate: 'test_enan',
  test_p: 'test_prop',
  test_prop: 'test_prop',
  test_propionate: 'test_prop',
  testosterone_propionate: 'test_prop',
  test_c: 'test_cyp',
  test_cyp: 'test_cyp',
  test_cypionate: 'test_cyp',
  testosterone_cypionate: 'test_cyp',
  test_und: 'test_undec',
  test_undec: 'test_undec',
  test_undecanoate: 'test_undec',
  testosterone_undecanoate: 'test_undec',
  test_susp: 'test_susp',
  test_suspension: 'test_susp',
  testosterone_suspension: 'test_susp',
  sust: 'sustanon',
  sustanon_250: 'sustanon',
  tren: 'tren_enan',
  trenbolone: 'tren_enan',
  tren_e: 'tren_enan',
  tren_enan: 'tren_enan',
  trenbolone_enan: 'tren_enan',
  trenbolone_enanthate: 'tren_enan',
  tren_a: 'tren_acet',
  tren_ace: 'tren_acet',
  tren_acet: 'tren_acet',
  tren_acetate: 'tren_acet',
  trenbolone_acetate: 'tren_acet',
  tren_hex: 'tren_hex',
  parabolan: 'tren_hex',
  trenbolone_hexahydrobenzylcarbonate: 'tren_hex',
  nandrolone: 'deca',
  nandrolone_decanoate: 'deca',
  nandrolone_deca: 'deca',
  nandrolone_phenylpropionate: 'npp',
  npp: 'npp',
  boldenone: 'bold_undec',
  bold_u: 'bold_undec',
  bold_und: 'bold_undec',
  bold_undec: 'bold_undec',
  boldenone_undecylenate: 'bold_undec',
  bold_undecylenate: 'bold_undec',
  eq: 'bold_undec',
  equipoise: 'bold_undec',
  primobolan: 'prim_enan',
  prim: 'prim_enan',
  methenolone: 'prim_enan',
  methenolone_enanthate: 'prim_enan',
  methenolone_enan: 'prim_enan',
  masteron: 'drostanolone_prop',
  mast: 'drostanolone_prop',
  drostanolone: 'drostanolone_prop',
  drostanolone_prop: 'drostanolone_prop',
  masteron_prop: 'drostanolone_prop',
  drostanolone_propionate: 'drostanolone_prop',
  winstrol: 'stan',
  winny: 'stan',
  stanozolol: 'stan',
  anavar: 'oxan',
  oxandrolone: 'oxan',
  dbol: 'methand',
  dianabol: 'methand',
  methandienone: 'methand',
  methandrostenolone: 'methand',
  anadrol: 'anadrol',
  oxymetholone: 'anadrol',
  oxy: 'anadrol',
  turinabol: 'trena',
  tbol: 'trena',
  chlorodehydromethyltestosterone: 'trena',
  halotestin: 'halo',
  fluoxymesterone: 'halo',
  superdrol: 'superdrol',
  sdrol: 'superdrol',
  proviron: 'mesterolone',
  provir: 'mesterolone',
  gh: 'hgh',
  hgh: 'hgh',
  somatropin: 'hgh',
  somatotropin: 'hgh',
  growth_hormone: 'hgh',
  igf1: 'igf1_lr3',
  igf_1: 'igf1_lr3',
  igf: 'igf1_lr3',
  igf_lr3: 'igf1_lr3',
  igf1_lr3: 'igf1_lr3',
  igf1_des: 'igf1_des',
  mgf: 'mgf',
  peg_mgf: 'mgf',
  insulin: 'ins_short',
  ins: 'ins_short',
  ins_rapid: 'ins_short',
  humalog: 'ins_short',
  novorapid: 'ins_aspart',
  insulin_aspart: 'ins_aspart',
  lantus: 'ins_long',
  insulin_glargine: 'ins_long',
  glargine: 'ins_long',
  levemir: 'ins_detemir',
  insulin_detemir: 'ins_detemir',
  mk2866: 'ostarine',
  enobosarm: 'ostarine',
  ligandrol: 'lgd',
  lgd4033: 'lgd',
  testolone: 'rad140',
  cjc: 'cjc1295',
};

const SUPPORT_LOCAL_ALIASES: Record<string, string> = {
  clomid: 'clomiphene',
  clomid_citrate: 'clomiphene',
  tamox: 'tamoxifen',
  nolvadex: 'tamoxifen',
  tamoxifen_citrate: 'tamoxifen',
  clomi: 'clomiphene',
  pharma_clomiphene: 'clomiphene',
  pharma_enclomiphene: 'enclomiphene',
  pharma_anastrozole: 'anastrozole',
  pharma_cabergoline: 'cabergoline',
  pharma_hcg: 'hcg',
  hcg: 'hcg',
  хгч: 'hcg',
  анастрозол: 'anastrozole',
  летрозол: 'letrozole',
  тамоксифен: 'tamoxifen',
  кломифен: 'clomiphene',
  кломифена_цитрат: 'clomiphene',
  энкломифен: 'enclomiphene',
  каберголин: 'cabergoline',
  туда: 'tudca',
  tudca: 'tudca',
  nac: 'nac',
  магний: 'magnesium',
  цинк: 'zinc',
  витамин_d3: 'vitamin_d3',
};

/** Убирает хвост вида `_500`, `_250_mg`, `_200мг` для повторной попытки сопоставления. */
function stripDoseTail(normalized: string): string {
  return normalized.replace(/(?:_\d+(?:[.,]\d+)?(?:_(?:мг|mg|мкг|mcg|ме|iu|мл|ml|ед))?)+$/i, '').replace(/_+$/g, '');
}

function buildIndexes(): {
  pharmaByKey: Map<string, string>;
  supportByKey: Map<string, string>;
  records: Map<string, ArmPharmaRecord>;
  supportRecords: Map<string, ArmPharmaRecord>;
} {
  const pharmaByKey = new Map<string, string>();
  const supportByKey = new Map<string, string>();
  const records = new Map<string, ArmPharmaRecord>();
  const supportRecords = new Map<string, ArmPharmaRecord>();

  try {
    for (const [key, value] of Object.entries(PHARMA_DB)) {
      if (!value || typeof value !== 'object') continue;
      const v = value as unknown as Record<string, unknown>;
      const id = String(v.id ?? key ?? '').trim();
      if (!id) continue;
      const displayName = String(v.name ?? id).trim() || id;
      const rawClass = String(v.class ?? '');
      const esters = Array.isArray(v.esters) ? v.esters.map((e) => String(e).toLowerCase()) : [];
      const rec: ArmPharmaRecord = {
        id,
        displayName,
        class: armClassFromPharmaClass(rawClass),
        rawClass: rawClass.toLowerCase(),
        esters,
        origin: 'pharma_db',
      };
      records.set(id, rec);
      pharmaByKey.set(normalizePedSubstanceName(id), id);
      pharmaByKey.set(normalizePedSubstanceName(displayName), id);
    }
  } catch {
    /* повреждённая база не должна ронять мост */
  }

  try {
    for (const [key, value] of Object.entries(SUPPORT_DOSING)) {
      if (!value || typeof value !== 'object') continue;
      const v = value as unknown as Record<string, unknown>;
      const id = String(v.id ?? key ?? '').trim();
      if (!id) continue;
      const displayName = String(v.nameRu ?? v.name ?? id).trim() || String(v.name ?? id).trim() || id;
      const name = String(v.name ?? '').trim();
      const isPct = PCT_SUPPORT_IDS.has(normalizePedSubstanceName(id)) || PCT_SUPPORT_IDS.has(id.toLowerCase());
      const rec: ArmPharmaRecord = {
        id,
        displayName,
        class: isPct ? 'PCT' : 'support',
        rawClass: String(v.category ?? 'support'),
        esters: [],
        origin: 'support',
      };
      supportRecords.set(id, rec);
      supportByKey.set(normalizePedSubstanceName(id), id);
      supportByKey.set(normalizePedSubstanceName(displayName), id);
      if (name) supportByKey.set(normalizePedSubstanceName(name), id);
    }
  } catch {
    /* повреждённая база поддержки не должна ронять мост */
  }

  return { pharmaByKey, supportByKey, records, supportRecords };
}

const INDEXES = buildIndexes();

const DEFAULT_BY_CLASS: Record<string, string> = {
  testosterone: 'test_enan',
  trenbolone: 'tren_enan',
  nandrolone: 'deca',
  boldenone: 'bold_undec',
  primobolan: 'prim_enan',
  drostanolone: 'drostanolone_prop',
};

const CLASS_ROOTS: Array<{ root: string; pharmaClass: string; defaultId: string }> = [
  { root: 'testosterone', pharmaClass: 'testosterone', defaultId: 'test_enan' },
  { root: 'тестостерон', pharmaClass: 'testosterone', defaultId: 'test_enan' },
  { root: 'trenbolone', pharmaClass: 'trenbolone', defaultId: 'tren_enan' },
  { root: 'тренболон', pharmaClass: 'trenbolone', defaultId: 'tren_enan' },
  { root: 'nandrolone', pharmaClass: 'nandrolone', defaultId: 'deca' },
  { root: 'нандролон', pharmaClass: 'nandrolone', defaultId: 'deca' },
  { root: 'boldenone', pharmaClass: 'boldenone', defaultId: 'bold_undec' },
  { root: 'болденон', pharmaClass: 'boldenone', defaultId: 'bold_undec' },
  { root: 'primobolan', pharmaClass: 'primobolan', defaultId: 'prim_enan' },
  { root: 'примоболан', pharmaClass: 'primobolan', defaultId: 'prim_enan' },
  { root: 'methenolone', pharmaClass: 'primobolan', defaultId: 'prim_enan' },
  { root: 'метенолон', pharmaClass: 'primobolan', defaultId: 'prim_enan' },
  { root: 'drostanolone', pharmaClass: 'drostanolone', defaultId: 'drostanolone_prop' },
  { root: 'дростанолон', pharmaClass: 'drostanolone', defaultId: 'drostanolone_prop' },
  { root: 'masteron', pharmaClass: 'drostanolone', defaultId: 'drostanolone_prop' },
  { root: 'мастерон', pharmaClass: 'drostanolone', defaultId: 'drostanolone_prop' },
];

const ESTER_TOKENS: Record<string, string> = {
  enanthate: 'enanthate',
  enanth: 'enanthate',
  энантат: 'enanthate',
  acetate: 'acetate',
  acet: 'acetate',
  ацетат: 'acetate',
  propionate: 'propionate',
  propion: 'propionate',
  пропионат: 'propionate',
  cypionate: 'cypionate',
  cypion: 'cypionate',
  ципионат: 'cypionate',
  undecanoate: 'undecanoate',
  ундеканоат: 'undecanoate',
  undecylenate: 'undecylenate',
  ундециленат: 'undecylenate',
  decanoate: 'decanoate',
  деканоат: 'decanoate',
  phenylpropionate: 'phenylpropionate',
  фенилпропионат: 'phenylpropionate',
  hexahydrobenzylcarbonate: 'hexahydrobenzylcarbonate',
  гексагидробензилкарбонат: 'hexahydrobenzylcarbonate',
};

function findPharmaRecordByClassEster(normalized: string): ArmPharmaRecord | null {
  if (!normalized) return null;
  for (const { root, pharmaClass, defaultId } of CLASS_ROOTS) {
    if (!normalized.includes(root)) continue;
    const esterToken = Object.keys(ESTER_TOKENS).find((tok) => normalized.includes(tok));
    const ester = esterToken ? ESTER_TOKENS[esterToken] : '';
    const entries = Array.from(INDEXES.records.values()).filter((r) => r.rawClass === pharmaClass);
    if (ester) {
      const byEster = entries.find((r) => r.esters.includes(ester));
      if (byEster) return byEster;
      const byIdPart = entries.find((r) => normalizePedSubstanceName(r.id).includes(ester.slice(0, 4)));
      if (byIdPart) return byIdPart;
    }
    const fallback = INDEXES.records.get(defaultId) ?? entries[0];
    if (fallback) return fallback;
  }
  return null;
}

function findContainedRecord(normalized: string): ArmPharmaRecord | null {
  if (!normalized || normalized.length < 4) return null;
  const candidates: Array<{ key: string; id: string; kind: 'pharma' | 'support' }> = [];
  for (const [key, id] of INDEXES.pharmaByKey) {
    if (key.length >= 4) candidates.push({ key, id, kind: 'pharma' });
  }
  for (const [key, id] of INDEXES.supportByKey) {
    if (key.length >= 4) candidates.push({ key, id, kind: 'support' });
  }
  candidates.sort((a, b) => b.key.length - a.key.length);
  for (const c of candidates) {
    if (normalized.includes(c.key) || c.key.includes(normalized)) {
      return c.kind === 'pharma' ? (INDEXES.records.get(c.id) ?? null) : (INDEXES.supportRecords.get(c.id) ?? null);
    }
  }
  return null;
}

function lookupRecord(normalized: string): ArmPharmaRecord | null {
  if (!normalized) return null;

  const directPharmaId = INDEXES.pharmaByKey.get(normalized);
  if (directPharmaId) return INDEXES.records.get(directPharmaId) ?? null;

  const directSupportId = INDEXES.supportByKey.get(normalized);
  if (directSupportId) return INDEXES.supportRecords.get(directSupportId) ?? null;

  const localPharma = PHARMA_LOCAL_ALIASES[normalized];
  if (localPharma) {
    const rec = INDEXES.records.get(localPharma);
    if (rec) return rec;
  }
  const localSupport = SUPPORT_LOCAL_ALIASES[normalized];
  if (localSupport) {
    const rec = INDEXES.supportRecords.get(localSupport);
    if (rec) return rec;
  }

  try {
    const resolved = resolvePedAlias(normalized);
    if (resolved && resolved !== normalized) {
      const rec = INDEXES.records.get(resolved);
      if (rec) return rec;
      const keyHit = INDEXES.pharmaByKey.get(resolved);
      if (keyHit) return INDEXES.records.get(keyHit) ?? null;
    }
  } catch {
    /* alias-map недоступен — идём дальше по локальным алиасам */
  }

  const byClassEster = findPharmaRecordByClassEster(normalized);
  if (byClassEster) return byClassEster;

  const contained = findContainedRecord(normalized);
  if (contained) return contained;

  return null;
}

/** Ищет вещество в PHARMA_DB (ААС/пептиды/инсулин/ГР) и базе поддержки/ПКТ. Read-only. */
export function matchPharmaSubstance(name: unknown): ArmPharmaMatch {
  const raw = typeof name === 'string' ? name : name == null ? '' : String(name);
  const trimmed = raw.trim();
  if (!trimmed) {
    return { displayName: '', class: 'unknown', matched: false };
  }
  const normalized = normalizePedSubstanceName(trimmed);
  let rec = lookupRecord(normalized);
  if (!rec) {
    const stripped = stripDoseTail(normalized);
    if (stripped && stripped !== normalized) rec = lookupRecord(stripped);
  }
  if (!rec) {
    return { displayName: trimmed, class: 'unknown', matched: false };
  }
  return {
    id: rec.id,
    displayName: rec.displayName,
    class: rec.class,
    matched: true,
  };
}

/* ─────────────────────────── фазовые/форматные нормализаторы ─────────────────────────── */

export function normalizeArmPharmaPhase(rawPhase?: unknown): ArmPharmaPhase {
  const s = normalizePedSubstanceName(typeof rawPhase === 'string' ? rawPhase : String(rawPhase ?? ''));
  if (!s) return 'unknown';
  if (['off', 'none', 'natural', 'natur', 'natty', 'чистый', 'натурал', 'нет', 'baseline', 'clean'].includes(s)) {
    return 'off';
  }
  if (
    ['on_course', 'oncourse', 'course', 'blast', 'on', 'active', 'курс', 'бласт', 'blast_cruise', 'цикл'].includes(s)
  ) {
    return 'on_course';
  }
  if (['cruise', 'bridge', 'круиз', 'мост', 'maintenance', 'поддержка'].includes(s)) return 'cruise';
  if (['trt', 'hrt', 'гзт', 'testosterone_replacement', 'заместительная_терапия'].includes(s)) return 'trt';
  if (['pct', 'пкт', 'recovery', 'восстановление', 'post_cycle'].includes(s)) return 'pct';
  return 'unknown';
}

export function normalizeArmCourseIntensity(raw?: unknown): ArmCourseIntensity | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (s === 'mild' || s === 'moderate' || s === 'heavy') return s;
  return undefined;
}

function normalizeArmPedStatus(raw: unknown): ArmPedStatus | null {
  if (typeof raw !== 'string') return null;
  const s = normalizePedSubstanceName(raw);
  if (!s) return null;
  if (['none', 'no', 'нет', 'не_принимаю', 'nothing'].includes(s)) return 'none';
  if (['declined', 'refused', 'skip', 'отказ', 'не_хочу_отвечать'].includes(s)) return 'declined';
  if (['declared', 'yes', 'да', 'принимаю', 'active'].includes(s)) return 'declared';
  return null;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function firstString(...vals: unknown[]): string | undefined {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

function toFiniteNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string') {
    const t = v.trim().replace(',', '.');
    if (!t) return undefined;
    const cleaned = t.replace(/[^0-9.+-]/g, '');
    if (!/\d/.test(cleaned)) return undefined;
    const normalizedNum = Number(cleaned);
    return Number.isFinite(normalizedNum) ? normalizedNum : undefined;
  }
  return undefined;
}

function normalizeExplicitClass(raw: unknown): ArmPedSubstanceClass | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = normalizePedSubstanceName(raw);
  if (!s) return undefined;
  if (s === 'aas' || s === 'steroid' || s === 'анаболик' || s === 'аас' || s.startsWith('aas_')) return 'AAS';
  if (s === 'insulin' || s === 'инсулин') return 'insulin';
  if (s === 'mgf' || s === 'мгф') return 'MGF';
  if (s === 'igf1' || s === 'igf_1' || s === 'igf' || s === 'ифр1') return 'IGF1';
  if (s === 'gh' || s === 'hgh' || s === 'гр' || s === 'соматропин') return 'GH';
  if (s === 'pct' || s === 'пкт') return 'PCT';
  if (s === 'support' || s === 'поддержка' || s === 'supp') return 'support';
  if (s === 'unknown' || s === 'неизвестно') return 'unknown';
  return undefined;
}

function normalizeFemale(raw: Record<string, unknown>, opts: Record<string, unknown>): boolean {
  const v = raw.female ?? raw.sex ?? raw.gender ?? opts.female ?? opts.sex ?? opts.gender;
  if (v === true) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'female' || s === 'f' || s === 'ж' || s === 'женский' || s === 'woman';
  }
  return false;
}

function sanitizeLabContext(raw: unknown): ArmLabContext | undefined {
  const r = asRecord(raw);
  if (!r) return undefined;
  const out: ArmLabContext = {};
  const mult = toFiniteNumber(r.labMrvMultiplier);
  if (mult != null) out.labMrvMultiplier = mult;
  if (Array.isArray(r.warnings)) {
    const warnings = r.warnings.map((x) => (typeof x === 'string' ? x.trim() : '')).filter((x) => x !== '');
    if (warnings.length) out.warnings = warnings;
  }
  if (Array.isArray(r.redFlags)) {
    const redFlags = r.redFlags.map((x) => (typeof x === 'string' ? x.trim() : '')).filter((x) => x !== '');
    if (redFlags.length) out.redFlags = redFlags;
  }
  return Object.keys(out).length ? out : undefined;
}

/* ─────────────────────────── разбор записей ─────────────────────────── */

function candidateNames(entry: ArmPedInputSubstance | Record<string, unknown>): string[] {
  const r = asRecord(entry);
  if (!r) return [];
  const vals: unknown[] = [
    r.name,
    r.displayName,
    r.substanceName,
    r.substance,
    r.drug,
    r.title,
    r.id,
    r.substanceId,
    r.substance_id,
    r.drugId,
    r.rawName,
  ];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of vals) {
    if (typeof v !== 'string') continue;
    const t = v.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

function matchEntry(entry: ArmPedInputSubstance | string): {
  match: ArmPharmaMatch;
  rawName: string;
  idHint?: string;
} {
  if (typeof entry === 'string') {
    const rawName = entry.trim();
    return { match: matchPharmaSubstance(rawName), rawName };
  }
  const r = asRecord(entry);
  if (!r) return { match: { displayName: '', class: 'unknown', matched: false }, rawName: '' };
  const names = candidateNames(r);
  if (!names.length) return { match: { displayName: '', class: 'unknown', matched: false }, rawName: '' };
  let first: ArmPharmaMatch | null = null;
  let firstRaw = names[0];
  for (const n of names) {
    const m = matchPharmaSubstance(n);
    if (!first) {
      first = m;
      firstRaw = n;
    }
    if (m.matched) {
      const rawName = firstString(r.rawName, r.name, r.displayName, n) ?? n;
      return { match: m, rawName, idHint: typeof r.id === 'string' ? r.id : undefined };
    }
  }
  const rawName = firstString(r.rawName, r.name, r.displayName, firstRaw) ?? firstRaw;
  return {
    match: first ?? { displayName: rawName, class: 'unknown', matched: false },
    rawName,
    idHint: typeof r.id === 'string' ? r.id : undefined,
  };
}

function normalizeSource(raw: unknown): ArmPedSource | undefined {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (s === 'pharma_db' || s === 'course_sync' || s === 'manual_legacy' || s === 'unknown') return s;
  return undefined;
}

function extractDose(r: Record<string, unknown> | null): number | undefined {
  if (!r) return undefined;
  const raw = r.dose ?? r.doseValue ?? r.doseMg ?? r.weeklyDose ?? r.mgPerWeek ?? r.amount;
  const n = toFiniteNumber(raw);
  if (n == null || n < 0) return undefined;
  return n;
}

function extractUnit(r: Record<string, unknown> | null): string | undefined {
  if (!r) return undefined;
  return firstString(r.unit, r.doseUnit);
}

function extractFrequency(r: Record<string, unknown> | null): string | undefined {
  if (!r) return undefined;
  const f = r.frequency ?? r.freq;
  if (typeof f === 'string' && f.trim()) return f.trim();
  if (typeof f === 'number' && Number.isFinite(f)) return String(f);
  return undefined;
}

function mapInputSubstance(
  entry: ArmPedInputSubstance | string,
  sourceMode: { matched: ArmPedSource; unmatched: ArmPedSource },
): ArmPedSubstance | null {
  const { match, rawName } = matchEntry(entry);
  if (!rawName && !match.matched) return null;
  const r = asRecord(entry);
  const explicitClass = normalizeExplicitClass(r?.class);
  const id = match.id;
  const displayName = match.matched ? match.displayName : rawName;
  const cls: ArmPedSubstanceClass = match.matched ? match.class : (explicitClass ?? 'unknown');
  const explicitSource = normalizeSource(r?.source);
  const source = match.matched
    ? sourceMode.matched
    : explicitSource === 'manual_legacy'
      ? explicitSource
      : sourceMode.unmatched;
  const dose = extractDose(r);
  const unit = extractUnit(r);
  const frequency = extractFrequency(r);
  const out: ArmPedSubstance = {
    ...(id ? { id } : {}),
    ...(rawName ? { rawName } : {}),
    displayName,
    class: cls,
    ...(dose != null ? { dose } : {}),
    ...(unit ? { unit } : {}),
    ...(frequency ? { frequency } : {}),
    source: explicitSource === 'manual_legacy' && !match.matched ? 'manual_legacy' : source,
    matched: match.matched,
  };
  return out;
}

function normalizeSupportStack(raw: unknown, sourceNameFallback = 'unknown'): ArmSupportStackItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ArmSupportStackItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const r = asRecord(item);
    const rawName = typeof item === 'string' ? item.trim() : (firstString(r?.name, r?.id, r?.displayName) ?? '');
    if (!rawName) continue;
    const m = matchPharmaSubstance(rawName);
    const supportMatched = m.matched && (m.class === 'support' || m.class === 'PCT');
    const key = supportMatched && m.id ? `id:${m.id}` : `n:${normalizePedSubstanceName(rawName)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name = supportMatched ? m.displayName : rawName || sourceNameFallback;
    out.push({
      ...(supportMatched && m.id ? { id: m.id } : {}),
      name,
      class: supportMatched ? 'support' : 'unknown',
      matched: supportMatched,
    });
  }
  return out;
}

/* ─────────────────────────── legacy-миграция ─────────────────────────── */

/**
 * Миграция старых `pedDoses` ARM (ключи test_e/tren_a/bold_u и др.) в `substances`.
 * Ключи не теряются: неизвестные остаются с `matched:false, class:'unknown'`,
 * некорректные дозы — без `dose` + предупреждение. Source: `manual_legacy`.
 */
export function migrateLegacyArmPedDoses(
  pedDoses?: Record<string, number> | null,
  courseIntensity?: unknown,
): ArmLegacyMigrationResult {
  const warnings: string[] = [];
  const intensity = normalizeArmCourseIntensity(courseIntensity);
  if (courseIntensity != null && String(courseIntensity).trim() !== '' && intensity == null) {
    warnings.push(
      `courseIntensity «${String(courseIntensity)}» не распознан — не перенесён (ожидается mild/moderate/heavy).`,
    );
  }
  const raw = asRecord(pedDoses);
  if (!raw) return { substances: [], ...(intensity ? { courseIntensity: intensity } : {}), warnings };
  const substances: ArmPedSubstance[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const rawKey = String(key ?? '').trim();
    if (!rawKey) continue;
    const match = matchPharmaSubstance(rawKey);
    let dose: number | undefined;
    if (typeof value === 'number') {
      if (Number.isFinite(value) && value >= 0) dose = value;
      else warnings.push(`Доза «${rawKey}» не число/отрицательная — перенесена без дозы.`);
    } else if (typeof value === 'string' && value.trim() !== '') {
      const n = toFiniteNumber(value);
      if (n != null && n >= 0) dose = n;
      else warnings.push(`Доза «${rawKey}» не число/отрицательная — перенесена без дозы.`);
    } else if (value != null) {
      warnings.push(`Доза «${rawKey}» не число — перенесена без дозы.`);
    }
    const explicit = asRecord(value);
    const explicitClass = normalizeExplicitClass(explicit?.class);
    substances.push({
      ...(match.id ? { id: match.id } : {}),
      rawName: rawKey,
      displayName: match.matched ? match.displayName : rawKey,
      class: match.matched ? match.class : (explicitClass ?? 'unknown'),
      ...(dose != null ? { dose } : {}),
      source: 'manual_legacy',
      matched: match.matched,
    });
  }
  return {
    substances,
    ...(intensity ? { courseIntensity: intensity } : {}),
    warnings,
  };
}

/* ─────────────────────────── снимок курса (read-only) ─────────────────────────── */

function looksLikeSnapshot(v: unknown): boolean {
  const r = asRecord(v);
  if (!r) return false;
  return ['substances', 'entries', 'items', 'activeSubstances', 'drugs', 'stack', 'phase', 'onCourse'].some(
    (k) => k in r,
  );
}

/** Read-only разбор снимка фарма-курса: имена/фазы/дозы как есть, без записи. */
export function linkPharmaCourseSnapshot(snapshot: unknown, _opts?: unknown): ArmLinkedCourseSnapshot {
  const empty: ArmLinkedCourseSnapshot = { phaseSource: 'default', substances: [] };
  const r = asRecord(snapshot);
  if (!r) return empty;
  const nested = asRecord(r.course);

  const rawPhase = firstString(r.phase, nested?.phase);
  let phase: ArmPharmaPhase | undefined;
  if (rawPhase) {
    phase = normalizeArmPharmaPhase(rawPhase);
  } else if (typeof r.onCourse === 'boolean') {
    phase = r.onCourse ? 'on_course' : 'off';
  } else if (typeof nested?.onCourse === 'boolean') {
    phase = nested.onCourse ? 'on_course' : 'off';
  }

  const entriesCandidates: unknown[] = [
    r.substances,
    r.entries,
    r.items,
    r.activeSubstances,
    r.drugs,
    r.stack,
    nested?.substances,
    nested?.entries,
    nested?.items,
  ];
  const entriesRaw = entriesCandidates.find((x) => Array.isArray(x)) as unknown[] | undefined;
  const substances: ArmPedSubstance[] = [];
  if (Array.isArray(entriesRaw)) {
    for (const e of entriesRaw) {
      const mapped = mapInputSubstance(e as ArmPedInputSubstance | string, {
        matched: 'course_sync',
        unmatched: 'course_sync',
      });
      if (mapped) substances.push(mapped);
    }
  }

  const courseIntensity =
    normalizeArmCourseIntensity(r.courseIntensity) ?? normalizeArmCourseIntensity(nested?.courseIntensity);
  const labContext = sanitizeLabContext(r.labContext ?? nested?.labContext);
  const supportStackRaw = r.supportStack ?? nested?.supportStack;
  const supportStack = Array.isArray(supportStackRaw) ? normalizeSupportStack(supportStackRaw) : undefined;
  const updatedAt = firstString(r.updatedAt, nested?.updatedAt);

  return {
    ...(phase ? { phase } : {}),
    phaseSource: phase ? 'course_sync' : 'default',
    substances,
    ...(supportStack && supportStack.length ? { supportStack } : {}),
    ...(courseIntensity ? { courseIntensity } : {}),
    ...(labContext ? { labContext } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

function pickSnapshot(raw: Record<string, unknown>, opts: Record<string, unknown>): unknown {
  const direct = [
    raw.courseSnapshot,
    raw.pharmaCourse,
    raw.pharmaSnapshot,
    opts.courseSnapshot,
    opts.snapshot,
    opts.pharmaCourse,
  ];
  for (const d of direct) {
    if (d != null) return d;
  }
  if (
    opts &&
    !('courseSnapshot' in opts) &&
    !('snapshot' in opts) &&
    !('ageYears' in opts) &&
    !('age' in opts) &&
    !('updatedAt' in opts) &&
    looksLikeSnapshot(opts)
  ) {
    return opts;
  }
  if (raw.course != null && looksLikeSnapshot(raw.course)) return raw.course;
  return null;
}

/* ─────────────────────────── сборка черновика контекста ─────────────────────────── */

function dedupeKey(s: ArmPedSubstance): string {
  return s.id ? `id:${s.id}` : `n:${normalizePedSubstanceName(s.rawName || s.displayName)}`;
}

function mergeSubstances(primary: ArmPedSubstance[], extra: ArmPedSubstance[]): ArmPedSubstance[] {
  const out = [...primary];
  const seen = new Set(primary.map(dedupeKey));
  for (const s of extra) {
    const key = dedupeKey(s);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

/**
 * Нормализация входа ARM-ПЭД: ручной ввод + опциональный снимок фарма-курса
 * (read-only) + legacy `pedDoses`. Возвращает черновик без побочных эффектов.
 */
export function buildArmPedContextFromPharma(
  raw?: ArmPedRawInput | null,
  opts?: ArmPedContextOptions | null,
): ArmPedDraft {
  const r = asRecord(raw) ?? {};
  const o = asRecord(opts) ?? {};
  const snapshot = pickSnapshot(r, o);
  const linked = linkPharmaCourseSnapshot(snapshot);

  const rawPhaseStr = firstString(r.phase);
  let phase: ArmPharmaPhase;
  let phaseSource: 'user' | 'course_sync' | 'default';
  if (rawPhaseStr) {
    phase = normalizeArmPharmaPhase(rawPhaseStr);
    phaseSource = 'user';
  } else if (linked.phase) {
    phase = linked.phase;
    phaseSource = 'course_sync';
  } else {
    phase = 'unknown';
    phaseSource = 'default';
  }

  let substances: ArmPedSubstance[] = [];
  if (Array.isArray(r.substances)) {
    for (const entry of r.substances) {
      const mapped = mapInputSubstance(entry as ArmPedInputSubstance | string, {
        matched: 'pharma_db',
        unmatched: 'unknown',
      });
      if (mapped) substances.push(mapped);
    }
  }
  if (linked.substances.length) {
    substances = substances.length === 0 ? [...linked.substances] : mergeSubstances(substances, linked.substances);
  }

  let legacyIntensity: ArmCourseIntensity | undefined;
  if (r.pedDoses && typeof r.pedDoses === 'object' && !Array.isArray(r.pedDoses)) {
    const migrated = migrateLegacyArmPedDoses(
      r.pedDoses as Record<string, number>,
      r.courseIntensity ?? linked.courseIntensity,
    );
    legacyIntensity = migrated.courseIntensity;
    substances = mergeSubstances(substances, migrated.substances);
  }

  const supportRaw: Array<string | { id?: string; name?: string }> = [];
  if (Array.isArray(r.supportStack)) {
    for (const item of r.supportStack) supportRaw.push(item);
  }
  if (Array.isArray(linked.supportStack)) {
    for (const item of linked.supportStack) {
      supportRaw.push({ id: item.id, name: item.name });
    }
  }
  const supportStack = supportRaw.length ? normalizeSupportStack(supportRaw) : undefined;

  const courseIntensity = normalizeArmCourseIntensity(r.courseIntensity) ?? linked.courseIntensity ?? legacyIntensity;

  const labContext = sanitizeLabContext(r.labContext) ?? linked.labContext;

  const updatedAt = firstString(r.updatedAt, o.updatedAt, linked.updatedAt) ?? '';

  const ageRaw = r.ageYears ?? r.age ?? o.ageYears ?? o.age;
  const ageNum = toFiniteNumber(ageRaw);
  const ageYears = ageNum != null && ageNum >= 0 ? ageNum : undefined;

  const female = normalizeFemale(r, o);

  const explicitStatus = normalizeArmPedStatus(r.status);
  let status: ArmPedStatus;
  if (explicitStatus) {
    status = explicitStatus;
  } else if (
    substances.length > 0 ||
    (supportStack && supportStack.length > 0) ||
    phase === 'on_course' ||
    phase === 'cruise' ||
    phase === 'trt' ||
    phase === 'pct'
  ) {
    status = 'declared';
  } else {
    status = 'none';
  }

  if (status === 'none' || status === 'declined') {
    substances = [];
    if (!rawPhaseStr) {
      phase = status === 'none' ? 'off' : 'unknown';
      phaseSource = 'default';
    }
    if (status === 'none' && !rawPhaseStr) {
      phase = 'off';
      phaseSource = 'default';
    }
    return {
      status,
      phase,
      phaseSource,
      substances: [],
      updatedAt,
      ...(ageYears != null ? { ageYears } : {}),
      female,
    };
  }

  if (!rawPhaseStr && !linked.phase) {
    phaseSource = 'default';
  }

  return {
    status,
    phase,
    phaseSource,
    substances,
    ...(courseIntensity ? { courseIntensity } : {}),
    ...(supportStack && supportStack.length ? { supportStack } : {}),
    ...(labContext ? { labContext } : {}),
    updatedAt,
    ...(ageYears != null ? { ageYears } : {}),
    female,
  };
}
