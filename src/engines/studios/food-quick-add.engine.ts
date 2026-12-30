/**
 * food-quick-add.engine.ts — R-10 / X-05: быстрый ввод еды в дневник питания.
 *
 * Чистый слой без UI-импортов: UI-панель (текст, «как вчера», «обычно вместе»,
 * недавнее) только собирает кандидатов, а движок отвечает за санитизацию,
 * дедупликацию в рамках приёма и атомарную запись в дневник через инжектируемые
 * `read`/`write` (обычно `readDiaryV2`/`writeDiaryV2`).
 *
 * Правила:
 *  • позиция валидна, если name непустой, а kcal/p/f/c — конечные числа;
 *    отрицательные значения клампятся в 0, NaN/Infinity/пустые отбрасываются;
 *  • дубль определяется по имени + количеству (+ foodId, если есть) — то же
 *    правило, что `repeatItemKey` в `diary/diary-quick-repeat.ts`: число граммов
 *    и старая строка «250 г» считаются одной порцией;
 *  • повторный ввод того же продукта в тот же приём не удваивает калории и
 *    возвращает число пропущенных дублей;
 *  • запись — один вызов `write(nextData)` с копией данных (вход не мутируется)
 *    и read-back проверкой: если позиции не читаются обратно, это ошибка записи;
 *  • ошибка квоты (`QuotaExceededError` / `StorageQuotaError`) отличается от
 *    прочих ошибок записи, чтобы UI показал честное «хранилище переполнено».
 */
import { isIsoDate } from '../../core/local-date';

export interface QuickFoodItem {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  qty?: number;
  foodId?: string;
  category?: string;
  micros?: Record<string, number>;
  barcode?: string;
  source?: string;
  time?: string;
  foodState?: string;
}

export interface QuickDiaryDay {
  meals: Record<string, QuickFoodItem[]>;
  mealNotes?: Record<string, string>;
}

export interface QuickDiaryData {
  [dateISO: string]: QuickDiaryDay;
}

export interface QuickAddBatch {
  toAdd: QuickFoodItem[];
  duplicates: number;
}

export interface CommitQuickFoodParams {
  dateISO: string;
  meal: string;
  items: QuickFoodItem[];
  read: () => QuickDiaryData;
  write: (data: QuickDiaryData) => void;
}

export type CommitQuickFoodResult =
  { ok: true; added: number; duplicates: number } | { ok: false; error: 'quota' | 'invalid' | 'write' };

function finiteNonNeg(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value < 0 ? 0 : value;
}

function cleanOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function sanitizeMicros(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
    out[key] = raw < 0 ? 0 : raw;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Санитизация одной позиции: новая копия только с известными полями,
 * либо null для невалидной записи (нет имени, NaN/нечисловые КБЖУ).
 */
export function sanitizeQuickFoodItem(raw: unknown): QuickFoodItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const source = raw as Record<string, unknown>;
  const name = typeof source.name === 'string' ? source.name.trim() : '';
  if (!name) return null;
  const kcal = finiteNonNeg(source.kcal);
  const p = finiteNonNeg(source.p);
  const f = finiteNonNeg(source.f);
  const c = finiteNonNeg(source.c);
  if (kcal === null || p === null || f === null || c === null) return null;

  const item: QuickFoodItem = { name, kcal, p, f, c };
  if (typeof source.qty === 'number' && Number.isFinite(source.qty)) {
    item.qty = Math.round(source.qty < 0 ? 0 : source.qty);
  }
  const foodId = cleanOptionalString(source.foodId);
  if (foodId) item.foodId = foodId;
  const category = cleanOptionalString(source.category);
  if (category) item.category = category;
  const micros = sanitizeMicros(source.micros);
  if (micros) item.micros = micros;
  const barcode = cleanOptionalString(source.barcode);
  if (barcode) item.barcode = barcode;
  const itemSource = cleanOptionalString(source.source);
  if (itemSource) item.source = itemSource;
  const time = cleanOptionalString(source.time);
  if (time) item.time = time;
  const foodState = cleanOptionalString(source.foodState);
  if (foodState) item.foodState = foodState;
  return item;
}

export interface QuickFoodKeyInput {
  name?: unknown;
  qty?: unknown;
  foodId?: unknown;
}

/**
 * Ключ дубля позиции: имя (trim/lower) + количество + foodId.
 * Совпадает с `repeatItemKey` из `diary/diary-quick-repeat.ts` (включая
 * нормализацию числа граммов и старой строки «250 г»), чтобы «как вчера»
 * и быстрый ввод не считали одну и ту же порцию разными записями.
 */
export function quickAddDedupeKey(item: QuickFoodKeyInput | null | undefined): string {
  if (!item || typeof item !== 'object') return '';
  const qty =
    typeof item.qty === 'number' && Number.isFinite(item.qty)
      ? `${Math.round(item.qty)}г`
      : String(item.qty ?? '')
          .trim()
          .toLowerCase()
          .replace(/\s+/g, '');
  return [
    String(item.name || '')
      .trim()
      .toLowerCase(),
    qty,
    String(item.foodId ?? ''),
  ].join('|');
}

/**
 * Чистая дедупликация кандидатов перед записью: отбрасывает то, что уже есть
 * в приёме, и дубли внутри самой пачки. Входные массивы/объекты не мутируются.
 */
export function buildQuickAddBatch(
  existingDayItems: readonly QuickFoodItem[] | null | undefined,
  candidates: readonly QuickFoodItem[] | null | undefined,
): QuickAddBatch {
  const seen = new Set<string>();
  for (const existing of Array.isArray(existingDayItems) ? existingDayItems : []) {
    if (!existing || typeof existing !== 'object') continue;
    if (typeof existing.name !== 'string' || !existing.name.trim()) continue;
    const key = quickAddDedupeKey(existing);
    if (key) seen.add(key);
  }
  const toAdd: QuickFoodItem[] = [];
  let duplicates = 0;
  for (const raw of Array.isArray(candidates) ? candidates : []) {
    const item = sanitizeQuickFoodItem(raw);
    if (!item) continue;
    const key = quickAddDedupeKey(item);
    if (!key || seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    toAdd.push(item);
  }
  return { toAdd, duplicates };
}

function isQuotaError(e: unknown): boolean {
  if (typeof DOMException !== 'undefined' && e instanceof DOMException && e.name === 'QuotaExceededError') return true;
  const name = (e as { name?: unknown } | null)?.name;
  return name === 'QuotaExceededError' || name === 'StorageQuotaError';
}

function asDiaryData(value: unknown): QuickDiaryData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as QuickDiaryData;
}

/**
 * Записать выбранные позиции в приём `meal` за дату `dateISO`.
 *
 * Валидирует дату каноническим `isIsoDate`, непустой приём и массив items;
 * считает дедуплицированную пачку; при отсутствии новых позиций возвращает
 * `{ok:true, added:0, duplicates}` без вызова write. Иначе пишет копию данных
 * одним вызовом `write` и перечитывает `read`, сверяя, что добавленные позиции
 * реально сохранились. Исключения `read`/`write` не пробрасываются.
 */
export function commitQuickFoodItems(params: CommitQuickFoodParams): CommitQuickFoodResult {
  if (!params || typeof params !== 'object') return { ok: false, error: 'invalid' };
  const { dateISO, meal, items, read, write } = params;
  if (!isIsoDate(dateISO)) return { ok: false, error: 'invalid' };
  const mealName = typeof meal === 'string' ? meal.trim() : '';
  if (!mealName) return { ok: false, error: 'invalid' };
  if (!Array.isArray(items) || typeof read !== 'function' || typeof write !== 'function') {
    return { ok: false, error: 'invalid' };
  }

  let current: QuickDiaryData;
  try {
    current = asDiaryData(read());
  } catch {
    return { ok: false, error: 'write' };
  }

  const day = current[dateISO];
  const existingMeals =
    day && typeof day === 'object' && day.meals && typeof day.meals === 'object' && !Array.isArray(day.meals)
      ? day.meals
      : {};
  const existingList = Array.isArray(existingMeals[mealName]) ? existingMeals[mealName] : [];
  const batch = buildQuickAddBatch(existingList, items);
  if (batch.toAdd.length === 0) {
    return { ok: true, added: 0, duplicates: batch.duplicates };
  }

  const baseDay: QuickDiaryDay = day && typeof day === 'object' && !Array.isArray(day) ? day : { meals: {} };
  const nextDay: QuickDiaryDay = {
    ...baseDay,
    meals: { ...existingMeals, [mealName]: [...existingList, ...batch.toAdd] },
  };
  const nextData: QuickDiaryData = { ...current, [dateISO]: nextDay };

  try {
    write(nextData);
  } catch (e) {
    return { ok: false, error: isQuotaError(e) ? 'quota' : 'write' };
  }

  // Read-back: write инжектится и может молча не сохранить (no-op/частичная
  // запись). Без проверки UI показал бы «добавлено», а дневник остался пустым.
  let after: QuickDiaryData;
  try {
    after = asDiaryData(read());
  } catch {
    return { ok: false, error: 'write' };
  }
  const afterDay = after[dateISO];
  const afterList =
    afterDay && typeof afterDay === 'object' && afterDay.meals && typeof afterDay.meals === 'object'
      ? afterDay.meals[mealName]
      : undefined;
  if (!Array.isArray(afterList)) return { ok: false, error: 'write' };
  const afterKeys = new Set<string>();
  for (const item of afterList) {
    if (!item || typeof item !== 'object') continue;
    const key = quickAddDedupeKey(item);
    if (key) afterKeys.add(key);
  }
  for (const added of batch.toAdd) {
    if (!afterKeys.has(quickAddDedupeKey(added))) return { ok: false, error: 'write' };
  }

  return { ok: true, added: batch.toAdd.length, duplicates: batch.duplicates };
}
