/**
 * supp-stack-view.ts — S2 «Мой стек» студии «Здоровье» (R-SUPPS, волна 23 / HS-2).
 *
 * Пользовательский трекер БАД: состав стека (`he_health_stack_v1`), отметки приёма
 * (`he_health_stack_log_v1`), расписание по слотам, приверженность за 7 дней,
 * статус запаса и ориентировочная месячная стоимость. Модуль не назначает дозы:
 * название/доза/остаток вводятся человеком, медицинские ориентиры живут в движках
 * поддержки. Чистый модуль без React; localStorage — только через try/catch и валидацию.
 */
import { isIsoDate, localIsoDate, shiftIsoDate } from '../../core/local-date';

export const HEALTH_STACK_KEY = 'he_health_stack_v1';
export const HEALTH_STACK_LOG_KEY = 'he_health_stack_log_v1';

export const STACK_TIMINGS = ['morning', 'day', 'evening', 'night', 'fasted', 'pre_workout', 'post_workout'] as const;
export type StackTimingSlot = (typeof STACK_TIMINGS)[number];

export const STACK_SLOT_LABELS: Record<StackTimingSlot, string> = {
  morning: 'Утро',
  day: 'День',
  evening: 'Вечер',
  night: 'Ночь',
  fasted: 'Натощак',
  pre_workout: 'До тренировки',
  post_workout: 'После тренировки',
};

const TIMING_SET: ReadonlySet<string> = new Set<string>(STACK_TIMINGS);

export interface HealthStackItem {
  id: string;
  substanceId: string;
  name: string;
  doseText: string;
  form?: string;
  timing: StackTimingSlot[];
  withFood?: boolean;
  daysLeft?: number | null;
  dosesPerDay?: number;
  dosesLeft?: number | null;
  pricePerPack?: number | null;
  pillsPerPack?: number | null;
  startedAt?: string;
  note?: string;
}

export interface HealthStack {
  items: HealthStackItem[];
}

/** Вход добавления позиции: id и часть полей могут отсутствовать. */
export interface NewStackItemInput {
  id?: string;
  substanceId?: string;
  name: string;
  doseText?: string;
  form?: string;
  timing?: StackTimingSlot[];
  withFood?: boolean;
  daysLeft?: number | null;
  dosesPerDay?: number;
  dosesLeft?: number | null;
  pricePerPack?: number | null;
  pillsPerPack?: number | null;
  startedAt?: string;
  note?: string;
}

/** Отметки приёма: дата YYYY-MM-DD → id позиции → принято. */
export type HealthStackLog = Record<string, Record<string, boolean>>;

export interface StackScheduleItem {
  id: string;
  substanceId: string;
  name: string;
  doseText: string;
  form?: string;
  withFood?: boolean;
}

export interface StackScheduleSlot {
  id: StackTimingSlot;
  label: string;
  items: StackScheduleItem[];
}

export type StackSupplyState = 'ok' | 'ending' | 'overdue' | 'unknown';

export const STACK_SUPPLY_LABELS: Record<StackSupplyState, string> = {
  ok: 'в запасе',
  ending: 'заканчивается',
  overdue: 'просрочено',
  unknown: 'нет данных',
};

export interface StackSupplyRow {
  id: string;
  name: string;
  daysLeft: number | null;
  status: StackSupplyState;
}

export interface StackAdherenceItemRow {
  id: string;
  name: string;
  takenDays: number;
  expectedDays: number;
  pct: number | null;
}

export interface StackAdherence {
  /** Окно наблюдения: 7 календарных дней включительно. */
  windowStart: string;
  windowEnd: string;
  days: number;
  expected: number;
  taken: number;
  pct: number | null;
  perItem: StackAdherenceItemRow[];
}

const ADHERENCE_WINDOW_DAYS = 7;
const ENDING_THRESHOLD_DAYS = 7;

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function toNumber(raw: unknown): number | null {
  if (isFiniteNumber(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function sanitizeTiming(raw: unknown): StackTimingSlot[] {
  if (!Array.isArray(raw)) return [];
  const out: StackTimingSlot[] = [];
  for (const t of raw) {
    if (typeof t !== 'string') continue;
    const key = t.trim().toLowerCase();
    if (!TIMING_SET.has(key)) continue;
    if (out.includes(key as StackTimingSlot)) continue;
    out.push(key as StackTimingSlot);
  }
  return out;
}

function sanitizeItem(raw: unknown): HealthStackItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!id || !name) return null;

  const substanceSource = typeof r.substanceId === 'string' ? r.substanceId.trim() : '';
  const substanceId = substanceSource || id;
  const doseText = typeof r.doseText === 'string' ? r.doseText.trim() : '';
  const timingRaw = sanitizeTiming(r.timing);
  const timing = timingRaw.length > 0 ? timingRaw : (['day'] as StackTimingSlot[]);

  const daysLeftRaw = toNumber(r.daysLeft);
  const daysLeft = daysLeftRaw == null ? null : Math.trunc(daysLeftRaw);
  const dosesPerDayRaw = toNumber(r.dosesPerDay);
  const dosesPerDay = dosesPerDayRaw != null && dosesPerDayRaw > 0 ? dosesPerDayRaw : 1;
  const dosesLeftRaw = toNumber(r.dosesLeft);
  const dosesLeft = dosesLeftRaw != null && dosesLeftRaw >= 0 ? Math.trunc(dosesLeftRaw) : null;
  const priceRaw = toNumber(r.pricePerPack);
  const pricePerPack = priceRaw != null && priceRaw >= 0 ? priceRaw : null;
  const pillsRaw = toNumber(r.pillsPerPack);
  const pillsPerPack = pillsRaw != null && pillsRaw > 0 ? Math.trunc(pillsRaw) : null;

  const startedAtRaw = typeof r.startedAt === 'string' ? r.startedAt.trim() : '';
  const startedAt = startedAtRaw && isIsoDate(startedAtRaw) ? startedAtRaw : undefined;
  const formRaw = typeof r.form === 'string' ? r.form.trim() : '';
  const noteRaw = typeof r.note === 'string' ? r.note.trim() : '';

  const item: HealthStackItem = {
    id,
    substanceId,
    name,
    doseText,
    timing,
    dosesPerDay,
    daysLeft,
    dosesLeft,
    pricePerPack,
    pillsPerPack,
  };
  if (formRaw) item.form = formRaw;
  if (r.withFood === true) item.withFood = true;
  if (startedAt) item.startedAt = startedAt;
  if (noteRaw) item.note = noteRaw;
  return item;
}

function sanitizeStack(raw: unknown): HealthStack {
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
      ? ((raw as { items: unknown[] }).items as unknown[])
      : [];
  const seen = new Set<string>();
  const items: HealthStackItem[] = [];
  for (const entry of list) {
    const item = sanitizeItem(entry);
    if (!item) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return { items };
}

function storageAvailable(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function readHealthStack(): HealthStack {
  try {
    if (!storageAvailable()) return { items: [] };
    const raw = localStorage.getItem(HEALTH_STACK_KEY);
    if (!raw) return { items: [] };
    return sanitizeStack(JSON.parse(raw));
  } catch {
    return { items: [] };
  }
}

/** Сохраняет валидированный стек. `false` — запись не удалась (квота/приватный режим). */
export function saveHealthStack(stack: HealthStack): boolean {
  const clean = sanitizeStack(stack);
  try {
    if (!storageAvailable()) return false;
    localStorage.setItem(HEALTH_STACK_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

let idCounter = 0;

function makeStackItemId(items: HealthStackItem[]): string {
  const existing = new Set(items.map((i) => i.id));
  let id = '';
  do {
    idCounter += 1;
    id = `stack-${Date.now().toString(36)}-${idCounter.toString(36)}`;
  } while (existing.has(id));
  return id;
}

export function addStackItem(input: NewStackItemInput): HealthStack {
  if (!input || typeof input !== 'object') return readHealthStack();
  const current = readHealthStack();
  const rawId = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : makeStackItemId(current.items);
  const raw: Record<string, unknown> = {
    ...input,
    id: rawId,
    substanceId:
      typeof input.substanceId === 'string' && input.substanceId.trim()
        ? input.substanceId.trim()
        : typeof input.name === 'string' && input.name.trim()
          ? input.name.trim().toLowerCase().replace(/\s+/g, '_')
          : '',
  };
  const item = sanitizeItem(raw);
  if (!item) return current;
  const next: HealthStack = { items: [...current.items.filter((i) => i.id !== item.id), item] };
  return saveHealthStack(next) ? next : current;
}

export function updateStackItem(id: string, patch: Partial<Omit<NewStackItemInput, 'id'>>): HealthStack {
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key) return readHealthStack();
  const current = readHealthStack();
  const index = current.items.findIndex((i) => i.id === key);
  if (index < 0) return current;
  const merged = sanitizeItem({ ...current.items[index], ...(patch || {}), id: key });
  if (!merged) return current;
  const items = current.items.slice();
  items[index] = merged;
  const next: HealthStack = { items };
  return saveHealthStack(next) ? next : current;
}

export function removeStackItem(id: string): HealthStack {
  const key = typeof id === 'string' ? id.trim() : '';
  const current = readHealthStack();
  if (!key) return current;
  const items = current.items.filter((i) => i.id !== key);
  if (items.length === current.items.length) return current;
  const next: HealthStack = { items };
  return saveHealthStack(next) ? next : current;
}

/** Расписание по слотам: утро → день → вечер → ночь → натощак → до/после тренировки. */
export function scheduleStackView(items: HealthStackItem[]): StackScheduleSlot[] {
  const list = Array.isArray(items) ? items : [];
  const slots: StackScheduleSlot[] = STACK_TIMINGS.map((id) => ({
    id,
    label: STACK_SLOT_LABELS[id],
    items: [],
  }));
  const bySlot = new Map<StackTimingSlot, StackScheduleSlot>(slots.map((s) => [s.id, s]));
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const itemTiming =
      Array.isArray(item.timing) && item.timing.length > 0 ? item.timing : (['day'] as StackTimingSlot[]);
    const entry: StackScheduleItem = {
      id: item.id,
      substanceId: item.substanceId || item.id,
      name: item.name,
      doseText: item.doseText || '',
    };
    if (item.form) entry.form = item.form;
    if (item.withFood === true) entry.withFood = true;
    for (const t of itemTiming) {
      const slot = bySlot.get(t);
      if (slot) slot.items.push({ ...entry });
    }
  }
  return slots;
}

function sanitizeLog(raw: unknown): HealthStackLog {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: HealthStackLog = {};
  for (const [date, dayRaw] of Object.entries(raw as Record<string, unknown>)) {
    if (!isIsoDate(date)) continue;
    if (!dayRaw || typeof dayRaw !== 'object' || Array.isArray(dayRaw)) continue;
    const marks: Record<string, boolean> = {};
    for (const [itemId, value] of Object.entries(dayRaw as Record<string, unknown>)) {
      if (!itemId || value !== true) continue;
      marks[itemId] = true;
    }
    if (Object.keys(marks).length > 0) out[date] = marks;
  }
  return out;
}

export function readStackLog(): HealthStackLog {
  try {
    if (!storageAvailable()) return {};
    const raw = localStorage.getItem(HEALTH_STACK_LOG_KEY);
    if (!raw) return {};
    return sanitizeLog(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveStackLog(log: HealthStackLog): boolean {
  const clean = sanitizeLog(log);
  try {
    if (!storageAvailable()) return false;
    localStorage.setItem(HEALTH_STACK_LOG_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function takeStackItem(id: string, date: string = localIsoDate()): HealthStackLog {
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key || !isIsoDate(date)) return readStackLog();
  const current = readStackLog();
  const next: HealthStackLog = {
    ...current,
    [date]: { ...(current[date] || {}), [key]: true },
  };
  return saveStackLog(next) ? next : current;
}

export function unmarkStackItem(id: string, date: string = localIsoDate()): HealthStackLog {
  const key = typeof id === 'string' ? id.trim() : '';
  if (!key || !isIsoDate(date)) return readStackLog();
  const current = readStackLog();
  const day = current[date];
  if (!day || day[key] !== true) return current;
  const nextDay: Record<string, boolean> = { ...day };
  delete nextDay[key];
  const next: HealthStackLog = { ...current };
  if (Object.keys(nextDay).length > 0) next[date] = nextDay;
  else delete next[date];
  return saveStackLog(next) ? next : current;
}

/**
 * Приверженность за последние 7 календарных дней (включительно).
 * Ожидаемые дни — все дни окна, начиная с `startedAt`, если дата старта задана.
 * `pct` = null, если ожидать нечего (нет позиций или все стартуют позже окна).
 */
export function stackAdherence(
  items: HealthStackItem[],
  logs: HealthStackLog | null | undefined,
  now: Date = new Date(),
): StackAdherence {
  const list = Array.isArray(items) ? items : [];
  const end = localIsoDate(now);
  const start = shiftIsoDate(end, -(ADHERENCE_WINDOW_DAYS - 1));
  const dates: string[] = [];
  for (let i = 0; i < ADHERENCE_WINDOW_DAYS; i += 1) dates.push(shiftIsoDate(start, i));
  const safeLogs: HealthStackLog = logs && typeof logs === 'object' ? logs : {};

  const perItem: StackAdherenceItemRow[] = [];
  let expectedTotal = 0;
  let takenTotal = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object' || !item.id) continue;
    const startAt = typeof item.startedAt === 'string' && isIsoDate(item.startedAt) ? item.startedAt : null;
    const expectedDates = startAt ? dates.filter((d) => d >= startAt) : dates;
    let takenDays = 0;
    for (const d of expectedDates) {
      if (safeLogs[d] && safeLogs[d][item.id] === true) takenDays += 1;
    }
    const expectedDays = expectedDates.length;
    expectedTotal += expectedDays;
    takenTotal += takenDays;
    perItem.push({
      id: item.id,
      name: item.name,
      takenDays,
      expectedDays,
      pct: expectedDays > 0 ? Math.round((takenDays / expectedDays) * 100) : null,
    });
  }

  return {
    windowStart: start,
    windowEnd: end,
    days: ADHERENCE_WINDOW_DAYS,
    expected: expectedTotal,
    taken: takenTotal,
    pct: expectedTotal > 0 ? Math.round((takenTotal / expectedTotal) * 100) : null,
    perItem,
  };
}

function deriveDaysLeft(item: HealthStackItem): number | null {
  if (item.daysLeft != null && isFiniteNumber(item.daysLeft)) return Math.trunc(item.daysLeft);
  if (item.dosesLeft != null && isFiniteNumber(item.dosesLeft)) {
    const perDay =
      item.dosesPerDay != null && isFiniteNumber(item.dosesPerDay) && item.dosesPerDay > 0 ? item.dosesPerDay : 1;
    return Math.floor(Math.max(0, item.dosesLeft) / perDay);
  }
  return null;
}

/**
 * Статус запаса по позициям: `ending` при ≤ 7 днях, `overdue` при 0/отрицательном
 * остатке, `unknown` без данных. `now` зарезервирован под единый контракт с
 * `stackAdherence`; сам расчёт идёт от явного остатка (daysLeft / dosesLeft÷dosesPerDay).
 */
export function stackSupplyStatus(items: HealthStackItem[], _now: Date = new Date()): StackSupplyRow[] {
  const list = Array.isArray(items) ? items : [];
  const rows: StackSupplyRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || !item.id) continue;
    const daysLeft = deriveDaysLeft(item);
    let status: StackSupplyState;
    if (daysLeft == null) status = 'unknown';
    else if (daysLeft <= 0) status = 'overdue';
    else if (daysLeft <= ENDING_THRESHOLD_DAYS) status = 'ending';
    else status = 'ok';
    rows.push({ id: item.id, name: item.name, daysLeft, status });
  }
  return rows;
}

/**
 * Ориентировочная стоимость в месяц (30 дней): цена упаковки ÷ таблеток в упаковке
 * × приёмов в день. Позиции без цены/таблеток не учитываются; если цен нет вовсе — null.
 */
export function stackMonthlyCost(items: HealthStackItem[]): number | null {
  const list = Array.isArray(items) ? items : [];
  let total = 0;
  let counted = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const price = item.pricePerPack;
    const pills = item.pillsPerPack;
    if (!isFiniteNumber(price) || price <= 0) continue;
    if (!isFiniteNumber(pills) || pills <= 0) continue;
    const perDay = isFiniteNumber(item.dosesPerDay) && item.dosesPerDay > 0 ? item.dosesPerDay : 1;
    total += (price / pills) * perDay * 30;
    counted += 1;
  }
  if (counted === 0) return null;
  return Math.round(total);
}
