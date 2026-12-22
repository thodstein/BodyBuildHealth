/**
 * receipt-parser.engine.ts — офлайн-парсер кассовых чеков РФ (54-ФЗ):
 * ВкусВилл, Пятёрочка, Магнит, Перекрёсток, Лента, Самокат, Чижик, Ашан, METRO, К&Б, Fix Price.
 *
 * Извлекает названия продуктов и массу/объём/количество, отбрасывает служебные строки
 * (ИНН, ККТ, ФПД, ФН, НДС, ИТОГ, адрес, сдача, карта) и сопоставляет позиции с локальным
 * каталогом РФ (`RU_RETAIL_FOODS` + `FOOD_DB`) для быстрого добавления в дневник или корзину.
 */
import { FOOD_DB, type FoodItem } from '../core/nutrition-database';
import { RU_RETAIL_FOODS, ruRetailToFoodItem, type RuRetailStoreId } from '../data/ru-retail-foods';
import { searchLocalFoods } from './food-search.engine';

export interface ParsedReceiptItem {
  rawLine: string;
  name: string;
  grams: number;
  quantityLabel: string;
  matched?: FoodItem;
  storeHint?: RuRetailStoreId;
}

export interface ParsedReceiptResult {
  storeHint?: RuRetailStoreId;
  items: ParsedReceiptItem[];
  skippedLines: number;
}

const STORE_HINT_PATTERNS: Array<[RuRetailStoreId, RegExp]> = [
  ['vkusvill', /вкусвилл|vkusvill|изб[её]нка/i],
  ['pyaterochka', /пят[её]рочк|агроторг|x5/i],
  ['magnit', /магнит|тандер/i],
  ['perekrestok', /перекр[её]сток|тд\s+перекресток/i],
  ['lenta', /\bлента\b|lenta/i],
  ['samokat', /самокат|умный\s+ритейл/i],
  ['auchan', /ашан|auchan/i],
  ['lavka', /яндекс\.?\s*лавка/i],
  ['chizhik', /чижик|продторг/i],
  ['metro', /metro|метро\s+кэш/i],
  ['kb', /красное\s*[&и]\s*белое|оазис/i],
  ['fixprice', /fix\s*price|фикс\s*прайс|бэст\s+прайс/i],
];

const FISCAL_NOISE_RE =
  /^(?:кассов[а-я]*\s+чек|чек|товарн[а-я]*\s+чек|приход|возврат|итого|всего|к\s+оплате|наличн|безналичн|электронн|сдача|ндс|без\s+ндс|инн|кпп|ккт|рнм|фн\b|фд\b|фп\b|фпд|смена|кассир|сайт\s+фнс|nalog\.ru|ооо\b|ао\b|пао\b|ип\b|спасибо|бонус|скидка|акция|адрес|тел\.|дата|время|qr|оплата\s+карт)/i;

const PRICE_TAIL_RE = /\s+(?:\d+(?:[.,]\d{1,3})?\s*[xх×*]\s*)?\d+(?:[.,]\d{1,2})\s*(?:руб\.?|₽|р\.?)?(?:\s*=\s*\d+(?:[.,]\d{1,2}))?\s*(?:н[дд]с.*)?$/i;
const WEIGHT_RE = /(\d+(?:[.,]\d{1,3})?)\s*(кг|kg|г|гр|g|мл|ml|л|l)(?![А-Яа-яЁёA-Za-z0-9])/i;

function detectStore(text: string): RuRetailStoreId | undefined {
  for (const [id, re] of STORE_HINT_PATTERNS) {
    if (re.test(text)) return id;
  }
  return undefined;
}

const WEIGHT_STRIP_RE = /\d+(?:[.,]\d{1,3})?\s*(?:кг|kg|г|гр|g|мл|ml|л|l)(?![А-Яа-яЁёA-Za-z0-9])/gi;

function cleanProductName(line: string): string {
  return line
    .replace(/^\d+[.)]\s*/, '')
    .replace(PRICE_TAIL_RE, '')
    .replace(WEIGHT_STRIP_RE, ' ')
    .replace(/\b(?:бз|сзмж|бзмж|уп\.?|пак\.?|шт\.?|ст\/п|т\/п|п\/эт|ж\/б|ст\/б)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[*\-–—•·\s]+|[*\-–—•·,.;:\s]+$/g, '')
    .trim();
}

function parseWeight(line: string): { grams: number; label: string } {
  const m = line.match(WEIGHT_RE);
  if (!m) return { grams: 100, label: '100 г' };
  const val = Number.parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0) return { grams: 100, label: '100 г' };
  const unit = m[2].toLowerCase();
  if (unit === 'кг' || unit === 'kg' || unit === 'л' || unit === 'l') {
    const g = Math.round(val * 1000);
    return { grams: Math.max(1, Math.min(5000, g)), label: `${g} ${unit === 'л' || unit === 'l' ? 'мл' : 'г'}` };
  }
  const g = Math.round(val);
  return { grams: Math.max(1, Math.min(5000, g)), label: `${g} ${unit === 'мл' || unit === 'ml' ? 'мл' : 'г'}` };
}

let _receiptCatalog: FoodItem[] | null = null;
function getReceiptCatalog(): FoodItem[] {
  if (_receiptCatalog) return _receiptCatalog;
  _receiptCatalog = [...RU_RETAIL_FOODS.map(ruRetailToFoodItem), ...FOOD_DB];
  return _receiptCatalog;
}

/**
 * Разобрать текст кассового чека РФ и сопоставить строки с локальной базой продуктов.
 */
export function parseRfReceipt(rawText: string): ParsedReceiptResult {
  const text = String(rawText || '').trim();
  if (!text) return { items: [], skippedLines: 0 };

  const storeHint = detectStore(text);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const catalog = getReceiptCatalog();
  const items: ParsedReceiptItem[] = [];
  let skippedLines = 0;

  for (const line of lines) {
    if (line.length < 3 || FISCAL_NOISE_RE.test(line)) {
      skippedLines += 1;
      continue;
    }
    // Строка из одних цифр/даты/знаков — не товар.
    if (!/[А-Яа-яЁёA-Za-z]{3,}/.test(line)) {
      skippedLines += 1;
      continue;
    }
    // Пропускаем строку, содержащую только название магазина/шапку.
    if (STORE_HINT_PATTERNS.some(([, re]) => re.test(line)) && !/\d/.test(line)) {
      skippedLines += 1;
      continue;
    }

    const name = cleanProductName(line);
    if (name.length < 3 || FISCAL_NOISE_RE.test(name)) {
      skippedLines += 1;
      continue;
    }

    const { grams, label } = parseWeight(line);
    const matches = searchLocalFoods(catalog, name, 3);
    const best = matches[0] && matches[0].score <= 5 ? matches[0].item : undefined;

    items.push({
      rawLine: line,
      name: best?.name || name,
      grams,
      quantityLabel: label,
      matched: best,
      storeHint,
    });
  }

  return { storeHint, items, skippedLines };
}
