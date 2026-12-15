/**
 * combat-inventory.ts — G8: инвентарь зала для единоборств.
 *
 * Зачем: снап веса по классу снаряда (`snapCombatWeightToEquipment`) знает только
 * «штанга = шаг 2.5», «гантели = шаг 2», «гиря = 8/16/24/32». В реальном зале
 * гриф 15 кг, неполный набор блинов, стойка гантелей с шагом 2.5 кг и гири
 * 10/14/18/22 — прежний снап давал недостижимые веса. Здесь хранится ЧЕСТНЫЙ
 * инвентарь конкретного пространства (localStorage уже пространственно-скоуплен
 * швом `data-space`) и превращается в параметры округления.
 *
 * ЧТО ЭТО НЕ ТАКОЕ:
 *  • не медицинская норма и не рекомендация нагрузки — только «какие веса
 *    физически есть в зале»;
 *  • значений по умолчанию нет: пустой инвентарь — `null`, снап остаётся
 *    легаси-байт-в-байт. Гриф 20/блины «стандарт» НЕ подставляются: чужой
 *    инвентарь хуже отсутствующего;
 *  • количество пар блинов хранится (UI/будущее), но канон
 *    `roundToAvailablePlates` моделирует НАБОР размеров (дедуп): одной пары
 *    каждого размера в нём достаточно. Это ограничение существующего движка,
 *    а не выдуманная достижимость;
 *  • резинки (`bands`) — справочник: вес упражнений на резинках в кг не
 *    округляется (натяжение не суммируется как блины).
 */

import { snapCombatWeightToEquipment } from './combat-workmax';

/** Ключ localStorage. Пространственная изоляция — автоматически (шов data-space). */
export const COMBAT_INVENTORY_KEY = 'he_combat_inventory_v1';

export interface CombatInventory {
  /** Вес грифа, кг (пусто — без грифа блины не применяются, шаг 2.5). */
  barWeight?: number;
  /** Блины: вес (кг) → число ПАР. Формат в UI: «25:1,20:1,15:1». */
  platePairs?: Record<string, number>;
  /** Доступные веса гантелей (кг), не «шаг инкремента»: снап — ближайший из списка. */
  dbSteps?: number[];
  /** Доступные гири (кг). Пусто — прежний канон 8/16/24/32. */
  kbWeights?: number[];
  /** Резинки (уровни/кг-эквивалент) — справка, на снап не влияет. */
  bands?: number[];
}

export type CombatInventoryStorage = {
  getItem: (k: string) => string | null;
  setItem?: (k: string, v: string) => void;
  removeItem?: (k: string) => void;
};

/**
 * Продуктовые потолки «разумного инвентаря». Это не нормативы, а защита от
 * мусора/опечатки (999 кг грифа, 10 000 пар блинов): значения выше клампятся,
 * отрицательные/ноль — отбрасываются.
 */
const MAX_BAR_WEIGHT = 50;
const MAX_PLATE_WEIGHT = 50;
const MAX_PLATE_PAIRS = 20;
const MAX_DB_WEIGHT = 200;
const MAX_KB_WEIGHT = 100;
const MAX_BAND = 200;
/** Больше позиций в одном списке не бывает; защита от раздутого JSON. */
const MAX_ITEMS = 64;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Число из числа или строки («2,5» → 2.5); мусор → null. */
function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Положительный вес ≤ max с округлением до 0.1; нет/ноль/минус → undefined. */
function cleanWeight(v: unknown, max: number): number | undefined {
  const n = toNumber(v);
  if (n == null || !(n > 0)) return undefined;
  return round1(Math.min(n, max));
}

function cleanPlatePairs(v: unknown): Record<string, number> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, number> = {};
  for (const [rawKey, rawCount] of Object.entries(v as Record<string, unknown>)) {
    const plate = toNumber(rawKey);
    const count = toNumber(rawCount);
    if (plate == null || count == null) continue;
    // Вес блина вне диапазона — не клампим (иначе 999 стал бы «блином 50» и
    // соврал бы о наборе); просто не учитываем такую позицию.
    if (!(plate > 0) || plate > MAX_PLATE_WEIGHT) continue;
    const pairs = Math.floor(count);
    if (!(pairs >= 1)) continue;
    out[String(round2(plate))] = Math.min(MAX_PLATE_PAIRS, pairs);
  }
  return Object.keys(out).length ? out : undefined;
}

function cleanWeightList(v: unknown, max: number): number[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: number[] = [];
  for (const item of v) {
    const w = cleanWeight(item, max);
    if (w == null) continue;
    out.push(w);
    if (out.length >= MAX_ITEMS) break;
  }
  if (out.length === 0) return undefined;
  return Array.from(new Set(out)).sort((a, b) => a - b);
}

/**
 * Терпимая нормализация: не объект/мусор → null; каждое поле чистится
 * независимо; пустой результат → null. Уже нормализованный инвентарь
 * нормализуется идемпотентно.
 */
export function normalizeCombatInventory(value: unknown): CombatInventory | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const src = value as Record<string, unknown>;
  const inv: CombatInventory = {};
  const barWeight = cleanWeight(src.barWeight, MAX_BAR_WEIGHT);
  if (barWeight != null) inv.barWeight = barWeight;
  const platePairs = cleanPlatePairs(src.platePairs);
  if (platePairs) inv.platePairs = platePairs;
  const dbSteps = cleanWeightList(src.dbSteps, MAX_DB_WEIGHT);
  if (dbSteps) inv.dbSteps = dbSteps;
  const kbWeights = cleanWeightList(src.kbWeights, MAX_KB_WEIGHT);
  if (kbWeights) inv.kbWeights = kbWeights;
  const bands = cleanWeightList(src.bands, MAX_BAND);
  if (bands) inv.bands = bands;
  return Object.keys(inv).length ? inv : null;
}

/** JSON-строка/объект → инвентарь; битый JSON и прочий мусор → null. */
export function parseCombatInventory(raw: unknown): CombatInventory | null {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    try {
      return normalizeCombatInventory(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  return normalizeCombatInventory(raw);
}

function defaultStorage(): CombatInventoryStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Прочитать инвентарь из localStorage (ключ пространственно-скоуплен). */
export function loadCombatInventory(storage: CombatInventoryStorage | null = defaultStorage()): CombatInventory | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(COMBAT_INVENTORY_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  return parseCombatInventory(raw);
}

/**
 * Сохранить инвентарь. Пустой/мусорный инвентарь = очистка (не пишем «{}»).
 * Возвращает сохранённое нормализованное значение или null (не сохранено).
 */
export function saveCombatInventory(
  inventory: CombatInventory | null | undefined,
  storage: CombatInventoryStorage | null = defaultStorage(),
): CombatInventory | null {
  const inv = normalizeCombatInventory(inventory);
  if (!storage) return null;
  if (!inv) {
    clearCombatInventory(storage);
    return null;
  }
  if (typeof storage.setItem !== 'function') return null;
  try {
    storage.setItem(COMBAT_INVENTORY_KEY, JSON.stringify(inv));
  } catch {
    return null;
  }
  return inv;
}

/** Сбросить инвентарь — снап возвращается к легаси-правилам. */
export function clearCombatInventory(storage: CombatInventoryStorage | null = defaultStorage()): void {
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(COMBAT_INVENTORY_KEY);
  } catch {
    /* ignore */
  }
}

/* ── текстовые парсеры для UI (те же, что видит спортсмен) ── */

/**
 * «25:1, 20:1, 15:1» → { '25': 1, '20': 1, '15': 1 }.
 * Принимает разделители `:`/`x`/`х`/`*`; битые токены пропускаются.
 */
export function parseCombatPlatePairsText(text: string | null | undefined): Record<string, number> | null {
  const s = String(text ?? '').trim();
  if (!s) return null;
  const out: Record<string, number> = {};
  for (const token of s.split(/[\s,;]+/)) {
    const m = /^(\d+(?:[.,]\d+)?)\s*(?::|x|х|\*)\s*(\d+)$/i.exec(token);
    if (!m) continue;
    const weight = toNumber(m[1]);
    const pairs = Number(m[2]);
    if (weight == null || !(weight > 0) || !(pairs >= 1)) continue;
    if (weight > MAX_PLATE_WEIGHT) continue;
    out[String(round2(weight))] = Math.min(MAX_PLATE_PAIRS, Math.floor(pairs));
  }
  return Object.keys(out).length ? out : null;
}

/** «8, 16, 24, 32» → [8, 16, 24, 32]; дробные — через точку. */
export function parseCombatWeightListText(text: string | null | undefined): number[] | null {
  const s = String(text ?? '').trim();
  if (!s) return null;
  const out: number[] = [];
  for (const token of s.split(/[\s,;]+/)) {
    const n = toNumber(token);
    if (n == null || !(n > 0)) continue;
    out.push(n);
  }
  return out.length ? out : null;
}

/** Обратно в текст для полей ввода: «25:1, 20:1, 15:1» (по убыванию веса). */
export function formatCombatPlatePairs(pairs?: Record<string, number> | null): string {
  if (!pairs) return '';
  return Object.entries(pairs)
    .map(([w, c]) => [toNumber(w), Math.floor(toNumber(c) ?? 0)] as const)
    .filter(([w, c]) => w != null && w > 0 && c >= 1)
    .sort((a, b) => (b[0] as number) - (a[0] as number))
    .map(([w, c]) => `${w}:${c}`)
    .join(', ');
}

/** Обратно в текст для полей ввода: «8, 16, 24, 32». */
export function formatCombatWeightList(list?: number[] | null): string {
  if (!list || !list.length) return '';
  return [...list].sort((a, b) => a - b).join(', ');
}

/**
 * Пары блинов → список блинов на ОДНУ сторону для `roundToAvailablePlates`.
 * Количество пар разворачивается повторами; канон пластин дедуплицирует набор
 * (см. шапку модуля) — поэтому повторы не создают выдуманной достижимости.
 */
export function platePairsToPlateWeights(pairs?: Record<string, number> | null): number[] {
  if (!pairs) return [];
  const out: number[] = [];
  for (const [rawWeight, rawCount] of Object.entries(pairs)) {
    const weight = toNumber(rawWeight);
    const count = Math.floor(toNumber(rawCount) ?? 0);
    if (weight == null || !(weight > 0) || count < 1) continue;
    for (let i = 0; i < count; i++) out.push(weight);
  }
  return out;
}

/** Есть ли в инвентаре данные, задающие шаг веса (резинки сами по себе — нет). */
export function hasCombatWeightData(inv: CombatInventory | null): boolean {
  return !!inv && (inv.barWeight != null || !!inv.platePairs || !!inv.dbSteps?.length || !!inv.kbWeights?.length);
}

/* ── финальный проход по готовому плану ── */

/** Минимальная форма сета плана: снапу нужен только вес. */
export interface CombatPlanSnapSet {
  weight?: number;
}

/** Минимальная форма упражнения плана (совместима с `CombatExercise`). */
export interface CombatPlanSnapExercise {
  id: string;
  weight?: number;
  workSets?: CombatPlanSnapSet[];
  warmupSets?: CombatPlanSnapSet[];
}

export interface CombatPlanSnapSession {
  exercises?: CombatPlanSnapExercise[];
}

export interface CombatPlanSnapWeek {
  sessions?: CombatPlanSnapSession[];
}

/** Минимальная форма плана (совместима с `CombatPlan`): недели + снимок входа. */
export interface CombatPlanSnapLike {
  weeksData?: CombatPlanSnapWeek[];
  inputSnapshot?: { equipment?: string[] | null } | null;
}

/**
 * G8-review P2: финальный проход по готовому плану — все веса (упражнение,
 * рабочие сеты, разминочная лестница) приводятся к шагу инвентаря.
 *
 * Зачем отдельный проход: после сборки вес правят ещё несколько мест —
 * бэкофф-сеты `weight × 0.9`, DUP heavy_light, scaleLoad готовности, ручные
 * правки карточки. Они дают веса вне сетки инвентаря (72 кг при грифе 20 и
 * блинах 25/20/15, 22.5 кг при стойке 20/22/24). Проход идемпотентен: уже
 * снапнутый вес не меняется.
 *
 *  • инвентарь не задан (null/undefined/пустой/только резинки) — план НЕ
 *    трогаем: старые планы остаются байт-в-байт;
 *  • вес ≤ 0 (свой вес/холды) и отсутствующий вес не трогаем и не добавляем;
 *  • оборудование берётся из `inputSnapshot.equipment` — тот же вход, что у
 *    билдера; `snapCombatWeightToEquipment` сам решает по классу снаряда;
 *  • мутирует план на месте и возвращает его же (финализатору не нужен новый id).
 */
export function snapCombatPlanWeights<T extends CombatPlanSnapLike>(plan: T, inventory?: CombatInventory | null): T {
  const inv = normalizeCombatInventory(inventory);
  if (!plan || !hasCombatWeightData(inv) || !Array.isArray(plan.weeksData)) return plan;
  const equipment = plan.inputSnapshot?.equipment;
  const snap = (id: string, weight: number) => snapCombatWeightToEquipment(id, weight, equipment, inv);
  const snapSet = (id: string, set: CombatPlanSnapSet | null | undefined): void => {
    if (!set) return;
    const w = set.weight;
    if (typeof w === 'number' && Number.isFinite(w) && w > 0) set.weight = snap(id, w);
  };
  for (const week of plan.weeksData) {
    if (!week) continue;
    const sessions = Array.isArray(week.sessions) ? week.sessions : [];
    for (const session of sessions) {
      if (!session) continue;
      const exercises = Array.isArray(session.exercises) ? session.exercises : [];
      for (const ex of exercises) {
        if (!ex) continue;
        const w = ex.weight;
        if (typeof w === 'number' && Number.isFinite(w) && w > 0) ex.weight = snap(ex.id, w);
        for (const set of Array.isArray(ex.workSets) ? ex.workSets : []) snapSet(ex.id, set);
        for (const set of Array.isArray(ex.warmupSets) ? ex.warmupSets : []) snapSet(ex.id, set);
      }
    }
  }
  return plan;
}
