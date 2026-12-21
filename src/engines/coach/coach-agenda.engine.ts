/**
 * coach-agenda.engine.ts — автоподтягивание контента приложения в календарь-планер.
 *
 * ЗАЧЕМ. Планер (вкладка «Планер» профиля) умел только личные задачи. Человек
 * просил, чтобы туда сами приезжали инъекции, приём БАДов, приёмы еды, закупки
 * продуктов/БАДов/фармы, тренировки и анализы — и чтобы он сам выбирал, что
 * показывать.
 *
 * КАК УСТРОЕНО.
 *  • `collectAgenda` — чистое чтение localStorage: ничего не пишет в чужие
 *    хранилища и не меняет планы. Любой источник может отсутствовать/быть
 *    битым — адаптер молча отдаёт пусто (одна кривая запись не должна ронять
 *    весь календарь).
 *  • Выбор пользователя живёт отдельно (`he_coach_planner_sources`), задачи
 *    планера (`he_coach_planner`) не трогаются: авто-события не дублируются в
 *    задачи и не «закрываются» как задачи.
 *  • Время источника можно поправить локально (`he_coach_planner_times`):
 *    поправка хранится по id события и применяется только при сборке — чужая
 *    схема/план не перезаписывается.
 *  • «Образ жизни» из калькулятора поддержки (вода, шаги, отказ от курения)
 *    идёт отдельным источником, а не строками «БАДы · в любой приём».
 *  • Даты — только канон `core/local-date` (см. даты ниже: UTC-срез в UTC+10
 *    вечером даёт вчера и уводит событие на сутки).
 *
 * ЧЕГО СОЗНАТЕЛЬНО НЕ ДЕЛАЕМ.
 *  • Не выдумываем то, чего нет в приложении: нет плана тренировок — нет
 *    тренировок; нет плана БАДов — нет приёма БАДов; пустая корзина — нет
 *    закупки. Профиль по умолчанию (пустой `he_profile_v2`) тоже не считается
 *    «настроенным»: без него события не строятся.
 *  • Не придумываем периодичность закупок, кроме одной честной опоры — активный
 *    рацион: продуктовый список покрывает его цикл (неделю), поэтому закупка
 *    стоит на старте каждого цикла.
 */
import { isIsoDate, localIsoDate, parseLocalIsoDate, shiftIsoDate } from '../../core/local-date';
import { intakeDoseUnits } from '../../core/support-diary-units';
import {
  isTrainingDayFor as engineTrainingDay,
  pickPlanDayIndex as enginePickPlanDayIndex,
  planActiveWeekdays,
  type TrainingSettingsLike,
} from '../training-day.engine';
import { supportNameRu } from '../../data/support-names';
import { SUPPORT_CATALOG_DATA } from '../../data/support-catalog-data';
import { cardioSessionsForDate, type CardioCycle } from '../lms/cardio.engine';
import {
  buildSupplementTiming,
  type SuppSlotKey,
  type SuppTimingMeal,
} from '../../ui/screens/NutritionScreen_parts/IndividualPlan/planner-supplement-timing.engine';
import { generateLabSchedule } from '../labs-schedule.engine';
import { isKnownPharmaOrPeptideId } from '../../data/pharma-cart-ids';
import type { CourseEntry } from '../../core/types';

export const AGENDA_SOURCES_KEY = 'he_coach_planner_sources';
/** Правки времени авто-событий: id события → HH:MM (планёр только хранит). */
export const AGENDA_TIME_KEY = 'he_coach_planner_times';
export const AGENDA_TIME_MAX = 500;

/** Источники, которые планёр умеет подтягивать сам. */
export type AgendaSourceId =
  | 'training'
  | 'cardio'
  | 'injections'
  | 'supplements'
  | 'lifestyle'
  | 'meals'
  | 'food_shop'
  | 'supp_shop'
  | 'pharma_shop'
  | 'labs'
  | 'weigh'
  | 'habits';

export interface AgendaSourceMeta {
  id: AgendaSourceId;
  label: string;
  /** Короткая подпись в сетке/строке. */
  short: string;
  icon: string;
  color: string;
  /** Что именно подтягиваем — чтобы человек понимал, откуда событие. */
  hint: string;
}

export const AGENDA_SOURCES: readonly AgendaSourceMeta[] = [
  {
    id: 'training',
    label: 'Тренировки',
    short: 'Трен.',
    icon: '🏋️',
    color: '#38bdf8',
    hint: 'Дни по графику тренировок и упражнения из активного плана («Тренировки»).',
  },
  {
    id: 'cardio',
    label: 'Кардио',
    short: 'Кардио',
    icon: '🏃',
    color: '#22d3ee',
    hint: 'Запланированные кардио-сессии активного цикла («Тренировки» → Кардио).',
  },
  {
    id: 'injections',
    label: 'Инъекции',
    short: 'Инъек.',
    icon: '💉',
    color: '#f472b6',
    hint: 'Недельное расписание инъекций из дневника инъекций.',
  },
  {
    id: 'supplements',
    label: 'Приём БАДов',
    short: 'БАДы',
    icon: '💊',
    color: '#22c55e',
    hint: 'Слоты приёма (утро/день/вечер) из плана БАДов, время — по приёмам еды.',
  },
  {
    id: 'lifestyle',
    label: 'Образ жизни',
    short: 'ОЖ',
    icon: '🌿',
    color: '#84cc16',
    hint: 'Водный режим, шаги, отказ от курения/алкоголя из плана поддержки — отдельно от БАДов.',
  },
  {
    id: 'meals',
    label: 'Приёмы пищи',
    short: 'Еда',
    icon: '🍽️',
    color: '#f59e0b',
    hint: 'Меню активного рациона по времени каждого приёма.',
  },
  {
    id: 'food_shop',
    label: 'Закупка продуктов',
    short: 'Продукты',
    icon: '🛒',
    color: '#f97316',
    hint: 'Закупка на цикл активного рациона (старт каждого цикла).',
  },
  {
    id: 'supp_shop',
    label: 'Закупка БАДов',
    short: 'Купить БАДы',
    icon: '🧺',
    color: '#14b8a6',
    hint: 'Позиции из корзины БАДов — напоминание на ближайший понедельник.',
  },
  {
    id: 'pharma_shop',
    label: 'Фарма / закупка',
    short: 'Фарма',
    icon: '🧪',
    color: '#ef4444',
    hint: 'Позиции из корзины фармы, дата старта курса и подготовка к нему.',
  },
  {
    id: 'labs',
    label: 'Анализы',
    short: 'Анализы',
    icon: '🔬',
    color: '#a78bfa',
    hint: 'Контрольные точки анализов от даты старта курса (фаза из профиля).',
  },
  {
    id: 'weigh',
    label: 'Взвешивание',
    short: 'Вес',
    icon: '⚖️',
    color: '#e879f9',
    hint: 'Включённое напоминание о взвешивании; факт — из дневника веса.',
  },
  {
    id: 'habits',
    label: 'Привычки',
    short: 'Привычки',
    icon: '✅',
    color: '#2dd4bf',
    hint: 'Ежедневные привычки из трекера привычек (вода, шаги, сон и т.п.).',
  },
];

/** EN-подписи источников планёра (RU-дефолт выше остаётся байт-в-байт). */
export const AGENDA_SOURCES_EN: readonly AgendaSourceMeta[] = [
  {
    id: 'training',
    label: 'Training',
    short: 'Train.',
    icon: '🏋️',
    color: '#38bdf8',
    hint: 'Days from the training schedule and exercises from the active plan (“Training”).',
  },
  {
    id: 'cardio',
    label: 'Cardio',
    short: 'Cardio',
    icon: '🏃',
    color: '#22d3ee',
    hint: 'Planned cardio sessions of the active cycle (“Training” → Cardio).',
  },
  {
    id: 'injections',
    label: 'Injections',
    short: 'Inject.',
    icon: '💉',
    color: '#f472b6',
    hint: 'Weekly injection schedule from the injection diary.',
  },
  {
    id: 'supplements',
    label: 'Supplements',
    short: 'Supps',
    icon: '💊',
    color: '#22c55e',
    hint: 'Intake slots (morning/day/evening) from the supplement plan, timed by meals.',
  },
  {
    id: 'lifestyle',
    label: 'Lifestyle',
    short: 'Lifestyle',
    icon: '🌿',
    color: '#84cc16',
    hint: 'Water, steps, smoking/alcohol cessation from the support plan — separate from supplements.',
  },
  {
    id: 'meals',
    label: 'Meals',
    short: 'Meals',
    icon: '🍽️',
    color: '#f59e0b',
    hint: 'Active diet menu by each meal time.',
  },
  {
    id: 'food_shop',
    label: 'Food shopping',
    short: 'Food',
    icon: '🛒',
    color: '#f97316',
    hint: 'Shopping for the active diet cycle (start of each cycle).',
  },
  {
    id: 'supp_shop',
    label: 'Supplement shopping',
    short: 'Buy supps',
    icon: '🧺',
    color: '#14b8a6',
    hint: 'Items from the supplement basket — reminder for the next Monday.',
  },
  {
    id: 'pharma_shop',
    label: 'Pharma / shopping',
    short: 'Pharma',
    icon: '🧪',
    color: '#ef4444',
    hint: 'Items from the pharma basket, cycle start date and preparation.',
  },
  {
    id: 'labs',
    label: 'Labs',
    short: 'Labs',
    icon: '🔬',
    color: '#a78bfa',
    hint: 'Lab checkpoints from the cycle start date (phase from profile).',
  },
  {
    id: 'weigh',
    label: 'Weigh-in',
    short: 'Weight',
    icon: '⚖️',
    color: '#e879f9',
    hint: 'Enabled weigh-in reminder; actual value comes from the weight diary.',
  },
  {
    id: 'habits',
    label: 'Habits',
    short: 'Habits',
    icon: '✅',
    color: '#2dd4bf',
    hint: 'Daily habits from the habit tracker (water, steps, sleep, etc.).',
  },
];

export const SOURCE_BY_ID: Readonly<Record<AgendaSourceId, AgendaSourceMeta>> = AGENDA_SOURCES.reduce(
  (acc, src) => ({ ...acc, [src.id]: src }),
  {} as Record<AgendaSourceId, AgendaSourceMeta>,
);

export const SOURCE_BY_ID_EN: Readonly<Record<AgendaSourceId, AgendaSourceMeta>> = AGENDA_SOURCES_EN.reduce(
  (acc, src) => ({ ...acc, [src.id]: src }),
  {} as Record<AgendaSourceId, AgendaSourceMeta>,
);

export const agendaSourceMeta = (id: AgendaSourceId, locale: 'ru' | 'en' = 'ru'): AgendaSourceMeta =>
  (locale === 'en' ? SOURCE_BY_ID_EN[id] : SOURCE_BY_ID[id]) ?? SOURCE_BY_ID[id];

export interface CoachAgendaEvent {
  /** Стабильный id: одна и та же запись не «мигает» между рендерами. */
  id: string;
  source: AgendaSourceId;
  /** Локальная дата YYYY-MM-DD. */
  date: string;
  /** Время HH:MM; '' — на весь день. */
  time: string;
  title: string;
  detail: string;
  /** Факт уже отмечен в своём модуле (дневник/тренировка). Планёр это не меняет. */
  done: boolean;
}

export interface AgendaStorage {
  getItem(key: string): string | null;
}

export interface CollectAgendaOptions {
  /** Первая дата диапазона (включительно), YYYY-MM-DD. */
  from: string;
  /** Последняя дата диапазона (включительно), YYYY-MM-DD. */
  to: string;
  /** Включённые источники; по умолчанию — все. */
  sources?: readonly AgendaSourceId[];
  /** Опорная «сегодня» (для тестов и пересчёта через полночь). */
  today?: string;
  /** Локаль подписей событий (RU — дефолт, байт-в-байт). */
  locale?: 'ru' | 'en';
}

/* ═══════════════════════════════════════════════════════════════════════
   Настройки источников
   ═══════════════════════════════════════════════════════════════════════ */

const ALL_SOURCE_IDS: AgendaSourceId[] = AGENDA_SOURCES.map((s) => s.id);
const KNOWN_SOURCES = new Set<string>(ALL_SOURCE_IDS);

/** Все источники включены — так планёр «из коробки» показывает распорядок. */
export function defaultAgendaSources(): AgendaSourceId[] {
  return [...ALL_SOURCE_IDS];
}

export function sanitizeAgendaSources(value: unknown): AgendaSourceId[] {
  if (!Array.isArray(value)) return defaultAgendaSources();
  const seen = new Set<AgendaSourceId>();
  for (const raw of value) {
    if (typeof raw !== 'string' || !KNOWN_SOURCES.has(raw)) continue;
    seen.add(raw as AgendaSourceId);
  }
  // Сохраняем порядок каталога, а не пользовательский: чипы не прыгают.
  return ALL_SOURCE_IDS.filter((id) => seen.has(id));
}

export function readAgendaSources(storage: AgendaStorage | null | undefined): AgendaSourceId[] {
  if (!storage) return defaultAgendaSources();
  let raw: string | null = null;
  try {
    raw = storage.getItem(AGENDA_SOURCES_KEY);
  } catch {
    return defaultAgendaSources();
  }
  if (!raw) return defaultAgendaSources();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaultAgendaSources();
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1) return defaultAgendaSources();
    return sanitizeAgendaSources(obj.enabled);
  } catch {
    return defaultAgendaSources();
  }
}

export interface AgendaSourcesWriteResult {
  ok: boolean;
  enabled: AgendaSourceId[];
}

/**
 * Честная запись выбора источников: `ok=false` при квоте/приватном режиме,
 * чтобы UI не показывал «сохранено» и откатил чипы. Старый writeAgendaSources
 * оставлен для совместимости (возвращает только массив).
 */
export function writeAgendaSourcesChecked(
  storage:
    { getItem?: (key: string) => string | null; setItem?: (key: string, value: string) => void } | null | undefined,
  enabled: readonly AgendaSourceId[],
): AgendaSourcesWriteResult {
  const prev = readAgendaSources(storage as AgendaStorage | null | undefined);
  const next = sanitizeAgendaSources(enabled);
  if (!storage || typeof storage.setItem !== 'function') return { ok: false, enabled: prev };
  const payload = JSON.stringify({ version: 1, enabled: next });
  try {
    storage.setItem(AGENDA_SOURCES_KEY, payload);
    if (typeof storage.getItem === 'function' && storage.getItem(AGENDA_SOURCES_KEY) !== payload) {
      return { ok: false, enabled: prev };
    }
    return { ok: true, enabled: next };
  } catch {
    return { ok: false, enabled: prev };
  }
}

export function writeAgendaSources(
  storage: { setItem?: (key: string, value: string) => void } | null | undefined,
  enabled: readonly AgendaSourceId[],
): AgendaSourceId[] {
  const next = sanitizeAgendaSources(enabled);
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(AGENDA_SOURCES_KEY, JSON.stringify({ version: 1, enabled: next }));
    } catch {
      /* legacy-обёртка: ошибку квоты игнорирует, UI использует Checked-вариант */
    }
  }
  return next;
}

/* ═══════════════════════════════════════════════════════════════════════
   Утилиты чтения/валидации
   ═══════════════════════════════════════════════════════════════════════ */

type JsonRecord = Record<string, unknown>;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MS = 86_400_000;

const isRecord = (v: unknown): v is JsonRecord => !!v && typeof v === 'object' && !Array.isArray(v);
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max = 120): string =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const validIso = (v: unknown): string | null => {
  const s = text(v, 10);
  if (!ISO_DATE_RE.test(s)) return null;
  const d = parseLocalIsoDate(s);
  return d && localIsoDate(d) === s ? s : null;
};

const validTime = (v: unknown): string => {
  const s = text(v, 5);
  return TIME_RE.test(s) ? s : '';
};

/** 0 = Пн … 6 = Вс для локальной даты. */
function mondayIndex(iso: string): number {
  const d = parseLocalIsoDate(iso);
  if (!d) return 0;
  return (d.getDay() + 6) % 7;
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = parseLocalIsoDate(fromIso);
  const b = parseLocalIsoDate(toIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

function readJson(storage: AgendaStorage | null | undefined, key: string): unknown {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function readArray(storage: AgendaStorage | null | undefined, key: string): unknown[] {
  const parsed = readJson(storage, key);
  return Array.isArray(parsed) ? parsed : [];
}

/* ═══════════════════════════════════════════════════════════════════════
   Контекст: один проход по хранилищу на весь диапазон
   ═══════════════════════════════════════════════════════════════════════ */

interface MealPlanLike {
  date: string;
  dayPlan?: unknown;
  threeDayPlan?: unknown;
  weekPlan?: unknown;
  shoppingList?: unknown;
}

interface AgendaContext {
  today: string;
  locale: 'ru' | 'en';
  /** Настроенный профиль (только если `he_profile_v2` реально существует). */
  profile: { training: JsonRecord | null; pharma: JsonRecord | null; personal: JsonRecord | null } | null;
  runtime: JsonRecord | null;
  runtimeDays: unknown[];
  sessionDates: Set<string>;
  supplementPlan: string[];
  supportDiary: Map<string, JsonRecord>;
  injectionSchedule: unknown[];
  injectionDone: Set<string>;
  nutritionPlan: MealPlanLike | null;
  foodDiary: JsonRecord | null;
  cart: JsonRecord[];
  /** Активный кардио-цикл; без валидного старта серии «съезжают» каждый день. */
  cardioCycle: CardioCycle | null;
  cardioDone: Set<string>;
  /** Включённое напоминание о взвешивании (`he_reminders_v1`). */
  weighReminder: { time: string } | null;
  weightDone: Set<string>;
  habits: JsonRecord[];
}

function isMealPlan(value: unknown): value is MealPlanLike {
  return isRecord(value) && typeof value.date === 'string' && ISO_DATE_RE.test(value.date);
}

function readNutritionPlan(storage: AgendaStorage | null | undefined): MealPlanLike | null {
  const active = readJson(storage, 'he_nutrition_active_plan_v1');
  if (isMealPlan(active)) return active;
  // Старый ключ сохранённых рационов и отдельный архив планировщика: у людей
  // данные остались в одном из них, и «активный» мог ещё не создаться.
  for (const key of ['he_saved_nutrition_plans', 'he_saved_nutrition_plans_archive_v1']) {
    for (const row of readArray(storage, key)) {
      if (isMealPlan(row)) return row;
    }
  }
  return null;
}

function readSessionDates(storage: AgendaStorage | null | undefined): Set<string> {
  const out = new Set<string>();
  // v2 — основной журнал; остальные — legacy, которые ещё встречаются у людей.
  for (const key of ['he_workout_log_v2', 'he_workout_log', 'he_training_log']) {
    const rows = readArray(storage, key);
    for (const row of rows) {
      if (!isRecord(row)) continue;
      const iso = validIso(row.date);
      if (iso) out.add(iso);
    }
  }
  // «✓ Отм.» календаря закрывает день без лога — иначе агенда показывала
  // тренировку невыполненной после ручной отметки.
  for (const raw of readArray(storage, 'he_cal_manual')) {
    const iso = validIso(raw);
    if (iso) out.add(iso);
  }
  return out;
}

function readSupportDiary(storage: AgendaStorage | null | undefined): Map<string, JsonRecord> {
  const out = new Map<string, JsonRecord>();
  for (const row of readArray(storage, 'he_support_diary')) {
    if (!isRecord(row)) continue;
    const iso = validIso(row.date);
    if (!iso) continue;
    const subs = isRecord(row.substances) ? row.substances : {};
    out.set(iso, subs);
  }
  return out;
}

function readSupplementPlan(storage: AgendaStorage | null | undefined): string[] {
  const parsed = readJson(storage, 'he_support_plan_result');
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parsed) {
    if (typeof raw !== 'string') continue;
    const id = text(raw, 80);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.slice(0, 80);
}

function readInjectionDone(storage: AgendaStorage | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const row of readArray(storage, 'he_injection_diary')) {
    if (!isRecord(row)) continue;
    const iso = validIso(row.date);
    const substance = text(row.substance, 60).toLowerCase();
    if (iso && substance) out.add(`${iso}|${substance}`);
  }
  return out;
}

/**
 * Активный кардио-цикл — только с валидной датой старта. Без старта
 * `cardioSessionsForDate` считает неделей 1 «сегодня», и серии ползут вперёд
 * каждый день: это была бы выдумка, а не план.
 */
function readActiveCardioCycle(storage: AgendaStorage | null | undefined): CardioCycle | null {
  const raw = readJson(storage, 'he_active_cardio_cycle');
  if (!isRecord(raw) || !Array.isArray(raw.weeks) || raw.weeks.length === 0) return null;
  if (!validIso(raw.startDate)) return null;
  return raw as unknown as CardioCycle;
}

function readCardioDone(storage: AgendaStorage | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const row of readArray(storage, 'he_cardio_sessions')) {
    if (!isRecord(row)) continue;
    const iso = validIso(row.date);
    if (iso) out.add(iso);
  }
  return out;
}

function readWeighReminder(storage: AgendaStorage | null | undefined): { time: string } | null {
  const prefs = readJson(storage, 'he_reminders_v1');
  if (!isRecord(prefs) || !isRecord(prefs.weigh) || prefs.weigh.enabled !== true) return null;
  return { time: validTime(prefs.weigh.time) };
}

function readWeightDone(storage: AgendaStorage | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const row of readArray(storage, 'he_weight_log')) {
    if (!isRecord(row)) continue;
    const iso = validIso(row.date);
    if (iso) out.add(iso);
  }
  return out;
}

function readHabits(storage: AgendaStorage | null | undefined): JsonRecord[] {
  return readArray(storage, 'he_habits')
    .filter((row): row is JsonRecord => isRecord(row) && text(row.name, 60) !== '')
    .slice(0, 20);
}

function buildContext(
  storage: AgendaStorage | null | undefined,
  today: string,
  locale: 'ru' | 'en' = 'ru',
): AgendaContext {
  const profileRaw = readJson(storage, 'he_profile_v2');
  let profile: AgendaContext['profile'] = null;
  if (isRecord(profileRaw)) {
    const settings = isRecord(profileRaw.settings) ? profileRaw.settings : {};
    profile = {
      training: isRecord(settings.training) ? settings.training : null,
      pharma: isRecord(settings.pharma) ? settings.pharma : isRecord(profileRaw.pharma) ? profileRaw.pharma : null,
      personal: isRecord(settings.personal) ? settings.personal : null,
    };
  }

  const runtimeRaw = readJson(storage, 'he_pl_runtime');
  const runtime = isRecord(runtimeRaw) ? runtimeRaw : null;
  const runtimeDays = asArray(runtime?.days).filter((day) => isRecord(day) && Array.isArray(day.exercises));

  // Дневник питания живёт в nutrition_diary_v2 (README diary-storage-v2);
  // he_diary_v2 — старый ключ, оставляем только как запасной для миграции.
  const v2Diary = readJson(storage, 'nutrition_diary_v2');
  const legacyDiary = isRecord(v2Diary) ? null : readJson(storage, 'he_diary_v2');
  const foodDiaryRaw = isRecord(v2Diary) ? v2Diary : legacyDiary;

  return {
    today,
    locale,
    profile,
    runtime,
    runtimeDays,
    sessionDates: readSessionDates(storage),
    supplementPlan: readSupplementPlan(storage),
    supportDiary: readSupportDiary(storage),
    injectionSchedule: readArray(storage, 'he_injection_schedule'),
    injectionDone: readInjectionDone(storage),
    nutritionPlan: readNutritionPlan(storage),
    foodDiary: isRecord(foodDiaryRaw) ? foodDiaryRaw : null,
    cart: readArray(storage, 'supportCart').filter(isRecord),
    cardioCycle: readActiveCardioCycle(storage),
    cardioDone: readCardioDone(storage),
    weighReminder: readWeighReminder(storage),
    weightDone: readWeightDone(storage),
    habits: readHabits(storage),
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   Общий помощник: дни диапазона
   ═══════════════════════════════════════════════════════════════════════ */

function eachDate(from: string, to: string, visit: (iso: string) => void): void {
  let iso = from;
  // Ограничение от зависшего календаря: максимум 3 года.
  for (let guard = 0; guard < 1100 && iso <= to; guard++) {
    visit(iso);
    iso = shiftIsoDate(iso, 1);
  }
}

const pushEvent = (
  out: CoachAgendaEvent[],
  event: Omit<CoachAgendaEvent, 'title' | 'detail'> & { title: string; detail?: string },
): void => {
  const title = text(event.title, 120);
  if (!title) return;
  out.push({
    id: event.id,
    source: event.source,
    date: event.date,
    time: validTime(event.time),
    title,
    detail: text(event.detail, 160),
    done: event.done === true,
  });
};

/* ═══════════════════════════════════════════════════════════════════════
   EN-подписи плановых/каталожных данных (RU-дефолт остаётся байт-в-байт).
   Переводим метки движка/каталога; пользовательский ввод (привычки,
   заметки, произвольные названия фармы в корзине) идёт как есть.
   ═══════════════════════════════════════════════════════════════════════ */

const catalogEntry = (id: string) =>
  id
    ? (SUPPORT_CATALOG_DATA[id] ?? SUPPORT_CATALOG_DATA[id.toLowerCase()] ?? SUPPORT_CATALOG_DATA[id.toUpperCase()])
    : undefined;

/** EN-имя вещества поддержки из каталога (англ. `name`), иначе RU-фолбэк. */
function supportNameEn(id: string): string {
  const raw = String(id ?? '');
  if (!raw) return '—';
  const name = catalogEntry(raw)?.name;
  if (name) return name;
  return supportNameRu(raw);
}

/** Названия сплитов ББ (`bb-split-patterns.ts`) и служебные подписи фокуса. */
const PLAN_FOCUS_EN: Record<string, string> = {
  'Фулбоди 3×/нед': 'Full Body 3×/week',
  'Верх/Низ 4×/нед': 'Upper/Lower 4×/week',
  'PPL 6×/нед': 'PPL 6×/week',
  'Rolling 3/1/3/1 (8 дней)': 'Rolling 3/1/3/1 (8 days)',
  'Rolling 4/1 (5 дней)': 'Rolling 4/1 (5 days)',
  'ТПТ-О-ТТП (7 дней)': 'Heavy/Pump/Heavy · Off · Heavy/Heavy/Pump (7 days)',
  'Arnold Split 6×/нед': 'Arnold Split 6×/week',
  'Торс/Конечности 4×/нед': 'Torso/Limbs 4×/week',
  'Bro Split 5×/нед': 'Bro Split 5×/week',
  'PHUL 4×/нед (Power+Hypertrophy)': 'PHUL 4×/week (Power+Hypertrophy)',
  'Фулбоди 2×/нед': 'Full Body 2×/week',
  'Push/Pull 4×/нед (каждая мышца 2×)': 'Push/Pull 4×/week (each muscle 2×)',
  'Верх/Низ 4×/нед (2 тяж + 2 памп)': 'Upper/Lower 4×/week (2 heavy + 2 pump)',
  'Фулбоди 4×/нед (продвинутая частота)': 'Full Body 4×/week (advanced frequency)',
  'PRO 8-дневный сплит (специализация)': 'PRO 8-day split (specialization)',
  'Glute Focus 4×/нед (женский)': 'Glute Focus 4×/week (female)',
  'Верх/Низ 5×/нед': 'Upper/Lower 5×/week',
  'Фулбоди 5×/нед': 'Full Body 5×/week',
  'Верх/Низ 6×/нед': 'Upper/Lower 6×/week',
  'PPL 3×/нед (полный цикл)': 'PPL 3×/week (full cycle)',
  'Bro Split 6×/нед': 'Bro Split 6×/week',
  'PPL×2 6×/нед (отдых посередине)': 'PPL×2 6×/week (rest in the middle)',
  'Верх/Низ 3×/нед (отдых после каждой)': 'Upper/Lower 3×/week (rest after each)',
  'Push/Pull/Legs 4×/нед': 'Push/Pull/Legs 4×/week',
  'Женский Glute Focus 3×/нед': 'Female Glute Focus 3×/week',
  'Женский Glute Focus 5×/нед': 'Female Glute Focus 5×/week',
  'Женский Glute Focus 6×/нед': 'Female Glute Focus 6×/week',
  'Женский Низ+Верх 4×/нед': 'Female Lower+Upper 4×/week',
  'Женский Bikini 5×/нед': 'Female Bikini 5×/week',
  'Женский Wellness 5×/нед': 'Female Wellness 5×/week',
  'Женский Верх+Ягодицы 4×/нед': 'Female Upper+Glutes 4×/week',
  'ББ-сплит': 'BB split',
  'Разовая тренировка': 'One-off workout',
  Фулбоди: 'Full Body',
  'Верх/Низ': 'Upper/Lower',
  upper_lower: 'Upper/Lower',
  fullbody: 'Full Body',
};

function localizePlanFocus(value: string): string {
  if (!value) return value;
  const exact = PLAN_FOCUS_EN[value];
  if (exact) return exact;
  return value
    .replace(/Фулбоди/g, 'Full Body')
    .replace(/Верх\/Низ/g, 'Upper/Lower')
    .replace(/Торс\/Конечности/g, 'Torso/Limbs')
    .replace(/Женский/g, 'Female')
    .replace(/Верх\+Ягодицы/g, 'Upper+Glutes')
    .replace(/Низ\+Верх/g, 'Lower+Upper')
    .replace(/×\/нед/g, '×/week')
    .replace(/(\d+)\s+дней/g, '$1 days');
}

const DAY_LETTER_EN: Record<string, string> = { А: 'A', Б: 'B', В: 'C', Г: 'D', Д: 'E' };
const WEEKDAY_EN: Record<string, string> = {
  Пн: 'Mon',
  Вт: 'Tue',
  Ср: 'Wed',
  Чт: 'Thu',
  Пт: 'Fri',
  Сб: 'Sat',
  Вс: 'Sun',
};

/** Метки дней плана: «День A», «План 1», «Нед1 Д1», будни — в EN; своё имя не трогаем. */
function localizeDayLabel(label: string): string {
  if (!label) return label;
  const weekDay = label.match(/^Нед(?:еля)?\s*(\d+)\s*[·\s-]*\s*Д(?:ень)?\s*(\d+)$/i);
  if (weekDay) return `Week ${weekDay[1]} Day ${weekDay[2]}`;
  const day = label.match(/^День\s+([A-Za-z0-9А-Яа-я])$/i);
  if (day) {
    const token = day[1];
    return `Day ${DAY_LETTER_EN[token.toUpperCase()] ?? token.toUpperCase()}`;
  }
  const plan = label.match(/^План\s+(\d+)$/i);
  if (plan) return `Plan ${plan[1]}`;
  return WEEKDAY_EN[label] ?? label;
}

/** Метки приёмов пищи из плана питания (`meal-plan-engine.ts`). */
const MEAL_LABEL_EN: Record<string, string> = {
  Завтрак: 'Breakfast',
  'Второй завтрак': 'Second breakfast',
  Обед: 'Lunch',
  Полдник: 'Afternoon snack',
  Перекус: 'Snack',
  Ужин: 'Dinner',
  Предтрен: 'Pre-workout',
  'Пост-трен': 'Post-workout',
};

function localizeMealLabel(label: string): string {
  if (!label) return label;
  if (MEAL_LABEL_EN[label]) return MEAL_LABEL_EN[label];
  const snack = label.match(/^Перекус\s+(\d+)$/);
  if (snack) return `Snack ${snack[1]}`;
  return label;
}

/** Метки расписания анализов (`labs-schedule.engine.ts`). */
const LAB_LABEL_EN: Record<string, string> = {
  'Базовые анализы (до курса)': 'Baseline labs (pre-cycle)',
  'Контроль 4 нед': 'Checkup 4 wk',
  'Контроль 8 нед (конец курса)': 'Checkup 8 wk (end of cycle)',
  'Анализы начала ПКТ': 'Labs at PCT start',
  'Контроль 2 нед ПКТ': 'Checkup 2 wk PCT',
  'Конец ПКТ': 'End of PCT',
  'Базовые мост': 'Bridge baseline',
  'Контроль 4 нед моста': 'Bridge checkup 4 wk',
  'Фертильность — полный профиль': 'Fertility — full panel',
  'Контроль 6 нед': 'Checkup 6 wk',
  'Повторная спермограмма (12 нед)': 'Repeat semen analysis (12 wk)',
  'Базовые анализы': 'Baseline labs',
  'Контроль 8 нед': 'Checkup 8 wk',
};

const LAB_TRIGGER_PREFIX = 'Препарат-триггер: ';
const LAB_TRIGGER_REASON_EN: Record<string, string> = {
  '17-α-алкилированные ААС — гепатотоксичность': '17-α-alkylated AAS — hepatotoxicity',
  'Тренболон — нейротоксичность + прогестогенная активность → пролактин, кортизол, щитовидная':
    'Trenbolone — neurotoxicity + progestogenic activity → prolactin, cortisol, thyroid',
  'Тренболон — гепатотоксичность (инъекционная форма)': 'Trenbolone — hepatotoxicity (injectable form)',
  'Нандролон — прогестогенная активность → риск гиперпролактинемии':
    'Nandrolone — progestogenic activity → hyperprolactinemia risk',
  'Тестостерон — эритропоэз → полицитемия': 'Testosterone — erythropoiesis → polycythemia',
  'Тестостерон — ароматизация → эстрадиол': 'Testosterone — aromatization → estradiol',
  'Тестостерон — дислипидемия (ЛПВП↓)': 'Testosterone — dyslipidemia (HDL↓)',
  'Болденон — высокий HCT-эффект': 'Boldenone — high HCT effect',
  'SARMs — гепатотоксичность при высоких дозах': 'SARMs — hepatotoxicity at high doses',
  'S-23 — выраженный HCT-эффект + подавление оси': 'S-23 — pronounced HCT effect + axis suppression',
  'Пептиды ГР → ИФР-1, инсулинорезистентность, щитовидная': 'GH peptides → IGF-1, insulin resistance, thyroid',
  'ИА — подавление E2 → риск остеопороза, дислипидемия': 'AI — E2 suppression → osteoporosis risk, dyslipidemia',
  'Кломид/Тамоксифен — мониторинг печени + оси ГГЯ каждые 4 нед':
    'Clomid/Tamoxifen — liver + HPG axis monitoring every 4 weeks',
  'Инсулин — гликемия, инсулинорезистентность, калий': 'Insulin — glycemia, insulin resistance, potassium',
  'Каберголин/Бромокриптин — риск вальвулопатии': 'Cabergoline/Bromocriptine — valvulopathy risk',
};

function localizeLabLabel(label: string): string {
  if (!label) return label;
  if (LAB_LABEL_EN[label]) return LAB_LABEL_EN[label];
  if (label.startsWith(LAB_TRIGGER_PREFIX)) {
    const reason = label.slice(LAB_TRIGGER_PREFIX.length);
    return `Drug trigger: ${LAB_TRIGGER_REASON_EN[reason] ?? reason}`;
  }
  return label;
}

/* ═══════════════════════════════════════════════════════════════════════
   1. Тренировки
   ═══════════════════════════════════════════════════════════════════════ */

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Math.trunc(num(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Тренировочный ли день — ЕДИНОЕ правило `engines/training-day.engine`: график
 * недели, «через день» и цикл «работа/отдых». Якорь цикла — старт плана
 * (`he_pl_runtime.startDate`): без него виджет и плеер считали фазу иначе, чем
 * планёр. Своя копия здесь расходилась с ними (дни 4–5 плана, дни отдыха).
 */
function isTrainingDayFor(training: JsonRecord | null, iso: string, anchorIso?: unknown): boolean {
  return engineTrainingDay(training as unknown as TrainingSettingsLike, iso, anchorIso);
}

/** Какой день плана (`he_pl_runtime.days`) соответствует дате. */
function pickTrainingDayIndex(ctx: AgendaContext, training: JsonRecord | null, iso: string, planDays: number): number {
  // Число сессий недели нужно только старому пути без якоря (`pattern`-ротация).
  const weekStart = shiftIsoDate(iso, -mondayIndex(iso));
  let doneThisWeek = 0;
  for (const date of ctx.sessionDates) {
    if (date >= weekStart && date <= iso) doneThisWeek += 1;
  }
  return enginePickPlanDayIndex({
    iso,
    training: training as unknown as TrainingSettingsLike,
    planDays,
    startDate: ctx.runtime?.startDate,
    planDayOfWeeks: (ctx.runtimeDays as Array<{ dayOfWeek?: unknown }>).map((day) => day?.dayOfWeek),
    sessionsThisWeek: doneThisWeek,
  });
}

/**
 * Тренировочный ли день для агенды: расписание плана важнее профиля. Если
 * программа задала все дни недели, 4-дневный план при 3-дневном профиле не
 * теряет день; иначе действует график профиля (прежнее поведение).
 */
function isPlanTrainingDay(ctx: AgendaContext, training: JsonRecord | null, iso: string): boolean {
  // До старта плана тренировок нет даже на буднях плана (иначе агенда и preWO
  // уезжали на неделю раньше). Битый startDate не должен прятать всю агенду.
  const rawStart = typeof ctx.runtime?.startDate === 'string' ? ctx.runtime.startDate.slice(0, 10) : '';
  const start = isIsoDate(rawStart) ? rawStart : '';
  if (start && iso < start) return false;
  const weekdays = planActiveWeekdays(ctx.runtimeDays as Array<{ dayOfWeek?: unknown; exercises?: unknown }>);
  if (weekdays) return weekdays.includes(mondayIndex(iso));
  return isTrainingDayFor(training, iso, ctx.runtime?.startDate);
}

function trainingEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const training = ctx.profile?.training ?? null;
  // План самодостаточен: без профиля дни берутся из расписания программы.
  if (ctx.runtimeDays.length === 0) return [];
  const schedule = training && isRecord(training.schedule) ? (training.schedule as { startTime?: unknown }) : null;
  const startTime = validTime(schedule?.startTime);
  const en = ctx.locale === 'en';
  const rawFocus = text(ctx.runtime?.focus, 60);
  const focus = en ? localizePlanFocus(rawFocus) : rawFocus;
  const out: CoachAgendaEvent[] = [];

  eachDate(from, to, (iso) => {
    if (!isPlanTrainingDay(ctx, training, iso)) return;
    const idx = pickTrainingDayIndex(ctx, training, iso, ctx.runtimeDays.length);
    const day = ctx.runtimeDays[idx % ctx.runtimeDays.length];
    if (!isRecord(day)) return;
    const rawLabel = text(day.label, 40);
    const label = (rawLabel ? (en ? localizeDayLabel(rawLabel) : rawLabel) : '') || (en ? 'Workout' : 'Тренировка');
    const exercises = asArray(day.exercises).filter(isRecord);
    const sets = exercises.reduce((sum, ex) => sum + asArray(ex.targetSets).length, 0);
    const title = focus && focus !== label ? `${focus} · ${label}` : label;
    const detail = [
      exercises.length > 0
        ? en
          ? `${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'}`
          : `${exercises.length} упр.`
        : '',
      sets > 0 ? (en ? `${sets} ${sets === 1 ? 'set' : 'sets'}` : `${sets} подх.`) : '',
    ]
      .filter(Boolean)
      .join(' · ');
    pushEvent(out, {
      id: `agenda:training:${iso}`,
      source: 'training',
      date: iso,
      time: startTime,
      title,
      detail,
      done: ctx.sessionDates.has(iso),
    });
  });

  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   1b. Кардио (активный кардио-цикл)
   ═══════════════════════════════════════════════════════════════════════ */

const CARDIO_TYPE_LABEL: Record<string, string> = {
  zone2: 'Zone 2',
  hiit: 'HIIT',
  miss: 'MISS',
  recovery: 'Recovery',
};

function cardioEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const cycle = ctx.cardioCycle;
  if (!cycle) return [];
  const en = ctx.locale === 'en';
  const out: CoachAgendaEvent[] = [];
  eachDate(from, to, (iso) => {
    let scheduled: ReturnType<typeof cardioSessionsForDate> = null;
    try {
      scheduled = cardioSessionsForDate(cycle, iso);
    } catch {
      return;
    }
    if (!scheduled || scheduled.sessions.length === 0) return;
    scheduled.sessions.forEach((session, i) => {
      const type = text(session.type, 20);
      const label = CARDIO_TYPE_LABEL[type] ?? (type || (en ? 'Cardio' : 'Кардио'));
      const minutes = Math.max(0, Math.round(num(session.durationMin)));
      const equipment = text(session.equipment, 20);
      pushEvent(out, {
        id: `agenda:cardio:${iso}:${i}`,
        source: 'cardio',
        date: iso,
        time: '',
        title: `${label}${minutes > 0 ? ` · ${minutes} ${en ? 'min' : 'мин'}` : ''}`,
        detail: [text(session.purpose, 100), equipment].filter(Boolean).join(' · '),
        done: ctx.cardioDone.has(iso),
      });
    });
  });
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   2. Инъекции
   ═══════════════════════════════════════════════════════════════════════ */

function injectionEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const out: CoachAgendaEvent[] = [];
  for (const [idx, raw] of ctx.injectionSchedule.entries()) {
    if (!isRecord(raw) || raw.active === false) continue;
    const substance = text(raw.substance, 60);
    if (!substance) continue;
    const days = asArray(raw.daysOfWeek)
      .map((d) => Number(d))
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (days.length === 0) continue;
    const dose = text(raw.dose, 20);
    const time = validTime(raw.time);

    eachDate(from, to, (iso) => {
      if (!days.includes(mondayIndex(iso))) return;
      pushEvent(out, {
        // idx — чтобы две схемы с одинаковым названием не дали один React-ключ.
        id: `agenda:injections:${idx}:${iso}`,
        source: 'injections',
        date: iso,
        time,
        title: `${ctx.locale === 'en' ? 'Injection' : 'Инъекция'} · ${substance}${dose ? ` ${dose}` : ''}`,
        detail: [text(raw.zone, 40), text(raw.notes, 80)].filter(Boolean).join(' · '),
        done: ctx.injectionDone.has(`${iso}|${substance.toLowerCase()}`),
      });
    });
  }
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   3. Приёмы пищи + 4. Закупка продуктов (общий источник — активный рацион)
   ═══════════════════════════════════════════════════════════════════════ */

const DEFAULT_MEAL_TIMES: Record<string, string> = {
  breakfast: '08:00',
  lunch: '13:00',
  dinner: '19:00',
  snack: '16:00',
  presleep: '22:00',
  preworkout: '07:00',
  postworkout: '10:00',
  intra: '09:30',
};

const FALLBACK_MEAL_TIMES = ['08:00', '13:00', '19:00', '16:00', '22:00'];

/** День рациона, соответствующий дате (недельный/3-дневный цикл от даты плана). */
function planDayForDate(plan: MealPlanLike | null, iso: string): JsonRecord | null {
  if (!plan) return null;
  const base = validIso(plan.date);
  const week = isRecord(plan.weekPlan) ? asArray(plan.weekPlan.days) : [];
  const three = isRecord(plan.threeDayPlan) ? asArray(plan.threeDayPlan.days) : [];
  const cycle = week.length > 0 ? week : three;
  if (base && cycle.length > 0) {
    const diff = daysBetween(base, iso);
    const idx = ((diff % cycle.length) + cycle.length) % cycle.length;
    const picked = cycle[idx];
    if (isRecord(picked)) return picked;
  }
  return isRecord(plan.dayPlan) ? plan.dayPlan : null;
}

function mealTimeOf(meal: JsonRecord, index: number): string {
  const direct = validTime(meal.time);
  if (direct) return direct;
  const type = text(meal.type, 24).toLowerCase();
  return DEFAULT_MEAL_TIMES[type] ?? FALLBACK_MEAL_TIMES[Math.min(index, FALLBACK_MEAL_TIMES.length - 1)] ?? '';
}

function mealsForDate(ctx: AgendaContext, iso: string): { meals: SuppTimingMeal[]; day: JsonRecord | null } {
  const day = planDayForDate(ctx.nutritionPlan, iso);
  const rawMeals = asArray(day?.meals).filter(isRecord);
  const meals: SuppTimingMeal[] = rawMeals.map((m, i) => ({
    type: text(m.type, 24),
    label: text(m.label, 40) || (ctx.locale === 'en' ? `Meal ${i + 1}` : `Приём ${i + 1}`),
    time: mealTimeOf(m, i),
    items: asArray(m.items)
      .filter(isRecord)
      .map((it) => ({
        id: text(it.id, 40),
        name: text(it.name, 60),
        f: num(it.f),
      })),
  }));
  return { meals, day };
}

const MEAL_TYPE_ALIASES: Record<string, readonly string[]> = {
  breakfast: ['breakfast', 'завтрак'],
  lunch: ['lunch', 'обед'],
  dinner: ['dinner', 'ужин'],
  snack: ['snack', 'snacks', 'перекус', 'снек'],
  presleep: ['presleep', 'pre_sleep', 'перед сном', 'на ночь'],
  preworkout: ['preworkout', 'pre_workout', 'перед тренировкой'],
  postworkout: ['postworkout', 'post_workout', 'после тренировки'],
  intra: ['intra', 'во время тренировки'],
};

function normalizeMealKey(value: unknown): string {
  return text(value, 60).toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

/**
 * План хранит тип приёма по-английски (`breakfast`), а дневник — русскими
 * подписями («Завтрак», «Перекус») или своим названием приёма. Сверяем и по
 * типу с синонимами, и по подписи, и по точному имени (trim/lowercase).
 */
function mealKeyMatches(mealType: string, mealLabel: string, diaryKey: string): boolean {
  const key = normalizeMealKey(diaryKey);
  if (!key) return false;
  const type = normalizeMealKey(mealType);
  const label = normalizeMealKey(mealLabel);
  if ((type && key === type) || (label && key === label)) return true;
  const aliases = MEAL_TYPE_ALIASES[type];
  return !!aliases && aliases.some((alias) => normalizeMealKey(alias) === key);
}

function mealLogged(ctx: AgendaContext, iso: string, type: string, label: string): boolean {
  if (!ctx.foodDiary) return false;
  const day = ctx.foodDiary[iso];
  if (!isRecord(day) || !isRecord(day.meals)) return false;
  for (const [key, items] of Object.entries(day.meals)) {
    if (!Array.isArray(items) || items.length === 0) continue;
    if (mealKeyMatches(type, label, key)) return true;
  }
  return false;
}

function mealEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  if (!ctx.nutritionPlan) return [];
  const en = ctx.locale === 'en';
  const out: CoachAgendaEvent[] = [];
  eachDate(from, to, (iso) => {
    const { meals, day } = mealsForDate(ctx, iso);
    const rawMeals = asArray(day?.meals).filter(isRecord);
    meals.forEach((meal, i) => {
      if (!meal.items || meal.items.length === 0) return;
      const totals = isRecord(rawMeals[i]?.totals) ? (rawMeals[i].totals as JsonRecord) : null;
      const kcal = num(totals?.kcal);
      const names = meal.items.map((it) => text(it.name, 60)).filter(Boolean);
      const shown = names.slice(0, 3).join(', ');
      const rest = names.length > 3 ? ` +${names.length - 3}` : '';
      const detailParts = [shown + rest];
      if (kcal > 0) detailParts.push(`${Math.round(kcal)} ${en ? 'kcal' : 'ккал'}`);
      pushEvent(out, {
        id: `agenda:meals:${iso}:${i}`,
        source: 'meals',
        date: iso,
        time: meal.time,
        title: en ? localizeMealLabel(meal.label) : meal.label,
        detail: detailParts.filter(Boolean).join(' · '),
        done: mealLogged(ctx, iso, meal.type, meal.label),
      });
    });
  });
  return out;
}

function foodShopEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const plan = ctx.nutritionPlan;
  if (!plan) return [];
  const items = asArray(plan.shoppingList)
    .filter(isRecord)
    .filter((it) => text(it.name, 60) !== '');
  if (items.length === 0) return [];

  // Список покрывает цикл рациона: неделю — ставим на старт недели,
  // 3 дня — на старт трёхдневки, дневной — раз в неделю (иначе шум каждый день).
  const week = isRecord(plan.weekPlan) ? asArray(plan.weekPlan.days) : [];
  const three = isRecord(plan.threeDayPlan) ? asArray(plan.threeDayPlan.days) : [];
  const cycleDays = week.length > 0 ? 7 : three.length > 0 ? 3 : 7;
  const base = validIso(plan.date) ?? shiftIsoDate(ctx.today, -mondayIndex(ctx.today));
  const names = items.map((it) => text(it.name, 40)).filter(Boolean);
  const detail = `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` +${names.length - 4}` : ''}`;

  const out: CoachAgendaEvent[] = [];
  eachDate(from, to, (iso) => {
    const diff = daysBetween(base, iso);
    if (((diff % cycleDays) + cycleDays) % cycleDays !== 0) return;
    pushEvent(out, {
      id: `agenda:food_shop:${iso}`,
      source: 'food_shop',
      date: iso,
      time: '',
      title:
        ctx.locale === 'en'
          ? `Food shopping · ${items.length} ${items.length === 1 ? 'item' : 'items'}`
          : `Закупка продуктов · ${items.length} поз.`,
      detail,
      done: false,
    });
  });
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   5. Приём БАДов · 5b. Образ жизни (отдельно от БАДов)
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * «Образ жизни» из калькулятора поддержки (`FOUNDATION_ITEMS`, kind=lifestyle).
 * Электролиты — минерал, остаются в БАДах: это всё-таки приём, а не привычка.
 */
const LIFESTYLE_SUPPORT_IDS: ReadonlySet<string> = new Set([
  'hydration',
  'cardio_aerobic',
  'daily_steps',
  'no_smoking',
  'no_alcohol',
]);

export const isLifestyleSupportId = (id: string): boolean =>
  LIFESTYLE_SUPPORT_IDS.has(
    String(id ?? '')
      .trim()
      .toLowerCase(),
  );

const SUPP_SLOT_TITLE: Record<SuppSlotKey, string> = {
  preWO: 'перед тренировкой',
  intra: 'во время тренировки',
  postWO: 'после тренировки',
  breakfast: 'завтрак',
  lunch: 'обед',
  dinner: 'ужин',
  presleep: 'перед сном',
  anytime: 'в течение дня',
};

const SUPP_SLOT_TITLE_EN: Record<SuppSlotKey, string> = {
  preWO: 'pre-workout',
  intra: 'intra-workout',
  postWO: 'post-workout',
  breakfast: 'breakfast',
  lunch: 'lunch',
  dinner: 'dinner',
  presleep: 'before sleep',
  anytime: 'during the day',
};

const LIFESTYLE_NAME_EN: Record<string, string> = {
  hydration: 'Hydration',
  cardio_aerobic: 'Aerobic cardio',
  daily_steps: 'Daily activity (10,000+ steps)',
  no_smoking: 'Smoking cessation',
  no_alcohol: 'Alcohol cessation',
};

/**
 * F-04/F-03: вещество считается принятым, только если приняты ВСЕ его единицы:
 * обычная запись — taken=true; запись со слотами доз — все слоты taken=true.
 * Частичный приём (утро принято, вечер нет) не закрывает событие агенды.
 */
function takenSubstances(ctx: AgendaContext, iso: string): Set<string> {
  const out = new Set<string>();
  const subs = ctx.supportDiary.get(iso);
  if (!subs) return out;
  for (const [id, raw] of Object.entries(subs)) {
    if (!isRecord(raw)) continue;
    const units = intakeDoseUnits(raw);
    if (units.total > 0 && units.taken >= units.total) out.add(id);
  }
  return out;
}

/**
 * Время старта тренировки в минутах от полуночи — из графика профиля
 * (`schedule.startTime`). Без валидного времени не выдумываем окно preWO/intra.
 */
function trainingStartMinutes(training: JsonRecord | null): number | undefined {
  const schedule = training && isRecord(training.schedule) ? training.schedule : null;
  const start = validTime(schedule?.startTime);
  if (!start) return undefined;
  return Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
}

function supplementEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  // «Образ жизни» — не приём БАДов: у него свой источник и своя строка.
  const planIds = ctx.supplementPlan.filter((id) => !isLifestyleSupportId(id));
  if (planIds.length === 0) return [];
  const training = ctx.profile?.training ?? null;
  const personal = ctx.profile?.personal ?? null;
  const en = ctx.locale === 'en';
  const weightKg = Math.max(30, num(personal?.weight) || 80);
  const sex = text(personal?.sex, 10) === 'female' ? 'female' : 'male';
  const goal = text(training?.primaryGoal, 20) || undefined;
  // Окно тренировки: без него preWO уезжал к завтраку, а intra — в «любой приём».
  const trainStartMin = trainingStartMinutes(training);

  // В EN-показе имя вещества — английское из каталога поддержки (RU-дефолт прежний).
  const supplements = planIds.map((id) => ({ id, nameRu: en ? supportNameEn(id) : supportNameRu(id) }));
  const out: CoachAgendaEvent[] = [];

  eachDate(from, to, (iso) => {
    const { meals } = mealsForDate(ctx, iso);
    const trainingDay = isPlanTrainingDay(ctx, training, iso);
    let trainDurationMin: number | undefined;
    if (trainingDay && ctx.runtimeDays.length > 0) {
      const idx = pickTrainingDayIndex(ctx, training, iso, ctx.runtimeDays.length);
      const day = ctx.runtimeDays[idx % ctx.runtimeDays.length];
      if (isRecord(day)) {
        const duration = num(day.durationMin) || num(day.duration);
        if (duration > 0) trainDurationMin = Math.round(duration);
      }
    }
    let timing;
    try {
      timing = buildSupplementTiming({
        supplements,
        meals,
        isTrainingDay: trainingDay,
        trainStartMin: trainingDay ? trainStartMin : undefined,
        trainDurationMin,
        weightKg,
        sex,
        goal,
      });
    } catch {
      return;
    }
    if (!timing || timing.slots.length === 0) return;
    const taken = takenSubstances(ctx, iso);
    for (const slot of timing.slots) {
      const names = slot.items.map((it) => text(it.name, 60)).filter(Boolean);
      if (names.length === 0) continue;
      const done = slot.items.every((it) => taken.has(it.id));
      pushEvent(out, {
        id: `agenda:supplements:${iso}:${slot.slot}`,
        source: 'supplements',
        date: iso,
        time: validTime(slot.time),
        title:
          ctx.locale === 'en'
            ? `Supplements · ${SUPP_SLOT_TITLE_EN[slot.slot] ?? 'intake'}`
            : `БАДы · ${SUPP_SLOT_TITLE[slot.slot] ?? 'приём'}`,
        detail: names.join(', '),
        done,
      });
    }
  });

  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   5c. Образ жизни — ежедневные привычки из плана поддержки
   ═══════════════════════════════════════════════════════════════════════ */

function lifestyleEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const ids = ctx.supplementPlan.filter(isLifestyleSupportId);
  if (ids.length === 0) return [];
  const en = ctx.locale === 'en';
  const out: CoachAgendaEvent[] = [];
  eachDate(from, to, (iso) => {
    const taken = takenSubstances(ctx, iso);
    for (const id of ids) {
      pushEvent(out, {
        id: `agenda:lifestyle:${iso}:${id}`,
        source: 'lifestyle',
        date: iso,
        time: '',
        title: en ? (LIFESTYLE_NAME_EN[id] ?? supportNameEn(id)) : supportNameRu(id),
        detail: en ? 'From the support plan · daily' : 'Из плана поддержки · ежедневно',
        done: taken.has(id),
      });
    }
  });
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   5d. Взвешивание и привычки (трекеры)
   ═══════════════════════════════════════════════════════════════════════ */

function weighEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const reminder = ctx.weighReminder;
  if (!reminder) return [];
  const en = ctx.locale === 'en';
  const out: CoachAgendaEvent[] = [];
  eachDate(from, to, (iso) => {
    pushEvent(out, {
      id: `agenda:weigh:${iso}`,
      source: 'weigh',
      date: iso,
      time: reminder.time,
      title: en ? 'Weigh-in' : 'Взвешивание',
      detail: en
        ? 'Reminder from “Reminders” · actual value from the weight diary'
        : 'Напоминание из «Напоминаний» · факт из дневника веса',
      done: ctx.weightDone.has(iso),
    });
  });
  return out;
}

function habitsEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  if (ctx.habits.length === 0) return [];
  const out: CoachAgendaEvent[] = [];
  eachDate(from, to, (iso) => {
    for (const habit of ctx.habits) {
      const name = text(habit.name, 60);
      if (!name) continue;
      const habitId = text(habit.id, 60) || name;
      const done = asArray(habit.completions).some(
        (row) => isRecord(row) && validIso(row.date) === iso && row.done === true,
      );
      pushEvent(out, {
        id: `agenda:habits:${iso}:${habitId}`,
        source: 'habits',
        date: iso,
        time: '',
        title: name,
        detail: text(habit.target, 40),
        done,
      });
    }
  });
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   6. Закупка БАДов / фармы (корзина + старт курса) + 7. Анализы
   ═══════════════════════════════════════════════════════════════════════ */
function isPharmaCartItem(item: JsonRecord): boolean {
  const category = text(item.category, 20).toLowerCase();
  if (category === 'pharma') return true;
  if (category === 'supplement' || category === 'vitamin') return false;
  const rawId = text(item.id, 80);
  if (!rawId) return false;
  // Реальные экраны фармы/пептидов кладут в supportCart только {id,name,dose,timing}
  // без category — узнаём вещество по лёгкому индексу id (без статического
  // импорта тяжёлых PHARMA_DB/PEPTIDE_DB в чанк календаря).
  if (isKnownPharmaOrPeptideId(rawId)) return true;
  const id = rawId.toLowerCase();
  if (isKnownPharmaOrPeptideId(id)) return true;
  return id.startsWith('pharma_') || id.includes('injection');
}

/** Позиция корзины без id/названия — мусор из старых версий, её не показываем. */
function isCartItem(item: JsonRecord): boolean {
  return typeof item.id === 'string' ? text(item.id, 80) !== '' : text(item.name, 60) !== '';
}

function cartNames(items: JsonRecord[], en = false): string {
  const names = items
    .map((it) => {
      const id = text(it.id, 80);
      const stored = text(it.name, 40);
      if (!en) return stored || supportNameRu(id);
      if (stored && !/[А-Яа-яЁё]/.test(stored)) return stored;
      const fromCatalog = text(catalogEntry(id)?.name ?? '', 40);
      if (fromCatalog) return fromCatalog;
      return stored || supportNameEn(id);
    })
    .filter(Boolean);
  return `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` +${names.length - 4}` : ''}`;
}

/** Ближайшие понедельники (день закупок) в диапазоне, не раньше сегодня. */
function mondayShopDates(ctx: AgendaContext, from: string, to: string): string[] {
  const out: string[] = [];
  const start = from > ctx.today ? from : ctx.today;
  eachDate(start, to, (iso) => {
    if (mondayIndex(iso) === 0) out.push(iso);
  });
  return out;
}

function cartShopEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const items = ctx.cart.filter(isCartItem);
  const supp = items.filter((it) => !isPharmaCartItem(it));
  const pharma = items.filter(isPharmaCartItem);
  if (supp.length === 0 && pharma.length === 0) return [];
  const en = ctx.locale === 'en';
  const dates = mondayShopDates(ctx, from, to);
  const out: CoachAgendaEvent[] = [];
  for (const iso of dates) {
    if (supp.length > 0) {
      pushEvent(out, {
        id: `agenda:supp_shop:${iso}`,
        source: 'supp_shop',
        date: iso,
        time: '',
        title: en
          ? `Supplement shopping · ${supp.length} ${supp.length === 1 ? 'item' : 'items'}`
          : `Закупка БАДов · ${supp.length} поз.`,
        detail: cartNames(supp, en),
        done: false,
      });
    }
    if (pharma.length > 0) {
      pushEvent(out, {
        id: `agenda:pharma_shop:${iso}:cart`,
        source: 'pharma_shop',
        date: iso,
        time: '',
        title: en
          ? `Pharma shopping · ${pharma.length} ${pharma.length === 1 ? 'item' : 'items'}`
          : `Закупка фармы · ${pharma.length} поз.`,
        detail: cartNames(pharma, en),
        done: false,
      });
    }
  }
  return out;
}

function pharmaCourseEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const start = validIso(ctx.profile?.pharma?.courseStartDate);
  if (!start) return [];
  const en = ctx.locale === 'en';
  const out: CoachAgendaEvent[] = [];
  if (start >= from && start <= to) {
    pushEvent(out, {
      id: `agenda:pharma_shop:${start}:start`,
      source: 'pharma_shop',
      date: start,
      time: '',
      title: en ? 'Pharma cycle start' : 'Старт курса фармы',
      detail: en ? 'Date from profile (pharma → cycle start).' : 'Дата из профиля (фарма → старт курса).',
      done: false,
    });
  }
  const prep = shiftIsoDate(start, -7);
  if (prep >= from && prep <= to) {
    pushEvent(out, {
      id: `agenda:pharma_shop:${prep}:prep`,
      source: 'pharma_shop',
      date: prep,
      time: '',
      title: en ? 'Prepare pharma for the cycle' : 'Подготовить фарму к курсу',
      detail: en ? 'One week before start: check stock and doses.' : 'За неделю до старта: проверьте наличие и дозы.',
      done: false,
    });
  }
  return out;
}

/**
 * `profile.pharma.currentSubstances` (зеркало course_log) → `CourseEntry[]`,
 * чтобы триггеры препаратов в расписании анализов реально срабатывали.
 * Поддерживаем и новый формат (id/doseMg/unit/startWeek/endWeek), и старые
 * имена полей (substanceId/doseValue/doseMgWeek).
 */
function readCurrentCourseEntries(pharma: JsonRecord | null): CourseEntry[] {
  const out: CourseEntry[] = [];
  for (const [idx, row] of asArray(pharma?.currentSubstances).entries()) {
    if (!isRecord(row)) continue;
    const substanceId = text(row.substanceId ?? row.id, 80);
    if (!substanceId) continue;
    const frequencyRaw = row.frequency ?? row.freq;
    const frequency =
      typeof frequencyRaw === 'number' && Number.isFinite(frequencyRaw)
        ? frequencyRaw
        : text(frequencyRaw, 20) || 'weekly';
    out.push({
      id: text(row.id, 80) || `${substanceId}_${idx + 1}`,
      substanceId,
      doseValue: num(row.doseValue ?? row.doseMg ?? row.doseMgWeek ?? row.weeklyDose),
      doseUnit: text(row.doseUnit ?? row.unit, 20) || 'mg',
      frequency,
      startWeek: clampInt(row.startWeek, 0, 520, 0),
      endWeek: clampInt(row.endWeek, 0, 520, 12),
    });
  }
  return out;
}

function labEvents(ctx: AgendaContext, from: string, to: string): CoachAgendaEvent[] {
  const pharma = ctx.profile?.pharma;
  const start = validIso(pharma?.courseStartDate);
  if (!start) return [];
  const phase = text(pharma?.phase, 20) || 'baseline';
  const courseEntries = readCurrentCourseEntries(pharma ?? null);
  const currentWeek = Math.max(0, Math.floor(daysBetween(start, ctx.today) / 7));
  let schedule;
  try {
    schedule = generateLabSchedule({ phase, courseStartDate: start, courseEntries, currentWeek });
  } catch {
    return [];
  }
  const out: CoachAgendaEvent[] = [];
  for (const item of schedule) {
    const week = clampInt((item as { week?: unknown }).week, 0, 520, 0);
    const iso = shiftIsoDate(start, week * 7);
    if (iso < from || iso > to) continue;
    const labs = Array.isArray(item.labs) ? item.labs : [];
    const en = ctx.locale === 'en';
    const rawLabel = text(item.label, 200);
    // id события не зависит от локали — правки времени в планёре не теряются при смене языка.
    const idLabel = text(rawLabel, 60) || 'Контроль';
    const label = (en ? text(localizeLabLabel(rawLabel), 60) : text(rawLabel, 60)) || (en ? 'Checkpoint' : 'Контроль');
    pushEvent(out, {
      id: `agenda:labs:${start}:${week}:${idLabel}`,
      source: 'labs',
      date: iso,
      time: '',
      title: `${en ? 'Labs' : 'Анализы'} · ${label}`,
      detail: `${labs.slice(0, 5).join(', ')}${labs.length > 5 ? ` +${labs.length - 5}` : ''}`,
      done: false,
    });
  }
  return out;
}

/* ═══════════════════════════════════════════════════════════════════════
   Правки времени авто-событий
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * Время, которое человек поправил в планёре, поверх времени источника.
 * Ключ — id конкретного события (он включает дату): правка «на этот день»,
 * а не тихая подмена всей серии. Источник при этом не меняется — планёр
 * лишь хранит поправку и применяет её при сборке.
 */
export function readAgendaTimeOverrides(storage: AgendaStorage | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!storage) return out;
  const parsed = readJson(storage, AGENDA_TIME_KEY);
  if (!isRecord(parsed) || parsed.version !== 1 || !isRecord(parsed.times)) return out;
  for (const [rawId, rawTime] of Object.entries(parsed.times)) {
    const id = text(rawId, 160);
    const time = validTime(rawTime);
    if (id && time) out[id] = time;
  }
  return out;
}

/**
 * Поставить/сбросить время события. `null` или `''` — вернуть время источника.
 * Возвращает актуальную карту (для состояния UI).
 */
export interface AgendaTimeOverrideWriteResult {
  ok: boolean;
  times: Record<string, string>;
}

/**
 * Честная запись поправки времени: при квоте возвращает ok=false и карту до
 * записи, чтобы UI не оставлял «применённое» время, которого нет в хранилище.
 */
export function writeAgendaTimeOverrideChecked(
  storage:
    { getItem?: (key: string) => string | null; setItem?: (key: string, value: string) => void } | null | undefined,
  eventId: string,
  time: string | null,
): AgendaTimeOverrideWriteResult {
  const prev = readAgendaTimeOverrides(storage as AgendaStorage | null | undefined);
  const next: Record<string, string> = { ...prev };
  const id = text(eventId, 160);
  const valid = time ? validTime(time) : '';
  if (!id) return { ok: false, times: prev };
  // Невалидное непустое время — отвергаем, не сбрасывая существующую поправку.
  if (time && !valid) return { ok: false, times: prev };
  if (valid) next[id] = valid;
  else delete next[id];
  // localStorage не резиновый: старые поправки не должны расти вечно.
  const keys = Object.keys(next);
  if (keys.length > AGENDA_TIME_MAX) {
    for (const stale of keys.slice(0, keys.length - AGENDA_TIME_MAX)) delete next[stale];
  }
  if (!storage || typeof storage.setItem !== 'function') return { ok: false, times: prev };
  const payload = JSON.stringify({ version: 1, times: next });
  try {
    storage.setItem(AGENDA_TIME_KEY, payload);
    if (typeof storage.getItem === 'function' && storage.getItem(AGENDA_TIME_KEY) !== payload) {
      return { ok: false, times: prev };
    }
    return { ok: true, times: next };
  } catch {
    return { ok: false, times: prev };
  }
}

export function writeAgendaTimeOverride(
  storage:
    { getItem?: (key: string) => string | null; setItem?: (key: string, value: string) => void } | null | undefined,
  eventId: string,
  time: string | null,
): Record<string, string> {
  return writeAgendaTimeOverrideChecked(storage, eventId, time).times;
}

/** Применить поправки времени (и вернуть новые объекты только там, где меняли). */
export function applyAgendaTimeOverrides(
  events: readonly CoachAgendaEvent[],
  overrides: Record<string, string> | null | undefined,
): CoachAgendaEvent[] {
  if (!overrides) return [...events];
  return events.map((ev) => {
    const time = overrides[ev.id];
    return time ? { ...ev, time } : ev;
  });
}

/* ═══════════════════════════════════════════════════════════════════════
   Публичный сбор
   ═══════════════════════════════════════════════════════════════════════ */

function byDateThenTime(a: CoachAgendaEvent, b: CoachAgendaEvent): number {
  return (
    a.date.localeCompare(b.date) ||
    (a.time || '99:99').localeCompare(b.time || '99:99') ||
    a.title.localeCompare(b.title, 'ru')
  );
}

/**
 * Собрать авто-события за диапазон дат.
 *
 * Ничего не пишет и не бросает: каждый источник изолирован — кривые данные
 * одного модуля не должны оставить человека без календаря.
 */
export function collectAgenda(
  storage: AgendaStorage | null | undefined,
  opts: CollectAgendaOptions,
): CoachAgendaEvent[] {
  const from = validIso(opts.from) ?? localIsoDate();
  const toCandidate = validIso(opts.to) ?? from;
  const to = toCandidate < from ? from : toCandidate;
  const today = validIso(opts.today) ?? localIsoDate();
  const enabled = new Set<AgendaSourceId>(opts.sources ? sanitizeAgendaSources(opts.sources) : defaultAgendaSources());

  let ctx: AgendaContext;
  try {
    ctx = buildContext(storage, today, opts.locale === 'en' ? 'en' : 'ru');
  } catch {
    return [];
  }

  const out: CoachAgendaEvent[] = [];
  const safely = (run: () => CoachAgendaEvent[]): void => {
    try {
      out.push(...run());
    } catch {
      /* источник недоступен — остальные продолжают работать */
    }
  };

  if (enabled.has('training')) safely(() => trainingEvents(ctx, from, to));
  if (enabled.has('cardio')) safely(() => cardioEvents(ctx, from, to));
  if (enabled.has('injections')) safely(() => injectionEvents(ctx, from, to));
  if (enabled.has('supplements')) safely(() => supplementEvents(ctx, from, to));
  if (enabled.has('lifestyle')) safely(() => lifestyleEvents(ctx, from, to));
  if (enabled.has('meals')) safely(() => mealEvents(ctx, from, to));
  if (enabled.has('food_shop')) safely(() => foodShopEvents(ctx, from, to));
  if (enabled.has('supp_shop') || enabled.has('pharma_shop')) {
    safely(() => cartShopEvents(ctx, from, to).filter((ev) => enabled.has(ev.source)));
  }
  if (enabled.has('pharma_shop')) safely(() => pharmaCourseEvents(ctx, from, to));
  if (enabled.has('labs')) safely(() => labEvents(ctx, from, to));
  if (enabled.has('weigh')) safely(() => weighEvents(ctx, from, to));
  if (enabled.has('habits')) safely(() => habitsEvents(ctx, from, to));

  // Поправки времени — после сборки: сортировка дня учитывает именно то
  // время, которое человек видит в строках.
  const withTimes = applyAgendaTimeOverrides(out, readAgendaTimeOverrides(storage));
  return withTimes.sort(byDateThenTime);
}

/** Сгруппировать события по дате (ключ — YYYY-MM-DD). */
export function groupAgendaByDate(events: readonly CoachAgendaEvent[]): Record<string, CoachAgendaEvent[]> {
  const out: Record<string, CoachAgendaEvent[]> = {};
  for (const ev of events) {
    if (!out[ev.date]) out[ev.date] = [];
    out[ev.date].push(ev);
  }
  return out;
}

/** Сколько авто-событий на каждом дне — для точек в сетке календаря. */
export function countAgendaByDate(events: readonly CoachAgendaEvent[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ev of events) out[ev.date] = (out[ev.date] ?? 0) + 1;
  return out;
}

/** Сколько событий даёт каждый включённый источник — для подписей в чипах. */
export function countAgendaBySource(events: readonly CoachAgendaEvent[]): Record<AgendaSourceId, number> {
  const out = {} as Record<AgendaSourceId, number>;
  for (const src of AGENDA_SOURCES) out[src.id] = 0;
  for (const ev of events) out[ev.source] += 1;
  return out;
}
