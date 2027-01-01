/**
 * pantry-stock.engine.ts — мини-склад (остатки и сроки годности), D-11.
 *
 * Хранилище: localStorage `he_pantry_stock_v1` — `{ version: 1, items: PantryItem[] }`.
 * Чистый движок без DOM/React: терпимый parse (битые записи отбрасываются,
 * мусорные поля нормализуются, лимит 200 позиций), запись с read-back
 * (молчаливый игнор/квота → ошибка `quota`, стор не меняется).
 *
 * Правила статусов (`pantryStatus`):
 *   • qty <= 0                         → 'out';
 *   • срок раньше сегодняшнего дня     → 'expired';
 *   • срок через 0..3 дня включительно → 'expiring';
 *   • qty <= порог (по умолчанию 1)    → 'low';
 *   • иначе                            → 'ok'.
 * Статусы взаимоисключающие, `pantrySummary` считает позиции по статусу.
 *
 * Календарные даты — только через `src/core/local-date.ts` (никаких UTC-срезов):
 * быстрый ввод `parseQuickExpiry` (+3d, +2w, +1m, +1y, MMDD, DD.MM, DD.MM.YYYY,
 * YYYY-MM-DD) аккуратно переносит месяц/год (31.01 + 1m → 28.02/29.02).
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  autoCategorizeShoppingItem,
  isShoppingUnit,
  normalizeShoppingKey,
  normalizeShoppingUnit,
  type ParsedShoppingItem,
  type ShoppingUnit,
} from '../shopping-list.engine';

export const PANTRY_STOCK_KEY = 'he_pantry_stock_v1';
export const PANTRY_STOCK_VERSION = 1 as const;
export const PANTRY_ITEMS_MAX = 200;
export const PANTRY_NAME_MAX = 80;
export const PANTRY_QTY_MAX = 1_000_000;
export const PANTRY_LOW_THRESHOLD_DEFAULT = 1;
export const PANTRY_EXPIRING_DAYS = 3;

export interface PantryItem {
  id: string;
  name: string;
  qty: number;
  unit: ShoppingUnit;
  expiresAt?: string | null;
  lowThreshold?: number;
  addedAt: string;
  updatedAt: string;
}

export type PantryStatus = 'ok' | 'low' | 'out' | 'expired' | 'expiring';

export interface PantrySummary {
  total: number;
  low: number;
  out: number;
  expiring: number;
  expired: number;
}

export interface PantryItemInput {
  name: string;
  qty?: number;
  unit?: ShoppingUnit;
  expiresAt?: string | null;
  lowThreshold?: number;
}

export interface PantryItemPatch {
  name?: string;
  qty?: number;
  unit?: ShoppingUnit;
  expiresAt?: string | null;
  lowThreshold?: number | null;
}

export type PantryError = 'name' | 'qty' | 'invalid' | 'limit' | 'not_found' | 'duplicate' | 'quota';

export interface PantryOptions {
  storage?: Storage | null;
  now?: number;
  id?: string;
}

export interface PantryMutationResult {
  ok: boolean;
  items: PantryItem[];
  error?: PantryError;
  itemId?: string;
  item?: PantryItem;
  consumed?: number;
  removed?: number;
}

/* ------------------------------------------------------------------ */
/* Мелкие утилиты                                                      */
/* ------------------------------------------------------------------ */

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function nowIso(now?: number): string {
  const ms = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  return new Date(ms).toISOString();
}

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value.trim().replace(/\s+/g, ' ');
  return text.length > max ? text.slice(0, max).trim() : text;
}

/** Строгая проверка имени (для операций пользователя): пусто/длинно → null. */
function strictName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text || text.length > PANTRY_NAME_MAX) return null;
  return text;
}

/** Число из хранилища: конечное, ≥ 0, округлено до 2 знаков; иначе null. */
function normalizeQtyStored(raw: unknown): number | null {
  let value: number;
  if (typeof raw === 'number') value = raw;
  else if (typeof raw === 'string' && raw.trim()) value = Number(raw.replace(',', '.'));
  else return null;
  if (!Number.isFinite(value) || value < 0) return null;
  return round2(Math.min(value, PANTRY_QTY_MAX));
}

function normalizeThresholdStored(raw: unknown): number | undefined {
  let value: number;
  if (typeof raw === 'number') value = raw;
  else if (typeof raw === 'string' && raw.trim()) value = Number(raw.replace(',', '.'));
  else return undefined;
  if (!Number.isFinite(value) || value <= 0) return undefined;
  return round2(Math.min(value, PANTRY_QTY_MAX));
}

function makeId(prefix: string, nowMs: number, used: Set<string>): string {
  const base = `${prefix}_${nowMs.toString(36)}`;
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

/* ------------------------------------------------------------------ */
/* Чтение/запись хранилища                                             */
/* ------------------------------------------------------------------ */

function sanitizeStoredItem(raw: unknown, index: number, usedIds: Set<string>, fallbackIso: string): PantryItem | null {
  if (!isObject(raw)) return null;
  const name = cleanText(raw.name, PANTRY_NAME_MAX);
  if (!name) return null;
  const qty = normalizeQtyStored(raw.qty);
  if (qty === null) return null;
  const unit = normalizeShoppingUnit(raw.unit, 'шт');
  const expiresAt = typeof raw.expiresAt === 'string' && isIsoDate(raw.expiresAt) ? raw.expiresAt : undefined;
  const lowThreshold = normalizeThresholdStored(raw.lowThreshold);
  let id = cleanText(raw.id, 80) || `pantry_${index + 1}`;
  if (usedIds.has(id)) {
    const base = id;
    let n = 2;
    while (usedIds.has(`${base}_${n}`)) n += 1;
    id = `${base}_${n}`;
  }
  usedIds.add(id);
  const addedAt = cleanText(raw.addedAt, 40) || fallbackIso;
  const updatedAt = cleanText(raw.updatedAt, 40) || addedAt;
  return {
    id,
    name,
    qty,
    unit,
    ...(expiresAt ? { expiresAt } : {}),
    ...(lowThreshold !== undefined ? { lowThreshold } : {}),
    addedAt,
    updatedAt,
  };
}

/** Терпимый разбор сохранённых позиций: битые записи отбрасываются, лимит применяется. */
function parsePantryStore(raw: string): PantryItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  let rows: unknown[];
  if (Array.isArray(parsed)) rows = parsed;
  else if (isObject(parsed) && Array.isArray(parsed.items)) rows = parsed.items;
  else return [];
  const fallbackIso = nowIso();
  const usedIds = new Set<string>();
  const items: PantryItem[] = [];
  for (const row of rows) {
    if (items.length >= PANTRY_ITEMS_MAX) break;
    const item = sanitizeStoredItem(row, items.length, usedIds, fallbackIso);
    if (item) items.push(item);
  }
  return items;
}

function serializePantryItems(items: PantryItem[]): string {
  return JSON.stringify({
    version: PANTRY_STOCK_VERSION,
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      qty: item.qty,
      unit: item.unit,
      ...(item.expiresAt ? { expiresAt: item.expiresAt } : {}),
      ...(item.lowThreshold !== undefined ? { lowThreshold: item.lowThreshold } : {}),
      addedAt: item.addedAt,
      updatedAt: item.updatedAt,
    })),
  });
}

/** Запись с read-back: молчаливый игнор setItem/квота → false. */
function writePantryItems(items: PantryItem[], storage?: Storage | null): boolean {
  const st = resolveStorage(storage);
  if (!st || typeof st.setItem !== 'function') return false;
  try {
    const payload = serializePantryItems(items);
    st.setItem(PANTRY_STOCK_KEY, payload);
    if (typeof st.getItem === 'function' && st.getItem(PANTRY_STOCK_KEY) !== payload) return false;
    return true;
  } catch {
    return false;
  }
}

function cloneItems(items: PantryItem[]): PantryItem[] {
  return items.map((item) => ({ ...item }));
}

/* ------------------------------------------------------------------ */
/* CRUD склада                                                         */
/* ------------------------------------------------------------------ */

/** Позиции склада (копии; битый JSON/мусор → пустой список или только валидные строки). */
export function listPantryItems(storage?: Storage | null): PantryItem[] {
  const st = resolveStorage(storage);
  if (!st) return [];
  let raw: string | null = null;
  try {
    raw = st.getItem(PANTRY_STOCK_KEY);
  } catch {
    return [];
  }
  if (!raw || !raw.trim()) return [];
  return parsePantryStore(raw);
}

function fail(
  items: PantryItem[],
  error: PantryError,
  extra: Partial<PantryMutationResult> = {},
): PantryMutationResult {
  return { ok: false, items: cloneItems(items), error, ...extra };
}

export function addPantryItem(input: PantryItemInput, opts: PantryOptions = {}): PantryMutationResult {
  const current = listPantryItems(opts.storage);
  if (!input || typeof input !== 'object') return fail(current, 'invalid');
  const name = strictName(input.name);
  if (!name) return fail(current, 'name');

  let qty = 1;
  if (input.qty !== undefined) {
    if (typeof input.qty !== 'number' || !Number.isFinite(input.qty) || input.qty <= 0 || input.qty > PANTRY_QTY_MAX) {
      return fail(current, 'qty');
    }
    qty = round2(input.qty);
  }

  let unit: ShoppingUnit = 'шт';
  if (input.unit !== undefined) {
    if (!isShoppingUnit(input.unit)) return fail(current, 'invalid');
    unit = input.unit;
  }

  let expiresAt: string | undefined;
  if (input.expiresAt !== undefined && input.expiresAt !== null) {
    if (typeof input.expiresAt !== 'string' || !isIsoDate(input.expiresAt)) return fail(current, 'invalid');
    expiresAt = input.expiresAt;
  }

  let lowThreshold: number | undefined;
  if (input.lowThreshold !== undefined) {
    if (
      typeof input.lowThreshold !== 'number' ||
      !Number.isFinite(input.lowThreshold) ||
      input.lowThreshold <= 0 ||
      input.lowThreshold > PANTRY_QTY_MAX
    ) {
      return fail(current, 'invalid');
    }
    lowThreshold = round2(input.lowThreshold);
  }

  if (current.length >= PANTRY_ITEMS_MAX) return fail(current, 'limit');

  const nowMs = opts.now ?? Date.now();
  const iso = nowIso(nowMs);
  const usedIds = new Set(current.map((item) => item.id));
  let id: string;
  if (opts.id !== undefined) {
    const cleanId = cleanText(opts.id, 80);
    if (!cleanId) return fail(current, 'invalid');
    if (usedIds.has(cleanId)) return fail(current, 'duplicate');
    id = cleanId;
  } else {
    id = makeId('pantry', nowMs, usedIds);
  }
  const item: PantryItem = {
    id,
    name,
    qty,
    unit,
    ...(expiresAt ? { expiresAt } : {}),
    ...(lowThreshold !== undefined ? { lowThreshold } : {}),
    addedAt: iso,
    updatedAt: iso,
  };
  const next = [...current, item];
  if (!writePantryItems(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, items: cloneItems(next), itemId: id, item: { ...item } };
}

export function updatePantryItem(id: string, patch: PantryItemPatch, opts: PantryOptions = {}): PantryMutationResult {
  const current = listPantryItems(opts.storage);
  const existing = current.find((item) => item.id === id);
  if (!existing) return fail(current, 'not_found');
  if (!patch || typeof patch !== 'object') return fail(current, 'invalid');

  const nextItem: PantryItem = { ...existing };
  if (patch.name !== undefined) {
    const name = strictName(patch.name);
    if (!name) return fail(current, 'name');
    nextItem.name = name;
  }
  if (patch.qty !== undefined) {
    if (typeof patch.qty !== 'number' || !Number.isFinite(patch.qty) || patch.qty < 0 || patch.qty > PANTRY_QTY_MAX) {
      return fail(current, 'qty');
    }
    nextItem.qty = round2(patch.qty);
  }
  if (patch.unit !== undefined) {
    if (!isShoppingUnit(patch.unit)) return fail(current, 'invalid');
    nextItem.unit = patch.unit;
  }
  if (patch.expiresAt !== undefined) {
    if (patch.expiresAt === null) delete nextItem.expiresAt;
    else {
      if (!isIsoDate(patch.expiresAt)) return fail(current, 'invalid');
      nextItem.expiresAt = patch.expiresAt;
    }
  }
  if (patch.lowThreshold !== undefined) {
    if (patch.lowThreshold === null) delete nextItem.lowThreshold;
    else {
      if (
        typeof patch.lowThreshold !== 'number' ||
        !Number.isFinite(patch.lowThreshold) ||
        patch.lowThreshold <= 0 ||
        patch.lowThreshold > PANTRY_QTY_MAX
      ) {
        return fail(current, 'invalid');
      }
      nextItem.lowThreshold = round2(patch.lowThreshold);
    }
  }

  nextItem.updatedAt = nowIso(opts.now);
  const next = current.map((item) => (item.id === id ? nextItem : item));
  if (!writePantryItems(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, items: cloneItems(next), itemId: id, item: { ...nextItem } };
}

export function removePantryItem(id: string, opts: PantryOptions = {}): PantryMutationResult {
  const current = listPantryItems(opts.storage);
  if (!current.some((item) => item.id === id)) return fail(current, 'not_found');
  const next = current.filter((item) => item.id !== id);
  if (!writePantryItems(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, items: cloneItems(next), itemId: id, removed: 1 };
}

/**
 * Списать `qty` единиц позиции: остаток не уходит ниже нуля.
 * `qty < 0` / не число → ошибка `qty` (стор не меняется); `qty === 0` → no-op.
 */
export function consumePantryItem(id: string, qty: number, opts: PantryOptions = {}): PantryMutationResult {
  const current = listPantryItems(opts.storage);
  const existing = current.find((item) => item.id === id);
  if (!existing) return fail(current, 'not_found');
  if (typeof qty !== 'number' || !Number.isFinite(qty) || qty < 0) return fail(current, 'qty');
  if (qty === 0) return { ok: true, items: cloneItems(current), itemId: id, item: { ...existing }, consumed: 0 };
  const consumed = round2(Math.min(qty, existing.qty));
  if (consumed <= 0) {
    return { ok: true, items: cloneItems(current), itemId: id, item: { ...existing }, consumed: 0 };
  }
  const nextItem: PantryItem = {
    ...existing,
    qty: round2(Math.max(0, existing.qty - qty)),
    updatedAt: nowIso(opts.now),
  };
  const next = current.map((item) => (item.id === id ? nextItem : item));
  if (!writePantryItems(next, opts.storage)) return fail(current, 'quota');
  return { ok: true, items: cloneItems(next), itemId: id, item: { ...nextItem }, consumed };
}

/* ------------------------------------------------------------------ */
/* Статусы и сводка                                                    */
/* ------------------------------------------------------------------ */

function diffDaysIso(fromIso: string, toIso: string): number | null {
  const from = parseLocalIsoDate(fromIso);
  const to = parseLocalIsoDate(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** Порог «заканчивается»: заданный пользователем или 1 по умолчанию. */
function effectiveThreshold(item: { lowThreshold?: number } | null | undefined): number {
  const threshold = item?.lowThreshold;
  return typeof threshold === 'number' && Number.isFinite(threshold) && threshold > 0
    ? threshold
    : PANTRY_LOW_THRESHOLD_DEFAULT;
}

export function pantryStatus(
  item: Pick<PantryItem, 'qty' | 'expiresAt' | 'lowThreshold'> | null | undefined,
  today: string = localIsoDate(),
): PantryStatus {
  const base = isIsoDate(today) ? today : localIsoDate();
  const qty = typeof item?.qty === 'number' && Number.isFinite(item.qty) ? item.qty : 0;
  if (qty <= 0) return 'out';
  const expiresAt = typeof item?.expiresAt === 'string' && isIsoDate(item.expiresAt) ? item.expiresAt : null;
  if (expiresAt) {
    if (expiresAt < base) return 'expired';
    const days = diffDaysIso(base, expiresAt);
    if (days !== null && days <= PANTRY_EXPIRING_DAYS) return 'expiring';
  }
  if (qty <= effectiveThreshold(item)) return 'low';
  return 'ok';
}

export function pantrySummary(today: string = localIsoDate(), storage?: Storage | null): PantrySummary {
  const items = listPantryItems(storage);
  const summary: PantrySummary = { total: items.length, low: 0, out: 0, expiring: 0, expired: 0 };
  for (const item of items) {
    const status = pantryStatus(item, today);
    if (status === 'low') summary.low += 1;
    else if (status === 'out') summary.out += 1;
    else if (status === 'expiring') summary.expiring += 1;
    else if (status === 'expired') summary.expired += 1;
  }
  return summary;
}

/* ------------------------------------------------------------------ */
/* Перенос на список покупок                                           */
/* ------------------------------------------------------------------ */

function missingQty(item: PantryItem, status: PantryStatus): number {
  const threshold = effectiveThreshold(item);
  let needed: number;
  if (status === 'out') needed = threshold;
  else if (status === 'low') needed = threshold - item.qty;
  else needed = item.qty > 0 ? item.qty : threshold;
  if (!Number.isFinite(needed) || needed <= 0) needed = 1;
  return round2(needed);
}

/**
 * Позиции для списка покупок по складским остаткам: только `low`, `out` и
 * `expired`. Количество — недостающее до порога (для `expired` — прежний
 * остаток), минимум 1; заметка «склад: …». Дубли по имени+единице
 * схлопываются (остаётся первая позиция).
 */
export function pantryToShoppingItems(
  items: readonly PantryItem[] | null | undefined,
  today: string = localIsoDate(),
): ParsedShoppingItem[] {
  const out: ParsedShoppingItem[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanText(item.name, PANTRY_NAME_MAX);
    if (!name) continue;
    const status = pantryStatus(item, today);
    if (status !== 'low' && status !== 'out' && status !== 'expired') continue;
    const unit = normalizeShoppingUnit(item.unit, 'шт');
    const key = `${normalizeShoppingKey(name)}|${unit}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const note =
      status === 'expired' ? 'склад: истёк срок' : status === 'out' ? 'склад: закончилось' : 'склад: заканчивается';
    out.push({
      name,
      qty: missingQty({ ...item, name, unit }, status),
      unit,
      category: autoCategorizeShoppingItem(name),
      note,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Быстрый ввод срока годности                                         */
/* ------------------------------------------------------------------ */

/** Календарная дата из частей (местный календарь); несуществующая → null. */
function isoFromParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return localIsoDate(d);
}

/** Прибавить месяцы к ISO-дате с зажимом дня в конце месяца (31.01 + 1m → 28/29.02). */
function addMonthsIso(iso: string, months: number): string | null {
  const base = parseLocalIsoDate(iso);
  if (!base) return null;
  const totalMonths = base.getFullYear() * 12 + base.getMonth() + months;
  const year = Math.floor(totalMonths / 12);
  const monthIndex = totalMonths - year * 12;
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const day = Math.min(base.getDate(), lastDay);
  return isoFromParts(year, monthIndex + 1, day);
}

/** Ближайшая дата месяц-день: в текущем году, а если уже прошла — в следующем. */
function resolveNextOccurrence(baseIso: string, baseYear: number, month: number, day: number): string | null {
  const current = isoFromParts(baseYear, month, day);
  if (current && current >= baseIso) return current;
  return isoFromParts(baseYear + 1, month, day);
}

/**
 * Быстрый ввод срока годности в ISO-дату (YYYY-MM-DD), относительно `today`:
 *   • `+1m` / `+2w` / `+3d` / `+1y` — смещение (месяц/год с зажимом дня);
 *   • `MMDD` — день-месяц в текущем году; если дата уже прошла — следующий год;
 *   • `DD.MM` / `DD.MM.YYYY` — то же правило для текущего года;
 *   • `YYYY-MM-DD` — как есть (только настоящая календарная дата).
 * Невалидный ввод → null.
 */
export function parseQuickExpiry(input: string, today: string = localIsoDate()): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  const baseIso = isIsoDate(today) ? today : localIsoDate();
  const baseDate = parseLocalIsoDate(baseIso);
  if (!baseDate) return null;

  const plus = /^\+\s*(\d{1,3})\s*([dwmy])$/.exec(raw);
  if (plus) {
    const amount = Number(plus[1]);
    const unit = plus[2];
    if (!Number.isInteger(amount) || amount < 1 || amount > 999) return null;
    if (unit === 'd') return shiftIsoDate(baseIso, amount);
    if (unit === 'w') return shiftIsoDate(baseIso, amount * 7);
    if (unit === 'm') return addMonthsIso(baseIso, amount);
    return addMonthsIso(baseIso, amount * 12);
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return isIsoDate(raw) ? raw : null;

  const dotted = /^(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?$/.exec(raw);
  if (dotted) {
    const day = Number(dotted[1]);
    const month = Number(dotted[2]);
    if (dotted[3]) {
      const candidate = isoFromParts(Number(dotted[3]), month, day);
      return candidate;
    }
    return resolveNextOccurrence(baseIso, baseDate.getFullYear(), month, day);
  }

  const compact = /^(\d{2})(\d{2})$/.exec(raw);
  if (compact) {
    const month = Number(compact[1]);
    const day = Number(compact[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return resolveNextOccurrence(baseIso, baseDate.getFullYear(), month, day);
  }

  return null;
}
