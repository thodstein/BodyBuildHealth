/**
 * peri-diary-log.engine.ts — R-06: запись подсказки еды «до/после тренировки»
 * в дневник питания (`nutrition_diary_v2`).
 *
 * Источник КБЖУ — только FOOD_DB по id (fallback — точное имя): подсказка
 * peri-suggestions хранит kcal/углеводы/белок, но не жир, поэтому макросы
 * пересчитываются из FOOD_DB на порцию `grams` тем же округлением, что и
 * makeSuggestion. Нет продукта/макросов → честная ошибка, дневник не пишем.
 * Слот приёма — существующие слоты дневника «До тренировки» / «После тренировки»
 * (см. MEAL_PRESETS в useDiaryMealTypes.ts).
 *
 * Движок не импортирует UI: запись в дневник инжектится вызывающим
 * (`write` — обычно `addMealEntryV2` из StudioPeriMealSection), а поля штампа
 * time/source/foodState собираются здесь по тем же правилам, что и
 * diary-item-stamp.ts (валидатор дневника проверяет только name/kcal/p/f/c).
 */
import { FOOD_DB, type FoodItem } from '../../core/nutrition-database';
import { isIsoDate, localIsoDate } from '../../core/local-date';
import type { FoodSuggestion } from './peri-suggestions.engine';

export type PeriLogKind = 'pre' | 'post';

export const PERI_MEAL_SLOTS: Record<PeriLogKind, string> = {
  pre: 'До тренировки',
  post: 'После тренировки',
};

const FOOD_STATES: ReadonlySet<string> = new Set(['raw', 'cooked', 'dry', 'powder', 'liquid', 'as_is']);
const TIME_RE = /^(\d{2}):(\d{2})$/;

const round1 = (v: number): number => Math.round(v * 10) / 10;

function isFiniteNonNeg(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function isValidTime(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = TIME_RE.exec(v);
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

function nowTimeHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function findFood(suggestion: FoodSuggestion): FoodItem | null {
  const id = typeof suggestion?.id === 'string' ? suggestion.id.trim() : '';
  if (id) {
    const byId = FOOD_DB.find((f) => f.id === id);
    if (byId) return byId;
  }
  const name = typeof suggestion?.name === 'string' ? suggestion.name.trim().toLowerCase() : '';
  if (name) {
    const byName = FOOD_DB.find((f) => f.name.trim().toLowerCase() === name);
    if (byName) return byName;
  }
  return null;
}

/** Запись дневника, которую производит движок (совместима с DiaryMealItem). */
export interface PeriDiaryItem {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  qty: number;
  category?: string;
  foodId?: string;
  time?: string;
  source?: string;
  foodState?: string;
}

export type PeriResolveResult = { ok: true; item: PeriDiaryItem; foodId: string } | { ok: false; error: string };

/**
 * Чистый резолв: подсказка → запись дневника (КБЖУ на порцию из FOOD_DB,
 * штамп time/source='db'/foodState). Без записи в хранилище.
 */
export function resolvePeriDiaryItem(
  suggestion: FoodSuggestion,
  opts: { now?: Date; time?: string } = {},
): PeriResolveResult {
  const fallbackName =
    typeof suggestion?.name === 'string' && suggestion.name.trim() ? suggestion.name.trim() : 'продукт';
  const food = findFood(suggestion);
  const grams = suggestion?.grams;
  if (
    !food ||
    !isFiniteNonNeg(food.kcal) ||
    !isFiniteNonNeg(food.protein) ||
    !isFiniteNonNeg(food.fat) ||
    !isFiniteNonNeg(food.carbs) ||
    !isFiniteNonNeg(grams) ||
    grams <= 0
  ) {
    return { ok: false, error: `Не удалось найти КБЖУ для ${fallbackName}` };
  }
  const now = opts.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now : new Date();
  const time = isValidTime(opts.time) ? opts.time : nowTimeHHMM(now);
  const foodState = typeof food.foodState === 'string' && FOOD_STATES.has(food.foodState) ? food.foodState : undefined;
  const ratio = grams / 100;
  const item: PeriDiaryItem = {
    name: food.name || fallbackName,
    kcal: Math.round(food.kcal * ratio),
    p: round1(food.protein * ratio),
    f: round1(food.fat * ratio),
    c: round1(food.carbs * ratio),
    qty: Math.round(grams),
    foodId: food.id,
    category: food.category,
    time,
    source: 'db',
    ...(foodState ? { foodState } : {}),
  };
  return { ok: true, item, foodId: food.id };
}

export interface PeriDiaryLogResult {
  ok: boolean;
  date: string;
  meal: string;
  item?: PeriDiaryItem;
  error?: string;
}

/** Инъекция записи: обычно `addMealEntryV2(dateISO, mealType, item)` из UI-слоя. */
export interface PeriDiaryWriter {
  (dateISO: string, mealType: string, item: PeriDiaryItem): void;
}

export interface AppendPeriFoodOptions {
  /** Дата YYYY-MM-DD; невалидная/отсутствующая → сегодня (локально). */
  date?: string;
  now?: Date;
  /** Явное время 'HH:MM'; по умолчанию — из now. */
  time?: string;
  /** Запись позиции в дневник (инжектится UI-слоем). */
  write: PeriDiaryWriter;
}

function isQuotaError(e: unknown): boolean {
  if (typeof DOMException !== 'undefined' && e instanceof DOMException && e.name === 'QuotaExceededError') return true;
  const name = (e as { name?: unknown } | null)?.name;
  return name === 'QuotaExceededError' || name === 'StorageQuotaError';
}

/**
 * Добавить подсказку в дневник за дату (по умолчанию — сегодня, локально):
 * pre → «До тренировки», post → «После тренировки». Ничего не пишет при
 * неразрешимых КБЖУ; квоту и прочие ошибки возвращает как честный текст.
 */
export function appendPeriFoodToDiary(
  suggestion: FoodSuggestion,
  kind: PeriLogKind,
  opts: AppendPeriFoodOptions,
): PeriDiaryLogResult {
  const slotKind: PeriLogKind = kind === 'post' ? 'post' : 'pre';
  const meal = PERI_MEAL_SLOTS[slotKind];
  const now = opts?.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now : new Date();
  const date = isIsoDate(opts?.date) ? (opts.date as string) : localIsoDate(now);
  if (!opts || typeof opts.write !== 'function') {
    return { ok: false, date, meal, error: 'Не удалось записать в дневник' };
  }
  const resolved = resolvePeriDiaryItem(suggestion, { now, time: opts.time });
  if (!resolved.ok) {
    return { ok: false, date, meal, error: resolved.error };
  }
  try {
    opts.write(date, meal, resolved.item);
    return { ok: true, date, meal, item: resolved.item };
  } catch (e) {
    return {
      ok: false,
      date,
      meal,
      error: isQuotaError(e) ? 'Не сохранилось: хранилище переполнено' : 'Не удалось записать в дневник',
    };
  }
}
