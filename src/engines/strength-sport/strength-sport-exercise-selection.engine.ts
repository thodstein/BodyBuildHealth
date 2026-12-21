/**
 * strength-sport-exercise-selection.engine.ts — детерминированный выбор упражнений
 * слота для ТА/стронга (TP-B-04) + оценка/кап длительности сессии (TP-B-08).
 *
 * Чистый модуль: без DOM/storage/Date/random; вход не мутируется. Источник чисел
 * длительности — существующая формула builder/cycle-to-plan: `12 мин × упражнение + 10`.
 * Приоритеты выбора (стабильные, без RNG):
 *  - excludedExercises отсекаются всегда (case-insensitive);
 *  - контест-ивенты стронга (если переданы и есть в пуле) — высокий приоритет;
 *  - favoriteExercises — высокий приоритет (кроме excluded/фильтров пула);
 *  - weakPoints / focus — вес на целевые упражнения (как weakMultFor/volumeMultForExercise);
 *  - разнообразие: не повторять упражнения предыдущего дня/недели, если есть альтернативы;
 *  - классика в своём классе — приоритетнее lb-бонусов (как в selectDiverse);
 *  - tie-break — стабильный порядок id в переданном пуле (POOL_BY_TAG/каталог).
 *
 * Без новых входов (favorites/weakPoints/focus/contest/previousDay/recent пусты)
 * результат совпадает с прежним selectDiverse (классы/классика/lb/tie-break).
 */
import type { StrengthSportExercise } from './strength-sport.types';
import { SS_ANGLE_CLASSES } from './strength-sport-selection';
import { WL_WEAKPOINT_CORRECTION } from './strength-sport-weakpoint';
import { SM_WEAKPOINT_CORRECTION } from './strength-sport-sm-biomechanics.engine';
import { isFocusExercise } from './strength-sport-specialization';
import { isCarry } from './strength-sport-event-types';

export interface SelectExercisesForSlotArgs {
  pool: string[];
  count: number;
  tag: string;
  week: number;
  day: number;
  mode?: string;
  level?: string;
  focus?: string | null;
  weakPoints?: string[];
  favoriteExercises?: string[];
  excludedExercises?: string[];
  contestEvents?: string[];
  recentIdsByWeek?: Record<number, string[]>;
  previousDayIds?: string[];
}

export interface SelectionTrace {
  pool: number;
  afterFilters: number;
  chosen: string[];
  focus?: string | null;
  weakPoints?: string[];
}

export interface SelectExercisesForSlotResult {
  chosen: string[];
  trace: SelectionTrace;
}

/** Классика — первой в своём классе (семантика selectDiverse). */
const CLASSIC_FIRST: Record<string, string[]> = {
  full: ['snatch', 'clean_and_jerk'],
  snatch: ['snatch'],
  clean: ['clean_and_jerk'],
};

const LB_KEYWORDS = [
  'rdl',
  'snatch_pull',
  'clean_pull',
  'bulgarian',
  'cossack',
  'overhead_squat',
  'snatch_balance',
  'deficit',
];

function normalizeIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const s = item.trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

function lowerSet(raw: unknown): Set<string> {
  const out = new Set<string>();
  for (const s of normalizeIdList(raw)) out.add(s.toLowerCase());
  return out;
}

function lbScore(id: string): number {
  return LB_KEYWORDS.some((k) => id.includes(k)) ? 10 : 0;
}

/** Совпадение упражнения со слабой точкой (WL/SM коррекции + категории как weakMultFor). */
function matchesWeakPoint(id: string, weakLower: string[]): boolean {
  if (!weakLower.length) return false;
  const lc = id.toLowerCase();
  for (const w of weakLower) {
    const wl = (WL_WEAKPOINT_CORRECTION as any)[w];
    if (Array.isArray(wl) && wl.includes(id)) return true;
    const sml = (SM_WEAKPOINT_CORRECTION as any)[w];
    if (Array.isArray(sml) && (sml.includes(id) || sml.some((c: string) => lc.includes(c) || c.includes(lc)))) {
      return true;
    }
  }
  const isSn = lc.includes('snatch');
  const isCj = lc.includes('clean') || lc.includes('jerk');
  const isSq = lc.includes('squat');
  const isOh =
    lc.includes('press') ||
    lc.includes('ohp') ||
    lc.includes('log') ||
    id === 'bench_bar' ||
    lc.includes('axle') ||
    lc.includes('viking') ||
    lc.includes('circus');
  const isDl =
    lc.includes('deadlift') ||
    lc.includes('pull') ||
    id === 'rdl' ||
    lc.includes('car_deadlift') ||
    lc.includes('axle_deadlift');
  const isCarryId =
    isCarry(id) ||
    lc.includes('farmers') ||
    lc.includes('yoke') ||
    lc.includes('carry') ||
    lc.includes('sled') ||
    lc.includes('frame') ||
    lc.includes('husafell') ||
    lc.includes('conan') ||
    lc.includes('duck') ||
    lc.includes('truck') ||
    lc.includes('arm_over');
  const isStone = lc.includes('stone') || lc.includes('sandbag') || lc.includes('tire') || lc.includes('keg');
  const isGrip = lc.includes('farmers') || lc.includes('pinch') || lc.includes('axle') || lc.includes('grip');
  const has = (pred: (w: string) => boolean) => weakLower.some(pred);
  if (has((w) => ['log_dip', 'log_drive', 'log_lockout', 'log_clean'].includes(w)) && isOh) return true;
  if (has((w) => ['yoke_pickup', 'yoke_walk', 'yoke_turn'].includes(w)) && isCarryId) return true;
  if (has((w) => ['farmers_pickup', 'farmers_carry', 'farmers_grip'].includes(w)) && (isCarryId || isGrip)) return true;
  if (has((w) => ['stone_off_floor', 'stone_lap', 'stone_load'].includes(w)) && isStone) return true;
  if (has((w) => ['grip_support', 'farmers_grip'].includes(w)) && isGrip) return true;
  if (has((w) => w === 'core_brace') && (isCarryId || isStone || lc.includes('plank') || lc.includes('carry')))
    return true;
  if (has((w) => w.includes('snatch')) && isSn) return true;
  if (has((w) => w.includes('clean') || w.includes('jerk')) && isCj) return true;
  if (has((w) => w.includes('squat')) && isSq) return true;
  if (
    has(
      (w) =>
        w.includes('overhead') ||
        w.includes('press') ||
        w.includes('жим') ||
        w.includes('log_dip') ||
        w.includes('log_drive'),
    ) &&
    isOh
  )
    return true;
  if (has((w) => w.includes('deadlift') || w.includes('тяг') || w.includes('pull')) && isDl) return true;
  if (has((w) => w.includes('yoke') || w.includes('farmers') || w.includes('carry')) && isCarryId) return true;
  if (has((w) => w.includes('stone') || w.includes('кам') || w.includes('lap')) && isStone) return true;
  return false;
}

/**
 * Выбрать упражнения слота детерминированно из уже отфильтрованного пула.
 * Возвращает `{ chosen, trace }`; excluded никогда не возвращается; если пул пуст —
 * `chosen: []`; если пул непуст и count > 0 — `chosen` не пуст (сколько есть).
 */
export function selectExercisesForSlot(args: SelectExercisesForSlotArgs): SelectExercisesForSlotResult {
  const rawPool = Array.isArray(args?.pool)
    ? args.pool.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];
  const excluded = lowerSet(args?.excludedExercises);
  const filtered = rawPool.filter((id) => !excluded.has(id.toLowerCase()));
  const countRaw = Number(args?.count);
  const count = Number.isFinite(countRaw) && countRaw > 0 ? Math.trunc(countRaw) : 0;
  const weak = normalizeIdList(args?.weakPoints);
  const weakLower = weak.map((w) => w.toLowerCase());
  const focus = typeof args?.focus === 'string' && args.focus.trim() ? args.focus.trim() : null;
  const favorites = lowerSet(args?.favoriteExercises);
  const contest = lowerSet(args?.contestEvents);
  const prev = lowerSet(args?.previousDayIds);
  const weekKey = Number(args?.week);
  const recentRaw =
    args?.recentIdsByWeek && typeof args.recentIdsByWeek === 'object'
      ? ((args.recentIdsByWeek as any)[weekKey] ?? (args.recentIdsByWeek as any)[String(weekKey)])
      : undefined;
  const recent = lowerSet(recentRaw);

  const makeTrace = (chosen: string[]): SelectionTrace => {
    const trace: SelectionTrace = {
      pool: rawPool.length,
      afterFilters: filtered.length,
      chosen: [...chosen],
      focus,
    };
    if (weak.length) trace.weakPoints = weak;
    return trace;
  };

  if (count === 0 || filtered.length === 0) {
    return { chosen: [], trace: makeTrace([]) };
  }

  // Уникальные кандидаты в порядке пула (tie-break = стабильный порядок id).
  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const id of filtered) {
    const k = id.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    candidates.push(id);
  }
  const poolIndex = new Map<string, number>();
  candidates.forEach((id, i) => poolIndex.set(id, i));

  const baseScore = (id: string): number => {
    const lc = id.toLowerCase();
    let s = 0;
    if (favorites.has(lc)) s += 1000;
    if (contest.has(lc)) s += 500;
    if (weakLower.length && matchesWeakPoint(id, weakLower)) s += 300;
    if (focus && isFocusExercise(id, focus as any)) s += 200;
    s += lbScore(id);
    // Разнообразие — tie-break ниже lb-бонуса: не перебивает классику/коррекции/lb-приоритет,
    // но при равных альтернативах выбирает не повторявшееся вчера/на этой неделе.
    if (prev.has(lc)) s -= 5;
    if (recent.has(lc)) s -= 3;
    return s;
  };

  const sorted = [...candidates].sort(
    (a, b) => baseScore(b) - baseScore(a) || (poolIndex.get(a) as number) - (poolIndex.get(b) as number),
  );
  const classes = SS_ANGLE_CLASSES[args.tag];
  let chosen: string[] = [];
  if (!classes) {
    chosen = sorted.slice(0, count);
  } else {
    for (const [cls, ids] of Object.entries(classes)) {
      if (chosen.length >= count) break;
      const idSet = new Set(ids);
      const classicSet = new Set(CLASSIC_FIRST[cls] || []);
      const classCands = candidates.filter((id) => idSet.has(id) && !chosen.includes(id));
      if (!classCands.length) continue;
      classCands.sort((a, b) => {
        const sa = baseScore(a) + (classicSet.has(a) ? 50 : 0);
        const sb = baseScore(b) + (classicSet.has(b) ? 50 : 0);
        if (sb !== sa) return sb - sa;
        return (poolIndex.get(a) as number) - (poolIndex.get(b) as number);
      });
      chosen.push(classCands[0]);
    }
    for (const id of sorted) {
      if (chosen.length >= count) break;
      if (!chosen.includes(id)) chosen.push(id);
    }
  }

  return { chosen: chosen.slice(0, count), trace: makeTrace(chosen.slice(0, count)) };
}

// ——— TP-B-08: длительность сессии и детерминированный кап объёма ———

/** Максимальный размер decisionTrace (~24 КБ; при превышении — truncated + детерминированное сжатие). */
export const DECISION_TRACE_MAX_CHARS = 24 * 1024;

/**
 * Детерминированно ограничить размер trace: если JSON > maxChars, оставить
 * все недели + selections первой недели и флаг truncated:true; если всё ещё
 * больше — убрать selections/modifiers (флаг truncated сохраняется). Вход не мутируется.
 */
export function boundDecisionTrace<T extends Record<string, any>>(
  trace: T,
  maxChars: number = DECISION_TRACE_MAX_CHARS,
): T {
  if (!trace || typeof trace !== 'object') return trace;
  const sizeOf = (v: unknown): number => {
    try {
      return JSON.stringify(v).length;
    } catch {
      return Infinity;
    }
  };
  if (sizeOf(trace) <= maxChars) return trace;
  const weeks = Array.isArray((trace as any).weeks) ? (trace as any).weeks : [];
  const selections = Array.isArray((trace as any).selections) ? (trace as any).selections : [];
  const modifiers = Array.isArray((trace as any).modifiers) ? (trace as any).modifiers : [];
  const weekNums = selections.map((s: any) => Number(s?.week)).filter((n: number) => Number.isFinite(n));
  const firstWeek = weekNums.length ? Math.min(...weekNums) : null;
  const build = (keepSelections: boolean, keepModifiers: boolean, keepWeeks: boolean): T => {
    const out: any = { v: 1, weeks: keepWeeks ? weeks : [], truncated: true };
    if (keepSelections && firstWeek !== null) {
      const sel = selections.filter((s: any) => Number(s?.week) === firstWeek);
      if (sel.length) out.selections = sel;
    }
    if (keepModifiers && modifiers.length) out.modifiers = modifiers;
    return out as T;
  };
  const attempts: T[] = [
    build(true, true, true),
    build(true, false, true),
    build(false, false, true),
    build(false, false, false),
  ];
  for (const candidate of attempts) {
    if (sizeOf(candidate) <= maxChars) return candidate;
  }
  return attempts[attempts.length - 1];
}

export interface SessionDurationCapResult {
  exercises: StrengthSportExercise[];
  durationMin: number;
  capMin: number;
  changed: boolean;
  exercisesBefore: number;
  exercisesAfter: number;
  setsBefore: number;
  setsAfter: number;
  /** true — даже после сокращения минимум (primary) длиннее лимита; ниже минимума не режем. */
  minExceeded: boolean;
}

function sessionSets(ex: StrengthSportExercise): number {
  if (Array.isArray(ex.workSets)) return ex.workSets.length;
  const n = Number(ex.sets);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

function minSetsForExercise(ex: StrengthSportExercise): number {
  return ex.id === 'tire_flip' ? 1 : 2;
}

function cloneExerciseForCap(ex: StrengthSportExercise): StrengthSportExercise {
  return {
    ...ex,
    workSets: Array.isArray(ex.workSets) ? ex.workSets.map((ws) => ({ ...ws })) : [],
    warmupSets: Array.isArray(ex.warmupSets) ? ex.warmupSets.map((ws) => ({ ...ws })) : undefined,
  };
}

/**
 * Оценка длительности сессии — существующая формула builder/cycle-to-plan:
 * `12 × число упражнений + 10`; для masters builder клампит сверху 120.
 * Это эвристика приложения, не медицинская норма.
 */
export function estimateSessionDurationMin(exerciseCount: number, opts?: { masters?: boolean }): number {
  const n = Math.max(0, Math.trunc(Number(exerciseCount) || 0));
  const base = n * 12 + 10;
  return opts?.masters ? Math.min(120, base) : base;
}

/**
 * Детерминированно сократить сессию под лимит длительности:
 *  1) аксессуары (последние/наименее приоритетные): сеты до минимума (2; tire_flip — 1);
 *  2) при необходимости — убрать последние аксессуары (primary/соревновательные сохраняются);
 *  3) если даже минимум из primary длиннее лимита — не режем ниже минимума (minExceeded=true).
 * `sets = workSets.length` поддерживается; вход не мутируется (при изменении — копии).
 */
export function applySessionDurationCap(
  exercises: StrengthSportExercise[],
  capMin: number,
  opts?: { masters?: boolean },
): SessionDurationCapResult {
  const list = Array.isArray(exercises)
    ? exercises.filter((e): e is StrengthSportExercise => !!e && typeof e === 'object')
    : [];
  const setsBefore = list.reduce((a, e) => a + sessionSets(e), 0);
  const capRaw = Number(capMin);
  const capValid = Number.isFinite(capRaw) && capRaw > 0;
  const cap = capValid ? Math.round(capRaw) : 0;
  const initialDuration = estimateSessionDurationMin(list.length, opts);
  if (!capValid || initialDuration <= cap) {
    return {
      exercises: list.slice(),
      durationMin: initialDuration,
      capMin: cap,
      changed: false,
      exercisesBefore: list.length,
      exercisesAfter: list.length,
      setsBefore,
      setsAfter: setsBefore,
      minExceeded: false,
    };
  }

  const cur = list.map(cloneExerciseForCap);
  let changed = false;
  const protectedEx = (ex: StrengthSportExercise) => ex.role === 'primary';

  // 1) Сеты аксессуаров → минимум (не ниже 2; tire_flip — 1), с конца.
  for (let i = cur.length - 1; i >= 0; i--) {
    const ex = cur[i];
    if (protectedEx(ex)) continue;
    const minS = minSetsForExercise(ex);
    const work = Array.isArray(ex.workSets) ? ex.workSets : [];
    if (work.length > minS) {
      ex.workSets = work.slice(0, minS);
      ex.sets = ex.workSets.length;
      changed = true;
    }
  }

  // 2) Убрать последние аксессуары, пока оценка длительности выше cap (primary не трогаем).
  while (estimateSessionDurationMin(cur.length, opts) > cap) {
    if (cur.length <= 1) break;
    let idx = -1;
    for (let i = cur.length - 1; i >= 0; i--) {
      if (!protectedEx(cur[i])) {
        idx = i;
        break;
      }
    }
    if (idx < 0) break;
    cur.splice(idx, 1);
    changed = true;
  }

  const durationMin = estimateSessionDurationMin(cur.length, opts);
  const setsAfter = cur.reduce((a, e) => a + sessionSets(e), 0);
  return {
    exercises: cur,
    durationMin,
    capMin: cap,
    changed,
    exercisesBefore: list.length,
    exercisesAfter: cur.length,
    setsBefore,
    setsAfter,
    minExceeded: durationMin > cap,
  };
}
