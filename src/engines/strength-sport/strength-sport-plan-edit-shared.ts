import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportWeek,
} from './strength-sport.types';
import { appendDerivation, isPlanSourceShape } from './strength-sport-plan-source.engine';

export type PlanEditScope = 'all' | 'later';

export interface PlanEditLoc {
  week: number;
  day: number;
  exerciseId: string;
  /**
   * 0-based индекс среди вхождений exerciseId в сессии (для импортированных
   * планов с дублями id). Не задан → при дублях ошибка «правка неоднозначна».
   */
  occurrence?: number;
}

export interface PlanEditResult {
  ok: boolean;
  /** Новый план (вход не мутирован); отсутствует при ошибке. */
  plan?: StrengthSportPlan;
  /** Отсортированные номера реально изменённых недель. */
  changedWeeks: number[];
  warnings: string[];
  error?: string;
  /** Волна 17: человекочитаемое имя упражнения (addExerciseToSession). */
  exerciseName?: string;
  /** Волна 17: упражнение реально добавлено в сессию. */
  added?: boolean;
}

export const ERROR_NOT_FOUND = 'Упражнение/сессия не найдены в плане';
export const ERROR_LAST_EXERCISE = 'Нельзя удалить единственное упражнение сессии';
export const ERROR_AMBIGUOUS = 'Упражнение встречается в сессии несколько раз — правка неоднозначна';
export const ERROR_SESSION_NOT_FOUND = 'Сессия (неделя/день) не найдена в плане';
export const ERROR_UNKNOWN_EXERCISE = 'Упражнение не найдено в каталоге ТА/стронга';
export const ERROR_DUPLICATE_EXERCISE = 'Упражнение уже есть в этой сессии';
export const ERROR_WEEK_NOT_FOUND = 'Неделя не найдена в плане';
export const ERROR_DUPLICATE_WEEK_NUMBER = 'После дублирования недели возникли дубли номеров недель — правка отменена';
export const ERROR_MOVE_DIR = 'Направление перестановки должно быть -1 или 1';
export const ERROR_REORDER_WEEK_NUMBERS =
  'Перестановка недель невозможна: в плане есть дубли или некорректные номера недель';
export const ERROR_REORDER_DAY_NUMBERS =
  'Перестановка дней невозможна: в неделе есть дубли или некорректные номера дней';
export const WARN_COMPETITION_DATE_UNCHANGED =
  'Дата соревнований не изменена при дублировании недели — проверьте календарь.';

export function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Волна 2A: source производного плана — копия исходного source с записью derivedFrom.
 * Валидный source обязателен; невалидный/отсутствующий не трогаем (undefined).
 */
export function derivedSourceSS(plan: StrengthSportPlan, kind: string): StrengthSportPlan['source'] | undefined {
  const src = plan?.source;
  if (!src || !isPlanSourceShape(src)) return undefined;
  return appendDerivation(src, kind);
}

export function cloneValue<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // План — сериализуемые данные; ниже JSON-фолбэк.
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Глубокое сравнение данных плана: порядок ключей объектов не важен
 * (JSON.stringify давал ложное «изменено» при другом порядке ключей).
 * Ключи со значением undefined считаются отсутствующими (как в JSON).
 */
export function deepEqualPlanValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (typeof a === 'number' && Number.isNaN(a) && Number.isNaN(b)) return true;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqualPlanValue(a[i], b[i])) return false;
    }
    return true;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const aKeys = Object.keys(ao).filter((k) => ao[k] !== undefined);
  const bKeys = Object.keys(bo).filter((k) => bo[k] !== undefined);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(bo, k)) return false;
    if (!deepEqualPlanValue(ao[k], bo[k])) return false;
  }
  return true;
}

export function hasLaterWeeks(weeksData: StrengthSportWeek[], srcWeekNo: number): boolean {
  for (const wk of Array.isArray(weeksData) ? weeksData : []) {
    if (!wk || typeof wk !== 'object') continue;
    const n = finiteNum(wk.week);
    if (n !== null && n > srcWeekNo) return true;
  }
  return false;
}

export function isDeloadOrTaperWeek(week: StrengthSportWeek): boolean {
  return week.deload === true || (week as any).taper === true || String(week.phase || '') === 'deload';
}

export interface LocatedExercise {
  weekIndex: number;
  sessionIndex: number;
  exerciseIndex: number;
  week: StrengthSportWeek;
  session: StrengthSportSession;
  exercise: StrengthSportExercise;
}

export type LocateOutcome = { found: LocatedExercise; ambiguous: false } | { found: null; ambiguous: boolean };

export function locateExercise(
  plan: StrengthSportPlan | null | undefined,
  loc: Partial<PlanEditLoc> | null | undefined,
): LocateOutcome {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData) || !loc) {
    return { found: null, ambiguous: false };
  }
  const weekNum = finiteNum(loc.week);
  const dayNum = finiteNum(loc.day);
  const exId = typeof loc.exerciseId === 'string' ? loc.exerciseId : '';
  if (weekNum === null || dayNum === null || !exId) return { found: null, ambiguous: false };
  const weekIndex = plan.weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === weekNum);
  if (weekIndex < 0) return { found: null, ambiguous: false };
  const week = plan.weeksData[weekIndex];
  if (!Array.isArray(week.sessions)) return { found: null, ambiguous: false };
  const sessionIndex = week.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return { found: null, ambiguous: false };
  const session = week.sessions[sessionIndex];
  if (!Array.isArray(session.exercises)) return { found: null, ambiguous: false };
  const matches: number[] = [];
  for (let i = 0; i < session.exercises.length; i++) {
    const e = session.exercises[i];
    if (e && typeof e === 'object' && e.id === exId) matches.push(i);
  }
  if (matches.length === 0) return { found: null, ambiguous: false };
  let exerciseIndex: number;
  if (loc.occurrence !== undefined && loc.occurrence !== null) {
    // Явно выбрано вхождение (0-based среди вхождений этого id в сессии):
    // дубли не ломают правку импортированных планов. Вне диапазона/нецелое —
    // упражнение не найдено.
    const occ = finiteNum(loc.occurrence);
    if (occ === null || !Number.isInteger(occ) || occ < 0 || occ >= matches.length) {
      return { found: null, ambiguous: false };
    }
    exerciseIndex = matches[occ];
  } else {
    if (matches.length > 1) return { found: null, ambiguous: true };
    exerciseIndex = matches[0];
  }
  return {
    found: {
      weekIndex,
      sessionIndex,
      exerciseIndex,
      week,
      session,
      exercise: session.exercises[exerciseIndex],
    },
    ambiguous: false,
  };
}

export function fail(error: string): PlanEditResult {
  return { ok: false, changedWeeks: [], warnings: [], error };
}

/** Нормализация строки поиска: нижний регистр, ё→е, `_`/`-` → пробел, схлопывание пробелов. */
export function normalizeSearchTextSS(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
