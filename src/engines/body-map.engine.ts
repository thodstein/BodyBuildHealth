/**
 * body-map.engine.ts — чистая логика карты мышц и сводных периодов «Итогов».
 *
 * Два независимых блока:
 *  1) Адаптер канонических `MuscleKey` (workout-summary.engine) → 14 групп
 *     `js-rich-body-highlighter` + расчёт интенсивности 0..100 и строк легенды.
 *  2) Периоды (неделя пн–вс / месяц / год / всё), 7-дневная полоса, серия
 *     недель и KPI с честными дельтами (нет базы → null).
 *
 * Никакого React/DOM/localStorage. Даты — только локальный календарь
 * (`core/local-date.ts`), без `new Date('YYYY-MM-DD')` UTC-ловушек.
 */
import { isIsoDate, localIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../core/local-date';
import type { WorkoutLog } from '../core/types';
import {
  buildWorkoutSummary,
  filterWorkoutsByRange,
  monthRange,
  MUSCLE_COLORS,
  MUSCLE_LABELS,
  muscleLandmarksFor,
  summaryWeeksCount,
  VOLUME_STATUS_COLOR,
  VOLUME_STATUS_LABEL,
  type MuscleKey,
  type SummaryMuscle,
  type WorkoutSummary,
} from './workout-summary.engine';
import type { VolumeStatus } from './volume-landmarks.engine';

// ───────────────────────────────────────────────────────────────────────────
// 1. Маппинг MuscleKey → группы библиотеки
// ───────────────────────────────────────────────────────────────────────────

/** 14 групп масок `js-rich-body-highlighter`. */
export type BodyMapGroup =
  | 'chest'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'upper_back'
  | 'lats'
  | 'lower_back'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves';

export type BodyMapGender = 'male' | 'female';
export type BodyMapView = 'front' | 'back';
export type BodyMapTheme = 'light' | 'dark';

export const BODY_MAP_GROUPS: readonly BodyMapGroup[] = [
  'chest',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'upper_back',
  'lats',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
];

/** Русские подписи групп библиотеки (для highlights-only легенды). */
export const BODY_MAP_LABELS: Record<BodyMapGroup, string> = {
  chest: 'Грудь',
  shoulders: 'Плечи',
  biceps: 'Бицепс',
  triceps: 'Трицепс',
  forearms: 'Предплечья',
  abs: 'Пресс',
  obliques: 'Косые',
  upper_back: 'Верх спины',
  lats: 'Широчайшие',
  lower_back: 'Поясница',
  glutes: 'Ягодицы',
  quads: 'Квадрицепсы',
  hamstrings: 'Бицепс бедра',
  calves: 'Икры',
};

/** Канонические мышцы в стабильном порядке (для детерминированного merge). */
export const BODY_MAP_MUSCLE_ORDER: readonly MuscleKey[] = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'forearms',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
  'traps',
  'arms',
  'legs',
  'fullbody',
  'other',
];

/** 14 канонических мышц, которые картируются на маски (без fullbody/other). */
export const BODY_MAP_CANONICAL_MUSCLES: readonly MuscleKey[] = BODY_MAP_MUSCLE_ORDER.slice(0, 14);

/**
 * Канонический MuscleKey → display-группы библиотеки.
 * Одна канон-группа раскладывается на несколько масок с ОДИНАКОВОЙ
 * интенсивностью (не делим и не умножаем подходы); конфликт масок
 * (back + traps → upper_back) решается по max.
 */
export const MUSCLE_TO_BODY_MAP_GROUPS: Record<MuscleKey, readonly BodyMapGroup[]> = {
  chest: ['chest'],
  back: ['upper_back', 'lats', 'lower_back'],
  shoulders: ['shoulders'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  arms: ['biceps', 'triceps', 'forearms'],
  quads: ['quads'],
  hamstrings: ['hamstrings'],
  glutes: ['glutes'],
  calves: ['calves'],
  legs: ['quads', 'hamstrings', 'glutes', 'calves'],
  core: ['abs', 'obliques'],
  forearms: ['forearms'],
  traps: ['upper_back'],
  fullbody: [],
  other: [],
};

/** Обратное соответствие: display-группа → каноническая мышца по умолчанию. */
export const BODY_MAP_GROUP_TO_MUSCLE: Record<BodyMapGroup, MuscleKey> = {
  chest: 'chest',
  shoulders: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  abs: 'core',
  obliques: 'core',
  upper_back: 'back',
  lats: 'back',
  lower_back: 'back',
  glutes: 'glutes',
  quads: 'quads',
  hamstrings: 'hamstrings',
  calves: 'calves',
};

const MUSCLE_KEY_SET = new Set<string>(BODY_MAP_MUSCLE_ORDER);
const BODY_MAP_GROUP_SET = new Set<string>(BODY_MAP_GROUPS);

/** Группы масок для канонической мышцы. `fullbody`/`other` → пусто (вне карты). */
export function bodyMapGroupsFor(muscle: MuscleKey): BodyMapGroup[] {
  return [...(MUSCLE_TO_BODY_MAP_GROUPS[muscle] || [])];
}

/** Канонические мышцы, которые рисуются на данной display-группе. */
export function bodyMapMusclesForGroup(group: BodyMapGroup): MuscleKey[] {
  return BODY_MAP_MUSCLE_ORDER.filter((muscle) => MUSCLE_TO_BODY_MAP_GROUPS[muscle].includes(group));
}

export interface BodyMapHighlight {
  group: BodyMapGroup;
  /** 0..100 — прозрачность слоя в библиотеке. */
  intensity: number;
  /** Конкретный цвет из канона (`MUSCLE_COLORS`). */
  color: string;
}

export type BodyMapMuscleInput = Pick<SummaryMuscle, 'muscle' | 'sets'> & { tonnageKg?: number; label?: string };

export interface BodyMapOptions {
  /** Уровень для ориентиров MEV/MAV/MRV (`beginner|intermediate|advanced|enhanced`). */
  level?: string;
  /** Сколько недель в периоде (для средних подходов/нед). По умолчанию 1. */
  weeks?: number;
}

function normalizeWeeks(weeks: number | undefined): number {
  const n = Number(weeks);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** Ввод карты: список мышц сводки, record подходов или сама сводка `WorkoutSummary`. */
export type BodyMapInput =
  BodyMapMuscleInput[] | Partial<Record<MuscleKey, number>> | WorkoutSummary | null | undefined;

function isSummaryLike(value: unknown): value is WorkoutSummary {
  return !!value && typeof value === 'object' && Array.isArray((value as { muscles?: unknown }).muscles);
}

function resolveOptions(input: unknown, options?: BodyMapOptions | number): { level: string; weeks: number } {
  const opts: BodyMapOptions = typeof options === 'number' ? { weeks: options } : options || {};
  const weeks = opts.weeks != null ? normalizeWeeks(opts.weeks) : isSummaryLike(input) ? summaryWeeksCount(input) : 1;
  return { level: opts.level || 'intermediate', weeks: normalizeWeeks(weeks) };
}

function clampIntensity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

type MuscleTotals = Map<MuscleKey, { sets: number; tonnageKg: number }>;

function toMuscleTotals(input: BodyMapInput): MuscleTotals {
  const out: MuscleTotals = new Map();
  if (!input) return out;
  if (isSummaryLike(input)) return toMuscleTotals(input.muscles as BodyMapMuscleInput[]);
  if (Array.isArray(input)) {
    for (const item of input) {
      if (!item || typeof item !== 'object') continue;
      const muscle = String(item.muscle || '') as MuscleKey;
      if (!MUSCLE_KEY_SET.has(muscle)) continue;
      const sets = Number(item.sets);
      const tonnage = Number(item.tonnageKg);
      const prev = out.get(muscle) || { sets: 0, tonnageKg: 0 };
      if (Number.isFinite(sets) && sets > 0) prev.sets += sets;
      if (Number.isFinite(tonnage) && tonnage > 0) prev.tonnageKg += tonnage;
      out.set(muscle, prev);
    }
    return out;
  }
  if (typeof input === 'object') {
    for (const muscle of BODY_MAP_MUSCLE_ORDER) {
      const sets = Number((input as Partial<Record<MuscleKey, number>>)[muscle]);
      if (Number.isFinite(sets) && sets > 0) out.set(muscle, { sets, tonnageKg: 0 });
    }
  }
  return out;
}

/**
 * Интенсивность 0..100 из реальных подходов: средние подходы/нед к MRV уровня.
 * Нет данных / мышца вне карты → null (не рисуем 0-цвет).
 */
function intensityForSets(muscle: MuscleKey, sets: number, weeks: number, level: string): number | null {
  if (!(sets > 0)) return null;
  if (MUSCLE_TO_BODY_MAP_GROUPS[muscle].length === 0) return null;
  const lm = muscleLandmarksFor(muscle, 0, level || 'intermediate');
  if (!lm || !(lm.mrv > 0)) return null;
  const weekly = sets / normalizeWeeks(weeks);
  const raw = (weekly / lm.mrv) * 100;
  if (!Number.isFinite(raw)) return null;
  // Реальный подход всегда видим на модели: не опускаемся в невидимый 0%.
  return Math.max(1, clampIntensity(raw));
}

/**
 * Highlights для `MuscleMap`. Пустой ввод/нет подходов → `[]`.
 * Конфликт групп (back + traps → upper_back) — max intensity; при равенстве
 * побеждает более ранняя каноническая мышца (детерминированно).
 */
export function buildBodyMapHighlights(input: BodyMapInput, options?: BodyMapOptions | number): BodyMapHighlight[] {
  const totals = toMuscleTotals(input);
  const { level, weeks } = resolveOptions(input, options);
  const merged = new Map<BodyMapGroup, BodyMapHighlight>();
  for (const muscle of BODY_MAP_MUSCLE_ORDER) {
    const sets = totals.get(muscle)?.sets || 0;
    const intensity = intensityForSets(muscle, sets, weeks, level);
    if (intensity == null) continue;
    const color = MUSCLE_COLORS[muscle] || MUSCLE_COLORS.other;
    for (const group of MUSCLE_TO_BODY_MAP_GROUPS[muscle]) {
      const prev = merged.get(group);
      if (!prev || intensity > prev.intensity) {
        merged.set(group, { group, intensity, color });
      }
    }
  }
  return BODY_MAP_GROUPS.filter((group) => merged.has(group)).map((group) => merged.get(group)!);
}

// ───────────────────────────────────────────────────────────────────────────
// Строки легенды/таблицы (доступная альтернатива карте)
// ───────────────────────────────────────────────────────────────────────────

export interface BodyMapRow {
  muscle: MuscleKey;
  label: string;
  color: string;
  groups: BodyMapGroup[];
  /** false — fullbody/other: на маску не выводятся, только в легенде. */
  onMap: boolean;
  /** Есть ли у строки данные о подходах (false — строка построена только из highlights). */
  hasSetData: boolean;
  sets: number;
  weeklySets: number;
  tonnageKg: number;
  status: VolumeStatus | null;
  statusLabel: string;
  statusColor: string | null;
  mev: number | null;
  mav: number | null;
  mrv: number | null;
  /** 0..100; null — нет данных или мышца вне карты. */
  intensity: number | null;
  /** Есть ли данные за период (sets > 0). */
  hasData: boolean;
}

/**
 * Строки легенды по каноническим мышцам: все 14 групп карты (без данных —
 * статус «нет данных», не нули) + `fullbody`/`other` только если они есть.
 * Сортировка: мышцы с данными по подходам ↓, затем остальные в канон-порядке.
 */
export function buildBodyMapRows(input: BodyMapInput, options?: BodyMapOptions | number): BodyMapRow[] {
  const totals = toMuscleTotals(input);
  const { level, weeks } = resolveOptions(input, options);
  const rows: BodyMapRow[] = [];
  for (const muscle of BODY_MAP_MUSCLE_ORDER) {
    const groups = bodyMapGroupsFor(muscle);
    const onMap = groups.length > 0;
    const totalsForMuscle = totals.get(muscle);
    const sets = totalsForMuscle?.sets || 0;
    if (!onMap && sets <= 0) continue;
    const hasData = sets > 0;
    const weeklySets = hasData ? Math.round((sets / weeks) * 10) / 10 : 0;
    const lm = onMap ? muscleLandmarksFor(muscle, weeklySets, level) : null;
    const status = onMap && hasData && lm ? lm.status : null;
    const statusLabel = !onMap
      ? 'вне карты'
      : !hasData || !lm
        ? 'нет данных'
        : VOLUME_STATUS_LABEL[lm.status] || String(lm.status);
    rows.push({
      muscle,
      label: MUSCLE_LABELS[muscle] || String(muscle),
      color: MUSCLE_COLORS[muscle] || MUSCLE_COLORS.other,
      groups,
      onMap,
      hasSetData: true,
      sets,
      weeklySets,
      tonnageKg: Math.round(totalsForMuscle?.tonnageKg || 0),
      status,
      statusLabel,
      statusColor: status ? VOLUME_STATUS_COLOR[status] || null : null,
      mev: lm?.mev ?? null,
      mav: lm?.mav ?? null,
      mrv: lm?.mrv ?? null,
      intensity: onMap && hasData ? intensityForSets(muscle, sets, weeks, level) : null,
      hasData,
    });
  }
  const order = new Map<MuscleKey, number>(BODY_MAP_MUSCLE_ORDER.map((m, i) => [m, i]));
  return rows.sort((a, b) => {
    const aSets = a.hasData ? a.sets : -1;
    const bSets = b.hasData ? b.sets : -1;
    if (bSets !== aSets) return bSets - aSets;
    return (order.get(a.muscle) || 0) - (order.get(b.muscle) || 0);
  });
}

/**
 * Легенда, когда вызывающий передал только `highlights` (без сводки):
 * строки по display-группам с интенсивностью; «подходов» нет — не выдумываем.
 */
export function buildBodyMapRowsFromHighlights(highlights: BodyMapHighlight[] | null | undefined): BodyMapRow[] {
  const list = Array.isArray(highlights) ? highlights : [];
  const merged = new Map<BodyMapGroup, BodyMapHighlight>();
  for (const h of list) {
    if (!h || !BODY_MAP_GROUP_SET.has(String(h.group))) continue;
    const intensity = clampIntensity(Number(h.intensity));
    if (!(intensity > 0)) continue;
    const color = typeof h.color === 'string' && h.color ? h.color : MUSCLE_COLORS.other;
    const prev = merged.get(h.group);
    if (!prev || intensity > prev.intensity) merged.set(h.group, { group: h.group, intensity, color });
  }
  return BODY_MAP_GROUPS.filter((g) => merged.has(g))
    .map((group) => {
      const h = merged.get(group)!;
      const muscle = BODY_MAP_GROUP_TO_MUSCLE[group];
      return {
        muscle,
        label: BODY_MAP_LABELS[group],
        color: h.color,
        groups: [group],
        onMap: true,
        hasSetData: false,
        sets: 0,
        weeklySets: 0,
        tonnageKg: 0,
        status: null,
        statusLabel: `${h.intensity}%`,
        statusColor: h.color,
        mev: null,
        mav: null,
        mrv: null,
        intensity: h.intensity,
        hasData: true,
      } as BodyMapRow;
    })
    .sort((a, b) => (b.intensity || 0) - (a.intensity || 0));
}

/**
 * Каноническая мышца для клика по маске/строке display-группы: среди мышц
 * с данными выбираем самую объёмную, иначе — значение по умолчанию.
 */
export function muscleForGroup(group: BodyMapGroup, input?: BodyMapInput): MuscleKey {
  const candidates = bodyMapMusclesForGroup(group);
  if (!candidates.length) return BODY_MAP_GROUP_TO_MUSCLE[group] || 'other';
  const totals = toMuscleTotals(input);
  let best: MuscleKey | null = null;
  let bestSets = 0;
  for (const muscle of candidates) {
    const sets = totals.get(muscle)?.sets || 0;
    if (sets > bestSets) {
      bestSets = sets;
      best = muscle;
    }
  }
  return best || BODY_MAP_GROUP_TO_MUSCLE[group] || candidates[0];
}

// ───────────────────────────────────────────────────────────────────────────
// 2. Периоды, серия недель, KPI «Итогов»
// ───────────────────────────────────────────────────────────────────────────

export type SummaryPeriod = 'week' | 'month' | 'year' | 'all';

export const SUMMARY_PERIODS: ReadonlyArray<{ id: SummaryPeriod; label: string }> = [
  { id: 'week', label: 'Неделя' },
  { id: 'month', label: 'Месяц' },
  { id: 'year', label: 'Год' },
  { id: 'all', label: 'Всё' },
];

export interface PeriodRange {
  period: SummaryPeriod;
  /** Нормализованный локальный ISO-якорь (для недели — понедельник). */
  anchor: string;
  from: string;
  to: string;
  label: string;
  /** Равный предыдущий период ('' для «Всё»). */
  prevFrom: string;
  prevTo: string;
  /** Якоря для кнопок ‹ / › (локальные ISO-даты). */
  prevAnchor: string;
  nextAnchor: string;
}

function fmtDdMm(iso: string): string {
  const d = parseLocalIsoDate(iso);
  if (!d) return iso;
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function monthKeyShift(ym: string, deltaMonths: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  const idx = Number(m[1]) * 12 + (Number(m[2]) - 1) + deltaMonths;
  const year = Math.floor(idx / 12);
  const month = (((idx % 12) + 12) % 12) + 1;
  return `${year}-${pad2(month)}`;
}

function normalizeAnchor(period: SummaryPeriod, anchor?: string): string {
  const today = localIsoDate();
  const raw = String(anchor ?? '').trim();
  if (period === 'week') {
    const iso = raw.length >= 10 ? raw.slice(0, 10) : '';
    const valid = isIsoDate(iso) ? iso : today;
    return mondayOfIso(valid) || mondayOfIso(today) || today;
  }
  if (period === 'month') {
    const m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(raw);
    if (m) {
      const year = Number(m[1]);
      const month = Number(m[2]);
      if (year >= 1970 && year <= 3000 && month >= 1 && month <= 12) return `${m[1]}-${m[2]}-01`;
    }
    const ym = /^(\d{4})-(\d{2})$/.exec(today);
    return ym ? `${ym[1]}-${ym[2]}-01` : `${today.slice(0, 7)}-01`;
  }
  if (period === 'year') {
    const full = raw.length >= 10 ? raw.slice(0, 10) : '';
    if (isIsoDate(full)) return `${full.slice(0, 4)}-01-01`;
    const y = /^(\d{4})$/.exec(raw);
    if (y && Number(y[1]) >= 1970 && Number(y[1]) <= 3000) return `${y[1]}-01-01`;
    return `${today.slice(0, 4)}-01-01`;
  }
  return isIsoDate(raw.slice(0, 10)) ? raw.slice(0, 10) : today;
}

/**
 * Диапазон периода по локальному календарю:
 *  • week — календарная неделя пн–вс (якорь нормализуется к понедельнику);
 *  • month — календарный месяц;
 *  • year — календарный год;
 *  • all — без границ.
 * `anchor` — любая локальная ISO-дата периода (по умолчанию сегодня).
 */
export function periodRange(period: SummaryPeriod, anchor?: string): PeriodRange {
  const normalizedAnchor = normalizeAnchor(period, anchor);
  if (period === 'all') {
    return {
      period: 'all',
      anchor: normalizedAnchor,
      from: '',
      to: '',
      label: 'Всё время',
      prevFrom: '',
      prevTo: '',
      prevAnchor: normalizedAnchor,
      nextAnchor: normalizedAnchor,
    };
  }
  if (period === 'month') {
    const ym = normalizedAnchor.slice(0, 7);
    const cur = monthRange(ym);
    const prevYm = monthKeyShift(ym, -1);
    const nextYm = monthKeyShift(ym, 1);
    const prev = monthRange(prevYm);
    const next = monthRange(nextYm);
    return {
      period: 'month',
      anchor: normalizedAnchor,
      from: cur.from,
      to: cur.to,
      label: cur.label || ym,
      prevFrom: prev.from,
      prevTo: prev.to,
      prevAnchor: prev.from || `${prevYm}-01`,
      nextAnchor: next.from || `${nextYm}-01`,
    };
  }
  if (period === 'year') {
    const year = Number(normalizedAnchor.slice(0, 4));
    const y = Number.isFinite(year) && year > 0 ? year : Number(localIsoDate().slice(0, 4));
    return {
      period: 'year',
      anchor: `${y}-01-01`,
      from: `${y}-01-01`,
      to: `${y}-12-31`,
      label: `${y} год`,
      prevFrom: `${y - 1}-01-01`,
      prevTo: `${y - 1}-12-31`,
      prevAnchor: `${y - 1}-01-01`,
      nextAnchor: `${y + 1}-01-01`,
    };
  }
  // week
  const from = normalizedAnchor;
  const to = shiftIsoDate(from, 6);
  const prevFrom = shiftIsoDate(from, -7);
  const prevTo = shiftIsoDate(from, -1);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const label = sameYear
    ? `${fmtDdMm(from)}–${fmtDdMm(to)}.${to.slice(0, 4)}`
    : `${fmtDdMm(from)}.${from.slice(0, 4)}–${fmtDdMm(to)}.${to.slice(0, 4)}`;
  return {
    period: 'week',
    anchor: from,
    from,
    to,
    label,
    prevFrom,
    prevTo,
    prevAnchor: prevFrom,
    nextAnchor: shiftIsoDate(from, 7),
  };
}

export const WEEKDAY_SHORT_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export interface WeekDayCell {
  date: string;
  weekday: string;
  dayOfMonth: string;
  sessions: number;
  trained: boolean;
  isToday: boolean;
  isFuture: boolean;
}

function safeToday(todayIso?: string): string {
  return todayIso && isIsoDate(todayIso) ? todayIso : localIsoDate();
}

/** Полоса 7 дней Пн–Вс недели, содержащей `anchor` (локальные даты). */
export function weekStrip(workouts: WorkoutLog[], anchor?: string, todayIso?: string): WeekDayCell[] {
  const today = safeToday(todayIso);
  const base = anchor && isIsoDate(anchor) ? anchor : today;
  const monday = mondayOfIso(base) || mondayOfIso(today) || today;
  const counts = new Map<string, number>();
  for (const w of Array.isArray(workouts) ? workouts : []) {
    if (!w) continue;
    const date = String(w.date || '').slice(0, 10);
    if (!isIsoDate(date)) continue;
    counts.set(date, (counts.get(date) || 0) + 1);
  }
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftIsoDate(monday, i);
    const sessions = counts.get(date) || 0;
    return {
      date,
      weekday: WEEKDAY_SHORT_RU[i],
      dayOfMonth: date.slice(8, 10),
      sessions,
      trained: sessions > 0,
      isToday: date === today,
      isFuture: date > today,
    };
  });
}

/**
 * Серия недель подряд (по локальному календарю, пн–вс).
 *  • `goal` > 0 — неделя засчитана, если тренировок в ней ≥ goal («цель N трен./нед»);
 *  • без цели — неделя засчитана, если в ней есть хотя бы одна тренировка (факт).
 * Текущая неделя ещё идёт: если цель пока не набрана, она не обрывает серию —
 * считаем с прошлой недели. Пропущенная полная неделя обнуляет серию.
 */
export function streakWeeks(workouts: WorkoutLog[], goal?: number | null, todayIso?: string): number {
  const list = Array.isArray(workouts) ? workouts : [];
  if (list.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const w of list) {
    if (!w) continue;
    const date = String(w.date || '').slice(0, 10);
    if (!isIsoDate(date)) continue;
    const monday = mondayOfIso(date);
    if (!monday) continue;
    counts.set(monday, (counts.get(monday) || 0) + 1);
  }
  if (counts.size === 0) return 0;
  const g = Number(goal);
  const target = Number.isFinite(g) && g > 0 ? Math.max(1, Math.round(g)) : 0;
  const achieved = (mondayKey: string): boolean => {
    const n = counts.get(mondayKey) || 0;
    return target > 0 ? n >= target : n > 0;
  };
  const today = safeToday(todayIso);
  let cursor = mondayOfIso(today) || today;
  if (!achieved(cursor)) cursor = shiftIsoDate(cursor, -7);
  let streak = 0;
  // Ограничение от бесконечного цикла при битых данных; реальная история < 10 лет.
  for (let i = 0; i < 520; i += 1) {
    if (!achieved(cursor)) break;
    streak += 1;
    cursor = shiftIsoDate(cursor, -7);
  }
  return streak;
}

export interface SummaryKpiDelta {
  current: number;
  previous: number;
  delta: number;
  /** % изменения; null — предыдущее значение 0. */
  pct: number | null;
}

export interface SummaryKpi {
  sessions: number;
  sets: number;
  reps: number;
  tonnageKg: number;
  /** Сумма только измеренных длительностей (> 0), мин. */
  durationMin: number;
  /** Сколько тренировок имеют измеренную длительность. */
  durationMeasuredSessions: number;
  /** Средняя длительность только по измеренным; null — времени не записано. */
  avgSessionMin: number | null;
  /** кг/мин только при измеренной длительности; null — нет времени. */
  densityKgPerMin: number | null;
  prs: number;
  trainingDays: number;
  /** Дельты к прошлому равному периоду; null — базы нет (или период «Всё»). */
  delta: {
    sessions: SummaryKpiDelta | null;
    sets: SummaryKpiDelta | null;
    tonnageKg: SummaryKpiDelta | null;
    durationMin: SummaryKpiDelta | null;
    prs: SummaryKpiDelta | null;
  } | null;
}

export interface SummaryKpiOptions {
  /** История до периода — база для рекордов (как в buildWorkoutSummary). */
  baselineWorkouts?: WorkoutLog[];
  /** Уже посчитанная сводка периода (не пересчитывать). */
  summary?: WorkoutSummary | null;
  /** Уже посчитанная сводка прошлого периода. */
  prevSummary?: WorkoutSummary | null;
}

function measuredDuration(workouts: WorkoutLog[]): { sum: number; count: number } {
  let sum = 0;
  let count = 0;
  for (const w of Array.isArray(workouts) ? workouts : []) {
    if (!w) continue;
    const d = Number((w as { duration?: unknown }).duration);
    if (Number.isFinite(d) && d > 0) {
      sum += d;
      count += 1;
    }
  }
  return { sum: Math.round(sum * 10) / 10, count };
}

const finiteOr0 = (n: unknown): number => {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
};

/**
 * KPI сводки с честными дельтами:
 *  • время — только по реально записанным duration > 0, иначе null/0 без средних;
 *  • дельта равна null, если нет прошлого периода или у метрики нет базы (previous ≤ 0);
 *  • для времени дельта считается, только когда измеренное время есть в обоих периодах.
 */
export function buildSummaryKpi(
  workouts: WorkoutLog[],
  prevWorkouts?: WorkoutLog[] | null,
  options?: SummaryKpiOptions,
): SummaryKpi {
  const curList = (Array.isArray(workouts) ? workouts : []).filter(Boolean);
  const summary = options?.summary ?? buildWorkoutSummary(curList, options?.baselineWorkouts || []);
  const curDur = measuredDuration(curList);
  const totals = summary?.totals;
  const sessions = finiteOr0(totals?.sessions);
  const sets = finiteOr0(totals?.sets);
  const reps = finiteOr0(totals?.reps);
  const tonnageKg = finiteOr0(totals?.tonnageKg);
  const prs = finiteOr0(totals?.prs);
  const trainingDays = finiteOr0(totals?.trainingDays);
  const avgSessionMin = curDur.count > 0 ? Math.round((curDur.sum / curDur.count) * 10) / 10 : null;
  const densityKgPerMin = curDur.sum > 0 && tonnageKg > 0 ? Math.round((tonnageKg / curDur.sum) * 10) / 10 : null;

  const prevList = (Array.isArray(prevWorkouts) ? prevWorkouts : []).filter(Boolean);
  const prevSummary =
    prevList.length > 0 || (options?.prevSummary && options.prevSummary.workouts > 0)
      ? (options?.prevSummary ?? (prevList.length > 0 ? buildWorkoutSummary(prevList) : null))
      : null;
  const hasBase = !!prevSummary && prevSummary.workouts > 0;

  let delta: SummaryKpi['delta'] = null;
  if (hasBase && prevSummary) {
    const prevDur = measuredDuration(prevList);
    const pTotals = prevSummary.totals;
    const mk = (cur: number, prevRaw: unknown): SummaryKpiDelta | null => {
      const prev = finiteOr0(prevRaw);
      if (!(prev > 0)) return null;
      const c = finiteOr0(cur);
      const d = Math.round((c - prev) * 10) / 10;
      const pct = Math.round((d / prev) * 1000) / 10;
      return { current: c, previous: prev, delta: d, pct: Number.isFinite(pct) ? pct : null };
    };
    delta = {
      sessions: mk(sessions, pTotals?.sessions),
      sets: mk(sets, pTotals?.sets),
      tonnageKg: mk(tonnageKg, pTotals?.tonnageKg),
      // Время сравниваем только когда обе стороны реально измерены.
      durationMin: curDur.count > 0 && prevDur.count > 0 && curDur.sum > 0 ? mk(curDur.sum, prevDur.sum) : null,
      prs: mk(prs, pTotals?.prs),
    };
  }

  return {
    sessions,
    sets,
    reps,
    tonnageKg,
    durationMin: curDur.sum,
    durationMeasuredSessions: curDur.count,
    avgSessionMin,
    densityKgPerMin,
    prs,
    trainingDays,
    delta,
  };
}

/** Тренировки периода (через канонический фильтр `filterWorkoutsByRange`). */
export function workoutsForPeriod(workouts: WorkoutLog[], period: SummaryPeriod, anchor?: string): WorkoutLog[] {
  const range = periodRange(period, anchor);
  if (period === 'all') return (Array.isArray(workouts) ? workouts : []).filter(Boolean);
  return filterWorkoutsByRange(Array.isArray(workouts) ? workouts : [], range.from, range.to);
}

/** Число недель сводки (для средних подходов/нед) — единый ориентир с отчётом. */
export function bodyMapWeeksForSummary(summary: WorkoutSummary | null | undefined): number {
  if (!summary) return 1;
  return summaryWeeksCount(summary);
}
