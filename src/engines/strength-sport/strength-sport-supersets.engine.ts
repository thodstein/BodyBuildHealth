/**
 * strength-sport-supersets.engine.ts — волна 21 (F-7): суперсеты/связки упражнений сессии.
 *
 * Контракт модели: `StrengthSportExercise.supersetGroup?: string` — короткий id группы
 * внутри сессии (`sg1`, `sg2`…). Пустая/отсутствующая строка (после trim) = не в суперсете;
 * группа локальна для сессии (один id в разных сессиях независим). UX-лимит: 2–4 упражнения
 * (`SUPERSET_MIN_MEMBERS`/`SUPERSET_MAX_MEMBERS` — не медицинское число). Поле не влияет
 * на totals/тоннаж, план без поля работает как раньше.
 *
 * Чистые immutable-действия (вход не мутируется, без Date/random, детерминированный порядок):
 *  - normalizeSupersetGroup(raw): trim; не строка/пусто → null.
 *  - sessionSupersetMembers(session, group): участники группы в порядке exercises.
 *  - supersetGroupOrder(session): группы в порядке первых вхождений с метками A, B, C…
 *    (для idx ≥ 26 — детерминированно A1, B1, …, G27…: буква idx%26 + floor(idx/26)).
 *  - supersetGroupLabel(session, group): буквенная метка группы ('A'/'B'…; не найдена → '').
 *  - linkSupersetWithNext(plan, loc): связать упражнение со СЛЕДУЮЩИМ по массиву exercises:
 *      * оба уже в одной непустой группе → no-op ok:true, changedWeeks [], warning «Уже в одном суперсете»;
 *      * у следующего есть другая группа (или у текущего нет, а у следующего есть) →
 *        error «Следующее упражнение уже в другом суперсете» (группы НЕ объединяются — ошибка понятнее);
 *      * у текущего есть группа g, у следующего нет → добавить следующего в g (если в g станет
 *        > SUPERSET_MAX_MEMBERS — error «В суперсете уже максимум 4 упражнения»);
 *      * у обоих нет групп → новый детерминированный id `sg{n}` (n = 1 + max числовой суффикс
 *        существующих `sg<k>` в сессии; занятость `sg${n}` проверяется и для нестандартных id);
 *      * следующего упражнения нет (последнее в сессии) → error «Нет следующего упражнения для суперсета»;
 *      * loc.occurrence — 0-based вхождение среди дублей exerciseId (как в plan-edit): без него
 *        при дублях error «правка неоднозначна», вне диапазона — not found.
 *    Успешная правка: глубокая копия плана, refreshStrengthSportDerived (валидация/производные),
 *    buildWarningsStale = true, changedWeeks: [week]; totals не меняются (supersetGroup в них не входит).
 *  - unlinkSuperset(plan, loc): снять группу у выбранного упражнения; если в группе сессии
 *    остался ровно 1 участник — снять и у него (группа из 1 не остаётся), при ≥ 2 — остаются
 *    в группе. Не в группе → no-op ok:true, changedWeeks [], warning «Упражнение не в суперсете».
 *    Успешная правка: refreshStrengthSportDerived, buildWarningsStale = true, changedWeeks: [week].
 *
 * Импортирует только types + derived (без plan-edit/plan-validate — без циклов графа).
 */
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportWeek,
} from './strength-sport.types';
import { refreshStrengthSportDerived } from './strength-sport-derived.engine';

export const SUPERSET_MIN_MEMBERS = 2;
export const SUPERSET_MAX_MEMBERS = 4;

export interface SupersetEditResult {
  ok: boolean;
  /** Новый план (вход не мутирован); отсутствует при ошибке. */
  plan?: StrengthSportPlan;
  /** Отсортированные номера реально изменённых недель ([] у no-op/error). */
  changedWeeks: number[];
  warnings: string[];
  error?: string;
}

export interface SupersetLoc {
  week: number;
  day: number;
  exerciseId: string;
  /**
   * 0-based индекс среди вхождений exerciseId в сессии (для импортированных
   * планов с дублями id). Не задан → при дублях ошибка «правка неоднозначна».
   */
  occurrence?: number;
}

export interface SupersetGroupOrderItem {
  group: string;
  /** Буквенная метка группы в сессии: A, B, …, Z, A1, B1… */
  label: string;
  /** Участники группы в порядке exercises. */
  members: StrengthSportExercise[];
  /** Индекс первого вхождения группы в session.exercises. */
  firstIndex: number;
}

const ERROR_NOT_FOUND = 'Упражнение/сессия не найдены в плане';
const ERROR_AMBIGUOUS = 'Упражнение встречается в сессии несколько раз — правка неоднозначна';
const ERROR_NO_NEXT = 'Нет следующего упражнения для суперсета';
const ERROR_OTHER_GROUP = 'Следующее упражнение уже в другом суперсете';
const ERROR_MAX_MEMBERS = `В суперсете уже максимум ${SUPERSET_MAX_MEMBERS} упражнения`;
const WARN_ALREADY_LINKED = 'Уже в одном суперсете';
const WARN_NOT_LINKED = 'Упражнение не в суперсете';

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

/** Нормализация id суперсета: trim; не строка/пустая/пробельная → null. */
export function normalizeSupersetGroup(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

/** Детерминированная буквенная метка по индексу группы в сессии: A…Z, затем A1, B1… (idx≥26). */
function supersetLabelForIndex(idx: number): string {
  if (idx < 26) return String.fromCharCode(65 + idx);
  return `${String.fromCharCode(65 + (idx % 26))}${Math.floor(idx / 26)}`;
}

/** Группы суперсетов сессии в порядке первых вхождений (участники — в порядке exercises). */
export function supersetGroupOrder(session: StrengthSportSession | null | undefined): SupersetGroupOrderItem[] {
  const exercises = session && Array.isArray(session.exercises) ? session.exercises : [];
  const groups: string[] = [];
  const firstIndexByGroup = new Map<string, number>();
  const membersByGroup = new Map<string, StrengthSportExercise[]>();
  for (let i = 0; i < exercises.length; i++) {
    const ex = exercises[i];
    if (!ex || typeof ex !== 'object') continue;
    const g = normalizeSupersetGroup((ex as { supersetGroup?: unknown }).supersetGroup);
    if (!g) continue;
    let members = membersByGroup.get(g);
    if (!members) {
      groups.push(g);
      firstIndexByGroup.set(g, i);
      members = [];
      membersByGroup.set(g, members);
    }
    members.push(ex);
  }
  return groups.map((group, idx) => ({
    group,
    label: supersetLabelForIndex(idx),
    members: membersByGroup.get(group) || [],
    firstIndex: firstIndexByGroup.get(group) ?? -1,
  }));
}

/** Участники группы сессии в порядке exercises (неизвестная/пустая группа → []). */
export function sessionSupersetMembers(
  session: StrengthSportSession | null | undefined,
  group: unknown,
): StrengthSportExercise[] {
  const g = normalizeSupersetGroup(group);
  if (!g) return [];
  const item = supersetGroupOrder(session).find((x) => x.group === g);
  return item ? item.members : [];
}

/** Буквенная метка группы в сессии ('A'/'B'/…; пустая/не найдена → ''). */
export function supersetGroupLabel(session: StrengthSportSession | null | undefined, group: unknown): string {
  const g = normalizeSupersetGroup(group);
  if (!g) return '';
  const item = supersetGroupOrder(session).find((x) => x.group === g);
  return item ? item.label : '';
}

interface LocatedSupersetExercise {
  weekIndex: number;
  sessionIndex: number;
  exerciseIndex: number;
  week: StrengthSportWeek;
  session: StrengthSportSession;
  exercise: StrengthSportExercise;
}

type LocateSupersetOutcome = { found: LocatedSupersetExercise; ambiguous: false } | { found: null; ambiguous: boolean };

function locateExerciseSS(
  plan: StrengthSportPlan | null | undefined,
  loc: Partial<SupersetLoc> | null | undefined,
): LocateSupersetOutcome {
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

function fail(error: string): SupersetEditResult {
  return { ok: false, changedWeeks: [], warnings: [], error };
}

/** Новый свободный детерминированный id `sg{n}`: 1 + max суффикс существующих `sg<k>` в сессии. */
function nextSupersetGroupIdSS(session: StrengthSportSession): string {
  const used = new Set(supersetGroupOrder(session).map((x) => x.group));
  let maxSuffix = 0;
  for (const g of used) {
    const m = /^sg(\d+)$/.exec(g);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > maxSuffix) maxSuffix = n;
  }
  let n = maxSuffix + 1;
  while (used.has(`sg${n}`)) n += 1;
  return `sg${n}`;
}

function weekNumberOfSS(week: StrengthSportWeek, loc: Partial<SupersetLoc>): number {
  const fromWeek = finiteNum(week?.week);
  if (fromWeek !== null) return fromWeek;
  return finiteNum(loc.week) as number;
}

/**
 * Волна 21 (F-7): связать упражнение loc со следующим упражнением сессии (по индексу
 * массива) в суперсет. Уже в одной группе → no-op; следующее в другой группе → error
 * (не объединяем); у текущего есть группа → добавляем следующего (лимит 4); у обоих
 * нет → новая группа `sg{n}`. Глубокая копия плана, refreshStrengthSportDerived,
 * buildWarningsStale = true, changedWeeks: [week]; вход не мутирован.
 */
export function linkSupersetWithNext(plan: StrengthSportPlan, loc: SupersetLoc): SupersetEditResult {
  const located = locateExerciseSS(plan, loc);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const found = located.found;
  if (!found) return fail(ERROR_NOT_FOUND);
  const session = found.session;
  const nextIndex = found.exerciseIndex + 1;
  if (nextIndex >= session.exercises.length) return fail(ERROR_NO_NEXT);
  const current = session.exercises[found.exerciseIndex];
  const next = session.exercises[nextIndex];
  const gCur = normalizeSupersetGroup((current as { supersetGroup?: unknown }).supersetGroup);
  const gNext = normalizeSupersetGroup((next as { supersetGroup?: unknown }).supersetGroup);

  if (gCur && gNext && gCur === gNext) {
    return {
      ok: true,
      plan: cloneValue(plan),
      changedWeeks: [],
      warnings: [WARN_ALREADY_LINKED],
    };
  }
  if (gNext && gNext !== gCur) return fail(ERROR_OTHER_GROUP);

  let targetGroup: string;
  if (gCur) {
    // Текущий уже в группе, следующий без группы — добавляем следующего в ту же группу.
    const members = sessionSupersetMembers(session, gCur);
    if (members.length + 1 > SUPERSET_MAX_MEMBERS) return fail(ERROR_MAX_MEMBERS);
    targetGroup = gCur;
  } else {
    // Оба без группы — новая детерминированная группа sg{n}.
    targetGroup = nextSupersetGroupIdSS(session);
  }

  const copy = cloneValue(plan);
  const week = copy.weeksData[found.weekIndex];
  const copySession = week.sessions[found.sessionIndex];
  const copyCurrent = copySession.exercises[found.exerciseIndex];
  const copyNext = copySession.exercises[nextIndex];
  copyCurrent.supersetGroup = targetGroup;
  copyNext.supersetGroup = targetGroup;

  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;
  return {
    ok: true,
    plan: copy,
    changedWeeks: [weekNumberOfSS(week, loc)],
    warnings: [],
  };
}

/**
 * Волна 21 (F-7): убрать упражнение loc из суперсета. Если в группе сессии остался
 * ровно 1 участник — снять группу и у него (группа из 1 не остаётся); при ≥2 —
 * остаются в группе. Не в группе → no-op ok:true, changedWeeks [], warning.
 * Глубокая копия плана, refreshStrengthSportDerived, buildWarningsStale = true.
 */
export function unlinkSuperset(plan: StrengthSportPlan, loc: SupersetLoc): SupersetEditResult {
  const located = locateExerciseSS(plan, loc);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const found = located.found;
  if (!found) return fail(ERROR_NOT_FOUND);
  const currentGroup = normalizeSupersetGroup((found.exercise as { supersetGroup?: unknown }).supersetGroup);
  if (!currentGroup) {
    return {
      ok: true,
      plan: cloneValue(plan),
      changedWeeks: [],
      warnings: [WARN_NOT_LINKED],
    };
  }

  const copy = cloneValue(plan);
  const week = copy.weeksData[found.weekIndex];
  const copySession = week.sessions[found.sessionIndex];
  const copyCurrent = copySession.exercises[found.exerciseIndex];
  const remainingMembers = copySession.exercises.filter((ex, idx) => {
    if (idx === found.exerciseIndex) return false;
    if (!ex || typeof ex !== 'object') return false;
    return normalizeSupersetGroup((ex as { supersetGroup?: unknown }).supersetGroup) === currentGroup;
  });
  delete (copyCurrent as { supersetGroup?: string }).supersetGroup;
  if (remainingMembers.length === 1) {
    delete (remainingMembers[0] as { supersetGroup?: string }).supersetGroup;
  }

  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;
  return {
    ok: true,
    plan: copy,
    changedWeeks: [weekNumberOfSS(week, loc)],
    warnings: [],
  };
}
