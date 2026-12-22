import type { StrengthSportPlan, StrengthSportWeek } from './strength-sport.types';
import { recomputeWeekTotals } from './strength-sport-aggregates';
import { refreshStrengthSportDerived } from './strength-sport-derived.engine';
import {
  cloneValue,
  ERROR_MOVE_DIR,
  ERROR_REORDER_DAY_NUMBERS,
  ERROR_REORDER_WEEK_NUMBERS,
  ERROR_SESSION_NOT_FOUND,
  ERROR_WEEK_NOT_FOUND,
  fail,
  finiteNum,
  type PlanEditResult,
} from './strength-sport-plan-edit-shared';
import { findWeekIndexSS, renameMockWeekRefsSS, setWeekNumberSS } from './strength-sport-plan-edit-duplicate';

// ── Волна 21 (F-1): перестановка недель и дней ─────────────────────────────────

/**
 * Волна 21 (F-1): переставить неделю с соседней по порядку weeksData.
 * dir = -1 — выше/раньше, dir = +1 — ниже/позже. На краях — no-op ok:true,
 * changedWeeks: [], warning «Неделя уже первая/последняя».
 * Контент (сессии/даты/упражнения/phaseTitle и т.д.) переезжает вместе с неделей;
 * после обмена позиции получают прежний отсортированный набор номеров недель
 * (для 1..N это 1..N по позициям; пропуски вида [1,3,5] сохраняются; дубли/битые
 * номера до операции → error). mockMeetWeek/mockMeet.week/strongmanMock.week и
 * rationale-номера `🏁 Mock-неделя oldN` переносятся на новый номер контента.
 * Даты сессий сохраняются как есть (без сдвига) + честные warnings о календаре
 * и журнале (записи журнала привязаны к номерам недель). totals затронутых недель,
 * refreshStrengthSportDerived, buildWarningsStale = true; вход не мутирован.
 */
export function moveWeekInPlan(plan: StrengthSportPlan, loc: { week: number; dir: -1 | 1 }): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_WEEK_NOT_FOUND);
  const weekNum = finiteNum(loc?.week);
  if (weekNum === null) return fail(ERROR_WEEK_NOT_FOUND);
  const rawDir = (loc as any)?.dir;
  const dir = rawDir === -1 || rawDir === 1 ? (rawDir as -1 | 1) : null;
  if (dir === null) return fail(ERROR_MOVE_DIR);

  const weeksData = plan.weeksData;
  const index = weeksData.findIndex((w) => w && typeof w === 'object' && finiteNum(w.week) === weekNum);
  if (index < 0) return fail(ERROR_WEEK_NOT_FOUND);
  const targetIndex = index + dir;
  if (targetIndex < 0) {
    return { ok: true, plan: cloneValue(plan), changedWeeks: [], warnings: ['Неделя уже первая'] };
  }
  if (targetIndex >= weeksData.length) {
    return { ok: true, plan: cloneValue(plan), changedWeeks: [], warnings: ['Неделя уже последняя'] };
  }

  // Прежний отсортированный набор номеров недель: позиции после перестановки
  // получают те же номера по возрастанию (1..N → 1..N; [1,3,5] → [1,3,5]).
  // Дубли/некорректные номера не «лечим» молча — отменяем правку с error.
  const oldNumbers: number[] = [];
  for (const wk of weeksData) {
    const n = wk && typeof wk === 'object' ? finiteNum(wk.week) : null;
    if (n === null) return fail(ERROR_REORDER_WEEK_NUMBERS);
    oldNumbers.push(n);
  }
  if (new Set(oldNumbers).size !== oldNumbers.length) return fail(ERROR_REORDER_WEEK_NUMBERS);
  const sortedNumbers = [...oldNumbers].sort((a, b) => a - b);

  const copy = cloneValue(plan);
  const oldNoByCloneWeek = new Map<StrengthSportWeek, number>();
  for (let i = 0; i < copy.weeksData.length; i++) oldNoByCloneWeek.set(copy.weeksData[i], oldNumbers[i]);

  const tmpWeek = copy.weeksData[index];
  copy.weeksData[index] = copy.weeksData[targetIndex];
  copy.weeksData[targetIndex] = tmpWeek;

  const rename = new Map<number, number>();
  for (let i = 0; i < copy.weeksData.length; i++) {
    const wk = copy.weeksData[i];
    if (!wk || typeof wk !== 'object') return fail(ERROR_REORDER_WEEK_NUMBERS);
    const oldNo = oldNoByCloneWeek.get(wk);
    const nextNo = sortedNumbers[i];
    if (oldNo !== undefined && oldNo !== nextNo) rename.set(oldNo, nextNo);
    setWeekNumberSS(wk, nextNo);
  }
  renameMockWeekRefsSS(copy, rename);

  copy.weeks = copy.weeksData.length;
  recomputeWeekTotals(copy.weeksData[index]);
  recomputeWeekTotals(copy.weeksData[targetIndex]);
  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;

  const changedWeeks = [sortedNumbers[index], sortedNumbers[targetIndex]].sort((a, b) => a - b);
  const warnings = [
    'Даты сессий сохранены как есть при перестановке недель — проверьте календарь.',
    'Записи журнала привязаны к номерам недель — проверьте прогресс после перестановки.',
  ];
  return { ok: true, plan: copy, changedWeeks, warnings };
}

/**
 * Волна 21 (F-1): переставить день (сессию) с соседним по порядку week.sessions.
 * dir = -1 — выше/раньше, dir = +1 — ниже/позже. На краях — no-op ok:true,
 * changedWeeks: [], warning «День уже первый/последний».
 * После обмена сессии перенумеровываются по порядку массива прежним отсортированным
 * набором day-номеров (обычно 1..K; дубли/битые номера до операции → error),
 * session.week = номер недели. Даты переезжают с сессиями как есть (+ warning),
 * warning о журнале (слоты привязаны к номерам дней). totals недели,
 * refreshStrengthSportDerived, buildWarningsStale = true; вход не мутирован.
 */
export function moveDayInWeek(
  plan: StrengthSportPlan,
  loc: { week: number; day: number; dir: -1 | 1 },
): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_SESSION_NOT_FOUND);
  const weekNum = finiteNum(loc?.week);
  const dayNum = finiteNum(loc?.day);
  if (weekNum === null || dayNum === null) return fail(ERROR_SESSION_NOT_FOUND);
  const rawDir = (loc as any)?.dir;
  const dir = rawDir === -1 || rawDir === 1 ? (rawDir as -1 | 1) : null;
  if (dir === null) return fail(ERROR_MOVE_DIR);

  const weekIndex = findWeekIndexSS(plan, weekNum);
  if (weekIndex < 0) return fail(ERROR_WEEK_NOT_FOUND);
  const weekInput = plan.weeksData[weekIndex];
  if (!weekInput || typeof weekInput !== 'object' || !Array.isArray(weekInput.sessions)) {
    return fail(ERROR_SESSION_NOT_FOUND);
  }
  const sessionIndex = weekInput.sessions.findIndex((s) => s && typeof s === 'object' && finiteNum(s.day) === dayNum);
  if (sessionIndex < 0) return fail(ERROR_SESSION_NOT_FOUND);
  const targetIndex = sessionIndex + dir;
  if (targetIndex < 0) {
    return { ok: true, plan: cloneValue(plan), changedWeeks: [], warnings: ['День уже первый'] };
  }
  if (targetIndex >= weekInput.sessions.length) {
    return { ok: true, plan: cloneValue(plan), changedWeeks: [], warnings: ['День уже последний'] };
  }

  const oldDays: number[] = [];
  for (const s of weekInput.sessions) {
    const n = s && typeof s === 'object' ? finiteNum(s.day) : null;
    if (n === null) return fail(ERROR_REORDER_DAY_NUMBERS);
    oldDays.push(n);
  }
  if (new Set(oldDays).size !== oldDays.length) return fail(ERROR_REORDER_DAY_NUMBERS);
  const sortedDays = [...oldDays].sort((a, b) => a - b);

  const copy = cloneValue(plan);
  const week = copy.weeksData[weekIndex];
  if (!week || typeof week !== 'object' || !Array.isArray(week.sessions)) return fail(ERROR_SESSION_NOT_FOUND);
  const tmpSession = week.sessions[sessionIndex];
  week.sessions[sessionIndex] = week.sessions[targetIndex];
  week.sessions[targetIndex] = tmpSession;
  const weekNo = finiteNum(week.week) ?? weekNum;
  for (let i = 0; i < week.sessions.length; i++) {
    const sess = week.sessions[i];
    if (sess && typeof sess === 'object') {
      sess.day = sortedDays[i];
      sess.week = weekNo;
    }
  }

  recomputeWeekTotals(week);
  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;
  const warnings = [
    'Даты сессий сохранены как есть — проверьте календарь.',
    'Слоты журнала привязаны к номерам дней — проверьте прогресс',
  ];
  return { ok: true, plan: copy, changedWeeks: [weekNo], warnings };
}

// ── Волна 21 (F-8): пользовательское название блока/фазы недели ───────────────

/**
 * Волна 21 (F-8): задать или очистить пользовательское название блока недели
 * (`phaseTitle`). Вход не мутируется; строка триммится; `null`/пустая/только
 * пробелы удаляют поле `phaseTitle` (пустая строка не хранится). Допустимая длина
 * не обрезается молча — сохраняется как есть после trim, валидатор плана даст
 * warning при >60 символах. Если нормализованное значение совпадает с текущим —
 * no-op: ok:true, changedWeeks: [], warning «Название блока не изменилось»
 * (снимок/buildWarningsStale не трогаются). При реальной правке — refreshStrengthSportDerived
 * (обновляет живую validation) и buildWarningsStale = true, как у остальных
 * ручных правок плана. Неделя не найдена → error.
 */
export function setWeekPhaseTitleInPlan(
  plan: StrengthSportPlan,
  loc: { week: number; title: string | null },
): PlanEditResult {
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.weeksData)) return fail(ERROR_WEEK_NOT_FOUND);
  const weekNum = finiteNum(loc?.week);
  if (weekNum === null) return fail(ERROR_WEEK_NOT_FOUND);
  const weekIndex = findWeekIndexSS(plan, weekNum);
  if (weekIndex < 0) return fail(ERROR_WEEK_NOT_FOUND);
  const weekInput = plan.weeksData[weekIndex];
  if (!weekInput || typeof weekInput !== 'object') return fail(ERROR_WEEK_NOT_FOUND);

  const rawTitle = loc?.title;
  const trimmed = typeof rawTitle === 'string' ? rawTitle.trim() : '';
  const currentRaw = (weekInput as any).phaseTitle;
  const current = typeof currentRaw === 'string' ? currentRaw.trim() : '';
  if (trimmed === current) {
    // Пустая/пробельная строка в старых данных нормализуется к отсутствию поля;
    // иначе значение не изменилось — no-op без истории/пересборки derived.
    const hasStoredField = Object.prototype.hasOwnProperty.call(weekInput, 'phaseTitle') && currentRaw !== undefined;
    if (!(trimmed === '' && hasStoredField)) {
      return {
        ok: true,
        plan: cloneValue(plan),
        changedWeeks: [],
        warnings: ['Название блока не изменилось'],
      };
    }
  }

  const copy = cloneValue(plan);
  const week = copy.weeksData[weekIndex];
  if (!week || typeof week !== 'object') return fail(ERROR_WEEK_NOT_FOUND);
  if (trimmed === '') delete (week as any).phaseTitle;
  else week.phaseTitle = trimmed;
  refreshStrengthSportDerived(copy);
  copy.buildWarningsStale = true;
  return { ok: true, plan: copy, changedWeeks: [weekNum], warnings: [] };
}
