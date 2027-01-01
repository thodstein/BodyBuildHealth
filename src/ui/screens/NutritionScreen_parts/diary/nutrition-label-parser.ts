/**
 * nutrition-label-parser.ts — разбор вставленного текста этикетки «Пищевая ценность» (RU/EN).
 *
 * Чистый модуль без DOM и сети. В отличие от OCR-парсера фото упаковки
 * (`src/engines/nutrition-label-parser.ts`), здесь сохраняется исходная база
 * этикетки (`basis`): «на 100 г» или «на порцию». Пересчёт в граммы делает
 * `scaleLabelToGrams` — и только если база известна (для порции нужна её масса).
 *
 * Понимает строки «Белки 12 г», «Жиры 3,2 г», «Углеводы 14 г»,
 * «Калорийность 210 ккал», «Энергетическая ценность 880 кДж»,
 * «Protein 10 g», «Saturated fat 1.5 g», «Salt 0.8 g», числа с запятой/точкой.
 * Опционально читает «Пищевые волокна / клетчатка / Fiber 5,2 г» и долю
 * «Фрукты/овощи/орехи 45 %» (только если они есть в тексте этикетки).
 */

export type LabelNutritionBasis = '100g' | 'portion' | 'unknown';

export interface LabelNutrition {
  basis: LabelNutritionBasis;
  kcal?: number;
  /** Белки, г. */
  protein?: number;
  /** Жиры, г. */
  fat?: number;
  /** Углеводы, г. */
  carbs?: number;
  /** Насыщенные жиры, г. */
  satFat?: number;
  /** Соль, г. */
  salt?: number;
  /** Сахара, г. */
  sugar?: number;
  /** Пищевые волокна (клетчатка), г. */
  fiber?: number;
  /** Доля фруктов/овощей/орехов/бобовых, % (если указана на этикетке). */
  fruitsVegNutsPct?: number;
  /** Масса порции, г (если указана на этикетке). */
  portionGrams?: number;
  /** Нормализованные строки исходного текста. */
  raw: string[];
}

export interface LabelGramsMacros {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

const NUM = '(\\d{1,3}(?:[ ]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)';

const PER_100_RE =
  /(?:на|в|per|pro)\s*100\s*(?:г|g|мл|ml)(?![а-яёa-z])|100\s*(?:г|g|мл|ml)\s*(?:продукта|product)(?![а-яёa-z])/i;
const PORTION_RE =
  /(?:на|в|за)\s*(?:1\s*)?порци[а-яё]*|(?:^|\s)(?:1\s*)?порци[а-яё]*|per\s*(?:1\s*)?(?:serving|portion)|serving\s*size/i;
const NUTRIENT_GUARD_RE =
  /(?:белк|жир|углевод|калор|ккал|энерг|сахар|соль|клетчат|насыщ|холестерин|натрий|protein|fat|carb|kcal|energy|sugar|salt|fiber|sodium)/i;
const PORTION_BETWEEN_WORDS_RE = /(?<![а-яёa-z])(?:весом|массой|примерно|около|about|approx\.?)(?![а-яёa-z])/gi;
const PORTION_MASS_BEFORE_RE = /(?:^|[\s.;,:(])(?:масса|вес|весом|массой|вес\s+нетто)[\s:=-]*$/i;

const PROTEIN_LABEL = /белк[а-яё]*|белок|протеин[а-яё]*|proteins?(?![a-z])/i;
const FAT_LABEL = /жир(?:ы|а|ов)?(?![а-яё])|fats?(?![a-z])/i;
const CARBS_LABEL = /углевод[а-яё]*|carbohydrates?(?![a-z])|carbs?(?![a-z])/i;
const SAT_FAT_LABEL = /насыщенн[а-яё]*\s+жир[а-яё]*(?:\s+кислот[а-яё]*)?|saturat(?:ed|es?)\s+fat[a-z]*/i;
const SUGAR_LABEL = /(?:(?:в\s*т\.?\s*ч\.?|в\s*том\s+числе|из\s+них)\s*)?сахар[а-яё]*(?![а-яё])|sugars?(?![a-z])/i;
const SALT_LABEL = /(?<![а-яёa-z])(?:соль|соли|salt)(?![а-яёa-z])/i;
const FIBER_LABEL =
  /пищев[а-яё]*\s+волокн[а-яё]*|(?<![а-яё])волокн[а-яё]*(?![а-яё])|клетчатк[а-яё]*|(?<![a-z])fib(?:er|re)s?(?![a-z])/i;
const FRUITS_VEG_KEYWORD =
  'фрукт(?!оз)[а-яё]*|овощ[а-яё]*|орех[а-яё]*|бобов[а-яё]*|(?<![a-z])(?:fruits?|vegetables?|nuts?|legumes?|pulses?)(?![a-z])';
const FRUITS_PCT_AFTER_RE = new RegExp(`(?:${FRUITS_VEG_KEYWORD})[^%\\d\\n]{0,48}${NUM}\\s*%`, 'i');
const FRUITS_PCT_BEFORE_RE = new RegExp(`${NUM}\\s*%[^%\\d\\n]{0,24}(?:${FRUITS_VEG_KEYWORD})`, 'i');
const FAT_QUALIFIER_TAIL =
  /(?:^|[\s,;(])(?:насыщенн|транс|ненасыщенн|мононенасыщенн|полиненасыщенн|saturat|trans|unsaturat|monounsaturat|polyunsaturat)[а-яёa-z-]*\s*$/i;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function splitLines(text: string): string[] {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function parseNumToken(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const value = Number.parseFloat(raw.replace(/\s+/g, '').replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function detectBasis(text: string): LabelNutritionBasis {
  if (PER_100_RE.test(text)) return '100g';
  if (PORTION_RE.test(text)) return 'portion';
  return 'unknown';
}

function extractPortionGrams(text: string): number | undefined {
  const compact = text.replace(/\s+/g, ' ');
  const patterns: RegExp[] = [
    /(?:порци[а-яё]*|serving(?:\s*size)?|portion)([^\d\n]{0,24})(\d+(?:[.,]\d+)?)\s*(?:г|g|мл|ml)(?![а-яёa-z])/i,
    /(?:масса|вес)\s*(?:1\s*)?порции([^\d\n]{0,12})(\d+(?:[.,]\d+)?)\s*(?:г|g|мл|ml)(?![а-яёa-z])/i,
    /(\d+(?:[.,]\d+)?)\s*(?:г|g|мл|ml)\s*[-—:(]*\s*(?:1\s*)?(?:порци[а-яё]*|serving|portion)/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(compact);
    if (!match) continue;
    const hasBetween = match.length > 2;
    if (hasBetween) {
      const between = match[1] || '';
      if (NUTRIENT_GUARD_RE.test(between)) continue;
      // Между «порция» и числом допустимы только разделители/слова вроде
      // «весом», иначе это значение соседнего нутриента («Порция: Соль 0,8 г»).
      const leftoverLetters = between.replace(PORTION_BETWEEN_WORDS_RE, '').replace(/[^a-zа-яё]/gi, '');
      if (leftoverLetters.length > 0) continue;
    } else {
      const before = compact.slice(Math.max(0, match.index - 24), match.index);
      const allowedPrefix = PORTION_MASS_BEFORE_RE.test(before);
      if (NUTRIENT_GUARD_RE.test(before) || (!allowedPrefix && /[a-zа-яё]/i.test(before))) continue;
    }
    const value = parseNumToken(hasBetween ? match[2] : match[1]);
    if (value !== undefined && value > 0 && value <= 5000) return value;
  }
  return undefined;
}

function extractNumberFromLine(line: string, startIndex: number): number | undefined {
  const rest = line.slice(startIndex);
  const cleaned = rest.replace(
    /^[\s:;,.\-–—()\[\]]*(?:(?:на|в|per|pro)\s*100\s*(?:г|g|мл|ml)(?![а-яёa-z]))?[\s:;,.\-–—()\[\]]*(?:(?:в\s*)?(?:г|g|мг|mg|ккал|kcal|кдж|kj)(?![а-яёa-z]))?[\s:;,.\-–—()\[\]]*/i,
    '',
  );
  const match = new RegExp(`^${NUM}`).exec(cleaned);
  return match ? parseNumToken(match[1]) : undefined;
}

function bareNumberLine(line: string): number | undefined {
  const match = new RegExp(`^${NUM}\\s*(?:г|g|мг|mg|ккал|kcal|кдж|kj)?$`, 'i').exec(line.trim());
  return match ? parseNumToken(match[1]) : undefined;
}

function findNutrientValue(
  lines: string[],
  pattern: RegExp,
  reject?: (line: string, match: RegExpExecArray) => boolean,
): number | undefined {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const re = new RegExp(pattern.source, flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(line)) !== null) {
      if (match[0].length === 0) {
        re.lastIndex += 1;
        continue;
      }
      if (reject && reject(line, match)) continue;
      const end = match.index + match[0].length;
      const sameLine = extractNumberFromLine(line, end);
      if (sameLine !== undefined) return sameLine;
      if (!/\d/.test(line.slice(end))) {
        const next = lines[index + 1];
        if (next) {
          const nextValue = bareNumberLine(next);
          if (nextValue !== undefined) return nextValue;
        }
      }
    }
  }
  return undefined;
}

function kjToKcal(kj: number): number {
  return Math.round(kj / 4.184);
}

function extractEnergy(lines: string[]): number | undefined {
  const joined = lines.join('\n');

  // Пара «кДж/ккал»: «кДж/ккал 1256/300» или «1256 кДж / 300 ккал».
  const pairRe = new RegExp(
    `(кдж|kcal|ккал|kj)\\s*[/\\\\]\\s*(кдж|kcal|ккал|kj)[^\\d]{0,20}${NUM}\\s*[/\\\\]\\s*${NUM}`,
    'i',
  );
  const pair = pairRe.exec(joined);
  if (pair) {
    const units: Array<'kcal' | 'kj'> = [
      /ккал|kcal/i.test(pair[1]) ? 'kcal' : 'kj',
      /ккал|kcal/i.test(pair[2]) ? 'kcal' : 'kj',
    ];
    const first = parseNumToken(pair[3]);
    const second = parseNumToken(pair[4]);
    const kcalIndex = units.indexOf('kcal');
    if (kcalIndex === 0 && first !== undefined) return first;
    if (kcalIndex === 1 && second !== undefined) return second;
    const kjValue = units.indexOf('kj') === 0 ? first : second;
    if (kjValue !== undefined) return kjToKcal(kjValue);
  }

  // Подпись «Калорийность / Энергетическая ценность / Energy» и число после неё.
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const label = /(?:калорийность|энергетическая\s+ценность|энергия|energy|calories)(?![а-яёa-z])/i.exec(line);
    if (!label) continue;
    const tail = line.slice(label.index + label[0].length);
    // В строке с подписью сначала ищем значение с явной единицей: в паре
    // «880 кДж / 210 ккал» берём именно ккал, а не первое число.
    const kcalInTail = new RegExp(`${NUM}\\s*(?:ккал|kcal)(?![a-zа-яё])`, 'i').exec(tail);
    if (kcalInTail) {
      const value = parseNumToken(kcalInTail[1]);
      if (value !== undefined) return value;
    }
    const kjInTail = new RegExp(`${NUM}\\s*(?:кдж|kj)(?![a-zа-яё])`, 'i').exec(tail);
    if (kjInTail) {
      const value = parseNumToken(kjInTail[1]);
      if (value !== undefined) return kjToKcal(value);
    }
    const cleaned = tail.replace(
      /^[\s:;,.\-–—()\[\]]*(?:(?:на|в|per|pro)\s*100\s*(?:г|g|мл|ml)(?![а-яёa-z]))?[\s:;,.\-–—()\[\]]*/i,
      '',
    );
    const match = new RegExp(`^${NUM}`).exec(cleaned);
    if (match) {
      const value = parseNumToken(match[1]);
      if (value !== undefined) return value;
    }
    if (!/\d/.test(tail)) {
      const next = lines[index + 1];
      if (next) {
        const bare = bareNumberLine(next);
        if (bare !== undefined) {
          const nextLower = next.toLowerCase();
          return /кдж|kj/.test(nextLower) && !/ккал|kcal/.test(nextLower) ? kjToKcal(bare) : bare;
        }
      }
    }
  }

  // «210 ккал» без подписи словами.
  const kcalUnitRe = new RegExp(`${NUM}\\s*(?:ккал|kcal|calories?|cal)(?![a-zа-яё])`, 'gi');
  let match: RegExpExecArray | null;
  while ((match = kcalUnitRe.exec(joined)) !== null) {
    const value = parseNumToken(match[1]);
    if (value !== undefined) return value;
  }

  // Только кДж — переводим в ккал (1 ккал = 4,184 кДж).
  const kjUnitRe = new RegExp(`${NUM}\\s*(?:кдж|kj)(?![a-zа-яё])`, 'gi');
  while ((match = kjUnitRe.exec(joined)) !== null) {
    const value = parseNumToken(match[1]);
    if (value !== undefined) return kjToKcal(value);
  }
  return undefined;
}

/** Доля фруктов/овощей/орехов/бобовых, %: только явное «… N %» рядом с ключевым словом. */
function extractFruitsVegPct(lines: string[]): number | undefined {
  for (const line of lines) {
    for (const re of [FRUITS_PCT_AFTER_RE, FRUITS_PCT_BEFORE_RE]) {
      const match = re.exec(line);
      if (!match) continue;
      const value = parseNumToken(match[1]);
      if (value !== undefined && value <= 100) return value;
    }
  }
  return undefined;
}

/**
 * Разбирает вставленный текст этикетки. Всегда возвращает объект: если
 * ничего не распознано, `basis: 'unknown'` и все числовые поля `undefined`
 * (никаких выдуманных нулей).
 */
export function parseNutritionLabel(text: string): LabelNutrition {
  const lines = splitLines(text);
  const joined = lines.join('\n');
  let basis = detectBasis(joined);
  const portionGrams = extractPortionGrams(joined);
  if (basis === 'unknown' && portionGrams !== undefined) basis = 'portion';

  const result: LabelNutrition = { basis, raw: lines };
  if (portionGrams !== undefined) result.portionGrams = portionGrams;

  const kcal = extractEnergy(lines);
  if (kcal !== undefined) result.kcal = kcal;

  const protein = findNutrientValue(lines, PROTEIN_LABEL);
  if (protein !== undefined) result.protein = protein;

  const fat = findNutrientValue(lines, FAT_LABEL, (line, match) =>
    FAT_QUALIFIER_TAIL.test(line.slice(Math.max(0, match.index - 24), match.index)),
  );
  if (fat !== undefined) result.fat = fat;

  const carbs = findNutrientValue(lines, CARBS_LABEL);
  if (carbs !== undefined) result.carbs = carbs;

  const satFat = findNutrientValue(lines, SAT_FAT_LABEL);
  if (satFat !== undefined) result.satFat = satFat;

  const sugar = findNutrientValue(lines, SUGAR_LABEL);
  if (sugar !== undefined) result.sugar = sugar;

  const salt = findNutrientValue(lines, SALT_LABEL);
  if (salt !== undefined) result.salt = salt;

  const fiber = findNutrientValue(lines, FIBER_LABEL);
  if (fiber !== undefined) result.fiber = fiber;

  const fruitsVegNutsPct = extractFruitsVegPct(lines);
  if (fruitsVegNutsPct !== undefined) result.fruitsVegNutsPct = fruitsVegNutsPct;

  return result;
}

/**
 * Можно ли честно пересчитать этикетку в граммы: база «на 100 г» или
 * «на порцию» с известной массой порции.
 */
export function canScaleLabelToGrams(label: LabelNutrition): boolean {
  return label.basis === '100g' || (label.basis === 'portion' && (label.portionGrams ?? 0) > 0);
}

/** Пересчёт одного поля этикетки на `grams` граммов; undefined — поля нет или база неизвестна. */
export function scaleLabelFieldToGrams(
  value: number | undefined,
  label: LabelNutrition,
  grams: number,
): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  if (!Number.isFinite(grams) || grams <= 0) return undefined;
  if (label.basis === '100g') return round2(value * (grams / 100));
  const portion = label.portionGrams ?? 0;
  if (label.basis === 'portion' && portion > 0) return round2(value * (grams / portion));
  return undefined;
}

/**
 * КБЖУ на `grams` граммов продукта.
 *
 * - база «на 100 г» — линейный пересчёт `value × grams / 100`;
 * - база «на порцию» — только если масса порции известна (`value × grams / portionGrams`);
 * - иначе (неизвестная база / масса порции не указана) — нули: честно пересчитать нельзя,
 *   вызывающий код проверяет `canScaleLabelToGrams(label)` до вызова.
 */
export function scaleLabelToGrams(label: LabelNutrition, grams: number): LabelGramsMacros {
  if (!Number.isFinite(grams) || grams <= 0 || !canScaleLabelToGrams(label)) {
    return { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  }
  const factor = label.basis === '100g' ? grams / 100 : grams / (label.portionGrams ?? 1);
  return {
    kcal: Math.round((label.kcal ?? 0) * factor),
    protein: round1((label.protein ?? 0) * factor),
    fat: round1((label.fat ?? 0) * factor),
    carbs: round1((label.carbs ?? 0) * factor),
  };
}
