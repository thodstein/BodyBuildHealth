/**
 * food-catalog.engine.ts — чистые правила каталога продуктов:
 * проверка штрихкода (EAN/UPC), КБЖУ-claim'а (per 100 g/ml, Atwater),
 * конвертация «на порцию → на 100 г», разбор текста карточки товара
 * (Ozon/WB/сеть) и объединение/ранжирование выдачи из разных источников.
 *
 * Никаких сетевых вызовов и DOM: модуль используется и в приложении,
 * и в тестах, и как эталон для edge-функций food-contribute/food-search.
 */

export interface MacroValues {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

/** Частичные значения: null означает «не найдено/невалидно», а не 0. */
export interface PartialMacroValues {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
}

const MACRO_FIELDS: Array<keyof MacroValues> = ['kcal', 'protein', 'fat', 'carbs'];
const MACRO_FIELD_LABELS: Record<keyof MacroValues, string> = {
  kcal: 'ккал',
  protein: 'белки',
  fat: 'жиры',
  carbs: 'углеводы',
};

export interface MacroClaim extends MacroValues {
  fiber?: number | null;
  per?: '100g' | '100ml';
}

export interface MacroValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** Atwater-оценка только когда известны все три макроса; иначе null. */
  atwaterKcal: number | null;
  atwaterDeltaPct: number | null;
}

export type FoodSource =
  | 'label'
  | 'manufacturer'
  | 'partner'
  | 'vkusvill'
  | 'off'
  | 'usda'
  | 'community'
  | 'legacy'
  | 'ozon_card'
  | 'wb_card'
  | 'card_text'
  | 'manual'
  | 'ai_estimate'
  | 'db';

export type FoodTrust = 'verified' | 'label' | 'open' | 'community' | 'marketplace' | 'estimate' | 'unknown';

/** Нормализованный штрихкод: только цифры. */
export function normalizeFoodBarcode(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\D/g, '')
    .trim();
}

/**
 * Проверка контрольной цифры GTIN (EAN-8, UPC-A 12, EAN-13, ITF-14).
 * Короткие/нестандартные коды не считаем валидными штрихкодами.
 */
export function isValidEan(raw: unknown): boolean {
  const code = normalizeFoodBarcode(raw);
  if (![8, 12, 13, 14].includes(code.length)) return false;
  if (!/^\d+$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  // Веса справа налево: 3,1,3,1,… (для EAN-13/8/UPC/ITF-14 совпадает).
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) {
    sum += digits[i] * w;
  }
  return (10 - (sum % 10)) % 10 === check;
}

/** Варианты одного кода (UPC-A 12 ↔ EAN-13 с ведущим нулём). */
export function barcodeVariants(raw: unknown): string[] {
  const code = normalizeFoodBarcode(raw);
  if (!code) return [];
  const out = new Set<string>([code]);
  if (code.length === 12) out.add(`0${code}`);
  if (code.length === 13 && code.startsWith('0')) out.add(code.slice(1));
  return [...out];
}

function finiteNonNeg(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Вход валидации: поля могут отсутствовать (undefined) или быть null — это «неизвестно», не 0. */
export interface MacroClaimInput {
  kcal?: number | null;
  protein?: number | null;
  fat?: number | null;
  carbs?: number | null;
  fiber?: number | null;
  per?: '100g' | '100ml';
}

/**
 * Санитизация claim'а на 100 г/100 мл. Неизвестное значение остаётся null,
 * а не превращается в 0. Возвращает ошибки/предупреждения и Atwater-сверку.
 */
export function validateMacroClaim(input: MacroClaimInput): MacroValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const kcal = finiteNonNeg(input.kcal);
  const protein = finiteNonNeg(input.protein);
  const fat = finiteNonNeg(input.fat);
  const carbs = finiteNonNeg(input.carbs);
  const fiber = input.fiber == null ? null : finiteNonNeg(input.fiber);
  const per = input.per === '100ml' ? '100ml' : '100g';

  if (kcal == null) errors.push('kcal: нет числа');
  if (protein == null) errors.push('protein: нет числа');
  if (fat == null) errors.push('fat: нет числа');
  if (carbs == null) errors.push('carbs: нет числа');

  if (kcal != null && kcal > 900) errors.push('kcal > 900 на 100 г/мл');
  if (protein != null && protein > 100) errors.push('protein > 100 г');
  if (fat != null && fat > 100) errors.push('fat > 100 г');
  if (carbs != null && carbs > 100) errors.push('carbs > 100 г');
  if (fiber != null && fiber > 100) errors.push('fiber > 100 г');

  const knownMacroSum = [protein, fat, carbs].filter((v): v is number => v != null).reduce((sum, v) => sum + v, 0);
  if (knownMacroSum > 105) warnings.push('сумма Б+Ж+У > 105 г на 100 г — проверьте базис порции');
  if (per === '100ml' && knownMacroSum > 105) warnings.push('для 100 мл макро > 105 г маловероятны');

  let atwaterKcal: number | null = null;
  let atwaterDeltaPct: number | null = null;
  if (protein != null && fat != null && carbs != null) {
    const rawAtwater = 4 * protein + 9 * fat + 4 * carbs;
    atwaterKcal = Math.round(rawAtwater);
    if (kcal != null && rawAtwater > 20) {
      atwaterDeltaPct = Math.round(((kcal - rawAtwater) / rawAtwater) * 1000) / 10;
      if (Math.abs(atwaterDeltaPct) > 35) {
        warnings.push(`Atwater: ${kcal} ккал vs ${Math.round(rawAtwater)} по БЖУ (${atwaterDeltaPct}%)`);
      }
    }
  }
  return { ok: errors.length === 0, errors, warnings, atwaterKcal, atwaterDeltaPct };
}

/** Пересчёт значений «на порцию servingG» в «на 100 г/мл». */
export function convertServingTo100<T extends Partial<MacroValues>>(
  values: T,
  servingG: number,
): { kcal: number | null; protein: number | null; fat: number | null; carbs: number | null; fiber: number | null } {
  const g = Number(servingG);
  const factor = Number.isFinite(g) && g > 0 ? 100 / g : 1;
  const scale = (v: unknown): number | null => {
    const n = finiteNonNeg(v);
    if (n == null) return null;
    const scaled = n * factor;
    if (!Number.isFinite(scaled)) return null;
    return Math.round(scaled * 10) / 10;
  };
  const kcal = scale(values.kcal);
  return {
    kcal: kcal == null ? null : Math.round(kcal),
    protein: scale(values.protein),
    fat: scale(values.fat),
    carbs: scale(values.carbs),
    fiber: scale((values as Record<string, unknown>).fiber),
  };
}

function normalizeCardText(raw: string): string {
  return String(raw ?? '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
}

function toNum(raw: string | undefined): number | null {
  if (!raw) return null;
  const v = Number.parseFloat(raw.replace(',', '.').replace(/\s+/g, ''));
  return Number.isFinite(v) && v >= 0 ? v : null;
}

function firstMatch(text: string, patterns: RegExp[]): string | undefined {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1] != null) return m[1];
  }
  return undefined;
}

export interface FoodCardParseResult {
  ok: boolean;
  name: string;
  brand?: string;
  packG?: number;
  servingG?: number;
  /** Полные значения на 100 г/мл; у неполной карточки отсутствующие поля = NaN (никогда не 0). */
  per100: MacroValues;
  /** Честные значения на 100 г/мл: null для ненайденных/невалидных полей. */
  partialPer100: PartialMacroValues;
  /** Каких полей КБЖУ не хватает для ok: true. */
  missingFields: Array<keyof MacroValues>;
  fiber?: number;
  warnings: string[];
  rawKcal?: number | null;
  basis: '100g' | 'serving' | 'unknown';
  confidence: number;
}

/**
 * Разбор текста карточки товара (описание Ozon/WB, скриншот, текст с этикетки):
 * «Пищевая ценность на 100 г: белки 20 г, жиры 5 г, углеводы 60 г, 365 ккал»,
 * «Энергетическая ценность 120 ккал», «на порцию 30 г» и т.п.
 * Возвращает значения на 100 г/мл; если базис — порция, пересчитывает и пишет
 * предупреждение. Ничего не выдумывает: для ok: true нужны все четыре поля
 * КБЖУ; отсутствующие остаются null/NaN и перечисляются в warnings.
 */
export function parseFoodCardText(rawText: string): FoodCardParseResult {
  const text = normalizeCardText(rawText);
  const warnings: string[] = [];
  if (!text) {
    return {
      ok: false,
      name: '',
      per100: { kcal: NaN, protein: NaN, fat: NaN, carbs: NaN },
      partialPer100: { kcal: null, protein: null, fat: null, carbs: null },
      missingFields: [...MACRO_FIELDS],
      warnings: ['пустой текст'],
      basis: 'unknown',
      confidence: 0,
    };
  }
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const nutritionLine = lines.find((l) => /пищевая\s+ценност|энергетическ|калорийност|белк|жир|углевод/i.test(l));
  const nameLine =
    lines.find(
      (l) =>
        !/пищевая\s+ценност|энергетическ|калорийност|белк|жир|углевод|состав|масса|вес|срок|хранен|изготов/i.test(l),
    ) || '';
  let name = nameLine.replace(/^(название|товар|продукт)\s*[:\-]\s*/i, '').trim();
  if (name.length > 90) name = name.slice(0, 90).trim();
  const brand = firstMatch(text, [/(?:бренд|марка|производитель|торговая\s+марка)\s*[:\-]\s*([^\n,;]{2,60})/i])?.trim();

  const packRaw = firstMatch(text, [
    /(?:масса\s+нетто|масса|вес|нетто)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\s*(?:г|гр|g|кг|kg)/i,
  ]);
  let packG: number | undefined;
  if (packRaw) {
    const n = toNum(packRaw);
    if (n != null) {
      const kg = /(?:кг|kg)/i.test(text.match(/(?:масса\s+нетто|масса|вес|нетто)[^\n]{0,20}(?:кг|kg)/i)?.[0] ?? '');
      packG = Math.round(kg ? n * 1000 : n);
    }
  }

  const servingLineMatch =
    text.match(
      /(?:на\s+порцию|в\s+1\s*порции|1\s*порция|порция)\s*[^\d\n]{0,15}(\d+(?:[.,]\d+)?)\s*(?:г|гр|g|мл|ml)/i,
    ) || text.match(/\((\d+(?:[.,]\d+)?)\s*(?:г|гр|g|мл|ml)\)\s*[:,-]?\s*(?:белк|жир|углевод|ккал|энерг)/i);
  const servingG = servingLineMatch ? (toNum(servingLineMatch[1]) ?? undefined) : undefined;

  const has100 = /(?:на\s+100\s*(?:г|гр|g|мл|ml))|(?:100\s*г\s*[:,-])/i.test(text);
  // Ищем значения в блоке «Пищевая ценность …» или по всему тексту, но
  // приоритет — строке/фрагменту после маркера.
  const blockIdx = text.search(/пищевая\s+ценност|энергетическ[а-я]*\s+ценност|калорийност/i);
  const scope = blockIdx >= 0 ? text.slice(Math.max(0, blockIdx), Math.min(text.length, blockIdx + 500)) : text;

  const kcalRaw = firstMatch(scope, [
    /(?:энергетическ[а-я]*\s+ценност[а-я]*|калорийност[а-я]*)[^\d]{0,40}(\d+(?:[.,]\d+)?)\s*(?:ккал|kcal)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:ккал|kcal)/i,
  ]);
  const proteinRaw = firstMatch(scope, [/белк[а-я]*[^\d]{0,25}(\d+(?:[.,]\d+)?)\s*г?/i]);
  const fatRaw = firstMatch(scope, [/(?:жиры|жир(?!ност))[^\d]{0,25}(\d+(?:[.,]\d+)?)\s*г?/i]);
  const carbsRaw = firstMatch(scope, [/углевод[а-я]*[^\d]{0,25}(\d+(?:[.,]\d+)?)\s*г?/i]);
  const fiberRaw = firstMatch(scope, [/клетчатк[а-я]*[^\d]{0,20}(\d+(?:[.,]\d+)?)\s*г?/i]);

  const kcal = toNum(kcalRaw);
  const protein = toNum(proteinRaw);
  const fat = toNum(fatRaw);
  const carbs = toNum(carbsRaw);
  const fiber = toNum(fiberRaw);
  const basis: FoodCardParseResult['basis'] =
    servingG && !has100 ? 'serving' : has100 ? '100g' : servingG ? 'serving' : 'unknown';

  let partialPer100: PartialMacroValues;
  let finalFiber: number | undefined;
  if (basis === 'serving' && servingG && servingG > 0) {
    const converted = convertServingTo100(
      {
        kcal: kcal ?? undefined,
        protein: protein ?? undefined,
        fat: fat ?? undefined,
        carbs: carbs ?? undefined,
        fiber: fiber ?? undefined,
      },
      servingG,
    );
    partialPer100 = {
      kcal: converted.kcal,
      protein: converted.protein,
      fat: converted.fat,
      carbs: converted.carbs,
    };
    finalFiber = converted.fiber ?? undefined;
    warnings.push(`Значения были на порцию ${servingG} г — пересчитано на 100 г`);
  } else {
    partialPer100 = {
      kcal,
      protein,
      fat,
      carbs,
    };
    finalFiber = fiber ?? undefined;
    if (has100 === false && [kcal, protein, fat, carbs].some((v) => v != null)) {
      warnings.push('Базис не указан — считаем значения на 100 г');
    }
  }

  const missingFields = MACRO_FIELDS.filter((field) => partialPer100[field] == null);
  const per100: MacroValues = {
    kcal: partialPer100.kcal ?? NaN,
    protein: partialPer100.protein ?? NaN,
    fat: partialPer100.fat ?? NaN,
    carbs: partialPer100.carbs ?? NaN,
  };
  if (missingFields.length === MACRO_FIELDS.length) {
    warnings.push('Не найдено ни одного значения КБЖУ');
  }
  if (missingFields.length > 0) {
    warnings.push(`Не указаны поля КБЖУ: ${missingFields.map((field) => MACRO_FIELD_LABELS[field]).join(', ')}`);
  }

  // Atwater/диапазоны считаем только по реальным значениям; пропуски не
  // подменяем нулями и не выводим из них калорийность.
  const validation = validateMacroClaim(partialPer100);
  warnings.push(...validation.warnings);
  const rangeErrors = validation.errors.filter((e) => !/: нет числа$/.test(e));
  if (rangeErrors.length) warnings.push(...rangeErrors);
  const foundCount = MACRO_FIELDS.length - missingFields.length;
  const confidence = Math.max(0, Math.min(1, (foundCount / 4) * (rangeErrors.length ? 0.5 : 1)));
  const ok = missingFields.length === 0 && validation.ok;
  return {
    ok,
    name: name || 'Товар с карточки',
    brand,
    packG,
    servingG,
    per100,
    partialPer100,
    missingFields,
    fiber: finalFiber,
    warnings,
    rawKcal: kcal,
    basis,
    confidence: Math.round(confidence * 100) / 100,
  };
}

export interface SearchCandidate {
  id?: string;
  name: string;
  brand?: string;
  barcode?: string;
  kcal: number;
  protein?: number;
  fat?: number;
  carbs?: number;
  source?: FoodSource | string;
  verified?: boolean;
  score?: number;
  popularity?: number;
}

export interface MergedCandidate<T extends SearchCandidate = SearchCandidate> {
  item: T;
  sources: string[];
  trust: FoodTrust;
  score: number;
}

const TRUST_ORDER: FoodTrust[] = ['verified', 'label', 'open', 'community', 'marketplace', 'estimate', 'unknown'];

export function trustForSource(source?: string, verified?: boolean): FoodTrust {
  if (verified || source === 'label' || source === 'manufacturer' || source === 'partner')
    return verified ? 'verified' : 'label';
  if (source === 'off' || source === 'usda' || source === 'vkusvill' || source === 'db') return 'open';
  if (source === 'community' || source === 'legacy' || source === 'manual') return 'community';
  if (source === 'ozon_card' || source === 'wb_card' || source === 'card_text') return 'marketplace';
  if (source === 'ai_estimate') return 'estimate';
  return 'unknown';
}

export const TRUST_LABEL_RU: Record<FoodTrust, string> = {
  verified: '✅ Проверено',
  label: '🏷 Этикетка',
  open: '🌍 Открытые данные',
  community: '👤 Сообщество',
  marketplace: '🏪 Карточка магазина',
  estimate: '🤖 AI-оценка',
  unknown: 'Источник не указан',
};

function normName(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function nameMatchScore(query: string, item: SearchCandidate): number {
  const q = normName(query);
  if (!q) return 0;
  const name = normName(item.name);
  const brand = normName(item.brand);
  if (!name) return 0;
  if (name === q) return 0;
  if (name.startsWith(`${q} `) || name === q) return 1;
  if (name.includes(q)) return 2;
  const words = q.split(' ');
  const all = `${name} ${brand}`;
  if (words.every((w) => all.includes(w)))
    return name.split(' ').every((w) => words.some((qw) => w.startsWith(qw))) ? 2 : 3;
  if (words.every((w) => name.includes(w) || brand.includes(w))) return 4;
  return 10;
}

/**
 * Единый список вместо стены секций: дедуп по штрихкоду или name+brand,
 * слияние источников, доверие и ранжирование (совпадение → доверие →
 * популярность → порядок поступления). Конфликт КБЖУ не скрывается:
 * в sources остаются оба источника, предпочтение — более доверенному.
 */
export function mergeFoodResults<T extends SearchCandidate>(
  query: string,
  lists: Array<{ source?: string; items: readonly T[] }>,
  limit = 24,
): MergedCandidate<T>[] {
  const best = new Map<string, MergedCandidate<T>>();
  const order: string[] = [];
  for (const list of lists) {
    for (const raw of list.items || []) {
      if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) continue;
      const source = raw.source || list.source || 'unknown';
      const barcode = normalizeFoodBarcode(raw.barcode);
      const key = barcode ? `bc:${barcode}` : `nb:${normName(raw.name)}|${normName(raw.brand)}`;
      const trust = trustForSource(source, raw.verified);
      const existing = best.get(key);
      if (!existing) {
        order.push(key);
        best.set(key, {
          item: raw,
          sources: [source],
          trust,
          score: raw.score ?? nameMatchScore(query, raw),
        });
      } else {
        if (!existing.sources.includes(source)) existing.sources.push(source);
        const nextTrust = TRUST_ORDER.indexOf(trust) < TRUST_ORDER.indexOf(existing.trust) ? trust : existing.trust;
        const better =
          TRUST_ORDER.indexOf(trust) < TRUST_ORDER.indexOf(existing.trust) ||
          (trust === existing.trust && Number(raw.score ?? 99) < Number(existing.item.score ?? 99));
        if (better) {
          existing.item = raw;
          existing.trust = nextTrust;
          if (raw.score != null) existing.score = raw.score;
        } else {
          existing.trust = nextTrust;
        }
      }
    }
  }
  return order
    .map((key) => best.get(key)!)
    .map((c) => {
      const trustRank = TRUST_ORDER.indexOf(c.trust);
      const pop = Math.max(0, Number(c.item.popularity) || 0);
      return { ...c, score: c.score + trustRank * 0.15 - Math.min(0.5, pop / 2000) };
    })
    .sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name, 'ru'))
    .slice(0, Math.max(1, limit));
}
