/**
 * temporary-constraints.engine.ts — D-27 (волна 31): временные ограничения
 * тренировочного режима (отпуск / болезнь / поездка / разгрузка) и пересчёт
 * тренировочных рекомендаций на период ограничения.
 *
 * Хранение: `he_temp_constraints_v1` (localStorage), не больше 10 записей.
 * Чтение безопасное: битые/чужие записи отбрасываются, даты проверяются через
 * `core/local-date` (`isIsoDate` + `parseLocalIsoDate`), `endDate >= startDate`,
 * даты при добавлении/изменении — в пределах ±365 дней от сегодняшней.
 *
 * Приоритет активного ограничения на дату (если их несколько):
 *   illness > vacation > travel > deload;
 * внутри одного вида — более поздно созданное (`createdAt` по убыванию,
 * затем `startDate` по убыванию, затем `id` по убыванию).
 * Границы `startDate` и `endDate` включительные.
 *
 * ВАЖНО: это организационные/тренировочные правила приложения, НЕ медицинские
 * рекомендации, не диагноз и не дозировки. При болезни решение об отдыхе и
 * обращении к врачу принимает человек; приложение лишь снижает тренировочную
 * нагрузку на период временного ограничения.
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../core/local-date';
import type { WeeklyReviewResult } from './weekly-review.engine';

export const TEMP_CONSTRAINTS_KEY = 'he_temp_constraints_v1';
export const TEMP_CONSTRAINTS_MAX = 10;
export const TEMP_CONSTRAINTS_MAX_NOTE_LEN = 200;
export const TEMP_CONSTRAINTS_WINDOW_DAYS = 365;
export const TEMP_CONSTRAINTS_CHANGED_EVENT = 'he:temp-constraints-changed';

export type TemporaryConstraintKind = 'vacation' | 'illness' | 'travel' | 'deload';

export const TEMPORARY_CONSTRAINT_KINDS: readonly TemporaryConstraintKind[] = [
  'vacation',
  'illness',
  'travel',
  'deload',
];

const KIND_LABELS: Record<TemporaryConstraintKind, string> = {
  vacation: 'Отпуск',
  illness: 'Болезнь',
  travel: 'Поездка',
  deload: 'Разгрузка',
};

const KIND_PRIORITY: Record<TemporaryConstraintKind, number> = {
  illness: 0,
  vacation: 1,
  travel: 2,
  deload: 3,
};

export interface TemporaryConstraint {
  id: string;
  kind: TemporaryConstraintKind;
  /** Первый день ограничения (YYYY-MM-DD, включительно). */
  startDate: string;
  /** Последний день ограничения (YYYY-MM-DD, включительно). */
  endDate: string;
  note?: string;
  /** UTC-ISO события создания (не календарная дата). */
  createdAt: string;
}

export interface TemporaryConstraintAddInput {
  kind: TemporaryConstraintKind;
  startDate: string;
  endDate: string;
  note?: string;
}

export interface TemporaryConstraintPatch {
  kind?: TemporaryConstraintKind;
  startDate?: string;
  endDate?: string;
  note?: string;
}

export type TemporaryConstraintMutationResult =
  { ok: true; constraint: TemporaryConstraint; constraints: TemporaryConstraint[] } | { ok: false; error: string };

export type TemporaryConstraintRemoveResult =
  { ok: true; removed: TemporaryConstraint; constraints: TemporaryConstraint[] } | { ok: false; error: string };

export interface RecommendationInput {
  volumePct?: number;
  intensityPct?: number;
  note?: string;
  sessionsPerWeek?: number;
}

export interface AdjustedRecommendation {
  volumePct: number;
  intensityPct: number;
  sessionsPerWeek?: number;
  note: string;
}

export interface TemporaryConstraintSummary {
  kind: TemporaryConstraintKind;
  label: string;
  /** Последний день ограничения (YYYY-MM-DD, включительно). */
  untilDate: string;
  /** Сколько календарных дней осталось, включая сегодняшний (0 — уже прошло). */
  daysRemaining: number;
}

/**
 * Расширенный недельный разбор: исходные поля `WeeklyReviewResult` не меняются,
 * а скорректированные рекомендации вынесены в `adjustment`, потому что в
 * `WeeklyReviewResult` нет числовых полей объёма/интенсивности (только
 * flags/suggestions/summary).
 */
export interface ConstrainedWeeklyReview extends WeeklyReviewResult {
  temporaryConstraint: TemporaryConstraintSummary | null;
  adjustment: AdjustedRecommendation | null;
}

const MS_PER_DAY = 86_400_000;
const KIND_ERROR = 'Выберите вид ограничения: отпуск, болезнь, поездка или разгрузка.';
const DATE_START_ERROR = 'Укажите дату начала в формате YYYY-MM-DD.';
const DATE_END_ERROR = 'Укажите дату окончания в формате YYYY-MM-DD.';
const DATE_ORDER_ERROR = 'Дата окончания не может быть раньше даты начала.';
const DATE_RANGE_ERROR = `Даты должны быть в пределах ±${TEMP_CONSTRAINTS_WINDOW_DAYS} дней от сегодняшней.`;
const LIMIT_ERROR = `Достигнут лимит: не больше ${TEMP_CONSTRAINTS_MAX} временных ограничений. Снимите лишние, чтобы добавить новое.`;
const NOT_FOUND_ERROR = 'Ограничение не найдено.';

const NOTE_ILLNESS =
  'Временное ограничение: болезнь — снижение нагрузки; это не медицинская рекомендация. Тренировки — по самочувствию или отдых (0–1 сессия).';
const NOTE_VACATION =
  'Временное ограничение: отпуск — поддерживающий режим (объём 60%, интенсивность 100%), доступное оборудование; это не медицинская рекомендация.';
const NOTE_TRAVEL =
  'Временное ограничение: поездка — поддерживающий режим (объём 60%, интенсивность 100%), доступное оборудование; это не медицинская рекомендация.';
const NOTE_DELOAD = 'Временное ограничение: разгрузка — объём 60%, интенсивность 85%; это не медицинская рекомендация.';

let idSeq = 0;

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* квота/приватный режим — список остаётся доступным в пределах сессии */
  }
}

export function isTemporaryConstraintKind(value: unknown): value is TemporaryConstraintKind {
  return typeof value === 'string' && (TEMPORARY_CONSTRAINT_KINDS as readonly string[]).includes(value);
}

/** RU-подпись вида ограничения; неизвестный вид → пустая строка. */
export function constraintKindLabel(kind: TemporaryConstraintKind): string {
  if (!isTemporaryConstraintKind(kind)) return '';
  return KIND_LABELS[kind];
}

function isoDayNumber(iso: string): number | null {
  if (!isIsoDate(iso)) return null;
  const d = parseLocalIsoDate(iso);
  if (!d) return null;
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY);
}

function resolveToday(value: unknown): string {
  return typeof value === 'string' && isIsoDate(value) ? value : localIsoDate();
}

function validateDates(startDate: string, endDate: string, todayIso: string): string | null {
  if (!startDate || !parseLocalIsoDate(startDate) || !isIsoDate(startDate)) return DATE_START_ERROR;
  if (!endDate || !parseLocalIsoDate(endDate) || !isIsoDate(endDate)) return DATE_END_ERROR;
  if (endDate < startDate) return DATE_ORDER_ERROR;
  const todayNum = isoDayNumber(todayIso);
  const startNum = isoDayNumber(startDate);
  const endNum = isoDayNumber(endDate);
  if (todayNum === null || startNum === null || endNum === null) return DATE_RANGE_ERROR;
  if (
    Math.abs(startNum - todayNum) > TEMP_CONSTRAINTS_WINDOW_DAYS ||
    Math.abs(endNum - todayNum) > TEMP_CONSTRAINTS_WINDOW_DAYS
  ) {
    return DATE_RANGE_ERROR;
  }
  return null;
}

/** Безопасный разбор одной записи из хранилища (или переданного списка). */
function parseConstraint(raw: unknown): TemporaryConstraint | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!id) return null;
  const kind = r.kind;
  if (!isTemporaryConstraintKind(kind)) return null;
  const startDate = typeof r.startDate === 'string' ? r.startDate.trim() : '';
  const endDate = typeof r.endDate === 'string' ? r.endDate.trim() : '';
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) return null;
  const createdAt = typeof r.createdAt === 'string' ? r.createdAt.trim() : '';
  if (!createdAt) return null;
  const out: TemporaryConstraint = { id, kind, startDate, endDate, createdAt };
  if (typeof r.note === 'string') {
    const note = r.note.trim().slice(0, TEMP_CONSTRAINTS_MAX_NOTE_LEN);
    if (note) out.note = note;
  }
  return out;
}

function sanitizeList(parsed: unknown): TemporaryConstraint[] {
  if (!Array.isArray(parsed)) return [];
  const out: TemporaryConstraint[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    const constraint = parseConstraint(item);
    if (!constraint || seen.has(constraint.id)) continue;
    seen.add(constraint.id);
    out.push(constraint);
    if (out.length >= TEMP_CONSTRAINTS_MAX) break;
  }
  return out;
}

/** Все сохранённые ограничения (отфильтрованные и обрезанные до лимита 10). */
export function listTemporaryConstraints(): TemporaryConstraint[] {
  const raw = storageGet(TEMP_CONSTRAINTS_KEY);
  if (!raw) return [];
  try {
    return sanitizeList(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

function saveList(list: readonly TemporaryConstraint[]): void {
  storageSet(TEMP_CONSTRAINTS_KEY, JSON.stringify(list.slice(0, TEMP_CONSTRAINTS_MAX)));
}

function makeId(existing: readonly TemporaryConstraint[], nowMs: number): string {
  let candidate = '';
  do {
    idSeq = (idSeq + 1) % 1_000_000;
    candidate = `tc_${nowMs.toString(36)}_${idSeq.toString(36)}`;
  } while (existing.some((c) => c.id === candidate));
  return candidate;
}

/** Уведомить подписчиков (компоненты/вкладки) об изменении списка ограничений. */
export function notifyTemporaryConstraintsChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
      window.dispatchEvent(new Event(TEMP_CONSTRAINTS_CHANGED_EVENT));
    }
  } catch {
    /* среда без Event — подписчики не уведомляются */
  }
}

/**
 * Подписка на изменения ограничений: собственное событие окна и `storage`
 * (другая вкладка). Возвращает функцию отписки.
 */
export function subscribeTemporaryConstraints(listener: () => void): () => void {
  if (
    typeof window === 'undefined' ||
    typeof window.addEventListener !== 'function' ||
    typeof listener !== 'function'
  ) {
    return () => {};
  }
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === TEMP_CONSTRAINTS_KEY) listener();
  };
  window.addEventListener(TEMP_CONSTRAINTS_CHANGED_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(TEMP_CONSTRAINTS_CHANGED_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Добавить ограничение. Валидирует вид/даты/лимит; возвращает новый список. */
export function addTemporaryConstraint(
  input: TemporaryConstraintAddInput,
  opts?: { today?: string; now?: Date },
): TemporaryConstraintMutationResult {
  const raw: Record<string, unknown> =
    input && typeof input === 'object' ? (input as unknown as Record<string, unknown>) : {};
  const todayIso = resolveToday(opts?.today);
  const now = opts?.now instanceof Date && Number.isFinite(opts.now.getTime()) ? opts.now : new Date();

  const kind = raw.kind;
  if (!isTemporaryConstraintKind(kind)) return { ok: false, error: KIND_ERROR };
  const startDate = typeof raw.startDate === 'string' ? raw.startDate.trim() : '';
  const endDate = typeof raw.endDate === 'string' ? raw.endDate.trim() : '';
  const dateError = validateDates(startDate, endDate, todayIso);
  if (dateError) return { ok: false, error: dateError };

  const existing = listTemporaryConstraints();
  if (existing.length >= TEMP_CONSTRAINTS_MAX) return { ok: false, error: LIMIT_ERROR };

  const constraint: TemporaryConstraint = {
    id: makeId(existing, now.getTime()),
    kind,
    startDate,
    endDate,
    createdAt: now.toISOString(),
  };
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, TEMP_CONSTRAINTS_MAX_NOTE_LEN) : '';
  if (note) constraint.note = note;

  const next = [...existing, constraint];
  saveList(next);
  notifyTemporaryConstraintsChanged();
  return { ok: true, constraint, constraints: next };
}

/** Изменить ограничение по id (частичное обновление; пустая заметка очищает её). */
export function updateTemporaryConstraint(
  id: string,
  patch: TemporaryConstraintPatch,
  opts?: { today?: string },
): TemporaryConstraintMutationResult {
  const list = listTemporaryConstraints();
  const index = list.findIndex((c) => c.id === id);
  if (index < 0) return { ok: false, error: NOT_FOUND_ERROR };
  const current = list[index];
  const rawPatch: Record<string, unknown> =
    patch && typeof patch === 'object' ? (patch as unknown as Record<string, unknown>) : {};

  const kindRaw = rawPatch.kind === undefined ? current.kind : rawPatch.kind;
  if (!isTemporaryConstraintKind(kindRaw)) return { ok: false, error: KIND_ERROR };
  const startDate =
    rawPatch.startDate === undefined
      ? current.startDate
      : typeof rawPatch.startDate === 'string'
        ? rawPatch.startDate.trim()
        : '';
  const endDate =
    rawPatch.endDate === undefined
      ? current.endDate
      : typeof rawPatch.endDate === 'string'
        ? rawPatch.endDate.trim()
        : '';
  const dateError = validateDates(startDate, endDate, resolveToday(opts?.today));
  if (dateError) return { ok: false, error: dateError };

  const updated: TemporaryConstraint = {
    id: current.id,
    kind: kindRaw,
    startDate,
    endDate,
    createdAt: current.createdAt,
  };
  if (rawPatch.note !== undefined) {
    const note = typeof rawPatch.note === 'string' ? rawPatch.note.trim().slice(0, TEMP_CONSTRAINTS_MAX_NOTE_LEN) : '';
    if (note) updated.note = note;
  } else if (current.note) {
    updated.note = current.note;
  }

  const next = list.map((item, i) => (i === index ? updated : item));
  saveList(next);
  notifyTemporaryConstraintsChanged();
  return { ok: true, constraint: updated, constraints: next };
}

/** Снять (удалить) ограничение по id. */
export function removeTemporaryConstraint(id: string): TemporaryConstraintRemoveResult {
  const list = listTemporaryConstraints();
  const target = list.find((c) => c.id === id);
  if (!target) return { ok: false, error: NOT_FOUND_ERROR };
  const next = list.filter((c) => c.id !== id);
  saveList(next);
  notifyTemporaryConstraintsChanged();
  return { ok: true, removed: target, constraints: next };
}

/**
 * Активное ограничение на календарную дату (границы включительно).
 * Если заданы несколько — приоритет illness > vacation > travel > deload,
 * внутри вида — более поздно созданное. Без `list` читает хранилище.
 */
export function activeConstraintOn(dateIso: string, list?: readonly TemporaryConstraint[]): TemporaryConstraint | null {
  if (!isIsoDate(dateIso)) return null;
  const source = Array.isArray(list) ? list : listTemporaryConstraints();
  const active: TemporaryConstraint[] = [];
  for (const item of source) {
    const constraint = parseConstraint(item);
    if (!constraint) continue;
    if (constraint.startDate <= dateIso && dateIso <= constraint.endDate) active.push(constraint);
  }
  if (active.length === 0) return null;
  active.sort((a, b) => {
    const priority = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
    if (priority !== 0) return priority;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    if (a.startDate !== b.startDate) return a.startDate < b.startDate ? 1 : -1;
    if (a.id !== b.id) return a.id < b.id ? 1 : -1;
    return 0;
  });
  return active[0];
}

/** Активное ограничение на сегодня (по умолчанию — локальная сегодняшняя дата). */
export function temporaryConstraintForToday(
  list?: readonly TemporaryConstraint[],
  today?: string,
): TemporaryConstraint | null {
  return activeConstraintOn(resolveToday(today), list);
}

/**
 * Сколько календарных дней осталось до конца ограничения, включая сегодняшний:
 * endDate = сегодня → 1, endDate = завтра → 2, ограничение уже прошло → 0.
 * Невалидные даты → 0.
 */
export function daysRemaining(
  constraint: Pick<TemporaryConstraint, 'endDate'> | null | undefined,
  today: string = localIsoDate(),
): number {
  if (!constraint || typeof constraint.endDate !== 'string') return 0;
  const endNum = isoDayNumber(constraint.endDate);
  const todayNum = isoDayNumber(resolveToday(today));
  if (endNum === null || todayNum === null) return 0;
  const diff = endNum - todayNum;
  return diff < 0 ? 0 : diff + 1;
}

function clampPct(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function parseSessionsPerWeek(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(14, Math.round(value)));
}

function buildAdjusted(
  volumePct: number,
  intensityPct: number,
  note: string,
  sessionsPerWeek: number | undefined,
): AdjustedRecommendation {
  return sessionsPerWeek === undefined
    ? { volumePct, intensityPct, note }
    : { volumePct, intensityPct, sessionsPerWeek, note };
}

/**
 * Пересчёт тренировочной рекомендации под временное ограничение (чистая функция):
 *  - null / неизвестный вид → копия входа с нормализованными 0–100 (по умолчанию 100);
 *  - illness → объём 0%, интенсивность 0%, сессий/нед 0 (0–1 по самочувствию или отдых);
 *  - vacation / travel → объём 60%, интенсивность 100% (поддерживающий режим, доступное оборудование);
 *  - deload → объём 60%, интенсивность 85%.
 * Входной объект не мутируется. Это тренировочные правила приложения, не медицинская рекомендация.
 */
export function adjustRecommendationForConstraint(
  rec: RecommendationInput,
  constraint: TemporaryConstraint | null | undefined,
): AdjustedRecommendation {
  const source: RecommendationInput = rec && typeof rec === 'object' ? rec : {};
  const baseVolume = clampPct(source.volumePct, 100);
  const baseIntensity = clampPct(source.intensityPct, 100);
  const baseNote = typeof source.note === 'string' ? source.note : '';
  const baseSessions = parseSessionsPerWeek(source.sessionsPerWeek);

  if (!constraint || !isTemporaryConstraintKind(constraint.kind)) {
    return buildAdjusted(baseVolume, baseIntensity, baseNote, baseSessions);
  }

  switch (constraint.kind) {
    case 'illness':
      return buildAdjusted(0, 0, NOTE_ILLNESS, 0);
    case 'vacation':
      return buildAdjusted(60, 100, NOTE_VACATION, baseSessions);
    case 'travel':
      return buildAdjusted(60, 100, NOTE_TRAVEL, baseSessions);
    case 'deload':
      return buildAdjusted(60, 85, NOTE_DELOAD, baseSessions);
  }
}

/**
 * Обернуть недельный разбор с учётом активного ограничения.
 * Исходные `flags`/`suggestions`/`summary` не переписываются (в `WeeklyReviewResult`
 * нет числовых рекомендаций объёма/интенсивности): обёртка добавляет
 * `temporaryConstraint` (вид, подпись, дата конца, остаток дней) и `adjustment`
 * (скорректированные проценты + пояснение), которые UI показывает баннером.
 */
export function applyConstraintToWeeklyReview(
  review: WeeklyReviewResult,
  constraint: TemporaryConstraint | null | undefined,
  today?: string,
): ConstrainedWeeklyReview {
  if (!constraint || !isTemporaryConstraintKind(constraint.kind)) {
    return { ...review, temporaryConstraint: null, adjustment: null };
  }
  const todayIso = resolveToday(today);
  const adjustment = adjustRecommendationForConstraint({ volumePct: 100, intensityPct: 100 }, constraint);
  return {
    ...review,
    temporaryConstraint: {
      kind: constraint.kind,
      label: constraintKindLabel(constraint.kind),
      untilDate: constraint.endDate,
      daysRemaining: daysRemaining(constraint, todayIso),
    },
    adjustment,
  };
}

/** Синоним `applyConstraintToWeeklyReview` для явного именования в UI. */
export function decorateWeeklyReviewWithConstraint(
  review: WeeklyReviewResult,
  constraint: TemporaryConstraint | null | undefined,
  today?: string,
): ConstrainedWeeklyReview {
  return applyConstraintToWeeklyReview(review, constraint, today);
}
