import { FOOD_DB, type FoodItem } from '../core/nutrition-database';
import { fiberPer100 } from '../core/nutrition-micros';
import { RU_DELI_FOODS } from '../data/ru-deli-foods';
import { FIBER_FOODS } from '../data/fiber-foods';
import { RU_RETAIL_FOODS, ruRetailToFoodItem } from '../data/ru-retail-foods';
import { RU_CAFE_FOODS } from '../data/ru-cafe-foods';
import { searchLocalFoods } from './food-search.engine';

let _ruExtraCatalog: FoodItem[] | null = null;
function getRuExtraCatalog(): FoodItem[] {
  if (_ruExtraCatalog) return _ruExtraCatalog;
  const seen = new Set(FOOD_DB.map((f) => f.id));
  const out: FoodItem[] = [];
  for (const item of [...RU_DELI_FOODS, ...FIBER_FOODS, ...RU_RETAIL_FOODS.map(ruRetailToFoodItem), ...RU_CAFE_FOODS]) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  _ruExtraCatalog = out;
  return out;
}

const RF_BRAND_HINT_RE =
  /вкусвилл|пят[её]рочк|перекр[её]ст|магнит|лент[аы]|самокат|ашан|лавк[аи]|чижик|светаево|вернер|metro|метро|к&б|красное и белое|fix\s*price|фикс\s*прайс|дикси|о'?кей|глобус|globus|spar|евроспар|ермолино|куулклевер|мяснов|level\s*kitchen|grow\s*food|my\s*food|performance\s*food|белая\s*дача|ozon|озон|wildberries|вайлдбер|bombbar|бомббар|chikalab|чикалаб|snaq|снак|fitness\s*shock|фитнесшок|exponenta|экспонент|epica|эпика|teos|теос|савушкин|простоквашин|домик в деревне|вкуснотеев|эконив|valio|валио|oltermanni|ольтерманн|almette|альметт|cremette|креметт|актибио|чудо|петелинк|индилайт|мираторг|махеев|доширак|роллтон|barilla|барилла|makfa|макфа|додо|dodo|додстер|ростикс|rostics|kfc|кфс|бургер кинг|burger\s*king|воппер|вкусно и точка|биг хит|биг спешиал|теремок|крошка картошка|шаурм|шаверм|донер|папа\s*джонс|subway|сабвей|буше|вольчек|хинкал|хачапур|шашлык|люля|лагман|фо\s*бо|рамен|cofix|кофикс|шоколадниц|тануки|якитори|псиллиум|отруби|ветчин[аы]|сардельк|пельмен|бульмен|скир|skyr|хумус/i;

export interface ParsedMeal {
  date: string;
  mealType: string;
  items: Array<{ name: string; qty: string; qtyGrams?: number; kcal: number; p: number; f: number; c: number; micros?: NutritionMicros; foodId?: string; category?: string; confidence?: number }>;
}

export type NutritionMicros = Record<string, number>;

/**
 * Буквы, которыми tesseract чаще всего заменяет цифры в числе.
 * Внутри числового токена они читаются однозначно: «1З0» — это всегда 130,
 * а не слово. Метка «Б»/«б» в начале токена остаётся меткой («Б40», «б:9»).
 */
const OCR_DIGIT_LIKE: Record<string, string> = {
  O: '0', o: '0', 'О': '0', 'о': '0',
  'З': '3', 'з': '3',
  l: '1', I: '1',
  S: '5', s: '5',
};
/** Б/б чиним только внутри числа (45Б → 458): в начале токена это макрос. */
const OCR_DIGIT_LIKE_INNER: Record<string, string> = { ...OCR_DIGIT_LIKE, 'б': '6', 'Б': '8' };

/**
 * Чинит буквы-двойники в одном числовом токене OCR.
 *
 * Реальный кейс из АПК: «Рисовая манка 1З0 г 455 ккал» — «1З0» не число для
 * `Number.parseFloat`, порция падала в 1 г, а ккал пересчитывались «на 100 г»
 * делением на 0.01 — в дневник уезжали 44500 ккал и 900 г белка.
 * Трогаем токен только если в нём уже есть настоящая цифра, поэтому слова
 * («Обед», «Молоко», «Белки») остаются словами.
 */
export function repairOcrNumericToken(token: string): string {
  if (!token || !/[0-9OoОоЗзSsLlI]/.test(token)) return token;
  const match = token.match(/^([^0-9OoОоЗзSsLlIбБ]*)((?:[0-9OoОоЗзSsLlIбБ]+[.,]?)+)(.*)$/);
  if (!match) return token;
  const [, lead, rawCore, trail] = match;
  const core = rawCore.replace(/[.,]+$/, '');
  const suffix = rawCore.slice(core.length) + trail;
  if (!/[0-9]/.test(core)) return token;
  // «Б40» / «б40» — подпись макроса, а не число.
  if (!/^[0-9OoОоЗзSsLlI]/.test(core)) return token;
  const fixed = core.replace(/[OoОоЗзSsLlIбБ]/g, ch => OCR_DIGIT_LIKE_INNER[ch] || ch);
  // Только настоящая десятичная запись («130», «1,5») — иначе не наш случай.
  if (!/^\d+(?:[.,]\d+)*$/.test(fixed)) return token;
  return `${lead}${fixed}${suffix}`;
}

export function normalizeOcrArtifacts(text: string): string {
  return text
    // OCR иногда разбивает одно число пробелами («3 3 0 ккал»). Склеиваем
    // такое число только перед единицей измерения/энергией: иначе строка
    // макросов «150 ккал 27 3 5» превращалась в «153 2735», и колонки
    // калорий оставались без БЖУ.
    .replace(/(\d)\s+(\d)\s+(\d)(?=\s*(?:ккал|kcal|кДж|kj|г|g|мл|ml)(?![0-9A-Za-zА-Яа-яЁё]))/gi, '$1$2$3')
    .replace(/(\d)[,.](\d)[,.](\d)/g, '$1$2$3')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/[“”„‟«»]/g, '"')
    .replace(/[‘’‚‹›]/g, "'")
    .replace(/(\d)\s*[rг]/gi, '$1 г')
    .replace(/ккал|kcal/gi, ' ккал')
    .replace(/\S+/g, token => repairOcrNumericToken(token))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * OCR often separates a food row into several visual lines:
 *
 *   Куриная грудка
 *   200 г
 *   330 ккал Б:40 Ж:10 У:0
 *
 * The row parsers expect these tokens together, so rebuild only the safe
 * food-row shape before parsing. We deliberately require a quantity line and
 * a calories/macros line; this prevents meal headings and nutrient labels from
 * being accidentally joined into a food item.
 */
function reconstructFoodRows(lines: string[]): string[] {
  const result: string[] = [];
  const quantityOnly = /^\d+(?:[.,]\d+)?\s*(?:г|мл|g|ml|шт|pcs?|кус(?:ок|ка)?|порц(?:ия|ии)?|serving|slice|cup|tbsp|tsp|oz)$/i;
  const nutritionOnly = /(?:\d+(?:[.,]\d+)?\s*(?:ккал|кал|kcal|cal|calories?)|(?:белки?|жиры?|углевод|угл|protein|fat|carbohydrates?|carbs?|carb|б|ж|у)\s*[:\-]?\s*\d)/i;
  const macroOnly = /^(?:(?:total\s+)?(?:protein|fat|carbohydrates?|carbs?|carb)|белки?|жиры?|углеводы?|угл|б|ж|у)\s*[:\-]?\s*\d+(?:[.,]\d+)?(?:\s*(?:г|g))?$/i;
  const nameLine = (line: string) =>
    /[А-Яа-яЁёA-Za-z]{2,}/.test(line) &&
    !nutritionOnly.test(line) &&
    !/^(?:завтрак|обед|ужин|перекус|бранч|полдник|breakfast|lunch|dinner|snack|итого|всего|total|натрий|калий|магний|кальций|железо|цинк|фосфор|витамин|sodium|potassium|magnesium|calcium|iron|zinc|phosphorus|fiber|клетчатка)(?![А-Яа-яЁёA-Za-z])/i.test(line);
  // Компактная строка дневника: количество + ккал (+ макросы) в одной строке:
  //   «200 г · 330 ккал · Б 40 Ж 10 У 0», «200 г - 330 ккал - Б40 Ж10У0».
  // В реальных скриншотах FatSecret/MyFitnessPal имя продукта стоит строкой
  // ВЫШЕ, поэтому без склейки парсер брал «200 г -» за название продукта —
  // именно из-за этого распознавание «не работало».
  // ВАЖНО: `\b` в JS не срабатывает после кириллицы (\w = [A-Za-z0-9_]),
  // поэтому «200 г» + пробел границу слова не даёт — используем negative
  // lookahead на букву/цифру.
  const startsWithQuantity = /^\d+(?:[.,]\d+)?\s*(?:г|g|r|мл|ml|шт|pcs?)(?![А-Яа-яЁёA-Za-z0-9])/i;

  for (let index = 0; index < lines.length; index += 1) {
    const current = lines[index].trim();
    const next = lines[index + 1]?.trim() || '';
    const afterNext = lines[index + 2]?.trim() || '';

    if (nameLine(current) && quantityOnly.test(next) && nutritionOnly.test(afterNext)) {
      const row = [current, next, afterNext];
      let end = index + 3;
      while (end < lines.length && row.length < 7 && macroOnly.test(lines[end])) {
        row.push(lines[end].trim());
        end += 1;
      }
      result.push(row.join(' '));
      index = end - 1;
      continue;
    }
    // Имя отдельной строкой + компактная строка «200 г … ккал …» сразу под ним.
    if (nameLine(current) && startsWithQuantity.test(next) && nutritionOnly.test(next)) {
      result.push(`${current} ${next}`);
      index += 1;
      continue;
    }
    if (nameLine(current) && quantityOnly.test(next)) {
      result.push(`${current} ${next}`);
      index += 1;
      continue;
    }
    result.push(current);
  }
  return result;
}

function normalizeFatSecretNumber(value: string): string {
  // Один и тот же ремонт, что и в normalizeOcrArtifacts: О/o/O → 0, З/з → 3,
  // l/I → 1, S → 5, Б → 8 (внутри числа).
  return repairOcrNumericToken(value)
    .replace(/[OoОоЗзSsLlI|]/g, ch => OCR_DIGIT_LIKE[ch] || ch)
    .replace(/[^0-9.,]/g, '');
}

function fatSecretQuantityLine(line: string): string | null {
  const match = line.trim().match(/^([0-9OoОоЗзSsLlIбБ]+(?:[.,][0-9OoОоЗзSsLlIбБ]+)?)\s*(г|g|r|мл|ml|шт|pcs?)$/i);
  if (!match) return null;
  const value = normalizeFatSecretNumber(match[1]).replace(',', '.');
  const unit = /мл|ml/i.test(match[2]) ? 'мл' : /шт|pcs?/i.test(match[2]) ? 'шт' : 'г';
  return `${value} ${unit}`;
}

function fatSecretMacroColumns(line: string): { f: number; c: number; p: number } | null {
  const match = line.trim().replace(/[|;]/g, ' ').match(
    /^([0-9OoОоЗзSsLlIбБ]+(?:[.,][0-9OoОоЗзSsLlIбБ]+)?)\s+([0-9OoОоЗзSsLlIбБ]+(?:[.,][0-9OoОоЗзSsLlIбБ]+)?)\s+([0-9OoОоЗзSsLlIбБ]+(?:[.,][0-9OoОоЗзSsLlIбБ]+)?)\s+[0-9OoОоЗзSsLlI]{1,3}\s*%/i,
  );
  if (!match) return null;
  const values = match.slice(1, 4).map(value => numberFrom(normalizeFatSecretNumber(value), NaN));
  if (values.some(value => !Number.isFinite(value))) return null;
  // FatSecret's diary columns are ordered: fat, carbohydrates, protein, RDA.
  return { f: values[0], c: values[1], p: values[2] };
}

function fatSecretCaloriesFromLine(line: string): number | null {
  const match = line.trim().match(/([0-9OoОоЗзSsLlIбБ]+(?:[.,][0-9OoОоЗзSsLlIбБ]+)?)\s*(?:ккал|kcal|cal)?\s*[›>‹<'"’“”]?\s*$/i);
  if (!match) return null;
  const value = numberFrom(normalizeFatSecretNumber(match[1]), NaN);
  return Number.isFinite(value) ? value : null;
}

function isFatSecretMealHeading(line: string): boolean {
  return /(?:завтрак|обед|ужин|перекус|бранч|полдник|breakfast|lunch|dinner|snack|brunch)/i.test(line);
}

function isFatSecretNoiseLine(line: string): boolean {
  const valueLabel = /^(?:total\s+)?(?:protein|fat|carbohydrates?|carbs?|calories?|белки?|белок|жиры?|жир|углеводы?|углевод|угл|натрий|sodium|калий|potassium|магний|magnesium|кальций|calcium|железо|iron|цинк|zinc|фосфор|phosphorus|клетчатка|fiber|витамин(?:\s+[a-z0-9]+)?)\s*[:\-]?\s*\d/i;
  const exactUi = /^(?:сегодня|today|свернуть|калории|копировать|сохранить|показать|скрыть|жиры|углеводы?|белки?|рск|kcal|calories?|fat|carbs?|protein)$/i;
  const header = /^(?:жиры|углев|белк|рск|fat|carb|protein)\s+(?:жиры|углев|белк|рск|ккал|calories?|fat|carb|protein)/i;
  return valueLabel.test(line.trim()) || exactUi.test(line.trim()) || header.test(line.trim());
}

/** Rebuilds the diary-card layout used by FatSecret Android screenshots. */
function reconstructFatSecretDiaryRows(lines: string[]): string[] {
  const result: string[] = [];
  for (let index = 0; index < lines.length;) {
    let found: { quantityIndex: number; macroIndex: number; name: string; kcal: number; macros: { f: number; c: number; p: number }; heading?: string } | null = null;

    for (let quantityIndex = index + 1; quantityIndex <= Math.min(lines.length - 2, index + 5); quantityIndex += 1) {
      const quantity = fatSecretQuantityLine(lines[quantityIndex]);
      if (!quantity) continue;
      const macros = fatSecretMacroColumns(lines[quantityIndex + 1]);
      if (!macros) continue;

      const beforeQuantity = lines.slice(index, quantityIndex);
      const calorieIndex = beforeQuantity.findIndex(line => fatSecretCaloriesFromLine(line) !== null);
      const calorieLine = calorieIndex >= 0 ? beforeQuantity[calorieIndex] : '';
      const kcal = calorieIndex >= 0 ? fatSecretCaloriesFromLine(calorieLine) : null;
      if (kcal === null) continue;

      const nameParts = beforeQuantity
        .map((line, partIndex) => ({ line, partIndex }))
        .filter(({ line }) => !isFatSecretMealHeading(line) && !isFatSecretNoiseLine(line))
        .map(({ line, partIndex }) => {
          if (partIndex !== calorieIndex) return line;
          return line
            .replace(/[0-9ОоЗз]+(?:[.,][0-9ОоЗз]+)?\s*(?:ккал|kcal|cal)?\s*[›>‹<'"]?$/i, '')
            .replace(/[—–-]\s*$/, '')
            .trim();
        })
        .map(line => line.replace(/[›>‹<'"]+/g, ' ').trim())
        .filter(line => /[A-Za-zА-Яа-яЁё]/.test(line));
      if (nameParts.length === 0) continue;

      const name = nameParts.join(' ').replace(/\s+/g, ' ').trim();
      // A second OCR language pass can join the totals/header columns with a
      // food row. Real food names rarely contain several numeric columns or a
      // percent sign, so reject those contaminated candidates and keep the
      // clean pass instead.
      if (!name || /%/.test(name) || /\d[^\s]*\s+\d/.test(name)) continue;

      found = {
        quantityIndex,
        macroIndex: quantityIndex + 1,
        name,
        kcal,
        macros,
        heading: beforeQuantity.find(line => isFatSecretMealHeading(line)),
      };
      break;
    }

    if (!found) {
      result.push(lines[index]);
      index += 1;
      continue;
    }

    if (found.heading && result[result.length - 1] !== found.heading) result.push(found.heading);
    result.push(`${found.name} ${fatSecretQuantityLine(lines[found.quantityIndex])} ${found.kcal} ккал Б:${found.macros.p} Ж:${found.macros.f} У:${found.macros.c}`);
    index = found.macroIndex + 1;
  }
  return result;
}


const VERTICAL_NUTRIENT_LABELS: Array<[RegExp, string, string]> = [
  [/белки?|протеин|protein|\bp\b/i, 'p', 'г'],
  [/жиры?|fat|\bf\b/i, 'f', 'г'],
  [/углеводы?|угл|carb|carbs/i, 'c', 'г'],
  [/натрий|sodium|\bna\b/i, 'sodium_mg', 'мг'],
  [/калий|potassium|\bk\b/i, 'potassium_mg', 'мг'],
  [/магний|magnesium|\bmg\b/i, 'magnesium_mg', 'мг'],
  [/кальций|calcium|\bca\b/i, 'calcium_mg', 'мг'],
  [/железо|iron|\bfe\b/i, 'iron_mg', 'мг'],
  [/цинк|zinc|\bzn\b/i, 'zinc_mg', 'мг'],
  [/фосфор|phosphorus|\bp\b/i, 'phosphorus_mg', 'мг'],
  [/клетчатка|fiber/i, 'fiber_g', 'г'],
  [/витамин\s*a|vitamin\s*a|\bva\b/i, 'vitamin_a_mcg', 'мкг'],
  [/витамин\s*c|vitamin\s*c|\bvc\b/i, 'vitamin_c_mg', 'мг'],
  [/витамин\s*d|vitamin\s*d|\bvd\b/i, 'vitamin_d_mcg', 'мкг'],
  [/витамин\s*e|vitamin\s*e|\bve\b/i, 'vitamin_e_mg', 'мг'],
  [/витамин\s*k|vitamin\s*k|\bvk\b/i, 'vitamin_k_mcg', 'мкг'],
  [/витамин\s*b12|витамин\s*b12|\bb12\b/i, 'vitamin_b12_mcg', 'мкг'],
];

function parseVerticalNutrientLine(line: string): { key: string; value: number; unit: string } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length < 2) return null;

  for (const [labelPattern, key, defaultUnit] of VERTICAL_NUTRIENT_LABELS) {
    const labelMatch = trimmed.match(new RegExp(`(${labelPattern.source})\\s*(?:\\([^)]+\\))?\\s*[:\\-]?\\s*(\\d+(?:[.,]\\d+)?)\\s*(мг|mg|мкг|mcg|г|g)?`, 'i'));
    if (labelMatch) {
      const value = numberFrom(labelMatch[2], 0);
      const unit = (labelMatch[3] || defaultUnit).toLowerCase();
      return { key, value, unit };
    }

    const reversedMatch = trimmed.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(мг|mg|мкг|mcg|г|g)?\\s*(?:\\([^)]+\\))?\\s*[:\\-]?\\s*(${labelPattern.source})`, 'i'));
    if (reversedMatch) {
      const value = numberFrom(reversedMatch[1], 0);
      const unit = (reversedMatch[2] || defaultUnit).toLowerCase();
      return { key, value, unit };
    }
  }

  return null;
}

function convertVerticalValue(value: number, unit: string, key: string): number {
  const lowerUnit = unit.toLowerCase();
  if (lowerUnit === 'мкг' || lowerUnit === 'mcg') {
    if (key.endsWith('_mg')) return value / 1000;
    return value;
  }
  if (lowerUnit === 'г' || lowerUnit === 'g') {
    if (key.endsWith('_mg')) return value * 1000;
    if (key.endsWith('_mcg')) return value * 1000000;
    return value;
  }
  return value;
}

export function parseVerticalNutritionTable(text: string): NutritionMicros & { p?: number; f?: number; c?: number } {
  const lines = text.split(/\r?\n/).map(l => normalizeOcrArtifacts(l)).filter(l => l.trim().length > 1);
  const result: NutritionMicros & { p?: number; f?: number; c?: number } = {};

  for (const line of lines) {
    const parsed = parseVerticalNutrientLine(line);
    if (!parsed) continue;

    const convertedValue = convertVerticalValue(parsed.value, parsed.unit, parsed.key);

    if (parsed.key === 'p' || parsed.key === 'f' || parsed.key === 'c') {
      result[parsed.key] = convertedValue;
    } else {
      result[parsed.key] = convertedValue;
    }
  }

  return result;
}

const MICRO_LABELS: Array<[RegExp, string, string]> = [
  [/натри|sodium|\bna\b/i, 'sodium_mg', 'mg'], [/кали|potassium|\bk\b/i, 'potassium_mg', 'mg'],
  [/магни|magnesium|\bmg\b/i, 'magnesium_mg', 'mg'], [/кальци|calcium|\bca\b/i, 'calcium_mg', 'mg'],
  [/желез|iron|\bfe\b/i, 'iron_mg', 'mg'], [/цинк|zinc|\bzn\b/i, 'zinc_mg', 'mg'],
  [/фосфор|phosphorus|\bp\b/i, 'phosphorus_mg', 'mg'], [/витамин\s*a|vitamin\s*a|\bvit\.?\s*a\b/i, 'vitamin_a_mcg', 'mcg'],
  [/витамин\s*c|vitamin\s*c|\bvit\.?\s*c\b/i, 'vitamin_c_mg', 'mg'], [/витамин\s*d|vitamin\s*d|\bvit\.?\s*d\b/i, 'vitamin_d_mcg', 'mcg'],
  [/витамин\s*e|vitamin\s*e|\bvit\.?\s*e\b/i, 'vitamin_e_mg', 'mg'], [/витамин\s*k|vitamin\s*k|\bvit\.?\s*k\b/i, 'vitamin_k_mcg', 'mcg'],
  [/b12|витамин\s*b12|vitamin\s*b12/i, 'vitamin_b12_mcg', 'mcg'], [/клетчат|fiber/i, 'fiber_g', 'g'], [/сахар|sugar/i, 'sugar_g', 'g'],
];

export function parseMicroLine(line: string): NutritionMicros {
  const result: NutritionMicros = {};
  const keys: Record<string, string> = { натрий: 'sodium_mg', sodium: 'sodium_mg', na: 'sodium_mg', калий: 'potassium_mg', potassium: 'potassium_mg', k: 'potassium_mg', магний: 'magnesium_mg', magnesium: 'magnesium_mg', кальций: 'calcium_mg', calcium: 'calcium_mg', ca: 'calcium_mg', железо: 'iron_mg', iron: 'iron_mg', fe: 'iron_mg', цинк: 'zinc_mg', zinc: 'zinc_mg', zn: 'zinc_mg', фосфор: 'phosphorus_mg', phosphorus: 'phosphorus_mg', p: 'phosphorus_mg' };
  // Границы слова обязательны: без них `na` матчил «baNAna 120 ккал» и
  // записывал 120 мг натрия в продукт, где натрий не указан. `mg` как ярлык
  // магния убран — в таблицах это единица измерения («Sodium 130 mg»).
  for (const match of line.matchAll(/(?:^|[^А-Яа-яЁёA-Za-z])(натрий|sodium|na|калий|potassium|k|магний|magnesium|кальций|calcium|ca|железо|iron|fe|цинк|zinc|zn|фосфор|phosphorus|p)(?![А-Яа-яЁёA-Za-z])\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\s*(мг|mg|мкг|mcg|г|g)?/gi)) {
    const value = numberFrom(match[2], 0);
    const unit = (match[3] || 'mg').toLowerCase();
    result[keys[match[1].toLowerCase()]] = Math.round((unit === 'г' || unit === 'g' ? value * 1000 : value) * 100) / 100;
  }
  const vitamins: Array<[RegExp, string, string]> = [
    [/vit(?:amin)?\s*a|витамин\s*a|\bva\b/i, 'vitamin_a_mcg', 'mcg'],
    [/vit(?:amin)?\s*c|витамин\s*c|\bvc\b/i, 'vitamin_c_mg', 'mg'],
    [/vit(?:amin)?\s*d|витамин\s*d|\bvd\b/i, 'vitamin_d_mcg', 'mcg'],
    [/vit(?:amin)?\s*e|витамин\s*e|\bve\b/i, 'vitamin_e_mg', 'mg'],
    [/vit(?:amin)?\s*k|витамин\s*k|\bvk\b/i, 'vitamin_k_mcg', 'mcg'],
    [/vit(?:amin)?\s*b12|витамин\s*b12|\bb12\b/i, 'vitamin_b12_mcg', 'mcg'],
  ];
  for (const [label, key, defaultUnit] of vitamins) {
    const match = line.match(new RegExp(`(?:${label.source})\\s*[:\\-]?\\s*(\\d+(?:[.,]\\d+)?)\\s*(мг|mg|мкг|mcg|г|g)?`, 'i'));
    if (!match) continue;
    const value = numberFrom(match[1], 0);
    const unit = (match[2] || defaultUnit).toLowerCase();
    result[key] = Math.round((unit === 'г' || unit === 'g' ? value * 1000 : value) * 100) / 100;
  }
  for (const [label, key, defaultUnit] of MICRO_LABELS) {
    if (result[key] !== undefined) continue; // skip: already set by prefix/vitamin loops
    const match = line.match(new RegExp(`(?:${label.source})\\s*[:\\-]?\\s*(\\d+(?:[.,]\\d+)?)\\s*(мг|mg|мкг|mcg|г|g)?`, 'i'));
    if (!match) continue;
    const value = numberFrom(match[1], 0);
    const unit = (match[2] || defaultUnit).toLowerCase();
    result[key] = Math.round((unit === 'г' || unit === 'g' ? value * 1000 : value) * 100) / 100;
  }
  return result;
}

// More resilient regex patterns for messy OCR text
const FATSECRET_ITEM_REGEX = /^\s*(.+?)\s+(\d+(?:[.,]\d+)?(?:\s+\d+)*)\s*(г|мл|шт|кусок|порция|сервинг|ст\.л\.|ч\.л\.|oz|ml|g|serving|slice|cup|tbsp|tsp)?\s*[,/]?\s*(\d+(?:[.,]\d+)?(?:\s+\d+)*)\s*(ккал|кал|kcal)/i;
const FATSECRET_TOTAL_REGEX = /итого|всего|total|daily\s+total|сумма|итог/i;
const FATSUCCESS_MACRO_LINE = /(\d+(?:[.,]\d+)?(?:\s+\d+)*)\s*(ккал|кал|kcal|белки?|жиры?|углевод|угл|жиры|бел|протеин|б|ж|у|carb|protein|fat|calori|cal|energy)/gi;
const MFP_LINE_REGEX = /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:(?:г|мл|шт|oz|serving|srvg|slice|cup|tbsp|шт|кус|порц|ml|g|pcs)[,.]?\s*)?(\d+(?:[.,]\d+)?)\s*(ккал|кал|kcal|cal)/i;
const MFP_MEAL_HEADING = /^(?:breakfast|lunch|dinner|snack(?:\s*\d+)?|brunch|завтрак|обед|ужин|перекус(?:\s*\d+)?|полдник|бранч)(?:\s*[:\-].*)?$/i;
const MFP_UI_NOISE = /^(?:(?:my\s*fitness\s*pal|myfitnesspal)(?:\s+food\s+diary)?|fatsecret|diary|food diary|nutrition|today|yesterday|add food|add exercise|quick add|edit diary|дневник(?:\s+питания)?|питание|сегодня|вчера|добавить еду|добавить продукт|упражнения|цели?|цель|назад|готово|сохранить|итого|всего|total|daily total|calories remaining|remaining|calories|калории|калорий осталось|осталось(?:\s+калорий)?|свернуть|копировать|premium|home|more|settings|search)$/i;
const DATE_ONLY_LINE = /^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?)$/;
const MFP_TOTAL_OR_UI_LINE = /^(?:(?:total|итого|всего)(?:\s+\d+(?:[.,]\d+)?\s*(?:ккал|кал|kcal|cal))?|calories?\s+(?:goal|remaining|consumed|burned)|daily\s+(?:total|goal)|(?:goal|remaining)\s+calories|total\s+(?:calories|protein|fat|carbs?)|калории\s+(?:цель|осталось|употреблено|осталось\s+калорий)?|калорий\s+осталось|осталось\s+калорий|цель\s+калорий|дневник\s+питания|daily\s+summary)(?:\s|$)/i;
const INLINE_MACRO_REGEX = /(?:total\s+)?(?:белки?|белок|протеин|protein|\bp\b|б)\s*[:\-]?\s*(\d+(?:\s+\d+)*(?:[.,]\d+)?)/i;
const INLINE_FAT_REGEX = /(?:total\s+)?(?:жиры?|жир|fat|\bf\b|ж)\s*[:\-]?\s*(\d+(?:\s+\d+)*(?:[.,]\d+)?)/i;
const INLINE_CARB_REGEX = /(?:углеводы?|углевод|угл|у|carbohydrates?|carbs?|carb|\bc\b)\s*[:\-]?\s*(\d+(?:\s+\d+)*(?:[.,]\d+)?)/i;
const KCAL_FIRST_REGEX = /^\s*(\d+(?:[.,]\d+)?)\s*(ккал|кал|kcal)\s+(.+?)(?:\s+(\d+(?:[.,]\d+)?)\s*(г|мл|шт|g|ml))?$/i;
// FatSecret screenshots can lose the P/F/C captions and leave numeric macro
// columns after calories: "Chicken 200 g 330 kcal 40 10 0".
const UNLABELED_MACRO_ROW_REGEX = /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(г|мл|шт|g|ml|oz|serving|порц(?:ия|ии)?)\s+(\d+(?:[.,]\d+)?)\s*(?:ккал|кал|kcal|cal)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)(?:\s|$)/i;

const RUSSIAN_FOOD_NAMES: Record<string, string> = {
  'куриная грудка': 'chicken_breast', 'курица': 'chicken_breast', 'грудка куриная': 'chicken_breast',
  'рисовая манка': 'cereal_semolina', 'манка рисовая': 'cereal_semolina', 'гарнец рисовая манка': 'cereal_semolina',
  'яичный протеин': 'supp_egg_white_powder', 'протеин яичный': 'supp_egg_white_powder', 'стоинг яичный протеин': 'supp_egg_white_powder',
  'говядина': 'beef_lean', 'стейк': 'beef_lean', 'говяжий': 'beef_lean',
  'лосось': 'salmon', 'семга': 'salmon', 'рыба': 'salmon',
  'рис': 'rice_white', 'рис белый': 'rice_white', 'рис бурый': 'rice_brown',
  'гречка': 'buckwheat', 'гречневая каша': 'buckwheat',
  'овсянка': 'oats', 'овсяные хлопья': 'oats', 'капуста овсяная': 'oats',
  'яйца': 'egg_whole', 'яйцо': 'egg_whole', 'яичный белок': 'egg_white',
  'творог': 'cottage_cheese_5', 'творог 5%': 'cottage_cheese_5',
  'банан': 'banana', 'яблоко': 'apple', 'брокколи': 'broccoli',
  'макароны': 'pasta_durum', 'паста': 'pasta_durum',
  'картофель': 'potato_boiled', 'картошка': 'potato_boiled',
  'хлеб ржаной': 'bread_rye', 'хлеб': 'bread_rye',
  'кефир': 'kefir', 'молоко': 'milk', 'сыр': 'cheese_hard',
  'орехи': 'nuts_mix', 'грецкие орехи': 'nuts_mix', 'миндаль': 'nuts_mix',
  'авокадо': 'avocado', 'шпинат': 'spinach', 'огурец': 'cucumber',
  'помидор': 'tomato', 'томат': 'tomato', 'перец': 'pepper',
  'масло оливковое': 'olive_oil', 'оливковое масло': 'olive_oil', 'кокосовое масло': 'coconut_oil', 'ворогорз кокосовое масло': 'coconut_oil',
  'сельдь': 'fish_oil_food', 'скумбрия': 'fish_oil_food',
  'протеин': 'whey_protein', 'сывороточный протеин': 'whey_protein',
  'казеин': 'casein', 'креатин': 'creatine',
  'индейка': 'turkey_breast', 'свинина': 'pork_tenderloin',
  'тунец': 'tuna_canned', 'тунец консервированный': 'tuna_canned',
  'батат': 'sweet_potato', 'ягоды': 'berries',
  'семена льна': 'seeds', 'чиа': 'seeds',
  'сливочное масло': 'butter', 'масло сливочное': 'butter',
  'йогурт': 'yogurt_greek', 'греческий йогурт': 'yogurt_greek',
  'шаурма': 'shawarma', 'пицца': 'pizza_margherita', 'бургер': 'burger',
};

const ENGLISH_FOOD_NAMES: Record<string, string> = {
  'chicken breast': 'chicken_breast', chicken: 'chicken_breast',
  beef: 'beef_lean', steak: 'beef_lean', salmon: 'salmon', fish: 'salmon',
  rice: 'rice_white', 'white rice': 'rice_white', 'brown rice': 'rice_brown',
  buckwheat: 'buckwheat', oatmeal: 'oats', oats: 'oats', eggs: 'egg_whole', egg: 'egg_whole',
  'egg white': 'egg_white', 'cottage cheese': 'cottage_cheese_5',
  banana: 'banana', apple: 'apple', broccoli: 'broccoli', pasta: 'pasta_durum',
  potato: 'potato_boiled', 'sweet potato': 'sweet_potato', 'rye bread': 'bread_rye', bread: 'bread_rye',
  kefir: 'kefir', milk: 'milk', cheese: 'cheese_hard', nuts: 'nuts_mix',
  walnuts: 'nuts_mix', almonds: 'nuts_mix', avocado: 'avocado', spinach: 'spinach',
  cucumber: 'cucumber', tomato: 'tomato', pepper: 'pepper', 'olive oil': 'olive_oil', 'coconut oil': 'coconut_oil',
  protein: 'whey_protein', 'whey protein': 'whey_protein', casein: 'casein', creatine: 'creatine',
  turkey: 'turkey_breast', pork: 'pork_tenderloin', tuna: 'tuna_canned', berries: 'berries',
  'flax seeds': 'seeds', chia: 'seeds', butter: 'butter', yogurt: 'yogurt_greek',
  shawarma: 'shawarma', pizza: 'pizza_margherita', burger: 'burger',
};

function matchRussianFood(text: string): string | null {
  const lower = normalizeFoodText(text);
  const aliases = { ...RUSSIAN_FOOD_NAMES, ...ENGLISH_FOOD_NAMES };
  // Specific product names must win over broad aliases such as "рис",
  // "протеин" or "масло".
  for (const [name, id] of Object.entries(aliases).sort(([left], [right]) => right.length - left.length)) {
    if (lower.includes(normalizeFoodText(name))) return id;
  }
  return null;
}

/**
 * Канонический продукт по точному алиасу («гречневая каша» → buckwheat,
 * «куриная грудка» → chicken_breast). undefined — алиаса нет.
 * Нужен голосовому разбору: алиасы точные, в отличие от нестрогого scanFoods,
 * который на падежах («сметана» → «Тан») цепляет чужие продукты по подстроке.
 */
export function resolveFoodAlias(name: string): FoodItem | undefined {
  const norm = normalizeFoodText(name);
  if (!norm) return undefined;
  const aliases = { ...RUSSIAN_FOOD_NAMES, ...ENGLISH_FOOD_NAMES };
  // Только вся фраза целиком: иначе «протеин» внутри «протеиновый батончик»
  // подменял батончик порошком, «молоко» — «кофе с молоком», а «яйцо» —
  // «омлет из 2 яиц».
  for (const [alias, id] of Object.entries(aliases).sort(([left], [right]) => right.length - left.length)) {
    if (normalizeFoodText(alias) !== norm) continue;
    const food = FOOD_DB.find((item) => item.id === id);
    if (food) return food;
  }
  return undefined;
}

function normalizeFoodText(text: string): string {
  const latinToCyrillic: Record<string, string> = {
    'A': 'а', 'a': 'а',
    'B': 'б', 'b': 'б',
    'C': 'с', 'c': 'с',
    'E': 'е', 'e': 'е',
    'H': 'н', 'h': 'н',
    'K': 'к', 'k': 'к',
    'M': 'м', 'm': 'м',
    'N': 'и', 'n': 'и',
    'O': 'о', 'o': 'о',
    'P': 'р', 'p': 'р',
    'T': 'т', 't': 'т',
    'X': 'х', 'x': 'х',
    'y': 'у',
    '0': 'о',
    '1': 'и',
    '3': 'з',
    '6': 'б',
    '8': 'в',
  };
  return text.toLowerCase().split('').map(ch => latinToCyrillic[ch] || ch).join('').replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, ' ').trim();
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = a[i - 1] === b[j - 1]
        ? diagonal
        : Math.min(diagonal + 1, row[j] + 1, row[j - 1] + 1);
      diagonal = above;
    }
  }
  return row[b.length];
}

/**
 * Совпадение слова запроса со словом каталога.
 * maxDist=0 — точное совпадение.
 *
 * Допуск на опечатки сделан ЗАВИСИМЫМ от длины слова: русские формы одного
 * продукта расходятся больше чем на 1 символ («куриная» ↔ «курица» = 2 ошибки,
 * «творожный» ↔ «творог» = 3), и при жёстком допуске 1 OCR-название не находило
 * продукт вообще. Короткие слова по-прежнему требуют точного совпадения —
 * иначе «рис»/«масло» начинают матчить лишнее.
 */
function wordMatches(queryWord: string, candidate: string, maxDist: number): boolean {
  if (candidate.includes(queryWord)) return true;
  // Частичное совпадение слова («рис пропаренный» → «рис», «куриная» → «курица»).
  // Кандидат обязан быть не короче 3 символов: иначе 1–2-буквенные слова названий
  // («фалафель В пите», «молоко И сахар») матчили любой запрос, содержащий такую
  // букву, — мусор вроде «квыртзп хщшгнекв» уходил в реальный продукт.
  if (candidate.length >= 3 && queryWord.includes(candidate)) return true;
  if (queryWord.length >= 5 && candidate.length >= 5) {
    if (maxDist <= 0) return false;
    // Для длинных слов допускаем 2 ошибки: русские падежи меняют больше одного
    // символа (куриная→курица), и допуск 1 терял продукт целиком.
    const allowed = queryWord.length >= 7 && candidate.length >= 7 ? 2 : maxDist;
    return editDistance(queryWord, candidate) <= allowed;
  }
  return false;
}

/** Поиск по каталогу: сколько слов запроса нашли пару. */
function scanFoods(foods: FoodItem[], words: string[], maxDist: number): FoodItem | undefined {
  return foods
    .map(food => {
      const foodWords = normalizeFoodText(food.name).split(/\s+/);
      const score = words.reduce(
        (total, word) => total + (foodWords.some(candidate => wordMatches(word, candidate, maxDist)) ? 1 : 0),
        0,
      );
      const exactWord = words.some(word => foodWords.includes(word));
      return { food, score, exactWord };
    })
    .filter(result => result.score > 0 && (words.length <= 1 || result.exactWord || result.score >= 2))
    .sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length)[0]?.food;
}

/** Matches OCR names to the local food database, including partial word matches.
 * Pass `extraCatalog` for USDA/external foods as a secondary fallback. */
export function findFood(name: string, extraCatalog?: FoodItem[]): FoodItem | undefined {
  const query = normalizeFoodText(name);
  if (!query) return undefined;
  const words = query.split(/\s+/).filter(word => word.length > 2);

  // Шаг А: явные бренды РФ / сети / кафе / псиллиум / ветчина — приоритетно ищем в RF-каталогах,
  // чтобы «Батончик Bombbar» / «Йогурт Epica» / «Додстер Додо» не подменялись обобщённой позицией из FOOD_DB.
  if (RF_BRAND_HINT_RE.test(name)) {
    const ruCatalog = getRuExtraCatalog();
    const ruMatch = searchLocalFoods(ruCatalog, name, 1)[0];
    if (ruMatch && ruMatch.score <= 5) return ruMatch.item;
    const ruScan = scanFoods(ruCatalog, words, 1);
    if (ruScan) return ruScan;
  }

  const directId = matchRussianFood(name);
  if (directId) {
    const byId = FOOD_DB.find(food => food.id === directId);
    if (byId) return byId;
  }
  const dbResult = scanFoods(FOOD_DB, words, 1);
  if (dbResult) return dbResult;
  // Второй проход — только если точный/1-ошибочный ничего не нашёл. Поэтому
  // всё, что находилось раньше, находится РОВНО так же: этот проход аддитивный.
  if (!dbResult) {
    const relaxed = scanFoods(FOOD_DB, words, 2);
    if (relaxed) return relaxed;
  }

  // Шаг C: RF-супермаркеты, кафе, гастрономия и клетчатка — фолбэк перед внешним USDA.
  const ruCatalog = getRuExtraCatalog();
  const ruFallback = scanFoods(ruCatalog, words, 1);
  if (ruFallback) return ruFallback;
  const ruLocal = searchLocalFoods(ruCatalog, name, 1)[0];
  if (ruLocal && ruLocal.score <= 4) return ruLocal.item;

  // Fallback: search extra catalog (USDA_FOODS, etc.)
  if (extraCatalog && extraCatalog.length > 0) {
    return extraCatalog
      .map(food => {
        if (!food || typeof food.name !== 'string' || !food.name.trim()) return { food, score: 0 };
        const foodWords = normalizeFoodText(food.name).split(/\s+/);
        // Внешний каталог (USDA) — прежний допуск 1: меняем только то, что
        // не находилось, поведение существующих совпадений сохраняем.
        const score = words.reduce((total, word) => total + (foodWords.some(candidate => wordMatches(word, candidate, 1)) ? 1 : 0), 0);
        return { food, score };
      })
      .filter(result => result.score > 0)
      .sort((a, b) => b.score - a.score || (a.food.name || '').length - (b.food.name || '').length)[0]?.food;
  }
  return undefined;
}

function numberFrom(text: string | undefined, fallback: number): number {
  const value = Number.parseFloat((text || '').replace(/,/g, '.').replace(/\s+/g, ''));
  return Number.isFinite(value) ? value : fallback;
}

export function foodMicrosPer100(food?: FoodItem): NutritionMicros {
  const source = food?.micros || {};
  const map: Record<string, string> = { Ca: 'calcium_mg', Fe: 'iron_mg', Mg: 'magnesium_mg', P: 'phosphorus_mg', K: 'potassium_mg', Na: 'sodium_mg', Zn: 'zinc_mg', Se: 'selenium_mcg', VitA: 'vitamin_a_mcg', VitC: 'vitamin_c_mg', VitD: 'vitamin_d_mcg', VitE: 'vitamin_e_mg', VitK: 'vitamin_k_mcg', VitB12: 'vitamin_b12_mcg' };
  const out = Object.entries(map).reduce<NutritionMicros>((acc, [from, to]) => {
    const value = source[from];
    if (typeof value === 'number' && Number.isFinite(value)) acc[to] = value;
    return acc;
  }, {});
  // Клетчатка в FOOD_DB/OFF/USDA лежит в верхнеуровневом `fiber`, у распознанной
  // этикетки — в `micros.fiber_g`; без неё микро дневника недоучитывают её.
  const fiber = fiberPer100(food as any);
  if (fiber > 0 && out.fiber_g === undefined) out.fiber_g = fiber;
  return out;
}

export function fillMissingMicros(
  name: string,
  grams: number,
  existing: NutritionMicros = {},
  resolvedFood?: FoodItem,
): NutritionMicros {
  const out: NutritionMicros = { ...existing };
  // Клетчатка живёт под двумя ключами: `Fiber` в micros FOOD_DB и `fiber_g` —
  // канон дневника. Переносим в канон и убираем дубль, иначе агрегат дня
  // считает её дважды, а UI (читает только fiber_g) показывает ноль.
  const legacyFiber = Number((out as any).Fiber);
  if (legacyFiber > 0) {
    if (!(Number((out as any).fiber_g) > 0)) (out as any).fiber_g = legacyFiber;
    delete (out as any).Fiber;
  }
  const food = resolvedFood || findFood(name);
  if (!food || !Number.isFinite(grams) || grams <= 0) return out;
  const factor = grams / 100;
  return Object.entries(foodMicrosPer100(food)).reduce<NutritionMicros>((acc, [key, value]) => {
    if (acc[key] === undefined) acc[key] = Math.round(value * factor * 100) / 100;
    return acc;
  }, out);
}

export function quantityToGrams(qty: string, food?: FoodItem): number {
  const value = numberFrom(qty, 100);
  const unit = qty.toLowerCase();
  if (/шт|pcs?|piece|яиц/.test(unit)) {
    if (food?.id.includes('egg')) return value * 50;
    if (food?.id.includes('banana')) return value * 120;
    if (food?.id.includes('apple')) return value * 180;
    return value * 100;
  }
  if (/ст\.?\s*л|tbsp/.test(unit)) return value * 15;
  if (/ч\.?\s*л|tsp/.test(unit)) return value * 5;
  if (/\boz\b/.test(unit)) return value * 28.3495;
  if (/\bcup\b/.test(unit)) return value * 240;
  if (/\bslice\b/.test(unit)) return value * 30;
  if (/\bserving\b|\bsrvg\b/.test(unit)) return value * 100;
  return value;
}

function normalizeItem(name: string, qty: string, kcal: number, p: number, f: number, c: number, micros: NutritionMicros = {}) {
  const directId = matchRussianFood(name);
  const food = findFood(name);
  let weight = Math.max(1, quantityToGrams(qty, food));
  const providedKcal = Number.isFinite(kcal) ? Math.max(0, kcal) : 0;
  const safeP = Number.isFinite(p) ? Math.max(0, p) : 0;
  const safeF = Number.isFinite(f) ? Math.max(0, f) : 0;
  const safeC = Number.isFinite(c) ? Math.max(0, c) : 0;
  const macroKcal = safeP * 4 + safeF * 9 + safeC * 4;
  const safeKcal = providedKcal || Math.round(macroKcal);
  // OCR can move a column value into another field. Reject impossible macro
  // combinations instead of persisting them as real nutrition data.
  const macrosPlausible = macroKcal === 0 || safeKcal === 0 || macroKcal <= safeKcal * 1.35;
  const hasMacros = safeKcal > 0 || safeP > 0 || safeF > 0 || safeC > 0;
  const hasAnyMacros = safeP > 0 || safeF > 0 || safeC > 0;
  // OCR-колонки есть, но противоречат ккал: брать вместо них значения из БД
  // нельзя — это значения, которых на снимке НЕ БЫЛО (дневник — факт, а не
  // додумывание). В этом случае макросы обнуляются, ккал сохраняются.
  // Если колонок не было вовсе — подстановка из БД остаётся прежней.
  let rejectOcrMacros = !macrosPlausible && hasAnyMacros;

  // ── Физические предохранители ──────────────────────────────────────────
  // Ни один продукт не даёт больше ~9 ккал/г (чистый жир). Если порция это
  // превышает, OCR перепутал цифру в граммах («1З0» → 1) или в ккал, и без
  // проверки в дневник уезжали «44500 ккал / 100 г» и 900 г белка.
  // Тогда верим ккал (крупное число читается устойчивее) и восстанавливаем
  // порцию по калорийности каталога: 455 ккал манки → 130 г, а не 1 г.
  let ocrSuspicious = false;
  if (providedKcal > 0 && weight > 0 && providedKcal / weight > 9.5) {
    ocrSuspicious = true;
    if (food && food.kcal > 0) {
      const inferred = Math.round((providedKcal / food.kcal) * 100);
      if (inferred >= 5 && inferred <= 3000) weight = inferred;
    }
  }
  let portionKcal = safeKcal;
  let multiplier = weight / 100;
  // На 100 г не бывает больше ~900 ккал — остальное арифметический мусор
  // после съехавшей порции.
  if (portionKcal > 0 && portionKcal / multiplier > 950) {
    ocrSuspicious = true;
    if (food && food.kcal > 0) portionKcal = Math.round(food.kcal * multiplier);
    else portionKcal = Math.round(900 * multiplier);
  }
  // Больше 100 г макроса на 100 г продукта не бывает (даже чистый сахар/жир).
  if (hasAnyMacros && Math.max(safeP, safeF, safeC) / multiplier > 100.5) {
    ocrSuspicious = true;
    rejectOcrMacros = true;
  }
  // Строка дневника часто содержит только ккал («Овсянка 100 г 350 ккал»).
  // Макросы из БД раньше подставлялись без пересчёта: 350 ккал и 2,5 г белка,
  // как у варёной овсянки на воде (71 ккал). Приводим их к калорийности строки.
  const dbScale = providedKcal > 0 && !hasAnyMacros && (food?.kcal || 0) > 0
    ? Math.min(6, Math.max(0.2, providedKcal / ((food as FoodItem).kcal * multiplier)))
    : 1;
  const confidenceBase = food
    ? (directId ? (hasMacros ? 0.95 : 0.85) : hasAnyMacros ? 0.6 : 0.4)
    : (hasAnyMacros ? 0.5 : 0.3);
  const confidence = ocrSuspicious ? Math.min(confidenceBase, 0.35) : confidenceBase;
  const displayName = name
    .replace(/^(?:завтрак|обед|ужин|перекус|бранч|полдник|breakfast|lunch|dinner|snack)\s*[:\-–—|,]?\s*/i, '')
    .replace(/^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\s*/, '')
    .replace(/[›>‹<'"]+/g, ' ')
    .trim();
  const normalizedDisplayName = /кокосов.*масл|coconut\s+oil/i.test(displayName)
    ? 'Кокосовое масло'
    : /рисов.*манк|манк.*рисов/i.test(displayName)
    ? 'Рисовая манка'
    : /яичн.*протеин|протеин.*яичн/i.test(displayName)
    ? 'Яичный протеин'
    : displayName;
  return {
    name: normalizedDisplayName || food?.name || 'Блюдо',
    qty,
    qtyGrams: Math.round(weight),
    kcal: (providedKcal > 0 || hasAnyMacros) ? Math.round(portionKcal / multiplier) : food?.kcal || 0,
    p: hasMacros && macrosPlausible && !rejectOcrMacros ? Math.round((safeP || (food?.protein || 0) * multiplier * dbScale) / multiplier * 10) / 10 : (rejectOcrMacros ? 0 : Math.round((food?.protein || 0) * dbScale * 10) / 10),
    f: hasMacros && macrosPlausible && !rejectOcrMacros ? Math.round((safeF || (food?.fat || 0) * multiplier * dbScale) / multiplier * 10) / 10 : (rejectOcrMacros ? 0 : Math.round((food?.fat || 0) * dbScale * 10) / 10),
    c: hasMacros && macrosPlausible && !rejectOcrMacros ? Math.round((safeC || (food?.carbs || 0) * multiplier * dbScale) / multiplier * 10) / 10 : (rejectOcrMacros ? 0 : Math.round((food?.carbs || 0) * dbScale * 10) / 10),
    micros,
    foodId: food?.id,
    category: food?.category,
    confidence: Math.round(confidence * 100) / 100,
  };
}

function attachMicros(meal: ParsedMeal | null, line: string): boolean {
  if (!meal || meal.items.length === 0) return false;
  const micros = parseMicroLine(line);
  if (Object.keys(micros).length === 0) return false;
  const looksLikeMicroRow = /^(?:натри|кали|магни|кальци|желез|цинк|фосфор|витамин|vitamin|vit\b|b12\b|sodium|potassium|magnesium|calcium|iron|zinc|fiber|клетчат|na\b|k\b|mg\b|ca\b|fe\b|zn\b|p\b)/i.test(line.trim()) || Object.keys(micros).length >= 2;
  if (looksLikeMicroRow) {
    const item = meal.items[meal.items.length - 1];
    item.micros = { ...(item.micros || {}), ...micros };
    return true;
  }
  return false;
}

/**
 * Заголовок таблицы микроэлементов → список ключей в порядке колонок.
 *
 * Раньше функция возвращала ВСЕ 13 ключей для любой строки без цифр — даже
 * для «Завтрак». Следующая строка вида «2,8 3,2 4,7» превращалась в
 * натрий/калий/магний вместо макросов. Теперь в список попадают только
 * реально упомянутые в заголовке элементы. Латинские символы (Na, K, Mg)
 * ищем с учётом регистра: «Mg» — магний, а «mg» — миллиграммы.
 */
function parseMicroTableHeader(line: string): string[] {
  if (/\d/.test(line)) return [];
  type Spec = { words: RegExp; symbol?: string; base: string; defaultUnit: string };
  const specs: Spec[] = [
    { words: /sodium|натри/i, symbol: 'Na', base: 'sodium', defaultUnit: 'mg' },
    { words: /potassium|кали/i, symbol: 'K', base: 'potassium', defaultUnit: 'mg' },
    { words: /magnesium|магни/i, symbol: 'Mg', base: 'magnesium', defaultUnit: 'mg' },
    { words: /calcium|кальци/i, symbol: 'Ca', base: 'calcium', defaultUnit: 'mg' },
    { words: /iron|желез/i, symbol: 'Fe', base: 'iron', defaultUnit: 'mg' },
    { words: /zinc|цинк/i, symbol: 'Zn', base: 'zinc', defaultUnit: 'mg' },
    { words: /phosphorus|фосфор/i, symbol: 'P', base: 'phosphorus', defaultUnit: 'mg' },
    { words: /vit(?:amin)?\s*a|витамин\s*a/i, base: 'vitamin_a', defaultUnit: 'mcg' },
    { words: /vit(?:amin)?\s*c|витамин\s*c/i, base: 'vitamin_c', defaultUnit: 'mg' },
    { words: /vit(?:amin)?\s*d|витамин\s*d/i, base: 'vitamin_d', defaultUnit: 'mcg' },
    { words: /vit(?:amin)?\s*e|витамин\s*e/i, base: 'vitamin_e', defaultUnit: 'mg' },
    { words: /vit(?:amin)?\s*k|витамин\s*k/i, base: 'vitamin_k', defaultUnit: 'mcg' },
    { words: /vit(?:amin)?\s*b12|витамин\s*b12|\bb12\b/i, base: 'vitamin_b12', defaultUnit: 'mcg' },
  ];
  const unitPattern = '(мг|mg|мкг|mcg|г|g)';
  const keys: string[] = [];
  for (const spec of specs) {
    if (!spec.words.test(line) && !(spec.symbol && new RegExp(`(?:^|[^A-Za-z])${spec.symbol}(?![a-z])`).test(line))) continue;
    let unit = spec.defaultUnit;
    const wordUnit = line.match(new RegExp(`(?:${spec.words.source})[^()]{0,16}\\(\\s*${unitPattern}\\s*\\)`, 'i'));
    const symbolUnit = spec.symbol
      ? line.match(new RegExp(`(?:^|[^A-Za-z])${spec.symbol}\\s*\\(\\s*${unitPattern}\\s*\\)`))
      : null;
    if (wordUnit) unit = wordUnit[1].toLowerCase();
    else if (symbolUnit) unit = symbolUnit[1].toLowerCase();
    const suffix = unit === 'г' || unit === 'g' ? '_g' : unit === 'мкг' || unit === 'mcg' ? '_mcg' : '_mg';
    keys.push(`${spec.base}${suffix}`);
  }
  return keys;
}

function parseMicroTableValues(line: string, keys: string[]): NutritionMicros {
  if (keys.length === 0 || !/^[\d\s,.;|+\-—–]+(?:\s*(?:mg|мг|mcg|мкг))?$/i.test(line.trim())) return {};
  const cells = line.split(/[\s,;|]+/).filter(Boolean);
  return keys.reduce<NutritionMicros>((out, key, index) => {
    const cell = cells[index];
    if (!cell || /^[—–-]+$/.test(cell)) return out;
    const value = numberFrom(cell, NaN);
    if (Number.isFinite(value)) out[key] = value;
    return out;
  }, {});
}

function parseDelimitedItem(line: string) {
  const parts = line.split(/[;\t|]/).map(part => part.trim()).filter(Boolean);
  if (parts.length < 4) return null;
  const name = parts[0];
  const quantity = parts[1]?.match(/^(\d+(?:[.,]\d+)?)\s*(г|мл|шт|g|ml|pcs?)?$/i);
  const numbers = parts.slice(quantity ? 2 : 1)
    .map(part => Number.parseFloat(part.replace(',', '.')))
    .filter(value => Number.isFinite(value));
  if (!name || !quantity || numbers.length < 3) return null;
  const [kcal, p, f, c = 0] = numbers;
  return normalizeItem(name, `${quantity[1]} ${quantity[2] || 'г'}`, kcal, p, f, c);
}

function dedupeMeals(meals: ParsedMeal[]): ParsedMeal[] {
  const grouped = new Map<string, ParsedMeal>();
  for (const meal of meals) {
    const key = `${meal.date}|${mealTypeKey(meal.mealType)}`;
    const existing = grouped.get(key);
    if (existing) existing.items.push(...meal.items);
    else grouped.set(key, { ...meal, items: [...meal.items] });
  }
  return [...grouped.values()].map(meal => ({
    ...meal,
    items: meal.items.filter((item, index, all) => {
      const key = [item.foodId || normalizeFoodText(item.name), item.qtyGrams || item.qty].join('|');
      const duplicate = all.findIndex(candidate => [candidate.foodId || normalizeFoodText(candidate.name), candidate.qtyGrams || candidate.qty].join('|') === key);
      if (duplicate !== index) {
        all[duplicate].micros = { ...(all[duplicate].micros || {}), ...(item.micros || {}) };
        return false;
      }
      return true;
    }),
  })).filter(meal => meal.items.length > 0);
}

function mealTypeKey(value: string): string {
  const raw = value.toLowerCase();
  const normalized = normalizeFoodText(value);
  if (/завтрак|breakfast/.test(raw) || /завтрак/.test(normalized)) return 'breakfast';
  if (/обед|lunch/.test(raw) || /обед/.test(normalized)) return 'lunch';
  if (/ужин|dinner/.test(raw) || /ужин/.test(normalized)) return 'dinner';
  if (/перекус|snack|бранч|brunch|полдник/.test(raw) || /перекус|бранч|полдник/.test(normalized)) return 'snack';
  // The two nutrition parsers use different fallback labels for an input
  // without a meal heading. Treat them as the same bucket so one OCR row is
  // not returned twice.
  if (/^(?:общее|при[её]м пищи|общий|meal)$/.test(normalized)) return 'generic';
  return normalized;
}

function parseMacroValue(text: string, patterns: RegExp[]): { kcal: number; p: number; f: number; c: number } {
  const result = { kcal: 0, p: 0, f: 0, c: 0 };
  for (const pattern of patterns) {
    let m: RegExpExecArray | null;
    pattern.lastIndex = 0;
    while ((m = pattern.exec(text)) !== null) {
      const rawVal = m[1].replace(/\s+/g, '').replace(',', '.');
      const val = parseFloat(rawVal);
      const unit = m[2].toLowerCase();
      if (/ккал|кал|cal/i.test(unit)) result.kcal = val;
      else if (/бел|прот|б|protein/i.test(unit)) result.p = val;
      else if (/жир|ж|fat/i.test(unit)) result.f = val;
      else if (/угл|карб|у|carb/i.test(unit)) result.c = val;
    }
  }
  // FatSecret often places the label before its value ("Protein 40 g"),
  // while compact exports put the value first. Explicit labels win when both
  // forms are present on one OCR line.
  const labeled = parseMacroLabel(text);
  if (INLINE_MACRO_REGEX.test(text)) result.p = labeled.p;
  if (INLINE_FAT_REGEX.test(text)) result.f = labeled.f;
  if (INLINE_CARB_REGEX.test(text)) result.c = labeled.c;
  return result;
}

export function parseNutritionScreenshot(text: string): ParsedMeal[] {
  if (typeof text !== 'string' || !text.trim()) return [];
  const today = localTodayDate();
  const sourceLines = text.split(/\r?\n/).map(l => normalizeOcrArtifacts(l)).filter(l => l.trim().length > 2);
  const lines = reconstructFoodRows(reconstructFatSecretDiaryRows(sourceLines));
  const meals: ParsedMeal[] = [];
  let currentMeal: ParsedMeal | null = null;
  let microTableKeys: string[] = [];

  const dateRegex = /(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/;
  const mealRegex = /(завтрак|обед|ужин|перекус|бранч|полдник|snack|lunch|dinner|breakfast|перекус\s*\d)/i;
  const totalRegex = /итого|всего|total|daily\s*total|дневная|дневной/i;
  const macroPattern = FATSUCCESS_MACRO_LINE;

  for (const line of lines) {
    if (totalRegex.test(line)) continue;

    const dateMatch = line.match(dateRegex);
    if (dateMatch && !currentMeal) {
      currentMeal = { date: normalizeScreenshotDate(dateMatch[0], today), mealType: 'Общее', items: [] };
      meals.push(currentMeal);
    }

    const mealMatch = line.match(mealRegex);
    if (mealMatch) {
      currentMeal = { date: currentMeal?.date || today, mealType: mealMatch[0], items: [] };
      meals.push(currentMeal);
    }

    if (!currentMeal) {
      currentMeal = { date: today, mealType: 'Общее', items: [] };
      meals.push(currentMeal);
    }

    const tableHeader = parseMicroTableHeader(line);
    if (tableHeader.length >= 2) { microTableKeys = tableHeader; continue; }
    const tableMicros = parseMicroTableValues(line, microTableKeys);
    if (Object.keys(tableMicros).length > 0 && currentMeal.items.length > 0) {
      const item = currentMeal.items[currentMeal.items.length - 1];
      item.micros = { ...(item.micros || {}), ...tableMicros };
      continue;
    }

    if (attachMicros(currentMeal, line)) continue;
    if (attachMacros(currentMeal, line)) continue;
    if (currentMeal.items.length === 0 && isStandaloneNutritionValue(line)) continue;

    const unlabeledMacroItem = parseUnlabeledMacroRow(line);
    if (unlabeledMacroItem) {
      currentMeal.items.push(unlabeledMacroItem);
      continue;
    }

    const delimitedItem = parseDelimitedItem(line);
    if (delimitedItem) {
      currentMeal.items.push(delimitedItem);
      continue;
    }

    // Компактная строка «Имя 200 г · 330 ккал · Б 40 Ж 10 У 0» должна
    // разбираться ДО общих regex-ов: FATSECRET_ITEM_REGEX иначе «съедает»
    // часть числа 330 как количество (33 г) и берёт «200 г -» за название.
    const compactItem = parseCompactDiaryRow(line);
    if (compactItem !== undefined) {
      if (compactItem) currentMeal.items.push(compactItem);
      continue;
    }

    const fsMatch = line.match(FATSECRET_ITEM_REGEX);
    if (fsMatch) {
      const name = fsMatch[1].trim();
      const qtyStr = fsMatch[2] ? `${fsMatch[2]} ${fsMatch[3] || 'г'}` : '100 г';
       const macros = parseMacroValue(line, [macroPattern]);
       const kcal = numberFrom(fsMatch[4], macros.kcal || 0);
      currentMeal.items.push(normalizeItem(name, qtyStr, kcal, macros.p, macros.f, macros.c));
      continue;
    }

    const mfpMatch = line.match(MFP_LINE_REGEX);
    if (mfpMatch) {
      const name = mfpMatch[1].trim();
       const kcal = numberFrom(mfpMatch[3], 0);
      const qtyStr = mfpMatch[2] ? `${mfpMatch[2]} г` : '100 г';
      const macros = parseMacroValue(line, [macroPattern]);
       currentMeal.items.push(normalizeItem(name, qtyStr, kcal || macros.kcal, macros.p, macros.f, macros.c));
      continue;
    }

    // Fallback: try to parse macros from line directly
    const macros = parseMacroValue(line, [macroPattern]);
    if (macros.kcal > 0 || macros.p > 0 || macros.f > 0 || macros.c > 0) {
      // Try to extract name (text before first number)
      const nameMatch = line.match(/^(.+?)\s*\d/);
      const name = nameMatch ? nameMatch[1].trim() : 'Неизвестно';
      // Строка, начинающаяся с числа, — это остаток колонок, а не продукт:
      // раньше из неё рождались позиции «200 г -» с выдуманными макросами.
      const nameLooksReal = (name.match(/[А-Яа-яЁёA-Za-z]/g) || []).length >= 2;
      if (!nameLooksReal) continue;
      const qtyMatch = line.match(/(\d+(?:[.,]\d+)?)\s*(г|мл|шт|кусок|ложк|порц)/i);
      const qty = qtyMatch ? qtyMatch[0] : '100 г';
      currentMeal.items.push(normalizeItem(name, qty, macros.kcal, macros.p, macros.f, macros.c));
    }

    const foodOnlyMatch = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(г|мл|g|ml)$/i);
    if (foodOnlyMatch && findFood(foodOnlyMatch[1])) {
      const candidateName = foodOnlyMatch[1].trim();
      const looksLikeNutrientLabel = /^(?:белки?|жиры?|углеводы?|натрий|калий|магний|кальций|железо|цинк|фосфор|клетчатка|витамин|sodium|potassium|magnesium|calcium|iron|zinc|fiber|phosphorus|protein|fat|carb)/i.test(candidateName);
      if (!looksLikeNutrientLabel) {
        currentMeal.items.push(normalizeItem(candidateName, `${foodOnlyMatch[2]} ${foodOnlyMatch[3]}`, 0, 0, 0, 0));
      }
    }
  }

  return attachVerticalTableIfEmpty(dedupeMeals(meals), text);
}

function parseMacroLabel(text: string): { p: number; f: number; c: number } {
  const p = text.match(INLINE_MACRO_REGEX);
  const f = text.match(INLINE_FAT_REGEX);
  const c = text.match(INLINE_CARB_REGEX);
  return {
    p: p ? parseFloat(p[1].replace(/\s+/g, '').replace(',', '.')) : 0,
    f: f ? parseFloat(f[1].replace(/\s+/g, '').replace(',', '.')) : 0,
    c: c ? parseFloat(c[1].replace(/\s+/g, '').replace(',', '.')) : 0,
  };
}

function attachMacros(meal: ParsedMeal | null, line: string): boolean {
  if (!meal || meal.items.length === 0 || /(?:ккал|кал|kcal|calories?)/i.test(line)) return false;
  const parsed = parseMacroLabel(line);
  const hasMacro = INLINE_MACRO_REGEX.test(line) || INLINE_FAT_REGEX.test(line) || INLINE_CARB_REGEX.test(line);
  if (!hasMacro) return false;

  const item = meal.items[meal.items.length - 1];
  const portionFactor = item.qtyGrams && item.qtyGrams > 0 ? item.qtyGrams / 100 : 1;
  const per100 = (value: number) => Math.round((value / portionFactor) * 10) / 10;
  if (INLINE_MACRO_REGEX.test(line)) item.p = per100(parsed.p);
  if (INLINE_FAT_REGEX.test(line)) item.f = per100(parsed.f);
  if (INLINE_CARB_REGEX.test(line)) item.c = per100(parsed.c);
  return true;
}

function isStandaloneNutritionValue(line: string): boolean {
  return /^(?:total\s+)?(?:protein|fat|carbohydrates?|carbs?|calories?|белки?|белок|жиры?|жир|углеводы?|углевод|угл|натрий|sodium|калий|potassium|магний|magnesium|кальций|calcium|железо|iron|цинк|zinc|фосфор|phosphorus|клетчатка|fiber|витамин(?:\s+[a-z0-9]+)?)\s*[:\-]?\s*\d/i.test(line.trim());
}

function parseUnlabeledMacroRow(line: string): ParsedMeal['items'][number] | null {
  const match = line.match(UNLABELED_MACRO_ROW_REGEX);
  if (!match) return null;
  const [, name, qty, unit, kcal, p, f, c] = match;
  return normalizeItem(name.trim(), `${numberFrom(qty, 100)} ${unit}`, numberFrom(kcal, 0), numberFrom(p, 0), numberFrom(f, 0), numberFrom(c, 0));
}

/** OCR часто путает ноль с буквой «О»: «Ж1О» → «Ж 10», «УО» → «У 0». */
function repairOcrZero(text: string): string {
  return text
    .replace(/(\d)\s*[ОоOo](?=[\s.,;|)]|$)/g, '$10')
    .replace(/([БбЖжУуCcPpFf])\s*[ОоOo](?=[\s.,;|)]|$)/g, '$1 0');
}

/**
 * Компактная строка дневника питания: название, количество, калории и
 * макросы в ОДНОЙ строке. Именно так выглядят скриншоты FatSecret и
 * MyFitnessPal после OCR:
 *
 *   «Куриная грудка 200 г · 330 ккал · Б 40 Ж 10 У 0»
 *   «Куриная грудка 200 г - 330 ккал - Б40 Ж10У0»
 *
 * Раньше такие строки не разбирались ни одним специализированным правилом,
 * попадали в общий fallback и превращались в позиции с названием «200 г -»
 * и случайными цифрами — из-за этого распознавание дневника «не работало».
 */
function parseCompactDiaryRow(line: string): ParsedMeal['items'][number] | null | undefined {
  // Строка колонок без названия: «200 г - 330 ккал - Б 40 …» → пропустить.
  const namelessCompact = /^\d+(?:[.,]\d+)?\s*(?:г|g|мл|ml|шт|pcs?)(?![А-Яа-яЁёA-Za-z0-9])[\s\-–—·•,;:|/]*\d+(?:[.,]\d+)?\s*(?:ккал|кал|kcal|cal)/i;
  if (namelessCompact.test(line)) return null;
  const compact = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(г|g|мл|ml|шт|pcs?)(?![А-Яа-яЁёA-Za-z0-9])\s*(?:[·•.,;:|/\\\-–—]|\s)*(\d+(?:[.,]\d+)?)\s*(?:ккал|кал|kcal|cal)(.*)$/i);
  if (!compact) return undefined;
  const [, rawName, qty, unit, kcalRaw, rawTail] = compact;
  const name = rawName.replace(/[·•|,;:\-–—\s]+$/g, '').trim();
  // Компактная строка БЕЗ названия продукта («200 г - 330 ккал - …») —
  // это остаток колонок. Сигналим null (пропустить), иначе общий regex
  // превращает её в позицию «200 г -» с выдуманными цифрами.
  const letterCount = (name.match(/[А-Яа-яЁёA-Za-z]/g) || []).length;
  if (letterCount < 2) return null;

  const tail = repairOcrZero(rawTail);
  const numeric = (raw?: string) => {
    if (!raw) return 0;
    const cleaned = normalizeFatSecretNumber(raw).replace(/\s+/g, '').replace(/,/g, '.');
    const value = Number.parseFloat(cleaned);
    return Number.isFinite(value) ? value : 0;
  };
  const labeled = (pattern: RegExp) => numeric(tail.match(pattern)?.[1]);
  // ВАЖНО: без `\b` после кириллицы — в JS `\b` опирается на \w=[A-Za-z0-9_],
  // поэтому `\bб\b` никогда не срабатывает на русской «б».
  const VALUE = '(\\d+(?:\\s+\\d+)*(?:[.,]\\d+)?)';
  let p = labeled(new RegExp('(?:бел[а-яё]*|протеин\\w*|protein|п|б)\\s*[:\\-.]?\\s*' + VALUE, 'i'));
  let f = labeled(new RegExp('(?:жир[а-яё]*|fat|f|ж)\\s*[:\\-.]?\\s*' + VALUE, 'i'));
  let c = labeled(new RegExp('(?:угл[а-яё]*|carb\\w*|c|у)\\s*[:\\-.]?\\s*' + VALUE, 'i'));
  if (!p && !f && !c) {
    // Подписи потерялись при OCR — берём три числа подряд в порядке Б-Ж-У.
    const bare = [...tail.matchAll(/(\d+(?:[.,]\d+)?)/g)].map(m => numeric(m[1])).filter(v => Number.isFinite(v));
    if (bare.length >= 2) [p, f, c] = [bare[0], bare[1], bare[2] ?? 0];
  }
  return normalizeItem(name, `${numeric(qty)} ${unit}`, numeric(kcalRaw), p, f, c);
}

/** Локальная дата YYYY-MM-DD. У `toISOString()` это UTC: в Москве после
 * полуночи он отдаёт вчерашний день и скриншот «за сегодня» уезжал во вчера. */
export function localTodayDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeScreenshotDate(raw: string | undefined, fallback: string, usDateOrder = false): string {
  if (!raw) return fallback;
  const ymd = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  const dmy = raw.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const isMonthFirst = usDateOrder && first <= 12 && (second > 12 || raw.includes('/'));
    const month = isMonthFirst ? first : second;
    const day = isMonthFirst ? second : first;
    const year = dmy[3] ? (dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]) : fallback.slice(0, 4);
    const date = new Date(Date.UTC(Number(year), month - 1, day));
    if (month < 1 || month > 12 || day < 1 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return fallback;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const named = raw.match(/^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i);
  if (!named) return fallback;
  const month = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].findIndex(m => named[1].toLowerCase().startsWith(m)) + 1;
  const year = named[3] || fallback.slice(0, 4);
  const day = Number(named[2]);
  const date = new Date(Date.UTC(Number(year), month - 1, day));
  if (month < 1 || day < 1 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return fallback;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseMfpPortion(raw: string): { qty: string; grams: number } {
  const clean = raw.trim().replace(/[.,]$/, '');
  const match = clean.match(/^(\d+(?:[.,]\d+)?)(?:\s+(.*))?$/);
  if (!match) return { qty: '100 г', grams: 100 };
  const amount = numberFrom(match[1], 100);
  const remainder = (match[2] || '').trim();
  const gramValue = remainder.match(/\((\d+(?:[.,]\d+)?)\s*g\)/i);
  if (gramValue) {
    const grams = numberFrom(gramValue[1], amount);
    return { qty: `${grams} г`, grams };
  }
  const unit = remainder.toLowerCase();
  if (/^oz$/.test(unit)) return { qty: `${amount} oz`, grams: amount * 28.3495 };
  if (/^(?:cup)$/.test(unit)) return { qty: `${amount} cup`, grams: amount * 240 };
  if (/^(?:tbsp)$/.test(unit)) return { qty: `${amount} tbsp`, grams: amount * 15 };
  if (/^(?:tsp)$/.test(unit)) return { qty: `${amount} tsp`, grams: amount * 5 };
  if (/^(?:slice)$/.test(unit)) return { qty: `${amount} slice`, grams: amount * 30 };
  if (/^(?:шт|pcs?)$/.test(unit)) return { qty: `${amount} шт`, grams: quantityToGrams(`${amount} шт`, findFood(raw)) };
  if (/^(?:serving|srvg)$/.test(unit)) return { qty: `${amount} serving`, grams: amount * 100 };
  return { qty: `${amount} г`, grams: amount };
}

function mfpMacroRow(line: string, defaultKey?: 'p' | 'f' | 'c'): { p?: number; f?: number; c?: number } | null {
  const labeled = parseMacroLabel(line);
  const explicit: { p?: number; f?: number; c?: number } = {};
  if (INLINE_MACRO_REGEX.test(line)) explicit.p = labeled.p;
  if (INLINE_FAT_REGEX.test(line)) explicit.f = labeled.f;
  if (INLINE_CARB_REGEX.test(line)) explicit.c = labeled.c;
  if (Object.keys(explicit).length) return explicit;

  // MFP OCR/text exports commonly present one nutrient per line:
  // "Protein 24 g", "Carbs 18 g", "Fat 6 g".
  const match = line.trim().match(/^(protein|fat|carbs?|carbohydrates?|белки?|белок|жиры?|жир|углеводы?|углевод|угл)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)/i);
  if (match) {
    const label = match[1].toLowerCase();
    const key: 'p' | 'f' | 'c' = /protein|бел/.test(label) ? 'p' : /fat|жир/.test(label) ? 'f' : 'c';
    return { [key]: numberFrom(match[2], 0) };
  }
  const amountFirst = line.trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:г|g)?\s*(protein|fat|carbs?|carbohydrates?|белки?|белок|жиры?|жир|углеводы?|углевод|угл)$/i);
  if (amountFirst) {
    const label = amountFirst[2].toLowerCase();
    const key: 'p' | 'f' | 'c' = /protein|бел/.test(label) ? 'p' : /fat|жир/.test(label) ? 'f' : 'c';
    return { [key]: numberFrom(amountFirst[1], 0) };
  }
  // Some MyFitnessPal screens contain only a macro column header and three
  // values; header tracking is handled by the caller.
  if (defaultKey) {
    const value = line.trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:г|g)?$/i);
    if (value) return { [defaultKey]: numberFrom(value[1], 0) };
  }
  return null;
}

function mfpCalories(line: string): number | null {
  const match = line.trim().match(/^(?:(?:calories?|ккал|кал)\s*[:\-]?\s*)?(\d+(?:[.,]\d+)?)\s*(?:ккал|кал|kcal|cal|calories?)?$/i);
  if (!match) return null;
  const value = numberFrom(match[1], NaN);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function mfpFoodRow(line: string): { name: string; portion: { qty: string; grams: number }; kcal: number; p?: number; f?: number; c?: number } | null {
  const macroTail = '(?:\\s+(\\d+(?:[.,]\\d+)?)(?:\\s+(\\d+(?:[.,]\\d+)?))?(?:\\s+(\\d+(?:[.,]\\d+)?))?)?';
  const compact = line.match(new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*(г|мл|шт|oz|serving|srvg|slice|cup|tbsp|tsp|g|ml|pcs?)\\s+(\\d+(?:[.,]\\d+)?)\\s*(?:ккал|кал|kcal|cal|calories?)${macroTail}$`, 'i'));
  const delimited = line.match(new RegExp(`^(.+?)\\s*[|;\\t]\\s*(\\d+(?:[.,]\\d+)?\\s*(?:г|мл|шт|oz|serving|srvg|slice|cup|tbsp|tsp|g|ml|pcs?))\\s*[|;\\t]\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:ккал|кал|kcal|cal|calories?)${macroTail}$`, 'i'));
  const match = compact || delimited;
  if (!match) return null;
  const name = match[1].trim().replace(/[|,;]+$/, '').trim();
  const qty = compact ? `${compact[2]} ${compact[3]}` : delimited![2];
  const kcal = numberFrom(compact ? compact[4] : delimited![3], NaN);
  if (!name || !Number.isFinite(kcal) || kcal <= 0 || MFP_UI_NOISE.test(name) || MFP_MEAL_HEADING.test(name) || MFP_TOTAL_OR_UI_LINE.test(name)) return null;
  // MFP's compact diary row displays calories, carbs, fat, protein.
  const tailStart = compact ? 5 : 4;
  const tail = (compact || delimited)!.slice(tailStart).filter(Boolean).map(value => numberFrom(value, 0));
  return {
    name,
    portion: parseMfpPortion(qty),
    kcal,
    ...(tail.length >= 3 ? { c: tail[0], f: tail[1], p: tail[2] } : {}),
  };
}

/** Parses compact, exported and OCR-split MyFitnessPal diary layouts. */
export function parseMyFitnessPalText(text: string): ParsedMeal[] {
  if (typeof text !== 'string' || !text.trim()) return [];
  if (!/(?:my\s*fitness\s*pal|myfitnesspal|mfp|food\s+diary|calories\s+(?:goal|remaining)|калорий?\s+осталось|осталось\s+калорий?|калории\s+осталось|цель\s+калорий)/i.test(text)) return [];
  const now = new Date();
  const today = localTodayDate(now);
  const lines = text.split(/\r?\n/).map(normalizeOcrArtifacts).filter(Boolean);
  const result: ParsedMeal[] = [];
  let date = today;
  let meal: ParsedMeal | null = null;
  let pending: { name: string; qty: string; grams: number; kcal: number; p?: number; f?: number; c?: number } | null = null;
  let column: 'kcal' | 'p' | 'f' | 'c' | null = null;

  const ensureMeal = (mealType = 'Общее') => {
    if (!meal) {
      meal = { date, mealType, items: [] };
      result.push(meal);
    }
  };
  const flush = () => {
    if (!pending) return;
    ensureMeal();
    meal!.items.push(normalizeItem(
      pending.name,
      pending.qty,
      pending.kcal,
      pending.p || 0,
      pending.f || 0,
      pending.c || 0,
    ));
    pending = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const dateMatch = line.match(/^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s*\d{0,4})$/i);
    if (dateMatch) { flush(); date = normalizeScreenshotDate(dateMatch[1], today, true); meal = null; column = null; continue; }

    const heading = line.match(/^(breakfast|lunch|dinner|snacks?(?:\s*\d+)?|brunch|завтрак|обед|ужин|перекус(?:\s*\d+)?|полдник|бранч)(?![А-Яа-яЁёA-Za-z])\s*(?:[:\-]\s*)?(.*)$/i);
    if (heading) {
      flush();
      const label = heading[1].toLowerCase();
      const mealType = /breakfast|завтрак/.test(label) ? 'Завтрак' : /lunch|обед/.test(label) ? 'Обед' : /dinner|ужин/.test(label) ? 'Ужин' : 'Перекус';
      const inlineDate = heading[2]?.trim().replace(/\s+\d{1,2}:\d{2}(?:\s*[ap]m)?$/i, '');
      if (inlineDate && /^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s*\d{0,4})$/i.test(inlineDate)) {
        date = normalizeScreenshotDate(inlineDate, today, true);
      }
      meal = { date, mealType, items: [] }; result.push(meal); column = null; continue;
    }
    const isMacroHeader = /^(?:calories?|protein|fat|carbs?|carbohydrates?|ккал|кал|белки?|белок|жиры?|жир|углеводы?|углевод|угл)$/i.test(line);
    if ((MFP_UI_NOISE.test(line) && !isMacroHeader) || MFP_TOTAL_OR_UI_LINE.test(line) || DATE_ONLY_LINE.test(line) || /(?:my\s*fitness\s*pal|myfitnesspal|food\s+diary)/i.test(line)) { column = null; continue; }
    if (/^calories\s+remaining\b/i.test(line)) { column = null; continue; }
    if (/^calories\s+goal\b/i.test(line)) { column = null; continue; }
    if (/^(?:calories?|ккал|кал)$/i.test(line)) { column = 'kcal'; continue; }
    if (/^(?:protein|белки?|белок)$/i.test(line)) { column = 'p'; continue; }
    if (/^(?:fat|жиры?|жир)$/i.test(line)) { column = 'f'; continue; }
    if (/^(?:carbs?|carbohydrates?|углеводы?|углевод|угл)$/i.test(line)) { column = 'c'; continue; }

    const row = mfpFoodRow(line);
    if (row) {
      flush(); ensureMeal();
      pending = { name: row.name, qty: row.portion.qty, grams: row.portion.grams, kcal: row.kcal, p: row.p, f: row.f, c: row.c };
      column = null; continue;
    }

    if (pending) {
      if (line === pending.name || line.startsWith(`${pending.name} `)) continue;
      const macro = mfpMacroRow(line);
      if (macro) {
        if (macro.p !== undefined) pending.p = macro.p;
        if (macro.f !== undefined) pending.f = macro.f;
        if (macro.c !== undefined) pending.c = macro.c;
        column = null; continue;
      }
      if (column === null) {
        const directMacros = line.match(/^(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)(?:\s*%?)?$/);
        if (directMacros) {
          pending.f = numberFrom(directMacros[1], 0);
          pending.c = numberFrom(directMacros[2], 0);
          pending.p = numberFrom(directMacros[3], 0);
          continue;
        }
      }
      const numeric = mfpCalories(line);
      if (numeric !== null && column) {
        if (column === 'kcal') pending.kcal = numeric;
        else pending[column] = numeric;
        column = null; continue;
      }
      const portionMatch = line.match(/^(\d+(?:[.,]\d+)?)\s*(г|мл|шт|oz|serving|srvg|slice|cup|tbsp|tsp|g|ml|pcs?)(?:\s*\(([^)]+)\))?$/i);
      if (portionMatch) {
        const portion = parseMfpPortion(`${portionMatch[1]} ${portionMatch[2]}${portionMatch[3] ? ` (${portionMatch[3]})` : ''}`);
        pending.qty = portion.qty; pending.grams = portion.grams; column = null; continue;
      }
      if (column === 'kcal') {
        const value = mfpCalories(line);
        if (value !== null) { pending.kcal = value; column = null; continue; }
      }
      if (pending.kcal <= 0) {
        const calories = mfpCalories(line.replace(/^(?:calories?)\s*/i, ''));
        if (calories !== null) { pending.kcal = calories; column = null; continue; }
      }
      const macroValues = line.match(/^(\d+(?:[.,]\d+)?)(?:\s+(\d+(?:[.,]\d+)?))?(?:\s+(\d+(?:[.,]\d+)?))?(?:\s+(\d+(?:[.,]\d+)?))?$/);
      if (macroValues && column) {
        const values = macroValues.slice(1).filter(Boolean).map(v => numberFrom(v, 0));
        if (values.length >= 2) {
          if (values.length === 4) { if (pending.kcal <= 0) pending.kcal = values[0]; pending.p = values[1]; pending.c = values[2]; pending.f = values[3]; }
          else if (values.length === 3) { pending.p = values[0]; pending.c = values[1]; pending.f = values[2]; }
          else if (column === 'p') pending.p = values[0];
          else if (column === 'f') pending.f = values[0];
          else if (column === 'c') pending.c = values[0];
          column = null; continue;
        }
      }
    }

    const name = line.replace(/\s*[›>‹]+\s*$/, '').trim();
    if (/[A-Za-zА-Яа-яЁё]/.test(name) && !/^\d/.test(name) && !/^(?:protein|fat|carbs?|calories?|белки?|жиры?|углеводы?|goal|remaining|exercise)(?![А-Яа-яЁёA-Za-z])/i.test(name)) {
      // A compact MFP food row can be followed by its separate (fat, carbs,
      // protein) columns; don't create a new food from that numeric row.
      flush(); ensureMeal();
      pending = { name, qty: '100 g', grams: 100, kcal: 0 };
      column = null;
    }
  }
  flush();
  return dedupeMeals(result);
}

export function parseFatSecretText(text: string): ParsedMeal[] {
  if (typeof text !== 'string' || !text.trim()) return [];
  const sourceLines = text.split(/\r?\n/).map(l => normalizeOcrArtifacts(l)).filter(l => l.trim().length > 1);
  const lines = reconstructFoodRows(reconstructFatSecretDiaryRows(sourceLines));
  const meals: ParsedMeal[] = [];
  let currentMeal: ParsedMeal | null = null;
  let microTableKeys: string[] = [];
  let currentDate = localTodayDate();

  for (const line of lines) {
    const totalCheck = /итого|всего|total|дневн(?:ой|ая)|сумма|итог|daily\s*total/i.test(line);
    if (totalCheck) continue;

    const dateMatch = line.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
    if (dateMatch) currentDate = normalizeScreenshotDate(dateMatch[0], localTodayDate());

    const mealMatch = line.match(/(завтрак|обед|ужин|перекус|бранч|полдник|snack|breakfast|lunch|dinner)/i);
    if (mealMatch) {
      currentMeal = { date: currentDate, mealType: mealMatch[1], items: [] };
      meals.push(currentMeal);
    }

    if (!currentMeal) {
      currentMeal = { date: currentDate, mealType: 'Приём пищи', items: [] };
      meals.push(currentMeal);
    }

    const tableHeader = parseMicroTableHeader(line);
    if (tableHeader.length >= 2) { microTableKeys = tableHeader; continue; }
    const tableMicros = parseMicroTableValues(line, microTableKeys);
    if (Object.keys(tableMicros).length > 0 && currentMeal.items.length > 0) {
      const item = currentMeal.items[currentMeal.items.length - 1];
      item.micros = { ...(item.micros || {}), ...tableMicros };
      continue;
    }

    if (attachMicros(currentMeal, line)) continue;
    if (attachMacros(currentMeal, line)) continue;
    if (currentMeal.items.length === 0 && isStandaloneNutritionValue(line)) continue;

    const unlabeledMacroItem = parseUnlabeledMacroRow(line);
    if (unlabeledMacroItem) {
      currentMeal.items.push(unlabeledMacroItem);
      continue;
    }

    const delimitedItem = parseDelimitedItem(line);
    if (delimitedItem) {
      currentMeal.items.push(delimitedItem);
      continue;
    }

    // Компактная строка дневника: «Имя 200 г · 330 ккал · Б 40 Ж 10 У 0».
    // Разбирается до общих regex-ов, иначе «330» распадается на «33» + «0».
    const compactItem = parseCompactDiaryRow(line);
    if (compactItem !== undefined) {
      if (compactItem) currentMeal.items.push(compactItem);
      continue;
    }

    // Try: kcal first format — "150 kcal Chicken breast 200g"
    const kcalFirst = line.match(KCAL_FIRST_REGEX);
    if (kcalFirst) {
       const kcal = numberFrom(kcalFirst[1], 0);
       const name = kcalFirst[3]?.trim() || 'Блюдо';
       const macros = parseMacroLabel(line);
       const qty = kcalFirst[4] ? `${kcalFirst[4]} ${kcalFirst[5] || 'г'}` : '100 г';
       currentMeal.items.push(normalizeItem(name, qty, kcal, macros.p, macros.f, macros.c));
      continue;
    }

    // Try: "Name 200g 300kcal P:20 F:10 C:30" or "Name 200 г 300 ккал Б:20 Ж:10 У:30"
    const weightKcalMatch = line.match(/(.+?)\s+(\d+(?:[.,]\d+)?)\s*(г|ml|g|мл|шт|oz)?\s+(\d+)\s*(ккал|kcal|кал)/i);
    if (weightKcalMatch) {
      const name = weightKcalMatch[1].trim();
      const weight = parseFloat(weightKcalMatch[2]?.replace(',', '.') || '100');
       const kcal = numberFrom(weightKcalMatch[4], 0);
      const macros = parseMacroLabel(line);
      const mult = weight > 0 ? weight / 100 : 1;
      currentMeal.items.push(normalizeItem(name || 'Блюдо', weight > 0 ? `${weight} ${weightKcalMatch[3] || 'г'}` : '100 г', kcal, macros.p, macros.f, macros.c));
      continue;
    }

    // Try FatSecret export format: "Chicken Breast, 200 g, 330 kcal"
    const fsMatch = line.match(FATSECRET_ITEM_REGEX);
    if (fsMatch) {
      const name = fsMatch[1].trim();
       const weight = numberFrom(fsMatch[2], 100);
       const kcal = numberFrom(fsMatch[4], 0);
      const macros = parseMacroLabel(line);
      const mult = weight > 0 ? weight / 100 : 1;
       currentMeal.items.push(normalizeItem(name, weight > 0 ? `${weight} ${fsMatch[3] || 'г'}` : '100 г', kcal, macros.p, macros.f, macros.c));
      continue;
    }

    // Fallback: line with kcal only
      const kcalMatch = line.match(/(\d+(?:[.,]\d+)?)\s*(ккал|kcal|кал)/i);
    if (kcalMatch) {
      const namePart = line.replace(kcalMatch[0], '').replace(/^[\s\-–—•·*,:;]+/, '').replace(/[\s\-–—•·*,:;]+$/, '').trim() || 'Блюдо';
      const qtyMatch = line.match(/(\d+(?:[.,]\d+)?)\s*(г|ml|g|мл|шт|порц|кусок|oz|slice|serving)/i);
      const macros = parseMacroLabel(line);
      const mult = qtyMatch ? parseFloat(qtyMatch[1].replace(',', '.')) / 100 : 1;
      currentMeal.items.push(normalizeItem(namePart, qtyMatch ? qtyMatch[0] : '100 г', numberFrom(kcalMatch[1], 0), macros.p, macros.f, macros.c));
      continue;
    }

    const foodOnlyMatch = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(г|мл|g|ml)$/i);
    if (foodOnlyMatch && findFood(foodOnlyMatch[1])) {
      const candidateName = foodOnlyMatch[1].trim();
      const looksLikeNutrientLabel = /^(?:белки?|жиры?|углеводы?|натрий|калий|магний|кальций|железо|цинк|фосфор|клетчатка|витамин|sodium|potassium|magnesium|calcium|iron|zinc|fiber|phosphorus|protein|fat|carb)/i.test(candidateName);
      if (!looksLikeNutrientLabel) {
        currentMeal.items.push(normalizeItem(
          candidateName,
          `${foodOnlyMatch[2]} ${foodOnlyMatch[3]}`,
          0, 0, 0, 0,
        ));
      }
    }
  }

  return attachVerticalTableIfEmpty(dedupeMeals(meals), text);
}

function attachVerticalTableIfEmpty(meals: ParsedMeal[], text: string): ParsedMeal[] {
  const hasItems = meals.some(meal => meal.items.length > 0);
  if (hasItems) return meals;

  const vertical = parseVerticalNutritionTable(text);
  const keys = Object.keys(vertical);
  if (keys.length === 0) return meals;

  const date = meals[0]?.date || localTodayDate();
  const mealType = meals[0]?.mealType || 'Общее';
  const item: any = { name: 'Блюдо', qty: '100 г', kcal: 0, p: 0, f: 0, c: 0, micros: {} };

  for (const [key, value] of Object.entries(vertical)) {
    if (key === 'p') item.p = value;
    else if (key === 'f') item.f = value;
    else if (key === 'c') item.c = value;
    else item.micros[key] = value;
  }
  // Таблица только с БЖУ: ккал считаем по 4/9/4, иначе в дневник уезжала
  // позиция с нулевой калорийностью и ненулевыми макросами.
  if (item.kcal <= 0 && (item.p > 0 || item.f > 0 || item.c > 0)) {
    item.kcal = Math.round(item.p * 4 + item.f * 9 + item.c * 4);
  }

  return [{ date, mealType, items: [item] }];
}

/** Parse OCR/export text through both formats and keep the most complete result. */
export function parseNutritionText(text: string): ParsedMeal[] {
  if (typeof text !== 'string' || !text.trim()) return [];
  // Provider layouts are parsed on their own so the generic screenshot/export
  // fallbacks cannot add a second, shifted interpretation of the same columns.
  if (/(?:my\s*fitness\s*pal|myfitnesspal|mfp|food\s+diary|calories\s+(?:goal|remaining)|калорий?\s+осталось|осталось\s+калорий?|калории\s+осталось|цель\s+калорий)/i.test(text)) {
    const mfpMeals = parseMyFitnessPalText(text);
    if (mfpMeals.length > 0) return mfpMeals;
  }
  const screenshotMeals = parseNutritionScreenshot(text);
  const exportMeals = parseFatSecretText(text);
  const merged = [...screenshotMeals, ...exportMeals];
  return dedupeMeals(merged);
}

/** Parse MFP-specific diary snapshots without the generic parser alternatives. */
export function parseMyFitnessPalScreenshot(text: string): ParsedMeal[] {
  return parseMyFitnessPalText(text);
}
