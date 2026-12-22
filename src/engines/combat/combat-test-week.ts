/**
 * combat-test-week.ts — G2: тестовая неделя единоборств (паттерн arm-test-week).
 *
 * Зачем: веса плана выводятся из `workMax`, а сам `workMax` нигде не измеряется.
 * Раз в N недель в РАБОЧУЮ/ДЕЛОД-неделю (никогда в тапер и не в последнюю) ставится
 * короткая тестовая сессия: до 3 базовых движений недели по одному синглу RIR 1.
 * Вес движок НЕ выдумывает: 0 означает «атлет вписывает факт», а уже введённый
 * факт (`inputSnapshot.testWeekResults`) переносится в пересборку. После ввода
 * `combatTestWeekSuggestion` предлагает `workMax` как e1RM (Epley при 1 повторе)
 * с подтверждением в UI; движок сам ничего не применяет.
 *
 * Модуль чистый: правит переданный план только при явном включении, не читает
 * localStorage и не добавляет случайности.
 */
import type { CombatExercise, CombatInput, CombatPlan, CombatSession, CombatWeek } from './combat.types';
import { cbExerciseName } from './combat-builder.engine';
import { sessionLimitsForCombat } from './combat-limits';
import { combatPedOnCourse } from './combat-ped-adaptation';
import { admitCombatExercise, type CombatAdmitCtx } from './combat-selection';
import { epley1RM } from '../e1rm';

export const COMBAT_TEST_SESSION_TAG = 'test';
export const COMBAT_TEST_EXERCISE_COMMENT = '🧪 Тест: вписать фактический вес';

const MAX_TEST_EXERCISES = 3;
/** Фолбэк, если в неделе вообще нет primary: те же три базовых паттерна. */
const FALLBACK_TEST_IDS = ['bench_bar', 'squat', 'trap_bar_dead'] as const;
const FALLBACK_META: Record<string, { group: string; pattern: string }> = {
  bench_bar: { group: 'chest', pattern: 'horizontal_push' },
  squat: { group: 'legs', pattern: 'squat' },
  trap_bar_dead: { group: 'legs', pattern: 'hinge' },
};

export interface CombatTestWeekResult {
  plan: CombatPlan;
  /** Сколько тестовых сессий вставлено (0 — выключено/некуда/уже есть). */
  applied: number;
  notes: string[];
}

export interface CombatTestWeekSuggestion {
  /** id → предложенный 1ПМ (max e1RM по всем тестовым неделям). */
  patch: Record<string, number>;
  /** id тестов, где вес не вписан: UI показывает «вписать», а не 0. */
  pending: string[];
  notes: string[];
}

function weekOf(w: CombatWeek): number {
  return Math.round(Number(w?.week) || 0);
}

function isTaperWeek(w: CombatWeek): boolean {
  return w?.taper === true || w?.phase === 'taper' || w?.phase === 'realization';
}

function isDeloadWeek(w: CombatWeek): boolean {
  return w?.deload === true || w?.phase === 'deload';
}

/** G11-review: неделя «в сезоне» и переходная после боя — не хозяин теста:
 *  там объём снижен намеренно (1–2 сессии / ≤40%), и тест-сессия сломала бы
 *  обещание режима. */
function isSeasonOrPostFight(w: CombatWeek): boolean {
  return w?.inSeason === true || w?.postFight === true;
}

function isTestSession(sess: CombatSession): boolean {
  return sess?.sessionTag === COMBAT_TEST_SESSION_TAG;
}

/** Номера тестовых недель: w=1..total, где (w + offset) % step === 0.
 *  offset=0 — прежняя каденция (N, 2N, 3N …); offset сдвигает её для
 *  пересобранного остатка (сохранение исходной каденции полного плана). */
export function planCombatTestWeeks(totalWeeks: number, every?: number | null, offset = 0): number[] {
  const total = Math.max(0, Math.round(Number(totalWeeks) || 0));
  const step = Math.max(0, Math.round(Number(every) || 0));
  if (step <= 0) return [];
  const rawOff = Math.round(Number(offset) || 0);
  const off = ((rawOff % step) + step) % step;
  const out: number[] = [];
  for (let w = 1; w <= total; w++) {
    if ((w + off) % step === 0) out.push(w);
  }
  return out;
}

/** Контекст допуска из снимка входа — ровно те же поля, что admitCtxFor в билдере. */
function testWeekAdmitCtx(snapshot: CombatInput | undefined): CombatAdmitCtx {
  return {
    excludedExercises: snapshot?.excludedExercises,
    age: snapshot?.age,
    injuries: snapshot?.injuries,
    mobilityRestrictions: snapshot?.mobilityRestrictions,
    avoidAxialLoad: snapshot?.avoidAxialLoad,
    lowImpactMode: snapshot?.lowImpactMode,
    equipment: snapshot?.equipment,
  };
}

/** Тест 1ПМ штанговых движений требует явной штанги в оборудовании. Пустой
 *  список — «доступно всё», как в UI; иначе «Прочее» не считается штангой:
 *  честно не вставляем тест, а не назначаем недоступный снаряд. */
function equipmentAllowsBarbellTest(equipment?: string[]): boolean {
  if (!equipment?.length) return true;
  return equipment.map((s) => String(s).toLowerCase()).includes('barbell');
}

/** Фактический вес, уже вписанный в тест на прошлой сборке (id → кг). */
function testWeightFor(id: string, results?: Record<string, number> | null): number {
  const w = Number(results?.[id]);
  return Number.isFinite(w) && w > 0 ? w : 0;
}

function testExercise(id: string, meta: { name: string; group: string; pattern: string }, weight = 0): CombatExercise {
  const w = Number.isFinite(weight) && weight > 0 ? weight : 0;
  return {
    id,
    name: meta.name || cbExerciseName(id),
    group: meta.group,
    pattern: meta.pattern,
    role: 'primary',
    character: 'лёг',
    sets: 1,
    reps: '1',
    rir: 1,
    weight: w,
    workSets: [{ reps: 1, rir: 1, weight: w }],
    provenanceSource: 'combat-test-week',
    comment: COMBAT_TEST_EXERCISE_COMMENT,
  };
}

/** До 3 уникальных primary из самой недели; фолбэк — только если primary нет вовсе
 *  и движение допущено safety-гейтом (возраст/травмы/мобильность/оборудование). */
function testExercisesForWeek(
  wk: CombatWeek,
  results: Record<string, number> | null | undefined,
  ctx: CombatAdmitCtx,
): CombatExercise[] {
  const out: CombatExercise[] = [];
  const seen = new Set<string>();
  for (const sess of wk.sessions || []) {
    for (const ex of sess.exercises || []) {
      if (ex.role !== 'primary' || seen.has(ex.id)) continue;
      seen.add(ex.id);
      out.push(
        testExercise(ex.id, { name: ex.name, group: ex.group, pattern: ex.pattern }, testWeightFor(ex.id, results)),
      );
      if (out.length >= MAX_TEST_EXERCISES) return out;
    }
  }
  if (out.length > 0) return out;
  for (const id of FALLBACK_TEST_IDS) {
    if (out.length >= MAX_TEST_EXERCISES) break;
    if (seen.has(id)) continue;
    if (!admitCombatExercise(id, ctx)) continue;
    const meta = FALLBACK_META[id];
    out.push(
      testExercise(
        id,
        { name: cbExerciseName(id), group: meta.group, pattern: meta.pattern },
        testWeightFor(id, results),
      ),
    );
  }
  return out;
}

/** Ближайшая делод-неделя к цели (не тапер, не последняя, не сезон/после боя,
 *  не авто-делод: тест не ставится в неделю, которую форсировал G10). */
function nearestDeloadWeek(
  weeks: CombatWeek[],
  target: number,
  lastWeek: number,
  autoDeloadWeek: number | null,
): CombatWeek | null {
  const deloads = weeks.filter(
    (w) =>
      isDeloadWeek(w) &&
      !isTaperWeek(w) &&
      !isSeasonOrPostFight(w) &&
      weekOf(w) !== lastWeek &&
      weekOf(w) !== autoDeloadWeek,
  );
  if (deloads.length === 0) return null;
  let best = deloads[0];
  for (const w of deloads) {
    const d = Math.abs(weekOf(w) - target);
    const bestD = Math.abs(weekOf(best) - target);
    if (d < bestD || (d === bestD && weekOf(w) < weekOf(best))) best = w;
  }
  return best;
}

/** Последняя рабочая неделя перед тапером (и не последняя неделя, не сезон/после
 *  боя, не авто-делод). */
function lastWorkingWeekBeforeTaper(
  weeks: CombatWeek[],
  lastWeek: number,
  autoDeloadWeek: number | null,
): CombatWeek | null {
  const taperStart = Math.min(...weeks.filter(isTaperWeek).map(weekOf));
  const working = weeks
    .filter(
      (w) =>
        !isTaperWeek(w) &&
        !isDeloadWeek(w) &&
        !isSeasonOrPostFight(w) &&
        weekOf(w) !== lastWeek &&
        weekOf(w) !== autoDeloadWeek &&
        weekOf(w) < taperStart,
    )
    .sort((a, b) => weekOf(a) - weekOf(b));
  return working.length ? working[working.length - 1] : null;
}

/**
 * Вставляет тестовую сессию. Вызывается из финализатора ТОЛЬКО при
 * `inputSnapshot.testWeekEvery > 0`, поэтому планы без опции не меняются.
 * Идемпотентна: если тестовая сессия уже есть, план не трогается.
 */
export function injectCombatTestWeek(plan: CombatPlan, every?: number | null, offset = 0): CombatTestWeekResult {
  const result: CombatTestWeekResult = { plan, applied: 0, notes: [] };
  if (!plan?.weeksData?.length) return result;
  const targets = planCombatTestWeeks(plan.weeksData.length, every, offset);
  if (targets.length === 0) return result;
  // Один тестовый блок на план: повторная финализация не дублирует сессию.
  if (plan.weeksData.some((w) => (w.sessions || []).some(isTestSession))) return result;

  // Максимальный тест (сингл RIR1) не назначаем 14–15-летним: teen-гейт проекта
  // ограничивает подростковую силовую работу, а не только запрещённые движения.
  const age = Number(plan.inputSnapshot?.age);
  if (Number.isFinite(age) && age > 0 && age <= 15) {
    result.notes.push('🧪 Тестовая неделя не добавлена: для 14–15 лет максимальный тест не назначается (teen-гейт).');
    return result;
  }

  const snapshot = plan.inputSnapshot;
  // Тестовая неделя — про штанговые 1ПМ. Явный набор без штанги не допускает
  // недоступный снаряд, даже если билдер оставил штанговые упражнения в неделе.
  if (!equipmentAllowsBarbellTest(snapshot?.equipment)) {
    result.notes.push('🧪 Тестовая неделя не добавлена: в оборудовании нет штанги — тест 1ПМ не назначается.');
    return result;
  }
  const ctx = testWeekAdmitCtx(snapshot);
  const results = snapshot?.testWeekResults;
  const lim = sessionLimitsForCombat(plan.level, combatPedOnCourse(snapshot));
  const lastWeek = Math.max(...plan.weeksData.map(weekOf));
  const autoWeekRaw = Number(plan.inputSnapshot?.autoDeloadWeek);
  const autoWeek = Number.isInteger(autoWeekRaw) && autoWeekRaw >= 1 && autoWeekRaw <= lastWeek ? autoWeekRaw : null;
  const maxTestExercises = Math.min(MAX_TEST_EXERCISES, lim.maxExercises, lim.maxSets);
  const usedHosts = new Set<number>();
  let noHostNoted = false;

  for (const target of targets) {
    const host =
      nearestDeloadWeek(plan.weeksData, target, lastWeek, autoWeek) ||
      lastWorkingWeekBeforeTaper(plan.weeksData, lastWeek, autoWeek);
    if (!host) {
      // G11-review: сезон/после боя исключены как хозяева; если других недель нет —
      // честно говорим, что тест не добавлен, а не молчим.
      if (!noHostNoted) {
        noHostNoted = true;
        result.notes.push(
          '🧪 Тестовая неделя не добавлена: нет подходящей недели-хозяина (делод/рабочая до тапера; недели в сезоне и после боя исключены).',
        );
      }
      continue;
    }
    const hostNo = weekOf(host);
    if (usedHosts.has(hostNo)) continue;
    usedHosts.add(hostNo);
    const exercises = testExercisesForWeek(host, results, ctx).slice(0, Math.max(0, maxTestExercises));
    if (exercises.length === 0) {
      const note = `🧪 Тестовая неделя Н${hostNo} не добавлена: базовые тестовые движения не допущены ограничениями (оборудование/травмы/исключения).`;
      if (!result.notes.includes(note)) result.notes.push(note);
      continue;
    }
    const day = Math.max(0, ...host.sessions.map((s) => Number(s.day) || 0)) + 1;
    host.sessions.push({
      day,
      week: hostNo,
      sessionTag: COMBAT_TEST_SESSION_TAG,
      character: 'лёг',
      exercises,
    });
    host.testWeek = true;
    result.applied += 1;
    const prefilled = exercises.some((e) => Number(e.weight) > 0);
    result.notes.push(
      `🧪 Тестовая неделя Н${hostNo}: ${exercises.length} сингла RIR1 (${prefilled ? 'вес из прошлого ввода, остальное вписывает атлет' : 'вес вписывает атлет'}; движок не выдумывает).`,
    );
  }
  return result;
}

/**
 * Предложение workMax по факту тестовых сессий. Чистая: ничего не пишет в план.
 * Вес <= 0 → pending (UI показывает «вписать»), вес > 0 → e1RM(Epley, 1 повтор),
 * max-merge по id. `notes` называет неделю-источник.
 */
export function combatTestWeekSuggestion(plan: CombatPlan): CombatTestWeekSuggestion {
  const patch: Record<string, number> = {};
  const pending: string[] = [];
  const notes: string[] = [];
  if (!plan?.weeksData?.length) return { patch, pending, notes };

  const items: { id: string; name: string; week: number; weight: number }[] = [];
  for (const wk of plan.weeksData) {
    for (const sess of wk.sessions || []) {
      for (const ex of sess.exercises || []) {
        if (ex.provenanceSource !== 'combat-test-week') continue;
        const weights = (ex.workSets || []).map((s) => Number(s?.weight)).filter((w) => Number.isFinite(w) && w > 0);
        const headline = Number(ex.weight);
        if (Number.isFinite(headline) && headline > 0) weights.push(headline);
        items.push({
          id: ex.id,
          name: ex.name || cbExerciseName(ex.id),
          week: weekOf(wk),
          weight: weights.length ? Math.max(...weights) : 0,
        });
      }
    }
  }

  // max-merge: один id мог тестироваться в нескольких неделях — берём лучший вес.
  const maxWeightById = new Map<string, number>();
  for (const it of items) maxWeightById.set(it.id, Math.max(maxWeightById.get(it.id) || 0, it.weight));
  const pendingSeen = new Set<string>();

  for (const it of items) {
    const maxWeight = maxWeightById.get(it.id) || 0;
    if (maxWeight <= 0) {
      if (!pendingSeen.has(it.id)) {
        pendingSeen.add(it.id);
        pending.push(it.id);
        notes.push(`${it.name} (Н${it.week}): вес не вписан — предложение workMax не сформировано`);
      }
      continue;
    }
    if (it.weight <= 0) continue; // в этой неделе пусто, но в другой замер есть
    const e1rm = epley1RM(it.weight, 1);
    if (!(e1rm > 0)) continue;
    patch[it.id] = Math.max(patch[it.id] || 0, e1rm);
    notes.push(`${it.name} (Н${it.week}): сингл ${it.weight} кг → e1RM ${e1rm} кг`);
  }
  return { patch, pending, notes };
}
