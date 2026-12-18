/**
 * strength-sport-plan-edit.engine.ts — волна 16: батч-правки плана ТА/стронга.
 *
 * Два чистых действия (immutable, без Date/random, вход не мутируется):
 *  - applyExerciseToWeeks: применить упражнение из недели/дня ко всем/последующим
 *    неделям плана (полная копия workSets/warmupSets/сетов/веса/темпа/отдыха/
 *    комментария/характера; id/name — исходного упражнения). В целевой неделе
 *    берётся сессия того же дня (или первая сессия недели); если упражнения там
 *    нет — неделя пропускается с warning (новые упражнения не создаются);
 *  - removeExerciseFromPlan: удалить упражнение из сессии (единственное упражнение
 *    сессии удалить нельзя).
 *
 * После правок: recomputeWeekTotals только изменённых недель и
 * refreshStrengthSportDerived(copy) (аудиты/валидация/placeholder/производные).
 * rationale не дописываем (в отличие от replanRemainder маркеров нет).
 */
import type {
  StrengthSportExercise,
  StrengthSportPlan,
  StrengthSportSession,
  StrengthSportWeek,
} from './strength-sport.types';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { refreshStrengthSportDerived } from './strength-sport-derived.engine';

export type PlanEditScope = 'all' | 'later';

export interface PlanEditLoc {
  week: number;
  day: number;
  exerciseId: string;
}

export interface PlanEditResult {
  ok: boolean;
  /** Новый план (вход не мутирован); отсутствует при ошибке. */
  plan?: StrengthSportPlan;
  /** Отсортированные номера реально изменённых недель. */
  changedWeeks: number[];
  warnings: string[];
  error?: string;
}

const ERROR_NOT_FOUND = 'Упражнение/сессия не найдены в плане';
const ERROR_LAST_EXERCISE = 'Нельзя удалить единственное упражнение сессии';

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

interface LocatedExercise {
  weekIndex: number;
  sessionIndex: number;
  exerciseIndex: number;
  week: StrengthSportWeek;
  session: StrengthSportSession;
  exercise: StrengthSportExercise;
}

function locateExercise(
  plan: StrengthSportPlan | null | undefined,
  loc: Partial<PlanEditLoc> | null | undefined,
): LocatedExercise | null {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData) || !loc) return null;
  const weekNum = finiteNum(loc.week);
  const dayNum = finiteNum(loc.day);
  const exId = typeof loc.exerciseId === 'string' ? loc.exerciseId : '';
  if (weekNum === null || dayNum === null || !exId) return null;
  const weekIndex = plan.weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === weekNum);
  if (weekIndex < 0) return null;
  const week = plan.weeksData[weekIndex];
  if (!Array.isArray(week.sessions)) return null;
  const sessionIndex = week.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return null;
  const session = week.sessions[sessionIndex];
  if (!Array.isArray(session.exercises)) return null;
  const exerciseIndex = session.exercises.findIndex((e) => e && typeof e === 'object' && e.id === exId);
  if (exerciseIndex < 0) return null;
  return {
    weekIndex,
    sessionIndex,
    exerciseIndex,
    week,
    session,
    exercise: session.exercises[exerciseIndex],
  };
}

function fail(error: string): PlanEditResult {
  return { ok: false, changedWeeks: [], warnings: [], error };
}

/**
 * Применить упражнение loc к другим неделям плана.
 * scope='all' — все недели кроме исходной; scope='later' — только недели с week > loc.week.
 */
export function applyExerciseToWeeks(
  plan: StrengthSportPlan,
  loc: PlanEditLoc,
  scope: PlanEditScope = 'all',
): PlanEditResult {
  const src = locateExercise(plan, loc);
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
    const session = sessions.find((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum) ?? sessions[0];
    if (!session || typeof session !== 'object' || !Array.isArray(session.exercises)) {
      warnings.push(`Нед ${weekNo}: сессия дня ${dayNum} не найдена — упражнение «${sourceName}» пропущено`);
      continue;
    }
    const exIdx = session.exercises.findIndex((e) => e && typeof e === 'object' && e.id === sourceId);
    if (exIdx < 0) {
      warnings.push(`Нед ${weekNo}: упражнение «${sourceName}» не найдено в сессии дня ${dayNum} — пропущено`);
      continue;
    }
    const existing = session.exercises[exIdx];
    const nextEx = cloneValue(sourceExercise);
    nextEx.id = sourceId;
    nextEx.name = sourceName;
    if (JSON.stringify(existing) === JSON.stringify(nextEx)) continue;
    session.exercises[exIdx] = nextEx;
    recomputeWeekTotals(week);
    changed.add(weekNo);
  }

  const changedWeeks = Array.from(changed).sort((a, b) => a - b);
  if (changedWeeks.length === 0) {
    warnings.push(`Изменений нет: упражнение «${sourceName}» уже совпадает в целевых неделях или не найдено там`);
    return { ok: true, plan: copy, changedWeeks, warnings };
  }

  refreshStrengthSportDerived(copy);
  return { ok: true, plan: copy, changedWeeks, warnings };
}

/**
 * Удалить упражнение из сессии плана. Единственное упражнение сессии удалить нельзя;
 * если упражнение больше не встречается в плане — warning.
 */
export function removeExerciseFromPlan(plan: StrengthSportPlan, loc: PlanEditLoc): PlanEditResult {
  const src = locateExercise(plan, loc);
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
