/**
 * strength-sport-plan-edit.engine.ts — волна 16/17: правки плана ТА/стронга.
 *
 * Чистые действия (immutable, без Date/random, вход не мутируется):
 *  - applyExerciseToWeeks: применить упражнение из недели/дня ко всем/последующим
 *    неделям плана (полная копия workSets/warmupSets/сетов/веса/темпа/отдыха/
 *    комментария/характера; id/name — исходного упражнения). В целевой неделе
 *    берётся сессия того же дня; если такого дня нет — первая сессия недели
 *    с честным warning, что день не найден (волна 17); если упражнения там нет —
 *    неделя пропускается с warning (новые упражнения не создаются). Если в
 *    целевой сессии id встречается несколько раз — обновляются все вхождения;
 *    если дубль id в исходной сессии — error «правка неоднозначна» (волна 17),
 *    кроме случая, когда loc.occurrence явно задаёт 0-based вхождение среди
 *    дублей (тогда источником берётся именно оно; в целевых неделях по-прежнему
 *    обновляются все вхождения этого id).
 *    Сравнение «уже совпадает» — нормализованное глубокое (без учёта порядка
 *    ключей), чтобы не было ложного «изменено»; копия весов в deload/taper-неделю
 *    сопровождается warning «веса скопированы как есть (включая deload/taper)».
 *    scope='later' на последней неделе — отдельный warning «Позже недель нет».
 *  - removeExerciseFromPlan: удалить упражнение из сессии (единственное упражнение
 *    сессии удалить нельзя; дубль id в сессии — неоднозначная правка → error,
 *    если loc.occurrence не задан; с occurrence удаляется ровно выбранное вхождение).
 *  - addExerciseToSession (волна 17): добавить упражнение из каталога ТА/стронга в
 *    сессию (loc задаёт неделю/день; loc.exerciseId не используется, новое
 *    упражнение — третий аргумент). Каталог — listInstructionIds() ∪ SS_EX_META.
 *    Новое упражнение — role='accessory', character дня, sets/reps/rir/pct/tempo/
 *    rest из существующих хелперов (repsForSS/pctForSS/tempoForSS/restForSS/
 *    rirForWeek; формула сетов аксессуара как в builder buildExerciseSets), вес —
 *    только при реальном ПМ (basePmFallbackKey === null) через
 *    resolveStrengthSportWeight; bodyweight — вес 0/pct 0; иначе вес 0, pct не
 *    пишем, warning «ПМ не задан — задай вес вручную». Неизвестный id, дубль id в
 *    сессии или отсутствующая сессия → error (дубль выбран error'ом, чтобы не
 *    плодить коллизии key={ex.id}/replaceKey и предупреждение живой валидации).
 *  - searchAddableExercisesSS (волна 17): детерминированный поиск по каталогу
 *    (id/русское имя/каталожное имя/why.what/pattern/group/алиасы из
 *    EXERCISE_ALIAS_MAP и EXERCISE_ID_MAP); пустой запрос — первые limit по
 *    стабильному порядку id; без Date/random.
 *
 * После правок: recomputeWeekTotals только изменённых недель и
 * refreshStrengthSportDerived(copy) (аудиты/валидация/placeholder/производные).
 * rationale не дописываем (в отличие от replanRemainder маркеров нет).
 */
import type {
  StrengthSportExercise,
  StrengthSportInput,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportSet,
  StrengthSportWeek,
} from './strength-sport.types';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { refreshStrengthSportDerived } from './strength-sport-derived.engine';
import {
  SS_EX_META,
  basePmFallbackKey,
  getExerciseMeta,
  isOly,
  isStrong,
  resolveStrengthSportWeight,
} from './strength-sport-pool.engine';
import { isBodyweightExerciseSS } from './strength-sport-load-model';
import { listInstructionIds } from './strength-sport-exercise-instructions.engine';
import { exerciseWhy } from './strength-sport-exercise-why';
import { pctForSS, repsForSS, restForSS, tempoForSS, type DayCharacter } from './strength-sport-loading';
import { rirForWeek } from './strength-sport-progression';
import { EVENT_META, isCarry } from './strength-sport-event-types';
import { getExerciseByIdFull } from '../../core/exercise-catalog';
import { EXERCISE_ALIAS_MAP } from '../../data/lms-cycles/exercise-alias-map';
import { EXERCISE_ID_MAP } from '../../data/exercise-id-mapping';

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

const ERROR_NOT_FOUND = 'Упражнение/сессия не найдены в плане';
const ERROR_LAST_EXERCISE = 'Нельзя удалить единственное упражнение сессии';
const ERROR_AMBIGUOUS = 'Упражнение встречается в сессии несколько раз — правка неоднозначна';
const ERROR_SESSION_NOT_FOUND = 'Сессия (неделя/день) не найдена в плане';
const ERROR_UNKNOWN_EXERCISE = 'Упражнение не найдено в каталоге ТА/стронга';
const ERROR_DUPLICATE_EXERCISE = 'Упражнение уже есть в этой сессии';

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function cloneValue<T>(value: T): T {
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
function deepEqualPlanValue(a: unknown, b: unknown): boolean {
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

function hasLaterWeeks(weeksData: StrengthSportWeek[], srcWeekNo: number): boolean {
  for (const wk of Array.isArray(weeksData) ? weeksData : []) {
    if (!wk || typeof wk !== 'object') continue;
    const n = finiteNum(wk.week);
    if (n !== null && n > srcWeekNo) return true;
  }
  return false;
}

function isDeloadOrTaperWeek(week: StrengthSportWeek): boolean {
  return week.deload === true || (week as any).taper === true || String(week.phase || '') === 'deload';
}

interface LocatedExercise {
  weekIndex: number;
  sessionIndex: number;
  exerciseIndex: number;
  week: StrengthSportWeek;
  session: StrengthSportSession;
  exercise: StrengthSportExercise;
}

type LocateOutcome = { found: LocatedExercise; ambiguous: false } | { found: null; ambiguous: boolean };

function locateExercise(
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

function fail(error: string): PlanEditResult {
  return { ok: false, changedWeeks: [], warnings: [], error };
}

/** Нормализация строки поиска: нижний регистр, ё→е, `_`/`-` → пробел, схлопывание пробелов. */
function normalizeSearchTextSS(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface AddableExerciseOptionSS {
  id: string;
  name: string;
}

const ADDABLE_LIMIT_DEFAULT = 12;

/**
 * Детерминированный каталог для добавления упражнений: union listInstructionIds()
 * и SS_EX_META, порядок — сортировка по id. Hay-строка включает id (и его
 * пробельную форму), русское/каталожное имя, why.what, pattern/group и алиасы из
 * существующих карт EXERCISE_ALIAS_MAP / EXERCISE_ID_MAP.
 */
const ADDABLE_CATALOG: Array<{ id: string; name: string; hay: string }> = (() => {
  const ids = Array.from(new Set([...listInstructionIds(), ...Object.keys(SS_EX_META)])).sort();
  const aliasesById = new Map<string, string[]>();
  const addAlias = (target: string, alias: string) => {
    if (!target || !alias) return;
    const list = aliasesById.get(target);
    if (list) list.push(alias);
    else aliasesById.set(target, [alias]);
  };
  for (const [alias, target] of Object.entries(EXERCISE_ALIAS_MAP)) addAlias(target, alias);
  for (const [id, mapRow] of Object.entries(EXERCISE_ID_MAP)) {
    if (!mapRow || typeof mapRow !== 'object') continue;
    for (const v of Object.values(mapRow as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) addAlias(id, v);
    }
  }
  return ids.map((id) => {
    const meta = getExerciseMeta(id);
    const ssName = SS_EX_META[id]?.name || '';
    const name = meta?.name || ssName || id;
    const why = exerciseWhy(id);
    const catalogName = (() => {
      try {
        return getExerciseByIdFull(id)?.name || '';
      } catch {
        return '';
      }
    })();
    const hay = normalizeSearchTextSS(
      [
        id,
        id.replace(/_/g, ' '),
        name,
        ssName,
        meta?.pattern || '',
        meta?.group || '',
        catalogName,
        why?.what || '',
        ...(aliasesById.get(id) || []),
      ].join(' '),
    );
    return { id, name, hay };
  });
})();

const ADDABLE_BY_ID = new Map(ADDABLE_CATALOG.map((e) => [e.id, e]));

/**
 * Поиск упражнений, доступных для добавления в сессию плана.
 * Детерминированно (без Date/random): пустой запрос — первые limit по
 * стабильному порядку id; иначе все токены запроса (AND) — подстроки hay
 * (русское/английское имя, id, паттерн/группа, алиасы существующих карт).
 */
export function searchAddableExercisesSS(query: string, limit?: number): AddableExerciseOptionSS[] {
  const rawLimit = typeof limit === 'number' && Number.isFinite(limit) ? Math.floor(limit) : ADDABLE_LIMIT_DEFAULT;
  const max = Math.max(0, Math.min(rawLimit, ADDABLE_CATALOG.length));
  if (max === 0) return [];
  const q = normalizeSearchTextSS(query);
  if (!q) return ADDABLE_CATALOG.slice(0, max).map(({ id, name }) => ({ id, name }));
  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length === 0) return ADDABLE_CATALOG.slice(0, max).map(({ id, name }) => ({ id, name }));
  const out: AddableExerciseOptionSS[] = [];
  for (const entry of ADDABLE_CATALOG) {
    if (tokens.every((t) => entry.hay.includes(t))) {
      out.push({ id: entry.id, name: entry.name });
      if (out.length >= max) break;
    }
  }
  return out;
}

/**
 * Применить упражнение loc к другим неделям плана.
 * scope='all' — все недели кроме исходной; scope='later' — только недели с week > loc.week.
 * loc.occurrence выбирает конкретное вхождение при дублях id в исходной сессии;
 * в целевых неделях обновляются ВСЕ вхождения этого id (как раньше).
 */
export function applyExerciseToWeeks(
  plan: StrengthSportPlan,
  loc: PlanEditLoc,
  scope: PlanEditScope = 'all',
): PlanEditResult {
  const located = locateExercise(plan, loc);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const src = located.found;
  if (!src) return fail(ERROR_NOT_FOUND);

  const copy = cloneValue(plan);
  const srcWeekNo = finiteNum(src.week.week) as number;
  const dayNum = finiteNum(loc.day) as number;
  const sourceExercise = src.exercise;
  const sourceId = sourceExercise.id;
  const sourceName = sourceExercise.name;

  const warnings: string[] = [];
  const changed = new Set<number>();

  for (let i = 0; i < copy.weeksData.length; i++) {
    const week = copy.weeksData[i];
    if (!week || typeof week !== 'object') continue;
    const weekNo = finiteNum(week.week);
    if (weekNo === null) continue;
    if (scope === 'later') {
      if (!(weekNo > srcWeekNo)) continue;
    } else if (i === src.weekIndex) {
      continue;
    }

    const sessions = Array.isArray(week.sessions) ? week.sessions : [];
    const matched = sessions.find((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
    const session = matched ?? sessions[0];
    if (!session || typeof session !== 'object' || !Array.isArray(session.exercises)) {
      warnings.push(`Нед ${weekNo}: сессия дня ${dayNum} не найдена — упражнение «${sourceName}» пропущено`);
      continue;
    }
    if (!matched) {
      const firstDay = finiteNum(session.day);
      warnings.push(
        `Нед ${weekNo}: день ${dayNum} не найден в неделе — упражнение «${sourceName}» применено к первой сессии${
          firstDay !== null ? ` (день ${firstDay})` : ''
        }`,
      );
    }
    const hits: number[] = [];
    for (let ei = 0; ei < session.exercises.length; ei++) {
      const e = session.exercises[ei];
      if (e && typeof e === 'object' && e.id === sourceId) hits.push(ei);
    }
    if (hits.length === 0) {
      warnings.push(`Нед ${weekNo}: упражнение «${sourceName}» не найдено в сессии дня ${dayNum} — пропущено`);
      continue;
    }
    let weekChanged = false;
    for (const exIdx of hits) {
      const existing = session.exercises[exIdx];
      const nextEx = cloneValue(sourceExercise);
      nextEx.id = sourceId;
      nextEx.name = sourceName;
      if (deepEqualPlanValue(existing, nextEx)) continue;
      session.exercises[exIdx] = nextEx;
      weekChanged = true;
    }
    if (!weekChanged) continue;
    recomputeWeekTotals(week);
    changed.add(weekNo);
    if (isDeloadOrTaperWeek(week)) {
      warnings.push(
        `Нед ${weekNo}: веса скопированы как есть (включая deload/taper) — проверьте объём/интенсивность недели`,
      );
    }
  }

  const changedWeeks = Array.from(changed).sort((a, b) => a - b);
  if (changedWeeks.length === 0) {
    if (scope === 'later' && !hasLaterWeeks(copy.weeksData, srcWeekNo)) {
      warnings.push(
        `Позже недель нет: неделя ${srcWeekNo} — последняя в плане; упражнение «${sourceName}» не применено`,
      );
    } else {
      warnings.push(`Изменений нет: упражнение «${sourceName}» уже совпадает в целевых неделях или не найдено там`);
    }
    return { ok: true, plan: copy, changedWeeks, warnings };
  }

  refreshStrengthSportDerived(copy);
  return { ok: true, plan: copy, changedWeeks, warnings };
}

/**
 * Удалить упражнение из сессии плана. Единственное упражнение сессии удалить нельзя;
 * если упражнение больше не встречается в плане — warning.
 * loc.occurrence выбирает конкретное вхождение при дублях id — удаляется только оно.
 */
export function removeExerciseFromPlan(plan: StrengthSportPlan, loc: PlanEditLoc): PlanEditResult {
  const located = locateExercise(plan, loc);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const src = located.found;
  if (!src) return fail(ERROR_NOT_FOUND);
  if (src.session.exercises.length <= 1) return fail(ERROR_LAST_EXERCISE);

  const copy = cloneValue(plan);
  const week = copy.weeksData[src.weekIndex];
  const session = week.sessions[src.sessionIndex];
  const removed = session.exercises[src.exerciseIndex];
  session.exercises = session.exercises.filter((_, i) => i !== src.exerciseIndex);
  recomputeWeekTotals(week);
  refreshStrengthSportDerived(copy);

  const weekNo = finiteNum(week.week) ?? (finiteNum(loc.week) as number);
  const warnings: string[] = [];
  let remains = false;
  for (const wk of Array.isArray(copy.weeksData) ? copy.weeksData : []) {
    if (!wk || typeof wk !== 'object') continue;
    for (const s of Array.isArray(wk.sessions) ? wk.sessions : []) {
      if (!s || typeof s !== 'object') continue;
      for (const e of Array.isArray(s.exercises) ? s.exercises : []) {
        if (e && typeof e === 'object' && e.id === removed.id) {
          remains = true;
          break;
        }
      }
      if (remains) break;
    }
    if (remains) break;
  }
  if (!remains) warnings.push(`Упражнение «${removed.name}» больше не встречается в плане`);

  return { ok: true, plan: copy, changedWeeks: [weekNo], warnings };
}

/**
 * Волна 17: добавить упражнение из каталога ТА/стронга в сессию плана.
 * loc задаёт неделю/день (loc.exerciseId не используется — id нового упражнения
 * передаётся третьим аргументом). Вход не мутируется; totals недели и derived
 * пересчитываются. Дубль id в сессии / неизвестный id / нет сессии → error.
 */
export function addExerciseToSession(
  plan: StrengthSportPlan,
  loc: PlanEditLoc | Pick<PlanEditLoc, 'week' | 'day'>,
  exerciseId: string,
): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_SESSION_NOT_FOUND);
  const rawId = typeof exerciseId === 'string' ? exerciseId.trim() : '';
  if (!rawId) return fail(ERROR_UNKNOWN_EXERCISE);
  const entry = ADDABLE_BY_ID.get(rawId);
  if (!entry) return fail(ERROR_UNKNOWN_EXERCISE);

  const weekNum = finiteNum(loc?.week);
  const dayNum = finiteNum(loc?.day);
  if (weekNum === null || dayNum === null) return fail(ERROR_SESSION_NOT_FOUND);
  const weekIndex = plan.weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === weekNum);
  if (weekIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const srcWeek = plan.weeksData[weekIndex];
  if (!Array.isArray(srcWeek.sessions)) return fail(ERROR_SESSION_NOT_FOUND);
  const sessionIndex = srcWeek.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const srcSession = srcWeek.sessions[sessionIndex];
  if (!Array.isArray(srcSession.exercises)) return fail(ERROR_SESSION_NOT_FOUND);
  if (srcSession.exercises.some((e) => e && typeof e === 'object' && e.id === rawId)) {
    return fail(ERROR_DUPLICATE_EXERCISE);
  }

  const copy = cloneValue(plan);
  const week = copy.weeksData[weekIndex];
  const session = week.sessions[sessionIndex];

  const meta = getExerciseMeta(rawId) || {
    name: entry.name,
    group: 'legs',
    pattern: 'unknown',
    equipment: 'barbell',
  };
  const name = meta.name || entry.name;
  const goal = String(plan.goal || 'strength');
  const rawPhase = String(week.phase || 'accumulation');
  const phaseKnown = ['accumulation', 'intensification', 'integration', 'peaking', 'deload', 'transition'].includes(
    rawPhase,
  )
    ? rawPhase
    : 'accumulation';
  const tag = String(session.sessionTag || 'strength_day');
  const character: DayCharacter =
    session.character === 'лёг' || session.character === 'памп' || session.character === 'тяж'
      ? session.character
      : 'тяж';
  const isBodyweight = isBodyweightExerciseSS(rawId);
  const oly = isOly(rawId);
  const totalWeeks = Number(plan.weeks) > 0 ? Number(plan.weeks) : copy.weeksData.length;
  const weekForCalc = weekNum > 0 ? weekNum : 1;

  // Сеты аксессуара — та же формула, что builder buildExerciseSets (isPrimary=false).
  let sets = 3;
  if (oly) sets = phaseKnown === 'peaking' ? 5 : phaseKnown === 'deload' ? 3 : 5;
  else if (tag === 'event_day') sets = phaseKnown === 'deload' ? (rawId === 'tire_flip' ? 1 : 2) : 3;
  else sets = phaseKnown === 'peaking' ? 4 : phaseKnown === 'deload' ? 2 : 3;

  const repsRange = repsForSS(tag, phaseKnown, goal, false);
  const pctFraction = pctForSS(phaseKnown, goal, tag);
  const pctPercent = Math.round(pctFraction * 100);
  const tempo = tempoForSS(rawId, 'памп', phaseKnown);
  const rest = restForSS('памп', false, rawId, pctFraction);
  let rir = rirForWeek(weekForCalc, totalWeeks, goal, oly);
  if (phaseKnown === 'deload') rir = 4;

  const wm = plan.workMax || {};
  const knownLift = Object.prototype.hasOwnProperty.call(SS_EX_META, rawId);
  const fallbackKey = knownLift && !isBodyweight ? basePmFallbackKey(rawId, wm) : null;
  const hasRealPm = knownLift && !isBodyweight && fallbackKey == null;
  const warnings: string[] = [];
  let weight = 0;
  if (isBodyweight) {
    weight = 0;
  } else if (hasRealPm) {
    const snapAny: any = plan.inputSnapshot && typeof plan.inputSnapshot === 'object' ? plan.inputSnapshot : {};
    const weightInput = {
      ...snapAny,
      weeks: totalWeeks,
      level: snapAny.level ?? plan.level,
      goal: snapAny.goal ?? plan.goal,
      workMax: wm,
    } as StrengthSportInput;
    const resolved = resolveStrengthSportWeight(rawId, weightInput, pctFraction, weekForCalc);
    if (resolved > 0) {
      weight = resolved;
    } else {
      warnings.push(`ПМ не задан — задай вес вручную: «${name}» добавлено с весом 0`);
    }
  } else {
    const keyText = fallbackKey ? ` (${fallbackKey})` : '';
    warnings.push(`ПМ не задан — задай вес вручную: «${name}»${keyText} добавлено с весом 0`);
  }

  const carry = isCarry(rawId);
  const evMeta = EVENT_META[rawId] as any;
  const lengthM = carry ? Number(evMeta?.defaultDistanceM) || 20 : 0;
  const repCount = carry ? 1 : Math.round((repsRange[0] + repsRange[1]) / 2);
  const wsBase: any = {
    reps: repCount,
    rir,
    weight,
    tempo,
    restSeconds: rest,
  };
  if (isBodyweight) wsBase.pct = 0;
  else if (weight > 0) wsBase.pct = pctPercent;
  if (carry) {
    wsBase.distanceM = lengthM;
  }
  // distanceM/timeCapS из EVENT_META — для любого ивент-упражнения, как builder
  // (не только carry: tire_flip, conan_wheel, atlas_stone_load, viking_press…).
  if (evMeta?.defaultDistanceM) wsBase.distanceM = evMeta.defaultDistanceM;
  if (evMeta?.defaultTimeCapS) wsBase.timeCapS = evMeta.defaultTimeCapS;
  const workSets: StrengthSportSet[] = Array.from({ length: sets }, () => ({ ...wsBase }));

  const newExercise: StrengthSportExercise = {
    id: rawId,
    name,
    group: meta.group || 'legs',
    pattern: meta.pattern || 'unknown',
    role: 'accessory',
    character,
    sets,
    reps: carry ? `${sets}×${lengthM}м` : `${repsRange[0]}-${repsRange[1]}`,
    rir,
    weight,
    workSets,
    warmupSets: [],
    tempo,
    restSeconds: rest,
    isCompetitionLift: oly || isStrong(rawId),
  };

  session.exercises.push(newExercise);
  recomputeWeekTotals(week);
  refreshStrengthSportDerived(copy);

  const weekNo = finiteNum(week.week) ?? weekNum;
  return {
    ok: true,
    plan: copy,
    changedWeeks: [weekNo],
    warnings,
    exerciseName: name,
    added: true,
  };
}
