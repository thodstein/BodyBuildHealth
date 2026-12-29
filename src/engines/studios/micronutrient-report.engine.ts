/**
 * micronutrient-report.engine.ts — R-04: отчёт по микронутриентам из дневника питания.
 *
 * Нормы — небольшая курируемая таблица публичных ориентиров (NIH ODS / EU NRV 2019):
 * это не назначение и не диагноз. Средние считаются только по дням, где нутриент
 * реально записан: пропуск — «нет данных», а не ноль. Список продуктов для закрытия
 * дефицита берётся из существующего nutrient-gap-filler.engine (база FOOD_DB):
 * собственных числовых «норм по еде» здесь нет.
 */
import { isIsoDate } from '../../core/local-date';
import { canonicalMicroKey } from '../../core/nutrition-micros';
import { analyzeNutrientGaps, type GapFillerSuggestion } from '../nutrient-gap-filler.engine';

export interface MicronutrientItem {
  name: string;
  amounts?: Record<string, number>;
}

export interface MicronutrientNorm {
  id: string;
  label: string;
  unit: string;
  rda: number;
  upper?: number;
  source: string;
  sex?: 'male' | 'female';
  ageMin?: number;
  ageMax?: number;
}

export interface MicronutrientDeficit {
  id: string;
  label: string;
  unit: string;
  avg: number;
  norm: number;
  pct: number;
  status: 'low' | 'ok' | 'high' | 'no_data';
  gap: number;
  source: string;
  foods: string[];
}

export interface MicronutrientReportResult {
  hasData: boolean;
  /** Число дней (уникальных дат) хотя бы с одним распознанным микронутриентом. */
  days: number;
  items: MicronutrientDeficit[];
  /** id нутриентов без единого дня с данными (не считаются нулём). */
  missingData: string[];
  notes: string[];
}

export interface MicronutrientDayItem {
  name: string;
  /** Микронутриенты на порцию: канонические ключи (VitC, Fe…) или длинные (vitamin_c_mg…). */
  micros?: Record<string, number>;
  /** Альтернативное имя поля микронутриентов (совместимость с MicronutrientItem). */
  amounts?: Record<string, number>;
}

export interface MicronutrientDayInput {
  date: string;
  items: MicronutrientDayItem[];
}

export interface MicronutrientReportInput {
  days: MicronutrientDayInput[];
  sex?: 'male' | 'female';
  age?: number;
  targetOverrides?: Record<string, number>;
}

const SOURCE = 'NIH ODS / EU NRV 2019 (ориентир)';
const OVERRIDE_SOURCE = 'переопределено пользователем';

/**
 * Курируемая таблица ориентиров (взрослые). Значения — публичные RDA/AI NIH ODS
 * и верхние пределы (UL) оттуда же, где они применимы к общему питанию.
 * Для железа UL не задаём (Safe Level, а не порог токсичности); для калия — норма из еды,
 * без верхнего предела; натрий — AI 1500 + верхний лимит 2300.
 */
export const MICRONUTRIENT_NORMS: MicronutrientNorm[] = [
  { id: 'vitamin_c', label: 'Витамин C', unit: 'мг', rda: 90, upper: 2000, source: SOURCE, sex: 'male' },
  { id: 'vitamin_c', label: 'Витамин C', unit: 'мг', rda: 75, upper: 2000, source: SOURCE, sex: 'female' },
  { id: 'vitamin_d', label: 'Витамин D', unit: 'мкг', rda: 15, upper: 100, source: SOURCE },
  { id: 'vitamin_b12', label: 'Витамин B12', unit: 'мкг', rda: 2.4, source: SOURCE },
  { id: 'folate', label: 'Фолат (B9, DFE)', unit: 'мкг', rda: 400, upper: 1000, source: SOURCE },
  { id: 'iron', label: 'Железо', unit: 'мг', rda: 8, source: SOURCE, sex: 'male' },
  { id: 'iron', label: 'Железо', unit: 'мг', rda: 18, source: SOURCE, sex: 'female', ageMin: 19, ageMax: 50 },
  { id: 'iron', label: 'Железо', unit: 'мг', rda: 8, source: SOURCE, sex: 'female', ageMin: 51 },
  { id: 'calcium', label: 'Кальций', unit: 'мг', rda: 1000, upper: 2500, source: SOURCE },
  { id: 'magnesium', label: 'Магний', unit: 'мг', rda: 420, source: SOURCE, sex: 'male', ageMin: 31 },
  { id: 'magnesium', label: 'Магний', unit: 'мг', rda: 400, source: SOURCE, sex: 'male', ageMin: 19, ageMax: 30 },
  { id: 'magnesium', label: 'Магний', unit: 'мг', rda: 320, source: SOURCE, sex: 'female', ageMin: 31 },
  { id: 'magnesium', label: 'Магний', unit: 'мг', rda: 310, source: SOURCE, sex: 'female', ageMin: 19, ageMax: 30 },
  { id: 'zinc', label: 'Цинк', unit: 'мг', rda: 11, upper: 40, source: SOURCE, sex: 'male' },
  { id: 'zinc', label: 'Цинк', unit: 'мг', rda: 8, upper: 40, source: SOURCE, sex: 'female' },
  { id: 'potassium', label: 'Калий', unit: 'мг', rda: 3400, source: SOURCE, sex: 'male' },
  { id: 'potassium', label: 'Калий', unit: 'мг', rda: 2600, source: SOURCE, sex: 'female' },
  { id: 'sodium', label: 'Натрий', unit: 'мг', rda: 1500, upper: 2300, source: SOURCE },
];

/** Порядок отчёта: по одному пункту на нутриент. */
const NUTRIENT_ORDER: string[] = [
  'vitamin_c',
  'vitamin_d',
  'vitamin_b12',
  'folate',
  'iron',
  'calcium',
  'magnesium',
  'zinc',
  'potassium',
  'sodium',
];

const CANONICAL_TO_ID: Record<string, string> = {
  VitC: 'vitamin_c',
  VitD: 'vitamin_d',
  VitB12: 'vitamin_b12',
  VitB9: 'folate',
  Fe: 'iron',
  Ca: 'calcium',
  Mg: 'magnesium',
  Zn: 'zinc',
  K: 'potassium',
  Na: 'sodium',
};

const ID_ALIASES: Record<string, string> = {
  vitamin_c: 'vitamin_c',
  vitc: 'vitamin_c',
  vitamin_d: 'vitamin_d',
  vitd: 'vitamin_d',
  vitamin_b12: 'vitamin_b12',
  vitb12: 'vitamin_b12',
  b12: 'vitamin_b12',
  folate: 'folate',
  vitamin_b9: 'folate',
  vitb9: 'folate',
  b9: 'folate',
  folic_acid: 'folate',
  iron: 'iron',
  fe: 'iron',
  calcium: 'calcium',
  ca: 'calcium',
  magnesium: 'magnesium',
  mg: 'magnesium',
  zinc: 'zinc',
  zn: 'zinc',
  potassium: 'potassium',
  k: 'potassium',
  sodium: 'sodium',
  na: 'sodium',
};

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Ключ микронутриента (VitC, iron_mg, magnesium, …) → id отчёта; неизвестные → null. */
function normalizeNutrientKey(rawKey: string): string | null {
  const key = String(rawKey ?? '').trim();
  if (!key) return null;
  const alias = ID_ALIASES[key.toLowerCase()];
  if (alias) return alias;
  const canon = canonicalMicroKey(key);
  const direct = CANONICAL_TO_ID[canon];
  if (direct) return direct;
  const canonLower = canon.toLowerCase();
  for (const [k, id] of Object.entries(CANONICAL_TO_ID)) {
    if (k.toLowerCase() === canonLower) return id;
  }
  return null;
}

/**
 * Выбор нормы по полу и возрасту. Пол по умолчанию — male (как в getMicroRda).
 * Если возраст не задан (или не попадает в возрастные полосы), берётся самый высокий
 * ориентир из подходящих по полу — консервативно.
 */
function resolveNorm(id: string, sex: 'male' | 'female', age: number | undefined): MicronutrientNorm | null {
  const all = MICRONUTRIENT_NORMS.filter((n) => n.id === id);
  if (all.length === 0) return null;
  let pool = all.filter((n) => !n.sex || n.sex === sex);
  if (pool.length === 0) pool = all;
  if (isFiniteNumber(age) && age > 0) {
    const byAge = pool.filter((n) => (n.ageMin == null || age >= n.ageMin) && (n.ageMax == null || age <= n.ageMax));
    if (byAge.length > 0) pool = byAge;
  }
  if (pool.length === 1) return pool[0];
  return [...pool].sort((a, b) => b.rda - a.rda || (a.ageMin ?? 0) - (b.ageMin ?? 0))[0] ?? null;
}

/** id nutrient-gap-filler → id отчёта. */
const GAPFILLER_TO_ID: Record<string, string> = {
  vitamin_c: 'vitamin_c',
  vitamin_d: 'vitamin_d',
  vitamin_b9: 'folate',
  vitamin_b12: 'vitamin_b12',
  iron: 'iron',
  calcium: 'calcium',
  magnesium: 'magnesium',
  zinc: 'zinc',
  potassium: 'potassium',
};

let gapFoodsCache: Record<string, string[]> | null = null;

function buildGapFoodsMap(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  try {
    const gaps = analyzeNutrientGaps([], { sex: 'male' });
    for (const [gapKey, list] of Object.entries(gaps.suggestions)) {
      const id = GAPFILLER_TO_ID[gapKey];
      if (!id) continue;
      const sorted: GapFillerSuggestion[] = [...list].sort((a, b) => {
        const aFood = a.type === 'food' ? 0 : 1;
        const bFood = b.type === 'food' ? 0 : 1;
        if (aFood !== bFood) return aFood - bFood;
        if (b.efficiencyScore !== a.efficiencyScore) return b.efficiencyScore - a.efficiencyScore;
        return a.name.localeCompare(b.name);
      });
      const names: string[] = [];
      for (const s of sorted) {
        const name = s.name.trim();
        if (!name || names.includes(name)) continue;
        names.push(name);
        if (names.length >= 4) break;
      }
      out[id] = names;
    }
  } catch {
    // база продуктов недоступна — вернём пустые списки, без выдуманных названий
  }
  return out;
}

/**
 * Короткий список продуктов из базы FOOD_DB (через nutrient-gap-filler) для закрытия
 * дефицита нутриента. Для натрия и неизвестных id — пустой список: натрий ограничивают
 * сверху, а не «добирают».
 */
export function foodsToCloseGap(nutrientId: string): string[] {
  const id = normalizeNutrientKey(nutrientId);
  if (!id || id === 'sodium') return [];
  if (gapFoodsCache === null) gapFoodsCache = buildGapFoodsMap();
  return [...(gapFoodsCache[id] ?? [])];
}

export function buildMicronutrientReport(input: MicronutrientReportInput): MicronutrientReportResult {
  const rawDays = Array.isArray(input?.days) ? input.days : [];
  // Пол не указан → мужские ориентиры (дефолт getMicroRda); женские — только при sex='female'.
  const sex: 'male' | 'female' = input?.sex === 'female' ? 'female' : 'male';
  const age = isFiniteNumber(input?.age) && input.age > 0 ? input.age : undefined;

  const resolved = new Map<string, { norm: MicronutrientNorm; target: number; source: string; overridden: boolean }>();
  for (const id of NUTRIENT_ORDER) {
    const norm = resolveNorm(id, sex, age);
    if (!norm) continue;
    resolved.set(id, { norm, target: norm.rda, source: norm.source, overridden: false });
  }

  const overrideLog: string[] = [];
  if (input?.targetOverrides && typeof input.targetOverrides === 'object') {
    for (const [rawKey, rawVal] of Object.entries(input.targetOverrides)) {
      const id = normalizeNutrientKey(rawKey);
      if (!id) continue;
      const cfg = resolved.get(id);
      if (!cfg || !isFiniteNumber(rawVal) || rawVal <= 0) continue;
      cfg.target = rawVal;
      cfg.source = OVERRIDE_SOURCE;
      cfg.overridden = true;
      if (!overrideLog.includes(id)) overrideLog.push(id);
    }
  }

  // Суммы по датам: день без записанного нутриента не считается нулём.
  const dayMap = new Map<string, Map<string, number>>();
  for (const day of rawDays) {
    if (!day || typeof day !== 'object') continue;
    if (typeof day.date !== 'string' || !isIsoDate(day.date)) continue;
    const items = Array.isArray(day.items) ? day.items : [];
    let totals = dayMap.get(day.date);
    if (!totals) {
      totals = new Map<string, number>();
      dayMap.set(day.date, totals);
    }
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const micros = item.micros ?? item.amounts;
      if (!micros || typeof micros !== 'object') continue;
      for (const [rawKey, rawVal] of Object.entries(micros)) {
        const id = normalizeNutrientKey(rawKey);
        if (!id || !resolved.has(id)) continue;
        if (!isFiniteNumber(rawVal) || rawVal < 0) continue;
        totals.set(id, (totals.get(id) ?? 0) + rawVal);
      }
    }
    if (totals.size === 0) dayMap.delete(day.date);
  }

  const daysWithData = dayMap.size;
  const hasData = daysWithData > 0;
  const items: MicronutrientDeficit[] = [];
  const missingData: string[] = [];

  for (const id of NUTRIENT_ORDER) {
    const cfg = resolved.get(id);
    if (!cfg) continue;
    const values: number[] = [];
    for (const totals of dayMap.values()) {
      const v = totals.get(id);
      if (v !== undefined) values.push(v);
    }
    if (values.length === 0) {
      missingData.push(id);
      items.push({
        id,
        label: cfg.norm.label,
        unit: cfg.norm.unit,
        avg: 0,
        norm: cfg.target,
        pct: 0,
        status: 'no_data',
        gap: 0,
        source: cfg.source,
        foods: [],
      });
      continue;
    }
    const rawAvg = values.reduce((s, v) => s + v, 0) / values.length;
    const pct = cfg.target > 0 ? Math.round((rawAvg / cfg.target) * 100) : 0;
    let status: MicronutrientDeficit['status'];
    if (rawAvg < cfg.target) status = 'low';
    else if (cfg.norm.upper !== undefined && rawAvg > cfg.norm.upper) status = 'high';
    else status = 'ok';
    const gap = status === 'low' ? round2(cfg.target - rawAvg) : 0;
    const foods = status === 'low' ? foodsToCloseGap(id) : [];
    items.push({
      id,
      label: cfg.norm.label,
      unit: cfg.norm.unit,
      avg: round2(rawAvg),
      norm: cfg.target,
      pct,
      status,
      gap,
      source: cfg.source,
      foods,
    });
  }

  const notes: string[] = [
    daysWithData > 0
      ? `Среднее по ${daysWithData} дн. с данными; пропуски не считаются нулём.`
      : 'Дней с данными о микронутриентах нет; пропуски не считаются нулём.',
    'Не диагноз; цели по указанию врача приоритетнее.',
  ];
  if (overrideLog.length > 0) notes.push(`Переопределённые цели: ${overrideLog.join(', ')}.`);

  return { hasData, days: daysWithData, items, missingData, notes };
}
