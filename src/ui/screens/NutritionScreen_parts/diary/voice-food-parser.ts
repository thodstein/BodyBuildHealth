/**
 * voice-food-parser.ts — голосовая фраза → позиции очереди дневника.
 *
 * Зачем отдельный слой поверх `parseNutritionText`:
 *  • речь приходит в падежах и с командами: «добавь в обед курицу двести грамм»,
 *    «съел два яйца и бутерброд», «500 г творога», «полкило творога»;
 *  • счётные продукты («два яйца», «три яблока») без единицы измерения
 *    текстовый OCR-парсер не разбирает;
 *  • непонятную фразу нужно честно вернуть в `unresolved`, а не выдумать
 *    продукт с нуля.
 *
 * Правила:
 *  • точные алиасы — `resolveFoodAlias` (гречневая каша → buckwheat), падежи —
 *    кандидаты-леммы; общий поиск по каталогу (FOOD_DB + РФ-каталоги) идёт по
 *    основам Snowball (`@orama/stemmers/russian`, Apache-2.0, ~7 КБ,
 *    github.com/oramasearch/orama), потому что
 *    нестрогий `findFood` на падежах цепляет чужие продукты («сметана» → «Тан»,
 *    «макаронами» → «Мак», «лососем» → «Поке с лососем»);
 *  • в названии-композите («салат с куриной грудкой») совпадение с головным
 *    словом обязательно, иначе простое «куриная грудка» проигрывала салату;
 *  • КБЖУ в позиции — на 100 г, вес — `qtyGrams` (как ждёт `convertOCRItems`);
 *  • явные «330 ккал / Б 35 / Ж 7 / У 0» разбирает существующий парсер,
 *    а не этот слой — цифры пользователя не перетираются каталогом.
 */
import {
  resolveFoodAlias,
  parseNutritionText,
  quantityToGrams,
  fillMissingMicros,
} from '../../../../engines/nutrition-ocr-parser';
import { stemmer as stemRussianWord } from '@orama/stemmers/russian';
import { FOOD_DB, type FoodItem } from '../../../../core/nutrition-database';
import { RU_DELI_FOODS } from '../../../../data/ru-deli-foods';
import { FIBER_FOODS } from '../../../../data/fiber-foods';
import { RU_RETAIL_FOODS, ruRetailToFoodItem } from '../../../../data/ru-retail-foods';
import { RU_CAFE_FOODS } from '../../../../data/ru-cafe-foods';
import { MAX_ITEM_GRAMS, MIN_ITEM_GRAMS } from './portion-limits';
import { servingQtyGrams } from './food-favorites';
import {
  extractVoiceMealType,
  normalizeVoiceFoodText,
  splitVoiceFoodSegments,
  stripVoiceCommandWords,
} from './voice-food-text';

export interface VoiceFoodParsedItem {
  name: string;
  qty: string;
  qtyGrams: number;
  kcal: number;
  p: number;
  f: number;
  c: number;
  micros?: Record<string, number>;
  foodId?: string;
  category?: string;
  confidence?: number;
}

export interface VoiceFoodUtterance {
  raw: string;
  normalized: string;
  mealType?: string;
  items: VoiceFoodParsedItem[];
  unresolved: string[];
}

const round1 = (value: number): number => Math.round((Number(value) || 0) * 10) / 10;
const clampGrams = (grams: number): number =>
  Math.max(MIN_ITEM_GRAMS, Math.min(MAX_ITEM_GRAMS, Math.round(Number.isFinite(grams) ? grams : 100)));

/** Нерегулярные формы, которые иначе уводят каталог не к тому продукту. */
const IRREGULAR_LEMMAS: Record<string, string[]> = {
  яиц: ['яйцо'],
  яйца: ['яйцо'],
  яйцу: ['яйцо'],
  яйцом: ['яйцо'],
  яйцами: ['яйца', 'яйцо'],
  яблок: ['яблоко'],
  огурцов: ['огурец'],
  огурцы: ['огурец'],
  помидоров: ['помидор'],
  помидоры: ['помидор'],
  кур: ['курица'],
  // Родительный «молока» иначе уводит каталог в «Молоко 6%» вместо базового 2.5%.
  молока: ['молоко'],
  молоку: ['молоко'],
  молоком: ['молоко'],
};

/**
 * Кандидаты-леммы одного слова в порядке приоритета.
 * Нужны только для точных алиасов (`resolveFoodAlias`): «курицу» → «курица»
 * → chicken_breast, «гречневой кашей» → «гречневая каша» → buckwheat.
 * Общий поиск по каталогу ниже работает по основам Snowball.
 */
export function voiceWordLemmas(rawWord: string): string[] {
  const w = String(rawWord ?? '')
    .toLowerCase()
    .replace(/^[^а-яёa-z0-9%]+|[^а-яёa-z0-9%]+$/gi, '');
  if (!w) return [];
  const out: string[] = [];
  const add = (value: string) => {
    if (value && value !== w && value.length >= 2 && !out.includes(value)) out.push(value);
  };
  const irregular = IRREGULAR_LEMMAS[w];
  if (irregular) irregular.forEach(add);

  const suf: string[] = [];
  if (w.length > 3) {
    if (/ами$/.test(w)) suf.push(w.slice(0, -3) + 'ы', w.slice(0, -3) + 'и', w.slice(0, -3));
    else if (/ями$/.test(w)) suf.push(w.slice(0, -3) + 'и', w.slice(0, -3) + 'я', w.slice(0, -3));
    else if (/цом$/.test(w)) suf.push(w.slice(0, -3) + 'ец');
    else if (/у$/.test(w)) suf.push(w.slice(0, -1) + 'а', w.slice(0, -1));
    else if (/ю$/.test(w)) suf.push(w.slice(0, -1) + 'я', w.slice(0, -1));
    else if (/ы$/.test(w)) suf.push(w.slice(0, -1) + 'а', w.slice(0, -1));
    else if (/и$/.test(w)) suf.push(w.slice(0, -1) + 'а', w.slice(0, -1) + 'я', w.slice(0, -1));
    else if (/ого$/.test(w)) suf.push(w.slice(0, -3) + 'ое');
    else if (/его$/.test(w)) suf.push(w.slice(0, -3) + 'ее');
    else if (/ой$/.test(w)) suf.push(w.slice(0, -2) + 'ая', w.slice(0, -2) + 'а');
    else if (/ей$/.test(w)) suf.push(w.slice(0, -2) + 'а', w.slice(0, -2) + 'яя');
    else if (/ым$/.test(w)) suf.push(w.slice(0, -2) + 'ое', w.slice(0, -2) + 'ый', w.slice(0, -2));
    else if (/им$/.test(w)) suf.push(w.slice(0, -2) + 'ее', w.slice(0, -2) + 'ий', w.slice(0, -2));
    else if (/ом$/.test(w) || /ем$/.test(w)) suf.push(w.slice(0, -2));
    else if (/ов$/.test(w) || /ев$/.test(w)) suf.push(w.slice(0, -2));
  }
  const inflected = /(?:ами|ями|цом|у|ю|ы|и|ого|его|ой|ей|ым|им|ом|ем|ов|ев)$/.test(w) && w.length > 3;
  if (inflected) {
    irregular?.forEach(add);
    suf.forEach(add);
    return [...out, w];
  }
  const merged = (primary: string[], fallbacks: string[]): string[] => {
    const list: string[] = [];
    for (const v of [...primary, w, ...fallbacks]) {
      if (v && !list.includes(v)) list.push(v);
    }
    return list;
  };
  // «курица», «овсянка», «куриная» — уже словарная форма, она ПЕРВАЯ:
  // иначе обрезанный стем («куриц», «овсянк») ловит чужой продукт по подстроке.
  // Падежные «творога»/«сыра»/«яблока» каталог находит и по исходной форме,
  // а «молока» закрыто IRREGULAR_LEMMAS выше.
  if (/а$/.test(w) && w.length > 4) {
    const base = w.slice(0, -1);
    return merged(irregular ? irregular.filter((v) => v !== w) : [], [base + 'о', base]);
  }
  if (/я$/.test(w) && w.length > 4) {
    const base = w.slice(0, -1);
    return merged(irregular ? irregular.filter((v) => v !== w) : [], [base + 'е', base]);
  }
  // «оливковое», «протеин» — уже словарная форма; нерегулярные формы идут первыми.
  irregular?.forEach(add);
  suf.forEach(add);
  return merged(out, []);
}

function phraseVariants(words: string[], limit = 16): string[] {
  const lists = words.map(voiceWordLemmas).map((list) => (list.length ? list : ['']));
  const out: string[] = [];
  const walk = (index: number, acc: string[]) => {
    if (out.length >= limit) return;
    if (index === lists.length) {
      const phrase = acc.join(' ').trim();
      if (phrase && !out.includes(phrase)) out.push(phrase);
      return;
    }
    for (const variant of lists[index]) {
      walk(index + 1, [...acc, variant]);
      if (out.length >= limit) return;
    }
  };
  walk(0, []);
  return out;
}

/**
 * Жирность/процент в названии («творог 2%», «молоко 3.2%»).
 * `findFood` матчит алиас «творог» → «Творог 5%» и игнорирует процент,
 * поэтому для голоса сначала ищем точную запись с запрошенным %.
 * null — в названии нет процента; undefined — процент есть, точной записи нет.
 */
function findPercentSpecificFood(cleaned: string): FoodItem | undefined | null {
  const match = cleaned.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (!match) return null;
  const pct = match[1].replace(',', '.');
  const base = cleaned.replace(match[0], ' ').replace(/\s+/g, ' ').trim();
  const baseWords = base.split(/\s+/).filter(Boolean);
  const pctRe = new RegExp(`(^|[^0-9])${pct.replace('.', '[.,]')}\\s*%`);
  const candidates = FOOD_DB.filter((food) => {
    const name = String(food.name || '')
      .toLowerCase()
      .replace(/,/g, '.');
    if (!pctRe.test(name)) return false;
    if (baseWords.length === 0) return true;
    const normalized = name.replace(/ё/g, 'е');
    return baseWords.every((word) => {
      const variants = [word, ...voiceWordLemmas(word)];
      return variants.some((v) => v.length >= 3 && normalized.includes(v.replace(/ё/g, 'е')));
    });
  });
  if (!candidates.length) return undefined;
  return candidates.sort((a, b) => String(a.name).length - String(b.name).length)[0];
}

/* ── Поиск по каталогу: точные алиасы + основы Snowball ─────────────────── */

const RU_STOP_TOKENS = new Set([
  'с',
  'со',
  'из',
  'без',
  'под',
  'над',
  'за',
  'для',
  'к',
  'ко',
  'по',
  'в',
  'во',
  'на',
  'и',
  'а',
  'или',
  'ли',
  'же',
  'от',
  'до',
  'около',
  'плюс',
]);

function tokenizeVoiceName(name: string): string[] {
  return String(name ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я0-9%]+/i)
    .map((token) => token.trim())
    .filter(Boolean);
}

/** Значимое слово названия: не предлог/союз и не число/процент. */
function isMeaningfulVoiceToken(token: string): boolean {
  return /[a-zа-я]{2,}/i.test(token) && !RU_STOP_TOKENS.has(token);
}

const stemCache = new Map<string, string>();
function stemVoiceToken(token: string): string {
  const cached = stemCache.get(token);
  if (cached !== undefined) return cached;
  const raw = token.toLowerCase().replace(/ё/g, 'е');
  const base = raw.replace(/[ьъ]+$/g, '');
  let stem = base;
  // Snowball-стеммер — только для кириллицы; латиница (бренды) сравнивается как есть.
  if (/[а-я]/.test(base) && !/[a-z]/i.test(base)) {
    try {
      stem = stemRussianWord(base) || base;
    } catch {
      stem = base;
    }
  }
  stemCache.set(token, stem);
  return stem;
}

function commonPrefixLength(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let i = 0;
  while (i < len && a[i] === b[i]) i += 1;
  return i;
}

/** Левенштейн с ранним выходом за max (для опечаток/беглых гласных SpeechRecognition). */
function withinEditDistance(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  if (a === b) return true;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return false;
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length] <= max;
}

interface VoiceTokenMatchInfo {
  token: string;
  stem: string;
}

/**
 * Похожесть слова запроса на слово названия: 1 — точное/равная основа,
 * 0.86 — одна основа продолжает другую («смета»/«сметан»),
 * 0.78 — одна правка («огурц»/«огурец»), 0.62 — общий корень от 4 букв
 * («гречнев»/«гречк»). Короткие стемы (<4) не матчим: «мак» ≠ «макароны».
 */
function voiceTokenScore(qToken: string, qStem: string, cToken: string, cStem: string): number {
  if (!qToken || !cToken) return 0;
  if (qToken === cToken) return 1;
  if (qStem && qStem === cStem) return 1;
  const a = qStem || qToken;
  const b = cStem || cToken;
  if (a === b) return 0.96;
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen >= 4) {
    const pref = commonPrefixLength(a, b);
    if (pref >= 4) {
      // Короткая основа может продолжаться только на 1–2 буквы («смета»/«сметан»,
      // «бана»/«банан»), но не быть началом длинного слова («сахар»/«сахарозаменитель»).
      if (pref === minLen && (maxLen - minLen <= 2 || minLen / maxLen >= 0.75)) return 0.86;
      if (pref >= 5 && minLen >= 6) return 0.72;
      if (a.length >= 5 && b.length >= 5) return 0.72;
    }
  }
  const tolerance = maxLen >= 8 ? 2 : maxLen >= 4 ? 1 : 0;
  if (tolerance > 0 && withinEditDistance(a, b, tolerance)) return 0.78;
  return 0;
}

interface VoiceCatalogEntry {
  food: FoodItem;
  tokens: string[];
  stems: string[];
  priority: number;
  order: number;
}

let voiceCatalogIndex: VoiceCatalogEntry[] | null = null;

/**
 * Прогреть индекс каталога при открытии панели голоса, чтобы первая же фраза
 * разбиралась без задержки на построение Snowball-основ.
 */
export function warmVoiceFoodCatalog(): void {
  getVoiceCatalogIndex();
}

/** Индекс каталога строится один раз при первом голосовом разборе (лениво). */
function getVoiceCatalogIndex(): VoiceCatalogEntry[] {
  if (voiceCatalogIndex) return voiceCatalogIndex;
  const seen = new Set<string>();
  const entries: VoiceCatalogEntry[] = [];
  let order = 0;
  const addList = (items: FoodItem[], priority: number) => {
    for (const food of items) {
      if (!food || !food.id || !food.name) continue;
      const id = String(food.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const tokens = tokenizeVoiceName(food.name).filter(isMeaningfulVoiceToken);
      if (tokens.length === 0) continue;
      entries.push({
        food,
        tokens,
        stems: tokens.map(stemVoiceToken),
        priority,
        order: order++,
      });
    }
  };
  addList(FOOD_DB as FoodItem[], 0);
  addList(RU_DELI_FOODS as FoodItem[], 1);
  addList(FIBER_FOODS as FoodItem[], 2);
  addList(
    RU_RETAIL_FOODS.map((item) => ruRetailToFoodItem(item as any) as unknown as FoodItem),
    3,
  );
  addList(RU_CAFE_FOODS as FoodItem[], 4);
  voiceCatalogIndex = entries;
  return entries;
}

/**
 * Поиск по основам слов. Обязательно: совпали ВСЕ значимые слова запроса,
 * и хотя бы одно совпадение — с головным словом названия («Сметана 15%», а не
 * «Борщ со сметаной»; «Протеиновый батончик», а не «Протеин сывороточный»).
 * Штраф за лишние слова названия уводит простой продукт выше составного блюда.
 */
function searchVoiceCatalog(rawName: string): FoodItem | undefined {
  const qTokens = tokenizeVoiceName(rawName).filter(isMeaningfulVoiceToken);
  if (qTokens.length === 0) return undefined;
  const qStems = qTokens.map(stemVoiceToken);
  let best: { food: FoodItem; score: number; priority: number; order: number } | null = null;
  for (const entry of getVoiceCatalogIndex()) {
    const matchedNameIdx = new Set<number>();
    let coverageSum = 0;
    let allMatched = true;
    for (let qi = 0; qi < qTokens.length; qi += 1) {
      let bestScore = 0;
      let bestIdx = -1;
      for (let ni = 0; ni < entry.tokens.length; ni += 1) {
        const score = voiceTokenScore(qTokens[qi], qStems[qi], entry.tokens[ni], entry.stems[ni]);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = ni;
        }
      }
      if (bestScore < 0.6) {
        allMatched = false;
        break;
      }
      coverageSum += bestScore;
      if (bestIdx >= 0) matchedNameIdx.add(bestIdx);
    }
    if (!allMatched) continue;
    const extraMeaningful = Math.max(0, entry.tokens.length - matchedNameIdx.size);
    // Если совпадение не с головным словом, допускаем максимум одно лишнее
    // слово («Гранола батончик»), но не «Ананас сушёный без сахара».
    if (!matchedNameIdx.has(0) && extraMeaningful > 1) continue;
    let headScore = 0;
    for (let qi = 0; qi < qTokens.length; qi += 1) {
      headScore = Math.max(headScore, voiceTokenScore(qTokens[qi], qStems[qi], entry.tokens[0], entry.stems[0]));
    }
    const coverage = coverageSum / qTokens.length;
    const score = coverage + 0.06 * headScore - Math.min(0.48, extraMeaningful * 0.12);
    if (score < 0.75) continue;
    if (
      !best ||
      score > best.score + 1e-9 ||
      (Math.abs(score - best.score) <= 1e-9 &&
        (entry.priority < best.priority || (entry.priority === best.priority && entry.order < best.order)))
    ) {
      best = { food: entry.food, score, priority: entry.priority, order: entry.order };
    }
  }
  return best?.food;
}

/**
 * Поиск продукта по голосовой фразе: процент → точный алиас по леммам →
 * общий поиск по основам каталога. undefined — уверенного совпадения нет,
 * продукт не выдумываем.
 */
export function lookupVoiceFood(rawName: string): FoodItem | undefined {
  const cleaned = String(rawName ?? '')
    .replace(/[.,;:!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return undefined;
  const percentHit = findPercentSpecificFood(cleaned);
  if (percentHit !== null) return percentHit;
  const words = tokenizeVoiceName(cleaned);
  if (words.length === 0 || words.length > 5) return undefined;
  // Точные алиасы: перебираем леммы («куриной грудкой» → «куриная грудка»).
  for (const variant of phraseVariants(words, 24)) {
    const aliasHit = resolveFoodAlias(variant);
    if (aliasHit) return aliasHit;
  }
  // «Ложка масла» без уточнения — по умолчанию сливочное, а не авокадо/соевое.
  if (words.length === 1) {
    const genericButter = new Set(['масло', 'масла', 'маслом', 'масле', 'маслу']);
    if (genericButter.has(words[0])) {
      const butter = resolveFoodAlias('сливочное масло');
      if (butter) return butter;
    }
  }
  // Общий поиск по каталогу: падежи/окончания закрывает Snowball-основа.
  return searchVoiceCatalog(cleaned);
}

/** Вес одной штуки: из «1 шт (60 г)» каталога, иначе канон quantityToGrams. */
function pieceWeightGrams(food: FoodItem): number {
  const serving = String((food as any)?.servingSize ?? '');
  if (/шт/i.test(serving)) {
    const match = serving.match(/(\d+(?:[.,]\d+)?)\s*(?:г|гр|g)(?![а-яёa-z])/i);
    if (match) {
      const grams = Number.parseFloat(match[1].replace(',', '.'));
      if (Number.isFinite(grams) && grams > 0) return grams;
    }
  }
  const canonical = quantityToGrams('1 шт', food);
  return Number.isFinite(canonical) && canonical > 0 ? canonical : 100;
}

function buildCatalogItem(food: FoodItem, grams: number, confidence: number): VoiceFoodParsedItem {
  const weight = clampGrams(grams);
  const micros = fillMissingMicros(food.name, weight, {}, food);
  return {
    name: food.name,
    qty: `${weight} г`,
    qtyGrams: weight,
    kcal: Math.round(Number(food.kcal) || 0),
    p: round1(food.protein),
    f: round1(food.fat),
    c: round1(food.carbs),
    ...(Object.keys(micros).length ? { micros } : {}),
    foodId: food.id,
    category: food.category,
    confidence,
  };
}

const QTY_RE = '(\\d+(?:[.,]\\d+)?)';
const UNIT_RE = '(г|мл|шт|гр)';

export interface StructuredVoiceParse {
  matched: boolean;
  item?: VoiceFoodParsedItem;
}

/**
 * Простая форма «продукт + количество» / «количество + продукт».
 * Возвращает matched:true и без item, если форма распознана, но продукта нет
 * в каталоге — вызывающий код покажет «не нашёл», а не подставит чужой продукт.
 */
export function parseStructuredVoiceSegment(segment: string): StructuredVoiceParse {
  const text = String(segment ?? '').trim();
  if (!text) return { matched: false };
  let name = '';
  let qtyRaw = '';
  let unit = '';
  const nameFirst = text.match(new RegExp(`^(.+?)\\s+${QTY_RE}\\s*${UNIT_RE}?$`, 'i'));
  if (nameFirst && /[А-Яа-яЁёA-Za-z]/.test(nameFirst[1])) {
    name = nameFirst[1].trim();
    qtyRaw = nameFirst[2];
    unit = (nameFirst[3] || '').toLowerCase();
  } else {
    const qtyFirst = text.match(new RegExp(`^${QTY_RE}\\s*${UNIT_RE}?\\s+(.+)$`, 'i'));
    if (qtyFirst && /[А-Яа-яЁёA-Za-z]/.test(qtyFirst[3])) {
      qtyRaw = qtyFirst[1];
      unit = (qtyFirst[2] || '').toLowerCase();
      name = qtyFirst[3].trim();
    } else {
      return { matched: false };
    }
  }
  if (!name || !/[А-Яа-яЁёA-Za-z]{2,}/.test(name)) return { matched: true };
  if (unit === 'гр') unit = 'г';
  const qty = Number.parseFloat(qtyRaw.replace(',', '.'));
  if (!Number.isFinite(qty) || qty <= 0) return { matched: true };
  const food = lookupVoiceFood(name);
  if (!food) return { matched: true };

  let grams: number;
  let confidence: number;
  if (unit === 'шт') {
    grams = qty * pieceWeightGrams(food);
    confidence = 0.9;
  } else if (unit === 'г' || unit === 'мл') {
    grams = qty;
    confidence = 0.92;
  } else if (qty <= 12) {
    // «два яйца», «три яблока», «2 банана» — без единицы это штуки.
    grams = qty * pieceWeightGrams(food);
    confidence = 0.86;
  } else {
    grams = qty;
    confidence = 0.86;
  }
  if (!Number.isFinite(grams) || grams <= 0) return { matched: true };
  return { matched: true, item: buildCatalogItem(food, grams, confidence) };
}

const EXPLICIT_KCAL_RE = /\d+(?:[.,]\d+)?\s*(?:ккал|кал|kcal|calories?)(?![А-Яа-яЁёA-Za-z])/i;
const EXPLICIT_MACROS_RE = new RegExp(
  '(?:^|[\\s,;])(?:(?:б|ж|у)\\s*[:=]?\\s*\\d|(?:белк|белок|жир|углев|угл)[А-Яа-яЁё]*\\s*[:=]?\\s*\\d)',
  'i',
);
const PURE_NUTRITION_RE = new RegExp(
  '^(?:(?:б|ж|у)\\s*[:=]?\\s*\\d|(?:белк|белок|жир|углев|угл|ккал|калор)[А-Яа-яЁё]*|\\d+(?:[.,]\\d+)?\\s*(?:ккал|кал|kcal|г|мл)(?![А-Яа-яЁёA-Za-z]))',
  'i',
);

function cleanParserItem(raw: any): VoiceFoodParsedItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawName = String(raw.name ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rawName || /^(?:неизвестно|блюдо|unknown|food|продукт)$/i.test(rawName)) return null;
  if (!/[А-Яа-яЁёA-Za-z]{2,}/.test(rawName)) return null;

  // Голосовой lookup точнее OCR-шного findFood на падежах («курицу» → грудка,
  // а не «Курица карри с рисом»); id парсера оставляем только как запасной.
  const byId = raw.foodId ? FOOD_DB.find((food) => food.id === raw.foodId) : undefined;
  const food = lookupVoiceFood(rawName) || byId;
  let qtyGrams = Number(raw.qtyGrams);
  if (!Number.isFinite(qtyGrams) || qtyGrams <= 0) {
    const fallback = quantityToGrams(String(raw.qty ?? '100 г'), food);
    qtyGrams = Number.isFinite(fallback) && fallback > 0 ? fallback : 100;
  }
  qtyGrams = clampGrams(qtyGrams);
  let kcal = Math.max(0, Number(raw.kcal) || 0);
  let p = Math.max(0, Number(raw.p) || 0);
  let f = Math.max(0, Number(raw.f) || 0);
  let c = Math.max(0, Number(raw.c) || 0);
  if (kcal <= 0 && p <= 0 && f <= 0 && c <= 0) {
    if (!food) return null;
    kcal = Number(food.kcal) || 0;
    p = Number(food.protein) || 0;
    f = Number(food.fat) || 0;
    c = Number(food.carbs) || 0;
  }
  const rawMicros = raw.micros && typeof raw.micros === 'object' ? (raw.micros as Record<string, number>) : {};
  const micros = fillMissingMicros(food?.name || rawName, qtyGrams, rawMicros, food);
  const rawConfidence = typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) ? raw.confidence : 0.5;
  // Без продукта в каталоге явные цифры пользователя сохраняем, но помечаем
  // «⚠ проверьте» (<0.5 — порог бейджа в очереди), чтобы не выдать за базу.
  const confidence = food ? Math.max(rawConfidence, 0.85) : Math.min(rawConfidence, 0.45);
  return {
    name: rawName,
    qty: `${qtyGrams} г`,
    qtyGrams,
    kcal: Math.round(kcal),
    p: round1(p),
    f: round1(f),
    c: round1(c),
    ...(Object.keys(micros).length ? { micros } : {}),
    ...(raw.foodId || food?.id ? { foodId: String(raw.foodId || food?.id) } : {}),
    ...(raw.category || food?.category ? { category: String(raw.category || food?.category) } : {}),
    confidence,
  };
}

/** Слитное «полбанана» / «поляблока» → 0,5 штуки, если остаток есть в каталоге. */
function parseHalfPrefixSegment(segment: string): VoiceFoodParsedItem | null {
  const match = segment.match(/^пол([а-яёa-z].*)$/i);
  if (!match) return null;
  const rest = match[1].trim();
  if (!rest || /\d/.test(rest)) return null;
  const food = lookupVoiceFood(rest);
  if (!food) return null;
  return buildCatalogItem(food, 0.5 * pieceWeightGrams(food), 0.8);
}

function parseVoiceSegment(segment: string): { items: VoiceFoodParsedItem[]; unresolved: string[] } {
  const text = segment.trim();
  if (!text) return { items: [], unresolved: [] };
  const explicitNutrition = EXPLICIT_KCAL_RE.test(text) || EXPLICIT_MACROS_RE.test(text);

  if (!explicitNutrition) {
    const half = parseHalfPrefixSegment(text);
    if (half) return { items: [half], unresolved: [] };
    const structured = parseStructuredVoiceSegment(text);
    if (structured.matched) {
      return structured.item ? { items: [structured.item], unresolved: [] } : { items: [], unresolved: [text] };
    }
  }

  // Сложный текст с явными КБЖУ — существующий парсер (цифры пользователя священны).
  const parsedItems = parseNutritionText(text)
    .flatMap((meal) => meal.items)
    .map(cleanParserItem)
    .filter((item): item is VoiceFoodParsedItem => Boolean(item));
  if (parsedItems.length > 0) return { items: parsedItems, unresolved: [] };

  if (!explicitNutrition) {
    // Продукт без количества: «банан», «гречка», «оливковое масло».
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length >= 1 && words.length <= 5 && !PURE_NUTRITION_RE.test(text)) {
      const food = lookupVoiceFood(text);
      if (food) {
        const grams = servingQtyGrams(food as any) ?? 100;
        return { items: [buildCatalogItem(food, grams, 0.78)], unresolved: [] };
      }
    }
  }
  if (PURE_NUTRITION_RE.test(text) && !/[А-Яа-яЁёA-Za-z]{2,}/.test(text.replace(/[А-Яа-яЁёA-Za-z]/g, ''))) {
    return { items: [], unresolved: [] };
  }
  return { items: [], unresolved: [text] };
}

/**
 * Главная точка входа: сырая фраза диктовки → приём пищи + позиции + непонятое.
 * Ничего не сохраняет — только разбирает; очередь/дневник обновляет UI-слой.
 */
export function parseVoiceFoodUtterance(raw: string): VoiceFoodUtterance {
  const rawText = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rawText) return { raw: '', normalized: '', items: [], unresolved: [] };
  const normalized = normalizeVoiceFoodText(rawText);
  const meal = extractVoiceMealType(normalized);
  const withoutCommands = stripVoiceCommandWords(meal.text);
  const segments = splitVoiceFoodSegments(withoutCommands)
    .map((seg) => stripVoiceCommandWords(seg))
    .filter(Boolean);
  const items: VoiceFoodParsedItem[] = [];
  const unresolved: string[] = [];
  for (const segment of segments) {
    const parsed = parseVoiceSegment(segment);
    items.push(...parsed.items);
    unresolved.push(...parsed.unresolved);
  }
  return {
    raw: rawText,
    normalized,
    ...(meal.mealType ? { mealType: meal.mealType } : {}),
    items,
    unresolved,
  };
}
