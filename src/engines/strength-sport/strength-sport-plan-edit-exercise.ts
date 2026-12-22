import type { StrengthSportPlan } from './strength-sport.types';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { refreshStrengthSportDerived } from './strength-sport-derived.engine';
import {
  cloneValue,
  deepEqualPlanValue,
  ERROR_AMBIGUOUS,
  ERROR_LAST_EXERCISE,
  ERROR_NOT_FOUND,
  fail,
  finiteNum,
  hasLaterWeeks,
  isDeloadOrTaperWeek,
  locateExercise,
  type PlanEditLoc,
  type PlanEditResult,
  type PlanEditScope,
} from './strength-sport-plan-edit-shared';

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
  copy.buildWarningsStale = true;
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
  copy.buildWarningsStale = true;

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
