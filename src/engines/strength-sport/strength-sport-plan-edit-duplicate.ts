import type { StrengthSportPlan, StrengthSportWeek } from './strength-sport.types';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { refreshStrengthSportDerived } from './strength-sport-derived.engine';
import { isIsoDate, shiftIsoDate } from '../../core/local-date';
import {
  cloneValue,
  derivedSourceSS,
  ERROR_AMBIGUOUS,
  ERROR_DUPLICATE_EXERCISE,
  ERROR_DUPLICATE_WEEK_NUMBER,
  ERROR_NOT_FOUND,
  ERROR_SESSION_NOT_FOUND,
  ERROR_WEEK_NOT_FOUND,
  fail,
  finiteNum,
  hasLaterWeeks,
  isDeloadOrTaperWeek,
  locateExercise,
  type PlanEditLoc,
  type PlanEditResult,
  WARN_COMPETITION_DATE_UNCHANGED,
} from './strength-sport-plan-edit-shared';

// ── Волна 18: дублирование недель/дней и копирование упражнения в сессию ──────

export function findWeekIndexSS(plan: StrengthSportPlan | null | undefined, week: number): number {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return -1;
  return plan.weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === week);
}

/** Сдвиг ISO-даты на N дней только для валидной календарной YYYY-MM-DD; иначе значение не трогаем. */
function shiftIsoDateValueSS(value: unknown, days: number): unknown {
  if (typeof value !== 'string' || !isIsoDate(value)) return value;
  const next = shiftIsoDate(value, days);
  return next || value;
}

function shiftWeekSessionDatesSS(week: StrengthSportWeek, days: number): void {
  if (!week || typeof week !== 'object' || !Array.isArray(week.sessions)) return;
  for (const sess of week.sessions) {
    if (!sess || typeof sess !== 'object') continue;
    const next = shiftIsoDateValueSS(sess.date, days);
    if (typeof next === 'string' && next !== sess.date) sess.date = next;
  }
}

export function setWeekNumberSS(week: StrengthSportWeek, weekNo: number): void {
  week.week = weekNo;
  if (Array.isArray(week.sessions)) {
    for (const sess of week.sessions) {
      if (sess && typeof sess === 'object') sess.week = weekNo;
    }
  }
}

/**
 * Волна 21 (B-6): обновить rationale-строки `🏁 Mock-неделя N: ...` по карте
 * старый номер → новый (число после «Mock-неделя» в начале строки). Чужие строки
 * и строки с другими номерами не трогаются.
 */
function renameMockRationaleLinesSS(plan: StrengthSportPlan, rename: Map<number, number>): void {
  if (!rename.size || !Array.isArray(plan.rationale)) return;
  let changed = false;
  const next = plan.rationale.map((raw) => {
    if (typeof raw !== 'string') return raw;
    const m = /^(🏁 Mock-неделя\s+)(\d+)/.exec(raw);
    if (!m) return raw;
    const oldNo = Number(m[2]);
    const newNo = rename.get(oldNo);
    if (newNo === undefined || newNo === oldNo) return raw;
    changed = true;
    return raw.replace(/^(🏁 Mock-неделя\s+)\d+/, `$1${newNo}`);
  });
  if (changed) plan.rationale = next;
}

/**
 * Волна 21 (B-6/F-1): перенести ссылки mock-карточек (mockMeetWeek/mockMeet.week/
 * strongmanMock.week) и rationale-номера `🏁 Mock-неделя N` по карте старый → новый.
 */
export function renameMockWeekRefsSS(plan: StrengthSportPlan, rename: Map<number, number>): void {
  if (!rename.size) return;
  const remapRef = (v: unknown): number | undefined => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
    const next = rename.get(v);
    return next !== undefined && next !== v ? next : undefined;
  };
  const anyPlan = plan as any;
  const mockWeek = remapRef(anyPlan.mockMeetWeek);
  if (mockWeek !== undefined) anyPlan.mockMeetWeek = mockWeek;
  if (anyPlan.mockMeet && typeof anyPlan.mockMeet === 'object') {
    const w = remapRef(anyPlan.mockMeet.week);
    if (w !== undefined) anyPlan.mockMeet.week = w;
  }
  if (anyPlan.strongmanMock && typeof anyPlan.strongmanMock === 'object') {
    const w = remapRef(anyPlan.strongmanMock.week);
    if (w !== undefined) anyPlan.strongmanMock.week = w;
  }
  renameMockRationaleLinesSS(plan, rename);
}

/**
 * Волна 18: продублировать неделю плана (глубокая копия сразу после исходной).
 * Копия получает week = source.week + 1; существующие недели с week > source.week
 * сдвигаются +1 (week и session.week). При дублях номеров после перенумерации —
 * error, план не меняется. Валидные ISO-даты: копии и сдвинутым неделям +7 дней;
 * невалидные/отсутствующие даты не трогаем. plan.weeks = weeksData.length.
 * mockMeetWeek/mockMeet.week/strongmanMock.week (> source.week) сдвигаются +1.
 * changedWeeks — отсортированные номера затронутых недель (копия + сдвинутые).
 */
export function duplicateWeekInPlan(plan: StrengthSportPlan, loc: { week: number }): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_WEEK_NOT_FOUND);
  const weekNum = finiteNum(loc?.week);
  if (weekNum === null) return fail(ERROR_WEEK_NOT_FOUND);
  const sourceIndex = findWeekIndexSS(plan, weekNum);
  if (sourceIndex < 0) return fail(ERROR_WEEK_NOT_FOUND);
  const sourceInput = plan.weeksData[sourceIndex];
  if (!sourceInput || typeof sourceInput !== 'object') return fail(ERROR_WEEK_NOT_FOUND);
  const sourceWeekNo = finiteNum(sourceInput.week);
  if (sourceWeekNo === null) return fail(ERROR_WEEK_NOT_FOUND);

  const copy = cloneValue(plan);
  const sourceWeek = copy.weeksData[sourceIndex];
  if (!sourceWeek || typeof sourceWeek !== 'object') return fail(ERROR_WEEK_NOT_FOUND);

  const dupWeek = cloneValue(sourceWeek);
  const dupWeekNo = sourceWeekNo + 1;
  setWeekNumberSS(dupWeek, dupWeekNo);
  shiftWeekSessionDatesSS(dupWeek, 7);

  const shiftedWeeks: StrengthSportWeek[] = [];
  const changed = new Set<number>();
  changed.add(dupWeekNo);
  // Волна 21 (B-6): все недели с номером > source.week сдвигаются oldN → oldN+1;
  // по этой карте обновляем mock-ссылки и rationale-строки `🏁 Mock-неделя oldN`.
  const mockWeekRename = new Map<number, number>();
  for (const wk of copy.weeksData) {
    if (!wk || typeof wk !== 'object') continue;
    const wkNo = finiteNum(wk.week);
    if (wkNo === null || !(wkNo > sourceWeekNo)) continue;
    const newNo = wkNo + 1;
    setWeekNumberSS(wk, newNo);
    shiftWeekSessionDatesSS(wk, 7);
    shiftedWeeks.push(wk);
    changed.add(newNo);
    mockWeekRename.set(wkNo, newNo);
  }

  copy.weeksData.splice(sourceIndex + 1, 0, dupWeek);

  // Для строго возрастающей уникальной нумерации дублей не возникает; битую
  // нумерацию исходного плана не «лечим» молча — отменяем правку с error.
  const seenWeekNos = new Set<number>();
  for (const wk of copy.weeksData) {
    if (!wk || typeof wk !== 'object') continue;
    const n = finiteNum(wk.week);
    if (n === null) continue;
    if (seenWeekNos.has(n)) return fail(ERROR_DUPLICATE_WEEK_NUMBER);
    seenWeekNos.add(n);
  }

  copy.weeks = copy.weeksData.length;
  // Снимок мастера тоже хранит длину плана: иначе reload/гидратация (приоритет
  // inputSnapshot.weeks над plan.weeks) откатит слайдер и следующая сборка потеряет дубль.
  if (copy.inputSnapshot && typeof copy.inputSnapshot === 'object' && !Array.isArray(copy.inputSnapshot)) {
    copy.inputSnapshot.weeks = copy.weeksData.length;
  }

  // Ссылки mock-карточек на номер недели-источника сдвигаются вместе с неделями
  // (недели > source.week → +1), rationale-номер `🏁 Mock-неделя oldN` — тоже (B-6).
  renameMockWeekRefsSS(copy, mockWeekRename);

  for (const wk of [dupWeek, ...shiftedWeeks]) recomputeWeekTotals(wk);

  const warnings: string[] = [];
  if (isDeloadOrTaperWeek(sourceWeek)) {
    warnings.push('Фаза/делод/тапер скопированы как есть — проверьте taper/mock-старт');
  }
  if (!hasLaterWeeks(plan.weeksData, sourceWeekNo)) {
    warnings.push('Последняя неделя продублирована — проверьте taper/mock-старт');
  }
  const declaredBefore = finiteNum((plan as any).weeks);
  const weeksBefore = declaredBefore !== null ? declaredBefore : plan.weeksData.length;
  const nextLength = copy.weeksData.length;
  if (weeksBefore >= 16 || nextLength > 16) {
    const shown = nextLength > 16 ? nextLength : weeksBefore + 1;
    warnings.push(`Длина плана ${shown} недель превышает типичный диапазон мастера (2..16)`);
  }
  // Волна 21 (B-19): competitionDate не пересчитывается при дубле недели — честный warning
  // (только для валидной ISO-даты; без даты — не добавляем; одинаковый не дублируем).
  const snapAny: any = copy.inputSnapshot && typeof copy.inputSnapshot === 'object' ? copy.inputSnapshot : null;
  const competitionDateRaw = snapAny ? snapAny.competitionDate : undefined;
  if (
    typeof competitionDateRaw === 'string' &&
    isIsoDate(competitionDateRaw.trim()) &&
    !warnings.includes(WARN_COMPETITION_DATE_UNCHANGED)
  ) {
    warnings.push(WARN_COMPETITION_DATE_UNCHANGED);
  }

  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;
  const derivedSource = derivedSourceSS(plan, 'duplicate');
  if (derivedSource) copy.source = derivedSource;
  const changedWeeks = Array.from(changed).sort((a, b) => a - b);
  return { ok: true, plan: copy, changedWeeks, warnings };
}

/**
 * Волна 18: продублировать день (сессию) недели. Копия сессии добавляется В КОНЕЦ
 * week.sessions; day = max(существующих day) + 1, session.week = номер недели.
 * Дата не выдумывается (копия остаётся на дате исходной) — если дата есть,
 * возвращается честный warning. character/focus/durationMin/loadScore/exercises
 * копируются; пересчитываются totals недели и derived; changedWeeks: [week].
 */
export function duplicateDayInPlan(plan: StrengthSportPlan, loc: { week: number; day: number }): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_SESSION_NOT_FOUND);
  const weekNum = finiteNum(loc?.week);
  const dayNum = finiteNum(loc?.day);
  if (weekNum === null || dayNum === null) return fail(ERROR_SESSION_NOT_FOUND);
  const weekIndex = findWeekIndexSS(plan, weekNum);
  if (weekIndex < 0) return fail(ERROR_WEEK_NOT_FOUND);
  const weekInput = plan.weeksData[weekIndex];
  if (!weekInput || typeof weekInput !== 'object' || !Array.isArray(weekInput.sessions)) {
    return fail(ERROR_SESSION_NOT_FOUND);
  }
  const sessionIndex = weekInput.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const sourceSessionInput = weekInput.sessions[sessionIndex];
  if (!sourceSessionInput || typeof sourceSessionInput !== 'object') return fail(ERROR_SESSION_NOT_FOUND);
  const weekNo = finiteNum(weekInput.week) ?? weekNum;

  const copy = cloneValue(plan);
  const week = copy.weeksData[weekIndex];
  if (!week || typeof week !== 'object' || !Array.isArray(week.sessions)) return fail(ERROR_SESSION_NOT_FOUND);
  const sourceSession = week.sessions[sessionIndex];
  if (!sourceSession || typeof sourceSession !== 'object') return fail(ERROR_SESSION_NOT_FOUND);
  const dupSession = cloneValue(sourceSession);

  const existingDays: number[] = [];
  for (const s of week.sessions) {
    if (!s || typeof s !== 'object') continue;
    const n = finiteNum(s.day);
    if (n !== null) existingDays.push(n);
  }
  const newDay = existingDays.length ? Math.max(...existingDays) + 1 : 1;
  dupSession.day = newDay;
  dupSession.week = weekNo;
  // Дату не выдумываем: копия остаётся на дате исходной сессии.
  const hasDate = typeof dupSession.date === 'string' && dupSession.date.trim() !== '';
  week.sessions.push(dupSession);
  recomputeWeekTotals(week);

  const warnings: string[] = [];
  if (hasDate) {
    warnings.push('Дата дублированной сессии совпадает с исходной — при необходимости поправьте даты/сдвигом плана');
  }
  if (isDeloadOrTaperWeek(week)) {
    warnings.push(`Нед ${weekNo}: deload/taper-неделя — день продублирован как есть, проверьте taper/mock-старт`);
  }
  const isMockWeek =
    (typeof plan.mockMeetWeek === 'number' && plan.mockMeetWeek === weekNo) ||
    (typeof plan.mockMeet?.week === 'number' && plan.mockMeet?.week === weekNo) ||
    (typeof plan.strongmanMock?.week === 'number' && plan.strongmanMock?.week === weekNo) ||
    (week as any).taper === true;
  if (isMockWeek) {
    warnings.push(`Нед ${weekNo}: mock/taper-неделя — дубль дня, проверьте taper/mock-старт`);
  }

  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;
  const derivedSource = derivedSourceSS(plan, 'duplicate');
  if (derivedSource) copy.source = derivedSource;
  return { ok: true, plan: copy, changedWeeks: [weekNo], warnings };
}

/**
 * Волна 18: скопировать упражнение src (с поддержкой occurrence) в конец exercises
 * целевой сессии dst. Та же сессия — no-op (ok:true, changedWeeks: [], warning
 * «Упражнение уже в этой сессии», возвращается глубокая копия плана). Другая
 * сессия с тем же exerciseId — error (без дублей id). Иначе — полная глубокая
 * копия упражнения; пересчёт totals целевой недели и derived; changedWeeks:
 * [целевая неделя]; warnings про deload/taper и иной character сессии.
 * Волна 21 (F-7): `supersetGroup` у копии в другую сессию снимается (группа
 * локальна для сессии); при непустой группе у источника — warning
 * «Суперсет не копируется между сессиями».
 */
export function copyExerciseToSession(
  plan: StrengthSportPlan,
  src: PlanEditLoc,
  dst: { week: number; day: number },
): PlanEditResult {
  const located = locateExercise(plan, src);
  if (located.ambiguous) return fail(ERROR_AMBIGUOUS);
  const source = located.found;
  if (!source) return fail(ERROR_NOT_FOUND);
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_SESSION_NOT_FOUND);

  const dstWeekNum = finiteNum(dst?.week);
  const dstDayNum = finiteNum(dst?.day);
  if (dstWeekNum === null || dstDayNum === null) return fail(ERROR_SESSION_NOT_FOUND);
  const dstWeekIndex = findWeekIndexSS(plan, dstWeekNum);
  if (dstWeekIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const dstWeekInput = plan.weeksData[dstWeekIndex];
  if (!dstWeekInput || typeof dstWeekInput !== 'object' || !Array.isArray(dstWeekInput.sessions)) {
    return fail(ERROR_SESSION_NOT_FOUND);
  }
  const dstSessionIndex = dstWeekInput.sessions.findIndex(
    (s) => s && typeof s === 'object' && finiteNum(s.day) === dstDayNum,
  );
  if (dstSessionIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const dstSessionInput = dstWeekInput.sessions[dstSessionIndex];
  if (!dstSessionInput || typeof dstSessionInput !== 'object' || !Array.isArray(dstSessionInput.exercises)) {
    return fail(ERROR_SESSION_NOT_FOUND);
  }

  const sameSession = dstWeekIndex === source.weekIndex && dstSessionIndex === source.sessionIndex;
  if (sameSession) {
    return {
      ok: true,
      plan: cloneValue(plan),
      changedWeeks: [],
      warnings: ['Упражнение уже в этой сессии'],
    };
  }
  if (dstSessionInput.exercises.some((e) => e && typeof e === 'object' && e.id === source.exercise.id)) {
    return fail(ERROR_DUPLICATE_EXERCISE);
  }

  const copy = cloneValue(plan);
  const dstWeek = copy.weeksData[dstWeekIndex];
  const dstSession = dstWeek.sessions[dstSessionIndex];
  const copiedExercise = cloneValue(source.exercise);
  // Волна 21 (F-7): группа суперсета локальна для сессии — в другую сессию не переносим.
  const hadSupersetGroup =
    typeof copiedExercise.supersetGroup === 'string' && copiedExercise.supersetGroup.trim() !== '';
  if ('supersetGroup' in copiedExercise) delete (copiedExercise as { supersetGroup?: string }).supersetGroup;
  dstSession.exercises.push(copiedExercise);
  recomputeWeekTotals(dstWeek);

  const weekNo = finiteNum(dstWeek.week) ?? dstWeekNum;
  const warnings: string[] = [];
  if (hadSupersetGroup) {
    warnings.push('Суперсет не копируется между сессиями');
  }
  if (isDeloadOrTaperWeek(dstWeek)) {
    warnings.push('Веса скопированы как есть (deload/taper) — проверьте объём/интенсивность недели');
  }
  const srcCharacter = source.exercise.character ?? source.session.character;
  const dstCharacter = dstSessionInput.character;
  if (srcCharacter && dstCharacter && srcCharacter !== dstCharacter) {
    warnings.push('Характер сессии другой — проверьте RIR/отдых');
  }

  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;
  const derivedSource = derivedSourceSS(plan, 'copy');
  if (derivedSource) copy.source = derivedSource;
  return { ok: true, plan: copy, changedWeeks: [weekNo], warnings };
}
